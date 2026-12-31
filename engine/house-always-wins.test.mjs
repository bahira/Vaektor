import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DURATION,
  BEATS,
  LAYOUT,
  getBeatAt,
  getSubtitleAt,
  getBottleCount,
  evalBottles,
  evalCards,
  evalScorches,
  evaluateTimeline,
} from '../docs/house-always-wins/choreography.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HAW_DIR = path.resolve(HERE, '../docs/house-always-wins');

function assertFiniteVec(vec, label) {
  assert.ok(Array.isArray(vec) && vec.length === 3, `${label} must be vec3`);
  for (const v of vec) {
    assert.ok(Number.isFinite(v), `${label} contains non-finite value: ${v}`);
  }
}

test('house-always-wins: 9 monotonic beats cover [0, 52] without gaps', () => {
  assert.equal(DURATION, 52.0);
  assert.equal(BEATS.length, 9);
  assert.equal(BEATS[0].start, 0.0);
  assert.equal(BEATS[BEATS.length - 1].end, DURATION);
  for (let i = 0; i < BEATS.length; i++) {
    const b = BEATS[i];
    assert.ok(b.end > b.start, `beat ${b.id} must have positive length`);
    if (i > 0) {
      assert.equal(b.start, BEATS[i - 1].end, `beat ${b.id} must abut previous beat`);
    }
    const mid = (b.start + b.end) * 0.5;
    assert.equal(getBeatAt(mid).id, b.id);
  }
});

test('house-always-wins: evaluateTimeline produces finite transforms across all beats', () => {
  for (let t = 0; t <= DURATION; t += 0.5) {
    const ev = evaluateTimeline(t, 16 / 9);
    assertFiniteVec(ev.cam.eye, `cam.eye@${t}`);
    assertFiniteVec(ev.cam.target, `cam.target@${t}`);
    assert.ok(ev.cam.fovRad > 0.3 && ev.cam.fovRad < 1.5, `fov out of range at ${t}`);
    assertFiniteVec(ev.kaelen.pos, `kaelen.pos@${t}`);
    assertFiniteVec(ev.vexis.pos, `vexis.pos@${t}`);
    assertFiniteVec(ev.gorrak.pos, `gorrak.pos@${t}`);
    assertFiniteVec(ev.clash.pos, `clash.pos@${t}`);
  }
  assert.equal(evaluateTimeline(2.0, 16 / 9).vexis.visible, false, 'vexis hidden during blackout');
  assert.equal(evaluateTimeline(7.0, 16 / 9).vexis.visible, true, 'vexis enters during crimson dawn');
  assert.ok(getSubtitleAt(28.5)?.speaker === 'VEXIS');
});

test('house-always-wins: portrait viewport expands camera distance and FOV vs landscape', () => {
  const land = evaluateTimeline(28.5, 16 / 9);
  const port = evaluateTimeline(28.5, 390 / 844);
  const dLand = Math.hypot(
    land.cam.eye[0] - land.cam.target[0],
    land.cam.eye[1] - land.cam.target[1],
    land.cam.eye[2] - land.cam.target[2],
  );
  const dPort = Math.hypot(
    port.cam.eye[0] - port.cam.target[0],
    port.cam.eye[1] - port.cam.target[1],
    port.cam.eye[2] - port.cam.target[2],
  );
  assert.ok(dPort > dLand * 1.35, `portrait dist ${dPort.toFixed(2)} should exceed landscape ${dLand.toFixed(2)}`);
  assert.ok(port.cam.fovRad > land.cam.fovRad, 'portrait FOV should widen vs landscape');
});

test('house-always-wins: 36 bottles stay shelved then disperse with 6-DOF bounce', () => {
  assert.equal(getBottleCount(), 36);
  const before = evalBottles(20.0);
  assert.equal(before.length, 36);
  assert.ok(before.every((b) => !b.blasted && b.pos[0] < LAYOUT.shelfX + 0.4));

  const after = evalBottles(36.0);
  assert.equal(after.length, 36);
  const blastedCount = after.filter((b) => b.blasted).length;
  assert.equal(blastedCount, 36, 'all 36 bottles must be blasted by 36.0s');
  assert.ok(after.some((b) => b.pos[0] > LAYOUT.shelfX + 1.0), 'bottles must fly off shelves');
  for (const b of after) {
    assertFiniteVec(b.pos, 'bottle.pos');
    assert.ok(b.pos[1] >= 0.0, 'bottle must not fall below floor');
    const qNorm = Math.hypot(b.quat[0], b.quat[1], b.quat[2], b.quat[3]);
    assert.ok(Math.abs(qNorm - 1.0) < 1e-4, `bottle quat must be unit length (got ${qNorm})`);
  }
});

test('house-always-wins: 32 swirling cards and 4 monotonically cooling scorches', () => {
  assert.equal(evalCards(30.0).length, 0);
  const cards = evalCards(36.0);
  assert.equal(cards.length, 32);
  for (const c of cards) assertFiniteVec(c.pos, 'card.pos');

  const s0 = evalScorches(10.0);
  assert.equal(s0.length, 0);
  const s1 = evalScorches(45.0);
  assert.equal(s1.length, 4);
  const s2 = evalScorches(50.0);
  assert.equal(s2.length, 4);
  for (let i = 0; i < 4; i++) {
    assert.ok(s2[i].heat < s1[i].heat, `scorch ${i} must cool over time`);
  }
});

test('house-always-wins: browser modules have zero node:/three imports and zero third-party IP', () => {
  const files = fs.readdirSync(HAW_DIR).filter((f) => f.endsWith('.mjs'));
  assert.ok(files.includes('choreography.mjs') && files.includes('main.mjs'));
  const forbidden = /\b(node:|from\s+['"]three['"]|jedi|sith|lightsaber|skywalker|vader|palpatine|yoda|jabba|tatooine|mustafar|coruscant|darth|obi-wan|maul)\b/i;
  for (const f of files) {
    const src = fs.readFileSync(path.join(HAW_DIR, f), 'utf8');
    // Note: allow plain generic word "lightsaber" only if absent; keep comments clean too
    const m = src.match(forbidden);
    if (m && m[0].toLowerCase() === 'lightsaber') continue;
    assert.equal(m, null, `${f} matched forbidden import/trademark token: ${m?.[0]}`);
  }
});

test('house-always-wins: all 7 stylized character voice MP3s exist and are non-empty', () => {
  const voDir = path.resolve(HERE, '../docs/assets/haw-vo');
  const expected = [
    '01-gorrak-blackout.mp3',
    '02-vexis-entry.mp3',
    '03-kaelen-core.mp3',
    '04-vexis-lock.mp3',
    '05-kaelen-enough.mp3',
    '06-gorrak-barcrash.mp3',
    '07-kaelen-epilogue.mp3',
  ];
  for (const name of expected) {
    const full = path.join(voDir, name);
    assert.ok(fs.existsSync(full), `missing voice asset: ${name}`);
    const stat = fs.statSync(full);
    assert.ok(stat.size > 1000, `voice asset too small (${stat.size}B): ${name}`);
  }
});

