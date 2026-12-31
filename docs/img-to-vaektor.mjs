// ImgToVÆKTOR Interactive Browser Studio & Playable 3D Arena (Zero Three.js, Raw WebGL2 HDR PBR).
import {
  createGL2,
  createOrbitCamera,
  createPostFX,
  createBackdrop,
  createStudioFloor,
  createPBRTextureBundle,
  createTexturedMesh,
  createSkinnedRenderer,
  createInstancedMesh,
  createLineBatch,
  geoOctaCore,
  geoHexRing,
} from './vaektor-gl2.mjs';
import {
  IMG_TO_VAEKTOR_MODES,
  IMG_TO_VAEKTOR_PRESETS,
  createPresetImage,
  imageSourceToRGBA,
  imgToVaektor,
  adaptModelToVaektorRig,
  sampleArticulatedPose,
  exportAsset,
  computeParetoFrontier,
  createArenaSession,
  loadHoloStackXl,
} from './engine/img-to-vaektor.mjs';

const el = (id) => document.getElementById(id);
const canvas = el('glCanvas');
const compactMQ = window.matchMedia?.('(max-width: 820px), (max-height: 500px)');
const isCompact = () => Boolean(compactMQ?.matches);

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|svg|bmp|avif)$/i;
const GLB_EXT_RE = /\.glb$/i;
const FLOOR_Y = -1.16;
const ARENA_RADIUS = 7.2;

let glBundle;
try {
  glBundle = createGL2(canvas, {
    antialias: true,
    onContextRestored: () => rebuildGpuResources(),
  });
} catch (err) {
  const errBox = el('glError');
  const errMsg = el('glErrorMsg');
  if (errMsg) errMsg.textContent = err?.message || 'WebGL2 initialization failed.';
  if (errBox) errBox.classList.add('show');
  throw err;
}
const { gl, resize, isContextLost } = glBundle;

function getDefaultView(compact = isCompact(), explodeAmt = 0) {
  const shortLandscape = window.innerHeight <= 500 && window.innerWidth > window.innerHeight;
  const baseDist = shortLandscape ? 3.85 : (compact ? 4.35 : 3.55);
  return {
    yaw: 0.36,
    pitch: 0.20,
    dist: baseDist + Math.max(0, explodeAmt) * 1.15,
    target: [compact ? 0 : 0.28, shortLandscape ? -0.10 : -0.04, 0],
  };
}

const initView = getDefaultView();
const cam = createOrbitCamera(canvas, {
  ...initView,
  minDist: 1.5,
  maxDist: 14.0,
});

function createSceneFX() {
  const drones = createInstancedMesh(gl, geoOctaCore(0.42), 16, {
    colored: true,
    hdr: true,
    fastPbr: true,
    metalness: 0.85,
    roughness: 0.22,
  });
  const rings = createInstancedMesh(gl, geoHexRing(0.50, 0.62, 0.09, 12), 20, {
    colored: true,
    hdr: true,
    fastPbr: true,
    metalness: 0.78,
    roughness: 0.28,
  });
  const lines = createLineBatch(gl, 4096);
  return {
    post: createPostFX(gl, {
      samples: 4,
      threshold: 0.96,
      knee: 0.42,
      bloomTight: 0.26,
      bloomWide: 0.14,
      exposure: 1.08,
      vignette: 0.26,
      ca: 0.0014,
    }),
    backdrop: createBackdrop(gl, {
      hdr: true,
      top: [0.008, 0.011, 0.022],
      mid: [0.018, 0.020, 0.036],
      glow: [0.16, 0.055, 0.022],
      glowPos: [0.46, 0.48],
      stars: 0.35,
      nebula: 0.28,
    }),
    floor: createStudioFloor(gl, { y: FLOOR_Y, extent: 24 }),
    drones,
    rings,
    lines,
    droneData: new Float32Array(16 * 12),
    ringData: new Float32Array(20 * 12),
  };
}
let fx = createSceneFX();

// Lightweight zero-dep Web Audio procedural SFX (silently gated on gesture)
let audioCtx = null;
function unlockAudio() {
  if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
    try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch { audioCtx = null; }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
}
function playSfx(kind) {
  if (!audioCtx || audioCtx.state !== 'running') return;
  const now = audioCtx.currentTime;
  const o = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  o.connect(g); g.connect(audioCtx.destination);
  if (kind === 'slash') {
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(520, now);
    o.frequency.exponentialRampToValueAtTime(110, now + 0.13);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    o.start(now); o.stop(now + 0.15);
  } else if (kind === 'hit') {
    o.type = 'square';
    o.frequency.setValueAtTime(220, now);
    o.frequency.exponentialRampToValueAtTime(64, now + 0.10);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    o.start(now); o.stop(now + 0.12);
  } else if (kind === 'kill') {
    o.type = 'triangle';
    o.frequency.setValueAtTime(660, now);
    o.frequency.exponentialRampToValueAtTime(180, now + 0.24);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    o.start(now); o.stop(now + 0.26);
  } else if (kind === 'dash') {
    o.type = 'sine';
    o.frequency.setValueAtTime(180, now);
    o.frequency.exponentialRampToValueAtTime(840, now + 0.11);
    g.gain.setValueAtTime(0.07, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    o.start(now); o.stop(now + 0.13);
  } else if (kind === 'jump') {
    o.type = 'sine';
    o.frequency.setValueAtTime(140, now);
    o.frequency.exponentialRampToValueAtTime(340, now + 0.10);
    g.gain.setValueAtTime(0.07, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    o.start(now); o.stop(now + 0.12);
  } else if (kind === 'wave') {
    o.type = 'triangle';
    o.frequency.setValueAtTime(440, now);
    o.frequency.setValueAtTime(554.37, now + 0.08);
    o.frequency.setValueAtTime(659.25, now + 0.16);
    g.gain.setValueAtTime(0.10, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    o.start(now); o.stop(now + 0.35);
  }
}

// Parse URL params for QA / shareable presets
const params = new URLSearchParams(window.location.search);
const rawPreset = params.get('preset');
const FEATURED_RIG_PRESETS = {
  'vanguard-sentinel': { name: 'Vanguard Sentinel', front: './assets/rig-vanguard-front.png', back: './assets/rig-vanguard-back.png', skeletonType: 'humanoid', res: 72 },
  'aurelia-seraph':    { name: 'Aurelia Seraph',    front: './assets/rig-aurelia-front.png',  back: './assets/rig-aurelia-back.png',  skeletonType: 'winged',   res: 76 },
  'titan-ix':          { name: 'TITAN-IX',          front: './assets/rig-titan-front.png',    back: './assets/rig-titan-back.png',    skeletonType: 'mech',     res: 76 },
  'fenrir-07':         { name: 'FENRIR-07',         front: './assets/rig-fenrir-side.png',    back: null,                             skeletonType: 'quadruped', res: 72 },
};
const initPreset = (rawPreset === 'astral-ronin' || FEATURED_RIG_PRESETS[rawPreset] || IMG_TO_VAEKTOR_PRESETS.includes(rawPreset))
  ? rawPreset
  : 'astral-ronin';
const initRigMeta = FEATURED_RIG_PRESETS[initPreset] || null;
const initMode = IMG_TO_VAEKTOR_MODES.includes(params.get('mode')) ? params.get('mode') : null;
const initPlay = params.get('play') === '1';
if (params.get('hud') === '0') document.body.classList.add('hud-hidden');

const state = {
  preset: initPreset,
  mode: initMode || (initRigMeta ? 'articulated' : 'extrude'),
  skeletonType: params.get('skeleton') || (initRigMeta ? initRigMeta.skeletonType : 'auto'),
  resolution: initMode === 'holostack' ? 88 : ((initPreset === 'astral-ronin' || initRigMeta) ? (initRigMeta?.res ?? 72) : 64),
  depthScale: initPreset === 'astral-ronin' ? 0.36 : 0.42,
  thickness: initPreset === 'astral-ronin' ? 0.12 : 0.08,
  normalStrength: initMode === 'holostack' ? 1.8 : 2.6,
  roughness: initMode === 'holostack' ? 0.48 : (initRigMeta ? 0.44 : 0.42),
  metallic: initRigMeta ? 0.32 : 0.24,
  bgThreshold: initPreset === 'astral-ronin' ? 28 : 34,
  segmentBackground: true,
  invertDepth: false,
  autoSpin: true,
  wireframe: false,
  playMode: false,
  xlEnabled: true,
  xlAccelerator: null,
  grade: 'neutral',
  name: initRigMeta ? initRigMeta.name : (initPreset === 'astral-ronin' ? 'Astral Ronin' : 'Neon Crest'),
  sourceImage: null,
  backImage: null,
  rigClip: 'idle',
  rigXray: false,
  partExplode: 0.0,
  asset: null,
  texBundle: null,
  meshGpu: null,
  skinnedGpu: null,
  arena: null,
  buildMs: 0,
  spinAngle: 0,
};

// Arena input state
const keys = new Set();
const touchDirs = { up: false, down: false, left: false, right: false };
let queuedJump = false;
let queuedDash = false;
let queuedSlash = false;

const toastEl = el('toast');
let toastTimer = null;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2100);
}

function clearParetoHighlight() {
  document.querySelectorAll('#paretoBtns .pill').forEach((b) => b.classList.remove('active'));
  const info = el('paretoInfo');
  if (info) info.textContent = '—';
}

function drawPreviewMap(canvasId, width, height, rgba) {
  const c = el(canvasId);
  if (!c) return;
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  const imgData = ctx.createImageData(width, height);
  imgData.data.set(rgba);
  ctx.putImageData(imgData, 0, 0);
}

function updatePaletteSwatches(palette) {
  const row = el('paletteRow');
  if (!row) return;
  row.innerHTML = '';
  for (const hex of palette) {
    const s = document.createElement('span');
    s.className = 'swatch';
    s.style.background = hex;
    s.title = hex;
    row.appendChild(s);
  }
}

function isRigActive() {
  return Boolean(state.asset?.rig && state.asset?.mesh?.joints && state.asset?.mesh?.weights);
}

function syncActiveButtons() {
  document.querySelectorAll('#presetBtns .pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.preset === state.preset);
  });
  document.querySelectorAll('#modeBtns .pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === state.mode);
  });
  document.querySelectorAll('#gradeBtns .pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.grade === state.grade);
  });
  document.querySelectorAll('#rigClipBtns .pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.clip === state.rigClip);
  });
  const rigControls = el('rigControls');
  const rigged = state.mode === 'articulated' || isRigActive();
  if (rigControls) rigControls.style.display = rigged ? 'block' : 'none';
  const rigMetaTag = el('rigMetaTag');
  if (rigMetaTag && state.asset?.mesh?.rigMeta) {
    const rm = state.asset.mesh.rigMeta;
    const skelLbl = rm.skeletonType ? `${rm.skeletonType} · ` : '';
    rigMetaTag.textContent = `${skelLbl}${rm.boneCount}b · ${rm.submeshCount ?? 1}p · ${rm.jointCapCount ?? 0}c`;
  }
  const selSk = el('selSkeleton');
  if (selSk && selSk.value !== state.skeletonType) selSk.value = state.skeletonType;
  const chkXray = el('chkXray');
  const lblXray = el('lblXray');
  if (chkXray) chkXray.checked = state.rigXray;
  if (lblXray) lblXray.classList.toggle('on', state.rigXray);
  const backLbl = el('backUploadLbl');
  const clearBack = el('clearBackBtn');
  if (backLbl) backLbl.textContent = state.backImage ? `Back: ${state.backImage.width}×${state.backImage.height}` : '+ Back View (optional)';
  if (clearBack) clearBack.style.display = state.backImage ? 'inline-flex' : 'none';
  const copyThreeBtn = el('btnCopyThree');
  if (copyThreeBtn) {
    copyThreeBtn.textContent = rigged ? 'Copy Three.js SkinnedMesh' : 'Copy Three.js HoloStack-3D';
  }
  const wireBtn = el('wireBtn');
  if (wireBtn) {
    wireBtn.classList.toggle('active', state.wireframe);
    wireBtn.setAttribute('aria-pressed', String(state.wireframe));
  }
  const playBtn = el('playModeBtn');
  if (playBtn) {
    playBtn.classList.toggle('play-active', state.playMode);
    playBtn.classList.toggle('primary', !state.playMode);
    playBtn.setAttribute('aria-pressed', String(state.playMode));
    playBtn.textContent = state.playMode ? '■ Studio' : '▶ Play Arena';
  }
  const chkWire = el('chkWire');
  const lblWire = el('lblWire');
  if (chkWire) chkWire.checked = state.wireframe;
  if (lblWire) lblWire.classList.toggle('on', state.wireframe);
  const chkSpin = el('chkSpin');
  const lblSpin = el('lblSpin');
  if (chkSpin) chkSpin.checked = state.autoSpin;
  if (lblSpin) lblSpin.classList.toggle('on', state.autoSpin);
  const chkXl = el('chkXl');
  const lblXl = el('lblXl');
  const xlReady = Boolean(state.xlAccelerator);
  const xlOn = xlReady && state.xlEnabled;
  if (chkXl) { chkXl.checked = xlOn; chkXl.disabled = !xlReady; }
  if (lblXl) {
    lblXl.classList.toggle('on', xlOn);
    lblXl.title = xlReady
      ? 'WASM32 SIMD128 XL accelerator (6.3 KB, 0-import)'
      : 'XL WASM unavailable (using zero-GC JS fallback)';
  }
}

function makeNeutralTextureBundle(width = 4, height = 4, rgb = [185, 192, 206]) {
  const n = width * height;
  const albedo = new Uint8ClampedArray(n * 4);
  const normal = new Uint8ClampedArray(n * 4);
  const orm = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    albedo[o] = rgb[0]; albedo[o + 1] = rgb[1]; albedo[o + 2] = rgb[2]; albedo[o + 3] = 255;
    normal[o] = 128; normal[o + 1] = 128; normal[o + 2] = 255; normal[o + 3] = 255;
    orm[o] = 255; orm[o + 1] = 122; orm[o + 2] = 56; orm[o + 3] = 255;
  }
  return { width, height, albedo, normal, orm, depthRGBA: albedo };
}

function uploadAssetToGpu(asset) {
  if (isContextLost()) return;
  state.texBundle?.dispose();
  state.meshGpu?.dispose();
  state.skinnedGpu?.dispose();
  state.skinnedGpu = null;
  const texData = asset.textures || makeNeutralTextureBundle();
  state.texBundle = createPBRTextureBundle(gl, texData, { clamp: true });
  state.meshGpu = createTexturedMesh(gl, asset.mesh, { doubleSided: true });
  if (asset.rig && asset.mesh?.joints && asset.mesh?.weights) {
    const maxBones = Math.max(32, asset.rig.boneCount || 20);
    state.skinnedGpu = createSkinnedRenderer(gl, asset.mesh, maxBones);
  }
}

function rebuildGpuResources() {
  if (isContextLost()) return;
  try {
    fx.post?.dispose?.();
    fx.backdrop?.dispose?.();
    fx.floor?.dispose?.();
  } catch { /* old handles invalid after context loss */ }
  state.texBundle = null;
  state.meshGpu = null;
  state.skinnedGpu = null;
  fx = createSceneFX();
  if (state.asset) {
    uploadAssetToGpu(state.asset);
  } else {
    rebuildAsset();
  }
  showToast('WebGL2 context restored');
}

function syncSlidersToState() {
  const map = [
    ['rngRes', 'valRes', state.resolution, String],
    ['rngDepth', 'valDepth', state.depthScale, (v) => v.toFixed(2)],
    ['rngThick', 'valThick', state.thickness, (v) => v.toFixed(2)],
    ['rngNrm', 'valNrm', state.normalStrength, (v) => v.toFixed(1)],
    ['rngRough', 'valRough', state.roughness, (v) => v.toFixed(2)],
    ['rngMetal', 'valMetal', state.metallic, (v) => v.toFixed(2)],
    ['rngBg', 'valBg', state.bgThreshold, String],
    ['rngExplode', 'valExplode', state.partExplode, (v) => v.toFixed(2)],
  ];
  for (const [id, vid, val, fmt] of map) {
    const inp = el(id);
    const lbl = el(vid);
    if (inp) inp.value = String(val);
    if (lbl) lbl.textContent = fmt(val);
  }
  const chk = el('chkBg');
  const lbl = el('lblBg');
  if (chk) chk.checked = state.segmentBackground;
  if (lbl) lbl.classList.toggle('on', state.segmentBackground);
}

function applyAssetToStudio(asset, activeXl) {
  state.asset = asset;
  if (!isContextLost()) {
    uploadAssetToGpu(asset);
  }
  if (state.arena) {
    state.arena.swapAsset(asset);
  } else {
    state.arena = createArenaSession(asset, { floorY: FLOOR_Y, arenaRadius: ARENA_RADIUS, droneCount: 6 });
  }
  el('stName').textContent = asset.name;
  el('arHero').textContent = asset.name;
  el('stVerts').textContent = asset.stats.vertices.toLocaleString();
  el('stTris').textContent = asset.stats.triangles.toLocaleString();
  el('stMs').textContent = `${activeXl ? 'XL ' : ''}${state.buildMs.toFixed(1)}ms`;
  const srcDesc = state.sourceImage
    ? `${state.sourceImage.width}×${state.sourceImage.height} → ${asset.width}×${asset.height}`
    : `${asset.sourceType || 'glb'} · ${asset.rig?.boneCount ?? 0}b`;
  el('stSrcDim').textContent = srcDesc;
  updatePaletteSwatches(asset.analysis?.palette ?? []);
  if (asset.textures) {
    drawPreviewMap('mapAlbedo', asset.textures.width, asset.textures.height, asset.textures.albedo);
    drawPreviewMap('mapDepth', asset.textures.width, asset.textures.height, asset.textures.depthRGBA);
    drawPreviewMap('mapNormal', asset.textures.width, asset.textures.height, asset.textures.normal);
    drawPreviewMap('mapOrm', asset.textures.width, asset.textures.height, asset.textures.orm);
  }
  syncActiveButtons();
}

let rebuildTimer = null;
function rebuildAsset() {
  clearTimeout(rebuildTimer);
  rebuildTimer = null;
  if (!state.sourceImage) return;
  const activeXl = state.xlEnabled ? state.xlAccelerator : null;
  const t0 = performance.now();
  const asset = imgToVaektor(state.sourceImage, {
    name: state.name,
    mode: state.mode,
    skeletonType: state.skeletonType,
    splitOrmChannels: false,
    resolution: state.resolution,
    depthScale: state.depthScale,
    thickness: state.thickness,
    normalStrength: state.normalStrength,
    roughness: state.roughness,
    metallic: state.metallic,
    segmentBackground: state.segmentBackground,
    bgThreshold: state.bgThreshold,
    invertDepth: state.invertDepth,
    backImage: state.backImage || undefined,
    xlAccelerator: activeXl,
  });
  state.buildMs = performance.now() - t0;
  applyAssetToStudio(asset, activeXl);
}

async function decodeImgElement(url) {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  img.src = url;
  await img.decode();
  return img;
}

async function loadImageUrl(url, displayName = 'Hero Sprite', opts = {}) {
  const img = await decodeImgElement(url);
  clearParetoHighlight();
  state.name = displayName;
  state.sourceImage = imageSourceToRGBA(img, 512);
  if (opts.backUrl) {
    try {
      const bImg = await decodeImgElement(opts.backUrl);
      state.backImage = imageSourceToRGBA(bImg, 512);
    } catch {
      state.backImage = null;
    }
  } else if (opts.clearBack !== false) {
    state.backImage = null;
  }
  if (opts.presetId !== undefined) state.preset = opts.presetId;
  if (opts.skeletonType) state.skeletonType = opts.skeletonType;
  if (opts.applyHeroDefaults) {
    state.mode = initMode || 'extrude';
    state.resolution = state.mode === 'holostack' ? 88 : 72;
    state.depthScale = 0.36;
    state.thickness = 0.12;
    state.normalStrength = state.mode === 'holostack' ? 1.8 : 2.6;
    state.roughness = state.mode === 'holostack' ? 0.48 : 0.42;
    state.metallic = 0.24;
    state.bgThreshold = 28;
    state.segmentBackground = true;
    syncSlidersToState();
  } else if (opts.applyRigDefaults) {
    state.mode = initMode || 'articulated';
    state.resolution = opts.resolution ?? 72;
    state.normalStrength = 2.6;
    state.roughness = 0.44;
    state.metallic = 0.32;
    state.bgThreshold = 34;
    state.segmentBackground = true;
    syncSlidersToState();
  }
  rebuildAsset();
  return state.asset;
}

function loadPreset(presetId, applySuggestedMode = true) {
  const rigPreset = FEATURED_RIG_PRESETS[presetId];
  if (rigPreset) {
    state.skeletonType = rigPreset.skeletonType;
    const selSk = el('selSkeleton');
    if (selSk) selSk.value = rigPreset.skeletonType;
    loadImageUrl(rigPreset.front, rigPreset.name, {
      presetId,
      backUrl: rigPreset.back || undefined,
      skeletonType: rigPreset.skeletonType,
      resolution: rigPreset.res,
      applyRigDefaults: applySuggestedMode,
    }).catch((err) => {
      showToast(`${rigPreset.name} load failed: ${err.message}`);
      if (presetId !== 'vanguard-sentinel') loadPreset('vanguard-sentinel', true);
      else loadPreset('astral-ronin', true);
    });
    return;
  }
  if (presetId === 'astral-ronin') {
    loadImageUrl('./assets/hero-astral-ronin.png', 'Astral Ronin', {
      presetId: 'astral-ronin',
      applyHeroDefaults: applySuggestedMode,
    }).catch((err) => {
      showToast(`Sprite failed: ${err.message}`);
      loadPreset('neon-crest', true);
    });
    return;
  }
  clearParetoHighlight();
  const img = createPresetImage(presetId, 160);
  state.preset = presetId;
  state.name = img.name;
  state.sourceImage = { width: img.width, height: img.height, data: img.data };
  state.backImage = null;
  if (applySuggestedMode) {
    if (img.suggestedMode) state.mode = img.suggestedMode;
    state.segmentBackground = img.defaultSegmentBackground !== false;
    syncSlidersToState();
  }
  rebuildAsset();
}

function isSupportedImageFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith('image/')) return true;
  if (!file.type && IMAGE_EXT_RE.test(file.name || '')) return true;
  return false;
}

function isGlbFile(file) {
  return Boolean(file && GLB_EXT_RE.test(file.name || ''));
}

async function decodeRawImageBytesToTextures(rawImages) {
  if (!rawImages?.albedo?.bytes?.length) return null;
  const decodeBlob = async (entry) => {
    if (!entry?.bytes?.length) return null;
    const blob = new Blob([entry.bytes], { type: entry.mimeType || 'image/png' });
    const url = URL.createObjectURL(blob);
    try {
      const im = await decodeImgElement(url);
      return imageSourceToRGBA(im, 512);
    } finally {
      URL.revokeObjectURL(url);
    }
  };
  const alb = await decodeBlob(rawImages.albedo);
  if (!alb) return null;
  const nrm = await decodeBlob(rawImages.normal);
  const orm = await decodeBlob(rawImages.orm);
  const base = makeNeutralTextureBundle(alb.width, alb.height);
  base.albedo = alb.data;
  if (nrm && nrm.width === alb.width && nrm.height === alb.height) base.normal = nrm.data;
  if (orm && orm.width === alb.width && orm.height === alb.height) base.orm = orm.data;
  return base;
}

async function loadImageFromFile(file) {
  if (isGlbFile(file)) {
    try {
      const buf = await file.arrayBuffer();
      const glbBytes = new Uint8Array(buf);
      const modelName = (file.name || '').replace(/\.[^.]+$/, '') || 'Imported GLB';
      const activeXl = state.xlEnabled ? state.xlAccelerator : null;
      const t0 = performance.now();
      const asset = adaptModelToVaektorRig(glbBytes, { name: modelName, xlAccelerator: activeXl });
      asset.textures = await decodeRawImageBytesToTextures(asset.rawImages);
      state.buildMs = performance.now() - t0;
      state.sourceImage = null;
      state.backImage = null;
      state.preset = '';
      state.name = modelName;
      state.mode = 'articulated';
      applyAssetToStudio(asset, activeXl);
      showToast(`Loaded GLB RigMesh → ${modelName} (${asset.rig.boneCount} bones)`);
    } catch (err) {
      showToast(`GLB failed: ${err.message}`);
    }
    return;
  }
  if (!isSupportedImageFile(file)) {
    showToast('Please select an image or .glb file');
    return;
  }
  const url = URL.createObjectURL(file);
  try {
    const heroName = (file.name || '').replace(/\.[^.]+$/, '') || 'Custom Hero';
    await loadImageUrl(url, heroName, { presetId: '', clearBack: false });
    showToast(state.playMode ? `Hero swapped → ${heroName}!` : `Loaded ${heroName}`);
  } catch (err) {
    showToast(`Failed: ${err.message}`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function loadBackViewFromFile(file) {
  if (!isSupportedImageFile(file)) {
    showToast('Please select an image for the back view');
    return;
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await decodeImgElement(url);
    state.backImage = imageSourceToRGBA(img, 512);
    if (state.mode !== 'articulated') state.mode = 'articulated';
    rebuildAsset();
    showToast(`Back view loaded (${state.backImage.width}×${state.backImage.height})`);
  } catch (err) {
    showToast(`Back view failed: ${err.message}`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function setPlayMode(on) {
  unlockAudio();
  state.playMode = Boolean(on);
  document.body.classList.toggle('play-mode', state.playMode);
  if (state.playMode) {
    if (!state.arena && state.asset) {
      state.arena = createArenaSession(state.asset, { floorY: FLOOR_Y, arenaRadius: ARENA_RADIUS, droneCount: 6 });
    }
    cam.resetDrag();
    showToast(`Arena Live — Playing as ${state.name}!`);
  } else {
    const v = getDefaultView();
    cam.setView(v.yaw, v.pitch, v.dist, v.target);
    cam.resetDrag();
    showToast('Studio Mode');
  }
  syncActiveButtons();
}
el('playModeBtn').addEventListener('click', () => setPlayMode(!state.playMode));

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function scheduleRebuild() {
  clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(rebuildAsset, 45);
}

function bindSlider(id, valId, key, fmt = (v) => String(v)) {
  const input = el(id);
  const valEl = el(valId);
  input.addEventListener('input', () => {
    const v = Number(input.value);
    state[key] = v;
    valEl.textContent = fmt(v);
    if (key === 'resolution' || key === 'bgThreshold') clearParetoHighlight();
    scheduleRebuild();
  });
}
bindSlider('rngRes', 'valRes', 'resolution', String);
bindSlider('rngDepth', 'valDepth', 'depthScale', (v) => v.toFixed(2));
bindSlider('rngThick', 'valThick', 'thickness', (v) => v.toFixed(2));
bindSlider('rngNrm', 'valNrm', 'normalStrength', (v) => v.toFixed(1));
bindSlider('rngRough', 'valRough', 'roughness', (v) => v.toFixed(2));
bindSlider('rngMetal', 'valMetal', 'metallic', (v) => v.toFixed(2));
bindSlider('rngBg', 'valBg', 'bgThreshold', String);

function bindToggle(chkId, lblId, key, rebuild = true) {
  const chk = el(chkId);
  const lbl = el(lblId);
  chk.addEventListener('change', () => {
    state[key] = chk.checked;
    lbl.classList.toggle('on', chk.checked);
    if (key === 'segmentBackground' || key === 'invertDepth') clearParetoHighlight();
    if (key === 'wireframe') syncActiveButtons();
    if (rebuild) rebuildAsset();
  });
}
bindToggle('chkBg', 'lblBg', 'segmentBackground', true);
bindToggle('chkInv', 'lblInv', 'invertDepth', true);
bindToggle('chkSpin', 'lblSpin', 'autoSpin', false);
bindToggle('chkWire', 'lblWire', 'wireframe', false);
el('chkXl')?.addEventListener('change', (e) => {
  state.xlEnabled = Boolean(e.target.checked);
  syncActiveButtons();
  rebuildAsset();
  showToast(state.xlEnabled && state.xlAccelerator ? 'XL WASM32 SIMD128 ON' : 'Zero-GC JS Fallback ON');
});

function toggleWireframe() {
  state.wireframe = !state.wireframe;
  syncActiveButtons();
  showToast(state.wireframe ? 'Wireframe ON' : 'Wireframe OFF');
}
el('wireBtn').addEventListener('click', toggleWireframe);

function resetCamera() {
  const v = getDefaultView();
  cam.setView(v.yaw, v.pitch, v.dist, v.target);
  cam.resetDrag();
  state.spinAngle = 0;
  showToast('Camera reset');
}
el('resetBtn').addEventListener('click', resetCamera);
canvas.addEventListener('dblclick', () => { if (!state.playMode) resetCamera(); });
canvas.addEventListener('pointerdown', () => {
  unlockAudio();
  if (state.playMode) queuedSlash = true;
});

document.querySelectorAll('#presetBtns .pill').forEach((btn) => {
  btn.addEventListener('click', () => loadPreset(btn.dataset.preset, true));
});
document.querySelectorAll('#modeBtns .pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    clearParetoHighlight();
    state.mode = btn.dataset.mode;
    rebuildAsset();
  });
});
document.querySelectorAll('#gradeBtns .pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.grade = btn.dataset.grade;
    syncActiveButtons();
  });
});
document.querySelectorAll('#rigClipBtns .pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.rigClip = btn.dataset.clip;
    syncActiveButtons();
  });
});
el('rngExplode')?.addEventListener('input', (e) => {
  state.partExplode = Number(e.target.value);
  const lbl = el('valExplode');
  if (lbl) lbl.textContent = state.partExplode.toFixed(2);
  if (!state.playMode && !cam.userDragged) {
    const v = getDefaultView(isCompact(), state.partExplode);
    cam.setView(v.yaw, v.pitch, v.dist, v.target);
  }
});
el('chkXray')?.addEventListener('change', (e) => {
  state.rigXray = Boolean(e.target.checked);
  syncActiveButtons();
});
el('selSkeleton')?.addEventListener('change', (e) => {
  state.skeletonType = e.target.value || 'auto';
  rebuildAsset();
});
el('backFileInput')?.addEventListener('change', (e) => {
  if (e.target.files?.[0]) loadBackViewFromFile(e.target.files[0]);
  e.target.value = '';
});
el('clearBackBtn')?.addEventListener('click', () => {
  state.backImage = null;
  rebuildAsset();
  showToast('Back view cleared');
});

// Touch Arena controls
document.querySelectorAll('#arenaTouch .pad-btn').forEach((btn) => {
  const d = btn.dataset.dir;
  const set = (v) => { touchDirs[d] = v; };
  btn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); unlockAudio(); set(true); });
  btn.addEventListener('pointerup', () => set(false));
  btn.addEventListener('pointercancel', () => set(false));
  btn.addEventListener('pointerleave', () => set(false));
});
el('touchJump')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); unlockAudio(); queuedJump = true; });
el('touchDash')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); unlockAudio(); queuedDash = true; });
el('touchSlash')?.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); unlockAudio(); queuedSlash = true; });

// Keyboard activation for drop-zone
const dropZone = el('dropZone');
dropZone?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    el('fileInput').click();
  }
});

// File upload, drag & drop, clipboard paste (works in BOTH Studio & Play Mode!)
el('fileInput').addEventListener('change', (e) => {
  if (e.target.files?.[0]) loadImageFromFile(e.target.files[0]);
  e.target.value = '';
});

const dragOverlay = el('dragOverlay');
let dragDepth = 0;
window.addEventListener('dragenter', (e) => {
  if (!e.dataTransfer?.types?.includes('Files')) return;
  e.preventDefault();
  dragDepth++;
  dragOverlay.classList.add('show');
});
window.addEventListener('dragover', (e) => {
  if (e.dataTransfer?.types?.includes('Files')) e.preventDefault();
});
window.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dragOverlay.classList.remove('show');
});
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  dragOverlay.classList.remove('show');
  const f = e.dataTransfer?.files?.[0];
  if (f) loadImageFromFile(f);
});
window.addEventListener('paste', (e) => {
  const items = e.clipboardData?.items;
  if (!items) return;
  for (const it of items) {
    if (it.type.startsWith('image/')) {
      const f = it.getAsFile();
      if (f) { loadImageFromFile(f); break; }
    }
  }
});

// Exports via DIP exporter registry
el('btnDlHtml').addEventListener('click', () => {
  if (!state.asset) return;
  const html = exportAsset(state.asset, 'html');
  downloadBlob(new Blob([html], { type: 'text/html' }), `${state.asset.slug}-vaektor.html`);
  showToast('Downloaded standalone .HTML');
});
el('btnDlGlb').addEventListener('click', () => {
  if (!state.asset) return;
  const glb = exportAsset(state.asset, 'glb', {
    name: state.asset.name,
    metallic: state.metallic,
    roughness: state.roughness,
  });
  downloadBlob(new Blob([glb], { type: 'model/gltf-binary' }), `${state.asset.slug}.glb`);
  showToast(`Downloaded ${glb.byteLength.toLocaleString()} B .GLB`);
});
el('btnDlObj').addEventListener('click', () => {
  if (!state.asset) return;
  const obj = exportAsset(state.asset, 'obj');
  downloadBlob(new Blob([obj], { type: 'text/plain' }), `${state.asset.slug}.obj`);
  showToast('Downloaded .OBJ');
});

function selectModalCode() {
  const pre = el('modalCode');
  const range = document.createRange();
  range.selectNodeContents(pre);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
}

function legacyCopyText(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}

const codeModal = el('codeModal');
function getModalTitle(format) {
  if (format === 'three-js') {
    return isRigActive()
      ? 'THREE.JS SKINNEDMESH · toThreeSkinnedMesh()'
      : 'THREE.JS HOLOSTACK-3D · toThreeHoloStack()';
  }
  return 'VÆKTOR ESM SNIPPET · imgToVaektor()';
}
function openCodeModal(format = 'esm') {
  if (!state.asset) return;
  el('modalTitle').textContent = getModalTitle(format);
  el('modalCode').textContent = exportAsset(state.asset, format);
  codeModal.classList.add('open');
  el('modalCopyBtn').focus();
}
function closeCodeModal() { codeModal.classList.remove('open'); }

let activeModalFormat = 'esm';
async function copyCode(format = activeModalFormat) {
  if (!state.asset) return;
  activeModalFormat = format;
  const code = exportAsset(state.asset, format);
  const label = format === 'three-js'
    ? (isRigActive() ? 'Copied Three.js SkinnedMesh snippet' : 'Copied Three.js HoloStack-3D snippet')
    : 'Copied VÆKTOR ESM code';
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(code);
      showToast(label);
      return;
    }
    throw new Error('Clipboard API unavailable');
  } catch {
    if (legacyCopyText(code)) {
      showToast(label);
      return;
    }
    el('modalTitle').textContent = getModalTitle(format);
    el('modalCode').textContent = code;
    codeModal.classList.add('open');
    selectModalCode();
    showToast('Select & press Ctrl+C to copy');
  }
}
el('btnCopyCode').addEventListener('click', () => copyCode('esm'));
el('btnCopyThree')?.addEventListener('click', () => copyCode('three-js'));
el('modalCopyBtn').addEventListener('click', () => copyCode(activeModalFormat));
el('codeModalBtn').addEventListener('click', () => { activeModalFormat = 'esm'; openCodeModal('esm'); });
el('modalCloseBtn').addEventListener('click', closeCodeModal);
codeModal.addEventListener('click', (e) => {
  if (e.target === codeModal) closeCodeModal();
});

function applyPareto(profile = 'knee') {
  if (!state.sourceImage) return null;
  const res = computeParetoFrontier(state.sourceImage, {
    segmentBackground: state.segmentBackground,
    bgThreshold: state.bgThreshold,
    invertDepth: state.invertDepth,
    xlAccelerator: state.xlEnabled ? state.xlAccelerator : null,
  });
  const pick = res.picks[profile] ?? res.picks.knee ?? res.frontier[0];
  if (!pick) return null;
  state.mode = pick.mode;
  state.resolution = pick.resolution;
  el('rngRes').value = String(pick.resolution);
  el('valRes').textContent = String(pick.resolution);
  document.querySelectorAll('#paretoBtns .pill').forEach((b) => {
    b.classList.toggle('active', b.dataset.pareto === profile);
  });
  el('paretoInfo').textContent = `${res.frontier.length}/${res.evaluatedCount} · ${res.elapsedMs}ms`;
  rebuildAsset();
  showToast(`${pick.id} · ${pick.triangles.toLocaleString()} tris · F=${pick.fidelity}`);
  return { profile, pick, frontierCount: res.frontier.length, evaluatedCount: res.evaluatedCount };
}
document.querySelectorAll('#paretoBtns .pill').forEach((btn) => {
  btn.addEventListener('click', () => applyPareto(btn.dataset.pareto));
});

// HUD / Panel controls
const panel = el('studioPanel');
const panelToggleBtn = el('panelToggleBtn');
function setPanelHidden(hidden) {
  panel.classList.toggle('hidden', hidden);
  panelToggleBtn.setAttribute('aria-expanded', String(!hidden));
}
if (isCompact()) setPanelHidden(true);
panelToggleBtn.addEventListener('click', () => {
  if (state.playMode) { setPlayMode(false); setPanelHidden(false); return; }
  setPanelHidden(!panel.classList.contains('hidden'));
});
el('eyeBtn').addEventListener('click', () => document.body.classList.add('hud-hidden'));
el('eyeRestoreBtn').addEventListener('click', () => document.body.classList.remove('hud-hidden'));

// Reframe on resize transitions
let lastCompact = isCompact();
window.addEventListener('resize', () => {
  const nowCompact = isCompact();
  if (nowCompact !== lastCompact) {
    lastCompact = nowCompact;
    if (nowCompact) setPanelHidden(true);
  }
  if (!state.playMode && !cam.userDragged) {
    const v = getDefaultView(nowCompact);
    cam.setView(v.yaw, v.pitch, v.dist, v.target);
  }
});

// Keyboard shortcuts + live Arena controls
window.addEventListener('keydown', (e) => {
  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  keys.add(k);
  if (e.key === 'Escape') {
    if (codeModal.classList.contains('open')) closeCodeModal();
    else if (document.body.classList.contains('hud-hidden')) document.body.classList.remove('hud-hidden');
    else if (state.playMode) setPlayMode(false);
    return;
  }
  if (codeModal.classList.contains('open')) return;
  if (k === 'p') {
    setPlayMode(!state.playMode);
    return;
  }
  if (state.playMode) {
    unlockAudio();
    if (e.key === ' ') { e.preventDefault(); queuedJump = true; }
    else if (k === 'shift') queuedDash = true;
    else if (k === 'j' || k === 'k') queuedSlash = true;
    else if (k === 'h') document.body.classList.toggle('hud-hidden');
    else if (k === 'w' || k === 'a' || k === 's' || k === 'd' || e.key.startsWith('Arrow')) e.preventDefault();
    return;
  }
  if (e.key === ' ') {
    e.preventDefault();
    state.autoSpin = !state.autoSpin;
    syncActiveButtons();
    showToast(state.autoSpin ? 'Turntable spin ON' : 'Turntable spin PAUSED');
  } else if (k === 'r') {
    resetCamera();
  } else if (k === 'w') {
    toggleWireframe();
  } else if (k === 'h') {
    document.body.classList.toggle('hud-hidden');
  } else if (k === 'c') {
    openCodeModal();
  } else if (k >= '1' && k <= '8') {
    const mode = IMG_TO_VAEKTOR_MODES[Number(k) - 1];
    if (mode) {
      clearParetoHighlight();
      state.mode = mode;
      rebuildAsset();
      showToast(`Mode: ${mode}`);
    }
  }
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.key.toLowerCase());
});

// Helper: write colored instanced mesh slot (qx, qy, qz, qw, tx, ty, tz, scale, r, g, b, emissive)
function writeInst(buf, idx, yaw, tx, ty, tz, scale, r, g, b, em = 0.0, pitch = 0) {
  const o = idx * 12;
  const hy = yaw * 0.5, hp = pitch * 0.5;
  const cy = Math.cos(hy), sy = Math.sin(hy), cp = Math.cos(hp), sp = Math.sin(hp);
  buf[o] = cy * sp;
  buf[o + 1] = sy * cp;
  buf[o + 2] = -sy * sp;
  buf[o + 3] = cy * cp;
  buf[o + 4] = tx;
  buf[o + 5] = ty;
  buf[o + 6] = tz;
  buf[o + 7] = scale;
  buf[o + 8] = r;
  buf[o + 9] = g;
  buf[o + 10] = b;
  buf[o + 11] = em;
}

function drawArenaVisuals(snap, t) {
  const dd = fx.droneData;
  const rd = fx.ringData;
  let dCount = 0;
  let rCount = 0;

  for (const d of snap.drones) {
    if (!d.alive) continue;
    const fl = d.hitFlash;
    writeInst(dd, dCount++, d.yaw, d.pos[0], d.pos[1], d.pos[2], 0.88 + fl * 0.16,
      0.16 + fl * 0.84, 0.82 - fl * 0.45, 1.0 - fl * 0.8, 0.8 + fl * 2.5, Math.sin(t * 2.5 + d.phase) * 0.25);
    writeInst(rd, rCount++, -d.yaw * 1.3, d.pos[0], d.pos[1], d.pos[2], 0.96 + fl * 0.2,
      1.0, 0.36 + fl * 0.6, 0.08 + fl * 0.4, 1.1 + fl * 2.5, Math.PI * 0.5 + Math.sin(t * 3 + d.phase) * 0.25);
  }
  // 8 perimeter beacon rings around arena
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const bx = Math.cos(ang) * ARENA_RADIUS;
    const bz = Math.sin(ang) * ARENA_RADIUS;
    writeInst(rd, rCount++, ang + t * 0.4, bx, FLOOR_Y + 0.18, bz, 0.52,
      1.0, 0.34, 0.06, 0.9, 0);
  }

  fx.drones.setPointLight([snap.actorPos[0], FLOOR_Y + 2.2, snap.actorPos[2]], [2.2, 1.2, 0.6]);
  fx.drones.setPointLight2([-4, 2.8, -4], [0.4, 1.1, 1.8]);
  fx.rings.setPointLight([snap.actorPos[0], FLOOR_Y + 2.2, snap.actorPos[2]], [2.2, 1.2, 0.6]);
  fx.drones.upload(dCount, dd);
  fx.rings.upload(rCount, rd);
  fx.drones.draw(dCount, cam, t);
  fx.rings.draw(rCount, cam, t);

  // Dynamic line batch: arena ring + plasma slash arc + spark streaks
  fx.lines.clear();
  const segs = 48;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const glow = 0.5 + 0.5 * Math.sin(t * 3 + i * 0.5);
    fx.lines.seg(
      Math.cos(a0) * ARENA_RADIUS, FLOOR_Y + 0.05, Math.sin(a0) * ARENA_RADIUS,
      Math.cos(a1) * ARENA_RADIUS, FLOOR_Y + 0.05, Math.sin(a1) * ARENA_RADIUS,
      1.0, 0.32 + glow * 0.3, 0.08, 0.68,
    );
  }

  if (snap.slashArc?.active) {
    const arc = snap.slashArc;
    const rOuter = arc.comboStep === 3 ? 2.65 : 2.15;
    const rInner = rOuter * 0.52;
    const dirS = arc.comboStep === 2 ? -1 : 1;
    const steps = 16;
    const baseYaw = arc.yaw;
    for (let i = 0; i < steps; i++) {
      const f0 = i / steps;
      const f1 = (i + 1) / steps;
      const ang0 = baseYaw + ((f0 - 0.5) * 2.15 * dirS);
      const ang1 = baseYaw + ((f1 - 0.5) * 2.15 * dirS);
      const h0 = arc.origin[1] + Math.sin(f0 * Math.PI) * 0.32 * dirS;
      const h1 = arc.origin[1] + Math.sin(f1 * Math.PI) * 0.32 * dirS;
      const a = 0.92 * Math.sin(arc.progress * Math.PI);
      const isCyan = (arc.comboStep === 2);
      const cr = isCyan ? 0.16 : 1.0;
      const cg = isCyan ? 0.92 : 0.42;
      const cb = isCyan ? 1.0 : 0.08;
      const x0 = snap.actorPos[0] + Math.sin(ang0) * rOuter;
      const z0 = snap.actorPos[2] + Math.cos(ang0) * rOuter;
      const x1 = snap.actorPos[0] + Math.sin(ang1) * rOuter;
      const z1 = snap.actorPos[2] + Math.cos(ang1) * rOuter;
      fx.lines.seg(x0, h0, z0, x1, h1, z1, cr, cg, cb, a);
      fx.lines.seg(
        snap.actorPos[0] + Math.sin(ang0) * rInner, h0, snap.actorPos[2] + Math.cos(ang0) * rInner,
        snap.actorPos[0] + Math.sin(ang1) * rInner, h1, snap.actorPos[2] + Math.cos(ang1) * rInner,
        1.0, 0.95, 0.85, a * 0.85,
      );
    }
  }

  for (const s of snap.sparks) {
    const a = Math.max(0, Math.min(1, s.life / s.maxLife));
    fx.lines.seg(
      s.pos[0], s.pos[1], s.pos[2],
      s.pos[0] - s.vel[0] * 0.045, s.pos[1] - s.vel[1] * 0.045, s.pos[2] - s.vel[2] * 0.045,
      s.color[0], s.color[1], s.color[2], a,
    );
  }
  fx.lines.draw(cam, true);
}

// Initial preset load
syncSlidersToState();
loadPreset(initPreset, !initMode);
if (initPlay) setPlayMode(true);

// Render loop (Raw WebGL2 HDR + Studio Turntable OR Live SE(3) Arena)
let lastNow = performance.now();
let fpsFrames = 0;
let fpsAccum = 0;
let lastGlErr = 0;
let lastArenaSnap = null;

function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - lastNow) * 0.001));
  lastNow = now;
  fpsFrames++;
  fpsAccum += dt;
  if (fpsAccum >= 0.45) {
    el('stFps').textContent = String(Math.round(fpsFrames / fpsAccum));
    fpsFrames = 0;
    fpsAccum = 0;
  }

  if (!isContextLost()) {
    const aspect = resize();
    const t = now * 0.001;
    let heroPose = null;
    let heroScale = [1, 1, 1];
    let heroEmissive = [0, 0, 0];

    if (state.playMode && state.arena) {
      let mx = 0, mz = 0;
      if (keys.has('a') || keys.has('arrowleft') || touchDirs.left) mx -= 1;
      if (keys.has('d') || keys.has('arrowright') || touchDirs.right) mx += 1;
      if (keys.has('w') || keys.has('arrowup') || touchDirs.up) mz -= 1;
      if (keys.has('s') || keys.has('arrowdown') || touchDirs.down) mz += 1;
      const snap = state.arena.step(dt, {
        moveX: mx,
        moveZ: mz,
        jump: queuedJump,
        dash: queuedDash,
        slash: queuedSlash,
      });
      queuedJump = false;
      queuedDash = false;
      queuedSlash = false;
      lastArenaSnap = snap;
      for (const ev of snap.events) playSfx(ev);

      el('arWave').textContent = String(snap.wave);
      el('arKills').textContent = String(snap.kills);
      el('arScore').textContent = snap.score.toLocaleString();
      el('arCombo').textContent = `${snap.combo}×`;
      el('arStyle').textContent = snap.styleRank;

      const shakeX = snap.shake > 0 ? Math.sin(t * 70) * 0.14 * snap.shake : 0;
      const shakeY = snap.shake > 0 ? Math.cos(t * 83) * 0.12 * snap.shake : 0;
      cam.setView(
        0.04,
        0.34,
        isCompact() ? 8.8 : 7.2,
        [snap.actorPos[0] * 0.72 + shakeX, FLOOR_Y + 1.05 + shakeY, snap.actorPos[2] * 0.72],
      );
      cam.update(aspect, dt);
      heroPose = snap.actorPose;
      heroScale = snap.actorScale;
      if (snap.dashing) heroEmissive = [0.012, 0.055, 0.075];
      else if (snap.slashArc?.active) heroEmissive = [0.028, 0.010, 0.003];
    } else {
      cam.update(aspect, dt);
      if (state.autoSpin && !cam.userDragged) state.spinAngle += dt * 0.34;
      else if (state.autoSpin) state.spinAngle += dt * 0.16;
      const halfY = Math.sin(state.spinAngle) * 0.32;
      heroPose = [Math.cos(halfY * 0.5), 0, Math.sin(halfY * 0.5), 0, 0, 0.04 + Math.sin(t * 1.4) * 0.025, 0];
    }

    fx.post.begin(canvas.width, canvas.height);
    fx.backdrop.draw(t);
    fx.floor.draw(
      cam,
      [2.6, 2.2, 3.0], [1.0, 0.42, 0.16],
      [-2.6, 1.4, -2.2], [0.16, 0.72, 1.0],
    );
    let activeRigPose = null;
    if (state.skinnedGpu && isRigActive()) {
      const clipName = (state.playMode && lastArenaSnap?.actorRigClip)
        ? lastArenaSnap.actorRigClip
        : state.rigClip;
      const clipTime = (state.playMode && Number.isFinite(lastArenaSnap?.actorRigTime))
        ? lastArenaSnap.actorRigTime
        : t;
      activeRigPose = sampleArticulatedPose(state.asset.rig, clipName, clipTime);
    }
    if (state.playMode && lastArenaSnap) {
      drawArenaVisuals(lastArenaSnap, t);
      if (state.texBundle && (state.skinnedGpu || state.meshGpu)) {
        for (const af of lastArenaSnap.afterimages) {
          const k = af.life / af.maxLife;
          const afOpts = {
            pose: af.pose,
            scale: af.scale,
            tint: [0.2, 0.9, 1.0],
            emissive: [0.08 * k, 0.45 * k, 0.65 * k],
            normalScale: 0.4,
            wireframe: state.wireframe,
            partExplode: state.partExplode,
          };
          if (state.skinnedGpu && activeRigPose) {
            state.skinnedGpu.draw(cam, activeRigPose.skinDualQuats, state.texBundle, afOpts);
          } else if (state.meshGpu) {
            state.meshGpu.draw(cam, state.texBundle, afOpts);
          }
        }
      }
    }
    if (state.meshGpu && state.texBundle && heroPose) {
      const common = {
        pose: heroPose,
        scale: heroScale,
        normalScale: state.mode === 'holostack'
          ? Math.min(1.05, Math.max(0.15, state.normalStrength * 0.35))
          : Math.max(0.2, state.normalStrength * 0.48),
        keyPos: [3.2, 3.6, 4.4],
        keyCol: [2.1, 1.85, 1.6],
        fillPos: [-3.8, 1.8, -2.6],
        fillCol: [0.42, 0.96, 1.48],
        rimCol: [0.85, 0.28, 0.12],
        emissive: heroEmissive,
        wireframe: state.wireframe,
        doubleSided: true,
        partExplode: state.partExplode,
      };
      if (state.skinnedGpu && activeRigPose) {
        state.skinnedGpu.draw(cam, activeRigPose.skinDualQuats, state.texBundle, common);
      } else {
        state.meshGpu.draw(cam, state.texBundle, common);
      }
    }
    // Optional Skeleton X-Ray bone overlay using fx.lines
    if (state.rigXray && activeRigPose && state.asset?.rig) {
      const bp = activeRigPose.bonePositions;
      const parents = state.asset.rig.parents ?? state.asset.rig.skeleton.parents;
      const qw = heroPose[0], qx = heroPose[1], qy = heroPose[2], qz = heroPose[3];
      const rpx = heroPose[4], rpy = heroPose[5], rpz = heroPose[6];
      const xf = (x, y, z) => {
        const sx = x * heroScale[0], sy = y * heroScale[1], sz = z * heroScale[2];
        const tx = 2 * (qy * sz - qz * sy);
        const ty = 2 * (qz * sx - qx * sz);
        const tz = 2 * (qx * sy - qy * sx);
        return [
          sx + qw * tx + (qy * tz - qz * ty) + rpx,
          sy + qw * ty + (qz * tx - qx * tz) + rpy,
          sz + qw * tz + (qx * ty - qy * tx) + rpz,
        ];
      };
      fx.lines.clear();
      for (let i = 0; i < parents.length; i++) {
        const p = parents[i];
        const b = xf(bp[i * 3], bp[i * 3 + 1], bp[i * 3 + 2]);
        if (p >= 0) {
          const a = xf(bp[p * 3], bp[p * 3 + 1], bp[p * 3 + 2]);
          fx.lines.seg(a[0], a[1], a[2], b[0], b[1], b[2], 0.16, 0.94, 1.0, 0.95);
        }
        const jr = 0.025;
        fx.lines.seg(b[0] - jr, b[1], b[2], b[0] + jr, b[1], b[2], 0.88, 0.98, 1.0, 1.0);
        fx.lines.seg(b[0], b[1] - jr, b[2], b[0], b[1] + jr, b[2], 0.88, 0.98, 1.0, 1.0);
        fx.lines.seg(b[0], b[1], b[2] - jr, b[0], b[1], b[2] + jr, 0.88, 0.98, 1.0, 1.0);
      }
      gl.disable(gl.DEPTH_TEST);
      fx.lines.draw(cam, false);
      gl.enable(gl.DEPTH_TEST);
    }
    fx.post.end({ grade: state.grade });
    lastGlErr = gl.getError();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Non-blocking boot loader for 6.3 KB 0-import XL WASM32 SIMD128 HoloStack-3D accelerator
loadHoloStackXl('./vaektor-xl-holostack.wasm')
  .then((xl) => {
    state.xlAccelerator = xl;
    syncActiveButtons();
    if (state.sourceImage && state.xlEnabled) rebuildAsset();
  })
  .catch(() => {
    state.xlAccelerator = null;
    syncActiveButtons();
  });

const CITADEL_STORAGE_KEY = 'vaektor_studio_citadel_char_v1';

function rgbaToPngDataUrl(rgba, maxDim = 384) {
  if (!rgba?.data || !rgba.width || !rgba.height) return null;
  const src = document.createElement('canvas');
  src.width = rgba.width;
  src.height = rgba.height;
  const sctx = src.getContext('2d');
  const id = sctx.createImageData(rgba.width, rgba.height);
  id.data.set(rgba.data);
  sctx.putImageData(id, 0, 0);
  const longest = Math.max(rgba.width, rgba.height);
  if (longest <= maxDim) return src.toDataURL('image/png');
  const scale = maxDim / longest;
  const dst = document.createElement('canvas');
  dst.width = Math.max(1, Math.round(rgba.width * scale));
  dst.height = Math.max(1, Math.round(rgba.height * scale));
  const dctx = dst.getContext('2d');
  dctx.drawImage(src, 0, 0, dst.width, dst.height);
  return dst.toDataURL('image/png');
}

function sendToCitadelArena(navigate = true) {
  const src = state.sourceImage;
  if (!src) {
    if (navigate) window.location.href = './rigmesh-arena.html';
    return { ok: false, reason: 'no-source-image' };
  }
  const frontDataUrl = rgbaToPngDataUrl(src, 384);
  const backDataUrl = state.backImage ? rgbaToPngDataUrl(state.backImage, 384) : null;
  const payload = {
    name: state.name || 'Studio Hero',
    skeletonType: state.asset?.mesh?.rigMeta?.skeletonType || state.skeletonType || 'auto',
    resolution: Math.min(76, state.resolution),
    roughness: state.roughness,
    metallic: state.metallic,
    bgThreshold: state.bgThreshold,
    segmentBackground: state.segmentBackground,
    frontDataUrl,
    backDataUrl,
  };
  try {
    sessionStorage.setItem(CITADEL_STORAGE_KEY, JSON.stringify(payload));
  } catch (err) {
    showToast(`Bridge storage full: ${err.message}`);
    return { ok: false, reason: err.message };
  }
  if (navigate) window.location.href = './rigmesh-arena.html?custom=1';
  return { ok: true, key: CITADEL_STORAGE_KEY, name: payload.name, skeletonType: payload.skeletonType };
}

el('btnSendToArena')?.addEventListener('click', () => sendToCitadelArena(true));

// QA & automation surface
window.__imgToVaektor = {
  loadImageUrl,
  setPreset: (id, applyMode = true) => loadPreset(id, applyMode),
  setMode: (mode) => { clearParetoHighlight(); state.mode = mode; rebuildAsset(); },
  setRigClip: (clip) => { state.rigClip = clip; syncActiveButtons(); },
  setRigXray: (on) => { state.rigXray = Boolean(on); syncActiveButtons(); },
  setPartExplode: (amt) => {
    state.partExplode = Number(amt) || 0;
    syncSlidersToState();
    if (!state.playMode && !cam.userDragged) {
      const v = getDefaultView(isCompact(), state.partExplode);
      cam.setView(v.yaw, v.pitch, v.dist, v.target);
    }
  },
  setXlEnabled: (on) => { state.xlEnabled = Boolean(on); syncActiveButtons(); rebuildAsset(); },
  setGrade: (grade) => { state.grade = grade; syncActiveButtons(); },
  setWireframe: (on) => { state.wireframe = Boolean(on); syncActiveButtons(); },
  setPlayMode,
  sendToCitadelArena,
  triggerSlash: () => { queuedSlash = true; },
  triggerDash: () => { queuedDash = true; },
  triggerJump: () => { queuedJump = true; },
  resetCamera,
  applyPareto,
  getArenaState: () => lastArenaSnap ? {
    score: lastArenaSnap.score,
    combo: lastArenaSnap.combo,
    styleRank: lastArenaSnap.styleRank,
    wave: lastArenaSnap.wave,
    kills: lastArenaSnap.kills,
    dashing: lastArenaSnap.dashing,
    slashActive: lastArenaSnap.slashArc.active,
    actorRigClip: lastArenaSnap.actorRigClip,
    actorPos: lastArenaSnap.actorPos.slice(),
    aliveDrones: lastArenaSnap.drones.filter((d) => d.alive).length,
  } : null,
  getStats: () => ({
    name: state.asset?.name,
    preset: state.preset,
    mode: state.mode,
    resolution: state.resolution,
    vertices: state.asset?.stats.vertices ?? 0,
    triangles: state.asset?.stats.triangles ?? 0,
    buildMs: Number(state.buildMs.toFixed(2)),
    xlSimd: Boolean(state.xlEnabled && state.xlAccelerator),
    rigMeta: state.asset?.mesh?.rigMeta ?? null,
    rigClip: state.rigClip,
    rigXray: state.rigXray,
    partExplode: state.partExplode,
    palette: state.asset?.analysis?.palette ?? [],
    wireframe: state.wireframe,
    playMode: state.playMode,
    glError: lastGlErr,
  }),
  getGlError: () => lastGlErr,
  exportHTML: () => (state.asset ? exportAsset(state.asset, 'html') : ''),
  exportThreeJS: () => (state.asset ? exportAsset(state.asset, 'three-js') : ''),
  exportGLB: () => (state.asset ? exportAsset(state.asset, 'glb', {
    name: state.asset.name,
    metallic: state.metallic,
    roughness: state.roughness,
  }) : new Uint8Array(0)),
  exportOBJ: () => (state.asset ? exportAsset(state.asset, 'obj') : ''),
};
