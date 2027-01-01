// CHRONO AETHER: Echoes of the Sevenfold Crystal
// Pure Node + Browser data defining the 6-game JRPG fusion:
// FFVI (Espers/Trance/World of Ruin) · FFVII (Linked Materia/Limit Break) ·
// FFVIII (Draw & Junction/Gunblade Trigger) · FFIX (ATEs/Soulful Cast) ·
// FFX (CTB Timeline/Live Party Swap/Sphere Grid/Pyreflies) ·
// Chrono Trigger (Time Eras/Dual & Triple Techs/Seamless Diorama Battle).

export const ERA_ORDER = Object.freeze(['1000', '600', '1999', 'inf']);

export const ERAS = Object.freeze({
  '1000': {
    id: '1000',
    year: '1000 AD',
    name: 'Zeal-Lindblum Sanctuary',
    shortName: 'Zeal-Lindblum',
    subtitle: 'Sunlit Era · Docked Epoch-Invincible',
    accent: '#fbbf24',
    skyTop: [0.14, 0.36, 0.78],
    skyHorizon: [0.68, 0.84, 0.96],
    skyBottom: [0.22, 0.32, 0.45],
    sunDir: [0.46, 0.68, 0.56],
    sunColor: [1.55, 1.38, 1.08],
    ambientColor: [0.26, 0.32, 0.46],
    fogColor: [0.58, 0.74, 0.90],
    fogDensity: 0.011,
    waterShallow: [0.10, 0.78, 0.82],
    waterDeep: [0.03, 0.24, 0.48],
    pyreflyColor: [1.0, 0.92, 0.55],
    pyreflyAlt: [0.28, 0.96, 1.0],
    stoneTint: [0.90, 0.86, 0.78],
    mossTint: [0.26, 0.58, 0.30],
    grade: { exposure: 1.08, contrast: 1.06, saturation: 1.12, vignette: 0.22, ca: 0.0012 },
    musicMode: 'zeal',
    spawn: [0, 7.2],
    gatePos: [0, -10.5],
    encounterId: 'zeal_sentinels',
    encounterPos: [9.5, -3.5],
    encounterFacing: -0.73,
    hasAirship: true,
    hasWater: true,
    hasGears: false,
    hasPipes: false,
  },
  '600': {
    id: '600',
    year: '600 AD',
    name: 'Mist-Shrouded Bastion',
    shortName: 'Mist Bastion',
    subtitle: 'Twilight Era · Buried Esper Shrine',
    accent: '#a78bfa',
    skyTop: [0.08, 0.07, 0.26],
    skyHorizon: [0.38, 0.24, 0.56],
    skyBottom: [0.08, 0.10, 0.18],
    sunDir: [-0.52, 0.44, 0.73],
    sunColor: [1.05, 0.78, 1.45],
    ambientColor: [0.16, 0.18, 0.34],
    fogColor: [0.26, 0.20, 0.40],
    fogDensity: 0.017,
    waterShallow: [0.14, 0.88, 0.64],
    waterDeep: [0.05, 0.18, 0.30],
    pyreflyColor: [0.35, 1.0, 0.68],
    pyreflyAlt: [0.78, 0.52, 1.0],
    stoneTint: [0.62, 0.62, 0.72],
    mossTint: [0.16, 0.50, 0.36],
    grade: { exposure: 1.12, contrast: 1.10, saturation: 1.16, vignette: 0.28, ca: 0.0018 },
    musicMode: 'mist',
    spawn: [0, 7.2],
    gatePos: [0, -10.5],
    encounterId: 'mist_magitek',
    encounterPos: [-9.0, -2.5],
    encounterFacing: 0.75,
    hasAirship: false,
    hasWater: true,
    hasGears: false,
    hasPipes: false,
  },
  '1999': {
    id: '1999',
    year: '1999 AD',
    name: 'Magitek Spire · Midgar-Balamb',
    shortName: 'Magitek Spire',
    subtitle: 'Industrial Era · Mako Reactor Core',
    accent: '#22d3ee',
    skyTop: [0.02, 0.10, 0.16],
    skyHorizon: [0.12, 0.38, 0.36],
    skyBottom: [0.03, 0.08, 0.10],
    sunDir: [0.20, 0.72, -0.66],
    sunColor: [0.72, 1.38, 1.24],
    ambientColor: [0.10, 0.26, 0.24],
    fogColor: [0.08, 0.22, 0.22],
    fogDensity: 0.015,
    waterShallow: [0.18, 1.0, 0.62],
    waterDeep: [0.02, 0.20, 0.14],
    pyreflyColor: [0.22, 1.0, 0.72],
    pyreflyAlt: [0.25, 0.78, 1.0],
    stoneTint: [0.56, 0.60, 0.62],
    mossTint: [0.14, 0.42, 0.34],
    grade: { exposure: 1.10, contrast: 1.16, saturation: 1.18, vignette: 0.30, ca: 0.0022 },
    musicMode: 'magitek',
    spawn: [0, 7.2],
    gatePos: [0, -10.5],
    encounterId: 'reactor_guard',
    encounterPos: [0.0, -3.0],
    encounterFacing: 0.0,
    hasAirship: false,
    hasWater: true,
    hasGears: true,
    hasPipes: true,
  },
  'inf': {
    id: 'inf',
    year: '∞ AD',
    name: 'Farplane · End of Time',
    shortName: 'Farplane ∞',
    subtitle: 'Apotheosis · Sanctuary of Lavos-Sin',
    accent: '#f59e0b',
    skyTop: [0.03, 0.03, 0.12],
    skyHorizon: [0.22, 0.12, 0.36],
    skyBottom: [0.04, 0.02, 0.08],
    sunDir: [0.0, 0.56, -0.82],
    sunColor: [1.45, 1.12, 0.68],
    ambientColor: [0.16, 0.14, 0.28],
    fogColor: [0.10, 0.07, 0.18],
    fogDensity: 0.010,
    waterShallow: [0.95, 0.72, 0.26],
    waterDeep: [0.10, 0.06, 0.24],
    pyreflyColor: [1.0, 0.80, 0.32],
    pyreflyAlt: [0.42, 0.82, 1.0],
    stoneTint: [0.34, 0.32, 0.42],
    mossTint: [0.36, 0.28, 0.48],
    grade: { exposure: 1.14, contrast: 1.18, saturation: 1.22, vignette: 0.34, ca: 0.0020 },
    musicMode: 'farplane',
    spawn: [0, 8.8],
    gatePos: [0, 14.5],
    encounterId: 'lavos_sin_boss',
    encounterPos: [0.0, -7.2],
    encounterFacing: 0.0,
    hasAirship: false,
    hasWater: false,
    hasGears: true,
    hasPipes: false,
  },
});

export const RUIN_PHASE_PALETTE = Object.freeze({
  skyTop: [0.24, 0.03, 0.05],
  skyHorizon: [0.76, 0.22, 0.08],
  skyBottom: [0.10, 0.02, 0.04],
  sunDir: [0.0, 0.34, -0.94],
  sunColor: [2.10, 0.76, 0.32],
  ambientColor: [0.28, 0.10, 0.12],
  fogColor: [0.30, 0.08, 0.06],
  fogDensity: 0.012,
  pyreflyColor: [1.0, 0.38, 0.18],
  pyreflyAlt: [1.0, 0.86, 0.32],
});

export const ELEMENT_COLORS = Object.freeze({
  fire: '#ff5733',
  ice: '#38bdf8',
  lightning: '#facc15',
  holy: '#fde68a',
  chrono: '#c084fc',
  aether: '#e2e8f0',
});

export const ELEMENT_RGB = Object.freeze({
  fire: [1.0, 0.32, 0.10],
  ice: [0.20, 0.82, 1.0],
  lightning: [1.0, 0.90, 0.18],
  holy: [1.0, 0.95, 0.72],
  chrono: [0.76, 0.42, 1.0],
  aether: [0.92, 0.88, 1.0],
});

export const MATERIA_CATALOG = Object.freeze({
  fire: { id: 'fire', name: 'Fire', kind: 'magic', element: 'fire', color: '#ff5733', rgb: [1.0, 0.28, 0.10], spell: 'Firaga', mp: 14, power: 1.65, desc: 'Blazing Lifestream flame. Tints Gunblade crimson.' },
  blizzard: { id: 'blizzard', name: 'Blizzard', kind: 'magic', element: 'ice', color: '#38bdf8', rgb: [0.18, 0.78, 1.0], spell: 'Blizzaga', mp: 14, power: 1.65, desc: 'Glacial shard storm. Tints Gunblade sapphire.' },
  thunder: { id: 'thunder', name: 'Thunder', kind: 'magic', element: 'lightning', color: '#facc15', rgb: [1.0, 0.88, 0.18], spell: 'Thundaga', mp: 15, power: 1.72, desc: 'Arcing storm bolt. Strong vs Magitek armor.' },
  cure: { id: 'cure', name: 'Cure', kind: 'magic', element: 'holy', color: '#4ade80', rgb: [0.22, 0.96, 0.50], spell: 'Curaga', mp: 16, power: 1.80, heal: true, desc: 'Restores party HP with emerald Lifestream dew.' },
  time: { id: 'time', name: 'Time', kind: 'magic', element: 'chrono', color: '#c084fc', rgb: [0.76, 0.42, 1.0], spell: 'Haste', mp: 18, power: 1.0, haste: true, desc: 'Accelerates CTB turn speed (+40% SPD).'},
  ultima: { id: 'ultima', name: 'Ultima', kind: 'magic', element: 'aether', color: '#f8fafc', rgb: [0.95, 0.98, 1.0], spell: 'Ultima', mp: 34, power: 2.85, aoe: true, desc: 'Forbidden star-nova shattering all foes.' },
  all: { id: 'all', name: 'All', kind: 'support', color: '#60a5fa', rgb: [0.38, 0.65, 1.0], desc: 'Linked Magic hits all targets at 85% potency.' },
  added_cut: { id: 'added_cut', name: 'Added-Cut', kind: 'support', color: '#f472b6', rgb: [0.96, 0.45, 0.72], desc: 'Triggers an automatic follow-up Gunblade slash.' },
  hp_absorb: { id: 'hp_absorb', name: 'HP-Absorb', kind: 'support', color: '#34d399', rgb: [0.20, 0.88, 0.62], desc: 'Drains 30% of linked Magic damage into HP.' },
  swift_cast: { id: 'swift_cast', name: 'Swift-Cast', kind: 'support', color: '#fbbf24', rgb: [1.0, 0.78, 0.22], desc: 'Reduces CTB recovery delay by 30% for linked Magic.' },
});

export const JUNCTION_SPELLS = Object.freeze({
  fira: { id: 'fira', name: 'Fira', element: 'fire', str: 0.32, mag: 0.45, vit: 0.14, spd: 0.12, power: 1.45, mp: 10 },
  blizzara: { id: 'blizzara', name: 'Blizzara', element: 'ice', str: 0.28, mag: 0.44, vit: 0.22, spd: 0.16, power: 1.45, mp: 10 },
  thundara: { id: 'thundara', name: 'Thundara', element: 'lightning', str: 0.34, mag: 0.48, vit: 0.16, spd: 0.22, power: 1.50, mp: 11 },
  haste: { id: 'haste', name: 'Haste', element: 'chrono', str: 0.18, mag: 0.24, vit: 0.16, spd: 0.65, haste: true, mp: 12 },
  curaga: { id: 'curaga', name: 'Curaga', element: 'holy', str: 0.15, mag: 0.42, vit: 0.52, spd: 0.10, heal: true, power: 1.8, mp: 14 },
  flare: { id: 'flare', name: 'Flare', element: 'fire', str: 0.68, mag: 0.82, vit: 0.25, spd: 0.22, power: 2.35, mp: 24 },
  ultima: { id: 'ultima', name: 'Ultima', element: 'aether', str: 0.92, mag: 0.96, vit: 0.58, spd: 0.48, power: 2.85, aoe: true, mp: 32 },
  fulllife: { id: 'fulllife', name: 'Full-Life', element: 'holy', str: 0.30, mag: 0.54, vit: 0.78, spd: 0.18, revive: true, mp: 26 },
});

export const ESPER_CATALOG = Object.freeze({
  ifrit: {
    id: 'ifrit', name: 'Ifrit-Magitek', element: 'fire', color: '#f97316',
    bonus: { str: 8, mag: 4, maxHp: 60 },
    teaches: 'Firaga',
    summonTitle: 'HELLFIRE PROTOCOL',
    summonPower: 2.7,
    desc: 'Flame Eidolon forged inside Vector’s MagitekFoundry.',
  },
  shiva: {
    id: 'shiva', name: 'Shiva-Lifestream', element: 'ice', color: '#38bdf8',
    bonus: { mag: 9, spd: 6, maxHp: 40 },
    teaches: 'Blizzaga',
    summonTitle: 'DIAMOND DUST EQUINOX',
    summonPower: 2.65,
    desc: 'Crystalline spirit sleeping in the Mist Basin.',
  },
  phoenix: {
    id: 'phoenix', name: 'Phoenix-Fayth', element: 'holy', color: '#fbbf24',
    bonus: { maxHp: 110, vit: 8, mag: 6 },
    teaches: 'Curaga',
    summonTitle: 'REBIRTH FLAMES',
    summonPower: 2.1,
    reviveParty: true,
    desc: 'Eternal Aeon of Zanarkand that revives and heals all allies.',
  },
  bahamut: {
    id: 'bahamut', name: 'Bahamut-Chronos', element: 'aether', color: '#c084fc',
    bonus: { str: 10, mag: 12, spd: 6, maxHp: 90 },
    teaches: 'Ultima',
    summonTitle: 'CHRONO MEGAFLARE',
    summonPower: 3.45,
    desc: 'Dragon King of the Farplane tearing through timelines.',
  },
});

export const SPHERE_GRID_NODES = Object.freeze([
  { id: 'sg_center', label: 'Origin Crystal', x: 250, y: 150, cost: 0, links: ['sg_str1', 'sg_mag1', 'sg_vit1', 'sg_spd1'], stat: { maxHp: 40 }, unlockedByDefault: true },
  { id: 'sg_str1', label: 'STR +6', x: 170, y: 110, cost: 1, links: ['sg_str2', 'sg_quick'], stat: { str: 6 } },
  { id: 'sg_str2', label: 'STR +10', x: 100, y: 78, cost: 1, links: ['sg_armor'], stat: { str: 10 } },
  { id: 'sg_armor', label: 'Armor Break', x: 54, y: 136, cost: 2, links: ['sg_hp1'], stat: { str: 5 }, ability: 'Armor Break', desc: 'Shreds breakable boss wings (+60% part DMG).' },
  { id: 'sg_quick', label: 'Quick Hit', x: 122, y: 162, cost: 2, links: ['sg_hp1'], stat: { spd: 4 }, ability: 'Quick Hit', desc: 'Ultra-low CTB recovery strike.' },
  { id: 'sg_hp1', label: 'HP +180', x: 82, y: 222, cost: 1, links: ['sg_limit'], stat: { maxHp: 180 } },
  { id: 'sg_limit', label: 'Aether Fury', x: 154, y: 248, cost: 2, links: ['sg_vit1'], stat: { str: 12, maxHp: 80 } },
  { id: 'sg_mag1', label: 'MAG +7', x: 330, y: 110, cost: 1, links: ['sg_mag2', 'sg_dbl'], stat: { mag: 7 } },
  { id: 'sg_mag2', label: 'MAG +11', x: 402, y: 78, cost: 1, links: ['sg_holy'], stat: { mag: 11 } },
  { id: 'sg_dbl', label: 'Doublecast', x: 378, y: 162, cost: 2, links: ['sg_mp1'], stat: { mag: 5 }, ability: 'Doublecast', desc: 'Cast Black/White magic twice per turn.' },
  { id: 'sg_holy', label: 'Holy Flare', x: 446, y: 136, cost: 2, links: ['sg_mp1'], stat: { mag: 9 }, ability: 'Holy Flare', desc: 'Radiant Aether nuke bypassing defense.' },
  { id: 'sg_mp1', label: 'MP +60', x: 418, y: 222, cost: 1, links: ['sg_ultima'], stat: { maxMp: 60 } },
  { id: 'sg_ultima', label: 'Ultima Core', x: 344, y: 248, cost: 2, links: ['sg_vit1'], stat: { mag: 14, maxMp: 40 } },
  { id: 'sg_vit1', label: 'VIT +7', x: 250, y: 224, cost: 1, links: ['sg_hp2'], stat: { vit: 7, maxHp: 80 } },
  { id: 'sg_hp2', label: 'HP +260', x: 250, y: 274, cost: 2, links: [], stat: { maxHp: 260, vit: 6 } },
  { id: 'sg_spd1', label: 'SPD +6', x: 250, y: 78, cost: 1, links: ['sg_chrono1', 'sg_chrono2'], stat: { spd: 6 } },
  { id: 'sg_chrono1', label: 'Chrono Eye', x: 196, y: 38, cost: 2, links: ['sg_crown'], stat: { spd: 7, str: 4 } },
  { id: 'sg_chrono2', label: 'Lifestream', x: 304, y: 38, cost: 2, links: ['sg_crown'], stat: { spd: 7, mag: 6 } },
  { id: 'sg_crown', label: 'Sevenfold', x: 250, y: 22, cost: 3, links: [], stat: { str: 12, mag: 12, spd: 8, maxHp: 200 } },
]);

export const HERO_TEMPLATES = Object.freeze([
  {
    id: 'cael',
    name: 'Cael',
    title: 'Chrono-Gunblade Knight',
    lineage: 'Crono · Cloud · Squall · Tidus',
    accent: '#38bdf8',
    cloakColor: [0.09, 0.24, 0.56],
    armorColor: [0.84, 0.88, 0.94],
    hairColor: [0.96, 0.80, 0.28],
    weaponType: 'gunblade',
    baseStats: { maxHp: 640, maxMp: 110, str: 42, mag: 24, vit: 28, spd: 32 },
    skills: [
      { id: 'gunblade_strike', name: 'Gunblade Trigger', mp: 0, kind: 'attack', trigger: true, power: 1.15, ctCost: 1.0, desc: 'Press SPACE/Click during the ring for 1.75× Renzokuken Crit!' },
      { id: 'cyclone_slash', name: 'Cyclone-Slash', mp: 14, kind: 'aoe', power: 1.50, element: 'chrono', ctCost: 1.05, desc: 'Spinning Lumina arc cutting every foe.' },
      { id: 'quick_hit', name: 'Quick Hit', mp: 16, kind: 'attack', power: 1.18, ctCost: 0.55, desc: 'Lightning strike that barely moves your CTB turn.' },
      { id: 'omnislash_rift', name: 'Omnislash Rift', mp: 0, kind: 'limit', limitCost: 100, power: 3.45, trigger: true, triggerHits: 3, ctCost: 0.9, element: 'aether', desc: 'LIMIT BREAK: 3-hit Renzokuken Trigger chain into timeline shatter!' },
    ],
    defaultMateria: ['fire', 'added_cut'],
    defaultEsper: 'ifrit',
    defaultJunction: { str: 'fira', mag: 'thundara', vit: 'curaga', spd: 'haste' },
  },
  {
    id: 'lyra',
    name: 'Lyra',
    title: 'Magitek-Fayth Summoner',
    lineage: 'Terra · Aerith · Yuna',
    accent: '#f472b6',
    cloakColor: [0.76, 0.20, 0.42],
    armorColor: [0.96, 0.94, 0.90],
    hairColor: [0.22, 0.86, 0.72],
    weaponType: 'rod',
    baseStats: { maxHp: 520, maxMp: 190, str: 20, mag: 46, vit: 26, spd: 29 },
    skills: [
      { id: 'staff_light', name: 'Fayth Bolt', mp: 0, kind: 'attack', power: 0.95, element: 'holy', ctCost: 0.95, desc: 'Radiant spirit orb strike.' },
      { id: 'hymn_lifestream', name: 'Hymn of Lifestream', mp: 20, kind: 'heal', aoe: true, power: 2.25, ctCost: 1.0, desc: 'Restores HP & cures status for the entire party.' },
      { id: 'holy_flare', name: 'Holy Flare', mp: 26, kind: 'magic', element: 'holy', power: 2.25, ctCost: 1.1, desc: 'Sacred pillar ignoring half of enemy defense.' },
      { id: 'esper_trance', name: 'Esper Trance', mp: 0, kind: 'summon', limitCost: 100, power: 3.30, aoe: true, ctCost: 1.0, desc: 'OVERDRIVE: Summons equipped Aeon / Bahamut-Chronos!' },
    ],
    defaultMateria: ['cure', 'all'],
    defaultEsper: 'phoenix',
    defaultJunction: { str: 'blizzara', mag: 'flare', vit: 'fulllife', spd: 'haste' },
  },
  {
    id: 'vivi',
    name: 'Vivi-Lucca',
    title: 'Clockwork Black Mage',
    lineage: 'Vivi · Lucca · Cid',
    accent: '#facc15',
    cloakColor: [0.14, 0.22, 0.54],
    armorColor: [0.76, 0.54, 0.22],
    hairColor: [0.06, 0.06, 0.12],
    weaponType: 'staff',
    baseStats: { maxHp: 490, maxMp: 210, str: 18, mag: 50, vit: 22, spd: 28 },
    skills: [
      { id: 'flare_bolt', name: 'Arcane Shot', mp: 0, kind: 'attack', power: 0.92, element: 'fire', ctCost: 0.95, desc: 'Quick clockwork spark bolt.' },
      { id: 'double_black', name: 'Double Black', mp: 28, kind: 'magic', element: 'fire', power: 2.15, hits: 2, aoe: true, ctCost: 1.2, desc: 'Fires twin Firaga / Thundaga meteors.' },
      { id: 'time_warp', name: 'Time-Warp (Haste)', mp: 18, kind: 'haste', aoe: true, ctCost: 0.85, desc: 'Hastes all allies & slows all enemies on the CTB bar.' },
      { id: 'flare_star', name: 'Flare Star', mp: 0, kind: 'limit', limitCost: 100, element: 'aether', power: 3.60, aoe: true, ctCost: 1.05, desc: 'TRANCE: Ignites the sky with golden astral fire.' },
    ],
    defaultMateria: ['thunder', 'hp_absorb'],
    defaultEsper: 'bahamut',
    defaultJunction: { str: 'fira', mag: 'ultima', vit: 'curaga', spd: 'thundara' },
  },
  {
    id: 'garnet',
    name: 'Garnet-Locke',
    title: 'Sky-Pirate Time Thief',
    lineage: 'Zidane · Locke · Auron · Frog',
    accent: '#34d399',
    cloakColor: [0.10, 0.44, 0.36],
    armorColor: [0.68, 0.48, 0.28],
    hairColor: [0.92, 0.66, 0.32],
    weaponType: 'dagger',
    baseStats: { maxHp: 580, maxMp: 120, str: 36, mag: 26, vit: 26, spd: 38 },
    skills: [
      { id: 'mug_relic', name: 'Mug Relic', mp: 0, kind: 'steal', power: 1.15, ctCost: 0.85, desc: 'Strikes and steals Draw spells + rare Materia.' },
      { id: 'delay_buster', name: 'Delay Buster', mp: 16, kind: 'delay', power: 1.38, delayAmt: 42, ctCost: 0.95, desc: 'Shoves the enemy far back on the CTB timeline.' },
      { id: 'armor_break', name: 'Armor Break', mp: 18, kind: 'break', power: 1.65, partMul: 1.85, ctCost: 1.0, desc: 'Devastates breakable Boss wings & lowers DEF.' },
      { id: 'grand_lethal', name: 'Grand Lethal', mp: 0, kind: 'limit', limitCost: 100, power: 3.25, aoe: true, ctCost: 0.8, desc: 'DYNE: High-speed aerial storm of twin blades.' },
    ],
    defaultMateria: ['time', 'swift_cast'],
    defaultEsper: 'shiva',
    defaultJunction: { str: 'thundara', mag: 'blizzara', vit: 'curaga', spd: 'haste' },
  },
]);

export const DUAL_TECHS = Object.freeze([
  { id: 'x_lumina', name: 'X-Lumina Slash', heroes: ['cael', 'lyra'], mp: 20, power: 2.65, element: 'holy', color: '#fef08a', desc: 'Cael & Lyra cross radiant blades through a Pyrefly halo.' },
  { id: 'pyro_renzo', name: 'Pyro-Renzokuken', heroes: ['cael', 'vivi'], mp: 22, power: 2.85, element: 'fire', color: '#fb923c', desc: 'Trigger Gunblade infused with Vivi’s Double Firaga!' },
  { id: 'aether_cyclone', name: 'Aether Cyclone', heroes: ['cael', 'garnet'], mp: 18, power: 2.45, element: 'chrono', delayAmt: 30, color: '#38bdf8', desc: 'Twin wind-blade vortex delaying all foes.' },
  { id: 'temporal_cross', name: 'Temporal Cross', heroes: ['lyra', 'garnet'], mp: 20, power: 2.35, element: 'holy', healPct: 0.30, color: '#4ade80', desc: 'Strikes foes while mending the active party.' },
  { id: 'lifestream_anthem', name: 'Lifestream Anthem', heroes: ['lyra', 'vivi'], mp: 24, power: 2.55, element: 'aether', healPct: 0.40, color: '#e879f9', desc: 'Hymn of healing fused with astral starlight.' },
  { id: 'magitek_nova', name: 'Magitek Nova', heroes: ['vivi', 'garnet'], mp: 22, power: 2.75, element: 'lightning', partMul: 1.6, color: '#22d3ee', desc: 'Overloads reactor plating with lightning shrapnel.' },
]);

export const TRIPLE_TECHS = Object.freeze([
  {
    id: 'chrono_ultima',
    name: 'Chrono Ultima: Sevenfold Eclipse',
    heroes: ['cael', 'lyra', 'vivi'],
    mp: 34,
    power: 4.35,
    aoe: true,
    element: 'aether',
    color: '#fde047',
    desc: 'All three timelines collide in a blinding CinemaScope supernova!',
  },
  {
    id: 'trinity_fayth',
    name: 'Trinity Fayth: Dawn of Balance',
    heroes: ['cael', 'lyra', 'garnet'],
    mp: 30,
    power: 3.40,
    aoe: true,
    healPct: 0.45,
    element: 'holy',
    color: '#67e8f9',
    desc: 'Heals the party & shatters enemy shields under dawn rays.',
  },
]);

export const ATE_EVENTS = Object.freeze([
  {
    id: 'ate_epoch_oath',
    era: '1000',
    title: 'ATE: Oath beneath the Epoch Wings',
    speaker: 'Melchior-Cid',
    text: 'The seven crystals hum inside the Epoch-Invincible. Take this reserve Materia before crossing the gate.',
    choices: [
      { label: 'Accept Ultima Shard', reward: { materia: 'ultima', spell: 'ultima', amount: 8, gp: 50 } },
      { label: 'Tune Gunblade Core', reward: { wxp: 90, sphereLevels: 2, gp: 50 } },
    ],
  },
  {
    id: 'ate_moogle_gift',
    era: '1000',
    title: 'ATE: Mog-IX’s Traveling Caravan',
    speaker: 'MOG-IX',
    text: 'Kupo! Every era needs a good tune-up. I found fresh Draw stock and a Sphere Level tucked under my pom-pom!',
    choices: [
      { label: 'Claim Haste + Curaga Stock', reward: { spell: 'haste', amount: 12, spell2: 'curaga', amount2: 10, gp: 40 } },
      { label: 'Claim 2 Sphere Levels', reward: { sphereLevels: 2, gp: 60 } },
    ],
  },
  {
    id: 'ate_mist_esper',
    era: '600',
    title: 'ATE: Lullaby of the Buried Esper',
    speaker: 'Shiva-Lifestream',
    text: 'The Mist remembers the World of Balance. Break the Magitek Walker and I shall lend my cold clarity to your blades.',
    choices: [
      { label: 'Awaken Esper Resonance', reward: { esper: 'shiva', sphereLevels: 2, spell: 'blizzara', amount: 12 } },
      { label: 'Draw Ancient Flare', reward: { spell: 'flare', amount: 10, wxp: 80 } },
    ],
  },
  {
    id: 'ate_vivi_question',
    era: '600',
    title: 'ATE: Where Do Stars Go?',
    speaker: 'Vivi-Lucca',
    text: 'If time resets every thousand years, do the memories of the friends we made disappear with it?',
    choices: [
      { label: '“They stay in the Crystal.” (+MAG)', reward: { partyBonus: { mag: 4 }, limit: 40 } },
      { label: '“We fight so they won’t.” (+STR)', reward: { partyBonus: { str: 4 }, limit: 40 } },
    ],
  },
  {
    id: 'ate_mako_whisper',
    era: '1999',
    title: 'ATE: Ghosts in the Mako Pipe',
    speaker: 'Lyra',
    text: 'I can hear the Lifestream weeping inside the brass turbines. Drawing power here grants tremendous strength.',
    choices: [
      { label: 'Siphon Ultima & Flare', reward: { spell: 'ultima', amount: 10, spell2: 'flare', amount2: 10 } },
      { label: 'Purify Core (Full HP/MP + Limit)', reward: { healFull: true, limit: 60, sphereLevels: 2 } },
    ],
  },
  {
    id: 'ate_farplane_pyreflies',
    era: 'inf',
    title: 'ATE: Pyreflies at the End of Time',
    speaker: 'Cael',
    text: 'Every era’s sky converges here. Break Lavos-Sin’s wings before its Halo triggers the World of Ruin!',
    choices: [
      { label: 'Max Out Limit Gauges', reward: { limit: 100, healFull: true } },
      { label: 'Boost Sphere Levels +3', reward: { sphereLevels: 3, healFull: true } },
    ],
  },
]);

export const NPCS_BY_ERA = Object.freeze({
  '1000': [
    {
      id: 'melchior', name: 'Melchior-Cid', role: 'Elder Smith & Airship Engineer',
      x: -5.8, z: 3.4, color: '#fbbf24', cloak: [0.58, 0.36, 0.14],
      lines: [
        'Welcome to Zeal-Lindblum, Cael. Seven crystals across four eras keep the planet’s Lifestream turning.',
        'Lavos-Sin is pulling 600 AD, 1000 AD, and 1999 AD into the Farplane! Step into the north Chrono-Gate or press Shift Era.',
      ],
    },
    {
      id: 'mog', name: 'MOG-IX', role: 'Dimensional Moogle',
      x: 5.2, z: 4.5, color: '#f472b6', cloak: [0.92, 0.88, 0.94],
      lines: [
        'Kupo! Open the PARTY menu (Tab / P) to link FFVII Materia, Junction FFVIII Draw spells, and unlock nodes on the FFX Sphere Grid!',
        'Try defeating the Clockwork Sentinels east of the pool for Sphere Levels — or jump straight to the Boss Showcase when ready!',
      ],
    },
  ],
  '600': [
    {
      id: 'esper_echo', name: 'Sentinel of Mist', role: 'Fayth Guardian',
      x: 6.0, z: 2.2, color: '#38bdf8', cloak: [0.22, 0.42, 0.72],
      lines: [
        'The Magitek Walker encroaches on the Esper Shrine. Its brass hull cracks under Thunder and Armor Break.',
        'Press R during battle to time Cael’s Gunblade Trigger Strike — the flash hits harder than steel alone.',
      ],
    },
  ],
  '1999': [
    {
      id: 'barret_cid', name: 'Chief Wedge-Cid', role: 'Reactor Machinist',
      x: -5.2, z: 3.6, color: '#22d3ee', cloak: [0.16, 0.36, 0.34],
      lines: [
        'Mako pressure is spiking! Use the Draw Point beside the north pipe to siphon Flare and Ultima before the final jump.',
        'The Chrono-Gate north leads straight to ∞ AD — the Farplane Altar of Lavos-Sin!',
      ],
    },
  ],
  'inf': [
    {
      id: 'keeper', name: 'Echo of the Fayth', role: 'Time-Keeper',
      x: -5.4, z: 5.4, color: '#fde047', cloak: [0.85, 0.78, 0.56],
      lines: [
        'You stand at the End of Time. Break the Magitek Reactor Wing to seal Mako-Megaflare, and the Chrono Pendulum Wing to slow its wrath.',
        'When the Seraphic Halo shatters, the sky turns to Ruin — unleash Dual & Triple Techs to dawn a new balance!',
      ],
    },
  ],
});

export const INTERACTABLES_BY_ERA = Object.freeze({
  '1000': [
    { id: 'chest_1000_a', kind: 'chest', x: -9.5, z: -2.0, label: 'Chrono Relic Chest', reward: { sphereLevels: 2, materia: 'ultima', wxp: 80 } },
    { id: 'draw_1000_haste', kind: 'draw', x: 7.5, z: 6.2, spell: 'haste', amount: 14, label: 'Draw Point: Haste' },
  ],
  '600': [
    { id: 'chest_600_a', kind: 'chest', x: 8.8, z: -3.2, label: 'Esper Shrine Chest', reward: { esper: 'shiva', sphereLevels: 2, wxp: 90 } },
    { id: 'draw_600_curaga', kind: 'draw', x: -7.5, z: 5.8, spell: 'curaga', amount: 16, label: 'Draw Point: Curaga' },
  ],
  '1999': [
    { id: 'chest_1999_a', kind: 'chest', x: 8.4, z: 3.4, label: 'Reactor Supply Chest', reward: { sphereLevels: 3, spell: 'fulllife', amount: 10, wxp: 110 } },
    { id: 'draw_1999_ultima', kind: 'draw', x: -6.2, z: -4.2, spell: 'ultima', amount: 14, label: 'Draw Point: Ultima' },
    { id: 'draw_1999_flare', kind: 'draw', x: 6.4, z: -4.4, spell: 'flare', amount: 16, label: 'Draw Point: Flare' },
  ],
  'inf': [
    { id: 'draw_inf_ultima', kind: 'draw', x: 5.8, z: 5.2, spell: 'ultima', amount: 18, label: 'Draw Point: Ultima' },
    { id: 'chest_inf_a', kind: 'chest', x: -8.2, z: 1.4, label: 'Farplane Boon', reward: { sphereLevels: 2, healFull: true, limit: 100 } },
  ],
});

export const ENCOUNTERS = Object.freeze({
  zeal_sentinels: {
    id: 'zeal_sentinels',
    name: 'Zeal Courtyard Ambush',
    era: '1000',
    isBoss: false,
    xp: 180,
    wxp: 70,
    sphereGain: 2,
    enemies: [
      { id: 'sen_a', kind: 'golem', name: 'Clockwork Sentinel α', maxHp: 520, str: 34, def: 12, spd: 24, weak: 'lightning', drawSpell: 'haste', x: -2.6, z: -2.2, scale: 1.0 },
      { id: 'sen_b', kind: 'golem', name: 'Clockwork Sentinel β', maxHp: 460, str: 30, def: 10, spd: 27, weak: 'fire', drawSpell: 'fira', x: 2.8, z: -2.6, scale: 0.94 },
    ],
  },
  mist_magitek: {
    id: 'mist_magitek',
    name: 'Magitek Vanguard',
    era: '600',
    isBoss: false,
    xp: 260,
    wxp: 95,
    sphereGain: 2,
    enemies: [
      { id: 'mag_w', kind: 'walker', name: 'Magitek Walker Mk.VI', maxHp: 880, str: 44, def: 16, spd: 26, weak: 'lightning', drawSpell: 'flare', x: 0.0, z: -3.2, scale: 1.25 },
      { id: 'mist_g', kind: 'golem', name: 'Mist Golem', maxHp: 480, str: 36, def: 12, spd: 22, weak: 'holy', drawSpell: 'blizzara', x: -3.4, z: -1.8, scale: 0.95 },
    ],
  },
  reactor_guard: {
    id: 'reactor_guard',
    name: 'Midgar-Balamb Reactor Guard',
    era: '1999',
    isBoss: false,
    xp: 320,
    wxp: 120,
    sphereGain: 3,
    enemies: [
      { id: 'rec_w1', kind: 'walker', name: 'Shinra-Balamb Walker', maxHp: 940, str: 48, def: 18, spd: 29, weak: 'lightning', drawSpell: 'ultima', x: -2.8, z: -3.2, scale: 1.15 },
      { id: 'rec_w2', kind: 'walker', name: 'Mako Sweeper EX', maxHp: 860, str: 46, def: 15, spd: 31, weak: 'ice', drawSpell: 'haste', x: 2.8, z: -3.2, scale: 1.10 },
    ],
  },
  lavos_sin_boss: {
    id: 'lavos_sin_boss',
    name: 'Lavos-Sin, The Hollow Architect',
    era: 'inf',
    isBoss: true,
    xp: 1200,
    wxp: 300,
    sphereGain: 5,
    enemies: [
      {
        id: 'lavos_sin',
        kind: 'boss',
        name: 'LAVOS-SIN',
        title: 'The Hollow Architect',
        maxHp: 9600,
        str: 56,
        def: 20,
        spd: 30,
        weak: 'holy',
        drawSpell: 'ultima',
        x: 0.0,
        z: -4.2,
        scale: 1.45,
        parts: [
          { id: 'wing_magitek', name: 'Magitek Reactor Wing', hpPct: 0.22, hitBase: 92, critBase: 18, dmgMul: 1.25, effect: 'Seals Mako-Megaflare', offset: [-3.2, 2.5, -0.4] },
          { id: 'wing_chrono', name: 'Chrono Pendulum Wing', hpPct: 0.22, hitBase: 92, critBase: 18, dmgMul: 1.25, effect: 'Breaks Time Compression', offset: [3.2, 2.5, -0.4] },
          { id: 'halo_crown', name: 'Seraphic Halo Crown', hpPct: 0.18, hitBase: 86, critBase: 22, dmgMul: 1.40, effect: 'Triggers World of Ruin', offset: [0.0, 4.4, -0.2] },
        ],
      },
    ],
  },
});

export function getEraProps(eraId) {
  const props = [];
  // Iconic surrounding sanctuary arches & pillars forming a classic JRPG diorama courtyard
  const ringCount = 8;
  for (let i = 0; i < ringCount; i++) {
    const a = (i / ringCount) * Math.PI * 2 + Math.PI / 8;
    const r = 13.8;
    const x = Math.sin(a) * r;
    const z = Math.cos(a) * r;
    if (Math.abs(x) < 3.6 && z < -9.5) continue; // Keep Chrono-Gate north vista clear
    props.push({
      id: `${eraId}_pillar_${i}`,
      kind: 'pillar',
      x, y: 0, z,
      yaw: a,
      scale: eraId === 'inf' ? 1.22 : 1.0,
      radius: 1.1, height: 5.5,
    });
  }
  // North Chrono-Gate Arch
  props.push({
    id: `${eraId}_north_arch`, kind: 'arch',
    x: 0, y: 0, z: -12.6, yaw: 0, scale: 1.35, radius: 5.0, height: 7.2,
  });
  // Flanking Crystal Obelisks
  props.push(
    { id: `${eraId}_crys_l`, kind: 'crystal', x: -7.8, y: 0, z: -8.6, yaw: 0.4, scale: 1.2, radius: 1.4, height: 5.2 },
    { id: `${eraId}_crys_r`, kind: 'crystal', x: 7.8, y: 0, z: -8.6, yaw: -0.4, scale: 1.2, radius: 1.4, height: 5.2 },
  );
  // Warm Sanctuary Lanterns
  const lanternCoords = [[-3.6, 5.2], [3.6, 5.2], [-4.8, -5.8], [4.8, -5.8], [-9.2, 4.2], [9.2, 4.2]];
  lanternCoords.forEach(([x, z], idx) => {
    props.push({
      id: `${eraId}_lantern_${idx}`, kind: 'lantern',
      x, y: 0, z, yaw: 0, scale: 1.0, radius: 0.8, height: 3.4,
    });
  });

  if (eraId === '1000' || eraId === '600') {
    const trees = [[-11.8, 6.2], [11.8, 6.2], [-12.2, -5.2], [12.2, -5.2], [-8.8, 10.2], [8.8, 10.2], [-14.8, 0.4], [14.8, 0.4]];
    trees.forEach(([x, z], idx) => {
      props.push({
        id: `${eraId}_tree_${idx}`, kind: 'tree',
        x, y: 0, z, yaw: idx * 1.1, scale: eraId === '600' ? 1.18 : 1.0 + (idx % 3) * 0.14,
        radius: 2.2, height: 5.8,
      });
    });
    // Stone Bridge spanning the reflecting pool
    props.push({
      id: `${eraId}_bridge`, kind: 'bridge',
      x: 0, y: 0.02, z: 2.0, yaw: 0, scale: 1.0, radius: 3.6, height: 1.4,
    });
  }

  if (eraId === '1000') {
    // Epoch-Invincible docked gracefully over the western terrace
    props.push({
      id: 'epoch_airship', kind: 'airship',
      x: -11.4, y: 4.8, z: -11.2, yaw: 0.72, scale: 1.18, radius: 5.8, height: 4.0,
    });
  }

  if (eraId === '1999') {
    // Industrial Mako conduits & rotating brass gears
    const pipes = [[-8.6, -4.4, 0.3], [8.6, -4.4, -0.3], [-10.8, 2.2, 1.57], [10.8, 2.2, 1.57]];
    pipes.forEach(([x, z, yaw], idx) => {
      props.push({
        id: `mako_pipe_${idx}`, kind: 'pipe',
        x, y: 0, z, yaw, scale: 1.15, radius: 2.4, height: 5.0,
      });
    });
    props.push(
      { id: 'gear_1999_a', kind: 'gear', x: -12.5, y: 4.4, z: -9.5, yaw: 0.4, scale: 1.8, radius: 4.6, height: 4.6 },
      { id: 'gear_1999_b', kind: 'gear', x: 12.2, y: 3.6, z: -10.0, yaw: -0.5, scale: 1.5, radius: 3.8, height: 3.8 },
    );
  }

  if (eraId === 'inf') {
    // Giant ticking Farplane Chrono-Gears flanking the End of Time
    props.push(
      { id: 'gear_inf_main', kind: 'gear', x: 0, y: 6.8, z: -16.8, yaw: 0, scale: 3.2, radius: 9.0, height: 9.0 },
      { id: 'gear_inf_l', kind: 'gear', x: -11.2, y: 4.2, z: -13.2, yaw: 0.45, scale: 1.9, radius: 5.4, height: 5.4 },
      { id: 'gear_inf_r', kind: 'gear', x: 11.2, y: 4.2, z: -13.2, yaw: -0.45, scale: 1.9, radius: 5.4, height: 5.4 },
    );
  }

  return props;
}
