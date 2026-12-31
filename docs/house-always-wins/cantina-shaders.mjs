// Photorealistic Raw WebGL2 HDR Shaders & Procedural PBR Textures for THE HOUSE ALWAYS WINS.
// Features:
//   - Corrugated steel bulkhead, heavy vault blast door, fluted walnut bar & oxblood tufted velvet textures
//   - pbrWall shader reacting physically to 4 dynamic HDR blade/lamp/portal lights + micro-bump + fog
//   - Wet basalt flagstone floor w/ puddle SSR, warm 2700K pendant pools, doorway spill, contact AO shadows & scorches
//   - Additive Fresnel-softened volumetric light cones w/ drifting haze wisps
//   - HDR plasma sabers, swept motion-blur trails & cinema anamorphic flare

import { compileProgram } from '../vaektor-gl2.mjs';

function hashDet(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function makeCanvasTex(gl, w, h, drawFn, opts = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  drawFn(ctx, w, h);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, opts.flipY !== false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, opts.wrap === 'clamp' ? gl.CLAMP_TO_EDGE : gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, opts.wrap === 'clamp' ? gl.CLAMP_TO_EDGE : gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);
  return tex;
}

export function createCantinaTextures(gl) {
  // Illuminated Neon Signboard: THE OBSIDIAN KRAYT / THE HOUSE ALWAYS WINS
  const signTex = makeCanvasTex(gl, 1024, 320, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#120406');
    grad.addColorStop(0.5, '#1e070b');
    grad.addColorStop(1, '#090d16');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle grime & brushed steel streaks
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = `rgba(255,255,255,${(hashDet(i * 3) * 0.025).toFixed(3)})`;
      ctx.fillRect(0, hashDet(i * 7) * h, w, 1 + hashDet(i * 11) * 2);
    }

    ctx.strokeStyle = 'rgba(255,78,48,0.28)';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.strokeStyle = 'rgba(46,200,255,0.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 20, w - 40, h - 40);

    // Corner rivets
    ctx.fillStyle = '#3b2e33';
    for (const [rx, ry] of [[30, 30], [w - 30, 30], [30, h - 30], [w - 30, h - 30]]) {
      ctx.beginPath(); ctx.arc(rx, ry, 6, 0, Math.PI * 2); ctx.fill();
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 84px "Avenir Next","Segoe UI",system-ui,sans-serif';
    ctx.shadowColor = '#ff281c';
    ctx.shadowBlur = 22;
    ctx.fillStyle = '#ff6342';
    ctx.fillText('THE OBSIDIAN KRAYT', w * 0.5, 118);
    ctx.shadowBlur = 7;
    ctx.fillStyle = '#ffd8c4';
    ctx.fillText('THE OBSIDIAN KRAYT', w * 0.5, 118);

    ctx.font = '700 42px "Avenir Next","Segoe UI",system-ui,sans-serif';
    ctx.shadowColor = '#28b8f0';
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#8ee3ff';
    ctx.fillText('THE HOUSE ALWAYS WINS', w * 0.5, 206);

    ctx.shadowBlur = 0;
    ctx.font = '600 24px ui-monospace,"SF Mono",monospace';
    ctx.fillStyle = 'rgba(255,222,162,0.88)';
    ctx.fillText('COCKTAILS  ·  HIGH STAKES  ·  LIVE DUELS', w * 0.5, 266);
  }, { wrap: 'clamp', flipY: true });

  // Hazard-striped blast lintel texture with chipped grime
  const hazardTex = makeCanvasTex(gl, 512, 64, (ctx, w, h) => {
    ctx.fillStyle = '#180c0d';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#b82e18';
    for (let x = -h; x < w + h; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x + 24, h);
      ctx.lineTo(x + 48, 0);
      ctx.lineTo(x + 24, 0);
      ctx.closePath();
      ctx.fill();
    }
    for (let i = 0; i < 80; i++) {
      ctx.fillStyle = `rgba(12,8,8,${(0.18 + hashDet(i * 19) * 0.35).toFixed(2)})`;
      ctx.fillRect(hashDet(i * 5) * w, hashDet(i * 9) * h, 4 + hashDet(i * 13) * 16, 2 + hashDet(i * 17) * 8);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(0, h - 10, w, 10);
    ctx.fillRect(0, 0, w, 8);
  }, { wrap: 'repeat', flipY: true });

  // Deeper oxblood-crimson diamond-tufted leather upholstery w/ grain & tarnished brass buttons
  const velvetTex = makeCanvasTex(gl, 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#480b14';
    ctx.fillRect(0, 0, w, h);
    const step = 64;
    for (let y = 0; y <= h; y += step) {
      for (let x = 0; x <= w; x += step) {
        const g = ctx.createRadialGradient(x + step * 0.5, y + step * 0.45, 3, x + step * 0.5, y + step * 0.5, step * 0.62);
        g.addColorStop(0, '#b82438');
        g.addColorStop(0.58, '#6e101f');
        g.addColorStop(1, '#26040a');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, step, step);
        ctx.strokeStyle = 'rgba(18,2,5,0.88)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(x, y + step * 0.5); ctx.lineTo(x + step * 0.5, y);
        ctx.lineTo(x + step, y + step * 0.5); ctx.lineTo(x + step * 0.5, y + step);
        ctx.closePath();
        ctx.stroke();
        // Specular crease edge
        ctx.strokeStyle = 'rgba(220,76,94,0.34)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x + 2, y + step * 0.5); ctx.lineTo(x + step * 0.5, y + 2);
        ctx.stroke();
        // Tarnished brass tuft button
        ctx.fillStyle = '#c2923c';
        ctx.beginPath(); ctx.arc(x + step * 0.5, y + step * 0.5, 3.2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#f5d988';
        ctx.beginPath(); ctx.arc(x + step * 0.5 - 0.8, y + step * 0.5 - 0.8, 1.2, 0, Math.PI * 2); ctx.fill();
      }
    }
    // Fine leather grain
    for (let i = 0; i < 650; i++) {
      ctx.fillStyle = `rgba(0,0,0,${(0.05 + hashDet(i * 7.3) * 0.11).toFixed(2)})`;
      ctx.fillRect(hashDet(i * 2.1) * w, hashDet(i * 5.7) * h, 2, 1);
    }
  }, { wrap: 'repeat', flipY: true });

  // Weathered corrugated industrial steel bulkhead panels + soot streaks + rivets + stencil
  const bulkheadTex = makeCanvasTex(gl, 1024, 512, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#363d4d');
    bg.addColorStop(0.55, '#4c5568');
    bg.addColorStop(1, '#282d39');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Corrugated vertical metal flutes w/ readable bevel contrast
    for (let x = 0; x < w; x += 24) {
      const fg = ctx.createLinearGradient(x, 0, x + 24, 0);
      fg.addColorStop(0, 'rgba(0,0,0,0.34)');
      fg.addColorStop(0.28, 'rgba(255,255,255,0.13)');
      fg.addColorStop(0.58, 'rgba(0,0,0,0.06)');
      fg.addColorStop(1, 'rgba(0,0,0,0.32)');
      ctx.fillStyle = fg;
      ctx.fillRect(x, 0, 24, h);
    }

    // Horizontal armored plate bands & welded seams
    for (const yBand of [0, 128, 256, 384]) {
      ctx.fillStyle = 'rgba(0,0,0,0.56)';
      ctx.fillRect(0, yBand, w, 5);
      ctx.fillStyle = 'rgba(225,235,248,0.18)';
      ctx.fillRect(0, yBand + 5, w, 2);
      // Rivet row
      for (let x = 16; x < w; x += 64) {
        ctx.fillStyle = '#181c24';
        ctx.beginPath(); ctx.arc(x, yBand + 14, 3.4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(220,232,248,0.38)';
        ctx.beginPath(); ctx.arc(x - 0.8, yBand + 13.2, 1.5, 0, Math.PI * 2); ctx.fill();
      }
    }

    // Vertical structural panel seams & recessed conduit pipes
    for (let x = 256; x < w; x += 256) {
      ctx.fillStyle = 'rgba(0,0,0,0.58)';
      ctx.fillRect(x - 4, 0, 8, h);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(x + 4, 0, 2, h);
    }

    // Drip/soot grime streaks & micro-scratches
    for (let i = 0; i < 140; i++) {
      const gx = hashDet(i * 4.3) * w;
      const gy = hashDet(i * 6.7) * h * 0.7;
      const gh = 40 + hashDet(i * 9.1) * 200;
      const gw = 2 + hashDet(i * 11.7) * 10;
      const sg = ctx.createLinearGradient(0, gy, 0, gy + gh);
      sg.addColorStop(0, `rgba(10,10,12,${(0.16 + hashDet(i * 13) * 0.24).toFixed(2)})`);
      sg.addColorStop(1, 'rgba(10,10,12,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(gx, gy, gw, gh);
    }
    // Lower damp baseboard rust/grime band
    const base = ctx.createLinearGradient(0, h - 110, 0, h);
    base.addColorStop(0, 'rgba(32,18,12,0)');
    base.addColorStop(1, 'rgba(36,18,10,0.62)');
    ctx.fillStyle = base;
    ctx.fillRect(0, h - 110, w, 110);

    // Subtle worn painted stencil
    ctx.save();
    ctx.font = '700 22px ui-monospace,"SF Mono",monospace';
    ctx.fillStyle = 'rgba(238,192,130,0.46)';
    ctx.fillText('SECTOR 09 // KRAYT VAULT', 36, 178);
    ctx.font = '600 14px ui-monospace,"SF Mono",monospace';
    ctx.fillStyle = 'rgba(182,208,228,0.34)';
    ctx.fillText('PRESSURE LOCK · AUTHORIZED SYNDICATE ONLY', 36, 200);
    ctx.restore();
  }, { wrap: 'repeat', flipY: true });

  // Heavy armored vault blast door texture
  const blastDoorTex = makeCanvasTex(gl, 512, 768, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, w, 0);
    bg.addColorStop(0, '#3a4250');
    bg.addColorStop(0.46, '#5c6678');
    bg.addColorStop(0.5, '#12151c');
    bg.addColorStop(0.54, '#5c6678');
    bg.addColorStop(1, '#3a4250');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Horizontal armored reinforcement ribs
    for (let y = 76; y < h - 60; y += 92) {
      ctx.fillStyle = 'rgba(0,0,0,0.52)';
      ctx.fillRect(18, y, w - 36, 10);
      ctx.fillStyle = 'rgba(225,235,248,0.22)';
      ctx.fillRect(18, y + 10, w - 36, 4);
      ctx.fillStyle = '#6c7688';
      ctx.fillRect(28, y + 18, w - 56, 22);
      ctx.fillStyle = 'rgba(0,0,0,0.40)';
      ctx.fillRect(28, y + 40, w - 56, 5);
    }

    // Central hydraulic seam bevel
    ctx.fillStyle = '#0e1016';
    ctx.fillRect(w * 0.5 - 10, 0, 20, h);
    ctx.strokeStyle = 'rgba(255,168,72,0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(w * 0.5 - 12, 0, 24, h);

    // Diagonal hazard kickplate at base
    ctx.save();
    ctx.beginPath(); ctx.rect(0, h - 68, w, 68); ctx.clip();
    ctx.fillStyle = '#2c2018';
    ctx.fillRect(0, h - 68, w, 68);
    ctx.fillStyle = '#d47c24';
    for (let x = -80; x < w + 80; x += 44) {
      ctx.beginPath();
      ctx.moveTo(x, h); ctx.lineTo(x + 22, h); ctx.lineTo(x + 44, h - 68); ctx.lineTo(x + 22, h - 68);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();

    // Oil drips & edge wear
    for (let i = 0; i < 95; i++) {
      const gx = hashDet(i * 3.9) * w;
      const gy = hashDet(i * 8.1) * h * 0.85;
      ctx.fillStyle = `rgba(12,10,10,${(0.12 + hashDet(i * 15) * 0.22).toFixed(2)})`;
      ctx.fillRect(gx, gy, 3 + hashDet(i * 2) * 8, 18 + hashDet(i * 6) * 90);
    }

    // Vault stencil
    ctx.textAlign = 'center';
    ctx.font = '800 32px ui-monospace,"SF Mono",monospace';
    ctx.fillStyle = 'rgba(255,204,126,0.72)';
    ctx.fillText('VAULT 07', w * 0.5 - 120, 232);
    ctx.font = '700 24px ui-monospace,"SF Mono",monospace';
    ctx.fillStyle = 'rgba(255,108,82,0.75)';
    ctx.fillText('LOCKED', w * 0.5 + 122, 232);
  }, { wrap: 'clamp', flipY: true });

  // Smoked dark walnut fluted bar front + tarnished antique brass rails
  const barWoodTex = makeCanvasTex(gl, 512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#3c2214';
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 20) {
      const g = ctx.createLinearGradient(x, 0, x + 20, 0);
      g.addColorStop(0, '#1e0f08');
      g.addColorStop(0.32, '#7d4a2a');
      g.addColorStop(0.58, '#5c331c');
      g.addColorStop(1, '#201008');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 20, h);
    }
    // Wood grain fibers
    for (let i = 0; i < 360; i++) {
      ctx.fillStyle = `rgba(0,0,0,${(0.08 + hashDet(i * 11) * 0.16).toFixed(2)})`;
      ctx.fillRect(hashDet(i * 3.1) * w, 0, 1 + hashDet(i * 7.7) * 2, h);
    }
    // Tarnished brass trim rails top & bottom
    const brass = ctx.createLinearGradient(0, 0, 0, 34);
    brass.addColorStop(0, '#cfa04c');
    brass.addColorStop(0.45, '#f4d482');
    brass.addColorStop(1, '#7a5620');
    ctx.fillStyle = brass;
    ctx.fillRect(0, 24, w, 18);
    ctx.fillRect(0, h - 46, w, 18);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(0, h - 28, w, 28);
  }, { wrap: 'repeat', flipY: true });

  // Dark veined honed obsidian-slate bar top w/ subtle mineral veins, glass rings & brass edge trim
  const barTopTex = makeCanvasTex(gl, 512, 512, (ctx, w, h) => {
    const bg = ctx.createLinearGradient(0, 0, w, 0);
    bg.addColorStop(0, '#121318');
    bg.addColorStop(0.5, '#1d1f26');
    bg.addColorStop(1, '#101216');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle stone grain & slate mottling
    for (let i = 0; i < 420; i++) {
      const gx = hashDet(i * 3.7) * w;
      const gy = hashDet(i * 7.3) * h;
      const gw = 10 + hashDet(i * 11.1) * 44;
      const gh = 6 + hashDet(i * 13.7) * 24;
      const lum = 20 + Math.floor(hashDet(i * 17.3) * 28);
      ctx.fillStyle = `rgba(${lum},${lum + 2},${lum + 7},0.16)`;
      ctx.fillRect(gx, gy, gw, gh);
    }

    // Subtle pale mineral veins
    for (let i = 0; i < 16; i++) {
      ctx.strokeStyle = `rgba(182,190,204,${(0.05 + hashDet(i * 5.9) * 0.11).toFixed(3)})`;
      ctx.lineWidth = 0.8 + hashDet(i * 9.3) * 1.4;
      ctx.beginPath();
      let vx = hashDet(i * 19.1) * w;
      let vy = hashDet(i * 23.7) * h;
      ctx.moveTo(vx, vy);
      for (let s = 0; s < 6; s++) {
        vx += (hashDet(i * 31 + s * 7) - 0.5) * 90;
        vy += (hashDet(i * 37 + s * 11) - 0.18) * 75;
        ctx.lineTo(vx, vy);
      }
      ctx.stroke();
    }

    // Faint glass condensation rings along the counter
    for (let i = 0; i < 14; i++) {
      const rx = 110 + hashDet(i * 41.3) * (w - 220);
      const ry = hashDet(i * 43.7) * h;
      const rr = 14 + hashDet(i * 47.9) * 12;
      ctx.strokeStyle = `rgba(210,224,240,${(0.04 + hashDet(i * 53.1) * 0.08).toFixed(3)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(rx, ry, rr, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Fine bartender scratch lines
    for (let i = 0; i < 90; i++) {
      ctx.strokeStyle = `rgba(255,255,255,${(0.02 + hashDet(i * 61.1) * 0.04).toFixed(3)})`;
      ctx.lineWidth = 0.6;
      const sx = hashDet(i * 67.3) * w;
      const sy = hashDet(i * 71.7) * h;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + (hashDet(i * 73.1) - 0.5) * 38, sy + (hashDet(i * 79.3) - 0.5) * 38);
      ctx.stroke();
    }

    // Tarnished brass edge trim strips along both long counter edges
    const edge = ctx.createLinearGradient(0, 0, 20, 0);
    edge.addColorStop(0, '#5c4218');
    edge.addColorStop(0.5, '#cfa04e');
    edge.addColorStop(1, '#3d2a0d');
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, 18, h);
    ctx.fillRect(w - 18, 0, 18, h);
  }, { wrap: 'repeat', flipY: true });

  return {
    signTex,
    hazardTex,
    velvetTex,
    bulkheadTex,
    blastDoorTex,
    barWoodTex,
    barTopTex,
    dispose() {
      gl.deleteTexture(signTex);
      gl.deleteTexture(hazardTex);
      gl.deleteTexture(velvetTex);
      gl.deleteTexture(bulkheadTex);
      gl.deleteTexture(blastDoorTex);
      gl.deleteTexture(barWoodTex);
      gl.deleteTexture(barTopTex);
    },
  };
}

// Wet Basalt Flagstone Floor with puddle-modulated planar SSR reflections,
// warm 2700K pendant pools, doorway mist spill, 4 dynamic HDR lights, contact AO shadows & 6 molten scorches.
export function createCantinaFloor(gl) {
  const S = 11.5;
  const verts = new Float32Array([
    -S, 0, -S,   S, 0, -S,   S, 0,  S,
    -S, 0, -S,   S, 0,  S,  -S, 0,  S,
  ]);
  const prog = compileProgram(gl, `#version 300 es
    layout(location = 0) in vec3 aPos;
    uniform mat4 uViewProj;
    out vec3 vW;
    void main() {
      vW = aPos;
      gl_Position = uViewProj * vec4(aPos, 1.0);
    }
  `, `#version 300 es
    precision highp float;
    in vec3 vW;
    uniform vec3 uCamPos;
    uniform float uTime;
    uniform float uSsrOn;
    uniform float uGtaoOn;
    uniform vec3 uLightsPos[4];
    uniform vec3 uLightsCol[4];
    uniform vec4 uScorchesPos[6]; // xyz, len
    uniform vec4 uScorchesCol[6]; // rgb, heat
    uniform vec4 uContactShadows[6]; // x, z, radius, strength
    out vec4 fragColor;

    const float PI = 3.14159265;
    float h21(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    float noise2(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x),
        mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x),
        f.y
      );
    }
    float fbm(vec2 p) {
      return noise2(p) * 0.52 + noise2(p * 2.13 + 7.1) * 0.30 + noise2(p * 4.71 - 3.3) * 0.18;
    }
    vec2 rippleGrid(vec2 uv, float t, float scale, float speed, float seed) {
      vec2 g = uv * scale;
      vec2 id = floor(g);
      vec2 f = fract(g) - 0.5;
      float r1 = h21(id + seed);
      float r2 = h21(id + seed + 19.31);
      float r3 = h21(id + seed + 47.17);
      float cyc = t * speed + r1;
      float phase = fract(cyc);
      float activeMask = step(0.34, h21(id + floor(cyc) * 7.13 + seed));
      vec2 center = (vec2(r2, r3) - 0.5) * 0.54;
      vec2 d = f - center;
      float dist = length(d);
      vec2 dir = dist > 1e-4 ? d / dist : vec2(0.0);
      float ringDist = dist - phase * 0.46;
      float env = exp(-ringDist * ringDist * 95.0) * (1.0 - phase) * (1.0 - phase) * smoothstep(0.0, 0.08, phase);
      float slope = sin(ringDist * 42.0) * env;
      float cellEdge = smoothstep(0.50, 0.33, max(abs(f.x), abs(f.y)));
      return dir * slope * cellEdge * activeMask;
    }
    float distGGX(float ndh, float r) {
      float a = r * r;
      float a2 = a * a;
      float d = ndh * ndh * (a2 - 1.0) + 1.0;
      return a2 / max(PI * d * d, 1e-5);
    }

    vec3 evalPoint(vec3 N, vec3 V, vec3 pPos, vec3 pCol, float rough, vec3 alb, vec3 F0) {
      vec3 toL = pPos - vW;
      float d2 = max(dot(toL, toL), 0.16);
      vec3 L = toL * inversesqrt(d2);
      float ndl = max(dot(N, L), 0.0);
      vec3 H = normalize(L + V);
      float D = distGGX(max(dot(N, H), 0.0), rough);
      vec3 F = F0 + (1.0 - F0) * pow(max(0.0, 1.0 - max(dot(H, V), 0.0)), 5.0);
      vec3 spec = D * F * 0.32;
      vec3 diff = (1.0 - F) * alb / PI;
      float atten = 1.0 / (0.55 + d2 * 0.32 + d2 * d2 * 0.008);
      return (diff + spec) * pCol * atten * ndl;
    }

    // Ray-hit analytical reflections for doorway portal, bar neon strips, pendant bulbs & saber cores
    vec3 traceCantinaReflection(vec3 ro, vec3 rd, float puddle) {
      vec3 refl = vec3(0.0);
      // Bar neon wall (x = -4.95)
      if (rd.x < -0.02) {
        float tx = (-4.95 - ro.x) / rd.x;
        if (tx > 0.05 && tx < 18.0) {
          vec3 hp = ro + rd * tx;
          if (hp.z > -4.8 && hp.z < 1.4 && hp.y > 0.2 && hp.y < 3.6) {
            float dyA = (hp.y - 1.54) * 9.0;
            float dyB = (hp.y - 2.16) * 9.0;
            float dyC = (hp.y - 2.78) * 9.0;
            float dyU = (hp.y - 0.88) * 6.5;
            float barA = exp(-dyA * dyA);
            float barB = exp(-dyB * dyB);
            float barC = exp(-dyC * dyC);
            float under = exp(-dyU * dyU);
            refl += (vec3(0.14, 0.72, 0.95) * barA + vec3(0.95, 0.24, 0.56) * barB + vec3(1.0, 0.58, 0.18) * barC) * 0.92;
            refl += vec3(0.95, 0.22, 0.12) * under * 0.65;
          }
        }
      }
      // Doorway glowing portal (x = 4.75, z in [-3.2, -0.9], y in [0, 3.0])
      if (rd.x > 0.02) {
        float tx = (4.75 - ro.x) / rd.x;
        if (tx > 0.05 && tx < 18.0) {
          vec3 hp = ro + rd * tx;
          if (hp.z > -3.15 && hp.z < -0.95 && hp.y > 0.0 && hp.y < 2.95) {
            float v = hp.y / 2.95;
            vec3 pCol = mix(vec3(0.95, 0.16, 0.14), vec3(0.18, 0.76, 1.0), smoothstep(0.10, 0.84, v));
            float edge = smoothstep(0.0, 0.22, 1.0 - abs(hp.z + 2.05) / 1.1);
            refl += pCol * 1.45 * edge;
          }
        }
      }
      // Back wall blast door amber seam (z = -5.45)
      if (rd.z < -0.02) {
        float tz = (-5.45 - ro.z) / rd.z;
        if (tz > 0.05 && tz < 18.0) {
          vec3 hp = ro + rd * tz;
          float dxS = (hp.x - 2.85) * 16.0;
          float seam = exp(-dxS * dxS) * step(0.0, hp.y) * step(hp.y, 4.2);
          refl += vec3(1.0, 0.52, 0.14) * seam * 1.25;
        }
      }
      // Ceiling pendant warm lamp glints (y = 3.0)
      if (rd.y > 0.04) {
        float ty = (3.0 - ro.y) / rd.y;
        if (ty > 0.05 && ty < 16.0) {
          vec3 hp = ro + rd * ty;
          float g1 = exp(-dot(hp.xz - vec2(-3.35, -2.55), hp.xz - vec2(-3.35, -2.55)) * 4.5);
          float g2 = exp(-dot(hp.xz - vec2(-3.35, -0.55), hp.xz - vec2(-3.35, -0.55)) * 4.5);
          refl += vec3(1.0, 0.68, 0.30) * (g1 + g2) * 1.15;
        }
      }
      // Specular streak glints of the 3 active blade/clash lights
      for (int i = 0; i < 3; i++) {
        vec3 toL = uLightsPos[i] - ro;
        float tProj = dot(toL, rd);
        if (tProj > 0.0) {
          vec3 closest = ro + rd * tProj;
          float d = length(closest - uLightsPos[i]);
          float glow = exp(-d * d * (3.8 - puddle * 1.9)) / (1.0 + tProj * 0.12);
          refl += uLightsCol[i] * glow * 0.34;
        }
      }
      return refl;
    }

    void main() {
      vec2 xz = vW.xz;
      // Running-bond basalt flagstone layout (natural staggered joints!)
      vec2 tileUv = xz * vec2(0.72, 1.05);
      float rowId = floor(tileUv.y);
      tileUv.x += mod(rowId, 2.0) * 0.5;
      vec2 f = abs(fract(tileUv) - 0.5);
      float grout = smoothstep(0.455, 0.494, max(f.x, f.y));
      float bevel = smoothstep(0.39, 0.46, max(f.x, f.y)) * (1.0 - grout);
      float tileId = h21(floor(tileUv));

      // Mineral stone grain, damp puddles & micro-relief
      float wetNoise = fbm(xz * 0.54 + 2.4);
      float puddle = smoothstep(0.44, 0.70, wetNoise);
      float fine = fbm(xz * 4.8);
      float speck = noise2(xz * 18.0);
      vec2 gGrad = vec2(
        noise2(xz * 3.8) - 0.5 + (tileUv.x > 0.0 ? 0.0 : 0.0),
        noise2(xz * 3.8 + 11.7) - 0.5
      );
      vec2 ripple = vec2(0.0);
      if (puddle > 0.32) {
        float ripMask = smoothstep(0.32, 0.58, puddle);
        float doorDist2 = dot(xz - vec2(3.8, -2.05), xz - vec2(3.8, -2.05));
        float doorBoost = 0.65 + 0.85 * exp(-doorDist2 * 0.075);
        vec2 ripA = rippleGrid(xz, uTime, 1.35, 0.82, 3.7);
        vec2 ripB = rippleGrid(xz + vec2(0.37, 0.61), uTime + 0.43, 2.05, 1.08, 17.9);
        ripple = (ripA * 0.68 + ripB * 0.52) * ripMask * doorBoost * 0.14;
      }
      vec3 N = normalize(vec3(
        gGrad.x * (0.085 - puddle * 0.068) + (fine - 0.5) * 0.04 + ripple.x,
        1.0,
        gGrad.y * (0.085 - puddle * 0.068) + (speck - 0.5) * 0.03 + ripple.y
      ));
      vec3 V = normalize(uCamPos - vW);
      float ndv = max(dot(N, V), 1e-4);

      // Rich dark wet slate/basalt stone (NOT pitch black!)
      vec3 stoneCol = mix(vec3(0.056, 0.058, 0.068), vec3(0.092, 0.088, 0.096), tileId);
      vec3 alb = stoneCol * (0.82 + fine * 0.34 + speck * 0.14) * (1.0 - grout * 0.72) * (1.0 - puddle * 0.28) * (1.0 - bevel * 0.18);
      float rough = mix(clamp(0.46 + fine * 0.22 + grout * 0.34, 0.28, 0.90), 0.085, puddle);
      vec3 F0 = mix(vec3(0.042), vec3(0.072), puddle);

      // Architectural contact AO around bar, walls, & throne dais
      float ao = 1.0;
      if (uGtaoOn > 0.5) {
        float dBar = max(0.0, xz.x - (-3.65));
        float dWallZ = max(0.0, xz.y - (-5.15));
        float dWallX = max(0.0, 5.0 - xz.x);
        float dThrone = max(0.0, length(xz - vec2(1.55, -3.25)) - 1.55);
        ao *= mix(0.40, 1.0, smoothstep(0.0, 1.05, dBar));
        ao *= mix(0.42, 1.0, smoothstep(0.0, 1.15, dWallZ));
        ao *= mix(0.42, 1.0, smoothstep(0.0, 1.05, dWallX));
        ao *= mix(0.48, 1.0, smoothstep(0.0, 0.85, dThrone));
      }

      // Dynamic elliptical soft contact shadows under boots & barstools
      float cShadow = 1.0;
      for (int i = 0; i < 6; i++) {
        float r = uContactShadows[i].z;
        float str = uContactShadows[i].w;
        if (r > 0.01 && str > 0.001) {
          vec2 d = (xz - uContactShadows[i].xy) / r;
          float s = exp(-dot(d, d) * 1.9);
          cShadow *= (1.0 - s * str);
        }
      }
      ao *= cShadow;

      vec3 col = alb * vec3(0.46, 0.49, 0.62) * ao;

      // Dynamic HDR lights (sabers + clash + portal)
      for (int i = 0; i < 4; i++) {
        col += evalPoint(N, V, uLightsPos[i], uLightsCol[i], rough, alb, F0) * ao;
      }

      // Warm 2700K pools directly under both bar pendant lamps
      vec3 lampA = vec3(-3.35, 2.95, -2.55);
      vec3 lampB = vec3(-3.35, 2.95, -0.55);
      col += evalPoint(N, V, lampA, vec3(1.15, 0.72, 0.34), rough, alb, F0) * ao;
      col += evalPoint(N, V, lampB, vec3(1.15, 0.72, 0.34), rough, alb, F0) * ao;

      // Subtle warm golden throne dais bounce + bar under-glow + doorway floor spill
      float throneGlow = exp(-dot(xz - vec2(1.55, -2.45), xz - vec2(1.55, -2.45)) * 0.22);
      col += alb * vec3(0.65, 0.44, 0.22) * throneGlow * 0.85 * ao;
      float barBleed = exp(-max(0.0, xz.x + 3.65) * 1.15) * smoothstep(2.6, 0.0, abs(xz.y + 1.6));
      col += vec3(0.45, 0.09, 0.07) * barBleed * 0.30 * ao;
      float doorSpill = exp(-dot(xz - vec2(4.0, -2.05), xz - vec2(4.0, -2.05)) * 0.24);
      col += mix(vec3(0.58, 0.14, 0.12), vec3(0.18, 0.56, 0.85), clamp((xz.y + 2.8) * 0.35, 0.0, 1.0)) * doorSpill * 0.38 * ao;

      // Wet planar SSR reflections modulated by puddle mask & Schlick Fresnel
      if (uSsrOn > 0.5) {
        vec3 R = reflect(-V, N);
        float fres = 0.06 + 0.94 * pow(max(0.0, 1.0 - ndv), 4.0);
        float mask = mix(0.20, 0.95, puddle) * (1.0 - grout * 0.88) * fres;
        col += traceCantinaReflection(vW + vec3(0.0, 0.02, 0.0), R, puddle) * mask * 0.88 * ao;
      }

      // Cooling molten blade scorch decals
      for (int i = 0; i < 6; i++) {
        float len = uScorchesPos[i].w;
        float heat = uScorchesCol[i].w;
        if (len > 0.01 && heat > 0.001) {
          vec2 d = xz - uScorchesPos[i].xz;
          float ang = uScorchesPos[i].y;
          float ca = cos(ang), sa = sin(ang);
          vec2 lp = vec2(d.x * ca - d.y * sa, d.x * sa + d.y * ca);
          float qx = abs(lp.x) - len * 0.5;
          float dist = length(vec2(max(qx, 0.0), lp.y));
          float burn = exp(-dist * 18.0);
          float core = exp(-dist * 54.0);
          col *= mix(1.0, 0.16, burn * 0.86);
          col += uScorchesCol[i].rgb * (core * 3.6 + burn * 0.85) * heat;
        }
      }

      float edgeFade = exp(-dot(xz, xz) * 0.0055);
      fragColor = vec4(clamp(col * edgeFade, vec3(0.0), vec3(8.0)), 1.0);
    }
  `);

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const U = (n) => gl.getUniformLocation(prog, n);
  const uVP = U('uViewProj'), uCam = U('uCamPos'), uTime = U('uTime');
  const uSsr = U('uSsrOn'), uGtao = U('uGtaoOn');
  const uLPos = U('uLightsPos'), uLCol = U('uLightsCol');
  const uSPos = U('uScorchesPos'), uSCol = U('uScorchesCol');
  const uCSh = U('uContactShadows');

  const lPosArr = new Float32Array(12);
  const lColArr = new Float32Array(12);
  const sPosArr = new Float32Array(24);
  const sColArr = new Float32Array(24);
  const cShArr = new Float32Array(24);

  return {
    draw(cam, time, opts = {}) {
      lPosArr.fill(0); lColArr.fill(0);
      const lights = opts.lights || [];
      for (let i = 0; i < Math.min(4, lights.length); i++) {
        lPosArr.set(lights[i].pos, i * 3);
        lColArr.set(lights[i].col, i * 3);
      }
      sPosArr.fill(0); sColArr.fill(0);
      const scorches = opts.scorches || [];
      for (let i = 0; i < Math.min(6, scorches.length); i++) {
        const sc = scorches[i];
        sPosArr[i * 4] = sc.pos[0];
        sPosArr[i * 4 + 1] = sc.yaw;
        sPosArr[i * 4 + 2] = sc.pos[2];
        sPosArr[i * 4 + 3] = sc.len;
        sColArr[i * 4] = sc.col[0];
        sColArr[i * 4 + 1] = sc.col[1];
        sColArr[i * 4 + 2] = sc.col[2];
        sColArr[i * 4 + 3] = sc.heat;
      }
      cShArr.fill(0);
      const shadows = opts.contactShadows || [];
      for (let i = 0; i < Math.min(6, shadows.length); i++) {
        cShArr.set(shadows[i], i * 4);
      }
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.uniformMatrix4fv(uVP, false, cam.viewProj);
      gl.uniform3fv(uCam, cam.eye);
      gl.uniform1f(uTime, time);
      gl.uniform1f(uSsr, opts.ssr ? 1.0 : 0.0);
      gl.uniform1f(uGtao, opts.gtao ? 1.0 : 0.0);
      gl.uniform3fv(uLPos, lPosArr);
      gl.uniform3fv(uLCol, lColArr);
      gl.uniform4fv(uSPos, sPosArr);
      gl.uniform4fv(uSCol, sColArr);
      gl.uniform4fv(uCSh, cShArr);
      gl.disable(gl.CULL_FACE);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.enable(gl.CULL_FACE);
    },
    dispose() {
      gl.deleteBuffer(vbo);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(prog);
    },
  };
}

// Textured quad helper: 'textured' | 'pbrWall' | 'portal' | 'flare'
export function createTexturedQuad(gl, mode = 'textured') {
  const quad = new Float32Array([
    -0.5, -0.5, 0, 0, 0,
     0.5, -0.5, 0, 1, 0,
     0.5,  0.5, 0, 1, 1,
    -0.5, -0.5, 0, 0, 0,
     0.5,  0.5, 0, 1, 1,
    -0.5,  0.5, 0, 0, 1,
  ]);
  const fsSrc = mode === 'portal' ? `#version 300 es
    precision highp float;
    in vec2 vUv;
    uniform float uTime;
    uniform float uIntensity;
    out vec4 fragColor;
    float h21(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    float n2(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
    }
    float fbm(vec2 p) {
      return n2(p) * 0.56 + n2(p * 2.17 + 4.3) * 0.29 + n2(p * 4.53 - 2.1) * 0.15;
    }
    float rainLayer(vec2 uv, float cols, float rows, float speed, float slant) {
      vec2 suv = vec2(uv.x + uv.y * slant, uv.y);
      float colId = floor(suv.x * cols);
      float colSeed = h21(vec2(colId, 17.3));
      float colSpeed = speed * (0.72 + colSeed * 0.62);
      float yShift = colSeed * 19.7 + uTime * colSpeed;
      vec2 st = vec2(suv.x * cols, suv.y * rows + yShift);
      vec2 id = floor(st);
      vec2 f = fract(st);
      float cellSeed = h21(id + colId * 3.1);
      float xOff = 0.22 + h21(id + vec2(5.7, 1.9)) * 0.56;
      float streak = smoothstep(0.055, 0.0, abs(f.x - xOff)) * smoothstep(0.0, 0.18, f.y) * smoothstep(0.92, 0.22, f.y);
      return streak * step(0.62, cellSeed);
    }
    float trafficStreak(vec2 uv, float laneY, float ySharp, float xHead, float dir, float trailFade) {
      float dx = (uv.x - xHead) * dir;
      float head = exp(-dx * dx * 950.0);
      float tail = exp(min(dx, 0.0) * trailFade) * smoothstep(0.012, -0.004, dx);
      float glow = exp(-dx * dx * 42.0) * 0.24;
      float dy = (uv.y - laneY) * ySharp;
      float band = exp(-dy * dy);
      return (head * 0.95 + tail * 0.55 + glow) * band;
    }
    void main() {
      vec2 p = vUv - 0.5;
      // 3D receding exterior alley perspective coordinates
      float horizon = -0.10;
      vec2 ap = vec2(p.x, p.y - horizon);
      float depth = max(0.18, max(abs(ap.x) * 2.15, abs(ap.y) * 1.45));

      // Dark rainy night alley backdrop with smooth foggy horizon transition (zero hard seam!)
      vec3 skyCol = mix(vec3(0.008, 0.014, 0.028), vec3(0.026, 0.062, 0.115), smoothstep(0.18, 0.90, vUv.y));
      vec3 groundCol = mix(vec3(0.010, 0.006, 0.014), vec3(0.036, 0.012, 0.018), smoothstep(0.45, 0.0, vUv.y));
      vec3 col = mix(groundCol, skyCol, smoothstep(0.24, 0.50, vUv.y));

      // Receding dark steel doorway pilasters & perspective corridor ribs
      float ribBand = smoothstep(0.76, 0.90, abs(fract(depth * 5.2) - 0.5) * 2.0);
      float isWall = smoothstep(0.28, 0.54, abs(ap.x) * 1.85);
      float ceilMask = smoothstep(0.32, 0.56, ap.y);
      float structMask = clamp(isWall + ceilMask * 0.85, 0.0, 1.0);
      vec3 steelCol = vec3(0.022, 0.028, 0.042) * (0.45 + 0.55 * ribBand) * (1.0 - depth * 0.52);
      col = mix(col, steelCol, structMask * (0.76 + ribBand * 0.20));

      // Crisp distant cyber-alley neon signage (core + soft colored halo)
      float dA = length(max(abs(vUv - vec2(0.34, 0.62)) - vec2(0.010, 0.068), 0.0));
      float dB = length(max(abs(vUv - vec2(0.68, 0.56)) - vec2(0.008, 0.092), 0.0));
      float dC = length(max(abs(vUv - vec2(0.50, 0.80)) - vec2(0.105, 0.006), 0.0));
      col += vec3(0.14, 0.72, 1.0) * (exp(-dA * 95.0) * 1.15 + exp(-dA * 18.0) * 0.24);
      col += vec3(1.0, 0.18, 0.16) * (exp(-dB * 98.0) * 1.12 + exp(-dB * 18.0) * 0.22);
      col += vec3(0.95, 0.62, 0.26) * (exp(-dC * 105.0) * 0.90 + exp(-dC * 20.0) * 0.18);

      // Passing distant hover-traffic light streaks across the mid-alley horizon
      float alleyOpen = 1.0 - isWall * 0.88;
      float t1x = 1.25 - fract(uTime * 0.17 + 0.13) * 1.50;
      float t2x = -0.25 + fract(uTime * 0.11 + 0.57) * 1.50;
      float t3x = -0.30 + fract(uTime * 0.068 + 0.81) * 1.60;
      float lane1 = trafficStreak(vUv, 0.435, 125.0, t1x, -1.0, 10.5);
      float lane2 = trafficStreak(vUv, 0.478, 140.0, t2x,  1.0, 12.0);
      float lane3 = trafficStreak(vUv, 0.525, 150.0, t3x,  1.0, 13.5);
      col += (vec3(1.0, 0.20, 0.18) * lane1
            + vec3(0.28, 0.86, 1.0) * lane2
            + vec3(1.0, 0.68, 0.28) * lane3) * alleyOpen * 0.72;

      // Wet street neon reflection streaks below horizon
      if (vUv.y < 0.42) {
        float wRipple = n2(vec2(vUv.x * 18.0, vUv.y * 46.0 - uTime * 2.4)) * 0.55 + 0.45;
        float bx = (vUv.x - 0.34) * 6.8;
        float rx = (vUv.x - 0.68) * 6.4;
        float rBlue = exp(-bx * bx) * smoothstep(0.0, 0.34, vUv.y) * smoothstep(0.42, 0.28, vUv.y);
        float rRed  = exp(-rx * rx) * smoothstep(0.0, 0.34, vUv.y) * smoothstep(0.42, 0.28, vUv.y);
        col += (vec3(0.14, 0.64, 0.96) * rBlue + vec3(0.98, 0.16, 0.14) * rRed) * wRipple * 0.56;
      }

      // Layered drifting volumetric street mist lit cyan/crimson
      float mist1 = fbm(vec2(vUv.x * 3.1 + uTime * 0.14, vUv.y * 2.4 - uTime * 0.06));
      float mist2 = fbm(vec2(vUv.x * 5.8 - uTime * 0.11, vUv.y * 3.8 + uTime * 0.05));
      float mistMask = smoothstep(0.0, 0.44, 1.0 - abs(vUv.y - 0.32) * 1.40);
      vec3 mistTint = mix(vec3(0.72, 0.15, 0.15), vec3(0.15, 0.58, 0.92), smoothstep(0.18, 0.72, vUv.y));
      col += mistTint * (mist1 * 0.58 + mist2 * 0.42) * mistMask * 0.22;

      // Periodic distant sheet-lightning flash (~9.8s cycle, subtle double-pulse)
      float lPhase = mod(uTime + 3.2, 9.8);
      float lp1 = lPhase - 0.14;
      float lp2 = lPhase - 0.36;
      float lightning = clamp(exp(-lp1 * lp1 * 180.0) + exp(-lp2 * lp2 * 95.0) * 0.62, 0.0, 1.0);
      float skyOpen = smoothstep(0.42, 0.86, vUv.y) * (1.0 - structMask * 0.68);
      float wallGlint = structMask * ribBand * smoothstep(0.12, 0.85, vUv.y) * 0.16;
      col += vec3(0.24, 0.42, 0.72) * lightning * (skyOpen * 0.42 + wallGlint);
      col += vec3(0.12, 0.24, 0.44) * lightning * smoothstep(0.44, 0.14, vUv.y) * 0.12;

      // Organic randomized diagonal rain streaks catching exterior neon & distant lightning
      float r1 = rainLayer(vUv, 34.0, 3.8, 3.4, -0.22);
      float r2 = rainLayer(vUv + vec2(0.43, 0.17), 56.0, 5.2, 5.1, -0.19);
      vec3 rainCol = mix(vec3(1.0, 0.42, 0.36), vec3(0.48, 0.84, 1.0), smoothstep(0.18, 0.82, vUv.y));
      col += mix(rainCol, vec3(0.68, 0.84, 1.0), lightning * 0.55) * (r1 * 0.26 + r2 * 0.18) * (1.0 + lightning * 0.45);

      // 4-edge metallic doorway AO frame vignette
      float aoX = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
      float aoY = smoothstep(0.0, 0.09, vUv.y) * smoothstep(1.0, 0.85, vUv.y);
      float frameAo = mix(0.20, 1.0, aoX * aoY);
      col *= frameAo * uIntensity;
      // Subtle center atmospheric glow spill
      float centerGlow = exp(-dot(p * vec2(2.1, 1.9), p * vec2(2.1, 1.9)));
      col += mix(vec3(0.26, 0.06, 0.06), vec3(0.06, 0.20, 0.32), smoothstep(-0.3, 0.3, p.y)) * centerGlow * 0.10 * uIntensity;
      fragColor = vec4(clamp(col, vec3(0.0), vec3(4.0)), 1.0);
    }
  ` : mode === 'flare' ? `#version 300 es
    precision highp float;
    in vec2 vUv;
    uniform vec3 uTint;
    uniform float uIntensity;
    out vec4 fragColor;
    void main() {
      vec2 p = vUv - 0.5;
      float streak = exp(-abs(p.y) * 44.0) * exp(-abs(p.x) * 3.6);
      float streakThin = exp(-abs(p.y) * 115.0) * exp(-abs(p.x) * 2.0);
      float core = exp(-dot(p * vec2(20.0, 20.0), p * vec2(20.0, 20.0)));
      float halo = exp(-dot(p * vec2(7.5, 7.5), p * vec2(7.5, 7.5))) * 0.20;
      vec3 col = mix(uTint, vec3(1.0, 0.97, 0.94), core * 0.82) * (core * 1.15 + halo + streak * 0.62 + streakThin * 0.96) * uIntensity;
      fragColor = vec4(col, 1.0);
    }
  ` : mode === 'pbrWall' ? `#version 300 es
    precision highp float;
    in vec2 vUv;
    in vec3 vW;
    in vec3 vN;
    uniform sampler2D uTex;
    uniform vec2 uUvRepeat;
    uniform vec3 uCamPos;
    uniform vec3 uLightsPos[4];
    uniform vec3 uLightsCol[4];
    uniform float uRough;
    uniform float uMetal;
    uniform float uAmbient;
    out vec4 fragColor;
    const float PI = 3.14159265;
    float distGGX(float ndh, float r) {
      float a = r * r; float a2 = a * a;
      float d = ndh * ndh * (a2 - 1.0) + 1.0;
      return a2 / max(PI * d * d, 1e-5);
    }
    void main() {
      vec2 uv = vUv * uUvRepeat;
      vec3 c = texture(uTex, uv).rgb;
      vec3 alb = pow(max(c, vec3(0.0)), vec3(2.2));
      float luma = dot(c, vec3(0.299, 0.587, 0.114));
      // Subtle derivative micro-bump from texture luminance!
      vec3 N = normalize(vN);
      vec3 dpdx = dFdx(vW);
      vec3 dpdy = dFdy(vW);
      vec3 r1 = cross(dpdy, N);
      vec3 r2 = cross(N, dpdx);
      float det = dot(dpdx, r1);
      if (abs(det) > 1e-7) {
        vec3 grad = (dFdx(luma) * r1 + dFdy(luma) * r2) / det;
        float gl2 = length(grad);
        if (gl2 > 1e-5) N = normalize(N - (grad / gl2) * min(gl2 * 0.18, 0.28));
      }
      vec3 V = normalize(uCamPos - vW);
      float rough = clamp(uRough + (0.5 - luma) * 0.22, 0.22, 0.92);
      vec3 F0 = mix(vec3(0.04), alb, uMetal);
      // Warm-cantina / cool-slate dual hemisphere bounce + subtle vertical height AO
      float vAo = mix(0.68, 1.0, smoothstep(0.0, 1.6, vW.y)) * mix(1.0, 0.72, smoothstep(3.8, 5.6, vW.y));
      vec3 hemi = mix(vec3(0.32, 0.24, 0.20), vec3(0.28, 0.36, 0.50), N.y * 0.5 + 0.5);
      vec3 col = alb * hemi * uAmbient * vAo;
      for (int i = 0; i < 4; i++) {
        vec3 toL = uLightsPos[i] - vW;
        float d2 = max(dot(toL, toL), 0.28);
        vec3 L = toL * inversesqrt(d2);
        float ndl = max(dot(N, L), 0.0);
        vec3 H = normalize(L + V);
        float D = distGGX(max(dot(N, H), 0.0), rough);
        vec3 F = F0 + (1.0 - F0) * pow(1.0 - max(dot(H, V), 0.0), 5.0);
        vec3 kD = (1.0 - F) * (1.0 - uMetal);
        float atten = 1.0 / (0.55 + d2 * 0.14 + d2 * d2 * 0.002);
        col += (kD * alb / PI + D * F * 0.36) * uLightsCol[i] * atten * ndl;
      }
      float dist = length(uCamPos - vW);
      float fogF = 1.0 - exp(-pow(dist * 0.028, 2.0));
      col = mix(col, vec3(0.022, 0.026, 0.042), clamp(fogF, 0.0, 0.62));
      fragColor = vec4(clamp(col, vec3(0.0), vec3(6.0)), 1.0);
    }
  ` : `#version 300 es
    precision highp float;
    in vec2 vUv;
    uniform sampler2D uTex;
    uniform float uEmissive;
    out vec4 fragColor;
    void main() {
      vec3 c = texture(uTex, vUv).rgb;
      fragColor = vec4(pow(c, vec3(2.2)) * uEmissive, 1.0);
    }
  `;

  const prog = compileProgram(gl, `#version 300 es
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec2 aUv;
    uniform mat4 uViewProj;
    uniform mat4 uModel;
    out vec2 vUv;
    out vec3 vW;
    out vec3 vN;
    void main() {
      vUv = aUv;
      vec4 wp = uModel * vec4(aPos, 1.0);
      vW = wp.xyz;
      vN = normalize(mat3(uModel) * vec3(0.0, 0.0, 1.0));
      gl_Position = uViewProj * wp;
    }
  `, fsSrc);

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
  gl.bindVertexArray(null);

  const U = (n) => gl.getUniformLocation(prog, n);
  const uVP = U('uViewProj'), uM = U('uModel'), uTex = U('uTex'), uEm = U('uEmissive');
  const uTime = U('uTime'), uInt = U('uIntensity'), uTint = U('uTint');
  const uRep = U('uUvRepeat'), uCam = U('uCamPos'), uLPos = U('uLightsPos'), uLCol = U('uLightsCol');
  const uRough = U('uRough'), uMetal = U('uMetal'), uAmb = U('uAmbient');
  const lPosArr = new Float32Array(12);
  const lColArr = new Float32Array(12);

  function makeModel(pos, size, rotY = 0) {
    const c = Math.cos(rotY), s = Math.sin(rotY);
    const sx = size[0], sy = size[1];
    return new Float32Array([
      c * sx,  0, -s * sx, 0,
      0,       sy, 0,      0,
      s,       0,  c,      0,
      pos[0],  pos[1], pos[2], 1,
    ]);
  }

  return {
    draw(cam, pos, size, rotY = 0, opts = {}) {
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.uniformMatrix4fv(uVP, false, cam.viewProj);
      gl.uniformMatrix4fv(uM, false, opts.model || makeModel(pos, size, rotY));
      if (mode === 'portal') {
        gl.uniform1f(uTime, opts.time ?? 0);
        gl.uniform1f(uInt, opts.intensity ?? 1.25);
      } else if (mode === 'flare') {
        gl.uniform3fv(uTint, opts.tint ?? [0.62, 0.85, 1.0]);
        gl.uniform1f(uInt, opts.intensity ?? 1.0);
      } else if (mode === 'pbrWall') {
        lPosArr.fill(0); lColArr.fill(0);
        const lights = opts.lights || [];
        for (let i = 0; i < Math.min(4, lights.length); i++) {
          lPosArr.set(lights[i].pos, i * 3);
          lColArr.set(lights[i].col, i * 3);
        }
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, opts.tex);
        gl.uniform1i(uTex, 0);
        gl.uniform2fv(uRep, opts.repeat ?? [1, 1]);
        gl.uniform3fv(uCam, cam.eye);
        gl.uniform3fv(uLPos, lPosArr);
        gl.uniform3fv(uLCol, lColArr);
        gl.uniform1f(uRough, opts.roughness ?? 0.62);
        gl.uniform1f(uMetal, opts.metalness ?? 0.35);
        gl.uniform1f(uAmb, opts.ambient ?? 0.28);
      } else {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, opts.tex);
        gl.uniform1i(uTex, 0);
        gl.uniform1f(uEm, opts.emissive ?? 1.45);
      }
      gl.disable(gl.CULL_FACE);
      if (mode === 'flare') {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.depthMask(false);
        gl.disable(gl.DEPTH_TEST);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      if (mode === 'flare') {
        gl.enable(gl.DEPTH_TEST);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }
      gl.enable(gl.CULL_FACE);
    },
    dispose() {
      gl.deleteBuffer(vbo);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(prog);
    },
  };
}

// Additive Fresnel-softened volumetric light cone/shaft for pendant lamps & doorway mist
export function createLightCone(gl, segs = 24) {
  const verts = [];
  const idx = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    // Top ring (v=0, radius=1) & bottom ring (v=1, radius=1 — tapered in shader)
    verts.push(c, 0, s, c, 0, s, i / segs, 0);
    verts.push(c, -1, s, c, 0, s, i / segs, 1);
  }
  for (let i = 0; i < segs; i++) {
    const b = i * 2;
    idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3);
  }
  const prog = compileProgram(gl, `#version 300 es
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec3 aNorm;
    layout(location = 2) in vec2 aUv;
    uniform mat4 uViewProj;
    uniform vec3 uApex;
    uniform float uRTop;
    uniform float uRBot;
    uniform float uHeight;
    out vec3 vW;
    out vec3 vN;
    out vec2 vUv;
    void main() {
      float r = mix(uRTop, uRBot, aUv.y);
      vec3 lp = vec3(aPos.x * r, aPos.y * uHeight, aPos.z * r);
      vec3 wp = uApex + lp;
      vW = wp;
      vN = normalize(aNorm);
      vUv = aUv;
      gl_Position = uViewProj * vec4(wp, 1.0);
    }
  `, `#version 300 es
    precision highp float;
    in vec3 vW;
    in vec3 vN;
    in vec2 vUv;
    uniform vec3 uCamPos;
    uniform vec3 uColor;
    uniform float uIntensity;
    uniform float uTime;
    out vec4 fragColor;
    float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float n2(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
    }
    void main() {
      vec3 V = normalize(uCamPos - vW);
      float edgeSoft = pow(abs(dot(normalize(vN), V)), 1.65);
      float vertFade = smoothstep(0.0, 0.14, vUv.y) * pow(max(0.0, 1.0 - vUv.y), 1.85);
      float haze = 0.72 + 0.28 * n2(vec2(vUv.x * 6.0 + uTime * 0.12, vUv.y * 3.5 - uTime * 0.18));
      vec3 col = uColor * edgeSoft * vertFade * haze * uIntensity;
      fragColor = vec4(col, 1.0);
    }
  `);

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
  const ibo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
  gl.bindVertexArray(null);

  const U = (n) => gl.getUniformLocation(prog, n);
  const uVP = U('uViewProj'), uApex = U('uApex'), uRT = U('uRTop'), uRB = U('uRBot');
  const uH = U('uHeight'), uCam = U('uCamPos'), uCol = U('uColor'), uInt = U('uIntensity'), uTime = U('uTime');

  return {
    draw(cam, apex, rTop, rBot, height, color, intensity, time) {
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.uniformMatrix4fv(uVP, false, cam.viewProj);
      gl.uniform3fv(uApex, apex);
      gl.uniform1f(uRT, rTop);
      gl.uniform1f(uRB, rBot);
      gl.uniform1f(uH, height);
      gl.uniform3fv(uCam, cam.eye);
      gl.uniform3fv(uCol, color);
      gl.uniform1f(uInt, intensity);
      gl.uniform1f(uTime, time);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
      gl.enable(gl.CULL_FACE);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    },
    dispose() {
      gl.deleteBuffer(vbo);
      gl.deleteBuffer(ibo);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(prog);
    },
  };
}

// Additive HDR Plasma Saber Beam & Swept Motion-Blur Trail renderer (2 draw calls total!)
export function createSaberSystem(gl) {
  const prog = compileProgram(gl, `#version 300 es
    layout(location = 0) in vec3 aPos;
    layout(location = 1) in vec2 aUv;
    uniform mat4 uViewProj;
    out vec2 vUv;
    void main() {
      vUv = aUv;
      gl_Position = uViewProj * vec4(aPos, 1.0);
    }
  `, `#version 300 es
    precision highp float;
    in vec2 vUv;
    uniform vec3 uColor;
    uniform vec3 uCoreColor;
    uniform float uIntensity;
    uniform float uIsTrail;
    uniform float uTime;
    out vec4 fragColor;
    void main() {
      if (uIsTrail > 0.5) {
        float along = smoothstep(0.0, 0.2, vUv.x) * (1.0 - smoothstep(0.75, 1.0, vUv.x));
        float wake = pow(max(0.0, 1.0 - vUv.y), 1.9);
        vec3 col = mix(uColor, uCoreColor, wake * 0.28) * wake * along * uIntensity * 0.72;
        fragColor = vec4(col, 1.0);
      } else {
        float across = abs(vUv.x - 0.5) * 2.0;
        float tipFade = smoothstep(1.0, 0.88, vUv.y) * smoothstep(0.0, 0.04, vUv.y);
        float core = exp(-across * across * 18.0);
        float inner = exp(-across * across * 4.5);
        float outer = pow(max(0.0, 1.0 - across), 2.3);
        float hum = sin(uTime * 47.0 + vUv.y * 22.0) * 0.50
                  + sin(uTime * 73.0 - vUv.y * 41.0) * 0.35
                  + sin(uTime * 119.0 + vUv.y * 67.0) * 0.15;
        float glowMod = 1.0 + hum * 0.075;
        float crackleBand = smoothstep(0.08, 0.28, across) * (1.0 - smoothstep(0.55, 0.98, across));
        float crackleWave = sin(vUv.y * 88.0 - uTime * 38.0) * sin(vUv.y * 143.0 + uTime * 61.0);
        float crackle = max(0.0, crackleWave) * crackleBand * 0.09;
        vec3 col = (uCoreColor * core * 3.0 + uColor * (inner * 1.40 * glowMod + outer * 0.92 * glowMod + crackle)) * tipFade * uIntensity;
        fragColor = vec4(col, 1.0);
      }
    }
  `);

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(6 * 5), gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
  gl.bindVertexArray(null);

  const U = (n) => gl.getUniformLocation(prog, n);
  const uVP = U('uViewProj'), uCol = U('uColor'), uCore = U('uCoreColor'), uInt = U('uIntensity'), uTrail = U('uIsTrail'), uTime = U('uTime');
  const buf = new Float32Array(30);

  function sub3(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function cross3(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function norm3(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }

  function writeQuad(p0, p1, p2, p3) {
    const set = (o, p, u, v) => { buf[o] = p[0]; buf[o + 1] = p[1]; buf[o + 2] = p[2]; buf[o + 3] = u; buf[o + 4] = v; };
    set(0,  p0, 0, 0); set(5,  p1, 1, 0); set(10, p2, 1, 1);
    set(15, p0, 0, 0); set(20, p2, 1, 1); set(25, p3, 0, 1);
  }

  return {
    drawBlade(cam, start, end, color, width = 0.125, intensity = 0.94, coreColor = [0.96, 0.99, 1.0], time = 0) {
      const axis = sub3(end, start);
      const mid = [(start[0] + end[0]) * 0.5, (start[1] + end[1]) * 0.5, (start[2] + end[2]) * 0.5];
      const toCam = sub3(cam.eye, mid);
      const side = norm3(cross3(axis, toCam));
      const hw = width * 0.5;
      const p0 = [start[0] - side[0] * hw, start[1] - side[1] * hw, start[2] - side[2] * hw];
      const p1 = [start[0] + side[0] * hw, start[1] + side[1] * hw, start[2] + side[2] * hw];
      const p2 = [end[0]   + side[0] * hw, end[1]   + side[1] * hw, end[2]   + side[2] * hw];
      const p3 = [end[0]   - side[0] * hw, end[1]   - side[1] * hw, end[2]   - side[2] * hw];
      writeQuad(p0, p1, p2, p3);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf);
      gl.uniformMatrix4fv(uVP, false, cam.viewProj);
      gl.uniform3fv(uCol, color);
      gl.uniform3fv(uCore, coreColor);
      gl.uniform1f(uInt, intensity);
      gl.uniform1f(uTrail, 0.0);
      gl.uniform1f(uTime, time);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.enable(gl.CULL_FACE);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    },
    drawTrail(cam, curStart, curEnd, prevStart, prevEnd, color, intensity = 0.85) {
      writeQuad(curStart, curEnd, prevEnd, prevStart);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf);
      gl.uniformMatrix4fv(uVP, false, cam.viewProj);
      gl.uniform3fv(uCol, color);
      gl.uniform3fv(uCore, [1.0, 0.96, 0.92]);
      gl.uniform1f(uInt, intensity);
      gl.uniform1f(uTrail, 1.0);
      gl.uniform1f(uTime, 0.0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.enable(gl.CULL_FACE);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    },
    dispose() {
      gl.deleteBuffer(vbo);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(prog);
    },
  };
}
