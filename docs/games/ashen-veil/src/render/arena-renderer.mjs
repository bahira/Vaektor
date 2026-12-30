// SRP: All Canvas 2D rendering, DPR backing-store cap, WebP assets, Fresnel WASM/JS kernel,
// OffscreenCanvas static layer cache, 2.5D projection, actors, VFX, markers, HUD meters & 3D torch preview.
// Zero document.getElementById calls — all options & skins arrive via DIP ports.
import {
  ARENA_WIDTH,
  ARENA_HEIGHT,
  DASH_COOLDOWN,
  RIPOSTE_WINDOW,
  gear,
  forms,
  spells,
  weapons,
  trophyColors,
  terrainPillars,
  worldGates,
  secretSigil,
  emberZone,
  nearestWorldGate,
  angleBetween,
} from '../core/sim.mjs';
import { validSkinDimensions } from '../skins/skin-manager.mjs';

const FRESNEL_B64 = 'AGFzbQEAAAABCwJgAXwBfGABfAF8AwIBAAcJAQVzcGVhcgAAClgBVgBEexSuR+F6pD9EuB6F61G47j9EAAAAAAAA8D8gAKFEAAAAAAAA8D8gAKGiokQAAAAAAADwPyAAoUQAAAAAAADwPyAAoaKiRAAAAAAAAPA/IAChoqAL';
const FRESNEL_STEPS = 1024;
function fresnelJS(cos) {
  const c = 1 - cos;
  const s = c * c;
  return 0.04 + 0.96 * s * s * c;
}
let fresnelKernel = fresnelJS;
try {
  const bytes = Uint8Array.from(atob(FRESNEL_B64), (ch) => ch.charCodeAt(0));
  fresnelKernel = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports.spear;
} catch {
  fresnelKernel = fresnelJS;
}
const fresnelLut = Float64Array.from({ length: FRESNEL_STEPS + 1 }, (_, i) => fresnelKernel(i / FRESNEL_STEPS));
const sampleFresnel = (cos) => fresnelLut[(Math.max(0, Math.min(1, cos)) * FRESNEL_STEPS + 0.5) | 0];
const fogDensity = (d) => 1 - Math.exp(-((1.2 * d) ** 2));

const CAMERA_PRESETS = Object.freeze({
  classic: { x: 1, y: 1 },
  low: { x: 1.04, y: 0.86 },
  high: { x: 0.96, y: 1.05 },
});

const PILLARS = [
  [83, 206, 58, 148],
  [225, 183, 44, 112],
  [543, 183, 44, 112],
  [685, 206, 58, 148],
  [103, 480, 78, 191],
  [665, 480, 78, 191],
];

const torchFaces = [];
function addTorchRings(rings, color, sides = 8) {
  for (let r = 1; r < rings.length; r++) {
    const [a, ra, oa = 0] = rings[r - 1];
    const [b, rb, ob = 0] = rings[r];
    for (let i = 0; i < sides; i++) {
      const ang = (i * 2 * Math.PI) / sides;
      const nxt = ((i + 1) * 2 * Math.PI) / sides;
      const v = (rad, y, th, off) => [Math.cos(th) * rad + off, y, Math.sin(th) * rad];
      torchFaces.push({
        points: [v(ra, a, ang, oa), v(ra, a, nxt, oa), v(rb, b, nxt, ob), v(rb, b, ang, ob)],
        normal: [Math.cos((ang + nxt) / 2), Math.sin((ang + nxt) / 2)],
        color,
      });
    }
  }
}
addTorchRings([[-60, 8], [-54, 10], [-49, 7], [5, 5], [14, 8]], 'wood');
addTorchRings([[7, 8], [14, 13], [20, 16], [22, 12], [20, 10]], 'metal');
addTorchRings([[20, 7], [29, 10], [39, 7, 2], [59, 0, 7]], 'flame', 6);
const torchRed = (k) => Math.min(255, 329.698727 * Math.exp(-0.133205 * Math.log(Math.max(k * 0.01, 65.829964) - 60))) * 0.003922;

function panel(c, pts, fill, stroke) {
  c.beginPath();
  c.moveTo(...pts[0]);
  for (let i = 1; i < pts.length; i++) c.lineTo(...pts[i]);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  if (stroke) { c.lineWidth = 1; c.strokeStyle = stroke; c.stroke(); }
}

function oval(c, x, y, rx, ry, fill, stroke) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.lineWidth = 1; c.strokeStyle = stroke; c.stroke(); }
}

function drawTorch(c, x, y, time, idx, light) {
  const lift = 2 + Math.sin(time * 3.1 + idx) * 3;
  oval(c, x, y + 17, 27, 8, '#de82571d');
  if (light?.naturalWidth) c.drawImage(light, x - 44, y - 50, 88, 77);
  panel(c, [[x - 8, y + 5], [x + 8, y + 5], [x + 4, y + 11], [x - 4, y + 11]], '#563748', '#b48871');
  panel(c, [[x - 5, y + 4], [x - 6, y - 5], [x - 2, y - 10], [x + 2, y - 17 - lift], [x + 6, y - 5], [x + 4, y + 4]], '#ff9b62');
  panel(c, [[x - 3, y + 4], [x - 2, y - 7], [x + 1, y - 11 - lift], [x + 4, y + 3]], '#ffd29a');
}

function drawPillar(c, mat, idx) {
  const [x, y, w, h] = PILLARS[idx];
  oval(c, x, y - 2, w * 0.55, 11, '#080a15ab');
  if (mat?.naturalWidth) c.drawImage(mat, x - w / 2, y - h, w, h);
}

function paintArchitecture(c, mats) {
  const { basalte, mur } = mats;
  c.fillStyle = '#0d1120';
  c.fillRect(0, 0, 768, 512);
  for (let i = 0; i < 3; i++) if (mur.naturalWidth) c.drawImage(mur, i * 256, 43, 256, 141);
  panel(c, [[0, 181], [768, 181], [768, 190], [0, 190]], '#29263a', '#746066');
  panel(c, [[0, 187], [768, 187], [768, 512], [0, 512]], '#232435');
  for (let row = 0; row < 6; row++) {
    const y = 182 + row * 46;
    const w = 219 + row * 17;
    const left = 384 - w * 1.5;
    for (let col = 0; col < 3; col++) {
      if (basalte.naturalWidth) c.drawImage(basalte, 0, (row % 4) * 32, basalte.naturalWidth, 64, left + col * w, y, w + 1, 47);
    }
  }
  panel(c, [[0, 438], [85, 352], [98, 355], [44, 512], [0, 512]], '#161b2b', '#624f62');
  panel(c, [[768, 438], [683, 352], [670, 355], [724, 512], [768, 512]], '#161b2b', '#624f62');
  oval(c, 384, 304, 118, 54, '#101a3025', '#8f6878');
  oval(c, 384, 304, 106, 47, null, '#a98b8c');
  oval(c, 384, 304, 92, 39, null, '#6b5b78');
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    const x = 384 + Math.cos(a) * 109;
    const y = 304 + Math.sin(a) * 49;
    panel(c, [[x, y - 3], [x + 6, y], [x, y + 3], [x - 6, y]], '#9a7685');
  }
  panel(c, [[384, 270], [422, 304], [384, 338], [346, 304]], '#21253d80', '#c099ad');
  panel(c, [[384, 284], [406, 304], [384, 324], [362, 304]], '#48395570', '#9a729f');
  for (const [x, y] of [[134, 184], [634, 184]]) {
    panel(c, [[x - 26, y - 120], [x + 26, y - 120], [x + 24, y - 17], [x, y - 4], [x - 24, y - 17]], '#3f2940', '#9b6f7d');
    panel(c, [[x, y - 98], [x + 13, y - 70], [x, y - 57], [x - 13, y - 70]], '#91616b', '#c18c7b');
  }
  panel(c, [[321, 181], [321, 102], [343, 73], [384, 59], [425, 73], [447, 102], [447, 181]], '#0b1022', '#8a7488');
  panel(c, [[337, 179], [337, 113], [352, 89], [384, 75], [416, 89], [431, 113], [431, 179]], '#171934', '#564a69');
  const rim = [[321, 177], [321, 103], [345, 75], [384, 61], [424, 75], [447, 103], [447, 177]];
  const inset = [[337, 177], [337, 113], [353, 90], [384, 77], [415, 90], [431, 113], [431, 177]];
  for (let i = 0; i < rim.length - 1; i++) panel(c, [rim[i], rim[i + 1], inset[i + 1], inset[i]], i < 3 ? '#544254' : '#30263b', '#916f80');
  for (const x of [65, 703]) {
    panel(c, [[x - 22, 116], [x - 15, 84], [x, 68], [x + 15, 84], [x + 22, 116], [x + 20, 164], [x - 20, 164]], '#171522', '#756074');
    panel(c, [[x - 6, 151], [x, 91], [x + 6, 151]], '#2d253e', '#543b57');
  }
  oval(c, 384, 311, 118, 51, null, '#423241');
  oval(c, 384, 311, 114, 49, null, '#a47673');
}

function bakeOptics() {
  const layer = document.createElement('canvas');
  layer.width = ARENA_WIDTH;
  layer.height = ARENA_HEIGHT;
  const g = layer.getContext('2d');
  const haze = g.createLinearGradient(0, 110, 0, 337);
  for (let step = 0; step <= 8; step++) {
    const h = step / 8;
    haze.addColorStop(h, `rgba(133,153,207,${0.22 * Math.sin(Math.PI * h) * fogDensity(1.4 - h)})`);
  }
  g.fillStyle = haze;
  g.fillRect(0, 110, 768, 227);
  let seed = 734;
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 540; i++) {
    const y = 199 + rand() * 313;
    const d = (y - 199) / 313;
    const lamp = [134, 384, 634][i % 3];
    const x = lamp + (rand() - 0.5) * (60 + 190 * d);
    const spread = 1 - Math.min(1, Math.abs(x - lamp) / (30 + 95 * d));
    g.globalAlpha = spread * sampleFresnel(0.12 + 0.78 * d) * (0.19 + rand() * 0.57);
    g.fillStyle = lamp === 384 ? '#cbc2fa' : '#ffc28b';
    g.fillRect(x, y, (0.5 + d * 9) * rand(), 0.45 + d * 0.65);
  }
  return layer;
}

function bakeRelief(tex) {
  const layer = document.createElement('canvas');
  layer.width = 384;
  layer.height = 144;
  const g = layer.getContext('2d');
  for (let row = 0; row < 6; row++) {
    const w = (219 + row * 17) / 2;
    const left = 192 - w * 1.5;
    for (let col = 0; col < 3; col++) g.drawImage(tex, 0, (row % 4) * 32, tex.naturalWidth, 64, left + col * w, row * 23, w + 0.5, 23.5);
  }
  const src = g.getImageData(0, 0, 384, 144).data;
  const light = g.createImageData(384, 144);
  const hAt = (i) => 0.2126 * src[i] + 0.7152 * src[i + 1] + 0.0722 * src[i + 2];
  for (let y = 1; y < 137; y++) {
    for (let x = 1; x < 383; x++) {
      const i = (y * 384 + x) * 4;
      const nx = (hAt(i - 4) - hAt(i + 4)) / 65;
      const ny = (hAt(i - 1536) - hAt(i + 1536)) / 65;
      const inv = 1 / Math.hypot(nx, ny, 1);
      let shine = 0;
      for (const lamp of [67, 317]) {
        const dx = lamp - x;
        const dy = -12 - y;
        const len = Math.hypot(dx, dy, 36);
        const diff = (nx * dx + ny * dy + 36) * inv / len;
        shine += (diff - 36 / len + sampleFresnel(Math.min(1, inv * 0.55)) * 0.48) * 3200 / (len * len);
      }
      const fade = Math.min(1, y / 12, (137 - y) / 18);
      light.data[i] = shine >= 0 ? 255 : 12;
      light.data[i + 1] = shine >= 0 ? 168 : 10;
      light.data[i + 2] = shine >= 0 ? 98 : 16;
      light.data[i + 3] = Math.min(130, Math.abs(shine) * 420) * fade;
    }
  }
  g.putImageData(light, 0, 0);
  return layer;
}

const sqDist = (x, y, lx, ly) => (x - lx) ** 2 + (y - ly) ** 2;
const amberAt = (x, y) => Math.max(0, 1 - Math.sqrt(Math.min(sqDist(x, y, 134, 181), sqDist(x, y, 634, 181), sqDist(x, y, 91, 429), sqDist(x, y, 677, 429))) / 230);
const squadPerspective = (u) => 0.78 + (u.y - 190) / 1080;

export function createArenaRenderer({
  canvas,
  torchSpriteCanvas = null,
  torchPreviewCanvas = null,
  assetBase = './assets',
  getSkinImage = () => null,
  getOpts = () => ({}),
  tr = (k) => k,
  coarseQuery = globalThis.matchMedia?.('(pointer: coarse)') ?? null,
} = {}) {
  const ctx = canvas.getContext('2d');
  const materials = {};
  for (const name of ['basalte', 'mur', 'pilier', 'ambre', 'ethere']) {
    const img = new Image();
    img.src = `${assetBase}/${name}.webp`;
    materials[name] = img;
  }
  const bg = new Image(); bg.src = `${assetBase}/bg.webp`;
  const photoArena = new Image(); photoArena.src = `${assetBase}/photoArena.webp`;
  const bossArt = new Image(); bossArt.src = `${assetBase}/bossArt.webp`;
  const squadArt = new Image(); squadArt.src = `${assetBase}/squadArt.webp`;

  const opticsLayer = bakeOptics();
  let reliefLayer = null;
  const arenaCache = new WeakMap();
  const fgCache = new WeakMap();
  const gradeCache = new WeakMap();
  const spriteStride = new WeakMap();
  let dprCap = 1;

  function syncDpr() {
    dprCap = Math.min(globalThis.devicePixelRatio || 1, coarseQuery?.matches ? 1.5 : 2);
    canvas.width = Math.round(ARENA_WIDTH * dprCap);
    canvas.height = Math.round(ARENA_HEIGHT * dprCap);
    if (canvas.dataset) canvas.dataset.dprCap = String(dprCap);
    return dprCap;
  }
  syncDpr();

  function unprojectPoint(x, y, mode = getOpts().cameraMode ?? 'classic') {
    const p = CAMERA_PRESETS[mode] ?? CAMERA_PRESETS.classic;
    return { x: 384 + (x - 384) / p.x, y: 256 + (y - 256) / p.y };
  }

  function ellipse(x, y, rx, ry, color) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function polygon(pts, fill, stroke) {
    ctx.beginPath();
    ctx.moveTo(...pts[0]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(...pts[i]);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.4; ctx.stroke(); }
  }

  function drawCachedLayer(c, mats, cache, ready, paint) {
    let cached = cache.get(mats);
    if (!cached && ready) {
      cached = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(768, 512) : document.createElement('canvas');
      cached.width = 768; cached.height = 512;
      const layer = cached.getContext('2d');
      if (layer) { paint(layer, mats); cache.set(mats, cached); }
      else cached = null;
    }
    if (cached) c.drawImage(cached, 0, 0);
    else paint(c, mats);
  }

  function paintGround(c, mats) {
    paintArchitecture(c, mats);
    const { pilier, ambre, ethere } = mats;
    if (ethere.naturalWidth) { c.drawImage(ethere, 301, 48, 166, 165); c.drawImage(ethere, 282, 196, 204, 76); }
    if (ambre.naturalWidth) { c.drawImage(ambre, 44, 167, 180, 83); c.drawImage(ambre, 544, 167, 180, 83); }
    panel(c, [[374, 130], [394, 130], [461, 296], [312, 296]], '#ba8dfb0c');
    panel(c, [[380, 133], [389, 133], [427, 292], [345, 292]], '#ba8dfb0e');
    for (let i = 0; i < 4; i++) drawPillar(c, pilier, i);
  }

  function drawArenaGround(c, time) {
    const { basalte, mur, pilier, ambre, ethere } = materials;
    drawCachedLayer(c, materials, arenaCache, basalte.naturalWidth && mur.naturalWidth && pilier.naturalWidth && ambre.naturalWidth && ethere.naturalWidth, paintGround);
    const a = (Math.floor(time * 2) % 12) * Math.PI / 6;
    const x = 384 + Math.cos(a) * 109;
    const y = 304 + Math.sin(a) * 49;
    panel(c, [[x, y - 3], [x + 6, y], [x, y + 3], [x - 6, y]], '#edc6ab');
    for (const tx of [134, 634]) drawTorch(c, tx, 182, time, tx, ambre);
    const fl = Math.sin(time * 1.3) * 4;
    panel(c, [[384, 104 + fl], [398, 129 + fl], [384, 151 + fl], [370, 129 + fl]], '#755597', '#d1add5');
    panel(c, [[384, 104 + fl], [385, 129 + fl], [384, 151 + fl], [370, 129 + fl]], '#a47fbb', '#ebcedc');
  }

  function drawArenaForeground(c, time) {
    drawCachedLayer(c, materials, fgCache, materials.pilier.naturalWidth, (l, m) => { drawPillar(l, m.pilier, 4); drawPillar(l, m.pilier, 5); });
    drawTorch(c, 91, 429, time, 1, materials.ambre);
    drawTorch(c, 677, 429, time, 2, materials.ambre);
  }

  function armorLight(x, y, angle) {
    const amber = amberAt(x, y);
    const violet = Math.max(0, 1 - Math.sqrt(((x - 384) * 1.15) ** 2 + ((y - 270) * 0.8) ** 2) / 265);
    const glint = sampleFresnel(0.25 + 0.75 * Math.abs(Math.sin(angle))) * Math.max(amber, violet);
    return {
      face: `rgb(${29 + Math.round(46 * amber + 30 * violet)},${26 + Math.round(21 * amber + 14 * violet)},${42 + Math.round(8 * amber + 59 * violet)})`,
      rim: `rgb(${136 + Math.round(90 * amber + 24 * violet + 30 * glint)},${105 + Math.round(55 * amber + 29 * violet + 18 * glint)},${109 + Math.round(12 * amber + 88 * violet + 22 * glint)})`,
      floor: `rgba(${amber > violet ? '240,149,88' : '154,105,234'},${Math.max(amber, violet) * 0.17})`,
    };
  }

  function limb(a, b, w, base, light) {
    const dx = b[0] - a[0]; const dy = b[1] - a[1]; const len = Math.hypot(dx, dy) || 1;
    const x = (dy / len) * w; const y = (-dx / len) * w;
    polygon([[a[0] + x, a[1] + y], [b[0] + x * 0.73, b[1] + y * 0.73], [b[0] - x * 0.73, b[1] - y * 0.73], [a[0] - x, a[1] - y]], base, '#151321');
    polygon([a, [a[0] + x * 0.75, a[1] + y * 0.75], [b[0] + x * 0.57, b[1] + y * 0.57], b], light);
  }

  function drawZone(w, impact, contrast) {
    ctx.beginPath();
    if ((w.shape ?? w.kind) === 'burst') ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
    else { ctx.moveTo(w.x, w.y); ctx.arc(w.x, w.y, w.radius, w.angle - 0.59, w.angle + 0.59); ctx.closePath(); }
    ctx.fillStyle = impact ? '#ff713caa' : contrast ? '#ffb6006b' : '#ed48324f';
    ctx.fill();
    ctx.lineWidth = contrast ? 3 : 2;
    ctx.strokeStyle = contrast ? '#fff299' : '#ff9a58';
    ctx.stroke();
  }

  function drawRibbon(x, y, ang, inner, outer, spread, reach, alpha) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.globalAlpha = alpha; ctx.lineCap = 'round';
    ctx.strokeStyle = outer; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(0, 0, reach, -spread, spread); ctx.stroke();
    ctx.strokeStyle = inner; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(1, 0, reach - 1, -spread * 0.92, spread * 0.92); ctx.stroke();
    ctx.restore();
  }

  function drawStreaks(x, y, heading, phase, tone, count) {
    ctx.save(); ctx.globalAlpha = Math.max(0, 1 - phase); ctx.strokeStyle = tone; ctx.lineWidth = 1.35; ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const a = heading + (i / Math.max(1, count - 1) - 0.5) * 2.25;
      const len = (11 + (i % 4) * 7) * phase + 4;
      const tail = len - (1 - phase) * (5 + (i % 3) * 3);
      ctx.moveTo(x + tail * Math.cos(a), y + tail * Math.sin(a) * 0.74);
      ctx.lineTo(x + len * Math.cos(a), y + len * Math.sin(a) * 0.74);
    }
    ctx.stroke(); ctx.restore();
  }

  function drawSquadShadows(fighters) {
    for (const u of fighters) {
      if (u.hp <= 0) continue;
      const s = squadPerspective(u);
      const dir = angleBetween({ x: u.x < 384 ? 134 : 634, y: 181 }, u);
      const amb = amberAt(u.x, u.y);
      ctx.save(); ctx.translate(u.x, u.y + 3); ctx.rotate(dir * 0.48);
      for (let l = 3; l >= 0; l--) ellipse((14 + l * 2) * s, 0, (25 + l * 5 + amb * 13) * s, (4 + l * 1.3) * s, '#09071226');
      ctx.restore();
      ellipse(u.x, u.y + 2, 19 * s, 5 * s, '#0c081196');
    }
  }

  function drawSquadActor(u, clock, depth, quiet) {
    const art = u.human ? (getSkinImage(u.label) ?? squadArt) : squadArt;
    if (!validSkinDimensions(art.naturalWidth, art.naturalHeight)) return false;
    const prev = spriteStride.get(u);
    const strideDist = prev ? prev.stride + Math.min(15, Math.hypot(u.x - prev.x, u.y - prev.y)) : 0;
    spriteStride.set(u, { x: u.x, y: u.y, stride: strideDist, clock });
    const bow = u.weapon === 'bow';
    const scale = squadPerspective(u);
    let row = bow ? 2 : 0;
    let fi = u.moving ? Math.floor(strideDist / 11) % 4 : 1;
    if (u.flinch || u.parryLeft || u.pending || u.poseStrike || u.castPose) {
      row++;
      fi = u.flinch ? 3 : u.parryLeft ? (bow ? 0 : 2) : u.pending ? (bow && u.pending.wait < 0.075 ? 1 : 0) : u.castPose ? (bow ? 1 : 0) : u.poseStrike > 0.075 ? (bow ? 2 : 1) : 0;
    }
    if (!depth) ellipse(u.x, u.y + 2, 23 * scale, 6, '#0c0811b0');
    ctx.save(); ctx.translate(u.x, u.y); ctx.scale((Math.cos(u.angle) < 0 ? -1 : 1) * scale, scale);
    if (!quiet) {
      const bob = u.moving ? Math.sin(clock * 28 + (u.slot ?? 0)) * 1.6 : Math.sin(clock * 3.6 + (u.slot ?? 0)) * 0.32;
      const w = (u.flinch || 0) / 0.16; const rel = (u.poseStrike || 0) / 0.18;
      const wu = u.pending ? 1 - u.pending.wait / weapons[u.weapon].windup : 0;
      const dp = (u.dashLeft || 0) / 0.16;
      ctx.translate(dp * 9 + rel * 5 - w * 6, bob);
      ctx.rotate(-w * 0.15 + dp * 0.19 + rel * 0.15 - wu * 0.12);
      ctx.scale(1 + dp * 0.08 + w * 0.06, 1 - dp * 0.09 - w * 0.032);
    }
    if (art.naturalWidth === 1536) {
      const ph = (l, tot, n) => Math.min(n - 1, Math.floor(Math.max(0, 1 - l / tot) * n));
      let idx = u.moving ? 2 + (Math.floor(clock * 13) % 6) : Math.floor(clock * 2) % 2;
      if (u.pending) idx = 8 + ph(u.pending.wait, weapons[u.weapon].windup, 3);
      if (u.poseStrike) idx = 11 + ph(u.poseStrike, 0.18, 5);
      if (u.parryLeft) idx = 16 + ph(u.parryLeft, u.guard === 'shield' ? 0.24 : 0.13, 5);
      if (u.dashLeft) idx = 21 + ph(u.dashLeft, 0.16, 4);
      if (u.castPose) idx = 25 + ph(u.castPose, 0.22, 4);
      if (u.flinch) idx = 29 + ph(u.flinch, 0.16, 3);
      ctx.drawImage(art, (idx % 8) * 192, Math.floor(idx / 8) * 192, 192, 192, -49, -97, 109, 109);
    } else if (art.naturalWidth === 192) ctx.drawImage(art, -49, -97, 109, 109);
    else ctx.drawImage(art, fi * 192, row * 192, 192, 192, -49, -97, 109, 109);
    ctx.restore();
    return true;
  }

  function drawActor(u, boss, round, quiet) {
    const form = boss ? { width: 1.42, height: 1.36 } : forms[u.form];
    const duel = round.mode === 'duel';
    const obs = !boss && u.skin === 'obsidian';
    const ar = boss ? { width: 16, color: duel ? '#694059' : '#832a40', edge: '#ff9a56' } : gear[u.armor];
    const stride = u.moving ? Math.sin(round.clock * 17) : 0;
    const facing = Math.cos(u.angle) < 0 ? -1 : 1;
    const plate = u.armor === 'plate' || boss;
    const surf = obs ? armorLight(u.x, u.y, u.angle) : null;
    const metal = surf?.face ?? ar.color;
    const atkPose = u.strike?.weapon ?? u.weapon;
    const swing = (boss && u.warning) || u.strike?.weapon === 'sword' ? 0.88 : Math.min(1, (u.attack || 0) / (atkPose === 'bow' ? 0.47 : 0.35));
    const react = (u.flinch || 0) / 0.13;
    const drop = u.dashLeft ? 8 : Math.abs(stride) * 2 + react * 3;
    const persp = 0.80 + (u.y - 190) / 650;
    if (surf) ellipse(u.x, u.y - 1, 45 * persp, 13 * persp, surf.floor);
    for (let l = 3; l >= 0; l--) ellipse(u.x - 9 - l * 3, u.y + 3 + l * 2, (boss ? 33 : 24) * persp + l * 4, 5 + l * 2, '#09061024');
    ellipse(u.x, u.y, (boss ? 26 : 19) * persp, 5, '#090610a8');
    if (!boss) { ctx.beginPath(); ctx.ellipse(u.x, u.y, 21 * persp, 7, 0, 0, Math.PI * 2); ctx.strokeStyle = '#8ae4bc9c'; ctx.lineWidth = 1.45; ctx.stroke(); }
    if (boss && !duel && bossArt.naturalWidth === 640) {
      const f = u.warning ? 2 : Math.floor(round.clock * (u.moving ? 11 : 5)) % 4;
      ctx.save(); ctx.translate(u.x, u.y); ctx.scale(facing * persp, persp);
      ctx.drawImage(bossArt, f * 160, 0, 160, 160, -66, -118, 132, 132);
      ctx.restore();
      return;
    }
    ctx.save(); ctx.translate(u.x, u.y); ctx.scale(form.width * facing * persp, form.height * persp);
    if (react && !quiet) ctx.rotate(-react * 0.15);
    const hipY = -23 + drop; const trim = surf ? surf.rim : boss && duel ? '#ee9c79' : plate ? '#dfc08a' : '#a8d3b6';
    const elbow = [16 + stride * 3 + swing * 2, -36 + drop];
    const hand = [19 + stride * 3 + swing * 10, -29 + drop - swing * 11];
    polygon([[-9, -51 + drop], [-21, -42 + drop], [-25 - stride * 5, -11], [-13 - stride * 5, -5], [9, -18], [8, -45 + drop]], obs ? '#342144' : '#22283c', '#14121b');
    limb([-5, hipY], [-7 - stride * 6, -13 + drop * 0.4], 5, '#3f394b', '#706071');
    limb([-7 - stride * 6, -13 + drop * 0.4], [-8 - stride * 10, -4], 4.8, '#262234', '#5e5268');
    limb([6, hipY], [8 + stride * 6, -13 + drop * 0.4], 5.5, '#4a3a4a', '#786373');
    limb([8 + stride * 6, -13 + drop * 0.4], [8 + stride * 10, -2], 5, '#262234', '#635469');
    limb([-10, -46 + drop], [-16, -36 + drop], 5, '#3a3343', '#6a5869');
    polygon([[-ar.width, -43 + drop], [-7, -49 + drop], [8, -49 + drop], [ar.width, -43 + drop], [9, -26 + drop], [-9, -26 + drop]], metal, '#1d1b28');
    polygon([[-7, -45 + drop], [0, -39 + drop], [8, -45 + drop], [7, -36 + drop], [0, -31 + drop], [-7, -36 + drop]], trim, '#2a2637');
    limb([11, -46 + drop], elbow, 5, metal, plate ? '#7d8496' : '#76a291');
    limb(elbow, hand, 4, '#3b3141', trim);
    ellipse(2, -57 + drop, 7, 9, '#866047');
    polygon([[-6, -61 + drop], [-2, -66 + drop], [7, -65 + drop], [11, -59 + drop], [9, -51 + drop], [4, -53 + drop], [-5, -52 + drop]], obs ? '#392f40' : '#403848', trim);
    ellipse(6, -56 + drop, 1.6, 0.85, obs ? '#e3b2ff' : '#f4d2ad');
    ctx.translate(...hand);
    if (atkPose === 'bow') {
      ctx.rotate(-0.13 + stride * 0.06);
      ctx.beginPath(); ctx.arc(-5, 0, 19, -1.23, 1.23); ctx.strokeStyle = '#d8a761'; ctx.lineWidth = 3; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(1, -18); ctx.lineTo(1 - (u.strike ? 8 : swing * 4), 0); ctx.lineTo(1, 18); ctx.strokeStyle = '#f4e4b7'; ctx.lineWidth = 1; ctx.stroke();
    } else {
      ctx.rotate(swing ? 1.15 - swing * 2.4 : -0.39 + stride * 0.11);
      polygon([[0, -3], [30, -4], [39, 0], [30, 4], [0, 3]], obs ? '#5e426e' : '#8499b3', obs ? '#d7b085' : '#ede4cd');
      polygon([[-3, -7], [1, -7], [3, 6], [-2, 7]], '#b88954', '#473043');
    }
    ctx.restore();
  }

  function drawSquadMarkers(match, camMode) {
    ctx.save(); ctx.textAlign = 'center';
    const viewUnit = match.fighters.find((u) => u.label === (match.view ?? 'J1'));
    const view = CAMERA_PRESETS[camMode] ?? CAMERA_PRESETS.classic;
    for (const u of match.fighters) {
      if (u.hp <= 0) continue;
      const isPlayer = u === viewUnit;
      const isLocked = viewUnit?.locked === u.label;
      const same = u.team === (viewUnit?.team ?? 0);
      const tone = isPlayer || isLocked ? '#ffe7a0' : same ? '#7ce8db' : '#ff9c8a';
      const bx = 384 + (u.x - 384) * view.x;
      const by = 256 + (u.y - 256) * view.y;
      const y = by - 76 * view.y;
      const ratio = Math.max(0, Math.min(1, u.hp / (u.maxHp || 100)));
      ctx.strokeStyle = isPlayer ? (trophyColors[match.insignia] ?? tone) : tone;
      ctx.lineWidth = isPlayer || isLocked ? 2.4 : 1.1;
      ctx.setLineDash(same ? [] : [4, 3]);
      ctx.beginPath(); ctx.ellipse(bx, by, (isPlayer ? 24 : 18) * view.x, 6.5 * view.y, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      if (isPlayer || isLocked) {
        const lbl = isPlayer ? `${match.insignia && match.insignia !== 'none' ? '◆ ' : ''}${tr('hud.you')} · ${u.label}` : `${tr('hud.target')} · ${u.label}`;
        ctx.font = 'bold 11px system-ui';
        const w = Math.ceil(ctx.measureText(lbl).width) + 14;
        const x = Math.max(w / 2 + 4, Math.min(764 - w / 2, bx));
        ctx.fillStyle = '#0e1019eb'; ctx.fillRect(x - w / 2, y - 13, w, 17);
        ctx.strokeStyle = tone; ctx.lineWidth = 1.4; ctx.strokeRect(x - w / 2, y - 13, w, 17);
        ctx.fillStyle = tone; ctx.fillText(lbl, x, y - 1);
        ctx.fillStyle = '#2d2a38'; ctx.fillRect(x - w / 2, y + 5, w, 3);
        ctx.fillStyle = tone; ctx.fillRect(x - w / 2, y + 5, w * ratio, 3);
      } else {
        const barW = 28;
        const x = Math.max(barW / 2 + 4, Math.min(764 - barW / 2, bx));
        ctx.fillStyle = '#0d101ad8'; ctx.fillRect(x - barW / 2, y - 1, barW, 5);
        ctx.strokeStyle = tone; ctx.lineWidth = 0.9; ctx.strokeRect(x - barW / 2, y - 1, barW, 5);
        ctx.fillStyle = tone; ctx.fillRect(x - barW / 2 + 1, y, (barW - 2) * ratio, 3);
        ctx.font = 'bold 9px system-ui'; ctx.fillStyle = tone; ctx.fillText(u.weapon === 'bow' ? '◈' : '▪', x, y - 4);
      }
    }
    ctx.restore();
  }

  function drawMeter(x, y, w, title, hp, shownHp, maxHp, color) {
    ctx.fillStyle = '#11101be8'; ctx.fillRect(x, y, w, 40);
    ctx.strokeStyle = '#8f6e53'; ctx.lineWidth = 1; ctx.strokeRect(x, y, w, 40);
    ctx.textAlign = 'left'; ctx.font = 'bold 13px system-ui'; ctx.fillStyle = '#f4e6cc'; ctx.fillText(title, x + 10, y + 16);
    ctx.textAlign = 'right'; ctx.font = '12px system-ui'; ctx.fillText(`${hp}/${maxHp}`, x + w - 10, y + 16);
    ctx.fillStyle = '#32232f'; ctx.fillRect(x + 10, y + 24, w - 20, 6);
    ctx.fillStyle = '#e8a176'; ctx.fillRect(x + 10, y + 24, ((w - 20) * Math.max(0, shownHp)) / maxHp, 6);
    ctx.fillStyle = color; ctx.fillRect(x + 10, y + 24, ((w - 20) * Math.max(0, hp)) / maxHp, 6);
  }

  function render(g, squad = null, opts = {}) {
    const attract = Boolean(opts.attract);
    const o = getOpts();
    const camMode = attract ? 'classic' : (o.cameraMode ?? 'classic');
    const quiet = Boolean(o.quiet);
    const ambient = quiet ? 0 : g.clock;
    const duel = g.mode === 'duel';
    const depth = Boolean(squad && o.squadDepth !== 'off');
    const photo = duel && o.scenery === 'photo' && photoArena.naturalWidth;
    const optics = duel && o.optics === 'on';
    const parallax = depth && !quiet ? Math.max(-17, Math.min(17, (g.hero.x - 384) * 0.08)) : optics && !quiet ? Math.max(-12, Math.min(12, (g.hero.x - 384) * 0.044)) : 0;
    const fgLift = depth && !quiet ? Math.max(-6, Math.min(6, (g.hero.y - 304) * 0.055)) : 0;

    ctx.setTransform(dprCap, 0, 0, dprCap, 0, 0);
    ctx.fillStyle = '#0b090f';
    ctx.fillRect(0, 0, 768, 512);
    ctx.save();
    const p = CAMERA_PRESETS[camMode] ?? CAMERA_PRESETS.classic;
    ctx.translate(384 * (1 - p.x), 256 * (1 - p.y));
    ctx.scale(p.x, p.y);

    if (photo) ctx.drawImage(photoArena, 0, 0, 768, 512);
    else if (duel) drawArenaGround(ctx, ambient);
    else if (bg.naturalWidth) ctx.drawImage(bg, 0, 0, 768, 512);
    if (duel && !photo && o.relief === 'on' && materials.basalte.naturalWidth) {
      reliefLayer ??= bakeRelief(materials.basalte);
      ctx.save(); ctx.globalAlpha = 0.85 + Math.sin(ambient * 5) * 0.12; ctx.drawImage(reliefLayer, 0, 182, 768, 288); ctx.restore();
    }
    if (optics || depth) ctx.drawImage(opticsLayer, parallax * 0.32 + Math.sin(ambient * 0.64) * 3, 0);
    if (duel) {
      let grad = gradeCache.get(ctx);
      if (!grad) {
        grad = ctx.createRadialGradient(384, 320, 125, 384, 285, 490);
        grad.addColorStop(0, '#06091200'); grad.addColorStop(0.68, '#080d1821'); grad.addColorStop(1, '#05060caa');
        gradeCache.set(ctx, grad);
      }
      ctx.fillStyle = grad; ctx.fillRect(0, 0, 768, 512);
    }
    if (squad) {
      if (squad.variant === 'bridge') {
        ctx.fillStyle = '#091018bb'; ctx.fillRect(108, 185, 544, 93); ctx.fillRect(108, 374, 544, 68);
        ctx.strokeStyle = '#e1cda4'; ctx.beginPath(); ctx.moveTo(108, 278); ctx.lineTo(652, 278); ctx.moveTo(108, 374); ctx.lineTo(652, 374); ctx.stroke();
      } else if (squad.variant === 'pillars') {
        for (const pil of terrainPillars) {
          ellipse(pil.x, pil.y, 29, 15, '#111018ad');
          ctx.fillStyle = '#423b42'; ctx.fillRect(pil.x - 16, pil.y - 52, 32, 50);
          ctx.fillStyle = '#767079'; ctx.fillRect(pil.x - 12, pil.y - 51, 7, 47);
          ellipse(pil.x, pil.y - 52, 16, 8, '#655b65');
        }
      } else if (squad.variant === 'embers') {
        const hz = emberZone(squad.time);
        ellipse(hz.x, hz.y, 61, 61, (squad.time % 12 >= 8 && squad.time % 12 < 10) ? '#bd461a60' : '#79342124');
      }
    }
    if (!attract && g.cryptStage === 1 && g.cryptWon) {
      ellipse(secretSigil.x, secretSigil.y, 17, 8, '#70e1c15e');
      ctx.fillStyle = '#b2f4db'; ctx.font = 'bold 15px system-ui'; ctx.fillText('ᛟ', secretSigil.x - 5, secretSigil.y + 3);
    }

    if (g.hub) {
      const hero = g.hero;
      const activeGate = nearestWorldGate(hero);
      for (const gate of worldGates) {
        const sel = gate === activeGate;
        ellipse(gate.x, gate.y + 7, 28, 10, sel ? '#e9c38065' : '#9473ce40');
        ctx.save(); ctx.strokeStyle = sel ? '#ffe2a1' : '#a889df'; ctx.lineWidth = sel ? 3 : 1.5;
        ctx.beginPath(); ctx.ellipse(gate.x, gate.y - 20, 22, 32, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.textAlign = 'center'; ctx.font = 'bold 13px system-ui'; ctx.fillStyle = '#15111eea'; ctx.fillRect(gate.x - 62, gate.y - 74, 124, 22);
        ctx.fillStyle = sel ? '#ffe2a1' : '#e4d1ff'; ctx.fillText(gate.label, gate.x, gate.y - 58); ctx.restore();
      }
      drawSquadShadows([hero]);
      if (!drawSquadActor(hero, g.clock, true, quiet)) drawActor(hero, false, g, quiet);
      drawArenaForeground(ctx, ambient);
      ctx.restore();
      return { hub: true, activeGate };
    }

    if (depth && squad) drawSquadShadows(squad.fighters);
    const pCount = quiet ? 0 : 14;
    for (let i = 0; i < pCount; i++) {
      ellipse((i * 179 + g.clock * (7 + (i % 4))) % 768, 500 - (i * 87 + g.clock * (12 + (i % 5))) % 500, i % 3 === 0 ? 1.4 : 0.7, 0.8, i % 3 === 0 ? '#ffc673a6' : '#cd835a70');
    }

    const { hero, boss } = g;
    const renderFighters = squad ? (o.interpolatedFighters ?? squad.fighters) : null;
    const partner = o.partner ?? null;
    const effects = squad ? squad.effects : partner ? g.effects.concat(partner.effects) : g.effects;
    const arrows = squad ? squad.shots : partner ? g.arrows.concat(partner.arrows) : g.arrows;

    ctx.save();
    if (!o.playback && o.recoil > 0 && !quiet) ctx.translate(Math.sin(g.clock * 150) * o.recoil, Math.sin(g.clock * 100) * o.recoil * 0.55);
    if (o.ghostOn) {
      if (o.reviewGhost) ellipse(o.reviewGhost.x, o.reviewGhost.y, 13, 6, '#9cd0ed64');
      if (o.reviewMistake) ellipse(o.reviewMistake.x, o.reviewMistake.y, 19, 9, '#f0807869');
    }
    if (hero.weapon === 'bow' && o.bowRangeOn) { ctx.beginPath(); ctx.arc(hero.x, hero.y, 330, 0, Math.PI * 2); ctx.strokeStyle = '#91d5f599'; ctx.lineWidth = 1; ctx.stroke(); }
    if (boss.warning) {
      drawZone(boss.warning, false, o.contrast);
      const tot = boss.warning.duration ?? (boss.warning.kind === 'burst' ? 0.82 : duel ? 0.49 : 0.64);
      drawZone({ ...boss.warning, radius: boss.warning.radius * Math.min(1, Math.max(0, 1 - boss.timer / tot)) }, false, o.contrast);
    }
    for (const ef of effects) {
      if (ef.kind === 'impact') drawZone({ ...ef, radius: ef.radius * Math.max(0.2, 1 - ef.life / 0.24) }, true, o.contrast);
      else if (ef.kind === 'perfect') {
        ctx.beginPath(); ctx.ellipse(ef.x, ef.y, 24 + (1 - ef.life / 0.55) * 32, 12 + (1 - ef.life / 0.55) * 14, 0, 0, Math.PI * 2);
        ctx.strokeStyle = '#aaf3e2'; ctx.lineWidth = (3 * ef.life) / 0.55; ctx.stroke();
      } else if (ef.kind === 'trail') ellipse(ef.x, ef.y, 16, 9, '#b6daed45');
      else if (ef.kind === 'dashWake' && !quiet) {
        const ph = 1 - ef.life / 0.22;
        ctx.save(); ctx.translate(ef.x, ef.y + 1); ctx.rotate(ef.angle * 0.65);
        for (let i = 0; i < 3; i++) { ctx.globalAlpha = (1 - ph) * (0.43 - i * 0.1); ellipse(-i * 10 - ph * 16, 0, 12 + i * 4 + ph * 11, 3 + i * 1.4, '#ceb49566'); }
        ctx.restore();
      }
    }

    const cast = squad ? renderFighters.map((u) => ({ unit: u, hostile: u.team === 1, round: g })) : [{ unit: hero, hostile: false, round: g }, { unit: boss, hostile: true, round: g }];
    if (g.pact && g.coverActor) cast.push({ unit: g.coverActor, hostile: false, round: g });
    else if (partner) cast.push({ unit: partner.hero, hostile: false, round: partner }, { unit: partner.boss, hostile: true, round: partner });
    cast.sort((a, b) => a.unit.y - b.unit.y);
    for (const { unit: u, hostile, round } of cast) {
      if (u.hp <= 0) continue;
      if (!squad || !drawSquadActor(u, round.clock, depth, quiet)) drawActor(u, hostile && !squad, round, quiet);
      if (squad) {
        if (u.pending && u.weapon === 'sword') {
          const ph = 1 - u.pending.wait / weapons.sword.windup;
          const arc = Math.acos(0.62);
          ctx.save(); ctx.globalAlpha = 0.18 + ph * 0.31; ctx.strokeStyle = '#ffc36e'; ctx.lineWidth = 1.5; ctx.setLineDash([5, 5]);
          ctx.beginPath(); ctx.arc(u.x, u.y, weapons.sword.reach, u.pending.angle - arc, u.pending.angle + arc); ctx.stroke(); ctx.restore();
        }
        if (u.parryLeft) drawRibbon(u.x, u.y - 24, u.angle, '#fdf9ea', u.guard === 'shield' ? '#cd9c49' : '#549abb', u.guard === 'shield' ? 1.12 : 0.62, 29, quiet ? 0.43 : 0.72);
        if (u.castPose) {
          const col = spells[u.castKind] ?? spells.arcane;
          const pr = 1 - u.castPose / 0.22;
          const cx = u.x + Math.cos(u.angle) * 21; const cy = u.y - 32 + Math.sin(u.angle) * 13;
          ctx.save(); ctx.globalAlpha = (1 - pr) * (quiet ? 0.46 : 0.78);
          ellipse(cx, cy, 12 + pr * 12, 8 + pr * 8, `${col.color}55`); ellipse(cx, cy, 4, 4, col.core); ctx.restore();
        }
      } else if (u.parryLeft) ellipse(u.x, u.y, 22, 7, u.guard === 'shield' ? '#ffd77aac' : '#7affedac');
    }

    for (const ar of arrows) {
      if (ar.kind) {
        const sp = spells[ar.kind] ?? spells.arcane;
        const hue = ar.reflected ? '#a4ffee' : (squad ? ar.team !== hero.team : ar.hostile) ? '#ff816b' : sp.color;
        ctx.save(); ctx.translate(ar.x, ar.y - 24); ctx.rotate(Math.atan2(ar.dy, ar.dx)); ctx.lineCap = 'round';
        ctx.strokeStyle = `${hue}44`; ctx.lineWidth = 11; ctx.beginPath(); ctx.moveTo(quiet ? -17 : -32, 0); ctx.lineTo(0, 0); ctx.stroke();
        ctx.strokeStyle = hue; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-19, 0); ctx.lineTo(0, 0); ctx.stroke();
        if (ar.kind === 'arcane') panel(ctx, [[-8, 0], [0, -5], [8, 0], [0, 5]], sp.core, hue);
        else { ellipse(0, 0, 8, 6, hue); ellipse(1, 0, 4, 3, sp.core); }
        ctx.restore();
      } else {
        ctx.beginPath(); ctx.moveTo(ar.x, ar.y - 25); ctx.lineTo(ar.x - 19 * ar.dx, ar.y - 25 - 19 * ar.dy);
        ctx.strokeStyle = '#ffe0a1'; ctx.lineWidth = 3; ctx.stroke();
      }
    }

    for (const ef of effects) {
      if (ef.kind === 'spellBlast') {
        const sp = spells[ef.spell] ?? spells.ember;
        const pr = 1 - ef.life / 0.42;
        const r = sp.radius * (0.2 + 0.8 * pr) * (squad ? 0.48 : 1);
        ctx.save(); ctx.globalAlpha = ((1 - pr) ** 2) * (quiet ? 0.52 : 0.85); ctx.strokeStyle = sp.color; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(ef.x, ef.y, r, r * 0.57, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      } else if (ef.kind === 'guardImpact') {
        const pr = 1 - ef.life / 0.32;
        const sh = ef.style === 'shield';
        const tone = sh ? '#e7b752' : ef.style === 'cover' ? '#63dcc8' : '#76c8ff';
        drawRibbon(ef.x, ef.y, ef.angle, '#fffbec', tone, sh ? 1.32 : 0.7, 18 + pr * 24, (1 - pr) * (quiet ? 0.55 : 0.95));
        if (!quiet) drawStreaks(ef.x, ef.y, ef.angle + Math.PI, pr, tone, sh ? 5 : 9);
      } else if (ef.kind === 'slash') {
        const ph = 1 - Math.min(1, ef.life / (squad ? 0.13 : 0.18));
        drawRibbon(ef.x, ef.y - 24, ef.angle + (ph - 0.45) * 0.54, '#fff2cb', '#d39145', 0.69, 57 + ph * 12, (1 - ph) * (quiet ? 0.55 : 0.91));
      } else if (ef.kind === 'hit') {
        if (squad && !ef.primary) continue;
        const pr = 1 - ef.life / (squad ? 0.38 : 0.58);
        if (squad) { if (!quiet) drawStreaks(ef.x, ef.y, ef.angle, pr, ef.source === 'magic' ? '#9fc6ff' : '#ffcf88', 8); }
        else if (!quiet && pr <= 0.55) {
          const tint = ef.source === 'enemy' ? '#ff816c' : ef.source === 'bow' ? '#b1e4fa' : '#ffc171';
          for (let i = 0; i < 8; i++) {
            const a = (i * Math.PI) / 4 + ef.x * 0.009;
            const rad = 9 + pr * (15 + i * 2);
            ellipse(ef.x + Math.cos(a) * rad, ef.y + Math.sin(a) * rad, Math.max(0.25, 2.8 - pr * 2.55), 1, i % 2 ? tint : '#ffedbb');
          }
        }
        const y = ef.y - (quiet ? 0 : (squad ? 11 : 24) * pr);
        const x = ef.x + (squad && !quiet ? Math.cos(ef.angle) * 15 * pr : 0);
        ctx.textAlign = 'center';
        ctx.font = `bold ${squad ? (pr < 0.15 ? 20 : 17) : (pr < 0.15 ? 23 : 20)}px system-ui`;
        ctx.fillStyle = '#170f22'; ctx.fillText(`−${ef.value}`, x + 1, y + 1);
        ctx.fillStyle = ef.source === 'enemy' ? '#ff978b' : ef.source === 'bow' || ef.source === 'riposte' ? '#bceaff' : '#ffe3a4';
        ctx.fillText(`−${ef.value}`, x, y);
      }
    }
    ctx.restore();

    if (duel && !photo) { ctx.save(); ctx.translate(-parallax, fgLift); drawArenaForeground(ctx, ambient); ctx.restore(); }
    else if (!duel && bg.naturalWidth) {
      const edges = [[0, 372], [35, 362], [50, 389], [93, 407], [147, 450], [225, 482], [280, 512]];
      ctx.save(); ctx.beginPath(); ctx.moveTo(...edges[0]); for (let i = 1; i < edges.length; i++) ctx.lineTo(...edges[i]);
      ctx.lineTo(0, 512); ctx.closePath(); ctx.clip(); ctx.drawImage(bg, 0, 0, 768, 512); ctx.restore();
    }
    ctx.restore();

    if (attract) return { attract: true };
    if (squad) {
      drawSquadMarkers({ ...squad, fighters: renderFighters }, camMode);
      return { hub: false, squad: true, fighters: renderFighters };
    }
    if (!o.minimal) {
      drawMeter(16, 14, 218, 'Héros', hero.hp, hero.shownHp, 100, '#75ac93');
      drawMeter(534, 14, 218, duel ? 'Champion' : 'Veilleur', boss.hp, boss.shownHp, boss.maxHp, '#d37972');
    }
    ctx.textAlign = 'center';
    if (hero.riposte > 0) {
      ctx.font = 'bold 13px system-ui'; ctx.fillStyle = '#aaf3e2'; ctx.fillText(tr('hud.riposte'), 384, 68);
      ctx.fillRect(319, 75, (130 * hero.riposte) / RIPOSTE_WINDOW, 3);
    }
    ctx.fillStyle = '#232637'; ctx.fillRect(24, 60, 100, 3);
    ctx.fillStyle = hero.dash ? '#a69ab3' : '#aaf3e2';
    ctx.fillRect(24, 60, 100 * Math.max(0, 1 - hero.dash / DASH_COOLDOWN), 3);
    if (boss.warning) {
      ctx.font = 'bold 13px system-ui'; ctx.fillStyle = '#ffd491';
      ctx.fillText(boss.warning.orb ? 'ORBE · PARE' : boss.warning.charge ? 'CHARGE' : boss.warning.kind === 'burst' ? 'ONDE' : 'TAILLE', 384, 42);
    }
    return { hub: false, squad: false };
  }

  function drawTorchComparison() {
    if (!torchPreviewCanvas || !torchSpriteCanvas) return;
    const o = getOpts();
    const heat = (Number(o.torchHeat) || 0) / 100;
    const angle = ((Number(o.torchAngle) || 0) * Math.PI) / 180;
    const preview = torchPreviewCanvas.getContext('2d');
    const sprite = torchSpriteCanvas.getContext('2d');
    for (const g of [preview, sprite]) { g.fillStyle = '#14121d'; g.fillRect(0, 0, 260, 210); }
    const red = Math.min(255, Math.round(torchRed(2200 + heat * 4800) * 255));
    const cos = Math.cos(angle); const sin = Math.sin(angle);
    const faces = torchFaces.map((f) => {
      let depth = 0;
      const pts = f.points.map(([x, y, z]) => {
        const u = x * cos + z * sin; const v = z * cos - x * sin; depth += v;
        const sc = 360 / (350 - v);
        return [130 + u * sc * 1.43, 107 - (y - v * 0.35) * sc * 1.38];
      });
      const [nx, nz] = f.normal;
      const facing = nz * cos - nx * sin;
      const lit = Math.max(0, (nx * cos + nz * sin) * -0.6 + facing * 0.6);
      const rim = sampleFresnel(Math.abs(facing));
      const c = f.color === 'flame' ? [red, 117 + heat * 116 + lit * 25, 40 + heat * 160]
        : f.color === 'metal' ? [53 + lit * 113 + rim * 44, 47 + lit * 76 + rim * 30, 55 + lit * 48 + rim * 24]
          : [42 + lit * 75, 26 + lit * 42, 25 + lit * 26];
      return { pts, depth, fill: `rgb(${c.map(Math.round).join(',')})` };
    });
    faces.sort((a, b) => a.depth - b.depth);
    for (const { pts, fill } of faces) panel(preview, pts, fill);
    sprite.save(); sprite.translate(130, 143); sprite.scale(3.05, 3.05); drawTorch(sprite, 0, 0, 1.5, 1, materials.ambre); sprite.restore();
  }

  return {
    syncDpr,
    getDprCap: () => dprCap,
    unprojectPoint,
    render,
    drawTorchComparison,
    squadArt,
  };
}
