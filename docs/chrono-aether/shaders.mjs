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
    float horizonBand = exp(-pow((vUv.y - 0.24) * 5.2, 2.0));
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
uniform vec3 uLightPos[4];
uniform vec3 uLightCol[4];
uniform vec4 uShadows[16];     // (x, z, radius, alpha)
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
uniform vec3 uBrazierPos[6];   // 6 terrace braziers (warm 2700K golden pools)
uniform vec3 uBrazierCol[6];   // flickering 2700K linear RGB intensities

out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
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
  vec2 mc = xz - vec2(0.0, -0.8);
  float r = length(mc);

  // Softly extended outer terrace disc + atmospheric horizon mist apron
  float outerDiscard = smoothstep(14.8, 13.6, r);
  if (outerDiscard <= 0.004) discard;

  float terraceMask = smoothstep(12.85, 12.22, r);
  float angRaw = atan(mc.y, mc.x);

  // Carved radial ashlar travertine / obsidian masonry blocks
  float ringIdx = floor(r * 0.62);
  float ringFrac = fract(r * 0.62);
  float segCount = max(10.0, floor(6.0 + ringIdx * 6.0));
  float segAngle = (angRaw + 3.14159265) / 6.2831853 * segCount + mod(ringIdx, 2.0) * 0.5;
  float segId = floor(segAngle);
  float segFrac = fract(segAngle);
  float radialMortar = smoothstep(0.018, 0.062, min(ringFrac, 1.0 - ringFrac));
  float arcWidth = 0.025 / max(0.35, r * 0.14);
  float arcMortar = smoothstep(arcWidth, arcWidth * 3.0, min(segFrac, 1.0 - segFrac));
  float mortar = min(radialMortar, arcMortar);
  float blockVar = 0.86 + 0.24 * hash21(vec2(ringIdx * 3.7, segId * 1.9));

  // Beveled dark-bronze / aged-brass outer terrace trim & recessed shadow channel
  float trimInnerGroove = exp(-pow((r - 11.78) * 18.0, 2.0));
  float trimBand = smoothstep(11.86, 11.96, r) * smoothstep(12.56, 12.42, r);
  float trimBevelLip = exp(-pow((r - 12.42) * 16.0, 2.0));
  float outerStepAO = smoothstep(11.70, 11.88, r) * smoothstep(12.10, 11.90, r);

  // Organic mineral veining + subtle stone surface pitting
  float warp = fbm(xz * 0.42);
  float veinField = fbm(xz * 0.72 + vec2(warp * 1.85, -warp * 1.25));
  float fineVein = smoothstep(0.47, 0.535, veinField) * 0.28 + smoothstep(0.68, 0.76, veinField) * 0.18;
  float microGrain = fbm(xz * 5.2);

  // Wet puddle distribution with gentle concentric rain-ripple perturbation
  float puddle = smoothstep(0.40, 0.70, fbm(xz * 0.22 + vec2(2.7, -1.3))) * uWetness * terraceMask;
  float rippleA = sin(r * 4.4 - uTime * 1.85 + warp * 5.0);
  float rippleB = sin(dot(xz, vec2(3.1, -2.6)) + uTime * 2.3);
  float rippleC = cos(dot(xz, vec2(-2.2, 3.7)) - uTime * 1.6);
  vec2 rippleGrad = vec2(rippleA * 0.45 + rippleB * 0.35, rippleC * 0.45 - rippleB * 0.25) * (0.012 + 0.020 * puddle);

  // Perturbed stone surface normal (honed stone -> glassy calm water in puddles)
  float h0 = fbm(xz * 2.15) * 0.6 + microGrain * 0.4;
  float hx = fbm(xz * 2.15 + vec2(0.045, 0.0)) * 0.6 + fbm((xz + vec2(0.045, 0.0)) * 5.2) * 0.4;
  float hz = fbm(xz * 2.15 + vec2(0.0, 0.045)) * 0.6 + fbm((xz + vec2(0.0, 0.045)) * 5.2) * 0.4;
  vec3 stoneN = normalize(vec3((h0 - hx) * 0.72 + (1.0 - mortar) * 0.12, 1.0, (h0 - hz) * 0.72 + (1.0 - mortar) * 0.12));
  vec3 puddleN = normalize(vec3(rippleGrad.x, 1.0, rippleGrad.y));
  vec3 bevelN = normalize(vec3(mc.x / max(r, 0.1) * trimBevelLip * 0.42, 1.0, mc.y / max(r, 0.1) * trimBevelLip * 0.42));
  vec3 N = normalize(mix(mix(stoneN, puddleN, puddle * 0.88), bevelN, trimBand * 0.65));
  vec3 V = normalize(uCamPos - vPosW);
  float ndv = max(dot(N, V), 0.001);

  // Base travertine / obsidian albedo
  vec3 stoneAlbedo = uBaseColor * blockVar * (0.58 + 0.42 * mortar) * (0.90 + 0.18 * microGrain);
  stoneAlbedo = mix(stoneAlbedo, uBaseColor * 1.24 + uAccentColor * 0.10, fineVein * (1.0 - puddle * 0.35));
  // Subtle recessed dark-bronze groove around outer terrace edge
  stoneAlbedo *= (1.0 - trimInnerGroove * 0.62 - outerStepAO * 0.32);
  // Wet darkening (water films lower diffuse albedo realistically)
  stoneAlbedo *= (1.0 - puddle * 0.38);

  // Aged dark-bronze / brushed brass rim material
  vec3 bronzeAlbedo = mix(vec3(0.24, 0.18, 0.11), vec3(0.46, 0.34, 0.18), trimBevelLip * 0.65 + 0.15 * microGrain);

  // Subtle hairline metallic-gold leaf Sevenfold Chrono-Crystal inlay (regal, NEVER garish neon!)
  float ang = angRaw + uTime * 0.022;
  float angRev = angRaw - uTime * 0.036;
  float hRing1 = exp(-pow((r - 3.25) * 44.0, 2.0));
  float hRing2 = exp(-pow((r - 5.20) * 38.0, 2.0));
  float hRing3 = exp(-pow((r - 7.80) * 40.0, 2.0));
  float hRing4 = exp(-pow((r - 11.42) * 34.0, 2.0));
  float hRingTrim = exp(-pow((r - 11.98) * 36.0, 2.0));
  float starLine = exp(-pow(abs(sin(ang * 3.5)) * 42.0, 2.0)) * smoothstep(3.2, 3.4, r) * smoothstep(7.85, 7.65, r);
  float starOuter = exp(-pow(abs(sin(angRev * 3.5 + 0.45)) * 48.0, 2.0)) * smoothstep(5.2, 5.4, r) * smoothstep(7.85, 7.65, r) * 0.55;
  float ticks = step(0.93, fract((ang / 6.2831853) * 24.0)) * exp(-pow((r - 6.50) * 20.0, 2.0));
  float minorTicks = step(0.96, fract((angRev / 6.2831853) * 48.0)) * exp(-pow((r - 10.75) * 26.0, 2.0)) * 0.65;
  float goldLeaf = clamp(
    hRing1 * 0.85 + hRing2 * 0.95 + hRing3 * 0.85 + hRing4 * 0.75 + hRingTrim * 0.72 +
    starLine * 0.70 + starOuter + ticks * 0.65 + minorTicks,
    0.0, 1.0
  ) * terraceMask;

  vec3 goldAlbedo = mix(vec3(0.84, 0.64, 0.28), vec3(0.96, 0.42, 0.16), uRuinMix * 0.55);
  vec3 albedo = mix(stoneAlbedo, bronzeAlbedo, trimBand);
  albedo = mix(albedo, goldAlbedo, goldLeaf * 0.92);

  float metallic = clamp(trimBand * 0.82 + goldLeaf * 0.92, 0.0, 0.95);
  float rough = mix(0.46, 0.055, puddle);
  rough = mix(rough, 0.30, trimBand);
  rough = mix(rough, 0.22, goldLeaf);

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
  // Slightly soften reflection on rough dry stone while keeping puddle reflections mirror-crisp
  envRefl = mix(mix(envRefl, uFogColor * 0.92, rough * 0.65), envRefl, puddle * 0.85);

  // Base diffuse + hemisphere ambient sky bounce
  float hemi = 0.52 + 0.48 * N.y;
  vec3 diffColor = albedo * (1.0 - metallic);
  vec3 color = diffColor * mix(uFogColor * 0.68, vec3(0.32, 0.36, 0.42), hemi) * (0.48 + 0.14 * uRuinMix);

  // Blend real planar reflection driven by Fresnel, puddle wetness, bronze rim & gold leaf
  float reflStrength = clamp(0.14 + puddle * 0.82 + trimBand * 0.28 + goldLeaf * 0.55, 0.0, 0.96);
  color += envRefl * fres * reflStrength * (0.58 + 0.52 * puddle + 0.65 * goldLeaf);

  // Dynamic 4-light GGX response (hero blade, spell vortex, Chrono-Gate, rim)
  for (int i = 0; i < 4; i++) {
    vec3 lVec = uLightPos[i] - vPosW;
    float d2 = dot(lVec, lVec);
    vec3 L = lVec * inversesqrt(max(d2, 1e-4));
    float att = 1.0 / (1.0 + d2 * 0.11);
    float ndl = max(dot(N, L), 0.0);
    vec3 H = normalize(L + V);
    float D = ggxDist(max(dot(N, H), 0.0), max(rough, 0.05));
    vec3 F = fresnelSchlick(max(dot(H, V), 0.0), F0);
    vec3 spec = D * F * (0.25 / max(ndv * 0.85 + 0.15, 0.1));
    color += (diffColor * ndl * 0.82 + min(spec, vec3(6.0)) * ndl) * uLightCol[i] * att;
  }

  // Flickering 2700K warm brazier pools onto wet marble, bronze trim & gold leaf
  for (int i = 0; i < 6; i++) {
    vec3 bVec = uBrazierPos[i] - vPosW;
    float d2 = dot(bVec, bVec);
    vec3 L = bVec * inversesqrt(max(d2, 1e-4));
    float att = 1.0 / (1.0 + d2 * 0.095);
    float ndl = max(dot(N, L), 0.0);
    vec3 H = normalize(L + V);
    float D = ggxDist(max(dot(N, H), 0.0), max(rough, 0.06));
    vec3 F = fresnelSchlick(max(dot(H, V), 0.0), F0);
    vec3 spec = min(D * F * 0.22, vec3(5.0)) * ndl;
    color += (diffColor * ndl * 0.90 + spec * (0.8 + 0.8 * puddle)) * uBrazierCol[i] * att;
  }

  // Crisp multi-lobe contact shadows beneath every grounded character, NPC, chest & enemy
  float shadowMul = 1.0;
  for (int i = 0; i < 16; i++) {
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

  // Hairline metallic-gold leaf subtle shimmer (only blooms gently during summons / spells!)
  vec3 inlayGlowCol = mix(vec3(0.98, 0.78, 0.36), uScorchColor, clamp(uCircleBoost * 0.55, 0.0, 0.85));
  float subtlePulse = 0.84 + 0.16 * sin(uTime * 1.65 - r * 0.45);
  color += inlayGlowCol * goldLeaf * subtlePulse * (0.09 + uRuinMix * 0.16 + uCircleBoost * 0.72);

  // Elemental spell impact scorch rings
  for (int i = 0; i < 4; i++) {
    vec4 sc = uScorches[i];
    if (sc.w <= 0.01) continue;
    float sd = length(xz - sc.xy);
    float burn = exp(-pow(sd / max(sc.z, 0.1), 2.0)) * sc.w;
    float rim = exp(-pow((sd - sc.z * 0.9) * 5.0, 2.0)) * sc.w;
    color = mix(color, color * 0.34, burn * 0.60);
    color += uScorchColor * rim * 1.25;
  }

  // Soft drifting low-lying atmospheric horizon mist blending the terrace edge into the panorama
  float edgeMistBand = smoothstep(9.2, 13.4, r);
  float mistWisp = fbm(xz * 0.19 + vec2(uTime * 0.06, -uTime * 0.04));
  float mistAlpha = edgeMistBand * (0.35 + 0.55 * mistWisp);
  color = mix(color, uFogColor * 0.92, clamp(mistAlpha, 0.0, 0.92));

  // Distance fog
  float dist = length(uCamPos - vPosW);
  float fog = 1.0 - exp(-pow(dist * uFogDensity, 1.32));
  color = mix(color, uFogColor * 0.90, clamp(fog, 0.0, 0.86));

  float outAlpha = clamp(terraceMask + edgeMistBand * mistWisp * 0.48, 0.0, 1.0) * outerDiscard;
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
void main() {
  if (uIsTrail > 0.5) {
    float along = smoothstep(0.0, 0.2, vUv.x) * (1.0 - smoothstep(0.75, 1.0, vUv.x));
    float wake = pow(max(0.0, 1.0 - vUv.y), 2.1);
    vec3 col = mix(uColor, uCoreColor, wake * 0.30) * wake * along * uIntensity * 0.62;
    fragColor = vec4(col, 1.0);
  } else {
    float across = abs(vUv.x - 0.5) * 2.0;
    float tipFade = smoothstep(1.0, 0.88, vUv.y) * smoothstep(0.0, 0.05, vUv.y);
    float core = exp(-across * across * 18.0);
    float inner = exp(-across * across * 4.2);
    float outer = pow(max(0.0, 1.0 - across), 2.4);
    float hum = 1.0 + 0.05 * sin(uTime * 50.0 + vUv.y * 24.0);
    vec3 col = (uCoreColor * core * 2.4 + uColor * (inner * 1.15 + outer * 0.78) * hum) * tipFade * uIntensity;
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

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.12);
  return fract(p.x * p.y);
}

void main() {
  vec2 d = (vUv - 0.5) * 2.0;
  float r = length(d);
  if (r > 1.0) discard;
  float ang = atan(d.y, d.x);

  float swirlA = sin(ang * 5.0 + r * 12.0 - uTime * 2.6) * 0.5 + 0.5;
  float swirlB = sin(ang * 3.0 - r * 9.0 + uTime * 1.9) * 0.5 + 0.5;
  float swirlC = sin(ang * 8.0 + r * 16.0 - uTime * 3.4) * 0.5 + 0.5;
  float spiral = pow(swirlA * 0.55 + swirlB * 0.30 + swirlC * 0.15, 2.1);

  float clockTicks = step(0.76, fract((ang + uTime * 0.30) / 6.2831853 * 12.0)) *
                     smoothstep(0.68, 0.72, r) * smoothstep(0.88, 0.84, r);

  float innerRing = exp(-pow((r - 0.56) * 20.0, 2.0));
  float rim = exp(-pow((r - 0.90) * 14.0, 2.0));
  float core = exp(-r * r * 12.0);
  float shimmer = 0.90 + 0.10 * sin(uTime * 4.0 + r * 16.0 + hash21(floor(d * 8.0)));
  vec2 stUv = (d + vec2(uTime * 0.018, -uTime * 0.014)) * 11.0;
  vec2 stCell = floor(stUv);
  vec2 stLocal = fract(stUv) - 0.5;
  vec2 stJit = vec2(hash21(stCell), hash21(stCell + 17.3)) * 0.56 - 0.28;
  float stActive = step(0.68, hash21(stCell + 41.7));
  float stDist = length(stLocal - stJit);
  float starDust = stActive * exp(-stDist * stDist * 68.0) * smoothstep(0.90, 0.22, r);

  // Deep cosmic midnight-indigo wormhole interior so the Chrono-Gate reads dramatically even against bright sunlit skies!
  vec3 baseVoid = mix(vec3(0.015, 0.032, 0.12), vec3(0.06, 0.10, 0.28), spiral * 0.75);
  vec3 filament = mix(vec3(0.42, 0.18, 0.85), uColorA, swirlA) * spiral * 1.05;
  vec3 col = baseVoid + filament + vec3(0.88, 0.95, 1.0) * (starDust * 1.35 + core * 0.28);
  col += mix(uColorA, uColorB, 0.55) * (clockTicks * 0.95 + innerRing * 0.45);
  col += mix(uColorA, vec3(0.95, 0.86, 0.52), 0.35) * rim * 1.15;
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
    float ring = exp(-pow((d - 0.78) * 10.0, 2.0)) * (0.65 + 0.35 * sin(uTime * 3.0 + float(i) * 1.7));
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
out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.56);
  return fract(p.x * p.y);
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

  // Sunlit golden-hour Skies of Arcadia sky dome
  vec3 sunDir = normalize(vec3(0.46, 0.30, -0.83));
  float sunAmt = max(dot(dir, sunDir), 0.0);
  vec3 zenith = vec3(0.06, 0.24, 0.72);
  vec3 midSky = vec3(0.24, 0.54, 0.88);
  vec3 horizon = vec3(0.92, 0.86, 0.78);
  vec3 goldenGlow = vec3(1.42, 0.86, 0.38);
  vec3 amberMist = vec3(1.10, 0.72, 0.44);

  float upT = clamp(dir.y, 0.0, 1.0);
  vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.28, upT));
  col = mix(col, zenith, smoothstep(0.20, 0.85, upT));
  // Mie forward-scattering golden-hour aureole + crisp sun disc
  col += amberMist * pow(sunAmt, 3.0) * 0.36;
  col += goldenGlow * pow(sunAmt, 10.0) * 0.58;
  col += vec3(2.2, 1.85, 1.30) * pow(sunAmt, 180.0);

  // Faint celestial ring arc across high upper sky (Arcadia wonder)
  if (dir.y > 0.08) {
    float arcCoord = dir.x * 0.52 + dir.y * 0.85 + 0.14;
    float arcBand = exp(-pow((arcCoord - 0.68) * 32.0, 2.0)) * smoothstep(0.08, 0.34, dir.y);
    col += vec3(0.65, 0.82, 1.0) * arcBand * 0.11;
  }

  // Layered volumetric golden-hour sunlight shafts radiating from the sun across the sky & cloud sea
  vec2 sunRel = vec2(dir.x - sunDir.x, dir.y - sunDir.y);
  float rayAng = atan(sunRel.y, sunRel.x);
  float rayField = pow(max(0.0, sin(rayAng * 9.0 + uTime * 0.08) * 0.5 + 0.5), 2.8)
                 + pow(max(0.0, sin(rayAng * 17.0 - uTime * 0.05 + 1.7) * 0.5 + 0.5), 4.2) * 0.65;
  float shaftMask = pow(sunAmt, 4.0) * smoothstep(-0.35, 0.22, dir.y + 0.16) * rayField;
  col += goldenGlow * shaftMask * 0.34;

  // Scrolling endless multi-stratum sea of golden-white clouds beneath the airship
  if (dir.y < 0.005) {
    float dy = min(dir.y, -0.018);
    float tHigh = (-10.5 - uCamPos.y) / dy;
    float tLow = (-19.0 - uCamPos.y) / dy;
    vec2 wind = vec2(uTime * 0.024, uTime * 0.013);
    vec2 cloudPHigh = (uCamPos.xz + dir.xz * tHigh) * 0.028 + uShipPos * 0.008 + wind;
    vec2 cloudPLow = (uCamPos.xz + dir.xz * tLow) * 0.018 + uShipPos * 0.004 + wind * 0.55;

    float c1 = fbm(cloudPHigh);
    float c2 = fbm(cloudPHigh * 2.2 - vec2(uTime * 0.032, 0.0));
    float cBillow = smoothstep(0.24, 0.80, c1 * 0.70 + c2 * 0.30);
    // Crested highlights along cloud tops facing the sun
    float cSunSide = fbm(cloudPHigh + sunDir.xz * 0.14);
    float crest = clamp((c1 - cSunSide) * 2.6 + 0.45, 0.0, 1.0);

    float lowDeck = smoothstep(0.20, 0.75, fbm(cloudPLow));
    vec3 abyssCol = mix(vec3(0.14, 0.24, 0.48), vec3(0.24, 0.38, 0.64), lowDeck);
    vec3 cloudShadow = mix(vec3(0.26, 0.38, 0.62), vec3(0.46, 0.44, 0.56), pow(sunAmt, 2.0) * 0.65);
    vec3 cloudLit = mix(vec3(0.95, 0.94, 0.96), vec3(1.26, 0.96, 0.64), pow(sunAmt, 1.8) * 0.78);
    vec3 cloudCol = mix(cloudShadow, cloudLit, clamp(cBillow * 0.65 + crest * 0.45, 0.0, 1.0));
    // Golden shaft glow cast directly onto the drifting cloud tops
    cloudCol += goldenGlow * shaftMask * 0.30 * cBillow;

    vec3 seaCol = mix(abyssCol, cloudCol, smoothstep(0.12, 0.82, cBillow));
    float distFade = exp(-max(tHigh, 0.0) * 0.0036);
    vec3 hazeCol = mix(horizon, amberMist * 0.98, pow(sunAmt, 3.0) * 0.62);
    col = mix(hazeCol, seaCol, clamp(distFade, 0.0, 1.0));
  } else {
    // High wispy sunlit cirrus clouds catching golden-hour rims
    vec2 skyP = dir.xz / (dir.y + 0.24) * 1.15 + vec2(uTime * 0.015, uTime * 0.004);
    float wisp = smoothstep(0.46, 0.86, fbm(skyP));
    vec3 wispCol = mix(vec3(0.98, 0.95, 0.92), vec3(1.28, 0.92, 0.62), pow(sunAmt, 2.2) * 0.75);
    col = mix(col, wispCol, wisp * 0.42 * smoothstep(0.0, 0.22, dir.y));
  }

  // Horizon aerial depth haze unifying sky dome and floating islands
  float hBand = exp(-pow(dir.y * 5.8, 2.0));
  col = mix(col, mix(horizon, goldenGlow * 0.95, pow(sunAmt, 3.0) * 0.52), hBand * 0.26);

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
  float ringEdge = exp(-pow((r - irisR) * 18.0, 2.0));
  float outerDark = smoothstep(irisR - 0.05, irisR + 0.14, r) * (1.0 - openT);

  // Peak warp flash right around handoff (p = 0.42)
  float flashPeak = exp(-pow((p - 0.42) * 5.8, 2.0));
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

  vec3 anchor = uCamPos + vec3(0.0, 0.0, -5.0);
  float spanX = 24.0;
  float spanY = 14.0;
  float spanZ = 22.0;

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
    size = vec2(0.016, 0.42 + s3 * 0.24);
    alpha = 0.26 + s3 * 0.32;
  } else if (uMode == 2) {
    // Rising turbulent volcanic embers
    float speed = 1.4 + s3 * 2.2;
    float y = mod((s1 * spanY) + uTime * speed, spanY) - 2.0;
    float swirlX = sin(uTime * (1.2 + s3) + s0 * 18.0) * 1.1;
    float swirlZ = cos(uTime * (0.9 + s2) + s1 * 15.0) * 1.1;
    pos = anchor + vec3((s0 - 0.5) * spanX + swirlX, y, (s2 - 0.5) * spanZ + swirlZ);
    size = vec2(0.055 + s3 * 0.06, 0.055 + s3 * 0.06);
    alpha = (0.45 + 0.55 * sin(uTime * 5.0 + s0 * 24.0)) * smoothstep(0.0, 1.8, y + 2.0) * smoothstep(spanY, spanY - 3.0, y + 2.0);
  } else {
    // Serene drifting golden-cyan pyreflies
    float speed = 0.45 + s3 * 0.65;
    float y = mod((s1 * 9.5) + uTime * speed, 9.5) - 0.5;
    float swirlX = sin(uTime * 0.65 + s0 * 21.0) * 1.4;
    float swirlZ = cos(uTime * 0.55 + s2 * 19.0) * 1.4;
    pos = anchor + vec3((s0 - 0.5) * spanX + swirlX, y, (s2 - 0.5) * spanZ + swirlZ);
    float sz = 0.075 + s3 * 0.085;
    size = vec2(sz, sz);
    alpha = (0.38 + 0.46 * sin(uTime * 2.1 + s0 * 31.0)) * smoothstep(-0.5, 1.5, y) * smoothstep(9.0, 6.2, y);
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
  float r2 = dot(vLocal, vLocal);
  if (r2 >= 1.0) discard;
  float glow = exp(-r2 * 4.5);
  float core = exp(-r2 * 22.0);
  if (uMode == 2) {
    vec3 emberCol = mix(vec3(1.0, 0.28, 0.04), vec3(1.0, 0.86, 0.28), vSeed);
    fragColor = vec4((emberCol * glow + vec3(1.0, 0.94, 0.72) * core * 1.4) * vAlpha, 1.0);
  } else {
    vec3 pyreCol = mix(vec3(0.24, 0.88, 1.0), vec3(1.0, 0.84, 0.34), vSeed);
    fragColor = vec4((pyreCol * glow * 0.9 + vec3(1.0, 0.97, 0.88) * core * 1.2) * vAlpha, 1.0);
  }
}
`;
