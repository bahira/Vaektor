// GLSL ES 3.00 cinema-photorealistic shader library for HELIOS-IX · Autonomous Orbital Foundry.
// Zero external dependencies, strict WebGL2 compatibility, NaN-safe math throughout.

const COMMON_GLSL = /* glsl */ `
const float PI = 3.14159265359;
const float INV_PI = 0.31830988618;

vec3 safeNorm(vec3 v) {
  float len2 = dot(v, v);
  return len2 > 1e-10 ? v * inversesqrt(len2) : vec3(0.0, 1.0, 0.0);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x),
    mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.03 + 17.1;
    a *= 0.5;
  }
  return v;
}

vec3 srgbToLinear(vec3 c) {
  return pow(max(c, vec3(0.0)), vec3(2.2));
}

// Compute tangent-space perturbed normal without requiring vertex tangent attributes.
vec3 perturbNormal(vec3 N, vec3 posW, vec2 uv, vec3 mapN, float strength) {
  vec3 Q1 = dFdx(posW);
  vec3 Q2 = dFdy(posW);
  vec2 st1 = dFdx(uv);
  vec2 st2 = dFdy(uv);
  float det = st1.x * st2.y - st1.y * st2.x;
  vec3 nLocal = mapN * 2.0 - 1.0;
  nLocal.xy *= strength;
  if (abs(det) < 1e-8) {
    // Fallback basis when UV derivative is degenerate
    vec3 up = abs(N.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 T = safeNorm(cross(up, N));
    vec3 B = cross(N, T);
    return safeNorm(T * nLocal.x + B * nLocal.y + N * nLocal.z);
  }
  vec3 T = safeNorm((Q1 * st2.y - Q2 * st1.y) * sign(det));
  vec3 B = safeNorm((-Q1 * st2.x + Q2 * st1.x) * sign(det));
  // Gram-Schmidt orthogonalize T against N
  T = safeNorm(T - N * dot(N, T));
  B = safeNorm(cross(N, T)) * (dot(cross(N, T), B) >= 0.0 ? 1.0 : -1.0);
  return safeNorm(T * nLocal.x + B * nLocal.y + N * nLocal.z);
}

// GGX Cook-Torrance microfacet BRDF
float D_GGX(float NdotH, float alpha) {
  float a2 = alpha * alpha;
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  return a2 / max(PI * denom * denom, 1e-6);
}

float G_SmithSchlickGGX(float NdotV, float NdotL, float roughness) {
  float r = roughness + 1.0;
  float k = (r * r) * 0.125;
  float gv = NdotV / (NdotV * (1.0 - k) + k + 1e-6);
  float gl = NdotL / (NdotL * (1.0 - k) + k + 1e-6);
  return gv * gl;
}

vec3 F_Schlick(float cosTheta, vec3 F0) {
  float f = pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
  return F0 + (1.0 - F0) * f;
}

vec3 F_SchlickRough(float cosTheta, vec3 F0, float roughness) {
  float f = pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
  return F0 + (max(vec3(1.0 - roughness), F0) - F0) * f;
}

vec3 evalDirectGGX(vec3 N, vec3 V, vec3 L, vec3 lightCol, vec3 albedo, float metallic, float roughness, float clearcoat) {
  float NdotL = max(dot(N, L), 0.0);
  if (NdotL <= 0.0) return vec3(0.0);
  float NdotV = max(dot(N, V), 1e-4);
  vec3 H = safeNorm(V + L);
  float NdotH = max(dot(N, H), 0.0);
  float VdotH = max(dot(V, H), 0.0);

  vec3 F0 = mix(vec3(0.04), albedo, metallic);
  float alpha = max(roughness * roughness, 0.0036);
  float D = min(D_GGX(NdotH, alpha), 32.0);
  float G = G_SmithSchlickGGX(NdotV, NdotL, roughness);
  vec3 F = F_Schlick(VdotH, F0);
  vec3 spec = (D * G * F) / max(4.0 * NdotV * NdotL, 1e-5);

  vec3 kD = (1.0 - F) * (1.0 - metallic);
  vec3 diff = kD * albedo * INV_PI;

  vec3 ccSpec = vec3(0.0);
  if (clearcoat > 0.01) {
    float ccRough = 0.11;
    float Dc = min(D_GGX(NdotH, ccRough * ccRough), 28.0);
    float Gc = G_SmithSchlickGGX(NdotV, NdotL, ccRough);
    float Fc = 0.04 + 0.96 * pow(clamp(1.0 - VdotH, 0.0, 1.0), 5.0);
    ccSpec = vec3(clearcoat * Dc * Gc * Fc / max(4.0 * NdotV * NdotL, 1e-5));
  }
  return (diff + spec + ccSpec) * lightCol * NdotL;
}

// Analytical multi-light hangar IBL (sky + horizon + skylight strip + ground bounce)
vec3 evalHangarEnv(vec3 R, float roughness, vec3 skyZenith, vec3 skyHorizon, vec3 groundCol, vec3 keyCol, vec3 keyDir) {
  float h = R.y;
  vec3 base = h >= 0.0
    ? mix(skyHorizon, skyZenith, pow(clamp(h, 0.0, 1.0), 0.58))
    : mix(skyHorizon * 0.36, groundCol, pow(clamp(-h, 0.0, 1.0), 0.55));

  // Crisp skylight strip reflections overhead so curved titanium & Kapton gleam like a cathedral foundry
  float sharp = mix(22.0, 2.2, roughness);
  float stripX = pow(max(0.0, R.y), 3.0) * smoothstep(0.35, 0.98, abs(cos(R.x * 7.5)) * (1.0 - roughness * 0.55));
  float stripZ = pow(max(0.0, R.y), 2.5) * pow(max(0.0, cos(R.z * 3.1)), 12.0 * (1.0 - roughness * 0.72));
  vec3 ceilingStrips = keyCol * (stripX * 0.44 + stripZ * 0.36) * mix(1.0, 0.35, roughness);

  // Broad solar/viewport specular lobe
  float sunAlign = max(dot(R, keyDir), 0.0);
  vec3 sunLobe = keyCol * pow(sunAlign, sharp) * mix(1.15, 0.22, roughness);

  // Rear orbital Earth bay window glow (-Z)
  float bayGlow = pow(max(dot(R, vec3(0.0, 0.14, -0.99)), 0.0), mix(10.0, 2.2, roughness));
  vec3 bayCol = mix(skyHorizon, vec3(0.24, 0.62, 1.05), 0.55) * bayGlow * 0.68;

  return base + ceilingStrips + sunLobe + bayCol;
}

// 9-tap rotated Poisson disk PCF directional shadow sampling with slope-scaled normal-offset bias.
float sampleShadowPCF(
  sampler2D shadowMap,
  mat4 lightVP,
  vec3 posW,
  vec3 N,
  vec3 L,
  float shadowRes,
  float biasScale
) {
  float NdotL = clamp(dot(N, L), 0.0, 1.0);
  float normalOffset = (0.018 + 0.048 * (1.0 - NdotL)) * biasScale;
  vec3 biasedPos = posW + N * normalOffset;
  vec4 ls = lightVP * vec4(biasedPos, 1.0);
  if (ls.w <= 0.0) return 1.0;
  vec3 proj = ls.xyz / ls.w * 0.5 + 0.5;
  if (proj.x <= 0.002 || proj.x >= 0.998 || proj.y <= 0.002 || proj.y >= 0.998 || proj.z <= 0.0 || proj.z >= 1.0) {
    return 1.0;
  }

  // Smooth fade near shadow frustum edges
  float edge = min(min(proj.x, 1.0 - proj.x), min(proj.y, 1.0 - proj.y));
  float edgeFade = smoothstep(0.002, 0.06, edge);

  float depthBias = 0.00055 + 0.00145 * (1.0 - NdotL);
  float texel = 1.0 / max(shadowRes, 512.0);
  float radius = texel * 2.15;

  // Per-pixel rotation suppresses PCF banding
  float ang = hash12(gl_FragCoord.xy) * 6.2831853;
  float ca = cos(ang);
  float sa = sin(ang);
  mat2 rot = mat2(ca, -sa, sa, ca);

  const vec2 poisson[9] = vec2[9](
    vec2( 0.000,  0.000),
    vec2(-0.707, -0.707),
    vec2( 0.707, -0.707),
    vec2(-0.707,  0.707),
    vec2( 0.707,  0.707),
    vec2( 0.000, -0.960),
    vec2( 0.000,  0.960),
    vec2(-0.960,  0.000),
    vec2( 0.960,  0.000)
  );

  float vis = 0.0;
  for (int i = 0; i < 9; i++) {
    vec2 ofs = rot * poisson[i] * radius;
    float d = texture(shadowMap, proj.xy + ofs).r;
    vis += (proj.z - depthBias <= d) ? 1.0 : 0.0;
  }
  return mix(1.0, vis * (1.0 / 9.0), edgeFade);
}

float pointAtten(float dist, float radius) {
  float r = max(radius, 0.5);
  float d2 = dist * dist;
  float ratio = clamp(dist / r, 0.0, 1.0);
  float win = 1.0 - ratio * ratio;
  win = win * win;
  return win / (d2 + 0.45);
}

vec3 applyFog(vec3 col, vec3 posW, vec3 camPos, vec3 fogCol, float fogDensity, vec3 corePos, vec3 coreCol, float coreSurge) {
  float dist = length(posW - camPos);
  float heightAtten = exp(-max(posW.y, 0.0) * 0.11);
  float fogAmt = 1.0 - exp(-dist * fogDensity * (0.55 + 0.45 * heightAtten));
  vec3 res = mix(col, fogCol, clamp(fogAmt, 0.0, 0.52));

  // Tight volumetric scatter around the magnetic fusion core without milky screen wash
  vec3 rd = safeNorm(posW - camPos);
  vec3 toCore = corePos - camPos;
  float proj = clamp(dot(toCore, rd), 0.0, dist);
  float perp = length(toCore - rd * proj);
  float glow = exp(-perp * perp * 0.28) * (0.020 + 0.042 * coreSurge) * smoothstep(0.0, 3.0, proj);
  res += coreCol * glow;
  return res;
}
`;

// ---------------------------------------------------------------------------
// 1. FULLSCREEN TRIANGLE VERTEX SHADER
// ---------------------------------------------------------------------------
export const FULLSCREEN_VERT = /* glsl */ `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  vUv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

// ---------------------------------------------------------------------------
// 2. SHADOW DEPTH PASS
// ---------------------------------------------------------------------------
export const SHADOW_VERT = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
uniform mat4 uLightVP;
uniform mat4 uModel;
void main() {
  gl_Position = uLightVP * uModel * vec4(aPos, 1.0);
}
`;

export const SHADOW_FRAG = /* glsl */ `#version 300 es
precision highp float;
void main() {
  // Depth-only pass
}
`;

// ---------------------------------------------------------------------------
// 3. ORBITAL EARTH + STORM SKYBOX
// ---------------------------------------------------------------------------
export const SKY_VERT = /* glsl */ `#version 300 es
precision highp float;
out vec2 vUv;
out vec3 vDir;
uniform mat4 uInvVP;
void main() {
  vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  vUv = pos * 0.5 + 0.5;
  vec4 pFar = uInvVP * vec4(pos, 1.0, 1.0);
  vec4 pNear = uInvVP * vec4(pos, -1.0, 1.0);
  vDir = pFar.xyz / max(pFar.w, 1e-5) - pNear.xyz / max(pNear.w, 1e-5);
  gl_Position = vec4(pos, 0.9999, 1.0);
}
`;

export const SKY_FRAG = /* glsl */ `#version 300 es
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

${COMMON_GLSL}

void main() {
  vec3 dir = safeNorm(vDir);
  float elev = clamp(dir.y, -1.0, 1.0);

  // Base orbital sky gradient
  vec3 col = elev >= 0.0
    ? mix(uSkyHorizon, uSkyZenith, pow(elev, 0.52))
    : mix(uSkyHorizon * 0.65, uSkyZenith * 0.25, pow(-elev, 0.45));

  // Crisp orbital starfield in upper sky
  vec2 starUv = vec2(atan(dir.x, -dir.z) * 42.0, asin(clamp(dir.y, -1.0, 1.0)) * 42.0);
  vec2 sc = floor(starUv);
  vec2 sf = fract(starUv) - 0.5;
  float sr = hash12(sc);
  if (sr > 0.985) {
    float sd = length(sf - (hash22(sc + 7.3) - 0.5) * 0.5);
    float twinkle = 0.72 + 0.28 * sin(uTime * 2.1 + sr * 120.0);
    float starFade = smoothstep(-0.08, 0.35, elev);
    col += mix(vec3(0.75, 0.86, 1.0), vec3(1.0, 0.88, 0.70), fract(sr * 37.0))
      * smoothstep(0.08, 0.0, sd) * twinkle * starFade * 1.45;
  }

  // Monumental curved Earth limb framed squarely through the rear hangar bay viewport (-Z direction)
  vec3 earthCenter = safeNorm(vec3(0.08, -0.50, -0.86));
  float cosE = dot(dir, earthCenter);
  float earthAng = 0.80; // cos(36.9 deg) -> luminous limb arcs across +5..+11 deg viewport elevation

  // Outer Rayleigh atmospheric crescent glow
  float atmo = exp(-abs(cosE - earthAng) * 32.0) * smoothstep(-0.35, 0.25, dir.y + 0.30);
  float terminator = smoothstep(-0.26, 0.52, dot(dir, uLightDir) + 0.36);
  vec3 atmoCol = mix(vec3(0.16, 0.58, 1.45), uKeyCol * 0.72, uMoodId > 1.5 && uMoodId < 2.5 ? 0.55 : 0.18);
  col += atmoCol * atmo * (0.85 + 1.55 * terminator) * (uMoodId > 2.5 ? 0.80 : 1.15);

  if (cosE > earthAng) {
    float limb = smoothstep(earthAng, earthAng + 0.036, cosE);
    // Project direction onto pseudo-spherical UV for multi-scale cloud bands
    vec2 eUv = vec2(atan(dir.x - 0.08, -dir.z + 0.01) * 4.4 + uTime * 0.008, (dir.y + 0.50) * 6.0);
    float warp = fbm(eUv * 1.4);
    float clouds = fbm(eUv * 2.5 + vec2(warp * 1.6, uTime * 0.004));
    float fineCloud = vnoise(eUv * 11.0 + warp * 2.0) * 0.35 + vnoise(eUv * 24.0) * 0.18;
    float cloudSharp = smoothstep(0.36, 0.78, clouds * 0.78 + fineCloud * 0.38);

    // Rich deep cobalt ocean with subtle solar glint near the terminator
    float glint = pow(max(dot(dir, uLightDir) + 0.35, 0.0), 8.0) * (1.0 - cloudSharp * 0.85);
    vec3 oceanCol = mix(vec3(0.004, 0.014, 0.045), vec3(0.022, 0.12, 0.30), terminator) + vec3(0.05, 0.14, 0.26) * glint;
    vec3 cloudCol = mix(vec3(0.022, 0.036, 0.072), uKeyCol * 0.38 + vec3(0.42, 0.56, 0.74), terminator);
    vec3 planet = mix(oceanCol, cloudCol, cloudSharp * 0.86);

    // Crisp pinpoint orbital city-light corridors (ISS night-pass aesthetic, zero blurry smudges)
    float nightMask = (1.0 - smoothstep(-0.18, 0.26, terminator)) * (1.0 - cloudSharp * 0.82);
    float corridor = smoothstep(0.48, 0.76, fbm(eUv * 2.6 + vec2(3.1, -1.7)));
    vec2 cityGrid = eUv * 42.0;
    vec2 cCell = floor(cityGrid);
    vec2 cF = fract(cityGrid) - 0.5;
    float cRnd = hash12(cCell);
    float cDot = smoothstep(0.24, 0.0, length(cF - (hash22(cCell + 9.4) - 0.5) * 0.55));
    float cPin = step(0.58, cRnd) * cDot * (0.45 + 0.55 * fract(cRnd * 17.3));
    float cHub = pow(max(vnoise(eUv * 18.0 + 4.2), 0.0), 12.0) * 1.4;
    planet += mix(vec3(1.0, 0.58, 0.16), vec3(1.35, 0.92, 0.45), fract(cRnd * 5.7))
      * (cPin * 1.15 + cHub) * corridor * nightMask;

    // Bright Rayleigh cyan-blue horizon rim
    float rim = pow(clamp(1.0 - (cosE - earthAng) * 7.8, 0.0, 1.0), 2.8);
    planet += mix(atmoCol, vec3(0.20, 0.68, 1.6), 0.45) * rim * (1.2 + 1.25 * terminator);

    col = mix(col, planet, limb);
  }

  // Storm cloud deck wisps in lower sky for dramatic orbital storm moods
  if (uStormAmt > 0.01) {
    vec2 wUv = vec2(atan(dir.x, -dir.z) * 2.2 + uTime * 0.012, elev * 4.2);
    float storm = fbm(wUv * 1.8) * smoothstep(0.50, -0.18, elev);
    float lightning = pow(max(sin(uTime * 1.37) * sin(uTime * 5.91 + 1.4), 0.0), 22.0);
    vec3 sTint = mix(vec3(0.20, 0.16, 0.13), vec3(0.10, 0.42, 0.72), step(0.5, uMoodId) * step(uMoodId, 1.5));
    col += sTint * storm * uStormAmt * (0.18 + lightning * 1.4);
  }

  // Solar disk & Mie halo
  float sunDot = max(dot(dir, uLightDir), 0.0);
  col += uKeyCol * (pow(sunDot, 220.0) * 4.5 + pow(sunDot, 16.0) * 0.32 + pow(sunDot, 4.0) * 0.08);

  fragColor = vec4(max(col, vec3(0.0)), 1.0);
}
`;

// ---------------------------------------------------------------------------
// 4. MAIN PBR OPAQUE / ARMORED PASS
//    matId: 0=titanium, 1=ceramic, 2=kapton, 3=carbon, 4=dark steel, 5=emissive
// ---------------------------------------------------------------------------
export const PBR_VERT = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec2 aUv;

uniform mat4 uVP;
uniform mat4 uModel;
uniform mat3 uNormalMat;

out vec3 vPosW;
out vec3 vNormW;
out vec2 vUv;

void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vPosW = wp.xyz;
  vNormW = uNormalMat * aNorm;
  vUv = aUv;
  gl_Position = uVP * wp;
}
`;

export const PBR_FRAG = /* glsl */ `#version 300 es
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
uniform vec3 uGroundCol;
uniform vec3 uFogCol;
uniform float uFogDensity;

uniform vec3 uCorePos;
uniform vec3 uCoreCol;
uniform float uCoreSurge;

uniform vec3 uPtPos[3];
uniform vec3 uPtCol[3];
uniform float uPtRad[3];

uniform sampler2D uShadowMap;
uniform mat4 uLightVP;
uniform float uShadowRes;

uniform sampler2D uTexTiAlb;
uniform sampler2D uTexTiNrm;
uniform sampler2D uTexTiRgh;
uniform sampler2D uTexKapAlb;
uniform sampler2D uTexKapNrm;
uniform sampler2D uTexKapRgh;
uniform sampler2D uTexCarbAlb;
uniform sampler2D uTexCarbNrm;
uniform sampler2D uTexCarbRgh;

uniform int uMatId;
uniform float uTexScale;
uniform vec3 uTint;
uniform vec3 uEmissive;
uniform float uRoughnessOv;
uniform float uMetallicOv;
uniform float uClipY;

${COMMON_GLSL}

void main() {
  if (uClipY > -100.0 && vPosW.y < uClipY) discard;

  vec3 Ngeom = safeNorm(vNormW);
  if (!gl_FrontFacing) Ngeom = -Ngeom;
  vec3 V = safeNorm(uCamPos - vPosW);

  vec2 uv = vUv * uTexScale;
  vec3 albedo = vec3(0.5);
  float metallic = 0.85;
  float roughness = 0.30;
  float ao = 1.0;
  float clearcoat = 0.0;
  vec3 mapN = vec3(0.5, 0.5, 1.0);
  float nrmStrength = 0.85;
  vec3 emit = uEmissive;

  if (uMatId == 0) {
    // Brushed aerospace titanium
    vec4 a = texture(uTexTiAlb, uv);
    vec4 r = texture(uTexTiRgh, uv);
    mapN = texture(uTexTiNrm, uv).xyz;
    albedo = srgbToLinear(a.rgb) * uTint;
    roughness = clamp(r.r, 0.20, 0.72);
    metallic = clamp(r.g, 0.58, 0.96);
    ao = clamp(r.b, 0.35, 1.0);
    clearcoat = 0.24;
    nrmStrength = 0.85;
  } else if (uMatId == 1) {
    // Matte aerospace ceramic with subtle gloss clearcoat
    vec4 r = texture(uTexTiRgh, uv * 1.4);
    mapN = texture(uTexTiNrm, uv * 1.4).xyz;
    albedo = srgbToLinear(vec3(0.80, 0.83, 0.87)) * uTint;
    roughness = clamp(0.30 + (r.r - 0.3) * 0.25, 0.20, 0.55);
    metallic = 0.06;
    ao = clamp(r.b, 0.55, 1.0);
    clearcoat = 0.52;
    nrmStrength = 0.42;
  } else if (uMatId == 2) {
    // Crinkled gold Kapton MLI thermal foil
    vec4 a = texture(uTexKapAlb, uv);
    vec4 r = texture(uTexKapRgh, uv);
    mapN = texture(uTexKapNrm, uv).xyz;
    albedo = srgbToLinear(a.rgb) * uTint;
    roughness = clamp(r.r, 0.16, 0.42);
    metallic = 0.96;
    ao = clamp(r.b, 0.45, 1.0);
    clearcoat = 0.36;
    nrmStrength = 1.25;
  } else if (uMatId == 3) {
    // 2x2 diagonal carbon-fiber twill with clear resin coat
    vec4 a = texture(uTexCarbAlb, uv);
    vec4 r = texture(uTexCarbRgh, uv);
    mapN = texture(uTexCarbNrm, uv).xyz;
    albedo = srgbToLinear(a.rgb) * uTint;
    roughness = clamp(r.r, 0.20, 0.48);
    metallic = 0.18;
    ao = clamp(r.b, 0.50, 1.0);
    clearcoat = 0.80;
    nrmStrength = 0.95;
  } else if (uMatId == 4) {
    // Dark structural steel / hydraulic gunmetal
    vec4 a = texture(uTexTiAlb, uv * 0.85);
    vec4 r = texture(uTexTiRgh, uv * 0.85);
    mapN = texture(uTexTiNrm, uv * 0.85).xyz;
    albedo = srgbToLinear(a.rgb * 0.24 + vec3(0.022, 0.028, 0.036)) * uTint;
    roughness = clamp(r.r * 1.15 + 0.08, 0.24, 0.72);
    metallic = clamp(r.g * 0.90, 0.50, 0.90);
    ao = clamp(r.b, 0.30, 1.0);
    clearcoat = 0.12;
    nrmStrength = 0.85;
  } else {
    // Emissive core / beacon / tokamak coil — true blackbody incandescent star ramp!
    albedo = vec3(0.03);
    metallic = 0.08;
    roughness = 0.24;
    float dCore = length(vPosW - uCorePos);
    vec3 baseEmit = dot(emit, emit) > 1e-4 ? emit : uTint * 2.1;
    if (dCore < 1.35) {
      // Multi-octave swirling plasma convection -> fiery crimson troughs, molten gold mid, white-hot crests
      float NdotVraw = max(dot(Ngeom, V), 0.0);
      vec2 spUv = vec2(atan(Ngeom.z, Ngeom.x) * 2.8 + uTime * 0.14, Ngeom.y * 4.2 - uTime * 0.08);
      float warp = fbm(spUv * 1.4 + vec2(uTime * 0.06, -uTime * 0.05));
      float cells = fbm(spUv * 2.1 + vec2(warp * 1.45, -warp * 0.9));
      float heat = smoothstep(0.16, 0.86, cells);
      float coreHot = smoothstep(0.45, 0.95, cells);

      // Adapt blackbody palette nicely to active mood core color (molten solar amber vs ionized cyan)
      float isCyan = step(uCoreCol.r + 0.15, uCoreCol.b);
      vec3 troughAmber = vec3(0.95, 0.12, 0.01);
      vec3 midAmber = vec3(3.15, 0.92, 0.08);
      vec3 crestAmber = vec3(5.8, 3.9, 1.85);
      vec3 troughCyan = vec3(0.04, 0.28, 0.88);
      vec3 midCyan = vec3(0.28, 1.75, 3.25);
      vec3 crestCyan = vec3(2.2, 4.4, 5.4);

      vec3 tCol = mix(troughAmber, troughCyan, isCyan);
      vec3 mCol = mix(midAmber, midCyan, isCyan);
      vec3 cCol = mix(crestAmber, crestCyan, isCyan);

      vec3 plasma = mix(tCol, mCol, heat);
      plasma = mix(plasma, cCol, coreHot) * (0.72 + 0.62 * NdotVraw + 0.85 * uCoreSurge);

      // Crisp electric cyan / white magnetic-pinch Fresnel rim
      float limbRim = pow(clamp(1.0 - NdotVraw, 0.0, 1.0), 3.0);
      vec3 rimHue = mix(vec3(0.22, 1.45, 2.45), vec3(1.0, 0.85, 0.45), isCyan);
      emit = plasma + rimHue * limbRim * (1.25 + 1.15 * uCoreSurge);
    } else if (vPosW.y < 1.1 && length(vPosW.xz) < 3.6) {
      // Recessed Tokamak emitter stator coils: radial energy gradient + pulsing plasma wave
      float rad = length(vPosW.xz);
      float ang = atan(vPosW.z, vPosW.x);
      float pulse = 0.82 + 0.18 * sin(rad * 6.0 - uTime * 3.8 + ang * 2.0);
      vec3 wellCol = mix(uCoreCol * 1.45, vec3(0.22, 0.95, 1.35), smoothstep(1.6, 0.2, rad));
      emit = min(wellCol * (1.05 + 1.15 * uCoreSurge) * pulse, vec3(3.8));
    } else {
      // Cap floodlight / beacon emission so ACES preserves rich color
      emit = min(baseEmit, vec3(3.8));
    }
  }

  if (uRoughnessOv >= 0.0) roughness = clamp(uRoughnessOv, 0.05, 1.0);
  if (uMetallicOv >= 0.0) metallic = clamp(uMetallicOv, 0.0, 1.0);

  // Soften high-frequency normal bumps at grazing/far distances to prevent pixel shimmer aliasing
  float camDist = length(vPosW - uCamPos);
  float nrmFade = mix(0.42, 1.0, smoothstep(32.0, 6.0, camDist));
  vec3 N = perturbNormal(Ngeom, vPosW, uv, mapN, nrmStrength * nrmFade);

  // Toksvig-style geometric normal-variance AA kills thin-strut specular sparkle aliasing
  vec3 dNdx = dFdx(N);
  vec3 dNdy = dFdy(N);
  float nrmVar = clamp(dot(dNdx, dNdx) + dot(dNdy, dNdy), 0.0, 0.35);
  roughness = sqrt(clamp(roughness * roughness + nrmVar * 0.65, 0.04, 1.0));

  float NdotV = max(dot(N, V), 1e-4);

  // Soft 9-tap directional shadow with slope-scaled normal-offset bias
  float shadow = sampleShadowPCF(uShadowMap, uLightVP, vPosW, Ngeom, uLightDir, uShadowRes, 1.0);

  vec3 Lo = vec3(0.0);
  Lo += evalDirectGGX(N, V, uLightDir, uKeyCol, albedo, metallic, roughness, clearcoat) * shadow;

  // Dynamic point lights (magnetic core + welding arcs)
  for (int i = 0; i < 3; i++) {
    vec3 toL = uPtPos[i] - vPosW;
    float dist = length(toL);
    if (dist < uPtRad[i]) {
      vec3 L = toL / max(dist, 1e-4);
      vec3 col = uPtCol[i] * pointAtten(dist, uPtRad[i]);
      Lo += evalDirectGGX(N, V, L, col, albedo, metallic, roughness, clearcoat);
    }
  }

  // Analytical multi-light IBL
  vec3 R = reflect(-V, N);
  vec3 F0 = mix(vec3(0.04), albedo, metallic);
  vec3 Fenv = F_SchlickRough(NdotV, F0, roughness);
  vec3 kD = (1.0 - Fenv) * (1.0 - metallic);
  vec3 irr = evalHangarEnv(N, 0.90, uSkyZenith, uSkyHorizon, uGroundCol, uKeyCol * 0.42, uLightDir);
  vec3 specEnv = evalHangarEnv(R, roughness, uSkyZenith, uSkyHorizon, uGroundCol, uKeyCol, uLightDir);
  // Subtle height AO darkening near the floor deck for tighter visual grounding
  float floorAO = smoothstep(0.0, 0.95, max(vPosW.y, 0.0)) * 0.48 + 0.52;
  vec3 ambient = (kD * albedo * irr * 0.44 + Fenv * specEnv * mix(0.76, 0.28, roughness)) * ao * floorAO;
  if (clearcoat > 0.01) {
    float ccF = 0.04 + 0.96 * pow(clamp(1.0 - NdotV, 0.0, 1.0), 5.0);
    ambient += clearcoat * ccF * evalHangarEnv(R, 0.12, uSkyZenith, uSkyHorizon, uGroundCol, uKeyCol, uLightDir) * 0.36;
  }

  // Subtle metallic grazing edge rim
  float rim = pow(clamp(1.0 - NdotV, 0.0, 1.0), 3.6) * (0.14 + 0.24 * metallic);
  vec3 rimCol = mix(uSkyHorizon, uCoreCol, 0.36) * rim * ao;

  vec3 color = ambient + Lo + rimCol + emit;
  color = applyFog(color, vPosW, uCamPos, uFogCol, uFogDensity, uCorePos, uCoreCol, uCoreSurge);

  fragColor = vec4(max(color, vec3(0.0)), 1.0);
}
`;

// ---------------------------------------------------------------------------
// 5. WET HANGAR FLOOR WITH PLANAR REFLECTION + RAINDROP RIPPLES + CONTACT SHADOWS
// ---------------------------------------------------------------------------
export const FLOOR_VERT = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec2 aUv;

uniform mat4 uVP;
uniform mat4 uReflVP;
uniform mat4 uModel;

out vec3 vPosW;
out vec2 vUv;
out vec4 vReflClip;

void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vPosW = wp.xyz;
  vUv = aUv;
  vReflClip = uReflVP * wp;
  gl_Position = uVP * wp;
}
`;

export const FLOOR_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec3 vPosW;
in vec2 vUv;
in vec4 vReflClip;
out vec4 fragColor;

uniform float uTime;
uniform vec3 uCamPos;
uniform vec3 uLightDir;
uniform vec3 uKeyCol;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uGroundCol;
uniform vec3 uFogCol;
uniform float uFogDensity;

uniform vec3 uCorePos;
uniform vec3 uCoreCol;
uniform float uCoreSurge;

uniform vec3 uPtPos[3];
uniform vec3 uPtCol[3];
uniform float uPtRad[3];

uniform sampler2D uShadowMap;
uniform mat4 uLightVP;
uniform float uShadowRes;

uniform sampler2D uReflTex;
uniform sampler2D uTexFloorAlb;
uniform sampler2D uTexFloorNrm;
uniform sampler2D uTexFloorRgh;
uniform float uTexScale;
uniform float uRainStrength;

${COMMON_GLSL}

// Expanding concentric raindrop ripple normal gradient inside a tiled grid
vec2 rainRippleGrad(vec2 p, float t, float scale, float speed, float seed) {
  vec2 uv = p * scale;
  vec2 cell = floor(uv);
  vec2 f = fract(uv) - 0.5;
  vec2 grad = vec2(0.0);
  for (int oy = -1; oy <= 1; oy++) {
    for (int ox = -1; ox <= 1; ox++) {
      vec2 c = cell + vec2(float(ox), float(oy));
      vec2 rnd = hash22(c + seed);
      vec2 center = vec2(float(ox), float(oy)) + (rnd - 0.5) * 0.65;
      float phase = fract(t * speed + rnd.x * 7.13 + rnd.y * 3.71);
      vec2 dVec = f - center;
      float d = length(dVec);
      float ringR = phase * 0.68;
      float ringW = 0.085;
      float band = d - ringR;
      float env = exp(-(band * band) / (ringW * ringW)) * (1.0 - phase) * (1.0 - phase) * smoothstep(0.0, 0.05, phase);
      // Multi-ring inner crest for convincing water wavelets
      float wave = sin(band * 56.0) * env;
      grad += (d > 1e-4 ? (dVec / d) : vec2(0.0)) * wave;
    }
  }
  return grad;
}

void main() {
  vec2 uv = vPosW.xz * 0.14 * uTexScale;
  vec4 fAlb = texture(uTexFloorAlb, uv);
  vec4 fRgh = texture(uTexFloorRgh, uv);
  vec3 mapN = texture(uTexFloorNrm, uv).xyz;

  // Puddle mask from procedural floor alpha + broad world-space basin bias around hero area
  float heroPool = smoothstep(13.5, 4.2, length(vPosW.xz - vec2(0.0, 1.5)));
  float puddle = clamp(fAlb.a * 0.90 + heroPool * 0.25, 0.0, 1.0);
  float roughness = mix(clamp(fRgh.r, 0.06, 0.80), 0.055, puddle * 0.90);
  float metal = clamp(fRgh.g, 0.0, 1.0);
  float ao = clamp(fRgh.b, 0.25, 1.0);
  vec3 albedo = srgbToLinear(fAlb.rgb) * 0.62;

  // Deepen wet basalt darkening inside puddles so reflections pop like black marble mirrors
  albedo *= mix(1.0, 0.36, puddle);

  vec3 Nbase = safeNorm(vec3((mapN.x * 2.0 - 1.0) * 0.52, 1.0, (mapN.y * 2.0 - 1.0) * 0.52));
  // Standing water flattens concrete grain so puddles read as mirrors
  vec3 N = safeNorm(mix(Nbase, vec3(0.0, 1.0, 0.0), puddle * 0.92));

  // Animated concentric raindrop ripples across puddles (distance-faded to prevent far aliasing)
  float camDist = length(vPosW - uCamPos);
  float ripFade = smoothstep(28.0, 5.0, camDist);
  if (uRainStrength > 0.01 && ripFade > 0.01) {
    vec2 g1 = rainRippleGrad(vPosW.xz, uTime, 0.72, 0.72, 11.7);
    vec2 g2 = rainRippleGrad(vPosW.xz + vec2(3.7, -1.9), uTime, 1.32, 0.95, 43.1);
    vec2 rip = (g1 * 0.80 + g2 * 0.48) * uRainStrength * ripFade * mix(0.022, 0.145, puddle);
    N = safeNorm(vec3(N.x + rip.x, 1.0, N.z + rip.y));
  }

  vec3 V = safeNorm(uCamPos - vPosW);
  float NdotV = max(dot(N, V), 1e-4);

  // Crisp analytical contact shadows under central pedestal & 4 Titan Arm mounts
  float cShadow = 1.0;
  float rPed = length(vPosW.xz);
  cShadow *= mix(0.16, 1.0, smoothstep(1.85, 3.15, rPed));
  for (int i = 0; i < 4; i++) {
    float ang = float(i) * 1.5707963 + 0.7853981;
    vec2 baseXZ = vec2(cos(ang), sin(ang)) * 4.8;
    float dArm = length(vPosW.xz - baseXZ);
    cShadow *= mix(0.18, 1.0, smoothstep(0.68, 1.78, dArm));
  }
  cShadow *= mix(0.42, 1.0, smoothstep(14.5, 11.2, abs(vPosW.x)));

  // Soft 9-tap directional shadow map
  float shadow = sampleShadowPCF(uShadowMap, uLightVP, vPosW, vec3(0.0, 1.0, 0.0), uLightDir, uShadowRes, 0.85) * cShadow;

  // Direct GGX lighting
  vec3 Lo = evalDirectGGX(N, V, uLightDir, uKeyCol, albedo, metal, roughness, puddle * 0.48) * shadow;
  for (int i = 0; i < 3; i++) {
    vec3 toL = uPtPos[i] - vPosW;
    float dist = length(toL);
    if (dist < uPtRad[i]) {
      vec3 L = toL / max(dist, 1e-4);
      vec3 pCol = uPtCol[i] * pointAtten(dist, uPtRad[i]);
      Lo += evalDirectGGX(N, V, L, pCol, albedo, metal, roughness, puddle * 0.56);
    }
  }

  // Exact projective planar reflection sampling with ripple distortion + HDR-clamped roughness blur
  vec2 reflUv = vReflClip.xy / max(vReflClip.w, 1e-4) * 0.5 + 0.5;
  vec2 rippleDist = N.xz * mix(0.018, 0.056, puddle);
  vec2 uvR = clamp(reflUv + rippleDist, vec2(0.002), vec2(0.998));

  float blurRad = mix(0.0018, 0.015, roughness * roughness);
  vec3 reflCol = min(texture(uReflTex, uvR).rgb, vec3(5.0)) * 0.24;
  reflCol += min(texture(uReflTex, clamp(uvR + vec2( blurRad,  0.0), 0.002, 0.998)).rgb, vec3(5.0)) * 0.115;
  reflCol += min(texture(uReflTex, clamp(uvR + vec2(-blurRad,  0.0), 0.002, 0.998)).rgb, vec3(5.0)) * 0.115;
  reflCol += min(texture(uReflTex, clamp(uvR + vec2( 0.0,  blurRad * 1.4), 0.002, 0.998)).rgb, vec3(5.0)) * 0.105;
  reflCol += min(texture(uReflTex, clamp(uvR + vec2( 0.0, -blurRad * 1.4), 0.002, 0.998)).rgb, vec3(5.0)) * 0.105;
  reflCol += min(texture(uReflTex, clamp(uvR + vec2( blurRad * 0.7,  blurRad * 0.9), 0.002, 0.998)).rgb, vec3(5.0)) * 0.08;
  reflCol += min(texture(uReflTex, clamp(uvR + vec2(-blurRad * 0.7,  blurRad * 0.9), 0.002, 0.998)).rgb, vec3(5.0)) * 0.08;
  reflCol += min(texture(uReflTex, clamp(uvR + vec2( blurRad * 0.7, -blurRad * 0.9), 0.002, 0.998)).rgb, vec3(5.0)) * 0.08;
  reflCol += min(texture(uReflTex, clamp(uvR + vec2(-blurRad * 0.7, -blurRad * 0.9), 0.002, 0.998)).rgb, vec3(5.0)) * 0.08;

  // Guard against any out-of-frustum edge fade by blending gracefully into analytical env
  vec3 R = reflect(-V, N);
  vec3 envFallback = evalHangarEnv(R, roughness, uSkyZenith, uSkyHorizon, uGroundCol, uKeyCol, uLightDir);
  float uvValid = smoothstep(0.0, 0.14, min(min(reflUv.x, 1.0 - reflUv.x), min(reflUv.y, 1.0 - reflUv.y)));
  reflCol = mix(envFallback, reflCol, uvValid);

  // Smooth perimeter attenuation eliminates bright cloud-reflection patches at floor corners
  float floorRadFade = 1.0 - smoothstep(10.5, 17.5, length(vPosW.xz));

  // Schlick Fresnel energy conservation (wet mirror puddles pop darkly against matte concrete)
  vec3 F0 = mix(mix(vec3(0.026), vec3(0.064), puddle), albedo, metal);
  vec3 fres = F_SchlickRough(NdotV, F0, roughness * 0.78);
  float reflBoost = mix(0.32, 1.38 * mix(0.35, 1.0, floorRadFade), puddle);
  vec3 kD = (1.0 - fres) * (1.0 - metal);

  vec3 irr = evalHangarEnv(N, 0.92, uSkyZenith, uSkyHorizon, uGroundCol, uKeyCol * 0.42, uLightDir);
  vec3 ambient = kD * albedo * irr * 0.42 * ao * cShadow;

  // Core reflection pool specular streak on wet floor + subtle opposing cyan orbital bounce
  vec3 toCore = safeNorm(uCorePos - vPosW);
  float coreStreak = pow(max(dot(R, toCore), 0.0), mix(16.0, 96.0, puddle));
  vec3 coreGlint = uCoreCol * coreStreak * (0.28 + 0.52 * uCoreSurge) * mix(0.22, 1.0, puddle);
  float bayRefl = pow(max(dot(R, safeNorm(vec3(0.0, 0.16, -0.98))), 0.0), 12.0) * puddle * floorRadFade;
  vec3 bayStreak = vec3(0.14, 0.48, 0.86) * bayRefl * 0.36;

  vec3 color = ambient + Lo + fres * reflCol * reflBoost * mix(0.75, 1.0, cShadow) + coreGlint + bayStreak;
  color = applyFog(color, vPosW, uCamPos, uFogCol, uFogDensity, uCorePos, uCoreCol, uCoreSurge);

  fragColor = vec4(max(color, vec3(0.0)), 1.0);
}
`;

// ---------------------------------------------------------------------------
// 6. BACKLIT SUBSURFACE SCATTERING (SSS): XPBD hazard cloth & magnetic core shell
// ---------------------------------------------------------------------------
export const SSS_VERT = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec2 aUv;

uniform mat4 uVP;
uniform mat4 uModel;
uniform mat3 uNormalMat;

out vec3 vPosW;
out vec3 vNormW;
out vec2 vUv;

void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vPosW = wp.xyz;
  vNormW = uNormalMat * aNorm;
  vUv = aUv;
  gl_Position = uVP * wp;
}
`;

export const SSS_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec3 vPosW;
in vec3 vNormW;
in vec2 vUv;
out vec4 fragColor;

uniform float uTime;
uniform int uSssMode; // 0 = XPBD hazard cloth, 1 = magnetic core containment shell
uniform vec3 uCamPos;
uniform vec3 uLightDir;
uniform vec3 uKeyCol;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uGroundCol;
uniform vec3 uFogCol;
uniform float uFogDensity;

uniform vec3 uCorePos;
uniform vec3 uCoreCol;
uniform float uCoreSurge;
uniform vec3 uTint;

uniform sampler2D uShadowMap;
uniform mat4 uLightVP;
uniform float uShadowRes;

uniform sampler2D uTexFabAlb;
uniform sampler2D uTexFabNrm;
uniform sampler2D uTexFabRgh;
uniform float uClipY;

${COMMON_GLSL}

void main() {
  if (uClipY > -100.0 && vPosW.y < uClipY) discard;

  vec3 Ngeom = safeNorm(vNormW);
  if (!gl_FrontFacing) Ngeom = -Ngeom;
  vec3 V = safeNorm(uCamPos - vPosW);

  if (uSssMode == 1) {
    // Magnetic core containment shell — ionized plasma lattice + Fresnel rim SSS (zero white blowout)
    float NdotV = max(dot(Ngeom, V), 0.0);
    float fres = pow(clamp(1.0 - NdotV, 0.0, 1.0), 2.8);

    // Spherical latitude/azimuth magnetic field filaments
    float theta = atan(Ngeom.z, Ngeom.x);
    float phi = acos(clamp(Ngeom.y, -1.0, 1.0));
    float hex1 = sin(theta * 14.0 + uTime * 2.2) * sin(phi * 12.0 - uTime * 1.4);
    float bands = smoothstep(0.74, 0.98, abs(sin(phi * 14.0 - uTime * (1.8 + 4.5 * uCoreSurge))));
    float arcs = smoothstep(0.68, 0.98, hex1) * 0.55 + bands * 0.78;

    float pulse = 0.88 + 0.12 * sin(uTime * (3.2 + 8.0 * uCoreSurge));
    vec3 rimCol = mix(uCoreCol, vec3(0.24, 0.86, 1.0), 0.62);
    vec3 shellCol = mix(uCoreCol * 0.85, rimCol, fres) * (0.48 + 0.95 * uCoreSurge) * pulse;
    vec3 col = shellCol * (fres * 1.55 + arcs * 0.82 + 0.04);
    float alpha = clamp(fres * 0.62 + arcs * 0.28 + 0.03 + uCoreSurge * 0.08, 0.0, 0.78);
    fragColor = vec4(col, alpha);
    return;
  }

  // Mode 0: Suspended XPBD technical hazard fabric with backlit SSS
  vec4 fAlb = texture(uTexFabAlb, vUv);
  vec4 fRgh = texture(uTexFabRgh, vUv);
  vec3 mapN = texture(uTexFabNrm, vUv).xyz;

  vec3 albedo = srgbToLinear(fAlb.rgb) * uTint;
  float translucency = fAlb.a;
  float roughness = clamp(fRgh.r, 0.58, 0.92);
  float ao = clamp(fRgh.b, 0.55, 1.0);
  vec3 N = perturbNormal(Ngeom, vPosW, vUv, mapN, 0.85);
  float NdotV = max(dot(N, V), 1e-4);

  float shadow = sampleShadowPCF(uShadowMap, uLightVP, vPosW, Ngeom, uLightDir, uShadowRes, 1.0);

  // Wrap diffuse for soft woven cloth shading
  float wrapKey = clamp((dot(N, uLightDir) + 0.42) / 1.42, 0.0, 1.0);
  vec3 keyDiff = albedo * uKeyCol * wrapKey * INV_PI * (0.45 + 0.55 * shadow);

  // Backlit transmission SSS from directional skylight
  float backKey = pow(clamp(dot(V, -uLightDir), 0.0, 1.0), 2.6);
  vec3 sssKey = albedo * uKeyCol * backKey * translucency * 1.35;

  // Backlit transmission SSS from the Magnetic Fusion Core!
  vec3 toCore = uCorePos - vPosW;
  float cDist = length(toCore);
  vec3 cDir = toCore / max(cDist, 1e-4);
  float cAtt = pointAtten(cDist, 24.0);
  float wrapCore = clamp((dot(N, cDir) + 0.48) / 1.48, 0.0, 1.0);
  float backCore = pow(clamp(dot(V, -cDir) + 0.28, 0.0, 1.0), 2.0);
  vec3 sssCore = albedo * uCoreCol * cAtt * (wrapCore * 1.45 + backCore * translucency * 5.2) * (1.2 + 2.0 * uCoreSurge);

  // Subtle fabric fuzz sheen + faint warning-stripe backlit luminance
  float sheen = pow(clamp(1.0 - NdotV, 0.0, 1.0), 3.4) * 0.28;
  vec3 warnGlow = albedo * translucency * (0.08 + 0.16 * uCoreSurge);
  vec3 irr = evalHangarEnv(N, 0.92, uSkyZenith, uSkyHorizon, uGroundCol, uKeyCol * 0.35, uLightDir);
  vec3 col = (albedo * irr * 0.38 + keyDiff + sssKey + sssCore) * ao + (albedo + uCoreCol * 0.2) * sheen + warnGlow;
  col = applyFog(col, vPosW, uCamPos, uFogCol, uFogDensity, uCorePos, uCoreCol, uCoreSurge);

  fragColor = vec4(max(col, vec3(0.0)), 1.0);
}
`;

// ---------------------------------------------------------------------------
// 7. 4-SLOT RING-BUFFERED INSTANCED SWARM (32 B/inst XL WASM32 SIMD128)
//    aInstQuat = [qx, qy, qz, qw], aInstPosScale = [tx, ty, tz, scale]
// ---------------------------------------------------------------------------
export const SWARM_VERT = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec4 aInstQuat;
layout(location = 4) in vec4 aInstPosScale;

uniform mat4 uVP;
uniform vec3 uCorePos;

out vec3 vPosW;
out vec3 vNormW;
out float vIdHash;
out float vCoreProx;

vec3 quatRotate(vec4 q, vec3 v) {
  vec3 t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}

void main() {
  float s = max(aInstPosScale.w, 0.001);
  vec4 q = aInstQuat;
  float qlen2 = dot(q, q);
  q = qlen2 > 1e-8 ? q * inversesqrt(qlen2) : vec4(0.0, 0.0, 0.0, 1.0);

  vec3 localP = aPos * s;
  vec3 wp = quatRotate(q, localP) + aInstPosScale.xyz;
  vPosW = wp;
  vNormW = quatRotate(q, aNorm);
  vIdHash = fract(sin(float(gl_InstanceID) * 12.9898) * 43758.5453);
  vCoreProx = exp(-length(aInstPosScale.xyz - uCorePos) * 0.28);
  gl_Position = uVP * vec4(wp, 1.0);
}
`;

export const SWARM_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec3 vPosW;
in vec3 vNormW;
in float vIdHash;
in float vCoreProx;
out vec4 fragColor;

uniform vec3 uCamPos;
uniform vec3 uLightDir;
uniform vec3 uKeyCol;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uGroundCol;
uniform vec3 uFogCol;
uniform float uFogDensity;
uniform vec3 uCorePos;
uniform vec3 uCoreCol;
uniform float uCoreSurge;
uniform float uClipY;

${COMMON_GLSL}

void main() {
  if (uClipY > -100.0 && vPosW.y < uClipY) discard;

  vec3 N = safeNorm(vNormW);
  vec3 V = safeNorm(uCamPos - vPosW);
  vec3 R = reflect(-V, N);
  float NdotV = max(dot(N, V), 1e-4);

  vec3 dNdx = dFdx(N);
  vec3 dNdy = dFdy(N);
  float nrmVar = clamp(dot(dNdx, dNdx) + dot(dNdy, dNdy), 0.0, 0.35);
  float sRough = sqrt(clamp(0.18 * 0.18 + nrmVar * 0.70, 0.05, 0.72));

  // Dark anodized titanium drone hull — never matte confetti!
  vec3 hull = mix(vec3(0.055, 0.068, 0.088), vec3(0.14, 0.16, 0.20), vIdHash);
  vec3 Lo = evalDirectGGX(N, V, uLightDir, uKeyCol * 0.95, hull, 0.94, sRough, 0.24);

  vec3 env = evalHangarEnv(R, sRough, uSkyZenith, uSkyHorizon, uGroundCol, uKeyCol * 0.72, uLightDir);
  vec3 fres = F_SchlickRough(NdotV, hull, sRough);

  // Tight sparkling ember / ionized cyan thruster glow concentrated near rim & core
  float sparkMask = smoothstep(0.55, 0.98, fract(vIdHash * 7.31));
  vec3 accent = vIdHash > 0.32 ? uCoreCol : vec3(0.16, 0.84, 1.0);
  float rim = pow(clamp(1.0 - NdotV, 0.0, 1.0), 3.0);
  vec3 emit = accent * (0.18 + 1.35 * vCoreProx + 1.15 * uCoreSurge) * (0.25 + 1.45 * sparkMask) * (0.28 + 1.65 * rim);

  // Keep camera corridor clean even if a stray drone passes close
  float camClear = smoothstep(1.2, 3.2, length(vPosW - uCamPos));
  vec3 col = (fres * env * 0.65 + Lo + emit) * mix(0.25, 1.0, camClear);
  col = applyFog(col, vPosW, uCamPos, uFogCol, uFogDensity, uCorePos, uCoreCol, uCoreSurge);

  fragColor = vec4(max(col, vec3(0.0)), 1.0);
}
`;

// ---------------------------------------------------------------------------
// 8. PARTICLES (sparks / cryo steam / slanted hangar rain streaks)
//    Stride 8 floats/instance: [x,y,z,size,r,g,b,alpha]
// ---------------------------------------------------------------------------
export const PARTICLE_VERT = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec4 aPosSize;
layout(location = 1) in vec4 aColorAlpha;

uniform mat4 uVP;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform int uMode; // 0 = spark, 1 = steam, 2 = rain streak

out vec2 vQuadUv;
out vec4 vColor;

void main() {
  const vec2 corners[6] = vec2[6](
    vec2(-1.0, -1.0), vec2( 1.0, -1.0), vec2( 1.0,  1.0),
    vec2(-1.0, -1.0), vec2( 1.0,  1.0), vec2(-1.0,  1.0)
  );
  vec2 c = corners[gl_VertexID];
  vQuadUv = c * 0.5 + 0.5;
  vColor = aColorAlpha;

  float sz = max(aPosSize.w, 0.002);
  vec3 right = uCamRight;
  vec3 up = uCamUp;

  vec3 offset;
  if (uMode == 2) {
    // Vertical slanted rain streak
    vec3 rainUp = normalize(vec3(0.06, 1.0, 0.03));
    offset = right * c.x * (sz * 0.14) + rainUp * c.y * (sz * 3.8);
  } else if (uMode == 0) {
    // Elongated incandescent welding / surge spark streak
    offset = right * c.x * (sz * 0.42) + up * c.y * (sz * 2.55);
  } else {
    offset = right * c.x * sz + up * c.y * sz;
  }

  gl_Position = uVP * vec4(aPosSize.xyz + offset, 1.0);
}
`;

export const PARTICLE_FRAG = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
in vec2 vQuadUv;
in vec4 vColor;
out vec4 fragColor;

uniform int uMode;

void main() {
  vec2 p = vQuadUv * 2.0 - 1.0;
  float r = length(p);
  if (uMode == 0) {
    // Incandescent elliptical spark streak + tight bloom halo
    float d2 = p.x * p.x * 1.8 + p.y * p.y * 0.9;
    if (d2 > 1.0) discard;
    float core = exp(-d2 * 10.5);
    float halo = exp(-d2 * 3.0) * 0.48;
    fragColor = vec4(vColor.rgb * (core * 3.6 + halo), (core + halo) * vColor.a);
  } else if (uMode == 1) {
    // Soft cryo-steam puff
    if (r > 1.0) discard;
    float puff = pow(max(1.0 - r * r, 0.0), 2.2);
    fragColor = vec4(vColor.rgb, puff * vColor.a * 0.42);
  } else {
    // Translucent metallic rain streak
    float sx = exp(-p.x * p.x * 8.0);
    float sy = 1.0 - smoothstep(0.0, 1.0, abs(p.y));
    float a = sx * sy * vColor.a * 0.48;
    if (a < 0.005) discard;
    fragColor = vec4(vColor.rgb, a);
  }
}
`;

// ---------------------------------------------------------------------------
// 9. SE(3) X-RAY WIREFRAME OVERLAY
// ---------------------------------------------------------------------------
export const XRAY_VERT = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aCol;
uniform mat4 uVP;
out vec4 vCol;
void main() {
  vCol = aCol;
  gl_Position = uVP * vec4(aPos, 1.0);
  gl_Position.z -= 0.0005 * gl_Position.w;
}
`;

export const XRAY_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec4 vCol;
out vec4 fragColor;
void main() {
  fragColor = vec4(vCol.rgb * 2.15, clamp(vCol.a, 0.0, 1.0));
}
`;

// ---------------------------------------------------------------------------
// 10. POST-FX: HALF-RES SSAO + BILATERAL BLUR
// ---------------------------------------------------------------------------
export const SSAO_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uDepthTex;
uniform mat4 uInvProj;
uniform mat4 uProj;
uniform vec2 uInvRes;

${COMMON_GLSL}

vec3 viewPosFromDepth(vec2 uv, float d) {
  vec4 clip = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec4 vp = uInvProj * clip;
  return vp.xyz / max(vp.w, 1e-5);
}

void main() {
  float d = texture(uDepthTex, vUv).r;
  if (d >= 0.9999) {
    fragColor = vec4(1.0);
    return;
  }
  vec3 P = viewPosFromDepth(vUv, d);

  // Reconstruct view-space normal from depth derivatives
  vec3 px = viewPosFromDepth(vUv + vec2(uInvRes.x, 0.0), texture(uDepthTex, vUv + vec2(uInvRes.x, 0.0)).r);
  vec3 py = viewPosFromDepth(vUv + vec2(0.0, uInvRes.y), texture(uDepthTex, vUv + vec2(0.0, uInvRes.y)).r);
  vec3 N = safeNorm(cross(px - P, py - P));
  if (dot(N, P) > 0.0) N = -N;

  float radius = 0.85;
  float ang = hash12(gl_FragCoord.xy) * 6.2831853;
  float ca = cos(ang);
  float sa = sin(ang);
  mat2 rot = mat2(ca, -sa, sa, ca);

  const vec3 kernel[12] = vec3[12](
    vec3( 0.538,  0.185, 0.431), vec3( 0.137,  0.248, 0.443),
    vec3( 0.337,  0.567, 0.005), vec3(-0.699, -0.045, 0.001),
    vec3( 0.068, -0.159, 0.854), vec3( 0.056,  0.006, 0.184),
    vec3(-0.014,  0.140, 0.045), vec3( 0.010, -0.192, 0.564),
    vec3(-0.657, -0.321, 0.241), vec3( 0.292, -0.135, 0.614),
    vec3(-0.357, -0.530, 0.435), vec3(-0.552,  0.300, 0.399)
  );

  float occ = 0.0;
  for (int i = 0; i < 12; i++) {
    vec3 k = kernel[i];
    k.xy = rot * k.xy;
    if (dot(k, N) < 0.0) k = -k;
    vec3 sampP = P + k * radius;
    vec4 sc = uProj * vec4(sampP, 1.0);
    vec2 suv = sc.xy / max(sc.w, 1e-5) * 0.5 + 0.5;
    if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;
    float sd = texture(uDepthTex, suv).r;
    vec3 realP = viewPosFromDepth(suv, sd);
    float dz = realP.z - sampP.z;
    float range = smoothstep(0.0, 1.0, radius / max(abs(P.z - realP.z), 0.001));
    occ += (dz > 0.03 ? 1.0 : 0.0) * range;
  }

  float ao = clamp(1.0 - (occ / 12.0) * 1.15, 0.22, 1.0);
  fragColor = vec4(ao, ao, ao, 1.0);
}
`;

export const SSAO_BLUR_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uAoTex;
uniform sampler2D uDepthTex;
uniform vec2 uDir;

void main() {
  float centerD = texture(uDepthTex, vUv).r;
  float sum = 0.0;
  float wsum = 0.0;
  for (int i = -2; i <= 2; i++) {
    vec2 suv = clamp(vUv + uDir * float(i), 0.0, 1.0);
    float sd = texture(uDepthTex, suv).r;
    float wDepth = exp(-abs(sd - centerD) * 420.0);
    float wGauss = exp(-float(i * i) * 0.35);
    float w = wDepth * wGauss;
    sum += texture(uAoTex, suv).r * w;
    wsum += w;
  }
  float ao = sum / max(wsum, 1e-4);
  fragColor = vec4(ao, ao, ao, 1.0);
}
`;

// ---------------------------------------------------------------------------
// 11. POST-FX: 32-STEP JITTERED VOLUMETRIC GOD-RAYS (Mie + Shadow Map)
// ---------------------------------------------------------------------------
export const GODRAYS_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uDepthTex;
uniform sampler2D uShadowMap;
uniform mat4 uInvVP;
uniform mat4 uLightVP;
uniform vec3 uCamPos;
uniform vec3 uLightDir;
uniform vec3 uKeyCol;
uniform vec3 uCorePos;
uniform vec3 uCoreCol;
uniform float uCoreSurge;
uniform float uVolStrength;
uniform float uTime;

${COMMON_GLSL}

void main() {
  float d = texture(uDepthTex, vUv).r;
  vec4 wFar = uInvVP * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec3 worldEnd = wFar.xyz / max(wFar.w, 1e-5);
  vec3 ray = worldEnd - uCamPos;
  float rayLen = min(length(ray), 34.0);
  vec3 rd = safeNorm(ray);

  // Interleaved gradient noise jitter breaks step banding completely
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)) + uTime * 0.17));

  // Henyey-Greenstein Mie forward-scattering phase function (tight dramatic shafts)
  float g = 0.72;
  float cosTheta = dot(rd, uLightDir);
  float phase = (1.0 - g * g) / max(4.0 * PI * pow(max(1.0 + g * g - 2.0 * g * cosTheta, 0.001), 1.5), 1e-4);
  phase = clamp(phase, 0.06, 1.35);

  const int STEPS = 32;
  float stepLen = rayLen / float(STEPS);
  vec3 accum = vec3(0.0);

  for (int i = 0; i < STEPS; i++) {
    float t = (float(i) + jitter) * stepLen;
    vec3 p = uCamPos + rd * t;

    // Directional skylight shaft shadowed by hangar roof ribs via 2048x2048 shadow map
    vec4 ls = uLightVP * vec4(p, 1.0);
    float vis = 0.0;
    if (ls.w > 0.0) {
      vec3 sp = ls.xyz / ls.w * 0.5 + 0.5;
      if (sp.x > 0.0 && sp.x < 1.0 && sp.y > 0.0 && sp.y < 1.0 && sp.z > 0.0 && sp.z < 1.0) {
        float sd = texture(uShadowMap, sp.xy).r;
        vis = (sp.z <= sd + 0.0025) ? 1.0 : 0.0;
      }
    }

    // Focus dust mist in upper-mid cathedral beams while keeping floor blacks deep obsidian
    float hDens = exp(-max(p.y - 2.2, 0.0) * 0.14) * smoothstep(0.6, 2.8, p.y);
    float roomMask = smoothstep(18.0, 10.5, abs(p.x)) * smoothstep(22.0, 14.0, abs(p.z));
    accum += uKeyCol * vis * hDens * roomMask * phase * 0.0042 * stepLen;

    // Tight volumetric halo around the magnetic fusion core
    vec3 toCore = p - uCorePos;
    float cDist2 = dot(toCore, toCore);
    accum += uCoreCol * exp(-cDist2 * 0.34) * (0.0065 + 0.018 * uCoreSurge) * stepLen;
  }

  fragColor = vec4(min(max(accum * uVolStrength, vec3(0.0)), vec3(0.68)), 1.0);
}
`;

// ---------------------------------------------------------------------------
// 12. POST-FX: DUAL-KAWASE HDR BLOOM + ANAMORPHIC STREAK
// ---------------------------------------------------------------------------
export const BRIGHT_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform float uThreshold;
uniform float uKnee;

void main() {
  vec3 c = texture(uTex, vUv).rgb;
  // Soft guard against NaN/Inf spikes
  c = min(max(c, vec3(0.0)), vec3(32.0));
  float luma = max(c.r, max(c.g, c.b));
  float soft = clamp(luma - uThreshold + uKnee, 0.0, 2.0 * uKnee);
  soft = (soft * soft) / max(4.0 * uKnee, 1e-4);
  float contrib = max(soft, luma - uThreshold) / max(luma, 1e-4);
  fragColor = vec4(c * contrib, 1.0);
}
`;

export const KAWASE_DOWN_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
uniform vec2 uHalfPixel;
void main() {
  vec3 sum = texture(uTex, vUv).rgb * 4.0;
  sum += texture(uTex, vUv - uHalfPixel).rgb;
  sum += texture(uTex, vUv + uHalfPixel).rgb;
  sum += texture(uTex, vUv + vec2(uHalfPixel.x, -uHalfPixel.y)).rgb;
  sum += texture(uTex, vUv - vec2(uHalfPixel.x, -uHalfPixel.y)).rgb;
  fragColor = vec4(sum * 0.125, 1.0);
}
`;

export const KAWASE_UP_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
uniform vec2 uHalfPixel;
void main() {
  vec2 hp = uHalfPixel;
  vec3 sum = vec3(0.0);
  sum += texture(uTex, vUv + vec2(-hp.x * 2.0, 0.0)).rgb;
  sum += texture(uTex, vUv + vec2(-hp.x,  hp.y)).rgb * 2.0;
  sum += texture(uTex, vUv + vec2(0.0,  hp.y * 2.0)).rgb;
  sum += texture(uTex, vUv + vec2( hp.x,  hp.y)).rgb * 2.0;
  sum += texture(uTex, vUv + vec2( hp.x * 2.0, 0.0)).rgb;
  sum += texture(uTex, vUv + vec2( hp.x, -hp.y)).rgb * 2.0;
  sum += texture(uTex, vUv + vec2(0.0, -hp.y * 2.0)).rgb;
  sum += texture(uTex, vUv + vec2(-hp.x, -hp.y)).rgb * 2.0;
  fragColor = vec4(sum * (1.0 / 12.0), 1.0);
}
`;

export const ANAMORPHIC_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
uniform vec2 uInvRes;
void main() {
  vec3 sum = vec3(0.0);
  const float w[5] = float[5](0.24, 0.19, 0.12, 0.05, 0.02);
  sum += texture(uTex, vUv).rgb * w[0];
  for (int i = 1; i < 5; i++) {
    vec2 ofs = vec2(uInvRes.x * float(i) * 5.2, 0.0);
    sum += texture(uTex, clamp(vUv + ofs, 0.0, 1.0)).rgb * w[i];
    sum += texture(uTex, clamp(vUv - ofs, 0.0, 1.0)).rgb * w[i];
  }
  fragColor = vec4(sum * vec3(0.72, 0.88, 1.28), 1.0);
}
`;

// ---------------------------------------------------------------------------
// 13. FINAL COMPOSITE: SSAO + GOD-RAYS + BLOOM + BOKEH DoF + CA + ACES + GRAIN
// ---------------------------------------------------------------------------
export const COMPOSITE_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSceneTex;
uniform sampler2D uDepthTex;
uniform sampler2D uAoTex;
uniform sampler2D uVolTex;
uniform sampler2D uBloomTex;
uniform sampler2D uStreakTex;

uniform vec2 uInvRes;
uniform float uTime;
uniform float uExposure;
uniform float uBloomStr;
uniform float uStreakStr;
uniform float uAoEnabled;
uniform float uVolEnabled;
uniform float uDofEnabled;
uniform float uFocusDist;
uniform float uNear;
uniform float uFar;
uniform float uVignette;
uniform float uCA;
uniform vec3 uGradeTint;

${COMMON_GLSL}

float linearizeDepth(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / max(uFar + uNear - z * (uFar - uNear), 1e-4);
}

// Stephen Hill ACES Filmic RRT+ODT fit (cleaner highlights & shadow contrast)
vec3 acesHill(vec3 color) {
  const mat3 ACESInputMat = mat3(
    0.59719, 0.07600, 0.02840,
    0.35458, 0.90834, 0.13383,
    0.04823, 0.01566, 0.83777
  );
  const mat3 ACESOutputMat = mat3(
     1.60475, -0.10208, -0.00327,
    -0.53108,  1.10813, -0.07276,
    -0.07367, -0.00605,  1.07602
  );
  color = ACESInputMat * max(color, vec3(0.0));
  vec3 a = color * (color + 0.0245786) - 0.000090537;
  vec3 b = color * (0.983729 * color + 0.4329510) + 0.238081;
  color = a / max(b, vec3(1e-5));
  return clamp(ACESOutputMat * color, 0.0, 1.0);
}

void main() {
  // Subtle lens chromatic aberration toward screen edges
  vec2 centered = vUv - 0.5;
  float edge2 = dot(centered, centered);
  vec2 caOfs = centered * uCA * (0.4 + edge2 * 4.2);

  vec3 scene;
  scene.r = texture(uSceneTex, clamp(vUv + caOfs, 0.0, 1.0)).r;
  scene.g = texture(uSceneTex, vUv).g;
  scene.b = texture(uSceneTex, clamp(vUv - caOfs, 0.0, 1.0)).b;

  // Very subtle depth-aware Bokeh DoF so far background softens gently while hero armor stays razor sharp
  if (uDofEnabled > 0.5) {
    float linD = linearizeDepth(texture(uDepthTex, vUv).r);
    float coc = clamp((abs(linD - uFocusDist) - 6.5) / 28.0, 0.0, 1.0);
    if (coc > 0.04) {
      float r = coc * 2.4;
      vec3 acc = scene * 0.28;
      acc += texture(uSceneTex, clamp(vUv + uInvRes * vec2( r,  0.5 * r), 0.0, 1.0)).rgb * 0.12;
      acc += texture(uSceneTex, clamp(vUv + uInvRes * vec2(-r, -0.5 * r), 0.0, 1.0)).rgb * 0.12;
      acc += texture(uSceneTex, clamp(vUv + uInvRes * vec2(-0.5 * r,  r), 0.0, 1.0)).rgb * 0.12;
      acc += texture(uSceneTex, clamp(vUv + uInvRes * vec2( 0.5 * r, -r), 0.0, 1.0)).rgb * 0.12;
      acc += texture(uSceneTex, clamp(vUv + uInvRes * vec2( r * 0.8, -r * 0.8), 0.0, 1.0)).rgb * 0.12;
      acc += texture(uSceneTex, clamp(vUv + uInvRes * vec2(-r * 0.8,  r * 0.8), 0.0, 1.0)).rgb * 0.12;
      scene = mix(scene, acc, coc * 0.65);
    }
  }

  // Apply bilateral-blurred SSAO subtly (never crushing emissive glow)
  if (uAoEnabled > 0.5) {
    float ao = texture(uAoTex, vUv).r;
    float luma = dot(scene, vec3(0.2126, 0.7152, 0.0722));
    float emitProtect = smoothstep(0.5, 2.2, luma);
    scene *= mix(mix(0.46, 1.0, ao), 1.0, emitProtect);
  }

  // Add volumetric god-rays + Dual-Kawase HDR bloom + subtle anamorphic flare streak
  vec3 vol = (uVolEnabled > 0.5) ? texture(uVolTex, vUv).rgb : vec3(0.0);
  vec3 bloom = texture(uBloomTex, vUv).rgb * uBloomStr;
  vec3 streak = texture(uStreakTex, vUv).rgb * uStreakStr;

  vec3 hdr = (scene + vol + bloom + streak) * uExposure * uGradeTint;

  // ACES Filmic Tone Mapping
  vec3 mapped = acesHill(hdr);
  // Subtle cinema black anchor so dark steel & wet basalt stay velvety obsidian
  mapped = pow(max(mapped, vec3(0.0)), vec3(1.06));

  // Cinema vignette
  float vig = 1.0 - edge2 * uVignette * 2.15;
  mapped *= clamp(vig, 0.42, 1.0);

  // Subtle linear -> sRGB
  vec3 srgb = pow(max(mapped, vec3(0.0)), vec3(1.0 / 2.2));

  // Micro film grain (breaks 8-bit sky/fog gradient banding)
  float grain = (hash12(gl_FragCoord.xy + fract(uTime * 11.3) * 197.0) - 0.5) * 0.009;
  srgb = clamp(srgb + grain, 0.0, 1.0);

  fragColor = vec4(srgb, 1.0);
}
`;
