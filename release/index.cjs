'use strict';
const { expInto, logInto, jacobianInto, jacobianInvInto } = require('./vaektor_noalloc.cjs');

function checkSpan(view, offset, length) {
  if (!(view instanceof Float64Array)) throw new TypeError('Expected Float64Array');
  if (!Number.isSafeInteger(offset) || offset < 0 || length > view.length - offset)
    throw new RangeError('Buffer span out of bounds');
}

// Stage the entire result so overlapping views and late errors are safe.
function transform(kernel, width, input, offset, output, start, count) {
  if (!Number.isSafeInteger(count) || count < 0) throw new RangeError('Invalid count');
  const stride = 13 - width;
  checkSpan(input, offset, width * count);
  checkSpan(output, start, stride * count);
  const staged = new Float64Array(stride * count);
  for (let row = 0; row < count; row++) {
    const pos = offset + row * width;
    for (let j = 0; j < width; j++)
      if (!Number.isFinite(input[pos + j])) throw new RangeError('Nonfinite input at row ' + row);
    kernel(input, pos, staged, row * stride);
  }
  if (!staged.every(Number.isFinite)) throw new RangeError('Result exceeds Float64 range');
  output.set(staged, start);
  return output;
}
function expBatch(input, offset, output, start, count) {
  return transform(expInto, 6, input, offset, output, start, count);
}
function logBatch(input, offset, output, start, count) {
  return transform(logInto, 7, input, offset, output, start, count);
}
function exp(input) {
  if (input.length !== 6) throw new RangeError('Expected one twist');
  return expBatch(input, 0, new Float64Array(7), 0, 1);
}
function log(input) {
  if (input.length !== 7) throw new RangeError('Expected one pose');
  return logBatch(input, 0, new Float64Array(6), 0, 1);
}
function matrixFromTwist(input, kernel) {
  if (!(input instanceof Float64Array)) throw new TypeError('Expected Float64Array');
  if (input.length !== 6) throw new RangeError('Expected one twist');
  for (let j = 0; j < 6; j++)
    if (!Number.isFinite(input[j])) throw new RangeError('Nonfinite input');
  const out = new Float64Array(36);
  kernel(input, 0, out, 0);
  if (!out.every(Number.isFinite)) throw new RangeError('Result exceeds Float64 range');
  return out;
}
function jacobian(input) { return matrixFromTwist(input, jacobianInto); }
function jacobianInverse(input) { return matrixFromTwist(input, jacobianInvInto); }
module.exports = {expInto, logInto, expBatch, logBatch, exp, log, jacobian, jacobianInverse};
