// VÆKTOR Action-RPG Systems Core (zero deps, zero DOM, verbatim browser).
// Covers Battle Sphere tactical strikes & breakable parts, Style Rank (D->SSS),
// evolving signature weapons (WXP/Rank/Skins/Skills/Passives), quest graphs, and
// sandbox-safe persistent world serialization (e.g., Lv.50 prologue save isolation).

export const STYLE_RANKS = Object.freeze(['D', 'C', 'B', 'A', 'S', 'SS', 'SSS']);
const STYLE_THRESHOLDS = [0, 18, 42, 72, 110, 155, 210];

export const DEFAULT_WXP_THRESHOLDS = Object.freeze([0, 60, 160, 320, 550]);

export function createTargetParts(maxHp, partDefs = []) {
  const safeMax = Math.max(1, maxHp);
  return partDefs.map((p, i) => {
    const pMax = Math.max(1, Math.round(safeMax * (p.hpPct ?? 0.35)));
    return {
      id: p.id ?? `part_${i}`,
      name: p.name ?? `Part ${i + 1}`,
      hp: p.hp !== undefined ? Math.max(0, Math.min(pMax, p.hp)) : pMax,
      maxHp: pMax,
      broken: Boolean(p.broken),
      hitBase: p.hitBase ?? 85,
      critBase: p.critBase ?? 15,
      dmgMul: p.dmgMul ?? 1.25,
      effect: p.effect ?? '',
      offset: Array.isArray(p.offset) ? p.offset.slice(0, 3) : [p.xOff ?? 0, p.yOff ?? 1.5, p.zOff ?? 0],
    };
  });
}

export function evalStyleRank(score = 0) {
  const s = Math.max(0, Number(score) || 0);
  let idx = 0;
  for (let i = 1; i < STYLE_THRESHOLDS.length; i++) {
    if (s >= STYLE_THRESHOLDS[i]) idx = i;
  }
  const cur = STYLE_THRESHOLDS[idx];
  const next = idx < STYLE_THRESHOLDS.length - 1 ? STYLE_THRESHOLDS[idx + 1] : null;
  const progress = next === null ? 1 : Math.max(0, Math.min(1, (s - cur) / Math.max(1, next - cur)));
  return {
    rank: STYLE_RANKS[idx],
    index: idx,
    score: s,
    nextThreshold: next,
    progress: Number(progress.toFixed(4)),
  };
}

/**
 * Deterministic Vagrant-Story-style tactical strike evaluator with RISK, Chain bonus, and breakable parts.
 * Pass `rollHit` / `rollCrit` in [0, 1) for deterministic testing or MCP simulation.
 */
export function resolveTacticalStrike(opts = {}) {
  const atk = opts.atk ?? 28;
  const def = opts.def ?? 8;
  const risk = Math.max(0, Math.min(100, opts.risk ?? 0));
  const distance = Math.max(0, opts.distance ?? 2.0);
  const range = Math.max(0.5, opts.range ?? 6.0);
  const part = opts.part || { hitBase: 90, critBase: 14, dmgMul: 1.0, hp: 100, maxHp: 100, broken: false };
  const chainStep = Math.max(0, opts.chainStep ?? 0);
  const weaponRank = Math.max(1, opts.weaponRank ?? 1);
  const critBonus = opts.critBonus ?? 0;
  const rollHit = opts.rollHit ?? 0.2;
  const rollCrit = opts.rollCrit ?? 0.5;

  const distPenalty = Math.max(0, distance - range) * 4.5;
  const riskHitPenalty = risk * 0.28;
  const hitChance = Math.max(15, Math.min(100, Math.round((part.hitBase ?? 90) - distPenalty - riskHitPenalty + (weaponRank - 1) * 2)));
  const critChance = Math.max(5, Math.min(95, Math.round((part.critBase ?? 14) + risk * 0.35 + critBonus * 100 + chainStep * 6)));

  const hit = rollHit * 100 < hitChance;
  const crit = hit && rollCrit * 100 < critChance;
  const chainMul = 1 + Math.min(4, chainStep) * 0.22;
  const riskDmgMul = 1 + risk * 0.004;
  const rankMul = 1 + (weaponRank - 1) * 0.08;
  const base = Math.max(4, atk - def * 0.45);
  const rawDamage = Math.round(base * (part.dmgMul ?? 1.0) * chainMul * riskDmgMul * rankMul);
  const finalDamage = hit ? Math.round(rawDamage * (crit ? 1.75 : 1.0)) : 0;

  let partHpAfter = part.hp ?? 0;
  let partBroken = Boolean(part.broken);
  if (hit && !partBroken && part.hp !== undefined) {
    partHpAfter = Math.max(0, part.hp - finalDamage);
    if (partHpAfter === 0) partBroken = true;
  }

  const nextRisk = Math.min(100, Math.round(risk + (opts.riskGain ?? 9)));
  const styleDelta = !hit ? -10 : Math.round(12 + (crit ? 14 : 0) + (partBroken && !part.broken ? 22 : 0) + chainStep * 5);

  return {
    hitChance,
    critChance,
    hit,
    crit,
    rawDamage,
    finalDamage,
    partDamage: hit ? finalDamage : 0,
    partHpAfter,
    partBroken,
    newlyBroken: Boolean(partBroken && !part.broken),
    nextRisk,
    styleDelta,
  };
}

/**
 * Evaluates evolving signature weapon progression from accumulated WXP.
 */
export function evalWeaponProgression(wxp = 0, config = {}) {
  const thresholds = Array.isArray(config.thresholds) && config.thresholds.length >= 2
    ? config.thresholds
    : DEFAULT_WXP_THRESHOLDS;
  const skins = Array.isArray(config.skins) ? config.skins : [];
  const skills = Array.isArray(config.skills) ? config.skills : [];
  const passives = Array.isArray(config.passives) ? config.passives : [];
  const maxRank = thresholds.length;
  const safeWxp = Math.max(0, Number(wxp) || 0);

  let rank = 1;
  for (let i = 1; i < maxRank; i++) {
    if (safeWxp >= thresholds[i]) rank = i + 1;
  }
  const curMin = thresholds[rank - 1];
  const nextMin = rank < maxRank ? thresholds[rank] : thresholds[maxRank - 1];
  const isMax = rank >= maxRank;
  const pct = isMax ? 100 : Math.min(100, Math.round(((safeWxp - curMin) / Math.max(1, nextMin - curMin)) * 100));

  return {
    rank,
    maxRank,
    wxp: safeWxp,
    curMin,
    nextMin,
    pct,
    isMax,
    unlockedSkins: skins.filter((s) => (s.reqRank ?? 1) <= rank),
    unlockedSkills: skills.filter((s) => (s.reqRank ?? 1) <= rank),
    activePassives: passives.filter((p) => (p.rank ?? 1) <= rank),
    multipliers: {
      dmgMul: Number((1 + (rank >= 2 ? 0.18 : 0) + (rank - 1) * 0.08).toFixed(4)),
      critBonus: rank >= 5 ? 0.15 : 0,
      riskResist: rank >= 3 ? 0.75 : 1.0,
      mpRegenMul: rank >= 1 ? 1.2 : 1.0,
      summonChargeMul: rank >= 5 ? 1.35 : 1.0,
    },
  };
}

export function createQuestState(spec = {}) {
  const mainStages = Array.isArray(spec.mainStages) ? spec.mainStages : [];
  const sideQuests = Array.isArray(spec.sideQuests) ? spec.sideQuests : [];
  const sideProgress = {};
  for (const q of sideQuests) sideProgress[q.id] = 0;
  return {
    mainStages,
    sideQuests,
    mainStageIdx: Math.max(0, Math.min(Math.max(0, mainStages.length - 1), spec.initialStageIdx ?? 0)),
    sideProgress,
    claimed: [],
    trackedId: 'main',
    openedChests: [],
    discoveredZones: [],
    unlockedSummons: Array.isArray(spec.initialSummons) ? spec.initialSummons.slice() : ['phoenix'],
    flags: {},
  };
}

export function applyQuestEvent(state, event = {}) {
  const next = {
    ...state,
    sideProgress: { ...state.sideProgress },
    claimed: state.claimed.slice(),
    openedChests: state.openedChests.slice(),
    discoveredZones: state.discoveredZones.slice(),
    unlockedSummons: state.unlockedSummons.slice(),
    flags: { ...state.flags },
  };
  const type = event.type;
  const newlyReady = [];

  if (type === 'chest' && event.id && !next.openedChests.includes(event.id)) {
    next.openedChests.push(event.id);
  }
  if (type === 'zone' && event.id && !next.discoveredZones.includes(event.id)) {
    next.discoveredZones.push(event.id);
  }
  if (type === 'summon' && event.id && !next.unlockedSummons.includes(event.id)) {
    next.unlockedSummons.push(event.id);
  }
  if (type === 'flag' && event.id) {
    next.flags[event.id] = event.value !== undefined ? event.value : true;
  }
  if (type === 'main_advance') {
    next.mainStageIdx = Math.min(Math.max(0, next.mainStages.length - 1), next.mainStageIdx + (event.amount ?? 1));
  }

  for (const sq of next.sideQuests) {
    if (next.claimed.includes(sq.id)) continue;
    const matchType = sq.eventType ? sq.eventType === type : false;
    const matchId = sq.targetId ? sq.targetId === event.id : true;
    const explicit = type === 'progress' && event.questId === sq.id;
    if ((matchType && matchId) || explicit) {
      const need = sq.need ?? 1;
      const before = next.sideProgress[sq.id] || 0;
      const after = Math.min(need, before + (event.amount ?? 1));
      next.sideProgress[sq.id] = after;
      if (before < need && after >= need) newlyReady.push(sq.id);
    }
  }

  return { state: next, newlyReady };
}

export function claimQuestReward(state, questId) {
  const sq = state.sideQuests.find((q) => q.id === questId);
  if (!sq) return { ok: false, reason: 'QUEST_NOT_FOUND', state, reward: null };
  if (state.claimed.includes(questId)) return { ok: false, reason: 'ALREADY_CLAIMED', state, reward: null };
  const prog = state.sideProgress[questId] || 0;
  if (prog < (sq.need ?? 1)) return { ok: false, reason: 'INCOMPLETE', state, reward: null };

  const next = {
    ...state,
    claimed: state.claimed.concat(questId),
    unlockedSummons: state.unlockedSummons.slice(),
    trackedId: state.trackedId === questId ? 'main' : state.trackedId,
  };
  if (sq.unlockSummon && !next.unlockedSummons.includes(sq.unlockSummon)) {
    next.unlockedSummons.push(sq.unlockSummon);
  }
  return {
    ok: true,
    state: next,
    reward: {
      gold: sq.rewardGold ?? 0,
      shards: sq.rewardShards ?? 0,
      wxp: sq.rewardWxp ?? 0,
      unlockSummon: sq.unlockSummon ?? null,
    },
  };
}

/**
 * Serializes persistent world state. Returns `null` when `sandboxMode === true`
 * so temporary high-level prologues never overwrite player saves.
 */
export function serializeWorldState(state, opts = {}) {
  if (opts.sandboxMode) return null;
  return JSON.stringify({
    version: opts.version ?? 3,
    mainStageIdx: state.mainStageIdx,
    sideProgress: state.sideProgress,
    claimed: state.claimed,
    trackedId: state.trackedId,
    openedChests: state.openedChests,
    discoveredZones: state.discoveredZones,
    unlockedSummons: state.unlockedSummons,
    flags: state.flags,
  });
}

export function deserializeWorldState(json, spec = {}) {
  const base = createQuestState(spec);
  if (!json) return base;
  const parsed = typeof json === 'string' ? JSON.parse(json) : json;
  if (!parsed || typeof parsed !== 'object') return base;
  if (typeof parsed.mainStageIdx === 'number') {
    base.mainStageIdx = Math.max(0, Math.min(Math.max(0, base.mainStages.length - 1), parsed.mainStageIdx));
  }
  if (parsed.sideProgress && typeof parsed.sideProgress === 'object') {
    Object.assign(base.sideProgress, parsed.sideProgress);
  }
  if (Array.isArray(parsed.claimed)) base.claimed = parsed.claimed.slice();
  if (typeof parsed.trackedId === 'string') base.trackedId = parsed.trackedId;
  if (Array.isArray(parsed.openedChests)) base.openedChests = parsed.openedChests.slice();
  if (Array.isArray(parsed.discoveredZones)) base.discoveredZones = parsed.discoveredZones.slice();
  if (Array.isArray(parsed.unlockedSummons)) base.unlockedSummons = parsed.unlockedSummons.slice();
  if (parsed.flags && typeof parsed.flags === 'object') base.flags = { ...parsed.flags };
  return base;
}

const ELEMENTAL_SYNERGY_TABLE = Object.freeze({
  'earth+fire': Object.freeze({ reaction: 'Magma Crust', multiplier: 1.4, status: 'slag', bonusText: 'Molten shrapnel softens target armor.' }),
  'earth+water': Object.freeze({ reaction: 'Mire', multiplier: 1.2, status: 'rooted', bonusText: 'Bogs down movement and delays turn order.' }),
  'earth+wind': Object.freeze({ reaction: 'Sandstorm', multiplier: 1.3, status: 'blinded', bonusText: 'Abrasive gusts erode hit chance.' }),
  'fire+ice': Object.freeze({ reaction: 'Melt', multiplier: 2.0, status: 'thawed', bonusText: 'Thermal shock doubles burst damage and strips frost guard.' }),
  'fire+lightning': Object.freeze({ reaction: 'Overload', multiplier: 1.75, status: 'staggered', bonusText: 'Explosive blast breaks stance and knocks targets back.' }),
  'fire+water': Object.freeze({ reaction: 'Vaporize', multiplier: 1.5, status: 'scalded', bonusText: 'Steam surge amplifies damage by 1.5x and reduces accuracy.' }),
  'fire+wind': Object.freeze({ reaction: 'Inferno Swirl', multiplier: 1.6, status: 'burning', bonusText: 'Spreads combustion in an AoE vortex.' }),
  'ice+lightning': Object.freeze({ reaction: 'Superconduct', multiplier: 1.5, status: 'brittle', bonusText: 'Lowers physical defense and chills nearby foes.' }),
  'ice+water': Object.freeze({ reaction: 'Freeze', multiplier: 1.25, status: 'frozen', bonusText: 'Immobilizes target and raises shatter vulnerability.' }),
  'ice+wind': Object.freeze({ reaction: 'Blizzard', multiplier: 1.45, status: 'chilled', bonusText: 'Extends frostbite and slows action gauge recovery.' }),
  'light+shadow': Object.freeze({ reaction: 'Eclipse', multiplier: 2.1, status: 'sundered', bonusText: 'Opposing polarities detonate for massive true damage.' }),
  'lightning+water': Object.freeze({ reaction: 'Electro-Charged', multiplier: 1.6, status: 'shocked', bonusText: 'Arcs chain lightning damage across wet targets.' }),
  'lightning+wind': Object.freeze({ reaction: 'Tempest', multiplier: 1.5, status: 'static', bonusText: 'Carries ionized charges for follow-up crits.' }),
  'arcane+fire': Object.freeze({ reaction: 'Resonance', multiplier: 1.65, status: 'primed', bonusText: 'Arcane catalyst amplifies elemental potency.' }),
  'arcane+ice': Object.freeze({ reaction: 'Resonance', multiplier: 1.65, status: 'primed', bonusText: 'Arcane catalyst amplifies elemental potency.' }),
  'arcane+lightning': Object.freeze({ reaction: 'Resonance', multiplier: 1.65, status: 'primed', bonusText: 'Arcane catalyst amplifies elemental potency.' }),
  'arcane+water': Object.freeze({ reaction: 'Resonance', multiplier: 1.65, status: 'primed', bonusText: 'Arcane catalyst amplifies elemental potency.' }),
  'arcane+light': Object.freeze({ reaction: 'Astral Rupture', multiplier: 1.85, status: 'exposed', bonusText: 'Unravels barrier resistance.' }),
  'arcane+shadow': Object.freeze({ reaction: 'Astral Rupture', multiplier: 1.85, status: 'exposed', bonusText: 'Unravels barrier resistance.' }),
});

/**
 * Symmetric elemental reaction lookup for tactical combo chaining.
 */
export function evaluateElementalSynergy(elemA, elemB) {
  const a = String(elemA ?? '').trim().toLowerCase();
  const b = String(elemB ?? '').trim().toLowerCase();
  if (!a || !b || a === 'physical' || b === 'physical' || a === 'none' || b === 'none') {
    return { reaction: 'None', multiplier: 1.0, status: 'none', bonusText: 'No elemental synergy triggered.' };
  }
  if (a === b) {
    return {
      reaction: 'Amplify',
      multiplier: 1.15,
      status: 'empowered',
      bonusText: 'Stacked elemental affinity grants a modest boost.',
    };
  }
  const key = a < b ? `${a}+${b}` : `${b}+${a}`;
  const hit = ELEMENTAL_SYNERGY_TABLE[key];
  if (hit) return { ...hit };
  return { reaction: 'None', multiplier: 1.0, status: 'none', bonusText: 'No elemental synergy triggered.' };
}

/**
 * Deterministic action-gauge (CTB) turn-order simulator (threshold = 100).
 * Pure function: does not mutate caller combatants.
 */
export function simulateCombatTurnOrder(combatants = [], ticks = 8) {
  const totalTicks = Math.max(0, Math.floor(Number(ticks) || 0));
  if (!Array.isArray(combatants) || combatants.length === 0 || totalTicks === 0) return [];

  const actors = combatants.map((c, idx) => ({
    idx,
    id: c?.id ?? `actor_${idx}`,
    name: c?.name ?? String(c?.id ?? `Actor ${idx + 1}`),
    speed: Math.max(1, Number(c?.speed) || 10),
    gauge: Math.max(0, Number(c?.actionGauge) || 0),
  }));

  const THRESHOLD = 100;
  const timeline = [];

  for (let tick = 1; tick <= totalTicks; tick++) {
    let minDt = Infinity;
    for (let i = 0; i < actors.length; i++) {
      const rem = Math.max(0, THRESHOLD - actors[i].gauge);
      const dt = rem / actors[i].speed;
      if (dt < minDt) minDt = dt;
    }

    let nextIdx = 0;
    for (let i = 0; i < actors.length; i++) {
      actors[i].gauge += actors[i].speed * minDt;
      const best = actors[nextIdx];
      const cur = actors[i];
      if (
        cur.gauge > best.gauge + 1e-9 ||
        (Math.abs(cur.gauge - best.gauge) <= 1e-9 && cur.speed > best.speed) ||
        (Math.abs(cur.gauge - best.gauge) <= 1e-9 && cur.speed === best.speed && cur.idx < best.idx)
      ) {
        nextIdx = i;
      }
    }

    const chosen = actors[nextIdx];
    timeline.push({
      tick,
      actorId: chosen.id,
      name: chosen.name,
      actionGauge: Number(chosen.gauge.toFixed(4)),
    });
    chosen.gauge = Math.max(0, chosen.gauge - THRESHOLD);
  }

  return timeline;
}
