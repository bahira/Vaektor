// Pure FP64 SE(3) rigid-body operations on [qw, qx, qy, qz, tx, ty, tz].
import { exp, log } from '../release/index.mjs';

export const IDENTITY_POSE = Object.freeze([1, 0, 0, 0, 0, 0, 0]);

export function normalizeQuat(q) {
  const mag = Math.max(Math.abs(q[0]), Math.abs(q[1]), Math.abs(q[2]), Math.abs(q[3]));
  if (!(mag > 0) || !Number.isFinite(mag)) throw new RangeError('Zero or nonfinite quaternion');
  const w = q[0] / mag, x = q[1] / mag, y = q[2] / mag, z = q[3] / mag;
  const n = Math.hypot(w, x, y, z);
  return Float64Array.of(w / n, x / n, y / n, z / n);
}

export function quatToTwist(q) {
  const uq = normalizeQuat(q);
  let w = uq[0], x = uq[1], y = uq[2], z = uq[3];
  if (w < 0 || (w === 0 && (x < 0 || (x === 0 && (y < 0 || (y === 0 && z < 0)))))) {
    w = -w; x = -x; y = -y; z = -z;
  }
  const v = Math.hypot(x, y, z);
  if (v < 1e-12) return Float64Array.of(0, 0, 0);
  const k = (2 * Math.atan2(v, w)) / v;
  return Float64Array.of(x * k, y * k, z * k);
}

export function rotateVector(q, v) {
  const w = q[0], x = q[1], y = q[2], z = q[3];
  const vx = v[0], vy = v[1], vz = v[2];
  const cx = y * vz - z * vy;
  const cy = z * vx - x * vz;
  const cz = x * vy - y * vx;
  return Float64Array.of(
    vx + 2 * (w * cx + (y * cz - z * cy)),
    vy + 2 * (w * cy + (z * cx - x * cz)),
    vz + 2 * (w * cz + (x * cy - y * cx))
  );
}

export function transformPoint(pose, p) {
  const r = rotateVector(pose, p);
  return Float64Array.of(r[0] + pose[4], r[1] + pose[5], r[2] + pose[6]);
}

export function invert(pose) {
  const uq = normalizeQuat(pose);
  const iw = uq[0], ix = -uq[1], iy = -uq[2], iz = -uq[3];
  const rt = rotateVector([iw, ix, iy, iz], [pose[4], pose[5], pose[6]]);
  return Float64Array.of(iw, ix, iy, iz, -rt[0], -rt[1], -rt[2]);
}

export function compose(a, b) {
  const aw = a[0], ax = a[1], ay = a[2], az = a[3];
  const bw = b[0], bx = b[1], by = b[2], bz = b[3];
  const rt = rotateVector(a, [b[4], b[5], b[6]]);
  return Float64Array.of(
    aw * bw - ax * bx - ay * by - az * bz,
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    a[4] + rt[0],
    a[5] + rt[1],
    a[6] + rt[2]
  );
}

export function relative(a, b) {
  return compose(invert(a), b);
}

export function interpolate(a, b, t) {
  const rel = relative(a, b);
  const twist = log(rel);
  const scaled = Float64Array.of(
    twist[0] * t, twist[1] * t, twist[2] * t,
    twist[3] * t, twist[4] * t, twist[5] * t
  );
  return compose(a, exp(scaled));
}

export function geodesicDistance(a, b, rotWeight = 1.0) {
  const rel = relative(a, b);
  const twist = log(rel);
  const rotNorm = Math.hypot(twist[3], twist[4], twist[5]);
  const dx = b[4] - a[4], dy = b[5] - a[5], dz = b[6] - a[6];
  return Math.hypot(dx, dy, dz) + rotWeight * rotNorm;
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export function canonicalQuat(q) {
  const uq = normalizeQuat(q);
  let w = uq[0], x = uq[1], y = uq[2], z = uq[3];
  if (w < 0 || (w === 0 && (x < 0 || (x === 0 && (y < 0 || (y === 0 && z < 0)))))) {
    w = -w; x = -x; y = -y; z = -z;
  }
  return Float64Array.of(w === 0 ? 0 : w, x === 0 ? 0 : x, y === 0 ? 0 : y, z === 0 ? 0 : z);
}

export function poseToMatrix4(pose, rowMajor = false) {
  const uq = canonicalQuat(pose);
  const w = uq[0], x = uq[1], y = uq[2], z = uq[3];
  const tx = pose[4], ty = pose[5], tz = pose[6];
  const xx = x * x, yy = y * y, zz = z * z;
  const xy = x * y, xz = x * z, yz = y * z;
  const wx = w * x, wy = w * y, wz = w * z;

  const r00 = 1 - 2 * (yy + zz), r01 = 2 * (xy - wz),     r02 = 2 * (xz + wy);
  const r10 = 2 * (xy + wz),     r11 = 1 - 2 * (xx + zz), r12 = 2 * (yz - wx);
  const r20 = 2 * (xz - wy),     r21 = 2 * (yz + wx),     r22 = 1 - 2 * (xx + yy);

  if (rowMajor) {
    return Float64Array.of(
      r00, r01, r02, tx,
      r10, r11, r12, ty,
      r20, r21, r22, tz,
      0,   0,   0,   1
    );
  }
  // Column-major (WebGL / Three.js / glTF)
  return Float64Array.of(
    r00, r10, r20, 0,
    r01, r11, r21, 0,
    r02, r12, r22, 0,
    tx,  ty,  tz,  1
  );
}

export function matrix4ToPose(m, rowMajor = false) {
  if (!m || m.length !== 16) {
    throw new RangeError('matrix4: expected 16 finite numbers');
  }
  for (let i = 0; i < 16; i++) {
    if (typeof m[i] !== 'number' || !Number.isFinite(m[i])) {
      throw new RangeError(`matrix4[${i}]: expected finite number`);
    }
  }
  let r00, r01, r02, tx, r10, r11, r12, ty, r20, r21, r22, tz;
  if (rowMajor) {
    r00 = m[0]; r01 = m[1]; r02 = m[2];  tx = m[3];
    r10 = m[4]; r11 = m[5]; r12 = m[6];  ty = m[7];
    r20 = m[8]; r21 = m[9]; r22 = m[10]; tz = m[11];
  } else {
    r00 = m[0]; r01 = m[4]; r02 = m[8];  tx = m[12];
    r10 = m[1]; r11 = m[5]; r12 = m[9];  ty = m[13];
    r20 = m[2]; r21 = m[6]; r22 = m[10]; tz = m[14];
  }

  // Validate SO(3) orthogonality (R^T R == I) and properness (det(R) == +1)
  const g00 = r00 * r00 + r10 * r10 + r20 * r20;
  const g11 = r01 * r01 + r11 * r11 + r21 * r21;
  const g22 = r02 * r02 + r12 * r12 + r22 * r22;
  const g01 = r00 * r01 + r10 * r11 + r20 * r21;
  const g02 = r00 * r02 + r10 * r12 + r20 * r22;
  const g12 = r01 * r02 + r11 * r12 + r21 * r22;
  const orthoErr = Math.max(
    Math.abs(g00 - 1), Math.abs(g11 - 1), Math.abs(g22 - 1),
    Math.abs(g01), Math.abs(g02), Math.abs(g12)
  );
  const det =
    r00 * (r11 * r22 - r12 * r21) -
    r01 * (r10 * r22 - r12 * r20) +
    r02 * (r10 * r21 - r11 * r20);
  if (orthoErr >= 1e-3 || det <= 0.5) {
    throw new RangeError(
      `Invalid rotation matrix: orthoErr=${orthoErr.toExponential(2)}, det=${det.toFixed(4)} (expected SO(3) with det=+1 and |R^T R - I| < 1e-3)`
    );
  }

  // Shepperd's 4-branch numerically stable quaternion extraction
  const trace = r00 + r11 + r22;
  let w, x, y, z;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1.0);
    w = 0.25 / s;
    x = (r21 - r12) * s;
    y = (r02 - r20) * s;
    z = (r10 - r01) * s;
  } else if (r00 > r11 && r00 > r22) {
    const s = 2.0 * Math.sqrt(1.0 + r00 - r11 - r22);
    w = (r21 - r12) / s;
    x = 0.25 * s;
    y = (r01 + r10) / s;
    z = (r02 + r20) / s;
  } else if (r11 > r22) {
    const s = 2.0 * Math.sqrt(1.0 + r11 - r00 - r22);
    w = (r02 - r20) / s;
    x = (r01 + r10) / s;
    y = 0.25 * s;
    z = (r12 + r21) / s;
  } else {
    const s = 2.0 * Math.sqrt(1.0 + r22 - r00 - r11);
    w = (r10 - r01) / s;
    x = (r02 + r20) / s;
    y = (r12 + r21) / s;
    z = 0.25 * s;
  }
  const cq = canonicalQuat([w, x, y, z]);
  return Float64Array.of(cq[0], cq[1], cq[2], cq[3], tx, ty, tz);
}

export function eulerToQuat(angles, { order = 'XYZ', degrees = false } = {}) {
  const k = degrees ? DEG2RAD : 1;
  const ax = angles[0] * k * 0.5;
  const ay = angles[1] * k * 0.5;
  const az = angles[2] * k * 0.5;
  const cx = Math.cos(ax), sx = Math.sin(ax);
  const cy = Math.cos(ay), sy = Math.sin(ay);
  const cz = Math.cos(az), sz = Math.sin(az);

  let w, x, y, z;
  if (order === 'XYZ') {
    // Intrinsic XYZ (Three.js default: R = Rx * Ry * Rz)
    w = cx * cy * cz - sx * sy * sz;
    x = sx * cy * cz + cx * sy * sz;
    y = cx * sy * cz - sx * cy * sz;
    z = cx * cy * sz + sx * sy * cz;
  } else if (order === 'ZYX') {
    // Extrinsic XYZ / ROS RPY (R = Rz * Ry * Rx)
    w = cx * cy * cz + sx * sy * sz;
    x = sx * cy * cz - cx * sy * sz;
    y = cx * sy * cz + sx * cy * sz;
    z = cx * cy * sz - sx * sy * cz;
  } else {
    throw new RangeError(`Unsupported Euler order "${order}" (expected "XYZ" or "ZYX")`);
  }
  return canonicalQuat([w, x, y, z]);
}

export function quatToEuler(q, { order = 'XYZ', degrees = false } = {}) {
  const uq = canonicalQuat(q);
  const w = uq[0], x = uq[1], y = uq[2], z = uq[3];
  const r00 = 1 - 2 * (y * y + z * z), r01 = 2 * (x * y - w * z), r02 = 2 * (x * z + w * y);
  const r10 = 2 * (x * y + w * z),     r11 = 1 - 2 * (x * x + z * z), r12 = 2 * (y * z - w * x);
  const r20 = 2 * (x * z - w * y),     r21 = 2 * (y * z + w * x),     r22 = 1 - 2 * (x * x + y * y);

  let ex, ey, ez;
  if (order === 'XYZ') {
    const s = Math.max(-1, Math.min(1, r02));
    ey = Math.asin(s);
    if (Math.abs(s) < 1 - 1e-12) {
      ex = Math.atan2(-r12, r22);
      ez = Math.atan2(-r01, r00);
    } else {
      ex = Math.atan2(r21, r11);
      ez = 0;
    }
  } else if (order === 'ZYX') {
    const s = Math.max(-1, Math.min(1, -r20));
    ey = Math.asin(s);
    if (Math.abs(s) < 1 - 1e-12) {
      ex = Math.atan2(r21, r22);
      ez = Math.atan2(r10, r00);
    } else {
      ex = Math.atan2(-r12, r11);
      ez = 0;
    }
  } else {
    throw new RangeError(`Unsupported Euler order "${order}" (expected "XYZ" or "ZYX")`);
  }
  const k = degrees ? RAD2DEG : 1;
  return Float64Array.of(ex * k, ey * k, ez * k);
}

export function axisAngleToQuat(axis, angle, degrees = false) {
  const n = Math.hypot(axis[0], axis[1], axis[2]);
  if (!(n > 0) || !Number.isFinite(n)) {
    throw new RangeError('axisAngle: axis must be non-zero and finite');
  }
  if (typeof angle !== 'number' || !Number.isFinite(angle)) {
    throw new RangeError('axisAngle: angle must be a finite number');
  }
  const half = (degrees ? angle * DEG2RAD : angle) * 0.5;
  const s = Math.sin(half) / n;
  return canonicalQuat([Math.cos(half), axis[0] * s, axis[1] * s, axis[2] * s]);
}

export function quatToAxisAngle(q, degrees = false) {
  const uq = canonicalQuat(q);
  const w = uq[0], x = uq[1], y = uq[2], z = uq[3];
  const v = Math.hypot(x, y, z);
  if (v < 1e-12) {
    return { axis: [1, 0, 0], angle: 0 };
  }
  const rad = 2 * Math.atan2(v, w);
  return {
    axis: [x / v, y / v, z / v],
    angle: degrees ? rad * RAD2DEG : rad,
  };
}

export function xyzwToPose(qXyzw, t = [0, 0, 0]) {
  const cq = canonicalQuat([qXyzw[3], qXyzw[0], qXyzw[1], qXyzw[2]]);
  return Float64Array.of(cq[0], cq[1], cq[2], cq[3], t[0], t[1], t[2]);
}

export function poseToXyzw(pose) {
  const cq = canonicalQuat(pose);
  return {
    quaternion: [cq[1], cq[2], cq[3], cq[0]],
    translation: [pose[4], pose[5], pose[6]],
  };
}

