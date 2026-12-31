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
import { drawQteOverlay } from '../story/qte-engine.mjs';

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

const BRAZIERS_BACK = [[134, 182], [634, 182]];
const BRAZIERS_FORE = [[91, 429], [677, 429]];
const OVERDRIVE_GOLD = '#ffd97a';
const OVERDRIVE_ROSE = '#ff6e9c';

function makeGlowSprite(r, g, b, size = 128) {
  if (typeof document === 'undefined') return null;
  try {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g2 = c.getContext('2d');
    if (!g2) return null;
    const half = size / 2;
    const grad = g2.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, `rgba(${r},${g},${b},1)`);
    grad.addColorStop(0.22, `rgba(${r},${g},${b},0.62)`);
    grad.addColorStop(0.5, `rgba(${r},${g},${b},0.22)`);
    grad.addColorStop(0.78, `rgba(${r},${g},${b},0.05)`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    g2.fillStyle = grad;
    g2.fillRect(0, 0, size, size);
    return c;
  } catch {
    return null;
  }
}

function drawGlowSprite(c, sprite, x, y, rx, ry, alpha) {
  if (!sprite || alpha <= 0.004) return;
  const prev = c.globalAlpha;
  c.globalAlpha = prev * Math.min(1, alpha);
  c.drawImage(sprite, x - rx, y - ry, rx * 2, ry * 2);
  c.globalAlpha = prev;
}

function drawGlowDot(c, x, y, rx, ry, color, alpha) {
  if (alpha <= 0.004) return;
  const prev = c.globalAlpha;
  c.globalAlpha = prev * Math.min(1, alpha);
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
  c.globalAlpha = prev;
}

function traceDiamondProgress(c, cx, cy, r, progress) {
  const p = Math.max(0, Math.min(1, progress));
  if (p <= 0.002) return;
  const pts = [
    [cx, cy - r],
    [cx + r, cy],
    [cx, cy + r],
    [cx - r, cy],
    [cx, cy - r],
  ];
  let rem = p * 4;
  c.beginPath();
  c.moveTo(pts[0][0], pts[0][1]);
  for (let i = 0; i < 4 && rem > 0; i++) {
    const t = Math.min(1, rem);
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    c.lineTo(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
    rem -= 1;
  }
  c.stroke();
}

export function createArenaRenderer({
  canvas,
  torchSpriteCanvas = null,
  torchPreviewCanvas = null,
  assetBase = './assets',
  getSkinImage = () => null,
  getOpts = () => ({}),
  getJuice = () => null,
  getQte = () => null,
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
  const glows = {
    amber: makeGlowSprite(255, 168, 86),
    gold: makeGlowSprite(255, 222, 128),
    violet: makeGlowSprite(166, 122, 255),
    cyan: makeGlowSprite(118, 232, 224),
    crimson: makeGlowSprite(255, 92, 108),
    white: makeGlowSprite(255, 248, 232),
  };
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
    ctx.textAlign = 'left'; ctx.font = 'bold 12px system-ui'; ctx.fillStyle = '#f4e6cc'; ctx.fillText(title, x + 10, y + 16, w - 74);
    ctx.textAlign = 'right'; ctx.font = '12px system-ui'; ctx.fillText(`${hp}/${maxHp}`, x + w - 10, y + 16);
    ctx.fillStyle = '#32232f'; ctx.fillRect(x + 10, y + 24, w - 20, 6);
    ctx.fillStyle = '#e8a176'; ctx.fillRect(x + 10, y + 24, ((w - 20) * Math.max(0, shownHp)) / maxHp, 6);
    ctx.fillStyle = color; ctx.fillRect(x + 10, y + 24, ((w - 20) * Math.max(0, hp)) / maxHp, 6);
  }

  function pickGlowSprite(color) {
    const s = String(color || '').toLowerCase();
    if (s.includes('7ce') || s.includes('aaf') || s.includes('8ae') || s.includes('4fd') || s.includes('a8f') || s.includes('a4f') || s.includes('63d') || s.includes('9fc')) return glows.cyan;
    if (s.includes('ff6') || s.includes('ff8') || s.includes('ff9') || s.includes('d37') || s.includes('ed4') || s.includes('bd4') || s.includes('ff3')) return glows.crimson;
    if (s.includes('ba8') || s.includes('a88') || s.includes('947') || s.includes('e3b') || s.includes('cbc')) return glows.violet;
    if (s.includes('fff')) return glows.white;
    if (s.includes('ffd') || s.includes('ffe')) return glows.gold;
    return glows.amber;
  }

  function drawVolumetricTorches(c, time, list, photo, quiet, power = 1) {
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < list.length; i++) {
      const [x, y] = list[i];
      const flick = quiet ? 1 : 0.88 + 0.12 * Math.sin(time * 5.3 + i * 2.1) * (0.65 + 0.35 * Math.cos(time * 12.7 + i * 1.3));
      const baseAlpha = (photo ? 0.24 : 0.34) * flick * power;
      // Warm stone floor bounce pool
      drawGlowSprite(c, glows.amber, x, y + 22, 96, 30, baseAlpha * 0.85);
      // Soft upward volumetric torch cone
      drawGlowSprite(c, glows.amber, x, y - 28, 48, 72, baseAlpha * 0.55);
      // Crisp hot flame halo
      drawGlowSprite(c, glows.gold, x, y - 8, 28, 30, baseAlpha * 0.65);
      if (photo) {
        // Subtle animated flame core twinkle over photo braziers when not quiet
        const lift = quiet ? 0 : Math.sin(time * 7.2 + i) * 2.5;
        drawGlowDot(c, x, y - 10 - lift * 0.4, 5.5, 9 + lift * 0.4, '#ffd796', 0.22 * flick);
      }
    }
    c.restore();
  }

  function drawDepthMotes(c, time, foreground, intensity, overdriveActive, quiet) {
    if (quiet) return;
    const count = foreground ? 10 : 20;
    const boost = 1 + intensity * 0.45 + (overdriveActive ? 0.45 : 0);
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < count; i++) {
      const seed = foreground ? 53 + i * 19 : i * 29;
      const spd = foreground ? (18 + (i % 4) * 8) : (8 + (i % 5) * 3.5);
      const drift = Math.sin(time * (foreground ? 1.4 : 0.8) + seed) * (foreground ? 26 : 14);
      const rawX = (seed * 67.3 + time * (foreground ? 16 : 6) * (i % 2 ? 1 : -0.6) + drift) % 810;
      const x = rawX < -20 ? rawX + 810 : rawX;
      const y = 526 - ((seed * 41.7 + time * spd) % 540);
      const pulse = 0.62 + 0.38 * Math.sin(time * (2.6 + (i % 3)) + seed);
      const isHot = overdriveActive && i % 3 === 0;
      if (foreground) {
        const r = (2.4 + (i % 3) * 1.4) * (0.9 + intensity * 0.2);
        drawGlowSprite(c, isHot ? glows.gold : glows.amber, x, y, r * 3.2, r * 3.2, 0.28 * pulse * boost);
        drawGlowDot(c, x, y, r * 0.72, r * 0.72, isHot ? '#fff3c4' : '#ffcf88', 0.58 * pulse);
      } else {
        const r = i % 3 === 0 ? 1.6 : 0.9;
        drawGlowDot(c, x, y, r, r * 0.9, i % 4 === 0 ? '#ffd79b' : '#cf885e', 0.28 * pulse * boost);
      }
    }
    c.restore();
  }

  function drawDecals(c, decals, time, quiet) {
    if (!decals || !decals.length) return;
    c.save();
    for (let i = 0; i < decals.length; i++) {
      const d = decals[i];
      if (!d || d.life <= 0) continue;
      const lifeRatio = Math.max(0, Math.min(1, d.life / Math.max(0.001, d.maxLife || 1)));
      const rx = Math.max(6, d.radius || 24);
      const ry = rx * 0.52;
      if (d.kind === 'rune') {
        const hot = d.hotColor || d.color || '#aaf3e2';
        c.globalCompositeOperation = 'lighter';
        c.globalAlpha = lifeRatio * (quiet ? 0.32 : 0.52);
        c.strokeStyle = d.color || '#68d7c8';
        c.lineWidth = 1.6;
        c.beginPath(); c.ellipse(d.x, d.y, rx, ry, 0, 0, Math.PI * 2); c.stroke();
        c.strokeStyle = hot;
        c.lineWidth = 1;
        c.beginPath(); c.ellipse(d.x, d.y, rx * 0.76, ry * 0.76, 0, 0, Math.PI * 2); c.stroke();
        // Engraved inner octagram / diamond ticks
        const spin = quiet ? 0 : time * 0.25 + (d.x * 0.01);
        c.beginPath();
        for (let k = 0; k < 4; k++) {
          const a = spin + (k * Math.PI) / 2;
          const x0 = d.x + Math.cos(a) * rx * 0.72;
          const y0 = d.y + Math.sin(a) * ry * 0.72;
          if (k === 0) c.moveTo(x0, y0);
          else c.lineTo(x0, y0);
        }
        c.closePath();
        c.stroke();
        for (let k = 0; k < 8; k++) {
          const a = spin + (k * Math.PI) / 4;
          c.beginPath();
          c.moveTo(d.x + Math.cos(a) * rx * 0.82, d.y + Math.sin(a) * ry * 0.82);
          c.lineTo(d.x + Math.cos(a) * rx * 0.99, d.y + Math.sin(a) * ry * 0.99);
          c.stroke();
        }
        drawGlowSprite(c, pickGlowSprite(hot), d.x, d.y, rx * 0.85, ry * 0.85, lifeRatio * 0.22);
        c.globalCompositeOperation = 'source-over';
      } else {
        // 'scorch' or 'crater'
        const isCrater = d.kind === 'crater';
        const hot = d.hotColor || (isCrater ? '#ff7d40' : '#ffa152');
        c.globalCompositeOperation = 'source-over';
        c.globalAlpha = lifeRatio * (isCrater ? 0.62 : 0.44);
        c.fillStyle = '#09070e';
        c.beginPath(); c.ellipse(d.x, d.y, rx, ry, 0, 0, Math.PI * 2); c.fill();
        // Deterministic cracks radiating from crater center
        const spokes = isCrater ? 7 : 5;
        const seed = (d.x * 0.13 + d.y * 0.07);
        c.strokeStyle = '#0c0812';
        c.lineWidth = isCrater ? 2.1 : 1.4;
        c.beginPath();
        for (let s = 0; s < spokes; s++) {
          const a = seed + (s * Math.PI * 2) / spokes + Math.sin(seed + s * 3.1) * 0.28;
          const len = 0.62 + (s % 3) * 0.19;
          const mx = d.x + Math.cos(a + 0.14) * rx * len * 0.55;
          const my = d.y + Math.sin(a + 0.14) * ry * len * 0.55;
          c.moveTo(d.x + Math.cos(a) * rx * 0.14, d.y + Math.sin(a) * ry * 0.14);
          c.lineTo(mx, my);
          c.lineTo(d.x + Math.cos(a) * rx * len, d.y + Math.sin(a) * ry * len);
        }
        c.stroke();
        // Cooling ember core & glowing crack veins
        const cool = Math.max(0, lifeRatio - 0.12) / 0.88;
        if (cool > 0.02) {
          const pulse = quiet ? 1 : 0.78 + 0.22 * Math.sin(time * 5.2 + seed);
          c.globalCompositeOperation = 'lighter';
          drawGlowSprite(c, glows.amber, d.x, d.y, rx * (isCrater ? 0.78 : 0.56), ry * (isCrater ? 0.78 : 0.56), cool * (isCrater ? 0.52 : 0.28) * pulse);
          c.globalAlpha = cool * (isCrater ? 0.55 : 0.34) * pulse;
          c.strokeStyle = hot;
          c.lineWidth = isCrater ? 1.25 : 0.9;
          c.beginPath();
          for (let s = 0; s < spokes; s++) {
            const a = seed + (s * Math.PI * 2) / spokes + Math.sin(seed + s * 3.1) * 0.28;
            const len = 0.42 + (s % 2) * 0.22;
            c.moveTo(d.x + Math.cos(a) * rx * 0.1, d.y + Math.sin(a) * ry * 0.1);
            c.lineTo(d.x + Math.cos(a + 0.14) * rx * len * 0.6, d.y + Math.sin(a + 0.14) * ry * len * 0.6);
          }
          c.stroke();
          c.globalCompositeOperation = 'source-over';
        }
      }
    }
    c.restore();
  }

  function drawAfterimages(c, afterimages) {
    if (!afterimages || !afterimages.length) return;
    c.save();
    for (let i = 0; i < afterimages.length; i++) {
      const a = afterimages[i];
      if (!a || a.life <= 0) continue;
      const ratio = Math.max(0, Math.min(1, a.life / Math.max(0.001, a.maxLife || 0.25)));
      const s = 0.78 + (a.y - 190) / 1080;
      const facing = a.facing < 0 ? -1 : 1;
      const col = a.color || (a.team === 1 ? '#ff8e7a' : '#7ce8db');
      c.save();
      c.translate(a.x, a.y);
      c.scale(facing * s, s);
      // Tapered cloak/warrior silhouette echo
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = ratio * 0.24;
      c.fillStyle = col;
      c.beginPath();
      c.moveTo(-18, -4);
      c.lineTo(-14, -44);
      c.lineTo(-5, -56);
      c.lineTo(6, -54);
      c.lineTo(13, -38);
      c.lineTo(16, -6);
      c.lineTo(4, -2);
      c.lineTo(-6, -10);
      c.closePath();
      c.fill();
      // Additive sharp rim edge + phantom head
      c.globalCompositeOperation = 'lighter';
      c.globalAlpha = ratio * 0.42;
      c.strokeStyle = col;
      c.lineWidth = 1.6;
      c.stroke();
      c.beginPath();
      c.ellipse(2, -59, 6.2, 7.6, 0, 0, Math.PI * 2);
      c.fillStyle = col;
      c.fill();
      if (a.weapon === 'bow') {
        c.beginPath();
        c.arc(11, -34, 15, -1.05, 1.05);
        c.stroke();
      } else {
        c.beginPath();
        c.moveTo(10, -34);
        c.lineTo(31, -46);
        c.stroke();
      }
      c.restore();
    }
    c.restore();
  }

  function drawRunicCircle(c, x, y, color, core, phase, time, quiet) {
    const r = 28 + phase * 12;
    const ry = r * 0.48;
    const spin = quiet ? 0 : time * 2.8;
    c.save();
    c.globalCompositeOperation = 'lighter';
    drawGlowSprite(c, pickGlowSprite(color), x, y, r * 1.15, ry * 1.25, (1 - phase * 0.5) * 0.36);
    c.globalAlpha = (1 - phase * 0.45) * (quiet ? 0.5 : 0.78);
    c.strokeStyle = color;
    c.lineWidth = 1.5;
    c.beginPath(); c.ellipse(x, y, r, ry, 0, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = core;
    c.lineWidth = 0.9;
    c.beginPath(); c.ellipse(x, y, r * 0.74, ry * 0.74, 0, 0, Math.PI * 2); c.stroke();
    // Counter-rotating rune polygon
    c.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = spin + (i * Math.PI) / 3;
      const px = x + Math.cos(a) * r * 0.74;
      const py = y + Math.sin(a) * ry * 0.74;
      if (i === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    }
    c.closePath();
    c.stroke();
    // Radial ticks
    c.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = -spin * 1.2 + (i * Math.PI) / 3;
      c.moveTo(x + Math.cos(a) * r * 0.76, y + Math.sin(a) * ry * 0.76);
      c.lineTo(x + Math.cos(a) * r * 1.02, y + Math.sin(a) * ry * 1.02);
    }
    c.stroke();
    c.restore();
  }

  function drawOverdriveAura(c, u, time, quiet) {
    const s = 0.8 + (u.y - 190) / 960;
    const pulse = quiet ? 1 : 0.84 + 0.16 * Math.sin(time * 9.4);
    c.save();
    c.globalCompositeOperation = 'lighter';
    // Ground golden/rose flame pool
    drawGlowSprite(c, glows.gold, u.x, u.y + 1, 56 * s * pulse, 18 * s, 0.42);
    drawGlowSprite(c, glows.crimson, u.x, u.y - 30 * s, 44 * s * pulse, 50 * s * pulse, 0.24);
    // Spinning golden solar halo behind torso
    c.translate(u.x, u.y - 32 * s);
    c.scale(s, s);
    const spin = quiet ? 0 : time * 2.1;
    c.globalAlpha = 0.55 * pulse;
    c.strokeStyle = OVERDRIVE_GOLD;
    c.lineWidth = 2;
    c.beginPath(); c.arc(0, 0, 29, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = OVERDRIVE_ROSE;
    c.lineWidth = 1.1;
    c.beginPath(); c.arc(0, 0, 34, 0, Math.PI * 2); c.stroke();
    // Rising halo rays
    c.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = spin + (i * Math.PI) / 4;
      const len = i % 2 === 0 ? 41 : 34;
      c.moveTo(Math.cos(a) * 28, Math.sin(a) * 28);
      c.lineTo(Math.cos(a) * len, Math.sin(a) * len);
    }
    c.strokeStyle = '#fff3c4';
    c.lineWidth = 1.4;
    c.stroke();
    // Rising flame wisps around shoulders
    if (!quiet) {
      for (let i = 0; i < 5; i++) {
        const ph = (time * 2.4 + i * 0.2) % 1;
        const fx = Math.sin(i * 2.1 + time * 4) * 18;
        const fy = 26 - ph * 68;
        drawGlowDot(c, fx, fy, (1 - ph) * 3.8 + 0.8, (1 - ph) * 7 + 1.4, i % 2 ? OVERDRIVE_GOLD : OVERDRIVE_ROSE, (1 - ph) * 0.55);
      }
    }
    c.restore();
  }

  function drawDynamicLightPools(c, arrows, cast, playerUnit, juice, squad, heroTeam, quiet) {
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < arrows.length; i++) {
      const ar = arrows[i];
      if (!ar || !ar.kind) continue;
      const sp = spells[ar.kind] ?? spells.arcane;
      const hue = ar.reflected ? '#a4ffee' : (squad ? ar.team !== heroTeam : ar.hostile) ? '#ff816b' : sp.color;
      const spr = pickGlowSprite(hue);
      drawGlowSprite(c, spr, ar.x, ar.y + 1, 34, 13, quiet ? 0.22 : 0.34);
      drawGlowSprite(c, spr, ar.x, ar.y - 24, 22, 18, quiet ? 0.24 : 0.36);
    }
    for (let i = 0; i < cast.length; i++) {
      const u = cast[i].unit;
      if (!u || u.hp <= 0 || !u.castPose) continue;
      const sp = spells[u.castKind] ?? spells.arcane;
      drawGlowSprite(c, pickGlowSprite(sp.color), u.x, u.y + 1, 46, 17, 0.3);
    }
    if (juice?.overdriveActive && playerUnit && playerUnit.hp > 0) {
      drawGlowSprite(c, glows.gold, playerUnit.x, playerUnit.y + 2, 72, 24, quiet ? 0.22 : 0.34);
    }
    c.restore();
  }

  function drawJuiceSlashes(c, slashes, quiet) {
    if (!slashes || !slashes.length) return;
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < slashes.length; i++) {
      const s = slashes[i];
      if (!s || s.life <= 0) continue;
      const p = 1 - Math.max(0, Math.min(1, s.life / Math.max(0.001, s.maxLife || 0.2)));
      const fade = (1 - p) * (1 - p * 0.45);
      const radius = (s.radius || 58) + p * 12;
      const arc = s.arc || 1.35;
      const dir = s.dir || 1;
      const sweep = s.angle + dir * (p - 0.45) * 0.52;
      const thick = (s.weapon === 'bow' ? 7 : 15) * (1 - p * 0.48);
      const aStart = sweep - arc * 0.5;
      const aEnd = sweep + arc * 0.5;
      const steps = 10;
      const col = s.color || '#ffbe6b';
      const core = s.core || '#fff7df';
      c.save();
      c.translate(s.x, s.y - 24);
      // Tapered crescent blade smear polygon
      c.beginPath();
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const a = aStart + (aEnd - aStart) * t;
        const rOut = radius + Math.sin(t * Math.PI) * thick * 0.35;
        if (k === 0) c.moveTo(Math.cos(a) * rOut, Math.sin(a) * rOut);
        else c.lineTo(Math.cos(a) * rOut, Math.sin(a) * rOut);
      }
      for (let k = steps; k >= 0; k--) {
        const t = k / steps;
        const a = aStart + (aEnd - aStart) * t;
        const widthFactor = dir > 0 ? Math.sin(Math.pow(t, 0.72) * Math.PI) : Math.sin(Math.pow(1 - t, 0.72) * Math.PI);
        const rIn = Math.max(8, radius - thick * widthFactor);
        c.lineTo(Math.cos(a) * rIn, Math.sin(a) * rIn);
      }
      c.closePath();
      c.globalAlpha = fade * (quiet ? 0.34 : 0.48);
      c.fillStyle = col;
      c.fill();
      // Crisp hot ivory leading arc edge
      c.globalAlpha = fade * (quiet ? 0.55 : 0.92);
      c.strokeStyle = core;
      c.lineCap = 'round';
      c.lineWidth = Math.max(1.2, (1 - p) * 3.1);
      c.beginPath();
      c.arc(0, 0, radius + thick * 0.14, aStart + arc * 0.12, aEnd - arc * 0.04);
      c.stroke();
      // Outer bloom stroke (no shadowBlur!)
      if (!quiet) {
        c.globalAlpha = fade * 0.32;
        c.strokeStyle = col;
        c.lineWidth = Math.max(3, (1 - p) * 9);
        c.beginPath();
        c.arc(0, 0, radius, aStart, aEnd);
        c.stroke();
      }
      c.restore();
    }
    c.restore();
  }

  function drawJuiceShockwaves(c, shockwaves) {
    if (!shockwaves || !shockwaves.length) return;
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < shockwaves.length; i++) {
      const sw = shockwaves[i];
      if (!sw || sw.life <= 0) continue;
      const ratio = Math.max(0, Math.min(1, sw.life / Math.max(0.001, sw.maxLife || 0.35)));
      const rx = Math.max(4, sw.rx || ((1 - ratio) * (sw.maxR || 64)));
      const ry = rx * 0.55;
      const w = Math.max(0.8, (sw.width || 3) * ratio);
      const col = sw.color || '#ffd97a';
      c.globalAlpha = ratio * 0.34;
      c.strokeStyle = col;
      c.lineWidth = w * 2.6;
      c.beginPath(); c.ellipse(sw.x, sw.y, rx, ry, 0, 0, Math.PI * 2); c.stroke();
      c.globalAlpha = ratio * 0.9;
      c.strokeStyle = '#fff5da';
      c.lineWidth = w * 0.95;
      c.beginPath(); c.ellipse(sw.x, sw.y, rx, ry, 0, 0, Math.PI * 2); c.stroke();
      if (sw.ring && rx > 18) {
        c.globalAlpha = ratio * 0.45;
        c.strokeStyle = col;
        c.lineWidth = Math.max(0.7, w * 0.65);
        c.beginPath(); c.ellipse(sw.x, sw.y, rx * 0.72, ry * 0.72, 0, 0, Math.PI * 2); c.stroke();
      }
    }
    c.restore();
  }

  function drawJuiceParticles(c, particles, quiet) {
    if (!particles || !particles.length) return;
    c.save();
    // Pass 1: ground micro-shadows under airborne sparks/embers
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#090610';
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (!p || p.life <= 0 || p.z <= 6 || p.kind === 'smoke') continue;
      const lifeR = Math.max(0, Math.min(1, p.life / Math.max(0.001, p.maxLife || 0.4)));
      const sz = Math.max(1, (p.size || 2) * (1 - Math.min(0.65, p.z / 120)));
      c.globalAlpha = lifeR * 0.28;
      c.beginPath(); c.ellipse(p.x, p.y + 2, sz * 1.4, sz * 0.55, 0, 0, Math.PI * 2); c.fill();
    }
    // Pass 2: soft smoke puffs
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (!p || p.life <= 0 || p.kind !== 'smoke') continue;
      const lifeR = Math.max(0, Math.min(1, p.life / Math.max(0.001, p.maxLife || 0.6)));
      const grow = 1 + (1 - lifeR) * 1.45;
      const r = (p.size || 5) * grow;
      c.globalAlpha = lifeR * 0.26;
      c.fillStyle = p.color || '#3c3044';
      c.beginPath(); c.ellipse(p.x, p.y - (p.z || 0), r, r * 0.72, 0, 0, Math.PI * 2); c.fill();
    }
    // Pass 3: additive sparks, embers, soul pearls & mini-rings
    c.globalCompositeOperation = 'lighter';
    c.lineCap = 'round';
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (!p || p.life <= 0 || p.kind === 'smoke') continue;
      const lifeR = Math.max(0, Math.min(1, p.life / Math.max(0.001, p.maxLife || 0.4)));
      const py = p.y - (p.z || 0);
      const sz = Math.max(0.8, p.size || 2);
      const col = p.color || '#ffbe6b';
      if (p.kind === 'soul') {
        drawGlowDot(c, p.x, py, sz * 2.4, sz * 2.4, col, lifeR * 0.28);
        drawGlowDot(c, p.x, py, sz * 1.05, sz * 1.05, p.core || '#fffaf0', lifeR * 0.9);
      } else if (p.kind === 'ring') {
        const rr = sz * (1 + (1 - lifeR) * 2.6);
        c.globalAlpha = lifeR * 0.65;
        c.strokeStyle = col;
        c.lineWidth = Math.max(0.8, 1.8 * lifeR);
        c.beginPath(); c.ellipse(p.x, py, rr, rr * 0.56, 0, 0, Math.PI * 2); c.stroke();
      } else {
        // Elongated velocity-aligned spark/ember streak with hot core (no shadowBlur!)
        const dvx = p.vx || 0;
        const dvy = (p.vy || 0) - (p.vz || 0);
        const speed = Math.hypot(dvx, dvy);
        const len = quiet ? Math.min(4, sz * 1.6) : Math.max(sz * 2.2, Math.min(24, speed * 0.055));
        const ux = speed > 1 ? dvx / speed : 1;
        const uy = speed > 1 ? dvy / speed : 0;
        const tx = p.x - ux * len;
        const ty = py - uy * len;
        c.globalAlpha = lifeR * 0.48;
        c.strokeStyle = col;
        c.lineWidth = sz * 2.1;
        c.beginPath(); c.moveTo(tx, ty); c.lineTo(p.x, py); c.stroke();
        c.globalAlpha = lifeR * 0.95;
        c.strokeStyle = p.core || '#fff6de';
        c.lineWidth = Math.max(0.9, sz * 0.85);
        c.beginPath(); c.moveTo(p.x - ux * len * 0.52, py - uy * len * 0.52); c.lineTo(p.x, py); c.stroke();
      }
    }
    c.restore();
  }

  function drawSoulOrbs(c, soulOrbs, time, quiet) {
    if (!soulOrbs || !soulOrbs.length) return;
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.lineCap = 'round';
    for (let i = 0; i < soulOrbs.length; i++) {
      const orb = soulOrbs[i];
      if (!orb || orb.life <= 0) continue;
      const ratio = Math.max(0, Math.min(1, orb.life / Math.max(0.001, orb.maxLife || 0.7)));
      const col = orb.color || '#a8f0e4';
      const spr = pickGlowSprite(col);
      const vx = orb.vx || 0;
      const vy = orb.vy || 0;
      const pulse = quiet ? 1 : 0.85 + 0.15 * Math.sin(time * 14 + i);
      // Trailing essence wisp ribbon
      c.globalAlpha = ratio * 0.36;
      c.strokeStyle = col;
      c.lineWidth = 6.5;
      c.beginPath();
      c.moveTo(orb.x - vx * 0.085, orb.y - 24 - vy * 0.085);
      c.lineTo(orb.x - vx * 0.03, orb.y - 24 - vy * 0.03);
      c.lineTo(orb.x, orb.y - 24);
      c.stroke();
      c.globalAlpha = ratio * 0.85;
      c.strokeStyle = '#fff9ee';
      c.lineWidth = 2.1;
      c.beginPath();
      c.moveTo(orb.x - vx * 0.045, orb.y - 24 - vy * 0.045);
      c.lineTo(orb.x, orb.y - 24);
      c.stroke();
      drawGlowSprite(c, spr, orb.x, orb.y - 24, 18 * pulse, 18 * pulse, ratio * 0.65);
      drawGlowDot(c, orb.x, orb.y - 24, 4.2 * pulse, 4.2 * pulse, '#fffdf5', ratio * 0.96);
    }
    c.restore();
  }

  function drawPostFX(c, juice, time, quiet) {
    if (!juice) return;
    c.save();
    // Low-HP crimson heartbeat vignette (calm static hint if quiet, pulsing otherwise)
    const lowHp = Math.max(0, Math.min(1, juice.lowHpPulse || 0));
    if (lowHp > 0.02) {
      const beat = quiet ? 0.5 : 0.55 + 0.45 * Math.pow(0.5 + 0.5 * Math.sin(time * 6.4), 2);
      const v = c.createRadialGradient(384, 256, 175, 384, 256, 470);
      v.addColorStop(0, 'rgba(180,12,28,0)');
      v.addColorStop(0.7, `rgba(160,12,30,${(lowHp * 0.14 * beat).toFixed(3)})`);
      v.addColorStop(1, `rgba(210,18,40,${(lowHp * 0.42 * beat).toFixed(3)})`);
      c.fillStyle = v;
      c.fillRect(0, 0, 768, 512);
    }
    if (quiet) { c.restore(); return; }

    // Brief high-contrast radial impact flash
    const flash = Math.max(0, Math.min(1, juice.impactFlash || 0));
    if (flash > 0.01) {
      c.globalCompositeOperation = 'lighter';
      c.globalAlpha = flash * 0.28;
      c.fillStyle = juice.flashColor || '#fff2d6';
      c.fillRect(0, 0, 768, 512);
      c.globalCompositeOperation = 'source-over';
    }

    // Crisp edge-only cyan/crimson chromatic fringe
    const chroma = Math.max(0, Math.min(1, juice.chroma || 0));
    if (chroma > 0.05) {
      c.globalCompositeOperation = 'lighter';
      const w = 14 + chroma * 28;
      const gL = c.createLinearGradient(0, 0, w, 0);
      gL.addColorStop(0, `rgba(56,242,255,${(chroma * 0.34).toFixed(3)})`);
      gL.addColorStop(1, 'rgba(56,242,255,0)');
      c.fillStyle = gL;
      c.fillRect(0, 0, w, 512);
      const gR = c.createLinearGradient(768, 0, 768 - w, 0);
      gR.addColorStop(0, `rgba(255,61,110,${(chroma * 0.34).toFixed(3)})`);
      gR.addColorStop(1, 'rgba(255,61,110,0)');
      c.fillStyle = gR;
      c.fillRect(768 - w, 0, w, 512);
      c.globalCompositeOperation = 'source-over';
    }

    // Radial edge-only anime speed lines (center stays crystal clear!)
    const sl = Math.max(0, Math.min(1, juice.speedLines || 0));
    if (sl > 0.04) {
      c.globalCompositeOperation = 'lighter';
      const lines = 28;
      const phase = time * 19;
      for (let i = 0; i < lines; i++) {
        const a = (i * Math.PI * 2) / lines + Math.sin(phase * 0.35 + i * 2.7) * 0.06;
        const jitter = 0.5 + 0.5 * Math.sin(phase + i * 4.3);
        if (jitter < 0.28) continue;
        const rx0 = 290 + (1 - sl) * 45 + jitter * 58;
        const ry0 = 195 + (1 - sl) * 32 + jitter * 36;
        const rx1 = 495;
        const ry1 = 355;
        c.globalAlpha = sl * jitter * 0.34;
        c.strokeStyle = i % 5 === 0 ? '#ffe7a0' : '#f4fbff';
        c.lineWidth = i % 3 === 0 ? 2.2 : 1.1;
        c.beginPath();
        c.moveTo(384 + Math.cos(a) * rx0, 256 + Math.sin(a) * ry0);
        c.lineTo(384 + Math.cos(a) * rx1, 256 + Math.sin(a) * ry1);
        c.stroke();
      }
      c.globalCompositeOperation = 'source-over';
    }

    // Smooth black cinematic letterbox bars (max 28px)
    const lb = Math.max(0, Math.min(1, juice.letterbox || 0));
    if (lb > 0.02) {
      const h = Math.min(28, 28 * lb);
      c.fillStyle = '#06050a';
      c.fillRect(0, 0, 768, h);
      c.fillRect(0, 512 - h, 768, h);
      c.fillStyle = `rgba(218,176,108,${(lb * 0.55).toFixed(3)})`;
      c.fillRect(0, h - 1, 768, 1);
      c.fillRect(0, 512 - h, 768, 1);
    }
    c.restore();
  }

  function drawStyleCrest(c, juice, time, quiet) {
    if (!juice) return;
    const combo = juice.combo || 0;
    const stylePoints = juice.stylePoints || 0;
    const od = Math.max(0, Math.min(1, juice.overdrive || 0));
    const odActive = Boolean(juice.overdriveActive);
    if (combo < 1 && stylePoints <= 0 && !odActive) return;
    const rank = juice.styleRank ?? { id: 'D', label: 'CENDRE', color: '#9c9288', glow: '#6a625c', index: 0 };
    const cx = 706;
    const cy = 86;
    const r = 23;
    const pop = quiet ? 0 : Math.min(0.45, juice.rankPop || 0);
    const scale = 1 + pop * 0.42;

    c.save();
    // Subtle outer glow behind diamond
    c.globalCompositeOperation = 'lighter';
    drawGlowSprite(c, pickGlowSprite(rank.glow || rank.color), cx, cy, 42 * scale, 42 * scale, (rank.index >= 4 || odActive) ? 0.42 : 0.24);
    c.globalCompositeOperation = 'source-over';

    c.translate(cx, cy);
    c.scale(scale, scale);
    // Obsidian diamond body
    c.beginPath();
    c.moveTo(0, -r); c.lineTo(r, 0); c.lineTo(0, r); c.lineTo(-r, 0); c.closePath();
    c.fillStyle = '#0d0b14eb';
    c.fill();
    c.strokeStyle = '#5c4738';
    c.lineWidth = 2.6;
    c.stroke();
    // Inner engraved bevel diamond
    const ri = r - 4.5;
    c.beginPath();
    c.moveTo(0, -ri); c.lineTo(ri, 0); c.lineTo(0, ri); c.lineTo(-ri, 0); c.closePath();
    c.strokeStyle = rank.color;
    c.lineWidth = 0.85;
    c.globalAlpha = 0.45;
    c.stroke();
    c.globalAlpha = 1;
    // Progress track & glowing clockwise progress arc around diamond perimeter
    c.strokeStyle = '#251e2c';
    c.lineWidth = 2.4;
    traceDiamondProgress(c, 0, 0, r + 2, 1);
    c.strokeStyle = rank.color;
    c.lineWidth = 2.6;
    traceDiamondProgress(c, 0, 0, r + 2, odActive ? 1 : (juice.styleNextProgress || 0));
    if (!quiet && (rank.index >= 4 || odActive)) {
      c.globalCompositeOperation = 'lighter';
      c.strokeStyle = rank.glow || rank.color;
      c.lineWidth = 4.6;
      c.globalAlpha = 0.35 + 0.15 * Math.sin(time * 7);
      traceDiamondProgress(c, 0, 0, r + 2, odActive ? 1 : (juice.styleNextProgress || 0));
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = 1;
    }
    // Engraved Rank Letter
    const fSize = rank.id.length >= 3 ? 13 : rank.id.length === 2 ? 16 : 20;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `900 ${fSize}px system-ui`;
    c.fillStyle = '#09070f';
    c.fillText(rank.id, 1, 2);
    c.fillStyle = rank.color;
    c.fillText(rank.id, 0, 1);
    c.restore();

    // Tier label pill
    c.save();
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = 'bold 9px system-ui';
    const lbl = rank.label || 'CENDRE';
    const pw = Math.max(52, Math.ceil(c.measureText(lbl).width) + 12);
    c.fillStyle = '#0d0b14dc';
    c.fillRect(cx - pw / 2, cy + 28, pw, 13);
    c.strokeStyle = rank.color;
    c.lineWidth = 0.9;
    c.strokeRect(cx - pw / 2, cy + 28, pw, 13);
    c.fillStyle = rank.color;
    c.fillText(lbl, cx, cy + 35);

    // Spring-bouncing Nx HIT counter
    let nextY = cy + 51;
    if (combo >= 2) {
      const cPop = quiet ? 0 : Math.min(0.5, juice.comboPop || 0);
      const cScale = 1 + cPop * 0.45;
      c.save();
      c.translate(cx, nextY);
      c.scale(cScale, cScale);
      c.font = '900 13px system-ui';
      const txt = `${combo}× HIT`;
      c.lineWidth = 3.2;
      c.lineJoin = 'round';
      c.strokeStyle = '#09070f';
      c.strokeText(txt, 0, 0);
      c.fillStyle = combo >= 8 ? '#fff3c4' : '#ffe29a';
      c.fillText(txt, 0, 0);
      c.restore();
      nextY += 13;
    }

    // Slim flaming Overdrive bar
    if (od > 0.02 || odActive) {
      const bw = 62;
      const bh = 5;
      const bx = cx - bw / 2;
      const by = nextY - 2;
      c.fillStyle = '#140f1ce8';
      c.fillRect(bx, by, bw, bh);
      const fillRatio = odActive ? Math.max(0.05, od) : od;
      const gr = c.createLinearGradient(bx, 0, bx + bw, 0);
      if (odActive) {
        gr.addColorStop(0, '#ff9d3b');
        gr.addColorStop(0.5, '#fff3c4');
        gr.addColorStop(1, OVERDRIVE_ROSE);
      } else {
        gr.addColorStop(0, '#b8682c');
        gr.addColorStop(1, OVERDRIVE_GOLD);
      }
      c.fillStyle = gr;
      c.fillRect(bx, by, bw * fillRatio, bh);
      c.strokeStyle = odActive ? '#fff3c4' : '#9c7852';
      c.lineWidth = odActive ? 1.2 : 0.9;
      c.strokeRect(bx, by, bw, bh);
    }
    c.restore();
  }

  function drawCallouts(c, callouts, quiet) {
    if (!callouts || !callouts.length) return;
    c.save();
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    for (let i = 0; i < callouts.length; i++) {
      const co = callouts[i];
      if (!co || co.life <= 0 || !co.text) continue;
      const maxL = Math.max(0.001, co.maxLife || 1);
      const lifeR = Math.max(0, Math.min(1, co.life / maxL));
      const p = 1 - lifeR;
      const pop = quiet ? 1 : (p < 0.14 ? 0.65 + (p / 0.14) * 0.55 : p < 0.28 ? 1.2 - ((p - 0.14) / 0.14) * 0.2 : 1);
      const scale = (co.scale || 1) * pop;
      const alpha = lifeR < 0.25 ? lifeR / 0.25 : 1;
      const x = Math.max(92, Math.min(676, co.x));
      const y = Math.max(58, Math.min(454, co.y));
      const col = co.color || '#ffd97a';
      c.save();
      c.translate(x, y);
      c.scale(scale, scale);
      c.globalAlpha = alpha;
      c.font = '900 17px system-ui';
      if (!quiet) {
        // Subtle glow backing without shadowBlur
        c.globalCompositeOperation = 'lighter';
        c.globalAlpha = alpha * 0.28;
        c.strokeStyle = col;
        c.lineWidth = 7;
        c.strokeText(co.text, 0, 0);
        c.globalCompositeOperation = 'source-over';
        c.globalAlpha = alpha;
      }
      c.lineWidth = 4;
      c.strokeStyle = '#0c0814';
      c.strokeText(co.text, 0, 0);
      c.fillStyle = col;
      c.fillText(co.text, 0, 0);
      if (co.sub) {
        c.font = 'bold 10px system-ui';
        c.lineWidth = 2.8;
        c.strokeStyle = '#0c0814';
        c.strokeText(co.sub, 0, 15);
        c.fillStyle = '#f6ebd5';
        c.fillText(co.sub, 0, 15);
      }
      c.restore();
    }
    c.restore();
  }

  function render(g, squad = null, opts = {}) {
    const attract = Boolean(opts.attract);
    const o = getOpts();
    const juice = getJuice?.() ?? null;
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
    const useJuiceCam = Boolean(juice && !quiet && !o.playback && !attract);
    const jZoom = useJuiceCam ? Math.max(1, Math.min(1.12, juice.zoom || 1)) : 1;
    const jSx = useJuiceCam ? (juice.shakeX || 0) : 0;
    const jSy = useJuiceCam ? (juice.shakeY || 0) : 0;
    const jSr = useJuiceCam ? (juice.shakeRot || 0) : 0;
    ctx.translate(384 + jSx, 256 + jSy);
    if (jSr) ctx.rotate(jSr);
    ctx.scale(p.x * jZoom, p.y * jZoom);
    ctx.translate(-384, -256);

    if (photo) ctx.drawImage(photoArena, 0, 0, 768, 512);
    else if (duel) drawArenaGround(ctx, ambient);
    else if (bg.naturalWidth) ctx.drawImage(bg, 0, 0, 768, 512);
    if (duel && !photo && o.relief === 'on' && materials.basalte.naturalWidth) {
      reliefLayer ??= bakeRelief(materials.basalte);
      ctx.save(); ctx.globalAlpha = 0.85 + Math.sin(ambient * 5) * 0.12; ctx.drawImage(reliefLayer, 0, 182, 768, 288); ctx.restore();
    }
    if (duel) {
      drawVolumetricTorches(ctx, ambient, BRAZIERS_BACK, photo, quiet, 1);
      if (!photo) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        drawGlowSprite(ctx, glows.violet, 384, 134, 62, 78, quiet ? 0.16 : 0.22 + Math.sin(ambient * 1.9) * 0.05);
        ctx.restore();
      }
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
      drawVolumetricTorches(ctx, ambient, BRAZIERS_FORE, false, quiet, 0.85);
      ctx.restore();
      return { hub: true, activeGate };
    }

    // Ground decals under shadows and fighters
    if (juice?.decals?.length) drawDecals(ctx, juice.decals, ambient, quiet);

    if (depth && squad) drawSquadShadows(squad.fighters);
    // Depth-layered background ember/ash motes
    drawDepthMotes(ctx, ambient, false, juice?.intensity || 0, Boolean(juice?.overdriveActive), quiet);

    const { hero, boss } = g;
    const renderFighters = squad ? (o.interpolatedFighters ?? squad.fighters) : null;
    const partner = o.partner ?? null;
    const effects = squad ? squad.effects : partner ? g.effects.concat(partner.effects) : g.effects;
    const arrows = squad ? squad.shots : partner ? g.arrows.concat(partner.arrows) : g.arrows;
    const playerUnit = squad ? (renderFighters.find((u) => u.label === (squad.view ?? 'J1')) ?? hero) : hero;
    const heroTeam = playerUnit?.team ?? hero?.team ?? 0;

    ctx.save();
    if (!o.playback && o.recoil > 0 && !quiet && !useJuiceCam) ctx.translate(Math.sin(g.clock * 150) * o.recoil, Math.sin(g.clock * 100) * o.recoil * 0.55);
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

    // Dynamic moving ground light pools under projectiles, casters & Overdrive player
    drawDynamicLightPools(ctx, arrows, cast, playerUnit, juice, Boolean(squad), heroTeam, quiet);
    // Dash afterimages behind active fighters
    if (juice?.afterimages?.length) drawAfterimages(ctx, juice.afterimages);

    for (const { unit: u, hostile, round } of cast) {
      if (u.hp <= 0) continue;
      // Rotating runic floor seal under casting units
      if (u.castPose > 0) {
        const sp = spells[u.castKind] ?? spells.arcane;
        drawRunicCircle(ctx, u.x, u.y + 1, sp.color, sp.core, 1 - u.castPose / 0.22, ambient, quiet);
      }
      // Golden flaming Overdrive aura behind the player
      if (juice?.overdriveActive && u === playerUnit) {
        drawOverdriveAura(ctx, u, ambient, quiet);
      }
      // Subtle brief impact aura/flash ring behind flinching units (keeps silhouettes sharp!)
      if (!quiet && (u.flinch || 0) > 0.06) {
        const fl = Math.min(1, (u.flinch - 0.06) / 0.12);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        drawGlowSprite(ctx, glows.gold, u.x, u.y - 34, 34, 38, fl * 0.36);
        ctx.globalAlpha = fl * 0.42;
        ctx.strokeStyle = '#fff5d6';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(u.x, u.y - 34, 24 + (1 - fl) * 14, 28 + (1 - fl) * 10, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      if ((!squad && hostile) || !drawSquadActor(u, round.clock, depth || !squad, quiet)) drawActor(u, hostile && !squad, round, quiet);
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
        const hue = ar.reflected ? '#a4ffee' : (squad ? ar.team !== heroTeam : ar.hostile) ? '#ff816b' : sp.color;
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

    // Juice combat VFX layers: shockwaves, swept blade smears, 2.5D sparks & soul orbs
    if (juice) {
      if (juice.shockwaves?.length) drawJuiceShockwaves(ctx, juice.shockwaves);
      if (juice.slashes?.length) drawJuiceSlashes(ctx, juice.slashes, quiet);
      if (juice.particles?.length) drawJuiceParticles(ctx, juice.particles, quiet);
      if (juice.soulOrbs?.length) drawSoulOrbs(ctx, juice.soulOrbs, ambient, quiet);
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

    // Depth-layered foreground drifting bokeh sparks
    drawDepthMotes(ctx, ambient, true, juice?.intensity || 0, Boolean(juice?.overdriveActive), quiet);

    if (duel && !photo) { ctx.save(); ctx.translate(-parallax, fgLift); drawArenaForeground(ctx, ambient); drawVolumetricTorches(ctx, ambient, BRAZIERS_FORE, false, quiet, 0.9); ctx.restore(); }
    else if (duel && photo) { drawVolumetricTorches(ctx, ambient, BRAZIERS_FORE, true, quiet, 0.65); }
    else if (!duel && bg.naturalWidth) {
      const edges = [[0, 372], [35, 362], [50, 389], [93, 407], [147, 450], [225, 482], [280, 512]];
      ctx.save(); ctx.beginPath(); ctx.moveTo(...edges[0]); for (let i = 1; i < edges.length; i++) ctx.lineTo(...edges[i]);
      ctx.lineTo(0, 512); ctx.closePath(); ctx.clip(); ctx.drawImage(bg, 0, 0, 768, 512); ctx.restore();
    }
    ctx.restore();

    // Screen-space Post-FX pass (respects quiet!)
    if (juice && !attract) drawPostFX(ctx, juice, ambient, quiet);
    const qteState = attract ? null : (getQte?.() ?? null);
    if (qteState?.active) drawQteOverlay(ctx, qteState, quiet);

    if (attract) return { attract: true };
    if (squad) {
      drawSquadMarkers({ ...squad, fighters: renderFighters }, camMode);
      if (juice && !o.minimal) {
        if (juice.callouts?.length) drawCallouts(ctx, juice.callouts, quiet);
        drawStyleCrest(ctx, juice, ambient, quiet);
      }
      return { hub: false, squad: true, fighters: renderFighters };
    }
    if (!o.minimal) {
      drawMeter(16, 44, 218, 'Héros', hero.hp, hero.shownHp, 100, '#75ac93');
      const bm = boss.monster;
      drawMeter(534, 44, 218, bm ? bm.name : (duel ? 'Champion' : 'Veilleur'), boss.hp, boss.shownHp, boss.maxHp, bm?.visual?.color ?? '#d37972');
      if (bm?.jpName) {
        ctx.save(); ctx.textAlign = 'right'; ctx.font = '600 10px system-ui'; ctx.fillStyle = '#e7cfa0d9';
        ctx.fillText(bm.jpName, 746, 97); ctx.restore();
      }
      if (juice) {
        if (juice.callouts?.length) drawCallouts(ctx, juice.callouts, quiet);
        drawStyleCrest(ctx, juice, ambient, quiet);
      }
    }
    ctx.textAlign = 'center';
    if (hero.riposte > 0) {
      ctx.font = 'bold 13px system-ui'; ctx.fillStyle = '#aaf3e2'; ctx.fillText(tr('hud.riposte'), 384, 68);
      ctx.fillRect(319, 75, (130 * hero.riposte) / RIPOSTE_WINDOW, 3);
    }
    ctx.fillStyle = '#232637'; ctx.fillRect(24, 90, 100, 3);
    ctx.fillStyle = hero.dash ? '#a69ab3' : '#aaf3e2';
    ctx.fillRect(24, 90, 100 * Math.max(0, 1 - hero.dash / DASH_COOLDOWN), 3);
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
