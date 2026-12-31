// Ashen Veil — Slim SOLID Composition Root (DIP ports wired into 6 focused modules).
import { mountPortalReturnButton } from '../../engine/portal-bridge.mjs';
import {
  MATCH_DURATION_S, TICK_DT, gear, terrainLabels, cryptEncounters, equip, angleBetween, distance, walk,
  makeGame, nearestWorldGate, canEnterSecret, stepWorld, tick, resultOf, duelObservation, normalizeAction,
  practiceAgent, tacticalPartner, simulateBracketMatch, applySquadTerrain, weekConfig, ghostObservation,
  makeGhostPolicy, createSquadMatch, squadPads, assistPlayerAction, stepSquad, computeSquadOutcome, computeEarnedBadges,
} from './src/core/sim.mjs';
import { parseReplayParam } from './src/core/vkp1-4v4.mjs';
import { createAshenNetClient } from './src/net/client-net.mjs';
import { createProgressionVault, createSkinStore } from './src/storage/vault.mjs';
import { SUPPORTED_LANGS, t, detectLang } from './src/i18n/strings.mjs';
import { createSoundEngine } from './src/audio/sound.mjs';
import { createSkinManager } from './src/skins/skin-manager.mjs';
import { createReplayController, createFrameMetrics } from './src/replay/replay-controller.mjs';
import { createArenaRenderer } from './src/render/arena-renderer.mjs';
import { createInputController } from './src/input/input-controller.mjs';
import { createShellPresenter } from './src/ui/shell-presenter.mjs';
import { createCombatJuice } from './src/juice/combat-juice.mjs';
import { createVoiceDirector } from './src/audio/voice-director.mjs';
import { createQteEngine } from './src/story/qte-engine.mjs';
import { createStoryDirector } from './src/story/story-director.mjs';

const portal = mountPortalReturnButton({ gameId: 'ashen-veil', defaultReturn: '../../arcade.html', label: '← Arcade' });
window.__ASHEN_PORTAL__ = portal;

const LANG_KEY = 'ashen-veil-lang';
const vault = createProgressionVault();
const skinStore = createSkinStore();
const loadedVault = vault.load();
let vaultTampered = Boolean(loadedVault.tampered);
const clamp01 = (v, d) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : d);
const posInt = (v) => (Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
const normProfile = (r) => {
  const s = r && typeof r === 'object' ? r : {};
  return {
    gp: posInt(s.gp), swordXP: posInt(s.swordXP), bowXP: posInt(s.bowXP), cryptSeals: posInt(s.cryptSeals), pactClears: posInt(s.pactClears),
    pveStyle: ['balanced', 'warden', 'vanguard'].includes(s.pveStyle) ? s.pveStyle : 'balanced',
    trophy: ['none', 'gold', 'silver', 'jade'].includes(s.trophy) ? s.trophy : 'none',
    badges: { gold: Boolean(s.badges?.gold), silver: Boolean(s.badges?.silver), jade: Boolean(s.badges?.jade) },
    weekly: s.weekly && typeof s.weekly === 'object' ? { ...s.weekly } : {},
    ghost: Array.isArray(s.ghost) ? s.ghost.slice(0, 600) : [],
    ghostWeapon: s.ghostWeapon === 'bow' ? 'bow' : 'sword',
    ftueDone: Boolean(s.ftueDone),
    completedActs: Array.isArray(s.completedActs) ? s.completedActs.slice(0, 12) : [],
    bestiary: s.bestiary && typeof s.bestiary === 'object' ? { ...s.bestiary } : {},
    qtePerfects: posInt(s.qtePerfects),
    jpVoiceOn: s.jpVoiceOn !== false,
    audio: { fx: clamp01(s.audio?.fx, 0.75), music: clamp01(s.audio?.music, 0.45), soundOn: s.audio?.soundOn !== false, musicOn: s.audio?.musicOn !== false, hapticsOn: s.audio?.hapticsOn !== false },
  };
};
const profile = normProfile(loadedVault.data);
let currentLang = (() => { try { const s = localStorage.getItem(LANG_KEY); if (SUPPORTED_LANGS.includes(s)) return s; } catch {} return detectLang('fr'); })();
const tr = (k, v) => t(currentLang, k, v);

const shell = createShellPresenter({ doc: document, portal, getTr: () => tr });
const { $, updateText, setView, closeAllModals, isAnyModalOpen } = shell;
shell.dockPortalButton();
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('./sw.js').catch(() => {});

const saveProfile = () => { vault.save(profile); vaultTampered = false; shell.renderProfile(profile, false); };
const sound = createSoundEngine({ lang: currentLang, ...profile.audio, isHidden: () => document.hidden });
const isQuiet = () => Boolean(motionQ?.matches || $('calmEffects')?.checked);
const voice = createVoiceDirector({ enabled: profile.jpVoiceOn, volume: 0.92, onDuck: (a) => sound.setVoiceDucking(a), onSpeaking: ({ speaking }) => story?.setSpeakingUi?.(speaking) });
const qte = createQteEngine({ onHit: () => sound.play('hit', { combo: juice.getState().combo }), onResolve: (res) => story?.applyQteResult(res, game) });
let story = null;
const juice = createCombatJuice({
  seed: 1337,
  onRankUp: (r) => { if (document.body.dataset.view === 'match') sound.play('rankUp', { rankIndex: r?.index ?? 0 }); },
  onOverdrive: () => { if (document.body.dataset.view === 'match') sound.play('overdrive'); },
});
const lastSquadHp = new Map();
const prevShotIds = new WeakSet();
const syncHpMap = (sq) => { lastSquadHp.clear(); for (const u of sq?.fighters ?? []) lastSquadHp.set(u.label, u.hp); };
const feedSquadJuice = (sq, cues, { attract = false, online = false } = {}) => {
  if (!sq) return;
  const view = sq.view ?? 'J1';
  const vf = sq.fighters.find((u) => u.label === view) ?? sq.fighters[0];
  const byLbl = (l) => sq.fighters.find((u) => u.label === l);
  const qc = attract;
  for (const c of cues ?? []) {
    const src = byLbl(c.unit), tgt = byLbl(c.target);
    const isP = c.unit === view || c.target === view;
    if (c.kind === 'hit' && tgt) {
      const ang = src ? angleBetween(src, tgt) : (tgt.angle ?? 0);
      if (c.target === view && !attract) { juice.onHurt({ x: tgt.x, y: tgt.y, value: 14, hpRatio: tgt.hp / (tgt.maxHp || 100) }); sound.play('hurt'); }
      else juice.onHit({ x: tgt.x, y: tgt.y, angle: ang, value: c.source === 'magic' ? 24 : 16, source: c.source ?? 'sword', isPlayer: c.unit === view, isCrit: c.source === 'magic', team: src?.team ?? 0, quietCallouts: qc });
      if (!attract && isP) sound.play('hit', { combo: juice.getState().combo });
    } else if ((c.kind === 'reflect' || c.kind === 'block') && src) {
      juice.onParry({ x: src.x, y: src.y, angle: src.angle ?? 0, perfect: c.kind === 'reflect', reflect: c.kind === 'reflect', isPlayer: c.unit === view, quietCallouts: qc });
      if (!attract) sound.play(c.kind === 'reflect' ? 'reflect' : 'block');
    } else if (c.kind === 'dash' && src) {
      juice.onDash({ x: src.x, y: src.y, angle: src.angle ?? 0, facing: Math.cos(src.angle ?? 0) < 0 ? -1 : 1, weapon: src.weapon, team: src.team, color: src.team === 0 ? '#7ce8db' : '#ff9482' });
      if (!attract && isP) sound.play('dash');
    } else if (c.kind === 'cast' && src) {
      juice.onCast({ x: src.x, y: src.y, angle: src.angle ?? 0, spell: src.castKind ?? 'arcane' });
    } else if ((c.kind === 'windSword' || c.kind === 'drawBow') && src) {
      juice.onSlash({ x: src.x, y: src.y, angle: src.angle ?? 0, weapon: c.kind === 'drawBow' ? 'bow' : 'sword', color: src.team === 0 ? '#ffd285' : '#ff9c8a', isPlayer: c.unit === view });
    } else if (c.kind === 'cover' && src) {
      juice.onParry({ x: src.x, y: src.y, angle: src.angle ?? 0, perfect: false, reflect: false, isPlayer: c.unit === view, quietCallouts: qc });
    }
  }
  for (const s of sq.shots ?? []) if (s && typeof s === 'object' && !prevShotIds.has(s)) { prevShotIds.add(s); if (s.kind) juice.onSpellBlast({ x: s.x, y: s.y, spell: s.kind, radius: 34 }); }
  for (const u of sq.fighters) {
    const prev = lastSquadHp.get(u.label);
    lastSquadHp.set(u.label, u.hp);
    if (prev !== undefined && prev > 0 && u.hp <= 0) {
      const aliveSame = sq.fighters.filter((f) => f.team === u.team && f.hp > 0).length;
      const isPlayerKill = Boolean(vf && u.team !== vf.team);
      juice.onKill({ x: u.x, y: u.y, killerX: vf?.x ?? 384, killerY: vf?.y ?? 256, label: u.label, isPlayerKill, isFinal: aliveSame === 0, online, quietCallouts: qc });
      if (!attract) { sound.play('kill'); sound.vibrate('kill', null, 'squad'); }
    }
  }
};
const feedDuelJuice = (ev, g) => {
  const h = g.hero, b = g.boss;
  if (ev === 'hit') juice.onHit({ x: b.x, y: b.y, angle: angleBetween(h, b), value: 18, source: h.weapon, isPlayer: true, isCrit: h.riposte > 0, team: 0 });
  else if (ev === 'hurt') juice.onHurt({ x: h.x, y: h.y, value: 14, hpRatio: h.hp / 100 });
  else if (ev === 'perfect') juice.onParry({ x: h.x, y: h.y, angle: h.angle, perfect: true, reflect: false, isPlayer: true });
  else if (ev === 'reflect' || ev === 'block') juice.onParry({ x: h.x, y: h.y, angle: h.angle, perfect: ev === 'reflect', reflect: ev === 'reflect', isPlayer: true });
  else if (ev === 'riposte') juice.onRiposte({ x: b.x, y: b.y, angle: h.angle, isPlayer: true });
  else if (ev === 'dash') juice.onDash({ x: h.x, y: h.y, angle: h.angle, facing: Math.cos(h.angle) < 0 ? -1 : 1, weapon: h.weapon, team: 0, color: '#7ce8db' });
  else if (ev === 'cast') juice.onCast({ x: h.x, y: h.y, angle: h.angle, spell: $('spell').value });
  else if (ev === 'magic') juice.onSpellBlast({ x: b.x, y: b.y, spell: $('spell').value, radius: 52 });
  else if (ev === 'sword' || ev === 'bow') juice.onSlash({ x: h.x, y: h.y, angle: h.angle, weapon: ev, color: '#ffd98a', isPlayer: true });
  else if (ev === 'win') { juice.onKill({ x: b.x, y: b.y, killerX: h.x, killerY: h.y, label: 'BOSS', isPlayerKill: true, isFinal: true, online: false }); sound.play('kill'); }
};
const skins = createSkinManager({ skinStore, legacyStorage: globalThis.localStorage, tr, onStatus: (m) => updateText('skinStatus', m) });
const motionQ = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null;
const coarseQ = globalThis.matchMedia?.('(pointer: coarse)') ?? null;
const metrics = createFrameMetrics();
const FTUE = ['move', 'parry', 'dash', 'attack'];

let game = makeGame('duel'), arenaMatch = null, tournament = null, queueTimer = null, ghostSamples = [];
let cameraMode = 'classic', practiceSpeed = 1, stickRadius = 0.35, lastResultsMode = '4v4', nextMetrics = 0;
let attack = 0, dash = 0, casting = false, castBuffer = 0, pressParry = false, pressCover = false;
let impactFreeze = 0, recoil = 0, stepTravel = 0, agentWait = 0, agentAction = {}, targetCmd = null, companionCmd = null;
let ftueActive = false, ftueIndex = 0, partnerPolicy = null;

const replay = createReplayController({
  tr, getGame: () => game,
  getSquadMeta: () => ({ mode: arenaMatch?.squad?.mode ?? '4v4', variant: arenaMatch?.squad?.variant ?? $('arenaVariant').value, result: arenaMatch?.squad?.result ?? null }),
  onStatus: (m) => updateText('vkp1Status', m), onLog: (m) => updateText('duelLog', m), onOpenView: () => setView('match'),
  onBeforePlay: () => { input.clearAll(); attack = dash = 0; casting = false; },
  onControls: (c) => {
    if (c.visible !== undefined) $('replayControls').hidden = !c.visible;
    if (c.clipCloseVisible !== undefined) $('squadReplayClose').hidden = !c.clipCloseVisible;
    if (c.min !== undefined) $('replayTime').min = String(c.min);
    if (c.max !== undefined) $('replayTime').max = String(c.max);
    if (c.time !== undefined) $('replayTime').value = String(c.time);
    if (c.label !== undefined) updateText('replayLabel', c.label);
    if (c.playLabel !== undefined) updateText('playReplay', c.playLabel);
  },
});
window.__ASHEN_VKP1__ = replay.vkp1Exports;
window.__ASHEN_REPLAY_API__ = replay.publicApi;

const net = createAshenNetClient({
  onStatus({ state, message, serverOnline, pingMs }) {
    const p = $('serverPill');
    if (p) { p.textContent = state === 'checking' ? tr('net.checking') : serverOnline ? (pingMs ? `PvP · ${pingMs} ms` : 'PvP en ligne') : tr('net.offline'); p.className = `net-dot pill ${serverOnline ? 'pill-online' : 'pill-offline'}`; }
    for (const id of ['playOnline', 'networkQueue', 'hostRoom', 'joinRoom']) if ($(id)) $(id).disabled = !serverOnline;
    updateText('networkStatus', message || (serverOnline ? 'Serveur PvP prêt.' : 'Serveur PvP hors ligne — Mode Local/IA disponible'));
  },
  onPing(ms) { updateText('lobbyPing', `${ms} ms`); const h = $('hudPing'); if (h) { h.hidden = false; h.textContent = `${ms} ms`; } },
  onReconnectCountdown(sec, on) { $('reconnectBanner').hidden = !on; if (on) updateText('reconnectText', tr('net.reconnecting', { sec })); },
  onRoom(room, seat) {
    const inRoom = Boolean(room?.code);
    const isHost = Boolean(room?.isHost || (seat?.label && room?.hostLabel === seat.label) || room?.seats?.some?.((s) => s.label === seat?.label && s.host));
    const count = room?.seats?.length ?? room?.players?.length ?? 1;
    const max = room?.maxHumans ?? (room?.mode === '1v1' ? 2 : room?.mode === '2v2' ? 4 : 8);
    $('roomInvite').hidden = $('leaveRoom').hidden = !inRoom;
    $('startRoom').hidden = !inRoom || !isHost || room?.status === 'playing';
    if (room?.code) $('roomCode').value = room.code;
    updateText('networkStatus', tr('net.roomStatus', { code: room?.code || '------', label: seat?.label || 'J1', count, max }));
  },
  onMatchStart(msg) {
    replay.stop();
    const viewLabel = msg.label || net.seat?.label || 'J1';
    const mode = ['1v1', '2v2', '4v4'].includes(msg.mode) ? msg.mode : '4v4';
    const match = createSquadMatch({ mode, variant: msg.variant || 'standard', view: viewLabel, practice: false, insignia: selectedTrophy() });
    game = makeGame('duel'); game.started = true; game.hero = match.fighters.find((f) => f.label === viewLabel) ?? match.fighters[0];
    arenaMatch = { main: game, squad: match, online: true, format: mode, done: false };
    juice.reset(); syncHpMap(match);
    setView('match'); $('hudPing').hidden = false; updateText('matchSubbar', tr('loadout.locked'));
  },
  onSnapshot(d) {
    if (!arenaMatch?.online) return;
    const sq = arenaMatch.squad;
    Object.assign(sq, { time: d.time, result: d.result, deflections: d.deflections, intercepts: d.intercepts, combos: d.combos, shots: d.shots });
    if (Array.isArray(d.fighters)) sq.fighters = d.fighters;
    feedSquadJuice(sq, d.cues, { online: true });
    if (d.result !== null && !sq.bonusRecorded) { arenaMatch.done = true; recordSquadOutcome(sq); }
  },
  onEvent(ev) { if (ev.event === 'loadout_locked') updateText('matchSubbar', tr('net.loadoutLocked')); if (ev.event === 'afk_bot') updateText('matchSubbar', tr('net.afkBot')); },
  onError: (err) => updateText('networkStatus', err?.message || tr('err.network')),
});

const renderer = createArenaRenderer({
  canvas: $('gameCanvas'), torchSpriteCanvas: $('torchSprite'), torchPreviewCanvas: $('torchPreview'),
  getSkinImage: skins.getImage, getJuice: () => juice.getState(), getQte: () => qte.getState(), tr, coarseQuery: coarseQ,
  getOpts: () => ({
    scenery: $('scenery').value, relief: $('relief').value, squadDepth: $('squadDepth').value, optics: $('optics').value, cameraMode,
    quiet: Boolean(motionQ?.matches || $('calmEffects').checked), minimal: $('minimalOn').checked, ghostOn: $('ghostOn').checked,
    bowRangeOn: $('bowRangeOn').checked, contrast: $('contrastOn').checked, torchAngle: $('torchAngle').value, torchHeat: $('torchHeat').value,
    reviewGhost: replay.review.ghostAt(game.roundTime, game.mode), reviewMistake: replay.review.mistakeAt(game.roundTime, game.mode),
    playback: replay.isPlaying(), recoil, partner: arenaMatch?.main === game && !arenaMatch.final ? arenaMatch.partner : null,
    interpolatedFighters: arenaMatch?.online ? net.getInterpolatedState()?.fighters : null,
  }),
});
coarseQ?.addEventListener?.('change', () => renderer.syncDpr());

const input = createInputController({
  canvas: $('gameCanvas'), pad: $('pad'), knob: $('knob'),
  actionButtons: [
    [$('attack'), () => { attack = 0.17; advanceFtue('attack'); }], [$('cast'), () => { casting = true; }],
    [$('dash'), () => { dash = 0.14; advanceFtue('dash'); }], [$('parry'), () => { pressParry = true; advanceFtue('parry'); }],
    [$('squadCover'), () => { pressCover = true; }], [$('lockTarget'), () => { targetCmd = { lock: true }; }],
  ],
  unproject: (x, y) => renderer.unprojectPoint(x, y, cameraMode),
  isMatchActive: () => document.body.dataset.view === 'match', isModalOpen: isAnyModalOpen, isBlocked: () => replay.isPlaying(),
  isAgentControlled: () => $('controlMode').value === 'agent', getSquad: () => arenaMatch?.squad ?? null, getHeroTeam: () => game.hero?.team ?? 0,
  getStickConfig: () => ({ mode: $('stickMode').value, radius: stickRadius }),
  onUnlockAudio: () => sound.unlock(), onEscapeModal: closeAllModals,
  onTargetPick: (label) => { targetCmd = { pick: label }; }, onTargetLock: (cmd) => { targetCmd = cmd; },
  onWorldGate: () => { if (game.hub) { enterWorldGate(); return true; } if (canEnterSecret(game)) { enterSecret(); return true; } return false; },
  onAction: (k, v) => {
    if (k === 'attack') { attack = v ?? 0.16; advanceFtue('attack'); }
    else if (k === 'dash') { dash = v ?? 0.14; advanceFtue('dash'); }
    else if (k === 'cast') casting = true; else if (k === 'parry') { pressParry = true; advanceFtue('parry'); }
    else if (k === 'cover') pressCover = true; else if (k === 'move') advanceFtue('move');
  },
});

const fmtClock = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
const getLoadout = () => ({ weapon: $('weapon').value, armor: $('armor').value, form: $('form').value, spell: $('spell').value, guard: $('guard').value, skin: $('skin').value });
const selectedTrophy = () => (['gold', 'silver', 'jade'].includes($('trophySkin').value) && profile.badges[$('trophySkin').value] ? $('trophySkin').value : 'none');
const syncPveStyles = () => {
  const s = $('pveStyle'), ok = { balanced: true, warden: profile.cryptSeals > 0, vanguard: profile.pactClears > 0 };
  if (!ok[profile.pveStyle]) profile.pveStyle = 'balanced';
  for (const o of s.options ?? []) o.disabled = !ok[o.value]; s.value = profile.pveStyle;
};
const syncTrophyOptions = () => {
  const s = $('trophySkin');
  for (const o of s.options ?? []) o.disabled = o.value !== 'none' && !profile.badges[o.value];
  if (profile.trophy !== 'none' && !profile.badges[profile.trophy]) profile.trophy = 'none';
  s.value = profile.trophy; shell.syncArmoryCards();
};
const updateFtue = () => {
  const b = $('ftueBanner'); if (!b) return;
  b.hidden = !ftueActive || ftueIndex >= FTUE.length;
  for (let i = 0; i < FTUE.length; i++) { const e = $(`ftueStep${i}`); if (e) { e.textContent = tr(`ftue.step${i + 1}`); e.classList.toggle('done', i < ftueIndex); e.classList.toggle('active', i === ftueIndex); } }
};
const advanceFtue = (k) => {
  if (!ftueActive || FTUE[ftueIndex] !== k) return;
  if (++ftueIndex >= FTUE.length) { ftueActive = false; profile.ftueDone = true; saveProfile(); updateText('matchSubbar', tr('ftue.done')); }
  updateFtue();
};
const applyLanguage = (lang) => {
  currentLang = SUPPORTED_LANGS.includes(lang) ? lang : 'fr';
  try { localStorage.setItem(LANG_KEY, currentLang); } catch {}
  shell.applyTranslations(currentLang, profile, vaultTampered); updateFtue();
};

function feedback(ev) {
  feedDuelJuice(ev, game);
  sound.play(ev, { combo: juice.getState().combo });
  if ((ev === 'win' || ev === 'defeat') && game.tournamentRound === undefined && !game.cryptWon && !game._portalOutcomeEmitted && !arenaMatch?.squad) {
    game._portalOutcomeEmitted = true;
    const won = ev === 'win', boss = Boolean(won && game.mode === 'crypt'), gp = won ? (boss ? 45 : 25) : 5;
    profile.gp += gp; saveProfile();
    portal.emit({ type: won ? (boss ? 'boss_defeated' : 'win') : 'loss', won, bossDefeated: boss, score: won ? 250 + Math.round(Math.max(0, game.hero.hp) * 2) : 40, gp, label: game.mode === 'crypt' ? 'Crypte' : 'Duel IA' });
    if (game.cryptStage === undefined && !game.secretCrypt) {
      lastResultsMode = '1v1';
      shell.showResults({ won, draw: false, subtitle: tr('mode.1v1'), time: game.roundTime, deflections: 0, intercepts: 0, gp, mvp: won ? tr('hud.you') : 'IA', badges: {} }, fmtClock);
    }
  }
  if (ev === 'hit' || ev === 'riposte' || ev === 'hurt') {
    recoil = Math.min(8, recoil + (ev === 'riposte' ? 5.5 : 3.2));
    if (ev === 'riposte' && !motionQ?.matches && !$('calmEffects').checked) impactFreeze = 0.055;
  }
  sound.vibrate(ev, game.cues.at(-1)?.source, game.mode);
}

// --- Match Launchers & Outcomes ---
function leaveArena() {
  if (net.isInMatch || net.isConnected) net.leave();
  if (queueTimer !== null) { clearTimeout(queueTimer); queueTimer = null; }
  arenaMatch = null; $('queueJoin').disabled = false; $('queueLeave').disabled = true; $('partnerOrderLabel').hidden = $('hudPing').hidden = true;
}
function restart(mode) {
  const prev = game.mode; game = makeGame(mode === 'hub' ? 'duel' : mode); game.hub = mode === 'hub'; $('arenaMode').value = mode;
  if (game.hub) Object.assign(game.hero, { x: 384, y: 376 });
  replay.resetRun(prev, game); juice.reset(); lastSquadHp.clear(); ghostSamples = []; companionCmd = targetCmd = null;
  game.difficulty = $('difficulty').value; game.drill = tournament?.running ? '' : $('drill').value;
  agentWait = castBuffer = attack = dash = impactFreeze = recoil = stepTravel = 0; casting = false;
  Object.assign(game.hero, { swordXP: profile.swordXP, bowXP: profile.bowXP });
  for (const s of ['form', 'armor', 'weapon', 'skin']) equip(game.hero, s, $(s).value);
  input.clearAim();
}
function startLocalMatch(mode = '4v4') {
  if (tournament?.running) return;
  sound.unlock(); leaveArena(); replay.stop();
  if (mode === '1v1') { $('queueFormat').value = 'solo'; restart('duel'); arenaMatch = { main: game, partner: null, squad: null, format: 'solo', done: false }; }
  else if (mode === '2v2') {
    $('queueFormat').value = 'duo'; restart('duel');
    const p = makeGame('duel'); p.difficulty = game.difficulty; p.hero.weapon = 'bow';
    Object.assign(p.hero, { x: 220, y: 235 }); Object.assign(p.boss, { x: 546, y: 215, hp: 115, maxHp: 115, shownHp: 115 }); Object.assign(game.boss, { x: 523, y: 390, hp: 115, maxHp: 115, shownHp: 115 });
    arenaMatch = { main: game, partner: p, squad: null, format: 'duo', decision: 0, action: {}, final: false, done: false };
    $('partnerOrderLabel').hidden = false; $('partnerOrder').value = 'auto';
  } else {
    $('queueFormat').value = 'squad'; restart('duel');
    const sq = createSquadMatch({ mode: '4v4', practice: $('squadPractice').checked, variant: $('arenaVariant').value, seed: Math.floor(Date.now() % 100000) || 1, view: 'J1', insignia: selectedTrophy(), loadouts: { J1: getLoadout() } });
    Object.assign(sq.fighters[0], { swordXP: profile.swordXP, bowXP: profile.bowXP });
    game.hero = sq.fighters[0]; game.started = true; arenaMatch = { main: game, partner: null, squad: sq, format: 'squad', done: false };
    juice.reset(); syncHpMap(sq);
    $('queueJoin').disabled = true; $('queueLeave').disabled = false;
  }
  setView('match');
}
function startWeekly() {
  startLocalMatch('4v4'); const sq = arenaMatch?.squad; if (!sq) return;
  const c = weekConfig(); sq.weekly = c.key; applySquadTerrain(sq, c.variant);
  Object.assign(sq.fighters[0], { weapon: c.bow ? 'bow' : 'sword', armor: c.bow ? 'tunic' : 'plate', form: c.bow ? 'light' : 'broad' });
  if (c.bow) { sq.fighters[2].weapon = sq.fighters[6].weapon = 'bow'; }
  updateText('matchSubbar', `${tr('mode.weekly')} · ${c.key}`);
}
function startGhost() {
  if (!profile.ghost.length) return;
  startLocalMatch('4v4'); const sq = arenaMatch?.squad; if (!sq) return;
  sq.ghost = true; sq.policies = { J3: makeGhostPolicy(profile.ghost, sq.policies?.J3) };
  sq.fighters[4].weapon = profile.ghostWeapon === 'bow' ? 'bow' : 'sword'; updateText('matchSubbar', tr('mode.ghost'));
}
function startCrypt(stage = 0) {
  sound.unlock(); leaveArena();
  const hp = game.cryptStage === stage - 1 ? Math.min(100, game.hero.hp + 30) : 100;
  restart('crypt'); const e = cryptEncounters[stage];
  game.cryptStage = stage; game.hero.pveStyle = profile.pveStyle; game.drill = e.pattern ?? '';
  Object.assign(game.hero, { hp, shownHp: hp }); Object.assign(game.boss, { x: e.x, y: e.y, hp: e.hp, maxHp: e.hp, shownHp: e.hp }); setView('match');
}
function enterSecret(retry = false) {
  if (!retry && !canEnterSecret(game)) return;
  leaveArena(); restart('crypt'); game.secretCrypt = true; game.hero.pveStyle = profile.pveStyle; game.drill = 'burst';
  Object.assign(game.boss, { x: 503, y: 332, hp: 145, maxHp: 145, shownHp: 145, timer: 0.75 }); setView('match');
}
function startPact(stage = 0) {
  sound.unlock(); leaveArena(); startLocalMatch('2v2');
  const ally = arenaMatch.partner.hero, hp = stage === 0 ? 54 : 81;
  game.pact = true; game.pactStage = stage; game.hero.pveStyle = profile.pveStyle; game.coverActor = ally;
  Object.assign(game.boss, { x: 500, y: 360, hp, maxHp: hp, shownHp: hp, timer: stage === 0 ? 0.65 : 0.38 }); Object.assign(ally, { x: 278, y: 326 });
  game.pactMessage = stage === 0 ? 'Épreuve 1/2 · Pare (E) ou Couvre (C).' : 'Épreuve 2/2 · Orbes plus rapides.'; game.started = true; setView('match');
}
const startHub = () => { sound.unlock(); leaveArena(); restart('hub'); setView('match'); };
const startParryDrill = () => { sound.unlock(); leaveArena(); restart('duel'); game.trainingParry = true; Object.assign(game.boss, { x: 420, y: 360, hp: 54, maxHp: 54, shownHp: 54, timer: 0.25 }); game.started = true; setView('match'); };
const enterWorldGate = () => { if (!game.hub || replay.isPlaying()) return; const g = nearestWorldGate(game.hero); if (g?.id === 'crypt') startCrypt(0); else if (g?.id === 'pact') startPact(0); else if (g?.id === 'arena') startLocalMatch('4v4'); };

function recordSquadOutcome(sq) {
  if (sq.bonusRecorded) return; sq.bonusRecorded = true;
  const pf = sq.fighters.find((u) => u.label === sq.view) ?? sq.fighters[0];
  const out = computeSquadOutcome(sq, pf?.team ?? 0);
  profile.badges = computeEarnedBadges(sq, pf, { ...profile.badges });
  if (sq.weekly && out.won) {
    const pw = profile.weekly[sq.weekly];
    profile.weekly[sq.weekly] = { time: Math.min(pw?.time ?? Infinity, Math.round(sq.time * 10) / 10), parries: Math.max(pw?.parries ?? 0, pf?.personalDeflections ?? 0) };
  }
  if (!sq.weekly && !sq.ghost && ghostSamples.length >= 20) { profile.ghost = ghostSamples.slice(); profile.ghostWeapon = pf?.weapon === 'bow' ? 'bow' : 'sword'; }
  const gp = out.won ? (out.bossDefeated ? 60 : 35) : out.draw ? 15 : 10;
  profile.gp += gp; syncTrophyOptions(); saveProfile();
  portal.emit({ type: out.won ? (out.bossDefeated ? 'boss_defeated' : 'win') : out.draw ? 'draw' : 'loss', won: out.won, bossDefeated: out.bossDefeated, score: (out.won ? 400 : out.draw ? 200 : 100) + (sq.deflections || 0) * 30 + (sq.intercepts || 0) * 20, gp, label: sq.weekly ? 'Défi hebdo 4v4' : sq.ghost ? 'Fantôme 4v4' : 'Arène 4v4' });
  const mvp = sq.fighters.slice().sort((a, b) => (b.hp + (b.personalDeflections ?? 0) * 25) - (a.hp + (a.personalDeflections ?? 0) * 25))[0];
  lastResultsMode = sq.weekly ? 'weekly' : sq.ghost ? 'ghost' : '4v4';
  const js = juice.getSummary();
  const rankTag = js.peakCombo >= 2 ? ` · ${js.peakRankId} ${js.peakCombo}×` : '';
  shell.showResults({ won: out.won, draw: out.draw, subtitle: `${tr('post.stats', { deflections: sq.deflections || 0, combos: sq.combos || 0, intercepts: sq.intercepts || 0 })}${rankTag}`, time: sq.time, deflections: pf?.personalDeflections ?? sq.deflections ?? 0, intercepts: sq.intercepts ?? 0, gp, mvp: mvp?.label || 'J1', badges: profile.badges }, fmtClock);
}
function recordCryptVictory() {
  if (game.secretCrypt && game.boss.hp <= 0 && !game.cryptWon) {
    game.cryptWon = game._portalOutcomeEmitted = true; profile.badges.jade = true; profile.gp += 65; syncTrophyOptions(); saveProfile();
    portal.emit({ type: 'boss_defeated', won: true, bossDefeated: true, score: 500 + Math.round(Math.max(0, game.hero.hp) * 5), gp: 65, label: 'Gardien de jade vaincu' });
    lastResultsMode = 'crypt'; shell.showResults({ won: true, draw: false, subtitle: tr('badge.jadeDesc'), time: game.roundTime, deflections: 0, intercepts: 0, gp: 65, mvp: tr('hud.you'), badges: { jade: true } }, fmtClock);
  } else if (game.cryptStage !== undefined && game.boss.hp <= 0 && !game.cryptWon) {
    game.cryptWon = game._portalOutcomeEmitted = true; const fin = game.cryptStage === cryptEncounters.length - 1, gp = fin ? 55 : 25;
    profile.gp += gp; if (fin) profile.cryptSeals += 1; syncPveStyles(); saveProfile();
    portal.emit({ type: fin ? 'boss_defeated' : 'win', won: true, bossDefeated: fin, score: (fin ? 450 : 200) + Math.round(Math.max(0, game.hero.hp) * 3), gp, label: fin ? 'Crypte complétée (Sceau)' : `Crypte étage ${game.cryptStage + 1}` });
  }
}
function stepArenaMatch(match, spell) {
  if (match.done) return;
  const sec = match.partner;
  if (sec && match.main.pact && match.main.cover > 0) {
    const a = angleBetween(match.main.hero, match.main.boss);
    const dx = match.main.hero.x + Math.cos(a) * 36 - sec.hero.x, dy = match.main.hero.y + Math.sin(a) * 36 - sec.hero.y;
    walk(sec.hero, dx, dy, Math.min(5, Math.hypot(dx, dy)));
  }
  if (sec && !match.main.pact && !match.final && !resultOf(sec)) {
    if (match.decision-- <= 0) { match.action = normalizeAction(partnerPolicy ? partnerPolicy(duelObservation(sec)) : tacticalPartner(duelObservation(sec), $('partnerOrder').value), spell); match.decision = Math.round(60 / (Number($('agentRate').value) || 15)) - 1; }
    tick(sec, match.action, TICK_DT);
  }
  const r1 = resultOf(match.main), r2 = match.main.pact ? r1 : sec ? resultOf(sec) : 0;
  if (!r1 || (sec && !match.final && !r2)) return;
  if (!sec || match.final || r1 === r2) {
    match.done = true; const won = r1 === 1, boss = Boolean(won && match.main.pactStage === 1), gp = won ? (boss ? 50 : 30) : 5;
    if (boss) { profile.pactClears += 1; syncPveStyles(); }
    profile.gp += gp; saveProfile(); $('partnerOrderLabel').hidden = true; $('queueJoin').disabled = false;
    if (!match.main._portalOutcomeEmitted) { match.main._portalOutcomeEmitted = true; portal.emit({ type: won ? (boss ? 'boss_defeated' : 'win') : 'loss', won, bossDefeated: boss, score: won ? 300 + Math.round(Math.max(0, match.main.hero.hp) * 3) : 50, gp, label: match.main.pact ? 'Épreuve du pacte' : 'Duo 2v2' }); }
    lastResultsMode = match.main.pact ? 'pact' : '2v2';
    shell.showResults({ won, draw: false, subtitle: tr(match.main.pact ? 'mode.pact' : 'mode.2v2'), time: match.main.roundTime, deflections: 0, intercepts: 0, gp, mvp: won ? tr('hud.you') : 'IA', badges: {} }, fmtClock);
    return;
  }
  match.lanes = [r1, r2]; $('partnerOrderLabel').hidden = true;
  const surv = r1 === 1 ? match.main.hero : sec.hero, foe = r1 === 1 ? sec.boss : match.main.boss;
  game = makeGame('duel'); game.difficulty = match.main.difficulty;
  Object.assign(game.hero, surv, { strike: null, dodgeThreat: null, dashLeft: 0 }); Object.assign(game.boss, foe, { warning: null, flinch: 0, pushX: 0, pushY: 0, timer: 0.7 });
  match.main = game; match.final = true; replay.resetRun('duel', game);
}

const renderTournament = () => {
  const list = $('tournamentMatches'); list.replaceChildren();
  for (const m of tournament?.matches ?? []) { const li = document.createElement('li'); li.textContent = `${m.label} · ${m.players.join(' / ')}${m.winner ? ` · ${m.winner}` : ''}`; list.append(li); }
  $('tournamentFight').disabled = !tournament || tournament.closed || tournament.running;
  $('tournamentFight').textContent = tournament?.stage === 1 ? 'Jouer la finale' : 'Jouer la demi-finale';
  $('tournamentRegister').disabled = Boolean(tournament && !tournament.closed); $('tournamentCancel').disabled = !tournament || tournament.closed;
};
const recordTournamentResult = (g) => {
  if (!tournament?.running || g.tournamentRound !== tournament.stage || (g.hero.hp && g.boss.hp)) return;
  const won = g.boss.hp <= 0, m = tournament.matches[tournament.stage === 0 ? 0 : 2];
  m.winner = m.players[won ? 0 : 1]; tournament.running = false; delete g.tournamentRound;
  if (tournament.stage === 0) { tournament.matches[2].players[0] = m.winner; if (!won) { tournament.matches[2].label = 'Finale · simulée'; tournament.matches[2].winner = simulateBracketMatch(...tournament.matches[2].players); } }
  if (won && tournament.stage === 0) tournament.stage = 1; else tournament.closed = true;
  updateText('tournamentStatus', !won ? 'Éliminé.' : tournament.closed ? 'Tournoi remporté !' : 'Qualifié pour la finale !'); renderTournament();
};

// --- UI Bindings ---
shell.bindModalsAndArmory({ onOpenOptions: () => renderer.drawTorchComparison(), onOpenOnline: () => net.probeHealth(false).catch(() => {}) });
$('langSelect').onchange = () => applyLanguage($('langSelect').value);
$('ftueBtn').onclick = () => { ftueActive = true; ftueIndex = 0; startLocalMatch('1v1'); updateFtue(); };
$('ftueSkip').onclick = () => { ftueActive = false; profile.ftueDone = true; saveProfile(); updateFtue(); };
$('sfxVolume').value = String(Math.round(profile.audio.fx * 100)); $('musicVolume').value = String(Math.round(profile.audio.music * 100));
updateText('sfxVolumeVal', `${Math.round(profile.audio.fx * 100)}%`); updateText('musicVolumeVal', `${Math.round(profile.audio.music * 100)}%`);
$('soundOn').checked = profile.audio.soundOn; $('musicOn').checked = profile.audio.musicOn; $('hapticsOn').checked = profile.audio.hapticsOn;
$('sfxVolume').oninput = () => { const v = Number($('sfxVolume').value) / 100; profile.audio.fx = v; updateText('sfxVolumeVal', `${Math.round(v * 100)}%`); sound.setVolumes({ fx: v }); };
$('musicVolume').oninput = () => { const v = Number($('musicVolume').value) / 100; profile.audio.music = v; updateText('musicVolumeVal', `${Math.round(v * 100)}%`); sound.setVolumes({ music: v }); };
$('soundOn').onchange = () => { profile.audio.soundOn = $('soundOn').checked; sound.setMuted(!profile.audio.soundOn); sound.unlock(); saveProfile(); };
$('musicOn').onchange = () => { profile.audio.musicOn = $('musicOn').checked; sound.setMusic(profile.audio.musicOn); sound.unlock(); saveProfile(); };
$('hapticsOn').onchange = () => { profile.audio.hapticsOn = $('hapticsOn').checked; sound.setHaptics(profile.audio.hapticsOn); saveProfile(); };
$('hudMuteBtn').onclick = () => {
  const m = !sound.isMuted(); profile.audio.soundOn = profile.audio.musicOn = !m;
  $('soundOn').checked = $('musicOn').checked = !m; sound.setMuted(m); sound.setMusic(!m); if (!m) sound.unlock(); updateText('hudMuteBtn', m ? '🔇' : '🔊'); saveProfile();
};
$('play4v4').onclick = () => { if (!profile.ftueDone) { ftueActive = true; ftueIndex = 0; updateFtue(); } startLocalMatch('4v4'); };
$('play1v1').onclick = () => startLocalMatch('1v1'); $('play2v2').onclick = () => startLocalMatch('2v2');
$('playHub').onclick = startHub; $('playCrypt').onclick = () => startCrypt(0); $('playPact').onclick = () => startPact(0);
$('weeklyStart').onclick = startWeekly; $('ghostStart').onclick = startGhost; $('parryDrill').onclick = startParryDrill;
$('playOnline').onclick = $('networkQueue').onclick = async () => { sound.unlock(); await net.joinQueue($('onlineFormat').value, getLoadout()); };
$('hostRoom').onclick = async () => { sound.unlock(); await net.createRoom(getLoadout(), $('onlineFormat').value, $('onlineTeam').value); };
$('joinRoom').onclick = async () => { sound.unlock(); await net.joinRoom($('roomCode').value, getLoadout(), $('onlineTeam').value); };
$('startRoom').onclick = () => net.startRoom();
$('leaveRoom').onclick = () => { net.leave(); $('roomInvite').hidden = $('startRoom').hidden = $('leaveRoom').hidden = true; };
$('roomInvite').onclick = async () => { if (!net.room?.code) return; const u = new URL(location.href); u.search = ''; u.searchParams.set('salon', net.room.code); u.searchParams.set('equipe', $('onlineTeam').value); try { await navigator.clipboard.writeText(u.href); updateText('networkStatus', tr('net.inviteCopied')); } catch { updateText('networkStatus', u.href); } };
$('reconnectCancel').onclick = () => { net.leave(); $('reconnectBanner').hidden = true; };
$('btnPauseLobby').onclick = $('resLobby').onclick = () => { leaveArena(); replay.stop(); setView('lobby'); };
$('hudResetBtn').onclick = () => { if (arenaMatch?.online) return; if (arenaMatch?.squad?.weekly) return startWeekly(); if (arenaMatch?.squad?.ghost) return startGhost(); if (arenaMatch?.squad) return startLocalMatch('4v4'); if (arenaMatch?.partner) return startLocalMatch('2v2'); if (game.secretCrypt) return enterSecret(true); if (game.cryptStage !== undefined) return startCrypt(game.cryptStage); if (game.trainingParry) return startParryDrill(); startLocalMatch(game.hub ? '4v4' : '1v1'); };
$('worldEnter').onclick = enterWorldGate; $('worldReturn').onclick = startHub;
$('cryptNext').onclick = () => { if (game.cryptWon) { if (game.secretCrypt || game.cryptStage + 1 >= cryptEncounters.length) startHub(); else startCrypt(game.cryptStage + 1); } };
$('cryptSecret').onclick = () => enterSecret(false); $('pactNext').onclick = () => { if (game.pactStage === 0 && game.boss.hp === 0) startPact(1); };
$('coverAlly').onclick = () => { const l = $('coverTarget').value; companionCmd = { cover: true, protect: l === 'self' ? undefined : l }; };
$('focusAlly').onclick = () => { companionCmd = { order: 'focus' }; }; $('retreatAlly').onclick = () => { companionCmd = { order: 'retreat' }; };
for (const s of ['form', 'armor', 'weapon', 'skin']) $(s).onchange = () => { if (!arenaMatch?.squad && !arenaMatch?.online) equip(game.hero, s, $(s).value); };
$('pveStyle').onchange = () => { profile.pveStyle = $('pveStyle').value; syncPveStyles(); saveProfile(); };
$('trophySkin').onchange = () => { profile.trophy = selectedTrophy(); saveProfile(); if (arenaMatch?.squad && !arenaMatch.online) arenaMatch.squad.insignia = profile.trophy; };
$('cameraMode').onchange = () => { cameraMode = $('cameraMode').value; }; $('practiceSpeed').onchange = () => { practiceSpeed = Number($('practiceSpeed').value) || 1; };
$('stickSensitivity').onchange = () => { stickRadius = Number($('stickSensitivity').value) || 0.35; }; $('stickMode').onchange = () => input.releaseStick();
$('contrastOn').onchange = () => document.body.classList.toggle('high-contrast', $('contrastOn').checked);
$('minimalOn').onchange = () => document.body.classList.toggle('minimal-hud', $('minimalOn').checked);
$('frameStats').onchange = () => { $('performanceLabel').hidden = !$('frameStats').checked; metrics.reset(); };
$('torchAngle').oninput = $('torchHeat').oninput = () => renderer.drawTorchComparison();
$('torchLab').ontoggle = () => { if ($('torchLab').open) renderer.drawTorchComparison(); };
$('skinPlayer').onchange = () => skins.describe($('skinPlayer').value);
$('skinFile').onchange = async (ev) => { const f = ev.target.files[0]; ev.target.value = ''; await skins.importFile($('skinPlayer').value, f, () => $('skinPlayer').value); };
$('skinClear').onclick = () => skins.clearSlot($('skinPlayer').value);
$('skinTemplate').onclick = () => skins.downloadTemplate(renderer.squadArt, 16); $('skinTemplate32').onclick = () => skins.downloadTemplate(renderer.squadArt, 32);
$('openReplay').onclick = () => replay.startDuelReplay(); $('pactHighlight').onclick = () => replay.startPactHighlight();
$('closeReplay').onclick = () => { replay.stop(); if (!arenaMatch) setView('lobby'); }; $('squadReplayClose').onclick = () => replay.stop();
$('replayTime').oninput = () => replay.seek(Number($('replayTime').value)); $('playReplay').onclick = () => replay.togglePlay(); $('nextReplayEvent').onclick = () => replay.nextEvent();
$('squadReplay').onclick = () => replay.startSquadClip(); $('squadExport').onclick = () => replay.startSquadExport($('gameCanvas'));
$('exportVkp1').onclick = () => replay.exportVkp1((e) => { $('vkp1Data').value = e; }); $('importVkp1').onclick = () => replay.decodeVkp1($('vkp1Data').value);
$('copyReplayUrl').onclick = $('resCopyReplayLink').onclick = () => replay.copyShareLink(`${location.origin}${location.pathname}`, (e) => { $('vkp1Data').value = e; });
$('exportActions').onclick = $('resExportActions').onclick = () => replay.exportActions();
$('resOpenVkp1').onclick = () => { const e = replay.exportVkp1((env) => { $('vkp1Data').value = env; }); if (e) replay.decodeVkp1(e.envelope); };
$('resPlayAgain').onclick = () => ({ weekly: startWeekly, ghost: startGhost, crypt: () => startCrypt(0), pact: () => startPact(0), '2v2': () => startLocalMatch('2v2'), '1v1': () => startLocalMatch('1v1') }[lastResultsMode] ?? (() => startLocalMatch('4v4')))();
$('tournamentForm').onsubmit = (ev) => {
  ev.preventDefault(); if (tournament && !tournament.closed) return;
  const name = $('entrantName').value.trim().slice(0, 28); if (!name) return;
  const foes = ['Veilleur cendré', 'Sentinelle de basalte', 'Champion du Colisée'], w = simulateBracketMatch(foes[1], foes[2]);
  tournament = { name, mode: $('entrantPilot').value, stage: 0, closed: false, running: false, matches: [{ label: 'Demi-finale 1', players: [name, foes[0]] }, { label: 'Demi-finale 2 · simulée', players: [foes[1], foes[2]], winner: w }, { label: 'Finale', players: ['Vainqueur demi-finale 1', w] }] };
  updateText('tournamentStatus', 'Inscription validée.'); renderTournament();
};
$('tournamentFight').onclick = () => { if (!tournament || tournament.closed || tournament.running) return; leaveArena(); replay.stop(); $('controlMode').value = tournament.mode; restart('duel'); tournament.running = true; game.tournamentRound = tournament.stage; const hp = tournament.stage === 0 ? 130 : 165; Object.assign(game.boss, { hp, maxHp: hp, shownHp: hp }); setView('match'); renderTournament(); };
$('tournamentCancel').onclick = () => { if (!tournament || tournament.closed) return; tournament.closed = true; tournament.running = false; delete game.tournamentRound; renderTournament(); };
$('queueJoin').onclick = () => { const f = $('queueFormat').value; $('queueJoin').disabled = true; $('queueLeave').disabled = false; queueTimer = setTimeout(() => { queueTimer = null; startLocalMatch(f === 'solo' ? '1v1' : f === 'duo' ? '2v2' : '4v4'); }, 250); };
$('queueLeave').onclick = () => { leaveArena(); setView('lobby'); };

const hushAll = () => { sound.suspend(); input.clearAll(); attack = dash = 0; casting = false; };
document.addEventListener('visibilitychange', () => { metrics.reset(); if (document.hidden) hushAll(); });
window.addEventListener('blur', hushAll); window.addEventListener('pagehide', () => sound.suspend());

// --- Live HUD Sync ---
function syncHud(info, sq) {
  $('lockTarget').hidden = $('squadCover').hidden = !sq;
  $('parryDrill').hidden = Boolean(sq || game.hub || replay.isPlaying());
  $('cryptNext').hidden = !game.cryptWon || replay.isPlaying();
  $('pactNext').hidden = !(game.pactStage === 0 && game.boss.hp === 0 && !replay.isPlaying());
  if (game.cryptWon) updateText('cryptNext', !game.secretCrypt && game.cryptStage < cryptEncounters.length - 1 ? 'Suivant · +30 PV' : 'Colisée');
  $('worldReturn').hidden = Boolean(game.hub);
  if (info?.hub) {
    $('worldEnter').hidden = !info.activeGate;
    updateText('hudScoreA', `S ${profile.cryptSeals}`); updateText('hudClock', 'HUB'); updateText('hudScoreB', `P ${profile.pactClears}`);
    updateText('matchSubbar', info.activeGate ? `${info.activeGate.label} · G` : tr('mode.hub')); return;
  }
  $('worldEnter').hidden = true;
  const cover = $('coverTarget'), view = sq?.fighters.find((u) => u.label === sq.view);
  $('companionControls').hidden = !view; $('focusAlly').disabled = !view?.locked;
  const party = view ? sq.fighters.filter((u) => u.team === view.team && u !== view && u.hp > 0).map((u) => u.label) : [];
  if (cover.dataset && cover.dataset.party !== party.join('|')) { const p = cover.value; cover.replaceChildren(new Option('Moi', 'self'), ...party.map((l) => new Option(l, l))); cover.value = party.includes(p) ? p : 'self'; cover.dataset.party = party.join('|'); }
  $('cryptSecret').hidden = !canEnterSecret(game); $('ghostStart').disabled = !profile.ghost.length;
  const wk = weekConfig(), sc = profile.weekly[wk.key];
  updateText('bonusStatus', game.secretCrypt ? (game.cryptWon ? 'Gardien de jade vaincu' : 'Passage dissimulé') : `${wk.key} · ${terrainLabels[wk.variant]}${sc ? ` · ${sc.time} s` : ''}`);
  if (sq) {
    const rf = info?.fighters ?? sq.fighters, alive = [0, 1].map((tm) => rf.filter((u) => u.team === tm && u.hp > 0).length);
    updateText('hudScoreA', `A ${alive[0]}`); updateText('hudClock', fmtClock(Math.max(0, MATCH_DURATION_S - sq.time))); updateText('hudScoreB', `${alive[1]} B`);
    const v = rf.find((u) => u.label === sq.view) ?? rf[0];
    if (v) { updateText('parry', v.parryCooldown > 0.05 ? `${v.parryCooldown.toFixed(1)}s` : tr('hud.parry')); updateText('cast', v.spellCooldown > 0.05 ? `${v.spellCooldown.toFixed(1)}s` : tr('hud.cast')); updateText('lockTarget', v.locked || tr('hud.lock')); updateText('squadCover', v.coverCooldown > 0.05 ? `${Math.ceil(v.coverCooldown)}s` : tr('hud.cover')); updateText('matchSubbar', `${v.label} · ${v.hp}/100 PV${arenaMatch?.online ? ' · PvP' : ''}`); }
    return;
  }
  const { hero, boss } = game;
  updateText('hudScoreA', `H ${Math.max(0, Math.round(hero.hp))}`); updateText('hudClock', fmtClock(game.roundTime)); updateText('hudScoreB', `${Math.max(0, Math.round(boss.hp))} B`);
  updateText('parry', hero.parryCooldown > 0.05 ? `${hero.parryCooldown.toFixed(1)}s` : tr('hud.parry')); updateText('cast', hero.spellCooldown > 0.05 ? `${hero.spellCooldown.toFixed(1)}s` : tr('hud.cast'));
  updateText('inventoryStats', `${gear[hero.armor].label} · ${hero.weapon === 'sword' ? tr('loadout.sword') : tr('loadout.bow')} · +${gear[hero.armor].guard} déf.`);
  updateText('matchSubbar', !game.started ? (game.mode === 'duel' ? 'Bouge ou frappe pour engager' : 'Engage le Veilleur') : (game.pactMessage || `${Math.max(0, Math.round(hero.hp))}/100 PV · ${hero.dash ? 'Esquive…' : 'Prêt'}`));
}

// --- 60 Hz Attract + Match Loop ---
const ATTRACT_VARS = ['standard', 'embers', 'pillars'];
let attractSeed = 77, attractGame = makeGame('duel'), attractSquad = createSquadMatch({ mode: '4v4', variant: 'standard', seed: 77, practice: true, randomizePositions: true }), attractElapsed = 0, attractReset = 0, last = performance.now(), elapsed = 0;

function frame(now) {
  if (document.hidden) { last = now; requestAnimationFrame(frame); return; }
  const delta = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now;
  const quiet = isQuiet();
  if (document.body.dataset.view === 'lobby') {
    sound.setIntensity(0);
    if (!quiet) {
      attractElapsed += delta; attractGame.clock += delta; juice.step(delta, false);
      while (attractElapsed >= TICK_DT) {
        if (attractSquad.result === null) { stepSquad(attractSquad, {}, [], 'arcane', TICK_DT, {}); feedSquadJuice(attractSquad, attractSquad.cues, { attract: true }); }
        else if ((attractReset += TICK_DT) >= 1.8) { attractReset = 0; attractSquad = createSquadMatch({ mode: '4v4', variant: ATTRACT_VARS[++attractSeed % 3], seed: attractSeed, practice: true, randomizePositions: true }); juice.reset(); syncHpMap(attractSquad); }
        attractElapsed -= TICK_DT;
      }
    }
    attractGame.hero = attractSquad.fighters[0] ?? attractGame.hero; renderer.render(attractGame, attractSquad, { attract: true }); requestAnimationFrame(frame); return;
  }
  if (replay.stepPlayback(now, delta, (g, sq) => syncHud(renderer.render(g, sq), sq))) { requestAnimationFrame(frame); return; }
  if (story?.isCinemaActive()) { renderer.render(game, arenaMatch?.squad ?? null); requestAnimationFrame(frame); return; }
  if (qte.isActive()) { const qs = qte.step(delta); story?.syncQteTouchBar(qs); renderer.render(game, arenaMatch?.squad ?? null); requestAnimationFrame(frame); return; }
  story?.syncQteTouchBar(null);
  const jStep = juice.step(delta, quiet);
  sound.setIntensity(document.body.dataset.view === 'match' ? juice.getState().intensity : 0);
  if (!arenaMatch?.online && (impactFreeze > 0 || jStep.hitstopActive)) { impactFreeze = Math.max(0, impactFreeze - delta); renderer.render(game, arenaMatch?.squad ?? null); requestAnimationFrame(frame); return; }

  elapsed += delta * practiceSpeed * (arenaMatch?.online ? 1 : jStep.timeScale);
  if ($('frameStats').checked) { metrics.note(now); if (now >= nextMetrics) { updateText('performanceLabel', metrics.label()); nextMetrics = now + 600; } }
  while (elapsed >= TICK_DT) {
    const mv = input.getMoveVector();
    if (game.hub) { stepWorld(game, mv.x, mv.y, TICK_DT); pressParry = pressCover = casting = false; castBuffer = attack = dash = 0; elapsed -= TICK_DT; continue; }
    const { hero } = game, { swordXP, bowXP, x: bx, y: by } = hero, canAtk = hero.attack <= TICK_DT && hero.dashLeft <= TICK_DT, canDash = hero.dash <= TICK_DT;
    if (casting) castBuffer = 0.16;
    const spellBefore = hero.spellCooldown, spell = arenaMatch?.squad?.weekly ? 'arcane' : $('spell').value;
    const human = normalizeAction({ x: mv.x, y: mv.y, attack: attack > 0, dash: dash > 0, cast: castBuffer > 0, parry: pressParry, guard: $('guard').value, cover: pressCover, aim: input.getAim() }, spell);
    const sq = arenaMatch?.squad;
    if (sq) {
      if (arenaMatch.online) {
        recoil = Math.max(0, recoil - 0.75);
        net.sendInput({ x: human.x, y: human.y, attack: human.attack, parry: Boolean(human.parry), guard: $('guard').value, dash: human.dash, cast: Boolean(human.cast), spell, aim: human.aim, lock: targetCmd?.lock ? 'next' : targetCmd?.unlock ? 'clear' : targetCmd?.pick, command: companionCmd?.order || (companionCmd?.cover ? 'cover' : undefined), protect: companionCmd?.protect });
        targetCmd = companionCmd = null; pressParry = pressCover = casting = false; castBuffer = attack = dash = 0; elapsed -= TICK_DT; continue;
      }
      if (sq.result === null) {
        const cmd = { ...human, ...targetCmd, ...companionCmd }, ast = assistPlayerAction(sq, cmd, $('assistMode').value);
        stepSquad(sq, ast, squadPads(), spell, TICK_DT, sq.weekly ? { J1: ast } : null);
        if (!sq.weekly && !sq.ghost && $('assistMode').value === 'off' && ghostSamples.length < 600 && Math.floor(sq.time * 5) > ghostSamples.length) {
          const u = sq.fighters[0], tgt = sq.fighters.filter((e) => e.hp > 0 && e.team !== u.team).sort((a, b) => distance(u, a) - distance(u, b))[0];
          if (tgt && u.hp > 0) { const ang = angleBetween(u, tgt), dx = Math.cos(ang), dy = Math.sin(ang); ghostSamples.push({ ...ghostObservation(u, tgt, sq), forward: cmd.x * dx + cmd.y * dy, side: cmd.y * dx - cmd.x * dy, attack: cmd.attack, dash: cmd.dash, cast: cmd.cast, parry: cmd.parry }); }
        }
        replay.recordSquad(sq); feedSquadJuice(sq, sq.cues, { online: false }); if (sq.result !== null) recordSquadOutcome(sq);
      }
      companionCmd = targetCmd = null; recoil = Math.max(0, recoil - 0.75); game.clock = sq.time; pressParry = pressCover = casting = false;
      castBuffer = hero.spellCooldown > spellBefore ? 0 : Math.max(0, castBuffer - TICK_DT); attack = canAtk && hero.attack > TICK_DT ? 0 : Math.max(0, attack - TICK_DT); dash = canDash && hero.dash > TICK_DT ? 0 : Math.max(0, dash - TICK_DT);
      if (!attack) input.clearAim(); elapsed -= TICK_DT; continue;
    }
    if ($('controlMode').value === 'agent' && agentWait-- <= 0) { agentAction = normalizeAction(practiceAgent(duelObservation(game)), spell); agentWait = Math.round(60 / (Number($('agentRate').value) || 15)) - 1; }
    const inp = $('controlMode').value === 'agent' ? agentAction : human;
    if (game.hero.hp > 0 && game.boss.hp > 0 && (game.started || inp.x || inp.y || inp.attack || inp.cast || inp.dash)) replay.recordAction(inp, game.hero);
    tick(game, inp, TICK_DT); recordCryptVictory(); story?.checkBattleTriggers(game); pressParry = pressCover = casting = false; castBuffer = game.hero.spellCooldown > spellBefore ? 0 : Math.max(0, castBuffer - TICK_DT);
    recordTournamentResult(game); if (arenaMatch) stepArenaMatch(arenaMatch, spell); recoil = Math.max(0, recoil - 0.75);
    for (const ev of game.cues) feedback(ev); replay.recordDuel(game);
    if (hero.moving && !hero.dashLeft && (stepTravel += Math.hypot(hero.x - bx, hero.y - by)) >= 29) { sound.play('step'); stepTravel -= 29; }
    attack = canAtk && !hero.dashLeft ? 0 : Math.max(0, attack - TICK_DT); dash = canDash ? 0 : Math.max(0, dash - TICK_DT); if (!attack) input.clearAim();
    if (hero.swordXP !== swordXP || hero.bowXP !== bowXP) { profile.swordXP = hero.swordXP; profile.bowXP = hero.bowXP; saveProfile(); }
    elapsed -= TICK_DT; if (impactFreeze > 0) { elapsed = 0; break; }
  }
  syncHud(renderer.render(game, arenaMatch?.squad ?? null), arenaMatch?.squad ?? null); requestAnimationFrame(frame);
}

// --- Story / Bestiary / JP Voice / QTE Director ---
story = createStoryDirector({
  doc: document, profile, saveProfile, voiceDirector: voice, qteEngine: qte, sound, juice, isQuiet,
  onCloseModals: closeAllModals, onOpenModal: (id) => shell.openModal(id),
  onStartEncounter({ mode, variant, monster }) {
    sound.unlock(); leaveArena(); replay.stop(); restart(mode === 'duel' ? 'duel' : 'crypt');
    if (variant) $('arenaVariant').value = variant;
    if (monster) {
      game.drill = monster.aiPattern || '';
      Object.assign(game.boss, { hp: monster.hp, maxHp: monster.hp, shownHp: monster.hp, monster });
    }
    game.started = true; arenaMatch = null; setView('match');
  },
  onAfterOutcome({ act, nextAct, monster }) {
    const won = true;
    const gp = act ? act.rewardGp : (monster?.dropGp ?? 25);
    lastResultsMode = nextAct ? 'chronicle' : '1v1';
    shell.showResults({ won, draw: false, subtitle: act ? `${act.num} · ${act.title}` : (monster?.name ?? ''), time: game.roundTime, deflections: 0, intercepts: 0, gp, mvp: tr('hud.you'), badges: profile.badges }, fmtClock);
  },
});
story.bindUi();
// --- Bootstrap ---
syncPveStyles(); syncTrophyOptions(); applyLanguage(currentLang); skins.hydrate($('skinPlayer').value); renderer.drawTorchComparison(); syncHpMap(attractSquad); net.probeHealth(false).catch(() => {});
try {
  const rp = parseReplayParam(location.search);
  if (rp) replay.decodeVkp1(rp);
  else { const p = new URLSearchParams(location.search), c = p.get('salon'); if (/^[A-Z0-9]{6}$/i.test(c ?? '')) { $('roomCode').value = c.toUpperCase(); if (p.get('equipe') === 'B') $('onlineTeam').value = 'B'; } }
} catch {}
requestAnimationFrame(frame);
