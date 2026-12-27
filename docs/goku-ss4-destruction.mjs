// Son Goku SSJ4 — Progressive Ground & Environment Destruction Engine.
// Powered by a single batched zero-import FP64 WASM call (vaektor_se3_exp_batch)
// driving all 224 destructible stone slabs, canyon pillar blocks, archway keystones,
// monolith cliff shards, levitating Ki pebbles, and horizon mesas with zero per-frame
// heap allocations.

import * as THREE from 'three';

function smoothstepJS(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Deterministic hash PRNG for reproducible layout & QA shots
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Shared terrain height (flat pedestal under Goku's boots r < 0.72 so feet stay grounded!)
export function craterHeight(x, z) {
  const r = Math.hypot(x, z);
  const flatCenter = smoothstepJS(0.72, 6.2, r);
  const bowl = Math.pow(Math.max(0, r - 2.2) * 0.088, 1.72) * 0.30;
  const ridge = Math.sin(x * 0.25 + z * 0.17) * Math.cos(z * 0.21 - x * 0.13) * 0.42;
  const jagged = Math.abs(Math.sin(Math.atan2(z, x) * 7.0 + r * 0.20)) * 0.38 * smoothstepJS(7.5, 22.0, r);
  // Keep blast corridor gently recessed downrange along +Z
  const corridorFlat = 1.0 - Math.exp(-x * x * 0.16) * smoothstepJS(1.5, 4.0, z) * smoothstepJS(26.0, 19.0, z);
  return (bowl * (0.45 + 0.55 * corridorFlat) + (ridge + jagged) * flatCenter * corridorFlat);
}

// Soft procedural smoke puff texture (NormalBlending volcanic dust & ash)
function makeSmokeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 128, 128);
  const blobs = [
    [64, 64, 52, 0.52],
    [44, 56, 36, 0.36],
    [82, 58, 38, 0.34],
    [58, 44, 34, 0.32],
    [70, 78, 36, 0.28],
  ];
  for (const [bx, by, br, ba] of blobs) {
    const grd = g.createRadialGradient(bx, by, 4, bx, by, br);
    grd.addColorStop(0.0, `rgba(255,255,255,${ba})`);
    grd.addColorStop(0.45, `rgba(215,205,212,${ba * 0.65})`);
    grd.addColorStop(1.0, 'rgba(120,110,120,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
  }
  return new THREE.CanvasTexture(c);
}

// Build craggy faceted volcanic basalt boulder / cliff block geometry
function makeRockGeometry() {
  const geo = new THREE.DodecahedronGeometry(1.0, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
    // Subtle flat mesa top & broad base like Dragon Ball canyon rocks
    if (vy > 0.55) vy = 0.55 + (vy - 0.55) * 0.45;
    if (vy < -0.62) vy = -0.62 + (vy + 0.62) * 0.35;
    const n1 = Math.sin(vx * 3.1 + vy * 2.4) * Math.cos(vz * 2.9 - vy * 1.7);
    const n2 = Math.sin(vx * 5.7 - vz * 4.3 + vy * 2.1) * 0.45;
    const bump = 0.86 + 0.16 * n1 + 0.08 * n2;
    pos.setXYZ(i, vx * bump, vy * (0.94 + 0.08 * n1), vz * bump);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createDestructionSystem(scene, vk, initialPalette) {
  const rng = mulberry32(42077);
  const group = new THREE.Group();
  scene.add(group);

  // State parameters
  let destrPower = 1.25;
  let persist = false;
  let maxAge = 0;
  let rebuildT = 1.0; // 1 = normal, < 1 = smoothly reassembling back to intact
  let lastDebrisBatchMs = 0;
  let lastDamagePct = 0;
  let lastTrenchZ = 0;

  // -------------------------------------------------------------------------
  // 1. Progressive GPU-Deformed Crater, Blast Trench & Terminal Impact Basin
  // -------------------------------------------------------------------------
  const groundGeo = new THREE.PlaneGeometry(78, 78, 136, 136);
  groundGeo.rotateX(-Math.PI / 2);
  const gPos = groundGeo.attributes.position;
  for (let i = 0; i < gPos.count; i++) {
    const x = gPos.getX(i);
    const z = gPos.getZ(i);
    gPos.setY(i, craterHeight(x, z));
  }
  groundGeo.computeVertexNormals();

  const groundMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCharge: { value: 0 },
      uFire: { value: 0 },
      uCraterDepth: { value: 0 },
      uTrenchDepth: { value: 0 },
      uTrenchZ: { value: 0 },
      uImpactDepth: { value: 0 },
      uScorch: { value: 0 },
      uDestrPower: { value: destrPower },
      uGlowColor: { value: initialPalette.inner.clone() },
      uAuraColor: { value: initialPalette.aura.clone() },
      uCoreColor: { value: initialPalette.core.clone() },
    },
    vertexShader: `
      varying vec3 vPosW;
      varying vec3 vNormalW;
      uniform float uCraterDepth;
      uniform float uTrenchDepth;
      uniform float uTrenchZ;
      uniform float uImpactDepth;
      uniform float uDestrPower;

      float dynamicDisp(vec2 p) {
        float r = length(p);
        float ped = smoothstep(0.62, 1.05, r);
        float ang = atan(p.y, p.x);

        // Annular pressure crater & restrained jagged lip around Goku (never blocks hero cam!)
        float ringMask = smoothstep(0.85, 1.55, r) * smoothstep(3.25, 2.15, r);
        float rimMask = smoothstep(2.45, 3.25, r) * smoothstep(5.0, 3.75, r);
        float rimJag = 0.72 + 0.28 * sin(ang * 9.0 + r * 1.1) * cos(ang * 5.0 - 0.6);
        float dGoku = (-0.28 * ringMask + 0.22 * rimMask * rimJag) * uCraterDepth;

        // Progressive Kamehameha carved blast trench along +Z
        float zOn = smoothstep(1.05, 2.55, p.y);
        float zEnd = smoothstep(uTrenchZ + 1.5, uTrenchZ - 1.1, p.y);
        float zMask = zOn * zEnd;
        float ax = abs(p.x);
        float trenchCut = smoothstep(1.55, 0.35, ax);
        float bermMask = smoothstep(1.25, 2.0, ax) * smoothstep(3.45, 2.35, ax);
        float bermRough = 0.72 + 0.28 * sin(p.y * 1.45 + sign(p.x) * 2.1);
        float dTrench = (-0.72 * trenchCut + 0.22 * bermMask * bermRough) * zMask * uTrenchDepth;

        // Terminal impact crater basin at (0, 17.6)
        float rImp = length(p - vec2(0.0, 17.6));
        float impCut = smoothstep(3.9, 0.9, rImp);
        float impLip = smoothstep(3.1, 4.3, rImp) * smoothstep(6.2, 4.8, rImp);
        float dImp = (-0.76 * impCut + 0.38 * impLip * (0.78 + 0.22 * sin(atan(p.y - 17.6, p.x) * 11.0))) * uImpactDepth;

        return (dGoku + dTrench + dImp) * ped * clamp(uDestrPower * 0.78, 0.45, 1.25);
      }

      void main() {
        vec2 p = position.xz;
        float d0 = dynamicDisp(p);
        float eps = 0.24;
        float dx = dynamicDisp(p + vec2(eps, 0.0)) - d0;
        float dz = dynamicDisp(p + vec2(0.0, eps)) - d0;

        vec3 displaced = position;
        displaced.y += d0;

        vec3 nPerturb = normalize(vec3(-dx / eps, 1.0, -dz / eps));
        vec3 baseN = normalize(normal);
        vec3 N = normalize(vec3(baseN.x + nPerturb.x, baseN.y * nPerturb.y, baseN.z + nPerturb.z));

        vec4 wp = modelMatrix * vec4(displaced, 1.0);
        vPosW = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * N);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vPosW;
      varying vec3 vNormalW;
      uniform float uTime;
      uniform float uCharge;
      uniform float uFire;
      uniform float uCraterDepth;
      uniform float uTrenchDepth;
      uniform float uTrenchZ;
      uniform float uImpactDepth;
      uniform float uScorch;
      uniform float uDestrPower;
      uniform vec3 uGlowColor;
      uniform vec3 uAuraColor;
      uniform vec3 uCoreColor;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5453); }
      vec2 hash2(vec2 p) {
        return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.08; a *= 0.5; }
        return v;
      }
      float voronoiEdge(vec2 x) {
        vec2 n = floor(x);
        vec2 f = fract(x);
        float md1 = 8.0, md2 = 8.0;
        for (int j = -1; j <= 1; j++) {
          for (int i = -1; i <= 1; i++) {
            vec2 g = vec2(float(i), float(j));
            vec2 o = hash2(n + g);
            vec2 r = g + o - f;
            float d = dot(r, r);
            if (d < md1) { md2 = md1; md1 = d; }
            else if (d < md2) { md2 = d; }
          }
        }
        return sqrt(md2) - sqrt(md1);
      }

      void main() {
        vec2 p = vPosW.xz;
        float r = length(p);
        float rImp = length(p - vec2(0.0, 17.6));
        vec3 N = normalize(vNormalW);

        // Rich volcanic basalt ground with dry canyon rock strata on slopes
        float f1 = fbm(p * 0.42);
        float f2 = fbm(p * 1.45 + vec2(f1 * 0.9, -f1 * 0.6));
        float strata = 0.5 + 0.5 * sin(vPosW.y * 16.0 + f2 * 5.2);
        float slope = 1.0 - clamp(N.y, 0.0, 1.0);

        vec3 rockDark = vec3(0.018, 0.013, 0.019);
        vec3 rockMid = vec3(0.058, 0.036, 0.038);
        vec3 rockLit = vec3(0.118, 0.072, 0.062);
        vec3 rock = mix(rockDark, rockMid, f1 * 0.65 + f2 * 0.35);
        rock = mix(rock, rockLit, smoothstep(0.55, 0.92, f2) * 0.72 + slope * strata * 0.45);

        // Vitrified charred black obsidian inside carved crater, trench walls & impact basin
        float zOn = smoothstep(0.85, 2.3, p.y) * smoothstep(uTrenchZ + 1.3, uTrenchZ - 0.8, p.y);
        float ax = abs(p.x);
        float inTrench = smoothstep(2.35, 0.95, ax) * zOn * clamp(uTrenchDepth, 0.0, 1.15);
        float inImpact = smoothstep(5.4, 1.2, rImp) * clamp(uImpactDepth, 0.0, 1.15);
        float inGokuCrater = smoothstep(4.0, 1.0, r) * clamp(uCraterDepth, 0.0, 1.0);
        float scorchMask = clamp((inTrench + inImpact + inGokuCrater * 0.58) * (0.45 + 0.55 * uScorch), 0.0, 1.0);
        rock = mix(rock, vec3(0.012, 0.008, 0.012), scorchMask * 0.78);

        float ndl = clamp(dot(N, normalize(vec3(0.45, 0.78, 0.42))), 0.0, 1.0);
        float cel = mix(0.38, 1.08, smoothstep(0.18, 0.28, ndl) * 0.60 + ndl * 0.40);
        vec3 col = rock * cel;

        // Baked contact shadow grounding Goku's boots at (0,0)
        float shadow = exp(-dot(p, p) * 1.55);
        col *= (1.0 - shadow * 0.74);

        // Noise-warped sharp tectonic fractures (NOT uniform pink grid lines on trench wall!)
        vec2 warp = vec2(f1 * 1.15, f2 * 0.95 - f1 * 0.45);
        float eGoku = voronoiEdge(p * 0.92 + warp * 0.55);
        float eFine = voronoiEdge(p * 2.4 + warp * 0.35);
        float wallMask = smoothstep(0.55, 0.14, slope); // suppress vertical stretched lines on steep slopes!
        float crackGoku = (smoothstep(0.048 + 0.032 * uCraterDepth, 0.005, eGoku) + smoothstep(0.030, 0.004, eFine) * 0.42)
          * smoothstep(7.2, 0.95, r) * wallMask * (0.28 + 0.72 * smoothstep(0.34, 0.74, f1));

        // Molten fiery magma floor down the carved trench center & monolith impact basin
        float lavaNoise = fbm(p * vec2(1.4, 0.75) + vec2(0.0, -uTime * 0.55));
        float lavaPulse = 0.80 + 0.20 * sin(uTime * 5.2 - p.y * 0.7 + f2 * 5.5);
        float floorOnly = smoothstep(0.58, 0.20, slope);
        float magmaFloor = smoothstep(1.18, 0.15, ax) * zOn * clamp(uTrenchDepth, 0.0, 1.1)
          * floorOnly * smoothstep(0.28, 0.78, lavaNoise);
        float impMagma = smoothstep(3.4, 0.45, rImp) * clamp(uImpactDepth, 0.0, 1.15)
          * smoothstep(0.25, 0.75, lavaNoise * 0.7 + f2 * 0.3);

        // Fine glowing embers embedded in scorched canyon wall strata
        float wallEmber = slope * (inTrench + inImpact) * smoothstep(0.66, 0.90, strata * f2) * (0.35 + 0.65 * uFire);

        float kiHeat = (0.14 + uCharge * 0.52 + uFire * 0.78 + uScorch * 0.26) * clamp(uDestrPower * 0.82, 0.5, 1.25);
        // Fiery molten core blends aura -> glowColor -> hot amber-white
        vec3 emberCol = mix(uAuraColor, uGlowColor, 0.62 + 0.28 * uFire);
        vec3 magmaCol = mix(emberCol, mix(uCoreColor, vec3(1.0, 0.68, 0.18), 0.35), clamp(magmaFloor * 0.72 + impMagma * 0.85, 0.0, 0.9));

        col = mix(col, col * 0.18, smoothstep(0.08, 0.01, eGoku) * smoothstep(9.0, 1.5, r) * wallMask * 0.62);
        col += emberCol * (crackGoku * kiHeat * 0.62 + wallEmber * 0.85);
        col += magmaCol * (magmaFloor * (0.48 + 0.72 * uFire) + impMagma * (0.58 + 0.88 * uFire)) * lavaPulse;

        // Subtle warm bounce glow under Goku
        col += uAuraColor * exp(-r * r * 0.28) * (0.03 + uCharge * 0.09 + uFire * 0.11);

        // Atmospheric horizon fog blend
        float fogF = smoothstep(16.0, 40.0, r);
        col = mix(col, vec3(0.036, 0.014, 0.034), fogF);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.frustumCulled = false;
  group.add(ground);

  // -------------------------------------------------------------------------
  // 2. 224-Instance Destructible Scenery & Floor Slabs (1 Draw Call, WASM SE(3)!)
  // -------------------------------------------------------------------------
  const N_SHARDS = 224;
  const debrisBatch = vk.createBatch(256); // Disjoint WASM slice!
  const rockGeo = makeRockGeometry();
  const aHeat = new Float32Array(N_SHARDS);
  const aTint = new Float32Array(N_SHARDS * 3);
  const heatAttr = new THREE.InstancedBufferAttribute(aHeat, 1);
  const tintAttr = new THREE.InstancedBufferAttribute(aTint, 3);
  rockGeo.setAttribute('aHeat', heatAttr);
  rockGeo.setAttribute('aTint', tintAttr);

  const rockMat = new THREE.ShaderMaterial({
    uniforms: {
      uGlowColor: { value: initialPalette.inner.clone() },
      uCoreColor: { value: initialPalette.core.clone() },
      uAuraColor: { value: initialPalette.aura.clone() },
      uFire: { value: 0 },
      uCharge: { value: 0 },
      uTrenchZ: { value: 0 },
    },
    vertexShader: `
      attribute float aHeat;
      attribute vec3 aTint;
      varying vec3 vPosW;
      varying vec3 vNormalW;
      varying float vHeat;
      varying vec3 vTint;
      varying float vLocalY;

      void main() {
        vHeat = aHeat;
        vTint = aTint;
        vLocalY = position.y;
        #ifdef USE_INSTANCING
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vec3 nW = mat3(modelMatrix) * (mat3(instanceMatrix) * normal);
        #else
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vec3 nW = mat3(modelMatrix) * normal;
        #endif
        vPosW = wp.xyz;
        vNormalW = normalize(nW);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vPosW;
      varying vec3 vNormalW;
      varying float vHeat;
      varying vec3 vTint;
      varying float vLocalY;
      uniform vec3 uGlowColor;
      uniform vec3 uCoreColor;
      uniform vec3 uAuraColor;
      uniform float uFire;
      uniform float uCharge;
      uniform float uTrenchZ;

      float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise2(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
                   mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
      }

      void main() {
        // Sharp faceted geometric normals immune to non-uniform scaling!
        vec3 fn = cross(dFdx(vPosW), dFdy(vPosW));
        vec3 N = length(fn) > 1e-6 ? normalize(fn) : normalize(vNormalW);
        if (!gl_FrontFacing) N = -N;

        // Multi-frequency warped volcanic basalt grain (NO zebra stripes!)
        float g1 = noise2(vPosW.xz * 1.15 + vLocalY * 1.8);
        float g2 = noise2(vPosW.xy * 3.2 - vPosW.z * 0.9);
        float strata = 0.80 + 0.24 * noise2(vec2(vPosW.x * 0.45 + g1, vPosW.y * 2.4 + vLocalY));
        vec3 baseCol = vTint * strata * (0.82 + 0.34 * g2);

        // Crisp 3-band Dragon Ball anime cel shading (deep charcoal shadow -> warm umber lit face)
        vec3 Lkey = normalize(vec3(0.48, 0.78, 0.42));
        float ndl = dot(N, Lkey) * 0.5 + 0.5;
        float shade = ndl > 0.72 ? 1.05 : (ndl > 0.42 ? 0.58 : 0.22);
        vec3 col = baseCol * shade;

        // Subtle cool-crimson silhouette rim light on rock edges
        vec3 V = normalize(cameraPosition - vPosW);
        float rim = pow(clamp(1.0 - abs(dot(N, V)), 0.0, 1.0), 3.2);
        col += uAuraColor * rim * (0.04 + 0.14 * uFire + 0.08 * uCharge);

        // Restrained beam-corridor directional bounce lighting (keeps rocks dark & punchy!)
        float beamDist = length(vec2(vPosW.x, vPosW.y - 1.25));
        float beamSpan = smoothstep(-0.5, 1.5, vPosW.z) * smoothstep(uTrenchZ + 3.0, uTrenchZ - 0.5, vPosW.z);
        float beamBounce = exp(-beamDist * beamDist * 0.14) * beamSpan * uFire;
        vec3 Lbeam = normalize(vec3(-vPosW.x, 1.25 - vPosW.y, 0.0) + vec3(0.0, 0.0, 0.001));
        float bNdl = max(0.0, dot(N, Lbeam));
        col += uGlowColor * (beamBounce * (0.14 + 0.65 * bNdl) * 0.30);

        // Subtle charge bounce from Goku's orb at (0, 1.1, 0.3)
        float gDist = length(vPosW - vec3(0.0, 1.1, 0.3));
        col += uAuraColor * exp(-gDist * gDist * 0.22) * (0.02 + uCharge * 0.16);

        // Sharp thin volcanic fissure glow ONLY inside cracks & rim (NO marble ribbons!)
        if (vHeat > 0.02) {
          float cWarp = noise2(vPosW.xz * 2.8 + vLocalY * 3.1);
          float crackNoise = abs(noise2(vec2(vLocalY * 4.5 + cWarp * 2.4, (vPosW.x + vPosW.z) * 3.4 + g1 * 1.8)) - 0.5);
          float crackVein = smoothstep(0.036, 0.005, crackNoise);
          float underside = clamp(-N.y * 0.75 + 0.12, 0.0, 1.0);
          float hotMask = (crackVein * 0.92 + rim * 0.36 + underside * 0.22) * clamp(vHeat, 0.0, 1.0);
          vec3 emberCol = mix(uAuraColor, uGlowColor, 0.52);
          emberCol = mix(emberCol, vec3(1.0, 0.58, 0.14), smoothstep(0.45, 0.92, hotMask) * 0.65);
          col += emberCol * hotMask * 0.64;
        }

        // Atmospheric horizon fog (sinks distant mesas into brooding silhouettes!)
        float fogF = smoothstep(16.0, 36.0, length(vPosW.xz));
        col = mix(col, vec3(0.036, 0.014, 0.032), fogF);

        // Hard luminance cap strictly below UnrealBloomPass threshold (0.94) so shards NEVER turn solid white!
        gl_FragColor = vec4(min(col, vec3(0.88)), 1.0);
      }
    `,
  });

  const shards = new THREE.InstancedMesh(rockGeo, rockMat, N_SHARDS);
  shards.frustumCulled = false;
  group.add(shards);

  // Build deterministic shard descriptors
  const meta = new Array(N_SHARDS);
  let cursor = 0;

  function setTint(idx, r, g, b) {
    aTint[idx * 3] = r;
    aTint[idx * 3 + 1] = g;
    aTint[idx * 3 + 2] = b;
  }

  function pushShard(cfg) {
    const idx = cursor++;
    meta[idx] = cfg;
    const tone = 0.80 + rng() * 0.40;
    setTint(
      idx,
      (cfg.tintR ?? 0.088) * tone,
      (cfg.tintG ?? 0.056) * tone,
      (cfg.tintB ?? 0.058) * tone
    );
    aHeat[idx] = 0;
  }

  // Group A — Crater Ring Floor Slabs (20, indices 0..19)
  for (let i = 0; i < 20; i++) {
    const ang = (i / 20) * Math.PI * 2 + (rng() - 0.5) * 0.16;
    const dist = 1.52 + (i % 3) * 0.56 + rng() * 0.36;
    const x = Math.cos(ang) * dist;
    const z = Math.sin(ang) * dist;
    const isCamSide = x > 0.65 && z > 0.25;
    const sx = isCamSide ? 0.50 + rng() * 0.20 : 0.62 + rng() * 0.36;
    const sy = 0.13 + rng() * 0.07;
    const sz = 0.50 + rng() * 0.34;
    const baseY = craterHeight(x, z) + sy * 0.18;
    const radDirX = Math.cos(ang), radDirZ = Math.sin(ang);
    pushShard({
      kind: 'craterSlab',
      x0: x, y0: baseY, z0: z,
      sx, sy, sz,
      rx0: (rng() - 0.5) * 0.12, ry0: ang, rz0: (rng() - 0.5) * 0.12,
      radX: radDirX, radZ: radDirZ,
      tiltTarget: (isCamSide ? 0.26 : 0.44) + rng() * 0.48,
      loose: i % 2 === 0 && !isCamSide,
      tHit: 3.36 + rng() * 0.08,
      vx: radDirX * (2.4 + rng() * 2.8),
      vy: 2.8 + rng() * 3.4,
      vz: radDirZ * (2.0 + rng() * 2.8),
      wx: -radDirZ * (3.2 + rng() * 4.5),
      wy: (rng() - 0.5) * 4.0,
      wz: radDirX * (3.2 + rng() * 4.5),
      phase: rng() * Math.PI * 2,
      tintR: 0.078, tintG: 0.050, tintB: 0.054,
    });
  }

  // Group B — Blast Trench Rim Slabs (24, indices 20..43)
  for (let i = 0; i < 24; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const row = Math.floor(i / 2);
    const z = 2.0 + row * 1.24 + (rng() - 0.5) * 0.30;
    const x = side * (1.28 + rng() * 0.58);
    const sx = 0.56 + rng() * 0.30;
    const sy = 0.14 + rng() * 0.08;
    const sz = 0.52 + rng() * 0.30;
    const baseY = craterHeight(x, z) - sy * 0.08;
    // Keep right-side foreground shards from exploding straight into hero/impact camera!
    const safeRight = side > 0 && z < 7.5;
    pushShard({
      kind: 'trenchSlab',
      x0: x, y0: baseY, z0: z,
      sx, sy, sz,
      rx0: 0, ry0: (rng() - 0.5) * 1.2, rz0: 0,
      tHit: 3.37 + (z / 20.0) * 0.42,
      vx: safeRight ? 1.4 + rng() * 1.4 : side * (3.0 + rng() * 3.8),
      vy: safeRight ? 2.4 + rng() * 2.6 : 3.6 + rng() * 4.6,
      vz: safeRight ? 3.8 + rng() * 3.2 : 1.6 + rng() * 3.4,
      wx: (rng() - 0.5) * 8.0,
      wy: side * (2.5 + rng() * 5.0),
      wz: -side * (4.0 + rng() * 7.0),
      phase: rng() * Math.PI * 2,
      tintR: 0.088, tintG: 0.055, tintB: 0.052,
    });
  }

  // Group C — 4 Flanking Canyon Pillars (48 = 4 × 12, indices 44..91)
  // Strictly outside Goku hero camera lane (x in [0.8, 5.5], z in [0.5, 6.5])!
  const pillars = [
    { cx: -2.75, cz: 4.5, h: 4.3, r: 0.68 },
    { cx: -3.10, cz: 11.8, h: 5.3, r: 0.78 },
    { cx: 3.25, cz: 11.4, h: 5.0, r: 0.76 },
    { cx: -3.80, cz: 15.6, h: 5.8, r: 0.84 },
  ];
  for (const pil of pillars) {
    const baseGround = craterHeight(pil.cx, pil.cz);
    const layerH = pil.h / 12;
    const tBase = 3.37 + (pil.cz / 20.0) * 0.42;
    for (let k = 0; k < 12; k++) {
      const taper = 1.0 - (k / 12) * 0.30;
      const anchor = k < 3;
      const sx = pil.r * taper * (0.94 + rng() * 0.14);
      const sy = layerH * 0.92; // heavy overlap -> solid jagged rock column!
      const sz = pil.r * taper * (0.94 + rng() * 0.14);
      const ox = (rng() - 0.5) * 0.08 * taper;
      const oz = (rng() - 0.5) * 0.08 * taper;
      const sideSign = pil.cx < 0 ? -1 : 1;
      pushShard({
        kind: anchor ? 'anchor' : 'pillar',
        x0: pil.cx + ox, y0: baseGround + (k + 0.35) * layerH, z0: pil.cz + oz,
        sx, sy, sz,
        rx0: (rng() - 0.5) * 0.06, ry0: k * 0.55 + rng() * 0.25, rz0: (rng() - 0.5) * 0.06,
        tHit: tBase + (k - 3) * 0.015,
        vx: sideSign * (2.4 + rng() * 4.6) + (rng() - 0.5) * 1.2,
        vy: 2.2 + k * 0.48 + rng() * 3.4,
        vz: 2.0 + rng() * 4.2,
        wx: (rng() - 0.5) * 7.5,
        wy: (rng() - 0.5) * 6.5,
        wz: sideSign * (3.5 + rng() * 6.0),
        phase: rng() * Math.PI * 2,
        tintR: 0.105, tintG: 0.062, tintB: 0.058,
      });
    }
  }

  // Group D — Iconic Straddling Stone Archway at z = 8.4 (28, indices 92..119)
  const ARCH_Z = 8.4;
  const ARCH_T = 3.37 + (ARCH_Z / 20.0) * 0.42; // ~3.546s
  // Left & Right columns (7 each)
  for (const side of [-1, 1]) {
    const cx = side * 2.45;
    const baseG = craterHeight(cx, ARCH_Z);
    for (let k = 0; k < 7; k++) {
      const anchor = k < 2;
      const sx = 0.68 - k * 0.02 + rng() * 0.08;
      const sy = 0.50;
      const sz = 0.72 - k * 0.02 + rng() * 0.08;
      pushShard({
        kind: anchor ? 'anchor' : 'archCol',
        x0: cx + (rng() - 0.5) * 0.06, y0: baseG + (k + 0.35) * 0.48, z0: ARCH_Z + (rng() - 0.5) * 0.06,
        sx, sy, sz,
        rx0: 0, ry0: rng() * 0.4, rz0: 0,
        tHit: ARCH_T + (anchor ? 0 : (k - 2) * 0.018),
        vx: side > 0 ? 1.8 + rng() * 2.4 : side * (3.0 + rng() * 4.5),
        vy: 3.0 + k * 0.65 + rng() * 3.0,
        vz: 2.6 + rng() * 3.8,
        wx: (rng() - 0.5) * 8.0,
        wy: (rng() - 0.5) * 5.0,
        wz: -side * (3.5 + rng() * 5.5),
        phase: rng() * Math.PI * 2,
        tintR: 0.125, tintG: 0.074, tintB: 0.066,
      });
    }
  }
  // Overhead bridge span (14 keystone blocks spanning x = -2.2..+2.2, y = 2.95..3.75)
  for (let b = 0; b < 14; b++) {
    const f = b / 13;
    const x = -2.25 + f * 4.50;
    const archCurve = Math.sin(f * Math.PI) * 0.46;
    const y = 3.0 + archCurve + (b % 2) * 0.12;
    const sx = 0.58 + rng() * 0.10;
    const sy = 0.48 + rng() * 0.10;
    const sz = 0.74 + rng() * 0.12;
    const centerBias = 1.0 - Math.abs(f - 0.5) * 2.0;
    pushShard({
      kind: 'archSpan',
      x0: x, y0: y, z0: ARCH_Z + (rng() - 0.5) * 0.10,
      sx, sy, sz,
      rx0: 0, ry0: (rng() - 0.5) * 0.2, rz0: (0.5 - f) * 0.38,
      tHit: ARCH_T - 0.02 + (1.0 - centerBias) * 0.05,
      vx: (f - 0.5) * 7.5 + (rng() - 0.5) * 2.0,
      vy: 4.5 + centerBias * 6.5 + rng() * 2.5,
      vz: 2.8 + centerBias * 5.2 + rng() * 2.2,
      wx: (rng() - 0.5) * 9.0,
      wy: (rng() - 0.5) * 7.0,
      wz: (f - 0.5) * -8.5,
      phase: rng() * Math.PI * 2,
      tintR: 0.135, tintG: 0.078, tintB: 0.068,
    });
  }

  // Group E — Colossal Target Monolith Cliff at (0, 0, 17.6) (44, indices 120..163)
  const MONO_Z = 17.6;
  const MONO_T = 3.74;
  const monoBaseY = craterHeight(0, MONO_Z);
  for (let i = 0; i < 44; i++) {
    const anchor = i < 10;
    if (anchor) {
      const ang = (i / 10) * Math.PI * 2;
      const rad = 1.85 + rng() * 0.40;
      pushShard({
        kind: 'anchor',
        x0: Math.cos(ang) * rad, y0: monoBaseY + 0.18 + rng() * 0.34, z0: MONO_Z + Math.sin(ang) * rad * 0.72,
        sx: 0.84 + rng() * 0.26, sy: 0.64 + rng() * 0.28, sz: 0.82 + rng() * 0.26,
        rx0: (rng() - 0.5) * 0.18, ry0: ang, rz0: (rng() - 0.5) * 0.18,
        tHit: MONO_T,
        vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0,
        phase: rng() * Math.PI * 2,
        tintR: 0.092, tintG: 0.056, tintB: 0.056,
      });
    } else {
      const k = i - 10;
      const layer = Math.floor(k / 5); // 0..6
      const col = k % 5;
      const taper = 1.0 - (layer / 7) * 0.28;
      const x = (col - 2) * 0.84 * taper + (rng() - 0.5) * 0.22;
      const y = monoBaseY + 0.90 + layer * 0.72 + (rng() - 0.5) * 0.14;
      const z = MONO_Z + (rng() - 0.5) * 1.15;
      const radialAng = Math.atan2(z - MONO_Z, x);
      const blastMag = 4.2 + rng() * 8.6;
      pushShard({
        kind: 'monolith',
        x0: x, y0: y, z0: z,
        sx: (0.86 + rng() * 0.30) * taper, sy: 0.82 + rng() * 0.24, sz: (0.88 + rng() * 0.30) * taper,
        rx0: (rng() - 0.5) * 0.16, ry0: rng() * 3.14, rz0: (rng() - 0.5) * 0.16,
        tHit: MONO_T + rng() * 0.08,
        vx: Math.cos(radialAng) * blastMag + (x >= 0 ? 1 : -1) * 1.8,
        vy: 6.2 + layer * 1.05 + rng() * 5.2,
        vz: 3.2 + Math.abs(Math.sin(radialAng)) * 5.5 + rng() * 6.5,
        wx: (rng() - 0.5) * 9.5,
        wy: (rng() - 0.5) * 8.0,
        wz: (rng() - 0.5) * 9.5,
        phase: rng() * Math.PI * 2,
        tintR: 0.112, tintG: 0.064, tintB: 0.060,
      });
    }
  }

  // Group F1 — Levitating Ki Pebbles around Goku (36, indices 164..199)
  for (let i = 0; i < 36; i++) {
    const ang = i * 2.399963 + 0.5;
    let dist = 1.65 + (i % 9) * 0.38 + rng() * 0.25;
    let x = Math.cos(ang) * dist;
    let z = Math.sin(ang) * dist;
    if (Math.abs(x) < 1.3 && z > 0.2 && z < 8.0) x += x >= 0 ? 1.55 : -1.55;
    if (x > 0.8 && x < 4.5 && z > 0.8 && z < 5.0) x = -x - 0.7;
    const sc = 0.065 + rng() * 0.11;
    pushShard({
      kind: 'pebble',
      x0: x, y0: craterHeight(x, z) + sc * 0.4, z0: z,
      sx: sc, sy: sc * 0.78, sz: sc * 1.1,
      rx0: rng() * 3.14, ry0: rng() * 3.14, rz0: rng() * 3.14,
      tHit: 3.36,
      rotS: 0.8 + rng() * 1.4,
      phase: rng() * Math.PI * 2,
      tintR: 0.082, tintG: 0.052, tintB: 0.054,
    });
  }

  // Group F2 — Distant Wasteland Horizon Mesas (24, indices 200..223)
  // Deeply seated dark moody canyon silhouettes!
  for (let i = 0; i < 24; i++) {
    const ang = (i / 24) * Math.PI * 2 + (rng() - 0.5) * 0.14;
    const dist = 22.0 + rng() * 10.0;
    let x = Math.cos(ang) * dist;
    let z = Math.sin(ang) * dist;
    if (Math.abs(x) < 5.2 && z > 14.0) x += x >= 0 ? 5.8 : -5.8;
    const sx = 2.0 + rng() * 2.6;
    const sy = 2.2 + rng() * 4.2;
    const sz = 1.9 + rng() * 2.2;
    const y0 = craterHeight(x, z) + sy * 0.12;
    pushShard({
      kind: 'mesa',
      x0: x, y0, z0: z,
      sx, sy, sz,
      rx0: (rng() - 0.5) * 0.08, ry0: ang + rng() * 0.4, rz0: (rng() - 0.5) * 0.08,
      tHit: 999,
      phase: rng() * Math.PI * 2,
      tintR: 0.044, tintG: 0.026, tintB: 0.034,
    });
  }

  // -------------------------------------------------------------------------
  // 3. Terminal Impact Plasma Dome, Sky-Piercing Energy Pillar & Shockwave Rings
  // -------------------------------------------------------------------------
  const impactGroup = new THREE.Group();
  impactGroup.position.set(0, 1.35, MONO_Z);
  group.add(impactGroup);

  const domeCoreMat = new THREE.MeshBasicMaterial({
    color: initialPalette.core.clone(),
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const domeCore = new THREE.Mesh(new THREE.SphereGeometry(1.0, 28, 20), domeCoreMat);
  impactGroup.add(domeCore);

  const domeShellMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uColorIn: { value: initialPalette.inner.clone() },
      uColorOut: { value: initialPalette.outer.clone() },
    },
    vertexShader: `
      varying vec3 vNormalW;
      varying vec3 vViewPos;
      varying vec3 vLocal;
      uniform float uTime;
      void main() {
        vLocal = position;
        float boil = 1.0 + 0.08 * sin(position.x * 6.0 + uTime * 14.0) * cos(position.z * 6.0 - uTime * 11.0);
        vec4 wp = modelMatrix * vec4(position * boil, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vec4 mv = viewMatrix * wp;
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec3 vNormalW;
      varying vec3 vViewPos;
      varying vec3 vLocal;
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uColorIn;
      uniform vec3 uColorOut;
      void main() {
        float ndv = abs(dot(normalize(vNormalW), normalize(vViewPos)));
        float fres = pow(1.0 - ndv, 1.7);
        float bands = 0.65 + 0.35 * sin(vLocal.y * 10.0 - uTime * 18.0 + vLocal.x * 5.0);
        vec3 col = mix(uColorIn, uColorOut, fres * 0.72 + (1.0 - bands) * 0.25);
        gl_FragColor = vec4(col * 1.15, clamp((0.32 + fres * 0.68) * bands * uOpacity, 0.0, 0.88));
      }
    `,
  });
  const domeShell = new THREE.Mesh(new THREE.SphereGeometry(1.42, 32, 24), domeShellMat);
  impactGroup.add(domeShell);

  // Sky-piercing vertical eruption pillar rising 17m from the monolith crater
  const plumeMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uColor: { value: initialPalette.inner.clone() },
      uCore: { value: initialPalette.core.clone() },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vec4 mv = viewMatrix * wp;
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewPos;
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uColor;
      uniform vec3 uCore;
      void main() {
        float ndv = abs(dot(normalize(vNormalW), normalize(vViewPos)));
        float flow = 0.55 + 0.45 * sin(vUv.y * 18.0 - uTime * 15.0 + sin(vUv.x * 18.84) * 1.8);
        float mask = pow(ndv, 1.15) * smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.25, vUv.y);
        vec3 col = mix(uColor, uCore, pow(ndv, 2.2) * 0.65 * flow);
        gl_FragColor = vec4(col * 1.12, clamp(mask * flow * uOpacity, 0.0, 0.80));
      }
    `,
  });
  const plumeGeo = new THREE.CylinderGeometry(3.4, 1.45, 17.5, 32, 1, true);
  plumeGeo.translate(0, 7.6, 0);
  const impactPlume = new THREE.Mesh(plumeGeo, plumeMat);
  impactGroup.add(impactPlume);

  const impactLight = new THREE.PointLight(initialPalette.lightHex, 0, 28, 1.5);
  impactLight.position.set(0, 2.4, MONO_Z - 1.2);
  group.add(impactLight);

  // 3 Ground-Hugging GLSL Shockwave Rings
  const ringCfgs = [
    { x: 0, y: 0.14, z: 0.5, t0: 3.36, dur: 1.05, rMax: 16.0 },
    { x: 0, y: 0.15, z: 0.5, t0: 3.58, dur: 1.15, rMax: 14.5 },
    { x: 0, y: 0.18, z: MONO_Z, t0: MONO_T, dur: 1.35, rMax: 19.5 },
  ];
  const ringGeo = new THREE.PlaneGeometry(2.0, 2.0);
  ringGeo.rotateX(-Math.PI / 2);
  const shockRings = ringCfgs.map((cfg) => {
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: initialPalette.inner.clone() },
        uCore: { value: initialPalette.core.clone() },
        uOpacity: { value: 0 },
      },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec2 vUv;
        uniform vec3 uColor;
        uniform vec3 uCore;
        uniform float uOpacity;
        void main() {
          float d = length(vUv - 0.5) * 2.0;
          float band = exp(-pow((d - 0.84) * 14.0, 2.0));
          float wake = smoothstep(0.55, 0.84, d) * smoothstep(1.0, 0.88, d) * 0.42;
          float m = (band + wake) * smoothstep(1.0, 0.90, d);
          vec3 col = mix(uColor, uCore, band * 0.72);
          gl_FragColor = vec4(col * 1.25, clamp(m * uOpacity, 0.0, 0.86));
        }
      `,
    });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.position.set(cfg.x, cfg.y, cfg.z);
    mesh.visible = false;
    group.add(mesh);
    return { cfg, mesh, mat };
  });

  // -------------------------------------------------------------------------
  // 4. GPU Destruction Particle Systems (Dust Billows + Molten Magma Sparks)
  // -------------------------------------------------------------------------
  const smokeTex = makeSmokeTexture();
  const DUST_COUNT = 1200;
  const dGeo = new THREE.BufferGeometry();
  const dPos = new Float32Array(DUST_COUNT * 3);
  const dSeed = new Float32Array(DUST_COUNT * 3); // x=rand0, y=zone(0 rim, 1 trench, 2 monolith), z=rand1
  for (let i = 0; i < DUST_COUNT; i++) {
    dSeed[i * 3] = rng();
    dSeed[i * 3 + 1] = i < 260 ? 0 : (i < 640 ? 1 : 2);
    dSeed[i * 3 + 2] = rng();
  }
  dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  dGeo.setAttribute('aSeed', new THREE.BufferAttribute(dSeed, 3));
  const dMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uMap: { value: smokeTex },
      uTime: { value: 0 },
      uAge: { value: 0 },
      uCharge: { value: 0 },
      uFire: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.75) },
      uRimColor: { value: initialPalette.inner.clone() },
    },
    vertexShader: `
      attribute vec3 aSeed;
      uniform float uTime;
      uniform float uAge;
      uniform float uCharge;
      uniform float uFire;
      uniform float uPixelRatio;
      varying float vAlpha;
      varying float vLit;
      void main() {
        float zone = aSeed.y;
        float s0 = aSeed.x;
        float s1 = aSeed.z;
        float ang = s0 * 6.2831853;
        vec3 p = vec3(0.0, -50.0, 0.0);
        float size = 18.0;
        float alpha = 0.0;
        float lit = 0.0;

        if (zone < 0.5) {
          // Crater rim dust (r > 1.75 so Goku stays 100% crisp!)
          float life = fract(s1 + uTime * (0.28 + s0 * 0.24));
          float r = 1.75 + s0 * 2.4 + life * 1.4;
          p = vec3(cos(ang) * r, 0.12 + life * 1.85, sin(ang) * r);
          alpha = sin(life * 3.14159) * (0.14 + uCharge * 0.26 + uFire * 0.22);
          size = 30.0 + life * 48.0;
          lit = (0.35 + 0.65 * uFire) * (1.0 - life * 0.6);
        } else if (zone < 1.5) {
          // Carved trench flanking billowing smoke (z = 2..17)
          float z = 2.0 + s0 * 15.0;
          float tHit = 3.37 + (z / 20.0) * 0.42;
          float tau = uAge - tHit;
          if (tau > 0.0) {
            float life = fract(s1 + tau * (0.24 + s0 * 0.16));
            float side = mod(floor(s0 * 97.0), 2.0) < 0.5 ? -1.0 : 1.0;
            float spread = 1.35 + life * 2.6 + s1 * 0.8;
            p = vec3(side * spread, 0.15 + life * (3.4 + uFire * 1.2), z + (s1 - 0.5) * 1.6);
            alpha = sin(life * 3.14159) * smoothstep(0.0, 0.25, tau) * 0.34;
            size = 44.0 + life * 82.0;
            lit = (1.0 - life * 0.72) * (0.4 + 0.6 * uFire);
          }
        } else {
          // Towering monolith detonation mushroom smoke plume (z = 17.6)
          float tau = uAge - 3.74;
          if (tau > 0.0) {
            float life = fract(s1 + tau * (0.16 + s0 * 0.14));
            float stem = smoothstep(0.0, 0.55, life);
            float cap = smoothstep(0.55, 1.0, life);
            float r = (1.4 + s0 * 2.5) + cap * 5.2;
            p = vec3(cos(ang) * r, 0.5 + stem * 7.8 + cap * 3.4, 17.6 + sin(ang) * r * 0.82);
            alpha = sin(life * 3.14159) * smoothstep(0.0, 0.3, tau) * 0.44;
            size = 58.0 + life * 126.0;
            lit = smoothstep(0.65, 0.05, life) * (0.45 + 0.55 * uFire);
          }
        }
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(size * uPixelRatio * (5.2 / max(1.6, -mv.z)), 2.0, 148.0);
        vAlpha = alpha;
        vLit = lit;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform vec3 uRimColor;
      varying float vAlpha;
      varying float vLit;
      void main() {
        vec4 tx = texture2D(uMap, gl_PointCoord);
        float a = tx.a * vAlpha;
        if (a < 0.01) discard;
        vec3 ash = vec3(0.09, 0.068, 0.082);
        vec3 col = mix(ash, uRimColor * 0.58 + vec3(0.18, 0.09, 0.07), vLit * 0.65);
        gl_FragColor = vec4(col, a);
      }
    `,
  });
  const dustPoints = new THREE.Points(dGeo, dMat);
  dustPoints.frustumCulled = false;
  group.add(dustPoints);

  const SPARK_COUNT = 1400;
  const sGeo = new THREE.BufferGeometry();
  const sPos = new Float32Array(SPARK_COUNT * 3);
  const sSeed = new Float32Array(SPARK_COUNT * 3); // x=rand0, y=zone(0 arch, 1 trench, 2 monolith), z=rand1
  for (let i = 0; i < SPARK_COUNT; i++) {
    sSeed[i * 3] = rng();
    sSeed[i * 3 + 1] = i < 360 ? 0 : (i < 740 ? 1 : 2);
    sSeed[i * 3 + 2] = rng();
  }
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  sGeo.setAttribute('aSeed', new THREE.BufferAttribute(sSeed, 3));
  const sMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uAge: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.75) },
      uColorA: { value: initialPalette.inner.clone() },
      uColorB: { value: initialPalette.auraGold.clone() },
    },
    vertexShader: `
      attribute vec3 aSeed;
      uniform float uAge;
      uniform float uPixelRatio;
      varying float vAlpha;
      varying float vMix;
      void main() {
        float s0 = aSeed.x;
        float zone = aSeed.y;
        float s1 = aSeed.z;
        float ang = s0 * 6.2831853;
        float tHit = zone < 0.5 ? 3.55 : (zone < 1.5 ? 3.38 + s0 * 0.40 : 3.74);
        float tau = uAge - tHit;
        vec3 p = vec3(0.0, -50.0, 0.0);
        float alpha = 0.0;

        if (tau > 0.0) {
          float life = fract(s1 + tau * (0.36 + s0 * 0.30));
          float el = life * 1.45;
          vec3 origin = zone < 0.5
            ? vec3((s0 - 0.5) * 4.4, 2.2 + s1 * 1.4, 8.4)
            : (zone < 1.5
              ? vec3((mod(floor(s1 * 53.0), 2.0) < 0.5 ? -1.4 : 1.4), 0.25, 2.0 + s0 * 15.0)
              : vec3((s0 - 0.5) * 2.8, 1.8 + s1 * 3.0, 17.6));
          float spd = (zone > 1.5 ? 6.5 : 4.2) + s0 * 5.8;
          vec3 v = vec3(cos(ang) * spd * (zone > 1.5 ? 1.15 : 0.85), 4.8 + s1 * (zone > 1.5 ? 9.5 : 5.8), sin(ang) * spd * 0.72 + (zone > 1.5 ? 2.2 : 1.2));
          p = origin + v * el + vec3(0.0, -0.5 * 14.8 * el * el, 0.0);
          if (p.y < 0.1) p.y = 0.1 + abs(p.y - 0.1) * 0.35; // Analytical ground bounce!
          alpha = (1.0 - life) * smoothstep(0.0, 0.08, tau) * 0.92;
        }
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((2.4 + 4.8 * s1) * uPixelRatio * (4.8 / max(1.0, -mv.z)), 1.5, 16.0);
        vAlpha = alpha;
        vMix = s1;
      }
    `,
    fragmentShader: `
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying float vAlpha;
      varying float vMix;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        if (d > 0.5) discard;
        float g = pow(1.0 - d * 2.0, 2.0);
        vec3 col = mix(uColorA, uColorB, vMix);
        col = mix(col, vec3(1.0), pow(1.0 - d * 2.0, 3.8) * 0.65);
        gl_FragColor = vec4(col * 1.4, g * vAlpha);
      }
    `,
  });
  const sparkPoints = new THREE.Points(sGeo, sMat);
  sparkPoints.frustumCulled = false;
  group.add(sparkPoints);

  // Scratch objects (ZERO per-frame heap allocations!)
  const dummyObj = new THREE.Object3D();
  const shockWorldPos = new THREE.Vector3(0, 1.35, MONO_Z);
  const G = -14.8;
  const RESTITUTION = 0.34;
  const FRICTION = 0.58;

  // Closed-form multi-bounce ballistic trajectory
  const outPos = [0, 0, 0];
  function evalBallistic(x0, y0, z0, vx, vy, vz, tau, floorY) {
    if (tau <= 0) {
      outPos[0] = x0; outPos[1] = y0; outPos[2] = z0;
      return;
    }
    const h0 = Math.max(0, y0 - floorY);
    const disc = vy * vy - 2 * G * h0;
    const t1 = (-vy - Math.sqrt(Math.max(0, disc))) / G;
    if (tau <= t1) {
      outPos[0] = x0 + vx * tau;
      outPos[1] = y0 + vy * tau + 0.5 * G * tau * tau;
      outPos[2] = z0 + vz * tau;
      return;
    }
    // First bounce
    const x1 = x0 + vx * t1;
    const z1 = z0 + vz * t1;
    const vy1 = Math.abs(vy + G * t1) * RESTITUTION;
    const vx1 = vx * FRICTION;
    const vz1 = vz * FRICTION;
    const tB = tau - t1;
    const t2 = Math.max(0, (-2 * vy1) / G);
    if (tB <= t2) {
      outPos[0] = x1 + vx1 * tB;
      outPos[1] = floorY + Math.max(0, vy1 * tB + 0.5 * G * tB * tB);
      outPos[2] = z1 + vz1 * tB;
    } else {
      // Settled rubble on crater floor
      outPos[0] = x1 + vx1 * t2;
      outPos[1] = floorY;
      outPos[2] = z1 + vz1 * t2;
    }
  }

  function applyPalette(pal) {
    groundMat.uniforms.uGlowColor.value.copy(pal.inner);
    groundMat.uniforms.uAuraColor.value.copy(pal.aura);
    groundMat.uniforms.uCoreColor.value.copy(pal.core);
    rockMat.uniforms.uGlowColor.value.copy(pal.inner);
    rockMat.uniforms.uCoreColor.value.copy(pal.core);
    rockMat.uniforms.uAuraColor.value.copy(pal.aura);
    domeCoreMat.color.copy(pal.core);
    domeShellMat.uniforms.uColorIn.value.copy(pal.inner);
    domeShellMat.uniforms.uColorOut.value.copy(pal.outer);
    plumeMat.uniforms.uColor.value.copy(pal.inner);
    plumeMat.uniforms.uCore.value.copy(pal.core);
    impactLight.color.setHex(pal.lightHex);
    shockRings.forEach((r) => {
      r.mat.uniforms.uColor.value.copy(pal.inner);
      r.mat.uniforms.uCore.value.copy(pal.core);
    });
    dMat.uniforms.uRimColor.value.copy(pal.inner);
    sMat.uniforms.uColorA.value.copy(pal.inner);
    sMat.uniforms.uColorB.value.copy(pal.auraGold);
  }

  function rebuild() {
    maxAge = 0;
    rebuildT = 0.0;
  }

  function update(t, u, charge, fire, recoil, energy, dt, isQaLocked) {
    // Handle smooth rebuild animation (0.35s)
    if (rebuildT < 1.0) {
      rebuildT = Math.min(1.0, rebuildT + dt / 0.35);
    }
    const rbEase = rebuildT * rebuildT * (3 - 2 * rebuildT);

    let activeAge;
    if (isQaLocked) {
      activeAge = u;
      maxAge = u;
    } else if (persist) {
      if (u > maxAge) maxAge = u;
      activeAge = maxAge;
    } else {
      activeAge = u;
      maxAge = u;
    }

    // Progressive terrain deformation values
    const chargeProgress = smoothstepJS(0.35, 3.05, activeAge);
    const blastAge = Math.max(0, activeAge - 3.36);
    const craterDepth = (chargeProgress * 0.65 + smoothstepJS(3.36, 3.9, activeAge) * 0.65) * rbEase;
    const trenchZ = (activeAge >= 3.36 ? Math.min(22.0, (activeAge - 3.36) * 44.0 + 1.2) : 0.0) * rbEase;
    const trenchDepth = smoothstepJS(3.36, 4.15, activeAge) * 1.15 * rbEase;
    const impactDepth = smoothstepJS(MONO_T - 0.05, MONO_T + 0.65, activeAge) * 1.22 * rbEase;
    const scorch = Math.min(1.0, Math.max(chargeProgress * 0.45, smoothstepJS(3.36, 4.8, activeAge))) * rbEase;
    lastTrenchZ = trenchZ;

    groundMat.uniforms.uTime.value = t;
    groundMat.uniforms.uCharge.value = charge;
    groundMat.uniforms.uFire.value = fire;
    groundMat.uniforms.uCraterDepth.value = craterDepth;
    groundMat.uniforms.uTrenchDepth.value = trenchDepth;
    groundMat.uniforms.uTrenchZ.value = trenchZ;
    groundMat.uniforms.uImpactDepth.value = impactDepth;
    groundMat.uniforms.uScorch.value = scorch;
    groundMat.uniforms.uDestrPower.value = destrPower;

    rockMat.uniforms.uFire.value = fire;
    rockMat.uniforms.uCharge.value = charge;
    rockMat.uniforms.uTrenchZ.value = trenchZ;

    // 224-shard SE(3) pose & rotation twist computation -> single WASM batch call!
    const tw = debrisBatch.twists;
    let damagedCount = 0;
    const totalDestructible = 148; // slabs + pillars + arch + monolith upper shards

    for (let i = 0; i < N_SHARDS; i++) {
      const m = meta[i];
      const o = i * 6;
      let rx = m.rx0, ry = m.ry0, rz = m.rz0;
      let px = m.x0, py = m.y0, pz = m.z0;
      let heat = 0;

      if (m.kind === 'craterSlab') {
        const up = smoothstepJS(0.45, 3.05, activeAge);
        const vib = Math.sin(t * 28.0 + m.phase) * 0.025 * charge * (1.0 - fire);
        const lift = up * (0.28 + 0.14 * Math.sin(m.phase)) * destrPower * 0.8 + vib;
        const tilt = up * m.tiltTarget;
        // Tilt radially outward around tangent axis
        rx = m.rx0 - m.radZ * tilt;
        rz = m.rz0 + m.radX * tilt;
        py = m.y0 + lift;
        px = m.x0 + m.radX * up * 0.18;
        pz = m.z0 + m.radZ * up * 0.18;
        heat = up * (0.20 + charge * 0.22 + fire * 0.28);
        if (up > 0.25) damagedCount++;

        if (m.loose && activeAge > m.tHit) {
          const tau = (activeAge - m.tHit) * rbEase;
          const floorY = craterHeight(px, pz) + m.sy * 0.55;
          evalBallistic(px, py, pz, m.vx * destrPower * 0.75, m.vy * destrPower * 0.7, m.vz * destrPower * 0.75, tau, floorY);
          px = outPos[0]; py = outPos[1]; pz = outPos[2];
          rx += m.wx * Math.min(tau, 1.4);
          ry += m.wy * Math.min(tau, 1.4);
          rz += m.wz * Math.min(tau, 1.4);
          heat = Math.max(heat, 0.72 * Math.exp(-tau * 0.55));
        }
      } else if (m.kind === 'trenchSlab' || m.kind === 'pillar' || m.kind === 'archCol' || m.kind === 'archSpan' || m.kind === 'monolith') {
        const tau = activeAge > m.tHit ? (activeAge - m.tHit) : 0;
        if (tau > 0) {
          damagedCount++;
          const floorY = craterHeight(m.x0 + m.vx * 0.4, m.z0 + m.vz * 0.4) + Math.min(m.sx, m.sy, m.sz) * 0.65;
          const pScale = 0.55 + destrPower * 0.42;
          evalBallistic(m.x0, m.y0, m.z0, m.vx * pScale, m.vy * pScale, m.vz * pScale, tau * rbEase, floorY);
          px = outPos[0]; py = outPos[1]; pz = outPos[2];
          const spinT = Math.min(tau, 1.55) * rbEase;
          rx = m.rx0 + m.wx * spinT;
          ry = m.ry0 + m.wy * spinT;
          rz = m.rz0 + m.wz * spinT;
          heat = Math.exp(-tau * 0.42) * (0.58 + 0.34 * Math.min(1, fire + 0.2));
        } else if (m.kind === 'monolith' && fire > 0.1 && trenchZ > MONO_Z - 6.0) {
          // Pre-impact tremble right before beam hits monolith
          const sh = 0.04 * fire;
          px += Math.sin(t * 48.0 + m.phase) * sh;
        }
      } else if (m.kind === 'anchor') {
        const hit = activeAge > m.tHit;
        if (hit) {
          const tau = activeAge - m.tHit;
          heat = 0.16 + 0.46 * Math.exp(-tau * 0.35);
          damagedCount += 0.35;
        }
      } else if (m.kind === 'pebble') {
        const lift = (charge * 0.68 + fire * 1.15) * (0.45 + 0.55 * Math.sin(m.phase * 1.7));
        const bob = Math.sin(t * 2.2 + m.phase) * 0.14 * (charge + fire);
        const push = fire * Math.max(0, Math.sin(m.phase)) * 0.58 * destrPower;
        px = m.x0 + (m.x0 >= 0 ? 1 : -1) * push;
        py = m.y0 + 0.04 + lift * 1.35 + bob;
        pz = m.z0 + push * 1.4;
        rx = m.rx0 + t * m.rotS;
        ry = m.ry0 + t * m.rotS * 0.7;
        rz = m.rz0 + t * m.rotS * 0.4;
        heat = charge * 0.08 + fire * 0.22;
      } else if (m.kind === 'mesa') {
        heat = 0.0;
      }

      // Smooth reassembly lerp during rebuild()
      if (rebuildT < 1.0 && m.kind !== 'mesa' && m.kind !== 'pebble') {
        px = m.x0 + (px - m.x0) * rbEase;
        py = m.y0 + (py - m.y0) * rbEase;
        pz = m.z0 + (pz - m.z0) * rbEase;
        rx = m.rx0 + (rx - m.rx0) * rbEase;
        ry = m.ry0 + (ry - m.ry0) * rbEase;
        rz = m.rz0 + (rz - m.rz0) * rbEase;
        heat *= rbEase;
      }

      // Store temporary position into dummy scratch via arrays -> wait: setMatrixAt after WASM run!
      m.px = px; m.py = py; m.pz = pz;
      tw[o] = 0; tw[o + 1] = 0; tw[o + 2] = 0;
      tw[o + 3] = rx; tw[o + 4] = ry; tw[o + 5] = rz;
      aHeat[i] = Math.max(0, Math.min(1, heat));
    }

    // SINGLE batched WASM SE(3) exp call driving all 224 debris bodies!
    const t0 = performance.now();
    debrisBatch.run(N_SHARDS);
    lastDebrisBatchMs = performance.now() - t0;

    const pArr = debrisBatch.poses;
    for (let i = 0; i < N_SHARDS; i++) {
      const m = meta[i];
      const po = i * 7;
      dummyObj.position.set(m.px, m.py, m.pz);
      dummyObj.quaternion.set(pArr[po + 1], pArr[po + 2], pArr[po + 3], pArr[po]);
      dummyObj.scale.set(m.sx, m.sy, m.sz);
      dummyObj.updateMatrix();
      shards.setMatrixAt(i, dummyObj.matrix);
    }
    shards.instanceMatrix.needsUpdate = true;
    heatAttr.needsUpdate = true;

    lastDamagePct = Math.min(100, Math.round((damagedCount / totalDestructible) * 100));

    // Terminal Impact Plasma Dome & Vertical Eruption Pillar (z = 17.6)
    const impAge = activeAge - (MONO_T - 0.04);
    const domeFade = smoothstepJS(0.18, 0.58, fire);
    const impActive = impAge > 0 && domeFade > 0.01 && rbEase > 0.2;
    impactGroup.visible = impActive;
    let flashIntensity = 0;
    if (impActive) {
      const grow = smoothstepJS(0.0, 0.35, impAge);
      const pulse = 0.92 + 0.14 * Math.sin(t * 24.0) + 0.06 * Math.cos(t * 37.0);
      const rDome = (0.55 + grow * 3.15) * pulse * Math.min(1.25, 0.72 + energy * 0.3);
      domeCore.scale.setScalar(rDome * 0.68);
      domeCoreMat.opacity = Math.min(0.9, domeFade * 0.88 * grow);
      domeShell.scale.setScalar(rDome * 0.96);
      domeShellMat.uniforms.uTime.value = t;
      domeShellMat.uniforms.uOpacity.value = Math.min(0.86, domeFade * 0.82 * grow);

      const pRise = smoothstepJS(0.04, 0.85, impAge);
      impactPlume.scale.set(0.65 + pRise * 0.65, 0.15 + pRise * 1.15, 0.65 + pRise * 0.65);
      plumeMat.uniforms.uTime.value = t;
      plumeMat.uniforms.uOpacity.value = Math.min(0.76, domeFade * 0.68 * pRise);

      impactLight.intensity = domeFade * (4.5 + 3.2 * grow) * energy;
      flashIntensity = Math.exp(-Math.pow((impAge - 0.09) * 10.5, 2.0)) * 0.52;
    } else {
      impactLight.intensity = 0;
    }

    // 3 Expanding Ground-Hugging Shockwave Rings
    let shockProgress = 0;
    for (let i = 0; i < shockRings.length; i++) {
      const sr = shockRings[i];
      const age = activeAge - sr.cfg.t0;
      if (age >= 0 && age <= sr.cfg.dur && rbEase > 0.3) {
        const k = age / sr.cfg.dur;
        const rad = 0.7 + Math.pow(k, 0.72) * sr.cfg.rMax;
        sr.mesh.visible = true;
        sr.mesh.scale.set(rad, 1, rad);
        sr.mat.uniforms.uOpacity.value = (1.0 - k) * (1.0 - k) * 0.82;
        if (i === 2) {
          shockProgress = k;
          shockWorldPos.set(0, 1.35, MONO_Z);
        } else if (i === 0 && shockProgress === 0) {
          shockProgress = k * 0.65;
          shockWorldPos.set(0, 1.1, 0.5);
        }
      } else {
        sr.mesh.visible = false;
      }
    }

    // GPU Dust Billows & Ballistic Molten Sparks
    dMat.uniforms.uTime.value = t;
    dMat.uniforms.uAge.value = activeAge * rbEase;
    dMat.uniforms.uCharge.value = charge;
    dMat.uniforms.uFire.value = fire;
    sMat.uniforms.uAge.value = activeAge * rbEase;

    return {
      damagePct: lastDamagePct,
      debrisBatchMs: lastDebrisBatchMs,
      shockProgress,
      shockWorldPos,
      flashIntensity,
      trenchZ,
      blastAge,
      impAge,
    };
  }

  return {
    group,
    shardsCount: N_SHARDS,
    update,
    applyPalette,
    rebuild,
    setPersist: (val) => { persist = Boolean(val); if (!persist) maxAge = 0; },
    setPower: (val) => { destrPower = Math.max(0.4, Math.min(2.0, Number(val) || 1.25)); },
    getState: () => ({
      damagePct: lastDamagePct,
      shardsCount: N_SHARDS,
      persist,
      power: destrPower,
      debrisBatchMs: lastDebrisBatchMs,
      trenchZ: lastTrenchZ,
    }),
  };
}
