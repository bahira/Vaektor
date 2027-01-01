// CHRONO AETHER — Modular JRPG Data Catalog
// Status Effects, Items, Equipment (28 pcs), Melchior-Cid Forge Recipes (6),
// Materials, Bestiary (6), Campfire Scenes & Endings.

const f = Object.freeze;

// ---------------------------------------------------------------------------
// 1. Nine Tactical Status Effects
// ---------------------------------------------------------------------------
export const STATUS_EFFECTS = f({
  haste: f({
    id: 'haste',
    name: 'Haste',
    shortLabel: 'HST',
    color: '#c084fc',
    positive: true,
    desc: 'Accelerates CTB turn speed by +42%.',
  }),
  slow: f({
    id: 'slow',
    name: 'Slow',
    shortLabel: 'SLW',
    color: '#94a3b8',
    positive: false,
    desc: 'Reduces CTB turn speed by -35%.',
  }),
  protect: f({
    id: 'protect',
    name: 'Protect',
    shortLabel: 'PRT',
    color: '#60a5fa',
    positive: true,
    desc: 'Halves incoming physical damage.',
  }),
  shell: f({
    id: 'shell',
    name: 'Shell',
    shortLabel: 'SHL',
    color: '#34d399',
    positive: true,
    desc: 'Halves incoming magical damage.',
  }),
  regen: f({
    id: 'regen',
    name: 'Regen',
    shortLabel: 'RGN',
    color: '#4ade80',
    positive: true,
    desc: 'Restores 8% Max HP each turn.',
  }),
  poison: f({
    id: 'poison',
    name: 'Poison',
    shortLabel: 'PSN',
    color: '#a855f7',
    positive: false,
    desc: 'Deals 8% Max HP damage each turn.',
  }),
  blind: f({
    id: 'blind',
    name: 'Blind',
    shortLabel: 'BLD',
    color: '#64748b',
    positive: false,
    desc: 'Lowers physical hit accuracy.',
  }),
  silence: f({
    id: 'silence',
    name: 'Silence',
    shortLabel: 'SIL',
    color: '#fb7185',
    positive: false,
    desc: 'Prevents casting Materia and Magic skills.',
  }),
  stagger: f({
    id: 'stagger',
    name: 'Stagger',
    shortLabel: 'BRK',
    color: '#facc15',
    positive: false,
    desc: 'Guard shattered! Takes 1.8x damage and CTB is pushed back.',
  }),
});

export const NEGATIVE_STATUS_IDS = f(['slow', 'poison', 'blind', 'silence', 'stagger']);

// ---------------------------------------------------------------------------
// 2. Consumable Items (9 classic JRPG staples)
// ---------------------------------------------------------------------------
export const ITEMS_CATALOG = f({
  potion: f({
    id: 'potion',
    name: 'Potion',
    price: 50,
    kind: 'heal_hp',
    power: 180,
    desc: 'Restores 180 HP to an ally.',
  }),
  hi_potion: f({
    id: 'hi_potion',
    name: 'Hi-Potion',
    price: 150,
    kind: 'heal_hp',
    power: 450,
    desc: 'Restores 450 HP to an ally.',
  }),
  x_potion: f({
    id: 'x_potion',
    name: 'X-Potion',
    price: 420,
    kind: 'heal_hp_full',
    power: 9999,
    desc: 'Fully restores an ally’s HP.',
  }),
  ether: f({
    id: 'ether',
    name: 'Ether',
    price: 180,
    kind: 'heal_mp',
    power: 80,
    desc: 'Restores 80 MP to an ally.',
  }),
  elixir: f({
    id: 'elixir',
    name: 'Elixir',
    price: 900,
    kind: 'full_restore',
    power: 9999,
    desc: 'Fully restores HP & MP and cures all negative statuses.',
  }),
  phoenix_down: f({
    id: 'phoenix_down',
    name: 'Phoenix Down',
    price: 260,
    kind: 'revive',
    power: 0.5,
    desc: 'Revives a fallen ally with 50% Max HP.',
  }),
  remedy: f({
    id: 'remedy',
    name: 'Remedy',
    price: 140,
    kind: 'cure_status',
    power: 1,
    desc: 'Cures Slow, Poison, Blind, and Silence.',
  }),
  chrono_hourglass: f({
    id: 'chrono_hourglass',
    name: 'Chrono Hourglass',
    price: 380,
    kind: 'party_haste',
    power: 3,
    desc: 'Grants Haste & Regen to the active party for 3 turns.',
  }),
  hero_drink: f({
    id: 'hero_drink',
    name: 'Hero Drink',
    price: 550,
    kind: 'hero_boost',
    power: 1,
    desc: 'Grants Protect, Shell, Haste & +40% Limit to an ally.',
  }),
});

// ---------------------------------------------------------------------------
// 3. Forge Materials
// ---------------------------------------------------------------------------
export const MATERIALS_CATALOG = f({
  aether_shard: f({ id: 'aether_shard', name: 'Aether Shard', color: '#38bdf8', desc: 'Crystallized timeline residue from Zeal sentinels.' }),
  magitek_core: f({ id: 'magitek_core', name: 'Magitek Core', color: '#fb923c', desc: 'Warm Mako turbine salvaged from armored walkers.' }),
  chrono_brass: f({ id: 'chrono_brass', name: 'Chrono Brass', color: '#facc15', desc: 'Self-repairing horological alloy from 1000 AD.' }),
  fayth_tear: f({ id: 'fayth_tear', name: 'Fayth Tear', color: '#f472b6', desc: 'Luminous pearl condensed from remembered prayers.' }),
  void_ember: f({ id: 'void_ember', name: 'Void Ember', color: '#fb7185', desc: 'Still-glowing spark drawn from the Farplane rift.' }),
});

// ---------------------------------------------------------------------------
// 4. Equipment Catalog — 28 pieces (12 Weapons, 8 Armors, 8 Accessories)
// ---------------------------------------------------------------------------
export const EQUIPMENT_CATALOG = f({
  // --- Weapons (12: 3 per hero) ---
  revolver_gunblade: f({
    id: 'revolver_gunblade',
    name: 'Revolver Gunblade',
    slot: 'weapon',
    heroId: 'cael',
    price: 220,
    stats: f({ str: 4, spd: 1 }),
    desc: 'Standard Zeal-Balamb trigger blade.',
  }),
  lionheart_mk2: f({
    id: 'lionheart_mk2',
    name: 'Lionheart Mk.II',
    slot: 'weapon',
    heroId: 'cael',
    price: 680,
    stats: f({ str: 14, mag: 4, spd: 3 }),
    passive: 'trigger_boost',
    desc: 'Reinforced firing chamber boosting Trigger critical power.',
  }),
  chronoblade_ultima: f({
    id: 'chronoblade_ultima',
    name: 'Chronoblade Ultima',
    slot: 'weapon',
    heroId: 'cael',
    price: 2400,
    stats: f({ str: 28, mag: 12, spd: 8, maxHp: 120 }),
    passive: 'ultimate_edge',
    desc: 'Sevenfold-tempered Gunblade that carves straight through time.',
  }),

  oak_fayth_staff: f({
    id: 'oak_fayth_staff',
    name: 'Oak Fayth Staff',
    slot: 'weapon',
    heroId: 'lyra',
    price: 200,
    stats: f({ mag: 4, maxMp: 12 }),
    desc: 'Carved sanctuary staff humming faintly with prayer.',
  }),
  seraphim_rod: f({
    id: 'seraphim_rod',
    name: 'Seraphim Rod',
    slot: 'weapon',
    heroId: 'lyra',
    price: 660,
    stats: f({ mag: 15, vit: 4, maxMp: 35 }),
    passive: 'heal_boost',
    desc: 'Crowned with silver wings that amplify restorative hymns.',
  }),
  nirvana_astrolabe: f({
    id: 'nirvana_astrolabe',
    name: 'Nirvana Astrolabe',
    slot: 'weapon',
    heroId: 'lyra',
    price: 2350,
    stats: f({ mag: 30, vit: 8, spd: 6, maxMp: 80 }),
    passive: 'auto_regen',
    desc: 'Ultimate celestial staff aligning all seven memory planes.',
  }),

  brass_clock_rod: f({
    id: 'brass_clock_rod',
    name: 'Brass Clock Rod',
    slot: 'weapon',
    heroId: 'vivi',
    price: 210,
    stats: f({ mag: 5, spd: 1 }),
    desc: 'Ticking arcane conduit built in Lindblum’s workshops.',
  }),
  meteor_conduit: f({
    id: 'meteor_conduit',
    name: 'Meteor Conduit',
    slot: 'weapon',
    heroId: 'vivi',
    price: 690,
    stats: f({ mag: 17, maxMp: 30 }),
    passive: 'stagger_boost',
    desc: 'Channels unstable starlight that shatters enemy guards.',
  }),
  ark_pendulum: f({
    id: 'ark_pendulum',
    name: 'Ark Pendulum',
    slot: 'weapon',
    heroId: 'vivi',
    price: 2450,
    stats: f({ mag: 34, spd: 7, maxMp: 90 }),
    passive: 'spell_mastery',
    desc: 'Ultimate chronomancer rod forged from a stopped star.',
  }),

  corsair_dirks: f({
    id: 'corsair_dirks',
    name: 'Corsair Dirks',
    slot: 'weapon',
    heroId: 'garnet',
    price: 220,
    stats: f({ str: 4, spd: 3 }),
    desc: 'Balanced twin sky-pirate daggers.',
  }),
  orichalcum_twins: f({
    id: 'orichalcum_twins',
    name: 'Orichalcum Twins',
    slot: 'weapon',
    heroId: 'garnet',
    price: 670,
    stats: f({ str: 13, spd: 8 }),
    passive: 'mug_master',
    desc: 'Featherlight emerald blades ideal for rapid strikes.',
  }),
  ultima_talons: f({
    id: 'ultima_talons',
    name: 'Ultima Talons',
    slot: 'weapon',
    heroId: 'garnet',
    price: 2380,
    stats: f({ str: 25, mag: 8, spd: 15 }),
    passive: 'first_strike',
    desc: 'Twin wind-forged blades that outrun the CTB pendulum.',
  }),

  // --- Armors (8) ---
  iron_cuirass: f({
    id: 'iron_cuirass',
    name: 'Iron Cuirass',
    slot: 'armor',
    price: 180,
    stats: f({ vit: 4, maxHp: 40 }),
    desc: 'Sturdy hammered breastplate from Zeal’s guardhouse.',
  }),
  mithril_vest: f({
    id: 'mithril_vest',
    name: 'Mithril Vest',
    slot: 'armor',
    price: 360,
    stats: f({ vit: 7, spd: 2, maxHp: 75 }),
    desc: 'Supple sky-silver weave built for airship rigging.',
  }),
  aether_cloak: f({
    id: 'aether_cloak',
    name: 'Aether Cloak',
    slot: 'armor',
    price: 440,
    stats: f({ mag: 6, vit: 6, maxMp: 30 }),
    desc: 'Loomed from blue-lit silk that dampens hostile spells.',
  }),
  magitek_plate: f({
    id: 'magitek_plate',
    name: 'Magitek Plate',
    slot: 'armor',
    price: 620,
    stats: f({ str: 5, vit: 12, maxHp: 130 }),
    desc: 'Riveted reactor armor rated for Sector VII surges.',
  }),
  valkyrie_robe: f({
    id: 'valkyrie_robe',
    name: 'Valkyrie Robe',
    slot: 'armor',
    price: 680,
    stats: f({ mag: 10, vit: 9, maxMp: 50, maxHp: 90 }),
    passive: 'auto_shell',
    desc: 'Sanctified vestments projecting a faint Shell ward.',
  }),
  clockwork_mail: f({
    id: 'clockwork_mail',
    name: 'Clockwork Mail',
    slot: 'armor',
    price: 740,
    stats: f({ vit: 11, spd: 6, maxHp: 120 }),
    passive: 'auto_protect',
    desc: 'Self-tensioning brass plates softening physical blows.',
  }),
  genji_armor: f({
    id: 'genji_armor',
    name: 'Genji Armor',
    slot: 'armor',
    price: 1250,
    stats: f({ str: 8, vit: 16, spd: 5, maxHp: 210 }),
    passive: 'auto_protect',
    desc: 'Mythic eastern armor treasured across timelines.',
  }),
  celestial_aegis: f({
    id: 'celestial_aegis',
    name: 'Celestial Aegis',
    slot: 'armor',
    price: 2200,
    stats: f({ str: 10, mag: 10, vit: 22, spd: 8, maxHp: 280, maxMp: 60 }),
    passive: 'auto_shell_protect',
    desc: 'Masterwork mantle woven from stars and memory-brass.',
  }),

  // --- Accessories (8) ---
  ribbon_memory: f({
    id: 'ribbon_memory',
    name: 'Ribbon of Memory',
    slot: 'accessory',
    price: 2600,
    stats: f({ mag: 6, vit: 8, maxHp: 100 }),
    passive: 'status_immune',
    desc: 'Immunity to Slow, Poison, Blind, and Silence.',
  }),
  hermes_sandals: f({
    id: 'hermes_sandals',
    name: 'Hermes Sandals',
    slot: 'accessory',
    price: 920,
    stats: f({ spd: 12 }),
    passive: 'auto_haste',
    desc: 'Winged boots granting permanent Auto-Haste.',
  }),
  genji_glove: f({
    id: 'genji_glove',
    name: 'Genji Glove',
    slot: 'accessory',
    price: 980,
    stats: f({ str: 12, spd: 4 }),
    passive: 'dual_strike',
    desc: 'Boosts Trigger critical damage and adds bonus cleave.',
  }),
  sky_compass: f({
    id: 'sky_compass',
    name: 'Sky Compass',
    slot: 'accessory',
    price: 540,
    stats: f({ spd: 7, mag: 5 }),
    passive: 'rare_find',
    desc: 'Guides airship salvage and sharpens Scan & Mug yield.',
  }),
  gale_hairpin: f({
    id: 'gale_hairpin',
    name: 'Gale Hairpin',
    slot: 'accessory',
    price: 580,
    stats: f({ spd: 9, vit: 3 }),
    passive: 'first_strike',
    desc: 'Trims action CT cost slightly and favors fast openings.',
  }),
  aether_ring: f({
    id: 'aether_ring',
    name: 'Aether Ring',
    slot: 'accessory',
    price: 460,
    stats: f({ mag: 10, maxMp: 45 }),
    desc: 'Band of humming Lifestream crystal expanding MP.',
  }),
  titan_bangle: f({
    id: 'titan_bangle',
    name: 'Titan Bangle',
    slot: 'accessory',
    price: 480,
    stats: f({ vit: 10, maxHp: 160 }),
    desc: 'Heavy brass bracer fortifying vitality and HP.',
  }),
  chrono_signet: f({
    id: 'chrono_signet',
    name: 'Chrono Signet',
    slot: 'accessory',
    price: 1150,
    stats: f({ str: 7, mag: 7, spd: 6 }),
    passive: 'auto_regen',
    desc: 'Heirloom seal pulsing with steady restorative light.',
  }),
});

export const STARTER_HERO_EQUIPMENT = f({
  cael: f({ weapon: 'revolver_gunblade', armor: 'iron_cuirass', accessory: null }),
  lyra: f({ weapon: 'oak_fayth_staff', armor: 'aether_cloak', accessory: null }),
  vivi: f({ weapon: 'brass_clock_rod', armor: 'aether_cloak', accessory: null }),
  garnet: f({ weapon: 'corsair_dirks', armor: 'mithril_vest', accessory: 'sky_compass' }),
});

// ---------------------------------------------------------------------------
// 5. Melchior-Cid Forge Recipes (6)
// ---------------------------------------------------------------------------
export const FORGE_RECIPES = f([
  f({
    id: 'forge_chronoblade',
    name: 'Chronoblade Ultima',
    outputId: 'chronoblade_ultima',
    gilCost: 900,
    materials: f({ chrono_brass: 2, aether_shard: 2, void_ember: 1 }),
    desc: 'Re-forge Cael’s Gunblade with memory-brass and Void Ember.',
  }),
  f({
    id: 'forge_nirvana',
    name: 'Nirvana Astrolabe',
    outputId: 'nirvana_astrolabe',
    gilCost: 900,
    materials: f({ fayth_tear: 2, aether_shard: 2, chrono_brass: 1 }),
    desc: 'Bind crystallized prayers into Lyra’s ultimate staff.',
  }),
  f({
    id: 'forge_ark_pendulum',
    name: 'Ark Pendulum',
    outputId: 'ark_pendulum',
    gilCost: 950,
    materials: f({ magitek_core: 2, chrono_brass: 2, void_ember: 1 }),
    desc: 'Suspend a miniature Mako sun inside Vivi’s clockwork rod.',
  }),
  f({
    id: 'forge_ultima_talons',
    name: 'Ultima Talons',
    outputId: 'ultima_talons',
    gilCost: 880,
    materials: f({ chrono_brass: 2, magitek_core: 1, fayth_tear: 1 }),
    desc: 'Temper Garnet’s twin sky-blades to outrun time itself.',
  }),
  f({
    id: 'forge_ribbon',
    name: 'Ribbon of Memory',
    outputId: 'ribbon_memory',
    gilCost: 1100,
    materials: f({ fayth_tear: 2, aether_shard: 2, void_ember: 1 }),
    desc: 'Weave an unbreakable ward immune to negative statuses.',
  }),
  f({
    id: 'forge_celestial_aegis',
    name: 'Celestial Aegis',
    outputId: 'celestial_aegis',
    gilCost: 1200,
    materials: f({ magitek_core: 2, chrono_brass: 2, fayth_tear: 1, void_ember: 1 }),
    desc: 'Forge the masterwork mantle uniting all four eras.',
  }),
]);

// ---------------------------------------------------------------------------
// 6. Bestiary Catalog (6 iconic foes incl. Superboss Omega Sentinel)
// ---------------------------------------------------------------------------
export const BESTIARY_CATALOG = f({
  clockwork_sentinel: f({
    id: 'clockwork_sentinel',
    name: 'Clockwork Sentinel',
    era: '1000',
    weak: 'lightning',
    hp: 520,
    drops: f(['chrono_brass', 'aether_shard']),
    lore: 'Bronze guardian wound by Zeal’s bell-keepers to police the north Chrono-Gate.',
  }),
  ash_wraith: f({
    id: 'ash_wraith',
    name: 'Ash Wraith',
    era: '600',
    weak: 'holy',
    hp: 560,
    drops: f(['fayth_tear', 'aether_shard']),
    lore: 'An unremembered chorus echoing beneath Mist Village’s silver fog.',
  }),
  magitek_walker: f({
    id: 'magitek_walker',
    name: 'Magitek Walker Mk.VI',
    era: '600',
    weak: 'lightning',
    hp: 880,
    drops: f(['magitek_core', 'chrono_brass']),
    lore: 'Steam-and-Mako cavalry unit deployed out of time into the sunken valley.',
  }),
  shinra_walker: f({
    id: 'shinra_walker',
    name: 'Shinra-Balamb Walker',
    era: '1999',
    weak: 'lightning',
    hp: 940,
    drops: f(['magitek_core', 'void_ember']),
    lore: 'Heavy reactor sentinel burning borrowed tomorrows to seal Sector VII.',
  }),
  omega_sentinel: f({
    id: 'omega_sentinel',
    name: 'Omega Sentinel',
    era: 'inf',
    weak: 'chrono',
    hp: 16500,
    drops: f(['void_ember', 'chrono_brass', 'fayth_tear']),
    lore: 'Hidden superboss drifting beyond the Farplane — built to erase timelines that refuse to kneel.',
  }),
  lavos_sin: f({
    id: 'lavos_sin',
    name: 'Lavos-Sin, The Hollow Architect',
    era: 'inf',
    weak: 'holy',
    hp: 9600,
    drops: f(['void_ember', 'fayth_tear', 'aether_shard']),
    lore: 'The weeping god who mistakes amnesia for mercy across seven fractured skies.',
  }),
});

export function resolveBestiaryId(enemy) {
  if (!enemy) return 'clockwork_sentinel';
  const id = enemy.id || '';
  if (Object.prototype.hasOwnProperty.call(BESTIARY_CATALOG, id)) return id;
  if (enemy.kind === 'boss') return id.startsWith('omega_sentinel') ? 'omega_sentinel' : 'lavos_sin';
  if (id.startsWith('rec_')) return 'shinra_walker';
  if (enemy.enemyActor === 'magitek' || id === 'mag_w') return 'magitek_walker';
  if (enemy.enemyActor === 'wraith' || id.startsWith('wr_') || id === 'mist_g') return 'ash_wraith';
  return 'clockwork_sentinel';
}

// ---------------------------------------------------------------------------
// 7. Campfire Scenes (camp_1..camp_4) & Ending Definitions
// ---------------------------------------------------------------------------
export const CAMP_SCENES = f([
  f({
    id: 'camp_1',
    voiceId: 'camp_cael_lyra',
    speaker: 'Cael & Lyra',
    title: 'Embers of the Oath',
    jp: '焚き火のそばだと、引き金の冷たさも少し忘れるな。……みんな、今夜だけは眠っていい。',
    en: 'By the campfire, even the trigger’s chill fades a little. ...Everyone, just rest tonight.',
  }),
  f({
    id: 'camp_2',
    voiceId: 'camp_vivi_stars',
    speaker: 'Vivi-Lucca',
    title: 'Counting the Clock-Stars',
    jp: 'ねぇ、もし朝が来なくても……今ここで笑ったこと、星はちゃんと覚えてるかな？',
    en: 'Hey, even if morning never came... do you think the stars would remember us laughing here?',
  }),
  f({
    id: 'camp_3',
    voiceId: 'camp_garnet_sky',
    speaker: 'Garnet-Locke',
    title: 'Maps Yet Unwritten',
    jp: '空の上から見たら、どの時代も同じ星の下にある。……さあ、明日の航路を決めようぜ！',
    en: 'From above the clouds, every era sits under the same stars. ...Come on, let’s plot tomorrow’s course!',
  }),
  f({
    id: 'camp_4',
    voiceId: 'camp_melchior_oath',
    speaker: 'Melchior-Cid',
    title: 'Confession by the Forge',
    jp: 'ワシが鍛えた刃で、お前たちの明日を守ってくれ……。それが老いた鍛冶屋の最後の願いだ。',
    en: 'Let the blade I forged guard your tomorrow... That is an old smith’s final wish.',
  }),
]);

export const ENDINGS_CATALOG = f({
  dawn_of_scars: f({
    id: 'dawn_of_scars',
    title: 'Dawn of Scars',
    subtitle: 'True Ending — Every Memory Preserved',
    desc: 'All bonds forged, skies charted, and side stories healed. The world remembers every tear—and wakes singing.',
  }),
  sevenfold_balance: f({
    id: 'sevenfold_balance',
    title: 'Sevenfold Balance',
    subtitle: 'Balanced Ending — The Crystal Holds',
    desc: 'The fractured eras stitch gently back together. Some names remain faded, yet the horizon is open once more.',
  }),
  quiet_mercy: f({
    id: 'quiet_mercy',
    title: 'Quiet Mercy',
    subtitle: 'Bittersweet Ending — A Gentle Forgetting',
    desc: 'Lavos-Sin falls, and peace arrives quickly—at the cost of leaving several untold memories resting beneath the mist.',
  }),
});
