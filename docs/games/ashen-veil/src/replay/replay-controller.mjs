// SRP: Duel review/replay buffers, 8s 4v4 clips, VKP1 encode/decode, share URLs & action JSON/video export.
import {
  encodeSquadReplayVkp1,
  decodeSquadReplayVkp1,
  buildReplayUrl,
  encodeVkp1Replay,
  decodeVkp1Replay,
} from '../core/vkp1-4v4.mjs';

const REVIEW_LABELS = Object.freeze({
  dash: 'Esquive',
  perfect: 'Esquive parfaite',
  riposte: 'Riposte',
  hit: 'Coup réussi',
  hurt: 'Coup encaissé',
  win: 'Victoire',
  defeat: 'Défaite',
});

const REPLAY_MARKERS = Object.freeze({
  cover: 'Demande de couverture',
  intercept: 'Interception du Veilleur',
  reflect: 'Orbe déviée',
  block: 'Orbe bloquée',
  perfect: 'Esquive parfaite',
  riposte: 'Riposte',
  hurt: 'Dégâts subis',
  win: 'Victoire',
  defeat: 'Défaite',
});

export function createFrameMetrics() {
  const intervals = new Float32Array(240);
  let full = 0;
  let cursor = 0;
  let previous;
  return {
    reset() { full = 0; cursor = 0; previous = undefined; },
    note(timestamp) {
      if (previous !== undefined) {
        const d = timestamp - previous;
        if (d > 0) {
          intervals[cursor] = d;
          cursor = (cursor + 1) % intervals.length;
          full = Math.min(full + 1, intervals.length);
        }
      }
      previous = timestamp;
    },
    label() {
      if (full < 15) return 'Mesure en cours…';
      const values = intervals.slice(0, full);
      const mean = values.reduce((sum, v) => sum + v, 0) / full;
      values.sort();
      const p95 = values[Math.ceil(full * 0.95) - 1];
      return `${Math.round(1000 / mean)} FPS · p95 ${p95.toFixed(1)} ms`;
    },
  };
}

export function replaySnapshot(g) {
  return {
    ...g,
    hero: { ...g.hero },
    boss: { ...g.boss },
    coverActor: g.coverActor ? { ...g.coverActor } : undefined,
    effects: (g.effects ?? []).map((e) => ({ ...e })),
    arrows: (g.arrows ?? []).map((a) => ({ ...a })),
    cues: [],
  };
}

export function createDuelReview() {
  let events = [];
  let path = [];
  let mistakes = [];
  let ghost = [];
  let ghostMistakes = [];
  let mode;
  let ghostMode;
  let nextSample = 0;
  return {
    restart(previousMode) {
      if (path.length >= 2) { ghost = path; ghostMistakes = mistakes; ghostMode = previousMode; }
      events = []; path = []; mistakes = []; nextSample = 0;
    },
    record(g) {
      if (!g.started) return;
      mode = g.mode;
      if (g.hero.hp > 0 && g.boss.hp > 0 && g.roundTime >= nextSample && path.length < 1200) {
        path.push({ time: g.roundTime, x: g.hero.x, y: g.hero.y });
        nextSample = g.roundTime + 0.1;
      }
      for (const cue of g.cues) {
        if (!Object.hasOwn(REVIEW_LABELS, cue)) continue;
        events.push({ time: g.roundTime, label: REVIEW_LABELS[cue] });
        if (cue === 'hurt' && mistakes.length < 100) mistakes.push({ time: g.roundTime, x: g.hero.x, y: g.hero.y });
        if (events.length > 100) events.shift();
      }
    },
    text() { return events.slice(-8).map((ev) => `${ev.time.toFixed(1).replace('.', ',')} s · ${ev.label}`).join('\n'); },
    mistakeAt(clock, arena = mode) { return arena === ghostMode ? ghostMistakes.find((ev) => Math.abs(clock - ev.time) < 0.23) : undefined; },
    ghostAt(clock, arena = mode) {
      if (arena !== ghostMode || ghost.length < 2 || clock > ghost.at(-1).time) return null;
      let start = 0;
      let end = ghost.length - 1;
      while (end - start > 1) {
        const idx = (start + end) >> 1;
        if (ghost[idx].time <= clock) start = idx;
        else end = idx;
      }
      const a = ghost[start];
      const b = ghost[end];
      const mix = Math.max(0, Math.min(1, (clock - a.time) / (b.time - a.time)));
      return { x: a.x + (b.x - a.x) * mix, y: a.y + (b.y - a.y) * mix };
    },
  };
}

export function createDuelReplay() {
  let frames = [];
  let events = [];
  let archive = { frames: [], events: [] };
  let next = 0;
  return {
    record(g) {
      if (!g.started) return;
      const time = g.roundTime;
      const marked = g.cues.some((cue) => Object.hasOwn(REPLAY_MARKERS, cue));
      const last = frames.at(-1);
      if ((time >= next || marked) && last?.roundTime !== time) {
        frames.push(replaySnapshot(g));
        if (frames.length > 1200) frames.shift();
        next = time + 1 / 20;
      }
      for (const cue of g.cues) {
        if (Object.hasOwn(REPLAY_MARKERS, cue)) events.push({ time, label: REPLAY_MARKERS[cue] });
      }
      while (events.length && (events[0].time < frames[0].roundTime || events.length > 120)) events.shift();
    },
    restart() {
      if (frames.length > 1) archive = { frames, events };
      frames = []; events = []; next = 0;
    },
    session() { return frames.length > 1 ? { frames, events } : archive; },
  };
}

export function replayFrameAt(frames, time) {
  let low = 0;
  let high = frames.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (frames[mid].roundTime <= time) low = mid;
    else high = mid - 1;
  }
  return frames[low];
}

export function createReplayController({
  tr = (k) => k,
  getGame = () => null,
  getSquadMeta = () => ({ mode: '4v4', variant: 'standard', result: null }),
  onStatus = () => {},
  onLog = () => {},
  onOpenView = () => {},
  onControls = () => {},
  onBeforePlay = () => {},
  maxTraceFrames = 14400,
} = {}) {
  const review = createDuelReview();
  const duelReplay = createDuelReplay();
  let clipFrames = [];
  let actionTrace = null;
  let playback = null;
  let squadReplayState = null;
  let clipPlayback = null;
  let clipRecord = null;

  function stop() {
    playback = null;
    squadReplayState = null;
    clipPlayback = null;
    if (clipRecord) {
      const rec = clipRecord;
      clipRecord = null;
      if (rec.recorder?.state === 'recording') rec.recorder.stop();
      for (const track of rec.stream?.getTracks?.() ?? []) track.stop();
    }
    onControls({ visible: false, clipCloseVisible: false, playLabel: tr('replay.play') });
  }

  function resetRun(previousMode, freshGame) {
    stop();
    review.restart(previousMode);
    duelReplay.restart();
    clipFrames = [];
    actionTrace = freshGame ? { version: 1, hz: 60, initial: replaySnapshot(freshGame), frames: [] } : null;
  }

  function recordDuel(g) {
    review.record(g);
    duelReplay.record(g);
    if (g.cues?.length) onLog(review.text() || 'Aucun événement.');
  }

  function recordSquad(squad) {
    if (!squad || typeof squad.time !== 'number') return;
    const last = clipFrames.at(-1);
    if (last && squad.time <= last.time + 0.049 && (squad.result === null || last.result !== null)) return;
    const { fighters, shots, effects, time, result, view, variant, insignia } = squad;
    clipFrames.push({
      time,
      result,
      view,
      variant,
      insignia,
      fighters: fighters.map(({ markedBy, buffer, ...unit }) => ({ ...unit, pending: unit.pending ? { ...unit.pending } : null })),
      shots: (shots ?? []).map(({ source, ...shot }) => ({ ...shot })),
      effects: (effects ?? []).map((e) => ({ ...e })),
    });
    while (clipFrames.length > 240) clipFrames.shift();
  }

  function recordAction(input, hero) {
    if (actionTrace && actionTrace.frames.length >= maxTraceFrames) return;
    if (!actionTrace) {
      const g = getGame();
      if (!g) return;
      actionTrace = { version: 1, hz: 60, initial: replaySnapshot(g), frames: [] };
    }
    const { armor, form, skin, weapon } = hero;
    actionTrace.frames.push({ input, armor, form, skin, weapon });
  }

  function seek(time) {
    if (squadReplayState) {
      squadReplayState.time = Math.max(0, Math.min(squadReplayState.duration, time));
      onControls({ time: squadReplayState.time, label: `VKP1 4v4 · ${squadReplayState.time.toFixed(2)} / ${squadReplayState.duration.toFixed(2)} s` });
      return;
    }
    if (!playback) return;
    const { frames, events } = playback;
    const minT = frames[0].roundTime ?? frames[0].time ?? 0;
    const maxT = frames.at(-1).roundTime ?? frames.at(-1).time ?? 0;
    playback.time = Math.max(minT, Math.min(time, maxT));
    const marker = events.findLast((ev) => (ev.time ?? ev.t ?? 0) <= playback.time + 0.005);
    onControls({ time: playback.time, label: `${playback.time.toFixed(2)} s${marker ? ` · ${marker.label || marker.kind}` : ''}` });
  }

  function openSession(session) {
    if (!session?.frames?.length) {
      onStatus(tr('replay.tooShort'));
      return false;
    }
    stop();
    onBeforePlay();
    const minT = session.frames[0].roundTime ?? session.frames[0].time ?? 0;
    const maxT = session.frames.at(-1).roundTime ?? session.frames.at(-1).time ?? 0;
    playback = { ...session, time: minT, running: true };
    onControls({ visible: true, min: minT, max: maxT, time: minT, playLabel: tr('replay.pause') });
    seek(minT);
    onOpenView();
    return true;
  }

  function openSquadDecoded(decoded) {
    if (!decoded?.frames?.length) return false;
    stop();
    const duration = Math.max(0.05, (decoded.frameCount - 1) * (decoded.dt || 0.05));
    squadReplayState = { decoded, time: 0, running: true, duration };
    onControls({ visible: true, min: 0, max: duration, time: 0, playLabel: tr('replay.pause') });
    onOpenView();
    return true;
  }

  function encodeCurrentVkp1() {
    if (clipFrames.length >= 2) {
      const meta = getSquadMeta();
      return encodeSquadReplayVkp1(clipFrames, { mode: meta.mode ?? '4v4', variant: meta.variant ?? 'standard', result: meta.result ?? null });
    }
    const session = duelReplay.session();
    if (session.frames.length >= 2) {
      const dualFrames = session.frames.map((f) => ({
        time: f.roundTime,
        fighters: [
          { label: 'Héros', team: 0, weapon: f.hero.weapon, armor: f.hero.armor, form: f.hero.form, x: f.hero.x, y: f.hero.y, angle: f.hero.angle, hp: f.hero.hp },
          { label: 'Boss', team: 1, weapon: 'sword', armor: 'plate', form: 'broad', x: f.boss.x, y: f.boss.y, angle: f.boss.angle, hp: f.boss.hp },
        ],
      }));
      return encodeSquadReplayVkp1(dualFrames, { mode: 'duel', events: session.events });
    }
    return null;
  }

  function exportVkp1(onEnvelope = () => {}) {
    try {
      const enc = encodeCurrentVkp1();
      if (!enc) { onStatus(tr('replay.tooShort')); return null; }
      onEnvelope(enc.envelope);
      onStatus(tr('replay.encoded', { frames: enc.frameCount, bytes: enc.encodedBytes, ratio: enc.ratio.toFixed(2) }));
      return enc;
    } catch (err) {
      onStatus(err?.message || tr('err.replayInvalid'));
      return null;
    }
  }

  function decodeVkp1(raw) {
    try {
      const dec = decodeSquadReplayVkp1(raw);
      if (dec.legacy) {
        const tpl = replaySnapshot(getGame());
        const frames = dec.frames.map((f, i) => ({
          ...tpl,
          roundTime: f.time ?? i * 0.05,
          hero: { ...tpl.hero, ...f.fighters[0] },
          boss: { ...tpl.boss, ...f.fighters[1] },
          effects: [],
          arrows: [],
          cues: [],
        }));
        openSession({ frames, events: [] });
      } else {
        openSquadDecoded(dec);
      }
      onStatus(tr('replay.decoded', { frames: dec.frameCount, fighters: dec.fighterCount }));
      return dec;
    } catch (err) {
      onStatus(err?.message || tr('err.replayInvalid'));
      return null;
    }
  }

  async function copyShareLink(baseUrl, onEnvelope = () => {}) {
    const enc = encodeCurrentVkp1();
    if (!enc) { onStatus(tr('replay.tooShort')); return null; }
    const url = buildReplayUrl(baseUrl, enc.envelope);
    onEnvelope(enc.envelope);
    try {
      await navigator.clipboard.writeText(url);
      onStatus(tr('replay.copied'));
    } catch {
      onStatus(url.slice(0, 120) + '…');
    }
    return url;
  }

  function exportActions() {
    if (!actionTrace?.frames?.length) { onLog(tr('replay.tooShort')); return false; }
    const url = URL.createObjectURL(new Blob([JSON.stringify(actionTrace)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'ashen-duel-actions.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return true;
  }

  function startPactHighlight() {
    const session = duelReplay.session();
    const marker = session.events.findLast((ev) => ['Orbe déviée', 'Interception du Veilleur', 'Orbe bloquée'].includes(ev.label));
    if (!marker) return false;
    const frames = session.frames.filter((f) => f.roundTime >= marker.time - 2 && f.roundTime <= marker.time + 2);
    return frames.length > 1 ? openSession({ frames, events: session.events }) : false;
  }

  function startSquadClip() {
    if (clipFrames.length < 2) { onStatus(tr('replay.tooShort')); return false; }
    clipPlayback = { frames: clipFrames.slice(), start: null };
    onControls({ clipCloseVisible: true });
    onOpenView();
    return true;
  }

  function startSquadExport(sourceCanvas) {
    if (clipPlayback || clipFrames.length < 2) { onStatus(tr('replay.tooShort')); return false; }
    const out = document.createElement('canvas');
    out.width = 540; out.height = 960;
    if (!globalThis.MediaRecorder || !out.captureStream) { onStatus(tr('replay.videoUnsupported')); return false; }
    try {
      const stream = out.captureStream(25);
      const mime = ['video/mp4', 'video/webm;codecs=vp8', 'video/webm'].find((tp) => MediaRecorder.isTypeSupported(tp));
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      const chunks = [];
      recorder.ondataavailable = (ev) => { if (ev.data.size) chunks.push(ev.data); };
      recorder.onstop = () => {
        if (!chunks.length) return;
        const type = recorder.mimeType || 'video/webm';
        const url = URL.createObjectURL(new Blob(chunks, { type }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `ashen-4v4-vertical.${type.includes('mp4') ? 'mp4' : 'webm'}`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 3000);
      };
      clipRecord = { pen: out.getContext('2d'), recorder, stream, sourceCanvas };
      clipPlayback = { frames: clipFrames.slice(), start: null };
      onControls({ clipCloseVisible: true });
      onOpenView();
      recorder.start();
      return true;
    } catch {
      stop();
      onStatus(tr('replay.videoUnsupported'));
      return false;
    }
  }

  function togglePlay() {
    if (squadReplayState) {
      squadReplayState.running = !squadReplayState.running;
      onControls({ playLabel: squadReplayState.running ? tr('replay.pause') : tr('replay.play') });
      return;
    }
    if (!playback) return;
    if (!playback.running && playback.time >= (playback.frames.at(-1).roundTime ?? 0)) seek(playback.frames[0].roundTime ?? 0);
    playback.running = !playback.running;
    onControls({ playLabel: playback.running ? tr('replay.pause') : tr('replay.play') });
  }

  function nextEvent() {
    if (!playback) return;
    const m = playback.events.find((ev) => ev.time > playback.time + 0.01);
    if (m) seek(m.time);
  }

  // Advances any active playback mode; returns true when it handled rendering.
  function stepPlayback(now, delta, renderFn) {
    const base = getGame();
    if (squadReplayState) {
      const sr = squadReplayState;
      if (sr.running) {
        sr.time += delta;
        if (sr.time >= sr.duration) {
          sr.time = sr.duration;
          sr.running = false;
          onControls({ playLabel: tr('replay.play') });
        }
        onControls({ time: sr.time });
      }
      const idx = Math.min(sr.decoded.frames.length - 1, Math.max(0, Math.floor(sr.time / (sr.decoded.dt || 0.05))));
      const rf = sr.decoded.frames[idx];
      const sq = { mode: sr.decoded.mode, variant: sr.decoded.variant, time: rf.time, result: sr.decoded.result, view: rf.fighters[0]?.label ?? 'J1', insignia: 'none', fighters: rf.fighters, shots: [], effects: [] };
      renderFn({ ...base, mode: 'duel', hub: false, clock: rf.time, hero: rf.fighters[0] }, sq);
      onControls({ label: `VKP1 4v4 · ${sr.time.toFixed(2)} / ${sr.duration.toFixed(2)} s` });
      return true;
    }
    if (clipPlayback) {
      clipPlayback.start ??= now;
      const cTime = clipPlayback.frames[0].time + (now - clipPlayback.start) / 1000;
      const shot = clipPlayback.frames.findLast((item) => item.time <= cTime) ?? clipPlayback.frames[0];
      const heroUnit = shot.fighters.find((u) => u.label === shot.view) ?? shot.fighters[0];
      renderFn({ ...base, mode: 'duel', hub: false, clock: shot.time, hero: heroUnit }, shot);
      if (clipRecord) {
        const out = clipRecord.pen;
        out.fillStyle = '#111018'; out.fillRect(0, 0, 540, 960);
        out.drawImage(clipRecord.sourceCanvas, 0, 300, 540, 360);
        out.fillStyle = '#f4ded0'; out.font = 'bold 38px Georgia'; out.textAlign = 'center';
        out.fillText('ASHEN VEIL', 270, 232);
        out.font = '22px system-ui'; out.fillText('Colisée · 4v4', 270, 735);
      }
      if (cTime >= clipPlayback.frames.at(-1).time + 0.1) stop();
      return true;
    }
    if (playback) {
      if (playback.running) {
        seek(playback.time + delta);
        if (playback.time >= (playback.frames.at(-1).roundTime ?? 0)) {
          playback.running = false;
          onControls({ playLabel: tr('replay.play') });
        }
      }
      renderFn(replayFrameAt(playback.frames, playback.time));
      return true;
    }
    return false;
  }

  const publicApi = {
    getSession: () => duelReplay.session(),
    openSession,
    getSquadFrames: () => clipFrames.slice(),
    openSquadReplay: decodeVkp1,
    makeTemplate: () => replaySnapshot(getGame()),
    pausePlayback: () => {
      if (playback) playback.running = false;
      if (squadReplayState) squadReplayState.running = false;
    },
  };

  return {
    review,
    resetRun,
    recordDuel,
    recordSquad,
    recordAction,
    getClipFrames: () => clipFrames.slice(),
    startDuelReplay: () => openSession(duelReplay.session()),
    startPactHighlight,
    startSquadClip,
    startSquadExport,
    encodeCurrentVkp1,
    exportVkp1,
    decodeVkp1,
    copyShareLink,
    exportActions,
    seek,
    togglePlay,
    nextEvent,
    stepPlayback,
    stop,
    isPlaying: () => Boolean(playback || squadReplayState || clipPlayback),
    publicApi,
    vkp1Exports: { encodeVkp1Replay, decodeVkp1Replay, encodeSquadReplayVkp1, decodeSquadReplayVkp1 },
  };
}
