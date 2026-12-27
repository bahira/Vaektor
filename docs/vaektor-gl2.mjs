// VÆKTOR Raw WebGL2 Micro-Engine — Zero Dependencies, Zero Three.js.
// Quaternion-direct SE(3) instanced meshes (32 B/instance compact, 48 B colored),
// Cook-Torrance GGX PBR, procedural IBL & micro-normal detail, Earth-from-LEO
// atmospheric planet shader, reflective studio floor, CAD geometry builders,
// and 4× MSAA Linear HDR Bloom + ACES Filmic post-FX pipeline.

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

  return { eye, view, proj, viewProj, target, update, setView, get userDragged() { return userDragged; }, resetDrag: () => { userDragged = false; }, dispose };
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
  const isCoarse = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
  const maxDpr = opts.maxDpr ?? (isCoarse ? 1.5 : 2.0);

  function resize() {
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

  return { gl, resize };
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

// ---------------------------------------------------------------------------
// 4× MSAA Linear HDR Bloom + ACES Filmic + Vignette + Dither Pipeline
// ---------------------------------------------------------------------------
export function createPostFX(gl, opts = {}) {
  const hasFloat = Boolean(gl.getExtension('EXT_color_buffer_float'));
  const intFmt = hasFloat ? gl.RGBA16F : gl.RGBA8;
  const texType = hasFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
  const maxSamples = gl.getParameter(gl.MAX_SAMPLES) || 0;
  const samples = opts.samples === 0 ? 0 : Math.min(opts.samples ?? 4, maxSamples);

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
      // Subtle lens vignette
      col *= 1.0 - smoothstep(0.18, 0.72, r2) * uVigAmt;
      col = aces(col);
      col = pow(col, vec3(1.0 / 2.2));
      // Subtle anti-banding dither for deep space gradients
      col += (hash12(gl_FragCoord.xy) - 0.5) * (1.0 / 255.0);
      fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `);

  const quadVao = gl.createVertexArray();
  const uBrightTex = gl.getUniformLocation(brightProg, 'uTex');
  const uThreshold = gl.getUniformLocation(brightProg, 'uThreshold');
  const uKnee = gl.getUniformLocation(brightProg, 'uKnee');
  const uBlurTex = gl.getUniformLocation(blurProg, 'uTex');
  const uBlurDir = gl.getUniformLocation(blurProg, 'uDir');
  const uScene = gl.getUniformLocation(compProg, 'uScene');
  const uBloomTight = gl.getUniformLocation(compProg, 'uBloomTight');
  const uBloomWide = gl.getUniformLocation(compProg, 'uBloomWide');
  const uExposure = gl.getUniformLocation(compProg, 'uExposure');
  const uTightAmt = gl.getUniformLocation(compProg, 'uTightAmt');
  const uWideAmt = gl.getUniformLocation(compProg, 'uWideAmt');
  const uVigAmt = gl.getUniformLocation(compProg, 'uVigAmt');
  const uCaAmt = gl.getUniformLocation(compProg, 'uCaAmt');

  let curW = 0, curH = 0;
  let msFbo = null, msColorRb = null, msDepthRb = null;
  let sceneFbo = null, sceneTex = null, sceneDepthRb = null;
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

  function makeFbo(tex) {
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return fbo;
  }

  function destroy() {
    const del = (fn, o) => { if (o) gl[fn](o); };
    del('deleteFramebuffer', msFbo);
    del('deleteRenderbuffer', msColorRb);
    del('deleteRenderbuffer', msDepthRb);
    del('deleteFramebuffer', sceneFbo);
    del('deleteTexture', sceneTex);
    del('deleteRenderbuffer', sceneDepthRb);
    del('deleteFramebuffer', hFbo); del('deleteTexture', hTex);
    del('deleteFramebuffer', qFboA); del('deleteTexture', qTexA);
    del('deleteFramebuffer', qFboB); del('deleteTexture', qTexB);
    del('deleteFramebuffer', eFboA); del('deleteTexture', eTexA);
    del('deleteFramebuffer', eFboB); del('deleteTexture', eTexB);
    msFbo = msColorRb = msDepthRb = sceneFbo = sceneTex = sceneDepthRb = null;
    hFbo = hTex = qFboA = qTexA = qFboB = qTexB = eFboA = eTexA = eFboB = eTexB = null;
  }

  function ensureSize(w, h) {
    if (w === curW && h === curH && sceneFbo) return;
    destroy();
    curW = Math.max(1, w);
    curH = Math.max(1, h);

    sceneTex = makeTex(curW, curH);
    sceneFbo = makeFbo(sceneTex);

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
    } else {
      sceneDepthRb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, sceneDepthRb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, curW, curH);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, sceneDepthRb, 0);
    }

    const hw = Math.max(1, curW >> 1), hh = Math.max(1, curH >> 1);
    const qw = Math.max(1, curW >> 2), qh = Math.max(1, curH >> 2);
    const ew = Math.max(1, curW >> 3), eh = Math.max(1, curH >> 3);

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

  return {
    get isHDR() { return hasFloat; },
    get samples() { return samples; },
    begin(w, h) {
      ensureSize(w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, msFbo || sceneFbo);
      gl.viewport(0, 0, curW, curH);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    },
    end(override = null) {
      if (msFbo) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msFbo);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, sceneFbo);
        gl.blitFramebuffer(0, 0, curW, curH, 0, 0, curW, curH, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      }

      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(quadVao);

      const hw = Math.max(1, curW >> 1), hh = Math.max(1, curH >> 1);
      const qw = Math.max(1, curW >> 2), qh = Math.max(1, curH >> 2);
      const ew = Math.max(1, curW >> 3), eh = Math.max(1, curH >> 3);

      // 1. Half-res soft-knee bright pass
      gl.bindFramebuffer(gl.FRAMEBUFFER, hFbo);
      gl.viewport(0, 0, hw, hh);
      gl.useProgram(brightProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sceneTex);
      gl.uniform1i(uBrightTex, 0);
      gl.uniform1f(uThreshold, override?.threshold ?? defThresh);
      gl.uniform1f(uKnee, override?.knee ?? defKnee);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // 2. Quarter-res separable Gaussian blur (tight bloom)
      gl.useProgram(blurProg);
      gl.uniform1i(uBlurTex, 0);

      gl.bindFramebuffer(gl.FRAMEBUFFER, qFboA);
      gl.viewport(0, 0, qw, qh);
      gl.bindTexture(gl.TEXTURE_2D, hTex);
      gl.uniform2f(uBlurDir, 1.0 / qw, 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, qFboB);
      gl.bindTexture(gl.TEXTURE_2D, qTexA);
      gl.uniform2f(uBlurDir, 0.0, 1.0 / qh);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // 3. Eighth-res separable Gaussian blur (wide atmospheric halo)
      gl.bindFramebuffer(gl.FRAMEBUFFER, eFboA);
      gl.viewport(0, 0, ew, eh);
      gl.bindTexture(gl.TEXTURE_2D, qTexB);
      gl.uniform2f(uBlurDir, 1.35 / ew, 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, eFboB);
      gl.bindTexture(gl.TEXTURE_2D, eTexA);
      gl.uniform2f(uBlurDir, 0.0, 1.35 / eh);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // 4. Composite -> Default Framebuffer (ACES Filmic + Vignette + CA + sRGB + Dither)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, curW, curH);
      gl.useProgram(compProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sceneTex);
      gl.uniform1i(uScene, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, qTexB);
      gl.uniform1i(uBloomTight, 1);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, eTexB);
      gl.uniform1i(uBloomWide, 2);
      gl.uniform1f(uExposure, override?.exposure ?? defExposure);
      gl.uniform1f(uTightAmt, override?.bloomTight ?? defTight);
      gl.uniform1f(uWideAmt, override?.bloomWide ?? defWide);
      gl.uniform1f(uVigAmt, override?.vignette ?? defVig);
      gl.uniform1f(uCaAmt, override?.ca ?? defCa);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.activeTexture(gl.TEXTURE0);
      gl.enable(gl.DEPTH_TEST);
    },
    dispose: destroy,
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

  return {
    draw(t = 0) {
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.uniform3fv(uTop, top);
      gl.uniform3fv(uMid, mid);
      gl.uniform3fv(uGlow, glow);
      gl.uniform2fv(uGlowPos, glowPos);
      gl.uniform2fv(uSunPos, sunPos);
      gl.uniform3fv(uSunGlow, sunGlow);
      gl.uniform1f(uStars, stars);
      gl.uniform1f(uNebula, nebula);
      gl.uniform1f(uTime, t);
      gl.uniform1f(uHdr, hdr ? 1.0 : 0.0);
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

  const vs = `#version 300 es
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

  const fs = `#version 300 es
    precision highp float;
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
    uniform int uEnvMode;
    uniform int uDetailMode;
    uniform float uHdr;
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

    // Procedural HDRI Image-Based Lighting environments (0=LEO Orbit, 1=Robotics Studio, 2=Cosmic)
    vec3 sampleEnv(vec3 dir, float rough, int mode) {
      float sharp = mix(48.0, 2.5, clamp(rough, 0.0, 1.0));
      if (mode == 0) {
        // Low-Earth Orbit: black zenith, glowing blue-white Earth albedo bounce from -Y, solar disc
        float earthMask = smoothstep(0.18, -0.42, dir.y);
        vec3 earthCol = mix(vec3(0.06, 0.18, 0.44), vec3(0.28, 0.54, 0.90), smoothstep(-0.15, -0.85, dir.y));
        float horizonLine = exp(-pow((dir.y + 0.02) * 7.5, 2.0));
        vec3 col = vec3(0.008, 0.012, 0.024) + earthCol * earthMask * 0.95 + vec3(0.22, 0.56, 1.0) * horizonLine * 0.55;
        float sunAmt = pow(max(dot(dir, normalize(uKeyDir)), 0.0), sharp * 1.4);
        col += vec3(3.4, 3.1, 2.7) * sunAmt * (1.0 - rough * 0.65);
        return col;
      } else if (mode == 1) {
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
      } else {
        // Deep Cosmic Dual-Temp Specular Sky
        float up = smoothstep(-0.6, 0.85, dir.y);
        vec3 col = mix(vec3(0.035, 0.020, 0.055), vec3(0.015, 0.042, 0.085), up);
        float warmLobe = pow(max(dot(dir, normalize(vec3(0.7, 0.3, 0.5))), 0.0), sharp * 0.4);
        float coolLobe = pow(max(dot(dir, normalize(vec3(-0.7, 0.4, -0.5))), 0.0), sharp * 0.45);
        col += vec3(1.6, 0.58, 0.18) * warmLobe * (1.0 - rough * 0.5);
        col += vec3(0.24, 0.88, 1.45) * coolLobe * (1.0 - rough * 0.5);
        return col;
      }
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
      if (uDetailMode == 5) {
        float rim = pow(clamp(1.0 - max(dot(N, V), 0.0), 0.0, 1.0), 2.2);
        vec3 col = albedo * (1.2 + vEmis * 2.8) + mix(albedo, vec3(1.0), 0.65) * (0.45 + rim * 1.1) * vEmis;
        if (uHdr > 0.5) {
          fragColor = vec4(clamp(col, vec3(0.0), vec3(14.0)), 1.0);
        } else {
          fragColor = vec4(pow(aces(col), vec3(1.0 / 2.2)), 1.0);
        }
        return;
      }

      // Procedural anti-aliased micro-normal & PBR roughness modulation (zero textures!)
      float aaFade = 1.0 - smoothstep(0.06, 0.38, length(fwidth(vLocalPos)));
      if (uDetailMode == 1) {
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
      } else if (uDetailMode == 2) {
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
      } else if (uDetailMode == 3) {
        // Crinkled Gold Kapton MLI Thermal Foil!
        float n1 = vnoise3(vLocalPos * 13.0);
        float n2 = vnoise3(vLocalPos * 26.0 + 7.3);
        float crinkle = abs(n1 - 0.5) * 1.4 + abs(n2 - 0.5) * 0.7;
        albedo = mix(vec3(0.76, 0.44, 0.05), vec3(1.0, 0.74, 0.20), clamp(crinkle * 0.75, 0.0, 1.0));
        rough = clamp(0.16 + 0.20 * (1.0 - n1), 0.14, 0.42);
        metal = 0.96;
        N = perturbNormal(N, vPosW, crinkle, 0.18 * aaFade);
      } else if (uDetailMode == 4) {
        // 2x2 Diagonal Carbon-Fiber Twill Weave
        vec2 uv = vec2(vLocalPos.x + vLocalPos.y, vLocalPos.z) * 20.0;
        float diag = sin((uv.x + uv.y) * PI);
        float crossW = sin((uv.x - uv.y) * PI);
        float weave = (0.5 + 0.5 * (diag * crossW)) * aaFade + 0.5 * (1.0 - aaFade);
        albedo = mix(vec3(0.028, 0.034, 0.044), vec3(0.095, 0.108, 0.130), weave);
        rough = mix(0.36, 0.18, weave);
        metal = 0.44;
        N = perturbNormal(N, vPosW, weave, 0.07 * aaFade);
      } else {
        // Silky brushed aerospace titanium / alloy
        float brush = vnoise3(vec3(vLocalPos.x * 6.0, vLocalPos.y * 22.0, vLocalPos.z * 6.0));
        rough = clamp(rough + (brush - 0.5) * 0.06 * aaFade, 0.10, 0.70);
      }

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
      vec3 irr = sampleEnv(N, 0.96, uEnvMode);
      vec3 prefilt = sampleEnv(R, rough, uEnvMode);
      vec3 ambient = kD * albedo * irr * 0.48 + Fenv * prefilt * (1.0 - rough * 0.55);

      vec3 col = ambient + Lo + vCol * (vEmis * (uHdr > 0.5 ? 2.15 : 0.95));

      float dist = length(uCamPos - vPosW);
      float fogF = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
      col = mix(col, uFogCol, clamp(fogF, 0.0, 0.88));

      if (uHdr > 0.5) {
        fragColor = vec4(clamp(col, vec3(0.0), vec3(14.0)), 1.0);
      } else {
        col = pow(aces(col * 0.96), vec3(1.0 / 2.2));
        fragColor = vec4(col, 1.0);
      }
    }
  `;

  const prog = compileProgram(gl, vs, fs);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const posBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.bufferData(gl.ARRAY_BUFFER, geo.positions, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

  const normBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
  gl.bufferData(gl.ARRAY_BUFFER, geo.normals, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

  const idxBuf = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.indices, gl.STATIC_DRAW);

  const instBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
  gl.bufferData(gl.ARRAY_BUFFER, instanceData.byteLength, gl.DYNAMIC_DRAW);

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
  gl.bindVertexArray(null);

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
  const uEnvMode = loc('uEnvMode');
  const uDetailMode = loc('uDetailMode');
  const uHdr = loc('uHdr');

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

  return {
    data: instanceData,
    bytesPerInstance: strideBytes,
    floatsPerInstance: floatsPerInst,
    setPointLight(pos, col) {
      point1Pos[0] = pos[0]; point1Pos[1] = pos[1]; point1Pos[2] = pos[2];
      point1Col[0] = col[0]; point1Col[1] = col[1]; point1Col[2] = col[2];
    },
    setPointLight2(pos, col) {
      point2Pos[0] = pos[0]; point2Pos[1] = pos[1]; point2Pos[2] = pos[2];
      point2Col[0] = col[0]; point2Col[1] = col[1]; point2Col[2] = col[2];
    },
    upload(count) {
      gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, instanceData.subarray(0, count * floatsPerInst));
    },
    draw(count, cam, t = 0) {
      if (count <= 0) return;
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.uniformMatrix4fv(uViewProj, false, cam.viewProj);
      gl.uniform1f(uTime, t);
      gl.uniform3fv(uCamPos, cam.eye);
      gl.uniform3fv(uFogCol, fogCol);
      gl.uniform1f(uFogDensity, fogDensity);
      gl.uniform3fv(uKeyDir, keyDir);
      gl.uniform3fv(uSunCol, sunCol);
      gl.uniform3fv(uFillDir, fillDir);
      gl.uniform3fv(uFillCol, fillCol);
      gl.uniform3fv(uPoint1Pos, point1Pos);
      gl.uniform3fv(uPoint1Col, point1Col);
      gl.uniform3fv(uPoint2Pos, point2Pos);
      gl.uniform3fv(uPoint2Col, point2Col);
      gl.uniform1f(uMetal, metalness);
      gl.uniform1f(uRough, roughness);
      gl.uniform1i(uEnvMode, envMode);
      gl.uniform1i(uDetailMode, detailMode);
      gl.uniform1f(uHdr, hdr ? 1.0 : 0.0);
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
