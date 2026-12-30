// HELIOS-IX · Autonomous Orbital Foundry — Pure-JS Procedural Hard-Surface Geometry
// Zero external dependencies, zero CDN assets, zero degenerate triangles.
// All meshes: outward CCW winding, crisp normals, proportional UVs, grounded on y = 0.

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
function v3Dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function v3Len(a) { return Math.hypot(a[0], a[1], a[2]); }
function v3Norm(a) {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l > 1e-10 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
}

function makeBasisFromDir(dir) {
  const y = v3Norm(dir);
  const ref = Math.abs(y[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const x = v3Norm(v3Cross(ref, y));
  const z = v3Norm(v3Cross(x, y));
  return { x, y, z };
}

function xformBasis(b, o, lx, ly, lz) {
  return [
    o[0] + b.x[0] * lx + b.y[0] * ly + b.z[0] * lz,
    o[1] + b.x[1] * lx + b.y[1] * ly + b.z[1] * lz,
    o[2] + b.x[2] * lx + b.y[2] * ly + b.z[2] * lz,
  ];
}

function rotY(p, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c];
}

function rotVec(p, basis) {
  return [
    basis.x[0] * p[0] + basis.y[0] * p[1] + basis.z[0] * p[2],
    basis.x[1] * p[0] + basis.y[1] * p[1] + basis.z[1] * p[2],
    basis.x[2] * p[0] + basis.y[2] * p[1] + basis.z[2] * p[2],
  ];
}

class GeoBuilder {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.uv = [];
    this.idx = [];
  }

  pushVert(p, n, u, v) {
    const i = this.pos.length / 3;
    this.pos.push(p[0], p[1], p[2]);
    this.nor.push(n[0], n[1], n[2]);
    this.uv.push(u, v);
    return i;
  }

  addTri(p0, p1, p2, uv0, uv1, uv2, n0, n1, n2) {
    const e1 = v3Sub(p1, p0);
    const e2 = v3Sub(p2, p0);
    const cr = v3Cross(e1, e2);
    const area2 = v3Len(cr);
    if (area2 < 1e-10 || !Number.isFinite(area2)) return;
    const fn = [cr[0] / area2, cr[1] / area2, cr[2] / area2];
    const i0 = this.pushVert(p0, n0 || fn, uv0 ? uv0[0] : 0, uv0 ? uv0[1] : 0);
    const i1 = this.pushVert(p1, n1 || fn, uv1 ? uv1[0] : 1, uv1 ? uv1[1] : 0);
    const i2 = this.pushVert(p2, n2 || fn, uv2 ? uv2[0] : 0, uv2 ? uv2[1] : 1);
    this.idx.push(i0, i1, i2);
  }

  // CCW quad facing outward (p0 -> p1 -> p2 -> p3)
  addQuad(p0, p1, p2, p3, u0 = 0, v0 = 0, u1 = 1, v1 = 1, n0, n1, n2, n3) {
    const e1 = v3Sub(p1, p0);
    const e2 = v3Sub(p2, p0);
    const cr = v3Cross(e1, e2);
    let area2 = v3Len(cr);
    let fn = area2 > 1e-10 ? [cr[0] / area2, cr[1] / area2, cr[2] / area2] : null;
    if (!fn) {
      const e3 = v3Sub(p3, p0);
      const cr2 = v3Cross(e2, e3);
      area2 = v3Len(cr2);
      if (area2 < 1e-10) return;
      fn = [cr2[0] / area2, cr2[1] / area2, cr2[2] / area2];
    }
    const i0 = this.pushVert(p0, n0 || fn, u0, v0);
    const i1 = this.pushVert(p1, n1 || fn, u1, v0);
    const i2 = this.pushVert(p2, n2 || fn, u1, v1);
    const i3 = this.pushVert(p3, n3 || fn, u0, v1);
    this.idx.push(i0, i1, i2, i0, i2, i3);
  }

  addQuadUV(p0, p1, p2, p3, uv0, uv1, uv2, uv3, n0, n1, n2, n3) {
    const e1 = v3Sub(p1, p0);
    const e2 = v3Sub(p2, p0);
    const cr = v3Cross(e1, e2);
    let area2 = v3Len(cr);
    let fn = area2 > 1e-10 ? [cr[0] / area2, cr[1] / area2, cr[2] / area2] : null;
    if (!fn) {
      const e3 = v3Sub(p3, p0);
      const cr2 = v3Cross(e2, e3);
      area2 = v3Len(cr2);
      if (area2 < 1e-10) return;
      fn = [cr2[0] / area2, cr2[1] / area2, cr2[2] / area2];
    }
    const i0 = this.pushVert(p0, n0 || fn, uv0[0], uv0[1]);
    const i1 = this.pushVert(p1, n1 || fn, uv1[0], uv1[1]);
    const i2 = this.pushVert(p2, n2 || fn, uv2[0], uv2[1]);
    const i3 = this.pushVert(p3, n3 || fn, uv3[0], uv3[1]);
    this.idx.push(i0, i1, i2, i0, i2, i3);
  }

  // Oriented plain box helper (used for thin rails/trim)
  addBox(cx, cy, cz, sx, sy, sz, uvScale = 0.25, basis = null) {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const o = [cx, cy, cz];
    const tp = (x, y, z) => basis ? xformBasis(basis, o, x, y, z) : [cx + x, cy + y, cz + z];
    const faces = [
      // +Z
      [tp(-hx, -hy, hz), tp(hx, -hy, hz), tp(hx, hy, hz), tp(-hx, hy, hz), sx, sy],
      // -Z
      [tp(hx, -hy, -hz), tp(-hx, -hy, -hz), tp(-hx, hy, -hz), tp(hx, hy, -hz), sx, sy],
      // +X
      [tp(hx, -hy, hz), tp(hx, -hy, -hz), tp(hx, hy, -hz), tp(hx, hy, hz), sz, sy],
      // -X
      [tp(-hx, -hy, -hz), tp(-hx, -hy, hz), tp(-hx, hy, hz), tp(-hx, hy, -hz), sz, sy],
      // +Y
      [tp(-hx, hy, hz), tp(hx, hy, hz), tp(hx, hy, -hz), tp(-hx, hy, -hz), sx, sz],
      // -Y
      [tp(-hx, -hy, -hz), tp(hx, -hy, -hz), tp(hx, -hy, hz), tp(-hx, -hy, hz), sx, sz],
    ];
    for (const [a, b, c, d, uw, vh] of faces) {
      this.addQuad(a, b, c, d, 0, 0, uw * uvScale, vh * uvScale);
    }
  }

  // True 26-face chamfered hard-surface aerospace block (catches crisp specular bevels!)
  addBeveledBox(cx, cy, cz, sx, sy, sz, bevel = 0.03, uvScale = 0.5, basis = null) {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const b = Math.max(0, Math.min(bevel, hx * 0.42, hy * 0.42, hz * 0.42));
    if (b < 1e-4) {
      this.addBox(cx, cy, cz, sx, sy, sz, uvScale, basis);
      return;
    }
    const ix = hx - b, iy = hy - b, iz = hz - b;
    const o = [cx, cy, cz];
    const tp = (x, y, z) => basis ? xformBasis(basis, o, x, y, z) : [cx + x, cy + y, cz + z];
    const tn = (nx, ny, nz) => basis ? v3Norm(rotVec([nx, ny, nz], basis)) : v3Norm([nx, ny, nz]);

    // 6 main planar faces
    const q = (a, b1, c, d, uw, vh) => this.addQuad(a, b1, c, d, 0, 0, uw * uvScale, vh * uvScale);
    // +Z, -Z
    q(tp(-ix, -iy, hz), tp(ix, -iy, hz), tp(ix, iy, hz), tp(-ix, iy, hz), ix * 2, iy * 2);
    q(tp(ix, -iy, -hz), tp(-ix, -iy, -hz), tp(-ix, iy, -hz), tp(ix, iy, -hz), ix * 2, iy * 2);
    // +X, -X
    q(tp(hx, -iy, iz), tp(hx, -iy, -iz), tp(hx, iy, -iz), tp(hx, iy, iz), iz * 2, iy * 2);
    q(tp(-hx, -iy, -iz), tp(-hx, -iy, iz), tp(-hx, iy, iz), tp(-hx, iy, -iz), iz * 2, iy * 2);
    // +Y, -Y
    q(tp(-ix, hy, iz), tp(ix, hy, iz), tp(ix, hy, -iz), tp(-ix, hy, -iz), ix * 2, iz * 2);
    q(tp(-ix, -hy, -iz), tp(ix, -hy, -iz), tp(ix, -hy, iz), tp(-ix, -hy, iz), ix * 2, iz * 2);

    // 12 bevel strips (outward CCW)
    const bs = b * 1.414 * uvScale;
    const quadFlat = (a, b1, c, d, len) => this.addQuad(a, b1, c, d, 0, 0, len * uvScale, bs);
    // Vertical edges (4)
    quadFlat(tp(ix, -iy, hz), tp(hx, -iy, iz), tp(hx, iy, iz), tp(ix, iy, hz), iy * 2);
    quadFlat(tp(hx, -iy, -iz), tp(ix, -iy, -hz), tp(ix, iy, -hz), tp(hx, iy, -iz), iy * 2);
    quadFlat(tp(-ix, -iy, -hz), tp(-hx, -iy, -iz), tp(-hx, iy, -iz), tp(-ix, iy, -hz), iy * 2);
    quadFlat(tp(-hx, -iy, iz), tp(-ix, -iy, hz), tp(-ix, iy, hz), tp(-hx, iy, iz), iy * 2);
    // Top edges (4)
    quadFlat(tp(-ix, iy, hz), tp(ix, iy, hz), tp(ix, hy, iz), tp(-ix, hy, iz), ix * 2);
    quadFlat(tp(ix, iy, -hz), tp(-ix, iy, -hz), tp(-ix, hy, -iz), tp(ix, hy, -iz), ix * 2);
    quadFlat(tp(hx, iy, iz), tp(hx, iy, -iz), tp(ix, hy, -iz), tp(ix, hy, iz), iz * 2);
    quadFlat(tp(-hx, iy, -iz), tp(-hx, iy, iz), tp(-ix, hy, iz), tp(-ix, hy, -iz), iz * 2);
    // Bottom edges (4)
    quadFlat(tp(ix, -iy, hz), tp(-ix, -iy, hz), tp(-ix, -hy, iz), tp(ix, -hy, iz), ix * 2);
    quadFlat(tp(-ix, -iy, -hz), tp(ix, -iy, -hz), tp(ix, -hy, -iz), tp(-ix, -hy, -iz), ix * 2);
    quadFlat(tp(hx, -iy, -iz), tp(hx, -iy, iz), tp(ix, -hy, iz), tp(ix, -hy, -iz), iz * 2);
    quadFlat(tp(-hx, -iy, iz), tp(-hx, -iy, -iz), tp(-ix, -hy, -iz), tp(-ix, -hy, iz), iz * 2);

    // 8 corner bevel triangles (CCW from outside)
    for (const sxn of [-1, 1]) {
      for (const syn of [-1, 1]) {
        for (const szn of [-1, 1]) {
          const px = tp(sxn * hx, syn * iy, szn * iz);
          const py = tp(sxn * ix, syn * hy, szn * iz);
          const pz = tp(sxn * ix, syn * iy, szn * hz);
          const cn = tn(sxn, syn, szn);
          // Ensure outward CCW order
          const cr = v3Cross(v3Sub(py, px), v3Sub(pz, px));
          if (v3Dot(cr, cn) >= 0) {
            this.addTri(px, py, pz, [0, 0], [bs, 0], [0, bs], cn, cn, cn);
          } else {
            this.addTri(px, pz, py, [0, 0], [0, bs], [bs, 0], cn, cn, cn);
          }
        }
      }
    }
  }

  // Oriented chamfered beam from point pA to pB
  addOrientedBox(pA, pB, width, thickness, bevel = 0.02, uvScale = 0.35, upHint = null) {
    const dir = v3Sub(pB, pA);
    const len = v3Len(dir);
    if (len < 1e-5) return;
    const y = [dir[0] / len, dir[1] / len, dir[2] / len];
    const ref = upHint || (Math.abs(y[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
    const x = v3Norm(v3Cross(ref, y));
    const z = v3Norm(v3Cross(x, y));
    const mid = v3Scale(v3Add(pA, pB), 0.5);
    this.addBeveledBox(mid[0], mid[1], mid[2], width, len, thickness, bevel, uvScale, { x, y, z });
  }

  // Extruded regular N-gon prism (vertical along Y, from y0 to y1) with optional top/bottom bevel
  addPrism(cx, cz, y0, y1, r0, r1, segs = 8, phase = Math.PI / 8, uvScale = 0.4, capBottom = true, capTop = true, smooth = false) {
    const ring0 = [];
    const ring1 = [];
    for (let i = 0; i <= segs; i++) {
      const a = phase + (i / segs) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      ring0.push([cx + ca * r0, y0, cz + sa * r0, ca, sa]);
      ring1.push([cx + ca * r1, y1, cz + sa * r1, ca, sa]);
    }
    const h = y1 - y0;
    const dr = r0 - r1;
    const sl = Math.hypot(h, dr) || 1;
    const nyConst = dr / sl;
    const nrConst = h / sl;
    const peri = Math.PI * (r0 + r1);

    for (let i = 0; i < segs; i++) {
      const a0 = ring0[i], a1 = ring0[i + 1];
      const b0 = ring1[i], b1 = ring1[i + 1];
      const u0 = (i / segs) * peri * uvScale;
      const u1 = ((i + 1) / segs) * peri * uvScale;
      const vh = sl * uvScale;
      // Outward CCW when seen from outside: a0 -> b0 -> b1 -> a1 (since angle increases +X->+Z = clockwise from +Y)
      if (smooth) {
        const n0 = v3Norm([a0[3] * nrConst, nyConst, a0[4] * nrConst]);
        const n1 = v3Norm([a1[3] * nrConst, nyConst, a1[4] * nrConst]);
        this.addQuad(
          [a0[0], a0[1], a0[2]], [b0[0], b0[1], b0[2]], [b1[0], b1[1], b1[2]], [a1[0], a1[1], a1[2]],
          u0, 0, u1, vh, n0, n0, n1, n1
        );
      } else {
        this.addQuad(
          [a0[0], a0[1], a0[2]], [b0[0], b0[1], b0[2]], [b1[0], b1[1], b1[2]], [a1[0], a1[1], a1[2]],
          u0, 0, u1, vh
        );
      }
    }
    if (capTop && r1 > 1e-4) {
      const c = [cx, y1, cz];
      const n = [0, 1, 0];
      for (let i = 0; i < segs; i++) {
        const b0 = ring1[i], b1 = ring1[i + 1];
        this.addTri(c, [b1[0], b1[1], b1[2]], [b0[0], b0[1], b0[2]],
          [0.5, 0.5], [0.5 + b1[3] * 0.5, 0.5 + b1[4] * 0.5], [0.5 + b0[3] * 0.5, 0.5 + b0[4] * 0.5],
          n, n, n);
      }
    }
    if (capBottom && r0 > 1e-4) {
      const c = [cx, y0, cz];
      const n = [0, -1, 0];
      for (let i = 0; i < segs; i++) {
        const a0 = ring0[i], a1 = ring0[i + 1];
        this.addTri(c, [a0[0], a0[1], a0[2]], [a1[0], a1[1], a1[2]],
          [0.5, 0.5], [0.5 + a0[3] * 0.5, 0.5 + a0[4] * 0.5], [0.5 + a1[3] * 0.5, 0.5 + a1[4] * 0.5],
          n, n, n);
      }
    }
  }

  // Hollow cylindrical ring (annulus extruded vertically y0..y1)
  addHollowRing(cx, cz, y0, y1, rIn, rOut, segs = 32, phase = 0, uvScale = 0.5, smooth = true) {
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs, t1 = (i + 1) / segs;
      const a0 = phase + t0 * TAU, a1 = phase + t1 * TAU;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      const o00 = [cx + c0 * rOut, y0, cz + s0 * rOut];
      const o10 = [cx + c1 * rOut, y0, cz + s1 * rOut];
      const o01 = [cx + c0 * rOut, y1, cz + s0 * rOut];
      const o11 = [cx + c1 * rOut, y1, cz + s1 * rOut];
      const i00 = [cx + c0 * rIn, y0, cz + s0 * rIn];
      const i10 = [cx + c1 * rIn, y0, cz + s1 * rIn];
      const i01 = [cx + c0 * rIn, y1, cz + s0 * rIn];
      const i11 = [cx + c1 * rIn, y1, cz + s1 * rIn];
      const u0 = t0 * TAU * rOut * uvScale;
      const u1 = t1 * TAU * rOut * uvScale;
      const vh = (y1 - y0) * uvScale;
      // Outer wall
      if (smooth) {
        this.addQuad(o00, o01, o11, o10, u0, 0, u1, vh, [c0, 0, s0], [c0, 0, s0], [c1, 0, s1], [c1, 0, s1]);
        this.addQuad(i10, i11, i01, i00, u0, 0, u1, vh, [-c1, 0, -s1], [-c1, 0, -s1], [-c0, 0, -s0], [-c0, 0, -s0]);
      } else {
        this.addQuad(o00, o01, o11, o10, u0, 0, u1, vh);
        this.addQuad(i10, i11, i01, i00, u0, 0, u1, vh);
      }
      // Top cap (+Y)
      const nT = [0, 1, 0];
      this.addQuad(o01, i01, i11, o11, u0, 0, u1, (rOut - rIn) * uvScale, nT, nT, nT, nT);
      // Bottom cap (-Y)
      const nB = [0, -1, 0];
      this.addQuad(i00, o00, o10, i10, u0, 0, u1, (rOut - rIn) * uvScale, nB, nB, nB, nB);
    }
  }

  // Oriented cylinder from pA to pB
  addOrientedCylinder(pA, pB, r0, r1, segs = 12, uvScale = 0.8, smooth = true, capA = true, capB = true) {
    const dir = v3Sub(pB, pA);
    const len = v3Len(dir);
    if (len < 1e-5) return;
    const basis = makeBasisFromDir(dir);
    const dr = r0 - r1;
    const sl = Math.hypot(len, dr) || 1;
    const ny = dr / sl;
    const nr = len / sl;
    const peri = Math.PI * (r0 + r1);

    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * TAU;
      const a1 = ((i + 1) / segs) * TAU;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      const q00 = xformBasis(basis, pA, c0 * r0, 0, s0 * r0);
      const q10 = xformBasis(basis, pA, c1 * r0, 0, s1 * r0);
      const q01 = xformBasis(basis, pA, c0 * r1, len, s0 * r1);
      const q11 = xformBasis(basis, pA, c1 * r1, len, s1 * r1);
      const u0 = (i / segs) * peri * uvScale;
      const u1 = ((i + 1) / segs) * peri * uvScale;
      if (smooth) {
        const n0 = v3Norm(rotVec([c0 * nr, ny, s0 * nr], basis));
        const n1 = v3Norm(rotVec([c1 * nr, ny, s1 * nr], basis));
        this.addQuad(q00, q01, q11, q10, u0, 0, u1, len * uvScale, n0, n0, n1, n1);
      } else {
        this.addQuad(q00, q01, q11, q10, u0, 0, u1, len * uvScale);
      }
      if (capB && r1 > 1e-4) {
        const nT = basis.y;
        this.addTri(pB, q11, q01, [0.5, 0.5], [0.5 + c1 * 0.5, 0.5 + s1 * 0.5], [0.5 + c0 * 0.5, 0.5 + s0 * 0.5], nT, nT, nT);
      }
      if (capA && r0 > 1e-4) {
        const nB = v3Scale(basis.y, -1);
        this.addTri(pA, q00, q10, [0.5, 0.5], [0.5 + c0 * 0.5, 0.5 + s0 * 0.5], [0.5 + c1 * 0.5, 0.5 + s1 * 0.5], nB, nB, nB);
      }
    }
  }

  // Lathe around Y axis: profile = [[r, y], ...]
  addLathe(profile, segs = 32, uvScale = 0.6, smoothRing = true) {
    let accV = 0;
    for (let j = 0; j < profile.length - 1; j++) {
      const [r0, y0] = profile[j];
      const [r1, y1] = profile[j + 1];
      const dr = r1 - r0, dy = y1 - y0;
      const segLen = Math.hypot(dr, dy);
      if (segLen < 1e-6) continue;
      const nr = dy / segLen;
      const ny = -dr / segLen;
      const v0 = accV * uvScale;
      accV += segLen;
      const v1 = accV * uvScale;
      const avgR = Math.max(0.05, (r0 + r1) * 0.5);

      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * TAU;
        const a1 = ((i + 1) / segs) * TAU;
        const c0 = Math.cos(a0), s0 = Math.sin(a0);
        const c1 = Math.cos(a1), s1 = Math.sin(a1);
        const p00 = [c0 * r0, y0, s0 * r0];
        const p10 = [c1 * r0, y0, s1 * r0];
        const p01 = [c0 * r1, y1, s0 * r1];
        const p11 = [c1 * r1, y1, s1 * r1];
        const u0 = (i / segs) * TAU * avgR * uvScale;
        const u1 = ((i + 1) / segs) * TAU * avgR * uvScale;
        if (r0 < 1e-5) {
          const n0 = v3Norm([c0 * nr, ny, s0 * nr]);
          const n1 = v3Norm([c1 * nr, ny, s1 * nr]);
          this.addTri(p00, p01, p11, [0.5 * (u0 + u1), v0], [u0, v1], [u1, v1], n0, n0, n1);
        } else if (r1 < 1e-5) {
          const n0 = v3Norm([c0 * nr, ny, s0 * nr]);
          const n1 = v3Norm([c1 * nr, ny, s1 * nr]);
          this.addTri(p00, p01, p10, [u0, v0], [0.5 * (u0 + u1), v1], [u1, v0], n0, n0, n1);
        } else if (smoothRing) {
          const n0 = v3Norm([c0 * nr, ny, s0 * nr]);
          const n1 = v3Norm([c1 * nr, ny, s1 * nr]);
          this.addQuad(p00, p01, p11, p10, u0, v0, u1, v1, n0, n0, n1, n1);
        } else {
          this.addQuad(p00, p01, p11, p10, u0, v0, u1, v1);
        }
      }
    }
  }

  // Swept torus with polygonal cross-section (in XZ plane centered at origin)
  addMachinedTorus(radius, crossProfile, segs = 48, uvScale = 0.9, smoothU = false) {
    // crossProfile: closed list [[dr, dy], ...] CCW in (radial, y) plane
    const m = crossProfile.length;
    for (let j = 0; j < m; j++) {
      const [dr0, dy0] = crossProfile[j];
      const [dr1, dy1] = crossProfile[(j + 1) % m];
      const tx = dr1 - dr0, ty = dy1 - dy0;
      const tl = Math.hypot(tx, ty) || 1;
      // Outward normal for CCW profile in (r, y) plane: (ty, -tx)
      const nr = ty / tl, ny = -tx / tl;
      const r0 = radius + dr0, r1 = radius + dr1;
      const v0 = (j / m) * 2.0 * uvScale;
      const v1 = ((j + 1) / m) * 2.0 * uvScale;

      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * TAU;
        const a1 = ((i + 1) / segs) * TAU;
        const c0 = Math.cos(a0), s0 = Math.sin(a0);
        const c1 = Math.cos(a1), s1 = Math.sin(a1);
        const p00 = [c0 * r0, dy0, s0 * r0];
        const p10 = [c1 * r0, dy0, s1 * r0];
        const p01 = [c0 * r1, dy1, s0 * r1];
        const p11 = [c1 * r1, dy1, s1 * r1];
        const u0 = (i / segs) * TAU * radius * uvScale;
        const u1 = ((i + 1) / segs) * TAU * radius * uvScale;
        if (smoothU) {
          const n0 = v3Norm([c0 * nr, ny, s0 * nr]);
          const n1 = v3Norm([c1 * nr, ny, s1 * nr]);
          this.addQuad(p00, p01, p11, p10, u0, v0, u1, v1, n0, n0, n1, n1);
        } else {
          this.addQuad(p00, p01, p11, p10, u0, v0, u1, v1);
        }
      }
    }
  }

  finalize() {
    const vCount = this.pos.length / 3;
    const positions = new Float32Array(this.pos);
    const normals = new Float32Array(this.nor);
    const uvs = new Float32Array(this.uv);
    const indices = vCount > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx);

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i], y = positions[i + 1], z = positions[i + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    if (!Number.isFinite(minX)) {
      minX = minY = minZ = maxX = maxY = maxZ = 0;
    }
    const cx = 0.5 * (minX + maxX), cy = 0.5 * (minY + maxY), cz = 0.5 * (minZ + maxZ);
    const radius = Math.hypot(maxX - cx, maxY - cy, maxZ - cz);
    return {
      positions,
      normals,
      uvs,
      indices,
      bounds: { min: [minX, minY, minZ], max: [maxX, maxY, maxZ], center: [cx, cy, cz], radius },
    };
  }
}

export function mergeGeos(geos) {
  let totalVerts = 0;
  let totalIdx = 0;
  for (const g of geos) {
    if (!g) continue;
    totalVerts += g.positions.length / 3;
    totalIdx += g.indices.length;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = totalVerts > 65535 ? new Uint32Array(totalIdx) : new Uint16Array(totalIdx);
  let vo = 0, io = 0;
  for (const g of geos) {
    if (!g) continue;
    positions.set(g.positions, vo * 3);
    normals.set(g.normals, vo * 3);
    uvs.set(g.uvs, vo * 2);
    for (let i = 0; i < g.indices.length; i++) {
      indices[io + i] = g.indices[i] + vo;
    }
    vo += g.positions.length / 3;
    io += g.indices.length;
  }
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], y = positions[i + 1], z = positions[i + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const cx = 0.5 * (minX + maxX), cy = 0.5 * (minY + maxY), cz = 0.5 * (minZ + maxZ);
  return {
    positions, normals, uvs, indices,
    bounds: {
      min: [minX, minY, minZ],
      max: [maxX, maxY, maxZ],
      center: [cx, cy, cz],
      radius: Math.hypot(maxX - cx, maxY - cy, maxZ - cz),
    },
  };
}

// ============================================================================
// PEDESTAL (Heavy octagonal hydraulic central pedestal + radial ducts + bollards)
// ============================================================================
export function buildPedestalMesh() {
  const steel = new GeoBuilder();
  const titanium = new GeoBuilder();
  const gold = new GeoBuilder();
  const glow = new GeoBuilder();

  // Tier 1: massive octagonal anchor apron grounded flush at y = 0.0
  steel.addPrism(0, 0, 0.0, 0.24, 6.25, 6.0, 8, Math.PI / 8, 0.28, true, true, false);
  // Tier 2: machined sloped collar
  steel.addPrism(0, 0, 0.24, 0.56, 5.15, 4.75, 16, Math.PI / 16, 0.35, false, true, false);
  // Tier 3: central raised containment ring around emitter well (hollow!)
  titanium.addHollowRing(0, 0, 0.54, 0.95, 1.95, 2.72, 24, 0, 0.55, false);
  // Chamfered top lip collar on emitter well
  titanium.addHollowRing(0, 0, 0.90, 0.98, 1.88, 2.52, 24, 0, 0.65, true);
  // Inner recessed dark steel floor inside well
  steel.addPrism(0, 0, 0.24, 0.52, 1.98, 1.98, 24, 0, 0.5, false, true, true);
  // Gold Kapton thermal baffle panels lining inner emitter well
  gold.addHollowRing(0, 0, 0.52, 0.90, 1.80, 1.95, 24, 0, 0.85, false);
  // Segmented machined magnetic levitation stator emitter coils (replaces flat bullseye rings)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const ca = Math.cos(a), sa = Math.sin(a);
    const basis = { x: [-sa, 0, ca], y: [0, 1, 0], z: [ca, 0, sa] };
    // Outer stator coil segment
    glow.addBeveledBox(ca * 1.54, 0.59, sa * 1.54, 0.56, 0.11, 0.18, 0.015, 1.0, basis);
    // Recessed inter-coil dark steel fin separator
    steel.addBeveledBox(Math.cos(a + Math.PI / 12) * 1.54, 0.62, Math.sin(a + Math.PI / 12) * 1.54, 0.10, 0.18, 0.30, 0.015, 0.8, {
      x: [-Math.sin(a + Math.PI / 12), 0, Math.cos(a + Math.PI / 12)],
      y: [0, 1, 0],
      z: [Math.cos(a + Math.PI / 12), 0, Math.sin(a + Math.PI / 12)],
    });
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + Math.PI / 8;
    const ca = Math.cos(a), sa = Math.sin(a);
    const basis = { x: [-sa, 0, ca], y: [0, 1, 0], z: [ca, 0, sa] };
    // Inner plasma focus emitter bar
    glow.addBeveledBox(ca * 0.72, 0.57, sa * 0.72, 0.36, 0.08, 0.14, 0.01, 1.0, basis);
  }
  // Tiny central recessed plasma aperture node
  glow.addPrism(0, 0, 0.53, 0.59, 0.22, 0.16, 12, 0, 1.0, false, true, true);

  // 8 radial heavy buttress ribs gripping the emitter collar
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const ca = Math.cos(a), sa = Math.sin(a);
    const basis = { x: [-sa, 0, ca], y: [0, 1, 0], z: [ca, 0, sa] };
    steel.addBeveledBox(ca * 3.15, 0.62, sa * 3.15, 0.46, 0.58, 1.35, 0.04, 0.5, basis);
    titanium.addBeveledBox(ca * 2.55, 0.92, sa * 2.55, 0.56, 0.16, 0.62, 0.025, 0.7, basis);
  }

  // 4 heavy arm mounting sponsons at r = 4.8m (45°, 135°, 225°, 315°) flush on y = 0.0
  for (let i = 0; i < 4; i++) {
    const a = Math.PI * 0.25 + i * Math.PI * 0.5;
    const ca = Math.cos(a), sa = Math.sin(a);
    const px = ca * 4.8, pz = sa * 4.8;
    const basis = { x: [-sa, 0, ca], y: [0, 1, 0], z: [ca, 0, sa] };
    // Grounded heavy octagonal sponson pad
    steel.addPrism(px, pz, 0.0, 0.34, 1.52, 1.36, 8, a + Math.PI / 8, 0.42, true, true, false);
    // Titanium slewing mounting flange ring
    titanium.addPrism(px, pz, 0.34, 0.44, 1.18, 1.10, 16, 0, 0.58, false, true, true);
    // Structural bridge arm connecting sponson to central pedestal
    steel.addBeveledBox(ca * 3.55, 0.22, sa * 3.55, 1.15, 0.44, 2.3, 0.04, 0.38, basis);
    // Gold Kapton power junction box on inner side
    gold.addBeveledBox(ca * 3.85, 0.48, sa * 3.85, 0.62, 0.18, 0.48, 0.02, 0.9, basis);
  }

  // 8 radial floor cable ducts grounded flush at y = 0..0.14m
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const ca = Math.cos(a), sa = Math.sin(a);
    const basis = { x: [-sa, 0, ca], y: [0, 1, 0], z: [ca, 0, sa] };
    const isDiagonal = (i % 2) === 1;
    const rStart = isDiagonal ? 6.1 : 5.7;
    const rEnd = isDiagonal ? 11.4 : 13.0;
    const len = rEnd - rStart;
    const rm = 0.5 * (rStart + rEnd);
    steel.addBeveledBox(ca * rm, 0.07, sa * rm, 0.68, 0.14, len, 0.025, 0.4, basis);
    titanium.addBeveledBox(ca * rm, 0.145, sa * rm, 0.36, 0.04, len * 0.92, 0.01, 0.55, basis);
  }

  // 8 machined safety bollards around perimeter r = 7.0m (skipping direct camera low path slightly)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + Math.PI / 16;
    const bx = Math.cos(a) * 7.15;
    const bz = Math.sin(a) * 7.15;
    // Foot plate
    steel.addPrism(bx, bz, 0.0, 0.06, 0.28, 0.25, 6, 0, 0.8, true, true, false);
    // Bollard column
    titanium.addPrism(bx, bz, 0.06, 0.78, 0.13, 0.105, 8, 0, 0.9, false, true, false);
    // Glowing amber collar near top
    glow.addHollowRing(bx, bz, 0.66, 0.73, 0.09, 0.125, 12, 0, 1.0, true);
    // Cap
    steel.addPrism(bx, bz, 0.78, 0.86, 0.11, 0.07, 8, 0, 1.0, false, true, false);
  }

  // Grounded hydraulic damper struts angled around the emitter collar
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + Math.PI / 8;
    const ca = Math.cos(a), sa = Math.sin(a);
    const pA = [ca * 3.9, 0.42, sa * 3.9];
    const pB = [ca * 2.55, 0.92, sa * 2.55];
    titanium.addOrientedCylinder(pA, pB, 0.09, 0.075, 10, 0.8, true);
    gold.addOrientedCylinder(
      [ca * 3.4, 0.60, sa * 3.4],
      [ca * 3.05, 0.73, sa * 3.05],
      0.115, 0.115, 10, 1.0, true
    );
  }

  const parts = {
    pedestal: steel.finalize(),
    pedestalTrim: titanium.finalize(),
    pedestalGold: gold.finalize(),
    pedestalGlow: glow.finalize(),
  };
  const merged = mergeGeos([parts.pedestal, parts.pedestalTrim, parts.pedestalGold, parts.pedestalGlow]);
  return { ...merged, parts };
}

// ============================================================================
// HANGAR ARCHITECTURE (Cathedral Orbital Foundry: ~28m W x 36m D x 16m H)
// ============================================================================
export function buildHangarGeometry() {
  const floor = new GeoBuilder();
  const shell = new GeoBuilder();
  const titanium = new GeoBuilder();
  const lights = new GeoBuilder();

  // 1. Reflective wet basalt/concrete hangar deck EXACTLY at y = 0.0 (38m x 46m)
  // Top face strictly at y = 0.0 with rich UV tiling (~4.5m per tile)
  const fw = 19.0, fzMin = -24.5, fzMax = 21.5;
  floor.addQuad(
    [-fw, 0, fzMax], [fw, 0, fzMax], [fw, 0, fzMin], [-fw, 0, fzMin],
    0, 0, (fw * 2) / 4.5, (fzMax - fzMin) / 4.5,
    [0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0]
  );
  // Subtle perimeter deck apron / slab thickness down to -0.6m
  floor.addBox(0, -0.31, -1.5, fw * 2, 0.6, fzMax - fzMin, 0.22);

  // 2. Six towering ribbed structural steel arches with diagonal skylight gaps
  const archZs = [-17.2, -11.2, -5.2, 0.8, 6.8, 12.8];
  const halfW = 13.6;

  for (let ai = 0; ai < archZs.length; ai++) {
    const z = archZs[ai];
    for (const side of [-1, 1]) {
      // Grounded heavy pier plinth flush on y = 0.0
      shell.addBeveledBox(side * (halfW + 0.35), 0.72, z, 2.3, 1.44, 2.2, 0.08, 0.26);
      titanium.addBeveledBox(side * (halfW - 0.15), 1.46, z, 1.75, 0.22, 1.85, 0.04, 0.42);
      // Amber base safety light strip facing center
      lights.addBox(side * (halfW - 0.84), 0.42, z, 0.08, 0.22, 1.32, 1.0);

      // Multi-segment Gothic-industrial cantilevered arch profile
      const pts = [
        [side * 13.7, 1.4, z],
        [side * 13.3, 6.4, z],
        [side * 11.4, 10.6, z],
        [side * 7.8, 13.8, z],
        [side * 3.55, 15.6, z],
      ];
      const outerPts = [
        [side * 14.9, 1.4, z],
        [side * 14.7, 6.7, z],
        [side * 12.9, 11.3, z],
        [side * 8.8, 14.9, z],
        [side * 3.85, 16.8, z],
      ];
      for (let s = 0; s < pts.length - 1; s++) {
        const upHint = [0, 0, 1];
        // Inner heavy steel flange
        shell.addOrientedBox(pts[s], pts[s + 1], 0.88, 1.18, 0.05, 0.28, upHint);
        // Outer structural web flange
        shell.addOrientedBox(outerPts[s], outerPts[s + 1], 0.62, 0.92, 0.04, 0.26, upHint);
        // Titanium riveted trim cap along inner face
        const inA = [pts[s][0] - side * 0.42, pts[s][1], z];
        const inB = [pts[s + 1][0] - side * 0.42, pts[s + 1][1], z];
        titanium.addOrientedBox(inA, inB, 0.16, 0.72, 0.02, 0.45, upHint);
        // Cross truss diagonal struts tying inner & outer flanges
        const midOuter = v3Scale(v3Add(outerPts[s], outerPts[s + 1]), 0.5);
        titanium.addOrientedBox(pts[s], midOuter, 0.22, 0.22, 0.02, 0.5, upHint);
        titanium.addOrientedBox(midOuter, pts[s + 1], 0.22, 0.22, 0.02, 0.5, upHint);
      }

      // Recessed linear floodlight strip along upper arch soffit
      if (ai > 0 && ai < archZs.length - 1) {
        const lA = [side * 10.6, 10.8, z];
        const lB = [side * 7.6, 13.3, z];
        lights.addOrientedBox(lA, lB, 0.18, 0.36, 0.01, 1.0, [0, 0, 1]);
      }

      // Wall-column titanium gusset bracket at catwalk height (y = 4.2m)
      titanium.addOrientedBox([side * 13.5, 2.75, z], [side * 11.2, 4.05, z], 0.34, 0.46, 0.03, 0.42, [0, 0, 1]);
      shell.addBeveledBox(side * 12.4, 4.04, z, 2.4, 0.32, 0.85, 0.03, 0.35);

      // Crane rail cantilever bracket at y = 10.3m
      shell.addOrientedBox([side * 12.2, 9.2, z], [side * 9.6, 10.35, z], 0.48, 0.62, 0.04, 0.35, [0, 0, 1]);
      titanium.addBeveledBox(side * 9.6, 10.45, z, 0.95, 0.28, 0.98, 0.03, 0.48);
    }

    // Overhead skylight ridge cross-beam (leaving crisp diagonal gap between bays!)
    shell.addBeveledBox(0, 16.05, z, 7.6, 0.68, 0.95, 0.05, 0.28);
    titanium.addBeveledBox(0, 15.65, z, 6.8, 0.18, 0.56, 0.02, 0.45);
  }

  // 3. Longitudinal side walls (sealed ribbed industrial bulkheads — ZERO sky void leaks!)
  for (const side of [-1, 1]) {
    // Full-height armored outer enclosure wall grounded flush on y = 0.0 -> y = 12.8m
    shell.addBeveledBox(side * 14.95, 6.4, -2.2, 0.9, 12.8, 38.8, 0.04, 0.16);
    // Lower heavy dado bumper + titanium trim strip
    shell.addBeveledBox(side * 14.35, 1.15, -2.2, 0.48, 2.3, 37.8, 0.04, 0.22);
    titanium.addBeveledBox(side * 14.08, 2.35, -2.2, 0.26, 0.36, 36.8, 0.02, 0.34);
    // Recessed vertical bulkhead louver ribs between every arch bay
    for (let ai = 0; ai < archZs.length - 1; ai++) {
      const zm = 0.5 * (archZs[ai] + archZs[ai + 1]);
      shell.addBeveledBox(side * 14.35, 7.6, zm, 0.42, 6.4, 4.4, 0.03, 0.22);
      for (let k = -1; k <= 1; k++) {
        titanium.addBeveledBox(side * 14.06, 7.6, zm + k * 1.35, 0.22, 6.1, 0.18, 0.02, 0.45);
      }
      // Subtle horizontal recessed bay accent light strip
      if (ai >= 1 && ai <= 3) {
        lights.addBox(side * 14.02, 5.85, zm, 0.07, 0.10, 2.8, 1.0);
      }
      // Wall bay overhead longitudinal purlin beam
      shell.addBeveledBox(side * 11.4, 11.2, zm, 0.55, 0.45, 5.2, 0.03, 0.3);
      // Angled roof cladding deck panels between arches leaving dramatic diagonal skylight slits!
      shell.addBeveledBox(side * 12.0, 13.0, zm, 3.2, 0.32, 4.9, 0.03, 0.22, {
        x: [0.76, -side * 0.65, 0],
        y: [side * 0.65, 0.76, 0],
        z: [0, 0, 1],
      });
      // Diagonal roof ceiling baffle louver casting dramatic volumetric god-ray shafts!
      shell.addBeveledBox(side * 6.8, 14.9, zm + 0.45, 3.8, 0.34, 2.3, 0.04, 0.24, {
        x: [0.88, -side * 0.47, 0],
        y: [side * 0.47, 0.88, 0],
        z: [0, 0, 1],
      });
    }
    // Lower skirt soffit edge running full length along skylight opening
    titanium.addBeveledBox(side * 3.65, 15.85, -2.2, 0.55, 0.72, 34.5, 0.04, 0.3);
  }
  // Enclose front blast-door end wall behind camera (z = 16.6m) so reflections & orbits never see horizon void
  shell.addBeveledBox(0, 8.2, 16.8, 30.8, 16.4, 1.2, 0.06, 0.16);
  titanium.addBeveledBox(0, 6.4, 16.1, 14.0, 0.45, 0.45, 0.03, 0.35);
  titanium.addBeveledBox(-7.2, 4.4, 16.1, 0.55, 8.8, 0.5, 0.03, 0.35);
  titanium.addBeveledBox(7.2, 4.4, 16.1, 0.55, 8.8, 0.5, 0.03, 0.35);

  // 4. Overhead longitudinal gantry crane rails + movable dual-girder crane bridge
  for (const side of [-1, 1]) {
    shell.addBeveledBox(side * 9.6, 10.75, -2.2, 0.62, 0.72, 34.5, 0.04, 0.26);
    titanium.addBeveledBox(side * 9.6, 11.16, -2.2, 0.78, 0.14, 34.5, 0.02, 0.45);
    // Recessed linear crane-rail floodlights
    for (let ai = 0; ai < archZs.length - 1; ai++) {
      const zm = 0.5 * (archZs[ai] + archZs[ai + 1]);
      lights.addBox(side * 9.22, 10.52, zm, 0.09, 0.16, 2.6, 1.0);
    }
  }
  // Dual-girder transverse Gantry Crane Bridge at z = -3.8m, y = 11.55m
  for (const dz of [-0.85, 0.85]) {
    shell.addBeveledBox(0, 11.58, -3.8 + dz, 19.6, 0.76, 0.52, 0.04, 0.28);
    titanium.addBeveledBox(0, 11.18, -3.8 + dz, 19.2, 0.14, 0.62, 0.02, 0.45);
  }
  // End trucks sitting flush on rails
  for (const side of [-1, 1]) {
    titanium.addBeveledBox(side * 9.6, 11.42, -3.8, 1.15, 0.56, 2.45, 0.04, 0.45);
  }
  // Central hoist trolley + twin vertical lighting pods hanging cleanly from bridge
  shell.addBeveledBox(0, 11.95, -3.8, 2.8, 0.62, 2.2, 0.04, 0.4);
  titanium.addBeveledBox(0, 11.2, -3.8, 1.9, 0.4, 1.6, 0.03, 0.5);
  // Trolley downward floodlight panel illuminating fusion core from above
  lights.addBox(0, 10.97, -3.8, 1.45, 0.08, 1.1, 1.0);

  // Secondary ceiling linear floodlight bars along skylight spine
  for (let i = 0; i < 4; i++) {
    const lz = -14.2 + i * 6.0;
    for (const side of [-1, 1]) {
      shell.addBeveledBox(side * 3.55, 15.2, lz, 0.48, 0.34, 3.6, 0.03, 0.35);
      lights.addBox(side * 3.38, 15.05, lz, 0.14, 0.12, 3.1, 1.0);
    }
  }

  // 5. Left/Right Perimeter Catwalks at y = 4.2m with stanchions & double safety railings
  for (const side of [-1, 1]) {
    const xOut = side * 13.7, xIn = side * 11.15;
    const xm = 0.5 * (xOut + xIn);
    const cw = Math.abs(xOut - xIn);
    // Deck plate + inner kickplate
    shell.addBeveledBox(xm, 4.18, -2.2, cw, 0.16, 33.8, 0.02, 0.35);
    titanium.addBeveledBox(xIn + side * 0.06, 4.34, -2.2, 0.09, 0.18, 33.8, 0.01, 0.55);
    // Stanchions every 2.0m
    for (let z = -18.5; z <= 14.0; z += 2.15) {
      titanium.addOrientedCylinder([xIn + side * 0.06, 4.24, z], [xIn + side * 0.06, 5.32, z], 0.036, 0.036, 6, 1.0, false);
    }
    // Top and mid continuous safety rails
    titanium.addOrientedCylinder([xIn + side * 0.06, 5.30, -18.5], [xIn + side * 0.06, 5.30, 14.0], 0.034, 0.034, 8, 0.5, true);
    titanium.addOrientedCylinder([xIn + side * 0.06, 4.82, -18.5], [xIn + side * 0.06, 4.82, 14.0], 0.024, 0.024, 6, 0.5, true);

    // Two heavy vertical support columns descending flush to y = 0 at z = 9.5 & z = -14.2
    for (const sz of [-14.2, 9.8]) {
      shell.addBeveledBox(xIn + side * 0.3, 2.05, sz, 0.38, 4.1, 0.38, 0.03, 0.4);
      titanium.addBeveledBox(xIn + side * 0.3, 0.1, sz, 0.68, 0.2, 0.68, 0.02, 0.6);
    }
  }

  // 6. Cantilevered Banner Rigging Booms at z = -4.5m, y = 7.45m (grounds XPBD cloth banners physically!)
  for (const side of [-1, 1]) {
    const xWall = side * 13.5;
    const xTip = side * 6.2;
    const yBoom = 7.48;
    const zBoom = -4.5;
    // Main horizontal boom
    titanium.addOrientedBox([xWall, yBoom, zBoom], [xTip, yBoom, zBoom], 0.22, 0.24, 0.025, 0.45, [0, 1, 0]);
    // Upper diagonal suspension tie cable back to arch wall
    titanium.addOrientedCylinder([xWall, 9.65, zBoom], [side * 7.2, yBoom + 0.08, zBoom], 0.045, 0.045, 8, 0.8, true);
    // Clamp collars bracketing banner width (centered at ±7.2m, width 1.65m)
    for (const dx of [-0.88, 0.88]) {
      shell.addBeveledBox(side * 7.2 + dx, yBoom, zBoom, 0.14, 0.34, 0.34, 0.02, 0.8);
    }
    // Tiny amber status beacon on boom tip
    lights.addBox(xTip, yBoom, zBoom, 0.14, 0.14, 0.22, 1.0);
  }

  // 7. Rear Monumental Circular/Hexagonal Bay Viewport Bulkhead at z = -20.5m
  const zBack = -20.5;
  const apY = 8.2;
  const apR = 6.8;
  // Grounded sill apron slab flush on y = 0.0 across entire width
  shell.addBeveledBox(0, 0.72, zBack, 30.0, 1.44, 1.8, 0.08, 0.2);
  titanium.addBeveledBox(0, 1.46, zBack + 0.1, 29.0, 0.22, 1.4, 0.03, 0.35);

  // Corner bulkhead wings framing the huge viewport aperture (left & right + top header)
  for (const side of [-1, 1]) {
    shell.addBeveledBox(side * 11.4, 8.2, zBack, 7.6, 16.4, 1.55, 0.08, 0.18);
  }
  shell.addBeveledBox(0, 16.05, zBack, 28.0, 2.2, 1.6, 0.08, 0.18);

  // Huge chamfered 12-sided viewport pressure ring centered at (0, apY, zBack), grounded cleanly at y >= 0.05
  const clampY = (y) => Math.max(0.05, y);
  const vpSegs = 12;
  for (let i = 0; i < vpSegs; i++) {
    const a0 = (i / vpSegs) * TAU;
    const a1 = ((i + 1) / vpSegs) * TAU;
    const am = 0.5 * (a0 + a1);
    const p0 = [Math.cos(a0) * apR, clampY(apY + Math.sin(a0) * apR), zBack + 0.25];
    const p1 = [Math.cos(a1) * apR, clampY(apY + Math.sin(a1) * apR), zBack + 0.25];
    const q0 = [Math.cos(a0) * (apR + 1.35), clampY(apY + Math.sin(a0) * (apR + 1.35)), zBack + 0.0];
    const q1 = [Math.cos(a1) * (apR + 1.35), clampY(apY + Math.sin(a1) * (apR + 1.35)), zBack + 0.0];
    // Inner structural bevel ring
    shell.addOrientedBox(p0, p1, 0.85, 1.5, 0.06, 0.3, [0, 0, 1]);
    // Outer chamfered titanium flange ring
    titanium.addOrientedBox(q0, q1, 0.42, 0.95, 0.04, 0.42, [0, 0, 1]);
    // Radial stiffening gusset ribs every segment
    titanium.addOrientedBox(
      [Math.cos(am) * (apR + 0.15), clampY(apY + Math.sin(am) * (apR + 0.15)), zBack + 0.55],
      [Math.cos(am) * (apR + 2.2), clampY(apY + Math.sin(am) * (apR + 2.2)), zBack + 0.15],
      0.34, 0.52, 0.03, 0.45, [0, 0, 1]
    );
    // Subtle docking beacon strips around inner perimeter
    if (i % 2 === 0 && Math.sin(am) > -0.75) {
      const m0 = [Math.cos(a0 + 0.08) * (apR - 0.12), clampY(apY + Math.sin(a0 + 0.08) * (apR - 0.12)), zBack + 0.78];
      const m1 = [Math.cos(a1 - 0.08) * (apR - 0.12), clampY(apY + Math.sin(a1 - 0.08) * (apR - 0.12)), zBack + 0.78];
      lights.addOrientedBox(m0, m1, 0.12, 0.12, 0.0, 1.0, [0, 0, 1]);
    }
  }

  // Merge pedestal geometry into returned convenience object so single-call or multi-part callers work
  const ped = buildPedestalMesh();
  const floorGeo = floor.finalize();
  const shellGeo = shell.finalize();
  const titaniumGeo = titanium.finalize();
  const lightsGeo = lights.finalize();
  const merged = mergeGeos([
    floorGeo, shellGeo, titaniumGeo, lightsGeo,
    ped.parts.pedestal, ped.parts.pedestalTrim, ped.parts.pedestalGold, ped.parts.pedestalGlow,
  ]);
  return {
    ...merged,
    floor: floorGeo,
    shell: shellGeo,
    titanium: titaniumGeo,
    lights: lightsGeo,
    pedestal: ped.parts.pedestal,
    pedestalTrim: ped.parts.pedestalTrim,
    pedestalGold: ped.parts.pedestalGold,
    pedestalGlow: ped.parts.pedestalGlow,
  };
}

// ============================================================================
// CORE INNER (Glowing faceted magnetic fusion plasma sphere)
// ============================================================================
export function buildCoreInnerGeo(radius = 0.72, segs = 28, rings = 18) {
  const gb = new GeoBuilder();
  for (let r = 0; r < rings; r++) {
    const t0 = r / rings, t1 = (r + 1) / rings;
    const ph0 = t0 * Math.PI, ph1 = t1 * Math.PI;
    for (let s = 0; s < segs; s++) {
      const u0 = s / segs, u1 = (s + 1) / segs;
      const th0 = u0 * TAU, th1 = u1 * TAU;
      const pt = (ph, th) => {
        const sp = Math.sin(ph), cp = Math.cos(ph);
        // Subtle organic magnetic harmonic modulation
        const mod = 1.0 + 0.045 * Math.sin(th * 6.0) * Math.sin(ph * 3.0);
        const rr = radius * mod;
        const n = [sp * Math.cos(th), cp, sp * Math.sin(th)];
        return { p: [n[0] * rr, n[1] * rr, n[2] * rr], n };
      };
      const a = pt(ph0, th0), b = pt(ph0, th1), c = pt(ph1, th1), d = pt(ph1, th0);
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

// ============================================================================
// CORE SHELL (Open slotted magnetic containment cage with cooling vanes & nozzles)
// ============================================================================
export function buildCoreShellGeo(radius = 1.06) {
  const gb = new GeoBuilder();
  const bandProf = [
    [-0.08, -0.14], [0.06, -0.14], [0.11, -0.07],
    [0.11, 0.07], [0.06, 0.14], [-0.08, 0.14],
    [-0.12, 0.07], [-0.12, -0.07],
  ];
  // Twin slotted equatorial containment bands
  for (const dy of [-0.26, 0.26]) {
    const tmp = new GeoBuilder();
    tmp.addMachinedTorus(radius, bandProf, 36, 1.0, false);
    const tg = tmp.finalize();
    for (let i = 0; i < tg.positions.length; i += 3) {
      tg.positions[i + 1] += dy;
    }
    const merged = mergeGeos([gb.finalize(), tg]);
    gb.pos = Array.from(merged.positions);
    gb.nor = Array.from(merged.normals);
    gb.uv = Array.from(merged.uvs);
    gb.idx = Array.from(merged.indices);
  }
  // 8 heavy curved meridian ribs framing open plasma windows
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const ca = Math.cos(a), sa = Math.sin(a);
    const latSteps = 8;
    for (let k = 0; k < latSteps; k++) {
      const p0 = -Math.PI * 0.36 + (k / latSteps) * Math.PI * 0.72;
      const p1 = -Math.PI * 0.36 + ((k + 1) / latSteps) * Math.PI * 0.72;
      const a0 = [ca * Math.cos(p0) * (radius + 0.04), Math.sin(p0) * (radius + 0.04), sa * Math.cos(p0) * (radius + 0.04)];
      const a1 = [ca * Math.cos(p1) * (radius + 0.04), Math.sin(p1) * (radius + 0.04), sa * Math.cos(p1) * (radius + 0.04)];
      gb.addOrientedBox(a0, a1, 0.12, 0.16, 0.02, 1.2, [ca, 0, sa]);
    }
  }
  // Top & bottom polar magnetic nozzle cones
  for (const s of [-1, 1]) {
    const yBase = s * radius * 0.88;
    const yTip = s * (radius + 0.32);
    gb.addPrism(0, 0, Math.min(yBase, yTip), Math.max(yBase, yTip), s > 0 ? 0.56 : 0.32, s > 0 ? 0.32 : 0.56, 12, 0, 1.0, true, true, false);
    // 4 polar collar vane fins
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      const ca = Math.cos(a), sa = Math.sin(a);
      const b = { x: [-sa, 0, ca], y: [0, 1, 0], z: [ca, 0, sa] };
      gb.addBeveledBox(ca * 0.52, s * (radius + 0.06), sa * 0.52, 0.06, 0.24, 0.34, 0.015, 1.2, b);
    }
  }
  return gb.finalize();
}

// ============================================================================
// GIMBAL RING (CNC-machined aerospace gyroscope ring with mounting lugs & bevels)
// ============================================================================
export function buildGimbalRingGeo(radius = 1.65, tube = 0.095, lugs = 4) {
  const gb = new GeoBuilder();
  const w = tube * 0.78;
  const h = tube * 1.18;
  const b = tube * 0.28;
  // Chamfered flanged aerospace I-ring cross section (CCW in r,y)
  const profile = [
    [-w, -h + b], [-w + b, -h], [w - b, -h], [w, -h + b],
    [w, -h * 0.36], [w + tube * 0.24, -h * 0.22], [w + tube * 0.24, h * 0.22], [w, h * 0.36],
    [w, h - b], [w - b, h], [-w + b, h], [-w, h - b],
    [-w, h * 0.36], [-w - tube * 0.14, h * 0.18], [-w - tube * 0.14, -h * 0.18], [-w, -h * 0.36],
  ];
  gb.addMachinedTorus(radius, profile, 56, 1.0, false);

  // Radial mounting lugs + trunnion bosses + sensor brackets
  for (let i = 0; i < lugs; i++) {
    const a = (i / lugs) * TAU;
    const ca = Math.cos(a), sa = Math.sin(a);
    const basis = { x: [-sa, 0, ca], y: [0, 1, 0], z: [ca, 0, sa] };
    // Heavy clevis lug housing
    gb.addBeveledBox(ca * radius, 0, sa * radius, tube * 2.1, h * 2.45, tube * 2.85, tube * 0.22, 1.2, basis);
    // Outward trunnion pivot pin boss
    const pIn = [ca * (radius + w * 0.6), 0, sa * (radius + w * 0.6)];
    const pOut = [ca * (radius + tube * 2.2), 0, sa * (radius + tube * 2.2)];
    gb.addOrientedCylinder(pIn, pOut, tube * 0.68, tube * 0.56, 12, 1.2, true);
    // Inward precision magnetic shoe pad
    const mIn = [ca * (radius - w * 0.6), 0, sa * (radius - w * 0.6)];
    const mOut = [ca * (radius - tube * 1.65), 0, sa * (radius - tube * 1.65)];
    gb.addOrientedCylinder(mOut, mIn, tube * 0.52, tube * 0.62, 10, 1.2, true);
  }

  // Secondary micro telemetry bosses between main lugs
  for (let i = 0; i < lugs * 2; i++) {
    const a = (i / (lugs * 2)) * TAU + Math.PI / (lugs * 2);
    const ca = Math.cos(a), sa = Math.sin(a);
    const basis = { x: [-sa, 0, ca], y: [0, 1, 0], z: [ca, 0, sa] };
    gb.addBeveledBox(ca * (radius + w * 0.9), 0, sa * (radius + w * 0.9), tube * 1.25, h * 1.3, tube * 0.9, tube * 0.12, 1.4, basis);
  }

  return gb.finalize();
}

// ============================================================================
// 6-DOF TITAN ARM: BASE TURRET (mounts flush at y = 0 on pedestal sponson y = 0.44m)
// ============================================================================
export function buildArmBaseGeo() {
  const gb = new GeoBuilder();
  // Heavy bolted flange base
  gb.addPrism(0, 0, 0.0, 0.16, 0.98, 0.90, 12, 0, 0.75, true, true, false);
  // Slewing bearing ring
  gb.addLathe([
    [0.86, 0.16], [0.88, 0.24], [0.76, 0.28], [0.76, 0.42],
    [0.84, 0.46], [0.82, 0.56], [0.68, 0.62], [0.0, 0.62],
  ], 20, 0.8, true);
  // 8 flange bolt bosses around perimeter
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    gb.addPrism(Math.cos(a) * 0.86, Math.sin(a) * 0.86, 0.16, 0.24, 0.075, 0.068, 6, a, 1.5, false, true, false);
  }
  // Twin vertical armored shoulder clevis ears rising to pivot axis at y = 1.02m
  for (const sx of [-0.42, 0.42]) {
    gb.addBeveledBox(sx, 0.86, 0.0, 0.26, 0.78, 0.82, 0.045, 0.75);
    // Tapered forward servo pod housing
    gb.addBeveledBox(sx * 1.12, 0.96, -0.18, 0.16, 0.42, 0.56, 0.03, 0.85);
  }
  // Heavy transverse shoulder pivot drum along X axis at y = 1.02m
  gb.addOrientedCylinder([-0.64, 1.02, 0], [0.64, 1.02, 0], 0.24, 0.24, 16, 0.9, true);
  gb.addOrientedCylinder([-0.70, 1.02, 0], [0.70, 1.02, 0], 0.14, 0.14, 12, 1.1, true);
  // Rear counterweight armor block
  gb.addBeveledBox(0, 0.76, -0.56, 0.76, 0.48, 0.42, 0.05, 0.7);
  return gb.finalize();
}

// ============================================================================
// 6-DOF TITAN ARM: SEGMENT BOOM (along local +Y from 0 to length)
// Beveled armor housing + twin hydraulic piston rods + actuator drum + fork clevis
// ============================================================================
export function buildArmSegmentGeo(length = 2.65, width = 0.46, thickness = 0.52) {
  const gb = new GeoBuilder();
  const hw = width * 0.5;
  const ht = thickness * 0.5;

  // Proximal cylindrical actuator drum (pivot axis along X at y = 0)
  gb.addOrientedCylinder([-hw * 1.48, 0, 0], [hw * 1.48, 0, 0], ht * 0.74, ht * 0.74, 18, 0.9, true);
  gb.addOrientedCylinder([-hw * 1.66, 0, 0], [hw * 1.66, 0, 0], ht * 0.44, ht * 0.44, 14, 1.1, true);

  // Main tapered multi-section beveled armor plate housing along Y
  const s1Len = length * 0.36;
  const s2Len = length * 0.34;
  const s3Len = length * 0.24;
  gb.addBeveledBox(0, s1Len * 0.5 + 0.04, 0, width * 1.06, s1Len, thickness * 1.08, 0.055, 0.65);
  gb.addBeveledBox(0, s1Len + s2Len * 0.5 + 0.02, 0, width * 0.88, s2Len + 0.06, thickness * 0.90, 0.05, 0.68);
  gb.addBeveledBox(0, s1Len + s2Len + s3Len * 0.5, 0, width * 0.76, s3Len + 0.08, thickness * 0.78, 0.045, 0.72);

  // Dorsal & ventral raised stiffening armor spine ribs
  gb.addBeveledBox(0, length * 0.48, ht * 0.52, width * 0.46, length * 0.66, 0.14, 0.025, 0.8);
  gb.addBeveledBox(0, length * 0.44, -ht * 0.52, width * 0.42, length * 0.58, 0.12, 0.025, 0.8);

  // Structural collar bulkheads wrapping the boom
  for (const frac of [0.22, 0.52, 0.78]) {
    const yy = length * frac;
    const sc = 1.08 - frac * 0.22;
    gb.addBeveledBox(0, yy, 0, width * sc * 1.08, 0.13, thickness * sc * 1.12, 0.02, 0.9);
  }

  // Twin flanking hydraulic piston cylinders + thinner chrome actuator rods!
  for (const sx of [-1, 1]) {
    const px = sx * (hw * 0.92 + 0.10);
    // Mounting ear brackets
    gb.addBeveledBox(px, 0.20, ht * 0.48, 0.12, 0.16, 0.18, 0.02, 1.0);
    gb.addBeveledBox(px, length * 0.84, ht * 0.36, 0.11, 0.14, 0.16, 0.02, 1.0);
    // Outer hydraulic cylinder barrel (lower 52%)
    gb.addOrientedCylinder(
      [px, 0.22, ht * 0.50],
      [px, length * 0.52, ht * 0.44],
      0.068, 0.068, 10, 1.2, true
    );
    // Seal gland collar
    gb.addOrientedCylinder(
      [px, length * 0.50, ht * 0.44],
      [px, length * 0.55, ht * 0.43],
      0.086, 0.082, 10, 1.4, true
    );
    // Inner chrome piston rod (upper 34%)
    gb.addOrientedCylinder(
      [px, length * 0.53, ht * 0.43],
      [px, length * 0.84, ht * 0.36],
      0.036, 0.036, 10, 1.4, true
    );
  }

  // Distal fork clevis ears at y = length
  for (const sx of [-hw * 0.62, hw * 0.62]) {
    gb.addBeveledBox(sx, length - 0.02, 0, width * 0.28, 0.34, thickness * 0.64, 0.03, 0.9);
  }
  gb.addOrientedCylinder([-hw * 0.92, length, 0], [hw * 0.92, length, 0], ht * 0.38, ht * 0.38, 14, 1.1, true);

  return gb.finalize();
}

// ============================================================================
// 6-DOF TITAN ARM: 3-FINGER PRECISION MANIPULATOR + GLOWING OPTICAL SENSOR EYE
// ============================================================================
export function buildGripperGeo() {
  const body = new GeoBuilder();
  const eye = new GeoBuilder();

  // Wrist mounting collar flange at y = 0
  body.addLathe([
    [0.0, 0.0], [0.28, 0.0], [0.30, 0.08], [0.24, 0.14],
    [0.29, 0.22], [0.34, 0.30], [0.30, 0.38], [0.16, 0.42], [0.0, 0.42],
  ], 18, 1.1, true);

  // Recessed armored optic shroud ring
  body.addHollowRing(0, 0, 0.34, 0.48, 0.11, 0.18, 16, 0, 1.5, true);
  // Glowing optical sensor eye lens facing +Y toward fusion core!
  eye.addPrism(0, 0, 0.38, 0.46, 0.105, 0.095, 16, 0, 1.0, false, true, true);

  // 3 articulated beveled claw fingers (120° apart) converging inward toward target
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU;
    const ca = Math.cos(a), sa = Math.sin(a);
    const p0 = [ca * 0.27, 0.30, sa * 0.27];
    const p1 = [ca * 0.39, 0.62, sa * 0.39];
    const p2 = [ca * 0.31, 0.94, sa * 0.31];
    const p3 = [ca * 0.19, 1.08, sa * 0.19];
    // Knuckle servo drum
    body.addOrientedCylinder(
      [ca * 0.27 - sa * 0.09, 0.30, sa * 0.27 + ca * 0.09],
      [ca * 0.27 + sa * 0.09, 0.30, sa * 0.27 - ca * 0.09],
      0.065, 0.065, 10, 1.5, true
    );
    // Proximal phalanx
    body.addOrientedBox(p0, p1, 0.12, 0.085, 0.018, 1.2, [ca, 0, sa]);
    // Distal tapered claw phalanx
    body.addOrientedBox(p1, p2, 0.095, 0.072, 0.015, 1.3, [ca, 0, sa]);
    // Precision magnetic gripper tip
    body.addOrientedBox(p2, p3, 0.072, 0.055, 0.012, 1.5, [ca, 0, sa]);
  }

  const bodyGeo = body.finalize();
  const eyeGeo = eye.finalize();
  return { body: bodyGeo, eye: eyeGeo, ...bodyGeo };
}

// ============================================================================
// SWARM MICRO-DRONE / EMBER HULL (8,192 instances via XL WASM32 SIMD128)
// Crisp beveled delta-arrow silhouette catching bright directional & core glints
// ============================================================================
export function buildDroneProGeo() {
  const gb = new GeoBuilder();
  const s = 0.19; // sleek ~4.8cm long, ~3.4cm wide precision micro-drone / ember dart
  const nose = [0, 0.0, 0.16 * s];
  const tail = [0, 0.0, -0.095 * s];
  const tailTop = [0, 0.032 * s, -0.08 * s];
  const tailBot = [0, -0.024 * s, -0.08 * s];
  const ridge = [0, 0.040 * s, 0.015 * s];
  const belly = [0, -0.022 * s, 0.015 * s];
  const wingL = [-0.088 * s, -0.005 * s, -0.06 * s];
  const wingR = [0.088 * s, -0.005 * s, -0.06 * s];
  const tipL = [-0.062 * s, 0.018 * s, -0.09 * s];
  const tipR = [0.062 * s, 0.018 * s, -0.09 * s];

  // Top faceted hull plates (outward CCW)
  gb.addTri(nose, wingR, ridge, [0.5, 1], [1, 0.2], [0.5, 0.5]);
  gb.addTri(nose, ridge, wingL, [0.5, 1], [0.5, 0.5], [0, 0.2]);
  gb.addTri(ridge, wingR, tipR, [0.5, 0.5], [1, 0.2], [0.85, 0]);
  gb.addTri(ridge, tipR, tailTop, [0.5, 0.5], [0.85, 0], [0.5, 0]);
  gb.addTri(ridge, tailTop, tipL, [0.5, 0.5], [0.5, 0], [0.15, 0]);
  gb.addTri(ridge, tipL, wingL, [0.5, 0.5], [0.15, 0], [0, 0.2]);

  // Bottom faceted hull plates
  gb.addTri(nose, belly, wingR, [0.5, 1], [0.5, 0.5], [1, 0.2]);
  gb.addTri(nose, wingL, belly, [0.5, 1], [0, 0.2], [0.5, 0.5]);
  gb.addTri(belly, tipR, wingR, [0.5, 0.5], [0.85, 0], [1, 0.2]);
  gb.addTri(belly, tailBot, tipR, [0.5, 0.5], [0.5, 0], [0.85, 0]);
  gb.addTri(belly, tipL, tailBot, [0.5, 0.5], [0.15, 0], [0.5, 0]);
  gb.addTri(belly, wingL, tipL, [0.5, 0.5], [0, 0.2], [0.15, 0]);

  // Rear thruster nozzle bevel cap
  gb.addTri(tailTop, tipR, tail, [0.5, 1], [1, 0.5], [0.5, 0]);
  gb.addTri(tailTop, tail, tipL, [0.5, 1], [0.5, 0], [0, 0.5]);
  gb.addTri(tailBot, tail, tipR, [0.5, 0], [0.5, 0.5], [1, 0.5]);
  gb.addTri(tailBot, tipL, tail, [0.5, 0], [0, 0.5], [0.5, 0.5]);

  return gb.finalize();
}
