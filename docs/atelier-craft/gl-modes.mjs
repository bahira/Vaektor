// ATELIER VÆKTOR — Raw WebGL2 Craft Renderer (Zero-Three.js, Zero-CDN)
// Modes: 'pond' (caustic koi sanctuary), 'iridescent' (thin-film soap-glass + Gray-Scott plinth),
//        'chladni' (brushed-brass acoustic resonance plate + kintsugi seam + 12,000+ sand grains).

import {
  THIN_FILM_IRIDESCENCE_GLSL,
  CHROMATIC_CAUSTICS_GLSL,
  HALFTONE_DITHER_GLSL,
  INK_WASH_PAPER_GLSL,
  SILHOUETTE_RIM_GLSL
} from '../engine/shader-craft.mjs';
import { mulberry32 } from '../engine/craft-tokens.mjs';

const FULLSCREEN_VERT = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2( 3.0, -1.0),
  vec2(-1.0,  3.0)
);
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

// ---------------------------------------------------------------------------
// MODE 1: STILL POND — CAUSTIC SANCTUARY
// ---------------------------------------------------------------------------
const POND_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uTime;
uniform int uTimeOfDay;       // 0 dawn, 1 noon, 2 dusk, 3 lantern
uniform sampler2D uWaveTex;   // RGBA8: nx, ny, h, 1
uniform int uKoiCount;
uniform vec4 uKoiPos[24];     // x, y (pond uv 0..1), depth, paletteId
uniform vec4 uKoiDir[24];     // dx, dy, sizeScale, swimPhase
uniform vec4 uPads[8];        // x, y, radius, rot
uniform vec4 uLeaves[6];      // x, y, radius, rot

${CHROMATIC_CAUSTICS_GLSL}
${INK_WASH_PAPER_GLSL}

float at_hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec2 at_hash22(vec2 p) {
  float n = at_hash21(p);
  return vec2(n, at_hash21(p + n * 19.37 + 7.13));
}

float at_noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = at_hash21(i);
  float b = at_hash21(i + vec2(1.0, 0.0));
  float c = at_hash21(i + vec2(0.0, 1.0));
  float d = at_hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

// Smooth dome Voronoi pebbles (returns vec3(domeHeight, cellHash, edgeDist))
vec3 at_pebbles(vec2 p, float scale) {
  vec2 sp = p * scale;
  vec2 i = floor(sp);
  vec2 f = fract(sp);
  float d1 = 8.0;
  float d2 = 8.0;
  float id = 0.0;
  vec2 mVec = vec2(0.0);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 rnd = at_hash22(i + g);
      vec2 o = 0.16 + 0.68 * rnd;
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        id = rnd.x * 0.67 + rnd.y * 0.33;
        mVec = r;
      } else if (d < d2) {
        d2 = d;
      }
    }
  }
  float edge = sqrt(d2) - sqrt(d1);
  float dome = smoothstep(0.02, 0.42, edge) * clamp(1.0 - d1 * 1.15, 0.0, 1.0);
  return vec3(dome, id, edge);
}

vec3 at_pebbleBed(vec2 p, vec3 lightDir) {
  vec3 coarse = at_pebbles(p + vec2(0.17, -0.31), 6.2);
  vec3 medium = at_pebbles(p + vec2(-0.54, 0.22), 11.4);
  float mixMask = smoothstep(0.05, 0.16, coarse.z);
  float h = mix(medium.x * 0.62, coarse.x, mixMask);
  float id = mix(medium.y, coarse.y, mixMask);
  float edge = mix(medium.z, coarse.z, mixMask);

  // Subtle river sediment base + stone mineral palette
  float sand = at_noise(p * 42.0) * 0.5 + at_noise(p * 95.0) * 0.5;
  vec3 stoneA = vec3(0.16, 0.21, 0.20); // river basalt
  vec3 stoneB = vec3(0.24, 0.27, 0.23); // moss slate
  vec3 stoneC = vec3(0.32, 0.27, 0.20); // warm ochre pebble
  vec3 stoneD = vec3(0.30, 0.34, 0.31); // pale quartz
  vec3 stoneCol = mix(mix(stoneA, stoneB, smoothstep(0.15, 0.48, id)),
                      mix(stoneC, stoneD, smoothstep(0.55, 0.90, id)),
                      smoothstep(0.35, 0.72, id));
  stoneCol *= 0.78 + 0.34 * sand;

  // Approximate pebble dome normal via finite difference on coarse+medium height
  float eps = 0.008;
  float hx = mix(at_pebbles(p + vec2(eps - 0.54, 0.22), 11.4).x * 0.62,
                 at_pebbles(p + vec2(eps + 0.17, -0.31), 6.2).x, mixMask);
  float hy = mix(at_pebbles(p + vec2(-0.54, eps + 0.22), 11.4).x * 0.62,
                 at_pebbles(p + vec2(0.17, eps - 0.31), 6.2).x, mixMask);
  vec3 N = normalize(vec3((h - hx) * 18.0, (h - hy) * 18.0, 1.0));
  float ndl = clamp(dot(N, lightDir), 0.18, 1.0);
  float ao = smoothstep(0.0, 0.19, edge) * 0.78 + 0.22;

  // Faint submerged moss patches
  float moss = smoothstep(0.56, 0.85, at_noise(p * 3.8 + 4.1));
  stoneCol = mix(stoneCol, vec3(0.11, 0.24, 0.17), moss * 0.36);

  return stoneCol * (0.48 + 0.72 * ndl) * ao;
}

// Evaluate articulated swimming koi silhouette + pattern
vec4 at_evalKoi(vec2 p, vec2 fishCenter, vec2 dir, float sizeScale, float phase, float paletteId) {
  vec2 fwd = normalize(dir + vec2(1e-5, 0.0));
  vec2 side = vec2(-fwd.y, fwd.x);
  vec2 d = p - fishCenter;
  float len = 0.125 * sizeScale;
  vec2 q = vec2(dot(d, fwd), dot(d, side)) / len;

  // Bounding reject
  if (abs(q.x) > 1.25 || abs(q.y) > 0.75) return vec4(0.0);

  // S-wave spinal swim undulation (tail swings wider than head)
  float tailT = clamp((0.42 - q.x) / 1.45, 0.0, 1.0);
  float spine = sin(q.x * 4.6 + phase) * (0.015 + 0.155 * tailT * tailT);
  float y = q.y - spine;

  // Smooth tapered koi body profile
  float u = clamp((q.x + 0.78) / 1.22, 0.0, 1.0);
  float halfW = 0.215 * pow(max(u, 0.0), 0.56) * pow(max(1.0 - u, 0.0), 0.32) * 1.65;
  if (q.x > 0.44 || q.x < -0.78) halfW = 0.0;
  // Slightly fuller shoulders near snout
  halfW *= 0.88 + 0.24 * smoothstep(0.15, 0.85, u);

  float bodyDist = abs(y) - halfW;
  float headClip = smoothstep(-0.79, -0.70, q.x) * (1.0 - smoothstep(0.39, 0.46, q.x));
  float bodyMask = (1.0 - smoothstep(-0.018, 0.016, bodyDist)) * headClip;

  // Forked flowing caudal tail fin
  float tx = (-q.x - 0.68) / 0.48;
  float tailMask = 0.0;
  if (tx > 0.0 && tx < 1.1) {
    float tailW = 0.055 + 0.23 * tx;
    float notch = smoothstep(0.62, 1.05, tx) * (1.0 - smoothstep(0.0, 0.14, abs(y)));
    float finEdge = 1.0 - smoothstep(tailW - 0.03, tailW + 0.025, abs(y));
    tailMask = finEdge * smoothstep(0.0, 0.12, tx) * (1.0 - smoothstep(0.86, 1.08, tx)) * (1.0 - notch * 0.85) * 0.74;
  }

  // Translucent pectoral fins fanning near shoulders
  float fx = (q.x - 0.06);
  float finSpread = abs(y) - (halfW * 0.72);
  float pecZone = smoothstep(-0.24, 0.04, fx) * (1.0 - smoothstep(0.08, 0.22, fx));
  float pecSweep = smoothstep(0.0, 0.03, finSpread) * (1.0 - smoothstep(0.13, 0.25, finSpread + max(0.0, -fx) * 0.8));
  float pecWobble = 0.92 + 0.08 * sin(phase * 0.85);
  float pecMask = pecZone * pecSweep * 0.56 * pecWobble;

  float totalAlpha = clamp(max(bodyMask, max(tailMask, pecMask)), 0.0, 1.0);
  if (totalAlpha < 0.01) return vec4(0.0);

  // Koi color heritage: 0 Kohaku, 1 Sanke, 2 Golden Ogon, 3 Platinum Tancho
  vec3 baseWhite = vec3(0.95, 0.92, 0.86);
  vec3 hiOrange = vec3(0.90, 0.24, 0.11);
  vec3 sumiInk = vec3(0.09, 0.10, 0.12);
  vec3 goldOgon = vec3(0.96, 0.70, 0.18);
  vec3 col = baseWhite;

  float pat1 = at_noise(vec2(q.x * 4.4 + paletteId * 7.3, y * 5.2 + 2.1));
  float pat2 = at_noise(vec2(q.x * 7.1 - 3.7, y * 7.8 + paletteId * 4.2));
  float pIdx = mod(floor(paletteId + 0.5), 4.0);
  if (pIdx < 0.5) {
    // Kohaku: crisp vermilion saddle over warm ivory
    col = mix(baseWhite, hiOrange, smoothstep(0.46, 0.53, pat1));
  } else if (pIdx < 1.5) {
    // Sanke: ivory + coral + bold sumi ink markings
    col = mix(baseWhite, vec3(0.93, 0.34, 0.14), smoothstep(0.48, 0.56, pat1));
    col = mix(col, sumiInk, smoothstep(0.68, 0.74, pat2));
  } else if (pIdx < 2.5) {
    // Yamabuki Ogon: luminous metallic gold
    col = mix(vec3(0.84, 0.52, 0.10), vec3(1.0, 0.82, 0.32), smoothstep(0.0, 0.22, halfW - abs(y)));
  } else {
    // Tancho: pearl-silver body with crimson forehead crest
    float crest = 1.0 - smoothstep(0.08, 0.14, length(vec2(q.x - 0.22, y)));
    col = mix(vec3(0.93, 0.94, 0.95), vec3(0.88, 0.15, 0.14), crest);
  }

  // Translucent fin tint
  if (bodyMask < 0.35) {
    vec3 finTint = mix(vec3(0.95, 0.92, 0.85), goldOgon, pIdx > 1.5 && pIdx < 2.5 ? 0.72 : 0.12);
    col = mix(finTint, col, bodyMask * 1.4);
  }

  // Rounded dorsal shading + tiny eyes
  float dorsal = clamp(1.0 - abs(y) / max(halfW, 0.04), 0.0, 1.0);
  col *= 0.76 + 0.38 * dorsal;
  float eyeL = 1.0 - smoothstep(0.014, 0.025, length(vec2(q.x - 0.29, y - 0.125)));
  float eyeR = 1.0 - smoothstep(0.014, 0.025, length(vec2(q.x - 0.29, y + 0.125)));
  col = mix(col, vec3(0.06, 0.06, 0.08), clamp(max(eyeL, eyeR) * bodyMask, 0.0, 1.0));

  // Subtle dorsal ridge shimmer
  col += vec3(0.12, 0.11, 0.09) * smoothstep(0.75, 1.0, dorsal) * bodyMask;

  return vec4(col, totalAlpha);
}

// Floating notched lotus pad
vec4 at_evalPad(vec2 p, vec4 pad) {
  vec2 d = p - pad.xy;
  float r = length(d);
  if (r > pad.z * 1.15) return vec4(0.0);
  float ang = atan(d.y, d.x) + pad.w;
  float notch = smoothstep(0.16, 0.26, abs(atan(sin(ang), cos(ang))));
  float wobble = 1.0 + 0.035 * sin(ang * 7.0) + 0.02 * cos(ang * 13.0);
  float edge = pad.z * wobble;
  float mask = (1.0 - smoothstep(edge - 0.005, edge + 0.004, r)) * notch;
  if (mask < 0.01) return vec4(0.0);
  float radial = r / max(edge, 1e-4);
  float veins = 0.5 + 0.5 * cos(ang * 14.0);
  float veinMask = smoothstep(0.84, 0.98, veins) * smoothstep(0.08, 0.92, radial);
  vec3 leafA = vec3(0.14, 0.34, 0.19);
  vec3 leafB = vec3(0.24, 0.48, 0.26);
  vec3 col = mix(leafA, leafB, smoothstep(0.0, 0.85, radial));
  col = mix(col, vec3(0.34, 0.56, 0.30), veinMask * 0.38);
  // Darkened edge rim + tiny bright center depression
  col *= 0.84 + 0.22 * (1.0 - smoothstep(0.78, 1.0, radial));
  col += vec3(0.10, 0.14, 0.08) * (1.0 - smoothstep(0.0, 0.12, radial));
  return vec4(col, mask);
}

// Floating crimson/amber autumn maple leaf
vec4 at_evalLeaf(vec2 p, vec4 lf) {
  vec2 d = p - lf.xy;
  float r = length(d);
  if (r > lf.z * 1.4) return vec4(0.0);
  float ca = cos(lf.w), sa = sin(lf.w);
  vec2 q = vec2(ca * d.x + sa * d.y, -sa * d.x + ca * d.y) / max(lf.z, 1e-4);
  float ang = atan(q.y, q.x);
  float lobes = 0.48 + 0.42 * pow(max(0.0, cos(ang * 2.5)), 1.6) + 0.14 * cos(ang * 5.0);
  float mask = 1.0 - smoothstep(lobes - 0.12, lobes + 0.08, length(q));
  if (mask < 0.01) return vec4(0.0);
  vec3 col = mix(vec3(0.68, 0.14, 0.09), vec3(0.92, 0.40, 0.14), smoothstep(0.0, 0.85, length(q)));
  return vec4(col, mask * 0.94);
}

void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);

  // Sample live wave-equation ripple heightfield (packed RGBA8)
  vec4 wSample = texture(uWaveTex, clamp(vUv, 0.0, 1.0));
  vec2 wNorm = (wSample.rg * 2.0 - 1.0) * 0.72;
  float wHeight = (wSample.b * 2.0 - 1.0) * 0.75;

  // Subtle ambient drift wave so water always breathes gently
  float driftA = sin(p.x * 13.0 + p.y * 7.0 + uTime * 1.1) * 0.008;
  float driftB = cos(p.x * -9.0 + p.y * 15.0 - uTime * 0.85) * 0.007;
  vec2 surfGrad = wNorm + vec2(driftA + driftB, driftB - driftA) * 0.65;
  vec3 waterN = normalize(vec3(-surfGrad * 1.35, 1.0));

  // Time-of-day mood palettes (0 dawn, 1 noon, 2 dusk, 3 lantern)
  vec3 shallowTint, deepTint, causticTint, skyRefl, sunDir;
  float causticGain = 1.0;
  if (uTimeOfDay == 0) {
    // Dawn
    shallowTint = vec3(0.16, 0.36, 0.34);
    deepTint    = vec3(0.05, 0.16, 0.18);
    causticTint = vec3(1.00, 0.82, 0.68);
    skyRefl     = vec3(0.95, 0.72, 0.60);
    sunDir      = normalize(vec3(0.65, 0.45, 0.60));
    causticGain = 0.88;
  } else if (uTimeOfDay == 2) {
    // Dusk
    shallowTint = vec3(0.10, 0.22, 0.27);
    deepTint    = vec3(0.03, 0.08, 0.14);
    causticTint = vec3(0.88, 0.62, 0.44);
    skyRefl     = vec3(0.55, 0.42, 0.62);
    sunDir      = normalize(vec3(-0.62, 0.38, 0.62));
    causticGain = 0.65;
  } else if (uTimeOfDay == 3) {
    // Lantern night
    shallowTint = vec3(0.04, 0.13, 0.13);
    deepTint    = vec3(0.01, 0.05, 0.06);
    causticTint = vec3(1.00, 0.70, 0.36);
    skyRefl     = vec3(0.16, 0.22, 0.28);
    sunDir      = normalize(vec3(0.2, 0.6, 0.75));
    causticGain = 0.48;
  } else {
    // Noon (crystalline jade sanctuary)
    shallowTint = vec3(0.13, 0.42, 0.37);
    deepTint    = vec3(0.03, 0.14, 0.14);
    causticTint = vec3(0.86, 1.00, 0.94);
    skyRefl     = vec3(0.76, 0.94, 0.92);
    sunDir      = normalize(vec3(0.38, 0.52, 0.76));
    causticGain = 1.05;
  }

  // Gentle refracted bed & fish coordinates (keeps koi silhouettes crisp and aristocratic)
  vec2 refractUv = p + surfGrad * 0.018;
  vec2 fishUv = p + surfGrad * 0.008;
  vec3 bed = at_pebbleBed(refractUv, sunDir);

  // Depth absorption vignette (deeper emerald center/edges)
  float edgeDepth = smoothstep(0.12, 0.98, length(p * vec2(0.82, 1.05)));
  vec3 waterTint = mix(shallowTint, deepTint, edgeDepth * 0.72 + 0.15);

  // Chromatic Voronoi caustics projected onto the pebble bed
  vec2 cUv = refractUv * 0.95 + surfGrad * 0.042;
  vec3 caustA = vkChromaticCaustics(cUv, uTime * 0.45, 4.3, 0.018);
  vec3 caustB = vkChromaticCaustics(cUv * 1.38 + vec2(0.41, -0.23), -uTime * 0.31, 3.8, 0.012);
  vec3 caust = (caustA * 0.68 + caustB * 0.38) * causticTint * causticGain;
  float lanternBoost = 0.0;
  vec3 lanternGlow = vec3(0.0);
  if (uTimeOfDay == 3) {
    vec2 lp0 = vec2(-0.32 + 0.025 * sin(uTime * 0.4),  0.14 + 0.018 * cos(uTime * 0.5));
    vec2 lp1 = vec2( 0.28 + 0.020 * cos(uTime * 0.35), -0.10 + 0.022 * sin(uTime * 0.42));
    vec2 lp2 = vec2( 0.04 + 0.022 * sin(uTime * 0.28),  0.26 + 0.018 * sin(uTime * 0.33));
    float g0 = exp(-dot(p - lp0, p - lp0) * 9.5);
    float g1 = exp(-dot(p - lp1, p - lp1) * 11.0);
    float g2 = exp(-dot(p - lp2, p - lp2) * 12.5);
    lanternBoost = g0 + g1 + g2;
    lanternGlow = vec3(1.0, 0.58, 0.20) * lanternBoost;
    caust += lanternGlow * (0.34 + caustA * 0.78);
  }

  vec3 floorCol = bed * mix(vec3(0.65, 0.90, 0.86), vec3(1.0), 0.35) + caust * 0.58;

  // Koi shadows + articulated bodies beneath surface
  vec3 col = mix(floorCol, waterTint, 0.42 + 0.24 * edgeDepth);
  int count = uKoiCount > 24 ? 24 : uKoiCount;
  for (int i = 0; i < 24; i++) {
    if (i >= count) break;
    vec2 kPos = (uKoiPos[i].xy - 0.5) * vec2(aspect, 1.0);
    vec2 kDir = uKoiDir[i].xy;
    float kScale = uKoiDir[i].z;
    float kPhase = uKoiDir[i].w;
    float kPal = uKoiPos[i].w;

    // Soft offset drop shadow onto pebble floor
    vec2 shadowOffset = vec2(0.022, -0.026) * (0.7 + uKoiPos[i].z * 0.6);
    vec4 sh = at_evalKoi(fishUv - shadowOffset, kPos, kDir, kScale * 0.98, kPhase, kPal);
    col *= 1.0 - sh.a * 0.34;
  }
  for (int i = 0; i < 24; i++) {
    if (i >= count) break;
    vec2 kPos = (uKoiPos[i].xy - 0.5) * vec2(aspect, 1.0);
    vec2 kDir = uKoiDir[i].xy;
    float kScale = uKoiDir[i].z;
    float kPhase = uKoiDir[i].w;
    float kPal = uKoiPos[i].w;

    vec4 fish = at_evalKoi(fishUv, kPos, kDir, kScale, kPhase, kPal);
    if (fish.a > 0.01) {
      // Submerged tint + subtle caustic flicker across koi scales
      vec3 litFish = fish.rgb * (0.78 + 0.36 * causticTint) + caust * 0.20;
      litFish = mix(litFish, waterTint, 0.14 + 0.14 * clamp(uKoiPos[i].z, 0.0, 1.0));
      col = mix(col, litFish, fish.a * 0.96);
    }
  }

  // Water surface Fresnel + crisp ripple specular highlights
  vec3 viewDir = normalize(vec3(-p * 0.15, 1.0));
  float fresnel = pow(1.0 - max(dot(waterN, viewDir), 0.0), 4.0);
  vec3 halfV = normalize(sunDir + viewDir);
  float spec = pow(max(dot(waterN, halfV), 0.0), 72.0);
  col = mix(col, skyRefl, fresnel * 0.34);
  col += causticTint * spec * (0.48 + abs(wHeight) * 1.45);

  // Delicate concentric ripple crest glint
  float crest = smoothstep(0.03, 0.16, abs(wHeight) * 0.8 + length(wNorm) * 0.14);
  col += mix(causticTint, skyRefl, 0.5) * crest * 0.18;

  // Floating lotus pads + maple leaves (on top of water plane)
  for (int i = 0; i < 8; i++) {
    vec2 padP = vec2(uPads[i].x, uPads[i].y) * vec2(aspect, 1.0);
    vec2 bob = vec2(sin(uTime * 0.5 + float(i)), cos(uTime * 0.4 + float(i) * 1.7)) * 0.004 + surfGrad * 0.004;
    vec4 padSh = at_evalPad(p - vec2(0.014, -0.016), vec4(padP + bob, uPads[i].zw));
    col *= 1.0 - padSh.a * 0.28;
    vec4 pad = at_evalPad(p, vec4(padP + bob, uPads[i].zw));
    if (pad.a > 0.01) {
      vec3 padLit = pad.rgb * (uTimeOfDay == 3 ? vec3(0.42, 0.46, 0.40) : mix(vec3(0.82), causticTint, 0.28));
      col = mix(col, padLit, pad.a);
    }
  }
  for (int i = 0; i < 6; i++) {
    vec2 lfP = vec2(uLeaves[i].x, uLeaves[i].y) * vec2(aspect, 1.0);
    vec2 drift = vec2(sin(uTime * 0.25 + float(i) * 2.1), cos(uTime * 0.22 + float(i) * 1.3)) * 0.014;
    vec4 lf = at_evalLeaf(p, vec4(lfP + drift, uLeaves[i].z, uLeaves[i].w + sin(uTime * 0.3 + float(i)) * 0.12));
    if (lf.a > 0.01) {
      vec3 lfLit = lf.rgb * (uTimeOfDay == 3 ? 0.52 : 0.94);
      col = mix(col, lfLit, lf.a);
    }
  }

  // Delicate lotus blooms perched on pads 0 and 1
  for (int b = 0; b < 2; b++) {
    vec2 bp = vec2(uPads[b].x, uPads[b].y) * vec2(aspect, 1.0) + vec2(b == 0 ? 0.018 : -0.015, 0.012);
    vec2 d = p - bp;
    float r = length(d);
    if (r < 0.055) {
      float a = atan(d.y, d.x) + float(b) * 0.9;
      float petalA = smoothstep(0.036, 0.008, r / (0.62 + 0.38 * abs(cos(a * 4.0))));
      float petalB = smoothstep(0.025, 0.005, r / (0.65 + 0.35 * abs(sin(a * 4.0))));
      float heart = 1.0 - smoothstep(0.007, 0.012, r);
      vec3 bloom = mix(vec3(0.95, 0.62, 0.68), vec3(0.99, 0.92, 0.90), petalB);
      bloom = mix(bloom, vec3(0.95, 0.78, 0.24), heart);
      float bm = clamp(max(petalA, heart), 0.0, 1.0);
      if (uTimeOfDay == 3) bloom *= 0.62;
      col = mix(col, bloom, bm);
    }
  }

  // Lantern mode warm floating cedar-and-washi paper lanterns (soft rounded silhouettes + radial halos + water wobble)
  if (uTimeOfDay == 3) {
    vec2 lp[3];
    lp[0] = vec2(-0.32 + 0.025 * sin(uTime * 0.4),  0.14 + 0.018 * cos(uTime * 0.5));
    lp[1] = vec2( 0.28 + 0.020 * cos(uTime * 0.35), -0.10 + 0.022 * sin(uTime * 0.42));
    lp[2] = vec2( 0.04 + 0.022 * sin(uTime * 0.28),  0.26 + 0.018 * sin(uTime * 0.33));
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      vec2 ld = p - lp[i];
      float d = length(ld);
      float flicker = 0.92 + 0.08 * sin(uTime * 6.8 + fi * 2.4) * (0.94 + 0.06 * sin(uTime * 13.7 + fi));
      float ang = 0.14 * sin(uTime * 0.36 + fi * 2.1) + fi * 0.65;
      float ca = cos(ang), sa = sin(ang);
      vec2 q = vec2(ca * ld.x + sa * ld.y, -sa * ld.x + ca * ld.y);

      // Wave-distorted candlelight reflection wobbling across pond ripples
      vec2 refOff = surfGrad * 0.055 + vec2(sin(p.y * 78.0 - uTime * 3.4 + fi * 1.9) * 0.010, -0.026);
      float refD = length((ld - refOff) * vec2(0.86, 1.48));
      float shimmer = 0.56 + 0.44 * sin(ld.y * 145.0 + surfGrad.y * 26.0 - uTime * 4.2 + fi * 2.3);
      col += vec3(1.0, 0.56, 0.19) * exp(-refD * 10.5) * 0.34 * shimmer * flicker;

      // Multi-band soft warm radial halo pooling over surrounding water
      float haloWide = exp(-d * 4.6) * 0.22;
      float haloMid  = exp(-d * 10.2) * 0.32;
      col += vec3(1.0, 0.58, 0.21) * (haloWide + haloMid) * flicker;

      // Soft submerged drop shadow under floating cedar base
      float trayShadowDist = length(max(abs(q - vec2(0.008, -0.010)) - vec2(0.022), 0.0)) - 0.020;
      float trayShadow = 1.0 - smoothstep(-0.004, 0.014, trayShadowDist);
      col *= 1.0 - trayShadow * 0.28;

      // Rounded cedar-wood collar base (rounded box SDF, zero sharp corners)
      float trayD = length(max(abs(q) - vec2(0.021), 0.0)) - 0.019;
      float baseWood = 1.0 - smoothstep(-0.003, 0.004, trayD);
      float woodGrain = 0.84 + 0.16 * sin(q.x * 165.0 + q.y * 42.0 + fi);
      vec3 cedar = vec3(0.22, 0.13, 0.075) * woodGrain;
      col = mix(col, cedar, baseWood * 0.92);

      // Soft circular-squircle translucent washi paper shade + delicate bamboo ribs
      float pqx = max(abs(q.x), 1e-6);
      float pqy = max(abs(q.y), 1e-6);
      float lpNorm = pow(max(pow(pqx, 2.6) + pow(pqy, 2.6), 1e-12), 1.0 / 2.6);
      float squircle = mix(length(q), lpNorm, 0.42);
      float washi = 1.0 - smoothstep(0.024, 0.032, squircle);
      float paperNorm = clamp(squircle / 0.030, 0.0, 1.0);
      float ribs = 0.88 + 0.12 * cos(atan(q.y, q.x) * 8.0);
      float core = exp(-d * d * 5200.0);
      float candleRim = smoothstep(0.65, 1.0, paperNorm);
      vec3 paper = mix(vec3(0.99, 0.86, 0.56), vec3(0.88, 0.48, 0.17), candleRim * 0.82);
      paper = mix(paper, vec3(1.0, 0.97, 0.84), core * 0.92) * ribs * flicker;
      col = mix(col, paper, washi * 0.95);

      // Subtle glowing inner halo bloom hugging paper edge
      col += vec3(1.0, 0.72, 0.34) * exp(-max(0.0, squircle - 0.022) * 58.0) * 0.22 * flicker;
    }
  }

  // Gentle ACES filmic tone map + vignette + paper grain tooth
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  float vig = 1.0 - smoothstep(0.55, 1.35, length(p * vec2(0.75, 1.05)));
  col *= 0.74 + 0.26 * vig;
  col *= vkPaperGrain(vUv, uTime * 0.2, 0.028);

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

// ---------------------------------------------------------------------------
// MODE 2: IRIDESCENT LAB — THIN-FILM SOAP GLASS + GRAY-SCOTT PLINTH
// ---------------------------------------------------------------------------
const IRIDESCENT_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uTime;
uniform float uYaw;
uniform float uPitch;
uniform float uFilmThickness;  // 180..980 nm
uniform float uPulse;          // decaying acoustic ring 0..1
uniform sampler2D uRdTex;      // RGBA8: u, v, 0, 1

${THIN_FILM_IRIDESCENCE_GLSL}
${SILHOUETTE_RIM_GLSL}
${INK_WASH_PAPER_GLSL}

mat2 at_rot(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

float at_smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}

float at_sdTorus(vec3 p, vec2 t) {
  vec2 q = vec2(length(p.xz) - t.x, p.y);
  return length(q) - t.y;
}

// Sculpted floating soap-glass organic cluster: tilted halo ring cradling luminous pearls
float at_mapSculpture(vec3 p) {
  float pulse = 1.0 + uPulse * 0.035 * sin(uTime * 14.0 - length(p) * 5.0);
  vec3 q = p;
  q.yz *= at_rot(0.24 * sin(uTime * 0.28) + uPitch * 0.35);
  q.xz *= at_rot(uTime * 0.20 + uYaw);

  // Delicate tilted torus halo
  vec3 rt = q;
  rt.xy *= at_rot(0.46);
  rt.yz *= at_rot(0.68);
  float halo = at_sdTorus(rt, vec2(0.76 * pulse, 0.095));

  // Central luminous soap pearl + 3 gracefully separated orbiting droplets
  vec3 coreP = q - vec3(0.0, 0.04 * sin(uTime * 0.8), 0.0);
  vec3 s1p = q - vec3(0.68 * cos(uTime * 0.55), 0.32 * sin(uTime * 0.48), 0.34 * sin(uTime * 0.55));
  vec3 s2p = q - vec3(-0.66 * cos(uTime * 0.42), -0.28 * cos(uTime * 0.52), 0.36 * sin(uTime * 0.42));
  vec3 s3p = q - vec3(0.14 * sin(uTime * 0.68), 0.54 + 0.05 * sin(uTime * 0.8), -0.28 * cos(uTime * 0.5));

  float d = min(halo, length(coreP) - 0.38 * pulse);
  d = at_smin(d, length(s1p) - 0.19, 0.08);
  d = at_smin(d, length(s2p) - 0.16, 0.08);
  d = at_smin(d, length(s3p) - 0.13, 0.07);

  // Delicate harmonic Marangoni surface breathing
  float ripple = 0.008 * sin(q.x * 7.5 + uTime * 1.1) * cos(q.y * 6.5 - uTime * 0.9) * sin(q.z * 7.2 + uTime * 0.7);
  return d + ripple;
}

vec3 at_calcNormal(vec3 p) {
  vec2 e = vec2(0.0022, -0.0022);
  return normalize(
    e.xyy * at_mapSculpture(p + e.xyy) +
    e.yyx * at_mapSculpture(p + e.yyx) +
    e.yxy * at_mapSculpture(p + e.yxy) +
    e.xxx * at_mapSculpture(p + e.xxx)
  );
}

// 9-tap isotropic Gaussian fetch over 64x64 Gray-Scott RD texture (silky organic rings, zero lattice corners)
float at_rdSample(vec2 uv) {
  float e = 1.35 / 64.0;
  float c  = texture(uRdTex, uv).g * 0.25;
  float ax = (texture(uRdTex, uv + vec2( e, 0.0)).g
            + texture(uRdTex, uv + vec2(-e, 0.0)).g
            + texture(uRdTex, uv + vec2(0.0,  e)).g
            + texture(uRdTex, uv + vec2(0.0, -e)).g) * 0.125;
  float dg = (texture(uRdTex, uv + vec2( e,  e)).g
            + texture(uRdTex, uv + vec2(-e,  e)).g
            + texture(uRdTex, uv + vec2( e, -e)).g
            + texture(uRdTex, uv + vec2(-e, -e)).g) * 0.0625;
  return c + ax + dg;
}

// Gallery studio backdrop + embossed Gray-Scott reaction-diffusion ceramic plinth
vec3 at_backdrop(vec3 ro, vec3 rd) {
  // Architectural cyclorama wall gradient (deep slate-indigo museum wall)
  float up = clamp(rd.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 wallCol = mix(vec3(0.055, 0.068, 0.105), vec3(0.135, 0.155, 0.215), smoothstep(0.15, 0.88, up));

  // Soft atmospheric thin-film light halo on far gallery wall (subtle RD drift tint)
  vec2 wallUv = rd.xy * vec2(0.45, 0.65) + 0.5;
  wallUv += 0.04 * vec2(sin(wallUv.y * 6.0 + uTime * 0.12), cos(wallUv.x * 5.0 - uTime * 0.10));
  float rdWall = at_rdSample(wallUv);
  float halo = exp(-dot(rd.xy * vec2(0.85, 1.05), rd.xy * vec2(0.85, 1.05)) * 1.9);
  vec3 coralTint = vkThinFilmRGB(0.65, uFilmThickness + rdWall * 220.0, 1.38);
  wallCol += mix(vec3(0.18, 0.22, 0.36), coralTint, 0.52) * halo * (0.14 + 0.16 * smoothstep(0.02, 0.42, rdWall));

  // Ceramic pedestal disk plane at y = -0.84
  if (rd.y < -0.002) {
    float tFloor = (-0.84 - ro.y) / rd.y;
    if (tFloor > 0.0 && tFloor < 18.0) {
      vec3 fp = ro + rd * tFloor;
      float r = length(fp.xz);
      float diskMask = 1.0 - smoothstep(1.60, 1.64, r);
      if (diskMask > 0.001) {
        vec2 rdUv = fp.xz * 0.52 + 0.5;
        float cv = at_rdSample(rdUv);
        // Subtle radial stoneware wheel-throw lathe rings + pearlescent RD sheen
        float lathe = 0.5 + 0.5 * sin(r * 68.0);
        vec3 clay = vec3(0.095, 0.108, 0.145) * (0.94 + 0.09 * lathe);
        vec3 rdSheen = mix(vec3(0.55, 0.58, 0.72), vkThinFilmRGB(0.72, uFilmThickness + r * 140.0 + cv * 180.0, 1.38), 0.72);
        vec3 plinth = mix(clay, rdSheen, smoothstep(0.02, 0.46, cv) * 0.34);
        // Crisp concentric museum bezel + soft floating sculpture contact shadow
        float rim = smoothstep(1.50, 1.58, r) * (1.0 - smoothstep(1.60, 1.63, r));
        float innerRing = 1.0 - smoothstep(0.008, 0.020, abs(r - 1.18));
        plinth += vec3(0.56, 0.58, 0.66) * (rim * 0.38 + innerRing * 0.14);
        float shadow = exp(-r * r * 1.65);
        plinth *= 1.0 - 0.56 * shadow;
        // Soft gallery floor haze blending
        wallCol = mix(wallCol, plinth, diskMask * exp(-tFloor * 0.05));
      } else {
        float outerFade = exp(-r * 0.28);
        wallCol = mix(wallCol, vec3(0.05, 0.058, 0.082), outerFade * 0.65);
      }
    }
  }

  return wallCol;
}

void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 uv = (vUv - 0.5) * vec2(aspect, 1.0);
  // Ensure floating soap-glass sculpture and plinth breathe comfortably on portrait phones
  uv *= max(1.0, 0.86 / max(aspect, 0.35));
  vec3 ro = vec3(0.0, 0.18, 3.25);
  vec3 rd = normalize(vec3(uv * 1.15, -1.62));

  vec3 bg = at_backdrop(ro, rd);
  vec3 col = bg;

  // Generous bounding sphere early-exit (r = 1.58) so tilted halo never clips
  float b = dot(ro, rd);
  float c = dot(ro, ro) - 1.58 * 1.58;
  float disc = b * b - c;

  if (disc > 0.0) {
    float t = max(0.0, -b - sqrt(disc));
    float tEnd = -b + sqrt(disc);
    float hit = -1.0;
    for (int i = 0; i < 64; i++) {
      vec3 p = ro + rd * t;
      float d = at_mapSculpture(p);
      if (d < 0.0018) {
        hit = t;
        break;
      }
      t += max(d * 0.62, 0.004);
      if (t > tEnd) break;
    }

    if (hit > 0.0) {
      vec3 p = ro + rd * hit;
      vec3 N = at_calcNormal(p);
      vec3 V = -rd;
      float cosT = clamp(abs(dot(N, V)), 0.02, 1.0);

      // Swirling Marangoni soap-film thickness variation in nanometers
      float swirl = sin(p.x * 4.5 + p.y * 3.0 + uTime * 0.72) * cos(p.z * 4.1 - uTime * 0.54);
      float flow = sin(length(p.xy) * 8.0 - uTime * 1.15 + swirl * 1.5);
      float nm = uFilmThickness + swirl * 145.0 + flow * 78.0 + uPulse * 190.0 * sin(p.y * 8.0 + uTime * 16.0);

      // 6-wavelength Snell thin-film iridescence
      vec3 filmCol = vkThinFilmRGB(cosT, max(nm, 80.0), 1.38);

      // Reflected gallery studio softboxes
      vec3 R = reflect(rd, N);
      float boxA = smoothstep(0.62, 0.88, dot(R, normalize(vec3(0.65, 0.75, 0.35))));
      float boxB = smoothstep(0.68, 0.92, dot(R, normalize(vec3(-0.78, 0.42, 0.45))));
      vec3 envRefl = at_backdrop(p + N * 0.02, R) * 0.58;
      envRefl += vec3(1.0, 0.96, 0.90) * boxA * 1.35;
      envRefl += vec3(0.76, 0.88, 1.0) * boxB * 1.05;

      // Dielectric Schlick Fresnel + silhouette prism rim
      float fresnel = 0.08 + 0.92 * pow(1.0 - cosT, 3.4);
      float rim = vkSilhouetteRim(N, V, 2.8, 0.80);

      // Refracted translucent interior peeking at the gallery & plinth
      vec3 refr = refract(rd, N, 0.86);
      vec3 interior = at_backdrop(p - N * 0.05, normalize(refr));

      vec3 glass = mix(interior * 0.82 + filmCol * 0.38, envRefl * mix(vec3(1.0), filmCol, 0.70), clamp(fresnel * 1.08, 0.16, 0.96));
      glass += filmCol * rim * 0.76;
      glass += vec3(1.0, 0.97, 0.92) * pow(max(dot(R, normalize(vec3(0.55, 0.8, 0.65))), 0.0), 46.0) * 0.95;

      // Pulse harmonic shimmer
      glass += filmCol * uPulse * 0.28;
      col = glass;
    }
  }

  // ACES filmic + paper tooth + soft museum vignette
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  float vig = 1.0 - smoothstep(0.58, 1.48, length(uv * vec2(0.78, 1.02)));
  col *= 0.78 + 0.22 * vig;
  col *= vkPaperGrain(vUv, uTime * 0.15, 0.024);

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

// ---------------------------------------------------------------------------
// MODE 3A: CHLADNI BRUSHED-BRASS PLATE + KINTSUGI MOLTEN GOLD SEAM
// ---------------------------------------------------------------------------
const CHLADNI_PLATE_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uTime;
uniform float uModeN;
uniform float uModeM;
uniform int uPlateShape;   // 0 circle, 1 square
uniform float uStrike;     // decaying acoustic pulse 0..1

${HALFTONE_DITHER_GLSL}
${INK_WASH_PAPER_GLSL}

const float PI = 3.14159265359;

float at_hash(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float at_vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(at_hash(i), at_hash(i + vec2(1.0, 0.0)), f.x),
    mix(at_hash(i + vec2(0.0, 1.0)), at_hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

// Analytical standing-wave eigenmode field for subtle engraved brass relief
float at_chladni(vec2 p, float n, float m, int shape) {
  if (shape == 1) {
    return cos(n * PI * p.x) * cos(m * PI * p.y) - cos(m * PI * p.x) * cos(n * PI * p.y);
  }
  float r = length(p);
  float theta = atan(p.y, p.x);
  float ord = max(0.0, floor(abs(n) + 0.5));
  float radIdx = max(1.0, floor(abs(m) + 0.5));
  float alpha = (radIdx + 0.5 * ord - 0.25) * PI;
  return cos(alpha * r - (ord * 0.5 + 0.25) * PI) * cos(ord * theta);
}

// Crisp kintsugi jagged fracture seam distance across the plate
float at_kintsugiDist(vec2 p) {
  // Primary diagonal meandering crack with organic jagged jitter
  float jag1 = (at_vnoise(vec2(p.x * 9.5 + 1.2, 3.7)) - 0.5) * 0.16
             + (at_vnoise(vec2(p.x * 26.0 - 4.1, 1.1)) - 0.5) * 0.045;
  float y1 = p.x * 0.42 - 0.08 + jag1;
  float d1 = abs(p.y - y1);

  // Secondary branching fissure meeting the main seam cleanly near center
  float branchStart = smoothstep(-0.04, 0.04, -(p.y + 0.05));
  float jag2 = (at_vnoise(vec2(p.y * 12.0 + 7.2, 5.3)) - 0.5) * 0.11;
  float x2 = 0.06 - p.y * 0.58 + jag2;
  float d2 = p.y < -0.02 ? abs(p.x - x2) : 9.0;
  d2 = mix(9.0, d2, branchStart);

  // Upper-left delicate secondary branch starting cleanly at main seam
  float b3Start = smoothstep(0.02, 0.14, -p.x - 0.04);
  float jag3 = (at_vnoise(vec2(p.x * 13.0 - 2.4, 8.1)) - 0.5) * 0.08;
  float y3 = -0.06 - (p.x + 0.08) * 0.92 + jag3;
  float d3 = p.x < -0.04 ? abs(p.y - y3) : 9.0;
  d3 = mix(9.0, d3, b3Start);

  return min(d1, min(d2, d3));
}

void main() {
  float minDim = min(uResolution.x, uResolution.y);
  // Match exact plate pixel radius used by grain projection in gl-modes.mjs
  float plateHalfPx = minDim * 0.37;
  vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) / plateHalfPx;
  float r = length(p);

  // Surrounding dark walnut/obsidian acoustic console desk with subtle halftone engraving
  float deskGrad = 1.0 - smoothstep(0.6, 2.2, length((vUv - 0.5) * vec2(1.4, 1.1)));
  vec3 desk = mix(vec3(0.045, 0.038, 0.032), vec3(0.095, 0.080, 0.062), deskGrad);
  float ht = vkHalftone45(gl_FragCoord.xy, 0.18 + 0.12 * deskGrad, 6.0);
  desk += vec3(0.024, 0.020, 0.015) * ht * 0.35;

  // Plate SDF (exact 1.0 radius circle or 0.96 half-size square)
  float sdf = uPlateShape == 1
    ? max(abs(p.x), abs(p.y)) - 0.96
    : r - 1.0;

  // Soft grounded contact shadow cast by the brass plate onto the desk
  float sh = 1.0 - smoothstep(-0.04, 0.18, sdf - 0.015);
  desk *= 1.0 - 0.55 * sh;

  vec3 col = desk;

  if (sdf < 0.022) {
    float plateMask = 1.0 - smoothstep(-0.006, 0.008, sdf);
    float bevel = smoothstep(-0.065, 0.0, sdf);

    // Anisotropic brushed-brass grain
    float brush;
    if (uPlateShape == 1) {
      brush = at_vnoise(vec2(p.x * 16.0, p.y * 195.0)) * 0.65 + at_vnoise(vec2(p.x * 4.5, p.y * 380.0)) * 0.35;
    } else {
      float ang = atan(p.y, p.x);
      brush = at_vnoise(vec2(r * 210.0, ang * 7.0)) * 0.68 + at_vnoise(vec2(r * 420.0, 2.0)) * 0.32;
    }

    // Oxidized dark antique bronze/brass body so bright golden silica sand pops crisply!
    vec3 brassDark = vec3(0.11, 0.09, 0.06);
    vec3 brassMid  = vec3(0.24, 0.19, 0.11);
    vec3 brassHi   = vec3(0.56, 0.43, 0.22);

    // Gallery top-left anisotropic specular sheen
    vec2 lightPos = vec2(-0.42 + 0.08 * sin(uTime * 0.22), 0.46 + 0.06 * cos(uTime * 0.18));
    float specWide = exp(-dot(p - lightPos, p - lightPos) * 1.45);
    float aniso = uPlateShape == 1
      ? pow(max(0.0, 1.0 - abs(p.y - 0.18)), 3.0)
      : pow(max(0.0, abs(cos(atan(p.y, p.x) + 0.65))), 3.5);

    vec3 plate = mix(brassDark, brassMid, 0.34 + 0.48 * brush + 0.22 * specWide);
    plate += brassHi * (aniso * 0.16 + specWide * 0.16);

    // Subtle standing-wave eigenmode acoustic relief
    float field = at_chladni(p, uModeN, uModeM, uPlateShape);
    float nodalGlow = exp(-abs(field) * 16.0);
    float ringWave = sin(r * 28.0 - uTime * 26.0) * exp(-abs(r - (1.0 - uStrike) * 1.3) * 6.0) * uStrike;
    plate += vec3(0.32, 0.23, 0.09) * nodalGlow * (0.09 + uStrike * 0.32);
    plate += vec3(0.58, 0.44, 0.20) * abs(ringWave) * 0.16;

    // Fine engraved inner hairline frame
    float innerEdge = uPlateShape == 1
      ? abs(max(abs(p.x), abs(p.y)) - 0.90)
      : abs(r - 0.94);
    plate = mix(plate, vec3(0.68, 0.54, 0.28), (1.0 - smoothstep(0.002, 0.007, innerEdge)) * 0.45);

    // Corner mounting screws for square plate
    if (uPlateShape == 1) {
      vec2 cp = abs(p) - vec2(0.84);
      float screw = 1.0 - smoothstep(0.024, 0.030, length(cp));
      float slot = (1.0 - smoothstep(0.004, 0.007, abs(cp.y))) * step(length(cp), 0.020);
      plate = mix(plate, vec3(0.50, 0.38, 0.18), screw * 0.8);
      plate *= 1.0 - slot * 0.65;
    }

    // Kintsugi molten-gold fracture seam (glows fiercely outward on Strike!)
    float kd = at_kintsugiDist(p);
    float seamDark = 1.0 - smoothstep(0.008, 0.022, kd);
    float seamGold = 1.0 - smoothstep(0.002, 0.011, kd);
    float flowWave = exp(-abs(r - (1.0 - uStrike) * 1.25) * 4.5) * uStrike;
    vec3 goldCol = mix(vec3(0.84, 0.62, 0.21), vec3(1.00, 0.89, 0.54), clamp(0.35 + flowWave * 1.15, 0.0, 1.0));
    plate = mix(plate, vec3(0.04, 0.03, 0.02), seamDark * 0.72);
    plate = mix(plate, goldCol, seamGold * 0.92);
    plate += vec3(0.95, 0.72, 0.28) * exp(-kd * 38.0) * (0.06 + uStrike * 0.48);

    // Central brass bow-anchor stud
    float stud = 1.0 - smoothstep(0.032, 0.042, r);
    float studHi = 1.0 - smoothstep(0.012, 0.025, length(p - vec2(-0.01, 0.01)));
    plate = mix(plate, vec3(0.36, 0.27, 0.14), stud);
    plate += vec3(0.52, 0.42, 0.24) * studHi * stud;

    // Chamfered outer brass bezel rim
    vec3 rimCol = mix(vec3(0.45, 0.35, 0.18), vec3(0.82, 0.66, 0.34), clamp(0.5 + 0.5 * (-p.x + p.y), 0.0, 1.0));
    plate = mix(plate, rimCol, bevel * 0.78);

    col = mix(col, plate, plateMask);
  }

  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  col *= vkPaperGrain(vUv, 0.0, 0.022);
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

// ---------------------------------------------------------------------------
// MODE 3B: CHLADNI GOLDEN SAND GRAINS (gl.POINTS)
// ---------------------------------------------------------------------------
const CHLADNI_GRAINS_VERT = `#version 300 es
precision highp float;

in vec2 aPos;     // grain position in [-1, 1]
in vec3 aMeta;    // x=sizeSeed, y=tintSeed, z=sparkSeed

uniform vec2 uResolution;
uniform int uPlateShape;
uniform float uStrike;
uniform float uDpr;

out float vTint;
out float vSpark;
out float vInside;

void main() {
  float minDim = min(uResolution.x, uResolution.y);
  float plateHalfPx = minDim * 0.37;
  vec2 screenPx = 0.5 * uResolution + aPos * plateHalfPx;
  vec2 clip = (screenPx / uResolution) * 2.0 - 1.0;

  // Clip gently inside plate border
  float sdf = uPlateShape == 1
    ? max(abs(aPos.x), abs(aPos.y)) - 0.945
    : length(aPos) - 0.975;
  vInside = sdf < 0.0 ? 1.0 : 0.0;
  vTint = aMeta.y;
  vSpark = aMeta.z;

  float baseSz = mix(1.5, 3.1, aMeta.x) * clamp(uDpr, 1.0, 1.85);
  gl_PointSize = baseSz * (1.0 + uStrike * 0.18);
  gl_Position = vec4(clip, 0.0, 1.0);
}
`;

const CHLADNI_GRAINS_FRAG = `#version 300 es
precision highp float;

in float vTint;
in float vSpark;
in float vInside;

uniform float uStrike;
out vec4 fragColor;

void main() {
  if (vInside < 0.5) discard;
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(q, q);
  if (r2 > 1.0) discard;

  float soft = smoothstep(1.0, 0.12, r2);
  vec3 goldLow = vec3(0.84, 0.65, 0.30);
  vec3 goldMid = vec3(0.96, 0.85, 0.56);
  vec3 quartzHi = vec3(1.00, 0.96, 0.82);

  vec3 col = mix(goldLow, goldMid, vTint);
  if (vSpark > 0.88) col = mix(col, quartzHi, 0.72);
  col *= 0.85 + 0.35 * (1.0 - r2);
  col += vec3(0.18, 0.13, 0.04) * uStrike;

  fragColor = vec4(col, soft * (0.76 + 0.22 * vSpark));
}
`;

function compileShader(gl, type, source, label) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh) || 'unknown shader error';
    gl.deleteShader(sh);
    throw new Error(`[AtelierGL2] ${label} compile failed: ${log}`);
  }
  return sh;
}

function linkProgram(gl, vertSrc, fragSrc, label) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc, `${label}.vert`);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc, `${label}.frag`);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog) || 'unknown link error';
    gl.deleteProgram(prog);
    throw new Error(`[AtelierGL2] ${label} link failed: ${log}`);
  }
  return prog;
}

function getUniforms(gl, prog, names) {
  const map = Object.create(null);
  for (let i = 0; i < names.length; i++) {
    map[names[i]] = gl.getUniformLocation(prog, names[i]);
  }
  return map;
}

export function createAtelierGL2(canvas, simState) {
  const gl = canvas.getContext('webgl2', {
    antialias: true,
    alpha: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance'
  });
  if (!gl) {
    throw new Error('WebGL2 unavailable');
  }

  let disposed = false;
  let width = canvas.width || 1280;
  let height = canvas.height || 720;
  let dpr = 1;
  let lastError = 0;

  // Compile all 4 shader programs up-front so mode switching is instant & glitch-free
  const pondProg = linkProgram(gl, FULLSCREEN_VERT, POND_FRAG, 'pond');
  const iridProg = linkProgram(gl, FULLSCREEN_VERT, IRIDESCENT_FRAG, 'iridescent');
  const plateProg = linkProgram(gl, FULLSCREEN_VERT, CHLADNI_PLATE_FRAG, 'chladni-plate');
  const grainProg = linkProgram(gl, CHLADNI_GRAINS_VERT, CHLADNI_GRAINS_FRAG, 'chladni-grains');

  const pondU = getUniforms(gl, pondProg, [
    'uResolution', 'uTime', 'uTimeOfDay', 'uWaveTex',
    'uKoiCount', 'uKoiPos', 'uKoiDir', 'uPads', 'uLeaves'
  ]);
  const iridU = getUniforms(gl, iridProg, [
    'uResolution', 'uTime', 'uYaw', 'uPitch', 'uFilmThickness', 'uPulse', 'uRdTex'
  ]);
  const plateU = getUniforms(gl, plateProg, [
    'uResolution', 'uTime', 'uModeN', 'uModeM', 'uPlateShape', 'uStrike'
  ]);
  const grainU = getUniforms(gl, grainProg, [
    'uResolution', 'uPlateShape', 'uStrike', 'uDpr'
  ]);

  const quadVao = gl.createVertexArray();

  // Wave heightfield RGBA8 texture (universally linearly filtered, zero float-ext risk)
  const waveW = simState.wave.width || 64;
  const waveH = simState.wave.height || 64;
  const waveRgba = new Uint8Array(waveW * waveH * 4);
  const waveTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, waveTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, waveW, waveH, 0, gl.RGBA, gl.UNSIGNED_BYTE, waveRgba);

  // Gray-Scott reaction-diffusion RGBA8 texture
  const rdW = simState.rd.width || 64;
  const rdH = simState.rd.height || 64;
  const rdRgba = new Uint8Array(rdW * rdH * 4);
  const rdTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, rdTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, rdW, rdH, 0, gl.RGBA, gl.UNSIGNED_BYTE, rdRgba);

  // Pre-allocated Koi uniform scratch arrays (zero per-frame GC)
  const MAX_KOI = 24;
  const koiPosArr = new Float32Array(MAX_KOI * 4);
  const koiDirArr = new Float32Array(MAX_KOI * 4);

  // Deterministic lotus pads & floating maple leaves
  const rng = mulberry32(202701);
  const padsArr = new Float32Array([
    -0.36,  0.22, 0.088, rng() * 6.28,
     0.34, -0.20, 0.098, rng() * 6.28,
    -0.28, -0.26, 0.064, rng() * 6.28,
     0.39,  0.19, 0.070, rng() * 6.28,
    -0.44,  0.04, 0.052, rng() * 6.28,
     0.18,  0.34, 0.058, rng() * 6.28,
    -0.14,  0.35, 0.046, rng() * 6.28,
     0.05, -0.35, 0.056, rng() * 6.28
  ]);
  const leavesArr = new Float32Array([
    -0.18,  0.12, 0.025, rng() * 6.28,
     0.22,  0.08, 0.022, rng() * 6.28,
     0.06, -0.14, 0.021, rng() * 6.28,
    -0.34, -0.09, 0.024, rng() * 6.28,
     0.31, -0.33, 0.020, rng() * 6.28,
    -0.06,  0.26, 0.019, rng() * 6.28
  ]);

  // Chladni sand grain buffers
  const grainCount = simState.grains.count || simState.grains.px.length;
  const grainPosData = new Float32Array(grainCount * 2);
  const grainMetaData = new Float32Array(grainCount * 3);
  const grainRng = mulberry32(96037);
  for (let i = 0; i < grainCount; i++) {
    grainMetaData[i * 3] = grainRng();
    grainMetaData[i * 3 + 1] = grainRng();
    grainMetaData[i * 3 + 2] = grainRng();
  }

  const grainVao = gl.createVertexArray();
  gl.bindVertexArray(grainVao);
  const grainPosBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, grainPosBuf);
  gl.bufferData(gl.ARRAY_BUFFER, grainPosData.byteLength, gl.DYNAMIC_DRAW);
  const aPosLoc = gl.getAttribLocation(grainProg, 'aPos');
  gl.enableVertexAttribArray(aPosLoc);
  gl.vertexAttribPointer(aPosLoc, 2, gl.FLOAT, false, 0, 0);

  const grainMetaBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, grainMetaBuf);
  gl.bufferData(gl.ARRAY_BUFFER, grainMetaData, gl.STATIC_DRAW);
  const aMetaLoc = gl.getAttribLocation(grainProg, 'aMeta');
  gl.enableVertexAttribArray(aMetaLoc);
  gl.vertexAttribPointer(aMetaLoc, 3, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  function uploadWaveTexture(waveField) {
    const curr = waveField.curr;
    const w = waveField.width;
    const h = waveField.height;
    for (let y = 0; y < h; y++) {
      const ym = y > 0 ? y - 1 : 0;
      const yp = y < h - 1 ? y + 1 : h - 1;
      for (let x = 0; x < w; x++) {
        const xm = x > 0 ? x - 1 : 0;
        const xp = x < w - 1 ? x + 1 : w - 1;
        const idx = y * w + x;
        const hc = curr[idx];
        const nx = (curr[y * w + xp] - curr[y * w + xm]) * 2.4;
        const ny = (curr[yp * w + x] - curr[ym * w + x]) * 2.4;
        const o = idx * 4;
        waveRgba[o]     = Math.max(0, Math.min(255, Math.round((nx * 0.5 + 0.5) * 255)));
        waveRgba[o + 1] = Math.max(0, Math.min(255, Math.round((ny * 0.5 + 0.5) * 255)));
        waveRgba[o + 2] = Math.max(0, Math.min(255, Math.round((hc * 0.5 + 0.5) * 255)));
        waveRgba[o + 3] = 255;
      }
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, waveTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, waveRgba);
  }

  function uploadRdTexture(rdState) {
    const uArr = rdState.u;
    const vArr = rdState.v;
    const len = rdState.width * rdState.height;
    for (let i = 0; i < len; i++) {
      const o = i * 4;
      rdRgba[o]     = Math.max(0, Math.min(255, Math.round((uArr[i] || 0) * 255)));
      rdRgba[o + 1] = Math.max(0, Math.min(255, Math.round((vArr[i] || 0) * 255)));
      rdRgba[o + 2] = 0;
      rdRgba[o + 3] = 255;
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, rdTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, rdState.width, rdState.height, gl.RGBA, gl.UNSIGNED_BYTE, rdRgba);
  }

  function renderPond(time, params) {
    uploadWaveTexture(simState.wave);
    const boids = simState.boids;
    const count = Math.min(MAX_KOI, boids.count || boids.px.length);
    const bw = boids.width || 10;
    const bh = boids.height || 6;
    const bd = boids.depth || 10;

    for (let i = 0; i < count; i++) {
      // Map boid 3D domain [0..bw, 0..bh, 0..bd] -> normalized pond UV [0.08..0.92]
      const u = 0.08 + 0.84 * (boids.px[i] / bw);
      const v = 0.10 + 0.80 * (boids.pz[i] / bd);
      const zNorm = Math.max(0, Math.min(1, boids.py[i] / bh));
      const vx = boids.vx[i];
      const vz = boids.vz[i];
      const speed = Math.hypot(vx, vz) || 1;

      koiPosArr[i * 4]     = u;
      koiPosArr[i * 4 + 1] = v;
      koiPosArr[i * 4 + 2] = zNorm;
      koiPosArr[i * 4 + 3] = i % 4;

      koiDirArr[i * 4]     = vx / speed;
      koiDirArr[i * 4 + 1] = vz / speed;
      koiDirArr[i * 4 + 2] = 0.72 + (i % 5) * 0.09;
      koiDirArr[i * 4 + 3] = time * (4.2 + (i % 3) * 0.8) + i * 1.9;
    }

    gl.useProgram(pondProg);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(quadVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, waveTex);
    gl.uniform1i(pondU.uWaveTex, 0);
    gl.uniform2f(pondU.uResolution, width, height);
    gl.uniform1f(pondU.uTime, time);
    gl.uniform1i(pondU.uTimeOfDay, params.todIndex);
    gl.uniform1i(pondU.uKoiCount, count);
    gl.uniform4fv(pondU.uKoiPos, koiPosArr);
    gl.uniform4fv(pondU.uKoiDir, koiDirArr);
    gl.uniform4fv(pondU.uPads, padsArr);
    gl.uniform4fv(pondU.uLeaves, leavesArr);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function renderIridescent(time, params) {
    uploadRdTexture(simState.rd);
    gl.useProgram(iridProg);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(quadVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, rdTex);
    gl.uniform1i(iridU.uRdTex, 0);
    gl.uniform2f(iridU.uResolution, width, height);
    gl.uniform1f(iridU.uTime, time);
    gl.uniform1f(iridU.uYaw, params.orbitYaw);
    gl.uniform1f(iridU.uPitch, params.orbitPitch);
    gl.uniform1f(iridU.uFilmThickness, params.filmThickness);
    gl.uniform1f(iridU.uPulse, params.pulse);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function renderChladni(time, params) {
    const shapeIdx = params.plateShape === 'square' ? 1 : 0;

    // Pass 1: Brushed-brass plate + kintsugi molten-gold seam + standing wave relief
    gl.useProgram(plateProg);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(quadVao);
    gl.uniform2f(plateU.uResolution, width, height);
    gl.uniform1f(plateU.uTime, time);
    gl.uniform1f(plateU.uModeN, params.chladniN);
    gl.uniform1f(plateU.uModeM, params.chladniM);
    gl.uniform1i(plateU.uPlateShape, shapeIdx);
    gl.uniform1f(plateU.uStrike, params.pulse);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Pass 2: Golden silica sand grains packed cleanly into nodal standing waves
    const gx = simState.grains.px;
    const gy = simState.grains.py;
    for (let i = 0; i < grainCount; i++) {
      grainPosData[i * 2] = gx[i];
      grainPosData[i * 2 + 1] = gy[i];
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, grainPosBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, grainPosData);

    gl.useProgram(grainProg);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(grainVao);
    gl.uniform2f(grainU.uResolution, width, height);
    gl.uniform1i(grainU.uPlateShape, shapeIdx);
    gl.uniform1f(grainU.uStrike, params.pulse);
    gl.uniform1f(grainU.uDpr, dpr);
    gl.drawArrays(gl.POINTS, 0, grainCount);
    gl.disable(gl.BLEND);
  }

  return {
    backend: 'webgl2',
    resize(w, h, nextDpr) {
      if (disposed) return;
      width = Math.max(1, w | 0);
      height = Math.max(1, h | 0);
      dpr = nextDpr || 1;
      gl.viewport(0, 0, width, height);
    },
    renderFrame(mode, time, params) {
      if (disposed) return;
      if (mode === 'pond') renderPond(time, params);
      else if (mode === 'iridescent') renderIridescent(time, params);
      else renderChladni(time, params);
      const err = gl.getError();
      if (err !== 0) lastError = err;
    },
    getGlError() {
      if (disposed) return -1;
      return lastError || gl.getError();
    },
    getContext() {
      return gl;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      gl.deleteTexture(waveTex);
      gl.deleteTexture(rdTex);
      gl.deleteBuffer(grainPosBuf);
      gl.deleteBuffer(grainMetaBuf);
      gl.deleteVertexArray(quadVao);
      gl.deleteVertexArray(grainVao);
      gl.deleteProgram(pondProg);
      gl.deleteProgram(iridProg);
      gl.deleteProgram(plateProg);
      gl.deleteProgram(grainProg);
    }
  };
}
