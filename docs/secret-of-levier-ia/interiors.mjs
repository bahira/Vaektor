// Enterable 3D building interiors (Forge d'Éther, Auberge du Chêne, Sanctuaire des Archives)
// & 3-floor gothic dungeon (Catacombes du Noyau I, II, III) rendered inside a dedicated interiorGroup.
import * as THREE from '../vendor/three.module.js';
import { createBillboardEntity, loadSpriteTex } from './sprites.mjs';

export const OVERWORLD_PORTALS = [
  { id: 'forge',    x: -8.2,  z: 25.4, radius: 2.35, label: "Forge d'Éther", shortTag: 'FORGE', color: '#ff9238' },
  { id: 'inn',      x:  8.2,  z: 25.4, radius: 2.35, label: 'Auberge du Chêne', shortTag: 'AUBERGE', color: '#ffd86b' },
  { id: 'archives', x: 13.8,  z: 27.6, radius: 2.35, label: 'Sanctuaire des Archives', shortTag: 'ARCHIV', color: '#5ef5eb' },
  { id: 'dungeon1', x: -21.5, z: 4.5, radius: 2.75, label: 'Catacombes du Noyau', shortTag: 'DONJON', color: '#c47dff' },
];

export const INTERIOR_DEFS = {
  forge: {
    id: 'forge', name: "Forge d'Éther", env: 'interior', isDungeon: false,
    w: 16, d: 14, h: 6.4, spawn: [0, 2.2],
    returnPortal: { id: 'overworld', x: -8.2, z: 23.0 },
    exitPos: [0, 6.0],
    fog: '#2c1810', bg: '#1e100a', sunCol: '#ffb870', sunInt: 1.5, hemiSky: '#ffdfb0', hemiGnd: '#6b3b22',
    tint: '#7a2f10', tintMix: 0.12, bloom: 0.34,
  },
  inn: {
    id: 'inn', name: 'Auberge du Chêne', env: 'interior', isDungeon: false,
    w: 18, d: 14, h: 6.2, spawn: [0, 2.2],
    returnPortal: { id: 'overworld', x: 8.2, z: 23.0 },
    exitPos: [0, 6.0],
    fog: '#2a2016', bg: '#1b140d', sunCol: '#ffe2a8', sunInt: 1.45, hemiSky: '#fff0cc', hemiGnd: '#593d20',
    tint: '#6e4a1c', tintMix: 0.1, bloom: 0.28,
  },
  archives: {
    id: 'archives', name: 'Sanctuaire des Archives', env: 'interior', isDungeon: false,
    w: 18, d: 16, h: 7.4, spawn: [0, 2.8],
    returnPortal: { id: 'overworld', x: 13.8, z: 25.0 },
    exitPos: [0, 6.8],
    fog: '#12262e', bg: '#0c1b22', sunCol: '#a2fff4', sunInt: 1.35, hemiSky: '#b8f5ff', hemiGnd: '#295057',
    tint: '#11545c', tintMix: 0.14, bloom: 0.36,
  },
  dungeon1: {
    id: 'dungeon1', name: 'Catacombes · I : Salle des Sceaux', env: 'dungeon', isDungeon: true, floor: 1,
    w: 18, d: 24, h: 8.0, spawn: [0, 6.8],
    returnPortal: { id: 'overworld', x: -21.5, z: 7.6 },
    exitPos: [0, 10.8], nextPos: [0, -10.8], nextId: 'dungeon2',
    fog: '#231b38', bg: '#140f24', sunCol: '#dfd0ff', sunInt: 2.15, hemiInt: 1.85, hemiSky: '#c7b8f0', hemiGnd: '#534570',
    tint: '#2e164d', tintMix: 0.12, bloom: 0.36,
  },
  dungeon2: {
    id: 'dungeon2', name: 'Catacombes · II : Crypte du Risque', env: 'dungeon', isDungeon: true, floor: 2,
    w: 20, d: 26, h: 8.4, spawn: [0, 7.6],
    prevPos: [0, 11.8], prevId: 'dungeon1', nextPos: [0, -11.8], nextId: 'dungeon3',
    fog: '#2b1b2e', bg: '#180e1c', sunCol: '#ffbfd0', sunInt: 2.15, hemiInt: 1.85, hemiSky: '#ebb8cf', hemiGnd: '#633c4d',
    tint: '#4f142c', tintMix: 0.12, bloom: 0.38,
  },
  dungeon3: {
    id: 'dungeon3', name: "Catacombes · III : Chambre de l'Archonte", env: 'boss', isDungeon: true, floor: 3,
    w: 22, d: 26, h: 10.5, spawn: [0, 5.6],
    prevPos: [0, 11.8], prevId: 'dungeon2',
    fog: '#1e2c3d', bg: '#111a26', sunCol: '#c6ffe8', sunInt: 2.25, hemiInt: 1.9, hemiSky: '#c8f0eb', hemiGnd: '#4f5a73',
    tint: '#1c2b3a', tintMix: 0.14, bloom: 0.40,
  },
  prologue: {
    id: 'prologue', name: 'Citadelle Céleste', env: 'prologue', isDungeon: true, isPrologue: true, floor: 0,
    w: 24, d: 28, h: 12.0, spawn: [0, 7.6],
    fog: '#0f2040', bg: '#081226', sunCol: '#b6eeff', sunInt: 2.35, hemiInt: 1.95, hemiSky: '#d9f6ff', hemiGnd: '#384c82',
    tint: '#12264d', tintMix: 0.10, bloom: 0.42,
  },
};

let _softGlowTex = null;
function makeSoftGlowTex() {
  if (_softGlowTex) return _softGlowTex;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0.0, 'rgba(255,255,255,0.95)');
  gr.addColorStop(0.28, 'rgba(255,255,255,0.48)');
  gr.addColorStop(0.65, 'rgba(255,255,255,0.12)');
  gr.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  _softGlowTex = new THREE.CanvasTexture(c);
  _softGlowTex.colorSpace = THREE.SRGBColorSpace;
  return _softGlowTex;
}

function makePortalDisc(color, radius = 1.25) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.65, radius, 28),
    new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.78, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false,
    })
  );
  ring.rotation.x = -Math.PI * 0.5;
  const inner = new THREE.Mesh(
    new THREE.CircleGeometry(radius * 0.68, 24),
    new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.25, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false,
    })
  );
  inner.rotation.x = -Math.PI * 0.5;
  inner.position.y = 0.02;
  const arch = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.85, 0.07, 8, 24, Math.PI),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  arch.position.y = 0.1;
  g.add(ring, inner, arch);
  g.userData.ring = ring;
  g.userData.arch = arch;
  return g;
}

function makeTorch(x, y, z, color = '#ffaa44') {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const sconce = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.06, 0.55, 6),
    new THREE.MeshStandardMaterial({ color: '#47362b', roughness: 0.7, metalness: 0.6 })
  );
  const flame = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.14, 0),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  flame.position.y = 0.36;
  const haloMat = new THREE.SpriteMaterial({
    map: makeSoftGlowTex(), color, transparent: true, opacity: 0.72,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.scale.set(2.1, 2.1, 1);
  halo.position.y = 0.38;
  g.add(sconce, flame, halo);
  g.userData.flame = flame;
  g.userData.halo = halo;
  return g;
}

function tiledTex(base, rx, ry) {
  const c = base.clone();
  c.wrapS = THREE.RepeatWrapping;
  c.wrapT = THREE.RepeatWrapping;
  c.repeat.set(rx, ry);
  if (base.image) c.needsUpdate = true;
  return c;
}

function buildBoxRoom(def, floorMat, wallMat, trimColor = '#3a2b20', sideWallMat = null, openNorth = false) {
  const grp = new THREE.Group();
  const { w, d, h } = def;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), floorMat);
  floor.rotation.x = -Math.PI * 0.5;
  grp.add(floor);

  if (!openNorth) {
    // Back wall (North), Left (West), Right (East) — South open for HD-2D camera sightline!
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, h, 0.5), wallMat);
    backWall.position.set(0, h * 0.5, -d * 0.5 - 0.25);
    const westWall = new THREE.Mesh(new THREE.BoxGeometry(0.5, h, d), sideWallMat || wallMat);
    westWall.position.set(-w * 0.5 - 0.25, h * 0.5, 0);
    const eastWall = new THREE.Mesh(new THREE.BoxGeometry(0.5, h, d), sideWallMat || wallMat);
    eastWall.position.set(w * 0.5 + 0.25, h * 0.5, 0);
    grp.add(backWall, westWall, eastWall);

    // Subtle grounded wall-base AO strips for photorealistic corner contact
    const aoMat = new THREE.MeshBasicMaterial({ color: '#05040a', transparent: true, opacity: 0.34, depthWrite: false });
    const aoNorth = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.35), aoMat);
    aoNorth.rotation.x = -Math.PI * 0.5;
    aoNorth.position.set(0, 0.015, -d * 0.5 + 0.68);
    const aoWest = new THREE.Mesh(new THREE.PlaneGeometry(1.15, d), aoMat);
    aoWest.rotation.x = -Math.PI * 0.5;
    aoWest.position.set(-w * 0.5 + 0.58, 0.014, 0);
    const aoEast = new THREE.Mesh(new THREE.PlaneGeometry(1.15, d), aoMat);
    aoEast.rotation.x = -Math.PI * 0.5;
    aoEast.position.set(w * 0.5 - 0.58, 0.014, 0);
    grp.add(aoNorth, aoWest, aoEast);
  }

  // Architectural trim beams & pillars for crisp HD-2D silhouettes
  const trimMat = new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.62, metalness: 0.28 });
  if (!openNorth) {
    const backBeam = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.35, 0.68), trimMat);
    backBeam.position.set(0, h - 0.2, -d * 0.5 - 0.2);
    const baseboard = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.36, 0.62), trimMat);
    baseboard.position.set(0, 0.18, -d * 0.5 - 0.18);
    grp.add(backBeam, baseboard);
  }

  const pxOff = w * 0.5 - 0.3;
  const pCount = Math.max(2, Math.floor(d / 6));
  for (let i = 0; i <= pCount; i++) {
    const pz = -d * 0.5 + (d * i) / pCount;
    for (const sx of [-pxOff, pxOff]) {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.58, h, 0.58), trimMat);
      pil.position.set(sx, h * 0.5, pz);
      grp.add(pil);
    }
  }
  return grp;
}

export function createInteriorManager(scene, assetsDir = './assets/levier-ia/') {
  const root = new THREE.Group();
  root.visible = false;
  scene.add(root);

  const stoneCol = loadSpriteTex(assetsDir + 'tex-stone-col.webp', true, true);
  const stoneNrm = loadSpriteTex(assetsDir + 'tex-stone-nrm.webp', false, true);
  const woodCol = loadSpriteTex(assetsDir + 'tex-wood-col.webp', true, true);
  const woodNrm = loadSpriteTex(assetsDir + 'tex-wood-nrm.webp', false, true);
  const dFloorCol = loadSpriteTex(assetsDir + 'tex-dungeon-floor.webp', true, true);
  const dFloorNrm = loadSpriteTex(assetsDir + 'tex-dungeon-floor-nrm.webp', false, true);
  const dWallCol = loadSpriteTex(assetsDir + 'tex-dungeon-wall.webp', true, true);
  const dWallNrm = loadSpriteTex(assetsDir + 'tex-dungeon-wall-nrm.webp', false, true);
  const borinTex = loadSpriteTex(assetsDir + 'blacksmith.webp');
  const lyraTex = loadSpriteTex(assetsDir + 'innkeeper.webp');
  const elderTex = loadSpriteTex(assetsDir + 'elder.webp');
  const chestTex = loadSpriteTex(assetsDir + 'chest.webp');
  const chestOpenTex = loadSpriteTex(assetsDir + 'chest-open.webp');

  const rooms = {};
  const dungeonChests = {};
  const anims = {
    torches: [],
    portals: [],
    switches: [],
    traps: [],
    beams: [],
    lights: [],
    crystals: [],
    rings: [],
    gateMesh: null,
  };
  let activeId = null;

  // --- 1. FORGE D'ÉTHER ---
  {
    const def = INTERIOR_DEFS.forge;
    const fMat = new THREE.MeshStandardMaterial({ map: stoneCol, normalMap: stoneNrm, color: '#9c7862', roughness: 0.85, metalness: 0.12 });
    const wMat = new THREE.MeshStandardMaterial({ map: stoneCol, normalMap: stoneNrm, color: '#6b4735', roughness: 0.9 });
    const g = buildBoxRoom(def, fMat, wMat, '#362118');

    // Furnace alcove + textured stone hearth + arched ember glow & animated flames
    const hearthMat = new THREE.MeshStandardMaterial({ map: stoneCol, normalMap: stoneNrm, color: '#8f6b56', roughness: 0.85, metalness: 0.08 });
    const hearth = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.8, 2.0), hearthMat);
    hearth.position.set(0, 1.9, -def.d * 0.5 + 0.9);
    const hearthArch = new THREE.Mesh(
      new THREE.TorusGeometry(1.15, 0.24, 8, 24, Math.PI),
      new THREE.MeshStandardMaterial({ map: stoneCol, normalMap: stoneNrm, color: '#a87d63', roughness: 0.8 })
    );
    hearthArch.position.set(0, 1.05, -def.d * 0.5 + 1.92);
    const fireBack = new THREE.Mesh(
      new THREE.CircleGeometry(1.08, 20, 0, Math.PI),
      new THREE.MeshBasicMaterial({ color: '#ff6a18', transparent: true, opacity: 0.85 })
    );
    fireBack.position.set(0, 0.98, -def.d * 0.5 + 1.88);
    const emberBed = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 0.35, 0.45),
      new THREE.MeshBasicMaterial({ color: '#ffae38' })
    );
    emberBed.position.set(0, 0.22, -def.d * 0.5 + 1.86);
    g.add(hearth, hearthArch, fireBack, emberBed);
    for (let fi = -1; fi <= 1; fi++) {
      const th = new THREE.Group();
      th.position.set(fi * 0.55, 0.42, -def.d * 0.5 + 1.94);
      const fl = new THREE.Mesh(
        new THREE.OctahedronGeometry(fi === 0 ? 0.44 : 0.32, 0),
        new THREE.MeshBasicMaterial({ color: fi === 0 ? '#ffe066' : '#ff8a24', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      fl.position.y = 0.45;
      const hl = new THREE.Mesh(
        new THREE.SphereGeometry(0.62, 8, 6),
        new THREE.MeshBasicMaterial({ color: '#ff7b24', transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      hl.position.y = 0.45;
      th.add(fl, hl);
      th.userData.flame = fl;
      th.userData.halo = hl;
      g.add(th);
      anims.torches.push({ grp: th, room: 'forge', phase: fi * 1.7 + 0.5 });
    }
    const fLight = new THREE.PointLight('#ff9447', 9.0, 18, 1.35);
    fLight.position.set(0, 2.3, -def.d * 0.5 + 3.1);
    const anvilRim = new THREE.PointLight('#ffcf88', 4.5, 10, 1.5);
    anvilRim.position.set(-2.4, 2.4, -0.4);
    g.add(fLight, anvilRim);
    anims.lights.push({ light: fLight, base: 9.0, phase: 0.4, room: 'forge' });

    // Anvil with readable forged steel & warm furnace rim
    const anvilBase = new THREE.Mesh(
      new THREE.BoxGeometry(1.12, 0.72, 0.72),
      new THREE.MeshStandardMaterial({ color: '#6b6460', emissive: '#2a160c', emissiveIntensity: 0.35, roughness: 0.65, metalness: 0.55 })
    );
    anvilBase.position.set(-2.4, 0.36, -1.6);
    const anvilTop = new THREE.Mesh(
      new THREE.BoxGeometry(1.56, 0.3, 0.62),
      new THREE.MeshStandardMaterial({ color: '#9aa2b2', emissive: '#2a160c', emissiveIntensity: 0.35, roughness: 0.32, metalness: 0.8 })
    );
    anvilTop.position.set(-2.4, 0.87, -1.6);
    g.add(anvilBase, anvilTop);

    // Master Blacksmith Borin
    const borin = createBillboardEntity(borinTex, 2.38, 1.0, { sssStrength: 0.55, sssColor: '#ffb04f', shadowRadius: 0.9 });
    borin.group.position.set(1.2, 0, -2.6);
    g.add(borin.group);

    // Warm wall torches & exit portal
    for (const tx of [-5.2, 5.2]) {
      const th = makeTorch(tx, 3.0, -def.d * 0.5 + 0.35, '#ff9d3b');
      g.add(th); anims.torches.push({ grp: th, room: 'forge', phase: tx });
    }
    const exitP = makePortalDisc('#ffbe66', 1.25);
    exitP.position.set(def.exitPos[0], 0.04, def.exitPos[1]);
    g.add(exitP); anims.portals.push({ grp: exitP, room: 'forge' });

    g.visible = false;
    g.userData.billboards = [borin];
    rooms.forge = g;
    root.add(g);
  }

  // --- 2. AUBERGE DU CHÊNE ---
  {
    const def = INTERIOR_DEFS.inn;
    const fMat = new THREE.MeshStandardMaterial({ map: woodCol, normalMap: woodNrm, color: '#b58d60', roughness: 0.78 });
    const wMat = new THREE.MeshStandardMaterial({ map: woodCol, normalMap: woodNrm, color: '#705136', roughness: 0.85 });
    const g = buildBoxRoom(def, fMat, wMat, '#3e2918');

    // Warm tavern rug
    const rug = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 8.2),
      new THREE.MeshStandardMaterial({ color: '#8f2930', roughness: 0.95 })
    );
    rug.rotation.x = -Math.PI * 0.5;
    rug.position.set(0, 0.02, 0.4);
    g.add(rug);

    // Counter & wooden tables
    const barMat = new THREE.MeshStandardMaterial({ color: '#5c3c22', roughness: 0.75 });
    const counter = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.05, 1.1), barMat);
    counter.position.set(0, 0.52, -3.2);
    g.add(counter);

    for (const [tx, tz] of [[-5.2, 0.2], [5.2, 0.2], [-5.2, -3.6], [5.2, -3.6]]) {
      const tbl = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.14, 12), barMat);
      tbl.position.set(tx, 0.82, tz);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 0.82, 8), barMat);
      leg.position.set(tx, 0.41, tz);
      const cdl = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), new THREE.MeshBasicMaterial({ color: '#ffd978' }));
      cdl.position.set(tx, 1.05, tz);
      g.add(tbl, leg, cdl);
    }

    // Bounty Board glowing emerald-gold frame
    const board = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.8, 0.16), new THREE.MeshStandardMaterial({ color: '#4d331d', roughness: 0.8 }));
    board.position.set(-5.8, 2.3, -def.d * 0.5 + 0.2);
    const boardGlow = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.4), new THREE.MeshBasicMaterial({ color: '#f5cb5c', transparent: true, opacity: 0.28 }));
    boardGlow.position.set(-5.8, 2.3, -def.d * 0.5 + 0.3);
    g.add(board, boardGlow);

    const innLight = new THREE.PointLight('#ffd480', 6.2, 20, 1.4);
    innLight.position.set(0, 4.2, -1.0);
    g.add(innLight);
    anims.lights.push({ light: innLight, base: 6.2, phase: 1.2, room: 'inn' });

    const lyra = createBillboardEntity(lyraTex, 2.35, 1.0, { sssStrength: 0.52, sssColor: '#ffe088', shadowRadius: 0.8 });
    lyra.group.position.set(0.4, 0, -4.3);
    g.add(lyra.group);

    for (const tx of [-3.4, 3.4]) {
      const th = makeTorch(tx, 3.1, -def.d * 0.5 + 0.35, '#ffcf66');
      g.add(th); anims.torches.push({ grp: th, room: 'inn', phase: tx + 3 });
    }
    const exitP = makePortalDisc('#ffd86b', 1.25);
    exitP.position.set(def.exitPos[0], 0.04, def.exitPos[1]);
    g.add(exitP); anims.portals.push({ grp: exitP, room: 'inn' });

    g.visible = false;
    g.userData.billboards = [lyra];
    rooms.inn = g;
    root.add(g);
  }

  // --- 3. SANCTUAIRE DES ARCHIVES (World Map & Co-op Crystal) ---
  {
    const def = INTERIOR_DEFS.archives;
    const fMat = new THREE.MeshStandardMaterial({ map: stoneCol, normalMap: stoneNrm, color: '#6ea1ad', roughness: 0.45, metalness: 0.25 });
    const wMat = new THREE.MeshStandardMaterial({ map: stoneCol, normalMap: stoneNrm, color: '#274752', roughness: 0.72 });
    const g = buildBoxRoom(def, fMat, wMat, '#1e3842');

    // Arcane bookshelves flanking north wall (warm textured wood + colorful glowing tome rows)
    const shelfMat = new THREE.MeshStandardMaterial({ map: woodCol, normalMap: woodNrm, color: '#9c734f', roughness: 0.72 });
    const spineCols = ['#f5cb5c', '#5ef5eb', '#ff7b88', '#8ad1ff'];
    for (const sx of [-6.0, -3.5, 3.5, 6.0]) {
      const sh = new THREE.Mesh(new THREE.BoxGeometry(2.0, 4.4, 0.85), shelfMat);
      sh.position.set(sx, 2.2, -def.d * 0.5 + 0.65);
      g.add(sh);
      for (let r = 0; r < 4; r++) {
        const trim = new THREE.Mesh(
          new THREE.BoxGeometry(1.74, 0.42, 0.08),
          new THREE.MeshBasicMaterial({ color: spineCols[(r + (sx > 0 ? 1 : 0)) % spineCols.length], transparent: true, opacity: 0.52 })
        );
        trim.position.set(sx, 1.0 + r * 0.92, -def.d * 0.5 + 1.09);
        g.add(trim);
      }
    }

    // Floating Co-op Resonance Crystal
    const crys = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.82, 0),
      new THREE.MeshBasicMaterial({ color: '#5ef5eb', transparent: true, opacity: 0.88 })
    );
    crys.position.set(-4.2, 2.0, -2.0);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.0, 0.9, 8), new THREE.MeshStandardMaterial({ color: '#2e515c', roughness: 0.5, metalness: 0.4 }));
    ped.position.set(-4.2, 0.45, -2.0);
    const cLight = new THREE.PointLight('#46f5e6', 5.8, 16, 1.4);
    cLight.position.set(-4.2, 2.6, -2.0);
    g.add(crys, ped, cLight);
    anims.crystals.push({ mesh: crys, room: 'archives', baseY: 2.0 });
    anims.lights.push({ light: cLight, base: 5.8, phase: 2.1, room: 'archives' });

    // Chronicler Orin (re-using elder sprite tinted cool scholar lighting)
    const orin = createBillboardEntity(elderTex, 2.28, 1.0, { sssStrength: 0.55, sssColor: '#7af5ff', shadowRadius: 0.8 });
    orin.group.position.set(2.4, 0, -2.8);
    g.add(orin.group);

    for (const tx of [-7.0, 7.0]) {
      const th = makeTorch(tx, 3.2, -2.5, '#58f2e8');
      g.add(th); anims.torches.push({ grp: th, room: 'archives', phase: tx * 0.5 });
    }
    const exitP = makePortalDisc('#5ef5eb', 1.25);
    exitP.position.set(def.exitPos[0], 0.04, def.exitPos[1]);
    g.add(exitP); anims.portals.push({ grp: exitP, room: 'archives' });

    g.visible = false;
    g.userData.billboards = [orin];
    rooms.archives = g;
    root.add(g);
  }

  // --- 4. CATACOMBES ÉTAGE I — SALLE DES SCEAUX ---
  {
    const def = INTERIOR_DEFS.dungeon1;
    const fMat = new THREE.MeshStandardMaterial({
      map: tiledTex(dFloorCol, def.w / 4.2, def.d / 4.2),
      normalMap: tiledTex(dFloorNrm, def.w / 4.2, def.d / 4.2),
      normalScale: new THREE.Vector2(1.2, 1.2),
      color: '#dcd6f0', roughness: 0.56, metalness: 0.16,
    });
    const wMat = new THREE.MeshStandardMaterial({
      map: tiledTex(dWallCol, def.w / 4.2, def.h / 3.4),
      normalMap: tiledTex(dWallNrm, def.w / 4.2, def.h / 3.4),
      normalScale: new THREE.Vector2(1.25, 1.25),
      color: '#d0c6e8', roughness: 0.72, metalness: 0.10,
    });
    const swMat = new THREE.MeshStandardMaterial({
      map: tiledTex(dWallCol, def.d / 4.2, def.h / 3.4),
      normalMap: tiledTex(dWallNrm, def.d / 4.2, def.h / 3.4),
      normalScale: new THREE.Vector2(1.25, 1.25),
      color: '#d0c6e8', roughness: 0.72, metalness: 0.10,
    });
    const g = buildBoxRoom(def, fMat, wMat, '#4a3d66', swMat);

    // 2 Crystal Floor Switches unlocking north portcullis gate
    [[-5.5, 0], [5.5, 0]].forEach(([sx, sz], idx) => {
      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(1.15, 1.32, 0.22, 8),
        new THREE.MeshStandardMaterial({ color: '#6b5c8c', roughness: 0.48, metalness: 0.42 })
      );
      pad.position.set(sx, 0.11, sz);
      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.42, 0),
        new THREE.MeshBasicMaterial({ color: '#b494ff', transparent: true, opacity: 0.92 })
      );
      gem.position.set(sx, 1.1, sz);
      g.add(pad, gem);
      anims.switches.push({ idx, x: sx, z: sz, gem, pad, room: 'dungeon1' });
    });

    // North Barred Portcullis Gate (raises when both switches active)
    const gate = new THREE.Group();
    gate.position.set(0, 2.1, -9.2);
    const barMat = new THREE.MeshStandardMaterial({ color: '#9c86c7', emissive: '#4d288f', emissiveIntensity: 0.7, roughness: 0.35, metalness: 0.75 });
    for (let bi = -3; bi <= 3; bi++) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 4.2, 6), barMat);
      bar.position.set(bi * 0.62, 0, 0);
      gate.add(bar);
    }
    for (const cy of [-1.4, 0, 1.4]) {
      const cross = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.2, 0.22), barMat);
      cross.position.set(0, cy, 0);
      gate.add(cross);
    }
    const runeSeal = new THREE.Mesh(
      new THREE.TorusGeometry(0.75, 0.07, 8, 24),
      new THREE.MeshBasicMaterial({ color: '#c48eff', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    gate.add(runeSeal);
    g.add(gate);
    anims.gateMesh = gate;

    // 2 Timed Spike Trap Grids
    [[-3.0, 4.5], [3.0, -4.5]].forEach(([tx, tz], i) => {
      const base = new THREE.Mesh(
        new THREE.PlaneGeometry(2.8, 2.8),
        new THREE.MeshBasicMaterial({ color: '#ff3b5c', transparent: true, opacity: 0.26, side: THREE.DoubleSide })
      );
      base.rotation.x = -Math.PI * 0.5;
      base.position.set(tx, 0.04, tz);
      g.add(base);
      anims.traps.push({ x: tx, z: tz, r: 1.45, mesh: base, phase: i * 1.9, period: 3.6, active: false, room: 'dungeon1' });
    });

    // Treasure chest (right alcove)
    const ch = createBillboardEntity(chestTex, 1.4, 1.0, { sssStrength: 0.45, sssColor: '#ffe066', shadowRadius: 0.65 });
    ch.group.position.set(6.4, 0, -6.4);
    g.add(ch.group);
    dungeonChests.dungeon1 = ch;

    for (const [tx, tz] of [[-7.6, 6], [7.6, 6], [-7.6, -6], [7.6, -6]]) {
      const th = makeTorch(tx, 3.3, tz, '#c98aff');
      g.add(th); anims.torches.push({ grp: th, room: 'dungeon1', phase: tx + tz });
    }
    const dLight = new THREE.PointLight('#ccb0ff', 22.0, 30, 1.15);
    dLight.position.set(0, 6.2, -1.5);
    const dWarmL = new THREE.PointLight('#ffbb66', 16.0, 22, 1.2);
    dWarmL.position.set(-5.8, 3.8, -5.0);
    const dWarmR = new THREE.PointLight('#ffbb66', 16.0, 22, 1.2);
    dWarmR.position.set(5.8, 3.8, -5.0);
    g.add(dLight, dWarmL, dWarmR);
    anims.lights.push({ light: dLight, base: 22.0, phase: 0.8, room: 'dungeon1' });
    anims.lights.push({ light: dWarmL, base: 16.0, phase: 1.6, room: 'dungeon1' });
    anims.lights.push({ light: dWarmR, base: 16.0, phase: 2.3, room: 'dungeon1' });

    const exitP = makePortalDisc('#8e6bff', 1.25);
    exitP.position.set(def.exitPos[0], 0.04, def.exitPos[1]);
    const nextP = makePortalDisc('#ffcf66', 1.3);
    nextP.position.set(def.nextPos[0], 0.04, def.nextPos[1]);
    g.add(exitP, nextP);
    anims.portals.push({ grp: exitP, room: 'dungeon1' }, { grp: nextP, room: 'dungeon1' });

    g.visible = false;
    g.userData.billboards = [ch];
    rooms.dungeon1 = g;
    root.add(g);
  }

  // --- 5. CATACOMBES ÉTAGE II — CRYPTE DU RISQUE ---
  {
    const def = INTERIOR_DEFS.dungeon2;
    const fMat = new THREE.MeshStandardMaterial({
      map: tiledTex(dFloorCol, def.w / 4.2, def.d / 4.2),
      normalMap: tiledTex(dFloorNrm, def.w / 4.2, def.d / 4.2),
      normalScale: new THREE.Vector2(1.2, 1.2),
      color: '#d6b0be', roughness: 0.56, metalness: 0.18,
    });
    const wMat = new THREE.MeshStandardMaterial({
      map: tiledTex(dWallCol, def.w / 4.2, def.h / 3.4),
      normalMap: tiledTex(dWallNrm, def.w / 4.2, def.h / 3.4),
      normalScale: new THREE.Vector2(1.25, 1.25),
      color: '#c89cad', roughness: 0.72, metalness: 0.12,
    });
    const swMat = new THREE.MeshStandardMaterial({
      map: tiledTex(dWallCol, def.d / 4.2, def.h / 3.4),
      normalMap: tiledTex(dWallNrm, def.d / 4.2, def.h / 3.4),
      normalScale: new THREE.Vector2(1.25, 1.25),
      color: '#c89cad', roughness: 0.72, metalness: 0.12,
    });
    const g = buildBoxRoom(def, fMat, wMat, '#4d2b36', swMat);

    // Autel du Risque (central glowing sanctuary resetting RISK to 0 + full HP)
    const altarBase = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.8, 0.45, 8), new THREE.MeshStandardMaterial({ color: '#5c4654', roughness: 0.52, metalness: 0.3 }));
    altarBase.position.set(0, 0.22, 0.6);
    const altarGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), new THREE.MeshBasicMaterial({ color: '#36e8c8', transparent: true, opacity: 0.9 }));
    altarGem.position.set(0, 1.8, 0.6);
    const aLight = new THREE.PointLight('#5ef5dc', 18.0, 26, 1.2);
    aLight.position.set(0, 4.6, 0.6);
    const d2Warm = new THREE.PointLight('#ff9cb4', 18.0, 26, 1.2);
    d2Warm.position.set(0, 5.2, -7.5);
    g.add(altarBase, altarGem, aLight, d2Warm);
    anims.crystals.push({ mesh: altarGem, room: 'dungeon2', baseY: 1.8 });
    anims.lights.push({ light: aLight, base: 18.0, phase: 0.4, room: 'dungeon2' });
    anims.lights.push({ light: d2Warm, base: 18.0, phase: 1.7, room: 'dungeon2' });

    // Sweeping arcane beam across north corridor
    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(10.0, 0.55, 0.55),
      new THREE.MeshBasicMaterial({ color: '#ff4270', transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    beam.position.set(0, 0.8, -5.0);
    g.add(beam);
    anims.beams.push({ mesh: beam, z: -5.0, room: 'dungeon2' });

    const ch = createBillboardEntity(chestTex, 1.45, 1.0, { sssStrength: 0.5, sssColor: '#ffda66', shadowRadius: 0.68 });
    ch.group.position.set(-7.0, 0, -7.2);
    g.add(ch.group);
    dungeonChests.dungeon2 = ch;

    for (const [tx, tz] of [[-8.6, 6], [8.6, 6], [-8.6, -6], [8.6, -6]]) {
      const th = makeTorch(tx, 3.4, tz, '#ff738b');
      g.add(th); anims.torches.push({ grp: th, room: 'dungeon2', phase: tx * 0.7 + tz });
    }
    const prevP = makePortalDisc('#c47dff', 1.25);
    prevP.position.set(def.prevPos[0], 0.04, def.prevPos[1]);
    const nextP = makePortalDisc('#ff5c8a', 1.35);
    nextP.position.set(def.nextPos[0], 0.04, def.nextPos[1]);
    g.add(prevP, nextP);
    anims.portals.push({ grp: prevP, room: 'dungeon2' }, { grp: nextP, room: 'dungeon2' });

    g.visible = false;
    g.userData.billboards = [ch];
    rooms.dungeon2 = g;
    root.add(g);
  }

  // --- 6. CATACOMBES ÉTAGE III — CHAMBRE DE L'ARCHONTE (BOSS) ---
  {
    const def = INTERIOR_DEFS.dungeon3;
    const fMat = new THREE.MeshStandardMaterial({
      map: tiledTex(dFloorCol, def.w / 4.2, def.d / 4.2),
      normalMap: tiledTex(dFloorNrm, def.w / 4.2, def.d / 4.2),
      normalScale: new THREE.Vector2(1.25, 1.25),
      color: '#b8d4e0', roughness: 0.44, metalness: 0.24,
    });
    const wMat = new THREE.MeshStandardMaterial({
      map: tiledTex(dWallCol, def.w / 4.2, def.h / 3.6),
      normalMap: tiledTex(dWallNrm, def.w / 4.2, def.h / 3.6),
      normalScale: new THREE.Vector2(1.25, 1.25),
      color: '#a6c2d4', roughness: 0.64, metalness: 0.16,
    });
    const swMat = new THREE.MeshStandardMaterial({
      map: tiledTex(dWallCol, def.d / 4.2, def.h / 3.6),
      normalMap: tiledTex(dWallNrm, def.d / 4.2, def.h / 3.6),
      normalScale: new THREE.Vector2(1.25, 1.25),
      color: '#a6c2d4', roughness: 0.64, metalness: 0.16,
    });
    const g = buildBoxRoom(def, fMat, wMat, '#38465e', swMat);

    // Ornate cathedral stained-glass rose window with smooth GLSL radial tracery
    const rose = new THREE.Mesh(
      new THREE.CircleGeometry(3.8, 36),
      new THREE.ShaderMaterial({
        uniforms: { uColA: { value: new THREE.Color('#78ffd6') }, uColB: { value: new THREE.Color('#ffe088') } },
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
        vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColA; uniform vec3 uColB; varying vec2 vUv;
          void main() {
            vec2 p = vUv * 2.0 - 1.0;
            float r = length(p);
            float a = atan(p.y, p.x);
            float spokes = smoothstep(0.65, 0.92, abs(sin(a * 6.0)));
            float ring = smoothstep(0.10, 0.0, abs(r - 0.62)) + smoothstep(0.06, 0.0, abs(r - 0.34));
            float glow = smoothstep(1.0, 0.0, r);
            vec3 col = mix(uColA, uColB, r * 0.65 + ring * 0.35);
            float alpha = (glow * glow * 0.36 + spokes * glow * 0.14 + ring * 0.28) * smoothstep(1.0, 0.72, r);
            gl_FragColor = vec4(col, alpha);
          }
        `,
      })
    );
    rose.position.set(0, 6.2, -def.d * 0.5 + 0.25);
    g.add(rose);

    // Soft additive volumetric cathedral shafts (smooth Fresnel & vertical edge fade)
    for (let i = -1; i <= 1; i++) {
      const shaft = new THREE.Mesh(
        new THREE.PlaneGeometry(4.2, 13.5),
        new THREE.ShaderMaterial({
          uniforms: { uColor: { value: new THREE.Color(i === 0 ? '#8affd4' : '#ff8fb0') } },
          transparent: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
          vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
          fragmentShader: `uniform vec3 uColor; varying vec2 vUv; void main(){ float fx = sin(vUv.x * 3.14159); float fy = smoothstep(0.0, 0.32, vUv.y) * smoothstep(1.0, 0.55, vUv.y); gl_FragColor = vec4(uColor, fx * fx * fy * 0.16); }`,
        })
      );
      shaft.position.set(i * 4.5, 5.4, -6.4);
      shaft.rotation.x = 0.22;
      shaft.rotation.z = i * -0.08;
      g.add(shaft);
    }

    // Refined concentric golden ritual arena rings on floor
    const circle = new THREE.Mesh(
      new THREE.RingGeometry(6.85, 7.08, 64),
      new THREE.MeshBasicMaterial({ color: '#f5cb5c', transparent: true, opacity: 0.48, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    circle.rotation.x = -Math.PI * 0.5;
    circle.position.set(0, 0.03, -2.5);
    const innerCircle = new THREE.Mesh(
      new THREE.RingGeometry(4.2, 4.32, 48),
      new THREE.MeshBasicMaterial({ color: '#64ffd8', transparent: true, opacity: 0.28, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    innerCircle.rotation.x = -Math.PI * 0.5;
    innerCircle.position.set(0, 0.032, -2.5);
    g.add(circle, innerCircle);

    for (const [tx, tz] of [[-9.6, 4], [9.6, 4], [-9.6, -6], [9.6, -6]]) {
      const th = makeTorch(tx, 3.8, tz, '#5dffcc');
      g.add(th); anims.torches.push({ grp: th, room: 'dungeon3', phase: tx });
    }
    const bLight = new THREE.PointLight('#82ffdf', 22.0, 32, 1.15);
    bLight.position.set(0, 6.2, -3.5);
    const bSideL = new THREE.PointLight('#74d8ff', 15.0, 24, 1.2);
    bSideL.position.set(-7.2, 4.2, -1.5);
    const bSideR = new THREE.PointLight('#ffd08a', 15.0, 24, 1.2);
    bSideR.position.set(7.2, 4.2, -1.5);
    g.add(bLight, bSideL, bSideR);
    anims.lights.push({ light: bLight, base: 22.0, phase: 0.0, room: 'dungeon3' });
    anims.lights.push({ light: bSideL, base: 15.0, phase: 1.2, room: 'dungeon3' });
    anims.lights.push({ light: bSideR, base: 15.0, phase: 2.1, room: 'dungeon3' });

    const prevP = makePortalDisc('#5dffcc', 1.3);
    prevP.position.set(def.prevPos[0], 0.04, def.prevPos[1]);
    g.add(prevP);
    anims.portals.push({ grp: prevP, room: 'dungeon3' });

    g.visible = false;
    g.userData.billboards = [];
    rooms.dungeon3 = g;
    root.add(g);
  }

  // --- 7. PROLOGUE LV.50 — CITADELLE CÉLESTE (Open Cosmic Colonnade) ---
  {
    const def = INTERIOR_DEFS.prologue;
    const fMat = new THREE.MeshStandardMaterial({
      map: tiledTex(dFloorCol, def.w / 4.0, def.d / 4.0),
      normalMap: tiledTex(dFloorNrm, def.w / 4.0, def.d / 4.0),
      normalScale: new THREE.Vector2(1.15, 1.15),
      color: '#9ab4e3', roughness: 0.30, metalness: 0.42,
    });
    const g = buildBoxRoom(def, fMat, null, '#4d3b1e', null, true);

    // Glowing cyan-gold circuit border framing the floating sky citadel deck
    const edgeMat = new THREE.MeshBasicMaterial({ color: '#6ef7ff', transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false });
    const goldEdgeMat = new THREE.MeshBasicMaterial({ color: '#ffe478', transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false });
    const bNorth = new THREE.Mesh(new THREE.BoxGeometry(def.w, 0.14, 0.22), edgeMat);
    bNorth.position.set(0, 0.07, -def.d * 0.5 + 0.1);
    const bWest = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, def.d), goldEdgeMat);
    bWest.position.set(-def.w * 0.5 + 0.1, 0.07, 0);
    const bEast = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, def.d), goldEdgeMat);
    bEast.position.set(def.w * 0.5 - 0.1, 0.07, 0);
    g.add(bNorth, bWest, bEast);

    // 6 carved celestial monolith pillars with PBR dungeon stone + stepped golden collars
    const monoMat = new THREE.MeshStandardMaterial({
      map: tiledTex(dWallCol, 0.7, 3.0),
      normalMap: tiledTex(dWallNrm, 0.7, 3.0),
      normalScale: new THREE.Vector2(1.2, 1.2),
      color: '#7a9bd1', emissive: '#183366', emissiveIntensity: 0.35,
      roughness: 0.42, metalness: 0.36,
    });
    const collarMat = new THREE.MeshStandardMaterial({ color: '#f5cb5c', emissive: '#8f6012', emissiveIntensity: 0.45, roughness: 0.25, metalness: 0.85 });
    const capMat = new THREE.MeshBasicMaterial({ color: '#ffe478', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    [[-9.5, 4.0], [9.5, 4.0], [-9.5, -3.5], [9.5, -3.5], [-9.5, -11.0], [9.5, -11.0]].forEach(([px, pz], idx) => {
      const yOff = (idx % 2) * 0.35;
      const pil = new THREE.Mesh(new THREE.BoxGeometry(1.15, 7.6, 1.15), monoMat);
      pil.position.set(px, 3.8 + yOff, pz);
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.46, 1.65), collarMat);
      base.position.set(px, 0.23, pz);
      const midBand = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.22, 1.36), collarMat);
      midBand.position.set(px, 4.2 + yOff, pz);
      const topCap = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.34, 1.62), collarMat);
      topCap.position.set(px, 7.65 + yOff, pz);
      const cap = new THREE.Mesh(new THREE.OctahedronGeometry(0.58, 0), capMat);
      cap.position.set(px, 8.65 + yOff, pz);
      g.add(pil, base, midBand, topCap, cap);
      anims.crystals.push({ mesh: cap, room: 'prologue', baseY: 8.65 + yOff });
    });

    // 2 giant rotating celestial SE(3) astrolabe rings behind Archonte Prime
    const ringOuter = new THREE.Mesh(
      new THREE.TorusGeometry(8.8, 0.14, 10, 72),
      new THREE.MeshBasicMaterial({ color: '#ffe078', transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    ringOuter.position.set(0, 7.4, -14.2);
    const ringInner = new THREE.Mesh(
      new THREE.TorusGeometry(6.1, 0.1, 8, 56),
      new THREE.MeshBasicMaterial({ color: '#6ef7ff', transparent: true, opacity: 0.82, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    ringInner.position.set(0, 7.4, -14.2);
    g.add(ringOuter, ringInner);
    anims.rings.push({ mesh: ringOuter, room: 'prologue', speedZ: 0.24, speedX: 0.08 });
    anims.rings.push({ mesh: ringInner, room: 'prologue', speedZ: -0.42, speedY: 0.18 });

    // Grand cosmic floor sigil under Archonte Prime
    const sigilOuter = new THREE.Mesh(
      new THREE.RingGeometry(7.2, 7.5, 64),
      new THREE.MeshBasicMaterial({ color: '#6ef7ff', transparent: true, opacity: 0.55, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    sigilOuter.rotation.x = -Math.PI * 0.5;
    sigilOuter.position.set(0, 0.03, -5.0);
    const sigilInner = new THREE.Mesh(
      new THREE.RingGeometry(4.1, 4.3, 48),
      new THREE.MeshBasicMaterial({ color: '#ffe478', transparent: true, opacity: 0.62, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    sigilInner.rotation.x = -Math.PI * 0.5;
    sigilInner.position.set(0, 0.034, -5.0);
    g.add(sigilOuter, sigilInner);

    // Soft additive volumetric sky shafts illuminating the confrontation
    for (let i = -2; i <= 2; i++) {
      const sh = new THREE.Mesh(
        new THREE.PlaneGeometry(3.8, 16.0),
        new THREE.ShaderMaterial({
          uniforms: { uColor: { value: new THREE.Color(i === 0 ? '#ffe896' : '#70f2ff') } },
          transparent: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
          vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
          fragmentShader: `uniform vec3 uColor; varying vec2 vUv; void main(){ float fx = sin(vUv.x * 3.14159); float fy = smoothstep(0.0, 0.30, vUv.y) * smoothstep(1.0, 0.55, vUv.y); gl_FragColor = vec4(uColor, fx * fx * fy * 0.14); }`,
        })
      );
      sh.position.set(i * 4.2, 7.2, -7.2 - Math.abs(i) * 1.4);
      sh.rotation.x = 0.16;
      g.add(sh);
    }

    const pLight1 = new THREE.PointLight('#8ef4ff', 22.0, 38, 1.1);
    pLight1.position.set(0, 8.5, -5.5);
    const pLight2 = new THREE.PointLight('#ffe078', 16.0, 30, 1.2);
    pLight2.position.set(0, 4.8, 4.0);
    g.add(pLight1, pLight2);
    anims.lights.push({ light: pLight1, base: 22.0, phase: 0.5, room: 'prologue' });
    anims.lights.push({ light: pLight2, base: 16.0, phase: 1.4, room: 'prologue' });

    g.visible = false;
    g.userData.billboards = [];
    rooms.prologue = g;
    root.add(g);
  }

  return {
    root,
    enter(id) {
      if (!rooms[id]) return null;
      for (const k of Object.keys(rooms)) rooms[k].visible = k === id;
      activeId = id;
      root.visible = true;
      return INTERIOR_DEFS[id];
    },
    exit() {
      const prev = activeId ? INTERIOR_DEFS[activeId] : null;
      activeId = null;
      root.visible = false;
      for (const k of Object.keys(rooms)) rooms[k].visible = false;
      return prev;
    },
    setDungeonChestOpened(roomId, open) {
      const ch = dungeonChests[roomId];
      if (!ch?.mat?.uniforms) return;
      const isOpen = Boolean(open);
      ch.mat.uniforms.uMap.value = isOpen ? chestOpenTex : chestTex;
      ch.mat.uniforms.uOpacity.value = 1.0;
      ch.mat.uniforms.uAuraStrength.value = isOpen ? 0.0 : 0.35;
    },
    getActive() { return activeId ? INTERIOR_DEFS[activeId] : null; },
    getActiveId() { return activeId; },
    isIndoors() { return activeId !== null; },
    isDungeon() { return Boolean(activeId && INTERIOR_DEFS[activeId].isDungeon); },
    clampPos(x, z, r = 0.65, gateOpen = true) {
      const def = activeId ? INTERIOR_DEFS[activeId] : null;
      if (!def) return [x, z];
      const hw = def.w * 0.5 - 0.55 - r;
      const hd = def.d * 0.5 - 0.65 - r;
      let nx = Math.max(-hw, Math.min(hw, x));
      let nz = Math.max(-hd, Math.min(hd, z));
      if (activeId === 'dungeon1' && !gateOpen && nz < -8.6 + r) {
        nz = -8.6 + r;
      }
      return [nx, nz];
    },
    getWalkHeight() { return 0; },
    getActiveTraps() {
      if (!activeId) return [];
      return anims.traps.filter((tr) => tr.room === activeId && tr.active);
    },
    getSweepingBeam() {
      if (activeId !== 'dungeon2') return null;
      const b = anims.beams[0];
      return b ? { x: b.mesh.position.x, z: b.z, halfW: 4.8 } : null;
    },
    update(t, dt, camPos, switches = [false, false], gateOpen = false) {
      if (!activeId) return;
      const rGroup = rooms[activeId];
      if (rGroup?.userData.billboards && camPos) {
        for (const bb of rGroup.userData.billboards) {
          bb.mesh.rotation.y = Math.atan2(camPos.x - bb.group.position.x, camPos.z - bb.group.position.z) * 0.3;
          if (bb.mat?.uniforms?.uTime) bb.mat.uniforms.uTime.value = t;
        }
      }
      for (const th of anims.torches) {
        if (th.room !== activeId) continue;
        const fl = 0.85 + Math.sin(t * 9.5 + th.phase) * 0.2;
        th.grp.userData.flame.scale.setScalar(fl);
        const hBase = th.grp.userData.halo.isSprite ? 1.95 : 0.9;
        th.grp.userData.halo.scale.setScalar(hBase + Math.sin(t * 6.0 + th.phase) * (hBase * 0.14));
      }
      for (const lt of anims.lights) {
        if (lt.room !== activeId) continue;
        lt.light.intensity = lt.base + Math.sin(t * 5.2 + lt.phase) * (lt.base * 0.12);
      }
      for (const p of anims.portals) {
        if (p.room !== activeId) continue;
        p.grp.userData.ring.rotation.z = t * 1.4;
        p.grp.userData.arch.rotation.y = Math.sin(t * 1.1) * 0.12;
      }
      for (const c of anims.crystals) {
        if (c.room !== activeId) continue;
        c.mesh.rotation.y = t * 1.8;
        c.mesh.position.y = c.baseY + Math.sin(t * 2.6) * 0.2;
      }
      for (const rg of anims.rings) {
        if (rg.room !== activeId) continue;
        if (rg.speedZ) rg.mesh.rotation.z = t * rg.speedZ;
        if (rg.speedX) rg.mesh.rotation.x = Math.sin(t * rg.speedX) * 0.24;
        if (rg.speedY) rg.mesh.rotation.y = t * rg.speedY;
      }
      if (activeId === 'dungeon1') {
        for (const sw of anims.switches) {
          const on = Boolean(switches[sw.idx]);
          sw.gem.material.color.set(on ? '#46f5c8' : '#8e6bff');
          sw.gem.rotation.y = t * (on ? 4.2 : 1.5);
          sw.gem.position.y = (on ? 1.45 : 1.05) + Math.sin(t * 3.0 + sw.idx) * 0.1;
        }
        if (anims.gateMesh) {
          const targetY = gateOpen ? 6.2 : 2.1;
          anims.gateMesh.position.y += (targetY - anims.gateMesh.position.y) * Math.min(1, dt * 4.5);
          anims.gateMesh.visible = anims.gateMesh.position.y < 5.9;
        }
        for (const tr of anims.traps) {
          const cyc = (t + tr.phase) % tr.period;
          tr.active = cyc > tr.period * 0.62;
          const warn = cyc > tr.period * 0.4 && !tr.active;
          tr.mesh.material.color.set(tr.active ? '#ff294e' : warn ? '#ffaa33' : '#52315e');
          tr.mesh.material.opacity = tr.active ? 0.72 : warn ? 0.42 : 0.18;
        }
      }
      if (activeId === 'dungeon2') {
        const b = anims.beams[0];
        if (b) {
          b.mesh.position.x = Math.sin(t * 1.35) * 4.8;
          b.mesh.material.opacity = 0.72 + Math.sin(t * 12) * 0.16;
        }
      }
    },
  };
}
