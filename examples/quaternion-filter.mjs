// S^3 geodesic filter: an attitude filter that lives on the unit quaternion
// manifold. Adapted from the "drone IMU quaternion S^3 AR(2)" idea in the XENO
// wild demo (XENO-2765 usecases/xeno_wild/wild3.c), but instead of a linear
// per-component AR(2) predictor it uses the geodesic exponential/logarithm of
// the SE(3) engine:
//
//   predict: q <- q * exp(omega * dt)
//   error:   e <- log(q_pred^-1 * q_meas)          (rotation vector, rad)
//   update:  q <- q_pred * exp(kp * e)
//            omega <- omega + ki * e / dt
//   heal:    if |e| > threshold the measurement is an outlier: keep q_pred
//
// Quaternions use the w,x,y,z layout and the double cover is handled
// explicitly (q and -q are the same attitude).

import {exp, log} from '../release/index.mjs';

const expRot = phi => {
  const pose = exp(Float64Array.of(0, 0, 0, phi[0], phi[1], phi[2]));
  return [pose[0], pose[1], pose[2], pose[3]];
};
const logRot = q => {
  const twist = log(Float64Array.of(q[0], q[1], q[2], q[3], 0, 0, 0));
  return [twist[3], twist[4], twist[5]];
};
const qmul = (a, b) => [
  a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
  a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
  a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
];
const qnormalize = q => {
  const n = Math.hypot(q[0], q[1], q[2], q[3]);
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
};
const qdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
export const angleBetween = (a, b) =>
  2 * Math.acos(Math.min(1, Math.abs(qdot(a, b)))) * 180 / Math.PI;

export function createFilter({dt, kp = 0.4, ki = 0.2, outlierThreshold = 0.6} = {}) {
  if (!(dt > 0)) throw new RangeError('dt must be positive');
  let q = [1, 0, 0, 0];
  let omega = [0, 0, 0];
  let healed = 0, steps = 0;
  return {
    get quaternion() { return q.slice(); },
    get omega() { return omega.slice(); },
    get healed() { return healed; },
    get steps() { return steps; },
    step(measurement) {
      let meas = qnormalize(measurement);
      if (qdot(q, meas) < 0) meas = meas.map(v => -v);          // double cover
      const qPred = qnormalize(qmul(q, expRot(omega.map(w => w * dt))));
      const error = logRot(qmul([qPred[0], -qPred[1], -qPred[2], -qPred[3]], meas));
      const magnitude = Math.hypot(...error);
      if (magnitude > outlierThreshold) {
        q = qPred;                                             // heal: trust the prediction
        healed++;
      } else {
        q = qnormalize(qmul(qPred, expRot(error.map(e => kp * e))));
        omega = omega.map((w, i) => w + ki * error[i] / dt);
      }
      steps++;
      return q;
    },
  };
}

// Deterministic synthetic IMU stream: smooth true motion, noisy measurements, spikes.
export function syntheticStream({steps = 2000, dt = 0.01, noise = 0.03, spikeEvery = 250, spikeAngle = 1.5, seed = 12345} = {}) {
  let state = seed >>> 0;
  const rand = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  const gauss = () => {
    const u = rand() + 1e-12, v = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const truth = [], measurements = [];
  let q = [1, 0, 0, 0];
  let spikes = 0;
  for (let i = 0; i < steps; i++) {
    const t = i * dt;
    const omegaTrue = [Math.sin(0.7 * t), 1.1, 0.5 * Math.cos(0.4 * t)];
    q = qnormalize(qmul(q, expRot(omegaTrue.map(w => w * dt))));
    truth.push(q.slice());
    const sigma = (i % spikeEvery === spikeEvery - 1) ? spikeAngle : noise;
    if (sigma === spikeAngle) spikes++;
    const noisy = qmul(q, expRot([gauss() * sigma, gauss() * sigma, gauss() * sigma]));
    measurements.push(qnormalize(noisy));
  }
  return {truth, measurements, spikes, dt};
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  const {truth, measurements, spikes, dt} = syntheticStream();
  const filter = createFilter({dt});
  const filtered = measurements.map(m => filter.step(m));
  const rms = list => Math.sqrt(list.reduce((s, v) => s + v * v, 0) / list.length);
  const raw = rms(truth.map((q, i) => angleBetween(q, measurements[i])));
  const out = rms(truth.map((q, i) => angleBetween(q, filtered[i])));
  const final = angleBetween(truth[truth.length - 1], filtered[filtered.length - 1]);
  console.log(JSON.stringify({
    steps: truth.length, spikes, healed: filter.healed,
    rmsMeasurementDeg: +raw.toFixed(4), rmsFilteredDeg: +out.toFixed(4),
    improvement: +(raw / out).toFixed(2) + 'x', finalErrorDeg: +final.toFixed(4),
  }));
}
