#!/usr/bin/env node
// CHRONO AETHER — Comprehensive Performance & WebGL2 Benchmark Suite
// Measures:
//   1. Node simulation: simBootMs, simBossStepMs (p50/p95/p99 over 600 steps),
//      simSkyStepMs (p50/p95/p99 over 600 steps), vaektorWasm & xlSimd flags.
//   2. RigMesh-3D: rigMesh96BuildMs (128x160 synthetic front+back @ res 96),
//      rigMeshVerts, rigMeshTris, evalRigMs (1000 iterations).
//   3. Quantized INT8 BVH: bvhBuildMs & bvhCullMs across all 4 eras.
//   4. Live headless Microsoft Edge CDP WebGL2 benchmark (1280x800):
//      bootToReadyMs, fps, frameMs, drawCalls, tris, workerActive, actorsRigMsAvg
//      across Title, Zeal Plaza, Sky-Sea, and Boss Battle.
//
// Zero external dependencies (Node 22+ built-ins + native fetch/WebSocket).

import fs from 'node:fs/promises';
import { existsSync, createReadStream } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

import { createChronoSim } from '../docs/chrono-aether/sim.mjs';
import * as storyData from '../docs/chrono-aether/story-data.mjs';
import { buildQuantizedBVH, cullBVHFrustum } from '../docs/engine/frustum-cull.mjs';
import {
  imgToVaektor,
  sampleArticulatedPose,
  loadHoloStackXl,
} from '../docs/engine/img-to-vaektor.mjs';
import { evaluateRig } from '../docs/engine/skeletal-rig.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS_DIR = path.join(REPO_ROOT, 'docs');
const EDGE_PATH = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const DEFAULT_URL = 'http://127.0.0.1:4173/chrono-aether.html';

const BASELINE = Object.freeze({
  simBootMs: 13.59,
  simBossStepMs: 0.6411,
  simSkyStepMs: 0.5888,
  rigMesh96BuildMs: 761.79,
  evalRigMs: 0.0424,
});

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.ico': 'image/x-icon',
};

function parseArgs(argv) {
  const args = {
    skipBrowser: false,
    url: DEFAULT_URL,
    jsonOut: null,
    steps: 600,
    evalIters: 1000,
    framesPerScene: 6,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--skip-browser') args.skipBrowser = true;
    else if (a === '--url' && argv[i + 1]) args.url = argv[++i];
    else if (a === '--out' && argv[i + 1]) args.jsonOut = argv[++i];
    else if (a === '--steps' && argv[i + 1]) args.steps = Math.max(60, Number(argv[++i]) || 600);
    else if (a === '--frames' && argv[i + 1]) args.framesPerScene = Math.max(2, Number(argv[++i]) || 6);
  }
  return args;
}

function summarize(samples) {
  const sorted = Float64Array.from(samples).sort();
  const n = sorted.length;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += sorted[i];
  const at = (p) => sorted[Math.min(n - 1, Math.max(0, Math.floor((n - 1) * p)))];
  return {
    n,
    mean: round4(sum / n),
    p50: round4(at(0.5)),
    p95: round4(at(0.95)),
    p99: round4(at(0.99)),
    min: round4(sorted[0]),
    max: round4(sorted[n - 1]),
  };
}

function round2(v) { return Math.round(v * 100) / 100; }
function round4(v) { return Math.round(v * 10000) / 10000; }
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function makeSyntheticAPoseHumanoid(w = 128, h = 160, { backVariant = false } = {}) {
  const data = new Uint8ClampedArray(w * h * 4);
  const cx = w * 0.5;
  const setPx = (x, y, r, g, b, a = 255) => {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || iy < 0 || ix >= w || iy >= h) return;
    const o = (iy * w + ix) * 4;
    data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = a;
  };
  const fillEllipse = (ex, ey, rx, ry, r, g, b) => {
    for (let y = Math.floor(ey - ry); y <= Math.ceil(ey + ry); y++) {
      for (let x = Math.floor(ex - rx); x <= Math.ceil(ex + rx); x++) {
        const dx = (x - ex) / Math.max(0.5, rx);
        const dy = (y - ey) / Math.max(0.5, ry);
        if (dx * dx + dy * dy <= 1.0) setPx(x, y, r, g, b);
      }
    }
  };
  const fillSeg = (x0, y0, x1, y1, rad, r, g, b) => {
    const steps = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      fillEllipse(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, rad, rad, r, g, b);
    }
  };

  const baseR = backVariant ? 56 : 70;
  const baseG = backVariant ? 62 : 76;
  const baseB = backVariant ? 72 : 86;

  // Head + neck
  fillEllipse(cx, h * 0.11, w * 0.085, h * 0.085, baseR + 12, baseG + 12, baseB + 14);
  fillSeg(cx, h * 0.17, cx, h * 0.22, w * 0.045, 48, 52, 60);
  // Torso & pelvis
  fillEllipse(cx, h * 0.30, w * 0.14, h * 0.10, baseR + 10, baseG + 10, baseB + 12);
  fillEllipse(cx, h * 0.41, w * 0.115, h * 0.11, baseR, baseG, baseB);
  fillEllipse(cx, h * 0.49, w * 0.12, h * 0.055, baseR - 4, baseG - 4, baseB - 4);
  // Arms in A-pose
  const sx = w * 0.16;
  const hx = w * 0.39;
  fillSeg(cx - sx, h * 0.25, cx - hx, h * 0.54, w * 0.042, baseR + 4, baseG + 6, baseB + 10);
  fillSeg(cx + sx, h * 0.25, cx + hx, h * 0.54, w * 0.042, baseR + 4, baseG + 6, baseB + 10);
  // Legs
  fillSeg(cx - w * 0.095, h * 0.52, cx - w * 0.12, h * 0.94, w * 0.052, baseR - 2, baseG - 2, baseB + 2);
  fillSeg(cx + w * 0.095, h * 0.52, cx + w * 0.12, h * 0.94, w * 0.052, baseR - 2, baseG - 2, baseB + 2);
  // Emissive visor (front) or twin-thruster core (back)
  if (!backVariant) {
    fillEllipse(cx, h * 0.11, w * 0.045, h * 0.015, 40, 235, 255);
  } else {
    fillEllipse(cx, h * 0.30, w * 0.035, h * 0.035, 50, 220, 255);
  }
  return { width: w, height: h, data };
}

async function benchSim(steps) {
  const vaektorWasmBytes = await fs.readFile(path.join(DOCS_DIR, 'vaektor.wasm'));
  const xlWasmBytes = await fs.readFile(path.join(DOCS_DIR, 'vaektor-xl-simd.wasm'));

  const tBoot0 = performance.now();
  const sim = await createChronoSim({ vaektorWasmBytes, xlWasmBytes });
  const simBootMs = round4(performance.now() - tBoot0);

  const vaektorWasm = Boolean(sim.usingVaektorWasm);
  const xlSimd = Boolean(sim.usingXlSimd);
  const defaultSwarmCount = sim.swarmCount ?? sim.getTelemetry?.().swarmCount ?? 2048;

  // Boss Battle steps
  sim.startBossShowcase();
  for (let i = 0; i < 60; i++) sim.step(1 / 60);
  const bossSamples = new Float64Array(steps);
  for (let i = 0; i < steps; i++) {
    const t0 = performance.now();
    sim.step(1 / 60);
    bossSamples[i] = performance.now() - t0;
  }

  // Sky-Sea Overworld steps
  sim.startNewChronicle();
  sim.enterSkyMap('epoch_deck');
  const skyInput = { moveX: 0.65, moveZ: -0.75 };
  for (let i = 0; i < 60; i++) sim.step(1 / 60, skyInput);
  const skySamples = new Float64Array(steps);
  for (let i = 0; i < steps; i++) {
    const t0 = performance.now();
    sim.step(1 / 60, { moveX: Math.sin(i * 0.03), moveZ: Math.cos(i * 0.03) });
    skySamples[i] = performance.now() - t0;
  }

  // Also measure boss step at reduced swarm budgets if supported
  const swarmBudgets = {};
  if (typeof sim.setSwarmBudget === 'function') {
    sim.startBossShowcase();
    for (const budget of [2048, 1280, 640]) {
      sim.setSwarmBudget(budget);
      for (let i = 0; i < 30; i++) sim.step(1 / 60);
      const s = new Float64Array(240);
      for (let i = 0; i < 240; i++) {
        const t0 = performance.now();
        sim.step(1 / 60);
        s[i] = performance.now() - t0;
      }
      swarmBudgets[budget] = summarize(s);
    }
    sim.setSwarmBudget(defaultSwarmCount);
  }

  return {
    simBootMs,
    vaektorWasm,
    xlSimd,
    defaultSwarmCount,
    simBossStepMs: summarize(bossSamples),
    simSkyStepMs: summarize(skySamples),
    swarmBudgets,
  };
}

async function benchRig(evalIters) {
  let xlAccelerator = null;
  let xlHoloActive = false;
  try {
    const xlBytes = await fs.readFile(path.join(DOCS_DIR, 'vaektor-xl-holostack.wasm'));
    if (typeof loadHoloStackXl === 'function') {
      xlAccelerator = await loadHoloStackXl(xlBytes);
      xlHoloActive = Boolean(xlAccelerator);
    }
  } catch {
    xlAccelerator = null;
  }

  const front = makeSyntheticAPoseHumanoid(128, 160, { backVariant: false });
  const back = makeSyntheticAPoseHumanoid(128, 160, { backVariant: true });

  const opts = {
    name: 'bench_humanoid',
    mode: 'articulated',
    skeletonType: 'humanoid',
    resolution: 96,
    splitOrmChannels: false,
    roughness: 0.72,
    metallic: 0.06,
    depthRatio: 0.24,
    maxChordRatio: 0.16,
    depthScale: 1.0,
    thickness: 0.08,
    normalStrength: 1.5,
    bgThreshold: 24,
    segmentBackground: false,
    backImage: back,
    xlAccelerator,
  };

  const tBuild0 = performance.now();
  const asset = imgToVaektor(front, opts);
  const rigMesh96BuildMs = round4(performance.now() - tBuild0);

  const m = asset.mesh;
  const rig = m.rig;
  const nBones = rig.boneCount;
  const rigMeshVerts = m.positions.length / 3;
  const rigMeshTris = m.indices.length / 3;

  const poseScratch = {
    twists: new Float64Array(nBones * 6),
    bonePositions: new Float32Array(nBones * 3),
  };
  const evalScratch = {
    worldPoses: new Float64Array(nBones * 7),
    skinPoses: new Float64Array(nBones * 7),
    skinDualQuats: new Float64Array(nBones * 8),
    deltaPoses: new Float64Array(nBones * 7),
    localFinal: new Float64Array(nBones * 7),
  };
  const overrides = {};

  // Warmup
  for (let i = 0; i < 50; i++) {
    const tw = sampleArticulatedPose(rig, 'idle', i * 0.016, overrides, poseScratch);
    evaluateRig(rig, tw, evalScratch);
  }

  // Pure evaluateRig timing
  const fixedTwists = new Float64Array(sampleArticulatedPose(rig, 'idle', 0.42, overrides, poseScratch));
  const evalSamples = new Float64Array(evalIters);
  for (let i = 0; i < evalIters; i++) {
    const t0 = performance.now();
    evaluateRig(rig, fixedTwists, evalScratch);
    evalSamples[i] = performance.now() - t0;
  }

  // Combined sampleArticulatedPose + evaluateRig timing
  const poseEvalSamples = new Float64Array(evalIters);
  for (let i = 0; i < evalIters; i++) {
    const t0 = performance.now();
    const tw = sampleArticulatedPose(rig, 'idle', i * 0.016, overrides, poseScratch);
    evaluateRig(rig, tw, evalScratch);
    poseEvalSamples[i] = performance.now() - t0;
  }

  return {
    rigMesh96BuildMs,
    rigMeshVerts,
    rigMeshTris,
    rigMeshBones: nBones,
    xlHoloActive,
    evalRigMs: summarize(evalSamples),
    sampleAndEvalRigMs: summarize(poseEvalSamples),
  };
}

function benchBvh() {
  const viewProj = new Float32Array([
    0.1, 0, 0, 0,
    0, 0.1, 0, 0,
    0, 0, 0.05, 0,
    0, 0, 0, 1,
  ]);
  const eras = {};
  const buildIters = 200;
  const cullIters = 1000;

  for (const eraId of storyData.ERA_ORDER) {
    const props = storyData.getEraProps(eraId);
    const aabbs = props.map((p) => {
      const r = (p.radius || 1.5) * (p.scale || 1.0);
      const h = (p.height || 4.0) * (p.scale || 1.0);
      return { min: [p.x - r, p.y - 0.5, p.z - r], max: [p.x + r, p.y + h, p.z + r] };
    });

    // Warmup
    let bvh = buildQuantizedBVH(aabbs, { leafSize: 3 });
    let lastCull = cullBVHFrustum(bvh, viewProj);

    const buildSamples = new Float64Array(buildIters);
    for (let i = 0; i < buildIters; i++) {
      const t0 = performance.now();
      bvh = buildQuantizedBVH(aabbs, { leafSize: 3 });
      buildSamples[i] = performance.now() - t0;
    }

    const cullSamples = new Float64Array(cullIters);
    for (let i = 0; i < cullIters; i++) {
      const t0 = performance.now();
      lastCull = cullBVHFrustum(bvh, viewProj);
      cullSamples[i] = performance.now() - t0;
    }

    eras[eraId] = {
      items: props.length,
      visible: lastCull.visibleIndices.length,
      culledPct: round2(((props.length - lastCull.visibleIndices.length) / Math.max(1, props.length)) * 100),
      bvhBuildMs: summarize(buildSamples),
      bvhCullMs: summarize(cullSamples),
    };
  }
  return eras;
}

async function checkServerReachable(urlStr) {
  try {
    const res = await fetch(urlStr, { method: 'HEAD', signal: AbortSignal.timeout(1500) });
    return res.ok;
  } catch {
    return false;
  }
}

async function startStaticServer(rootDir, desiredPort = 4173) {
  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    let relPath = decodeURIComponent(reqUrl.pathname);
    if (relPath === '/') relPath = '/index.html';
    const fullPath = path.resolve(rootDir, '.' + relPath);
    if (!fullPath.startsWith(rootDir)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    if (!existsSync(fullPath)) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    createReadStream(fullPath).pipe(res);
  });

  const tryListen = (port) => new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve(server.address().port);
    });
  });

  let port;
  try {
    port = await tryListen(desiredPort);
  } catch {
    port = await tryListen(0);
  }
  return { server, port };
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', (e) => reject(e.error || new Error('CDP WebSocket error')), { once: true });
    });
    this.ws.addEventListener('message', (evt) => {
      const msg = JSON.parse(String(evt.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method) {
        this.events.push(msg);
      }
    });
  }

  async send(method, params = {}) {
    await this.ready;
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }, 60_000);
      this.pending.set(id, {
        resolve: (v) => { clearTimeout(timer); resolve(v); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      const txt = res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Runtime eval error';
      throw new Error(txt);
    }
    return res.result?.value;
  }

  close() {
    try { this.ws.close(); } catch { /* ignore */ }
  }
}

async function benchBrowser(urlStr, framesPerScene) {
  if (!existsSync(EDGE_PATH)) {
    return { skipped: true, reason: `Microsoft Edge not found at ${EDGE_PATH}` };
  }

  const parsedUrl = new URL(urlStr);
  let ownedServer = null;
  let targetUrl = urlStr;

  const reachable = await checkServerReachable(urlStr);
  if (!reachable) {
    const desiredPort = Number(parsedUrl.port) || 4173;
    const started = await startStaticServer(DOCS_DIR, desiredPort);
    ownedServer = started.server;
    targetUrl = `http://127.0.0.1:${started.port}${parsedUrl.pathname}${parsedUrl.search}`;
  }

  const userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'vaektor-ca-bench-'));
  let proc = null;
  let cdp = null;

  try {
    proc = spawn(EDGE_PATH, [
      '--headless=new',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-renderer-backgrounding',
      '--disable-background-timer-throttling',
      '--disable-gpu-sandbox',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--autoplay-policy=no-user-gesture-required',
      '--window-size=1280,800',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ], { stdio: ['ignore', 'pipe', 'pipe'] });

    // Read DevTools listening port from stderr
    const wsEndpoint = await new Promise((resolve, reject) => {
      let buf = '';
      const timer = setTimeout(() => reject(new Error('Edge DevTools endpoint timeout')), 20_000);
      const onData = (chunk) => {
        buf += chunk.toString('utf8');
        const m = buf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (m) {
          clearTimeout(timer);
          resolve(m[1]);
        }
      };
      proc.stderr.on('data', onData);
      proc.stdout.on('data', onData);
      proc.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Edge exited early with code ${code}: ${buf.slice(-400)}`));
      });
    });

    const debugBase = new URL(wsEndpoint.replace(/^ws:/, 'http:')).origin;
    const targetsRes = await fetch(`${debugBase}/json/list`);
    const targets = await targetsRes.json();
    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    if (!pageTarget?.webSocketDebuggerUrl) throw new Error('No CDP page target found');

    cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });

    const tNav0 = performance.now();
    await cdp.send('Page.navigate', { url: targetUrl });

    // Poll until __chronoAether and renderer are ready
    let bootInfo = null;
    const deadline = tNav0 + 90_000;
    while (performance.now() < deadline) {
      await sleep(250);
      try {
        const probe = await cdp.eval(`(() => {
          const api = window.__chronoAether;
          if (!api) return null;
          const stats = api.getStats();
          const ready = typeof api.renderer?.isReady === 'function' ? api.renderer.isReady() : Boolean(stats.perfStats?.actorsLoaded > 0);
          return { ready, stats };
        })()`);
        if (probe && probe.ready) {
          bootInfo = probe;
          break;
        }
      } catch {
        // page still compiling modules
      }
    }
    const bootToReadyMs = round2(performance.now() - tNav0);
    if (!bootInfo) throw new Error(`Timed out waiting for Chrono Aether ready (${bootToReadyMs}ms)`);

    // Helper: pump N animation frames and collect perfStats + wall timing
    const sampleScene = async (label, setupExpr = null) => {
      if (setupExpr) await cdp.eval(setupExpr);
      // Wait for at least 1 extra frame so mode switch renders
      await cdp.eval(`new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
      const res = await cdp.eval(`(async () => {
        const n = ${framesPerScene};
        const deltas = [];
        let last = performance.now();
        for (let i = 0; i < n; i++) {
          await new Promise((r) => requestAnimationFrame(r));
          const now = performance.now();
          deltas.push(now - last);
          last = now;
        }
        const stats = window.__chronoAether.getStats();
        const ps = stats.perfStats || {};
        const avgWallMs = deltas.reduce((a, b) => a + b, 0) / Math.max(1, deltas.length);
        return {
          mode: stats.mode,
          eraId: stats.eraId,
          zoneId: stats.zoneId,
          quality: stats.quality || ps.quality || null,
          usingVaektorWasm: stats.usingVaektorWasm,
          usingXlSimd: stats.usingXlSimd,
          swarmCount: stats.swarmCount,
          fps: ps.fps ?? null,
          frameMs: ps.frameMs ?? null,
          wallFps: Math.round((1000 / Math.max(0.01, avgWallMs)) * 100) / 100,
          wallFrameMs: Math.round(avgWallMs * 100) / 100,
          drawCalls: ps.drawCalls ?? null,
          tris: ps.tris ?? null,
          dpr: ps.dpr ?? null,
          actorsLoaded: ps.actorsLoaded ?? null,
          actorsTotal: ps.actorsTotal ?? null,
          workerActive: ps.workerActive ?? null,
          actorsRigMsAvg: ps.actorsRigMsAvg ?? null,
          cull: stats.cull || null,
        };
      })()`);
      return { label, ...res };
    };

    const scenes = {};
    scenes.title = await sampleScene('Title');

    // Allow brief window for background actor streaming
    const streamWaitStart = performance.now();
    while (performance.now() - streamWaitStart < 15_000) {
      const counts = await cdp.eval(`(() => {
        const ps = window.__chronoAether.getStats().perfStats || {};
        return { loaded: ps.actorsLoaded || 0, total: ps.actorsTotal || 0 };
      })()`);
      if (counts.total > 0 && counts.loaded >= counts.total) break;
      await sleep(500);
    }

    scenes.zealPlaza = await sampleScene('Zeal Plaza', `(() => {
      const t = document.getElementById('titleOverlay');
      if (t) t.classList.add('hidden');
      const api = window.__chronoAether;
      if (api.sim?.startNewChronicle) api.sim.startNewChronicle();
      if (api.sim?.resolveAteChoice && api.sim.state?.pendingAte) api.sim.resolveAteChoice(0);
      if (api.sim?.state?.activeCutscene && api.sim.advanceCutscene) {
        while (api.sim.state.activeCutscene) api.sim.advanceCutscene();
      }
      api.shiftEra('1000');
      const d = document.getElementById('dialogueBox');
      if (d) d.classList.add('hidden');
      return true;
    })()`);

    scenes.skySea = await sampleScene('Sky-Sea', `(() => {
      const api = window.__chronoAether;
      if (api.sim?.enterSkyMap) api.sim.enterSkyMap('epoch_deck');
      else if (api.boardSky) api.boardSky();
      return true;
    })()`);

    scenes.bossBattle = await sampleScene('Boss Battle', `(() => {
      const api = window.__chronoAether;
      api.startBoss();
      return true;
    })()`);

    // Collect console/page errors
    const consoleErrors = [];
    for (const evt of cdp.events) {
      if (evt.method === 'Runtime.exceptionThrown') {
        consoleErrors.push(evt.params?.exceptionDetails?.text || 'Runtime.exceptionThrown');
      } else if (evt.method === 'Runtime.consoleAPICalled' && evt.params?.type === 'error') {
        const txt = (evt.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        consoleErrors.push(txt);
      } else if (evt.method === 'Log.entryAdded' && evt.params?.entry?.level === 'error') {
        consoleErrors.push(evt.params.entry.text || 'Log error');
      }
    }

    const ua = await cdp.eval('navigator.userAgent');
    const glRenderer = await cdp.eval(`(() => {
      const c = document.querySelector('canvas');
      if (!c) return null;
      const gl = c.getContext('webgl2');
      if (!gl) return null;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    })()`);

    return {
      skipped: false,
      url: targetUrl,
      userAgent: ua,
      glRenderer,
      bootToReadyMs,
      initialActorsLoaded: bootInfo.stats.perfStats?.actorsLoaded ?? null,
      initialActorsTotal: bootInfo.stats.perfStats?.actorsTotal ?? null,
      scenes,
      consoleErrors,
    };
  } finally {
    if (cdp) cdp.close();
    if (proc && !proc.killed) {
      proc.kill('SIGKILL');
      await sleep(250);
    }
    if (ownedServer) {
      ownedServer.closeAllConnections?.();
      await new Promise((r) => ownedServer.close(() => r()));
    }
    await fs.rm(userDataDir, { recursive: true, force: true }).catch(() => {});
  }
}

function pctDelta(after, base) {
  const pct = ((after - base) / base) * 100;
  const sign = pct > 0 ? '+' : '';
  return `${sign}${round2(pct)}%`;
}

function printSummary(report) {
  console.log('\n=== CHRONO AETHER BENCHMARK SUMMARY ===');
  console.log(`Date: ${report.timestamp}`);
  console.log(`WASM Flags: vaektorWasm=${report.sim.vaektorWasm}, xlSimd=${report.sim.xlSimd}, xlHolo=${report.rig.xlHoloActive}, swarm=${report.sim.defaultSwarmCount}`);
  console.log('\n--- Simulation & RigMesh (vs Baseline) ---');
  console.log(`simBootMs:        ${report.sim.simBootMs} ms (baseline ${BASELINE.simBootMs} ms, ${pctDelta(report.sim.simBootMs, BASELINE.simBootMs)})`);
  console.log(`simBossStepMs:    mean=${report.sim.simBossStepMs.mean} p50=${report.sim.simBossStepMs.p50} p95=${report.sim.simBossStepMs.p95} p99=${report.sim.simBossStepMs.p99} ms (baseline ${BASELINE.simBossStepMs} ms, ${pctDelta(report.sim.simBossStepMs.mean, BASELINE.simBossStepMs)})`);
  console.log(`simSkyStepMs:     mean=${report.sim.simSkyStepMs.mean} p50=${report.sim.simSkyStepMs.p50} p95=${report.sim.simSkyStepMs.p95} p99=${report.sim.simSkyStepMs.p99} ms (baseline ${BASELINE.simSkyStepMs} ms, ${pctDelta(report.sim.simSkyStepMs.mean, BASELINE.simSkyStepMs)})`);
  console.log(`rigMesh96BuildMs: ${report.rig.rigMesh96BuildMs} ms (baseline ${BASELINE.rigMesh96BuildMs} ms, ${pctDelta(report.rig.rigMesh96BuildMs, BASELINE.rigMesh96BuildMs)}) | verts=${report.rig.rigMeshVerts} tris=${report.rig.rigMeshTris} bones=${report.rig.rigMeshBones}`);
  console.log(`evalRigMs:        mean=${report.rig.evalRigMs.mean} p50=${report.rig.evalRigMs.p50} p95=${report.rig.evalRigMs.p95} p99=${report.rig.evalRigMs.p99} ms (baseline ${BASELINE.evalRigMs} ms, ${pctDelta(report.rig.evalRigMs.mean, BASELINE.evalRigMs)})`);

  console.log('\n--- BVH Build & Frustum Cull (4 Eras) ---');
  for (const [eraId, b] of Object.entries(report.bvh)) {
    console.log(`era ${eraId.padEnd(4)}: items=${b.items} visible=${b.visible} (${b.culledPct}% culled) | build=${b.bvhBuildMs.mean}ms (p95 ${b.bvhBuildMs.p95}ms) | cull=${b.bvhCullMs.mean}ms (p95 ${b.bvhCullMs.p95}ms)`);
  }

  if (report.browser && !report.browser.skipped) {
    console.log(`\n--- Headless Edge WebGL2 (${report.browser.glRenderer}) ---`);
    console.log(`bootToReadyMs: ${report.browser.bootToReadyMs} ms (actors=${report.browser.initialActorsLoaded}/${report.browser.initialActorsTotal})`);
    console.log(`consoleErrors: ${report.browser.consoleErrors.length}`);
    for (const [, s] of Object.entries(report.browser.scenes)) {
      console.log(
        `${s.label.padEnd(12)}: fps=${s.fps} frameMs=${s.frameMs} wallFps=${s.wallFps} wallFrameMs=${s.wallFrameMs} | draws=${s.drawCalls} tris=${s.tris} | actors=${s.actorsLoaded}/${s.actorsTotal} | worker=${s.workerActive} rigAvgMs=${s.actorsRigMsAvg}`
      );
    }
  } else if (report.browser?.skipped) {
    console.log(`\n--- Browser Benchmark Skipped: ${report.browser.reason} ---`);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const sim = await benchSim(args.steps);
  const rig = await benchRig(args.evalIters);
  const bvh = benchBvh();
  const browser = args.skipBrowser
    ? { skipped: true, reason: '--skip-browser' }
    : await benchBrowser(args.url, args.framesPerScene);

  const report = {
    timestamp: new Date().toISOString(),
    nodeVersion: process.version,
    platform: `${os.platform()} ${os.release()} ${os.arch()}`,
    baseline: BASELINE,
    sim,
    rig,
    bvh,
    browser,
  };

  printSummary(report);
  if (args.jsonOut) {
    await fs.writeFile(args.jsonOut, JSON.stringify(report, null, 2), 'utf8');
    console.log(`\nSaved JSON report to ${args.jsonOut}`);
  } else {
    console.log('\n__BENCHMARK_JSON__=' + JSON.stringify(report));
  }
}

main().catch((err) => {
  console.error('BENCHMARK FAILED:', err);
  process.exit(1);
});
