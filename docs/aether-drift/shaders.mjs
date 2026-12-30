// AETHER DRIFT · SE(3) Orbital Interceptor — GLSL ES 3.00 Cinema Shader Library
// Zero external dependencies. Every exported shader begins with `#version 300 es`.

export const SKY_VERT = /* glsl */ `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  const vec2 p[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
  gl_Position = vec4(p[gl_VertexID], 0.9999, 1.0);
  vUv = p[gl_VertexID] * 0.5 + 0.5;
}
`;

export const SKY_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform mat4 uInvVP;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform float uTime;
uniform float uBossFactor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise2(vec2 p) {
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
  mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * noise2(p);
    p = m * p * 2.04;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec4 clip = vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec4 world = uInvVP * clip;
  vec3 rd = normalize(world.xyz / max(world.w, 1e-4) - uCamPos);

  // Crisp deep-space gradient + subtle nebula band
  float neb = fbm(rd.xy * 3.8 + vec2(uTime * 0.004, 1.7));
  vec3 spaceCol = mix(vec3(0.003, 0.006, 0.016), vec3(0.012, 0.025, 0.062), pow(max(neb, 0.0), 2.0));
  spaceCol = mix(spaceCol, vec3(0.065, 0.012, 0.028), uBossFactor * 0.5);

  // Crisp procedural starfield
  vec2 starUv = rd.xy / (abs(rd.z) + 0.38) * 165.0;
  vec2 sc = floor(starUv);
  float sh = hash21(sc);
  if (sh > 0.991) {
    vec2 sf = fract(starUv) - 0.5;
    float d = length(sf);
    float tw = 0.72 + 0.28 * sin(uTime * 3.2 + sh * 210.0);
    float b = smoothstep(0.24, 0.0, d) * tw;
    vec3 starTint = mix(vec3(0.75, 0.88, 1.0), vec3(1.0, 0.86, 0.68), fract(sh * 91.7));
    spaceCol += starTint * b * 2.3;
  }

  // Crisp solar disk & tight Rayleigh corona (no milky washout)
  float sunDot = max(dot(rd, normalize(uSunDir)), 0.0);
  vec3 sunCol = vec3(1.0, 0.86, 0.62) * (pow(sunDot, 360.0) * 10.0 + pow(sunDot, 52.0) * 0.38);
  spaceCol += sunCol;

  // Orbital Earth-from-LEO sphere resting below/ahead of the flight corridor
  vec3 eCenter = vec3(0.0, -76.0, -140.0);
  float eRad = 70.0;
  vec3 oc = -eCenter;
  float b = dot(oc, rd);
  float c = dot(oc, oc) - eRad * eRad;
  float disc = b * b - c;

  vec3 col = spaceCol;
  // Atmospheric halo shell even slightly outside planet surface
  float closestDist = length(oc - rd * min(max(-b, 0.0), 220.0));
  float limb = clamp((eRad + 6.5 - closestDist) / 6.5, 0.0, 1.0);
  vec3 atmoHalo = mix(vec3(0.08, 0.42, 0.96), vec3(0.85, 0.35, 0.20), uBossFactor * 0.35);
  col += atmoHalo * pow(limb, 3.2) * (0.45 + 0.95 * pow(sunDot, 2.0));

  if (disc > 0.0) {
    float tHit = -b - sqrt(disc);
    if (tHit > 0.0) {
      vec3 hit = rd * tHit;
      vec3 en = normalize(hit - eCenter);
      float ndl = max(dot(en, normalize(uSunDir)), 0.0);
      vec2 pUv = vec2(atan(en.x, en.z) * 1.45, en.y * 2.4) + vec2(uTime * 0.008, 0.0);
      float clouds = fbm(pUv * 2.8);
      float continents = smoothstep(0.47, 0.62, fbm(pUv * 1.55 + vec2(3.1, -1.2)));
      vec3 ocean = vec3(0.025, 0.14, 0.38);
      vec3 land = vec3(0.11, 0.18, 0.14);
      vec3 surf = mix(ocean, land, continents);
      surf = mix(surf, vec3(0.88, 0.93, 1.0), smoothstep(0.48, 0.78, clouds) * 0.78);
      // Night-side city lights cluster on continents near terminator
      float nightMask = smoothstep(0.14, -0.18, dot(en, normalize(uSunDir)));
      float city = smoothstep(0.76, 0.92, fbm(pUv * 14.0)) * continents * nightMask;
      float fres = pow(1.0 - max(dot(en, -rd), 0.0), 3.4);
      vec3 earthCol = surf * (0.04 + 1.15 * ndl) + vec3(1.0, 0.72, 0.32) * city * 1.35 + atmoHalo * fres * (0.35 + 1.15 * ndl);
      col = mix(col, earthCol, smoothstep(0.0, 0.5, sqrt(disc)));
    }
  }

  fragColor = vec4(max(col, vec3(0.0)), 1.0);
}
`;

export const PBR_VERT = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec2 aUv;

uniform mat4 uModel;
uniform mat4 uVP;

out vec3 vPosW;
out vec3 vNormW;
out vec2 vUv;

void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vPosW = wp.xyz;
  vNormW = normalize(mat3(uModel) * aNorm);
  vUv = aUv;
  gl_Position = uVP * wp;
}
`;

export const PBR_FRAG = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

in vec3 vPosW;
in vec3 vNormW;
in vec2 vUv;
out vec4 fragColor;

uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uTint;
uniform vec3 uEmissiveCol;
uniform float uEmissiveBoost;
uniform float uBossFactor;
uniform float uTime;
uniform int uOverrideEmissive; // 1 = pure emissive tint (bolts / gates / shield)
uniform float uAlpha;

uniform int uPtCount;
uniform vec3 uPtPos[6];
uniform vec3 uPtCol[6];
uniform float uPtRad[6];

const float PI = 3.14159265359;

float D_GGX(float ndh, float r) {
  float a = r * r;
  float a2 = a * a;
  float d = (ndh * ndh) * (a2 - 1.0) + 1.0;
  return a2 / max(PI * d * d, 1e-5);
}

float G_Schlick(float ndv, float ndl, float r) {
  float k = (r + 1.0);
  k = (k * k) * 0.125;
  float gv = ndv / max(ndv * (1.0 - k) + k, 1e-4);
  float gl = ndl / max(ndl * (1.0 - k) + k, 1e-4);
  return gv * gl;
}

vec3 F_Schlick(float cosT, vec3 F0) {
  return F0 + (1.0 - F0) * pow(clamp(1.0 - cosT, 0.0, 1.0), 5.0);
}

vec3 evalGGX(vec3 N, vec3 V, vec3 L, vec3 lCol, vec3 albedo, float metal, float rough) {
  float ndl = max(dot(N, L), 0.0);
  if (ndl <= 0.0) return vec3(0.0);
  float ndv = max(dot(N, V), 1e-4);
  vec3 H = normalize(V + L);
  float ndh = max(dot(N, H), 0.0);
  float hdv = max(dot(H, V), 0.0);
  vec3 F0 = mix(vec3(0.04), albedo, metal);
  vec3 F = F_Schlick(hdv, F0);
  float D = D_GGX(ndh, rough);
  float G = G_Schlick(ndv, ndl, rough);
  vec3 spec = (D * G * F) / max(4.0 * ndv * ndl, 1e-4);
  vec3 kD = (1.0 - F) * (1.0 - metal);
  return (kD * albedo / PI + spec) * lCol * ndl;
}

void main() {
  vec3 N = normalize(vNormW);
  vec3 V = normalize(uCamPos - vPosW);

  if (uOverrideEmissive == 1) {
    float rim = pow(1.0 - max(dot(N, V), 0.0), 1.8);
    vec3 glow = uEmissiveCol * (uEmissiveBoost * (0.65 + 0.9 * rim));
    fragColor = vec4(glow, uAlpha);
    return;
  }

  float matId = floor(vUv.x + 0.001);
  vec2 tuv = vec2(fract(vUv.x), vUv.y);
  // Subtle procedural panel seam micro-detail
  float panel = smoothstep(0.02, 0.07, min(min(tuv.x, 1.0 - tuv.x), min(tuv.y, 1.0 - tuv.y)));
  float seamDark = mix(0.68, 1.0, panel);

  vec3 albedo = vec3(0.68, 0.73, 0.80) * uTint * seamDark;
  float metal = 0.86;
  float rough = 0.28;
  vec3 emissive = vec3(0.0);

  if (matId > 0.5 && matId < 1.5) {
    // Dark carbon composite / canopy glass
    albedo = vec3(0.09, 0.11, 0.15) * seamDark;
    metal = 0.42;
    rough = 0.16;
  } else if (matId >= 1.5 && matId < 2.5) {
    // Gold Kapton MLI trim
    albedo = vec3(0.95, 0.68, 0.22) * seamDark;
    metal = 0.94;
    rough = 0.24;
  } else if (matId >= 2.5 && matId < 3.5) {
    // Cyan plasma emitter
    albedo = vec3(0.20, 0.90, 1.0);
    metal = 0.2;
    rough = 0.2;
    emissive = vec3(0.18, 0.88, 1.0) * (2.6 + uEmissiveBoost);
  } else if (matId >= 3.5) {
    // Enemy / boss crimson-amber reactor emitter
    float pulse = 0.85 + 0.30 * sin(uTime * 7.5 + vPosW.y * 2.0);
    albedo = vec3(1.0, 0.38, 0.16);
    metal = 0.15;
    rough = 0.2;
    emissive = mix(vec3(1.0, 0.26, 0.08), vec3(1.0, 0.78, 0.22), 0.32) * (2.8 + uEmissiveBoost) * pulse;
  }

  // Primary solar key light + orbital cyan earthshine bounce
  vec3 Lo = evalGGX(N, V, normalize(uSunDir), uSunCol, albedo, metal, rough);
  vec3 earthBounce = normalize(vec3(0.0, -0.88, -0.45));
  vec3 bounceCol = mix(vec3(0.18, 0.45, 0.88), vec3(0.75, 0.24, 0.16), uBossFactor * 0.4) * 0.68;
  Lo += evalGGX(N, V, earthBounce, bounceCol, albedo, metal, max(rough, 0.35));

  // Up to 6 dynamic point lights (thrusters, gates, bolts, boss core)
  for (int i = 0; i < 6; i++) {
    if (i >= uPtCount) break;
    vec3 toL = uPtPos[i] - vPosW;
    float d = length(toL);
    if (d < uPtRad[i]) {
      float att = pow(max(1.0 - d / uPtRad[i], 0.0), 2.0) / max(1.0 + d * d * 0.06, 1.0);
      Lo += evalGGX(N, V, toL / max(d, 1e-4), uPtCol[i] * att, albedo, metal, rough);
    }
  }

  // Subtle ambient rim fresnel for razor-sharp silhouette clarity against space
  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.2);
  vec3 rimCol = mix(vec3(0.12, 0.32, 0.56), vec3(0.55, 0.16, 0.12), uBossFactor * 0.5);
  vec3 color = albedo * 0.09 + Lo + rimCol * fres * 0.55 + emissive;

  // Exponential orbital depth haze keeping distant trench clean
  float dist = length(vPosW - uCamPos);
  float fog = 1.0 - exp(-dist * 0.0085);
  vec3 fogCol = mix(vec3(0.015, 0.032, 0.072), vec3(0.065, 0.016, 0.025), uBossFactor * 0.55);
  color = mix(color, fogCol, clamp(fog, 0.0, 0.72));

  fragColor = vec4(max(color, vec3(0.0)), uAlpha);
}
`;

// Zero-copy XL SIMD128 instanced shader: reads [qx, qy, qz, qw, tx, ty, tz, scale] (32 B/inst)
export const SWARM_VERT = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec4 aQuat;    // [qx, qy, qz, qw] from vaektor-xl-simd.wasm
layout(location = 4) in vec4 aPosScale; // [tx, ty, tz, scale]

uniform mat4 uVP;

out vec3 vPosW;
out vec3 vNormW;
out vec2 vUv;
out float vId;

vec3 qRot(vec4 q, vec3 v) {
  vec3 t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}

void main() {
  float sc = max(aPosScale.w, 0.0);
  vec3 wp = qRot(aQuat, aPos * sc) + aPosScale.xyz;
  vPosW = wp;
  vNormW = normalize(qRot(aQuat, aNorm));
  vUv = aUv;
  vId = float(gl_InstanceID);
  gl_Position = uVP * vec4(wp, 1.0);
}
`;

export const SWARM_FRAG = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

in vec3 vPosW;
in vec3 vNormW;
in vec2 vUv;
in float vId;
out vec4 fragColor;

uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform float uBossFactor;

void main() {
  vec3 N = normalize(vNormW);
  vec3 V = normalize(uCamPos - vPosW);
  vec3 L = normalize(uSunDir);
  float ndl = max(dot(N, L), 0.0);
  vec3 H = normalize(V + L);
  float spec = pow(max(dot(N, H), 0.0), 42.0);
  float matId = floor(vUv.x + 0.001);
  float band = fract(vId * 0.6180339);
  vec3 base = matId >= 1.5
    ? mix(vec3(1.0, 0.62, 0.16), vec3(0.22, 0.90, 1.0), step(0.42, band))
    : vec3(0.55, 0.62, 0.72);
  vec3 col = base * (0.14 + 0.92 * ndl) + vec3(1.0, 0.92, 0.80) * spec * 1.1;
  if (matId >= 1.5) {
    col += mix(vec3(1.0, 0.42, 0.10), vec3(0.16, 0.78, 1.0), step(0.42, band)) * (1.25 + 0.55 * uBossFactor);
  }
  float dist = length(vPosW - uCamPos);
  float fog = 1.0 - exp(-dist * 0.010);
  col = mix(col, vec3(0.015, 0.032, 0.072), clamp(fog, 0.0, 0.72));
  fragColor = vec4(max(col, vec3(0.0)), 1.0);
}
`;

export const PARTICLE_VERT = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec4 aPosSize;
layout(location = 1) in vec4 aColorAlpha;

uniform mat4 uVP;
uniform vec3 uCamRight;
uniform vec3 uCamUp;

out vec2 vUv;
out vec4 vCol;

void main() {
  const vec2 c[6] = vec2[6](
    vec2(-1.0, -1.0), vec2(1.0, -1.0), vec2(1.0, 1.0),
    vec2(-1.0, -1.0), vec2(1.0, 1.0), vec2(-1.0, 1.0)
  );
  vec2 k = c[gl_VertexID];
  vUv = k * 0.5 + 0.5;
  vCol = aColorAlpha;
  float sz = max(aPosSize.w, 0.004);
  vec3 wp = aPosSize.xyz + uCamRight * (k.x * sz) + uCamUp * (k.y * sz);
  gl_Position = uVP * vec4(wp, 1.0);
}
`;

export const PARTICLE_FRAG = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
in vec4 vCol;
out vec4 fragColor;

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float core = exp(-r2 * 7.5);
  float halo = exp(-r2 * 2.4) * 0.55;
  fragColor = vec4(vCol.rgb * (core * 2.8 + halo), (core + halo) * vCol.a);
}
`;

export const POST_VERT = /* glsl */ `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  const vec2 p[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
  gl_Position = vec4(p[gl_VertexID], 0.0, 1.0);
  vUv = p[gl_VertexID] * 0.5 + 0.5;
}
`;

export const BRIGHT_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
void main() {
  vec3 c = texture(uTex, vUv).rgb;
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float soft = clamp(lum - 0.85, 0.0, 1.0);
  float contrib = max(lum - 0.95, soft * soft * 0.5) / max(lum, 1e-4);
  fragColor = vec4(min(c * contrib, vec3(12.0)), 1.0);
}
`;

export const KAWASE_DOWN_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
uniform vec2 uHalfPixel;
void main() {
  vec3 s = texture(uTex, vUv).rgb * 4.0;
  s += texture(uTex, vUv - uHalfPixel).rgb;
  s += texture(uTex, vUv + uHalfPixel).rgb;
  s += texture(uTex, vUv + vec2(uHalfPixel.x, -uHalfPixel.y)).rgb;
  s += texture(uTex, vUv - vec2(uHalfPixel.x, -uHalfPixel.y)).rgb;
  fragColor = vec4(s * 0.125, 1.0);
}
`;

export const KAWASE_UP_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
uniform vec2 uHalfPixel;
void main() {
  vec3 s = texture(uTex, vUv + vec2(-uHalfPixel.x * 2.0, 0.0)).rgb;
  s += texture(uTex, vUv + vec2(uHalfPixel.x * 2.0, 0.0)).rgb;
  s += texture(uTex, vUv + vec2(0.0, -uHalfPixel.y * 2.0)).rgb;
  s += texture(uTex, vUv + vec2(0.0, uHalfPixel.y * 2.0)).rgb;
  s += texture(uTex, vUv + vec2(-uHalfPixel.x, uHalfPixel.y)).rgb * 2.0;
  s += texture(uTex, vUv + vec2(uHalfPixel.x, uHalfPixel.y)).rgb * 2.0;
  s += texture(uTex, vUv + vec2(-uHalfPixel.x, -uHalfPixel.y)).rgb * 2.0;
  s += texture(uTex, vUv + vec2(uHalfPixel.x, -uHalfPixel.y)).rgb * 2.0;
  fragColor = vec4(s / 12.0, 1.0);
}
`;

export const COMPOSITE_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSceneTex;
uniform sampler2D uBloomTex;
uniform float uBoostFactor;
uniform float uDamageFlash;
uniform float uExposure;

vec3 aces(vec3 x) {
  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
  vec2 centered = vUv - 0.5;
  float r = length(centered);
  float ca = (0.0008 + uBoostFactor * 0.0042) * r;
  vec2 dir = centered / max(r, 1e-4) * ca;

  vec3 col;
  col.r = texture(uSceneTex, clamp(vUv + dir, 0.001, 0.999)).r;
  col.g = texture(uSceneTex, vUv).g;
  col.b = texture(uSceneTex, clamp(vUv - dir, 0.001, 0.999)).b;

  vec3 bloom = texture(uBloomTex, vUv).rgb;
  col = (col + bloom * (0.42 + uBoostFactor * 0.25)) * uExposure;
  col = aces(col);
  // Subtle cinematic vignette + damage hit rim flash
  float vig = 1.0 - smoothstep(0.45, 0.96, r) * (0.34 - uBoostFactor * 0.06);
  col *= vig;
  float hitEdge = smoothstep(0.28, 0.72, r) * uDamageFlash;
  col = mix(col, vec3(1.0, 0.16, 0.08), clamp(hitEdge * 0.65, 0.0, 0.65));

  col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));
  fragColor = vec4(col, 1.0);
}
`;
