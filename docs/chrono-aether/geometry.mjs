// CHRONO AETHER — Procedural Stylized 3D Geometry Builders (Zero External Assets).
// Every builder returns { positions: Float32Array, normals: Float32Array, uvs: Float32Array, indices: Uint16Array|Uint32Array }
// with strictly finite coordinates and unit-length normals.

class MeshBuilder {
  constructor() {
    this.pos = [];
    this.norm = [];
    this.uv = [];
    this.idx = [];
  }

  pushVert(x, y, z, nx, ny, nz, u, v) {
    const l = Math.hypot(nx, ny, nz);
    const inv = l > 1e-8 ? 1 / l : 1;
    this.pos.push(x, y, z);
    this.norm.push(l > 1e-8 ? nx * inv : 0, l > 1e-8 ? ny * inv : 1, l > 1e-8 ? nz * inv : 0);
    this.uv.push(u, v);
    return this.pos.length / 3 - 1;
  }

  addTri(a, b, c) {
    this.idx.push(a, b, c);
  }

  addQuad(a, b, c, d) {
    this.idx.push(a, b, c, a, c, d);
  }

  addBox(cx, cy, cz, sx, sy, sz, rotX = 0, rotY = 0, rotZ = 0) {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const tx = (x, y, z) => rotateXYZ(x, y, z, rotX, rotY, rotZ);
    const faces = [
      { n: [0, 0, 1], c: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
      { n: [0, 0, -1], c: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]] },
      { n: [1, 0, 0], c: [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]] },
      { n: [-1, 0, 0], c: [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]] },
      { n: [0, 1, 0], c: [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]] },
      { n: [0, -1, 0], c: [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]] },
    ];
    for (const f of faces) {
      const rn = tx(f.n[0], f.n[1], f.n[2]);
      const base = this.pos.length / 3;
      const uvs = [[0, 0], [1, 0], [1, 1], [0, 1]];
      for (let i = 0; i < 4; i++) {
        const p = tx(f.c[i][0], f.c[i][1], f.c[i][2]);
        this.pushVert(cx + p[0], cy + p[1], cz + p[2], rn[0], rn[1], rn[2], uvs[i][0], uvs[i][1]);
      }
      this.addQuad(base, base + 1, base + 2, base + 3);
    }
  }

  addCylinder(cx, cy, cz, rTop, rBot, h, segs = 16, caps = true, axis = 'y') {
    const half = h * 0.5;
    const base = this.pos.length / 3;
    const slope = (rBot - rTop) / Math.max(1e-5, h);
    const mapP = (x, y, z) => (axis === 'z' ? [cx + x, cy + z, cz + y] : axis === 'x' ? [cx + y, cy + x, cz + z] : [cx + x, cy + y, cz + z]);
    const mapN = (x, y, z) => (axis === 'z' ? [x, z, y] : axis === 'x' ? [y, x, z] : [x, y, z]);

    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const th = u * Math.PI * 2;
      const ct = Math.cos(th), st = Math.sin(th);
      const n = mapN(ct, slope, st);
      const p0 = mapP(ct * rBot, -half, st * rBot);
      const p1 = mapP(ct * rTop, half, st * rTop);
      this.pushVert(p0[0], p0[1], p0[2], n[0], n[1], n[2], u, 0);
      this.pushVert(p1[0], p1[1], p1[2], n[0], n[1], n[2], u, 1);
    }
    for (let i = 0; i < segs; i++) {
      const a = base + i * 2;
      this.addQuad(a, a + 2, a + 3, a + 1);
    }
    if (caps) {
      if (rTop > 1e-4) {
        const tn = mapN(0, 1, 0);
        const tp = mapP(0, half, 0);
        const ci = this.pushVert(tp[0], tp[1], tp[2], tn[0], tn[1], tn[2], 0.5, 0.5);
        for (let i = 0; i < segs; i++) {
          const u0 = (i / segs) * Math.PI * 2;
          const u1 = ((i + 1) / segs) * Math.PI * 2;
          const q0 = mapP(Math.cos(u0) * rTop, half, Math.sin(u0) * rTop);
          const q1 = mapP(Math.cos(u1) * rTop, half, Math.sin(u1) * rTop);
          const i0 = this.pushVert(q0[0], q0[1], q0[2], tn[0], tn[1], tn[2], 0.5 + 0.5 * Math.cos(u0), 0.5 + 0.5 * Math.sin(u0));
          const i1 = this.pushVert(q1[0], q1[1], q1[2], tn[0], tn[1], tn[2], 0.5 + 0.5 * Math.cos(u1), 0.5 + 0.5 * Math.sin(u1));
          this.addTri(ci, i1, i0);
        }
      }
      if (rBot > 1e-4) {
        const bn = mapN(0, -1, 0);
        const bp = mapP(0, -half, 0);
        const ci = this.pushVert(bp[0], bp[1], bp[2], bn[0], bn[1], bn[2], 0.5, 0.5);
        for (let i = 0; i < segs; i++) {
          const u0 = (i / segs) * Math.PI * 2;
          const u1 = ((i + 1) / segs) * Math.PI * 2;
          const q0 = mapP(Math.cos(u0) * rBot, -half, Math.sin(u0) * rBot);
          const q1 = mapP(Math.cos(u1) * rBot, -half, Math.sin(u1) * rBot);
          const i0 = this.pushVert(q0[0], q0[1], q0[2], bn[0], bn[1], bn[2], 0.5 + 0.5 * Math.cos(u0), 0.5 + 0.5 * Math.sin(u0));
          const i1 = this.pushVert(q1[0], q1[1], q1[2], bn[0], bn[1], bn[2], 0.5 + 0.5 * Math.cos(u1), 0.5 + 0.5 * Math.sin(u1));
          this.addTri(ci, i0, i1);
        }
      }
    }
  }

  addSphere(cx, cy, cz, rx, ry = rx, rz = rx, lat = 12, lon = 18) {
    const base = this.pos.length / 3;
    for (let y = 0; y <= lat; y++) {
      const v = y / lat;
      const phi = v * Math.PI;
      const sp = Math.sin(phi), cp = Math.cos(phi);
      for (let x = 0; x <= lon; x++) {
        const u = x / lon;
        const th = u * Math.PI * 2;
        const ct = Math.cos(th), st = Math.sin(th);
        const nx = sp * ct, ny = cp, nz = sp * st;
        this.pushVert(cx + nx * rx, cy + ny * ry, cz + nz * rz, nx / (rx || 1), ny / (ry || 1), nz / (rz || 1), u, v);
      }
    }
    const stride = lon + 1;
    for (let y = 0; y < lat; y++) {
      for (let x = 0; x < lon; x++) {
        const a = base + y * stride + x;
        const b = a + stride;
        this.addQuad(a, b, b + 1, a + 1);
      }
    }
  }

  addTorus(cx, cy, cz, R, r, maj = 28, min = 10, plane = 'xy') {
    const base = this.pos.length / 3;
    for (let i = 0; i <= maj; i++) {
      const u = i / maj;
      const a = u * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      for (let j = 0; j <= min; j++) {
        const v = j / min;
        const b = v * Math.PI * 2;
        const cb = Math.cos(b), sb = Math.sin(b);
        const rad = R + r * cb;
        let x, y, z, nx, ny, nz;
        if (plane === 'xy') {
          x = rad * ca; y = rad * sa; z = r * sb;
          nx = cb * ca; ny = cb * sa; nz = sb;
        } else {
          x = rad * ca; y = r * sb; z = rad * sa;
          nx = cb * ca; ny = sb; nz = cb * sa;
        }
        this.pushVert(cx + x, cy + y, cz + z, nx, ny, nz, u * 4, v);
      }
    }
    const stride = min + 1;
    for (let i = 0; i < maj; i++) {
      for (let j = 0; j < min; j++) {
        const a = base + i * stride + j;
        const b = a + stride;
        this.addQuad(a, b, b + 1, a + 1);
      }
    }
  }

  addOcta(cx, cy, cz, rx, ry, rz) {
    const top = [0, ry, 0], bot = [0, -ry, 0];
    const ring = [[rx, 0, 0], [0, 0, rz], [-rx, 0, 0], [0, 0, -rz]];
    for (let i = 0; i < 4; i++) {
      const a = ring[i], b = ring[(i + 1) % 4];
      this.addFlatTri(
        [cx + top[0], cy + top[1], cz + top[2]],
        [cx + b[0], cy + b[1], cz + b[2]],
        [cx + a[0], cy + a[1], cz + a[2]],
      );
      this.addFlatTri(
        [cx + bot[0], cy + bot[1], cz + bot[2]],
        [cx + a[0], cy + a[1], cz + a[2]],
        [cx + b[0], cy + b[1], cz + b[2]],
      );
    }
  }

  addFlatTri(p0, p1, p2) {
    const e1x = p1[0] - p0[0], e1y = p1[1] - p0[1], e1z = p1[2] - p0[2];
    const e2x = p2[0] - p0[0], e2y = p2[1] - p0[1], e2z = p2[2] - p0[2];
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    const i0 = this.pushVert(p0[0], p0[1], p0[2], nx, ny, nz, 0.5, 1);
    const i1 = this.pushVert(p1[0], p1[1], p1[2], nx, ny, nz, 0, 0);
    const i2 = this.pushVert(p2[0], p2[1], p2[2], nx, ny, nz, 1, 0);
    this.addTri(i0, i1, i2);
  }

  build() {
    const vertCount = this.pos.length / 3;
    return {
      positions: new Float32Array(this.pos),
      normals: new Float32Array(this.norm),
      uvs: new Float32Array(this.uv),
      indices: vertCount > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx),
    };
  }
}

function rotateXYZ(x, y, z, rx, ry, rz) {
  let y1 = y * Math.cos(rx) - z * Math.sin(rx);
  let z1 = y * Math.sin(rx) + z * Math.cos(rx);
  let x2 = x * Math.cos(ry) + z1 * Math.sin(ry);
  let z2 = -x * Math.sin(ry) + z1 * Math.cos(ry);
  let x3 = x2 * Math.cos(rz) - y1 * Math.sin(rz);
  let y3 = x2 * Math.sin(rz) + y1 * Math.cos(rz);
  return [x3, y3, z2];
}

// ---------- Heroic Stylized Character Parts ----------

export function buildHeroHeadMesh() {
  const mb = new MeshBuilder();
  mb.addSphere(0, 0.04, 0, 0.24, 0.26, 0.24, 12, 16);
  // Stylized spiky hair crown (classic Squaresoft heroic silhouette)
  mb.addFlatTri([0, 0.30, -0.02], [-0.14, 0.16, 0.14], [0.14, 0.16, 0.14]);
  mb.addFlatTri([-0.18, 0.34, -0.10], [-0.26, 0.12, 0.05], [-0.04, 0.16, -0.12]);
  mb.addFlatTri([0.18, 0.34, -0.10], [0.04, 0.16, -0.12], [0.26, 0.12, 0.05]);
  mb.addFlatTri([0.0, 0.36, -0.22], [-0.15, 0.14, -0.18], [0.15, 0.14, -0.18]);
  return mb.build();
}

export function buildWizardHatMesh() {
  const mb = new MeshBuilder();
  // Classic Vivi wide brim + bent pointed mage hat
  mb.addCylinder(0, 0.0, 0, 0.46, 0.50, 0.06, 20, true);
  mb.addCylinder(0, 0.22, -0.04, 0.18, 0.30, 0.42, 16, true);
  mb.addCylinder(0.06, 0.52, -0.18, 0.03, 0.18, 0.36, 12, true);
  return mb.build();
}

export function buildHeroTorsoMesh() {
  const mb = new MeshBuilder();
  // Broad stylized shoulders, tapered waist, crisp pauldrons
  mb.addCylinder(0, 0.16, 0, 0.28, 0.18, 0.48, 12, true);
  mb.addBox(0, 0.24, 0.16, 0.36, 0.24, 0.12);
  mb.addSphere(-0.30, 0.34, 0, 0.15, 0.12, 0.15, 8, 12);
  mb.addSphere(0.30, 0.34, 0, 0.15, 0.12, 0.15, 8, 12);
  // Belt buckle sash
  mb.addCylinder(0, -0.08, 0, 0.21, 0.23, 0.12, 12, true);
  return mb.build();
}

export function buildLimbMesh(len = 0.46, r = 0.085) {
  const mb = new MeshBuilder();
  mb.addCylinder(0, -len * 0.5, 0, r, r * 0.82, len, 10, true);
  mb.addSphere(0, 0, 0, r * 1.05, r * 1.05, r * 1.05, 8, 10);
  return mb.build();
}

export function buildCapeMesh() {
  const mb = new MeshBuilder();
  const cols = 4, rows = 4;
  const base = mb.pos.length / 3;
  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    const w = 0.24 + v * 0.28;
    const y = -v * 0.92;
    const z = -0.10 - v * v * 0.34;
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const x = (u - 0.5) * 2 * w;
      const wave = Math.sin(u * Math.PI) * -0.08 * v;
      mb.pushVert(x, y, z + wave, 0, 0.18, -0.98, u, v);
    }
  }
  const st = cols + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = base + r * st + c;
      const b = a + st;
      mb.addQuad(a, a + 1, b + 1, b);
      mb.addQuad(a, b, b + 1, a + 1); // double-sided for crisp cloak silhouette
    }
  }
  return mb.build();
}

export function buildGunbladeMesh() {
  const mb = new MeshBuilder();
  // Revolver grip & barrel + broad FFVII/VIII fusion buster-gunblade
  mb.addBox(0, -0.14, 0, 0.07, 0.28, 0.09);
  mb.addCylinder(0, 0.08, 0.06, 0.055, 0.065, 0.22, 10, true);
  mb.addBox(0, 0.02, 0.02, 0.22, 0.07, 0.12); // guard
  mb.addBox(0, 0.72, 0.02, 0.16, 1.32, 0.045); // heavy buster edge
  mb.addFlatTri([0, 1.62, 0.02], [-0.08, 1.36, 0.02], [0.08, 1.36, 0.02]); // tip
  mb.addSphere(0, 0.22, 0.075, 0.048, 0.048, 0.048, 8, 10); // Materia slot socket
  mb.addSphere(0, 0.36, 0.075, 0.042, 0.042, 0.042, 8, 10); // Linked Materia slot
  return mb.build();
}

export function buildMageStaffMesh() {
  const mb = new MeshBuilder();
  mb.addCylinder(0, 0.56, 0, 0.032, 0.040, 1.48, 10, true);
  mb.addTorus(0, 1.42, 0, 0.16, 0.028, 18, 8, 'xy');
  mb.addOcta(0, 1.42, 0, 0.08, 0.12, 0.08);
  return mb.build();
}

export function buildSummonerRodMesh() {
  const mb = new MeshBuilder();
  mb.addCylinder(0, 0.58, 0, 0.03, 0.038, 1.56, 10, true);
  mb.addBox(-0.14, 1.36, 0, 0.08, 0.32, 0.05, 0, 0, 0.38);
  mb.addBox(0.14, 1.36, 0, 0.08, 0.32, 0.05, 0, 0, -0.38);
  mb.addOcta(0, 1.54, 0, 0.10, 0.16, 0.10);
  return mb.build();
}

export function buildDaggerMesh() {
  const mb = new MeshBuilder();
  mb.addBox(0, -0.06, 0, 0.05, 0.20, 0.07);
  mb.addBox(0, 0.06, 0, 0.18, 0.04, 0.08);
  mb.addBox(0, 0.38, 0, 0.09, 0.56, 0.03);
  mb.addFlatTri([0, 0.80, 0], [-0.045, 0.64, 0], [0.045, 0.64, 0]);
  return mb.build();
}

// ---------- Diorama Architecture & World Meshes ----------

export function buildPlazaTerrainMesh(radius = 20, segs = 40) {
  const mb = new MeshBuilder();
  const base = mb.pos.length / 3;
  for (let i = 0; i <= segs; i++) {
    const rFrac = i / segs;
    const r = rFrac * radius;
    for (let j = 0; j <= segs; j++) {
      const u = j / segs;
      const th = u * Math.PI * 2;
      const x = Math.cos(th) * r;
      const z = Math.sin(th) * r;
      // Carve a graceful shallow Zanarkand reflecting basin around z = 2.0
      const distPool = Math.hypot(x * 0.62, z - 2.0);
      let y = 0;
      if (distPool < 5.0 && r < 12.2) {
        const t = Math.max(0, 1 - distPool / 5.0);
        y -= t * t * 0.55;
      }
      if (r > 14.5) {
        y += Math.pow((r - 14.5) / 5.5, 1.5) * 1.4;
      }
      mb.pushVert(x, y, z, 0, 1, 0, x * 0.18, z * 0.18);
    }
  }
  const st = segs + 1;
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < segs; j++) {
      const a = base + i * st + j;
      const b = a + st;
      mb.addQuad(a, b, b + 1, a + 1);
    }
  }
  return mb.build();
}

export function buildPillarMesh() {
  const mb = new MeshBuilder();
  mb.addBox(0, 0.25, 0, 1.25, 0.5, 1.25);
  mb.addCylinder(0, 2.3, 0, 0.36, 0.44, 3.6, 12, true);
  mb.addBox(0, 4.3, 0, 1.15, 0.4, 1.15);
  mb.addOcta(0, 4.85, 0, 0.28, 0.45, 0.28);
  return mb.build();
}

export function buildArchwayMesh() {
  const mb = new MeshBuilder();
  // Two grand Sanctuary columns + semicircular Chrono-Gate ring
  mb.addBox(-3.2, 2.2, 0, 1.35, 4.4, 1.35);
  mb.addBox(3.2, 2.2, 0, 1.35, 4.4, 1.35);
  mb.addBox(-3.2, 0.3, 0, 1.85, 0.6, 1.85);
  mb.addBox(3.2, 0.3, 0, 1.85, 0.6, 1.85);
  mb.addBox(0, 4.9, 0, 8.2, 0.75, 1.65);
  mb.addTorus(0, 2.9, 0, 2.45, 0.28, 28, 10, 'xy');
  mb.addOcta(0, 6.2, 0, 0.55, 0.95, 0.55);
  return mb.build();
}

export function buildBridgeMesh() {
  const mb = new MeshBuilder();
  // Arched stone bridge with twin side balustrades
  const segs = 12;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs - 0.5;
    const t1 = (i + 1) / segs - 0.5;
    const z = (t0 + t1) * 0.5 * 8.2;
    const archY = Math.cos((t0 + t1) * 0.5 * Math.PI) * 0.58;
    mb.addBox(0, archY, z, 3.0, 0.24, 0.76);
    mb.addBox(-1.42, archY + 0.36, z, 0.16, 0.52, 0.70);
    mb.addBox(1.42, archY + 0.36, z, 0.16, 0.52, 0.70);
  }
  return mb.build();
}

export function buildAirshipMesh() {
  const mb = new MeshBuilder();
  // Epoch-Invincible stylized wooden-brass skyship with twin canvas sails & thruster fins
  mb.addSphere(0, 0, 0, 1.35, 0.92, 3.8, 12, 18);
  mb.addBox(0, 0.55, 0.2, 1.8, 0.55, 3.2); // upper deck
  mb.addBox(0, 1.15, -1.0, 1.3, 0.9, 1.4); // stern cabin
  // Swept wing struts & golden Epoch wings
  mb.addBox(-2.8, 0.2, 0.3, 3.8, 0.14, 1.5, 0, -0.18, 0.12);
  mb.addBox(2.8, 0.2, 0.3, 3.8, 0.14, 1.5, 0, 0.18, -0.12);
  // Central mast & billowing sail
  mb.addCylinder(0, 2.2, 0.4, 0.08, 0.11, 2.8, 10, true);
  mb.addBox(0, 2.7, 0.55, 2.6, 1.6, 0.10, -0.18, 0, 0);
  // Side prop turbines
  mb.addTorus(-2.1, -0.25, -1.5, 0.55, 0.12, 16, 8, 'xy');
  mb.addTorus(2.1, -0.25, -1.5, 0.55, 0.12, 16, 8, 'xy');
  // Floating keel crystal
  mb.addOcta(0, -1.2, 0.0, 0.48, 0.72, 0.48);
  return mb.build();
}

export function buildCrystalObeliskMesh() {
  const mb = new MeshBuilder();
  mb.addBox(0, 0.35, 0, 1.55, 0.7, 1.55);
  mb.addOcta(0, 2.35, 0, 0.62, 1.85, 0.62);
  mb.addOcta(-0.55, 1.45, 0.35, 0.28, 0.85, 0.28);
  mb.addOcta(0.55, 1.65, -0.25, 0.25, 0.92, 0.25);
  mb.addTorus(0, 2.3, 0, 0.98, 0.055, 20, 8, 'xz');
  return mb.build();
}

export function buildMakoPipeMesh() {
  const mb = new MeshBuilder();
  mb.addCylinder(0, 1.9, 0, 0.52, 0.52, 3.8, 14, true);
  mb.addTorus(0, 0.8, 0, 0.60, 0.09, 16, 8, 'xz');
  mb.addTorus(0, 2.2, 0, 0.60, 0.09, 16, 8, 'xz');
  mb.addCylinder(0, 3.8, 1.4, 0.44, 0.44, 2.8, 12, true, 'z');
  return mb.build();
}

export function buildClockGearMesh(rOuter = 2.6, teeth = 16) {
  const mb = new MeshBuilder();
  mb.addTorus(0, 0, 0, rOuter * 0.82, 0.22, 32, 8, 'xy');
  mb.addTorus(0, 0, 0, rOuter * 0.42, 0.14, 20, 8, 'xy');
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI;
    mb.addBox(0, 0, 0, rOuter * 1.62, 0.20, 0.22, 0, 0, a);
  }
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2;
    const tx = Math.cos(a) * rOuter;
    const ty = Math.sin(a) * rOuter;
    mb.addBox(tx, ty, 0, 0.42, 0.30, 0.26, 0, 0, a);
  }
  return mb.build();
}

export function buildLanternMesh() {
  const mb = new MeshBuilder();
  mb.addBox(0, 0.15, 0, 0.55, 0.30, 0.55);
  mb.addCylinder(0, 1.25, 0, 0.09, 0.13, 2.1, 8, true);
  mb.addOcta(0, 2.55, 0, 0.28, 0.38, 0.28);
  mb.addCylinder(0, 2.95, 0, 0.05, 0.38, 0.24, 8, true);
  return mb.build();
}

export function buildTreeMesh() {
  const mb = new MeshBuilder();
  mb.addCylinder(0, 1.4, 0, 0.22, 0.36, 2.8, 10, true);
  mb.addSphere(0, 3.2, 0, 1.55, 1.15, 1.55, 10, 14);
  mb.addSphere(-0.9, 2.9, 0.5, 1.0, 0.82, 1.0, 8, 12);
  mb.addSphere(0.9, 3.0, -0.4, 0.96, 0.80, 0.96, 8, 12);
  mb.addSphere(0.1, 4.1, 0.1, 0.98, 0.85, 0.98, 8, 12);
  return mb.build();
}

export function buildChestMesh() {
  const mb = new MeshBuilder();
  mb.addBox(0, 0.32, 0, 1.05, 0.56, 0.72);
  mb.addCylinder(0, 0.62, 0, 0.36, 0.36, 1.06, 10, true, 'x');
  mb.addBox(0, 0.42, 0.37, 0.22, 0.22, 0.08);
  return mb.build();
}

// ---------- Enemies, Summon Aeon & 2-Phase Boss Meshes ----------

export function buildGolemMesh() {
  const mb = new MeshBuilder();
  mb.addBox(0, 1.4, 0, 1.25, 1.2, 0.85); // chest block
  mb.addSphere(0, 2.25, 0.1, 0.38, 0.38, 0.38, 10, 12); // glowing core head
  mb.addBox(-0.95, 1.3, 0.2, 0.52, 1.25, 0.55, -0.25, 0, 0.15);
  mb.addBox(0.95, 1.3, 0.2, 0.52, 1.25, 0.55, -0.25, 0, -0.15);
  mb.addBox(-0.42, 0.46, 0, 0.42, 0.92, 0.46);
  mb.addBox(0.42, 0.46, 0, 0.42, 0.92, 0.46);
  mb.addTorus(0, 1.45, -0.52, 0.52, 0.10, 16, 8, 'xy');
  return mb.build();
}

export function buildMagitekWalkerMesh() {
  const mb = new MeshBuilder();
  // Iconic FFVI Terra Magitek Armor silhouette
  mb.addSphere(0, 1.85, 0.15, 0.82, 0.68, 0.96, 10, 14); // armored hull
  mb.addBox(0, 1.78, 1.05, 0.48, 0.36, 0.72); // Mako cannon muzzle
  mb.addCylinder(-0.62, 1.15, 0, 0.14, 0.18, 1.25, 10, true);
  mb.addCylinder(0.62, 1.15, 0, 0.14, 0.18, 1.25, 10, true);
  mb.addBox(-0.62, 0.42, 0.28, 0.42, 0.78, 0.46, 0.28, 0, 0);
  mb.addBox(0.62, 0.42, 0.28, 0.42, 0.78, 0.46, 0.28, 0, 0);
  mb.addBox(-0.62, 0.12, 0.42, 0.54, 0.22, 0.78);
  mb.addBox(0.62, 0.12, 0.42, 0.54, 0.22, 0.78);
  mb.addOcta(0, 2.68, -0.25, 0.32, 0.45, 0.32); // dorsal crystal core
  return mb.build();
}

export function buildBahamutMesh() {
  const mb = new MeshBuilder();
  // Celestial Dragon King hovering behind party during Summon Overdrive
  mb.addSphere(0, 2.2, 0, 0.85, 1.2, 1.4, 10, 14);
  mb.addCylinder(0, 3.3, 0.9, 0.32, 0.48, 1.35, 10, true, 'z'); // neck/head
  mb.addFlatTri([-0.4, 4.1, 0.8], [-0.15, 3.4, 1.2], [-0.25, 3.5, 0.5]);
  mb.addFlatTri([0.4, 4.1, 0.8], [0.25, 3.5, 0.5], [0.15, 3.4, 1.2]);
  // Sweeping dragon wings
  mb.addBox(-2.4, 3.0, -0.3, 3.4, 0.16, 1.7, 0.25, -0.25, 0.48);
  mb.addBox(2.4, 3.0, -0.3, 3.4, 0.16, 1.7, 0.25, 0.25, -0.48);
  mb.addTorus(0, 2.4, -0.6, 2.0, 0.10, 24, 8, 'xy');
  return mb.build();
}

export function buildBossCoreMesh() {
  const mb = new MeshBuilder();
  // Lavos-Sin angelic-shell cosmic core
  mb.addSphere(0, 2.0, 0, 1.25, 1.55, 1.15, 14, 18);
  mb.addOcta(0, 2.2, 0.65, 0.65, 1.0, 0.65);
  mb.addBox(0, 0.85, 0, 2.1, 0.85, 1.5);
  mb.addSphere(0, 3.55, 0.18, 0.48, 0.54, 0.48, 10, 14);
  mb.addTorus(0, 2.1, 0.0, 1.65, 0.14, 24, 8, 'xz');
  return mb.build();
}

export function buildBossWingMesh(side = 1) {
  const mb = new MeshBuilder();
  // Sculpted layered Magitek/Seraphic wing fan
  const s = side >= 0 ? 1 : -1;
  mb.addBox(s * 0.9, 0.2, 0, 1.7, 0.32, 0.45, 0, 0, s * 0.25);
  mb.addBox(s * 2.1, 0.75, -0.1, 1.85, 0.26, 0.38, 0, -s * 0.18, s * 0.52);
  // Feather blades
  for (let i = 0; i < 4; i++) {
    const fx = s * (0.7 + i * 0.68);
    const fy = -0.35 - i * 0.22;
    const fLen = 1.6 + (i === 1 ? 0.55 : i * 0.22);
    mb.addBox(fx, fy, -0.16, 0.38, fLen, 0.12, 0.08, 0, s * (-0.32 - i * 0.12));
  }
  mb.addOcta(s * 1.45, 0.45, 0.18, 0.32, 0.48, 0.32); // reactor/pendulum crystal node
  return mb.build();
}

export function buildBossHaloMesh() {
  const mb = new MeshBuilder();
  mb.addTorus(0, 0, 0, 1.55, 0.10, 32, 8, 'xy');
  mb.addTorus(0, 0, 0, 1.12, 0.06, 24, 8, 'xy');
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    mb.addBox(Math.cos(a) * 1.55, Math.sin(a) * 1.55, 0, 0.14, 0.58, 0.10, 0, 0, a - Math.PI * 0.5);
  }
  return mb.build();
}

export function buildPyreflyShardMesh() {
  const mb = new MeshBuilder();
  mb.addOcta(0, 0, 0, 0.14, 0.28, 0.14);
  return mb.build();
}
