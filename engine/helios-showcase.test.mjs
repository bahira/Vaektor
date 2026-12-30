import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as geom from '../docs/helios-showcase/geometry.mjs';
import * as shaders from '../docs/helios-showcase/shaders.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HELIOS_DIR = path.join(REPO_ROOT, 'docs', 'helios-showcase');
const HELIOS_HTML = path.join(REPO_ROOT, 'docs', 'helios-showcase.html');

function assertValidMeshPart(label, part) {
  assert.ok(part && part.positions && part.normals && part.uvs, `${label}: missing buffers`);
  const vertCount = part.positions.length / 3;
  assert.ok(vertCount > 0 && Number.isInteger(vertCount), `${label}: invalid vertex count ${vertCount}`);
  assert.equal(part.normals.length, vertCount * 3, `${label}: normals length mismatch`);
  assert.equal(part.uvs.length, vertCount * 2, `${label}: uvs length mismatch`);

  for (let i = 0; i < part.positions.length; i++) {
    assert.ok(Number.isFinite(part.positions[i]), `${label}: non-finite position at ${i}`);
  }
  for (let i = 0; i < part.uvs.length; i++) {
    assert.ok(Number.isFinite(part.uvs[i]), `${label}: non-finite uv at ${i}`);
  }
  for (let i = 0; i < vertCount; i++) {
    const nx = part.normals[i * 3];
    const ny = part.normals[i * 3 + 1];
    const nz = part.normals[i * 3 + 2];
    const len = Math.hypot(nx, ny, nz);
    assert.ok(Number.isFinite(len) && Math.abs(len - 1) < 1e-3, `${label}: non-unit normal at vertex ${i} (len=${len})`);
  }
  if (part.indices) {
    assert.ok(part.indices.length > 0 && part.indices.length % 3 === 0, `${label}: invalid index count`);
    for (let i = 0; i < part.indices.length; i++) {
      const idx = part.indices[i];
      assert.ok(idx >= 0 && idx < vertCount, `${label}: out-of-range index ${idx} >= ${vertCount}`);
    }
  }
}

test('helios-showcase: all 9 geometry builders produce finite, unit-normal, bounded meshes', () => {
  const builders = [
    'buildPedestalMesh',
    'buildHangarGeometry',
    'buildCoreInnerGeo',
    'buildCoreShellGeo',
    'buildGimbalRingGeo',
    'buildArmBaseGeo',
    'buildArmSegmentGeo',
    'buildGripperGeo',
    'buildDroneProGeo',
  ];

  for (const name of builders) {
    assert.equal(typeof geom[name], 'function', `missing export ${name}`);
    const out = geom[name]();
    assertValidMeshPart(name, out);
    for (const [subKey, subVal] of Object.entries(out)) {
      if (subVal && typeof subVal === 'object' && subVal.positions && subVal.normals && subVal.uvs) {
        assertValidMeshPart(`${name}.${subKey}`, subVal);
      } else if (subKey === 'parts' && subVal && typeof subVal === 'object') {
        for (const [pk, pv] of Object.entries(subVal)) {
          if (pv && pv.positions && pv.normals && pv.uvs) {
            assertValidMeshPart(`${name}.parts.${pk}`, pv);
          }
        }
      }
    }
  }
});

test('helios-showcase: GLSL ES 3.00 shader library is well-formed and matches uniform precision', () => {
  const shaderEntries = Object.entries(shaders).filter(([, v]) => typeof v === 'string');
  assert.ok(shaderEntries.length >= 25, `expected >= 25 shader exports, got ${shaderEntries.length}`);

  for (const [name, src] of shaderEntries) {
    assert.ok(src.startsWith('#version 300 es'), `${name}: must start with #version 300 es`);
    let depth = 0;
    for (let i = 0; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') depth--;
      assert.ok(depth >= 0, `${name}: unmatched closing brace at ${i}`);
    }
    assert.equal(depth, 0, `${name}: unbalanced braces (depth=${depth})`);
  }

  assert.match(shaders.PARTICLE_VERT, /precision\s+highp\s+int\s*;/);
  assert.match(shaders.PARTICLE_FRAG, /precision\s+highp\s+int\s*;/);
  assert.match(shaders.FLOOR_FRAG, /floorRadFade/);
});

test('helios-showcase: zero CDN, zero Three.js, clean IP, valid PNG thumbnail, and GDD #13', async () => {
  const mjsFiles = (await fs.readdir(HELIOS_DIR))
    .filter((f) => f.endsWith('.mjs'))
    .sort()
    .map((f) => path.join(HELIOS_DIR, f));
  const files = [HELIOS_HTML, ...mjsFiles];
  assert.equal(files.length, 8);

  const forbiddenIp = ['slut' + 'bound', 'levier', 'goku', 'naruto', 'kamehameha', 'ssj4'];
  const externalRefRe = /(?:src|href|from)\s*[=(]?\s*['"]https?:\/\//i;
  const threeImportRe = /(?:from\s+|import\s*\(\s*)['"][^'"]*three(?:\.module)?(?:\.min)?\.m?js['"]/i;

  for (const file of files) {
    const content = await fs.readFile(file, 'utf8');
    const rel = path.relative(REPO_ROOT, file);
    assert.equal(externalRefRe.test(content), false, `${rel}: external HTTP(S) CDN ref forbidden`);
    assert.equal(threeImportRe.test(content), false, `${rel}: Three.js import forbidden`);
    const lower = content.toLowerCase();
    for (const term of forbiddenIp) {
      assert.equal(lower.includes(term), false, `${rel}: leaked forbidden term ${term}`);
    }
  }

  const thumbPath = path.join(REPO_ROOT, 'docs', 'assets', 'demo-helios-showcase.png');
  const thumb = await fs.readFile(thumbPath);
  assert.ok(thumb.length > 0 && thumb.length < 5 * 1024 * 1024, `thumbnail size out of bounds: ${thumb.length}`);
  assert.deepEqual(Array.from(thumb.subarray(0, 8)), [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const gddPath = path.join(REPO_ROOT, 'docs', 'gdd', '13-helios-showcase.md');
  const gdd = await fs.readFile(gddPath, 'utf8');
  assert.ok(gdd.includes('helios-showcase') && gdd.includes('80 GP'));
});
