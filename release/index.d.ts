export function exp(input: Float64Array): Float64Array;
export function log(input: Float64Array): Float64Array;
export function expBatch(input: Float64Array, offset: number, output: Float64Array, start: number, count: number): Float64Array;
export const logBatch: typeof expBatch;
export function expInto(input: ArrayLike<number>, offset: number, output: Float64Array | number[], start: number): void;
export const logInto: typeof expInto;
declare const api: {exp: typeof exp, log: typeof log, expBatch: typeof expBatch, logBatch: typeof logBatch, expInto: typeof expInto, logInto: typeof logInto};
export default api;
