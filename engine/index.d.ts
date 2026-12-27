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

export function evalSE3Spline(poses: ArrayLike<number>[], u: number): Float64Array;
export function sampleSE3Spline(poses: ArrayLike<number>[], samplesPerSegment?: number): Float64Array[];
export function splineVelocityTwist(poses: ArrayLike<number>[], u: number, dt?: number): Float64Array;

export function frechetMeanSE3(poses: ArrayLike<number>[], opts?: { weights?: ArrayLike<number>; maxIters?: number; tol?: number; initial?: ArrayLike<number> }): { mean: Float64Array; iterations: number; residual: number; converged: boolean };
export function poseCovarianceSE3(poses: ArrayLike<number>[], meanPose?: ArrayLike<number> | null, opts?: { population?: boolean }): { mean: Float64Array; covariance: Float64Array };
export function mahalanobisSE3(pose: ArrayLike<number>, meanPose: ArrayLike<number>, covariance: ArrayLike<number>, damping?: number): number;

export function registerPointsSE3(sourcePoints: ArrayLike<number>[], targetPoints: ArrayLike<number>[], opts?: { maxIters?: number; tol?: number; huberDelta?: number; weights?: ArrayLike<number>; initial?: ArrayLike<number> }): { pose: Float64Array; rmsError: number; maxError: number; iterations: number; inliers: number };

export interface ChainJoint {
  offset?: ArrayLike<number>;
  axis?: ArrayLike<number>;
  angle?: number;
  minAngle?: number;
  maxAngle?: number;
}
export function forwardChainFK(joints: ChainJoint[], basePose?: ArrayLike<number>): { endPose: Float64Array; frames: Float64Array[] };
export function solveChainIK(joints: ChainJoint[], targetPose: ArrayLike<number>, opts?: { basePose?: ArrayLike<number>; positionOnly?: boolean; maxIters?: number; posTol?: number; rotTol?: number; damping?: number; maxStep?: number }): { joints: ChainJoint[]; endPose: Float64Array; frames: Float64Array[]; posError: number; rotErrorRad: number; iterations: number; converged: boolean };

export function createSE3EKF(opts?: { initialPose?: ArrayLike<number>; initialCovariance?: ArrayLike<number>; initialVar?: number; gateChi2?: number }): {
  predict(twistVel: ArrayLike<number>, dt: number, Q?: number | ArrayLike<number>): { pose: Float64Array; covariance: Float64Array; accepted: number; rejected: number };
  update(measuredPose: ArrayLike<number>, R?: number | ArrayLike<number>, useGate?: boolean): { accepted: boolean; mahalanobis2: number; innovation: Float64Array; state: { pose: Float64Array; covariance: Float64Array; accepted: number; rejected: number } };
  state(): { pose: Float64Array; covariance: Float64Array; accepted: number; rejected: number };
  reset(nextPose?: ArrayLike<number>, nextCov?: ArrayLike<number>): void;
};

export interface PoseGraphEdge {
  from: number;
  to: number;
  measurement: ArrayLike<number>;
  weight?: number;
  transWeight?: number;
  rotWeight?: number;
  information?: ArrayLike<number>;
}
export function optimizePoseGraph(nodes: ArrayLike<number>[], edges: PoseGraphEdge[], opts?: { maxIters?: number; tol?: number; anchorIndex?: number; damping?: number }): { poses: Float64Array[]; initialCost: number; finalCost: number; initialMaxError: number; finalMaxError: number; iterations: number; converged: boolean };

export interface ScrewDecomposition {
  isIdentity: boolean;
  isPureTranslation: boolean;
  angleRad: number;
  translationAlongAxis: number;
  pitch: number;
  axis: Float64Array;
  moment: Float64Array;
  pointOnAxis: Float64Array;
  twist: Float64Array;
}
export function decomposeScrew(poseOrTwist: ArrayLike<number>): ScrewDecomposition;
export function composeScrew(screw: Partial<ScrewDecomposition> & { axis: ArrayLike<number>; angleRad: number }): Float64Array;
export function sweptBoundingRadius(poseOrTwist: ArrayLike<number>, bodyRadius?: number): number;

export function poseToDualQuat(pose: ArrayLike<number>): Float64Array;
export function dualQuatToPose(dq: ArrayLike<number>): Float64Array;
export function normalizeDualQuat(dq: ArrayLike<number>): Float64Array;
export function blendDualQuats(dqs: ArrayLike<number>[], weights: ArrayLike<number>): Float64Array;
export function skinPointDQS(point: ArrayLike<number>, poses: ArrayLike<number>[], weights: ArrayLike<number>): Float64Array;

export function runSe3FuzzSuite(opts?: { trials?: number; seed?: number; tol?: number }): Record<string, unknown>;

export function encodeSeekableVKP1(poses: ArrayLike<number>[], opts?: { keyframeStride?: number; stepRotation?: number; stepTranslation?: number }): Record<string, unknown>;
export function seekVKP1Pose(indexBundle: Record<string, unknown>, frameIndex: number): { frameIndex: number; chunkIndex: number; decodedChunkFrames: number; pose: Float64Array };
export function diffTrajectories(trajA: ArrayLike<number>[], trajB: ArrayLike<number>[], opts?: { rpeDelta?: number }): Record<string, unknown>;

export interface FractureBody {
  pose: Float64Array;
  vel: Float64Array;
  angularVel: Float64Array;
  radius: number;
  restitution: number;
  grounded: boolean;
}
export function createFractureField(
  seeds: Array<{ pos?: ArrayLike<number>; quat?: ArrayLike<number>; vel?: ArrayLike<number>; angularVel?: ArrayLike<number>; radius?: number; restitution?: number; grounded?: boolean }>,
  opts?: { blastOrigin?: ArrayLike<number>; blastRadius?: number; blastImpulse?: number; upwardBias?: number; angularImpulse?: number; seed?: number }
): FractureBody[];
export function stepFractureBodies(
  bodies: FractureBody[],
  dt: number,
  opts?: { gravity?: number; drag?: number; floorY?: number; shockwaves?: Array<{ origin?: ArrayLike<number>; radius?: number; impulse?: number; upwardBias?: number }>; batch?: { twists: Float64Array; poses: Float64Array; run: (count: number) => unknown } | null }
): { bodies: FractureBody[]; poses: number[][]; airborneCount: number; maxSpeed: number; kineticEnergy: number };
export function simulateFractureBurst(
  opts?: { count?: number; origin?: ArrayLike<number>; spread?: number; blastOrigin?: ArrayLike<number>; blastRadius?: number; blastImpulse?: number; dt?: number; steps?: number; gravity?: number; floorY?: number; seed?: number }
): { count: number; steps: number; dt: number; airborneCount: number; groundedCount: number; maxSpeed: number; finalKineticEnergy: number; poses: number[][]; bounds: { min: number[]; max: number[] } };

export interface CrowdAgent {
  kind: 'vehicle' | 'pedestrian';
  laneAxis?: 'x' | 'z';
  laneOffset?: number;
  dir?: number;
  baseSpeed?: number;
  yaw?: number;
  heightOffset?: number;
  launched: boolean;
  fleeing: boolean;
  pose: Float64Array;
  vel: Float64Array;
  angularVel: Float64Array;
}
export function stepCrowdAgents(
  agents: CrowdAgent[],
  dt: number,
  opts?: { hazards?: Array<{ origin?: ArrayLike<number>; panicRadius?: number; launchRadius?: number; blastImpulse?: number }>; bounds?: number; gravity?: number; floorY?: number; batch?: { twists: Float64Array; poses: Float64Array; run: (count: number) => unknown } | null }
): { agents: CrowdAgent[]; poses: number[][]; fleeingCount: number; launchedCount: number; maxSpeed: number };
export function simulateCrowdFlow(
  opts?: { vehicles?: number; pedestrians?: number; hazards?: Array<{ origin?: ArrayLike<number>; panicRadius?: number; launchRadius?: number; blastImpulse?: number }>; dt?: number; steps?: number; bounds?: number; seed?: number }
): { totalAgents: number; vehicles: number; pedestrians: number; steps: number; dt: number; fleeingCount: number; launchedCount: number; maxSpeed: number; poses: number[][] };

