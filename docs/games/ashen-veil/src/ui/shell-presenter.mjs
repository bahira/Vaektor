// SRP: DOM view state machine, icon-safe text diffing, modals, tabs, visual Armory cards,
// portal docking, i18n text sync, heraldry strip & post-match results overlay.
export function createShellPresenter({ doc = globalThis.document, portal = null, getTr = () => (k) => k } = {}) {
  const $ = (id) => doc?.getElementById(id) ?? null;

  function updateText(id, value) {
    const el = $(id);
    if (!el) return;
    const target = el.querySelector?.('[data-btn-label]') || el;
    if (target.textContent !== value) target.textContent = value;
  }

  function closeAllModals() {
    for (const m of doc?.querySelectorAll('.game-modal') ?? []) m.hidden = true;
  }

  function isAnyModalOpen() {
    for (const m of doc?.querySelectorAll('.game-modal') ?? []) if (!m.hidden) return true;
    return false;
  }

  function openModal(id, onOpen = null) {
    const target = $(id);
    if (!target) return;
    closeAllModals();
    const pop = $('audioPopover');
    if (pop) {
      pop.hidden = true;
      $('audioMenuBtn')?.setAttribute('aria-expanded', 'false');
    }
    target.hidden = false;
    if (id === 'modalArmory') syncArmoryCards();
    onOpen?.(id);
  }

  function setOptionsTab(name, onLabTab = null) {
    for (const btn of doc?.querySelectorAll('[data-opt-tab]') ?? []) {
      const active = btn.dataset.optTab === name;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    }
    for (const p of doc?.querySelectorAll('[data-opt-panel]') ?? []) {
      const active = p.dataset.optPanel === name;
      p.classList.toggle('is-active', active);
      p.hidden = !active;
    }
    if (name === 'lab') onLabTab?.();
  }

  function syncArmoryCards() {
    for (const card of doc?.querySelectorAll('[data-armory-target][data-armory-value]') ?? []) {
      const sel = $(card.dataset.armoryTarget);
      if (!sel) continue;
      const opt = Array.from(sel.options ?? []).find((o) => o.value === card.dataset.armoryValue);
      const locked = Boolean(opt?.disabled);
      card.disabled = locked;
      card.classList.toggle('is-locked', locked);
      card.classList.toggle('is-selected', sel.value === card.dataset.armoryValue);
      card.setAttribute('aria-pressed', String(sel.value === card.dataset.armoryValue));
    }
  }

  function setView(view) {
    if (doc?.body?.dataset.view !== view && doc?.body) doc.body.dataset.view = view;
    if (view === 'match' || view === 'results') {
      closeAllModals();
      const pop = $('audioPopover');
      if (pop) {
        pop.hidden = true;
        $('audioMenuBtn')?.setAttribute('aria-expanded', 'false');
      }
    }
  }

  function dockPortalButton() {
    const slot = $('portalSlot');
    const pill = doc?.querySelector('[data-vaektor-portal-return="ashen-veil"]');
    if (slot && pill) {
      slot.appendChild(pill);
      Object.assign(pill.style, {
        position: 'static',
        top: 'auto',
        left: 'auto',
        right: 'auto',
        bottom: 'auto',
        zIndex: 'auto',
        minHeight: '40px',
        flexShrink: '0',
      });
    }
  }

  function renderProfile(profile, vaultTampered) {
    const tr = getTr();
    let gp = profile.gp;
    let rank = 'D';
    try {
      const rawPortal = globalThis.localStorage?.getItem('vaektor_arcade_save');
      if (rawPortal) {
        const parsed = JSON.parse(rawPortal);
        if (Number.isFinite(parsed?.gp)) gp = Math.max(gp, Math.round(parsed.gp));
        if (typeof parsed?.styleRank?.rank === 'string') rank = parsed.styleRank.rank;
      }
    } catch {}
    updateText('gpStat', `GP · ${gp}`);
    updateText('rankStat', `Rang · ${rank}`);
    for (const [id, key, labelKey] of [
      ['badgeGold', 'gold', 'badge.gold'],
      ['badgeSilver', 'silver', 'badge.silver'],
      ['badgeJade', 'jade', 'badge.jade'],
    ]) {
      const el = $(id);
      if (!el) continue;
      el.textContent = '◆';
      el.title = tr(labelKey);
      el.setAttribute('aria-label', tr(labelKey));
      el.classList.toggle('pill-locked', !profile.badges[key]);
    }
    const vaultEl = $('vaultStat');
    if (vaultEl) {
      vaultEl.textContent = vaultTampered ? tr('lab.vaultTampered') : tr('lab.vaultOk');
      vaultEl.classList.toggle('pill-vault-ok', !vaultTampered);
      vaultEl.classList.toggle('pill-vault-warn', vaultTampered);
    }
  }

  function applyTranslations(lang, profile, vaultTampered) {
    const tr = getTr();
    if (doc?.documentElement) doc.documentElement.lang = lang;
    const sel = $('langSelect');
    if (sel && sel.value !== lang) sel.value = lang;

    updateText('play4v4', tr('lobby.play4v4'));
    updateText('play1v1', '1v1');
    updateText('play2v2', '2v2');
    updateText('playCrypt', tr('lobby.playCrypt'));
    updateText('playPact', tr('lobby.playPact'));
    updateText('weeklyStart', tr('lobby.playWeekly'));
    updateText('ghostStart', tr('lobby.playGhost'));
    updateText('playOnline', tr('lobby.playOnline'));
    updateText('playHub', tr('lobby.exploreHub'));
    const labBtn = $('openLabBtn');
    if (labBtn) {
      labBtn.setAttribute('aria-label', tr('lobby.lab'));
      labBtn.title = tr('lobby.lab');
    }
    updateText('ftueBtn', tr('lobby.tutorial'));
    updateText('heroTitle', tr('app.title').replace(/^Ashen Veil\s*·\s*/i, ''));
    updateText('heroSub', tr('lobby.subtitleHint'));

    updateText('lblWeapon', tr('loadout.weapon'));
    updateText('lblArmor', tr('loadout.armor'));
    updateText('lblForm', tr('loadout.form'));
    updateText('lblSpell', tr('loadout.spell'));
    updateText('lblGuard', tr('loadout.guard'));

    updateText('lblSfxVol', tr('audio.sfx'));
    updateText('lblMusicVol', tr('audio.music'));
    updateText('lblHapticsOn', tr('audio.haptics'));
    updateText('lblSoundOn', tr('audio.sfx'));
    updateText('lblMusicOn', tr('audio.music'));

    updateText('attack', tr('hud.attack'));
    updateText('dash', tr('hud.dash'));
    updateText('coverAlly', tr('cmd.cover'));
    updateText('focusAlly', tr('cmd.focus'));
    updateText('retreatAlly', tr('cmd.retreat'));
    updateText('ftueSkip', tr('ftue.skip'));

    updateText('resPlayAgain', tr('post.rematch'));
    updateText('resOpenVkp1', tr('post.shareReplay'));
    updateText('resLobby', tr('post.lobby'));

    updateText('hostRoom', tr('net.host'));
    updateText('joinRoom', tr('net.join'));
    updateText('startRoom', tr('net.start'));
    updateText('leaveRoom', tr('net.leave'));
    updateText('roomInvite', tr('net.invite'));
    updateText('advancedSummary', tr('lab.title'));

    const pill = doc?.querySelector('[data-vaektor-portal-return="ashen-veil"]');
    if (pill) pill.textContent = tr('app.backArcade');

    renderProfile(profile, vaultTampered);
  }

  function showResults(info, formatClock) {
    const tr = getTr();
    updateText('resultsTitle', info.won ? tr('post.victory') : info.draw ? tr('post.draw') : tr('post.defeat'));
    updateText('resultsSubtitle', info.subtitle || '');
    updateText('resTime', formatClock(info.time || 0));
    updateText('resDeflections', String(info.deflections ?? 0));
    updateText('resIntercepts', String(info.intercepts ?? 0));
    updateText('resGp', `+${info.gp ?? 0}`);
    updateText('resMvp', info.mvp || '—');
    const holder = $('resultsBadges');
    if (holder) {
      holder.replaceChildren();
      for (const [key, cls] of [['gold', 'pill-gold'], ['silver', 'pill-silver'], ['jade', 'pill-jade']]) {
        if (!info.badges?.[key]) continue;
        const badge = doc.createElement('span');
        badge.className = `pill ${cls}`;
        badge.textContent = `◆ ${tr(`badge.${key}`)}`;
        holder.appendChild(badge);
      }
    }
    setView('results');
    const raf = globalThis.requestAnimationFrame;
    const calm = Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches || $('calmEffects')?.checked);
    if (raf && !calm) {
      const start = globalThis.performance?.now?.() ?? Date.now();
      const targets = [
        ['resDeflections', Number(info.deflections ?? 0), ''],
        ['resIntercepts', Number(info.intercepts ?? 0), ''],
        ['resGp', Number(info.gp ?? 0), '+'],
      ];
      const tick = (now) => {
        if (doc?.body?.dataset.view !== 'results') return;
        const p = Math.min(1, Math.max(0, (now - start) / 450));
        const e = 1 - (1 - p) ** 3;
        for (const [id, val, pre] of targets) updateText(id, `${pre}${Math.round(val * e)}`);
        if (p < 1) raf(tick);
      };
      raf(tick);
    }
  }

  function bindModalsAndArmory({ onOpenOptions, onOpenOnline } = {}) {
    $('openLabBtn').onclick = () => openModal('modalOptions', onOpenOptions);
    $('openOptionsMenu')?.addEventListener('click', () => openModal('modalOptions', onOpenOptions));
    $('openOnlineModal')?.addEventListener('click', () => { openModal('modalOnline'); onOpenOnline?.(); });
    $('openModesModal')?.addEventListener('click', () => openModal('modalModes'));
    $('openArmoryModal')?.addEventListener('click', () => openModal('modalArmory'));
    for (const el of doc?.querySelectorAll('[data-close-modal]') ?? []) el.addEventListener('click', closeAllModals);
    for (const btn of doc?.querySelectorAll('[data-opt-tab]') ?? []) btn.addEventListener('click', () => setOptionsTab(btn.dataset.optTab, onOpenOptions));
    for (const card of doc?.querySelectorAll('[data-armory-target][data-armory-value]') ?? []) {
      card.addEventListener('click', () => {
        const sel = $(card.dataset.armoryTarget);
        if (!sel || card.disabled) return;
        sel.value = card.dataset.armoryValue;
        sel.dispatchEvent(new Event('change'));
        syncArmoryCards();
      });
    }
    $('audioMenuBtn').onclick = () => {
      const pop = $('audioPopover');
      const next = pop.hidden;
      pop.hidden = !next;
      $('audioMenuBtn').setAttribute('aria-expanded', String(next));
    };
  }

  return {
    $,
    portal,
    updateText,
    setView,
    openModal,
    closeAllModals,
    isAnyModalOpen,
    setOptionsTab,
    syncArmoryCards,
    dockPortalButton,
    renderProfile,
    applyTranslations,
    showResults,
    bindModalsAndArmory,
  };
}
