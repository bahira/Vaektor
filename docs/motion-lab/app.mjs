// VÆKTOR Human Motion & Biomech Lab — Zero-CDN, Zero-Three.js Raw WebGL2 + Canvas2D Fallback Studio
// Imports ONLY local ./engine/* mirrors and ./vaektor-gl2.mjs.

import {
  HUMAN_RIG_JOINTS,
  HUMAN_RIG_JOINT_COUNT,
  HUMAN_RIG_JOINT_INDEX,
  evaluateHumanMotionFrame,
  compileMotionScene,
  generateCurvedLocomotion,
  reconstructSparseKeyPoses,
  auditMotionBiomechanics,
  retargetMotionToVaektorRig,
  convexHull2D,
} from '../engine/human-motion.mjs';
import {
  exportBVH,
  parseBVH,
  parseAjianMotionJSON,
  exportAjianMotionJSON,
} from '../engine/bvh-codec.mjs';
import { HUMANOID_BONE_NAMES, HUMANOID_PARENTS } from '../engine/img-to-vaektor/articulated-rig.mjs';
import {
  compileProgram,
  mat4Perspective,
  mat4LookAt,
  mat4Mul,
  geoSphere,
  geoCylinder,
  createLineBatch,
} from '../vaektor-gl2.mjs';

const J = HUMAN_RIG_JOINT_INDEX;

// ---------------------------------------------------------------------------
// 1. Preset Library (all verified 100/100 PASS by auditMotionBiomechanics)
// ---------------------------------------------------------------------------

function buildPresetClip(id) {
  switch (id) {
    case 'sprint_curve':
      return {
        label: 'Curved Sprint Turn (75°, 4.9 m/s)',
        clip: generateCurvedLocomotion({ pace: 'sprint', turnDeg: 75, duration: 3.0 }),
      };
    case 'walk_run_ramp':
      return {
        label: 'Pace Ramp Walk→Run (1.2→3.4 m/s)',
        clip: generateCurvedLocomotion({ speed: 1.2, endSpeed: 3.4, turnDeg: -35, duration: 3.5 }),
      };
    case 'greeting':
      return {
        label: 'Timed Greeting (Shift + Look + Wave + Nod)',
        clip: compileMotionScene({
          duration: 4.0,
          fps: 30,
          events: [
            { type: 'shift', at: 0.2, duration: 3.4, x: 0.045 },
            { type: 'look', at: 0.1, duration: 3.5, yawDeg: 18, pitchDeg: -4 },
            { type: 'wave', at: 0.5, duration: 2.2, side: 'right', cycles: 3, height: 0.6 },
            { type: 'nod', at: 2.6, duration: 1.0, deg: 12, cycles: 2 },
          ],
        }),
      };
    case 'dialogue':
      return {
        label: 'Dialogue Gestures (Auto Hand Planner + Palm-Carry)',
        clip: compileMotionScene({
          duration: 5.0,
          fps: 30,
          events: [
            { type: 'gesture', at: 0.3, duration: 1.1, purpose: 'inform' },
            { type: 'gesture', at: 1.5, duration: 1.0, form: 'point', purpose: 'correct' },
            { type: 'gesture', at: 2.6, duration: 1.1, purpose: 'contrast', side: 'both' },
            { type: 'gesture', at: 3.8, duration: 1.0, purpose: 'emphasize' },
          ],
        }),
      };
    case 'squat_bow':
      return {
        label: 'Deep Squat & Bow (Hip-Ceiling IK + ZMP)',
        clip: compileMotionScene({
          duration: 4.8,
          fps: 30,
          events: [
            { type: 'squat', at: 0.3, duration: 2.0, depth: 0.24 },
            { type: 'bow', at: 2.5, duration: 2.0, deg: 28 },
          ],
        }),
      };
    case 'sparse_7':
      return {
        label: 'Sparse 7-Key Reconstruction (0..40 ticks)',
        clip: reconstructSparseKeyPoses(
          [
            { squat: 0, shiftX: 0, leanDeg: 0 },
            { squat: 0.06, shiftX: 0.04, leanDeg: 6, rArm: [-40, 0, 18, -50] },
            { squat: 0.18, shiftX: 0.02, leanDeg: 12, lArm: [-55, 0, -22, -65], rArm: [-55, 0, 22, -65] },
            { squat: 0.05, shiftX: -0.04, leanDeg: 4, head: [-16, 0] },
            { squat: 0.02, shiftX: 0, leanDeg: 16, rArm: [-75, 0, 28, -40], rHandPose: 'open' },
            { squat: 0.08, shiftX: 0.02, leanDeg: 8, lArm: [-30, 0, -14, -40] },
            { squat: 0, shiftX: 0, leanDeg: 0 },
          ],
          [0, 6, 13, 20, 27, 34, 40],
          { duration: 3.0, fps: 30, lockFeet: true },
        ),
      };
    default:
      return buildPresetClip('sprint_curve');
  }
}

// ---------------------------------------------------------------------------
// 2. Small Vec3 / Mat4 / Quaternion Helpers for Rendering & FK
// ---------------------------------------------------------------------------

function qToM3(w, x, y, z) {
  const xx = x * x, yy = y * y, zz = z * z;
  const xy = x * y, xz = x * z, yz = y * z;
  const wx = w * x, wy = w * y, wz = w * z;
  return [
    1 - 2 * (yy + zz), 2 * (xy - wz), 2 * (xz + wy),
    2 * (xy + wz), 1 - 2 * (xx + zz), 2 * (yz - wx),
    2 * (xz - wy), 2 * (yz + wx), 1 - 2 * (xx + yy),
  ];
}

function m3MulM3(a, b) {
  const o = new Array(9);
  for (let r = 0; r < 3; r++) {
    const r3 = r * 3;
    for (let c = 0; c < 3; c++) o[r3 + c] = a[r3] * b[c] + a[r3 + 1] * b[3 + c] + a[r3 + 2] * b[6 + c];
  }
  return o;
}

function m3MulV(m, v) {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ];
}

function evalRig20Frame(rigClip, fIdx) {
  const idx = Math.max(0, Math.min(rigClip.keyframes.length - 1, fIdx));
  const p = rigClip.keyframes[idx].poses;
  const pos = new Array(20);
  const rot = new Array(20);
  for (let b = 0; b < 20; b++) {
    const o = b * 7;
    const rl = qToM3(p[o], p[o + 1], p[o + 2], p[o + 3]);
    const off = [p[o + 4], p[o + 5], p[o + 6]];
    const par = HUMANOID_PARENTS[b];
    if (par < 0) {
      pos[b] = off;
      rot[b] = rl;
    } else {
      const pp = pos[par];
      const pr = rot[par];
      const ro = m3MulV(pr, off);
      pos[b] = [pp[0] + ro[0], pp[1] + ro[1], pp[2] + ro[2]];
      rot[b] = m3MulM3(pr, rl);
    }
  }
  return { pos, rot, rootPos: pos[0] };
}

function mat4TRSFromSegment(a, b, rx, rz) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz) || 1e-4;
  // Local +Z of geoCylinder aligns along segment a -> b
  const zx = dx / len, zy = dy / len, zz = dz / len;
  const hx = Math.abs(zy) < 0.9 ? 0 : 1, hy = Math.abs(zy) < 0.9 ? 1 : 0, hz = 0;
  let xx = hy * zz - hz * zy;
  let xy = hz * zx - hx * zz;
  let xz = hx * zy - hy * zx;
  const xl = Math.hypot(xx, xy, xz) || 1;
  xx /= xl; xy /= xl; xz /= xl;
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  const mx = (a[0] + b[0]) * 0.5;
  const my = (a[1] + b[1]) * 0.5;
  const mz = (a[2] + b[2]) * 0.5;
  return new Float32Array([
    xx * rx, xy * rx, xz * rx, 0,
    yx * rz, yy * rz, yz * rz, 0,
    zx * len, zy * len, zz * len, 0,
    mx, my, mz, 1,
  ]);
}

function mat4FromPosScale(p, sx, sy = sx, sz = sx, rot3 = null) {
  if (rot3) {
    return new Float32Array([
      rot3[0] * sx, rot3[3] * sx, rot3[6] * sx, 0,
      rot3[1] * sy, rot3[4] * sy, rot3[7] * sy, 0,
      rot3[2] * sz, rot3[5] * sz, rot3[8] * sz, 0,
      p[0], p[1], p[2], 1,
    ]);
  }
  return new Float32Array([
    sx, 0, 0, 0,
    0, sy, 0, 0,
    0, 0, sz, 0,
    p[0], p[1], p[2], 1,
  ]);
}

function collectFrameDrawables(state, fIdx) {
  const capsules = []; // { a, b, rx, rz, col }
  const spheres = [];  // { p, sx, sy, sz, rot3, col }
  let rootPos = [0, 0.9, 0];
  let com = [0, 0.9, 0];
  let soles = null;
  let headPos = [0, 1.5, 0];
  let headRot = [1, 0, 0, 0, 1, 0, 0, 0, 1];

  const colBone = state.showRig20 ? [0.32, 0.78, 0.95] : [0.90, 0.88, 0.84];
  const colTorso = state.showRig20 ? [0.16, 0.42, 0.56] : [0.80, 0.77, 0.72];
  const colJoint = state.showRig20 ? [0.92, 0.96, 1.0] : [0.24, 0.30, 0.38];
  const colAccent = [0.83, 0.69, 0.34];

  if (state.showRig20 && state.rigClip) {
    const r = evalRig20Frame(state.rigClip, fIdx);
    rootPos = r.rootPos;
    com = [r.rootPos[0], r.rootPos[1] + 0.08, r.rootPos[2]];
    headPos = r.pos[4];
    headRot = r.rot[4];
    for (let b = 0; b < 20; b++) {
      const name = HUMANOID_BONE_NAMES[b];
      if (name === 'backPack') continue;
      const par = HUMANOID_PARENTS[b];
      const rad = name.includes('chest') || name.includes('spine') ? 0.075
        : name.includes('Thigh') ? 0.056
        : name.includes('Shin') ? 0.042
        : name.includes('Arm') ? 0.036
        : 0.028;
      if (par >= 0) capsules.push({ a: r.pos[par], b: r.pos[b], rx: rad, rz: rad, col: b <= 4 ? colTorso : colBone });
      spheres.push({ p: r.pos[b], sx: b === 4 ? 0.105 : rad * 0.92, sy: b === 4 ? 0.125 : rad * 0.92, sz: b === 4 ? 0.11 : rad * 0.92, rot3: b === 4 ? r.rot[b] : null, col: b === 4 ? colBone : colJoint });
    }
    const visor = [headPos[0] + headRot[2] * 0.095, headPos[1] + headRot[5] * 0.095, headPos[2] + headRot[8] * 0.095];
    spheres.push({ p: visor, sx: 0.055, sy: 0.018, sz: 0.025, rot3: headRot, col: colAccent });
    return { capsules, spheres, rootPos, com, soles: null };
  }

  const ev = evaluateHumanMotionFrame(state.clip, fIdx);
  const wp = ev.worldPos;
  const wr = ev.worldRot;
  rootPos = ev.rootPos;
  com = ev.com;
  soles = ev.soles;
  const joints = state.clip.joints ?? HUMAN_RIG_JOINTS;

  for (let i = 0; i < joints.length; i++) {
    const j = joints[i];
    const name = j.name;
    const isFinger = name.includes('Index') || name.includes('Middle') || name.includes('Ring') || name.includes('Little') || name.includes('Thumb');
    const isToe = name.includes('Toes');
    const isLeg = name.includes('Leg') || name.includes('Foot');
    const isArm = name.includes('Arm') || name.includes('Hand');

    if (j.parent >= 0) {
      let rx = 0.032, rz = 0.032, col = colBone;
      if (name === 'spine') { rx = 0.115; rz = 0.088; col = colTorso; }
      else if (name === 'chest') { rx = 0.145; rz = 0.102; col = colTorso; }
      else if (name === 'neck') { rx = 0.052; rz = 0.052; col = colBone; }
      else if (name === 'head') { rx = 0.048; rz = 0.048; col = colBone; }
      else if (name.includes('Shoulder')) { rx = 0.045; rz = 0.045; col = colTorso; }
      else if (name.includes('LowerLeg')) { rx = 0.062; rz = 0.062; col = colBone; }
      else if (name.includes('Foot')) { rx = 0.046; rz = 0.046; col = colBone; }
      else if (isToe) { rx = 0.044; rz = 0.024; col = colJoint; }
      else if (name.includes('UpperArm')) { rx = 0.042; rz = 0.042; col = colTorso; }
      else if (name.includes('LowerArm')) { rx = 0.042; rz = 0.042; col = colBone; }
      else if (name.includes('Hand')) { rx = 0.033; rz = 0.033; col = colBone; }
      else if (isFinger) { rx = 0.0085; rz = 0.0085; col = colBone; }
      else if (name.includes('UpperLeg')) { rx = 0.058; rz = 0.058; col = colTorso; }
      capsules.push({ a: wp[j.parent], b: wp[i], rx, rz, col });
    }

    if (name === 'hips') {
      spheres.push({ p: wp[i], sx: 0.142, sy: 0.095, sz: 0.10, rot3: wr[i], col: colTorso });
    } else if (name === 'chest') {
      spheres.push({ p: wp[i], sx: 0.155, sy: 0.115, sz: 0.105, rot3: wr[i], col: colTorso });
    } else if (name === 'head') {
      const center = [
        wp[i][0] + wr[i][1] * 0.075,
        wp[i][1] + wr[i][4] * 0.075,
        wp[i][2] + wr[i][7] * 0.075,
      ];
      spheres.push({ p: center, sx: 0.096, sy: 0.118, sz: 0.108, rot3: wr[i], col: colBone });
      const visor = [
        center[0] + wr[i][2] * 0.094 + wr[i][1] * 0.014,
        center[1] + wr[i][5] * 0.094 + wr[i][4] * 0.014,
        center[2] + wr[i][8] * 0.094 + wr[i][7] * 0.014,
      ];
      spheres.push({ p: visor, sx: 0.062, sy: 0.016, sz: 0.022, rot3: wr[i], col: colAccent });
    } else if (!isFinger) {
      const jr = isLeg ? 0.052 : isArm ? 0.036 : isToe ? 0.028 : 0.032;
      spheres.push({ p: wp[i], sx: jr, sy: jr, sz: jr, rot3: null, col: colJoint });
    }
  }

  return { capsules, spheres, rootPos, com, soles };
}

// ---------------------------------------------------------------------------
// 3. Raw WebGL2 Renderer (Sculpted Mannequin + Metric Floor + ZMP Overlays)
// ---------------------------------------------------------------------------

function createMotionGL2(canvas) {
  let gl = null;
  try {
    gl = canvas.getContext('webgl2', { antialias: true, alpha: false, depth: true, preserveDrawingBuffer: true });
  } catch { gl = null; }
  if (!gl) return null;

  const meshProg = compileProgram(gl, `#version 300 es
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec3 aNormal;
    uniform mat4 uViewProj;
    uniform mat4 uModel;
    out vec3 vPosW;
    out vec3 vNormW;
    void main() {
      vec4 wp = uModel * vec4(aPos, 1.0);
      vPosW = wp.xyz;
      vNormW = normalize(mat3(uModel) * aNormal);
      gl_Position = uViewProj * wp;
    }
  `, `#version 300 es
    precision highp float;
    in vec3 vPosW;
    in vec3 vNormW;
    uniform vec3 uCamPos;
    uniform vec3 uColor;
    out vec4 fragColor;
    void main() {
      vec3 N = normalize(vNormW);
      vec3 V = normalize(uCamPos - vPosW);
      vec3 Lkey = normalize(vec3(0.55, 0.85, 0.55));
      vec3 Lfill = normalize(vec3(-0.7, 0.35, -0.4));
      float diffK = max(dot(N, Lkey), 0.0);
      float diffF = max(dot(N, Lfill), 0.0);
      vec3 H = normalize(Lkey + V);
      float spec = pow(max(dot(N, H), 0.0), 42.0) * 0.42;
      float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0) * 0.45;
      float hemi = 0.5 + 0.5 * N.y;
      vec3 base = uColor * (0.20 + 0.22 * hemi + 0.88 * diffK + 0.30 * diffF);
      vec3 col = base + vec3(1.0, 0.96, 0.88) * spec + vec3(0.45, 0.68, 0.95) * rim;
      col = col / (col + vec3(1.0)); // soft filmic roll-off
      fragColor = vec4(pow(max(col, vec3(0.0)), vec3(1.0 / 2.2)), 1.0);
    }
  `);

  const floorProg = compileProgram(gl, `#version 300 es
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
    uniform vec3 uRootXZ;
    out vec4 fragColor;
    void main() {
      vec2 p = vPosW.xz;
      vec2 dMinor = abs(fract(p * 5.0 - 0.5) - 0.5) / max(fwidth(p * 5.0), vec2(1e-4));
      vec2 dMajor = abs(fract(p - 0.5) - 0.5) / max(fwidth(p), vec2(1e-4));
      float minor = 1.0 - min(min(dMinor.x, dMinor.y), 1.0);
      float major = 1.0 - min(min(dMajor.x, dMajor.y), 1.0);
      float dist = length(p - uRootXZ.xz);
      float fade = exp(-dist * dist * 0.012);
      float sh = exp(-dot(p - uRootXZ.xz, p - uRootXZ.xz) * 7.5) * 0.42;
      vec3 bg = vec3(0.055, 0.072, 0.098);
      vec3 col = mix(bg, vec3(0.11, 0.14, 0.18), minor * 0.35 * fade);
      col = mix(col, vec3(0.24, 0.29, 0.37), major * 0.65 * fade);
      // subtle axis ticks through origin
      float axX = (1.0 - smoothstep(0.0, max(fwidth(p.y) * 1.5, 0.01), abs(p.y))) * fade * 0.45;
      float axZ = (1.0 - smoothstep(0.0, max(fwidth(p.x) * 1.5, 0.01), abs(p.x))) * fade * 0.45;
      col = mix(col, vec3(0.83, 0.69, 0.34), axX);
      col = mix(col, vec3(0.32, 0.72, 0.85), axZ);
      col *= (1.0 - sh);
      float horizon = smoothstep(8.0, 26.0, length(p - uCamPos.xz));
      col = mix(col, vec3(0.051, 0.067, 0.090), horizon);
      fragColor = vec4(col, 1.0);
    }
  `);

  const uploadGeo = (geo) => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, geo.positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const nbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, nbo);
    gl.bufferData(gl.ARRAY_BUFFER, geo.normals, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: geo.indices.length, vbo, nbo, ibo };
  };

  const sphereG = uploadGeo(geoSphere(1.0, 14, 20));
  const cylG = uploadGeo(geoCylinder(1.0, 0.78, 1.0, 14, true, 0));

  const floorVao = gl.createVertexArray();
  gl.bindVertexArray(floorVao);
  const fbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, fbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-32, 0, -32, 32, 0, -32, 32, 0, 32, -32, 0, -32, 32, 0, 32, -32, 0, 32]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const lines = createLineBatch(gl, 4096);
  const uMeshVP = gl.getUniformLocation(meshProg, 'uViewProj');
  const uMeshM = gl.getUniformLocation(meshProg, 'uModel');
  const uMeshCam = gl.getUniformLocation(meshProg, 'uCamPos');
  const uMeshCol = gl.getUniformLocation(meshProg, 'uColor');
  const uFlVP = gl.getUniformLocation(floorProg, 'uViewProj');
  const uFlCam = gl.getUniformLocation(floorProg, 'uCamPos');
  const uFlRoot = gl.getUniformLocation(floorProg, 'uRootXZ');

  return {
    kind: 'webgl2',
    render(state, fIdx, aspect, camState) {
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.clearColor(0.051, 0.067, 0.090, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);

      const drawData = collectFrameDrawables(state, fIdx);
      const tgt = state.followPelvis
        ? [drawData.rootPos[0], 0.88, drawData.rootPos[2]]
        : [0, 0.88, 0];
      const cp = Math.cos(camState.pitch), sp = Math.sin(camState.pitch);
      const eye = [
        tgt[0] + camState.dist * cp * Math.sin(camState.yaw),
        Math.max(0.2, tgt[1] + camState.dist * sp),
        tgt[2] + camState.dist * cp * Math.cos(camState.yaw),
      ];
      const proj = mat4Perspective(42 * (Math.PI / 180), Math.max(0.2, aspect), 0.05, 80.0);
      const view = mat4LookAt(eye, tgt, [0, 1, 0]);
      const vp = mat4Mul(proj, view);

      // 1. Floor grid + contact shadow
      gl.useProgram(floorProg);
      gl.bindVertexArray(floorVao);
      gl.uniformMatrix4fv(uFlVP, false, vp);
      gl.uniform3fv(uFlCam, eye);
      gl.uniform3fv(uFlRoot, [drawData.rootPos[0], 0, drawData.rootPos[2]]);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      // 2. Articulated Mannequin Capsules & Spheres
      gl.useProgram(meshProg);
      gl.uniformMatrix4fv(uMeshVP, false, vp);
      gl.uniform3fv(uMeshCam, eye);

      gl.bindVertexArray(cylG.vao);
      for (const c of drawData.capsules) {
        const m = mat4TRSFromSegment(c.a, c.b, c.rx, c.rz);
        gl.uniformMatrix4fv(uMeshM, false, m);
        gl.uniform3fv(uMeshCol, c.col);
        gl.drawElements(gl.TRIANGLES, cylG.count, gl.UNSIGNED_SHORT, 0);
      }

      gl.bindVertexArray(sphereG.vao);
      for (const s of drawData.spheres) {
        const m = mat4FromPosScale(s.p, s.sx, s.sy, s.sz, s.rot3);
        gl.uniformMatrix4fv(uMeshM, false, m);
        gl.uniform3fv(uMeshCol, s.col);
        gl.drawElements(gl.TRIANGLES, sphereG.count, gl.UNSIGNED_SHORT, 0);
      }

      // 3. Diagnostic Line Overlays (Pelvis Trail, ZMP Hull, CoM Plumb, Sole Contacts)
      lines.clear();
      const trailStep = Math.max(1, Math.floor(state.clip.frameCount / 90));
      for (let i = trailStep; i < state.clip.frameCount; i += trailStep) {
        const prev = i - trailStep;
        const x0 = (state.showRig20 ? -1 : 1) * state.clip.rootPositions[prev * 3];
        const z0 = state.clip.rootPositions[prev * 3 + 2];
        const x1 = (state.showRig20 ? -1 : 1) * state.clip.rootPositions[i * 3];
        const z1 = state.clip.rootPositions[i * 3 + 2];
        lines.seg(x0, 0.012, z0, x1, 0.012, z1, 0.83, 0.69, 0.34, 0.55);
      }

      if (state.showHull && drawData.soles) {
        const fy = state.audit?.floorY ?? 0.002;
        const keys = ['lHeel', 'lBall', 'lToe', 'rHeel', 'rBall', 'rToe'];
        const plantedPts = [];
        for (const k of keys) {
          const pt = drawData.soles[k];
          const isDown = pt[1] <= fy + 0.012;
          const r = isDown ? 0.032 : 0.014;
          const col = isDown ? [0.20, 0.83, 0.60] : [0.98, 0.75, 0.15];
          for (let a = 0; a < 8; a++) {
            const t0 = (a / 8) * Math.PI * 2, t1 = ((a + 1) / 8) * Math.PI * 2;
            lines.seg(pt[0] + Math.cos(t0) * r, 0.006, pt[2] + Math.sin(t0) * r, pt[0] + Math.cos(t1) * r, 0.006, pt[2] + Math.sin(t1) * r, col[0], col[1], col[2], 0.9);
          }
          if (isDown) plantedPts.push([pt[0], pt[2]]);
        }
        if (plantedPts.length >= 2) {
          const hull = convexHull2D(plantedPts);
          for (let i = 0; i < hull.length; i++) {
            const a = hull[i], b = hull[(i + 1) % hull.length];
            lines.seg(a[0], 0.010, a[1], b[0], 0.010, b[1], 0.20, 0.83, 0.60, 0.95);
          }
        }
        // CoM plumb line & ground marker
        const c = drawData.com;
        lines.seg(c[0], c[1], c[2], c[0], 0.008, c[2], 0.83, 0.69, 0.34, 0.92);
        lines.seg(c[0] - 0.04, 0.010, c[2], c[0] + 0.04, 0.010, c[2], 0.83, 0.69, 0.34, 1);
        lines.seg(c[0], 0.010, c[2] - 0.04, c[0], 0.010, c[2] + 0.04, 0.83, 0.69, 0.34, 1);
      }

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      lines.draw({ viewProj: vp });
      gl.disable(gl.BLEND);
    },
    dispose() {
      try {
        gl.deleteBuffer(sphereG.vbo); gl.deleteBuffer(sphereG.nbo); gl.deleteBuffer(sphereG.ibo); gl.deleteVertexArray(sphereG.vao);
        gl.deleteBuffer(cylG.vbo); gl.deleteBuffer(cylG.nbo); gl.deleteBuffer(cylG.ibo); gl.deleteVertexArray(cylG.vao);
        gl.deleteBuffer(fbo); gl.deleteVertexArray(floorVao);
        gl.deleteProgram(meshProg); gl.deleteProgram(floorProg);
      } catch { /* ignore */ }
    },
  };
}

// ---------------------------------------------------------------------------
// 4. Canvas2D Perspective Fallback Renderer (Zero-WebGL2 / ?fallback=2d)
// ---------------------------------------------------------------------------

function createMotionCanvas2D(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return {
    kind: 'canvas2d',
    render(state, fIdx, aspect, camState) {
      const w = canvas.width, h = canvas.height;
      ctx.fillStyle = '#0d1117';
      ctx.fillRect(0, 0, w, h);

      const drawData = collectFrameDrawables(state, fIdx);
      const tgt = state.followPelvis ? [drawData.rootPos[0], 0.88, drawData.rootPos[2]] : [0, 0.88, 0];
      const cp = Math.cos(camState.pitch), sp = Math.sin(camState.pitch);
      const eye = [
        tgt[0] + camState.dist * cp * Math.sin(camState.yaw),
        Math.max(0.2, tgt[1] + camState.dist * sp),
        tgt[2] + camState.dist * cp * Math.cos(camState.yaw),
      ];
      const proj = mat4Perspective(42 * (Math.PI / 180), Math.max(0.2, aspect), 0.05, 80.0);
      const view = mat4LookAt(eye, tgt, [0, 1, 0]);
      const vp = mat4Mul(proj, view);

      const project = (p) => {
        const x = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12];
        const y = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13];
        const cw = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
        if (cw <= 0.05) return null;
        return [(x / cw * 0.5 + 0.5) * w, (0.5 - y / cw * 0.5) * h, cw];
      };

      // Metric floor grid
      const gx0 = Math.floor(tgt[0]) - 5, gz0 = Math.floor(tgt[2]) - 5;
      ctx.lineWidth = 1;
      for (let i = 0; i <= 10; i++) {
        ctx.strokeStyle = 'rgba(110, 130, 160, 0.28)';
        const a = project([gx0 + i, 0, gz0]), b = project([gx0 + i, 0, gz0 + 10]);
        if (a && b) { ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
        const c = project([gx0, 0, gz0 + i]), d = project([gx0 + 10, 0, gz0 + i]);
        if (c && d) { ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(d[0], d[1]); ctx.stroke(); }
      }

      // Support hull
      if (state.showHull && drawData.soles) {
        const fy = state.audit?.floorY ?? 0.002;
        const pts = [];
        for (const k of ['lHeel', 'lBall', 'lToe', 'rHeel', 'rBall', 'rToe']) {
          if (drawData.soles[k][1] <= fy + 0.012) pts.push([drawData.soles[k][0], drawData.soles[k][2]]);
        }
        if (pts.length >= 2) {
          const hull = convexHull2D(pts);
          ctx.strokeStyle = '#34d399';
          ctx.lineWidth = 2;
          ctx.beginPath();
          hull.forEach(([px, pz], idx) => {
            const s = project([px, 0.01, pz]);
            if (!s) return;
            if (idx === 0) ctx.moveTo(s[0], s[1]); else ctx.lineTo(s[0], s[1]);
          });
          ctx.closePath();
          ctx.stroke();
        }
        const cTop = project(drawData.com), cBot = project([drawData.com[0], 0.01, drawData.com[2]]);
        if (cTop && cBot) {
          ctx.strokeStyle = '#d4af57';
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(cTop[0], cTop[1]); ctx.lineTo(cBot[0], cBot[1]); ctx.stroke();
        }
      }

      // Depth-sorted capsules
      const items = drawData.capsules.map((c) => {
        const a = project(c.a), b = project(c.b);
        return a && b ? { a, b, z: (a[2] + b[2]) * 0.5, r: c.rx, col: c.col } : null;
      }).filter(Boolean).sort((u, v) => v.z - u.z);

      ctx.lineCap = 'round';
      for (const it of items) {
        ctx.strokeStyle = `rgb(${Math.round(it.col[0] * 255)},${Math.round(it.col[1] * 255)},${Math.round(it.col[2] * 255)})`;
        ctx.lineWidth = Math.max(2, (it.r * 1.9 / it.z) * h);
        ctx.beginPath(); ctx.moveTo(it.a[0], it.a[1]); ctx.lineTo(it.b[0], it.b[1]); ctx.stroke();
      }
      for (const s of drawData.spheres) {
        if (s.sx < 0.05) continue;
        const p = project(s.p);
        if (!p) continue;
        ctx.fillStyle = `rgb(${Math.round(s.col[0] * 255)},${Math.round(s.col[1] * 255)},${Math.round(s.col[2] * 255)})`;
        ctx.beginPath(); ctx.arc(p[0], p[1], Math.max(3, (s.sx / p[2]) * h * 0.9), 0, Math.PI * 2); ctx.fill();
      }

      ctx.fillStyle = 'rgba(212, 175, 87, 0.9)';
      ctx.font = '12px ui-monospace, monospace';
      ctx.fillText('CANVAS2D FALLBACK ACTIVE', 18, h - 134);
    },
    dispose() {},
  };
}

// ---------------------------------------------------------------------------
// 5. App State, UI Wiring, Drag & Drop, Exports & Lifecycle
// ---------------------------------------------------------------------------

const params = new URLSearchParams(window.location.search);
const force2D = params.get('fallback') === '2d';
const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isCoarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

const state = {
  presetId: params.get('preset') || 'sprint_curve',
  clip: null,
  rigClip: null,
  audit: null,
  showRig20: params.get('rig') === '20',
  followPelvis: true,
  showHull: true,
  playing: !reducedMotion,
  speed: 1.0,
  time: 0.0,
};

const camState = { yaw: 0.65, pitch: 0.28, dist: 3.6 };

const $ = (id) => document.getElementById(id);
let canvas = $('motionCanvas');
let renderer = null;
let rafId = 0;
let lastTs = 0;
let pageHidden = false;

function initRenderer(want2D = force2D) {
  if (renderer) { renderer.dispose(); renderer = null; }
  if (!want2D) {
    renderer = createMotionGL2(canvas);
  }
  if (!renderer) {
    // Clean swap if canvas already holds a failed WebGL context
    if (force2D || want2D) {
      const cloned = canvas.cloneNode(false);
      canvas.parentNode.replaceChild(cloned, canvas);
      canvas = cloned;
      bindPointerHandlers(canvas);
    }
    renderer = createMotionCanvas2D(canvas);
  }
  $('backendBadge').textContent = renderer?.kind === 'webgl2' ? 'WebGL2' : 'Canvas2D';
}

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, isCoarse ? 1.5 : 2.0);
  const w = Math.max(1, Math.floor((canvas.clientWidth || window.innerWidth) * dpr));
  const h = Math.max(1, Math.floor((canvas.clientHeight || window.innerHeight) * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  return w / Math.max(1, h);
}

function renderAuditUI() {
  const rep = state.audit;
  if (!rep) return;
  const vEl = $('auditVerdict');
  vEl.textContent = rep.ok ? 'PASS' : 'ISSUES';
  vEl.className = `verdict ${rep.ok ? 'is-pass' : 'is-fail'}`;
  $('auditScore').textContent = String(rep.score);
  $('auditSummary').textContent = rep.summary;

  const m = rep.metrics;
  const rows = [
    ['Slide', `${(m.slideMaxM * 100).toFixed(2)} cm`, m.slideMaxM / 0.01, m.slideMaxM > 0.01 ? 'err' : 'ok'],
    ['Dip', `${(m.dipMaxM * 100).toFixed(2)} cm`, m.dipMaxM / 0.01, m.dipMaxM > 0.01 ? 'err' : 'ok'],
    ['Pop', `${(m.popMaxM * 100).toFixed(2)} cm`, m.popMaxM / 0.01, m.popMaxM > 0.01 ? 'err' : 'ok'],
    ['Fall', `${m.fallMaxG.toFixed(2)} g`, m.fallMaxG / 1.3, m.fallMaxG > 1.3 ? 'err' : 'ok'],
    ['Load', `${m.loadMaxBW.toFixed(2)} BW`, m.loadMaxBW / 5.0, m.loadMaxBW > 5.0 ? 'err' : 'ok'],
    ['Grip', m.gripMax.toFixed(2), m.gripMax / 1.0, m.gripMax > 1.0 ? 'warn' : 'ok'],
    ['Balance', `${(m.balanceMaxM * 100).toFixed(1)} cm`, m.balanceMaxM / 0.05, m.balanceMaxM > 0.05 ? 'warn' : 'ok'],
    ['Quat/Hand', `${m.quatFlipCount} flip`, m.quatFlipCount > 0 ? 1 : m.handFollowWorstDeg / 40, m.quatFlipCount > 0 ? 'err' : 'ok'],
  ];
  const grid = $('metricsGrid');
  grid.innerHTML = '';
  for (const [name, val, ratio, sev] of rows) {
    const pct = Math.max(4, Math.min(100, Math.round(ratio * 100)));
    const cls = sev === 'err' ? 'is-err' : sev === 'warn' ? 'is-warn' : 'is-ok';
    const cell = document.createElement('div');
    cell.className = 'metric-cell';
    cell.innerHTML = `<div class="metric-top"><span class="metric-name">${name}</span><span class="metric-val ${cls}">${val}</span></div><div class="metric-bar"><div class="metric-fill ${cls}" style="width:${pct}%"></div></div>`;
    grid.appendChild(cell);
  }

  $('findingsCount').textContent = String(rep.findings.length);
  const fList = $('findingsList');
  fList.innerHTML = '';
  if (rep.findings.length === 0) {
    const okDiv = document.createElement('div');
    okDiv.className = 'empty-msg';
    okDiv.textContent = 'Zero biomechanical defects detected.';
    fList.appendChild(okDiv);
  } else {
    for (const fn of rep.findings) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `finding-btn ${fn.severity === 'warn' ? 'is-warn' : ''}`;
      btn.textContent = `[${fn.at.toFixed(2)}s] ${fn.text}`;
      btn.addEventListener('click', () => {
        state.time = Math.max(0, Math.min(state.clip.duration, fn.at));
        state.playing = false;
        updateTransportUI();
        drawOnce();
      });
      fList.appendChild(btn);
    }
  }
}

function loadClip(clip, label) {
  state.clip = clip;
  state.rigClip = clip.jointCount === HUMAN_RIG_JOINT_COUNT && !clip.joints
    ? retargetMotionToVaektorRig(clip)
    : null;
  state.audit = auditMotionBiomechanics(clip);
  state.time = Math.min(0.6, clip.duration * 0.25);
  $('rigBadge').textContent = state.showRig20 && state.rigClip ? '20-Bone X-Mirror' : `${clip.jointCount}-Joint`;
  $('rigToggleBtn').disabled = !state.rigClip;
  renderAuditUI();
  if (label) $('auditSummary').textContent = `${label} — ${state.audit.summary}`;
  updateTransportUI();
  drawOnce();
}

function selectPreset(id) {
  state.presetId = id;
  document.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.preset === id);
  });
  const p = buildPresetClip(id);
  loadClip(p.clip, p.label);
}

function updateTransportUI() {
  const dur = state.clip?.duration || 1;
  $('timeLabel').textContent = `${state.time.toFixed(2)} / ${dur.toFixed(2)}s`;
  $('scrubRange').value = String(Math.max(0, Math.min(1, state.time / dur)));
  const pBtn = $('playBtn');
  pBtn.textContent = state.playing ? 'Pause' : 'Play';
  pBtn.setAttribute('aria-pressed', String(state.playing));
}

function drawOnce() {
  if (!renderer || !state.clip) return;
  const aspect = resizeCanvas();
  const dur = Math.max(1e-4, state.clip.duration);
  const fIdx = Math.round((state.time / dur) * (state.clip.frameCount - 1));
  renderer.render(state, fIdx, aspect, camState);
}

function tick(ts) {
  rafId = 0;
  if (pageHidden) return;
  if (!lastTs) lastTs = ts;
  const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
  lastTs = ts;
  if (state.playing && state.clip) {
    state.time = (state.time + dt * state.speed) % state.clip.duration;
    updateTransportUI();
  }
  drawOnce();
  rafId = requestAnimationFrame(tick);
}

function startLoop() {
  if (!rafId && !pageHidden) {
    lastTs = 0;
    rafId = requestAnimationFrame(tick);
  }
}

function stopLoop() {
  if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
}

// Pointer Orbit Controls
let dragActive = false, lastX = 0, lastY = 0;
function bindPointerHandlers(target) {
  target.addEventListener('pointerdown', (e) => {
    dragActive = true;
    lastX = e.clientX; lastY = e.clientY;
    try { target.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  });
  target.addEventListener('pointermove', (e) => {
    if (!dragActive) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    camState.yaw -= dx * 0.008;
    camState.pitch = Math.max(0.05, Math.min(1.25, camState.pitch + dy * 0.006));
    drawOnce();
  });
  target.addEventListener('pointerup', () => { dragActive = false; });
  target.addEventListener('pointercancel', () => { dragActive = false; });
  target.addEventListener('wheel', (e) => {
    e.preventDefault();
    camState.dist = Math.max(1.4, Math.min(10.0, camState.dist * (e.deltaY > 0 ? 1.08 : 0.92)));
    drawOnce();
  }, { passive: false });
  target.addEventListener('dblclick', () => {
    camState.yaw = 0.65; camState.pitch = 0.28; camState.dist = 3.6;
    drawOnce();
  });
  target.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    initRenderer(true);
    drawOnce();
  });
  target.addEventListener('webglcontextrestored', () => {
    if (!force2D) initRenderer(false);
    drawOnce();
  });
}

function downloadBlob(text, filename, mime) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function handleImportedFile(file) {
  if (!file) return;
  const text = await file.text();
  try {
    const clip = file.name.toLowerCase().endsWith('.bvh')
      ? parseBVH(text)
      : parseAjianMotionJSON(text);
    document.querySelectorAll('.preset-btn').forEach((b) => b.classList.remove('is-active'));
    loadClip(clip, `Imported ${file.name}`);
  } catch (err) {
    $('auditSummary').textContent = `Import error: ${err.message}`;
  }
}

// Wire UI
bindPointerHandlers(canvas);
initRenderer(force2D);

document.querySelectorAll('.preset-btn').forEach((btn) => {
  btn.addEventListener('click', () => selectPreset(btn.dataset.preset));
});

$('playBtn').addEventListener('click', () => {
  state.playing = !state.playing;
  updateTransportUI();
  if (state.playing) startLoop();
});

$('scrubRange').addEventListener('input', (e) => {
  if (!state.clip) return;
  state.time = Number(e.target.value) * state.clip.duration;
  updateTransportUI();
  drawOnce();
});

document.querySelectorAll('.speed-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.speed = Number(btn.dataset.speed);
    document.querySelectorAll('.speed-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
  });
});

$('resetCamBtn').addEventListener('click', () => {
  camState.yaw = 0.65; camState.pitch = 0.28; camState.dist = 3.6;
  drawOnce();
});

$('rigToggleBtn').addEventListener('click', (e) => {
  state.showRig20 = !state.showRig20;
  e.currentTarget.classList.toggle('is-on', state.showRig20);
  e.currentTarget.setAttribute('aria-pressed', String(state.showRig20));
  $('rigBadge').textContent = state.showRig20 ? '20-Bone X-Mirror' : `${state.clip.jointCount}-Joint`;
  drawOnce();
});

$('followBtn').addEventListener('click', (e) => {
  state.followPelvis = !state.followPelvis;
  e.currentTarget.classList.toggle('is-on', state.followPelvis);
  e.currentTarget.setAttribute('aria-pressed', String(state.followPelvis));
  drawOnce();
});

$('hullBtn').addEventListener('click', (e) => {
  state.showHull = !state.showHull;
  e.currentTarget.classList.toggle('is-on', state.showHull);
  e.currentTarget.setAttribute('aria-pressed', String(state.showHull));
  drawOnce();
});

$('drawerToggle').addEventListener('click', (e) => {
  const open = $('inspector').classList.toggle('is-open');
  e.currentTarget.setAttribute('aria-expanded', String(open));
});

const dropZone = $('dropZone');
const fileInput = $('fileInput');
dropZone.addEventListener('click', () => fileInput.click());
dropZone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); } });
fileInput.addEventListener('change', (e) => handleImportedFile(e.target.files?.[0]));
dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('is-drag'); });
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('is-drag'));
dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('is-drag');
  handleImportedFile(e.dataTransfer?.files?.[0]);
});

$('dlBvhBtn').addEventListener('click', () => {
  if (!state.clip) return;
  downloadBlob(exportBVH(state.showRig20 && state.rigClip ? state.rigClip : state.clip), `${state.presetId}.bvh`, 'text/plain');
});
$('dlJsonBtn').addEventListener('click', () => {
  if (!state.clip || state.clip.jointCount !== HUMAN_RIG_JOINT_COUNT) return;
  downloadBlob(JSON.stringify(exportAjianMotionJSON(state.clip), null, 2), `${state.presetId}.ajian.json`, 'application/json');
});
$('dlAuditBtn').addEventListener('click', () => {
  if (!state.audit) return;
  downloadBlob(JSON.stringify(state.audit, null, 2), `${state.presetId}.audit.json`, 'application/json');
});

window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  if (e.key === ' ') { e.preventDefault(); $('playBtn').click(); }
  else if (e.key === 'r' || e.key === 'R') { $('resetCamBtn').click(); }
  else {
    const map = { '1': 'sprint_curve', '2': 'walk_run_ramp', '3': 'greeting', '4': 'dialogue', '5': 'squat_bow', '6': 'sparse_7' };
    if (map[e.key]) selectPreset(map[e.key]);
  }
});

window.addEventListener('resize', drawOnce);
document.addEventListener('visibilitychange', () => {
  pageHidden = document.hidden;
  if (pageHidden) stopLoop();
  else startLoop();
});
window.addEventListener('pagehide', stopLoop);
window.addEventListener('pageshow', () => { pageHidden = false; startLoop(); });

// Boot!
if (state.showRig20) {
  $('rigToggleBtn').classList.add('is-on');
  $('rigToggleBtn').setAttribute('aria-pressed', 'true');
}
selectPreset(state.presetId);
startLoop();

// Tiny read-only debug handle for headless QA inspection
window.__vaektorMotionLab = Object.freeze({
  getState: () => ({
    presetId: state.presetId,
    backend: renderer?.kind,
    jointCount: state.clip?.jointCount,
    frameCount: state.clip?.frameCount,
    showRig20: state.showRig20,
    auditOk: state.audit?.ok,
    auditScore: state.audit?.score,
    time: state.time,
  }),
  selectPreset,
  setShowRig20: (v) => {
    state.showRig20 = Boolean(v);
    $('rigToggleBtn').classList.toggle('is-on', state.showRig20);
    $('rigToggleBtn').setAttribute('aria-pressed', String(state.showRig20));
    $('rigBadge').textContent = state.showRig20 ? '20-Bone X-Mirror' : `${state.clip.jointCount}-Joint`;
    drawOnce();
  },
  seek: (t) => { state.time = Math.max(0, Math.min(state.clip.duration, Number(t))); updateTransportUI(); drawOnce(); },
});
void J;
