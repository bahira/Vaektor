// Enterable 3D building interiors (Forge d'Éther, Auberge du Chêne, Sanctuaire des Archives)
// & 3-floor gothic dungeon (Catacombes du Noyau I, II, III) rendered inside a dedicated interiorGroup.
import * as THREE from '../vendor/three.module.js';
import { createBillboardEntity, loadSpriteTex } from './sprites.mjs';

export const OVERWORLD_PORTALS = [
  { id: 'forge',    x: -8.2,  z: 25.4, radius: 2.35, label: "Forge d'Éther", shortTag: 'FORGE', color: '#ff9238' },
  { id: 'inn',      x:  8.2,  z: 25.4, radius: 2.35, label: 'Auberge du Chêne', shortTag: 'AUBERGE', color: '#ffd86b' },
  { id: 'archives', x: 13.8,  z: 27.6, radius: 2.35, label: 'Sanctuaire des Archives', shortTag: 'ARCHIV', color: '#5ef5eb' },
  { id: 'dungeon1', x: -15.5, z: -1.5, radius: 2.75, label: 'Catacombes du Noyau', shortTag: 'DONJON', color: '#c47dff' },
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
    returnPortal: { id: 'overworld', x: -15.5, z: 1.6 },
    exitPos: [0, 10.8], nextPos: [0, -10.8], nextId: 'dungeon2',
    fog: '#1a1529', bg: '#110e1c', sunCol: '#d2adff', sunInt: 1.2, hemiSky: '#9a84c7', hemiGnd: '#2f2440',
    tint: '#2e164d', tintMix: 0.18, bloom: 0.4,
  },
  dungeon2: {
    id: 'dungeon2', name: 'Catacombes · II : Crypte du Risque', env: 'dungeon', isDungeon: true, floor: 2,
    w: 20, d: 26, h: 8.4, spawn: [0, 7.6],
    prevPos: [0, 11.8], prevId: 'dungeon1', nextPos: [0, -11.8], nextId: 'dungeon3',
    fog: '#211524', bg: '#140c17', sunCol: '#ff9fb3', sunInt: 1.22, hemiSky: '#ba7e98', hemiGnd: '#38202b',
    tint: '#4f142c', tintMix: 0.18, bloom: 0.42,
  },
  dungeon3: {
    id: 'dungeon3', name: "Catacombes · III : Chambre de l'Archonte", env: 'boss', isDungeon: true, floor: 3,
    w: 22, d: 26, h: 10.5, spawn: [0, 5.6],
    prevPos: [0, 11.8], prevId: 'dungeon2',
    fog: '#192230', bg: '#101621', sunCol: '#a6ffdb', sunInt: 1.35, hemiSky: '#98c7c2', hemiGnd: '#363b4d',
    tint: '#1c2b3a', tintMix: 0.2, bloom: 0.42,
  },
};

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
    new THREE.OctahedronGeometry(0.18, 0),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  flame.position.y = 0.36;
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(0.45, 8, 6),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  halo.position.y = 0.36;
  g.add(sconce, flame, halo);
  g.userData.flame = flame;
  g.userData.halo = halo;
  return g;
}

function buildBoxRoom(def, floorMat, wallMat, trimColor = '#3a2b20') {
  const grp = new THREE.Group();
  const { w, d, h } = def;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), floorMat);
  floor.rotation.x = -Math.PI * 0.5;
  grp.add(floor);

  // Back wall (North), Left (West), Right (East) — South open for HD-2D camera sightline!
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, h, 0.5), wallMat);
  backWall.position.set(0, h * 0.5, -d * 0.5 - 0.25);
  const westWall = new THREE.Mesh(new THREE.BoxGeometry(0.5, h, d), wallMat);
  westWall.position.set(-w * 0.5 - 0.25, h * 0.5, 0);
  const eastWall = new THREE.Mesh(new THREE.BoxGeometry(0.5, h, d), wallMat);
  eastWall.position.set(w * 0.5 + 0.25, h * 0.5, 0);
  grp.add(backWall, westWall, eastWall);

  // Architectural trim beams & pillars for crisp HD-2D silhouettes
  const trimMat = new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.65, metalness: 0.25 });
  const backBeam = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.35, 0.68), trimMat);
  backBeam.position.set(0, h - 0.2, -d * 0.5 - 0.2);
  const baseboard = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.36, 0.62), trimMat);
  baseboard.position.set(0, 0.18, -d * 0.5 - 0.18);
  grp.add(backBeam, baseboard);

  const pxOff = w * 0.5 - 0.3;
  const pCount = Math.max(2, Math.floor(d / 6));
  for (let i = 0; i <= pCount; i++) {
    const pz = -d * 0.5 + (d * i) / pCount;
    for (const sx of [-pxOff, pxOff]) {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.55, h, 0.55), trimMat);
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
  const borinTex = loadSpriteTex(assetsDir + 'blacksmith.webp');
  const lyraTex = loadSpriteTex(assetsDir + 'innkeeper.webp');
  const elderTex = loadSpriteTex(assetsDir + 'elder.webp');
  const chestTex = loadSpriteTex(assetsDir + 'chest.webp');

  const rooms = {};
  const anims = {
    torches: [],
    portals: [],
    switches: [],
    traps: [],
    beams: [],
    lights: [],
    crystals: [],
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
    const fMat = new THREE.MeshStandardMaterial({ map: stoneCol, normalMap: stoneNrm, color: '#61597a', roughness: 0.78, metalness: 0.16 });
    const wMat = new THREE.MeshStandardMaterial({ map: stoneCol, normalMap: stoneNrm, color: '#53486e', roughness: 0.82 });
    const g = buildBoxRoom(def, fMat, wMat, '#332945');

    // 2 Crystal Floor Switches unlocking north portcullis gate
    [[-5.5, 0], [5.5, 0]].forEach(([sx, sz], idx) => {
      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(1.15, 1.32, 0.22, 8),
        new THREE.MeshStandardMaterial({ color: '#554773', roughness: 0.5, metalness: 0.45 })
      );
      pad.position.set(sx, 0.11, sz);
      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.42, 0),
        new THREE.MeshBasicMaterial({ color: '#a585ff', transparent: true, opacity: 0.9 })
      );
      gem.position.set(sx, 1.1, sz);
      g.add(pad, gem);
      anims.switches.push({ idx, x: sx, z: sz, gem, pad, room: 'dungeon1' });
    });

    // North Barred Portcullis Gate (raises when both switches active)
    const gate = new THREE.Group();
    gate.position.set(0, 2.1, -9.2);
    const barMat = new THREE.MeshStandardMaterial({ color: '#7d69a3', emissive: '#3e2073', emissiveIntensity: 0.65, roughness: 0.35, metalness: 0.75 });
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

    for (const [tx, tz] of [[-7.6, 6], [7.6, 6], [-7.6, -6], [7.6, -6]]) {
      const th = makeTorch(tx, 3.3, tz, '#c47dff');
      g.add(th); anims.torches.push({ grp: th, room: 'dungeon1', phase: tx + tz });
    }
    const dLight = new THREE.PointLight('#b07eff', 5.5, 28, 1.3);
    dLight.position.set(0, 5.5, -2.0);
    g.add(dLight);
    anims.lights.push({ light: dLight, base: 5.5, phase: 0.8, room: 'dungeon1' });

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
    const fMat = new THREE.MeshStandardMaterial({ map: stoneCol, normalMap: stoneNrm, color: '#543c44', roughness: 0.8, metalness: 0.2 });
    const wMat = new THREE.MeshStandardMaterial({ map: stoneCol, normalMap: stoneNrm, color: '#38222a', roughness: 0.86 });
    const g = buildBoxRoom(def, fMat, wMat, '#2b161d');

    // Autel du Risque (central glowing sanctuary resetting RISK to 0 + full HP)
    const altarBase = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.8, 0.45, 8), new THREE.MeshStandardMaterial({ color: '#453540', roughness: 0.55, metalness: 0.3 }));
    altarBase.position.set(0, 0.22, 0.6);
    const altarGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), new THREE.MeshBasicMaterial({ color: '#36e8c8', transparent: true, opacity: 0.9 }));
    altarGem.position.set(0, 1.8, 0.6);
    const aLight = new THREE.PointLight('#36e8c8', 4.8, 12, 1.5);
    aLight.position.set(0, 2.2, 0.6);
    g.add(altarBase, altarGem, aLight);
    anims.crystals.push({ mesh: altarGem, room: 'dungeon2', baseY: 1.8 });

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

    for (const [tx, tz] of [[-8.6, 6], [8.6, 6], [-8.6, -6], [8.6, -6]]) {
      const th = makeTorch(tx, 3.4, tz, '#ff647d');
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
    const fMat = new THREE.MeshStandardMaterial({ map: stoneCol, normalMap: stoneNrm, color: '#4c5a69', roughness: 0.48, metalness: 0.28 });
    const wMat = new THREE.MeshStandardMaterial({ map: stoneCol, normalMap: stoneNrm, color: '#394658', roughness: 0.72 });
    const g = buildBoxRoom(def, fMat, wMat, '#283242');

    // Ornate cathedral stained-glass rose window + soft volumetric shafts
    const rose = new THREE.Mesh(
      new THREE.CircleGeometry(3.2, 28),
      new THREE.MeshBasicMaterial({ color: '#78ffd6', transparent: true, opacity: 0.36, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    rose.position.set(0, 6.2, -def.d * 0.5 + 0.25);
    g.add(rose);

    for (let i = -1; i <= 1; i++) {
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.9, 2.4, 13.0, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: i === 0 ? '#8affd4' : '#ff7aa0', transparent: true, opacity: 0.055,
          side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
        })
      );
      shaft.position.set(i * 4.5, 5.2, -6.2);
      shaft.rotation.x = 0.28;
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
    const bLight = new THREE.PointLight('#64ffd8', 7.0, 32, 1.2);
    bLight.position.set(0, 6.2, -4.0);
    g.add(bLight);
    anims.lights.push({ light: bLight, base: 7.0, phase: 0.0, room: 'dungeon3' });

    const prevP = makePortalDisc('#5dffcc', 1.3);
    prevP.position.set(def.prevPos[0], 0.04, def.prevPos[1]);
    g.add(prevP);
    anims.portals.push({ grp: prevP, room: 'dungeon3' });

    g.visible = false;
    g.userData.billboards = [];
    rooms.dungeon3 = g;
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
        th.grp.userData.halo.scale.setScalar(0.9 + Math.sin(t * 6.0 + th.phase) * 0.14);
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
