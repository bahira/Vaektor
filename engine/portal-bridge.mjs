// Zero-dependency browser-and-Node-safe Gold Saucer Arcade Portal Bridge.
// Shared catalog, cross-game GP / D->SSS style rank / quest progression,
// canonical FIPS 180-4 SHA-256 receipts, URL sanitization, postMessage bridge,
// and safe-area-aware return pill UI.

import { createComputeReceipt } from './exact-numerics.mjs';
import {
  STYLE_RANKS,
  createQuestState,
  applyQuestEvent,
  claimQuestReward,
  evalStyleRank,
} from './rpg-systems.mjs';

export const PORTAL_STORAGE_KEY = 'vaektor_arcade_save';
export const PORTAL_MESSAGE_SOURCE = 'vaektor-portal';
export const ARCADE_SAVE_VERSION = 1;

const RECEIPT_KIND = 'vaektor-arcade-save';
const MAX_HISTORY_ENTRIES = 25;
const ALLOWED_WINGS = Object.freeze(['arena', 'tavern', 'lab']);

function deepFreeze(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  Object.freeze(obj);
  for (const key of Object.keys(obj)) {
    deepFreeze(obj[key]);
  }
  return obj;
}

export const ARCADE_CATALOG = deepFreeze([
  {
    id: 'ashen-veil',
    title: 'Ashen Veil — Arène 4v4',
    subtitle: 'Tactical 4v4 Coliseum · Team Brawler',
    wing: 'arena',
    href: 'games/ashen-veil/Ashen_Veil_Arene_4v4.html',
    badge: '4v4 Coliseum',
    description: 'Command a four-fighter squad in the Ashen Veil arena featuring input buffering, role synergies, and Lite/V18 companion builds.',
    rewardGp: 100,
    tags: ['4v4', 'arena', 'tactics', 'coliseum'],
    featured: true,
  },
  {
    id: 'aether-drift',
    title: 'AETHER DRIFT',
    subtitle: '3D Zero-Three.js SE(3) Orbital Interceptor',
    wing: 'arena',
    href: 'aether-drift.html',
    badge: '3D SE(3) Action',
    description: 'Pilot a 6-DOF interceptor through an orbital trench powered by raw WebGL2 HDR, 2,048 zero-copy XL SIMD128 shards, destructible AEGIS-ZERO pylons, VKP1 instant replay, and SHA-256 receipts.',
    rewardGp: 100,
    tags: ['3d', 'arcade', 'webgl2', 'xl-simd128', 'vkp1', 'arena'],
    featured: true,
  },
  {
    id: 'neon-coven',
    title: 'Neon Coven',
    subtitle: 'Occult Deckbuilder · Hand Management & Synergies',
    wing: 'tavern',
    href: 'games/neon-coven/index.html',
    badge: 'Card Battler',
    description: 'Build arcane combos across dark rituals, coven gifts, and procedural tavern soundscapes in a streamlined WebP asset build.',
    rewardGp: 100,
    tags: ['cards', 'deckbuilder', 'roguelike', 'tavern'],
    featured: true,
  },
  {
    id: 'amber-vigil',
    title: 'Amber Vigil',
    subtitle: 'Narrative Oracle & Tactical Tavern Encounters',
    wing: 'tavern',
    href: 'games/amber-vigil/Amber-Vigil.html',
    badge: 'Tavern RPG',
    description: 'Lead a vigil through atmospheric encounters with multilingual voice cues, dynamic music ducking, and oracle-driven choices.',
    rewardGp: 100,
    tags: ['narrative', 'tactics', 'multilingual', 'tavern'],
    featured: true,
  },
  {
    id: 'helios-showcase',
    title: 'HELIOS-IX · Orbital Foundry',
    subtitle: 'Photoreal Raw WebGL2 · 8,192 XL SIMD128 Swarm',
    wing: 'lab',
    href: 'helios-showcase.html',
    badge: 'Photoreal XL',
    description: 'Cathedral fusion foundry over orbital Earth featuring 2048px PCF shadows, planar wet-floor reflections, blackbody core, volumetric god-rays, and 8,192 zero-copy XL SIMD128 drones.',
    rewardGp: 80,
    tags: ['webgl2', 'photoreal', 'xl-simd128', 'lab'],
    featured: true,
  },
  {
    id: 'vaektor-engine-lab',
    title: 'VÆKTOR Engine Lab',
    subtitle: 'Native 10-Subsystem · 0-Three.js WebGL2',
    wing: 'lab',
    href: 'vaektor-engine-lab.html',
    badge: 'WebGL2 Lab',
    description: 'Inspect procedural PBR meshes, cloth simulation, DQS skeletal skinning, hitboxes, and particle bursts powered purely by raw WebGL2.',
    rewardGp: 60,
    tags: ['webgl2', 'pbr', 'cloth', 'lab'],
    featured: false,
  },
  {
    id: 'raw-webgl2-arena',
    title: '16K Hyper-Swarm Arena',
    subtitle: 'Raw WebGL2 vs Three.js Benchmark',
    wing: 'lab',
    href: 'raw-webgl2-arena.html',
    badge: '16K Swarm',
    description: 'Compare freestanding SE(3) WASM batch transforms driving 16,384 instanced bodies across raw WebGL2 and Three.js render paths.',
    rewardGp: 60,
    tags: ['benchmark', 'wasm', 'instancing', 'lab'],
    featured: false,
  },
  {
    id: 'orbital-docking',
    title: 'Orbital Docking',
    subtitle: '6×6 J⁻¹ Control + S³ Healer + VKP1',
    wing: 'lab',
    href: 'orbital-docking.html',
    badge: 'SE(3) Flight',
    description: 'Dock along Lie-group geodesics using the inverse left Jacobian, outlier-rejecting S³ filtering, and seekable VKP1 trajectory logs.',
    rewardGp: 60,
    tags: ['control', 'jacobian', 'vkp1', 'lab'],
    featured: false,
  },
  {
    id: 'biomech-ik-s2',
    title: 'Bio-Mech 96-Joint IK + S² Memory',
    subtitle: 'Certified Pose Search & Articulated Chain',
    wing: 'lab',
    href: 'biomech-ik-s2.html',
    badge: 'IK + S²',
    description: 'Drive a 96-joint articulated rig with damped least-squares IK and exact S² branch-and-bound nearest-pose memory retrieval.',
    rewardGp: 60,
    tags: ['ik', 's2-search', 'kinematics', 'lab'],
    featured: false,
  },
  {
    id: 'se3-mitm-demo',
    title: 'SE(3) MITM & Algebraic Jewels Lab',
    subtitle: 'Z₂ MITM · Kulisch · Freivalds · Mahler · 0-Mul RBF',
    wing: 'lab',
    href: 'se3-mitm-demo.html',
    badge: 'Exact Lab',
    description: 'Experiment live with greedy SE(3) Meet-in-the-Middle search, Kulisch exact sums, Freivalds F_{2^61-1} checks, and valuation RBF filtering.',
    rewardGp: 60,
    tags: ['mitm', 'exact-numerics', 'freivalds', 'lab'],
    featured: false,
  },
]);

export const SHOWCASE_DIRECTORY = deepFreeze([
  {
    id: 'atelier-craft',
    title: 'Atelier Craft',
    href: 'atelier-craft.html',
    category: 'craft',
    description: 'Interactive craft-system studio showcasing procedural textures, tokens, and editorial layouts.',
    tags: ['craft', 'textures', 'webgl2', 'studio'],
  },
  {
    id: 'megascans-vault',
    title: 'Megascans Vault',
    href: 'megascans-vault.html',
    category: 'materials',
    description: 'Local client-side Fab/Megascans PBR map packer, GLB inspector, and material swatch viewer.',
    tags: ['megascans', 'pbr', 'glb', 'materials'],
  },
  {
    id: 'chrono-aether',
    title: 'Chrono Aether',
    href: 'chrono-aether.html',
    category: 'demo',
    description: 'Temporal SE(3) lighting, atmospheric post-FX, and cinematic motion showcase.',
    tags: ['chrono', 'webgl2', 'se3', 'cinema'],
  },
  {
    id: 'house-always-wins',
    title: 'House Always Wins',
    href: 'house-always-wins.html',
    category: 'game',
    description: 'Atmospheric noir table showcase powered by procedural PBR shaders and WebAudio foley.',
    tags: ['game', 'noir', 'pbr', 'audio'],
  },
  {
    id: 'obsidian-caldera',
    title: 'Obsidian Caldera',
    href: 'obsidian-caldera.html',
    category: 'environment',
    description: 'Volcanic terrain environment featuring molten shaders, ash particles, and HDR tonemapping.',
    tags: ['environment', 'terrain', 'particles', 'hdr'],
  },
  {
    id: 'img-to-vaektor',
    title: 'ImgToVÆKTOR Studio',
    href: 'img-to-vaektor.html',
    category: 'tool',
    description: 'Single-image to 3D PBR mesh, relief, voxel, and multi-engine exporter workbench.',
    tags: ['image-to-3d', 'exporter', 'glb', 'usd'],
  },
  {
    id: 'rigmesh-arena',
    title: 'RigMesh-3D Arena',
    href: 'rigmesh-arena.html',
    category: 'rigging',
    description: 'Dual-view turnaround character rigging and GPU Dual Quaternion Skinning arena.',
    tags: ['rigmesh', 'dqs', 'skeleton', 'arena'],
  },
  {
    id: 'aether-drift',
    title: 'AETHER DRIFT',
    href: 'aether-drift.html',
    category: 'game',
    description: '3D zero-Three.js SE(3) orbital interceptor with XL SIMD128 shards and VKP1 instant replay.',
    tags: ['3d', 'arcade', 'xl-simd128', 'vkp1'],
  },
  {
    id: 'helios-showcase',
    title: 'HELIOS-IX · Orbital Foundry',
    href: 'helios-showcase.html',
    category: 'showcase',
    description: 'Photoreal raw WebGL2 fusion foundry with 2048px PCF shadows and 8,192 SIMD128 drones.',
    tags: ['photoreal', 'webgl2', 'xl-simd128', 'shadows'],
  },
  {
    id: 'raw-webgl2-arena',
    title: '16K Hyper-Swarm Arena',
    href: 'raw-webgl2-arena.html',
    category: 'benchmark',
    description: 'Raw WebGL2 vs Three.js benchmark driving 16,384 instanced SE(3) WASM bodies.',
    tags: ['benchmark', 'wasm', 'instancing', 'swarm'],
  },
  {
    id: 'orbital-docking',
    title: 'Orbital Docking',
    href: 'orbital-docking.html',
    category: 'simulation',
    description: '6×6 J⁻¹ Lie-group geodesic docking with S³ outlier filtering and VKP1 trajectory logs.',
    tags: ['control', 'jacobian', 'vkp1', 'se3'],
  },
  {
    id: 'biomech-ik-s2',
    title: 'Bio-Mech 96-Joint IK + S² Memory',
    href: 'biomech-ik-s2.html',
    category: 'simulation',
    description: '96-joint articulated rig with damped least-squares IK and exact S² pose search.',
    tags: ['ik', 's2-search', 'kinematics', 'rig'],
  },
  {
    id: 'vaektor-engine-lab',
    title: 'VÆKTOR Engine Lab',
    href: 'vaektor-engine-lab.html',
    category: 'lab',
    description: '10-subsystem raw WebGL2 laboratory covering PBR meshes, cloth, DQS, hitboxes, and particles.',
    tags: ['webgl2', 'pbr', 'cloth', 'lab'],
  },
  {
    id: 'se3-mitm-demo',
    title: 'SE(3) MITM & Algebraic Jewels Lab',
    href: 'se3-mitm-demo.html',
    category: 'lab',
    description: 'Interactive Z₂ SE(3) Meet-in-the-Middle search, Kulisch sums, and Freivalds checks.',
    tags: ['mitm', 'exact-numerics', 'freivalds', 'lab'],
  },
  {
    id: 'motion-lab',
    title: 'Human Motion & Biomech Lab',
    href: 'motion-lab.html',
    category: 'physics',
    description: 'Zero-dep 51-joint choreographer, curved locomotion, 8-metric biomechanical physics oracle, BVH/Ajian JSON I/O & RigMesh-3D retargeting.',
    tags: ['webgl2', 'physics', 'biomechanics', 'bvh'],
  },
]);

export const ARCADE_MAIN_STAGES = deepFreeze([
  { id: 'arrival', title: 'Step Through the Arcade Gate', goal: 'Launch any attraction from the Gold Saucer catalog.' },
  { id: 'explorer', title: 'Tour the Three Wings', goal: 'Discover attractions in all 3 Arcade wings.' },
  { id: 'contender', title: 'Earn Style Rank A', goal: 'Push your global D→SSS Style score to 72+.' },
  { id: 'sovereign', title: 'Gold Saucer Sovereign', goal: 'Reach Style Rank S and claim cross-game bounties.' },
]);

export const ARCADE_QUESTS = deepFreeze([
  {
    id: 'first_token',
    title: 'First Token',
    description: 'Play any attraction in the VÆKTOR Arcade.',
    eventType: 'play',
    need: 1,
    rewardGp: 25,
    rewardGold: 25,
    badge: 'Starter',
  },
  {
    id: 'wing_explorer',
    title: 'Grand Tour',
    description: 'Visit attractions across all 3 Arcade wings (Arena, Tavern, Lab).',
    eventType: 'wing_discovered',
    need: 3,
    rewardGp: 120,
    rewardGold: 120,
    badge: 'Explorer',
  },
  {
    id: 'catalog_tourist',
    title: 'Arcade Regular',
    description: 'Launch 5 distinct attractions from the 8-title catalog.',
    eventType: 'game_discovered',
    need: 5,
    rewardGp: 150,
    rewardGold: 150,
    badge: 'Collector',
  },
  {
    id: 'arena_champion',
    title: 'Coliseum Contender',
    description: 'Win 3 matches across the Arena wing.',
    eventType: 'arena_win',
    need: 3,
    rewardGp: 140,
    rewardGold: 140,
    badge: 'Arena',
  },
  {
    id: 'tavern_tactician',
    title: 'Tavern Tactician',
    description: 'Clear a round or encounter in Neon Coven or Amber Vigil.',
    eventType: 'tavern_clear',
    need: 1,
    rewardGp: 100,
    rewardGold: 100,
    badge: 'Tavern',
  },
  {
    id: 'lab_scientist',
    title: 'Lie Group Fellow',
    description: 'Run 2 sessions in the SE(3) Simulations & Lab wing.',
    eventType: 'lab_play',
    need: 2,
    rewardGp: 90,
    rewardGold: 90,
    badge: 'Lab',
  },
  {
    id: 'boss_slayer',
    title: 'Sovereign Breaker',
    description: 'Defeat any boss across the Arcade.',
    eventType: 'boss_defeated',
    need: 1,
    rewardGp: 180,
    rewardGold: 180,
    badge: 'Boss',
  },
  {
    id: 'style_ascendant',
    title: 'Style Ascendant',
    description: 'Reach global Style Rank S (score 110+).',
    eventType: 'rank_s',
    need: 1,
    rewardGp: 200,
    rewardGold: 200,
    badge: 'Rank S',
  },
]);

const CATALOG_BY_ID = new Map(ARCADE_CATALOG.map((entry) => [entry.id, entry]));

export function getCatalogEntry(gameId) {
  return CATALOG_BY_ID.get(String(gameId || '')) || null;
}

function getDefaultStorage() {
  try {
    return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null;
  } catch {
    return null;
  }
}

function getBrowserOrigin(explicitOrigin) {
  if (typeof explicitOrigin === 'string' && explicitOrigin && explicitOrigin !== 'null') {
    return explicitOrigin;
  }
  try {
    if (typeof window !== 'undefined' && window.location && window.location.origin && window.location.origin !== 'null') {
      return window.location.origin;
    }
  } catch {
    // Ignore inaccessible location
  }
  return null;
}

function toNonNegInt(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback;
}

function toNonNegNum(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function normalizeGameStats(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    plays: toNonNegInt(src.plays),
    wins: toNonNegInt(src.wins),
    bestScore: toNonNegNum(src.bestScore),
    lastScore: toNonNegNum(src.lastScore),
    bossesDefeated: toNonNegInt(src.bossesDefeated),
    totalGp: toNonNegInt(src.totalGp),
    lastPlayedAt: typeof src.lastPlayedAt === 'string' ? src.lastPlayedAt : null,
    lastLabel: typeof src.lastLabel === 'string' ? src.lastLabel : '',
  };
}

function uniqueStringList(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (typeof item === 'string' && item && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

function buildQuestBase() {
  return createQuestState({
    mainStages: ARCADE_MAIN_STAGES,
    sideQuests: ARCADE_QUESTS,
    initialSummons: [],
  });
}

function normalizeQuestState(raw) {
  const base = buildQuestBase();
  if (!raw || typeof raw !== 'object') return base;
  if (typeof raw.mainStageIdx === 'number' && Number.isFinite(raw.mainStageIdx)) {
    base.mainStageIdx = Math.max(0, Math.min(Math.max(0, ARCADE_MAIN_STAGES.length - 1), Math.floor(raw.mainStageIdx)));
  }
  if (raw.sideProgress && typeof raw.sideProgress === 'object') {
    for (const q of ARCADE_QUESTS) {
      base.sideProgress[q.id] = Math.min(q.need, toNonNegInt(raw.sideProgress[q.id]));
    }
  }
  if (Array.isArray(raw.claimed)) {
    const validIds = new Set(ARCADE_QUESTS.map((q) => q.id));
    base.claimed = uniqueStringList(raw.claimed.filter((id) => validIds.has(id)));
  }
  if (typeof raw.trackedId === 'string') base.trackedId = raw.trackedId;
  base.openedChests = uniqueStringList(raw.openedChests);
  base.discoveredZones = uniqueStringList(raw.discoveredZones);
  base.unlockedSummons = uniqueStringList(raw.unlockedSummons);
  base.flags = raw.flags && typeof raw.flags === 'object' ? { ...raw.flags } : {};
  return base;
}

function normalizeArcadeSave(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const styleScore = toNonNegInt(src.styleScore);
  const games = {};
  if (src.games && typeof src.games === 'object') {
    for (const key of Object.keys(src.games)) {
      if (key && key !== '__proto__' && key !== 'constructor' && key !== 'prototype') {
        games[key] = normalizeGameStats(src.games[key]);
      }
    }
  }
  const history = Array.isArray(src.history)
    ? src.history
        .filter((h) => h && typeof h === 'object' && typeof h.gameId === 'string')
        .slice(-MAX_HISTORY_ENTRIES)
        .map((h) => ({
          at: typeof h.at === 'string' ? h.at : null,
          gameId: h.gameId,
          type: typeof h.type === 'string' ? h.type : 'event',
          label: typeof h.label === 'string' ? h.label : '',
          gpDelta: toNonNegInt(h.gpDelta),
          score: h.score !== undefined && Number.isFinite(Number(h.score)) ? Math.max(0, Number(h.score)) : null,
        }))
    : [];

  return {
    version: ARCADE_SAVE_VERSION,
    gp: toNonNegInt(src.gp),
    totalPlays: toNonNegInt(src.totalPlays),
    totalWins: toNonNegInt(src.totalWins),
    bossesDefeated: toNonNegInt(src.bossesDefeated),
    styleScore,
    styleRank: src.styleRank && typeof src.styleRank === 'object' && typeof src.styleRank.rank === 'string'
      ? { ...evalStyleRank(styleScore), rank: src.styleRank.rank }
      : evalStyleRank(styleScore),
    games,
    visitedGames: uniqueStringList(src.visitedGames),
    visitedWings: uniqueStringList(src.visitedWings),
    quests: normalizeQuestState(src.quests),
    history,
    updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt : null,
    receipt: src.receipt && typeof src.receipt === 'object' ? src.receipt : null,
  };
}

function buildReceiptSummary(save) {
  const sortedGames = {};
  const gameKeys = Object.keys(save.games || {}).sort();
  for (const key of gameKeys) {
    const g = normalizeGameStats(save.games[key]);
    sortedGames[key] = {
      plays: g.plays,
      wins: g.wins,
      bestScore: g.bestScore,
      lastScore: g.lastScore,
      bossesDefeated: g.bossesDefeated,
      totalGp: g.totalGp,
    };
  }
  const q = save.quests || {};
  const sortedProgress = {};
  for (const key of Object.keys(q.sideProgress || {}).sort()) {
    sortedProgress[key] = toNonNegInt(q.sideProgress[key]);
  }
  return {
    version: Number(save.version) || ARCADE_SAVE_VERSION,
    gp: toNonNegInt(save.gp),
    totalPlays: toNonNegInt(save.totalPlays),
    totalWins: toNonNegInt(save.totalWins),
    bossesDefeated: toNonNegInt(save.bossesDefeated),
    styleScore: toNonNegInt(save.styleScore),
    styleRank: String(save.styleRank?.rank || STYLE_RANKS[0]),
    visitedGames: uniqueStringList(save.visitedGames).sort(),
    visitedWings: uniqueStringList(save.visitedWings).sort(),
    quests: {
      mainStageIdx: toNonNegInt(q.mainStageIdx),
      sideProgress: sortedProgress,
      claimed: uniqueStringList(q.claimed).sort(),
    },
    games: sortedGames,
  };
}

export function signArcadeSave(save) {
  const normalized = normalizeArcadeSave(save);
  normalized.styleRank = evalStyleRank(normalized.styleScore);
  normalized.receipt = createComputeReceipt(RECEIPT_KIND, buildReceiptSummary(normalized));
  return normalized;
}

export function createDefaultArcadeSave() {
  return signArcadeSave({
    version: ARCADE_SAVE_VERSION,
    gp: 0,
    totalPlays: 0,
    totalWins: 0,
    bossesDefeated: 0,
    styleScore: 0,
    styleRank: evalStyleRank(0),
    games: {},
    visitedGames: [],
    visitedWings: [],
    quests: buildQuestBase(),
    history: [],
    updatedAt: null,
  });
}

export function verifyArcadeReceipt(save) {
  const actual =
    save && typeof save === 'object' && save.receipt && typeof save.receipt.receiptSha256 === 'string'
      ? save.receipt.receiptSha256
      : null;
  if (!save || typeof save !== 'object') {
    const expected = createComputeReceipt(RECEIPT_KIND, buildReceiptSummary(createDefaultArcadeSave())).receiptSha256;
    return { ok: false, expected, actual: null };
  }
  const expected = createComputeReceipt(RECEIPT_KIND, buildReceiptSummary(save)).receiptSha256;
  return {
    ok: Boolean(actual && actual === expected),
    expected,
    actual,
  };
}

export function loadArcadeSave(storage = getDefaultStorage()) {
  if (!storage || typeof storage.getItem !== 'function') {
    return createDefaultArcadeSave();
  }
  let raw = null;
  try {
    raw = storage.getItem(PORTAL_STORAGE_KEY);
  } catch {
    return createDefaultArcadeSave();
  }
  if (!raw || typeof raw !== 'string') {
    return createDefaultArcadeSave();
  }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return createDefaultArcadeSave();
    }
    return normalizeArcadeSave(parsed);
  } catch {
    return createDefaultArcadeSave();
  }
}

export function saveArcadeSave(save, storage = getDefaultStorage()) {
  const signed = signArcadeSave(save);
  if (storage && typeof storage.setItem === 'function') {
    try {
      storage.setItem(PORTAL_STORAGE_KEY, JSON.stringify(signed));
    } catch {
      // Storage quota exceeded or blocked in sandboxed context
    }
  }
  return signed;
}

export function resetArcadeSave(storage = getDefaultStorage()) {
  const fresh = createDefaultArcadeSave();
  if (storage && typeof storage.setItem === 'function') {
    try {
      storage.setItem(PORTAL_STORAGE_KEY, JSON.stringify(fresh));
    } catch {
      // Ignore storage failures
    }
  }
  return fresh;
}

function advanceMainStage(quests, save) {
  let idx = quests.mainStageIdx;
  if (save.totalPlays >= 1) idx = Math.max(idx, 1);
  if (save.visitedWings.length >= 3) idx = Math.max(idx, 2);
  if (save.styleRank.index >= 3) idx = Math.max(idx, 3); // Rank A or higher
  if (idx !== quests.mainStageIdx) {
    return { ...quests, mainStageIdx: Math.min(ARCADE_MAIN_STAGES.length - 1, idx) };
  }
  return quests;
}

export function recordGameEvent(gameId, event = {}, storage = getDefaultStorage()) {
  if (typeof gameId !== 'string' || !gameId.trim()) {
    throw new TypeError('recordGameEvent: gameId must be a non-empty string');
  }
  const id = gameId.trim();
  const entry = getCatalogEntry(id);
  const wing = entry ? entry.wing : (typeof event?.wing === 'string' && ALLOWED_WINGS.includes(event.wing) ? event.wing : null);
  const ev = event && typeof event === 'object' ? event : {};
  const type = typeof ev.type === 'string' && ev.type.trim() ? ev.type.trim().toLowerCase() : 'play';
  const nowIso = new Date().toISOString();

  const save = loadArcadeSave(storage);
  const game = normalizeGameStats(save.games[id]);
  save.games[id] = game;

  const isPlay = type === 'play' || type === 'launch' || type === 'start' || type === 'complete' || type === 'finish' || type === 'round';
  const isWin = Boolean(ev.won) || type === 'win' || type === 'victory';
  const isBoss = Boolean(ev.bossDefeated) || type === 'boss_defeated' || type === 'boss';
  const isVisit = type === 'visit';
  const hasScore = ev.score !== undefined && ev.score !== null && Number.isFinite(Number(ev.score));
  const score = hasScore ? Math.max(0, Number(ev.score)) : null;

  if (isPlay) {
    game.plays += 1;
    save.totalPlays += 1;
  } else if ((isWin || isBoss || hasScore) && game.plays === 0) {
    game.plays = 1;
    save.totalPlays += 1;
  }

  if (isWin) {
    game.wins += 1;
    save.totalWins += 1;
  }

  if (isBoss) {
    game.bossesDefeated += 1;
    save.bossesDefeated += 1;
  }

  if (score !== null) {
    game.lastScore = score;
    if (score > game.bestScore) game.bestScore = score;
  }

  const baseReward = entry?.rewardGp ?? 40;
  let gpDelta = 0;
  if (ev.gp !== undefined && ev.gp !== null && Number.isFinite(Number(ev.gp))) {
    gpDelta = Math.max(0, Math.round(Number(ev.gp)));
  } else if (isVisit) {
    gpDelta = 0;
  } else {
    if (isWin) gpDelta += Math.max(15, Math.round(baseReward * 0.5));
    if (isBoss) gpDelta += isWin ? 20 : Math.max(25, Math.round(baseReward * 0.6));
    if (!isWin && !isBoss) {
      if (type === 'complete' || type === 'finish' || type === 'round') gpDelta += 10;
      else if (isPlay) gpDelta += 5;
    }
    if (score !== null && !isWin && !isBoss) {
      gpDelta += Math.min(50, Math.floor(score / 100));
    }
  }

  save.gp += gpDelta;
  game.totalGp += gpDelta;
  game.lastPlayedAt = nowIso;
  if (typeof ev.label === 'string' && ev.label.trim()) {
    game.lastLabel = ev.label.trim();
  }

  const newGameDiscovered = !isVisit && !save.visitedGames.includes(id);
  if (newGameDiscovered) save.visitedGames.push(id);

  const newWingDiscovered = !isVisit && Boolean(wing) && !save.visitedWings.includes(wing);
  if (newWingDiscovered) save.visitedWings.push(wing);

  let styleDelta = 0;
  if (newGameDiscovered) styleDelta += 4;
  if (newWingDiscovered) styleDelta += 6;
  if (isPlay) styleDelta += 4;
  if (isWin) styleDelta += 18;
  if (isBoss) styleDelta += 28;
  if (score !== null && score > 0) styleDelta += Math.min(20, Math.floor(score / 50));

  save.styleScore += styleDelta;
  save.styleRank = evalStyleRank(save.styleScore);

  const newlyReadySet = new Set();
  const applyQ = (qEvent) => {
    const res = applyQuestEvent(save.quests, qEvent);
    save.quests = res.state;
    for (const qid of res.newlyReady) newlyReadySet.add(qid);
  };

  if (isPlay || isWin || isBoss) applyQ({ type: 'play', id });
  if (newGameDiscovered) applyQ({ type: 'game_discovered', id });
  if (newWingDiscovered) applyQ({ type: 'wing_discovered', id: wing });
  if (isWin && wing === 'arena') applyQ({ type: 'arena_win', id });
  if ((isWin || type === 'complete' || type === 'finish' || type === 'round') && wing === 'tavern') {
    applyQ({ type: 'tavern_clear', id });
  }
  if ((isPlay || isWin || isBoss) && wing === 'lab') applyQ({ type: 'lab_play', id });
  if (isBoss) applyQ({ type: 'boss_defeated', id });
  if (save.styleRank.index >= 4) applyQ({ type: 'rank_s', id: save.styleRank.rank });

  if (type === 'progress' && ev.questId) {
    applyQ({ type: 'progress', questId: ev.questId, amount: ev.amount ?? 1 });
  }

  save.quests = advanceMainStage(save.quests, save);
  save.history = save.history.concat({
    at: nowIso,
    gameId: id,
    type,
    label: typeof ev.label === 'string' && ev.label.trim() ? ev.label.trim() : (entry?.title || id),
    gpDelta,
    score,
  }).slice(-MAX_HISTORY_ENTRIES);
  save.updatedAt = nowIso;

  const saved = saveArcadeSave(save, storage);
  return {
    save: saved,
    gpDelta,
    styleDelta,
    newlyReady: Array.from(newlyReadySet),
    styleRank: saved.styleRank,
    receipt: saved.receipt,
  };
}

export function claimArcadeQuest(questId, storage = getDefaultStorage()) {
  const save = loadArcadeSave(storage);
  const res = claimQuestReward(save.quests, questId);
  if (!res.ok) {
    return { ok: false, reason: res.reason, save, reward: null };
  }
  const gpBonus = toNonNegInt(res.reward?.gold ?? 0);
  save.quests = res.state;
  save.gp += gpBonus;
  save.styleScore += 10;
  save.styleRank = evalStyleRank(save.styleScore);
  save.quests = advanceMainStage(save.quests, save);
  save.updatedAt = new Date().toISOString();
  save.history = save.history.concat({
    at: save.updatedAt,
    gameId: 'arcade-quest',
    type: 'quest_claimed',
    label: questId,
    gpDelta: gpBonus,
    score: null,
  }).slice(-MAX_HISTORY_ENTRIES);
  const saved = saveArcadeSave(save, storage);
  return {
    ok: true,
    save: saved,
    reward: { ...res.reward, gp: gpBonus },
  };
}

// --- URL Sanitization ---

const CONTROL_OR_BACKSLASH_RE = /[\u0000-\u001f\u007f\\]/;
const SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

function splitRelativeUrl(raw) {
  const hashIdx = raw.indexOf('#');
  const beforeHash = hashIdx >= 0 ? raw.slice(0, hashIdx) : raw;
  const hash = hashIdx >= 0 ? raw.slice(hashIdx) : '';
  const queryIdx = beforeHash.indexOf('?');
  const pathname = queryIdx >= 0 ? beforeHash.slice(0, queryIdx) : beforeHash;
  const search = queryIdx >= 0 ? beforeHash.slice(queryIdx + 1) : '';
  return { pathname, search, hash };
}

function validateSafeHref(raw, baseOrigin = null) {
  if (typeof raw !== 'string') {
    throw new TypeError('Portal URL must be a string');
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new TypeError('Portal URL must not be empty');
  }
  if (CONTROL_OR_BACKSLASH_RE.test(trimmed)) {
    throw new TypeError('Portal URL contains forbidden control characters or backslashes');
  }
  if (trimmed.startsWith('//')) {
    throw new TypeError('Protocol-relative Portal URLs are forbidden');
  }
  if (SCHEME_RE.test(trimmed)) {
    let parsed;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new TypeError(`Invalid Portal URL: ${trimmed}`);
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new TypeError(`Disallowed URL scheme: ${parsed.protocol}`);
    }
    const allowedOrigin = getBrowserOrigin(baseOrigin);
    if (!allowedOrigin || parsed.origin !== allowedOrigin) {
      throw new TypeError(`External origin is forbidden: ${parsed.origin}`);
    }
    return { kind: 'absolute', url: parsed, value: parsed.href };
  }
  return { kind: 'relative', parts: splitRelativeUrl(trimmed), value: trimmed };
}

export function buildPortalUrl(targetHref, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const validated = validateSafeHref(targetHref, opts.baseOrigin ?? null);
  const hasPortal = typeof opts.portal === 'string' && opts.portal.trim().length > 0;
  const hasReturn = opts.returnUrl !== undefined && opts.returnUrl !== null && String(opts.returnUrl).trim().length > 0;

  let safeReturn = null;
  if (hasReturn) {
    const ret = validateSafeHref(String(opts.returnUrl), opts.baseOrigin ?? null);
    safeReturn = ret.kind === 'absolute' ? ret.url.href : ret.value;
  }

  if (validated.kind === 'absolute') {
    if (hasPortal) validated.url.searchParams.set('portal', opts.portal.trim());
    if (safeReturn !== null) validated.url.searchParams.set('return', safeReturn);
    return validated.url.href;
  }

  const params = new URLSearchParams(validated.parts.search);
  if (hasPortal) params.set('portal', opts.portal.trim());
  if (safeReturn !== null) params.set('return', safeReturn);
  const qs = params.toString();
  return `${validated.parts.pathname}${qs ? `?${qs}` : ''}${validated.parts.hash}`;
}

export function getReturnUrl(defaultHref = 'arcade.html', locationSearch, baseOrigin = null) {
  let fallback = 'arcade.html';
  try {
    fallback = validateSafeHref(defaultHref, baseOrigin).value;
  } catch {
    fallback = 'arcade.html';
  }
  let search = locationSearch;
  if (search === undefined) {
    try {
      search = typeof window !== 'undefined' && window.location ? window.location.search : '';
    } catch {
      search = '';
    }
  }
  if (typeof search !== 'string' || !search) return fallback;
  const candidate = new URLSearchParams(search).get('return');
  if (!candidate) return fallback;
  try {
    const validated = validateSafeHref(candidate, baseOrigin);
    return validated.value;
  } catch {
    return fallback;
  }
}

// --- Cross-Frame PostMessage Bridge ---

export function postPortalEvent(gameId, event = {}) {
  if (typeof window === 'undefined' || !window.parent || window.parent === window) {
    return false;
  }
  const targetOrigin = getBrowserOrigin();
  if (!targetOrigin) {
    return false;
  }
  try {
    window.parent.postMessage(
      {
        source: PORTAL_MESSAGE_SOURCE,
        gameId: String(gameId || ''),
        event: event && typeof event === 'object' ? { ...event } : { type: String(event || 'event') },
        timestamp: Date.now(),
      },
      targetOrigin,
    );
    return true;
  } catch {
    return false;
  }
}

// --- Floating Portal Return Pill ---

export function mountPortalReturnButton(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const gameId = typeof opts.gameId === 'string' ? opts.gameId : 'arcade-game';
  const defaultReturn = typeof opts.defaultReturn === 'string' ? opts.defaultReturn : '../../arcade.html';
  const label = typeof opts.label === 'string' ? opts.label : '← Arcade';
  const position = typeof opts.position === 'string' ? opts.position : 'top-left';
  const onEvent = typeof opts.onEvent === 'function' ? opts.onEvent : null;

  const emit = (event = {}) => {
    const result = recordGameEvent(gameId, event);
    postPortalEvent(gameId, event);
    if (onEvent) {
      try {
        onEvent(result, event);
      } catch {
        // Keep game loop isolated from portal listener errors
      }
    }
    return result;
  };

  if (typeof window === 'undefined' || typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return {
      destroy() {},
      emit,
    };
  }

  let hudHidden = false;
  try {
    hudHidden = new URLSearchParams(window.location?.search || '').get('hud') === '0';
  } catch {
    hudHidden = false;
  }
  if (hudHidden) {
    return {
      destroy() {},
      emit,
    };
  }

  let pill = null;
  let domListener = null;
  let destroyed = false;

  const attach = () => {
    if (destroyed || !document.body) return;
    const existing = document.querySelector(`[data-vaektor-portal-return="${gameId.replace(/"/g, '')}"]`);
    if (existing && typeof existing.remove === 'function') existing.remove();

    const anchor = document.createElement('a');
    anchor.setAttribute('data-vaektor-portal-return', gameId);
    anchor.href = getReturnUrl(defaultReturn);
    anchor.textContent = label;
    anchor.setAttribute('aria-label', `${label} — Return to VÆKTOR Arcade`);

    const isBottom = position.includes('bottom');
    const isRight = position.includes('right');
    const vProp = isBottom ? 'bottom' : 'top';
    const hProp = isRight ? 'right' : 'left';
    const vInset = isBottom ? 'env(safe-area-inset-bottom, 0px)' : 'env(safe-area-inset-top, 0px)';
    const hInset = isRight ? 'env(safe-area-inset-right, 0px)' : 'env(safe-area-inset-left, 0px)';

    Object.assign(anchor.style, {
      position: 'fixed',
      [vProp]: `calc(10px + ${vInset})`,
      [hProp]: `calc(10px + ${hInset})`,
      zIndex: '9999',
      display: 'inline-flex',
      alignItems: 'center',
      gap: '6px',
      minHeight: '34px',
      padding: '6px 12px',
      borderRadius: '999px',
      border: '1px solid rgba(245, 203, 92, 0.72)',
      background: 'rgba(11, 14, 26, 0.84)',
      color: '#fff3c4',
      fontFamily: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
      fontSize: '12px',
      fontWeight: '700',
      letterSpacing: '0.03em',
      lineHeight: '1',
      textDecoration: 'none',
      boxShadow: '0 6px 20px rgba(0, 0, 0, 0.45)',
      backdropFilter: 'blur(8px)',
      WebkitBackdropFilter: 'blur(8px)',
      cursor: 'pointer',
      touchAction: 'manipulation',
      userSelect: 'none',
      transition: 'transform 140ms ease, border-color 140ms ease, background 140ms ease',
    });

    anchor.addEventListener('pointerenter', () => {
      anchor.style.borderColor = '#fff0a8';
      anchor.style.background = 'rgba(20, 25, 44, 0.94)';
      anchor.style.transform = 'translateY(-1px)';
    });
    anchor.addEventListener('pointerleave', () => {
      anchor.style.borderColor = 'rgba(245, 203, 92, 0.72)';
      anchor.style.background = 'rgba(11, 14, 26, 0.84)';
      anchor.style.transform = 'translateY(0)';
    });

    document.body.appendChild(anchor);
    pill = anchor;
  };

  if (document.body) {
    attach();
  } else if (typeof document.addEventListener === 'function') {
    domListener = () => attach();
    document.addEventListener('DOMContentLoaded', domListener, { once: true });
  }

  return {
    destroy() {
      destroyed = true;
      if (domListener && typeof document.removeEventListener === 'function') {
        document.removeEventListener('DOMContentLoaded', domListener);
        domListener = null;
      }
      if (pill && typeof pill.remove === 'function') {
        pill.remove();
        pill = null;
      }
    },
    emit,
  };
}
