#!/usr/bin/env node
// Universal setup, configuration generator, and live health/benchmark doctor for vaektor-mcp.
// Zero external dependencies (Node 22+ built-ins only). Zero hardcoded machine paths.

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SERVER_PATH = fileURLToPath(new URL('./vaektor-mcp.mjs', import.meta.url));
const HOME = os.homedir();

const CLIENTS = {
  antigravity: {
    label: 'Antigravity',
    configPath: path.join(HOME, '.gemini', 'config', 'mcp_config.json'),
    rootKey: 'mcpServers',
  },
  'claude-code': {
    label: 'Claude Code',
    cli: (srv) => `claude mcp add vaektor -- node ${srv}`,
    configPath: path.join(HOME, '.claude.json'),
    rootKey: 'mcpServers',
  },
  'claude-desktop': {
    label: 'Claude Desktop',
    configPath:
      process.platform === 'darwin'
        ? path.join(HOME, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json')
        : process.platform === 'win32'
          ? path.join(process.env.APPDATA || path.join(HOME, 'AppData', 'Roaming'), 'Claude', 'claude_desktop_config.json')
          : path.join(HOME, '.config', 'Claude', 'claude_desktop_config.json'),
    rootKey: 'mcpServers',
  },
  cursor: {
    label: 'Cursor',
    configPath: path.join(HOME, '.cursor', 'mcp.json'),
    rootKey: 'mcpServers',
  },
  windsurf: {
    label: 'Windsurf',
    configPath: path.join(HOME, '.codeium', 'windsurf', 'mcp_config.json'),
    rootKey: 'mcpServers',
  },
  vscode: {
    label: 'VS Code',
    configPath: path.join(process.cwd(), '.vscode', 'mcp.json'),
    rootKey: 'servers',
  },
  codex: {
    label: 'OpenAI Codex CLI',
    cli: (srv) => `codex mcp add vaektor -- node ${srv}`,
    configPath: path.join(HOME, '.codex', 'config.toml'),
    toml: (srv) => `[mcp_servers.vaektor]\ncommand = "node"\nargs = ["${srv.replace(/\\/g, '\\\\')}"]\n`,
  },
  generic: {
    label: 'Generic MCP Client',
    configPath: null,
    rootKey: 'mcpServers',
  },
};

function entryFor(clientName) {
  if (clientName === 'vscode') {
    return { type: 'stdio', command: 'node', args: [SERVER_PATH] };
  }
  return { command: 'node', args: [SERVER_PATH] };
}

function buildConfigObject(clientName) {
  const spec = CLIENTS[clientName];
  if (!spec) throw new Error(`Unknown client "${clientName}". Supported: ${Object.keys(CLIENTS).join(', ')}`);
  if (spec.toml) return spec.toml(SERVER_PATH);
  return {
    [spec.rootKey || 'mcpServers']: {
      vaektor: entryFor(clientName),
    },
  };
}

async function cmdConfig(clientName = 'antigravity') {
  const spec = CLIENTS[clientName];
  if (!spec) {
    throw new Error(`Unknown client "${clientName}". Supported: ${Object.keys(CLIENTS).join(', ')}`);
  }
  const cfg = buildConfigObject(clientName);
  if (typeof cfg === 'string') {
    process.stdout.write(`# ${spec.label} (${spec.configPath})\n${cfg}`);
  } else {
    process.stdout.write(`${JSON.stringify(cfg, null, 2)}\n`);
  }
  if (spec.cli) {
    process.stderr.write(`# CLI shortcut:\n# ${spec.cli(SERVER_PATH)}\n`);
  }
}

async function cmdInstall(clientName, writeFlag) {
  const spec = CLIENTS[clientName];
  if (!spec || !spec.configPath) {
    throw new Error(`--install requires a client with a config path: ${Object.keys(CLIENTS).filter((k) => CLIENTS[k].configPath).join(', ')}`);
  }
  if (spec.toml) {
    const snippet = spec.toml(SERVER_PATH);
    let existing = '';
    try { existing = await fs.readFile(spec.configPath, 'utf8'); } catch { /* absent */ }
    const hasSection = existing.includes('[mcp_servers.vaektor]');
    const nextContent = hasSection ? existing : `${existing}${existing && !existing.endsWith('\n') ? '\n' : ''}\n${snippet}`;
    if (!writeFlag) {
      process.stdout.write(JSON.stringify({ mode: 'dry-run', client: clientName, target: spec.configPath, alreadyPresent: hasSection, snippet }, null, 2) + '\n');
      return;
    }
    await fs.mkdir(path.dirname(spec.configPath), { recursive: true });
    await fs.writeFile(spec.configPath, nextContent, 'utf8');
    process.stdout.write(JSON.stringify({ mode: 'written', client: clientName, target: spec.configPath, alreadyPresent: hasSection }, null, 2) + '\n');
    return;
  }

  let existing = {};
  try {
    const raw = await fs.readFile(spec.configPath, 'utf8');
    existing = JSON.parse(raw);
    if (!existing || typeof existing !== 'object' || Array.isArray(existing)) {
      throw new Error(`Existing config ${spec.configPath} is not a JSON object`);
    }
  } catch (err) {
    if (err?.code !== 'ENOENT') throw err;
  }

  const rootKey = spec.rootKey;
  const merged = {
    ...existing,
    [rootKey]: {
      ...(existing[rootKey] && typeof existing[rootKey] === 'object' ? existing[rootKey] : {}),
      vaektor: entryFor(clientName),
    },
  };

  if (!writeFlag) {
    process.stdout.write(JSON.stringify({ mode: 'dry-run', client: clientName, target: spec.configPath, merged }, null, 2) + '\n');
    return;
  }
  await fs.mkdir(path.dirname(spec.configPath), { recursive: true });
  await fs.writeFile(spec.configPath, JSON.stringify(merged, null, 2) + '\n', 'utf8');
  process.stdout.write(JSON.stringify({ mode: 'written', client: clientName, target: spec.configPath }, null, 2) + '\n');
}

function createProbeClient({ framed = false, extraHeaders = [] } = {}) {
  const tSpawn = performance.now();
  const child = spawn(process.execPath, [SERVER_PATH], { stdio: ['pipe', 'pipe', 'pipe'] });
  let buf = Buffer.alloc(0);
  let nextId = 1;
  let stderr = '';
  const pending = new Map();

  child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
  child.stdout.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      if (buf.length === 0) break;
      if (framed) {
        const sep = buf.indexOf('\r\n\r\n');
        if (sep === -1) break;
        const m = /^content-length:\s*(\d+)\s*$/im.exec(buf.subarray(0, sep).toString('ascii'));
        if (!m) break;
        const len = Number.parseInt(m[1], 10);
        if (buf.length < sep + 4 + len) break;
        const msg = JSON.parse(buf.subarray(sep + 4, sep + 4 + len).toString('utf8'));
        buf = buf.subarray(sep + 4 + len);
        const entry = pending.get(msg.id);
        if (entry) { pending.delete(msg.id); entry.resolve(msg); }
      } else {
        const nl = buf.indexOf(0x0a);
        if (nl === -1) break;
        const line = buf.subarray(0, nl).toString('utf8').trim();
        buf = buf.subarray(nl + 1);
        if (!line) continue;
        const msg = JSON.parse(line);
        const entry = pending.get(msg.id);
        if (entry) { pending.delete(msg.id); entry.resolve(msg); }
      }
    }
  });

  const sendRaw = (obj) => {
    const json = JSON.stringify(obj);
    if (framed) {
      const len = Buffer.byteLength(json, 'utf8');
      const headers = [...extraHeaders, `Content-Length: ${len}`].join('\r\n');
      child.stdin.write(`${headers}\r\n\r\n${json}`);
    } else {
      child.stdin.write(`${json}\n`);
    }
  };

  const request = (method, params) => {
    const id = nextId++;
    const t0 = performance.now();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timeout waiting for ${method} (stderr: ${stderr})`));
      }, 8000);
      pending.set(id, {
        resolve: (msg) => {
          clearTimeout(timer);
          resolve({ msg, ms: performance.now() - t0 });
        },
      });
      sendRaw({ jsonrpc: '2.0', id, method, params });
    });
  };

  const notify = (method, params) => sendRaw({ jsonrpc: '2.0', method, params });
  const close = () => new Promise((resolve) => {
    child.once('close', (code) => resolve({ code, stderr }));
    child.stdin.end();
  });
  return { tSpawn, request, notify, close };
}

async function cmdDoctor(asJson) {
  const report = {
    serverPath: SERVER_PATH,
    nodeVersion: process.version,
    protocol: null,
    coldStartMs: 0,
    framing: { ndjson: false, multiHeaderContentLength: false },
    counts: { tools: 0, resources: 0, prompts: 0 },
    metadata: { allToolsAnnotated: false, allToolsOutputSchema: false, hasInstructions: false },
    wasm: { bytes: 0, imports: -1, sha256: null },
    companions: {
      craftXlWasm: { bytes: 0, imports: -1 },
      physicsXlWasm: { bytes: 0, imports: -1 },
    },
    toolLatenciesMs: {},
    batch1000: null,
    compactJsonSavings: null,
    errors: [],
    pass: false,
  };

  // Probe zero-import companion XL WASM32 SIMD128 binaries
  const repoRootUrl = new URL('../', import.meta.url);
  for (const [key, rel] of [
    ['craftXlWasm', 'docs/vaektor-craft-xl.wasm'],
    ['physicsXlWasm', 'docs/vaektor-physics-xl.wasm'],
  ]) {
    try {
      const bytes = await fs.readFile(new URL(rel, repoRootUrl));
      const mod = new WebAssembly.Module(bytes);
      const imports = WebAssembly.Module.imports(mod).length;
      report.companions[key] = { bytes: bytes.byteLength, imports };
      if (imports !== 0) {
        report.errors.push(`Companion ${rel} has ${imports} imports (expected 0)`);
      }
    } catch (err) {
      report.errors.push(`Companion ${rel} probe failed: ${err?.message ?? err}`);
    }
  }

  // 1. NDJSON probe (full 60 tools, 17 resources, 10 prompts, latency & token benchmarks)
  const c = createProbeClient({ framed: false });
  try {
    const init = await c.request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'vaektor-doctor', version: '1.0.0' },
    });
    report.coldStartMs = Number((performance.now() - c.tSpawn).toFixed(2));
    report.protocol = init.msg.result?.protocolVersion ?? null;
    report.metadata.hasInstructions = typeof init.msg.result?.instructions === 'string' && init.msg.result.instructions.length > 40;
    report.framing.ndjson = report.protocol === '2025-06-18';
    c.notify('notifications/initialized', {});

    const toolsList = (await c.request('tools/list')).msg.result?.tools || [];
    const resList = (await c.request('resources/list')).msg.result?.resources || [];
    const promptList = (await c.request('prompts/list')).msg.result?.prompts || [];
    report.counts.tools = toolsList.length;
    report.counts.resources = resList.length;
    report.counts.prompts = promptList.length;
    report.metadata.allToolsAnnotated = toolsList.length > 0 && toolsList.every((t) => t.annotations?.readOnlyHint === true);
    report.metadata.allToolsOutputSchema = toolsList.length > 0 && toolsList.every((t) => Boolean(t.outputSchema));

    const call = async (name, args = {}) => {
      const { msg, ms } = await c.request('tools/call', { name, arguments: args });
      if (!msg.result || msg.result.isError) {
        report.errors.push(`Tool ${name} failed: ${JSON.stringify(msg)}`);
      }
      report.toolLatenciesMs[name] = Number(ms.toFixed(3));
      return msg.result;
    };

    const info = await call('vaektor_info');
    if (info?.structuredContent?.wasm) {
      report.wasm = {
        bytes: info.structuredContent.wasm.bytes,
        imports: info.structuredContent.wasm.imports,
        sha256: info.structuredContent.wasm.sha256,
      };
    }

    const expRes = await call('vaektor_se3_exp', { twist: [0.3, -0.2, 0.5, Math.PI, 0, 0] });
    const p1 = expRes.structuredContent.pose;
    const p2 = [1, 0, 0, 0, 1, 2, 3];
    await call('vaektor_se3_log', { pose: p1 });
    await call('vaektor_se3_jacobian', { twist: [0.2, -0.1, 0.4, 0.3, -0.2, 0.5], inverse: true });
    await call('vaektor_se3_compose', { op: 'geodesic_distance', a: p1, b: p2 });
    await call('vaektor_se3_interpolate', { a: p1, b: p2, t: [0, 0.5, 1] });
    await call('vaektor_ik_2bone', { root: [0, 1.4, 0], target: [0.1, 1.15, 0.35], l1: 0.3, l2: 0.27 });
    await call('vaektor_fk_chain', { bones: [{ name: 'r', rest: [0, 1, 0] }, { name: 'c', parent: 'r', rest: [0, 0.5, 0] }], twists: [[0,0,0,0,0,0],[0,0,0,0,0,0]] });
    const enc = await call('vaektor_pose_codec', { action: 'encode', poses: [p1, p2] });
    await call('vaektor_s2_nearest_pose', { poses: Array.from({ length: 64 }, (_, i) => [1, 0, 0, 0, Math.floor(i / 8) * 10 + (i % 8) * 0.1, 0, 0]), query: [1, 0, 0, 0, 30.22, 0, 0], pageSize: 8 });
    await call('vaektor_s3_filter', { synthetic: { steps: 200, dt: 0.01, spikeEvery: 40, spikeAngle: 1.5 }, omitSeries: true });
    await call('vaektor_convert_pose', { from: 'vaektor', pose: p1, degrees: true });
    await call('vaektor_pipeline', {
      includeIntermediate: false,
      steps: [
        { tool: 'vaektor_se3_compose', arguments: { op: 'relative', a: p1, b: p2 } },
        { tool: 'vaektor_se3_log', arguments: { pose: '$prev.pose' } },
      ],
    });
    const sc = await call('vaektor_verify_selfcheck');
    if (sc?.structuredContent?.pass !== true) report.errors.push('Self-check did not pass');

    // Measure 1,000-twist batch throughput & compact-vs-pretty JSON savings
    const twists1k = Array.from({ length: 1000 }, (_, i) => [
      Math.sin(i * 0.1), Math.cos(i * 0.2), i * 0.001,
      Math.sin(i * 0.05) * 0.8, Math.cos(i * 0.07) * 0.6, 0.15,
    ]);
    const b1k = await c.request('tools/call', { name: 'vaektor_se3_exp', arguments: { twists: twists1k } });
    const compactBytes = Buffer.byteLength(b1k.msg.result.content[0].text, 'utf8');
    const prettyBytes = Buffer.byteLength(JSON.stringify(b1k.msg.result.structuredContent, null, 2), 'utf8');
    report.batch1000 = {
      count: b1k.msg.result.structuredContent.count,
      roundTripMs: Number(b1k.ms.toFixed(2)),
      posesPerSec: Math.round(1000 / (b1k.ms / 1000)),
    };
    report.compactJsonSavings = {
      compactBytes,
      prettyBytes,
      savedBytes: prettyBytes - compactBytes,
      savedPct: Number((((prettyBytes - compactBytes) / prettyBytes) * 100).toFixed(1)),
      encCodecByteLen: enc?.structuredContent?.byteLength ?? null,
    };

    // Read every resource & get every prompt
    for (const r of resList) {
      const rr = await c.request('resources/read', { uri: r.uri });
      if (!rr.msg.result?.contents?.[0]?.text) report.errors.push(`Empty resource ${r.uri}`);
    }
    for (const p of promptList) {
      const pr = await c.request('prompts/get', { name: p.name, arguments: {} });
      if (!pr.msg.result?.messages?.[0]?.content?.text) report.errors.push(`Empty prompt ${p.name}`);
    }
  } finally {
    const { stderr } = await c.close();
    if (stderr) report.errors.push(`NDJSON stderr: ${stderr}`);
  }

  // 2. Multi-header Content-Type + Content-Length framing probe
  const c2 = createProbeClient({
    framed: true,
    extraHeaders: ['Content-Type: application/vscode-jsonrpc; charset=utf-8'],
  });
  try {
    const init = await c2.request('initialize', { protocolVersion: '2025-06-18' });
    const ping = await c2.request('ping');
    report.framing.multiHeaderContentLength =
      init.msg.result?.protocolVersion === '2025-06-18' && Boolean(ping.msg.result);
  } finally {
    const { stderr } = await c2.close();
    if (stderr) report.errors.push(`Framed stderr: ${stderr}`);
  }

  report.pass =
    report.errors.length === 0 &&
    report.framing.ndjson &&
    report.framing.multiHeaderContentLength &&
    report.wasm.bytes === 11054 &&
    report.wasm.imports === 0 &&
    report.companions.craftXlWasm.bytes > 0 &&
    report.companions.craftXlWasm.imports === 0 &&
    report.companions.physicsXlWasm.bytes > 0 &&
    report.companions.physicsXlWasm.imports === 0 &&
    report.counts.tools === 60 &&
    report.counts.resources === 17 &&
    report.counts.prompts === 10 &&
    report.metadata.allToolsAnnotated &&
    report.metadata.allToolsOutputSchema &&
    report.metadata.hasInstructions;

  if (asJson) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    process.stdout.write([
      `VÆKTOR MCP Doctor — ${report.pass ? 'PASS' : 'FAIL'}`,
      `  Protocol:    ${report.protocol} (instructions=${report.metadata.hasInstructions})`,
      `  Framing:     NDJSON=${report.framing.ndjson} · MultiHeader+ContentLength=${report.framing.multiHeaderContentLength}`,
      `  Cold Start:  ${report.coldStartMs} ms`,
      `  WASM:        ${report.wasm.bytes} B · ${report.wasm.imports} imports`,
      `  Companions:  craft-xl=${report.companions.craftXlWasm.bytes} B (${report.companions.craftXlWasm.imports} imp) · physics-xl=${report.companions.physicsXlWasm.bytes} B (${report.companions.physicsXlWasm.imports} imp)`,
      `  Surface:     ${report.counts.tools} tools (annotated=${report.metadata.allToolsAnnotated}, outputSchema=${report.metadata.allToolsOutputSchema}) · ${report.counts.resources} resources · ${report.counts.prompts} prompts`,
      `  1K Batch:    ${report.batch1000?.roundTripMs} ms (${report.batch1000?.posesPerSec} poses/s)`,
      `  CompactJSON: ${report.compactJsonSavings?.compactBytes} B vs ${report.compactJsonSavings?.prettyBytes} B (-${report.compactJsonSavings?.savedPct}%)`,
      report.errors.length ? `  Errors:      ${report.errors.join('; ')}` : '  Errors:      0',
      '',
    ].join('\n'));
  }
  process.exit(report.pass ? 0 : 1);
}

function printHelp() {
  process.stdout.write([
    'vaektor-mcp Setup & Doctor CLI (zero dependencies)',
    '',
    'Usage:',
    '  node mcp/setup.mjs --doctor [--json]           Run live stdio health & latency probe',
    '  node mcp/setup.mjs --config [client]           Print client MCP config JSON/TOML',
    '  node mcp/setup.mjs --install <client> [--write]',
    '                                                 Preview (dry-run) or write client config',
    '',
    `Clients: ${Object.keys(CLIENTS).join(', ')}`,
    '',
  ].join('\n'));
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.length === 0 || argv.includes('--help') || argv.includes('-h')) {
    printHelp();
    return;
  }
  if (argv.includes('--doctor')) {
    await cmdDoctor(argv.includes('--json'));
    return;
  }
  if (argv.includes('--config')) {
    const idx = argv.indexOf('--config');
    const client = argv[idx + 1] && !argv[idx + 1].startsWith('-') ? argv[idx + 1] : 'antigravity';
    await cmdConfig(client);
    return;
  }
  if (argv.includes('--install')) {
    const idx = argv.indexOf('--install');
    const client = argv[idx + 1];
    if (!client || client.startsWith('-')) throw new Error('--install requires a client name');
    await cmdInstall(client, argv.includes('--write'));
    return;
  }
  printHelp();
}

main().catch((err) => {
  process.stderr.write(`[vaektor-mcp setup] ${err?.message ?? err}\n`);
  process.exit(1);
});
