/**
 * Ashen Veil — Japanese Neural Voice Director.
 *
 * Pure ES module with no DOM queries, no HTML injection sinks, no dynamic
 * code execution, and no external origins. Safe to import and test in Node.js.
 */

export const VOICE_IDS = Object.freeze([
  // Narrator (語り部)
  'nar_act1',
  'nar_act2',
  'nar_act3',
  'nar_act4',
  'nar_act5',
  'nar_act6',
  'nar_act7',
  'nar_epilogue',
  // Ren (レン)
  'ren_intro',
  'ren_qte',
  'ren_limit',
  'ren_win',
  // Sera (セラ)
  'sera_act1',
  'sera_act3',
  'sera_act4',
  'sera_act7',
  // Lyra (リラ)
  'lyra_act2',
  'lyra_act6',
  // Vaelor (ヴァエロール)
  'vaelor_act5',
  'vaelor_qte',
  // Bosses & Malakor
  'boss_guard',
  'boss_sentinel',
  'boss_basalt',
  'boss_crimson',
  'boss_jade',
  'malakor_intro',
  'malakor_phase2',
  'malakor_qte',
  'malakor_defeat',
]);

const VOICE_ID_SET = new Set(VOICE_IDS);

function clampVolume(value, fallback = 0.92) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(1, Math.max(0, num));
}

function normalizeBasePath(basePath) {
  if (typeof basePath !== 'string' || basePath.length === 0) return './assets/voices/';
  return basePath.endsWith('/') ? basePath : `${basePath}/`;
}

function safeCall(fn, arg) {
  if (typeof fn !== 'function') return;
  try {
    fn(arg);
  } catch {
    // Listener errors must never disrupt audio playback lifecycle.
  }
}

export function createVoiceDirector({
  basePath = './assets/voices/',
  enabled = true,
  volume = 0.92,
  onDuck = null,
  onSpeaking = null,
  audioFactory = null,
  speechSynthesisRef = globalThis.speechSynthesis,
} = {}) {
  const root = normalizeBasePath(basePath);
  const audioCache = new Map();

  let isEnabled = Boolean(enabled);
  let currentVolume = clampVolume(volume, 0.92);
  let disposed = false;
  let speaking = false;
  let ducked = false;
  let activeId = null;
  let mode = 'idle'; // 'idle' | 'audio' | 'tts'
  let activeAudio = null;
  let activeCleanup = null;
  let activeToken = 0;

  function setDuckState(next) {
    const flag = Boolean(next);
    if (ducked === flag) return;
    ducked = flag;
    safeCall(onDuck, flag);
  }

  function finishSpeaking(token, expectedId = null) {
    if (token !== activeToken) return;
    if (activeCleanup) {
      const cleanup = activeCleanup;
      activeCleanup = null;
      cleanup();
    }
    const prevId = expectedId ?? activeId;
    activeAudio = null;
    activeId = null;
    mode = 'idle';
    if (speaking) {
      speaking = false;
      setDuckState(false);
      safeCall(onSpeaking, { id: prevId, speaking: false });
    } else {
      setDuckState(false);
    }
  }

  function createAudioElement(url) {
    if (typeof audioFactory === 'function') {
      try {
        return audioFactory(url) ?? null;
      } catch {
        return null;
      }
    }
    const AudioCtor = globalThis.Audio;
    if (typeof AudioCtor === 'function') {
      try {
        return new AudioCtor(url);
      } catch {
        return null;
      }
    }
    return null;
  }

  function getOrCreateAudio(id) {
    const url = `${root}${id}.mp3`;
    if (audioCache.has(id)) {
      return audioCache.get(id);
    }
    const audio = createAudioElement(url);
    if (audio && typeof audio === 'object') {
      try {
        if ('preload' in audio) audio.preload = 'auto';
      } catch {
        // Ignore read-only properties on custom mocks.
      }
      audioCache.set(id, audio);
    }
    return audio;
  }

  function stop() {
    activeToken += 1;
    if (activeCleanup) {
      const cleanup = activeCleanup;
      activeCleanup = null;
      cleanup();
    }
    if (activeAudio) {
      try {
        activeAudio.pause?.();
        if ('currentTime' in activeAudio) activeAudio.currentTime = 0;
      } catch {
        // Ignore pause errors.
      }
      activeAudio = null;
    }
    if (mode === 'tts' && speechSynthesisRef && typeof speechSynthesisRef.cancel === 'function') {
      try {
        speechSynthesisRef.cancel();
      } catch {
        // Ignore cancel errors.
      }
    }
    const prevId = activeId;
    activeId = null;
    mode = 'idle';
    if (speaking) {
      speaking = false;
      setDuckState(false);
      safeCall(onSpeaking, { id: prevId, speaking: false });
    } else if (ducked) {
      setDuckState(false);
    }
  }

  function startSpeechFallback(id, fallbackJp, token) {
    if (disposed || !isEnabled || token !== activeToken) return false;
    const text = typeof fallbackJp === 'string' ? fallbackJp.trim() : '';
    if (!text || !speechSynthesisRef || typeof speechSynthesisRef.speak !== 'function') {
      finishSpeaking(token, id);
      return false;
    }

    const UtteranceCtor = globalThis.SpeechSynthesisUtterance;
    let utterance;
    if (typeof UtteranceCtor === 'function') {
      try {
        utterance = new UtteranceCtor(text);
      } catch {
        utterance = { text };
      }
    } else {
      utterance = { text };
    }
    utterance.lang = 'ja-JP';
    utterance.volume = currentVolume;
    utterance.rate = 0.96;
    utterance.pitch = 1.0;

    const onDone = () => finishSpeaking(token, id);
    utterance.onend = onDone;
    utterance.onerror = onDone;

    if (activeCleanup) {
      const cleanup = activeCleanup;
      activeCleanup = null;
      cleanup();
    }
    activeCleanup = () => {
      utterance.onend = null;
      utterance.onerror = null;
    };

    activeAudio = null;
    activeId = id;
    mode = 'tts';
    if (!speaking) {
      speaking = true;
      setDuckState(true);
      safeCall(onSpeaking, { id, speaking: true });
    }

    try {
      if (typeof speechSynthesisRef.cancel === 'function') {
        speechSynthesisRef.cancel();
      }
      speechSynthesisRef.speak(utterance);
      return true;
    } catch {
      finishSpeaking(token, id);
      return false;
    }
  }

  function attachAudioListeners(audio, onEnded, onError) {
    if (typeof audio.addEventListener === 'function') {
      audio.addEventListener('ended', onEnded);
      audio.addEventListener('error', onError);
      return () => {
        if (typeof audio.removeEventListener === 'function') {
          audio.removeEventListener('ended', onEnded);
          audio.removeEventListener('error', onError);
        }
      };
    }
    const prevEnded = audio.onended ?? null;
    const prevError = audio.onerror ?? null;
    audio.onended = onEnded;
    audio.onerror = onError;
    return () => {
      if (audio.onended === onEnded) audio.onended = prevEnded;
      if (audio.onerror === onError) audio.onerror = prevError;
    };
  }

  function play(id, fallbackJp = '') {
    if (disposed || !isEnabled) return false;
    const hasCanonicalId = typeof id === 'string' && VOICE_ID_SET.has(id);
    if (!hasCanonicalId && !fallbackJp) return false;

    stop();
    const token = activeToken;

    if (!hasCanonicalId) {
      return startSpeechFallback(String(id ?? ''), fallbackJp, token);
    }

    const audio = getOrCreateAudio(id);
    if (!audio || typeof audio.play !== 'function') {
      return startSpeechFallback(id, fallbackJp, token);
    }

    let settledFailure = false;
    const handleFailure = () => {
      if (settledFailure || token !== activeToken) return;
      settledFailure = true;
      audioCache.delete(id);
      if (activeCleanup) {
        const cleanup = activeCleanup;
        activeCleanup = null;
        cleanup();
      }
      activeAudio = null;
      startSpeechFallback(id, fallbackJp, token);
    };

    const handleEnded = () => {
      finishSpeaking(token, id);
    };

    activeCleanup = attachAudioListeners(audio, handleEnded, handleFailure);
    activeAudio = audio;
    activeId = id;
    mode = 'audio';

    try {
      audio.volume = currentVolume;
      if ('currentTime' in audio) audio.currentTime = 0;
    } catch {
      // Ignore read-only properties on custom mocks.
    }

    speaking = true;
    setDuckState(true);
    safeCall(onSpeaking, { id, speaking: true });

    try {
      const result = audio.play();
      if (result && typeof result.then === 'function') {
        result.catch(handleFailure);
      }
      return true;
    } catch {
      handleFailure();
      return mode === 'tts' && speaking;
    }
  }

  function setEnabled(next) {
    const flag = Boolean(next);
    isEnabled = flag;
    if (!flag) {
      stop();
    }
    return isEnabled;
  }

  function setVolume(next) {
    currentVolume = clampVolume(next, currentVolume);
    if (activeAudio) {
      try {
        activeAudio.volume = currentVolume;
      } catch {
        // Ignore read-only properties on custom mocks.
      }
    }
    return currentVolume;
  }

  function isSpeaking() {
    return speaking;
  }

  function getState() {
    return {
      enabled: isEnabled,
      volume: currentVolume,
      speaking,
      activeId,
      mode,
      ducked,
      disposed,
    };
  }

  function dispose() {
    if (disposed) return;
    stop();
    disposed = true;
    for (const audio of audioCache.values()) {
      try {
        audio.pause?.();
        if ('src' in audio) audio.src = '';
      } catch {
        // Ignore cleanup errors.
      }
    }
    audioCache.clear();
  }

  return {
    play,
    stop,
    setEnabled,
    setVolume,
    isSpeaking,
    getState,
    dispose,
  };
}
