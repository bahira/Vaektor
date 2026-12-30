// Zero-dependency browser-safe WebSocket PvP client for Ashen Veil.
// Single GET /health probe (2 s timeout, zero retry spam), exponential WS backoff,
// live RTT ping, 6-char rooms, 1v1/2v2/4v4 queues, 100 ms interpolation buffer,
// client-side prediction/reconciliation, HMAC seat token 30 s reconnect in sessionStorage,
// never sends loadout after match start, and pauses inputs when document.hidden.

import {
  PROTOCOL_VERSION,
  INTERP_BUFFER_MS,
  RECONNECT_GRACE_MS,
  OPCODE,
  sanitizeInputPacket,
  sanitizeLoadout,
  decodeSnapshot,
  createSnapshotBuffer,
  reconcilePlayerState,
} from './protocol.mjs';

const SEAT_STORAGE_KEY = 'ashen-veil-seat-v1';
const HEALTH_TIMEOUT_MS = 2000;
const PING_INTERVAL_MS = 3000;
const MAX_BACKOFF_MS = 15000;
const MAX_PENDING_INPUTS = 90;

function readSeatFromStorage() {
  try {
    const raw = globalThis.sessionStorage?.getItem(SEAT_STORAGE_KEY);
    if (!raw) return null;
    const seat = JSON.parse(raw);
    if (!seat || typeof seat.token !== 'string' || typeof seat.code !== 'string') return null;
    if (seat.expiresAt && Date.now() > seat.expiresAt) {
      globalThis.sessionStorage?.removeItem(SEAT_STORAGE_KEY);
      return null;
    }
    return seat;
  } catch {
    return null;
  }
}

function writeSeatToStorage(seat) {
  try {
    if (!seat) {
      globalThis.sessionStorage?.removeItem(SEAT_STORAGE_KEY);
      return;
    }
    globalThis.sessionStorage?.setItem(
      SEAT_STORAGE_KEY,
      JSON.stringify({
        code: seat.code,
        label: seat.label,
        team: seat.team,
        token: seat.token,
        expiresAt: seat.expiresAt || Date.now() + RECONNECT_GRACE_MS,
      }),
    );
  } catch {
    // Ignore blocked sessionStorage in sandboxed contexts.
  }
}

function resolveDefaultUrls(baseUrlOverride) {
  if (typeof baseUrlOverride === 'string' && baseUrlOverride.trim()) {
    const parsed = new URL(baseUrlOverride.trim());
    const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    const root = parsed.href.replace(/\/+$/, '');
    return {
      healthUrl: `${root}/health`,
      wsUrl: `${wsProto}//${parsed.host}/ws`,
    };
  }
  const loc = globalThis.location;
  if (!loc || (loc.protocol !== 'http:' && loc.protocol !== 'https:')) {
    return { healthUrl: null, wsUrl: null };
  }
  const wsProto = loc.protocol === 'https:' ? 'wss:' : 'ws:';
  return {
    healthUrl: `${loc.origin}/health`,
    wsUrl: `${wsProto}//${loc.host}/ws`,
  };
}

export function createAshenNetClient(opts = {}) {
  const onStatus = typeof opts.onStatus === 'function' ? opts.onStatus : () => {};
  const onRoom = typeof opts.onRoom === 'function' ? opts.onRoom : () => {};
  const onMatchStart = typeof opts.onMatchStart === 'function' ? opts.onMatchStart : () => {};
  const onSnapshot = typeof opts.onSnapshot === 'function' ? opts.onSnapshot : () => {};
  const onEvent = typeof opts.onEvent === 'function' ? opts.onEvent : () => {};
  const onPing = typeof opts.onPing === 'function' ? opts.onPing : () => {};
  const onReconnectCountdown = typeof opts.onReconnectCountdown === 'function' ? opts.onReconnectCountdown : () => {};
  const onError = typeof opts.onError === 'function' ? opts.onError : () => {};

  const { healthUrl, wsUrl } = resolveDefaultUrls(opts.serverUrl);
  const interpBuffer = createSnapshotBuffer(opts.interpMs ?? INTERP_BUFFER_MS);

  let serverOnline = null; // null = unchecked, false = offline, true = reachable
  let probePromise = null;
  let ws = null;
  let intentionalClose = false;
  let reconnectAttempt = 0;
  let reconnectTimer = null;
  let pingTimer = null;
  let countdownTimer = null;
  let reconnectDeadline = 0;
  let lastPingSentAt = 0;
  let pingMs = null;

  let seat = readSeatFromStorage();
  let room = null;
  let matchActive = false;
  let inputSeq = 0;
  let pendingInputs = [];
  let lastDecodedState = null;

  function emitStatus(state, message = '') {
    try {
      onStatus({
        state,
        message,
        serverOnline,
        pingMs,
        matchActive,
        room,
        seat: seat ? { code: seat.code, label: seat.label, team: seat.team } : null,
      });
    } catch {
      // Keep network layer isolated from UI exceptions.
    }
  }

  function clearTimers() {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
  }

  function startPingLoop() {
    if (pingTimer) clearInterval(pingTimer);
    pingTimer = setInterval(() => {
      if (globalThis.document?.hidden) return;
      if (!ws || ws.readyState !== 1) return;
      lastPingSentAt = globalThis.performance?.now?.() ?? Date.now();
      sendRaw({ type: OPCODE.PING, t: Date.now() });
    }, PING_INTERVAL_MS);
  }

  function startReconnectCountdown() {
    if (countdownTimer) clearInterval(countdownTimer);
    reconnectDeadline = Date.now() + RECONNECT_GRACE_MS;
    const tick = () => {
      const leftSec = Math.max(0, Math.ceil((reconnectDeadline - Date.now()) / 1000));
      onReconnectCountdown(leftSec, leftSec > 0 && Boolean(seat));
      if (leftSec <= 0) {
        clearInterval(countdownTimer);
        countdownTimer = null;
        writeSeatToStorage(null);
        seat = null;
        matchActive = false;
        emitStatus('expired', 'Session expirée');
      }
    };
    tick();
    countdownTimer = setInterval(tick, 1000);
  }

  function stopReconnectCountdown() {
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
    reconnectDeadline = 0;
    onReconnectCountdown(0, false);
  }

  function sendRaw(obj) {
    if (!ws || ws.readyState !== 1) return false;
    try {
      ws.send(JSON.stringify(obj));
      return true;
    } catch {
      return false;
    }
  }

  // Probe GET /health ONCE (2000 ms timeout). Never loops or retries automatically.
  async function probeHealth(force = false) {
    if (!force && serverOnline !== null) {
      return { ok: serverOnline, status: serverOnline ? 'online' : 'offline' };
    }
    if (!force && probePromise) return probePromise;
    if (!healthUrl || typeof globalThis.fetch !== 'function') {
      serverOnline = false;
      emitStatus('offline', 'Serveur PvP hors ligne — Mode Local/IA disponible');
      return { ok: false, status: 'offline' };
    }

    emitStatus('checking', 'Vérification du serveur PvP…');
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS) : null;

    probePromise = (async () => {
      try {
        const res = await fetch(healthUrl, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          cache: 'no-store',
          signal: controller?.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const ctype = res.headers.get('content-type') || '';
        if (!ctype.includes('application/json')) throw new Error('Non-JSON health');
        const body = await res.json();
        if (!body || body.ok !== true) throw new Error('Server not ready');
        serverOnline = true;
        emitStatus('ready', 'Serveur PvP en ligne');
        return { ok: true, status: 'online', health: body };
      } catch {
        serverOnline = false;
        emitStatus('offline', 'Serveur PvP hors ligne — Mode Local/IA disponible');
        return { ok: false, status: 'offline' };
      } finally {
        if (timeoutId) clearTimeout(timeoutId);
        probePromise = null;
      }
    })();

    return probePromise;
  }

  function handleMessage(rawData) {
    let msg;
    try {
      msg = typeof rawData === 'string' ? JSON.parse(rawData) : null;
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;

    const isBareSnapshot =
      msg.type === undefined &&
      (msg.k !== undefined ||
        msg.b !== undefined ||
        msg.F !== undefined ||
        msg.P !== undefined ||
        msg.s !== undefined ||
        msg.t !== undefined);
    switch (isBareSnapshot ? OPCODE.SNAPSHOT : msg.type) {
      case OPCODE.PONG: {
        const now = globalThis.performance?.now?.() ?? Date.now();
        if (lastPingSentAt > 0) {
          pingMs = Math.max(1, Math.round(now - lastPingSentAt));
          onPing(pingMs);
        }
        break;
      }
      case OPCODE.WELCOME: {
        reconnectAttempt = 0;
        stopReconnectCountdown();
        if (seat && seat.code && seat.token) {
          sendRaw({
            type: OPCODE.RECONNECT,
            code: seat.code,
            token: seat.token,
          });
        }
        emitStatus('connected', 'Connecté');
        break;
      }
      case OPCODE.ROOM_STATE: {
        room = msg.room || msg;
        if (msg.seatToken && msg.code) {
          seat = {
            code: String(msg.code),
            label: String(msg.label || msg.seat?.label || 'J1'),
            team: msg.team === 1 || msg.team === 'B' ? 1 : 0,
            token: String(msg.seatToken),
            expiresAt: Date.now() + RECONNECT_GRACE_MS,
          };
          writeSeatToStorage(seat);
        } else if (seat && room?.code === seat.code) {
          seat.expiresAt = Date.now() + RECONNECT_GRACE_MS;
          writeSeatToStorage(seat);
        }
        if (room && typeof room === 'object') {
          room.isHost = Boolean(
            room.isHost ||
            (seat?.label && room.hostLabel === seat.label) ||
            room.seats?.some?.((s) => s.label === seat?.label && s.host),
          );
        }
        emitStatus('in_room', `Salon ${room.code || ''}`);
        onRoom(room, seat);
        break;
      }
      case OPCODE.START_MATCH: {
        matchActive = true;
        pendingInputs = [];
        lastDecodedState = null;
        interpBuffer.clear();
        if (msg.seatToken) {
          seat = {
            code: String(msg.code || room?.code || seat?.code || ''),
            label: String(msg.label || seat?.label || 'J1'),
            team: msg.team === 1 || msg.team === 'B' ? 1 : 0,
            token: String(msg.seatToken),
            expiresAt: Date.now() + RECONNECT_GRACE_MS,
          };
          writeSeatToStorage(seat);
        }
        stopReconnectCountdown();
        onMatchStart(msg);
        emitStatus('in_match', 'Match en cours');
        break;
      }
      case OPCODE.SNAPSHOT: {
        const pkt = msg.snapshot || msg;
        let decoded;
        try {
          decoded = decodeSnapshot(pkt, lastDecodedState);
        } catch {
          return;
        }
        lastDecodedState = decoded;
        interpBuffer.push(decoded, globalThis.performance?.now?.() ?? Date.now());
        if (seat && seat.token) {
          seat.expiresAt = Date.now() + RECONNECT_GRACE_MS;
        }
        const rawAck = decoded.ack;
        const myAck = Number.isSafeInteger(rawAck)
          ? rawAck
          : (rawAck && typeof rawAck === 'object' && seat?.label && Number.isSafeInteger(rawAck[seat.label])
            ? rawAck[seat.label]
            : (Number.isSafeInteger(msg.ackSeq) ? msg.ackSeq : undefined));
        if (Number.isSafeInteger(myAck)) {
          pendingInputs = pendingInputs.filter((inp) => inp.seq > myAck);
        }
        if (decoded.result !== null) {
          matchActive = false;
          writeSeatToStorage(null);
        }
        onSnapshot(decoded, myAck);
        break;
      }
      case OPCODE.EVENT: {
        onEvent(msg);
        break;
      }
      case OPCODE.ERROR: {
        const errCode = typeof msg.code === 'string' ? msg.code.toLowerCase() : '';
        if (errCode === 'session_expired' || errCode === 'room_expired' || errCode === 'room_not_found') {
          writeSeatToStorage(null);
          seat = null;
          matchActive = false;
          stopReconnectCountdown();
        }
        onError(msg);
        break;
      }
      default:
        break;
    }
  }

  function scheduleReconnect() {
    if (intentionalClose || !seat || !wsUrl) return;
    if (reconnectTimer) return;
    const delay = Math.min(MAX_BACKOFF_MS, 1000 * Math.pow(2, reconnectAttempt));
    reconnectAttempt = Math.min(reconnectAttempt + 1, 6);
    if (matchActive) startReconnectCountdown();
    emitStatus('reconnecting', `Reconnexion dans ${Math.ceil(delay / 1000)} s…`);
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect().catch(() => {});
    }, delay);
  }

  async function connect() {
    if (ws && (ws.readyState === 0 || ws.readyState === 1)) return true;
    const probe = await probeHealth(false);
    if (!probe.ok || !wsUrl || typeof globalThis.WebSocket !== 'function') {
      return false;
    }
    intentionalClose = false;
    emitStatus('connecting', 'Connexion WebSocket…');

    return new Promise((resolve) => {
      let settled = false;
      const done = (ok) => {
        if (!settled) {
          settled = true;
          resolve(ok);
        }
      };
      try {
        ws = new globalThis.WebSocket(wsUrl);
      } catch {
        emitStatus('offline', 'Serveur PvP hors ligne — Mode Local/IA disponible');
        done(false);
        return;
      }

      ws.addEventListener('open', () => {
        reconnectAttempt = 0;
        sendRaw({
          type: OPCODE.HELLO,
          v: PROTOCOL_VERSION,
          client: 'ashen-veil-web',
        });
        startPingLoop();
        done(true);
      });

      ws.addEventListener('message', (ev) => handleMessage(ev.data));

      ws.addEventListener('error', () => {
        done(false);
      });

      ws.addEventListener('close', () => {
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        ws = null;
        if (!intentionalClose && seat) {
          scheduleReconnect();
        } else if (!intentionalClose) {
          emitStatus('ready', 'Déconnecté');
        }
        done(false);
      });
    });
  }

  async function createRoom(rawLoadout, mode = '4v4', team = 'A') {
    if (!(await connect())) return false;
    const loadout = sanitizeLoadout(rawLoadout);
    return sendRaw({
      type: OPCODE.CREATE_ROOM,
      mode: ['1v1', '2v2', '4v4'].includes(mode) ? mode : '4v4',
      team: team === 'B' || team === 1 ? 'B' : 'A',
      loadout,
    });
  }

  async function joinRoom(code, rawLoadout, team = 'A') {
    const clean = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (clean.length !== 6) {
      onError({ code: 'INVALID_CODE', message: 'Code salon invalide (6 caractères).' });
      return false;
    }
    if (!(await connect())) return false;
    const loadout = sanitizeLoadout(rawLoadout);
    return sendRaw({
      type: OPCODE.JOIN_ROOM,
      code: clean,
      team: team === 'B' || team === 1 ? 'B' : 'A',
      loadout,
    });
  }

  async function joinQueue(mode = '4v4', rawLoadout = {}) {
    if (!(await connect())) return false;
    const loadout = sanitizeLoadout(rawLoadout);
    return sendRaw({
      type: OPCODE.QUEUE_JOIN,
      mode: ['1v1', '2v2', '4v4'].includes(mode) ? mode : '4v4',
      loadout,
    });
  }

  function leaveQueue() {
    return sendRaw({ type: OPCODE.QUEUE_LEAVE });
  }

  function startRoom() {
    return sendRaw({ type: OPCODE.START_MATCH });
  }

  let lastInputSentAt = 0;
  let lastInputSig = '';

  // NEVER sends loadout after match start; skips sending when document.hidden.
  // Throttles steady movement inputs to <= 50 Hz (edge actions fire immediately) so high-refresh tabs never trip the 90 msg/s limiter.
  function sendInput(rawInput) {
    if (!matchActive) return null;
    if (globalThis.document?.hidden) return null;
    if (!ws || ws.readyState !== 1) return null;

    const nowMs = Math.round(globalThis.performance?.now?.() ?? Date.now());
    const clean = sanitizeInputPacket(
      { ...rawInput, seq: inputSeq + 1, clientTimeMs: nowMs },
      inputSeq + 1,
    );
    // Double safety: ensure loadout never rides along mid-match.
    delete clean.loadout;
    const isEdgeAction = Boolean(
      clean.attack || clean.parry || clean.dash || clean.cast ||
      clean.lock !== undefined || clean.command !== undefined,
    );
    const sig = `${Math.round((clean.x || 0) * 10)},${Math.round((clean.y || 0) * 10)},${Math.round((clean.aim || 0) * 20)},${isEdgeAction ? 1 : 0}`;
    const elapsedMs = nowMs - lastInputSentAt;
    if (!isEdgeAction && elapsedMs < 20) return null;
    if (sig === lastInputSig && elapsedMs < 50) return null;

    inputSeq += 1;
    clean.seq = inputSeq;
    lastInputSentAt = nowMs;
    lastInputSig = sig;
    pendingInputs.push(clean);
    if (pendingInputs.length > MAX_PENDING_INPUTS) pendingInputs.shift();
    sendRaw({ type: OPCODE.INPUT, ...clean });
    return clean;
  }

  function getInterpolatedState(nowMs = globalThis.performance?.now?.() ?? Date.now()) {
    return interpBuffer.sample(nowMs);
  }

  function reconcile(localFighter, serverFighter, stepFn, ackSeq = 0) {
    const res = reconcilePlayerState(localFighter, serverFighter, pendingInputs, stepFn, ackSeq);
    pendingInputs = res.pendingInputs;
    return res;
  }

  function leave() {
    intentionalClose = true;
    matchActive = false;
    room = null;
    seat = null;
    pendingInputs = [];
    lastDecodedState = null;
    interpBuffer.clear();
    writeSeatToStorage(null);
    clearTimers();
    stopReconnectCountdown();
    if (ws) {
      try {
        sendRaw({ type: OPCODE.LEAVE });
        ws.close(1000, 'leave');
      } catch {
        // Ignore close errors.
      }
      ws = null;
    }
    emitStatus(serverOnline ? 'ready' : 'offline', serverOnline ? 'Serveur PvP en ligne' : 'Serveur PvP hors ligne — Mode Local/IA disponible');
  }

  function hasSavedSeat() {
    return Boolean(seat && seat.code && seat.token);
  }

  return {
    probeHealth,
    connect,
    createRoom,
    joinRoom,
    joinQueue,
    leaveQueue,
    startRoom,
    sendInput,
    getInterpolatedState,
    reconcile,
    leave,
    hasSavedSeat,
    get isOnline() { return serverOnline === true; },
    get isConnected() { return Boolean(ws && ws.readyState === 1); },
    get isInMatch() { return matchActive; },
    get pingMs() { return pingMs; },
    get seat() { return seat ? { ...seat } : null; },
    get room() { return room; },
  };
}
