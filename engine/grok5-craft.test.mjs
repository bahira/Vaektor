import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  // foley-synth
  FOLEY_PRESETS,
  generateNoiseSamples,
  generateHallImpulse,
  buildFoleyGraphSpec,
  createFoleySynth,
  // craft-tokens
  CRAFT_PALETTES,
  mulberry32,
  buildGrainDataURI,
  buildCraftCSS,
  createSafeStorage,
  createLifecycleController,
  swapCanvasTo2D,
  // sim-kernels
  createBoidsState,
  stepBoids,
  createWaveField,
  splatWaveImpulse,
  stepWaveField,
  GRAY_SCOTT_PRESETS,
  createGrayScottState,
  stepGrayScott,
  chladniField,
  createChladniGrains,
  stepChladniGrains,
  createLBM2D,
  stepLBM2D,
  curlNoise2D,
  dijkstraGrid,
  evalLogSpaceZoom,
  loadCraftXl,
  // shader-craft
  THIN_FILM_IRIDESCENCE_GLSL,
  CHROMATIC_CAUSTICS_GLSL,
  DROP_FISHEYE_REFRACTION_GLSL,
  HALFTONE_DITHER_GLSL,
  INK_WASH_PAPER_GLSL,
  BILINEAR_BLUR5_GLSL,
  PSEUDO_HDR_BLOOM_GLSL,
  SILHOUETTE_RIM_GLSL,
  PERIODIC_SHADOW_ATLAS_GLSL,
  CRAFT_SHADER_SNIPPETS,
  evalThinFilmRGB,
  evalBayer4,
  // upgrades
  PBR_TEXTURE_KINDS,
  generatePBRTextureSet,
  generateMipBlurRGBA,
  createClothGrid,
  stepCloth,
  fractureVoronoiUV,
  BLUEPRINT_TEMPLATES,
  generateSceneBlueprint,
  auditCraftHtml,
  createPresetImage,
  imgToVaektor,
  generateVaektorHTML,
} from './index.mjs';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));

test('foley-synth: 12 presets, deterministic noise, hall IR, graph spec, Node-safe no-op', async () => {
  const keys = Object.keys(FOLEY_PRESETS);
  assert.equal(keys.length, 12);
  assert.equal(Object.isFrozen(FOLEY_PRESETS), true);
  for (const id of keys) {
    assert.equal(Object.isFrozen(FOLEY_PRESETS[id]), true);
    const spec = buildFoleyGraphSpec(id);
    assert.equal(spec.presetId, id);
    assert.ok(spec.nodes.length >= 6);
    assert.ok(spec.graph.edges.length >= 6);
    assert.ok(spec.codeSnippet.includes('.catch('));
  }

  for (const kind of ['white', 'pink', 'brown']) {
    const a = generateNoiseSamples(kind, 1024, 1337);
    const b = generateNoiseSamples(kind, 1024, 1337);
    assert.equal(a.length, 1024);
    assert.deepEqual(a, b);
    for (let i = 0; i < a.length; i++) {
      assert.ok(Number.isFinite(a[i]) && a[i] >= -1 && a[i] <= 1);
    }
  }

  const irA = generateHallImpulse(24000, 0.25, 3.2, 4242);
  const irB = generateHallImpulse(24000, 0.25, 3.2, 4242);
  assert.equal(irA.left.length, 6000);
  assert.equal(irA.right.length, 6000);
  assert.deepEqual(irA.left, irB.left);
  assert.deepEqual(irA.right, irB.right);
  assert.equal(irA.sampleRate, 24000);

  const synth = createFoleySynth({ seed: 7, maxVoices: 8 });
  assert.equal(synth.isSupported, false);
  assert.equal(synth.isUnlocked, false);
  assert.equal(await synth.unlock(), false);
  assert.equal(synth.trigger('switch-click'), false);
  assert.equal(synth.setBed('water-bed', 0.5), false);
  assert.equal(synth.getActiveVoices(), 0);
  synth.setMuted(true);
  synth.dispose();
});

test('craft-tokens: 8 palettes, grain SVG URI, CSS invariants, PRNG, safe storage, lifecycle & canvas swap', () => {
  const paletteIds = Object.keys(CRAFT_PALETTES);
  assert.deepEqual(paletteIds, [
    'swiss-dark',
    'museum-paper',
    'celestial-brass',
    'noir-dossier',
    'sumi-ink',
    'botanical-atlas',
    'aurora-fjord',
    'washi-gold',
  ]);
  for (const id of paletteIds) {
    assert.equal(Object.isFrozen(CRAFT_PALETTES[id]), true);
    const css = buildCraftCSS({ palette: id, includeReset: true, includeFoil: true });
    assert.ok(css.includes('@property --vk-foil-angle'));
    assert.ok(css.includes('.vk-foil-card'));
    assert.ok(css.includes('.vk-tabular'));
    assert.ok(css.includes('100dvh'));
    assert.ok(css.includes('safe-area-inset-top'));
    assert.ok(css.includes('clamp('));
    assert.ok(css.includes('overflow-wrap: anywhere'));
    assert.ok(css.includes('prefers-reduced-motion: reduce'));
    assert.ok(!/https?:\/\/(?:cdn\.|unpkg|jsdelivr|fonts\.googleapis|pexels|cdnjs)/i.test(css));
  }

  for (const kind of ['paper', 'film', 'plaster', 'linen', 'noise']) {
    const uri = buildGrainDataURI(kind, 0.05, 128);
    assert.ok(uri.startsWith('data:image/svg+xml,'));
    assert.ok(decodeURIComponent(uri).includes('feTurbulence'));
  }

  const r1 = mulberry32(2027);
  const r2 = mulberry32(2027);
  for (let i = 0; i < 16; i++) {
    const v = r1();
    assert.equal(v, r2());
    assert.ok(v >= 0 && v < 1);
  }

  const store = createSafeStorage('vk-test');
  assert.equal(store.get('missing', 'fallback'), 'fallback');
  assert.equal(store.set('k', { a: 1 }), true);
  assert.deepEqual(store.get('k'), { a: 1 });
  assert.equal(store.remove('k'), true);
  assert.equal(store.get('k', null), null);

  let lastDt = 0;
  const lc = createLifecycleController({
    idleMs: 100000,
    maxDprFine: 2.0,
    maxDprCoarse: 1.5,
    maxPixels: 2073600,
    dtMax: 0.05,
    onFrame: (dt) => { lastDt = dt; },
  });
  assert.equal(lc.computeDpr(3840, 2160, 2.0, false), 0.5);
  assert.equal(lc.computeDpr(800, 600, 3.0, true), 1.5);
  assert.equal(lc.computeDpr(800, 600, 3.0, false), 2.0);
  lc.start();
  const st = lc.tick(1.2);
  assert.equal(st.dt, 0.05);
  assert.equal(lastDt, 0.05);
  assert.equal(st.frameCount, 1);
  assert.equal(st.paused, false);
  lc.stop();

  const fakeCtx = { tag: '2d' };
  const fakeParent = {
    replaced: null,
    replaceChild(next, old) { this.replaced = { next, old }; },
  };
  const nextCanvas = {
    getContext(mode) { return mode === '2d' ? fakeCtx : null; },
  };
  const oldCanvas = {
    parentNode: fakeParent,
    cloneNode(deep) { assert.equal(deep, false); return nextCanvas; },
  };
  const swapped = swapCanvasTo2D(oldCanvas);
  assert.equal(swapped.canvas, nextCanvas);
  assert.equal(swapped.ctx, fakeCtx);
  assert.deepEqual(fakeParent.replaced, { next: nextCanvas, old: oldCanvas });
});

test('sim-kernels: boids Uint32, wave CFL, Gray-Scott, Chladni, LBM, curl, Dijkstra, log-zoom & XL WASM parity', async () => {
  // Boids (Uint32Array + zero row-wrap NaN)
  const boids = createBoidsState(128, { width: 8, height: 6, depth: 8, cellSize: 1.5, seed: 11 });
  assert.ok(boids.cellCounts instanceof Uint32Array);
  assert.ok(boids.cellOffsets instanceof Uint32Array);
  assert.ok(boids.sortedIndices instanceof Uint32Array);
  assert.ok(boids.agentCell instanceof Uint32Array);
  for (let s = 0; s < 5; s++) stepBoids(boids, 0.016, { target: [4, 3, 4], targetWeight: 0.4 });
  assert.equal(boids.cellOffsets[boids.numCells], 128);
  for (let i = 0; i < boids.count; i++) {
    assert.ok(Number.isFinite(boids.px[i]) && boids.px[i] >= 0 && boids.px[i] <= 8);
    assert.ok(Number.isFinite(boids.py[i]) && boids.py[i] >= 0 && boids.py[i] <= 6);
    assert.ok(Number.isFinite(boids.pz[i]) && boids.pz[i] >= 0 && boids.pz[i] <= 8);
  }

  // Wave equation CFL clamp + splat
  const wave = createWaveField(32, 32);
  splatWaveImpulse(wave, 0.5, 0.5, 0.12, 0.8);
  let maxBefore = 0;
  for (let i = 0; i < wave.curr.length; i++) maxBefore = Math.max(maxBefore, Math.abs(wave.curr[i]));
  assert.ok(maxBefore > 0.5);
  for (let s = 0; s < 20; s++) stepWaveField(wave, 0.05, { waveSpeed: 5.0, damping: 0.99 });
  for (let i = 0; i < wave.curr.length; i++) {
    assert.ok(Number.isFinite(wave.curr[i]) && Math.abs(wave.curr[i]) <= 4.0);
  }

  // Gray-Scott all 4 presets
  assert.deepEqual(Object.keys(GRAY_SCOTT_PRESETS), ['coral', 'mitosis', 'spots', 'waves']);
  for (const preset of Object.keys(GRAY_SCOTT_PRESETS)) {
    const gs = createGrayScottState(24, 24, preset, 5);
    stepGrayScott(gs, 4);
    assert.equal(gs.stepCount, 4);
    for (let i = 0; i < gs.u.length; i++) {
      assert.ok(Number.isFinite(gs.u[i]) && gs.u[i] >= 0 && gs.u[i] <= 1);
      assert.ok(Number.isFinite(gs.v[i]) && gs.v[i] >= 0 && gs.v[i] <= 1);
    }
  }

  // Chladni square + circular Bessel
  assert.equal(chladniField(0.5, 0.5, 3, 5, 'square'), 0);
  assert.ok(Number.isFinite(chladniField(0.3, 0.2, 2, 3, 'circular')));
  const sq = createChladniGrains(64, 17);
  stepChladniGrains(sq, 0.016, { n: 3, m: 5, mode: 'square' });
  for (let i = 0; i < sq.count; i++) {
    assert.ok(Number.isFinite(sq.px[i]) && Math.abs(sq.px[i]) <= 1.0);
    assert.ok(Number.isFinite(sq.py[i]) && Math.abs(sq.py[i]) <= 1.0);
  }
  const circ = createChladniGrains(64, 19);
  stepChladniGrains(circ, 0.016, { n: 2, m: 3, mode: 'circular' });
  for (let i = 0; i < circ.count; i++) {
    assert.ok(Math.hypot(circ.px[i], circ.py[i]) <= 1.0001);
  }

  // LBM2D D2Q9
  const lbm = createLBM2D(24, 12, { omega: 1.6, inflow: 0.08, smagorinsky: 0.12 });
  stepLBM2D(lbm, 4);
  assert.equal(lbm.stepCount, 4);
  for (let i = 0; i < lbm.speed.length; i++) {
    assert.ok(Number.isFinite(lbm.rho[i]) && Number.isFinite(lbm.speed[i]));
  }

  // Curl noise 2D (finite + deterministic)
  const c1 = curlNoise2D(1.25, -0.75, 17);
  const c2 = curlNoise2D(1.25, -0.75, 17);
  assert.deepEqual(c1, c2);
  assert.ok(Number.isFinite(c1[0]) && Number.isFinite(c1[1]));

  // Dijkstra grid heap + impassable guard
  const costs = new Float32Array([
    1, 1, 1,
    0, 0, 1,
    1, 1, 1,
  ]);
  const res = dijkstraGrid(costs, 3, 3, 0, 8);
  assert.equal(res.cost, 4);
  assert.deepEqual(Array.from(res.path), [0, 1, 2, 5, 8]);
  const blocked = new Float32Array([
    1, 0, 1,
    0, 0, 1,
    1, 1, 1,
  ]);
  const noPath = dijkstraGrid(blocked, 3, 3, 0, 2);
  assert.equal(noPath.cost, Infinity);
  assert.equal(noPath.path.length, 0);

  // Log-space Float64 zoom precision (femto .. kly)
  const fm = evalLogSpaceZoom(-15, [1e-15, 0], [[2e-15, 0]]);
  assert.ok(fm.label.endsWith('fm'));
  assert.ok(Math.abs(fm.projected[0].x - 1) < 1e-12);
  const nm = evalLogSpaceZoom(-9, [1.5e-9, 0], [[2.5e-9, 0]]);
  assert.ok(nm.label.endsWith('nm'));
  assert.ok(Math.abs(nm.projected[0].x - 1) < 1e-12);
  const kly = evalLogSpaceZoom(21, [1e21, 0], [[2e21, 0]]);
  assert.ok(kly.label.endsWith('kly'));
  assert.ok(Math.abs(kly.projected[0].x - 1) < 1e-12);

  // Freestanding 0-import SIMD128 vaektor-craft-xl.wasm parity
  const wasmPath = path.join(REPO_ROOT, 'docs', 'vaektor-craft-xl.wasm');
  const bytes = await fs.readFile(wasmPath);
  const mod = await WebAssembly.compile(bytes);
  assert.equal(WebAssembly.Module.imports(mod).length, 0);
  const xl = await loadCraftXl(bytes);
  assert.equal(xl.backend, 'xl-simd128');
  assert.equal(xl.stats.zeroImport, true);
  assert.equal(xl.stats.hasSimd128, true);

  const wJs = createWaveField(32, 32);
  splatWaveImpulse(wJs, 0.5, 0.5, 0.14, 0.9);
  const prevCopy = new Float32Array(wJs.prev);
  const currCopy = new Float32Array(wJs.curr);
  const outJs = new Float32Array(32 * 32);
  const outXl = new Float32Array(32 * 32);
  const jsFallback = await loadCraftXl(null);
  assert.equal(jsFallback.backend, 'js');
  jsFallback.stepWave(prevCopy, currCopy, outJs, 32, 32, 0.35, 0.99);
  xl.stepWave(prevCopy, currCopy, outXl, 32, 32, 0.35, 0.99);
  let maxWaveErr = 0;
  for (let i = 0; i < outJs.length; i++) maxWaveErr = Math.max(maxWaveErr, Math.abs(outJs[i] - outXl[i]));
  assert.ok(maxWaveErr < 1e-5, `wave XL parity err ${maxWaveErr}`);

  const gJs = createChladniGrains(128, 33);
  const gXl = createChladniGrains(128, 33);
  jsFallback.stepChladni(gJs.px, gJs.py, gJs.vx, gJs.vy, 128, 3, 5, 0.016, 0.9, 0.86);
  xl.stepChladni(gXl.px, gXl.py, gXl.vx, gXl.vy, 128, 3, 5, 0.016, 0.9, 0.86);
  let maxChlErr = 0;
  for (let i = 0; i < 128; i++) {
    maxChlErr = Math.max(maxChlErr, Math.abs(gJs.px[i] - gXl.px[i]), Math.abs(gJs.py[i] - gXl.py[i]));
  }
  assert.ok(maxChlErr < 1e-5, `chladni XL parity err ${maxChlErr}`);
});

test('shader-craft: 9 GLSL snippets, metadata registry, evalThinFilmRGB & evalBayer4', () => {
  const glslList = [
    THIN_FILM_IRIDESCENCE_GLSL,
    CHROMATIC_CAUSTICS_GLSL,
    DROP_FISHEYE_REFRACTION_GLSL,
    HALFTONE_DITHER_GLSL,
    INK_WASH_PAPER_GLSL,
    BILINEAR_BLUR5_GLSL,
    PSEUDO_HDR_BLOOM_GLSL,
    SILHOUETTE_RIM_GLSL,
    PERIODIC_SHADOW_ATLAS_GLSL,
  ];
  assert.equal(Object.keys(CRAFT_SHADER_SNIPPETS).length, 9);
  for (const snippet of glslList) {
    assert.equal(typeof snippet, 'string');
    assert.ok(snippet.trim().length > 40);
  }
  for (const entry of Object.values(CRAFT_SHADER_SNIPPETS)) {
    assert.ok(entry.glsl.trim().length > 40);
    assert.ok(Array.isArray(entry.uniforms) && entry.uniforms.length > 0);
  }

  const rgb = evalThinFilmRGB(0.85, 420, 1.38);
  assert.equal(rgb.length, 3);
  for (const ch of rgb) assert.ok(Number.isFinite(ch) && ch >= 0 && ch <= 1);
  assert.deepEqual(evalThinFilmRGB(0.85, 420, 1.38), evalThinFilmRGB(-0.85, 420, 1.38));

  const seen = new Set();
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const v = evalBayer4(x, y);
      assert.ok(v >= 0 && v < 1);
      seen.add(v);
    }
  }
  assert.equal(seen.size, 16);
  assert.equal(evalBayer4(-1, -1), evalBayer4(3, 3));
});

test('procedural-textures: 12 PBR/craft kinds & generateMipBlurRGBA fallback', () => {
  assert.equal(PBR_TEXTURE_KINDS.length, 12);
  for (const kind of [
    'pebbles-dome',
    'zellige-glaze',
    'riso-halftone',
    'chamfer-clay',
    'terrazzo-marble',
    'anisotropic-weave',
  ]) {
    assert.ok(PBR_TEXTURE_KINDS.includes(kind));
  }
  for (const kind of PBR_TEXTURE_KINDS) {
    const a = generatePBRTextureSet(kind, 16, 42);
    const b = generatePBRTextureSet(kind, 16, 42);
    assert.equal(a.width, 16);
    assert.equal(a.height, 16);
    assert.equal(a.albedo.length, 16 * 16 * 4);
    assert.equal(a.normal.length, 16 * 16 * 4);
    assert.equal(a.orm.length, 16 * 16 * 4);
    assert.deepEqual(a.albedo, b.albedo);
  }

  const w = 16;
  const h = 16;
  const impulse = new Uint8Array(w * h * 4);
  const center = (8 * w + 8) * 4;
  impulse[center] = 255;
  impulse[center + 3] = 255;
  const blur2 = generateMipBlurRGBA(impulse, w, h, 2);
  const blur6 = generateMipBlurRGBA(impulse, w, h, 6);
  assert.equal(blur2.length, impulse.length);
  assert.ok(blur2[center] < 255 && blur2[center] > 0);
  assert.ok(blur6[center] <= blur2[center]);
  assert.ok(blur2[((8 * w + 9) * 4)] > 0);
});

test('cloth: zero-length edge NaN guard and maxStretch pin tether clamp', () => {
  const degen = createClothGrid({ cols: 3, rows: 3, width: 1.0, height: 1.0, pins: 'top-row' });
  // Collapse vertex 5 onto vertex 4 to create a zero-length edge
  degen.positions[5 * 3] = degen.positions[4 * 3];
  degen.positions[5 * 3 + 1] = degen.positions[4 * 3 + 1];
  degen.positions[5 * 3 + 2] = degen.positions[4 * 3 + 2];
  degen.prevPositions.set(degen.positions);
  stepCloth(degen, 0.016, { wind: [0, 0, 2] });
  for (let i = 0; i < degen.positions.length; i++) {
    assert.ok(Number.isFinite(degen.positions[i]));
  }

  const gusted = createClothGrid({ cols: 4, rows: 6, width: 1.0, height: 1.2, origin: [0, 2, 0], pins: 'top-row' });
  const restPinDists = new Float32Array(gusted.vertexCount);
  for (let i = 0; i < gusted.vertexCount; i++) {
    let best = Infinity;
    for (const pi of gusted.pinIndices) {
      best = Math.min(best, Math.hypot(
        gusted.positions[i * 3] - gusted.positions[pi * 3],
        gusted.positions[i * 3 + 1] - gusted.positions[pi * 3 + 1],
        gusted.positions[i * 3 + 2] - gusted.positions[pi * 3 + 2],
      ));
    }
    restPinDists[i] = best;
  }
  const maxStretch = 1.25;
  for (let s = 0; s < 20; s++) {
    stepCloth(gusted, 0.016, { wind: [0, 0, 45], windGust: 20, maxStretch });
  }
  for (let i = 0; i < gusted.vertexCount; i++) {
    if (gusted.invMass[i] === 0) continue;
    let bestRatio = Infinity;
    for (const pi of gusted.pinIndices) {
      const d = Math.hypot(
        gusted.positions[i * 3] - gusted.positions[pi * 3],
        gusted.positions[i * 3 + 1] - gusted.positions[pi * 3 + 1],
        gusted.positions[i * 3 + 2] - gusted.positions[pi * 3 + 2],
      );
      if (restPinDists[i] > 1e-6) bestRatio = Math.min(bestRatio, d / restPinDists[i]);
    }
    assert.ok(bestRatio <= maxStretch + 1e-4, `vertex ${i} stretched ${bestRatio}`);
  }
});

test('rigid-fracture: fractureVoronoiUV determinism, shared edges, BFS order & impactUV', () => {
  const f1 = fractureVoronoiUV({ width: 2, height: 1, seedPoints: 10, jitter: 0.03, seed: 42 });
  const f2 = fractureVoronoiUV({ width: 2, height: 1, seedPoints: 10, jitter: 0.03, seed: 42 });
  assert.deepEqual(f1, f2);
  assert.equal(f1.cells.length, 10);
  assert.equal(f1.totalEdges, f1.edges.length);
  assert.ok(f1.totalEdges > 0);
  assert.equal(f1.bfsOrder.length, 10);
  const areaSum = f1.cells.reduce((acc, c) => acc + c.area, 0);
  assert.ok(Math.abs(areaSum - 2.0) < 1e-5);
  for (const e of f1.edges) {
    assert.ok(e.cellA >= 0 && e.cellB >= 0 && e.cellA !== e.cellB);
    assert.ok(e.length > 0 && Number.isFinite(e.length));
    assert.equal(e.mid.length, 2);
  }
  const fImpact = fractureVoronoiUV({ width: 1, height: 1, seedPoints: 8, jitter: 0.02, seed: 42, impactUV: [0.95, 0.95] });
  const startCell = fImpact.cells[fImpact.bfsOrder[0]];
  assert.equal(startCell.bfsDepth, 0);
  const startDist = Math.hypot(startCell.site[0] - 0.95, startCell.site[1] - 0.95);
  for (const c of fImpact.cells) {
    assert.ok(startDist <= Math.hypot(c.site[0] - 0.95, c.site[1] - 0.95) + 1e-9);
  }
});

test('scene-blueprint: all 7 templates incl. craft archetypes & hardened invariants', () => {
  assert.equal(BLUEPRINT_TEMPLATES.length, 7);
  for (const tpl of ['interactive-essay', 'kinetic-artifact', 'simulation-lab']) {
    assert.ok(BLUEPRINT_TEMPLATES.includes(tpl));
  }
  for (const tpl of BLUEPRINT_TEMPLATES) {
    const bp = generateSceneBlueprint({ template: tpl, name: 'Craft Bench' });
    const invText = bp.invariants.join(' ');
    assert.ok(invText.includes('visibilitychange'));
    assert.ok(invText.includes('pagehide'));
    assert.ok(invText.includes('prefers-reduced-motion'));
    assert.ok(invText.includes('webglcontextlost'));
    assert.ok(invText.includes("ctx.filter = 'blur(...)'"));
    assert.ok(invText.includes('mulberry32'));
    assert.ok(invText.includes('localStorage'));
  }
});

test('visual-oracle: auditCraftHtml catches defects/warnings and passes clean HTML', () => {
  const bad = `<!doctype html><html><head><script src="https://cdn.jsdelivr.net/npm/x.js"></script></head><body><script>
const gl = c.getContext('webgl2');
const dpr = window.devicePixelRatio;
ctx.filter = 'blur(8px)';
el.style.width = '10px'; const w = el.offsetWidth;
ac.resume();
localStorage.setItem('a','b');
const r = Math.random();
</script></body></html>`;
  const badReport = auditCraftHtml(bad);
  assert.equal(badReport.ok, false);
  assert.ok(badReport.defects.length >= 5);
  assert.ok(badReport.warnings.length >= 6);
  const defectIds = badReport.defects.map((d) => d.id);
  const warnIds = badReport.warnings.map((w) => w.id);
  for (const id of ['external-cdn', 'reduced-motion', 'visibility-pause', 'webgl-context-loss', 'canvas-filter-blur']) {
    assert.ok(defectIds.includes(id), `expected defect ${id}`);
  }
  for (const id of ['dpr-cap', 'forced-reflow', 'uncaught-audio-resume', 'unguarded-localstorage', 'unseeded-random', 'viewport-fit']) {
    assert.ok(warnIds.includes(id), `expected warning ${id}`);
  }

  const clean = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>
body{height:100dvh}@media (prefers-reduced-motion: reduce){*{animation:none}}
</style></head><body><canvas id="c"></canvas><script>
const dpr = Math.min(window.devicePixelRatio || 1, 2);
document.addEventListener('visibilitychange', ()=>{});
window.addEventListener('pagehide', ()=>{});
c.addEventListener('webglcontextlost', (e)=>{ e.preventDefault(); });
const gl = c.getContext('webgl2');
try { localStorage.getItem('k'); } catch {}
</script></body></html>`;
  const cleanReport = auditCraftHtml(clean);
  assert.equal(cleanReport.ok, true);
  assert.equal(cleanReport.score, 100);
  assert.equal(cleanReport.defects.length, 0);
  assert.equal(cleanReport.warnings.length, 0);
});

test('generateVaektorHTML: dark/paper/brass palettes pass auditCraftHtml 100/100 with Canvas2D fallback', () => {
  const img = createPresetImage('neon-crest', 32);
  const asset = imgToVaektor(img, { mode: 'extrude', resolution: 16, name: 'craft-html-test' });
  for (const palette of ['dark', 'paper', 'brass']) {
    const html = generateVaektorHTML(asset, { palette });
    const audit = auditCraftHtml(html);
    assert.equal(audit.ok, true, `${palette}: ${audit.summary}`);
    assert.equal(audit.score, 100, `${palette}: ${JSON.stringify(audit.warnings)}`);
    assert.ok(html.includes('startCanvas2DFallback'));
    assert.ok(html.includes('cloneNode(false)'));
    assert.ok(html.includes('webglcontextlost'));
    assert.ok(html.includes('visibilitychange'));
  }
});
