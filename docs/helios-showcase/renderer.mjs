// Zero-dependency Raw WebGL2 cinema-photorealistic renderer for HELIOS-IX · Autonomous Orbital Foundry.
// Features:
// - 2048x2048 directional shadow map + 9-tap rotated Poisson-disk PCF + slope-scaled bias
// - Analytical multi-light IBL + Cook-Torrance GGX PBR + dual-lobe clearcoat
// - Real-time planar reflection wet hangar floor + Schlick Fresnel + animated raindrop ripples
// - Backlit SSS shader for XPBD cloth banners & magnetic core containment shell
// - 4-slot ring-buffered STREAM_DRAW instanced swarm (32 B/inst zero-copy from XL WASM32 SIMD128)
// - Physical panoramic Orbital Earth + Storm skybox
// - Half-res SSAO + bilateral blur, 32-step jittered Volumetric God-Rays, Dual-Kawase HDR Bloom + Anamorphic streak
// - Stephen Hill ACES Filmic tone mapping + subtle Bokeh DoF + CA + vignette + film grain

import { createProceduralTextures } from './textures.mjs';
import {
  FULLSCREEN_VERT,
  SHADOW_VERT, SHADOW_FRAG,
  SKY_VERT, SKY_FRAG,
  PBR_VERT, PBR_FRAG,
  FLOOR_VERT, FLOOR_FRAG,
  SSS_VERT, SSS_FRAG,
  SWARM_VERT, SWARM_FRAG,
  PARTICLE_VERT, PARTICLE_FRAG,
  XRAY_VERT, XRAY_FRAG,
  SSAO_FRAG, SSAO_BLUR_FRAG,
  GODRAYS_FRAG,
  BRIGHT_FRAG, KAWASE_DOWN_FRAG, KAWASE_UP_FRAG, ANAMORPHIC_FRAG,
  COMPOSITE_FRAG,
} from './shaders.mjs';

export const MOOD_DEFS = {
  'storm-gold': {
    id: 0,
    label: 'STORM GOLD',
    lightDir: [0.56, 0.72, 0.41],
    keyCol: [4.4, 2.95, 1.50],
    skyZenith: [0.008, 0.016, 0.036],
    skyHorizon: [0.075, 0.095, 0.135],
    groundCol: [0.020, 0.018, 0.018],
    fogCol: [0.014, 0.020, 0.034],
    fogDensity: 0.011,
    coreCol: [1.0, 0.52, 0.12],
    volStrength: 0.78,
    bloomStr: 0.36,
    streakStr: 0.16,
    bloomThresh: 1.42,
    exposure: 1.06,
    gradeTint: [1.02, 1.00, 0.96],
    rainStrength: 1.15,
    stormAmt: 0.85,
  },
  'cyber-rain': {
    id: 1,
    label: 'CYBER RAIN',
    lightDir: [-0.48, 0.74, 0.47],
    keyCol: [1.20, 3.05, 4.15],
    skyZenith: [0.005, 0.012, 0.038],
    skyHorizon: [0.030, 0.105, 0.195],
    groundCol: [0.014, 0.020, 0.038],
    fogCol: [0.009, 0.020, 0.044],
    fogDensity: 0.013,
    coreCol: [0.18, 0.86, 1.0],
    volStrength: 0.88,
    bloomStr: 0.42,
    streakStr: 0.22,
    bloomThresh: 1.28,
    exposure: 1.10,
    gradeTint: [0.94, 1.01, 1.06],
    rainStrength: 1.35,
    stormAmt: 1.00,
  },
  'solar-foundry': {
    id: 2,
    label: 'SOLAR FOUNDRY',
    lightDir: [0.64, 0.66, 0.39],
    keyCol: [5.2, 2.95, 1.05],
    skyZenith: [0.022, 0.012, 0.010],
    skyHorizon: [0.20, 0.095, 0.038],
    groundCol: [0.042, 0.022, 0.012],
    fogCol: [0.028, 0.014, 0.008],
    fogDensity: 0.010,
    coreCol: [1.0, 0.42, 0.06],
    volStrength: 0.92,
    bloomStr: 0.44,
    streakStr: 0.20,
    bloomThresh: 1.36,
    exposure: 1.02,
    gradeTint: [1.06, 0.98, 0.90],
    rainStrength: 0.40,
    stormAmt: 0.35,
  },
  'cleanroom': {
    id: 3,
    label: 'CLEANROOM',
    lightDir: [0.42, 0.82, 0.39],
    keyCol: [3.55, 3.78, 4.05],
    skyZenith: [0.032, 0.056, 0.098],
    skyHorizon: [0.16, 0.21, 0.28],
    groundCol: [0.058, 0.068, 0.082],
    fogCol: [0.038, 0.052, 0.076],
    fogDensity: 0.008,
    coreCol: [0.34, 0.84, 1.0],
    volStrength: 0.48,
    bloomStr: 0.28,
    streakStr: 0.10,
    bloomThresh: 1.48,
    exposure: 1.04,
    gradeTint: [0.98, 1.00, 1.03],
    rainStrength: 0.22,
    stormAmt: 0.10,
  },
};

// ---------------------------------------------------------------------------
// Minimal zero-alloc Mat4 / Mat3 helpers (column-major Float32Array)
// ---------------------------------------------------------------------------
function norm3(v, out) {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  out[0] = v[0] / len;
  out[1] = v[1] / len;
  out[2] = v[2] / len;
  return out;
}

function mat4Identity(out) {
  out.fill(0);
  out[0] = 1; out[5] = 1; out[10] = 1; out[15] = 1;
  return out;
}

function mat4Perspective(out, fovy, aspect, near, far) {
  const f = 1.0 / Math.tan(fovy * 0.5);
  const nf = 1.0 / (near - far);
  out.fill(0);
  out[0] = f / Math.max(aspect, 1e-4);
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

function mat4Ortho(out, l, r, b, t, n, f) {
  const lr = 1 / (l - r);
  const bt = 1 / (b - t);
  const nf = 1 / (n - f);
  out.fill(0);
  out[0] = -2 * lr;
  out[5] = -2 * bt;
  out[10] = 2 * nf;
  out[12] = (l + r) * lr;
  out[13] = (t + b) * bt;
  out[14] = (f + n) * nf;
  out[15] = 1;
  return out;
}

function mat4LookAt(out, eye, target, up) {
  let zx = eye[0] - target[0];
  let zy = eye[1] - target[1];
  let zz = eye[2] - target[2];
  let zlen = Math.hypot(zx, zy, zz);
  if (zlen < 1e-6) { zz = 1; zlen = 1; }
  zx /= zlen; zy /= zlen; zz /= zlen;

  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  let xlen = Math.hypot(xx, xy, xz);
  if (xlen < 1e-6) { xx = 1; xy = 0; xz = 0; } else { xx /= xlen; xy /= xlen; xz /= xlen; }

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
  const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
  const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
  const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
  const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];

  for (let i = 0; i < 4; i++) {
    const o = i * 4;
    const b0 = b[o], b1 = b[o + 1], b2 = b[o + 2], b3 = b[o + 3];
    out[o]     = a00 * b0 + a10 * b1 + a20 * b2 + a30 * b3;
    out[o + 1] = a01 * b0 + a11 * b1 + a21 * b2 + a31 * b3;
    out[o + 2] = a02 * b0 + a12 * b1 + a22 * b2 + a32 * b3;
    out[o + 3] = a03 * b0 + a13 * b1 + a23 * b2 + a33 * b3;
  }
  return out;
}

function mat4Invert(out, a) {
  const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
  const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
  const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
  const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];

  const b00 = a00 * a11 - a01 * a10;
  const b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11;
  const b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30;
  const b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31;
  const b11 = a22 * a33 - a23 * a32;

  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (Math.abs(det) < 1e-12) return mat4Identity(out);
  det = 1.0 / det;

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

function mat4FromPose(out, pose, scale = 1) {
  // pose = [qw, qx, qy, qz, tx, ty, tz] (vaektor.wasm convention)
  let qw = pose[0], qx = pose[1], qy = pose[2], qz = pose[3];
  const inv = 1 / (Math.hypot(qw, qx, qy, qz) || 1);
  qw *= inv; qx *= inv; qy *= inv; qz *= inv;
  const x2 = qx + qx, y2 = qy + qy, z2 = qz + qz;
  const xx = qx * x2, xy = qx * y2, xz = qx * z2;
  const yy = qy * y2, yz = qy * z2, zz = qz * z2;
  const wx = qw * x2, wy = qw * y2, wz = qw * z2;
  const s = scale;
  out[0] = (1 - (yy + zz)) * s; out[1] = (xy + wz) * s; out[2] = (xz - wy) * s; out[3] = 0;
  out[4] = (xy - wz) * s; out[5] = (1 - (xx + zz)) * s; out[6] = (yz + wx) * s; out[7] = 0;
  out[8] = (xz + wy) * s; out[9] = (yz - wx) * s; out[10] = (1 - (xx + yy)) * s; out[11] = 0;
  out[12] = pose[4]; out[13] = pose[5]; out[14] = pose[6]; out[15] = 1;
  return out;
}

function normalMatFromMat4(out, m) {
  const a00 = m[0], a01 = m[1], a02 = m[2];
  const a10 = m[4], a11 = m[5], a12 = m[6];
  const a20 = m[8], a21 = m[9], a22 = m[10];
  const b01 = a22 * a11 - a12 * a21;
  const b11 = -a22 * a10 + a12 * a20;
  const b21 = a21 * a10 - a11 * a20;
  const det = a00 * b01 + a01 * b11 + a02 * b21;
  if (Math.abs(det) < 1e-10) {
    out[0] = 1; out[1] = 0; out[2] = 0;
    out[3] = 0; out[4] = 1; out[5] = 0;
    out[6] = 0; out[7] = 0; out[8] = 1;
    return out;
  }
  const inv = 1 / det;
  // Inverse-transpose of upper 3x3 (column-major)
  out[0] = b01 * inv;
  out[1] = b11 * inv;
  out[2] = b21 * inv;
  out[3] = (-a22 * a01 + a02 * a21) * inv;
  out[4] = (a22 * a00 - a02 * a20) * inv;
  out[5] = (-a21 * a00 + a01 * a20) * inv;
  out[6] = (a12 * a01 - a02 * a11) * inv;
  out[7] = (-a12 * a00 + a02 * a10) * inv;
  out[8] = (a11 * a00 - a01 * a10) * inv;
  return out;
}

// ---------------------------------------------------------------------------
// Shader & FBO helpers
// ---------------------------------------------------------------------------
function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh) || 'unknown shader error';
    gl.deleteShader(sh);
    throw new Error(`Shader compile failed: ${log}`);
  }
  return sh;
}

function createProgram(gl, vSrc, fSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fSrc);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog) || 'unknown link error';
    gl.deleteProgram(prog);
    throw new Error(`Program link failed: ${log}`);
  }
  const uniforms = {};
  const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(prog, i);
    if (!info) continue;
    const baseName = info.name.replace(/\[0\]$/, '');
    uniforms[baseName] = gl.getUniformLocation(prog, info.name);
    uniforms[info.name] = uniforms[baseName];
  }
  return { prog, u: uniforms };
}

function makeColorTex(gl, w, h, internalFmt, format, type, linear = true) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, internalFmt, w, h, 0, format, type, null);
  const filt = linear ? gl.LINEAR : gl.NEAREST;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filt);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filt);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

function makeDepthTex(gl, w, h, use24 = true) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  const internal = use24 ? gl.DEPTH_COMPONENT24 : gl.DEPTH_COMPONENT16;
  const type = use24 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, gl.DEPTH_COMPONENT, type, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.NONE);
  return tex;
}

function createTargetFBO(gl, w, h, internalFmt, format, type, withDepthTex = false, use24 = true, linear = true) {
  const fbo = gl.createFramebuffer();
  const color = makeColorTex(gl, w, h, internalFmt, format, type, linear);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);

  let depthTex = null;
  let depthRb = null;
  if (withDepthTex === true) {
    depthTex = makeDepthTex(gl, w, h, use24);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depthTex, 0);
  } else if (withDepthTex === 'rb') {
    depthRb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depthRb);
    gl.renderbufferStorage(gl.RENDERBUFFER, use24 ? gl.DEPTH_COMPONENT24 : gl.DEPTH_COMPONENT16, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRb);
  }

  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.bindRenderbuffer(gl.RENDERBUFFER, null);

  if (!ok) {
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(color);
    if (depthTex) gl.deleteTexture(depthTex);
    if (depthRb) gl.deleteRenderbuffer(depthRb);
    return null;
  }
  return { fbo, color, depthTex, depthRb, w, h };
}

function deleteTargetFBO(gl, target) {
  if (!target) return;
  if (target.fbo) gl.deleteFramebuffer(target.fbo);
  if (target.color) gl.deleteTexture(target.color);
  if (target.depthTex) gl.deleteTexture(target.depthTex);
  if (target.depthRb) gl.deleteRenderbuffer(target.depthRb);
}

// Default unit fallback octahedron in case swarm geometry is missing
function createFallbackDroneGeo() {
  const positions = new Float32Array([
    0, 0, 0.25,  0.14, 0, -0.10,  0, 0.08, -0.05,  -0.14, 0, -0.10,  0, -0.06, -0.05,  0, 0, -0.22,
  ]);
  const normals = new Float32Array([
    0, 0, 1,  1, 0, 0,  0, 1, 0,  -1, 0, 0,  0, -1, 0,  0, 0, -1,
  ]);
  const uvs = new Float32Array(12);
  const indices = new Uint16Array([
    0, 1, 2,  0, 2, 3,  0, 3, 4,  0, 4, 1,
    5, 2, 1,  5, 3, 2,  5, 4, 3,  5, 1, 4,
  ]);
  return { positions, normals, uvs, indices };
}

// ---------------------------------------------------------------------------
// Main Renderer Factory
// ---------------------------------------------------------------------------
export function createHeliosRenderer(canvas, opts = {}) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: Boolean(opts.antialias),
    depth: true,
    stencil: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });
  if (!gl) {
    throw new Error('WebGL2 context unavailable');
  }

  // Safely probe HDR color buffer & float filtering extensions
  const extCBFloat = gl.getExtension('EXT_color_buffer_float');
  const extCBHalf = gl.getExtension('EXT_color_buffer_half_float');
  const extFloatLin = gl.getExtension('OES_texture_float_linear');

  let hdrInternal = gl.RGBA8;
  let hdrType = gl.UNSIGNED_BYTE;
  let hdrLinear = true;
  let isHDR = false;

  if (extCBFloat || extCBHalf) {
    const probe16 = createTargetFBO(gl, 8, 8, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, false, false, true);
    if (probe16) {
      deleteTargetFBO(gl, probe16);
      hdrInternal = gl.RGBA16F;
      hdrType = gl.HALF_FLOAT;
      hdrLinear = true;
      isHDR = true;
    } else if (extCBFloat) {
      const probe32 = createTargetFBO(gl, 8, 8, gl.RGBA32F, gl.RGBA, gl.FLOAT, false, false, Boolean(extFloatLin));
      if (probe32) {
        deleteTargetFBO(gl, probe32);
        hdrInternal = gl.RGBA32F;
        hdrType = gl.FLOAT;
        hdrLinear = Boolean(extFloatLin);
        isHDR = true;
      }
    }
  }

  // Probe DEPTH_COMPONENT24 vs DEPTH_COMPONENT16 support for shadow map & scene depth
  let shadowRes = 2048;
  let shadowUse24 = true;
  let shadowFbo = null;
  let shadowTex = null;

  function initShadowMap() {
    if (shadowFbo) gl.deleteFramebuffer(shadowFbo);
    if (shadowTex) gl.deleteTexture(shadowTex);
    for (const cfg of [
      { res: 2048, u24: true },
      { res: 2048, u24: false },
      { res: 1024, u24: false },
    ]) {
      const fbo = gl.createFramebuffer();
      const tex = makeDepthTex(gl, cfg.res, cfg.res, cfg.u24);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
        shadowFbo = fbo;
        shadowTex = tex;
        shadowRes = cfg.res;
        shadowUse24 = cfg.u24;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.bindTexture(gl.TEXTURE_2D, null);
        return;
      }
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(tex);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  initShadowMap();

  // Clear any harmless probe error flags
  while (gl.getError() !== gl.NO_ERROR) {}

  // Compile all shader programs
  const progShadow = createProgram(gl, SHADOW_VERT, SHADOW_FRAG);
  const progSky = createProgram(gl, SKY_VERT, SKY_FRAG);
  const progPbr = createProgram(gl, PBR_VERT, PBR_FRAG);
  const progFloor = createProgram(gl, FLOOR_VERT, FLOOR_FRAG);
  const progSss = createProgram(gl, SSS_VERT, SSS_FRAG);
  const progSwarm = createProgram(gl, SWARM_VERT, SWARM_FRAG);
  const progPart = createProgram(gl, PARTICLE_VERT, PARTICLE_FRAG);
  const progXray = createProgram(gl, XRAY_VERT, XRAY_FRAG);
  const progSsao = createProgram(gl, FULLSCREEN_VERT, SSAO_FRAG);
  const progSsaoBlur = createProgram(gl, FULLSCREEN_VERT, SSAO_BLUR_FRAG);
  const progGodrays = createProgram(gl, FULLSCREEN_VERT, GODRAYS_FRAG);
  const progBright = createProgram(gl, FULLSCREEN_VERT, BRIGHT_FRAG);
  const progDown = createProgram(gl, FULLSCREEN_VERT, KAWASE_DOWN_FRAG);
  const progUp = createProgram(gl, FULLSCREEN_VERT, KAWASE_UP_FRAG);
  const progAnam = createProgram(gl, FULLSCREEN_VERT, ANAMORPHIC_FRAG);
  const progComp = createProgram(gl, FULLSCREEN_VERT, COMPOSITE_FRAG);

  // Empty VAO for fullscreen triangle passes
  const emptyVao = gl.createVertexArray();

  // Procedural 512x512 mipmapped PBR textures
  const textures = createProceduralTextures(gl);

  // Mesh & resource registries
  const staticMeshes = new Map();
  const dynamicMeshes = new Map();
  let swarmGeoData = createFallbackDroneGeo();
  let swarmState = null;

  // Dynamic particle buffer (instanced divisor 1, stride 8 floats = 32 bytes)
  const MAX_PARTICLES = 4096;
  const partVao = gl.createVertexArray();
  const partVbo = gl.createBuffer();
  gl.bindVertexArray(partVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, partVbo);
  gl.bufferData(gl.ARRAY_BUFFER, MAX_PARTICLES * 8 * 4, gl.STREAM_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
  gl.vertexAttribDivisor(0, 1);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
  gl.vertexAttribDivisor(1, 1);
  gl.bindVertexArray(null);

  // Dynamic SE(3) X-Ray wireframe buffer (stride 7 floats = 28 bytes)
  const MAX_XRAY_VERTS = 16384;
  const xrayVao = gl.createVertexArray();
  const xrayVbo = gl.createBuffer();
  gl.bindVertexArray(xrayVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, xrayVbo);
  gl.bufferData(gl.ARRAY_BUFFER, MAX_XRAY_VERTS * 7 * 4, gl.STREAM_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
  gl.bindVertexArray(null);

  // Render target state
  let width = 1280;
  let height = 720;
  let reflW = 640;
  let reflH = 360;
  let sceneFbo = null;
  let reflFbo = null;
  let ssaoFboA = null;
  let ssaoFboB = null;
  let volFbo = null;
  let brightFbo = null;
  let streakFbo = null;
  let bloomMips = [];
  let hasDepthTex = false;

  function destroyTargets() {
    deleteTargetFBO(gl, sceneFbo); sceneFbo = null;
    deleteTargetFBO(gl, reflFbo); reflFbo = null;
    deleteTargetFBO(gl, ssaoFboA); ssaoFboA = null;
    deleteTargetFBO(gl, ssaoFboB); ssaoFboB = null;
    deleteTargetFBO(gl, volFbo); volFbo = null;
    deleteTargetFBO(gl, brightFbo); brightFbo = null;
    deleteTargetFBO(gl, streakFbo); streakFbo = null;
    for (const m of bloomMips) deleteTargetFBO(gl, m);
    bloomMips = [];
  }

  function allocateTargets(w, h) {
    destroyTargets();
    width = Math.max(2, w | 0);
    height = Math.max(2, h | 0);

    // Main scene HDR FBO with depth texture for SSAO, God-Rays, and DoF
    sceneFbo = createTargetFBO(gl, width, height, hdrInternal, gl.RGBA, hdrType, true, shadowUse24, hdrLinear);
    hasDepthTex = Boolean(sceneFbo && sceneFbo.depthTex);
    if (!sceneFbo) {
      sceneFbo = createTargetFBO(gl, width, height, hdrInternal, gl.RGBA, hdrType, 'rb', shadowUse24, hdrLinear);
      hasDepthTex = false;
    }
    if (!sceneFbo) {
      // Ultimate fallback to RGBA8
      isHDR = false;
      hdrInternal = gl.RGBA8;
      hdrType = gl.UNSIGNED_BYTE;
      hdrLinear = true;
      sceneFbo = createTargetFBO(gl, width, height, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, 'rb', false, true);
    }

    // Real-time planar reflection FBO (capped for silky speed on SwiftShader & mobile)
    const reflScale = Math.min(0.65, 860 / Math.max(width, 1));
    reflW = Math.max(128, Math.round(width * reflScale));
    reflH = Math.max(128, Math.round(height * reflScale));
    reflFbo = createTargetFBO(gl, reflW, reflH, hdrInternal, gl.RGBA, hdrType, 'rb', false, hdrLinear);

    // Half-res SSAO & Volumetric God-Rays
    const hw = Math.max(64, Math.floor(width * 0.5));
    const hh = Math.max(64, Math.floor(height * 0.5));
    ssaoFboA = createTargetFBO(gl, hw, hh, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, false, false, true);
    ssaoFboB = createTargetFBO(gl, hw, hh, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, false, false, true);
    volFbo = createTargetFBO(gl, hw, hh, hdrInternal, gl.RGBA, hdrType, false, false, hdrLinear);

    // Dual-Kawase HDR Bloom pyramid (4 mip levels) + Anamorphic streak
    brightFbo = createTargetFBO(gl, hw, hh, hdrInternal, gl.RGBA, hdrType, false, false, hdrLinear);
    streakFbo = createTargetFBO(gl, Math.max(32, hw >> 1), Math.max(32, hh >> 1), hdrInternal, gl.RGBA, hdrType, false, false, hdrLinear);
    let mw = hw;
    let mh = hh;
    for (let i = 0; i < 4; i++) {
      mw = Math.max(8, mw >> 1);
      mh = Math.max(8, mh >> 1);
      bloomMips.push(createTargetFBO(gl, mw, mh, hdrInternal, gl.RGBA, hdrType, false, false, hdrLinear));
    }
  }

  // Active mood & stats
  let currentMood = MOOD_DEFS['storm-gold'];
  const stats = {
    hdr: isHDR,
    msaa: 1,
    shadowRes,
    reflectionRes: `${reflW}x${reflH}`,
    drawCalls: 0,
    triangles: 0,
  };

  // Scratch matrices & vectors (zero per-frame GC allocation)
  const matProj = new Float32Array(16);
  const matView = new Float32Array(16);
  const matVP = new Float32Array(16);
  const matInvProj = new Float32Array(16);
  const matInvVP = new Float32Array(16);
  const matReflView = new Float32Array(16);
  const matReflVP = new Float32Array(16);
  const matReflInvVP = new Float32Array(16);
  const matLightView = new Float32Array(16);
  const matLightProj = new Float32Array(16);
  const matLightVP = new Float32Array(16);
  const matModelTmp = new Float32Array(16);
  const matNormTmp = new Float32Array(9);
  const matIdentity = mat4Identity(new Float32Array(16));
  const normIdentity = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);

  const lightDir = new Float32Array(3);
  const lightEye = new Float32Array(3);
  const reflEye = new Float32Array(3);
  const reflTarget = new Float32Array(3);
  const camRight = new Float32Array(3);
  const camUp = new Float32Array(3);
  const ptPosFlat = new Float32Array(9);
  const ptColFlat = new Float32Array(9);
  const ptRadFlat = new Float32Array(3);
  const corePosArr = new Float32Array([0, 3.6, 0]);
  const coreColArr = new Float32Array([1, 0.58, 0.16]);
  const zeroVec3 = new Float32Array([0, 0, 0]);
  const oneVec3 = new Float32Array([1, 1, 1]);
  const upY = [0, 1, 0];
  const worldOrigin = [0, 1.5, 0];

  norm3(currentMood.lightDir, lightDir);

  function buildMeshVAO(geo) {
    const pos = geo.positions;
    const nrm = geo.normals;
    const vertCount = Math.floor(pos.length / 3);
    const uvs = geo.uvs && geo.uvs.length >= vertCount * 2 ? geo.uvs : new Float32Array(vertCount * 2);
    const idx = geo.indices;
    const isU32 = idx instanceof Uint32Array;

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    const nrmBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, nrmBuf);
    gl.bufferData(gl.ARRAY_BUFFER, nrm, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

    const uvBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);

    const ebo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);

    gl.bindVertexArray(null);
    return {
      vao, posBuf, nrmBuf, uvBuf, ebo,
      count: idx.length,
      indexType: isU32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
    };
  }

  function bindPbrTextures(u) {
    const bind = (unit, loc, tex) => {
      if (!loc) return;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(loc, unit);
    };
    bind(0, u.uShadowMap, shadowTex);
    bind(1, u.uTexTiAlb, textures.titanium.albedo);
    bind(2, u.uTexTiNrm, textures.titanium.normal);
    bind(3, u.uTexTiRgh, textures.titanium.rough);
    bind(4, u.uTexKapAlb, textures.kapton.albedo);
    bind(5, u.uTexKapNrm, textures.kapton.normal);
    bind(6, u.uTexKapRgh, textures.kapton.rough);
    bind(7, u.uTexCarbAlb, textures.carbon.albedo);
    bind(8, u.uTexCarbNrm, textures.carbon.normal);
    bind(9, u.uTexCarbRgh, textures.carbon.rough);
  }

  function bindCommonLighting(u, eye, vpMat, coreSurge, clipY) {
    if (u.uVP) gl.uniformMatrix4fv(u.uVP, false, vpMat);
    if (u.uCamPos) gl.uniform3f(u.uCamPos, eye[0], eye[1], eye[2]);
    if (u.uLightDir) gl.uniform3fv(u.uLightDir, lightDir);
    if (u.uKeyCol) gl.uniform3fv(u.uKeyCol, currentMood.keyCol);
    if (u.uSkyZenith) gl.uniform3fv(u.uSkyZenith, currentMood.skyZenith);
    if (u.uSkyHorizon) gl.uniform3fv(u.uSkyHorizon, currentMood.skyHorizon);
    if (u.uGroundCol) gl.uniform3fv(u.uGroundCol, currentMood.groundCol);
    if (u.uFogCol) gl.uniform3fv(u.uFogCol, currentMood.fogCol);
    if (u.uFogDensity) gl.uniform1f(u.uFogDensity, currentMood.fogDensity);
    if (u.uCorePos) gl.uniform3fv(u.uCorePos, corePosArr);
    if (u.uCoreCol) gl.uniform3fv(u.uCoreCol, coreColArr);
    if (u.uCoreSurge) gl.uniform1f(u.uCoreSurge, coreSurge);
    if (u.uPtPos) gl.uniform3fv(u.uPtPos, ptPosFlat);
    if (u.uPtCol) gl.uniform3fv(u.uPtCol, ptColFlat);
    if (u.uPtRad) gl.uniform1fv(u.uPtRad, ptRadFlat);
    if (u.uLightVP) gl.uniformMatrix4fv(u.uLightVP, false, matLightVP);
    if (u.uShadowRes) gl.uniform1f(u.uShadowRes, shadowRes);
    if (u.uClipY) gl.uniform1f(u.uClipY, clipY);
  }

  function rebuildSwarmVAOs() {
    if (!swarmState) return;
    const g = swarmGeoData;
    const vertCount = Math.floor(g.positions.length / 3);
    const uvs = g.uvs && g.uvs.length >= vertCount * 2 ? g.uvs : new Float32Array(vertCount * 2);
    const isU32 = g.indices instanceof Uint32Array;

    // Static geometry VBOs shared across the 4 ring-buffer slots
    if (swarmState.posBuf) gl.deleteBuffer(swarmState.posBuf);
    if (swarmState.nrmBuf) gl.deleteBuffer(swarmState.nrmBuf);
    if (swarmState.uvBuf) gl.deleteBuffer(swarmState.uvBuf);
    if (swarmState.ebo) gl.deleteBuffer(swarmState.ebo);
    for (const v of swarmState.vaos) gl.deleteVertexArray(v);

    swarmState.posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, swarmState.posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, g.positions, gl.STATIC_DRAW);

    swarmState.nrmBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, swarmState.nrmBuf);
    gl.bufferData(gl.ARRAY_BUFFER, g.normals, gl.STATIC_DRAW);

    swarmState.uvBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, swarmState.uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);

    swarmState.ebo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, swarmState.ebo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.indices, gl.STATIC_DRAW);

    swarmState.indexCount = g.indices.length;
    swarmState.indexType = isU32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;

    swarmState.vaos = [];
    for (let s = 0; s < 4; s++) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);

      gl.bindBuffer(gl.ARRAY_BUFFER, swarmState.posBuf);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, swarmState.nrmBuf);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, swarmState.uvBuf);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);

      // Zero-copy 32 B/instance layout: [qx, qy, qz, qw, tx, ty, tz, scale]
      gl.bindBuffer(gl.ARRAY_BUFFER, swarmState.ring[s]);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 32, 0);
      gl.vertexAttribDivisor(3, 1);

      gl.enableVertexAttribArray(4);
      gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, 16);
      gl.vertexAttribDivisor(4, 1);

      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, swarmState.ebo);
      swarmState.vaos.push(vao);
    }
    gl.bindVertexArray(null);
  }

  function createInstancedSwarm(maxN = 8192) {
    const cap = Math.max(1, maxN | 0);
    if (swarmState) {
      for (const b of swarmState.ring) gl.deleteBuffer(b);
      for (const v of swarmState.vaos) gl.deleteVertexArray(v);
    }
    const ring = [];
    const byteSize = cap * 8 * 4;
    for (let s = 0; s < 4; s++) {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, byteSize, gl.STREAM_DRAW);
      ring.push(buf);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, null);

    swarmState = {
      maxN: cap,
      ring,
      slot: 0,
      vaos: [],
      posBuf: null, nrmBuf: null, uvBuf: null, ebo: null,
      indexCount: 0,
      indexType: gl.UNSIGNED_SHORT,
      lastCount: 0,
      upload(count, float32View) {
        const n = Math.min(cap, Math.max(0, count | 0));
        if (n <= 0 || !float32View) {
          swarmState.lastCount = 0;
          return;
        }
        swarmState.slot = (swarmState.slot + 1) & 3;
        gl.bindBuffer(gl.ARRAY_BUFFER, swarmState.ring[swarmState.slot]);
        const view = float32View.length > n * 8 ? float32View.subarray(0, n * 8) : float32View;
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, view);
        swarmState.lastCount = n;
      },
    };
    rebuildSwarmVAOs();
    return swarmState;
  }

  function registerStaticMesh(key, geo, matOpts = {}) {
    if (!geo || !geo.positions || !geo.normals || !geo.indices) return;
    if (matOpts.isSwarm || key === 'drone_pro') {
      swarmGeoData = geo;
      if (swarmState) rebuildSwarmVAOs();
      return;
    }
    const old = staticMeshes.get(key);
    if (old) {
      gl.deleteVertexArray(old.vao);
      gl.deleteBuffer(old.posBuf);
      gl.deleteBuffer(old.nrmBuf);
      gl.deleteBuffer(old.uvBuf);
      gl.deleteBuffer(old.ebo);
    }
    const mesh = buildMeshVAO(geo);
    mesh.matOpts = { ...matOpts };
    mesh.isFloor = Boolean(matOpts.isFloor || key === 'hangar_floor');
    mesh.isCoreShell = Boolean(matOpts.isCoreShell || key === 'core_shell');
    staticMeshes.set(key, mesh);
  }

  function createDynamicMesh(key, maxVerts, maxIndices, matOpts = {}) {
    const old = dynamicMeshes.get(key);
    if (old) {
      gl.deleteVertexArray(old.vao);
      gl.deleteBuffer(old.posBuf);
      gl.deleteBuffer(old.nrmBuf);
      gl.deleteBuffer(old.uvBuf);
      gl.deleteBuffer(old.ebo);
    }
    const isU32 = maxVerts > 65535;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, maxVerts * 3 * 4, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    const nrmBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, nrmBuf);
    gl.bufferData(gl.ARRAY_BUFFER, maxVerts * 3 * 4, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

    const uvBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, maxVerts * 2 * 4, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);

    const ebo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, maxIndices * (isU32 ? 4 : 2), gl.DYNAMIC_DRAW);
    gl.bindVertexArray(null);

    const dyn = {
      vao, posBuf, nrmBuf, uvBuf, ebo,
      count: 0,
      indexType: isU32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
      matOpts: { ...matOpts },
      update(positions, normals, uvs, indices) {
        if (positions) {
          gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, positions);
        }
        if (normals) {
          gl.bindBuffer(gl.ARRAY_BUFFER, nrmBuf);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, normals);
        }
        if (uvs) {
          gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, uvs);
        }
        if (indices) {
          dyn.indexType = indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
          gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, indices);
          dyn.count = indices.length;
        }
      },
    };
    dynamicMeshes.set(key, dyn);
    return dyn;
  }

  function setMood(moodId) {
    currentMood = MOOD_DEFS[moodId] || MOOD_DEFS['storm-gold'];
    norm3(currentMood.lightDir, lightDir);
  }

  function resize(cssW, cssH, dprCap = 2) {
    const dpr = Math.min(Math.max(1, window.devicePixelRatio || 1), Math.max(1, dprCap));
    const pw = Math.max(2, Math.round(cssW * dpr));
    const ph = Math.max(2, Math.round(cssH * dpr));
    if (canvas.width !== pw || canvas.height !== ph || !sceneFbo) {
      canvas.width = pw;
      canvas.height = ph;
      allocateTargets(pw, ph);
      stats.reflectionRes = `${reflW}x${reflH}`;
      stats.hdr = isHDR;
    }
  }

  function drawSkyPass(invVP, time, mood) {
    gl.depthMask(false);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.useProgram(progSky.prog);
    const u = progSky.u;
    gl.uniformMatrix4fv(u.uInvVP, false, invVP);
    gl.uniform1f(u.uTime, time);
    gl.uniform3fv(u.uSkyZenith, mood.skyZenith);
    gl.uniform3fv(u.uSkyHorizon, mood.skyHorizon);
    gl.uniform3fv(u.uLightDir, lightDir);
    gl.uniform3fv(u.uKeyCol, mood.keyCol);
    gl.uniform3fv(u.uCoreCol, coreColArr);
    gl.uniform1f(u.uStormAmt, mood.stormAmt);
    gl.uniform1f(u.uMoodId, mood.id);
    gl.bindVertexArray(emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    stats.drawCalls++;
    stats.triangles += 1;
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
  }

  function resolveModel(draw) {
    if (draw.model && draw.model.length === 16) {
      return draw.model;
    }
    if (draw.pose && draw.pose.length >= 7) {
      return mat4FromPose(matModelTmp, draw.pose, draw.scale ?? 1);
    }
    return matIdentity;
  }

  function renderFrame(fs) {
    if (!fs || !sceneFbo) return;
    stats.drawCalls = 0;
    stats.triangles = 0;

    const time = fs.time || 0;
    const cam = fs.cam || { eye: [10, 4.5, 11], target: [0, 2.8, 0], fov: 0.78, near: 0.15, far: 180 };
    const eye = cam.eye;
    const target = cam.target;
    const aspect = width / Math.max(height, 1);
    const near = cam.near || 0.15;
    const far = cam.far || 180;
    const rawFov = Number.isFinite(cam.fov) && cam.fov > 0 ? cam.fov : 0.80;
    const fovRad = rawFov > Math.PI ? rawFov * (Math.PI / 180) : rawFov;
    const fov = Math.max(0.35, Math.min(1.65, fovRad));

    // Camera basis for billboards
    const fx = target[0] - eye[0], fy = target[1] - eye[1], fz = target[2] - eye[2];
    const fl = Math.hypot(fx, fy, fz) || 1;
    const fnx = fx / fl, fny = fy / fl, fnz = fz / fl;
    let rx = -fnz, ry = 0, rz = fnx;
    const rl = Math.hypot(rx, ry, rz);
    if (rl < 1e-4) {
      camRight[0] = 1; camRight[1] = 0; camRight[2] = 0;
    } else {
      camRight[0] = rx / rl; camRight[1] = ry / rl; camRight[2] = rz / rl;
    }
    camUp[0] = camRight[1] * fnz - camRight[2] * fny;
    camUp[1] = camRight[2] * fnx - camRight[0] * fnz;
    camUp[2] = camRight[0] * fny - camRight[1] * fnx;

    // Main camera matrices
    mat4Perspective(matProj, fov, aspect, near, far);
    mat4LookAt(matView, eye, target, upY);
    mat4Mul(matVP, matProj, matView);
    mat4Invert(matInvProj, matProj);
    mat4Invert(matInvVP, matVP);

    // Mirrored planar reflection camera across y = 0
    reflEye[0] = eye[0]; reflEye[1] = -eye[1]; reflEye[2] = eye[2];
    reflTarget[0] = target[0]; reflTarget[1] = -target[1]; reflTarget[2] = target[2];
    mat4LookAt(matReflView, reflEye, reflTarget, upY);
    mat4Mul(matReflVP, matProj, matReflView);
    mat4Invert(matReflInvVP, matReflVP);

    // Directional shadow frustum
    lightEye[0] = lightDir[0] * 26;
    lightEye[1] = lightDir[1] * 26 + 2.5;
    lightEye[2] = lightDir[2] * 26;
    mat4LookAt(matLightView, lightEye, worldOrigin, upY);
    mat4Ortho(matLightProj, -16.5, 16.5, -15.5, 17.5, 2.0, 58.0);
    mat4Mul(matLightVP, matLightProj, matLightView);

    // Core & point lights
    const core = fs.core || { pos: [0, 3.6, 0], radius: 1.0, surge: 0, color: currentMood.coreCol };
    corePosArr[0] = core.pos[0]; corePosArr[1] = core.pos[1]; corePosArr[2] = core.pos[2];
    const surge = Math.max(0, Math.min(2.0, core.surge || 0));
    const cc = core.color || currentMood.coreCol;
    coreColArr[0] = cc[0]; coreColArr[1] = cc[1]; coreColArr[2] = cc[2];

    ptPosFlat.fill(0); ptColFlat.fill(0); ptRadFlat.fill(0.1);
    const pts = fs.pointLights || [];
    for (let i = 0; i < 3; i++) {
      if (i < pts.length && pts[i]) {
        const p = pts[i];
        ptPosFlat[i * 3] = p.pos[0]; ptPosFlat[i * 3 + 1] = p.pos[1]; ptPosFlat[i * 3 + 2] = p.pos[2];
        ptColFlat[i * 3] = p.color[0]; ptColFlat[i * 3 + 1] = p.color[1]; ptColFlat[i * 3 + 2] = p.color[2];
        ptRadFlat[i] = p.radius || 18;
      } else if (i === 0) {
        ptPosFlat[0] = corePosArr[0]; ptPosFlat[1] = corePosArr[1]; ptPosFlat[2] = corePosArr[2];
        const boost = 14 + 34 * surge;
        ptColFlat[0] = cc[0] * boost; ptColFlat[1] = cc[1] * boost; ptColFlat[2] = cc[2] * boost;
        ptRadFlat[0] = 24;
      }
    }

    const staticDraws = fs.staticDraws || [];
    const clothDraws = fs.clothDraws || [];

    // Update dynamic XPBD cloth buffers once per frame
    for (const c of clothDraws) {
      const dm = dynamicMeshes.get(c.key);
      if (dm) dm.update(c.positions, c.normals, c.uvs, c.indices);
    }

    // Upload swarm ring buffer once per frame (zero-copy WASM32 SIMD128 view)
    if (fs.swarm && fs.swarm.count > 0 && fs.swarm.data && swarmState) {
      swarmState.upload(fs.swarm.count, fs.swarm.data);
    } else if (swarmState) {
      swarmState.lastCount = 0;
    }

    // Partition static draws
    const opaqueDraws = [];
    const floorDraws = [];
    const coreShellDraws = [];
    for (let i = 0; i < staticDraws.length; i++) {
      const d = staticDraws[i];
      const m = staticMeshes.get(d.key);
      if (!m) continue;
      if (m.isFloor) floorDraws.push({ d, m });
      else if (m.isCoreShell) coreShellDraws.push({ d, m });
      else opaqueDraws.push({ d, m });
    }

    // ------------------------------------------------------------------
    // PASS 1: 2048x2048 Directional Shadow Depth Map
    // ------------------------------------------------------------------
    if (shadowFbo) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
      gl.viewport(0, 0, shadowRes, shadowRes);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.8, 3.0);

      gl.useProgram(progShadow.prog);
      gl.uniformMatrix4fv(progShadow.u.uLightVP, false, matLightVP);

      for (let i = 0; i < opaqueDraws.length; i++) {
        const { d, m } = opaqueDraws[i];
        if (d.castShadow === false) continue;
        const mdl = resolveModel(d);
        gl.uniformMatrix4fv(progShadow.u.uModel, false, mdl);
        gl.bindVertexArray(m.vao);
        gl.drawElements(gl.TRIANGLES, m.count, m.indexType, 0);
        stats.drawCalls++;
      }

      // Dynamic cloth casts soft billowing shadows onto the hangar floor
      gl.disable(gl.CULL_FACE);
      gl.uniformMatrix4fv(progShadow.u.uModel, false, matIdentity);
      for (const c of clothDraws) {
        const dm = dynamicMeshes.get(c.key);
        if (!dm || dm.count <= 0) continue;
        gl.bindVertexArray(dm.vao);
        gl.drawElements(gl.TRIANGLES, dm.count, dm.indexType, 0);
        stats.drawCalls++;
      }

      gl.disable(gl.POLYGON_OFFSET_FILL);
    }

    // Helper for shared opaque + swarm + cloth + core shell + particles scene draw
    const drawSceneContents = (vpMat, eyePos, clipY, includeFloor, includeParticles) => {
      // Opaque PBR meshes
      gl.useProgram(progPbr.prog);
      if (progPbr.u.uTime) gl.uniform1f(progPbr.u.uTime, time);
      bindPbrTextures(progPbr.u);
      bindCommonLighting(progPbr.u, eyePos, vpMat, surge, clipY);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);

      for (let i = 0; i < opaqueDraws.length; i++) {
        const { d, m } = opaqueDraws[i];
        const mdl = resolveModel(d);
        normalMatFromMat4(matNormTmp, mdl);
        gl.uniformMatrix4fv(progPbr.u.uModel, false, mdl);
        gl.uniformMatrix3fv(progPbr.u.uNormalMat, false, matNormTmp);

        const mo = m.matOpts;
        const matId = d.matId !== undefined ? d.matId : (mo.matId !== undefined ? mo.matId : 0);
        gl.uniform1i(progPbr.u.uMatId, matId);
        gl.uniform1f(progPbr.u.uTexScale, d.texScale !== undefined ? d.texScale : (mo.texScale || 1.0));
        const tint = d.tint || mo.tint || oneVec3;
        gl.uniform3f(progPbr.u.uTint, tint[0], tint[1], tint[2]);
        const emit = d.emissive || mo.emissive || zeroVec3;
        if (typeof emit === 'number') {
          gl.uniform3f(progPbr.u.uEmissive, cc[0] * emit, cc[1] * emit, cc[2] * emit);
        } else {
          gl.uniform3f(progPbr.u.uEmissive, emit[0], emit[1], emit[2]);
        }
        gl.uniform1f(progPbr.u.uRoughnessOv, d.roughness !== undefined ? d.roughness : (mo.roughness !== undefined ? mo.roughness : -1));
        gl.uniform1f(progPbr.u.uMetallicOv, d.metallic !== undefined ? d.metallic : (mo.metallic !== undefined ? mo.metallic : -1));

        gl.bindVertexArray(m.vao);
        gl.drawElements(gl.TRIANGLES, m.count, m.indexType, 0);
        stats.drawCalls++;
        stats.triangles += Math.floor(m.count / 3);
      }

      // Wet hangar floor with planar reflection
      if (includeFloor && floorDraws.length > 0 && reflFbo) {
        gl.useProgram(progFloor.prog);
        gl.uniform1f(progFloor.u.uTime, time);
        bindCommonLighting(progFloor.u, eyePos, vpMat, surge, -999);
        gl.uniformMatrix4fv(progFloor.u.uReflVP, false, matReflVP);
        gl.uniform1f(progFloor.u.uRainStrength, currentMood.rainStrength);

        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, shadowTex); gl.uniform1i(progFloor.u.uShadowMap, 0);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, reflFbo.color); gl.uniform1i(progFloor.u.uReflTex, 1);
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, textures.floor.albedo); gl.uniform1i(progFloor.u.uTexFloorAlb, 2);
        gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, textures.floor.normal); gl.uniform1i(progFloor.u.uTexFloorNrm, 3);
        gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, textures.floor.rough); gl.uniform1i(progFloor.u.uTexFloorRgh, 4);

        for (const { d, m } of floorDraws) {
          const mdl = resolveModel(d);
          gl.uniformMatrix4fv(progFloor.u.uModel, false, mdl);
          gl.uniform1f(progFloor.u.uTexScale, d.texScale !== undefined ? d.texScale : (m.matOpts.texScale || 1.0));
          gl.bindVertexArray(m.vao);
          gl.drawElements(gl.TRIANGLES, m.count, m.indexType, 0);
          stats.drawCalls++;
          stats.triangles += Math.floor(m.count / 3);
        }
      }

      // 8,192 instanced swarm (32 B/inst zero-copy ring buffer)
      if (swarmState && swarmState.lastCount > 0 && swarmState.vaos.length === 4) {
        gl.useProgram(progSwarm.prog);
        bindCommonLighting(progSwarm.u, eyePos, vpMat, surge, clipY);
        gl.enable(gl.CULL_FACE);
        gl.bindVertexArray(swarmState.vaos[swarmState.slot]);
        gl.drawElementsInstanced(gl.TRIANGLES, swarmState.indexCount, swarmState.indexType, 0, swarmState.lastCount);
        stats.drawCalls++;
        stats.triangles += Math.floor(swarmState.indexCount / 3) * swarmState.lastCount;
      }

      // Dynamic backlit SSS XPBD cloth banners (double-sided)
      if (clothDraws.length > 0) {
        gl.useProgram(progSss.prog);
        gl.uniform1f(progSss.u.uTime, time);
        gl.uniform1i(progSss.u.uSssMode, 0);
        bindCommonLighting(progSss.u, eyePos, vpMat, surge, clipY);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, shadowTex); gl.uniform1i(progSss.u.uShadowMap, 0);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, textures.fabric.albedo); gl.uniform1i(progSss.u.uTexFabAlb, 1);
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, textures.fabric.normal); gl.uniform1i(progSss.u.uTexFabNrm, 2);
        gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, textures.fabric.rough); gl.uniform1i(progSss.u.uTexFabRgh, 3);
        gl.uniformMatrix4fv(progSss.u.uModel, false, matIdentity);
        gl.uniformMatrix3fv(progSss.u.uNormalMat, false, normIdentity);
        gl.disable(gl.CULL_FACE);
        for (const c of clothDraws) {
          const dm = dynamicMeshes.get(c.key);
          if (!dm || dm.count <= 0) continue;
          const tint = c.tint || oneVec3;
          gl.uniform3f(progSss.u.uTint, tint[0], tint[1], tint[2]);
          gl.bindVertexArray(dm.vao);
          gl.drawElements(gl.TRIANGLES, dm.count, dm.indexType, 0);
          stats.drawCalls++;
          stats.triangles += Math.floor(dm.count / 3);
        }
      }

      // Translucent Magnetic Core Containment Shell (additive-alpha SSS)
      if (coreShellDraws.length > 0) {
        gl.useProgram(progSss.prog);
        gl.uniform1f(progSss.u.uTime, time);
        gl.uniform1i(progSss.u.uSssMode, 1);
        bindCommonLighting(progSss.u, eyePos, vpMat, surge, clipY);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.depthMask(false);
        gl.disable(gl.CULL_FACE);
        for (const { d, m } of coreShellDraws) {
          const mdl = resolveModel(d);
          normalMatFromMat4(matNormTmp, mdl);
          gl.uniformMatrix4fv(progSss.u.uModel, false, mdl);
          gl.uniformMatrix3fv(progSss.u.uNormalMat, false, matNormTmp);
          const tint = d.tint || oneVec3;
          gl.uniform3f(progSss.u.uTint, tint[0], tint[1], tint[2]);
          gl.bindVertexArray(m.vao);
          gl.drawElements(gl.TRIANGLES, m.count, m.indexType, 0);
          stats.drawCalls++;
          stats.triangles += Math.floor(m.count / 3);
        }
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }

      // Particles (sparks additive, cryo-steam alpha, rain streaks alpha)
      if (includeParticles && fs.particles) {
        const p = fs.particles;
        gl.useProgram(progPart.prog);
        gl.uniformMatrix4fv(progPart.u.uVP, false, vpMat);
        gl.uniform3fv(progPart.u.uCamRight, camRight);
        gl.uniform3fv(progPart.u.uCamUp, camUp);
        gl.enable(gl.BLEND);
        gl.depthMask(false);
        gl.disable(gl.CULL_FACE);
        gl.bindVertexArray(partVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, partVbo);

        const drawPool = (arr, cnt, mode, additive) => {
          const n = Math.min(MAX_PARTICLES, Math.max(0, cnt | 0));
          if (!arr || n <= 0) return;
          gl.blendFunc(gl.SRC_ALPHA, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
          gl.uniform1i(progPart.u.uMode, mode);
          const view = arr.length > n * 8 ? arr.subarray(0, n * 8) : arr;
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, view);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n);
          stats.drawCalls++;
          stats.triangles += n * 2;
        };

        drawPool(p.steam, p.steamCount, 1, false);
        drawPool(p.rain, p.rainCount, 2, false);
        drawPool(p.sparks, p.sparkCount, 0, true);

        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }
    };

    // ------------------------------------------------------------------
    // PASS 2: Real-Time Planar Reflection Pass (mirrored across y = 0)
    // ------------------------------------------------------------------
    if (reflFbo && floorDraws.length > 0) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, reflFbo.fbo);
      gl.viewport(0, 0, reflW, reflH);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      drawSkyPass(matReflInvVP, time, currentMood);
      drawSceneContents(matReflVP, reflEye, -0.02, false, false);
      // Include additive sparks inside reflection too for dramatic wet-floor sparkles
      if (fs.particles && fs.particles.sparks && fs.particles.sparkCount > 0) {
        const n = Math.min(MAX_PARTICLES, fs.particles.sparkCount | 0);
        gl.useProgram(progPart.prog);
        gl.uniformMatrix4fv(progPart.u.uVP, false, matReflVP);
        gl.uniform3fv(progPart.u.uCamRight, camRight);
        gl.uniform3fv(progPart.u.uCamUp, camUp);
        gl.uniform1i(progPart.u.uMode, 0);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.depthMask(false);
        gl.bindVertexArray(partVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, partVbo);
        const view = fs.particles.sparks.length > n * 8 ? fs.particles.sparks.subarray(0, n * 8) : fs.particles.sparks;
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, view);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        stats.drawCalls++;
      }
    }

    // ------------------------------------------------------------------
    // PASS 3: Main Linear HDR Scene Pass
    // ------------------------------------------------------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo.fbo);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    drawSkyPass(matInvVP, time, currentMood);
    drawSceneContents(matVP, eye, -999, true, true);

    // Optional SE(3) X-Ray wireframe overlay
    if (fs.xray && fs.xray.enabled && fs.xray.lines && fs.xray.lineCount > 0) {
      const verts = Math.min(MAX_XRAY_VERTS, (fs.xray.lineCount | 0) * 2);
      gl.useProgram(progXray.prog);
      gl.uniformMatrix4fv(progXray.u.uVP, false, matVP);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);
      gl.bindVertexArray(xrayVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, xrayVbo);
      const view = fs.xray.lines.length > verts * 7 ? fs.xray.lines.subarray(0, verts * 7) : fs.xray.lines;
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, view);
      gl.drawArrays(gl.LINES, 0, verts);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      stats.drawCalls++;
    }

    // ------------------------------------------------------------------
    // PASS 4: Half-Res SSAO + Bilateral Blur (when depth texture available)
    // ------------------------------------------------------------------
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(emptyVao);

    let aoReady = false;
    if (hasDepthTex && sceneFbo.depthTex && ssaoFboA && ssaoFboB) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, ssaoFboA.fbo);
      gl.viewport(0, 0, ssaoFboA.w, ssaoFboA.h);
      gl.useProgram(progSsao.prog);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sceneFbo.depthTex); gl.uniform1i(progSsao.u.uDepthTex, 0);
      gl.uniformMatrix4fv(progSsao.u.uInvProj, false, matInvProj);
      gl.uniformMatrix4fv(progSsao.u.uProj, false, matProj);
      gl.uniform2f(progSsao.u.uInvRes, 1 / ssaoFboA.w, 1 / ssaoFboA.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // Separable bilateral blur H -> V
      gl.useProgram(progSsaoBlur.prog);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, sceneFbo.depthTex); gl.uniform1i(progSsaoBlur.u.uDepthTex, 1);

      gl.bindFramebuffer(gl.FRAMEBUFFER, ssaoFboB.fbo);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ssaoFboA.color); gl.uniform1i(progSsaoBlur.u.uAoTex, 0);
      gl.uniform2f(progSsaoBlur.u.uDir, 1.5 / ssaoFboA.w, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, ssaoFboA.fbo);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ssaoFboB.color); gl.uniform1i(progSsaoBlur.u.uAoTex, 0);
      gl.uniform2f(progSsaoBlur.u.uDir, 0, 1.5 / ssaoFboA.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      aoReady = true;
    }

    // ------------------------------------------------------------------
    // PASS 5: 32-Step Jittered Volumetric God-Rays (Shadow Map + Mie)
    // ------------------------------------------------------------------
    let volReady = false;
    if (hasDepthTex && sceneFbo.depthTex && shadowTex && volFbo) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, volFbo.fbo);
      gl.viewport(0, 0, volFbo.w, volFbo.h);
      gl.useProgram(progGodrays.prog);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sceneFbo.depthTex); gl.uniform1i(progGodrays.u.uDepthTex, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, shadowTex); gl.uniform1i(progGodrays.u.uShadowMap, 1);
      gl.uniformMatrix4fv(progGodrays.u.uInvVP, false, matInvVP);
      gl.uniformMatrix4fv(progGodrays.u.uLightVP, false, matLightVP);
      gl.uniform3f(progGodrays.u.uCamPos, eye[0], eye[1], eye[2]);
      gl.uniform3fv(progGodrays.u.uLightDir, lightDir);
      gl.uniform3fv(progGodrays.u.uKeyCol, currentMood.keyCol);
      gl.uniform3fv(progGodrays.u.uCorePos, corePosArr);
      gl.uniform3fv(progGodrays.u.uCoreCol, coreColArr);
      gl.uniform1f(progGodrays.u.uCoreSurge, surge);
      gl.uniform1f(progGodrays.u.uVolStrength, currentMood.volStrength);
      gl.uniform1f(progGodrays.u.uTime, time);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      volReady = true;
    }

    // ------------------------------------------------------------------
    // PASS 6: Dual-Kawase HDR Bloom Pyramid + Anamorphic Streak
    // ------------------------------------------------------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, brightFbo.fbo);
    gl.viewport(0, 0, brightFbo.w, brightFbo.h);
    gl.useProgram(progBright.prog);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sceneFbo.color); gl.uniform1i(progBright.u.uTex, 0);
    gl.uniform1f(progBright.u.uThreshold, isHDR ? currentMood.bloomThresh : 0.72);
    gl.uniform1f(progBright.u.uKnee, 0.48);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Downsample chain
    gl.useProgram(progDown.prog);
    let srcTex = brightFbo.color;
    let srcW = brightFbo.w;
    let srcH = brightFbo.h;
    for (let i = 0; i < bloomMips.length; i++) {
      const dst = bloomMips[i];
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
      gl.viewport(0, 0, dst.w, dst.h);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, srcTex); gl.uniform1i(progDown.u.uTex, 0);
      gl.uniform2f(progDown.u.uHalfPixel, 0.5 / srcW, 0.5 / srcH);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      srcTex = dst.color; srcW = dst.w; srcH = dst.h;
    }

    // Anamorphic horizontal streak from mip 1
    const streakSrc = bloomMips[Math.min(1, bloomMips.length - 1)];
    gl.bindFramebuffer(gl.FRAMEBUFFER, streakFbo.fbo);
    gl.viewport(0, 0, streakFbo.w, streakFbo.h);
    gl.useProgram(progAnam.prog);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, streakSrc.color); gl.uniform1i(progAnam.u.uTex, 0);
    gl.uniform2f(progAnam.u.uInvRes, 1 / streakSrc.w, 1 / streakSrc.h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Upsample chain
    gl.useProgram(progUp.prog);
    for (let i = bloomMips.length - 2; i >= 0; i--) {
      const src = bloomMips[i + 1];
      const dst = bloomMips[i];
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
      gl.viewport(0, 0, dst.w, dst.h);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.color); gl.uniform1i(progUp.u.uTex, 0);
      gl.uniform2f(progUp.u.uHalfPixel, 0.5 / src.w, 0.5 / src.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // ------------------------------------------------------------------
    // PASS 7: Final ACES Filmic Composite to Screen
    // ------------------------------------------------------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.useProgram(progComp.prog);
    const cu = progComp.u;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sceneFbo.color); gl.uniform1i(cu.uSceneTex, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, sceneFbo.depthTex || shadowTex); gl.uniform1i(cu.uDepthTex, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, aoReady ? ssaoFboA.color : sceneFbo.color); gl.uniform1i(cu.uAoTex, 2);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, volReady ? volFbo.color : sceneFbo.color); gl.uniform1i(cu.uVolTex, 3);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, bloomMips[0].color); gl.uniform1i(cu.uBloomTex, 4);
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, streakFbo.color); gl.uniform1i(cu.uStreakTex, 5);

    const focusDist = Math.hypot(target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]);
    gl.uniform2f(cu.uInvRes, 1 / width, 1 / height);
    gl.uniform1f(cu.uTime, time);
    gl.uniform1f(cu.uExposure, currentMood.exposure * (1.0 + surge * 0.14));
    gl.uniform1f(cu.uBloomStr, currentMood.bloomStr + surge * 0.24);
    gl.uniform1f(cu.uStreakStr, currentMood.streakStr + surge * 0.18);
    gl.uniform1f(cu.uAoEnabled, aoReady ? 1.0 : 0.0);
    gl.uniform1f(cu.uVolEnabled, volReady ? 1.0 : 0.0);
    gl.uniform1f(cu.uDofEnabled, hasDepthTex ? 1.0 : 0.0);
    gl.uniform1f(cu.uFocusDist, focusDist);
    gl.uniform1f(cu.uNear, near);
    gl.uniform1f(cu.uFar, far);
    gl.uniform1f(cu.uVignette, 0.30);
    gl.uniform1f(cu.uCA, 0.0018);
    gl.uniform3fv(cu.uGradeTint, currentMood.gradeTint);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.depthMask(true);
    gl.bindVertexArray(null);
  }

  function getStats() {
    return {
      hdr: isHDR,
      msaa: stats.msaa,
      shadowRes,
      reflectionRes: `${reflW}x${reflH}`,
      drawCalls: stats.drawCalls,
      triangles: stats.triangles,
    };
  }

  function dispose() {
    destroyTargets();
    textures.dispose();
    if (shadowFbo) gl.deleteFramebuffer(shadowFbo);
    if (shadowTex) gl.deleteTexture(shadowTex);
    gl.deleteVertexArray(emptyVao);
    gl.deleteVertexArray(partVao);
    gl.deleteBuffer(partVbo);
    gl.deleteVertexArray(xrayVao);
    gl.deleteBuffer(xrayVbo);
  }

  // Initial sizing
  allocateTargets(canvas.width || 1280, canvas.height || 720);

  return {
    resize,
    registerStaticMesh,
    createDynamicMesh,
    createInstancedSwarm,
    setMood,
    renderFrame,
    getStats,
    dispose,
  };
}
