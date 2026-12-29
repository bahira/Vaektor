import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  loadVaektorWasm,
  lookAtPose,
  orbitCameraPose,
  evalSE3CameraSpline,
  createShotTrack,
  evalCutsceneDirector,
  computeFollowCamera,
  createWorldSpec,
  riverCenterZ,
  sampleBiomeAt,
  clampToWalkable,
  findPortalPath,
  validateWorldGraph,
  STYLE_RANKS,
  createTargetParts,
  evalStyleRank,
  resolveTacticalStrike,
  evalWeaponProgression,
  createQuestState,
  applyQuestEvent,
  claimQuestReward,
  serializeWorldState,
  deserializeWorldState,
  BLUEPRINT_TEMPLATES,
  generateSceneBlueprint,
} from './index.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('camera-director: lookAtPose collinear up guard, orbit, SE(3) spline endpoints & WASM parity', async () => {
  const zenith = lookAtPose([0, 10, 0], [0, 0, 0], [0, 1, 0]);
  assert.equal(zenith.length, 7);
  for (const v of zenith) assert.ok(Number.isFinite(v));
  const qn = Math.hypot(zenith[0], zenith[1], zenith[2], zenith[3]);
  assert.ok(Math.abs(qn - 1) < 1e-12);

  const orb = orbitCameraPose([0, 1, 0], 10, 0, 0);
  assert.ok(Math.abs(orb[4] - 0) < 1e-12);
  assert.ok(Math.abs(orb[5] - 1) < 1e-12);
  assert.ok(Math.abs(orb[6] - 10) < 1e-12);

  const wasm = await loadVaektorWasm();
  const k0 = lookAtPose([0, 3, 12], [0, 1, 0]);
  const k1 = lookAtPose([6, 4, 8], [0, 1, 0]);
  const k2 = lookAtPose([0, 6, -10], [0, 1, 0]);
  const s0 = evalSE3CameraSpline([k0, k1, k2], 0, { exp: wasm.exp, log: wasm.log });
  const sEnd = evalSE3CameraSpline([k0, k1, k2], 2, { exp: wasm.exp, log: wasm.log });
  for (let i = 0; i < 7; i++) {
    assert.ok(Math.abs(s0[i] - k0[i]) < 1e-12);
    assert.ok(Math.abs(sEnd[i] - k2[i]) < 1e-12);
  }
  const sMidBuiltin = evalSE3CameraSpline([k0, k1, k2], 1.15);
  const sMidWasm = evalSE3CameraSpline([k0, k1, k2], 1.15, { exp: wasm.exp, log: wasm.log });
  for (let i = 0; i < 7; i++) {
    assert.ok(Math.abs(sMidBuiltin[i] - sMidWasm[i]) < 1e-11);
  }
});

test('camera-director: shot track director portrait pullback & follow camera override', () => {
  const track = createShotTrack([
    {
      id: 'intro',
      duration: 4,
      label: 'Citadel Reveal',
      keyframes: [
        { eye: [0, 4, 12], target: [0, 1, 0] },
        { eye: [8, 5, 10], target: [0, 1, 0] },
      ],
    },
    {
      id: 'duel',
      duration: 4,
      ease: 'linear',
      poses: [lookAtPose([0, 3, 8], [0, 1, 0]), lookAtPose([2, 3, 6], [0, 1, 0])],
    },
  ]);
  assert.equal(track.duration, 8);
  const desk = evalCutsceneDirector(track, 0, { isPortrait: false });
  const port = evalCutsceneDirector(track, 0, { isPortrait: true, portraitPullback: 1.4 });
  assert.equal(desk.shotId, 'intro');
  assert.equal(desk.active, true);
  assert.ok(Math.hypot(port.eye[0], port.eye[1] - 1, port.eye[2]) > Math.hypot(desk.eye[0], desk.eye[1] - 1, desk.eye[2]));
  const done = evalCutsceneDirector(track, 8.5);
  assert.equal(done.finished, true);
  assert.equal(done.shotId, 'duel');

  const fDesk = computeFollowCamera([0, 0, 5]);
  const fPort = computeFollowCamera([0, 0, 5], { isPortrait: true });
  assert.ok(fPort.pos[2] > fDesk.pos[2]);
  assert.ok(fPort.pos[1] > fDesk.pos[1]);
  const fOv = computeFollowCamera([0, 0, 0], {
    override: { pos: [10, 10, 10], look: [0, 2, 0], weight: 1 },
  });
  assert.deepEqual(fOv.pos, [10, 10, 10]);
  assert.deepEqual(fOv.look, [0, 2, 0]);
});

test('world-graph: biome priority, arena height, bridge vs river, barrier clamp, BFS & QA', () => {
  const spec = createWorldSpec({
    bounds: { minX: -50, maxX: 50, minZ: -50, maxZ: 50 },
    biomes: [
      { id: 'plains', name: 'Emerald Plains', climate: 'temperate', rect: [-50, 50, -50, 50], priority: 1, baseHeight: 0 },
      { id: 'desert', name: 'Ochre Desert', climate: 'desert', rect: [10, 50, -50, 10], priority: 5, baseHeight: 0.4 },
    ],
    arenas: [
      { id: 'boss', x: 0, z: -20, radius: 8, height: 1.5, ramp: { minX: -3, maxX: 3, minZ: -12, maxZ: -6 } },
    ],
    river: { baseZ: 10, amp: 0, freq: 0.1, halfWidth: 2, carveDepth: 1.2, crossings: [{ minX: -2, maxX: 2, deckY: 0.5 }] },
    barriers: [{ id: 'north_gate', minX: -12, maxX: 12, z: -5, open: false, keepInsideZ: -10 }],
    rooms: [
      { id: 'inn', name: 'Inn', w: 12, d: 10, portals: [{ to: null, x: 0, z: 4 }] },
      { id: 'crypt', name: 'Crypt', w: 16, d: 16, isDungeon: true, portals: [{ to: null, x: 0, z: 7 }, { to: 'sanctum', x: 0, z: -7, locked: true }] },
      { id: 'sanctum', name: 'Sanctum', w: 14, d: 14, isDungeon: true, portals: [{ to: 'crypt', x: 0, z: 6 }] },
    ],
    overworldPortals: [
      { to: 'inn', x: -10, z: 20 },
      { to: 'crypt', x: 20, z: -20 },
    ],
    interactables: [
      { id: 'c1', kind: 'chest', room: null, x: 18, z: -18 },
      { id: 'c2', kind: 'chest', room: 'crypt', x: 2, z: 0 },
    ],
  });

  assert.equal(riverCenterZ(spec, 0), 10);
  assert.equal(sampleBiomeAt(spec, 0, 25).biomeId, 'plains');
  assert.equal(sampleBiomeAt(spec, 25, 0).biomeId, 'desert');
  assert.equal(sampleBiomeAt(spec, 0, -20).surface, 'stone');
  assert.ok(sampleBiomeAt(spec, 0, -20).terrainHeight >= 1.49);
  assert.equal(sampleBiomeAt(spec, 0, 10).surface, 'wood');
  assert.equal(sampleBiomeAt(spec, 0, 10).inRiver, false);
  assert.equal(sampleBiomeAt(spec, 15, 10).inRiver, true);

  // River pushes player out off-bridge, allows on-bridge
  const pushedRiver = clampToWalkable(spec, 15, 10, { radius: 0.5 });
  assert.ok(Math.abs(pushedRiver[1] - 10) >= 2.5 - 1e-9);
  const onBridge = clampToWalkable(spec, 0, 10, { radius: 0.5 });
  assert.equal(onBridge[1], 10);

  // Closed barrier pushes back; openBarriers override lets through
  const blocked = clampToWalkable(spec, 0, -5.5, { radius: 0.5 });
  assert.ok(blocked[1] >= -4.5 - 1e-9);
  const opened = clampToWalkable(spec, 0, -5.5, { radius: 0.5, openBarriers: { north_gate: true } });
  assert.equal(opened[1], -5.5);

  // Locked portal blocked unless ignoreLocked
  assert.equal(findPortalPath(spec, null, 'sanctum').reachable, false);
  const unlocked = findPortalPath(spec, null, 'sanctum', { ignoreLocked: true });
  assert.equal(unlocked.reachable, true);
  assert.equal(unlocked.hops, 2);
  assert.deepEqual(unlocked.rooms, [null, 'crypt', 'sanctum']);

  const ok = validateWorldGraph(spec);
  assert.equal(ok.valid, true);
  assert.equal(ok.errors.length, 0);

  // Broken world graph triggers errors & warnings
  const bad = createWorldSpec({
    bounds: { minX: -10, maxX: 10, minZ: -10, maxZ: 10 },
    river: { baseZ: 0, amp: 0, freq: 0.1, halfWidth: 2, carveDepth: 1, crossings: [] },
    rooms: [{ id: 'orphan', w: 8, d: 8, portals: [{ to: 'ghost', x: 0, z: 0 }] }],
    overworldPortals: [{ to: 'missing', x: 0, z: 0 }, { to: 'missing', x: 99, z: 0 }],
    interactables: [{ id: 'wet', room: null, x: 1, z: 0 }],
  });
  const badQa = validateWorldGraph(bad);
  assert.equal(badQa.valid, false);
  assert.ok(badQa.errors.some((e) => e.includes('orphan') && e.includes('unreachable')));
  assert.ok(badQa.errors.some((e) => e.includes('ghost')));
  assert.ok(badQa.errors.some((e) => e.includes('out of world bounds')));
  assert.ok(badQa.warnings.some((w) => w.includes('river')));
});

test('rpg-systems: tactical strike, breakable parts, style rank, evolving weapon, quests & sandbox isolation', () => {
  assert.deepEqual(STYLE_RANKS, ['D', 'C', 'B', 'A', 'S', 'SS', 'SSS']);
  assert.equal(evalStyleRank(0).rank, 'D');
  assert.equal(evalStyleRank(75).rank, 'A');
  assert.equal(evalStyleRank(250).rank, 'SSS');

  const [part] = createTargetParts(200, [{ id: 'core', name: 'Core', hpPct: 0.25, dmgMul: 1.5 }]);
  assert.equal(part.maxHp, 50);
  const strike = resolveTacticalStrike({
    atk: 55,
    def: 10,
    risk: 20,
    chainStep: 2,
    weaponRank: 3,
    part,
    rollHit: 0.05,
    rollCrit: 0.05,
  });
  assert.equal(strike.hit, true);
  assert.equal(strike.crit, true);
  assert.equal(strike.partBroken, true);
  assert.equal(strike.newlyBroken, true);
  assert.ok(strike.finalDamage > 50);

  const wp = evalWeaponProgression(560, {
    skins: [{ id: 'base', reqRank: 1 }, { id: 'apex', reqRank: 5 }],
    skills: [{ id: 'nova', reqRank: 3 }],
    passives: [{ id: 'crit', rank: 5 }],
  });
  assert.equal(wp.rank, 5);
  assert.equal(wp.isMax, true);
  assert.equal(wp.unlockedSkins.length, 2);
  assert.equal(wp.unlockedSkills.length, 1);
  assert.equal(wp.activePassives.length, 1);
  assert.equal(wp.multipliers.critBonus, 0.15);

  const qSpec = {
    mainStages: [{ id: 'm0' }, { id: 'm1' }],
    sideQuests: [{ id: 'hunt', eventType: 'slay', targetId: 'golem', need: 2, rewardGold: 150, rewardWxp: 80, unlockSummon: 'leviathan' }],
  };
  let qs = createQuestState(qSpec);
  qs = applyQuestEvent(qs, { type: 'chest', id: 'chest_1' }).state;
  qs = applyQuestEvent(qs, { type: 'slay', id: 'golem' }).state;
  const r2 = applyQuestEvent(qs, { type: 'slay', id: 'golem' });
  qs = r2.state;
  assert.deepEqual(r2.newlyReady, ['hunt']);
  const cl = claimQuestReward(qs, 'hunt');
  assert.equal(cl.ok, true);
  assert.equal(cl.reward.gold, 150);
  assert.ok(cl.state.unlockedSummons.includes('leviathan'));
  assert.equal(claimQuestReward(cl.state, 'hunt').reason, 'ALREADY_CLAIMED');

  // Sandbox mode MUST return null so prologues never overwrite real saves
  assert.equal(serializeWorldState(cl.state, { sandboxMode: true }), null);
  const raw = serializeWorldState(cl.state);
  assert.equal(typeof raw, 'string');
  const restored = deserializeWorldState(raw, qSpec);
  assert.deepEqual(restored.openedChests, ['chest_1']);
  assert.deepEqual(restored.claimed, ['hunt']);
  assert.ok(restored.unlockedSummons.includes('leviathan'));
});

test('scene-blueprint: generates all 4 templates with invariants & MCP workflow', () => {
  assert.equal(BLUEPRINT_TEMPLATES.length, 4);
  for (const tpl of BLUEPRINT_TEMPLATES) {
    const bp = generateSceneBlueprint({ template: tpl, name: 'Astral Trial', climates: ['tundra', 'volcano'] });
    assert.equal(bp.template, tpl);
    assert.equal(bp.slug, 'astral-trial');
    assert.ok(bp.invariants.length >= 4);
    assert.ok(bp.files.length >= 2);
    assert.ok(bp.mcpWorkflow.length >= 4);
    assert.ok(bp.qaChecklist.length >= 4);
  }
});

test('docs/engine/*.mjs mirror parity: 14/14 byte-identical & zero forbidden imports', async () => {
  const docsEngDir = path.join(REPO_ROOT, 'docs', 'engine');
  const engDir = path.join(REPO_ROOT, 'engine');
  const files = (await fs.readdir(docsEngDir)).filter((f) => f.endsWith('.mjs')).sort();
  assert.equal(files.length, 14);
  for (const f of files) {
    const [a, b] = await Promise.all([
      fs.readFile(path.join(engDir, f)),
      fs.readFile(path.join(docsEngDir, f)),
    ]);
    assert.equal(Buffer.compare(a, b), 0, `Mismatch between engine/${f} and docs/engine/${f}`);
    const src = b.toString('utf8');
    assert.equal(/(?:\bfrom\s+|\bimport\s*\(\s*)['"][^'"]*\.\.\/release\//.test(src), false, `docs/engine/${f} must not import ../release/`);
    assert.equal(/(?:\bfrom\s+|\bimport\s*\(\s*)['"]node:/.test(src), false, `docs/engine/${f} must not import node: built-ins`);
  }
});
