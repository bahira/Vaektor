// Chapter I narrative state machine: "L'Éveil du Sanctuaire" (4 acts, dialogues, seals, barrier, epilogue & Rank S/SS/SSS).

const PORTRAITS = {
  elder: './assets/levier-ia/portrait-elder.webp',
  yoann: './assets/levier-ia/portrait-yoann.webp',
  romain: './assets/levier-ia/portrait-romain.webp',
  vespera: './assets/levier-ia/portrait-vespera.webp',
};

export const DIALOGUE_SCRIPTS = {
  intro: [
    {
      speaker: 'Maître Alric',
      role: 'Gardien du Hameau',
      portrait: PORTRAITS.elder,
      text: "Yoann, Romain… l'Arbre Levier-IA pâlit derrière les brumes du nord. La barrière du Sanctuaire est scellée depuis que Vespera s'en est emparée.",
    },
    {
      speaker: 'Yoann',
      role: 'Fondateur · Lame Levier',
      portrait: PORTRAITS.yoann,
      text: "Nous allons traverser le pont de la rivière et ranimer les deux Sceaux Runiques dans les Ruines du Savoir. Prêt, Romain ?",
    },
    {
      speaker: 'Romain',
      role: 'COO & FDE · Sceptre XENO',
      portrait: PORTRAITS.romain,
      text: "Systèmes prêts : bascule entre nous avec [C] (ou un portrait), pare les ondes avec [F], et lance le Ring Command avec [Q/Tab] !",
    },
  ],
  seal0: [
    {
      speaker: 'Romain',
      role: 'COO & FDE',
      portrait: PORTRAITS.romain,
      text: "Sceau de Souveraineté réactivé ! L'énergie de l'ouest afflue déjà vers le portail du Sanctuaire.",
    },
  ],
  seal1: [
    {
      speaker: 'Yoann',
      role: 'Fondateur',
      portrait: PORTRAITS.yoann,
      text: "Sceau d'IA Opérationnelle éveillé ! Aucune donnée ne quitte le sanctuaire — place à l'exécution.",
    },
  ],
  barrierDown: [
    {
      speaker: 'Maître Alric',
      role: 'Gardien du Hameau',
      portrait: PORTRAITS.elder,
      text: "Les deux sceaux résonnent à l'unisson ! La Barrière Arcanique vient de se briser. Entrez dans le Sanctuaire et affrontez Vespera !",
    },
  ],
  bossIntro: [
    {
      speaker: 'Vespera',
      role: 'Souveraine de l’Ombre',
      portrait: PORTRAITS.vespera,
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
};

export function createStoryManager(callbacks = {}) {
  const state = {
    act: 1, // 1=village/bridge, 2=ruins seals, 3=boss sanctuary, 4=victory/epilogue
    seals: [false, false],
    barrierBroken: false,
    elderTalked: false,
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

  function activateSeal(index) {
    if (index < 0 || index > 1 || state.seals[index]) return false;
    state.seals[index] = true;
    if (state.act < 2) state.act = 2;
    const both = state.seals[0] && state.seals[1];
    if (both && !state.barrierBroken) {
      state.barrierBroken = true;
      state.act = 3;
      if (callbacks.onBarrierBreak) callbacks.onBarrierBreak();
      pushDialogue(DIALOGUE_SCRIPTS.barrierDown);
    } else {
      pushDialogue(index === 0 ? DIALOGUE_SCRIPTS.seal0 : DIALOGUE_SCRIPTS.seal1);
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
        target: [-7.6, -2.8],
      };
    }
    if (!state.seals[0]) {
      return { act: 'ACTE II', text: 'Activer le Sceau Souveraineté (1/2)', target: [-7.6, -2.8] };
    }
    return { act: 'ACTE II', text: 'Activer le Sceau IA Opérationnelle (1/2)', target: [7.6, -2.8] };
  }

  function computeRank(maxCombo, lv) {
    // Generous yet rewarding scoring so skillful runs reliably earn S / SS / SSS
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
      pushDialogue(DIALOGUE_SCRIPTS.intro, () => {
        if (state.act === 1) state.act = 2;
        if (callbacks.onObjectiveChange) callbacks.onObjectiveChange(getObjective());
      });
    },
    talkElder() {
      state.elderTalked = true;
      if (!state.barrierBroken) {
        pushDialogue([
          {
            speaker: 'Maître Alric',
            role: 'Gardien du Hameau',
            portrait: PORTRAITS.elder,
            text: state.seals.some(Boolean)
              ? 'Encore un Sceau Runique à réveiller dans les Ruines au nord du pont ! Courage, jeunes pionniers.'
              : 'Traversez le pont de bois puis approchez les deux obélisques runiques [E] pour briser la barrière du Sanctuaire.',
          },
        ]);
      } else {
        pushDialogue(DIALOGUE_SCRIPTS.barrierDown);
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
      pushDialogue(DIALOGUE_SCRIPTS.bossIntro, onAfter);
    },
    triggerEpilogue(onAfter) {
      if (state.epiloguePlayed) {
        if (onAfter) onAfter();
        return;
      }
      state.epiloguePlayed = true;
      state.act = 4;
      if (callbacks.onObjectiveChange) callbacks.onObjectiveChange(getObjective());
      pushDialogue(DIALOGUE_SCRIPTS.epilogue, onAfter);
    },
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
          if (audio && state.charIdx > prev && state.charIdx % 4 === 0) audio.sfxDialogueBlip();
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
