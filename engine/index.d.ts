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
export function stepCloth(cloth: ClothState, dt: number, opts?: { substeps?: number; gravity?: number[]; wind?: number[]; windGust?: number; damping?: number; aeroDrag?: number; floorY?: number; colliders?: Array<{ hitbox: Hitbox; pose: ArrayLike<number> }>; colliderMargin?: number; pinTargets?: Array<[number, ArrayLike<number>]> | null }): { maxStretch: number; kineticEnergy: number; time: number };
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
