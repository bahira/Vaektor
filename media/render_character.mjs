// VAEKTOR character demo: a hovering robot whose every joint pose comes from
// the shipped VAEKTOR exp() kernel. Software rasterizer with bloom.
//
//   node media/render_character.mjs --still 0.3 out.ppm
//   node media/render_character.mjs --frames <dir>
//   node media/render_character.mjs --sheet <out.ppm>
import {createRequire} from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const {exp} = require('../release/index.cjs');

const TAU = Math.PI * 2;
const FPS = 30, SECONDS = 4, FRAMES = FPS * SECONDS;

const norm3 = a => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// ---------------------------------------------------------------- SE(3) helpers
function twist(rx, ry, rz, px, py, pz) { return exp(Float64Array.of(rx, ry, rz, px, py, pz)); }
function translate(x, y, z) { return Float64Array.of(1, 0, 0, 0, x, y, z); }
function rotateQ(q, p) {
  const w = q[0], x = q[1], y = q[2], z = q[3];
  const cx = y * p[2] - z * p[1], cy = z * p[0] - x * p[2], cz = x * p[1] - y * p[0];
  return [p[0] + 2 * (w * cx + (y * cz - z * cy)), p[1] + 2 * (w * cy + (z * cx - x * cz)), p[2] + 2 * (w * cz + (x * cy - y * cx))];
}
function compose(a, b) {
  const [aw, ax, ay, az, atx, aty, atz] = a;
  const [bw, bx, by, bz, btx, bty, btz] = b;
  const r = rotateQ(a, [btx, bty, btz]);
  return [
    aw * bw - ax * bx - ay * by - az * bz,
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    r[0] + atx, r[1] + aty, r[2] + atz,
  ];
}
const composeAll = (...poses) => poses.reduce(compose);

// ---------------------------------------------------------------- meshes
function revolve(profile, seg) {
  // profile: [{r, z, nr, nz}] from bottom to top, around the Z axis.
  const pos = [], nrm = [], idx = [];
  for (const p of profile) for (let j = 0; j < seg; j++) {
    const a = j / seg * TAU, ca = Math.cos(a), sa = Math.sin(a);
    pos.push(p.r * ca, p.r * sa, p.z);
    nrm.push(p.nr * ca, p.nr * sa, p.nz);
  }
  for (let i = 0; i < profile.length - 1; i++) for (let j = 0; j < seg; j++) {
    const a = i * seg + j, b = i * seg + (j + 1) % seg, c = (i + 1) * seg + j, d = (i + 1) * seg + (j + 1) % seg;
    idx.push(a, b, c, b, d, c);
  }
  return {pos: Float32Array.from(pos), nrm: Float32Array.from(nrm), idx: Uint32Array.from(idx), nv: pos.length / 3};
}
function capsule(r, halfH, seg = 32, capSeg = 10) {
  const prof = [];
  for (let i = 0; i <= capSeg; i++) { const p = -Math.PI / 2 + i / capSeg * Math.PI / 2; prof.push({r: r * Math.cos(p), z: -halfH + r * Math.sin(p), nr: Math.cos(p), nz: Math.sin(p)}); }
  for (let i = 0; i <= capSeg; i++) { const p = i / capSeg * Math.PI / 2; prof.push({r: r * Math.cos(p), z: halfH + r * Math.sin(p), nr: Math.cos(p), nz: Math.sin(p)}); }
  return revolve(prof, seg);
}
function torus(R, r, seg = 64, ringSeg = 16) {
  const pos = [], nrm = [], idx = [];
  for (let i = 0; i < seg; i++) {
    const u = i / seg * TAU, cu = Math.cos(u), su = Math.sin(u);
    for (let j = 0; j < ringSeg; j++) {
      const v = j / ringSeg * TAU, cv = Math.cos(v), sv = Math.sin(v);
      pos.push((R + r * cv) * cu, (R + r * cv) * su, r * sv);
      nrm.push(cv * cu, cv * su, sv);
    }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < ringSeg; j++) {
    const a = i * ringSeg + j, b = i * ringSeg + (j + 1) % ringSeg;
    const c = (i + 1) % seg * ringSeg + j, d = (i + 1) % seg * ringSeg + (j + 1) % ringSeg;
    idx.push(a, b, c, b, d, c);
  }
  return {pos: Float32Array.from(pos), nrm: Float32Array.from(nrm), idx: Uint32Array.from(idx), nv: pos.length / 3};
}

// ---------------------------------------------------------------- character
const BODY = capsule(0.34, 0.15);
const HEAD = capsule(0.42, 0.0);
const EYE = capsule(0.075, 0.0, 16, 6);
const STEM = capsule(0.018, 0.10, 10, 3);
const TIP = capsule(0.05, 0.0, 16, 6);
const ARM = capsule(0.085, 0.12, 16, 6);
const RING = torus(0.85, 0.035);

const MAT = {
  body: {a: [0.30, 0.36, 0.50], b: [0.10, 0.80, 0.95], spec: 0.9, shin: 48, emis: [0, 0, 0]},
  head: {a: [0.36, 0.42, 0.58], b: [0.55, 0.30, 0.98], spec: 1.0, shin: 64, emis: [0, 0, 0]},
  eye: {a: [0, 0, 0], b: [0, 0, 0], spec: 0, shin: 1, emis: [0.45, 1.6, 2.2]},
  antenna: {a: [0, 0, 0], b: [0, 0, 0], spec: 0, shin: 1, emis: [1.6, 0.5, 2.4]},
  ring: {a: [0.18, 0.10, 0.30], b: [0.75, 0.35, 1.0], spec: 1.2, shin: 80, emis: [0.05, 0.02, 0.10]},
};

function characterAt(t) {
  const root = twist(0, 0, 0.14 * Math.sin(TAU * 2 * t), 0, 0, TAU * t);
  const headPose = composeAll(translate(0, 0, 0.78), twist(0.10 * Math.sin(TAU * 2 * t), 0.14 * Math.sin(TAU * t), 0, 0, 0, 0), root);
  const swing = 0.55 * Math.sin(TAU * 2 * t);
  const armRest = Math.PI / 2;
  const armR = composeAll(translate(0.40, 0, 0.18), twist(0, swing, 0, 0, 0, 0), twist(0, armRest, 0, 0, 0, 0), translate(0, 0, 0.24), root);
  const armL = composeAll(translate(-0.40, 0, 0.18), twist(0, -swing, 0, 0, 0, 0), twist(0, -armRest, 0, 0, 0, 0), translate(0, 0, 0.24), root);
  const ring = composeAll(translate(0, 0, -0.62), twist(0, 0, TAU * t, 0, 0, 0), twist(0.55, 0.25, 0, 0, 0, 0), root);
  const stem = compose(headPose, translate(0, 0, 0.50));
  const tip = compose(headPose, translate(0, 0, 0.66));
  const eyeR = compose(headPose, translate(0.14, -0.36, 0.08));
  const eyeL = compose(headPose, translate(-0.14, -0.36, 0.08));
  const body = root;
  return [
    {mesh: BODY, mat: MAT.body, pose: body},
    {mesh: HEAD, mat: MAT.head, pose: headPose},
    {mesh: EYE, mat: MAT.eye, pose: eyeR},
    {mesh: EYE, mat: MAT.eye, pose: eyeL},
    {mesh: STEM, mat: MAT.ring, pose: stem},
    {mesh: TIP, mat: MAT.antenna, pose: tip},
    {mesh: ARM, mat: MAT.body, pose: armR},
    {mesh: ARM, mat: MAT.body, pose: armL},
    {mesh: RING, mat: MAT.ring, pose: ring},
  ];
}

// ---------------------------------------------------------------- renderer
const LIGHT = norm3([-0.35, -0.75, 0.55]);
const LIGHT2 = norm3([0.7, 0.5, -0.3]);

function makeRenderer(W, H, SS) {
  const RW = W * SS, RH = H * SS;
  const color = new Float32Array(RW * RH * 3);
  const depth = new Float32Array(RW * RH);
  const BW = RW >> 2, BH = RH >> 2;
  const bloom = new Float32Array(BW * BH * 3);
  const tmp = new Float32Array(BW * BH * 3);

  const EYE3 = [0, -5.8, 1.3], TARGET = [0, 0, 0.35], UP = [0, 0, 1];
  const FWD = norm3([TARGET[0] - EYE3[0], TARGET[1] - EYE3[1], TARGET[2] - EYE3[2]]);
  const RIGHT = norm3(cross3(FWD, UP));
  const UP2 = cross3(RIGHT, FWD);
  const FOCAL = (RH / 2) / Math.tan(21 * Math.PI / 180);

  const BG = new Float32Array(RW * RH * 3);
  for (let y = 0; y < RH; y++) for (let x = 0; x < RW; x++) {
    const i = (y * RW + x) * 3;
    const fy = y / RH, dx = x - RW / 2, dy = y - RH * 0.45;
    const g = Math.exp(-(dx * dx + dy * dy) / (RH * RH * 0.55)) * 0.14;
    BG[i] = 0.012 + 0.008 * (1 - fy) + g * 0.10;
    BG[i + 1] = 0.014 + 0.007 * (1 - fy) + g * 0.15;
    BG[i + 2] = 0.036 + 0.012 * (1 - fy) + g * 0.24;
  }

  const project = p => {
    const dx = p[0] - EYE3[0], dy = p[1] - EYE3[1], dz = p[2] - EYE3[2];
    const cx = dx * RIGHT[0] + dy * RIGHT[1] + dz * RIGHT[2];
    const cy = dx * UP2[0] + dy * UP2[1] + dz * UP2[2];
    const cz = dx * FWD[0] + dy * FWD[1] + dz * FWD[2];
    if (cz < 0.15) return null;
    return [RW / 2 + cx / cz * FOCAL, RH / 2 - cy / cz * FOCAL, cz];
  };

  function draw(parts) {
    color.set(BG);
    depth.fill(0);
    for (const part of parts) drawPart(part);
    makeBloom();
  }

  const MAXV = Math.max(BODY.nv, HEAD.nv, EYE.nv, STEM.nv, TIP.nv, ARM.nv, RING.nv);
  const V = new Float64Array(MAXV * 6);
  const S = new Float64Array(MAXV * 3);
  const tmpP = [0, 0, 0];

  function drawPart({mesh, mat, pose}) {
    const q = pose;
    for (let i = 0; i < mesh.nv; i++) {
      const o3 = i * 3, o6 = i * 6;
      const p = rotateQ(q, [mesh.pos[o3], mesh.pos[o3 + 1], mesh.pos[o3 + 2]]);
      V[o6] = p[0] + q[4]; V[o6 + 1] = p[1] + q[5]; V[o6 + 2] = p[2] + q[6];
      const n = rotateQ(q, [mesh.nrm[o3], mesh.nrm[o3 + 1], mesh.nrm[o3 + 2]]);
      V[o6 + 3] = n[0]; V[o6 + 4] = n[1]; V[o6 + 5] = n[2];
      const sp = project([V[o6], V[o6 + 1], V[o6 + 2]]);
      if (!sp) { S[i * 3 + 2] = 0; continue; }
      S[i * 3] = sp[0]; S[i * 3 + 1] = sp[1]; S[i * 3 + 2] = 1 / sp[2];
    }
    for (let i = 0; i < mesh.idx.length; i += 3) {
      const a = mesh.idx[i], b = mesh.idx[i + 1], c = mesh.idx[i + 2];
      if (S[a * 3 + 2] <= 0 || S[b * 3 + 2] <= 0 || S[c * 3 + 2] <= 0) continue;
      const e1x = V[b * 6] - V[a * 6], e1y = V[b * 6 + 1] - V[a * 6 + 1], e1z = V[b * 6 + 2] - V[a * 6 + 2];
      const e2x = V[c * 6] - V[a * 6], e2y = V[c * 6 + 1] - V[a * 6 + 1], e2z = V[c * 6 + 2] - V[a * 6 + 2];
      const fx = e1y * e2z - e1z * e2y, fy = e1z * e2x - e1x * e2z, fz = e1x * e2y - e1y * e2x;
      if (fx * (EYE3[0] - V[a * 6]) + fy * (EYE3[1] - V[a * 6 + 1]) + fz * (EYE3[2] - V[a * 6 + 2]) <= 0) continue;
      rasterTri(a, b, c, mat);
    }
  }

  function rasterTri(a, b, c, mat) {
    const ax = S[a * 3], ay = S[a * 3 + 1], az = S[a * 3 + 2];
    const bx = S[b * 3], by = S[b * 3 + 1], bz = S[b * 3 + 2];
    const cx = S[c * 3], cy = S[c * 3 + 1], cz = S[c * 3 + 2];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) return;
    const inv = 1 / area;
    const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
    const maxX = Math.min(RW - 1, Math.ceil(Math.max(ax, bx, cx)));
    const minY = Math.max(0, Math.floor(Math.min(ay, by, cy)));
    const maxY = Math.min(RH - 1, Math.ceil(Math.max(ay, by, cy)));
    if (minX > maxX || minY > maxY) return;
    const a6 = a * 6, b6 = b * 6, c6 = c * 6;
    const [ar, ag, ab] = mat.a, [br, bg2, bb] = mat.b;
    const specK = mat.spec, shin = mat.shin;
    const er = mat.emis[0], eg = mat.emis[1], eb = mat.emis[2];
    for (let y = minY; y <= maxY; y++) {
      const py = y + 0.5;
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5;
        const w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) * inv;
        const w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) * inv;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const invz = w0 * az + w1 * bz + w2 * cz;
        const di = y * RW + x;
        if (invz <= depth[di]) continue;
        depth[di] = invz;
        const iz = 1 / invz;
        let nx = (w0 * az * V[a6 + 3] + w1 * bz * V[b6 + 3] + w2 * cz * V[c6 + 3]) * iz;
        let ny = (w0 * az * V[a6 + 4] + w1 * bz * V[b6 + 4] + w2 * cz * V[c6 + 4]) * iz;
        let nz = (w0 * az * V[a6 + 5] + w1 * bz * V[b6 + 5] + w2 * cz * V[c6 + 5]) * iz;
        const nl = 1 / Math.hypot(nx, ny, nz); nx *= nl; ny *= nl; nz *= nl;
        const vx = EYE3[0] - (w0 * az * V[a6] + w1 * bz * V[b6] + w2 * cz * V[c6]) * iz;
        const vy = EYE3[1] - (w0 * az * V[a6 + 1] + w1 * bz * V[b6 + 1] + w2 * cz * V[c6 + 1]) * iz;
        const vz = EYE3[2] - (w0 * az * V[a6 + 2] + w1 * bz * V[b6 + 2] + w2 * cz * V[c6 + 2]) * iz;
        const vl = 1 / Math.hypot(vx, vy, vz);
        const vdx = vx * vl, vdy = vy * vl, vdz = vz * vl;
        const diff = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]);
        const rim = Math.pow(1 - Math.abs(nx * vdx + ny * vdy + nz * vdz), 2.5);
        const diff2 = Math.max(0, nx * LIGHT2[0] + ny * LIGHT2[1] + nz * LIGHT2[2]) * 0.35;
        const hx = LIGHT[0] + vdx, hy = LIGHT[1] + vdy, hz = LIGHT[2] + vdz;
        const hl = 1 / Math.hypot(hx, hy, hz);
        const spec = Math.pow(Math.max(0, (nx * hx + ny * hy + nz * hz) * hl), shin) * specK;
        const shade = 0.13 + 0.9 * diff;
        const ci = di * 3;
        color[ci] = (ar + (br - ar) * rim) * shade + spec + er + diff2 * 0.55;
        color[ci + 1] = (ag + (bg2 - ag) * rim) * shade + spec + eg + diff2 * 0.20;
        color[ci + 2] = (ab + (bb - ab) * rim) * shade + spec + eb + diff2 * 0.95;
      }
    }
  }

  function makeBloom() {
    bloom.fill(0);
    for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) {
      let r = 0, g = 0, b = 0;
      for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 4; dx++) {
        const i = ((y * 4 + dy) * RW + x * 4 + dx) * 3;
        r += color[i]; g += color[i + 1]; b += color[i + 2];
      }
      r /= 16; g /= 16; b /= 16;
      const k = Math.max(0, Math.max(r, g, b) - 0.9);
      const o = (y * BW + x) * 3;
      bloom[o] = Math.max(0, r - 0.9); bloom[o + 1] = Math.max(0, g - 0.9); bloom[o + 2] = Math.max(0, b - 0.9);
    }
    for (let pass = 0; pass < 3; pass++) {
      blurH(); blurV();
    }
  }
  function blurH() {
    tmp.set(bloom);
    for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) {
      const o = (y * BW + x) * 3;
      let r = 0, g = 0, b = 0, wsum = 0;
      for (let k = -3; k <= 3; k++) {
        const xx = x + k; if (xx < 0 || xx >= BW) continue;
        const w = 4 - Math.abs(k), i = (y * BW + xx) * 3;
        r += tmp[i] * w; g += tmp[i + 1] * w; b += tmp[i + 2] * w; wsum += w;
      }
      bloom[o] = r / wsum; bloom[o + 1] = g / wsum; bloom[o + 2] = b / wsum;
    }
  }
  function blurV() {
    tmp.set(bloom);
    for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) {
      const o = (y * BW + x) * 3;
      let r = 0, g = 0, b = 0, wsum = 0;
      for (let k = -3; k <= 3; k++) {
        const yy = y + k; if (yy < 0 || yy >= BH) continue;
        const w = 4 - Math.abs(k), i = (yy * BW + x) * 3;
        r += tmp[i] * w; g += tmp[i + 1] * w; b += tmp[i + 2] * w; wsum += w;
      }
      bloom[o] = r / wsum; bloom[o + 1] = g / wsum; bloom[o + 2] = b / wsum;
    }
  }

  function toPPM(buf) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const bi = ((y * SS >> 2) * BW + ((x * SS) >> 2)) * 3;
      let r = 0, g = 0, b = 0;
      for (let dy = 0; dy < SS; dy++) for (let dx = 0; dx < SS; dx++) {
        const i = ((y * SS + dy) * RW + x * SS + dx) * 3;
        r += color[i]; g += color[i + 1]; b += color[i + 2];
      }
      const n = SS * SS, o = (y * W + x) * 3;
      r = Math.sqrt(Math.min(1, r / n + bloom[bi] * 0.55));
      g = Math.sqrt(Math.min(1, g / n + bloom[bi + 1] * 0.55));
      b = Math.sqrt(Math.min(1, b / n + bloom[bi + 2] * 0.55));
      buf[o] = Math.round(r * 255); buf[o + 1] = Math.round(g * 255); buf[o + 2] = Math.round(b * 255);
    }
  }

  function bbox(buf, ref) {
    let minX = W, maxX = -1, minY = H, maxY = -1, lit = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      const d = Math.max(Math.abs(buf[o] - ref[o]), Math.abs(buf[o + 1] - ref[o + 1]), Math.abs(buf[o + 2] - ref[o + 2]));
      if (d > 12) {
        lit++;
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
    return {lit, coverage: +(lit / (W * H) * 100).toFixed(1), minX, maxX, minY, maxY};
  }

  return {draw, toPPM, bbox};
}

function writePPM(file, W, H, buf) {
  fs.writeFileSync(file, Buffer.concat([Buffer.from(`P6\n${W} ${H}\n255\n`), buf]));
}

// ---------------------------------------------------------------- main
const args = process.argv.slice(2);
const W = 1280, H = 720, SS = 2;
if (args[0] === '--still') {
  const t = parseFloat(args[1]), file = args[2] || 'still.ppm';
  const r = makeRenderer(W, H, SS);
  const bg = Buffer.alloc(W * H * 3);
  r.draw([]); r.toPPM(bg);
  r.draw(characterAt(t));
  const buf = Buffer.alloc(W * H * 3);
  r.toPPM(buf); writePPM(file, W, H, buf);
  console.log(JSON.stringify({file, t, ...r.bbox(buf, bg)}));
} else if (args[0] === '--frames') {
  const dir = args[1];
  fs.mkdirSync(dir, {recursive: true});
  const r = makeRenderer(W, H, SS);
  const buf = Buffer.alloc(W * H * 3);
  const t0 = Date.now();
  for (let f = 0; f < FRAMES; f++) {
    r.draw(characterAt(f / FRAMES));
    r.toPPM(buf);
    writePPM(path.join(dir, `c_${String(f).padStart(4, '0')}.ppm`), W, H, buf);
    if (f % 30 === 0) console.log(`frame ${f}/${FRAMES} ${((Date.now() - t0) / (f + 1)).toFixed(0)} ms/frame`);
  }
  console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
} else if (args[0] === '--sheet') {
  const file = args[1] || 'spritesheet.ppm';
  const CW = 320, CH = 320, COLS = 4, ROWS = 3, N = COLS * ROWS;
  const r = makeRenderer(CW, CH, SS);
  const cell = Buffer.alloc(CW * CH * 3);
  const grid = Buffer.alloc(CW * COLS * CH * ROWS * 3);
  for (let i = 0; i < N; i++) {
    r.draw(characterAt(i / N));
    r.toPPM(cell);
    const gx = (i % COLS) * CW, gy = Math.floor(i / COLS) * CH;
    for (let y = 0; y < CH; y++) cell.copy(grid, ((gy + y) * CW * COLS + gx) * 3, y * CW * 3, (y + 1) * CW * 3);
  }
  writePPM(file, CW * COLS, CH * ROWS, grid);
  console.log(JSON.stringify({file, frames: N, cell: `${CW}x${CH}`, grid: `${COLS}x${ROWS}`}));
} else {
  console.log('usage: --still <t> [out.ppm] | --frames <dir> | --sheet [out.ppm]');
}
