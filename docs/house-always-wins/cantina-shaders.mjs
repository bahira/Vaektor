// Custom Raw WebGL2 HDR Shaders & Procedural PBR Textures for THE HOUSE ALWAYS WINS.
// Features: wet basalt floor w/ puddle-modulated planar SSR + 4 dynamic colored lights + molten scorches,
// volumetric cyan-to-crimson doorway portal, illuminated neon cantina signboard, HDR plasma sabers,
// SE(3) swept motion-blur ribbons, and anamorphic cinema lens flare.

import { compileProgram } from '../vaektor-gl2.mjs';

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
    grad.addColorStop(0, '#160508');
    grad.addColorStop(0.5, '#26080d');
    grad.addColorStop(1, '#0c101b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle weathered panel lines & grime
    ctx.strokeStyle = 'rgba(255,90,60,0.22)';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.strokeStyle = 'rgba(46,200,255,0.26)';
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 20, w - 40, h - 40);

    // Corner rivets
    ctx.fillStyle = '#403238';
    for (const [rx, ry] of [[30, 30], [w - 30, 30], [30, h - 30], [w - 30, h - 30]]) {
      ctx.beginPath(); ctx.arc(rx, ry, 6, 0, Math.PI * 2); ctx.fill();
    }

    // Main title with neon glow
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 84px "Avenir Next","Segoe UI",system-ui,sans-serif';
    ctx.shadowColor = '#ff2a1e';
    ctx.shadowBlur = 24;
    ctx.fillStyle = '#ff6d4d';
    ctx.fillText('THE OBSIDIAN KRAYT', w * 0.5, 118);
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#ffd5be';
    ctx.fillText('THE OBSIDIAN KRAYT', w * 0.5, 118);

    // Subtitle
    ctx.font = '700 42px "Avenir Next","Segoe UI",system-ui,sans-serif';
    ctx.shadowColor = '#2ec8ff';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#8ee3ff';
    ctx.fillText('THE HOUSE ALWAYS WINS', w * 0.5, 206);

    ctx.shadowBlur = 0;
    ctx.font = '600 24px ui-monospace,"SF Mono",monospace';
    ctx.fillStyle = 'rgba(255,226,166,0.88)';
    ctx.fillText('COCKTAILS  ·  SABACC  ·  LIVE DUELS', w * 0.5, 266);
  }, { wrap: 'clamp', flipY: true });

  // Hazard-striped blast lintel texture
  const hazardTex = makeCanvasTex(gl, 512, 64, (ctx, w, h) => {
    ctx.fillStyle = '#1b0d0e';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#c8341c';
    for (let x = -h; x < w + h; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x + 24, h);
      ctx.lineTo(x + 48, 0);
      ctx.lineTo(x + 24, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.fillRect(0, h - 10, w, 10);
    ctx.fillRect(0, 0, w, 8);
  }, { wrap: 'repeat', flipY: true });

  // Tufted crimson velvet throne upholstery
  const velvetTex = makeCanvasTex(gl, 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#360710';
    ctx.fillRect(0, 0, w, h);
    const step = 64;
    for (let y = 0; y <= h; y += step) {
      for (let x = 0; x <= w; x += step) {
        const g = ctx.createRadialGradient(x + step * 0.5, y + step * 0.5, 4, x + step * 0.5, y + step * 0.5, step * 0.62);
        g.addColorStop(0, '#781022');
        g.addColorStop(0.75, '#420813');
        g.addColorStop(1, '#1a0206');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, step, step);
        ctx.strokeStyle = 'rgba(18,0,4,0.75)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, y + step * 0.5); ctx.lineTo(x + step * 0.5, y);
        ctx.lineTo(x + step, y + step * 0.5); ctx.lineTo(x + step * 0.5, y + step);
        ctx.closePath();
        ctx.stroke();
        // Brass tuft button
        ctx.fillStyle = '#c89640';
        ctx.beginPath(); ctx.arc(x + step * 0.5, y + step * 0.5, 2.5, 0, Math.PI * 2); ctx.fill();
      }
    }
  }, { wrap: 'repeat', flipY: true });

  return {
    signTex,
    hazardTex,
    velvetTex,
    dispose() {
      gl.deleteTexture(signTex);
      gl.deleteTexture(hazardTex);
      gl.deleteTexture(velvetTex);
    },
  };
}

// Wet Basalt Tiled Floor with puddle-modulated planar SSR reflections,
// 4 dynamic HDR blade/portal lights, bar neon bounce, and 4 cooling molten scorches.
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
    uniform vec4 uScorchesPos[4]; // xyz, len
    uniform vec4 uScorchesCol[4]; // rgb, heat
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
      return noise2(p) * 0.55 + noise2(p * 2.13 + 7.1) * 0.30 + noise2(p * 4.71 - 3.3) * 0.15;
    }
    float distGGX(float ndh, float r) {
      float a = r * r;
      float a2 = a * a;
      float d = ndh * ndh * (a2 - 1.0) + 1.0;
      return a2 / max(PI * d * d, 1e-5);
    }

    vec3 evalPoint(vec3 N, vec3 V, vec3 pPos, vec3 pCol, float rough, vec3 alb, vec3 F0) {
      vec3 toL = pPos - vW;
      float d2 = max(dot(toL, toL), 0.18);
      vec3 L = toL * inversesqrt(d2);
      float ndl = max(dot(N, L), 0.0);
      vec3 H = normalize(L + V);
      float D = distGGX(max(dot(N, H), 0.0), rough);
      vec3 F = F0 + (1.0 - F0) * pow(1.0 - max(dot(H, V), 0.0), 5.0);
      vec3 spec = D * F * 0.28;
      vec3 diff = (1.0 - F) * alb / PI;
      float atten = 1.0 / (0.65 + d2 * 0.42 + d2 * d2 * 0.012);
      return (diff + spec) * pCol * atten * ndl;
    }

    // Ray-hit analytical reflections for doorway portal, bar neon strips, & lightsaber cores
    vec3 traceCantinaReflection(vec3 ro, vec3 rd, float puddle) {
      vec3 refl = vec3(0.0);
      // Bar neon wall (x = -4.95)
      if (rd.x < -0.02) {
        float tx = (-4.95 - ro.x) / rd.x;
        if (tx > 0.05 && tx < 18.0) {
          vec3 hp = ro + rd * tx;
          if (hp.z > -4.8 && hp.z < 1.2 && hp.y > 0.2 && hp.y < 3.6) {
            float barA = exp(-pow((hp.y - 1.50) * 8.5, 2.0));
            float barB = exp(-pow((hp.y - 2.12) * 8.5, 2.0));
            float barC = exp(-pow((hp.y - 2.74) * 8.5, 2.0));
            float under = exp(-pow((hp.y - 0.88) * 6.0, 2.0));
            refl += (vec3(0.14, 0.78, 1.0) * barA + vec3(1.0, 0.20, 0.62) * barB + vec3(1.0, 0.56, 0.14) * barC) * 1.15;
            refl += vec3(0.95, 0.14, 0.10) * under * 0.85;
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
            vec3 pCol = mix(vec3(1.0, 0.20, 0.18), vec3(0.28, 0.88, 1.0), smoothstep(0.12, 0.82, v));
            float edge = smoothstep(0.0, 0.2, 1.0 - abs(hp.z + 2.05) / 1.1);
            refl += pCol * 1.85 * edge;
          }
        }
      }
      // Back wall blast door amber seam (z = -5.45)
      if (rd.z < -0.02) {
        float tz = (-5.45 - ro.z) / rd.z;
        if (tz > 0.05 && tz < 18.0) {
          vec3 hp = ro + rd * tz;
          float seam = exp(-pow((hp.x - 2.85) * 16.0, 2.0)) * step(0.0, hp.y) * step(hp.y, 4.2);
          refl += vec3(1.0, 0.52, 0.14) * seam * 1.4;
        }
      }
      // Specular streak glints of the 3 active blade/clash lights
      for (int i = 0; i < 3; i++) {
        vec3 toL = uLightsPos[i] - ro;
        float tProj = dot(toL, rd);
        if (tProj > 0.0) {
          vec3 closest = ro + rd * tProj;
          float d = length(closest - uLightsPos[i]);
          float glow = exp(-d * d * (3.6 - puddle * 1.8)) / (1.0 + tProj * 0.12);
          refl += uLightsCol[i] * glow * 0.42;
        }
      }
      return refl;
    }

    void main() {
      vec2 xz = vW.xz;
      vec2 tileUv = xz * 0.85;
      vec2 f = abs(fract(tileUv) - 0.5);
      float grout = smoothstep(0.455, 0.492, max(f.x, f.y));
      float tileId = h21(floor(tileUv));

      // Wet puddle & micro-bump variation
      float wetNoise = fbm(xz * 0.58 + 2.4);
      float puddle = smoothstep(0.42, 0.68, wetNoise);
      float fine = fbm(xz * 4.5);
      vec3 N = normalize(vec3((noise2(xz * 3.1) - 0.5) * (0.045 - puddle * 0.032), 1.0, (noise2(xz * 3.1 + 11.7) - 0.5) * (0.045 - puddle * 0.032)));
      vec3 V = normalize(uCamPos - vW);
      float ndv = max(dot(N, V), 1e-4);

      vec3 alb = vec3(0.032, 0.035, 0.046) * (0.78 + tileId * 0.44) * (1.0 - grout * 0.72) * (1.0 - puddle * 0.35);
      float rough = mix(clamp(0.42 + fine * 0.18 + grout * 0.35, 0.25, 0.88), 0.075, puddle);
      vec3 F0 = mix(vec3(0.04), vec3(0.075), puddle);

      // Subtle architectural contact AO around bar, throne dais, and walls
      float ao = 1.0;
      if (uGtaoOn > 0.5) {
        float dBar = max(0.0, xz.x - (-3.7));
        float dWallZ = max(0.0, xz.y - (-5.2));
        float dWallX = max(0.0, 5.1 - xz.x);
        float dThrone = max(0.0, length(xz - vec2(1.55, -3.25)) - 1.45);
        ao *= mix(0.42, 1.0, smoothstep(0.0, 0.95, dBar));
        ao *= mix(0.45, 1.0, smoothstep(0.0, 1.1, dWallZ));
        ao *= mix(0.45, 1.0, smoothstep(0.0, 1.0, dWallX));
        ao *= mix(0.48, 1.0, smoothstep(0.0, 0.75, dThrone));
      }

      vec3 col = alb * vec3(0.18, 0.22, 0.32) * ao;
      for (int i = 0; i < 4; i++) {
        col += evalPoint(N, V, uLightsPos[i], uLightsCol[i], rough, alb, F0) * ao;
      }

      // Soft bar counter under-glow bleed
      float barBleed = exp(-max(0.0, xz.x + 3.85) * 1.15) * smoothstep(2.2, 0.0, abs(xz.y + 1.6));
      col += vec3(0.55, 0.09, 0.08) * barBleed * 0.28 * ao;

      // Wet planar SSR reflections modulated by puddle mask & Schlick Fresnel
      if (uSsrOn > 0.5) {
        vec3 R = reflect(-V, N);
        float fres = 0.08 + 0.92 * pow(1.0 - ndv, 4.0);
        float mask = mix(0.24, 1.0, puddle) * (1.0 - grout * 0.85) * fres;
        col += traceCantinaReflection(vW + vec3(0.0, 0.02, 0.0), R, puddle) * mask * 0.95 * ao;
      }

      // Cooling molten blade scorch decals
      for (int i = 0; i < 4; i++) {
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
          float core = exp(-dist * 52.0);
          col *= mix(1.0, 0.18, burn * 0.85);
          col += uScorchesCol[i].rgb * (core * 3.8 + burn * 0.9) * heat;
        }
      }

      float edgeFade = exp(-dot(xz, xz) * 0.006);
      fragColor = vec4(clamp(col * edgeFade, vec3(0.0), vec3(10.0)), 1.0);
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

  const lPosArr = new Float32Array(12);
  const lColArr = new Float32Array(12);
  const sPosArr = new Float32Array(16);
  const sColArr = new Float32Array(16);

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
      for (let i = 0; i < Math.min(4, scorches.length); i++) {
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

// Textured quad helper for illuminated cantina neon sign, hazard lintel, & volumetric doorway portal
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
    float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float n2(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
    }
    void main() {
      float smoke = n2(vec2(vUv.x * 3.5 + uTime * 0.22, vUv.y * 2.8 - uTime * 0.14)) * 0.65
                  + n2(vec2(vUv.x * 7.2 - uTime * 0.18, vUv.y * 6.0 + uTime * 0.10)) * 0.35;
      vec3 topCol = vec3(0.14, 0.68, 0.96);
      vec3 botCol = vec3(0.92, 0.12, 0.10);
      vec3 midCol = mix(botCol, topCol, smoothstep(0.08, 0.86, vUv.y));
      float core = exp(-pow((vUv.x - 0.5) * 2.3, 2.0));
      float vGlow = 0.52 + 0.48 * sin(vUv.y * 3.14159);
      vec3 col = midCol * (0.52 + core * 0.78) * vGlow * (0.72 + smoke * 0.46) * uIntensity;
      // Soft atmospheric mist wisps drifting across doorway
      col += vec3(0.55, 0.78, 1.0) * smoothstep(0.50, 0.92, smoke) * core * 0.24;
      fragColor = vec4(col, 1.0);
    }
  ` : mode === 'flare' ? `#version 300 es
    precision highp float;
    in vec2 vUv;
    uniform vec3 uTint;
    uniform float uIntensity;
    out vec4 fragColor;
    void main() {
      vec2 p = vUv - 0.5;
      // Anamorphic horizontal streak + crisp tight core star (never washes out fighter faces!)
      float streak = exp(-abs(p.y) * 42.0) * exp(-abs(p.x) * 3.4);
      float streakThin = exp(-abs(p.y) * 110.0) * exp(-abs(p.x) * 1.9);
      float core = exp(-dot(p * vec2(18.0, 18.0), p * vec2(18.0, 18.0)));
      float halo = exp(-dot(p * vec2(7.0, 7.0), p * vec2(7.0, 7.0))) * 0.24;
      vec3 col = mix(uTint, vec3(1.0, 0.97, 0.94), core * 0.8) * (core * 1.25 + halo + streak * 0.68 + streakThin * 1.05) * uIntensity;
      fragColor = vec4(col, 1.0);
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
    void main() {
      vUv = aUv;
      gl_Position = uViewProj * uModel * vec4(aPos, 1.0);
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
    out vec4 fragColor;
    void main() {
      if (uIsTrail > 0.5) {
        // Swept velocity-stretched motion trail ribbon
        float along = smoothstep(0.0, 0.2, vUv.x) * (1.0 - smoothstep(0.75, 1.0, vUv.x));
        float wake = pow(1.0 - vUv.y, 1.9);
        vec3 col = mix(uColor, uCoreColor, wake * 0.28) * wake * along * uIntensity * 0.72;
        fragColor = vec4(col, 1.0);
      } else {
        // Cylindrical plasma core + saturated Fresnel outer halo
        float across = abs(vUv.x - 0.5) * 2.0; // 0 center, 1 edge
        float tipFade = smoothstep(1.0, 0.88, vUv.y) * smoothstep(0.0, 0.04, vUv.y);
        float core = exp(-across * across * 16.0);
        float inner = exp(-across * across * 4.2);
        float outer = pow(max(0.0, 1.0 - across), 2.2);
        vec3 col = (uCoreColor * core * 3.1 + uColor * (inner * 1.45 + outer * 0.95)) * tipFade * uIntensity;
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
  const uVP = U('uViewProj'), uCol = U('uColor'), uCore = U('uCoreColor'), uInt = U('uIntensity'), uTrail = U('uIsTrail');
  const buf = new Float32Array(30);

  function sub3(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function cross3(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function norm3(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }

  function writeQuad(p0, p1, p2, p3) {
    // (x,y,z, u,v): p0=(0,0), p1=(1,0), p2=(1,1), p3=(0,1)
    const set = (o, p, u, v) => { buf[o] = p[0]; buf[o + 1] = p[1]; buf[o + 2] = p[2]; buf[o + 3] = u; buf[o + 4] = v; };
    set(0,  p0, 0, 0); set(5,  p1, 1, 0); set(10, p2, 1, 1);
    set(15, p0, 0, 0); set(20, p2, 1, 1); set(25, p3, 0, 1);
  }

  return {
    drawBlade(cam, start, end, color, width = 0.14, intensity = 1.0, coreColor = [0.96, 0.99, 1.0]) {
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
