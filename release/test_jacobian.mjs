import assert from 'node:assert/strict';
import api, {exp, log, jacobian, jacobianInverse} from 'vaektor';
import {createRequire} from 'node:module';
assert.equal(createRequire(import.meta.url)('vaektor'), api);

const vec = (...values) => Float64Array.from(values);
const identity = () => Float64Array.from({length: 36}, (_, i) => (i % 7 === 0 ? 1 : 0));
function maxDiff(a, b) { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; }
function mul6(a, b) {
  const c = new Float64Array(36);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
    let s = 0; for (let k = 0; k < 6; k++) s += a[6 * i + k] * b[6 * k + j];
    c[6 * i + j] = s;
  }
  return c;
}
function hat(x) { return [0, -x[2], x[1], x[2], 0, -x[0], -x[1], x[0], 0]; }
function seriesJacobian(twist) {
  const A = hat(Array.from(twist.slice(3))), C = hat(Array.from(twist.slice(0, 3)));
  const ad = new Float64Array(36);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    ad[6 * i + j] = A[3 * i + j]; ad[6 * i + 3 + j] = C[3 * i + j]; ad[6 * (i + 3) + 3 + j] = A[3 * i + j];
  }
  let power = identity(), sum = identity(), fact = 1;
  for (let n = 1; n <= 80; n++) {
    power = mul6(power, ad);
    fact *= (n + 1);
    for (let i = 0; i < 36; i++) sum[i] += power[i] / fact;
  }
  return sum;
}
function qmul(q, r) {
  return [q[0]*r[0]-q[1]*r[1]-q[2]*r[2]-q[3]*r[3], q[0]*r[1]+q[1]*r[0]+q[2]*r[3]-q[3]*r[2],
          q[0]*r[2]-q[1]*r[3]+q[2]*r[0]+q[3]*r[1], q[0]*r[3]+q[1]*r[2]-q[2]*r[1]+q[3]*r[0]];
}
function qconj(q) { return [q[0], -q[1], -q[2], -q[3]]; }
function rot(q, v) {
  const [w, x, y, z] = q, cx = y*v[2]-z*v[1], cy = z*v[0]-x*v[2], cz = x*v[1]-y*v[0];
  return [v[0]+2*(w*cx+(y*cz-z*cy)), v[1]+2*(w*cy+(z*cx-x*cz)), v[2]+2*(w*cz+(x*cy-y*cx))];
}
function apply6(m, v) {
  const o = new Float64Array(6);
  for (let i = 0; i < 6; i++) { let s = 0; for (let j = 0; j < 6; j++) s += m[6 * i + j] * v[j]; o[i] = s; }
  return o;
}

const axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.3, -0.5, 0.7].map((v, _, a) => v / Math.hypot(...a))];
const angles = [0, 1e-12, 1e-6, 0.01, 0.05, 0.1, 0.5, 1, 2, Math.PI - 1e-6, Math.PI, 4, 2 * Math.PI - 0.01];
const rho = [0.3, -0.5, 0.7];
const twists = [];
for (const angle of angles) for (const axis of axes) twists.push(vec(...rho, ...axis.map(v => v * angle)));

for (const twist of twists) {
  const J = jacobian(twist);
  assert.ok(maxDiff(J, seriesJacobian(twist)) < 1e-11, 'series mismatch at ' + JSON.stringify(Array.from(twist)));
  const Ji = jacobianInverse(twist);
  // Near theta = 2*pi the matrix is nearly singular (entries ~ 1/theta^4), so the product loses ~1e-11.
  assert.ok(maxDiff(mul6(J, Ji), identity()) < 1e-9, 'J*J^-1 mismatch at ' + JSON.stringify(Array.from(twist)));
  const neg = Float64Array.from(twist, v => -v);
  assert.ok(maxDiff(jacobian(neg), seriesJacobian(neg)) < 1e-11, 'negative twist mismatch');
}
const zero = jacobian(vec(0, 0, 0, 0, 0, 0));
assert.ok(maxDiff(zero, identity()) < 1e-15, 'J(0) must be identity');

// exp(xi + eps*delta) = exp(xi) exp(eps * J_l(-xi) * delta) + O(eps^2)
let seed = 4242;
const rnd = () => { seed = (Math.imul(1664525, seed) + 1013904223) >>> 0; return seed / 2 ** 32 - 0.5; };
for (let t = 0; t < 12; t++) {
  const twist = vec(rnd(), rnd(), rnd(), rnd() * 3, rnd() * 3, rnd() * 3);
  const delta = vec(rnd(), rnd(), rnd(), rnd(), rnd(), rnd());
  const eps = 1e-6;
  const T1 = exp(twist), T2 = exp(Float64Array.from(twist, (v, i) => v + eps * delta[i]));
  const qc = qconj(Array.from(T1.slice(0, 4)));
  const r2 = rot(qc, T2.slice(4, 7)), tinv = rot(qc, [-T1[4], -T1[5], -T1[6]]);
  const rel = Float64Array.from([...qmul(qc, Array.from(T2.slice(0, 4))), r2[0] + tinv[0], r2[1] + tinv[1], r2[2] + tinv[2]]);
  const measured = log(rel).map(v => v / eps);
  const predicted = apply6(jacobian(Float64Array.from(twist, v => -v)), delta);
  assert.ok(maxDiff(measured, predicted) < 1e-5, 'derivative mismatch at test ' + t + ': ' + maxDiff(measured, predicted));
}
assert.ok(maxDiff(jacobian(vec(1, 2, 3, 0, 0, 0)), (() => {
  const J = identity(); const m = [0, -3, 2, 3, 0, -1, -2, 1, 0];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) J[6 * i + 3 + j] = 0.5 * m[3 * i + j];
  return J;
})()) < 1e-15, 'pure translation Jacobian');
assert.ok(Number.isFinite(jacobian(vec(0, 0, 0, 2 * Math.PI, 0, 0))[0]), 'J is finite at 2*pi');
assert.throws(() => jacobianInverse(vec(0, 0, 0, 2 * Math.PI, 0, 0)), RangeError, 'J is singular at 2*pi');
assert.throws(() => jacobian(vec(1, 2, 3, 0, 0)), RangeError);
assert.throws(() => jacobian(new Float32Array(6)), TypeError);
assert.throws(() => jacobian(vec(NaN, 0, 0, 0, 0, 0)), RangeError);
assert.throws(() => jacobianInverse(vec(0, 0, 0, Infinity, 0, 0)), RangeError);
console.log('SE(3) Jacobian: ' + twists.length + ' series/inverse checks, 12 derivative checks, input validation passed');
