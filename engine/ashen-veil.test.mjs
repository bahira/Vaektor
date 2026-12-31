import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  TICK_DT,
  BADGE_RULES,
  terrainPillars,
  createSquadMatch,
  stepSquad,
  computeSquadOutcome,
  computeEarnedBadges,
} from '../docs/games/ashen-veil/src/core/sim.mjs';

import {
  PROTOCOL_VERSION,
  OPCODE,
  sanitizeInputPacket,
  encodeSnapshot,
  decodeSnapshot,
  estimateSnapshotBytesPerSec,
  createSnapshotBuffer,
  reconcilePlayerState,
} from '../docs/games/ashen-veil/src/net/protocol.mjs';

import {
  encodeSquadReplayVkp1,
  decodeSquadReplayVkp1,
  encodeVkp1Replay,
  vkp1BytesToBase64,
  buildReplayUrl,
  parseReplayParam,
} from '../docs/games/ashen-veil/src/core/vkp1-4v4.mjs';

import {
  createProgressionVault,
  createSkinStore,
  migrateLegacyLocalStorageSkins,
} from '../docs/games/ashen-veil/src/storage/vault.mjs';

import {
  SUPPORTED_LANGS,
  STRINGS,
  t,
} from '../docs/games/ashen-veil/src/i18n/strings.mjs';

import { sha256Hex } from '../docs/engine/exact-numerics.mjs';
import { createAshenServer } from '../server/ashen-veil/ashen-server.mjs';
import { createSoundEngine, duelVibration } from '../docs/games/ashen-veil/src/audio/sound.mjs';
import { parsePngHeader, validSkinDimensions, createSkinManager } from '../docs/games/ashen-veil/src/skins/skin-manager.mjs';
import { createReplayController, createFrameMetrics } from '../docs/games/ashen-veil/src/replay/replay-controller.mjs';
import { STYLE_RANKS, createCombatJuice } from '../docs/games/ashen-veil/src/juice/combat-juice.mjs';
import { VOICE_IDS, createVoiceDirector } from '../docs/games/ashen-veil/src/audio/voice-director.mjs';
import { BESTIARY_FAMILIES, BESTIARY, filterBestiary, computeBestiaryStats } from '../docs/games/ashen-veil/src/story/bestiary.mjs';
import { CHARACTERS, CAMPAIGN_ACTS, isActUnlocked, getNextActId } from '../docs/games/ashen-veil/src/story/campaign.mjs';
import { createQteEngine, drawQteOverlay } from '../docs/games/ashen-veil/src/story/qte-engine.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ASHEN_DIR = path.join(REPO_ROOT, 'docs', 'games', 'ashen-veil');
const EXPECTED_WEBPS = [
  'basalte.webp',
  'mur.webp',
  'pilier.webp',
  'ambre.webp',
  'ethere.webp',
  'bg.webp',
  'photoArena.webp',
  'bossArt.webp',
  'squadArt.webp',
];

function makeMemoryStorage() {
  const map = new Map();
  return {
    get length() { return map.size; },
    key(i) { return Array.from(map.keys())[i] ?? null; },
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(String(k)); },
    _dump() { return map; },
  };
}

test('ashen-veil sim.mjs: zero Math.random & deterministic seed hash', async () => {
  const src = await fs.readFile(path.join(ASHEN_DIR, 'src', 'core', 'sim.mjs'), 'utf8');
  assert.equal(/\bMath\.random\b/.test(src), false, 'sim.mjs must not use Math.random');

  const m1 = createSquadMatch({ mode: '4v4', variant: 'standard', seed: 1337, practice: true });
  const m2 = createSquadMatch({ mode: '4v4', variant: 'standard', seed: 1337, practice: true });
  for (let i = 0; i < 180; i++) {
    stepSquad(m1, {}, [], 'arcane', TICK_DT, {});
    stepSquad(m2, {}, [], 'arcane', TICK_DT, {});
  }
  const snap = (m) => JSON.stringify({
    t: m.time,
    f: m.frame,
    r: m.result,
    d: m.deflections,
    ic: m.intercepts,
    u: m.fighters.map((u) => [u.label, u.x, u.y, u.angle, u.hp]),
  });
  assert.equal(sha256Hex(snap(m1)), sha256Hex(snap(m2)));
});

test('ashen-veil sim.mjs: computeSquadOutcome A/B/draw + unified badge rules', () => {
  assert.deepEqual(computeSquadOutcome({ result: 1, weekly: false }, 0), {
    won: true, draw: false, lost: false, winnerTeam: 0, playerTeam: 0, bossDefeated: false,
  });
  assert.deepEqual(computeSquadOutcome({ result: -1, weekly: false }, 0), {
    won: false, draw: false, lost: true, winnerTeam: 1, playerTeam: 0, bossDefeated: false,
  });
  assert.deepEqual(computeSquadOutcome({ result: 0, weekly: true }, 0), {
    won: false, draw: true, lost: false, winnerTeam: null, playerTeam: 0, bossDefeated: false,
  });
  assert.deepEqual(computeSquadOutcome({ result: -1, weekly: true }, 1), {
    won: true, draw: false, lost: false, winnerTeam: 1, playerTeam: 1, bossDefeated: true,
  });
  assert.deepEqual(computeSquadOutcome({ result: 1, weekly: true }, 1), {
    won: false, draw: false, lost: true, winnerTeam: 0, playerTeam: 1, bossDefeated: false,
  });
  assert.deepEqual(computeSquadOutcome({ result: 0, weekly: false }, 1), {
    won: false, draw: true, lost: false, winnerTeam: null, playerTeam: 1, bossDefeated: false,
  });

  assert.equal(BADGE_RULES.gold.minDeflections, 3);
  assert.deepEqual(
    computeEarnedBadges({ result: 1, weekly: false, jadeDefeated: false }, { team: 0, personalDeflections: 3 }, {}),
    { gold: true, silver: false, jade: false },
  );
  assert.deepEqual(
    computeEarnedBadges({ result: 1, weekly: true, jadeDefeated: false }, { team: 0, personalDeflections: 1 }, {}),
    { gold: false, silver: true, jade: false },
  );
  assert.deepEqual(
    computeEarnedBadges({ result: -1, weekly: false, jadeDefeated: true }, { team: 0, personalDeflections: 0 }, {}),
    { gold: false, silver: false, jade: true },
  );
});

test('ashen-veil protocol.mjs: input sanitization, delta snapshots < 3 KiB/s, interp & reconciliation', () => {
  const dirty = sanitizeInputPacket({
    seq: 7,
    x: 5,
    y: 5,
    attack: 1,
    parry: true,
    dash: 'yes',
    cast: false,
    loadout: { weapon: 'bow', armor: 'plate' },
    weapon: 'bow',
    hp: 999,
    extra: 'evil',
  }, 0);
  assert.equal(dirty.seq, 7);
  assert.ok(Math.hypot(dirty.x, dirty.y) <= 1.01, 'move vector must clamp to unit disk');
  assert.equal(dirty.attack, false, 'non-boolean attack must become false');
  assert.equal(dirty.parry, true);
  assert.equal(dirty.dash, false);
  assert.equal('loadout' in dirty, false, 'mid-match loadout must be dropped');
  assert.equal('weapon' in dirty, false);
  assert.equal('hp' in dirty, false);
  assert.equal('extra' in dirty, false);

  // Active 4v4 delta snapshot bandwidth & round-trip check
  const match = createSquadMatch({ mode: '4v4', variant: 'standard', seed: 55, practice: true });
  let prevState = null;
  let prevDecoded = null;
  const deltaPackets = [];

  for (let tick = 0; tick < 300; tick++) {
    stepSquad(match, {}, [], 'arcane', TICK_DT, {});
    if ((tick + 1) % 3 === 0) {
      const pkt = encodeSnapshot(match, prevState, { seq: tick + 1 });
      const dec = decodeSnapshot(pkt, prevDecoded);
      if (prevState) deltaPackets.push(pkt);
      assert.equal(dec.fighters.length, 8);
      for (let i = 0; i < 8; i++) {
        assert.ok(Math.abs(dec.fighters[i].x - match.fighters[i].x) <= 0.15);
        assert.ok(Math.abs(dec.fighters[i].y - match.fighters[i].y) <= 0.15);
      }
      prevState = {
        time: match.time,
        result: match.result,
        deflections: match.deflections,
        intercepts: match.intercepts,
        combos: match.combos,
        fighters: match.fighters.map((u) => ({ ...u })),
        shots: match.shots.map((s) => ({ ...s })),
      };
      prevDecoded = dec;
    }
  }
  const bps = estimateSnapshotBytesPerSec(deltaPackets, 20);
  assert.ok(bps < 3072, `Expected delta bandwidth < 3072 B/s/player, got ${bps}`);

  // 100 ms interpolation buffer shortest-arc angle wrap
  const buf = createSnapshotBuffer(100);
  buf.push({ time: 0, fighters: [{ label: 'J1', x: 100, y: 200, angle: Math.PI - 0.1 }] }, 1000);
  buf.push({ time: 0.1, fighters: [{ label: 'J1', x: 200, y: 300, angle: -Math.PI + 0.1 }] }, 1100);
  const mid = buf.sample(1150);
  assert.ok(Math.abs(mid.fighters[0].x - 150) < 1e-6);
  assert.ok(Math.abs(Math.abs(mid.fighters[0].angle) - Math.PI) < 0.01);

  // Client prediction reconciliation
  const rec = reconcilePlayerState(
    { x: 10, y: 0 },
    { x: 0, y: 0 },
    [{ seq: 1, dx: 2 }, { seq: 2, dx: 3 }, { seq: 3, dx: 4 }],
    (st, inp) => ({ ...st, x: st.x + inp.dx }),
    1,
  );
  assert.equal(rec.pendingInputs.length, 2);
  assert.equal(rec.state.x, 7);
  assert.equal(rec.corrected, true);
});

test('ashen-veil vkp1-4v4.mjs: 4v4 round-trip, legacy 1v1 compat, URL & reject corrupt/NaN', () => {
  const match = createSquadMatch({ mode: '4v4', variant: 'bridge', seed: 123, practice: true });
  const frames = [];
  for (let i = 0; i < 12; i++) {
    stepSquad(match, {}, [], 'arcane', TICK_DT, {});
    frames.push({
      time: match.time,
      fighters: match.fighters.map((u) => ({ x: u.x, y: u.y, angle: u.angle, hp: u.hp })),
    });
  }
  const enc = encodeSquadReplayVkp1(frames, {
    mode: '4v4',
    variant: 'bridge',
    dt: TICK_DT,
    result: match.result,
    fighters: match.fighters,
    events: [{ t: 0.1, kind: 'dash', unit: 'J1' }],
  });
  assert.ok(enc.envelope.startsWith('AV2.'));
  const decoded = decodeSquadReplayVkp1(enc.envelope);
  assert.equal(decoded.mode, '4v4');
  assert.equal(decoded.fighterCount, 8);
  assert.equal(decoded.frameCount, 12);
  assert.equal(decoded.frames[0].fighters.length, 8);

  // URL ?replay= round-trip
  const url = buildReplayUrl('https://example.test/Ashen_Veil_Arene_4v4.html', enc.envelope);
  const parsedParam = parseReplayParam(new URL(url).search);
  assert.equal(parsedParam, enc.envelope);

  // Legacy 1v1 VKP1 decode compatibility
  const legacyEnc = encodeVkp1Replay([
    [1, 0, 0, 0, 200, 300, 100],
    [1, 0, 0, 0, 560, 300, 100],
    [1, 0, 0, 0, 210, 305, 95],
    [1, 0, 0, 0, 550, 305, 90],
  ]);
  const legacyDec = decodeSquadReplayVkp1(vkp1BytesToBase64(legacyEnc.bytes));
  assert.equal(legacyDec.fighterCount, 2);
  assert.equal(legacyDec.frameCount, 2);

  // Reject oversized / NaN / corrupt payloads
  assert.throws(() => decodeSquadReplayVkp1('AV2.corrupt!!!'));
  assert.throws(() => decodeSquadReplayVkp1('A'.repeat(300 * 1024)));
  assert.throws(() => encodeSquadReplayVkp1([{ fighters: [{ x: NaN, y: 100, angle: 0, hp: 100 }] }], { fighters: [{ label: 'J1' }] }));
});

test('ashen-veil vault.mjs: SHA-256 sign/verify, tamper detection, Node skin fallback & migration', async () => {
  const storage = makeMemoryStorage();
  const vault = createProgressionVault({ storage });
  const saved = vault.save({ gp: 150, badges: { gold: true, silver: false, jade: true } });
  assert.equal(saved.valid, true);
  assert.match(saved.receiptSha256, /^[a-f0-9]{64}$/);

  const loaded = vault.load();
  assert.equal(loaded.valid, true);
  assert.equal(loaded.tampered, false);
  assert.equal(loaded.data.gp, 150);

  // Tamper with stored data
  const env = JSON.parse(storage.getItem(vault.key));
  env.data.gp = 99999;
  storage.setItem(vault.key, JSON.stringify(env));
  const tampered = vault.load();
  assert.equal(tampered.valid, false);
  assert.equal(tampered.tampered, true);

  // Skin store Node Map fallback + legacy localStorage migration
  const skinStore = createSkinStore();
  const ls = makeMemoryStorage();
  ls.setItem('ashen-veil-arena-skin-J1', 'data:image/png;base64,iVBORw0KGgo=');
  const migrated = await migrateLegacyLocalStorageSkins(ls, skinStore);
  assert.ok(Array.isArray(migrated.migrated) && migrated.migrated.includes('J1'));
  assert.equal(ls.getItem('ashen-veil-arena-skin-J1'), null);
  const got = await skinStore.get('J1');
  assert.ok(got);
});

test('ashen-veil i18n/strings.mjs: 100% key parity across 5 langs, zero empty strings, interpolation', () => {
  assert.deepEqual([...SUPPORTED_LANGS], ['fr', 'en', 'es', 'ja', 'zh']);
  const baseKeys = Object.keys(STRINGS.fr).sort();
  assert.ok(baseKeys.length >= 100);
  for (const lang of SUPPORTED_LANGS) {
    const keys = Object.keys(STRINGS[lang]).sort();
    assert.deepEqual(keys, baseKeys, `Key mismatch for language ${lang}`);
    for (const k of keys) {
      assert.equal(typeof STRINGS[lang][k], 'string');
      assert.ok(STRINGS[lang][k].trim().length > 0, `Empty string for ${lang}.${k}`);
    }
  }
  const interp = t('fr', 'hud.hp', { hp: 80, max: 100 });
  assert.ok(interp.includes('80') && interp.includes('100'));
});

test('ashen-veil assets & manifest.json: 9 WebPs valid RIFF+WEBP < 5 MiB + PWA manifest', async () => {
  for (const name of EXPECTED_WEBPS) {
    const buf = await fs.readFile(path.join(ASHEN_DIR, 'assets', name));
    assert.ok(buf.length > 16, `${name} too small`);
    assert.ok(buf.length < 5 * 1024 * 1024, `${name} exceeds 5 MiB`);
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF', `${name} missing RIFF header`);
    assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP', `${name} missing WEBP signature`);
  }

  const manifestRaw = await fs.readFile(path.join(ASHEN_DIR, 'manifest.json'), 'utf8');
  const manifest = JSON.parse(manifestRaw);
  assert.ok(manifest.name && manifest.short_name);
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.start_url);
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 1);
});

test('ashen-server.mjs: fast RFC 6455 loopback smoke test', async () => {
  const server = createAshenServer({ host: '127.0.0.1', port: 0 });
  let socket = null;
  try {
    const { url } = await server.listen();
    const u = new URL(url);

    // /health check
    const health = await new Promise((resolve, reject) => {
      http.get(`${url}/health`, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }));
      }).on('error', reject);
    });
    assert.equal(health.status, 200);
    assert.equal(health.body.ok, true);
    assert.equal(health.body.protocol, PROTOCOL_VERSION);

    // RFC 6455 upgrade + hello/welcome round-trip
    const key = crypto.randomBytes(16).toString('base64');
    const welcome = await new Promise((resolve, reject) => {
      const req = http.request({
        hostname: u.hostname,
        port: u.port,
        path: '/ws',
        headers: {
          Connection: 'Upgrade',
          Upgrade: 'websocket',
          'Sec-WebSocket-Key': key,
          'Sec-WebSocket-Version': '13',
        },
      });
      req.once('error', reject);
      req.once('upgrade', (res, sock) => {
        socket = sock;
        sock.once('data', (chunk) => {
          const len = chunk[1] & 0x7f;
          const off = len === 126 ? 4 : 2;
          const payload = chunk.subarray(off, off + (len === 126 ? chunk.readUInt16BE(2) : len));
          resolve(JSON.parse(payload.toString('utf8')));
        });
        const msgBuf = Buffer.from(JSON.stringify({ type: OPCODE.HELLO, name: 'Smoke' }), 'utf8');
        const mask = crypto.randomBytes(4);
        const masked = Buffer.allocUnsafe(msgBuf.length);
        for (let i = 0; i < msgBuf.length; i++) masked[i] = msgBuf[i] ^ mask[i & 3];
        sock.write(Buffer.concat([Buffer.from([0x81, 0x80 | msgBuf.length]), mask, masked]));
      });
      req.end();
    });
    assert.equal(welcome.type, OPCODE.WELCOME);
    assert.equal(welcome.protocol, PROTOCOL_VERSION);
  } finally {
    socket?.destroy();
    await server.close();
  }
});

test('ashen-veil sim.mjs symmetry, pillar smooth slide & i18n net.roomStatus {max}', () => {
  // 1) Mirror matches with exact unjittered spawns stay strictly symmetric (equal HP, draw) on standard & bridge.
  for (const variant of ['standard', 'bridge']) {
    const mirror = createSquadMatch({
      mode: '4v4',
      variant,
      seed: 42,
      practice: true,
      randomizePositions: false,
    });
    for (let i = 0; i < 60 * 120 && mirror.result === null; i++) {
      stepSquad(mirror, {}, [], 'arcane', TICK_DT, {});
    }
    const hpA = mirror.fighters.filter((u) => u.team === 0).reduce((s, u) => s + u.hp, 0);
    const hpB = mirror.fighters.filter((u) => u.team === 1).reduce((s, u) => s + u.hp, 0);
    assert.equal(mirror.result, 0, `${variant} mirror match must draw, got result=${mirror.result} (hpA=${hpA}, hpB=${hpB})`);
    assert.equal(hpA, hpB, `${variant} mirror team HPs must match (hpA=${hpA}, hpB=${hpB})`);
  }

  // 2) Walking into a pillar slides smoothly around radius 36 instead of freezing at origin.
  const pillarMatch = createSquadMatch({
    mode: '1v1',
    variant: 'pillars',
    seed: 7,
    practice: true,
  });
  const hero = pillarMatch.fighters[0];
  const pillar = terrainPillars[0];
  hero.x = pillar.x - 40;
  hero.y = pillar.y + 12;
  const startY = hero.y;
  for (let i = 0; i < 20; i++) {
    stepSquad(pillarMatch, { x: 1, y: 0, aim: { x: pillar.x + 100, y: pillar.y + 12 } }, [], 'arcane', TICK_DT, null);
  }
  assert.ok(hero.y > startY + 2, `hero should slide tangentially around pillar (startY=${startY}, endY=${hero.y})`);
  assert.ok(Math.hypot(hero.x - pillar.x, hero.y - pillar.y) >= 36, 'hero must remain outside pillar collision radius');

  // 3) net.roomStatus uses {max} dynamically in all 5 languages (no leftover {max} or hardcoded /4).
  for (const lang of SUPPORTED_LANGS) {
    const text = t(lang, 'net.roomStatus', { code: 'ABCDEF', label: 'J1', count: 1, max: 8 });
    assert.ok(text.includes('ABCDEF'), `${lang}: missing code in "${text}"`);
    assert.ok(text.includes('1/8'), `${lang}: missing 1/8 in "${text}"`);
    assert.equal(text.includes('{max}'), false, `${lang}: leftover {max} in "${text}"`);
    assert.equal(text.includes('/4'), false, `${lang}: hardcoded /4 in "${text}"`);
  }
});

test('ashen-veil SOLID modules, sw.js APP_SHELL 38/38 & Pareto ceilings', async () => {
  // 1) sound.mjs runs cleanly in pure Node (no window/document crash, mute/suspend/volumes/vibrate).
  const vibrated = [];
  const snd = createSoundEngine({
    isHidden: () => false,
    audioCtxFactory: () => null,
    vibrateFn: (p) => vibrated.push(p),
  });
  snd.unlock();
  snd.play('hit');
  snd.setMuted(true);
  snd.setMusic(false);
  assert.equal(snd.isMuted(), true);
  snd.setVolumes({ fx: 0.4, music: 0.2 });
  assert.equal(snd.getState().fxGain, 0.4);
  assert.equal(snd.getState().timerActive, false);
  snd.vibrate('dash', null, 'duel');
  assert.equal(vibrated[0], duelVibration('dash', null, 'duel'));
  snd.suspend();
  snd.close();

  // 2) skin-manager.mjs PNG header parser + dimension validator + Node hydrate/clear.
  const mkPngHdr = (w, h) => {
    const b = new Uint8Array(24);
    const v = new DataView(b.buffer);
    v.setUint32(0, 0x89504e47);
    v.setUint32(4, 0x0d0a1a0a);
    v.setUint32(12, 0x49484452);
    v.setUint32(16, w);
    v.setUint32(20, h);
    return b;
  };
  assert.equal(validSkinDimensions(192, 192), true);
  assert.equal(validSkinDimensions(768, 768), true);
  assert.equal(validSkinDimensions(1536, 768), true);
  assert.equal(validSkinDimensions(300, 300), false);
  assert.equal(parsePngHeader(mkPngHdr(768, 768)).valid, true);
  assert.equal(parsePngHeader(mkPngHdr(512, 512)).valid, false);
  assert.equal(parsePngHeader(new Uint8Array(12)).valid, false);
  const store = createSkinStore();
  const mgr = createSkinManager({
    skinStore: store,
    legacyStorage: makeMemoryStorage(),
    loadImage: async () => ({ naturalWidth: 192, naturalHeight: 192 }),
  });
  await store.set('J1', 'data:image/png;base64,AA==');
  assert.equal(await mgr.hydrate('J1'), 1);
  assert.equal(mgr.has('J1'), true);
  await mgr.clearSlot('J1');
  assert.equal(mgr.has('J1'), false);

  // 3) replay-controller.mjs pure Node VKP1 4v4 round-trip & frame metrics.
  const fm = createFrameMetrics();
  for (let i = 0; i < 20; i++) fm.note(i * 16.67);
  assert.match(fm.label(), /FPS/);
  const match = createSquadMatch({ mode: '4v4', variant: 'standard', seed: 11, practice: true });
  let lastStatus = '';
  const rc = createReplayController({
    getGame: () => ({ mode: 'duel', hero: match.fighters[0], boss: match.fighters[4], effects: [], arrows: [] }),
    getSquadMeta: () => ({ mode: '4v4', variant: 'standard', result: match.result }),
    onStatus: (m) => { lastStatus = m; },
  });
  for (let f = 0; f < 10; f++) {
    stepSquad(match, {}, [], 'arcane', TICK_DT, {});
    stepSquad(match, {}, [], 'arcane', TICK_DT, {});
    stepSquad(match, {}, [], 'arcane', TICK_DT, {});
    rc.recordSquad(match);
  }
  const enc = rc.exportVkp1();
  assert.ok(enc && enc.envelope.startsWith('AV2.'));
  const dec = rc.decodeVkp1(enc.envelope);
  assert.ok(dec && dec.fighterCount === 8 && dec.frameCount >= 2, `bad decode: ${lastStatus}`);

  // 4) sw.js APP_SHELL entries ALL exist on disk (38/38).
  const swSrc = await fs.readFile(path.join(ASHEN_DIR, 'sw.js'), 'utf8');
  assert.match(swSrc, /ashen-veil-shell-v4/);
  const shellMatches = [...swSrc.matchAll(/'(\.\.?\/[^']+)'/g)].map((m) => m[1]);
  assert.ok(shellMatches.length >= 38, `expected >= 38 sw.js APP_SHELL entries, got ${shellMatches.length}`);
  for (const rel of shellMatches) {
    const abs = path.resolve(ASHEN_DIR, rel);
    const stat = await fs.stat(abs);
    assert.ok(stat.isFile() && stat.size > 0, `missing sw.js APP_SHELL file: ${rel}`);
  }

  // 5) Pareto ceilings & zero innerHTML/eval/CDN across all modular client files.
  const appSrc = await fs.readFile(path.join(ASHEN_DIR, 'ashen-app.mjs'), 'utf8');
  const appLines = appSrc.split(/\r?\n/).length;
  const cssBytes = (await fs.stat(path.join(ASHEN_DIR, 'ashen.css'))).size;
  assert.ok(appLines < 700, `ashen-app.mjs must stay < 700 lines, got ${appLines}`);
  assert.ok(cssBytes < 26 * 1024, `ashen.css must stay < 26 KiB, got ${cssBytes}`);

  const modulePaths = [
    path.join(ASHEN_DIR, 'ashen-app.mjs'),
    path.join(ASHEN_DIR, 'src', 'audio', 'sound.mjs'),
    path.join(ASHEN_DIR, 'src', 'skins', 'skin-manager.mjs'),
    path.join(ASHEN_DIR, 'src', 'replay', 'replay-controller.mjs'),
    path.join(ASHEN_DIR, 'src', 'render', 'arena-renderer.mjs'),
    path.join(ASHEN_DIR, 'src', 'input', 'input-controller.mjs'),
    path.join(ASHEN_DIR, 'src', 'ui', 'shell-presenter.mjs'),
    path.join(ASHEN_DIR, 'src', 'juice', 'combat-juice.mjs'),
    path.join(ASHEN_DIR, 'src', 'audio', 'voice-director.mjs'),
    path.join(ASHEN_DIR, 'src', 'story', 'bestiary.mjs'),
    path.join(ASHEN_DIR, 'src', 'story', 'campaign.mjs'),
    path.join(ASHEN_DIR, 'src', 'story', 'qte-engine.mjs'),
    path.join(ASHEN_DIR, 'src', 'story', 'story-director.mjs'),
  ];
  for (const mp of modulePaths) {
    const src = await fs.readFile(mp, 'utf8');
    assert.equal(/\binnerHTML\b/.test(src.replace(/\/\/.*$/gm, '')), false, `${mp}: innerHTML forbidden`);
    assert.equal(/\b(?:eval|new Function)\b/.test(src), false, `${mp}: eval/Function forbidden`);
    assert.equal(/https?:\/\/(?!127\.0\.0\.1|localhost)/i.test(src), false, `${mp}: external URL forbidden`);
  }
});

test('ashen-veil AAA combat-juice D-SSS, pools, online safety & adaptive sound', () => {
  assert.equal(STYLE_RANKS.length, 7);
  assert.equal(STYLE_RANKS[0].id, 'D');
  assert.equal(STYLE_RANKS[6].id, 'SSS');

  const ranks = [];
  let overdrives = 0;
  const j = createCombatJuice({
    seed: 1337,
    onRankUp: (r) => ranks.push(r.id),
    onOverdrive: () => { overdrives++; },
  });
  for (let i = 0; i < 24; i++) {
    j.onHit({ x: 380, y: 260, angle: 0.3, value: 20, source: 'sword', isPlayer: true, isCrit: i % 3 === 0 });
    j.onSlash({ x: 380, y: 260, angle: 0.3, weapon: 'sword', isPlayer: true });
    j.onDash({ x: 360 + i, y: 260, angle: 0, facing: 1 });
    if (i % 4 === 0) j.onParry({ x: 380, y: 260, angle: 0, perfect: true, reflect: true, isPlayer: true });
    if (i % 6 === 0) j.onRiposte({ x: 380, y: 260, angle: 0, isPlayer: true });
    j.step(1 / 60, false);
  }
  const st = j.getState();
  assert.equal(st.styleRank.id, 'SSS');
  assert.ok(ranks.includes('S') && ranks.includes('SSS'), `missing rankUps: ${ranks}`);
  assert.ok(overdrives >= 1, 'onOverdrive should fire');
  assert.ok(st.particles.length <= 260 && st.shockwaves.length <= 24 && st.decals.length <= 20 && st.afterimages.length <= 28 && st.slashes.length <= 18 && st.callouts.length <= 12 && st.soulOrbs.length <= 24);

  // Online kill MUST NOT trigger hitstop/slowmo
  j.reset();
  j.onKill({ x: 400, y: 300, killerX: 300, killerY: 300, label: 'J3', isPlayerKill: true, isFinal: true, online: true });
  const onlineStep = j.step(1 / 60, false);
  assert.equal(onlineStep.hitstopActive, false);
  assert.equal(onlineStep.timeScale, 1);

  // Quiet mode zeroes shake/flash/chroma/speedLines/letterbox
  j.onHit({ x: 400, y: 300, value: 30, isPlayer: true, isCrit: true });
  j.onKill({ x: 400, y: 300, isPlayerKill: true, isFinal: true, online: false });
  const qStep = j.step(1 / 60, true);
  assert.equal(qStep.timeScale, 1);
  assert.equal(qStep.hitstopActive, false);
  assert.equal(j.getState().shakeX, 0);
  assert.equal(j.getState().impactFlash, 0);
  assert.equal(j.getState().chroma, 0);

  // Adaptive sound intensity + new dopamine events + haptics
  const vibs = [];
  const snd = createSoundEngine({ isHidden: () => false, audioCtxFactory: () => null, vibrateFn: (p) => vibs.push(p) });
  snd.setIntensity(0.85);
  assert.equal(snd.getState().intensity, 0.85);
  for (const ev of ['kill', 'streak', 'rankUp', 'overdrive', 'reflect']) {
    snd.play(ev, { combo: 6, rankIndex: 5 });
    assert.ok(duelVibration(ev, null, 'squad'), `missing haptic for ${ev}`);
  }
  snd.close();
});

test('ashen-veil FF Chronicle (7 acts), 36 Bestiary, 29 JP neural voices & QTE engine', async () => {
  // 1) 36 unique monsters, 6 families, filters & completion stats
  assert.equal(BESTIARY_FAMILIES.length, 6);
  assert.equal(BESTIARY.length, 36);
  assert.equal(new Set(BESTIARY.map((m) => m.id)).size, 36);
  assert.equal(filterBestiary({ family: 'archon' }).length, 6);
  assert.equal(computeBestiaryStats({ ash_warden: { seen: true, kills: 1 } }).completionPct, 3);

  // 2) 7 Campaign Acts, valid boss links, all 29 voices referenced, Act VII ends with nar_epilogue
  assert.equal(Object.keys(CHARACTERS).length, 6);
  assert.equal(CAMPAIGN_ACTS.length, 7);
  assert.equal(isActUnlocked('act1', []), true);
  assert.equal(isActUnlocked('act2', []), false);
  assert.equal(isActUnlocked('act2', ['act1']), true);
  assert.equal(getNextActId('act1'), 'act2');
  assert.equal(getNextActId('act7'), null);
  assert.equal(CAMPAIGN_ACTS[6].outroLines.at(-1).voiceId, 'nar_epilogue');
  const voiceSet = new Set(VOICE_IDS);
  for (const act of CAMPAIGN_ACTS) {
    assert.ok(BESTIARY.some((m) => m.id === act.bossId), `missing boss ${act.bossId}`);
    for (const ln of [...act.introLines, ...act.outroLines]) {
      assert.ok(voiceSet.has(ln.voiceId), `invalid voiceId ${ln.voiceId}`);
    }
  }

  // 3) All 29 Japanese neural MP3 files exist (> 3 KiB each, total < 1.2 MiB) & manifest matches
  const voicesDir = path.join(ASHEN_DIR, 'assets', 'voices');
  const manifest = JSON.parse(await fs.readFile(path.join(voicesDir, 'manifest.json'), 'utf8'));
  assert.equal(manifest.length, 29);
  let totalBytes = 0;
  for (const id of VOICE_IDS) {
    const stat = await fs.stat(path.join(voicesDir, `${id}.mp3`));
    assert.ok(stat.size > 3072, `${id}.mp3 too small: ${stat.size}`);
    totalBytes += stat.size;
  }
  assert.ok(totalBytes < 1.2 * 1024 * 1024, `voices exceed 1.2 MiB: ${totalBytes}`);

  // 4) voice-director.mjs Node-safe playback, ducking & fallback
  const ducks = [];
  const mockAudio = () => ({
    currentTime: 0,
    volume: 1,
    preload: '',
    listeners: {},
    addEventListener(k, fn) { this.listeners[k] = fn; },
    removeEventListener(k) { delete this.listeners[k]; },
    play() { return Promise.resolve(); },
    pause() {},
    load() {},
  });
  const vd = createVoiceDirector({ enabled: true, onDuck: (d) => ducks.push(d), audioFactory: mockAudio });
  vd.play('nar_act1', '灰の帳');
  assert.equal(vd.isSpeaking(), true);
  vd.stop();
  vd.dispose();
  assert.ok(ducks.includes(true) && ducks.includes(false), `unexpected ducks: ${ducks}`);

  // 5) qte-engine.mjs strike, clash, sequence & drawQteOverlay stack parity
  const qte = createQteEngine();
  qte.start({ kind: 'sequence', steps: ['E', 'F', 'ESP'], duration: 3.0 });
  assert.equal(qte.triggerInput('E').accepted, true);
  assert.equal(qte.triggerInput('F').accepted, true);
  const done = qte.triggerInput('Space');
  assert.equal(done.finished, true);
  assert.equal(done.grade, 'perfect');

  let depth = 0;
  const noop = () => {};
  const grad = () => ({ addColorStop: noop });
  const mockCtx = new Proxy({ save: () => { depth++; }, restore: () => { depth--; }, measureText: () => ({ width: 40 }), createLinearGradient: grad, createRadialGradient: grad }, {
    get: (t, k) => (k in t ? t[k] : noop),
    set: () => true,
  });
  drawQteOverlay(mockCtx, qte.getState(), false);
  assert.equal(depth, 0);
});
