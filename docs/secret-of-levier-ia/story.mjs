// Chapter I narrative state machine: "Awakening of the Sanctuary"
// 4 acts, JP-voiced dialogues with English subtitles, touch-aware control hints, Ancient Lore Stele, non-blocking banter whispers, & Rank S/SS/SSS.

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
        speaker: 'Master Alric',
        role: 'Hamlet Guardian',
        portrait: PORTRAITS.elder,
        voice: 'alricIntro',
        text: 'Yoann, Romain… the Levier-IA Tree grows pale beyond the northern mist. The Sanctuary barrier has been sealed ever since Vespera claimed it.',
      },
      {
        speaker: 'Yoann',
        role: 'Founder · Levier Blade',
        portrait: PORTRAITS.yoann,
        voice: 'yoannReady',
        text: 'We will cross the river bridge and rekindle the two Runic Seals inside the Ruins of Knowledge. Ready, Romain?',
      },
      {
        speaker: 'Romain',
        role: 'COO & FDE · XENO Scepter',
        portrait: PORTRAITS.romain,
        voice: 'romainReady',
        text: isTouch
          ? 'Systems ready: tap a portrait to swap heroes, PAR to parry, and swipe the 3D Ring to cast magic!'
          : 'Systems ready: swap between us with [C] (or a portrait), parry waves with [F], and spin the Ring Command with [Q/Tab]!',
      },
    ],
    loreStele: [
      {
        speaker: 'Ancient Stele',
        role: 'Chronicle of the Ruins',
        portrait: PORTRAITS.elder,
        text: '"Before the veil of shadow, the Levier-IA Tree granted builders knowledge that was lean, free, and verifiable."',
      },
      {
        speaker: 'Romain',
        role: 'COO & FDE · XENO Scepter',
        portrait: PORTRAITS.romain,
        text: 'The engravings still resonate… Vespera fears our precision. Let us awaken both Runic Seals to shatter her barrier!',
      },
    ],
    seal0: [
      {
        speaker: 'Romain',
        role: 'COO & FDE',
        portrait: PORTRAITS.romain,
        voice: 'romainReady',
        text: 'Sovereignty Seal reactivated! Power from the west is already surging into the Sanctuary gate.',
      },
    ],
    seal1: [
      {
        speaker: 'Yoann',
        role: 'Founder',
        portrait: PORTRAITS.yoann,
        voice: 'yoannReady',
        text: 'Operational AI Seal awakened! Zero data leaves the sanctuary — time to execute.',
      },
    ],
    barrierDown: [
      {
        speaker: 'Master Alric',
        role: 'Hamlet Guardian',
        portrait: PORTRAITS.elder,
        voice: 'sealAwaken',
        text: 'Both seals resonate in unison! The Arcane Barrier has shattered. Enter the Sanctuary and confront Vespera!',
      },
    ],
    bossIntro: [
      {
        speaker: 'Vespera',
        role: 'Sovereign of Shadow',
        portrait: PORTRAITS.vespera,
        voice: 'vesperaIntro',
        text: 'Ambitious mortals… You dare pit a sovereign eleven-kilobyte engine against my legions of mist?',
      },
      {
        speaker: 'Yoann',
        role: 'Founder',
        portrait: PORTRAITS.yoann,
        text: 'Eleven certified kilobytes, zero dependencies, zero fluff. Romain, let us terminate her process!',
      },
      {
        speaker: 'Romain',
        role: 'COO & FDE',
        portrait: PORTRAITS.romain,
        text: 'Builds ready — let us strike!',
      },
    ],
    epilogue: [
      {
        speaker: 'Vespera',
        role: 'Pacified Sovereign',
        portrait: PORTRAITS.vespera,
        voice: 'victoryEpilogue',
        text: 'Such precision… such discipline… The Levier-IA Tree rests in worthy hands.',
      },
      {
        speaker: 'Yoann',
        role: 'Founder',
        portrait: PORTRAITS.yoann,
        text: 'The valley breathes again. Chapter I complete, thanks to our duo!',
      },
      {
        speaker: 'Master Alric',
        role: 'Hamlet Guardian',
        portrait: PORTRAITS.elder,
        text: 'Your names will echo across the realm. May your algorithms stay fast, lean, and sovereign.',
      },
    ],
    prologueIntro: [
      {
        speaker: 'Archon Prime',
        role: 'Astral Echo · Lv.50',
        portrait: PORTRAITS.archon,
        voice: 'prologueCall',
        text: 'So ends your ascent… Eight thousand cycles inside the Celestial Citadel, for a single eleven-kilobyte kernel?',
      },
      {
        speaker: 'Yoann',
        role: 'Founder · Astral Blade Lv.50',
        portrait: PORTRAITS.yoann,
        text: 'This is only a glimpse of the future, Romain! Unleash the full power of XENO — Astral Valkyrie is ready!',
      },
      {
        speaker: 'Romain',
        role: 'COO & FDE · Astral Scepter Lv.50',
        portrait: PORTRAITS.romain,
        text: isTouch
          ? 'Summon gauge at 100%! Tap SUMMON or SKL to cleave Archon Prime!'
          : 'Summon gauge at 100%! Press [G] to summon Astral Valkyrie or [1] for your Omnislash!',
      },
    ],
    prologueShatter: [
      {
        speaker: 'Archon Prime',
        role: 'Shattered Echo',
        portrait: PORTRAITS.archon,
        text: 'The veil tears apart… Return to the beginning, builders. Forge those blades in the true light of Levier-IA…',
      },
      {
        speaker: 'Yoann',
        role: 'Levier Hamlet · Lv.1',
        portrait: PORTRAITS.yoann,
        text: 'A dream… No, a promise! Let us find Master Alric and awaken our weapons all the way back to that peak!',
      },
    ],
  };
}

export const BANTER_BEATS = {
  bridgeEnter: {
    speaker: 'Yoann',
    portrait: PORTRAITS.yoann,
    text: 'The river bridge! Stay sharp, Romain — creatures prowl along the bank.',
  },
  ruinsEnter: {
    speaker: 'Romain',
    portrait: PORTRAITS.romain,
    text: 'The Ruins of Knowledge. Spot the glowing stele and the two Runic Seals!',
    voice: 'romainReady',
  },
  chestLoot: {
    speaker: 'Yoann',
    portrait: PORTRAITS.yoann,
    text: 'Great haul! Candy and Faerie Walnuts are ready in the 3D Ring.',
  },
  bossPhase2: {
    speaker: 'Vespera',
    portrait: PORTRAITS.vespera,
    voice: 'vesperaPhase2',
    text: 'Interesting… Then face the storm of my Shadow Crystals!',
  },
  orbBreak: {
    speaker: 'Romain',
    portrait: PORTRAITS.romain,
    text: 'Nice hit! The resonance is rebounding straight into Vespera!',
  },
  enterForge: {
    speaker: 'Borin',
    portrait: PORTRAITS.borin,
    text: 'Welcome to the Aether Forge! Bring Runic Shards to temper your blades.',
  },
  enterInn: {
    speaker: 'Lyra',
    portrait: PORTRAITS.lyra,
    text: 'Warm up by the hearth! A rest clears all RISK and Bounties pay handsomely.',
  },
  enterDungeon: {
    speaker: 'Romain',
    portrait: PORTRAITS.romain,
    text: 'The Core Catacombs… Activate both crystal switches and watch for trapped tiles!',
  },
  partBreak: {
    speaker: 'Yoann',
    portrait: PORTRAITS.yoann,
    text: 'Part broken! Its armor shattered — keep the chain going!',
  },
  coopJoin: {
    speaker: 'Aria',
    portrait: PORTRAITS.aria,
    text: 'Astral Blade in position! SE(3) sync locked.',
  },
  enterDesert: {
    speaker: 'Yoann',
    portrait: PORTRAITS.yoann,
    text: 'The Ochre Desert… The wind burns here. An ancient chest gleams behind the obelisks!',
  },
  enterTundra: {
    speaker: 'Romain',
    portrait: PORTRAITS.romain,
    text: 'The Boreal Tundra! Look at that aurora… the Leviathan Crystal hums nearby.',
  },
  enterVolcano: {
    speaker: 'Yoann',
    portrait: PORTRAITS.yoann,
    text: 'The Obsidian Caldera! Watch out for embers and magma golems.',
  },
  enterStorm: {
    speaker: 'Romain',
    portrait: PORTRAITS.romain,
    text: 'The Storm Marsh… Lightning charges the air. Perfect place to test our skills!',
  },
  summonCast: {
    speaker: 'Yoann',
    portrait: PORTRAITS.yoann,
    voice: 'summonCall',
    text: 'Aether Guardian — answer our call and set the horizon ablaze!',
  },
  weaponMasteryUp: {
    speaker: 'Romain',
    portrait: PORTRAITS.romain,
    text: 'Our weapons are evolving! Open the Arsenal to equip the new skin and unlocked skill.',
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
    if (state.act === 4) return { act: 'END', text: 'Chapter I complete · Sanctuary freed', target: null };
    if (state.barrierBroken) {
      return {
        act: 'ACT III',
        text: 'Defeat Vespera in the Sanctuary',
        target: [0, -22.5],
      };
    }
    if (!state.seals[0] && !state.seals[1]) {
      return {
        act: state.elderTalked ? 'ACT II' : 'ACT I',
        text: state.elderTalked
          ? 'Activate the Runic Seals (0/2)'
          : 'Cross the bridge · Seals (0/2)',
        target: [-6.8, -3.2],
      };
    }
    if (!state.seals[0]) {
      return { act: 'ACT II', text: 'Activate the Sovereignty Seal (1/2)', target: [-6.8, -3.2] };
    }
    return { act: 'ACT II', text: 'Activate the Operational AI Seal (1/2)', target: [6.8, -3.2] };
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
    if (score >= 165) return { rank: 'SSS', label: 'Legend of Levier-IA', score };
    if (score >= 135) return { rank: 'SS', label: 'Master of the Sanctuary', score };
    return { rank: 'S', label: 'Hero of the Valley', score };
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
            speaker: 'Master Alric',
            role: 'Hamlet Guardian',
            portrait: PORTRAITS.elder,
            voice: 'alricIntro',
            text: state.seals.some(Boolean)
              ? 'One more Runic Seal to awaken in the Ruins north of the bridge! Courage, young pioneers.'
              : isTouch
                ? 'Cross the wooden bridge, then tap ACT near both runic obelisks to shatter the Sanctuary barrier.'
                : 'Cross the wooden bridge, then approach both runic obelisks [E] to shatter the Sanctuary barrier.',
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
          state.charIdx = Math.min(state.currentLine.text.length, state.charIdx + step);
          if (callbacks.onDialogueTick) {
            callbacks.onDialogueTick(state.currentLine.text.slice(0, state.charIdx), state.charIdx >= state.currentLine.text.length);
          }
          if (audio && state.charIdx % 4 === 0 && !state.currentLine.voice) audio.sfxTypeTick?.();
        }
      }
    },
  };
}
