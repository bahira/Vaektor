// VÆKTOR Render Passes — Analytical Capsule Body Shade (zero-shadow-map soft occlusion)
// Inspired by RaySynapse body-shade capsules, ported cleanly in zero-dep isomorphic ESM.
// Zero `node:` built-ins, zero external deps, zero `../release/` imports.

export const MAX_BODY_SHADE_CAPSULES = 16;

export const CAPSULE_BODY_SHADE_GLSL = /* glsl */ `
float vaektorCapsuleShadow(vec3 worldPos, vec3 lightDir, vec4 capA[${MAX_BODY_SHADE_CAPSULES}], vec4 capB[${MAX_BODY_SHADE_CAPSULES}], int capCount, float strength) {
  if (capCount <= 0 || strength <= 0.001) return 1.0;
  vec3 L = normalize(lightDir);
  float occ = 0.0;
  for (int i = 0; i < ${MAX_BODY_SHADE_CAPSULES}; i++) {
    if (i >= capCount) break;
    vec3 a = capA[i].xyz;
    float r = max(capA[i].w, 0.02);
    vec3 b = capB[i].xyz;
    float soft = max(capB[i].w, 0.08);
    vec3 ba = b - a;
    vec3 pa = worldPos - a;
    // Project onto capsule segment along ray toward light
    float lLen2 = max(dot(ba, ba), 1e-5);
    float dRL = dot(L, ba);
    float denom = max(lLen2 - dRL * dRL, 1e-5);
    float s = clamp((dot(pa, ba) - dot(pa, L) * dRL) / denom, 0.0, 1.0);
    vec3 c = a + ba * s;
    vec3 pc = c - worldPos;
    float t = dot(pc, L);
    if (t <= 0.02) continue;
    float perp2 = max(0.0, dot(pc, pc) - t * t);
    float perp = sqrt(perp2);
    float penumbra = r + soft * min(t, 6.0);
    float hit = 1.0 - smoothstep(r * 0.45, penumbra, perp);
    float distFade = exp(-t * 0.16);
    occ = max(occ, hit * distFade);
  }
  return clamp(1.0 - occ * strength, 0.0, 1.0);
}
`;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Fits soft-shadow capsules from:
 *  - a VÆKTOR skeleton/rig `{ bonePositions: Float32Array, parents: ArrayLike<number>, boneNames?: string[] }`
 *  - an array of explicit capsule specs `{ a: [x,y,z], b: [x,y,z], radius, softness }`
 *  - an array of AABB monuments `{ min: [x,y,z], max: [x,y,z], radius?, softness? }`
 */
export function fitRigCapsules(rigOrSpecs, opts = {}) {
  const maxCapsules = Math.max(1, Math.min(MAX_BODY_SHADE_CAPSULES, (opts.maxCapsules | 0) || MAX_BODY_SHADE_CAPSULES));
  const defaultSoftness = opts.softness ?? 0.24;
  const radiusScale = opts.radiusScale ?? 1.0;
  const out = [];

  if (!rigOrSpecs) return out;

  // Explicit array of capsules or AABBs
  if (Array.isArray(rigOrSpecs)) {
    for (let i = 0; i < rigOrSpecs.length && out.length < maxCapsules; i++) {
      const s = rigOrSpecs[i];
      if (!s) continue;
      if (s.a && s.b) {
        out.push({
          a: [Number(s.a[0]) || 0, Number(s.a[1]) || 0, Number(s.a[2]) || 0],
          b: [Number(s.b[0]) || 0, Number(s.b[1]) || 0, Number(s.b[2]) || 0],
          radius: Math.max(0.02, (Number(s.radius) || 0.22) * radiusScale),
          softness: Math.max(0.05, Number(s.softness) || defaultSoftness),
        });
      } else if (s.min && s.max) {
        const cx = 0.5 * (s.min[0] + s.max[0]);
        const cz = 0.5 * (s.min[2] + s.max[2]);
        const r = 0.42 * Math.min(s.max[0] - s.min[0], s.max[2] - s.min[2]);
        const rad = Math.max(0.05, (s.radius ?? r) * radiusScale);
        out.push({
          a: [cx, s.min[1] + Math.min(rad, 0.25), cz],
          b: [cx, Math.max(s.min[1] + 0.1, s.max[1] - Math.min(rad * 0.5, 0.25)), cz],
          radius: rad,
          softness: Math.max(0.05, s.softness ?? defaultSoftness),
        });
      }
    }
    return out;
  }

  // Skeleton / rig object
  const bp = rigOrSpecs.bonePositions;
  const parents = rigOrSpecs.parents;
  const names = rigOrSpecs.boneNames || [];
  if (bp && parents) {
    const count = Math.min(parents.length, Math.floor(bp.length / 3));
    for (let i = 0; i < count && out.length < maxCapsules; i++) {
      const p = parents[i];
      if (p < 0 || p >= count) continue;
      const ax = bp[p * 3], ay = bp[p * 3 + 1], az = bp[p * 3 + 2];
      const bx = bp[i * 3], by = bp[i * 3 + 1], bz = bp[i * 3 + 2];
      const segLen = Math.hypot(bx - ax, by - ay, bz - az);
      if (segLen < 0.03) continue;
      const name = String(names[i] || '').toLowerCase();
      let r = Math.min(0.28, Math.max(0.06, segLen * 0.34));
      if (name.includes('torso') || name.includes('chest') || name.includes('spine') || name.includes('pelvis')) r *= 1.35;
      else if (name.includes('head')) r = Math.max(0.11, r * 1.15);
      else if (name.includes('hand') || name.includes('foot')) r *= 0.72;
      out.push({
        a: [ax, ay, az],
        b: [bx, by, bz],
        radius: r * radiusScale,
        softness: defaultSoftness,
      });
    }
  }
  return out;
}

/**
 * Packs capsule list into flat Float32Array uniform buffers matching CAPSULE_BODY_SHADE_GLSL.
 */
export function packCapsuleBuffer(capsules, maxCapsules = MAX_BODY_SHADE_CAPSULES) {
  const capCount = Math.min(maxCapsules, Array.isArray(capsules) ? capsules.length : 0);
  const capA = new Float32Array(maxCapsules * 4);
  const capB = new Float32Array(maxCapsules * 4);
  for (let i = 0; i < capCount; i++) {
    const c = capsules[i];
    const o = i * 4;
    capA[o] = c.a[0];
    capA[o + 1] = c.a[1];
    capA[o + 2] = c.a[2];
    capA[o + 3] = Math.max(0.02, c.radius);
    capB[o] = c.b[0];
    capB[o + 1] = c.b[1];
    capB[o + 2] = c.b[2];
    capB[o + 3] = Math.max(0.05, c.softness ?? 0.24);
  }
  return { count: capCount, capA, capB };
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Pure-JS analytical capsule occlusion mirroring vaektorCapsuleShadow() in GLSL.
 * Returns visibility in [0, 1] (1.0 = fully lit, 0.0 = full shadow).
 */
export function evalCapsuleShadowAnalytical(point, lightDir, capsules, opts = {}) {
  const strength = opts.strength ?? 0.72;
  if (!Array.isArray(capsules) || capsules.length === 0 || strength <= 0.001) return 1.0;

  const lx0 = lightDir[0], ly0 = lightDir[1], lz0 = lightDir[2];
  const lMag = Math.hypot(lx0, ly0, lz0) || 1;
  const lx = lx0 / lMag, ly = ly0 / lMag, lz = lz0 / lMag;

  const px = point[0], py = point[1], pz = point[2];
  let occ = 0.0;

  for (let i = 0; i < capsules.length && i < MAX_BODY_SHADE_CAPSULES; i++) {
    const cap = capsules[i];
    const ax = cap.a[0], ay = cap.a[1], az = cap.a[2];
    const bx = cap.b[0], by = cap.b[1], bz = cap.b[2];
    const r = Math.max(0.02, cap.radius);
    const soft = Math.max(0.08, cap.softness ?? 0.24);

    const bax = bx - ax, bay = by - ay, baz = bz - az;
    const pax = px - ax, pay = py - ay, paz = pz - az;
    const lLen2 = Math.max(1e-5, bax * bax + bay * bay + baz * baz);
    const dRL = lx * bax + ly * bay + lz * baz;
    const denom = Math.max(1e-5, lLen2 - dRL * dRL);
    const pDotB = pax * bax + pay * bay + paz * baz;
    const pDotL = pax * lx + pay * ly + paz * lz;
    const s = clamp((pDotB - pDotL * dRL) / denom, 0, 1);

    const pcx = ax + bax * s - px;
    const pcy = ay + bay * s - py;
    const pcz = az + baz * s - pz;
    const t = pcx * lx + pcy * ly + pcz * lz;
    if (t <= 0.02) continue;
    const pc2 = pcx * pcx + pcy * pcy + pcz * pcz;
    const perp = Math.sqrt(Math.max(0, pc2 - t * t));
    const penumbra = r + soft * Math.min(t, 6.0);
    const hit = 1.0 - smoothstep(r * 0.45, penumbra, perp);
    const distFade = Math.exp(-t * 0.16);
    const val = hit * distFade;
    if (val > occ) occ = val;
  }

  return clamp(1.0 - occ * strength, 0, 1);
}
