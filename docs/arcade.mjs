// VÆKTOR Gold Saucer Arcade Hub — Zero-CDN Responsive ESM Controller
// Imports shared Portal & Audio contracts from ./engine/* (no inline handlers).

import {
  PORTAL_STORAGE_KEY,
  ARCADE_CATALOG,
  ARCADE_QUESTS,
  loadArcadeSave,
  saveArcadeSave,
  resetArcadeSave,
  recordGameEvent,
  claimArcadeQuest,
  verifyArcadeReceipt,
  buildPortalUrl,
} from './engine/portal-bridge.mjs';
import { createAudioMixer } from './engine/audio-mixer.mjs';
import { STYLE_RANKS, evalStyleRank } from './engine/rpg-systems.mjs';

const AUDIO_PREF_KEY = 'vaektor_arcade_audio_enabled';
const MAX_IMPORT_BYTES = 512 * 1024;
const RETURN_HREF = 'arcade.html';

const WINGS = Object.freeze([
  Object.freeze({
    id: 'hub',
    title: 'Hub & Action-RPG',
    eyebrow: 'Aile I · Citadelle Céleste',
    desc: 'Monde ouvert 220×220, donjons PBR, quêtes, invocations et évolution d’armes SE(3).',
  }),
  Object.freeze({
    id: 'arena',
    title: 'Colisée & Combats',
    eyebrow: 'Aile II · Arène du Chaos',
    desc: 'Tactique 4v4, duels 2.5D, boss colosses destructibles et voix neuronales JP.',
  }),
  Object.freeze({
    id: 'tavern',
    title: 'Jeux de Plateau & Taverne',
    eyebrow: 'Aile III · Salon Nocturne',
    desc: 'Cartes occultes, gestion de main, tactique narrative et ambiance de taverne multilingue.',
  }),
  Object.freeze({
    id: 'lab',
    title: 'Simulateurs & Labo SE(3)',
    eyebrow: 'Aile IV · Observatoire Silicium',
    desc: 'Moteurs Raw WebGL2 zéro-Three.js, cinématique inverse 96 joints, docking LEO et algèbre exacte.',
  }),
]);

// 12/12 verified local PNG thumbnails (0 external URLs, 0 broken 404 paths).
const MEDIA_MAP = Object.freeze({
  'secret-of-levier-ia': { type: 'img', src: 'assets/demo-secret-of-levier-ia.png', alt: 'Secret of Levier-IA Grand World Edition — Citadelle Céleste' },
  'goku-vs-biomech': { type: 'img', src: 'assets/demo-goku-vs-biomech.png', alt: 'Goku SSJ4 vs Bio-Mech 96J Colossus à Tokyo sous la pluie' },
  'naruto-vs-goku': { type: 'img', src: 'assets/demo-naruto-vs-goku.png', alt: 'Naruto vs Son Goku — duel 2.5D SSS Anime Cel' },
  'goku-ss4': { type: 'img', src: 'goku-ss4-preview.png', alt: 'Son Goku Super Saiyan 4 — Kamehameha ×10 Three.js' },
  'ashen-veil': { type: 'img', src: 'assets/demo-ashen-veil.png', alt: 'Ashen Veil — Arène 4v4 & Colisée tactique', fallback: 'ashen' },
  'neon-coven': { type: 'img', src: 'assets/demo-neon-coven.png', alt: 'Neon Coven — Deckbuilder occulte & gestion de main', fallback: 'neon' },
  'amber-vigil': { type: 'img', src: 'assets/demo-amber-vigil.png', alt: 'Amber Vigil — Taverne narrative & tactique multilingue', fallback: 'amber' },
  'vaektor-engine-lab': { type: 'img', src: 'assets/demo-engine-lab.png', alt: 'Laboratoire moteur natif 10 sous-systèmes WebGL2' },
  'raw-webgl2-arena': { type: 'img', src: 'assets/demo-raw-arena.png', alt: 'Arène Raw WebGL2 16K Hyper-Swarm PBR HDR' },
  'orbital-docking': { type: 'img', src: 'assets/demo-orbital.png', alt: 'Docking orbital LEO et inverse jacobienne 6×6' },
  'biomech-ik-s2': { type: 'img', src: 'assets/demo-biomech.png', alt: 'Studio cinématique inverse Bio-Mech 96 joints et élagage S2' },
  'se3-mitm-demo': { type: 'img', src: 'assets/demo-se3-mitm.png', alt: 'Laboratoire SE(3) MITM et Joyaux Algébriques exacts' },
});

const GDD_MAP = Object.freeze({
  'secret-of-levier-ia': 'gdd/01-secret-of-levier-ia.md',
  'neon-coven': 'gdd/02-neon-coven.md',
  'ashen-veil': 'gdd/03-ashen-veil.md',
  'amber-vigil': 'gdd/04-amber-vigil.md',
  'naruto-vs-goku': 'gdd/05-naruto-vs-goku.md',
  'goku-vs-biomech': 'gdd/06-goku-vs-biomech.md',
  'goku-ss4': 'gdd/07-goku-ss4.md',
  'raw-webgl2-arena': 'gdd/08-raw-webgl2-arena.md',
  'orbital-docking': 'gdd/09-orbital-docking.md',
  'biomech-ik-s2': 'gdd/10-biomech-ik-s2.md',
  'vaektor-engine-lab': 'gdd/11-vaektor-engine-lab.md',
  'se3-mitm-demo': 'gdd/12-se3-mitm-jewels-lab.md',
});

// Static, trusted SVG artwork kept as graceful error fallback only.
const EMBLEM_SVGS = Object.freeze({
  ashen: `<svg viewBox="0 0 120 120" aria-hidden="true">
    <defs>
      <linearGradient id="embAsh" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#ffd2be"/><stop offset="55%" stop-color="#ee6145"/><stop offset="100%" stop-color="#5d181e"/>
      </linearGradient>
    </defs>
    <circle cx="60" cy="60" r="46" fill="none" stroke="rgba(242,112,82,0.38)" stroke-width="1.5" stroke-dasharray="6 4"/>
    <circle cx="60" cy="60" r="32" fill="rgba(24,8,12,0.85)" stroke="url(#embAsh)" stroke-width="2"/>
    <circle cx="65" cy="54" r="24" fill="#180a10"/>
    <path d="M30 92 L88 28 L94 34 L36 98 Z" fill="url(#embAsh)"/>
    <path d="M90 92 L32 28 L26 34 L84 98 Z" fill="url(#embAsh)" opacity="0.88"/>
    <circle cx="60" cy="60" r="7" fill="#ffe1c9"/>
  </svg>`,
  neon: `<svg viewBox="0 0 120 120" aria-hidden="true">
    <defs>
      <linearGradient id="embNeon" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#f2d6ff"/><stop offset="50%" stop-color="#c878ff"/><stop offset="100%" stop-color="#40e0d0"/>
      </linearGradient>
    </defs>
    <rect x="34" y="18" width="52" height="84" rx="7" fill="rgba(18,12,38,0.86)" stroke="url(#embNeon)" stroke-width="2.2"/>
    <polygon points="60,30 80,68 40,68" fill="none" stroke="url(#embNeon)" stroke-width="2"/>
    <polygon points="60,90 80,52 40,52" fill="none" stroke="rgba(245,210,126,0.75)" stroke-width="1.4"/>
    <circle cx="60" cy="60" r="7" fill="#f5d27e"/>
    <circle cx="60" cy="60" r="14" fill="none" stroke="rgba(64,224,208,0.55)" stroke-width="1" stroke-dasharray="3 3"/>
  </svg>`,
  amber: `<svg viewBox="0 0 120 120" aria-hidden="true">
    <defs>
      <radialGradient id="embFlame" cx="50%" cy="55%" r="50%">
        <stop offset="0%" stop-color="#fff8d6"/><stop offset="48%" stop-color="#f7b946"/><stop offset="100%" stop-color="#8d4d0d" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <circle cx="60" cy="60" r="44" fill="url(#embFlame)" opacity="0.72"/>
    <path d="M60 16 L76 34 L72 82 L60 100 L48 82 L44 34 Z" fill="rgba(34,20,6,0.75)" stroke="#f5cb70" stroke-width="2.2"/>
    <path d="M40 34 H80 M44 82 H76 M60 10 V18 M60 100 V108" stroke="#f5cb70" stroke-width="2"/>
    <path d="M60 44 C69 55 68 69 60 76 C52 69 51 55 60 44 Z" fill="#ffe699"/>
    <circle cx="60" cy="64" r="4.5" fill="#fffaf0"/>
  </svg>`,
});

const state = {
  save: null,
  activeWing: 'all',
  search: '',
  filter: 'all',
  audioEnabled: true,
  lastGp: null,
  overlayGameId: null,
  overlayOpenerEl: null,
  drawerOpenerEl: null,
  justReset: false,
};

const dom = {};
let mixer = null;
let skyController = null;
let toastSeq = 0;

function q(id) {
  return document.getElementById(id);
}

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') node.className = String(v);
    else if (k === 'text') node.textContent = String(v);
    else if (k === 'dataset' && typeof v === 'object') {
      for (const [dk, dv] of Object.entries(v)) {
        if (dv !== undefined && dv !== null) node.dataset[dk] = String(dv);
      }
    } else if (k === 'style' && typeof v === 'object') {
      Object.assign(node.style, v);
    } else if (v === true) {
      node.setAttribute(k, '');
    } else {
      node.setAttribute(k, String(v));
    }
  }
  const list = Array.isArray(children) ? children : [children];
  for (const child of list) {
    if (child === undefined || child === null || child === false) continue;
    node.appendChild(typeof child === 'string' || typeof child === 'number' ? document.createTextNode(String(child)) : child);
  }
  return node;
}

function formatNum(n) {
  const val = Number(n) || 0;
  return new Intl.NumberFormat('fr-FR').format(Math.round(val));
}

function safeHref(href, gameId) {
  try {
    return buildPortalUrl(href, { portal: gameId, returnUrl: RETURN_HREF });
  } catch {
    return '#';
  }
}

function getGameStat(save, gameId) {
  const bucket = save?.games?.[gameId] || {};
  return {
    plays: Number(bucket.plays ?? 0) || 0,
    wins: Number(bucket.wins ?? 0) || 0,
    bestScore: Number(bucket.bestScore ?? 0) || 0,
    gpEarned: Number(bucket.totalGp ?? 0) || 0,
    bossesDefeated: Number(bucket.bossesDefeated ?? 0) || 0,
    lastPlayedAt: bucket.lastPlayedAt || null,
  };
}

function computeTotals(save) {
  const catalog = Array.isArray(ARCADE_CATALOG) ? ARCADE_CATALOG : [];
  const plays = Number(save?.totalPlays ?? 0) || 0;
  const wins = Number(save?.totalWins ?? 0) || 0;
  const visited = Array.isArray(save?.visitedGames) ? save.visitedGames : [];
  const discovered = catalog.filter((item) => {
    const s = getGameStat(save, item.id);
    return visited.includes(item.id) || s.plays > 0 || s.wins > 0 || s.bestScore > 0;
  }).length;
  return { plays, wins, discovered, totalGames: catalog.length };
}

function getStyleInfo(save) {
  const score = Number(save?.styleScore ?? 0) || 0;
  if (save?.styleRank && typeof save.styleRank === 'object' && typeof save.styleRank.rank === 'string') {
    return evalStyleRank(score);
  }
  return evalStyleRank(score);
}

function getQuestRows(save) {
  const defs = Array.isArray(ARCADE_QUESTS) ? ARCADE_QUESTS : [];
  const qState = save?.quests || {};
  const progressMap = qState.sideProgress || {};
  const claimedList = Array.isArray(qState.claimed) ? qState.claimed : [];

  return defs.map((quest) => {
    const need = Math.max(1, Number(quest.need ?? 1) || 1);
    const rawProg = Number(progressMap[quest.id] ?? 0) || 0;
    const progress = Math.min(need, Math.max(0, rawProg));
    const claimed = claimedList.includes(quest.id);
    const complete = claimed || progress >= need;
    const claimable = !claimed && progress >= need;
    const rewardGp = Number(quest.rewardGp ?? quest.rewardGold ?? 0) || 0;
    const pct = Math.round((progress / need) * 100);
    return { quest, need, progress, pct, claimed, complete, claimable, rewardGp };
  });
}

function getReceiptHash(save) {
  return String(save?.receipt?.receiptSha256 || '');
}

function getReceiptStatus(save) {
  if (!save) return { mode: 'reset', label: 'Reset', hash: '', ok: true };
  const hash = getReceiptHash(save);
  if (!hash) {
    return { mode: 'reset', label: 'Reset', hash: '', ok: false };
  }
  try {
    const res = verifyArcadeReceipt(save);
    if (res && res.ok) {
      if (state.justReset && (Number(save.totalPlays) || 0) === 0 && (Number(save.gp) || 0) === 0) {
        return { mode: 'reset', label: 'Reset', hash, expected: res.expected || hash, actual: res.actual || hash, ok: true };
      }
      return { mode: 'verified', label: 'Verified', hash, expected: res.expected || hash, actual: res.actual || hash, ok: true };
    }
    return { mode: 'tampered', label: 'Tampered', hash, expected: res?.expected || '', actual: res?.actual || hash, ok: false };
  } catch {
    return { mode: 'tampered', label: 'Unverified', hash, ok: false };
  }
}

/* ===========================
   AUDIO MIXER (ZERO-DEP)
   =========================== */
function initAudio() {
  try {
    const savedPref = localStorage.getItem(AUDIO_PREF_KEY);
    if (savedPref === '0') state.audioEnabled = false;
  } catch {
    // storage unavailable
  }
  try {
    mixer = createAudioMixer({ muted: !state.audioEnabled, fx: 0.55, music: 0.35, voice: 'off' });
  } catch {
    mixer = null;
  }
  syncAudioUi();
}

function syncAudioUi() {
  dom.audioToggleBtn.setAttribute('aria-pressed', state.audioEnabled ? 'true' : 'false');
  dom.audioToggleBtn.classList.toggle('active', state.audioEnabled);
  dom.audioIcon.textContent = state.audioEnabled ? '♪' : '✕';
  dom.audioLabel.textContent = state.audioEnabled ? 'ON' : 'OFF';
}

function playUiSfx(kind) {
  if (!state.audioEnabled || !mixer) return;
  try {
    mixer.unlock();
    switch (kind) {
      case 'wing':
        mixer.playCue('hover');
        break;
      case 'open':
        mixer.playCue('portal');
        break;
      case 'close':
        mixer.playTone({ freq: 480, endFreq: 260, duration: 0.11, type: 'sine', volume: 0.14 });
        break;
      case 'gp':
        mixer.playCue('token');
        break;
      case 'claim':
        mixer.playCue('fanfare');
        break;
      case 'error':
        mixer.playCue('error');
        break;
      default:
        mixer.playCue('click');
    }
  } catch {
    // ignore browser autoplay restriction until gesture
  }
}

function toggleAudio() {
  state.audioEnabled = !state.audioEnabled;
  try {
    localStorage.setItem(AUDIO_PREF_KEY, state.audioEnabled ? '1' : '0');
  } catch {
    // ignore
  }
  if (mixer) {
    try {
      mixer.setMuted(!state.audioEnabled);
      if (state.audioEnabled) mixer.unlock();
    } catch {
      // ignore
    }
  }
  syncAudioUi();
  if (state.audioEnabled) playUiSfx('wing');
  toast(state.audioEnabled ? 'Audio activé (mixeur procédural)' : 'Audio coupé', 'ok');
}

/* ===========================
   TOASTS
   =========================== */
function toast(message, kind = 'info') {
  const id = `toast-${++toastSeq}`;
  const node = el('div', { id, class: `toast ${kind === 'info' ? '' : kind}`, role: 'status', text: message });
  dom.toastStack.appendChild(node);
  while (dom.toastStack.children.length > 4) {
    dom.toastStack.firstElementChild.remove();
  }
  setTimeout(() => {
    node.style.opacity = '0';
    node.style.transform = 'translateY(8px)';
    node.style.transition = 'opacity 0.25s, transform 0.25s';
    setTimeout(() => node.remove(), 260);
  }, 3200);
}

/* ===========================
   RENDERING
   =========================== */
function renderRankLadder(styleInfo) {
  dom.rankLadder.replaceChildren();
  STYLE_RANKS.forEach((rank, idx) => {
    const cls = ['ladder-step'];
    if (idx < styleInfo.index) cls.push('reached');
    if (idx === styleInfo.index) cls.push('current');
    dom.rankLadder.appendChild(el('div', { class: cls.join(' '), role: 'listitem', text: rank }));
  });
  const pct = Math.round(styleInfo.progress * 100);
  dom.rankMeterFill.style.width = `${pct}%`;
  const nextText = styleInfo.nextThreshold === null ? 'MAX' : `${styleInfo.nextThreshold} pts`;
  dom.styleScoreLabel.textContent = `${formatNum(styleInfo.score)} / ${nextText} · ${styleInfo.rank}`;
}

function renderPassport() {
  const gp = Number(state.save?.gp ?? 0) || 0;
  dom.gpValue.textContent = formatNum(gp);
  if (state.lastGp !== null && gp > state.lastGp) {
    dom.gpPill.classList.remove('pulse');
    void dom.gpPill.offsetWidth;
    dom.gpPill.classList.add('pulse');
  }
  state.lastGp = gp;

  const styleInfo = getStyleInfo(state.save);
  dom.rankBadge.textContent = styleInfo.rank;
  dom.rankBadge.dataset.rank = styleInfo.rank;
  renderRankLadder(styleInfo);

  const totals = computeTotals(state.save);
  dom.statPlays.textContent = formatNum(totals.plays);
  dom.statDiscovered.textContent = `${totals.discovered}/${totals.totalGames}`;
  dom.statWins.textContent = formatNum(totals.wins);

  const questRows = getQuestRows(state.save);
  const completedCount = questRows.filter((r) => r.complete).length;
  const claimableCount = questRows.filter((r) => r.claimable).length;
  dom.questsCount.textContent = `${completedCount}/${questRows.length}`;
  if (claimableCount > 0) {
    dom.claimPip.hidden = false;
    dom.claimPip.textContent = String(claimableCount);
  } else {
    dom.claimPip.hidden = true;
  }

  const r = getReceiptStatus(state.save);
  dom.receiptPill.className = `pill-btn receipt-pill ${r.mode}`;
  dom.receiptLabel.textContent = r.label;
  dom.receiptPill.title = r.hash
    ? `SHA-256 ${r.label} — ${r.hash}`
    : 'Aucun reçu signé (session neuve ou réinitialisée)';
  dom.vaultHash.textContent = r.hash
    ? `receipt_sha256: ${r.hash} (${r.label.toUpperCase()})`
    : 'receipt_sha256: aucune entrée enregistrée (état Reset)';
}

function renderWingTabs() {
  dom.wingTabs.replaceChildren();
  const catalog = Array.isArray(ARCADE_CATALOG) ? ARCADE_CATALOG : [];
  const allTab = el(
    'button',
    {
      class: `wing-tab${state.activeWing === 'all' ? ' active' : ''}`,
      type: 'button',
      role: 'tab',
      'aria-selected': state.activeWing === 'all' ? 'true' : 'false',
      dataset: { wing: 'all' },
    },
    [
      el('span', { class: 'wing-dot', 'aria-hidden': 'true' }),
      el('span', { text: 'Toutes' }),
      el('span', { class: 'wing-count', text: `(${catalog.length})` }),
    ]
  );
  dom.wingTabs.appendChild(allTab);

  for (const w of WINGS) {
    const count = catalog.filter((item) => item.wing === w.id).length;
    const tab = el(
      'button',
      {
        class: `wing-tab${state.activeWing === w.id ? ' active' : ''}`,
        type: 'button',
        role: 'tab',
        'aria-selected': state.activeWing === w.id ? 'true' : 'false',
        dataset: { wing: w.id },
      },
      [
        el('span', { class: 'wing-dot', 'aria-hidden': 'true' }),
        el('span', { text: w.title }),
        el('span', { class: 'wing-count', text: `(${count})` }),
      ]
    );
    dom.wingTabs.appendChild(tab);
  }
}

function createEmblemNode(variant, label) {
  const wrap = el('div', { class: `emblem-cover emblem-${variant}` });
  wrap.innerHTML = EMBLEM_SVGS[variant] || EMBLEM_SVGS.amber;
  wrap.appendChild(el('span', { class: 'emblem-caption', text: label }));
  return wrap;
}

function createCardMedia(item) {
  const mediaSpec = MEDIA_MAP[item.id];
  const stat = getGameStat(state.save, item.id);
  const media = el('div', { class: 'card-media' });

  if (mediaSpec?.type === 'img') {
    const img = el('img', {
      src: mediaSpec.src,
      alt: mediaSpec.alt || item.title,
      loading: item.featured ? 'eager' : 'lazy',
      decoding: 'async',
    });
    img.addEventListener('error', () => {
      const fb = mediaSpec.fallback || (item.wing === 'arena' ? 'ashen' : item.wing === 'tavern' ? 'neon' : 'amber');
      img.replaceWith(createEmblemNode(fb, item.title));
    }, { once: true });
    media.appendChild(img);
  } else {
    media.appendChild(createEmblemNode(mediaSpec?.variant || 'amber', mediaSpec?.label || item.title));
  }

  const rightChip = stat.wins > 0
    ? el('span', { class: 'status-chip', text: `${stat.wins} WIN${stat.wins > 1 ? 'S' : ''}` })
    : stat.plays > 0
      ? el('span', { class: 'status-chip', text: 'PLAYED' })
      : el('span', { class: 'status-chip gp', text: `+${item.rewardGp || 0} GP` });

  media.appendChild(
    el('div', { class: 'card-badges' }, [
      el('span', { class: 'badge-chip', text: item.badge || item.wing.toUpperCase() }),
      rightChip,
    ])
  );
  return media;
}

function createGameCard(item, idx) {
  const stat = getGameStat(state.save, item.id);
  const playUrl = safeHref(item.href, item.id);
  const gddHref = GDD_MAP[item.id] || 'gdd/README.md';
  const tags = Array.isArray(item.tags) ? item.tags.slice(0, 4) : [];

  const fullLink = el('a', {
    class: 'card-btn primary',
    href: playUrl,
    dataset: { action: 'launch', gameId: item.id },
    text: 'Play Full Page ↗',
  });

  const overlayBtn = el('button', {
    class: 'card-btn overlay',
    type: 'button',
    dataset: { action: 'overlay', gameId: item.id },
    text: 'Overlay',
  });

  const gddLink = el('a', {
    class: 'card-btn gdd',
    href: gddHref,
    title: `Ouvrir le Game Design Document de ${item.title}`,
    text: 'GDD ↗',
  });

  const card = el(
    'article',
    {
      class: `game-card${item.featured ? ' featured' : ''}`,
      style: { '--i': String(idx) },
      dataset: { gameId: item.id, wing: item.wing },
    },
    [
      createCardMedia(item),
      el('div', { class: 'card-body' }, [
        el('div', { class: 'card-title-row' }, [
          el('div', {}, [
            el('h3', { class: 'card-title', text: item.title }),
            item.subtitle ? el('div', { class: 'card-subtitle', text: item.subtitle }) : null,
          ]),
        ]),
        el('p', { class: 'card-desc', text: item.description || '' }),
        tags.length
          ? el('div', { class: 'tag-row' }, tags.map((t) => el('span', { class: 'tag-chip', text: t })))
          : null,
        el('div', { class: 'card-telemetry' }, [
          el('div', {}, [
            el('div', { class: 'tel-k', text: 'Parties' }),
            el('div', { class: 'tel-v', text: formatNum(stat.plays) }),
          ]),
          el('div', {}, [
            el('div', { class: 'tel-k', text: 'Record' }),
            el('div', { class: 'tel-v', text: stat.bestScore > 0 ? formatNum(stat.bestScore) : '—' }),
          ]),
          el('div', {}, [
            el('div', { class: 'tel-k', text: 'Récompense' }),
            el('div', { class: 'tel-v gp', text: stat.gpEarned > 0 ? `${formatNum(stat.gpEarned)} GP` : `+${formatNum(item.rewardGp || 0)} GP` }),
          ]),
        ]),
        el('div', { class: 'card-actions' }, [fullLink, overlayBtn, gddLink]),
      ]),
    ]
  );

  return card;
}

function matchesFilters(item) {
  if (state.activeWing !== 'all' && item.wing !== state.activeWing) return false;
  const stat = getGameStat(state.save, item.id);
  if (state.filter === 'featured' && !item.featured) return false;
  if (state.filter === 'played' && stat.plays === 0) return false;
  if (state.filter === 'unplayed' && stat.plays > 0) return false;

  const qText = state.search.trim().toLowerCase();
  if (!qText) return true;
  const haystack = [
    item.id,
    item.title,
    item.subtitle,
    item.badge,
    item.description,
    ...(Array.isArray(item.tags) ? item.tags : []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return haystack.includes(qText);
}

function renderWings() {
  dom.wingsContainer.replaceChildren();
  const catalog = Array.isArray(ARCADE_CATALOG) ? ARCADE_CATALOG : [];
  let visibleTotal = 0;

  for (const wing of WINGS) {
    const items = catalog.filter((item) => item.wing === wing.id && matchesFilters(item));
    if (items.length === 0) continue;
    visibleTotal += items.length;

    const singleFeatured = items.length === 1 && Boolean(items[0].featured);
    const section = el('section', { class: 'wing-section', dataset: { wing: wing.id }, 'aria-labelledby': `wing-${wing.id}` }, [
      el('div', { class: 'wing-head' }, [
        el('div', { class: 'wing-title-wrap' }, [
          el('span', { class: 'wing-eyebrow', text: wing.eyebrow }),
          el('h2', { id: `wing-${wing.id}`, class: 'wing-title', text: wing.title }),
          el('p', { class: 'wing-desc', text: wing.desc }),
        ]),
        el('span', { class: 'wing-meta-badge', text: `${items.length} attraction${items.length > 1 ? 's' : ''}` }),
      ]),
      el(
        'div',
        { class: `card-grid${singleFeatured ? ' single-featured' : ''}` },
        items.map((item, idx) => createGameCard(item, idx))
      ),
    ]);
    dom.wingsContainer.appendChild(section);
  }

  if (visibleTotal === 0) {
    dom.wingsContainer.appendChild(
      el('div', { class: 'empty-state' }, [
        el('p', { text: 'Aucune attraction ne correspond à ce filtre.' }),
        el('button', {
          class: 'btn-ghost',
          type: 'button',
          dataset: { action: 'clear-filters' },
          text: 'Réinitialiser les filtres',
        }),
      ])
    );
  }
}

function renderQuests() {
  const rows = getQuestRows(state.save);
  dom.questsList.replaceChildren();

  let completed = 0;
  let potentialGp = 0;
  for (const r of rows) {
    if (r.complete) completed++;
    if (r.claimable) potentialGp += r.rewardGp;

    const statusNode = r.claimed
      ? el('span', { style: { color: 'var(--ok)', fontWeight: '700' }, text: 'Réclamée ✓' })
      : r.claimable
        ? el('button', {
            class: 'btn-brass',
            type: 'button',
            style: { height: '30px', padding: '0 0.72rem', fontSize: '0.64rem' },
            dataset: { action: 'claim-quest', questId: r.quest.id },
            text: `Réclamer +${formatNum(r.rewardGp)} GP`,
          })
        : el('span', { text: `${r.progress} / ${r.need}` });

    const card = el(
      'article',
      { class: `quest-card${r.claimable ? ' ready' : ''}${r.claimed ? ' claimed' : ''}` },
      [
        el('div', { class: 'quest-top' }, [
          el('h3', { class: 'quest-name', text: r.quest.title || r.quest.id }),
          el('span', { class: 'quest-reward', text: `+${formatNum(r.rewardGp)} GP` }),
        ]),
        r.quest.description ? el('p', { class: 'quest-desc', text: r.quest.description }) : null,
        el('div', { class: 'meter-track', 'aria-hidden': 'true' }, [
          el('div', { class: 'meter-fill', style: { width: `${r.pct}%` } }),
        ]),
        el('div', { class: 'quest-foot' }, [
          el('span', { text: `${r.pct}% · ${String(r.quest.badge || 'QUEST').toUpperCase()}` }),
          statusNode,
        ]),
      ]
    );
    dom.questsList.appendChild(card);
  }

  dom.drawerSummary.textContent = `${completed} / ${rows.length} complétées`;
  dom.drawerPotentialGp.textContent = potentialGp > 0 ? `+${formatNum(potentialGp)} GP à réclamer` : 'Tout est à jour';
}

function renderAll() {
  renderPassport();
  renderWingTabs();
  renderWings();
  renderQuests();
}

/* ===========================
   SAVE MUTATIONS & ACTIONS
   =========================== */
function refreshSave() {
  try {
    state.save = loadArcadeSave();
  } catch {
    state.save = null;
  }
  renderAll();
}

function emitLaunchEvent(gameId) {
  try {
    state.justReset = false;
    const res = recordGameEvent(gameId, { type: 'launch', label: 'Launched from Gold Saucer' });
    state.save = res?.save || loadArcadeSave();
    renderPassport();
    renderWings();
    renderQuests();
  } catch {
    // non-blocking
  }
}

function claimQuest(questId) {
  try {
    const res = claimArcadeQuest(questId);
    if (!res?.ok) {
      playUiSfx('error');
      toast('Quête non réclamable pour le moment.', 'warn');
      return;
    }
    state.justReset = false;
    state.save = res.save;
    playUiSfx('claim');
    toast(`Quête réclamée : +${formatNum(res.reward?.gp ?? 0)} GP`, 'ok');
    renderAll();
  } catch {
    playUiSfx('error');
    toast('Échec lors de la réclamation.', 'bad');
  }
}

function openDrawer(opener) {
  state.drawerOpenerEl = opener || document.activeElement;
  renderQuests();
  dom.drawerScrim.classList.add('open');
  dom.questsDrawer.classList.add('open');
  dom.questsDrawer.setAttribute('aria-hidden', 'false');
  dom.questsBtn.setAttribute('aria-expanded', 'true');
  document.body.classList.add('modal-open');
  playUiSfx('open');
  setTimeout(() => dom.questsCloseBtn.focus(), 40);
}

function closeDrawer() {
  if (!dom.questsDrawer.classList.contains('open')) return;
  dom.drawerScrim.classList.remove('open');
  dom.questsDrawer.classList.remove('open');
  dom.questsDrawer.setAttribute('aria-hidden', 'true');
  dom.questsBtn.setAttribute('aria-expanded', 'false');
  if (dom.overlayModal.hidden) document.body.classList.remove('modal-open');
  playUiSfx('close');
  state.drawerOpenerEl?.focus?.();
}

function openOverlay(gameId, opener) {
  const item = (Array.isArray(ARCADE_CATALOG) ? ARCADE_CATALOG : []).find((g) => g.id === gameId);
  if (!item) return;

  const url = safeHref(item.href, item.id);
  if (!url || url === '#') {
    toast('URL de jeu invalide ou refusée.', 'bad');
    return;
  }

  emitLaunchEvent(item.id);
  state.overlayGameId = item.id;
  state.overlayOpenerEl = opener || document.activeElement;

  dom.overlayTitle.textContent = item.title;
  dom.overlayStatus.textContent = 'Canal portail prêt';
  dom.overlayPopout.href = url;
  dom.overlayFrame.title = item.title;
  dom.overlayFrame.src = url;
  dom.overlayModal.hidden = false;
  document.body.classList.add('modal-open');
  skyController?.setPaused(true);
  playUiSfx('open');
  setTimeout(() => dom.overlayCloseBtn.focus(), 40);
}

function closeOverlay() {
  if (dom.overlayModal.hidden) return;
  dom.overlayModal.hidden = true;
  dom.overlayFrame.src = 'about:blank';
  state.overlayGameId = null;
  if (!dom.questsDrawer.classList.contains('open')) document.body.classList.remove('modal-open');
  skyController?.setPaused(false);
  playUiSfx('close');
  refreshSave();
  state.overlayOpenerEl?.focus?.();
}

function handlePortalMessage(ev) {
  if (ev.origin !== window.location.origin) return;
  const msg = ev.data;
  if (!msg || typeof msg !== 'object' || msg.source !== 'vaektor-portal') return;
  if (typeof msg.gameId !== 'string' || !msg.gameId) return;
  if (!dom.overlayModal.hidden && dom.overlayFrame.contentWindow && ev.source !== dom.overlayFrame.contentWindow) {
    return;
  }

  const eventObj = msg.event && typeof msg.event === 'object' ? msg.event : { type: String(msg.event || 'ping') };
  const eventType = String(eventObj.type || 'play').trim().toLowerCase();
  const label = eventObj.label || eventType;
  if (!dom.overlayModal.hidden) {
    dom.overlayStatus.textContent = `Reçu : ${label}`;
  }

  state.justReset = false;
  try {
    // Deduplicate against same-origin pill.emit(), which already persists via recordGameEvent()
    const latest = loadArcadeSave();
    const msgTs = Number(msg.timestamp) || Date.now();
    const matchedEntry = Array.isArray(latest?.history)
      ? latest.history.findLast((h) => {
          if (!h || h.gameId !== msg.gameId || h.type !== eventType) return false;
          const atMs = Date.parse(h.at || '');
          return Number.isFinite(atMs) && Math.abs(msgTs - atMs) < 1500;
        })
      : null;

    if (matchedEntry) {
      state.save = latest;
      renderAll();
      const gpGain = Number(matchedEntry.gpDelta ?? eventObj.gp ?? 0) || 0;
      if (gpGain > 0 || eventObj.won) {
        playUiSfx('gp');
        toast(`${msg.gameId} · ${eventObj.won ? 'Victoire ! ' : ''}${gpGain > 0 ? `+${formatNum(gpGain)} GP` : label}`, 'ok');
      }
      return;
    }

    const res = recordGameEvent(msg.gameId, eventObj);
    state.save = res?.save || loadArcadeSave();
    renderAll();
    const gpGain = Number(res?.gpDelta ?? eventObj.gp ?? 0) || 0;
    if (gpGain > 0 || eventObj.won || (res?.newlyReady?.length || 0) > 0) {
      playUiSfx(res?.newlyReady?.length ? 'claim' : 'gp');
      toast(`${msg.gameId} · ${eventObj.won ? 'Victoire ! ' : ''}${gpGain > 0 ? `+${formatNum(gpGain)} GP` : label}`, 'ok');
    }
  } catch {
    refreshSave();
  }
}

function exportSave() {
  try {
    const payload = JSON.stringify(state.save || loadArcadeSave(), null, 2);
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: 'vaektor-arcade-save.json' });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    playUiSfx('gp');
    toast('Sauvegarde exportée (vaektor-arcade-save.json)', 'ok');
  } catch {
    toast('Échec de l’export JSON.', 'bad');
  }
}

async function importSaveFile(file) {
  if (!file) return;
  if (file.size > MAX_IMPORT_BYTES) {
    toast('Fichier trop volumineux (> 512 Ko).', 'bad');
    return;
  }
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('INVALID_SHAPE');
    }
    const hadHash = Boolean(parsed?.receipt?.receiptSha256);
    let preVerifyOk = false;
    if (hadHash) {
      try {
        preVerifyOk = Boolean(verifyArcadeReceipt(parsed).ok);
      } catch {
        preVerifyOk = false;
      }
    }
    state.justReset = false;
    saveArcadeSave(parsed);
    state.save = loadArcadeSave();
    renderAll();
    if (preVerifyOk) {
      playUiSfx('claim');
      toast('Sauvegarde importée · SHA-256 Verified ✓', 'ok');
    } else if (hadHash) {
      playUiSfx('error');
      toast('Sauvegarde importée · Signature modifiée (re-signée localement)', 'warn');
    } else {
      toast('Sauvegarde importée (signée localement).', 'warn');
    }
  } catch {
    playUiSfx('error');
    toast('JSON invalide — import annulé.', 'bad');
  } finally {
    dom.importFileInput.value = '';
  }
}

function performReset() {
  try {
    resetArcadeSave();
  } catch {
    try {
      localStorage.removeItem(PORTAL_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  dom.resetConfirmWrap.hidden = true;
  dom.resetRequestBtn.hidden = false;
  state.justReset = true;
  state.lastGp = 0;
  refreshSave();
  playUiSfx('close');
  toast('Passeport réinitialisé localement.', 'warn');
}

/* ===========================
   STARFIELD & HORIZON CANVAS
   =========================== */
function initSkyCanvas(canvas) {
  if (!canvas) return { setPaused() {} };
  const ctx = canvas.getContext('2d');
  if (!ctx) return { setPaused() {} };

  const reducedMq = window.matchMedia('(prefers-reduced-motion: reduce)');
  let paused = false;
  let rafId = 0;
  let w = 0;
  let h = 0;
  let t = 0;

  const stars = Array.from({ length: 130 }, (_, i) => {
    const seed = (i * 9301 + 49297) % 233280;
    const r1 = seed / 233280;
    const r2 = ((seed * 7 + 131) % 233280) / 233280;
    const r3 = ((seed * 13 + 79) % 233280) / 233280;
    return {
      x: r1,
      y: r2 * 0.85,
      r: 0.55 + r3 * 1.45,
      phase: r1 * Math.PI * 2,
      speed: 0.5 + r3 * 1.4,
      warm: i % 5 === 0,
    };
  });

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.max(1, Math.floor(w * dpr));
    canvas.height = Math.max(1, Math.floor(h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(0);
  }

  function draw(dt) {
    t += dt;
    ctx.clearRect(0, 0, w, h);

    // Subtle rotating astrolabe brass arcs
    const cx = w * 0.82;
    const cy = h * 0.14;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t * 0.015);
    ctx.strokeStyle = 'rgba(229, 188, 99, 0.08)';
    ctx.lineWidth = 1;
    for (const radius of [120, 210, 320]) {
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Perspective observatory grid at lower horizon
    const horizon = h * 0.72;
    ctx.save();
    ctx.strokeStyle = 'rgba(217, 164, 65, 0.07)';
    ctx.lineWidth = 1;
    const scroll = (t * 14) % 44;
    for (let i = 0; i < 8; i++) {
      const p = (i * 44 + scroll) / 352;
      const y = horizon + p * p * (h - horizon + 40);
      ctx.globalAlpha = Math.max(0, 0.45 * p);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.28;
    const vanishX = w * 0.5;
    for (let j = -7; j <= 7; j++) {
      ctx.beginPath();
      ctx.moveTo(vanishX + j * 18, horizon);
      ctx.lineTo(vanishX + j * (w * 0.16), h + 10);
      ctx.stroke();
    }
    ctx.restore();

    // Twinkling starfield
    for (const s of stars) {
      const twinkle = reducedMq.matches ? 0.65 : 0.35 + 0.65 * Math.sin(t * s.speed + s.phase);
      ctx.globalAlpha = 0.22 + twinkle * 0.62;
      ctx.fillStyle = s.warm ? '#f7d88b' : '#dfe7ff';
      ctx.beginPath();
      ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  let last = performance.now();
  function loop(now) {
    if (paused || document.hidden || reducedMq.matches) {
      rafId = 0;
      return;
    }
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    draw(dt);
    rafId = requestAnimationFrame(loop);
  }

  function start() {
    if (rafId || paused || document.hidden || reducedMq.matches) return;
    last = performance.now();
    rafId = requestAnimationFrame(loop);
  }

  resize();
  start();

  window.addEventListener('resize', resize, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    } else {
      start();
    }
  });
  reducedMq.addEventListener?.('change', () => {
    if (reducedMq.matches && rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
      draw(0);
    } else {
      start();
    }
  });

  return {
    setPaused(next) {
      paused = Boolean(next);
      if (paused && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (!paused) {
        start();
      }
    },
  };
}

/* ===========================
   EVENT WIRING & BOOT
   =========================== */
function bindEvents() {
  dom.audioToggleBtn.addEventListener('click', toggleAudio);

  dom.questsBtn.addEventListener('click', () => openDrawer(dom.questsBtn));
  dom.heroQuestsBtn.addEventListener('click', () => openDrawer(dom.heroQuestsBtn));
  dom.questsCloseBtn.addEventListener('click', closeDrawer);
  dom.drawerScrim.addEventListener('click', closeDrawer);

  dom.receiptPill.addEventListener('click', () => {
    const r = getReceiptStatus(state.save);
    playUiSfx('tap');
    if (r.mode === 'verified') toast('Intégrité SHA-256 confirmée ✓', 'ok');
    else if (r.mode === 'reset') toast('Session neuve / réinitialisée (aucune signature requise).', 'warn');
    else toast('Alerte : signature SHA-256 invalide (données modifiées).', 'bad');
  });

  dom.wingTabs.addEventListener('click', (ev) => {
    const btn = ev.target.closest('.wing-tab');
    if (!btn) return;
    state.activeWing = btn.dataset.wing || 'all';
    playUiSfx('wing');
    renderWingTabs();
    renderWings();
  });

  dom.searchInput.addEventListener('input', () => {
    state.search = dom.searchInput.value;
    renderWings();
  });

  dom.filterSelect.addEventListener('change', () => {
    state.filter = dom.filterSelect.value;
    playUiSfx('tap');
    renderWings();
  });

  dom.wingsContainer.addEventListener('click', (ev) => {
    const overlayBtn = ev.target.closest('[data-action="overlay"]');
    if (overlayBtn) {
      openOverlay(overlayBtn.dataset.gameId, overlayBtn);
      return;
    }
    const launchLink = ev.target.closest('[data-action="launch"]');
    if (launchLink) {
      emitLaunchEvent(launchLink.dataset.gameId);
      return;
    }
    const clearBtn = ev.target.closest('[data-action="clear-filters"]');
    if (clearBtn) {
      state.activeWing = 'all';
      state.search = '';
      state.filter = 'all';
      dom.searchInput.value = '';
      dom.filterSelect.value = 'all';
      playUiSfx('tap');
      renderWingTabs();
      renderWings();
    }
  });

  dom.questsList.addEventListener('click', (ev) => {
    const claimBtn = ev.target.closest('[data-action="claim-quest"]');
    if (!claimBtn) return;
    claimQuest(claimBtn.dataset.questId);
  });

  dom.overlayCloseBtn.addEventListener('click', closeOverlay);

  dom.featuredCta.addEventListener('click', () => {
    const featured = (Array.isArray(ARCADE_CATALOG) ? ARCADE_CATALOG : []).find((g) => g.featured) || ARCADE_CATALOG?.[0];
    if (featured) emitLaunchEvent(featured.id);
  });

  dom.exportSaveBtn.addEventListener('click', exportSave);
  dom.importSaveBtn.addEventListener('click', () => dom.importFileInput.click());
  dom.importFileInput.addEventListener('change', () => importSaveFile(dom.importFileInput.files?.[0]));

  dom.resetRequestBtn.addEventListener('click', () => {
    dom.resetRequestBtn.hidden = true;
    dom.resetConfirmWrap.hidden = false;
    playUiSfx('tap');
  });
  dom.resetCancelBtn.addEventListener('click', () => {
    dom.resetConfirmWrap.hidden = true;
    dom.resetRequestBtn.hidden = false;
  });
  dom.resetConfirmBtn.addEventListener('click', performReset);

  window.addEventListener('message', handlePortalMessage);
  window.addEventListener('storage', (ev) => {
    if (ev.key === PORTAL_STORAGE_KEY || ev.key === null) refreshSave();
  });

  window.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    if (!dom.overlayModal.hidden) closeOverlay();
    else if (dom.questsDrawer.classList.contains('open')) closeDrawer();
  });
}

function boot() {
  for (const id of [
    'skyCanvas', 'gpPill', 'gpValue', 'rankBadge', 'questsBtn', 'questsCount', 'claimPip',
    'receiptPill', 'receiptLabel', 'audioToggleBtn', 'audioIcon', 'audioLabel', 'featuredCta',
    'heroQuestsBtn', 'styleScoreLabel', 'rankLadder', 'rankMeterFill', 'statPlays',
    'statDiscovered', 'statWins', 'wingTabs', 'searchInput', 'filterSelect', 'wingsContainer',
    'vaultHash', 'exportSaveBtn', 'importSaveBtn', 'importFileInput', 'resetRequestBtn',
    'resetConfirmWrap', 'resetConfirmBtn', 'resetCancelBtn', 'drawerScrim', 'questsDrawer',
    'questsCloseBtn', 'questsList', 'drawerSummary', 'drawerPotentialGp', 'overlayModal',
    'overlayTitle', 'overlayStatus', 'overlayPopout', 'overlayCloseBtn', 'overlayFrame', 'toastStack',
  ]) {
    dom[id] = q(id);
  }

  // Update featured CTA URL through portal sanitizer
  const featured = (Array.isArray(ARCADE_CATALOG) ? ARCADE_CATALOG : []).find((g) => g.featured) || ARCADE_CATALOG?.[0];
  if (featured) {
    dom.featuredCta.href = safeHref(featured.href, featured.id);
    dom.featuredCta.textContent = `Jouer : ${featured.title} ↗`;
  }

  initAudio();
  skyController = initSkyCanvas(dom.skyCanvas);
  bindEvents();
  refreshSave();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
