// #1: SE(3) Cubic Cumulative B-Spline Trajectory (Kim-Kim-Shin formulation).
// Provides C^2-continuous rigid-body trajectories directly on SE(3) with zero gimbal lock.
import { exp, log } from '../release/index.mjs';
import { compose, relative, canonicalQuat } from './se3-ops.mjs';

function scaleTwist(xi, s) {
  return Float64Array.of(xi[0] * s, xi[1] * s, xi[2] * s, xi[3] * s, xi[4] * s, xi[5] * s);
}

function normPose(p) {
  const q = canonicalQuat(p);
  return Float64Array.of(q[0], q[1], q[2], q[3], p[4], p[5], p[6]);
}

function cumulativeBasis(t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    (5 + 3 * t - 3 * t2 + t3) / 6,
    (1 + 3 * t + 3 * t2 - 2 * t3) / 6,
    t3 / 6,
  ];
}

// Evaluates clamped cubic cumulative B-spline at normalized parameter u in [0, numSegments].
// Requires at least 2 poses; duplicates endpoints automatically for exact endpoint interpolation.
export function evalSE3Spline(poses, u) {
  if (!Array.isArray(poses) || poses.length < 2) {
    throw new RangeError('evalSE3Spline: expected at least 2 control poses');
  }
  const n = poses.length;
  const maxU = n - 1;
  const uc = Math.max(0, Math.min(maxU, u));
  if (uc === 0) return normPose(poses[0]);
  if (uc === maxU) return normPose(poses[n - 1]);

  // Phantom-clamped endpoints ensure exact interpolation at u=0 and u=n-1.
  const get = (idx) => poses[Math.max(0, Math.min(n - 1, idx))];
  const seg = Math.min(n - 2, Math.floor(uc));
  const t = uc - seg;

  const p0 = get(seg - 1);
  const p1 = get(seg);
  const p2 = get(seg + 1);
  const p3 = get(seg + 2);

  const om1 = log(relative(p0, p1));
  const om2 = log(relative(p1, p2));
  const om3 = log(relative(p2, p3));

  const [b1, b2, b3] = cumulativeBasis(t);
  let out = compose(normPose(p0), exp(scaleTwist(om1, b1)));
  out = compose(out, exp(scaleTwist(om2, b2)));
  out = compose(out, exp(scaleTwist(om3, b3)));
  return normPose(out);
}

// Evaluates uniform samples along the entire SE(3) spline.
export function sampleSE3Spline(poses, samplesPerSegment = 16) {
  if (!Array.isArray(poses) || poses.length < 2) {
    throw new RangeError('sampleSE3Spline: expected at least 2 control poses');
  }
  const steps = Math.max(1, Math.floor(samplesPerSegment));
  const total = (poses.length - 1) * steps;
  const out = [];
  for (let i = 0; i <= total; i++) {
    out.push(evalSE3Spline(poses, i / steps));
  }
  return out;
}

// Computes body-frame spatial velocity twist [v; omega] via centered Lie difference.
export function splineVelocityTwist(poses, u, dt = 1e-4) {
  const maxU = poses.length - 1;
  const u0 = Math.max(0, u - dt);
  const u1 = Math.min(maxU, u + dt);
  const span = u1 - u0;
  if (!(span > 0)) return Float64Array.of(0, 0, 0, 0, 0, 0);
  const T0 = evalSE3Spline(poses, u0);
  const T1 = evalSE3Spline(poses, u1);
  const xi = log(relative(T0, T1));
  return scaleTwist(xi, 1 / span);
}
