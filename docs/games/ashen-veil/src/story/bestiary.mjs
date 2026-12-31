/**
 * Ashen Veil — Bestiaire du Voile de Cendre (36 créatures originales, 6 familles)
 * Pure ESM data + deterministic helpers. Zero DOM, zero dependencies, zero external URLs.
 */

const deepFreeze = (val) => {
  if (!val || typeof val !== 'object' || Object.isFrozen(val)) return val;
  Object.freeze(val);
  for (const key of Object.keys(val)) {
    deepFreeze(val[key]);
  }
  return val;
};

const VALID_ELEMENTS = new Set(['braise', 'arcane', 'ombre', 'jade', 'fer']);
const RANK_ORDER = Object.freeze({ I: 1, II: 2, III: 3, BOSS: 4, APEX: 5 });

export const BESTIARY_FAMILIES = deepFreeze([
  {
    id: 'ashen',
    label: 'Cendrés',
    jpLabel: '灰の眷属',
    color: '#b8a99a',
    desc: 'Vestiges consumés de l’ancienne garde royale, errant sous la neige grise de la porte haute.'
  },
  {
    id: 'basalt',
    label: 'Basaltes',
    jpLabel: '玄武の巨像',
    color: '#8d99a6',
    desc: 'Colosses et sentinelles taillés dans la pierre sépulcrale, mus par un serment millénaire.'
  },
  {
    id: 'veil',
    label: 'Voile',
    jpLabel: '霧の聖歌隊',
    color: '#9c89d4',
    desc: 'Officiants et spectres de la brume liturgique qui dévorent les noms et les serments.'
  },
  {
    id: 'obsidian',
    label: 'Obsidienne',
    jpLabel: '黒曜の騎士団',
    color: '#6e84a3',
    desc: 'Lames nobles et inquisiteurs en armure de verre noir, fidèles au Pacte du Crépuscule.'
  },
  {
    id: 'ember',
    label: 'Braises',
    jpLabel: '紅蓮の骸',
    color: '#e87a4d',
    desc: 'Combattants forgés dans les fours de l’arène écarlate, nourris par la guerre sans répit.'
  },
  {
    id: 'archon',
    label: 'Archontes',
    jpLabel: '蒼玉と虚空の王',
    color: '#58d6c4',
    desc: 'Entités souveraines du Sanctuaire de Jade et du Trône du Néant, gardiennes de la dernière aube.'
  }
]);

export const BESTIARY = deepFreeze([
  // ── 1. ASHEN (01–06) ──────────────────────────────────────────────
  {
    id: 'ash_penitent',
    num: '01',
    name: 'Pénitent de Cendre',
    jpName: '灰の贖罪者',
    title: 'Porteur de fers',
    family: 'ashen',
    rank: 'I',
    element: 'ombre',
    weakness: 'braise',
    hp: 85,
    atk: 32,
    def: 24,
    speed: 44,
    aiPattern: '',
    variant: 'standard',
    mode: 'crypt',
    lore: 'Ancien gardien de lanterne enchaîné à son péché, il avance à genoux en frappant la dalle de son encensoir brisé.',
    dropGp: 15,
    relic: 'Anneau de suie tiède',
    voiceCue: null,
    visual: { color: '#7a726b', edge: '#c9bfb5', aura: '#504a46', scale: 0.92, glyph: '灰' }
  },
  {
    id: 'cinder_hound',
    num: '02',
    name: 'Molosse Grisonnant',
    jpName: '燻りの猟犬',
    title: 'Pisteur des ruines',
    family: 'ashen',
    rank: 'I',
    element: 'braise',
    weakness: 'jade',
    hp: 95,
    atk: 42,
    def: 22,
    speed: 74,
    aiPattern: 'charge',
    variant: 'standard',
    mode: 'crypt',
    lore: 'Bête de chasse ressuscitée par la braise résiduelle des remparts ; son souffle trahit sa présence dans la brume.',
    dropGp: 18,
    relic: 'Croc vitrifié',
    voiceCue: null,
    visual: { color: '#8f5d47', edge: '#e8a472', aura: '#b5562f', scale: 0.9, glyph: '牙' }
  },
  {
    id: 'censer_acolyte',
    num: '03',
    name: 'Thuriféraire Éteint',
    jpName: '消灯の侍者',
    title: 'Chantre sans flamme',
    family: 'ashen',
    rank: 'II',
    element: 'arcane',
    weakness: 'fer',
    hp: 115,
    atk: 48,
    def: 36,
    speed: 52,
    aiPattern: 'burst',
    variant: 'standard',
    mode: 'crypt',
    lore: 'Il balance un brûle-parfum vide dont s’échappe une poussière lourde capable d’étouffer le courage des novices.',
    dropGp: 26,
    relic: 'Chaînette de bronze gris',
    voiceCue: null,
    visual: { color: '#6b6778', edge: '#c4b8e0', aura: '#7c6da8', scale: 0.98, glyph: '香' }
  },
  {
    id: 'hollow_halberdier',
    num: '04',
    name: 'Hallebardier Creux',
    jpName: '虚ろの斧槍兵',
    title: 'Sentinelle du seuil',
    family: 'ashen',
    rank: 'II',
    element: 'fer',
    weakness: 'braise',
    hp: 130,
    atk: 56,
    def: 52,
    speed: 48,
    aiPattern: '',
    variant: 'standard',
    mode: 'crypt',
    lore: 'Une armure vide maintenue debout par la seule discipline du guet. Sa hallebarde n’a jamais manqué la relève.',
    dropGp: 32,
    relic: 'Fer de garde fissuré',
    voiceCue: null,
    visual: { color: '#6e7075', edge: '#d2d6dc', aura: '#8f939a', scale: 1.06, glyph: '槍' }
  },
  {
    id: 'shroud_bellringer',
    num: '05',
    name: 'Sonneur du Suaire',
    jpName: '経帷子の鐘守',
    title: 'Glas ambulant',
    family: 'ashen',
    rank: 'III',
    element: 'ombre',
    weakness: 'arcane',
    hp: 158,
    atk: 64,
    def: 58,
    speed: 46,
    aiPattern: 'burst',
    variant: 'standard',
    mode: 'duel',
    lore: 'Chaque coup de son bourdon fendu rappelle une âme oubliée de la capitale ; l’écho suffit à fendre la pierre.',
    dropGp: 50,
    relic: 'Battant de cloche muette',
    voiceCue: null,
    visual: { color: '#555259', edge: '#d8c9a9', aura: '#7e6c5a', scale: 1.12, glyph: '鐘' }
  },
  {
    id: 'ash_warden',
    num: '06',
    name: 'Gardien de Cendre',
    jpName: '灰の門番',
    title: 'Geôlier de la Première Porte',
    family: 'ashen',
    rank: 'BOSS',
    element: 'fer',
    weakness: 'braise',
    hp: 210,
    atk: 72,
    def: 68,
    speed: 58,
    aiPattern: 'charge',
    variant: 'standard',
    mode: 'crypt',
    lore: 'Capitaine incorruptible scellé derrière le Voile depuis la Chute. Il met chaque voyageur à l’épreuve avant d’ouvrir la voie vers le pont.',
    dropGp: 80,
    relic: 'Clef de la Porte Grise',
    voiceCue: 'boss_guard',
    visual: { color: '#6b645c', edge: '#f0cfa0', aura: '#b58d58', scale: 1.24, glyph: '門' }
  },

  // ── 2. BASALT (07–12) ─────────────────────────────────────────────
  {
    id: 'quarry_thrall',
    num: '07',
    name: 'Serf des Carrières',
    jpName: '石切の奴隷',
    title: 'Échine de granit',
    family: 'basalt',
    rank: 'I',
    element: 'fer',
    weakness: 'arcane',
    hp: 92,
    atk: 38,
    def: 46,
    speed: 30,
    aiPattern: '',
    variant: 'pillars',
    mode: 'crypt',
    lore: 'Sculpté à la hâte dans les rebuts du sanctuaire souterrain, il manie son maillet avec une lenteur implacable.',
    dropGp: 16,
    relic: 'Éclat de basalte brut',
    voiceCue: null,
    visual: { color: '#5c646d', edge: '#aab4bf', aura: '#434b54', scale: 0.96, glyph: '石' }
  },
  {
    id: 'gargoyle_sentry',
    num: '08',
    name: 'Sentinelle de Corniche',
    jpName: '軒先の石像',
    title: 'Veilleur ailé',
    family: 'basalt',
    rank: 'I',
    element: 'ombre',
    weakness: 'jade',
    hp: 108,
    atk: 46,
    def: 40,
    speed: 62,
    aiPattern: 'charge',
    variant: 'pillars',
    mode: 'crypt',
    lore: 'Immobile durant des siècles sur les arches, elle plonge sans un cri dès qu’un pas trouble le silence de la nef.',
    dropGp: 22,
    relic: 'Plume pétrifiée',
    voiceCue: null,
    visual: { color: '#4f5763', edge: '#9fb0c4', aura: '#64728a', scale: 1.0, glyph: '翼' }
  },
  {
    id: 'crypt_golem',
    num: '09',
    name: 'Monolithe Sépulcral',
    jpName: '墓標の巨塊',
    title: 'Pilier errant',
    family: 'basalt',
    rank: 'II',
    element: 'fer',
    weakness: 'braise',
    hp: 142,
    atk: 54,
    def: 68,
    speed: 28,
    aiPattern: '',
    variant: 'pillars',
    mode: 'crypt',
    lore: 'Trois stèles funéraires liées par des runes de fer noir. Ses chocs font trembler la crypte jusqu’à la surface.',
    dropGp: 34,
    relic: 'Cachet d’ardoise gravée',
    voiceCue: null,
    visual: { color: '#586068', edge: '#c8d1d9', aura: '#6c7c8c', scale: 1.14, glyph: '碑' }
  },
  {
    id: 'runic_obelisk',
    num: '10',
    name: 'Obélisque Gémissant',
    jpName: '呻く方尖塔',
    title: 'Prisme du caveau',
    family: 'basalt',
    rank: 'II',
    element: 'arcane',
    weakness: 'fer',
    hp: 136,
    atk: 60,
    def: 56,
    speed: 40,
    aiPattern: 'burst',
    variant: 'pillars',
    mode: 'crypt',
    lore: 'Taillé pour contenir les échos d’anciens procès, ce pilier crache désormais des éclats de lumière froide.',
    dropGp: 38,
    relic: 'Fragment de rune chanteuse',
    voiceCue: null,
    visual: { color: '#4b5968', edge: '#8be0d4', aura: '#43a89d', scale: 1.1, glyph: '塔' }
  },
  {
    id: 'tomb_juggernaut',
    num: '11',
    name: 'Bélier du Caveau',
    jpName: '玄武の破城者',
    title: 'Briseur de piliers',
    family: 'basalt',
    rank: 'III',
    element: 'fer',
    weakness: 'arcane',
    hp: 180,
    atk: 74,
    def: 76,
    speed: 38,
    aiPattern: 'charge',
    variant: 'pillars',
    mode: 'crypt',
    lore: 'Blindé de dalles arrachées aux rois anciens, il pulvérise tout abri sur son passage avant d’achever sa proie.',
    dropGp: 58,
    relic: 'Plaque de voûte runique',
    voiceCue: null,
    visual: { color: '#4c5259', edge: '#e0d3bc', aura: '#8f8470', scale: 1.2, glyph: '巌' }
  },
  {
    id: 'basalt_colossus',
    num: '12',
    name: 'Colosse de Basalte',
    jpName: '玄武岩の巨神',
    title: 'Juge de la Crypte Millénaire',
    family: 'basalt',
    rank: 'BOSS',
    element: 'fer',
    weakness: 'arcane',
    hp: 260,
    atk: 84,
    def: 88,
    speed: 34,
    aiPattern: 'charge',
    variant: 'pillars',
    mode: 'crypt',
    lore: 'Gardien ancestral né du cœur volcanique de la cité. Mille années de prières silencieuses alourdissent chacun de ses coups.',
    dropGp: 95,
    relic: 'Cœur de basalte scellé',
    voiceCue: 'boss_basalt',
    visual: { color: '#49525e', edge: '#d4b68c', aura: '#7590a8', scale: 1.34, glyph: '巨' }
  },

  // ── 3. VEIL (13–18) ───────────────────────────────────────────────
  {
    id: 'mist_wisp',
    num: '13',
    name: 'Feu Follet de Brume',
    jpName: '霧の鬼火',
    title: 'Lueur trompeuse',
    family: 'veil',
    rank: 'I',
    element: 'arcane',
    weakness: 'fer',
    hp: 88,
    atk: 36,
    def: 20,
    speed: 78,
    aiPattern: 'burst',
    variant: 'bridge',
    mode: 'crypt',
    lore: 'Étincelle née d’une promesse rompue sur le pont étroit. Elle guide les égarés loin des lanternes de garde.',
    dropGp: 16,
    relic: 'Fiole de bruine froide',
    voiceCue: null,
    visual: { color: '#6b63a3', edge: '#c9c2ff', aura: '#8b7be8', scale: 0.86, glyph: '霧' }
  },
  {
    id: 'pale_chorister',
    num: '14',
    name: 'Choriste Livide',
    jpName: '蒼白の聖歌隊',
    title: 'Voix d’outre-pont',
    family: 'veil',
    rank: 'I',
    element: 'ombre',
    weakness: 'braise',
    hp: 102,
    atk: 44,
    def: 28,
    speed: 56,
    aiPattern: '',
    variant: 'bridge',
    mode: 'crypt',
    lore: 'Enveloppé d’un voile humide, il murmure un hymne si triste que les lames s’émoussent à son écoute.',
    dropGp: 21,
    relic: 'Ruban de soie cendrée',
    voiceCue: null,
    visual: { color: '#5c557a', edge: '#bfb8e6', aura: '#7f72b0', scale: 0.96, glyph: '歌' }
  },
  {
    id: 'weeping_cantor',
    num: '15',
    name: 'Chantre des Pleurs',
    jpName: '嘆きの詠唱者',
    title: 'Litanie brisée',
    family: 'veil',
    rank: 'II',
    element: 'arcane',
    weakness: 'ombre',
    hp: 124,
    atk: 54,
    def: 36,
    speed: 60,
    aiPattern: 'burst',
    variant: 'bridge',
    mode: 'crypt',
    lore: 'Ses larmes se figent en aiguilles de verre violet avant d’être projetées au rythme d’un requiem oublié.',
    dropGp: 30,
    relic: 'Larme d’améthyste pâle',
    voiceCue: null,
    visual: { color: '#6d548f', edge: '#e0c7ff', aura: '#a674d9', scale: 1.02, glyph: '涙' }
  },
  {
    id: 'mirror_phantom',
    num: '16',
    name: 'Spectre du Miroir',
    jpName: '鏡面の亡霊',
    title: 'Reflet volé',
    family: 'veil',
    rank: 'II',
    element: 'ombre',
    weakness: 'jade',
    hp: 132,
    atk: 62,
    def: 34,
    speed: 82,
    aiPattern: 'charge',
    variant: 'bridge',
    mode: 'duel',
    lore: 'Il imite la posture exacte de son adversaire avec un léger retard glaçant, frappant depuis l’angle mort de la mémoire.',
    dropGp: 36,
    relic: 'Éclat de miroir voilé',
    voiceCue: null,
    visual: { color: '#4f5a75', edge: '#b8d4ff', aura: '#7b9ed9', scale: 1.04, glyph: '鏡' }
  },
  {
    id: 'oracle_weaver',
    num: '17',
    name: 'Tisseuse d’Augures',
    jpName: '神託の織り手',
    title: 'Fil du destin',
    family: 'veil',
    rank: 'III',
    element: 'arcane',
    weakness: 'fer',
    hp: 166,
    atk: 70,
    def: 48,
    speed: 68,
    aiPattern: 'burst',
    variant: 'bridge',
    mode: 'duel',
    lore: 'Ses fuseaux d’argent tracent des runes en plein vol, emprisonnant les intrus dans une trame de souvenirs étrangers.',
    dropGp: 54,
    relic: 'Fuseau de lune grise',
    voiceCue: null,
    visual: { color: '#684e8e', edge: '#f0d8ff', aura: '#b282f0', scale: 1.1, glyph: '糸' }
  },
  {
    id: 'veil_priestess',
    num: '18',
    name: 'Prêtresse du Voile',
    jpName: '霧の巫女',
    title: 'Gardienne du Serment Oublié',
    family: 'veil',
    rank: 'BOSS',
    element: 'arcane',
    weakness: 'ombre',
    hp: 235,
    atk: 76,
    def: 58,
    speed: 66,
    aiPattern: 'burst',
    variant: 'bridge',
    mode: 'crypt',
    lore: 'Dernière dépositaire du rite qui retient la brume au-dessus de l’abîme. Elle juge si la mémoire des héros mérite de survivre.',
    dropGp: 88,
    relic: 'Voile brodé de runes',
    voiceCue: 'boss_sentinel',
    visual: { color: '#5b4b82', edge: '#f5d9ff', aura: '#9d74e3', scale: 1.24, glyph: '巫' }
  },

  // ── 4. OBSIDIAN (19–24) ───────────────────────────────────────────
  {
    id: 'glass_squire',
    num: '19',
    name: 'Écuyer d’Obsidienne',
    jpName: '黒曜の従者',
    title: 'Porte-écu noir',
    family: 'obsidian',
    rank: 'I',
    element: 'fer',
    weakness: 'braise',
    hp: 98,
    atk: 44,
    def: 48,
    speed: 52,
    aiPattern: '',
    variant: 'bridge',
    mode: 'crypt',
    lore: 'Jeune recrue dont l’armure de verre volcanique renvoie des éclats tranchants comme des rasoirs à chaque parade.',
    dropGp: 20,
    relic: 'Gantelet d’écaille noire',
    voiceCue: null,
    visual: { color: '#323a47', edge: '#93a8c7', aura: '#4c6282', scale: 0.96, glyph: '盾' }
  },
  {
    id: 'night_fencer',
    num: '20',
    name: 'Spadassin Nocturne',
    jpName: '夜陰の剣士',
    title: 'Estoc d’ébène',
    family: 'obsidian',
    rank: 'II',
    element: 'ombre',
    weakness: 'jade',
    hp: 128,
    atk: 64,
    def: 38,
    speed: 88,
    aiPattern: 'charge',
    variant: 'bridge',
    mode: 'duel',
    lore: 'Maître de la feinte silencieuse ; sa rapière noire traverse les manteaux avant que la lumière ne s’incline.',
    dropGp: 35,
    relic: 'Garde d’obsidienne ciselée',
    voiceCue: null,
    visual: { color: '#2b3140', edge: '#89b4fa', aura: '#5878b5', scale: 1.02, glyph: '剣' }
  },
  {
    id: 'shard_lancer',
    num: '21',
    name: 'Lancier de Verre Noir',
    jpName: '黒硝子の槍騎',
    title: 'Percée fulgurante',
    family: 'obsidian',
    rank: 'II',
    element: 'fer',
    weakness: 'arcane',
    hp: 145,
    atk: 66,
    def: 54,
    speed: 70,
    aiPattern: 'charge',
    variant: 'bridge',
    mode: 'crypt',
    lore: 'Conçu pour défendre les ponts suspendus, ce cavalier sans monture charge en ligne droite comme un carreau d’arbalète.',
    dropGp: 38,
    relic: 'Pointe de lance vitreuse',
    voiceCue: null,
    visual: { color: '#353d4d', edge: '#a6c1e8', aura: '#6883ad', scale: 1.08, glyph: '矛' }
  },
  {
    id: 'oathbreaker_duke',
    num: '22',
    name: 'Duc Parjure',
    jpName: '誓約破りの公爵',
    title: 'Seigneur déchu',
    family: 'obsidian',
    rank: 'III',
    element: 'ombre',
    weakness: 'braise',
    hp: 174,
    atk: 74,
    def: 62,
    speed: 64,
    aiPattern: 'burst',
    variant: 'bridge',
    mode: 'duel',
    lore: 'Il vendit les clés de l’aqueduc royal pour survivre à la nuit éternelle ; sa couronne pèse plus lourd que sa honte.',
    dropGp: 56,
    relic: 'Sceau ducal brisé',
    voiceCue: null,
    visual: { color: '#2f2c3a', edge: '#c9a4d6', aura: '#7e5a8c', scale: 1.14, glyph: '爵' }
  },
  {
    id: 'dusk_inquisitor',
    num: '23',
    name: 'Inquisiteur du Crépuscule',
    jpName: '黄昏の異端審問官',
    title: 'Bourreau des parjures',
    family: 'obsidian',
    rank: 'III',
    element: 'arcane',
    weakness: 'jade',
    hp: 188,
    atk: 78,
    def: 64,
    speed: 72,
    aiPattern: 'burst',
    variant: 'bridge',
    mode: 'duel',
    lore: 'Armé d’un pendule runique et d’un manteau d’ombre pure, il traque les porteurs de lumière jusque dans leurs songes.',
    dropGp: 62,
    relic: 'Pendule d’ombre figée',
    voiceCue: null,
    visual: { color: '#2a2d3d', edge: '#91c9ff', aura: '#5870bf', scale: 1.16, glyph: '審' }
  },
  {
    id: 'obsidian_knight',
    num: '24',
    name: 'Chevalier d’Obsidienne',
    jpName: '黒曜の騎士',
    title: 'Épée du Pacte Éternel',
    family: 'obsidian',
    rank: 'BOSS',
    element: 'ombre',
    weakness: 'jade',
    hp: 280,
    atk: 88,
    def: 76,
    speed: 80,
    aiPattern: 'charge',
    variant: 'bridge',
    mode: 'duel',
    lore: 'Maître d’armes légendaire dont la lame n’accorde confiance qu’à ceux capables de soutenir son duel sans reculer d’un pas.',
    dropGp: 102,
    relic: 'Serment de verre noir',
    voiceCue: 'vaelor_act5',
    visual: { color: '#232a38', edge: '#b5d2ff', aura: '#5b82c4', scale: 1.26, glyph: '黒' }
  },

  // ── 5. EMBER (25–30) ──────────────────────────────────────────────
  {
    id: 'soot_imp',
    num: '25',
    name: 'Farfadet de Suie',
    jpName: '煤の小鬼',
    title: 'Étincelle vicieuse',
    family: 'ember',
    rank: 'I',
    element: 'braise',
    weakness: 'jade',
    hp: 90,
    atk: 46,
    def: 18,
    speed: 84,
    aiPattern: 'burst',
    variant: 'embers',
    mode: 'crypt',
    lore: 'Né des flammèches échappées des braseros du colisée, il ricane en semant des charbons vifs sous les bottes.',
    dropGp: 18,
    relic: 'Charbon inextinguible',
    voiceCue: null,
    visual: { color: '#7d3a24', edge: '#ffb36b', aura: '#e8682e', scale: 0.84, glyph: '火' }
  },
  {
    id: 'slag_brute',
    num: '26',
    name: 'Brute de Scories',
    jpName: '鉱滓の荒くれ',
    title: 'Poing de forge',
    family: 'ember',
    rank: 'II',
    element: 'braise',
    weakness: 'ombre',
    hp: 138,
    atk: 64,
    def: 50,
    speed: 44,
    aiPattern: 'charge',
    variant: 'embers',
    mode: 'crypt',
    lore: 'Forgeron englouti par sa propre coulée de métal ; chaque coup de son marteau éclabousse le sable d’étincelles.',
    dropGp: 32,
    relic: 'Lingot encore ardent',
    voiceCue: null,
    visual: { color: '#6b3628', edge: '#ff9e5c', aura: '#c94f24', scale: 1.12, glyph: '溶' }
  },
  {
    id: 'furnace_hound',
    num: '27',
    name: 'Limier de Fournaise',
    jpName: '溶鉱炉の魔犬',
    title: 'Crocs de lave',
    family: 'ember',
    rank: 'II',
    element: 'braise',
    weakness: 'fer',
    hp: 130,
    atk: 62,
    def: 36,
    speed: 86,
    aiPattern: 'charge',
    variant: 'embers',
    mode: 'crypt',
    lore: 'Dressé pour traquer les gladiateurs fuyards autour des fosses ardentes ; ses côtes laissent filtrer une lueur orange.',
    dropGp: 34,
    relic: 'Collier de mailles chaudes',
    voiceCue: null,
    visual: { color: '#873322', edge: '#ffba66', aura: '#e65525', scale: 1.0, glyph: '炎' }
  },
  {
    id: 'cinder_duelist',
    num: '28',
    name: 'Duelliste des Braises',
    jpName: '紅蓮の決闘者',
    title: 'Lame incandescente',
    family: 'ember',
    rank: 'III',
    element: 'braise',
    weakness: 'arcane',
    hp: 168,
    atk: 78,
    def: 46,
    speed: 88,
    aiPattern: 'charge',
    variant: 'embers',
    mode: 'duel',
    lore: 'Champion invaincu des arènes basses. Il trempe son acier dans la résine enflammée avant chaque salut.',
    dropGp: 54,
    relic: 'Écharpe tissée de feu',
    voiceCue: null,
    visual: { color: '#992e2e', edge: '#ffd28a', aura: '#f06237', scale: 1.08, glyph: '紅' }
  },
  {
    id: 'pyre_archdeacon',
    num: '29',
    name: 'Archidiacre du Bûcher',
    jpName: '火刑の大司教',
    title: 'Voix de la fournaise',
    family: 'ember',
    rank: 'III',
    element: 'braise',
    weakness: 'ombre',
    hp: 186,
    atk: 82,
    def: 56,
    speed: 58,
    aiPattern: 'burst',
    variant: 'embers',
    mode: 'crypt',
    lore: 'Il bénit les combats de l’arène en invoquant des colonnes de braises chantantes autour des combattants.',
    dropGp: 60,
    relic: 'Mître de cuivre noirci',
    voiceCue: null,
    visual: { color: '#7a2626', edge: '#ffc97a', aura: '#db4b2e', scale: 1.16, glyph: '灼' }
  },
  {
    id: 'crimson_valkyrie',
    num: '30',
    name: 'Valkyrie Écarlate',
    jpName: '深紅の戦乙女',
    title: 'Souveraine du Colisée Ardent',
    family: 'ember',
    rank: 'BOSS',
    element: 'braise',
    weakness: 'jade',
    hp: 270,
    atk: 90,
    def: 68,
    speed: 84,
    aiPattern: 'charge',
    variant: 'embers',
    mode: 'duel',
    lore: 'Nulle chaîne ne résiste à ses ailes de braise. Elle collectionne les cendres des plus braves pour forger sa couronne.',
    dropGp: 98,
    relic: 'Plume écarlate incandescente',
    voiceCue: 'boss_crimson',
    visual: { color: '#8f1f2b', edge: '#ffcf7d', aura: '#ff4e3b', scale: 1.28, glyph: '朱' }
  },

  // ── 6. ARCHON (31–36) ─────────────────────────────────────────────
  {
    id: 'jade_vessel',
    num: '31',
    name: 'Reliquaire de Jade',
    jpName: '翡翠の聖櫃',
    title: 'Urne résonnante',
    family: 'archon',
    rank: 'II',
    element: 'jade',
    weakness: 'ombre',
    hp: 148,
    atk: 58,
    def: 64,
    speed: 48,
    aiPattern: 'burst',
    variant: 'pillars',
    mode: 'crypt',
    lore: 'Vase sacré scellant un fragment d’aube ancienne ; ses parois translucides s’illuminent au moindre coup.',
    dropGp: 42,
    relic: 'Éclat de jade clair',
    voiceCue: null,
    visual: { color: '#2b6b64', edge: '#a6fff0', aura: '#48c9b6', scale: 1.06, glyph: '器' }
  },
  {
    id: 'emerald_arbiter',
    num: '32',
    name: 'Arbitre d’Émeraude',
    jpName: '翠玉の裁定者',
    title: 'Balance du sanctuaire',
    family: 'archon',
    rank: 'III',
    element: 'jade',
    weakness: 'braise',
    hp: 192,
    atk: 78,
    def: 72,
    speed: 68,
    aiPattern: 'burst',
    variant: 'pillars',
    mode: 'duel',
    lore: 'Chargé de peser la pureté de la volonté humaine avant l’éveil du Gardien, il frappe sans colère ni pitié.',
    dropGp: 64,
    relic: 'Disque d’émeraude gravé',
    voiceCue: null,
    visual: { color: '#246657', edge: '#9effdb', aura: '#38d9a9', scale: 1.16, glyph: '翠' }
  },
  {
    id: 'void_seraph',
    num: '33',
    name: 'Séraphin du Néant',
    jpName: '虚空の熾天使',
    title: 'Six ailes de silence',
    family: 'archon',
    rank: 'III',
    element: 'ombre',
    weakness: 'jade',
    hp: 204,
    atk: 84,
    def: 66,
    speed: 82,
    aiPattern: 'burst',
    variant: 'embers',
    mode: 'duel',
    lore: 'Silhouette céleste dévorée par la couronne noire ; ses plumes tombent comme des cendres inversées vers le ciel.',
    dropGp: 70,
    relic: 'Aile d’encre stellaire',
    voiceCue: null,
    visual: { color: '#2c233d', edge: '#e0d6ff', aura: '#8b68d6', scale: 1.2, glyph: '翼' }
  },
  {
    id: 'crown_echo',
    num: '34',
    name: 'Écho de la Couronne',
    jpName: '王冠の残響',
    title: 'Fantôme du trône',
    family: 'archon',
    rank: 'III',
    element: 'arcane',
    weakness: 'ombre',
    hp: 215,
    atk: 86,
    def: 70,
    speed: 78,
    aiPattern: 'charge',
    variant: 'embers',
    mode: 'duel',
    lore: 'Projection souveraine engendrée par tous les rois consumés avant l’avènement du Voile de Cendre.',
    dropGp: 74,
    relic: 'Fleuron d’or blafard',
    voiceCue: null,
    visual: { color: '#3b334f', edge: '#ffe8a3', aura: '#b896e8', scale: 1.22, glyph: '冠' }
  },
  {
    id: 'jade_guardian',
    num: '35',
    name: 'Gardien de Jade',
    jpName: '翡翠の番人',
    title: 'Sentinelle du Sanctuaire Éternel',
    family: 'archon',
    rank: 'APEX',
    element: 'jade',
    weakness: 'ombre',
    hp: 310,
    atk: 92,
    def: 86,
    speed: 74,
    aiPattern: 'burst',
    variant: 'pillars',
    mode: 'crypt',
    lore: 'Colosse lumineux endormi sous la mousse d’émeraude. Seul un héritier d’une volonté inflexible peut briser son sommeil.',
    dropGp: 110,
    relic: 'Larme du Sanctuaire de Jade',
    voiceCue: 'boss_jade',
    visual: { color: '#1f6159', edge: '#b5fff1', aura: '#4fd1c5', scale: 1.34, glyph: '玉' }
  },
  {
    id: 'malakor_sovereign',
    num: '36',
    name: 'Malakor le Souverain',
    jpName: '虚空の王マラコール',
    title: 'Roi du Trône des Cendres',
    family: 'archon',
    rank: 'APEX',
    element: 'ombre',
    weakness: 'braise',
    hp: 340,
    atk: 100,
    def: 84,
    speed: 88,
    aiPattern: 'burst',
    variant: 'embers',
    mode: 'duel',
    lore: 'Architecte du Voile qui étouffa le monde pour geler sa propre ruine. Il trône au cœur de la nuit, attendant l’éclat de la dernière aube.',
    dropGp: 120,
    relic: 'Couronne du Voile Brisé',
    voiceCue: 'malakor_intro',
    visual: { color: '#211829', edge: '#ffd97a', aura: '#c94fff', scale: 1.38, glyph: '王' }
  }
]);

const BESTIARY_MAP = new Map(BESTIARY.map((m) => [m.id, m]));

const normalizeText = (value) =>
  String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const collectIdsFromState = (source) => {
  const out = new Set();
  if (!source) return out;
  if (source instanceof Set || Array.isArray(source)) {
    for (const id of source) {
      if (typeof id === 'string' && BESTIARY_MAP.has(id)) out.add(id);
    }
    return out;
  }
  if (typeof source === 'object') {
    for (const [id, flag] of Object.entries(source)) {
      if (flag && BESTIARY_MAP.has(id)) out.add(id);
    }
  }
  return out;
};

/**
 * Look up a monster entry by unique ID.
 * @param {string} id
 * @returns {object|null}
 */
export function getMonsterById(id) {
  if (typeof id !== 'string') return null;
  return BESTIARY_MAP.get(id) ?? null;
}

/**
 * Filter the 36-entry bestiary by family, rank, and free-text query.
 * @param {{ family?: string, rank?: string, search?: string }} [opts]
 * @returns {Array<object>}
 */
export function filterBestiary({ family = 'all', rank = 'all', search = '' } = {}) {
  const famKey = String(family || 'all').toLowerCase();
  const rankKey = String(rank || 'all').toUpperCase();
  const query = normalizeText(search).trim();

  return BESTIARY.filter((m) => {
    if (famKey !== 'all' && m.family !== famKey) return false;
    if (rankKey !== 'ALL' && m.rank !== rankKey) return false;
    if (!query) return true;
    const haystack = normalizeText(
      [m.id, m.num, m.name, m.jpName, m.title, m.family, m.element, m.weakness, m.relic, m.lore].join(' ')
    );
    return haystack.includes(query);
  });
}

/**
 * Compute discovered/defeated bestiary progression metrics.
 * Accepts either `{ discovered, defeated }` (arrays/Sets/id-maps) or a flat `{ [id]: boolean | { discovered, defeated } }` map.
 * @param {object} [codexState]
 * @returns {{ discoveredCount: number, defeatedCount: number, total: number, completionPct: number }}
 */
export function computeBestiaryStats(codexState = {}) {
  const total = BESTIARY.length;
  const discovered = new Set();
  const defeated = new Set();

  if (codexState && typeof codexState === 'object') {
    const hasSplit = 'discovered' in codexState || 'defeated' in codexState;
    if (hasSplit) {
      for (const id of collectIdsFromState(codexState.discovered)) discovered.add(id);
      for (const id of collectIdsFromState(codexState.defeated)) {
        defeated.add(id);
        discovered.add(id);
      }
    } else {
      for (const [id, entry] of Object.entries(codexState)) {
        if (!BESTIARY_MAP.has(id) || !entry) continue;
        if (entry === true) {
          discovered.add(id);
          defeated.add(id);
        } else if (typeof entry === 'object') {
          if (entry.discovered || entry.seen) discovered.add(id);
          if (entry.defeated || entry.cleared || entry.kills > 0) {
            defeated.add(id);
            discovered.add(id);
          }
        }
      }
    }
  }

  const discoveredCount = discovered.size;
  const defeatedCount = defeated.size;
  const completionPct = total > 0 ? Math.round((defeatedCount / total) * 100) : 0;

  return { discoveredCount, defeatedCount, total, completionPct };
}

export { VALID_ELEMENTS, RANK_ORDER };
