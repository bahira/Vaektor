// Sculpted HD-2D world: Levier Hamlet, River Bridge, Ruins of Knowledge, Sanctuary of the Levier-IA Tree.
// Real painted assets everywhere (zero box/canvas placeholders), seamless misty mountain/forest horizon,
// GLSL river, XPBD cloth banners (engine/cloth.mjs), Runic Seals + conduit beams + Arcane Barrier + 3D waypoint.
import * as THREE from '../vendor/three.module.js';
import { createClothGrid, stepCloth } from '../engine/cloth.mjs';
import { createBillboardEntity, loadSpriteTex, createSssSpriteMaterial } from './sprites.mjs';

export const ELDER_POS = { x: 3.3, z: 24.4 };
export const STELE_POS = { x: -4.2, z: 6.4 };
export const SHRINE_POS = { x: -6.8, z: 4.4 };
export const CHEST_POS = { x: 6.8, z: 4.4 };
export const ARCADE_PORTALS = [
  { id: 'arcade-hub',  x: -6.0, z: 29.0, radius: 1.85, label: 'Gold Saucer Hub',   shortTag: 'ARCADE', color: '#f5cb5c', href: 'arcade.html',                                portal: 'secret-of-levier-ia-hub', marquee: 'ARCADE' },
  { id: 'amber-vigil', x: -2.0, z: 30.2, radius: 1.85, label: 'Tavern Oracle',     shortTag: 'ORACLE', color: '#ffad52', href: 'games/amber-vigil/Amber-Vigil.html',         portal: 'tavern-oracle',           marquee: 'ORACLE' },
  { id: 'neon-coven',  x:  2.0, z: 30.2, radius: 1.85, label: 'Black Static Club', shortTag: 'COVEN',  color: '#d97aff', href: 'games/neon-coven/index.html',                portal: 'black-static',            marquee: 'COVEN' },
  { id: 'ashen-veil',  x:  6.0, z: 29.0, radius: 1.85, label: '4v4 Colosseum',     shortTag: 'ARENA',  color: '#5ef5eb', href: 'games/ashen-veil/Ashen_Veil_Arene_4v4.html', portal: 'colosseum-4v4',           marquee: 'ARENA' },
];
export const SEAL_POSITIONS = [
  { x: -6.8, z: -3.2, label: 'Sovereignty Seal' },
  { x: 6.8, z: -3.2, label: 'Operational AI Seal' },
];

export function riverCenterZ(x) {
  return 12.2 + Math.sin(x * 0.12) * 1.4;
}

export function getSurfaceType(x, z) {
  if (Math.abs(x) <= 2.95 && z >= 9.35 && z <= 15.15) return 'wood';
  if (Math.hypot(x, z + 21) < 10.2) return 'stone';
  if (Math.abs(x) < 7.8 && Math.abs(z - 0.5) < 7.8) return 'stone';
  if (Math.hypot(x, z - 25.8) < 5.6) return 'stone';
  return 'grass';
}

export function getClimateAt(x, z) {
  if (x > 22 && z >= 8) return 'desert';
  if (x < -22 && z < 8) return 'tundra';
  if (x < -22 && z >= 12) return 'volcano';
  if (x > 22 && z < 5) return 'storm';
  return 'temperate';
}

export function getZoneName(z, x = 0) {
  if (x > 22 && z >= 8) return 'Ochre Desert';
  if (x < -22 && z < 8) return 'Boreal Tundra';
  if (x < -22 && z >= 12) return 'Obsidian Caldera';
  if (x > 22 && z < 5) return 'Storm Marsh';
  if (z < -11.5) return 'Sanctuary of the Levier-IA Tree';
  if (x < -14.5 && z < 8.5) return 'Catacomb Entrance';
  if (z < 9.4) return 'Ruins of Knowledge';
  if (z < 20.5) return x > 10.5 ? 'River Ford' : 'River Bridge';
  if (x < -13.5) return 'Emerald Grove';
  if (x > 15.5) return "Travelers' Camp";
  return 'Levier Hamlet';
}

function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function getTerrainHeight(x, z) {
  // Base rolling meadow hills
  let h = Math.sin(x * 0.085) * Math.cos(z * 0.09) * 0.28 + Math.sin((x + z) * 0.05) * 0.16;

  // Flatten playable central corridor
  const corr = Math.min(1, Math.max(0, (Math.abs(x) - 10) / 14));
  h *= (0.28 + 0.72 * corr);

  // Flat cozy village square around (0, 26.5)
  const vDist = Math.hypot(x, z - 26.5);
  const villageFlat = 1.0 - smoothstep(6.0, 12.5, vDist);
  h *= (1.0 - villageFlat * 0.85);

  // Raised circular Sanctuary Boss Arena at (0, -21)
  const dxA = x, dzA = z + 21;
  const distA = Math.hypot(dxA, dzA);
  const arenaMask = 1.0 - smoothstep(9.6, 12.8, distA);
  // Smooth connecting stone ramp at x in [-3.8, 3.8], z in [-13.8, -8.8]
  const rampZ = smoothstep(-8.6, -13.2, z);
  const rampX = 1.0 - smoothstep(2.8, 4.6, Math.abs(x));
  const rampH = rampZ * rampX * 1.05;
  h = Math.max(h * (1.0 - arenaMask), arenaMask * 1.05);
  if (z > -14.2 && z < -8.0) h = Math.max(h, rampH);

  // Sculpted amphitheater hillside collar pushed outward beyond all 4 outer climate plains
  const bowlX = Math.max(0, Math.abs(x) - 52);
  const bowlN = Math.max(0, -44.0 - z);
  const bowlS = Math.max(0, z - 48.0);
  if (bowlX > 0) h += bowlX * bowlX * 0.025 + bowlX * 0.14;
  if (bowlN > 0) h += bowlN * bowlN * 0.036 + bowlN * 0.24;
  if (bowlS > 0) h += bowlS * bowlS * 0.03 + bowlS * 0.14;

  // Carve winding Mana River bed
  const rz = riverCenterZ(x);
  const rDist = Math.abs(z - rz);
  if (rDist < 3.8) {
    const carve = 1.0 - smoothstep(1.3, 3.8, rDist);
    h -= carve * 1.22;
  }

  return h;
}

export function getWalkHeight(x, z) {
  const th = getTerrainHeight(x, z);
  // Timber bridge deck override
  if (Math.abs(x) <= 2.95 && z >= 9.35 && z <= 15.15) {
    const t = Math.abs(z - 12.25) / 2.9;
    const arch = Math.cos(Math.min(1, t) * Math.PI * 0.5) * 0.36;
    return Math.max(th, 0.28 + arch);
  }
  return th;
}

export function clampWorldPos(x, z, radius = 0.65, barrierOpen = true) {
  let nx = Math.max(-52.0 + radius, Math.min(52.0 - radius, x));
  let nz = Math.max(-42.0 + radius, Math.min(48.0 - radius, z));

  // Keep player out of deep river unless crossing timber bridge, east ford, or outer biome crossings
  const rz = riverCenterZ(nx);
  const onBridge = Math.abs(nx) <= 2.52;
  const onEastFord = nx >= 12.6 && nx <= 16.8;
  const onOuterCrossing = Math.abs(nx) >= 25.0;
  if (!onBridge && !onEastFord && !onOuterCrossing) {
    const dz = nz - rz;
    const minDist = 2.05 + radius;
    if (Math.abs(dz) < minDist) {
      nz = dz >= 0 ? rz + minDist : rz - minDist;
    }
  }

  // Arcane Sanctuary Barrier blocks north ramp from the south until 2/2 Runic Seals are ignited
  // (never pull entities already inside the Sanctuary z <= -13.5 south through the barrier!)
  if (!barrierOpen && Math.abs(nx) < 10.5 && nz < -10.6 + radius && nz > -13.5) {
    nz = -10.6 + radius;
  }

  // Keep out of the colossal Mana Tree trunk base
  const tx = nx, tz = nz + 29.8;
  const td = Math.hypot(tx, tz);
  if (td < 3.25 + radius) {
    const inv = (3.25 + radius) / Math.max(td, 0.001);
    nx = tx * inv;
    nz = -29.8 + tz * inv;
  }

  return [nx, nz];
}

function makeLanternPost(woodMat, glowMat) {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 2.35, 7), woodMat);
  post.position.y = 1.15;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.08), woodMat);
  arm.position.set(0.24, 2.25, 0);
  const swing = new THREE.Group();
  swing.position.set(0.46, 2.22, 0);
  const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), glowMat);
  lantern.position.set(0, -0.2, 0);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.16, 4), woodMat);
  cap.position.set(0, -0.02, 0);
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(0.36, 10, 8),
    new THREE.MeshBasicMaterial({
      color: '#ffce6b', transparent: true, opacity: 0.24,
      blending: THREE.AdditiveBlending, depthWrite: false,
    })
  );
  halo.position.set(0, -0.2, 0);
  swing.add(lantern, cap, halo);
  g.add(post, arm, swing);
  g.userData.swing = swing;
  return g;
}

function makeBeamBetween(p0, p1, color = '#46f5e6') {
  const start = new THREE.Vector3(p0[0], p0[1], p0[2]);
  const end = new THREE.Vector3(p1[0], p1[1], p1[2]);
  const dir = new THREE.Vector3().subVectors(end, start);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(0.12, 0.18, len, 10, 1, true);
  const mat = new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.0, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.copy(start).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  m.visible = false;
  return m;
}

export function buildManaWorld(scene, assetsDir = './assets/levier-ia/') {
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const grassCol = loadSpriteTex(assetsDir + 'tex-grass-col.webp', true, true);
  const grassNrm = loadSpriteTex(assetsDir + 'tex-grass-nrm.webp', false, true);
  const stoneCol = loadSpriteTex(assetsDir + 'tex-stone-col.webp', true, true);
  const stoneNrm = loadSpriteTex(assetsDir + 'tex-stone-nrm.webp', false, true);
  const woodCol = loadSpriteTex(assetsDir + 'tex-wood-col.webp', true, true);
  const woodNrm = loadSpriteTex(assetsDir + 'tex-wood-nrm.webp', false, true);
  const sandCol = loadSpriteTex(assetsDir + 'tex-sand-col.webp', true, true);
  const sandNrm = loadSpriteTex(assetsDir + 'tex-sand-nrm.webp', false, true);
  const snowCol = loadSpriteTex(assetsDir + 'tex-snow-col.webp', true, true);
  const snowNrm = loadSpriteTex(assetsDir + 'tex-snow-nrm.webp', false, true);
  const lavaCol = loadSpriteTex(assetsDir + 'tex-lava-col.webp', true, true);
  const lavaNrm = loadSpriteTex(assetsDir + 'tex-lava-nrm.webp', false, true);
  const skyTex = loadSpriteTex(assetsDir + 'sky-horizon.jpg', true, false);
  const manaTreeTex = loadSpriteTex(assetsDir + 'mana-tree.webp', true, false);
  const canopyTex = loadSpriteTex(assetsDir + 'tree-canopy.webp', true, false);
  const shrineTex = loadSpriteTex(assetsDir + 'shrine.webp', true, false);
  const cottageTex = loadSpriteTex(assetsDir + 'cottage.webp', true, false);
  const elderTex = loadSpriteTex(assetsDir + 'elder.webp', true, false);
  const chestTex = loadSpriteTex(assetsDir + 'chest.webp', true, false);
  const chestOpenTex = loadSpriteTex(assetsDir + 'chest-open.webp', true, false);
  const bushTex = loadSpriteTex(assetsDir + 'bush.webp', true, false);
  const sealTex = loadSpriteTex(assetsDir + 'seal-pillar.webp', true, false);
  const rockTex = loadSpriteTex(assetsDir + 'rock-cluster.webp', true, false);
  const bannerTex = loadSpriteTex(assetsDir + 'banner-tapestry.webp', true, false);

  const FOG_COL = '#c4dfd4';

  // 1. Panoramic Hiroo Isono watercolor sky dome
  const skyGeo = new THREE.SphereGeometry(165, 36, 20);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: {
      uSky: { value: skyTex },
      uFogColor: { value: new THREE.Color(FOG_COL) },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uSky;
      uniform vec3 uFogColor;
      uniform float uTime;
      varying vec3 vDir;
      void main() {
        float u = fract(atan(vDir.x, -vDir.z) / (2.0 * 3.14159265) + 0.5);
        float v = clamp(vDir.y * 1.32 + 0.24, 0.02, 0.98);
        vec3 col = texture2D(uSky, vec2(u, v)).rgb;
        float horizonGlow = pow(max(0.0, 1.0 - abs(vDir.y - 0.05) * 2.6), 2.8);
        col += vec3(0.24, 0.17, 0.07) * horizonGlow;
        float mistBand = 1.0 - smoothstep(-0.08, 0.16, vDir.y);
        col = mix(col, uFogColor, mistBand * 0.72);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });
  worldGroup.add(new THREE.Mesh(skyGeo, skyMat));

  // 1b. Distant misty mountain & ridge silhouette ring
  const ridgeGeo = new THREE.CylinderGeometry(102, 108, 34, 64, 1, true);
  const ridgeMat = new THREE.ShaderMaterial({
    uniforms: {
      uFogColor: { value: new THREE.Color(FOG_COL) },
    },
    transparent: true,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vDir;
      void main() {
        vUv = uv;
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uFogColor;
      varying vec2 vUv;
      varying vec3 vDir;
      void main() {
        float ang = atan(vDir.x, -vDir.z);
        float peak1 = 0.42 + 0.16 * sin(ang * 5.0 + 0.8) + 0.09 * cos(ang * 11.0 - 0.3) + 0.05 * sin(ang * 19.0);
        float peak2 = 0.28 + 0.11 * cos(ang * 7.0 + 1.4) + 0.06 * sin(ang * 15.0 + 0.6);
        float m1 = smoothstep(peak1 + 0.04, peak1 - 0.03, vUv.y);
        float m2 = smoothstep(peak2 + 0.04, peak2 - 0.03, vUv.y);
        vec3 farCol = mix(vec3(0.46, 0.64, 0.62), uFogColor, 0.52);
        vec3 nearCol = mix(vec3(0.28, 0.46, 0.38), uFogColor, 0.34);
        vec3 col = mix(farCol, nearCol, m2);
        float alpha = max(m1 * 0.86, m2 * 0.96);
        alpha *= smoothstep(0.0, 0.12, vUv.y + 0.08);
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const ridgeMesh = new THREE.Mesh(ridgeGeo, ridgeMat);
  ridgeMesh.position.y = 10.0;
  worldGroup.add(ridgeMesh);

  // 2. Sculpted multi-biome vertex-blended PBR terrain (220×220: Grass, Stone, Desert Sand, Tundra Snow, Volcanic Lava, Storm Marsh)
  const TERRAIN_SZ = 220;
  const SEG = 156;
  const tGeo = new THREE.PlaneGeometry(TERRAIN_SZ, TERRAIN_SZ, SEG, SEG);
  tGeo.rotateX(-Math.PI * 0.5);
  const posAttr = tGeo.attributes.position;
  const weights = new Float32Array(posAttr.count * 3); // r=stone, g=sand/bank, b=sunlit moss
  const biomes = new Float32Array(posAttr.count * 4);  // r=desert, g=tundra, b=volcano, a=storm
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = getTerrainHeight(x, z);
    posAttr.setY(i, y);

    const distA = Math.hypot(x, z + 21);
    const arenaStone = 1.0 - smoothstep(8.2, 10.6, distA);
    const ruinsBox = (1.0 - smoothstep(4.8, 9.2, Math.abs(x))) * (1.0 - smoothstep(5.4, 9.2, Math.abs(z - 0.4)));
    const rampStone = (1.0 - smoothstep(2.4, 3.8, Math.abs(x))) * smoothstep(-8.2, -9.8, z) * (1.0 - smoothstep(-13.4, -14.8, z));
    const meadowPath = (1.0 - smoothstep(1.4, 2.9, Math.abs(x))) * smoothstep(14.0, 15.8, z) * (1.0 - smoothstep(27.5, 30.5, z));
    const villageSq = 1.0 - smoothstep(3.8, 7.6, Math.hypot(x, z - 25.8));
    const cataPath = (1.0 - smoothstep(1.2, 2.8, Math.abs(z - 4.5))) * smoothstep(-8.0, -10.0, x) * (1.0 - smoothstep(-20.5, -23.5, x));
    const stoneW = Math.min(1.0, Math.max(arenaStone, ruinsBox * 0.92, rampStone * 0.95, meadowPath * 0.68, villageSq * 0.72, cataPath * 0.8));

    const rDist = Math.abs(z - riverCenterZ(x));
    const bankW = 1.0 - smoothstep(1.5, 3.7, rDist);
    const mossW = 0.5 + 0.5 * Math.sin(x * 0.14) * Math.cos(z * 0.11);

    weights[i * 3] = stoneW;
    weights[i * 3 + 1] = bankW;
    weights[i * 3 + 2] = mossW;

    biomes[i * 4]     = smoothstep(17.0, 24.0, x) * smoothstep(3.0, 11.0, z);       // Desert d'Ocre (SE)
    biomes[i * 4 + 1] = smoothstep(-17.0, -24.0, x) * (1.0 - smoothstep(2.0, 9.0, z)); // Toundra Boréale (NW)
    biomes[i * 4 + 2] = smoothstep(-17.0, -24.0, x) * smoothstep(9.0, 16.0, z);    // Caldeira d'Obsidienne (SW)
    biomes[i * 4 + 3] = smoothstep(17.0, 24.0, x) * (1.0 - smoothstep(0.0, 7.5, z));   // Marais des Tempêtes (NE)
  }
  tGeo.setAttribute('aWeight', new THREE.BufferAttribute(weights, 3));
  tGeo.setAttribute('aBiome', new THREE.BufferAttribute(biomes, 4));
  tGeo.computeVertexNormals();

  const terrainMat = new THREE.ShaderMaterial({
    uniforms: {
      uGrassCol: { value: grassCol },
      uGrassNrm: { value: grassNrm },
      uStoneCol: { value: stoneCol },
      uStoneNrm: { value: stoneNrm },
      uSandCol: { value: sandCol },
      uSandNrm: { value: sandNrm },
      uSnowCol: { value: snowCol },
      uSnowNrm: { value: snowNrm },
      uLavaCol: { value: lavaCol },
      uLavaNrm: { value: lavaNrm },
      uSunDir: { value: new THREE.Vector3(0.55, 0.78, -0.35).normalize() },
      uSunCol: { value: new THREE.Color('#fff0c8') },
      uAmbCol: { value: new THREE.Color('#5a7e6e') },
      uFogColor: { value: new THREE.Color(FOG_COL) },
      uFogDensity: { value: 0.0085 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aWeight;
      attribute vec4 aBiome;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vPosW;
      varying vec3 vWeight;
      varying vec4 vBiome;
      void main() {
        vUv = uv * 24.0;
        vWeight = aWeight;
        vBiome = aBiome;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vPosW = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uGrassCol;
      uniform sampler2D uGrassNrm;
      uniform sampler2D uStoneCol;
      uniform sampler2D uStoneNrm;
      uniform sampler2D uSandCol;
      uniform sampler2D uSandNrm;
      uniform sampler2D uSnowCol;
      uniform sampler2D uSnowNrm;
      uniform sampler2D uLavaCol;
      uniform sampler2D uLavaNrm;
      uniform vec3 uSunDir;
      uniform vec3 uSunCol;
      uniform vec3 uAmbCol;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vPosW;
      varying vec3 vWeight;
      varying vec4 vBiome;

      void main() {
        float wStone = smoothstep(0.18, 0.78, vWeight.x);
        float wBank = vWeight.y;
        float wMoss = vWeight.z;

        vec3 gCol = texture2D(uGrassCol, vUv).rgb;
        vec3 sCol = texture2D(uStoneCol, vUv * 0.92).rgb;
        vec3 gN = texture2D(uGrassNrm, vUv).rgb * 2.0 - 1.0;
        vec3 sN = texture2D(uStoneNrm, vUv * 0.92).rgb * 2.0 - 1.0;

        vec3 albedo = mix(gCol, sCol, wStone);
        vec3 tn = mix(gN, sN, wStone);
        vec3 bankCol = vec3(0.66, 0.57, 0.40);
        albedo = mix(albedo, mix(albedo, bankCol, 0.58), wBank * (1.0 - wStone * 0.72));
        albedo *= mix(0.88, 1.08, wMoss * 0.7 + 0.3 * sin(vPosW.x * 0.22 + uTime * 0.25));

        // Multi-biome photorealistic seamless blending
        float wDesert = vBiome.x * (1.0 - wStone * 0.65);
        float wTundra = vBiome.y * (1.0 - wStone * 0.55);
        float wLava   = vBiome.z * (1.0 - wStone * 0.5);
        float wStorm  = vBiome.w * (1.0 - wStone * 0.55);
        vec3 lavaGlow = vec3(0.0);

        if (wDesert > 0.01) {
          vec3 dc = texture2D(uSandCol, vUv * 0.85).rgb;
          vec3 dn = texture2D(uSandNrm, vUv * 0.85).rgb * 2.0 - 1.0;
          albedo = mix(albedo, dc, wDesert);
          tn = mix(tn, dn, wDesert);
        }
        if (wTundra > 0.01) {
          vec3 sc = texture2D(uSnowCol, vUv * 0.8).rgb;
          vec3 sn = texture2D(uSnowNrm, vUv * 0.8).rgb * 2.0 - 1.0;
          albedo = mix(albedo, sc, wTundra);
          tn = mix(tn, sn, wTundra);
        }
        if (wLava > 0.01) {
          vec3 lc = texture2D(uLavaCol, vUv * 0.95).rgb;
          vec3 ln = texture2D(uLavaNrm, vUv * 0.95).rgb * 2.0 - 1.0;
          albedo = mix(albedo, lc, wLava);
          tn = mix(tn, ln, wLava);
          float pulse = 0.75 + 0.25 * sin(uTime * 3.1 + vPosW.x * 0.3 + vPosW.z * 0.25);
          lavaGlow = max(vec3(0.0), lc - vec3(0.45, 0.14, 0.05)) * wLava * pulse * 1.45;
        }
        if (wStorm > 0.01) {
          vec3 mc = mix(sCol, gCol, 0.28) * vec3(0.30, 0.48, 0.62);
          float vein = smoothstep(0.92, 0.99, sin(vPosW.x * 0.45 + vPosW.z * 0.35 + sin(vPosW.z * 0.2) * 2.0));
          albedo = mix(albedo, mc, wStorm);
          tn = mix(tn, sN * 1.15, wStorm * 0.8);
          vec3 Vs = normalize(cameraPosition - vPosW);
          float wetF = pow(1.0 - max(dot(normalize(vNormalW), Vs), 0.0), 3.0);
          lavaGlow += (vec3(0.18, 0.62, 0.92) * wetF * 0.35 + vec3(0.24, 0.92, 1.0) * vein * 0.22) * wStorm;
        }

        vec3 N = normalize(vNormalW + vec3(tn.x * 0.48, 0.0, -tn.y * 0.48));
        float ndl = max(dot(N, uSunDir), 0.0);
        vec3 V = normalize(cameraPosition - vPosW);
        float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        vec3 col = albedo * (uAmbCol * 0.82 + uSunCol * (0.30 + 0.74 * ndl)) + lavaGlow;
        col += vec3(0.14, 0.20, 0.08) * fres * (1.0 - wStone) * 0.28;

        // Golden-teal inlaid sanctuary mana rune circles around (0, -21)
        float distA = length(vPosW.xz - vec2(0.0, -21.0));
        float ring1 = smoothstep(0.17, 0.0, abs(distA - 8.4));
        float ring2 = smoothstep(0.12, 0.0, abs(distA - 5.2));
        float runeGlow = (ring1 + ring2 * 0.72) * (0.65 + 0.35 * sin(uTime * 2.2 + distA));
        col += vec3(0.18, 0.88, 0.78) * runeGlow * 0.55;

        // Aerial perspective fog
        float dist = length(cameraPosition - vPosW);
        float fogF = 1.0 - exp(-pow(dist * uFogDensity, 1.62));
        col = mix(col, uFogColor, clamp(fogF, 0.0, 0.82));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  worldGroup.add(new THREE.Mesh(tGeo, terrainMat));

  // 3. Sparkling GLSL Mana River (dual-wave caustics + Fresnel sheen + animated foam banks)
  const rGeo = new THREE.PlaneGeometry(116, 6.4, 96, 14);
  rGeo.rotateX(-Math.PI * 0.5);
  const rp = rGeo.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    const x = rp.getX(i);
    const zLocal = rp.getZ(i);
    rp.setZ(i, riverCenterZ(x) + zLocal);
    rp.setY(i, -0.22);
  }
  rGeo.computeVertexNormals();
  const riverMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uFogColor: { value: new THREE.Color(FOG_COL) } },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vPosW;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vPosW = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uFogColor;
      varying vec2 vUv;
      varying vec3 vPosW;
      void main() {
        vec2 p = vec2(vPosW.x * 0.44 - uTime * 0.82, vPosW.z * 0.58);
        float w1 = sin(p.x * 3.1 + sin(p.y * 4.4 + uTime * 1.1));
        float w2 = cos(p.y * 5.5 - p.x * 2.6 + uTime * 1.6);
        float w3 = sin((p.x + p.y) * 6.2 - uTime * 2.1);
        float caust = pow(max(0.0, (w1 + w2) * 0.5), 2.3) + pow(max(0.0, w3), 6.0) * 0.35;
        float edge = abs(vUv.y - 0.5) * 2.0;
        float foam = smoothstep(0.66, 0.94, edge + 0.14 * w1) * (1.0 - smoothstep(0.96, 1.0, edge));
        vec3 deep = vec3(0.04, 0.30, 0.48);
        vec3 shallow = vec3(0.14, 0.62, 0.68);
        vec3 col = mix(deep, shallow, 0.38 + 0.32 * edge);
        col += vec3(0.55, 0.96, 1.0) * caust * 0.48;
        col = mix(col, vec3(0.92, 0.99, 1.0), foam * 0.68);
        // Subtle Fresnel sky tint
        vec3 V = normalize(cameraPosition - vPosW);
        float fres = pow(1.0 - max(V.y, 0.0), 3.0);
        col = mix(col, vec3(0.76, 0.91, 0.94), fres * 0.32);
        float dist = length(cameraPosition - vPosW);
        float fogF = 1.0 - exp(-pow(dist * 0.011, 1.6));
        col = mix(col, uFogColor, clamp(fogF, 0.0, 0.68));
        float alpha = mix(0.92, 0.0, smoothstep(0.84, 1.0, edge));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const riverMesh = new THREE.Mesh(rGeo, riverMat);
  riverMesh.renderOrder = 1;
  worldGroup.add(riverMesh);

  // 4. Timber Bridge textured with real painted wood PBR + Sobel normals + stone abutments & lanterns
  const bridge = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({
    map: woodCol, normalMap: woodNrm, normalScale: new THREE.Vector2(0.9, 0.9),
    roughness: 0.82, metalness: 0.05,
  });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: '#3b2618', roughness: 0.92 });
  const pillarMat = new THREE.MeshStandardMaterial({
    map: stoneCol, normalMap: stoneNrm, normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.86, metalness: 0.04,
  });
  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: '#ffe494', emissive: '#ffaa28', emissiveIntensity: 1.6, roughness: 0.25,
  });
  const ropeMat = new THREE.MeshStandardMaterial({ color: '#b99252', roughness: 0.86 });

  const nPlanks = 15;
  for (let i = 0; i < nPlanks; i++) {
    const t = i / (nPlanks - 1);
    const z = 9.45 + t * 5.6;
    const arch = Math.cos((t - 0.5) * Math.PI) * 0.36;
    const plank = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.16, 0.34), woodMat);
    plank.position.set(0, 0.30 + arch, z);
    bridge.add(plank);
    // Dark seam deck beneath for crisp plank gap definition
    const under = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.12, 0.42), darkWoodMat);
    under.position.set(0, 0.16 + arch, z);
    bridge.add(under);
  }
  for (const sx of [-2.68, 2.68]) {
    for (let i = 0; i <= 4; i++) {
      const z = 9.5 + i * 1.375;
      const arch = Math.cos(((z - 12.25) / 5.6) * Math.PI) * 0.36;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 1.38, 8), woodMat);
      post.position.set(sx, 0.72 + arch, z);
      bridge.add(post);
      // Warm amber lantern on bridge corner posts
      if (i === 0 || i === 4) {
        const bulb = new THREE.Mesh(new THREE.OctahedronGeometry(0.17, 0), lanternGlowMat);
        bulb.position.set(sx, 1.56 + arch, z);
        bridge.add(bulb);
      }
    }
    // Stone bridge abutments anchoring deck cleanly into grass banks
    for (const sz of [9.32, 15.18]) {
      const abut = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.15, 0.85), pillarMat);
      abut.position.set(sx, 0.18, sz);
      bridge.add(abut);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 5.65), ropeMat);
    rail.position.set(sx, 1.38, 12.25);
    bridge.add(rail);
  }
  worldGroup.add(bridge);
  const bridgeLight = new THREE.PointLight('#ffca66', 2.4, 12);
  bridgeLight.position.set(0, 2.4, 12.25);
  worldGroup.add(bridgeLight);

  // 5. ZONE 1 — Hameau de Levier (2× painted cottages framing spawn, lanterns & Maître Alric NPC)
  const sssSprites = [];
  const hearthLights = [];
  const swingLanterns = [];
  const cottages = [
    { x: -8.4, z: 21.8, h: 5.8, flip: 0 },
    { x: 8.6, z: 21.8, h: 5.8, flip: 1 },
    { x: 14.0, z: 24.4, h: 6.2, flip: 1 },
  ];
  for (const c of cottages) {
    const cy = getTerrainHeight(c.x, c.z);
    const cEnt = createBillboardEntity(cottageTex, c.h, 768 / 576, {
      sssStrength: 0.38, sssColor: '#ffd886', flip: c.flip, shadowRadius: 3.1, shadowOpacity: 0.56,
    });
    cEnt.group.position.set(c.x, cy - 0.12, c.z);
    worldGroup.add(cEnt.group);
    sssSprites.push(cEnt.mat);
    const wLight = new THREE.PointLight('#ffbb54', 3.4, 11);
    wLight.position.set(c.x + (c.flip ? -1.2 : 1.2), cy + 1.8, c.z - 2.2);
    worldGroup.add(wLight);
    hearthLights.push(wLight);
  }

  // Glowing Enterable Portal Doorways (Forge, Inn, Archives) + Gothic Catacombs Entrance Portal
  const overworldPortalMeshes = [];
  const pDefs = [
    { x: -8.2,  z: 25.4, color: '#ff9238', rad: 1.05 },
    { x:  8.2,  z: 25.4, color: '#ffd86b', rad: 1.05 },
    { x: 13.8,  z: 27.6, color: '#5ef5eb', rad: 1.05 },
    { x: -21.5, z: 4.5,  color: '#c47dff', rad: 1.85, gothic: true },
  ];
  for (const pd of pDefs) {
    const py = getWalkHeight(pd.x, pd.z);
    const pg = new THREE.Group();
    pg.position.set(pd.x, py + 0.05, pd.z);
    const pRing = new THREE.Mesh(
      new THREE.RingGeometry(pd.rad * 0.65, pd.rad, 28),
      new THREE.MeshBasicMaterial({ color: pd.color, transparent: true, opacity: 0.78, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    pRing.rotation.x = -Math.PI * 0.5;
    const pDisc = new THREE.Mesh(
      new THREE.CircleGeometry(pd.rad * 0.66, 24),
      new THREE.MeshBasicMaterial({ color: pd.color, transparent: true, opacity: 0.25, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    pDisc.rotation.x = -Math.PI * 0.5;
    pDisc.position.y = 0.02;
    pg.add(pRing, pDisc);
    if (pd.gothic) {
      const archMat = new THREE.MeshStandardMaterial({ map: stoneCol, normalMap: stoneNrm, color: '#847b96', roughness: 0.78, metalness: 0.14 });
      const pilL = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.62, 3.3, 6), archMat);
      pilL.position.set(-1.9, 1.65, 0);
      const pilR = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.62, 3.3, 6), archMat);
      pilR.position.set(1.9, 1.65, 0);
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.65, 0.95), archMat);
      lintel.position.set(0, 3.55, 0);
      const runeOuter = new THREE.Mesh(
        new THREE.TorusGeometry(1.5, 0.06, 8, 32),
        new THREE.MeshBasicMaterial({ color: '#c48eff', transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      runeOuter.position.set(0, 1.85, 0.08);
      const runeInner = new THREE.Mesh(
        new THREE.TorusGeometry(1.02, 0.045, 8, 28),
        new THREE.MeshBasicMaterial({ color: '#7af5eb', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      runeInner.position.set(0, 1.85, 0.12);
      const vortex = new THREE.Mesh(
        new THREE.CircleGeometry(1.48, 28),
        new THREE.MeshBasicMaterial({ color: '#9c5cff', transparent: true, opacity: 0.28, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      vortex.position.set(0, 1.85, 0.04);
      const dLight = new THREE.PointLight('#b87dff', 5.2, 14);
      dLight.position.set(0, 2.2, 1.4);
      pg.add(pilL, pilR, lintel, runeOuter, runeInner, vortex, dLight);
      pg.userData.vortex = vortex;
      pg.userData.runeOuter = runeOuter;
      pg.userData.runeInner = runeInner;
    }
    worldGroup.add(pg);
    overworldPortalMeshes.push({ grp: pg, ring: pRing, vortex: pg.userData.vortex });
  }

  // Gold Saucer Arcade Promenade (4 non-blocking brass kiosks lining the south village square)
  const arcadeCabinetMeshes = [];
  const cabBodyMat = new THREE.MeshStandardMaterial({ color: '#1b1d2e', roughness: 0.45, metalness: 0.55 });
  const cabBrassMat = new THREE.MeshStandardMaterial({ color: '#d8ab4e', emissive: '#593d08', emissiveIntensity: 0.25, roughness: 0.28, metalness: 0.85 });
  for (const ap of ARCADE_PORTALS) {
    const ay = getWalkHeight(ap.x, ap.z);
    const ag = new THREE.Group();
    ag.position.set(ap.x, ay, ap.z);
    // Face gently inward toward village square center (0, 24.8)
    ag.rotation.y = Math.atan2(0 - ap.x, 24.8 - ap.z) * 0.42;

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.88, 1.16, 28),
      new THREE.MeshBasicMaterial({ color: ap.color, transparent: true, opacity: 0.72, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.y = 0.05;
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(0.88, 24),
      new THREE.MeshBasicMaterial({ color: ap.color, transparent: true, opacity: 0.16, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    disc.rotation.x = -Math.PI * 0.5;
    disc.position.y = 0.04;

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.18, 0.74), cabBrassMat);
    plinth.position.y = 0.09;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.96, 1.48, 0.54), cabBodyMat);
    body.position.y = 0.92;
    const trimL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.56, 0.6), cabBrassMat);
    trimL.position.set(-0.48, 0.95, 0);
    const trimR = trimL.clone();
    trimR.position.x = 0.48;
    const crown = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.16, 0.66), cabBrassMat);
    crown.position.y = 1.72;

    const screenTex = makeArcadeMarqueeTex(ap.marquee, ap.color);
    const screenMat = new THREE.MeshBasicMaterial({ map: screenTex });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.56), screenMat);
    screen.position.set(0, 1.18, 0.285);
    const screenBack = screen.clone();
    screenBack.position.z = -0.285;
    screenBack.rotation.y = Math.PI;

    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.18, 0),
      new THREE.MeshBasicMaterial({ color: ap.color, transparent: true, opacity: 0.92 })
    );
    crystal.position.y = 2.08;

    const glowLight = new THREE.PointLight(ap.color, 1.9, 6.2);
    glowLight.position.set(0, 1.65, 0.55);

    ag.add(ring, disc, plinth, body, trimL, trimR, crown, screen, screenBack, crystal, glowLight);
    worldGroup.add(ag);
    arcadeCabinetMeshes.push({ ring, crystal, light: glowLight, phase: ap.x * 0.4 });
  }

  // East Stepping-Stone River Ford (x in [13.0..16.4])
  const fordMat = new THREE.MeshStandardMaterial({ map: stoneCol, normalMap: stoneNrm, color: '#9eb0a8', roughness: 0.78 });
  for (let i = 0; i < 6; i++) {
    const fx = 13.5 + (i % 2) * 1.4;
    const fz = riverCenterZ(fx) - 2.3 + i * 0.92;
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.12, 0.42, 7), fordMat);
    st.position.set(fx, -0.05, fz);
    worldGroup.add(st);
  }

  // Bonus Chests across Overworld + all 4 outer climate regions
  const extraChests = [
    { id: 'westChest',    x: -19.5, z:  22.0, opened: false, gold: 120, shards: 2, label: 'Grove Chest' },
    { id: 'eastChest',    x:  22.5, z:  24.5, opened: false, gold: 150, shards: 2, label: 'Camp Chest' },
    { id: 'desertChest',  x:  38.0, z:  25.0, opened: false, gold: 240, shards: 2, label: 'Ochre Desert Chest' },
    { id: 'tundraChest',  x: -40.0, z: -10.0, opened: false, gold: 260, shards: 2, label: 'Boreal Chest' },
    { id: 'volcanoChest', x: -36.0, z:  26.0, opened: false, gold: 280, shards: 3, label: 'Lava Chest' },
    { id: 'stormChest',   x:  38.0, z: -12.0, opened: false, gold: 280, shards: 3, label: 'Storm Chest' },
  ];
  for (const ec of extraChests) {
    const ey = getWalkHeight(ec.x, ec.z);
    const eEnt = createBillboardEntity(chestTex, 1.48, 1.0, { sssStrength: 0.52, sssColor: '#ffe078', shadowRadius: 0.65 });
    eEnt.group.position.set(ec.x, ey, ec.z);
    worldGroup.add(eEnt.group);
    sssSprites.push(eEnt.mat);
    ec.ent = eEnt;
  }

  // Climate Landmarks: Stepped Sandstone Obelisks (Desert), Faceted Ice Clusters (Tundra), Obsidian Basalt Columns (Volcano), Rune Storm Monoliths (Marsh)
  const sandObMat = new THREE.MeshStandardMaterial({ map: sandCol, normalMap: sandNrm, color: '#e8bd7b', roughness: 0.72 });
  const goldCapMat = new THREE.MeshStandardMaterial({ color: '#ffd96b', emissive: '#99600e', emissiveIntensity: 0.35, roughness: 0.28, metalness: 0.8 });
  for (const [ox, oz, oh] of [[32, 22, 5.4], [40, 19, 4.2], [35, 30, 3.6]]) {
    const baseY = getWalkHeight(ox, oz);
    const ped = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.55, 1.9), sandObMat);
    ped.position.set(ox, baseY + 0.27, oz);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.72, oh, 4), sandObMat);
    col.position.set(ox, baseY + 0.55 + oh * 0.5, oz);
    col.rotation.y = Math.PI * 0.25;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.85, 4), goldCapMat);
    cap.position.set(ox, baseY + 0.55 + oh + 0.42, oz);
    cap.rotation.y = Math.PI * 0.25;
    worldGroup.add(ped, col, cap);
  }

  const iceMat = new THREE.MeshStandardMaterial({ map: snowCol, normalMap: snowNrm, color: '#aef7ff', emissive: '#207fa3', emissiveIntensity: 0.6, roughness: 0.16, metalness: 0.25 });
  const frostRockMat = new THREE.MeshStandardMaterial({ map: stoneCol, normalMap: stoneNrm, color: '#a8d3e8', roughness: 0.52, metalness: 0.12 });
  const tBaseY = getWalkHeight(-34.0, -14.0);
  const tundraCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), iceMat);
  tundraCrystal.position.set(-34.0, tBaseY + 2.25, -14.0);
  const tundraRing = new THREE.Mesh(
    new THREE.RingGeometry(1.6, 2.05, 32).rotateX(-Math.PI * 0.5),
    new THREE.MeshBasicMaterial({ color: '#6ef7ff', transparent: true, opacity: 0.55, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  tundraRing.position.set(-34.0, tBaseY + 0.08, -14.0);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI * 2) / 4 + 0.4;
    const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.52, 0), iceMat);
    shard.scale.set(0.65, 2.1, 0.65);
    shard.position.set(-34.0 + Math.cos(a) * 1.45, tBaseY + 0.8, -14.0 + Math.sin(a) * 1.45);
    shard.rotation.set(Math.sin(a) * 0.25, a, Math.cos(a) * 0.25);
    worldGroup.add(shard);
  }
  const tundraLight = new THREE.PointLight('#64f0ff', 7.5, 18);
  tundraLight.position.set(-34.0, tBaseY + 2.8, -14.0);
  worldGroup.add(tundraCrystal, tundraRing, tundraLight);
  for (const [bx, bz, bh] of [[-41, -18, 4.6], [-30, -19, 3.9], [-43, -5, 3.5]]) {
    const baseY = getWalkHeight(bx, bz);
    const rockBase = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 0), frostRockMat);
    rockBase.scale.set(1.25, 0.65, 1.15);
    rockBase.position.set(bx, baseY + 0.4, bz);
    const spireMain = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.72, bh, 6), iceMat);
    spireMain.position.set(bx, baseY + bh * 0.46, bz);
    const spireSide = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.45, bh * 0.62, 6), iceMat);
    spireSide.position.set(bx + 0.68, baseY + bh * 0.28, bz + 0.3);
    spireSide.rotation.z = -0.28;
    worldGroup.add(rockBase, spireMain, spireSide);
  }

  const basaltMat = new THREE.MeshStandardMaterial({
    map: lavaCol, normalMap: lavaNrm, color: '#2b2528',
    emissive: '#ff4810', emissiveMap: lavaCol, emissiveIntensity: 1.1,
    roughness: 0.82, metalness: 0.12,
  });
  const magmaLight = new THREE.PointLight('#ff6420', 8.5, 22);
  magmaLight.position.set(-34.0, getWalkHeight(-34.0, 23.0) + 3.2, 23.0);
  worldGroup.add(magmaLight);
  for (const [vx, vz, vh] of [[-31, 20, 5.2], [-39, 22, 6.2], [-33, 30, 4.4]]) {
    const baseY = getWalkHeight(vx, vz);
    const colMain = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 1.15, vh, 6), basaltMat);
    colMain.position.set(vx, baseY + vh * 0.46, vz);
    const colSide = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.82, vh * 0.58, 6), basaltMat);
    colSide.position.set(vx + 0.85, baseY + vh * 0.26, vz + 0.42);
    colSide.rotation.z = -0.14;
    worldGroup.add(colMain, colSide);
  }

  const stormMat = new THREE.MeshStandardMaterial({ map: stoneCol, normalMap: stoneNrm, color: '#455f6e', emissive: '#103c54', emissiveIntensity: 0.45, roughness: 0.58, metalness: 0.25 });
  const stormGlowMat = new THREE.MeshBasicMaterial({ color: '#6ef7ff', transparent: true, opacity: 0.82, blending: THREE.AdditiveBlending, depthWrite: false });
  const stormLight = new THREE.PointLight('#64d8ff', 6.5, 22);
  stormLight.position.set(35.0, getWalkHeight(35.0, -12.0) + 3.4, -12.0);
  worldGroup.add(stormLight);
  for (const [sx, sz, sh] of [[32, -10, 5.0], [41, -16, 4.8], [35, -20, 3.8]]) {
    const baseY = getWalkHeight(sx, sz);
    const ob = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.72, sh, 6), stormMat);
    ob.position.set(sx, baseY + sh * 0.48, sz);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.06, 6, 20).rotateX(Math.PI * 0.5), stormGlowMat);
    collar.position.set(sx, baseY + sh * 0.74, sz);
    const finial = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), stormGlowMat);
    finial.position.set(sx, baseY + sh + 0.65, sz);
    worldGroup.add(ob, collar, finial);
  }

  const campCrystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.75, 0),
    new THREE.MeshBasicMaterial({ color: '#46f5e6', transparent: true, opacity: 0.9 })
  );
  campCrystal.position.set(19.0, getWalkHeight(19.0, 21.5) + 1.55, 21.5);
  worldGroup.add(campCrystal);

  // Lantern posts lining village square to bridge path
  const lanternCoords = [
    [-3.8, 23.2, 0.2], [3.8, 22.8, Math.PI - 0.2],
    [-3.4, 17.5, 0.0], [3.4, 17.5, Math.PI],
  ];
  for (const [lx, lz, ry] of lanternCoords) {
    const lp = makeLanternPost(woodMat, lanternGlowMat);
    lp.position.set(lx, getTerrainHeight(lx, lz), lz);
    lp.rotation.y = ry;
    worldGroup.add(lp);
    if (lp.userData.swing) swingLanterns.push(lp.userData.swing);
  }

  // Maître Alric NPC + bobbing golden quest crystal
  const elderEnt = createBillboardEntity(elderTex, 2.38, 1.0, {
    sssStrength: 0.52, sssColor: '#ffd878', shadowRadius: 0.78, breath: 0.022,
  });
  elderEnt.group.position.set(ELDER_POS.x, getWalkHeight(ELDER_POS.x, ELDER_POS.z), ELDER_POS.z);
  worldGroup.add(elderEnt.group);
  sssSprites.push(elderEnt.mat);
  const questMarker = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.24, 0),
    new THREE.MeshBasicMaterial({ color: '#ffe866' })
  );
  questMarker.position.set(ELDER_POS.x, elderEnt.group.position.y + 2.85, ELDER_POS.z);
  worldGroup.add(questMarker);

  // Interactive Ancient Lore Stele at entrance to Ruines du Savoir
  const steleY = getTerrainHeight(STELE_POS.x, STELE_POS.z);
  const steleGroup = new THREE.Group();
  steleGroup.position.set(STELE_POS.x, steleY, STELE_POS.z);
  const steleBody = new THREE.Mesh(new THREE.BoxGeometry(0.86, 2.25, 0.42), pillarMat);
  steleBody.position.y = 1.1;
  const steleCap = new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.5, 4), pillarMat);
  steleCap.rotation.y = Math.PI * 0.25;
  steleCap.position.y = 2.46;
  const steleRuneMat = new THREE.MeshBasicMaterial({
    color: '#5ef5eb', transparent: true, opacity: 0.86,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const steleRune = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), steleRuneMat);
  steleRune.position.set(0, 1.55, 0.26);
  const steleRingMat = new THREE.MeshBasicMaterial({
    color: '#5ef5eb', transparent: true, opacity: 0.55, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const steleRing = new THREE.Mesh(new THREE.RingGeometry(0.72, 0.96, 28).rotateX(-Math.PI * 0.5), steleRingMat);
  steleRing.position.y = 0.08;
  steleGroup.add(steleBody, steleCap, steleRune, steleRing);
  worldGroup.add(steleGroup);
  const steleLight = new THREE.PointLight('#4ef5ea', 1.8, 7.0);
  steleLight.position.set(STELE_POS.x, steleY + 1.65, STELE_POS.z + 0.5);
  worldGroup.add(steleLight);

  // 6. Mossy river boulder clusters (painted rock-cluster.webp)
  const rockCoords = [
    [-6.6, 14.2, 2.0], [6.4, 14.0, 2.2], [-10.2, 10.6, 2.5], [10.4, 11.4, 2.1],
    [-13.8, 12.2, 2.9], [14.5, 13.8, 2.6], [-5.2, 9.6, 1.65], [5.4, 9.4, 1.75],
    [-11.8, -1.2, 2.2], [11.6, -0.8, 2.1],
  ];
  const rocks = [];
  rockCoords.forEach(([rx, rz, rh], idx) => {
    const ry = getTerrainHeight(rx, rz);
    const rEnt = createBillboardEntity(rockTex, rh, 512 / 384, {
      sssStrength: 0.42, sssColor: '#48f5e2', flip: idx % 2 === 1,
      shadowRadius: rh * 0.46, shadowOpacity: 0.48,
    });
    rEnt.group.position.set(rx, ry - 0.14, rz);
    worldGroup.add(rEnt.group);
    sssSprites.push(rEnt.mat);
    rocks.push(rEnt);
  });

  // 7. Ancient Mossy Ruins Pillars & Flanking Sanctuary Gate Obelisks
  const pillarCoords = [
    [-8.6, 5.4, 4.8], [8.6, 5.4, 4.4],
    [-10.4, -4.8, 5.4], [10.4, -4.8, 4.8],
    [-7.8, -11.5, 6.2], [7.8, -11.5, 6.2],
    [-11.8, -17.5, 5.2], [11.8, -17.5, 5.2],
  ];
  for (const [px, pz, ph] of pillarCoords) {
    const py = getTerrainHeight(px, pz);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.72, ph, 10), pillarMat);
    col.position.set(px, py + ph * 0.5 - 0.15, pz);
    worldGroup.add(col);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.44, 1.7), pillarMat);
    cap.position.set(px, py + ph - 0.1, pz);
    worldGroup.add(cap);
  }
  const finialMat = new THREE.MeshStandardMaterial({ color: '#f0b942', roughness: 0.35, metalness: 0.75 });
  const obeliskOrbs = [];
  for (const sx of [-7.8, 7.8]) {
    const py = getTerrainHeight(sx, -11.5);
    const oMat = new THREE.MeshStandardMaterial({
      color: '#46f5e6', emissive: '#18a8a0', emissiveIntensity: 0.85, roughness: 0.2,
    });
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.52, 1), oMat);
    orb.position.set(sx, py + 6.95, -11.5);
    worldGroup.add(orb);
    obeliskOrbs.push(orb);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.75, 8), finialMat);
    arm.rotation.z = Math.PI * 0.5;
    arm.position.set(sx, py + 5.45, -10.75);
    worldGroup.add(arm);
  }

  // 8. Painted Mana Shrine Altar (heal station) + Painted Treasure Chest (NO box primitive!)
  const shrineEnt = createBillboardEntity(shrineTex, 3.85, 1.0, {
    sssStrength: 0.62, sssColor: '#36f0e2', shadowRadius: 1.5,
  });
  shrineEnt.group.position.set(SHRINE_POS.x, getTerrainHeight(SHRINE_POS.x, SHRINE_POS.z), SHRINE_POS.z);
  worldGroup.add(shrineEnt.group);
  sssSprites.push(shrineEnt.mat);
  const shrineLight = new THREE.PointLight('#38f5e6', 4.5, 11);
  shrineLight.position.set(SHRINE_POS.x, shrineEnt.group.position.y + 2.3, SHRINE_POS.z + 0.5);
  worldGroup.add(shrineLight);

  const chestEnt = createBillboardEntity(chestTex, 1.85, 1.0, {
    sssStrength: 0.55, sssColor: '#ffe078', shadowRadius: 0.85,
  });
  chestEnt.group.position.set(CHEST_POS.x, getTerrainHeight(CHEST_POS.x, CHEST_POS.z), CHEST_POS.z);
  worldGroup.add(chestEnt.group);
  sssSprites.push(chestEnt.mat);
  const chestLight = new THREE.PointLight('#ffcf5c', 2.8, 7.5);
  chestLight.position.set(CHEST_POS.x, chestEnt.group.position.y + 1.2, CHEST_POS.z + 0.3);
  worldGroup.add(chestLight);

  // 9. Two Interactive Runic Seal Pillars + Ground Runes + Energy Conduit Beams + Arcane Barrier
  const seals = [];
  const conduitBeams = [];
  SEAL_POSITIONS.forEach((sp, idx) => {
    const sy = getTerrainHeight(sp.x, sp.z);
    const ent = createBillboardEntity(sealTex, 3.5, 1.0, {
      sssStrength: 0.58, sssColor: '#48f5e6', shadowRadius: 1.25,
    });
    ent.group.position.set(sp.x, sy, sp.z);
    worldGroup.add(ent.group);
    sssSprites.push(ent.mat);

    const ringGeo = new THREE.RingGeometry(1.1, 1.55, 32);
    ringGeo.rotateX(-Math.PI * 0.5);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#ff9c42', transparent: true, opacity: 0.65, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(sp.x, sy + 0.09, sp.z);
    worldGroup.add(ring);

    const light = new THREE.PointLight('#ffae42', 1.8, 10);
    light.position.set(sp.x, sy + 2.4, sp.z + 0.4);
    worldGroup.add(light);

    const targetX = idx === 0 ? -7.8 : 7.8;
    const beam = makeBeamBetween([sp.x, sy + 2.9, sp.z], [targetX, getTerrainHeight(targetX, -11.5) + 6.95, -11.5], '#46f5e6');
    worldGroup.add(beam);
    conduitBeams.push(beam);

    seals.push({ x: sp.x, y: sy, z: sp.z, label: sp.label, active: false, ent, ring, ringMat, light, beam });
  });

  // Shimmering Arcane Barrier sealing the Sanctuary ramp until 2/2 seals active
  const barrierGeo = new THREE.PlaneGeometry(15.2, 5.6, 1, 1);
  const barrierMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.92 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float h = sin(vUv.x * 28.0 + uTime * 2.2) * sin(vUv.y * 16.0 - uTime * 1.6);
        float hex = smoothstep(0.15, 0.85, abs(h));
        float band = pow(0.5 + 0.5 * sin(vUv.y * 14.0 - uTime * 3.8), 2.0);
        float cols = pow(0.5 + 0.5 * sin(vUv.x * 16.0), 6.0);
        float baseGlow = smoothstep(0.22, 0.0, vUv.y);
        float edgeX = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
        float edgeY = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
        vec3 col = mix(vec3(0.18, 0.92, 1.0), vec3(1.0, 0.84, 0.35), band * 0.55 + baseGlow * 0.45);
        float a = (0.28 + hex * 0.36 + band * 0.22 + cols * 0.24 + baseGlow * 0.45) * edgeX * edgeY * uOpacity;
        gl_FragColor = vec4(col, a);
      }
    `,
  });
  const barrierMesh = new THREE.Mesh(barrierGeo, barrierMat);
  barrierMesh.position.set(0, 3.0, -11.35);
  worldGroup.add(barrierMesh);

  // 10. Two Native XPBD Cloth Sanctuary Banners textured with real painted banner-tapestry.webp!
  const banners = [];
  for (const bx of [-7.8, 7.8]) {
    const by = getTerrainHeight(bx, -11.5) + 5.42;
    const cloth = createClothGrid({
      cols: 8, rows: 10, width: 1.56, height: 3.45,
      origin: [bx, by, -10.75],
      pins: 'top-row',
      compliance: 2e-4, bendCompliance: 8e-3,
    });
    const bGeo = new THREE.BufferGeometry();
    bGeo.setAttribute('position', new THREE.BufferAttribute(cloth.positions, 3));
    bGeo.setAttribute('normal', new THREE.BufferAttribute(cloth.normals, 3));
    bGeo.setAttribute('uv', new THREE.BufferAttribute(cloth.uvs, 2));
    bGeo.setIndex(new THREE.BufferAttribute(cloth.indices, 1));
    const bMat = createSssSpriteMaterial(bannerTex, {
      sssStrength: 0.62, sssColor: '#ffb84a', alphaTest: 0.08,
      sway: 0, ambient: '#846266', sunColor: '#ffe0a8',
    });
    const bMesh = new THREE.Mesh(bGeo, bMat);
    worldGroup.add(bMesh);
    banners.push({ cloth, geo: bGeo, mat: bMat, mesh: bMesh });
    sssSprites.push(bMat);
  }

  // 11. Colossal Sacred Arbre Levier-IA + Volumetric Golden God-Ray Shafts
  const heroTree = createBillboardEntity(manaTreeTex, 19.2, 4 / 3, {
    sssStrength: 0.65, sssColor: '#ffe066', sway: 0.18, swayMask: 0.42,
    shadow: false, alphaTest: 0.24, fogDensity: 0.0055, fogColor: FOG_COL,
  });
  heroTree.group.position.set(0, 0.85, -30.5);
  worldGroup.add(heroTree.group);
  sssSprites.push(heroTree.mat);

  const shafts = [];
  const shaftGeo = new THREE.PlaneGeometry(4.0, 23);
  for (let i = 0; i < 4; i++) {
    const sMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uSeed: { value: i * 1.7 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `
        uniform float uTime; uniform float uSeed; varying vec2 vUv;
        void main() {
          float xFade = sin(vUv.x * 3.14159);
          float yFade = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.55, vUv.y);
          float shimmer = 0.72 + 0.28 * sin(uTime * 0.9 + uSeed + vUv.y * 2.5);
          float a = xFade * xFade * yFade * 0.13 * shimmer;
          gl_FragColor = vec4(1.0, 0.90, 0.55, a);
        }
      `,
    });
    const m = new THREE.Mesh(shaftGeo, sMat);
    m.position.set(-7.5 + i * 5.0, 9.4, -23.5 - (i % 2) * 2.2);
    m.rotation.z = -0.32;
    m.rotation.y = 0.12 * (i - 1.5);
    worldGroup.add(m);
    shafts.push(m);
  }

  // 12. Layered Painted Forest Perimeter + 360° Distant Canopy Treeline Collar (zero horizon seam!)
  const treePositions = [
    // Inner forest framing play zones
    [-16.5, 25, 9.8], [16.5, 25.5, 10.4], [-20.5, 17, 10.6], [19.5, 17.5, 10.0],
    [-17.2, 6, 10.8], [16.8, 5, 10.2], [-19.2, -5, 11.4], [18.8, -5.5, 11.0],
    [-16.0, -15, 11.5], [16.2, -15.5, 11.2], [-15.2, -24, 12.4], [15.4, -24.5, 12.2],
    [-12.5, 31.5, 10.2], [12.5, 31.5, 9.8],
    [-19, -29, 13.5], [19, -29, 13.2],
    // Dense northern/backdrop amphitheater behind Mana Tree & Boss Arena
    [-11.5, -34.5, 14.5], [11.5, -34.5, 14.2], [-22.5, -35.5, 15.0], [22.5, -35.5, 15.2],
    [-6.5, -39.0, 15.5], [6.5, -39.0, 15.5], [0.0, -41.5, 16.0],
  ];
  // Outer continuous misty treeline collar pushed outward beyond all 4 outer climate plains
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const rad = 64 + (i % 3) * 4.5;
    const tx = Math.cos(a) * rad;
    const tz = Math.sin(a) * rad - 4;
    // Leave small gap behind spawn south camera and clear the 4 outer climate horizons
    if (tz > 44 && Math.abs(tx) < 14) continue;
    if (Math.abs(tx) > 22 && tz < 32) continue;
    treePositions.push([tx, tz, 15.4 + (i % 4) * 1.6]);
  }
  const trees = [];
  treePositions.forEach(([tx, tz, th], idx) => {
    const ty = getTerrainHeight(tx, tz);
    const far = Math.hypot(tx, tz + 4) > 26;
    const tEnt = createBillboardEntity(canopyTex, th, 1.0, {
      sssStrength: far ? 0.32 : 0.56, sssColor: '#b9f566', sway: far ? 0.08 : 0.16, swayMask: 0.36,
      flip: idx % 2 === 1, shadow: !far, shadowRadius: th * 0.28, shadowOpacity: 0.48,
      alphaTest: 0.25, fogDensity: far ? 0.014 : 0.0085, fogColor: FOG_COL,
    });
    tEnt.group.position.set(tx, ty - 0.35, tz);
    worldGroup.add(tEnt.group);
    sssSprites.push(tEnt.mat);
    trees.push(tEnt);
  });

  // 13. Soft painterly grass tufts with interactive wind sway + player-rustle ShaderMaterial
  const GRASS_COUNT = 340;
  const gGeo = new THREE.PlaneGeometry(0.56, 0.44, 1, 1);
  gGeo.translate(0, 0.22, 0);
  const gMat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: makeGrassTuftTex() },
      uTime: { value: 0 },
      uHeroPos: { value: new THREE.Vector3(0, 0, 25) },
    },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uHeroPos;
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0);
        #endif
        vec4 worldBase = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        vec3 pos = position;
        float tip = uv.y * uv.y;
        // Gentle meadow breeze wave
        float wind = sin(uTime * 1.9 + worldBase.x * 0.55 + worldBase.z * 0.38) * 0.14;
        pos.x += wind * tip;
        // Interactive hero-rustle parting as Yoann/Romain sprint through grass
        vec2 diff = worldBase.xz - uHeroPos.xz;
        float d = length(diff);
        if (d < 1.55 && d > 0.01) {
          float push = (1.0 - d / 1.55) * 0.42 * tip;
          vec2 dir = diff / d;
          pos.x += dir.x * push;
          pos.z += dir.y * push;
        }
        vec4 wp = modelMatrix * instanceMatrix * vec4(pos, 1.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vec4 tex = texture2D(uMap, vUv);
        if (tex.a < 0.26) discard;
        gl_FragColor = vec4(tex.rgb * vColor, tex.a);
      }
    `,
  });
  const grassInst = new THREE.InstancedMesh(gGeo, gMat, GRASS_COUNT);
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  let placed = 0;
  let seed = 4242;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  while (placed < GRASS_COUNT) {
    const gx = (rnd() - 0.5) * 44;
    const gz = (rnd() - 0.5) * 56 + 2;
    if (Math.abs(gz - riverCenterZ(gx)) < 2.9) continue;
    if (Math.hypot(gx, gz + 21) < 9.8) continue;
    if (Math.hypot(gx, gz - 25.8) < 5.0) continue;
    if (Math.abs(gx) < 3.6 && gz > 14.0 && gz < 26.8) continue;
    if (Math.abs(gx) < 8.6 && Math.abs(gz - 0.5) < 8.2) continue;
    const gy = getTerrainHeight(gx, gz);
    dummy.position.set(gx, gy - 0.04, gz);
    dummy.rotation.set(0, rnd() * Math.PI, 0);
    const sc = 0.68 + rnd() * 0.64;
    dummy.scale.set(sc, sc * (0.76 + rnd() * 0.34), sc);
    dummy.updateMatrix();
    grassInst.setMatrixAt(placed, dummy.matrix);
    cTmp.setHSL(0.20 + rnd() * 0.07, 0.32 + rnd() * 0.14, 0.64 + rnd() * 0.14);
    grassInst.setColorAt(placed, cTmp);
    placed++;
  }
  grassInst.instanceMatrix.needsUpdate = true;
  if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
  worldGroup.add(grassInst);

  // 13b. 6 Fluttering Meadow Butterflies around Hameau de Levier & Pont de la Rivière
  const butterflies = [];
  const bfGeo = new THREE.PlaneGeometry(0.16, 0.14);
  bfGeo.translate(0.08, 0, 0);
  const bfSeeds = [
    [-2.5, 22.8, '#fff7aa'], [3.6, 20.4, '#8ff7ff'], [-4.8, 16.5, '#ffe896'],
    [4.4, 15.8, '#fff8dc'], [-1.2, 11.4, '#7cf7ea'], [2.8, 26.2, '#ffd8a8'],
  ];
  bfSeeds.forEach(([bx, bz, col], idx) => {
    const grp = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({
      color: col, side: THREE.DoubleSide, transparent: true, opacity: 0.92,
    });
    const wingL = new THREE.Mesh(bfGeo, mat);
    wingL.rotation.y = Math.PI;
    const wingR = new THREE.Mesh(bfGeo, mat);
    grp.add(wingL, wingR);
    worldGroup.add(grp);
    butterflies.push({
      grp, wingL, wingR, cx: bx, cz: bz,
      baseY: getTerrainHeight(bx, bz) + 1.35 + (idx % 3) * 0.4,
      phase: idx * 1.37, rad: 1.4 + (idx % 2) * 0.85,
    });
  });

  // 14. Slashable Painted Flowering Bushes (real bush.webp sprite!)
  const bushes = [];
  const bushCoords = [
    [-4.8, 22.0], [4.6, 21.2], [-6.6, 17.6], [6.4, 18.2],
    [-8.4, 2.2], [8.5, 3.0], [-5.2, -5.8], [5.4, -5.5],
  ];
  const bushMats = [];
  for (let i = 0; i < bushCoords.length; i++) {
    const [bx, bz] = bushCoords[i];
    const by = getTerrainHeight(bx, bz);
    const bEnt = createBillboardEntity(bushTex, 1.65, 1.0, {
      sssStrength: 0.48, sssColor: '#c2f768', sway: 0.09, swayMask: 0.25,
      flip: i % 2 === 1, shadowRadius: 0.78, shadowOpacity: 0.46, alphaTest: 0.28,
    });
    bEnt.group.position.set(bx, by - 0.08, bz);
    worldGroup.add(bEnt.group);
    bushMats.push(bEnt.mat);
    sssSprites.push(bEnt.mat);
    bushes.push({ x: bx, y: by + 0.45, z: bz, radius: 0.85, alive: true, respawnT: 0, mesh: bEnt.group });
  }

  // 15. Golden 3D Ground Waypoint Arrow guiding player toward current narrative objective
  const waypoint = new THREE.Group();
  const wpRing = new THREE.Mesh(
    new THREE.RingGeometry(0.46, 0.58, 28).rotateX(-Math.PI * 0.5),
    new THREE.MeshBasicMaterial({
      color: '#f5c542', transparent: true, opacity: 0.52, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false,
    })
  );
  const wpArrow = new THREE.Mesh(
    new THREE.ConeGeometry(0.24, 0.68, 4).rotateX(Math.PI * 0.5),
    new THREE.MeshBasicMaterial({
      color: '#ffe98a', transparent: true, opacity: 0.78,
      blending: THREE.AdditiveBlending, depthWrite: false,
    })
  );
  wpArrow.position.set(0, 0.22, 1.32);
  waypoint.add(wpRing, wpArrow);
  waypoint.visible = false;
  worldGroup.add(waypoint);

  return {
    worldGroup,
    elderPos: ELDER_POS,
    elderEnt,
    stelePos: STELE_POS,
    shrinePos: SHRINE_POS,
    shrineEnt,
    shrineLight,
    chestPos: CHEST_POS,
    chestEnt,
    chestLight,
    chestOpened: false,
    extraChests,
    arcadePortals: ARCADE_PORTALS,
    campCrystal,
    tundraCrystal,
    seals,
    barrierMesh,
    bushes,
    trees,
    rocks,
    heroTree,
    banners,
    sssSprites,
    setSealActive(idx, on) {
      const s = seals[idx];
      if (!s) return;
      s.active = Boolean(on);
      s.ringMat.color.set(s.active ? '#48f5e6' : '#ff9c42');
      s.light.color.set(s.active ? '#48f5e6' : '#ffae42');
      s.light.intensity = s.active ? 5.2 : 1.8;
      s.ent.mat.uniforms.uAuraColor.value.set(s.active ? '#48f5e6' : '#ffb84a');
      s.ent.mat.uniforms.uAuraStrength.value = s.active ? 0.72 : 0.0;
      s.beam.visible = s.active;
      s.beam.material.opacity = s.active ? 0.55 : 0.0;
    },
    setBarrierOpen(open) {
      barrierMesh.visible = !open;
      for (const orb of obeliskOrbs) {
        orb.material.color.set(open ? '#ffe878' : '#46f5e6');
        orb.material.emissive.set(open ? '#d98a1c' : '#18a8a0');
      }
    },
    setSanctuaryPurified(on) {
      const pur = Boolean(on);
      for (const orb of obeliskOrbs) {
        orb.material.color.set(pur ? '#fff2a6' : '#46f5e6');
        orb.material.emissive.set(pur ? '#ffb838' : '#18a8a0');
        orb.material.emissiveIntensity = pur ? 2.1 : 0.85;
      }
      heroTree.mat.uniforms.uAuraColor.value.set('#ffe478');
      heroTree.mat.uniforms.uAuraStrength.value = pur ? 0.58 : 0.0;
    },
    setChestOpened(open) {
      this.chestOpened = Boolean(open);
      chestEnt.mat.uniforms.uMap.value = this.chestOpened ? chestOpenTex : chestTex;
      chestEnt.mat.uniforms.uOpacity.value = 1.0;
      chestEnt.mat.uniforms.uAuraStrength.value = this.chestOpened ? 0.0 : 0.35;
      chestLight.intensity = this.chestOpened ? 0.8 : 2.8;
    },
    setExtraChestOpened(id, open) {
      const ec = extraChests.find((c) => c.id === id);
      if (!ec) return;
      ec.opened = Boolean(open);
      if (ec.ent?.mat?.uniforms) {
        ec.ent.mat.uniforms.uMap.value = ec.opened ? chestOpenTex : chestTex;
        ec.ent.mat.uniforms.uOpacity.value = 1.0;
        ec.ent.mat.uniforms.uAuraStrength.value = ec.opened ? 0.0 : 0.32;
      }
    },
    setSSS(enabled) {
      const mul = enabled ? 1.0 : 0.0;
      shrineEnt.mat.uniforms.uSssStrength.value = 0.62 * mul;
      chestEnt.mat.uniforms.uSssStrength.value = 0.55 * mul;
      elderEnt.mat.uniforms.uSssStrength.value = 0.52 * mul;
      heroTree.mat.uniforms.uSssStrength.value = 0.65 * mul;
      for (const b of banners) b.mat.uniforms.uSssStrength.value = 0.62 * mul;
      for (const t of trees) t.mat.uniforms.uSssStrength.value = 0.45 * mul;
      for (const s of seals) s.ent.mat.uniforms.uSssStrength.value = 0.58 * mul;
      for (const r of rocks) r.mat.uniforms.uSssStrength.value = 0.42 * mul;
      for (const m of bushMats) m.uniforms.uSssStrength.value = 0.48 * mul;
      for (const ec of extraChests) {
        if (ec.ent?.mat?.uniforms?.uSssStrength) ec.ent.mat.uniforms.uSssStrength.value = 0.52 * mul;
      }
    },
    update(t, dt, camPos, heroPos, objectiveTarget, showWaypoint = true) {
      skyMat.uniforms.uTime.value = t;
      terrainMat.uniforms.uTime.value = t;
      riverMat.uniforms.uTime.value = t;
      barrierMat.uniforms.uTime.value = t;
      gMat.uniforms.uTime.value = t;
      if (heroPos) gMat.uniforms.uHeroPos.value.set(heroPos.x, heroPos.y, heroPos.z);
      for (const m of sssSprites) m.uniforms.uTime.value = t;
      for (const s of shafts) s.material.uniforms.uTime.value = t;

      // Swinging lanterns, warm hearth flicker, and Ancient Lore Stele shimmer
      for (let i = 0; i < swingLanterns.length; i++) {
        swingLanterns[i].rotation.z = Math.sin(t * 1.65 + i * 1.3) * 0.09;
        swingLanterns[i].rotation.x = Math.cos(t * 1.2 + i * 0.9) * 0.05;
      }
      for (let i = 0; i < hearthLights.length; i++) {
        hearthLights[i].intensity = 3.2 + Math.sin(t * 4.3 + i * 2.1) * 0.45 + Math.cos(t * 7.8 + i) * 0.18;
      }
      steleRune.rotation.y = t * 1.6;
      steleRune.position.y = 1.55 + Math.sin(t * 2.8) * 0.08;
      steleRing.rotation.z = t * 0.85;
      steleRingMat.opacity = 0.45 + Math.sin(t * 3.1) * 0.18;
      steleLight.intensity = 1.7 + Math.sin(t * 2.6) * 0.45;
      for (const pm of overworldPortalMeshes) {
        pm.ring.rotation.z = t * 1.25;
        if (pm.vortex) {
          pm.vortex.rotation.z = -t * 1.8;
          pm.vortex.material.opacity = 0.24 + Math.sin(t * 3.4) * 0.08;
        }
        if (pm.grp.userData.runeOuter) pm.grp.userData.runeOuter.rotation.z = t * 0.7;
        if (pm.grp.userData.runeInner) pm.grp.userData.runeInner.rotation.z = -t * 1.2;
      }
      for (const ac of arcadeCabinetMeshes) {
        ac.ring.rotation.z = t * 0.95 + ac.phase;
        ac.crystal.rotation.y = t * 1.9 + ac.phase;
        ac.crystal.position.y = 2.08 + Math.sin(t * 2.8 + ac.phase) * 0.08;
        ac.light.intensity = 1.7 + Math.sin(t * 3.1 + ac.phase) * 0.35;
      }
      campCrystal.rotation.y = t * 1.7;
      campCrystal.position.y = getWalkHeight(19.0, 21.5) + 1.55 + Math.sin(t * 2.8) * 0.18;
      if (tundraCrystal) {
        tundraCrystal.rotation.y = -t * 1.35;
        tundraCrystal.rotation.x = Math.sin(t * 1.1) * 0.08;
        tundraCrystal.position.y = getWalkHeight(-34.0, -14.0) + 2.15 + Math.sin(t * 2.2) * 0.24;
      }

      // Fluttering meadow butterflies
      for (let i = 0; i < butterflies.length; i++) {
        const bf = butterflies[i];
        const a = t * 0.65 + bf.phase;
        bf.grp.position.set(
          bf.cx + Math.cos(a) * bf.rad,
          bf.baseY + Math.sin(t * 2.3 + bf.phase) * 0.34,
          bf.cz + Math.sin(a * 1.3) * bf.rad * 0.72
        );
        bf.grp.rotation.y = -a + Math.PI * 0.5;
        const flap = Math.sin(t * 18.0 + bf.phase * 4.0) * 0.85;
        bf.wingR.rotation.z = flap;
        bf.wingL.rotation.z = -flap;
      }

      // Bobbing quest crystal & obelisk orbs
      questMarker.position.y = elderEnt.group.position.y + 2.85 + Math.sin(t * 3.4) * 0.14;
      questMarker.rotation.y += dt * 2.2;
      questMarker.visible = showWaypoint;
      for (const orb of obeliskOrbs) orb.rotation.y += dt * 1.1;
      for (let i = 0; i < seals.length; i++) {
        const s = seals[i];
        s.ring.rotation.z = t * (s.active ? 1.4 : 0.4);
        s.ringMat.opacity = (s.active ? 0.72 : 0.42) + 0.18 * Math.sin(t * 3.5 + i);
        if (s.active) s.beam.material.opacity = 0.42 + 0.18 * Math.sin(t * 5.0 + i);
      }

      // Billboards face camera gently
      if (camPos) {
        heroTree.mesh.rotation.y = Math.atan2(camPos.x - heroTree.group.position.x, camPos.z - heroTree.group.position.z) * 0.25;
        elderEnt.mesh.rotation.y = Math.atan2(camPos.x - ELDER_POS.x, camPos.z - ELDER_POS.z) * 0.35;
        shrineEnt.mesh.rotation.y = Math.atan2(camPos.x - SHRINE_POS.x, camPos.z - SHRINE_POS.z) * 0.4;
        chestEnt.mesh.rotation.y = Math.atan2(camPos.x - CHEST_POS.x, camPos.z - CHEST_POS.z) * 0.3;
        for (const ec of extraChests) {
          if (ec.ent?.mesh) {
            ec.ent.mesh.rotation.y = Math.atan2(camPos.x - ec.x, camPos.z - ec.z) * 0.3;
          }
        }
        for (const tr of trees) {
          tr.mesh.rotation.y = Math.atan2(camPos.x - tr.group.position.x, camPos.z - tr.group.position.z) * 0.35;
        }
        for (const s of seals) {
          s.ent.mesh.rotation.y = Math.atan2(camPos.x - s.x, camPos.z - s.z) * 0.32;
        }
      }

      shrineLight.intensity = 4.2 + Math.sin(t * 2.8) * 1.1;
      if (!this.chestOpened) {
        chestEnt.mat.uniforms.uAuraColor.value.set('#ffe27a');
        chestEnt.mat.uniforms.uAuraStrength.value = 0.25 + 0.15 * Math.sin(t * 3.0);
      }
      for (const ec of extraChests) {
        if (!ec.opened && ec.ent?.mat?.uniforms) {
          ec.ent.mat.uniforms.uAuraColor.value.set('#ffe27a');
          ec.ent.mat.uniforms.uAuraStrength.value = 0.24 + 0.14 * Math.sin(t * 3.0 + ec.x * 0.2);
        }
      }

      // Waypoint ground arrow toward current objective
      if (showWaypoint && heroPos && objectiveTarget) {
        const dx = objectiveTarget[0] - heroPos.x;
        const dz = objectiveTarget[1] - heroPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 3.8 && heroPos.z > -12.5) {
          waypoint.visible = true;
          waypoint.position.set(heroPos.x, heroPos.y + 0.14, heroPos.z);
          waypoint.rotation.y = Math.atan2(dx, dz);
          wpArrow.position.z = 1.25 + Math.sin(t * 4.5) * 0.12;
        } else {
          waypoint.visible = false;
        }
      } else {
        waypoint.visible = false;
      }

      // Step native XPBD cloth sanctuary banners!
      for (let i = 0; i < banners.length; i++) {
        const b = banners[i];
        stepCloth(b.cloth, Math.min(dt, 0.033), {
          substeps: 3,
          gravity: [0, -9.2, 0],
          wind: [0.6 + Math.sin(t * 1.4 + i) * 1.3, 0.1, 2.2 + Math.cos(t * 1.8 + i) * 1.2],
          windGust: 0.9,
          damping: 0.985,
        });
        b.geo.attributes.position.needsUpdate = true;
        b.geo.attributes.normal.needsUpdate = true;
      }

      // Bush respawn timer
      for (const bs of bushes) {
        if (!bs.alive) {
          bs.respawnT -= dt;
          if (bs.respawnT <= 0) {
            bs.alive = true;
            bs.mesh.visible = true;
            bs.mesh.scale.set(0.1, 0.1, 0.1);
          }
        } else if (bs.mesh.scale.x < 1.0) {
          const s = Math.min(1.0, bs.mesh.scale.x + dt * 3.0);
          bs.mesh.scale.set(s, s, s);
        }
      }
    },
  };
}

function makeGrassTuftTex() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 64, 64);
  const blades = [
    [12, 64, 4, 24], [20, 64, 12, 16], [28, 64, 24, 14],
    [36, 64, 38, 12], [44, 64, 52, 18], [52, 64, 60, 28],
  ];
  g.lineCap = 'round';
  for (const [x0, y0, x1, y1] of blades) {
    const gr = g.createLinearGradient(x0, y0, x1, y1);
    gr.addColorStop(0, '#5f8c3c');
    gr.addColorStop(1, '#c8df78');
    g.strokeStyle = gr;
    g.lineWidth = 6.2;
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo((x0 + x1) * 0.5 + (x1 - x0) * 0.2, y1 + 16, x1, y1);
    g.stroke();
  }
  // Tiny subtle wildflower dots blending into meadow palette
  const dots = [[14, 28, '#fff7cc'], [38, 22, '#ffe066'], [50, 30, '#fff7d9']];
  for (const [fx, fy, col] of dots) {
    g.fillStyle = col;
    g.beginPath();
    g.arc(fx, fy, 2.2, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeArcadeMarqueeTex(text, accentHex) {
  const c = document.createElement('canvas');
  c.width = 192; c.height = 144;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, 144);
  bg.addColorStop(0, '#101428');
  bg.addColorStop(1, '#1e1938');
  g.fillStyle = bg;
  g.fillRect(0, 0, 192, 144);
  g.strokeStyle = accentHex;
  g.lineWidth = 6;
  g.strokeRect(8, 8, 176, 128);
  g.fillStyle = accentHex;
  g.globalAlpha = 0.16;
  for (let y = 18; y < 126; y += 12) g.fillRect(14, y, 164, 3);
  g.globalAlpha = 1;
  g.font = 'bold 16px ui-monospace, monospace';
  g.textAlign = 'center';
  g.fillStyle = '#fff5cf';
  g.fillText('GOLD SAUCER', 96, 48);
  g.font = '900 30px ui-monospace, monospace';
  g.fillStyle = accentHex;
  g.fillText(text, 96, 94);
  g.font = 'bold 12px ui-monospace, monospace';
  g.fillStyle = 'rgba(255,245,207,0.82)';
  g.fillText('[E] ENTER', 96, 120);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
