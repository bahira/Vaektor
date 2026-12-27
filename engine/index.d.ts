export type Vec3 = readonly [number, number, number];
export type Quat = readonly [number, number, number, number];
export type Twist = readonly [number, number, number, number, number, number];
export type Pose = readonly [number, number, number, number, number, number, number];

export {
  exp,
  log,
  expBatch,
  logBatch,
  expInto,
  logInto,
  jacobian,
  jacobianInverse,
} from '../release/index.mjs';

export interface VaektorWasmBatch {
  readonly maxCount: number;
  readonly twists: Float64Array;
  readonly poses: Float64Array;
  readonly logIn: Float64Array;
  readonly logOut: Float64Array;
  expBatch(count: number): number;
  logBatch(count: number): number;
}

export interface VaektorWasmRuntime {
  readonly backend: 'wasm';
  readonly wasmBytes: number;
  readonly wasmMemoryBytes: number;
  readonly wasmSha256: string | null;
  readonly zeroImport: boolean;
  readonly exports: WebAssembly.Exports;
  exp(twist: ArrayLike<number>): Float64Array;
  log(pose: ArrayLike<number>): Float64Array;
  jacobian(twist: ArrayLike<number>): Float64Array;
  jacobianInverse(twist: ArrayLike<number>): Float64Array;
  createBatch(maxCount?: number): VaektorWasmBatch;
}

export function loadVaektorWasm(source?: string | URL | Uint8Array | ArrayBuffer): Promise<VaektorWasmRuntime>;

export const IDENTITY_POSE: Pose;
export function normalizeQuat(q: ArrayLike<number>): Float64Array;
export function canonicalQuat(q: ArrayLike<number>): Float64Array;
export function quatToTwist(q: ArrayLike<number>): Float64Array;
export function rotateVector(q: ArrayLike<number>, v: ArrayLike<number>): Float64Array;
export function transformPoint(pose: ArrayLike<number>, p: ArrayLike<number>): Float64Array;
export function invert(pose: ArrayLike<number>): Float64Array;
export function compose(a: ArrayLike<number>, b: ArrayLike<number>): Float64Array;
export function relative(a: ArrayLike<number>, b: ArrayLike<number>): Float64Array;
export function interpolate(a: ArrayLike<number>, b: ArrayLike<number>, t: number): Float64Array;
export function geodesicDistance(a: ArrayLike<number>, b: ArrayLike<number>, rotWeight?: number): number;
export function poseToMatrix4(pose: ArrayLike<number>, rowMajor?: boolean): Float64Array;
export function matrix4ToPose(m: ArrayLike<number>, rowMajor?: boolean): Float64Array;
export function eulerToQuat(angles: ArrayLike<number>, opts?: { order?: 'XYZ' | 'ZYX'; degrees?: boolean }): Float64Array;
export function quatToEuler(q: ArrayLike<number>, opts?: { order?: 'XYZ' | 'ZYX'; degrees?: boolean }): Float64Array;
export function axisAngleToQuat(axis: ArrayLike<number>, angle: number, degrees?: boolean): Float64Array;
export function quatToAxisAngle(q: ArrayLike<number>, degrees?: boolean): { axis: number[]; angle: number };
export function xyzwToPose(qXyzw: ArrayLike<number>, t?: ArrayLike<number>): Float64Array;
export function poseToXyzw(pose: ArrayLike<number>): { quaternion: number[]; translation: number[] };

export interface TwoBoneIKResult {
  upperQuat: number[];
  lowerQuat: number[];
  upperTwist: number[];
  lowerTwist: number[];
  elbowPoint: number[];
  endPoint: number[];
  clamped: boolean;
  distance: number;
  error: number;
}

export function solveTwoBoneIK(
  root: ArrayLike<number>,
  target: ArrayLike<number>,
  l1: number,
  l2: number,
  pole?: ArrayLike<number>,
  restDir?: ArrayLike<number>
): TwoBoneIKResult;

export interface FKBone {
  name: string;
  parent?: string | number | null;
  rest?: ArrayLike<number>;
}

export interface FKBonePose {
  name: string;
  localPose: number[];
  worldPose: number[];
}

export function forwardKinematics(bones: FKBone[], twists: Float64Array | ArrayLike<number>[]): FKBonePose[];
export function solveArm(target: number[], l2?: number, l3?: number, pole?: number[]): Record<string, unknown>;
export function elbowAngle(d: number, l2: number, l3: number): number;
export function aimQuaternion(direction: number[]): number[];

export const MAGIC: string;
export const DEFAULT_STEP_ROTATION: number;
export const DEFAULT_STEP_TRANSLATION: number;
export function encodePoses(poses: Float64Array, opts?: { stepRotation?: number; stepTranslation?: number; delta?: boolean }): Uint8Array;
export function decodePoses(bytes: Uint8Array): Float64Array;
export function encodePosesBase64(poses: Float64Array, opts?: { stepRotation?: number; stepTranslation?: number; delta?: boolean }): string;
export function decodePosesBase64(b64: string): Float64Array;
export function poseErrors(original: Float64Array, reconstructed: Float64Array): { maxRotationDeg: number; maxTranslation: number; rmsRotationDeg: number; rmsTranslation: number };
export function screwTrajectory(count: number): Float64Array;

export function createFilter(opts?: { dt: number; kp?: number; ki?: number; outlierThreshold?: number }): Record<string, unknown>;
export function angleBetween(a: ArrayLike<number>, b: ArrayLike<number>): number;
export function syntheticStream(opts?: { steps?: number; dt?: number; noise?: number; spikeEvery?: number; spikeAngle?: number; seed?: number }): Record<string, unknown>;

export function buildPoseSuperPages(poses: Float64Array, pageSize?: number): unknown[];
export function certifiedNearestPose(poses: Float64Array, pages: unknown[], queryPose: Float64Array, rotWeight?: number, options?: { adaptive?: boolean }): Record<string, unknown>;
export function bruteForceNearestPose(poses: Float64Array, queryPose: Float64Array, rotWeight?: number): { index: number; distance: number };
export function geodesicDistViaLog(queryPose: Float64Array, targetPose: Float64Array, rotWeight?: number): number;

export function getEngineInfo(): Promise<Record<string, unknown>>;
export function runSelfCheck(): Promise<{ pass: boolean; wasmSha256: string | null; checks: Array<{ name: string; pass: boolean; [k: string]: unknown }> }>;
