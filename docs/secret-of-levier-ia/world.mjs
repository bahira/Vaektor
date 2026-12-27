// Sculpted 3-zone HD-2D world: Prairie de Mana, Ruines de Mousse, Sanctuaire de l'Arbre Mana.
// Integrates real painted PBR tiles + Sobel normals, GLSL river, XPBD cloth banners (engine/cloth.mjs),
// volumetric golden god-ray shafts, swaying SSS canopy trees, bridge, shrine & chest.
import * as THREE from '../vendor/three.module.js';
import { createClothGrid, stepCloth } from '../engine/cloth.mjs';
import { createBillboardEntity, loadSpriteTex, createSssSpriteMaterial } from './sprites.mjs';

export function riverCenterZ(x) {
  return 12.2 + Math.sin(x * 0.12) * 1.4;
}

export function getZoneName(z) {
  if (z < -11.5) return "Sanctuaire de l'Arbre Levier-IA";
  if (z < 9.8) return 'Ruines du Savoir';
  return 'Prairie de Levier';
}

export function getTerrainHeight(x, z) {
  // South & center base rolling hills
  let h = Math.sin(x * 0.085) * Math.cos(z * 0.09) * 0.28 + Math.sin((x + z) * 0.05) * 0.16;

  // Flatten playable central corridor
  const corr = Math.min(1, Math.max(0, (Math.abs(x) - 10) / 14));
  h *= (0.32 + 0.68 * corr);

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

  // Raised outer valley walls so the player sees lush hills instead of a cliff edge
  const edgeD = Math.max(Math.abs(x) - 24, Math.abs(z) - 31);
  if (edgeD > 0) h += edgeD * edgeD * 0.032;

  // Carve winding Mana River bed
  const rz = riverCenterZ(x);
  const rDist = Math.abs(z - rz);
  if (rDist < 3.6) {
    const carve = 1.0 - smoothstep(1.3, 3.6, rDist);
    h -= carve * 1.15;
  }

  return h;
}

export function getWalkHeight(x, z) {
  const th = getTerrainHeight(x, z);
  // Timber bridge deck override
  if (Math.abs(x) <= 2.95 && z >= 9.4 && z <= 15.1) {
    const t = Math.abs(z - 12.25) / 2.85;
    const arch = Math.cos(Math.min(1, t) * Math.PI * 0.5) * 0.34;
    return Math.max(th, 0.28 + arch);
  }
  return th;
}

function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function clampWorldPos(x, z, radius = 0.65) {
  let nx = Math.max(-21.5 + radius, Math.min(21.5 - radius, x));
  let nz = Math.max(-28.0 + radius, Math.min(29.0 - radius, z));

  // Keep player out of deep river unless crossing timber bridge
  const rz = riverCenterZ(nx);
  const onBridge = Math.abs(nx) <= 2.55;
  if (!onBridge) {
    const dz = nz - rz;
    const minDist = 2.05 + radius;
    if (Math.abs(dz) < minDist) {
      nz = dz >= 0 ? rz + minDist : rz - minDist;
    }
  }

  // Keep out of the colossal Mana Tree trunk base
  const tx = nx, tz = nz + 29.8;
  const td = Math.hypot(tx, tz);
  if (td < 3.2 + radius) {
    const inv = (3.2 + radius) / Math.max(td, 0.001);
    nx = tx * inv;
    nz = -29.8 + tz * inv;
  }

  return [nx, nz];
}

export function buildManaWorld(scene, assetsDir = './assets/levier-ia/') {
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const grassCol = loadSpriteTex(assetsDir + 'tex-grass-col.webp', true, true);
  const grassNrm = loadSpriteTex(assetsDir + 'tex-grass-nrm.webp', false, true);
  const stoneCol = loadSpriteTex(assetsDir + 'tex-stone-col.webp', true, true);
  const stoneNrm = loadSpriteTex(assetsDir + 'tex-stone-nrm.webp', false, true);
  const skyTex = loadSpriteTex(assetsDir + 'sky-horizon.jpg', true, false);
  const manaTreeTex = loadSpriteTex(assetsDir + 'mana-tree.webp', true, false);
  const canopyTex = loadSpriteTex(assetsDir + 'tree-canopy.webp', true, false);
  const shrineTex = loadSpriteTex(assetsDir + 'shrine.webp', true, false);

  // 1. Panoramic Hiroo Isono watercolor sky dome
  const skyGeo = new THREE.SphereGeometry(115, 36, 20);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: {
      uSky: { value: skyTex },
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
      uniform float uTime;
      varying vec3 vDir;
      void main() {
        float u = fract(atan(vDir.x, -vDir.z) / (2.0 * 3.14159265) + 0.5);
        float v = clamp(vDir.y * 1.35 + 0.22, 0.02, 0.98);
        vec3 col = texture2D(uSky, vec2(u, v)).rgb;
        // Soft sunlit zenith fade
        float horizonGlow = pow(max(0.0, 1.0 - abs(vDir.y - 0.06) * 2.8), 3.0);
        col += vec3(0.24, 0.16, 0.06) * horizonGlow;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  worldGroup.add(skyMesh);

  // 2. Sculpted vertex-blended PBR terrain (grass <-> stone + Sobel normals!)
  const TERRAIN_SZ = 84;
  const SEG = 112;
  const tGeo = new THREE.PlaneGeometry(TERRAIN_SZ, TERRAIN_SZ, SEG, SEG);
  tGeo.rotateX(-Math.PI * 0.5);
  const posAttr = tGeo.attributes.position;
  const weights = new Float32Array(posAttr.count * 3); // r=stone, g=sand/bank, b=sunlit moss
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = getTerrainHeight(x, z);
    posAttr.setY(i, y);

    // Stone mask: Sanctuary Arena + Ruins Courtyard + Ramp + Stepping path
    const distA = Math.hypot(x, z + 21);
    const arenaStone = 1.0 - smoothstep(8.2, 10.6, distA);
    const ruinStone = (1.0 - smoothstep(5.4, 8.8, Math.abs(x))) * (1.0 - smoothstep(-10.0, -13.0, z)) * smoothstep(-13.0, -10.0, z + 0.1);
    const ruinsBox = (1.0 - smoothstep(4.8, 8.5, Math.abs(x))) * (1.0 - smoothstep(5.0, 8.6, Math.abs(z - 0.5)));
    const rampStone = (1.0 - smoothstep(2.4, 3.8, Math.abs(x))) * smoothstep(-8.2, -9.8, z) * (1.0 - smoothstep(-13.4, -14.8, z));
    const meadowPath = (1.0 - smoothstep(1.3, 2.7, Math.abs(x))) * smoothstep(14.0, 15.8, z) * (1.0 - smoothstep(26.0, 29.0, z));
    const stoneW = Math.min(1.0, Math.max(arenaStone, ruinsBox * 0.92, rampStone * 0.95, meadowPath * 0.58, ruinStone * 0.0));

    // River sandy bank
    const rDist = Math.abs(z - riverCenterZ(x));
    const bankW = 1.0 - smoothstep(1.5, 3.5, rDist);

    // Dappled sunlight meadow warmth
    const mossW = 0.5 + 0.5 * Math.sin(x * 0.14) * Math.cos(z * 0.11);

    weights[i * 3] = stoneW;
    weights[i * 3 + 1] = bankW;
    weights[i * 3 + 2] = mossW;
  }
  tGeo.setAttribute('aWeight', new THREE.BufferAttribute(weights, 3));
  tGeo.computeVertexNormals();

  const terrainMat = new THREE.ShaderMaterial({
    uniforms: {
      uGrassCol: { value: grassCol },
      uGrassNrm: { value: grassNrm },
      uStoneCol: { value: stoneCol },
      uStoneNrm: { value: stoneNrm },
      uSunDir: { value: new THREE.Vector3(0.55, 0.78, -0.35).normalize() },
      uSunCol: { value: new THREE.Color('#fff0c8') },
      uAmbCol: { value: new THREE.Color('#5a7e6e') },
      uFogColor: { value: new THREE.Color('#c8e4d8') },
      uFogDensity: { value: 0.0085 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aWeight;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vPosW;
      varying vec3 vWeight;
      void main() {
        vUv = uv * 11.5;
        vWeight = aWeight;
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

      void main() {
        float wStone = smoothstep(0.18, 0.78, vWeight.x);
        float wBank = vWeight.y;
        float wMoss = vWeight.z;

        vec3 gCol = texture2D(uGrassCol, vUv).rgb;
        vec3 sCol = texture2D(uStoneCol, vUv * 0.92).rgb;
        vec3 gN = texture2D(uGrassNrm, vUv).rgb * 2.0 - 1.0;
        vec3 sN = texture2D(uStoneNrm, vUv * 0.92).rgb * 2.0 - 1.0;

        vec3 albedo = mix(gCol, sCol, wStone);
        // Subtle warm golden-sand tint along river banks
        vec3 bankCol = vec3(0.68, 0.59, 0.42);
        albedo = mix(albedo, mix(albedo, bankCol, 0.58), wBank * (1.0 - wStone * 0.7));
        // Subtle dappled canopy light variation
        albedo *= mix(0.88, 1.08, wMoss * 0.7 + 0.3 * sin(vPosW.x * 0.22 + uTime * 0.25));

        vec3 tn = mix(gN, sN, wStone);
        vec3 N = normalize(vNormalW + vec3(tn.x * 0.42, 0.0, -tn.y * 0.42));
        float ndl = max(dot(N, uSunDir), 0.0);
        // Subtle rim sun scatter along grassy ridges
        vec3 V = normalize(cameraPosition - vPosW);
        float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        vec3 col = albedo * (uAmbCol * 0.78 + uSunCol * (0.28 + 0.72 * ndl));
        col += vec3(0.16, 0.22, 0.08) * fres * (1.0 - wStone) * 0.35;

        // Golden sanctuary mana rune circle inlaid around (0, -21)
        float distA = length(vPosW.xz - vec2(0.0, -21.0));
        float ring1 = smoothstep(0.16, 0.0, abs(distA - 8.4));
        float ring2 = smoothstep(0.12, 0.0, abs(distA - 5.2));
        float runeGlow = (ring1 + ring2 * 0.7) * (0.65 + 0.35 * sin(uTime * 2.2 + distA));
        col += vec3(0.18, 0.85, 0.78) * runeGlow * 0.55;

        // Aerial perspective fog (Secret of Mana turquoise golden mist)
        float dist = length(cameraPosition - vPosW);
        float fogF = 1.0 - exp(-pow(dist * uFogDensity, 1.65));
        col = mix(col, uFogColor, clamp(fogF, 0.0, 0.78));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const terrainMesh = new THREE.Mesh(tGeo, terrainMat);
  worldGroup.add(terrainMesh);

  // 3. Sparkling GLSL Mana River (caustics + Fresnel sky + foam banks!)
  const rGeo = new THREE.PlaneGeometry(80, 6.2, 72, 12);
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
    uniforms: { uTime: { value: 0 } },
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
      varying vec2 vUv;
      varying vec3 vPosW;
      void main() {
        vec2 p = vec2(vPosW.x * 0.42 - uTime * 0.72, vPosW.z * 0.55);
        float w1 = sin(p.x * 3.1 + sin(p.y * 4.2 + uTime));
        float w2 = cos(p.y * 5.3 - p.x * 2.4 + uTime * 1.4);
        float caust = pow(max(0.0, (w1 + w2) * 0.5), 2.5);
        float edge = abs(vUv.y - 0.5) * 2.0;
        float foam = smoothstep(0.68, 0.94, edge + 0.14 * w1) * (1.0 - smoothstep(0.96, 1.0, edge));
        vec3 deep = vec3(0.06, 0.42, 0.58);
        vec3 shallow = vec3(0.24, 0.78, 0.78);
        vec3 col = mix(deep, shallow, 0.45 + 0.35 * edge);
        col += vec3(0.55, 0.96, 1.0) * caust * 0.55;
        col = mix(col, vec3(0.94, 0.99, 1.0), foam * 0.78);
        float alpha = mix(0.84, 0.0, smoothstep(0.84, 1.0, edge));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const riverMesh = new THREE.Mesh(rGeo, riverMat);
  riverMesh.renderOrder = 1;
  worldGroup.add(riverMesh);

  // 4. Timber Bridge across Mana River
  const bridge = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: '#7c5332', roughness: 0.85, metalness: 0.04 });
  const ropeMat = new THREE.MeshStandardMaterial({ color: '#c49a56', roughness: 0.8 });
  const nPlanks = 14;
  for (let i = 0; i < nPlanks; i++) {
    const t = i / (nPlanks - 1);
    const z = 9.5 + t * 5.5;
    const arch = Math.cos((t - 0.5) * Math.PI) * 0.34;
    const plank = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.16, 0.36), woodMat);
    plank.position.set(0, 0.28 + arch, z);
    bridge.add(plank);
  }
  for (const sx of [-2.65, 2.65]) {
    for (let i = 0; i <= 4; i++) {
      const z = 9.6 + i * 1.32;
      const arch = Math.cos(((z - 12.25) / 5.5) * Math.PI) * 0.34;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.35, 7), woodMat);
      post.position.set(sx, 0.72 + arch, z);
      bridge.add(post);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 5.5), ropeMat);
    rail.position.set(sx, 1.36, 12.25);
    bridge.add(rail);
  }
  worldGroup.add(bridge);

  // 5. Ancient Mossy Ruins Pillars & Sanctuary Gate Obelisks (unobstructed boss vista!)
  const pillarMat = new THREE.MeshStandardMaterial({
    map: stoneCol, normalMap: stoneNrm, normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.86, metalness: 0.04,
  });
  const pillarCoords = [
    [-8.4, 5.2, 4.8], [8.4, 5.2, 4.2],
    [-9.2, -4.4, 5.4], [9.2, -4.4, 4.8],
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
  // Ornate gilded finials & horizontal banner arms on the flanking Sanctuary obelisks (zero camera obstruction!)
  const finialMat = new THREE.MeshStandardMaterial({ color: '#f0b942', roughness: 0.35, metalness: 0.75 });
  for (const sx of [-7.8, 7.8]) {
    const py = getTerrainHeight(sx, -11.5);
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.52, 1), new THREE.MeshStandardMaterial({
      color: '#46f5e6', emissive: '#18a8a0', emissiveIntensity: 0.85, roughness: 0.2,
    }));
    orb.position.set(sx, py + 6.95, -11.5);
    worldGroup.add(orb);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.75, 8), finialMat);
    arm.rotation.z = Math.PI * 0.5;
    arm.position.set(sx, py + 5.45, -10.75);
    worldGroup.add(arm);
  }

  // 6. Real painted Mana Shrine Altar (heal station!) + Gilded 3D Treasure Chest
  const shrinePos = { x: -5.2, z: 1.4 };
  const shrineEnt = createBillboardEntity(shrineTex, 3.8, 1.0, {
    sssStrength: 0.62, sssColor: '#36f0e2', shadowRadius: 1.5,
  });
  shrineEnt.group.position.set(shrinePos.x, getTerrainHeight(shrinePos.x, shrinePos.z), shrinePos.z);
  worldGroup.add(shrineEnt.group);
  const shrineLight = new THREE.PointLight('#38f5e6', 4.5, 11);
  shrineLight.position.set(shrinePos.x, shrineEnt.group.position.y + 2.3, shrinePos.z + 0.5);
  worldGroup.add(shrineLight);

  const chestPos = { x: 5.4, z: 1.2 };
  const chestGroup = new THREE.Group();
  const goldMat = new THREE.MeshStandardMaterial({ color: '#f0b942', roughness: 0.34, metalness: 0.78 });
  const chestWood = new THREE.MeshStandardMaterial({ color: '#6b3820', roughness: 0.78, metalness: 0.08 });
  const chestBase = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.62, 0.78), chestWood);
  chestBase.position.y = 0.31;
  const chestBand = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.14, 0.82), goldMat);
  chestBand.position.y = 0.56;
  const chestLid = new THREE.Group();
  chestLid.position.set(0, 0.62, -0.39);
  const lidMesh = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.32, 0.8), chestWood);
  lidMesh.position.set(0, 0.16, 0.39);
  const lidTrim = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.08, 0.84), goldMat);
  lidTrim.position.set(0, 0.31, 0.39);
  chestLid.add(lidMesh, lidTrim);
  chestGroup.add(chestBase, chestBand, chestLid);
  chestGroup.position.set(chestPos.x, getTerrainHeight(chestPos.x, chestPos.z), chestPos.z);
  worldGroup.add(chestGroup);

  // 7. Two Native XPBD Cloth Sanctuary Banners (engine/cloth.mjs!)
  const bannerTex = makeBannerTexture();
  const banners = [];
  for (const bx of [-7.8, 7.8]) {
    const by = getTerrainHeight(bx, -11.5) + 5.42;
    const cloth = createClothGrid({
      cols: 8, rows: 10, width: 1.48, height: 3.4,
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
      sssStrength: 0.72, sssColor: '#ff3d47', alphaTest: 0.1,
      sway: 0, ambient: '#846266', sunColor: '#ffe0a8',
    });
    const bMesh = new THREE.Mesh(bGeo, bMat);
    worldGroup.add(bMesh);
    banners.push({ cloth, geo: bGeo, mat: bMat, mesh: bMesh });
  }

  // 8. Colossal Sacred Mana Tree (centerpiece behind boss arena!)
  const heroTree = createBillboardEntity(manaTreeTex, 18.5, 4 / 3, {
    sssStrength: 0.65, sssColor: '#ffe066', sway: 0.18, swayMask: 0.42,
    shadow: false, alphaTest: 0.24,
  });
  heroTree.group.position.set(0, 0.9, -30.5);
  worldGroup.add(heroTree.group);

  // Volumetric golden god-ray shafts slanting down through the Mana Tree canopy!
  const shafts = [];
  const shaftGeo = new THREE.PlaneGeometry(3.8, 22);
  for (let i = 0; i < 4; i++) {
    const sMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uSeed: { value: i * 1.7 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `
        uniform float uTime; uniform float uSeed; varying vec2 vUv;
        void main() {
          float xFade = sin(vUv.x * 3.14159);
          float yFade = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.55, vUv.y);
          float shimmer = 0.72 + 0.28 * sin(uTime * 0.9 + uSeed + vUv.y * 2.5);
          float a = xFade * xFade * yFade * 0.12 * shimmer;
          gl_FragColor = vec4(1.0, 0.90, 0.55, a);
        }
      `,
    });
    const m = new THREE.Mesh(shaftGeo, sMat);
    m.position.set(-7.5 + i * 5.0, 9.2, -23.5 - (i % 2) * 2.2);
    m.rotation.z = -0.32;
    m.rotation.y = 0.12 * (i - 1.5);
    worldGroup.add(m);
    shafts.push(m);
  }

  // 9. Layered Painted Forest Perimeter (canopy trees with wind-sway + SSS glow!)
  const treePositions = [
    [-16, 24, 9.5], [16, 25, 10.2], [-20, 17, 10.5], [19, 17.5, 9.8],
    [-17, 6, 10.8], [16.5, 5, 10.0], [-19, -5, 11.2], [18.5, -5.5, 10.8],
    [-16, -15, 11.5], [16.2, -15.5, 11.2], [-15.5, -24, 12.2], [15.5, -24.5, 12.0],
    [-11, 29.5, 9.8], [11.5, 29.5, 9.5], [-24, -10, 12.5], [24, -10, 12.5],
    [-19, -29, 13.0], [19, -29, 12.8], [-25, 12, 11.2], [25, 12, 11.5],
  ];
  const sssSprites = [shrineEnt.mat, heroTree.mat, ...banners.map(b => b.mat)];
  const trees = [];
  treePositions.forEach(([tx, tz, th], idx) => {
    const ty = getTerrainHeight(tx, tz);
    const tEnt = createBillboardEntity(canopyTex, th, 1.0, {
      sssStrength: 0.56, sssColor: '#b9f566', sway: 0.16, swayMask: 0.36,
      flip: idx % 2 === 1, shadowRadius: th * 0.28, shadowOpacity: 0.52,
      alphaTest: 0.26,
    });
    tEnt.group.position.set(tx, ty - 0.15, tz);
    worldGroup.add(tEnt.group);
    sssSprites.push(tEnt.mat);
    trees.push(tEnt);
  });

  // 10. Instanced swaying SSS Meadow Grass Blades & Wildflowers (1 draw call!)
  const GRASS_COUNT = 520;
  const gGeo = new THREE.PlaneGeometry(0.42, 0.56, 1, 1);
  gGeo.translate(0, 0.28, 0);
  const gMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    map: makeGrassTuftTex(),
    alphaTest: 0.3,
    side: THREE.DoubleSide,
  });
  const grassInst = new THREE.InstancedMesh(gGeo, gMat, GRASS_COUNT);
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  let placed = 0;
  let seed = 4242;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  while (placed < GRASS_COUNT) {
    const gx = (rnd() - 0.5) * 42;
    const gz = (rnd() - 0.5) * 52 + 2;
    if (Math.abs(gz - riverCenterZ(gx)) < 2.6) continue;
    if (Math.hypot(gx, gz + 21) < 9.5) continue; // keep stone boss arena clear
    if (Math.abs(gx) < 3.6 && gz > 14.5 && gz < 26) continue; // keep meadow path clear
    if (Math.abs(gx) < 5.0 && Math.abs(gz - 0.5) < 4.5) continue; // keep center courtyard readable
    const gy = getTerrainHeight(gx, gz);
    dummy.position.set(gx, gy - 0.04, gz);
    dummy.rotation.set(0, rnd() * Math.PI, 0);
    const sc = 0.72 + rnd() * 0.75;
    dummy.scale.set(sc, sc * (0.85 + rnd() * 0.4), sc);
    dummy.updateMatrix();
    grassInst.setMatrixAt(placed, dummy.matrix);
    cTmp.setHSL(0.25 + rnd() * 0.08, 0.55 + rnd() * 0.18, 0.58 + rnd() * 0.16);
    grassInst.setColorAt(placed, cTmp);
    placed++;
  }
  grassInst.instanceMatrix.needsUpdate = true;
  if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
  worldGroup.add(grassInst);

  // 11. Slashable Painted Flowering Bushes (drop Candy / Walnut / Gold!)
  const bushes = [];
  const bushCoords = [
    [-4.8, 22.0], [4.6, 21.2], [-6.5, 17.8], [6.2, 18.2],
    [-8.0, 2.2], [8.2, 3.0], [-7.2, -3.2], [7.5, -2.5],
  ];
  const bushMat = createSssSpriteMaterial(makeBushTex(), {
    sssStrength: 0.55, sssColor: '#c2f768', sway: 0.08, swayMask: 0.25, alphaTest: 0.3,
  });
  for (let i = 0; i < bushCoords.length; i++) {
    const [bx, bz] = bushCoords[i];
    const by = getTerrainHeight(bx, bz);
    const geo = new THREE.PlaneGeometry(1.95, 1.48);
    geo.translate(0, 0.68, 0);
    const m = new THREE.Mesh(geo, bushMat);
    m.position.set(bx, by, bz);
    m.rotation.y = (i % 2 === 0 ? 0.12 : -0.14);
    worldGroup.add(m);
    bushes.push({ x: bx, y: by + 0.45, z: bz, radius: 0.85, alive: true, respawnT: 0, mesh: m });
  }
  const extraSssMats = [bushMat];

  return {
    worldGroup,
    shrinePos,
    shrineEnt,
    shrineLight,
    chestPos,
    chestGroup,
    chestLid,
    chestOpened: false,
    bushes,
    trees,
    heroTree,
    banners,
    sssSprites,
    setSSS(enabled) {
      const mul = enabled ? 1.0 : 0.0;
      shrineEnt.mat.uniforms.uSssStrength.value = 0.62 * mul;
      heroTree.mat.uniforms.uSssStrength.value = 0.65 * mul;
      for (const b of banners) b.mat.uniforms.uSssStrength.value = 0.72 * mul;
      for (const t of trees) t.mat.uniforms.uSssStrength.value = 0.56 * mul;
      for (const m of extraSssMats) m.uniforms.uSssStrength.value = 0.55 * mul;
    },
    update(t, dt, camPos) {
      skyMat.uniforms.uTime.value = t;
      terrainMat.uniforms.uTime.value = t;
      riverMat.uniforms.uTime.value = t;
      for (const m of sssSprites) m.uniforms.uTime.value = t;
      for (const m of extraSssMats) m.uniforms.uTime.value = t;
      for (const s of shafts) s.material.uniforms.uTime.value = t;

      // Keep billboard trees facing camera horizontally
      if (camPos) {
        const yawHero = Math.atan2(camPos.x - heroTree.group.position.x, camPos.z - heroTree.group.position.z);
        heroTree.mesh.rotation.y = yawHero * 0.25;
        for (const tr of trees) {
          tr.mesh.rotation.y = Math.atan2(camPos.x - tr.group.position.x, camPos.z - tr.group.position.z) * 0.35;
        }
        shrineEnt.mesh.rotation.y = Math.atan2(camPos.x - shrineEnt.group.position.x, camPos.z - shrineEnt.group.position.z) * 0.45;
      }

      shrineLight.intensity = 4.2 + Math.sin(t * 2.8) * 1.1;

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

      // Open chest lid smoothly once looted
      if (this.chestOpened && chestLid.rotation.x > -1.85) {
        chestLid.rotation.x = Math.max(-1.85, chestLid.rotation.x - dt * 5.2);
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

function makeBannerTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#8f1628');
  grad.addColorStop(0.65, '#c42436');
  grad.addColorStop(1, '#781020');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 256);
  // Gold embroidered border
  g.strokeStyle = '#f2c14e';
  g.lineWidth = 8;
  g.strokeRect(8, 8, 112, 240);
  // Mana Tree emblem
  g.fillStyle = '#ffe082';
  g.beginPath();
  g.arc(64, 96, 26, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#36f0e2';
  g.beginPath();
  g.moveTo(64, 70); g.lineTo(78, 96); g.lineTo(64, 122); g.lineTo(50, 96); g.closePath();
  g.fill();
  g.fillStyle = '#f2c14e';
  g.fillRect(58, 124, 12, 58);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeGrassTuftTex() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 64, 64);
  const blades = [[14, 64, 6, 16], [24, 64, 18, 6], [32, 64, 34, 4], [42, 64, 48, 12], [50, 64, 58, 22]];
  g.lineCap = 'round';
  for (const [x0, y0, x1, y1] of blades) {
    const gr = g.createLinearGradient(x0, y0, x1, y1);
    gr.addColorStop(0, '#2d6a32');
    gr.addColorStop(1, '#9de35e');
    g.strokeStyle = gr;
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo((x0 + x1) * 0.5, y1 + 18, x1, y1);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeBushTex() {
  const c = document.createElement('canvas');
  c.width = 160; c.height = 128;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 160, 128);
  // Soft shadow base
  g.fillStyle = 'rgba(20, 44, 24, 0.32)';
  g.beginPath(); g.ellipse(80, 114, 58, 12, 0, 0, Math.PI * 2); g.fill();
  // Layered gouache leaf lobes (dark back -> mid emerald -> sunlit lime highlights)
  const drawLobes = (lobes, fill, stroke) => {
    for (const [x, y, r] of lobes) {
      g.fillStyle = fill;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      if (stroke) { g.strokeStyle = stroke; g.lineWidth = 2.5; g.stroke(); }
    }
  };
  drawLobes([[48, 86, 26], [112, 86, 26], [80, 74, 34], [62, 62, 24], [98, 62, 24]], '#26582c', '#1a381d');
  drawLobes([[52, 82, 21], [108, 82, 21], [80, 68, 28], [66, 58, 19], [95, 58, 19]], '#3e853c', null);
  drawLobes([[56, 72, 13], [80, 56, 17], [98, 62, 12], [68, 52, 11]], '#80c84b', null);
  drawLobes([[76, 48, 7], [58, 66, 6], [100, 56, 5]], '#b8e878', null);
  // Tiny buttercup & white clover flowers matching tex-grass!
  const flowers = [[52, 74, '#fff9d6'], [88, 54, '#ffe052'], [104, 72, '#fff9d6'], [69, 64, '#ffe052'], [92, 76, '#ff9ec2']];
  for (const [fx, fy, col] of flowers) {
    g.fillStyle = col;
    g.beginPath(); g.arc(fx, fy, 4.2, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#d98a1c';
    g.beginPath(); g.arc(fx, fy, 1.5, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

