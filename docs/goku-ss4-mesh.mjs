// Sculpted Anime Son Goku Super Saiyan 4 (Dragon Ball GT) + 26-Bone SE(3) Rig.
// Built procedurally for razor-sharp Dragon Ball FighterZ / Sparking! ZERO cel shading,
// inverted-hull comic ink outlines, exposed bare chest & 6-pack abs framed by crimson fur,
// wild bladed jet-black SSJ4 mane, fierce golden eyes + crimson eyeliner, articulated screaming jaw,
// 5-finger cupped hands, golden-ochre baggy gi pants, teal obi sash, and 6-segment crimson tail.

import * as THREE from 'three';

// ---------------------------------------------------------------------------
// High-Res Alpha-Masked FighterZ / DBGT SSJ4 Anime Eye Generator (512x256)
// Canvas orientation for isLeft=true (+X eye, viewer looks from +Z):
//   u=0 (x=0)   = INNER corner (near nose, LOWER)
//   u=1 (x=512) = OUTER corner (near ear, HIGHER)
// Mirrored horizontally for isLeft=false (-X eye).
// ---------------------------------------------------------------------------
function makeSSJ4EyeTexture(isLeft) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 512, 256);

  g.save();
  if (!isLeft) {
    g.translate(512, 0);
    g.scale(-1, 1);
  }

  // Iconic sharp rectangular-cut DBGT crimson-red SSJ4 eyeliner rim
  g.beginPath();
  g.moveTo(46, 114);
  g.lineTo(36, 186);
  g.lineTo(444, 166);
  g.lineTo(466, 66);
  g.lineTo(426, 70);
  g.lineTo(410, 140);
  g.lineTo(78, 156);
  g.lineTo(84, 116);
  g.closePath();
  g.fillStyle = '#c4122a';
  g.fill();

  // Crisp dark comic ink edge around red eyeliner
  g.strokeStyle = '#1f0308';
  g.lineWidth = 7;
  g.lineJoin = 'miter';
  g.miterLimit = 6;
  g.stroke();

  // Sharp trapezoidal FighterZ white sclera (inner corner lower, outer higher)
  g.save();
  g.beginPath();
  g.moveTo(78, 120);
  g.lineTo(428, 72);
  g.lineTo(410, 140);
  g.lineTo(82, 156);
  g.closePath();
  g.fillStyle = '#fbfbff';
  g.fill();
  g.clip();

  // Crisp upper eyelid cast shadow across sclera
  const sh = g.createLinearGradient(0, 68, 0, 126);
  sh.addColorStop(0, 'rgba(32, 18, 28, 0.34)');
  sh.addColorStop(0.55, 'rgba(32, 18, 28, 0.14)');
  sh.addColorStop(1, 'rgba(32, 18, 28, 0)');
  g.fillStyle = sh;
  g.fillRect(0, 60, 512, 80);

  // Focused golden-amber SSJ4 iris (slightly biased inward for locked-on glare)
  const cx = 236, cy = 122;
  g.beginPath();
  g.ellipse(cx, cy, 56, 60, 0, 0, Math.PI * 2);
  g.fillStyle = '#240b03';
  g.fill();

  const iris = g.createRadialGradient(cx, cy + 12, 6, cx, cy, 52);
  iris.addColorStop(0, '#fff27a');
  iris.addColorStop(0.45, '#ffc41d');
  iris.addColorStop(0.84, '#d97800');
  iris.addColorStop(1, '#5e1e00');
  g.beginPath();
  g.ellipse(cx, cy, 48, 52, 0, 0, Math.PI * 2);
  g.fillStyle = iris;
  g.fill();

  // Subtle iris lower crescent glow
  g.beginPath();
  g.arc(cx, cy + 4, 34, Math.PI * 0.15, Math.PI * 0.85);
  g.strokeStyle = 'rgba(255, 248, 178, 0.82)';
  g.lineWidth = 6;
  g.stroke();

  // Sharp focused black pupil
  g.beginPath();
  g.ellipse(cx - 2, cy - 2, 15, 16, 0, 0, Math.PI * 2);
  g.fillStyle = '#07050a';
  g.fill();

  // Crisp anime specular catchlight
  g.beginPath();
  g.ellipse(cx - 20, cy - 18, 10, 8, -0.3, 0, Math.PI * 2);
  g.fillStyle = '#ffffff';
  g.fill();
  g.beginPath();
  g.arc(cx + 18, cy + 18, 5, 0, Math.PI * 2);
  g.fill();
  g.restore();

  // Thin crisp lower eyelid ink rim inside crimson border
  g.beginPath();
  g.moveTo(78, 156);
  g.lineTo(410, 140);
  g.lineTo(428, 72);
  g.strokeStyle = '#24050b';
  g.lineWidth = 5;
  g.stroke();

  // Bold fierce angled black upper eyelid lash (slashes aggressively down inward)
  g.beginPath();
  g.moveTo(26, 128);
  g.lineTo(478, 44);
  g.lineTo(470, 76);
  g.lineTo(66, 134);
  g.closePath();
  g.fillStyle = '#09070c';
  g.fill();

  g.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// ---------------------------------------------------------------------------
// High-Res Procedural FighterZ Face Detail Map (1024x1024, planar front UV)
// Paints crisp angry V-furrow ink creases, nose-bridge shadow wedge, nostril
// accent, subtle cheekbone lines, and sharp chin shadow straight onto face.
// ---------------------------------------------------------------------------
function makeSSJ4FaceTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const g = c.getContext('2d');
  // Base neutral white (multiplied cleanly against matSkin base/shadow/deep!)
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 1024, 1024);

  // UV helper matching planar front mapping on createAnimeHeadGeo():
  //   u = x / 0.125 * 0.5 + 0.5   (x in [-0.125, +0.125] -> [0, 1024])
  //   v = (y + 0.105) / 0.270     (y in [-0.105, +0.165] -> canvasY in [1024, 0])
  const px = (x) => (x / 0.125 * 0.5 + 0.5) * 1024;
  const py = (y) => (1 - (y + 0.105) / 0.270) * 1024;

  // Soft cel shadow tone right beneath lower brow ridge (gives deep-set angry eyes!)
  g.fillStyle = 'rgba(140, 78, 52, 0.26)';
  g.beginPath();
  g.moveTo(px(-0.088), py(0.056));
  g.lineTo(px(-0.012), py(0.032));
  g.lineTo(px(0.0), py(0.038));
  g.lineTo(px(0.012), py(0.032));
  g.lineTo(px(0.088), py(0.056));
  g.lineTo(px(0.086), py(0.022));
  g.lineTo(px(0.015), py(0.008));
  g.lineTo(px(-0.015), py(0.008));
  g.lineTo(px(-0.086), py(0.022));
  g.closePath();
  g.fill();

  // Subtle nose-side FighterZ shadow wedge (left side facing away from key light)
  g.fillStyle = 'rgba(142, 76, 48, 0.34)';
  g.beginPath();
  g.moveTo(px(-0.002), py(0.024));
  g.lineTo(px(-0.020), py(-0.014));
  g.lineTo(px(0.002), py(-0.018));
  g.closePath();
  g.fill();

  // Under-nose crisp ink shadow crescent
  g.fillStyle = 'rgba(115, 55, 34, 0.42)';
  g.beginPath();
  g.moveTo(px(-0.016), py(-0.015));
  g.lineTo(px(0.014), py(-0.015));
  g.lineTo(px(0.0), py(-0.024));
  g.closePath();
  g.fill();

  // Hair bang cast shadows across upper forehead
  g.fillStyle = 'rgba(110, 56, 36, 0.18)';
  g.beginPath();
  g.moveTo(px(-0.058), py(0.125));
  g.lineTo(px(-0.018), py(0.045));
  g.lineTo(px(0.012), py(0.048));
  g.lineTo(px(0.040), py(0.128));
  g.closePath();
  g.fill();

  // Crisp FighterZ angry brow V-furrow ink lines (\ | /) above nose bridge
  g.strokeStyle = '#1b0b08';
  g.lineCap = 'round';
  g.lineWidth = 7;
  // Center vertical crease
  g.beginPath();
  g.moveTo(px(0.0), py(0.048));
  g.lineTo(px(0.0), py(0.029));
  g.stroke();
  // Diagonal inner V-furrows
  g.lineWidth = 6;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(px(s * 0.016), py(0.049));
    g.lineTo(px(s * 0.008), py(0.026));
    g.stroke();
    // Secondary tense skin fold beneath inner corner
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(px(s * 0.022), py(0.036));
    g.lineTo(px(s * 0.012), py(0.020));
    g.stroke();
    // Subtle cheek tension ink slash under red eyeliner
    g.strokeStyle = 'rgba(65, 22, 16, 0.55)';
    g.lineWidth = 3.5;
    g.beginPath();
    g.moveTo(px(s * 0.036), py(0.001));
    g.lineTo(px(s * 0.058), py(-0.002));
    g.stroke();
    g.strokeStyle = '#1b0b08';
    g.lineWidth = 6;
  }

  // Crisp subtle lower-nose ink contour slashes (FighterZ angular nose!)
  g.strokeStyle = '#1f0c09';
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(px(-0.015), py(-0.012));
  g.lineTo(px(-0.003), py(-0.017));
  g.lineTo(px(0.006), py(-0.015));
  g.stroke();

  // Sharp nostril dot tick
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(px(-0.010), py(-0.009));
  g.lineTo(px(-0.004), py(-0.011));
  g.stroke();

  // Subtle lower-lip / chin shadow dash (pairs cleanly with clenched grit teeth!)
  g.fillStyle = 'rgba(130, 68, 44, 0.36)';
  g.beginPath();
  g.moveTo(px(-0.024), py(-0.068));
  g.lineTo(px(0.024), py(-0.068));
  g.lineTo(px(0.0), py(-0.078));
  g.closePath();
  g.fill();

  // Sharp subtle FighterZ jawline crease lines near chin corners
  g.strokeStyle = 'rgba(55, 20, 14, 0.32)';
  g.lineWidth = 3.5;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(px(s * 0.058), py(-0.048));
    g.lineTo(px(s * 0.036), py(-0.064));
    g.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// ---------------------------------------------------------------------------
// Crisp FighterZ Clenched Battle-Grit Mouth Texture (512x256)
// ---------------------------------------------------------------------------
function makeMouthGritTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 512, 256);

  // Tapered heroic battle-grit rounded trapezoid
  g.beginPath();
  g.moveTo(58, 92);
  g.quadraticCurveTo(256, 62, 454, 92);
  g.quadraticCurveTo(466, 134, 442, 166);
  g.quadraticCurveTo(256, 184, 70, 166);
  g.quadraticCurveTo(46, 134, 58, 92);
  g.closePath();
  g.fillStyle = '#f8f8fb';
  g.fill();

  // Subtle shaded teeth edges inside clip
  g.save();
  g.clip();
  const sideSh = g.createLinearGradient(50, 0, 462, 0);
  sideSh.addColorStop(0, 'rgba(130, 138, 160, 0.45)');
  sideSh.addColorStop(0.18, 'rgba(255, 255, 255, 0)');
  sideSh.addColorStop(0.82, 'rgba(255, 255, 255, 0)');
  sideSh.addColorStop(1, 'rgba(130, 138, 160, 0.45)');
  g.fillStyle = sideSh;
  g.fillRect(40, 60, 432, 140);

  // Clean horizontal bite line
  g.beginPath();
  g.moveTo(52, 128);
  g.quadraticCurveTo(256, 118, 460, 128);
  g.strokeStyle = 'rgba(42, 24, 30, 0.55)';
  g.lineWidth = 6;
  g.stroke();

  // Light subtle outer tooth dividers (clean anime look, not noisy grid!)
  g.strokeStyle = 'rgba(55, 42, 52, 0.34)';
  g.lineWidth = 4;
  for (const tx of [120, 184, 328, 392]) {
    g.beginPath();
    g.moveTo(tx, 76);
    g.lineTo(tx, 174);
    g.stroke();
  }
  g.restore();

  // Crisp outer comic ink mouth outline
  g.beginPath();
  g.moveTo(58, 92);
  g.quadraticCurveTo(256, 62, 454, 92);
  g.quadraticCurveTo(466, 134, 442, 166);
  g.quadraticCurveTo(256, 184, 70, 166);
  g.quadraticCurveTo(46, 134, 58, 92);
  g.closePath();
  g.strokeStyle = '#140608';
  g.lineWidth = 10;
  g.lineJoin = 'round';
  g.stroke();

  // Subtle lower-lip crease beneath teeth
  g.beginPath();
  g.moveTo(182, 204);
  g.quadraticCurveTo(256, 214, 330, 204);
  g.strokeStyle = 'rgba(48, 16, 12, 0.65)';
  g.lineWidth = 7;
  g.lineCap = 'round';
  g.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// ---------------------------------------------------------------------------
// Fierce Wide Anime Battle-Roar Mouth Texture (512x256, "KAMEHAMEHAAA!!")
// ---------------------------------------------------------------------------
function makeMouthRoarTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 512, 256);

  // Outer shout cavity shape
  g.beginPath();
  g.moveTo(46, 68);
  g.quadraticCurveTo(256, 30, 466, 68);
  g.quadraticCurveTo(476, 164, 434, 212);
  g.quadraticCurveTo(256, 240, 78, 212);
  g.quadraticCurveTo(36, 164, 46, 68);
  g.closePath();
  g.fillStyle = '#5c0c19';
  g.fill();

  g.save();
  g.clip();

  // Deep throat shadow
  const dg = g.createLinearGradient(0, 40, 0, 230);
  dg.addColorStop(0, '#3a040e');
  dg.addColorStop(0.55, '#6e1021');
  dg.addColorStop(1, '#4b0714');
  g.fillStyle = dg;
  g.fillRect(0, 0, 512, 256);

  // Shaded anime tongue arc
  g.beginPath();
  g.ellipse(256, 206, 134, 62, 0, Math.PI, 0, false);
  g.fillStyle = '#c84a5a';
  g.fill();
  g.strokeStyle = '#3a0610';
  g.lineWidth = 6;
  g.stroke();

  // Upper teeth arc
  g.beginPath();
  g.moveTo(52, 66);
  g.quadraticCurveTo(256, 36, 460, 66);
  g.lineTo(446, 102);
  g.quadraticCurveTo(256, 80, 66, 102);
  g.closePath();
  g.fillStyle = '#fbfbff';
  g.fill();
  g.strokeStyle = '#1b0408';
  g.lineWidth = 6;
  g.stroke();

  // Lower teeth arc
  g.beginPath();
  g.moveTo(86, 206);
  g.quadraticCurveTo(256, 224, 426, 206);
  g.lineTo(418, 178);
  g.quadraticCurveTo(256, 192, 94, 178);
  g.closePath();
  g.fillStyle = '#f2f2f8';
  g.fill();
  g.strokeStyle = '#1b0408';
  g.lineWidth = 6;
  g.stroke();

  g.restore();

  // Crisp comic outline
  g.beginPath();
  g.moveTo(46, 68);
  g.quadraticCurveTo(256, 30, 466, 68);
  g.quadraticCurveTo(476, 164, 434, 212);
  g.quadraticCurveTo(256, 240, 78, 212);
  g.quadraticCurveTo(36, 164, 46, 68);
  g.closePath();
  g.strokeStyle = '#140508';
  g.lineWidth = 10;
  g.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// ---------------------------------------------------------------------------
// Stylized Anime Cel Shader & Inverted-Hull Ink Outline
// ---------------------------------------------------------------------------
const CEL_VERT = `
  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying vec3 vPosL;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vPosL = position;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vPosW = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const CEL_FRAG = `
  uniform vec3 uBaseColor;
  uniform vec3 uShadowColor;
  uniform vec3 uDeepShadowColor;
  uniform vec3 uHighlightColor;
  uniform float uSpecPower;
  uniform float uSpecStrength;
  uniform float uRimStrength;
  uniform float uFurPattern;
  uniform float uClothFolds;
  uniform float uEmissive;
  uniform float uKiMul;
  uniform float uUseTex;
  uniform float uFaceMaskZ;
  uniform sampler2D uTexMap;
  uniform vec3 uKeyDir;
  uniform vec3 uRimDir;
  uniform vec3 uKiPos;
  uniform vec3 uKiColor;
  uniform float uKiStrength;
  uniform vec3 uAuraColor;
  uniform float uAuraStrength;
  uniform float uTime;
  uniform float uSssStrength;
  uniform vec3 uSssColor;

  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying vec3 vPosL;
  varying vec2 vUv;

  float hash21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  void main() {
    vec3 N = normalize(vNormalW);
    if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(cameraPosition - vPosW);
    vec3 L = normalize(uKeyDir);

    vec3 baseCol = uBaseColor;
    vec3 shCol = uShadowColor;
    vec3 deepCol = uDeepShadowColor;

    if (uUseTex > 0.5) {
      vec3 tex = texture2D(uTexMap, vUv).rgb;
      float faceMask = (uFaceMaskZ > -9.0) ? smoothstep(uFaceMaskZ, uFaceMaskZ + 0.03, vPosL.z) : 1.0;
      vec3 mul = mix(vec3(1.0), tex, faceMask);
      baseCol *= mul;
      shCol *= mul;
      deepCol *= mul;
    }

    // 3D local-space fur directional shading (ZERO UV sphere-pole pinwheels!)
    float furBias = 0.0;
    if (uFurPattern > 0.5) {
      float fine = sin(vPosL.x * 110.0 + vPosL.z * 90.0 + sin(vPosL.y * 45.0) * 1.6) * 0.5 + 0.5;
      float tuft = sin(vPosL.y * 54.0 + vPosL.x * 38.0) * 0.5 + 0.5;
      furBias = (fine * 0.045 + tuft * 0.035 - 0.04) * uFurPattern;
      baseCol = mix(baseCol, uHighlightColor, fine * 0.07);
    }

    // Stylized baggy gi cloth crease variation
    if (uClothFolds > 0.5) {
      float fold = sin(vUv.x * 32.0 + sin(vUv.y * 9.0) * 0.9) * 0.5 + 0.5;
      furBias += (fold - 0.5) * 0.14;
    }

    // Key light 3-band sharp Dragon Ball cel terminator
    float ndl = dot(N, L) + furBias;
    float litBand = smoothstep(0.06, 0.14, ndl);
    float deepBand = smoothstep(-0.46, -0.34, ndl);
    vec3 col = mix(deepCol, shCol, deepBand);
    col = mix(col, baseCol, litBand);

    // Subsurface Scattering (SSS): warm terminator scatter + backlit translucency
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = 1.0 - ndv;
    if (uSssStrength > 0.001) {
      float sssBand = smoothstep(-0.22, 0.08, ndl) * (1.0 - smoothstep(0.08, 0.34, ndl));
      vec3 backH = normalize(L + N * 0.45);
      float sssBack = pow(clamp(dot(V, -backH), 0.0, 1.0), 2.8) * (0.35 + 0.65 * fresnel);
      col += uSssColor * uSssStrength * (sssBand * 0.36 + sssBack * 0.52);
    }

    // Crisp anime specular / hair halo band
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), uSpecPower);
    float celSpec = smoothstep(0.58, 0.66, spec) * uSpecStrength;
    col += uHighlightColor * celSpec * 0.52;

    // Stylized backlight rim (razor edge only)
    float rimMask = smoothstep(0.72, 0.82, fresnel) * smoothstep(-0.08, 0.45, dot(N, normalize(uRimDir)));
    col += uHighlightColor * rimMask * uRimStrength * 0.42;

    // Restrained Kamehameha Ki bounce light + SSS Ki translucency (scaled by uKiMul so jet-black hair stays black!)
    vec3 toKi = uKiPos - vPosW;
    float dist = length(toKi);
    vec3 Lki = toKi / max(dist, 0.001);
    float atten = 1.0 / (1.0 + dist * dist * 1.15);
    float kiNdl = max(dot(N, Lki), 0.0);
    float kiEdge = smoothstep(0.62, 0.84, fresnel) * (0.25 + 0.75 * kiNdl);
    float kiPower = min(uKiStrength, 1.0) * atten * uKiMul;
    col += uKiColor * kiEdge * kiPower * 0.45;
    if (uSssStrength > 0.001) {
      vec3 kiBackH = normalize(Lki + N * 0.45);
      float kiSss = pow(clamp(dot(V, -kiBackH), 0.0, 1.0), 2.5) * kiPower * 0.55;
      col += mix(uSssColor, uKiColor, 0.35) * uSssStrength * kiSss;
    }

    // Subtle SSJ4 aura rim glint
    float flicker = 0.80 + 0.20 * sin(uTime * 18.0 + vPosW.y * 9.0);
    float auraRim = smoothstep(0.80, 0.96, fresnel) * min(uAuraStrength, 0.8) * flicker * uKiMul;
    col += uAuraColor * auraRim * 0.20;

    // Self-emissive (eyes only)
    col += baseCol * uEmissive;

    gl_FragColor = vec4(col, 1.0);
  }
`;

const OUTLINE_VERT = `
  uniform float uThickness;
  void main() {
    vec3 displaced = position + normal * uThickness;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

const OUTLINE_FRAG = `
  uniform vec3 uColor;
  void main() {
    gl_FragColor = vec4(uColor, 1.0);
  }
`;

function makeSharedUniforms() {
  return {
    uKeyDir: { value: new THREE.Vector3(0.55, 0.78, 0.58).normalize() },
    uRimDir: { value: new THREE.Vector3(-0.65, 0.48, -0.58).normalize() },
    uKiPos: { value: new THREE.Vector3(-0.2, 1.05, 0.35) },
    uKiColor: { value: new THREE.Color(1.0, 0.20, 0.30) },
    uKiStrength: { value: 0.32 },
    uAuraColor: { value: new THREE.Color(1.0, 0.14, 0.22) },
    uAuraStrength: { value: 0.25 },
    uTime: { value: 0 },
  };
}

function createAnimeCelMaterial(shared, opts) {
  return new THREE.ShaderMaterial({
    vertexShader: CEL_VERT,
    fragmentShader: CEL_FRAG,
    uniforms: {
      ...shared,
      uBaseColor: { value: new THREE.Color(opts.base) },
      uShadowColor: { value: new THREE.Color(opts.shadow) },
      uDeepShadowColor: { value: new THREE.Color(opts.deep || opts.shadow) },
      uHighlightColor: { value: new THREE.Color(opts.highlight || '#ffffff') },
      uSpecPower: { value: opts.specPower ?? 24 },
      uSpecStrength: { value: opts.specStrength ?? 0.25 },
      uRimStrength: { value: opts.rimStrength ?? 0.55 },
      uFurPattern: { value: opts.furPattern ?? 0 },
      uClothFolds: { value: opts.clothFolds ?? 0 },
      uEmissive: { value: opts.emissive ?? 0 },
      uKiMul: { value: opts.kiMul ?? 1.0 },
      uUseTex: { value: opts.tex ? 1 : 0 },
      uFaceMaskZ: { value: opts.faceMaskZ ?? -10.0 },
      uTexMap: { value: opts.tex || null },
      uSssStrength: { value: opts.sssStrength ?? 0.0 },
      uSssColor: { value: new THREE.Color(opts.sssColor || '#ff522e') },
    },
    side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
}

function createOutlineMaterial(thickness = 0.0058, color = '#0a050f') {
  return new THREE.ShaderMaterial({
    vertexShader: OUTLINE_VERT,
    fragmentShader: OUTLINE_FRAG,
    uniforms: {
      uThickness: { value: thickness },
      uColor: { value: new THREE.Color(color) },
    },
    side: THREE.BackSide,
  });
}

function addPart(parent, geo, mat, outlineMat = null, pos = null, rot = null, scale = null) {
  const mesh = new THREE.Mesh(geo, mat);
  if (pos) mesh.position.set(pos[0], pos[1], pos[2]);
  if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
  if (scale) mesh.scale.set(scale[0], scale[1], scale[2]);
  parent.add(mesh);
  if (outlineMat) {
    const out = new THREE.Mesh(geo, outlineMat);
    mesh.add(out);
  }
  return mesh;
}

// ---------------------------------------------------------------------------
// Parametric Sculpting Geometry Builders
// ---------------------------------------------------------------------------
function createLoft(rings, segs = 20, capTop = true, capBot = true) {
  // Each ring: { y, rx, rz, cx=0, cz=0, profile?(theta) -> mulR, twist=0 }
  const verts = [];
  const uvs = [];
  const indices = [];
  const ringCount = rings.length;

  for (let i = 0; i < ringCount; i++) {
    const r = rings[i];
    const v = i / Math.max(1, ringCount - 1);
    const cx = r.cx || 0;
    const cz = r.cz || 0;
    const twist = r.twist || 0;
    for (let j = 0; j <= segs; j++) {
      const u = j / segs;
      const th = u * Math.PI * 2 + twist;
      const mul = r.profile ? r.profile(th) : 1.0;
      const x = cx + Math.sin(th) * r.rx * mul;
      const z = cz + Math.cos(th) * r.rz * mul;
      const y = r.y + (r.yOff ? r.yOff(th) : 0);
      verts.push(x, y, z);
      uvs.push(u, v);
    }
  }

  const stride = segs + 1;
  for (let i = 0; i < ringCount - 1; i++) {
    for (let j = 0; j < segs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = (i + 1) * stride + j;
      const d = c + 1;
      // Check ring y progression to ensure outward normals
      const goingUp = rings[ringCount - 1].y >= rings[0].y;
      if (goingUp) {
        indices.push(a, b, d, a, d, c);
      } else {
        indices.push(a, d, b, a, c, d);
      }
    }
  }

  if (capBot) {
    const r0 = rings[0];
    const cIdx = verts.length / 3;
    verts.push(r0.cx || 0, r0.y, r0.cz || 0);
    uvs.push(0.5, 0);
    const goingUp = rings[ringCount - 1].y >= rings[0].y;
    for (let j = 0; j < segs; j++) {
      if (goingUp) indices.push(cIdx, j + 1, j);
      else indices.push(cIdx, j, j + 1);
    }
  }
  if (capTop) {
    const rL = rings[ringCount - 1];
    const base = (ringCount - 1) * stride;
    const cIdx = verts.length / 3;
    verts.push(rL.cx || 0, rL.y, rL.cz || 0);
    uvs.push(0.5, 1);
    const goingUp = rings[ringCount - 1].y >= rings[0].y;
    for (let j = 0; j < segs; j++) {
      if (goingUp) indices.push(cIdx, base + j, base + j + 1);
      else indices.push(cIdx, base + j + 1, base + j);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Sharp faceted anime hair spike blade along a curved Catmull-Rom spine
function createHairBlade(points, width, depth, segs = 12, curveDip = 0) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const frames = curve.computeFrenetFrames(segs, false);
  const ringPts = 6; // sharp diamond-hex ridge for anime highlight line
  const verts = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const p = curve.getPoint(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    // Swell slightly near base then taper to razor tip
    const taper = Math.pow(Math.max(0.0, 1 - t), 0.72) * (1.0 + 0.18 * Math.sin(t * Math.PI * 0.9));
    const w = width * Math.max(0.02, taper);
    const d = depth * Math.max(0.015, taper);
    const sag = -curveDip * t * t;

    const profile = [
      [0, d * 1.15],
      [w * 0.95, d * 0.15],
      [w * 0.72, -d * 0.75],
      [0, -d * 1.05],
      [-w * 0.72, -d * 0.75],
      [-w * 0.95, d * 0.15],
    ];
    for (let j = 0; j < ringPts; j++) {
      const px = p.x + B.x * profile[j][0] + N.x * profile[j][1];
      const py = p.y + B.y * profile[j][0] + N.y * profile[j][1] + sag;
      const pz = p.z + B.z * profile[j][0] + N.z * profile[j][1];
      verts.push(px, py, pz);
      uvs.push(j / ringPts, t);
    }
  }

  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < ringPts; j++) {
      const jn = (j + 1) % ringPts;
      const a = i * ringPts + j;
      const b = i * ringPts + jn;
      const c = (i + 1) * ringPts + j;
      const d = (i + 1) * ringPts + jn;
      indices.push(a, d, b, a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Jagged curved crimson fur tuft spike (used for bare chest border, wrist cuffs, tail tip)
function createFurTuft(len = 0.06, rad = 0.024) {
  const geo = new THREE.ConeGeometry(rad, len, 5);
  geo.translate(0, len * 0.5, 0);
  // Flatten slightly into organic anime lock
  geo.scale(1.0, 1.0, 0.58);
  return geo;
}

// Sculpted curved anime ribbon/sash strip
function createRibbon(points, widths, segs = 10) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const verts = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const p = curve.getPoint(t);
    const wIdx = Math.min(widths.length - 1, Math.floor(t * (widths.length - 1)));
    const w = widths[wIdx];
    const th = 0.011;
    // Slight twist-free rectangular band
    verts.push(p.x - w, p.y, p.z + th, p.x + w, p.y, p.z + th, p.x + w, p.y, p.z - th, p.x - w, p.y, p.z - th);
    uvs.push(0, t, 0.33, t, 0.66, t, 1, t);
  }
  for (let i = 0; i < segs; i++) {
    const r0 = i * 4, r1 = (i + 1) * 4;
    for (let j = 0; j < 4; j++) {
      const jn = (j + 1) % 4;
      indices.push(r0 + j, r0 + jn, r1 + jn, r0 + j, r1 + jn, r1 + j);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Unified FighterZ-proportioned parametric anime head (cranium + sharp angular
// cheekbones + crisp V-jawline + slight brow ridge + front planar face UVs).
function createAnimeHeadGeo() {
  // Ring cross-sections from chin tip (-0.095) to cranium crown (+0.165)
  const specs = [
    { y: -0.088, rx: 0.024, rz: 0.026, cz: 0.090, frontFlat: 0.04, jawSquare: 0.15 }, // crisp Saiyan chin (not pointy!)
    { y: -0.072, rx: 0.048, rz: 0.052, cz: 0.074, frontFlat: 0.12, jawSquare: 0.28 },
    { y: -0.048, rx: 0.078, rz: 0.078, cz: 0.048, frontFlat: 0.18, jawSquare: 0.45 }, // clean jaw taper
    { y: -0.022, rx: 0.100, rz: 0.100, cz: 0.026, frontFlat: 0.18, jawSquare: 0.55 }, // sharp gonial jaw corner
    { y:  0.006, rx: 0.110, rz: 0.116, cz: 0.012, frontFlat: 0.18, jawSquare: 0.24 }, // cheekbones
    { y:  0.032, rx: 0.115, rz: 0.122, cz: 0.004, frontFlat: 0.20, jawSquare: 0.08 }, // eye sockets
    { y:  0.062, rx: 0.118, rz: 0.124, cz: -0.002, frontFlat: 0.14, jawSquare: 0.0 }, // brow ridge
    { y:  0.098, rx: 0.117, rz: 0.122, cz: -0.010, frontFlat: 0.06, jawSquare: 0.0 }, // forehead
    { y:  0.136, rx: 0.096, rz: 0.102, cz: -0.016, frontFlat: 0.0, jawSquare: 0.0 },
    { y:  0.158, rx: 0.052, rz: 0.058, cz: -0.018, frontFlat: 0.0, jawSquare: 0.0 },
    { y:  0.165, rx: 0.014, rz: 0.016, cz: -0.018, frontFlat: 0.0, jawSquare: 0.0 },
  ];
  const segs = 44;
  const verts = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < specs.length; i++) {
    const r = specs[i];
    for (let j = 0; j <= segs; j++) {
      const th = (j / segs) * Math.PI * 2; // 0 = +Z front, PI/2 = +X
      const sx = Math.sin(th);
      const cz = Math.cos(th);
      const front = Math.max(0, cz);

      // Angular Saiyan jaw widening at front-side gonial angle
      const jawBoost = 1.0 + r.jawSquare * 0.14 * Math.pow(Math.abs(sx), 1.4) * Math.pow(front, 0.4);
      let x = sx * r.rx * jawBoost;
      let z = r.cz + cz * r.rz;
      let y = r.y;

      // Subtle clean anime cheek/eye plane flattening on front hemisphere
      if (front > 0) {
        const flatAmt = r.frontFlat * Math.pow(front, 2.2);
        z -= flatAmt * 0.022;
        // Slight crisp chin prominence at midline bottom
        if (y < -0.045) {
          z += Math.pow(front, 3.0) * 0.014 * Math.min(1, (-0.045 - y) / 0.05);
        }
        // Subtle brow ridge forward ledge right above eye sockets
        if (y > 0.044 && y < 0.072 && Math.abs(x) < 0.078) {
          const browAmt = Math.sin(((y - 0.044) / 0.028) * Math.PI);
          z += browAmt * Math.pow(front, 2.0) * 0.008;
        }
        // Subtle vertical sculpted nose-bridge contour directly in the head mesh
        if (y > -0.018 && y < 0.036 && Math.abs(x) < 0.020) {
          const nx = 1.0 - Math.abs(x) / 0.020;
          const ny = 1.0 - Math.abs((y - 0.001) / 0.028);
          z += Math.max(0, nx * nx * ny) * 0.010;
        }
      }

      verts.push(x, y, z);
      // Planar front-face UV matching makeSSJ4FaceTexture()
      const u = THREE.MathUtils.clamp(x / 0.125 * 0.5 + 0.5, 0, 1);
      const v = THREE.MathUtils.clamp((y + 0.105) / 0.270, 0, 1);
      uvs.push(u, v);
    }
  }

  const stride = segs + 1;
  for (let i = 0; i < specs.length - 1; i++) {
    for (let j = 0; j < segs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = (i + 1) * stride + j;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Sleek un-outlined angular FighterZ anime nose tip wedge blended flush on face
function createAnimeNoseGeo() {
  const verts = new Float32Array([
    // Top bridge apex, tip, bottom base, left wing, right wing
     0.000,  0.020, 0.000,  // 0 bridge top
     0.000, -0.010, 0.024,  // 1 nose tip
     0.000, -0.016, 0.002,  // 2 under tip
    -0.013, -0.010, 0.000,  // 3 right wing
     0.013, -0.010, 0.000,  // 4 left wing
  ]);
  const indices = [
    0, 3, 1,
    0, 1, 4,
    1, 3, 2,
    1, 2, 4,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Sculpted anime ear with tilted oval profile & flattened inner conch
function createAnimeEarGeo(isLeft) {
  const geo = new THREE.SphereGeometry(0.030, 14, 10);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    // Flatten front-back slightly, flare outer helix edge, hollow front face
    y *= 1.24;
    z *= 0.62;
    x *= 0.48;
    const frontFace = z > 0 ? 1 : 0;
    const rimDist = Math.hypot(y / 0.032, z / 0.018);
    if (frontFace && rimDist < 0.72) {
      x -= (isLeft ? 1 : -1) * (0.72 - rimDist) * 0.010;
    }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

// Sharp tapered 3D curved Saiyan brow blade (replaces Lego BoxGeometry!)
function createBrowBlade(isLeft) {
  const s = isLeft ? 1 : -1;
  const pts = [
    [s * 0.010, 0.034, 0.125], // fierce low inner anchor at brow furrow
    [s * 0.034, 0.044, 0.123],
    [s * 0.062, 0.056, 0.111],
    [s * 0.084, 0.064, 0.094], // sharp swept outer tip
  ];
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const segs = 10;
  const verts = [];
  const uvs = [];
  const indices = [];
  const ring = 4;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const p = curve.getPoint(t);
    // Thick fierce angry brow wedge tapering sharply toward outer tip & inner point
    const h = 0.0105 * Math.sin(Math.pow(t, 0.65) * Math.PI * 0.92 + 0.14);
    const d = 0.010 * (1.0 - t * 0.45);
    verts.push(
      p.x, p.y + h, p.z + d * 0.35,
      p.x, p.y + h * 0.2, p.z + d,
      p.x, p.y - h, p.z + d * 0.2,
      p.x, p.y - h * 0.2, p.z - d * 0.45,
    );
    uvs.push(t, 0, t, 0.33, t, 0.66, t, 1);
  }
  for (let i = 0; i < segs; i++) {
    const r0 = i * ring, r1 = (i + 1) * ring;
    for (let j = 0; j < ring; j++) {
      const jn = (j + 1) % ring;
      if (isLeft) indices.push(r0 + j, r1 + j, r1 + jn, r0 + j, r1 + jn, r0 + jn);
      else indices.push(r0 + j, r1 + jn, r1 + j, r0 + j, r0 + jn, r1 + jn);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Curved surface patch conforming tightly to head front curvature (eyes/mouth)
function createCurvedFacePatch(w, h, curveX = 4.6, curveY = 0.8) {
  const geo = new THREE.PlaneGeometry(w, h, 8, 4);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    p.setZ(i, -(x * x * curveX + y * y * curveY));
  }
  geo.computeVertexNormals();
  return geo;
}

// Build sculpted DBGT curved anime hair lock for mane
function createManeSet(parent, mat, outMat, locks) {
  for (const l of locks) {
    const geo = createHairBlade(l.pts, l.w, l.d, l.segs || 12);
    addPart(parent, geo, mat, outMat);
  }
}

// ---------------------------------------------------------------------------
// Main Builder
// ---------------------------------------------------------------------------
export function buildGokuSSJ4() {
  const shared = makeSharedUniforms();
  const eyeTexL = makeSSJ4EyeTexture(true);
  const eyeTexR = makeSSJ4EyeTexture(false);
  const faceTex = makeSSJ4FaceTexture();
  const mouthGritTex = makeMouthGritTexture();
  const mouthRoarTex = makeMouthRoarTexture();

  // Canonical Dragon Ball FighterZ / GT SSJ4 Palette (crisp cel contrast + Subsurface Scattering)
  const matFur = createAnimeCelMaterial(shared, {
    base: '#c41634', shadow: '#6d071b', deep: '#30020b', highlight: '#ff5274',
    specPower: 22, specStrength: 0.22, rimStrength: 0.58, furPattern: 1.0,
    sssStrength: 0.52, sssColor: '#ff1638',
  });
  const matFurDeep = createAnimeCelMaterial(shared, {
    base: '#960c26', shadow: '#4f0413', deep: '#240108', highlight: '#e33258',
    specPower: 22, specStrength: 0.16, rimStrength: 0.52, furPattern: 1.0,
    sssStrength: 0.44, sssColor: '#ff1638',
  });
  const matSkin = createAnimeCelMaterial(shared, {
    base: '#ecaf82', shadow: '#bc7248', deep: '#7d4123', highlight: '#ffdec2',
    specPower: 28, specStrength: 0.10, rimStrength: 0.34,
    sssStrength: 0.68, sssColor: '#ff4f2b',
  });
  const matHead = createAnimeCelMaterial(shared, {
    base: '#ecaf82', shadow: '#bc7248', deep: '#7d4123', highlight: '#ffdec2',
    specPower: 28, specStrength: 0.08, rimStrength: 0.32,
    tex: faceTex, faceMaskZ: 0.032,
    sssStrength: 0.68, sssColor: '#ff4f2b',
  });
  // FighterZ charcoal-black hair so individual sharp spikes & outlines pop cleanly!
  const matHair = createAnimeCelMaterial(shared, {
    base: '#1f232e', shadow: '#101218', deep: '#07080c', highlight: '#5b6682',
    specPower: 46, specStrength: 0.65, rimStrength: 0.52, kiMul: 0.18, doubleSide: true,
  });
  const matPants = createAnimeCelMaterial(shared, {
    base: '#d99116', shadow: '#874c08', deep: '#452202', highlight: '#ffd05c',
    specPower: 24, specStrength: 0.16, rimStrength: 0.42, clothFolds: 1.0,
    sssStrength: 0.38, sssColor: '#ff9632',
  });
  const matSash = createAnimeCelMaterial(shared, {
    base: '#129bb5', shadow: '#084f69', deep: '#042533', highlight: '#5cdaf0',
    specPower: 26, specStrength: 0.24, rimStrength: 0.52, clothFolds: 1.0, doubleSide: true,
    sssStrength: 0.38, sssColor: '#2de2ff',
  });
  const matWrist = createAnimeCelMaterial(shared, {
    base: '#1740a8', shadow: '#0a1f5c', deep: '#040e2e', highlight: '#5584ff',
    specPower: 24, specStrength: 0.22, rimStrength: 0.50, clothFolds: 1.0,
  });
  const matBoot = createAnimeCelMaterial(shared, {
    base: '#141724', shadow: '#080a10', deep: '#030407', highlight: '#5c6b96',
    specPower: 40, specStrength: 0.32, rimStrength: 0.48,
  });
  const matGold = createAnimeCelMaterial(shared, {
    base: '#e8ad1c', shadow: '#8a5905', deep: '#422601', highlight: '#ffea8a',
    specPower: 48, specStrength: 0.55, rimStrength: 0.60,
  });
  const matEyeL = new THREE.MeshBasicMaterial({
    map: eyeTexL, transparent: true, alphaTest: 0.06, side: THREE.FrontSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const matEyeR = new THREE.MeshBasicMaterial({
    map: eyeTexR, transparent: true, alphaTest: 0.06, side: THREE.FrontSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const matMouthGrit = new THREE.MeshBasicMaterial({
    map: mouthGritTex, transparent: true, alphaTest: 0.08, side: THREE.FrontSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const matMouthRoar = new THREE.MeshBasicMaterial({
    map: mouthRoarTex, transparent: true, alphaTest: 0.08, side: THREE.FrontSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });

  const outThick = createOutlineMaterial(0.0062, '#07030a');
  const outThin = createOutlineMaterial(0.0038, '#07030a');
  const outHair = createOutlineMaterial(0.0046, '#030206');

  // -------------------------------------------------------------------------
  // 26-Bone Hierarchical SE(3) Skeleton
  // -------------------------------------------------------------------------
  const root = new THREE.Group();
  root.name = 'goku_ssj4_root';

  const boneMap = {};
  const boneList = [];
  function makeBone(name, restPos, parentName) {
    const g = new THREE.Group();
    g.name = 'bone_' + name;
    g.userData.rest = new THREE.Vector3(restPos[0], restPos[1], restPos[2]);
    g.userData.index = boneList.length;
    g.position.copy(g.userData.rest);
    (parentName ? boneMap[parentName] : root).add(g);
    boneMap[name] = g;
    boneList.push(g);
    return g;
  }

  // Exact neutral vertical measurements (feet rest flat at y = 0.00)
  // Hips y=0.92 | thigh=0.44 | shin=0.40 | foot sole offset=-0.08 => 0.00
  const hips = makeBone('hips', [0, 0.92, 0], null);
  const spine = makeBone('spine', [0, 0.11, 0], 'hips');
  const chest = makeBone('chest', [0, 0.18, 0], 'spine');
  const neck = makeBone('neck', [0, 0.255, 0.008], 'chest');
  const head = makeBone('head', [0, 0.13, 0.018], 'neck');
  const jaw = makeBone('jaw', [0, -0.042, 0.032], 'head');

  const shoulderL = makeBone('shoulderL', [0.23, 0.195, -0.01], 'chest');
  const upperArmL = makeBone('upperArmL', [0.055, -0.02, 0], 'shoulderL');
  const foreArmL = makeBone('foreArmL', [0, -0.295, 0], 'upperArmL');
  const handL = makeBone('handL', [0, -0.265, 0], 'foreArmL');

  const shoulderR = makeBone('shoulderR', [-0.23, 0.195, -0.01], 'chest');
  const upperArmR = makeBone('upperArmR', [-0.055, -0.02, 0], 'shoulderR');
  const foreArmR = makeBone('foreArmR', [0, -0.295, 0], 'upperArmR');
  const handR = makeBone('handR', [0, -0.265, 0], 'foreArmR');

  const thighL = makeBone('thighL', [0.135, 0.0, 0], 'hips');
  const shinL = makeBone('shinL', [0, -0.44, 0], 'thighL');
  const footL = makeBone('footL', [0, -0.40, 0], 'shinL');

  const thighR = makeBone('thighR', [-0.135, 0.0, 0], 'hips');
  const shinR = makeBone('shinR', [0, -0.44, 0], 'thighR');
  const footR = makeBone('footR', [0, -0.40, 0], 'shinR');

  const tail0 = makeBone('tail0', [0, 0.04, -0.145], 'hips');
  const tail1 = makeBone('tail1', [0, 0.0, -0.20], 'tail0');
  const tail2 = makeBone('tail2', [0, 0.03, -0.20], 'tail1');
  const tail3 = makeBone('tail3', [0, 0.06, -0.19], 'tail2');
  const tail4 = makeBone('tail4', [0, 0.09, -0.17], 'tail3');
  const tail5 = makeBone('tail5', [0, 0.10, -0.15], 'tail4');

  const sashL = makeBone('sashL', [0.065, 0.075, 0.165], 'hips');
  const sashR = makeBone('sashR', [0.015, 0.065, 0.170], 'hips');

  const maneL = makeBone('maneL', [0.115, 0.02, -0.02], 'head');
  const maneR = makeBone('maneR', [-0.115, 0.02, -0.02], 'head');
  const maneBack = makeBone('maneBack', [0, 0.045, -0.095], 'head');

  // -------------------------------------------------------------------------
  // HIPS: Baggy golden gi pelvis + Teal Martial Arts Obi Sash + Tails
  // -------------------------------------------------------------------------
  const pelvisGeo = createLoft([
    { y: -0.09, rx: 0.215, rz: 0.145, profile: (a) => 1 + 0.08 * Math.cos(a * 4) },
    { y: 0.0, rx: 0.210, rz: 0.150, profile: (a) => 1 + 0.05 * Math.cos(a * 6) },
    { y: 0.09, rx: 0.175, rz: 0.132 },
  ], 22);
  addPart(hips, pelvisGeo, matPants, outThick);

  // Wrapped teal obi belt
  const obiGeo = createLoft([
    { y: 0.045, rx: 0.188, rz: 0.142 },
    { y: 0.088, rx: 0.180, rz: 0.136, profile: (a) => 1 + 0.025 * Math.sin(a * 7) },
    { y: 0.135, rx: 0.172, rz: 0.130 },
  ], 24);
  addPart(hips, obiGeo, matSash, outThick);

  // Obi knot at front-left
  addPart(hips, new THREE.SphereGeometry(0.052, 12, 10), matSash, outThin, [0.045, 0.082, 0.152], null, [1.25, 0.92, 0.85]);

  // Fluttering obi sash ribbons
  addPart(sashL, createRibbon([[0, 0, 0], [0.03, -0.14, 0.05], [0.05, -0.29, 0.02], [0.08, -0.42, -0.04]], [0.038, 0.048, 0.056, 0.044]), matSash, outThin);
  addPart(sashR, createRibbon([[0, 0, 0], [-0.03, -0.13, 0.06], [-0.06, -0.27, 0.04], [-0.04, -0.37, -0.02]], [0.034, 0.044, 0.050, 0.038]), matSash, outThin);

  // -------------------------------------------------------------------------
  // SPINE: Sculpted bare-skin 6-pack abs + outer crimson fur obliques/back
  // -------------------------------------------------------------------------
  const absGeo = createLoft([
    { y: 0.00, rx: 0.160, rz: 0.118, profile: (a) => 1 + 0.06 * Math.abs(Math.sin(a)) },
    { y: 0.10, rx: 0.172, rz: 0.128, profile: (a) => 1 + 0.08 * Math.pow(Math.max(0, Math.cos(a)), 2) },
    { y: 0.20, rx: 0.194, rz: 0.142, profile: (a) => 1 + 0.09 * Math.abs(Math.sin(a)) },
  ], 22);
  addPart(spine, absGeo, matSkin, outThick);

  // Sculpted 6-pack abdominal blocks
  const abBlockGeo = new THREE.SphereGeometry(0.042, 10, 8);
  for (let row = 0; row < 3; row++) {
    const yy = 0.048 + row * 0.056;
    const scX = 0.98 + row * 0.08;
    const zz = 0.108 + row * 0.009;
    addPart(spine, abBlockGeo, matSkin, outThin, [0.042, yy, zz], [0, 0.15, 0], [scX, 0.62, 0.42]);
    addPart(spine, abBlockGeo, matSkin, outThin, [-0.042, yy, zz], [0, -0.15, 0], [scX, 0.62, 0.42]);
  }

  // Crimson fur side wraps / obliques & lower back (leaves bare center abs exposed!)
  const waistFurGeo = createLoft([
    { y: 0.00, rx: 0.168, rz: 0.126, profile: (a) => (Math.cos(a) > 0.56 ? 0.55 : 1.04) },
    { y: 0.11, rx: 0.184, rz: 0.136, profile: (a) => (Math.cos(a) > 0.54 ? 0.52 : 1.06) },
    { y: 0.21, rx: 0.208, rz: 0.150, profile: (a) => (Math.cos(a) > 0.50 ? 0.50 : 1.08) },
  ], 28);
  addPart(spine, waistFurGeo, matFur, outThick);

  // -------------------------------------------------------------------------
  // CHEST: V-taper bare sternum + bulging crimson fur pecs, lats & fur tufts
  // -------------------------------------------------------------------------
  // Bare-skin center sternum/chest base
  const chestCoreGeo = createLoft([
    { y: 0.00, rx: 0.188, rz: 0.138 },
    { y: 0.12, rx: 0.236, rz: 0.162, profile: (a) => 1 + 0.10 * Math.pow(Math.max(0, Math.cos(a)), 2) },
    { y: 0.22, rx: 0.222, rz: 0.138 },
    { y: 0.265, rx: 0.132, rz: 0.102 },
  ], 24);
  addPart(chest, chestCoreGeo, matSkin, outThick);

  // Sculpted upper bare-skin pecs (center peeking cleanly out of red fur!)
  const pecGeo = new THREE.SphereGeometry(0.115, 16, 12);
  addPart(chest, pecGeo, matSkin, null, [0.068, 0.135, 0.095], [0, 0.22, -0.05], [1.02, 0.72, 0.58]);
  addPart(chest, pecGeo, matSkin, null, [-0.068, 0.135, 0.095], [0, -0.22, 0.05], [1.02, 0.72, 0.58]);

  // Sculpted crimson Saiyan fur outer torso shells (iconic V-cut leaving bare front center!)
  const furPecShellGeo = createLoft([
    { y: 0.00, rx: 0.204, rz: 0.144, profile: (a) => (Math.cos(a) > 0.62 ? 0.50 : 1.04) },
    { y: 0.10, rx: 0.252, rz: 0.172, profile: (a) => (Math.cos(a) > 0.62 ? 0.54 : 1.04) },
    { y: 0.20, rx: 0.246, rz: 0.154, profile: (a) => (Math.cos(a) > 0.56 ? 0.48 : 1.06) },
    { y: 0.255, rx: 0.152, rz: 0.116, profile: (a) => (Math.cos(a) > 0.42 ? 0.44 : 1.02) },
  ], 32, false, false);
  addPart(chest, furPecShellGeo, matFur, outThick);

  // Muscular crimson-furred outer pec pads for heroic fighter depth
  addPart(chest, pecGeo, matFur, null, [0.152, 0.148, 0.072], [0, 0.48, 0.10], [0.92, 0.72, 0.54]);
  addPart(chest, pecGeo, matFur, null, [-0.152, 0.148, 0.072], [0, -0.48, -0.10], [0.92, 0.72, 0.54]);

  // Sloping crimson trapezius muscles blending shoulders to neck (NO collar torus!)
  const trapGeo = new THREE.SphereGeometry(0.11, 14, 10);
  addPart(chest, trapGeo, matFurDeep, outThick, [0.12, 0.238, -0.02], [0, 0, -0.35], [1.22, 0.62, 0.85]);
  addPart(chest, trapGeo, matFurDeep, outThick, [-0.12, 0.238, -0.02], [0, 0, 0.35], [1.22, 0.62, 0.85]);

  // Soft feathered crimson fur border locks tucked flush along outer pec contour
  const tuftGeo = createFurTuft(0.048, 0.022);
  for (let side of [-1, 1]) {
    for (let k = 0; k < 6; k++) {
      const yy = 0.022 + k * 0.040;
      const xx = side * (0.118 + k * 0.011);
      const zz = 0.112 + (k >= 2 && k <= 4 ? 0.016 : 0.004);
      addPart(chest, tuftGeo, matFur, null, [xx, yy, zz], [0.22, side * 0.48, side * 1.44], [0.90, 0.72, 0.48]);
    }
  }

  // -------------------------------------------------------------------------
  // NECK (blended seamlessly inside head & trapezius, zero collar outline seam!)
  // -------------------------------------------------------------------------
  const neckGeo = createLoft([
    { y: -0.04, rx: 0.084, rz: 0.076 },
    { y: 0.045, rx: 0.068, rz: 0.066 },
    { y: 0.115, rx: 0.060, rz: 0.058 },
    { y: 0.155, rx: 0.054, rz: 0.052 },
  ], 18, false, false);
  addPart(neck, neckGeo, matSkin, outThick);
  // Subtle sculpted sternocleidomastoid neck tendons
  const tendonGeo = createLoft([
    { y: 0.0, rx: 0.016, rz: 0.010 },
    { y: 0.065, rx: 0.014, rz: 0.009 },
    { y: 0.12, rx: 0.012, rz: 0.008 },
  ], 8, false, false);
  addPart(neck, tendonGeo, matSkin, null, [0.028, 0.005, 0.054], [-0.08, 0.25, -0.34]);
  addPart(neck, tendonGeo, matSkin, null, [-0.028, 0.005, 0.054], [-0.08, -0.25, 0.34]);

  // -------------------------------------------------------------------------
  // HEAD: Unified FighterZ Anime Cranium, V-Jaw, Face Detail Map, Eyes, Brows, Nose, Mouth
  // -------------------------------------------------------------------------
  const headGeo = createAnimeHeadGeo();
  addPart(head, headGeo, matHead, outThick);

  // Sleek un-outlined angular FighterZ anime nose tip wedge blended smoothly into face
  const noseGeo = createAnimeNoseGeo();
  addPart(head, noseGeo, matSkin, null, [0, -0.004, 0.121], [0.04, 0, 0], [0.95, 1.0, 0.90]);

  // Sculpted anime ears with inner conch depression
  addPart(head, createAnimeEarGeo(true), matSkin, outThin, [0.116, 0.018, -0.002], [0.04, 0.32, -0.14]);
  addPart(head, createAnimeEarGeo(false), matSkin, outThin, [-0.116, 0.018, -0.002], [0.04, -0.32, 0.14]);

  // High-res curved FighterZ golden-amber SSJ4 eyes + rectangular crimson eyeliner
  const eyeGeo = createCurvedFacePatch(0.070, 0.038, 4.4, 0.6);
  addPart(head, eyeGeo, matEyeL, null, [0.043, 0.025, 0.126], [-0.02, 0.25, 0.0]);
  addPart(head, eyeGeo, matEyeR, null, [-0.043, 0.025, 0.126], [-0.02, -0.25, 0.0]);

  // Fierce tapered 3D curved Saiyan brow blades angled down into angry V-furrow
  addPart(head, createBrowBlade(true), matHair, null, [0, -0.004, 0.007]);
  addPart(head, createBrowBlade(false), matHair, null, [0, -0.004, 0.007]);

  // Curved clenched battle-grit teeth mouth (angled -0.15 rad to sit flush on jaw slope!)
  const mouthGritGeo = createCurvedFacePatch(0.062, 0.032, 3.6, 0.9);
  const mouthGrit = addPart(head, mouthGritGeo, matMouthGrit, null, [0, -0.045, 0.129], [-0.15, 0, 0]);

  // Curved wide screaming battle-roar mouth (activates on Kamehameha shout!)
  const mouthRoarGeo = createCurvedFacePatch(0.070, 0.052, 3.4, 0.8);
  const mouthRoar = addPart(head, mouthRoarGeo, matMouthRoar, null, [0, -0.047, 0.129], [-0.15, 0, 0]);
  mouthRoar.visible = false;

  // Keep jaw bone cleanly mounted (no separate floating double-chin seam!)
  jaw.userData.rest.set(0, -0.042, 0.032);

  // -------------------------------------------------------------------------
  // ICONIC WILD FIGHTERZ / DBGT SSJ4 CHARCOAL-BLACK HAIR + CASCADING MANE
  // -------------------------------------------------------------------------
  const hairCap = new THREE.SphereGeometry(0.132, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.56);
  addPart(head, hairCap, matHair, outHair, [0, 0.064, -0.034], [-0.48, 0, 0], [1.05, 1.06, 1.12]);

  // Bold FighterZ forehead bangs + thick sweeping jaw/cheek framing locks!
  const bangs = [
    // Iconic thick left-of-center sweeping bang dipping sharply beside brow
    { pts: [[-0.018, 0.152, 0.046], [-0.048, 0.130, 0.122], [-0.066, 0.078, 0.144], [-0.048, 0.018, 0.138]], w: 0.048, d: 0.028 },
    // Secondary bold central inner bang framing furrow (seals hairline cleanly!)
    { pts: [[0.016, 0.148, 0.048], [0.008, 0.124, 0.120], [-0.008, 0.084, 0.138], [-0.024, 0.052, 0.136]], w: 0.036, d: 0.022 },
    // Thick sweeping viewer-left outer brow/temple bang
    { pts: [[0.050, 0.144, 0.042], [0.088, 0.114, 0.108], [0.114, 0.052, 0.108], [0.104, -0.008, 0.092]], w: 0.042, d: 0.025 },
    // Thick sweeping right temple bang
    { pts: [[-0.058, 0.142, 0.040], [-0.094, 0.108, 0.104], [-0.116, 0.048, 0.102], [-0.108, -0.012, 0.086]], w: 0.042, d: 0.025 },
    // Iconic long thick SSJ4 cheek-framing locks sweeping down onto crimson chest fur!
    { pts: [[0.102, 0.104, 0.022], [0.142, 0.040, 0.062], [0.132, -0.056, 0.072], [0.098, -0.155, 0.066], [0.072, -0.255, 0.072]], w: 0.044, d: 0.026, segs: 14 },
    { pts: [[-0.102, 0.104, 0.022], [-0.142, 0.040, 0.062], [-0.132, -0.056, 0.072], [-0.098, -0.155, 0.066], [-0.072, -0.255, 0.072]], w: 0.044, d: 0.026, segs: 14 },
    // Outer cheek/sideburn volume locks
    { pts: [[0.110, 0.088, -0.010], [0.162, 0.030, 0.024], [0.168, -0.064, 0.030], [0.150, -0.175, 0.034]], w: 0.042, d: 0.024 },
    { pts: [[-0.110, 0.088, -0.010], [-0.162, 0.030, 0.024], [-0.168, -0.064, 0.030], [-0.150, -0.175, 0.034]], w: 0.042, d: 0.024 },
  ];
  createManeSet(head, matHair, outHair, bangs);

  // Dense multi-tiered FighterZ spiky SSJ4 crown fan (broad layered blades!)
  const crown = [
    // Hero upper-left/right iconic sweeping crest
    { pts: [[0.03, 0.13, 0.01], [0.08, 0.24, -0.01], [0.13, 0.35, -0.06], [0.16, 0.44, -0.12]], w: 0.078, d: 0.044 },
    { pts: [[-0.02, 0.14, 0.00], [-0.09, 0.25, -0.03], [-0.16, 0.35, -0.08], [-0.21, 0.42, -0.16]], w: 0.078, d: 0.044 },
    { pts: [[0.06, 0.12, 0.01], [0.18, 0.21, -0.02], [0.32, 0.27, -0.07], [0.46, 0.25, -0.14]], w: 0.080, d: 0.044 },
    { pts: [[-0.06, 0.12, 0.01], [-0.18, 0.21, -0.02], [-0.32, 0.26, -0.07], [-0.46, 0.22, -0.14]], w: 0.080, d: 0.044 },
    // Mid lateral blazing SSJ4 fan spikes
    { pts: [[0.08, 0.09, -0.02], [0.23, 0.14, -0.05], [0.39, 0.12, -0.10], [0.51, 0.04, -0.16]], w: 0.074, d: 0.040 },
    { pts: [[-0.08, 0.09, -0.02], [-0.23, 0.14, -0.05], [-0.39, 0.12, -0.10], [-0.51, 0.04, -0.16]], w: 0.074, d: 0.040 },
    { pts: [[0.09, 0.06, -0.04], [0.23, 0.05, -0.09], [0.37, -0.03, -0.15], [0.47, -0.13, -0.22]], w: 0.068, d: 0.036 },
    { pts: [[-0.09, 0.06, -0.04], [-0.23, 0.05, -0.09], [-0.37, -0.03, -0.15], [-0.47, -0.13, -0.22]], w: 0.068, d: 0.036 },
    // Lower side flare spikes framing shoulders
    { pts: [[0.10, 0.02, -0.05], [0.22, -0.03, -0.10], [0.33, -0.13, -0.15], [0.40, -0.24, -0.20]], w: 0.060, d: 0.032 },
    { pts: [[-0.10, 0.02, -0.05], [-0.22, -0.03, -0.10], [-0.33, -0.13, -0.15], [-0.40, -0.24, -0.20]], w: 0.060, d: 0.032 },
    // Back depth volume spikes (full silhouette from 3/4 & side!)
    { pts: [[0.00, 0.11, -0.05], [0.02, 0.21, -0.16], [0.04, 0.28, -0.29], [0.06, 0.26, -0.44]], w: 0.084, d: 0.048 },
    { pts: [[0.07, 0.10, -0.06], [0.16, 0.17, -0.18], [0.26, 0.16, -0.31], [0.36, 0.09, -0.43]], w: 0.072, d: 0.040 },
    { pts: [[-0.07, 0.10, -0.06], [-0.16, 0.17, -0.18], [-0.26, 0.16, -0.31], [-0.36, 0.09, -0.43]], w: 0.072, d: 0.040 },
    { pts: [[0.05, 0.15, -0.03], [0.12, 0.29, -0.12], [0.19, 0.37, -0.22], [0.24, 0.39, -0.33]], w: 0.066, d: 0.036 },
    { pts: [[-0.05, 0.15, -0.03], [-0.12, 0.29, -0.12], [-0.19, 0.37, -0.22], [-0.24, 0.39, -0.33]], w: 0.066, d: 0.036 },
  ];
  createManeSet(head, matHair, outHair, crown);

  // Secondary animated cascading SSJ4 mane locks (whip dramatically in beam wind!)
  createManeSet(maneL, matHair, outHair, [
    { pts: [[0, 0.04, 0], [0.09, -0.08, -0.02], [0.15, -0.23, -0.03], [0.18, -0.39, 0.01]], w: 0.062, d: 0.034 },
    { pts: [[0, 0.02, -0.04], [0.11, -0.12, -0.09], [0.18, -0.29, -0.12], [0.22, -0.46, -0.10]], w: 0.066, d: 0.036 },
    { pts: [[0, 0.00, 0.02], [0.06, -0.12, 0.05], [0.09, -0.27, 0.05], [0.08, -0.39, 0.08]], w: 0.046, d: 0.026 },
  ]);
  createManeSet(maneR, matHair, outHair, [
    { pts: [[0, 0.04, 0], [-0.09, -0.08, -0.02], [-0.15, -0.23, -0.03], [-0.18, -0.39, 0.01]], w: 0.062, d: 0.034 },
    { pts: [[0, 0.02, -0.04], [-0.11, -0.12, -0.09], [-0.18, -0.29, -0.12], [-0.22, -0.46, -0.10]], w: 0.066, d: 0.036 },
    { pts: [[0, 0.00, 0.02], [-0.06, -0.12, 0.05], [-0.09, -0.27, 0.05], [-0.08, -0.39, 0.08]], w: 0.046, d: 0.026 },
  ]);
  createManeSet(maneBack, matHair, outHair, [
    { pts: [[0.0, 0.02, 0.0], [0.0, -0.18, -0.09], [0.02, -0.40, -0.15], [0.03, -0.66, -0.14]], w: 0.096, d: 0.052 },
    { pts: [[0.08, 0.01, -0.01], [0.15, -0.18, -0.10], [0.20, -0.38, -0.16], [0.24, -0.62, -0.15]], w: 0.078, d: 0.042 },
    { pts: [[-0.08, 0.01, -0.01], [-0.15, -0.18, -0.10], [-0.20, -0.38, -0.16], [-0.24, -0.62, -0.15]], w: 0.078, d: 0.042 },
    { pts: [[0.05, 0.04, -0.02], [0.14, -0.12, -0.16], [0.20, -0.29, -0.26], [0.24, -0.49, -0.34]], w: 0.070, d: 0.036 },
    { pts: [[-0.05, 0.04, -0.02], [-0.14, -0.12, -0.16], [-0.20, -0.29, -0.26], [-0.24, -0.49, -0.34]], w: 0.070, d: 0.036 },
  ]);

  // -------------------------------------------------------------------------
  // ARMS (Crimson fur musculature + royal blue wristbands + 5-finger cupped hands)
  // -------------------------------------------------------------------------
  function populateArm(shoulder, upper, fore, hand, isLeft) {
    const s = isLeft ? 1 : -1;
    // Sculpted anatomical tapered deltoid loft (no balloon sphere!)
    const deltGeo = createLoft([
      { y: -0.085, rx: 0.072, rz: 0.074 },
      { y: -0.015, rx: 0.098, rz: 0.094, profile: (a) => 1 + 0.06 * Math.abs(Math.sin(a)) },
      { y: 0.058, rx: 0.084, rz: 0.082 },
      { y: 0.092, rx: 0.044, rz: 0.048 },
    ], 16);
    addPart(shoulder, deltGeo, matFur, outThick, [s * 0.036, 0.004, 0], [0, 0, s * 0.14]);
    for (let t = 0; t < 3; t++) {
      addPart(shoulder, tuftGeo, matFurDeep, outThin, [s * (0.098 - t * 0.008), -0.065 + t * 0.015, (t - 1) * 0.032], [0.15 * (t - 1), 0, s * 2.55], [0.72, 0.76, 0.65]);
    }

    // Sculpted bicep/tricep upper arm (-Y)
    const uGeo = createLoft([
      { y: 0.02, rx: 0.088, rz: 0.088 },
      { y: -0.14, rx: 0.084, rz: 0.090, profile: (a) => 1 + 0.08 * Math.pow(Math.max(0, Math.cos(a)), 2) },
      { y: -0.29, rx: 0.068, rz: 0.070 },
    ], 16);
    addPart(upper, uGeo, matFur, outThick);

    // Muscular forearm tapering into blue wristband (-Y)
    const fGeo = createLoft([
      { y: 0.02, rx: 0.072, rz: 0.072 },
      { y: -0.09, rx: 0.076, rz: 0.078 },
      { y: -0.19, rx: 0.058, rz: 0.060 },
    ], 16);
    addPart(fore, fGeo, matFur, outThick);

    // Fur cuff tuft ring where forearm meets blue wristband
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      addPart(fore, tuftGeo, matFurDeep, null, [Math.sin(a) * 0.056, -0.175, Math.cos(a) * 0.056], [Math.cos(a) * 0.55 + Math.PI, 0, -Math.sin(a) * 0.55], [0.7, 0.52, 0.7]);
    }

    // Iconic royal blue cloth wristband
    const wGeo = createLoft([
      { y: -0.185, rx: 0.064, rz: 0.064 },
      { y: -0.228, rx: 0.060, rz: 0.061, profile: (a) => 1 + 0.03 * Math.sin(a * 8) },
      { y: -0.268, rx: 0.058, rz: 0.058 },
    ], 18);
    addPart(fore, wGeo, matWrist, outThick);

    // Bare-skin palm + 5 articulated fingers curved into a Kamehameha cup!
    // Palm normal faces inward (-s on X) so opposing hands cradle the orb naturally
    const palmGeo = new THREE.BoxGeometry(0.036, 0.088, 0.076);
    addPart(hand, palmGeo, matSkin, outThin, [0, -0.044, 0]);

    const fGeo1 = new THREE.CapsuleGeometry(0.0115, 0.042, 4, 8);
    const fGeo2 = new THREE.CapsuleGeometry(0.010, 0.032, 4, 8);
    for (let fi = 0; fi < 4; fi++) {
      const zOff = (fi - 1.5) * 0.0185;
      const lenScale = fi === 1 || fi === 2 ? 1.08 : fi === 0 ? 0.94 : 0.84;
      const g1 = new THREE.Group();
      g1.position.set(-s * 0.004, -0.084, zOff);
      g1.rotation.z = -s * 0.42; // curl inward toward orb
      addPart(g1, fGeo1, matSkin, outThin, [0, -0.022 * lenScale, 0], null, [1, lenScale, 1]);
      addPart(g1, fGeo2, matSkin, outThin, [-s * 0.012, -0.052 * lenScale, 0], [0, 0, -s * 0.55], [1, lenScale, 1]);
      hand.add(g1);
    }

    // Thumb angled up-forward to cradle the Kamehameha sphere
    const thumbG = new THREE.Group();
    thumbG.position.set(-s * 0.014, -0.036, 0.038);
    thumbG.rotation.set(0.65, 0, -s * 0.48);
    addPart(thumbG, fGeo1, matSkin, outThin, [0, -0.024, 0], null, [1.1, 0.95, 1.1]);
    hand.add(thumbG);

    const anchor = new THREE.Object3D();
    anchor.name = isLeft ? 'palmAnchorL' : 'palmAnchorR';
    anchor.position.set(-s * 0.048, -0.068, 0.012);
    hand.add(anchor);
    return anchor;
  }

  const palmAnchorL = populateArm(shoulderL, upperArmL, foreArmL, handL, true);
  const palmAnchorR = populateArm(shoulderR, upperArmR, foreArmR, handR, false);

  // -------------------------------------------------------------------------
  // LEGS: Baggy pleated golden-ochre DBGT gi pants + Seamless knee puff + Boots
  // -------------------------------------------------------------------------
  function populateLeg(thigh, shin, foot) {
    // Wide flared martial-arts baggy thigh
    const tGeo = createLoft([
      { y: 0.04, rx: 0.125, rz: 0.125 },
      { y: -0.14, rx: 0.148, rz: 0.145, profile: (a) => 1 + 0.08 * Math.sin(a * 5) },
      { y: -0.32, rx: 0.142, rz: 0.136, profile: (a) => 1 + 0.09 * Math.cos(a * 4) },
      { y: -0.44, rx: 0.105, rz: 0.105 },
    ], 18);
    addPart(thigh, tGeo, matPants, outThick);

    // Seamless baggy knee-gather cloth puff (eliminates knee bend seam!)
    addPart(shin, new THREE.SphereGeometry(0.118, 14, 12), matPants, outThick, [0, 0.01, 0.01], null, [1.0, 0.92, 1.05]);

    // Baggy knee-to-ankle lower pant leg billowing above boot cuff
    const sGeo = createLoft([
      { y: 0.03, rx: 0.106, rz: 0.104 },
      { y: -0.15, rx: 0.124, rz: 0.124, profile: (a) => 1 + 0.09 * Math.sin(a * 6) },
      { y: -0.28, rx: 0.112, rz: 0.112, profile: (a) => 1 + 0.07 * Math.cos(a * 5) },
      { y: -0.35, rx: 0.082, rz: 0.082 },
    ], 18);
    addPart(shin, sGeo, matPants, outThick);

    // Teal ankle wrap / cuff + gold trim band
    const wrapGeo = createLoft([
      { y: -0.31, rx: 0.080, rz: 0.080 },
      { y: -0.39, rx: 0.076, rz: 0.078 },
    ], 16);
    addPart(shin, wrapGeo, matSash, outThick);
    addPart(shin, new THREE.TorusGeometry(0.077, 0.012, 6, 16), matGold, null, [0, -0.39, 0], [Math.PI / 2, 0, 0]);

    // Grounded martial-arts dark boot (exact sole at y = -0.08 so foot rests at world y = 0!)
    const bootGeo = new THREE.BoxGeometry(0.118, 0.080, 0.235);
    addPart(foot, bootGeo, matBoot, outThick, [0, -0.040, 0.055]);
    const toeGeo = new THREE.SphereGeometry(0.062, 12, 8);
    addPart(foot, toeGeo, matBoot, outThin, [0, -0.046, 0.145], null, [0.95, 0.56, 1.15]);
    // Golden boot center stripe
    addPart(foot, new THREE.BoxGeometry(0.022, 0.026, 0.18), matGold, null, [0, -0.008, 0.085]);
  }

  populateLeg(thighL, shinL, footL);
  populateLeg(thighR, shinR, footR);

  // -------------------------------------------------------------------------
  // 6-SEGMENT CRIMSON SSJ4 TAIL
  // -------------------------------------------------------------------------
  const tailBones = [tail0, tail1, tail2, tail3, tail4, tail5];
  const tailSpecs = [
    { r0: 0.058, r1: 0.052, len: 0.21, dy: 0.0, dz: -0.20 },
    { r0: 0.052, r1: 0.048, len: 0.21, dy: 0.03, dz: -0.20 },
    { r0: 0.048, r1: 0.044, len: 0.20, dy: 0.06, dz: -0.19 },
    { r0: 0.044, r1: 0.040, len: 0.19, dy: 0.09, dz: -0.17 },
    { r0: 0.040, r1: 0.035, len: 0.18, dy: 0.10, dz: -0.15 },
    { r0: 0.035, r1: 0.012, len: 0.20, dy: 0.10, dz: -0.16 },
  ];
  tailSpecs.forEach((sp, idx) => {
    const geo = new THREE.CylinderGeometry(sp.r1, sp.r0, sp.len, 10);
    // Align cylinder along vector (0, dy, dz) from joint pivot
    const dir = new THREE.Vector3(0, sp.dy, sp.dz).normalize();
    geo.quaternion ? null : null;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    geo.applyQuaternion(q);
    geo.translate(dir.x * sp.len * 0.5, dir.y * sp.len * 0.5, dir.z * sp.len * 0.5);
    addPart(tailBones[idx], geo, matFur, outThin);
    if (idx === 5) {
      // Jagged fluffy crimson tail tip
      const tip = createFurTuft(0.085, 0.030);
      tip.applyQuaternion(q);
      addPart(tailBones[idx], tip, matFurDeep, outThin, [dir.x * sp.len * 0.85, dir.y * sp.len * 0.85, dir.z * sp.len * 0.85]);
    }
  });

  // -------------------------------------------------------------------------
  // Expression controller (clenched battle grit during charge, wide roar on blast!)
  // -------------------------------------------------------------------------
  function updateMouth(openAmt) {
    const a = Math.max(0, Math.min(1, openAmt));
    const roaring = a > 0.22;
    mouthGrit.visible = !roaring;
    mouthRoar.visible = roaring;
    if (roaring) {
      const s = (a - 0.22) / 0.78;
      mouthRoar.scale.set(0.92 + s * 0.22, 0.56 + s * 0.62, 1);
      mouthRoar.position.y = -0.049 - s * 0.008;
    } else {
      mouthGrit.scale.set(1.0 + a * 0.14, 1.0 + a * 0.22, 1);
    }
  }

  return {
    root,
    boneMap,
    boneList,
    palmAnchorL,
    palmAnchorR,
    sharedUniforms: shared,
    updateMouth,
    materials: { matFur, matSkin, matHair, matPants, matSash, matWrist, matBoot, matGold },
  };
}
