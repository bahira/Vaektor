// #7: Chasles' Theorem Screw-Axis Decomposition & Swept-Volume Geodesic Bound.
import { exp, log } from '../release/index.mjs';
import { toF64 } from './linalg.mjs';

function isPose(x) {
  return x && x.length === 7;
}

export function decomposeScrew(poseOrTwist) {
  const xi = isPose(poseOrTwist) ? log(toF64(poseOrTwist)) : toF64(poseOrTwist);
  if (!xi || xi.length !== 6) throw new RangeError('decomposeScrew: expected 6-twist or 7-pose');
  const rx = xi[0], ry = xi[1], rz = xi[2];
  const wx = xi[3], wy = xi[4], wz = xi[5];
  const theta = Math.hypot(wx, wy, wz);

  if (theta < 1e-12) {
    const transMag = Math.hypot(rx, ry, rz);
    if (transMag < 1e-12) {
      return {
        isIdentity: true,
        isPureTranslation: false,
        angleRad: 0,
        translationAlongAxis: 0,
        pitch: 0,
        axis: Float64Array.of(0, 0, 1),
        moment: Float64Array.of(0, 0, 0),
        pointOnAxis: Float64Array.of(0, 0, 0),
        twist: xi,
      };
    }
    return {
      isIdentity: false,
      isPureTranslation: true,
      angleRad: 0,
      translationAlongAxis: transMag,
      pitch: Infinity,
      axis: Float64Array.of(rx / transMag, ry / transMag, rz / transMag),
      moment: Float64Array.of(0, 0, 0),
      pointOnAxis: Float64Array.of(0, 0, 0),
      twist: xi,
    };
  }

  const ax = wx / theta, ay = wy / theta, az = wz / theta;
  // For exact rigid-body screw axis from pose or twist, translate rho to physical displacement t:
  const T = isPose(poseOrTwist) ? toF64(poseOrTwist) : exp(xi);
  const tx = T[4], ty = T[5], tz = T[6];

  // Translation along screw axis: d = s · t
  const d = ax * tx + ay * ty + az * tz;
  const pitch = d / theta;

  // Point on screw axis solving (I - R) q = t - d * s (closed form for rotation by theta around s)
  const ux = tx - d * ax, uy = ty - d * ay, uz = tz - d * az;
  const sCrossU_x = ay * uz - az * uy;
  const sCrossU_y = az * ux - ax * uz;
  const sCrossU_z = ax * uy - ay * ux;
  const halfCot = 0.5 / Math.tan(0.5 * theta);
  const qx = 0.5 * ux + halfCot * sCrossU_x;
  const qy = 0.5 * uy + halfCot * sCrossU_y;
  const qz = 0.5 * uz + halfCot * sCrossU_z;

  // Plücker moment m = q x s
  const mx = qy * az - qz * ay;
  const my = qz * ax - qx * az;
  const mz = qx * ay - qy * ax;

  return {
    isIdentity: false,
    isPureTranslation: false,
    angleRad: theta,
    translationAlongAxis: d,
    pitch,
    axis: Float64Array.of(ax, ay, az),
    moment: Float64Array.of(mx, my, mz),
    pointOnAxis: Float64Array.of(qx, qy, qz),
    twist: xi,
  };
}

export function composeScrew(screw) {
  const s = screw.axis;
  const sLen = Math.hypot(s[0], s[1], s[2]);
  if (!(sLen > 0)) throw new RangeError('composeScrew: zero axis');
  const ax = s[0] / sLen, ay = s[1] / sLen, az = s[2] / sLen;
  if (screw.isIdentity) return exp(Float64Array.of(0, 0, 0, 0, 0, 0));
  if (screw.isPureTranslation || Math.abs(screw.angleRad) < 1e-12) {
    const d = screw.translationAlongAxis ?? 0;
    return exp(Float64Array.of(ax * d, ay * d, az * d, 0, 0, 0));
  }
  const theta = screw.angleRad;
  const d = Number.isFinite(screw.translationAlongAxis) ? screw.translationAlongAxis : (screw.pitch ?? 0) * theta;
  const q = screw.pointOnAxis ?? [0, 0, 0];
  // Construct pure rotation around axis at origin, then conjugate by translation q: T = Tr(q) * R(s, theta) * Tr(d*s) * Tr(-q)
  const w = Math.cos(0.5 * theta);
  const sh = Math.sin(0.5 * theta);
  const x = ax * sh, y = ay * sh, z = az * sh;
  // Rotate (-q)
  const cx = y * (-q[2]) - z * (-q[1]);
  const cy = z * (-q[0]) - x * (-q[2]);
  const cz = x * (-q[1]) - y * (-q[0]);
  const rqx = -q[0] + 2 * (w * cx + (y * cz - z * cy));
  const rqy = -q[1] + 2 * (w * cy + (z * cx - x * cz));
  const rqz = -q[2] + 2 * (w * cz + (x * cy - y * cx));
  return Float64Array.of(w, x, y, z, q[0] + rqx + ax * d, q[1] + rqy + ay * d, q[2] + rqz + az * d);
}

// Conservative swept-volume bounding radius for continuous collision detection.
export function sweptBoundingRadius(poseOrTwist, bodyRadius = 0) {
  const sc = decomposeScrew(poseOrTwist);
  if (sc.isIdentity) return Math.max(0, bodyRadius);
  if (sc.isPureTranslation) return Math.max(0, bodyRadius) + Math.abs(sc.translationAlongAxis);
  const arm = Math.hypot(sc.pointOnAxis[0], sc.pointOnAxis[1], sc.pointOnAxis[2]) + Math.max(0, bodyRadius);
  const arc = arm * Math.min(2, 2 * Math.sin(0.5 * Math.min(Math.PI, sc.angleRad)));
  return Math.hypot(arc, sc.translationAlongAxis) + Math.max(0, bodyRadius);
}
