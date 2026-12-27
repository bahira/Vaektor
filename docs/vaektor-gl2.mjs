// VÆKTOR Raw WebGL2 Micro-Engine — Zero Dependencies, Zero Three.js.
// Renders quaternion-direct SE(3) instanced meshes at 32 B/instance (or 48 B colored),
// half the GPU upload bandwidth of a 4x4 matrix (64 B/instance) with zero CPU matrix builds.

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
  const fov = opts.fov ?? (46 * Math.PI) / 180;
  const near = opts.near ?? 0.1;
  const far = opts.far ?? 180;
  const minDist = opts.minDist ?? 1.8;
  const maxDist = opts.maxDist ?? 55;
  let userDragged = false;

  let dragging = false, lastX = 0, lastY = 0;
  const onDown = (e) => {
    dragging = true;
    userDragged = true;
    lastX = e.clientX; lastY = e.clientY;
    canvas.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    tYaw -= dx * 0.0065;
    tPitch = Math.max(-1.42, Math.min(1.42, tPitch + dy * 0.0065));
  };
  const onUp = () => { dragging = false; };
  const onWheel = (e) => {
    e.preventDefault();
    userDragged = true;
    tDist = Math.max(minDist, Math.min(maxDist, tDist * (1 + e.deltaY * 0.001)));
  };
  canvas.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  function update(aspect, dt = 0.016, autoYawRate = 0) {
    if (!userDragged && autoYawRate) tYaw += autoYawRate * dt;
    const k = 1 - Math.exp(-dt * 9.0);
    yaw += (tYaw - yaw) * k;
    pitch += (tPitch - pitch) * k;
    dist += (tDist - dist) * k;
    const cp = Math.cos(pitch);
    eye[0] = target[0] + Math.sin(yaw) * cp * dist;
    eye[1] = target[1] + Math.sin(pitch) * dist;
    eye[2] = target[2] + Math.cos(yaw) * cp * dist;
    mat4Perspective(fov, Math.max(0.2, aspect), near, far, proj);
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
  const maxDpr = opts.maxDpr ?? 2.0;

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

// Zero-VBO full-screen backdrop pass (deep space / aerospace obsidian + subtle stars + horizon glow)
export function createBackdrop(gl, opts = {}) {
  const prog = compileProgram(gl, `#version 300 es
    out vec2 vUv;
    void main() {
      vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
      vUv = p;
      gl_Position = vec4(p * 2.0 - 1.0, 0.999, 1.0);
    }
  `, `#version 300 es
    precision highp float;
    in vec2 vUv;
    uniform vec3 uTop;
    uniform vec3 uMid;
    uniform vec3 uGlow;
    uniform vec2 uGlowPos;
    uniform float uStars;
    uniform float uTime;
    out vec4 fragColor;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    void main() {
      float y = vUv.y;
      vec3 col = mix(uMid, uTop, smoothstep(0.0, 0.92, y));
      float d = length((vUv - uGlowPos) * vec2(1.4, 1.0));
      col += uGlow * exp(-d * d * 5.5);
      if (uStars > 0.01) {
        vec2 g = floor(vUv * vec2(220.0, 125.0));
        float h = hash(g);
        if (h > 0.993) {
          vec2 f = fract(vUv * vec2(220.0, 125.0)) - 0.5;
          float tw = 0.65 + 0.35 * sin(uTime * 2.5 + h * 900.0);
          col += vec3(0.85, 0.92, 1.0) * smoothstep(0.32, 0.0, length(f)) * uStars * tw;
        }
      }
      // Subtle radial vignette
      float vig = length(vUv - 0.5);
      col *= 1.0 - smoothstep(0.45, 0.98, vig) * 0.42;
      fragColor = vec4(col, 1.0);
    }
  `);
  const vao = gl.createVertexArray();
  const uTop = gl.getUniformLocation(prog, 'uTop');
  const uMid = gl.getUniformLocation(prog, 'uMid');
  const uGlow = gl.getUniformLocation(prog, 'uGlow');
  const uGlowPos = gl.getUniformLocation(prog, 'uGlowPos');
  const uStars = gl.getUniformLocation(prog, 'uStars');
  const uTime = gl.getUniformLocation(prog, 'uTime');

  const top = opts.top ?? [0.015, 0.018, 0.032];
  const mid = opts.mid ?? [0.045, 0.032, 0.050];
  const glow = opts.glow ?? [0.22, 0.07, 0.02];
  const glowPos = opts.glowPos ?? [0.5, 0.38];
  const stars = opts.stars ?? 0.7;

  return {
    draw(t = 0) {
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.uniform3fv(uTop, top);
      gl.uniform3fv(uMid, mid);
      gl.uniform3fv(uGlow, glow);
      gl.uniform2fv(uGlowPos, glowPos);
      gl.uniform1f(uStars, stars);
      gl.uniform1f(uTime, t);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.depthMask(true);
      gl.enable(gl.DEPTH_TEST);
    },
  };
}

// Quaternion-direct SE(3) instanced mesh (32 B/instance compact OR 48 B/instance colored!)
export function createInstancedMesh(gl, geo, maxInstances, opts = {}) {
  const colored = Boolean(opts.colored);
  const floatsPerInst = colored ? 12 : 8; // 32 B or 48 B
  const strideBytes = floatsPerInst * 4;
  const instanceData = new Float32Array(maxInstances * floatsPerInst);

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
      vNormalW = normalize(qrot(aQuat, aNormal));
      ${colored ? `
        vCol = pow(max(aColor.rgb, vec3(0.0)), vec3(2.2));
        vEmis = aColor.a;
      ` : `
        float r = length(aPosScale.xyz);
        float orient = 0.5 + 0.5 * dot(vNormalW, normalize(vec3(0.35, 0.85, 0.25)));
        float az = atan(aPosScale.z, aPosScale.x) * 0.15915494 + 0.5;
        vec3 deepCobalt = vec3(0.012, 0.22, 0.78);
        vec3 electricCyan = vec3(0.02, 0.58, 0.92);
        vec3 moltenAmber = vec3(0.96, 0.16, 0.015);
        vec3 violet = vec3(0.36, 0.06, 0.78);
        float radial = clamp((r - 1.1) / 8.2, 0.0, 1.0);
        float band = 0.5 + 0.5 * sin(az * 12.566 + r * 0.55 - uTime * 1.1);
        float pulse = 0.5 + 0.5 * sin(r * 0.85 - uTime * 2.4 + aQuat.z * 5.0);
        vec3 coreCol = mix(moltenAmber, electricCyan, smoothstep(0.08, 0.52, radial));
        vec3 outerCol = mix(deepCobalt, violet, band * 0.65);
        vCol = mix(coreCol, outerCol, smoothstep(0.45, 0.98, radial));
        vCol *= (0.72 + 0.42 * orient);
        vEmis = (1.0 - smoothstep(0.4, 3.8, r)) * 0.62 + pulse * 0.16 * smoothstep(0.25, 0.9, radial);
      `}
      gl_Position = uViewProj * vec4(wp, 1.0);
    }
  `;

  const fs = `#version 300 es
    precision highp float;
    in vec3 vPosW;
    in vec3 vNormalW;
    in vec3 vCol;
    in float vEmis;
    uniform vec3 uCamPos;
    uniform vec3 uFogCol;
    uniform float uFogDensity;
    uniform vec3 uKeyDir;
    uniform vec3 uRimCol;
    out vec4 fragColor;
    vec3 aces(vec3 x) {
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }
    void main() {
      vec3 N = normalize(vNormalW);
      vec3 V = normalize(uCamPos - vPosW);
      vec3 L = normalize(uKeyDir);
      vec3 H = normalize(L + V);
      float ndl = max(dot(N, L), 0.0);
      float fill = max(dot(N, normalize(vec3(-0.65, -0.35, -0.45))), 0.0);
      float spec = pow(max(dot(N, H), 0.0), 48.0);
      float rim = pow(clamp(1.0 - abs(dot(N, V)), 0.0, 1.0), 3.0);
      vec3 col = vCol * (0.09 + 1.05 * ndl + 0.16 * fill)
               + vec3(1.0, 0.95, 0.88) * spec * 0.55
               + uRimCol * rim * 0.36
               + vCol * (vEmis * 0.85);
      float dist = length(uCamPos - vPosW);
      float fogF = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
      col = mix(col, uFogCol, clamp(fogF, 0.0, 0.92));
      col = pow(aces(col * 0.96), vec3(1.0 / 2.2));
      fragColor = vec4(col, 1.0);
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

  const uViewProj = gl.getUniformLocation(prog, 'uViewProj');
  const uTime = gl.getUniformLocation(prog, 'uTime');
  const uCamPos = gl.getUniformLocation(prog, 'uCamPos');
  const uFogCol = gl.getUniformLocation(prog, 'uFogCol');
  const uFogDensity = gl.getUniformLocation(prog, 'uFogDensity');
  const uKeyDir = gl.getUniformLocation(prog, 'uKeyDir');
  const uRimCol = gl.getUniformLocation(prog, 'uRimCol');

  const fogCol = opts.fogCol ?? [0.025, 0.022, 0.036];
  const fogDensity = opts.fogDensity ?? 0.022;
  const keyDir = opts.keyDir ?? [0.45, 0.85, 0.55];
  const rimCol = opts.rimCol ?? [0.22, 0.65, 1.0];

  return {
    data: instanceData,
    bytesPerInstance: strideBytes,
    floatsPerInstance: floatsPerInst,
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
      gl.uniform3fv(uRimCol, rimCol);
      gl.drawElementsInstanced(gl.TRIANGLES, geo.indices.length, gl.UNSIGNED_SHORT, 0, count);
    },
  };
}

// Dynamic alpha-blended 3D line batch (wireframe AABBs, lasers, orbital rings, attitude ghost)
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
    void main() { fragColor = vCol; }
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
    data[o++] = x0; data[o++] = y0; data[o++] = z0;
    data[o++] = r; data[o++] = g; data[o++] = b; data[o++] = a;
    data[o++] = x1; data[o++] = y1; data[o++] = z1;
    data[o++] = r; data[o++] = g; data[o++] = b; data[o++] = a;
    cursor += 2;
  }
  function box(minX, minY, minZ, maxX, maxY, maxZ, r, g, b, a = 0.5) {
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
// Procedural Geometry Builders (flat-normal crisp faceted aerospace meshes!)
// Shared verbatim between Raw WebGL2 and Three.js in the A/B Benchmark Arena.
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

// Sleek aerospace delta-dart craft pointing +Z (24 tris, crisp faceted hull)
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
  // Top deck
  pushTri(v, nose, wingR, top);
  pushTri(v, nose, top, wingL);
  pushTri(v, top, wingR, tailR);
  pushTri(v, top, tailL, wingL);
  pushTri(v, top, tailR, tailL);
  // Bottom hull
  pushTri(v, nose, bot, wingR);
  pushTri(v, nose, wingL, bot);
  pushTri(v, bot, tailR, wingR);
  pushTri(v, bot, wingL, tailL);
  pushTri(v, bot, tailL, tailR);
  // Vertical stabilizer fin
  pushTri(v, top, tailR, tailFin);
  pushTri(v, top, tailFin, tailL);
  pushTri(v, tailFin, tailR, tailL);
  return finalizeFlatTriangles(v);
}

// Sharp rectangular/armor block (12 tris)
export function geoBox(sx = 1, sy = 1, sz = 1) {
  const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
  const p = [
    [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz],
    [-hx, -hy, -hz], [hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz],
  ];
  const v = [];
  const quad = (a, b, c, d) => { pushTri(v, p[a], p[b], p[c]); pushTri(v, p[a], p[c], p[d]); };
  quad(0, 1, 2, 3); // +Z
  quad(5, 4, 7, 6); // -Z
  quad(1, 5, 6, 2); // +X
  quad(4, 0, 3, 7); // -X
  quad(3, 2, 6, 7); // +Y
  quad(4, 5, 1, 0); // -Y
  return finalizeFlatTriangles(v);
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

// Hexagonal orbital ring / docking collar (faceted 12-side hollow ring around Z axis)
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
    // Outer wall
    pushTri(v, oo0, oi0, oi1); pushTri(v, oo0, oi1, oo1);
    // Inner wall
    pushTri(v, ii0, io0, io1); pushTri(v, ii0, io1, ii1);
    // Front cap (+Z)
    pushTri(v, ii0, ii1, oi1); pushTri(v, ii0, oi1, oi0);
    // Back cap (-Z)
    pushTri(v, io0, oo0, oo1); pushTri(v, io0, oo1, io1);
  }
  return finalizeFlatTriangles(v);
}

// Smooth UV sphere (normals = normalized positions) for planet horizons and reactors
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

