// AETHER DRIFT · SE(3) Orbital Interceptor — Zero-Three.js Raw WebGL2 HDR Renderer
// Features: Orbital Earth LEO skybox, Cook-Torrance GGX PBR, 6 dynamic point lights,
// 4-slot ring-buffered zero-copy XL SIMD128 swarm/shards, additive particles,
// Dual-Kawase linear HDR bloom + boost chromatic aberration + ACES tone mapping.

import {
  buildInterceptorMesh,
  buildGateRingMesh,
  buildDroneMesh,
  buildBossCoreMesh,
  buildBossPylonMesh,
  buildTrenchArchMesh,
  buildBoltMesh,
  buildShardMesh,
} from './geometry.mjs';
import {
  SKY_VERT, SKY_FRAG,
  PBR_VERT, PBR_FRAG,
  SWARM_VERT, SWARM_FRAG,
  PARTICLE_VERT, PARTICLE_FRAG,
  POST_VERT, BRIGHT_FRAG, KAWASE_DOWN_FRAG, KAWASE_UP_FRAG, COMPOSITE_FRAG,
} from './shaders.mjs';

function mat4Identity(out) {
  out.fill(0);
  out[0] = 1; out[5] = 1; out[10] = 1; out[15] = 1;
  return out;
}

function mat4FromQuatTransScale(out, qw, qx, qy, qz, tx, ty, tz, sx, sy, sz) {
  const xx = qx * qx, yy = qy * qy, zz = qz * qz;
  const xy = qx * qy, xz = qx * qz, yz = qy * qz;
  const wx = qw * qx, wy = qw * qy, wz = qw * qz;
  out[0] = (1 - 2 * (yy + zz)) * sx;
  out[1] = 2 * (xy + wz) * sx;
  out[2] = 2 * (xz - wy) * sx;
  out[3] = 0;
  out[4] = 2 * (xy - wz) * sy;
  out[5] = (1 - 2 * (xx + zz)) * sy;
  out[6] = 2 * (yz + wx) * sy;
  out[7] = 0;
  out[8] = 2 * (xz + wy) * sz;
  out[9] = 2 * (yz - wx) * sz;
  out[10] = (1 - 2 * (xx + yy)) * sz;
  out[11] = 0;
  out[12] = tx;
  out[13] = ty;
  out[14] = tz;
  out[15] = 1;
  return out;
}

function mat4Perspective(out, fovRad, aspect, near, far) {
  const f = 1 / Math.tan(fovRad * 0.5);
  const nf = 1 / (near - far);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = (2 * far * near) * nf;
  return out;
}

function mat4LookAt(out, eye, target, up) {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  let zl = Math.hypot(zx, zy, zz) || 1;
  zx /= zl; zy /= zl; zz /= zl;
  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  let xl = Math.hypot(xx, xy, xz) || 1;
  xx /= xl; xy /= xl; xz /= xl;
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
  out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
  out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
  out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  out[15] = 1;
  return out;
}

function mat4Mul(out, a, b) {
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
    out[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

function mat4Invert(out, m) {
  const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3];
  const a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
  const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11];
  const a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (Math.abs(det) < 1e-12) return mat4Identity(out);
  det = 1 / det;
  out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
  out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
  out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
  out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
  out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
  out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
  out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
  out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
  out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
  out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
  return out;
}

function compileShader(gl, type, src, label) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error(`[AETHER-DRIFT] Shader compile failed (${label}): ${log}`);
  }
  return s;
}

function createProgram(gl, vsSrc, fsSrc, label) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc, `${label}.vert`);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc, `${label}.frag`);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(`[AETHER-DRIFT] Program link failed (${label}): ${log}`);
  }
  const u = {};
  const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(prog, i);
    if (!info) continue;
    const baseName = info.name.replace(/\[0\]$/, '');
    u[baseName] = gl.getUniformLocation(prog, baseName);
  }
  return { prog, u };
}

function uploadMesh(gl, geo) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const vboPos = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vboPos);
  gl.bufferData(gl.ARRAY_BUFFER, geo.positions, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

  const vboNorm = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vboNorm);
  gl.bufferData(gl.ARRAY_BUFFER, geo.normals, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

  const vboUv = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vboUv);
  gl.bufferData(gl.ARRAY_BUFFER, geo.uvs, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);

  const ebo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.indices, gl.STATIC_DRAW);
  const indexType = geo.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;

  gl.bindVertexArray(null);
  return { vao, count: geo.indices.length, tris: Math.floor(geo.indices.length / 3), indexType };
}

function pickHdrFormat(gl) {
  const extColorFloat = gl.getExtension('EXT_color_buffer_float');
  const extHalfFloat = gl.getExtension('EXT_color_buffer_half_float');
  const extLinear = gl.getExtension('OES_texture_float_linear');
  if (extColorFloat) {
    return { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, hdr: true, filter: gl.LINEAR };
  }
  if (extHalfFloat) {
    return { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, hdr: true, filter: gl.LINEAR };
  }
  if (extLinear) {
    return { internalFormat: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT, hdr: true, filter: gl.LINEAR };
  }
  return { internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, hdr: false, filter: gl.LINEAR };
}

function createFbo(gl, w, h, fmt, withDepth = false) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, fmt.internalFormat, w, h, 0, fmt.format, fmt.type, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, fmt.filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, fmt.filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

  let depthRb = null;
  if (withDepth) {
    depthRb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depthRb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRb);
  }
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (status !== gl.FRAMEBUFFER_COMPLETE) {
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    if (depthRb) gl.deleteRenderbuffer(depthRb);
    return null;
  }
  return { fbo, tex, depthRb, w, h };
}

function destroyFbo(gl, f) {
  if (!f) return;
  if (f.fbo) gl.deleteFramebuffer(f.fbo);
  if (f.tex) gl.deleteTexture(f.tex);
  if (f.depthRb) gl.deleteRenderbuffer(f.depthRb);
}

export function createAetherRenderer(canvas) {
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    alpha: false,
    depth: true,
    stencil: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  });
  if (!gl) throw new Error('WebGL2 unavailable');

  const colorFmt = pickHdrFormat(gl);

  const progSky = createProgram(gl, SKY_VERT, SKY_FRAG, 'sky');
  const progPbr = createProgram(gl, PBR_VERT, PBR_FRAG, 'pbr');
  const progSwarm = createProgram(gl, SWARM_VERT, SWARM_FRAG, 'swarm');
  const progPart = createProgram(gl, PARTICLE_VERT, PARTICLE_FRAG, 'particles');
  const progBright = createProgram(gl, POST_VERT, BRIGHT_FRAG, 'bright');
  const progDown = createProgram(gl, POST_VERT, KAWASE_DOWN_FRAG, 'down');
  const progUp = createProgram(gl, POST_VERT, KAWASE_UP_FRAG, 'up');
  const progComp = createProgram(gl, POST_VERT, COMPOSITE_FRAG, 'comp');

  const emptyVao = gl.createVertexArray();

  // Static meshes
  const meshes = {
    interceptor: uploadMesh(gl, buildInterceptorMesh()),
    gate: uploadMesh(gl, buildGateRingMesh(3.4)),
    drone: uploadMesh(gl, buildDroneMesh()),
    bossCore: uploadMesh(gl, buildBossCoreMesh()),
    bossPylon: uploadMesh(gl, buildBossPylonMesh()),
    arch: uploadMesh(gl, buildTrenchArchMesh()),
    bolt: uploadMesh(gl, buildBoltMesh()),
    shard: uploadMesh(gl, buildShardMesh()),
  };

  // 4-slot ring-buffered STREAM_DRAW instance VBOs for zero-copy XL SIMD128 swarm (2048 × 8 f32 = 64 KB)
  const SWARM_MAX = 2048;
  const RING_SLOTS = 4;
  const shardGeo = buildShardMesh();
  const swarmRing = [];
  let ringIdx = 0;
  for (let s = 0; s < RING_SLOTS; s++) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const bp = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, bp);
    gl.bufferData(gl.ARRAY_BUFFER, shardGeo.positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    const bn = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, bn);
    gl.bufferData(gl.ARRAY_BUFFER, shardGeo.normals, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

    const bu = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, bu);
    gl.bufferData(gl.ARRAY_BUFFER, shardGeo.uvs, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);

    const bi = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, bi);
    gl.bufferData(gl.ARRAY_BUFFER, shardGeo.indices, gl.STATIC_DRAW);

    const instVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
    gl.bufferData(gl.ARRAY_BUFFER, SWARM_MAX * 8 * 4, gl.STREAM_DRAW);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 32, 0);
    gl.vertexAttribDivisor(3, 1);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, 16);
    gl.vertexAttribDivisor(4, 1);

    gl.bindVertexArray(null);
    swarmRing.push({
      vao,
      instVbo,
      count: shardGeo.indices.length,
      tris: Math.floor(shardGeo.indices.length / 3),
      indexType: shardGeo.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
    });
  }

  // Particle instanced VBO (max 1024 × 8 f32)
  const PART_MAX = 1024;
  const partVao = gl.createVertexArray();
  gl.bindVertexArray(partVao);
  const partVbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, partVbo);
  gl.bufferData(gl.ARRAY_BUFFER, PART_MAX * 8 * 4, gl.STREAM_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
  gl.vertexAttribDivisor(0, 1);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
  gl.vertexAttribDivisor(1, 1);
  gl.bindVertexArray(null);

  let w = 1280, h = 720;
  let sceneFbo = null;
  let bloomA = null, bloomB = null, bloomC = null;
  let hdrActive = colorFmt.hdr;

  function rebuildFbos() {
    destroyFbo(gl, sceneFbo);
    destroyFbo(gl, bloomA);
    destroyFbo(gl, bloomB);
    destroyFbo(gl, bloomC);
    const fmtFallback = { internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, hdr: false, filter: gl.LINEAR };
    sceneFbo = createFbo(gl, w, h, colorFmt, true) || createFbo(gl, w, h, fmtFallback, true);
    hdrActive = Boolean(sceneFbo && colorFmt.hdr && sceneFbo.w === w);
    const bFmt = hdrActive ? colorFmt : fmtFallback;
    const hw = Math.max(16, w >> 1), hh = Math.max(16, h >> 1);
    const qw = Math.max(8, w >> 2), qh = Math.max(8, h >> 2);
    bloomA = createFbo(gl, hw, hh, bFmt, false);
    bloomB = createFbo(gl, qw, qh, bFmt, false);
    bloomC = createFbo(gl, hw, hh, bFmt, false);
  }

  function resize(cssW, cssH, dpr = 1) {
    const rw = Math.max(64, Math.floor(cssW * dpr));
    const rh = Math.max(64, Math.floor(cssH * dpr));
    if (canvas.width === rw && canvas.height === rh && sceneFbo) return;
    w = rw; h = rh;
    canvas.width = w;
    canvas.height = h;
    rebuildFbos();
  }

  const matProj = new Float32Array(16);
  const matView = new Float32Array(16);
  const matVP = new Float32Array(16);
  const matInvVP = new Float32Array(16);
  const matModel = new Float32Array(16);
  const ptPos = new Float32Array(18);
  const ptCol = new Float32Array(18);
  const ptRad = new Float32Array(6);

  const stats = { drawCalls: 0, triangles: 0, hdr: hdrActive };

  function drawMesh(mesh, qw, qx, qy, qz, tx, ty, tz, sx, sy, sz, tint, emCol, emBoost, overrideEm = 0, alpha = 1.0) {
    mat4FromQuatTransScale(matModel, qw, qx, qy, qz, tx, ty, tz, sx, sy, sz);
    gl.uniformMatrix4fv(progPbr.u.uModel, false, matModel);
    gl.uniform3f(progPbr.u.uTint, tint[0], tint[1], tint[2]);
    gl.uniform3f(progPbr.u.uEmissiveCol, emCol[0], emCol[1], emCol[2]);
    gl.uniform1f(progPbr.u.uEmissiveBoost, emBoost);
    gl.uniform1i(progPbr.u.uOverrideEmissive, overrideEm);
    gl.uniform1f(progPbr.u.uAlpha, alpha);
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.count, mesh.indexType, 0);
    stats.drawCalls++;
    stats.triangles += mesh.tris;
  }

  function render(fs) {
    if (!sceneFbo) rebuildFbos();
    stats.drawCalls = 0;
    stats.triangles = 0;
    stats.hdr = hdrActive;

    const aspect = w / Math.max(1, h);
    const fovRad = (fs.camera.fovDeg || 60) * Math.PI / 180;
    mat4Perspective(matProj, fovRad, aspect, 0.3, 420.0);
    mat4LookAt(matView, fs.camera.eye, fs.camera.target, fs.camera.up || [0, 1, 0]);
    mat4Mul(matVP, matProj, matView);
    mat4Invert(matInvVP, matVP);

    // Extract camera right/up vectors from view matrix for billboards
    const camRight = [matView[0], matView[4], matView[8]];
    const camUp = [matView[1], matView[5], matView[9]];
    const sunDir = [-0.42, 0.56, -0.71];
    const bossFactor = fs.bossFactor || 0;

    // 1. Render scene into linear HDR FBO
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo.fbo);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Skybox (Earth from LEO + Rayleigh limb + stars)
    gl.useProgram(progSky.prog);
    gl.uniformMatrix4fv(progSky.u.uInvVP, false, matInvVP);
    gl.uniform3fv(progSky.u.uCamPos, fs.camera.eye);
    gl.uniform3fv(progSky.u.uSunDir, sunDir);
    gl.uniform1f(progSky.u.uTime, fs.time);
    gl.uniform1f(progSky.u.uBossFactor, bossFactor);
    gl.bindVertexArray(emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    stats.drawCalls++;

    // Gather up to 6 dynamic point lights
    const lights = fs.lights || [];
    const ptCount = Math.min(6, lights.length);
    for (let i = 0; i < ptCount; i++) {
      const L = lights[i];
      ptPos[i * 3] = L.pos[0]; ptPos[i * 3 + 1] = L.pos[1]; ptPos[i * 3 + 2] = L.pos[2];
      ptCol[i * 3] = L.col[0]; ptCol[i * 3 + 1] = L.col[1]; ptCol[i * 3 + 2] = L.col[2];
      ptRad[i] = L.rad;
    }

    // 2. PBR Geometry pass
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.useProgram(progPbr.prog);
    gl.uniformMatrix4fv(progPbr.u.uVP, false, matVP);
    gl.uniform3fv(progPbr.u.uCamPos, fs.camera.eye);
    gl.uniform3fv(progPbr.u.uSunDir, sunDir);
    gl.uniform3f(progPbr.u.uSunCol, 2.4, 2.18, 1.85);
    gl.uniform1f(progPbr.u.uBossFactor, bossFactor);
    gl.uniform1f(progPbr.u.uTime, fs.time);
    gl.uniform1i(progPbr.u.uPtCount, ptCount);
    gl.uniform3fv(progPbr.u.uPtPos, ptPos);
    gl.uniform3fv(progPbr.u.uPtCol, ptCol);
    gl.uniform1fv(progPbr.u.uPtRad, ptRad);

    // Orbital trench arches
    for (let i = 0; i < fs.arches.length; i++) {
      const a = fs.arches[i];
      drawMesh(meshes.arch, 1, 0, 0, 0, 0, 0, a.z, 1, 1, 1, [0.85, 0.90, 0.98], [0.2, 0.85, 1.0], 0.2);
    }

    // Energy boost gates
    for (let i = 0; i < fs.gates.length; i++) {
      const g = fs.gates[i];
      if (g.passed) continue;
      const half = g.rot * 0.5;
      drawMesh(meshes.gate, Math.cos(half), 0, 0, Math.sin(half), g.x, g.y, g.z, 1, 1, 1, [0.95, 0.98, 1.0], [0.2, 0.95, 1.0], 1.2 + Math.sin(fs.time * 4 + i) * 0.35);
    }

    // Hostile Sentinel drones
    for (let i = 0; i < fs.enemies.length; i++) {
      const e = fs.enemies[i];
      const tint = e.hitFlash > 0 ? [3.5, 2.2, 2.0] : [1.0, 0.95, 0.95];
      drawMesh(meshes.drone, e.pose[0], e.pose[1], e.pose[2], e.pose[3], e.pose[4], e.pose[5], e.pose[6], e.scale, e.scale, e.scale, tint, [1.0, 0.35, 0.12], 0.9);
    }

    // Boss AEGIS-ZERO & destructible orbiting shield pylons
    if (fs.boss && fs.boss.active) {
      const b = fs.boss;
      const bTint = b.hitFlash > 0 ? [3.6, 2.6, 1.8] : (b.shieldUp ? [0.75, 0.92, 1.25] : [1.25, 0.88, 0.72]);
      drawMesh(meshes.bossCore, b.pose[0], b.pose[1], b.pose[2], b.pose[3], b.pose[4], b.pose[5], b.pose[6], b.scale, b.scale, b.scale, bTint, [1.0, 0.4, 0.12], b.shieldUp ? 1.4 : 2.8);
      for (let i = 0; i < b.pylons.length; i++) {
        const p = b.pylons[i];
        if (p.broken) continue;
        const pTint = p.hitFlash > 0 ? [3.8, 2.8, 2.2] : [0.95, 0.98, 1.0];
        drawMesh(meshes.bossPylon, p.pose[0], p.pose[1], p.pose[2], p.pose[3], p.pose[4], p.pose[5], p.pose[6], 1.15, 1.15, 1.15, pTint, [1.0, 0.32, 0.1], 1.4);
      }
    }

    // Player 6-DOF orbital interceptor
    if (fs.player && fs.player.alive) {
      const p = fs.player;
      const pTint = p.hitFlash > 0 ? [3.2, 1.2, 1.0] : [1.0, 1.02, 1.06];
      drawMesh(meshes.interceptor, p.pose[0], p.pose[1], p.pose[2], p.pose[3], p.pose[4], p.pose[5], p.pose[6], 1.0, 1.0, 1.0, pTint, [0.22, 0.92, 1.0], 0.8 + fs.boostFactor * 2.2);
    }

    // Pure-emissive plasma bolts
    for (let i = 0; i < fs.bolts.length; i++) {
      const bl = fs.bolts[i];
      if (bl.fromPlayer) {
        drawMesh(meshes.bolt, 1, 0, 0, 0, bl.x, bl.y, bl.z, 1.0, 1.0, 1.45, [1, 1, 1], [0.25, 0.95, 1.0], 4.8, 1, 1.0);
      } else {
        drawMesh(meshes.bolt, 1, 0, 0, 0, bl.x, bl.y, bl.z, 1.7, 1.7, 0.9, [1, 1, 1], [1.0, 0.28, 0.12], 5.2, 1, 1.0);
      }
    }

    // 3. Zero-copy XL SIMD128 Swarm & Rigid-Body Fracture Shards (4-slot ring VBO)
    if (fs.swarm && fs.swarm.count > 0 && fs.swarm.data) {
      const slot = swarmRing[ringIdx];
      ringIdx = (ringIdx + 1) % RING_SLOTS;
      const cnt = Math.min(SWARM_MAX, fs.swarm.count);
      gl.useProgram(progSwarm.prog);
      gl.uniformMatrix4fv(progSwarm.u.uVP, false, matVP);
      gl.uniform3fv(progSwarm.u.uCamPos, fs.camera.eye);
      gl.uniform3fv(progSwarm.u.uSunDir, sunDir);
      gl.uniform1f(progSwarm.u.uBossFactor, bossFactor);
      gl.bindVertexArray(slot.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, slot.instVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, fs.swarm.data.subarray(0, cnt * 8));
      gl.drawElementsInstanced(gl.TRIANGLES, slot.count, slot.indexType, 0, cnt);
      stats.drawCalls++;
      stats.triangles += slot.tris * cnt;
    }

    // 4. Additive incandescent particles
    if (fs.particles && fs.particles.count > 0 && fs.particles.data) {
      const cnt = Math.min(PART_MAX, fs.particles.count);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);
      gl.useProgram(progPart.prog);
      gl.uniformMatrix4fv(progPart.u.uVP, false, matVP);
      gl.uniform3fv(progPart.u.uCamRight, camRight);
      gl.uniform3fv(progPart.u.uCamUp, camUp);
      gl.bindVertexArray(partVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, partVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, fs.particles.data.subarray(0, cnt * 8));
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, cnt);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      stats.drawCalls++;
    }

    // 5. Linear HDR Dual-Kawase Bloom + ACES Composite
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.bindVertexArray(emptyVao);

    let bloomTex = sceneFbo.tex;
    if (bloomA && bloomB && bloomC) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomA.fbo);
      gl.viewport(0, 0, bloomA.w, bloomA.h);
      gl.useProgram(progBright.prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sceneFbo.tex);
      gl.uniform1i(progBright.u.uTex, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomB.fbo);
      gl.viewport(0, 0, bloomB.w, bloomB.h);
      gl.useProgram(progDown.prog);
      gl.bindTexture(gl.TEXTURE_2D, bloomA.tex);
      gl.uniform1i(progDown.u.uTex, 0);
      gl.uniform2f(progDown.u.uHalfPixel, 0.5 / bloomA.w, 0.5 / bloomA.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomC.fbo);
      gl.viewport(0, 0, bloomC.w, bloomC.h);
      gl.useProgram(progUp.prog);
      gl.bindTexture(gl.TEXTURE_2D, bloomB.tex);
      gl.uniform1i(progUp.u.uTex, 0);
      gl.uniform2f(progUp.u.uHalfPixel, 0.5 / bloomB.w, 0.5 / bloomB.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      bloomTex = bloomC.tex;
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(progComp.prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sceneFbo.tex);
    gl.uniform1i(progComp.u.uSceneTex, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, bloomTex);
    gl.uniform1i(progComp.u.uBloomTex, 1);
    gl.uniform1f(progComp.u.uBoostFactor, fs.boostFactor || 0);
    gl.uniform1f(progComp.u.uDamageFlash, fs.damageFlash || 0);
    gl.uniform1f(progComp.u.uExposure, fs.exposure || 1.05);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  return {
    resize,
    render,
    getStats: () => ({ ...stats }),
    hdr: hdrActive,
  };
}
