// AETHER DRIFT · SE(3) Orbital Interceptor — Pure Node-Safe Hard-Surface 3D Geometry
// Zero DOM, zero WebGL, zero external deps.
// Every builder returns { positions, normals, uvs, indices } with finite positions/UVs,
// unit-length normals, and in-range triangle indices.

function createBuilder() {
  const pos = [];
  const norm = [];
  const uv = [];
  const idx = [];

  function pushTri(ax, ay, az, bx, by, bz, cx, cy, cz, u0, v0, u1, v1, u2, v2, matId = 0) {
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-8) return;
    nx /= len; ny /= len; nz /= len;

    // Encode material band cleanly in v + floor(matId)*0 or keep uv in [0,1] and mat in separate?
    // Keep UVs clean & finite in [0, 1]; matId is packed gently via u offset >= 0 only when needed.
    const base = pos.length / 3;
    pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    // Pack material ID (0..4) into integer part of U coordinate: fract(u) = tile U, floor(u) = matId!
    const mu = Math.max(0, matId);
    const cu0 = mu + Math.min(0.998, Math.max(0.002, u0));
    const cu1 = mu + Math.min(0.998, Math.max(0.002, u1));
    const cu2 = mu + Math.min(0.998, Math.max(0.002, u2));
    uv.push(cu0, v0, cu1, v1, cu2, v2);
    idx.push(base, base + 1, base + 2);
  }

  function pushQuad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, u0, v0, u1, v1, matId = 0) {
    pushTri(ax, ay, az, bx, by, bz, cx, cy, cz, u0, v0, u1, v0, u1, v1, matId);
    pushTri(ax, ay, az, cx, cy, cz, dx, dy, dz, u0, v0, u1, v1, u0, v1, matId);
  }

  function pushBox(cx, cy, cz, sx, sy, sz, matId = 0, rx = 0, ry = 0, rz = 0) {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const cxr = Math.cos(rx), sxr = Math.sin(rx);
    const cyr = Math.cos(ry), syr = Math.sin(ry);
    const czr = Math.cos(rz), szr = Math.sin(rz);

    const xf = (x, y, z) => {
      // Rz * Ry * Rx
      let x1 = x, y1 = y * cxr - z * sxr, z1 = y * sxr + z * cxr;
      let x2 = x1 * cyr + z1 * syr, y2 = y1, z2 = -x1 * syr + z1 * cyr;
      let x3 = x2 * czr - y2 * szr, y3 = x2 * szr + y2 * czr, z3 = z2;
      return [cx + x3, cy + y3, cz + z3];
    };

    const p000 = xf(-hx, -hy, -hz), p100 = xf(hx, -hy, -hz);
    const p110 = xf(hx, hy, -hz), p010 = xf(-hx, hy, -hz);
    const p001 = xf(-hx, -hy, hz), p101 = xf(hx, -hy, hz);
    const p111 = xf(hx, hy, hz), p011 = xf(-hx, hy, hz);

    // +Z, -Z, +X, -X, +Y, -Y
    pushQuad(...p001, ...p101, ...p111, ...p011, 0, 0, 1, 1, matId);
    pushQuad(...p100, ...p000, ...p010, ...p110, 0, 0, 1, 1, matId);
    pushQuad(...p101, ...p100, ...p110, ...p111, 0, 0, 1, 1, matId);
    pushQuad(...p000, ...p001, ...p011, ...p010, 0, 0, 1, 1, matId);
    pushQuad(...p011, ...p111, ...p110, ...p010, 0, 0, 1, 1, matId);
    pushQuad(...p000, ...p100, ...p101, ...p001, 0, 0, 1, 1, matId);
  }

  function pushPrism(pointsA, pointsB, matId = 0, capEnds = true) {
    const n = pointsA.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a0 = pointsA[i], a1 = pointsA[j];
      const b0 = pointsB[i], b1 = pointsB[j];
      pushQuad(a0[0], a0[1], a0[2], a1[0], a1[1], a1[2], b1[0], b1[1], b1[2], b0[0], b0[1], b0[2], i / n, 0, (i + 1) / n, 1, matId);
    }
    if (capEnds && n >= 3) {
      let ca = [0, 0, 0], cb = [0, 0, 0];
      for (let i = 0; i < n; i++) {
        ca[0] += pointsA[i][0]; ca[1] += pointsA[i][1]; ca[2] += pointsA[i][2];
        cb[0] += pointsB[i][0]; cb[1] += pointsB[i][1]; cb[2] += pointsB[i][2];
      }
      ca = ca.map((v) => v / n);
      cb = cb.map((v) => v / n);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        pushTri(ca[0], ca[1], ca[2], pointsA[j][0], pointsA[j][1], pointsA[j][2], pointsA[i][0], pointsA[i][1], pointsA[i][2], 0.5, 0.5, 0.9, 0.2, 0.1, 0.2, matId);
        pushTri(cb[0], cb[1], cb[2], pointsB[i][0], pointsB[i][1], pointsB[i][2], pointsB[j][0], pointsB[j][1], pointsB[j][2], 0.5, 0.5, 0.1, 0.8, 0.9, 0.8, matId);
      }
    }
  }

  function pushCylinder(cx, cy, cz, r0, r1, len, segs, axis = 'z', matId = 0, capEnds = true) {
    const half = len * 0.5;
    const pA = [];
    const pB = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      if (axis === 'z') {
        pA.push([cx + ca * r0, cy + sa * r0, cz - half]);
        pB.push([cx + ca * r1, cy + sa * r1, cz + half]);
      } else if (axis === 'y') {
        pA.push([cx + ca * r0, cy - half, cz + sa * r0]);
        pB.push([cx + ca * r1, cy + half, cz + sa * r1]);
      } else {
        pA.push([cx - half, cy + ca * r0, cz + sa * r0]);
        pB.push([cx + half, cy + ca * r1, cz + sa * r1]);
      }
    }
    pushPrism(pA, pB, matId, capEnds);
  }

  function pushSmoothSphere(cx, cy, cz, rx, ry, rz, segs = 16, rings = 12, matId = 0) {
    const base = pos.length / 3;
    for (let iy = 0; iy <= rings; iy++) {
      const v = iy / rings;
      const phi = v * Math.PI;
      const sp = Math.sin(phi), cp = Math.cos(phi);
      for (let ix = 0; ix <= segs; ix++) {
        const u = ix / segs;
        const th = u * Math.PI * 2;
        const st = Math.sin(th), ct = Math.cos(th);
        const nx = sp * ct, ny = cp, nz = sp * st;
        pos.push(cx + nx * rx, cy + ny * ry, cz + nz * rz);
        // Unit normal for ellipsoid
        let enx = nx / rx, eny = ny / ry, enz = nz / rz;
        const el = Math.hypot(enx, eny, enz) || 1;
        norm.push(enx / el, eny / el, enz / el);
        uv.push(matId + Math.min(0.998, Math.max(0.002, u)), v);
      }
    }
    const stride = segs + 1;
    for (let iy = 0; iy < rings; iy++) {
      for (let ix = 0; ix < segs; ix++) {
        const a = base + iy * stride + ix;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        if (iy > 0) idx.push(a, b, d);
        if (iy < rings - 1) idx.push(a, d, c);
      }
    }
  }

  function pushTorus(cx, cy, cz, majorR, minorR, majSegs = 24, minSegs = 10, matId = 0, axis = 'z') {
    const base = pos.length / 3;
    for (let i = 0; i <= majSegs; i++) {
      const u = i / majSegs;
      const th = u * Math.PI * 2;
      const ct = Math.cos(th), st = Math.sin(th);
      for (let j = 0; j <= minSegs; j++) {
        const v = j / minSegs;
        const ph = v * Math.PI * 2;
        const cp = Math.cos(ph), sp = Math.sin(ph);
        const rr = majorR + minorR * cp;
        let x, y, z, nx, ny, nz;
        if (axis === 'z') {
          x = rr * ct; y = rr * st; z = minorR * sp;
          nx = cp * ct; ny = cp * st; nz = sp;
        } else {
          x = rr * ct; y = minorR * sp; z = rr * st;
          nx = cp * ct; ny = sp; nz = cp * st;
        }
        const nl = Math.hypot(nx, ny, nz) || 1;
        pos.push(cx + x, cy + y, cz + z);
        norm.push(nx / nl, ny / nl, nz / nl);
        uv.push(matId + Math.min(0.998, Math.max(0.002, u)), v);
      }
    }
    const stride = minSegs + 1;
    for (let i = 0; i < majSegs; i++) {
      for (let j = 0; j < minSegs; j++) {
        const a = base + i * stride + j;
        const b = a + stride;
        const c = b + 1;
        const d = a + 1;
        idx.push(a, b, c, a, c, d);
      }
    }
  }

  function finish() {
    const vertCount = pos.length / 3;
    const positions = new Float32Array(pos);
    const normals = new Float32Array(norm);
    const uvs = new Float32Array(uv);
    const indices = vertCount > 65535 ? new Uint32Array(idx) : new Uint16Array(idx);
    return { positions, normals, uvs, indices };
  }

  return { pushTri, pushQuad, pushBox, pushPrism, pushCylinder, pushSmoothSphere, pushTorus, finish };
}

// Material band convention encoded in floor(u):
//   0 = Brushed Aerospace Titanium (primary hull)
//   1 = Dark Carbon Composite / Canopy Glass
//   2 = Gold Kapton MLI Trim / Hazard Accent
//   3 = Cyan Plasma Emitter (gates, player thrusters, bolts)
//   4 = Crimson/Amber Enemy & Boss Core Emitter

/** 1. Sleek chamfered delta-wing 6-DOF orbital interceptor facing -Z. */
export function buildInterceptorMesh() {
  const b = createBuilder();

  // Central fuselage spine (nose at -Z = -2.35, tail at +Z = +1.45)
  b.pushPrism(
    [
      [-0.22, -0.10, -2.25], [0.22, -0.10, -2.25],
      [0.32, 0.08, -2.10], [0.16, 0.22, -2.02],
      [-0.16, 0.22, -2.02], [-0.32, 0.08, -2.10],
    ],
    [
      [-0.58, -0.24, 0.85], [0.58, -0.24, 0.85],
      [0.72, 0.06, 0.85], [0.36, 0.36, 0.85],
      [-0.36, 0.36, 0.85], [-0.72, 0.06, 0.85],
    ],
    0, true
  );

  // Needle nose cone
  b.pushCylinder(0, -0.02, -2.42, 0.04, 0.20, 0.42, 6, 'z', 2, true);

  // Dark glass cockpit canopy (tinted carbon/clearcoat)
  b.pushSmoothSphere(0, 0.28, -0.45, 0.32, 0.24, 0.86, 14, 10, 1);

  // Forward intake nacelles (left & right)
  for (const s of [-1, 1]) {
    b.pushBox(s * 0.68, -0.06, 0.22, 0.42, 0.34, 1.95, 0, 0, s * -0.04, 0);
    b.pushBox(s * 0.68, -0.06, -0.78, 0.32, 0.24, 0.14, 2, 0, 0, 0);

    // Swept main delta wing
    b.pushPrism(
      [
        [s * 0.55, -0.02, -0.65], [s * 2.15, -0.08, 0.92],
        [s * 2.20, -0.08, 1.24], [s * 0.55, -0.02, 1.05],
      ],
      [
        [s * 0.55, 0.08, -0.65], [s * 2.15, 0.0, 0.92],
        [s * 2.20, 0.0, 1.24], [s * 0.55, 0.08, 1.05],
      ],
      0, true
    );

    // Wingtip gold trim & cyan rail laser pod
    b.pushBox(s * 2.14, -0.03, 0.96, 0.12, 0.12, 0.72, 2, 0, 0, 0);
    b.pushCylinder(s * 2.16, -0.02, 0.56, 0.035, 0.055, 0.58, 8, 'z', 3, true);

    // Canted twin vertical stabilizers
    b.pushPrism(
      [
        [s * 0.66, 0.12, 0.25], [s * 0.98, 0.86, 0.98],
        [s * 1.02, 0.86, 1.38], [s * 0.70, 0.12, 1.28],
      ],
      [
        [s * 0.73, 0.12, 0.25], [s * 1.04, 0.86, 0.98],
        [s * 1.08, 0.86, 1.38], [s * 0.77, 0.12, 1.28],
      ],
      1, true
    );

    // Gold leading edge strip on tail fin
    b.pushBox(s * 0.85, 0.48, 0.62, 0.06, 0.58, 0.08, 2, 0.65, 0, s * -0.34);

    // Twin main thruster exhaust bells & glowing plasma core
    b.pushCylinder(s * 0.44, -0.02, 1.18, 0.24, 0.29, 0.68, 14, 'z', 1, true);
    b.pushCylinder(s * 0.44, -0.02, 1.48, 0.17, 0.20, 0.14, 14, 'z', 3, true);
  }

  // Forward twin lance emitter underbelly
  b.pushBox(0, -0.22, -1.25, 0.34, 0.10, 0.92, 1, 0, 0, 0);
  b.pushBox(0, -0.20, -1.72, 0.16, 0.05, 0.12, 3, 0, 0, 0);

  return b.finish();
}

/** 2. Octagonal chamfered orbital energy boost gate (radius ~3.4 m). */
export function buildGateRingMesh(radius = 3.4) {
  const b = createBuilder();
  const sides = 8;
  const strutLen = 2 * radius * Math.sin(Math.PI / sides) * 0.94;
  for (let i = 0; i < sides; i++) {
    const a = ((i + 0.5) / sides) * Math.PI * 2;
    const cx = Math.cos(a) * radius;
    const cy = Math.sin(a) * radius;
    // Outer titanium frame beam
    b.pushBox(cx, cy, 0, 0.48, strutLen, 0.72, 0, 0, 0, a);
    // Gold bevel collar at every corner node
    const ca = (i / sides) * Math.PI * 2;
    b.pushBox(Math.cos(ca) * radius, Math.sin(ca) * radius, 0, 0.68, 0.56, 0.88, 2, 0, 0, ca);
  }
  // Glowing inner cyan energy halo
  b.pushTorus(0, 0, 0, radius - 0.36, 0.10, 32, 8, 3, 'z');
  return b.finish();
}

/** 3. Faceted hostile Aegis Sentinel drone (faces +Z toward player). */
export function buildDroneMesh() {
  const b = createBuilder();
  // Diamond armored body
  b.pushPrism(
    [
      [0, -0.58, -0.35], [0.72, 0, -0.25],
      [0, 0.58, -0.35], [-0.72, 0, -0.25],
    ],
    [
      [0, -0.26, 0.82], [0.34, 0, 0.76],
      [0, 0.26, 0.82], [-0.34, 0, 0.76],
    ],
    1, true
  );
  // Swept blade wings
  for (const s of [-1, 1]) {
    b.pushBox(s * 1.05, 0.0, -0.18, 0.98, 0.12, 0.62, 0, 0.12, s * 0.34, s * -0.18);
    b.pushBox(s * 1.48, -0.05, -0.28, 0.16, 0.42, 0.46, 2, 0, 0, s * 0.22);
  }
  // Threatening crimson/amber front sensor eye
  b.pushSmoothSphere(0, 0.02, 0.68, 0.26, 0.22, 0.28, 12, 8, 4);
  // Rear stabilizer ring
  b.pushTorus(0, 0, -0.45, 0.42, 0.06, 16, 6, 4, 'z');
  return b.finish();
}

/** 4. AEGIS-ZERO orbital dreadnought reactor core. */
export function buildBossCoreMesh() {
  const b = createBuilder();
  // Inner incandescent plasma heart
  b.pushSmoothSphere(0, 0, 0, 1.85, 1.85, 1.85, 24, 16, 4);
  // Armored equatorial & polar containment rings
  b.pushTorus(0, 0, 0, 2.75, 0.32, 32, 10, 0, 'z');
  b.pushTorus(0, 0, 0, 2.95, 0.22, 32, 10, 2, 'y');
  // 4 cardinal armor claws framing the core
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    const cx = Math.cos(a) * 2.45;
    const cy = Math.sin(a) * 2.45;
    b.pushBox(cx, cy, 0, 0.65, 1.85, 1.35, 1, 0, 0, a + Math.PI * 0.5);
    b.pushBox(Math.cos(a) * 3.15, Math.sin(a) * 3.15, 0.2, 0.36, 0.95, 1.65, 2, 0, 0, a + Math.PI * 0.5);
  }
  return b.finish();
}

/** 5. Destructible orbiting shield pylon for AEGIS-ZERO. */
export function buildBossPylonMesh() {
  const b = createBuilder();
  b.pushBox(0, 0, 0, 0.95, 2.35, 0.95, 1, 0, 0, 0);
  b.pushBox(0, 0.98, 0, 1.24, 0.32, 1.24, 2, 0, 0, 0);
  b.pushBox(0, -0.98, 0, 1.24, 0.32, 1.24, 2, 0, 0, 0);
  // Exposed glowing emitter band (breaks cleanly on destruction!)
  b.pushCylinder(0, 0, 0, 0.66, 0.66, 1.05, 10, 'y', 4, true);
  b.pushTorus(0, 0, 0, 0.88, 0.09, 18, 6, 3, 'y');
  return b.finish();
}

/** 6. Megastructure orbital trench arch framing the forward corridor. */
export function buildTrenchArchMesh() {
  const b = createBuilder();
  const w = 13.8;
  const h = 8.4;
  // Left & right angled monolith ribs
  b.pushBox(-w, -0.6, 0, 2.1, h * 2.0, 2.4, 1, 0, 0, -0.14);
  b.pushBox(w, -0.6, 0, 2.1, h * 2.0, 2.4, 1, 0, 0, 0.14);
  // Inner titanium chamfer rails
  b.pushBox(-w + 1.25, -0.4, 0, 0.55, h * 1.9, 1.45, 0, 0, 0, -0.14);
  b.pushBox(w - 1.25, -0.4, 0, 0.55, h * 1.9, 1.45, 0, 0, 0, 0.14);
  // Lower deck cross-girder floor
  b.pushBox(0, -h * 0.92, 0, w * 2.15, 1.45, 2.55, 1, 0, 0, 0);
  b.pushBox(0, -h * 0.80, 0, w * 1.65, 0.25, 0.45, 2, 0, 0, 0);
  // Upper gantry rib leaving sky view of orbital Earth wide open
  b.pushBox(0, h * 0.96, 0, w * 1.9, 0.85, 1.35, 0, 0, 0, 0);
  // Subtle emissive guide strips
  b.pushBox(-w + 1.62, -1.2, 0.85, 0.14, 3.6, 0.14, 3, 0, 0, -0.14);
  b.pushBox(w - 1.62, -1.2, 0.85, 0.14, 3.6, 0.14, 3, 0, 0, 0.14);
  b.pushBox(0, -h * 0.81, 1.15, 3.2, 0.14, 0.16, 3, 0, 0, 0);
  return b.finish();
}

/** 7. Elongated plasma lance bolt (player & enemy). */
export function buildBoltMesh() {
  const b = createBuilder();
  b.pushCylinder(0, 0, 0, 0.085, 0.085, 2.15, 8, 'z', 3, true);
  b.pushSmoothSphere(0, 0, -1.05, 0.11, 0.11, 0.22, 8, 6, 3);
  return b.finish();
}

/** 8. Sharp angular shard used by XL SIMD128 background sentinels & explosion debris. */
export function buildShardMesh() {
  const b = createBuilder();
  b.pushPrism(
    [
      [0, 0.18, -0.58], [0.22, -0.08, 0.02], [-0.22, -0.08, 0.02],
    ],
    [
      [0, 0.02, 0.62], [0.10, -0.05, 0.45], [-0.10, -0.05, 0.45],
    ],
    0, true
  );
  // Accent glow spine
  b.pushBox(0, 0.08, -0.05, 0.06, 0.06, 0.72, 2, 0, 0, 0);
  return b.finish();
}
