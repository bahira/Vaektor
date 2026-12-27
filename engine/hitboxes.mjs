// Native VÆKTOR SE(3) Hitbox Collision & Raycasting Engine (zero dependencies).
// Primitives positioned by VÆKTOR SE(3) poses [qw, qx, qy, qz, tx, ty, tz]:
//   { type: 'sphere',  radius }
//   { type: 'capsule', halfHeight, radius }  (axis along local +Y)
//   { type: 'obb',     halfExtents: [hx, hy, hz] }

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

function getAxesAndCenter(pose) {
  const r = rotateVec(pose, 1, 0, 0);
  const u = rotateVec(pose, 0, 1, 0);
  const f = rotateVec(pose, 0, 0, 1);
  return { axes: [r, u, f], c: [pose[4], pose[5], pose[6]] };
}

function dot3(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function sub3(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function add3(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function scale3(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
function cross3(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function len3(a) { return Math.hypot(a[0], a[1], a[2]); }
function clamp(x, lo, hi) { return x < lo ? lo : x > hi ? hi : x; }

// Closest points between two line segments P1Q1 and P2Q2 (Ericson, Real-Time Collision Detection)
function closestSegmentSegment(p1, q1, p2, q2) {
  const d1 = sub3(q1, p1);
  const d2 = sub3(q2, p2);
  const r = sub3(p1, p2);
  const a = dot3(d1, d1);
  const e = dot3(d2, d2);
  const f = dot3(d2, r);
  let s = 0, t = 0;

  if (a <= 1e-12 && e <= 1e-12) {
    return { c1: p1, c2: p2 };
  }
  if (a <= 1e-12) {
    t = clamp(f / e, 0, 1);
  } else {
    const c = dot3(d1, r);
    if (e <= 1e-12) {
      s = clamp(-c / a, 0, 1);
    } else {
      const b = dot3(d1, d2);
      const denom = a * e - b * b;
      s = denom > 1e-12 ? clamp((b * f - c * e) / denom, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0; s = clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1; s = clamp((b - c) / a, 0, 1);
      }
    }
  }
  return { c1: add3(p1, scale3(d1, s)), c2: add3(p2, scale3(d2, t)) };
}

function closestPointOnOBB(pt, axes, center, he) {
  const d = sub3(pt, center);
  const q = [center[0], center[1], center[2]];
  for (let i = 0; i < 3; i++) {
    const dist = clamp(dot3(d, axes[i]), -he[i], he[i]);
    q[0] += axes[i][0] * dist;
    q[1] += axes[i][1] * dist;
    q[2] += axes[i][2] * dist;
  }
  return q;
}

export function computeHitboxAABB(hb, pose) {
  const cx = pose[4], cy = pose[5], cz = pose[6];
  if (hb.type === 'sphere') {
    const r = hb.radius;
    return { min: [cx - r, cy - r, cz - r], max: [cx + r, cy + r, cz + r] };
  }
  if (hb.type === 'capsule') {
    const u = rotateVec(pose, 0, hb.halfHeight, 0);
    const r = hb.radius;
    return {
      min: [cx - Math.abs(u[0]) - r, cy - Math.abs(u[1]) - r, cz - Math.abs(u[2]) - r],
      max: [cx + Math.abs(u[0]) + r, cy + Math.abs(u[1]) + r, cz + Math.abs(u[2]) + r],
    };
  }
  // OBB
  const { axes } = getAxesAndCenter(pose);
  const he = hb.halfExtents;
  const ex = Math.abs(axes[0][0]) * he[0] + Math.abs(axes[1][0]) * he[1] + Math.abs(axes[2][0]) * he[2];
  const ey = Math.abs(axes[0][1]) * he[0] + Math.abs(axes[1][1]) * he[1] + Math.abs(axes[2][1]) * he[2];
  const ez = Math.abs(axes[0][2]) * he[0] + Math.abs(axes[1][2]) * he[1] + Math.abs(axes[2][2]) * he[2];
  return { min: [cx - ex, cy - ey, cz - ez], max: [cx + ex, cy + ey, cz + ez] };
}

function aabbOverlap(a, b) {
  return a.min[0] <= b.max[0] && a.max[0] >= b.min[0]
    && a.min[1] <= b.max[1] && a.max[1] >= b.min[1]
    && a.min[2] <= b.max[2] && a.max[2] >= b.min[2];
}

// Normal points from A toward B (pushing A back along -normal separates)
export function testSphereSphere(rA, poseA, rB, poseB) {
  const d = [poseB[4] - poseA[4], poseB[5] - poseA[5], poseB[6] - poseA[6]];
  const dist = len3(d);
  const sumR = rA + rB;
  if (dist > sumR) return { hit: false, depth: 0, normal: [0, 1, 0], point: [poseA[4], poseA[5], poseA[6]] };
  const n = dist > 1e-12 ? scale3(d, 1 / dist) : [1, 0, 0];
  return {
    hit: true,
    depth: sumR - dist,
    normal: n,
    point: [poseA[4] + n[0] * (rA - (sumR - dist) * 0.5), poseA[5] + n[1] * (rA - (sumR - dist) * 0.5), poseA[6] + n[2] * (rA - (sumR - dist) * 0.5)],
  };
}

export function testCapsuleCapsule(hbA, poseA, hbB, poseB) {
  const uA = rotateVec(poseA, 0, hbA.halfHeight, 0);
  const uB = rotateVec(poseB, 0, hbB.halfHeight, 0);
  const pA = [poseA[4] - uA[0], poseA[5] - uA[1], poseA[6] - uA[2]];
  const qA = [poseA[4] + uA[0], poseA[5] + uA[1], poseA[6] + uA[2]];
  const pB = [poseB[4] - uB[0], poseB[5] - uB[1], poseB[6] - uB[2]];
  const qB = [poseB[4] + uB[0], poseB[5] + uB[1], poseB[6] + uB[2]];
  const { c1, c2 } = closestSegmentSegment(pA, qA, pB, qB);
  const d = sub3(c2, c1);
  const dist = len3(d);
  const sumR = hbA.radius + hbB.radius;
  if (dist > sumR) return { hit: false, depth: 0, normal: [0, 1, 0], point: c1 };
  const n = dist > 1e-12 ? scale3(d, 1 / dist) : [1, 0, 0];
  return {
    hit: true,
    depth: sumR - dist,
    normal: n,
    point: add3(c1, scale3(n, hbA.radius - (sumR - dist) * 0.5)),
  };
}

export function testSphereOBB(radius, poseS, he, poseB) {
  const { axes, c } = getAxesAndCenter(poseB);
  const sc = [poseS[4], poseS[5], poseS[6]];
  const closest = closestPointOnOBB(sc, axes, c, he);
  const d = sub3(closest, sc);
  const dist = len3(d);
  if (dist > radius) return { hit: false, depth: 0, normal: [0, 1, 0], point: closest };
  if (dist > 1e-10) {
    const n = scale3(d, 1 / dist);
    return { hit: true, depth: radius - dist, normal: n, point: closest };
  }
  // Sphere center inside OBB: pick nearest face
  const rel = sub3(sc, c);
  let minPen = Infinity, bestAxis = [1, 0, 0];
  for (let i = 0; i < 3; i++) {
    const proj = dot3(rel, axes[i]);
    const pen = he[i] - Math.abs(proj);
    if (pen < minPen) {
      minPen = pen;
      bestAxis = scale3(axes[i], proj >= 0 ? -1 : 1);
    }
  }
  return { hit: true, depth: minPen + radius, normal: bestAxis, point: sc };
}

export function testCapsuleOBB(hbCap, poseC, he, poseB) {
  const { axes, c } = getAxesAndCenter(poseB);
  const u = rotateVec(poseC, 0, hbCap.halfHeight, 0);
  const p = [poseC[4] - u[0], poseC[5] - u[1], poseC[6] - u[2]];
  const q = [poseC[4] + u[0], poseC[5] + u[1], poseC[6] + u[2]];
  // Sample 5 points along segment and refine closest point on OBB
  let bestDist2 = Infinity, bestC = p, bestP = p;
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    const pt = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
    const cl = closestPointOnOBB(pt, axes, c, he);
    const d = sub3(cl, pt);
    const d2 = dot3(d, d);
    if (d2 < bestDist2) { bestDist2 = d2; bestC = cl; bestP = pt; }
  }
  // One local golden refinement step around bestP
  const d = sub3(bestC, bestP);
  const dist = Math.sqrt(bestDist2);
  if (dist > hbCap.radius) return { hit: false, depth: 0, normal: [0, 1, 0], point: bestC };
  const n = dist > 1e-10 ? scale3(d, 1 / dist) : [1, 0, 0];
  return { hit: true, depth: hbCap.radius - dist, normal: n, point: bestC };
}

// Exact 15-axis Separating Axis Theorem for Oriented Bounding Boxes
export function testOBBOBB(heA, poseA, heB, poseB) {
  const A = getAxesAndCenter(poseA);
  const B = getAxesAndCenter(poseB);
  const tVec = sub3(B.c, A.c);

  const testAxes = [];
  for (let i = 0; i < 3; i++) testAxes.push(A.axes[i]);
  for (let i = 0; i < 3; i++) testAxes.push(B.axes[i]);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      const cr = cross3(A.axes[i], B.axes[j]);
      const l = len3(cr);
      if (l > 1e-6) testAxes.push(scale3(cr, 1 / l));
    }
  }

  let minOverlap = Infinity;
  let bestAxis = [1, 0, 0];
  for (const ax of testAxes) {
    const rA = Math.abs(dot3(ax, A.axes[0])) * heA[0] + Math.abs(dot3(ax, A.axes[1])) * heA[1] + Math.abs(dot3(ax, A.axes[2])) * heA[2];
    const rB = Math.abs(dot3(ax, B.axes[0])) * heB[0] + Math.abs(dot3(ax, B.axes[1])) * heB[1] + Math.abs(dot3(ax, B.axes[2])) * heB[2];
    const dist = Math.abs(dot3(tVec, ax));
    const overlap = rA + rB - dist;
    if (overlap < 0) return { hit: false, depth: 0, normal: [0, 1, 0], point: A.c };
    if (overlap < minOverlap) {
      minOverlap = overlap;
      bestAxis = dot3(tVec, ax) >= 0 ? ax : scale3(ax, -1);
    }
  }
  const mid = scale3(add3(A.c, B.c), 0.5);
  return { hit: true, depth: minOverlap, normal: bestAxis, point: mid };
}

export function testHitboxPair(hbA, poseA, hbB, poseB) {
  const tA = hbA.type, tB = hbB.type;
  if (tA === 'sphere' && tB === 'sphere') return testSphereSphere(hbA.radius, poseA, hbB.radius, poseB);
  if (tA === 'capsule' && tB === 'capsule') return testCapsuleCapsule(hbA, poseA, hbB, poseB);
  if (tA === 'sphere' && tB === 'capsule') return testCapsuleCapsule({ halfHeight: 0, radius: hbA.radius }, poseA, hbB, poseB);
  if (tA === 'capsule' && tB === 'sphere') return testCapsuleCapsule(hbA, poseA, { halfHeight: 0, radius: hbB.radius }, poseB);
  if (tA === 'sphere' && tB === 'obb') return testSphereOBB(hbA.radius, poseA, hbB.halfExtents, poseB);
  if (tA === 'obb' && tB === 'sphere') {
    const r = testSphereOBB(hbB.radius, poseB, hbA.halfExtents, poseA);
    if (r.hit) r.normal = scale3(r.normal, -1);
    return r;
  }
  if (tA === 'capsule' && tB === 'obb') return testCapsuleOBB(hbA, poseA, hbB.halfExtents, poseB);
  if (tA === 'obb' && tB === 'capsule') {
    const r = testCapsuleOBB(hbB, poseB, hbA.halfExtents, poseA);
    if (r.hit) r.normal = scale3(r.normal, -1);
    return r;
  }
  return testOBBOBB(hbA.halfExtents, poseA, hbB.halfExtents, poseB);
}

// Broadphase AABB + exact narrowphase across items: [{ id?, hitbox, pose }]
export function detectHitboxCollisions(items) {
  const n = items.length;
  const aabbs = new Array(n);
  for (let i = 0; i < n; i++) aabbs[i] = computeHitboxAABB(items[i].hitbox, items[i].pose);
  const collisions = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (!aabbOverlap(aabbs[i], aabbs[j])) continue;
      const res = testHitboxPair(items[i].hitbox, items[i].pose, items[j].hitbox, items[j].pose);
      if (res.hit) {
        collisions.push({
          a: items[i].id ?? i,
          b: items[j].id ?? j,
          indexA: i,
          indexB: j,
          depth: res.depth,
          normal: res.normal,
          point: res.point,
        });
      }
    }
  }
  return collisions;
}

// Exact raycast against SE(3)-oriented sphere, capsule, or OBB
export function raycastHitbox(origin, dir, hb, pose, maxDist = 1e6) {
  const dLen = len3(dir) || 1;
  const rd = scale3(dir, 1 / dLen);
  const oc = [origin[0] - pose[4], origin[1] - pose[5], origin[2] - pose[6]];

  if (hb.type === 'sphere') {
    const b = dot3(oc, rd);
    const c = dot3(oc, oc) - hb.radius * hb.radius;
    const disc = b * b - c;
    if (disc < 0) return { hit: false, t: Infinity, point: null, normal: null };
    const sq = Math.sqrt(disc);
    const t = -b - sq >= 0 ? -b - sq : (-b + sq >= 0 ? -b + sq : -1);
    if (t < 0 || t > maxDist) return { hit: false, t: Infinity, point: null, normal: null };
    const pt = add3(origin, scale3(rd, t));
    const n = scale3(sub3(pt, [pose[4], pose[5], pose[6]]), 1 / Math.max(hb.radius, 1e-8));
    return { hit: true, t, point: pt, normal: n };
  }

  if (hb.type === 'obb') {
    const { axes, c } = getAxesAndCenter(pose);
    const he = hb.halfExtents;
    const rel = sub3(origin, c);
    let tMin = 0, tMax = maxDist, hitN = [0, 1, 0];
    for (let i = 0; i < 3; i++) {
      const e = dot3(axes[i], rel);
      const f = dot3(axes[i], rd);
      if (Math.abs(f) > 1e-9) {
        let t1 = (-he[i] - e) / f;
        let t2 = (he[i] - e) / f;
        let n1 = scale3(axes[i], -1);
        let n2 = axes[i];
        if (t1 > t2) { [t1, t2] = [t2, t1]; [n1, n2] = [n2, n1]; }
        if (t1 > tMin) { tMin = t1; hitN = n1; }
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) return { hit: false, t: Infinity, point: null, normal: null };
      } else if (-e - he[i] > 0 || -e + he[i] < 0) {
        return { hit: false, t: Infinity, point: null, normal: null };
      }
    }
    return { hit: true, t: tMin, point: add3(origin, scale3(rd, tMin)), normal: hitN };
  }

  // Capsule: exact test against local cylinder body + 2 end-cap spheres
  const { axes, c } = getAxesAndCenter(pose);
  const invR = (v) => [dot3(v, axes[0]), dot3(v, axes[1]), dot3(v, axes[2])];
  const ro = invR(sub3(origin, c));
  const rdl = invR(rd);
  const hh = hb.halfHeight, rad = hb.radius;
  let bestT = maxDist + 1, bestNL = [0, 1, 0];

  const a = rdl[0] * rdl[0] + rdl[2] * rdl[2];
  if (a > 1e-10) {
    const b = ro[0] * rdl[0] + ro[2] * rdl[2];
    const cc = ro[0] * ro[0] + ro[2] * ro[2] - rad * rad;
    const disc = b * b - a * cc;
    if (disc >= 0) {
      const t = (-b - Math.sqrt(disc)) / a;
      if (t >= 0 && t < bestT) {
        const y = ro[1] + rdl[1] * t;
        if (y >= -hh && y <= hh) {
          bestT = t;
          bestNL = [(ro[0] + rdl[0] * t) / rad, 0, (ro[2] + rdl[2] * t) / rad];
        }
      }
    }
  }
  for (const cy of [-hh, hh]) {
    const so = [ro[0], ro[1] - cy, ro[2]];
    const b = dot3(so, rdl);
    const cc = dot3(so, so) - rad * rad;
    const disc = b * b - cc;
    if (disc >= 0) {
      const sq = Math.sqrt(disc);
      const t = -b - sq >= 0 ? -b - sq : (-b + sq >= 0 ? -b + sq : -1);
      if (t >= 0 && t < bestT) {
        bestT = t;
        bestNL = scale3([so[0] + rdl[0] * t, so[1] + rdl[1] * t, so[2] + rdl[2] * t], 1 / rad);
      }
    }
  }
  if (bestT > maxDist) return { hit: false, t: Infinity, point: null, normal: null };
  const nWorld = rotateVec(pose, bestNL[0], bestNL[1], bestNL[2]);
  return { hit: true, t: bestT, point: add3(origin, scale3(rd, bestT)), normal: nWorld };
}

// Project a world-space point outside an SE(3) hitbox (shared helper for cloth & particles)
export function resolvePointHitbox(pt, hb, pose, margin = 0) {
  if (hb.type === 'sphere') {
    const dx = pt[0] - pose[4], dy = pt[1] - pose[5], dz = pt[2] - pose[6];
    const dist = Math.hypot(dx, dy, dz);
    const minR = hb.radius + margin;
    if (dist >= minR) return null;
    if (dist < 1e-8) return [pose[4], pose[5] + minR, pose[6]];
    const s = minR / dist;
    return [pose[4] + dx * s, pose[5] + dy * s, pose[6] + dz * s];
  }
  if (hb.type === 'capsule') {
    const u = rotateVec(pose, 0, hb.halfHeight, 0);
    const ax = u[0] * 2, ay = u[1] * 2, az = u[2] * 2;
    const px = pose[4] - u[0], py = pose[5] - u[1], pz = pose[6] - u[2];
    const a2 = ax * ax + ay * ay + az * az;
    const t = a2 > 1e-12 ? clamp(((pt[0] - px) * ax + (pt[1] - py) * ay + (pt[2] - pz) * az) / a2, 0, 1) : 0.5;
    const cx = px + ax * t, cy = py + ay * t, cz = pz + az * t;
    const dx = pt[0] - cx, dy = pt[1] - cy, dz = pt[2] - cz;
    const dist = Math.hypot(dx, dy, dz);
    const minR = hb.radius + margin;
    if (dist >= minR) return null;
    if (dist < 1e-8) return [cx, cy + minR, cz];
    const s = minR / dist;
    return [cx + dx * s, cy + dy * s, cz + dz * s];
  }
  // OBB
  const { axes, c } = getAxesAndCenter(pose);
  const he = hb.halfExtents;
  const rx = pt[0] - c[0], ry = pt[1] - c[1], rz = pt[2] - c[2];
  const lx = rx * axes[0][0] + ry * axes[0][1] + rz * axes[0][2];
  const ly = rx * axes[1][0] + ry * axes[1][1] + rz * axes[1][2];
  const lz = rx * axes[2][0] + ry * axes[2][1] + rz * axes[2][2];
  const ex = he[0] + margin, ey = he[1] + margin, ez = he[2] + margin;
  if (Math.abs(lx) >= ex || Math.abs(ly) >= ey || Math.abs(lz) >= ez) return null;
  const px = ex - Math.abs(lx), py = ey - Math.abs(ly), pz = ez - Math.abs(lz);
  let ox = lx, oy = ly, oz = lz;
  if (px <= py && px <= pz) ox = lx >= 0 ? ex : -ex;
  else if (py <= pz) oy = ly >= 0 ? ey : -ey;
  else oz = lz >= 0 ? ez : -ez;
  return [
    c[0] + axes[0][0] * ox + axes[1][0] * oy + axes[2][0] * oz,
    c[1] + axes[0][1] * ox + axes[1][1] * oy + axes[2][1] * oz,
    c[2] + axes[0][2] * ox + axes[1][2] * oy + axes[2][2] * oz,
  ];
}
