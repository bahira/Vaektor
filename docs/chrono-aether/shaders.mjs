// CHRONO AETHER — Photorealistic Linear HDR GLSL ES 3.00 Shaders (Zero Three.js, Zero CDN)
// VÆKTOR v3.13.0 Next-Gen Visual Pipeline:
//   - Panoramic painted era cyclorama with smooth Phase 2 World of Ruin crossfade & horizon mist
//   - Flush carved travertine/obsidian circular sanctuary terrace w/ beveled dark-bronze trim,
//     REAL vertically-flipped planar panorama reflection perturbed by wet puddle ripples,
//     hairline metallic-gold leaf Sevenfold Chrono-Crystal inlay, multi-lobe contact shadows,
//     flickering 2700K brazier warm pools, and drifting atmospheric horizon mist
//   - Fresnel-softened additive volumetric god-ray cones & Chrono-Gate time portal vortex
//   - Materia-tinted HDR plasma Gunblade beam & motion-blur trails
//   - Horizontal anamorphic cinema lens flare
//   - Soft optical camera-facing Gaussian bokeh light motes (Zanarkand Pyreflies / cinema dust)

export const PANO_VERT = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.9999, 1.0);
}
`;

export const PANO_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTexA;
uniform sampler2D uTexB;
uniform float uMix;
uniform float uParallaxX;
uniform float uParallaxY;
uniform float uExposure;
uniform vec3 uTint;
uniform vec3 uFogColor;
uniform float uTime;
uniform float uMistAmt;
uniform float uZoom;
out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 41.23);
  return fract(p.x * p.y);
}

float sq(float x) {
  return x * x;
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  vec2 uv = vec2(
    clamp((vUv.x - 0.5) * mix(0.86, 1.0, uZoom) + 0.5 + uParallaxX, 0.002, 0.998),
    clamp((vUv.y - 0.5) * mix(0.90, 1.0, uZoom) + mix(0.52, 0.50, uZoom) + uParallaxY, 0.002, 0.998)
  );
  vec3 colA = pow(max(texture(uTexA, uv).rgb, vec3(0.0)), vec3(2.2));
  vec3 colB = pow(max(texture(uTexB, uv).rgb, vec3(0.0)), vec3(2.2));
  vec3 col = mix(colA, colB, clamp(uMix, 0.0, 1.0)) * uTint * uExposure;

  // Soft drifting atmospheric horizon mist blending sky into terrace edge (disabled for fixed-camera pre-rendered scenes)
  if (uMix >= -1.0) {
    float mistLayer = vnoise(vec2(vUv.x * 4.5 + uTime * 0.028, vUv.y * 6.0));
    float horizonBand = exp(-sq((vUv.y - 0.24) * 5.2));
    col = mix(col, uFogColor * 0.94, horizonBand * (0.22 + 0.18 * mistLayer) * uMistAmt);
    float floorFade = smoothstep(0.0, 0.22, vUv.y);
    col = mix(uFogColor * 0.78, col, 1.0 - (0.70 * (1.0 - floorFade)) * uMistAmt);
  }

  // Subtle living atmospheric radiance near upper sky
  float shimmer = 0.97 + 0.03 * sin(uTime * 1.15 + vUv.x * 7.5 + vUv.y * 4.2);
  col *= shimmer;

  fragColor = vec4(max(col, vec3(0.0)), 1.0);
}
`;

export const SANCTUARY_FLOOR_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec2 aUv;
uniform mat4 uViewProj;
out vec3 vPosW;
out vec2 vUv;
void main() {
  vPosW = aPos;
  vUv = aUv;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

export const SANCTUARY_FLOOR_FRAG = `#version 300 es
precision highp float;
in vec3 vPosW;
in vec2 vUv;

uniform vec3 uCamPos;
uniform vec3 uBaseColor;
uniform vec3 uAccentColor;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uTime;
uniform float uRuinMix;
uniform float uWetness;
uniform int uGroundStyle;      // 0=zeal, 1=deck, 2=mist, 3=cathedral, 4=slums, 5=reactor, 6=farplane, 7=altar
uniform float uZoneRadius;     // 12.85 classic sanctuary, 23.5 expanded living zones
uniform vec4 uWalkBounds;      // (xMin, xMax, zMin, zMax)
uniform vec3 uLightPos[4];
uniform vec3 uLightCol[4];
uniform vec4 uShadows[20];     // (x, z, radius, alpha)
uniform vec4 uScorches[4];     // (x, z, radius, heat)
uniform vec3 uScorchColor;     // active elemental scorch tint
uniform float uCircleBoost;    // intensifies subtly during summons / spell vortices
uniform sampler2D uBgTexA;     // real active era panorama for planar reflection
uniform sampler2D uBgTexB;     // ruin panorama for crossfade reflection
uniform float uBgMix;
uniform float uBgExposure;
uniform float uBgParallaxX;
uniform float uBgParallaxY;
uniform vec2 uScreenSize;
uniform vec3 uBrazierPos[12];  // up to 12 terrace/street braziers & lamps
uniform vec3 uBrazierCol[12];  // flickering 2700K linear RGB intensities
uniform sampler2D uRippleTex;    // optional 48x48 interactive wave field (RG=normal, B=crest, A=height)
uniform float uRippleStrength;   // 0.0 when unbound -> zero perturbation
uniform float uRainStrength;     // Helios concentric raindrop ripples (0.0 disables)
uniform vec3 uCorePos;           // Recessed Chrono-Core world position
uniform vec3 uCoreCol;           // Active plasma core linear RGB
uniform float uCoreSurge;        // Battle/hitstop surge intensity
uniform float uHeliosAmt;        // 0=classic, 1=Helios-IX wet obsidian foundry mirror

out vec4 fragColor;

float sq(float x) {
  return x * x;
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec2 hash22h(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p *= 2.07;
    a *= 0.5;
  }
  return v;
}

vec2 rainRippleGrad(vec2 p, float t, float scale, float speed, float seed) {
  vec2 uv = p * scale;
  vec2 cell = floor(uv);
  vec2 f = fract(uv) - 0.5;
  vec2 grad = vec2(0.0);
  for (int oy = -1; oy <= 1; oy++) {
    for (int ox = -1; ox <= 1; ox++) {
      vec2 c = cell + vec2(float(ox), float(oy));
      vec2 rnd = hash22h(c + seed);
      vec2 center = vec2(float(ox), float(oy)) + (rnd - 0.5) * 0.65;
      float phase = fract(t * speed + rnd.x * 7.13 + rnd.y * 3.71);
      vec2 dVec = f - center;
      float d = length(dVec);
      float ringR = phase * 0.68;
      float ringW = 0.085;
      float band = d - ringR;
      float env = exp(-(band * band) / (ringW * ringW)) * (1.0 - phase) * (1.0 - phase) * smoothstep(0.0, 0.05, phase);
      float wave = sin(band * 54.0) * env;
      grad += (d > 1e-4 ? (dVec / d) : vec2(0.0)) * wave;
    }
  }
  return grad;
}

float voronoiRidge(vec2 uv, float time) {
  vec2 gv = fract(uv) - 0.5;
  vec2 id = floor(uv);
  float d1 = 8.0;
  float d2 = 8.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 offs = vec2(float(x), float(y));
      float h = hash21(id + offs);
      vec2 pt = offs + 0.35 * sin(time * (0.68 + 0.52 * h) + vec2(h * 6.2831853, h * 11.73));
      float d = length(pt - gv);
      if (d < d1) { d2 = d1; d1 = d; }
      else if (d < d2) { d2 = d; }
    }
  }
  float ridge = 1.0 - smoothstep(0.0, 0.28, d2 - d1);
  return ridge * ridge;
}

float dualCaustics(vec2 xz, float time) {
  float v1 = voronoiRidge(xz * 0.62 + vec2(time * 0.08, -time * 0.05), time * 0.95);
  float v2 = voronoiRidge(xz * 0.95 + vec2(-time * 0.06, time * 0.09) + vec2(3.7, -1.9), time * 1.15);
  float sWave = 0.5 + 0.5 * sin(xz.x * 2.1 + sin(xz.y * 1.7 + time * 1.3) * 1.4 - time * 1.1);
  return clamp((v1 * 0.52 + v2 * 0.34) * (0.68 + 0.48 * sWave * sWave), 0.0, 1.4);
}

float aaRing(float dist, float halfW, float fw) {
  float e = max(fw, 1e-4);
  return 1.0 - smoothstep(max(0.0, halfW - e * 0.85), halfW + e * 1.15, abs(dist));
}

float ggxDist(float ndh, float rough) {
  float a = rough * rough;
  float a2 = max(a * a, 1e-4);
  float d = ndh * ndh * (a2 - 1.0) + 1.0;
  return a2 / (3.14159265 * d * d + 1e-5);
}

vec3 fresnelSchlick(float cosTh, vec3 F0) {
  return F0 + (1.0 - F0) * pow(clamp(1.0 - cosTh, 0.0, 1.0), 5.0);
}

void main() {
  vec2 xz = vPosW.xz;
  vec2 mc = xz - vec2(0.0, uGroundStyle == 0 ? 0.0 : -0.8);
  float r = length(mc);
  float zRad = max(12.0, uZoneRadius);
  // Evaluate continuous screen-space derivatives prior to discard/branches for crisp AA rings.
  float rFw = max(fwidth(r), 1e-4);
  float angPre = atan(mc.y, mc.x);
  float starSinPre = sin((angPre + uTime * 0.022) * 3.5);
  float starSinRevPre = sin((angPre - uTime * 0.036) * 3.5 + 0.45);
  float starFw = clamp(fwidth(starSinPre), 1e-4, 0.18);
  float starRevFw = clamp(fwidth(starSinRevPre), 1e-4, 0.18);

  // Per-zone silhouette & deck hull cutout
  float outerDiscard = 1.0;
  float terraceMask = 1.0;
  if (uGroundStyle == 1) {
    // Epoch-Invincible curved ship deck hull (cloud sea visible beneath rails!)
    float bowT = clamp((xz.y + 18.5) / 7.5, 0.0, 1.0);
    float sternT = clamp((17.8 - xz.y) / 4.2, 0.0, 1.0);
    float halfBeam = 7.45 * pow(max(bowT, 1e-6), 0.56) * mix(0.76, 1.0, sternT);
    if (xz.y < -18.5 || xz.y > 17.8 || abs(xz.x) > halfBeam) discard;
    terraceMask = smoothstep(halfBeam, halfBeam - 0.32, abs(xz.x));
  } else {
    outerDiscard = smoothstep(zRad + 2.8, zRad + 0.6, r);
    if (outerDiscard <= 0.004) discard;
    terraceMask = smoothstep(zRad + 0.35, zRad - 0.65, r);
  }
  float angRaw = angPre;

  // Common procedural noise fields
  float warp = fbm(xz * 0.42);
  float veinField = fbm(xz * 0.72 + vec2(warp * 1.85, -warp * 1.25));
  float fineVein = smoothstep(0.47, 0.535, veinField) * 0.28 + smoothstep(0.68, 0.76, veinField) * 0.18;
  float microGrain = fbm(xz * 5.2);

  // Base material synthesis per living zone style
  vec3 albedo = uBaseColor;
  float metallic = 0.0;
  float rough = 0.46;
  float puddle = smoothstep(0.40, 0.70, fbm(xz * 0.22 + vec2(2.7, -1.3))) * uWetness * terraceMask;
  float waterMask = 0.0;
  float goldLeaf = 0.0;
  float trimBand = 0.0;
  vec3 emissiveAdd = vec3(0.0);
  vec2 rippleGrad = vec2(0.0);
  float stoneMortar = 1.0;

  // Ripple helper
  float rippleA = sin(r * 4.4 - uTime * 1.85 + warp * 5.0);
  float rippleB = sin(dot(xz, vec2(3.1, -2.6)) + uTime * 2.3);
  float rippleC = cos(dot(xz, vec2(-2.2, 3.7)) - uTime * 1.6);
  rippleGrad = vec2(rippleA * 0.45 + rippleB * 0.35, rippleC * 0.45 - rippleB * 0.25) * (0.012 + 0.020 * puddle);

  // Interactive wave-field ripple perturbation (strictly zero when uRippleStrength <= 0.001)
  float dynCrest = 0.0;
  if (uRippleStrength > 0.001) {
    vec2 rUv = clamp(xz / (zRad * 2.0) + 0.5, 0.01, 0.99);
    vec4 rip = texture(uRippleTex, rUv);
    vec2 rNorm = rip.rg * 2.0 - 1.0;
    float rHeight = (rip.a - 0.5) * 2.0;
    rippleGrad += rNorm * uRippleStrength * 0.65;
    dynCrest = clamp(rip.b + abs(rHeight) * 0.35, 0.0, 1.0) * uRippleStrength;
  }

  // Helios-IX dual-scale concentric raindrop ripples across wet obsidian puddles
  if (uRainStrength > 0.01) {
    float camD = length(vPosW - uCamPos);
    float rFade = smoothstep(38.0, 5.0, camD);
    if (rFade > 0.01) {
      vec2 g1 = rainRippleGrad(xz, uTime, 0.72, 0.72, 11.7);
      vec2 g2 = rainRippleGrad(xz + vec2(3.7, -1.9), uTime, 1.32, 0.95, 43.1);
      rippleGrad += (g1 * 0.80 + g2 * 0.48) * uRainStrength * rFade * mix(0.025, 0.145, puddle);
    }
  }

  if (uGroundStyle == 1) {
    // 1: Epoch-Invincible warm mahogany/teak planking with brass rivets & helm compass
    float plankCoord = xz.x * 2.4;
    float plankId = floor(plankCoord);
    float plankFrac = fract(plankCoord);
    float plankSeam = smoothstep(0.025, 0.08, min(plankFrac, 1.0 - plankFrac));
    float jointOffset = mod(plankId, 2.0) * 0.5;
    float boardFrac = fract(xz.y * 0.26 + jointOffset);
    float boardSeam = smoothstep(0.012, 0.036, min(boardFrac, 1.0 - boardFrac));
    stoneMortar = min(plankSeam, boardSeam);
    float woodGrain = fbm(vec2(xz.x * 9.0, xz.y * 0.9 + plankId * 1.7));
    float plankVar = 0.84 + 0.26 * hash21(vec2(plankId * 3.1, floor(xz.y * 0.26 + jointOffset) * 2.3));
    albedo = mix(vec3(0.28, 0.14, 0.06), vec3(0.48, 0.26, 0.12), woodGrain * 0.7 + 0.3 * plankVar) * (0.48 + 0.52 * stoneMortar);
    // Brass rail curb & inlaid helm compass at z = -12.6
    float edgeDist = 7.45 * pow(max(clamp((xz.y + 18.5) / 7.5, 0.0, 1.0), 1e-6), 0.56) - abs(xz.x);
    trimBand = smoothstep(0.42, 0.12, edgeDist);
    albedo = mix(albedo, vec3(0.62, 0.46, 0.20), trimBand * 0.85);
    float helmD = length(xz - vec2(0.0, -12.6));
    float compass = exp(-sq((helmD - 2.1) * 28.0)) + exp(-sq((helmD - 1.1) * 32.0)) +
                    exp(-sq(abs(sin(atan(xz.y + 12.6, xz.x) * 4.0)) * 32.0)) * smoothstep(2.15, 1.9, helmD);
    goldLeaf = clamp(compass, 0.0, 1.0);
    albedo = mix(albedo, vec3(0.92, 0.72, 0.30), goldLeaf * 0.9);
    metallic = clamp(trimBand * 0.75 + goldLeaf * 0.9, 0.0, 0.92);
    rough = mix(0.62, 0.24, max(trimBand, goldLeaf));
    puddle *= 0.15;
  } else if (uGroundStyle == 2) {
    // 2: Mist Village wet cobblestones, raindrop ripples & central reflecting canal
    vec2 cobUv = xz * 1.35 + vec2(floor(xz.y * 1.35) * 0.5, 0.0);
    vec2 cf = fract(cobUv);
    vec2 ci = floor(cobUv);
    float m = smoothstep(0.04, 0.13, min(cf.x, 1.0 - cf.x)) * smoothstep(0.04, 0.13, min(cf.y, 1.0 - cf.y));
    stoneMortar = m;
    float cVar = 0.74 + 0.38 * hash21(ci * 1.9);
    float moss = smoothstep(0.45, 0.75, fbm(xz * 0.55)) * (1.0 - m * 0.7);
    vec3 cobCol = mix(vec3(0.11, 0.14, 0.21), vec3(0.20, 0.24, 0.33), cVar) * (0.48 + 0.52 * m);
    albedo = mix(cobCol, vec3(0.09, 0.20, 0.15), moss * 0.55);
    // Raindrop expanding concentric rings
    vec2 rc = floor(xz * 0.95);
    vec2 rf = fract(xz * 0.95) - 0.5;
    float rpPhase = fract(uTime * 1.3 + hash21(rc) * 7.0);
    float rpDist = length(rf - (vec2(hash21(rc + 3.1), hash21(rc + 8.7)) - 0.5) * 0.45);
    float rainRing = exp(-sq((rpDist - rpPhase * 0.48) * 26.0)) * (1.0 - rpPhase);
    rippleGrad += (rf / max(rpDist, 0.05)) * rainRing * 0.08;
    // Central reflecting canal outside stone bridge (|x| > 4.2 around z = -1.5)
    float canalBand = smoothstep(3.15, 2.55, abs(xz.y + 1.5)) * smoothstep(3.65, 4.45, abs(xz.x));
    waterMask = canalBand;
    float bridgeTrim = smoothstep(3.4, 3.0, abs(xz.y + 1.5)) * smoothstep(2.6, 3.1, abs(xz.y + 1.5)) * smoothstep(3.8, 4.4, abs(xz.x));
    float bridgeDeck = smoothstep(4.5, 3.8, abs(xz.x)) * smoothstep(3.6, 2.8, abs(xz.y + 1.5));
    albedo = mix(albedo, vec3(0.32, 0.34, 0.38), bridgeDeck * 0.45);
    albedo = mix(albedo, vec3(0.18, 0.20, 0.22), bridgeTrim * 0.8);
    if (waterMask > 0.01) {
      float caustic = dualCaustics(xz * 1.15, uTime * 0.9);
      vec3 canalCol = mix(vec3(0.03, 0.10, 0.16), vec3(0.11, 0.28, 0.36), clamp(caustic * 0.72, 0.0, 1.0));
      albedo = mix(albedo, canalCol, waterMask);
      emissiveAdd += vec3(0.14, 0.42, 0.56) * caustic * waterMask * 0.16;
      rippleGrad *= mix(1.0, 3.4, waterMask);
    }
    puddle = clamp(max(puddle * 0.95, waterMask), 0.0, 1.0);
    rough = mix(0.42, 0.04, puddle);
    metallic = 0.04;
  } else if (uGroundStyle == 3) {
    // 3: Esper Sanctuary flooded shallow crystal cathedral + stained-glass pools
    vec2 tileUv = xz * 0.55;
    vec2 tf = fract(tileUv);
    stoneMortar = smoothstep(0.02, 0.06, min(tf.x, 1.0 - tf.x)) * smoothstep(0.02, 0.06, min(tf.y, 1.0 - tf.y));
    float daisD = length(xz - vec2(0.0, -4.0));
    float daisMask = smoothstep(4.8, 3.6, daisD);
    float aisleMask = smoothstep(3.4, 2.4, abs(xz.x)) * smoothstep(-19.0, -16.0, xz.y);
    float dryMask = clamp(max(daisMask, aisleMask), 0.0, 1.0);
    waterMask = (1.0 - dryMask) * terraceMask;
    albedo = mix(uBaseColor * (0.68 + 0.32 * stoneMortar), uBaseColor * 1.25 + uAccentColor * 0.12, fineVein);
    float caustic = dualCaustics(xz * 0.92, uTime * 0.78);
    // Colorful stained-glass projections (rose / azure / amber)
    float sgA = exp(-dot(xz - vec2(-5.5, 4.0), xz - vec2(-5.5, 4.0)) * 0.045);
    float sgB = exp(-dot(xz - vec2(5.5, -1.5), xz - vec2(5.5, -1.5)) * 0.045);
    float sgC = exp(-dot(xz - vec2(-4.5, -10.0), xz - vec2(-4.5, -10.0)) * 0.05);
    emissiveAdd += vec3(0.95, 0.28, 0.58) * sgA * 0.24 + vec3(0.22, 0.72, 1.0) * sgB * 0.26 + vec3(1.0, 0.76, 0.26) * sgC * 0.22;
    emissiveAdd += vec3(0.22, 0.62, 0.92) * caustic * waterMask * 0.24;
    puddle = clamp(max(puddle * 0.65, waterMask * 0.92), 0.0, 1.0);
    rough = mix(0.32, 0.04, puddle);
    float hRing = aaRing(daisD - 3.6, 0.045, rFw) + aaRing(daisD - 6.2, 0.052, rFw);
    goldLeaf = clamp(hRing, 0.0, 1.0);
    albedo = mix(albedo, vec3(0.84, 0.72, 0.98), goldLeaf * 0.85);
    metallic = goldLeaf * 0.78;
  } else if (uGroundStyle == 4) {
    // 4: Midgar-Balamb Slums oil-slick concrete, steel grating & emerald Mako drainage trenches
    vec2 plateUv = xz * 0.52;
    vec2 pf = fract(plateUv);
    stoneMortar = smoothstep(0.02, 0.05, min(pf.x, 1.0 - pf.x)) * smoothstep(0.02, 0.05, min(pf.y, 1.0 - pf.y));
    float pVar = 0.80 + 0.28 * hash21(floor(plateUv) * 2.7);
    albedo = uBaseColor * pVar * (0.56 + 0.44 * stoneMortar) * (0.86 + 0.22 * microGrain);
    // Glowing emerald Mako trenches along |x| = 10.0 and z = -9.0
    float trenchX = smoothstep(1.15, 0.55, abs(abs(xz.x) - 10.0));
    float trenchZ = smoothstep(1.05, 0.48, abs(xz.y + 9.0));
    float trench = clamp(max(trenchX, trenchZ), 0.0, 1.0) * terraceMask;
    float hazardBand = smoothstep(1.55, 1.18, abs(abs(xz.x) - 10.0)) * smoothstep(1.05, 1.22, abs(abs(xz.x) - 10.0));
    float stripes = step(0.5, fract((xz.y + xz.x) * 1.15));
    albedo = mix(albedo, mix(vec3(0.10, 0.10, 0.10), vec3(0.88, 0.62, 0.12), stripes), hazardBand * 0.75);
    float makoFlow = 0.68 + 0.32 * sin(xz.y * 0.9 - uTime * 2.2 + fbm(xz * 0.8) * 4.0);
    albedo = mix(albedo, vec3(0.02, 0.28, 0.18), trench * 0.9);
    emissiveAdd += vec3(0.10, 0.96, 0.60) * trench * makoFlow * 0.92;
    puddle = clamp(max(puddle * 0.72, trench * 0.85), 0.0, 1.0);
    rough = mix(0.52, 0.08, puddle);
    metallic = 0.22;
  } else if (uGroundStyle == 5) {
    // 5: Mako Reactor Core 0 concentric steel catwalk + swirling central Lifestream pit
    float pitMask = smoothstep(4.65, 3.85, r);
    float ringIdx = floor(r * 0.55);
    float ringFrac = fract(r * 0.55);
    float segCount = max(12.0, floor(8.0 + ringIdx * 6.0));
    float segFrac = fract((angRaw + 3.14159265) / 6.2831853 * segCount);
    stoneMortar = min(smoothstep(0.03, 0.08, min(ringFrac, 1.0 - ringFrac)), smoothstep(0.03, 0.08, min(segFrac, 1.0 - segFrac)));
    albedo = mix(vec3(0.14, 0.17, 0.20), vec3(0.28, 0.32, 0.36), microGrain * 0.6) * (0.55 + 0.45 * stoneMortar);
    float spokes = step(0.86, abs(sin(angRaw * 6.0 + uTime * 0.7)));
    float swirl = fbm(vec2(r * 0.55 - uTime * 0.45, angRaw * 1.6 + uTime * 0.35));
    vec3 coreCol = mix(vec3(0.04, 0.58, 0.38), vec3(0.32, 1.0, 0.72), swirl);
    albedo = mix(albedo, coreCol * 0.4, pitMask);
    emissiveAdd += coreCol * pitMask * (1.25 - spokes * 0.45) * 1.15;
    float edgeGlow = exp(-sq((r - 4.75) * 9.0));
    emissiveAdd += vec3(0.14, 0.96, 0.68) * edgeGlow * 0.85;
    metallic = mix(0.68, 0.0, pitMask);
    rough = mix(0.32, 0.08, pitMask);
    puddle = pitMask * 0.9 + puddle * 0.25;
  } else {
    // 0 (zeal), 6 (farplane), 7 (altar): Radial ashlar travertine / mirror obsidian + Sevenfold gold leaf
    float ringIdx = floor(r * 0.52);
    float ringFrac = fract(r * 0.52);
    float segCount = max(10.0, floor(6.0 + ringIdx * 6.0));
    float segAngle = (angRaw + 3.14159265) / 6.2831853 * segCount + mod(ringIdx, 2.0) * 0.5;
    float segId = floor(segAngle);
    float segFrac = fract(segAngle);
    float radialMortar = smoothstep(0.018, 0.062, min(ringFrac, 1.0 - ringFrac));
    float arcWidth = 0.025 / max(0.35, r * 0.14);
    float arcMortar = smoothstep(arcWidth, arcWidth * 3.0, min(segFrac, 1.0 - segFrac));
    stoneMortar = min(radialMortar, arcMortar);
    float blockVar = 0.86 + 0.24 * hash21(vec2(ringIdx * 3.7, segId * 1.9));

    float trimInner = zRad - 1.07;
    float trimOuter = zRad - 0.29;
    float trimInnerGroove = exp(-sq((r - trimInner) * 14.0));
    trimBand = smoothstep(trimInner + 0.08, trimInner + 0.22, r) * smoothstep(trimOuter, trimOuter - 0.20, r);
    float outerStepAO = smoothstep(trimInner - 0.12, trimInner + 0.06, r) * smoothstep(trimInner + 0.30, trimInner + 0.08, r);

    vec3 stoneAlbedo = uBaseColor * blockVar * (0.58 + 0.42 * stoneMortar) * (0.90 + 0.18 * microGrain);
    stoneAlbedo = mix(stoneAlbedo, uBaseColor * 1.24 + uAccentColor * 0.10, fineVein * (1.0 - puddle * 0.35));
    stoneAlbedo *= (1.0 - trimInnerGroove * 0.62 - outerStepAO * 0.32);
    stoneAlbedo *= (1.0 - puddle * 0.32);

    // Style 0 (Zeal): turquoise flowing aqueduct channels on East & West flanks outside bridges
    if (uGroundStyle == 0 && zRad > 18.0) {
      float aqX = smoothstep(12.2, 12.8, abs(xz.x)) * smoothstep(16.4, 15.8, abs(xz.x));
      float brMid = smoothstep(2.9, 3.6, abs(xz.y));
      float brEnd = smoothstep(2.4, 3.1, abs(abs(xz.y) - 13.0));
      float aqMask = aqX * brMid * brEnd * terraceMask;
      waterMask = aqMask;
      if (aqMask > 0.01) {
        float flow = fbm(vec2(xz.x * 0.8, xz.y * 0.45 - uTime * 0.72));
        float flow2 = fbm(vec2(xz.x * 1.3 + 2.1, xz.y * 0.7 - uTime * 1.05));
        float aqCaustic = dualCaustics(vec2(xz.x * 1.05, xz.y * 0.75 - uTime * 0.35), uTime * 0.95);
        vec3 aquaCol = mix(vec3(0.04, 0.38, 0.56), vec3(0.18, 0.82, 0.90), smoothstep(0.28, 0.78, flow * 0.6 + flow2 * 0.4));
        stoneAlbedo = mix(stoneAlbedo, aquaCol, aqMask);
        emissiveAdd += vec3(0.14, 0.62, 0.78) * aqMask * (smoothstep(0.62, 0.88, flow2) * 0.24 + aqCaustic * 0.26);
        rippleGrad *= mix(1.0, 2.8, aqMask);
        puddle = clamp(max(puddle, aqMask * 0.95), 0.0, 1.0);
      }
    }

    vec3 bronzeAlbedo = mix(vec3(0.24, 0.18, 0.11), vec3(0.46, 0.34, 0.18), 0.35 + 0.15 * microGrain);
    float ang = angRaw + uTime * 0.022;
    float angRev = angRaw - uTime * 0.036;
    float sF = zRad / 12.85;
    float hRing1 = aaRing(r - 3.25 * sF, 0.036 * sF, rFw);
    float hRing2 = aaRing(r - 5.20 * sF, 0.042 * sF, rFw);
    float hRing3 = aaRing(r - 7.80 * sF, 0.044 * sF, rFw);
    float hRing4 = aaRing(r - 11.42 * sF, 0.052 * sF, rFw);
    float starLine = (1.0 - smoothstep(max(0.0, 0.028 - starFw * 0.8), 0.028 + starFw * 1.2, abs(starSinPre))) *
                     smoothstep(3.2 * sF, 3.4 * sF, r) * smoothstep(7.85 * sF, 7.65 * sF, r);
    float starOuter = (1.0 - smoothstep(max(0.0, 0.024 - starRevFw * 0.8), 0.024 + starRevFw * 1.2, abs(starSinRevPre))) *
                      smoothstep(5.2 * sF, 5.4 * sF, r) * smoothstep(7.85 * sF, 7.65 * sF, r) * 0.58;
    float ticks = smoothstep(0.90, 0.94, fract((ang / 6.2831853) * 24.0)) * aaRing(r - 6.50 * sF, 0.068 * sF, rFw);
    float minorTicks = smoothstep(0.93, 0.965, fract((angRev / 6.2831853) * 48.0)) * aaRing(r - 10.75 * sF, 0.054 * sF, rFw) * 0.68;
    goldLeaf = clamp(hRing1 * 0.88 + hRing2 * 0.96 + hRing3 * 0.88 + hRing4 * 0.80 + starLine * 0.72 + starOuter + ticks * 0.68 + minorTicks, 0.0, 1.0) * terraceMask * (1.0 - waterMask);

    vec3 goldAlbedo = mix(vec3(0.84, 0.64, 0.28), vec3(0.96, 0.42, 0.16), uRuinMix * 0.55);
    albedo = mix(stoneAlbedo, bronzeAlbedo, trimBand);
    albedo = mix(albedo, goldAlbedo, goldLeaf * 0.92);
    metallic = clamp(trimBand * 0.82 + goldLeaf * 0.92, 0.0, 0.95);
    rough = mix(0.46, 0.045, puddle);
    rough = mix(rough, 0.30, trimBand);
    rough = mix(rough, 0.22, goldLeaf);
    if (uGroundStyle == 6 || uGroundStyle == 7) {
      // Farplane / Altar: luminous memory ripples on mirror obsidian
      float memWave = exp(-sq(sin(r * 0.85 - uTime * 1.15) * 6.0)) * 0.14;
      emissiveAdd += mix(vec3(0.42, 0.72, 1.0), vec3(1.0, 0.78, 0.30), 0.5 + 0.5 * sin(ang * 2.0)) * memWave;
      rough = min(rough, 0.18);
    }
  }

  // Perturbed stone/water surface normal
  float h0 = fbm(xz * 2.15) * 0.6 + microGrain * 0.4;
  float hx = fbm(xz * 2.15 + vec2(0.045, 0.0)) * 0.6 + fbm((xz + vec2(0.045, 0.0)) * 5.2) * 0.4;
  float hz = fbm(xz * 2.15 + vec2(0.0, 0.045)) * 0.6 + fbm((xz + vec2(0.0, 0.045)) * 5.2) * 0.4;
  vec3 stoneN = normalize(vec3((h0 - hx) * 0.72 + (1.0 - stoneMortar) * 0.12, 1.0, (h0 - hz) * 0.72 + (1.0 - stoneMortar) * 0.12));
  vec3 puddleN = normalize(vec3(rippleGrad.x, 1.0, rippleGrad.y));
  vec3 N = normalize(mix(stoneN, puddleN, puddle * 0.88));
  vec3 V = normalize(uCamPos - vPosW);
  float ndv = max(dot(N, V), 0.001);

  vec3 F0 = mix(vec3(0.04), albedo, metallic);
  vec3 fres = fresnelSchlick(ndv, F0);

  // REAL planar reflection of active era panorama (vertically flipped + ripple-perturbed!)
  vec2 scrUv = gl_FragCoord.xy / max(uScreenSize, vec2(1.0));
  vec2 refUv = vec2(scrUv.x, clamp(1.0 - scrUv.y * 0.92, 0.04, 0.96));
  vec2 distort = rippleGrad * mix(1.4, 2.8, puddle) + stoneN.xz * mix(0.045, 0.008, puddle);
  vec2 pUv = vec2(
    clamp((refUv.x - 0.5) * 0.86 + 0.5 + uBgParallaxX + distort.x, 0.002, 0.998),
    clamp((refUv.y - 0.5) * 0.90 + 0.52 + uBgParallaxY + distort.y, 0.002, 0.998)
  );
  vec3 panoA = pow(max(texture(uBgTexA, pUv).rgb, vec3(0.0)), vec3(2.2));
  vec3 panoB = pow(max(texture(uBgTexB, pUv).rgb, vec3(0.0)), vec3(2.2));
  vec3 envRefl = mix(panoA, panoB, clamp(uBgMix, 0.0, 1.0)) * uBgExposure;
  envRefl = mix(mix(envRefl, uFogColor * 0.92, rough * 0.65), envRefl, puddle * 0.85);

  // Base diffuse + hemisphere ambient sky bounce
  float hemi = 0.52 + 0.48 * N.y;
  vec3 diffColor = albedo * (1.0 - metallic);

  // Landscaped emerald town lawns / courtyard planters (darkened to wet slate-basalt under Helios-IX foundry)
  if (uGroundStyle == 0 && zRad > 20.0 && uHeliosAmt < 0.5) {
    float cornerX = smoothstep(8.2, 10.6, abs(xz.x)) * smoothstep(23.0, 20.8, abs(xz.x));
    float cornerZ = smoothstep(6.2, 8.6, abs(xz.y)) * smoothstep(21.5, 19.2, abs(xz.y));
    float avenueX = smoothstep(4.2, 5.4, abs(xz.x));
    float lawn = cornerX * cornerZ * avenueX * (1.0 - waterMask) * (1.0 - goldLeaf);
    if (lawn > 0.01) {
      vec3 grassCol = mix(vec3(0.14, 0.34, 0.12), vec3(0.28, 0.52, 0.18), fbm(xz * 1.1));
      diffColor = mix(diffColor, grassCol, lawn * 0.88);
      rough = mix(rough, 0.88, lawn);
    }
  } else if (uGroundStyle == 2 && zRad > 20.0) {
    float mLawn = smoothstep(10.5, 13.0, abs(xz.x)) * smoothstep(5.5, 7.8, abs(xz.y + 1.5)) * smoothstep(24.0, 21.5, r);
    if (mLawn > 0.01) {
      vec3 mossGrass = mix(vec3(0.08, 0.20, 0.14), vec3(0.16, 0.30, 0.20), fbm(xz * 0.95));
      diffColor = mix(diffColor, mossGrass, mLawn * 0.72 * (1.0 - waterMask) * (1.0 - uHeliosAmt * 0.65));
    }
  }

  // Helios-IX wet black-marble puddle darkening & subtle machined deck grid seams
  if (uHeliosAmt > 0.01 && uGroundStyle != 1) {
    diffColor *= mix(1.0, 0.34, puddle * uHeliosAmt);
    vec2 plate = abs(fract(xz * 0.38) - 0.5);
    float seamLine = smoothstep(0.478, 0.494, max(plate.x, plate.y));
    diffColor *= (1.0 - seamLine * 0.42 * uHeliosAmt);
    rough = mix(rough, 0.042, puddle * uHeliosAmt * 0.88);
  }

  vec3 color = diffColor * mix(uFogColor * 0.68, vec3(0.32, 0.36, 0.42), hemi) * (0.50 + 0.14 * uRuinMix) + emissiveAdd;
  if (dynCrest > 0.001) {
    float ripCaustic = dualCaustics(xz * 1.35 + rippleGrad * 4.5, uTime * 1.25);
    vec3 crestCol = mix(vec3(0.55, 0.86, 1.0), vec3(0.98, 0.82, 0.42), 0.25 + 0.35 * uRuinMix);
    color += crestCol * dynCrest * (0.28 + 0.42 * puddle) * (0.65 + 0.55 * ripCaustic);
  }

  // Blend real planar reflection
  float reflStrength = clamp(0.14 + puddle * 0.86 + trimBand * 0.28 + goldLeaf * 0.55 + uHeliosAmt * 0.18 * puddle, 0.0, 1.0);
  color += envRefl * fres * reflStrength * (0.58 + 0.58 * puddle + 0.65 * goldLeaf);

  // Dynamic 4-light GGX response
  for (int i = 0; i < 4; i++) {
    vec3 lVec = uLightPos[i] - vPosW;
    float d2 = dot(lVec, lVec);
    vec3 L = lVec * inversesqrt(max(d2, 1e-4));
    float att = 1.0 / (1.0 + d2 * 0.085);
    float ndl = max(dot(N, L), 0.0);
    vec3 H = normalize(L + V);
    float D = ggxDist(max(dot(N, H), 0.0), max(rough, 0.05));
    vec3 F = fresnelSchlick(max(dot(H, V), 0.0), F0);
    vec3 spec = D * F * (0.25 / max(ndv * 0.85 + 0.15, 0.1));
    color += (diffColor * ndl * 0.82 + min(spec, vec3(6.0)) * ndl) * uLightCol[i] * att;
  }

  // Flickering 2700K warm brazier/lamp pools (up to 12)
  for (int i = 0; i < 12; i++) {
    vec3 bVec = uBrazierPos[i] - vPosW;
    float d2 = dot(bVec, bVec);
    if (d2 > 140.0) continue;
    vec3 L = bVec * inversesqrt(max(d2, 1e-4));
    float att = 1.0 / (1.0 + d2 * 0.11);
    float ndl = max(dot(N, L), 0.0);
    vec3 H = normalize(L + V);
    float D = ggxDist(max(dot(N, H), 0.0), max(rough, 0.06));
    vec3 F = fresnelSchlick(max(dot(H, V), 0.0), F0);
    vec3 spec = min(D * F * 0.22, vec3(5.0)) * ndl;
    color += (diffColor * ndl * 0.90 + spec * (0.8 + 0.8 * puddle)) * uBrazierCol[i] * att;
  }

  // Helios-IX blazing Chrono-Core specular streak & opposing orbital bulkhead bay bounce
  if (uHeliosAmt > 0.01 && uGroundStyle != 1) {
    vec3 R = reflect(-V, N);
    vec3 toCore = normalize(uCorePos - vPosW);
    float coreStreak = pow(max(dot(R, toCore), 0.0), mix(18.0, 96.0, puddle));
    color += uCoreCol * coreStreak * (0.55 + 0.75 * uCoreSurge) * mix(0.24, 1.15, puddle) * uHeliosAmt;
    float floorFade = 1.0 - smoothstep(10.5, zRad * 0.95, r);
    float bayRefl = pow(max(dot(R, normalize(vec3(0.0, 0.16, -0.98))), 0.0), 10.0) * puddle * floorFade;
    color += vec3(0.14, 0.48, 0.88) * bayRefl * 0.44 * uHeliosAmt;
  }

  // Crisp multi-lobe contact shadows beneath every grounded character, NPC, chest & enemy (up to 20)
  float shadowMul = 1.0;
  for (int i = 0; i < 20; i++) {
    vec4 s = uShadows[i];
    if (s.w <= 0.01) continue;
    vec2 dd = (xz - s.xy) / max(s.z, 0.1);
    float sd2 = dot(dd, dd);
    float coreLobe = exp(-sd2 * 7.8) * 0.66;
    float penumbraLobe = exp(-sd2 * 1.95) * 0.36;
    float occ = clamp(coreLobe + penumbraLobe, 0.0, 1.0) * s.w;
    shadowMul *= (1.0 - occ * 0.78);
  }
  color *= shadowMul;

  // Hairline metallic-gold leaf subtle shimmer
  vec3 inlayGlowCol = mix(vec3(0.98, 0.78, 0.36), uScorchColor, clamp(uCircleBoost * 0.55, 0.0, 0.85));
  float subtlePulse = 0.84 + 0.16 * sin(uTime * 1.65 - r * 0.45);
  color += inlayGlowCol * goldLeaf * subtlePulse * (0.14 + uRuinMix * 0.16 + uCircleBoost * 0.72 + uHeliosAmt * 0.12);

  // Elemental spell impact scorch rings
  for (int i = 0; i < 4; i++) {
    vec4 sc = uScorches[i];
    if (sc.w <= 0.01) continue;
    float sd = length(xz - sc.xy);
    float burn = exp(-sq(sd / max(sc.z, 0.1))) * sc.w;
    float rim = exp(-sq((sd - sc.z * 0.9) * 5.0)) * sc.w;
    color = mix(color, color * 0.34, burn * 0.60);
    color += uScorchColor * rim * 1.25;
  }

  // Soft drifting low-lying atmospheric horizon mist past outer perimeter (skipped on ship deck)
  float edgeMistBand = uGroundStyle == 1 ? 0.0 : smoothstep(zRad - 3.6, zRad + 0.8, r);
  float mistWisp = fbm(xz * 0.19 + vec2(uTime * 0.06, -uTime * 0.04));
  float mistAlpha = edgeMistBand * (0.35 + 0.55 * mistWisp);
  color = mix(color, uFogColor * 0.92, clamp(mistAlpha, 0.0, 0.92));

  // Distance fog
  float dist = length(uCamPos - vPosW);
  float fog = 1.0 - exp(-pow(max(dist * uFogDensity, 1e-6), 1.32));
  color = mix(color, uFogColor * 0.90, clamp(fog, 0.0, 0.84));

  float outAlpha = uGroundStyle == 1
    ? terraceMask
    : clamp(terraceMask + edgeMistBand * mistWisp * 0.48, 0.0, 1.0) * outerDiscard;
  fragColor = vec4(max(color, vec3(0.0)), outAlpha);
}
`;

export const CONE_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec2 aUv;
uniform mat4 uViewProj;
uniform vec3 uApex;
uniform float uRTop;
uniform float uRBot;
uniform float uHeight;
out vec2 vUv;
out vec3 vPosW;
out vec3 vNormW;
void main() {
  float r = mix(uRTop, uRBot, aUv.y);
  vec3 wp = uApex + vec3(aPos.x * r, -aUv.y * uHeight, aPos.z * r);
  vUv = aUv;
  vPosW = wp;
  vNormW = normalize(vec3(aNorm.x, 0.18, aNorm.z));
  gl_Position = uViewProj * vec4(wp, 1.0);
}
`;

export const CONE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
in vec3 vPosW;
in vec3 vNormW;
uniform vec3 uCamPos;
uniform vec3 uColor;
uniform float uIntensity;
uniform float uTime;
out vec4 fragColor;
void main() {
  vec3 V = normalize(uCamPos - vPosW);
  float fres = pow(abs(dot(normalize(vNormW), V)), 1.85);
  float vFade = smoothstep(0.0, 0.22, vUv.y) * pow(max(0.0, 1.0 - vUv.y), 1.55);
  float wisp = 0.82 + 0.18 * sin(vUv.y * 7.0 - uTime * 0.95 + vUv.x * 12.566);
  vec3 col = uColor * fres * vFade * wisp * uIntensity;
  fragColor = vec4(col, 1.0);
}
`;

export const SABER_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aUv;
uniform mat4 uViewProj;
out vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

export const SABER_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform vec3 uColor;
uniform vec3 uCoreColor;
uniform float uIntensity;
uniform float uIsTrail;
uniform float uTime;
out vec4 fragColor;

float sq(float x) {
  return x * x;
}

vec3 thinFilmColor(float cosTheta, float thicknessNm, float iorFilm) {
  float c0 = clamp(abs(cosTheta), 0.0, 1.0);
  float n2 = max(1.01, iorFilm);
  float sinT2 = max(0.0, (1.0 / (n2 * n2)) * (1.0 - c0 * c0));
  float cosT = sqrt(max(0.0, 1.0 - sinT2));
  float opd = 2.0 * n2 * max(0.0, thicknessNm) * cosT;
  float r0 = (1.0 - n2) / (1.0 + n2);
  float oneMinusC = 1.0 - c0;
  float omc2 = oneMinusC * oneMinusC;
  float refl = clamp(r0 * r0 + (1.0 - r0 * r0) * omc2 * omc2 * oneMinusC, 0.08, 0.96);
  const float w[6] = float[6](410.0, 460.0, 510.0, 560.0, 610.0, 670.0);
  const float wr[6] = float[6](0.16, 0.02, 0.04, 0.30, 0.44, 0.34);
  const float wg[6] = float[6](0.02, 0.14, 0.38, 0.38, 0.14, 0.02);
  const float wb[6] = float[6](0.46, 0.44, 0.14, 0.02, 0.00, 0.00);
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 6; i++) {
    float phase = 6.28318530718 * opd / w[i] + 3.14159265359;
    float spec = mix(0.25, 1.0, clamp(0.5 + 0.5 * cos(phase), 0.0, 1.0));
    acc.r += wr[i] * spec;
    acc.g += wg[i] * spec;
    acc.b += wb[i] * spec;
  }
  return clamp(acc * (0.55 + 0.75 * refl), 0.0, 1.0);
}

void main() {
  if (uIsTrail > 0.5) {
    float along = smoothstep(0.0, 0.2, vUv.x) * (1.0 - smoothstep(0.75, 1.0, vUv.x));
    float wake = pow(max(0.0, 1.0 - vUv.y), 2.1);
    vec3 film = thinFilmColor(clamp(1.0 - vUv.y, 0.0, 1.0), 340.0 + 190.0 * vUv.x, 1.42);
    vec3 tint = mix(uColor, mix(uColor, film, 0.42), smoothstep(0.15, 0.85, vUv.y));
    vec3 col = mix(tint, uCoreColor, wake * 0.30) * wake * along * uIntensity * 0.64;
    fragColor = vec4(col, 1.0);
  } else {
    float across = abs(vUv.x - 0.5) * 2.0;
    float tipFade = smoothstep(1.0, 0.88, vUv.y) * smoothstep(0.0, 0.05, vUv.y);
    float core = exp(-across * across * 18.0);
    float inner = exp(-across * across * 4.2);
    float outer = pow(max(0.0, 1.0 - across), 2.4);
    float hum = 1.0 + 0.05 * sin(uTime * 50.0 + vUv.y * 24.0);
    float bladeCos = sqrt(max(0.0, 1.0 - min(1.0, across * across)));
    vec3 film = thinFilmColor(bladeCos, 380.0 + 180.0 * sin(vUv.y * 14.0 - uTime * 6.0), 1.46);
    float rimShimmer = exp(-sq((across - 0.68) * 7.5)) * (0.78 + 0.22 * sin(uTime * 22.0 + vUv.y * 18.0));
    vec3 bladeCol = uCoreColor * core * 2.4
      + uColor * (inner * 1.15 + outer * 0.72) * hum
      + mix(uColor, film, 0.72) * (outer * 0.44 + rimShimmer * 0.52);
    vec3 col = bladeCol * tipFade * uIntensity;
    fragColor = vec4(col, 1.0);
  }
}
`;

export const FLARE_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
uniform mat4 uViewProj;
uniform mat4 uModel;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = uViewProj * uModel * vec4(aPos, 0.0, 1.0);
}
`;

export const FLARE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform vec3 uTint;
uniform float uIntensity;
out vec4 fragColor;
void main() {
  vec2 d = vUv - 0.5;
  float streak = exp(-abs(d.y) * 34.0) * exp(-abs(d.x) * 3.8);
  float core = exp(-dot(d, d) * 44.0);
  vec3 col = uTint * (streak * 1.15 + core * 1.85) * uIntensity;
  fragColor = vec4(col, 1.0);
}
`;

export const PORTAL_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
uniform mat4 uViewProj;
uniform mat4 uModel;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = uViewProj * uModel * vec4(aPos, 0.0, 1.0);
}
`;

export const PORTAL_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform float uTime;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uIntensity;
out vec4 fragColor;

float sq(float x) {
  return x * x;
}

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.12);
  return fract(p.x * p.y);
}

vec3 thinFilmColor(float cosTheta, float thicknessNm, float iorFilm) {
  float c0 = clamp(abs(cosTheta), 0.0, 1.0);
  float n2 = max(1.01, iorFilm);
  float sinT2 = max(0.0, (1.0 / (n2 * n2)) * (1.0 - c0 * c0));
  float cosT = sqrt(max(0.0, 1.0 - sinT2));
  float opd = 2.0 * n2 * max(0.0, thicknessNm) * cosT;
  float r0 = (1.0 - n2) / (1.0 + n2);
  float oneMinusC = 1.0 - c0;
  float omc2 = oneMinusC * oneMinusC;
  float refl = clamp(r0 * r0 + (1.0 - r0 * r0) * omc2 * omc2 * oneMinusC, 0.08, 0.96);
  const float w[6] = float[6](410.0, 460.0, 510.0, 560.0, 610.0, 670.0);
  const float wr[6] = float[6](0.16, 0.02, 0.04, 0.30, 0.44, 0.34);
  const float wg[6] = float[6](0.02, 0.14, 0.38, 0.38, 0.14, 0.02);
  const float wb[6] = float[6](0.46, 0.44, 0.14, 0.02, 0.00, 0.00);
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 6; i++) {
    float phase = 6.28318530718 * opd / w[i] + 3.14159265359;
    float spec = mix(0.25, 1.0, clamp(0.5 + 0.5 * cos(phase), 0.0, 1.0));
    acc.r += wr[i] * spec;
    acc.g += wg[i] * spec;
    acc.b += wb[i] * spec;
  }
  return clamp(acc * (0.55 + 0.75 * refl), 0.0, 1.0);
}

void main() {
  vec2 d = (vUv - 0.5) * 2.0;
  float r = length(d);
  if (r > 1.0) discard;
  float ang = atan(d.y, d.x);

  float swirlA = sin(ang * 5.0 + r * 12.0 - uTime * 2.6) * 0.5 + 0.5;
  float swirlB = sin(ang * 3.0 - r * 9.0 + uTime * 1.9) * 0.5 + 0.5;
  float swirlC = sin(ang * 8.0 + r * 16.0 - uTime * 3.4) * 0.5 + 0.5;
  float spiral = pow(max(swirlA * 0.55 + swirlB * 0.30 + swirlC * 0.15, 1e-6), 2.1);

  float clockTicks = step(0.76, fract((ang + uTime * 0.30) / 6.2831853 * 12.0)) *
                     smoothstep(0.68, 0.72, r) * smoothstep(0.88, 0.84, r);

  float innerRing = exp(-sq((r - 0.56) * 20.0));
  float rim = exp(-sq((r - 0.90) * 14.0));
  float core = exp(-r * r * 12.0);
  float shimmer = 0.90 + 0.10 * sin(uTime * 4.0 + r * 16.0 + hash21(floor(d * 8.0)));
  vec2 stUv = (d + vec2(uTime * 0.018, -uTime * 0.014)) * 11.0;
  vec2 stCell = floor(stUv);
  vec2 stLocal = fract(stUv) - 0.5;
  vec2 stJit = vec2(hash21(stCell), hash21(stCell + 17.3)) * 0.56 - 0.28;
  float stActive = step(0.68, hash21(stCell + 41.7));
  float stDist = length(stLocal - stJit);
  float starDust = stActive * exp(-stDist * stDist * 68.0) * smoothstep(0.90, 0.22, r);

  // Analytical thin-film optical interference across the portal horizon & rim
  float cosPortal = clamp(sqrt(max(0.0, 1.0 - r * r)), 0.0, 1.0);
  float filmThick = 340.0 + 210.0 * sin(ang * 3.0 + r * 7.5 - uTime * 1.4);
  vec3 irid = thinFilmColor(cosPortal, filmThick, 1.42);
  float rimShimmer = exp(-sq((r - 0.90) * 22.0)) * (0.80 + 0.35 * sin(ang * 12.0 - uTime * 4.2));

  // Deep cosmic midnight-indigo wormhole interior so the Chrono-Gate reads dramatically even against bright sunlit skies!
  vec3 baseVoid = mix(vec3(0.015, 0.032, 0.12), vec3(0.06, 0.10, 0.28), spiral * 0.75);
  vec3 filament = mix(vec3(0.42, 0.18, 0.85), mix(uColorA, irid, 0.42), swirlA) * spiral * 1.12;
  vec3 col = baseVoid + filament + irid * (innerRing * 0.48 + rimShimmer * 0.85) + vec3(0.88, 0.95, 1.0) * (starDust * 1.35 + core * 0.28);
  col += mix(uColorA, uColorB, 0.55) * (clockTicks * 0.95 + innerRing * 0.38);
  col += mix(uColorA, mix(vec3(0.95, 0.86, 0.52), irid, 0.48), 0.45) * rim * 1.15;
  col *= shimmer * uIntensity;

  float alpha = smoothstep(1.0, 0.78, r) * (0.90 + 0.10 * rim);
  fragColor = vec4(col, alpha);
}
`;

// Camera-facing soft optical bokeh Pyreflies / cinema dust motes (billboard quads!)
export const SWARM_VERT = `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec3 aPos;       // billboard corner (-1..1, -1..1, 0)
layout(location = 1) in vec3 aNorm;      // reserved for compatibility
layout(location = 2) in vec4 aQuat;      // instance quaternion from XL SIMD128
layout(location = 3) in vec4 aPosScale;  // instance (x, y, z, scale) from XL SIMD128

uniform mat4 uViewProj;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uCamPos;
uniform float uSizeMul;
uniform float uTime;

out vec2 vLocalUv;
out float vSeed;
out float vHeight;
out float vBokeh;
out float vWarmth;
out float vNearFade;

void main() {
  float seed = float(gl_InstanceID & 255) / 255.0;
  float seedB = float((gl_InstanceID * 37) & 255) / 255.0;

  // Soft distance-aware optical bokeh expansion; fade out motes right in front of the camera lens!
  vec3 center = aPosScale.xyz;
  center.y += sin(uTime * 0.85 + seed * 25.13) * 0.14;
  float dist = length(center - uCamPos);
  float nearFade = smoothstep(2.0, 4.8, dist);
  float coc = clamp(abs(dist - 8.5) / 14.0, 0.0, 1.0);
  float sizeVar = 0.72 + 0.88 * seedB;
  float radius = max(0.035, aPosScale.w * uSizeMul * sizeVar * (1.0 + coc * 0.85));

  // Strictly camera-facing billboard quad (zero spinning triangle edges!)
  vec3 wp = center + (uCamRight * aPos.x + uCamUp * aPos.y) * radius;

  vLocalUv = aPos.xy;
  vSeed = seed;
  vHeight = clamp(center.y / 8.5, 0.0, 1.0);
  vBokeh = coc;
  vWarmth = seedB;
  vNearFade = nearFade;
  gl_Position = uViewProj * vec4(wp, 1.0);
}
`;

export const SWARM_FRAG = `#version 300 es
precision highp float;
precision highp int;
in vec2 vLocalUv;
in float vSeed;
in float vHeight;
in float vBokeh;
in float vWarmth;
in float vNearFade;

uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uTime;
uniform float uBoost;

out vec4 fragColor;

void main() {
  float r2 = dot(vLocalUv, vLocalUv);
  if (r2 >= 1.0) discard;
  float r = sqrt(r2);

  // Soft radial-Gaussian optical bokeh halo + subtle defocused lens disc rim
  float gaussian = exp(-r2 * mix(6.8, 3.6, vBokeh));
  float bokehDisc = smoothstep(0.98, 0.72, r) * (0.52 + 0.48 * smoothstep(0.35, 0.78, r)) * vBokeh * 0.42;
  float core = exp(-r2 * mix(28.0, 14.0, vBokeh));
  float edgeMask = smoothstep(1.0, 0.62, r);

  // Warm incandescent blackbody core blended gently with era palette accent
  vec3 paletteCol = mix(uColorA, uColorB, fract(vSeed * 3.7 + vWarmth * 0.35));
  vec3 blackbodyCore = mix(vec3(1.0, 0.80, 0.46), vec3(1.0, 0.96, 0.88), vWarmth);
  vec3 col = paletteCol * (gaussian * 0.85 + bokehDisc) + mix(paletteCol, blackbodyCore, 0.68) * core * 1.15;

  // Gentle organic shimmer & vertical height fade
  float twinkle = 0.64 + 0.36 * sin(uTime * (1.8 + vWarmth * 1.6) + vSeed * 43.9);
  float softY = smoothstep(0.0, 0.28, vHeight) * smoothstep(1.0, 0.68, vHeight);
  float energy = edgeMask * twinkle * uBoost * (0.38 + 0.62 * softY) * (0.62 - 0.16 * vBokeh) * vNearFade;

  fragColor = vec4(col * energy, 1.0);
}
`;

// Transparent Real-Time Shadow-Catcher & Dynamic Light-Pool Ground for Fixed-Camera Pre-Rendered Zones
// Keeps the painted cobblestone streets, mahogany decks & flooded catwalks 100% visible while
// anchoring every 3D RigMesh-3D character, NPC, chest & exit beacon with grounded shadows & glow!
export const SHADOW_CATCHER_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec2 aUv;
uniform mat4 uViewProj;
out vec3 vPosW;
void main() {
  vPosW = aPos;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

export const SHADOW_CATCHER_FRAG = `#version 300 es
precision highp float;
in vec3 vPosW;
uniform vec4 uShadows[16];     // (x, z, radius, alpha)
uniform vec4 uPools[8];        // (x, z, radius, intensity) — exit beacons, draw points, chests
uniform vec3 uPoolCols[8];     // linear RGB color of each ground pool
uniform float uTime;
out vec4 fragColor;

float sq(float x) {
  return x * x;
}

void main() {
  vec2 xz = vPosW.xz;

  // Grounded multi-lobe elliptical contact shadows beneath every hero, NPC, enemy & chest
  float occ = 0.0;
  for (int i = 0; i < 16; i++) {
    vec4 s = uShadows[i];
    if (s.w <= 0.01) continue;
    vec2 dd = (xz - s.xy) / max(s.z, 0.12);
    float sd2 = dot(dd, dd);
    float core = exp(-sd2 * 7.2) * 0.56;
    float soft = exp(-sd2 * 1.9) * 0.28;
    occ = max(occ, clamp(core + soft, 0.0, 0.85) * s.w);
  }

  // Luminous interactive ground rings & pools (exit chevrons, Draw Points, Relic Chests)
  vec3 glow = vec3(0.0);
  float glowA = 0.0;
  for (int i = 0; i < 8; i++) {
    vec4 p = uPools[i];
    if (p.w <= 0.01) continue;
    float d = length(xz - p.xy) / max(p.z, 0.15);
    float disc = exp(-d * d * 2.4) * 0.34;
    float ring = exp(-sq((d - 0.78) * 10.0)) * (0.65 + 0.35 * sin(uTime * 3.0 + float(i) * 1.7));
    float amt = (disc + ring) * p.w;
    glow += uPoolCols[i] * amt;
    glowA = max(glowA, clamp(amt * 0.65, 0.0, 0.72));
  }

  float outA = max(occ * 0.72, glowA);
  if (outA < 0.006) discard;
  vec3 outCol = mix(vec3(0.02, 0.03, 0.08), glow, clamp(glowA / max(outA, 1e-4), 0.0, 1.0));
  fragColor = vec4(outCol, outA);
}
`;

// Skies of Arcadia 3D Sky-Sea Overworld Shader: endless golden-azure cloud ocean below floating islands
export const SKY_SEA_VERT = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.9999, 1.0);
}
`;

export const SKY_SEA_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform float uTime;
uniform float uShipYaw;
uniform vec2 uShipPos;
uniform vec3 uCamPos;
uniform mat4 uInvViewProj;
uniform float uMoodId;
uniform vec3 uCoreCol;
uniform vec3 uSkyHorizon;
uniform vec3 uKeyCol;
uniform float uHeliosAmt;
out vec4 fragColor;

float sq(float x) {
  return x * x;
}

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.56);
  return fract(p.x * p.y);
}
vec2 hash22s(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p *= 2.05;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec4 ndc = vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec4 wp = uInvViewProj * ndc;
  vec3 dir = normalize(wp.xyz / max(wp.w, 1e-5) - uCamPos);

  vec3 sunDir = normalize(vec3(0.46, 0.30, -0.83));
  float sunAmt = max(dot(dir, sunDir), 0.0);
  vec3 coreAccent = dot(uCoreCol, uCoreCol) > 0.01 ? uCoreCol : vec3(1.0, 0.56, 0.14);
  vec3 keyLight = dot(uKeyCol, uKeyCol) > 0.01 ? uKeyCol : vec3(1.85, 1.40, 0.85);
  vec3 horTint = dot(uSkyHorizon, uSkyHorizon) > 0.002 ? uSkyHorizon : vec3(0.068, 0.095, 0.155);

  vec3 zenith = vec3(0.008, 0.016, 0.042);
  vec3 midSky = mix(vec3(0.022, 0.052, 0.115), horTint * 1.15, 0.45);
  vec3 horizon = mix(vec3(0.065, 0.105, 0.165), horTint * 1.65, 0.55);
  vec3 goldenGlow = coreAccent * 1.15;
  vec3 amberMist = mix(horTint, coreAccent * 0.45, 0.42);

  float upT = clamp(dir.y, 0.0, 1.0);
  vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.28, upT));
  col = mix(col, zenith, smoothstep(0.18, 0.80, upT));

  // Crisp upper orbital starfield
  vec2 starUv = vec2(atan(dir.x, -dir.z) * 44.0, asin(clamp(dir.y, -1.0, 1.0)) * 44.0);
  vec2 sc = floor(starUv);
  vec2 sf = fract(starUv) - 0.5;
  float sr = hash21(sc);
  if (sr > 0.986 && dir.y > -0.02) {
    float sd = length(sf - (hash22s(sc + 7.3) - 0.5) * 0.5);
    float twinkle = 0.72 + 0.28 * sin(uTime * 2.1 + sr * 120.0);
    col += mix(vec3(0.75, 0.88, 1.0), vec3(1.0, 0.86, 0.65), fract(sr * 37.0))
      * smoothstep(0.085, 0.0, sd) * twinkle * smoothstep(-0.02, 0.26, dir.y) * 1.35;
  }

  // Curved Aether Planet crescent limb towering behind the cloud-sea horizon
  vec3 planetCenter = normalize(vec3(-0.18, -0.34, -0.92));
  float cosE = dot(dir, planetCenter);
  float planetAng = 0.84;
  float atmo = exp(-abs(cosE - planetAng) * 34.0) * smoothstep(-0.12, 0.22, dir.y + 0.14);
  float term = smoothstep(-0.24, 0.52, dot(dir, sunDir) + 0.34);
  vec3 atmoCol = mix(vec3(0.16, 0.62, 1.45), coreAccent * 0.85, 0.25);
  col += atmoCol * atmo * (0.72 + 1.25 * term);
  if (cosE > planetAng && dir.y > -0.04) {
    float limb = smoothstep(planetAng, planetAng + 0.032, cosE);
    vec2 pUv = vec2(atan(dir.x + 0.18, -dir.z + 0.01) * 4.5 + uTime * 0.006, (dir.y + 0.34) * 5.8);
    float pw = fbm(pUv * 1.4);
    float clouds = smoothstep(0.38, 0.78, fbm(pUv * 2.4 + vec2(pw * 1.5, 0.0)));
    vec3 pOcean = mix(vec3(0.005, 0.016, 0.048), vec3(0.024, 0.11, 0.28), term);
    vec3 pCloud = mix(vec3(0.024, 0.038, 0.072), vec3(0.42, 0.58, 0.78) * 0.72, term);
    vec3 pCol = mix(pOcean, pCloud, clouds * 0.84);
    float pRim = pow(clamp(1.0 - (cosE - planetAng) * 8.2, 0.0, 1.0), 2.8);
    pCol += atmoCol * pRim * (1.1 + 1.1 * term);
    col = mix(col, pCol, limb * smoothstep(-0.04, 0.04, dir.y));
  }

  // Mie aureole + crisp sun disc
  col += amberMist * pow(sunAmt, 3.0) * 0.44;
  col += goldenGlow * pow(sunAmt, 12.0) * 0.52;
  col += keyLight * pow(sunAmt, 190.0) * 1.8;

  // Volumetric orbital sun shafts
  vec2 sunRel = vec2(dir.x - sunDir.x, dir.y - sunDir.y);
  float rayAng = atan(sunRel.y, sunRel.x);
  float rayField = pow(max(0.0, sin(rayAng * 9.0 + uTime * 0.08) * 0.5 + 0.5), 2.8)
                 + pow(max(0.0, sin(rayAng * 17.0 - uTime * 0.05 + 1.7) * 0.5 + 0.5), 4.2) * 0.65;
  float shaftMask = pow(sunAmt, 4.0) * smoothstep(-0.35, 0.22, dir.y + 0.16) * rayField;
  col += goldenGlow * shaftMask * 0.28;

  // Dramatic dark indigo-slate storm cloud sea beneath Epoch-Invincible airship
  if (dir.y < 0.005) {
    float dy = min(dir.y, -0.018);
    float tHigh = (-10.5 - uCamPos.y) / dy;
    float tLow = (-19.0 - uCamPos.y) / dy;
    vec2 wind = vec2(uTime * 0.024, uTime * 0.013);
    vec2 cloudPHigh = (uCamPos.xz + dir.xz * tHigh) * 0.028 + uShipPos * 0.008 + wind;
    vec2 cloudPLow = (uCamPos.xz + dir.xz * tLow) * 0.018 + uShipPos * 0.004 + wind * 0.55;

    float c1 = fbm(cloudPHigh);
    float c2 = fbm(cloudPHigh * 2.2 - vec2(uTime * 0.032, 0.0));
    float cBillow = smoothstep(0.26, 0.82, c1 * 0.70 + c2 * 0.30);
    float cSunSide = fbm(cloudPHigh + sunDir.xz * 0.14);
    float crest = clamp((c1 - cSunSide) * 2.6 + 0.45, 0.0, 1.0);

    float lowDeck = smoothstep(0.18, 0.78, fbm(cloudPLow));
    vec3 abyssCol = mix(vec3(0.008, 0.016, 0.042), vec3(0.022, 0.048, 0.098), lowDeck);
    vec3 cloudShadow = mix(vec3(0.020, 0.036, 0.072), vec3(0.065, 0.062, 0.095), sq(sunAmt) * 0.65);
    vec3 cloudLit = mix(vec3(0.16, 0.24, 0.36), coreAccent * 0.88, pow(max(sunAmt, 1e-6), 1.8) * 0.82);
    vec3 cloudCol = mix(cloudShadow, cloudLit, clamp(cBillow * 0.55 + crest * 0.52, 0.0, 1.0));
    cloudCol += goldenGlow * shaftMask * 0.30 * cBillow;
    float lightning = pow(max(sin(uTime * 1.37) * sin(uTime * 5.91 + 1.4), 0.0), 26.0);
    cloudCol += mix(coreAccent, vec3(0.28, 0.72, 1.0), 0.5) * lightning * cBillow * 0.65;

    vec3 seaCol = mix(abyssCol, cloudCol, smoothstep(0.18, 0.84, cBillow));
    float distFade = exp(-max(tHigh, 0.0) * 0.0032);
    vec3 hazeCol = mix(horizon, amberMist * 0.90, pow(sunAmt, 3.0) * 0.62);
    col = mix(hazeCol, seaCol, clamp(distFade, 0.0, 1.0));
  } else {
    vec2 skyP = dir.xz / (dir.y + 0.24) * 1.15 + vec2(uTime * 0.015, uTime * 0.004);
    float wisp = smoothstep(0.48, 0.86, fbm(skyP));
    vec3 wispCol = mix(vec3(0.18, 0.28, 0.44), coreAccent * 0.72, pow(max(sunAmt, 1e-6), 2.2) * 0.72);
    col = mix(col, wispCol, wisp * 0.36 * smoothstep(0.0, 0.22, dir.y));
  }

  float hBand = exp(-sq(dir.y * 5.8));
  col = mix(col, mix(horizon, goldenGlow * 0.72, pow(sunAmt, 3.0) * 0.45), hBand * 0.34);

  fragColor = vec4(max(col, vec3(0.0)), 1.0);
}
`;

// Cinematic JRPG Battle Entry Iris & Warp-Flash Transition Overlay
export const TRANSITION_VERT = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const TRANSITION_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform float uProgress;
uniform float uAspect;
uniform float uTime;
uniform vec3 uColorA;
uniform vec3 uColorB;
out vec4 fragColor;

float sq(float x) {
  return x * x;
}

void main() {
  float p = clamp(uProgress, 0.0, 1.0);
  if (p <= 0.001 || p >= 0.999) discard;

  vec2 d = (vUv - 0.5) * vec2(uAspect, 1.0);
  float r = length(d);
  float ang = atan(d.y, d.x);

  // Classic swirling JRPG battle shatter + luminous chrono iris aperture
  float swirl = sin(ang * 12.0 + r * 14.0 - p * 18.0 + uTime * 3.0) * 0.5 + 0.5;
  float rays = pow(max(0.0, sin(ang * 20.0 - p * 12.0) * 0.5 + 0.5), 3.0);

  // Phase 1 (0..0.45): iris snaps closed into warp flash; Phase 2 (0.45..1.0): bursts open cleanly
  float closeT = smoothstep(0.0, 0.42, p);
  float openT = smoothstep(0.42, 1.0, p);
  float irisR = mix(1.35, 0.04, closeT) + openT * 1.48;
  float ringEdge = exp(-sq((r - irisR) * 18.0));
  float outerDark = smoothstep(irisR - 0.05, irisR + 0.14, r) * (1.0 - openT);

  // Peak warp flash right around handoff (p = 0.42)
  float flashPeak = exp(-sq((p - 0.42) * 5.8));
  vec3 tint = mix(uColorA, uColorB, swirl);
  vec3 col = mix(vec3(0.02, 0.04, 0.10), tint * (1.2 + rays * 0.9), clamp(ringEdge + rays * 0.45 * (1.0 - openT), 0.0, 1.0));
  col = mix(col, vec3(1.0, 0.96, 0.88), flashPeak * 0.85);

  float alpha = clamp(outerDark * 0.92 + ringEdge * 0.85 + flashPeak * 0.88 + rays * 0.22 * sin(p * 3.14159265), 0.0, 1.0);
  fragColor = vec4(col, alpha);
}
`;

// Zero-CPU GPU-Instanced Weather Particles: rain (1), volcanic embers (2), Zanarkand pyreflies (3)
export const WEATHER_VERT = `#version 300 es
precision highp float;
precision highp int;
uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform float uTime;
uniform int uMode;

out vec2 vLocal;
out float vSeed;
out float vAlpha;

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

void main() {
  int cid = gl_VertexID;
  vec2 corner = vec2(
    (cid == 1 || cid == 2 || cid == 4) ? 1.0 : -1.0,
    (cid == 2 || cid == 4 || cid == 5) ? 1.0 : -1.0
  );
  float fi = float(gl_InstanceID);
  float s0 = hash11(fi * 1.13 + 0.7);
  float s1 = hash11(fi * 2.37 + 1.9);
  float s2 = hash11(fi * 3.71 + 4.3);
  float s3 = hash11(fi * 5.09 + 7.1);

  vec3 anchor = uCamPos + vec3(0.0, 0.0, -6.0);
  float spanX = 38.0;
  float spanY = 15.0;
  float spanZ = 34.0;

  vec3 pos = anchor;
  vec2 size = vec2(0.04, 0.04);
  vec3 axisX = uCamRight;
  vec3 axisY = uCamUp;
  float alpha = 1.0;

  if (uMode == 1) {
    // Crisp slanted rain streaks looping seamlessly around camera
    float speed = 13.0 + s3 * 6.0;
    float y = mod((s1 * spanY) - uTime * speed, spanY) - spanY * 0.35;
    float x = (s0 - 0.5) * spanX + y * 0.14;
    float z = (s2 - 0.5) * spanZ;
    pos = anchor + vec3(x, y + 3.0, z);
    axisX = normalize(uCamRight + vec3(0.0, 0.14, 0.0));
    axisY = normalize(vec3(0.14, 1.0, 0.0));
    size = vec2(0.016, 0.44 + s3 * 0.24);
    alpha = 0.28 + s3 * 0.32;
  } else if (uMode == 2) {
    // Rising turbulent volcanic / Mako embers
    float speed = 1.4 + s3 * 2.2;
    float y = mod((s1 * spanY) + uTime * speed, spanY) - 2.0;
    float swirlX = sin(uTime * (1.2 + s3) + s0 * 18.0) * 1.4;
    float swirlZ = cos(uTime * (0.9 + s2) + s1 * 15.0) * 1.4;
    pos = anchor + vec3((s0 - 0.5) * spanX + swirlX, y, (s2 - 0.5) * spanZ + swirlZ);
    size = vec2(0.055 + s3 * 0.06, 0.055 + s3 * 0.06);
    alpha = (0.45 + 0.55 * sin(uTime * 5.0 + s0 * 24.0)) * smoothstep(0.0, 1.8, y + 2.0) * smoothstep(spanY, spanY - 3.0, y + 2.0);
  } else if (uMode == 4) {
    // Sunlit drifting petals & golden pollen motes across Zeal Plaza
    float speed = 0.9 + s3 * 0.9;
    float y = mod((s1 * spanY) - uTime * speed, spanY) - 1.5;
    float x = mod((s0 * spanX) + uTime * (1.1 + s2 * 1.0) + sin(uTime * 1.3 + s1 * 18.0) * 1.6, spanX) - spanX * 0.5;
    float z = (s2 - 0.5) * spanZ + cos(uTime * 0.9 + s0 * 16.0) * 1.2;
    pos = anchor + vec3(x, y, z);
    float tilt = uTime * (1.4 + s3 * 1.6) + s0 * 6.28;
    float ct = cos(tilt), st = sin(tilt);
    axisX = uCamRight * ct + uCamUp * st;
    axisY = -uCamRight * st + uCamUp * ct;
    size = vec2(0.095 + s3 * 0.055, 0.055 + s3 * 0.035);
    alpha = (0.55 + 0.35 * sin(uTime * 2.5 + s0 * 20.0)) * smoothstep(-1.5, 0.6, y) * smoothstep(spanY - 1.5, spanY - 4.0, y);
  } else if (uMode == 5) {
    // Sweeping high-altitude sky-wind streaks rushing past Epoch Deck & Sky-Sea
    float speed = 9.5 + s3 * 6.5;
    float z = mod((s2 * spanZ) + uTime * speed, spanZ) - spanZ * 0.5;
    float x = (s0 - 0.5) * spanX + sin(uTime * 0.7 + s1 * 12.0) * 0.8;
    float y = (s1 - 0.3) * 11.0;
    pos = anchor + vec3(x, y, z);
    axisX = vec3(1.0, 0.0, 0.0);
    axisY = vec3(0.0, 0.0, 1.0);
    size = vec2(0.035 + s3 * 0.03, 1.15 + s3 * 1.35);
    alpha = (0.14 + s3 * 0.16) * smoothstep(spanZ * 0.5, spanZ * 0.25, abs(z));
  } else {
    // Serene drifting golden-cyan pyreflies
    float speed = 0.45 + s3 * 0.65;
    float y = mod((s1 * 10.5) + uTime * speed, 10.5) - 0.5;
    float swirlX = sin(uTime * 0.65 + s0 * 21.0) * 1.8;
    float swirlZ = cos(uTime * 0.55 + s2 * 19.0) * 1.8;
    pos = anchor + vec3((s0 - 0.5) * spanX + swirlX, y, (s2 - 0.5) * spanZ + swirlZ);
    float sz = 0.08 + s3 * 0.09;
    size = vec2(sz, sz);
    alpha = (0.40 + 0.46 * sin(uTime * 2.1 + s0 * 31.0)) * smoothstep(-0.5, 1.5, y) * smoothstep(10.0, 7.0, y);
  }

  float camDist = length(pos - uCamPos);
  alpha *= smoothstep(1.2, 3.6, camDist);

  vec3 wp = pos + axisX * (corner.x * size.x) + axisY * (corner.y * size.y);
  vLocal = corner;
  vSeed = s3;
  vAlpha = alpha;
  gl_Position = uViewProj * vec4(wp, 1.0);
}
`;

export const WEATHER_FRAG = `#version 300 es
precision highp float;
precision highp int;
in vec2 vLocal;
in float vSeed;
in float vAlpha;
uniform int uMode;
out vec4 fragColor;

void main() {
  if (uMode == 1) {
    float xFade = 1.0 - abs(vLocal.x);
    float yFade = smoothstep(1.0, 0.25, abs(vLocal.y));
    vec3 col = vec3(0.68, 0.84, 1.0);
    fragColor = vec4(col * xFade * yFade * vAlpha, 1.0);
    return;
  }
  if (uMode == 5) {
    float xFade = 1.0 - abs(vLocal.x);
    float yFade = smoothstep(1.0, 0.15, abs(vLocal.y));
    vec3 col = vec3(0.92, 0.96, 1.0);
    fragColor = vec4(col * xFade * yFade * vAlpha, 1.0);
    return;
  }
  float r2 = dot(vLocal, vLocal);
  if (r2 >= 1.0) discard;
  float glow = exp(-r2 * 4.5);
  float core = exp(-r2 * 22.0);
  if (uMode == 2) {
    vec3 emberCol = mix(vec3(1.0, 0.28, 0.04), vec3(1.0, 0.86, 0.28), vSeed);
    fragColor = vec4((emberCol * glow + vec3(1.0, 0.94, 0.72) * core * 1.4) * vAlpha, 1.0);
  } else if (uMode == 4) {
    vec3 petalCol = mix(vec3(1.0, 0.76, 0.82), vec3(1.0, 0.90, 0.48), vSeed);
    fragColor = vec4((petalCol * smoothstep(1.0, 0.2, r2) + vec3(1.0, 0.98, 0.90) * core * 0.45) * vAlpha, 1.0);
  } else {
    vec3 pyreCol = mix(vec3(0.24, 0.88, 1.0), vec3(1.0, 0.84, 0.34), vSeed);
    fragColor = vec4((pyreCol * glow * 0.9 + vec3(1.0, 0.97, 0.88) * core * 1.2) * vAlpha, 1.0);
  }
}
`;

// ---------------------------------------------------------------------------
// True 3D World Map Continent Heightfield & Animated Ocean Shaders
// ---------------------------------------------------------------------------

export const WORLD_TERRAIN_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec2 aUv;
uniform mat4 uViewProj;
out vec3 vPosW;
out vec3 vNormW;
out vec2 vUv;
void main() {
  vPosW = aPos;
  vNormW = normalize(aNorm);
  vUv = aUv;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

export const WORLD_TERRAIN_FRAG = `#version 300 es
precision highp float;
in vec3 vPosW;
in vec3 vNormW;
in vec2 vUv;
uniform vec3 uCamPos;
uniform float uTime;
uniform vec3 uCoreCol;
uniform vec3 uFogColor;
uniform vec3 uKeyCol;
out vec4 fragColor;

float sq(float x) {
  return x * x;
}

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.56);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * vnoise(p); p *= 2.05; a *= 0.5; }
  return v;
}

void main() {
  float h = vPosW.y;
  if (h < -2.6) discard;
  vec2 xz = vPosW.xz;
  vec3 N = normalize(vNormW);
  vec3 V = normalize(uCamPos - vPosW);
  float slope = 1.0 - clamp(N.y, 0.0, 1.0);
  float n1 = fbm(xz * 0.08);
  float n2 = fbm(xz * 0.34);

  vec3 coreTint = dot(uCoreCol, uCoreCol) > 0.01 ? uCoreCol : vec3(1.0, 0.58, 0.14);
  vec3 keyTint = dot(uKeyCol, uKeyCol) > 0.01 ? uKeyCol : vec3(1.85, 1.42, 0.92);
  vec3 fogTint = dot(uFogColor, uFogColor) > 0.001 ? uFogColor : vec3(0.025, 0.042, 0.085);

  float nwAsh = smoothstep(-5.0, -34.0, xz.x) * smoothstep(-5.0, -34.0, xz.y);
  float neFarp = smoothstep(8.0, 34.0, xz.x) * smoothstep(-5.0, -34.0, xz.y);
  float seMist = smoothstep(6.0, 32.0, xz.x) * smoothstep(-4.0, 26.0, xz.y);

  // Dark volcanic obsidian / midnight-emerald / basalt Helios-IX world palette
  vec3 beach = vec3(0.16, 0.14, 0.13);
  vec3 zealLand = mix(vec3(0.032, 0.068, 0.058), vec3(0.075, 0.125, 0.095), n1 * 0.72 + n2 * 0.28);
  vec3 mistLand = mix(vec3(0.028, 0.058, 0.078), vec3(0.062, 0.105, 0.135), n1);
  vec3 ashLand = mix(vec3(0.040, 0.042, 0.052), vec3(0.088, 0.072, 0.070), n2);
  vec3 farpLand = mix(vec3(0.038, 0.026, 0.076), vec3(0.098, 0.058, 0.155), n1);

  vec3 land = mix(zealLand, mistLand, seMist * 0.85);
  land = mix(land, ashLand, nwAsh * 0.9);
  land = mix(land, farpLand, neFarp * 0.9);

  // Glowing golden Zeal trade leyline ring + pinpoint orbital city-light corridors
  float roadD = abs(length(xz - vec2(-46.0, 38.0)) - 17.5);
  float roadMask = smoothstep(2.0, 0.6, roadD) * smoothstep(0.35, 0.8, h) * smoothstep(4.2, 2.2, h);
  vec3 em = coreTint * roadMask * (0.55 + 0.25 * sin(uTime * 1.4 + xz.x * 0.3));

  vec2 cGrid = xz * 1.4;
  vec2 cCell = floor(cGrid);
  vec2 cF = fract(cGrid) - 0.5;
  float cRnd = hash21(cCell);
  float cDot = smoothstep(0.24, 0.0, length(cF)) * step(0.86, cRnd);
  float habMask = smoothstep(0.55, 1.35, h) * smoothstep(4.2, 2.2, h) * (1.0 - smoothstep(0.14, 0.30, slope));
  em += mix(vec3(1.0, 0.62, 0.18), coreTint, 0.4) * cDot * habMask * smoothstep(0.52, 0.78, n1) * 1.15;

  // Elevation strata: wet dark shore -> dark highlands -> obsidian cliffs -> cold blue-silver peaks
  vec3 col = mix(vec3(0.012, 0.048, 0.095), beach, smoothstep(-0.8, 0.12, h));
  col = mix(col, land, smoothstep(0.22, 0.65, h));
  vec3 cliffCol = mix(vec3(0.045, 0.050, 0.068), vec3(0.105, 0.110, 0.135), n2);
  col = mix(col, cliffCol, smoothstep(0.14, 0.36, slope) * smoothstep(0.2, 1.2, h));
  vec3 snowCol = vec3(0.36, 0.44, 0.56);
  col = mix(col, snowCol, smoothstep(6.8, 9.4, h) * (1.0 - slope * 0.65));

  // Luminous Mako cyan-emerald conduits & Farplane golden-violet veins
  if (nwAsh > 0.12) {
    float vein = exp(-sq(abs(sin(xz.x * 0.22 + xz.y * 0.16 + n1 * 4.0)) * 12.0));
    em += vec3(0.10, 0.95, 0.72) * vein * nwAsh * smoothstep(0.2, 1.6, h) * 0.85;
  }
  if (neFarp > 0.12) {
    float fVein = exp(-sq(abs(sin(xz.x * 0.18 - xz.y * 0.20 + n2 * 3.0)) * 12.0));
    em += mix(vec3(1.0, 0.72, 0.24), coreTint, 0.4) * fVein * neFarp * smoothstep(0.2, 1.6, h) * 0.82;
  }

  vec3 sunDir = normalize(vec3(0.46, 0.52, -0.72));
  float ndl = max(dot(N, sunDir), 0.0);
  float rim = pow(clamp(1.0 - max(dot(N, V), 0.0), 0.0, 1.0), 3.0);
  float cloudSh = 0.65 + 0.35 * smoothstep(0.28, 0.72, fbm(xz * 0.028 + vec2(uTime * 0.024, uTime * 0.014)));
  vec3 skyAmb = mix(vec3(0.035, 0.06, 0.13), vec3(0.11, 0.18, 0.30), N.y * 0.5 + 0.5);
  vec3 lit = col * (skyAmb * 0.72 + keyTint * ndl * cloudSh * 0.44) + coreTint * rim * 0.14 + em;

  float dist = length(uCamPos - vPosW);
  float fog = 1.0 - exp(-pow(max(dist * 0.0042, 1e-6), 1.45));
  lit = mix(lit, fogTint * 1.10, clamp(fog, 0.0, 0.80));

  fragColor = vec4(max(lit, vec3(0.0)), 1.0);
}
`;

export const WORLD_OCEAN_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
uniform mat4 uViewProj;
out vec3 vPosW;
void main() {
  vPosW = aPos;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

export const WORLD_OCEAN_FRAG = `#version 300 es
precision highp float;
in vec3 vPosW;
uniform vec3 uCamPos;
uniform float uTime;
uniform sampler2D uRippleTex;    // optional 48x48 interactive wave field
uniform float uRippleStrength;   // 0.0 when unbound -> zero perturbation
uniform vec3 uCoreCol;
uniform vec3 uFogColor;
uniform vec3 uKeyCol;
out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.56);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float voronoiRidge(vec2 uv, float time) {
  vec2 gv = fract(uv) - 0.5;
  vec2 id = floor(uv);
  float d1 = 8.0;
  float d2 = 8.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 offs = vec2(float(x), float(y));
      float h = hash21(id + offs);
      vec2 pt = offs + 0.34 * sin(time * (0.65 + 0.45 * h) + vec2(h * 6.2831853, h * 11.73));
      float d = length(pt - gv);
      if (d < d1) { d2 = d1; d1 = d; }
      else if (d < d2) { d2 = d; }
    }
  }
  float ridge = 1.0 - smoothstep(0.0, 0.30, d2 - d1);
  return ridge * ridge;
}

void main() {
  vec2 xz = vPosW.xz;
  float r = length(xz);
  float outerFade = smoothstep(148.0, 108.0, r);
  if (outerFade <= 0.004) discard;

  vec3 coreTint = dot(uCoreCol, uCoreCol) > 0.01 ? uCoreCol : vec3(1.0, 0.58, 0.14);
  vec3 keyTint = dot(uKeyCol, uKeyCol) > 0.01 ? uKeyCol : vec3(1.85, 1.38, 0.88);
  vec3 fogTint = dot(uFogColor, uFogColor) > 0.001 ? uFogColor : vec3(0.025, 0.042, 0.085);

  float w1 = vnoise(xz * 0.18 + vec2(uTime * 0.35, uTime * 0.18));
  float w2 = vnoise(xz * 0.42 - vec2(uTime * 0.28, -uTime * 0.32));
  float w3 = vnoise(xz * 1.15 + vec2(-uTime * 0.52, uTime * 0.44));
  vec2 waveSlope = vec2((w1 - w2) * 0.15 + (w3 - 0.5) * 0.08, (w2 - 0.5) * 0.15 + (w1 - 0.5) * 0.07);

  float dynCrest = 0.0;
  if (uRippleStrength > 0.001) {
    vec2 rUv = clamp(xz / 240.0 + 0.5, 0.01, 0.99);
    vec4 rip = texture(uRippleTex, rUv);
    vec2 rNorm = rip.rg * 2.0 - 1.0;
    waveSlope += rNorm * uRippleStrength * 0.48;
    dynCrest = clamp(rip.b + abs((rip.a - 0.5) * 2.0) * 0.35, 0.0, 1.0) * uRippleStrength;
  }

  vec3 N = normalize(vec3(waveSlope.x, 1.0, waveSlope.y));
  vec3 V = normalize(uCamPos - vPosW);
  float fres = pow(max(0.0, 1.0 - max(dot(N, V), 0.0)), 4.0);

  vec3 sunDir = normalize(vec3(0.46, 0.52, -0.72));
  vec3 H = normalize(sunDir + V);
  float ndh = max(dot(N, H), 0.0);
  float specTight = pow(ndh, 210.0) * 1.05;
  float specMid = pow(ndh, 38.0) * 0.18;
  float glintMask = 0.65 + 0.65 * smoothstep(0.58, 0.88, w3);
  float spec = specTight * glintMask + specMid;

  float c1 = voronoiRidge(xz * 0.14 + vec2(uTime * 0.06, -uTime * 0.04), uTime * 0.85);
  float c2 = voronoiRidge(xz * 0.24 - vec2(uTime * 0.05, -uTime * 0.07) + vec2(2.3, -4.1), uTime * 1.1);
  float sWave = 0.5 + 0.5 * sin(xz.x * 0.38 + sin(xz.y * 0.31 + uTime * 0.9) * 1.2 - uTime * 0.8);
  float caustic = clamp((c1 * 0.55 + c2 * 0.45) * (0.65 + 0.55 * sWave * sWave), 0.0, 1.3);

  vec3 deepSea = vec3(0.005, 0.015, 0.042);
  vec3 midSea = vec3(0.012, 0.046, 0.098);
  vec3 skyRefl = mix(vec3(0.045, 0.10, 0.21), coreTint * 0.28, 0.18);
  vec3 col = mix(deepSea, midSea, w1 * 0.55 + w2 * 0.35);
  col += mix(vec3(0.07, 0.34, 0.58), coreTint * 0.34, 0.22) * caustic * 0.48;
  col = mix(col, skyRefl, fres * 0.55);
  col += mix(vec3(0.45, 0.82, 1.0), coreTint, 0.28) * dynCrest * 0.62;
  col += min(keyTint * 0.42 * spec, vec3(1.15));

  float dist = length(uCamPos - vPosW);
  float fog = 1.0 - exp(-pow(max(dist * 0.0040, 1e-6), 1.45));
  col = mix(col, fogTint * 1.05, clamp(fog, 0.0, 0.82));
  fragColor = vec4(col, 0.94 * outerFade);
}
`;

// ---------------------------------------------------------------------------
// HELIOS-IX Orbital Planetary Sky Dome, Multi-Material PBR & Volumetric Mist
// ---------------------------------------------------------------------------

export const HELIOS_SKY_VERT = `#version 300 es
precision highp float;
out vec2 vUv;
out vec3 vDir;
uniform mat4 uInvViewProj;
void main() {
  vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  vUv = pos * 0.5 + 0.5;
  vec4 pFar = uInvViewProj * vec4(pos, 1.0, 1.0);
  vec4 pNear = uInvViewProj * vec4(pos, -1.0, 1.0);
  vDir = pFar.xyz / max(pFar.w, 1e-5) - pNear.xyz / max(pNear.w, 1e-5);
  gl_Position = vec4(pos, 0.9999, 1.0);
}
`;

export const HELIOS_SKY_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
in vec3 vDir;
out vec4 fragColor;

uniform float uTime;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uLightDir;
uniform vec3 uKeyCol;
uniform vec3 uCoreCol;
uniform float uStormAmt;
uniform float uMoodId;

float h12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 h22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(h12(i), h12(i + vec2(1.0, 0.0)), f.x),
    mix(h12(i + vec2(0.0, 1.0)), h12(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p *= 2.07;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 dir = normalize(vDir);
  float elev = clamp(dir.y, -1.0, 1.0);
  vec3 lDir = normalize(uLightDir);

  vec3 col = elev >= 0.0
    ? mix(uSkyHorizon, uSkyZenith, pow(max(elev, 0.0), 0.52))
    : mix(uSkyHorizon * 0.16, uSkyZenith * 0.08, pow(max(-elev, 0.0), 0.32));

  // Crisp twinkling orbital starfield
  vec2 starUv = vec2(atan(dir.x, -dir.z) * 42.0, asin(clamp(dir.y, -1.0, 1.0)) * 42.0);
  vec2 sc = floor(starUv);
  vec2 sf = fract(starUv) - 0.5;
  float sr = h12(sc);
  if (sr > 0.985) {
    float sd = length(sf - (h22(sc + 7.3) - 0.5) * 0.5);
    float twinkle = 0.72 + 0.28 * sin(uTime * 2.1 + sr * 120.0);
    float starFade = smoothstep(-0.08, 0.35, elev);
    col += mix(vec3(0.75, 0.86, 1.0), vec3(1.0, 0.88, 0.70), fract(sr * 37.0))
      * smoothstep(0.08, 0.0, sd) * twinkle * starFade * 1.45;
  }

  // Monumental curved Aether planet limb framed squarely through the rear 12-sided aperture (-Z)
  vec3 earthCenter = normalize(vec3(0.08, -0.50, -0.86));
  float cosE = dot(dir, earthCenter);
  float earthAng = 0.80;
  float atmo = exp(-abs(cosE - earthAng) * 32.0) * smoothstep(-0.02, 0.16, elev);
  float terminator = smoothstep(-0.26, 0.52, dot(dir, lDir) + 0.36);
  vec3 atmoCol = mix(vec3(0.14, 0.50, 1.25), uKeyCol * 0.42, uMoodId > 1.5 && uMoodId < 2.5 ? 0.55 : 0.18);
  col += atmoCol * atmo * (0.78 + 1.35 * terminator);

  if (cosE > earthAng) {
    float limb = smoothstep(earthAng, earthAng + 0.036, cosE);
    vec2 eUv = vec2(atan(dir.x - 0.08, -dir.z + 0.01) * 4.4 + uTime * 0.008, (dir.y + 0.50) * 6.0);
    float warp = fbm(eUv * 1.4);
    float clouds = fbm(eUv * 2.5 + vec2(warp * 1.6, uTime * 0.004));
    float fineCloud = vnoise(eUv * 11.0 + warp * 2.0) * 0.35 + vnoise(eUv * 24.0) * 0.18;
    float cloudSharp = smoothstep(0.36, 0.78, clouds * 0.78 + fineCloud * 0.38);

    float glint = pow(max(dot(dir, lDir) + 0.35, 0.0), 8.0) * (1.0 - cloudSharp * 0.85);
    vec3 oceanCol = mix(vec3(0.004, 0.014, 0.045), vec3(0.022, 0.12, 0.30), terminator) + vec3(0.05, 0.14, 0.26) * glint;
    vec3 cloudCol = mix(vec3(0.022, 0.036, 0.072), uKeyCol * 0.28 + vec3(0.42, 0.56, 0.74), terminator);
    vec3 planet = mix(oceanCol, cloudCol, cloudSharp * 0.86);

    float nightMask = (1.0 - smoothstep(-0.18, 0.26, terminator)) * (1.0 - cloudSharp * 0.82);
    float corridor = smoothstep(0.48, 0.76, fbm(eUv * 2.6 + vec2(3.1, -1.7)));
    vec2 cityGrid = eUv * 42.0;
    vec2 cCell = floor(cityGrid);
    vec2 cF = fract(cityGrid) - 0.5;
    float cRnd = h12(cCell);
    float cDot = smoothstep(0.24, 0.0, length(cF - (h22(cCell + 9.4) - 0.5) * 0.55));
    float cPin = step(0.58, cRnd) * cDot * (0.45 + 0.55 * fract(cRnd * 17.3));
    float cHub = pow(max(vnoise(eUv * 18.0 + 4.2), 0.0), 12.0) * 1.4;
    planet += mix(vec3(1.0, 0.58, 0.16), vec3(1.35, 0.92, 0.45), fract(cRnd * 5.7))
      * (cPin * 1.15 + cHub) * corridor * nightMask;

    float rim = pow(clamp(1.0 - (cosE - earthAng) * 7.8, 0.0, 1.0), 2.8);
    planet += mix(atmoCol, vec3(0.20, 0.68, 1.6), 0.45) * rim * (1.15 + 1.15 * terminator);
    col = mix(col, planet, limb);
  }

  if (uStormAmt > 0.01) {
    vec2 wUv = vec2(atan(dir.x, -dir.z) * 2.2 + uTime * 0.012, elev * 4.2);
    float storm = fbm(wUv * 1.8) * smoothstep(0.50, -0.18, elev);
    float lightning = pow(max(sin(uTime * 1.37) * sin(uTime * 5.91 + 1.4), 0.0), 22.0);
    vec3 sTint = mix(vec3(0.20, 0.16, 0.13), vec3(0.10, 0.42, 0.72), step(0.5, uMoodId) * step(uMoodId, 1.5));
    col += sTint * storm * uStormAmt * (0.18 + lightning * 1.35);
  }

  float sunDot = max(dot(dir, lDir), 0.0);
  col += uKeyCol * (pow(sunDot, 220.0) * 2.2 + pow(sunDot, 16.0) * 0.24 + pow(sunDot, 4.0) * 0.06);

  fragColor = vec4(max(col, vec3(0.0)), 1.0);
}
`;

export const HELIOS_PBR_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec2 aUv;

uniform mat4 uViewProj;
uniform mat4 uModel;
uniform mat3 uNormalMat;

out vec3 vPosW;
out vec3 vNormW;
out vec2 vUv;

void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vPosW = wp.xyz;
  vNormW = normalize(uNormalMat * aNorm);
  vUv = aUv;
  gl_Position = uViewProj * wp;
}
`;

export const HELIOS_PBR_FRAG = `#version 300 es
precision highp float;
in vec3 vPosW;
in vec3 vNormW;
in vec2 vUv;
out vec4 fragColor;

uniform float uTime;
uniform vec3 uCamPos;
uniform vec3 uLightDir;
uniform vec3 uKeyCol;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uFogCol;
uniform float uFogDensity;
uniform vec3 uCorePos;
uniform vec3 uCoreCol;
uniform float uCoreSurge;
uniform int uMatId;      // 0=titanium, 1=dark steel, 2=gold foil, 3=beacon, 4=plasma core, 5=stator/strip lights
uniform vec3 uTint;

float h21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 41.23);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x),
    mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p *= 2.05;
    a *= 0.5;
  }
  return v;
}
float ggxD(float ndh, float r) {
  float a = r * r;
  float a2 = max(a * a, 1e-4);
  float d = ndh * ndh * (a2 - 1.0) + 1.0;
  return a2 / (3.14159265 * d * d + 1e-5);
}
vec3 fSchlickRough(float ct, vec3 F0, float r) {
  return F0 + (max(vec3(1.0 - r), F0) - F0) * pow(clamp(1.0 - ct, 0.0, 1.0), 5.0);
}
vec3 evalEnv(vec3 dir, float rough, vec3 zen, vec3 hor, vec3 keyC, vec3 lDir) {
  float e = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 base = mix(vec3(0.015, 0.020, 0.032), mix(hor, zen, clamp(dir.y, 0.0, 1.0)), smoothstep(0.25, 0.9, e));
  float sd = max(dot(dir, lDir), 0.0);
  base += keyC * pow(sd, mix(64.0, 6.0, rough)) * mix(0.65, 0.14, rough);
  return base;
}

void main() {
  vec3 N = normalize(vNormW);
  vec3 V = normalize(uCamPos - vPosW);
  vec3 lDir = normalize(uLightDir);
  float NdotVraw = max(dot(N, V), 0.0);

  vec3 albedo = vec3(0.18);
  float metal = 0.80;
  float rough = 0.34;
  float clearcoat = 0.18;
  vec3 emit = vec3(0.0);
  float ao = 1.0;

  // Crisp procedural panel seam lines & brushed aerospace grain
  vec2 cell = abs(fract(vUv * 2.0) - 0.5);
  float seam = smoothstep(0.455, 0.495, max(cell.x, cell.y));
  float brush = vnoise(vec2(vUv.x * 26.0, vUv.y * 3.5));

  if (uMatId == 0) {
    // Brushed aerospace titanium
    albedo = mix(vec3(0.22, 0.25, 0.30), vec3(0.36, 0.40, 0.46), brush) * uTint;
    metal = 0.84;
    rough = clamp(0.24 + (1.0 - brush) * 0.22 + seam * 0.18, 0.18, 0.72);
    clearcoat = 0.28;
    ao = 1.0 - seam * 0.38;
  } else if (uMatId == 1) {
    // Dark structural gunmetal steel / obsidian cathedral ribs
    albedo = mix(vec3(0.032, 0.038, 0.052), vec3(0.068, 0.078, 0.098), brush) * uTint;
    metal = 0.76;
    rough = clamp(0.32 + (1.0 - brush) * 0.24 + seam * 0.16, 0.24, 0.78);
    clearcoat = 0.16;
    ao = 1.0 - seam * 0.42;
  } else if (uMatId == 2) {
    // Crinkled gold Kapton foil / burnished brass trim
    float crinkle = fbm(vUv * 12.0);
    albedo = mix(vec3(0.68, 0.44, 0.12), vec3(0.96, 0.72, 0.24), crinkle) * uTint;
    metal = 0.94;
    rough = clamp(0.18 + crinkle * 0.20, 0.16, 0.44);
    clearcoat = 0.38;
    ao = 0.78 + 0.22 * crinkle;
  } else if (uMatId == 3) {
    // Obsidian orbital megastructure beacon
    albedo = vec3(0.03, 0.04, 0.06) * uTint;
    metal = 0.65;
    rough = 0.36;
    emit = uCoreCol * (1.25 + 0.65 * sin(uTime * 2.2 + vPosW.y * 0.28));
  } else if (uMatId == 4) {
    // Swirling blackbody plasma Chrono-Core star!
    vec2 spUv = vec2(atan(N.z, N.x) * 2.8 + uTime * 0.18, N.y * 4.2 - uTime * 0.10);
    float warp = fbm(spUv * 1.4 + vec2(uTime * 0.06, -uTime * 0.05));
    float cells = fbm(spUv * 2.1 + vec2(warp * 1.45, -warp * 0.9));
    float heat = smoothstep(0.14, 0.86, cells);
    float coreHot = smoothstep(0.42, 0.94, cells);
    float isCyan = step(uCoreCol.r + 0.15, uCoreCol.b);
    vec3 tCol = mix(vec3(0.95, 0.14, 0.02), vec3(0.04, 0.28, 0.92), isCyan);
    vec3 mCol = mix(vec3(3.15, 0.96, 0.10), vec3(0.28, 1.82, 3.25), isCyan);
    vec3 cCol = mix(vec3(5.6, 3.8, 1.75), vec3(2.2, 4.4, 5.4), isCyan);
    vec3 plasma = mix(tCol, mCol, heat);
    plasma = mix(plasma, cCol, coreHot) * (0.76 + 0.62 * NdotVraw + 0.85 * uCoreSurge);
    float limbRim = pow(clamp(1.0 - NdotVraw, 0.0, 1.0), 3.0);
    vec3 rimHue = mix(vec3(0.24, 1.48, 2.45), vec3(1.0, 0.85, 0.45), isCyan);
    emit = plasma + rimHue * limbRim * (1.25 + 1.05 * uCoreSurge);
    albedo = vec3(0.02);
    metal = 0.08;
    rough = 0.24;
  } else {
    // Recessed stator emitter coils & overhead linear floodlight strips
    albedo = vec3(0.04);
    metal = 0.12;
    rough = 0.22;
    float pulse = 0.84 + 0.16 * sin(uTime * 3.4 + length(vPosW.xz) * 1.4 + vPosW.y * 0.5);
    emit = min(uCoreCol * (1.65 + 1.05 * uCoreSurge) * pulse, vec3(3.8));
  }

  // Toksvig-style normal variance AA kills thin-strut sparkle aliasing
  vec3 dNdx = dFdx(N);
  vec3 dNdy = dFdy(N);
  float nrmVar = clamp(dot(dNdx, dNdx) + dot(dNdy, dNdy), 0.0, 0.35);
  rough = sqrt(clamp(rough * rough + nrmVar * 0.65, 0.04, 1.0));
  float NdotV = max(dot(N, V), 1e-4);

  vec3 F0 = mix(vec3(0.04), albedo, metal);
  vec3 Lo = vec3(0.0);

  // Directional key light
  {
    float ndl = max(dot(N, lDir), 0.0);
    vec3 H = normalize(lDir + V);
    float D = ggxD(max(dot(N, H), 0.0), rough);
    vec3 F = fSchlickRough(max(dot(H, V), 0.0), F0, rough);
    vec3 spec = min(D * F * (0.25 / max(NdotV * 0.85 + 0.15, 0.1)), vec3(6.0));
    Lo += ((1.0 - F) * (1.0 - metal) * albedo / 3.14159 + spec) * uKeyCol * ndl;
  }
  // Dynamic Chrono-Core point light
  {
    vec3 toC = uCorePos - vPosW;
    float d = length(toC);
    vec3 L = toC / max(d, 1e-4);
    float att = 1.0 / (1.0 + d * d * 0.045);
    float ndl = max(dot(N, L), 0.0);
    vec3 H = normalize(L + V);
    float D = ggxD(max(dot(N, H), 0.0), rough);
    vec3 F = fSchlickRough(max(dot(H, V), 0.0), F0, rough);
    vec3 spec = min(D * F * 0.28, vec3(6.0));
    Lo += ((1.0 - F) * (1.0 - metal) * albedo + spec) * uCoreCol * (2.6 + 2.2 * uCoreSurge) * att * ndl;
  }

  vec3 R = reflect(-V, N);
  vec3 Fenv = fSchlickRough(NdotV, F0, rough);
  vec3 kD = (1.0 - Fenv) * (1.0 - metal);
  vec3 irr = evalEnv(N, 0.90, uSkyZenith, uSkyHorizon, uKeyCol * 0.35, lDir);
  vec3 specEnv = evalEnv(R, rough, uSkyZenith, uSkyHorizon, uKeyCol * 0.65, lDir);
  float floorAO = smoothstep(0.0, 0.95, max(vPosW.y, 0.0)) * 0.48 + 0.52;
  vec3 ambient = (kD * albedo * irr * 0.52 + Fenv * specEnv * mix(0.76, 0.28, rough)) * ao * floorAO;
  if (clearcoat > 0.01) {
    float ccF = 0.04 + 0.96 * pow(clamp(1.0 - NdotV, 0.0, 1.0), 5.0);
    ambient += clearcoat * ccF * evalEnv(R, 0.12, uSkyZenith, uSkyHorizon, uKeyCol * 0.5, lDir) * 0.36;
  }

  float rim = pow(clamp(1.0 - NdotV, 0.0, 1.0), 3.6) * (0.16 + 0.26 * metal);
  vec3 rimCol = mix(uSkyHorizon * 2.2, uCoreCol, 0.42) * rim * ao;

  vec3 color = ambient + Lo + rimCol + emit;

  // Exponential distance fog + subtle core Mie in-scatter
  float dist = length(uCamPos - vPosW);
  float fog = 1.0 - exp(-max(dist * uFogDensity, 0.0));
  vec3 toCore = normalize(uCorePos - uCamPos);
  float mie = pow(max(dot(normalize(vPosW - uCamPos), toCore), 0.0), 4.0);
  vec3 fogTarget = uFogCol + uCoreCol * mie * (0.10 + 0.12 * uCoreSurge);
  color = mix(color, fogTarget, clamp(fog, 0.0, 0.88));

  fragColor = vec4(max(color, vec3(0.0)), 1.0);
}
`;

export const HELIOS_MIST_VERT = `#version 300 es
precision highp float;
uniform mat4 uViewProj;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uCorePos;
uniform float uTime;

out vec2 vUv;
out float vAlpha;

float h11(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453); }

void main() {
  int id = gl_InstanceID;
  int cornerIdx = gl_VertexID;
  vec2 c = vec2((cornerIdx == 1 || cornerIdx == 2 || cornerIdx == 5) ? 1.0 : -1.0,
                (cornerIdx == 2 || cornerIdx == 4 || cornerIdx == 5) ? 1.0 : -1.0);
  float s0 = h11(float(id) * 1.13 + 0.7);
  float s1 = h11(float(id) * 2.71 + 4.3);
  float s2 = h11(float(id) * 5.09 + 9.1);
  float ang = s0 * 6.2831853 + uTime * (0.08 + s2 * 0.10);
  float rad = 1.05 + s1 * 4.8;
  float life = fract(uTime * (0.09 + s2 * 0.06) + s0);
  float y = 0.25 + life * 2.95;
  vec3 center = vec3(uCorePos.x + cos(ang) * rad, y, uCorePos.z + sin(ang) * rad);
  float sz = 1.9 + s1 * 2.2 + life * 1.1;
  vec3 wp = center + uCamRight * (c.x * sz) + uCamUp * (c.y * sz * 0.56);
  vUv = c * 0.5 + 0.5;
  vAlpha = sin(life * 3.14159265) * (0.075 + 0.055 * (1.0 - s1));
  gl_Position = uViewProj * vec4(wp, 1.0);
}
`;

export const HELIOS_MIST_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
in float vAlpha;
uniform float uTime;
uniform vec3 uCoreCol;
uniform vec3 uSkyHorizon;
out vec4 fragColor;

float h21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 41.23);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x),
    mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
void main() {
  vec2 d = vUv - 0.5;
  float r2 = dot(d, d) * 4.0;
  if (r2 >= 1.0) discard;
  float soft = (1.0 - r2) * (1.0 - r2);
  float wisp = vnoise(vUv * 4.5 + vec2(uTime * 0.08, -uTime * 0.05)) * 0.65 +
               vnoise(vUv * 9.0 - vec2(uTime * 0.12, uTime * 0.06)) * 0.35;
  float a = soft * wisp * vAlpha;
  vec3 col = mix(uSkyHorizon * 3.2, uCoreCol * 0.82, 0.32);
  fragColor = vec4(col * a, a);
}
`;


