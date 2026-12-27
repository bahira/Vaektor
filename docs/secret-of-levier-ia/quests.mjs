// Complete Main Questline (6 Chapters/Stages incl. Prologue Lv.50) + 6 Side Quests with live waypoint tracking.

export const MAIN_QUEST_STAGES = [
  { id: 'prologue',       act: 'PROLOGUE · LV.50', title: 'Celestial Aether Citadel',  text: 'Face Archon Prime (Lv.50)',            target: [0, -5],      room: 'prologue' },
  { id: 'act1_village',   act: 'ACT I',            title: 'Awakening at the Hamlet',   text: 'Speak to Master Alric in the Hamlet',  target: [3.3, 24.4],  room: null },
  { id: 'act2_seals',     act: 'ACT II',           title: 'The Two Runic Seals',       text: 'Awaken both Seals in the Ruins',       target: [-6.8, -3.2], room: null },
  { id: 'act3_vespera',   act: 'ACT III',          title: 'Sanctuary of Vespera',      text: 'Defeat Vespera under the Sacred Tree', target: [0, -23.0],   room: null },
  { id: 'act4_catacombs', act: 'ACT IV',           title: 'Core Catacombs',            text: 'Vanquish the Obsidian Archon (III)',   target: [-21.5, 4.5], room: 'dungeon3' },
  { id: 'epilogue',       act: 'LEGEND',           title: 'Sovereignty Fulfilled',     text: 'Explore all 7 climates & side quests', target: [0, -21.0],   room: null },
];

export const SIDE_QUESTS = [
  { id: 'sq_forge',    title: "Founder's Temper",       desc: 'Forge a weapon or armor with Borin',                need: 1, rewardGold: 160, rewardShards: 2, rewardWxp: 45,  target: [-8.2, 25.4], room: 'forge' },
  { id: 'sq_desert',   title: 'Ochre Desert Treasure',  desc: 'Open the Desert chest (East)',                      need: 1, rewardGold: 220, rewardShards: 2, rewardWxp: 60,  target: [38.0, 25.0], room: null },
  { id: 'sq_tundra',   title: 'Leviathan Crystal',      desc: 'Awaken the Boreal Crystal (Unlocks Leviathan-XENO)', need: 1, rewardGold: 240, rewardShards: 3, rewardWxp: 80, unlockSummon: 'leviathan', target: [-34.0, -14.0], room: null },
  { id: 'sq_volcano',  title: 'Heart of the Caldera',   desc: 'Open the Lava chest (West)',                        need: 1, rewardGold: 260, rewardShards: 2, rewardWxp: 70,  target: [-36.0, 26.0], room: null },
  { id: 'sq_storm',    title: 'Relic of the Storms',    desc: 'Open the Storm chest (North-East)',                 need: 1, rewardGold: 260, rewardShards: 2, rewardWxp: 70,  target: [38.0, -12.0], room: null },
  { id: 'sq_parts',    title: 'Tactical Surgeon',       desc: 'Break 2 parts via the Battle Sphere',               need: 2, rewardGold: 300, rewardShards: 3, rewardWxp: 90,  target: [-21.5, 4.5], room: 'dungeon3' },
];

export function createQuestSystem() {
  let progress = Object.fromEntries(SIDE_QUESTS.map((q) => [q.id, 0]));
  let claimed = new Set();
  let trackedId = 'main';
  let mainStageIdx = 1; // Defaults to Act I (prologue handled explicitly)

  function inc(id, n = 1) {
    if (!(id in progress)) return false;
    const def = SIDE_QUESTS.find((q) => q.id === id);
    if (!def) return false;
    progress[id] = Math.min(def.need, progress[id] + n);
    return progress[id] >= def.need && !claimed.has(id);
  }

  return {
    setMainStage(idx) {
      mainStageIdx = Math.max(0, Math.min(MAIN_QUEST_STAGES.length - 1, idx));
    },
    getMainStage() {
      return MAIN_QUEST_STAGES[mainStageIdx];
    },
    getTrackedObjective(fallbackObj = null) {
      if (trackedId === 'main') {
        const st = MAIN_QUEST_STAGES[mainStageIdx];
        if (st.id === 'act2_seals' && fallbackObj) return { ...fallbackObj, act: st.act, title: st.title };
        return { act: st.act, title: st.title, text: st.text, target: st.target, room: st.room };
      }
      const sq = SIDE_QUESTS.find((q) => q.id === trackedId);
      if (!sq) return MAIN_QUEST_STAGES[mainStageIdx];
      return { act: 'SIDE QUEST', title: sq.title, text: `${sq.title} (${progress[sq.id] || 0}/${sq.need})`, target: sq.target, room: sq.room };
    },
    trackQuest(id) {
      trackedId = id || 'main';
    },
    getTrackedId: () => trackedId,
    getSideQuests() {
      return SIDE_QUESTS.map((q) => ({
        ...q,
        prog: progress[q.id] || 0,
        done: (progress[q.id] || 0) >= q.need,
        claimed: claimed.has(q.id),
      }));
    },
    onForge() { return inc('sq_forge', 1); },
    onChest(chestId) {
      if (chestId === 'desertChest') return inc('sq_desert', 1);
      if (chestId === 'volcanoChest') return inc('sq_volcano', 1);
      if (chestId === 'stormChest') return inc('sq_storm', 1);
      return false;
    },
    onTundraCrystal() { return inc('sq_tundra', 1); },
    onPartBreak() { return inc('sq_parts', 1); },
    claimSideQuest(id) {
      const sq = SIDE_QUESTS.find((q) => q.id === id);
      if (!sq || claimed.has(id) || (progress[id] || 0) < sq.need) return null;
      claimed.add(id);
      if (trackedId === id) trackedId = 'main';
      return sq;
    },
    serialize() {
      return { progress, claimed: Array.from(claimed), mainStageIdx, trackedId };
    },
    deserialize(d) {
      if (!d || typeof d !== 'object') return;
      if (d.progress) Object.assign(progress, d.progress);
      if (Array.isArray(d.claimed)) claimed = new Set(d.claimed);
      if (typeof d.mainStageIdx === 'number') mainStageIdx = Math.max(0, Math.min(MAIN_QUEST_STAGES.length - 1, d.mainStageIdx));
      if (typeof d.trackedId === 'string') trackedId = d.trackedId;
    },
    reset() {
      progress = Object.fromEntries(SIDE_QUESTS.map((q) => [q.id, 0]));
      claimed = new Set();
      trackedId = 'main';
      mainStageIdx = 1;
    },
  };
}
