#!/usr/bin/env node
// Zero-dependency Node 22/24 authoritative HTTP + RFC 6455 WebSocket (/ws) server for Ashen Veil.
// Lives outside docs/ so GitHub Pages remains purely static.

import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  TICK_HZ as SIM_TICK_HZ,
  TICK_DT,
  arenaVariants,
  createSquadMatch,
  stepSquad,
  computeSquadOutcome,
  distance,
  squadSweep,
  weapons,
} from '../../docs/games/ashen-veil/src/core/sim.mjs';

import {
  PROTOCOL_VERSION,
  TICK_HZ,
  SNAPSHOT_HZ,
  MAX_FRAME_BYTES,
  MAX_MSGS_PER_SEC,
  LAG_COMP_MAX_MS,
  RECONNECT_GRACE_MS,
  AFK_TAKEOVER_MS,
  OPCODE,
  sanitizeInputPacket,
  sanitizeLoadout,
  encodeSnapshot,
} from '../../docs/games/ashen-veil/src/net/protocol.mjs';

import { createComputeReceipt, sha256Hex } from '../../docs/engine/exact-numerics.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_DOCS_DIR = path.resolve(__dirname, '..', '..', 'docs');

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // No 0/O/1/I
const MODES = Object.freeze(['1v1', '2v2', '4v4']);
const MODE_HUMAN_LABELS = Object.freeze({
  '1v1': Object.freeze({ 0: Object.freeze(['J1']), 1: Object.freeze(['J3']) }),
  '2v2': Object.freeze({ 0: Object.freeze(['J1']), 1: Object.freeze(['J3']) }),
  '4v4': Object.freeze({ 0: Object.freeze(['J1', 'J2']), 1: Object.freeze(['J3', 'J4']) }),
});
const MODE_ALL_HUMAN_COUNT = Object.freeze({ '1v1': 2, '2v2': 2, '4v4': 4 });
const DEFAULT_ELO = 1200;
const ELO_K = 24;
const REWIND_BUFFER_TICKS = Math.max(10, Math.ceil(((LAG_COMP_MAX_MS + 40) / 1000) * TICK_HZ));
const TICKS_PER_SNAPSHOT = Math.max(1, Math.round(TICK_HZ / SNAPSHOT_HZ));
const MAX_CUES_PER_SNAPSHOT = 16;

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
  '.map': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
});

const SECURITY_HEADERS = Object.freeze({
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' ws: wss: http://127.0.0.1:* http://localhost:*; worker-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
});

function setSecurityHeaders(res) {
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    res.setHeader(key, value);
  }
}

function sendJson(res, status, body) {
  setSecurityHeaders(res);
  const payload = Buffer.from(JSON.stringify(body), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': payload.length,
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

function b64UrlEncode(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function b64UrlDecode(str) {
  if (typeof str !== 'string' || !/^[A-Za-z0-9\-_]+$/.test(str)) return null;
  const padLen = (4 - (str.length % 4)) % 4;
  return Buffer.from(str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen), 'base64');
}

function sanitizePlayerId(raw) {
  if (typeof raw !== 'string') return `p_${crypto.randomBytes(6).toString('hex')}`;
  const cleaned = raw.trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
  return cleaned.length >= 2 ? cleaned : `p_${crypto.randomBytes(6).toString('hex')}`;
}

function sanitizeName(raw, fallback = 'Duelist') {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 20);
  return cleaned || fallback;
}

function generateRoomCode(existingRooms) {
  for (let attempt = 0; attempt < 32; attempt++) {
    const bytes = crypto.randomBytes(6);
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
    }
    if (!existingRooms.has(code)) return code;
  }
  throw new Error('Failed to allocate unique 6-character room code');
}

function parseAllowedOrigins(raw) {
  if (!raw) return null;
  const list = Array.isArray(raw) ? raw : String(raw).split(',');
  const set = new Set();
  for (const item of list) {
    const trimmed = String(item).trim().replace(/\/+$/, '').toLowerCase();
    if (trimmed) set.add(trimmed);
  }
  return set.size > 0 ? set : null;
}

function isOriginAllowed(req, extraOrigins) {
  const originHeader = req.headers.origin;
  if (!originHeader) return true; // Non-browser CLI / Node test clients omit Origin.
  let parsed;
  try {
    parsed = new URL(originHeader);
  } catch {
    return false;
  }
  const normalized = `${parsed.protocol}//${parsed.host}`.toLowerCase();
  const hostHeader = String(req.headers.host || '').toLowerCase();
  if (hostHeader && parsed.host.toLowerCase() === hostHeader) {
    return true;
  }
  if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
    if (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') {
      if (!extraOrigins) return true;
    }
  }
  if (extraOrigins && extraOrigins.has(normalized)) {
    return true;
  }
  return false;
}

function hasPathTraversal(rawPath) {
  if (typeof rawPath !== 'string' || rawPath.includes('\0') || rawPath.includes('\\')) return true;
  let decoded = rawPath;
  try {
    // Decode up to twice to catch double-encoded traversal like %252e%252e
    for (let i = 0; i < 2; i++) {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    }
  } catch {
    return true;
  }
  if (decoded.includes('\0') || decoded.includes('\\')) return true;
  const segments = decoded.split('/');
  return segments.some((seg) => seg === '..');
}

function normalizeClientIp(req) {
  return String(req.socket?.remoteAddress || 'unknown').replace(/^::ffff:/, '');
}

// --- Pure RFC 6455 Framing ---

function encodeWsFrame(opcode, payloadBuf = Buffer.alloc(0)) {
  const payload = Buffer.isBuffer(payloadBuf) ? payloadBuf : Buffer.from(payloadBuf);
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = len;
  } else if (len <= 0xffff) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function encodeWsClosePayload(code = 1000, reason = '') {
  const reasonBuf = Buffer.from(String(reason).slice(0, 120), 'utf8');
  const buf = Buffer.allocUnsafe(2 + reasonBuf.length);
  buf.writeUInt16BE(code, 0);
  reasonBuf.copy(buf, 2);
  return buf;
}

function createWsParser({ maxFrameBytes, onMessage, onPing, onPong, onClose, onProtocolError }) {
  let buffer = Buffer.alloc(0);
  let fragOpcode = null;
  let fragChunks = [];
  let fragSize = 0;

  return function push(chunk) {
    buffer = buffer.length === 0 ? chunk : Buffer.concat([buffer, chunk]);
    while (buffer.length >= 2) {
      const b0 = buffer[0];
      const b1 = buffer[1];
      const fin = (b0 & 0x80) !== 0;
      const rsv = b0 & 0x70;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (rsv !== 0) {
        onProtocolError(1002, 'RSV bits unsupported');
        return;
      }
      if (!masked) {
        onProtocolError(1002, 'Client frames must be masked');
        return;
      }

      if (payloadLen === 126) {
        if (buffer.length < 4) return;
        payloadLen = buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (buffer.length < 10) return;
        const bigLen = buffer.readBigUInt64BE(2);
        if (bigLen > BigInt(maxFrameBytes)) {
          onProtocolError(1009, 'Frame exceeds max size');
          return;
        }
        payloadLen = Number(bigLen);
        offset = 10;
      }

      const isControl = (opcode & 0x08) !== 0;
      if (isControl && (!fin || payloadLen > 125)) {
        onProtocolError(1002, 'Invalid control frame');
        return;
      }
      if (!isControl && payloadLen > maxFrameBytes) {
        onProtocolError(1009, 'Frame exceeds max size');
        return;
      }

      const totalLen = offset + 4 + payloadLen;
      if (buffer.length < totalLen) return;

      const mask = buffer.subarray(offset, offset + 4);
      const maskedPayload = buffer.subarray(offset + 4, totalLen);
      const payload = Buffer.allocUnsafe(payloadLen);
      for (let i = 0; i < payloadLen; i++) {
        payload[i] = maskedPayload[i] ^ mask[i & 3];
      }
      buffer = buffer.subarray(totalLen);

      if (opcode === 0x08) {
        const code = payload.length >= 2 ? payload.readUInt16BE(0) : 1000;
        const reason = payload.length > 2 ? payload.subarray(2).toString('utf8') : '';
        onClose(code, reason);
        return;
      }
      if (opcode === 0x09) {
        onPing(payload);
        continue;
      }
      if (opcode === 0x0a) {
        onPong(payload);
        continue;
      }

      if (opcode === 0x01 || opcode === 0x02) {
        if (fragOpcode !== null) {
          onProtocolError(1002, 'Unexpected new data frame during fragmentation');
          return;
        }
        if (opcode === 0x02) {
          onProtocolError(1003, 'Binary messages are not accepted');
          return;
        }
        if (fin) {
          onMessage(payload.toString('utf8'));
        } else {
          fragOpcode = opcode;
          fragChunks = [payload];
          fragSize = payload.length;
        }
        continue;
      }

      if (opcode === 0x00) {
        if (fragOpcode === null) {
          onProtocolError(1002, 'Unexpected continuation frame');
          return;
        }
        fragSize += payload.length;
        if (fragSize > maxFrameBytes) {
          onProtocolError(1009, 'Fragmented message exceeds max size');
          return;
        }
        fragChunks.push(payload);
        if (fin) {
          const full = Buffer.concat(fragChunks);
          fragOpcode = null;
          fragChunks = [];
          fragSize = 0;
          onMessage(full.toString('utf8'));
        }
        continue;
      }

      onProtocolError(1002, `Unknown opcode ${opcode}`);
      return;
    }
  };
}

// --- Elo / MMR Tracker with Optional Atomic JSON Persistence ---

function createMmrTracker(mmrFile) {
  const ratings = new Map();

  if (mmrFile) {
    try {
      if (fs.existsSync(mmrFile)) {
        const parsed = JSON.parse(fs.readFileSync(mmrFile, 'utf8'));
        if (parsed && typeof parsed === 'object' && parsed.ratings && typeof parsed.ratings === 'object') {
          for (const [id, entry] of Object.entries(parsed.ratings)) {
            if (entry && Number.isFinite(entry.mmr)) {
              ratings.set(id, {
                mmr: Math.round(entry.mmr),
                wins: Math.max(0, Math.round(entry.wins ?? 0)),
                losses: Math.max(0, Math.round(entry.losses ?? 0)),
                draws: Math.max(0, Math.round(entry.draws ?? 0)),
              });
            }
          }
        }
      }
    } catch {
      // Ignore corrupt persisted snapshot and start clean in memory.
    }
  }

  function get(playerId) {
    const id = sanitizePlayerId(playerId);
    let entry = ratings.get(id);
    if (!entry) {
      entry = { mmr: DEFAULT_ELO, wins: 0, losses: 0, draws: 0 };
      ratings.set(id, entry);
    }
    return entry;
  }

  function persist() {
    if (!mmrFile) return;
    try {
      const dir = path.dirname(mmrFile);
      fs.mkdirSync(dir, { recursive: true });
      const data = {
        v: 1,
        updatedAt: new Date().toISOString(),
        ratings: Object.fromEntries(ratings.entries()),
      };
      const tmp = `${mmrFile}.tmp.${process.pid}.${crypto.randomBytes(4).toString('hex')}`;
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
      fs.renameSync(tmp, mmrFile);
    } catch {
      // Keep server healthy even if filesystem persistence fails.
    }
  }

  function recordMatch(seats, result) {
    if (result !== -1 && result !== 0 && result !== 1) return {};
    const teamRatings = [0, 1].map((team) => {
      const teamSeats = seats.filter((s) => s.team === team);
      if (teamSeats.length === 0) return DEFAULT_ELO;
      const sum = teamSeats.reduce((acc, s) => acc + get(s.playerId).mmr, 0);
      return sum / teamSeats.length;
    });
    const expectedA = 1 / (1 + 10 ** ((teamRatings[1] - teamRatings[0]) / 400));
    const scoreA = result === 1 ? 1 : result === -1 ? 0 : 0.5;
    const deltaA = Math.round(ELO_K * (scoreA - expectedA));
    const deltas = { 0: deltaA, 1: -deltaA };
    const updates = {};

    for (const seat of seats) {
      const entry = get(seat.playerId);
      const outcome = computeSquadOutcome({ result }, seat.team);
      const before = entry.mmr;
      const delta = deltas[seat.team];
      entry.mmr = Math.max(100, entry.mmr + delta);
      if (outcome.won) entry.wins += 1;
      else if (outcome.lost) entry.losses += 1;
      else if (outcome.draw) entry.draws += 1;
      updates[seat.label] = {
        playerId: seat.playerId,
        before,
        after: entry.mmr,
        delta: entry.mmr - before,
      };
    }
    persist();
    return updates;
  }

  return { get, recordMatch, persist, size: () => ratings.size };
}

// --- HMAC-SHA256 Seat Token Helper ---

function createSeatTokenSigner(secret) {
  const key = secret || crypto.randomBytes(32);

  function sign(payload) {
    const body = b64UrlEncode(Buffer.from(JSON.stringify(payload), 'utf8'));
    const sig = b64UrlEncode(crypto.createHmac('sha256', key).update(body).digest());
    return `${body}.${sig}`;
  }

  function verify(token) {
    if (typeof token !== 'string') return null;
    const dot = token.indexOf('.');
    if (dot <= 0 || dot !== token.lastIndexOf('.')) return null;
    const body = token.slice(0, dot);
    const sigStr = token.slice(dot + 1);
    const actualSig = b64UrlDecode(sigStr);
    if (!actualSig || b64UrlEncode(actualSig) !== sigStr) return null;
    const expectedSig = crypto.createHmac('sha256', key).update(body).digest();
    if (actualSig.length !== expectedSig.length) return null;
    if (!crypto.timingSafeEqual(actualSig, expectedSig)) return null;
    const bodyBuf = b64UrlDecode(body);
    if (!bodyBuf) return null;
    try {
      const parsed = JSON.parse(bodyBuf.toString('utf8'));
      if (!parsed || typeof parsed.roomCode !== 'string' || typeof parsed.label !== 'string' || typeof parsed.playerId !== 'string') {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  return { sign, verify };
}

function cloneForRewind(match) {
  return {
    frame: match.frame,
    time: match.time,
    fighters: match.fighters.map((u) => ({
      label: u.label,
      team: u.team,
      x: u.x,
      y: u.y,
      angle: u.angle,
      hp: u.hp,
      parryLeft: u.parryLeft ?? 0,
      dashLeft: u.dashLeft ?? 0,
      guard: u.guard ?? 'weapon',
    })),
    shots: match.shots.map((s) => ({
      x: s.x,
      y: s.y,
      dx: s.dx,
      dy: s.dy,
      team: s.team,
      kind: s.kind,
      amount: s.amount,
      reflected: Boolean(s.reflected),
      remaining: s.remaining,
    })),
  };
}

function containsMidMatchLoadoutAttempt(raw) {
  if (!raw || typeof raw !== 'object') return false;
  for (const key of ['loadout', 'weapon', 'armor', 'form', 'skin']) {
    if (Object.hasOwn(raw, key) && raw[key] !== undefined) return true;
  }
  return false;
}

function isActiveInput(inp) {
  return Boolean(
    Math.abs(inp.x) > 0.01 ||
      Math.abs(inp.y) > 0.01 ||
      inp.attack ||
      inp.parry ||
      inp.dash ||
      inp.cast ||
      inp.command ||
      inp.lock,
  );
}

// --- Authoritative Server Factory ---

export function createAshenServer(opts = {}) {
  const host = opts.host ?? process.env.HOST ?? '127.0.0.1';
  const port = opts.port !== undefined ? Number(opts.port) : Number(process.env.PORT ?? 8787);
  const serveDocs = opts.serveDocs !== undefined ? Boolean(opts.serveDocs) : process.env.ASHEN_SERVE_DOCS === '1';
  const docsDir = path.resolve(opts.docsDir ?? DEFAULT_DOCS_DIR);
  const extraOrigins = parseAllowedOrigins(opts.allowedOrigins ?? process.env.ASHEN_ALLOWED_ORIGINS);
  const secretRaw = opts.secret ?? process.env.ASHEN_SECRET;
  const secretKey = secretRaw ? Buffer.from(String(secretRaw), 'utf8') : crypto.randomBytes(32);
  const mmrFile = opts.mmrFile ?? process.env.ASHEN_MMR_FILE ?? null;
  const maxConnectionsPerIp = Math.max(2, Number(opts.maxConnectionsPerIp ?? process.env.ASHEN_MAX_CONN_PER_IP ?? 16));
  const maxMsgsPerSec = Math.max(10, Number(opts.maxMsgsPerSec ?? MAX_MSGS_PER_SEC));
  const maxFrameBytes = Math.max(256, Math.min(65536, Number(opts.maxFrameBytes ?? MAX_FRAME_BYTES)));
  const reconnectGraceMs = Math.max(200, Number(opts.reconnectGraceMs ?? RECONNECT_GRACE_MS));
  const afkTakeoverMs = Math.max(200, Number(opts.afkTakeoverMs ?? AFK_TAKEOVER_MS));
  const tickMs = Number.isFinite(opts.tickMs) && opts.tickMs > 0 ? opts.tickMs : 1000 / TICK_HZ;
  const lagCompMaxMs = Math.max(0, Math.min(LAG_COMP_MAX_MS, Number(opts.lagCompMaxMs ?? LAG_COMP_MAX_MS)));

  const signer = createSeatTokenSigner(secretKey);
  const mmr = createMmrTracker(mmrFile);
  const startedAtMs = Date.now();

  const clients = new Set();
  const ipCounts = new Map();
  const rooms = new Map();
  const queues = new Map(MODES.map((m) => [m, []]));
  const stats = {
    rejectedLoadoutAttempts: 0,
    rateLimitDrops: 0,
    rewindValidations: 0,
    matchesFinished: 0,
  };

  let closed = false;

  function sendToClient(client, obj) {
    if (!client || client.closed || client.socket.destroyed || !client.socket.writable) return false;
    const text = JSON.stringify(obj);
    const frame = encodeWsFrame(0x01, Buffer.from(text, 'utf8'));
    try {
      client.socket.write(frame);
      return true;
    } catch {
      return false;
    }
  }

  function closeClient(client, code = 1000, reason = '') {
    if (!client || client.closed) return;
    client.closed = true;
    try {
      if (!client.socket.destroyed && client.socket.writable) {
        client.socket.write(encodeWsFrame(0x08, encodeWsClosePayload(code, reason)));
        client.socket.end();
      }
    } catch {
      // Ignore write failures during teardown.
    }
    setTimeout(() => {
      try {
        if (!client.socket.destroyed) client.socket.destroy();
      } catch {
        // Ignore.
      }
    }, 50).unref?.();
    cleanupClient(client);
  }

  function removeFromQueues(client) {
    for (const q of queues.values()) {
      const idx = q.indexOf(client);
      if (idx >= 0) q.splice(idx, 1);
    }
  }

  function broadcastRoom(room, obj) {
    for (const seat of room.seats.values()) {
      if (seat.client && seat.connected) {
        sendToClient(seat.client, obj);
      }
    }
  }

  function serializeRoomState(room, viewerSeat = null) {
    const seats = Array.from(room.seats.values()).map((s) => ({
      label: s.label,
      team: s.team,
      playerId: s.playerId,
      name: s.name,
      mmr: mmr.get(s.playerId).mmr,
      loadout: room.lockedLoadouts ? room.lockedLoadouts[s.label] : s.loadout,
      connected: s.connected,
      afkBot: s.afkBot,
      host: room.hostLabel === s.label,
      ackSeq: s.ackSeq,
    }));
    const payload = {
      type: OPCODE.ROOM_STATE,
      code: room.code,
      mode: room.mode,
      variant: room.variant,
      status: room.status,
      hostLabel: room.hostLabel,
      lockedLoadouts: Boolean(room.lockedLoadouts),
      seats,
      maxHumans: MODE_ALL_HUMAN_COUNT[room.mode],
      protocol: PROTOCOL_VERSION,
      tickHz: TICK_HZ,
      snapshotHz: SNAPSHOT_HZ,
    };
    if (viewerSeat) {
      payload.label = viewerSeat.label;
      payload.team = viewerSeat.team;
      payload.seatToken = viewerSeat.token;
    }
    return payload;
  }

  function broadcastRoomState(room) {
    for (const seat of room.seats.values()) {
      if (seat.client && seat.connected) {
        sendToClient(seat.client, serializeRoomState(room, seat));
      }
    }
  }

  function destroyRoom(room) {
    if (room.tickTimer) {
      clearInterval(room.tickTimer);
      room.tickTimer = null;
    }
    if (room.cleanupTimer) {
      clearTimeout(room.cleanupTimer);
      room.cleanupTimer = null;
    }
    for (const seat of room.seats.values()) {
      if (seat.graceTimer) {
        clearTimeout(seat.graceTimer);
        seat.graceTimer = null;
      }
      if (seat.client && seat.client.roomCode === room.code) {
        seat.client.roomCode = null;
        seat.client.seatLabel = null;
      }
    }
    rooms.delete(room.code);
  }

  function pickSeatLabel(room, preferredTeam) {
    const teamOrder = preferredTeam === 1 || preferredTeam === 'B' ? [1, 0] : [0, 1];
    for (const team of teamOrder) {
      const candidates = MODE_HUMAN_LABELS[room.mode][team];
      for (const label of candidates) {
        if (!room.seats.has(label)) return { label, team };
      }
    }
    return null;
  }

  function createSeat(room, client, label, team, loadout, playerId, name) {
    const seat = {
      label,
      team,
      playerId,
      name,
      loadout: sanitizeLoadout(loadout),
      client,
      connected: true,
      afkBot: false,
      lastInput: null,
      lastActiveAt: Date.now(),
      ackSeq: 0,
      lastSentAckSeq: -1,
      needsKeyframe: true,
      disconnectedAt: null,
      graceTimer: null,
      pendingParryRewind: null,
    };
    room.seats.set(label, seat);
    client.roomCode = room.code;
    client.seatLabel = label;
    client.playerId = playerId;
    const token = signer.sign({
      roomCode: room.code,
      label,
      playerId,
      team,
      iat: Date.now(),
    });
    seat.token = token;
    return { seat, token };
  }

  function createRoom({ mode = '4v4', variant = 'standard', seed = null }) {
    const validMode = MODES.includes(mode) ? mode : '4v4';
    const validVariant = arenaVariants.includes(variant) ? variant : 'standard';
    const code = generateRoomCode(rooms);
    const room = {
      code,
      mode: validMode,
      variant: validVariant,
      seed: Number.isSafeInteger(seed) && seed > 0 ? seed >>> 0 : (crypto.randomBytes(4).readUInt32BE(0) || 1),
      status: 'lobby',
      hostLabel: null,
      seats: new Map(),
      lockedLoadouts: null,
      match: null,
      prevSnapshotState: null,
      rewindBuffer: [],
      pendingCues: [],
      snapshotSeq: 0,
      tickTimer: null,
      cleanupTimer: null,
      rejectedLoadoutChanges: 0,
      receipt: null,
      mmrUpdates: null,
      createdAt: Date.now(),
    };
    rooms.set(code, room);
    return room;
  }

  function validateLagCompParry(room, seat, inp) {
    if (!inp.parry || !room.match || room.rewindBuffer.length === 0) return false;
    const fighter = room.match.fighters.find((f) => f.label === seat.label);
    if (!fighter || fighter.hp <= 0 || (fighter.parryCooldown ?? 0) > 0) return false;

    const rttBudget = Number.isFinite(seat.client?.rttMs)
      ? Math.min(lagCompMaxMs, Math.max(0, seat.client.rttMs * 0.5))
      : 0;
    const targetTime = room.match.time - rttBudget / 1000;

    let closestFrame = room.rewindBuffer[room.rewindBuffer.length - 1];
    let bestDiff = Infinity;
    for (const frame of room.rewindBuffer) {
      const diff = Math.abs(frame.time - targetTime);
      if (diff < bestDiff) {
        bestDiff = diff;
        closestFrame = frame;
      }
    }
    const histUnit = closestFrame.fighters.find((u) => u.label === seat.label);
    if (!histUnit || histUnit.hp <= 0) return false;

    // Check if any incoming enemy shot was inside a fair rewind window around histUnit.
    for (const shot of closestFrame.shots) {
      if (shot.team === histUnit.team || shot.reflected) continue;
      const dist = distance(histUnit, shot);
      if (dist <= 48 && squadSweep(shot, shot.x + shot.dx * 24, shot.y + shot.dy * 24, histUnit, 34)) {
        stats.rewindValidations += 1;
        return true;
      }
    }
    return false;
  }

  function finishRoomMatch(room) {
    if (room.status === 'finished') return;
    room.status = 'finished';
    if (room.tickTimer) {
      clearInterval(room.tickTimer);
      room.tickTimer = null;
    }
    const match = room.match;
    const seats = Array.from(room.seats.values());
    const mmrUpdates = mmr.recordMatch(seats, match.result);
    room.mmrUpdates = mmrUpdates;

    const summary = {
      protocol: PROTOCOL_VERSION,
      roomCode: room.code,
      mode: room.mode,
      variant: match.variant,
      seed: room.seed,
      durationSec: Number(match.time.toFixed(2)),
      frames: match.frame,
      result: match.result,
      deflections: match.deflections,
      intercepts: match.intercepts,
      combos: match.combos,
      lockedLoadoutsHash: sha256Hex(JSON.stringify(room.lockedLoadouts)),
      fighters: match.fighters.map((u) => ({
        label: u.label,
        team: u.team,
        hp: u.hp,
        weapon: u.weapon,
        armor: u.armor,
        form: u.form,
        personalDeflections: u.personalDeflections ?? 0,
      })),
      players: seats.map((s) => ({
        label: s.label,
        team: s.team,
        playerId: s.playerId,
        outcome: computeSquadOutcome(match, s.team),
        mmr: mmrUpdates[s.label] ?? null,
      })),
    };

    const receipt = createComputeReceipt('ashen-match-result', summary);
    room.receipt = receipt;
    stats.matchesFinished += 1;

    broadcastRoom(room, {
      type: OPCODE.EVENT,
      event: 'match_end',
      code: room.code,
      result: match.result,
      durationSec: summary.durationSec,
      receipt,
      mmrUpdates,
      rejectedLoadoutChanges: room.rejectedLoadoutChanges,
    });
    broadcastRoomState(room);

    if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
    room.cleanupTimer = setTimeout(() => destroyRoom(room), 60_000);
    room.cleanupTimer.unref?.();
  }

  function buildRemoteActions(room, nowMs) {
    const remote = {};
    for (const seat of room.seats.values()) {
      if (!seat.connected) continue;
      if (!seat.afkBot && nowMs - seat.lastActiveAt >= afkTakeoverMs) {
        seat.afkBot = true;
        broadcastRoom(room, {
          type: OPCODE.EVENT,
          event: 'afk_takeover',
          label: seat.label,
          afkMs: afkTakeoverMs,
        });
      }
      if (seat.afkBot) continue;
      if (seat.lastInput) {
        const inp = seat.lastInput;
        remote[seat.label] = {
          x: inp.x,
          y: inp.y,
          aim: inp.aim,
          attack: inp.attack,
          parry: inp.parry ? (inp.guard === 'shield' ? 'shield' : 'weapon') : undefined,
          guard: inp.guard,
          dash: inp.dash,
          cast: inp.cast ? (inp.spell || 'arcane') : undefined,
          lock: inp.lock,
          command: inp.command,
          order: inp.command === 'focus' || inp.command === 'retreat' ? inp.command : undefined,
          cover: inp.command === 'cover',
          protect: inp.protect,
        };
        // Consume edge-triggered actions after processing 1 tick so packets aren't repeated endlessly.
        seat.lastInput = {
          ...inp,
          attack: false,
          parry: false,
          dash: false,
          cast: false,
          lock: undefined,
          command: undefined,
          protect: undefined,
        };
      }
    }
    return remote;
  }

  function tickRoom(room) {
    if (closed || room.status !== 'playing' || !room.match) return;
    const nowMs = Date.now();
    const remote = buildRemoteActions(room, nowMs);

    stepSquad(room.match, {}, [], 'arcane', TICK_DT, remote);

    if (room.match.cues.length > 0) {
      for (const cue of room.match.cues) {
        // Keep only rare parry/block cues for wire deltas; clients infer hits/HP drops from fighter deltas.
        if (cue.kind !== 'reflect' && cue.kind !== 'block' && cue.kind !== 'cover') continue;
        if (room.pendingCues.length < 4) room.pendingCues.push(cue);
      }
    }

    room.rewindBuffer.push(cloneForRewind(room.match));
    while (room.rewindBuffer.length > REWIND_BUFFER_TICKS) {
      room.rewindBuffer.shift();
    }

    const shouldBroadcast = room.match.frame % TICKS_PER_SNAPSHOT === 0 || room.match.result !== null;
    if (shouldBroadcast) {
      room.snapshotSeq += 1;
      const savedCues = room.match.cues;
      room.match.cues = [];

      const deltaBase = encodeSnapshot(room.match, room.prevSnapshotState, { seq: room.snapshotSeq });
      // Omit redundant protocol version field on delta packets to stay strictly under 3 KiB/s/player over WS JSON.
      delete deltaBase.v;
      let fullBase = null;

      for (const seat of room.seats.values()) {
        if (!seat.connected || !seat.client) continue;
        const needFull = seat.needsKeyframe || !room.prevSnapshotState;
        if (room.pendingCues.length > 0) {
          const ownCue = room.pendingCues.find((c) => c.unit === seat.label || c.target === seat.label);
          if (ownCue) {
            sendToClient(seat.client, { type: OPCODE.EVENT, event: 'combat_cue', cue: ownCue });
          }
        }
        if (needFull) {
          if (!fullBase) fullBase = encodeSnapshot(room.match, null, { seq: room.snapshotSeq });
          seat.needsKeyframe = false;
          seat.lastSentAckSeq = seat.ackSeq;
          sendToClient(seat.client, { ...fullBase, ak: seat.ackSeq });
          continue;
        }
        // Bare encodeSnapshot delta object (no "type":"snapshot", scalar ak when changed) -> ~2.6-2.75 KiB/s/player @ 20 Hz!
        const pkt = { ...deltaBase };
        if (seat.ackSeq !== seat.lastSentAckSeq) {
          pkt.ak = seat.ackSeq;
          seat.lastSentAckSeq = seat.ackSeq;
        }
        sendToClient(seat.client, pkt);
      }

      room.match.cues = savedCues;
      room.pendingCues = [];
      room.prevSnapshotState = {
        time: room.match.time,
        result: room.match.result,
        deflections: room.match.deflections,
        intercepts: room.match.intercepts,
        combos: room.match.combos,
        fighters: room.match.fighters.map((u) => ({ ...u })),
        shots: room.match.shots.map((s) => ({ ...s })),
      };
    }

    if (room.match.result !== null) {
      finishRoomMatch(room);
    }
  }

  function startRoomMatch(room) {
    if (room.status !== 'lobby') return false;
    // LOCKED LOADOUT: freeze every seat's sanitized loadout before match starts!
    const locked = {};
    for (const [label, seat] of room.seats.entries()) {
      locked[label] = Object.freeze({ ...sanitizeLoadout(seat.loadout) });
      seat.loadout = locked[label];
      seat.lastActiveAt = Date.now();
      seat.afkBot = false;
      seat.needsKeyframe = true;
      seat.lastSentAckSeq = -1;
    }
    room.lockedLoadouts = Object.freeze(locked);
    room.match = createSquadMatch({
      mode: room.mode,
      variant: room.variant,
      seed: room.seed,
      practice: true,
      loadouts: room.lockedLoadouts,
    });
    room.prevSnapshotState = null;
    room.rewindBuffer = [cloneForRewind(room.match)];
    room.pendingCues = [];
    room.snapshotSeq = 0;
    room.status = 'playing';

    for (const seat of room.seats.values()) {
      if (!seat.connected || !seat.client) continue;
      sendToClient(seat.client, {
        type: OPCODE.START_MATCH,
        code: room.code,
        mode: room.mode,
        variant: room.variant,
        seed: room.seed,
        lockedLoadouts: room.lockedLoadouts,
        tickHz: TICK_HZ,
        snapshotHz: SNAPSHOT_HZ,
        label: seat.label,
        team: seat.team,
        seatToken: seat.token,
      });
    }
    broadcastRoom(room, {
      type: OPCODE.EVENT,
      event: 'match_start',
      code: room.code,
      mode: room.mode,
      variant: room.variant,
      seed: room.seed,
      lockedLoadouts: room.lockedLoadouts,
      tickHz: TICK_HZ,
      snapshotHz: SNAPSHOT_HZ,
    });
    broadcastRoomState(room);

    // Send initial keyframe immediately so clients render frame 0 with zero delay.
    room.snapshotSeq += 1;
    const initPkt = encodeSnapshot(room.match, null, { seq: room.snapshotSeq });
    for (const seat of room.seats.values()) {
      if (seat.connected && seat.client) {
        seat.needsKeyframe = false;
        seat.lastSentAckSeq = seat.ackSeq;
        sendToClient(seat.client, { type: OPCODE.SNAPSHOT, ...initPkt, ak: { [seat.label]: seat.ackSeq } });
      }
    }
    room.prevSnapshotState = {
      time: room.match.time,
      result: room.match.result,
      deflections: room.match.deflections,
      intercepts: room.match.intercepts,
      combos: room.match.combos,
      fighters: room.match.fighters.map((u) => ({ ...u })),
      shots: room.match.shots.map((s) => ({ ...s })),
    };

    room.tickTimer = setInterval(() => tickRoom(room), tickMs);
    room.tickTimer.unref?.();
    return true;
  }

  function handleDisconnect(client) {
    removeFromQueues(client);
    if (!client.roomCode || !client.seatLabel) return;
    const room = rooms.get(client.roomCode);
    if (!room) return;
    const seat = room.seats.get(client.seatLabel);
    if (!seat || seat.client !== client) return;

    seat.connected = false;
    seat.client = null;
    seat.disconnectedAt = Date.now();
    seat.lastInput = null;

    if (room.status === 'playing') {
      broadcastRoom(room, {
        type: OPCODE.EVENT,
        event: 'player_disconnected',
        label: seat.label,
        graceMs: reconnectGraceMs,
        botTakeover: true,
      });
      if (seat.graceTimer) clearTimeout(seat.graceTimer);
      seat.graceTimer = setTimeout(() => {
        seat.graceTimer = null;
        if (!seat.connected && room.status === 'playing') {
          broadcastRoom(room, {
            type: OPCODE.EVENT,
            event: 'reconnect_expired',
            label: seat.label,
          });
        }
        const anyConnected = Array.from(room.seats.values()).some((s) => s.connected);
        if (!anyConnected) destroyRoom(room);
      }, reconnectGraceMs);
      seat.graceTimer.unref?.();
    } else if (room.status === 'lobby') {
      room.seats.delete(seat.label);
      if (room.seats.size === 0) {
        destroyRoom(room);
      } else {
        if (room.hostLabel === seat.label) {
          room.hostLabel = room.seats.keys().next().value;
        }
        broadcastRoomState(room);
      }
    }
  }

  function cleanupClient(client) {
    if (!clients.has(client)) return;
    clients.delete(client);
    const count = ipCounts.get(client.ip) ?? 1;
    if (count <= 1) ipCounts.delete(client.ip);
    else ipCounts.set(client.ip, count - 1);
    handleDisconnect(client);
  }

  function checkRateLimit(client) {
    const now = Date.now();
    const cutoff = now - 1000;
    const stamps = client.msgTimestamps;
    while (stamps.length > 0 && stamps[0] <= cutoff) {
      stamps.shift();
    }
    stamps.push(now);
    if (stamps.length > maxMsgsPerSec * 3) {
      stats.rateLimitDrops += 1;
      closeClient(client, 1008, 'Rate limit exceeded');
      return false;
    }
    if (stamps.length > maxMsgsPerSec) {
      stats.rateLimitDrops += 1;
      if (now - client.lastRateWarnAt >= 500) {
        client.lastRateWarnAt = now;
        sendToClient(client, {
          type: OPCODE.EVENT,
          event: 'rate_limited',
          limit: maxMsgsPerSec,
        });
      }
      return false;
    }
    return true;
  }

  function rejectMidMatchLoadout(client, room, source = 'input') {
    room.rejectedLoadoutChanges += 1;
    stats.rejectedLoadoutAttempts += 1;
    const locked = room.lockedLoadouts?.[client.seatLabel] ?? null;
    sendToClient(client, {
      type: OPCODE.EVENT,
      event: 'warning',
      code: 'loadout_locked',
      source,
      message: 'Loadout is locked after match start; change rejected.',
      lockedLoadout: locked,
    });
  }

  function handleMessage(client, rawText) {
    if (!checkRateLimit(client)) return;
    let msg;
    try {
      msg = JSON.parse(rawText);
    } catch {
      sendToClient(client, { type: OPCODE.ERROR, code: 'invalid_json', message: 'Expected valid JSON object.' });
      return;
    }
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') {
      sendToClient(client, { type: OPCODE.ERROR, code: 'invalid_message', message: 'Missing message type.' });
      return;
    }

    const type = msg.type;

    if (type === OPCODE.PING) {
      const ts = Number.isFinite(msg.t) ? msg.t : Date.now();
      sendToClient(client, { type: OPCODE.PONG, t: ts, serverTime: Date.now() });
      if (Number.isFinite(msg.rttMs) && msg.rttMs >= 0 && msg.rttMs <= 2000) {
        client.rttMs = msg.rttMs;
      }
      return;
    }

    if (type === OPCODE.HELLO) {
      if (msg.playerId) client.playerId = sanitizePlayerId(msg.playerId);
      if (msg.name) client.name = sanitizeName(msg.name, client.name);
      sendToClient(client, {
        type: OPCODE.WELCOME,
        protocol: PROTOCOL_VERSION,
        playerId: client.playerId,
        name: client.name,
        mmr: mmr.get(client.playerId).mmr,
        modes: MODES,
        tickHz: TICK_HZ,
        snapshotHz: SNAPSHOT_HZ,
        lagCompMaxMs,
        reconnectGraceMs,
        afkTakeoverMs,
      });
      return;
    }

    if (type === OPCODE.RECONNECT) {
      const claims = signer.verify(msg.token);
      if (!claims) {
        sendToClient(client, { type: OPCODE.ERROR, code: 'invalid_token', message: 'Invalid or tampered seat token.' });
        return;
      }
      const room = rooms.get(claims.roomCode);
      if (!room) {
        sendToClient(client, { type: OPCODE.ERROR, code: 'room_expired', message: 'Room no longer exists.' });
        return;
      }
      const seat = room.seats.get(claims.label);
      if (!seat || seat.playerId !== claims.playerId) {
        sendToClient(client, { type: OPCODE.ERROR, code: 'seat_mismatch', message: 'Seat ownership mismatch.' });
        return;
      }
      if (seat.graceTimer) {
        clearTimeout(seat.graceTimer);
        seat.graceTimer = null;
      }
      if (seat.client && seat.client !== client) {
        closeClient(seat.client, 1000, 'Replaced by reconnect');
      }
      seat.client = client;
      seat.connected = true;
      seat.disconnectedAt = null;
      seat.afkBot = false;
      seat.lastActiveAt = Date.now();
      seat.needsKeyframe = true;
      seat.lastSentAckSeq = -1;
      client.roomCode = room.code;
      client.seatLabel = seat.label;
      client.playerId = seat.playerId;

      sendToClient(client, {
        type: OPCODE.WELCOME,
        protocol: PROTOCOL_VERSION,
        reconnected: true,
        code: room.code,
        label: seat.label,
        team: seat.team,
        playerId: seat.playerId,
        token: msg.token,
        lockedLoadout: room.lockedLoadouts?.[seat.label] ?? seat.loadout,
        mmr: mmr.get(seat.playerId).mmr,
      });
      broadcastRoom(room, {
        type: OPCODE.EVENT,
        event: 'player_reconnected',
        label: seat.label,
      });
      sendToClient(client, serializeRoomState(room, seat));
      if (room.match && room.status === 'playing') {
        room.snapshotSeq += 1;
        const initPkt = encodeSnapshot(room.match, null, { seq: room.snapshotSeq });
        seat.needsKeyframe = false;
        seat.lastSentAckSeq = seat.ackSeq;
        sendToClient(client, { type: OPCODE.SNAPSHOT, ...initPkt, ak: { [seat.label]: seat.ackSeq } });
      }
      return;
    }

    if (type === OPCODE.CREATE_ROOM) {
      if (client.roomCode) handleDisconnect(client);
      removeFromQueues(client);
      const playerId = sanitizePlayerId(msg.playerId ?? client.playerId);
      const name = sanitizeName(msg.name, client.name);
      const room = createRoom({ mode: msg.mode, variant: msg.variant, seed: msg.seed });
      const picked = pickSeatLabel(room, msg.team);
      const { seat, token } = createSeat(room, client, picked.label, picked.team, msg.loadout, playerId, name);
      room.hostLabel = seat.label;

      sendToClient(client, {
        type: OPCODE.WELCOME,
        protocol: PROTOCOL_VERSION,
        code: room.code,
        label: seat.label,
        team: seat.team,
        token,
        host: true,
        playerId,
        mmr: mmr.get(playerId).mmr,
      });
      sendToClient(client, serializeRoomState(room, seat));
      return;
    }

    if (type === OPCODE.JOIN_ROOM) {
      const code = typeof msg.code === 'string' ? msg.code.trim().toUpperCase() : '';
      const room = rooms.get(code);
      if (!room) {
        sendToClient(client, { type: OPCODE.ERROR, code: 'room_not_found', message: `Room ${code} not found.` });
        return;
      }
      if (room.status !== 'lobby') {
        sendToClient(client, { type: OPCODE.ERROR, code: 'match_started', message: 'Match already started.' });
        return;
      }
      const picked = pickSeatLabel(room, msg.team);
      if (!picked) {
        sendToClient(client, { type: OPCODE.ERROR, code: 'room_full', message: 'Room is full.' });
        return;
      }
      if (client.roomCode) handleDisconnect(client);
      removeFromQueues(client);
      const playerId = sanitizePlayerId(msg.playerId ?? client.playerId);
      const name = sanitizeName(msg.name, client.name);
      const { seat, token } = createSeat(room, client, picked.label, picked.team, msg.loadout, playerId, name);

      sendToClient(client, {
        type: OPCODE.WELCOME,
        protocol: PROTOCOL_VERSION,
        code: room.code,
        label: seat.label,
        team: seat.team,
        token,
        host: false,
        playerId,
        mmr: mmr.get(playerId).mmr,
      });
      broadcastRoomState(room);
      return;
    }

    if (type === OPCODE.QUEUE_JOIN) {
      const mode = MODES.includes(msg.mode) ? msg.mode : '4v4';
      if (msg.playerId) client.playerId = sanitizePlayerId(msg.playerId);
      if (msg.name) client.name = sanitizeName(msg.name, client.name);
      client.queuedLoadout = sanitizeLoadout(msg.loadout);

      if (msg.botFill === true) {
        if (client.roomCode) handleDisconnect(client);
        removeFromQueues(client);
        const room = createRoom({ mode, variant: msg.variant, seed: msg.seed });
        const picked = pickSeatLabel(room, 0);
        const { seat, token } = createSeat(room, client, picked.label, picked.team, client.queuedLoadout, client.playerId, client.name);
        room.hostLabel = seat.label;
        sendToClient(client, {
          type: OPCODE.WELCOME,
          protocol: PROTOCOL_VERSION,
          code: room.code,
          label: seat.label,
          team: seat.team,
          token,
          host: true,
          botFill: true,
          playerId: client.playerId,
          mmr: mmr.get(client.playerId).mmr,
        });
        startRoomMatch(room);
        return;
      }

      removeFromQueues(client);
      const queue = queues.get(mode);
      queue.push(client);
      sendToClient(client, {
        type: OPCODE.EVENT,
        event: 'queue_status',
        mode,
        waiting: queue.length,
        needed: MODE_ALL_HUMAN_COUNT[mode],
      });

      const needed = MODE_ALL_HUMAN_COUNT[mode];
      if (queue.length >= needed) {
        const matched = queue.splice(0, needed);
        const room = createRoom({ mode, variant: 'standard' });
        matched.forEach((c, idx) => {
          const team = idx % 2 === 0 ? 0 : 1;
          const picked = pickSeatLabel(room, team);
          const { seat, token } = createSeat(room, c, picked.label, picked.team, c.queuedLoadout, c.playerId, c.name);
          if (idx === 0) room.hostLabel = seat.label;
          sendToClient(c, {
            type: OPCODE.WELCOME,
            protocol: PROTOCOL_VERSION,
            code: room.code,
            label: seat.label,
            team: seat.team,
            token,
            host: idx === 0,
            playerId: c.playerId,
            mmr: mmr.get(c.playerId).mmr,
          });
        });
        startRoomMatch(room);
      }
      return;
    }

    if (type === OPCODE.QUEUE_LEAVE) {
      removeFromQueues(client);
      sendToClient(client, { type: OPCODE.EVENT, event: 'queue_left' });
      return;
    }

    if (type === OPCODE.LEAVE) {
      handleDisconnect(client);
      sendToClient(client, { type: OPCODE.EVENT, event: 'left_room' });
      return;
    }

    // Room-scoped actions below
    const room = client.roomCode ? rooms.get(client.roomCode) : null;
    if (!room) {
      sendToClient(client, { type: OPCODE.ERROR, code: 'not_in_room', message: 'Join or create a room first.' });
      return;
    }
    const seat = room.seats.get(client.seatLabel);
    if (!seat) {
      sendToClient(client, { type: OPCODE.ERROR, code: 'no_seat', message: 'Seat not found.' });
      return;
    }

    if (type === 'set_loadout') {
      if (room.status !== 'lobby') {
        rejectMidMatchLoadout(client, room, 'set_loadout');
        sendToClient(client, { type: OPCODE.ERROR, code: 'loadout_locked', message: 'Cannot change loadout after match start.' });
        return;
      }
      seat.loadout = sanitizeLoadout(msg.loadout ?? msg);
      broadcastRoomState(room);
      return;
    }

    if (type === 'switch_team') {
      if (room.status !== 'lobby') {
        sendToClient(client, { type: OPCODE.ERROR, code: 'match_started', message: 'Cannot switch team during match.' });
        return;
      }
      const targetTeam = msg.team === 1 || msg.team === 'B' ? 1 : 0;
      const candidates = MODE_HUMAN_LABELS[room.mode][targetTeam];
      const nextLabel = candidates.find((lb) => !room.seats.has(lb));
      if (!nextLabel) {
        sendToClient(client, { type: OPCODE.ERROR, code: 'team_full', message: 'Target team is full.' });
        return;
      }
      room.seats.delete(seat.label);
      if (room.hostLabel === seat.label) room.hostLabel = nextLabel;
      seat.label = nextLabel;
      seat.team = targetTeam;
      room.seats.set(nextLabel, seat);
      client.seatLabel = nextLabel;
      const token = signer.sign({
        roomCode: room.code,
        label: nextLabel,
        playerId: seat.playerId,
        team: targetTeam,
        iat: Date.now(),
      });
      seat.token = token;
      sendToClient(client, {
        type: OPCODE.WELCOME,
        protocol: PROTOCOL_VERSION,
        code: room.code,
        label: nextLabel,
        team: targetTeam,
        token,
        host: room.hostLabel === nextLabel,
        playerId: seat.playerId,
        mmr: mmr.get(seat.playerId).mmr,
      });
      broadcastRoomState(room);
      return;
    }

    if (type === OPCODE.START_MATCH) {
      if (room.status !== 'lobby') {
        sendToClient(client, { type: OPCODE.ERROR, code: 'already_started', message: 'Match already started.' });
        return;
      }
      if (room.hostLabel !== seat.label) {
        sendToClient(client, { type: OPCODE.ERROR, code: 'not_host', message: 'Only the host can start the match.' });
        return;
      }
      if (arenaVariants.includes(msg.variant)) room.variant = msg.variant;
      startRoomMatch(room);
      return;
    }

    if (type === OPCODE.INPUT) {
      if (room.status !== 'playing') return;
      if (containsMidMatchLoadoutAttempt(msg)) {
        rejectMidMatchLoadout(client, room, 'input');
      }
      const clean = sanitizeInputPacket(msg, seat.ackSeq + 1);
      if (clean.seq > seat.ackSeq) {
        seat.ackSeq = clean.seq;
      }
      if (clean.parry) {
        validateLagCompParry(room, seat, clean);
      }
      seat.lastInput = clean;
      if (isActiveInput(clean)) {
        seat.lastActiveAt = Date.now();
        if (seat.afkBot) {
          seat.afkBot = false;
          broadcastRoom(room, {
            type: OPCODE.EVENT,
            event: 'afk_resumed',
            label: seat.label,
          });
        }
      }
      return;
    }

    sendToClient(client, { type: OPCODE.ERROR, code: 'unknown_type', message: `Unsupported type: ${type}` });
  }

  function handleUpgrade(req, socket, head) {
    socket.on('error', () => {
      // Prevent unhandled socket errors from crashing process.
    });

    let url;
    try {
      url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    } catch {
      socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      return;
    }
    if (url.pathname !== '/ws') {
      socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      return;
    }
    if (!isOriginAllowed(req, extraOrigins)) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }

    const upgradeHeader = String(req.headers.upgrade || '').toLowerCase();
    const versionHeader = String(req.headers['sec-websocket-version'] || '');
    const keyHeader = req.headers['sec-websocket-key'];
    if (upgradeHeader !== 'websocket' || versionHeader !== '13' || typeof keyHeader !== 'string' || keyHeader.trim().length < 16) {
      socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      return;
    }

    const ip = normalizeClientIp(req);
    const activeForIp = ipCounts.get(ip) ?? 0;
    if (activeForIp >= maxConnectionsPerIp) {
      socket.end('HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\n\r\n');
      return;
    }

    const accept = crypto
      .createHash('sha1')
      .update(keyHeader.trim() + WS_GUID)
      .digest('base64');

    const headers = [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
      'X-Content-Type-Options: nosniff',
      '\r\n',
    ];
    socket.write(headers.join('\r\n'));

    ipCounts.set(ip, activeForIp + 1);
    const client = {
      id: crypto.randomBytes(6).toString('hex'),
      playerId: `p_${crypto.randomBytes(5).toString('hex')}`,
      name: 'Duelist',
      ip,
      socket,
      closed: false,
      roomCode: null,
      seatLabel: null,
      queuedLoadout: sanitizeLoadout(null),
      msgTimestamps: [],
      lastRateWarnAt: 0,
      rttMs: 0,
    };
    clients.add(client);

    const parse = createWsParser({
      maxFrameBytes,
      onMessage: (text) => handleMessage(client, text),
      onPing: (payload) => {
        if (!client.closed && !client.socket.destroyed && client.socket.writable) {
          client.socket.write(encodeWsFrame(0x0a, payload));
        }
      },
      onPong: () => {},
      onClose: (code) => closeClient(client, code),
      onProtocolError: (code, reason) => closeClient(client, code, reason),
    });

    socket.on('data', parse);
    socket.on('close', () => cleanupClient(client));
    socket.on('end', () => cleanupClient(client));
    if (head && head.length > 0) parse(head);
  }

  function serveStaticDoc(req, res, rawPathname) {
    if (hasPathTraversal(rawPathname)) {
      sendJson(res, 403, { error: 'forbidden_path' });
      return;
    }
    if (!serveDocs) {
      sendJson(res, 404, { error: 'not_found' });
      return;
    }
    let decoded;
    try {
      decoded = decodeURIComponent(rawPathname);
    } catch {
      sendJson(res, 400, { error: 'bad_path' });
      return;
    }
    if (decoded === '/') decoded = '/games/ashen-veil/Ashen_Veil_Arene_4v4.html';
    const rel = decoded.replace(/^\/+/, '');
    const candidate = path.resolve(docsDir, rel);
    if (candidate !== docsDir && !candidate.startsWith(docsDir + path.sep)) {
      sendJson(res, 403, { error: 'forbidden_path' });
      return;
    }
    let stat;
    try {
      stat = fs.statSync(candidate);
      if (stat.isDirectory()) {
        const idxPath = path.join(candidate, 'index.html');
        stat = fs.statSync(idxPath);
        return streamFile(req, res, idxPath, stat);
      }
      const realDocs = fs.realpathSync(docsDir);
      const realTarget = fs.realpathSync(candidate);
      if (realTarget !== realDocs && !realTarget.startsWith(realDocs + path.sep)) {
        sendJson(res, 403, { error: 'forbidden_path' });
        return;
      }
      return streamFile(req, res, realTarget, stat);
    } catch {
      sendJson(res, 404, { error: 'not_found' });
    }
  }

  function streamFile(req, res, filePath, stat) {
    setSecurityHeaders(res);
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stat.size,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
  }

  const httpServer = http.createServer((req, res) => {
    if (!isOriginAllowed(req, extraOrigins)) {
      sendJson(res, 403, { error: 'forbidden_origin' });
      return;
    }
    const rawReqUrl = String(req.url || '/');
    const rawPathPart = rawReqUrl.split('?')[0];
    if (hasPathTraversal(rawPathPart)) {
      sendJson(res, 403, { error: 'forbidden_path' });
      return;
    }

    let url;
    try {
      url = new URL(rawReqUrl, `http://${req.headers.host || '127.0.0.1'}`);
    } catch {
      sendJson(res, 400, { error: 'bad_request' });
      return;
    }

    if (req.method === 'OPTIONS') {
      setSecurityHeaders(res);
      res.writeHead(204, { Allow: 'GET, HEAD, OPTIONS' });
      res.end();
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendJson(res, 405, { error: 'method_not_allowed' });
      return;
    }

    if (url.pathname === '/health') {
      sendJson(res, 200, {
        ok: true,
        protocol: PROTOCOL_VERSION,
        simTickHz: SIM_TICK_HZ,
        tickHz: TICK_HZ,
        snapshotHz: SNAPSHOT_HZ,
        rooms: rooms.size,
        players: clients.size,
        uptimeSec: Math.round((Date.now() - startedAtMs) / 100) / 10,
        modes: MODES,
        stats,
      });
      return;
    }

    serveStaticDoc(req, res, rawPathPart);
  });

  httpServer.on('upgrade', handleUpgrade);

  function listen() {
    return new Promise((resolve, reject) => {
      const onError = (err) => reject(err);
      httpServer.once('error', onError);
      httpServer.listen(port, host, () => {
        httpServer.removeListener('error', onError);
        const addr = httpServer.address();
        const actualPort = typeof addr === 'object' && addr ? addr.port : port;
        resolve({ host, port: actualPort, url: `http://${host}:${actualPort}` });
      });
    });
  }

  function close() {
    if (closed) return Promise.resolve();
    closed = true;
    for (const room of Array.from(rooms.values())) {
      destroyRoom(room);
    }
    for (const client of Array.from(clients.values())) {
      closeClient(client, 1001, 'Server shutting down');
    }
    return new Promise((resolve) => {
      httpServer.closeAllConnections?.();
      httpServer.close(() => resolve());
    });
  }

  return {
    httpServer,
    listen,
    close,
    getAddress: () => httpServer.address(),
    getStats: () => ({ ...stats, rooms: rooms.size, players: clients.size, mmrPlayers: mmr.size() }),
    getRoom: (code) => rooms.get(String(code || '').toUpperCase()) ?? null,
    getMmr: (playerId) => ({ ...mmr.get(playerId) }),
    signSeatToken: (payload) => signer.sign(payload),
    verifySeatToken: (token) => signer.verify(token),
  };
}

// CLI entrypoint
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = new Set(process.argv.slice(2));
  const serveDocs = args.has('--serve-docs') || process.env.ASHEN_SERVE_DOCS === '1';
  const server = createAshenServer({ serveDocs });
  server
    .listen()
    .then(({ url }) => {
      console.log(`[ashen-server] listening on ${url} (ws: ${url.replace(/^http/, 'ws')}/ws, serveDocs=${serveDocs})`);
    })
    .catch((err) => {
      console.error('[ashen-server] failed to start:', err);
      process.exit(1);
    });

  const shutdown = () => {
    server.close().then(() => process.exit(0));
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
