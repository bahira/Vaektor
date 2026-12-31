/**
 * Ashen Veil — Chronique des Sept Actes & Distribution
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

export const CHARACTERS = deepFreeze({
  narrator: {
    id: 'narrator',
    name: 'Chroniqueur',
    jpName: '語り部',
    role: 'Voix de l’Ancien Royaume',
    color: '#d9c39a',
    crestGlyph: '記'
  },
  ren: {
    id: 'ren',
    name: 'Ren',
    jpName: 'レン',
    role: 'Porteur de la Braise',
    color: '#ffbe6b',
    crestGlyph: '剣'
  },
  sera: {
    id: 'sera',
    name: 'Sera',
    jpName: 'セラ',
    role: 'Égide des Lanternes',
    color: '#7ce8db',
    crestGlyph: '盾'
  },
  lyra: {
    id: 'lyra',
    name: 'Lyra',
    jpName: 'リラ',
    role: 'Oracle de la Brume',
    color: '#b79eff',
    crestGlyph: '霧'
  },
  vaelor: {
    id: 'vaelor',
    name: 'Vaelor',
    jpName: 'ヴァエロール',
    role: 'Lame d’Obsidienne',
    color: '#8ab4ff',
    crestGlyph: '黒'
  },
  malakor: {
    id: 'malakor',
    name: 'Malakor',
    jpName: 'マラコール',
    role: 'Souverain du Néant',
    color: '#d670ff',
    crestGlyph: '王'
  }
});

export const CAMPAIGN_ACTS = deepFreeze([
  {
    id: 'act1',
    num: 'I',
    title: 'La Porte des Cendres',
    jpTitle: '灰の門',
    subtitle: 'Là où subsiste la dernière braise',
    location: 'Remparts de la Capitale Silencieuse',
    variant: 'standard',
    mode: 'crypt',
    bossId: 'ash_warden',
    rewardGp: 180,
    unlocksMonsters: [
      'ash_penitent',
      'cinder_hound',
      'censer_acolyte',
      'hollow_halberdier',
      'ash_warden'
    ],
    introLines: [
      {
        speaker: 'narrator',
        voiceId: 'nar_act1',
        jp: '灰の帳が降り、かつて栄えた王都は沈黙に閉ざされた。だが、まだ消えぬ灯火がある。',
        fr: 'Le Voile de Cendre est tombé, scellant la capitale jadis radieuse dans le silence. Pourtant, une braise brûle encore.'
      },
      {
        speaker: 'sera',
        voiceId: 'sera_act1',
        jp: 'レン、気をつけて。この霧の奥に、誰かの気配がするわ。',
        fr: 'Ren, prends garde. Une présence se cache au fond de cette brume.'
      },
      {
        speaker: 'ren',
        voiceId: 'ren_intro',
        jp: '俺の剣が導く。どんな闇だろうと、必ず切り開いてみせる。',
        fr: 'Ma lame nous guidera. Peu importe les ténèbres, je nous ouvrirai un chemin.'
      },
      {
        speaker: 'narrator',
        voiceId: 'boss_guard',
        jp: '灰の門をくぐる資格があるか、試してやろう！',
        fr: 'Voyons si tu mérites de franchir la Porte des Cendres !'
      }
    ],
    midBattleCue: {
      hpThreshold: 0.5,
      speaker: 'ren',
      voiceId: 'ren_qte',
      jp: '今だ！逃がすか！',
      fr: 'Maintenant ! Pas question de te laisser filer !',
      qte: {
        kind: 'strike',
        title: 'FRAPPE DU SEUIL',
        subtitle: 'Brise la garde du Gardien de Cendre',
        duration: 2.6,
        steps: ['ESP']
      }
    },
    finisherQte: null,
    outroLines: [
      {
        speaker: 'ren',
        voiceId: 'ren_win',
        jp: '終わったな。まだ俺たちの戦いは続く。',
        fr: 'C’est fini… mais notre combat ne fait que commencer.'
      }
    ]
  },
  {
    id: 'act2',
    num: 'II',
    title: 'Le Pont des Mémoires',
    jpTitle: '記憶の橋',
    subtitle: 'Où la brume dévore les serments',
    location: 'Viaduc Suspendu du Voile',
    variant: 'bridge',
    mode: 'crypt',
    bossId: 'veil_priestess',
    rewardGp: 240,
    unlocksMonsters: [
      'mist_wisp',
      'pale_chorister',
      'weeping_cantor',
      'mirror_phantom',
      'veil_priestess'
    ],
    introLines: [
      {
        speaker: 'narrator',
        voiceId: 'nar_act2',
        jp: '狭き橋の向こう、霧が記憶を喰らう。古の巫女が、忘れられた誓いを待っている。',
        fr: 'Au-delà du pont étroit, la brume dévore les mémoires. Une prêtresse oubliée y veille sur un serment brisé.'
      },
      {
        speaker: 'lyra',
        voiceId: 'lyra_act2',
        jp: '古き誓いを忘れた者よ……霧は嘘を許さぬ。',
        fr: 'Toi qui as oublié l’ancien serment… la brume ne pardonne aucun mensonge.'
      },
      {
        speaker: 'lyra',
        voiceId: 'boss_sentinel',
        jp: '汝の魂、ルーンの審判を受けよ。',
        fr: 'Que ton âme subisse le jugement des runes !'
      }
    ],
    midBattleCue: {
      hpThreshold: 0.5,
      speaker: 'ren',
      voiceId: 'ren_qte',
      jp: '今だ！逃がすか！',
      fr: 'Maintenant ! Pas question de te laisser filer !',
      qte: {
        kind: 'sequence',
        title: 'SCEAU DES RUNES',
        subtitle: 'Enchaîne les trois glyphes pour dissiper la brume',
        duration: 3.4,
        steps: ['E', 'F', 'ESP']
      }
    },
    finisherQte: null,
    outroLines: [
      {
        speaker: 'ren',
        voiceId: 'ren_win',
        jp: '終わったな。まだ俺たちの戦いは続く。',
        fr: 'C’est fini… mais notre combat ne fait que commencer.'
      }
    ]
  },
  {
    id: 'act3',
    num: 'III',
    title: 'La Crypte de Basalte',
    jpTitle: '玄武岩の地下聖堂',
    subtitle: 'Le verdict de mille années de pierre',
    location: 'Nef Souterraine des Colonnes',
    variant: 'pillars',
    mode: 'crypt',
    bossId: 'basalt_colossus',
    rewardGp: 300,
    unlocksMonsters: [
      'quarry_thrall',
      'gargoyle_sentry',
      'crypt_golem',
      'runic_obelisk',
      'basalt_colossus'
    ],
    introLines: [
      {
        speaker: 'narrator',
        voiceId: 'nar_act3',
        jp: '玄武岩の地下聖堂。千年の重みに耐えた守護者たちが、闖入者の魂を裁く。',
        fr: 'La crypte de basalte. Des gardiens forgés dans mille années de pierre y jugent les âmes intruses.'
      },
      {
        speaker: 'narrator',
        voiceId: 'boss_basalt',
        jp: '愚かな羽虫め。玄武岩の重みに砕け散れ！',
        fr: 'Pathétique insecte. Sois broyé sous le poids du basalte !'
      }
    ],
    midBattleCue: {
      hpThreshold: 0.5,
      speaker: 'sera',
      voiceId: 'sera_act3',
      jp: '盾の隙間が見えたわ！合図するから、合わせて！',
      fr: 'J’ai vu une faille dans sa garde ! À mon signal, frappe ensemble !',
      qte: {
        kind: 'clash',
        title: 'CHOC DE BASALTE',
        subtitle: 'Repousse la masse titanesque du Colosse',
        duration: 3.1,
        steps: ['ESP']
      }
    },
    finisherQte: null,
    outroLines: [
      {
        speaker: 'ren',
        voiceId: 'ren_win',
        jp: '終わったな。まだ俺たちの戦いは続く。',
        fr: 'C’est fini… mais notre combat ne fait que commencer.'
      }
    ]
  },
  {
    id: 'act4',
    num: 'IV',
    title: 'Le Colisée des Braises',
    jpTitle: '燃え盛る闘技場',
    subtitle: 'Deux lames sous les bannières écarlates',
    location: 'Arène des Quatre Brasiers',
    variant: 'embers',
    mode: 'duel',
    bossId: 'crimson_valkyrie',
    rewardGp: 360,
    unlocksMonsters: [
      'soot_imp',
      'slag_brute',
      'furnace_hound',
      'cinder_duelist',
      'crimson_valkyrie'
    ],
    introLines: [
      {
        speaker: 'narrator',
        voiceId: 'nar_act4',
        jp: '燃え盛る闘技場。深紅の旗の下、二つの刃が運命の鎖を断ち切る。',
        fr: 'Le Colisée des braises. Sous les bannières écarlates, deux lames trancheront les chaînes du destin.'
      },
      {
        speaker: 'narrator',
        voiceId: 'boss_crimson',
        jp: '紅蓮の炎に踊れ！貴様の灰が私の王冠を飾る！',
        fr: 'Danse dans les flammes écarlates ! Tes cendres orneront ma couronne !'
      }
    ],
    midBattleCue: {
      hpThreshold: 0.5,
      speaker: 'sera',
      voiceId: 'sera_act4',
      jp: '私が炎を受け止める。あなたは迷わず前へ進んで！',
      fr: 'Je retiens les flammes. Avance sans hésiter !',
      qte: {
        kind: 'strike',
        title: 'BRÈCHE ÉCARLATE',
        subtitle: 'Traverse la tempête de feu au moment exact',
        duration: 2.3,
        steps: ['ESP']
      }
    },
    finisherQte: null,
    outroLines: [
      {
        speaker: 'ren',
        voiceId: 'ren_win',
        jp: '終わったな。まだ俺たちの戦いは続く。',
        fr: 'C’est fini… mais notre combat ne fait que commencer.'
      }
    ]
  },
  {
    id: 'act5',
    num: 'V',
    title: 'L’Épreuve du Pacte',
    jpTitle: '契りの双陣',
    subtitle: 'Seuls ceux qui confient leurs dos survivent',
    location: 'Passerelle d’Obsidienne',
    variant: 'bridge',
    mode: 'duel',
    bossId: 'obsidian_knight',
    rewardGp: 420,
    unlocksMonsters: [
      'glass_squire',
      'night_fencer',
      'shard_lancer',
      'oathbreaker_duke',
      'obsidian_knight'
    ],
    introLines: [
      {
        speaker: 'narrator',
        voiceId: 'nar_act5',
        jp: '契りの双陣。一人では届かぬ闇を、背を預けた者だけが越えられる。',
        fr: 'L’épreuve du pacte. Nul ne traverse ces ténèbres seul ; seuls ceux qui confient leurs dos survivent.'
      },
      {
        speaker: 'vaelor',
        voiceId: 'vaelor_act5',
        jp: '背中を預けると言ったな。なら、その覚悟を俺に見せてみろ。',
        fr: 'Tu as juré de me confier ton dos. Alors montre-moi ta détermination.'
      }
    ],
    midBattleCue: {
      hpThreshold: 0.5,
      speaker: 'vaelor',
      voiceId: 'vaelor_qte',
      jp: 'いくぞ！二人の呼吸を合わせろ！',
      fr: 'Allons-y ! Synchronise ton souffle avec le mien !',
      qte: {
        kind: 'clash',
        title: 'LAMES CROISÉES',
        subtitle: 'Soutiens la cadence du Chevalier d’Obsidienne',
        duration: 3.0,
        steps: ['ESP']
      }
    },
    finisherQte: {
      hpThreshold: 0.18,
      speaker: 'ren',
      voiceId: 'ren_limit',
      jp: '燃え尽きろ……灰燼の極撃！',
      fr: 'Consume-toi… Brèche des Cendres !',
      qte: {
        kind: 'sequence',
        title: 'BRÈCHE DES CENDRES',
        subtitle: 'Scelle le Pacte d’une frappe ultime',
        duration: 3.2,
        steps: ['E', 'F', 'ESP']
      }
    },
    outroLines: [
      {
        speaker: 'ren',
        voiceId: 'ren_win',
        jp: '終わったな。まだ俺たちの戦いは続く。',
        fr: 'C’est fini… mais notre combat ne fait que commencer.'
      }
    ]
  },
  {
    id: 'act6',
    num: 'VI',
    title: 'Le Sanctuaire de Jade',
    jpTitle: '翠の聖域',
    subtitle: 'Le sommeil de la volonté absolue',
    location: 'Cloître d’Émeraude',
    variant: 'pillars',
    mode: 'crypt',
    bossId: 'jade_guardian',
    rewardGp: 520,
    unlocksMonsters: [
      'shroud_bellringer',
      'tomb_juggernaut',
      'oracle_weaver',
      'jade_vessel',
      'jade_guardian'
    ],
    introLines: [
      {
        speaker: 'narrator',
        voiceId: 'nar_act6',
        jp: '翠の聖域。眠りについた翡翠の番人が、真なる覚悟を問う。',
        fr: 'Le sanctuaire de jade. Le Gardien endormi s’éveille pour éprouver la volonté absolue.'
      },
      {
        speaker: 'narrator',
        voiceId: 'boss_jade',
        jp: '永き眠りを妨げる者よ……翠の静寂に帰れ。',
        fr: 'Toi qui troubles mon sommeil éternel… retourne au silence de jade.'
      }
    ],
    midBattleCue: {
      hpThreshold: 0.5,
      speaker: 'ren',
      voiceId: 'ren_qte',
      jp: '今だ！逃がすか！',
      fr: 'Maintenant ! Pas question de te laisser filer !',
      qte: {
        kind: 'sequence',
        title: 'RÉSONANCE D’ÉMERAUDE',
        subtitle: 'Brise les trois sceaux du Gardien de Jade',
        duration: 3.1,
        steps: ['F', 'E', 'ESP']
      }
    },
    finisherQte: {
      hpThreshold: 0.18,
      speaker: 'ren',
      voiceId: 'ren_limit',
      jp: '燃え尽きろ……灰燼の極撃！',
      fr: 'Consume-toi… Brèche des Cendres !',
      qte: {
        kind: 'strike',
        title: 'ÉCLAT DE L’HÉRITIER',
        subtitle: 'Transperce le silence éternel',
        duration: 2.2,
        steps: ['ESP']
      }
    },
    outroLines: [
      {
        speaker: 'lyra',
        voiceId: 'lyra_act6',
        jp: '翡翠の光が、ついに真の継承者を選んだのね。',
        fr: 'La lumière de jade a enfin choisi son véritable héritier.'
      }
    ]
  },
  {
    id: 'act7',
    num: 'VII',
    title: 'Le Trône du Néant',
    jpTitle: '虚空の玉座',
    subtitle: 'Lorsque toute cendre converge vers la couronne',
    location: 'Couronne Brisée de Malakor',
    variant: 'embers',
    mode: 'duel',
    bossId: 'malakor_sovereign',
    rewardGp: 750,
    unlocksMonsters: [
      'dusk_inquisitor',
      'pyre_archdeacon',
      'emerald_arbiter',
      'void_seraph',
      'crown_echo',
      'malakor_sovereign'
    ],
    introLines: [
      {
        speaker: 'narrator',
        voiceId: 'nar_act7',
        jp: '虚空の玉座。すべての灰が王冠へ集う時、最後の夜明けが始まる。',
        fr: 'Le Trône du Néant. Lorsque toute cendre converge vers la couronne, la dernière aube s’élève.'
      },
      {
        speaker: 'malakor',
        voiceId: 'malakor_intro',
        jp: 'よくぞここまで辿り着いた、光の子よ。だが希望など、ただの幻だ。',
        fr: 'Tu as osé venir jusqu’ici, enfant de la lumière. Mais l’espoir n’est qu’une illusion.'
      },
      {
        speaker: 'sera',
        voiceId: 'sera_act7',
        jp: '信じてるわ、レン。この一撃で、長い夜を終わらせよう！',
        fr: 'Je crois en toi, Ren. Par ce coup, mettons fin à la longue nuit !'
      }
    ],
    midBattleCue: {
      hpThreshold: 0.5,
      speaker: 'malakor',
      voiceId: 'malakor_phase2',
      jp: '面白い……ならば見せてやろう、深淵の真なる力を！',
      fr: 'Intéressant… Contemple alors la véritable puissance de l’abîme !',
      qte: {
        kind: 'clash',
        title: 'ASSAUT DE L’ABÎME',
        subtitle: 'Tiens bon face à la couronne de Malakor',
        duration: 3.0,
        steps: ['ESP']
      }
    },
    finisherQte: {
      hpThreshold: 0.18,
      speaker: 'malakor',
      voiceId: 'malakor_qte',
      jp: '消え去れ！終焉の闇よ！',
      fr: 'Disparais ! Ténèbres de la fin du monde !',
      qte: {
        kind: 'sequence',
        title: 'DERNIÈRE AUBE',
        subtitle: 'Exécute l’enchaînement souverain pour briser le Voile',
        duration: 3.2,
        steps: ['E', 'F', 'MAJ']
      }
    },
    outroLines: [
      {
        speaker: 'malakor',
        voiceId: 'malakor_defeat',
        jp: 'ばかな……この俺の闇が……光に、溶けていく……。',
        fr: 'Impossible… mes ténèbres… se dissolvent dans la lumière…'
      },
      {
        speaker: 'ren',
        voiceId: 'ren_win',
        jp: '終わったな。まだ俺たちの戦いは続く。',
        fr: 'C’est fini… mais notre combat ne fait que commencer.'
      },
      {
        speaker: 'narrator',
        voiceId: 'nar_epilogue',
        jp: 'こうして灰の帳は晴れ、新たな夜明けが世界を包んだ。物語は、君の剣と共に刻まれる。',
        fr: 'Ainsi se dissipa le Voile de Cendre, et l’aube nouvelle embrassa le monde. La légende demeure gravée par ta lame.'
      }
    ]
  }
]);

const ACT_INDEX = new Map(CAMPAIGN_ACTS.map((act, i) => [act.id, i]));

/**
 * Retrieve a campaign act by ID.
 * @param {string} id
 * @returns {object|null}
 */
export function getActById(id) {
  const idx = ACT_INDEX.get(id);
  return idx === undefined ? null : CAMPAIGN_ACTS[idx];
}

/**
 * Return the next act ID after `currentId`, or `null` at the finale.
 * @param {string} currentId
 * @returns {string|null}
 */
export function getNextActId(currentId) {
  const idx = ACT_INDEX.get(currentId);
  if (idx === undefined || idx + 1 >= CAMPAIGN_ACTS.length) return null;
  return CAMPAIGN_ACTS[idx + 1].id;
}

/**
 * Act I is always unlocked; Act N is unlocked once Act N-1 is completed.
 * @param {string} actId
 * @param {Iterable<string>} [completedActs]
 * @returns {boolean}
 */
export function isActUnlocked(actId, completedActs = []) {
  const idx = ACT_INDEX.get(actId);
  if (idx === undefined) return false;
  if (idx === 0) return true;
  const done = completedActs instanceof Set ? completedActs : new Set(completedActs || []);
  return done.has(CAMPAIGN_ACTS[idx - 1].id);
}
