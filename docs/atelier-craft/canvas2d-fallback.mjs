// ATELIER VÆKTOR — Stylized Canvas2D Fallback Renderer
// Activated automatically when WebGL2 is unavailable, on webglcontextlost, or via ?fallback=2d.
// Zero Canvas2D blur filters, zero external assets, crisp visuals for all 3 modes.

import { evalThinFilmRGB } from '../engine/shader-craft.mjs';
import { mulberry32 } from '../engine/craft-tokens.mjs';

function rgbStr(rgb, a = 1) {
  const r = Math.max(0, Math.min(255, Math.round(rgb[0] * 255)));
  const g = Math.max(0, Math.min(255, Math.round(rgb[1] * 255)));
  const b = Math.max(0, Math.min(255, Math.round(rgb[2] * 255)));
  return a >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${a.toFixed(3)})`;
}

export function createAtelierCanvas2D(canvas, simState) {
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    throw new Error('Canvas2D context unavailable');
  }

  let width = canvas.width || 1280;
  let height = canvas.height || 720;
  let dpr = 1;

  // Pre-seed decorative pebbles once for zero-jitter rendering
  const rng = mulberry32(44019);
  const pebbles = [];
  for (let i = 0; i < 110; i++) {
    pebbles.push({
      u: rng(),
      v: rng(),
      rx: 16 + rng() * 34,
      ry: 12 + rng() * 26,
      rot: rng() * Math.PI,
      tone: rng()
    });
  }

  const pads = [
    { x: -0.36, y: 0.22, r: 0.088, rot: 0.6 },
    { x: 0.34, y: -0.20, r: 0.098, rot: 2.1 },
    { x: -0.28, y: -0.26, r: 0.064, rot: 4.3 },
    { x: 0.39, y: 0.19, r: 0.070, rot: 1.4 },
    { x: -0.14, y: 0.35, r: 0.048, rot: 5.0 },
    { x: 0.05, y: -0.35, r: 0.056, rot: 3.1 }
  ];

  // Pre-generate jagged kintsugi crack polyline in normalized plate coords [-1, 1]
  const crackRng = mulberry32(37096);
  const mainCrack = [];
  for (let i = 0; i <= 18; i++) {
    const t = -1 + (i / 18) * 2;
    mainCrack.push([t, t * 0.42 - 0.08 + (crackRng() - 0.5) * 0.12]);
  }
  const branchCrack = [];
  for (let i = 0; i <= 8; i++) {
    const y = -0.04 - (i / 8) * 0.88;
    branchCrack.push([0.08 - y * 0.58 + (crackRng() - 0.5) * 0.09, y]);
  }

  function renderPond(time, params) {
    const tod = params.todIndex;
    const grad = ctx.createRadialGradient(
      width * 0.5, height * 0.45, Math.min(width, height) * 0.05,
      width * 0.5, height * 0.5, Math.max(width, height) * 0.72
    );
    if (tod === 0) {
      grad.addColorStop(0, '#1c4d49');
      grad.addColorStop(0.65, '#0c292b');
      grad.addColorStop(1, '#061517');
    } else if (tod === 2) {
      grad.addColorStop(0, '#173342');
      grad.addColorStop(0.65, '#0b1925');
      grad.addColorStop(1, '#050b12');
    } else if (tod === 3) {
      grad.addColorStop(0, '#0a2221');
      grad.addColorStop(0.65, '#041012');
      grad.addColorStop(1, '#020708');
    } else {
      grad.addColorStop(0, '#17574c');
      grad.addColorStop(0.65, '#0a2c29');
      grad.addColorStop(1, '#041414');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Smooth river pebbles on bed
    const scale = Math.min(width, height) / 720;
    for (let i = 0; i < pebbles.length; i++) {
      const p = pebbles[i];
      const cx = p.u * width;
      const cy = p.v * height;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(p.rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, p.rx * scale, p.ry * scale, 0, 0, Math.PI * 2);
      const lum = Math.round(30 + p.tone * 38);
      ctx.fillStyle = tod === 3
        ? `rgba(${lum - 8}, ${lum + 2}, ${lum}, 0.34)`
        : `rgba(${lum + 8}, ${lum + 22}, ${lum + 14}, 0.32)`;
      ctx.fill();
      ctx.restore();
    }

    // Soft caustic web ribbons
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const cColor = tod === 0 ? '255,214,176' : tod === 2 ? '218,166,120' : tod === 3 ? '255,172,88' : '156,245,222';
    ctx.strokeStyle = `rgba(${cColor}, ${tod === 3 ? 0.14 : 0.18})`;
    ctx.lineWidth = Math.max(1.2, 2.0 * scale);
    for (let i = 0; i < 18; i++) {
      const cx = (0.10 + ((i * 0.23) % 0.82)) * width + Math.sin(time * 0.5 + i) * 28 * scale;
      const cy = (0.12 + ((i * 0.17) % 0.78)) * height + Math.cos(time * 0.4 + i * 1.4) * 22 * scale;
      const rr = (38 + (i % 5) * 22 + Math.sin(time * 0.9 + i) * 8) * scale;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rr * 1.25, rr * 0.78, time * 0.08 + i, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Organic concentric ripples around the 3 strongest wave-field peaks
    const wave = simState.wave;
    const peaks = [];
    for (let y = 6; y < wave.height - 6; y += 4) {
      for (let x = 6; x < wave.width - 6; x += 4) {
        const v = Math.abs(wave.curr[y * wave.width + x]);
        if (v > 0.05) peaks.push({ v, x, y });
      }
    }
    peaks.sort((a, b) => b.v - a.v);
    ctx.save();
    for (let i = 0; i < Math.min(3, peaks.length); i++) {
      const pk = peaks[i];
      const sx = (pk.x / wave.width) * width;
      const sy = ((wave.height - 1 - pk.y) / wave.height) * height;
      for (let ring = 0; ring < 3; ring++) {
        const rr = ((time * 38 + ring * 34 + i * 17) % 130 + 14) * scale;
        const alpha = Math.max(0, (1 - rr / (144 * scale)) * 0.34);
        ctx.strokeStyle = `rgba(${cColor}, ${alpha.toFixed(3)})`;
        ctx.lineWidth = Math.max(1, (2.0 - ring * 0.45) * scale);
        ctx.beginPath();
        ctx.arc(sx, sy, rr, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Articulated koi silhouettes from O(N) boids state (SoA arrays)
    const boids = simState.boids;
    const count = Math.min(20, boids.count || boids.px.length);
    const palettes = ['#f1e7d5', '#e85a30', '#f4b938', '#f2f4f5'];
    for (let i = 0; i < count; i++) {
      const bx = (0.08 + 0.84 * (boids.px[i] / boids.width)) * width;
      const by = (0.90 - 0.80 * (boids.pz[i] / boids.depth)) * height;
      const vx = boids.vx[i];
      const vz = -boids.vz[i];
      const ang = Math.atan2(vz, vx);
      const len = (24 + (i % 5) * 4.5) * scale;
      const wag = Math.sin(time * 5.2 + i * 1.9) * 0.28;

      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(ang);

      // Drop shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
      ctx.beginPath();
      ctx.ellipse(3 * scale, 7 * scale, len * 0.56, len * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();

      // Tail fin
      ctx.fillStyle = i % 4 === 2 ? 'rgba(248, 200, 90, 0.72)' : 'rgba(244, 238, 224, 0.65)';
      ctx.beginPath();
      ctx.moveTo(-len * 0.45, 0);
      ctx.lineTo(-len * 0.86, Math.sin(wag) * len * 0.26 - len * 0.16);
      ctx.lineTo(-len * 0.74, Math.sin(wag) * len * 0.24);
      ctx.lineTo(-len * 0.86, Math.sin(wag) * len * 0.26 + len * 0.16);
      ctx.closePath();
      ctx.fill();

      // Body
      ctx.fillStyle = palettes[i % 4];
      ctx.beginPath();
      ctx.ellipse(0, 0, len * 0.52, len * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Kohaku / Tancho vermilion marking
      if (i % 4 !== 2) {
        ctx.fillStyle = '#d93d24';
        ctx.beginPath();
        ctx.ellipse(i % 4 === 3 ? len * 0.28 : -len * 0.08, 0, len * 0.14, len * 0.11, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Floating lotus pads + blossoms
    const aspect = width / Math.max(height, 1);
    for (let i = 0; i < pads.length; i++) {
      const pad = pads[i];
      const px = width * 0.5 + pad.x * Math.min(width, height) * (aspect > 1 ? 1.1 : 0.9);
      const py = height * 0.5 - pad.y * Math.min(width, height);
      const pr = pad.r * Math.min(width, height);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(pad.rot + Math.sin(time * 0.2 + i) * 0.04);
      ctx.fillStyle = tod === 3 ? 'rgba(30, 62, 40, 0.88)' : 'rgba(54, 118, 66, 0.92)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, pr, 0.22, Math.PI * 2 - 0.22);
      ctx.closePath();
      ctx.fill();
      if (i < 2) {
        ctx.fillStyle = tod === 3 ? '#c07a84' : '#f3b2be';
        for (let k = 0; k < 8; k++) {
          ctx.save();
          ctx.rotate((k * Math.PI) / 4);
          ctx.beginPath();
          ctx.ellipse(pr * 0.24, 0, pr * 0.22, pr * 0.10, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = '#f2c84b';
        ctx.beginPath();
        ctx.arc(0, 0, pr * 0.12, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Lantern warm pools at night
    if (tod === 3) {
      const lanterns = [
        [width * 0.34, height * 0.36],
        [width * 0.66, height * 0.60],
        [width * 0.52, height * 0.24]
      ];
      for (let i = 0; i < lanterns.length; i++) {
        const [lx, ly] = lanterns[i];
        const lg = ctx.createRadialGradient(lx, ly, 2, lx, ly, 110 * scale);
        lg.addColorStop(0, 'rgba(255, 224, 152, 0.95)');
        lg.addColorStop(0.2, 'rgba(255, 162, 64, 0.42)');
        lg.addColorStop(1, 'rgba(255, 130, 32, 0)');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(lx, ly, 110 * scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function renderIridescent(time, params) {
    const bg = ctx.createRadialGradient(
      width * 0.5, height * 0.42, 10,
      width * 0.5, height * 0.5, Math.max(width, height) * 0.72
    );
    bg.addColorStop(0, '#232838');
    bg.addColorStop(0.6, '#131622');
    bg.addColorStop(1, '#090b12');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Gray-Scott RD ceramic plinth projection
    const rd = simState.rd;
    const cx = width * 0.5;
    const cy = height * 0.5;
    const minDim = Math.min(width, height);
    const plinthW = minDim * 0.62;
    const plinthH = minDim * 0.16;
    const plinthY = cy + minDim * 0.24;

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, plinthY, plinthW * 0.52, plinthH * 0.54, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#1b1f29';
    ctx.fill();
    ctx.strokeStyle = 'rgba(216, 206, 190, 0.26)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Sample RD cells across plinth face
    ctx.clip();
    const step = 4;
    for (let y = 0; y < rd.height; y += step) {
      for (let x = 0; x < rd.width; x += step) {
        const v = rd.v[y * rd.width + x];
        if (v > 0.2) {
          const px = cx + (x / rd.width - 0.5) * plinthW;
          const py = plinthY + (y / rd.height - 0.5) * plinthH;
          const col = evalThinFilmRGB(0.68, params.filmThickness + v * 150, 1.38);
          ctx.fillStyle = rgbStr(col, Math.min(0.85, v * 1.1));
          ctx.beginPath();
          ctx.arc(px, py, 2.2 + v * 3.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();

    // Thin-film iridescent floating soap-glass spheres
    const orbs = [
      { ox: 0, oy: -0.02, r: 0.20, dnm: 0 },
      { ox: Math.cos(time * 0.6 + params.orbitYaw) * 0.19, oy: Math.sin(time * 0.5) * 0.09 - 0.04, r: 0.11, dnm: 95 },
      { ox: -Math.cos(time * 0.45 + params.orbitYaw) * 0.20, oy: -Math.cos(time * 0.55) * 0.08 + 0.04, r: 0.095, dnm: -75 },
      { ox: Math.sin(time * 0.7) * 0.05, oy: -0.18 + Math.sin(time * 0.8) * 0.03, r: 0.075, dnm: 145 }
    ];
    for (let i = orbs.length - 1; i >= 0; i--) {
      const o = orbs[i];
      const ox = cx + o.ox * minDim;
      const oy = cy + o.oy * minDim;
      const rr = o.r * minDim * (1 + params.pulse * 0.05);
      const cCenter = evalThinFilmRGB(0.95, params.filmThickness + o.dnm + Math.sin(time + i) * 35, 1.38);
      const cMid = evalThinFilmRGB(0.55, params.filmThickness + o.dnm + 80, 1.38);
      const cRim = evalThinFilmRGB(0.18, params.filmThickness + o.dnm + 155, 1.38);

      const sg = ctx.createRadialGradient(ox - rr * 0.3, oy - rr * 0.3, rr * 0.08, ox, oy, rr);
      sg.addColorStop(0, rgbStr(cCenter, 0.38));
      sg.addColorStop(0.58, rgbStr(cMid, 0.45));
      sg.addColorStop(0.88, rgbStr(cRim, 0.82));
      sg.addColorStop(1, rgbStr(cRim, 0.96));
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(ox, oy, rr, 0, Math.PI * 2);
      ctx.fill();

      // Studio softbox highlight arc
      ctx.strokeStyle = 'rgba(255, 252, 245, 0.78)';
      ctx.lineWidth = Math.max(2, rr * 0.045);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(ox, oy, rr * 0.76, -Math.PI * 0.82, -Math.PI * 0.50);
      ctx.stroke();
    }
  }

  function renderChladni(time, params) {
    ctx.fillStyle = '#120f0c';
    ctx.fillRect(0, 0, width, height);

    const cx = width * 0.5;
    const cy = height * 0.5;
    const radius = Math.min(width, height) * 0.37;
    const isSquare = params.plateShape === 'square';

    // Plate silhouette + radial brushed brass gradient
    ctx.save();
    ctx.beginPath();
    if (isSquare) {
      ctx.rect(cx - radius * 0.96, cy - radius * 0.96, radius * 1.92, radius * 1.92);
    } else {
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    }
    const brass = ctx.createRadialGradient(
      cx - radius * 0.32, cy - radius * 0.36, radius * 0.05,
      cx, cy, radius * 1.15
    );
    brass.addColorStop(0, '#4d3b20');
    brass.addColorStop(0.55, '#2b2113');
    brass.addColorStop(1, '#18120a');
    ctx.fillStyle = brass;
    ctx.fill();
    ctx.lineWidth = Math.max(2, radius * 0.018);
    ctx.strokeStyle = '#9e7c3c';
    ctx.stroke();
    ctx.clip();

    // Subtle concentric brass lathe rings
    ctx.strokeStyle = 'rgba(220, 180, 96, 0.06)';
    ctx.lineWidth = 1;
    for (let r = radius * 0.14; r < radius * 1.1; r += Math.max(6, radius * 0.045)) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Kintsugi gold fracture seam
    const drawCrack = (pts, lw, col) => {
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const px = cx + pts[i][0] * radius;
        const py = cy - pts[i][1] * radius;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.lineJoin = 'round';
      ctx.stroke();
    };
    const glowAlpha = 0.25 + params.pulse * 0.55;
    drawCrack(mainCrack, 6, `rgba(244, 198, 92, ${glowAlpha.toFixed(2)})`);
    drawCrack(mainCrack, 2.2, params.pulse > 0.2 ? '#fff0b2' : '#e0b34f');
    drawCrack(branchCrack, 4, `rgba(244, 198, 92, ${(glowAlpha * 0.8).toFixed(2)})`);
    drawCrack(branchCrack, 1.8, '#dfb04a');

    // Plot golden sand grains (cap loop step gracefully for software C2D)
    const gx = simState.grains.px;
    const gy = simState.grains.py;
    const count = simState.grains.count || gx.length;
    const step = count > 6500 ? 2 : 1;
    const sz = Math.max(1.4, 2.0 * dpr);
    ctx.fillStyle = params.pulse > 0.25 ? '#ffe79e' : '#e8c46a';
    for (let i = 0; i < count; i += step) {
      const px = cx + gx[i] * radius;
      const py = cy - gy[i] * radius;
      ctx.fillRect(px, py, sz, sz);
    }

    // Central brass bow anchor
    ctx.fillStyle = '#5e4620';
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(5, radius * 0.036), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d4af5a';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.restore();
  }

  return {
    backend: 'canvas2d',
    resize(w, h, nextDpr) {
      width = Math.max(1, w | 0);
      height = Math.max(1, h | 0);
      dpr = nextDpr || 1;
    },
    renderFrame(mode, time, params) {
      if (mode === 'pond') renderPond(time, params);
      else if (mode === 'iridescent') renderIridescent(time, params);
      else renderChladni(time, params);
    },
    getGlError() {
      return -1;
    },
    getContext() {
      return ctx;
    },
    dispose() {
      // No GPU resources to free
    }
  };
}
