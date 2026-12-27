// Unified VAEKTOR SE(3) engine barrel (zero external dependencies).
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

export { loadVaektorWasm } from './wasm-runtime.mjs';

export {
  IDENTITY_POSE,
  normalizeQuat,
  canonicalQuat,
  quatToTwist,
  rotateVector,
  transformPoint,
  invert,
  compose,
  relative,
  interpolate,
  geodesicDistance,
  poseToMatrix4,
  matrix4ToPose,
  eulerToQuat,
  quatToEuler,
  axisAngleToQuat,
  quatToAxisAngle,
  xyzwToPose,
  poseToXyzw,
} from './se3-ops.mjs';

export {
  solveTwoBoneIK,
  forwardKinematics,
  solveArm,
  elbowAngle,
  aimQuaternion,
} from './kinematics.mjs';

export {
  MAGIC,
  DEFAULT_STEP_ROTATION,
  DEFAULT_STEP_TRANSLATION,
  encodePoses,
  decodePoses,
  encodePosesBase64,
  decodePosesBase64,
  poseErrors,
  screwTrajectory,
} from './pose-codec.mjs';

export { createFilter, angleBetween, syntheticStream } from './s3-filter.mjs';

export {
  buildPoseSuperPages,
  certifiedNearestPose,
  bruteForceNearestPose,
  geodesicDistViaLog,
} from './s2-search.mjs';

export { getEngineInfo, runSelfCheck } from './verify.mjs';
