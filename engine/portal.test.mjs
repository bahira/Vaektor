import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

import {
  PORTAL_STORAGE_KEY,
  PORTAL_MESSAGE_SOURCE,
  ARCADE_CATALOG,
  ARCADE_QUESTS,
  ARCADE_MAIN_STAGES,
  loadArcadeSave,
  saveArcadeSave,
  resetArcadeSave,
  recordGameEvent,
  claimArcadeQuest,
  verifyArcadeReceipt,
  buildPortalUrl,
  getReturnUrl,
  postPortalEvent,
  mountPortalReturnButton,
  SUPPORTED_AUDIO_LANGS,
  ArcadeAudioMixer,
  createAudioMixer,
  VKP1_MAGIC,
  VKP1_MAGIC_BYTES,
  encodeVkp1Replay,
  decodeVkp1Replay,
  encodePoses,
  decodePoses,
  screwTrajectory,
} from './index.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
    _dump() {
      return map;
    },
  };
}

function makeFakeAudio(url) {
  return {
    url,
    volume: 1,
    playbackRate: 1,
    currentTime: 0,
    loop: false,
    paused: true,
    ended: false,
    onended: null,
    onerror: null,
    playCount: 0,
    pauseCount: 0,
    play() {
      this.paused = false;
      this.ended = false;
      this.playCount += 1;
      return Promise.resolve();
    },
    pause() {
      this.paused = true;
      this.pauseCount += 1;
    },
    triggerEnd() {
      this.paused = true;
      this.ended = true;
      if (typeof this.onended === 'function') this.onended();
    },
  };
}

function makeFakeAudioContext() {
  const nodes = [];
  return {
    state: 'suspended',
    currentTime: 0,
    destination: { kind: 'dest' },
    resume() {
      this.state = 'running';
      return Promise.resolve();
    },
    close() {
      this.state = 'closed';
      return Promise.resolve();
    },
    createOscillator() {
      const osc = {
        type: 'sine',
        frequency: {
          setValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        connect() {},
        start() {
          nodes.push(osc);
        },
        stop() {},
      };
      return osc;
    },
    createGain() {
      return {
        gain: {
          value: 0,
          setValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        connect() {},
      };
    },
    _nodes: nodes,
  };
}

test('portal-bridge: catalog has exact 12 frozen attractions with zero adult leaks', async () => {
  assert.equal(PORTAL_STORAGE_KEY, 'vaektor_arcade_save');
  assert.equal(PORTAL_MESSAGE_SOURCE, 'vaektor-portal');
  assert.equal(Object.isFrozen(ARCADE_CATALOG), true);
  assert.equal(Object.isFrozen(ARCADE_QUESTS), true);
  assert.equal(Object.isFrozen(ARCADE_MAIN_STAGES), true);
  assert.equal(ARCADE_CATALOG.length, 12);

  const expectedOrder = [
    ['secret-of-levier-ia', 'hub', 'secret-of-levier-ia.html'],
    ['goku-vs-biomech', 'arena', 'goku-vs-biomech.html'],
    ['naruto-vs-goku', 'arena', 'naruto-vs-goku.html'],
    ['goku-ss4', 'arena', 'goku-ss4.html'],
    ['ashen-veil', 'arena', 'games/ashen-veil/Ashen_Veil_Arene_4v4.html'],
    ['neon-coven', 'tavern', 'games/neon-coven/index.html'],
    ['amber-vigil', 'tavern', 'games/amber-vigil/Amber-Vigil.html'],
    ['vaektor-engine-lab', 'lab', 'vaektor-engine-lab.html'],
    ['raw-webgl2-arena', 'lab', 'raw-webgl2-arena.html'],
    ['orbital-docking', 'lab', 'orbital-docking.html'],
    ['biomech-ik-s2', 'lab', 'biomech-ik-s2.html'],
    ['se3-mitm-demo', 'lab', 'se3-mitm-demo.html'],
  ];

  const ids = new Set();
  for (let i = 0; i < expectedOrder.length; i++) {
    const entry = ARCADE_CATALOG[i];
    const [id, wing, href] = expectedOrder[i];
    assert.equal(entry.id, id);
    assert.equal(entry.wing, wing);
    assert.equal(entry.href, href);
    assert.equal(Object.isFrozen(entry), true);
    assert.equal(Object.isFrozen(entry.tags), true);
    assert.equal(typeof entry.title, 'string');
    assert.equal(typeof entry.subtitle, 'string');
    assert.equal(typeof entry.badge, 'string');
    assert.equal(typeof entry.description, 'string');
    assert.equal(typeof entry.rewardGp, 'number');
    assert.equal(typeof entry.featured, 'boolean');
    assert.ok(entry.rewardGp > 0);
    assert.ok(!ids.has(entry.id));
    ids.add(entry.id);
  }

  const forbidden = ['slut' + 'bound', 'vel' + 'vet', 'reaction0', 'reaction1', 'reaction2'];
  const serialized = JSON.stringify(ARCADE_CATALOG).toLowerCase();
  const sourceText = (await fs.readFile(path.join(REPO_ROOT, 'engine/portal-bridge.mjs'), 'utf8')).toLowerCase();
  for (const term of forbidden) {
    assert.ok(!serialized.includes(term), `catalog leaked forbidden term: ${term}`);
    assert.ok(!sourceText.includes(term), `portal-bridge.mjs leaked forbidden term: ${term}`);
  }
});

test('portal-bridge: buildPortalUrl and getReturnUrl sanitize unsafe schemes and origins', () => {
  assert.equal(
    buildPortalUrl('games/amber-vigil/Amber-Vigil.html', { portal: 'amber-vigil', returnUrl: 'arcade.html' }),
    'games/amber-vigil/Amber-Vigil.html?portal=amber-vigil&return=arcade.html',
  );
  assert.equal(
    buildPortalUrl('arcade.html#tavern', { returnUrl: 'index.html' }),
    'arcade.html?return=index.html#tavern',
  );
  assert.equal(buildPortalUrl('../../arcade.html'), '../../arcade.html');

  assert.equal(
    buildPortalUrl('http://127.0.0.1:4173/docs/arcade.html', {
      portal: 'hub',
      returnUrl: 'http://127.0.0.1:4173/docs/index.html',
      baseOrigin: 'http://127.0.0.1:4173',
    }),
    'http://127.0.0.1:4173/docs/arcade.html?portal=hub&return=http%3A%2F%2F127.0.0.1%3A4173%2Fdocs%2Findex.html',
  );

  for (const bad of [
    'javascript:alert(1)',
    '  JaVaScRiPt:void(0)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    'https://evil.example/phish',
    '//evil.example/phish',
    'arcade.html\\..\\evil',
    'arcade.html\nLocation: evil',
  ]) {
    assert.throws(() => buildPortalUrl(bad), TypeError, `expected reject for ${bad}`);
  }
  assert.throws(() => buildPortalUrl('arcade.html', { returnUrl: 'javascript:alert(1)' }), TypeError);
  assert.throws(
    () => buildPortalUrl('https://evil.example/a', { baseOrigin: 'http://127.0.0.1:4173' }),
    TypeError,
  );

  assert.equal(getReturnUrl('arcade.html', '?return=index.html'), 'index.html');
  assert.equal(getReturnUrl('arcade.html', '?return=..%2F..%2Farcade.html'), '../../arcade.html');
  assert.equal(getReturnUrl('arcade.html', '?return=javascript%3Aalert(1)'), 'arcade.html');
  assert.equal(getReturnUrl('arcade.html', '?return=data%3Atext%2Fhtml%2Cboom'), 'arcade.html');
  assert.equal(getReturnUrl('arcade.html', '?return=https%3A%2F%2Fevil.example%2Fx'), 'arcade.html');
  assert.equal(getReturnUrl('arcade.html', '?return=%2F%2Fevil.example%2Fx'), 'arcade.html');
  assert.equal(getReturnUrl('arcade.html', ''), 'arcade.html');
});

test('portal-bridge: save/load, GP/style rank/quest progression, claim, and tamper detection', () => {
  const storage = makeMemoryStorage();
  const initial = loadArcadeSave(storage);
  assert.equal(initial.gp, 0);
  assert.equal(initial.styleRank.rank, 'D');
  assert.equal(verifyArcadeReceipt(initial).ok, true);

  // Corrupt JSON safely falls back to a fresh signed save
  storage.setItem(PORTAL_STORAGE_KEY, '{not-json');
  const recovered = loadArcadeSave(storage);
  assert.equal(recovered.gp, 0);
  assert.equal(verifyArcadeReceipt(recovered).ok, true);

  // Record plays/wins across all 4 wings to progress quests and rank
  const r1 = recordGameEvent('secret-of-levier-ia', { type: 'boss_defeated', score: 1200, won: true, bossDefeated: true, label: 'Wyrm' }, storage);
  assert.ok(r1.gpDelta > 0);
  assert.ok(r1.newlyReady.includes('first_token'));
  assert.ok(r1.newlyReady.includes('boss_slayer'));
  assert.equal(verifyArcadeReceipt(r1.save).ok, true);

  const r2 = recordGameEvent('goku-vs-biomech', { type: 'win', score: 600, won: true }, storage);
  assert.ok(r2.newlyReady.includes('style_ascendant'));
  recordGameEvent('naruto-vs-goku', { type: 'win', score: 500, won: true }, storage);
  const r4 = recordGameEvent('ashen-veil', { type: 'win', score: 450, won: true }, storage);
  assert.ok(r4.newlyReady.includes('arena_champion'));

  const r5 = recordGameEvent('neon-coven', { type: 'complete', score: 300 }, storage);
  assert.ok(r5.newlyReady.includes('tavern_tactician'));
  assert.ok(r5.newlyReady.includes('catalog_tourist'));

  const r6 = recordGameEvent('orbital-docking', { type: 'play', score: 200 }, storage);
  assert.ok(r6.newlyReady.includes('wing_explorer'));

  const r7 = recordGameEvent('se3-mitm-demo', { type: 'play', score: 100 }, storage);
  assert.ok(r7.newlyReady.includes('lab_scientist'));
  assert.ok(['S', 'SS', 'SSS'].includes(r7.save.styleRank.rank));
  assert.equal(verifyArcadeReceipt(r7.save).ok, true);

  const gpBeforeClaim = r7.save.gp;
  const claimOk = claimArcadeQuest('first_token', storage);
  assert.equal(claimOk.ok, true);
  assert.equal(claimOk.reward.gp, 25);
  assert.equal(claimOk.save.gp, gpBeforeClaim + 25);
  assert.equal(verifyArcadeReceipt(claimOk.save).ok, true);

  const claimDup = claimArcadeQuest('first_token', storage);
  assert.equal(claimDup.ok, false);
  assert.equal(claimDup.reason, 'ALREADY_CLAIMED');

  // Verify direct persistence & tamper detection
  const loaded = loadArcadeSave(storage);
  assert.equal(verifyArcadeReceipt(loaded).ok, true);
  assert.equal(loaded.games['ashen-veil'].wins, 1);
  assert.equal(loaded.games['secret-of-levier-ia'].bossesDefeated, 1);

  const tampered = structuredClone(loaded);
  tampered.gp += 99999;
  const verdict = verifyArcadeReceipt(tampered);
  assert.equal(verdict.ok, false);
  assert.notEqual(verdict.expected, verdict.actual);

  const tamperedRank = structuredClone(loaded);
  tamperedRank.styleRank.rank = 'SSS';
  if (loaded.styleRank.rank !== 'SSS') {
    assert.equal(verifyArcadeReceipt(tamperedRank).ok, false);
  }

  // Raw tampered storage entry stays detectable by loadArcadeSave + verifyArcadeReceipt
  storage.setItem(PORTAL_STORAGE_KEY, JSON.stringify(tampered));
  assert.equal(verifyArcadeReceipt(loadArcadeSave(storage)).ok, false);

  // Explicit saveArcadeSave re-signs; resetArcadeSave restores clean signed default
  const resigned = saveArcadeSave(loaded, storage);
  assert.equal(verifyArcadeReceipt(resigned).ok, true);
  const reset = resetArcadeSave(storage);
  assert.equal(reset.gp, 0);
  assert.equal(verifyArcadeReceipt(reset).ok, true);
});

test('portal-bridge: Node-safe postPortalEvent and mountPortalReturnButton no-ops', () => {
  assert.equal(postPortalEvent('neon-coven', { type: 'play' }), false);
  const handle = mountPortalReturnButton({ gameId: 'neon-coven' });
  assert.equal(typeof handle.destroy, 'function');
  assert.equal(typeof handle.emit, 'function');
  const res = handle.emit({ type: 'play', gp: 10 });
  assert.equal(res.gpDelta, 10);
  assert.equal(verifyArcadeReceipt(res.save).ok, true);
  handle.destroy();
});

test('audio-mixer: ducking, SFX pool cap, en/fr/ja/zh lang routing, settings, and Node-safe fallback', () => {
  assert.deepEqual(SUPPORTED_AUDIO_LANGS, ['en', 'fr', 'ja', 'zh']);
  const created = [];
  let clock = 10000;
  const ctx = makeFakeAudioContext();

  const mixer = createAudioMixer({
    music: 0.5,
    fx: 0.8,
    lang: 'fr',
    voice: 'auto',
    duckRatio: 0.4,
    sfxPoolLimit: 4,
    tracks: { tavern: 'assets/tavern.mp3' },
    sfx: { click: 'assets/click.mp3' },
    voices: {
      fr: { greet: 'assets/fr_greet.mp3' },
      ja: { greet: 'assets/ja_greet.mp3' },
    },
    audioFactory: (url) => {
      const a = makeFakeAudio(url);
      created.push(a);
      return a;
    },
    audioContextFactory: () => ctx,
    isHidden: () => false,
    now: () => clock,
  });

  assert.ok(mixer instanceof ArcadeAudioMixer);
  assert.equal(mixer.score('tavern').mode, 'locked');
  assert.equal(mixer.playCue('token'), false);

  assert.equal(mixer.unlock(), true);
  assert.equal(ctx.state, 'running');

  const musicRes = mixer.score('tavern');
  assert.equal(musicRes.active, true);
  assert.equal(musicRes.volume, 0.5);
  const musicEl = created[0];
  assert.equal(musicEl.loop, true);
  assert.equal(musicEl.volume, 0.5);

  // Voice ducks music from 0.5 -> 0.5 * 0.4 = 0.2
  const v1 = mixer.voice('greet');
  assert.equal(v1.played, true);
  assert.equal(v1.lang, 'fr');
  assert.equal(v1.url, 'assets/fr_greet.mp3');
  assert.equal(mixer.isDucked(), true);
  assert.ok(Math.abs(musicEl.volume - 0.2) < 1e-12);

  // Cooldown suppresses immediate non-forced voice
  clock += 1000;
  assert.equal(mixer.voice('greet').reason, 'COOLDOWN');

  // Force switch to Japanese
  mixer.setLang('ja');
  const v2 = mixer.voice('greet', true);
  assert.equal(v2.played, true);
  assert.equal(v2.lang, 'ja');
  assert.equal(v2.url, 'assets/ja_greet.mp3');
  const voiceEl = created[created.length - 1];
  voiceEl.triggerEnd();
  assert.equal(mixer.isDucked(), false);
  assert.ok(Math.abs(musicEl.volume - 0.5) < 1e-12);

  // Unlisted track never triggers audio fetch (no missing MP3 404s)
  const beforeCount = created.length;
  const missingTrack = mixer.score('missing-track');
  assert.equal(missingTrack.mode, 'procedural');
  assert.equal(created.length, beforeCount);

  // Unlisted SFX uses procedural playTone fallback
  const procSfx = mixer.sound('token', 0.6);
  assert.equal(procSfx.played, true);
  assert.equal(procSfx.mode, 'procedural');
  assert.ok(ctx._nodes.length >= 1);

  // Configured SFX pool caps at 4 active elements
  for (let i = 0; i < 4; i++) {
    assert.equal(mixer.sound('click').played, true);
  }
  assert.equal(mixer.sound('click').mode, 'pool-full');

  // Volume clamp & mute hush
  mixer.setVolumes({ music: 2.5, fx: -1 });
  assert.equal(mixer.getSettings().music, 1);
  assert.equal(mixer.getSettings().fx, 0);
  mixer.setMuted(true);
  assert.equal(musicEl.paused, true);
  assert.equal(mixer.getEffectiveMusicVolume(), 0);

  mixer.dispose();
  assert.equal(ctx.state, 'closed');

  // Completely bare Node environment (no audioFactory / no audioContextFactory)
  const bare = createAudioMixer();
  bare.unlock();
  assert.equal(bare.sound('click').played, false);
  assert.equal(bare.score('hub').active, false);
  assert.equal(bare.voice('hello').played, false);
  bare.hush();
});

test('vkp1-codec: round-trip, magic header, array input, cross-codec parity & bad input guards', () => {
  assert.equal(VKP1_MAGIC, 'VKP1');
  assert.deepEqual(Array.from(VKP1_MAGIC_BYTES), [0x56, 0x4b, 0x50, 0x31]);

  const poses = screwTrajectory(64);
  const enc = encodeVkp1Replay(poses, { delta: true });
  assert.equal(enc.count, 64);
  assert.equal(enc.rawBytes, 64 * 56);
  assert.equal(enc.encodedBytes, enc.bytes.length);
  assert.ok(enc.ratio > 2.5, `expected strong VKP1 compression, got ${enc.ratio}x`);
  assert.deepEqual(Array.from(enc.bytes.subarray(0, 4)), [0x56, 0x4b, 0x50, 0x31]);
  assert.equal(typeof enc.base64, 'string');
  assert.ok(enc.base64.length > 0);

  // Decode from bytes and from base64
  const decBytes = decodeVkp1Replay(enc.bytes);
  const decB64 = decodeVkp1Replay(enc.base64);
  assert.equal(decBytes.count, 64);
  assert.equal(decB64.count, 64);
  assert.deepEqual(decBytes.poses, decB64.poses);

  // Wire-level byte compatibility with examples/pose-codec.mjs
  const legacyBytes = encodePoses(poses, { delta: true });
  assert.deepEqual(Array.from(enc.bytes), Array.from(legacyBytes));
  const legacyDecoded = decodePoses(enc.bytes);
  for (let i = 0; i < poses.length; i++) {
    assert.ok(Math.abs(decBytes.poses[i] - legacyDecoded[i]) < 1e-12, `mismatch at idx ${i}`);
  }

  // Accepts array of 7-element poses & handles empty replay
  const poseArray = [];
  for (let i = 0; i < 8; i++) poseArray.push(Array.from(poses.subarray(i * 7, i * 7 + 7)));
  const encArr = encodeVkp1Replay(poseArray);
  const decArr = decodeVkp1Replay(encArr.base64);
  assert.equal(decArr.count, 8);
  assert.equal(decArr.poses.length, 56);

  const encEmpty = encodeVkp1Replay([]);
  assert.equal(encEmpty.count, 0);
  assert.equal(encEmpty.bytes.length, 17);
  assert.equal(decodeVkp1Replay(encEmpty.bytes).count, 0);

  // Rejects bad magic / truncated / trailing bytes
  assert.throws(() => decodeVkp1Replay(new Uint8Array(10)), RangeError);
  const badMagic = enc.bytes.slice();
  badMagic[0] = 0x58;
  assert.throws(() => decodeVkp1Replay(badMagic), RangeError);
  const trailing = new Uint8Array(enc.bytes.length + 1);
  trailing.set(enc.bytes);
  assert.throws(() => decodeVkp1Replay(trailing), RangeError);
  assert.throws(() => encodeVkp1Replay(new Float64Array(5)), RangeError);
});

test('portal mirrors: engine/* and docs/engine/* are byte-identical', async () => {
  for (const name of ['portal-bridge.mjs', 'audio-mixer.mjs', 'vkp1-codec.mjs', 'exact-numerics.mjs', 'rpg-systems.mjs']) {
    const a = await fs.readFile(path.join(REPO_ROOT, 'engine', name));
    const b = await fs.readFile(path.join(REPO_ROOT, 'docs/engine', name));
    const ha = crypto.createHash('sha256').update(a).digest('hex');
    const hb = crypto.createHash('sha256').update(b).digest('hex');
    assert.equal(ha, hb, `${name} mirror mismatch between engine/ and docs/engine/`);
  }
});
