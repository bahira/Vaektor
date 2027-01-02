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

export interface XlSimdSwarmBatch {
  readonly maxN: number;
  readonly twPtr: number;
  readonly scPtr: number;
  readonly outPtr: number;
  readonly twists: Float32Array;
  readonly scales: Float32Array;
  readonly out32: Float32Array;
  expPack32(n: number): Float32Array;
  smallAngleSoa(n: number, thPtr: number, bPtr: number, cPtr: number, dPtr: number): void;
}

export interface XlSimdRuntime {
  readonly wasmBytes: number;
  readonly zeroImport: boolean;
  readonly hasSimd128: boolean;
  readonly memory: WebAssembly.Memory;
  readonly exports: WebAssembly.Exports;
  createSwarmBatch(maxN: number): XlSimdSwarmBatch;
}

export function loadXlSimd(source?: string | URL | Uint8Array | ArrayBuffer): Promise<XlSimdRuntime>;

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

export interface VoronoiUVCell {
  id: number;
  site: [number, number];
  polygon: Array<[number, number]>;
  centroid: [number, number];
  area: number;
  neighbors: number[];
  bfsDepth: number;
}
export interface VoronoiUVEdge {
  id: number;
  a: [number, number];
  b: [number, number];
  cellA: number;
  cellB: number;
  mid: [number, number];
  length: number;
  points: Array<[number, number]>;
}
export function fractureVoronoiUV(opts?: {
  width?: number;
  height?: number;
  seedPoints?: number | Array<[number, number]>;
  jitter?: number;
  seed?: number;
  impactUV?: [number, number] | null;
}): { cells: VoronoiUVCell[]; edges: VoronoiUVEdge[]; bfsOrder: number[]; totalEdges: number };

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


// --- Native 10-Subsystem Extensions (mesh-ops, procedural-textures, skeletal-rig, hitboxes, cloth, particles) ---
export interface MeshData {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  tangents: Float32Array;
  indices: Uint16Array | Uint32Array;
}
export function createMesh(input: { positions: ArrayLike<number>; indices: ArrayLike<number>; normals?: ArrayLike<number> | null; uvs?: ArrayLike<number> | null; tangents?: ArrayLike<number> | null }): MeshData;
export function computeSmoothNormals(positions: Float32Array, indices: Uint16Array | Uint32Array, out?: Float32Array | null): Float32Array;
export function computeTangents(positions: Float32Array, normals: Float32Array, uvs: Float32Array, indices: Uint16Array | Uint32Array, out?: Float32Array | null): Float32Array;
export function mergeMeshes(meshes: MeshData[], transforms?: Array<ArrayLike<number> | { translate?: number[]; scale?: number[] } | null> | null): MeshData;
export function subdivideMesh(mesh: MeshData, levels?: number): MeshData;
export function computeMeshBounds(mesh: MeshData): { min: number[]; max: number[]; center: number[]; radius: number };
export function buildUVSphere(radius?: number, segsU?: number, segsV?: number): MeshData;
export function buildTorus(majorR?: number, minorR?: number, segsU?: number, segsV?: number): MeshData;
export function buildGrid(width?: number, depth?: number, segsX?: number, segsZ?: number, uvTile?: number): MeshData;
export function buildCapsule(radius?: number, halfHeight?: number, segsR?: number, segsCap?: number): MeshData;
export function buildBoxMesh(sx?: number, sy?: number, sz?: number, uvTile?: number): MeshData;
export function exportOBJ(mesh: MeshData, name?: string): string;
export function parseOBJ(text: string): MeshData;

export const PBR_TEXTURE_KINDS: ReadonlyArray<string>;
export interface PBRTextureSet { width: number; height: number; albedo: Uint8Array; normal: Uint8Array; orm: Uint8Array; }
export function generatePBRTextureSet(kind?: string, size?: number, seed?: number): PBRTextureSet;
export function generateMipBlurRGBA(srcRgba: Uint8Array | Uint8ClampedArray | ArrayLike<number>, width: number, height: number, radius?: number): Uint8Array;

export interface SkeletonBoneSpec { name?: string; parent?: number; restPose?: ArrayLike<number>; }
export interface Skeleton { count: number; names: string[]; nameToIndex: Map<string, number>; parents: Int32Array; restPoses: Float64Array; bindWorldPoses: Float64Array; invBindPoses: Float64Array; }
export function createSkeleton(bones: SkeletonBoneSpec[]): Skeleton;
export function evaluateRig(skeleton: Skeleton, input: ArrayLike<number>, opts?: { inputMode?: 'twists' | 'poses'; vkBatch?: { twists: Float64Array; poses: Float64Array; run: (n: number) => unknown } | null; batchOffset?: number; deferBatchRun?: boolean; expBatch?: (tw: Float64Array, to: number, out: Float64Array, oo: number, n: number) => void; worldPoses?: Float64Array; skinPoses?: Float64Array; skinDualQuats?: Float32Array }): { worldPoses: Float64Array; skinPoses: Float64Array; skinDualQuats: Float32Array };
export function skinMeshDQS(positions: Float32Array, normals: Float32Array | null, joints: ArrayLike<number>, weights: ArrayLike<number>, skinDualQuats: Float32Array, outPos?: Float32Array | null, outNorm?: Float32Array | null): { positions: Float32Array; normals: Float32Array | null };
export function sampleRigClip(clip: { duration?: number; boneCount: number; keyframes: Array<{ t: number; poses: Float64Array }> }, t: number): Float64Array;

export type Hitbox = { type: 'sphere'; radius: number } | { type: 'capsule'; halfHeight: number; radius: number } | { type: 'obb'; halfExtents: [number, number, number] };
export interface CollisionResult { hit: boolean; depth: number; normal: number[]; point: number[]; }
export function computeHitboxAABB(hb: Hitbox, pose: ArrayLike<number>): { min: number[]; max: number[] };
export function testSphereSphere(rA: number, poseA: ArrayLike<number>, rB: number, poseB: ArrayLike<number>): CollisionResult;
export function testCapsuleCapsule(hbA: { halfHeight: number; radius: number }, poseA: ArrayLike<number>, hbB: { halfHeight: number; radius: number }, poseB: ArrayLike<number>): CollisionResult;
export function testSphereOBB(radius: number, poseS: ArrayLike<number>, he: ArrayLike<number>, poseB: ArrayLike<number>): CollisionResult;
export function testCapsuleOBB(hbCap: { halfHeight: number; radius: number }, poseC: ArrayLike<number>, he: ArrayLike<number>, poseB: ArrayLike<number>): CollisionResult;
export function testOBBOBB(heA: ArrayLike<number>, poseA: ArrayLike<number>, heB: ArrayLike<number>, poseB: ArrayLike<number>): CollisionResult;
export function testHitboxPair(hbA: Hitbox, poseA: ArrayLike<number>, hbB: Hitbox, poseB: ArrayLike<number>): CollisionResult;
export function detectHitboxCollisions(items: Array<{ id?: string | number; hitbox: Hitbox; pose: ArrayLike<number> }>): Array<{ a: string | number; b: string | number; indexA: number; indexB: number; depth: number; normal: number[]; point: number[] }>;
export function raycastHitbox(origin: ArrayLike<number>, dir: ArrayLike<number>, hb: Hitbox, pose: ArrayLike<number>, maxDist?: number): { hit: boolean; t: number; point: number[] | null; normal: number[] | null };
export function resolvePointHitbox(pt: ArrayLike<number>, hb: Hitbox, pose: ArrayLike<number>, margin?: number): number[] | null;

export interface ClothState { cols: number; rows: number; vx: number; vy: number; vertexCount: number; positions: Float32Array; prevPositions: Float32Array; normals: Float32Array; uvs: Float32Array; indices: Uint16Array; invMass: Float32Array; pinIndices: number[]; constraintCount: number; time: number; maxStretch: number; kineticEnergy: number; }
export function createClothGrid(opts?: { cols?: number; rows?: number; width?: number; height?: number; origin?: number[]; pins?: 'top-row' | 'top-corners' | 'left-edge' | number[]; compliance?: number; bendCompliance?: number; massPerVertex?: number }): ClothState;
export function stepCloth(cloth: ClothState, dt: number, opts?: { substeps?: number; gravity?: number[]; wind?: number[]; windGust?: number; damping?: number; aeroDrag?: number; floorY?: number; colliders?: Array<{ hitbox: Hitbox; pose: ArrayLike<number> }>; colliderMargin?: number; pinTargets?: Array<[number, ArrayLike<number>]> | null; pinTethers?: boolean | Array<[number, number, number] | { vertex?: number; a?: number; pin?: number; b?: number; maxDist?: number; restDist?: number }>; maxStretch?: number }): { maxStretch: number; kineticEnergy: number; time: number };
export function recomputeClothNormals(cloth: ClothState): Float32Array;

export interface ParticleSystem { maxParticles: number; activeCount: number; packed: Float32Array; pos: Float32Array; vel: Float32Array; alive: Uint8Array; }
export function createParticleSystem(opts?: { maxParticles?: number; seed?: number }): ParticleSystem;
export function emitParticleBurst(sys: ParticleSystem, opts?: { origin?: number[]; count?: number; direction?: number[] | null; spread?: number; speedMin?: number; speedMax?: number; lifeMin?: number; lifeMax?: number; sizeMin?: number; sizeMax?: number; sizeEndScale?: number; colorStart?: number[]; colorEnd?: number[]; alpha?: number; jitter?: number }): void;
export function stepParticleSystem(sys: ParticleSystem, dt: number, opts?: { gravity?: number[]; drag?: number; turbulence?: number; time?: number; floorY?: number; restitution?: number; forces?: Array<{ origin: number[]; strength: number; radius?: number }> }): number;

// --- Game & Scene Builder Subsystems (camera-director, world-graph, rpg-systems, scene-blueprint) ---
export function lookAtPose(pos: ArrayLike<number>, target: ArrayLike<number>, up?: ArrayLike<number>): Float64Array;
export function orbitCameraPose(center: ArrayLike<number>, radius: number, azimuth: number, elevation?: number, up?: ArrayLike<number>): Float64Array;
export function evalSE3CameraSpline(poses: ArrayLike<number>[], u: number, opts?: { exp?: (tw: Float64Array) => Float64Array; log?: (p: Float64Array) => Float64Array }): Float64Array;
export interface ShotSpec { id?: string | number; start?: number; end?: number; duration?: number; label?: string; subtitle?: string; ease?: 'smoothstep' | 'linear'; fov?: number; tint?: string | null; tintMix?: number; letterbox?: boolean; keyframes?: Array<{ eye: number[]; target: number[]; up?: number[] }>; poses?: ArrayLike<number>[]; }
export interface ShotTrack { duration: number; shots: Array<Record<string, unknown>>; }
export function createShotTrack(shots: ShotSpec[]): ShotTrack;
export function evalCutsceneDirector(track: ShotTrack, t: number, opts?: { isPortrait?: boolean; portraitPullback?: number; exp?: (tw: Float64Array) => Float64Array; log?: (p: Float64Array) => Float64Array }): { active: boolean; finished: boolean; time: number; progress: number; shotId: string | number; shotIndex: number; label: string; subtitle: string; localT: number; pose: number[]; eye: number[]; forward: number[]; fov: number; tint: string | null; tintMix: number; letterbox: boolean };
export function computeFollowCamera(leaderPos: ArrayLike<number>, opts?: { isPortrait?: boolean; dist?: number; elev?: number; portraitDistMul?: number; portraitElevMul?: number; lookY?: number; lookZ?: number; corridorHalfWidth?: number; camCenterPull?: number; lookCenterPull?: number; override?: { pos: number[]; look: number[]; weight?: number } | null }): { pos: number[]; look: number[]; pose: number[] };

export interface WorldSpec { bounds: { minX: number; maxX: number; minZ: number; maxZ: number }; biomes: Array<Record<string, unknown>>; arenas: Array<Record<string, unknown>>; river: Record<string, unknown> | null; barriers: Array<Record<string, unknown>>; rooms: Array<Record<string, unknown>>; overworldPortals: Array<Record<string, unknown>>; interactables: Array<Record<string, unknown>>; hillAmp: number; }
export function createWorldSpec(config?: Record<string, unknown>): WorldSpec;
export function riverCenterZ(spec: WorldSpec, x: number): number | null;
export function sampleBiomeAt(spec: WorldSpec, x: number, z: number): { biomeId: string; biomeName: string; climate: string; terrainHeight: number; walkHeight: number; surface: string; inRiver: boolean };
export function clampToWalkable(spec: WorldSpec, x: number, z: number, opts?: { radius?: number; roomId?: string | null; openBarriers?: Record<string, boolean> }): [number, number];
export function findPortalPath(spec: WorldSpec, fromRoom?: string | null, toRoom?: string | null, opts?: { ignoreLocked?: boolean }): { reachable: boolean; hops: number; rooms: Array<string | null>; steps: Array<{ from: string | null; to: string | null; portalPos: number[] }> };
export function validateWorldGraph(spec: WorldSpec): { valid: boolean; errors: string[]; warnings: string[]; stats: { biomeCount: number; roomCount: number; portalCount: number; interactableCount: number } };

export const STYLE_RANKS: ReadonlyArray<string>;
export const DEFAULT_WXP_THRESHOLDS: ReadonlyArray<number>;
export function createTargetParts(maxHp: number, partDefs?: Array<Record<string, unknown>>): Array<{ id: string; name: string; hp: number; maxHp: number; broken: boolean; hitBase: number; critBase: number; dmgMul: number; effect: string; offset: number[] }>;
export function evalStyleRank(score?: number): { rank: string; index: number; score: number; nextThreshold: number | null; progress: number };
export function resolveTacticalStrike(opts?: Record<string, unknown>): { hitChance: number; critChance: number; hit: boolean; crit: boolean; rawDamage: number; finalDamage: number; partDamage: number; partHpAfter: number; partBroken: boolean; newlyBroken: boolean; nextRisk: number; styleDelta: number };
export function evalWeaponProgression(wxp?: number, config?: { thresholds?: number[]; skins?: Array<Record<string, unknown>>; skills?: Array<Record<string, unknown>>; passives?: Array<Record<string, unknown>> }): { rank: number; maxRank: number; wxp: number; curMin: number; nextMin: number; pct: number; isMax: boolean; unlockedSkins: Array<Record<string, unknown>>; unlockedSkills: Array<Record<string, unknown>>; activePassives: Array<Record<string, unknown>>; multipliers: { dmgMul: number; critBonus: number; riskResist: number; mpRegenMul: number; summonChargeMul: number } };
export function createQuestState(spec?: Record<string, unknown>): Record<string, unknown>;
export function applyQuestEvent(state: Record<string, unknown>, event?: Record<string, unknown>): { state: Record<string, unknown>; newlyReady: string[] };
export function claimQuestReward(state: Record<string, unknown>, questId: string): { ok: boolean; reason?: string; state: Record<string, unknown>; reward: { gold: number; shards: number; wxp: number; unlockSummon: string | null } | null };
export function serializeWorldState(state: Record<string, unknown>, opts?: { sandboxMode?: boolean; version?: number }): string | null;
export function deserializeWorldState(json: string | Record<string, unknown> | null, spec?: Record<string, unknown>): Record<string, unknown>;

export const BLUEPRINT_TEMPLATES: ReadonlyArray<string>;
export function generateSceneBlueprint(opts?: { template?: string; name?: string; slug?: string; worldSize?: number; climates?: string[]; rooms?: string[]; expansionTarget?: string; includeMobileHud?: boolean }): { template: string; name: string; slug: string; expansionTarget?: string; invariants: string[]; files: Array<{ path: string; role: string; imports: string[]; exports: string[]; snippet: string }>; mcpWorkflow: string[]; qaChecklist: string[] };

// --- Exact SE(3) Lie-group Meet-in-the-Middle (se3-mitm) ---
export interface MitmBlock { start: number; end: number; mu: number[]; Rq: number; Rop: number; Rt: number; muTNorm: number; }
export interface MitmEntropyCert { rotRadiusRatio: number; transRadiusRatio: number; blockSpreadRatio: number; recommendBB: boolean; }
export interface MitmSearchResult { bestA: number; bestB: number; bestDist: number; bestPose: number[]; blocksOpened: number; blocksTotal: number; prunedPct: number; usedFlatFallback: boolean; entropyCert: MitmEntropyCert; }
export interface MitmIndex { nA: number; nB: number; nbA: number; nbB: number; blockSize: number; clustered: boolean; entropyCert: MitmEntropyCert; query: (target: ArrayLike<number>, opts?: { wRot?: number; wTrans?: number; mode?: 'auto' | 'bnb' | 'flat' }) => MitmSearchResult; }
export function quatDistZ2(a: ArrayLike<number>, b: ArrayLike<number>): number;
export function rotOpDiff(a: ArrayLike<number>, b: ArrayLike<number>): number;
export function transDist(a: ArrayLike<number>, b: ArrayLike<number>): number;
export function poseDistSE3(a: ArrayLike<number>, b: ArrayLike<number>, wTrans?: number, wRot?: number): number;
export function greedyClusterPoses(poses: ArrayLike<number>[], blockSize?: number, opts?: { wRot?: number; wTrans?: number }): { poses: ArrayLike<number>[]; origIndex: Int32Array };
export function buildMitmBlocks(poses: ArrayLike<number>[], blockSize?: number): MitmBlock[];
export function createMitmIndex(libA: ArrayLike<number>[], libB: ArrayLike<number>[], opts?: { blockSize?: number; cluster?: boolean; wRot?: number; wTrans?: number }): MitmIndex;
export function mitmSearchSE3(libA: ArrayLike<number>[], libB: ArrayLike<number>[], target: ArrayLike<number>, opts?: { blockSize?: number; wTrans?: number; wRot?: number; cluster?: boolean; mode?: 'auto' | 'bnb' | 'flat' }): MitmSearchResult;
export function bruteForceMitmSE3(libA: ArrayLike<number>[], libB: ArrayLike<number>[], target: ArrayLike<number>, opts?: { wTrans?: number; wRot?: number }): { bestA: number; bestB: number; bestDist: number; bestPose: number[] };
export function makeClusteredPoseLibrary(n: number, blockSize?: number, sigma?: number, seed?: number): number[][];
export function loadSe3MitmWasm(wasmInput: Uint8Array | ArrayBuffer | Response | string): Promise<{ imports: WebAssembly.ModuleImportDescriptor[]; byteSize: number; dist: (a: ArrayLike<number>, b: ArrayLike<number>, wRot?: number, wTrans?: number) => number; buildIndex: (posesA: ArrayLike<number>[], posesB: ArrayLike<number>[], blockSz?: number, wRot?: number, wTrans?: number) => { query: (tgt: ArrayLike<number>, wR?: number, wT?: number) => { bestA: number; bestB: number; blocksOpened: number; blocksTotal: number; bestDist: number }; dispose: () => void } }>;

// --- S2 Entropy Auto-Tuner ---
export interface S2EntropyCert { avgPageDiag: number; globalDiag: number; avgRotRadius: number; transSpreadRatio: number; recommendBB: boolean; }
export function s2EntropyCertificate(pages: PoseSuperPage[]): S2EntropyCert;
export function certifiedNearestPoseAuto(poses: Float64Array, pages: PoseSuperPage[], queryPose: ArrayLike<number>, rotWeight?: number, options?: { adaptive?: boolean; forceMode?: 'auto' | 'bb' }): { index: number; distance: number; logCalls: number; pagesPruned: number; totalPages: number; usedFlatFallback: boolean; entropyCert: S2EntropyCert };

// --- Exact Numerics & Zero-Trust Verification (exact-numerics) ---
export const MERSENNE61: bigint;
export function kulischSum(values: ArrayLike<number>): number;
export function kulischDot(a: ArrayLike<number>, b: ArrayLike<number>): number;
export function compensatedSum(values: ArrayLike<number>): number;
export function compensatedDot(a: ArrayLike<number>, b: ArrayLike<number>): number;
export function welfordStats(values: ArrayLike<number>): { count: number; mean: number; variance: number; sampleVariance: number; stdDev: number; min: number; max: number };
export function addM61(a: bigint, b: bigint): bigint;
export function subM61(a: bigint, b: bigint): bigint;
export function mulM61(a: bigint, b: bigint): bigint;
export function toM61(v: number | bigint): bigint;
export function quantizeToM61(x: number, scaleBits?: number): bigint;
export interface FreivaldsResult { valid: boolean; trials: number; falsePositiveBound: number; mismatchTrial: number; }
export function freivaldsVerifyMatVec(W: ArrayLike<number | bigint>, x: ArrayLike<number | bigint>, y: ArrayLike<number | bigint>, rows: number, cols: number, opts?: { trials?: number; seed?: number | bigint; csprng?: boolean; scaleBits?: number }): FreivaldsResult;
export function freivaldsVerifyMatMul(A: ArrayLike<number | bigint>, B: ArrayLike<number | bigint>, C: ArrayLike<number | bigint>, n: number, opts?: { trials?: number; seed?: number | bigint; csprng?: boolean; scaleBits?: number }): FreivaldsResult;
export function freivaldsVerifyConv1D(x: ArrayLike<number | bigint>, w: ArrayLike<number | bigint>, y: ArrayLike<number | bigint>, opts?: { trials?: number; seed?: number | bigint; csprng?: boolean; scaleBits?: number }): FreivaldsResult;
export function freivaldsVerifyLinearSystem(A: ArrayLike<number>, x: ArrayLike<number>, b: ArrayLike<number>, n: number, opts?: { scaleBits?: number; trials?: number; seed?: number | bigint; csprng?: boolean; tol?: number }): FreivaldsResult & { residualOk: boolean; freivaldsOk: boolean; maxAbsResidual: number };
export function mahlerCirculantLogDet(coeffs: ArrayLike<number>): { n: number; singular: boolean; logDetPerDim: number; minSpec: number; maxSpec: number; conditionNumber: number };
export function sha256Hex(input: string | Uint8Array): string;
export function createComputeReceipt(kind: string, summary: Record<string, unknown>): { kind: string; summary: Record<string, unknown>; canonicalJson: string; receiptSha256: string };

// --- 0-Mul Valuation-Window RBF & 64-bit BITBUCKET (valuation-filter) ---
export interface ValuationFilterResult { keepMask: Uint8Array; keptCount: number; prunedCount: number; prunedPct: number; uCut: number; eCut: number; mode: 'ieee-order' | 'dyadic'; dCut?: number; }
export function valuationRbfPrefilterF32(x: ArrayLike<number> | Float32Array, tau: number, opts?: { mode?: 'ieee-order' | 'dyadic'; outMask?: Uint8Array | null }): ValuationFilterResult;
export function valuationGaussianPrefilterF32(dist: ArrayLike<number> | Float32Array, sigma: number, tau: number, opts?: { mode?: 'ieee-order' | 'dyadic'; outMask?: Uint8Array | null }): ValuationFilterResult;
export function encodePoseBitSignature64(pose: ArrayLike<number>, bounds?: { tMin?: number[]; tMax?: number[] }): { hi: number; lo: number };
export function createBitbucketIndex(codes: Array<{ hi: number; lo: number } | bigint>, opts?: { chunkSize?: number; superPageChunks?: number; sortMsd?: boolean }): Record<string, unknown>;
export function bitbucketEntropyCertificate(index: Record<string, unknown>): { avgFreeBitsSp: number; avgFreeBitsChunk: number; deltaHBits: number; uniformFloor: number; recommendBB: boolean };
export function bitbucketQueryAuto(index: Record<string, unknown>, weights64: ArrayLike<number>, opts?: { beta?: number; deltaCut?: number; forceMode?: 'auto' | 'bb' | 'scan' }): { bestIdx: number; maxScore: number; logZ: number; chunksOpened: number; chunksTotal: number; usedBB: boolean; entropyCert: { avgFreeBitsSp: number; avgFreeBitsChunk: number; deltaHBits: number; uniformFloor: number; recommendBB: boolean } };

// --- Upgraded Linear Algebra ---
export function solveCholesky(A: ArrayLike<number>, b: ArrayLike<number>, n: number): Float64Array;
export function svdMaxSpectralNorm(M: ArrayLike<number>, rows: number, cols: number): number;

// --- Gold Saucer Arcade Portal Bridge & Audio Mixer ---
export const PORTAL_STORAGE_KEY: 'vaektor_arcade_save';
export const PORTAL_MESSAGE_SOURCE: 'vaektor-portal';
export const ARCADE_SAVE_VERSION: number;
export type ArcadeWing = 'hub' | 'arena' | 'tavern' | 'lab';
export interface ArcadeCatalogEntry {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly wing: ArcadeWing;
  readonly href: string;
  readonly badge: string;
  readonly description: string;
  readonly rewardGp: number;
  readonly tags: ReadonlyArray<string>;
  readonly featured: boolean;
}
export interface ArcadeQuestDef {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly eventType: string;
  readonly need: number;
  readonly rewardGp: number;
  readonly rewardGold: number;
  readonly badge: string;
}
export interface ArcadeGameStats {
  plays: number;
  wins: number;
  bestScore: number;
  lastScore: number;
  bossesDefeated: number;
  totalGp: number;
  lastPlayedAt: string | null;
  lastLabel: string;
}
export interface ArcadeSave {
  version: number;
  gp: number;
  totalPlays: number;
  totalWins: number;
  bossesDefeated: number;
  styleScore: number;
  styleRank: { rank: string; index: number; score: number; nextThreshold: number | null; progress: number };
  games: Record<string, ArcadeGameStats>;
  visitedGames: string[];
  visitedWings: string[];
  quests: Record<string, unknown>;
  history: Array<{ at: string | null; gameId: string; type: string; label: string; gpDelta: number; score: number | null }>;
  updatedAt: string | null;
  receipt: { kind: string; summary: Record<string, unknown>; canonicalJson: string; receiptSha256: string } | null;
}
export interface ArcadeEventInput {
  type?: string;
  score?: number;
  won?: boolean;
  gp?: number;
  bossDefeated?: boolean;
  label?: string;
  wing?: ArcadeWing;
  questId?: string;
  amount?: number;
}
export const ARCADE_CATALOG: ReadonlyArray<ArcadeCatalogEntry>;
export const ARCADE_MAIN_STAGES: ReadonlyArray<{ readonly id: string; readonly title: string; readonly goal: string }>;
export const ARCADE_QUESTS: ReadonlyArray<ArcadeQuestDef>;
export function getCatalogEntry(gameId: string): ArcadeCatalogEntry | null;
export function createDefaultArcadeSave(): ArcadeSave;
export function signArcadeSave(save: Partial<ArcadeSave>): ArcadeSave;
export function loadArcadeSave(storage?: { getItem(key: string): string | null } | null): ArcadeSave;
export function saveArcadeSave(save: Partial<ArcadeSave>, storage?: { setItem(key: string, value: string): void } | null): ArcadeSave;
export function resetArcadeSave(storage?: { setItem(key: string, value: string): void } | null): ArcadeSave;
export function verifyArcadeReceipt(save: unknown): { ok: boolean; expected: string; actual: string | null };
export function recordGameEvent(
  gameId: string,
  event?: ArcadeEventInput,
  storage?: { getItem(key: string): string | null; setItem(key: string, value: string): void } | null,
): {
  save: ArcadeSave;
  gpDelta: number;
  styleDelta: number;
  newlyReady: string[];
  styleRank: ArcadeSave['styleRank'];
  receipt: ArcadeSave['receipt'];
};
export function claimArcadeQuest(
  questId: string,
  storage?: { getItem(key: string): string | null; setItem(key: string, value: string): void } | null,
): { ok: boolean; reason?: string; save: ArcadeSave; reward: { gold: number; shards: number; wxp: number; unlockSummon: string | null; gp: number } | null };
export function buildPortalUrl(targetHref: string, options?: { portal?: string; returnUrl?: string; baseOrigin?: string }): string;
export function getReturnUrl(defaultHref?: string, locationSearch?: string, baseOrigin?: string | null): string;
export function postPortalEvent(gameId: string, event?: ArcadeEventInput): boolean;
export function mountPortalReturnButton(options?: {
  gameId?: string;
  defaultReturn?: string;
  label?: string;
  position?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
  onEvent?: (result: ReturnType<typeof recordGameEvent>, event: ArcadeEventInput) => void;
}): { destroy(): void; emit(event?: ArcadeEventInput): ReturnType<typeof recordGameEvent> };

export type AudioLang = 'en' | 'fr' | 'ja' | 'zh';
export const SUPPORTED_AUDIO_LANGS: ReadonlyArray<AudioLang>;
export interface AudioMixerSettings {
  muted: boolean;
  music: number;
  fx: number;
  voice: 'auto' | 'off' | AudioLang;
  lang: AudioLang;
}
export class ArcadeAudioMixer {
  settings: AudioMixerSettings;
  unlocked: boolean;
  constructor(opts?: Record<string, unknown>);
  unlock(): boolean;
  isDucked(): boolean;
  getEffectiveMusicVolume(): number;
  getSettings(): AudioMixerSettings & { duckRatio: number; unlocked: boolean; ducked: boolean; track: string; activeVoiceLang: AudioLang | null; playedTones: number };
  updateSettings(patch?: Partial<AudioMixerSettings>): ReturnType<ArcadeAudioMixer['getSettings']>;
  setMuted(muted: boolean): ReturnType<ArcadeAudioMixer['getSettings']>;
  setLang(lang: AudioLang): ReturnType<ArcadeAudioMixer['getSettings']>;
  setVolumes(vols?: { music?: number; fx?: number; voice?: AudioMixerSettings['voice'] }): ReturnType<ArcadeAudioMixer['getSettings']>;
  playTone(opts?: { freq?: number; endFreq?: number | null; duration?: number; type?: string; volume?: number; delay?: number }): boolean;
  playCue(name: string): boolean;
  sound(key: string, volume?: number, pitch?: number): { played: boolean; mode: string; url?: string };
  score(key: string, urlOverride?: string | null): { active: boolean; mode: string; track: string; volume: number; ducked: boolean };
  endVoice(): void;
  voice(id: string, forceOrOpts?: boolean | { force?: boolean; url?: string | null; volume?: number }): { played: boolean; reason?: string; lang?: AudioLang; url?: string; duckedVolume?: number };
  hush(): void;
  dispose(): void;
}
export function createAudioMixer(opts?: Record<string, unknown>): ArcadeAudioMixer;

// --- Self-Contained Browser-Safe VKP1 Replay Codec ---
export const VKP1_MAGIC: 'VKP1';
export const VKP1_MAGIC_BYTES: ReadonlyArray<number>;
export function vkp1BytesToBase64(bytes: Uint8Array): string;
export function vkp1Base64ToBytes(base64: string): Uint8Array;
export interface Vkp1EncodeResult {
  bytes: Uint8Array;
  base64: string;
  rawBytes: number;
  encodedBytes: number;
  count: number;
  delta: boolean;
  ratio: number;
}
export interface Vkp1DecodeResult {
  poses: Float64Array;
  count: number;
  delta: boolean;
  stepRotation: number;
  stepTranslation: number;
  rawBytes: number;
  encodedBytes: number;
  ratio: number;
}
export function encodeVkp1Replay(
  poses: Float64Array | Float32Array | ArrayLike<number>[] | number[],
  opts?: { stepRotation?: number; stepTranslation?: number; delta?: boolean },
): Vkp1EncodeResult;
export function decodeVkp1Replay(input: string | Uint8Array | ArrayBuffer | ArrayBufferView): Vkp1DecodeResult;

// --- ImgToVÆKTOR: Zero-Dependency Image-to-3D Reconstruction ---
export type ImgToVaektorMode = 'relief' | 'extrude' | 'depth-layers' | 'voxel' | 'pbr-card' | 'holostack' | 'voxel-tomo' | 'articulated';
export type ImgToVaektorPreset = 'neon-crest' | 'volcanic-island' | 'cyber-emblem' | 'orbital-relic';
export const IMG_TO_VAEKTOR_MODES: ReadonlyArray<ImgToVaektorMode>;
export const IMG_TO_VAEKTOR_PRESETS: ReadonlyArray<ImgToVaektorPreset>;

export interface RGBAImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
  name?: string;
  suggestedMode?: ImgToVaektorMode;
}

export interface ImgToVaektorOptions {
  mode?: ImgToVaektorMode;
  skeletonType?: SkeletonType | 'auto';
  backImage?: RGBAImage | null;
  slices?: number;
  resolution?: number;
  depthScale?: number;
  thickness?: number;
  normalStrength?: number;
  roughness?: number;
  metallic?: number;
  alphaThreshold?: number;
  bgThreshold?: number;
  segmentBackground?: boolean;
  invertDepth?: boolean;
  smoothPasses?: number;
  layers?: number;
  name?: string;
  xlAccelerator?: HoloStackXlAccelerator | null;
}

export interface ImgToVaektorAnalysis {
  width: number;
  height: number;
  aspect: number;
  hasAlpha: boolean;
  bgColor: [number, number, number] | null;
  foregroundRatio: number;
  avgLuminance: number;
  contrast: number;
  palette: string[];
  mask?: Uint8Array;
  heightMap?: Float32Array;
}

export interface ImgToVaektorTextureSet {
  width: number;
  height: number;
  albedo: Uint8ClampedArray;
  normal: Uint8ClampedArray;
  orm: Uint8ClampedArray;
  depthRGBA: Uint8ClampedArray;
}

export interface ImgToVaektorMesh {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  tangents: Float32Array;
  indices: Uint16Array | Uint32Array;
  colors?: Float32Array;
}

export interface ImgToVaektorAsset {
  name: string;
  slug: string;
  mode: ImgToVaektorMode;
  width: number;
  height: number;
  analysis: ImgToVaektorAnalysis;
  textures: ImgToVaektorTextureSet;
  mesh: ImgToVaektorMesh;
  bounds: { min: number[]; max: number[]; center: number[]; radius: number };
  stats: { vertices: number; triangles: number; bytes: number };
  turntablePoses: number[][];
  options: ImgToVaektorOptions;
}

export function createPresetImage(preset?: ImgToVaektorPreset, size?: number): RGBAImage;
export function imageSourceToRGBA(source: RGBAImage | ImageData | HTMLImageElement | HTMLCanvasElement | ImageBitmap, maxDim?: number): RGBAImage;
export function resampleRGBA(image: RGBAImage, targetW: number, targetH: number): RGBAImage;
export function analyzeImage(image: RGBAImage, opts?: ImgToVaektorOptions): ImgToVaektorAnalysis & { mask: Uint8Array; heightMap: Float32Array };
export function generatePBRMapsFromImage(image: RGBAImage, heightMap: Float32Array, opts?: ImgToVaektorOptions): ImgToVaektorTextureSet;
export function buildImageMesh(image: RGBAImage, analysis: ImgToVaektorAnalysis & { mask: Uint8Array; heightMap: Float32Array }, opts?: ImgToVaektorOptions): ImgToVaektorMesh;
export function imgToVaektor(image: RGBAImage | ImageData | HTMLImageElement | HTMLCanvasElement | ImageBitmap, opts?: ImgToVaektorOptions): ImgToVaektorAsset;
export function encodePNGIsomorphic(width: number, height: number, rgba: Uint8ClampedArray | Uint8Array): Uint8Array;
export function exportGLB(mesh: ImgToVaektorMesh, opts?: { name?: string; metallic?: number; roughness?: number; doubleSided?: boolean; textures?: ImgToVaektorTextureSet | null; albedo?: RGBAImage; pngBytes?: Uint8Array; includeVertexColors?: boolean }): Uint8Array;
export function exportOBJFromAsset(asset: ImgToVaektorAsset): string;
export function generateVaektorCode(asset: Partial<ImgToVaektorAsset>, opts?: ImgToVaektorOptions): string;
export function generateVaektorHTML(
  asset: ImgToVaektorAsset,
  opts?: { palette?: 'dark' | 'paper' | 'brass'; [key: string]: unknown },
): string;

// --- ImgToVÆKTOR SOLID Registries, DIP Pipeline & Pareto Frontier ---
export interface ContractRegistry<T extends { id: string }> {
  readonly kind: string;
  register(item: T): ContractRegistry<T>;
  unregister(id: string): boolean;
  get(id: string): T | null;
  has(id: string): boolean;
  list(): ReadonlyArray<T>;
  ids(): ReadonlyArray<string>;
  entries(): Array<[string, T]>;
  clone(): ContractRegistry<T>;
}

export interface PresetDefinition {
  id: string;
  name: string;
  suggestedMode: string;
  defaultSegmentBackground?: boolean;
  generate(size: number): RGBAImage;
}

export interface MeshStrategyDefinition {
  id: string;
  label: string;
  defaultSegmentBackground?: boolean;
  build(image: RGBAImage, analysis: ImgToVaektorAnalysis & { mask: Uint8Array; heightMap: Float32Array }, opts?: ImgToVaektorOptions): ImgToVaektorMesh;
}

export interface ExporterDefinition {
  id: string;
  extension: string;
  mimeType: string;
  export(asset: ImgToVaektorAsset, opts?: Record<string, unknown>): Uint8Array | string;
}

export interface ParetoObjective {
  key: string;
  goal: 'max' | 'min';
}

export interface ParetoCandidate {
  id: string;
  mode: string;
  resolution: number;
  vertices: number;
  triangles: number;
  bytes: number;
  fidelity: number;
  foregroundRatio: number;
  dominatedBy?: string | number;
}

export interface ParetoFrontierResult {
  frontier: ParetoCandidate[];
  dominated: ParetoCandidate[];
  picks: {
    lightweight: ParetoCandidate | null;
    knee: ParetoCandidate | null;
    highFidelity: ParetoCandidate | null;
  };
  evaluatedCount: number;
  elapsedMs: number;
  objectives: ParetoObjective[];
}

export interface ImgToVaektorPipeline {
  convert(image: RGBAImage | ImageData | HTMLImageElement | HTMLCanvasElement | ImageBitmap, opts?: ImgToVaektorOptions & { skipTextures?: boolean; skipTurntable?: boolean }): ImgToVaektorAsset;
  export(asset: ImgToVaektorAsset, format?: string, opts?: Record<string, unknown>): Uint8Array | string;
  createPreset(preset?: string, size?: number): RGBAImage;
  strategies: ContractRegistry<MeshStrategyDefinition>;
  exporters: ContractRegistry<ExporterDefinition>;
  presets: ContractRegistry<PresetDefinition>;
}

export function createRegistry<T extends { id: string }>(kind: string, validateItem?: ((item: T) => void) | null): ContractRegistry<T>;
export function createImgToVaektorPipeline(deps?: Record<string, unknown>): ImgToVaektorPipeline;
export const presetRegistry: ContractRegistry<PresetDefinition>;
export const meshStrategyRegistry: ContractRegistry<MeshStrategyDefinition>;
export const exporterRegistry: ContractRegistry<ExporterDefinition>;
export function registerPreset(preset: PresetDefinition): ContractRegistry<PresetDefinition>;
export function listPresets(): ReadonlyArray<PresetDefinition>;
export function registerMeshStrategy(strategy: MeshStrategyDefinition): ContractRegistry<MeshStrategyDefinition>;
export function listMeshStrategies(): ReadonlyArray<MeshStrategyDefinition>;
export function registerExporter(exporter: ExporterDefinition): ContractRegistry<ExporterDefinition>;
export function listExporters(): ReadonlyArray<ExporterDefinition>;
export function exportAsset(asset: ImgToVaektorAsset, format?: string, opts?: Record<string, unknown>, registry?: ContractRegistry<ExporterDefinition>): Uint8Array | string;
export function emitGreedyRects(w: number, h: number, keyFn: (x: number, y: number) => number, emitRect: (x0: number, y0: number, x1: number, y1: number, key: number) => void): void;
export function isParetoDominated(candidate: Record<string, unknown>, other: Record<string, unknown>, objectives?: ReadonlyArray<ParetoObjective>): boolean;
export function filterParetoFrontier<T extends Record<string, unknown>>(candidates: T[], objectives?: ReadonlyArray<ParetoObjective>): { frontier: T[]; dominated: Array<T & { dominatedBy: string | number }> };
export function scoreReconstructionFidelity(analysis: ImgToVaektorAnalysis, stats: { vertices: number; triangles: number; bytes: number }, mode: string, resolution: number, srcMaxDim?: number): number;
export function computeParetoFrontier(image: RGBAImage | ImageData | HTMLImageElement | HTMLCanvasElement | ImageBitmap, opts?: ImgToVaektorOptions & { modes?: string[]; resolutions?: number[]; candidates?: Array<{ mode: string; resolution: number }>; objectives?: ParetoObjective[]; pipeline?: ImgToVaektorPipeline }): ParetoFrontierResult;
export function selectParetoOptimal(image: RGBAImage | ImageData | HTMLImageElement | HTMLCanvasElement | ImageBitmap, profile?: 'lightweight' | 'knee' | 'high-fidelity' | 'highFidelity', opts?: ImgToVaektorOptions & { modes?: string[]; resolutions?: number[]; candidates?: Array<{ mode: string; resolution: number }>; objectives?: ParetoObjective[]; pipeline?: ImgToVaektorPipeline }): ParetoFrontierResult & { profile: string; chosen: ParetoCandidate; asset: ImgToVaektorAsset };

export interface SpriteActorInput {
  moveX?: number;
  moveZ?: number;
  jump?: boolean;
  dash?: boolean;
  slash?: boolean;
}
export function createSpriteActor(asset: ImgToVaektorAsset, opts?: { floorY?: number; arenaRadius?: number; moveSpeed?: number; jumpSpeed?: number; gravity?: number; dashSpeed?: number; targetHeight?: number; baseScale?: number }): Record<string, unknown>;
export function createArenaSession(asset: ImgToVaektorAsset, opts?: { floorY?: number; arenaRadius?: number; droneCount?: number; targetHeight?: number; baseScale?: number }): Record<string, unknown>;

// --- VÆKTOR HoloStack-3D (Chord-Tomography, Sealed Slice-Stack, Voxel-Tomo & DIP Three.js Adapter) ---
export interface TomographyField {
  zHalf: Float32Array;
  runWidth: Float32Array;
  maxZ: number;
  halfW: number;
  halfH: number;
}
export function computeTomographyField(mask: Uint8Array, heightMap: Float32Array, w: number, h: number, opts?: { depthRatio?: number; maxChordRatio?: number; superellipseP?: number; smoothPasses?: number; srcAspect?: number | null }): TomographyField;
export function buildHoloStackMesh(image: RGBAImage, analysis: ImgToVaektorAnalysis & { mask: Uint8Array; heightMap: Float32Array }, opts?: ImgToVaektorOptions & { slices?: number; depthRatio?: number; maxChordRatio?: number; superellipseP?: number; backImage?: RGBAImage; minRimZ?: number }): ImgToVaektorMesh & { sliceT: Float32Array; holostackMeta: Record<string, unknown> };
export function buildVoxelTomoMesh(image: RGBAImage, analysis: ImgToVaektorAnalysis & { mask: Uint8Array; heightMap: Float32Array }, opts?: ImgToVaektorOptions & { zLayers?: number; depthRatio?: number; maxChordRatio?: number; superellipseP?: number; backImage?: RGBAImage }): ImgToVaektorMesh & { voxels: { count: number; rawVolumeVoxels: number; voxelSize: number; positions: Float32Array; colors: Uint8Array; sliceT: Float32Array } };
export function toThreeBufferGeometry<G = unknown>(asset: ImgToVaektorAsset, THREE: Record<string, unknown>): G;
export function toThreeMaterial<M = unknown>(asset: ImgToVaektorAsset, THREE: Record<string, unknown>, opts?: { side?: unknown; vertexColors?: boolean; map?: unknown; normalMap?: unknown; roughness?: number; metalness?: number; alphaTest?: number }): M;
export function toThreeInstancedVoxels<I = unknown>(asset: ImgToVaektorAsset, THREE: Record<string, unknown>, opts?: { material?: unknown; color?: number; roughness?: number; metalness?: number }): I;
export function toThreeHoloStack(asset: ImgToVaektorAsset, THREE: Record<string, unknown>, opts?: { instanced?: boolean; explode?: number; side?: unknown; roughness?: number; metalness?: number }): { group: unknown; setExplode(amount?: number): void; update(t?: number, cfg?: { spin?: boolean; spinSpeed?: number; breathe?: boolean; explode?: number }): void; dispose(): void };
export function generateThreeJSCode(asset: Partial<ImgToVaektorAsset>, opts?: ImgToVaektorOptions): string;

export interface HoloStackXlAccelerator {
  wasmBytes: number;
  zeroImport: boolean;
  hasSimd128: boolean;
  memory: WebAssembly.Memory;
  exports: Record<string, unknown>;
  computePBRMaps(albedoRGBA: Uint8ClampedArray | Uint8Array, heightMap: Float32Array | ArrayLike<number>, w: number, h: number, opts?: { normalStrength?: number; roughness?: number; metallic?: number }): { normal: Uint8ClampedArray; orm: Uint8ClampedArray; depthRGBA: Uint8ClampedArray };
  computeTomography(mask: Uint8Array | ArrayLike<number>, heightMap: Float32Array | ArrayLike<number> | null, w: number, h: number, opts?: { depthRatio?: number; maxChordRatio?: number; smoothPasses?: number; srcAspect?: number | null }): TomographyField;
  cullVoxels6(mask: Uint8Array | ArrayLike<number>, zHalf: Float32Array | ArrayLike<number>, w: number, h: number, halfLayers: number, voxSize: number): { faceMask: Uint32Array; rawVolumeVoxels: number; surfaceVoxels: number; exposedFaces: number };
}
export function loadHoloStackXl(wasmSource?: string | URL | ArrayBuffer | ArrayBufferView): Promise<HoloStackXlAccelerator>;
export function setHoloStackAccelerator(accelerator: HoloStackXlAccelerator | null): HoloStackXlAccelerator | null;
export function getHoloStackAccelerator(): HoloStackXlAccelerator | null;

// --- VÆKTOR RigMesh-3D: Universal Articulated Character System ---
export type SkeletonType = 'humanoid' | 'winged' | 'mech' | 'quadruped';
export const SKELETON_TYPES: ReadonlyArray<SkeletonType>;
export const HUMANOID_BONE_NAMES: ReadonlyArray<string>;
export const HUMANOID_PARENTS: ReadonlyArray<number>;
export const WINGED_BONE_NAMES: ReadonlyArray<string>;
export const WINGED_PARENTS: ReadonlyArray<number>;
export const MECH_BONE_NAMES: ReadonlyArray<string>;
export const MECH_PARENTS: ReadonlyArray<number>;
export const QUADRUPED_BONE_NAMES: ReadonlyArray<string>;
export const QUADRUPED_PARENTS: ReadonlyArray<number>;
export const ARTICULATED_PART_NAMES: ReadonlyArray<'head' | 'torso' | 'lArm' | 'rArm' | 'lLeg' | 'rLeg'>;
export interface ArticulatedSubmesh {
  id: string;
  partGroup: number;
  vertexStart: number;
  vertexCount: number;
  indexStart: number;
  indexCount: number;
  caps?: ReadonlyArray<string>;
}
export function detectHumanoidLandmarks(mask: Uint8Array, w: number, h: number, opts?: { srcAspect?: number }): { rig: Record<string, unknown>; partMap: Uint8Array; landmarks: Record<string, unknown> };
export function detectArchetypeLandmarks(mask: Uint8Array, w: number, h: number, opts?: { srcAspect?: number; skeletonType?: SkeletonType | 'auto' }): { rig: Record<string, unknown>; partMap: Uint8Array; landmarks: Record<string, unknown> };
export function splitTurnaroundRGBA(rgba: RGBAImage): { front: RGBAImage; back: RGBAImage; splitX: number } | null;
export function buildDualViewPBRAtlas(frontInput: unknown, backInput?: unknown, opts?: Record<string, unknown>): Record<string, unknown>;
export function computeArticulatedWeights(positions: Float32Array, rig: Record<string, unknown>, partLabels?: Uint8Array | null, bounds?: Record<string, unknown> | null, opts?: { strictPartIsolation?: boolean }): { joints: Uint16Array; weights: Float32Array };
export function buildArticulatedRigMesh(image: RGBAImage, analysis: Record<string, unknown>, opts?: Record<string, unknown>): ImgToVaektorMesh & { joints: Uint16Array; weights: Float32Array; submeshes: ArticulatedSubmesh[]; rig: Record<string, unknown>; clips: ReadonlyArray<Record<string, unknown>> };
export function createHumanoidAnimationClips(rig: Record<string, unknown>): ReadonlyArray<{ name: string; label: string; duration: number; loop: boolean }>;
export function sampleArticulatedPose(rig: Record<string, unknown>, clipName?: string, timeSec?: number, overrides?: Record<string, number>): { worldPoses: Float64Array; skinPoses: Float64Array; skinDualQuats: Float32Array; bonePositions: Float32Array; twists: Float64Array };
export function solveTwoBoneArmIK(rig: Record<string, unknown>, twists: Float64Array, evalScratch: Record<string, unknown> | null | undefined, side: 'left' | 'right', targetLocal: ArrayLike<number>, poleDir?: ArrayLike<number> | null, blend?: number): { solved: boolean; dist: number; L1: number; L2: number };
export function groundRigStanceFoot(rig: Record<string, unknown>, twists: Float64Array, evalScratch?: Record<string, unknown> | null): number;
export function stepSpringBones(springState: Record<string, number>, velX?: number, velZ?: number, yawRate?: number, dt?: number, opts?: { stiffness?: number; damping?: number; windX?: number; windZ?: number; maxAngle?: number } | null): Record<string, number>;
export function solveFootSlopeIK(rig: Record<string, unknown>, twists: Float64Array, evalScratch: Record<string, unknown> | null | undefined, leftH?: number, rightH?: number, centerH?: number): { applied: boolean; leftDelta: number; rightDelta: number; pelvisDrop: number };
export function bakeClipKeyframes(rig: Record<string, unknown>, clipName?: string, fps?: number): { name: string; duration: number; times: Float32Array; boneRotations: Float32Array[] };
export function parseMinimalGLB(input: ArrayBuffer | Uint8Array): Record<string, unknown>;
export function autoRigMesh3D(positions: Float32Array, normals?: Float32Array, bounds?: Record<string, unknown> | null): { rig: Record<string, unknown>; joints: Uint16Array; weights: Float32Array };
export function adaptModelToVaektorRig(input: unknown, opts?: Record<string, unknown>): Record<string, unknown>;
export function toThreeSkinnedMesh(asset: Record<string, unknown>, THREE: Record<string, unknown>, opts?: Record<string, unknown>): { group: unknown; skinnedMesh: unknown; skeleton: unknown; bones: unknown[]; boneMap: Map<string, unknown>; playClip(clipName?: string, timeSec?: number, overrides?: Record<string, number>): unknown; setBoneEuler(boneName: string, rx?: number, ry?: number, rz?: number): boolean; resetPose(): void; dispose(): void };
export function generateThreeJSSkinnedCode(asset: Record<string, unknown>, opts?: Record<string, unknown>): string;
export function exportUnityCSharp(asset: Record<string, unknown>, opts?: Record<string, unknown>): string;
export function exportGodotGDScript(asset: Record<string, unknown>, opts?: Record<string, unknown>): string;

export const VAEKTOR_SE3_SCHEMA: 'vaektor.se3.receipt.v1';
export const XL_MIND_SE3_SCHEMA: 'xl.mind.se3.receipt.v1';
export function utf8Encode(str: string): Uint8Array;
export function sha256Bytes(bytesInput: Uint8Array | ArrayLike<number>): Uint8Array;
export function sha256Hex(input: string | Uint8Array | ArrayLike<number>): string;
export function sha512Bytes(bytesInput: Uint8Array | ArrayLike<number>): Uint8Array;
export function ed25519PublicKeyFromSeed(seed32: Uint8Array): Uint8Array;
export function ed25519Sign(messageBytes: Uint8Array, seed32: Uint8Array): Uint8Array;
export function ed25519Verify(messageBytes: Uint8Array, sig64: Uint8Array, pub32: Uint8Array): boolean;
export function canonicalJson(value: unknown): string;
export function signSe3Receipt(payload: Record<string, unknown>, seedHex: string, opts?: { schema?: string }): Record<string, unknown>;
export function verifySe3Receipt(receiptInput: Record<string, unknown> | string): {
  valid: boolean;
  schema: string | null;
  digestValid: boolean;
  signatureValid: boolean | null;
  reason: string | null;
  computedSha256: string | null;
};

export const FRUSTUM_OUTSIDE: 0;
export const FRUSTUM_INTERSECT: 1;
export const FRUSTUM_INSIDE: 2;
export interface QuantizedBVH {
  nodeCount: number;
  itemCount: number;
  rootMin: Float64Array;
  rootMax: Float64Array;
  scale: Float64Array;
  invScale: Float64Array;
  nodeBoundsI8: Int8Array;
  nodeLeft: Int32Array;
  nodeRight: Int32Array;
  nodeStart: Int32Array;
  nodeCountLeaf: Int32Array;
  itemIndices: Int32Array;
}
export function extractFrustumPlanes(viewProj: ArrayLike<number>): Float64Array;
export function testAABBFrustum(planes: Float64Array, min: ArrayLike<number>, max: ArrayLike<number>): 0 | 1 | 2;
export function testSphereFrustum(planes: Float64Array, center: ArrayLike<number>, radius: number): 0 | 1 | 2;
export function buildQuantizedBVH(
  aabbs: ArrayLike<{ min: ArrayLike<number>; max: ArrayLike<number> }> | Float32Array | Float64Array,
  opts?: { leafSize?: number }
): QuantizedBVH;
export function cullBVHFrustum(
  bvh: QuantizedBVH,
  viewProj: ArrayLike<number>
): { visibleIndices: Int32Array; testedNodes: number; culledNodes: number; totalItems: number };

// --- Fab / Quixel Megascans Zero-Dep Loader & PBR Packer ---
export const MEGASCANS_CHANNEL_PATTERNS: Readonly<Record<string, RegExp>>;
export interface MegascansClassification {
  assetName: string;
  kind: '3d-asset' | 'surface' | 'decal' | 'unknown';
  preferredLod: string;
  meshFile: string | null;
  gltfFile: string | null;
  binFile: string | null;
  metadataFile: string | null;
  maps: Record<'albedo' | 'normal' | 'roughness' | 'ao' | 'metalness' | 'displacement' | 'opacity' | 'orm' | 'gloss', string | null>;
  lods: string[];
  warnings: string[];
  fileCount: number;
  hasPbrMaps: boolean;
  readyForPbrBundle: boolean;
}
export function classifyMegascansFiles(
  fileNamesOrEntries: ArrayLike<string | { name?: string; path?: string; webkitRelativePath?: string }>,
  opts?: { lod?: string | number }
): MegascansClassification;
export function parseMegascansMetadata(jsonTextOrObj: string | Record<string, unknown>): {
  id: string;
  name: string;
  semanticTags: Record<string, unknown> | null;
  categories: string[];
  physicalSize: unknown;
  texelDensity: unknown;
  scanArea: unknown;
  maps: string[];
  lodList: string[];
};
export function extractZipEntries(buffer: ArrayBuffer | ArrayBufferView): Promise<Map<string, Uint8Array>>;
export function flipNormalMapY(rgba: Uint8Array | Uint8ClampedArray, width: number, height: number): Uint8ClampedArray;
export function heightToNormalMap(heightRgbaOrGray: Uint8Array | Uint8ClampedArray, width: number, height: number, strength?: number): Uint8ClampedArray;
export function deriveRoughnessAndAOFromAlbedo(
  albedoRgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  opts?: { roughnessBase?: number; roughnessRange?: number; aoStrength?: number; metalMode?: 'none' | 'copper-patina'; metalnessBase?: number }
): { heightMap: Uint8ClampedArray; ao: Uint8ClampedArray; roughness: Uint8ClampedArray; metalness: Uint8ClampedArray };
export function packMegascansORM(
  width: number,
  height: number,
  channels?: {
    orm?: Uint8Array | Uint8ClampedArray | null;
    ao?: Uint8Array | Uint8ClampedArray | null;
    roughness?: Uint8Array | Uint8ClampedArray | null;
    gloss?: Uint8Array | Uint8ClampedArray | null;
    metalness?: Uint8Array | Uint8ClampedArray | null;
    defaultRoughness?: number;
    defaultMetalness?: number;
  }
): Uint8ClampedArray;
export function normalizeMeshToUnitBounds<T extends { positions: Float32Array }>(
  mesh: T,
  targetExtent?: number
): T & { bounds: { min: number[]; max: number[]; center: number[]; radius: number; size: number[] } };
export function parseFabGLB(
  buffer: ArrayBuffer | ArrayBufferView,
  opts?: { normalize?: boolean; targetSize?: number }
): Record<string, unknown>;
export function inspectFabMegascansBundle(input?: {
  files?: string[];
  metadataJson?: string;
  zipBytes?: Uint8Array | ArrayBuffer;
  glbBytes?: Uint8Array | ArrayBuffer;
  lod?: string;
}): Promise<MegascansClassification & {
  activeChannels: string[];
  zipEntryCount: number;
  metadata: Record<string, unknown> | null;
  glbStats: Record<string, unknown> | null;
  licenseNote: string;
}>;

// --- Visual Oracle (Photometry, Grounding Audit & 8 Look Presets) ---
export interface LookPreset {
  readonly id: string;
  readonly label: string;
  readonly sunAzim: number;
  readonly sunElev: number;
  readonly sunColor: readonly [number, number, number];
  readonly skyTop: readonly [number, number, number];
  readonly skyHorizon: readonly [number, number, number];
  readonly fogCol: readonly [number, number, number];
  readonly fogDensity: number;
  readonly rimCol: readonly [number, number, number];
  readonly accentEmissive: readonly [number, number, number];
  readonly exposure: number;
  readonly bloomTight: number;
  readonly bloomWide: number;
  readonly grade: string;
  readonly wetness: number;
}
export const LOOK_PRESETS: Readonly<Record<string, LookPreset>>;
export const LOOK_PRESET_IDS: ReadonlyArray<string>;
export function getLookPreset(id: string): LookPreset;
export interface PhotometryReport {
  width: number;
  height: number;
  sampleCount: number;
  mean: number;
  dark: number;
  middle: number;
  bright: number;
  blackPct: number;
  whitePct: number;
  colorSpread: number;
  luminanceStd: number;
  codes: string[];
  hints: string[];
  pass: boolean;
}
export function analyzeFramePhotometry(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  opts?: { stride?: number; maxBlackPct?: number; maxWhitePct?: number; minContrast?: number; minColorSpread?: number }
): PhotometryReport;
export interface GroundingReport {
  total: number;
  groundedCount: number;
  floating: Array<{ id: string; x: number; z: number; gap: number; groundY: number }>;
  sunken: Array<{ id: string; x: number; z: number; penetration: number; ratio: number }>;
  maxGap: number;
  maxPenetration: number;
  codes: string[];
  hints: string[];
  pass: boolean;
}
export function auditSceneGrounding(
  items: Array<{ id?: string | number; x?: number; z?: number; minY?: number; maxY?: number; pos?: [number, number, number]; halfHeight?: number }>,
  groundHeightFnOrNum?: number | ((x: number, z: number) => number),
  opts?: { maxFloatGap?: number; maxSinkRatio?: number }
): GroundingReport;
export function evaluateVisualOracle(input?: {
  rgba?: Uint8Array | Uint8ClampedArray | null;
  width?: number;
  height?: number;
  items?: Array<{ id?: string | number; x?: number; z?: number; minY?: number; maxY?: number; pos?: [number, number, number]; halfHeight?: number }> | null;
  groundY?: number | ((x: number, z: number) => number);
  opts?: Record<string, unknown>;
}): { ok: boolean; photometry: PhotometryReport | null; grounding: GroundingReport | null; codes: string[]; hints: string[] };

// --- Render Passes (Analytical Capsule Body Shade) ---
export const MAX_BODY_SHADE_CAPSULES: 16;
export const CAPSULE_BODY_SHADE_GLSL: string;
export interface BodyShadeCapsule {
  a: [number, number, number];
  b: [number, number, number];
  radius: number;
  softness: number;
}
export function fitRigCapsules(
  rigOrSpecs: Record<string, unknown> | Array<Record<string, unknown>>,
  opts?: { maxCapsules?: number; softness?: number; radiusScale?: number }
): BodyShadeCapsule[];
export function packCapsuleBuffer(
  capsules: ReadonlyArray<BodyShadeCapsule>,
  maxCapsules?: number
): { count: number; capA: Float32Array; capB: Float32Array };
export function evalCapsuleShadowAnalytical(
  point: ArrayLike<number>,
  lightDir: ArrayLike<number>,
  capsules: ReadonlyArray<BodyShadeCapsule>,
  opts?: { strength?: number }
): number;

// --- Hi-Z Depth Pyramid Occlusion Culling ---
export interface HiZPyramid {
  width: number;
  height: number;
  levels: Float32Array[];
  widths: number[];
  heights: number[];
}
export function createHiZPyramid(width?: number, height?: number): HiZPyramid;
export function clearHiZPyramid(pyramid: HiZPyramid): void;
export function buildHiZMips(pyramid: HiZPyramid): HiZPyramid;
export function rasterizeOccludersToHiZ(
  pyramid: HiZPyramid,
  occluderAABBs: Array<{ min: ArrayLike<number>; max: ArrayLike<number> }>,
  viewProj: ArrayLike<number>
): HiZPyramid;
export function testAABBHiZ(
  pyramid: HiZPyramid,
  min: ArrayLike<number>,
  max: ArrayLike<number>,
  viewProj: ArrayLike<number>,
  bias?: number
): boolean;
export function cullBVHFrustumAndHiZ(
  bvh: QuantizedBVH,
  viewProj: ArrayLike<number>,
  hiZPyramid?: HiZPyramid | null,
  opts?: { bias?: number }
): {
  visibleIndices: Int32Array;
  testedNodes: number;
  culledNodes: number;
  frustumCulledNodes: number;
  occlusionCulledNodes: number;
  totalItems: number;
};

// --- Spatial Meshlet Clusters & Optional WebGPU Compute ---
export interface MeshletCluster {
  id: number;
  firstTri: number;
  triCount: number;
  firstIndex: number;
  indexCount: number;
  center: [number, number, number];
  radius: number;
  min: [number, number, number];
  max: [number, number, number];
  coneAxis: [number, number, number];
  coneCutoff: number;
  color: [number, number, number];
}
export interface MeshletClusterSet {
  clusters: MeshletCluster[];
  clusterCount: number;
  totalTris: number;
  maxTris: number;
  clusterIndices: Uint16Array | Uint32Array;
  bounds: { min: [number, number, number]; max: [number, number, number] };
}
export function buildMeshletClusters(
  mesh: { positions: Float32Array; normals?: Float32Array; indices: Uint16Array | Uint32Array },
  opts?: { maxTris?: number }
): MeshletClusterSet;
export function cullMeshletClusters(
  meshletSet: MeshletClusterSet,
  viewProj: ArrayLike<number>,
  camPos?: ArrayLike<number>,
  hiZPyramid?: HiZPyramid | null,
  opts?: { backfaceCull?: boolean; hiZBias?: number }
): {
  visibleClusterIds: Int32Array;
  visibleCount: number;
  totalClusters: number;
  visibleTris: number;
  totalTris: number;
  frustumCulled: number;
  coneCulled: number;
  hiZCulled: number;
  cullPct: number;
};
export function packMeshletBuffersForGPU(meshletSet: MeshletClusterSet): {
  count: number;
  boundsAndCones: Float32Array;
  drawArgs: Uint32Array;
};

// --- RaySynapse TypeScript Exporter ---
export function exportRaySynapseTS(
  asset: Record<string, unknown>,
  opts?: { name?: string; look?: string; glbPath?: string; mode?: string }
): string;

// --- Optional WebGPU Meshlet Compute Backend ---
export const WEBGPU_MESHLET_WORKGROUP_SIZE: 64;
export const WEBGPU_CULL_UNIFORM_BYTES: 128;
export const WEBGPU_MESHLET_CULL_WGSL: string;
export function isWebGPUMeshletsSupported(nav?: { gpu?: { requestAdapter?: unknown } } | null): boolean;
export function buildCullUniformBuffer(
  planes: Float32Array | ReadonlyArray<ArrayLike<number>>,
  camPos?: ArrayLike<number>,
  clusterCount?: number,
  backfaceCull?: boolean
): ArrayBuffer;
export interface WebGPUMeshletCullResult {
  backend: 'webgpu' | 'cpu';
  fallbackReason: string | null;
  visibleMask: Uint32Array;
  visibleClusterIds: Int32Array;
  visibleCount: number;
  totalClusters: number;
  visibleTris: number;
  totalTris: number;
  frustumCulled: number | null;
  coneCulled: number | null;
  hiZCulled: number;
  cullPct: number;
  dispatchWorkgroups: number;
}
export interface WebGPUMeshletCuller {
  backend: 'webgpu' | 'cpu';
  available: boolean;
  reason: string | null;
  workgroupSize: number;
  cull(
    meshletSet: MeshletClusterSet,
    viewProj: ArrayLike<number>,
    camPos?: ArrayLike<number>,
    cullOpts?: { backfaceCull?: boolean; hiZPyramid?: HiZPyramid | null; hiZBias?: number }
  ): Promise<WebGPUMeshletCullResult>;
  destroy(): void;
}
export function createWebGPUMeshletCuller(opts?: {
  device?: Record<string, unknown> | null;
  wgslSource?: string | null;
  wgslUrl?: string | null;
  navigator?: { gpu?: { requestAdapter?: (opts?: Record<string, unknown>) => Promise<Record<string, unknown> | null> } } | null;
  adapterOptions?: Record<string, unknown>;
}): Promise<WebGPUMeshletCuller>;

// --- CHRONO AETHER XL WASM32 SIMD128 Runtime ---
export function stepChronoSwarmJS(
  params: Float32Array,
  out32: Float32Array,
  n: number,
  t: number,
  cx: number,
  cz: number,
  radMul: number,
  vortexN: number
): Float32Array;
export function stepChronoDebrisJS(
  state: Float32Array,
  out32: Float32Array,
  n: number,
  dt: number,
  gravity: number,
  bounce: number,
  damp: number
): Float32Array;
export interface ChronoXlArenas {
  maxSwarm: number;
  maxDebris: number;
  readonly swarmParams: Float32Array;
  readonly swarmOut: Float32Array;
  readonly debrisState: Float32Array;
  readonly debrisOut: Float32Array;
  stepSwarm(n: number, t: number, cx: number, cz: number, radMul: number, vortexN: number): Float32Array;
  stepDebris(n: number, dt: number, gravity?: number, bounce?: number, damp?: number): Float32Array;
}
export function loadChronoXl(wasmSource?: string | URL | ArrayBuffer | ArrayBufferView): Promise<{
  wasmBytes: number;
  zeroImport: true;
  hasSimd128: true;
  memory: WebAssembly.Memory;
  exports: Record<string, unknown>;
  createArenas(maxSwarm?: number, maxDebris?: number): ChronoXlArenas;
}>;

// --- Visual Oracle Craft HTML Static Auditor ---
export interface CraftHtmlAuditEntry {
  id: string;
  severity: 'defect' | 'warning';
  message: string;
  fix: string;
}
export interface CraftHtmlAuditResult {
  ok: boolean;
  score: number;
  checks: Array<{ id: string; ok: boolean; severity: 'defect' | 'warning'; message: string }>;
  defects: CraftHtmlAuditEntry[];
  warnings: CraftHtmlAuditEntry[];
  summary: string;
}
export function auditCraftHtml(htmlSource?: string, opts?: Record<string, unknown>): CraftHtmlAuditResult;

// --- Procedural Foley & Ambience Synthesizer (foley-synth) ---
export interface FoleyPreset {
  readonly kind: 'bed' | 'transient' | 'modal' | 'texture' | 'impact';
  readonly baseFreq: number;
  readonly decayMs: number;
  readonly filterType: string;
  readonly cutoffHz: number;
  readonly q: number;
  readonly noiseMix: number;
  readonly reverbSend: number;
  readonly delaySend: number;
  readonly gain: number;
  readonly description: string;
}
export const FOLEY_PRESETS: Readonly<Record<string, FoleyPreset>>;
export function generateNoiseSamples(kind?: 'white' | 'pink' | 'brown', length?: number, seed?: number): Float32Array;
export function generateHallImpulse(sampleRate?: number, durationSec?: number, decay?: number, seed?: number): {
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
  durationSec: number;
};
export function buildFoleyGraphSpec(presetId?: string): {
  presetId: string;
  preset: FoleyPreset;
  nodes: string[];
  graph: Record<string, unknown>;
  codeSnippet: string;
};
export interface FoleySynth {
  readonly isSupported: boolean;
  readonly isUnlocked: boolean;
  unlock(): Promise<boolean>;
  trigger(presetId: string, opts?: { gain?: number; pitch?: number; freq?: number; decayMs?: number }): boolean;
  setBed(presetId: string, level?: number): boolean;
  setMuted(nextMuted: boolean): void;
  dispose(): void;
  getActiveVoices(): number;
}
export function createFoleySynth(opts?: { seed?: number; maxVoices?: number; masterGain?: number }): FoleySynth;

// --- Editorial Craft Tokens, CSS Builder, Lifecycle & Canvas Failover (craft-tokens) ---
export interface CraftPalette {
  readonly id: string;
  readonly label: string;
  readonly mode: 'dark' | 'light';
  readonly bg: string;
  readonly surface: string;
  readonly surfaceAlt: string;
  readonly ink: string;
  readonly inkMuted: string;
  readonly accent: string;
  readonly accentSoft: string;
  readonly border: string;
  readonly grainOpacity: number;
  readonly fontDisplay: string;
  readonly fontBody: string;
  readonly fontMono: string;
}
export const CRAFT_PALETTES: Readonly<Record<string, CraftPalette>>;
export function mulberry32(seed?: number): () => number;
export function buildGrainDataURI(kind?: 'paper' | 'film' | 'plaster' | 'linen' | 'noise', opacity?: number, size?: number): string;
export function buildCraftCSS(opts?: { palette?: string | CraftPalette; scope?: string; includeReset?: boolean; includeFoil?: boolean }): string;
export function createSafeStorage(namespace?: string): {
  get<T = unknown>(key: string, fallback?: T): T;
  set(key: string, value: unknown): boolean;
  remove(key: string): boolean;
};
export interface LifecycleState {
  running: boolean;
  paused: boolean;
  reducedMotion: boolean;
  attractMode: boolean;
  elapsedSec: number;
  frameCount: number;
  dt: number;
}
export interface LifecycleController {
  start(): void;
  stop(): void;
  isPaused(): boolean;
  isReducedMotion(): boolean;
  isAttractMode(): boolean;
  notifyInteraction(): void;
  computeDpr(w: number, h: number, rawDpr?: number, isCoarse?: boolean): number;
  tick(rawDt?: number): LifecycleState;
  getState(): LifecycleState;
}
export function createLifecycleController(opts?: {
  onFrame?: ((dt: number, state: LifecycleState) => void) | null;
  onPause?: ((state: LifecycleState) => void) | null;
  onResume?: ((state: LifecycleState) => void) | null;
  onIdleChange?: ((attract: boolean, state: LifecycleState) => void) | null;
  idleMs?: number;
  maxDprFine?: number;
  maxDprCoarse?: number;
  maxPixels?: number;
  dtMax?: number;
}): LifecycleController;
export function swapCanvasTo2D(canvas: unknown): { canvas: unknown; ctx: unknown };

// --- Craft Simulation Kernels & XL WASM32 SIMD128 Loader (sim-kernels) ---
export interface BoidsState {
  count: number;
  width: number;
  height: number;
  depth: number;
  is2D: boolean;
  cellSize: number;
  gx: number;
  gy: number;
  gz: number;
  numCells: number;
  px: Float32Array;
  py: Float32Array;
  pz: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  vz: Float32Array;
  ax: Float32Array;
  ay: Float32Array;
  az: Float32Array;
  cellCounts: Uint32Array;
  cellOffsets: Uint32Array;
  cellCursor: Uint32Array;
  sortedIndices: Uint32Array;
  agentCell: Uint32Array;
}
export function createBoidsState(
  count?: number,
  opts?: { width?: number; height?: number; depth?: number; cellSize?: number; seed?: number },
): BoidsState;
export function stepBoids(
  state: BoidsState,
  dt?: number,
  opts?: {
    perception?: number;
    separationDist?: number;
    cohesion?: number;
    alignment?: number;
    separation?: number;
    boundsWeight?: number;
    targetWeight?: number;
    target?: ArrayLike<number> | null;
    maxSpeed?: number;
    minSpeed?: number;
    maxForce?: number;
    margin?: number;
  },
): BoidsState;
export interface WaveField {
  width: number;
  height: number;
  prev: Float32Array;
  curr: Float32Array;
  next: Float32Array;
  time: number;
}
export function createWaveField(width?: number, height?: number): WaveField;
export function splatWaveImpulse(field: WaveField, u?: number, v?: number, radius?: number, strength?: number): WaveField;
export function stepWaveField(field: WaveField, dt?: number, opts?: { damping?: number; waveSpeed?: number }): WaveField;
export interface GrayScottPreset {
  readonly f: number;
  readonly k: number;
  readonly du: number;
  readonly dv: number;
  readonly label: string;
}
export const GRAY_SCOTT_PRESETS: Readonly<Record<string, GrayScottPreset>>;
export interface GrayScottState {
  width: number;
  height: number;
  u: Float32Array;
  v: Float32Array;
  uNext: Float32Array;
  vNext: Float32Array;
  preset: string;
  params: { f: number; k: number; du: number; dv: number; label: string };
  stepCount: number;
}
export function createGrayScottState(width?: number, height?: number, preset?: string, seed?: number): GrayScottState;
export function stepGrayScott(state: GrayScottState, steps?: number, opts?: { f?: number; k?: number; du?: number; dv?: number; dt?: number }): GrayScottState;
export function chladniField(x: number, y: number, n?: number, m?: number, mode?: 'square' | 'circular'): number;
export interface ChladniGrains {
  count: number;
  px: Float32Array;
  py: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  seed: number;
}
export function createChladniGrains(count?: number, seed?: number): ChladniGrains;
export function stepChladniGrains(
  grains: ChladniGrains,
  dt?: number,
  opts?: { n?: number; m?: number; mode?: 'square' | 'circular'; excitation?: number; damping?: number },
): ChladniGrains;
export interface LBM2DState {
  width: number;
  height: number;
  omega: number;
  inflow: number;
  smagorinsky: number;
  f: Float32Array;
  fTmp: Float32Array;
  obstacle: Uint8Array;
  rho: Float32Array;
  ux: Float32Array;
  uy: Float32Array;
  speed: Float32Array;
  stepCount: number;
}
export function createLBM2D(
  width?: number,
  height?: number,
  opts?: { omega?: number; inflow?: number; smagorinsky?: number },
): LBM2DState;
export function stepLBM2D(lbm: LBM2DState, steps?: number): LBM2DState;
export function curlNoise2D(x: number, y: number, seed?: number): [number, number];
export function dijkstraGrid(
  costs: ArrayLike<number>,
  width: number,
  height: number,
  startIdx: number,
  goalIdx: number,
): { path: Int32Array; cost: number; visited: number };
export function evalLogSpaceZoom(
  logScale: number,
  anchor?: [number, number] | { x?: number; y?: number },
  worldPoints?: Array<[number, number] | { x?: number; y?: number }>,
): {
  scaleMeters: number;
  exponent: number;
  label: string;
  projected: Array<{ x: number; y: number; visible: boolean }>;
};
export interface CraftXlBackend {
  backend: 'js' | 'xl-simd128';
  stats: {
    wasmBytes: number;
    zeroImport: boolean;
    hasSimd128: boolean;
    exports: string[];
    lastWaveMs: number;
    lastChladniMs: number;
    calls: number;
  };
  stepWave(prev: Float32Array, curr: Float32Array, next: Float32Array, w: number, h: number, c2: number, damp: number): Float32Array;
  stepChladni(px: Float32Array, py: Float32Array, vx: Float32Array, vy: Float32Array, count: number, n: number, m: number, dt: number, exc: number, damp: number): { px: Float32Array; py: Float32Array; vx: Float32Array; vy: Float32Array };
}
export function loadCraftXl(wasmUrl?: string | URL | ArrayBuffer | ArrayBufferView | null): Promise<CraftXlBackend>;

// --- GLSL ES 3.00 Craft Shader Library (shader-craft) ---
export const THIN_FILM_IRIDESCENCE_GLSL: string;
export const CHROMATIC_CAUSTICS_GLSL: string;
export const DROP_FISHEYE_REFRACTION_GLSL: string;
export const HALFTONE_DITHER_GLSL: string;
export const INK_WASH_PAPER_GLSL: string;
export const BILINEAR_BLUR5_GLSL: string;
export const PSEUDO_HDR_BLOOM_GLSL: string;
export const SILHOUETTE_RIM_GLSL: string;
export const PERIODIC_SHADOW_ATLAS_GLSL: string;
export interface CraftShaderSnippet {
  readonly id: string;
  readonly title: string;
  readonly glsl: string;
  readonly description: string;
  readonly uniforms: ReadonlyArray<string>;
}
export const CRAFT_SHADER_SNIPPETS: Readonly<Record<string, CraftShaderSnippet>>;
export function evalThinFilmRGB(cosTheta: number, thicknessNm?: number, iorFilm?: number): [number, number, number];
export function evalBayer4(x: number, y: number): number;

// --- SE(3) Control, Lie Algebra & IK (se3-control) ---
export function adjointSE3(pose: ArrayLike<number>): Float64Array;
export function adjointInvSE3(pose: ArrayLike<number>): Float64Array;
export function coadjointSE3(pose: ArrayLike<number>): Float64Array;
export function smallAdjointSE3(twist: ArrayLike<number>): Float64Array;
export function lieBracketSE3(xi1: ArrayLike<number>, xi2: ArrayLike<number>): Float64Array;
export function se3PDController(
  currentPose: ArrayLike<number>,
  targetPose: ArrayLike<number>,
  currentTwist: ArrayLike<number>,
  targetTwist?: ArrayLike<number>,
  opts?: {
    kp?: number | ArrayLike<number>;
    kd?: number | ArrayLike<number>;
    maxForce?: number;
    maxTorque?: number;
    maxWrench?: number;
    dt?: number;
    frame?: 'body' | 'spatial';
  },
): { errorTwist: Float64Array; wrench: Float64Array; nextTwist: Float64Array };
export function minimumJerkSE3(poseA: ArrayLike<number>, poseB: ArrayLike<number>, u: number, duration?: number): {
  pose: Float64Array;
  twist: Float64Array;
  accel: Float64Array;
};
export function trapezoidalProfileSE3(
  poseA: ArrayLike<number>,
  poseB: ArrayLike<number>,
  t: number,
  opts?: { vMax?: number; aMax?: number },
): { pose: Float64Array; twist: Float64Array; phase: 'accel' | 'cruise' | 'decel' | 'done'; duration: number; s: number };
export function slerpSquad(poses: ReadonlyArray<ArrayLike<number>>, u: number): Float64Array;
export function solveFABRIK(
  points: ReadonlyArray<ArrayLike<number>>,
  lengths: ArrayLike<number>,
  target: ArrayLike<number>,
  opts?: { iterations?: number; tolerance?: number; pole?: ArrayLike<number> | null },
): { points: Float64Array[]; error: number; iterations: number; converged: boolean };
export function solveCCDIK(
  chain: ReadonlyArray<ChainJoint>,
  target: ArrayLike<number>,
  opts?: { iterations?: number; tolerance?: number; limits?: ReadonlyArray<Record<string, unknown>> | null },
): { angles: Float64Array; positions: Float64Array[]; error: number; converged: boolean };
export function bchComposeTwists(xi1: ArrayLike<number>, xi2: ArrayLike<number>, order?: number): Float64Array;
export function se3RightJacobian(twist: ArrayLike<number>): Float64Array;
export function se3RightJacobianInv(twist: ArrayLike<number>): Float64Array;
export function handEyeCalibrateAXZB(
  posesA: ReadonlyArray<ArrayLike<number>>,
  posesB: ReadonlyArray<ArrayLike<number>>,
): { poseX: Float64Array; rotError: number; transError: number; residual: number };
export function computeManipulability(jacobian6xN: ArrayLike<number>, cols?: number): {
  yoshikawa: number;
  conditionNumber: number;
  minSigma: number;
  maxSigma: number;
  isSingular: boolean;
};
export function solveNullSpaceIK(
  jacobian6xN: ArrayLike<number>,
  cols: number,
  taskErr6: ArrayLike<number>,
  qDotSecondary?: ArrayLike<number> | null,
  opts?: { damping?: number },
): Float64Array;
export function projectToSO3Polar(mat3x3: ArrayLike<number>): Float64Array;
export function evalSE3Bezier(controlPoses: ReadonlyArray<ArrayLike<number>>, u: number): Float64Array;
export function computeGeodesicVelocityStats(poses: ReadonlyArray<ArrayLike<number>>, dt?: number): {
  maxLinSpeed: number;
  meanLinSpeed: number;
  maxAngSpeed: number;
  meanAngSpeed: number;
  maxAngAccel: number;
  arcLength: number;
  samples: number;
};
export function evalDualInertiaTensor(mass: number, inertia3x3: ArrayLike<number>, com?: ArrayLike<number>): Float64Array;
export function detectGimbalRisk(pose: ArrayLike<number>, opts?: { thresholdDeg?: number; order?: 'XYZ' | 'ZYX' }): {
  pitchDeg: number;
  marginToPoleDeg: number;
  atRisk: boolean;
  quaternionFallbackRecommended: boolean;
};

// --- Pro Computational Geometry (geometry-pro) ---
export function rayTriangleIntersectMT(
  orig: ArrayLike<number>,
  dir: ArrayLike<number>,
  v0: ArrayLike<number>,
  v1: ArrayLike<number>,
  v2: ArrayLike<number>,
  options?: { cullBackface?: boolean; maxT?: number; eps?: number },
): { hit: boolean; t: number; u?: number; v?: number; point?: [number, number, number] };
export function buildMeshBVH(mesh: { positions: ArrayLike<number>; indices: ArrayLike<number> }, options?: { leafSize?: number }): {
  nodes: unknown[];
  triIndices: Int32Array;
  triCount: number;
  bounds: Record<string, unknown>;
  depth: number;
};
export function raycastMeshBVH(
  bvh: Record<string, unknown>,
  mesh: { positions: ArrayLike<number>; indices: ArrayLike<number> },
  orig: ArrayLike<number>,
  dir: ArrayLike<number>,
  options?: { cullBackface?: boolean; maxT?: number },
): { hit: boolean; t: number; triIndex?: number; u?: number; v?: number; point?: [number, number, number]; normal?: [number, number, number]; visited: number };
export function closestPointOnTriangle(
  p: ArrayLike<number>,
  a: ArrayLike<number>,
  b: ArrayLike<number>,
  c: ArrayLike<number>,
): { point: [number, number, number]; distSq: number; bary: [number, number, number] };
export function gjkIntersect(
  vertsA: ArrayLike<number> | ReadonlyArray<ArrayLike<number>>,
  vertsB: ArrayLike<number> | ReadonlyArray<ArrayLike<number>>,
  options?: { maxIters?: number },
): { intersecting: boolean; simplex: number[][]; iterations: number; closestDistance: number };
export function epaPenetration(
  vertsA: ArrayLike<number> | ReadonlyArray<ArrayLike<number>>,
  vertsB: ArrayLike<number> | ReadonlyArray<ArrayLike<number>>,
  simplex: ReadonlyArray<ArrayLike<number>>,
  options?: { maxIters?: number; tol?: number },
): { normal: [number, number, number]; depth: number; iterations: number; converged: boolean };
export function computeConvexHull3D(points: ArrayLike<number> | ReadonlyArray<ArrayLike<number>>): {
  positions: Float32Array;
  indices: Uint32Array;
  vertexCount: number;
  triCount: number;
  volume: number;
};
export function simplifyMeshQEM(mesh: MeshData, targetRatio?: number): {
  positions: Float32Array;
  indices: Uint16Array | Uint32Array;
  normals: Float32Array;
  origTris: number;
  outTris: number;
  maxError: number;
};
export function weldMeshVertices(mesh: MeshData, epsilon?: number): MeshData & { weldedCount: number };
export function computeMeshVolumeAndCentroid(mesh: { positions: ArrayLike<number>; indices: ArrayLike<number> }): {
  signedVolume: number;
  volume: number;
  surfaceArea: number;
  centroid: [number, number, number];
  isClosedHint: boolean;
};
export function computeVertexAO(mesh: { positions: ArrayLike<number>; normals?: ArrayLike<number>; indices: ArrayLike<number> }, options?: { samples?: number; radius?: number; bias?: number; seed?: number }): Float32Array;
export function packRectanglesShelf(
  rects: ReadonlyArray<{ id?: string | number; w: number; h: number }>,
  options?: { maxWidth?: number; maxHeight?: number; padding?: number; sort?: boolean },
): { width: number; height: number; placements: Array<{ id?: string | number; index: number; x: number; y: number; w: number; h: number }>; efficiency: number; overflow: boolean };
export function distanceToMeshBVH(
  bvh: Record<string, unknown>,
  mesh: { positions: ArrayLike<number>; indices: ArrayLike<number> },
  point: ArrayLike<number>,
): { distance: number; point: [number, number, number]; triIndex: number; bary: [number, number, number] };
export function laplacianSmoothMesh(mesh: MeshData, options?: { iterations?: number; lambda?: number; mu?: number; taubin?: boolean }): MeshData;
export function extractSilhouetteEdges(mesh: { positions: ArrayLike<number>; indices: ArrayLike<number> }, viewPos: ArrayLike<number>): {
  edges: Array<Record<string, unknown>>;
  edgeCount: number;
};
export function generateLODChain(mesh: MeshData, ratios?: ReadonlyArray<number>): Array<{ level: number; ratio: number; mesh: Record<string, unknown>; triCount: number }>;
export function computeOBBFromPoints(points: ArrayLike<number> | ReadonlyArray<ArrayLike<number>>): {
  center: [number, number, number];
  axes: [[number, number, number], [number, number, number], [number, number, number]];
  halfExtents: [number, number, number];
  volume: number;
};
export function voxelizeMeshSurface(
  mesh: { positions: ArrayLike<number>; indices: ArrayLike<number> },
  options?: { resolution?: number; voxelSize?: number; padding?: number },
): { dims: [number, number, number]; voxels: Uint8Array; bounds: Record<string, unknown>; occupiedCount: number };
export function extractSurfaceNetsFromField(field: ArrayLike<number>, nx: number, ny: number, nz: number, iso?: number): MeshData;
export function generateTubeAlongSpline(
  points: ReadonlyArray<ArrayLike<number>>,
  options?: { radius?: number; radialSegs?: number; tubularSegs?: number; closed?: boolean },
): MeshData;
export function computeUVStretchMetrics(mesh: { positions: ArrayLike<number>; uvs: ArrayLike<number>; indices: ArrayLike<number> }): {
  meanStretch: number;
  maxStretch: number;
  areaDistortion: number;
  zeroAreaTris: number;
};
export function exportSTLBinary(mesh: { positions: ArrayLike<number>; indices: ArrayLike<number> }, options?: { header?: string }): Uint8Array;
export function parseSTLBinary(bytes: Uint8Array | ArrayBuffer | ArrayBufferView): {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint16Array | Uint32Array;
  triCount: number;
  header: string;
};

// --- Animation Graph & Motion Matching (anim-graph) ---
export function createAnimStateMachine(opts?: { states: Record<string, unknown> | ReadonlyArray<Record<string, unknown>>; transitions?: ReadonlyArray<Record<string, unknown>>; initialState?: string }): Record<string, unknown>;
export function stepAnimStateMachine(sm: Record<string, unknown>, dt: number, params?: Record<string, unknown>): Record<string, unknown>;
export function crossFadePosesSE3(poseA: ArrayLike<number>, poseB: ArrayLike<number>, alpha: number): Float64Array;
export function additivePoseBlend(basePose: ArrayLike<number>, additivePose: ArrayLike<number>, refPose: ArrayLike<number>, weight?: number): Float64Array;
export function blendSpace1D(samples: ReadonlyArray<{ value: number; pose: ArrayLike<number> }>, param: number): {
  pose: Float64Array;
  weights: number[];
  indices: number[];
};
export function blendSpace2D(samples: ReadonlyArray<{ x: number; y: number; pose: ArrayLike<number> }>, x: number, y: number): {
  pose: Float64Array;
  weights: number[];
  indices: number[];
};
export function extractRootMotionDelta(prevRootPose: ArrayLike<number>, currRootPose: ArrayLike<number>): {
  deltaTwist: Float64Array;
  deltaYaw: number;
  horizontalDelta: [number, number];
  localDeltaPose: Float64Array;
};
export function solveFootLockIK(footPos: ArrayLike<number>, groundY: number, opts?: { ankleHeight?: number; lockWeight?: number }): {
  targetPos: [number, number, number];
  locked: boolean;
  offsetY: number;
};
export function solveLookAtConstraint(
  headPose: ArrayLike<number>,
  targetPos: ArrayLike<number>,
  opts?: { maxYawRad?: number; maxPitchRad?: number; weight?: number },
): Float64Array;
export function createSpringDamperSE3(initialPose?: ArrayLike<number>): { pose: Float64Array; velocity: Float64Array };
export function stepSpringDamperSE3(
  state: { pose: Float64Array; velocity: Float64Array },
  targetPose: ArrayLike<number>,
  dt: number,
  opts?: { stiffness?: number; damping?: number },
): { pose: Float64Array; velocity: Float64Array };
export function retargetHumanoidPose(
  sourcePose: ArrayLike<number>,
  sourceMap: Record<string, number>,
  targetMap: Record<string, number>,
  opts?: { scale?: number },
): Float64Array;
export function computeBoneMasks(
  boneCount: number,
  parents: ArrayLike<number>,
  rootBoneIndices: ArrayLike<number>,
  opts?: { weights?: ArrayLike<number> | null },
): Float32Array;
export function evaluateAnimEvents(
  events: ReadonlyArray<{ time: number; name?: string; [k: string]: unknown }>,
  prevTime: number,
  currTime: number,
  opts?: { loopDuration?: number },
): Array<Record<string, unknown>>;
export function applyHitstopAndTimeScale(dt: number, opts?: { hitstopRemaining?: number; timeScale?: number }): {
  effectiveDt: number;
  hitstopRemaining: number;
  frozen: boolean;
};
export function bakeAnimClipToVKP1(clip: Record<string, unknown>, opts?: { boneIndex?: number; fps?: number }): {
  bytes: Uint8Array;
  boneIndex: number;
  frameCount: number;
  magic: 'VKP1';
};
export function detectFootSkate(
  footPositions: ReadonlyArray<ArrayLike<number>>,
  contactFlags: ArrayLike<number | boolean>,
  dt?: number,
  opts?: { maxSlipSpeed?: number },
): { maxSlip: number; meanSlip: number; skateFrames: number; totalContactFrames: number; pass: boolean };
export function generateProceduralBreathOverlay(
  time: number,
  boneCount: number,
  opts?: { spineIdx?: number; chestIdx?: number; headIdx?: number; amplitude?: number },
): Float64Array;
export function solveAimOffset2D(
  basePose: ArrayLike<number>,
  yawNorm: number,
  pitchNorm: number,
  opts?: { maxYawRad?: number; maxPitchRad?: number },
): Float64Array;
export function compressAnimClipKeyframes(
  frames: ReadonlyArray<{ t: number; poses: ArrayLike<number> } | ArrayLike<number>>,
  opts?: { posTol?: number; rotTolRad?: number },
): { keptIndices: number[]; frames: unknown[]; ratio: number; maxPosErr: number; maxRotErr: number };
export function createMotionMatcherIndex(clips: ReadonlyArray<Record<string, unknown>>): Record<string, unknown>;
export function queryMotionMatch(
  index: Record<string, unknown>,
  queryFeature: ArrayLike<number>,
  opts?: { weights?: ArrayLike<number> | null },
): { clipIndex: number; frameIndex: number; cost: number; secondBestCost: number };
export function blendLayeredSkeleton(
  basePose: ArrayLike<number>,
  layers: ReadonlyArray<{ pose: ArrayLike<number>; mask?: ArrayLike<number>; weight?: number; mode?: 'override' | 'additive'; refPose?: ArrayLike<number> }>,
): Float64Array;

// --- Unified Physics World & Navigation (physics-world) ---
export function createSpatialHashGrid3D(cellSize?: number): Record<string, unknown>;
export function createRigidBodyWorld(opts?: { gravity?: ArrayLike<number>; floorY?: number }): Record<string, unknown>;
export function addRigidBody(world: Record<string, unknown>, opts?: Record<string, unknown>): Record<string, unknown>;
export function resolveSphereSphereContact(a: Record<string, unknown>, b: Record<string, unknown>): Record<string, unknown> | null;
export function resolveBoxPlaneContacts(body: Record<string, unknown>, planeNormal?: ArrayLike<number>, planeD?: number): {
  hit: boolean;
  contacts: Array<{ point: [number, number, number]; depth: number; normal: [number, number, number] }>;
  maxDepth: number;
};
export function addDistanceJoint(world: Record<string, unknown>, idA: string | number, idB: string | number, restLength?: number | null, opts?: { compliance?: number }): Record<string, unknown>;
export function addHingeJoint(world: Record<string, unknown>, idA: string | number, idB: string | number, anchor: ArrayLike<number>, opts?: Record<string, unknown>): Record<string, unknown>;
export function stepRigidBodyWorld(world: Record<string, unknown>, dt?: number, opts?: { substeps?: number; jointIterations?: number }): Record<string, unknown>;
export function sweptSphereCast(
  origin: ArrayLike<number>,
  delta: ArrayLike<number>,
  radius: number,
  spheres?: ReadonlyArray<Record<string, unknown>>,
  opts?: { floorY?: number | null },
): { hit: boolean; t: number; point: [number, number, number] | null; normal: [number, number, number] | null; hitId: string | number | null };
export function serializePhysicsSnapshot(world: Record<string, unknown>): Record<string, unknown>;
export function restorePhysicsSnapshot(snapshot: Record<string, unknown> | string): Record<string, unknown>;
export function auditPhysicsEnergy(world: Record<string, unknown>): { kinetic: number; potential: number; total: number; maxSpeed: number; finite: boolean };
export function buildNavMeshFromGrid(walkable: ArrayLike<number | boolean>, width: number, height: number, opts?: { cellSize?: number }): {
  width: number;
  height: number;
  cellSize: number;
  walkable: Uint8Array;
  cellCount: number;
  walkableCount: number;
};
export function findNavPathAStar(nav: Record<string, unknown>, start: ArrayLike<number>, goal: ArrayLike<number>): { path: Array<[number, number]>; cost: number; visited: number; found: boolean };
export function smoothNavPathFunnel(nav: Record<string, unknown>, path: ReadonlyArray<ArrayLike<number>>): Array<[number, number]>;
export function buildFlowField2D(costs: ArrayLike<number>, width: number, height: number, goalX: number, goalY: number): {
  width: number;
  height: number;
  dist: Float32Array;
  dirX: Float32Array;
  dirY: Float32Array;
};
export function stepORCAAgents(
  agents: ReadonlyArray<Record<string, unknown>>,
  dt?: number,
  opts?: { neighborDist?: number; maxSpeed?: number; timeHorizon?: number },
): Array<Record<string, unknown>>;
export function createCharacterController(opts?: Record<string, unknown>): Record<string, unknown>;
export function moveCharacter(cc: Record<string, unknown>, wishDelta: ArrayLike<number>, colliders?: ReadonlyArray<Record<string, unknown>>, dt?: number): Record<string, unknown>;
export function createBuoyancyVolume(opts?: Record<string, unknown>): Record<string, unknown>;
export function applyBuoyancy(body: Record<string, unknown>, volume: Record<string, unknown>, dt?: number): Record<string, unknown>;
export function createRopeChainXPBD(
  points: ReadonlyArray<ArrayLike<number>>,
  opts?: { segmentLength?: number | null; fixedFirst?: boolean; fixedLast?: boolean; compliance?: number },
): Record<string, unknown>;
export function stepRopeChain(
  rope: Record<string, unknown>,
  dt?: number,
  opts?: { gravity?: ArrayLike<number>; iterations?: number; damping?: number },
): Record<string, unknown>;
export function computeBallisticArc(
  origin: ArrayLike<number>,
  target: ArrayLike<number>,
  speed: number,
  opts?: { gravity?: number; highArc?: boolean },
): { solvable: boolean; velocity: [number, number, number] | null; flightTime: number; apexY: number };
export function createSpringSuspensionVehicle(opts?: Record<string, unknown>): Record<string, unknown>;
export function stepVehicleRaycast(
  veh: Record<string, unknown>,
  dt?: number,
  opts?: { groundY?: number; throttle?: number; steer?: number },
): { pos: number[]; vel: number[]; groundedWheels: number; yaw: number; pitch: number; roll: number };
export function applyExplosionImpulse(bodies: ReadonlyArray<Record<string, unknown>>, center: ArrayLike<number>, force: number, radius: number, opts?: { falloff?: number }): { affected: number };
export function createTriggerVolume(opts?: Record<string, unknown>): Record<string, unknown>;
export function evaluateTriggers(
  triggers?: ReadonlyArray<Record<string, unknown>>,
  entities?: ReadonlyArray<Record<string, unknown>>,
  prevInsideMap?: Map<string, Set<string | number>>,
): {
  entered: Array<{ triggerId: string | number; entityId: string | number }>;
  stayed: Array<{ triggerId: string | number; entityId: string | number }>;
  exited: Array<{ triggerId: string | number; entityId: string | number }>;
  insideMap: Map<string, Set<string | number>>;
};
export function computeImpactDamage(
  relSpeed: number,
  massA?: number,
  massB?: number,
  opts?: { threshold?: number; scale?: number; criticalThreshold?: number },
): { damage: number; impulse: number; critical: boolean };
export function stepSoftBodyTetraXPBD(
  state: Record<string, unknown>,
  dt?: number,
  opts?: { iterations?: number; stiffness?: number; floorY?: number; gravity?: number },
): Record<string, unknown>;

// --- Physics XL WASM32 SIMD128 Wrapper (xl-physics) ---
export function stepVerletBatchJS(
  px: Float32Array, py: Float32Array, pz: Float32Array,
  ox: Float32Array, oy: Float32Array, oz: Float32Array,
  ax: Float32Array, ay: Float32Array, az: Float32Array,
  count: number, dt?: number, drag?: number, floorY?: number,
): { px: Float32Array; py: Float32Array; pz: Float32Array; ox: Float32Array; oy: Float32Array; oz: Float32Array };
export function stepParticleFieldJS(
  px: Float32Array, py: Float32Array, pz: Float32Array,
  vx: Float32Array, vy: Float32Array, vz: Float32Array,
  count: number, dt?: number, vortexStrength?: number, gravity?: number, floorY?: number,
): { px: Float32Array; py: Float32Array; pz: Float32Array; vx: Float32Array; vy: Float32Array; vz: Float32Array };
export interface PhysicsXlBackend {
  backend: 'js' | 'xl-simd128';
  exports: Record<string, unknown> | null;
  stats: {
    wasmBytes: number;
    zeroImport: boolean;
    hasSimd128: boolean;
    exports: string[];
    lastVerletMs: number;
    lastParticleMs: number;
    calls: number;
  };
  stepVerlet(
    px: Float32Array, py: Float32Array, pz: Float32Array,
    ox: Float32Array, oy: Float32Array, oz: Float32Array,
    ax: Float32Array, ay: Float32Array, az: Float32Array,
    count: number, dt?: number, drag?: number, floorY?: number,
  ): { px: Float32Array; py: Float32Array; pz: Float32Array; ox: Float32Array; oy: Float32Array; oz: Float32Array };
  stepParticleField(
    px: Float32Array, py: Float32Array, pz: Float32Array,
    vx: Float32Array, vy: Float32Array, vz: Float32Array,
    count: number, dt?: number, vortexStrength?: number, gravity?: number, floorY?: number,
  ): { px: Float32Array; py: Float32Array; pz: Float32Array; vx: Float32Array; vy: Float32Array; vz: Float32Array };
}
export function loadPhysicsXl(wasmSource?: string | URL | ArrayBuffer | ArrayBufferView | null): Promise<PhysicsXlBackend>;

// --- Color Science, Physically Based Lighting & Sampling (color-lighting) ---
export function srgbToLinear(c: number): number;
export function linearToSrgb(c: number): number;
export function rgbToOklab(r: number, g: number, b: number, opts?: { srgb?: boolean }): [number, number, number];
export function oklabToRgb(L: number, a: number, b: number, opts?: { srgb?: boolean; clamp?: boolean }): [number, number, number];
export function oklchToRgb(L: number, C: number, hDeg: number, opts?: { srgb?: boolean; clamp?: boolean }): [number, number, number];
export function contrastRatioWCAG(hexOrRgbA: string | ArrayLike<number>, hexOrRgbB: string | ArrayLike<number>): number;
export function auditPaletteContrast(palette: ReadonlyArray<string> | Record<string, string>): {
  pairs: Array<{ a: string; b: string; ratio: number; aa: boolean; aaa: boolean }>;
  minRatio: number;
  wcagAA: boolean;
  wcagAAA: boolean;
  failing: Array<{ a: string; b: string; ratio: number }>;
};
export function acesFilmicTonemap(r: number, g: number, b: number): [number, number, number];
export function agxTonemap(r: number, g: number, b: number, opts?: { punch?: number }): [number, number, number];
export const AGX_TONEMAP_GLSL: string;
export function kelvinToRGB(kelvin: number): [number, number, number];
export function computeSunPosition(opts?: { dayOfYear?: number; hour?: number; latDeg?: number; lonDeg?: number }): {
  azimuthRad: number;
  elevationRad: number;
  dir: [number, number, number];
  isDay: boolean;
};
export function projectEnvToSH9(sampleDirFn: (dir: [number, number, number]) => ArrayLike<number>, opts?: { samples?: number }): Float32Array;
export function evalSH9Irradiance(sh9: ArrayLike<number>, nx: number, ny: number, nz: number): [number, number, number];
export function bakeBRDFIntegrationLUT(size?: number): { size: number; data: Float32Array };
export function computeRayleighMieSky(dir: ArrayLike<number>, sunDir: ArrayLike<number>, opts?: { turbidity?: number }): [number, number, number];
export function simulateColorBlindness(r: number, g: number, b: number, mode?: 'protanopia' | 'deuteranopia' | 'tritanopia' | 'normal'): [number, number, number];
export function extractDominantPaletteKMeans(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  opts?: { k?: number; iterations?: number; seed?: number },
): Array<{ rgb: [number, number, number]; hex: string; weight: number }>;
export function generateOklchRamp(baseHex: string, steps?: number): Array<{ step: number; L: number; C: number; h: number; hex: string; rgb: [number, number, number] }>;
export function computeExposureEV100(aperture?: number, shutterSec?: number, iso?: number): number;
export function ev100ToExposure(ev100: number): number;
export function evalSchlickFresnel(cosTheta: number, f0: number): number;
export function iorToF0(ior: number): number;
export const PHYS_IOR_TABLE: Readonly<Record<string, number>>;
export function computeSSIM(imgA: ArrayLike<number>, imgB: ArrayLike<number>, width: number, height: number): { ssim: number; meanA: number; meanB: number };
export function computePSNR(imgA: ArrayLike<number>, imgB: ArrayLike<number>): number;
export function generateBlueNoise2D(size?: number, seed?: number): Float32Array;
export function computeHistogramLuma(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  bins?: number,
): { bins: Uint32Array; p01: number; p50: number; p99: number; clippedLow: number; clippedHigh: number };
export function bakePrefilteredSpecularMip(
  envFn: (dir: [number, number, number]) => ArrayLike<number>,
  size?: number,
  roughness?: number,
): { width: number; height: number; data: Float32Array };
export function generateHaltonSequence(count?: number, baseX?: number, baseY?: number): Float32Array;
export function generateSobol2D(count?: number): Float32Array;
export function packNormalOctahedral(nx: number, ny: number, nz: number): [number, number];
export function unpackNormalOctahedral(u: number, v: number): [number, number, number];
export interface PBRMaterialPreset {
  readonly albedoHex: string;
  readonly roughness: number;
  readonly metallic: number;
  readonly ior: number;
  readonly f0: number;
  readonly sheen: number;
  readonly clearcoat: number;
  readonly sss: number;
}
export const PBR_MATERIAL_LIBRARY: Readonly<Record<string, PBRMaterialPreset>>;

// --- Procedural Music & DSP Synthesis (music-dsp) ---
export const MUSIC_SCALES: Readonly<Record<string, ReadonlyArray<number>>>;
export function midiToFreq(midi: number): number;
export function noteToMidi(note: string): number;
export function quantizeToScale(midi: number, rootMidi?: number, scaleId?: string): number;
export function generateEuclideanRhythm(pulses: number, steps: number, rotation?: number): Uint8Array;
export function generateMarkovMelody(opts?: { scale?: string; rootMidi?: number; length?: number; seed?: number }): Array<{
  step: number;
  midi: number;
  freq: number;
  durationBeats: number;
  velocity: number;
}>;
export function generateChordProgression(opts?: { rootMidi?: number; scale?: string; bars?: number; seed?: number }): Array<{
  bar: number;
  degree: number;
  numeral: string;
  midis: number[];
  freqs: number[];
}>;
export function synthesizeKarplusStrong(freq: number, durationSec?: number, opts?: { sampleRate?: number; damping?: number; seed?: number }): Float32Array;
export function synthesizeFMVoice(
  freq: number,
  durationSec?: number,
  opts?: { sampleRate?: number; ratio?: number; modIndex?: number; attackSec?: number; decaySec?: number },
): Float32Array;
export function computeBinauralPan(
  azimuthRad: number,
  distance?: number,
  opts?: { refDist?: number; maxDist?: number },
): { leftGain: number; rightGain: number; itdMs: number; attenuation: number; lpfHz: number };
export function encodeWavPCM16(left: Float32Array | ArrayLike<number>, right?: Float32Array | ArrayLike<number> | null, sampleRate?: number): Uint8Array;
export function applyBiquadFilterPCM(
  samples: ArrayLike<number>,
  opts?: { type?: 'lowpass' | 'highpass' | 'bandpass' | 'notch' | 'allpass' | 'peaking' | 'lowshelf' | 'highshelf'; freq?: number; q?: number; gainDb?: number; sampleRate?: number },
): Float32Array;
export function applySoftLimiterPCM(samples: ArrayLike<number>, opts?: { drive?: number; ceiling?: number }): Float32Array;
export function measureAudioLoudness(samples: ArrayLike<number>, sampleRate?: number): {
  peakDb: number;
  rmsDb: number;
  lufsApprox: number;
  crestFactorDb: number;
  clippingSamples: number;
};
export function renderAdaptiveCuePCM(
  cueId?: 'calm' | 'tension' | 'battle' | 'victory' | 'mystery',
  opts?: { durationSec?: number; sampleRate?: number; seed?: number },
): { left: Float32Array; right: Float32Array; sampleRate: number; durationSec: number; cueId: string };
export function synthesizeModalBar(
  freq: number,
  durationSec?: number,
  opts?: { sampleRate?: number; material?: 'wood' | 'brass' | 'glass' | 'ceramic' },
): Float32Array;
export function computeAcousticRayOcclusion(
  src: ArrayLike<number>,
  listener: ArrayLike<number>,
  aabbs?: ReadonlyArray<{ min: ArrayLike<number>; max: ArrayLike<number> }>,
): { occluded: boolean; hitCount: number; attenuationDb: number; cutoffHz: number };
export function generateLFO(
  length: number,
  opts?: { freqHz?: number; sampleRate?: number; shape?: 'sine' | 'triangle' | 'square' | 'saw'; phase?: number },
): Float32Array;
export function computeSpectrumDFT(
  samples: ArrayLike<number>,
  opts?: { fftSize?: number; sampleRate?: number },
): { freqs: Float32Array; magnitudes: Float32Array; peakFreqHz: number; centroidHz: number };
export function applyStereoChorusPCM(
  samples: ArrayLike<number>,
  opts?: { sampleRate?: number; rateHz?: number; depthMs?: number; mix?: number },
): { left: Float32Array; right: Float32Array };
export function synthesizeChiptuneFanfarePCM(
  preset?: 'victory' | 'levelup' | 'crit',
  opts?: { sampleRate?: number },
): { left: Float32Array; right: Float32Array; sampleRate: number; durationSec: number; preset: string };
export function createDynamicMusicDirector(opts?: { intensity?: number; stemNames?: ReadonlyArray<string> }): {
  setIntensity(v: number): void;
  getStemGains(): Record<string, number>;
  step(dt: number): Record<string, number>;
  getState(): Record<string, unknown>;
};
export function synthesizeFormantVowel(
  vowel?: 'a' | 'e' | 'i' | 'o' | 'u',
  freq?: number,
  durationSec?: number,
  opts?: { sampleRate?: number },
): Float32Array;
export function applyBitcrushPCM(samples: ArrayLike<number>, opts?: { bits?: number; downsample?: number }): Float32Array;
export function decodeWavHeader(bytes: Uint8Array | ArrayBuffer | ArrayBufferView): {
  valid: boolean;
  audioFormat?: number;
  channels?: number;
  sampleRate?: number;
  bitsPerSample?: number;
  dataOffset?: number;
  dataBytes?: number;
  durationSec?: number;
  error?: string;
};

// --- Milestone 2: Additive Exporter & Subsystem Upgrades ---
export function exportUSDA(asset: Record<string, unknown>, opts?: Record<string, unknown>): string;
export function exportBabylonJS(asset: Record<string, unknown>, opts?: Record<string, unknown>): string;
export function exportWebGPUWGSL(asset: Record<string, unknown>, opts?: Record<string, unknown>): string;
export function auditHtmlDirectoryBatch(
  entries?: ReadonlyArray<{ name?: string; html?: string }>,
  opts?: Record<string, unknown>,
): { total: number; passCount: number; failCount: number; avgScore: number; results: Array<CraftHtmlAuditResult & { name: string }>; ok: boolean };
export function inspectVkp1Header(bytesOrBase64: Uint8Array | ArrayBuffer | ArrayBufferView | string): {
  valid: boolean;
  magic: string;
  version: number | null;
  frameCount: number;
  byteLength: number;
  sampleRateHz?: number;
  error?: string;
};
export function signAndVerifyArtifactBundle(
  manifest: Record<string, unknown>,
  seedBytes: Uint8Array | string,
): { manifest: Record<string, unknown>; signatureHex: string; publicKeyHex: string; digestHex: string; verified: boolean };
export function generateMaterialPreviewSwatch(
  pbrSet?: Record<string, unknown>,
  opts?: { size?: number },
): { width: number; height: number; rgba: Uint8Array };
export interface MeshletBoundingCone {
  axis: [number, number, number];
  cutoff: number;
  apex: [number, number, number];
}
export function computeMeshletBoundingCones(
  mesh: { positions: ArrayLike<number>; indices?: ArrayLike<number> },
  clusters: MeshletClusterSet | ReadonlyArray<Record<string, unknown>>,
): MeshletBoundingCone[];
export function buildNormalConeUniforms(cones?: ReadonlyArray<Record<string, unknown>>): Float32Array;
export function cullMeshletConeCPU(cone: Record<string, unknown> | null | undefined, viewPos?: ArrayLike<number>, center?: ArrayLike<number> | null): boolean;
export interface ShowcaseDirectoryEntry {
  readonly id: string;
  readonly title: string;
  readonly href: string;
  readonly category: string;
  readonly description: string;
  readonly tags: ReadonlyArray<string>;
}
export const SHOWCASE_DIRECTORY: ReadonlyArray<ShowcaseDirectoryEntry>;
export function computeDollyZoomFov(initialFovRad: number, initialDist: number, currentDist: number): number;
export function computeRuleOfThirdsOffset(
  targetPos: ArrayLike<number>,
  rightVec: ArrayLike<number>,
  upVec: ArrayLike<number>,
  dist: number,
  offset?: number,
): [number, number, number];
export function applyCurlNoiseFieldToParticles(
  sys: ParticleSystem,
  dt: number,
  opts?: { strength?: number; freq?: number; time?: number },
): number;
export function applyVortexForce(
  sys: ParticleSystem,
  center?: ArrayLike<number>,
  axis?: ArrayLike<number>,
  strength?: number,
  dt?: number,
): number;
export function computeWorldConnectivityMetrics(spec: WorldSpec): {
  biomeCount: number;
  roomCount: number;
  portalCount: number;
  reachableRooms: string[];
  unreachableRooms: string[];
  avgDegree: number;
  maxDepth: number;
  isFullyConnected: boolean;
};
export function evaluateElementalSynergy(elemA: string, elemB: string): {
  reaction: string;
  multiplier: number;
  status: string;
  bonusText: string;
};
export function simulateCombatTurnOrder(
  combatants?: ReadonlyArray<{ id?: string | number; name?: string; speed?: number; actionGauge?: number }>,
  ticks?: number,
): Array<{ tick: number; actorId: string | number; name: string; actionGauge: number }>;

// --- Human Motion Engine & BVH/Ajian JSON Codec (MIT clean-room) ---
export interface HumanRigJointSpec {
  readonly index: number;
  readonly id: number;
  readonly name: string;
  readonly parent: number;
  readonly offset: readonly [number, number, number];
  readonly restPos: readonly [number, number, number];
}
export const HUMAN_RIG_JOINTS: ReadonlyArray<HumanRigJointSpec>;
export const HUMAN_RIG_JOINT_COUNT: number;
export const HUMAN_RIG_JOINT_INDEX: Readonly<Record<string, number>>;
export const AJIAN_TO_VAEKTOR_BONE_MAP: Readonly<Record<string, number>>;
export const GESTURE_FORMS: ReadonlyArray<string>;
export const GESTURE_PURPOSES: ReadonlyArray<string>;
export interface BiomechLimits {
  touch?: number;
  slideLimit?: number;
  dipLimit?: number;
  popLimit?: number;
  aloneRatio?: number;
  fallLimit?: number;
  loadLimit?: number;
  gripLimit?: number;
  balanceLimit?: number;
  spanSec?: number;
  stillSec?: number;
  palmTurnDeg?: number;
  followRatio?: number;
  fingerFoldLimit?: number;
}
export const DEFAULT_BIOMECH_LIMITS: Readonly<Required<BiomechLimits>>;
export interface HumanMotionClip {
  schema: string;
  coordSpace: string;
  fps: number;
  duration: number;
  frameCount: number;
  jointCount: number;
  joints?: Array<{ index: number; id: number; name: string; parent: number; offset: number[] }>;
  rootPositions: Float64Array;
  localQuats: Float64Array;
  contacts: Uint8Array;
  props: Record<string, unknown>;
  meta: Record<string, unknown>;
}
export interface HumanMotionEvent {
  type: 'look' | 'nod' | 'shake' | 'bow' | 'shift' | 'squat' | 'wave' | 'arm' | 'walk' | 'gesture' | 'rotate';
  at?: number;
  duration?: number;
  fadeIn?: number;
  fadeOut?: number;
  side?: 'left' | 'right' | 'both' | 'auto';
  [key: string]: unknown;
}
export interface BiomechFinding {
  kind: string;
  severity: 'error' | 'warn';
  at: number;
  endAt: number;
  joint: string;
  value: number;
  limit: number;
  text: string;
}
export interface BiomechAuditReport {
  ok: boolean;
  score: number;
  floorY: number;
  duration: number;
  frameCount: number;
  metrics: {
    slideMaxM: number;
    dipMaxM: number;
    popMaxM: number;
    fallMaxG: number;
    loadMaxBW: number;
    gripMax: number;
    balanceMaxM: number;
    quatFlipCount: number;
    quatMaxNormErr: number;
    handFollowWorstDeg: number;
    fingerFoldMaxDeg: number;
  };
  findings: BiomechFinding[];
  summary: string;
}
export interface VaektorRigClip {
  duration: number;
  fps: number;
  boneCount: number;
  boneNames: string[];
  keyframes: Array<{ t: number; poses: Float64Array }>;
  meta: { sourceSchema: string; mirrorX: boolean; rootScale: number };
}
export interface AjianMotionJSON {
  duration: number;
  poses: number[][];
  props?: Record<string, unknown>;
}
export function createHumanRigSkeleton(): Skeleton;
export function evaluateHumanMotionFrame(clip: HumanMotionClip, frameIndex: number): {
  frameIndex: number;
  time: number;
  rootPos: [number, number, number];
  worldPos: number[][];
  worldRot: number[][];
  soles: { lHeel: number[]; lBall: number[]; lToe: number[]; rHeel: number[]; rBall: number[]; rToe: number[] } | null;
  com: number[];
};
export function applyPalmCarryDigits(frameQuats: number[][], side: 'left' | 'right', deltaHandLocalQuat?: number[] | null): void;
export function planConversationalGestures(
  events?: ReadonlyArray<HumanMotionEvent>,
  opts?: { recoverySec?: number },
): {
  planned: Array<Record<string, unknown>>;
  skipped: Array<Record<string, unknown>>;
};
export function generateCurvedLocomotion(opts?: {
  pace?: 'walk' | 'jog' | 'run' | 'sprint';
  speed?: number;
  endSpeed?: number;
  turnDeg?: number;
  duration?: number;
  fps?: number;
  startPos?: [number, number, number];
  startYawDeg?: number;
}): HumanMotionClip;
export function compileMotionScene(spec?: {
  duration?: number;
  fps?: number;
  events?: ReadonlyArray<HumanMotionEvent>;
  props?: Record<string, unknown>;
  seed?: number;
}): HumanMotionClip;
export function reconstructSparseKeyPoses(
  keyPoses: ReadonlyArray<Record<string, unknown>>,
  ticks?: ReadonlyArray<number>,
  opts?: { tickMax?: number; duration?: number; fps?: number; lockFeet?: boolean },
): HumanMotionClip;
export function auditMotionBiomechanics(
  clip: HumanMotionClip,
  opts?: BiomechLimits & { limits?: BiomechLimits },
): BiomechAuditReport;
export function retargetMotionToVaektorRig(
  clip: HumanMotionClip,
  targetSkeleton?: Skeleton | null,
  opts?: { mirrorX?: boolean; rootScale?: number },
): VaektorRigClip;
export function clipToVkp1Frames(clip: HumanMotionClip): Float64Array;
export function convexHull2D(points: ReadonlyArray<[number, number]>): Array<[number, number]>;
export function distToConvexPolygon2D(pt: [number, number], poly: ReadonlyArray<[number, number]>): number;
export function quatToEulerZXYDeg(qIn: ArrayLike<number>): [number, number, number];
export function eulerDegToQuat(anglesDeg: ArrayLike<number>, order?: string): [number, number, number, number];
export function exportBVH(clip: HumanMotionClip | VaektorRigClip, opts?: { scale?: number }): string;
export function parseBVH(bvhText: string, opts?: { scale?: number }): HumanMotionClip;
export function parseAjianMotionJSON(jsonOrObj: string | AjianMotionJSON): HumanMotionClip;
export function exportAjianMotionJSON(clip: HumanMotionClip, opts?: { precision?: number }): AjianMotionJSON;
export function exportAssetBVH(asset: Record<string, unknown> | null | undefined, opts?: { clip?: HumanMotionClip | VaektorRigClip; scale?: number; duration?: number; fps?: number; events?: ReadonlyArray<HumanMotionEvent> }): string;
