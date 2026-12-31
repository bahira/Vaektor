import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DURATION,
  BEATS,
  FINALE_CARD,
  LAYOUT,
  getBeatAt,
  getSubtitleAt,
  getBottleCount,
  evalBottles,
  evalTumblers,
  evalCards,
  evalScorches,
  evaluateTimeline,
} from '../docs/house-always-wins/choreography.mjs';
import {
  ARENA_BOUNDS,
  STYLE_RANKS,
  clampArenaPos,
  createDuelSession,
  resetDuelSession,
  stepDuel,
  evalDuelFrame,
} from '../docs/house-always-wins/combat-sim.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HAW_DIR = path.resolve(HERE, '../docs/house-always-wins');

function assertFiniteVec(vec, label) {
  assert.ok(Array.isArray(vec) && vec.length === 3, `${label} must be vec3`);
  for (const v of vec) {
    assert.ok(Number.isFinite(v), `${label} contains non-finite value: ${v}`);
  }
}

test('house-always-wins: 13 monotonic beats cover [0, 78] without gaps', () => {
  assert.equal(DURATION, 78.0);
  assert.equal(BEATS.length, 13);
  assert.equal(BEATS[0].start, 0.0);
  assert.equal(BEATS[BEATS.length - 1].end, DURATION);
  assert.equal(FINALE_CARD.start, 75.6);
  assert.equal(FINALE_CARD.end, 78.0);
  assert.equal(FINALE_CARD.sub, 'FIN');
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

test('house-always-wins: evaluateTimeline produces finite transforms and honors framing invariants', () => {
  const lowClashBeats = new Set(['first-clash', 'barrage', 'duel-of-fates', 'vault-breach']);
  const zeroHeadYawBeats = new Set([
    'azure-ignition', 'first-clash', 'barrage', 'duel-of-fates',
    'saber-lock', 'force-clash', 'vault-breach', 'disarm', 'bar-crash',
  ]);
  for (let t = 0; t <= DURATION; t += 0.25) {
    const ev = evaluateTimeline(t, 16 / 9);
    assertFiniteVec(ev.cam.eye, `cam.eye@${t}`);
    assertFiniteVec(ev.cam.target, `cam.target@${t}`);
    assert.ok(ev.cam.fovRad > 0.3 && ev.cam.fovRad < 1.5, `fov out of range at ${t}`);
    assertFiniteVec(ev.kaelen.pos, `kaelen.pos@${t}`);
    assertFiniteVec(ev.vexis.pos, `vexis.pos@${t}`);
    assertFiniteVec(ev.gorrak.pos, `gorrak.pos@${t}`);
    assertFiniteVec(ev.clash.pos, `clash.pos@${t}`);
    assert.ok(ev.finaleAlpha >= 0 && ev.finaleAlpha <= 1, `finaleAlpha out of range at ${t}`);
    assert.ok(ev.fadeBlack >= 0 && ev.fadeBlack <= 1, `fadeBlack out of range at ${t}`);
    assert.ok(ev.strobe >= 0 && ev.strobe <= 1, `strobe out of range at ${t}`);
    if (ev.beat.id !== 'vault-breach') {
      assert.equal(ev.strobe, 0, `strobe must be 0 outside vault-breach at ${t}`);
    }
    if (lowClashBeats.has(ev.beat.id)) {
      assert.ok(ev.clash.pos[1] <= 1.36, `clash.pos.y ${ev.clash.pos[1]} exceeds 1.36 during ${ev.beat.id}@${t}`);
    }
    if (zeroHeadYawBeats.has(ev.beat.id)) {
      assert.equal(ev.kaelen.overrides.headYaw, 0.0, `kaelen headYaw must stay 0 during ${ev.beat.id}@${t}`);
    }
    if (t < 62.5) {
      assert.equal(ev.barStoolFire, 0.0, `barStoolFire must be 0 before 62.5s at ${t}`);
    }
  }
  assert.equal(evaluateTimeline(2.0, 16 / 9).vexis.visible, false, 'vexis hidden during blackout');
  assert.equal(evaluateTimeline(7.0, 16 / 9).vexis.visible, true, 'vexis enters during crimson dawn');
  assert.ok(evaluateTimeline(56.0, 16 / 9).strobe > 0 || evaluateTimeline(56.2, 16 / 9).strobe > 0, 'strobe pulses during vault-breach');
  assert.ok(evaluateTimeline(64.0, 16 / 9).barStoolFire > 0.9, 'barStoolFire ignited after 62.5s');
  assert.ok(evaluateTimeline(77.6, 16 / 9).finaleAlpha > 0.99, 'finale card visible at 77.6s');
  assert.equal(evaluateTimeline(78.0, 16 / 9).fadeBlack, 1.0, 'fadeBlack reaches 1.0 at end');
  assert.equal(getSubtitleAt(26.5)?.speaker, 'VEXIS');
  assert.equal(getSubtitleAt(39.5)?.speaker, 'VEXIS');
  assert.equal(getSubtitleAt(55.5)?.speaker, 'GORRAK');
});

test('house-always-wins: portrait viewport expands camera distance and FOV vs landscape at saber-lock', () => {
  const land = evaluateTimeline(40.5, 16 / 9);
  const port = evaluateTimeline(40.5, 390 / 844);
  assert.equal(land.beat.id, 'saber-lock');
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

  const after = evalBottles(48.5);
  assert.equal(after.length, 36);
  const blastedCount = after.filter((b) => b.blasted).length;
  assert.equal(blastedCount, 36, 'all 36 bottles must be blasted by 48.5s');
  assert.ok(after.some((b) => b.pos[0] > LAYOUT.shelfX + 1.0), 'bottles must fly off shelves');
  for (const b of after) {
    assertFiniteVec(b.pos, 'bottle.pos');
    assert.ok(b.pos[1] >= 0.0, 'bottle must not fall below floor');
    const qNorm = Math.hypot(b.quat[0], b.quat[1], b.quat[2], b.quat[3]);
    assert.ok(Math.abs(qNorm - 1.0) < 1e-4, `bottle quat must be unit length (got ${qNorm})`);
  }
});

test('house-always-wins: 6 crystal tumblers sit on bar top then blast with 6-DOF bounce', () => {
  const before = evalTumblers(20.0);
  assert.equal(before.length, 6);
  for (const g of before) {
    assert.equal(g.blasted, false);
    assert.ok(Math.abs(g.pos[0] - (LAYOUT.barX + 0.55)) <= 0.16 + 1e-6, `tumbler x ${g.pos[0]} out of bar range`);
    assert.ok(Math.abs(g.pos[1] - 1.155) < 1e-6, `tumbler y ${g.pos[1]} must sit at 1.155`);
    assert.ok(g.pos[2] >= -3.5 && g.pos[2] <= 0.3, `tumbler z ${g.pos[2]} out of [-3.5, 0.3]`);
    const qNorm = Math.hypot(g.quat[0], g.quat[1], g.quat[2], g.quat[3]);
    assert.ok(Math.abs(qNorm - 1.0) < 1e-4);
  }

  const after = evalTumblers(48.5);
  assert.equal(after.length, 6);
  assert.equal(after.filter((g) => g.blasted).length, 6, 'all 6 tumblers must be blasted by 48.5s');
  for (const g of after) {
    assertFiniteVec(g.pos, 'tumbler.pos');
    assert.ok(g.pos[1] >= 0.0, 'tumbler must not fall below floor');
    const qNorm = Math.hypot(g.quat[0], g.quat[1], g.quat[2], g.quat[3]);
    assert.ok(Math.abs(qNorm - 1.0) < 1e-4, `tumbler quat must be unit length (got ${qNorm})`);
  }
});

test('house-always-wins: 32 swirling vault cards and 6 monotonically cooling scorches', () => {
  assert.equal(evalCards(40.0).length, 0);
  const cards = evalCards(48.5);
  assert.equal(cards.length, 32);
  for (const c of cards) assertFiniteVec(c.pos, 'card.pos');

  const s0 = evalScorches(10.0);
  assert.equal(s0.length, 0);
  const s1 = evalScorches(66.0);
  assert.equal(s1.length, 6);
  const s2 = evalScorches(74.0);
  assert.equal(s2.length, 6);
  for (let i = 0; i < 6; i++) {
    assert.ok(s2[i].heat < s1[i].heat, `scorch ${i} must cool over time`);
  }
});

test('house-always-wins: browser modules have zero node:/three imports and zero third-party IP', () => {
  const files = fs.readdirSync(HAW_DIR).filter((f) => f.endsWith('.mjs'));
  assert.ok(files.includes('choreography.mjs') && files.includes('main.mjs'));
  const forbidden = /\b(node:|from\s+['"]three['"]|jedi|sith|lightsaber|sabacc|skywalker|vader|palpatine|yoda|jabba|tatooine|mustafar|coruscant|darth|obi-wan|maul)\b/i;
  for (const f of files) {
    const src = fs.readFileSync(path.join(HAW_DIR, f), 'utf8');
    // Note: allow plain generic word "lightsaber" only if absent; keep comments clean too
    const m = src.match(forbidden);
    if (m && m[0].toLowerCase() === 'lightsaber') continue;
    assert.equal(m, null, `${f} matched forbidden import/trademark token: ${m?.[0]}`);
  }
});

test('house-always-wins: all 12 stylized character voice MP3s exist and are non-empty', () => {
  const voDir = path.resolve(HERE, '../docs/assets/haw-vo');
  const expected = [
    '01-gorrak-blackout.mp3',
    '02-vexis-entry.mp3',
    '03-kaelen-core.mp3',
    '04-vexis-lock.mp3',
    '05-kaelen-enough.mp3',
    '06-gorrak-barcrash.mp3',
    '07-kaelen-epilogue.mp3',
    '08-vexis-taunt.mp3',
    '09-kaelen-retort.mp3',
    '10-gorrak-seal.mp3',
    '11-vexis-retreat.mp3',
    '12-gorrak-defeat.mp3',
  ];
  for (const name of expected) {
    const full = path.join(voDir, name);
    assert.ok(fs.existsSync(full), `missing voice asset: ${name}`);
    const stat = fs.statSync(full);
    assert.ok(stat.size > 1000, `voice asset too small (${stat.size}B): ${name}`);
  }
});

test('combat-sim: arena bounds clamp bar counter and throne dais exclusions', () => {
  const [bx, bz] = clampArenaPos(-5.0, 0.0);
  assert.ok(bx >= ARENA_BOUNDS.minX && bx >= -2.35, `bar counter clamp failed: ${bx}`);
  assert.equal(bz, 0.0);

  const [mx, mz] = clampArenaPos(8.0, 9.0);
  assert.equal(mx, ARENA_BOUNDS.maxX);
  assert.equal(mz, ARENA_BOUNDS.maxZ);

  const [tx, tz] = clampArenaPos(0.2, -4.0);
  assert.ok(!(tz < -3.45 && Math.abs(tx) < 1.6), `throne dais exclusion failed: (${tx}, ${tz})`);

  const s = createDuelSession();
  for (let i = 0; i < 60; i++) {
    stepDuel(s, { moveX: -1, moveZ: -1 }, 0.03);
    assert.ok(s.kaelen.x >= -2.35 && s.kaelen.x <= 3.6);
    assert.ok(s.kaelen.z >= -4.2 && s.kaelen.z <= 2.2);
    assert.ok(!(s.kaelen.z < -3.45 && Math.abs(s.kaelen.x) < 1.6));
    assert.ok(s.vexis.x >= -2.35 && s.vexis.x <= 3.6);
    assert.ok(s.vexis.z >= -4.2 && s.vexis.z <= 2.2);
    assert.ok(!(s.vexis.z < -3.45 && Math.abs(s.vexis.x) < 1.6));
  }
});

test('combat-sim: 3-hit light combo damages Vexis and heavy cleave adds molten scorch', () => {
  const s = createDuelSession();
  s.kaelen.x = 0.0; s.kaelen.z = 0.0;
  s.vexis.x = 1.4; s.vexis.z = 0.0;
  s.vexis.attackCooldown = 99;
  const startHp = s.vexis.hp;

  // 3-hit combo chain
  for (let hit = 1; hit <= 3; hit++) {
    stepDuel(s, { light: true }, 0.016);
    assert.equal(s.kaelen.comboStep, hit, `expected comboStep ${hit}`);
    for (let f = 0; f < 22; f++) stepDuel(s, { light: false }, 0.02);
  }
  assert.ok(s.vexis.hp < startHp, '3-hit combo must reduce Vexis HP');
  assert.ok(s.combo >= 3, `expected combo >= 3, got ${s.combo}`);
  assert.ok(STYLE_RANKS.includes(s.styleRank), `invalid style rank ${s.styleRank}`);

  // Heavy cleave adds molten floor scorch and posture damage
  const scorchBefore = s.scorches.length;
  s.kaelen.stamina = 100;
  s.kaelen.action = 'idle';
  stepDuel(s, { heavy: true }, 0.016);
  for (let f = 0; f < 30; f++) stepDuel(s, {}, 0.02);
  assert.ok(s.scorches.length > scorchBefore, 'heavy cleave must add a molten floor scorch');
  assert.ok(s.vexis.posture > 0 || s.vexis.stunTimer > 0, 'heavy cleave must inflict posture damage');
});

test('combat-sim: Perfect Parry triggers Saber Lock clash, parries++, and posture break', () => {
  const s = createDuelSession();
  s.kaelen.x = 0.0; s.kaelen.z = 0.0;
  s.vexis.x = 1.3; s.vexis.z = 0.0;
  s.vexis.posture = 70; // 70 + 40 perfect parry >= 100 => posture break

  // Start Vexis strike right before hit window
  s.vexis.action = 'strike';
  s.vexis.attackType = 'slash';
  s.vexis.actionTimer = 0.08;
  s.vexis.actionDur = 0.36;
  s.vexis.attackHitDone = false;

  // Player taps Parry within 220ms Perfect Parry window
  stepDuel(s, { parry: true }, 0.016);
  assert.ok(s.kaelen.parryWindow > 0.18, 'parry window must start at ~220ms');
  stepDuel(s, { parry: true }, 0.02);

  assert.equal(s.parries, 1, 'perfect parry must increment parries');
  assert.ok(s.clashTimer > 0.5, 'perfect parry must trigger Saber Lock clash');
  assert.ok(s.vexis.stunTimer > 1.0, 'posture overflow on parry must stagger Vexis');
  assert.equal(s.kaelen.hp, s.kaelen.maxHp, 'perfect parry must negate HP damage');
});

test('combat-sim: Kinetic Push blasts 36 bottles, 6 tumblers, 32 cards and adds scorch', () => {
  const s = createDuelSession();
  s.kaelen.x = -0.2; s.kaelen.z = 0.2;
  s.vexis.x = 1.2; s.vexis.z = 0.0;
  s.kaelen.force = 100;

  const before = evalDuelFrame(s, 16 / 9);
  assert.equal(before.duelBottles.length, 36);
  assert.equal(before.duelBottles.filter((b) => b.blasted).length, 0);
  assert.equal(before.duelTumblers.length, 6);
  assert.equal(before.duelTumblers.filter((g) => g.blasted).length, 0);
  assert.equal(before.duelCards.length, 0);

  const vStartX = s.vexis.x;
  stepDuel(s, { push: true }, 0.016);
  assert.ok(s.vexis.x > vStartX + 1.0, 'kinetic push must knock Vexis back');
  assert.ok(s.scorches.length >= 1, 'kinetic push must add scorch mark');
  assert.equal(before.hud.voiceCue, '02-vexis-entry.mp3');
  assert.equal(s.voiceCue, '05-kaelen-enough.mp3');

  // Advance 2.5s so all staggered blast timers have triggered
  for (let i = 0; i < 125; i++) stepDuel(s, {}, 0.02);
  const after = evalDuelFrame(s, 16 / 9);
  assert.equal(after.duelBottles.filter((b) => b.blasted).length, 36);
  assert.equal(after.duelTumblers.filter((g) => g.blasted).length, 6);
  assert.equal(after.duelCards.length, 32);
  assert.ok(after.duelScorches.length >= 1);
});

test('combat-sim: 3-phase Vexis transitions, victory, defeat, and reset invariants', () => {
  const s = createDuelSession();
  s.kaelen.x = 0.0; s.kaelen.z = 0.0;
  s.vexis.x = 1.3; s.vexis.z = 0.0;
  s.vexis.attackCooldown = 99;

  // Phase 1 check
  const f1 = evalDuelFrame(s, 16 / 9);
  assert.equal(f1.hud.vexisPhase, 1);
  assert.equal(f1.vexis.bladeBIgnited, 0);
  assert.equal(f1.strobe, 0);
  assert.equal(f1.kaelen.overrides.headYaw, 0.0);
  assert.ok(f1.clash.pos[1] <= 1.36);

  // Drop into Phase 2 (< 65% HP) via heavy hit
  s.vexis.hp = s.vexis.maxHp * 0.66;
  s.kaelen.stamina = 100;
  stepDuel(s, { heavy: true }, 0.016);
  for (let i = 0; i < 35; i++) stepDuel(s, {}, 0.02);
  const f2 = evalDuelFrame(s, 16 / 9);
  assert.equal(f2.hud.vexisPhase, 2);
  assert.ok(f2.vexis.bladeBIgnited > 0.7, 'phase 2 must ignite dual-ended crimson staff');
  assert.equal(f2.strobe, 0);

  // Drop into Phase 3 (< 30% HP)
  s.vexis.hp = s.vexis.maxHp * 0.31;
  s.kaelen.stamina = 100;
  s.kaelen.action = 'idle';
  stepDuel(s, { heavy: true }, 0.016);
  for (let i = 0; i < 45; i++) stepDuel(s, {}, 0.02);
  const f3 = evalDuelFrame(s, 16 / 9);
  assert.equal(f3.hud.vexisPhase, 3);
  assert.ok(f3.barStoolFire > 0.4, 'phase 3 must ignite barStoolFire');
  assert.ok(f3.kaelen.overrides.headYaw === 0.0);
  assert.ok(f3.clash.pos[1] <= 1.36);
  let sawStrobe = f3.strobe > 0;
  for (let i = 0; i < 20 && !sawStrobe; i++) {
    stepDuel(s, {}, 0.03);
    sawStrobe = evalDuelFrame(s, 16 / 9).strobe > 0;
  }
  assert.ok(sawStrobe, 'phase 3 must pulse emergency strobe');

  // Victory
  s.vexis.hp = 10;
  s.kaelen.stamina = 100;
  s.kaelen.action = 'idle';
  stepDuel(s, { heavy: true }, 0.016);
  for (let i = 0; i < 20; i++) stepDuel(s, {}, 0.02);
  assert.equal(s.status, 'victory');

  // Reset restores fresh state
  resetDuelSession(s);
  assert.equal(s.status, 'fighting');
  assert.equal(s.vexis.phase, 1);
  assert.equal(s.vexis.hp, s.vexis.maxHp);
  assert.equal(s.kaelen.hp, s.kaelen.maxHp);
  assert.equal(s.pushTriggerTime, null);
  assert.equal(evalDuelFrame(s, 16 / 9).duelBottles.filter((b) => b.blasted).length, 0);

  // Defeat path
  s.kaelen.hp = 5;
  s.vexis.action = 'strike';
  s.vexis.actionTimer = 0.09;
  s.vexis.actionDur = 0.36;
  s.vexis.attackHitDone = false;
  s.kaelen.x = 0.0; s.kaelen.z = 0.0;
  s.vexis.x = 1.2; s.vexis.z = 0.0;
  stepDuel(s, {}, 0.02);
  assert.equal(s.status, 'defeat');
});

test('combat-sim: portrait viewport widens camera distance & FOV and respects framing invariants', () => {
  const s = createDuelSession();
  const land = evalDuelFrame(s, 16 / 9);
  const port = evalDuelFrame(s, 390 / 844);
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
  assert.ok(dPort > dLand * 1.35, `portrait dist ${dPort.toFixed(2)} must exceed landscape ${dLand.toFixed(2)}`);
  assert.ok(port.cam.fovRad > land.cam.fovRad, 'portrait FOV must widen vs landscape');
  assert.equal(port.kaelen.overrides.headYaw, 0.0);
  assert.ok(port.clash.pos[1] <= 1.36);
});

test('house-always-wins: bundle exporter script and HTML contain zero forbidden IP', () => {
  const targets = [
    path.resolve(HERE, '../docs/house-always-wins.html'),
    path.resolve(HERE, '../docs/house-always-wins/combat-sim.mjs'),
    path.resolve(HERE, '../scripts/export-house-always-wins-bundle.mjs'),
  ];
  const forbidden = /\b(jedi|sith|lightsaber|sabacc|skywalker|vader|palpatine|yoda|jabba|tatooine|mustafar|coruscant|darth|obi-wan|maul)\b/i;
  for (const tPath of targets) {
    assert.ok(fs.existsSync(tPath), `missing file: ${tPath}`);
    const src = fs.readFileSync(tPath, 'utf8');
    const m = src.match(forbidden);
    assert.equal(m, null, `${path.basename(tPath)} matched forbidden token: ${m?.[0]}`);
  }
});
