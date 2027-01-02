// CHRONO AETHER — Helios-IX Orbital Cathedral-Foundry 3D World & Architecture Builders
// Pure-JS, zero external dependencies, zero CDN, 100% Node-safe & deterministic.
// Outward CCW winding, strict unit normals, proportional UVs, grounded on y = 0.

const TAU = Math.PI * 2;

function v3Sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function v3Add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function v3Scale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
function v3Cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
function v3Len(a) { return Math.hypot(a[0], a[1], a[2]); }
function v3Norm(a) {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l > 1e-10 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
}
function xformBasis(b, o, lx, ly, lz) {
  return [
    o[0] + b.x[0] * lx + b.y[0] * ly + b.z[0] * lz,
    o[1] + b.x[1] * lx + b.y[1] * ly + b.z[1] * lz,
    o[2] + b.x[2] * lx + b.y[2] * ly + b.z[2] * lz,
  ];
}
function rotVec(p, b) {
  return [
    b.x[0] * p[0] + b.y[0] * p[1] + b.z[0] * p[2],
    b.x[1] * p[0] + b.y[1] * p[1] + b.z[1] * p[2],
    b.x[2] * p[0] + b.y[2] * p[1] + b.z[2] * p[2],
  ];
}

function mergeGeos(geos) {
  let totalV = 0;
  let totalI = 0;
  for (const g of geos) {
    if (!g || !g.positions) continue;
    totalV += g.positions.length / 3;
    totalI += g.indices.length;
  }
  const positions = new Float32Array(totalV * 3);
  const normals = new Float32Array(totalV * 3);
  const uvs = new Float32Array(totalV * 2);
  const indices = totalV > 65535 ? new Uint32Array(totalI) : new Uint16Array(totalI);
  let vo = 0;
  let io = 0;
  for (const g of geos) {
    if (!g || !g.positions) continue;
    const vc = g.positions.length / 3;
    positions.set(g.positions, vo * 3);
    normals.set(g.normals, vo * 3);
    uvs.set(g.uvs, vo * 2);
    for (let i = 0; i < g.indices.length; i++) indices[io + i] = g.indices[i] + vo;
    vo += vc;
    io += g.indices.length;
  }
  return { positions, normals, uvs, indices };
}

class GeoBuilder {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.uv = [];
    this.idx = [];
  }

  pushVert(p, n, u, v) {
    const nn = v3Norm(n);
    const i = this.pos.length / 3;
    this.pos.push(p[0], p[1], p[2]);
    this.nor.push(nn[0], nn[1], nn[2]);
    this.uv.push(u, v);
    return i;
  }

  addTri(p0, p1, p2, uv0, uv1, uv2, n0, n1, n2) {
    const cr = v3Cross(v3Sub(p1, p0), v3Sub(p2, p0));
    const area2 = v3Len(cr);
    if (area2 < 1e-10 || !Number.isFinite(area2)) return;
    const fn = [cr[0] / area2, cr[1] / area2, cr[2] / area2];
    const i0 = this.pushVert(p0, n0 || fn, uv0 ? uv0[0] : 0, uv0 ? uv0[1] : 0);
    const i1 = this.pushVert(p1, n1 || fn, uv1 ? uv1[0] : 1, uv1 ? uv1[1] : 0);
    const i2 = this.pushVert(p2, n2 || fn, uv2 ? uv2[0] : 0, uv2 ? uv2[1] : 1);
    this.idx.push(i0, i1, i2);
  }

  addQuad(p0, p1, p2, p3, u0 = 0, v0 = 0, u1 = 1, v1 = 1, n0, n1, n2, n3) {
    const cr = v3Cross(v3Sub(p1, p0), v3Sub(p2, p0));
    let area2 = v3Len(cr);
    let fn = area2 > 1e-10 ? [cr[0] / area2, cr[1] / area2, cr[2] / area2] : null;
    if (!fn) {
      const cr2 = v3Cross(v3Sub(p2, p0), v3Sub(p3, p0));
      area2 = v3Len(cr2);
      if (area2 < 1e-10 || !Number.isFinite(area2)) return;
      fn = [cr2[0] / area2, cr2[1] / area2, cr2[2] / area2];
    }
    const i0 = this.pushVert(p0, n0 || fn, u0, v0);
    const i1 = this.pushVert(p1, n1 || fn, u1, v0);
    const i2 = this.pushVert(p2, n2 || fn, u1, v1);
    const i3 = this.pushVert(p3, n3 || fn, u0, v1);
    this.idx.push(i0, i1, i2, i0, i2, i3);
  }

  addBox(cx, cy, cz, sx, sy, sz, uvScale = 0.25, basis = null) {
    const hx = sx * 0.5;
    const hy = sy * 0.5;
    const hz = sz * 0.5;
    const o = [cx, cy, cz];
    const tp = (x, y, z) => (basis ? xformBasis(basis, o, x, y, z) : [cx + x, cy + y, cz + z]);
    const faces = [
      [tp(-hx, -hy, hz), tp(hx, -hy, hz), tp(hx, hy, hz), tp(-hx, hy, hz), sx, sy],
      [tp(hx, -hy, -hz), tp(-hx, -hy, -hz), tp(-hx, hy, -hz), tp(hx, hy, -hz), sx, sy],
      [tp(hx, -hy, hz), tp(hx, -hy, -hz), tp(hx, hy, -hz), tp(hx, hy, hz), sz, sy],
      [tp(-hx, -hy, -hz), tp(-hx, -hy, hz), tp(-hx, hy, hz), tp(-hx, hy, -hz), sz, sy],
      [tp(-hx, hy, hz), tp(hx, hy, hz), tp(hx, hy, -hz), tp(-hx, hy, -hz), sx, sz],
      [tp(-hx, -hy, -hz), tp(hx, -hy, -hz), tp(hx, -hy, hz), tp(-hx, -hy, hz), sx, sz],
    ];
    for (const [a, b, c, d, uw, vh] of faces) {
      this.addQuad(a, b, c, d, 0, 0, uw * uvScale, vh * uvScale);
    }
  }

  addBeveledBox(cx, cy, cz, sx, sy, sz, bevel = 0.03, uvScale = 0.4, basis = null) {
    const hx = sx * 0.5;
    const hy = sy * 0.5;
    const hz = sz * 0.5;
    const b = Math.max(0, Math.min(bevel, hx * 0.38, hy * 0.38, hz * 0.38));
    if (b < 1e-4) {
      this.addBox(cx, cy, cz, sx, sy, sz, uvScale, basis);
      return;
    }
    const ix = hx - b;
    const iy = hy - b;
    const iz = hz - b;
    const o = [cx, cy, cz];
    const tp = (x, y, z) => (basis ? xformBasis(basis, o, x, y, z) : [cx + x, cy + y, cz + z]);
    const q = (a, b1, c, d, uw, vh) => this.addQuad(a, b1, c, d, 0, 0, uw * uvScale, vh * uvScale);
    const bs = b * 1.414 * uvScale;

    // 6 main planar faces
    q(tp(-ix, -iy, hz), tp(ix, -iy, hz), tp(ix, iy, hz), tp(-ix, iy, hz), ix * 2, iy * 2);
    q(tp(ix, -iy, -hz), tp(-ix, -iy, -hz), tp(-ix, iy, -hz), tp(ix, iy, -hz), ix * 2, iy * 2);
    q(tp(hx, -iy, iz), tp(hx, -iy, -iz), tp(hx, iy, -iz), tp(hx, iy, iz), iz * 2, iy * 2);
    q(tp(-hx, -iy, -iz), tp(-hx, -iy, iz), tp(-hx, iy, iz), tp(-hx, iy, -iz), iz * 2, iy * 2);
    q(tp(-ix, hy, iz), tp(ix, hy, iz), tp(ix, hy, -iz), tp(-ix, hy, -iz), ix * 2, iz * 2);
    q(tp(-ix, -hy, -iz), tp(ix, -hy, -iz), tp(ix, -hy, iz), tp(-ix, -hy, iz), ix * 2, iz * 2);

    // 12 bevel strips
    q(tp(ix, -iy, hz), tp(hx, -iy, iz), tp(hx, iy, iz), tp(ix, iy, hz), iy * 2, bs);
    q(tp(hx, -iy, -iz), tp(ix, -iy, -hz), tp(ix, iy, -hz), tp(hx, iy, -iz), iy * 2, bs);
    q(tp(-ix, -iy, -hz), tp(-hx, -iy, -iz), tp(-hx, iy, -iz), tp(-ix, iy, -hz), iy * 2, bs);
    q(tp(-hx, -iy, iz), tp(-ix, -iy, hz), tp(-ix, iy, hz), tp(-hx, iy, iz), iy * 2, bs);

    q(tp(-ix, iy, hz), tp(ix, iy, hz), tp(ix, hy, iz), tp(-ix, hy, iz), ix * 2, bs);
    q(tp(ix, iy, -hz), tp(-ix, iy, -hz), tp(-ix, hy, -iz), tp(ix, hy, -iz), ix * 2, bs);
    q(tp(hx, iy, iz), tp(hx, iy, -iz), tp(ix, hy, -iz), tp(ix, hy, iz), iz * 2, bs);
    q(tp(-hx, iy, -iz), tp(-hx, iy, iz), tp(-ix, hy, iz), tp(-ix, hy, -iz), iz * 2, bs);

    q(tp(-ix, -hy, iz), tp(ix, -hy, iz), tp(ix, -iy, hz), tp(-ix, -iy, hz), ix * 2, bs);
    q(tp(ix, -hy, -iz), tp(-ix, -hy, -iz), tp(-ix, -iy, -hz), tp(ix, -iy, -hz), ix * 2, bs);
    q(tp(ix, -hy, iz), tp(ix, -hy, -iz), tp(hx, -iy, -iz), tp(hx, -iy, iz), iz * 2, bs);
    q(tp(-ix, -hy, -iz), tp(-ix, -hy, iz), tp(-hx, -iy, iz), tp(-hx, -iy, -iz), iz * 2, bs);

    // 8 chamfer corner triangles (outward normal hint)
    const cn = (sx1, sy1, sz1) => (basis ? v3Norm(rotVec([sx1, sy1, sz1], basis)) : v3Norm([sx1, sy1, sz1]));
    this.addTri(tp(ix, iy, hz), tp(hx, iy, iz), tp(ix, hy, iz), [0, 0], [bs, 0], [0, bs], cn(1, 1, 1), cn(1, 1, 1), cn(1, 1, 1));
    this.addTri(tp(hx, iy, -iz), tp(ix, iy, -hz), tp(ix, hy, -iz), [0, 0], [bs, 0], [0, bs], cn(1, 1, -1), cn(1, 1, -1), cn(1, 1, -1));
    this.addTri(tp(-ix, iy, -hz), tp(-hx, iy, -iz), tp(-ix, hy, -iz), [0, 0], [bs, 0], [0, bs], cn(-1, 1, -1), cn(-1, 1, -1), cn(-1, 1, -1));
    this.addTri(tp(-hx, iy, iz), tp(-ix, iy, hz), tp(-ix, hy, iz), [0, 0], [bs, 0], [0, bs], cn(-1, 1, 1), cn(-1, 1, 1), cn(-1, 1, 1));

    this.addTri(tp(ix, -iy, hz), tp(ix, -hy, iz), tp(hx, -iy, iz), [0, 0], [bs, 0], [0, bs], cn(1, -1, 1), cn(1, -1, 1), cn(1, -1, 1));
    this.addTri(tp(hx, -iy, -iz), tp(ix, -hy, -iz), tp(ix, -iy, -hz), [0, 0], [bs, 0], [0, bs], cn(1, -1, -1), cn(1, -1, -1), cn(1, -1, -1));
    this.addTri(tp(-ix, -iy, -hz), tp(-ix, -hy, -iz), tp(-hx, -iy, -iz), [0, 0], [bs, 0], [0, bs], cn(-1, -1, -1), cn(-1, -1, -1), cn(-1, -1, -1));
    this.addTri(tp(-hx, -iy, iz), tp(-ix, -hy, iz), tp(-ix, -iy, hz), [0, 0], [bs, 0], [0, bs], cn(-1, -1, 1), cn(-1, -1, 1), cn(-1, -1, 1));
  }

  addOrientedBox(pA, pB, width, height, bevel = 0.02, uvScale = 0.35, upHint = [0, 1, 0]) {
    const dir = v3Sub(pB, pA);
    const len = v3Len(dir);
    if (len < 1e-4) return;
    const z = v3Scale(dir, 1 / len);
    let ref = upHint;
    if (Math.abs(z[0] * ref[0] + z[1] * ref[1] + z[2] * ref[2]) > 0.94) {
      ref = Math.abs(z[1]) < 0.8 ? [0, 1, 0] : [1, 0, 0];
    }
    const x = v3Norm(v3Cross(ref, z));
    const y = v3Norm(v3Cross(z, x));
    const mid = v3Scale(v3Add(pA, pB), 0.5);
    this.addBeveledBox(mid[0], mid[1], mid[2], width, height, len, bevel, uvScale, { x, y, z });
  }

  addOrientedCylinder(pA, pB, rA, rB, segs = 10, uvScale = 0.6, capEnds = true) {
    const dir = v3Sub(pB, pA);
    const len = v3Len(dir);
    if (len < 1e-4) return;
    const y = v3Scale(dir, 1 / len);
    const ref = Math.abs(y[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const x = v3Norm(v3Cross(ref, y));
    const z = v3Norm(v3Cross(x, y));
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * TAU;
      const a1 = ((i + 1) / segs) * TAU;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);
      const n0 = v3Add(v3Scale(x, c0), v3Scale(z, s0));
      const n1 = v3Add(v3Scale(x, c1), v3Scale(z, s1));
      const v0 = v3Add(pA, v3Scale(n0, rA));
      const v1 = v3Add(pA, v3Scale(n1, rA));
      const v2 = v3Add(pB, v3Scale(n1, rB));
      const v3 = v3Add(pB, v3Scale(n0, rB));
      this.addQuad(v0, v3, v2, v1, (i / segs) * uvScale, 0, ((i + 1) / segs) * uvScale, len * uvScale, n0, n0, n1, n1);
      if (capEnds && rA > 1e-4) {
        const dn = v3Scale(y, -1);
        this.addTri(pA, v0, v1, [0.5, 0.5], [0, 0], [1, 0], dn, dn, dn);
      }
      if (capEnds && rB > 1e-4) {
        this.addTri(pB, v2, v3, [0.5, 0.5], [1, 0], [0, 0], y, y, y);
      }
    }
  }

  addPrism(cx, cz, y0, y1, r0, r1, segs = 12, phase = 0, uvScale = 0.5, capBot = true, capTop = true) {
    const h = y1 - y0;
    if (h < 1e-4) return;
    for (let i = 0; i < segs; i++) {
      const a0 = phase + (i / segs) * TAU;
      const a1 = phase + ((i + 1) / segs) * TAU;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);
      const p0 = [cx + c0 * r0, y0, cz + s0 * r0];
      const p1 = [cx + c1 * r0, y0, cz + s1 * r0];
      const p2 = [cx + c1 * r1, y1, cz + s1 * r1];
      const p3 = [cx + c0 * r1, y1, cz + s0 * r1];
      const slope = (r0 - r1) / h;
      const n0 = v3Norm([c0, slope, s0]);
      const n1 = v3Norm([c1, slope, s1]);
      this.addQuad(p0, p3, p2, p1, (i / segs) * uvScale * 4, 0, ((i + 1) / segs) * uvScale * 4, h * uvScale, n0, n0, n1, n1);
      if (capTop && r1 > 1e-4) {
        this.addTri([cx, y1, cz], p2, p3, [0.5, 0.5], [1, 0], [0, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0]);
      }
      if (capBot && r0 > 1e-4) {
        this.addTri([cx, y0, cz], p0, p1, [0.5, 0.5], [0, 0], [1, 0], [0, -1, 0], [0, -1, 0], [0, -1, 0]);
      }
    }
  }

  addHollowRing(cx, cz, y0, y1, rIn, rOut, segs = 24, phase = 0, uvScale = 0.6) {
    const h = y1 - y0;
    for (let i = 0; i < segs; i++) {
      const a0 = phase + (i / segs) * TAU;
      const a1 = phase + ((i + 1) / segs) * TAU;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);
      const u0 = (i / segs) * uvScale * 4;
      const u1 = ((i + 1) / segs) * uvScale * 4;

      const o0 = [cx + c0 * rOut, y0, cz + s0 * rOut];
      const o1 = [cx + c1 * rOut, y0, cz + s1 * rOut];
      const o2 = [cx + c1 * rOut, y1, cz + s1 * rOut];
      const o3 = [cx + c0 * rOut, y1, cz + s0 * rOut];
      const i0 = [cx + c0 * rIn, y0, cz + s0 * rIn];
      const i1 = [cx + c1 * rIn, y0, cz + s1 * rIn];
      const i2 = [cx + c1 * rIn, y1, cz + s1 * rIn];
      const i3 = [cx + c0 * rIn, y1, cz + s0 * rIn];

      const on0 = [c0, 0, s0];
      const on1 = [c1, 0, s1];
      const in0 = [-c0, 0, -s0];
      const in1 = [-c1, 0, -s1];

      // Outer, inner, top, bottom
      this.addQuad(o0, o3, o2, o1, u0, 0, u1, h * uvScale, on0, on0, on1, on1);
      this.addQuad(i1, i2, i3, i0, u0, 0, u1, h * uvScale, in1, in1, in0, in0);
      this.addQuad(o3, i3, i2, o2, u0, 0, u1, (rOut - rIn) * uvScale, [0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0]);
      this.addQuad(i0, o0, o1, i1, u0, 0, u1, (rOut - rIn) * uvScale, [0, -1, 0], [0, -1, 0], [0, -1, 0], [0, -1, 0]);
    }
  }

  addMachinedTorus(radius, profile, segs = 40, uvScale = 1.0) {
    const pLen = profile.length;
    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * TAU;
      const a1 = ((s + 1) / segs) * TAU;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);
      const u0 = (s / segs) * uvScale * 4;
      const u1 = ((s + 1) / segs) * uvScale * 4;

      for (let p = 0; p < pLen; p++) {
        const pr0 = profile[p];
        const pr1 = profile[(p + 1) % pLen];
        const r0 = radius + pr0[0];
        const y0 = pr0[1];
        const r1 = radius + pr1[0];
        const y1 = pr1[1];

        const p0 = [c0 * r0, y0, s0 * r0];
        const p1 = [c0 * r1, y1, s0 * r1];
        const p2 = [c1 * r1, y1, s1 * r1];
        const p3 = [c1 * r0, y0, s1 * r0];
        this.addQuad(p0, p1, p2, p3, u0, p / pLen, u1, (p + 1) / pLen);
      }
    }
  }

  finalize() {
    const vc = this.pos.length / 3;
    return {
      positions: new Float32Array(this.pos),
      normals: new Float32Array(this.nor),
      uvs: new Float32Array(this.uv),
      indices: vc > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx),
    };
  }
}

// ============================================================================
// 1. MONUMENTAL ORBITAL CATHEDRAL-FOUNDRY SET (open front so cameras never clip)
// ============================================================================
export function buildFoundryCathedralSet({
  spanX = 14.5,
  zMin = -20.5,
  zMax = 14.5,
  archCount = 6,
  openFront = true,
} = {}) {
  const shell = new GeoBuilder();
  const titanium = new GeoBuilder();
  const gold = new GeoBuilder();
  const lights = new GeoBuilder();

  const halfW = Math.max(11.0, Number(spanX) || 14.5);
  const wRatio = halfW / 13.6;
  const totalZ = Math.max(20.0, zMax - zMin);
  const midZ = 0.5 * (zMin + zMax);
  const count = Math.max(3, Math.floor(archCount));

  const archZs = [];
  for (let i = 0; i < count; i++) {
    archZs.push(zMin + 2.8 + (i / Math.max(1, count - 1)) * (totalZ - 5.2));
  }

  // Towering cantilevered Gothic-industrial ribbed arches
  for (let ai = 0; ai < archZs.length; ai++) {
    const z = archZs[ai];
    for (const side of [-1, 1]) {
      // Grounded heavy pier plinth flush on y = 0
      shell.addBeveledBox(side * (halfW + 0.35), 0.72, z, 2.25, 1.44, 2.15, 0.08, 0.28);
      titanium.addBeveledBox(side * (halfW - 0.15), 1.48, z, 1.72, 0.24, 1.82, 0.04, 0.42);
      // Warm amber/cyan safety light strip facing center
      lights.addBox(side * (halfW - 0.86), 0.45, z, 0.09, 0.24, 1.32, 1.0);

      const pts = [
        [side * 13.7 * wRatio, 1.4, z],
        [side * 13.2 * wRatio, 6.4, z],
        [side * 11.4 * wRatio, 10.6, z],
        [side * 7.8 * wRatio, 13.9, z],
        [side * 3.55 * wRatio, 15.8, z],
      ];
      const outerPts = [
        [side * 14.9 * wRatio, 1.4, z],
        [side * 14.7 * wRatio, 6.7, z],
        [side * 12.9 * wRatio, 11.3, z],
        [side * 8.8 * wRatio, 15.0, z],
        [side * 3.9 * wRatio, 17.0, z],
      ];

      for (let s = 0; s < pts.length - 1; s++) {
        const upHint = [0, 0, 1];
        shell.addOrientedBox(pts[s], pts[s + 1], 0.88, 1.18, 0.05, 0.28, upHint);
        shell.addOrientedBox(outerPts[s], outerPts[s + 1], 0.62, 0.92, 0.04, 0.26, upHint);
        const inA = [pts[s][0] - side * 0.44, pts[s][1], z];
        const inB = [pts[s + 1][0] - side * 0.44, pts[s + 1][1], z];
        titanium.addOrientedBox(inA, inB, 0.16, 0.70, 0.02, 0.46, upHint);
        const midOuter = v3Scale(v3Add(outerPts[s], outerPts[s + 1]), 0.5);
        titanium.addOrientedBox(pts[s], midOuter, 0.20, 0.20, 0.02, 0.5, upHint);
        titanium.addOrientedBox(midOuter, pts[s + 1], 0.20, 0.20, 0.02, 0.5, upHint);
      }

      // Soffit recessed linear floodlight strips on interior arches
      if (ai > 0 && ai < archZs.length - 1) {
        const lA = [side * 10.6 * wRatio, 10.9, z];
        const lB = [side * 7.5 * wRatio, 13.4, z];
        lights.addOrientedBox(lA, lB, 0.18, 0.36, 0.01, 1.0, [0, 0, 1]);
      }

      // Catwalk gusset bracket (y = 4.2m) & crane rail cantilever (y = 10.3m)
      titanium.addOrientedBox(
        [side * 13.5 * wRatio, 2.75, z],
        [side * 11.2 * wRatio, 4.05, z],
        0.32, 0.44, 0.03, 0.42, [0, 0, 1],
      );
      shell.addBeveledBox(side * 12.4 * wRatio, 4.04, z, 2.4, 0.32, 0.85, 0.03, 0.35);
      shell.addOrientedBox(
        [side * 12.2 * wRatio, 9.2, z],
        [side * 9.6 * wRatio, 10.35, z],
        0.46, 0.60, 0.04, 0.35, [0, 0, 1],
      );
      gold.addBeveledBox(side * 9.6 * wRatio, 10.48, z, 0.92, 0.26, 0.94, 0.03, 0.55);
    }

    // Overhead skylight ridge cross-beam
    shell.addBeveledBox(0, 16.25, z, 7.6 * wRatio, 0.66, 0.94, 0.05, 0.28);
    titanium.addBeveledBox(0, 15.86, z, 6.8 * wRatio, 0.18, 0.54, 0.02, 0.45);
  }

  // Longitudinal side catwalks, rails, louvered bulkheads & overhead rails
  for (const side of [-1, 1]) {
    // Low perimeter armored buttress wall (keeps flanks rich while rear aperture shines)
    shell.addBeveledBox(side * (halfW + 1.05), 5.6, midZ, 0.85, 11.2, totalZ - 2.0, 0.04, 0.18);
    shell.addBeveledBox(side * (halfW + 0.45), 1.15, midZ, 0.46, 2.3, totalZ - 2.4, 0.04, 0.22);
    gold.addBeveledBox(side * (halfW + 0.18), 2.36, midZ, 0.22, 0.24, totalZ - 2.8, 0.02, 0.5);

    // Bay louvers & diagonal skylight baffles
    for (let ai = 0; ai < archZs.length - 1; ai++) {
      const zm = 0.5 * (archZs[ai] + archZs[ai + 1]);
      const bayLen = Math.max(2.2, (archZs[ai + 1] - archZs[ai]) * 0.78);
      shell.addBeveledBox(side * (halfW + 0.45), 7.2, zm, 0.40, 5.8, bayLen, 0.03, 0.22);
      for (let k = -1; k <= 1; k++) {
        titanium.addBeveledBox(side * (halfW + 0.16), 7.2, zm + k * (bayLen * 0.3), 0.22, 5.5, 0.18, 0.02, 0.45);
      }
      lights.addBox(side * (halfW + 0.10), 5.65, zm, 0.08, 0.11, bayLen * 0.62, 1.0);
      lights.addBox(side * 9.22 * wRatio, 10.52, zm, 0.09, 0.15, bayLen * 0.56, 1.0);

      // Angled overhead ceiling baffle louvers framing skylight shafts
      shell.addBeveledBox(side * 6.8 * wRatio, 15.05, zm + 0.35, 3.6, 0.32, 2.1, 0.04, 0.24, {
        x: [0.88, -side * 0.47, 0],
        y: [side * 0.47, 0.88, 0],
        z: [0, 0, 1],
      });
    }

    // Crane rail longitudinal beam
    shell.addBeveledBox(side * 9.6 * wRatio, 10.75, midZ, 0.60, 0.68, totalZ - 3.0, 0.04, 0.26);
    titanium.addBeveledBox(side * 9.6 * wRatio, 11.14, midZ, 0.76, 0.14, totalZ - 3.0, 0.02, 0.45);

    // Elevated perimeter catwalk at y = 4.2m with stanchions & safety rails
    const xOut = side * (halfW + 0.05);
    const xIn = side * 11.2 * wRatio;
    const xm = 0.5 * (xOut + xIn);
    const cw = Math.max(1.8, Math.abs(xOut - xIn));
    shell.addBeveledBox(xm, 4.18, midZ, cw, 0.16, totalZ - 3.2, 0.02, 0.35);
    titanium.addBeveledBox(xIn + side * 0.06, 4.34, midZ, 0.09, 0.18, totalZ - 3.2, 0.01, 0.55);

    for (let z = zMin + 2.5; z <= zMax - 2.5; z += 2.6) {
      titanium.addOrientedCylinder(
        [xIn + side * 0.06, 4.24, z],
        [xIn + side * 0.06, 5.28, z],
        0.036, 0.036, 6, 1.0, false,
      );
    }
    titanium.addOrientedCylinder([xIn + side * 0.06, 5.26, zMin + 2.4], [xIn + side * 0.06, 5.26, zMax - 2.4], 0.034, 0.034, 6, 0.5, true);
    titanium.addOrientedCylinder([xIn + side * 0.06, 4.78, zMin + 2.4], [xIn + side * 0.06, 4.78, zMax - 2.4], 0.024, 0.024, 6, 0.5, true);

    // Grounded vertical support columns descending to y = 0
    for (const sz of [zMin + 6.2, zMax - 6.0]) {
      shell.addBeveledBox(xIn + side * 0.28, 2.05, sz, 0.38, 4.1, 0.38, 0.03, 0.4);
      gold.addBeveledBox(xIn + side * 0.28, 0.11, sz, 0.68, 0.22, 0.68, 0.02, 0.6);
    }

    // Cantilevered banner rigging booms at y = 7.48m
    const zBoom = zMin + 13.5;
    titanium.addOrientedBox([side * (halfW - 0.1), 7.48, zBoom], [side * 6.4 * wRatio, 7.48, zBoom], 0.22, 0.24, 0.025, 0.45, [0, 1, 0]);
    titanium.addOrientedCylinder([side * (halfW - 0.1), 9.65, zBoom], [side * 7.2 * wRatio, 7.56, zBoom], 0.044, 0.044, 6, 0.8, true);
    lights.addBox(side * 6.4 * wRatio, 7.48, zBoom, 0.16, 0.16, 0.22, 1.0);
  }

  // Secondary ceiling linear floodlight bars along skylight spine
  for (let i = 0; i < 4; i++) {
    const lz = zMin + 5.8 + (i / 3) * (totalZ - 11.2);
    for (const side of [-1, 1]) {
      shell.addBeveledBox(side * 3.55 * wRatio, 15.35, lz, 0.48, 0.34, 3.2, 0.03, 0.35);
      lights.addBox(side * 3.38 * wRatio, 15.20, lz, 0.14, 0.12, 2.8, 1.0);
    }
  }

  // Rear Monumental 12-sided Chrono-Aperture Bulkhead Ring framing the orbital planet sky!
  const zBack = zMin;
  const apY = 8.4;
  const apR = 6.9 * wRatio;
  shell.addBeveledBox(0, 0.72, zBack, (halfW + 1.5) * 2, 1.44, 1.8, 0.08, 0.2);
  titanium.addBeveledBox(0, 1.48, zBack + 0.1, (halfW + 1.1) * 2, 0.22, 1.4, 0.03, 0.35);

  for (const side of [-1, 1]) {
    shell.addBeveledBox(side * (apR + 4.4 * wRatio), 8.2, zBack, 7.4 * wRatio, 16.4, 1.5, 0.08, 0.18);
  }
  shell.addBeveledBox(0, 16.25, zBack, (halfW + 1.4) * 2, 2.1, 1.55, 0.08, 0.18);

  const clampY = (y) => Math.max(0.05, y);
  const vpSegs = 12;
  for (let i = 0; i < vpSegs; i++) {
    const a0 = (i / vpSegs) * TAU;
    const a1 = ((i + 1) / vpSegs) * TAU;
    const am = 0.5 * (a0 + a1);
    const p0 = [Math.cos(a0) * apR, clampY(apY + Math.sin(a0) * apR), zBack + 0.25];
    const p1 = [Math.cos(a1) * apR, clampY(apY + Math.sin(a1) * apR), zBack + 0.25];
    const q0 = [Math.cos(a0) * (apR + 1.35), clampY(apY + Math.sin(a0) * (apR + 1.35)), zBack];
    const q1 = [Math.cos(a1) * (apR + 1.35), clampY(apY + Math.sin(a1) * (apR + 1.35)), zBack];
    shell.addOrientedBox(p0, p1, 0.88, 1.52, 0.06, 0.3, [0, 0, 1]);
    titanium.addOrientedBox(q0, q1, 0.42, 0.96, 0.04, 0.42, [0, 0, 1]);
    // Radial stiffening gusset ribs + gold flange rivets
    const gA = [Math.cos(am) * (apR + 0.15), clampY(apY + Math.sin(am) * (apR + 0.15)), zBack + 0.55];
    const gB = [Math.cos(am) * (apR + 2.2), clampY(apY + Math.sin(am) * (apR + 2.2)), zBack + 0.15];
    (i % 3 === 0 ? gold : titanium).addOrientedBox(gA, gB, 0.34, 0.52, 0.03, 0.45, [0, 0, 1]);
    // Inner docking beacon light strips
    if (i % 2 === 0 && Math.sin(am) > -0.78) {
      const m0 = [Math.cos(a0 + 0.08) * (apR - 0.14), clampY(apY + Math.sin(a0 + 0.08) * (apR - 0.14)), zBack + 0.78];
      const m1 = [Math.cos(a1 - 0.08) * (apR - 0.14), clampY(apY + Math.sin(a1 - 0.08) * (apR - 0.14)), zBack + 0.78];
      lights.addOrientedBox(m0, m1, 0.12, 0.12, 0.0, 1.0, [0, 0, 1]);
    }
  }

  // Optional rear blast wall behind camera (kept open by default so Title/Explore/Boss never clip!)
  if (!openFront) {
    shell.addBeveledBox(0, 8.2, zMax + 2.2, (halfW + 1.5) * 2, 16.4, 1.2, 0.06, 0.16);
    titanium.addBeveledBox(0, 6.4, zMax + 1.5, 14.0, 0.45, 0.45, 0.03, 0.35);
  }

  return {
    shell: shell.finalize(),
    titanium: titanium.finalize(),
    gold: gold.finalize(),
    lights: lights.finalize(),
  };
}

// ============================================================================
// 2. RECESSED CHRONO-CORE PEDESTAL (scaled to ~2.95m radius, grounded on y = 0)
// ============================================================================
export function buildChronoCorePedestal({ scale = 1.0 } = {}) {
  const s = Number.isFinite(scale) && scale > 0.1 ? scale : 1.0;
  // Base Helios pedestal reaches r=7.15 bollards; normalize so outer bollards sit at ~2.95*s m
  const k = 0.415 * s;

  const steel = new GeoBuilder();
  const titanium = new GeoBuilder();
  const gold = new GeoBuilder();
  const glow = new GeoBuilder();

  // Tier 1 octagonal anchor apron grounded flush at y = 0
  steel.addPrism(0, 0, 0.0, 0.24 * k, 6.25 * k, 6.0 * k, 8, Math.PI / 8, 0.45, true, true);
  // Tier 2 machined sloped collar
  steel.addPrism(0, 0, 0.24 * k, 0.56 * k, 5.15 * k, 4.75 * k, 16, Math.PI / 16, 0.55, false, true);
  // Tier 3 central raised hollow containment ring around emitter well
  titanium.addHollowRing(0, 0, 0.54 * k, 0.96 * k, 1.95 * k, 2.72 * k, 24, 0, 0.65);
  titanium.addHollowRing(0, 0, 0.90 * k, 1.00 * k, 1.88 * k, 2.52 * k, 24, 0, 0.72);
  // Recessed dark steel emitter well floor
  steel.addPrism(0, 0, 0.24 * k, 0.52 * k, 1.98 * k, 1.98 * k, 24, 0, 0.6, false, true);
  // Gold Kapton thermal baffle lining inner emitter well
  gold.addHollowRing(0, 0, 0.52 * k, 0.92 * k, 1.80 * k, 1.95 * k, 24, 0, 0.85);

  // 12 segmented machined stator emitter coils
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const basis = { x: [-sa, 0, ca], y: [0, 1, 0], z: [ca, 0, sa] };
    glow.addBeveledBox(ca * 1.54 * k, 0.60 * k, sa * 1.54 * k, 0.56 * k, 0.14 * k, 0.20 * k, 0.015 * k, 1.0, basis);
    const aFin = a + Math.PI / 12;
    const cf = Math.cos(aFin);
    const sf = Math.sin(aFin);
    steel.addBeveledBox(cf * 1.54 * k, 0.63 * k, sf * 1.54 * k, 0.11 * k, 0.20 * k, 0.32 * k, 0.015 * k, 0.8, {
      x: [-sf, 0, cf], y: [0, 1, 0], z: [cf, 0, sf],
    });
  }
  // 8 inner plasma focus bars + central node
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + Math.PI / 8;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    glow.addBeveledBox(ca * 0.72 * k, 0.58 * k, sa * 0.72 * k, 0.36 * k, 0.10 * k, 0.16 * k, 0.01 * k, 1.0, {
      x: [-sa, 0, ca], y: [0, 1, 0], z: [ca, 0, sa],
    });
  }
  glow.addPrism(0, 0, 0.52 * k, 0.62 * k, 0.26 * k, 0.20 * k, 12, 0, 1.0, false, true);

  // 8 radial buttress ribs + angled hydraulic damper struts + cable ducts + perimeter bollards
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const basis = { x: [-sa, 0, ca], y: [0, 1, 0], z: [ca, 0, sa] };
    steel.addBeveledBox(ca * 3.15 * k, 0.62 * k, sa * 3.15 * k, 0.46 * k, 0.58 * k, 1.35 * k, 0.04 * k, 0.6, basis);
    titanium.addBeveledBox(ca * 2.55 * k, 0.92 * k, sa * 2.55 * k, 0.56 * k, 0.16 * k, 0.62 * k, 0.025 * k, 0.8, basis);

    // Cable ducts
    steel.addBeveledBox(ca * 5.8 * k, 0.07 * k, sa * 5.8 * k, 0.52 * k, 0.14 * k, 2.5 * k, 0.02 * k, 0.5, basis);
    titanium.addBeveledBox(ca * 5.8 * k, 0.15 * k, sa * 5.8 * k, 0.28 * k, 0.04 * k, 2.2 * k, 0.01 * k, 0.6, basis);

    // Angled hydraulic dampers
    const ad = a + Math.PI / 8;
    const cd = Math.cos(ad);
    const sd = Math.sin(ad);
    titanium.addOrientedCylinder(
      [cd * 3.9 * k, 0.42 * k, sd * 3.9 * k],
      [cd * 2.55 * k, 0.92 * k, sd * 2.55 * k],
      0.09 * k, 0.075 * k, 8, 0.8, true,
    );
    gold.addOrientedCylinder(
      [cd * 3.4 * k, 0.60 * k, sd * 3.4 * k],
      [cd * 3.05 * k, 0.73 * k, sd * 3.05 * k],
      0.115 * k, 0.115 * k, 8, 1.0, true,
    );

    // Machined perimeter bollards with glowing collars
    const ab = a + Math.PI / 16;
    const bx = Math.cos(ab) * 7.05 * k;
    const bz = Math.sin(ab) * 7.05 * k;
    steel.addPrism(bx, bz, 0.0, 0.08 * k, 0.30 * k, 0.26 * k, 6, 0, 0.9, true, true);
    titanium.addPrism(bx, bz, 0.08 * k, 1.05 * k, 0.16 * k, 0.13 * k, 8, 0, 0.9, false, true);
    glow.addHollowRing(bx, bz, 0.88 * k, 0.98 * k, 0.11 * k, 0.16 * k, 12, 0, 1.0);
    steel.addPrism(bx, bz, 1.05 * k, 1.15 * k, 0.14 * k, 0.08 * k, 8, 0, 1.0, false, true);
  }

  return {
    steel: steel.finalize(),
    titanium: titanium.finalize(),
    gold: gold.finalize(),
    glow: glow.finalize(),
  };
}

// ============================================================================
// 3. CHRONO-CORE ASSEMBLY (plasma star + containment cage + 3 gyroscopic rings)
// ============================================================================
function buildPlasmaSphereGeo(radius = 0.78, segs = 28, rings = 18) {
  const gb = new GeoBuilder();
  for (let r = 0; r < rings; r++) {
    const t0 = r / rings;
    const t1 = (r + 1) / rings;
    const ph0 = t0 * Math.PI;
    const ph1 = t1 * Math.PI;
    for (let s = 0; s < segs; s++) {
      const u0 = s / segs;
      const u1 = (s + 1) / segs;
      const th0 = u0 * TAU;
      const th1 = u1 * TAU;
      const pt = (ph, th) => {
        const sp = Math.sin(ph);
        const cp = Math.cos(ph);
        const mod = 1.0 + 0.045 * Math.sin(th * 6.0) * Math.sin(ph * 3.0);
        const rr = radius * mod;
        const n = [sp * Math.cos(th), cp, sp * Math.sin(th)];
        return { p: [n[0] * rr, n[1] * rr, n[2] * rr], n };
      };
      const a = pt(ph0, th0);
      const b = pt(ph0, th1);
      const c = pt(ph1, th1);
      const d = pt(ph1, th0);
      if (r === 0) {
        gb.addTri(a.p, c.p, d.p, [u0, t0], [u1, t1], [u0, t1], a.n, c.n, d.n);
      } else if (r === rings - 1) {
        gb.addTri(a.p, b.p, d.p, [u0, t0], [u1, t0], [u0, t1], a.n, b.n, d.n);
      } else {
        gb.addQuad(a.p, b.p, c.p, d.p, u0, t0, u1, t1, a.n, b.n, c.n, d.n);
      }
    }
  }
  return gb.finalize();
}

function buildContainmentCageGeo(radius = 1.12) {
  const gb = new GeoBuilder();
  const bandProf = [
    [-0.08, -0.14], [0.06, -0.14], [0.11, -0.07],
    [0.11, 0.07], [0.06, 0.14], [-0.08, 0.14],
    [-0.12, 0.07], [-0.12, -0.07],
  ];
  const parts = [];
  for (const dy of [-0.26, 0.26]) {
    const tmp = new GeoBuilder();
    tmp.addMachinedTorus(radius, bandProf, 32, 1.0);
    const tg = tmp.finalize();
    for (let i = 0; i < tg.positions.length; i += 3) tg.positions[i + 1] += dy;
    parts.push(tg);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    for (let k = 0; k < 6; k++) {
      const p0 = -Math.PI * 0.36 + (k / 6) * Math.PI * 0.72;
      const p1 = -Math.PI * 0.36 + ((k + 1) / 6) * Math.PI * 0.72;
      gb.addOrientedBox(
        [ca * Math.cos(p0) * (radius + 0.04), Math.sin(p0) * (radius + 0.04), sa * Math.cos(p0) * (radius + 0.04)],
        [ca * Math.cos(p1) * (radius + 0.04), Math.sin(p1) * (radius + 0.04), sa * Math.cos(p1) * (radius + 0.04)],
        0.12, 0.16, 0.02, 1.2, [ca, 0, sa],
      );
    }
  }
  for (const s of [-1, 1]) {
    const yBase = s * radius * 0.88;
    const yTip = s * (radius + 0.32);
    gb.addPrism(0, 0, Math.min(yBase, yTip), Math.max(yBase, yTip), s > 0 ? 0.56 : 0.30, s > 0 ? 0.30 : 0.56, 12, 0, 1.0, true, true);
  }
  parts.push(gb.finalize());
  return mergeGeos(parts);
}

function buildGyroRingGeo(radius = 1.55, tube = 0.09, lugs = 4) {
  const gb = new GeoBuilder();
  const w = tube * 0.78;
  const h = tube * 1.18;
  const b = tube * 0.28;
  const profile = [
    [-w, -h + b], [-w + b, -h], [w - b, -h], [w, -h + b],
    [w, -h * 0.36], [w + tube * 0.24, -h * 0.22], [w + tube * 0.24, h * 0.22], [w, h * 0.36],
    [w, h - b], [w - b, h], [-w + b, h], [-w, h - b],
    [-w, h * 0.36], [-w - tube * 0.14, h * 0.18], [-w - tube * 0.14, -h * 0.18], [-w, -h * 0.36],
  ];
  gb.addMachinedTorus(radius, profile, 48, 1.0);
  for (let i = 0; i < lugs; i++) {
    const a = (i / lugs) * TAU;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const basis = { x: [-sa, 0, ca], y: [0, 1, 0], z: [ca, 0, sa] };
    gb.addBeveledBox(ca * radius, 0, sa * radius, tube * 2.1, h * 2.45, tube * 2.8, tube * 0.22, 1.2, basis);
    gb.addOrientedCylinder(
      [ca * (radius + w * 0.6), 0, sa * (radius + w * 0.6)],
      [ca * (radius + tube * 2.2), 0, sa * (radius + tube * 2.2)],
      tube * 0.68, tube * 0.56, 10, 1.2, true,
    );
    gb.addOrientedCylinder(
      [ca * (radius - tube * 1.65), 0, sa * (radius - tube * 1.65)],
      [ca * (radius - w * 0.6), 0, sa * (radius - w * 0.6)],
      tube * 0.52, tube * 0.62, 10, 1.2, true,
    );
  }
  for (let i = 0; i < lugs * 2; i++) {
    const a = (i / (lugs * 2)) * TAU + Math.PI / (lugs * 2);
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    gb.addBeveledBox(ca * (radius + w * 0.9), 0, sa * (radius + w * 0.9), tube * 1.2, h * 1.25, tube * 0.85, tube * 0.12, 1.4, {
      x: [-sa, 0, ca], y: [0, 1, 0], z: [ca, 0, sa],
    });
  }
  return gb.finalize();
}

export function buildChronoCoreAssembly() {
  return {
    coreInner: buildPlasmaSphereGeo(0.78, 28, 18),
    coreShell: buildContainmentCageGeo(1.12),
    gimbalRingA: buildGyroRingGeo(1.55, 0.088, 4),
    gimbalRingB: buildGyroRingGeo(1.92, 0.095, 6),
    gimbalRingC: buildGyroRingGeo(2.28, 0.105, 8),
  };
}

// ============================================================================
// 4. WORLD MAP & SKY-SEA MEGASTRUCTURES (Orbital Beacon Spires & Ring Arches)
// ============================================================================
export function buildWorldMegastructureSet() {
  const spireSteel = new GeoBuilder();
  const spireGlow = new GeoBuilder();
  const orbitalArch = new GeoBuilder();

  // Monumental tapered Orbital Beacon Spire Tower (grounded at y = 0, height ~16m)
  spireSteel.addPrism(0, 0, 0.0, 1.6, 3.1, 2.4, 8, Math.PI / 8, 0.4, true, true);
  spireSteel.addPrism(0, 0, 1.6, 10.8, 1.55, 0.88, 8, Math.PI / 8, 0.5, false, true);
  // 4 radial buttress fins climbing lower spire
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    spireSteel.addOrientedBox([ca * 2.7, 0.0, sa * 2.7], [ca * 1.1, 6.2, sa * 1.1], 0.45, 0.72, 0.04, 0.45, [0, 1, 0]);
  }
  // Upper docking crown rings
  spireSteel.addHollowRing(0, 0, 10.8, 11.4, 1.4, 2.55, 16, 0, 0.5);
  spireSteel.addHollowRing(0, 0, 13.0, 13.5, 1.1, 2.0, 16, 0, 0.5);
  spireSteel.addPrism(0, 0, 13.5, 16.4, 0.65, 0.14, 8, 0, 0.6, true, true);

  // Glowing beacon plasma core & collar bands
  spireGlow.addHollowRing(0, 0, 5.2, 5.55, 1.24, 1.40, 12, 0, 0.8);
  spireGlow.addHollowRing(0, 0, 8.8, 9.15, 1.02, 1.18, 12, 0, 0.8);
  spireGlow.addHollowRing(0, 0, 11.45, 12.95, 0.45, 0.72, 16, 0, 1.0);
  spireGlow.addPrism(0, 0, 16.3, 17.1, 0.36, 0.18, 12, 0, 1.0, true, true);

  // Giant Orbital Ring Arch spanning continents (centered at origin, arching over Y >= 0)
  const archR = 46.0;
  const archSegs = 28;
  for (let i = 0; i < archSegs; i++) {
    const a0 = 0.08 + (i / archSegs) * (Math.PI - 0.16);
    const a1 = 0.08 + ((i + 1) / archSegs) * (Math.PI - 0.16);
    const p0 = [Math.cos(a0) * archR, Math.sin(a0) * archR * 0.78 - 2.0, 0];
    const p1 = [Math.cos(a1) * archR, Math.sin(a1) * archR * 0.78 - 2.0, 0];
    orbitalArch.addOrientedBox(p0, p1, 1.85, 2.35, 0.18, 0.12, [0, 0, 1]);
    if (i % 3 === 0) {
      const mid = v3Scale(v3Add(p0, p1), 0.5);
      orbitalArch.addBeveledBox(mid[0], mid[1], mid[2], 3.2, 3.2, 3.2, 0.25, 0.16);
    }
  }

  return {
    spireSteel: spireSteel.finalize(),
    spireGlow: spireGlow.finalize(),
    orbitalArch: orbitalArch.finalize(),
  };
}
