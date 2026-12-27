// VÆKTOR Declarative Scene/Game Blueprint Scaffolder (zero deps, zero DOM, verbatim browser).
// Emits ready-to-build zero-CDN architectures, runnable ESM starter snippets, MCP tool workflows,
// and desktop+mobile Playwright QA checklists for new games or expansions to existing demos.

export const BLUEPRINT_TEMPLATES = Object.freeze([
  'raw-webgl2-pbr',
  'hd2d-action-rpg',
  'arena-fighter',
  'expand-existing',
]);

function slugify(str) {
  return String(str || 'vaektor-scene')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'vaektor-scene';
}

export function generateSceneBlueprint(opts = {}) {
  const template = BLUEPRINT_TEMPLATES.includes(opts.template) ? opts.template : 'raw-webgl2-pbr';
  const name = opts.name || 'VÆKTOR Showcase Scene';
  const slug = slugify(opts.slug || name);
  const worldSize = opts.worldSize ?? 160;
  const climates = Array.isArray(opts.climates) && opts.climates.length > 0
    ? opts.climates
    : ['temperate', 'desert', 'tundra', 'volcano'];
  const rooms = Array.isArray(opts.rooms) && opts.rooms.length > 0
    ? opts.rooms
    : ['hub', 'dungeon1', 'boss_room'];
  const expansionTarget = opts.expansionTarget || 'docs/secret-of-levier-ia';
  const includeMobileHud = opts.includeMobileHud !== false;

  const invariants = [
    'Zero external CDNs (no cdn., unpkg, jsdelivr, fonts.googleapis, pexels.com).',
    'Never modify release/* or SHA256SUMS (301/301 OK, vaektor.wasm = 11 054 B, 0 imports).',
    'Mirror any shared engine module verbatim between engine/*.mjs and docs/engine/*.mjs.',
    'Keep every committed asset file < 5 MiB (WebP/JPG + 160-192 kbps MP3).',
    'Support mobile 100dvh, viewport-fit=cover, safe-area insets, and DPR cap <= 1.5 on coarse pointers.',
    'Expose window.__scene / ?scene=... URL hooks and ?hud=0 for automated Playwright QA.',
  ];

  const baseQA = [
    'Desktop 1280x720: HTTP_FAILS=0, console.error=0, pageerror=0, horizontal overflow=false.',
    'Mobile portrait 390x844: tap targets >= 28px, HUD overlap count = 0.',
    'Mobile landscape 844x390: party/HUD bars clear canvas center, HUD overlap count = 0.',
    'All ?scene=... deep-links render non-blank canvas with WebGL gl.getError() === 0.',
  ];

  if (template === 'raw-webgl2-pbr') {
    return {
      template,
      name,
      slug,
      invariants,
      files: [
        {
          path: `docs/${slug}.html`,
          role: 'Zero-CDN standalone HTML shell with viewport-fit=cover, eye toggle, and telemetry popover.',
          imports: [`./${slug}.mjs`],
          exports: [],
          snippet: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${name}</title></head><body><canvas id="c"></canvas><script type="module" src="./${slug}.mjs"></script></body></html>`,
        },
        {
          path: `docs/${slug}.mjs`,
          role: 'Raw WebGL2 HDR/PBR/SSS + optional GLB DQS character + SE(3) Camera Director loop.',
          imports: ['./vaektor-se3.js', './vaektor-gl2.mjs', './vaektor-glb.mjs', './engine/camera-director.mjs', './engine/particles.mjs', './engine/hitboxes.mjs'],
          exports: ['window.__scene'],
          snippet: `import { createVaektor } from './vaektor-se3.js';\nimport { createPostFX, DETAIL_MODES } from './vaektor-gl2.mjs';\nimport { loadGLB, createGLBCharacter } from './vaektor-glb.mjs';\nimport { orbitCameraPose, evalSE3CameraSpline } from './engine/camera-director.mjs';\nimport { createParticleSystem, emitParticleBurst, stepParticleSystem } from './engine/particles.mjs';`,
        },
      ],
      mcpWorkflow: [
        'vaektor_scene_scaffold(template="raw-webgl2-pbr")',
        'vaektor_glb_inspect(path="...", rigMode="auto")',
        'vaektor_mesh_generate(primitive="sphere"|"torus"|"capsule")',
        'vaektor_camera_director(op="orbit"|"cutscene")',
        'vaektor_particle_sim(count=128, steps=16)',
        'vaektor_hitbox_check(items=[...])',
      ],
      qaChecklist: baseQA.concat(['Verify createPostFX() HDR pass reports gl.getError() === 0.']),
    };
  }

  if (template === 'hd2d-action-rpg') {
    return {
      template,
      name,
      slug,
      invariants,
      files: [
        {
          path: `docs/${slug}.html`,
          role: `Zero-CDN HD-2D Action RPG shell (${includeMobileHud ? 'mobile thumb-arc + ' : ''}modals for Arsenal/Quests/Map).`,
          imports: [`./${slug}/app.mjs`],
          exports: [],
          snippet: `<!-- Follow docs/secret-of-levier-ia.html responsive safe-area & ?hud=0 layout -->`,
        },
        {
          path: `docs/${slug}/world-spec.mjs`,
          role: `Declarative ${worldSize}x${worldSize} world with climates (${climates.join(', ')}) and rooms (${rooms.join(', ')}).`,
          imports: ['../engine/world-graph.mjs'],
          exports: ['WORLD_SPEC'],
          snippet: `import { createWorldSpec, validateWorldGraph } from '../engine/world-graph.mjs';\nexport const WORLD_SPEC = createWorldSpec({ bounds: { minX: ${-worldSize / 2}, maxX: ${worldSize / 2}, minZ: ${-worldSize / 2}, maxZ: ${worldSize / 2} }, biomes: [], rooms: [], overworldPortals: [] });`,
        },
        {
          path: `docs/${slug}/systems.mjs`,
          role: 'Battle Sphere targeting, Style Rank (D->SSS), evolving weapon mastery, quests & sandbox-safe saves.',
          imports: ['../engine/rpg-systems.mjs', '../engine/camera-director.mjs', '../engine/cloth.mjs'],
          exports: ['createGameSystems'],
          snippet: `import { createTargetParts, resolveTacticalStrike, evalWeaponProgression, createQuestState, serializeWorldState } from '../engine/rpg-systems.mjs';\nimport { createShotTrack, evalCutsceneDirector, computeFollowCamera } from '../engine/camera-director.mjs';`,
        },
      ],
      mcpWorkflow: [
        'vaektor_world_layout(op="validate", spec=WORLD_SPEC)',
        'vaektor_world_layout(op="path", fromRoom=null, toRoom="boss_room")',
        'vaektor_camera_director(op="cutscene", track=OPENING_TRACK)',
        'vaektor_rpg_simulate(op="strike", risk=35, chainStep=2)',
        'vaektor_rpg_simulate(op="weapon_progression", wxp=210)',
        'vaektor_cloth_step(cols=8, rows=10, wind=[1,0,2.5])',
      ],
      qaChecklist: baseQA.concat([
        'Verify chest persistence across reload (localStorage) and prologue sandboxMode=true isolation.',
        'Verify every climate zone and interior room via ?scene=<id>.',
      ]),
    };
  }

  if (template === 'arena-fighter') {
    return {
      template,
      name,
      slug,
      invariants,
      files: [
        {
          path: `docs/${slug}.html`,
          role: 'Playable 2.5D/3D fighter shell with SSS cel toggle, SE(3) hitbox debugger, and virtual pad.',
          imports: [`./${slug}.mjs`],
          exports: [],
          snippet: `<!-- Expose ?scene=idle|clash|ko and ?hud=0 hooks -->`,
        },
        {
          path: `docs/${slug}.mjs`,
          role: 'Rig evaluation + SE(3) hitbox SAT collisions + fracture debris + camera shake/director.',
          imports: ['./vaektor-se3.js', './vaektor-glb.mjs', './engine/skeletal-rig.mjs', './engine/hitboxes.mjs', './engine/rigid-fracture.mjs', './engine/particles.mjs', './engine/camera-director.mjs'],
          exports: ['window.__fighter'],
          snippet: `import { detectHitboxCollisions, raycastHitbox } from './engine/hitboxes.mjs';\nimport { simulateFractureBurst } from './engine/rigid-fracture.mjs';\nimport { computeFollowCamera } from './engine/camera-director.mjs';`,
        },
      ],
      mcpWorkflow: [
        'vaektor_glb_inspect(path="...", rigMode="auto")',
        'vaektor_rig_evaluate(bones=[...], twists=[...])',
        'vaektor_hitbox_check(items=[...], ray={...})',
        'vaektor_rigid_fracture(count=24, impulse=8)',
        'vaektor_particle_sim(count=180, speedMax=14)',
      ],
      qaChecklist: baseQA.concat(['Verify hitbox collision sparks and destructible debris stay finite and grounded.']),
    };
  }

  // template === 'expand-existing'
  return {
    template: 'expand-existing',
    name,
    slug,
    expansionTarget,
    invariants,
    files: [
      {
        path: `${expansionTarget}/world.mjs`,
        role: `Register new climate/area (${climates.join(', ')}), landmark meshes, and persistent chests.`,
        imports: ['../engine/world-graph.mjs'],
        exports: ['getClimateAt', 'getZoneName'],
        snippet: `// Add biome rect + priority and validate with MCP vaektor_world_layout(op="validate").`,
      },
      {
        path: `${expansionTarget}/interiors.mjs`,
        role: `Add new dungeon/interior rooms (${rooms.join(', ')}) with tiled PBR maps and portal links.`,
        imports: [],
        exports: ['INTERIOR_DEFS', 'OVERWORLD_PORTALS'],
        snippet: `// Ensure returnPortal coordinates match both overworld & room definitions.`,
      },
      {
        path: `${expansionTarget}/quests.mjs`,
        role: 'Wire new main/side quests, reward items, and unlock flags via engine/rpg-systems.mjs.',
        imports: ['../engine/rpg-systems.mjs'],
        exports: ['MAIN_QUEST_STAGES', 'SIDE_QUESTS'],
        snippet: `// Test event transitions with MCP vaektor_rpg_simulate(op="quest_step").`,
      },
    ],
    mcpWorkflow: [
      'vaektor_world_layout(op="validate", spec=UPDATED_WORLD)',
      'vaektor_world_layout(op="path", fromRoom=null, toRoom=NEW_ROOM)',
      'vaektor_rpg_simulate(op="weapon_progression", wxp=320)',
      'vaektor_rpg_simulate(op="quest_step", ...)',
      'vaektor_camera_director(op="follow", leaderPos=[x,y,z], isPortrait=true)',
    ],
    qaChecklist: baseQA.concat([
      'Confirm existing ?scene=... routes remain unbroken (regression check).',
      'Re-capture fresh 1280x720 thumbnail (< 1.5 MiB) and update README.md + docs/index.html.',
    ]),
  };
}
