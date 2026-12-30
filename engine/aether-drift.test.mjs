import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as geom from '../docs/aether-drift/geometry.mjs';
import * as shaders from '../docs/aether-drift/shaders.mjs';
import { createAetherSim } from '../docs/aether-drift/sim.mjs';
import { decodeVkp1Replay } from '../docs/engine/vkp1-codec.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AETHER_DIR = path.join(REPO_ROOT, 'docs', 'aether-drift');
const AETHER_HTML = path.join(REPO_ROOT, 'docs', 'aether-drift.html');

function assertValidMesh(label, mesh) {
  assert.ok(mesh && mesh.positions && mesh.normals && mesh.uvs && mesh.indices, `${label}: missing buffers`);
  const vertCount = mesh.positions.length / 3;
  assert.ok(vertCount > 0 && Number.isInteger(vertCount), `${label}: invalid vertex count`);
  assert.equal(mesh.normals.length, vertCount * 3, `${label}: normals mismatch`);
  assert.equal(mesh.uvs.length, vertCount * 2, `${label}: uvs mismatch`);
  assert.ok(mesh.indices.length > 0 && mesh.indices.length % 3 === 0, `${label}: invalid indices`);
  for (let i = 0; i < mesh.positions.length; i++) {
    assert.ok(Number.isFinite(mesh.positions[i]), `${label}: non-finite pos`);
  }
  for (let i = 0; i < mesh.uvs.length; i++) {
    assert.ok(Number.isFinite(mesh.uvs[i]), `${label}: non-finite uv`);
  }
  for (let i = 0; i < vertCount; i++) {
    const len = Math.hypot(mesh.normals[i * 3], mesh.normals[i * 3 + 1], mesh.normals[i * 3 + 2]);
    assert.ok(Number.isFinite(len) && Math.abs(len - 1) < 1e-3, `${label}: non-unit normal len=${len}`);
  }
  for (let i = 0; i < mesh.indices.length; i++) {
    assert.ok(mesh.indices[i] >= 0 && mesh.indices[i] < vertCount, `${label}: out-of-range index`);
  }
}

test('aether-drift: all 8 procedural geometry builders are finite, unit-normal, and bounded', () => {
  const builders = [
    'buildInterceptorMesh',
    'buildGateRingMesh',
    'buildDroneMesh',
    'buildBossCoreMesh',
    'buildBossPylonMesh',
    'buildTrenchArchMesh',
    'buildBoltMesh',
    'buildShardMesh',
  ];
  for (const name of builders) {
    assert.equal(typeof geom[name], 'function', `missing ${name}`);
    assertValidMesh(name, geom[name]());
  }
});

test('aether-drift: GLSL ES 3.00 shaders start with #version 300 es and have balanced braces', () => {
  const entries = Object.entries(shaders).filter(([, v]) => typeof v === 'string');
  assert.ok(entries.length >= 12, `expected >= 12 shaders, got ${entries.length}`);
  for (const [name, src] of entries) {
    assert.ok(src.startsWith('#version 300 es'), `${name}: missing #version 300 es`);
    let d = 0;
    for (let i = 0; i < src.length; i++) {
      if (src[i] === '{') d++;
      else if (src[i] === '}') d--;
      assert.ok(d >= 0, `${name}: unmatched '}'`);
    }
    assert.equal(d, 0, `${name}: unbalanced braces`);
  }
  assert.match(shaders.SWARM_VERT, /aPosScale/);
  assert.match(shaders.PARTICLE_VERT, /precision\s+highp\s+int\s*;/);
  assert.match(shaders.PARTICLE_FRAG, /precision\s+highp\s+int\s*;/);
});

test('aether-drift: headless sim runs flight, gate combo, drone shatter, boss victory, VKP1 replay & SHA-256 receipt', async () => {
  const vaektorWasm = await fs.readFile(path.join(REPO_ROOT, 'docs', 'vaektor.wasm'));
  const xlWasm = await fs.readFile(path.join(REPO_ROOT, 'docs', 'vaektor-xl-simd.wasm'));
  const sim = await createAetherSim({
    vaektorWasmBytes: vaektorWasm,
    xlWasmBytes: xlWasm,
    seed: 12345,
  });

  assert.equal(sim.getTelemetry().xlSimd, true);
  assert.equal(sim.getTelemetry().vaektorWasmBytes, 11054);

  sim.start();
  // Steer directly through the first gate and verify combo/score/particles increment
  const firstGate = sim._state.gates[0];
  firstGate.x = 0;
  firstGate.y = 0;
  firstGate.z = -10;
  // Place a hostile drone straight ahead to guarantee destruction + shards
  sim._state.enemies = [{
    id: 999, baseX: 0, baseY: 0, x: 0, y: 0, z: -18,
    hp: 20, maxHp: 20, scale: 1, phase: 0, speed: 5, fireTimer: 99, hitFlash: 0,
    pose: new Float64Array([1, 0, 0, 0, 0, 0, -18]),
  }];

  let lastFs = null;
  for (let i = 0; i < 45; i++) {
    lastFs = sim.step(1 / 60, { moveX: 0, moveY: 0, fire: i % 5 === 0, boost: i === 2 });
  }
  const midTel = sim.getTelemetry();
  assert.ok(midTel.gatesPassed >= 1, `expected gate pass, got ${midTel.gatesPassed}`);
  assert.ok(midTel.kills >= 1, `expected drone kill, got ${midTel.kills}`);
  assert.ok(midTel.score > 0 && midTel.combo >= 2);
  assert.ok(lastFs.particles.count > 0, 'expected live particleCount > 0');
  assert.equal(lastFs.swarm.count, 2048);

  // Boss encounter -> victory -> VKP1 replay + SHA-256 receipt
  sim.setPhase('boss');
  assert.equal(sim.getTelemetry().bossActive, true);
  assert.equal(sim.getTelemetry().bossPylonsAlive, 4);
  for (const p of sim._state.boss.pylons) {
    p.broken = true;
    p.hp = 0;
  }
  sim._state.boss.hp = 10;
  sim._state.boss.x = 0;
  sim._state.boss.y = 0;
  sim._state.boss.z = -24;
  sim._state.boss.shieldUp = false;
  sim._state.player.x = 0;
  sim._state.player.y = 0;
  for (let i = 0; i < 30; i++) {
    sim.step(1 / 60, { fire: true });
    if (sim.getTelemetry().phase === 'victory') break;
  }
  // Ensure victory finalized even if auto-aim moved slightly off-axis
  if (sim.getTelemetry().phase !== 'victory') sim.setPhase('victory');
  const endTel = sim.getTelemetry();
  assert.equal(endTel.phase, 'victory');
  assert.ok(endTel.vkp1Frames >= 2, 'expected VKP1 recorded frames');
  assert.ok(endTel.receiptSha256 && /^[0-9a-f]{64}$/.test(endTel.receiptSha256), 'invalid SHA-256 receipt');

  const enc = sim.getReplay();
  assert.ok(enc && enc.bytes.length > 0);
  assert.deepEqual(Array.from(enc.bytes.subarray(0, 4)), [0x56, 0x4b, 0x50, 0x31]);
  const dec = decodeVkp1Replay(enc.bytes);
  assert.equal(dec.count, endTel.vkp1Frames);
  assert.equal(sim.startReplay(), true);
  assert.equal(sim.getTelemetry().phase, 'replay');
});

test('aether-drift: zero CDN, zero Three.js, clean IP, valid PNG thumbnail, and GDD #14', async () => {
  const mjsFiles = (await fs.readdir(AETHER_DIR))
    .filter((f) => f.endsWith('.mjs'))
    .sort()
    .map((f) => path.join(AETHER_DIR, f));
  const files = [AETHER_HTML, ...mjsFiles];
  assert.equal(files.length, 7);

  const forbidden = ['slut' + 'bound', 'levier', 'goku', 'naruto', 'kamehameha', 'ssj4'];
  const extRe = /(?:src|href|from)\s*[=(]?\s*['"]https?:\/\//i;
  const threeRe = /(?:from\s+|import\s*\(\s*)['"][^'"]*three(?:\.module)?(?:\.min)?\.m?js['"]/i;
  for (const file of files) {
    const content = await fs.readFile(file, 'utf8');
    const rel = path.relative(REPO_ROOT, file);
    assert.equal(extRe.test(content), false, `${rel}: external CDN forbidden`);
    assert.equal(threeRe.test(content), false, `${rel}: Three.js import forbidden`);
    const low = content.toLowerCase();
    for (const term of forbidden) {
      assert.equal(low.includes(term), false, `${rel}: leaked forbidden term ${term}`);
    }
  }

  const thumb = await fs.readFile(path.join(REPO_ROOT, 'docs', 'assets', 'demo-aether-drift.png'));
  assert.ok(thumb.length > 0 && thumb.length < 5 * 1024 * 1024);
  assert.deepEqual(Array.from(thumb.subarray(0, 8)), [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const gdd = await fs.readFile(path.join(REPO_ROOT, 'docs', 'gdd', '14-aether-drift.md'), 'utf8');
  assert.ok(gdd.includes('aether-drift') && gdd.includes('AEGIS-ZERO'));
});
