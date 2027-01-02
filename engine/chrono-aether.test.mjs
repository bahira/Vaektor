import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as geom from '../docs/chrono-aether/geometry.mjs';
import * as shaders from '../docs/chrono-aether/shaders.mjs';
import * as data from '../docs/chrono-aether/story-data.mjs';
import { createGameTextureLibrary } from '../docs/chrono-aether/textures.mjs';
import { createChronoSim } from '../docs/chrono-aether/sim.mjs';
import { buildQuantizedBVH, cullBVHFrustum } from '../docs/engine/frustum-cull.mjs';
import { verifySe3Receipt } from '../docs/engine/ed25519-receipt.mjs';
import { decodeVkp1Replay } from '../docs/engine/vkp1-codec.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GAME_DIR = path.join(REPO_ROOT, 'docs', 'chrono-aether');
const GAME_HTML = path.join(REPO_ROOT, 'docs', 'chrono-aether.html');

function assertValidMesh(label, mesh) {
  assert.ok(mesh && mesh.positions && mesh.normals && mesh.uvs && mesh.indices, `${label}: missing buffers`);
  const vertCount = mesh.positions.length / 3;
  assert.ok(vertCount > 0 && Number.isInteger(vertCount), `${label}: invalid vertex count`);
  assert.equal(mesh.normals.length, vertCount * 3, `${label}: normals length mismatch`);
  assert.equal(mesh.uvs.length, vertCount * 2, `${label}: uvs length mismatch`);
  assert.ok(mesh.indices.length > 0 && mesh.indices.length % 3 === 0, `${label}: invalid indices`);
  for (let i = 0; i < mesh.positions.length; i++) assert.ok(Number.isFinite(mesh.positions[i]), `${label}: non-finite pos`);
  for (let i = 0; i < mesh.uvs.length; i++) assert.ok(Number.isFinite(mesh.uvs[i]), `${label}: non-finite uv`);
  for (let i = 0; i < vertCount; i++) {
    const len = Math.hypot(mesh.normals[i * 3], mesh.normals[i * 3 + 1], mesh.normals[i * 3 + 2]);
    assert.ok(Number.isFinite(len) && Math.abs(len - 1) < 1e-3, `${label}: non-unit normal len=${len}`);
  }
  for (let i = 0; i < mesh.indices.length; i++) {
    assert.ok(mesh.indices[i] >= 0 && mesh.indices[i] < vertCount, `${label}: out-of-range index`);
  }
}

test('chrono-aether: all procedural 3D meshes are finite, unit-normal, and valid', () => {
  const builders = Object.keys(geom).filter((k) => k.startsWith('build') && typeof geom[k] === 'function');
  assert.ok(builders.length >= 20, `expected >= 20 mesh builders, got ${builders.length}`);
  for (const name of builders) {
    assertValidMesh(name, geom[name]());
  }
});

test('chrono-aether: all GLSL ES 3.00 shaders start with #version 300 es and have balanced braces', () => {
  const entries = Object.entries(shaders).filter(([, v]) => typeof v === 'string');
  assert.ok(entries.length >= 12, `expected >= 12 shaders, got ${entries.length}`);
  for (const [name, src] of entries) {
    assert.ok(src.startsWith('#version 300 es'), `${name}: missing #version 300 es`);
    let depth = 0;
    for (let i = 0; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') depth--;
      assert.ok(depth >= 0, `${name}: unmatched closing brace`);
    }
    assert.equal(depth, 0, `${name}: unbalanced braces`);
  }
  assert.match(shaders.SWARM_VERT, /precision\s+highp\s+int\s*;/);
  assert.match(shaders.SWARM_FRAG, /precision\s+highp\s+int\s*;/);
});

test('chrono-aether: all 22 transparent character PNGs (11 dual-view actors), 12 scene/panorama JPEGs, 80 JP voice MP3s & 8 symphonic OST MP3s are valid', async () => {
  const charPngs = [
    'ca-cael-front.png', 'ca-cael-back.png',
    'ca-lyra-front.png', 'ca-lyra-back.png',
    'ca-vivi-front.png', 'ca-vivi-back.png',
    'ca-garnet-front.png', 'ca-garnet-back.png',
    'ca-melchior-front.png', 'ca-melchior-back.png',
    'ca-mog-front.png', 'ca-mog-back.png',
    'ca-sentinel-front.png', 'ca-sentinel-back.png',
    'ca-wraith-front.png', 'ca-wraith-back.png',
    'ca-magitek-front.png', 'ca-magitek-back.png',
    'ca-lavos-front.png', 'ca-lavos-back.png',
    'ca-bahamut-front.png', 'ca-bahamut-back.png',
  ];
  const bgJpgs = [
    'ca-bg-1000.jpg', 'ca-bg-600.jpg', 'ca-bg-1999.jpg', 'ca-bg-inf.jpg', 'ca-bg-ruin.jpg',
    'ca-scene-zeal-plaza.jpg', 'ca-scene-epoch-deck.jpg', 'ca-scene-mist-village.jpg',
    'ca-scene-esper-sanctuary.jpg', 'ca-scene-midgar-slums.jpg', 'ca-scene-mako-core.jpg',
    'ca-scene-farplane-steps.jpg',
  ];
  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const jpgSig = Buffer.from([0xff, 0xd8, 0xff]);
  const assetsDir = path.join(REPO_ROOT, 'docs', 'assets');

  for (const name of charPngs) {
    const buf = await fs.readFile(path.join(assetsDir, name));
    assert.ok(buf.length > 50_000, `${name}: unexpectedly small (${buf.length} B)`);
    assert.deepEqual(buf.subarray(0, 8), pngSig, `${name}: invalid PNG header`);
  }
  for (const name of bgJpgs) {
    const buf = await fs.readFile(path.join(assetsDir, name));
    assert.ok(buf.length > 50_000, `${name}: unexpectedly small (${buf.length} B)`);
    assert.deepEqual(buf.subarray(0, 3), jpgSig, `${name}: invalid JPEG header`);
  }

  const entries = await fs.readdir(assetsDir);
  const caFiles = entries.filter((f) => f.startsWith('ca-'));
  assert.equal(caFiles.length, 34, `expected 34 ca-* assets, got ${caFiles.length}: ${caFiles.join(', ')}`);
  let totalBytes = 0;
  for (const f of caFiles) {
    const st = await fs.stat(path.join(assetsDir, f));
    totalBytes += st.size;
  }
  assert.ok(totalBytes < 12 * 1024 * 1024, `docs/assets/ca-* payload ${totalBytes} B must be < 12 MB`);

  // Verify 80 studio-mastered Japanese voice-over clips & manifest (64 core + 16 Top-100 extra)
  const { VOICE_MANIFEST, getVoiceEntry } = await import('../docs/chrono-aether/voice-manifest.mjs');
  const voiceKeys = Object.keys(VOICE_MANIFEST);
  assert.equal(voiceKeys.length, 80, `expected 80 JP voice entries, got ${voiceKeys.length}`);
  assert.equal(getVoiceEntry('nonexistent_id'), null);
  const extraVoiceIds = [
    'cael_parry', 'lyra_item', 'vivi_stagger', 'garnet_parry',
    'battle_phoenix_down', 'camp_cael_lyra', 'camp_vivi_stars', 'camp_garnet_sky',
    'camp_melchior_oath', 'shop_mog_welcome', 'forge_melchior_craft', 'omega_intro',
    'omega_defeat', 'ending_true_dawn', 'ngplus_echo', 'limit_ready',
  ];
  for (const id of extraVoiceIds) {
    assert.ok(VOICE_MANIFEST[id], `missing extra JP voice entry ${id}`);
  }
  for (const key of voiceKeys) {
    const v = VOICE_MANIFEST[key];
    assert.ok(v.jp && v.en && v.speaker && v.url.startsWith('./assets/voice/'), `invalid voice entry ${key}`);
    const st = await fs.stat(path.join(assetsDir, 'voice', `${key}.mp3`));
    assert.ok(st.size > 2048, `voice MP3 ${key}.mp3 too small: ${st.size} B`);
  }

  // Verify 8 mastered symphonic OST MP3s
  const ostTracks = [
    '01-prelude-sevenfold.mp3', '02-zeal-lindblum.mp3', '03-epoch-sky-sea.mp3',
    '04-mist-elegy.mp3', '05-mako-ash.mp3', '06-clash-of-eras.mp3',
    '07-hollow-architect.mp3', '08-victory-dawn.mp3',
  ];
  for (const t of ostTracks) {
    const st = await fs.stat(path.join(assetsDir, 'ost', t));
    assert.ok(st.size > 100_000, `OST track ${t} too small: ${st.size} B`);
  }
});

test('chrono-aether: interconnected 8 zones, Skies of Arcadia sky-map, 6 chapters, 6 side quests & voiced cutscenes', async () => {
  assert.equal(Object.keys(data.ZONES).length, 8);
  assert.equal(data.SKY_ISLANDS.length, 4);
  assert.equal(data.SKY_DISCOVERIES.length, 5);
  assert.equal(data.MAIN_CHAPTERS.length, 6);
  assert.equal(data.SIDE_QUESTS.length, 6);
  let chestCount = 0, drawCount = 0;
  for (const z of Object.values(data.ZONES)) {
    chestCount += (z.chests || []).length;
    drawCount += (z.drawPoints || []).length;
  }
  assert.equal(chestCount, 14, 'expected 14 treasure chests across zones');
  assert.equal(drawCount, 8, 'expected 8 Draw Points across zones');

  const vaektorWasm = await fs.readFile(path.join(REPO_ROOT, 'docs', 'vaektor.wasm'));
  const xlWasm = await fs.readFile(path.join(REPO_ROOT, 'docs', 'vaektor-xl-simd.wasm'));
  const sim = await createChronoSim({ vaektorWasmBytes: vaektorWasm, xlWasmBytes: xlWasm });
  sim.startNewChronicle();
  assert.equal(sim.enterZone('epoch_deck'), true);
  assert.equal(sim.state.zoneId, 'epoch_deck');
  assert.equal(sim.enterSkyMap('epoch_deck'), true);
  assert.equal(sim.state.mode, 'sky_map');
  for (const d of data.SKY_DISCOVERIES) {
    assert.equal(sim.claimSkyDiscovery(d.id).ok, true);
  }
  assert.equal(sim.state.discoveredLandmarks.size, 5);
  assert.equal(sim.state.sideQuests.seven_skies, 'completed');
  const journal = sim.getJournalData();
  assert.equal(journal.discoveredCount, 5);
  assert.equal(journal.chestsTotal, 14);
  assert.equal(sim.dockAtIsland('zeal_lindblum'), true);
  assert.equal(sim.startCutscene('ch6_farplane_vigil'), true);
  assert.ok(sim.state.lastVoiceEvent && sim.state.lastVoiceEvent.voiceId === 'story_ch6_farplane_camp');
});

test('chrono-aether: living 3D zones have vast bounds, BVH-culled animated props, patrols, sprint, obstacle collision & landmarks', async () => {
  const vaektorWasm = await fs.readFile(path.join(REPO_ROOT, 'docs', 'vaektor.wasm'));
  const xlWasm = await fs.readFile(path.join(REPO_ROOT, 'docs', 'vaektor-xl-simd.wasm'));
  const sim = await createChronoSim({ vaektorWasmBytes: vaektorWasm, xlWasmBytes: xlWasm });

  // 1. Every zone has null fixedCamera, expanded bounds, groundStyle, weather & rich BVH-cullable props
  const idViewProj = new Float32Array([
    0.06, 0, 0, 0,
    0, 0.06, 0, 0,
    0, 0, 0.04, 0,
    0, 0, 0, 1,
  ]);
  for (const z of Object.values(data.ZONES)) {
    assert.equal(z.fixedCamera, null, `${z.id}: must use live 3D follow camera`);
    assert.ok(z.walkBounds.xMax - z.walkBounds.xMin >= 12, `${z.id}: walkBounds X too narrow`);
    assert.ok(z.walkBounds.zMax - z.walkBounds.zMin >= 33, `${z.id}: walkBounds Z should be >= 33m`);
    assert.ok(z.groundStyle && z.weather && z.skyMode, `${z.id}: missing living zone metadata`);
    assert.ok(Array.isArray(z.landmarks) && z.landmarks.length >= 2, `${z.id}: expected >= 2 landmarks`);
    const zProps = data.getZoneProps(z.id);
    assert.ok(zProps.length >= 25, `${z.id}: expected >= 25 rich props, got ${zProps.length}`);
    const aabbs = zProps.map((p) => {
      const r = (p.radius || 1.5) * (p.scale || 1.0);
      const h = (p.height || 4.0) * (p.scale || 1.0);
      return { min: [p.x - r, p.y - 0.5, p.z - r], max: [p.x + r, p.y + h, p.z + r] };
    });
    const bvh = buildQuantizedBVH(aabbs, { leafSize: 4 });
    const culled = cullBVHFrustum(bvh, idViewProj);
    assert.equal(culled.totalItems, zProps.length);
    assert.ok(culled.visibleIndices.length > 0, `${z.id}: BVH cull returned zero visible props`);
  }

  // 2. Sprint moves significantly faster than walking
  sim.startNewChronicle();
  sim.state.activeCutscene = null;
  sim.state.pendingAte = null;
  sim.enterZone('zeal_plaza', [0, 15.5]);
  sim.state.activeCutscene = null;
  const xWalk0 = sim.state.playerX;
  for (let i = 0; i < 20; i++) sim.step(0.05, { moveX: 1, moveZ: 0, sprint: false });
  const walkDist = sim.state.playerX - xWalk0;

  sim.enterZone('zeal_plaza', [0, 15.5]);
  sim.state.activeCutscene = null;
  const xSprint0 = sim.state.playerX;
  for (let i = 0; i < 20; i++) sim.step(0.05, { moveX: 1, moveZ: 0, sprint: true });
  const sprintDist = sim.state.playerX - xSprint0;
  assert.ok(sprintDist > walkDist * 1.35, `sprint (${sprintDist.toFixed(2)}) must exceed walk (${walkDist.toFixed(2)}) by >1.35x`);

  // 3. Central fountain obstacle pushes player smoothly outside collision radius
  sim.enterZone('zeal_plaza', [0, 0.2]);
  sim.state.activeCutscene = null;
  assert.ok(Math.hypot(sim.state.playerX - 0.0, sim.state.playerZ - (-1.0)) >= 2.9 + 0.6, 'obstacle push-out failed');

  // 4. Live NPC and field enemy patrols advance over time
  sim.enterZone('zeal_plaza', [0, 16.0]);
  sim.state.activeCutscene = null;
  const mel0 = { x: sim.state.npcRuntime.melchior.x, z: sim.state.npcRuntime.melchior.z };
  const en0 = { x: sim.state.enemyRuntime.x, z: sim.state.enemyRuntime.z };
  for (let i = 0; i < 120; i++) sim.step(0.05, {});
  const melMoved = Math.hypot(sim.state.npcRuntime.melchior.x - mel0.x, sim.state.npcRuntime.melchior.z - mel0.z);
  const enMoved = Math.hypot(sim.state.enemyRuntime.x - en0.x, sim.state.enemyRuntime.z - en0.z);
  assert.ok(melMoved > 1.0, `Melchior should patrol (>1m), moved ${melMoved.toFixed(2)}m`);
  assert.ok(enMoved > 1.5, `Patrolling enemy should move (>1.5m), moved ${enMoved.toFixed(2)}m`);

  // 5. Landmark inspection heals & triggers dialogue
  sim.enterZone('zeal_plaza', [0.0, 2.4]);
  sim.state.activeCutscene = null;
  const cael = sim.getHeroById('cael');
  cael.hp = 100;
  const prompt = sim.getNearbyPrompt();
  assert.ok(prompt && prompt.includes('Sevenfold Bell Fountain'), `unexpected landmark prompt: ${prompt}`);
  const inter = sim.tryInteract();
  assert.equal(inter.kind, 'landmark');
  assert.ok(cael.hp > 100, 'fountain landmark should heal HP');
  assert.equal(sim.state.inspectedLandmarks.has('lm_zp_fountain'), true);
});

test('chrono-aether: true 3D world map heightfield, BVH props, airship/on-foot landing, traffic & functional building doors', async () => {
  // 1. Heightfield produces deep ocean, fertile plains, and alpine peaks
  const oceanH = data.sampleWorldHeight(0, 90);
  const zealH = data.sampleWorldHeight(-46, 38);
  const peakH = data.sampleWorldHeight(-72, -62);
  assert.ok(oceanH < 0, `expected ocean < 0, got ${oceanH}`);
  assert.ok(zealH >= 1.0 && zealH <= 3.0, `expected flat Zeal pad, got ${zealH}`);
  assert.ok(peakH > 4.0, `expected alpine peak > 4, got ${peakH}`);

  // 2. World map props build valid INT8 BVH
  const wmProps = data.getWorldMapProps();
  assert.ok(wmProps.length >= 60, `expected >= 60 world props, got ${wmProps.length}`);
  const bvh = buildQuantizedBVH(
    wmProps.map((p) => {
      const r = (p.radius || 2.0) * (p.scale || 1.0);
      const h = (p.height || 4.0) * (p.scale || 1.0);
      return { min: [p.x - r, p.y - 1, p.z - r], max: [p.x + r, p.y + h, p.z + r] };
    }),
    { leafSize: 6 }
  );
  const culled = cullBVHFrustum(bvh, new Float32Array([0.02, 0, 0, 0, 0, 0.02, 0, 0, 0, 0, 0.01, 0, 0, 0, 0, 1]));
  assert.ok(culled.visibleIndices.length > 0, 'world BVH returned zero visible props');

  // 3. Dual airship/on-foot traversal + live overworld traffic + building door actions
  const vaektorWasm = await fs.readFile(path.join(REPO_ROOT, 'docs', 'vaektor.wasm'));
  const xlWasm = await fs.readFile(path.join(REPO_ROOT, 'docs', 'vaektor-xl-simd.wasm'));
  const sim = await createChronoSim({ vaektorWasmBytes: vaektorWasm, xlWasmBytes: xlWasm });
  sim.startNewChronicle();
  sim.state.activeCutscene = null;
  sim.state.pendingAte = null;

  assert.equal(sim.enterSkyMap('zeal_plaza'), true);
  assert.equal(sim.state.worldTravelMode, 'airship');
  assert.equal(sim.state.worldTraffic.length, 5, 'expected 3 merchant + 2 pirate ships');
  const tr0 = { x: sim.state.worldTraffic[0].x, z: sim.state.worldTraffic[0].z };
  sim.state.shipX = -46; sim.state.shipZ = 38;
  for (let i = 0; i < 40; i++) sim.step(0.05, {});
  assert.ok(Math.hypot(sim.state.worldTraffic[0].x - tr0.x, sim.state.worldTraffic[0].z - tr0.z) > 1.0, 'world traffic should move');

  const landed = sim.toggleWorldLanding();
  assert.equal(landed.ok, true, 'should land smoothly on Zeal plains');
  assert.equal(sim.state.worldTravelMode, 'foot');
  const fx0 = sim.state.shipX;
  for (let i = 0; i < 10; i++) sim.step(0.05, { moveX: 1, moveZ: 0 });
  assert.ok(sim.state.shipX > fx0 + 1.0, 'party should walk on foot across 3D world map');
  const reboard = sim.toggleWorldLanding();
  assert.equal(reboard.ok, true);
  assert.equal(reboard.mode, 'airship');

  // 4. Functional Forge door inside Zeal Plaza
  sim.enterZone('zeal_plaza', [-14.2, -5.8]);
  sim.state.activeCutscene = null;
  const forgeRes = sim.tryInteract();
  assert.equal(forgeRes.kind, 'building_action');
  assert.equal(forgeRes.action, 'forge');
});

test('chrono-aether 11 pillars: SDF meshes, SE(3) support-graph destruction, spatial audio occlusion & 8-zone NavMesh audit', async () => {
  const { createDestructibleWorld, hitDestructible, stepDestruction, getActiveDestructibleObstacles } = await import('../docs/chrono-aether/destruction.mjs');
  const { buildZoneNavMesh, findPathAStar, auditZoneNavigation } = await import('../docs/chrono-aether/navmesh.mjs');
  const { ACOUSTIC_ZONES, isSoundOccluded, createChronoAudio } = await import('../docs/chrono-aether/audio.mjs');

  // 1. SDF organic builders produce finite unit-normal meshes
  for (const fnName of ['buildSdfCanopyMesh', 'buildSdfBoulderMesh', 'buildSdfCrystalClusterMesh']) {
    assertValidMesh(fnName, geom[fnName]());
  }

  // 2. SE(3) support-graph destruction: shattering lower support collapses upper block & clears obstacle
  const dw = createDestructibleWorld([
    { id: 'base', kind: 'stone', x: 0, y: 0.5, z: 0, sx: 1, sy: 1, sz: 1, supports: [], rewardGil: 25 },
    { id: 'top', kind: 'stone', x: 0, y: 1.5, z: 0, sx: 0.9, sy: 0.9, sz: 0.9, supports: ['base'], rewardGil: 45 },
  ]);
  assert.equal(getActiveDestructibleObstacles(dw).length, 1);
  const hit = hitDestructible(dw, 0.5, 0.5, 3.0, 0, -1);
  assert.equal(hit.hit, true);
  assert.equal(hit.shattered, true);
  assert.equal(hit.collapsed, 1, 'upper unsupported block must detach and collapse');
  assert.equal(getActiveDestructibleObstacles(dw).length, 0, 'smashing support clears collision obstacle');
  for (let i = 0; i < 60; i++) stepDestruction(dw, 0.03);
  assert.ok(dw.debris.length > 0 && Number.isFinite(dw.debris[0].y), 'tumbling debris physics stays finite');

  // 3. Spatial audio zones, wall occlusion ray-circle check & Node-safe API
  assert.ok(ACOUSTIC_ZONES.cathedral.decay > ACOUSTIC_ZONES.sky.decay);
  assert.equal(isSoundOccluded(-6, 0, 6, 0, [{ x: 0, z: 0, r: 2.0 }]), true, 'pillar between source and listener must occlude');
  assert.equal(isSoundOccluded(-6, 4, 6, 4, [{ x: 0, z: 0, r: 2.0 }]), false, 'clear line-of-sight must not occlude');
  const aud = createChronoAudio();
  assert.equal(typeof aud.updateListener, 'function');
  assert.equal(typeof aud.playSpatialSfx, 'function');
  assert.equal(typeof aud.playFootstep, 'function');
  aud.setAcousticEnvironment('cathedral');
  assert.equal(aud.getAcousticEnvironment(), 'cathedral');
  aud.dispose();

  // 4. NavMesh A* pathfinding routes around obstacles & audits ALL 8 zones as 100% reachable!
  const zealNav = buildZoneNavMesh(data.ZONES.zeal_plaza, [], 1.0, 0.55);
  const pathAroundFountain = findPathAStar(zealNav, 0, 9.5, 0, -15.4);
  assert.ok(pathAroundFountain.length >= 3, 'A* should route cleanly around central fountain');
  for (const z of Object.values(data.ZONES)) {
    const audit = auditZoneNavigation(z, []);
    assert.equal(audit.ok, true, `zone ${z.id} has unreachable targets: ${JSON.stringify(audit.unreachable)}`);
  }
});

test('chrono-aether: procedural PBR texture library generates valid RGBA8 sets', () => {
  const lib = createGameTextureLibrary();
  for (const [name, set] of Object.entries(lib)) {
    const px = set.width * set.height * 4;
    assert.equal(set.albedo.length, px, `${name}: albedo size`);
    assert.equal(set.normal.length, px, `${name}: normal size`);
    assert.equal(set.orm.length, px, `${name}: orm size`);
  }
});

test('chrono-aether: INT8 quantized BVH frustum culling works across all 4 eras', () => {
  const idViewProj = new Float32Array([
    0.1, 0, 0, 0,
    0, 0.1, 0, 0,
    0, 0, 0.05, 0,
    0, 0, 0, 1,
  ]);
  for (const eraId of data.ERA_ORDER) {
    const props = data.getEraProps(eraId);
    assert.ok(props.length >= 8, `era ${eraId} should have props`);
    const aabbs = props.map((p) => {
      const r = (p.radius || 1.5) * (p.scale || 1.0);
      const h = (p.height || 4.0) * (p.scale || 1.0);
      return { min: [p.x - r, p.y - 0.5, p.z - r], max: [p.x + r, p.y + h, p.z + r] };
    });
    const bvh = buildQuantizedBVH(aabbs, { leafSize: 3 });
    const culled = cullBVHFrustum(bvh, idViewProj);
    assert.equal(culled.totalItems, props.length);
    assert.ok(culled.visibleIndices.length > 0);
  }
});

test('chrono-aether: headless sim verifies eras, Materia, Junction, Sphere Grid, CTB, Trigger, Techs, Boss Phase 2, VKP1 & Ed25519 receipt', async () => {
  const vaektorWasm = await fs.readFile(path.join(REPO_ROOT, 'docs', 'vaektor.wasm'));
  const xlWasm = await fs.readFile(path.join(REPO_ROOT, 'docs', 'vaektor-xl-simd.wasm'));
  const sim = await createChronoSim({ vaektorWasmBytes: vaektorWasm, xlWasmBytes: xlWasm });

  assert.equal(sim.usingVaektorWasm, true, 'must load real vaektor.wasm');
  assert.equal(sim.usingXlSimd, true, 'must load real vaektor-xl-simd.wasm');

  // 1. Start chronicle & resolve ATE
  sim.startNewChronicle();
  assert.equal(sim.state.mode, 'explore');
  assert.ok(sim.state.pendingAte, 'opening ATE should trigger');
  sim.resolveAteChoice(0);
  assert.ok(sim.state.ownedMateria.includes('ultima'), 'ATE should grant Ultima Materia');

  // 2. Era shifting & walkability clamping
  for (const eraId of ['600', '1999', '1000']) {
    assert.equal(sim.shiftEra(eraId), true);
    assert.equal(sim.state.eraId, eraId);
  }
  sim.step(0.5, { moveX: 1, moveZ: 0 });
  assert.ok(Math.abs(sim.state.playerX) <= 13, 'player must stay clamped in courtyard');

  // 3. Materia, Junction, Esper & Sphere Grid alter stats measurably
  const cael = sim.getHeroById('cael');
  const beforeStr = sim.computeHeroStats(cael).str;
  assert.equal(sim.unlockSphereNode('sg_str1').ok, true, 'unlock adjacent STR+6 node');
  const afterSphereStr = sim.computeHeroStats(cael).str;
  assert.ok(afterSphereStr > beforeStr, 'Sphere Grid must boost STR');

  assert.equal(sim.setMateriaSlot('cael', 0, 'blizzard'), true);
  assert.deepEqual(sim.getWeaponMateriaRgb(cael), data.MATERIA_CATALOG.blizzard.rgb);

  assert.equal(sim.setJunctionSlot('cael', 'str', 'ultima'), true);
  assert.equal(sim.equipEsper('cael', 'bahamut'), true);
  assert.ok(sim.computeHeroStats(cael).str > afterSphereStr, 'Junction + Esper must boost STR further');

  // 4. FFX Live Party Swap
  assert.equal(sim.swapActiveHero(2, 'garnet'), true);
  assert.equal(sim.state.activeIds[2], 'garnet');
  assert.equal(sim.swapActiveHero(2, 'vivi'), true);

  // 5. Boss Showcase + CTB preview + Gunblade Trigger + Triple Tech + Phase 2 + Victory Receipt
  assert.equal(sim.startBossShowcase(), true);
  assert.equal(sim.state.mode, 'battle');
  const tlBase = sim.computeCtbTimeline();
  assert.equal(tlBase.length, 8);
  const tlDelay = sim.computeCtbTimeline({ delayAmt: 80, targetId: 'lavos_sin' });
  assert.equal(tlDelay.length, 8);

  // Gunblade Trigger Crit
  sim.state.battle.turnActor = { side: 'hero', id: 'cael' };
  const trigStart = sim.executeHeroAction({ kind: 'skill', skillId: 'gunblade_strike' });
  assert.equal(trigStart.awaitingTrigger, true);
  sim.state.battle.triggerWindow.t = 0.7; // inside sweet spot [0.56, 0.84]
  const trigRes = sim.fireTriggerInput();
  assert.equal(trigRes.hit, true, 'sweet-spot trigger should crit');
  assert.ok(sim.state.stats.crits >= 1);

  // Triple Tech
  sim.state.battle.turnActor = { side: 'hero', id: 'cael' };
  const ttRes = sim.executeHeroAction({ kind: 'triple_tech', techId: 'chrono_ultima' });
  assert.equal(ttRes.ok, true);
  assert.ok(sim.state.stats.techsUsed >= 1);

  // Force Boss Phase 2 (World of Ruin) and defeat
  const boss = sim.state.battle.enemies[0];
  boss.hp = Math.floor(boss.maxHp * 0.4);
  sim.state.battle.turnActor = { side: 'hero', id: 'cael' };
  sim.executeHeroAction({ kind: 'skill', skillId: 'gunblade_strike', skipTrigger: true, triggerHit: true });
  assert.equal(sim.state.ruinPhase, true, 'dropping below 50% HP triggers Phase 2 World of Ruin');

  // Finish boss off
  boss.hp = 10;
  sim.state.battle.turnActor = { side: 'hero', id: 'cael' };
  sim.executeHeroAction({ kind: 'skill', skillId: 'gunblade_strike', skipTrigger: true, triggerHit: true });
  assert.equal(sim.state.mode, 'victory', 'boss defeat enters victory state');

  // VKP1 Replay round-trip + Ed25519 Signed Receipt verification
  assert.ok(sim.state.replayBytes && sim.state.replayBytes.length > 0, 'VKP1 replay bytes encoded');
  const decoded = decodeVkp1Replay(sim.state.replayBytes);
  assert.ok(decoded.poses.length >= 14, 'VKP1 decoded at least 2 poses');
  assert.ok(sim.state.victoryReceipt, 'victory receipt minted');
  const check = verifySe3Receipt(sim.state.victoryReceipt);
  assert.equal(check.valid, true, 'Ed25519 receipt must be valid');
  assert.equal(check.signatureValid, true, 'Ed25519 signature must verify');
  assert.equal(sim.state.receiptValid, true);
});

test('chrono-aether: CTB deltaSlots, Renzokuken 3-hit chain, Save/Load SHA-256, VKP1 replay, elements, wing-break & Bahamut summon', async () => {
  const vaektorWasm = await fs.readFile(path.join(REPO_ROOT, 'docs', 'vaektor.wasm'));
  const xlWasm = await fs.readFile(path.join(REPO_ROOT, 'docs', 'vaektor-xl-simd.wasm'));
  const sim = await createChronoSim({ vaektorWasmBytes: vaektorWasm, xlWasmBytes: xlWasm });

  // 1. Elemental catalog completeness
  for (const el of ['fire', 'ice', 'lightning', 'holy', 'chrono', 'aether']) {
    assert.equal(typeof data.ELEMENT_COLORS[el], 'string', `missing ELEMENT_COLORS.${el}`);
    assert.equal(data.ELEMENT_RGB[el].length, 3, `missing ELEMENT_RGB.${el}`);
  }

  // 2. Quest objective & Preemptive strike
  sim.startNewChronicle();
  sim.resolveAteChoice(0);
  const qExplore = sim.getQuestObjective();
  assert.ok(typeof qExplore === 'string' && qExplore.length > 8, 'explore quest objective must be non-empty');
  assert.equal(sim.startBattle('zeal_sentinels', { preemptive: true }), true);
  assert.equal(sim.state.battle.preemptive, true, 'preemptive flag set');
  assert.equal(sim.state.battle.enemies[0].ct, 62, 'preemptive delays enemies');
  assert.equal(sim.getHeroById('cael').ct, 0, 'preemptive grants instant first hero turn');

  // 3. Save/Load Chronicle SHA-256 round-trip & tamper rejection
  const map = new Map();
  const mockStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
  sim.shiftEra('600');
  sim.state.gp = 777;
  sim.state.openedChests.add('chest_600_a');
  const saved = sim.saveChronicle(mockStorage);
  assert.equal(saved.ok, true, 'saveChronicle should succeed');
  assert.match(saved.sha256, /^[0-9a-f]{64}$/, 'saveChronicle returns 64-hex SHA-256');

  // Mutate state and reload
  sim.shiftEra('1000');
  sim.state.gp = 1;
  sim.state.openedChests.clear();
  const loaded = sim.loadChronicle(mockStorage);
  assert.equal(loaded.ok, true, 'loadChronicle should succeed');
  assert.equal(loaded.sha256, saved.sha256);
  assert.equal(sim.state.eraId, '600');
  assert.equal(sim.state.gp, 777);
  assert.equal(sim.state.openedChests.has('chest_600_a'), true);

  // Tamper payload and expect HASH_MISMATCH
  const tampered = JSON.parse(map.get(saved.key));
  tampered.payload.gp = 999999;
  map.set(saved.key, JSON.stringify(tampered));
  const rejected = sim.loadChronicle(mockStorage);
  assert.equal(rejected.ok, false, 'tampered save must be rejected');
  assert.equal(rejected.reason, 'HASH_MISMATCH');

  // 4. Boss Showcase + CTB preview deltaSlots (Haste / Quick Hit / Delay Buster)
  assert.equal(sim.startBossShowcase(), true);
  const baseTl = sim.computeCtbTimeline();
  assert.equal(baseTl.length, 8);
  assert.ok(baseTl.every((e) => e.deltaSlots === 0), 'baseline deltaSlots must all be 0');

  const hasteTl = sim.computeCtbTimeline({ type: 'time_warp' });
  assert.equal(hasteTl.length, 8);
  assert.ok(hasteTl.some((e) => Number.isInteger(e.deltaSlots) && e.deltaSlots !== 0), 'Time-Warp/Haste preview produces non-zero deltaSlots');

  const delayTl = sim.computeCtbTimeline({ delayAmt: 140, targetId: 'lavos_sin' });
  const bossEntry = delayTl.find((e) => e.id === 'lavos_sin');
  assert.ok(!bossEntry || bossEntry.deltaSlots < 0, 'Delay Buster shifts boss later (negative deltaSlots)');

  const quickTl = sim.computeCtbTimeline({ actorId: 'cael', ctCost: 0.55 });
  const heavyTl = sim.computeCtbTimeline({ actorId: 'cael', ctCost: 2.2 });
  const caelQuick = quickTl.filter((e) => e.id === 'cael');
  const caelHeavy = heavyTl.filter((e) => e.id === 'cael');
  assert.ok(caelQuick.length > caelHeavy.length, 'Quick Hit keeps more Cael turns on the 8-slot CTB ribbon than heavy action');
  assert.ok(caelQuick[0].deltaSlots < 0 && caelQuick[0].slot < (caelHeavy[0]?.slot ?? 8), 'Quick Hit yields earlier Cael slot than heavy action');

  // 5. Elemental spell signature (Fire Materia)
  sim.setMateriaSlot('cael', 0, 'fire');
  sim.state.battle.turnActor = { side: 'hero', id: 'cael' };
  const fireRes = sim.executeHeroAction({ kind: 'materia' });
  assert.equal(fireRes.ok, true);
  assert.equal(sim.state.lastSpellElement, 'fire', 'casting Fire sets lastSpellElement=fire');

  // 6. Multi-step Renzokuken Trigger chain on omnislash_rift
  const boss = sim.state.battle.enemies[0];
  boss.hp = boss.maxHp; // keep alive across 3 hits
  sim.getHeroById('cael').limit = 100;
  sim.state.battle.turnActor = { side: 'hero', id: 'cael' };
  const omniStart = sim.executeHeroAction({ kind: 'skill', skillId: 'omnislash_rift' });
  assert.equal(omniStart.ok, true);
  assert.equal(omniStart.awaitingTrigger, true);
  assert.equal(omniStart.totalHits, 3);
  assert.equal(sim.state.battle.triggerWindow.totalHits, 3);

  for (let i = 0; i < 3; i++) {
    assert.equal(sim.state.battle.triggerWindow.hitIndex, i);
    sim.state.battle.triggerWindow.t = 0.68; // inside sweet spot [0.54, 0.84]
    const stepRes = sim.fireTriggerInput();
    assert.equal(stepRes.hit, true, `hit ${i + 1} should land in sweet spot`);
    assert.equal(stepRes.hitsLanded, i + 1);
    assert.equal(stepRes.complete, i === 2, `hit ${i + 1} complete flag`);
    if (i < 2) assert.ok(sim.state.traumaShake > 0, 'sweet-spot chain hit adds traumaShake');
  }
  assert.equal(sim.state.battle.triggerWindow, null, 'trigger window clears after final hit');
  assert.equal(sim.state.lastSpellElement, 'aether', 'omnislash_rift sets lastSpellElement=aether');

  // 7. Bahamut-Chronos Summon timer & name
  sim.equipEsper('lyra', 'bahamut');
  sim.getHeroById('lyra').limit = 100;
  sim.state.battle.turnActor = { side: 'hero', id: 'lyra' };
  const sumRes = sim.executeHeroAction({ kind: 'skill', skillId: 'esper_trance' });
  assert.equal(sumRes.ok, true);
  assert.ok(sim.state.summonTimer >= 3.1, `expected summonTimer ~3.2, got ${sim.state.summonTimer}`);
  assert.equal(sim.state.summonName, 'Bahamut-Chronos');

  // 8. Wing-break burst state (left = wing_magitek, right = wing_chrono)
  const magWingIdx = boss.parts.findIndex((p) => p.id === 'wing_magitek');
  const chrWingIdx = boss.parts.findIndex((p) => p.id === 'wing_chrono');
  boss.parts[magWingIdx].hp = 1;
  boss.parts[magWingIdx].broken = false;
  boss.hp = boss.maxHp;
  sim.state.battle.turnActor = { side: 'hero', id: 'cael' };
  sim.executeHeroAction({ kind: 'skill', skillId: 'gunblade_strike', skipTrigger: true, triggerHit: true, partIdx: magWingIdx });
  assert.ok(sim.state.wingBreakBurstTimer > 0, 'breaking wing_magitek triggers wingBreakBurstTimer');
  assert.equal(sim.state.brokenWingSide, 'left', 'wing_magitek sets brokenWingSide=left');
  const prevBurst = sim.state.wingBreakBurstTimer;
  sim.step(0.05);
  assert.ok(sim.state.wingBreakBurstTimer < prevBurst, 'wingBreakBurstTimer decays in step()');

  boss.parts[chrWingIdx].hp = 1;
  boss.parts[chrWingIdx].broken = false;
  boss.hp = boss.maxHp;
  sim.state.battle.turnActor = { side: 'hero', id: 'cael' };
  sim.executeHeroAction({ kind: 'skill', skillId: 'gunblade_strike', skipTrigger: true, triggerHit: true, partIdx: chrWingIdx });
  assert.equal(sim.state.brokenWingSide, 'right', 'wing_chrono sets brokenWingSide=right');

  // 9. Defeat boss & test live VKP1 replay playback
  boss.hp = 10;
  sim.state.battle.turnActor = { side: 'hero', id: 'cael' };
  sim.executeHeroAction({ kind: 'skill', skillId: 'gunblade_strike', skipTrigger: true, triggerHit: true });
  assert.equal(sim.state.mode, 'victory');

  const repStart = sim.startReplay();
  assert.equal(repStart.ok, true, 'startReplay should succeed after victory');
  assert.ok(repStart.count >= 2 && repStart.duration > 0);
  assert.equal(sim.state.replaying, true);
  assert.equal(sim.state.replayPosesDecoded, repStart.count);
  sim.step(0.05);
  assert.ok(sim.state.replayTime > 0, 'step() advances replayTime during replay');
  for (let i = 0; i < 7; i++) {
    assert.ok(Number.isFinite(sim.state.cameraPose[i]), 'replay cameraPose must be finite');
  }
  const repStop = sim.stopReplay();
  assert.equal(repStop.ok, true);
  assert.equal(sim.state.replaying, false);
  assert.equal(sim.state.replayTime, 0);
});

test('chrono-aether: dynamic swarm budget scaling & 120-step headless throughput sanity check', async () => {
  const vaektorWasm = await fs.readFile(path.join(REPO_ROOT, 'docs', 'vaektor.wasm'));
  const xlWasm = await fs.readFile(path.join(REPO_ROOT, 'docs', 'vaektor-xl-simd.wasm'));
  const sim = await createChronoSim({ vaektorWasmBytes: vaektorWasm, xlWasmBytes: xlWasm });

  assert.equal(sim.swarmCount, 2048, 'default swarmCount should be 2048');

  // Dynamic downscale to 640
  assert.equal(sim.setSwarmBudget(640), 640);
  assert.equal(sim.swarmCount, 640, 'sim.swarmCount must update to 640');
  assert.equal(sim.getTelemetry().swarmCount, 640, 'telemetry swarmCount must match');
  const out640 = sim.step(1 / 60);
  assert.equal(out640.length, 640 * 8, `expected 640*8 floats, got ${out640.length}`);

  // Dynamic upscale to 2048
  assert.equal(sim.setSwarmBudget(2048), 2048);
  assert.equal(sim.swarmCount, 2048, 'sim.swarmCount must update to 2048');
  const out2048 = sim.step(1 / 60);
  assert.equal(out2048.length, 2048 * 8, `expected 2048*8 floats, got ${out2048.length}`);

  // Clamping sanity
  assert.equal(sim.setSwarmBudget(10), 256, 'budget clamps to min 256');
  assert.equal(sim.setSwarmBudget(99999), 2048, 'budget clamps to max 2048');

  // 120-step headless throughput sanity check (60 @ 640, 60 @ 2048)
  sim.startBossShowcase();
  sim.setSwarmBudget(640);
  for (let i = 0; i < 60; i++) {
    const buf = sim.step(1 / 60);
    assert.equal(buf.length, 640 * 8);
    for (let j = 0; j < buf.length; j += 17) assert.ok(Number.isFinite(buf[j]), `non-finite swarm float at step ${i} idx ${j}`);
    for (let k = 0; k < 7; k++) assert.ok(Number.isFinite(sim.state.cameraPose[k]), `non-finite cameraPose at step ${i}`);
  }
  sim.setSwarmBudget(2048);
  for (let i = 0; i < 60; i++) {
    const buf = sim.step(1 / 60);
    assert.equal(buf.length, 2048 * 8);
    for (let j = 0; j < buf.length; j += 31) assert.ok(Number.isFinite(buf[j]), `non-finite swarm float at step ${60 + i} idx ${j}`);
    for (let k = 0; k < 7; k++) assert.ok(Number.isFinite(sim.state.cameraPose[k]), `non-finite cameraPose at step ${60 + i}`);
  }
});

test('chrono-aether: rpg-catalog, Stagger/Status/Items/Equipment/Forge/Bestiary/Parry/Campfire/Superboss/Endings/NG+, story expansions, audio SFX & rig-worker', async () => {
  const catalog = await import('../docs/chrono-aether/rpg-catalog.mjs');
  const { createChronoAudio } = await import('../docs/chrono-aether/audio.mjs');
  const { VOICE_MANIFEST } = await import('../docs/chrono-aether/voice-manifest.mjs');

  // 1. Frozen rpg-catalog exports
  assert.equal(Object.isFrozen(catalog.STATUS_EFFECTS), true);
  assert.equal(Object.keys(catalog.STATUS_EFFECTS).length, 9);
  for (const sid of ['haste', 'slow', 'protect', 'shell', 'regen', 'poison', 'blind', 'silence', 'stagger']) {
    assert.ok(catalog.STATUS_EFFECTS[sid]?.shortLabel, `missing STATUS_EFFECTS.${sid}`);
  }
  assert.equal(Object.keys(catalog.ITEMS_CATALOG).length, 9);
  assert.equal(Object.keys(catalog.EQUIPMENT_CATALOG).length, 28);
  const eqVals = Object.values(catalog.EQUIPMENT_CATALOG);
  assert.equal(eqVals.filter((e) => e.slot === 'weapon').length, 12);
  assert.equal(eqVals.filter((e) => e.slot === 'armor').length, 8);
  assert.equal(eqVals.filter((e) => e.slot === 'accessory').length, 8);
  for (const accId of ['ribbon_memory', 'hermes_sandals', 'genji_glove', 'sky_compass', 'gale_hairpin']) {
    assert.ok(catalog.EQUIPMENT_CATALOG[accId], `missing accessory ${accId}`);
  }
  assert.equal(catalog.FORGE_RECIPES.length, 6);
  assert.equal(Object.keys(catalog.BESTIARY_CATALOG).length, 6);

  // 2. Story lore expansions: CAMPFIRE_SCENES, ENDINGS, Superboss, Aerial encounter, 6 Side Quests, WORLD_CODEX
  assert.equal(data.CAMPFIRE_SCENES.length, 4);
  for (const [idx, expectedVoice] of [
    'camp_cael_lyra', 'camp_vivi_stars', 'camp_garnet_sky', 'camp_melchior_oath',
  ].entries()) {
    const cid = `camp_${idx + 1}`;
    assert.ok(data.CUTSCENES[cid], `missing CUTSCENES.${cid}`);
    assert.equal(data.CUTSCENES[cid][0].voiceId, expectedVoice);
    assert.ok(VOICE_MANIFEST[expectedVoice], `missing voice for ${cid}: ${expectedVoice}`);
  }
  assert.deepEqual(Object.keys(data.ENDINGS).sort(), ['dawn_of_scars', 'quiet_mercy', 'sevenfold_balance']);
  for (const e of Object.values(data.ENDINGS)) {
    assert.ok(e.title && e.subtitle && e.summary && e.epilogue && e.voiceId === 'ending_true_dawn');
  }
  assert.ok(data.ENCOUNTERS.omega_sentinel, 'missing ENCOUNTERS.omega_sentinel');
  assert.ok(data.ENCOUNTERS.sky_pirate_ambush, 'missing ENCOUNTERS.sky_pirate_ambush');
  assert.equal(data.SIDE_QUESTS.length, 6);
  assert.equal(data.WORLD_CODEX.length, 10);

  // 3. New audio SFX are Node-safe
  const audio = createChronoAudio();
  for (const s of ['parry', 'stagger', 'item', 'forge', 'buy', 'campfire', 'battleTransition']) {
    assert.doesNotThrow(() => audio.sfx(s), `audio.sfx('${s}') threw in Node`);
  }
  audio.dispose?.();

  // 4. rig-worker.mjs exists and references imgToVaektor cleanly
  const workerSrc = await fs.readFile(path.join(GAME_DIR, 'rig-worker.mjs'), 'utf8');
  assert.match(workerSrc, /imgToVaektor/);
  assert.match(workerSrc, /postMessage/);
  assert.doesNotMatch(workerSrc, /from\s+['"]three/i);

  // 5. Full headless sim check for new Top-100 RPG mechanics
  const vaektorWasm = await fs.readFile(path.join(REPO_ROOT, 'docs', 'vaektor.wasm'));
  const xlWasm = await fs.readFile(path.join(REPO_ROOT, 'docs', 'vaektor-xl-simd.wasm'));
  const sim = await createChronoSim({ vaektorWasmBytes: vaektorWasm, xlWasmBytes: xlWasm });

  sim.startNewChronicle();
  sim.resolveAteChoice(0);
  assert.equal(sim.state.gil, 800);
  assert.equal(sim.state.newGamePlusCount, 0);
  assert.ok(sim.state.inventory.potion >= 1);
  assert.ok(sim.state.heroEquipment.cael.weapon);

  // Shop / Equip / Forge
  const shop = sim.getShopData();
  assert.ok(shop && typeof shop.gil === 'number');
  const buyRes = sim.buyItem('potion');
  assert.equal(buyRes.ok, true);
  assert.equal(sim.state.gil, 750);

  const cael = sim.getHeroById('cael');
  const strBefore = sim.computeHeroStats(cael).str;
  sim.state.ownedEquipment.add('lionheart_mk2');
  const eqRes = sim.equipGear('cael', 'weapon', 'lionheart_mk2');
  assert.equal(eqRes.ok, true);
  assert.ok(sim.computeHeroStats(cael).str > strBefore, 'equipping better weapon increases STR');

  // Provide ample Gil & materials to forge Chronoblade Ultima
  sim.state.gil = 5000;
  sim.state.materials.chrono_brass = 5;
  sim.state.materials.aether_shard = 5;
  sim.state.materials.void_ember = 5;
  const forgeRes = sim.forgeRecipe('forge_chronoblade');
  assert.equal(forgeRes.ok, true);
  assert.equal(sim.state.ownedEquipment.has('chronoblade_ultima'), true);

  // Campfire rest heals & triggers camp scene
  cael.hp = 50;
  const campRes = sim.restAtCamp();
  assert.equal(campRes.ok, true);
  assert.ok(cael.hp > 50, 'restAtCamp restores HP');
  assert.equal(sim.state.campSceneIndex, 1);

  // Superboss launch, Scan, Stagger, Item, Status, Active Parry
  const sbRes = sim.startSuperboss();
  assert.equal(sbRes, true);
  assert.equal(sim.state.mode, 'battle');
  const enemy = sim.state.battle.enemies[0];
  assert.equal(typeof enemy.stagger, 'number');

  // Verify Scan & Bestiary (note: clockwork_sentinel maps cleanly; omega_sentinel_ex ID mismatch flagged in QA_AUDIT.md)
  sim.startBattle('zeal_sentinels');
  const zealScan = sim.scanEnemy(0);
  assert.equal(zealScan.ok, true);
  assert.equal(zealScan.id, 'clockwork_sentinel');
  const bestiary = sim.getBestiary();
  assert.ok(Array.isArray(bestiary) && bestiary.length === 6);
  const sentinelEntry = bestiary.find((b) => b.id === 'clockwork_sentinel');
  assert.ok(sentinelEntry && sentinelEntry.scanned === true);

  // Verify Stagger/Break threshold triggers staggered=true & status stagger
  const zealEnemy = sim.state.battle.enemies[0];
  zealEnemy.hp = zealEnemy.maxHp;
  zealEnemy.stagger = 95;
  sim.setMateriaSlot('cael', 0, 'lightning');
  sim.state.battle.turnActor = { side: 'hero', id: 'cael' };
  sim.executeHeroAction({ kind: 'materia' });
  assert.equal(zealEnemy.staggered, true, 'hitting 100 stagger sets staggered=true');
  assert.ok(zealEnemy.statuses.stagger > 0, 'stagger applies stagger status');

  // Use Chrono Hourglass (party Haste + Regen)
  sim.state.inventory.chrono_hourglass = 2;
  sim.state.battle.turnActor = { side: 'hero', id: 'lyra' };
  const itemRes = sim.useItem('chrono_hourglass', 'cael');
  assert.equal(itemRes.ok, true);
  assert.ok(cael.statuses.haste > 0, 'chrono_hourglass grants haste');

  // Timed Active Parry
  sim.state.parryWindow = { active: true, t: 0.42, duration: 0.85, enemyId: zealEnemy.id, resolved: false };
  const parryRes = sim.triggerParryInput();
  assert.equal(parryRes.hit, true);
  assert.ok(parryRes.dmgMul < 1.0, 'successful parry mitigates damage');

  // Ending result & NG+
  const ending = sim.getEndingResult();
  assert.ok(['dawn_of_scars', 'sevenfold_balance', 'quiet_mercy'].includes(ending.id));

  const gilBeforeNg = sim.state.gil;
  const ngRes = sim.startNewGamePlus();
  assert.equal(ngRes.ok, true);
  assert.equal(sim.state.newGamePlusCount, 1);
  assert.equal(sim.state.gil, gilBeforeNg, 'NG+ preserves Gil');
  assert.equal(sim.state.ownedEquipment.has('chronoblade_ultima'), true, 'NG+ preserves forged gear');

  // v3 Save/Load persistence of new fields
  const storeMap = new Map();
  const mockStore = {
    getItem: (k) => (storeMap.has(k) ? storeMap.get(k) : null),
    setItem: (k, v) => storeMap.set(k, String(v)),
  };
  sim.state.gil = 1234;
  const saved = sim.saveChronicle(mockStore);
  assert.equal(saved.ok, true);
  sim.state.gil = 1;
  sim.state.newGamePlusCount = 0;
  const loaded = sim.loadChronicle(mockStore);
  assert.equal(loaded.ok, true);
  assert.equal(sim.state.gil, 1234);
  assert.equal(sim.state.newGamePlusCount, 1);
  assert.equal(sim.state.ownedEquipment.has('chronoblade_ultima'), true);
});

test('chrono-aether: NVIDIA SimReady GLB assets parse cleanly with unit normals, finite tangents, grounded bounds & CC-BY-4.0 attribution', async () => {
  const { parseStaticGLB } = await import('../docs/chrono-aether/glb-props.mjs');
  const srDir = path.join(REPO_ROOT, 'docs', 'assets', 'simready');
  const expectedFiles = [
    'crate_plywood_a04.glb',
    'decor_candle_a01.glb',
    'decor_candle_n01.glb',
    'kitchenware_jug_h01.glb',
    'furniture_table_coffee_low_a01.glb',
    'pallet_a01.glb',
    'barrier_fence_metal_a02.glb',
    'hvac_vent_system_straight_a01.glb',
    'structure_beam_a01.glb',
    'table_metal_stainless_a03.glb',
  ];
  for (const name of expectedFiles) {
    const buf = await fs.readFile(path.join(srDir, name));
    assert.ok(buf.length > 100_000, `${name}: expected >100KB, got ${buf.length}`);
    const parsed = parseStaticGLB(buf);
    assert.ok(parsed.primitives.length >= 1, `${name}: expected >=1 primitive`);
    assert.ok(parsed.totalTris > 500, `${name}: expected >500 tris, got ${parsed.totalTris}`);
    assert.ok(parsed.images.length >= 2, `${name}: expected >=2 embedded images, got ${parsed.images.length}`);
    assert.ok(Math.abs(parsed.bounds.minY) < 1e-3, `${name}: expected grounded minY~0, got ${parsed.bounds.minY}`);
    assert.ok(parsed.bounds.height > 0.01 && parsed.bounds.width > 0.01 && parsed.bounds.depth > 0.01, `${name}: invalid bounds`);
    for (let pi = 0; pi < parsed.primitives.length; pi++) {
      const p = parsed.primitives[pi];
      const vCount = p.positions.length / 3;
      assert.equal(p.normals.length, vCount * 3, `${name}[${pi}]: normals length mismatch`);
      assert.equal(p.tangents.length, vCount * 4, `${name}[${pi}]: tangents length mismatch`);
      for (let i = 0; i < p.positions.length; i++) assert.ok(Number.isFinite(p.positions[i]), `${name}[${pi}]: non-finite pos`);
      for (let i = 0; i < p.tangents.length; i++) assert.ok(Number.isFinite(p.tangents[i]), `${name}[${pi}]: non-finite tangent`);
      for (let i = 0; i < vCount; i++) {
        const nl = Math.hypot(p.normals[i * 3], p.normals[i * 3 + 1], p.normals[i * 3 + 2]);
        assert.ok(Number.isFinite(nl) && Math.abs(nl - 1) < 1e-3, `${name}[${pi}]: non-unit normal len=${nl}`);
      }
      for (let i = 0; i < p.indices.length; i++) {
        assert.ok(p.indices[i] >= 0 && p.indices[i] < vCount, `${name}[${pi}]: index out of range`);
      }
    }
  }
  const attr = await fs.readFile(path.join(srDir, 'ATTRIBUTION.md'), 'utf8');
  assert.match(attr, /CC-BY-4\.0/);
  assert.match(attr, /nvidia\/simready-assets/);
  for (const name of expectedFiles) {
    assert.ok(attr.includes(name), `ATTRIBUTION.md missing ${name}`);
  }
});

test('chrono-aether: native XL WASM32 SIMD128 kernel is zero-import and matches JS swarm & 6-DOF debris fallbacks', async () => {
  const { loadChronoXl, stepChronoSwarmJS, stepChronoDebrisJS } = await import('../docs/engine/chrono-xl.mjs');
  const { createDestructibleWorld, hitDestructible, stepDestruction } = await import('../docs/chrono-aether/destruction.mjs');
  const wasmBytes = await fs.readFile(path.join(REPO_ROOT, 'docs', 'vaektor-chrono-xl.wasm'));
  const mod = new WebAssembly.Module(wasmBytes);
  assert.equal(WebAssembly.Module.imports(mod).length, 0, 'vaektor-chrono-xl.wasm must have 0 imports');

  const xl = await loadChronoXl(wasmBytes);
  const arenas = xl.createArenas(64, 32);
  const nSwarm = 32;
  const swRefParams = new Float32Array(nSwarm * 16);
  for (let i = 0; i < nSwarm; i++) {
    const o = i * 16;
    const base = [
      2.2 + (i % 7) * 0.45,
      i * 0.37,
      0.4 + (i % 5) * 0.12,
      0.35 + (i % 4) * 0.25,
      0.8 + (i % 3) * 0.3,
      0.22 + (i % 6) * 0.05,
      0.12 + (i % 5) * 0.04,
      (i % 10) * 0.1,
      0.08 + (i % 4) * 0.03,
      1.0 + (i % 3) * 0.25,
      1.4 + (i % 5) * 0.2,
      0.05,
      0.15,
      0.25,
      1.0,
      0.0,
    ];
    for (let k = 0; k < 16; k++) {
      arenas.swarmParams[o + k] = base[k];
      swRefParams[o + k] = base[k];
    }
  }
  const swWasm = arenas.stepSwarm(nSwarm, 2.35, 0.5, -1.2, 1.15, 6);
  const swJs = new Float32Array(nSwarm * 8);
  stepChronoSwarmJS(swRefParams, swJs, nSwarm, 2.35, 0.5, -1.2, 1.15, 6);
  let maxSwarmErr = 0;
  for (let i = 0; i < nSwarm * 8; i++) {
    assert.ok(Number.isFinite(swWasm[i]), `swarm out[${i}] not finite`);
    maxSwarmErr = Math.max(maxSwarmErr, Math.abs(swWasm[i] - swJs[i]));
  }
  assert.ok(maxSwarmErr < 1e-4, `swarm WASM vs JS max err too high: ${maxSwarmErr}`);

  const nDeb = 12;
  const dbRefState = new Float32Array(nDeb * 16);
  for (let i = 0; i < nDeb; i++) {
    const o = i * 16;
    const base = [
      (i - 6) * 0.3, 1.2 + i * 0.1, 0.2 * i,
      0.0, 0.0, 0.0, 1.0,
      (i % 3 - 1) * 1.4, 3.2, 0.8,
      0.5, -0.7, 0.35,
      0.22, 1.4, 1.8,
    ];
    for (let k = 0; k < 16; k++) {
      arenas.debrisState[o + k] = base[k];
      dbRefState[o + k] = base[k];
    }
  }
  const dbWasm = arenas.stepDebris(nDeb, 0.03, 19.0, 0.42, 0.78);
  const dbJs = new Float32Array(nDeb * 8);
  stepChronoDebrisJS(dbRefState, dbJs, nDeb, 0.03, 19.0, 0.42, 0.78);
  let maxDebErr = 0;
  for (let i = 0; i < nDeb * 8; i++) {
    assert.ok(Number.isFinite(dbWasm[i]), `debris out[${i}] not finite`);
    maxDebErr = Math.max(maxDebErr, Math.abs(dbWasm[i] - dbJs[i]));
  }
  assert.ok(maxDebErr < 1e-4, `debris WASM vs JS max err too high: ${maxDebErr}`);

  const sim = await createChronoSim({ chronoXlWasmBytes: wasmBytes });
  assert.equal(sim.usingChronoXl, true, 'createChronoSim must activate native XL kernel');
  assert.ok(sim.chronoArenas, 'createChronoSim must expose chronoArenas');
  assert.equal(sim.getTelemetry().usingChronoXl, true);
  const dw = createDestructibleWorld([
    { id: 'xl_crate', kind: 'crate', x: 0, y: 0.45, z: 0, sx: 0.9, sy: 0.9, sz: 0.9, supports: [], rewardGil: 15 },
  ]);
  hitDestructible(dw, 0.2, 0.45, 2.8, 0, -1);
  const y0 = dw.debris[0].y;
  for (let i = 0; i < 10; i++) stepDestruction(dw, 0.03, sim.chronoArenas);
  assert.ok(dw.debris.length > 0 && Number.isFinite(dw.debris[0].y) && dw.debris[0].y !== y0, 'debris must step via chronoArenas');
});

test('chrono-aether: cold-open action assault, breach destruction, skip & active field ambush (-14% HP)', async () => {
  const sim = await createChronoSim({});
  const oa = sim.startOpeningAssault();
  assert.equal(oa.ok, true);
  assert.equal(sim.state.openingAssault?.active, true);
  assert.equal(sim.state.mode, 'explore');
  assert.equal(sim.getHeroById('cael').limit, 85);

  // Step through breach impact (t >= 1.3s) and verify live marble column shatter
  for (let i = 0; i < 40; i++) sim.step(0.04, {});
  assert.equal(sim.state.openingAssault?.crateHit, true, 'expected opening breach impact at t>=1.3s');
  assert.ok(sim.state.destructibles.debris.length > 0, 'expected debris shards during breach');

  // Finish assault (t >= 3.1s) -> preemptive opening battle!
  for (let i = 0; i < 55; i++) sim.step(0.04, {});
  assert.equal(sim.state.mode, 'battle');
  assert.equal(sim.state.battle?.preemptive, true);
  assert.equal(sim.state.battle?.isOpeningAssault, true);

  // Skip path directly enters preemptive opening battle
  sim.startOpeningAssault();
  const sk = sim.skipOpeningAssault();
  assert.equal(sk.ok, true);
  assert.equal(sim.state.mode, 'battle');
  assert.equal(sim.state.battle?.isOpeningAssault, true);

  // Active field ambush with [Q] slash near patrolling enemy triggers -14% HP opening cleave
  sim.startNewChronicle();
  sim.enterZone('zeal_plaza');
  const eRt = sim.state.enemyRuntime;
  assert.ok(eRt, 'expected zeal enemyRuntime');
  sim.state.playerX = eRt.x;
  sim.state.playerZ = eRt.z + 2.4;
  sim.state.playerYaw = Math.PI;
  const fsRes = sim.fieldSlash();
  assert.equal(fsRes.enemyAmbush, true, 'expected enemyAmbush when slashing within 4.2m');
  assert.ok(sim.state.fieldSlashVfx?.timer > 0, 'expected crescent energy arc VFX state');
  assert.equal(sim.state.mode, 'battle');
  assert.equal(sim.state.battle?.preemptive, true);
  const en0 = sim.state.battle.enemies[0];
  assert.equal(en0.hp, en0.maxHp - Math.round(en0.maxHp * 0.14), 'expected -14% HP opening cleave');
});

test('chrono-aether: zero CDN URLs and zero Three.js imports', async () => {
  const html = await fs.readFile(GAME_HTML, 'utf8');
  assert.doesNotMatch(html, /https?:\/\/(?!www\.w3\.org\/2000\/svg)/i, 'HTML must have zero external CDN URLs');
  assert.doesNotMatch(html, /<script[^>]+three/i, 'HTML must not load Three.js');
  assert.doesNotMatch(html, /three\.min\.js/i, 'HTML must not use three.min.js');

  const files = await fs.readdir(GAME_DIR);
  for (const f of files) {
    if (!f.endsWith('.mjs')) continue;
    const src = await fs.readFile(path.join(GAME_DIR, f), 'utf8');
    assert.doesNotMatch(src, /from\s+['"]three/i, `${f}: must not import Three.js`);
    assert.doesNotMatch(src, /https?:\/\/cdn/i, `${f}: must not reference CDN`);
  }
});

test('IM022 & IM053: zero GLSL pow(...,2.0), receipt INVALID branch, ATE XSS escape, ephemeral receipt seed & deterministic PRNG', async () => {
  // IM022: zero pow(..., 2.0) in chrono-aether shaders.mjs and guarded bowT / fog pow bases
  const shaderSrc = await fs.readFile(path.join(GAME_DIR, 'shaders.mjs'), 'utf8');
  assert.equal(/pow\([^;\n]*,\s*2\.0\s*\)/.test(shaderSrc), false, 'shaders.mjs must not contain pow(..., 2.0)');
  assert.ok(shaderSrc.includes('pow(max(bowT, 1e-6), 0.56)'), 'bowT pow base must be clamped >= 1e-6');

  // IM053 (app.mjs static checks): escapeHtml(c.label) and INVALID receipt badge branch
  const appSrc = await fs.readFile(path.join(GAME_DIR, 'app.mjs'), 'utf8');
  assert.ok(appSrc.includes('${escapeHtml(c.label)}'), 'ATE choice label must be escaped with escapeHtml');
  assert.ok(appSrc.includes('RECEIPT INVALID'), 'app.mjs must render INVALID badge when receiptValid is false');
  assert.ok(appSrc.includes('SELF-ATTESTED'), 'app.mjs must label client-side receipt as self-attested');
  assert.ok(!appSrc.includes('✓ Ed25519 + SHA-256 VERIFIED'), 'app.mjs must not display unconditional VERIFIED badge');

  // IM053 (sim.mjs): zero Math.random(), ephemeral Ed25519 keys, deterministic combat under identical seed
  const simSrc = await fs.readFile(path.join(GAME_DIR, 'sim.mjs'), 'utf8');
  assert.equal(/\bMath\.random\s*\(/.test(simSrc), false, 'sim.mjs must not use unseeded Math.random()');

  const vaektorWasm = await fs.readFile(path.join(REPO_ROOT, 'docs', 'vaektor.wasm'));
  const xlWasm = await fs.readFile(path.join(REPO_ROOT, 'docs', 'vaektor-xl-simd.wasm'));
  const runBoss = async (seed) => {
    const sim = await createChronoSim({ vaektorWasmBytes: vaektorWasm, xlWasmBytes: xlWasm, seed });
    sim.startBossShowcase({ seed });
    const events = [];
    for (let step = 0; step < 30; step++) {
      if (sim.state.mode !== 'battle') break;
      if (sim.state.parryWindow?.active) {
        sim.triggerParryInput();
        events.push({ actor: 'parry', hp: sim.state.heroes.map((h) => h.hp), ct: sim.state.heroes.map((h) => h.ct) });
      } else if (sim.state.battle.turnActor?.side === 'hero') {
        const res = sim.executeHeroAction({ kind: 'skill', skillId: 'gunblade_strike', skipTrigger: true, triggerHit: false });
        events.push({ actor: 'hero', ok: res.ok, ehp: sim.state.battle.enemies[0].hp });
      } else {
        sim.step(0.1);
        events.push({ actor: 'tick', hp: sim.state.heroes.map((h) => h.hp), ct: sim.state.heroes.map((h) => h.ct) });
      }
    }
    const matSnap = { ...sim.state.materials };
    const boss = sim.state.battle.enemies[0];
    boss.hp = 1;
    sim.state.battle.turnActor = { side: 'hero', id: 'cael' };
    sim.executeHeroAction({ kind: 'skill', skillId: 'gunblade_strike', skipTrigger: true, triggerHit: true });
    return {
      events,
      matSnap,
      endMats: { ...sim.state.materials },
      receipt: sim.state.victoryReceipt,
      valid: sim.state.receiptValid,
      rngSeed: sim.state.rngSeed,
    };
  };

  const r1 = await runBoss(0x1337C0DE);
  const r2 = await runBoss(0x1337C0DE);
  assert.deepEqual(r1.events, r2.events, 'identical seed must produce identical combat hits and boss targets');
  assert.deepEqual(r1.endMats, r2.endMats, 'identical seed must produce identical enemy drops');
  assert.equal(r1.rngSeed, 0x1337C0DE);
  assert.equal(r1.valid, true);
  assert.equal(r2.valid, true);
  assert.equal(r1.receipt.attestation, 'self-attested-client-receipt');
  assert.equal(r1.receipt.rng_seed, 0x1337C0DE);
  assert.notEqual(
    r1.receipt.public_key_hex,
    r2.receipt.public_key_hex,
    'ephemeral CSPRNG Ed25519 receipt keys must differ across runs (not derived from public stats)',
  );
});
