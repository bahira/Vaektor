// Photorealistic Rainy-Night Tokyo / West-City Destructible Metropolis
// for Goku SSJ4 vs Bio-Mech 96J Colossus — 100% deterministic at any timeline t in [0, 16].
// Zero CDN. Writes all 528 city/traffic/crowd/droplet/prop twists directly into the caller's
// single zero-alloc vaektor.wasm expBatch buffer (total 655 SE(3) transforms/frame!).

import * as THREE from 'three';

export const CITY_COUNTS = Object.freeze({
  chunks: 224,
  vehicles: 48,
  citizens: 96,
  droplets: 96,
  props: 64,
});
export const CITY_TOTAL_SLOTS =
  CITY_COUNTS.chunks + CITY_COUNTS.vehicles + CITY_COUNTS.citizens + CITY_COUNTS.droplets + CITY_COUNTS.props; // 528

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

// Lightweight zero-import BufferGeometry merger (normalizes to non-indexed pos/norm/uv)
function mergeSimpleGeos(geos) {
  const expanded = geos.map((src) => {
    const g = src.index ? src.toNonIndexed() : src.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      const n = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    }
    return g;
  });
  let totalVerts = 0;
  for (const g of expanded) totalVerts += g.attributes.position.count;
  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);
  let off3 = 0, off2 = 0;
  for (const g of expanded) {
    pos.set(g.attributes.position.array, off3);
    norm.set(g.attributes.normal.array, off3);
    uv.set(g.attributes.uv.array, off2);
    off3 += g.attributes.position.array.length;
    off2 += g.attributes.uv.array.length;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

// ---------------------------------------------------------------------------
// 1. Procedural PBR Textures (Zero CDN)
// ---------------------------------------------------------------------------

// 1024x1024 wet urban asphalt intersection: aggregate, tire tracks, chipped crosswalks, curbs, grates
function makeRoadTexture() {
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const rng = mulberry32(9901);

  // Dark wet bitumen base
  g.fillStyle = '#0e1017';
  g.fillRect(0, 0, S, S);

  // Subtle macro moisture patches
  for (let i = 0; i < 42; i++) {
    const x = rng() * S, y = rng() * S, r = 65 + rng() * 140;
    const grd = g.createRadialGradient(x, y, 8, x, y, r);
    const dark = rng() > 0.45;
    grd.addColorStop(0, dark ? 'rgba(6,8,14,0.46)' : 'rgba(26,30,42,0.28)');
    grd.addColorStop(1, 'rgba(14,16,23,0)');
    g.fillStyle = grd;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Multi-scale mineral aggregate grain
  for (let i = 0; i < 24000; i++) {
    const x = (rng() * S) | 0;
    const y = (rng() * S) | 0;
    const v = 10 + ((rng() * 24) | 0);
    g.fillStyle = `rgb(${v},${v + 1},${v + 4})`;
    g.fillRect(x, y, rng() > 0.7 ? 2 : 1, rng() > 0.7 ? 2 : 1);
  }

  // Subtle worn tire track polishing strips in lanes
  g.fillStyle = 'rgba(22,25,34,0.26)';
  for (const lane of [215, 315, 705, 805]) {
    g.fillRect(lane - 16, 0, 14, S);
    g.fillRect(lane + 18, 0, 14, S);
    g.fillRect(0, lane - 16, S, 14);
    g.fillRect(0, lane + 18, S, 14);
  }

  // Concrete tiled sidewalks on outer borders
  g.fillStyle = '#1e212b';
  g.fillRect(0, 0, 96, S);
  g.fillRect(S - 96, 0, 96, S);
  g.fillRect(0, 0, S, 96);
  g.fillRect(0, S - 96, S, 96);

  // Sidewalk paving slab joints
  g.strokeStyle = 'rgba(8,10,15,0.65)';
  g.lineWidth = 2;
  for (let p = 0; p < S; p += 48) {
    g.beginPath(); g.moveTo(0, p); g.lineTo(96, p); g.stroke();
    g.beginPath(); g.moveTo(S - 96, p); g.lineTo(S, p); g.stroke();
    g.beginPath(); g.moveTo(p, 0); g.lineTo(p, 96); g.stroke();
    g.beginPath(); g.moveTo(p, S - 96); g.lineTo(p, S); g.stroke();
  }
  for (const q of [48, S - 48]) {
    g.beginPath(); g.moveTo(q, 0); g.lineTo(q, S); g.stroke();
    g.beginPath(); g.moveTo(0, q); g.lineTo(S, q); g.stroke();
  }

  // Tactile yellow warning strips near crosswalk corners (Tokyo style!)
  g.fillStyle = 'rgba(176,142,38,0.52)';
  g.fillRect(82, 108, 6, 100);
  g.fillRect(S - 88, 108, 6, 100);
  g.fillRect(82, S - 208, 6, 100);
  g.fillRect(S - 88, S - 208, 6, 100);

  // Beveled stone curbs
  g.fillStyle = '#3a3f4e';
  g.fillRect(92, 0, 7, S);
  g.fillRect(S - 99, 0, 7, S);
  g.fillRect(0, 92, S, 7);
  g.fillRect(0, S - 99, S, 7);

  // Double amber center lines (weathered)
  g.fillStyle = 'rgba(184,132,32,0.82)';
  g.fillRect(498, 0, 8, S);
  g.fillRect(518, 0, 8, S);
  g.fillRect(0, 498, S, 8);
  g.fillRect(0, 518, S, 8);

  // Dashed white lane dividers
  g.fillStyle = 'rgba(212,218,230,0.58)';
  for (let p = 128; p < S - 128; p += 76) {
    g.fillRect(292, p, 7, 36);
    g.fillRect(725, p, 7, 36);
    g.fillRect(p, 292, 36, 7);
    g.fillRect(p, 725, 36, 7);
  }

  // Weathered zebra crosswalk bars
  for (let p = 120; p < S - 120; p += 52) {
    g.fillStyle = `rgba(218,224,235,${0.56 + rng() * 0.16})`;
    g.fillRect(p, 114, 24, 58);
    g.fillRect(p, S - 172, 24, 58);
    g.fillRect(114, p, 58, 24);
    g.fillRect(S - 172, p, 58, 24);
  }

  // Scuffing/wear chips over lane paint
  for (let i = 0; i < 600; i++) {
    g.fillStyle = 'rgba(14,16,23,0.45)';
    g.fillRect(rng() * S, rng() * S, 2 + rng() * 6, 2 + rng() * 4);
  }

  // Drainage grates & iron manhole covers
  g.fillStyle = '#191d24';
  g.strokeStyle = '#383e4b';
  g.lineWidth = 3;
  for (const [mx, my] of [[240, 240], [784, 784]]) {
    g.beginPath(); g.arc(mx, my, 18, 0, Math.PI * 2); g.fill(); g.stroke();
    g.strokeStyle = '#292f3b';
    g.lineWidth = 1.5;
    g.beginPath(); g.arc(mx, my, 12, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = '#383e4b';
  }
  g.fillStyle = '#0c0e14';
  for (const gy of [180, 512, 840]) {
    g.fillRect(102, gy - 16, 12, 32);
    g.fillRect(S - 114, gy - 16, 12, 32);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 1024x1024 Shinjuku / West-City glass-and-concrete curtain wall PBR set (albedo + emissive + roughness + bump)
function makeGlassTowerPBR(rng) {
  const S = 1024;
  const cAlb = document.createElement('canvas'); cAlb.width = cAlb.height = S;
  const cEmi = document.createElement('canvas'); cEmi.width = cEmi.height = S;
  const cRgh = document.createElement('canvas'); cRgh.width = cRgh.height = S;
  const cBmp = document.createElement('canvas'); cBmp.width = cBmp.height = S;
  const gA = cAlb.getContext('2d');
  const gE = cEmi.getContext('2d');
  const gR = cRgh.getContext('2d');
  const gB = cBmp.getContext('2d');

  // Dark anodized aluminum frame / concrete spandrels
  gA.fillStyle = '#181c26'; gA.fillRect(0, 0, S, S);
  gE.fillStyle = '#000000'; gE.fillRect(0, 0, S, S);
  gR.fillStyle = '#d4d4d4'; gR.fillRect(0, 0, S, S); // matte concrete/frame
  gB.fillStyle = '#e0e0e0'; gB.fillRect(0, 0, S, S); // raised mullions/spandrels

  const cols = 12;
  const rows = 20;
  const cw = S / cols;
  const rh = S / rows;

  for (let r = 0; r < rows; r++) {
    // Structural concrete spandrel band every floor
    gA.fillStyle = r % 5 === 0 ? '#262b38' : '#1b202b';
    gA.fillRect(0, r * rh, S, rh * 0.28);
    // Floor occupancy realism: some whole office floors lit, others dark
    const floorLitProb = rng() < 0.24 ? 0.08 : (0.34 + rng() * 0.42);
    const floorWarmth = rng();

    for (let col = 0; col < cols; col++) {
      const px = col * cw + 6;
      const py = r * rh + rh * 0.30;
      const pw = cw - 12;
      const ph = rh * 0.62;

      // Glass pane base (cool reflective night glass)
      gA.fillStyle = '#0d1420';
      gA.fillRect(px, py, pw, ph);
      // Very glossy glass roughness (dark = smooth mirror!)
      gR.fillStyle = '#1a1a1a';
      gR.fillRect(px, py, pw, ph);
      // Recessed window pane depth in bump map
      gB.fillStyle = '#383838';
      gB.fillRect(px, py, pw, ph);

      // Subtle vertical interior mullion split
      gA.fillStyle = '#161b26';
      gA.fillRect(px + pw * 0.5 - 1, py, 2, ph);
      gB.fillStyle = '#a0a0a0';
      gB.fillRect(px + pw * 0.5 - 1, py, 2, ph);

      if (rng() < floorLitProb) {
        const hue = rng();
        let rr, gg, bb;
        // Realistic Tokyo office color temperatures (NO neon rainbow confetti!)
        if (floorWarmth < 0.55 || hue < 0.52) {
          // 2700K-3200K warm amber tungsten / residential
          rr = 255; gg = 198 + ((rng() * 34) | 0); bb = 128 + ((rng() * 36) | 0);
        } else if (hue < 0.88) {
          // 4000K-5200K cool office fluorescent / soft white
          rr = 212 + ((rng() * 28) | 0); gg = 228 + ((rng() * 20) | 0); bb = 248;
        } else if (hue < 0.96) {
          // Subtle muted cyan monitor glow
          rr = 110; gg = 198; bb = 225;
        } else {
          // Rare warm coral accent room
          rr = 225; gg = 118; bb = 132;
        }
        const br = 0.28 + rng() * 0.52;
        // Top-to-bottom interior ceiling light gradient
        const grd = gE.createLinearGradient(px, py, px, py + ph);
        grd.addColorStop(0, `rgba(${rr},${gg},${bb},${(br * 1.1).toFixed(2)})`);
        grd.addColorStop(0.65, `rgba(${rr},${gg},${bb},${(br * 0.72).toFixed(2)})`);
        grd.addColorStop(1, `rgba(${(rr * 0.45) | 0},${(gg * 0.42) | 0},${(bb * 0.48) | 0},${(br * 0.38).toFixed(2)})`);
        gE.fillStyle = grd;
        gE.fillRect(px + 1, py + 1, pw - 2, ph - 2);

        gA.fillStyle = `rgba(${rr},${gg},${bb},${(br * 0.45).toFixed(2)})`;
        gA.fillRect(px + 1, py + 1, pw - 2, ph - 2);

        // Interior venetian blinds / desk silhouette lines
        if (rng() > 0.45) {
          gE.fillStyle = 'rgba(8,10,16,0.42)';
          const bh = ph * (0.28 + rng() * 0.35);
          gE.fillRect(px + 1, py + 1, pw - 2, bh);
        }
        if (rng() > 0.55) {
          gE.fillStyle = 'rgba(6,8,14,0.58)';
          gE.fillRect(px + 1, py + ph * 0.78, pw * (0.3 + rng() * 0.5), ph * 0.22);
        }
      }
    }
  }

  const mkTex = (canvas, isColor) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return {
    map: mkTex(cAlb, true),
    emissiveMap: mkTex(cEmi, true),
    roughnessMap: mkTex(cRgh, false),
    bumpMap: mkTex(cBmp, false),
  };
}

// 512x512 fractured reinforced-concrete + rebar/glass debris PBR set
function makeConcreteChunkPBR() {
  const S = 512;
  const cAlb = document.createElement('canvas'); cAlb.width = cAlb.height = S;
  const cBmp = document.createElement('canvas'); cBmp.width = cBmp.height = S;
  const gA = cAlb.getContext('2d');
  const gB = cBmp.getContext('2d');
  const rng = mulberry32(4407);

  gA.fillStyle = '#4a4d54'; gA.fillRect(0, 0, S, S);
  gB.fillStyle = '#808080'; gB.fillRect(0, 0, S, S);
  for (let i = 0; i < 6500; i++) {
    const x = rng() * S, y = rng() * S, sz = 1 + rng() * 4;
    const v = 42 + ((rng() * 68) | 0);
    gA.fillStyle = `rgba(${v},${v},${v + 4},0.52)`;
    gA.fillRect(x, y, sz, sz);
    const bv = 60 + ((rng() * 140) | 0);
    gB.fillStyle = `rgba(${bv},${bv},${bv},0.45)`;
    gB.fillRect(x, y, sz, sz);
  }
  // Structural seam + dark fracture cracks
  gA.strokeStyle = 'rgba(20,22,28,0.78)';
  gB.strokeStyle = 'rgba(18,18,18,0.85)';
  for (let k = 0; k < 14; k++) {
    gA.lineWidth = gB.lineWidth = 1.5 + rng() * 3.0;
    let x = rng() * S, y = rng() * S;
    gA.beginPath(); gB.beginPath(); gA.moveTo(x, y); gB.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += (rng() - 0.5) * 90; y += (rng() - 0.5) * 90;
      gA.lineTo(x, y); gB.lineTo(x, y);
    }
    gA.stroke(); gB.stroke();
  }
  // Formwork panel grid line
  gA.strokeStyle = 'rgba(32,34,40,0.45)';
  gA.lineWidth = 3;
  gA.strokeRect(4, 4, S - 8, S - 8);
  gA.beginPath(); gA.moveTo(0, S / 2); gA.lineTo(S, S / 2); gA.stroke();
  gA.beginPath(); gA.moveTo(S / 2, 0); gA.lineTo(S / 2, S); gA.stroke();

  const map = new THREE.CanvasTexture(cAlb); map.colorSpace = THREE.SRGBColorSpace;
  const bumpMap = new THREE.CanvasTexture(cBmp);
  return { map, bumpMap };
}

// Crisp Tokyo bilingual illuminated signage (steel-framed realistic billboards)
function makeBillboardTexture(label, sub, fg, bg) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const g = c.getContext('2d');
  // Subtle dark brushed backing gradient
  const bgGrd = g.createLinearGradient(0, 0, 0, 192);
  bgGrd.addColorStop(0, bg);
  bgGrd.addColorStop(1, '#07090e');
  g.fillStyle = bgGrd;
  g.fillRect(0, 0, 512, 192);
  // Subtle scanline glass sheen
  g.fillStyle = 'rgba(255,255,255,0.035)';
  for (let y = 0; y < 192; y += 6) g.fillRect(0, y, 512, 2);
  g.strokeStyle = fg;
  g.lineWidth = 6;
  g.strokeRect(8, 8, 496, 176);
  g.shadowColor = fg;
  g.shadowBlur = 12;
  g.fillStyle = fg;
  g.font = '800 58px system-ui, -apple-system, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label, 256, 76);
  g.shadowBlur = 0;
  g.fillStyle = '#dde4f0';
  g.font = '600 24px ui-monospace, SFMono-Regular, Menlo, monospace';
  g.fillText(sub, 256, 138);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Soft procedural billowing smoke puff texture
function makeSmokeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 128, 128);
  const blobs = [
    [64, 64, 52, 0.44],
    [42, 54, 34, 0.30],
    [82, 56, 36, 0.28],
    [60, 42, 32, 0.25],
    [70, 82, 34, 0.24],
  ];
  for (const [bx, by, br, ba] of blobs) {
    const grd = g.createRadialGradient(bx, by, 4, bx, by, br);
    grd.addColorStop(0, `rgba(185,176,184,${ba})`);
    grd.addColorStop(0.5, `rgba(82,74,86,${ba * 0.52})`);
    grd.addColorStop(1, 'rgba(22,18,26,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
  }
  return new THREE.CanvasTexture(c);
}

// Glossy arterial blood, anime battle scratches & emerald coolant splatter
function makeWoundTexture(kind = 'cheek') {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 128, 128);
  g.lineCap = 'round';
  if (kind === 'cheek') {
    // Classic FighterZ crimson battle scratches + thin dark blood trickle
    g.strokeStyle = 'rgba(155, 10, 24, 0.96)';
    g.lineWidth = 7;
    g.beginPath(); g.moveTo(22, 40); g.lineTo(106, 62); g.stroke();
    g.lineWidth = 5;
    g.beginPath(); g.moveTo(30, 62); g.lineTo(96, 78); g.stroke();
    g.strokeStyle = 'rgba(58, 4, 10, 0.92)';
    g.lineWidth = 4;
    g.beginPath(); g.moveTo(46, 72); g.lineTo(42, 112); g.stroke();
  } else if (kind === 'scuff') {
    g.strokeStyle = 'rgba(32, 14, 16, 0.85)';
    for (let i = 0; i < 6; i++) {
      g.lineWidth = 4 + (i % 2) * 2;
      const y = 26 + i * 15;
      g.beginPath(); g.moveTo(18 + (i % 3) * 8, y); g.lineTo(108 - (i % 2) * 14, y - 10); g.stroke();
    }
    g.strokeStyle = 'rgba(138, 10, 24, 0.88)';
    g.lineWidth = 5;
    g.beginPath(); g.moveTo(28, 44); g.lineTo(96, 74); g.stroke();
  } else if (kind === 'blood') {
    // Realistic glossy dark arterial blood pool with directional streaks (no pastel pink!)
    const rng = mulberry32(8111);
    const grd = g.createRadialGradient(64, 64, 4, 64, 64, 38);
    grd.addColorStop(0.0, 'rgba(38, 2, 5, 0.96)');
    grd.addColorStop(0.55, 'rgba(98, 6, 14, 0.92)');
    grd.addColorStop(1.0, 'rgba(128, 10, 18, 0.0)');
    g.fillStyle = grd;
    g.beginPath(); g.arc(64, 64, 38, 0, Math.PI * 2); g.fill();
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2 + (rng() - 0.5) * 0.25;
      const d0 = 16 + rng() * 14;
      const d1 = d0 + 14 + rng() * 28;
      g.strokeStyle = `rgba(${72 + ((rng() * 48) | 0)}, 4, 12, ${0.72 + rng() * 0.24})`;
      g.lineWidth = 2 + rng() * 6;
      g.beginPath();
      g.moveTo(64 + Math.cos(ang) * d0, 64 + Math.sin(ang) * d0);
      g.lineTo(64 + Math.cos(ang) * d1, 64 + Math.sin(ang) * d1);
      g.stroke();
      g.fillStyle = 'rgba(78, 5, 12, 0.88)';
      g.beginPath();
      g.arc(64 + Math.cos(ang) * (d1 + 3), 64 + Math.sin(ang) * (d1 + 3), 1.5 + rng() * 3.5, 0, Math.PI * 2);
      g.fill();
    }
  } else {
    // Glowing emerald reactor coolant splatter
    const rng = mulberry32(8222);
    const grd = g.createRadialGradient(64, 64, 3, 64, 64, 38);
    grd.addColorStop(0.0, 'rgba(180, 255, 225, 0.92)');
    grd.addColorStop(0.45, 'rgba(0, 210, 138, 0.85)');
    grd.addColorStop(1.0, 'rgba(0, 120, 80, 0.0)');
    g.fillStyle = grd;
    g.beginPath(); g.arc(64, 64, 38, 0, Math.PI * 2); g.fill();
    for (let i = 0; i < 14; i++) {
      const ang = rng() * Math.PI * 2;
      const dist = 24 + rng() * 30;
      g.fillStyle = 'rgba(0, 228, 152, 0.78)';
      g.beginPath(); g.arc(64 + Math.cos(ang) * dist, 64 + Math.sin(ang) * dist, 2.5 + rng() * 6, 0, Math.PI * 2); g.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Compute camera-safe building zone: KEEP x in [2.2, 22.0] and z in [-8.5, +9.5] CLEAR!
function isSightlineClear(x, z) {
  return x > 2.2 && x < 22.0 && z > -8.5 && z < 9.5;
}

// Sculpted sedan/SUV chassis using beveled ExtrudeGeometry aligned along +Z
function makeCarBodyGeometry() {
  const s = new THREE.Shape();
  // Side profile (x -> forward Z, y -> height Y)
  s.moveTo(-0.74, 0.02);
  s.lineTo(-0.76, 0.24); // rear bumper
  s.lineTo(-0.58, 0.30); // trunk deck
  s.lineTo(-0.34, 0.50); // rear fastback glass slope
  s.lineTo(0.14, 0.50);  // roof line
  s.lineTo(0.36, 0.29);  // raked windshield base
  s.lineTo(0.70, 0.24);  // sloped hood
  s.lineTo(0.76, 0.08);  // front nose
  s.lineTo(0.72, 0.02);  // lower chin splitter
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.60,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  // Rotate so shape +X points along +Z (vehicle forward) and center width on X=0
  geo.translate(0, 0, -0.30);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

// Separate wrap-around tinted cabin greenhouse
function makeCarCabinGeometry() {
  const s = new THREE.Shape();
  s.moveTo(-0.50, 0.30);
  s.lineTo(-0.31, 0.49);
  s.lineTo(0.12, 0.49);
  s.lineTo(0.34, 0.295);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.56,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.015,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -0.28);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

// Single merged 4-wheel + alloy rim BufferGeometry (all 192 tires in 1 draw call!)
function makeCarWheelsGeometry() {
  const parts = [];
  for (const wx of [-0.31, 0.31]) {
    for (const wz of [-0.46, 0.46]) {
      const tire = new THREE.CylinderGeometry(0.135, 0.135, 0.085, 12);
      tire.rotateZ(Math.PI / 2);
      tire.translate(wx, 0.06, wz);
      parts.push(tire);
    }
  }
  return mergeSimpleGeos(parts);
}

// Articulated realistic urban citizen meshes (total height ~1.72 m, NO bowling pins!)
function makeCitizenPartsGeometries() {
  // Two-leg trousers + shoes
  const legL = new THREE.CylinderGeometry(0.058, 0.044, 0.66, 7);
  legL.translate(-0.072, -0.32, 0);
  const legR = new THREE.CylinderGeometry(0.058, 0.044, 0.66, 7);
  legR.translate(0.072, -0.32, 0.04);
  const shoeL = new THREE.BoxGeometry(0.085, 0.065, 0.19);
  shoeL.translate(-0.072, -0.66, 0.04);
  const shoeR = new THREE.BoxGeometry(0.085, 0.065, 0.19);
  shoeR.translate(0.072, -0.66, 0.08);
  const legsGeo = mergeSimpleGeos([legL, legR, shoeL, shoeR]);

  // Tailored organic trench-coat/jacket torso with sloped shoulders + natural arm sleeves
  const chest = new THREE.CylinderGeometry(0.142, 0.132, 0.48, 10);
  chest.scale(1.12, 1.0, 0.68);
  chest.translate(0, 0.25, 0);
  const pelvis = new THREE.CylinderGeometry(0.132, 0.155, 0.20, 10);
  pelvis.scale(1.08, 1.0, 0.68);
  pelvis.translate(0, -0.02, 0);
  const armL = new THREE.CylinderGeometry(0.045, 0.036, 0.48, 7);
  armL.rotateZ(0.14); armL.rotateX(0.22);
  armL.translate(-0.195, 0.24, 0.04);
  const armR = new THREE.CylinderGeometry(0.045, 0.036, 0.48, 7);
  armR.rotateZ(-0.14); armR.rotateX(-0.22);
  armR.translate(0.195, 0.24, -0.03);
  const torsoGeo = mergeSimpleGeos([chest, pelvis, armL, armR]);

  // Proportionate head + sculpted dark hair cap
  const headGeo = new THREE.SphereGeometry(0.082, 10, 8);
  const hairGeo = new THREE.SphereGeometry(0.089, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.58);
  hairGeo.translate(0, 0.015, -0.008);

  return { legsGeo, torsoGeo, headGeo, hairGeo };
}

// Curved cantilevered cobra-head architectural streetlamp pole
function makeCobraLampGeometry() {
  const pole = new THREE.CylinderGeometry(0.042, 0.072, 3.6, 8);
  pole.translate(0, 0.2, 0);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 1.9, 0),
    new THREE.Vector3(0.12, 2.32, 0),
    new THREE.Vector3(0.55, 2.48, 0),
    new THREE.Vector3(0.92, 2.42, 0),
  ]);
  const arm = new THREE.TubeGeometry(curve, 10, 0.036, 6, false);
  const head = new THREE.BoxGeometry(0.38, 0.08, 0.19);
  head.translate(0.96, 2.41, 0);
  return mergeSimpleGeos([pole, arm, head]);
}

export function createBattleCity(scene, goku, bossRoot) {
  const rng = mulberry32(2027042);
  const group = new THREE.Group();
  scene.add(group);

  const _dummy = new THREE.Object3D();
  const _color = new THREE.Color();
  const _vFwd = new THREE.Vector3();
  const _vUp = new THREE.Vector3();

  // -------------------------------------------------------------------------
  // 1. Photorealistic Wet-Asphalt Road + Rain Puddle Reflections + Magma Crater
  // -------------------------------------------------------------------------
  const roadTex = makeRoadTexture();
  const groundMat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: roadTex },
      uTime: { value: 0 },
      uClashZ: { value: 0.25 },
      uCrater: { value: 0 },
      uTrench: { value: 0 },
      uShatter: { value: 0 },
      uIntensity: { value: 0.2 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vPosW;
      uniform float uClashZ, uCrater, uTrench, uShatter;
      float dispAt(vec2 p) {
        float rG = length(p - vec2(0.0, -3.45));
        float dG = (-0.22 * smoothstep(0.9, 1.8, rG) * smoothstep(3.6, 2.3, rG) + 0.16 * smoothstep(2.6, 3.6, rG) * smoothstep(5.4, 4.2, rG)) * uCrater;
        float zSpan = smoothstep(-3.0, -1.8, p.y) * smoothstep(5.2, 3.6, p.y);
        float dT = (-0.38 * smoothstep(1.35, 0.28, abs(p.x)) + 0.14 * smoothstep(1.1, 1.9, abs(p.x)) * smoothstep(3.0, 2.1, abs(p.x))) * zSpan * uTrench;
        float rC = length(p - vec2(0.0, uClashZ));
        float dC = (-0.42 * smoothstep(2.8, 0.55, rC) + 0.22 * smoothstep(2.3, 3.3, rC) * smoothstep(5.0, 3.8, rC)) * max(uTrench * 0.65, uShatter);
        return dG + dT + dC;
      }
      void main() {
        vUv = uv;
        vec3 p = position;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        float d = dispAt(wp.xz);
        wp.y += d;
        vPosW = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vPosW;
      uniform sampler2D uMap;
      uniform float uTime, uClashZ, uCrater, uTrench, uShatter, uIntensity;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1,0)), u.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), u.x), u.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
        return v;
      }
      float dispAt(vec2 p) {
        float rG = length(p - vec2(0.0, -3.45));
        float dG = (-0.22 * smoothstep(0.9, 1.8, rG) * smoothstep(3.6, 2.3, rG) + 0.16 * smoothstep(2.6, 3.6, rG) * smoothstep(5.4, 4.2, rG)) * uCrater;
        float zSpan = smoothstep(-3.0, -1.8, p.y) * smoothstep(5.2, 3.6, p.y);
        float dT = (-0.38 * smoothstep(1.35, 0.28, abs(p.x)) + 0.14 * smoothstep(1.1, 1.9, abs(p.x)) * smoothstep(3.0, 2.1, abs(p.x))) * zSpan * uTrench;
        float rC = length(p - vec2(0.0, uClashZ));
        float dC = (-0.42 * smoothstep(2.8, 0.55, rC) + 0.22 * smoothstep(2.3, 3.3, rC) * smoothstep(5.0, 3.8, rC)) * max(uTrench * 0.65, uShatter);
        return dG + dT + dC;
      }

      void main() {
        vec2 p = vPosW.xz;
        vec2 tiledUv = vUv * 4.0;
        vec3 base = texture2D(uMap, tiledUv).rgb;

        // Analytical heightfield normal for sculpted craters & trench rims
        float eps = 0.14;
        float hL = dispAt(p - vec2(eps, 0.0));
        float hR = dispAt(p + vec2(eps, 0.0));
        float hD = dispAt(p - vec2(0.0, eps));
        float hU = dispAt(p + vec2(0.0, eps));
        vec3 N = normalize(vec3(hL - hR, eps * 2.0, hD - hU));
        vec3 V = normalize(cameraPosition - vPosW);

        // Rain puddle wetness mask (glossy dark pools mirror city & beams!)
        float pud = smoothstep(0.42, 0.64, fbm(p * 0.24 + vec2(3.1, -1.7)));
        float ripX = (fbm(p * 1.85 + vec2(uTime * 0.28, -uTime * 0.19)) - 0.5) * 0.055 * pud;
        float ripZ = (fbm(p * 1.85 + vec2(-uTime * 0.22, uTime * 0.31) + vec2(7.3, 4.1)) - 0.5) * 0.055 * pud;
        vec3 Nwet = normalize(N + vec3(ripX, 0.0, ripZ));
        float fres = pow(1.0 - max(dot(Nwet, V), 0.0), 4.0);
        vec3 col = base * mix(1.05, 0.42, pud); // wet bitumen darkens realistically!

        // Directional plasma specular + rain-puddle neon mirror reflections
        vec3 gokuPos = vec3(0.0, 1.4, -3.1);
        vec3 bossPos = vec3(0.0, 2.0, 4.4);
        vec3 clashPos = vec3(0.0, 1.45, uClashZ);

        vec3 Lg = normalize(gokuPos - vPosW);
        vec3 Lb = normalize(bossPos - vPosW);
        vec3 Lc = normalize(clashPos - vPosW);
        float dG = length(gokuPos - vPosW);
        float dB = length(bossPos - vPosW);
        float dC = length(clashPos - vPosW);

        float specPow = mix(18.0, 96.0, pud);
        float specG = pow(max(dot(reflect(-Lg, Nwet), V), 0.0), specPow) * (1.2 / (1.0 + dG * 0.14));
        float specB = pow(max(dot(reflect(-Lb, Nwet), V), 0.0), specPow) * (1.4 / (1.0 + dB * 0.13));
        float specC = pow(max(dot(reflect(-Lc, Nwet), V), 0.0), specPow) * (1.6 / (1.0 + dC * 0.12));

        // Ambient night sky & warm city streak bounce on wet asphalt
        vec3 skyRefl = mix(vec3(0.04, 0.06, 0.13), vec3(0.16, 0.11, 0.09), 0.3 + 0.7 * smoothstep(-10.0, -3.0, p.x));
        col += skyRefl * (0.14 + pud * 0.65) * (0.35 + fres * 0.9);
        col += vec3(0.95, 0.12, 0.28) * (specG * 0.95 + 0.18 * uIntensity / (1.0 + dG * dG * 0.12));
        col += vec3(0.02, 0.88, 0.58) * (specB * 0.95 + 0.18 * uIntensity / (1.0 + dB * dB * 0.12));
        col += vec3(1.0, 0.78, 0.44) * specC * uTrench * 0.75;

        // Warm sodium streetlamp ground pools along sidewalks (x ~ +-4.75)
        float lampPool = exp(-pow(abs(abs(p.x) - 4.75) * 0.55, 2.0)) * (0.55 + 0.45 * cos(p.y * 0.78));
        col += vec3(1.0, 0.72, 0.38) * lampPool * (0.11 + pud * 0.14);

        // Glowing carved fissures & scorched asphalt crater
        float rCrater = length(p - vec2(0.0, uClashZ));
        float zSpan = smoothstep(-3.2, -1.5, p.y) * smoothstep(5.4, 3.6, p.y);
        float trenchGlow = smoothstep(0.92, 0.16, abs(p.x)) * zSpan * uTrench;
        float fissure = smoothstep(0.56, 0.66, fbm(p * 1.15 + vec2(0.0, uTime * 0.22)));
        float lavaMask = max(trenchGlow * 0.95, smoothstep(3.4, 0.6, rCrater) * fissure * max(uTrench, uShatter));
        vec3 sideCol = mix(vec3(1.0, 0.10, 0.24), vec3(0.0, 0.92, 0.60), smoothstep(-0.3, 1.4, p.y - uClashZ));
        vec3 magma = mix(sideCol, vec3(1.0, 0.68, 0.22), clamp(trenchGlow * 0.72, 0.0, 1.0));
        float scorch = smoothstep(3.6, 1.4, rCrater) * max(uCrater * 0.55, uTrench) * (1.0 - lavaMask * 0.6);
        col = mix(col, vec3(0.018, 0.016, 0.022), clamp(scorch, 0.0, 0.78));
        col += magma * lavaMask * (0.52 + uIntensity * 0.85);

        // Subtle exponential distance fog into rainy night horizon #090c16
        float fogDist = length(vPosW - cameraPosition);
        float fogAmt = 1.0 - exp(-pow(fogDist * 0.018, 2.0));
        col = mix(col, vec3(0.035, 0.047, 0.086), clamp(fogAmt, 0.0, 0.92));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const groundMesh = new THREE.Mesh(new THREE.PlaneGeometry(110, 110, 112, 112), groundMat);
  groundMesh.rotation.x = -Math.PI / 2;
  group.add(groundMesh);

  // -------------------------------------------------------------------------
  // 2. Photorealistic Glass-and-Concrete Tokyo Skyline (64 Towers + HVAC + Strobes)
  // -------------------------------------------------------------------------
  const towerPBR = makeGlassTowerPBR(rng);
  const bldgGeo = new THREE.BoxGeometry(1, 1, 1);
  const bldgMat = new THREE.MeshStandardMaterial({
    map: towerPBR.map,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: towerPBR.emissiveMap,
    emissiveIntensity: 1.02,
    roughnessMap: towerPBR.roughnessMap,
    bumpMap: towerPBR.bumpMap,
    bumpScale: 0.08,
    roughness: 0.55,
    metalness: 0.76,
    envMapIntensity: 1.55,
  });
  const SKYLINE_COUNT = 64;
  const skylineMesh = new THREE.InstancedMesh(bldgGeo, bldgMat, SKYLINE_COUNT);
  const hvacMat = new THREE.MeshStandardMaterial({ color: 0x1b1f29, roughness: 0.72, metalness: 0.52 });
  const hvacMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.55, 0.10, 0.55), hvacMat, SKYLINE_COUNT);
  const beaconGeo = new THREE.SphereGeometry(0.18, 8, 6);
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2244 });
  const beaconsMesh = new THREE.InstancedMesh(beaconGeo, beaconMat, SKYLINE_COUNT);

  const bldgPalette = [0x9fb0c8, 0xb8c2d0, 0x8d99aa, 0xc4b8ae, 0x7e8ea4];
  let bIdx = 0;
  for (let i = 0; i < 160 && bIdx < SKYLINE_COUNT; i++) {
    let bx, bz, bw, bd, bh;
    if (bIdx < 36) {
      // Main Shinjuku backdrop behind the arena (-X)
      bx = -13.0 - rng() * 28.0;
      bz = (rng() - 0.5) * 68.0;
      bw = 3.8 + rng() * 4.4;
      bd = 3.8 + rng() * 4.4;
      bh = 16.0 + rng() * 28.0;
    } else if (bIdx < 54) {
      // Flanking high-rises behind Goku (-Z) & Bio-Mech (+Z)
      const side = (bIdx % 2 === 0 ? -1 : 1);
      bx = -12.0 + rng() * 26.0;
      bz = side * (12.8 + rng() * 20.0);
      bw = 3.8 + rng() * 4.0;
      bd = 3.8 + rng() * 4.0;
      bh = 14.0 + rng() * 26.0;
    } else {
      // Far perimeter behind camera (+X) for seamless HDR/orbit feel
      bx = 23.0 + rng() * 22.0;
      bz = (rng() - 0.5) * 62.0;
      bw = 4.2 + rng() * 4.8;
      bd = 4.2 + rng() * 4.8;
      bh = 14.0 + rng() * 24.0;
    }
    if (isSightlineClear(bx, bz)) continue;
    _dummy.position.set(bx, bh * 0.5, bz);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(bw, bh, bd);
    _dummy.updateMatrix();
    skylineMesh.setMatrixAt(bIdx, _dummy.matrix);
    _color.setHex(bldgPalette[bIdx % bldgPalette.length]);
    skylineMesh.setColorAt(bIdx, _color);

    // Rooftop mechanical penthouse silhouette
    _dummy.position.set(bx, bh + 0.65, bz);
    _dummy.scale.set(bw * 0.58, 1.35 + rng() * 1.4, bd * 0.58);
    _dummy.updateMatrix();
    hvacMesh.setMatrixAt(bIdx, _dummy.matrix);

    // Red FAA rooftop aviation strobe
    _dummy.position.set(bx, bh + 1.85, bz);
    _dummy.scale.setScalar(0.85 + rng() * 0.6);
    _dummy.updateMatrix();
    beaconsMesh.setMatrixAt(bIdx, _dummy.matrix);
    bIdx++;
  }
  skylineMesh.count = hvacMesh.count = beaconsMesh.count = bIdx;
  if (skylineMesh.instanceColor) skylineMesh.instanceColor.needsUpdate = true;
  skylineMesh.instanceMatrix.needsUpdate = true;
  hvacMesh.instanceMatrix.needsUpdate = true;
  beaconsMesh.instanceMatrix.needsUpdate = true;
  group.add(skylineMesh, hvacMesh, beaconsMesh);

  // 6 crisp unobstructed Tokyo bilingual billboards high above the crumbling towers
  const bbSpecs = [
    { x: -12.0, y: 6.3, z: -5.4, text: '西都 · VÆKTOR', sub: 'SE(3) · 11 KB WASM', fg: '#ff4265', bg: '#13070e' },
    { x: -12.2, y: 7.0, z: 0.2, text: '655 SE(3)/F', sub: '0 IMPORTS · FP64', fg: '#00e599', bg: '#051510' },
    { x: -12.0, y: 6.2, z: 5.8, text: 'CAPSULE CORP', sub: 'WEST CITY SECTOR 04', fg: '#ffb82a', bg: '#160f04' },
    { x: -14.2, y: 11.4, z: -10.5, text: 'S² LOCK-ON', sub: '0 RECALL MISSES', fg: '#38bdf8', bg: '#041218' },
    { x: -14.0, y: 11.0, z: 10.8, text: 'WASM32', sub: 'SILICON PARITY 1e-16', fg: '#f472b6', bg: '#140812' },
    { x: -18.5, y: 14.2, z: 0.4, text: '×10 OVERDRIVE', sub: 'TOKYO SHINJUKU ARENA', fg: '#fde047', bg: '#180c06' },
  ];
  const bbGeo = new THREE.PlaneGeometry(4.2, 1.56);
  const bbFrameGeo = new THREE.BoxGeometry(4.42, 1.76, 0.14);
  const bbFrameMat = new THREE.MeshStandardMaterial({ color: 0x1a1e28, roughness: 0.55, metalness: 0.85 });
  const bbMaterials = [];
  for (const s of bbSpecs) {
    const tex = makeBillboardTexture(s.text, s.sub, s.fg, s.bg);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.94 });
    const mesh = new THREE.Mesh(bbGeo, mat);
    mesh.position.set(s.x + 0.08, s.y, s.z);
    mesh.rotation.y = Math.PI / 2;
    const frame = new THREE.Mesh(bbFrameGeo, bbFrameMat);
    frame.position.set(s.x, s.y, s.z);
    frame.rotation.y = Math.PI / 2;
    group.add(frame, mesh);
    bbMaterials.push(mat);
  }

  // -------------------------------------------------------------------------
  // 3. Fractured Reinforced-Concrete Destructible Towers (224 SE(3) bodies!)
  // -------------------------------------------------------------------------
  const concPBR = makeConcreteChunkPBR();
  const chunkGeo = new THREE.BoxGeometry(1, 1, 1);
  const chunkMat = new THREE.MeshStandardMaterial({
    map: concPBR.map,
    bumpMap: concPBR.bumpMap,
    bumpScale: 0.12,
    roughness: 0.84,
    metalness: 0.16,
  });
  const chunksMesh = new THREE.InstancedMesh(chunkGeo, chunkMat, CITY_COUNTS.chunks);
  const chunkSeeds = [];
  // Keep mid-ground height <= 6.2 m so upper hero billboards stay 100% readable!
  const towerBases = [
    { x: -9.2, z: -7.2, w: 2.2, d: 2.2, h: 5.8 },
    { x: -9.4, z: -3.2, w: 2.0, d: 1.9, h: 4.8 },
    { x: -9.4, z: 3.4, w: 2.0, d: 2.0, h: 5.2 },
    { x: -9.2, z: 7.4, w: 2.2, d: 2.2, h: 6.0 },
    { x: -3.4, z: -11.4, w: 2.6, d: 2.2, h: 5.8 },
    { x: -3.4, z: 11.4, w: 2.6, d: 2.2, h: 5.8 },
    { x: 3.6, z: -12.6, w: 2.4, d: 2.2, h: 5.6 },
    { x: 3.6, z: 12.6, w: 2.4, d: 2.2, h: 5.6 },
  ];
  for (let i = 0; i < CITY_COUNTS.chunks; i++) {
    const tb = towerBases[i % towerBases.length];
    const layer = Math.floor(i / towerBases.length) % 7;
    const sub = Math.floor(i / (towerBases.length * 7));
    const sx = tb.w * (0.42 + rng() * 0.24);
    const sy = (tb.h / 7) * (0.86 + rng() * 0.14);
    const sz = tb.d * (0.42 + rng() * 0.24);
    const ox = ((sub & 1) ? 0.3 : -0.3) * tb.w * 0.65;
    const oz = ((sub & 2) ? 0.3 : -0.3) * tb.d * 0.65;
    const px = tb.x + ox;
    const py = sy * 0.5 + layer * (tb.h / 7);
    const pz = tb.z + oz;
    const dx = px;
    const dz = pz - 0.3;
    const dist = Math.hypot(dx, dz) || 1;
    const blastSpeed = 3.2 + rng() * 6.8;
    const startT = i % 5 === 0 ? 4.45 : (i % 3 === 0 ? 7.6 + rng() * 3.8 : 12.4 + rng() * 0.8);
    chunkSeeds.push({
      px, py, pz, sx, sy, sz,
      vx: (dx / dist) * blastSpeed + (rng() - 0.5) * 2.2,
      vy: 2.6 + rng() * 6.0,
      vz: (dz / dist) * blastSpeed + (rng() - 0.5) * 2.2,
      spin: [(rng() - 0.5) * 6.0, (rng() - 0.5) * 5.0, (rng() - 0.5) * 6.0],
      startT,
    });
    const tone = rng();
    if (tone < 0.55) _color.setHex(0x6e737c); // concrete
    else if (tone < 0.82) _color.setHex(0x3a4a5e); // shattered glass cladding
    else _color.setHex(0x6b4b48); // scorched brick/rebar
    chunksMesh.setColorAt(i, _color);
  }
  if (chunksMesh.instanceColor) chunksMesh.instanceColor.needsUpdate = true;
  group.add(chunksMesh);

  // -------------------------------------------------------------------------
  // 4. Sculpted Clearcoat Vehicles + Wheels + Volumetric Headlight Cones (48 SE(3)!)
  // -------------------------------------------------------------------------
  const carBodyGeo = makeCarBodyGeometry();
  const carCabGeo = makeCarCabinGeometry();
  const carWheelsGeo = makeCarWheelsGeometry();
  const carLightGeo = new THREE.BoxGeometry(0.18, 0.06, 0.04);

  const carMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: 0.30, metalness: 0.40,
    clearcoat: 0.85, clearcoatRoughness: 0.14, envMapIntensity: 0.55,
  });
  const cabMat = new THREE.MeshPhysicalMaterial({
    color: 0x0a101b, roughness: 0.06, metalness: 0.86,
    clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 0.85,
  });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x16181e, roughness: 0.78, metalness: 0.35 });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff4d6 });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff1e36 });
  const sirenMat = new THREE.MeshBasicMaterial({ color: 0x33aaff });

  // Soft additive headlight beam cone shader with Fresnel edge fade
  const beamConeGeo = new THREE.ConeGeometry(0.55, 2.2, 16, 1, true);
  beamConeGeo.rotateX(Math.PI / 2); // apex at -Z, flares toward +Z
  beamConeGeo.translate(0, 0, 1.1);
  const beamConeMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv; varying vec3 vNormV;
      void main() {
        vUv = uv;
        vNormV = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv; varying vec3 vNormV;
      void main() {
        float edge = pow(abs(vNormV.z), 2.2);
        float lenFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.78, vUv.y) * pow(max(vUv.y, 0.0), 1.4);
        gl_FragColor = vec4(1.0, 0.94, 0.78, edge * lenFade * 0.14);
      }
    `,
  });

  const vehBodyMesh = new THREE.InstancedMesh(carBodyGeo, carMat, CITY_COUNTS.vehicles);
  const vehCabMesh = new THREE.InstancedMesh(carCabGeo, cabMat, CITY_COUNTS.vehicles);
  const vehWheelsMesh = new THREE.InstancedMesh(carWheelsGeo, wheelMat, CITY_COUNTS.vehicles);
  const vehHeadMesh = new THREE.InstancedMesh(carLightGeo, headMat, CITY_COUNTS.vehicles);
  const vehTailMesh = new THREE.InstancedMesh(carLightGeo, tailMat, CITY_COUNTS.vehicles);
  const vehSirenMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.32, 0.08, 0.14), sirenMat, CITY_COUNTS.vehicles);
  const vehConeMesh = new THREE.InstancedMesh(beamConeGeo, beamConeMat, CITY_COUNTS.vehicles);

  // Realistic Tokyo night automotive paint palette
  const carColors = [0x14171f, 0xd8dde4, 0x5c6676, 0x5c1420, 0x162944, 0xc98b14, 0x2d333d];
  const vehSeeds = [];
  for (let i = 0; i < CITY_COUNTS.vehicles; i++) {
    const isCross = i >= 32;
    const laneChoices = isCross ? [-10.0, 10.2] : [-7.2, -5.6, 5.6, 7.2];
    const laneIdx = i % laneChoices.length;
    const laneOffset = laneChoices[laneIdx];
    // One deterministic travel direction per lane -> zero head-on overlaps!
    const dir = laneOffset < 0 ? 1 : -1;
    const slotInLane = Math.floor(i / laneChoices.length);
    const countInLane = Math.ceil(CITY_COUNTS.vehicles / laneChoices.length);
    const along0 = ((slotInLane / countInLane) * 52.0 - 26.0) + (rng() - 0.5) * 1.4;
    const speed = 3.8 + (laneIdx % 2) * 0.9;
    const isPolice = i % 6 === 0;
    const isBus = !isPolice && i % 9 === 0;
    vehSeeds.push({
      isCross, laneOffset, dir, along0, speed, isPolice, isBus,
      spin: [(rng() - 0.5) * 5.2, (rng() - 0.5) * 3.4, (rng() - 0.5) * 5.2],
      launchDelay: 0.1 + rng() * 1.1,
    });
    _color.setHex(isPolice ? 0xeef2f6 : (isBus ? 0xc2931e : carColors[i % carColors.length]));
    vehBodyMesh.setColorAt(i, _color);
  }
  if (vehBodyMesh.instanceColor) vehBodyMesh.instanceColor.needsUpdate = true;
  group.add(vehBodyMesh, vehCabMesh, vehWheelsMesh, vehHeadMesh, vehTailMesh, vehSirenMesh, vehConeMesh);

  // -------------------------------------------------------------------------
  // 5. Articulated Realistic Urban Citizens (96 SE(3) fleeing civilians!)
  // -------------------------------------------------------------------------
  const { legsGeo, torsoGeo, headGeo, hairGeo } = makeCitizenPartsGeometries();
  const pedLegsMat = new THREE.MeshStandardMaterial({ color: 0x1b202b, roughness: 0.88, metalness: 0.05 });
  const pedTorsoMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.06 });
  const pedHeadMat = new THREE.MeshStandardMaterial({ color: 0xdcb496, roughness: 0.62, metalness: 0.0 });
  const pedHairMat = new THREE.MeshStandardMaterial({ color: 0x151418, roughness: 0.82, metalness: 0.1 });

  const pedLegsMesh = new THREE.InstancedMesh(legsGeo, pedLegsMat, CITY_COUNTS.citizens);
  const pedTorsoMesh = new THREE.InstancedMesh(torsoGeo, pedTorsoMat, CITY_COUNTS.citizens);
  const pedHeadMesh = new THREE.InstancedMesh(headGeo, pedHeadMat, CITY_COUNTS.citizens);
  const pedHairMesh = new THREE.InstancedMesh(hairGeo, pedHairMat, CITY_COUNTS.citizens);

  // Desaturated realistic Tokyo commuter coats & jackets
  const coatColors = [0x2a2f3a, 0x1d2d44, 0x8b6f4e, 0x3b4436, 0x4b5563, 0x5c242c, 0x26262a, 0x6b7280];
  const pedSeeds = [];
  for (let i = 0; i < CITY_COUNTS.citizens; i++) {
    const sideX = i % 3 === 0 ? (4.4 + rng() * 1.1) : (-4.2 - rng() * 2.2);
    const z0 = (rng() - 0.5) * 24.0;
    const walkDir = (i & 1) ? 1 : -1;
    const baseSpeed = 1.1 + rng() * 0.7;
    pedSeeds.push({
      x0: sideX, z0, walkDir, baseSpeed,
      fleeSpeed: 3.1 + rng() * 1.8,
      stridePhase: rng() * Math.PI * 2,
      scaleY: 0.92 + rng() * 0.16,
    });
    _color.setHex(coatColors[i % coatColors.length]);
    pedTorsoMesh.setColorAt(i, _color);
    _color.setHex(i % 2 === 0 ? 0x161922 : 0x222834);
    pedLegsMesh.setColorAt(i, _color);
  }
  if (pedTorsoMesh.instanceColor) pedTorsoMesh.instanceColor.needsUpdate = true;
  if (pedLegsMesh.instanceColor) pedLegsMesh.instanceColor.needsUpdate = true;
  group.add(pedLegsMesh, pedTorsoMesh, pedHeadMesh, pedHairMesh);

  // -------------------------------------------------------------------------
  // 6. Curved Cobra-Head Streetlamps + Barriers + Light Cones (64 SE(3) props!)
  // -------------------------------------------------------------------------
  const LAMP_COUNT = 24;
  const lampGeo = makeCobraLampGeometry();
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x3a4250, roughness: 0.36, metalness: 0.88 });
  const lampsMesh = new THREE.InstancedMesh(lampGeo, lampMat, LAMP_COUNT);

  const bulbGeo = new THREE.BoxGeometry(0.26, 0.04, 0.14);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe4ad });
  const bulbsMesh = new THREE.InstancedMesh(bulbGeo, bulbMat, LAMP_COUNT);

  const coneGeo = new THREE.ConeGeometry(1.65, 3.6, 20, 1, true);
  coneGeo.translate(0, -1.8, 0);
  const lampConeMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.FrontSide, blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv; varying vec3 vNormV;
      void main() {
        vUv = uv;
        vNormV = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv; varying vec3 vNormV;
      void main() {
        float edge = pow(max(vNormV.z, 0.0), 2.6);
        float topFade = smoothstep(1.0, 0.80, vUv.y);
        float botFade = smoothstep(0.0, 0.45, vUv.y);
        gl_FragColor = vec4(1.0, 0.78, 0.44, edge * topFade * botFade * 0.13);
      }
    `,
  });
  const lampConesMesh = new THREE.InstancedMesh(coneGeo, lampConeMat, LAMP_COUNT);

  const BARRIER_COUNT = CITY_COUNTS.props - LAMP_COUNT;
  const barrierGeo = new THREE.BoxGeometry(1.3, 0.56, 0.36);
  const barrierMat = new THREE.MeshStandardMaterial({ color: 0x6c717a, roughness: 0.85, metalness: 0.15 });
  const barriersMesh = new THREE.InstancedMesh(barrierGeo, barrierMat, BARRIER_COUNT);

  const propSeeds = [];
  for (let i = 0; i < CITY_COUNTS.props; i++) {
    const isLamp = i < LAMP_COUNT;
    const zRaw = -16.0 + (i / LAMP_COUNT) * 32.0;
    // Keep camera sightline corridor on +X completely clear of foreground poles!
    const side = isLamp ? (i % 3 === 0 && Math.abs(zRaw) > 7.8 ? 1 : -1) : (i % 2 === 0 ? -1 : 1);
    const x = isLamp ? side * 4.85 : side * (4.1 + rng() * 4.4);
    const z = isLamp ? zRaw : ((rng() - 0.5) * 22.0);
    propSeeds.push({
      isLamp,
      localIdx: isLamp ? i : (i - LAMP_COUNT),
      side, x, z,
      sx: isLamp ? 1.0 : (0.85 + rng() * 0.5),
      sy: isLamp ? 1.0 : (0.8 + rng() * 0.4),
      sz: isLamp ? 1.0 : (0.8 + rng() * 0.5),
      vy: 3.5 + rng() * 6.0,
      vx: (x >= 0 ? 1 : -1) * (2.5 + rng() * 5.0),
      vz: (rng() - 0.5) * 5.5,
      spin: [(rng() - 0.5) * 7, (rng() - 0.5) * 6, (rng() - 0.5) * 7],
      startT: isLamp ? 7.6 + rng() * 4.8 : 4.45 + rng() * 7.8,
    });
    if (!isLamp) {
      _color.setHex(i % 3 === 0 ? 0xa66328 : 0x5d646f);
      barriersMesh.setColorAt(i - LAMP_COUNT, _color);
    }
  }
  if (barriersMesh.instanceColor) barriersMesh.instanceColor.needsUpdate = true;
  group.add(lampsMesh, bulbsMesh, lampConesMesh, barriersMesh);

  // -------------------------------------------------------------------------
  // 7. Glossy Arterial Blood, Anime Battle Wounds & Emerald Reactor Breaches
  // -------------------------------------------------------------------------
  const cheekWoundMat = new THREE.MeshBasicMaterial({
    map: makeWoundTexture('cheek'), transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
  });
  const scuffMat = new THREE.MeshBasicMaterial({
    map: makeWoundTexture('scuff'), transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
  });

  const headBone = goku.boneMap.head;
  const chestBone = goku.boneMap.chest;
  const armLBone = goku.boneMap.upperArmL;
  const armRBone = goku.boneMap.upperArmR;
  if (headBone) {
    const cheekDecal = new THREE.Mesh(new THREE.PlaneGeometry(0.088, 0.068), cheekWoundMat);
    cheekDecal.position.set(0.056, 0.008, 0.116);
    cheekDecal.rotation.set(0, 0.42, 0.08);
    headBone.add(cheekDecal);
    const browDecal = new THREE.Mesh(new THREE.PlaneGeometry(0.066, 0.048), cheekWoundMat);
    browDecal.position.set(-0.028, 0.092, 0.119);
    browDecal.rotation.set(-0.18, -0.22, -0.35);
    headBone.add(browDecal);
  }
  if (chestBone) {
    const chestScuff = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.14), scuffMat);
    chestScuff.position.set(0.045, 0.08, 0.142);
    chestScuff.rotation.set(-0.08, 0.25, -0.15);
    chestBone.add(chestScuff);
  }
  if (armLBone) {
    const sL = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.11), scuffMat);
    sL.position.set(0.062, -0.06, 0.045);
    sL.rotation.set(0, 0.95, 0.2);
    armLBone.add(sL);
  }
  if (armRBone) {
    const sR = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.11), scuffMat);
    sR.position.set(-0.062, -0.08, 0.045);
    sR.rotation.set(0, -0.95, -0.2);
    armRBone.add(sR);
  }

  // Merged Bio-Mech emerald hull fracture cracks (6 cracks -> 1 draw call!)
  const breachMat = new THREE.MeshBasicMaterial({
    color: 0x00ffaa, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const breachParts = [];
  for (let i = 0; i < 6; i++) {
    const g = new THREE.PlaneGeometry(0.14, 0.72);
    const a = (i / 6) * Math.PI * 2 + 0.3;
    g.rotateZ(a + 0.45);
    g.translate(Math.cos(a) * 0.78, Math.sin(a) * 0.72, -0.78);
    breachParts.push(g);
  }
  const breachesMesh = new THREE.Mesh(mergeSimpleGeos(breachParts), breachMat);
  bossRoot.add(breachesMesh);

  // 96 Ballistic Blood & Emerald Reactor Fluid Droplets
  const dropGeo = new THREE.ConeGeometry(0.036, 0.24, 6);
  const dropMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.94 });
  const dropletsMesh = new THREE.InstancedMesh(dropGeo, dropMat, CITY_COUNTS.droplets);
  const dropSeeds = [];
  for (let i = 0; i < CITY_COUNTS.droplets; i++) {
    const isBlood = i < 48;
    const burst = i % 2 === 0;
    const triggerT = isBlood ? (burst ? 4.42 : 5.30) : (burst ? 12.42 : 13.05);
    const ang = rng() * Math.PI * 2;
    const spd = (isBlood ? 1.8 : 3.2) + rng() * (isBlood ? 3.4 : 6.4);
    dropSeeds.push({
      isBlood, triggerT,
      vx: Math.cos(ang) * spd,
      vy: 1.8 + rng() * 4.2,
      vz: Math.sin(ang) * spd,
      spin: [(rng() - 0.5) * 8, (rng() - 0.5) * 8, (rng() - 0.5) * 8],
      scale: isBlood ? (0.75 + rng() * 0.85) : (0.95 + rng() * 1.15),
    });
    _color.setHex(isBlood ? 0x7a0510 : 0x00ee9a);
    dropletsMesh.setColorAt(i, _color);
  }
  if (dropletsMesh.instanceColor) dropletsMesh.instanceColor.needsUpdate = true;
  group.add(dropletsMesh);

  // Instanced ground splatter decals (12 arterial blood + 12 emerald coolant -> 2 draw calls!)
  const decalGeo = new THREE.PlaneGeometry(1.15, 1.15);
  const bloodDecalMat = new THREE.MeshStandardMaterial({
    map: makeWoundTexture('blood'), color: 0x6d030a, transparent: true, opacity: 0,
    roughness: 0.24, metalness: 0.0, envMapIntensity: 0.22,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
  });
  const bloodDecalMesh = new THREE.InstancedMesh(decalGeo, bloodDecalMat, 12);
  for (let i = 0; i < 12; i++) {
    _dummy.position.set((rng() - 0.5) * 2.4, 0.025, -2.9 + (rng() - 0.5) * 3.0);
    _dummy.rotation.set(-Math.PI / 2, 0, rng() * Math.PI * 2);
    _dummy.scale.setScalar(0.55 + rng() * 0.85);
    _dummy.updateMatrix();
    bloodDecalMesh.setMatrixAt(i, _dummy.matrix);
  }
  bloodDecalMesh.instanceMatrix.needsUpdate = true;
  group.add(bloodDecalMesh);

  const fluidDecalMat = new THREE.MeshBasicMaterial({
    map: makeWoundTexture('fluid'), transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
  });
  const fluidDecalMesh = new THREE.InstancedMesh(decalGeo, fluidDecalMat, 12);
  for (let i = 0; i < 12; i++) {
    _dummy.position.set((rng() - 0.5) * 4.5, 0.028, 3.8 + (rng() - 0.5) * 4.2);
    _dummy.rotation.set(-Math.PI / 2, 0, rng() * Math.PI * 2);
    _dummy.scale.setScalar(0.75 + rng() * 1.15);
    _dummy.updateMatrix();
    fluidDecalMesh.setMatrixAt(i, _dummy.matrix);
  }
  fluidDecalMesh.instanceMatrix.needsUpdate = true;
  group.add(fluidDecalMesh);

  // -------------------------------------------------------------------------
  // 8. Billowing Smoke Clouds & Soft Round Glowing Embers (2 draw calls!)
  // -------------------------------------------------------------------------
  const SMOKE_COUNT = 28;
  const smokePos = new Float32Array(SMOKE_COUNT * 3);
  const smokeSeeds = [];
  for (let i = 0; i < SMOKE_COUNT; i++) {
    smokeSeeds.push({
      x: (i < 16 ? -8.6 + (rng() - 0.5) * 3.0 : (rng() - 0.5) * 8.0),
      z: (rng() - 0.5) * 18.0,
      phase: rng(),
      speed: 0.14 + rng() * 0.16,
    });
  }
  const smokeGeo = new THREE.BufferGeometry();
  smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));
  const smokeMat = new THREE.PointsMaterial({
    map: makeSmokeTexture(),
    size: 5.2,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    color: 0x908896,
    sizeAttenuation: true,
  });
  const smokePoints = new THREE.Points(smokeGeo, smokeMat);
  smokePoints.frustumCulled = false;
  group.add(smokePoints);

  const EMBER_COUNT = 120;
  const emberPos = new Float32Array(EMBER_COUNT * 3);
  const emberCol = new Float32Array(EMBER_COUNT * 3);
  const emberSeeds = [];
  for (let i = 0; i < EMBER_COUNT; i++) {
    const isBoss = i % 2 === 1;
    emberSeeds.push({
      x: -9.5 + rng() * 12.5,
      z: (rng() - 0.5) * 17.0,
      phase: rng(),
      speed: 0.25 + rng() * 0.45,
    });
    emberCol[i * 3 + 0] = isBoss ? 0.05 : 1.0;
    emberCol[i * 3 + 1] = isBoss ? 0.95 : (0.32 + rng() * 0.5);
    emberCol[i * 3 + 2] = isBoss ? 0.65 : 0.22;
  }
  const emberCanvas = document.createElement('canvas');
  emberCanvas.width = 32; emberCanvas.height = 32;
  const ectx = emberCanvas.getContext('2d');
  const egrad = ectx.createRadialGradient(16, 16, 1, 16, 16, 15);
  egrad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  egrad.addColorStop(0.32, 'rgba(255,255,255,0.85)');
  egrad.addColorStop(0.7, 'rgba(255,255,255,0.22)');
  egrad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ectx.fillStyle = egrad;
  ectx.fillRect(0, 0, 32, 32);
  const emberTex = new THREE.CanvasTexture(emberCanvas);
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  emberGeo.setAttribute('color', new THREE.BufferAttribute(emberCol, 3));
  const emberMat = new THREE.PointsMaterial({
    map: emberTex,
    size: 0.22,
    vertexColors: true,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const emberPoints = new THREE.Points(emberGeo, emberMat);
  emberPoints.frustumCulled = false;
  group.add(emberPoints);

  // Per-frame cached positions so applyPoses only needs vkBatch.poses!
  const chunkPos = new Float32Array(CITY_COUNTS.chunks * 3);
  const vehPos = new Float32Array(CITY_COUNTS.vehicles * 3);
  const pedPos = new Float32Array(CITY_COUNTS.citizens * 3);
  const pedBob = new Float32Array(CITY_COUNTS.citizens);
  const dropPos = new Float32Array(CITY_COUNTS.droplets * 3);
  const dropScale = new Float32Array(CITY_COUNTS.droplets);
  const propPos = new Float32Array(CITY_COUNTS.props * 3);

  function writeTwist(vkBatch, slot, rx, ry, rz) {
    const o = slot * 6;
    vkBatch.twists[o + 0] = 0;
    vkBatch.twists[o + 1] = 0;
    vkBatch.twists[o + 2] = 0;
    vkBatch.twists[o + 3] = rx;
    vkBatch.twists[o + 4] = ry;
    vkBatch.twists[o + 5] = rz;
  }

  let cityDestrPct = 0;

  function writeTwists(vkBatch, baseSlot, t, { chargeW, clashW, shatterW, beamW, parryMax }) {
    const sChunk = baseSlot;
    const sVeh = sChunk + CITY_COUNTS.chunks;
    const sPed = sVeh + CITY_COUNTS.vehicles;
    const sDrop = sPed + CITY_COUNTS.citizens;
    const sProp = sDrop + CITY_COUNTS.droplets;

    // 1. Destructible tower chunks (ballistic + bounce)
    let fallen = 0;
    for (let i = 0; i < CITY_COUNTS.chunks; i++) {
      const sd = chunkSeeds[i];
      const dt = Math.max(0, t - sd.startT);
      if (dt <= 0) {
        chunkPos[i * 3 + 0] = sd.px;
        chunkPos[i * 3 + 1] = sd.py;
        chunkPos[i * 3 + 2] = sd.pz;
        writeTwist(vkBatch, sChunk + i, 0, 0, 0);
      } else {
        fallen++;
        const x = sd.px + sd.vx * dt;
        const z = sd.pz + sd.vz * dt;
        let y = sd.py + sd.vy * dt - 4.9 * dt * dt;
        const floorY = sd.sy * 0.5;
        if (y < floorY) {
          const b = Math.abs(Math.sin(dt * 4.2)) * Math.exp(-dt * 1.4) * 0.85;
          y = floorY + b;
        }
        chunkPos[i * 3 + 0] = x;
        chunkPos[i * 3 + 1] = y;
        chunkPos[i * 3 + 2] = z;
        const rotT = Math.min(dt, 4.0);
        writeTwist(vkBatch, sChunk + i, sd.spin[0] * rotT, sd.spin[1] * rotT, sd.spin[2] * rotT);
      }
    }
    cityDestrPct = Math.round((fallen / CITY_COUNTS.chunks) * 100);

    // 2. Vehicles (live traffic -> shockwave launch into 6-DOF airborne tumble!)
    for (let i = 0; i < CITY_COUNTS.vehicles; i++) {
      const sd = vehSeeds[i];
      const shockT = Math.max(0, t - (12.4 + sd.launchDelay));
      const baseAlong = ((sd.along0 + sd.dir * sd.speed * Math.min(t, 12.4) + 28.0) % 56.0) - 28.0;
      const bx = sd.isCross ? baseAlong : sd.laneOffset;
      const bz = sd.isCross ? sd.laneOffset : baseAlong;
      const nearArena = Math.hypot(bx, bz) < 13.5;

      if (nearArena && shockT > 0) {
        const dt = shockT;
        const dist = Math.hypot(bx, bz) || 1;
        const push = 4.2 + (i % 4) * 1.4;
        vehPos[i * 3 + 0] = bx + (bx / dist) * push * dt;
        vehPos[i * 3 + 2] = bz + (bz / dist) * push * dt;
        const vy0 = 5.4 + (i % 3) * 1.6;
        let y = 0.08 + vy0 * dt - 4.9 * dt * dt;
        if (y < 0.08) y = 0.08 + Math.abs(Math.sin(dt * 4.0)) * Math.exp(-dt * 1.6) * 0.55;
        vehPos[i * 3 + 1] = y;
        writeTwist(vkBatch, sVeh + i, sd.spin[0] * dt, sd.spin[1] * dt, sd.spin[2] * dt);
      } else {
        const yawBase = sd.isCross ? (sd.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5) : (sd.dir > 0 ? 0 : Math.PI);
        const wobble = (beamW > 0.2 && nearArena) ? Math.sin(t * 20 + i) * 0.06 : 0;
        vehPos[i * 3 + 0] = bx;
        vehPos[i * 3 + 1] = 0.08 + (beamW > 0.1 && nearArena ? Math.abs(Math.sin(t * 14 + i)) * 0.025 : 0);
        vehPos[i * 3 + 2] = bz;
        writeTwist(vkBatch, sVeh + i, 0, yawBase + wobble, 0);
      }
    }

    // 3. Articulated Citizens (walk -> panic sprint radially away from battle!)
    for (let i = 0; i < CITY_COUNTS.citizens; i++) {
      const sd = pedSeeds[i];
      const panicDt = Math.max(0, t - 3.0);
      const walkDt = Math.min(t, 3.0);
      const wx = sd.x0;
      const wz = ((sd.z0 + sd.walkDir * sd.baseSpeed * walkDt + 18.0) % 36.0) - 18.0;
      if (panicDt <= 0) {
        pedPos[i * 3 + 0] = wx;
        pedPos[i * 3 + 2] = wz;
        pedBob[i] = Math.abs(Math.sin(t * 5.2 + sd.stridePhase)) * 0.03;
        pedPos[i * 3 + 1] = 0.70 * sd.scaleY + pedBob[i];
        writeTwist(vkBatch, sPed + i, 0, sd.walkDir > 0 ? 0 : Math.PI, 0);
      } else {
        const dist = Math.hypot(wx, wz) || 1;
        const fx = wx / dist;
        const fz = wz / dist;
        pedPos[i * 3 + 0] = wx + fx * sd.fleeSpeed * panicDt;
        pedPos[i * 3 + 2] = wz + fz * sd.fleeSpeed * panicDt;
        pedBob[i] = Math.abs(Math.sin(t * 13.0 + sd.stridePhase)) * 0.08;
        pedPos[i * 3 + 1] = 0.70 * sd.scaleY + pedBob[i];
        const fleeYaw = Math.atan2(fx, fz);
        writeTwist(vkBatch, sPed + i, 0.24, fleeYaw, 0);
      }
    }

    // 4. Ballistic Blood & Emerald Reactor Coolant Droplets
    const gokuZ = lerp(-3.45, -1.05, smoothstep(3.2, 4.1, t) * (1 - smoothstep(5.65, 6.25, t)));
    for (let i = 0; i < CITY_COUNTS.droplets; i++) {
      const sd = dropSeeds[i];
      const dt = t - sd.triggerT;
      if (dt <= 0 || dt > 1.8) {
        dropPos[i * 3 + 0] = 0; dropPos[i * 3 + 1] = -20; dropPos[i * 3 + 2] = 0;
        dropScale[i] = 0.001;
        writeTwist(vkBatch, sDrop + i, 0, 0, 0);
      } else {
        const oy = sd.isBlood ? 1.32 : 2.05;
        const oz = sd.isBlood ? (gokuZ + 0.48) : 3.6 + shatterW * 2.2;
        dropPos[i * 3 + 0] = sd.vx * dt;
        dropPos[i * 3 + 1] = Math.max(0.03, oy + sd.vy * dt - 4.9 * dt * dt);
        dropPos[i * 3 + 2] = oz + sd.vz * dt;
        dropScale[i] = sd.scale * (1 - smoothstep(1.1, 1.8, dt));
        writeTwist(vkBatch, sDrop + i, sd.spin[0] * dt, sd.spin[1] * dt, sd.spin[2] * dt);
      }
    }

    // 5. Cobra-Head Streetlamps & Concrete Traffic Barriers
    for (let i = 0; i < CITY_COUNTS.props; i++) {
      const sd = propSeeds[i];
      const dt = Math.max(0, t - sd.startT);
      const baseY = sd.isLamp ? 1.60 : 0.28 * sd.sy;
      if (dt <= 0) {
        propPos[i * 3 + 0] = sd.x;
        propPos[i * 3 + 1] = baseY;
        propPos[i * 3 + 2] = sd.z;
        writeTwist(vkBatch, sProp + i, 0, sd.isLamp ? (sd.side > 0 ? Math.PI : 0) : 0, 0);
      } else {
        let y = baseY + sd.vy * dt - 4.9 * dt * dt;
        if (y < 0.25) y = 0.25;
        propPos[i * 3 + 0] = sd.x + sd.vx * dt;
        propPos[i * 3 + 1] = y;
        propPos[i * 3 + 2] = sd.z + sd.vz * dt;
        const rT = Math.min(dt, 3.2);
        writeTwist(vkBatch, sProp + i, sd.spin[0] * rT, sd.spin[1] * rT, sd.spin[2] * rT);
      }
    }

    // Shaders, wounds, billboards, smoke & embers
    const clashZ = lerp(-0.15, 3.35, clamp(((t >= 7.0 && t < 12.4 ? (0.44 + 0.14 * Math.sin(((t - 7.0) / 5.4) * Math.PI * 3.1) + ((t - 7.0) / 5.4) * 0.22) : (t >= 12.4 ? lerp(0.68, 0.99, smoothstep(12.4, 13.8, t)) : 0.5)) - 0.36) / 0.62, 0, 1));
    groundMat.uniforms.uTime.value = t;
    groundMat.uniforms.uClashZ.value = clashZ;
    groundMat.uniforms.uCrater.value = clamp(chargeW * 0.65 + beamW * 0.85 + shatterW, 0, 1);
    groundMat.uniforms.uTrench.value = clamp(beamW * 1.05 + shatterW * 0.5, 0, 1);
    groundMat.uniforms.uShatter.value = shatterW;
    groundMat.uniforms.uIntensity.value = 0.24 + parryMax * 0.42 + beamW * 0.65 + shatterW * 0.48;

    const woundAmt = smoothstep(4.35, 4.65, t) * 0.62 + smoothstep(5.25, 5.6, t) * 0.28 + beamW * 0.12;
    cheekWoundMat.opacity = clamp(woundAmt, 0, 0.95);
    scuffMat.opacity = clamp(woundAmt * 0.88, 0, 0.88);
    breachMat.opacity = clamp(clashW * 0.48 + shatterW * 0.98, 0, 1.0);
    bloodDecalMat.opacity = smoothstep(4.5, 4.9, t) * 0.88;
    fluidDecalMat.opacity = smoothstep(12.55, 13.1, t) * 0.86;

    for (let i = 0; i < bbMaterials.length; i++) {
      const flick = shatterW > 0.2 ? (0.45 + 0.55 * Math.abs(Math.sin(t * 28 + i * 2.1))) : 0.94;
      bbMaterials[i].opacity = flick;
    }

    const sp = smokeGeo.attributes.position;
    for (let i = 0; i < SMOKE_COUNT; i++) {
      const sd = smokeSeeds[i];
      const cy = (sd.phase + t * sd.speed) % 1;
      sp.setXYZ(i, sd.x + Math.sin(t * 0.8 + i) * 0.6, 0.6 + cy * (6.8 + shatterW * 4.5), sd.z);
    }
    sp.needsUpdate = true;
    smokeMat.opacity = 0.16 + beamW * 0.14 + shatterW * 0.20;

    const ep = emberGeo.attributes.position;
    for (let i = 0; i < EMBER_COUNT; i++) {
      const sd = emberSeeds[i];
      const cy = (sd.phase + t * sd.speed) % 1;
      ep.setXYZ(i, sd.x + Math.cos(t * 1.4 + i) * 0.4, 0.2 + cy * 9.5, sd.z + Math.sin(t * 1.2 + i) * 0.4);
    }
    ep.needsUpdate = true;
  }

  function applyPoses(vkBatch, baseSlot, t) {
    const sChunk = baseSlot;
    const sVeh = sChunk + CITY_COUNTS.chunks;
    const sPed = sVeh + CITY_COUNTS.vehicles;
    const sDrop = sPed + CITY_COUNTS.citizens;
    const sProp = sDrop + CITY_COUNTS.droplets;
    const poses = vkBatch.poses;

    for (let i = 0; i < CITY_COUNTS.chunks; i++) {
      const o = (sChunk + i) * 7;
      const sd = chunkSeeds[i];
      _dummy.quaternion.set(poses[o + 1], poses[o + 2], poses[o + 3], poses[o + 0]);
      _dummy.position.set(chunkPos[i * 3 + 0], chunkPos[i * 3 + 1], chunkPos[i * 3 + 2]);
      _dummy.scale.set(sd.sx, sd.sy, sd.sz);
      _dummy.updateMatrix();
      chunksMesh.setMatrixAt(i, _dummy.matrix);
    }
    chunksMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < CITY_COUNTS.vehicles; i++) {
      const o = (sVeh + i) * 7;
      const sd = vehSeeds[i];
      const sy = sd.isBus ? 1.55 : 1.0;
      const sz = sd.isBus ? 1.90 : 1.0;
      _dummy.quaternion.set(poses[o + 1], poses[o + 2], poses[o + 3], poses[o + 0]);
      _dummy.position.set(vehPos[i * 3 + 0], vehPos[i * 3 + 1], vehPos[i * 3 + 2]);
      _dummy.scale.set(1.0, sy, sz);
      _dummy.updateMatrix();
      vehBodyMesh.setMatrixAt(i, _dummy.matrix);
      vehCabMesh.setMatrixAt(i, _dummy.matrix);
      vehWheelsMesh.setMatrixAt(i, _dummy.matrix);

      // Headlight LEDs, taillight LED bar & soft forward beam cone (+Z)
      const q = _dummy.quaternion;
      _vFwd.set(0, 0.14 * sy, 0.78 * sz).applyQuaternion(q);
      _dummy.position.set(vehPos[i * 3 + 0] + _vFwd.x, vehPos[i * 3 + 1] + _vFwd.y, vehPos[i * 3 + 2] + _vFwd.z);
      _dummy.scale.set(3.0, 1.0, 1.0);
      _dummy.updateMatrix();
      vehHeadMesh.setMatrixAt(i, _dummy.matrix);

      // Volumetric headlight cone
      _dummy.scale.set(1.0, 0.7, 1.0);
      _dummy.updateMatrix();
      vehConeMesh.setMatrixAt(i, _dummy.matrix);

      _vFwd.set(0, 0.16 * sy, -0.78 * sz).applyQuaternion(q);
      _dummy.position.set(vehPos[i * 3 + 0] + _vFwd.x, vehPos[i * 3 + 1] + _vFwd.y, vehPos[i * 3 + 2] + _vFwd.z);
      _dummy.scale.set(3.1, 1.0, 1.0);
      _dummy.updateMatrix();
      vehTailMesh.setMatrixAt(i, _dummy.matrix);

      if (sd.isPolice) {
        _vUp.set(0, 0.56 * sy, 0).applyQuaternion(q);
        _dummy.position.set(vehPos[i * 3 + 0] + _vUp.x, vehPos[i * 3 + 1] + _vUp.y, vehPos[i * 3 + 2] + _vUp.z);
        _dummy.scale.setScalar(1.0 + 0.18 * Math.sin(t * 16 + i));
        _dummy.updateMatrix();
        vehSirenMesh.setMatrixAt(i, _dummy.matrix);
        _color.setHex(Math.sin(t * 14 + i) > 0 ? 0xff1e3c : 0x2299ff);
        vehSirenMesh.setColorAt(i, _color);
      } else {
        _dummy.position.set(0, -30, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        vehSirenMesh.setMatrixAt(i, _dummy.matrix);
      }
    }
    vehBodyMesh.instanceMatrix.needsUpdate = true;
    vehCabMesh.instanceMatrix.needsUpdate = true;
    vehWheelsMesh.instanceMatrix.needsUpdate = true;
    vehHeadMesh.instanceMatrix.needsUpdate = true;
    vehTailMesh.instanceMatrix.needsUpdate = true;
    vehSirenMesh.instanceMatrix.needsUpdate = true;
    vehConeMesh.instanceMatrix.needsUpdate = true;
    if (vehSirenMesh.instanceColor) vehSirenMesh.instanceColor.needsUpdate = true;

    for (let i = 0; i < CITY_COUNTS.citizens; i++) {
      const o = (sPed + i) * 7;
      const sd = pedSeeds[i];
      _dummy.quaternion.set(poses[o + 1], poses[o + 2], poses[o + 3], poses[o + 0]);
      _dummy.position.set(pedPos[i * 3 + 0], pedPos[i * 3 + 1], pedPos[i * 3 + 2]);
      _dummy.scale.set(1.0, sd.scaleY, 1.0);
      _dummy.updateMatrix();
      pedLegsMesh.setMatrixAt(i, _dummy.matrix);
      pedTorsoMesh.setMatrixAt(i, _dummy.matrix);

      _vUp.set(0, 0.59 * sd.scaleY, 0).applyQuaternion(_dummy.quaternion);
      _dummy.position.set(pedPos[i * 3 + 0] + _vUp.x, pedPos[i * 3 + 1] + _vUp.y, pedPos[i * 3 + 2] + _vUp.z);
      _dummy.scale.setScalar(1.0);
      _dummy.updateMatrix();
      pedHeadMesh.setMatrixAt(i, _dummy.matrix);
      pedHairMesh.setMatrixAt(i, _dummy.matrix);
    }
    pedLegsMesh.instanceMatrix.needsUpdate = true;
    pedTorsoMesh.instanceMatrix.needsUpdate = true;
    pedHeadMesh.instanceMatrix.needsUpdate = true;
    pedHairMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < CITY_COUNTS.droplets; i++) {
      const o = (sDrop + i) * 7;
      _dummy.quaternion.set(poses[o + 1], poses[o + 2], poses[o + 3], poses[o + 0]);
      _dummy.position.set(dropPos[i * 3 + 0], dropPos[i * 3 + 1], dropPos[i * 3 + 2]);
      _dummy.scale.setScalar(dropScale[i]);
      _dummy.updateMatrix();
      dropletsMesh.setMatrixAt(i, _dummy.matrix);
    }
    dropletsMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < CITY_COUNTS.props; i++) {
      const o = (sProp + i) * 7;
      const sd = propSeeds[i];
      _dummy.quaternion.set(poses[o + 1], poses[o + 2], poses[o + 3], poses[o + 0]);
      _dummy.position.set(propPos[i * 3 + 0], propPos[i * 3 + 1], propPos[i * 3 + 2]);
      if (sd.isLamp) {
        _dummy.scale.setScalar(1.0);
        _dummy.updateMatrix();
        lampsMesh.setMatrixAt(sd.localIdx, _dummy.matrix);

        _vUp.set(0.96, 2.36, 0).applyQuaternion(_dummy.quaternion);
        _dummy.position.set(propPos[i * 3 + 0] + _vUp.x, propPos[i * 3 + 1] + _vUp.y, propPos[i * 3 + 2] + _vUp.z);
        _dummy.updateMatrix();
        bulbsMesh.setMatrixAt(sd.localIdx, _dummy.matrix);
        lampConesMesh.setMatrixAt(sd.localIdx, _dummy.matrix);
      } else {
        _dummy.scale.set(sd.sx, sd.sy, sd.sz);
        _dummy.updateMatrix();
        barriersMesh.setMatrixAt(sd.localIdx, _dummy.matrix);
      }
    }
    lampsMesh.instanceMatrix.needsUpdate = true;
    bulbsMesh.instanceMatrix.needsUpdate = true;
    lampConesMesh.instanceMatrix.needsUpdate = true;
    barriersMesh.instanceMatrix.needsUpdate = true;
  }

  return {
    totalSlots: CITY_TOTAL_SLOTS,
    counts: CITY_COUNTS,
    writeTwists,
    applyPoses,
    getDestructionPct: () => cityDestrPct,
  };
}
