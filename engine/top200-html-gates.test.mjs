import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { auditCraftHtml, auditHtmlDirectoryBatch } from './index.mjs';
import {
  COLOR_GRADE_PRESETS,
  geoIcosahedron,
  geoSuperellipsoid,
  createGL2WithFallback,
  createPostFX,
} from '../docs/vaektor-gl2.mjs';
import { parseGLB } from '../docs/vaektor-glb.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS_DIR = path.join(REPO_ROOT, 'docs');

test('html-gates: all 16/16 docs/*.html pass auditCraftHtml at 100/100 (0 defects, 0 warnings)', async () => {
  const htmlFiles = (await fs.readdir(DOCS_DIR)).filter((f) => f.endsWith('.html')).sort();
  assert.equal(htmlFiles.length, 16);

  const entries = [];
  for (const name of htmlFiles) {
    const html = await fs.readFile(path.join(DOCS_DIR, name), 'utf8');
    const res = auditCraftHtml(html);
    assert.equal(res.ok, true, `${name} failed auditCraftHtml: ${JSON.stringify(res.defects)}`);
    assert.equal(res.score, 100, `${name} score=${res.score}`);
    assert.equal(res.defects.length, 0, `${name} defects=${JSON.stringify(res.defects)}`);
    assert.equal(res.warnings.length, 0, `${name} warnings=${JSON.stringify(res.warnings)}`);
    entries.push({ name, html });
  }

  const batch = auditHtmlDirectoryBatch(entries);
  assert.equal(batch.ok, true);
  assert.equal(batch.total, 16);
  assert.equal(batch.passCount, 16);
  assert.equal(batch.failCount, 0);
  assert.equal(batch.avgScore, 100);
});

test('html-gates: docs/vaektor-gl2.mjs presets, procedural meshes, fallback, and createPostFX.dispose', () => {
  assert.equal(Object.keys(COLOR_GRADE_PRESETS).length, 8);
  assert.ok('velvia-vivid' in COLOR_GRADE_PRESETS);
  assert.ok('nordic-slate' in COLOR_GRADE_PRESETS);
  assert.ok('kintsugi-warm' in COLOR_GRADE_PRESETS);

  const ico = geoIcosahedron(1, 1);
  assert.ok(ico.positions.length > 0 && ico.normals.length === ico.positions.length && ico.indices.length > 0);
  const sup = geoSuperellipsoid(1, 0.8, 1.2, 0.7, 0.7, 16);
  assert.ok(sup.positions.length > 0 && sup.normals.length === sup.positions.length && sup.indices.length > 0);

  const fallbackNull = createGL2WithFallback(null);
  assert.equal(fallbackNull.mode, 'canvas2d');
  assert.equal(typeof fallbackNull.dispose, 'function');
  fallbackNull.dispose();

  const ctx2d = { clearRect() {} };
  const fakeCanvas = {
    width: 64,
    height: 64,
    getContext(kind) {
      return kind === 'webgl2' ? null : ctx2d;
    },
    cloneNode() {
      return { width: 64, height: 64, getContext: () => ctx2d };
    },
    parentNode: { replaceChild() {} },
  };
  const fallback2d = createGL2WithFallback(fakeCanvas);
  assert.equal(fallback2d.mode, 'canvas2d');
  fallback2d.dispose();

  // Exercise createPostFX.dispose idempotently on a minimal mock WebGL2 context
  const deleted = { fbo: 0, rb: 0, tex: 0, vao: 0, prog: 0 };
  const noop = () => {};
  const mockGl = {
    RGBA16F: 0x881a, RGBA8: 0x8058, RGBA: 0x1908, HALF_FLOAT: 0x140b, UNSIGNED_BYTE: 0x1401,
    TEXTURE_2D: 0x0de1, TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_WRAP_S: 0x2802, TEXTURE_WRAP_T: 0x2803, LINEAR: 0x2601, CLAMP_TO_EDGE: 0x812f,
    FRAMEBUFFER: 0x8d40, RENDERBUFFER: 0x8d41, COLOR_ATTACHMENT0: 0x8ce0, DEPTH_ATTACHMENT: 0x8d00,
    DEPTH_COMPONENT24: 0x81a6, FRAMEBUFFER_COMPLETE: 0x8cd5, VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30, COMPILE_STATUS: 0x8b81, LINK_STATUS: 0x8b82,
    getExtension: () => ({}),
    createShader: () => ({}), shaderSource: noop, compileShader: noop,
    getShaderParameter: () => true, getShaderInfoLog: () => '', deleteShader: noop,
    createProgram: () => ({}), attachShader: noop, linkProgram: noop,
    getProgramParameter: () => true, getProgramInfoLog: () => '',
    deleteProgram: () => { deleted.prog++; },
    createVertexArray: () => ({}), bindVertexArray: noop, deleteVertexArray: () => { deleted.vao++; },
    createTexture: () => ({}), bindTexture: noop, texImage2D: noop, texParameteri: noop,
    deleteTexture: () => { deleted.tex++; },
    createFramebuffer: () => ({}), bindFramebuffer: noop, framebufferTexture2D: noop,
    framebufferRenderbuffer: noop, checkFramebufferStatus: () => 0x8cd5,
    deleteFramebuffer: () => { deleted.fbo++; },
    createRenderbuffer: () => ({}), bindRenderbuffer: noop, renderbufferStorage: noop,
    renderbufferStorageMultisample: noop, deleteRenderbuffer: () => { deleted.rb++; },
    getUniformLocation: () => ({}), getParameter: () => 4,
    useProgram: noop, uniform1i: noop, uniform1f: noop, uniform2f: noop,
    enableVertexAttribArray: noop, vertexAttribPointer: noop,
    createBuffer: () => ({}), bindBuffer: noop, bufferData: noop, deleteBuffer: noop,
    viewport: noop, scissor: noop, drawArrays: noop, activeTexture: noop,
    texParameterf: noop, texStorage2D: noop, blitFramebuffer: noop, readBuffer: noop,
    drawBuffers: noop, invalidateFramebuffer: noop,
    clearColor: noop, clear: noop, enable: noop, disable: noop,
    depthMask: noop, colorMask: noop, blendFunc: noop,
    DEPTH_TEST: 0x0b71, BLEND: 0x0be2, CULL_FACE: 0x0b44,
    DEPTH_BUFFER_BIT: 0x100, COLOR_BUFFER_BIT: 0x4000, DEPTH24_STENCIL8: 0x88f0,
    READ_FRAMEBUFFER: 0x8ca8, DRAW_FRAMEBUFFER: 0x8ca9, NEAREST: 0x2600,
    DEPTH_COMPONENT: 0x1902, UNSIGNED_INT: 0x1405, FLOAT: 0x1406,
    TEXTURE_COMPARE_MODE: 0x884c, NONE: 0, DEPTH_COMPONENT32F: 0x8cac,
  };
  const fx = createPostFX(mockGl, { width: 64, height: 64 });
  fx.begin(64, 64);
  assert.equal(typeof fx.dispose, 'function');
  fx.dispose();
  const afterFirst = { ...deleted };
  fx.dispose();
  assert.deepEqual(deleted, afterFirst);
  assert.ok(deleted.prog > 0 && deleted.fbo > 0 && deleted.tex > 0 && deleted.vao > 0);
});

test('html-gates: docs/vaektor-glb.mjs syntax valid and rejects malformed GLBs', () => {
  const chk = spawnSync(process.execPath, ['--check', path.join(DOCS_DIR, 'vaektor-glb.mjs')], { encoding: 'utf8' });
  assert.equal(chk.status, 0, chk.stderr);
  assert.throws(() => parseGLB(new Uint8Array(4).buffer));
  const badMagic = new Uint8Array(20);
  new DataView(badMagic.buffer).setUint32(0, 0xdeadbeef, true);
  assert.throws(() => parseGLB(badMagic.buffer));
  const badJson = new Uint8Array(28);
  const dv = new DataView(badJson.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, 28, true);
  dv.setUint32(12, 8, true);
  dv.setUint32(16, 0x4e4f534a, true);
  badJson.set(new TextEncoder().encode('{{bad}}}'), 20);
  assert.throws(() => parseGLB(badJson.buffer));
});

test('html-gates: raw-webgl2-arena.mjs has 0 .innerHTML and obsidian-caldera.html has escapeHtml + webglcontextlost', async () => {
  const arena = await fs.readFile(path.join(DOCS_DIR, 'raw-webgl2-arena.mjs'), 'utf8');
  assert.equal(arena.includes('.innerHTML'), false);

  const caldera = await fs.readFile(path.join(DOCS_DIR, 'obsidian-caldera.html'), 'utf8');
  assert.equal(caldera.includes('escapeHtml'), true);
  assert.equal(caldera.includes('webglcontextlost'), true);
});
