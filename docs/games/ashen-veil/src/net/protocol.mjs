// Shared zero-DOM client/server PvP wire protocol for Ashen Veil.
// Provides input/loadout sanitization, bitmask delta-quantized snapshots (< 3 KB/s/player @ 20 Hz),
// 100 ms entity interpolation buffer, and deterministic prediction/reconciliation.

import {
  ARENA_WIDTH,
  ARENA_HEIGHT,
  weapons,
  spells,
  gear,
  forms,
  skins,
  arenaVariants,
  squadLabels,
  angleDelta,
  clamp,
} from '../core/sim.mjs';

export const PROTOCOL_VERSION = 1;
export const TICK_HZ = 60;
export const SNAPSHOT_HZ = 20;
export const MAX_FRAME_BYTES = 4096;
export const MAX_MSGS_PER_SEC = 90;
export const LAG_COMP_MAX_MS = 120;
export const RECONNECT_GRACE_MS = 30000;
export const AFK_TAKEOVER_MS = 15000;
export const INTERP_BUFFER_MS = 100;

export const OPCODE = Object.freeze({
  HELLO: 'hello',
  WELCOME: 'welcome',
  CREATE_ROOM: 'create_room',
  JOIN_ROOM: 'join_room',
  QUEUE_JOIN: 'queue_join',
  QUEUE_LEAVE: 'queue_leave',
  ROOM_STATE: 'room_state',
  START_MATCH: 'start_match',
  INPUT: 'input',
  SNAPSHOT: 'snapshot',
  EVENT: 'event',
  RECONNECT: 'reconnect',
  PING: 'ping',
  PONG: 'pong',
  LEAVE: 'leave',
  ERROR: 'error',
});

export const VALID_GUARDS = Object.freeze(['weapon', 'shield']);
export const VALID_LOCK_ENUMS = Object.freeze(['next', 'prev', 'clear']);
export const VALID_COMMANDS = Object.freeze(['cover', 'focus', 'retreat']);

const VALID_LABEL_SET = new Set(squadLabels);
const SHOT_SPEEDS = Object.freeze([510, spells.arcane.speed, spells.ember.speed]);
const INT_TO_SHOT_KIND = Object.freeze([undefined, 'arcane', 'ember']);

// Fighter state flags (packed into 1 byte)
const FLAG_MOVING = 1 << 0;
const FLAG_DASH = 1 << 1;
const FLAG_PARRY = 1 << 2;
const FLAG_SHIELD = 1 << 3;
const FLAG_CAST = 1 << 4;
const FLAG_FLINCH = 1 << 5;
const FLAG_RIPOSTE = 1 << 6;
const FLAG_COVER = 1 << 7;

// Fighter delta bitmask
const D_DX = 1 << 0;
const D_DY = 1 << 1;
const D_DA = 1 << 2;
const D_HP = 1 << 3;
const D_FLAGS = 1 << 4;
const D_PD = 1 << 5;
const D_LOCK = 1 << 6;
const D_CD = 1 << 7;

const q10 = (n) => Math.round((Number.isFinite(n) ? n : 0) * 10);
const q100 = (n) => Math.round((Number.isFinite(n) ? n : 0) * 100);
const r1 = (n) => Math.round((Number.isFinite(n) ? n : 0) * 10) / 10;
const r2 = (n) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
const cd10 = (n) => Math.max(0, Math.min(255, Math.round((Number.isFinite(n) ? n : 0) * 10)));
const wrapPiInt = (d) => {
  let v = d;
  while (v > 314) v -= 628;
  while (v < -314) v += 628;
  return v;
};

function zigzag(n) {
  return ((n << 1) ^ (n >> 31)) >>> 0;
}

function unzigzag(n) {
  return (n >>> 1) ^ -(n & 1);
}

function pushVarint(out, value) {
  let v = value >>> 0;
  while (v > 0x7f) {
    out.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  out.push(v);
}

function readVarint(bytes, cursor) {
  let value = 0;
  let shift = 0;
  for (;;) {
    if (cursor.pos >= bytes.length || shift > 28) {
      throw new RangeError('decodeSnapshot: invalid delta varint');
    }
    const byte = bytes[cursor.pos++];
    value |= (byte & 0x7f) << shift;
    if (!(byte & 0x80)) return value >>> 0;
    shift += 7;
  }
}

function bytesToB64(bytes) {
  if (typeof globalThis.Buffer === 'function') {
    return globalThis.Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function b64ToBytes(str) {
  if (typeof globalThis.Buffer === 'function') {
    const buf = globalThis.Buffer.from(str, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function sanitizeLoadout(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    weapon: Object.hasOwn(weapons, src.weapon) ? src.weapon : 'sword',
    armor: Object.hasOwn(gear, src.armor) ? src.armor : 'tunic',
    form: Object.hasOwn(forms, src.form) ? src.form : 'light',
    spell: Object.hasOwn(spells, src.spell) ? src.spell : 'arcane',
    guard: VALID_GUARDS.includes(src.guard) ? src.guard : 'weapon',
    skin: Object.hasOwn(skins, src.skin) ? src.skin : 'standard',
  };
}

// Strips unknown/illegal fields, clamps movement vector to unit disk, enforces booleans,
// and explicitly DROPS any loadout/equipment fields during an active match (no hot-swap cheat).
export function sanitizeInputPacket(raw, fallbackSeq = 0) {
  const src = raw && typeof raw === 'object' ? raw : {};
  let x = Number.isFinite(src.x) ? clamp(src.x, -1, 1) : 0;
  let y = Number.isFinite(src.y) ? clamp(src.y, -1, 1) : 0;
  const mag = Math.hypot(x, y);
  if (mag > 1) {
    x /= mag;
    y /= mag;
  }

  const seqCandidate = Number(src.seq);
  const seq = Number.isSafeInteger(seqCandidate) && seqCandidate >= 0
    ? seqCandidate
    : Math.max(0, Math.floor(Number.isFinite(fallbackSeq) ? fallbackSeq : 0));

  const out = {
    seq,
    x: r2(x),
    y: r2(y),
    attack: src.attack === true,
    parry: src.parry === true,
    dash: src.dash === true,
    cast: src.cast === true,
  };

  if (src.guard === 'shield' || src.guard === 'weapon') {
    out.guard = src.guard;
  }
  if (src.spell && Object.hasOwn(spells, src.spell)) {
    out.spell = src.spell;
  }
  if (src.aim && typeof src.aim === 'object' && Number.isFinite(src.aim.x) && Number.isFinite(src.aim.y)) {
    out.aim = {
      x: r1(clamp(src.aim.x, 0, ARENA_WIDTH)),
      y: r1(clamp(src.aim.y, 0, ARENA_HEIGHT)),
    };
  }
  if (typeof src.lock === 'string' && (VALID_LOCK_ENUMS.includes(src.lock) || VALID_LABEL_SET.has(src.lock))) {
    out.lock = src.lock;
  } else if (src.lock === true) {
    out.lock = 'next';
  }
  if (typeof src.command === 'string' && VALID_COMMANDS.includes(src.command)) {
    out.command = src.command;
  }
  if (typeof src.protect === 'string' && VALID_LABEL_SET.has(src.protect)) {
    out.protect = src.protect;
  }
  if (Number.isFinite(src.clientTimeMs) && src.clientTimeMs >= 0) {
    out.clientTimeMs = Math.round(src.clientTimeMs);
  }
  // Explicitly note: loadout / weapon / armor / form / skin / hp are NEVER copied.
  return out;
}

function fighterFlags(u) {
  let flags = 0;
  if (u.moving) flags |= FLAG_MOVING;
  if (u.dashLeft > 0) flags |= FLAG_DASH;
  if (u.parryLeft > 0) flags |= FLAG_PARRY;
  if (u.guard === 'shield') flags |= FLAG_SHIELD;
  if (u.castPose > 0) flags |= FLAG_CAST;
  if (u.flinch > 0) flags |= FLAG_FLINCH;
  if (u.riposte > 0) flags |= FLAG_RIPOSTE;
  if (u.coverLeft > 0) flags |= FLAG_COVER;
  return flags;
}

function labelIndex(fighters, label) {
  if (!label) return -1;
  for (let i = 0; i < fighters.length; i++) {
    if (fighters[i].label === label) return i;
  }
  return -1;
}

function shotCodeOf(s) {
  const baseKind = s.kind === 'arcane' ? 1 : s.kind === 'ember' ? 2 : 0;
  const reflected = s.reflected ? 4 : 0;
  return baseKind | reflected | ((s.team === 1 ? 1 : 0) << 3);
}

function quantizeShotsCompact(shots) {
  if (!Array.isArray(shots) || shots.length === 0) return [];
  const out = new Array(shots.length);
  for (let i = 0; i < shots.length; i++) {
    const s = shots[i];
    const ang = Number.isFinite(s.dx) || Number.isFinite(s.dy) ? q100(Math.atan2(s.dy ?? 0, s.dx ?? 1)) : 0;
    out[i] = [Math.round(s.x ?? 0), Math.round(s.y ?? 0), ang, shotCodeOf(s)];
  }
  return out;
}

function advanceShots(prevShots, dt) {
  if (!Array.isArray(prevShots) || prevShots.length === 0 || dt <= 0) return [];
  const out = new Array(prevShots.length);
  for (let i = 0; i < prevShots.length; i++) {
    const s = prevShots[i];
    const baseKind = s.kind === 'arcane' ? 1 : s.kind === 'ember' ? 2 : 0;
    const speed = SHOT_SPEEDS[baseKind];
    const dx = Number.isFinite(s.dx) ? s.dx : 1;
    const dy = Number.isFinite(s.dy) ? s.dy : 0;
    out[i] = { ...s, x: (s.x ?? 0) + dx * speed * dt, y: (s.y ?? 0) + dy * speed * dt };
  }
  return out;
}

function shotsMatchPredicted(curShots, predShots) {
  if (curShots.length !== predShots.length) return false;
  for (let i = 0; i < curShots.length; i++) {
    const a = curShots[i];
    const b = predShots[i];
    if (shotCodeOf(a) !== shotCodeOf(b)) return false;
    if (Math.abs((a.x ?? 0) - (b.x ?? 0)) > 6 || Math.abs((a.y ?? 0) - (b.y ?? 0)) > 6) return false;
  }
  return true;
}

function predictedCd(prevVal, dt) {
  return cd10(Math.max(0, (Number.isFinite(prevVal) ? prevVal : 0) - dt));
}

// Encodes a quantized full keyframe (prevState=null) or compact bitmask delta snapshot.
// Target: < 3 KB/s/player at 20 Hz in active 4v4 combat.
export function encodeSnapshot(state, prevState = null, meta = {}) {
  const isFull = !prevState || !Array.isArray(prevState.fighters) || prevState.fighters.length !== state.fighters.length;
  const seq = Number.isSafeInteger(meta.seq) ? meta.seq : (state.frame ?? 0);
  const t = r1(state.time ?? 0);
  const dt = isFull ? 0 : Math.max(0, (state.time ?? 0) - (prevState.time ?? 0));

  const pkt = { v: PROTOCOL_VERSION, s: seq, t };
  if (meta.ack && typeof meta.ack === 'object') pkt.ak = meta.ack;

  if (isFull) {
    pkt.k = 1;
    pkt.m = state.mode ?? '4v4';
    pkt.vr = arenaVariants.includes(state.variant) ? state.variant : 'standard';
    pkt.r = state.result === -1 || state.result === 0 || state.result === 1 ? state.result : null;
    pkt.df = Math.max(0, Math.round(state.deflections ?? 0));
    pkt.ic = Math.max(0, Math.round(state.intercepts ?? 0));
    pkt.cb = Math.max(0, Math.round(state.combos ?? 0));
    pkt.F = state.fighters.map((u) => [
      u.label,
      u.team === 1 ? 1 : 0,
      u.weapon === 'bow' ? 1 : 0,
      u.armor === 'plate' ? 1 : 0,
      u.form === 'broad' ? 1 : 0,
      q10(u.x),
      q10(u.y),
      q100(u.angle),
      Math.max(0, Math.min(255, Math.round(u.hp ?? 0))),
      fighterFlags(u),
      cd10(u.attack),
      cd10(u.spellCooldown),
      cd10(u.parryCooldown),
      cd10(u.dash),
      cd10(u.coverCooldown),
      Math.max(0, Math.min(255, Math.round(u.personalDeflections ?? 0))),
      labelIndex(state.fighters, u.locked),
    ]);
    const qShots = quantizeShotsCompact(state.shots);
    if (qShots.length > 0) pkt.P = qShots;
    if (Array.isArray(state.cues) && state.cues.length > 0) pkt.E = state.cues.slice(0, 16);
    return pkt;
  }

  const result = state.result === -1 || state.result === 0 || state.result === 1 ? state.result : null;
  if (result !== (prevState.result ?? null)) pkt.r = result;

  const df = Math.max(0, Math.round(state.deflections ?? 0));
  const ic = Math.max(0, Math.round(state.intercepts ?? 0));
  const cb = Math.max(0, Math.round(state.combos ?? 0));
  if (df !== Math.round(prevState.deflections ?? 0)) pkt.df = df;
  if (ic !== Math.round(prevState.intercepts ?? 0)) pkt.ic = ic;
  if (cb !== Math.round(prevState.combos ?? 0)) pkt.cb = cb;

  const bin = [];
  for (let i = 0; i < state.fighters.length; i++) {
    const u = state.fighters[i];
    const p = prevState.fighters[i];
    let mask = 0;
    const vals = [];

    const dx = q10(u.x) - q10(p.x);
    const dy = q10(u.y) - q10(p.y);
    const da = wrapPiInt(q100(u.angle) - q100(p.angle));
    const hp = Math.max(0, Math.min(255, Math.round(u.hp ?? 0)));
    const php = Math.max(0, Math.min(255, Math.round(p.hp ?? 0)));
    const f = fighterFlags(u);
    const pf = fighterFlags(p);
    const pd = Math.max(0, Math.min(255, Math.round(u.personalDeflections ?? 0)));
    const ppd = Math.max(0, Math.min(255, Math.round(p.personalDeflections ?? 0)));
    const lk = labelIndex(state.fighters, u.locked);
    const plk = labelIndex(prevState.fighters, p.locked);

    if (dx !== 0) { mask |= D_DX; vals.push(zigzag(dx)); }
    if (dy !== 0) { mask |= D_DY; vals.push(zigzag(dy)); }
    if (da !== 0) { mask |= D_DA; vals.push(zigzag(da)); }
    if (hp !== php) { mask |= D_HP; vals.push(hp); }
    if (f !== pf) { mask |= D_FLAGS; vals.push(f); }
    if (pd !== ppd) { mask |= D_PD; vals.push(pd); }
    if (lk !== plk) { mask |= D_LOCK; vals.push(lk + 1); }

    // Cooldowns decay linearly on the client; emit only unexpected jumps (e.g. ability cast/reset).
    const cdKeys = ['attack', 'spellCooldown', 'parryCooldown', 'dash', 'coverCooldown'];
    let cdMask = 0;
    const cdVals = [];
    for (let c = 0; c < 5; c++) {
      const cur = cd10(u[cdKeys[c]]);
      const pred = predictedCd(p[cdKeys[c]], dt);
      if (Math.abs(cur - pred) > 1) {
        cdMask |= 1 << c;
        cdVals.push(cur);
      }
    }
    if (cdMask !== 0) {
      mask |= D_CD;
      vals.push(cdMask, ...cdVals);
    }

    if (mask !== 0) {
      bin.push(i, mask);
      for (let v = 0; v < vals.length; v++) pushVarint(bin, vals[v]);
    }
  }
  if (bin.length > 0) pkt.b = bytesToB64(Uint8Array.from(bin));

  const curShots = Array.isArray(state.shots) ? state.shots : [];
  const predShots = advanceShots(prevState.shots, dt);
  if (!shotsMatchPredicted(curShots, predShots)) {
    pkt.P = quantizeShotsCompact(curShots);
  }

  if (Array.isArray(state.cues) && state.cues.length > 0) pkt.E = state.cues.slice(0, 16);
  return pkt;
}

function hydrateShotsCompact(qShots) {
  if (!Array.isArray(qShots)) return [];
  const out = new Array(qShots.length);
  for (let i = 0; i < qShots.length; i++) {
    const [x, y, ang100, code] = qShots[i];
    const ang = (ang100 ?? 0) / 100;
    out[i] = {
      x,
      y,
      dx: Math.cos(ang),
      dy: Math.sin(ang),
      kind: INT_TO_SHOT_KIND[code & 3],
      reflected: Boolean(code & 4),
      team: (code >> 3) & 1,
    };
  }
  return out;
}

export function decodeSnapshot(pkt, prevState = null) {
  if (!pkt || typeof pkt !== 'object') {
    throw new TypeError('decodeSnapshot: expected packet object');
  }
  const isFull = pkt.k === 1 || !prevState;
  const time = pkt.t ?? (prevState?.time ?? 0);
  const dt = isFull ? 0 : Math.max(0, time - (prevState.time ?? 0));

  if (isFull) {
    const rows = Array.isArray(pkt.F) ? pkt.F : [];
    const labels = rows.map((row) => row[0]);
    const fighters = rows.map((row) => {
      const [lb, tm, wp, ar, fm, x10, y10, a100, hp, f, c0, c1, c2, c3, c4, pd, lkIdx] = row;
      return {
        label: lb,
        team: tm,
        weapon: wp === 1 ? 'bow' : 'sword',
        armor: ar === 1 ? 'plate' : 'tunic',
        form: fm === 1 ? 'broad' : 'light',
        x: x10 / 10,
        y: y10 / 10,
        angle: a100 / 100,
        hp,
        shownHp: hp,
        maxHp: 100,
        moving: Boolean(f & FLAG_MOVING),
        dashLeft: f & FLAG_DASH ? 0.1 : 0,
        parryLeft: f & FLAG_PARRY ? 0.1 : 0,
        guard: f & FLAG_SHIELD ? 'shield' : 'weapon',
        castPose: f & FLAG_CAST ? 0.1 : 0,
        flinch: f & FLAG_FLINCH ? 0.1 : 0,
        riposte: f & FLAG_RIPOSTE ? 0.1 : 0,
        coverLeft: f & FLAG_COVER ? 0.5 : 0,
        attack: c0 / 10,
        spellCooldown: c1 / 10,
        parryCooldown: c2 / 10,
        dash: c3 / 10,
        coverCooldown: c4 / 10,
        personalDeflections: pd,
        locked: lkIdx >= 0 && lkIdx < labels.length ? labels[lkIdx] : null,
      };
    });
    return {
      seq: pkt.s ?? 0,
      time,
      mode: pkt.m ?? '4v4',
      variant: pkt.vr ?? 'standard',
      result: pkt.r !== undefined ? pkt.r : null,
      deflections: pkt.df ?? 0,
      intercepts: pkt.ic ?? 0,
      combos: pkt.cb ?? 0,
      fighters,
      shots: hydrateShotsCompact(pkt.P),
      cues: Array.isArray(pkt.E) ? pkt.E : [],
      ack: pkt.ak ?? null,
    };
  }

  // Advance cooldowns and shots linearly from previous decoded state.
  const fighters = prevState.fighters.map((u) => ({
    ...u,
    attack: Math.max(0, (u.attack ?? 0) - dt),
    spellCooldown: Math.max(0, (u.spellCooldown ?? 0) - dt),
    parryCooldown: Math.max(0, (u.parryCooldown ?? 0) - dt),
    dash: Math.max(0, (u.dash ?? 0) - dt),
    coverCooldown: Math.max(0, (u.coverCooldown ?? 0) - dt),
  }));

  if (typeof pkt.b === 'string' && pkt.b.length > 0) {
    const bytes = b64ToBytes(pkt.b);
    const cursor = { pos: 0 };
    const cdKeys = ['attack', 'spellCooldown', 'parryCooldown', 'dash', 'coverCooldown'];
    while (cursor.pos + 2 <= bytes.length) {
      const idx = bytes[cursor.pos++];
      const mask = bytes[cursor.pos++];
      if (idx >= fighters.length) break;
      const u = fighters[idx];
      if (mask & D_DX) u.x = (q10(u.x) + unzigzag(readVarint(bytes, cursor))) / 10;
      if (mask & D_DY) u.y = (q10(u.y) + unzigzag(readVarint(bytes, cursor))) / 10;
      if (mask & D_DA) u.angle = (q100(u.angle) + unzigzag(readVarint(bytes, cursor))) / 100;
      if (mask & D_HP) {
        u.hp = readVarint(bytes, cursor);
        u.shownHp = u.hp;
      }
      if (mask & D_FLAGS) {
        const f = readVarint(bytes, cursor);
        u.moving = Boolean(f & FLAG_MOVING);
        u.dashLeft = f & FLAG_DASH ? (u.dashLeft > 0 ? u.dashLeft : 0.1) : 0;
        u.parryLeft = f & FLAG_PARRY ? (u.parryLeft > 0 ? u.parryLeft : 0.1) : 0;
        u.guard = f & FLAG_SHIELD ? 'shield' : 'weapon';
        u.castPose = f & FLAG_CAST ? (u.castPose > 0 ? u.castPose : 0.1) : 0;
        u.flinch = f & FLAG_FLINCH ? (u.flinch > 0 ? u.flinch : 0.1) : 0;
        u.riposte = f & FLAG_RIPOSTE ? (u.riposte > 0 ? u.riposte : 0.1) : 0;
        u.coverLeft = f & FLAG_COVER ? (u.coverLeft > 0 ? u.coverLeft : 0.5) : 0;
      }
      if (mask & D_PD) u.personalDeflections = readVarint(bytes, cursor);
      if (mask & D_LOCK) {
        const lkIdx = readVarint(bytes, cursor) - 1;
        u.locked = lkIdx >= 0 && lkIdx < fighters.length ? fighters[lkIdx].label : null;
      }
      if (mask & D_CD) {
        const cdMask = readVarint(bytes, cursor);
        for (let c = 0; c < 5; c++) {
          if (cdMask & (1 << c)) u[cdKeys[c]] = readVarint(bytes, cursor) / 10;
        }
      }
    }
  }

  return {
    seq: pkt.s ?? 0,
    time,
    mode: prevState.mode,
    variant: prevState.variant,
    result: pkt.r !== undefined ? pkt.r : prevState.result,
    deflections: pkt.df !== undefined ? pkt.df : prevState.deflections,
    intercepts: pkt.ic !== undefined ? pkt.ic : prevState.intercepts,
    combos: pkt.cb !== undefined ? pkt.cb : prevState.combos,
    fighters,
    shots: pkt.P !== undefined ? hydrateShotsCompact(pkt.P) : advanceShots(prevState.shots, dt),
    cues: Array.isArray(pkt.E) ? pkt.E : [],
    ack: pkt.ak ?? null,
  };
}

export function estimateSnapshotBytesPerSec(packets, hz = SNAPSHOT_HZ) {
  if (!Array.isArray(packets) || packets.length === 0) return 0;
  const encoder = new TextEncoder();
  let total = 0;
  for (const p of packets) total += encoder.encode(JSON.stringify(p)).byteLength;
  return Math.round((total / packets.length) * hz);
}

// 100 ms client-side entity interpolation buffer with shortest-arc angle wrapping.
export function createSnapshotBuffer(interpMs = INTERP_BUFFER_MS) {
  const delay = Math.max(0, Number.isFinite(interpMs) ? interpMs : INTERP_BUFFER_MS);
  const entries = [];
  const maxEntries = 32;

  return {
    push(state, recvMs) {
      if (!state || !Array.isArray(state.fighters)) return;
      const t = Number.isFinite(recvMs) ? recvMs : Date.now();
      if (entries.length > 0 && t < entries[entries.length - 1].recvMs) {
        entries.length = 0;
      }
      entries.push({ recvMs: t, state });
      while (entries.length > maxEntries) entries.shift();
    },
    sample(nowMs) {
      if (entries.length === 0) return null;
      if (entries.length === 1) return entries[0].state;
      const target = (Number.isFinite(nowMs) ? nowMs : Date.now()) - delay;
      if (target <= entries[0].recvMs) return entries[0].state;
      const last = entries[entries.length - 1];
      if (target >= last.recvMs) return last.state;

      let prev = entries[0];
      let next = last;
      for (let i = 1; i < entries.length; i++) {
        if (entries[i].recvMs >= target) {
          prev = entries[i - 1];
          next = entries[i];
          break;
        }
      }
      const span = Math.max(1, next.recvMs - prev.recvMs);
      const alpha = clamp((target - prev.recvMs) / span, 0, 1);

      const fighters = next.state.fighters.map((nf, i) => {
        const pf = prev.state.fighters[i];
        if (!pf || pf.label !== nf.label) return nf;
        return {
          ...nf,
          x: pf.x + (nf.x - pf.x) * alpha,
          y: pf.y + (nf.y - pf.y) * alpha,
          angle: pf.angle + angleDelta(nf.angle, pf.angle) * alpha,
        };
      });

      return {
        ...next.state,
        time: prev.state.time + (next.state.time - prev.state.time) * alpha,
        fighters,
      };
    },
    size() {
      return entries.length;
    },
    clear() {
      entries.length = 0;
    },
  };
}

// Client-side prediction & server reconciliation helper.
// Replays unacknowledged pending inputs onto serverAckState via deterministic stepFn.
export function reconcilePlayerState(localState, serverAckState, pendingInputs, stepFn, ackSeq = 0) {
  if (!serverAckState || typeof serverAckState !== 'object') {
    return { state: localState, pendingInputs: Array.isArray(pendingInputs) ? pendingInputs : [], corrected: false, posError: 0 };
  }
  const cloned = JSON.parse(JSON.stringify(serverAckState));
  const lastAck = Number.isSafeInteger(ackSeq) ? ackSeq : 0;
  const remaining = Array.isArray(pendingInputs)
    ? pendingInputs.filter((inp) => Number.isSafeInteger(inp?.seq) && inp.seq > lastAck)
    : [];

  let current = cloned;
  if (typeof stepFn === 'function') {
    for (const inp of remaining) {
      const next = stepFn(current, inp);
      if (next !== undefined) current = next;
    }
  }

  const dx = (localState?.x ?? current.x ?? 0) - (current.x ?? 0);
  const dy = (localState?.y ?? current.y ?? 0) - (current.y ?? 0);
  const posError = Math.hypot(dx, dy);
  return {
    state: current,
    pendingInputs: remaining,
    corrected: posError > 0.25,
    posError: Number(posError.toFixed(3)),
  };
}
