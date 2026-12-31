// SRP: Unified Narrative Chronicle (7 Acts), Bestiary Codex (36 monsters),
// Cinematic Dialogue Theater (JP neural voices + waveform) & QTE Bridge.
// Safe DOM creation only, zero dynamic code execution, zero external CDNs.
import { BESTIARY_FAMILIES, BESTIARY, getMonsterById, filterBestiary, computeBestiaryStats } from './bestiary.mjs';
import { CHARACTERS, CAMPAIGN_ACTS, getActById, getNextActId, isActUnlocked } from './campaign.mjs';

const ELEMENT_META = Object.freeze({
  braise: { label: 'Braise', color: '#ff8f52' },
  arcane: { label: 'Arcane', color: '#8ac2ff' },
  ombre: { label: 'Ombre', color: '#b79eff' },
  jade: { label: 'Jade', color: '#6ee4be' },
  fer: { label: 'Fer', color: '#d4c3a3' },
});

export function createStoryDirector({
  doc = globalThis.document,
  profile,
  saveProfile = () => {},
  voiceDirector,
  qteEngine,
  sound = null,
  juice = null,
  onStartEncounter = () => {},
  onCloseModals = () => {},
  onOpenModal = () => {},
  onAfterOutcome = () => {},
  isQuiet = () => false,
} = {}) {
  const $ = (id) => doc?.getElementById(id) ?? null;
  const mk = (tag, cls, text) => {
    const el = doc.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  };

  let activeFamily = 'all';
  let searchQuery = '';
  let selectedMonsterId = BESTIARY[0].id;
  let activeSession = null; // { kind: 'act'|'bestiary', act?, monster?, midFired, finFired, done }
  let cinemaQueue = [];
  let cinemaIndex = 0;
  let cinemaOnDone = null;
  let cinemaActive = false;
  let typeTimer = null;
  let typeTarget = '';
  let typePos = 0;
  let lastQteRenderKey = '';

  function ensureProfileStory() {
    if (!Array.isArray(profile.completedActs)) profile.completedActs = [];
    if (!profile.bestiary || typeof profile.bestiary !== 'object') profile.bestiary = {};
    if (!Number.isFinite(profile.qtePerfects)) profile.qtePerfects = 0;
    if (profile.jpVoiceOn === undefined) profile.jpVoiceOn = true;
  }
  ensureProfileStory();

  function markMonster(id, defeated = false) {
    if (!id) return;
    const prev = profile.bestiary[id] ?? { seen: false, kills: 0 };
    profile.bestiary[id] = { seen: true, kills: prev.kills + (defeated ? 1 : 0) };
  }

  function stopTypewriter() {
    if (typeTimer !== null) {
      clearInterval(typeTimer);
      typeTimer = null;
    }
  }

  function setSpeakingUi(speaking) {
    const wave = $('cinemaWave');
    if (wave) wave.classList.toggle('is-speaking', Boolean(speaking));
  }

  function renderCinemaLine() {
    const ov = $('cinemaOverlay');
    if (!ov) return;
    const line = cinemaQueue[cinemaIndex];
    if (!line) {
      finishCinema();
      return;
    }
    const ch = CHARACTERS[line.speaker] ?? CHARACTERS.narrator;
    ov.hidden = false;
    ov.style.setProperty('--speaker-col', ch.color);
    const crest = $('cinemaCrest');
    if (crest) crest.textContent = ch.crestGlyph;
    const name = $('cinemaSpeaker');
    if (name) name.textContent = ch.name;
    const jpName = $('cinemaSpeakerJp');
    if (jpName) jpName.textContent = `${ch.jpName} · ${ch.role}`;
    const progress = $('cinemaStep');
    if (progress) progress.textContent = `${cinemaIndex + 1} / ${cinemaQueue.length}`;
    const jpLine = $('cinemaJp');
    if (jpLine) jpLine.textContent = line.jp || '';
    const nextBtn = $('cinemaNext');
    if (nextBtn) nextBtn.textContent = cinemaIndex + 1 >= cinemaQueue.length ? 'Combattre / Fermer' : 'Suivant ▸';

    const frEl = $('cinemaText');
    stopTypewriter();
    typeTarget = line.fr || '';
    if (!frEl) return;
    if (isQuiet() || !typeTarget.length) {
      frEl.textContent = typeTarget;
      typePos = typeTarget.length;
    } else {
      typePos = 0;
      frEl.textContent = '';
      typeTimer = setInterval(() => {
        typePos = Math.min(typeTarget.length, typePos + 2);
        frEl.textContent = typeTarget.slice(0, typePos);
        if (typePos >= typeTarget.length) stopTypewriter();
      }, 18);
    }

    if (profile.jpVoiceOn && line.voiceId) {
      voiceDirector?.play(line.voiceId, line.jp || '');
    } else {
      voiceDirector?.stop();
      setSpeakingUi(false);
    }
  }

  function finishCinema() {
    stopTypewriter();
    voiceDirector?.stop();
    setSpeakingUi(false);
    cinemaActive = false;
    const ov = $('cinemaOverlay');
    if (ov) ov.hidden = true;
    const cb = cinemaOnDone;
    cinemaOnDone = null;
    cinemaQueue = [];
    cinemaIndex = 0;
    cb?.();
  }

  function playCinema(lines, onDone = null) {
    if (!Array.isArray(lines) || !lines.length) {
      onDone?.();
      return;
    }
    onCloseModals();
    cinemaQueue = lines;
    cinemaIndex = 0;
    cinemaOnDone = onDone;
    cinemaActive = true;
    renderCinemaLine();
  }

  function advanceCinema() {
    if (!cinemaActive) return;
    const frEl = $('cinemaText');
    if (typeTimer !== null && frEl) {
      stopTypewriter();
      frEl.textContent = typeTarget;
      typePos = typeTarget.length;
      return;
    }
    cinemaIndex++;
    if (cinemaIndex >= cinemaQueue.length) finishCinema();
    else renderCinemaLine();
  }

  function toggleJpVoice(nextVal) {
    profile.jpVoiceOn = nextVal !== undefined ? Boolean(nextVal) : !profile.jpVoiceOn;
    voiceDirector?.setEnabled(profile.jpVoiceOn);
    const popChk = $('jpVoiceOn');
    if (popChk) popChk.checked = profile.jpVoiceOn;
    const cinBtn = $('cinemaVoiceBtn');
    if (cinBtn) cinBtn.textContent = profile.jpVoiceOn ? 'JP ON' : 'JP OFF';
    if (!profile.jpVoiceOn) voiceDirector?.stop();
    saveProfile();
  }

  function renderChronicle() {
    const list = $('chronicleList');
    if (!list) return;
    list.replaceChildren();
    const doneSet = new Set(profile.completedActs);
    const prog = $('chronicleProgress');
    if (prog) prog.textContent = `${profile.completedActs.length} / ${CAMPAIGN_ACTS.length} actes accomplis`;

    for (const act of CAMPAIGN_ACTS) {
      const done = doneSet.has(act.id);
      const unlocked = isActUnlocked(act.id, profile.completedActs);
      const boss = getMonsterById(act.bossId);
      const card = mk('article', `act-card${done ? ' is-done' : unlocked ? ' is-next' : ' is-locked'}`);

      const seal = mk('div', 'act-seal', done ? '✓' : act.num);
      const body = mk('div', 'act-info');
      const head = mk('div', 'act-title-row');
      head.append(
        mk('strong', 'act-title', act.title),
        mk('span', 'jp-badge', act.jpTitle),
      );
      body.append(
        head,
        mk('p', 'act-sub', `${act.location} · Boss : ${boss?.name ?? act.bossId}`),
      );
      const tags = mk('div', 'act-meta');
      tags.append(
        mk('span', 'act-reward', `+${act.rewardGp} GP`),
        mk('span', 'act-badge', `QTE : ${act.midBattleCue.qte.kind.toUpperCase()}`),
        mk('span', 'act-badge', `${act.unlocksMonsters.length} codex`),
      );
      if (act.finisherQte) tags.append(mk('span', 'act-badge', 'FINISHER'));
      body.append(tags);

      const btn = mk('button', `act-play${unlocked && !done ? ' is-next' : ''}`, done ? 'Rejouer' : unlocked ? 'Jouer' : 'Verrouillé');
      btn.type = 'button';
      btn.disabled = !unlocked;
      btn.onclick = () => launchAct(act.id);
      card.append(seal, body, btn);
      list.append(card);
    }
  }

  function renderBestiaryDetail(monster) {
    const det = $('bestiaryDetail');
    if (!det || !monster) return;
    det.replaceChildren();
    const rec = profile.bestiary[monster.id] ?? { seen: false, kills: 0 };
    const fam = BESTIARY_FAMILIES.find((f) => f.id === monster.family);
    const elMeta = ELEMENT_META[monster.element] ?? ELEMENT_META.fer;
    const wkMeta = ELEMENT_META[monster.weakness] ?? ELEMENT_META.fer;

    const head = mk('div', 'detail-head');
    const titleRow = mk('div', 'act-title-row');
    const emblem = mk('span', 'jp-badge', `${monster.visual?.glyph || '◆'} N° ${monster.num}`);
    titleRow.append(emblem, mk('span', 'monster-rank', monster.rank), mk('span', 'detail-jp', fam?.label ?? monster.family));
    const nm = mk('h3', 'detail-name', monster.name);
    nm.style.color = monster.visual?.edge || 'var(--bh)';
    head.append(titleRow, nm, mk('span', 'detail-jp', monster.jpName));

    const chips = mk('div', 'detail-chips');
    const elChip = mk('span', 'elem-chip', `Élément : ${elMeta.label}`);
    elChip.style.setProperty('--elem-col', elMeta.color);
    const wkChip = mk('span', 'elem-chip', `Faiblesse : ${wkMeta.label}`);
    wkChip.style.setProperty('--elem-col', wkMeta.color);
    const killChip = mk('span', 'elem-chip', rec.kills > 0 ? `Vaincu ×${rec.kills}` : rec.seen ? 'Découvert' : 'Inconnu');
    chips.append(elChip, wkChip, killChip);

    const stats = mk('div', 'detail-stats');
    for (const [label, val, max] of [
      ['PV', monster.hp, 360],
      ['ATQ', monster.atk, 100],
      ['DÉF', monster.def, 100],
      ['VIT', monster.speed, 100],
    ]) {
      const row = mk('div', 'stat-bar');
      row.append(mk('span', '', label));
      const track = mk('div', 'stat-track');
      const fill = mk('div', 'stat-fill');
      fill.style.width = `${Math.max(4, Math.min(100, Math.round((val / max) * 100)))}%`;
      track.append(fill);
      row.append(track, mk('strong', '', String(val)));
      stats.append(row);
    }

    const lore = mk('p', 'detail-lore', monster.lore);
    const drop = mk('p', 'detail-relic', `Relique : ${monster.relic} · +${monster.dropGp} GP`);

    const actions = mk('div', 'detail-actions');
    if (monster.voiceCue) {
      const vBtn = mk('button', 'iron-btn', '▶ Voix JP');
      vBtn.type = 'button';
      vBtn.onclick = () => voiceDirector?.play(monster.voiceCue, monster.jpName);
      actions.append(vBtn);
    }
    const fightBtn = mk('button', 'iron-btn iron-btn-primary', 'Défier');
    fightBtn.type = 'button';
    fightBtn.onclick = () => launchBestiaryFight(monster.id);
    actions.append(fightBtn);

    det.append(head, chips, stats, lore, drop, actions);
  }

  function renderBestiary() {
    const famBar = $('bestiaryFamilies');
    const grid = $('bestiaryGrid');
    if (!famBar || !grid) return;

    const bStats = computeBestiaryStats(profile.bestiary);
    const prog = $('bestiaryProgress');
    if (prog) prog.textContent = `${bStats.discoveredCount} / ${bStats.total} découverts · ${bStats.defeatedCount} vaincus (${bStats.completionPct}%)`;
    const barFill = $('bestiaryBarFill');
    if (barFill) barFill.style.width = `${bStats.completionPct}%`;

    famBar.replaceChildren();
    const allChip = mk('button', `family-chip${activeFamily === 'all' ? ' is-active' : ''}`, 'Tous (36)');
    allChip.type = 'button';
    allChip.onclick = () => { activeFamily = 'all'; renderBestiary(); };
    famBar.append(allChip);
    for (const f of BESTIARY_FAMILIES) {
      const c = mk('button', `family-chip${activeFamily === f.id ? ' is-active' : ''}`, f.label);
      c.type = 'button';
      c.style.setProperty('--fam-col', f.color);
      c.onclick = () => { activeFamily = f.id; renderBestiary(); };
      famBar.append(c);
    }

    const items = filterBestiary({ family: activeFamily, search: searchQuery });
    grid.replaceChildren();
    if (!items.length) {
      grid.append(mk('p', 'modal-status', 'Aucune créature trouvée.'));
      return;
    }
    let current = items.find((m) => m.id === selectedMonsterId) ?? items[0];
    selectedMonsterId = current.id;

    for (const m of items) {
      const rec = profile.bestiary[m.id];
      const elMeta = ELEMENT_META[m.element] ?? ELEMENT_META.fer;
      const card = mk('button', `monster-card${m.id === selectedMonsterId ? ' is-selected' : ''}${rec?.kills > 0 ? ' is-done' : ''}`);
      card.type = 'button';
      const top = mk('div', 'monster-top');
      top.append(mk('span', 'monster-num', `#${m.num}`));
      const dot = mk('span', 'elem-dot');
      dot.style.background = elMeta.color;
      top.append(dot);
      const rk = mk('span', 'monster-rank', m.rank);
      rk.dataset.rank = m.rank;
      card.append(top, mk('strong', 'monster-name', m.name), rk);
      card.onclick = () => { selectedMonsterId = m.id; renderBestiary(); };
      grid.append(card);
    }
    renderBestiaryDetail(current);
  }

  function launchAct(actId) {
    const act = getActById(actId);
    if (!act) return;
    const boss = getMonsterById(act.bossId);
    activeSession = { kind: 'act', act, monster: boss, midFired: false, finFired: false, done: false };
    markMonster(act.bossId, false);
    playCinema(act.introLines, () => {
      sound?.unlock?.();
      onStartEncounter({ mode: act.mode, variant: act.variant, monster: boss, act });
    });
  }

  function launchBestiaryFight(monsterId) {
    const monster = getMonsterById(monsterId);
    if (!monster) return;
    activeSession = { kind: 'bestiary', act: null, monster, midFired: false, finFired: false, done: false };
    markMonster(monster.id, false);
    saveProfile();
    onCloseModals();
    sound?.unlock?.();
    if (monster.voiceCue && profile.jpVoiceOn) voiceDirector?.play(monster.voiceCue, monster.jpName);
    onStartEncounter({ mode: monster.mode, variant: monster.variant, monster, act: null });
  }

  function triggerQteForCue(cue, game) {
    if (!cue?.qte || !qteEngine) return;
    const boss = game.boss;
    if (cue.voiceId && profile.jpVoiceOn) voiceDirector?.play(cue.voiceId, cue.jp || '');
    qteEngine.start({
      kind: cue.qte.kind,
      title: cue.qte.title,
      subtitle: cue.qte.subtitle || cue.fr || '',
      duration: cue.qte.duration ?? 2.6,
      steps: cue.qte.steps ?? ['E', 'F', 'ESP'],
      bossName: activeSession?.monster?.name ?? '',
    });
    sound?.play?.('warning');
    syncQteTouchBar(qteEngine.getState());
  }

  function applyQteResult(res, game) {
    if (!game || !game.boss || !res) return;
    const b = game.boss;
    if (res.grade === 'perfect') {
      profile.qtePerfects += 1;
      const dmg = Math.max(18, Math.round(b.maxHp * 0.25));
      b.hp = Math.max(0, b.hp - dmg);
      juice?.onRiposte?.({ x: b.x, y: b.y, angle: 0, isPlayer: true });
      if (profile.jpVoiceOn) voiceDirector?.play('ren_limit', '燃え尽きろ……灰燼の極撃！');
      sound?.play?.('riposte');
      saveProfile();
    } else if (res.grade === 'good') {
      const dmg = Math.max(10, Math.round(b.maxHp * 0.12));
      b.hp = Math.max(0, b.hp - dmg);
      juice?.onHit?.({ x: b.x, y: b.y, angle: 0, value: dmg, source: 'sword', isPlayer: true, isCrit: true });
      sound?.play?.('hit', { combo: juice?.getState?.()?.combo ?? 3 });
    } else {
      b.timer = Math.max(0.25, b.timer * 0.5);
      sound?.play?.('hurt');
    }
  }

  function syncQteTouchBar(st) {
    const bar = $('qteTouchBar');
    if (!bar) return;
    if (!st?.active || st.phase !== 'running') {
      bar.hidden = true;
      lastQteRenderKey = '';
      return;
    }
    const key = `${st.kind}|${st.stepIndex}|${(st.steps || []).join(',')}`;
    bar.hidden = false;
    if (key === lastQteRenderKey) return;
    lastQteRenderKey = key;
    bar.replaceChildren();
    if (st.kind === 'sequence') {
      const steps = st.steps || ['E', 'F', 'ESP'];
      steps.forEach((step, idx) => {
        const b = mk('button', `qte-touch-btn${idx === st.stepIndex ? ' is-active' : idx < st.stepIndex ? ' is-done' : ''}`, step);
        b.type = 'button';
        b.onclick = () => qteEngine.triggerInput(step);
        bar.append(b);
      });
    } else {
      const label = st.kind === 'clash' ? 'DUEL · TAPER !' : `FRAPPER · ${(st.steps && st.steps[0]) || 'ESP'}`;
      const b = mk('button', 'qte-touch-btn is-active', label);
      b.type = 'button';
      b.onclick = () => qteEngine.triggerInput('TAP');
      bar.append(b);
    }
  }

  function checkBattleTriggers(game) {
    if (!activeSession || activeSession.done || !game?.boss || cinemaActive || qteEngine?.isActive()) return;
    const ratio = game.boss.maxHp > 0 ? game.boss.hp / game.boss.maxHp : 1;
    const act = activeSession.act;
    if (act?.midBattleCue && !activeSession.midFired && game.boss.hp > 0 && ratio <= act.midBattleCue.hpThreshold) {
      activeSession.midFired = true;
      triggerQteForCue(act.midBattleCue, game);
      return;
    }
    if (act?.finisherQte && !activeSession.finFired && game.boss.hp > 0 && ratio <= act.finisherQte.hpThreshold) {
      activeSession.finFired = true;
      triggerQteForCue(act.finisherQte, game);
      return;
    }
    if (game.boss.hp <= 0) {
      activeSession.done = true;
      if (activeSession.monster) markMonster(activeSession.monster.id, true);
      if (activeSession.kind === 'act' && act) {
        const firstClear = !profile.completedActs.includes(act.id);
        if (firstClear) profile.completedActs.push(act.id);
        for (const mid of act.unlocksMonsters) markMonster(mid, mid === act.bossId);
        profile.gp += firstClear ? act.rewardGp : Math.round(act.rewardGp * 0.4);
        saveProfile();
        const nextAct = getNextActId(act.id);
        playCinema(act.outroLines, () => onAfterOutcome({ act, nextAct, monster: activeSession?.monster }));
        activeSession = null;
      } else if (activeSession.monster) {
        profile.gp += activeSession.monster.dropGp;
        saveProfile();
        onAfterOutcome({ act: null, nextAct: null, monster: activeSession.monster });
        activeSession = null;
      }
    }
  }

  function bindUi() {
    $('openChronicleModal')?.addEventListener('click', () => { renderChronicle(); onOpenModal('modalChronicle'); });
    $('openBestiaryModal')?.addEventListener('click', () => { renderBestiary(); onOpenModal('modalBestiary'); });
    $('bestiarySearch')?.addEventListener('input', (e) => { searchQuery = e.target.value || ''; renderBestiary(); });
    $('cinemaNext')?.addEventListener('click', advanceCinema);
    $('cinemaSkip')?.addEventListener('click', finishCinema);
    $('cinemaVoiceBtn')?.addEventListener('click', () => toggleJpVoice());
    const popChk = $('jpVoiceOn');
    if (popChk) {
      popChk.checked = profile.jpVoiceOn;
      popChk.addEventListener('change', () => toggleJpVoice(popChk.checked));
    }
    doc?.addEventListener('keydown', (e) => {
      if (cinemaActive) {
        if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); advanceCinema(); }
        else if (e.code === 'Escape') { e.preventDefault(); finishCinema(); }
        return;
      }
      if (qteEngine?.isActive() && qteEngine.getState().phase === 'running') {
        const res = qteEngine.triggerInput(e.code || e.key);
        if (res.accepted) e.preventDefault();
      }
    }, true);
  }

  return {
    bindUi,
    renderChronicle,
    renderBestiary,
    launchAct,
    launchBestiaryFight,
    checkBattleTriggers,
    applyQteResult,
    syncQteTouchBar,
    setSpeakingUi,
    isCinemaActive: () => cinemaActive,
    getActiveSession: () => activeSession,
    clearSession: () => { activeSession = null; qteEngine?.cancel?.(); syncQteTouchBar(null); },
  };
}
