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
      { id: 'sen_a', kind: 'golem', enemyActor: 'sentinel', name: 'Clockwork Sentinel α', maxHp: 520, str: 34, def: 12, spd: 24, weak: 'lightning', drawSpell: 'haste', x: -2.6, z: -2.2, scale: 1.0 },
      { id: 'sen_b', kind: 'golem', enemyActor: 'sentinel', name: 'Clockwork Sentinel β', maxHp: 460, str: 30, def: 10, spd: 27, weak: 'fire', drawSpell: 'fira', x: 2.8, z: -2.6, scale: 0.94 },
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
      { id: 'mag_w', kind: 'walker', enemyActor: 'magitek', name: 'Magitek Walker Mk.VI', maxHp: 880, str: 44, def: 16, spd: 26, weak: 'lightning', drawSpell: 'flare', x: 0.0, z: -3.2, scale: 1.25 },
      { id: 'mist_g', kind: 'golem', enemyActor: 'wraith', name: 'Mist Golem', maxHp: 480, str: 36, def: 12, spd: 22, weak: 'holy', drawSpell: 'blizzara', x: -3.4, z: -1.8, scale: 0.95 },
    ],
  },
  mist_wraiths: {
    id: 'mist_wraiths',
    name: 'Hollow Memory Wraiths',
    era: '600',
    isBoss: false,
    xp: 240,
    wxp: 90,
    sphereGain: 2,
    enemies: [
      { id: 'wr_a', kind: 'golem', enemyActor: 'wraith', name: 'Forgotten Chorus', maxHp: 560, str: 38, def: 12, spd: 28, weak: 'holy', drawSpell: 'curaga', x: -2.5, z: -2.4, scale: 1.05 },
      { id: 'wr_b', kind: 'golem', enemyActor: 'sentinel', name: 'Ashen Bell-Warden', maxHp: 510, str: 35, def: 14, spd: 25, weak: 'lightning', drawSpell: 'haste', x: 2.6, z: -2.8, scale: 0.98 },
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
      { id: 'rec_w1', kind: 'walker', enemyActor: 'magitek', name: 'Shinra-Balamb Walker', maxHp: 940, str: 48, def: 18, spd: 29, weak: 'lightning', drawSpell: 'ultima', x: -2.8, z: -3.2, scale: 1.15 },
      { id: 'rec_w2', kind: 'walker', enemyActor: 'sentinel', name: 'Mako Sweeper EX', maxHp: 860, str: 46, def: 15, spd: 31, weak: 'ice', drawSpell: 'haste', x: 2.8, z: -3.2, scale: 1.10 },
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
        enemyActor: 'lavos',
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
  omega_sentinel: {
    id: 'omega_sentinel',
    name: 'Omega Sentinel EX',
    era: 'inf',
    isBoss: true,
    isSuperboss: true,
    xp: 2800,
    wxp: 600,
    gil: 2400,
    sphereGain: 8,
    drops: ['aether_shard', 'magitek_core', 'chrono_brass', 'fayth_tear', 'void_ember'],
    enemies: [
      {
        id: 'omega_sentinel_ex',
        kind: 'boss',
        enemyActor: 'sentinel',
        name: 'OMEGA SENTINEL EX',
        title: 'Arbiter of the Seventh Seal',
        maxHp: 14000,
        str: 72,
        def: 26,
        spd: 36,
        weak: 'lightning',
        drawSpell: 'ultima',
        x: 0.0,
        z: -4.4,
        scale: 1.55,
        drops: ['aether_shard', 'magitek_core', 'chrono_brass', 'void_ember'],
        parts: [
          { id: 'omega_core', name: 'Omega Aether Core', hpPct: 0.24, hitBase: 88, critBase: 20, dmgMul: 1.45, effect: 'Exposes Core (+45% DMG)', offset: [0.0, 2.7, 0.2] },
          { id: 'aegis_shield', name: 'Aegis Refraction Shield', hpPct: 0.22, hitBase: 90, critBase: 16, dmgMul: 1.30, effect: 'Shatters Barrier Protocols', offset: [-3.0, 2.1, -0.2] },
          { id: 'wave_cannon', name: 'Wave-Motion Cannon', hpPct: 0.22, hitBase: 86, critBase: 22, dmgMul: 1.35, effect: 'Disarms Wave Cannon', offset: [3.0, 2.3, -0.2] },
        ],
      },
    ],
  },
  sky_pirate_ambush: {
    id: 'sky_pirate_ambush',
    name: 'Corsair Squadron Ambush',
    era: '1000',
    isBoss: false,
    isAerial: true,
    xp: 420,
    wxp: 150,
    gil: 680,
    sphereGain: 3,
    drops: ['chrono_brass', 'aether_shard'],
    enemies: [
      { id: 'sky_raider_a', kind: 'walker', enemyActor: 'magitek', name: 'Black-Flag Skiff', maxHp: 920, str: 46, def: 14, spd: 32, weak: 'lightning', drawSpell: 'haste', x: -2.8, z: -2.8, scale: 1.12 },
      { id: 'sky_raider_b', kind: 'golem', enemyActor: 'sentinel', name: 'Valua-Lindblum Drone', maxHp: 760, str: 42, def: 16, spd: 30, weak: 'fire', drawSpell: 'thundara', x: 2.8, z: -3.0, scale: 1.04 },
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

// ---------------------------------------------------------------------------
// Interconnected Multi-Zone Living 3D Worlds (8 Vast Explorable Areas, 34–42m)
// 14 Treasure Chests · 8 Draw Points · Interactive Landmarks · Patrol Routes
// ---------------------------------------------------------------------------

export const ZONES = Object.freeze({
  zeal_plaza: {
    id: 'zeal_plaza',
    name: 'Zeal-Lindblum Plaza',
    subtitle: '1000 AD · Sunlit Terrace of the Sevenfold Bell',
    eraId: '1000',
    chapterId: 'ch1',
    bgUrl: './assets/ca-bg-1000.jpg',
    musicMode: 'zeal',
    fixedCamera: null,
    groundStyle: 'zeal',
    weather: 'petals',
    skyMode: 'pano',
    walkBounds: { xMin: -28.0, xMax: 28.0, zMin: -24.5, zMax: 26.0 },
    spawn: [0.0, 9.5],
    obstacles: [
      { x: 0.0, z: -1.0, r: 2.9 },
      // East & West 2-story townhouses / Forge / Inn / Apothecary
      { x: -18.5, z: 7.5, r: 3.1 },
      { x: 18.5, z: 7.5, r: 3.1 },
      { x: -18.5, z: -5.8, r: 3.1 },
      { x: 18.5, z: -5.8, r: 3.1 },
      { x: -18.5, z: 17.5, r: 3.0 },
      { x: 18.5, z: 17.5, r: 3.0 },
      { x: -11.5, z: -17.5, r: 2.9 },
      { x: 11.5, z: -17.5, r: 2.9 },
      // Market stalls flanking plaza
      { x: -8.6, z: 12.2, r: 1.8 },
      { x: 8.6, z: 12.2, r: 1.8 },
      // Grand Cathedral flank towers (keep central Chrono-Gate portico open!)
      { x: -7.8, z: -23.8, r: 2.6 },
      { x: 7.8, z: -23.8, r: 2.6 },
    ],
    ambientLore: 'Gold bells ring over warm limestone — sunlit townhouses, merchant stalls, and the marble Grand Cathedral frame the Sevenfold Plaza.',
    npcs: [
      {
        id: 'melchior',
        actorId: 'melchior',
        name: 'Melchior-Cid',
        role: 'Elder Smith & Airship Engineer',
        x: -7.2,
        z: 4.5,
        speed: 1.8,
        patrol: [
          [-7.2, 4.5],
          [-12.2, -1.8],
          [-8.5, -10.5],
          [-2.8, 5.2],
        ],
        color: '#fbbf24',
        cloak: [0.58, 0.36, 0.14],
        cutsceneId: 'npc_melchior_greet',
        lines: [
          'The bells of Zeal still remember the names we stopped speaking.',
          'Visit my Forge on the west boulevard, or take the Epoch-Invincible to explore the World Map!',
        ],
      },
      {
        id: 'mog',
        actorId: 'mog',
        name: 'MOG-IX',
        role: 'Dimensional Mail-Moogle',
        x: 7.0,
        z: 5.2,
        speed: 2.2,
        patrol: [
          [7.0, 5.2],
          [11.2, -1.8],
          [8.4, -10.2],
          [3.2, 4.8],
        ],
        color: '#f472b6',
        cloak: [0.92, 0.88, 0.94],
        cutsceneId: 'npc_mog_greet',
        lines: [
          'Kupo! Browse the Apothecary stall or rest at the Sevenfold Inn on the east terrace!',
          'Open the Party menu to link Materia, Junction Draw spells, and chart the Sphere Grid.',
        ],
      },
    ],
    chests: [
      {
        id: 'chest_zp_sun_coffer',
        kind: 'chest',
        label: 'Chrono Sun-Coffer',
        x: -23.2,
        z: 13.8,
        reward: { sphereLevels: 1, spell: 'fira', amount: 8, gp: 120 },
      },
      {
        id: 'chest_zp_brass_case',
        kind: 'chest',
        label: 'Lindblum Brass Case',
        x: 23.0,
        z: -12.8,
        reward: { materia: 'all', wxp: 60, gp: 90 },
      },
    ],
    drawPoints: [
      {
        id: 'draw_zp_haste',
        kind: 'draw',
        label: 'Draw Point: Haste',
        x: -10.8,
        z: -12.6,
        spell: 'haste',
        amount: 12,
      },
    ],
    landmarks: [
      {
        id: 'lm_zp_fountain',
        label: 'Sevenfold Bell Fountain',
        x: 0.0,
        z: 2.4,
        lore: 'Turquoise aqueduct water shimmers around the Sevenfold compass. Party HP & MP gently recover.',
        healPct: 0.35,
        chime: true,
      },
      {
        id: 'lm_zp_forge',
        label: "Melchior's Forge",
        x: -14.2,
        z: -5.8,
        action: 'forge',
        lore: 'Bellows roar behind arched oak doors. Re-temper Gunblades and forge rare relics with memory-brass.',
      },
      {
        id: 'lm_zp_inn',
        label: 'Sevenfold Inn',
        x: 14.2,
        z: 7.5,
        action: 'inn',
        healPct: 1.0,
        chime: true,
        lore: 'Warm hearths and sunlit linens welcome weary time-travelers. Party fully rested!',
      },
      {
        id: 'lm_zp_shop',
        label: 'Lindblum Apothecary',
        x: 14.2,
        z: -5.8,
        action: 'shop',
        lore: 'Jars of emerald Dew, Hi-Potions, and Phoenix Downs gleam under the striped canvas awning.',
      },
      {
        id: 'lm_zp_cathedral',
        label: 'Grand Cathedral Portico',
        x: 0.0,
        z: -15.4,
        healPct: 0.5,
        chime: true,
        lore: 'Fluted marble columns rise beneath the golden dome of the Sevenfold Cathedral, guarding the Chrono-Gate.',
      },
    ],
    exits: [
      { id: 'exit_zp_epoch', to: 'epoch_deck', label: 'Board Epoch-Invincible', x: -24.5, z: -0.5 },
      { id: 'exit_zp_mist', to: 'mist_village', era: '600', label: 'Chrono-Gate → 600 AD', x: 0.0, z: -20.8 },
    ],
    destructibles: [
      // Support-graph wooden supply crate pyramid (smash bottom crate -> upper collapses!)
      { id: 'zp_cr_a', kind: 'crate', x: -6.4, y: 0.45, z: 7.4, sx: 0.9, sy: 0.9, sz: 0.9, supports: [], rewardGil: 25 },
      { id: 'zp_cr_b', kind: 'crate', x: -7.4, y: 0.45, z: 7.4, sx: 0.9, sy: 0.9, sz: 0.9, supports: [], rewardGil: 25 },
      { id: 'zp_cr_top', kind: 'crate', x: -6.9, y: 1.35, z: 7.4, sx: 0.85, sy: 0.85, sz: 0.85, supports: ['zp_cr_a', 'zp_cr_b'], rewardGil: 45 },
      // Second single-support cracked marble column stack (1 hit triggers immediate collapse!)
      { id: 'zp_st_base', kind: 'stone', x: 6.8, y: 0.52, z: 7.6, sx: 0.95, sy: 1.05, sz: 0.95, supports: [], rewardGil: 30 },
      { id: 'zp_st_top', kind: 'stone', x: 6.8, y: 1.56, z: 7.6, sx: 0.82, sy: 1.02, sz: 0.82, supports: ['zp_st_base'], rewardGil: 55 },
    ],
    // CC-BY-4.0 NVIDIA SimReady static PBR showcase props (uncompressed glTF 2.0)
    simreadyProps: [
      { id: 'decor_candle', x: -3.8, y: 0, z: -5.8, yaw: 0.0, targetH: 0.64 },
      { id: 'decor_candle', x: 3.8, y: 0, z: -5.8, yaw: 0.8, targetH: 0.64 },
      { id: 'decor_candle', x: -4.8, y: 0, z: 12.6, yaw: 0.4, targetH: 0.64 },
      { id: 'decor_candle', x: 4.8, y: 0, z: 12.6, yaw: -0.4, targetH: 0.64 },
      { id: 'wood_table', x: -9.6, y: 0, z: 2.2, yaw: 0.35, targetH: 0.78 },
      { id: 'decor_candle', x: -9.6, y: 0.78, z: 2.2, yaw: 0.2, targetH: 0.42 },
      { id: 'altar_candles', x: -9.35, y: 0.78, z: 2.3, yaw: 0.6, targetH: 0.36 },
      { id: 'wood_table', x: 9.6, y: 0, z: 2.2, yaw: -0.35, targetH: 0.78 },
      { id: 'decor_candle', x: 9.6, y: 0.78, z: 2.2, yaw: -0.2, targetH: 0.42 },
      { id: 'altar_candles', x: 9.35, y: 0.78, z: 2.3, yaw: -0.6, targetH: 0.36 },
      { id: 'wood_urn', x: -9.2, y: 0, z: 4.4, yaw: 0.6, targetH: 0.58 },
      { id: 'wood_urn', x: -8.5, y: 0, z: 3.8, yaw: 1.9, targetH: 0.44 },
      { id: 'wood_urn', x: 9.3, y: 0, z: 4.4, yaw: -0.8, targetH: 0.56 },
      { id: 'pallet_wood', x: -10.4, y: 0, z: 6.4, yaw: -0.22, targetH: 0.18 },
      { id: 'pallet_wood', x: 10.4, y: 0, z: 6.2, yaw: 0.28, targetH: 0.18 },
      { id: 'crate_plywood', x: 10.4, y: 0.18, z: 6.2, yaw: 0.28, targetH: 0.82 },
    ],
    encounterId: 'zeal_sentinels',
    enemyActor: 'sentinel',
    enemyPos: [12.4, -12.5],
    enemyPatrol: [
      [12.4, -12.5],
      [11.8, 1.5],
      [6.4, 15.6],
      [6.0, -13.8],
    ],
  },

  epoch_deck: {
    id: 'epoch_deck',
    name: 'Epoch-Invincible Deck',
    subtitle: '1000 AD · Brass Sky-Galley Above the Clouds',
    eraId: '1000',
    chapterId: 'ch2',
    bgUrl: './assets/ca-bg-1000.jpg',
    musicMode: 'sky',
    fixedCamera: null,
    groundStyle: 'deck',
    weather: 'wind',
    skyMode: 'sky_sea',
    walkBounds: { xMin: -6.4, xMax: 6.4, zMin: -17.5, zMax: 16.5 },
    spawn: [0.0, 7.2],
    obstacles: [
      { x: 0.0, z: -8.5, r: 1.0 },
      { x: 0.0, z: 1.5, r: 1.0 },
      { x: -5.8, z: -14.2, r: 1.2 },
      { x: 5.8, z: -14.2, r: 1.2 },
    ],
    ambientLore: 'Canvas sails groan against high-altitude wind while brass chronometers tick backward over the horizon.',
    npcs: [
      {
        id: 'garnet',
        actorId: 'garnet',
        name: 'Garnet-Locke',
        role: 'Sky-Pirate Time Thief',
        x: 3.4,
        z: -9.5,
        speed: 2.1,
        patrol: [
          [3.4, -9.5],
          [-3.4, -9.5],
          [-3.6, -1.5],
          [3.6, -1.5],
        ],
        color: '#34d399',
        cloak: [0.10, 0.44, 0.36],
        cutsceneId: 'sq_skies_start',
        lines: [
          'Five old wonders are hiding between the thunderheads. Chart ’em all before the wind forgets where north is.',
          'Take the helm when you want the open Sky-Sea!',
        ],
      },
      {
        id: 'melchior',
        actorId: 'melchior',
        name: 'Melchior-Cid',
        role: 'Elder Smith & Airship Engineer',
        x: -3.8,
        z: 3.2,
        speed: 1.7,
        patrol: [
          [-3.8, 3.2],
          [-3.8, 10.2],
          [3.8, 10.2],
          [3.8, 3.2],
        ],
        color: '#fbbf24',
        cloak: [0.58, 0.36, 0.14],
        cutsceneId: 'sq_trigger_start',
        lines: [
          'A Gunblade is not a sword that shoots, Cael — it is a question asked inside steel.',
          'Let me re-temper your firing pin with memory-brass.',
        ],
      },
    ],
    chests: [
      {
        id: 'chest_ed_corsair',
        kind: 'chest',
        label: 'Sky-Corsair Locker',
        x: -4.8,
        z: -11.5,
        reward: { spell: 'thundara', amount: 10, gp: 150 },
      },
      {
        id: 'chest_ed_sextant',
        kind: 'chest',
        label: 'Aether Sextant Case',
        x: 4.8,
        z: 11.4,
        reward: { sphereLevels: 2, wxp: 75 },
      },
    ],
    drawPoints: [
      {
        id: 'draw_ed_thundara',
        kind: 'draw',
        label: 'Draw Point: Thundara',
        x: 4.6,
        z: -3.8,
        spell: 'thundara',
        amount: 12,
      },
    ],
    landmarks: [
      {
        id: 'lm_ed_helm',
        label: 'Epoch Chrono-Helm',
        x: 0.0,
        z: -12.6,
        lore: 'Twin brass wheels steer both wind and century across the glowing cloud-sea.',
      },
      {
        id: 'lm_ed_foremast',
        label: 'Mainsail Rigging',
        x: -2.2,
        z: 5.5,
        lore: 'Canvas billows taut as the ship glides above the endless golden horizon.',
      },
    ],
    exits: [
      { id: 'exit_ed_sky', to: 'sky_map', kind: 'sky', label: 'Take Helm → Sky-Sea Overworld', x: 0.0, z: -15.5 },
      { id: 'exit_ed_zeal', to: 'zeal_plaza', label: 'Disembark → Zeal Plaza', x: 0.0, z: 13.5 },
    ],
  },

  mist_village: {
    id: 'mist_village',
    name: 'Mist Village',
    subtitle: '600 AD · Quiet Town Beneath the Silver Fog',
    eraId: '600',
    chapterId: 'ch3',
    bgUrl: './assets/ca-bg-600.jpg',
    musicMode: 'mist',
    fixedCamera: null,
    groundStyle: 'mist',
    weather: 'rain',
    skyMode: 'pano',
    walkBounds: { xMin: -26.0, xMax: 26.0, zMin: -24.5, zMax: 24.5 },
    spawn: [0.0, 9.5],
    obstacles: [
      // Canal water barriers outside central arched stone bridge (|x| > 4.2 along z = -1.5)
      { x: -7.2, z: -1.5, r: 2.4 }, { x: -12.4, z: -1.5, r: 2.4 }, { x: -17.6, z: -1.5, r: 2.4 }, { x: -22.6, z: -1.5, r: 2.4 },
      { x: 7.2, z: -1.5, r: 2.4 }, { x: 12.4, z: -1.5, r: 2.4 }, { x: 17.6, z: -1.5, r: 2.4 }, { x: 22.6, z: -1.5, r: 2.4 },
      // East & West 2-story half-timbered houses & clocktower
      { x: -15.5, z: 7.8, r: 3.1 }, { x: 15.5, z: 7.8, r: 3.1 },
      { x: -15.5, z: -11.8, r: 3.1 }, { x: 15.5, z: -11.8, r: 3.1 },
      { x: -17.5, z: 16.5, r: 3.0 }, { x: 17.5, z: 16.5, r: 3.0 },
      { x: 8.6, z: -17.8, r: 2.8 },
    ],
    ambientLore: 'The lamps burn low and every house has an extra chair nobody remembers setting out.',
    npcs: [
      {
        id: 'mog',
        actorId: 'mog',
        name: 'MOG-IX',
        role: 'Dimensional Mail-Moogle',
        x: -6.5,
        z: 5.5,
        speed: 2.0,
        patrol: [
          [-6.5, 5.5],
          [-2.0, 5.5],
          [-2.0, 12.2],
          [-8.2, 11.8],
        ],
        color: '#f472b6',
        cloak: [0.92, 0.88, 0.94],
        cutsceneId: 'sq_letter_start',
        lines: [
          'Kupo... this envelope smells of pine rain and 400 years of waiting.',
          'It belongs to a mother who forgot she ever had a son.',
        ],
      },
      {
        id: 'melchior',
        actorId: 'melchior',
        name: 'Melchior-Cid',
        role: 'Elder Smith & Airship Engineer',
        x: 6.2,
        z: 6.4,
        speed: 1.7,
        patrol: [
          [6.2, 6.4],
          [1.8, -5.2],
          [7.4, -7.8],
          [8.6, 5.8],
        ],
        color: '#fbbf24',
        cloak: [0.58, 0.36, 0.14],
        cutsceneId: 'npc_melchior_greet',
        lines: [
          'They smile as if grief were a bad dream they finally learned to sleep past.',
          'Is mercy really just forgetting the shape of the person you lost?',
        ],
      },
    ],
    chests: [
      {
        id: 'chest_mv_reliquary',
        kind: 'chest',
        label: 'Mossbound Reliquary',
        x: -16.2,
        z: -6.8,
        reward: { sphereLevels: 2, spell: 'curaga', amount: 10 },
      },
      {
        id: 'chest_mv_satchel',
        kind: 'chest',
        label: 'Bellringer’s Satchel',
        x: 16.0,
        z: 13.8,
        reward: { materia: 'hp_absorb', gp: 140 },
      },
    ],
    drawPoints: [
      {
        id: 'draw_mv_curaga',
        kind: 'draw',
        label: 'Draw Point: Curaga',
        x: -7.5,
        z: -13.5,
        spell: 'curaga',
        amount: 14,
      },
    ],
    landmarks: [
      {
        id: 'lm_mv_bridge',
        label: 'Weeping Canal Bridge',
        x: 0.0,
        z: -1.5,
        lore: 'Raindrops dimple the dark mirror of the canal beneath the arched stone bridge.',
      },
      {
        id: 'lm_mv_inn',
        label: 'Lantern-Rest Inn',
        x: -11.4,
        z: 7.8,
        action: 'inn',
        healPct: 1.0,
        chime: true,
        lore: 'A quiet timber inn overlooking the canal. Warm cider and rest restore the party completely.',
      },
      {
        id: 'lm_mv_shop',
        label: 'Mist Apothecary',
        x: 11.4,
        z: 7.8,
        action: 'shop',
        lore: 'Dry herbs and glowing Remedies are neatly boxed inside the rain-streaked shop window.',
      },
      {
        id: 'lm_mv_clocktower',
        label: 'Silver Clocktower',
        x: 8.6,
        z: -14.2,
        lore: 'Its towering Gothic spire and amber clock face tick four centuries behind Zeal.',
        healPct: 0.30,
        chime: true,
      },
    ],
    exits: [
      { id: 'exit_mv_esper', to: 'esper_sanctuary', label: 'Cross Bridge → Esper Sanctuary', x: 0.0, z: -21.5 },
      { id: 'exit_mv_sky', to: 'sky_map', kind: 'sky', label: 'Return to Epoch-Invincible', x: -20.5, z: 18.5 },
    ],
    destructibles: [
      { id: 'mv_cr_base', kind: 'crate', x: 8.6, y: 0.45, z: 9.8, sx: 0.9, sy: 0.9, sz: 0.9, supports: [], rewardGil: 25 },
      { id: 'mv_cr_top', kind: 'crate', x: 8.6, y: 1.35, z: 9.8, sx: 0.82, sy: 0.82, sz: 0.82, supports: ['mv_cr_base'], rewardGil: 50 },
    ],
    simreadyProps: [
      { id: 'decor_candle', x: -3.0, y: 0, z: 2.2, yaw: 0.0, targetH: 0.62 },
      { id: 'decor_candle', x: 3.0, y: 0, z: 2.2, yaw: 1.1, targetH: 0.62 },
      { id: 'wood_table', x: -9.8, y: 0, z: 6.4, yaw: 0.3, targetH: 0.74 },
      { id: 'decor_candle', x: -9.8, y: 0.74, z: 6.4, yaw: 0.4, targetH: 0.38 },
      { id: 'altar_candles', x: -9.5, y: 0.74, z: 6.3, yaw: 0.2, targetH: 0.34 },
      { id: 'wood_urn', x: -8.8, y: 0, z: 8.2, yaw: 0.5, targetH: 0.54 },
      { id: 'wood_urn', x: 8.8, y: 0, z: 8.2, yaw: -0.7, targetH: 0.54 },
      { id: 'pallet_wood', x: 8.6, y: 0, z: 9.8, yaw: 0.14, targetH: 0.18 },
    ],
    encounterId: 'mist_magitek',
    enemyActor: 'wraith',
    enemyPos: [7.8, -8.2],
    enemyPatrol: [
      [7.8, -8.2],
      [0.0, -7.2],
      [-7.2, -9.2],
      [0.0, -13.8],
    ],
  },

  esper_sanctuary: {
    id: 'esper_sanctuary',
    name: 'Esper Sanctuary',
    subtitle: '600 AD · Sunken Cathedral of Borrowed Light',
    eraId: '600',
    chapterId: 'ch4',
    bgUrl: './assets/ca-bg-600.jpg',
    musicMode: 'mist',
    fixedCamera: null,
    groundStyle: 'cathedral',
    weather: 'pyreflies',
    skyMode: 'pano',
    walkBounds: { xMin: -18.5, xMax: 18.5, zMin: -20.0, zMax: 19.0 },
    spawn: [0.0, 9.5],
    obstacles: [
      { x: 0.0, z: -4.0, r: 2.4 },
      { x: -11.5, z: -4.0, r: 1.5 },
      { x: 11.5, z: -4.0, r: 1.5 },
    ],
    ambientLore: 'Stained glass casts constellations of dead civilizations across crystal water.',
    npcs: [
      {
        id: 'mog',
        actorId: 'mog',
        name: 'MOG-IX',
        role: 'Dimensional Mail-Moogle',
        x: 6.2,
        z: 3.4,
        speed: 1.9,
        patrol: [
          [6.2, 3.4],
          [6.2, -8.8],
          [-6.2, -8.8],
          [-6.2, 3.4],
        ],
        color: '#facc15',
        cloak: [0.92, 0.88, 0.94],
        cutsceneId: 'ch4_esper_revelation',
        lines: [
          'The Espers aren’t gods — they’re the part of a world that refused to dissolve.',
          'When you stop counting how long you have left, the stars get louder.',
        ],
      },
    ],
    chests: [
      {
        id: 'chest_es_fayth_urn',
        kind: 'chest',
        label: 'Crystalline Fayth Urn',
        x: -14.8,
        z: 8.2,
        reward: { esper: 'shiva', sphereLevels: 2, wxp: 90 },
      },
      {
        id: 'chest_es_choir_scroll',
        kind: 'chest',
        label: 'Eidolon Choir Scroll',
        x: 14.8,
        z: 8.6,
        reward: { spell: 'blizzara', amount: 12, spell2: 'flare', amount2: 6 },
      },
    ],
    drawPoints: [
      {
        id: 'draw_es_blizzara',
        kind: 'draw',
        label: 'Draw Point: Blizzara',
        x: -12.6,
        z: -11.4,
        spell: 'blizzara',
        amount: 14,
      },
    ],
    landmarks: [
      {
        id: 'lm_es_choir',
        label: 'Stained-Glass Choir Altar',
        x: 0.0,
        z: -0.6,
        lore: 'Rose, azure, and amber light ripples over shallow crystal water where ancient songs sleep.',
        healPct: 0.50,
        chime: true,
      },
      {
        id: 'lm_es_obelisk',
        label: 'Singing Fayth Obelisk',
        x: 11.4,
        z: -11.2,
        lore: 'Warm resonance hums through the stone, carrying echoes of worlds that chose to endure.',
      },
    ],
    exits: [
      { id: 'exit_es_midgar', to: 'midgar_slums', era: '1999', label: 'Chrono-Rift → 1999 AD', x: 0.0, z: -18.0 },
      { id: 'exit_es_mist', to: 'mist_village', label: 'Leave Cathedral', x: 0.0, z: 17.5 },
    ],
    simreadyProps: [
      { id: 'decor_candle', x: -3.6, y: 0, z: -6.5, yaw: 0.0, targetH: 0.68 },
      { id: 'decor_candle', x: 3.6, y: 0, z: -6.5, yaw: 1.2, targetH: 0.68 },
      { id: 'altar_candles', x: -2.4, y: 0, z: -9.2, yaw: 0.3, targetH: 0.44 },
      { id: 'altar_candles', x: 2.4, y: 0, z: -9.2, yaw: -0.3, targetH: 0.44 },
      { id: 'wood_urn', x: -5.4, y: 0, z: 2.0, yaw: 0.4, targetH: 0.56 },
      { id: 'wood_urn', x: 5.4, y: 0, z: 2.0, yaw: -0.4, targetH: 0.56 },
    ],
    encounterId: 'mist_magitek',
    enemyActor: 'magitek',
    enemyPos: [-9.2, -5.8],
    enemyPatrol: [
      [-9.2, -5.8],
      [-9.2, 6.2],
      [8.8, 6.2],
      [8.8, -10.5],
    ],
  },

  midgar_slums: {
    id: 'midgar_slums',
    name: 'Midgar-Balamb Slums',
    subtitle: '1999 AD · Sector VII Under the Iron Sky',
    eraId: '1999',
    chapterId: 'ch5',
    bgUrl: './assets/ca-bg-1999.jpg',
    musicMode: 'magitek',
    fixedCamera: null,
    groundStyle: 'slums',
    weather: 'embers',
    skyMode: 'pano',
    walkBounds: { xMin: -27.0, xMax: 27.0, zMin: -25.0, zMax: 25.0 },
    spawn: [0.0, 9.8],
    obstacles: [
      { x: -15.8, z: 2.5, r: 3.1 },
      { x: 15.8, z: 2.5, r: 3.1 },
      { x: -15.8, z: -11.5, r: 3.2 },
      { x: 15.8, z: -11.5, r: 3.2 },
      { x: -16.2, z: 15.2, r: 3.0 },
      { x: 16.2, z: 15.2, r: 3.0 },
    ],
    ambientLore: 'Rust glows green beneath dripping pipes while laughter rises stubbornly from scrap-metal doorways.',
    npcs: [
      {
        id: 'melchior',
        actorId: 'melchior',
        name: 'Melchior-Cid',
        role: 'Elder Smith & Airship Engineer',
        x: -7.2,
        z: 2.2,
        speed: 1.8,
        patrol: [
          [-7.2, 2.2],
          [-7.2, -6.5],
          [-2.0, -6.5],
          [-2.5, 4.2],
        ],
        color: '#fbbf24',
        cloak: [0.58, 0.36, 0.14],
        cutsceneId: 'ch5_midgar_descent',
        lines: [
          'Every gear in this furnace turns on someone’s unlived tomorrow.',
          'I built the first valve thinking it would keep children warm. Forgive an old fool.',
        ],
      },
      {
        id: 'garnet',
        actorId: 'garnet',
        name: 'Garnet-Locke',
        role: 'Sky-Pirate Time Thief',
        x: 7.4,
        z: 4.5,
        speed: 2.2,
        patrol: [
          [7.4, 4.5],
          [7.4, -4.5],
          [2.4, -4.5],
          [3.2, 8.8],
        ],
        color: '#34d399',
        cloak: [0.10, 0.44, 0.36],
        cutsceneId: 'sq_furnace_start',
        lines: [
          'The kids under Plate 7 painted chalk stars on the ceiling so they wouldn’t forget what sky means.',
          'Help me bring them real lamplight before Core 0 blows.',
        ],
      },
    ],
    chests: [
      {
        id: 'chest_ms_scrapplate',
        kind: 'chest',
        label: 'Scrapplate Stash',
        x: -16.8,
        z: -5.2,
        reward: { materia: 'swift_cast', sphereLevels: 2, gp: 180 },
      },
      {
        id: 'chest_ms_lantern_pack',
        kind: 'chest',
        label: 'Lantern-Mender’s Pack',
        x: 16.8,
        z: 10.6,
        reward: { spell: 'fulllife', amount: 8, wxp: 110 },
      },
    ],
    drawPoints: [
      {
        id: 'draw_ms_flare',
        kind: 'draw',
        label: 'Draw Point: Flare',
        x: 4.2,
        z: -11.5,
        spell: 'flare',
        amount: 14,
      },
    ],
    landmarks: [
      {
        id: 'lm_ms_chalk',
        label: 'Chalk-Star Wall',
        x: -9.8,
        z: 10.2,
        lore: 'Children sketched crooked constellations on rusted steel so nobody beneath Plate 7 forgets the sky.',
      },
      {
        id: 'lm_ms_forge',
        label: 'Sector VII Scrap-Forge',
        x: -11.8,
        z: 2.5,
        action: 'forge',
        lore: 'Sparks cascade over riveted iron plates. Upgrade gear with scavenged Mako cores and brass.',
      },
      {
        id: 'lm_ms_inn',
        label: 'Seventh Heaven Shelter',
        x: 11.8,
        z: 2.5,
        action: 'inn',
        healPct: 1.0,
        chime: true,
        lore: 'Beneath warm string lights, exhausted sector workers share hot soup and old songs.',
      },
      {
        id: 'lm_ms_shop',
        label: 'Junkshop Counter',
        x: 11.8,
        z: -11.5,
        action: 'shop',
        lore: 'A cobbled-together merchant awning stacked with Ethers, Remedies, and Magitek batteries.',
      },
      {
        id: 'lm_ms_drain',
        label: 'Mako Sluice Trench',
        x: 10.0,
        z: -3.2,
        lore: 'Liquid emerald Lifestream pulses steadily through riveted drainage grates toward Core 0.',
      },
    ],
    exits: [
      { id: 'exit_ms_core', to: 'mako_core', label: 'Enter Reactor Core 0', x: 0.0, z: -22.2 },
      { id: 'exit_ms_sky', to: 'sky_map', kind: 'sky', label: 'Ascend to Epoch-Invincible', x: -21.5, z: 19.5 },
    ],
    destructibles: [
      { id: 'ms_mk_a', kind: 'mako', x: -4.4, y: 0.5, z: 8.4, sx: 0.9, sy: 1.0, sz: 0.9, supports: [], rewardGil: 40 },
      { id: 'ms_mk_top', kind: 'mako', x: -4.4, y: 1.48, z: 8.4, sx: 0.78, sy: 0.9, sz: 0.78, supports: ['ms_mk_a'], rewardGil: 65 },
      { id: 'ms_cr_b', kind: 'crate', x: 5.8, y: 0.45, z: 6.2, sx: 0.9, sy: 0.9, sz: 0.9, supports: [], rewardGil: 30 },
    ],
    simreadyProps: [
      { id: 'metal_barrier', x: -8.6, y: 0, z: 0.2, yaw: 0.0, targetH: 1.08 },
      { id: 'metal_barrier', x: -5.2, y: 0, z: 0.2, yaw: 0.0, targetH: 1.08 },
      { id: 'metal_barrier', x: 5.2, y: 0, z: 0.2, yaw: 0.0, targetH: 1.08 },
      { id: 'metal_barrier', x: 8.6, y: 0, z: 0.2, yaw: 0.0, targetH: 1.08 },
      { id: 'hvac_duct', x: -9.2, y: 0, z: -5.8, yaw: 0.12, targetH: 1.85, tint: [0.64, 0.70, 0.76] },
      { id: 'hvac_duct', x: 9.2, y: 0, z: -5.8, yaw: -0.12, targetH: 1.85, tint: [0.64, 0.70, 0.76] },
      { id: 'steel_table', x: -9.2, y: 0, z: 5.0, yaw: 0.4, targetH: 0.92, tint: [0.64, 0.70, 0.76] },
      { id: 'steel_table', x: 9.2, y: 0, z: 6.6, yaw: -0.4, targetH: 0.92, tint: [0.64, 0.70, 0.76] },
      { id: 'pallet_wood', x: 8.6, y: 0, z: 8.4, yaw: -0.2, targetH: 0.18 },
      { id: 'crate_plywood', x: 8.6, y: 0.18, z: 8.4, yaw: -0.2, targetH: 0.86 },
      { id: 'steel_beam', x: -10.2, y: 0, z: -2.2, yaw: 1.57, targetH: 2.35, tint: [0.62, 0.68, 0.74] },
      { id: 'steel_beam', x: 10.2, y: 0, z: -2.2, yaw: -1.57, targetH: 2.35, tint: [0.62, 0.68, 0.74] },
    ],
    encounterId: 'reactor_guard',
    enemyActor: 'magitek',
    enemyPos: [10.6, -7.2],
    enemyPatrol: [
      [10.6, -7.2],
      [2.2, -13.5],
      [-8.5, -13.5],
      [6.8, 1.5],
    ],
  },

  mako_core: {
    id: 'mako_core',
    name: 'Mako Reactor Core 0',
    subtitle: '1999 AD · Heart of the Singing Lifestream',
    eraId: '1999',
    chapterId: 'ch5',
    bgUrl: './assets/ca-bg-1999.jpg',
    musicMode: 'magitek',
    fixedCamera: null,
    groundStyle: 'reactor',
    weather: 'embers',
    skyMode: 'pano',
    walkBounds: { xMin: -16.5, xMax: 16.5, zMin: -18.5, zMax: 18.5 },
    spawn: [0.0, 10.5],
    obstacles: [
      { x: 0.0, z: -1.0, r: 4.2 },
    ],
    ambientLore: 'Emerald light pulses like a feverish heartbeat behind thick rivets and cracked glass.',
    npcs: [
      {
        id: 'mog',
        actorId: 'mog',
        name: 'MOG-IX',
        role: 'Dimensional Mail-Moogle',
        x: -7.6,
        z: 5.5,
        speed: 2.0,
        patrol: [
          [-7.6, 5.5],
          [-7.6, -6.5],
          [7.6, -6.5],
          [7.6, 5.5],
        ],
        color: '#f472b6',
        cloak: [0.92, 0.88, 0.94],
        cutsceneId: 'npc_mog_hint',
        lines: [
          'Kupo! Siphon both Draw Points — Lavos-Sin hits hard, and its wings seal its worst tricks!',
          'Break the Chrono Wing first if your CTB turns get squeezed!',
        ],
      },
    ],
    chests: [
      {
        id: 'chest_mc_override_vault',
        kind: 'chest',
        label: 'Core-0 Override Vault',
        x: -13.2,
        z: -2.4,
        reward: { materia: 'ultima', sphereLevels: 3, wxp: 130 },
      },
      {
        id: 'chest_mc_capacitor',
        kind: 'chest',
        label: 'Turbine Capacitor',
        x: 13.2,
        z: 5.4,
        reward: { spell: 'fulllife', amount: 10, gp: 220 },
      },
    ],
    drawPoints: [
      {
        id: 'draw_mc_ultima',
        kind: 'draw',
        label: 'Draw Point: Ultima',
        x: -11.2,
        z: -11.6,
        spell: 'ultima',
        amount: 14,
      },
      {
        id: 'draw_mc_flare',
        kind: 'draw',
        label: 'Draw Point: Flare',
        x: 11.2,
        z: -11.6,
        spell: 'flare',
        amount: 16,
      },
    ],
    landmarks: [
      {
        id: 'lm_mc_gauge',
        label: 'Mako Pressure Gauge',
        x: 0.0,
        z: 4.8,
        lore: 'The needle trembles deep in crimson — Core 0 is siphoning the planet’s oldest memories.',
      },
      {
        id: 'lm_mc_turbine',
        label: 'Overdrive Turbine Ring',
        x: -11.0,
        z: 4.8,
        lore: 'Colossal brass teeth turn relentlessly, humming in harmony with the emerald pit.',
      },
    ],
    exits: [
      { id: 'exit_mc_farplane', to: 'farplane_steps', era: 'inf', label: 'Temporal Rift → ∞ AD Farplane', x: 0.0, z: -16.8 },
      { id: 'exit_mc_slums', to: 'midgar_slums', label: 'Back to Sector VII', x: 0.0, z: 16.8 },
    ],
    simreadyProps: [
      { id: 'metal_barrier', x: -5.2, y: 0, z: 4.2, yaw: 0.0, targetH: 1.08 },
      { id: 'metal_barrier', x: 5.2, y: 0, z: 4.2, yaw: 0.0, targetH: 1.08 },
      { id: 'hvac_duct', x: -8.2, y: 0, z: -4.5, yaw: 0.08, targetH: 1.9, tint: [0.64, 0.70, 0.76] },
      { id: 'hvac_duct', x: 8.2, y: 0, z: -4.5, yaw: -0.08, targetH: 1.9, tint: [0.64, 0.70, 0.76] },
      { id: 'steel_table', x: -7.5, y: 0, z: 5.5, yaw: 0.35, targetH: 0.92, tint: [0.64, 0.70, 0.76] },
      { id: 'steel_beam', x: -9.4, y: 0, z: 1.5, yaw: 1.57, targetH: 2.45, tint: [0.58, 0.70, 0.74] },
      { id: 'steel_beam', x: 9.4, y: 0, z: 1.5, yaw: -1.57, targetH: 2.45, tint: [0.58, 0.70, 0.74] },
    ],
    encounterId: 'reactor_guard',
    enemyActor: 'sentinel',
    enemyPos: [8.8, -8.8],
    enemyPatrol: [
      [8.8, -8.8],
      [8.8, 7.2],
      [-8.8, 7.2],
      [-8.8, -8.8],
    ],
  },

  farplane_steps: {
    id: 'farplane_steps',
    name: 'Farplane Steps',
    subtitle: '∞ AD · Stairway of Drifting Pyreflies',
    eraId: 'inf',
    chapterId: 'ch6',
    bgUrl: './assets/ca-bg-inf.jpg',
    musicMode: 'farplane',
    fixedCamera: null,
    groundStyle: 'farplane',
    weather: 'pyreflies',
    skyMode: 'pano',
    walkBounds: { xMin: -18.5, xMax: 18.5, zMin: -21.0, zMax: 19.0 },
    spawn: [0.0, 10.0],
    obstacles: [
      { x: -10.5, z: -6.5, r: 1.8 },
      { x: 10.5, z: -6.5, r: 1.8 },
      { x: -10.5, z: 4.5, r: 1.8 },
      { x: 10.5, z: 4.5, r: 1.8 },
    ],
    ambientLore: 'Every lost moment rises as golden dust, refusing to sink quietly into the dark.',
    npcs: [
      {
        id: 'melchior',
        actorId: 'melchior',
        name: 'Melchior-Cid',
        role: 'Elder Smith & Airship Engineer',
        x: -6.6,
        z: 1.5,
        speed: 1.7,
        patrol: [
          [-6.6, 1.5],
          [-6.6, -11.0],
          [-3.2, -13.5],
          [-3.2, 6.2],
        ],
        color: '#f472b6',
        cloak: [0.58, 0.36, 0.14],
        cutsceneId: 'ch6_farplane_vigil',
        lines: [
          'If we win, the pain comes back with the morning. We want it anyway.',
          'Steady your Gunblade when the steps end, Cael.',
        ],
      },
      {
        id: 'mog',
        actorId: 'mog',
        name: 'MOG-IX',
        role: 'Dimensional Mail-Moogle',
        x: 6.6,
        z: 2.2,
        speed: 2.0,
        patrol: [
          [6.6, 2.2],
          [6.6, -10.5],
          [3.2, -12.8],
          [3.2, 6.5],
        ],
        color: '#facc15',
        cloak: [0.92, 0.88, 0.94],
        cutsceneId: 'ch6_farplane_vigil',
        lines: [
          'Kupo! Even if this era forgets, we delivered every last letter!',
          'Good thing we brought four friends and a very loud airship.',
        ],
      },
    ],
    chests: [
      {
        id: 'chest_fp_first_dawn',
        kind: 'chest',
        label: 'Echo of the First Dawn',
        x: -14.8,
        z: -1.5,
        reward: { sphereLevels: 3, healFull: true, limit: 100 },
      },
      {
        id: 'chest_fp_requiem',
        kind: 'chest',
        label: 'Astral Requiem Shard',
        x: 14.8,
        z: 9.8,
        reward: { esper: 'bahamut', spell: 'ultima', amount: 12 },
      },
    ],
    drawPoints: [
      {
        id: 'draw_fp_ultima',
        kind: 'draw',
        label: 'Draw Point: Ultima',
        x: 13.8,
        z: -12.5,
        spell: 'ultima',
        amount: 18,
      },
    ],
    landmarks: [
      {
        id: 'lm_fp_basin',
        label: 'Pyrefly Memory Basin',
        x: 0.0,
        z: -2.0,
        lore: 'Golden spirits swirl over mirror obsidian, restoring the party’s resolve before the final altar.',
        healPct: 1.0,
        chime: true,
      },
      {
        id: 'lm_fp_monolith',
        label: 'Drifting Chronolith',
        x: -13.5,
        z: -12.5,
        lore: 'A suspended slab of Zeal limestone etched with four colliding centuries.',
      },
    ],
    exits: [
      { id: 'exit_fp_altar', to: 'end_of_time', label: 'Enter Altar of Lavos-Sin', x: 0.0, z: -19.0 },
      { id: 'exit_fp_sky', to: 'sky_map', kind: 'sky', label: 'Return to Sky-Sea', x: -9.5, z: 13.5 },
    ],
    simreadyProps: [
      { id: 'decor_candle', x: -4.2, y: 0, z: 2.0, yaw: 0.0, targetH: 0.70 },
      { id: 'decor_candle', x: 4.2, y: 0, z: 2.0, yaw: 1.4, targetH: 0.70 },
      { id: 'altar_candles', x: -3.2, y: 0, z: -2.2, yaw: 0.4, targetH: 0.46 },
      { id: 'altar_candles', x: 3.2, y: 0, z: -2.2, yaw: -0.4, targetH: 0.46 },
    ],
    encounterId: 'lavos_sin_boss',
    enemyActor: 'wraith',
    enemyPos: [0.0, -9.8],
    enemyPatrol: [
      [0.0, -9.8],
      [7.8, -11.5],
      [0.0, -14.2],
      [-7.8, -11.5],
    ],
  },

  end_of_time: {
    id: 'end_of_time',
    name: 'Altar of Lavos-Sin',
    subtitle: '∞ AD · Where Eras Fracture and Begin Again',
    eraId: 'inf',
    chapterId: 'ch6',
    bgUrl: './assets/ca-bg-inf.jpg',
    musicMode: 'ruin',
    fixedCamera: null,
    groundStyle: 'altar',
    weather: 'pyreflies',
    skyMode: 'pano',
    walkBounds: { xMin: -18.5, xMax: 18.5, zMin: -18.5, zMax: 18.5 },
    spawn: [0.0, 10.5],
    obstacles: [],
    ambientLore: 'The Hollow Architect waits with folded wings — offering peace to every tired heart, at the price of tomorrow.',
    npcs: [],
    chests: [],
    drawPoints: [],
    landmarks: [
      {
        id: 'lm_eot_dial',
        label: 'Broken Sundial Ring',
        x: -10.5,
        z: 4.5,
        lore: 'Its gnomon cast a shadow across every era simultaneously before shattering.',
      },
      {
        id: 'lm_eot_ember',
        label: 'Last Dawn Spark',
        x: 10.5,
        z: 4.5,
        lore: 'Even at the End of Time, one warm light refuses to forget tomorrow.',
        healPct: 1.0,
        chime: true,
      },
    ],
    exits: [
      { id: 'exit_eot_steps', to: 'farplane_steps', label: 'Step Back to Farplane', x: 0.0, z: 16.8 },
    ],
    encounterId: 'lavos_sin_boss',
    enemyActor: 'lavos',
    enemyPos: [0.0, -9.0],
    enemyPatrol: [
      [0.0, -9.0],
      [4.5, -9.5],
      [0.0, -10.5],
      [-4.5, -9.5],
    ],
  },
});

// ---------------------------------------------------------------------------
// Living 3D Zone Prop Generator (35–65 animated architectural & wildlife props)
// ---------------------------------------------------------------------------

export function getZoneProps(zoneId) {
  const props = [];
  const push = (p) => props.push(p);

  if (zoneId === 'zeal_plaza') {
    // Grand radial colonnade flanking the sunlit terrace
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + Math.PI / 12;
      const x = Math.sin(a) * 19.6;
      const z = Math.cos(a) * 19.6;
      if (Math.abs(x) < 4.5 && z < -15) continue;
      if (Math.abs(z + 2.0) < 4.2 && x < -15) continue;
      push({ id: `zp_pil_${i}`, kind: 'pillar', x, y: 0, z, yaw: a, scale: 1.08, radius: 1.1, height: 5.8 });
    }
    // North Chrono-Gate Arch & West Epoch Arch
    push({ id: 'zp_arch_n', kind: 'arch', x: 0, y: 0, z: -18.8, yaw: 0, scale: 1.15, radius: 3.6, height: 6.2 });
    push({ id: 'zp_arch_w', kind: 'arch', x: -18.8, y: 0, z: -2.0, yaw: Math.PI * 0.5, scale: 1.0, radius: 3.4, height: 5.6 });
    // Central Sevenfold Bell Fountain
    push({ id: 'zp_fountain', kind: 'fountain', x: 0, y: 0, z: -1.0, yaw: 0, scale: 1.05, radius: 3.0, height: 4.5, color: '#38bdf8' });
    // Monumental 3-tiered REAL 3D Grand Cathedral framing the North Chrono-Gate!
    push({ id: 'zp_cathedral', kind: 'cathedral', x: 0, y: 0, z: -26.5, yaw: 0, scale: 1.0, radius: 14.0, height: 15.0, color: '#f4efe2' });
    // 2-story Townhouses, Melchior's Forge, Sevenfold Inn & Lindblum Apothecary lining East & West boulevards
    push({ id: 'zp_forge', kind: 'shop_building', x: -18.5, y: 0, z: -5.8, yaw: 1.57, scale: 1.08, radius: 4.2, height: 7.4, color: '#efe6d5', awningColor: '#b91c1c', roofColor: '#6d3b20' });
    push({ id: 'zp_apothecary', kind: 'shop_building', x: 18.5, y: 0, z: -5.8, yaw: -1.57, scale: 1.08, radius: 4.2, height: 7.4, color: '#f5efe2', awningColor: '#0284c7', roofColor: '#7c4322' });
    push({ id: 'zp_inn', kind: 'shop_building', x: 18.5, y: 0, z: 7.5, yaw: -1.57, scale: 1.12, radius: 4.2, height: 7.8, color: '#f2e8d6', awningColor: '#047857', roofColor: '#6a381d' });
    push({ id: 'zp_town_w1', kind: 'townhouse', x: -18.5, y: 0, z: 7.5, yaw: 1.57, scale: 1.06, radius: 4.0, height: 7.2, color: '#e8decb', roofColor: '#7a4424' });
    push({ id: 'zp_town_w2', kind: 'townhouse', x: -18.5, y: 0, z: 17.5, yaw: 1.35, scale: 1.04, radius: 4.0, height: 7.0, color: '#efe7d8', roofColor: '#68391f' });
    push({ id: 'zp_town_e2', kind: 'townhouse', x: 18.5, y: 0, z: 17.5, yaw: -1.35, scale: 1.04, radius: 4.0, height: 7.0, color: '#ece2cf', roofColor: '#744022' });
    push({ id: 'zp_town_nw', kind: 'townhouse', x: -11.5, y: 0, z: -17.5, yaw: 0.25, scale: 1.0, radius: 3.8, height: 6.8, color: '#f4ede0', roofColor: '#7c4828' });
    push({ id: 'zp_town_ne', kind: 'townhouse', x: 11.5, y: 0, z: -17.5, yaw: -0.25, scale: 1.0, radius: 3.8, height: 6.8, color: '#f4ede0', roofColor: '#7c4828' });
    // Bustling Market Stalls & spinning stone Windmill on the sunlit outer terrace
    push({ id: 'zp_stall_w', kind: 'market_stall', x: -8.6, y: 0, z: 12.2, yaw: 0.42, scale: 1.0, radius: 2.4, height: 3.4, awningColor: '#0284c7' });
    push({ id: 'zp_stall_e', kind: 'market_stall', x: 8.6, y: 0, z: 12.2, yaw: -0.42, scale: 1.0, radius: 2.4, height: 3.4, awningColor: '#d97706' });
    push({ id: 'zp_windmill', kind: 'windmill', x: -24.5, y: 0, z: -16.8, yaw: 0.55, scale: 1.15, radius: 4.5, height: 11.5, color: '#ebe2d0', anim: 'spin', phase: 0.0 });
    // 10 Swaying sunlit cypress trees framing lawns and boulevards
    const trees = [
      [-11.8, 7.2], [11.8, 7.2], [-22.6, 11.8], [22.6, 11.8],
      [-22.2, -11.2], [22.2, -11.2], [-12.4, 18.8], [12.4, 18.8],
      [-16.4, -14.8], [16.4, -14.8],
    ];
    trees.forEach(([x, z], i) => {
      push({ id: `zp_tree_${i}`, kind: 'tree', x, y: 0, z, yaw: i * 1.3, scale: 1.0 + (i % 3) * 0.16, radius: 2.0, height: 5.8, color: '#48823c', anim: 'sway', phase: i * 0.9 });
    });
    // 12 Warm bronze braziers
    const braziers = [
      [-5.2, 10.5], [5.2, 10.5], [-5.2, -10.5], [5.2, -10.5],
      [-11.2, 3.2], [11.2, 3.2], [-11.2, -4.2], [11.2, -4.2],
      [-21.2, 2.4], [21.2, 2.4], [-4.2, -16.8], [4.2, -16.8],
    ];
    braziers.forEach(([x, z], i) => {
      push({ id: `zp_brz_${i}`, kind: 'brazier', x, y: 0, z, yaw: 0, scale: 1.0, radius: 0.8, height: 2.4, anim: 'flicker', phase: i * 1.1 });
    });
    // 6 Fluttering azure/gold banners
    const banners = [
      [-3.8, -15.6], [3.8, -15.6], [-21.8, -4.0], [-21.8, 3.0], [11.4, 10.2], [-11.4, 10.2],
    ];
    banners.forEach(([x, z], i) => {
      push({ id: `zp_ban_${i}`, kind: 'banner', x, y: 0, z, yaw: i < 2 ? 0 : (x < 0 ? 1.57 : -1.57), scale: 1.0, radius: 0.8, height: 4.8, color: i % 2 ? '#fbbf24' : '#0284c7', anim: 'flutter', phase: i * 0.8 });
    });
    // Arched stone bridges spanning East & West aqueducts
    [-14.2, 14.2].forEach((bx, si) => {
      push({ id: `zp_sbr_${si}`, kind: 'stone_bridge', x: bx, y: 0.0, z: 0.0, yaw: Math.PI * 0.5, scale: 0.92, radius: 4.2, height: 1.6, color: '#ddd4c4' });
    });
    // Crystal obelisks
    push(
      { id: 'zp_crys_1', kind: 'crystal', x: -7.5, y: 0, z: -13.2, yaw: 0.3, scale: 1.1, radius: 1.2, height: 4.4, color: '#38bdf8', anim: 'float', phase: 0.4 },
      { id: 'zp_crys_2', kind: 'crystal', x: 7.5, y: 0, z: -13.2, yaw: -0.3, scale: 1.1, radius: 1.2, height: 4.4, color: '#fbbf24', anim: 'float', phase: 1.8 },
    );
    // Organic SDF sculpted garden boulders framing Zeal outer lawn corners
    [[-12.8, 13.8, 0.92], [12.8, 13.8, 0.88], [-15.2, -13.2, 1.05], [15.2, -13.2, 1.0]].forEach(([x, z, sc], i) => {
      push({ id: `zp_bldr_${i}`, kind: 'boulder', x, y: 0.36, z, yaw: i * 1.4, scale: sc, radius: 1.6, height: 1.8, color: '#bfb8aa' });
    });
    // Epoch-Invincible moored gracefully off the west terrace
    push({ id: 'zp_epoch', kind: 'airship', x: -30.5, y: 3.8, z: -1.5, yaw: 0.25, scale: 1.28, radius: 9.5, height: 8.0, anim: 'bob', phase: 0.0 });
    // Circling flock of 10 sunlit sky-gulls
    for (let i = 0; i < 10; i++) {
      push({ id: `zp_bird_${i}`, kind: 'bird', x: 0, y: 10.5 + (i % 4) * 1.6, z: 0, yaw: 0, scale: 0.9 + (i % 3) * 0.15, radius: 24.0, height: 4.0, color: '#f8fafc', anim: 'orbit', phase: i * 0.628 });
    }
    return props;
  }

  if (zoneId === 'epoch_deck') {
    // Twin tall masts with billowing sails & crow's nests (clear sightline from spawn z=7.2)
    push({ id: 'ed_mast_f', kind: 'mast', x: 0, y: 0, z: -8.5, yaw: 0, scale: 1.32, radius: 3.8, height: 11.5, anim: 'billow', phase: 0.2 });
    push({ id: 'ed_mast_a', kind: 'mast', x: 0, y: 0, z: 1.5, yaw: 0, scale: 1.15, radius: 3.4, height: 9.8, anim: 'billow', phase: 1.5 });
    // Aft captain's cabin positioned behind spawn camera (visible in Orbit 360° or walking aft)
    push({ id: 'ed_cabin', kind: 'house', x: 0, y: 0, z: 22.5, yaw: 0, scale: 1.2, radius: 4.6, height: 5.0, color: '#6d3518' });
    // Sweeping brass side outriggers & spinning propellers
    push({ id: 'ed_turb_l', kind: 'turbine', x: -8.6, y: 0.4, z: 1.2, yaw: 0, scale: 1.2, radius: 3.2, height: 3.2, anim: 'spin', phase: 0.0 });
    push({ id: 'ed_turb_r', kind: 'turbine', x: 8.6, y: 0.4, z: 1.2, yaw: 0, scale: 1.2, radius: 3.2, height: 3.2, anim: 'spin', phase: 1.57 });
    // Prow spinning crystal ring
    push({ id: 'ed_prow_crys', kind: 'crystal', x: 0, y: 1.4, z: -18.2, yaw: 0, scale: 1.4, radius: 2.0, height: 4.2, color: '#38bdf8', anim: 'float', phase: 0.0 });
    // Perimeter teak deck railings
    for (let z = -14; z <= 14; z += 4.0) {
      push({ id: `ed_rail_l_${z}`, kind: 'railing', x: -6.9, y: 0, z, yaw: Math.PI * 0.5, scale: 1.0, radius: 2.2, height: 1.4 });
      push({ id: `ed_rail_r_${z}`, kind: 'railing', x: 6.9, y: 0, z, yaw: Math.PI * 0.5, scale: 1.0, radius: 2.2, height: 1.4 });
    }
    // Brass deck lanterns/braziers
    [[-5.8, -14.2], [5.8, -14.2], [-6.0, -3.0], [6.0, -3.0], [-6.0, 8.0], [6.0, 8.0], [-5.2, 13.8], [5.2, 13.8]].forEach(([x, z], i) => {
      push({ id: `ed_brz_${i}`, kind: 'brazier', x, y: 0, z, yaw: 0, scale: 0.9, radius: 0.7, height: 2.2, anim: 'flicker', phase: i * 0.7 });
    });
    // Sky-pirate pennants
    [[-5.4, -10.0], [5.4, -10.0], [-5.4, 2.0], [5.4, 2.0]].forEach(([x, z], i) => {
      push({ id: `ed_ban_${i}`, kind: 'banner', x, y: 0, z, yaw: Math.PI * 0.5, scale: 0.95, radius: 0.8, height: 4.5, color: i % 2 ? '#fbbf24' : '#10b981', anim: 'flutter', phase: i * 1.1 });
    });
    // 8 Soaring cloud-gulls
    for (let i = 0; i < 8; i++) {
      push({ id: `ed_bird_${i}`, kind: 'bird', x: 0, y: 7.5 + (i % 3) * 1.8, z: 0, yaw: 0, scale: 1.0, radius: 18.0, height: 3.5, color: '#fef9c3', anim: 'orbit', phase: i * 0.785 });
    }
    return props;
  }

  if (zoneId === 'mist_village') {
    // 6 Real 2-story half-timbered gothic cottages, Inn & Apothecary lining East & West canal streets
    push({ id: 'mv_inn', kind: 'shop_building', x: -15.5, y: 0, z: 7.8, yaw: 1.57, scale: 1.1, radius: 4.2, height: 7.6, color: '#5c6675', awningColor: '#047857', roofColor: '#273244' });
    push({ id: 'mv_shop', kind: 'shop_building', x: 15.5, y: 0, z: 7.8, yaw: -1.57, scale: 1.1, radius: 4.2, height: 7.6, color: '#596372', awningColor: '#6d28d9', roofColor: '#273244' });
    [
      [-15.5, -11.8, 1.57], [15.5, -11.8, -1.57],
      [-17.5, 16.5, 1.1], [17.5, 16.5, -1.1],
    ].forEach(([x, z, yaw], i) => {
      push({ id: `mv_house_${i}`, kind: 'townhouse', x, y: 0, z, yaw, scale: 1.08, radius: 4.0, height: 7.2, color: '#525e6f', roofColor: '#263042' });
    });
    // Real 4-story Gothic stone Clocktower with glowing dial & spinning hands
    push({ id: 'mv_clocktower', kind: 'clocktower', x: 8.6, y: 0, z: -17.8, yaw: 0, scale: 1.05, radius: 4.5, height: 15.5, color: '#475569' });
    // Arched stone canal bridge
    push({ id: 'mv_sbridge', kind: 'stone_bridge', x: 0, y: 0.0, z: -1.5, yaw: 0, scale: 1.0, radius: 4.8, height: 1.8, color: '#8a96a8' });
    // Spinning windmill overlooking Mist west ridge
    push({ id: 'mv_windmill', kind: 'windmill', x: -21.8, y: 0, z: -15.5, yaw: 0.4, scale: 1.08, radius: 4.4, height: 11.2, color: '#475569', anim: 'spin', phase: 0.7 });
    // North Esper gate arch
    push({ id: 'mv_arch_n', kind: 'arch', x: 0, y: 0, z: -21.8, yaw: 0, scale: 1.12, radius: 3.4, height: 6.0 });
    // 12 Warm iron streetlamps
    const lamps = [
      [-4.2, 14.5], [4.2, 14.5], [-4.2, 5.2], [4.2, 5.2],
      [-4.2, -5.8], [4.2, -5.8], [-4.2, -14.8], [4.2, -14.8],
      [-11.2, 2.6], [11.2, 2.6], [-11.2, -5.6], [11.2, -5.6],
    ];
    lamps.forEach(([x, z], i) => {
      push({ id: `mv_brz_${i}`, kind: 'brazier', x, y: 0, z, yaw: 0, scale: 0.95, radius: 0.7, height: 2.5, anim: 'flicker', phase: i * 0.9 });
    });
    // Iron canal railings flanking both banks outside central bridge
    [-8.2, -14.2, 8.2, 14.2].forEach((x, i) => {
      push({ id: `mv_rail_s_${i}`, kind: 'railing', x, y: 0, z: 1.8, yaw: 0, scale: 1.0, radius: 2.4, height: 1.3 });
      push({ id: `mv_rail_n_${i}`, kind: 'railing', x, y: 0, z: -4.8, yaw: 0, scale: 1.0, radius: 2.4, height: 1.3 });
    });
    // Swaying weeping trees
    [[-21.2, 2.8], [21.2, 2.8], [-20.5, -19.8], [20.5, -19.8], [-10.6, 19.5], [10.6, 19.5]].forEach(([x, z], i) => {
      push({ id: `mv_tree_${i}`, kind: 'tree', x, y: 0, z, yaw: i * 1.4, scale: 1.15, radius: 2.2, height: 6.2, color: '#2b4d48', anim: 'sway', phase: i * 1.2 });
    });
    // Crystal shrine
    push({ id: 'mv_crys', kind: 'crystal', x: -7.5, y: 0, z: -13.5, yaw: 0, scale: 0.95, radius: 1.2, height: 3.8, color: '#4ade80', anim: 'float', phase: 0.5 });
    // 8 Drifting lantern-moths
    for (let i = 0; i < 8; i++) {
      push({ id: `mv_moth_${i}`, kind: 'bird', x: 0, y: 4.5 + (i % 3) * 1.2, z: 0, yaw: 0, scale: 0.65, radius: 18.0, height: 3.0, color: '#fde68a', anim: 'orbit', phase: i * 0.785 });
    }
    return props;
  }

  if (zoneId === 'esper_sanctuary') {
    // 12 Grand cathedral fluted pillars
    for (let i = 0; i < 6; i++) {
      const z = -15.5 + i * 6.2;
      push({ id: `es_pil_l_${i}`, kind: 'pillar', x: -11.5, y: 0, z, yaw: 0, scale: 1.24, radius: 1.2, height: 6.8 });
      push({ id: `es_pil_r_${i}`, kind: 'pillar', x: 11.5, y: 0, z, yaw: 0, scale: 1.24, radius: 1.2, height: 6.8 });
    }
    // Central Esper crystal altar fountain
    push({ id: 'es_fountain', kind: 'fountain', x: 0, y: 0, z: -4.0, yaw: 0, scale: 1.15, radius: 2.8, height: 5.5, color: '#a78bfa' });
    // North Chrono-Rift arch
    push({ id: 'es_arch_n', kind: 'arch', x: 0, y: 0, z: -18.2, yaw: 0, scale: 1.18, radius: 3.6, height: 6.4 });
    // 8 Floating crystal obelisks
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      push({ id: `es_crys_${i}`, kind: 'crystal', x: Math.sin(a) * 15.2, y: 0.8, z: Math.cos(a) * 14.5 - 2.0, yaw: a, scale: 1.05, radius: 1.2, height: 4.4, color: i % 2 ? '#38bdf8' : '#c084fc', anim: 'float', phase: i * 0.8 });
    }
    // 10 Sanctuary braziers & 6 velvet banners
    for (let i = 0; i < 5; i++) {
      const z = -13.0 + i * 6.5;
      push({ id: `es_brz_l_${i}`, kind: 'brazier', x: -6.8, y: 0, z, yaw: 0, scale: 1.0, radius: 0.8, height: 2.4, anim: 'flicker', phase: i * 0.9 });
      push({ id: `es_brz_r_${i}`, kind: 'brazier', x: 6.8, y: 0, z, yaw: 0, scale: 1.0, radius: 0.8, height: 2.4, anim: 'flicker', phase: i * 0.9 + 0.5 });
    }
    [[-10.2, -12.0], [10.2, -12.0], [-10.2, 0.0], [10.2, 0.0], [-10.2, 12.0], [10.2, 12.0]].forEach(([x, z], i) => {
      push({ id: `es_ban_${i}`, kind: 'banner', x, y: 0, z, yaw: x < 0 ? 1.57 : -1.57, scale: 1.15, radius: 0.8, height: 5.4, color: i % 2 ? '#7c3aed' : '#0284c7', anim: 'flutter', phase: i * 0.7 });
    });
    // 10 Glowing spirit wisps
    for (let i = 0; i < 10; i++) {
      push({ id: `es_wisp_${i}`, kind: 'bird', x: 0, y: 5.5 + (i % 4) * 1.1, z: -2.0, yaw: 0, scale: 0.7, radius: 14.5, height: 3.0, color: i % 2 ? '#c4b5fd' : '#7dd3fc', anim: 'orbit', phase: i * 0.628 });
    }
    return props;
  }

  if (zoneId === 'midgar_slums') {
    // Real Multi-Tier Industrial Refineries, Scrap-Forge, Shelter Inn & Junkshop
    push({ id: 'ms_forge', kind: 'shop_building', x: -15.8, y: 0, z: 2.5, yaw: 1.57, scale: 1.08, radius: 4.2, height: 7.4, color: '#3b4248', awningColor: '#d97706', roofColor: '#1f2933' });
    push({ id: 'ms_inn', kind: 'shop_building', x: 15.8, y: 0, z: 2.5, yaw: -1.57, scale: 1.08, radius: 4.2, height: 7.4, color: '#3f4750', awningColor: '#047857', roofColor: '#1f2933' });
    push({ id: 'ms_shop', kind: 'shop_building', x: 15.8, y: 0, z: -11.5, yaw: -1.57, scale: 1.08, radius: 4.2, height: 7.4, color: '#394047', awningColor: '#059669', roofColor: '#1e262e' });
    push({ id: 'ms_ref_w', kind: 'refinery', x: -15.8, y: 0, z: -11.5, yaw: 0.35, scale: 1.15, radius: 5.5, height: 14.5, color: '#334155' });
    push({ id: 'ms_ref_n', kind: 'refinery', x: -10.5, y: 0, z: -22.5, yaw: 0.0, scale: 1.22, radius: 5.8, height: 15.5, color: '#2b343e' });
    push({ id: 'ms_ref_ne', kind: 'refinery', x: 10.5, y: 0, z: -22.5, yaw: 0.0, scale: 1.22, radius: 5.8, height: 15.5, color: '#2b343e' });
    push({ id: 'ms_town_sw', kind: 'townhouse', x: -16.2, y: 0, z: 15.2, yaw: 0.9, scale: 1.05, radius: 4.0, height: 7.2, color: '#3b4248', roofColor: '#1e242a' });
    push({ id: 'ms_town_se', kind: 'townhouse', x: 16.2, y: 0, z: 15.2, yaw: -0.9, scale: 1.05, radius: 4.0, height: 7.2, color: '#3b4248', roofColor: '#1e242a' });
    // 8 Glowing emerald Mako conduits
    [[-10.2, -17.5, 0], [10.2, -17.5, 0], [-21.5, -4.2, 1.57], [21.5, -4.2, -1.57], [-21.5, 8.8, 1.57], [21.5, 8.8, -1.57], [-6.8, -21.5, 0], [6.8, -21.5, 0]].forEach(([x, z, yaw], i) => {
      push({ id: `ms_pipe_${i}`, kind: 'pipe', x, y: 0, z, yaw, scale: 1.22, radius: 2.0, height: 5.2, color: '#34d399' });
    });
    // 4 Giant spinning industrial brass gears
    [[-19.5, 6.8, -18.5], [19.5, 5.8, -18.5], [-23.5, 5.2, 1.0], [23.5, 5.2, 1.0]].forEach(([x, y, z], i) => {
      push({ id: `ms_gear_${i}`, kind: 'gear', x, y, z, yaw: i < 2 ? 0 : 1.57, scale: 1.65, radius: 4.5, height: 4.5, color: '#b45309', anim: 'spin', phase: i * 1.1 });
    });
    // Core 0 entrance arch
    push({ id: 'ms_arch_n', kind: 'arch', x: 0, y: 0, z: -22.2, yaw: 0, scale: 1.18, radius: 3.6, height: 6.2 });
    // 12 Warm sodium streetlamps
    for (let i = 0; i < 6; i++) {
      const z = -15.5 + i * 6.2;
      push({ id: `ms_brz_l_${i}`, kind: 'brazier', x: -8.6, y: 0, z, yaw: 0, scale: 0.95, radius: 0.8, height: 2.4, anim: 'flicker', phase: i * 0.7 });
      push({ id: `ms_brz_r_${i}`, kind: 'brazier', x: 8.6, y: 0, z, yaw: 0, scale: 0.95, radius: 0.8, height: 2.4, anim: 'flicker', phase: i * 0.7 + 0.4 });
    }
    // Perimeter iron railings & sector banners
    [[-12, 21.2], [-4, 21.2], [4, 21.2], [12, 21.2]].forEach(([x, z], i) => {
      push({ id: `ms_rail_${i}`, kind: 'railing', x, y: 0, z, yaw: 0, scale: 1.1, radius: 2.4, height: 1.3 });
    });
    [[-5.2, -16.8], [5.2, -16.8], [-9.8, 10.2], [9.8, 10.2]].forEach(([x, z], i) => {
      push({ id: `ms_ban_${i}`, kind: 'banner', x, y: 0, z, yaw: 0, scale: 1.0, radius: 0.8, height: 4.8, color: i % 2 ? '#10b981' : '#f59e0b', anim: 'flutter', phase: i * 0.9 });
    });
    // 8 Drifting ember drones/sparks
    for (let i = 0; i < 8; i++) {
      push({ id: `ms_drone_${i}`, kind: 'bird', x: 0, y: 6.0 + (i % 3) * 1.4, z: 0, yaw: 0, scale: 0.65, radius: 19.5, height: 3.0, color: '#34d399', anim: 'orbit', phase: i * 0.785 });
    }
    return props;
  }

  if (zoneId === 'mako_core') {
    // Central towering emerald Lifestream core reactor fountain/spire
    push({ id: 'mc_core_fnt', kind: 'fountain', x: 0, y: 0, z: -1.0, yaw: 0, scale: 1.55, radius: 4.4, height: 7.5, color: '#10b981' });
    // 8 Mako pipes feeding the reactor
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      push({ id: `mc_pipe_${i}`, kind: 'pipe', x: Math.sin(a) * 15.6, y: 0, z: Math.cos(a) * 15.6, yaw: a + Math.PI, scale: 1.28, radius: 2.2, height: 6.0, color: '#10b981' });
    }
    // 6 Colossal counter-rotating brass turbines/gears
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.52;
      push({ id: `mc_gear_${i}`, kind: 'gear', x: Math.sin(a) * 16.8, y: 5.8 + (i % 2) * 1.4, z: Math.cos(a) * 16.8, yaw: a, scale: 1.85, radius: 4.8, height: 4.8, color: '#ca8a04', anim: 'spin', phase: i * 1.0 });
    }
    // 10 Glowing perimeter catwalk pylons & railings
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const x = Math.sin(a) * 14.2, z = Math.cos(a) * 14.2;
      if (Math.abs(x) < 3.5 && Math.abs(z) > 12) continue;
      push({ id: `mc_brz_${i}`, kind: 'brazier', x, y: 0, z, yaw: 0, scale: 0.95, radius: 0.8, height: 2.4, anim: 'flicker', phase: i * 0.6 });
    }
    // North Rift arch
    push({ id: 'mc_arch_n', kind: 'arch', x: 0, y: 0, z: -17.0, yaw: 0, scale: 1.15, radius: 3.6, height: 6.0 });
    // 10 Emerald energy wisps
    for (let i = 0; i < 10; i++) {
      push({ id: `mc_wisp_${i}`, kind: 'bird', x: 0, y: 5.2 + (i % 4) * 1.5, z: -1.0, yaw: 0, scale: 0.72, radius: 11.5, height: 3.5, color: '#34d399', anim: 'orbit', phase: i * 0.628 });
    }
    return props;
  }

  if (zoneId === 'farplane_steps') {
    // 12 Obsidian fluted pillars along grand twin avenues
    for (let i = 0; i < 6; i++) {
      const z = -16.5 + i * 6.6;
      push({ id: `fp_pil_l_${i}`, kind: 'pillar', x: -12.6, y: 0, z, yaw: 0, scale: 1.28, radius: 1.3, height: 7.0 });
      push({ id: `fp_pil_r_${i}`, kind: 'pillar', x: 12.6, y: 0, z, yaw: 0, scale: 1.28, radius: 1.3, height: 7.0 });
    }
    // 4 Floating bobbing memory monoliths matching obstacles
    [[-10.5, -6.5], [10.5, -6.5], [-10.5, 4.5], [10.5, 4.5]].forEach(([x, z], i) => {
      push({ id: `fp_mono_${i}`, kind: 'monolith', x, y: 1.8, z, yaw: i * 0.7, scale: 1.15, radius: 1.9, height: 5.2, color: '#312e81', anim: 'float', phase: i * 1.2 });
    });
    // 3 Giant ticking celestial Chrono-Gears in the distance
    push(
      { id: 'fp_gear_c', kind: 'gear', x: 0, y: 8.8, z: -24.5, yaw: 0, scale: 3.4, radius: 9.0, height: 9.0, color: '#f59e0b', anim: 'spin', phase: 0.0 },
      { id: 'fp_gear_l', kind: 'gear', x: -15.5, y: 5.6, z: -20.5, yaw: 0.45, scale: 2.0, radius: 5.5, height: 5.5, color: '#a855f7', anim: 'spin', phase: 1.2 },
      { id: 'fp_gear_r', kind: 'gear', x: 15.5, y: 5.6, z: -20.5, yaw: -0.45, scale: 2.0, radius: 5.5, height: 5.5, color: '#38bdf8', anim: 'spin', phase: 2.4 },
    );
    // North Altar arch
    push({ id: 'fp_arch_n', kind: 'arch', x: 0, y: 0, z: -19.2, yaw: 0, scale: 1.22, radius: 3.8, height: 6.5 });
    // 10 Golden astral braziers
    for (let i = 0; i < 5; i++) {
      const z = -14.0 + i * 7.0;
      push({ id: `fp_brz_l_${i}`, kind: 'brazier', x: -6.8, y: 0, z, yaw: 0, scale: 1.0, radius: 0.8, height: 2.4, anim: 'flicker', phase: i * 0.8 });
      push({ id: `fp_brz_r_${i}`, kind: 'brazier', x: 6.8, y: 0, z, yaw: 0, scale: 1.0, radius: 0.8, height: 2.4, anim: 'flicker', phase: i * 0.8 + 0.5 });
    }
    // 6 Floating crystal shards (keep south camera corridor clear)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const cx = Math.sin(a) * 15.8;
      const cz = Math.cos(a) * 15.8;
      if (Math.abs(cx) < 6.0 && cz > 8.0) continue;
      push({ id: `fp_crys_${i}`, kind: 'crystal', x: cx, y: 1.4, z: cz, yaw: a, scale: 1.15, radius: 1.2, height: 4.5, color: i % 2 ? '#fde047' : '#38bdf8', anim: 'float', phase: i * 1.1 });
    }
    // 12 Golden Pyrefly-moths
    for (let i = 0; i < 12; i++) {
      push({ id: `fp_moth_${i}`, kind: 'bird', x: 0, y: 4.8 + (i % 4) * 1.5, z: -2.0, yaw: 0, scale: 0.72, radius: 16.0, height: 3.8, color: i % 2 ? '#fde047' : '#38bdf8', anim: 'orbit', phase: i * 0.523 });
    }
    return props;
  }

  // Default / end_of_time: Altar of Lavos-Sin
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 10;
    const x = Math.sin(a) * 18.2, z = Math.cos(a) * 18.2;
    if (Math.abs(x) < 4.0 && z > 14) continue;
    push({ id: `eot_pil_${i}`, kind: 'pillar', x, y: 0, z, yaw: a, scale: 1.32, radius: 1.3, height: 7.2 });
  }
  push(
    { id: 'eot_gear_m', kind: 'gear', x: 0, y: 8.6, z: -21.0, yaw: 0, scale: 3.6, radius: 9.6, height: 9.6, color: '#f59e0b', anim: 'spin', phase: 0.0 },
    { id: 'eot_gear_l', kind: 'gear', x: -15.0, y: 5.5, z: -16.5, yaw: 0.45, scale: 2.1, radius: 5.8, height: 5.8, color: '#fb7185', anim: 'spin', phase: 0.8 },
    { id: 'eot_gear_r', kind: 'gear', x: 15.0, y: 5.5, z: -16.5, yaw: -0.45, scale: 2.1, radius: 5.8, height: 5.8, color: '#38bdf8', anim: 'spin', phase: 1.6 },
    { id: 'eot_gear_bl', kind: 'gear', x: -16.8, y: 4.0, z: 6.5, yaw: 1.2, scale: 1.6, radius: 4.5, height: 4.5, color: '#f59e0b', anim: 'spin', phase: 2.4 },
    { id: 'eot_gear_br', kind: 'gear', x: 16.8, y: 4.0, z: 6.5, yaw: -1.2, scale: 1.6, radius: 4.5, height: 4.5, color: '#a855f7', anim: 'spin', phase: 3.2 },
  );
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    push({ id: `eot_mono_${i}`, kind: 'monolith', x: Math.sin(a) * 14.5, y: 2.4, z: Math.cos(a) * 14.5 - 1.5, yaw: a, scale: 1.1, radius: 1.6, height: 4.8, color: '#1e1b4b', anim: 'float', phase: i * 0.9 });
  }
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const x = Math.sin(a) * 12.8, z = Math.cos(a) * 12.8;
    push({ id: `eot_brz_${i}`, kind: 'brazier', x, y: 0, z, yaw: 0, scale: 1.0, radius: 0.8, height: 2.4, anim: 'flicker', phase: i * 0.65 });
  }
  for (let i = 0; i < 10; i++) {
    push({ id: `eot_wisp_${i}`, kind: 'bird', x: 0, y: 5.5 + (i % 3) * 1.6, z: -2.0, yaw: 0, scale: 0.8, radius: 15.5, height: 4.0, color: i % 2 ? '#fde047' : '#f43f5e', anim: 'orbit', phase: i * 0.628 });
  }
  return props;
}

// ---------------------------------------------------------------------------
// True 3D World Map Overworld ([-115..115] XZ continents, mountains & oceans)
// ---------------------------------------------------------------------------

export const WORLD_LIMIT = 115;

export function sampleWorldHeight(x, z) {
  const gauss = (cx, cz, sx, sz) => {
    const dx = (x - cx) / sx;
    const dz = (z - cz) / sz;
    return Math.exp(-(dx * dx + dz * dz));
  };
  // 4 Major handcrafted JRPG continents + scenic inland ocean channels
  const zealContinent = gauss(-46, 38, 38, 34) * 4.8 + gauss(-22, 22, 24, 22) * 2.5;
  const zealPeaks = gauss(-74, 22, 13, 11) * 7.6 + gauss(-26, 66, 12, 10) * 6.8;
  const mistContinent = gauss(54, 28, 32, 30) * 4.9 + gauss(34, 8, 18, 16) * 2.1;
  const mistPeaks = gauss(74, 46, 12, 11) * 7.4;
  const spireContinent = gauss(-56, -48, 34, 30) * 5.2 + gauss(-32, -34, 16, 16) * 2.6;
  const spirePeaks = gauss(-74, -64, 14, 12) * 8.2;
  const farpContinent = gauss(48, -56, 30, 26) * 4.8;
  const farpPeaks = gauss(66, -74, 11, 10) * 7.6;
  // Central Astral Lighthouse islet
  const centerIsle = gauss(8, -8, 13, 13) * 3.4;
  // Gentle rolling coastline & hill modulation
  const detail =
    Math.sin(x * 0.065 + z * 0.032) * 0.48 +
    Math.cos(z * 0.072 - x * 0.041) * 0.40 +
    Math.sin((x + z) * 0.14) * 0.16;
  let h = zealContinent + zealPeaks + mistContinent + mistPeaks + spireContinent + spirePeaks + farpContinent + farpPeaks + centerIsle + detail - 1.55;
  // Smooth sea-floor rim so oceans drop gently toward the cloud-sea abyss
  const edge = Math.max(Math.abs(x), Math.abs(z));
  if (edge > 96) h -= (edge - 96) * 0.22;
  // Gently flatten wide city harbor pads so miniature 3D cities sit flush on lush plains with zero snow hills blocking them!
  const pads = [
    [-46, 38, 1.45, 19.0],
    [54, 28, 1.45, 17.5],
    [-56, -48, 1.55, 17.5],
    [48, -56, 1.45, 17.0],
    [8, -8, 1.25, 10.5],
  ];
  for (let i = 0; i < pads.length; i++) {
    const [px, pz, py, pr] = pads[i];
    const d = Math.hypot(x - px, z - pz);
    if (d < pr) {
      const t = Math.max(0, Math.min(1, (pr - d) / 6.5));
      const s = t * t * (3 - 2 * t);
      h = h * (1 - s) + py * s;
    }
  }
  return h;
}

export const WORLD_ROUTES = Object.freeze([
  { id: 'merch_1', kind: 'merchant', name: 'Lindblum Mail-Barge', speed: 0.11, phase: 0.0, cx: -6, cz: 30, rx: 46, rz: 22, alt: 4.8 },
  { id: 'merch_2', kind: 'merchant', name: 'Zeal Spice Galley', speed: 0.09, phase: 2.1, cx: 4, cz: -14, rx: 52, rz: 28, alt: 5.2 },
  { id: 'merch_3', kind: 'merchant', name: 'Mist Pilgrim Skiff', speed: 0.10, phase: 4.2, cx: 36, cz: -6, rx: 28, rz: 36, alt: 4.6 },
  { id: 'pirate_1', kind: 'pirate', name: 'Red-Fang Corsair I', speed: 0.14, phase: 1.0, cx: -18, cz: -14, rx: 28, rz: 22, alt: 4.4 },
  { id: 'pirate_2', kind: 'pirate', name: 'Black-Flag Skiff II', speed: 0.13, phase: 3.6, cx: 14, cz: 16, rx: 32, rz: 24, alt: 4.5 },
]);

export const SKY_ISLANDS = Object.freeze([
  {
    id: 'zeal_lindblum',
    name: 'Zeal-Lindblum',
    year: '1000 AD',
    zoneId: 'zeal_plaza',
    x: -46,
    z: 38,
    color: '#fbbf24',
    radius: 10.5,
    lore: 'Sunlit limestone citadel with its domed Grand Cathedral overlooking emerald plains.',
  },
  {
    id: 'mist_archipelago',
    name: 'Mist Archipelago',
    year: '600 AD',
    zoneId: 'mist_village',
    x: 54,
    z: 28,
    color: '#a78bfa',
    radius: 10.5,
    lore: 'Lantern-lit coastal peninsula crowned by the towering Silver Clocktower.',
  },
  {
    id: 'spire_of_ash',
    name: 'Spire of Ash',
    year: '1999 AD',
    zoneId: 'midgar_slums',
    x: -56,
    z: -48,
    color: '#22d3ee',
    radius: 10.5,
    lore: 'Industrial basalt plateau venting emerald Mako steam above storm-lit canyons.',
  },
  {
    id: 'farplane_rift',
    name: 'Farplane Rift',
    year: '∞ AD',
    zoneId: 'farplane_steps',
    x: 48,
    z: -56,
    color: '#f59e0b',
    radius: 10.5,
    lore: 'An obsidian archipelago ringed by golden astrolabes and drifting pyreflies.',
  },
]);

export const SKY_DISCOVERIES = Object.freeze([
  {
    id: 'cloud_whale',
    name: 'The Weeping Cloud-Whale',
    landmarkKind: 'whale',
    x: 6,
    z: 68,
    discoverRadius: 9.0,
    lore: 'A colossal cloud-whale gliding gently through the southern trade currents.',
    reward: { sphereLevels: 1, spell: 'curaga', amount: 8, gp: 160 },
    voiceId: 'sky_discovery_ping',
  },
  {
    id: 'sunken_bell',
    name: 'Sunken Bell of Zeal',
    landmarkKind: 'bell',
    x: -84,
    z: 6,
    discoverRadius: 9.0,
    lore: 'A great bronze cathedral bell suspended above western shoals, ringing on its own at dusk.',
    reward: { sphereLevels: 1, spell: 'haste', amount: 10, wxp: 70 },
    voiceId: 'sky_discovery_ping',
  },
  {
    id: 'iron_leviathan',
    name: 'Iron Leviathan Wreck',
    landmarkKind: 'wreck',
    x: -18,
    z: -82,
    discoverRadius: 9.0,
    lore: 'A dreadnought that tried to sail past 1999 AD, half-submerged in the northern channel.',
    reward: { spell: 'flare', amount: 8, gp: 240, wxp: 90 },
    voiceId: 'sky_discovery_ping',
  },
  {
    id: 'inverted_waterfall',
    name: 'The Inverted Waterfall',
    landmarkKind: 'waterfall',
    x: 86,
    z: -18,
    discoverRadius: 9.0,
    lore: 'Silver rain rising straight into the upper clouds from an eastern floating reef.',
    reward: { sphereLevels: 2, spell: 'blizzara', amount: 10 },
    voiceId: 'sky_discovery_ping',
  },
  {
    id: 'astral_lighthouse',
    name: 'The Astral Lighthouse',
    landmarkKind: 'lighthouse',
    x: 8,
    z: -8,
    discoverRadius: 9.0,
    lore: 'A lone brass-and-marble beacon guiding airships between all four continents.',
    reward: { spell: 'ultima', amount: 6, limit: 60, gp: 200 },
    voiceId: 'sky_discovery_ping',
  },
]);

export function getWorldMapProps() {
  const props = [];
  const push = (p) => props.push(p);
  const hash = (a, b) => {
    const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const nearPad = (x, z, padR = 13.0) =>
    SKY_ISLANDS.some((isl) => Math.hypot(x - isl.x, z - isl.z) < padR)
    || SKY_DISCOVERIES.some((d) => Math.hypot(x - d.x, z - d.z) < 9.5);

  // Scatter forests, rocky crags, miniature coastal hamlets & ancient ruins across the 3D continents
  for (let gx = -94; gx <= 94; gx += 12) {
    for (let gz = -94; gz <= 94; gz += 12) {
      const rx = hash(gx, gz);
      const rz = hash(gz + 17, gx - 23);
      const x = gx + (rx - 0.5) * 9.0;
      const z = gz + (rz - 0.5) * 9.0;
      if (nearPad(x, z)) continue;
      const h = sampleWorldHeight(x, z);
      if (h < 0.65 || h > 6.8) continue;

      const isNW = x < -10 && z < -10;
      const isNE = x > 14 && z < -14;
      const isSE = x > 12 && z > -6;
      const pick = hash(x * 0.7, z * 0.7);

      if (isNW) {
        if (pick < 0.25) push({ id: `wm_pipe_${gx}_${gz}`, kind: 'pipe', x, y: h, z, yaw: rx * 6.28, scale: 0.9 + rz * 0.4, radius: 2.2, height: 5.2, color: '#10b981' });
        else if (pick < 0.55) push({ id: `wm_mono_${gx}_${gz}`, kind: 'monolith', x, y: h + 0.8, z, yaw: rx * 6.28, scale: 0.75 + rz * 0.35, radius: 1.8, height: 4.5, color: '#334155' });
        else push({ id: `wm_tree_${gx}_${gz}`, kind: 'tree', x, y: h - 0.15, z, yaw: rx * 6.28, scale: 0.65 + rz * 0.35, radius: 1.8, height: 4.2, color: '#374151', phase: rx * 6.28 });
      } else if (isNE) {
        if (pick < 0.48) push({ id: `wm_mono_${gx}_${gz}`, kind: 'monolith', x, y: h + 0.9, z, yaw: rx * 6.28, scale: 0.8 + rz * 0.5, radius: 1.8, height: 5.0, color: '#312e81', anim: 'float', phase: rx * 6.28 });
        else push({ id: `wm_crys_${gx}_${gz}`, kind: 'crystal', x, y: h + 0.4, z, yaw: rx * 6.28, scale: 0.95 + rz * 0.45, radius: 1.5, height: 4.0, color: pick > 0.72 ? '#fde047' : '#a855f7', anim: 'float', phase: rz * 6.28 });
      } else if (pick < 0.14 && h < 2.8) {
        // Miniature country village cottage nestled in the plains!
        push({ id: `wm_house_${gx}_${gz}`, kind: 'house', x, y: h - 0.1, z, yaw: rx * 6.28, scale: 0.62 + rz * 0.18, radius: 2.2, height: 3.6, color: isSE ? '#64748b' : '#efe6d5' });
      } else if (pick < 0.19 && h < 2.6 && !isSE) {
        push({ id: `wm_mill_${gx}_${gz}`, kind: 'windmill', x, y: h - 0.1, z, yaw: rx * 6.28, scale: 0.62, radius: 2.6, height: 6.5, color: '#e8decb', anim: 'spin', phase: rz * 6.28 });
      } else if (pick < 0.76) {
        const col = isSE ? '#264d47' : (rx > 0.5 ? '#3c7a35' : '#2e6330');
        push({ id: `wm_tree_${gx}_${gz}`, kind: 'tree', x, y: h - 0.18, z, yaw: rx * 6.28, scale: 0.72 + rz * 0.42, radius: 1.8, height: 4.8, color: col, phase: rx * 6.28 });
      } else if (h >= 1.8 || pick > 0.86) {
        // Organic SDF granite boulders & cliff crags along world coastlines & foothills
        push({ id: `wm_bldr_${gx}_${gz}`, kind: 'boulder', x, y: h - 0.12, z, yaw: rx * 6.28, scale: 0.9 + rz * 0.85, radius: 2.0, height: 2.4, color: isSE ? '#5a6368' : '#8e887e' });
      }
    }
  }
  // Soaring high-altitude flock of world-map sky-gulls
  for (let i = 0; i < 16; i++) {
    push({ id: `wm_bird_${i}`, kind: 'bird', x: 0, y: 11.5 + (i % 4) * 1.8, z: 0, yaw: 0, scale: 1.05, radius: 38.0 + (i % 3) * 18.0, height: 4.0, color: '#f8fafc', anim: 'orbit', phase: i * 0.39 });
  }
  return props;
}

// ---------------------------------------------------------------------------
// 6-Chapter Main Chronicle
// Central Question: The Mercy of Erasure vs. The Burden of Memory
// ---------------------------------------------------------------------------

export const MAIN_CHAPTERS = Object.freeze([
  {
    id: 'ch1',
    number: 1,
    title: 'I. The Weight of Unfallen Bells',
    subtitle: '1000 AD · Zeal-Lindblum Plaza',
    era: '1000',
    zoneId: 'zeal_plaza',
    theme: 'Memory begins as an ache we mistake for nostalgia.',
    summary: 'At the sunlit zenith of 1000 AD, small absences begin hollowing the festival — a chair left empty, a melody missing its final bar. Melchior-Cid unlocks the Chrono-Gate before the forgetting spreads.',
    objective: 'Speak with Melchior-Cid and board the Epoch-Invincible or step through the Chrono-Gate to 600 AD.',
    cutsceneId: 'ch1_zeal_opening',
    cutscenes: ['ch1_zeal_opening'],
  },
  {
    id: 'ch2',
    number: 2,
    title: 'II. Brass Sails Above the Wound',
    subtitle: '1000 AD · Epoch-Invincible Deck',
    era: '1000',
    zoneId: 'epoch_deck',
    theme: 'To cross time is to choose which storms are worth flying into.',
    summary: 'Aboard the Epoch-Invincible, Garnet-Locke charts the fracturing Sky-Sea while Cael swears a quiet vow: the ship will not merely outrun the end of the world — it will carry its scars home.',
    objective: 'Take the helm of the Epoch-Invincible to sail the Sky-Sea Overworld toward Mist Archipelago.',
    cutsceneId: 'ch2_epoch_launch',
    cutscenes: ['ch2_epoch_launch'],
  },
  {
    id: 'ch3',
    number: 3,
    title: 'III. A Village That Forgot How to Grieve',
    subtitle: '600 AD · Mist Village',
    era: '600',
    zoneId: 'mist_village',
    theme: 'If erasure ends all sorrow, why does the silence feel so cruel?',
    summary: 'In 600 AD, the fog has given the villagers a gentle mercy: nobody cries for the dead because nobody remembers having loved them. Lyra and Vivi-Lucca confront the unbearable peace of forgetting.',
    objective: 'Meet Lyra beneath the Mist lamps and cross north into the Esper Sanctuary.',
    cutsceneId: 'ch3_mist_arrival',
    cutscenes: ['ch3_mist_arrival'],
  },
  {
    id: 'ch4',
    number: 4,
    title: 'IV. The Cathedral of Borrowed Light',
    subtitle: '600 AD · Esper Sanctuary',
    era: '600',
    zoneId: 'esper_sanctuary',
    theme: 'What we call magic is only grief refusing to fade.',
    summary: 'Beneath the sunken glass dome, the Espers reveal what they truly are: crystallized memories of worlds that chose pain over erasure. Cael accepts the remnant burning inside his Gunblade.',
    objective: 'Claim the Esper remnant and step through the Chrono-Rift into 1999 AD.',
    cutsceneId: 'ch4_esper_revelation',
    cutscenes: ['ch4_esper_revelation'],
  },
  {
    id: 'ch5',
    number: 5,
    title: 'V. What the Turbines Drink',
    subtitle: '1999 AD · Midgar-Balamb Slums & Core 0',
    era: '1999',
    zoneId: 'midgar_slums',
    theme: 'Progress built on forgotten lives calls itself mercy.',
    summary: 'Beneath iron plates, Reactor Core 0 distills human memory into clean green light. Melchior-Cid faces the machine he helped invent, while Garnet-Locke vows that no child below Plate 7 will be burned as fuel.',
    objective: 'Descend into Mako Reactor Core 0, gather the Draw stock, and breach the Temporal Rift to ∞ AD.',
    cutsceneId: 'ch5_midgar_descent',
    cutscenes: ['ch5_midgar_descent'],
  },
  {
    id: 'ch6',
    number: 6,
    title: 'VI. Keep the Scar, Keep the Dawn',
    subtitle: '∞ AD · Farplane Steps & Altar of Lavos-Sin',
    era: 'inf',
    zoneId: 'farplane_steps',
    theme: 'A wounded morning is worth a thousand painless nights.',
    summary: 'At the top of the pyrefly stair, Lavos-Sin offers its final argument: let go of the burden of remembering, and nothing will ever hurt again. Together, the party answers with steel, song, and the stubborn refusal to forget.',
    objective: 'Ascend from the Farplane Steps into the Altar and confront Lavos-Sin.',
    cutsceneId: 'ch6_farplane_vigil',
    cutscenes: ['ch6_farplane_vigil', 'epilogue_new_dawn'],
  },
]);

// ---------------------------------------------------------------------------
// 4 Emotional Side Quests
// ---------------------------------------------------------------------------

export const SIDE_QUESTS = Object.freeze([
  {
    id: 'unsent_letter',
    title: 'The Unsent Letter',
    character: 'MOG-IX & Lyra',
    era: '600 AD',
    zoneId: 'mist_village',
    summary: 'Deliver a 400-year-old letter to a mother in Mist Village whose grief Lavos-Sin kindly erased.',
    objective: 'Speak with MOG-IX in Mist Village, then bring the letter to the Esper Sanctuary fountain.',
    reward: { sphereLevels: 2, spell: 'fulllife', amount: 8, gp: 220, partyBonus: { mag: 3 } },
    startCutscene: 'sq_letter_start',
    endCutscene: 'sq_letter_end',
  },
  {
    id: 'furnace_children',
    title: 'Children of the Furnace',
    character: 'Garnet-Locke',
    era: '1999 AD',
    zoneId: 'midgar_slums',
    summary: 'Relight the three chalk-star lanterns beneath Sector VII so the slum children remember what open sky looks like.',
    objective: 'Assist Garnet-Locke in Midgar-Balamb Slums and recover the Turbine Capacitor in Mako Core 0.',
    reward: { sphereLevels: 2, materia: 'hp_absorb', gp: 260, partyBonus: { vit: 4 } },
    startCutscene: 'sq_furnace_start',
    endCutscene: 'sq_furnace_end',
  },
  {
    id: 'seven_skies',
    title: 'Chart of Seven Skies',
    character: 'Garnet-Locke',
    era: '1000 AD',
    zoneId: 'epoch_deck',
    summary: 'Pilot the Epoch-Invincible across the Sky-Sea Overworld and log all five forgotten aerial landmarks.',
    objective: 'Discover all 5 Sky-Sea landmarks, then return to Garnet-Locke on the Epoch-Invincible Deck.',
    reward: { sphereLevels: 3, spell: 'ultima', amount: 8, gp: 340, partyBonus: { spd: 4 } },
    startCutscene: 'sq_skies_start',
    endCutscene: 'sq_skies_end',
  },
  {
    id: 'first_trigger',
    title: 'The First Trigger',
    character: 'Melchior-Cid & Cael',
    era: '1000 AD',
    zoneId: 'epoch_deck',
    summary: 'Re-forge the heart of Cael’s Gunblade using brass tempered in memory — learning why the trigger answers conviction, not anger.',
    objective: 'Hear Melchior-Cid’s confession on the Epoch-Invincible Deck and defeat a battle encounter with a Trigger Crit.',
    reward: { sphereLevels: 2, wxp: 160, gp: 200, partyBonus: { str: 5 } },
    startCutscene: 'sq_trigger_start',
    endCutscene: 'sq_trigger_end',
  },
  {
    id: 'campfire_echoes',
    title: 'Echoes Around the Ember',
    character: 'Cael, Lyra, Vivi-Lucca & Melchior-Cid',
    era: 'All Eras',
    zoneId: 'farplane_steps',
    summary: 'Gather beneath quiet embers across the eras and hear each companion speak the truth they carry into the Farplane.',
    objective: 'Rest at Camp to witness all four fireside vows before crossing into the Altar of Lavos-Sin.',
    reward: { sphereLevels: 3, spell: 'fulllife', amount: 10, gp: 300, partyBonus: { mag: 4, vit: 4 } },
    startCutscene: 'sq_campfire_start',
    endCutscene: 'sq_campfire_end',
  },
  {
    id: 'sky_king_trial',
    title: 'Trial of the Sky King',
    character: 'Garnet-Locke & Cael',
    era: '∞ AD',
    zoneId: 'epoch_deck',
    summary: 'Awaken the forgotten war-automaton Omega Sentinel EX and prove that fragile, remembering hearts outlast eternal machines.',
    objective: 'Accept the Sky-King challenge from the Quest Journal and defeat Omega Sentinel EX.',
    reward: { sphereLevels: 5, materia: 'ultima', spell: 'ultima', amount: 12, gp: 800, partyBonus: { str: 6, spd: 5 } },
    startCutscene: 'sq_sky_king_start',
    endCutscene: 'sq_sky_king_end',
  },
]);

// ---------------------------------------------------------------------------
// 4 Fireside Campfire Scenes (Chrono Trigger × FFIX × FFX Emotional Core)
// ---------------------------------------------------------------------------

export const CAMPFIRE_SCENES = Object.freeze([
  {
    id: 'camp_1',
    cutsceneId: 'camp_1',
    title: 'Embers of What Remains',
    subtitle: 'Cael & Lyra · On Grief and the Shape of Absence',
    era: '1000 AD',
    speakers: ['Cael', 'Lyra'],
    voiceId: 'camp_cael_lyra',
    theme: 'Grief is the receipt proving love was never an illusion.',
    summary: 'After the bells of Zeal fall quiet, Cael and Lyra sit beside low embers and name the fear beneath their bravado: not dying, but waking up in a morning where they no longer miss the people they lost.',
    lines: [
      {
        speaker: 'Lyra',
        actorId: 'lyra',
        title: 'Magitek-Fayth Summoner',
        voiceId: 'camp_cael_lyra',
        jp: 'ねえ、カエル……もし誰かを失った痛みが消えたら、その人と笑った日々まで嘘になってしまうのかな。',
        en: 'Tell me, Cael... if the ache of losing someone ever vanished, would every day we laughed with them turn into a lie?',
      },
      {
        speaker: 'Cael',
        actorId: 'cael',
        title: 'Chrono-Gunblade Knight',
        voiceId: 'camp_cael_lyra',
        jp: '嘘になんかならない。傷が疼くのは、まだ胸の奥でその声が生きているからだ。……俺は、ずっと覚えていたい。',
        en: 'Never. The only reason a scar still stings is because their voice refuses to leave your chest. I want to keep remembering — even when it hurts.',
        choices: [
          { label: '“We carry their names together.” (+VIT/MAG)', reward: { partyBonus: { vit: 2, mag: 2 }, limit: 25 } },
          { label: '“Let grief sharpen our vow.” (+STR)', reward: { partyBonus: { str: 3 }, limit: 25 } },
        ],
      },
    ],
  },
  {
    id: 'camp_2',
    cutsceneId: 'camp_2',
    title: 'How Long Is a Star?',
    subtitle: 'Vivi-Lucca · On Fleeting Time and Borrowed Light',
    era: '600 AD',
    speakers: ['Vivi-Lucca', 'Lyra'],
    voiceId: 'camp_vivi_stars',
    theme: 'A short life spent lighting someone else’s dark is longer than eternity alone.',
    summary: 'Beneath the silver Mist canopy, Vivi-Lucca counts the ticks inside his pocket-chronometer and wonders how much time counts as enough — until the firelight answers for him.',
    lines: [
      {
        speaker: 'Vivi-Lucca',
        actorId: 'vivi',
        title: 'Clockwork Black Mage',
        voiceId: 'camp_vivi_stars',
        jp: 'ねえ……あの星って、もう何百年も前に燃え尽きた光なのかもしれないね。それでも、今こうして僕たちを照らしてる。',
        en: 'Hey... some of those stars might have burned out centuries ago. Yet their light is still crossing the dark just to keep us warm tonight.',
      },
      {
        speaker: 'Vivi-Lucca',
        actorId: 'vivi',
        title: 'Clockwork Black Mage',
        voiceId: 'camp_vivi_stars',
        jp: 'たとえ僕の時間が短くても……誰かの「明日」を一度でも明るくできたなら、それで十分なんだよね。',
        en: 'Even if my own clock runs short... if I can light up someone else’s tomorrow just once, then maybe that’s enough.',
        choices: [
          { label: '“Your light reaches every era.” (+MAG)', reward: { partyBonus: { mag: 3 }, spell: 'haste', amount: 4 } },
          { label: '“We’ll watch the sunrise with you.” (+HP)', reward: { healFull: true, limit: 35 } },
        ],
      },
    ],
  },
  {
    id: 'camp_3',
    cutsceneId: 'camp_3',
    title: 'No Map Owns the Wind',
    subtitle: 'Garnet-Locke · On Freedom and Sky-Pirate Vows',
    era: '1999 AD',
    speakers: ['Garnet-Locke', 'Cael'],
    voiceId: 'camp_garnet_sky',
    theme: 'A sky-pirate’s compass does not point north — it points toward whoever is still locked below.',
    summary: 'High above the rust clouds on the Epoch’s bow, Garnet-Locke confesses why she stole her first airship: not for gold, but so no empire could ever declare the horizon off-limits again.',
    lines: [
      {
        speaker: 'Garnet-Locke',
        actorId: 'garnet',
        title: 'Sky-Pirate Time Thief',
        voiceId: 'camp_garnet_sky',
        jp: '俺が最初に盗んだのは宝石じゃない。鉄の天井の下で泣いてた妹に、ひとひらの本物の青空を見せたかっただけだ。',
        en: 'The first thing I ever stole wasn’t gold. I just wanted my sister, crying beneath an iron ceiling, to see one honest scrap of blue sky.',
      },
      {
        speaker: 'Garnet-Locke',
        actorId: 'garnet',
        title: 'Sky-Pirate Time Thief',
        voiceId: 'camp_garnet_sky',
        jp: 'だから誓うよ、相棒。どの時代にも、俺たちが飛び越えていい自由な風を残してやる！',
        en: 'So here’s my vow, partner. In every era we touch, we’re leaving behind a sky no crown and no machine gets to fence in!',
        choices: [
          { label: '“To open skies and unbroken vows.” (+SPD)', reward: { partyBonus: { spd: 3 }, limit: 25 } },
          { label: '“We’ll steal back every lost dawn.” (+STR)', reward: { partyBonus: { str: 2, spd: 1 }, gp: 150 } },
        ],
      },
    ],
  },
  {
    id: 'camp_4',
    cutsceneId: 'camp_4',
    title: 'The Smith’s Unforgiven Blade',
    subtitle: 'Melchior-Cid · A Confession in the Ember-Light',
    era: '∞ AD',
    speakers: ['Melchior-Cid', 'Cael'],
    voiceId: 'camp_melchior_oath',
    theme: 'Making amends is harder than forging steel — yet only the hand that built a cage knows where the hinge hides.',
    summary: 'Before the final ascent on the Farplane Steps, Melchior-Cid lays down his hammer and reveals he authored both the first Mako valve and the Chrono-Gunblade — hoping one day a younger heart would use the blade to unmake his mistake.',
    lines: [
      {
        speaker: 'Melchior-Cid',
        actorId: 'melchior',
        title: 'Elder Smith & Airship Engineer',
        voiceId: 'camp_melchior_oath',
        jp: '許してくれとは言わん、カエル。わしは人の痛みをエネルギーに変える扉を開けた張本人だ。……だが、それを閉じる刃もお前に託したかった。',
        en: 'I won’t beg you to forgive me, Cael. I was the fool who bolted open the valve that turned human grief into power. Yet I forged that Gunblade hoping someone brave would finally close it.',
      },
      {
        speaker: 'Melchior-Cid',
        actorId: 'melchior',
        title: 'Elder Smith & Airship Engineer',
        voiceId: 'camp_melchior_oath',
        jp: '行け。年寄りの後悔まで背負うな……お前たちの手なら、きっと壊れた時をもう一度、人の手に取り戻せる。',
        en: 'Go on now. Don’t drag an old man’s guilt up those stairs. With hands like yours, broken time can belong to living hearts once more.',
        choices: [
          { label: '“Then watch us close that valve for good.” (+STR/VIT)', reward: { partyBonus: { str: 3, vit: 2 }, limit: 40 } },
          { label: '“Forge the next morning with us.” (+SPHERE)', reward: { sphereLevels: 1, healFull: true } },
        ],
      },
    ],
  },
]);

// ---------------------------------------------------------------------------
// 3 Distinct Philosophical Endings
// ---------------------------------------------------------------------------

export const ENDINGS = Object.freeze({
  dawn_of_scars: {
    id: 'dawn_of_scars',
    title: 'Dawn of Scars',
    subtitle: 'True Ending · Carrying Every Memory Forward',
    accent: '#fde047',
    theme: 'To love a fragile world is to accept the weight of remembering it.',
    criteria: 'Awaken deep campfire bonds, chart the skies, and refuse the comfort of forgetting.',
    voiceId: 'ending_true_dawn',
    summary: 'Lavos-Sin’s silent cathedral collapses into a million golden pyreflies that do not vanish — they rain back across 600 AD, 1000 AD, and 1999 AD as restored memory. The mother in Mist Village finally weeps and remembers her son’s name. Beneath Sector VII, chalk stars glow beneath an opening cloudbank. None of the scars disappear, and yet every bell in Zeal rings every note at last.',
    epilogue: 'Years later, children trace the rusted compass of the Epoch-Invincible moored above Lindblum harbor. Whenever someone asks why the old crew never erased the bad years from history, Cael rests a hand on his quiet Gunblade and smiles: “Because those are the pages where we learned who we were.”',
    jp: '傷も涙も、全部抱えたまま朝を迎えよう。……聴こえるか、俺たちの鐘が鳴り始めた。',
    en: 'Let’s greet the morning holding every scar and every tear together. Listen — our bell is finally ringing.',
  },
  sevenfold_balance: {
    id: 'sevenfold_balance',
    title: 'Sevenfold Balance',
    subtitle: 'Chronicle Ending · Hope Woven Across All Eras',
    accent: '#38bdf8',
    theme: 'When timelines stop devouring one another, every century gets to grow old.',
    criteria: 'Defeat Lavos-Sin and reunite the Sevenfold Crystals across the fractured eras.',
    voiceId: 'ending_true_dawn',
    summary: 'With the Hollow Architect silenced, the four eras untangle into parallel rivers fed by the same quiet spring. Espers slip peacefully back into glass legends, Reactor Core 0 dims to a gentle lantern glow, and the sky-trade routes reopen between Zeal and Mist. The world is smaller than legend promised, and infinitely kinder than history feared.',
    epilogue: 'MOG-IX opens a brass post-office spanning four centuries. Sometimes a letter arrives three hundred years early, smelling of pine rain and ozone — signed simply: “Keep the lamps burning until we meet.”',
    jp: '四つの時代はもう奪い合わない。それぞれの空の下で、きっと新しい歌が生まれる。',
    en: 'The four eras no longer steal from one another. Beneath each separate sky, a new song will surely begin.',
  },
  quiet_mercy: {
    id: 'quiet_mercy',
    title: 'The Quiet Mercy',
    subtitle: 'Bittersweet Ending · Peace Bought by Partial Erasure',
    accent: '#c084fc',
    theme: 'Sometimes survival chooses a gentler sleep over the truth.',
    criteria: 'End Lavos-Sin swiftly before gathering the deeper bonds and lost wonders of the world.',
    voiceId: 'ending_true_dawn',
    summary: 'Lavos-Sin falls, yet part of its lullaby lingers inside the Mist. The sharpest wounds soften into hazy watercolor dreams; people smile easily at sunrise, unaware of the names missing from the banquet table. The world is saved — peaceful, warm, and faintly hollow, like a familiar song missing its final chord.',
    epilogue: 'On the upper deck of the docked Epoch-Invincible, Lyra finds a pressed wildflower tucked inside an unopened diary. She doesn’t remember whose handwriting fills the margins — only that reading the last line makes her eyes fill with quiet, grateful tears.',
    jp: '痛みは少しだけ薄れた。……なのにどうしてだろう、この胸の余白が今でも少しだけ温かい。',
    en: 'The pain grew a little softer. Yet somehow, the empty space left in my chest still feels faintly warm.',
  },
});

// ---------------------------------------------------------------------------
// 10 World Codex Entries (Lore & Philosophical Architecture)
// ---------------------------------------------------------------------------

export const WORLD_CODEX = Object.freeze([
  {
    id: 'mercy_of_erasure',
    title: 'The Mercy of Erasure',
    category: 'Philosophy',
    era: 'All Eras',
    epigraph: '“Why call it a curse to take away a memory that only makes you bleed?” — Lavos-Sin',
    summary: 'Lavos-Sin does not conquer by fire alone. Its truest weapon is a gentle psychic tide that trims away grief, unkept promises, and the names of the dead — leaving smiling towns with empty chairs no one questions.',
    philosophy: 'The central conflict of CHRONO AETHER asks whether suffering can be excised without excising love itself. To erase the wound, the Hollow Architect must erase the hand that held yours while it hurt.',
    crossRef: 'ch3_mist_arrival',
  },
  {
    id: 'chrono_remnants',
    title: 'Chrono-Remnants',
    category: 'Chronology',
    era: '1000 AD / ∞ AD',
    epigraph: '“Time does not break cleanly. It splinters into habits people refuse to drop.”',
    summary: 'When an era is overwritten by the Hollow Architect, echoes of its strongest vows refuse to dissolve. These luminous fragments — Draw Points, unsent letters, and ringing bells — anchor the fractured timelines together.',
    philosophy: 'Chrono-Remnants prove that history is not merely what happened, but what someone cared enough to carry forward after the clock struck midnight.',
    crossRef: 'ch1_zeal_opening',
  },
  {
    id: 'sevenfold_crystals',
    title: 'Sevenfold Crystals',
    category: 'Mythology',
    era: 'All Eras',
    epigraph: '“Seven chords keep the planet turning; silence even one, and winter forgets how to thaw.”',
    summary: 'Ancient harmonic prisms spanning Zeal-Lindblum, Mist Archipelago, the Mako Spire, and the Farplane. Each crystal stores one facet of human resolve: wonder, grief, curiosity, defiance, mercy, craft, and dawn.',
    philosophy: 'Their seven-note leitmotif binds every era’s music together — symbolizing that no single virtue can save a timeline alone.',
    crossRef: 'ch1_zeal_opening',
  },
  {
    id: 'lifestream_memory',
    title: 'Lifestream Memory',
    category: 'Metaphysics',
    era: '1999 AD',
    epigraph: '“Green light in a glass tube is just a lullaby forced to turn a turbine.” — Lyra',
    summary: 'Beneath stone and steel flows a river of living consciousness composed of every forgotten song, dream, and farewell. In 1999 AD, Reactor Core 0 compresses that current into industrial power.',
    philosophy: 'Inspired by FFVII’s Lifestream and FFX’s Pyreflies, memory in this world is finite and sacred: burning it for comfort mortgages tomorrow’s soul.',
    crossRef: 'ch5_midgar_descent',
  },
  {
    id: 'epoch_invincible',
    title: 'Epoch-Invincible',
    category: 'Airships',
    era: '1000 AD',
    epigraph: '“Half clockwork cathedral, half pirate brig — built to argue with gravity and calendars.” — Garnet-Locke',
    summary: 'Forged by Melchior-Cid from memory-brass, canvas sails, and twin winged nacelle turbines, the Epoch-Invincible rides both the high-altitude trade winds of the Sky-Sea and the narrow wakes between centuries.',
    philosophy: 'A vessel is only free when its compass refuses empires. Where the Spire builds ceilings, the Epoch remembers horizons.',
    crossRef: 'ch2_epoch_launch',
  },
  {
    id: 'lavos_sin',
    title: 'Lavos-Sin',
    category: 'Antagonist',
    era: '∞ AD',
    epigraph: '“It does not hate us. That is why it is so terrifying.” — Melchior-Cid',
    summary: 'Born from the union of an ancient star-parasite and centuries of unmourned guilt, the Hollow Architect absorbs the grief of dying eras and offers stillness in return — turning the End of Time into a painless mausoleum.',
    philosophy: 'Because Lavos-Sin genuinely believes forgetting is kindness, defeating it requires not just strength, but an honest answer to its question: why keep a broken morning?',
    crossRef: 'ch6_farplane_vigil',
  },
  {
    id: 'esper_sovereignty',
    title: 'Esper Sovereignty',
    category: 'Entities',
    era: '600 AD',
    epigraph: '“We are not gods. We are the promise an older world left locked inside crystal.” — Shiva-Lifestream',
    summary: 'Ifrit-Magitek, Shiva-Lifestream, Phoenix-Fayth, and Bahamut-Chronos are crystallized sovereigns of eras that refused to vanish silently. When bonded to a mortal heart, they answer in fire, frost, rebirth, and star-nova.',
    philosophy: 'To summon an Esper is not to command a servant — it is to borrow the courage of a civilization that stood its ground before yours.',
    crossRef: 'ch4_esper_revelation',
  },
  {
    id: 'skies_of_arcadia',
    title: 'The Skies of Arcadia',
    category: 'Geography',
    era: '1000 AD',
    epigraph: '“Five old wonders sleep past the thunderheads — wait till you see the cloud-whale breathe.” — Garnet-Locke',
    summary: 'Above the storm-floor lies an endless ocean of sunlit trade clouds linking floating islands: Zeal-Lindblum, Mist Archipelago, Spire of Ash, and the Farplane Rift. Ancient wrecks and beacons drift between them.',
    philosophy: 'Discovery is an act of defiance against erasure. Every landmark charted on Garnet’s map becomes a place time can no longer pretend never existed.',
    crossRef: 'sq_skies_start',
  },
  {
    id: 'gunblade_resonance',
    title: 'Gunblade Resonance',
    category: 'Craft',
    era: '1000 AD',
    epigraph: '“A trigger does not make a sword louder. It asks the wielder what they mean by striking.” — Melchior-Cid',
    summary: 'Cael’s weapon marries memory-brass steel with a percussive harmonic chamber. Squeezing the trigger at the exact apex of the arc sends a shockwave along the blade — multiplying force through calm conviction.',
    philosophy: 'In gameplay as in lore, the Gunblade rejects button-mashing rage. Only listening for the right heartbeat lets steel ring true.',
    crossRef: 'sq_trigger_start',
  },
  {
    id: 'omega_protocol',
    title: 'Omega Protocol',
    category: 'Superboss',
    era: '∞ AD',
    epigraph: '“Directive Zero: preserve the archive. Eliminate any variable capable of regret.”',
    summary: 'A forgotten sentinel constructed to enforce history’s cleanest edit. Sealed behind the Seventh Seal with an Aether Core, Refraction Shield, and Wave-Motion Cannon, Omega Sentinel EX waits to judge whether fragile memory deserves survival.',
    philosophy: 'Omega represents perfection without warmth — a flawless machine that cannot comprehend why a scarred team refuses to surrender.',
    crossRef: 'sq_sky_king_start',
  },
]);

// ---------------------------------------------------------------------------
// Voiced Multi-Line Cutscenes (28 Exact Voice-Over Director voiceIds)
// ---------------------------------------------------------------------------

export const CUTSCENES = Object.freeze({
  ch1_zeal_opening: [
    {
      speaker: 'Cael',
      actorId: 'cael',
      title: 'Chrono-Gunblade Knight',
      voiceId: 'story_ch1_cael_oath',
      jp: '忘れることが救いなら、俺は救われたくない。傷ごと、この刃で明日へ連れていく。',
      en: 'If forgetting is mercy, then I refuse to be saved. I will carry every scar into tomorrow on this blade.',
    },
    {
      speaker: 'Melchior-Cid',
      actorId: 'melchior',
      title: 'Elder Smith & Airship Engineer',
      voiceId: 'story_ch1_melchior_gate',
      jp: '門の向こうで時が泣いているぞ、カエル。七つの水晶が揃わぬうちに、誰かの昨日がまた消える。',
      en: 'Time is weeping beyond that gate, Cael. Before the seven crystals align, someone else’s yesterday vanishes again.',
    },
    {
      speaker: 'Lyra',
      actorId: 'lyra',
      title: 'Magitek-Fayth Summoner',
      voiceId: 'story_ch1_lyra_dream',
      jp: '昨夜、名前を思い出せない人の夢を見たの。朝になっても、胸だけずっと温かかった。',
      en: 'Last night I dreamed of someone whose name I couldn’t recall. Even after dawn, my chest stayed warm.',
      choices: [
        { label: '“Then we’ll go find their name.”', reward: { partyBonus: { mag: 2 }, limit: 20 } },
        { label: '“Hold onto that warmth — it’s our compass.”', reward: { partyBonus: { str: 2 }, limit: 20 } },
      ],
    },
  ],

  ch2_epoch_launch: [
    {
      speaker: 'Garnet-Locke',
      actorId: 'garnet',
      title: 'Sky-Pirate Time Thief',
      voiceId: 'story_ch2_garnet_sky',
      jp: '帆を張れ！ 雲の海の向こうには、まだ地図に消されていない空がきっと残ってる！',
      en: 'Raise the sails! Past this sea of clouds, there’s still a sky nobody has wiped off the map!',
    },
    {
      speaker: 'Cael',
      actorId: 'cael',
      title: 'Chrono-Gunblade Knight',
      voiceId: 'story_ch2_cael_horizon',
      jp: '……風が変わったな。行こう、エポック＝インビンシブル。俺たちの記憶がまだ消えないうちに。',
      en: 'The wind just turned. Fly, Epoch-Invincible — before our memories run out of sky.',
    },
  ],

  ch3_mist_arrival: [
    {
      speaker: 'Lyra',
      actorId: 'lyra',
      title: 'Magitek-Fayth Summoner',
      voiceId: 'story_ch3_mist_arrival',
      jp: '霧の奥で、誰も泣いていないのに……どうしてこんなに寂しいんだろう。',
      en: 'Nobody is crying inside this mist... so why does it ache like a funeral?',
    },
    {
      speaker: 'Lyra',
      actorId: 'lyra',
      title: 'Magitek-Fayth Summoner',
      voiceId: 'story_ch3_lyra_forgetting',
      jp: 'お母さんがね、息子の名前を忘れたって笑っていたの。……そんな優しさ、私は許せない。',
      en: 'A mother just smiled and told me she forgot her son’s name. I can’t forgive a kindness like that.',
    },
    {
      speaker: 'Vivi-Lucca',
      actorId: 'vivi',
      title: 'Clockwork Black Mage',
      voiceId: 'story_ch3_vivi_stars',
      jp: 'ねぇ、僕たちの時間が止まっても……誰かが空を見上げたなら、星はちゃんと光ってるよね？',
      en: 'Hey — even if our time stops... as long as someone looks up, the stars keep shining, right?',
      choices: [
        { label: '“You’ll shine longer than any clock.”', reward: { partyBonus: { mag: 3 }, spell: 'curaga', amount: 6 } },
        { label: '“We won’t let your sky go dark.”', reward: { partyBonus: { str: 3 }, limit: 25 } },
      ],
    },
  ],

  ch4_esper_revelation: [
    {
      speaker: 'Vivi-Lucca',
      actorId: 'vivi',
      title: 'Clockwork Black Mage',
      voiceId: 'story_ch4_esper_truth',
      jp: '幻獣は神様なんかじゃない。……消えたくなかった人たちが、最後に残した灯りなんだ。',
      en: 'The Espers aren’t gods at all... they’re the last lanterns left behind by people who refused to disappear.',
    },
    {
      speaker: 'Cael',
      actorId: 'cael',
      title: 'Chrono-Gunblade Knight',
      voiceId: 'story_ch4_cael_remnant',
      jp: 'ならば受け取ろう。重いなら重いほどいい――それが、俺たちがここに生きた証だ。',
      en: 'Then I’ll take that weight. Let it be heavy — that’s how we know we really lived here.',
    },
  ],

  ch5_midgar_descent: [
    {
      speaker: 'Garnet-Locke',
      actorId: 'garnet',
      title: 'Sky-Pirate Time Thief',
      voiceId: 'story_ch5_midgar_ash',
      jp: '鉄の空の下でも、誰かがチョークで星を描いてる。……まだ、負けてなんかない。',
      en: 'Even beneath an iron sky, somebody is still drawing stars in chalk. We haven’t lost yet.',
    },
    {
      speaker: 'Melchior-Cid',
      actorId: 'melchior',
      title: 'Elder Smith & Airship Engineer',
      voiceId: 'story_ch5_melchior_regret',
      jp: '最初の炉を作った時、わしは冬を終わらせるつもりだった。……人の心まで燃やすとは知らずにな。',
      en: 'When I built the first furnace, I only meant to end winter. I never knew it would burn human hearts for fuel.',
    },
    {
      speaker: 'Garnet-Locke',
      actorId: 'garnet',
      title: 'Sky-Pirate Time Thief',
      voiceId: 'story_ch5_garnet_vow',
      jp: '後悔なら後で聞かせてやる、じいさん。今はあの炉の向こうから、全員の明日を盗み返す！',
      en: 'Save the guilt for after, old man. Right now we’re stealing everyone’s tomorrow back from that core!',
    },
  ],

  ch6_farplane_vigil: [
    {
      speaker: 'Vivi-Lucca',
      actorId: 'vivi',
      title: 'Clockwork Black Mage',
      voiceId: 'story_ch6_farplane_camp',
      jp: '怖いけど……一人じゃないから、最後まで歩いていけそうだよ。ありがとう、みんな。',
      en: 'I’m still scared... but I’m not alone, so I think I can walk all the way to the end. Thank you, everyone.',
    },
    {
      speaker: 'Lyra',
      actorId: 'lyra',
      title: 'Magitek-Fayth Summoner',
      voiceId: 'story_ch6_lyra_answer',
      jp: '朝が来たら、また痛みも戻ってくる。それでも私は――あなたの名前を覚えていたい。',
      en: 'When morning comes, the pain will return with it. Even so... I want to remember your name.',
    },
    {
      speaker: 'Lavos-Sin',
      actorId: 'lavos',
      title: 'The Hollow Architect',
      voiceId: 'story_ch6_lavos_mercy',
      jp: '愚かなり、記憶の囚人よ。我が静寂に身を委ねれば、二度と誰も失わぬというのに。',
      en: 'Foolish prisoners of memory. Surrender to my silence, and none of you will ever lose anything again.',
      choices: [
        { label: '“Then we’ll lose, weep, and begin again!”', reward: { limit: 100, healFull: true } },
        { label: '“Silence isn’t peace — it’s an empty room.”', reward: { sphereLevels: 2, healFull: true } },
      ],
    },
  ],

  epilogue_new_dawn: [
    {
      speaker: 'Cael',
      actorId: 'cael',
      title: 'Chrono-Gunblade Knight',
      voiceId: 'story_epilogue_cael',
      jp: '……聴こえるか、ライラ。鐘が、やっと全部の音を鳴らし始めた。俺たちの朝だ。',
      en: 'Hear that, Lyra? The bell is finally ringing every note again. It’s our morning.',
    },
  ],

  npc_melchior_greet: [
    {
      speaker: 'Melchior-Cid',
      actorId: 'melchior',
      title: 'Elder Smith & Airship Engineer',
      voiceId: 'npc_melchior_greet',
      jp: 'おお、カエルか。刃の調子はどうだ？ 時代を渡る前に、装備とスフィアを見直しておけよ。',
      en: 'Ah, Cael. How’s the edge holding up? Check your Materia and Sphere Grid before leaping another era.',
    },
  ],

  npc_mog_greet: [
    {
      speaker: 'MOG-IX',
      actorId: 'mog',
      title: 'Dimensional Mail-Moogle',
      voiceId: 'npc_mog_greet',
      jp: 'クポッ！ 手紙も時代も、届けたい相手がいるから重たくなるんだクポ！',
      en: 'Kupo! Letters and eras only feel heavy because somebody still wants them delivered!',
    },
  ],

  npc_mog_hint: [
    {
      speaker: 'MOG-IX',
      actorId: 'mog',
      title: 'Dimensional Mail-Moogle',
      voiceId: 'npc_mog_hint',
      jp: 'ラヴォス＝シンの翼を先に折るクポ！ トリガーを合わせれば、きっと光が通るクポ！',
      en: 'Break Lavos-Sin’s wings first, kupo! Time your Gunblade Trigger and the dawn will cut right through!',
    },
  ],

  sq_letter_start: [
    {
      speaker: 'MOG-IX',
      actorId: 'mog',
      title: 'Dimensional Mail-Moogle',
      voiceId: 'sq_letter_start',
      jp: 'クポ……四百年前の封筒なんだクポ。宛先の人はもう、自分の息子の顔を忘れてしまっているクポ。',
      en: 'Kupo... this envelope is four hundred years old. The woman it’s addressed to already forgot her son’s face.',
    },
  ],

  sq_letter_end: [
    {
      speaker: 'Lyra',
      actorId: 'lyra',
      title: 'Magitek-Fayth Summoner',
      voiceId: 'sq_letter_end',
      jp: '……泣いてもいいんだよ。その涙は、確かに愛していたっていう約束だから。',
      en: 'It’s okay to cry. Those tears are proof that your love was real.',
    },
  ],

  sq_furnace_start: [
    {
      speaker: 'Garnet-Locke',
      actorId: 'garnet',
      title: 'Sky-Pirate Time Thief',
      voiceId: 'sq_furnace_start',
      jp: 'スラムの子どもたちがね、空を忘れないようにランプを集めてるんだ。手伝ってくれないか？',
      en: 'The kids in the slums are gathering lanterns so they won’t forget the sky. Lend me a hand?',
    },
  ],

  sq_furnace_end: [
    {
      speaker: 'Garnet-Locke',
      actorId: 'garnet',
      title: 'Sky-Pirate Time Thief',
      voiceId: 'sq_furnace_end',
      jp: 'ほら、笑ってる。……こんな小さな灯りでも、炉の緑よりずっと温かいな。',
      en: 'Look at them smiling... even a tiny lamp like that burns warmer than the whole reactor.',
    },
  ],

  sq_skies_start: [
    {
      speaker: 'Garnet-Locke',
      actorId: 'garnet',
      title: 'Sky-Pirate Time Thief',
      voiceId: 'sq_skies_start',
      jp: '空の海には五つの古い奇跡が眠ってる。エポックで全部見つけ出そう、相棒！',
      en: 'Five old wonders are sleeping across the Sky-Sea. Let’s chart every last one aboard the Epoch, partner!',
    },
  ],

  sq_skies_end: [
    {
      speaker: 'Garnet-Locke',
      actorId: 'garnet',
      title: 'Sky-Pirate Time Thief',
      voiceId: 'sq_skies_end',
      jp: 'これで俺たちの地図は誰にも消させない。……空は、ちゃんとここにあったんだな。',
      en: 'Nobody gets to erase our chart now. The sky was really here all along.',
    },
  ],

  sq_trigger_start: [
    {
      speaker: 'Melchior-Cid',
      actorId: 'melchior',
      title: 'Elder Smith & Airship Engineer',
      voiceId: 'sq_trigger_start',
      jp: '引き金は怒りで引くものじゃない。守りたい声を聴いた瞬間に、自然と鳴るものだ。',
      en: 'You don’t pull the trigger out of anger. It rings on its own the moment you hear the voice you want to keep.',
    },
  ],

  sq_trigger_end: [
    {
      speaker: 'Cael',
      actorId: 'cael',
      title: 'Chrono-Gunblade Knight',
      voiceId: 'sq_trigger_end',
      jp: '聴こえたよ、メルキオール。……この一撃は、忘れたくないすべての人のために。',
      en: 'I heard it, Melchior. This strike is for everyone who refused to be forgotten.',
    },
  ],

  camp_1: CAMPFIRE_SCENES[0].lines,
  camp_2: CAMPFIRE_SCENES[1].lines,
  camp_3: CAMPFIRE_SCENES[2].lines,
  camp_4: CAMPFIRE_SCENES[3].lines,

  sq_campfire_start: [
    {
      speaker: 'Lyra',
      actorId: 'lyra',
      title: 'Magitek-Fayth Summoner',
      voiceId: 'camp_cael_lyra',
      jp: '最後の扉を開ける前に、少しだけ焚き火のそばで話そう。……みんなの本当の声を、ちゃんと覚えておきたいから。',
      en: 'Before we open that final door, let’s sit by the fire for a little while. I want to remember every one of your honest voices.',
    },
  ],

  sq_campfire_end: [
    {
      speaker: 'Cael',
      actorId: 'cael',
      title: 'Chrono-Gunblade Knight',
      voiceId: 'camp_cael_lyra',
      jp: '聞いたぞ、みんなの誓い。……もう迷わない。俺たちの火は、絶対に消させない。',
      en: 'I heard every vow you made tonight. I won’t hesitate anymore — nobody is putting out our fire.',
    },
  ],

  sq_sky_king_start: [
    {
      speaker: 'Garnet-Locke',
      actorId: 'garnet',
      title: 'Sky-Pirate Time Thief',
      voiceId: 'camp_garnet_sky',
      jp: '第七の封印の奥で、古い鉄の審判者が目を覚ました！ 俺たちの「覚えている力」が本物かどうか、ぶつけてやろうぜ！',
      en: 'Beyond the Seventh Seal, an ancient iron judge just woke up! Let’s show it what fragile, remembering hearts can hit like!',
    },
  ],

  sq_sky_king_end: [
    {
      speaker: 'Cael',
      actorId: 'cael',
      title: 'Chrono-Gunblade Knight',
      voiceId: 'ending_true_dawn',
      jp: 'オメガですら俺たちの記憶は消せなかった。……さあ、どんな夜明けでも迎えに行ける。',
      en: 'Not even Omega could erase what we carry. Come on — we’re ready to meet any dawn that waits.',
    },
  ],
});
