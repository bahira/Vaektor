// Native VÆKTOR Skeletal Rig & Dual-Quaternion Skinning Engine (zero dependencies, zero DOM).
// Verbatim browser-compatible (zero ../release/ imports): pass opts.vkBatch or opts.expBatch
// to run FK twists directly on release/vaektor.wasm, otherwise uses exact FP64 SE(3) exp().

function quatNorm(q) {
  const l = Math.hypot(q[0], q[1], q[2], q[3]);
  if (l < 1e-15) return [1, 0, 0, 0];
  const inv = 1 / l;
  return [q[0] * inv, q[1] * inv, q[2] * inv, q[3] * inv];
}

function quatMul(a, b) {
  return [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
  ];
}

function rotateVec(q, x, y, z) {
  const qw = q[0], qx = q[1], qy = q[2], qz = q[3];
  const ix = qw * x + qy * z - qz * y;
  const iy = qw * y + qz * x - qx * z;
  const iz = qw * z + qx * y - qy * x;
  const iw = -qx * x - qy * y - qz * z;
  return [
    ix * qw + iw * -qx + iy * -qz - iz * -qy,
    iy * qw + iw * -qy + iz * -qx - ix * -qz,
    iz * qw + iw * -qz + ix * -qy - iy * -qx,
  ];
}

function composePoseInto(a, ao, b, bo, out, oo) {
  const aw = a[ao], ax = a[ao + 1], ay = a[ao + 2], az = a[ao + 3];
  const bw = b[bo], bx = b[bo + 1], by = b[bo + 2], bz = b[bo + 3];
  let cw = aw * bw - ax * bx - ay * by - az * bz;
  let cx = aw * bx + ax * bw + ay * bz - az * by;
  let cy = aw * by - ax * bz + ay * bw + az * bx;
  let cz = aw * bz + ax * by - ay * bx + az * bw;
  const cl = Math.hypot(cw, cx, cy, cz) || 1;
  cw /= cl; cx /= cl; cy /= cl; cz /= cl;
  const r = rotateVec([aw, ax, ay, az], b[bo + 4], b[bo + 5], b[bo + 6]);
  out[oo] = cw; out[oo + 1] = cx; out[oo + 2] = cy; out[oo + 3] = cz;
  out[oo + 4] = a[ao + 4] + r[0];
  out[oo + 5] = a[ao + 5] + r[1];
  out[oo + 6] = a[ao + 6] + r[2];
}

function invertPose(p, o = 0) {
  const qw = p[o], qx = -p[o + 1], qy = -p[o + 2], qz = -p[o + 3];
  const r = rotateVec([qw, qx, qy, qz], -p[o + 4], -p[o + 5], -p[o + 6]);
  return [qw, qx, qy, qz, r[0], r[1], r[2]];
}

// Pure FP64 SE(3) exponential map fallback matching VÆKTOR [rho_x, rho_y, rho_z, phi_x, phi_y, phi_z]
function se3ExpFallbackInto(twist, to, out, oo) {
  const rx = twist[to], ry = twist[to + 1], rz = twist[to + 2];
  const px = twist[to + 3], py = twist[to + 4], pz = twist[to + 5];
  const th2 = px * px + py * py + pz * pz;
  const th = Math.sqrt(th2);
  let qw, qx, qy, qz, tx, ty, tz;
  if (th < 1e-8) {
    const s = 0.5 - th2 / 48;
    qw = 1 - th2 / 8;
    qx = px * s; qy = py * s; qz = pz * s;
    const B = 0.5 - th2 / 24;
    const C = 1 / 6 - th2 / 120;
    const wXr_x = py * rz - pz * ry, wXr_y = pz * rx - px * rz, wXr_z = px * ry - py * rx;
    const wXwXr_x = py * wXr_z - pz * wXr_y;
    const wXwXr_y = pz * wXr_x - px * wXr_z;
    const wXwXr_z = px * wXr_y - py * wXr_x;
    tx = rx + B * wXr_x + C * wXwXr_x;
    ty = ry + B * wXr_y + C * wXwXr_y;
    tz = rz + B * wXr_z + C * wXwXr_z;
  } else {
    const half = th * 0.5;
    const sh = Math.sin(half) / th;
    qw = Math.cos(half);
    qx = px * sh; qy = py * sh; qz = pz * sh;
    const B = (1 - Math.cos(th)) / th2;
    const C = (th - Math.sin(th)) / (th2 * th);
    const wXr_x = py * rz - pz * ry, wXr_y = pz * rx - px * rz, wXr_z = px * ry - py * rx;
    const wXwXr_x = py * wXr_z - pz * wXr_y;
    const wXwXr_y = pz * wXr_x - px * wXr_z;
    const wXwXr_z = px * wXr_y - py * wXr_x;
    tx = rx + B * wXr_x + C * wXwXr_x;
    ty = ry + B * wXr_y + C * wXwXr_y;
    tz = rz + B * wXr_z + C * wXwXr_z;
  }
  const ql = Math.hypot(qw, qx, qy, qz) || 1;
  out[oo] = qw / ql; out[oo + 1] = qx / ql; out[oo + 2] = qy / ql; out[oo + 3] = qz / ql;
  out[oo + 4] = tx; out[oo + 5] = ty; out[oo + 6] = tz;
}

function poseToDualQuatInto(pose, po, out, oo) {
  let qw = pose[po], qx = pose[po + 1], qy = pose[po + 2], qz = pose[po + 3];
  const tx = pose[po + 4], ty = pose[po + 5], tz = pose[po + 6];
  const ql = Math.hypot(qw, qx, qy, qz) || 1;
  qw /= ql; qx /= ql; qy /= ql; qz /= ql;
  // Canonical hemisphere w >= 0 for consistent DQS blending sign
  if (qw < 0 || (qw === 0 && (qx < 0 || (qx === 0 && (qy < 0 || (qy === 0 && qz < 0)))))) {
    qw = -qw; qx = -qx; qy = -qy; qz = -qz;
  }
  // Dual part: 0.5 * (0, t) * q_r
  const dw = -0.5 * (tx * qx + ty * qy + tz * qz);
  const dx = 0.5 * (tx * qw + ty * qz - tz * qy);
  const dy = 0.5 * (ty * qw + tz * qx - tx * qz);
  const dz = 0.5 * (tz * qw + tx * qy - ty * qx);
  out[oo] = qw; out[oo + 1] = qx; out[oo + 2] = qy; out[oo + 3] = qz;
  out[oo + 4] = dw; out[oo + 5] = dx; out[oo + 6] = dy; out[oo + 7] = dz;
}

function slerpQuat(a, b, t) {
  let bx = b[1], by = b[2], bz = b[3], bw = b[0];
  let dot = a[0] * bw + a[1] * bx + a[2] * by + a[3] * bz;
  if (dot < 0) { dot = -dot; bw = -bw; bx = -bx; by = -by; bz = -bz; }
  if (dot > 0.9995) {
    return quatNorm([
      a[0] + (bw - a[0]) * t,
      a[1] + (bx - a[1]) * t,
      a[2] + (by - a[2]) * t,
      a[3] + (bz - a[3]) * t,
    ]);
  }
  const theta0 = Math.acos(Math.max(-1, Math.min(1, dot)));
  const theta = theta0 * t;
  const s0 = Math.cos(theta) - dot * Math.sin(theta) / Math.sin(theta0);
  const s1 = Math.sin(theta) / Math.sin(theta0);
  return quatNorm([
    s0 * a[0] + s1 * bw,
    s0 * a[1] + s1 * bx,
    s0 * a[2] + s1 * by,
    s0 * a[3] + s1 * bz,
  ]);
}

export function createSkeleton(bones) {
  const n = bones.length;
  const parents = new Int32Array(n);
  const names = new Array(n);
  const restPoses = new Float64Array(n * 7);
  const bindWorldPoses = new Float64Array(n * 7);
  const invBindPoses = new Float64Array(n * 7);
  const nameToIndex = new Map();

  for (let i = 0; i < n; i++) {
    const b = bones[i];
    names[i] = b.name ?? `bone_${i}`;
    nameToIndex.set(names[i], i);
    const p = b.parent ?? -1;
    if (p >= i) throw new RangeError(`Bone ${i} (${names[i]}) parent ${p} must precede bone index`);
    parents[i] = p;
    const rp = b.restPose ?? [1, 0, 0, 0, 0, 0, 0];
    const qn = quatNorm(rp);
    const o = i * 7;
    restPoses[o] = qn[0]; restPoses[o + 1] = qn[1]; restPoses[o + 2] = qn[2]; restPoses[o + 3] = qn[3];
    restPoses[o + 4] = rp[4] ?? 0; restPoses[o + 5] = rp[5] ?? 0; restPoses[o + 6] = rp[6] ?? 0;

    if (p < 0) {
      bindWorldPoses.set(restPoses.subarray(o, o + 7), o);
    } else {
      composePoseInto(bindWorldPoses, p * 7, restPoses, o, bindWorldPoses, o);
    }
    const inv = invertPose(bindWorldPoses, o);
    invBindPoses.set(inv, o);
  }

  return { count: n, names, nameToIndex, parents, restPoses, bindWorldPoses, invBindPoses };
}

// Evaluates skeletal rig FK + skinning poses + GPU-ready unit dual-quaternions (Float32Array N*8).
// localTwists: Float64Array/Array of length N*6 (optional delta twists relative to restPose)
// localPoses:  Float64Array/Array of length N*7 (optional override local poses)
export function evaluateRig(skeleton, input, opts = {}) {
  const n = skeleton.count;
  const worldPoses = opts.worldPoses ?? new Float64Array(n * 7);
  const skinPoses = opts.skinPoses ?? new Float64Array(n * 7);
  const skinDualQuats = opts.skinDualQuats ?? new Float32Array(n * 8);
  const deltaPoses = opts.deltaPoses ?? new Float64Array(n * 7);
  const localFinal = opts.localFinal ?? new Float64Array(n * 7);

  const isPoseInput = opts.inputMode === 'poses' || (!opts.inputMode && input.length === n * 7);

  if (isPoseInput) {
    for (let i = 0; i < n; i++) {
      const o = i * 7;
      const qn = quatNorm([input[o], input[o + 1], input[o + 2], input[o + 3]]);
      localFinal[o] = qn[0]; localFinal[o + 1] = qn[1]; localFinal[o + 2] = qn[2]; localFinal[o + 3] = qn[3];
      localFinal[o + 4] = input[o + 4]; localFinal[o + 5] = input[o + 5]; localFinal[o + 6] = input[o + 6];
    }
  } else {
    // Convert N twists to delta poses via optional WASM batch or exact FP64 fallback
    if (opts.vkBatch && typeof opts.vkBatch.run === 'function') {
      const slot = opts.batchOffset ?? 0;
      for (let i = 0; i < n * 6; i++) opts.vkBatch.twists[slot * 6 + i] = input[i];
      if (!opts.deferBatchRun) opts.vkBatch.run(slot + n);
      deltaPoses.set(opts.vkBatch.poses.subarray(slot * 7, (slot + n) * 7));
    } else if (typeof opts.expBatch === 'function') {
      const tw = input instanceof Float64Array ? input : Float64Array.from(input);
      opts.expBatch(tw, 0, deltaPoses, 0, n);
    } else {
      for (let i = 0; i < n; i++) se3ExpFallbackInto(input, i * 6, deltaPoses, i * 7);
    }
    for (let i = 0; i < n; i++) {
      composePoseInto(skeleton.restPoses, i * 7, deltaPoses, i * 7, localFinal, i * 7);
    }
  }

  for (let i = 0; i < n; i++) {
    const p = skeleton.parents[i];
    const o = i * 7;
    if (p < 0) {
      worldPoses.set(localFinal.subarray(o, o + 7), o);
    } else {
      composePoseInto(worldPoses, p * 7, localFinal, o, worldPoses, o);
    }
    composePoseInto(worldPoses, o, skeleton.invBindPoses, o, skinPoses, o);
    poseToDualQuatInto(skinPoses, o, skinDualQuats, i * 8);
  }

  return { worldPoses, skinPoses, skinDualQuats };
}

// Candy-wrapper-free Dual-Quaternion Skinning (in-place CPU reference / fallback matching GPU shader)
export function skinMeshDQS(positions, normals, joints, weights, skinDualQuats, outPos = null, outNorm = null) {
  const vCount = positions.length / 3;
  const dstP = outPos ?? new Float32Array(positions.length);
  const dstN = outNorm ?? (normals ? new Float32Array(normals.length) : null);

  for (let v = 0; v < vCount; v++) {
    const j0 = joints[v * 4] * 8;
    const j1 = joints[v * 4 + 1] * 8;
    const j2 = joints[v * 4 + 2] * 8;
    const j3 = joints[v * 4 + 3] * 8;
    const w0 = weights[v * 4];
    let w1 = weights[v * 4 + 1];
    let w2 = weights[v * 4 + 2];
    let w3 = weights[v * 4 + 3];

    // Shortest-path hemisphere alignment against dominant bone j0
    const r0w = skinDualQuats[j0], r0x = skinDualQuats[j0 + 1], r0y = skinDualQuats[j0 + 2], r0z = skinDualQuats[j0 + 3];
    if (r0w * skinDualQuats[j1] + r0x * skinDualQuats[j1 + 1] + r0y * skinDualQuats[j1 + 2] + r0z * skinDualQuats[j1 + 3] < 0) w1 = -w1;
    if (r0w * skinDualQuats[j2] + r0x * skinDualQuats[j2 + 1] + r0y * skinDualQuats[j2 + 2] + r0z * skinDualQuats[j2 + 3] < 0) w2 = -w2;
    if (r0w * skinDualQuats[j3] + r0x * skinDualQuats[j3 + 1] + r0y * skinDualQuats[j3 + 2] + r0z * skinDualQuats[j3 + 3] < 0) w3 = -w3;

    let rw = r0w * w0 + skinDualQuats[j1] * w1 + skinDualQuats[j2] * w2 + skinDualQuats[j3] * w3;
    let rx = r0x * w0 + skinDualQuats[j1 + 1] * w1 + skinDualQuats[j2 + 1] * w2 + skinDualQuats[j3 + 1] * w3;
    let ry = r0y * w0 + skinDualQuats[j1 + 2] * w1 + skinDualQuats[j2 + 2] * w2 + skinDualQuats[j3 + 2] * w3;
    let rz = r0z * w0 + skinDualQuats[j1 + 3] * w1 + skinDualQuats[j2 + 3] * w2 + skinDualQuats[j3 + 3] * w3;

    let dw = skinDualQuats[j0 + 4] * w0 + skinDualQuats[j1 + 4] * w1 + skinDualQuats[j2 + 4] * w2 + skinDualQuats[j3 + 4] * w3;
    let dx = skinDualQuats[j0 + 5] * w0 + skinDualQuats[j1 + 5] * w1 + skinDualQuats[j2 + 5] * w2 + skinDualQuats[j3 + 5] * w3;
    let dy = skinDualQuats[j0 + 6] * w0 + skinDualQuats[j1 + 6] * w1 + skinDualQuats[j2 + 6] * w2 + skinDualQuats[j3 + 6] * w3;
    let dz = skinDualQuats[j0 + 7] * w0 + skinDualQuats[j1 + 7] * w1 + skinDualQuats[j2 + 7] * w2 + skinDualQuats[j3 + 7] * w3;

    const len = Math.hypot(rw, rx, ry, rz) || 1;
    const inv = 1 / len;
    rw *= inv; rx *= inv; ry *= inv; rz *= inv;
    dw *= inv; dx *= inv; dy *= inv; dz *= inv;

    const o = v * 3;
    const vx = positions[o], vy = positions[o + 1], vz = positions[o + 2];
    const rv = rotateVec([rw, rx, ry, rz], vx, vy, vz);
    // Translation t = 2 * q_d * conj(q_r)
    const tx = 2 * (-dw * rx + dx * rw - dy * rz + dz * ry);
    const ty = 2 * (-dw * ry + dx * rz + dy * rw - dz * rx);
    const tz = 2 * (-dw * rz - dx * ry + dy * rx + dz * rw);
    dstP[o] = rv[0] + tx;
    dstP[o + 1] = rv[1] + ty;
    dstP[o + 2] = rv[2] + tz;

    if (dstN && normals) {
      const rn = rotateVec([rw, rx, ry, rz], normals[o], normals[o + 1], normals[o + 2]);
      dstN[o] = rn[0]; dstN[o + 1] = rn[1]; dstN[o + 2] = rn[2];
    }
  }
  return { positions: dstP, normals: dstN };
}

// Sample geodesic keyframe clip: clip = { duration, boneCount, keyframes: [{ t, poses: Float64Array(N*7) }] }
export function sampleRigClip(clip, t) {
  const kfs = clip.keyframes;
  const n = clip.boneCount;
  const out = new Float64Array(n * 7);
  if (kfs.length === 1) { out.set(kfs[0].poses); return out; }
  const dur = clip.duration || kfs[kfs.length - 1].t || 1;
  const wt = ((t % dur) + dur) % dur;
  let k0 = kfs[0], k1 = kfs[kfs.length - 1];
  for (let i = 0; i < kfs.length - 1; i++) {
    if (wt >= kfs[i].t && wt <= kfs[i + 1].t) { k0 = kfs[i]; k1 = kfs[i + 1]; break; }
  }
  const span = k1.t - k0.t;
  const alpha = span > 1e-9 ? Math.max(0, Math.min(1, (wt - k0.t) / span)) : 0;
  for (let b = 0; b < n; b++) {
    const o = b * 7;
    const q = slerpQuat(k0.poses.subarray(o, o + 4), k1.poses.subarray(o, o + 4), alpha);
    out[o] = q[0]; out[o + 1] = q[1]; out[o + 2] = q[2]; out[o + 3] = q[3];
    out[o + 4] = k0.poses[o + 4] + (k1.poses[o + 4] - k0.poses[o + 4]) * alpha;
    out[o + 5] = k0.poses[o + 5] + (k1.poses[o + 5] - k0.poses[o + 5]) * alpha;
    out[o + 6] = k0.poses[o + 6] + (k1.poses[o + 6] - k0.poses[o + 6]) * alpha;
  }
  return out;
}
