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

// ---------------------------------------------------------------------------
// World Map 3D Heightfield Terrain + Real Multi-Story Architectural Meshes
// ---------------------------------------------------------------------------

function defaultTerrainHeight(x, z) {
  const r = Math.hypot(x, z);
  const island = Math.exp(-r * r * 0.0005) * 4.5 - 1.2;
  const ridge = Math.sin(x * 0.09) * Math.cos(z * 0.09) * 1.6;
  return island + ridge;
}

export function buildWorldTerrainMesh(sampleHeightFn = defaultTerrainHeight, halfSize = 120, segs = 96) {
  const fn = typeof sampleHeightFn === 'function' ? sampleHeightFn : defaultTerrainHeight;
  const n = Math.max(16, Math.min(128, Math.floor(segs)));
  const stride = n + 1;
  const vCount = stride * stride;
  const positions = new Float32Array(vCount * 3);
  const normals = new Float32Array(vCount * 3);
  const uvs = new Float32Array(vCount * 2);
  const step = (halfSize * 2) / n;
  const eps = Math.max(0.8, step * 0.65);

  for (let iz = 0; iz <= n; iz++) {
    const z = -halfSize + iz * step;
    const v = iz / n;
    for (let ix = 0; ix <= n; ix++) {
      const x = -halfSize + ix * step;
      const u = ix / n;
      const y = fn(x, z);
      const vi = iz * stride + ix;
      positions[vi * 3] = x;
      positions[vi * 3 + 1] = y;
      positions[vi * 3 + 2] = z;
      uvs[vi * 2] = u;
      uvs[vi * 2 + 1] = v;

      const hxL = fn(x - eps, z);
      const hxR = fn(x + eps, z);
      const hzD = fn(x, z - eps);
      const hzU = fn(x, z + eps);
      let nx = hxL - hxR;
      let ny = 2.0 * eps;
      let nz = hzD - hzU;
      const len = Math.hypot(nx, ny, nz) || 1;
      normals[vi * 3] = nx / len;
      normals[vi * 3 + 1] = ny / len;
      normals[vi * 3 + 2] = nz / len;
    }
  }

  const triCount = n * n * 2;
  const indices = vCount > 65535 ? new Uint32Array(triCount * 3) : new Uint16Array(triCount * 3);
  let ptr = 0;
  for (let iz = 0; iz < n; iz++) {
    for (let ix = 0; ix < n; ix++) {
      const a = iz * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices[ptr++] = a; indices[ptr++] = c; indices[ptr++] = b;
      indices[ptr++] = b; indices[ptr++] = c; indices[ptr++] = d;
    }
  }
  return { positions, normals, uvs, indices };
}

export function buildGableRoofMesh(w = 4.6, h = 1.9, d = 4.4) {
  const mb = new MeshBuilder();
  const hw = w * 0.5, hd = d * 0.5;
  // Front & back triangular gables
  mb.addFlatTri([-hw, 0, hd], [hw, 0, hd], [0, h, hd]);
  mb.addFlatTri([hw, 0, -hd], [-hw, 0, -hd], [0, h, -hd]);
  // Left & right pitched roof slopes (with clean outward face normals)
  const addSlope = (p0, p1, p2, p3) => {
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    const vx = p3[0] - p0[0], vy = p3[1] - p0[1], vz = p3[2] - p0[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const base = mb.pos.length / 3;
    mb.pushVert(p0[0], p0[1], p0[2], nx, ny, nz, 0, 0);
    mb.pushVert(p1[0], p1[1], p1[2], nx, ny, nz, 1, 0);
    mb.pushVert(p2[0], p2[1], p2[2], nx, ny, nz, 1, 1);
    mb.pushVert(p3[0], p3[1], p3[2], nx, ny, nz, 0, 1);
    mb.addQuad(base, base + 1, base + 2, base + 3);
  };
  addSlope([hw, 0, hd], [hw, 0, -hd], [0, h, -hd], [0, h, hd]);
  addSlope([-hw, 0, -hd], [-hw, 0, hd], [0, h, hd], [0, h, -hd]);
  // Flat ridge beam + eaves fascia trim
  mb.addBox(0, h, 0, 0.22, 0.16, d + 0.16);
  mb.addBox(0, 0.04, 0, w, 0.08, d);
  return mb.build();
}

export function buildPedimentMesh(w = 6.8, h = 1.5, d = 1.4) {
  const mb = new MeshBuilder();
  const hw = w * 0.5, hd = d * 0.5;
  mb.addFlatTri([-hw, 0, hd], [hw, 0, hd], [0, h, hd]);
  mb.addFlatTri([hw, 0, -hd], [-hw, 0, -hd], [0, h, -hd]);
  mb.addBox(0, 0.08, 0, w + 0.24, 0.18, d + 0.18);
  const slopeLen = Math.hypot(hw, h);
  const ang = Math.atan2(h, hw);
  mb.addBox(-hw * 0.5, h * 0.5, 0, slopeLen + 0.2, 0.16, d + 0.16, 0, 0, ang);
  mb.addBox(hw * 0.5, h * 0.5, 0, slopeLen + 0.2, 0.16, d + 0.16, 0, 0, -ang);
  return mb.build();
}

export function buildRibbedDomeMesh(r = 3.2, h = 2.6, segs = 28) {
  const mb = new MeshBuilder();
  const rings = 12;
  const base = mb.pos.length / 3;
  for (let iy = 0; iy <= rings; iy++) {
    const v = iy / rings;
    const phi = v * Math.PI * 0.5;
    const cp = Math.cos(phi), sp = Math.sin(phi);
    for (let ix = 0; ix <= segs; ix++) {
      const u = ix / segs;
      const th = u * Math.PI * 2;
      const rib = 1.0 + 0.028 * Math.cos(th * 12.0);
      const px = Math.cos(th) * cp * r * rib;
      const py = sp * h;
      const pz = Math.sin(th) * cp * r * rib;
      mb.pushVert(px, py, pz, Math.cos(th) * cp, sp * (r / Math.max(h, 0.5)), Math.sin(th) * cp, u, v);
    }
  }
  const stride = segs + 1;
  for (let iy = 0; iy < rings; iy++) {
    for (let ix = 0; ix < segs; ix++) {
      const a = base + iy * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      mb.addQuad(a, c, d, b);
    }
  }
  // Base drum ring & sculpted lantern cupola spire
  mb.addCylinder(0, -0.15, 0, r * 1.04, r * 1.06, 0.35, segs, true);
  mb.addCylinder(0, h + 0.32, 0, r * 0.18, r * 0.24, 0.68, 16, true);
  mb.addCylinder(0, h + 0.98, 0, 0.02, r * 0.14, 0.80, 12, true);
  return mb.build();
}

export function buildStaircaseMesh(w = 4.8, h = 1.2, d = 2.6, steps = 6) {
  const mb = new MeshBuilder();
  const sH = h / steps;
  const sD = d / steps;
  for (let i = 0; i < steps; i++) {
    const ch = sH * (i + 1);
    const cz = -d * 0.5 + sD * (i + 0.5);
    mb.addBox(0, ch * 0.5, cz, w, ch, sD + 0.02);
  }
  // Flanking low stone cheek walls
  mb.addBox(-w * 0.5 - 0.18, h * 0.5, 0, 0.36, h + 0.18, d + 0.12);
  mb.addBox(w * 0.5 + 0.18, h * 0.5, 0, 0.36, h + 0.18, d + 0.12);
  return mb.build();
}

export function buildAwningMesh(w = 2.6, h = 0.65, d = 1.4) {
  const mb = new MeshBuilder();
  const ang = Math.atan2(h, d);
  const len = Math.hypot(h, d);
  mb.addBox(0, h * 0.5, 0, w, 0.08, len, ang, 0, 0);
  // Front scalloped valance lip
  mb.addBox(0, 0.0, d * 0.5, w, 0.20, 0.06);
  // Side support brackets
  mb.addBox(-w * 0.46, 0.08, 0, 0.06, 0.06, d);
  mb.addBox(w * 0.46, 0.08, 0, 0.06, 0.06, d);
  return mb.build();
}

export function buildWindmillBladeMesh(len = 3.2) {
  const mb = new MeshBuilder();
  mb.addCylinder(0, 0, 0, 0.24, 0.28, 0.42, 10, true, 'z');
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    mb.addBox(ca * len * 0.5, sa * len * 0.5, 0, len, 0.12, 0.08, 0, 0, a);
    mb.addBox(ca * len * 0.62 - sa * 0.28, sa * len * 0.62 + ca * 0.28, 0.04, len * 0.68, 0.48, 0.03, 0.18, 0, a);
  }
  return mb.build();
}

export function buildStoneBridgeMesh(len = 7.6, w = 4.8, archH = 0.9) {
  const mb = new MeshBuilder();
  const segs = 10;
  const sLen = len / segs;
  for (let i = 0; i < segs; i++) {
    const u = (i + 0.5) / segs - 0.5;
    const z = u * len;
    const y = Math.cos(u * Math.PI) * archH;
    const slope = -Math.sin(u * Math.PI) * (Math.PI * archH / len);
    mb.addBox(0, y, z, w, 0.34, sLen + 0.12, -slope, 0, 0);
    // Low carved stone side parapets
    mb.addBox(-w * 0.5 + 0.18, y + 0.48, z, 0.32, 0.66, sLen + 0.08, -slope, 0, 0);
    mb.addBox(w * 0.5 - 0.18, y + 0.48, z, 0.32, 0.66, sLen + 0.08, -slope, 0, 0);
  }
  return mb.build();
}

export function buildSkyWhaleMesh() {
  const mb = new MeshBuilder();
  // Streamlined ancient cloud-whale body
  mb.addSphere(0, 0, 0.2, 1.35, 1.15, 3.6, 12, 16);
  mb.addSphere(0, -0.1, -3.2, 0.72, 0.58, 2.2, 10, 12);
  mb.addBox(0, -0.1, -5.0, 3.4, 0.14, 1.15, 0.06, 0, 0); // tail fluke
  mb.addBox(-2.1, -0.25, 0.6, 2.3, 0.14, 0.95, 0.1, 0.35, -0.18); // left pectoral fin
  mb.addBox(2.1, -0.25, 0.6, 2.3, 0.14, 0.95, 0.1, -0.35, 0.18); // right pectoral fin
  mb.addBox(0, 1.08, -1.0, 0.16, 0.62, 1.1, -0.35, 0, 0); // dorsal ridge fin
  return mb.build();
}

export function buildBellMesh() {
  const mb = new MeshBuilder();
  mb.addCylinder(0, 1.4, 0, 0.45, 0.78, 1.1, 16, true);
  mb.addCylinder(0, 0.55, 0, 0.78, 1.28, 0.75, 16, true);
  mb.addTorus(0, 2.1, 0, 0.34, 0.10, 16, 8, 'xy'); // crown ring
  mb.addSphere(0, 0.1, 0, 0.26, 0.26, 0.26, 8, 10); // bronze clapper
  return mb.build();
}

// ---------------------------------------------------------------------------
// Pillar 02: Procedural 3D Signed Distance Field (SDF) Organic Sculptor
// Zero external dependencies (no Blender required at runtime!).
// Projects a subdivided icosphere onto f(p) = 0 with central-diff normals.
// ---------------------------------------------------------------------------

function smin(a, b, k = 0.28) {
  const h = Math.max(k - Math.abs(a - b), 0.0) / Math.max(k, 1e-5);
  return Math.min(a, b) - h * h * k * 0.25;
}

function sdfNoise3(x, y, z, seed = 1) {
  return (
    Math.sin(x * 2.1 + seed * 1.7) * Math.cos(y * 1.9 - seed * 0.9) * Math.sin(z * 2.3 + seed * 2.1) * 0.55 +
    Math.sin(x * 4.3 - z * 3.8 + seed * 3.1) * 0.28 +
    Math.cos(y * 5.1 + x * 3.3 - seed * 1.4) * 0.17
  );
}

function buildIcosphereTemplate(detail = 2) {
  const t = (1 + Math.sqrt(5)) * 0.5;
  const verts = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
    [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
    [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ].map(([x, y, z]) => {
    const l = Math.hypot(x, y, z);
    return [x / l, y / l, z / l];
  });
  let tris = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  for (let d = 0; d < detail; d++) {
    const cache = new Map();
    const mid = (a, b) => {
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      if (cache.has(key)) return cache.get(key);
      const va = verts[a], vb = verts[b];
      const mx = va[0] + vb[0], my = va[1] + vb[1], mz = va[2] + vb[2];
      const l = Math.hypot(mx, my, mz) || 1;
      const idx = verts.length;
      verts.push([mx / l, my / l, mz / l]);
      cache.set(key, idx);
      return idx;
    };
    const next = [];
    for (let i = 0; i < tris.length; i++) {
      const [a, b, c] = tris[i];
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    tris = next;
  }
  return { verts, tris };
}

export function sculptSdfSurface(sdfFn, opts = {}) {
  const detail = opts.detail ?? 2;
  const maxR = opts.maxRadius ?? 3.2;
  const steps = opts.steps ?? 10;
  const eps = opts.gradEps ?? 0.025;
  const { verts, tris } = buildIcosphereTemplate(detail);

  const positions = new Float32Array(verts.length * 3);
  const normals = new Float32Array(verts.length * 3);
  const uvs = new Float32Array(verts.length * 2);

  for (let i = 0; i < verts.length; i++) {
    const dx = verts[i][0], dy = verts[i][1], dz = verts[i][2];
    // March inward from maxR to bracket f(p)=0 along ray (guaranteed closed manifold!)
    let lo = 0.08, hi = maxR;
    let r = maxR * 0.5;
    for (let s = 0; s < 16; s++) {
      const tr = (s / 15) * (maxR - 0.1) + 0.1;
      if (sdfFn(dx * tr, dy * tr, dz * tr) <= 0) lo = tr;
    }
    hi = Math.min(maxR, lo + (maxR / 12));
    for (let it = 0; it < steps; it++) {
      const m = 0.5 * (lo + hi);
      if (sdfFn(dx * m, dy * m, dz * m) <= 0) lo = m;
      else hi = m;
    }
    r = 0.5 * (lo + hi);
    const px = dx * r, py = dy * r, pz = dz * r;
    positions[i * 3] = px;
    positions[i * 3 + 1] = py;
    positions[i * 3 + 2] = pz;

    const gx = sdfFn(px + eps, py, pz) - sdfFn(px - eps, py, pz);
    const gy = sdfFn(px, py + eps, pz) - sdfFn(px, py - eps, pz);
    const gz = sdfFn(px, py, pz + eps) - sdfFn(px, py, pz - eps);
    const gl = Math.hypot(gx, gy, gz);
    if (gl > 1e-6 && Number.isFinite(gl)) {
      normals[i * 3] = gx / gl;
      normals[i * 3 + 1] = gy / gl;
      normals[i * 3 + 2] = gz / gl;
    } else {
      normals[i * 3] = dx;
      normals[i * 3 + 1] = dy;
      normals[i * 3 + 2] = dz;
    }
    uvs[i * 2] = 0.5 + Math.atan2(dz, dx) / (Math.PI * 2);
    uvs[i * 2 + 1] = 0.5 - Math.asin(Math.max(-1, Math.min(1, dy))) / Math.PI;
  }

  const indices = new Uint16Array(tris.length * 3);
  for (let i = 0; i < tris.length; i++) {
    indices[i * 3] = tris[i][0];
    indices[i * 3 + 1] = tris[i][1];
    indices[i * 3 + 2] = tris[i][2];
  }
  return { positions, normals, uvs, indices };
}

export function buildSdfCanopyMesh(opts = {}) {
  const seed = opts.seed ?? 1.0;
  const radius = opts.radius ?? 1.18;
  const noiseAmp = opts.noiseAmp ?? 0.20;
  const detail = opts.detail ?? 2;
  const lobes = [
    [0, 0.12, 0, radius * 0.86],
    [0.58 * radius, -0.08, 0.28 * radius, radius * 0.64],
    [-0.54 * radius, -0.02, -0.34 * radius, radius * 0.60],
    [0.14 * radius, 0.52 * radius, -0.22 * radius, radius * 0.56],
    [-0.24 * radius, -0.24 * radius, 0.54 * radius, radius * 0.52],
  ];
  return sculptSdfSurface((x, y, z) => {
    let d = 1e6;
    for (let i = 0; i < lobes.length; i++) {
      const [lx, ly, lz, lr] = lobes[i];
      const sd = Math.hypot(x - lx, (y - ly) * 1.12, z - lz) - lr;
      d = i === 0 ? sd : smin(d, sd, 0.42 * radius);
    }
    return d + sdfNoise3(x, y, z, seed) * noiseAmp;
  }, { detail, maxRadius: radius * 2.2, steps: 9 });
}

export function buildSdfBoulderMesh(opts = {}) {
  const seed = opts.seed ?? 7.0;
  const radius = opts.radius ?? 1.32;
  const flattenY = opts.flattenY ?? 0.68;
  const cragAmp = opts.cragAmp ?? 0.24;
  const detail = opts.detail ?? 2;
  return sculptSdfSurface((x, y, z) => {
    const sy = y / flattenY;
    const base = Math.hypot(x * 0.92, sy, z * 1.06) - radius * 0.88;
    const cut = -(y + radius * 0.48); // flattened grounded underside
    const shelf = smin(base, Math.hypot(x - 0.55 * radius, sy + 0.15, z + 0.3 * radius) - radius * 0.56, 0.28);
    const strata = Math.abs(Math.sin(y * 3.8 + seed)) * 0.08 * cragAmp;
    return Math.max(shelf + sdfNoise3(x * 1.2, y * 1.4, z * 1.2, seed) * cragAmp + strata, -cut - 0.8);
  }, { detail, maxRadius: radius * 2.1, steps: 9 });
}

export function buildSdfCrystalClusterMesh(opts = {}) {
  const seed = opts.seed ?? 3.0;
  const shards = opts.shards ?? 5;
  const height = opts.height ?? 1.65;
  const mb = new MeshBuilder();
  for (let i = 0; i < shards; i++) {
    const a = (i / shards) * Math.PI * 2 + seed * 0.5;
    const tilt = i === 0 ? 0.06 : 0.26 + (i % 2) * 0.14;
    const h = i === 0 ? height : height * (0.52 + ((i * 37) % 10) * 0.032);
    const r = i === 0 ? 0.26 : 0.17;
    const ox = i === 0 ? 0 : Math.cos(a) * 0.28;
    const oz = i === 0 ? 0 : Math.sin(a) * 0.28;
    mb.addCylinder(ox, h * 0.42, oz, r * 0.18, r, h, 6, true, 'y');
    mb.addOcta(ox + Math.sin(tilt) * Math.cos(a) * 0.06, h * 0.85, oz + Math.sin(tilt) * Math.sin(a) * 0.06, r * 0.34, h * 0.22, r * 0.34);
  }
  return mb.build();
}

export function buildOrnateChestBaseMesh(w = 0.94, h = 0.44, d = 0.62) {
  const mb = new MeshBuilder();
  const hw = w * 0.5, hd = d * 0.5;
  // Core timber chest body
  mb.addBox(0, 0, 0, w, h, d);
  // 4 forged corner feet lifting base slightly off ground
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      mb.addBox(sx * (hw - 0.045), -h * 0.5 - 0.025, sz * (hd - 0.045), 0.12, 0.06, 0.12);
      // Vertical iron corner straps
      mb.addBox(sx * (hw - 0.018), 0, sz * (hd - 0.018), 0.07, h + 0.02, 0.07);
    }
  }
  // Upper & lower forged iron trim bands
  mb.addBox(0, h * 0.44, 0, w + 0.045, 0.055, d + 0.045);
  mb.addBox(0, -h * 0.42, 0, w + 0.035, 0.045, d + 0.035);
  // Twin reinforcing ribs across front/back faces
  for (const rx of [-0.22, 0.22]) {
    mb.addBox(rx, 0, hd + 0.012, 0.055, h, 0.03);
    mb.addBox(rx, 0, -hd - 0.012, 0.055, h, 0.03);
  }
  // Ornate front lockplate escutcheon
  mb.addBox(0, h * 0.30, hd + 0.032, 0.16, 0.18, 0.045);
  return mb.build();
}

export function buildOrnateChestLidMesh(w = 0.96, r = 0.31, d = 0.64, segs = 10) {
  const mb = new MeshBuilder();
  const hw = w * 0.5;
  // Arched half-barrel lid along X axis
  for (let s = 0; s < segs; s++) {
    const a0 = (s / segs) * Math.PI;
    const a1 = ((s + 1) / segs) * Math.PI;
    const y0 = Math.sin(a0) * r * 0.72, z0 = Math.cos(a0) * r;
    const y1 = Math.sin(a1) * r * 0.72, z1 = Math.cos(a1) * r;
    const ny = Math.sin((a0 + a1) * 0.5);
    const nz = Math.cos((a0 + a1) * 0.5);
    const base = mb.pos.length / 3;
    mb.pushVert(-hw, y0, z0, 0, ny, nz, 0, s / segs);
    mb.pushVert(hw, y0, z0, 0, ny, nz, 1, s / segs);
    mb.pushVert(hw, y1, z1, 0, ny, nz, 1, (s + 1) / segs);
    mb.pushVert(-hw, y1, z1, 0, ny, nz, 0, (s + 1) / segs);
    mb.addQuad(base, base + 1, base + 2, base + 3);
  }
  // End caps (closed barrel sides)
  for (const sx of [-1, 1]) {
    const cx = sx * hw;
    const centerIdx = mb.pos.length / 3;
    mb.pushVert(cx, 0, 0, sx, 0, 0, 0.5, 0.5);
    for (let s = 0; s <= segs; s++) {
      const a = (s / segs) * Math.PI;
      mb.pushVert(cx, Math.sin(a) * r * 0.72, Math.cos(a) * r, sx, 0, 0, 0.5 + 0.5 * Math.cos(a), Math.sin(a));
    }
    for (let s = 0; s < segs; s++) {
      if (sx > 0) mb.addTri(centerIdx, centerIdx + 1 + s, centerIdx + 2 + s);
      else mb.addTri(centerIdx, centerIdx + 2 + s, centerIdx + 1 + s);
    }
  }
  // Base lip molding + 4 iron arch ribs
  mb.addBox(0, 0.01, 0, w + 0.04, 0.05, d + 0.04);
  for (const rx of [-hw + 0.03, -0.20, 0.20, hw - 0.03]) {
    mb.addBox(rx, r * 0.36, 0, 0.055, r * 0.74, d + 0.055);
  }
  // Center front clasp tongue
  mb.addBox(0, 0.04, d * 0.5 + 0.03, 0.12, 0.14, 0.05);
  return mb.build();
}

