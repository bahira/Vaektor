import { exp, log, expBatch, logBatch } from 'vaektor';
const input = Float64Array.of(1, 2, 3, 0, 0, 0);
const pose: Float64Array = exp(input);
const output = new Float64Array(6);
logBatch(expBatch(input, 0, pose, 0, 1), 0, output, 0, 1);
if (!log(pose).every((x,i) => x === input[i] && x === output[i])) throw Error('roundtrip');
