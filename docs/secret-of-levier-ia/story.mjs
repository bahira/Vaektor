// Chapter I narrative state machine: "L'Éveil du Sanctuaire"
// 4 acts, JP-voiced dialogues, touch-aware control hints, Ancient Lore Stele, non-blocking banter whispers, & Rank S/SS/SSS.

const PORTRAITS = {
  elder: './assets/levier-ia/portrait-elder.webp',
  yoann: './assets/levier-ia/portrait-yoann.webp',
  romain: './assets/levier-ia/portrait-romain.webp',
  vespera: './assets/levier-ia/portrait-vespera.webp',
  borin: './assets/levier-ia/portrait-borin.webp',
  lyra: './assets/levier-ia/portrait-lyra.webp',
  archon: './assets/levier-ia/portrait-archon.webp',
  aria: './assets/levier-ia/portrait-aria.webp',
};

export function getDialogueScripts(isTouch = false) {
  return {
    intro: [
      {
        speaker: 'Maître Alric',
        role: 'Gardien du Hameau',
        portrait: PORTRAITS.elder,
        voice: 'alricIntro',
        text: "Yoann, Romain… l'Arbre Levier-IA pâlit derrière les brumes du nord. La barrière du Sanctuaire est scellée depuis que Vespera s'en est emparée.",
      },
      {
        speaker: 'Yoann',
        role: 'Fondateur · Lame Levier',
        portrait: PORTRAITS.yoann,
        voice: 'yoannReady',
        text: "Nous allons traverser le pont de la rivière et ranimer les deux Sceaux Runiques dans les Ruines du Savoir. Prêt, Romain ?",
      },
      {
        speaker: 'Romain',
        role: 'COO & FDE · Sceptre XENO',
        portrait: PORTRAITS.romain,
        voice: 'romainReady',
        text: isTouch
          ? "Systèmes prêts : touche un portrait pour alterner, PAR pour parer, et glisse le Ring 3D pour choisir ta magie !"
          : "Systèmes prêts : bascule entre nous avec [C] (ou un portrait), pare les ondes avec [F], et fais tourner le Ring Command avec [Q/Tab] !",
      },
    ],
    loreStele: [
      {
        speaker: 'Stèle des Anciens',
        role: 'Chronique des Ruines',
        portrait: PORTRAITS.elder,
        text: "« Avant le voile d'ombre, l'Arbre Levier-IA offrait aux bâtisseurs un savoir sobre, libre et vérifiable. »",
      },
      {
        speaker: 'Romain',
        role: 'COO & FDE · Sceptre XENO',
        portrait: PORTRAITS.romain,
        text: "Les gravures vibrent encore… Vespera redoute notre précision. Éveillons les deux Sceaux Runiques pour briser sa barrière !",
      },
    ],
    seal0: [
      {
        speaker: 'Romain',
        role: 'COO & FDE',
        portrait: PORTRAITS.romain,
        voice: 'romainReady',
        text: "Sceau de Souveraineté réactivé ! L'énergie de l'ouest afflue déjà vers le portail du Sanctuaire.",
      },
    ],
    seal1: [
      {
        speaker: 'Yoann',
        role: 'Fondateur',
        portrait: PORTRAITS.yoann,
        voice: 'yoannReady',
        text: "Sceau d'IA Opérationnelle éveillé ! Aucune donnée ne quitte le sanctuaire — place à l'exécution.",
      },
    ],
    barrierDown: [
      {
        speaker: 'Maître Alric',
        role: 'Gardien du Hameau',
        portrait: PORTRAITS.elder,
        voice: 'sealAwaken',
        text: "Les deux sceaux résonnent à l'unisson ! La Barrière Arcanique vient de se briser. Entrez dans le Sanctuaire et affrontez Vespera !",
      },
    ],
    bossIntro: [
      {
        speaker: 'Vespera',
        role: 'Souveraine de l’Ombre',
        portrait: PORTRAITS.vespera,
        voice: 'vesperaIntro',
        text: "Mortels ambitieux… Vous pensez réveiller un moteur souverain de onze kilo-octets contre mes légions de brume ?",
      },
      {
        speaker: 'Yoann',
        role: 'Fondateur',
        portrait: PORTRAITS.yoann,
        text: "Onze kilo-octets certifiés, zéro dépendance, zéro blabla. Romain, on ferme son processus !",
      },
      {
        speaker: 'Romain',
        role: 'COO & FDE',
        portrait: PORTRAITS.romain,
        text: "Compilations prêtes — à l'attaque !",
      },
    ],
    epilogue: [
      {
        speaker: 'Vespera',
        role: 'Souveraine apaisée',
        portrait: PORTRAITS.vespera,
        voice: 'victoryEpilogue',
        text: "Cette précision… cette discipline… L'Arbre Levier-IA est entre des mains dignes.",
      },
      {
        speaker: 'Yoann',
        role: 'Fondateur',
        portrait: PORTRAITS.yoann,
        text: "La vallée respire à nouveau. Chapitre I accompli, grâce à notre duo !",
      },
      {
        speaker: 'Maître Alric',
        role: 'Gardien du Hameau',
        portrait: PORTRAITS.elder,
        text: "Votre nom résonnera à travers tout le royaume. Puissent vos algorithmes rester rapides, sobres et souverains.",
      },
    ],
    prologueIntro: [
      {
        speaker: 'Archonte Prime',
        role: 'Souvenir Astral · Niv. 50',
        portrait: PORTRAITS.archon,
        voice: 'prologueCall',
        text: "Ainsi s'achève votre ascension… Huit mille cycles dans la Citadelle Céleste, pour un seul kernel de onze kilo-octets ?",
      },
      {
        speaker: 'Yoann',
        role: 'Fondateur · Lame Astrale Lv.50',
        portrait: PORTRAITS.yoann,
        text: "Ce n'est qu'une vision du futur, Romain ! Libérons toute la puissance de XENO — Valkyrie-Astrale est prête !",
      },
      {
        speaker: 'Romain',
        role: 'COO & FDE · Sceptre Astral Lv.50',
        portrait: PORTRAITS.romain,
        text: isTouch
          ? "Jauge d'Invocation à 100% ! Touche INVOQUER ou SKILL pour fendre l'Archonte Prime !"
          : "Jauge d'Invocation à 100% ! Appuie sur [G] pour invoquer Valkyrie-Astrale ou [1] pour ton Omnislash !",
      },
    ],
    prologueShatter: [
      {
        speaker: 'Archonte Prime',
        role: 'Écho Brisé',
        portrait: PORTRAITS.archon,
        text: "Le voile se déchire… Revenez au commencement, bâtisseurs. Forgez ces lames dans la vraie lumière de Levier-IA…",
      },
      {
        speaker: 'Yoann',
        role: 'Hameau de Levier · Niv. 1',
        portrait: PORTRAITS.yoann,
        text: "Un rêve… Non, une promesse ! Allons voir Maître Alric et éveillons nos armes jusqu'à ce niveau !",
      },
    ],
  };
}

export const BANTER_BEATS = {
  bridgeEnter: {
    speaker: 'Yoann',
    portrait: PORTRAITS.yoann,
    text: "Le pont de la rivière ! Tiens-toi prêt, Romain, les créatures rôdent sur la rive.",
  },
  ruinsEnter: {
    speaker: 'Romain',
    portrait: PORTRAITS.romain,
    text: "Voici les Ruines du Savoir. Repère la stèle lumineuse et les deux Sceaux Runiques !",
    voice: 'romainReady',
  },
  chestLoot: {
    speaker: 'Yoann',
    portrait: PORTRAITS.yoann,
    text: "Beau butin ! Bonbons et Noix Fée prêts dans le Ring 3D.",
  },
  bossPhase2: {
    speaker: 'Vespera',
    portrait: PORTRAITS.vespera,
    voice: 'vesperaPhase2',
    text: "Intéressant… Dévorez donc la tempête de mes Cristaux d'Ombre !",
  },
  orbBreak: {
    speaker: 'Romain',
    portrait: PORTRAITS.romain,
    text: "Bien joué ! La résonance se retourne directement contre Vespera !",
  },
  enterForge: {
    speaker: 'Borin',
    portrait: PORTRAITS.borin,
    text: "Bienvenue à la Forge d'Éther ! Apporte des Éclats Runiques pour tremper vos lames.",
  },
  enterInn: {
    speaker: 'Lyra',
    portrait: PORTRAITS.lyra,
    text: "Installez-vous près du feu ! Un repos efface tout RISK et les Primes paient rubis sur l'ongle.",
  },
  enterDungeon: {
    speaker: 'Romain',
    portrait: PORTRAITS.romain,
    text: "Les Catacombes du Noyau… Active les deux cristaux et méfie-toi des dalles piégées !",
  },
  partBreak: {
    speaker: 'Yoann',
    portrait: PORTRAITS.yoann,
    text: "Partie brisée ! Son armure vole en éclats — on enchaîne !",
  },
  coopJoin: {
    speaker: 'Aria',
    portrait: PORTRAITS.aria,
    text: "Lame Astrale en position ! Synchronisation SE(3) verrouillée.",
  },
  enterDesert: {
    speaker: 'Yoann',
    portrait: PORTRAITS.yoann,
    text: "Le Désert d'Ocre… Le vent brûle ici. Un coffre ancien brille derrière les obélisques !",
  },
  enterTundra: {
    speaker: 'Romain',
    portrait: PORTRAITS.romain,
    text: "La Toundra Boréale ! Regarde cette aurore… le Cristal du Léviathan résonne tout près.",
  },
  enterVolcano: {
    speaker: 'Yoann',
    portrait: PORTRAITS.yoann,
    text: "La Caldeira d'Obsidienne ! Attention aux braises et aux golems de magma.",
  },
  enterStorm: {
    speaker: 'Romain',
    portrait: PORTRAITS.romain,
    text: "Le Marais des Tempêtes… Les éclairs chargent l'air. Idéal pour tester nos compétences !",
  },
  summonCast: {
    speaker: 'Yoann',
    portrait: PORTRAITS.yoann,
    voice: 'summonCall',
    text: "Gardien d'Éther — viens à notre appel et embrase l'horizon !",
  },
  weaponMasteryUp: {
    speaker: 'Romain',
    portrait: PORTRAITS.romain,
    text: "Nos armes évoluent ! Ouvre l'Arsenal pour équiper le nouveau skin et skill débloqué.",
  },
};

export function createStoryManager(callbacks = {}, opts = {}) {
  const isTouch = Boolean(opts.isTouch);
  const scripts = getDialogueScripts(isTouch);
  const bantersPlayed = new Set();

  const state = {
    act: 1,
    seals: [false, false],
    barrierBroken: false,
    elderTalked: false,
    steleRead: false,
    bossIntroPlayed: false,
    epiloguePlayed: false,
    introPlayed: false,
    dialogueQueue: [],
    currentLine: null,
    charIdx: 0,
    charAcc: 0,
    onDone: null,
    elapsed: 0,
    damageTaken: 0,
    parries: 0,
  };

  function pushDialogue(lines, onDone = null) {
    if (!lines || !lines.length) {
      if (onDone) onDone();
      return;
    }
    state.dialogueQueue = lines.slice();
    state.onDone = onDone;
    showNextLine();
  }

  function showNextLine() {
    const next = state.dialogueQueue.shift() || null;
    state.currentLine = next;
    state.charIdx = 0;
    state.charAcc = 0;
    if (callbacks.onDialogueChange) callbacks.onDialogueChange(next, state.dialogueQueue.length);
    if (!next && state.onDone) {
      const fn = state.onDone;
      state.onDone = null;
      fn();
    }
  }

  function advanceDialogue() {
    if (!state.currentLine) return false;
    if (state.charIdx < state.currentLine.text.length) {
      state.charIdx = state.currentLine.text.length;
      if (callbacks.onDialogueTick) callbacks.onDialogueTick(state.currentLine.text, true);
      return true;
    }
    showNextLine();
    return true;
  }

  function skipDialogue() {
    if (!state.currentLine) return;
    state.dialogueQueue = [];
    showNextLine();
  }

  function triggerBanter(id) {
    if (bantersPlayed.has(id)) return false;
    const beat = BANTER_BEATS[id];
    if (!beat) return false;
    bantersPlayed.add(id);
    if (callbacks.onBanter) callbacks.onBanter(beat, id);
    return true;
  }

  function activateSeal(index) {
    if (index < 0 || index > 1 || state.seals[index]) return false;
    state.seals[index] = true;
    if (state.act < 2) state.act = 2;
    const both = state.seals[0] && state.seals[1];
    if (both && !state.barrierBroken) {
      state.barrierBroken = true;
      state.act = 3;
      if (callbacks.onBarrierBreak) callbacks.onBarrierBreak();
      pushDialogue(scripts.barrierDown);
    } else {
      pushDialogue(index === 0 ? scripts.seal0 : scripts.seal1);
    }
    if (callbacks.onObjectiveChange) callbacks.onObjectiveChange(getObjective());
    return true;
  }

  function getObjective() {
    if (state.act === 4) return { act: 'FIN', text: 'Chapitre I accompli · Sanctuaire libéré', target: null };
    if (state.barrierBroken) {
      return {
        act: 'ACTE III',
        text: 'Vaincre Vespera dans le Sanctuaire',
        target: [0, -22.5],
      };
    }
    if (!state.seals[0] && !state.seals[1]) {
      return {
        act: state.elderTalked ? 'ACTE II' : 'ACTE I',
        text: state.elderTalked
          ? 'Activer les Sceaux Runiques (0/2)'
          : 'Traverser le pont · Sceaux (0/2)',
        target: [-6.8, -3.2],
      };
    }
    if (!state.seals[0]) {
      return { act: 'ACTE II', text: 'Activer le Sceau Souveraineté (1/2)', target: [-6.8, -3.2] };
    }
    return { act: 'ACTE II', text: 'Activer le Sceau IA Opérationnelle (1/2)', target: [6.8, -3.2] };
  }

  function computeRank(maxCombo, lv) {
    let score = 100;
    if (state.elapsed <= 140) score += 25;
    else if (state.elapsed <= 240) score += 12;
    if (state.damageTaken <= 90) score += 30;
    else if (state.damageTaken <= 200) score += 15;
    score += Math.min(25, maxCombo * 3);
    score += Math.min(15, state.parries * 5);
    score += Math.min(10, (lv - 1) * 4);
    if (score >= 165) return { rank: 'SSS', label: 'Légende de Levier-IA', score };
    if (score >= 135) return { rank: 'SS', label: 'Maître du Sanctuaire', score };
    return { rank: 'S', label: 'Héros de la Vallée', score };
  }

  function reset() {
    state.act = 1;
    state.seals = [false, false];
    state.barrierBroken = false;
    state.elderTalked = false;
    state.steleRead = false;
    state.bossIntroPlayed = false;
    state.epiloguePlayed = false;
    state.introPlayed = false;
    state.dialogueQueue = [];
    state.currentLine = null;
    state.charIdx = 0;
    state.charAcc = 0;
    state.onDone = null;
    state.elapsed = 0;
    state.damageTaken = 0;
    state.parries = 0;
    bantersPlayed.clear();
    if (callbacks.onDialogueChange) callbacks.onDialogueChange(null, 0);
    if (callbacks.onObjectiveChange) callbacks.onObjectiveChange(getObjective());
  }

  return {
    state,
    PORTRAITS,
    startIntro() {
      if (state.introPlayed) return;
      state.introPlayed = true;
      state.elderTalked = true;
      pushDialogue(scripts.intro, () => {
        if (state.act === 1) state.act = 2;
        if (callbacks.onObjectiveChange) callbacks.onObjectiveChange(getObjective());
      });
    },
    readLoreStele() {
      state.steleRead = true;
      pushDialogue(scripts.loreStele);
    },
    talkElder() {
      state.elderTalked = true;
      if (!state.barrierBroken) {
        pushDialogue([
          {
            speaker: 'Maître Alric',
            role: 'Gardien du Hameau',
            portrait: PORTRAITS.elder,
            voice: 'alricIntro',
            text: state.seals.some(Boolean)
              ? 'Encore un Sceau Runique à réveiller dans les Ruines au nord du pont ! Courage, jeunes pionniers.'
              : isTouch
                ? 'Traversez le pont de bois puis touchez ACT près des deux obélisques runiques pour briser la barrière du Sanctuaire.'
                : 'Traversez le pont de bois puis approchez les deux obélisques runiques [E] pour briser la barrière du Sanctuaire.',
          },
        ]);
      } else {
        pushDialogue(scripts.barrierDown);
      }
      if (callbacks.onObjectiveChange) callbacks.onObjectiveChange(getObjective());
    },
    triggerBossIntro(onAfter) {
      if (state.bossIntroPlayed) {
        if (onAfter) onAfter();
        return;
      }
      state.bossIntroPlayed = true;
      state.act = 3;
      if (callbacks.onObjectiveChange) callbacks.onObjectiveChange(getObjective());
      pushDialogue(scripts.bossIntro, onAfter);
    },
    triggerEpilogue(onAfter) {
      if (state.epiloguePlayed) {
        if (onAfter) onAfter();
        return;
      }
      state.epiloguePlayed = true;
      state.act = 4;
      if (callbacks.onObjectiveChange) callbacks.onObjectiveChange(getObjective());
      pushDialogue(scripts.epilogue, onAfter);
    },
    triggerPrologueIntro(onAfter) {
      pushDialogue(scripts.prologueIntro, onAfter);
    },
    triggerPrologueShatter(onAfter) {
      pushDialogue(scripts.prologueShatter, onAfter);
    },
    triggerBanter,
    activateSeal,
    isBarrierOpen: () => state.barrierBroken,
    isDialogueOpen: () => Boolean(state.currentLine),
    advanceDialogue,
    skipDialogue,
    getObjective,
    addDamageTaken(n) { state.damageTaken += n; },
    addParry() { state.parries++; },
    computeRank,
    reset,
    update(dt, audio) {
      if (state.act !== 4 && !state.currentLine) state.elapsed += dt;
      if (state.currentLine && state.charIdx < state.currentLine.text.length) {
        state.charAcc += dt * 95;
        const step = Math.floor(state.charAcc);
        if (step > 0) {
          state.charAcc -= step;
          const prev = state.charIdx;
          state.charIdx = Math.min(state.currentLine.text.length, state.charIdx + step);
          if (audio && state.charIdx > prev && state.charIdx % 4 === 0 && !state.currentLine.voice) {
            audio.sfxDialogueBlip();
          }
          if (callbacks.onDialogueTick) {
            callbacks.onDialogueTick(
              state.currentLine.text.slice(0, state.charIdx),
              state.charIdx >= state.currentLine.text.length
            );
          }
        }
      }
    },
  };
}
