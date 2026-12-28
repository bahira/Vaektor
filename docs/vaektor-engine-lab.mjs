// VÆKTOR Native 10-Subsystem Engine Lab — Zero Three.js, Zero CDN.
// Showcases ALL 10 native subsystems running together on release/vaektor.wasm (11 054 B):
//   1. Volumetric Fog & Light Shafts  (vaektor-gl2.mjs volFogProg)
//   2. Screen-Space Ambient Occlusion (vaektor-gl2.mjs aoProg + bilateral blur)
//   3. Bokeh Depth of Field           (vaektor-gl2.mjs dofProg)
//   4. Polygon Mesh Toolkit           (engine/mesh-ops.mjs)
//   5. Skeletal Rig + GPU DQS         (engine/skeletal-rig.mjs + createSkinnedRenderer)
//   6. Procedural PBR Textures        (engine/procedural-textures.mjs)
//   7. SoA Instanced Particles        (engine/particles.mjs + createParticleRenderer)
//   8. SE(3) Hitboxes + Raycast       (engine/hitboxes.mjs + drawHitboxes)
//   9. XPBD Cloth Simulation          (engine/cloth.mjs + dynamic createTexturedMesh)
//  10. ACES Filmic Color Grading      (vaektor-gl2.mjs COLOR_GRADE_PRESETS)

import { createVaektor } from './vaektor-se3.js';
import {
  createGL2,
  createOrbitCamera,
  createPostFX,
  createBackdrop,
  createLineBatch,
  createPBRTextureBundle,
  createTexturedMesh,
  createSkinnedRenderer,
  createParticleRenderer,
  drawHitboxes,
  COLOR_GRADE_PRESETS,
} from './vaektor-gl2.mjs';
import {
  buildBoxMesh,
  buildCapsule,
  buildGrid,
  buildTorus,
  buildUVSphere,
  createMesh,
} from './engine/mesh-ops.mjs';
import { generatePBRTextureSet } from './engine/procedural-textures.mjs';
import { createSkeleton, evaluateRig } from './engine/skeletal-rig.mjs';
import { detectHitboxCollisions } from './engine/hitboxes.mjs';
import { createClothGrid, stepCloth } from './engine/cloth.mjs';
import { createParticleSystem, emitParticleBurst, stepParticleSystem } from './engine/particles.mjs';
import { mountPortalReturnButton } from './engine/portal-bridge.mjs';

const params = new URLSearchParams(window.location.search);
const portal = mountPortalReturnButton({
  gameId: 'vaektor-engine-lab',
  defaultReturn: 'arcade.html',
  label: '← Arcade',
  position: 'bottom-left',
});
let subsystemReported = false;
const forcedT = params.has('t') ? Number(params.get('t')) : null;
const initGrade = COLOR_GRADE_PRESETS[params.get('grade')] ? params.get('grade') : 'cyber-tokyo';
const initHitboxes = params.has('hitboxes') ? params.get('hitboxes') !== '0' : true;
if (params.get('hud') === '0') document.body.classList.add('hud-qa-hidden');

// Collapse telemetry panel automatically on narrow mobile viewports for ultra-low HUD coverage!
const telemetryEl = document.getElementById('telemetry');
const btnInfo = document.getElementById('btnInfo');
const btnHud = document.getElementById('btnHud');
const isCompactViewport = window.innerWidth <= 768 || window.innerHeight <= 460;
if (isCompactViewport) telemetryEl.classList.add('collapsed');
btnInfo.classList.toggle('active', !telemetryEl.classList.contains('collapsed'));
btnInfo.addEventListener('click', () => {
  telemetryEl.classList.toggle('collapsed');
  btnInfo.classList.toggle('active', !telemetryEl.classList.contains('collapsed'));
});
btnHud.addEventListener('click', () => {
  document.body.classList.toggle('hud-hidden');
});

const telCloth = document.getElementById('telCloth');
const telHits = document.getElementById('telHits');
const telParts = document.getElementById('telParts');
const telDepth = document.getElementById('telDepth');
const telGrade = document.getElementById('telGrade');
const telMs = document.getElementById('telMs');

const state = {
  playing: forcedT === null && params.get('paused') !== '1',
  fog: params.get('fog') !== '0',
  ao: params.get('ao') !== '0',
  dof: params.get('dof') !== '0',
  cloth: params.get('cloth') !== '0',
  hitboxes: initHitboxes,
  grade: initGrade,
};

function reportSubsystemInspect(key) {
  if (forcedT !== null || subsystemReported) return;
  subsystemReported = true;
  portal.emit({ type: 'play', label: `lab_play:${key}` });
}

const bindToggle = (id, key, onChange) => {
  const el = document.getElementById(id);
  el.classList.toggle('on', state[key]);
  el.addEventListener('click', () => {
    state[key] = !state[key];
    el.classList.toggle('on', state[key]);
    if (key === 'playing') el.textContent = state.playing ? 'Pause' : 'Play';
    else reportSubsystemInspect(key);
    onChange?.();
  });
};
bindToggle('btnPlay', 'playing');
bindToggle('btnFog', 'fog');
bindToggle('btnAo', 'ao');
bindToggle('btnDof', 'dof');
bindToggle('btnCloth', 'cloth');
bindToggle('btnHitbox', 'hitboxes');
const selGrade = document.getElementById('selGrade');
selGrade.value = state.grade;
selGrade.addEventListener('change', () => {
  state.grade = selGrade.value;
  reportSubsystemInspect(`grade:${state.grade}`);
});

// Initialize WebGL2 + Depth-Enabled PostFX Pipeline
const canvas = document.getElementById('glCanvas');
const { gl, resize } = createGL2(canvas, { antialias: false });
const cam = createOrbitCamera(canvas, { yaw: 0.56, pitch: 0.17, dist: 7.55, target: [0, 1.68, -0.25], fov: 42 * Math.PI / 180, near: 0.15, far: 120 });
const postFX = createPostFX(gl, {
  depthEffects: true,
  samples: 0, // zero MSAA blit cost + guaranteed depth-texture readability across desktop & SwiftShader
  threshold: 0.92,
  knee: 0.42,
  bloomTight: 0.34,
  bloomWide: 0.22,
});
const backdrop = createBackdrop(gl, { hdr: true });
const lineBatch = createLineBatch(gl, 8192);

// Load certified zero-import vaektor.wasm
const vk = await createVaektor('./vaektor.wasm');
const vkBatch = vk.createBatch(64);

// ---------------------------------------------------------------------------
// 1. Procedural PBR Textures (Zero DOM / Zero Canvas — identical to Node!)
// ---------------------------------------------------------------------------
const texTitanium = createPBRTextureBundle(gl, generatePBRTextureSet('brushed-titanium', 256, 11));
const texCarbon = createPBRTextureBundle(gl, generatePBRTextureSet('carbon-weave', 256, 23));
const texFloor = createPBRTextureBundle(gl, generatePBRTextureSet('wet-asphalt', 256, 37));
const texConcrete = createPBRTextureBundle(gl, generatePBRTextureSet('concrete-panel', 256, 53));
const texCloth = createPBRTextureBundle(gl, generatePBRTextureSet('woven-cloth', 256, 71), { clamp: true });

// ---------------------------------------------------------------------------
// 2. Architectural Chamber Meshes (Polygon Mesh Toolkit)
// ---------------------------------------------------------------------------
const floorRenderer = createTexturedMesh(gl, buildGrid(32, 32, 2, 2, 5));
const pedRenderer = createTexturedMesh(gl, buildBoxMesh(3.2, 0.22, 3.2, 2));
const pillarRenderer = createTexturedMesh(gl, buildBoxMesh(0.78, 8.2, 0.78, 1));
const haloRenderer = createTexturedMesh(gl, buildTorus(1.86, 0.055, 64, 18));
const droneRenderer = createTexturedMesh(gl, buildBoxMesh(0.64, 0.38, 0.88, 1));
const orbRenderer = createTexturedMesh(gl, buildUVSphere(0.32, 28, 20));

// ---------------------------------------------------------------------------
// 3. Articulated 10-Bone Skeletal Rig + GPU Dual-Quaternion Skinning Mesh
// ---------------------------------------------------------------------------
const skeleton = createSkeleton([
  { name: 'root',      parent: -1, restPose: [1, 0, 0, 0,  0.00, 0.12, 0.0] },
  { name: 'pelvis',    parent:  0, restPose: [1, 0, 0, 0,  0.00, 0.96, 0.0] },
  { name: 'chest',     parent:  1, restPose: [1, 0, 0, 0,  0.00, 0.48, 0.0] },
  { name: 'head',      parent:  2, restPose: [1, 0, 0, 0,  0.00, 0.56, 0.0] },
  { name: 'shoulderL', parent:  2, restPose: [1, 0, 0, 0, -0.44, 0.30, 0.0] },
  { name: 'elbowL',    parent:  4, restPose: [1, 0, 0, 0, -0.42, -0.10, 0.0] },
  { name: 'handL',     parent:  5, restPose: [1, 0, 0, 0, -0.38, -0.06, 0.0] },
  { name: 'shoulderR', parent:  2, restPose: [1, 0, 0, 0,  0.44, 0.30, 0.0] },
  { name: 'elbowR',    parent:  7, restPose: [1, 0, 0, 0,  0.42, -0.10, 0.0] },
  { name: 'handR',     parent:  8, restPose: [1, 0, 0, 0,  0.38, -0.06, 0.0] },
]);

function buildSkinnedGuardianMesh() {
  const pos = [], norm = [], uv = [], tan = [], jnt = [], wgt = [], idx = [];
  const appendPart = (m, tx, ty, tz, rx, ry, rz, jA, jB = jA, splitAxis = 'y', splitCenter = 0, splitSpan = 0.25) => {
    const vOff = pos.length / 3;
    const vc = m.positions.length / 3;
    const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
    const rot = (x, y, z) => {
      const y1 = y * cx - z * sx, z1 = y * sx + z * cx;
      const x2 = x * cy + z1 * sy, z2 = -x * sy + z1 * cy;
      return [x2 * cz - y1 * sz, x2 * sz + y1 * cz, z2];
    };
    for (let i = 0; i < vc; i++) {
      const o3 = i * 3, o4 = i * 4, o2 = i * 2;
      const pr = rot(m.positions[o3], m.positions[o3 + 1], m.positions[o3 + 2]);
      const nr = rot(m.normals[o3], m.normals[o3 + 1], m.normals[o3 + 2]);
      const tr = rot(m.tangents[o4], m.tangents[o4 + 1], m.tangents[o4 + 2]);
      const wpX = pr[0] + tx, wpY = pr[1] + ty, wpZ = pr[2] + tz;
      pos.push(wpX, wpY, wpZ);
      norm.push(nr[0], nr[1], nr[2]);
      tan.push(tr[0], tr[1], tr[2], m.tangents[o4 + 3]);
      uv.push(m.uvs[o2], m.uvs[o2 + 1]);
      // Smooth dual-bone blending along joint seam to showcase DQS volume preservation!
      const isX = splitAxis === 'x' || splitAxis === '-x';
      const dir = splitAxis === '-x' ? -1 : 1;
      const coord = isX ? wpX : wpY;
      const wB = jA === jB ? 0 : Math.max(0, Math.min(1, 0.5 + dir * (coord - splitCenter) / (2 * splitSpan)));
      jnt.push(jA, jB, 0, 0);
      wgt.push(1 - wB, wB, 0, 0);
    }
    for (let i = 0; i < m.indices.length; i++) idx.push(m.indices[i] + vOff);
  };

  // Sculpted Cyber-Guardian armor torso, legs, head, shoulders, arms & twin blade forearms
  appendPart(buildCapsule(0.14, 0.34, 16, 6), -0.19, 0.56, 0, 0, 0, 0, 1); // left leg
  appendPart(buildCapsule(0.14, 0.34, 16, 6),  0.19, 0.56, 0, 0, 0, 0, 1); // right leg
  appendPart(buildBoxMesh(0.62, 0.32, 0.38, 1), 0, 1.08, 0, 0, 0, 0, 1, 2, 'y', 1.20, 0.16); // pelvis -> chest
  appendPart(buildCapsule(0.32, 0.24, 20, 8), 0, 1.56, 0, 0, 0, 0, 2); // armored torso
  appendPart(buildUVSphere(0.22, 20, 14), 0, 2.12, 0.02, 0, 0, 0, 3); // visor helmet
  appendPart(buildBoxMesh(0.34, 0.09, 0.26, 1), 0, 2.14, 0.16, 0, 0, 0, 3); // visor crest
  // Arms aligned along X with smooth DQS blending across shoulder/elbow seams!
  appendPart(buildUVSphere(0.19, 16, 10), -0.44, 1.86, 0, 0, 0, 0, 2, 4, '-x', -0.44, 0.15);
  appendPart(buildCapsule(0.11, 0.18, 14, 6), -0.66, 1.81, 0, 0, 0, Math.PI / 2, 4, 5, '-x', -0.84, 0.18);
  appendPart(buildCapsule(0.095, 0.18, 14, 6), -1.06, 1.73, 0, 0, 0, Math.PI / 2, 5, 6, '-x', -1.24, 0.16);
  appendPart(buildBoxMesh(0.42, 0.08, 0.14, 1), -1.36, 1.70, 0.08, 0, 0, 0, 6); // gauntlet blade L

  appendPart(buildUVSphere(0.19, 16, 10), 0.44, 1.86, 0, 0, 0, 0, 2, 7, 'x', 0.44, 0.15);
  appendPart(buildCapsule(0.11, 0.18, 14, 6), 0.66, 1.81, 0, 0, 0, -Math.PI / 2, 7, 8, 'x', 0.84, 0.18);
  appendPart(buildCapsule(0.095, 0.18, 14, 6), 1.06, 1.73, 0, 0, 0, -Math.PI / 2, 8, 9, 'x', 1.24, 0.16);
  appendPart(buildBoxMesh(0.42, 0.08, 0.14, 1), 1.36, 1.70, 0.08, 0, 0, 0, 9); // gauntlet blade R

  return {
    ...createMesh({ positions: pos, normals: norm, uvs: uv, tangents: tan, indices: idx }),
    joints: new Float32Array(jnt),
    weights: new Float32Array(wgt),
  };
}
const skinnedMesh = buildSkinnedGuardianMesh();
const rigRenderer = createSkinnedRenderer(gl, skinnedMesh, 32);

// ---------------------------------------------------------------------------
// 4. XPBD Royal Crimson-Gold Silk Cape (Cloth Simulation!)
// ---------------------------------------------------------------------------
const cloth = createClothGrid({
  cols: 20,
  rows: 15,
  width: 1.56,
  height: 1.56,
  origin: [0, 2.02, -0.46],
  pins: 'top-row',
  compliance: 1.2e-4,
  bendCompliance: 1.4e-2,
});
const clothRenderer = createTexturedMesh(gl, createMesh({
  positions: cloth.positions,
  normals: cloth.normals,
  uvs: cloth.uvs,
  indices: cloth.indices,
}), { dynamic: true, doubleSided: true });

// ---------------------------------------------------------------------------
// 5. SoA GPU Instanced Particles (2 048 max, 1 draw call!)
// ---------------------------------------------------------------------------
const particles = createParticleSystem({ maxParticles: 2048, seed: 2027 });
const particleRenderer = createParticleRenderer(gl, 2048);

// Pre-seed fine atmospheric embers concentrated around the guardian & pedestal
for (let k = 0; k < 5; k++) {
  emitParticleBurst(particles, {
    origin: [(k - 2) * 0.85, 0.35 + (k % 2) * 0.35, (k % 3 - 1) * 0.65],
    count: 34,
    direction: [0, 1, 0],
    spread: 0.95,
    speedMin: 0.35,
    speedMax: 1.25,
    lifeMin: 1.8,
    lifeMax: 3.4,
    sizeMin: 0.015,
    sizeMax: 0.042,
    colorStart: k % 2 === 0 ? [1.0, 0.45, 0.18] : [0.06, 0.94, 0.72],
    colorEnd: [1.0, 0.78, 0.28],
    alpha: 0.78,
    jitter: 1.35,
  });
}

// Reusable scratch buffers (zero per-frame GC!)
const rigTwists = new Float64Array(skeleton.count * 6);
const rigWorld = new Float64Array(skeleton.count * 7);
const rigSkin = new Float64Array(skeleton.count * 7);
const rigDQs = new Float32Array(skeleton.count * 8);

const axisAnglePose = (ax, ay, az, ang, tx, ty, tz) => {
  const h = ang * 0.5, s = Math.sin(h);
  return [Math.cos(h), ax * s, ay * s, az * s, tx, ty, tz];
};

let simT = forcedT ?? 0.0;
let lastNow = performance.now();
let lastHitsCount = 0;
let lastSimMs = 0;
let emitAccum = 0;

function stepSimulation(t, dt) {
  const t0 = performance.now();

  // 1. Evaluate 10-bone skeletal rig via vaektor.wasm expBatch!
  rigTwists.fill(0);
  rigTwists[2 * 6 + 4] = Math.sin(t * 1.45) * 0.22;              // chest sway yaw
  rigTwists[2 * 6 + 3] = Math.sin(t * 0.95) * 0.08;              // chest bow pitch
  rigTwists[3 * 6 + 4] = -Math.sin(t * 1.45) * 0.18;             // head counter-stabilize
  rigTwists[4 * 6 + 5] = 0.28 + Math.sin(t * 2.1) * 0.42;        // left shoulder sweep
  rigTwists[4 * 6 + 4] = Math.cos(t * 1.7) * 0.35;
  rigTwists[5 * 6 + 4] = 0.55 + Math.sin(t * 2.6) * 0.42;        // left elbow curl
  rigTwists[7 * 6 + 5] = -0.28 - Math.cos(t * 2.1) * 0.42;       // right shoulder sweep
  rigTwists[7 * 6 + 4] = -Math.sin(t * 1.7) * 0.38;
  rigTwists[8 * 6 + 4] = -0.55 - Math.cos(t * 2.6) * 0.42;       // right elbow curl

  evaluateRig(skeleton, rigTwists, {
    vkBatch,
    worldPoses: rigWorld,
    skinPoses: rigSkin,
    skinDualQuats: rigDQs,
  });

  // 2. Dynamic SE(3) orbiting armored drone & glowing plasma orb + full floating halo torus
  const droneAngle = t * 1.18 + 0.5;
  const dronePose = axisAnglePose(0, 1, 0, -droneAngle + Math.PI * 0.5, Math.cos(droneAngle) * 1.56, 1.78 + Math.sin(t * 2.3) * 0.20, Math.sin(droneAngle) * 1.56);
  const orbPose = axisAnglePose(0.577, 0.577, 0.577, t * 1.8, -1.02 + Math.cos(t * 1.1) * 0.22, 1.38 + Math.sin(t * 1.9) * 0.20, 0.72 + Math.sin(t * 0.85) * 0.24);
  const haloPose = axisAnglePose(0.14, 0.98, 0.12, t * 0.35, 0, 2.14, -1.92);

  const poseOfBone = (idx) => Array.from(rigWorld.subarray(idx * 7, idx * 7 + 7));
  const hitboxItems = [
    { id: 'torso',  hitbox: { type: 'capsule', halfHeight: 0.36, radius: 0.34 }, pose: poseOfBone(2) },
    { id: 'armL',   hitbox: { type: 'capsule', halfHeight: 0.26, radius: 0.16 }, pose: poseOfBone(5) },
    { id: 'armR',   hitbox: { type: 'capsule', halfHeight: 0.26, radius: 0.16 }, pose: poseOfBone(8) },
    { id: 'drone',  hitbox: { type: 'obb', halfExtents: [0.34, 0.22, 0.46] },    pose: dronePose },
    { id: 'orb',    hitbox: { type: 'sphere', radius: 0.36 },                    pose: orbPose },
  ];
  const collisions = detectHitboxCollisions(hitboxItems);
  lastHitsCount = collisions.length;

  // 3. Step XPBD Cloth colliding cleanly with rig torso & orbiting sphere!
  if (state.cloth) {
    const windX = 2.0 + Math.sin(t * 1.35) * 1.1;
    const windZ = -1.65 - Math.cos(t * 0.9) * 0.75;
    stepCloth(cloth, dt, {
      substeps: 5,
      wind: [windX, 0.12, windZ],
      windGust: 1.35,
      floorY: 0.26,
      colliders: [hitboxItems[0], hitboxItems[4]],
      colliderMargin: 0.04,
    });
    clothRenderer.updateVertices(cloth.positions, cloth.normals);
  }

  // 4. Spawn fine embers & impact sparks at exact SE(3) hitbox collision contacts!
  emitAccum += dt;
  if (emitAccum >= 0.09) {
    emitAccum = 0;
    emitParticleBurst(particles, {
      origin: [0, 0.28, 0],
      count: 10,
      direction: [0, 1, 0],
      spread: 1.05,
      speedMin: 0.45,
      speedMax: 1.4,
      lifeMin: 1.4,
      lifeMax: 2.6,
      sizeMin: 0.014,
      sizeMax: 0.036,
      colorStart: [1.0, 0.52, 0.20],
      colorEnd: [0.04, 0.92, 0.68],
      alpha: 0.72,
      jitter: 1.9,
    });
  }
  for (let i = 0; i < collisions.length; i++) {
    emitParticleBurst(particles, {
      origin: collisions[i].point,
      direction: collisions[i].normal,
      count: 14,
      spread: 0.85,
      speedMin: 1.6,
      speedMax: 4.2,
      lifeMin: 0.22,
      lifeMax: 0.58,
      sizeMin: 0.015,
      sizeMax: 0.045,
      colorStart: [1.0, 0.92, 0.58],
      colorEnd: [1.0, 0.22, 0.16],
      alpha: 0.95,
    });
  }
  stepParticleSystem(particles, dt, {
    gravity: [0, -1.5, 0],
    turbulence: 1.05,
    time: t,
    floorY: 0.14,
    restitution: 0.52,
    forces: [{ origin: [orbPose[4], orbPose[5], orbPose[6]], strength: 2.0, radius: 2.0 }],
  });

  lastSimMs = performance.now() - t0;
  return { dronePose, orbPose, haloPose, hitboxItems, collisions };
}

// Warm up deterministic state if ?t= is provided so cloth drapes naturally right on frame 0!
let simData;
if (forcedT !== null) {
  const warmSteps = 44;
  const startT = Math.max(0, forcedT - warmSteps / 60);
  for (let i = 0; i <= warmSteps; i++) {
    simData = stepSimulation(startT + (i / 60), 1 / 60);
  }
  simT = forcedT;
} else {
  for (let i = 0; i < 28; i++) simData = stepSimulation(i / 60, 1 / 60);
  simT = 28 / 60;
}

const keyLightPos = [5.4, 7.2, 4.6];
const fillLightPos = [-5.8, 3.8, -3.8];
const keyLightCol = [2.15, 1.72, 1.28];
const fillLightCol = [0.22, 0.82, 0.96];

function renderFrame(dt) {
  const aspect = resize();
  cam.update(aspect, dt, state.playing ? 0.10 : 0);

  postFX.begin(canvas.width, canvas.height);

  // Obsidian studio chamber backdrop
  backdrop.draw(cam, {
    time: simT,
    hdr: true,
    top: [0.014, 0.018, 0.032],
    mid: [0.032, 0.036, 0.056],
    glow: [0.28, 0.09, 0.11],
    glowPos: [0.28, 0.36],
    sunPos: [0.76, 0.72],
    sunGlow: [0.06, 0.42, 0.38],
    stars: 0.14,
    nebula: 0.22,
  });

  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);

  const lState = { keyPos: keyLightPos, keyCol: keyLightCol, fillPos: fillLightPos, fillCol: fillLightCol };

  // Chamber floor, pedestal & architectural concrete pillars (Polygon Mesh + Procedural PBR Textures)
  floorRenderer.draw(cam, texFloor, { ...lState, pose: [1, 0, 0, 0, 0, 0, 0], uvScale: 1.0, normalScale: 0.65, tint: [0.88, 0.92, 1.0], rimCol: [0.10, 0.14, 0.18] });
  pedRenderer.draw(cam, texTitanium, { ...lState, pose: [1, 0, 0, 0, 0, 0.11, 0], uvScale: 1.0, normalScale: 0.6, tint: [0.56, 0.60, 0.66], rimCol: [0.0, 0.56, 0.42] });
  for (const [px, pz] of [[-5.0, -3.8], [5.0, -3.8], [-5.0, 3.8], [5.0, 3.8]]) {
    pillarRenderer.draw(cam, texConcrete, { ...lState, pose: [1, 0, 0, 0, px, 4.1, pz], uvScale: 1.0, normalScale: 0.9, tint: [0.85, 0.87, 0.92], rimCol: [0.18, 0.10, 0.12] });
  }
  // Rotating brushed-gold halo torus framing the guardian cleanly behind the cape
  haloRenderer.draw(cam, texTitanium, { ...lState, pose: simData.haloPose, normalScale: 0.45, tint: [0.95, 0.80, 0.54], rimCol: [1.0, 0.58, 0.24], emissive: [0.12, 0.06, 0.02] });

  // Orbiting Armored Drone (OBB) & Plasma Orb (Sphere with radiant SSS!)
  droneRenderer.draw(cam, texCarbon, { ...lState, pose: simData.dronePose, normalScale: 0.7, tint: [1.0, 1.05, 1.12], rimCol: [0.0, 0.90, 0.66], emissive: [0.01, 0.08, 0.07] });
  orbRenderer.draw(cam, texTitanium, { ...lState, pose: simData.orbPose, normalScale: 0.35, tint: [1.0, 0.48, 0.34], rimCol: [1.0, 0.35, 0.22], emissive: [0.58, 0.14, 0.06], sss: 1.15, sssCol: [1.0, 0.42, 0.18] });

  // 10-Bone Skeletal Rig rendered with GPU Dual-Quaternion Skinning + subtle SSS (1 draw call!)
  rigRenderer.draw(cam, rigDQs, texTitanium, { ...lState, normalScale: 0.55, tint: [0.82, 0.86, 0.92], rimCol: [0.0, 0.86, 0.62], uvScale: 1.0, sss: 0.24, sssCol: [0.18, 0.92, 0.72] });

  // XPBD Crimson-Gold Velvet Silk Cape (dynamic vertices + double-sided sheen + translucent SSS!)
  if (state.cloth) {
    clothRenderer.draw(cam, texCloth, { ...lState, pose: [1, 0, 0, 0, 0, 0, 0], sheen: 0.86, doubleSided: true, rimCol: [1.0, 0.48, 0.22], normalScale: 0.55, sss: 0.92, sssCol: [1.0, 0.16, 0.12] });
  }

  // GPU Instanced Soft HDR Particles (1 draw call!)
  particleRenderer.draw(cam, particles.packed, particles.activeCount, true);

  // SE(3) Wireframe Hitbox Debugger + Live Contact Normals
  if (state.hitboxes) {
    lineBatch.clear();
    drawHitboxes(lineBatch, simData.hitboxItems, simData.collisions);
    lineBatch.draw(cam, true);
  }

  // Execute Full Depth-Resolved Post-FX Chain (SSAO -> Volumetric Fog -> Bokeh DoF -> Bloom -> Color Grading)
  const focusDist = Math.hypot(cam.eye[0], cam.eye[1] - 1.48, cam.eye[2] + 0.15);
  postFX.end({
    cam,
    ao: { enabled: state.ao, radius: 0.72, bias: 0.028, intensity: 1.65 },
    fog: {
      enabled: state.fog,
      density: 0.042,
      heightFalloff: 0.36,
      baseHeight: 0.0,
      shafts: 0.78,
      scatterG: 0.60,
      color: [0.032, 0.038, 0.068],
      lightPos: keyLightPos,
      lightColor: [1.0, 0.58, 0.32],
      time: simT,
    },
    dof: { enabled: state.dof, focusDist, aperture: 2.0, maxBlur: 2.8 },
    grade: state.grade,
  });

  // Update telemetry
  telCloth.textContent = `${cloth.vertexCount} V · ${(cloth.maxStretch * 100).toFixed(1)}%`;
  telHits.textContent = `${lastHitsCount} COLL`;
  telParts.textContent = `${particles.activeCount}`;
  const activeDepth = [state.ao ? 'SSAO' : '', state.fog ? 'FOG' : '', state.dof ? 'DOF' : ''].filter(Boolean).join('·') || 'OFF';
  telDepth.textContent = activeDepth;
  telGrade.textContent = state.grade.toUpperCase();
  telMs.textContent = `${lastSimMs.toFixed(2)} ms`;
}

renderFrame(0.016);

window.__engineLab = {
  getStats: () => ({
    backend: vk.backend,
    wasmBytes: 11054,
    hasDepthEffects: postFX.hasDepthEffects,
    boneCount: skeleton.count,
    clothVertices: cloth.vertexCount,
    clothMaxStretch: cloth.maxStretch,
    particleCount: particles.activeCount,
    collisionCount: lastHitsCount,
    grade: state.grade,
    simMs: lastSimMs,
  }),
  setState: (patch) => { Object.assign(state, patch); if (patch.grade) selGrade.value = patch.grade; renderFrame(0.016); },
};

function loop(now) {
  requestAnimationFrame(loop);
  if (document.hidden && forcedT === null) { lastNow = now; return; }
  const dt = Math.min(0.033, (now - lastNow) / 1000);
  lastNow = now;
  if (state.playing) {
    simT += dt;
    simData = stepSimulation(simT, dt);
  }
  renderFrame(dt);
}
requestAnimationFrame(loop);
