// VÆKTOR Raw WebGL2 Micro-Engine — Zero Dependencies, Zero Three.js.
// Quaternion-direct SE(3) instanced meshes (32 B/instance compact, 48 B colored),
// Cook-Torrance GGX PBR, procedural IBL & micro-normal detail, Earth-from-LEO
// atmospheric planet shader, reflective studio floor, CAD geometry builders,
// and 4× MSAA Linear HDR Bloom + ACES Filmic post-FX pipeline.

// Zero-dependency per-WebGL2RenderingContext cache (extensions, caps, pass-local state)
const _glCacheMap = new WeakMap();
function getGLCache(gl) {
  let c = _glCacheMap.get(gl);
  if (!c) {
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    const maxAniso = aniso ? Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 4) : 0;
    c = {
      aniso,
      maxAniso,
      hasFloat: undefined,
      maxSamples: undefined,
      prog: undefined,
      vao: undefined,
      activeTex: -1,
      tex2D: new Array(16),
      depthTest: undefined,
      blend: undefined,
      cullFace: undefined,
      depthMask: undefined,
    };
    _glCacheMap.set(gl, c);
  }
  return c;
}
function resetGLStateCache(c) {
  c.prog = undefined;
  c.vao = undefined;
  c.activeTex = -1;
  c.tex2D.fill(undefined);
  c.depthTest = undefined;
  c.blend = undefined;
  c.cullFace = undefined;
  c.depthMask = undefined;
}
function cachedUseProgram(gl, c, prog) {
  if (c.prog !== prog) { c.prog = prog; gl.useProgram(prog); }
}
function cachedBindVao(gl, c, vao) {
  if (c.vao !== vao) { c.vao = vao; gl.bindVertexArray(vao); }
}
function cachedBindTex2D(gl, c, unit, tex) {
  if (c.activeTex !== unit) { c.activeTex = unit; gl.activeTexture(gl.TEXTURE0 + unit); }
  if (c.tex2D[unit] !== tex) { c.tex2D[unit] = tex; gl.bindTexture(gl.TEXTURE_2D, tex); }
}
function cachedSetCap(gl, c, key, cap, enabled) {
  if (c[key] !== enabled) {
    c[key] = enabled;
    if (enabled) gl.enable(cap);
    else gl.disable(cap);
  }
}

// Reusable zero-alloc default uniform vectors (avoids per-draw array literal GC)
const DEF_ZERO3 = new Float32Array([0, 0, 0]);
const DEF_ONE3 = new Float32Array([1, 1, 1]);
const DEF_AMB_SKY = new Float32Array([0.16, 0.22, 0.34]);
const DEF_AMB_GND = new Float32Array([0.07, 0.06, 0.09]);
const DEF_KEY_POS = new Float32Array([6, 9, 5]);
const DEF_KEY_COL = new Float32Array([1.6, 1.35, 1.15]);
const DEF_FILL_POS = new Float32Array([-6, 4, -5]);
const DEF_FILL_COL = new Float32Array([0.25, 0.72, 1.1]);
const DEF_RIM_TEX = new Float32Array([0.35, 0.08, 0.14]);
const DEF_RIM_SKIN = new Float32Array([0.0, 0.78, 0.54]);
const DEF_SSS_COL = new Float32Array([1.0, 0.28, 0.14]);
const DEF_FOG_LPOS = new Float32Array([4.0, 7.0, 2.0]);
const DEF_FOG_LCOL = new Float32Array([1.0, 0.36, 0.44]);
const DEF_FOG_COL = new Float32Array([0.05, 0.07, 0.14]);
const DEF_CS_SUN = new Float32Array([0.6, 0.55, 0.4]);

export function mat4Identity(out = new Float32Array(16)) {
  out.fill(0);
  out[0] = out[5] = out[10] = out[15] = 1;
  return out;
}

export function mat4Perspective(fovRad, aspect, near, far, out = new Float32Array(16)) {
  const f = 1.0 / Math.tan(fovRad * 0.5);
  const nf = 1.0 / (near - far);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

export function mat4LookAt(eye, target, up, out = new Float32Array(16)) {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len; zy /= len; zz /= len;
  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len; xy /= len; xz /= len;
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

export function mat4Mul(a, b, out = new Float32Array(16)) {
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
    out[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

export function mat4Invert(m, out = new Float32Array(16)) {
  const m00 = m[0], m01 = m[1], m02 = m[2], m03 = m[3];
  const m10 = m[4], m11 = m[5], m12 = m[6], m13 = m[7];
  const m20 = m[8], m21 = m[9], m22 = m[10], m23 = m[11];
  const m30 = m[12], m31 = m[13], m32 = m[14], m33 = m[15];

  const b00 = m00 * m11 - m01 * m10;
  const b01 = m00 * m12 - m02 * m10;
  const b02 = m00 * m13 - m03 * m10;
  const b03 = m01 * m12 - m02 * m11;
  const b04 = m01 * m13 - m03 * m11;
  const b05 = m02 * m13 - m03 * m12;
  const b06 = m20 * m31 - m21 * m30;
  const b07 = m20 * m32 - m22 * m30;
  const b08 = m20 * m33 - m23 * m30;
  const b09 = m21 * m32 - m22 * m31;
  const b10 = m21 * m33 - m23 * m31;
  const b11 = m22 * m33 - m23 * m32;

  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (Math.abs(det) < 1e-12) return mat4Identity(out);
  det = 1.0 / det;

  out[0] = (m11 * b11 - m12 * b10 + m13 * b09) * det;
  out[1] = (m02 * b10 - m01 * b11 - m03 * b09) * det;
  out[2] = (m31 * b05 - m32 * b04 + m33 * b03) * det;
  out[3] = (m22 * b04 - m21 * b05 - m23 * b03) * det;
  out[4] = (m12 * b08 - m10 * b11 - m13 * b07) * det;
  out[5] = (m00 * b11 - m02 * b08 + m03 * b07) * det;
  out[6] = (m32 * b02 - m30 * b05 - m33 * b01) * det;
  out[7] = (m20 * b05 - m22 * b02 + m23 * b01) * det;
  out[8] = (m10 * b10 - m11 * b08 + m13 * b06) * det;
  out[9] = (m01 * b08 - m00 * b10 - m03 * b06) * det;
  out[10] = (m30 * b04 - m31 * b02 + m33 * b00) * det;
  out[11] = (m21 * b02 - m20 * b04 - m23 * b00) * det;
  out[12] = (m11 * b07 - m10 * b09 - m12 * b06) * det;
  out[13] = (m00 * b09 - m01 * b07 + m02 * b06) * det;
  out[14] = (m31 * b01 - m30 * b03 - m32 * b00) * det;
  out[15] = (m20 * b03 - m21 * b01 + m22 * b00) * det;
  return out;
}

export function compileProgram(gl, vsSrc, fsSrc) {
  const mk = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh) || 'unknown shader error';
      gl.deleteShader(sh);
      throw new Error(`WebGL2 shader compile error: ${log}`);
    }
    return sh;
  };
  const vs = mk(gl.VERTEX_SHADER, vsSrc);
  const fs = mk(gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog) || 'unknown link error';
    gl.deleteProgram(prog);
    throw new Error(`WebGL2 link error: ${log}`);
  }
  return prog;
}

export function createOrbitCamera(canvas, opts = {}) {
  let yaw = opts.yaw ?? 0.65;
  let pitch = opts.pitch ?? 0.36;
  let dist = opts.dist ?? 12.0;
  let tYaw = yaw, tPitch = pitch, tDist = dist;
  const target = [opts.target?.[0] ?? 0, opts.target?.[1] ?? 0, opts.target?.[2] ?? 0];
  const eye = new Float32Array(3);
  const view = new Float32Array(16);
  const proj = new Float32Array(16);
  const viewProj = new Float32Array(16);
  const invProj = new Float32Array(16);
  const invViewProj = new Float32Array(16);
  const up = [0, 1, 0];
  const fov = opts.fov ?? (44 * Math.PI) / 180;
  const near = opts.near ?? 0.1;
  const far = opts.far ?? 220;
  const minDist = opts.minDist ?? 1.8;
  const maxDist = opts.maxDist ?? 65;
  let userDragged = false;

  let dragging = false, lastX = 0, lastY = 0;
  let lastPinchDist = 0;
  const pointers = new Map();
  canvas.style.touchAction = 'none';

  const getPinchDist = () => {
    const pts = Array.from(pointers.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  };
  const onDown = (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    userDragged = true;
    canvas.setPointerCapture?.(e.pointerId);
    if (pointers.size === 1) {
      dragging = true;
      lastX = e.clientX; lastY = e.clientY;
    } else if (pointers.size === 2) {
      dragging = false;
      lastPinchDist = getPinchDist();
    }
  };
  const onMove = (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size >= 2) {
      const curDist = getPinchDist();
      if (lastPinchDist > 8 && curDist > 8) {
        tDist = Math.max(minDist, Math.min(maxDist, tDist * (lastPinchDist / curDist)));
      }
      lastPinchDist = curDist;
      return;
    }
    if (!dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    tYaw -= dx * 0.0065;
    tPitch = Math.max(-1.42, Math.min(1.42, tPitch + dy * 0.0065));
  };
  const onUp = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastPinchDist = 0;
    if (pointers.size === 1) {
      const rem = pointers.values().next().value;
      dragging = true;
      lastX = rem.x; lastY = rem.y;
    } else if (pointers.size === 0) {
      dragging = false;
    }
  };
  const onWheel = (e) => {
    e.preventDefault();
    userDragged = true;
    tDist = Math.max(minDist, Math.min(maxDist, tDist * (1 + e.deltaY * 0.001)));
  };
  canvas.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  canvas.addEventListener('lostpointercapture', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  function update(aspect, dt = 0.016, autoYawRate = 0) {
    if (!userDragged && autoYawRate) tYaw += autoYawRate * dt;
    const k = 1 - Math.exp(-dt * 9.0);
    yaw += (tYaw - yaw) * k;
    pitch += (tPitch - pitch) * k;
    dist += (tDist - dist) * k;
    const safeAspect = Math.max(0.25, aspect);
    const effFov = safeAspect < 1.0
      ? Math.min(1.28, 2 * Math.atan(Math.tan(fov * 0.5) / Math.max(0.56, safeAspect * 0.96)))
      : fov;
    const effDist = safeAspect < 1.0
      ? dist * Math.min(1.38, 1 + (1 - safeAspect) * 0.68)
      : dist;
    const cp = Math.cos(pitch);
    eye[0] = target[0] + Math.sin(yaw) * cp * effDist;
    eye[1] = target[1] + Math.sin(pitch) * effDist;
    eye[2] = target[2] + Math.cos(yaw) * cp * effDist;
    mat4Perspective(effFov, safeAspect, near, far, proj);
    mat4LookAt(eye, target, up, view);
    mat4Mul(proj, view, viewProj);
    mat4Invert(proj, invProj);
    mat4Invert(viewProj, invViewProj);
    return viewProj;
  }

  function setView(ny, np, nd, nt) {
    yaw = tYaw = ny;
    pitch = tPitch = Math.max(-1.42, Math.min(1.42, np));
    dist = tDist = Math.max(minDist, Math.min(maxDist, nd));
    if (nt) { target[0] = nt[0]; target[1] = nt[1]; target[2] = nt[2]; }
  }

  function dispose() {
    canvas.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    canvas.removeEventListener('lostpointercapture', onUp);
    canvas.removeEventListener('wheel', onWheel);
  }

  return { eye, view, proj, viewProj, invProj, invViewProj, near, far, target, update, setView, get userDragged() { return userDragged; }, resetDrag: () => { userDragged = false; }, dispose };
}

export function createGL2(canvas, opts = {}) {
  const gl = canvas.getContext('webgl2', {
    antialias: opts.antialias ?? true,
    alpha: false,
    powerPreference: 'high-performance',
    depth: true,
    preserveDrawingBuffer: opts.preserveDrawingBuffer ?? false,
  });
  if (!gl) throw new Error('WebGL2 unavailable');
  let contextLost = false;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextLost = true;
  }, false);
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    _glCacheMap.delete(gl);
    opts.onContextRestored?.();
  }, false);

  const isCoarse = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
  const maxDpr = opts.maxDpr ?? (isCoarse ? 1.5 : 2.0);

  function resize() {
    if (contextLost) return canvas.width / Math.max(1, canvas.height);
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    const w = Math.max(1, Math.floor((canvas.clientWidth || window.innerWidth) * dpr));
    const h = Math.max(1, Math.floor((canvas.clientHeight || window.innerHeight) * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    return w / h;
  }

  return { gl, resize, isContextLost: () => contextLost };
}

export function createGL2WithFallback(canvas, opts = {}) {
  const isCoarse = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
  const maxDpr = opts.maxDpr ?? (isCoarse ? 1.5 : 2.0);
  const makeResize = (target, glCtx, isLostFn) => () => {
    if (!target || isLostFn()) {
      return (target?.width || 1) / Math.max(1, target?.height || 1);
    }
    const winW = typeof window !== 'undefined' ? window.innerWidth : (target.width || 1);
    const winH = typeof window !== 'undefined' ? window.innerHeight : (target.height || 1);
    const dpr = Math.min((typeof window !== 'undefined' ? window.devicePixelRatio : 1) || 1, maxDpr);
    const w = Math.max(1, Math.floor((target.clientWidth || winW || 1) * dpr));
    const h = Math.max(1, Math.floor((target.clientHeight || winH || 1) * dpr));
    if (target.width !== w || target.height !== h) {
      target.width = w;
      target.height = h;
    }
    if (glCtx && typeof glCtx.viewport === 'function') glCtx.viewport(0, 0, w, h);
    return w / h;
  };

  let gl = null;
  let reason = null;
  if (canvas && typeof canvas.getContext === 'function') {
    try {
      gl = canvas.getContext('webgl2', {
        antialias: opts.antialias ?? true,
        alpha: opts.alpha ?? false,
        powerPreference: opts.powerPreference ?? 'high-performance',
        depth: opts.depth ?? true,
        preserveDrawingBuffer: opts.preserveDrawingBuffer ?? false,
      });
      if (!gl) reason = 'WebGL2 unavailable';
    } catch (err) {
      gl = null;
      reason = err?.message || 'WebGL2 initialization failed';
    }
  } else {
    reason = 'Canvas unavailable';
  }

  if (gl) {
    let contextLost = false;
    let disposed = false;
    const onLost = (e) => {
      if (e && typeof e.preventDefault === 'function') e.preventDefault();
      contextLost = true;
      opts.onContextLost?.(e);
    };
    const onRestored = (e) => {
      contextLost = false;
      _glCacheMap.delete(gl);
      opts.onContextRestored?.(e);
    };
    canvas.addEventListener?.('webglcontextlost', onLost, false);
    canvas.addEventListener?.('webglcontextrestored', onRestored, false);
    const isContextLost = () => contextLost;
    const resize = makeResize(canvas, gl, isContextLost);
    return {
      mode: 'webgl2',
      canvas,
      gl,
      resize,
      isContextLost,
      dispose() {
        if (disposed) return;
        disposed = true;
        canvas.removeEventListener?.('webglcontextlost', onLost, false);
        canvas.removeEventListener?.('webglcontextrestored', onRestored, false);
      },
    };
  }

  let nextCanvas = canvas || null;
  if (canvas && typeof canvas.cloneNode === 'function') {
    const cloned = canvas.cloneNode(false);
    if (cloned) {
      if (canvas.parentNode && typeof canvas.parentNode.replaceChild === 'function') {
        canvas.parentNode.replaceChild(cloned, canvas);
      }
      nextCanvas = cloned;
    }
  }
  let ctx = null;
  if (nextCanvas && typeof nextCanvas.getContext === 'function') {
    try {
      ctx = nextCanvas.getContext('2d');
    } catch {
      ctx = null;
    }
  }
  let disposed = false;
  const resize = makeResize(nextCanvas, null, () => disposed);
  return {
    mode: 'canvas2d',
    canvas: nextCanvas,
    ctx,
    reason,
    resize,
    isContextLost: () => false,
    dispose() {
      disposed = true;
    },
  };
}

// ---------------------------------------------------------------------------
// Shared Full-Screen Triangle Vertex Shader (zero VBO)
// ---------------------------------------------------------------------------
const FULLSCREEN_VS = `#version 300 es
  out vec2 vUv;
  void main() {
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    vUv = p;
    gl_Position = vec4(p * 2.0 - 1.0, 0.999, 1.0);
  }
`;

export const COLOR_GRADE_PRESETS = Object.freeze({
  neutral: { exposure: 1.05, contrast: 1.0, saturation: 1.0, temperature: 0.0, tint: 0.0, lift: [0, 0, 0], gamma: [1, 1, 1], gain: [1, 1, 1], vignette: 0.28, ca: 0.0022 },
  'cyber-tokyo': { exposure: 1.12, contrast: 1.10, saturation: 1.22, temperature: -0.06, tint: 0.04, lift: [-0.012, 0.002, 0.024], gamma: [1.0, 0.98, 1.04], gain: [1.08, 0.98, 1.06], vignette: 0.34, ca: 0.0032 },
  'kodak-2383': { exposure: 1.08, contrast: 1.14, saturation: 1.08, temperature: 0.09, tint: -0.02, lift: [0.006, 0.010, 0.018], gamma: [1.02, 1.0, 0.96], gain: [1.08, 1.02, 0.90], vignette: 0.32, ca: 0.0018 },
  'noir-gold': { exposure: 1.10, contrast: 1.22, saturation: 0.42, temperature: 0.14, tint: 0.0, lift: [0.0, -0.004, 0.002], gamma: [1.03, 1.0, 0.94], gain: [1.14, 1.03, 0.84], vignette: 0.44, ca: 0.0015 },
  'bleach-bypass': { exposure: 1.04, contrast: 1.28, saturation: 0.56, temperature: -0.04, tint: 0.02, lift: [0.008, 0.010, 0.012], gamma: [0.96, 0.97, 0.99], gain: [1.06, 1.06, 1.04], vignette: 0.36, ca: 0.0026 },
  'velvia-vivid': { exposure: 1.06, contrast: 1.18, saturation: 1.38, temperature: -0.02, tint: 0.03, lift: [-0.008, -0.004, 0.014], gamma: [0.99, 1.01, 1.03], gain: [1.09, 1.04, 1.06], vignette: 0.30, ca: 0.0016 },
  'nordic-slate': { exposure: 1.02, contrast: 1.08, saturation: 0.72, temperature: -0.10, tint: -0.02, lift: [-0.006, 0.004, 0.020], gamma: [0.98, 1.0, 1.04], gain: [0.94, 0.99, 1.08], vignette: 0.34, ca: 0.0014 },
  'kintsugi-warm': { exposure: 1.09, contrast: 1.16, saturation: 0.92, temperature: 0.12, tint: 0.02, lift: [0.008, 0.004, -0.006], gamma: [1.04, 1.0, 0.92], gain: [1.14, 1.04, 0.86], vignette: 0.38, ca: 0.0019 },
});

// ---------------------------------------------------------------------------
// 4× MSAA Linear HDR Bloom + SSAO + Volumetric Fog + Bokeh DoF + Color Grading
// ---------------------------------------------------------------------------
export function createPostFX(gl, opts = {}) {
  const glCache = getGLCache(gl);
  if (glCache.hasFloat === undefined) glCache.hasFloat = Boolean(gl.getExtension('EXT_color_buffer_float'));
  if (glCache.maxSamples === undefined) glCache.maxSamples = gl.getParameter(gl.MAX_SAMPLES) || 0;
  const hasFloat = glCache.hasFloat;
  const intFmt = hasFloat ? gl.RGBA16F : gl.RGBA8;
  const texType = hasFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
  const depthEffects = Boolean(opts.depthEffects);
  const maxSamples = glCache.maxSamples;
  let samples = opts.samples === 0 ? 0 : Math.min(opts.samples ?? 4, maxSamples);

  const brightProg = compileProgram(gl, FULLSCREEN_VS, `#version 300 es
    precision highp float;
    in vec2 vUv;
    uniform sampler2D uTex;
    uniform float uThreshold;
    uniform float uKnee;
    out vec4 fragColor;
    void main() {
      vec3 c = min(max(texture(uTex, vUv).rgb, vec3(0.0)), vec3(12.0));
      float luma = max(c.r, max(c.g, c.b));
      float soft = clamp(luma - uThreshold + uKnee, 0.0, 2.0 * uKnee);
      soft = (soft * soft) / (4.0 * uKnee + 1e-5);
      float contrib = max(soft, luma - uThreshold) / max(luma, 1e-4);
      fragColor = vec4(c * max(contrib, 0.0), 1.0);
    }
  `);

  const blurProg = compileProgram(gl, FULLSCREEN_VS, `#version 300 es
    precision highp float;
    in vec2 vUv;
    uniform sampler2D uTex;
    uniform vec2 uDir;
    out vec4 fragColor;
    void main() {
      vec3 sum = texture(uTex, vUv).rgb * 0.227027;
      sum += texture(uTex, vUv + uDir * 1.384615).rgb * 0.316216;
      sum += texture(uTex, vUv - uDir * 1.384615).rgb * 0.316216;
      sum += texture(uTex, vUv + uDir * 3.230769).rgb * 0.070270;
      sum += texture(uTex, vUv - uDir * 3.230769).rgb * 0.070270;
      fragColor = vec4(sum, 1.0);
    }
  `);

  // Optional Pass A: Half-Res Depth-Reconstructed SSAO (12-tap Vogel hemisphere + range check)
  const aoProg = depthEffects ? compileProgram(gl, FULLSCREEN_VS, `#version 300 es
    precision highp float;
    in vec2 vUv;
    uniform sampler2D uDepth;
    uniform mat4 uProj;
    uniform mat4 uInvProj;
    uniform float uRadius;
    uniform float uBias;
    uniform float uIntensity;
    out vec4 fragColor;
    vec3 viewPosFromDepth(vec2 uv, float d) {
      vec4 clip = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
      vec4 vp = uInvProj * clip;
      return vp.xyz / max(vp.w, 1e-5);
    }
    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    void main() {
      float d = texture(uDepth, vUv).r;
      if (d >= 0.9999) { fragColor = vec4(1.0); return; }
      vec3 P = viewPosFromDepth(vUv, d);
      vec3 N = normalize(cross(dFdx(P), dFdy(P)));
      if (!all(equal(N, N)) || length(N) < 0.1) N = vec3(0.0, 0.0, 1.0);
      float rot = hash12(gl_FragCoord.xy) * 6.2831853;
      float occ = 0.0;
      const int TAPS = 12;
      for (int i = 0; i < TAPS; i++) {
        float fi = float(i) + 0.5;
        float r = sqrt(fi / float(TAPS));
        float th = fi * 2.3999632 + rot;
        float h = 0.25 + 0.75 * fract(fi * 0.618034);
        vec3 dir = vec3(cos(th) * r, sin(th) * r, h);
        if (dot(dir, N) < 0.0) dir = -dir;
        vec3 sampleP = P + normalize(dir) * (uRadius * (0.28 + 0.72 * r));
        vec4 clip = uProj * vec4(sampleP, 1.0);
        vec2 suv = (clip.xy / max(clip.w, 1e-5)) * 0.5 + 0.5;
        if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;
        float sd = texture(uDepth, suv).r;
        vec3 sp = viewPosFromDepth(suv, sd);
        float range = smoothstep(0.0, 1.0, uRadius / (abs(P.z - sp.z) + 1e-4));
        occ += (sp.z >= sampleP.z + uBias ? 1.0 : 0.0) * range;
      }
      float ao = clamp(1.0 - (occ / float(TAPS)) * uIntensity, 0.12, 1.0);
      fragColor = vec4(ao, ao, ao, 1.0);
    }
  `) : null;

  const aoBlurProg = depthEffects ? compileProgram(gl, FULLSCREEN_VS, `#version 300 es
    precision highp float;
    in vec2 vUv;
    uniform sampler2D uAo;
    uniform sampler2D uDepth;
    uniform vec2 uDir;
    out vec4 fragColor;
    void main() {
      float cd = texture(uDepth, vUv).r;
      float sum = texture(uAo, vUv).r * 0.25;
      float wsum = 0.25;
      for (int i = -2; i <= 2; i++) {
        if (i == 0) continue;
        vec2 uv = vUv + uDir * float(i) * 1.4;
        float sd = texture(uDepth, uv).r;
        float w = exp(-abs(sd - cd) * 420.0) * (abs(i) == 1 ? 0.22 : 0.12);
        sum += texture(uAo, uv).r * w;
        wsum += w;
      }
      float ao = sum / max(wsum, 1e-4);
      fragColor = vec4(ao, ao, ao, 1.0);
    }
  `) : null;

  // Optional Pass B: World-Space Volumetric Height Fog + 16-Step Animated Light-Shaft Raymarch
  const volFogProg = depthEffects ? compileProgram(gl, FULLSCREEN_VS, `#version 300 es
    precision highp float;
    in vec2 vUv;
    uniform sampler2D uScene;
    uniform sampler2D uDepth;
    uniform sampler2D uAo;
    uniform mat4 uInvViewProj;
    uniform vec3 uCamPos;
    uniform vec3 uLightPos;
    uniform vec3 uLightCol;
    uniform vec3 uFogCol;
    uniform float uDensity;
    uniform float uHeightFalloff;
    uniform float uBaseHeight;
    uniform float uShafts;
    uniform float uScatterG;
    uniform float uTime;
    uniform float uAoEnable;
    uniform float uFogEnable;
    out vec4 fragColor;

    float hash(vec3 p) {
      p = fract(p * 0.3183099 + 0.1);
      p *= 17.0;
      return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
    }
    float noise3(vec3 x) {
      vec3 i = floor(x), f = fract(x);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
        mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
        f.z
      );
    }
    void main() {
      vec3 col = texture(uScene, vUv).rgb;
      float d = texture(uDepth, vUv).r;
      if (uAoEnable > 0.5 && d < 0.9999) {
        col *= texture(uAo, vUv).r;
      }
      if (uFogEnable > 0.5) {
        vec4 wp = uInvViewProj * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
        vec3 worldPos = wp.xyz / max(wp.w, 1e-5);
        vec3 ray = worldPos - uCamPos;
        float dist = min(length(ray), d >= 0.9999 ? 42.0 : 48.0);
        vec3 rDir = ray / max(length(ray), 1e-5);

        float optical = 0.0;
        vec3 inScatter = vec3(0.0);
        float dither = hash(vec3(gl_FragCoord.xy, fract(uTime)));
        const int STEPS = 14;
        float stepLen = dist / float(STEPS);
        for (int i = 0; i < STEPS; i++) {
          float t = (float(i) + dither) * stepLen;
          vec3 p = uCamPos + rDir * t;
          float hDens = exp(-max(0.0, p.y - uBaseHeight) * uHeightFalloff);
          float mist = 0.55 + 0.45 * noise3(p * 0.24 + vec3(uTime * 0.08, -uTime * 0.04, uTime * 0.06));
          float rho = uDensity * hDens * mist;
          optical += rho * stepLen;

          if (uShafts > 0.01) {
            vec3 toL = uLightPos - p;
            float lDist2 = max(dot(toL, toL), 1.0);
            vec3 lDir = toL * inversesqrt(lDist2);
            float cosTh = dot(rDir, lDir);
            float g2 = uScatterG * uScatterG;
            float hg = (1.0 - g2) / max(4.0 * 3.14159 * pow(1.0 + g2 - 2.0 * uScatterG * cosTh, 1.5), 1e-3);
            inScatter += uLightCol * (hg * (10.0 / lDist2) * rho * stepLen * uShafts);
          }
        }
        float trans = exp(-optical);
        col = col * trans + uFogCol * (1.0 - trans) + inScatter * (0.45 + 0.55 * (1.0 - trans));
      }
      fragColor = vec4(max(col, vec3(0.0)), 1.0);
    }
  `) : null;

  // Optional Pass C0: Screen-Space Contact Shadows (16-step depth raymarch toward sun)
  const csProg = depthEffects ? compileProgram(gl, FULLSCREEN_VS, `#version 300 es
    precision highp float;
    in vec2 vUv;
    uniform sampler2D uScene;
    uniform sampler2D uDepth;
    uniform mat4 uInvViewProj;
    uniform mat4 uViewProj;
    uniform vec3 uSunDir;
    uniform float uMaxDist;
    uniform float uThickness;
    uniform float uStrength;
    uniform float uBias;
    out vec4 fragColor;

    void main() {
      vec3 col = texture(uScene, vUv).rgb;
      float d = texture(uDepth, vUv).r;
      if (d >= 0.99985 || uStrength <= 0.001) {
        fragColor = vec4(col, 1.0);
        return;
      }
      vec4 wp = uInvViewProj * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
      vec3 origin = wp.xyz / max(wp.w, 1e-5);
      vec3 L = normalize(uSunDir);

      float occ = 0.0;
      const int STEPS = 16;
      float stepLen = uMaxDist / float(STEPS);
      float jitter = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
      for (int i = 1; i <= STEPS; i++) {
        float dist = (float(i) - 0.5 + jitter * 0.45) * stepLen;
        vec3 p = origin + L * dist;
        vec4 cp = uViewProj * vec4(p, 1.0);
        if (cp.w <= 1e-4) break;
        vec3 ndc = cp.xyz / cp.w;
        vec2 suv = ndc.xy * 0.5 + 0.5;
        if (suv.x <= 0.0 || suv.x >= 1.0 || suv.y <= 0.0 || suv.y >= 1.0) break;
        float sampleD = texture(uDepth, suv).r;
        float rayD = ndc.z * 0.5 + 0.5;
        float diff = rayD - sampleD;
        if (diff > uBias && diff < uThickness) {
          float fade = 1.0 - float(i) / float(STEPS);
          occ = max(occ, fade * fade);
        }
      }
      float shade = clamp(1.0 - occ * uStrength, 0.22, 1.0);
      fragColor = vec4(col * shade, 1.0);
    }
  `) : null;

  // Optional Pass C: Circle-of-Confusion Bokeh Depth of Field (12-tap Golden-Angle Poisson disc)
  const dofProg = depthEffects ? compileProgram(gl, FULLSCREEN_VS, `#version 300 es
    precision highp float;
    in vec2 vUv;
    uniform sampler2D uTex;
    uniform sampler2D uDepth;
    uniform vec2 uTexel;
    uniform float uNear;
    uniform float uFar;
    uniform float uFocusDist;
    uniform float uAperture;
    uniform float uMaxBlur;
    out vec4 fragColor;
    float linDepth(float d) {
      float z = d * 2.0 - 1.0;
      return (2.0 * uNear * uFar) / max(uFar + uNear - z * (uFar - uNear), 1e-4);
    }
    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    void main() {
      vec3 center = texture(uTex, vUv).rgb;
      float cd = linDepth(texture(uDepth, vUv).r);
      float coc = clamp((abs(cd - uFocusDist) / max(uFocusDist, 0.5)) * uAperture, 0.0, uMaxBlur);
      if (coc < 0.08) { fragColor = vec4(center, 1.0); return; }
      float rot = hash12(gl_FragCoord.xy) * 6.2831853;
      vec3 acc = center;
      float wsum = 1.0;
      const int TAPS = 12;
      for (int i = 0; i < TAPS; i++) {
        float fi = float(i) + 0.5;
        float r = sqrt(fi / float(TAPS)) * coc * 2.1;
        float a = fi * 2.3999632 + rot;
        vec2 uv = vUv + vec2(cos(a), sin(a)) * uTexel * r;
        float sd = linDepth(texture(uDepth, uv).r);
        float scoc = clamp((abs(sd - uFocusDist) / max(uFocusDist, 0.5)) * uAperture, 0.0, uMaxBlur);
        float w = (sd < cd - 0.15) ? (scoc / max(coc, 1e-3)) : 1.0;
        vec3 sc = texture(uTex, uv).rgb;
        float luma = dot(sc, vec3(0.2126, 0.7152, 0.0722));
        w *= (1.0 + smoothstep(0.95, 2.5, luma) * 0.45);
        acc += sc * w;
        wsum += w;
      }
      fragColor = vec4(acc / max(wsum, 1e-4), 1.0);
    }
  `) : null;

  // Pass D: ACES Filmic + Full Lift/Gamma/Gain + Temp/Tint + Sat/Contrast + Vignette + CA + sRGB + Dither
  const compProg = compileProgram(gl, FULLSCREEN_VS, `#version 300 es
    precision highp float;
    in vec2 vUv;
    uniform sampler2D uScene;
    uniform sampler2D uBloomTight;
    uniform sampler2D uBloomWide;
    uniform float uExposure;
    uniform float uTightAmt;
    uniform float uWideAmt;
    uniform float uVigAmt;
    uniform float uCaAmt;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uTemp;
    uniform float uTint;
    uniform vec3 uLift;
    uniform vec3 uGamma;
    uniform vec3 uGain;
    uniform float uGrain;
    uniform float uHalftone;
    uniform float uPaperGrain;
    uniform float uTime;
    out vec4 fragColor;
    vec3 aces(vec3 x) {
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }
    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    void main() {
      vec2 centered = vUv - 0.5;
      float r2 = dot(centered, centered);
      vec2 caOff = centered * (r2 * uCaAmt);
      vec3 sceneCol = vec3(
        texture(uScene, vUv + caOff).r,
        texture(uScene, vUv).g,
        texture(uScene, vUv - caOff).b
      );
      vec3 b1 = texture(uBloomTight, vUv).rgb;
      vec3 b2 = texture(uBloomWide, vUv).rgb;
      vec3 col = max(sceneCol, vec3(0.0)) + b1 * uTightAmt + b2 * uWideAmt;
      col *= uExposure;
      // White balance (temperature & tint)
      col *= vec3(1.0 + uTemp, 1.0 + uTint, 1.0 - uTemp);
      col *= 1.0 - smoothstep(0.18, 0.72, r2) * uVigAmt;
      col = aces(col);
      // ASC-CDL / Lift-Gamma-Gain grading in display-referred [0,1]
      col = clamp(col * uGain + uLift * (1.0 - col), 0.0, 1.0);
      col = pow(max(col, vec3(1e-5)), 1.0 / max(uGamma, vec3(0.1)));
      // Contrast around mid-grey 0.5 + perceptual saturation
      col = clamp((col - 0.5) * uContrast + 0.5, 0.0, 1.0);
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = clamp(mix(vec3(luma), col, uSaturation), 0.0, 1.0);
      col = pow(col, vec3(1.0 / 2.2));
      // Opt-in 45-degree halftone dot screen (skipped when uHalftone == 0.0)
      if (uHalftone > 0.0) {
        vec2 hp = gl_FragCoord.xy * 0.25;
        vec2 rhp = vec2(hp.x + hp.y, hp.x - hp.y) * 0.70710678;
        float dist = length(fract(rhp) - 0.5);
        float cLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
        float dotMask = smoothstep(dist - 0.08, dist + 0.08, sqrt(clamp(cLuma, 0.0, 1.0)) * 0.62);
        vec3 htCol = mix(col * 0.22, col * 1.12 + vec3(0.04), dotMask);
        col = mix(col, clamp(htCol, 0.0, 1.0), clamp(uHalftone, 0.0, 1.0));
      }
      // Opt-in warm tactile paper tooth (skipped when uPaperGrain == 0.0)
      if (uPaperGrain > 0.0) {
        float tooth = hash12(floor(gl_FragCoord.xy * 0.5)) * 0.6 + hash12(gl_FragCoord.xy * 1.37) * 0.4 - 0.5;
        col += tooth * vec3(1.04, 0.98, 0.88) * uPaperGrain;
      }
      // Opt-in animated film grain (skipped when uGrain == 0.0)
      if (uGrain > 0.0) {
        float gSeed = fract(uTime * 13.713) * 197.0;
        float fg = hash12(gl_FragCoord.xy + vec2(gSeed, gSeed * 0.618)) - 0.5;
        col += fg * uGrain;
      }
      col += (hash12(gl_FragCoord.xy) - 0.5) * (1.0 / 255.0);
      fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `);

  const quadVao = gl.createVertexArray();
  const U = (p, n) => p ? gl.getUniformLocation(p, n) : null;

  const uBrightTex = U(brightProg, 'uTex'), uThreshold = U(brightProg, 'uThreshold'), uKnee = U(brightProg, 'uKnee');
  const uBlurTex = U(blurProg, 'uTex'), uBlurDir = U(blurProg, 'uDir');
  const uAoDepth = U(aoProg, 'uDepth'), uAoProj = U(aoProg, 'uProj'), uAoInvProj = U(aoProg, 'uInvProj');
  const uAoRadius = U(aoProg, 'uRadius'), uAoBias = U(aoProg, 'uBias'), uAoIntensity = U(aoProg, 'uIntensity');
  const uAoBTex = U(aoBlurProg, 'uAo'), uAoBDepth = U(aoBlurProg, 'uDepth'), uAoBDir = U(aoBlurProg, 'uDir');
  const uFogScene = U(volFogProg, 'uScene'), uFogDepth = U(volFogProg, 'uDepth'), uFogAo = U(volFogProg, 'uAo');
  const uFogInvVP = U(volFogProg, 'uInvViewProj'), uFogCam = U(volFogProg, 'uCamPos');
  const uFogLPos = U(volFogProg, 'uLightPos'), uFogLCol = U(volFogProg, 'uLightCol'), uFogCol = U(volFogProg, 'uFogCol');
  const uFogDens = U(volFogProg, 'uDensity'), uFogFall = U(volFogProg, 'uHeightFalloff'), uFogBaseH = U(volFogProg, 'uBaseHeight');
  const uFogShafts = U(volFogProg, 'uShafts'), uFogG = U(volFogProg, 'uScatterG'), uFogTime = U(volFogProg, 'uTime');
  const uFogAoEn = U(volFogProg, 'uAoEnable'), uFogEn = U(volFogProg, 'uFogEnable');
  const uDofTex = U(dofProg, 'uTex'), uDofDepth = U(dofProg, 'uDepth'), uDofTexel = U(dofProg, 'uTexel');
  const uDofNear = U(dofProg, 'uNear'), uDofFar = U(dofProg, 'uFar');
  const uDofFocus = U(dofProg, 'uFocusDist'), uDofAper = U(dofProg, 'uAperture'), uDofMax = U(dofProg, 'uMaxBlur');

  const uScene = U(compProg, 'uScene'), uBloomTight = U(compProg, 'uBloomTight'), uBloomWide = U(compProg, 'uBloomWide');
  const uExposure = U(compProg, 'uExposure'), uTightAmt = U(compProg, 'uTightAmt'), uWideAmt = U(compProg, 'uWideAmt');
  const uVigAmt = U(compProg, 'uVigAmt'), uCaAmt = U(compProg, 'uCaAmt');
  const uContrast = U(compProg, 'uContrast'), uSaturation = U(compProg, 'uSaturation');
  const uTemp = U(compProg, 'uTemp'), uTint = U(compProg, 'uTint');
  const uLift = U(compProg, 'uLift'), uGamma = U(compProg, 'uGamma'), uGain = U(compProg, 'uGain');
  const uGrain = U(compProg, 'uGrain'), uHalftone = U(compProg, 'uHalftone'), uPaperGrain = U(compProg, 'uPaperGrain'), uCompTime = U(compProg, 'uTime');
  const uCsScene = csProg ? U(csProg, 'uScene') : null;
  const uCsDepth = csProg ? U(csProg, 'uDepth') : null;
  const uCsInvVP = csProg ? U(csProg, 'uInvViewProj') : null;
  const uCsVP = csProg ? U(csProg, 'uViewProj') : null;
  const uCsSun = csProg ? U(csProg, 'uSunDir') : null;
  const uCsMaxD = csProg ? U(csProg, 'uMaxDist') : null;
  const uCsThick = csProg ? U(csProg, 'uThickness') : null;
  const uCsStr = csProg ? U(csProg, 'uStrength') : null;
  const uCsBias = csProg ? U(csProg, 'uBias') : null;

  // Bind immutable sampler units ONCE at program creation (saves 10+ gl.uniform1i calls/frame)
  gl.useProgram(brightProg); gl.uniform1i(uBrightTex, 0);
  gl.useProgram(blurProg); gl.uniform1i(uBlurTex, 0);
  if (aoProg) { gl.useProgram(aoProg); gl.uniform1i(uAoDepth, 0); }
  if (aoBlurProg) { gl.useProgram(aoBlurProg); gl.uniform1i(uAoBTex, 0); gl.uniform1i(uAoBDepth, 1); }
  if (volFogProg) { gl.useProgram(volFogProg); gl.uniform1i(uFogScene, 0); gl.uniform1i(uFogDepth, 1); gl.uniform1i(uFogAo, 2); }
  if (csProg) { gl.useProgram(csProg); gl.uniform1i(uCsScene, 0); gl.uniform1i(uCsDepth, 1); }
  if (dofProg) { gl.useProgram(dofProg); gl.uniform1i(uDofTex, 0); gl.uniform1i(uDofDepth, 1); }
  gl.useProgram(compProg); gl.uniform1i(uScene, 0); gl.uniform1i(uBloomTight, 1); gl.uniform1i(uBloomWide, 2);

  let curW = 0, curH = 0;
  let msFbo = null, msColorRb = null, msDepthRb = null;
  let sceneFbo = null, sceneTex = null, sceneDepthRb = null, sceneDepthTex = null;
  let postFboA = null, postTexA = null, postFboB = null, postTexB = null;
  let aoFboA = null, aoTexA = null, aoFboB = null, aoTexB = null;
  let hFbo = null, hTex = null;
  let qFboA = null, qTexA = null, qFboB = null, qTexB = null;
  let eFboA = null, eTexA = null, eFboB = null, eTexB = null;

  function makeTex(w, h) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, intFmt, w, h, 0, gl.RGBA, texType, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }
  function makeDepthTex(w, h) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.NONE);
    return tex;
  }
  function makeFbo(tex) {
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return fbo;
  }

  let disposed = false;
  function destroy() {
    const del = (fn, o) => { if (o && typeof gl[fn] === 'function') gl[fn](o); };
    del('deleteFramebuffer', msFbo); del('deleteRenderbuffer', msColorRb); del('deleteRenderbuffer', msDepthRb);
    del('deleteFramebuffer', sceneFbo); del('deleteTexture', sceneTex);
    del('deleteRenderbuffer', sceneDepthRb); del('deleteTexture', sceneDepthTex);
    del('deleteFramebuffer', postFboA); del('deleteTexture', postTexA);
    del('deleteFramebuffer', postFboB); del('deleteTexture', postTexB);
    del('deleteFramebuffer', aoFboA); del('deleteTexture', aoTexA);
    del('deleteFramebuffer', aoFboB); del('deleteTexture', aoTexB);
    del('deleteFramebuffer', hFbo); del('deleteTexture', hTex);
    del('deleteFramebuffer', qFboA); del('deleteTexture', qTexA);
    del('deleteFramebuffer', qFboB); del('deleteTexture', qTexB);
    del('deleteFramebuffer', eFboA); del('deleteTexture', eTexA);
    del('deleteFramebuffer', eFboB); del('deleteTexture', eTexB);
    msFbo = msColorRb = msDepthRb = sceneFbo = sceneTex = sceneDepthRb = sceneDepthTex = null;
    postFboA = postTexA = postFboB = postTexB = aoFboA = aoTexA = aoFboB = aoTexB = null;
    hFbo = hTex = qFboA = qTexA = qFboB = qTexB = eFboA = eTexA = eFboB = eTexB = null;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    destroy();
    const del = (fn, o) => { if (o && typeof gl[fn] === 'function') gl[fn](o); };
    del('deleteVertexArray', quadVao);
    del('deleteProgram', brightProg);
    del('deleteProgram', blurProg);
    del('deleteProgram', aoProg);
    del('deleteProgram', aoBlurProg);
    del('deleteProgram', volFogProg);
    del('deleteProgram', csProg);
    del('deleteProgram', dofProg);
    del('deleteProgram', compProg);
    curW = 0;
    curH = 0;
  }

  function ensureSize(w, h) {
    if (w === curW && h === curH && sceneFbo) return;
    destroy();
    curW = Math.max(1, w);
    curH = Math.max(1, h);

    sceneTex = makeTex(curW, curH);
    sceneFbo = makeFbo(sceneTex);

    if (depthEffects) {
      sceneDepthTex = makeDepthTex(curW, curH);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, sceneDepthTex, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        gl.deleteTexture(sceneDepthTex);
        sceneDepthTex = null;
      }
    }

    if (samples > 0) {
      msFbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, msFbo);
      msColorRb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, msColorRb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, intFmt, curW, curH);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, msColorRb, 0);
      msDepthRb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, msDepthRb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, curW, curH);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, msDepthRb, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        gl.deleteFramebuffer(msFbo); gl.deleteRenderbuffer(msColorRb); gl.deleteRenderbuffer(msDepthRb);
        msFbo = msColorRb = msDepthRb = null;
        samples = 0;
      }
    }
    if (!msFbo && !sceneDepthTex) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo);
      sceneDepthRb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, sceneDepthRb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, curW, curH);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, sceneDepthRb, 0);
    }

    const hw = Math.max(1, curW >> 1), hh = Math.max(1, curH >> 1);
    const qw = Math.max(1, curW >> 2), qh = Math.max(1, curH >> 2);
    const ew = Math.max(1, curW >> 3), eh = Math.max(1, curH >> 3);

    if (depthEffects) {
      postTexA = makeTex(curW, curH); postFboA = makeFbo(postTexA);
      postTexB = makeTex(curW, curH); postFboB = makeFbo(postTexB);
      aoTexA = makeTex(hw, hh); aoFboA = makeFbo(aoTexA);
      aoTexB = makeTex(hw, hh); aoFboB = makeFbo(aoTexB);
    }

    hTex = makeTex(hw, hh); hFbo = makeFbo(hTex);
    qTexA = makeTex(qw, qh); qFboA = makeFbo(qTexA);
    qTexB = makeTex(qw, qh); qFboB = makeFbo(qTexB);
    eTexA = makeTex(ew, eh); eFboA = makeFbo(eTexA);
    eTexB = makeTex(ew, eh); eFboB = makeFbo(eTexB);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  const defThresh = opts.threshold ?? 0.92;
  const defKnee = opts.knee ?? 0.45;
  const defTight = opts.bloomTight ?? 0.45;
  const defWide = opts.bloomWide ?? 0.28;
  const defExposure = opts.exposure ?? 1.05;
  const defVig = opts.vignette ?? 0.28;
  const defCa = opts.ca ?? 0.0022;
  const defGrain = opts.grain ?? 0.0;
  const defHalftone = opts.halftone ?? 0.0;
  const defPaperGrain = opts.paperGrain ?? 0.0;

  return {
    get isHDR() { return hasFloat; },
    get samples() { return samples; },
    get hasDepthEffects() { return Boolean(depthEffects && sceneDepthTex); },
    begin(w, h) {
      if (disposed) return;
      ensureSize(w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, msFbo || sceneFbo);
      gl.viewport(0, 0, curW, curH);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    },
    end(override = null) {
      if (disposed || !sceneFbo) return;
      if (msFbo) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msFbo);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, sceneFbo);
        const mask = gl.COLOR_BUFFER_BIT | (sceneDepthTex ? gl.DEPTH_BUFFER_BIT : 0);
        gl.blitFramebuffer(0, 0, curW, curH, 0, 0, curW, curH, mask, gl.NEAREST);
      }

      // Reset pass-local cache at entry (safe against external raw gl.* calls before end())
      resetGLStateCache(glCache);
      cachedSetCap(gl, glCache, 'depthTest', gl.DEPTH_TEST, false);
      cachedSetCap(gl, glCache, 'blend', gl.BLEND, false);
      cachedSetCap(gl, glCache, 'cullFace', gl.CULL_FACE, false);
      cachedBindVao(gl, glCache, quadVao);

      const hw = Math.max(1, curW >> 1), hh = Math.max(1, curH >> 1);
      const qw = Math.max(1, curW >> 2), qh = Math.max(1, curH >> 2);
      const ew = Math.max(1, curW >> 3), eh = Math.max(1, curH >> 3);

      let activeColorTex = sceneTex;
      const cam = override?.cam ?? null;
      const aoOpt = override?.ao ?? null;
      const fogOpt = override?.fog ?? null;
      const dofOpt = override?.dof ?? null;
      const useAo = Boolean(depthEffects && sceneDepthTex && cam && aoOpt?.enabled);
      const useFog = Boolean(depthEffects && sceneDepthTex && cam && fogOpt?.enabled);
      const csOpt = override?.contactShadows ?? null;
      const useCs = Boolean(depthEffects && sceneDepthTex && cam && csOpt?.enabled);
      const useDof = Boolean(depthEffects && sceneDepthTex && cam && dofOpt?.enabled);

      // A. Half-res SSAO + bilateral depth blur
      if (useAo) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, aoFboA);
        gl.viewport(0, 0, hw, hh);
        cachedUseProgram(gl, glCache, aoProg);
        cachedBindTex2D(gl, glCache, 0, sceneDepthTex);
        gl.uniformMatrix4fv(uAoProj, false, cam.proj);
        gl.uniformMatrix4fv(uAoInvProj, false, cam.invProj);
        gl.uniform1f(uAoRadius, aoOpt.radius ?? 0.65);
        gl.uniform1f(uAoBias, aoOpt.bias ?? 0.03);
        gl.uniform1f(uAoIntensity, aoOpt.intensity ?? 1.45);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        cachedUseProgram(gl, glCache, aoBlurProg);
        cachedBindTex2D(gl, glCache, 1, sceneDepthTex);

        gl.bindFramebuffer(gl.FRAMEBUFFER, aoFboB);
        cachedBindTex2D(gl, glCache, 0, aoTexA);
        gl.uniform2f(uAoBDir, 1.0 / hw, 0.0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        gl.bindFramebuffer(gl.FRAMEBUFFER, aoFboA);
        cachedBindTex2D(gl, glCache, 0, aoTexB);
        gl.uniform2f(uAoBDir, 0.0, 1.0 / hh);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }

      // B. Combine AO + World-Space Volumetric Height Fog & Light Shafts
      if (useAo || useFog) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, postFboA);
        gl.viewport(0, 0, curW, curH);
        cachedUseProgram(gl, glCache, volFogProg);
        cachedBindTex2D(gl, glCache, 0, activeColorTex);
        cachedBindTex2D(gl, glCache, 1, sceneDepthTex);
        cachedBindTex2D(gl, glCache, 2, aoTexA);
        gl.uniformMatrix4fv(uFogInvVP, false, cam.invViewProj);
        gl.uniform3fv(uFogCam, cam.eye);
        gl.uniform3fv(uFogLPos, fogOpt?.lightPos ?? DEF_FOG_LPOS);
        gl.uniform3fv(uFogLCol, fogOpt?.lightColor ?? DEF_FOG_LCOL);
        gl.uniform3fv(uFogCol, fogOpt?.color ?? DEF_FOG_COL);
        gl.uniform1f(uFogDens, fogOpt?.density ?? 0.055);
        gl.uniform1f(uFogFall, fogOpt?.heightFalloff ?? 0.28);
        gl.uniform1f(uFogBaseH, fogOpt?.baseHeight ?? 0.0);
        gl.uniform1f(uFogShafts, fogOpt?.shafts ?? 0.72);
        gl.uniform1f(uFogG, fogOpt?.scatterG ?? 0.56);
        gl.uniform1f(uFogTime, fogOpt?.time ?? 0.0);
        gl.uniform1f(uFogAoEn, useAo ? 1.0 : 0.0);
        gl.uniform1f(uFogEn, useFog ? 1.0 : 0.0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        activeColorTex = postTexA;
      }

      // B2. Optional Screen-Space Contact Shadows (reuses ping-pong postFboA/B)
      if (useCs) {
        const dstFbo = activeColorTex === postTexA ? postFboB : postFboA;
        const dstTex = activeColorTex === postTexA ? postTexB : postTexA;
        gl.bindFramebuffer(gl.FRAMEBUFFER, dstFbo);
        gl.viewport(0, 0, curW, curH);
        cachedUseProgram(gl, glCache, csProg);
        cachedBindTex2D(gl, glCache, 0, activeColorTex);
        cachedBindTex2D(gl, glCache, 1, sceneDepthTex);
        gl.uniformMatrix4fv(uCsInvVP, false, cam.invViewProj);
        gl.uniformMatrix4fv(uCsVP, false, cam.viewProj);
        gl.uniform3fv(uCsSun, csOpt.sunDir ?? DEF_CS_SUN);
        gl.uniform1f(uCsMaxD, csOpt.maxDist ?? 0.65);
        gl.uniform1f(uCsThick, csOpt.thickness ?? 0.012);
        gl.uniform1f(uCsStr, csOpt.strength ?? 0.58);
        gl.uniform1f(uCsBias, csOpt.bias ?? 0.0005);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        activeColorTex = dstTex;
      }

      // C. Bokeh Depth of Field (ping-pong safe to prevent FBO feedback loop after contactShadows)
      if (useDof) {
        const dstFbo = activeColorTex === postTexB ? postFboA : postFboB;
        const dstTex = activeColorTex === postTexB ? postTexA : postTexB;
        gl.bindFramebuffer(gl.FRAMEBUFFER, dstFbo);
        gl.viewport(0, 0, curW, curH);
        cachedUseProgram(gl, glCache, dofProg);
        cachedBindTex2D(gl, glCache, 0, activeColorTex);
        cachedBindTex2D(gl, glCache, 1, sceneDepthTex);
        gl.uniform2f(uDofTexel, 1.0 / curW, 1.0 / curH);
        gl.uniform1f(uDofNear, cam.near ?? 0.1);
        gl.uniform1f(uDofFar, cam.far ?? 220.0);
        gl.uniform1f(uDofFocus, dofOpt.focusDist ?? 6.8);
        gl.uniform1f(uDofAper, dofOpt.aperture ?? 2.6);
        gl.uniform1f(uDofMax, dofOpt.maxBlur ?? 3.6);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        activeColorTex = dstTex;
      }

      // 1. Half-res soft-knee bright pass
      gl.bindFramebuffer(gl.FRAMEBUFFER, hFbo);
      gl.viewport(0, 0, hw, hh);
      cachedUseProgram(gl, glCache, brightProg);
      cachedBindTex2D(gl, glCache, 0, activeColorTex);
      gl.uniform1f(uThreshold, override?.threshold ?? defThresh);
      gl.uniform1f(uKnee, override?.knee ?? defKnee);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // 2. Quarter-res separable Gaussian blur (tight bloom)
      cachedUseProgram(gl, glCache, blurProg);

      gl.bindFramebuffer(gl.FRAMEBUFFER, qFboA);
      gl.viewport(0, 0, qw, qh);
      cachedBindTex2D(gl, glCache, 0, hTex);
      gl.uniform2f(uBlurDir, 1.0 / qw, 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, qFboB);
      cachedBindTex2D(gl, glCache, 0, qTexA);
      gl.uniform2f(uBlurDir, 0.0, 1.0 / qh);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // 3. Eighth-res separable Gaussian blur (wide atmospheric halo)
      gl.bindFramebuffer(gl.FRAMEBUFFER, eFboA);
      gl.viewport(0, 0, ew, eh);
      cachedBindTex2D(gl, glCache, 0, qTexB);
      gl.uniform2f(uBlurDir, 1.35 / ew, 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, eFboB);
      cachedBindTex2D(gl, glCache, 0, eTexA);
      gl.uniform2f(uBlurDir, 0.0, 1.35 / eh);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // 4. Composite -> Default Framebuffer (ACES Filmic + Full Color Grading + sRGB + Dither)
      const presetName = typeof override?.grade === 'string' ? override.grade : override?.grade?.preset;
      const baseG = COLOR_GRADE_PRESETS[presetName] ?? COLOR_GRADE_PRESETS.neutral;
      const g = (typeof override?.grade === 'object' && override.grade) ? { ...baseG, ...override.grade } : baseG;

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, curW, curH);
      cachedUseProgram(gl, glCache, compProg);
      cachedBindTex2D(gl, glCache, 0, activeColorTex);
      cachedBindTex2D(gl, glCache, 1, qTexB);
      cachedBindTex2D(gl, glCache, 2, eTexB);
      gl.uniform1f(uExposure, override?.exposure ?? g.exposure ?? defExposure);
      gl.uniform1f(uTightAmt, override?.bloomTight ?? defTight);
      gl.uniform1f(uWideAmt, override?.bloomWide ?? defWide);
      gl.uniform1f(uVigAmt, override?.vignette ?? g.vignette ?? defVig);
      gl.uniform1f(uCaAmt, override?.ca ?? g.ca ?? defCa);
      gl.uniform1f(uContrast, g.contrast ?? 1.0);
      gl.uniform1f(uSaturation, g.saturation ?? 1.0);
      gl.uniform1f(uTemp, g.temperature ?? 0.0);
      gl.uniform1f(uTint, g.tint ?? 0.0);
      gl.uniform3fv(uLift, g.lift ?? DEF_ZERO3);
      gl.uniform3fv(uGamma, g.gamma ?? DEF_ONE3);
      gl.uniform3fv(uGain, g.gain ?? DEF_ONE3);
      gl.uniform1f(uGrain, override?.grain ?? defGrain);
      gl.uniform1f(uHalftone, override?.halftone ?? defHalftone);
      gl.uniform1f(uPaperGrain, override?.paperGrain ?? defPaperGrain);
      gl.uniform1f(uCompTime, override?.time ?? fogOpt?.time ?? 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.activeTexture(gl.TEXTURE0);
      gl.enable(gl.DEPTH_TEST);
      resetGLStateCache(glCache);
    },
    dispose,
  };
}

// ---------------------------------------------------------------------------
// Zero-VBO Cinematic Backdrop (Spectral Starfield + Nebula / Studio Softbox)
// ---------------------------------------------------------------------------
export function createBackdrop(gl, opts = {}) {
  const hdr = Boolean(opts.hdr);
  const prog = compileProgram(gl, FULLSCREEN_VS, `#version 300 es
    precision highp float;
    in vec2 vUv;
    uniform vec3 uTop;
    uniform vec3 uMid;
    uniform vec3 uGlow;
    uniform vec2 uGlowPos;
    uniform vec2 uSunPos;
    uniform vec3 uSunGlow;
    uniform float uStars;
    uniform float uNebula;
    uniform float uTime;
    uniform float uHdr;
    out vec4 fragColor;

    float hash(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    float vnoise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
        f.y
      );
    }
    float fbm(vec2 p) {
      float s = 0.0, a = 0.5;
      mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
      for (int i = 0; i < 4; i++) {
        s += a * vnoise(p);
        p = rot * p * 2.05;
        a *= 0.5;
      }
      return s;
    }

    vec3 starLayer(vec2 uv, vec2 scale, float thresh, float bright, float t) {
      vec2 p = uv * scale;
      vec2 id = floor(p);
      vec2 f = fract(p) - 0.5;
      float h = hash(id);
      if (h < thresh) return vec3(0.0);
      vec2 off = vec2(hash(id + 17.3), hash(id + 41.7)) - 0.5;
      float d = length(f - off * 0.55);
      float core = smoothstep(0.16, 0.0, d);
      float halo = exp(-d * d * 48.0) * 0.35;
      float temp = hash(id + 91.1);
      vec3 scol = mix(vec3(0.68, 0.82, 1.0), vec3(1.0, 0.90, 0.72), temp);
      float tw = 0.78 + 0.22 * sin(t * (1.2 + temp * 2.2) + h * 400.0);
      return scol * (core + halo) * bright * tw * ((h - thresh) / (1.0 - thresh) * 0.75 + 0.35);
    }

    void main() {
      float y = vUv.y;
      vec3 col = mix(uMid, uTop, smoothstep(0.0, 0.94, y));
      float d = length((vUv - uGlowPos) * vec2(1.4, 1.0));
      col += uGlow * exp(-d * d * 5.2);

      // Subtle diagonal Milky Way / dust lane nebula
      if (uNebula > 0.01) {
        vec2 np = (vUv - 0.5) * vec2(1.8, 1.1);
        float band = exp(-pow((np.y - np.x * 0.38 - 0.05) * 3.1, 2.0));
        float n = fbm(vUv * vec2(5.2, 3.4) + vec2(0.0, uTime * 0.002));
        float dust = smoothstep(0.32, 0.78, n);
        vec3 nebCol = mix(vec3(0.025, 0.048, 0.095), vec3(0.095, 0.042, 0.068), fbm(vUv * 2.7 + 4.1));
        col += nebCol * band * dust * uNebula;
      }

      // 3-layer spectral sub-pixel starfield
      if (uStars > 0.01) {
        col += starLayer(vUv, vec2(180.0, 102.0), 0.990, 1.25, uTime) * uStars;
        col += starLayer(vUv + 0.37, vec2(320.0, 180.0), 0.992, 0.65, uTime) * uStars;
        col += starLayer(vUv + 0.71, vec2(96.0, 54.0), 0.996, 1.85, uTime) * uStars;
      }

      // Optional distant solar corona / anamorphic streak
      if (dot(uSunGlow, uSunGlow) > 0.0001) {
        vec2 sd = (vUv - uSunPos) * vec2(1.777, 1.0);
        float sr = length(sd);
        float disc = exp(-sr * sr * 900.0) * 3.2;
        float corona = exp(-sr * 5.2) * 0.55;
        float streak = exp(-abs(sd.y) * 95.0) * exp(-abs(sd.x) * 3.6) * 0.28;
        col += uSunGlow * (disc + corona + streak);
      }

      if (uHdr < 0.5) {
        float vig = length(vUv - 0.5);
        col *= 1.0 - smoothstep(0.45, 0.98, vig) * 0.42;
      }
      fragColor = vec4(clamp(col, vec3(0.0), vec3(10.0)), 1.0);
    }
  `);
  const vao = gl.createVertexArray();
  const uTop = gl.getUniformLocation(prog, 'uTop');
  const uMid = gl.getUniformLocation(prog, 'uMid');
  const uGlow = gl.getUniformLocation(prog, 'uGlow');
  const uGlowPos = gl.getUniformLocation(prog, 'uGlowPos');
  const uSunPos = gl.getUniformLocation(prog, 'uSunPos');
  const uSunGlow = gl.getUniformLocation(prog, 'uSunGlow');
  const uStars = gl.getUniformLocation(prog, 'uStars');
  const uNebula = gl.getUniformLocation(prog, 'uNebula');
  const uTime = gl.getUniformLocation(prog, 'uTime');
  const uHdr = gl.getUniformLocation(prog, 'uHdr');

  const top = opts.top ?? [0.002, 0.003, 0.008];
  const mid = opts.mid ?? [0.008, 0.010, 0.018];
  const glow = opts.glow ?? [0.04, 0.02, 0.01];
  const glowPos = opts.glowPos ?? [0.5, 0.38];
  const sunPos = opts.sunPos ?? [0.85, 0.78];
  const sunGlow = opts.sunGlow ?? [0.0, 0.0, 0.0];
  const stars = opts.stars ?? 0.7;
  const nebula = opts.nebula ?? (stars > 0.2 ? 0.55 : 0.0);

  // Upload immutable backdrop uniforms ONCE at creation
  gl.useProgram(prog);
  gl.uniform3fv(uTop, top);
  gl.uniform3fv(uMid, mid);
  gl.uniform3fv(uGlow, glow);
  gl.uniform2fv(uGlowPos, glowPos);
  gl.uniform2fv(uSunPos, sunPos);
  gl.uniform3fv(uSunGlow, sunGlow);
  gl.uniform1f(uStars, stars);
  gl.uniform1f(uNebula, nebula);
  gl.uniform1f(uHdr, hdr ? 1.0 : 0.0);

  return {
    draw(t = 0) {
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.uniform1f(uTime, t);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.depthMask(true);
      gl.enable(gl.DEPTH_TEST);
    },
  };
}

// ---------------------------------------------------------------------------
// Cook-Torrance GGX PBR + Procedural IBL + Micro-Normal Detail Instanced Mesh
// 32 B/instance (colored=false) OR 48 B/instance (colored=true)
// ---------------------------------------------------------------------------
export const DETAIL_MODES = Object.freeze({
  none: 0,
  titanium: 1,
  solar: 2,
  kapton: 3,
  carbon: 4,
  emissive: 5,
});

export function createInstancedMesh(gl, geo, maxInstances, opts = {}) {
  const colored = Boolean(opts.colored);
  const floatsPerInst = colored ? 12 : 8; // 32 B or 48 B
  const strideBytes = floatsPerInst * 4;
  const instanceData = new Float32Array(maxInstances * floatsPerInst);
  const hdr = Boolean(opts.hdr);
  const metalness = opts.metalness ?? (colored ? 0.72 : 0.88);
  const roughness = opts.roughness ?? (colored ? 0.28 : 0.22);
  const envMode = opts.envMode ?? 0;
  const detailMode = opts.detailMode ?? 0;
  const fastPbr = Boolean(opts.fastPbr);

  const vs = fastPbr ? `#version 300 es
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec3 aNormal;
    layout(location = 2) in vec4 aQuat;     // (qx, qy, qz, qw)
    layout(location = 3) in vec4 aPosScale; // (tx, ty, tz, scale)
    ${colored ? 'layout(location = 4) in vec4 aColor;' : ''}
    uniform mat4 uViewProj;
    out vec3 vPosW;
    out vec3 vNormalW;
    ${colored ? 'out vec3 vCol;' : ''}
    vec3 qrot(vec4 q, vec3 v) {
      vec3 t = 2.0 * cross(q.xyz, v);
      return v + q.w * t + cross(q.xyz, t);
    }
    void main() {
      vec3 wp = qrot(aQuat, aPos * aPosScale.w) + aPosScale.xyz;
      vPosW = wp;
      vNormalW = normalize(qrot(aQuat, aNormal) + vec3(0.0, 1e-6, 0.0));
      ${colored ? 'vCol = pow(max(aColor.rgb, vec3(0.0)), vec3(2.2));' : ''}
      gl_Position = uViewProj * vec4(wp, 1.0);
    }
  ` : `#version 300 es
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec3 aNormal;
    layout(location = 2) in vec4 aQuat;     // (qx, qy, qz, qw)
    layout(location = 3) in vec4 aPosScale; // (tx, ty, tz, scale)
    ${colored ? 'layout(location = 4) in vec4 aColor;' : ''}
    uniform mat4 uViewProj;
    uniform float uTime;
    out vec3 vPosW;
    out vec3 vNormalW;
    out vec3 vLocalPos;
    out vec3 vCol;
    out float vEmis;
    vec3 qrot(vec4 q, vec3 v) {
      vec3 t = 2.0 * cross(q.xyz, v);
      return v + q.w * t + cross(q.xyz, t);
    }
    void main() {
      vec3 localP = aPos * aPosScale.w;
      vec3 wp = qrot(aQuat, localP) + aPosScale.xyz;
      vPosW = wp;
      vLocalPos = aPos;
      vNormalW = normalize(qrot(aQuat, aNormal) + vec3(0.0, 1e-6, 0.0));
      ${colored ? `
        vCol = pow(max(aColor.rgb, vec3(0.0)), vec3(2.2));
        vEmis = aColor.a;
      ` : `
        float r = length(aPosScale.xyz);
        float orient = 0.5 + 0.5 * dot(vNormalW, normalize(vec3(0.35, 0.85, 0.25)));
        float az = atan(aPosScale.z, aPosScale.x) * 0.15915494 + 0.5;
        vec3 deepCobalt = vec3(0.020, 0.20, 0.78);
        vec3 chromeCyan = vec3(0.06, 0.62, 0.96);
        vec3 titaniumGold = vec3(1.00, 0.28, 0.03);
        vec3 violetAlloy = vec3(0.34, 0.08, 0.76);
        float radial = clamp((r - 1.0) / 8.2, 0.0, 1.0);
        float band = 0.5 + 0.5 * sin(az * 12.566 + r * 0.55 - uTime * 1.1);
        float pulse = 0.5 + 0.5 * sin(r * 0.9 - uTime * 2.6 + aQuat.z * 5.0);
        vec3 coreCol = mix(titaniumGold, chromeCyan, smoothstep(0.08, 0.50, radial));
        vec3 outerCol = mix(deepCobalt, violetAlloy, band * 0.62);
        vCol = mix(coreCol, outerCol, smoothstep(0.46, 0.98, radial));
        vCol *= (0.76 + 0.34 * orient);
        float noseWake = smoothstep(0.28, -0.42, aPos.z);
        vEmis = (1.0 - smoothstep(0.4, 3.6, r)) * 0.78
              + pulse * 0.18 * smoothstep(0.22, 0.92, radial)
              + noseWake * (0.28 + 0.42 * (1.0 - smoothstep(0.5, 4.5, r)));
      `}
      gl_Position = uViewProj * vec4(wp, 1.0);
    }
  `;

  const fs = fastPbr ? `#version 300 es
    precision mediump float;
    in vec3 vPosW;
    in vec3 vNormalW;
    ${colored ? 'in vec3 vCol;' : ''}
    uniform vec3 uCamPos;
    uniform vec3 uFogCol;
    uniform float uFogDensity;
    uniform vec3 uKeyDir;
    uniform vec3 uSunCol;
    uniform vec3 uFillCol;
    uniform float uMetal;
    uniform float uRough;
    out vec4 fragColor;

    const float PI = 3.14159265;
    const vec3 BASE_COL = vec3(0.048, 0.560, 1.000);

    vec3 aces(vec3 x) {
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }

    void main() {
      vec3 N = normalize(vNormalW);
      vec3 V = normalize(uCamPos - vPosW);
      vec3 L = normalize(uKeyDir);
      vec3 albedo = ${colored ? 'vCol' : 'BASE_COL'};
      float ndl = max(dot(N, L), 0.0);
      float ndv = max(dot(N, V), 1e-4);
      vec3 F0 = mix(vec3(0.04), albedo, uMetal);
      vec3 col = albedo * uFillCol * (0.55 + 0.45 * N.y);

      if (ndl > 0.0) {
        vec3 H = normalize(L + V);
        float ndh = max(dot(N, H), 0.0);
        float a = uRough * uRough;
        float a2 = a * a;
        float d = ndh * ndh * (a2 - 1.0) + 1.0;
        float D = a2 / max(PI * d * d, 1e-5);
        float k = (uRough + 1.0);
        k = (k * k) * 0.125;
        float G = (ndv / (ndv * (1.0 - k) + k)) * (ndl / (ndl * (1.0 - k) + k));
        float f1 = 1.0 - max(dot(H, V), 0.0);
        float f2 = f1 * f1;
        vec3 F = F0 + (1.0 - F0) * (f2 * f2 * f1);
        vec3 spec = (D * G * F) / max(4.0 * ndv * ndl, 1e-4);
        vec3 kD = (vec3(1.0) - F) * (1.0 - uMetal);
        col += (kD * albedo / PI + spec) * uSunCol * ndl;
      }

      vec3 toC = uCamPos - vPosW;
      float d2 = dot(toC, toC);
      float fogF = 1.0 - exp(-d2 * uFogDensity * uFogDensity);
      col = mix(col, uFogCol, clamp(fogF, 0.0, 1.0));
      fragColor = vec4(sqrt(aces(col)), 1.0);
    }
  ` : `#version 300 es
    precision highp float;
    #define DETAIL_MODE ${detailMode}
    #define ENV_MODE ${envMode}
    #define USE_HDR ${hdr ? 1 : 0}
    in vec3 vPosW;
    in vec3 vNormalW;
    in vec3 vLocalPos;
    in vec3 vCol;
    in float vEmis;
    uniform vec3 uCamPos;
    uniform vec3 uFogCol;
    uniform float uFogDensity;
    uniform vec3 uKeyDir;
    uniform vec3 uSunCol;
    uniform vec3 uFillDir;
    uniform vec3 uFillCol;
    uniform vec3 uPoint1Pos;
    uniform vec3 uPoint1Col;
    uniform vec3 uPoint2Pos;
    uniform vec3 uPoint2Col;
    uniform float uMetal;
    uniform float uRough;
    out vec4 fragColor;

    const float PI = 3.14159265;

    float h31(vec3 p) {
      p = fract(p * 0.1031);
      p += dot(p, p.yzx + 33.33);
      return fract((p.x + p.y) * p.z);
    }
    float vnoise3(vec3 p) {
      vec3 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x),
            mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
        mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x),
            mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y),
        f.z
      );
    }

    vec3 perturbNormal(vec3 N, vec3 wp, float h, float scale) {
      vec3 dpdx = dFdx(wp);
      vec3 dpdy = dFdy(wp);
      float dhdx = dFdx(h);
      float dhdy = dFdy(h);
      vec3 r1 = cross(dpdy, N);
      vec3 r2 = cross(N, dpdx);
      float det = dot(dpdx, r1);
      if (abs(det) < 1e-9) return N;
      vec3 surfGrad = (dhdx * r1 + dhdy * r2) / det;
      float sLen = length(surfGrad);
      if (sLen > 1e-5) {
        // Softly limit micro-normal tilt so silhouettes and distant meshes stay silky smooth!
        float mag = min(sLen * scale, 0.34);
        surfGrad = (surfGrad / sLen) * mag;
      } else {
        return N;
      }
      return normalize(N - surfGrad);
    }

    float distGGX(float ndh, float r) {
      float a = r * r;
      float a2 = a * a;
      float d = ndh * ndh * (a2 - 1.0) + 1.0;
      return a2 / max(PI * d * d, 1e-5);
    }
    float geomSchlick(float ndv, float r) {
      float k = (r + 1.0);
      k = (k * k) * 0.125;
      return ndv / max(ndv * (1.0 - k) + k, 1e-5);
    }
    vec3 fresnelSchlick(float cosT, vec3 F0) {
      return F0 + (1.0 - F0) * pow(clamp(1.0 - cosT, 0.0, 1.0), 5.0);
    }
    vec3 fresnelRough(float cosT, vec3 F0, float r) {
      return F0 + (max(vec3(1.0 - r), F0) - F0) * pow(clamp(1.0 - cosT, 0.0, 1.0), 5.0);
    }

    // Procedural HDRI Image-Based Lighting environments (compile-time specialized via ENV_MODE)
    vec3 sampleEnv(vec3 dir, float rough) {
      float sharp = mix(48.0, 2.5, clamp(rough, 0.0, 1.0));
      #if ENV_MODE == 0
        // Low-Earth Orbit: black zenith, glowing blue-white Earth albedo bounce from -Y, solar disc
        float earthMask = smoothstep(0.18, -0.42, dir.y);
        vec3 earthCol = mix(vec3(0.06, 0.18, 0.44), vec3(0.28, 0.54, 0.90), smoothstep(-0.15, -0.85, dir.y));
        float horizonLine = exp(-pow((dir.y + 0.02) * 7.5, 2.0));
        vec3 col = vec3(0.008, 0.012, 0.024) + earthCol * earthMask * 0.95 + vec3(0.22, 0.56, 1.0) * horizonLine * 0.55;
        float sunAmt = pow(max(dot(dir, normalize(uKeyDir)), 0.0), sharp * 1.4);
        col += vec3(3.4, 3.1, 2.7) * sunAmt * (1.0 - rough * 0.65);
        return col;
      #elif ENV_MODE == 1
        // Precision Dark Robotics Studio: crisp overhead softbox strips + cool cyan floor bounce
        float topBox1 = smoothstep(0.55, 0.86, dir.y) * smoothstep(0.45, 0.10, abs(dir.x - 0.35));
        float topBox2 = smoothstep(0.50, 0.82, dir.y) * smoothstep(0.35, 0.08, abs(dir.x + 0.45));
        float rimStrip = smoothstep(0.35, 0.0, abs(dir.y - 0.15)) * smoothstep(0.3, 0.9, -dir.z);
        float floorBounce = smoothstep(0.1, -0.8, dir.y);
        float blurMix = mix(1.0, 0.35, rough);
        vec3 col = vec3(0.022, 0.030, 0.042);
        col += vec3(2.2, 2.35, 2.6) * topBox1 * blurMix * 0.9;
        col += vec3(1.5, 1.85, 2.3) * topBox2 * blurMix * 0.6;
        col += vec3(0.45, 1.15, 1.55) * rimStrip * blurMix * 0.65;
        col += vec3(0.04, 0.14, 0.16) * floorBounce;
        return col;
      #elif ENV_MODE == 3
        // Sunlit Classical Daylight Sky: ivory-blue zenith, golden horizon, warm travertine bounce
        float skyT = clamp(dir.y, 0.0, 1.0);
        vec3 zenithCol = vec3(0.42, 0.58, 0.82);
        vec3 horizonCol = vec3(0.95, 0.84, 0.66);
        vec3 bounceCol = vec3(0.38, 0.32, 0.24);
        vec3 sky = mix(horizonCol, zenithCol, pow(skyT, 0.55));
        float groundT = smoothstep(0.08, -0.55, dir.y);
        vec3 col = mix(sky, bounceCol, groundT);
        float sunAmt = pow(max(dot(dir, normalize(uKeyDir)), 0.0), sharp * 1.2);
        col += vec3(2.8, 2.45, 1.9) * sunAmt * (1.0 - rough * 0.65);
        return col;
      #else
        // Deep Cosmic Dual-Temp Specular Sky
        float up = smoothstep(-0.6, 0.85, dir.y);
        vec3 col = mix(vec3(0.035, 0.020, 0.055), vec3(0.015, 0.042, 0.085), up);
        float warmLobe = pow(max(dot(dir, normalize(vec3(0.7, 0.3, 0.5))), 0.0), sharp * 0.4);
        float coolLobe = pow(max(dot(dir, normalize(vec3(-0.7, 0.4, -0.5))), 0.0), sharp * 0.45);
        col += vec3(1.6, 0.58, 0.18) * warmLobe * (1.0 - rough * 0.5);
        col += vec3(0.24, 0.88, 1.45) * coolLobe * (1.0 - rough * 0.5);
        return col;
      #endif
    }

    vec3 evalLight(vec3 N, vec3 V, vec3 L, vec3 lCol, vec3 albedo, float rough, float metal, vec3 F0) {
      float ndl = max(dot(N, L), 0.0);
      if (ndl <= 0.0) return vec3(0.0);
      vec3 H = normalize(L + V);
      float ndv = max(dot(N, V), 1e-4);
      float ndh = max(dot(N, H), 0.0);
      float hdv = max(dot(H, V), 0.0);
      float D = distGGX(ndh, rough);
      float G = geomSchlick(ndv, rough) * geomSchlick(ndl, rough);
      vec3 F = fresnelSchlick(hdv, F0);
      vec3 spec = (D * G * F) / max(4.0 * ndv * ndl, 1e-4);
      vec3 kD = (vec3(1.0) - F) * (1.0 - metal);
      return (kD * albedo / PI + spec) * lCol * ndl;
    }

    vec3 aces(vec3 x) {
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }

    void main() {
      vec3 N = normalize(vNormalW);
      vec3 V = normalize(uCamPos - vPosW);
      vec3 albedo = vCol;
      float rough = uRough;
      float metal = uMetal;

      // Pure emissive plasma/beacon cores skip heavy PBR micro-detail
      #if DETAIL_MODE == 5
        float rim = pow(clamp(1.0 - max(dot(N, V), 0.0), 0.0, 1.0), 2.2);
        vec3 col = albedo * (1.2 + vEmis * 2.8) + mix(albedo, vec3(1.0), 0.65) * (0.45 + rim * 1.1) * vEmis;
        #if USE_HDR
          fragColor = vec4(clamp(col, vec3(0.0), vec3(14.0)), 1.0);
        #else
          fragColor = vec4(pow(aces(col), vec3(1.0 / 2.2)), 1.0);
        #endif
        return;
      #else

      // Procedural anti-aliased micro-normal & PBR roughness modulation (zero textures!)
      float aaFade = 1.0 - smoothstep(0.06, 0.38, length(fwidth(vLocalPos)));
      #if DETAIL_MODE == 1
        // Aerospace thermal hull paneling + subtle recessed seam lines & wear
        vec3 p = vLocalPos * 4.5;
        float gx = abs(fract(p.x) - 0.5);
        float gy = abs(fract(p.y) - 0.5);
        float gz = abs(fract(p.z) - 0.5);
        float seam = 1.0 - smoothstep(0.455, 0.492, max(gx, max(gy, gz)));
        float grain = vnoise3(vLocalPos * 14.0);
        albedo *= (0.91 + 0.09 * seam) * (0.96 + 0.06 * grain);
        rough = clamp(rough + (1.0 - seam) * 0.22 * aaFade + (grain - 0.5) * 0.06, 0.14, 0.80);
        N = perturbNormal(N, vPosW, seam * 0.45 + grain * 0.06, 0.08 * aaFade);
      #elif DETAIL_MODE == 2
        // Photovoltaic sapphire solar cells with silver grid busbars
        vec2 uv = vLocalPos.xy * vec2(10.0, 12.0);
        vec2 f = abs(fract(uv) - 0.5);
        float cellBorder = smoothstep(0.42, 0.47, max(f.x, f.y));
        float fineGrid = smoothstep(0.44, 0.49, abs(fract(uv.y * 4.0) - 0.5));
        float grid = max(cellBorder, fineGrid * 0.38) * aaFade;
        float varCell = h31(vec3(floor(uv), 1.0));
        vec3 cellCol = mix(vec3(0.010, 0.038, 0.165), vec3(0.018, 0.072, 0.245), varCell * aaFade);
        albedo = mix(cellCol, vec3(0.68, 0.74, 0.84), grid);
        rough = mix(0.12, 0.26, grid);
        metal = mix(0.48, 0.90, grid);
        N = perturbNormal(N, vPosW, grid * -0.18, 0.06 * aaFade);
      #elif DETAIL_MODE == 3
        // Crinkled Gold Kapton MLI Thermal Foil!
        float n1 = vnoise3(vLocalPos * 13.0);
        float n2 = vnoise3(vLocalPos * 26.0 + 7.3);
        float crinkle = abs(n1 - 0.5) * 1.4 + abs(n2 - 0.5) * 0.7;
        albedo = mix(vec3(0.76, 0.44, 0.05), vec3(1.0, 0.74, 0.20), clamp(crinkle * 0.75, 0.0, 1.0));
        rough = clamp(0.16 + 0.20 * (1.0 - n1), 0.14, 0.42);
        metal = 0.96;
        N = perturbNormal(N, vPosW, crinkle, 0.18 * aaFade);
      #elif DETAIL_MODE == 4
        // 2x2 Diagonal Carbon-Fiber Twill Weave
        vec2 uv = vec2(vLocalPos.x + vLocalPos.y, vLocalPos.z) * 20.0;
        float diag = sin((uv.x + uv.y) * PI);
        float crossW = sin((uv.x - uv.y) * PI);
        float weave = (0.5 + 0.5 * (diag * crossW)) * aaFade + 0.5 * (1.0 - aaFade);
        albedo = mix(vec3(0.028, 0.034, 0.044), vec3(0.095, 0.108, 0.130), weave);
        rough = mix(0.36, 0.18, weave);
        metal = 0.44;
        N = perturbNormal(N, vPosW, weave, 0.07 * aaFade);
      #elif DETAIL_MODE == 6
        // Classical honed travertine / veined marble (zero dark sci-fi grid tiles!)
        float w1 = vnoise3(vLocalPos * 1.8 + vec3(0.4, 1.1, 0.7));
        float w2 = vnoise3(vLocalPos * 4.2 + w1 * 1.9);
        float vein = smoothstep(0.46, 0.56, vnoise3(vLocalPos * vec3(1.2, 2.6, 1.2) + vec3(w2 * 1.6, -w1 * 0.8, w2 * 1.2)));
        float fine = vnoise3(vLocalPos * 11.5);
        albedo = mix(albedo * (0.94 + 0.10 * w1), albedo * 1.12 + vec3(0.05, 0.04, 0.025), vein * 0.42);
        albedo *= (0.97 + 0.05 * fine);
        rough = clamp(rough + (fine - 0.5) * 0.10 - vein * 0.06, 0.24, 0.78);
        N = perturbNormal(N, vPosW, vein * 0.08 + fine * 0.04, 0.035 * aaFade);
      #elif DETAIL_MODE == 7
        // Weathered ashlar stone & plaster: coursed mortar seams, ground dampness, dust & edge wear (zero plastic!)
        vec3 sp = vLocalPos * vec3(1.45, 2.35, 1.45);
        float courseRow = floor(sp.y);
        float courseU = sp.x + sp.z + mod(courseRow, 2.0) * 0.5;
        float mortarY = smoothstep(0.04, 0.11, min(fract(sp.y), 1.0 - fract(sp.y)));
        float mortarX = smoothstep(0.035, 0.095, min(fract(courseU), 1.0 - fract(courseU)));
        float mortar = min(mortarX, mortarY);
        float blockVar = 0.86 + 0.24 * h31(vec3(floor(courseU), courseRow, 2.0));
        float dirt = vnoise3(vLocalPos * 3.1 + vec3(1.7, 0.3, -2.1));
        float grit = vnoise3(vLocalPos * 13.5);
        float dampBase = smoothstep(-0.35, -1.35, vLocalPos.y) * (0.45 + 0.55 * dirt);
        float edgeWear = clamp(1.0 - abs(dot(N, vec3(0.0, 1.0, 0.0))), 0.0, 1.0) * smoothstep(0.55, 0.88, dirt) * 0.14;
        albedo *= blockVar * (0.68 + 0.32 * mortar) * (0.88 + 0.18 * grit);
        albedo = mix(albedo, albedo * vec3(0.58, 0.62, 0.50), dampBase * 0.58);
        albedo = mix(albedo, albedo * 1.18 + vec3(0.04), edgeWear);
        rough = clamp(0.46 + (1.0 - mortar) * 0.26 + (1.0 - grit) * 0.14 + dampBase * 0.16 - edgeWear * 0.22, 0.34, 0.92);
        N = perturbNormal(N, vPosW, mortar * 0.42 + grit * 0.14 + dirt * 0.08, 0.14 * aaFade);
      #elif DETAIL_MODE == 8
        // Aged cedar roof shingles & weathered timber planks: staggered courses, grain streaks & valley moss
        vec3 wp = vLocalPos * vec3(2.8, 3.6, 2.8);
        float rowId = floor(wp.y + wp.z * 0.5);
        float shU = wp.x * 1.25 + wp.z * 1.25 + mod(rowId, 2.0) * 0.5;
        float lip = smoothstep(0.0, 0.16, fract(wp.y + wp.z * 0.5));
        float gap = smoothstep(0.03, 0.09, min(fract(shU), 1.0 - fract(shU)));
        float shingle = mix(0.62, 1.0, lip * gap);
        float grain = vnoise3(vec3(wp.x * 6.5, wp.y * 1.4, wp.z * 6.5));
        float mossNoise = smoothstep(0.58, 0.82, vnoise3(vLocalPos * 2.4 + vec3(-3.2, 1.1, 2.7)));
        float sunBleach = smoothstep(0.2, 1.4, vLocalPos.y) * 0.12;
        albedo *= shingle * (0.84 + 0.28 * grain) + sunBleach;
        albedo = mix(albedo, vec3(0.11, 0.22, 0.09), mossNoise * (1.0 - lip * 0.5) * 0.38);
        rough = clamp(0.42 + (1.0 - grain) * 0.28 + mossNoise * 0.22 + (1.0 - gap) * 0.16, 0.36, 0.90);
        N = perturbNormal(N, vPosW, shingle * 0.38 + grain * 0.16, 0.16 * aaFade);
      #else
        // Silky brushed aerospace titanium / alloy
        float brush = vnoise3(vec3(vLocalPos.x * 6.0, vLocalPos.y * 22.0, vLocalPos.z * 6.0));
        rough = clamp(rough + (brush - 0.5) * 0.06 * aaFade, 0.10, 0.70);
      #endif

      vec3 F0 = mix(vec3(0.04), albedo, metal);
      vec3 Lo = vec3(0.0);
      Lo += evalLight(N, V, normalize(uKeyDir), uSunCol, albedo, rough, metal, F0);
      Lo += evalLight(N, V, normalize(uFillDir), uFillCol, albedo, rough, metal, F0);

      // Dynamic point light 1 (thruster plume / reactor)
      if (dot(uPoint1Col, uPoint1Col) > 0.0001) {
        vec3 toL = uPoint1Pos - vPosW;
        float d2 = max(dot(toL, toL), 0.35);
        Lo += evalLight(N, V, toL * inversesqrt(d2), uPoint1Col / d2, albedo, rough, metal, F0);
      }
      // Dynamic point light 2 (docking beacon / orbiting plasma core)
      if (dot(uPoint2Col, uPoint2Col) > 0.0001) {
        vec3 toL = uPoint2Pos - vPosW;
        float d2 = max(dot(toL, toL), 0.35);
        Lo += evalLight(N, V, toL * inversesqrt(d2), uPoint2Col / d2, albedo, rough, metal, F0);
      }

      // Procedural Analytic IBL (diffuse irradiance + Fresnel-weighted specular reflection)
      float ndv = max(dot(N, V), 1e-4);
      vec3 Fenv = fresnelRough(ndv, F0, rough);
      vec3 kD = (vec3(1.0) - Fenv) * (1.0 - metal);
      vec3 R = reflect(-V, N);
      vec3 irr = sampleEnv(N, 0.96);
      vec3 prefilt = sampleEnv(R, rough);
      vec3 ambient = kD * albedo * irr * 0.48 + Fenv * prefilt * (1.0 - rough * 0.55);

      vec3 col = ambient + Lo + vCol * (vEmis * (USE_HDR > 0 ? 2.15 : 0.95));

      float dist = length(uCamPos - vPosW);
      float fogF = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
      col = mix(col, uFogCol, clamp(fogF, 0.0, 0.88));

      #if USE_HDR
        fragColor = vec4(clamp(col, vec3(0.0), vec3(14.0)), 1.0);
      #else
        col = pow(aces(col * 0.96), vec3(1.0 / 2.2));
        fragColor = vec4(col, 1.0);
      #endif
      #endif
    }
  `;

  const prog = compileProgram(gl, vs, fs);

  const posBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.bufferData(gl.ARRAY_BUFFER, geo.positions, gl.STATIC_DRAW);

  const normBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
  gl.bufferData(gl.ARRAY_BUFFER, geo.normals, gl.STATIC_DRAW);

  const idxBuf = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.indices, gl.STATIC_DRAW);

  // 4-slot ring-buffered instance VBO/VAO eliminates implicit GPU-to-CPU sync stalls
  // on back-to-back bufferSubData uploads in ANGLE/SwiftShader and real GPUs.
  const RING = 4;
  const vaos = [];
  const instBufs = [];
  for (let r = 0; r < RING; r++) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);

    const instBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    gl.bufferData(gl.ARRAY_BUFFER, instanceData.byteLength, gl.STREAM_DRAW);

    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, strideBytes, 0);
    gl.vertexAttribDivisor(2, 1);

    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, strideBytes, 16);
    gl.vertexAttribDivisor(3, 1);

    if (colored) {
      gl.enableVertexAttribArray(4);
      gl.vertexAttribPointer(4, 4, gl.FLOAT, false, strideBytes, 32);
      gl.vertexAttribDivisor(4, 1);
    }

    vaos.push(vao);
    instBufs.push(instBuf);
  }
  gl.bindVertexArray(null);
  let ringIdx = 0;

  const loc = (n) => gl.getUniformLocation(prog, n);
  const uViewProj = loc('uViewProj');
  const uTime = loc('uTime');
  const uCamPos = loc('uCamPos');
  const uFogCol = loc('uFogCol');
  const uFogDensity = loc('uFogDensity');
  const uKeyDir = loc('uKeyDir');
  const uSunCol = loc('uSunCol');
  const uFillDir = loc('uFillDir');
  const uFillCol = loc('uFillCol');
  const uPoint1Pos = loc('uPoint1Pos');
  const uPoint1Col = loc('uPoint1Col');
  const uPoint2Pos = loc('uPoint2Pos');
  const uPoint2Col = loc('uPoint2Col');
  const uMetal = loc('uMetal');
  const uRough = loc('uRough');

  const fogCol = opts.fogCol ?? [0.008, 0.010, 0.018];
  const fogDensity = opts.fogDensity ?? 0.014;
  const keyDir = opts.keyDir ?? [0.72, 0.58, 0.42];
  const sunCol = opts.sunCol ?? [3.2, 3.02, 2.75];
  const fillDir = opts.fillDir ?? [-0.55, -0.45, -0.42];
  const fillCol = opts.fillCol ?? [0.24, 0.42, 0.72];
  const point1Pos = new Float32Array(opts.point1Pos ?? [0, 0, 0]);
  const point1Col = new Float32Array(opts.point1Col ?? [0, 0, 0]);
  const point2Pos = new Float32Array(opts.point2Pos ?? [0, 0, 0]);
  const point2Col = new Float32Array(opts.point2Col ?? [0, 0, 0]);

  // Upload immutable material/environment uniforms ONCE at creation
  gl.useProgram(prog);
  gl.uniform3fv(uFogCol, fogCol);
  gl.uniform1f(uFogDensity, fogDensity);
  gl.uniform3fv(uKeyDir, keyDir);
  gl.uniform3fv(uSunCol, sunCol);
  if (uFillDir) gl.uniform3fv(uFillDir, fillDir);
  gl.uniform3fv(uFillCol, fillCol);
  gl.uniform1f(uMetal, metalness);
  gl.uniform1f(uRough, roughness);
  let pointDirty = true;

  return {
    data: instanceData,
    bytesPerInstance: strideBytes,
    floatsPerInstance: floatsPerInst,
    setPointLight(pos, col) {
      point1Pos[0] = pos[0]; point1Pos[1] = pos[1]; point1Pos[2] = pos[2];
      point1Col[0] = col[0]; point1Col[1] = col[1]; point1Col[2] = col[2];
      pointDirty = true;
    },
    setPointLight2(pos, col) {
      point2Pos[0] = pos[0]; point2Pos[1] = pos[1]; point2Pos[2] = pos[2];
      point2Col[0] = col[0]; point2Col[1] = col[1]; point2Col[2] = col[2];
      pointDirty = true;
    },
    upload(count, srcData = instanceData) {
      ringIdx = (ringIdx + 1) & 3;
      gl.bindBuffer(gl.ARRAY_BUFFER, instBufs[ringIdx]);
      const len = count * floatsPerInst;
      const view = srcData.length === len ? srcData : srcData.subarray(0, len);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, view);
    },
    draw(count, cam, t = 0) {
      if (count <= 0) return;
      gl.useProgram(prog);
      gl.bindVertexArray(vaos[ringIdx]);
      gl.uniformMatrix4fv(uViewProj, false, cam.viewProj);
      if (uTime) gl.uniform1f(uTime, t);
      gl.uniform3fv(uCamPos, cam.eye);
      if (pointDirty) {
        if (uPoint1Pos) gl.uniform3fv(uPoint1Pos, point1Pos);
        if (uPoint1Col) gl.uniform3fv(uPoint1Col, point1Col);
        if (uPoint2Pos) gl.uniform3fv(uPoint2Pos, point2Pos);
        if (uPoint2Col) gl.uniform3fv(uPoint2Col, point2Col);
        pointDirty = false;
      }
      gl.drawElementsInstanced(gl.TRIANGLES, geo.indices.length, gl.UNSIGNED_SHORT, 0, count);
    },
  };
}

// ---------------------------------------------------------------------------
// Photorealistic Earth-from-LEO Planet Shader + Outer Rayleigh Halo Shell
// ---------------------------------------------------------------------------
export function createPlanetMesh(gl) {
  const geo = geoSphere(1.0, 48, 72);
  const surfProg = compileProgram(gl, `#version 300 es
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec3 aNormal;
    uniform mat4 uViewProj;
    uniform vec3 uCenter;
    uniform float uRadius;
    out vec3 vPosW;
    out vec3 vNormalW;
    out vec3 vObjPos;
    void main() {
      vec3 wp = uCenter + aPos * uRadius;
      vPosW = wp;
      vNormalW = normalize(aNormal);
      vObjPos = aPos;
      gl_Position = uViewProj * vec4(wp, 1.0);
    }
  `, `#version 300 es
    precision highp float;
    in vec3 vPosW;
    in vec3 vNormalW;
    in vec3 vObjPos;
    uniform vec3 uCamPos;
    uniform vec3 uSunDir;
    uniform float uTime;
    out vec4 fragColor;

    float h31(vec3 p) {
      p = fract(p * 0.1031);
      p += dot(p, p.yzx + 33.33);
      return fract((p.x + p.y) * p.z);
    }
    float noise3(vec3 p) {
      vec3 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x),
            mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
        mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x),
            mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y),
        f.z
      );
    }
    float fbm(vec3 p) {
      float s = 0.0, a = 0.5;
      for (int i = 0; i < 5; i++) {
        s += a * noise3(p);
        p = p * 2.07 + vec3(1.7, 9.2, 4.3);
        a *= 0.5;
      }
      return s;
    }

    vec3 rotY(vec3 p, float a) {
      float c = cos(a), s = sin(a);
      return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
    }

    void main() {
      vec3 N = normalize(vNormalW);
      vec3 V = normalize(uCamPos - vPosW);
      vec3 L = normalize(uSunDir);
      vec3 p = rotY(normalize(vObjPos), uTime * 0.008);

      float ndl = dot(N, L);
      float day = smoothstep(-0.14, 0.24, ndl);
      float ndv = max(dot(N, V), 0.0);

      // Continents, shelves, oceans, mountains & polar ice
      float elev = fbm(p * 3.1 + vec3(1.4, 0.3, -0.8));
      float detail = fbm(p * 11.0 - vec3(2.1, 1.3, 0.7));
      float land = smoothstep(0.495, 0.525, elev + (detail - 0.5) * 0.08);
      float shelf = smoothstep(0.44, 0.505, elev);
      float lat = abs(p.y);
      float polar = smoothstep(0.76, 0.90, lat + (detail - 0.5) * 0.14);

      vec3 deepOcean = vec3(0.006, 0.025, 0.088);
      vec3 shelfOcean = vec3(0.012, 0.115, 0.215);
      vec3 oceanCol = mix(deepOcean, shelfOcean, shelf * (1.0 - land));

      vec3 forestCol = vec3(0.028, 0.082, 0.024);
      vec3 aridCol = vec3(0.19, 0.14, 0.075);
      vec3 mtnCol = vec3(0.15, 0.14, 0.13);
      float aridMask = smoothstep(0.18, 0.52, abs(p.y - 0.2)) * smoothstep(0.35, 0.72, detail);
      vec3 landCol = mix(forestCol, aridCol, aridMask * 0.75);
      landCol = mix(landCol, mtnCol, smoothstep(0.62, 0.78, elev));

      vec3 surfCol = mix(oceanCol, landCol, land);
      surfCol = mix(surfCol, vec3(0.76, 0.84, 0.92), polar * 0.88);

      // Drifting 3D FBM Cloud Deck + shadow projection
      vec3 pc = rotY(normalize(vObjPos), uTime * 0.016 + 0.6);
      float swirl = fbm(pc * 2.2);
      float clouds = smoothstep(0.50, 0.74, fbm(pc * 4.4 + vec3(swirl * 0.75)));
      float cShadow = smoothstep(0.50, 0.74, fbm((pc + L * 0.018) * 4.4 + vec3(swirl * 0.75)));

      // Sunlit ocean GGX glint
      vec3 H = normalize(L + V);
      float specOcean = pow(max(dot(N, H), 0.0), 110.0) * (1.0 - land) * (1.0 - clouds * 0.85) * 1.65;

      // Twilight scattering band along terminator
      float terminator = exp(-pow(ndl * 5.2, 2.0));
      vec3 lit = surfCol * (1.0 - cShadow * 0.52) * max(ndl, 0.0) * 2.35;
      lit += vec3(1.1, 0.38, 0.10) * terminator * 0.16 * (1.0 - land * 0.25);
      lit += vec3(1.0, 0.94, 0.84) * specOcean * day;

      // Cloud scattering
      vec3 cloudCol = vec3(0.95, 0.97, 1.0) * max(ndl * 0.92 + 0.08, 0.0) * day * 1.85;
      cloudCol += vec3(1.0, 0.42, 0.14) * terminator * 0.26;
      vec3 col = mix(lit, cloudCol, clouds * 0.86);

      // Night-side golden city lights clustered near coasts & temperate latitudes
      float nightMask = smoothstep(0.06, -0.22, ndl);
      float cityNoise = noise3(p * 42.0) * noise3(p * 95.0 + 3.1);
      float coast = smoothstep(0.15, 0.65, land) * (1.0 - polar) * (1.0 - smoothstep(0.75, 0.95, lat));
      float city = smoothstep(0.42, 0.68, cityNoise) * coast * (1.0 - clouds * 0.75);
      col += vec3(1.6, 0.95, 0.36) * city * nightMask * 1.8;

      // Rayleigh atmospheric Fresnel limb glow
      float fres = pow(clamp(1.0 - ndv, 0.0, 1.0), 3.1);
      float atmoLight = smoothstep(-0.32, 0.55, ndl);
      vec3 atmoCol = mix(vec3(0.08, 0.36, 1.0), vec3(0.32, 0.78, 1.0), fres);
      col += atmoCol * fres * (0.18 + 1.85 * atmoLight);

      fragColor = vec4(clamp(col, vec3(0.0), vec3(10.0)), 1.0);
    }
  `);

  const atmoProg = compileProgram(gl, `#version 300 es
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec3 aNormal;
    uniform mat4 uViewProj;
    uniform vec3 uCenter;
    uniform float uRadius;
    out vec3 vPosW;
    out vec3 vNormalW;
    void main() {
      vec3 wp = uCenter + aPos * (uRadius * 1.045);
      vPosW = wp;
      vNormalW = normalize(aNormal);
      gl_Position = uViewProj * vec4(wp, 1.0);
    }
  `, `#version 300 es
    precision highp float;
    in vec3 vPosW;
    in vec3 vNormalW;
    uniform vec3 uCamPos;
    uniform vec3 uSunDir;
    out vec4 fragColor;
    void main() {
      vec3 N = normalize(vNormalW);
      vec3 V = normalize(uCamPos - vPosW);
      vec3 L = normalize(uSunDir);
      // Back-face shell: dot(N, V) is negative; peak glow softly wraps past horizon
      float rim = pow(clamp(0.62 - max(-dot(N, V), 0.0), 0.0, 1.0), 4.2);
      float sunSide = smoothstep(-0.35, 0.55, dot(N, L));
      vec3 col = mix(vec3(0.08, 0.38, 1.0), vec3(0.45, 0.85, 1.0), rim) * rim * (0.25 + 2.4 * sunSide);
      fragColor = vec4(clamp(col, vec3(0.0), vec3(6.0)), rim * 0.92);
    }
  `);

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const pBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, pBuf);
  gl.bufferData(gl.ARRAY_BUFFER, geo.positions, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  const nBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, nBuf);
  gl.bufferData(gl.ARRAY_BUFFER, geo.normals, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
  const iBuf = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, iBuf);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.indices, gl.STATIC_DRAW);
  gl.bindVertexArray(null);

  const sVP = gl.getUniformLocation(surfProg, 'uViewProj');
  const sC = gl.getUniformLocation(surfProg, 'uCenter');
  const sR = gl.getUniformLocation(surfProg, 'uRadius');
  const sCam = gl.getUniformLocation(surfProg, 'uCamPos');
  const sSun = gl.getUniformLocation(surfProg, 'uSunDir');
  const sT = gl.getUniformLocation(surfProg, 'uTime');

  const aVP = gl.getUniformLocation(atmoProg, 'uViewProj');
  const aC = gl.getUniformLocation(atmoProg, 'uCenter');
  const aR = gl.getUniformLocation(atmoProg, 'uRadius');
  const aCam = gl.getUniformLocation(atmoProg, 'uCamPos');
  const aSun = gl.getUniformLocation(atmoProg, 'uSunDir');

  return {
    draw(cam, t, center, radius, sunDir) {
      gl.bindVertexArray(vao);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.useProgram(surfProg);
      gl.uniformMatrix4fv(sVP, false, cam.viewProj);
      gl.uniform3fv(sC, center);
      gl.uniform1f(sR, radius);
      gl.uniform3fv(sCam, cam.eye);
      gl.uniform3fv(sSun, sunDir);
      gl.uniform1f(sT, t);
      gl.drawElements(gl.TRIANGLES, geo.indices.length, gl.UNSIGNED_SHORT, 0);

      // Outer Rayleigh atmospheric scattering shell
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);
      gl.cullFace(gl.FRONT);
      gl.useProgram(atmoProg);
      gl.uniformMatrix4fv(aVP, false, cam.viewProj);
      gl.uniform3fv(aC, center);
      gl.uniform1f(aR, radius);
      gl.uniform3fv(aCam, cam.eye);
      gl.uniform3fv(aSun, sunDir);
      gl.drawElements(gl.TRIANGLES, geo.indices.length, gl.UNSIGNED_SHORT, 0);
      gl.cullFace(gl.BACK);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    },
  };
}

// ---------------------------------------------------------------------------
// Reflective Dark-Anodized Precision Robotics Studio Floor
// ---------------------------------------------------------------------------
export function createStudioFloor(gl, opts = {}) {
  const y = opts.y ?? -4.2;
  const extent = opts.extent ?? 48;
  const verts = new Float32Array([
    -extent, y, -extent,
     extent, y, -extent,
     extent, y,  extent,
    -extent, y, -extent,
     extent, y,  extent,
    -extent, y,  extent,
  ]);
  const prog = compileProgram(gl, `#version 300 es
    layout(location = 0) in vec3 aPos;
    uniform mat4 uViewProj;
    out vec3 vPosW;
    void main() {
      vPosW = aPos;
      gl_Position = uViewProj * vec4(aPos, 1.0);
    }
  `, `#version 300 es
    precision highp float;
    in vec3 vPosW;
    uniform vec3 uCamPos;
    uniform vec3 uP1Pos;
    uniform vec3 uP1Col;
    uniform vec3 uP2Pos;
    uniform vec3 uP2Col;
    out vec4 fragColor;

    float h21(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    float noise2(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x),
        mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x),
        f.y
      );
    }
    float distGGX(float ndh, float r) {
      float a = r * r;
      float a2 = a * a;
      float d = ndh * ndh * (a2 - 1.0) + 1.0;
      return a2 / max(3.14159265 * d * d, 1e-5);
    }
    vec3 evalPoint(vec3 N, vec3 V, vec3 pPos, vec3 pCol, float rough, vec3 F0) {
      vec3 toL = pPos - vPosW;
      float d2 = max(dot(toL, toL), 0.5);
      vec3 L = toL * inversesqrt(d2);
      float ndl = max(dot(N, L), 0.0);
      vec3 H = normalize(L + V);
      float ndh = max(dot(N, H), 0.0);
      float D = distGGX(ndh, rough);
      float ndv = max(dot(N, V), 1e-4);
      vec3 F = F0 + (1.0 - F0) * pow(1.0 - max(dot(H, V), 0.0), 5.0);
      vec3 spec = D * F * 0.35;
      return (vec3(0.025) + spec) * (pCol / (d2 * 0.55 + 1.0)) * ndl;
    }

    void main() {
      vec3 N = vec3(0.0, 1.0, 0.0);
      vec3 V = normalize(uCamPos - vPosW);
      vec2 xz = vPosW.xz;
      float r = length(xz);
      float fade = exp(-r * r * 0.0042);

      // Subtle dark brushed slate micro-roughness
      float n = noise2(xz * 1.4) * 0.65 + noise2(xz * 5.6) * 0.35;
      float rough = clamp(0.18 + n * 0.24, 0.14, 0.48);

      // Precision engineering floor grid (1m + 4m major ticks)
      vec2 g1 = abs(fract(xz) - 0.5);
      vec2 g4 = abs(fract(xz * 0.25) - 0.5);
      float line1 = smoothstep(0.472, 0.496, max(g1.x, g1.y));
      float line4 = smoothstep(0.485, 0.498, max(g4.x, g4.y));
      float rings = smoothstep(0.035, 0.0, abs(fract(r * 0.25) - 0.5)) * smoothstep(2.0, 3.0, r);

      // Soft contact ambient occlusion under central pedestal
      float ao = 1.0 - exp(-r * r * 0.22) * 0.72;

      vec3 F0 = vec3(0.06);
      vec3 col = vec3(0.010, 0.014, 0.020) * ao;
      col += evalPoint(N, V, uP1Pos, uP1Col, rough, F0) * ao;
      col += evalPoint(N, V, uP2Pos, uP2Col, rough, F0);

      // Overhead softbox reflection strip on wet-anodized floor
      vec3 R = reflect(-V, N);
      float strip = smoothstep(0.35, 0.85, R.y) * smoothstep(0.55, 0.1, abs(R.x - 0.2));
      col += vec3(0.12, 0.18, 0.26) * strip * (1.0 - rough) * 0.65 * ao;

      // Subtle glowing CAD grid lines
      col += vec3(0.04, 0.18, 0.24) * (line1 * 0.18 + line4 * 0.38 + rings * 0.28) * fade;
      float alpha = smoothstep(0.02, 0.35, fade);
      fragColor = vec4(clamp(col, vec3(0.0), vec3(8.0)), alpha);
    }
  `);

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const uVP = gl.getUniformLocation(prog, 'uViewProj');
  const uCam = gl.getUniformLocation(prog, 'uCamPos');
  const uP1Pos = gl.getUniformLocation(prog, 'uP1Pos');
  const uP1Col = gl.getUniformLocation(prog, 'uP1Col');
  const uP2Pos = gl.getUniformLocation(prog, 'uP2Pos');
  const uP2Col = gl.getUniformLocation(prog, 'uP2Col');

  return {
    draw(cam, p1Pos, p1Col, p2Pos, p2Col) {
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.uniformMatrix4fv(uVP, false, cam.viewProj);
      gl.uniform3fv(uCam, cam.eye);
      gl.uniform3fv(uP1Pos, p1Pos);
      gl.uniform3fv(uP1Col, p1Col);
      gl.uniform3fv(uP2Pos, p2Pos);
      gl.uniform3fv(uP2Col, p2Col);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.disable(gl.BLEND);
      gl.enable(gl.CULL_FACE);
    },
  };
}

// ---------------------------------------------------------------------------
// Dynamic alpha-blended 3D line batch (wireframe AABBs, lasers, orbital rings)
// ---------------------------------------------------------------------------
export function createLineBatch(gl, maxVerts) {
  const data = new Float32Array(maxVerts * 7); // x, y, z, r, g, b, a
  let cursor = 0;

  const prog = compileProgram(gl, `#version 300 es
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec4 aCol;
    uniform mat4 uViewProj;
    out vec4 vCol;
    void main() {
      vCol = aCol;
      gl_Position = uViewProj * vec4(aPos, 1.0);
    }
  `, `#version 300 es
    precision highp float;
    in vec4 vCol;
    out vec4 fragColor;
    void main() {
      fragColor = vCol;
    }
  `);

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
  gl.bindVertexArray(null);
  const uViewProj = gl.getUniformLocation(prog, 'uViewProj');

  function clear() { cursor = 0; }
  function seg(x0, y0, z0, x1, y1, z1, r, g, b, a = 1) {
    if (cursor + 2 > maxVerts) return;
    let o = cursor * 7;
    data[o] = x0; data[o + 1] = y0; data[o + 2] = z0; data[o + 3] = r; data[o + 4] = g; data[o + 5] = b; data[o + 6] = a;
    o += 7;
    data[o] = x1; data[o + 1] = y1; data[o + 2] = z1; data[o + 3] = r; data[o + 4] = g; data[o + 5] = b; data[o + 6] = a;
    cursor += 2;
  }
  function box(minX, minY, minZ, maxX, maxY, maxZ, r, g, b, a = 1) {
    seg(minX, minY, minZ, maxX, minY, minZ, r, g, b, a);
    seg(maxX, minY, minZ, maxX, minY, maxZ, r, g, b, a);
    seg(maxX, minY, maxZ, minX, minY, maxZ, r, g, b, a);
    seg(minX, minY, maxZ, minX, minY, minZ, r, g, b, a);
    seg(minX, maxY, minZ, maxX, maxY, minZ, r, g, b, a);
    seg(maxX, maxY, minZ, maxX, maxY, maxZ, r, g, b, a);
    seg(maxX, maxY, maxZ, minX, maxY, maxZ, r, g, b, a);
    seg(minX, maxY, maxZ, minX, maxY, minZ, r, g, b, a);
    seg(minX, minY, minZ, minX, maxY, minZ, r, g, b, a);
    seg(maxX, minY, minZ, maxX, maxY, minZ, r, g, b, a);
    seg(maxX, minY, maxZ, maxX, maxY, maxZ, r, g, b, a);
    seg(minX, minY, maxZ, minX, maxY, maxZ, r, g, b, a);
  }
  function draw(cam, additive = false) {
    if (cursor === 0) return;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.useProgram(prog);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, cursor * 7));
    gl.uniformMatrix4fv(uViewProj, false, cam.viewProj);
    gl.drawArrays(gl.LINES, 0, cursor);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  return { clear, seg, box, draw, get count() { return cursor; } };
}

// ---------------------------------------------------------------------------
// Procedural CAD Geometry Builders (shared verbatim w/ Three.js in A/B Bench)
// ---------------------------------------------------------------------------
function finalizeFlatTriangles(verts) {
  const triCount = verts.length / 9;
  const positions = new Float32Array(verts);
  const normals = new Float32Array(verts.length);
  const indices = new Uint16Array(triCount * 3);
  for (let i = 0; i < triCount; i++) {
    const o = i * 9;
    const ax = verts[o + 3] - verts[o], ay = verts[o + 4] - verts[o + 1], az = verts[o + 5] - verts[o + 2];
    const bx = verts[o + 6] - verts[o], by = verts[o + 7] - verts[o + 1], bz = verts[o + 8] - verts[o + 2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    for (let k = 0; k < 3; k++) {
      normals[o + k * 3] = nx;
      normals[o + k * 3 + 1] = ny;
      normals[o + k * 3 + 2] = nz;
      indices[i * 3 + k] = i * 3 + k;
    }
  }
  return { positions, normals, indices };
}

function pushTri(out, a, b, c) {
  out.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
}

function mergeGeos(list) {
  let pLen = 0, iLen = 0;
  for (const g of list) { pLen += g.positions.length; iLen += g.indices.length; }
  const positions = new Float32Array(pLen);
  const normals = new Float32Array(pLen);
  const indices = new Uint16Array(iLen);
  let pOff = 0, iOff = 0, vOff = 0;
  for (const g of list) {
    positions.set(g.positions, pOff);
    normals.set(g.normals, pOff);
    for (let k = 0; k < g.indices.length; k++) indices[iOff + k] = g.indices[k] + vOff;
    pOff += g.positions.length;
    iOff += g.indices.length;
    vOff += g.positions.length / 3;
  }
  return { positions, normals, indices };
}

// Legacy sleek aerospace delta-dart pointing +Z
export function geoAeroDart() {
  const v = [];
  const nose = [0, 0.0, 0.65];
  const top = [0, 0.14, -0.05];
  const bot = [0, -0.09, -0.10];
  const wingL = [-0.42, -0.02, -0.34];
  const wingR = [0.42, -0.02, -0.34];
  const tailL = [-0.14, 0.03, -0.44];
  const tailR = [0.14, 0.03, -0.44];
  const tailFin = [0, 0.20, -0.42];
  pushTri(v, nose, wingR, top);
  pushTri(v, nose, top, wingL);
  pushTri(v, top, wingR, tailR);
  pushTri(v, top, tailL, wingL);
  pushTri(v, top, tailR, tailL);
  pushTri(v, nose, bot, wingR);
  pushTri(v, nose, wingL, bot);
  pushTri(v, bot, tailR, wingR);
  pushTri(v, bot, wingL, tailL);
  pushTri(v, bot, tailL, tailR);
  pushTri(v, top, tailR, tailFin);
  pushTri(v, top, tailFin, tailL);
  pushTri(v, tailFin, tailR, tailL);
  return finalizeFlatTriangles(v);
}

// Beveled hypersonic Mach-wave craft pointing +Z (twin canted stabilizers, crisp cockpit spine)
export function geoAeroDartPro() {
  const v = [];
  const nose = [0, 0.0, 0.78];
  const spineF = [0, 0.13, 0.18];
  const spineR = [0, 0.16, -0.18];
  const belly = [0, -0.09, 0.02];
  const chineL = [-0.16, 0.03, 0.12];
  const chineR = [0.16, 0.03, 0.12];
  const wingL = [-0.48, -0.02, -0.30];
  const wingR = [0.48, -0.02, -0.30];
  const wingTipL = [-0.44, -0.03, -0.42];
  const wingTipR = [0.44, -0.03, -0.42];
  const tailL = [-0.15, 0.05, -0.46];
  const tailR = [0.15, 0.05, -0.46];
  const tailB = [0, -0.05, -0.44];
  const finL = [-0.24, 0.24, -0.44];
  const finR = [0.24, 0.24, -0.44];

  // Upper cockpit & fuselage
  pushTri(v, nose, chineR, spineF);
  pushTri(v, nose, spineF, chineL);
  pushTri(v, spineF, chineR, spineR);
  pushTri(v, spineF, spineR, chineL);
  pushTri(v, spineR, tailR, tailL);
  // Swept delta wings (top)
  pushTri(v, chineR, wingR, spineR);
  pushTri(v, chineL, spineR, wingL);
  pushTri(v, spineR, wingR, wingTipR);
  pushTri(v, spineR, wingTipR, tailR);
  pushTri(v, spineR, wingTipL, wingL);
  pushTri(v, spineR, tailL, wingTipL);
  // Bottom hull
  pushTri(v, nose, belly, chineR);
  pushTri(v, nose, chineL, belly);
  pushTri(v, chineR, belly, wingR);
  pushTri(v, chineL, wingL, belly);
  pushTri(v, belly, wingTipR, wingR);
  pushTri(v, belly, wingL, wingTipL);
  pushTri(v, belly, tailB, wingTipR);
  pushTri(v, belly, wingTipL, tailB);
  // Aft transom bulkhead
  pushTri(v, tailR, tailB, tailL);
  pushTri(v, tailR, wingTipR, tailB);
  pushTri(v, tailB, wingTipL, tailL);
  // Twin canted stabilizers
  pushTri(v, chineR, finR, tailR);
  pushTri(v, chineR, tailR, finR);
  pushTri(v, chineL, tailL, finL);
  pushTri(v, chineL, finL, tailL);
  return finalizeFlatTriangles(v);
}

// Sharp rectangular block (12 tris)
export function geoBox(sx = 1, sy = 1, sz = 1) {
  const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
  const p = [
    [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz],
    [-hx, -hy, -hz], [hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz],
  ];
  const v = [];
  const quad = (a, b, c, d) => { pushTri(v, p[a], p[b], p[c]); pushTri(v, p[a], p[c], p[d]); };
  quad(0, 1, 2, 3);
  quad(5, 4, 7, 6);
  quad(1, 5, 6, 2);
  quad(4, 0, 3, 7);
  quad(3, 2, 6, 7);
  quad(4, 5, 1, 0);
  return finalizeFlatTriangles(v);
}

// Chamfered machined aerospace block (beveled 12 edges catch crisp specular glints!)
export function geoChamferBox(sx = 1, sy = 1, sz = 1, bevel = 0.06) {
  const b = Math.min(bevel, sx * 0.3, sy * 0.3, sz * 0.3);
  const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
  const ix = hx - b, iy = hy - b, iz = hz - b;
  const v = [];
  const q = (a, b0, c, d) => { pushTri(v, a, b0, c); pushTri(v, a, c, d); };
  // 6 inner flat faces (outward CCW)
  q([-ix,-iy,hz],[ix,-iy,hz],[ix,iy,hz],[-ix,iy,hz]);       // +Z
  q([ix,-iy,-hz],[-ix,-iy,-hz],[-ix,iy,-hz],[ix,iy,-hz]);   // -Z
  q([hx,-iy,iz],[hx,-iy,-iz],[hx,iy,-iz],[hx,iy,iz]);       // +X
  q([-hx,-iy,-iz],[-hx,-iy,iz],[-hx,iy,iz],[-hx,iy,-iz]);   // -X
  q([-ix,hy,iz],[ix,hy,iz],[ix,hy,-iz],[-ix,hy,-iz]);       // +Y
  q([-ix,-hy,-iz],[ix,-hy,-iz],[ix,-hy,iz],[-ix,-hy,iz]);   // -Y
  // 12 beveled edges (outward CCW)
  q([-ix,iy,hz],[ix,iy,hz],[ix,hy,iz],[-ix,hy,iz]);         // +Y/+Z
  q([ix,iy,-hz],[-ix,iy,-hz],[-ix,hy,-iz],[ix,hy,-iz]);     // +Y/-Z
  q([-ix,-hy,iz],[ix,-hy,iz],[ix,-iy,hz],[-ix,-iy,hz]);     // -Y/+Z
  q([ix,-hy,-iz],[-ix,-hy,-iz],[-ix,-iy,-hz],[ix,-iy,-hz]); // -Y/-Z
  q([ix,hy,iz],[ix,hy,-iz],[hx,iy,-iz],[hx,iy,iz]);         // +X/+Y
  q([-ix,hy,-iz],[-ix,hy,iz],[-hx,iy,iz],[-hx,iy,-iz]);     // -X/+Y
  q([hx,-iy,iz],[hx,-iy,-iz],[ix,-hy,-iz],[ix,-hy,iz]);     // +X/-Y
  q([-hx,-iy,-iz],[-hx,-iy,iz],[-ix,-hy,iz],[-ix,-hy,-iz]); // -X/-Y
  q([ix,-iy,hz],[hx,-iy,iz],[hx,iy,iz],[ix,iy,hz]);         // +X/+Z
  q([-hx,-iy,iz],[-ix,-iy,hz],[-ix,iy,hz],[-hx,iy,iz]);     // -X/+Z
  q([hx,-iy,-iz],[ix,-iy,-hz],[ix,iy,-hz],[hx,iy,-iz]);     // +X/-Z
  q([-ix,-iy,-hz],[-hx,-iy,-iz],[-hx,iy,-iz],[-ix,iy,-iz]); // -X/-Z
  // 8 corner bevel triangles (outward CCW)
  pushTri(v, [ix,iy,hz],[hx,iy,iz],[ix,hy,iz]);
  pushTri(v, [-ix,iy,hz],[-ix,hy,iz],[-hx,iy,iz]);
  pushTri(v, [ix,iy,-hz],[ix,hy,-iz],[hx,iy,-iz]);
  pushTri(v, [-ix,iy,-hz],[-hx,iy,-iz],[-ix,hy,-iz]);
  pushTri(v, [ix,-iy,hz],[ix,-hy,iz],[hx,-iy,iz]);
  pushTri(v, [-ix,-iy,hz],[-hx,-iy,iz],[-ix,-hy,iz]);
  pushTri(v, [ix,-iy,-hz],[hx,-iy,-iz],[ix,-hy,-iz]);
  pushTri(v, [-ix,-iy,-hz],[-ix,-hy,-iz],[-hx,-iy,-iz]);
  return finalizeFlatTriangles(v);
}

// Smooth-shaded cylinder/frustum along Z axis (for pressurized modules, fuselages, conduits)
export function geoCylinder(rTop = 0.5, rBot = 0.5, len = 1.0, segs = 28, caps = true, zOff = 0) {
  const pos = [], norm = [], idx = [];
  const hz = len * 0.5;
  const slope = (rBot - rTop) / Math.max(len, 1e-5);
  const nLen = Math.hypot(1, slope);

  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    const nx = c / nLen, ny = s / nLen, nz = slope / nLen;
    pos.push(c * rBot, s * rBot, -hz + zOff);
    norm.push(nx, ny, nz);
    pos.push(c * rTop, s * rTop, hz + zOff);
    norm.push(nx, ny, nz);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    idx.push(a, c, b, b, c, d);
  }
  if (caps) {
    if (rTop > 1e-4) {
      const ci = pos.length / 3;
      pos.push(0, 0, hz + zOff); norm.push(0, 0, 1);
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pos.push(Math.cos(a) * rTop, Math.sin(a) * rTop, hz + zOff);
        norm.push(0, 0, 1);
      }
      for (let i = 0; i < segs; i++) idx.push(ci, ci + 1 + i, ci + 2 + i);
    }
    if (rBot > 1e-4) {
      const ci = pos.length / 3;
      pos.push(0, 0, -hz + zOff); norm.push(0, 0, -1);
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pos.push(Math.cos(a) * rBot, Math.sin(a) * rBot, -hz + zOff);
        norm.push(0, 0, -1);
      }
      for (let i = 0; i < segs; i++) idx.push(ci, ci + 2 + i, ci + 1 + i);
    }
  }
  return { positions: new Float32Array(pos), normals: new Float32Array(norm), indices: new Uint16Array(idx) };
}

// Smooth high-poly machined torus ring around Z axis
export function geoTorusRing(rMajor = 0.9, rMinor = 0.11, segsMaj = 44, segsMin = 16) {
  const pos = [], norm = [], idx = [];
  for (let i = 0; i <= segsMaj; i++) {
    const u = (i / segsMaj) * Math.PI * 2;
    const cu = Math.cos(u), su = Math.sin(u);
    for (let j = 0; j <= segsMin; j++) {
      const v = (j / segsMin) * Math.PI * 2;
      const cv = Math.cos(v), sv = Math.sin(v);
      const r = rMajor + rMinor * cv;
      pos.push(r * cu, r * su, rMinor * sv);
      norm.push(cv * cu, cv * su, sv);
    }
  }
  const stride = segsMin + 1;
  for (let i = 0; i < segsMaj; i++) {
    for (let j = 0; j < segsMin; j++) {
      const a = i * stride + j;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      idx.push(a, b, d, b, c, d);
    }
  }
  return { positions: new Float32Array(pos), normals: new Float32Array(norm), indices: new Uint16Array(idx) };
}

// Precision flanged carbon-fiber robotic limb segment along Z axis
export function geoCapsuleLink(r = 0.11, len = 0.40, segs = 20) {
  const core = geoCylinder(r * 0.88, r * 0.88, len * 0.72, segs, false, 0);
  const f1 = geoCylinder(r * 1.12, r * 1.04, len * 0.14, segs, true, len * 0.36);
  const f2 = geoCylinder(r * 1.04, r * 1.12, len * 0.14, segs, true, -len * 0.36);
  return mergeGeos([core, f1, f2]);
}

// Parabolic De Laval rocket thruster bell pointing -Z
export function geoThrusterNozzle(rTop = 0.14, rBot = 0.28, len = 0.38, segs = 24) {
  const pos = [], norm = [], idx = [];
  const rings = 6;
  for (let r = 0; r <= rings; r++) {
    const f = r / rings;
    const z = (0.5 - f) * len;
    const rad = rTop + (rBot - rTop) * Math.pow(f, 0.72);
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      pos.push(c * rad, s * rad, z);
      norm.push(c, s, 0.25);
    }
  }
  const st = segs + 1;
  for (let r = 0; r < rings; r++) {
    for (let i = 0; i < segs; i++) {
      const a = r * st + i, b = a + 1, c = a + st, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  return { positions: new Float32Array(pos), normals: new Float32Array(norm), indices: new Uint16Array(idx) };
}

// Parabolic Ku-band deep space dish antenna facing +Z
export function geoDishAntenna(r = 0.45, depth = 0.15, segs = 24) {
  const pos = [], norm = [], idx = [];
  const rings = 5;
  for (let k = 0; k <= rings; k++) {
    const f = k / rings;
    const rad = Math.max(0.008, r * f);
    const z = depth * f * f;
    const dz = (2 * depth * f) / Math.max(r, 1e-4);
    const nLen = Math.hypot(dz, 1);
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      pos.push(c * rad, s * rad, z);
      norm.push(-c * dz / nLen, -s * dz / nLen, 1 / nLen);
    }
  }
  const st = segs + 1;
  for (let k = 0; k < rings; k++) {
    for (let i = 0; i < segs; i++) {
      const a = k * st + i, b = a + 1, c = a + st, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  return { positions: new Float32Array(pos), normals: new Float32Array(norm), indices: new Uint16Array(idx) };
}

// Faceted octahedral core / probe (8 tris)
export function geoOctaCore(r = 1) {
  const v = [];
  const t = [0, r, 0], b = [0, -r, 0];
  const ring = [[r, 0, 0], [0, 0, -r], [-r, 0, 0], [0, 0, r]];
  for (let i = 0; i < 4; i++) {
    const a = ring[i], c = ring[(i + 1) % 4];
    pushTri(v, t, c, a);
    pushTri(v, b, a, c);
  }
  return finalizeFlatTriangles(v);
}

// Hexagonal orbital ring / docking collar (faceted hollow ring around Z axis)
export function geoHexRing(rIn = 0.72, rOut = 1.0, depth = 0.24, segs = 12) {
  const v = [];
  const hz = depth * 0.5;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const oi0 = [c0 * rOut, s0 * rOut, hz], oi1 = [c1 * rOut, s1 * rOut, hz];
    const oo0 = [c0 * rOut, s0 * rOut, -hz], oo1 = [c1 * rOut, s1 * rOut, -hz];
    const ii0 = [c0 * rIn, s0 * rIn, hz], ii1 = [c1 * rIn, s1 * rIn, hz];
    const io0 = [c0 * rIn, s0 * rIn, -hz], io1 = [c1 * rIn, s1 * rIn, -hz];
    pushTri(v, oo0, oi0, oi1); pushTri(v, oo0, oi1, oo1);
    pushTri(v, ii0, io0, io1); pushTri(v, ii0, io1, ii1);
    pushTri(v, ii0, ii1, oi1); pushTri(v, ii0, oi1, oi0);
    pushTri(v, io0, oo0, oo1); pushTri(v, io0, oo1, io1);
  }
  return finalizeFlatTriangles(v);
}

// Smooth UV sphere (normals = normalized positions) for planets, joints & reactors
export function geoSphere(r = 1, latSegs = 20, lonSegs = 32) {
  const pos = [];
  const norm = [];
  const idx = [];
  for (let y = 0; y <= latSegs; y++) {
    const v = y / latSegs;
    const phi = v * Math.PI;
    const sy = Math.cos(phi);
    const rr = Math.sin(phi);
    for (let x = 0; x <= lonSegs; x++) {
      const u = x / lonSegs;
      const th = u * Math.PI * 2;
      const sx = rr * Math.cos(th);
      const sz = rr * Math.sin(th);
      norm.push(sx, sy, sz);
      pos.push(sx * r, sy * r, sz * r);
    }
  }
  const stride = lonSegs + 1;
  for (let y = 0; y < latSegs; y++) {
    for (let x = 0; x < lonSegs; x++) {
      const a = y * stride + x;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      if (y > 0) idx.push(a, b, c);
      if (y < latSegs - 1) idx.push(b, d, c);
    }
  }
  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    indices: new Uint16Array(idx),
  };
}

// Subdivided icosahedron sphere (uniform triangle density, zero polar pinching)
export function geoIcosahedron(r = 1, subdivisions = 1) {
  const radius = Number.isFinite(r) && r > 0 ? r : 1;
  const sub = Math.max(0, Math.min(4, Math.floor(Number(subdivisions) || 0)));
  const t = (1 + Math.sqrt(5)) * 0.5;
  const verts = [
    -1,  t,  0,   1,  t,  0,  -1, -t,  0,   1, -t,  0,
     0, -1,  t,   0,  1,  t,   0, -1, -t,   0,  1, -t,
     t,  0, -1,   t,  0,  1,  -t,  0, -1,  -t,  0,  1,
  ];
  for (let i = 0; i < verts.length; i += 3) {
    const l = Math.hypot(verts[i], verts[i + 1], verts[i + 2]) || 1;
    verts[i] /= l; verts[i + 1] /= l; verts[i + 2] /= l;
  }
  let faces = [
    0, 11, 5,  0, 5, 1,   0, 1, 7,   0, 7, 10,  0, 10, 11,
    1, 5, 9,   5, 11, 4,  11, 10, 2, 10, 7, 6,  7, 1, 8,
    3, 9, 4,   3, 4, 2,   3, 2, 6,   3, 6, 8,   3, 8, 9,
    4, 9, 5,   2, 4, 11,  6, 2, 10,  8, 6, 7,   9, 8, 1,
  ];

  const midCache = new Map();
  const midpoint = (a, b) => {
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
    const hit = midCache.get(key);
    if (hit !== undefined) return hit;
    const x = 0.5 * (verts[a * 3] + verts[b * 3]);
    const y = 0.5 * (verts[a * 3 + 1] + verts[b * 3 + 1]);
    const z = 0.5 * (verts[a * 3 + 2] + verts[b * 3 + 2]);
    const l = Math.hypot(x, y, z) || 1;
    const idx = verts.length / 3;
    verts.push(x / l, y / l, z / l);
    midCache.set(key, idx);
    return idx;
  };

  for (let s = 0; s < sub; s++) {
    const next = [];
    for (let i = 0; i < faces.length; i += 3) {
      const a = faces[i], b = faces[i + 1], c = faces[i + 2];
      const ab = midpoint(a, b);
      const bc = midpoint(b, c);
      const ca = midpoint(c, a);
      next.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca);
    }
    faces = next;
  }

  // Ensure outward CCW winding on every face
  for (let i = 0; i < faces.length; i += 3) {
    const a = faces[i], b = faces[i + 1], c = faces[i + 2];
    const ax = verts[a * 3], ay = verts[a * 3 + 1], az = verts[a * 3 + 2];
    const e1x = verts[b * 3] - ax, e1y = verts[b * 3 + 1] - ay, e1z = verts[b * 3 + 2] - az;
    const e2x = verts[c * 3] - ax, e2y = verts[c * 3 + 1] - ay, e2z = verts[c * 3 + 2] - az;
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    const cx = ax + verts[b * 3] + verts[c * 3];
    const cy = ay + verts[b * 3 + 1] + verts[c * 3 + 1];
    const cz = az + verts[b * 3 + 2] + verts[c * 3 + 2];
    if (nx * cx + ny * cy + nz * cz < 0) {
      faces[i + 1] = c;
      faces[i + 2] = b;
    }
  }

  const normals = new Float32Array(verts);
  const positions = new Float32Array(verts.length);
  for (let i = 0; i < verts.length; i++) positions[i] = verts[i] * radius;
  const indices = verts.length / 3 > 65535 ? new Uint32Array(faces) : new Uint16Array(faces);
  return { positions, normals, indices };
}

// Parametric Barr superellipsoid (rounded boxes, cushions, octahedra, smooth gems)
export function geoSuperellipsoid(rx = 1, ry = 1, rz = 1, n1 = 0.7, n2 = 0.7, segs = 24) {
  const sx = Number.isFinite(rx) && rx > 0 ? rx : 1;
  const sy = Number.isFinite(ry) && ry > 0 ? ry : 1;
  const sz = Number.isFinite(rz) && rz > 0 ? rz : 1;
  const e1 = Math.max(0.05, Math.min(4.0, Number.isFinite(n1) ? n1 : 0.7));
  const e2 = Math.max(0.05, Math.min(4.0, Number.isFinite(n2) ? n2 : 0.7));
  const nSeg = Math.max(4, Math.min(128, Math.floor(Number(segs) || 24)));
  const sgnPow = (v, e) => {
    if (Math.abs(v) < 1e-12) return 0;
    return v < 0 ? -Math.pow(-v, e) : Math.pow(v, e);
  };

  const stride = nSeg + 1;
  const vCount = (nSeg + 1) * stride;
  const positions = new Float32Array(vCount * 3);
  const normals = new Float32Array(vCount * 3);
  const idx = [];

  for (let i = 0; i <= nSeg; i++) {
    const phi = -Math.PI * 0.5 + (i / nSeg) * Math.PI;
    const cPhi = sgnPow(Math.cos(phi), e1);
    const y = sy * sgnPow(Math.sin(phi), e1);
    for (let j = 0; j <= nSeg; j++) {
      const theta = -Math.PI + (j / nSeg) * Math.PI * 2;
      const x = sx * cPhi * sgnPow(Math.cos(theta), e2);
      const z = sz * cPhi * sgnPow(Math.sin(theta), e2);
      const o = (i * stride + j) * 3;
      positions[o] = x;
      positions[o + 1] = y;
      positions[o + 2] = z;
    }
  }

  for (let i = 0; i < nSeg; i++) {
    for (let j = 0; j < nSeg; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      // Theta increases from +X toward +Z (CW from +Y), so (a, c, b) and (b, c, d) are outward CCW
      if (i > 0) idx.push(a, c, b);
      if (i < nSeg - 1) idx.push(b, c, d);
    }
  }

  // Area-weighted smooth vertex normals (singularity-free for all n1, n2)
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const e1x = positions[b] - positions[a], e1y = positions[b + 1] - positions[a + 1], e1z = positions[b + 2] - positions[a + 2];
    const e2x = positions[c] - positions[a], e2y = positions[c + 1] - positions[a + 1], e2z = positions[c + 2] - positions[a + 2];
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    normals[a] += nx; normals[a + 1] += ny; normals[a + 2] += nz;
    normals[b] += nx; normals[b + 1] += ny; normals[b + 2] += nz;
    normals[c] += nx; normals[c + 1] += ny; normals[c + 2] += nz;
  }
  // Stitch seam normals at j = 0 and j = nSeg
  for (let i = 0; i <= nSeg; i++) {
    const a = (i * stride) * 3;
    const b = (i * stride + nSeg) * 3;
    const nx = normals[a] + normals[b];
    const ny = normals[a + 1] + normals[b + 1];
    const nz = normals[a + 2] + normals[b + 2];
    normals[a] = normals[b] = nx;
    normals[a + 1] = normals[b + 1] = ny;
    normals[a + 2] = normals[b + 2] = nz;
  }
  for (let i = 0; i <= nSeg; i++) {
    for (let j = 0; j <= nSeg; j++) {
      const o = (i * stride + j) * 3;
      if (i === 0) { normals[o] = 0; normals[o + 1] = -1; normals[o + 2] = 0; continue; }
      if (i === nSeg) { normals[o] = 0; normals[o + 1] = 1; normals[o + 2] = 0; continue; }
      const len = Math.hypot(normals[o], normals[o + 1], normals[o + 2]);
      if (len > 1e-8 && Number.isFinite(len)) {
        normals[o] /= len; normals[o + 1] /= len; normals[o + 2] /= len;
      } else {
        const px = positions[o], py = positions[o + 1], pz = positions[o + 2];
        const pl = Math.hypot(px, py, pz) || 1;
        normals[o] = px / pl; normals[o + 1] = py / pl; normals[o + 2] = pz / pl;
      }
    }
  }

  const indices = vCount > 65535 ? new Uint32Array(idx) : new Uint16Array(idx);
  return { positions, normals, indices };
}

// ---------------------------------------------------------------------------
// Native PBR Texture Upload, Textured Mesh / Cloth, GPU DQS Rig, Particles & Hitbox Debugger
// ---------------------------------------------------------------------------

export function uploadTextureRGBA(gl, width, height, data, opts = {}) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, opts.srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  const wrap = opts.clamp ? gl.CLAMP_TO_EDGE : gl.REPEAT;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  if (opts.mipmaps !== false) {
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  } else {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  }
  const { aniso, maxAniso } = getGLCache(gl);
  if (aniso) {
    gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
  }
  gl.bindTexture(gl.TEXTURE_2D, null);
  return tex;
}

const BLACK_1X1 = new Uint8Array([0, 0, 0, 255]);
export function createPBRTextureBundle(gl, texSet, opts = {}) {
  const emissive = texSet.emissive
    ? uploadTextureRGBA(gl, texSet.width, texSet.height, texSet.emissive, { srgb: true, clamp: opts.clamp })
    : uploadTextureRGBA(gl, 1, 1, BLACK_1X1, { srgb: true, clamp: true });
  return {
    albedo: uploadTextureRGBA(gl, texSet.width, texSet.height, texSet.albedo, { srgb: true, clamp: opts.clamp }),
    normal: uploadTextureRGBA(gl, texSet.width, texSet.height, texSet.normal, { srgb: false, clamp: opts.clamp }),
    orm: uploadTextureRGBA(gl, texSet.width, texSet.height, texSet.orm, { srgb: false, clamp: opts.clamp }),
    emissive,
    dispose() {
      gl.deleteTexture(this.albedo);
      gl.deleteTexture(this.normal);
      gl.deleteTexture(this.orm);
      gl.deleteTexture(this.emissive);
    },
  };
}

// Shared Cook-Torrance GGX PBR fragment shader (tangent-space normal map + ORM + sheen + emissive rim)
const PBR_TEX_FS = `#version 300 es
  precision highp float;
  in vec3 vWorldPos;
  in vec3 vNormal;
  in vec4 vTangent;
  in vec2 vUv;
  in float vFrontness;

  uniform sampler2D uAlbedoMap;
  uniform sampler2D uNormalMap;
  uniform sampler2D uOrmMap;
  uniform sampler2D uEmissiveMap;
  uniform float uEmissiveScale;
  uniform vec3 uAmbientSky;
  uniform vec3 uAmbientGround;
  uniform float uAmbientStrength;
  uniform vec3 uCamPos;
  uniform vec3 uTint;
  uniform vec3 uKeyPos;
  uniform vec3 uKeyCol;
  uniform vec3 uFillPos;
  uniform vec3 uFillCol;
  uniform vec3 uRimCol;
  uniform float uUvScale;
  uniform float uNormalScale;
  uniform float uSheen;
  uniform float uDoubleSided;
  uniform vec3 uEmissive;
  uniform float uSss;
  uniform vec3 uSssCol;
  uniform float uSssDistort;
  uniform float uWrapDiffuse;
  uniform float uAlbedoPreserve;
  uniform int uCapCount;
  uniform vec4 uCapA[16];
  uniform vec4 uCapB[16];
  uniform vec3 uCapLightDir;
  uniform float uCapShadeStrength;

  out vec4 fragColor;

  const float PI = 3.14159265359;
  float distGGX(float NdotH, float r) {
    float a = r * r; float a2 = a * a;
    float d = NdotH * NdotH * (a2 - 1.0) + 1.0;
    return a2 / max(PI * d * d, 1e-5);
  }
  float geomSchlick(float NdotV, float r) {
    float k = ((r + 1.0) * (r + 1.0)) / 8.0;
    return NdotV / max(NdotV * (1.0 - k) + k, 1e-5);
  }
  vec3 fresnel(float cosT, vec3 F0) {
    return F0 + (1.0 - F0) * pow(clamp(1.0 - cosT, 0.0, 1.0), 5.0);
  }
  vec3 fresnelRough(float cosT, vec3 F0, float rough) {
    return F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(clamp(1.0 - cosT, 0.0, 1.0), 5.0);
  }
  vec3 evalLight(vec3 Lpos, vec3 Lcol, vec3 N, vec3 V, vec3 albedo, float rough, float metal, vec3 F0) {
    vec3 L = Lpos - vWorldPos;
    float d2 = max(dot(L, L), 1.0);
    L *= inversesqrt(d2);
    vec3 H = normalize(V + L);
    float rawNdl = dot(N, L);
    float NdotL = max(rawNdl, 0.0);
    float diffNdl = uWrapDiffuse > 0.001
      ? clamp((rawNdl + uWrapDiffuse) / (1.0 + uWrapDiffuse), 0.0, 1.0)
      : NdotL;
    float diffEnergy = diffNdl / (1.0 + uWrapDiffuse * 0.45);
    float NdotV = max(dot(N, V), 0.0);
    float NdotH = max(dot(N, H), 0.0);
    float D = distGGX(NdotH, rough);
    float G = geomSchlick(NdotV, rough) * geomSchlick(NdotL, rough);
    vec3 F = fresnel(max(dot(H, V), 0.0), F0);
    vec3 spec = (D * G * F) / max(4.0 * NdotV * NdotL, 1e-4);
    vec3 kD = (1.0 - F) * (1.0 - metal);
    vec3 radiance = Lcol * (18.0 / d2);
    // Velvet/cloth grazing sheen (softened exponent so outlines never stack into a chalk halo)
    vec3 sheenTerm = uSheen > 0.01 ? (albedo * 1.15 + vec3(0.18)) * pow(1.0 - NdotV, 4.0) * 0.55 * uSheen * (0.25 + 0.75 * diffNdl) : vec3(0.0);
    vec3 direct = (kD * albedo / PI * diffEnergy + (spec + sheenTerm) * NdotL) * radiance;
    // Physically inspired Subsurface Scattering: wrapped terminator band + backlit view translucency
    if (uSss > 0.001) {
      float wrapNdl = clamp((rawNdl + 0.45) / 1.45, 0.0, 1.0);
      float termScatter = smoothstep(-0.35, 0.15, rawNdl) * (1.0 - smoothstep(0.10, 0.55, rawNdl)) * 0.42;
      vec3 backH = normalize(L + N * uSssDistort);
      float backScatter = pow(clamp(dot(V, -backH), 0.0, 1.0), 3.0) * 0.85;
      direct += uSssCol * uSss * (termScatter + backScatter + wrapNdl * 0.18) * radiance * (1.0 - metal);
    }
    return direct;
  }

  void main() {
    vec2 uv = vUv * uUvScale;
    vec3 albedo = texture(uAlbedoMap, uv).rgb * uTint;
    vec3 orm = texture(uOrmMap, uv).rgb;
    float ao = orm.r;
    float rough = clamp(orm.g, 0.06, 0.98);
    float metal = clamp(orm.b, 0.0, 1.0);

    vec3 Ng = normalize(vNormal);
    if (uDoubleSided > 0.5 && !gl_FrontFacing) Ng = -Ng;
    vec3 T = normalize(vTangent.xyz - Ng * dot(Ng, vTangent.xyz));
    vec3 B = cross(Ng, T) * vTangent.w;
    vec3 nm = texture(uNormalMap, uv).xyz * 2.0 - 1.0;
    nm.xy *= uNormalScale * smoothstep(0.08, 0.55, vFrontness);
    vec3 N = normalize(mat3(T, B, Ng) * nm);
    vec3 V = normalize(uCamPos - vWorldPos);
    float NdotV = max(dot(N, V), 0.0);

    vec3 F0 = mix(vec3(0.04), albedo, metal);
    vec3 Lo = evalLight(uKeyPos, uKeyCol, N, V, albedo, rough, metal, F0)
            + evalLight(uFillPos, uFillCol, N, V, albedo, rough, metal, F0);

    // Configurable studio/daylight hemisphere IBL reflection bounce (roughness-clamped Lagarde Fresnel)
    vec3 R = reflect(-V, N);
    float skyF = clamp(R.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 iblDiff = mix(uAmbientGround, uAmbientSky, clamp(N.y * 0.5 + 0.5, 0.0, 1.0)) * uAmbientStrength * (1.0 - uAlbedoPreserve * 0.65);
    vec3 iblSpec = mix(uAmbientGround, uAmbientSky, skyF) * (1.0 - rough * 0.72) * (0.45 + 0.55 * uAmbientStrength);
    vec3 F_ibl = fresnelRough(NdotV, F0, rough);
    vec3 preserved = albedo * uAlbedoPreserve * ao;
    vec3 ambient = ((1.0 - F_ibl) * (1.0 - metal) * albedo * iblDiff + F_ibl * iblSpec) * ao + preserved;

    // Optional analytical Capsule Body Shade (0 cost when uCapCount == 0)
    float capVis = 1.0;
    if (uCapCount > 0 && uCapShadeStrength > 0.001) {
      vec3 cL = normalize(uCapLightDir);
      float occ = 0.0;
      for (int i = 0; i < 16; i++) {
        if (i >= uCapCount) break;
        vec3 ca = uCapA[i].xyz;
        float cr = max(uCapA[i].w, 0.02);
        vec3 cb = uCapB[i].xyz;
        float cs = max(uCapB[i].w, 0.08);
        vec3 ba = cb - ca;
        vec3 pa = vWorldPos - ca;
        float lLen2 = max(dot(ba, ba), 1e-5);
        float dRL = dot(cL, ba);
        float denom = max(lLen2 - dRL * dRL, 1e-5);
        float st = clamp((dot(pa, ba) - dot(pa, cL) * dRL) / denom, 0.0, 1.0);
        vec3 pc = (ca + ba * st) - vWorldPos;
        float t = dot(pc, cL);
        if (t <= 0.02) continue;
        float perp = sqrt(max(0.0, dot(pc, pc) - t * t));
        float hit = 1.0 - smoothstep(cr * 0.45, cr + cs * min(t, 6.0), perp);
        occ = max(occ, hit * exp(-t * 0.16));
      }
      capVis = clamp(1.0 - occ * uCapShadeStrength, 0.0, 1.0);
    }
    // Texture emissive map (glowing eyes, materia runes, reactor wings) + subtle directional rim highlight
    vec3 texEm = texture(uEmissiveMap, uv).rgb * uEmissiveScale;
    float keyRim = smoothstep(-0.25, 0.50, dot(N, normalize(uKeyPos - vWorldPos)));
    vec3 rim = uRimCol * pow(1.0 - NdotV, 4.4) * (0.05 + 0.32 * (1.0 - rough)) * mix(0.20, 1.0, keyRim);
    fragColor = vec4(ambient * mix(0.68, 1.0, capVis) + Lo * capVis + rim + uEmissive + texEm, 1.0);
  }
`;

export function createTexturedMesh(gl, mesh, opts = {}) {
  const dynamic = Boolean(opts.dynamic);
  const prog = compileProgram(gl, `#version 300 es
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec3 aNorm;
    layout(location = 2) in vec2 aUv;
    layout(location = 3) in vec4 aTan;
    uniform mat4 uViewProj;
    uniform vec4 uPoseQ; // qw, qx, qy, qz
    uniform vec3 uPoseT;
    uniform vec3 uScale;
    out vec3 vWorldPos;
    out vec3 vNormal;
    out vec4 vTangent;
    out vec2 vUv;
    out float vFrontness;
    vec3 qrot(vec4 q, vec3 v) {
      vec3 t = 2.0 * cross(q.yzw, v);
      return v + q.x * t + cross(q.yzw, t);
    }
    void main() {
      vec3 lp = aPos * uScale;
      vec3 wp = qrot(uPoseQ, lp) + uPoseT;
      vWorldPos = wp;
      vNormal = normalize(qrot(uPoseQ, aNorm / max(uScale, vec3(1e-4))));
      vTangent = vec4(normalize(qrot(uPoseQ, aTan.xyz)), aTan.w);
      vUv = aUv;
      vFrontness = 1.0;
      gl_Position = uViewProj * vec4(wp, 1.0);
    }
  `, PBR_TEX_FS);

  const vCount = mesh.positions.length / 3;
  const uvs = mesh.uvs ?? new Float32Array(vCount * 2);
  const tangents = mesh.tangents ?? (() => {
    const t = new Float32Array(vCount * 4);
    for (let i = 0; i < vCount; i++) { t[i * 4] = 1; t[i * 4 + 3] = 1; }
    return t;
  })();

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const usage = dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW;

  const posBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, usage);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

  const normBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, usage);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

  const uvBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
  gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);

  const tanBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, tanBuf);
  gl.bufferData(gl.ARRAY_BUFFER, tangents, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 0, 0);

  const idxBuf = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
  gl.bindVertexArray(null);

  const idxType = mesh.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
  const idxCount = mesh.indices.length;
  let wireBuf = null;
  let wireCount = 0;
  function ensureWire() {
    if (wireBuf) return;
    const src = mesh.indices;
    const edges = idxType === gl.UNSIGNED_INT ? new Uint32Array(src.length * 2) : new Uint16Array(src.length * 2);
    for (let i = 0, w = 0; i < src.length; i += 3) {
      const a = src[i], b = src[i + 1], c = src[i + 2];
      edges[w++] = a; edges[w++] = b;
      edges[w++] = b; edges[w++] = c;
      edges[w++] = c; edges[w++] = a;
    }
    wireBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wireBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, edges, gl.STATIC_DRAW);
    wireCount = edges.length;
  }
  const U = (n) => gl.getUniformLocation(prog, n);
  const uVP = U('uViewProj'), uPoseQ = U('uPoseQ'), uPoseT = U('uPoseT'), uScale = U('uScale');
  const uAlb = U('uAlbedoMap'), uNrm = U('uNormalMap'), uOrm = U('uOrmMap'), uEmMap = U('uEmissiveMap');
  const uEmScale = U('uEmissiveScale'), uAmbSky = U('uAmbientSky'), uAmbGnd = U('uAmbientGround'), uAmbStr = U('uAmbientStrength');
  const uCam = U('uCamPos'), uTint = U('uTint'), uKPos = U('uKeyPos'), uKCol = U('uKeyCol');
  const uFPos = U('uFillPos'), uFCol = U('uFillCol'), uRim = U('uRimCol');
  const uUvS = U('uUvScale'), uNrmS = U('uNormalScale'), uSheen = U('uSheen'), uDS = U('uDoubleSided'), uEm = U('uEmissive');
  const uSss = U('uSss'), uSssCol = U('uSssCol'), uSssDist = U('uSssDistort');
  const uWrapDiff = U('uWrapDiffuse'), uAlbPres = U('uAlbedoPreserve');
  const uCapCount = U('uCapCount'), uCapA = U('uCapA[0]'), uCapB = U('uCapB[0]');
  const uCapLDir = U('uCapLightDir'), uCapStr = U('uCapShadeStrength');
  const fallbackEm = uploadTextureRGBA(gl, 1, 1, BLACK_1X1, { srgb: true, clamp: true });
  // Bind static sampler units ONCE at program creation
  gl.useProgram(prog);
  gl.uniform1i(uAlb, 0);
  gl.uniform1i(uNrm, 1);
  gl.uniform1i(uOrm, 2);
  gl.uniform1i(uEmMap, 3);

  return {
    updateVertices(positions, normals) {
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, positions);
      if (normals) {
        gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, normals);
      }
    },
    draw(cam, texBundle, state = {}) {
      const ds = Boolean(state.doubleSided ?? opts.doubleSided);
      if (ds) gl.disable(gl.CULL_FACE); else gl.enable(gl.CULL_FACE);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.uniformMatrix4fv(uVP, false, cam.viewProj);
      const pose = state.pose;
      if (pose) {
        gl.uniform4f(uPoseQ, pose[0], pose[1], pose[2], pose[3]);
        gl.uniform3f(uPoseT, pose[4], pose[5], pose[6]);
      } else {
        gl.uniform4f(uPoseQ, 1, 0, 0, 0);
        gl.uniform3f(uPoseT, 0, 0, 0);
      }
      const sc = state.scale;
      if (sc) gl.uniform3f(uScale, sc[0], sc[1], sc[2]);
      else gl.uniform3f(uScale, 1, 1, 1);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texBundle.albedo);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texBundle.normal);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texBundle.orm);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, texBundle.emissive || fallbackEm);
      gl.uniform1f(uEmScale, state.emissiveScale ?? 0.0);
      gl.uniform3fv(uAmbSky, state.ambientSky ?? DEF_AMB_SKY);
      gl.uniform3fv(uAmbGnd, state.ambientGround ?? DEF_AMB_GND);
      gl.uniform1f(uAmbStr, state.ambientStrength ?? 1.0);
      gl.uniform3fv(uCam, cam.eye);
      gl.uniform3fv(uTint, state.tint ?? DEF_ONE3);
      gl.uniform3fv(uKPos, state.keyPos ?? DEF_KEY_POS);
      gl.uniform3fv(uKCol, state.keyCol ?? DEF_KEY_COL);
      gl.uniform3fv(uFPos, state.fillPos ?? DEF_FILL_POS);
      gl.uniform3fv(uFCol, state.fillCol ?? DEF_FILL_COL);
      gl.uniform3fv(uRim, state.rimCol ?? DEF_RIM_TEX);
      gl.uniform1f(uUvS, state.uvScale ?? 1.0);
      gl.uniform1f(uNrmS, state.normalScale ?? 1.0);
      gl.uniform1f(uSheen, state.sheen ?? 0.0);
      gl.uniform1f(uDS, ds ? 1.0 : 0.0);
      gl.uniform3fv(uEm, state.emissive ?? DEF_ZERO3);
      gl.uniform1f(uSss, state.sss ?? 0.0);
      gl.uniform3fv(uSssCol, state.sssCol ?? DEF_SSS_COL);
      gl.uniform1f(uSssDist, state.sssDistort ?? 0.45);
      gl.uniform1f(uWrapDiff, state.wrapDiffuse ?? 0.0);
      gl.uniform1f(uAlbPres, state.albedoPreserve ?? 0.0);
      const caps = state.capsules;
      if (caps && caps.count > 0) {
        gl.uniform1i(uCapCount, caps.count);
        gl.uniform4fv(uCapA, caps.capA);
        gl.uniform4fv(uCapB, caps.capB);
        gl.uniform3fv(uCapLDir, state.capLightDir ?? state.keyPos ?? DEF_KEY_POS);
        gl.uniform1f(uCapStr, state.capShadeStrength ?? 0.72);
      } else {
        gl.uniform1i(uCapCount, 0);
      }
      if (state.wireframe) {
        ensureWire();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wireBuf);
        gl.drawElements(gl.LINES, wireCount, idxType, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
      } else {
        gl.drawElements(gl.TRIANGLES, idxCount, idxType, 0);
      }
      if (ds) gl.enable(gl.CULL_FACE);
    },
    dispose() {
      gl.deleteBuffer(posBuf); gl.deleteBuffer(normBuf); gl.deleteBuffer(uvBuf); gl.deleteBuffer(tanBuf); gl.deleteBuffer(idxBuf);
      gl.deleteTexture(fallbackEm);
      if (wireBuf) gl.deleteBuffer(wireBuf);
      gl.deleteVertexArray(vao); gl.deleteProgram(prog);
    },
  };
}

// GPU Dual-Quaternion Skinning (DQS) renderer — 1 draw call per articulated rigged character!
export function createSkinnedRenderer(gl, mesh, maxBones = 32) {
  const resolvedMaxBones = typeof maxBones === 'object' && maxBones ? (maxBones.maxBones ?? 32) : (Number(maxBones) || 32);
  const prog = compileProgram(gl, `#version 300 es
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec3 aNorm;
    layout(location = 2) in vec2 aUv;
    layout(location = 3) in vec4 aTan;
    layout(location = 4) in vec4 aJoints;
    layout(location = 5) in vec4 aWeights;
    layout(location = 6) in float aPartGroup;

    uniform mat4 uViewProj;
    uniform vec4 uBoneReal[${resolvedMaxBones}];
    uniform vec4 uBoneDual[${resolvedMaxBones}];
    uniform vec4 uRootQuat;
    uniform vec3 uRootPos;
    uniform vec3 uRootScale;
    uniform float uPartExplode;

    out vec3 vWorldPos;
    out vec3 vNormal;
    out vec4 vTangent;
    out vec2 vUv;
    out float vFrontness;

    vec3 qrot(vec4 q, vec3 v) {
      vec3 t = 2.0 * cross(q.yzw, v);
      return v + q.x * t + cross(q.yzw, t);
    }

    vec3 explodeOffset(float pg, float amt) {
      if (amt <= 0.0001) return vec3(0.0);
      int p = int(pg + 0.5);
      if (p == 1) return vec3(0.0, amt * 0.62, 0.0);           // head (framed at 0.45)
      if (p == 3) return vec3(amt * 1.15, amt * 0.14, 0.0);    // lArm (+X)
      if (p == 4) return vec3(-amt * 1.15, amt * 0.14, 0.0);   // rArm (-X)
      if (p == 5) return vec3(amt * 0.58, -amt * 0.66, 0.0);   // lLeg (+X)
      if (p == 6) return vec3(-amt * 0.58, -amt * 0.66, 0.0);  // rLeg (-X)
      if (p == 7) return vec3(amt * 1.35, amt * 0.52, -amt * 0.35);  // lWing / lPod (+X)
      if (p == 8) return vec3(-amt * 1.35, amt * 0.52, -amt * 0.35); // rWing / rPod (-X)
      return vec3(0.0);                                        // torso & caps
    }

    void main() {
      int j0 = int(aJoints.x);
      int j1 = int(aJoints.y);
      int j2 = int(aJoints.z);
      int j3 = int(aJoints.w);
      vec4 r0 = uBoneReal[j0];
      float s1 = dot(r0, uBoneReal[j1]) < 0.0 ? -1.0 : 1.0;
      float s2 = dot(r0, uBoneReal[j2]) < 0.0 ? -1.0 : 1.0;
      float s3 = dot(r0, uBoneReal[j3]) < 0.0 ? -1.0 : 1.0;

      vec4 br = r0 * aWeights.x
              + uBoneReal[j1] * (aWeights.y * s1)
              + uBoneReal[j2] * (aWeights.z * s2)
              + uBoneReal[j3] * (aWeights.w * s3);
      vec4 bd = uBoneDual[j0] * aWeights.x
              + uBoneDual[j1] * (aWeights.y * s1)
              + uBoneDual[j2] * (aWeights.z * s2)
              + uBoneDual[j3] * (aWeights.w * s3);

      float invL = inversesqrt(max(dot(br, br), 1e-10));
      br *= invL;
      bd *= invL;

      vec3 t = 2.0 * (br.x * bd.yzw - bd.x * br.yzw + cross(br.yzw, bd.yzw));
      vec3 lp = qrot(br, aPos) + t + explodeOffset(aPartGroup, uPartExplode);
      vec3 wp = qrot(uRootQuat, lp * uRootScale) + uRootPos;
      vWorldPos = wp;
      vNormal = normalize(qrot(uRootQuat, qrot(br, aNorm)));
      vTangent = vec4(normalize(qrot(uRootQuat, qrot(br, aTan.xyz))), aTan.w);
      vUv = aUv;
      vFrontness = clamp(abs(aNorm.z), 0.0, 1.0);
      gl_Position = uViewProj * vec4(wp, 1.0);
    }
  `, PBR_TEX_FS);

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const attach = (loc, data, size) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    return b;
  };
  const vCount = (mesh.positions.length / 3) | 0;
  const partArr = mesh.partLabels && mesh.partLabels.length === vCount
    ? Float32Array.from(mesh.partLabels)
    : new Float32Array(vCount);
  const bufs = [
    attach(0, mesh.positions, 3),
    attach(1, mesh.normals, 3),
    attach(2, mesh.uvs, 2),
    attach(3, mesh.tangents, 4),
    attach(4, mesh.joints instanceof Float32Array ? mesh.joints : Float32Array.from(mesh.joints), 4),
    attach(5, mesh.weights instanceof Float32Array ? mesh.weights : Float32Array.from(mesh.weights), 4),
    attach(6, partArr, 1),
  ];
  const idxBuf = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
  gl.bindVertexArray(null);

  let wireBuf = null;
  let wireCount = 0;
  const ensureWireBuf = () => {
    if (wireBuf) return;
    const src = mesh.indices;
    const useU32 = src instanceof Uint32Array;
    const wireIdx = useU32 ? new Uint32Array(src.length * 2) : new Uint16Array(src.length * 2);
    for (let i = 0, w = 0; i < src.length; i += 3) {
      const a = src[i], b = src[i + 1], c = src[i + 2];
      wireIdx[w++] = a; wireIdx[w++] = b;
      wireIdx[w++] = b; wireIdx[w++] = c;
      wireIdx[w++] = c; wireIdx[w++] = a;
    }
    wireCount = wireIdx.length;
    wireBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wireBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, wireIdx, gl.STATIC_DRAW);
  };

  const boneRealArr = new Float32Array(resolvedMaxBones * 4);
  const boneDualArr = new Float32Array(resolvedMaxBones * 4);
  for (let i = 0; i < resolvedMaxBones; i++) boneRealArr[i * 4] = 1;

  const idxType = mesh.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
  const U = (n) => gl.getUniformLocation(prog, n);
  const uVP = U('uViewProj'), uBR = U('uBoneReal'), uBD = U('uBoneDual');
  const uRQ = U('uRootQuat'), uRP = U('uRootPos'), uRS = U('uRootScale'), uPE = U('uPartExplode');
  const uAlb = U('uAlbedoMap'), uNrm = U('uNormalMap'), uOrm = U('uOrmMap'), uEmMap = U('uEmissiveMap');
  const uEmScale = U('uEmissiveScale'), uAmbSky = U('uAmbientSky'), uAmbGnd = U('uAmbientGround'), uAmbStr = U('uAmbientStrength');
  const uCam = U('uCamPos'), uTint = U('uTint'), uKPos = U('uKeyPos'), uKCol = U('uKeyCol');
  const uFPos = U('uFillPos'), uFCol = U('uFillCol'), uRim = U('uRimCol');
  const uUvS = U('uUvScale'), uNrmS = U('uNormalScale'), uSheen = U('uSheen'), uDS = U('uDoubleSided'), uEm = U('uEmissive');
  const uSss = U('uSss'), uSssCol = U('uSssCol'), uSssDist = U('uSssDistort');
  const uWrapDiff = U('uWrapDiffuse'), uAlbPres = U('uAlbedoPreserve');
  const uCapCount = U('uCapCount'), uCapA = U('uCapA[0]'), uCapB = U('uCapB[0]');
  const uCapLDir = U('uCapLightDir'), uCapStr = U('uCapShadeStrength');
  const fallbackEm = uploadTextureRGBA(gl, 1, 1, BLACK_1X1, { srgb: true, clamp: true });
  // Bind static sampler units ONCE at program creation
  gl.useProgram(prog);
  gl.uniform1i(uAlb, 0);
  gl.uniform1i(uNrm, 1);
  gl.uniform1i(uOrm, 2);
  gl.uniform1i(uEmMap, 3);

  return {
    draw(cam, skinDualQuats, texBundle, state = {}) {
      const boneCount = Math.min(resolvedMaxBones, (skinDualQuats.length / 8) | 0);
      for (let i = 0; i < boneCount; i++) {
        const s = i * 8, d = i * 4;
        boneRealArr[d] = skinDualQuats[s]; boneRealArr[d + 1] = skinDualQuats[s + 1];
        boneRealArr[d + 2] = skinDualQuats[s + 2]; boneRealArr[d + 3] = skinDualQuats[s + 3];
        boneDualArr[d] = skinDualQuats[s + 4]; boneDualArr[d + 1] = skinDualQuats[s + 5];
        boneDualArr[d + 2] = skinDualQuats[s + 6]; boneDualArr[d + 3] = skinDualQuats[s + 7];
      }
      const doubleSided = Boolean(state.doubleSided);
      if (doubleSided) gl.disable(gl.CULL_FACE);
      else gl.enable(gl.CULL_FACE);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.uniformMatrix4fv(uVP, false, cam.viewProj);
      gl.uniform4fv(uBR, boneRealArr);
      gl.uniform4fv(uBD, boneDualArr);
      const pose = state.pose;
      if (pose && pose.length >= 7) {
        gl.uniform4f(uRQ, pose[0], pose[1], pose[2], pose[3]);
        gl.uniform3f(uRP, pose[4], pose[5], pose[6]);
      } else {
        gl.uniform4f(uRQ, 1, 0, 0, 0);
        gl.uniform3f(uRP, 0, 0, 0);
      }
      const sc = state.scale;
      if (Array.isArray(sc)) gl.uniform3f(uRS, sc[0], sc[1], sc[2]);
      else if (Number.isFinite(sc)) gl.uniform3f(uRS, sc, sc, sc);
      else gl.uniform3f(uRS, 1, 1, 1);
      gl.uniform1f(uPE, state.partExplode ?? 0.0);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texBundle.albedo);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texBundle.normal);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texBundle.orm);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, texBundle.emissive || fallbackEm);
      gl.uniform1f(uEmScale, state.emissiveScale ?? 0.0);
      gl.uniform3fv(uAmbSky, state.ambientSky ?? DEF_AMB_SKY);
      gl.uniform3fv(uAmbGnd, state.ambientGround ?? DEF_AMB_GND);
      gl.uniform1f(uAmbStr, state.ambientStrength ?? 1.0);
      gl.uniform3fv(uCam, cam.eye);
      gl.uniform3fv(uTint, state.tint ?? DEF_ONE3);
      gl.uniform3fv(uKPos, state.keyPos ?? DEF_KEY_POS);
      gl.uniform3fv(uKCol, state.keyCol ?? DEF_KEY_COL);
      gl.uniform3fv(uFPos, state.fillPos ?? DEF_FILL_POS);
      gl.uniform3fv(uFCol, state.fillCol ?? DEF_FILL_COL);
      gl.uniform3fv(uRim, state.rimCol ?? DEF_RIM_SKIN);
      gl.uniform1f(uUvS, state.uvScale ?? 1.0);
      gl.uniform1f(uNrmS, state.normalScale ?? 1.0);
      gl.uniform1f(uSheen, state.sheen ?? 0.0);
      gl.uniform1f(uDS, doubleSided ? 1.0 : 0.0);
      gl.uniform3fv(uEm, state.emissive ?? DEF_ZERO3);
      gl.uniform1f(uSss, state.sss ?? 0.0);
      gl.uniform3fv(uSssCol, state.sssCol ?? DEF_SSS_COL);
      gl.uniform1f(uSssDist, state.sssDistort ?? 0.45);
      gl.uniform1f(uWrapDiff, state.wrapDiffuse ?? 0.0);
      gl.uniform1f(uAlbPres, state.albedoPreserve ?? 0.0);
      const caps = state.capsules;
      if (caps && caps.count > 0) {
        gl.uniform1i(uCapCount, caps.count);
        gl.uniform4fv(uCapA, caps.capA);
        gl.uniform4fv(uCapB, caps.capB);
        gl.uniform3fv(uCapLDir, state.capLightDir ?? state.keyPos ?? DEF_KEY_POS);
        gl.uniform1f(uCapStr, state.capShadeStrength ?? 0.72);
      } else {
        gl.uniform1i(uCapCount, 0);
      }
      if (state.wireframe) {
        ensureWireBuf();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wireBuf);
        gl.drawElements(gl.LINES, wireCount, idxType, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
      } else {
        gl.drawElements(gl.TRIANGLES, mesh.indices.length, idxType, 0);
      }
      if (doubleSided) gl.enable(gl.CULL_FACE);
    },
    dispose() {
      bufs.forEach((b) => gl.deleteBuffer(b));
      gl.deleteBuffer(idxBuf);
      gl.deleteTexture(fallbackEm);
      if (wireBuf) gl.deleteBuffer(wireBuf);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(prog);
    },
  };
}

// Camera-facing soft HDR instanced particle billboard renderer (1 draw call for thousands of particles!)
export function createParticleRenderer(gl, maxParticles = 4096) {
  const prog = compileProgram(gl, `#version 300 es
    layout(location = 0) in vec2 aCorner;
    layout(location = 1) in vec4 aPosSize; // x, y, z, size
    layout(location = 2) in vec4 aColAlpha; // r, g, b, alpha
    uniform mat4 uViewProj;
    uniform vec3 uRight;
    uniform vec3 uUp;
    out vec2 vUv;
    out vec4 vCol;
    void main() {
      vUv = aCorner * 0.5 + 0.5;
      vCol = aColAlpha;
      vec3 wp = aPosSize.xyz + (uRight * aCorner.x + uUp * aCorner.y) * aPosSize.w;
      gl_Position = uViewProj * vec4(wp, 1.0);
    }
  `, `#version 300 es
    precision highp float;
    in vec2 vUv;
    in vec4 vCol;
    out vec4 fragColor;
    void main() {
      float d = length(vUv - 0.5) * 2.0;
      float glow = exp(-d * d * 4.5) * smoothstep(1.0, 0.65, d);
      float core = exp(-d * d * 18.0) * 0.65;
      float a = (glow + core) * vCol.a;
      if (a < 0.004) discard;
      fragColor = vec4(vCol.rgb * (glow * 1.15 + core * 1.6), a);
    }
  `);

  const quad = new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const instBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
  gl.bufferData(gl.ARRAY_BUFFER, maxParticles * 32, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0);
  gl.vertexAttribDivisor(1, 1);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);
  gl.vertexAttribDivisor(2, 1);
  gl.bindVertexArray(null);

  const uVP = gl.getUniformLocation(prog, 'uViewProj');
  const uRight = gl.getUniformLocation(prog, 'uRight');
  const uUp = gl.getUniformLocation(prog, 'uUp');

  return {
    draw(cam, packed, count, additive = true) {
      const n = Math.min(maxParticles, count | 0);
      if (n <= 0) return;
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, packed.subarray(0, n * 8));
      gl.uniformMatrix4fv(uVP, false, cam.viewProj);
      // Camera right & up extracted directly from row-major view matrix columns
      gl.uniform3f(uRight, cam.view[0], cam.view[4], cam.view[8]);
      gl.uniform3f(uUp, cam.view[1], cam.view[5], cam.view[9]);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.enable(gl.CULL_FACE);
    },
    dispose() {
      gl.deleteBuffer(quadBuf); gl.deleteBuffer(instBuf);
      gl.deleteVertexArray(vao); gl.deleteProgram(prog);
    },
  };
}

// Wireframe SE(3) Hitbox Debugger helper (draws oriented Spheres, Capsules, OBBs + Contact Normals!)
export function drawHitboxes(lineBatch, items, collisions = []) {
  const hitSet = new Set();
  for (const col of collisions) { hitSet.add(col.indexA); hitSet.add(col.indexB); }
  const qrot = (q, x, y, z) => {
    const qw = q[0], qx = q[1], qy = q[2], qz = q[3];
    const ix = qw * x + qy * z - qz * y, iy = qw * y + qz * x - qx * z, iz = qw * z + qx * y - qy * x;
    const iw = -qx * x - qy * y - qz * z;
    return [ix * qw + iw * -qx + iy * -qz - iz * -qy, iy * qw + iw * -qy + iz * -qx - ix * -qz, iz * qw + iw * -qz + ix * -qy - iy * -qx];
  };
  const segs = 16;
  for (let i = 0; i < items.length; i++) {
    const { hitbox: hb, pose } = items[i];
    const hot = hitSet.has(i);
    const r = hot ? 1.0 : 0.08;
    const g = hot ? 0.16 : 0.92;
    const b = hot ? 0.30 : 0.65;
    const cx = pose[4], cy = pose[5], cz = pose[6];
    const wp = (lx, ly, lz) => {
      const rv = qrot(pose, lx, ly, lz);
      return [cx + rv[0], cy + rv[1], cz + rv[2]];
    };
    const ring = (fn) => {
      for (let s = 0; s < segs; s++) {
        const a0 = (s / segs) * Math.PI * 2, a1 = ((s + 1) / segs) * Math.PI * 2;
        const p0 = fn(a0), p1 = fn(a1);
        lineBatch.seg(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], r, g, b, hot ? 0.95 : 0.72);
      }
    };
    if (hb.type === 'sphere') {
      const rad = hb.radius;
      ring((a) => wp(Math.cos(a) * rad, Math.sin(a) * rad, 0));
      ring((a) => wp(Math.cos(a) * rad, 0, Math.sin(a) * rad));
      ring((a) => wp(0, Math.cos(a) * rad, Math.sin(a) * rad));
    } else if (hb.type === 'capsule') {
      const rad = hb.radius, hh = hb.halfHeight;
      ring((a) => wp(Math.cos(a) * rad, hh, Math.sin(a) * rad));
      ring((a) => wp(Math.cos(a) * rad, -hh, Math.sin(a) * rad));
      ring((a) => wp(Math.cos(a) * rad, Math.sin(a) * rad + (Math.sin(a) >= 0 ? hh : -hh), 0));
      ring((a) => wp(0, Math.sin(a) * rad + (Math.sin(a) >= 0 ? hh : -hh), Math.cos(a) * rad));
      for (const [rx, rz] of [[rad, 0], [-rad, 0], [0, rad], [0, -rad]]) {
        const p0 = wp(rx, -hh, rz), p1 = wp(rx, hh, rz);
        lineBatch.seg(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], r, g, b, hot ? 0.95 : 0.72);
      }
    } else {
      const [hx, hy, hz] = hb.halfExtents;
      const c = [
        wp(-hx, -hy, -hz), wp(hx, -hy, -hz), wp(hx, hy, -hz), wp(-hx, hy, -hz),
        wp(-hx, -hy, hz), wp(hx, -hy, hz), wp(hx, hy, hz), wp(-hx, hy, hz),
      ];
      const edges = [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
      for (const [e0, e1] of edges) {
        lineBatch.seg(c[e0][0], c[e0][1], c[e0][2], c[e1][0], c[e1][1], c[e1][2], r, g, b, hot ? 0.95 : 0.72);
      }
    }
  }
  for (const col of collisions) {
    const p = col.point, n = col.normal;
    lineBatch.seg(p[0], p[1], p[2], p[0] + n[0] * 0.48, p[1] + n[1] * 0.48, p[2] + n[2] * 0.48, 1.0, 0.84, 0.16, 1.0);
  }
}

export function getGL2Capabilities(gl) {
  if (!gl) {
    return {
      maxTextureSize: 0,
      maxSamples: 0,
      floatColorBuffer: false,
      timerQuery: false,
      webgl2: false,
      renderer: 'none',
    };
  }
  const safeParam = (p, fallback) => {
    try {
      const v = typeof gl.getParameter === 'function' ? gl.getParameter(p) : fallback;
      return v === null || v === undefined ? fallback : v;
    } catch {
      return fallback;
    }
  };
  const safeExt = (name) => {
    try {
      return typeof gl.getExtension === 'function' ? gl.getExtension(name) : null;
    } catch {
      return null;
    }
  };
  const webgl2 = typeof gl.createVertexArray === 'function' && typeof gl.drawElementsInstanced === 'function';
  const maxTextureSize = Number(safeParam(gl.MAX_TEXTURE_SIZE, 0)) || 0;
  const maxSamples = webgl2 ? (Number(safeParam(gl.MAX_SAMPLES, 0)) || 0) : 0;
  const floatColorBuffer = Boolean(safeExt('EXT_color_buffer_float'));
  const timerQuery = Boolean(safeExt('EXT_disjoint_timer_query_webgl2'));
  const dbg = safeExt('WEBGL_debug_renderer_info');
  const rawRenderer = dbg && dbg.UNMASKED_RENDERER_WEBGL !== undefined
    ? safeParam(dbg.UNMASKED_RENDERER_WEBGL, null)
    : null;
  const renderer = String(rawRenderer || safeParam(gl.RENDERER, 'unknown') || 'unknown');
  return {
    maxTextureSize,
    maxSamples,
    floatColorBuffer,
    timerQuery,
    webgl2,
    renderer,
  };
}

export function createTimerQueryPool(gl, size = 4) {
  const ext = (() => {
    if (!gl || typeof gl.getExtension !== 'function') return null;
    try {
      return gl.getExtension('EXT_disjoint_timer_query_webgl2');
    } catch {
      return null;
    }
  })();
  const hasMethods =
    Boolean(ext) &&
    typeof gl.createQuery === 'function' &&
    typeof gl.beginQuery === 'function' &&
    typeof gl.endQuery === 'function' &&
    typeof gl.getQueryParameter === 'function' &&
    typeof gl.deleteQuery === 'function';
  if (!hasMethods) {
    return {
      supported: false,
      begin() { return false; },
      end() { return false; },
      pollMs() { return null; },
      dispose() {},
    };
  }

  const cap = Math.max(1, Math.min(32, Math.floor(Number(size) || 4)));
  const pool = [];
  for (let i = 0; i < cap; i++) {
    const q = gl.createQuery();
    if (q) pool.push({ q, active: false, pending: false });
  }
  if (pool.length === 0) {
    return {
      supported: false,
      begin() { return false; },
      end() { return false; },
      pollMs() { return null; },
      dispose() {},
    };
  }

  let writeIdx = 0;
  let readIdx = 0;
  let activeSlot = -1;
  let disposed = false;

  function pollMs() {
    if (disposed) return null;
    try {
      if (gl.getParameter && ext.GPU_DISJOINT_EXT !== undefined && gl.getParameter(ext.GPU_DISJOINT_EXT)) {
        for (let i = 0; i < pool.length; i++) pool[i].pending = false;
        return null;
      }
      for (let i = 0; i < pool.length; i++) {
        const idx = (readIdx + i) % pool.length;
        const slot = pool[idx];
        if (!slot.pending) continue;
        if (gl.getQueryParameter(slot.q, gl.QUERY_RESULT_AVAILABLE)) {
          const ns = gl.getQueryParameter(slot.q, gl.QUERY_RESULT);
          slot.pending = false;
          readIdx = (idx + 1) % pool.length;
          return Number.isFinite(ns) && ns >= 0 ? ns / 1e6 : null;
        }
        break;
      }
    } catch {
      return null;
    }
    return null;
  }

  function begin() {
    if (disposed || activeSlot >= 0) return false;
    const slot = pool[writeIdx];
    if (slot.pending) return false;
    try {
      gl.beginQuery(ext.TIME_ELAPSED_EXT, slot.q);
      slot.active = true;
      activeSlot = writeIdx;
      return true;
    } catch {
      return false;
    }
  }

  function end() {
    if (disposed || activeSlot < 0) return false;
    const slot = pool[activeSlot];
    try {
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      slot.active = false;
      slot.pending = true;
      writeIdx = (activeSlot + 1) % pool.length;
      activeSlot = -1;
      return true;
    } catch {
      slot.active = false;
      activeSlot = -1;
      return false;
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (activeSlot >= 0) {
      try { gl.endQuery(ext.TIME_ELAPSED_EXT); } catch {}
      activeSlot = -1;
    }
    for (let i = 0; i < pool.length; i++) {
      try { gl.deleteQuery(pool[i].q); } catch {}
      pool[i].q = null;
      pool[i].active = false;
      pool[i].pending = false;
    }
    pool.length = 0;
  }

  return {
    supported: true,
    begin,
    end,
    pollMs,
    dispose,
  };
}

