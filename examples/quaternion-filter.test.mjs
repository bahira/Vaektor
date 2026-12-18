import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createFilter, syntheticStream, angleBetween} from './quaternion-filter.mjs';

const rms = list => Math.sqrt(list.reduce((s, v) => s + v * v, 0) / list.length);

test('the filter beats the raw measurements on the S^3 manifold', () => {
  const {truth, measurements, dt} = syntheticStream();
  const filter = createFilter({dt});
  const filtered = measurements.map(m => filter.step(m));
  const raw = rms(truth.map((q, i) => angleBetween(q, measurements[i])));
  const out = rms(truth.map((q, i) => angleBetween(q, filtered[i])));
  assert.ok(out < raw * 0.6, `expected >40% RMS improvement, raw ${raw.toFixed(3)} filtered ${out.toFixed(3)}`);
});

test('spike measurements are healed, not followed', () => {
  const {measurements, spikes, dt} = syntheticStream();
  const filter = createFilter({dt});
  measurements.forEach(m => filter.step(m));
  assert.equal(filter.healed, spikes);
});

test('the quaternion stays on the unit sphere', () => {
  const {measurements, dt} = syntheticStream({steps: 500});
  const filter = createFilter({dt});
  for (const m of measurements) {
    const q = filter.step(m);
    assert.ok(Math.abs(Math.hypot(...q) - 1) < 1e-12);
  }
});

test('the double cover is handled: q and -q give the same result', () => {
  const {truth, measurements, dt} = syntheticStream({steps: 800});
  const a = createFilter({dt}), b = createFilter({dt});
  const flipped = measurements.map((q, i) => i % 2 ? q.map(v => -v) : q);
  const outA = measurements.map(m => a.step(m));
  const outB = flipped.map(m => b.step(m));
  for (let i = 0; i < outA.length; i++) assert.ok(angleBetween(outA[i], outB[i]) < 1e-4);
  const rms = list => Math.sqrt(list.reduce((s, v) => s + v * v, 0) / list.length);
  const rmsA = rms(truth.map((q, i) => angleBetween(q, outA[i])));
  const rmsB = rms(truth.map((q, i) => angleBetween(q, outB[i])));
  assert.ok(Math.abs(rmsA - rmsB) < 1e-3, `flipped signs change the result: ${rmsA} vs ${rmsB}`);
});

test('the filter is deterministic', () => {
  const run = () => {
    const {measurements, dt} = syntheticStream({steps: 300});
    const filter = createFilter({dt});
    return measurements.map(m => filter.step(m)).flat();
  };
  assert.deepEqual(run(), run());
});

test('invalid dt is rejected', () => {
  assert.throws(() => createFilter({dt: 0}), RangeError);
  assert.throws(() => createFilter({}), RangeError);
});
