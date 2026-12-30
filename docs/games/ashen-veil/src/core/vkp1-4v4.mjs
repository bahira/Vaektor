// Compact VKP1 SE(3) replay codec for Ashen Veil 4v4 (and backward-compatible 1v1).
// Uses the mirrored zero-dependency codec in docs/engine/vkp1-codec.mjs.

import {
  encodeVkp1Replay,
  decodeVkp1Replay,
  vkp1BytesToBase64,
  vkp1Base64ToBytes,
} from '../../../../engine/vkp1-codec.mjs';

export {
  encodeVkp1Replay,
  decodeVkp1Replay,
  vkp1BytesToBase64,
  vkp1Base64ToBytes,
};

export const REPLAY_ENVELOPE_PREFIX = 'AV2.';
export const MAX_ENVELOPE_BYTES = 256 * 1024; // 256 KiB hard safety cap
export const MAX_REPLAY_FRAMES = 3600;
export const MAX_REPLAY_FIGHTERS = 8;
export const MAX_REPLAY_EVENTS = 160;

const ALLOWED_MODES = new Set(['1v1', '2v2', '4v4', 'duel', 'crypt', 'pact']);
const ALLOWED_VARIANTS = new Set(['standard', 'bridge', 'pillars', 'embers']);
const ALLOWED_WEAPONS = new Set(['sword', 'bow']);
const ALLOWED_ARMORS = new Set(['tunic', 'plate']);
const ALLOWED_FORMS = new Set(['light', 'broad']);

function bytesToBase64Url(bytes) {
  return vkp1BytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(b64url) {
  if (typeof b64url !== 'string' || !/^[A-Za-z0-9\-_]+$/.test(b64url)) {
    throw new RangeError('Invalid base64url segment in VKP1 replay envelope');
  }
  const padLen = (4 - (b64url.length % 4)) % 4;
  const standard = b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
  return vkp1Base64ToBytes(standard);
}

function encodeUtf8(str) {
  return new TextEncoder().encode(str);
}

function decodeUtf8(bytes) {
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

function angleToQuatZ(angle) {
  const a = Number.isFinite(angle) ? angle : 0;
  const half = a * 0.5;
  return [Math.cos(half), 0, 0, Math.sin(half)];
}

function quatZToAngle(qw, qz) {
  if (!Number.isFinite(qw) || !Number.isFinite(qz)) {
    throw new RangeError('Replay pose contains non-finite quaternion component');
  }
  const angle = 2 * Math.atan2(qz, qw);
  if (!Number.isFinite(angle)) {
    throw new RangeError('Replay pose decoded to non-finite angle');
  }
  return angle;
}

function assertFinite(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new RangeError(`Replay contains non-finite value for ${label}`);
  }
  return value;
}

function sanitizeFighterMeta(fighter, index) {
  const label = typeof fighter?.label === 'string' && fighter.label.trim()
    ? fighter.label.trim().slice(0, 12)
    : `F${index + 1}`;
  const team = fighter?.team === 1 ? 1 : 0;
  const weapon = ALLOWED_WEAPONS.has(fighter?.weapon) ? fighter.weapon : 'sword';
  const armor = ALLOWED_ARMORS.has(fighter?.armor) ? fighter.armor : 'tunic';
  const form = ALLOWED_FORMS.has(fighter?.form) ? fighter.form : 'light';
  return { label, team, weapon, armor, form };
}

function sanitizeEvents(events) {
  if (!Array.isArray(events)) return [];
  const out = [];
  for (let i = 0; i < Math.min(events.length, MAX_REPLAY_EVENTS); i++) {
    const ev = events[i];
    if (!ev || typeof ev !== 'object') continue;
    const t = Number.isFinite(ev.t) ? Number(ev.t.toFixed(2)) : Number.isFinite(ev.time) ? Number(ev.time.toFixed(2)) : 0;
    const kind = typeof ev.kind === 'string' ? ev.kind.slice(0, 24) : typeof ev.label === 'string' ? ev.label.slice(0, 32) : '';
    if (!kind) continue;
    const entry = { t, kind };
    if (typeof ev.unit === 'string' && ev.unit) entry.unit = ev.unit.slice(0, 12);
    if (typeof ev.target === 'string' && ev.target) entry.target = ev.target.slice(0, 12);
    out.push(entry);
  }
  return out;
}

export function encodeSquadReplayVkp1(frames, meta = {}) {
  if (!Array.isArray(frames) || frames.length < 1) {
    throw new RangeError('encodeSquadReplayVkp1: expected non-empty frames array');
  }
  if (frames.length > MAX_REPLAY_FRAMES) {
    throw new RangeError(`encodeSquadReplayVkp1: frame count ${frames.length} exceeds cap ${MAX_REPLAY_FRAMES}`);
  }

  const firstFighters = Array.isArray(meta.fighters) && meta.fighters.length > 0
    ? meta.fighters
    : Array.isArray(frames[0]?.fighters)
      ? frames[0].fighters
      : [];

  const fighterCount = firstFighters.length;
  if (fighterCount < 1 || fighterCount > MAX_REPLAY_FIGHTERS) {
    throw new RangeError(`encodeSquadReplayVkp1: fighterCount ${fighterCount} must be in 1..${MAX_REPLAY_FIGHTERS}`);
  }

  const fightersMeta = firstFighters.map((f, idx) => sanitizeFighterMeta(f, idx));
  const frameCount = frames.length;
  const poses = new Float64Array(frameCount * fighterCount * 7);

  for (let i = 0; i < frameCount; i++) {
    const frame = frames[i];
    const list = frame?.fighters;
    if (!Array.isArray(list) || list.length !== fighterCount) {
      throw new RangeError(`encodeSquadReplayVkp1: frame ${i} fighter count mismatch`);
    }
    for (let j = 0; j < fighterCount; j++) {
      const f = list[j];
      const [qw, qx, qy, qz] = angleToQuatZ(assertFinite(f?.angle ?? 0, `frame[${i}].fighter[${j}].angle`));
      const x = assertFinite(f?.x ?? 0, `frame[${i}].fighter[${j}].x`);
      const y = assertFinite(f?.y ?? 0, `frame[${i}].fighter[${j}].y`);
      const hp = assertFinite(f?.hp ?? 0, `frame[${i}].fighter[${j}].hp`);
      const base = (i * fighterCount + j) * 7;
      poses[base] = qw;
      poses[base + 1] = qx;
      poses[base + 2] = qy;
      poses[base + 3] = qz;
      poses[base + 4] = x;
      poses[base + 5] = y;
      poses[base + 6] = Math.max(0, Math.min(1000, hp));
    }
  }

  const inferredDt = frameCount >= 2 && Number.isFinite(frames[1].time) && Number.isFinite(frames[0].time) && frames[1].time > frames[0].time
    ? Number(((frames[frameCount - 1].time - frames[0].time) / (frameCount - 1)).toFixed(4))
    : 0.05;
  const dt = Number.isFinite(meta.dt) && meta.dt > 0 && meta.dt <= 1 ? meta.dt : Math.max(0.005, Math.min(1, inferredDt));
  const mode = ALLOWED_MODES.has(meta.mode) ? meta.mode : fighterCount === 8 ? '4v4' : fighterCount === 4 ? '2v2' : fighterCount === 2 ? '1v1' : 'duel';
  const variant = ALLOWED_VARIANTS.has(meta.variant) ? meta.variant : 'standard';
  const result = meta.result === -1 || meta.result === 0 || meta.result === 1 ? meta.result : null;

  const header = {
    v: 2,
    mode,
    variant,
    fighterCount,
    frameCount,
    dt,
    result,
    fighters: fightersMeta,
    events: sanitizeEvents(meta.events),
  };

  const stepRotation = Number.isFinite(meta.stepRotation) && meta.stepRotation > 0 ? meta.stepRotation : 1e-4;
  const stepTranslation = Number.isFinite(meta.stepTranslation) && meta.stepTranslation > 0 ? meta.stepTranslation : 0.1;
  const enc = encodeVkp1Replay(poses, { stepRotation, stepTranslation, delta: meta.delta !== false });
  const headerBytes = encodeUtf8(JSON.stringify(header));
  const envelope = `${REPLAY_ENVELOPE_PREFIX}${bytesToBase64Url(headerBytes)}.${bytesToBase64Url(enc.bytes)}`;

  if (envelope.length > MAX_ENVELOPE_BYTES) {
    throw new RangeError(`encodeSquadReplayVkp1: envelope size ${envelope.length} exceeds ${MAX_ENVELOPE_BYTES} bytes`);
  }

  return {
    envelope,
    base64: enc.base64,
    bytes: enc.bytes,
    meta: header,
    frameCount,
    fighterCount,
    rawBytes: enc.rawBytes,
    encodedBytes: envelope.length,
    vkp1Bytes: enc.encodedBytes,
    ratio: enc.rawBytes > 0 ? Number((enc.rawBytes / envelope.length).toFixed(4)) : 0,
    vkp1Ratio: enc.ratio,
  };
}

function validateDecodedPoses(poses, frameCount, fighterCount, fightersMeta, dt) {
  const frames = new Array(frameCount);
  for (let i = 0; i < frameCount; i++) {
    const fighters = new Array(fighterCount);
    for (let j = 0; j < fighterCount; j++) {
      const base = (i * fighterCount + j) * 7;
      const qw = assertFinite(poses[base], `pose[${i},${j}].qw`);
      const qz = assertFinite(poses[base + 3], `pose[${i},${j}].qz`);
      const x = assertFinite(poses[base + 4], `pose[${i},${j}].x`);
      const y = assertFinite(poses[base + 5], `pose[${i},${j}].y`);
      const hpRaw = assertFinite(poses[base + 6], `pose[${i},${j}].hp`);
      if (x < -100 || x > 2000 || y < -100 || y > 2000) {
        throw new RangeError(`Replay coordinate out of safe bounds at frame ${i}, fighter ${j}: (${x}, ${y})`);
      }
      if (hpRaw < -1 || hpRaw > 1000) {
        throw new RangeError(`Replay HP out of safe bounds at frame ${i}, fighter ${j}: ${hpRaw}`);
      }
      const fm = fightersMeta[j];
      fighters[j] = {
        label: fm.label,
        team: fm.team,
        weapon: fm.weapon,
        armor: fm.armor,
        form: fm.form,
        x,
        y,
        angle: quatZToAngle(qw, qz),
        hp: Math.max(0, Math.round(hpRaw)),
        shownHp: Math.max(0, Math.round(hpRaw)),
        maxHp: fm.maxHp ?? 100,
      };
    }
    frames[i] = {
      time: Number((i * dt).toFixed(3)),
      fighters,
    };
  }
  return frames;
}

export function decodeSquadReplayVkp1(input) {
  if (typeof input !== 'string') {
    throw new TypeError('decodeSquadReplayVkp1: expected string envelope or legacy VKP1 base64');
  }
  const clean = input.trim();
  if (!clean) {
    throw new RangeError('decodeSquadReplayVkp1: empty replay string');
  }
  if (clean.length > MAX_ENVELOPE_BYTES) {
    throw new RangeError(`decodeSquadReplayVkp1: envelope exceeds max size (${MAX_ENVELOPE_BYTES} bytes)`);
  }

  // Format v2: AV2.<base64url(jsonHeader)>.<base64url(vkp1Bytes)>
  if (clean.startsWith(REPLAY_ENVELOPE_PREFIX)) {
    const rest = clean.slice(REPLAY_ENVELOPE_PREFIX.length);
    const dot = rest.indexOf('.');
    if (dot <= 0 || dot >= rest.length - 1 || rest.indexOf('.', dot + 1) !== -1) {
      throw new RangeError('decodeSquadReplayVkp1: malformed AV2 envelope structure');
    }
    const headerBytes = base64UrlToBytes(rest.slice(0, dot));
    const vkp1Bytes = base64UrlToBytes(rest.slice(dot + 1));
    let header;
    try {
      header = JSON.parse(decodeUtf8(headerBytes));
    } catch {
      throw new RangeError('decodeSquadReplayVkp1: invalid JSON header in AV2 envelope');
    }
    if (!header || typeof header !== 'object' || header.v !== 2) {
      throw new RangeError('decodeSquadReplayVkp1: unsupported replay header version');
    }
    const fighterCount = header.fighterCount;
    const frameCount = header.frameCount;
    const dt = header.dt;
    if (!Number.isSafeInteger(fighterCount) || fighterCount < 1 || fighterCount > MAX_REPLAY_FIGHTERS) {
      throw new RangeError(`decodeSquadReplayVkp1: invalid fighterCount ${fighterCount}`);
    }
    if (!Number.isSafeInteger(frameCount) || frameCount < 1 || frameCount > MAX_REPLAY_FRAMES) {
      throw new RangeError(`decodeSquadReplayVkp1: invalid frameCount ${frameCount}`);
    }
    if (typeof dt !== 'number' || !Number.isFinite(dt) || dt <= 0 || dt > 1) {
      throw new RangeError(`decodeSquadReplayVkp1: invalid dt ${dt}`);
    }
    if (!Array.isArray(header.fighters) || header.fighters.length !== fighterCount) {
      throw new RangeError('decodeSquadReplayVkp1: fighters metadata length mismatch');
    }
    const fightersMeta = header.fighters.map((f, idx) => sanitizeFighterMeta(f, idx));
    const dec = decodeVkp1Replay(vkp1Bytes);
    if (dec.count !== frameCount * fighterCount) {
      throw new RangeError(`decodeSquadReplayVkp1: pose count ${dec.count} != ${frameCount * fighterCount}`);
    }
    const mode = ALLOWED_MODES.has(header.mode) ? header.mode : '4v4';
    const variant = ALLOWED_VARIANTS.has(header.variant) ? header.variant : 'standard';
    const result = header.result === -1 || header.result === 0 || header.result === 1 ? header.result : null;
    const frames = validateDecodedPoses(dec.poses, frameCount, fighterCount, fightersMeta, dt);
    return {
      v: 2,
      legacy: false,
      mode,
      variant,
      fighterCount,
      frameCount,
      dt,
      result,
      fighters: fightersMeta,
      events: sanitizeEvents(header.events),
      frames,
      rawBytes: dec.rawBytes,
      encodedBytes: clean.length,
      vkp1Bytes: dec.encodedBytes,
      ratio: dec.rawBytes > 0 ? Number((dec.rawBytes / clean.length).toFixed(4)) : 0,
    };
  }

  // Legacy raw 1v1 VKP1 base64 string fallback: pairs of [hero, boss] poses.
  const dec = decodeVkp1Replay(clean);
  if (dec.count < 2 || dec.count % 2 !== 0) {
    throw new RangeError('decodeSquadReplayVkp1: legacy VKP1 stream must contain an even pose count >= 2');
  }
  const frameCount = dec.count / 2;
  if (frameCount > MAX_REPLAY_FRAMES) {
    throw new RangeError(`decodeSquadReplayVkp1: legacy frame count ${frameCount} exceeds cap ${MAX_REPLAY_FRAMES}`);
  }
  const legacyFighters = [
    { label: 'Héros', team: 0, weapon: 'sword', armor: 'tunic', form: 'light', maxHp: 100 },
    { label: 'Boss', team: 1, weapon: 'sword', armor: 'plate', form: 'broad', maxHp: 165 },
  ];
  const dt = 0.05;
  const frames = validateDecodedPoses(dec.poses, frameCount, 2, legacyFighters, dt);
  return {
    v: 1,
    legacy: true,
    mode: 'duel',
    variant: 'standard',
    fighterCount: 2,
    frameCount,
    dt,
    result: null,
    fighters: legacyFighters.map(({ maxHp, ...rest }) => rest),
    events: [],
    frames,
    rawBytes: dec.rawBytes,
    encodedBytes: clean.length,
    vkp1Bytes: dec.encodedBytes,
    ratio: dec.ratio,
  };
}

export function buildReplayUrl(baseUrl, encoded) {
  if (typeof encoded !== 'string' || !encoded.trim()) {
    throw new RangeError('buildReplayUrl: encoded replay must be non-empty');
  }
  if (encoded.length > MAX_ENVELOPE_BYTES) {
    throw new RangeError(`buildReplayUrl: replay exceeds ${MAX_ENVELOPE_BYTES} bytes`);
  }
  const rawBase = typeof baseUrl === 'string' && baseUrl.trim() ? baseUrl.trim() : 'Ashen_Veil_Arene_4v4.html';
  if (/^\s*(?:javascript|data|vbscript):/i.test(rawBase)) {
    throw new TypeError('buildReplayUrl: disallowed URL scheme');
  }
  const hashIndex = rawBase.indexOf('#');
  const hash = hashIndex >= 0 ? rawBase.slice(hashIndex) : '';
  const withoutHash = hashIndex >= 0 ? rawBase.slice(0, hashIndex) : rawBase;
  const qIndex = withoutHash.indexOf('?');
  const pathPart = qIndex >= 0 ? withoutHash.slice(0, qIndex) : withoutHash;
  const params = new URLSearchParams(qIndex >= 0 ? withoutHash.slice(qIndex + 1) : '');
  params.set('replay', encoded.trim());
  return `${pathPart}?${params.toString()}${hash}`;
}

export function parseReplayParam(search = '') {
  if (typeof search !== 'string' || !search) return null;
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const value = params.get('replay');
  if (!value || !value.trim()) return null;
  const trimmed = value.trim();
  if (trimmed.length > MAX_ENVELOPE_BYTES) return null;
  return trimmed;
}
