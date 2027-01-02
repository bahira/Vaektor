// VÆKTOR SE(3) Camera Director & CinemaScope Cutscene Engine (zero deps, zero DOM, verbatim browser).
// Exact FP64 SE(3) exp/log/compose/inverse built in; pass opts.exp / opts.log to delegate to vaektor.wasm.
// Conventions: pose = [qw, qx, qy, qz, tx, ty, tz] (scalar-first unit quat); twist = [rho3, phi3].

function canonicalQuat(q) {
  let w = q[0], x = q[1], y = q[2], z = q[3];
  const n = Math.hypot(w, x, y, z);
  if (!(n > 1e-15) || !Number.isFinite(n)) return [1, 0, 0, 0];
  w /= n; x /= n; y /= n; z /= n;
  if (w < 0 || (w === 0 && (x < 0 || (x === 0 && (y < 0 || (y === 0 && z < 0)))))) {
    w = -w; x = -x; y = -y; z = -z;
  }
  return [w === 0 ? 0 : w, x === 0 ? 0 : x, y === 0 ? 0 : y, z === 0 ? 0 : z];
}

function rotateVec(q, v) {
  const w = q[0], x = q[1], y = q[2], z = q[3];
  const vx = v[0], vy = v[1], vz = v[2];
  const tx = 2 * (y * vz - z * vy);
  const ty = 2 * (z * vx - x * vz);
  const tz = 2 * (x * vy - y * vx);
  return [
    vx + w * tx + (y * tz - z * ty),
    vy + w * ty + (z * tx - x * tz),
    vz + w * tz + (x * ty - y * tx),
  ];
}

function normPose(p) {
  const q = canonicalQuat(p);
  return Float64Array.of(q[0], q[1], q[2], q[3], p[4], p[5], p[6]);
}

function composePose(a, b) {
  const aw = a[0], ax = a[1], ay = a[2], az = a[3];
  const bw = b[0], bx = b[1], by = b[2], bz = b[3];
  const qw = aw * bw - ax * bx - ay * by - az * bz;
  const qx = aw * bx + ax * bw + ay * bz - az * by;
  const qy = aw * by - ax * bz + ay * bw + az * bx;
  const qz = aw * bz + ax * by - ay * bx + az * bw;
  const r = rotateVec(a, [b[4], b[5], b[6]]);
  const cq = canonicalQuat([qw, qx, qy, qz]);
  return Float64Array.of(cq[0], cq[1], cq[2], cq[3], a[4] + r[0], a[5] + r[1], a[6] + r[2]);
}

function inversePose(p) {
  const cw = p[0], cx = -p[1], cy = -p[2], cz = -p[3];
  const r = rotateVec([cw, cx, cy, cz], [-p[4], -p[5], -p[6]]);
  const cq = canonicalQuat([cw, cx, cy, cz]);
  return Float64Array.of(cq[0], cq[1], cq[2], cq[3], r[0], r[1], r[2]);
}

function relativePose(a, b) {
  return composePose(inversePose(a), b);
}

function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

// Built-in exact FP64 SE(3) exp(twist[6]) -> pose[7] matching vaektor.wasm
function builtinExp(twist) {
  const rx = twist[0], ry = twist[1], rz = twist[2];
  const px = twist[3], py = twist[4], pz = twist[5];
  const th2 = px * px + py * py + pz * pz;
  const th = Math.sqrt(th2);
  let qw, qx, qy, qz, A, B, C;
  if (th < 1e-7) {
    const s = 0.5 - th2 / 48 + (th2 * th2) / 3840;
    qw = 1 - th2 / 8 + (th2 * th2) / 384;
    qx = px * s; qy = py * s; qz = pz * s;
    A = 1 - th2 / 6 + (th2 * th2) / 120;
    B = 0.5 - th2 / 24 + (th2 * th2) / 720;
    C = 1 / 6 - th2 / 120 + (th2 * th2) / 5040;
  } else {
    const half = th * 0.5;
    const sh = Math.sin(half);
    qw = Math.cos(half);
    const inv = sh / th;
    qx = px * inv; qy = py * inv; qz = pz * inv;
    A = Math.sin(th) / th;
    B = (1 - Math.cos(th)) / th2;
    C = (1 - A) / th2;
  }
  const wxr = cross3([px, py, pz], [rx, ry, rz]);
  const wxwxr = cross3([px, py, pz], wxr);
  const tx = rx + B * wxr[0] + C * wxwxr[0];
  const ty = ry + B * wxr[1] + C * wxwxr[1];
  const tz = rz + B * wxr[2] + C * wxwxr[2];
  const cq = canonicalQuat([qw, qx, qy, qz]);
  return Float64Array.of(cq[0], cq[1], cq[2], cq[3], tx, ty, tz);
}

// Built-in exact FP64 SE(3) log(pose[7]) -> twist[6] matching vaektor.wasm
function builtinLog(pose) {
  const q = canonicalQuat(pose);
  const w = q[0], x = q[1], y = q[2], z = q[3];
  const tx = pose[4], ty = pose[5], tz = pose[6];
  const v = Math.hypot(x, y, z);
  const th = 2 * Math.atan2(v, w);
  let px = 0, py = 0, pz = 0;
  if (v < 1e-8) {
    const k = 2 - (v * v) / 3;
    px = x * k; py = y * k; pz = z * k;
  } else {
    const k = th / v;
    px = x * k; py = y * k; pz = z * k;
  }
  const th2 = th * th;
  let invC;
  if (th < 1e-5) {
    invC = 1 / 12 + th2 / 720 + (th2 * th2) / 30240;
  } else {
    const half = th * 0.5;
    invC = (1 - (th * Math.cos(half)) / (2 * Math.sin(half))) / th2;
  }
  const wxt = cross3([px, py, pz], [tx, ty, tz]);
  const wxwxt = cross3([px, py, pz], wxt);
  const rx = tx - 0.5 * wxt[0] + invC * wxwxt[0];
  const ry = ty - 0.5 * wxt[1] + invC * wxwxt[1];
  const rz = tz - 0.5 * wxt[2] + invC * wxwxt[2];
  return Float64Array.of(rx, ry, rz, px, py, pz);
}

function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / Math.max(1e-12, b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * Builds a canonical camera SE(3) pose [qw, qx, qy, qz, tx, ty, tz] matching WebGL/Three.js (-Z forward, +Y up).
 * Automatically picks an orthonormal fallback up vector when viewing straight up/down (|up x z| < 1e-8).
 */
export function lookAtPose(pos, target, up = [0, 1, 0]) {
  let zx = pos[0] - target[0];
  let zy = pos[1] - target[1];
  let zz = pos[2] - target[2];
  let zl = Math.hypot(zx, zy, zz);
  if (!(zl > 1e-12) || !Number.isFinite(zl)) {
    zx = 0; zy = 0; zz = 1; zl = 1;
  }
  zx /= zl; zy /= zl; zz /= zl;

  let ux = up[0], uy = up[1], uz = up[2];
  let xAxis = cross3([ux, uy, uz], [zx, zy, zz]);
  let xl = Math.hypot(xAxis[0], xAxis[1], xAxis[2]);
  if (xl < 1e-8) {
    // Collinear up vector guard (e.g., zenith/nadir shots)
    const fallback = Math.abs(zz) < 0.9 ? [0, 0, -1] : [1, 0, 0];
    xAxis = cross3(fallback, [zx, zy, zz]);
    xl = Math.hypot(xAxis[0], xAxis[1], xAxis[2]) || 1;
  }
  const xx = xAxis[0] / xl, xy = xAxis[1] / xl, xz = xAxis[2] / xl;
  const yAxis = cross3([zx, zy, zz], [xx, xy, xz]);
  const yx = yAxis[0], yy = yAxis[1], yz = yAxis[2];

  const m00 = xx, m01 = yx, m02 = zx;
  const m10 = xy, m11 = yy, m12 = zy;
  const m20 = xz, m21 = yz, m22 = zz;
  const trace = m00 + m11 + m22;
  let qw, qx, qy, qz;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1.0);
    qw = 0.25 / s; qx = (m21 - m12) * s; qy = (m02 - m20) * s; qz = (m10 - m01) * s;
  } else if (m00 > m11 && m00 > m22) {
    const s = 2.0 * Math.sqrt(1.0 + m00 - m11 - m22);
    qw = (m21 - m12) / s; qx = 0.25 * s; qy = (m01 + m10) / s; qz = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = 2.0 * Math.sqrt(1.0 + m11 - m00 - m22);
    qw = (m02 - m20) / s; qx = (m01 + m10) / s; qy = 0.25 * s; qz = (m12 + m21) / s;
  } else {
    const s = 2.0 * Math.sqrt(1.0 + m22 - m00 - m11);
    qw = (m10 - m01) / s; qx = (m02 + m20) / s; qy = (m12 + m21) / s; qz = 0.25 * s;
  }
  const q = canonicalQuat([qw, qx, qy, qz]);
  return Float64Array.of(q[0], q[1], q[2], q[3], pos[0], pos[1], pos[2]);
}

/**
 * Builds an orbital camera SE(3) pose around `center` at spherical (radius, azimuth, elevation) radians.
 */
export function orbitCameraPose(center, radius, azimuth, elevation = 0.35, up = [0, 1, 0]) {
  const cLat = Math.cos(elevation);
  const pos = [
    center[0] + radius * cLat * Math.sin(azimuth),
    center[1] + radius * Math.sin(elevation),
    center[2] + radius * cLat * Math.cos(azimuth),
  ];
  return lookAtPose(pos, center, up);
}

/**
 * Kim-Kim-Shin C² cumulative cubic B-spline on SE(3) with phantom-clamped endpoints.
 * Parameter u in [0, poses.length - 1]. Pass opts.exp / opts.log to accelerate via vaektor.wasm.
 */
export function evalSE3CameraSpline(poses, u, opts = {}) {
  const n = poses.length;
  if (n < 1) throw new RangeError('evalSE3CameraSpline requires at least 1 pose');
  if (n === 1) return normPose(poses[0]);
  const maxU = n - 1;
  const uc = Math.max(0, Math.min(maxU, u));
  if (uc === 0) return normPose(poses[0]);
  if (uc === maxU) return normPose(poses[n - 1]);

  const expFn = typeof opts.exp === 'function' ? opts.exp : builtinExp;
  const logFn = typeof opts.log === 'function' ? opts.log : builtinLog;

  const get = (idx) => poses[Math.max(0, Math.min(n - 1, idx))];
  const seg = Math.min(n - 2, Math.floor(uc));
  const t = uc - seg;
  const t2 = t * t;
  const t3 = t2 * t;
  const b1 = (5 + 3 * t - 3 * t2 + t3) / 6;
  const b2 = (1 + 3 * t + 3 * t2 - 2 * t3) / 6;
  const b3 = t3 / 6;

  const p0 = get(seg - 1);
  const p1 = get(seg);
  const p2 = get(seg + 1);
  const p3 = get(seg + 2);

  const om1 = logFn(relativePose(p0, p1));
  const om2 = logFn(relativePose(p1, p2));
  const om3 = logFn(relativePose(p2, p3));

  const scaleExp = (xi, s) => expFn(Float64Array.of(
    xi[0] * s, xi[1] * s, xi[2] * s, xi[3] * s, xi[4] * s, xi[5] * s
  ));

  let out = composePose(normPose(p0), scaleExp(om1, b1));
  out = composePose(out, scaleExp(om2, b2));
  out = composePose(out, scaleExp(om3, b3));
  return normPose(out);
}

/**
 * Normalizes a multi-shot CinemaScope track definition for evalCutsceneDirector().
 */
export function createShotTrack(shots = []) {
  if (!Array.isArray(shots) || shots.length === 0) {
    throw new RangeError('createShotTrack requires a non-empty array of shots');
  }
  let cursor = 0;
  const normalized = shots.map((s, idx) => {
    const start = s.start !== undefined ? Number(s.start) : cursor;
    const end = s.end !== undefined ? Number(s.end) : start + Number(s.duration ?? 4.0);
    if (!(end > start)) throw new RangeError(`Shot ${s.id ?? idx}: end (${end}) must exceed start (${start})`);
    cursor = Math.max(cursor, end);

    let poses = [];
    let keyframes = null;
    if (Array.isArray(s.keyframes) && s.keyframes.length > 0) {
      keyframes = s.keyframes.map((k) => ({
        eye: [k.eye[0], k.eye[1], k.eye[2]],
        target: [k.target[0], k.target[1], k.target[2]],
        up: k.up ? [k.up[0], k.up[1], k.up[2]] : [0, 1, 0],
      }));
      poses = keyframes.map((k) => lookAtPose(k.eye, k.target, k.up));
    } else if (Array.isArray(s.poses) && s.poses.length > 0) {
      poses = s.poses.map((p) => normPose(p));
    } else {
      poses = [lookAtPose([0, 4, 10], [0, 1.5, 0])];
    }

    return {
      id: s.id ?? idx + 1,
      start,
      end,
      label: s.label ?? '',
      subtitle: s.subtitle ?? '',
      ease: s.ease === 'linear' ? 'linear' : 'smoothstep',
      fov: s.fov ?? 46,
      tint: s.tint ?? null,
      tintMix: s.tintMix ?? 0,
      letterbox: s.letterbox !== false,
      keyframes,
      poses,
    };
  });
  return { duration: cursor, shots: normalized };
}

/**
 * Evaluates a multi-shot CinemaScope SE(3) B-spline track at timestamp `t`.
 * Supports automatic portrait-aspect camera pullback around keyframe targets.
 */
export function evalCutsceneDirector(track, t, opts = {}) {
  const dur = track.duration;
  const clamped = Math.max(0, Math.min(dur, t));
  const finished = t >= dur;
  const isPortrait = Boolean(opts.isPortrait);
  const pullback = isPortrait ? (opts.portraitPullback ?? 1.38) : 1.0;

  let shotIndex = track.shots.length - 1;
  for (let i = 0; i < track.shots.length; i++) {
    if (clamped < track.shots[i].end || i === track.shots.length - 1) {
      shotIndex = i;
      break;
    }
  }
  const sh = track.shots[shotIndex];
  const rawLocal = (clamped - sh.start) / Math.max(1e-9, sh.end - sh.start);
  const localT = sh.ease === 'linear' ? Math.max(0, Math.min(1, rawLocal)) : smoothstep(0, 1, rawLocal);

  let poses = sh.poses;
  if (isPortrait && pullback !== 1.0 && sh.keyframes) {
    poses = sh.keyframes.map((k) => {
      const dx = (k.eye[0] - k.target[0]) * pullback;
      const dy = (k.eye[1] - k.target[1]) * (1 + (pullback - 1) * 0.55);
      const dz = (k.eye[2] - k.target[2]) * pullback;
      return lookAtPose([k.target[0] + dx, k.target[1] + dy, k.target[2] + dz], k.target, k.up);
    });
  }

  const u = localT * Math.max(0, poses.length - 1);
  const pose = evalSE3CameraSpline(poses, u, opts);
  const eye = [pose[4], pose[5], pose[6]];
  const forward = rotateVec(pose, [0, 0, -1]);
  const forwardLen = Math.hypot(forward[0], forward[1], forward[2]) || 1;

  return {
    active: !finished,
    finished,
    time: clamped,
    progress: dur > 0 ? clamped / dur : 1,
    shotId: sh.id,
    shotIndex,
    label: sh.label,
    subtitle: sh.subtitle,
    localT,
    pose: Array.from(pose),
    eye,
    forward: [forward[0] / forwardLen, forward[1] / forwardLen, forward[2] / forwardLen],
    fov: sh.fov,
    tint: sh.tint,
    tintMix: sh.tintMix,
    letterbox: sh.letterbox,
  };
}

/**
 * Smooth center-corridor-biased 3rd-person / HD-2D follow camera with portrait scaling
 * and optional weighted cinematic override (e.g. Guardian Summon or Boss intro).
 */
export function computeFollowCamera(leaderPos, opts = {}) {
  const lx = leaderPos[0] ?? 0;
  const ly = leaderPos[1] ?? 0;
  const lz = leaderPos[2] ?? 0;
  const isPortrait = Boolean(opts.isPortrait);
  const dist = (opts.dist ?? 11.2) * (isPortrait ? (opts.portraitDistMul ?? 1.25) : 1.0);
  const elev = (opts.elev ?? 5.8) * (isPortrait ? (opts.portraitElevMul ?? 1.28) : 1.0);
  const lookY = opts.lookY ?? 1.4;
  const lookZ = opts.lookZ ?? -2.0;
  const corridorHW = opts.corridorHalfWidth ?? 18.0;

  const centerBias = corridorHW > 0 ? Math.max(0, 1 - Math.abs(lx) / corridorHW) : 0;
  const camX = lx * (1 - (opts.camCenterPull ?? 0.12) * centerBias);
  const lookX = lx * (1 - (opts.lookCenterPull ?? 0.24) * centerBias);

  let pos = [camX, ly + elev, lz + dist];
  let look = [lookX, ly + lookY, lz + lookZ];

  const ov = opts.override;
  if (ov && ov.pos && ov.look) {
    const w = Math.max(0, Math.min(1, ov.weight ?? 1));
    pos = [
      pos[0] + (ov.pos[0] - pos[0]) * w,
      pos[1] + (ov.pos[1] - pos[1]) * w,
      pos[2] + (ov.pos[2] - pos[2]) * w,
    ];
    look = [
      look[0] + (ov.look[0] - look[0]) * w,
      look[1] + (ov.look[1] - look[1]) * w,
      look[2] + (ov.look[2] - look[2]) * w,
    ];
  }

  return { pos, look, pose: Array.from(lookAtPose(pos, look)) };
}

/**
 * Computes vertical FOV (radians) for a Hitchcock/vertigo dolly zoom that keeps
 * apparent subject screen height constant as distance moves from initialDist to currentDist.
 */
export function computeDollyZoomFov(initialFovRad, initialDist, currentDist) {
  const f0 = Number(initialFovRad);
  const d0 = Number(initialDist);
  const d1 = Number(currentDist);
  if (!Number.isFinite(f0) || !Number.isFinite(d0) || !Number.isFinite(d1)) {
    return Number.isFinite(f0) ? Math.max(0.01, Math.min(Math.PI - 0.01, f0)) : 0.8;
  }
  const safeFov = Math.max(1e-4, Math.min(Math.PI - 1e-4, f0));
  const safeD0 = Math.max(1e-6, d0);
  const safeD1 = Math.max(1e-6, d1);
  const halfHeight = safeD0 * Math.tan(safeFov * 0.5);
  const fovRad = 2 * Math.atan(halfHeight / safeD1);
  return Math.max(0.01, Math.min(Math.PI - 0.01, fovRad));
}

/**
 * Offsets a camera look-at target onto a rule-of-thirds power point along right/up vectors.
 */
export function computeRuleOfThirdsOffset(targetPos, rightVec, upVec, dist, offset = 0.16) {
  const tx = Number(targetPos?.[0]) || 0;
  const ty = Number(targetPos?.[1]) || 0;
  const tz = Number(targetPos?.[2]) || 0;
  const d = Number.isFinite(Number(dist)) ? Number(dist) : 0;
  const off = Number.isFinite(Number(offset)) ? Number(offset) : 0.16;
  const scale = d * off;

  const rx0 = Number(rightVec?.[0]) || 0;
  const ry0 = Number(rightVec?.[1]) || 0;
  const rz0 = Number(rightVec?.[2]) || 0;
  const rLen = Math.hypot(rx0, ry0, rz0);
  const rx = rLen > 1e-12 ? rx0 / rLen : 0;
  const ry = rLen > 1e-12 ? ry0 / rLen : 0;
  const rz = rLen > 1e-12 ? rz0 / rLen : 0;

  const ux0 = Number(upVec?.[0]) || 0;
  const uy0 = Number(upVec?.[1]) || 0;
  const uz0 = Number(upVec?.[2]) || 0;
  const uLen = Math.hypot(ux0, uy0, uz0);
  const ux = uLen > 1e-12 ? ux0 / uLen : 0;
  const uy = uLen > 1e-12 ? uy0 / uLen : 0;
  const uz = uLen > 1e-12 ? uz0 / uLen : 0;

  return [
    tx + (rx + ux) * scale,
    ty + (ry + uy) * scale,
    tz + (rz + uz) * scale,
  ];
}

export { dot3, cross3, canonicalQuat, composePose, inversePose, relativePose };
