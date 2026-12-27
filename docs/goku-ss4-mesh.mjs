// Sculpted Anime Son Goku Super Saiyan 4 (Dragon Ball GT) + 26-Bone SE(3) Rig.
// Built procedurally for razor-sharp Dragon Ball FighterZ / Sparking! ZERO cel shading,
// inverted-hull comic ink outlines, exposed bare chest & 6-pack abs framed by crimson fur,
// wild bladed jet-black SSJ4 mane, fierce golden eyes + crimson eyeliner, articulated screaming jaw,
// 5-finger cupped hands, golden-ochre baggy gi pants, teal obi sash, and 6-segment crimson tail.

import * as THREE from 'three';

// ---------------------------------------------------------------------------
// High-Res Alpha-Masked DBGT SSJ4 Anime Eye Generator (512x256 per eye)
// Includes fierce black lash wing, clean almond sclera, large golden iris,
// crisp catchlights, and seamless painted crimson SSJ4 lower eyeliner!
// ---------------------------------------------------------------------------
function makeSSJ4EyeTexture(isLeft) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 512, 256);

  // Mirror canvas horizontally for right eye (-X) so inner corner points to nose!
  g.save();
  if (!isLeft) {
    g.translate(512, 0);
    g.scale(-1, 1);
  }

  // Painted seamless crimson-red SSJ4 lower/outer eyeliner wing (DBGT signature)
  g.beginPath();
  g.moveTo(42, 74);
  g.quadraticCurveTo(18, 128, 80, 178);
  g.quadraticCurveTo(255, 240, 446, 206);
  g.quadraticCurveTo(474, 198, 466, 170);
  g.quadraticCurveTo(260, 204, 118, 152);
  g.quadraticCurveTo(72, 126, 78, 76);
  g.closePath();
  g.fillStyle = '#bd0c28';
  g.fill();

  // Sharp dark ink outer contour under red eyeliner
  g.strokeStyle = '#2d020b';
  g.lineWidth = 6;
  g.lineJoin = 'round';
  g.stroke();

  // Clean trapezoidal-almond white sclera (NO white rectangle corners!)
  g.save();
  g.beginPath();
  g.moveTo(76, 86);
  g.quadraticCurveTo(250, 58, 456, 118);
  g.quadraticCurveTo(458, 162, 434, 180);
  g.quadraticCurveTo(258, 204, 114, 152);
  g.closePath();
  g.fillStyle = '#f8f9ff';
  g.fill();
  g.clip();

  // Subtle top eyelid shadow band across sclera
  const sh = g.createLinearGradient(0, 56, 0, 134);
  sh.addColorStop(0, 'rgba(26, 10, 22, 0.36)');
  sh.addColorStop(1, 'rgba(26, 10, 22, 0)');
  g.fillStyle = sh;
  g.fillRect(0, 56, 512, 82);

  // Large intense golden-amber SSJ4 iris (~68% of eye height!)
  const cx = 296, cy = 128;
  g.beginPath();
  g.ellipse(cx, cy, 74, 78, 0, 0, Math.PI * 2);
  g.fillStyle = '#330b06';
  g.fill();

  const iris = g.createRadialGradient(cx, cy + 16, 10, cx, cy, 68);
  iris.addColorStop(0, '#fff480');
  iris.addColorStop(0.52, '#ffbe18');
  iris.addColorStop(0.86, '#de7c00');
  iris.addColorStop(1, '#6e2400');
  g.beginPath();
  g.ellipse(cx, cy, 66, 70, 0, 0, Math.PI * 2);
  g.fillStyle = iris;
  g.fill();

  // Fine anime iris radial highlights
  g.strokeStyle = 'rgba(255, 250, 188, 0.38)';
  g.lineWidth = 3;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * 26, cy + Math.sin(a) * 28);
    g.lineTo(cx + Math.cos(a) * 62, cy + Math.sin(a) * 64);
    g.stroke();
  }

  // Sharp fierce black Saiyan pupil
  g.beginPath();
  g.ellipse(cx + 4, cy - 2, 23, 25, 0, 0, Math.PI * 2);
  g.fillStyle = '#07050a';
  g.fill();

  // Luminous golden lower bounce crescent
  g.beginPath();
  g.arc(cx, cy + 6, 48, Math.PI * 0.16, Math.PI * 0.84);
  g.strokeStyle = 'rgba(255, 248, 175, 0.78)';
  g.lineWidth = 9;
  g.stroke();

  // Razor crisp white anime specular catchlights
  g.beginPath();
  g.ellipse(cx - 28, cy - 26, 16, 13, -0.35, 0, Math.PI * 2);
  g.fillStyle = '#ffffff';
  g.fill();
  g.beginPath();
  g.arc(cx + 26, cy + 26, 7, 0, Math.PI * 2);
  g.fill();
  g.restore();

  // Bold fierce angled black upper eyelid lash + outer wing
  g.beginPath();
  g.moveTo(32, 68);
  g.quadraticCurveTo(240, 32, 476, 108);
  g.lineTo(462, 132);
  g.quadraticCurveTo(244, 68, 68, 98);
  g.closePath();
  g.fillStyle = '#09070d';
  g.fill();

  g.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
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
  uniform sampler2D uTexMap;
  uniform vec3 uKeyDir;
  uniform vec3 uRimDir;
  uniform vec3 uKiPos;
  uniform vec3 uKiColor;
  uniform float uKiStrength;
  uniform vec3 uAuraColor;
  uniform float uAuraStrength;
  uniform float uTime;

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
      baseCol *= tex;
      shCol *= tex;
      deepCol *= tex;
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

    // Crisp anime specular / hair halo band
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), uSpecPower);
    float celSpec = smoothstep(0.58, 0.66, spec) * uSpecStrength;
    col += uHighlightColor * celSpec * 0.52;

    // Stylized backlight rim (razor edge only)
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = 1.0 - ndv;
    float rimMask = smoothstep(0.72, 0.82, fresnel) * smoothstep(-0.08, 0.45, dot(N, normalize(uRimDir)));
    col += uHighlightColor * rimMask * uRimStrength * 0.42;

    // Restrained Kamehameha Ki bounce light (scaled by uKiMul so jet-black hair stays black!)
    vec3 toKi = uKiPos - vPosW;
    float dist = length(toKi);
    vec3 Lki = toKi / max(dist, 0.001);
    float atten = 1.0 / (1.0 + dist * dist * 1.15);
    float kiNdl = max(dot(N, Lki), 0.0);
    float kiEdge = smoothstep(0.62, 0.84, fresnel) * (0.25 + 0.75 * kiNdl);
    float kiPower = min(uKiStrength, 1.0) * atten * uKiMul;
    col += uKiColor * kiEdge * kiPower * 0.45;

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
      uTexMap: { value: opts.tex || null },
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

// Build iconic sculpted curved crimson eyeliner wing
function createEyelinerArc(isLeft) {
  const s = isLeft ? 1 : -1;
  const pts = [
    new THREE.Vector3(s * 0.019, 0.015, 0.128),
    new THREE.Vector3(s * 0.036, 0.009, 0.126),
    new THREE.Vector3(s * 0.056, 0.012, 0.119),
    new THREE.Vector3(s * 0.073, 0.025, 0.106),
    new THREE.Vector3(s * 0.082, 0.044, 0.089),
  ];
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, 10, 0.0052, 5, false);
  return geo;
}

// Build curved upper lid dark lash line
function createUpperLash(isLeft) {
  const s = isLeft ? 1 : -1;
  const pts = [
    new THREE.Vector3(s * 0.018, 0.025, 0.128),
    new THREE.Vector3(s * 0.039, 0.036, 0.125),
    new THREE.Vector3(s * 0.062, 0.039, 0.114),
    new THREE.Vector3(s * 0.076, 0.038, 0.100),
  ];
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 10, 0.0044, 5, false);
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

  // Canonical Dragon Ball GT SSJ4 Palette (rich saturated linear-safe contrast)
  const matFur = createAnimeCelMaterial(shared, {
    base: '#b80f2e', shadow: '#620518', deep: '#2c020a', highlight: '#ff4268',
    specPower: 22, specStrength: 0.20, rimStrength: 0.60, furPattern: 1.0,
  });
  const matFurDeep = createAnimeCelMaterial(shared, {
    base: '#8d0a22', shadow: '#4a0411', deep: '#210107', highlight: '#db2a4f',
    specPower: 22, specStrength: 0.16, rimStrength: 0.55, furPattern: 1.0,
  });
  const matSkin = createAnimeCelMaterial(shared, {
    base: '#e5a474', shadow: '#ad653f', deep: '#743b21', highlight: '#ffd5b2',
    specPower: 30, specStrength: 0.10, rimStrength: 0.35,
  });
  const matHair = createAnimeCelMaterial(shared, {
    base: '#0d0f15', shadow: '#05060a', deep: '#020204', highlight: '#4c6ea8',
    specPower: 52, specStrength: 0.62, rimStrength: 0.45, kiMul: 0.14, doubleSide: true,
  });
  const matPants = createAnimeCelMaterial(shared, {
    base: '#d99116', shadow: '#874c08', deep: '#452202', highlight: '#ffd05c',
    specPower: 24, specStrength: 0.16, rimStrength: 0.42, clothFolds: 1.0,
  });
  const matSash = createAnimeCelMaterial(shared, {
    base: '#129bb5', shadow: '#084f69', deep: '#042533', highlight: '#5cdaf0',
    specPower: 26, specStrength: 0.24, rimStrength: 0.52, clothFolds: 1.0, doubleSide: true,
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
  const matEyeL = new THREE.MeshBasicMaterial({ map: eyeTexL, transparent: true, alphaTest: 0.08, side: THREE.FrontSide });
  const matEyeR = new THREE.MeshBasicMaterial({ map: eyeTexR, transparent: true, alphaTest: 0.08, side: THREE.FrontSide });
  const matMouthIn = new THREE.MeshBasicMaterial({ color: 0x3b0b12, side: THREE.DoubleSide });
  const matTeeth = new THREE.MeshBasicMaterial({ color: 0xf7f5f0, side: THREE.DoubleSide });

  const outThick = createOutlineMaterial(0.0068, '#07030a');
  const outThin = createOutlineMaterial(0.0042, '#07030a');
  const outHair = createOutlineMaterial(0.0048, '#030206');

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
    { y: 0.00, rx: 0.206, rz: 0.146 },
    { y: 0.10, rx: 0.252, rz: 0.172, profile: (a) => (Math.cos(a) > 0.62 ? 0.56 : 1.04) },
    { y: 0.20, rx: 0.246, rz: 0.154, profile: (a) => (Math.cos(a) > 0.56 ? 0.50 : 1.06) },
    { y: 0.255, rx: 0.152, rz: 0.116, profile: (a) => (Math.cos(a) > 0.42 ? 0.45 : 1.02) },
  ], 32);
  addPart(chest, furPecShellGeo, matFur, outThick);

  // Muscular crimson-furred outer pec pads for heroic fighter depth
  addPart(chest, pecGeo, matFur, outThin, [0.138, 0.142, 0.088], [0, 0.42, 0.12], [0.95, 0.78, 0.66]);
  addPart(chest, pecGeo, matFur, outThin, [-0.138, 0.142, 0.088], [0, -0.42, -0.12], [0.95, 0.78, 0.66]);

  // Sloping crimson trapezius muscles blending shoulders to neck (NO collar torus!)
  const trapGeo = new THREE.SphereGeometry(0.11, 14, 10);
  addPart(chest, trapGeo, matFurDeep, outThick, [0.12, 0.238, -0.02], [0, 0, -0.35], [1.22, 0.62, 0.85]);
  addPart(chest, trapGeo, matFurDeep, outThick, [-0.12, 0.238, -0.02], [0, 0, 0.35], [1.22, 0.62, 0.85]);

  // Jagged SSJ4 fur tufts lining the bare chest V-border
  const tuftGeo = createFurTuft(0.068, 0.025);
  for (let side of [-1, 1]) {
    for (let k = 0; k < 5; k++) {
      const yy = 0.03 + k * 0.048;
      const xx = side * (0.072 + k * 0.014);
      const zz = 0.135 + (k === 2 || k === 3 ? 0.024 : 0.01);
      addPart(chest, tuftGeo, matFurDeep, outThin, [xx, yy, zz], [0.25, 0, side * 1.18], [0.95, 0.9 + k * 0.05, 0.7]);
    }
  }

  // -------------------------------------------------------------------------
  // NECK
  // -------------------------------------------------------------------------
  const neckGeo = createLoft([
    { y: -0.02, rx: 0.078, rz: 0.072 },
    { y: 0.055, rx: 0.066, rz: 0.064 },
    { y: 0.125, rx: 0.060, rz: 0.058 },
  ], 16);
  addPart(neck, neckGeo, matSkin, outThick);

  // -------------------------------------------------------------------------
  // HEAD: Sharp Anime Cranium, Nose, Ears, Fierce Golden Eyes, Crimson Eyeliner, Jaw
  // -------------------------------------------------------------------------
  const headGeo = createLoft([
    { y: -0.060, rx: 0.068, rz: 0.095, cz: 0.018 },
    { y: -0.020, rx: 0.098, rz: 0.118, cz: 0.016, profile: (a) => 1 + 0.08 * Math.pow(Math.max(0, Math.cos(a)), 3) },
    { y: 0.032, rx: 0.116, rz: 0.128, cz: 0.006, profile: (a) => 1 + 0.04 * Math.abs(Math.sin(a)) },
    { y: 0.090, rx: 0.118, rz: 0.126, cz: -0.006 },
    { y: 0.138, rx: 0.088, rz: 0.098, cz: -0.012 },
    { y: 0.160, rx: 0.032, rz: 0.038, cz: -0.014 },
  ], 24);
  addPart(head, headGeo, matSkin, outThick);

  // Sculpted angular anime nose bridge
  const noseGeo = new THREE.ConeGeometry(0.019, 0.052, 4);
  noseGeo.rotateX(Math.PI * 0.42);
  addPart(head, noseGeo, matSkin, outThin, [0, -0.002, 0.140], null, [0.75, 1.0, 1.15]);

  // Sculpted ears
  const earGeo = new THREE.SphereGeometry(0.032, 10, 8);
  addPart(head, earGeo, matSkin, outThin, [0.116, 0.016, 0.004], [0, 0.35, -0.18], [0.46, 1.12, 0.78]);
  addPart(head, earGeo, matSkin, outThin, [-0.116, 0.016, 0.004], [0, -0.35, 0.18], [0.46, 1.12, 0.78]);

  // Flush high-res alpha-masked DBGT SSJ4 anime eyes (includes painted crimson eyeliner + black lash wing!)
  const eyeGeo = new THREE.PlaneGeometry(0.076, 0.038, 6, 3);
  const ePos = eyeGeo.attributes.position;
  for (let i = 0; i < ePos.count; i++) {
    const ex = ePos.getX(i);
    ePos.setZ(i, -ex * ex * 4.2);
  }
  eyeGeo.computeVertexNormals();
  addPart(head, eyeGeo, matEyeL, null, [0.048, 0.025, 0.132], [-0.04, 0.34, 0.06]);
  addPart(head, eyeGeo, matEyeR, null, [-0.048, 0.025, 0.132], [-0.04, -0.34, -0.06]);

  // Fierce furrowed Saiyan eyebrows angled down fiercely right over upper lash
  const browGeo = new THREE.BoxGeometry(0.074, 0.015, 0.022);
  addPart(head, browGeo, matHair, null, [0.048, 0.046, 0.129], [0.10, 0.32, 0.30]);
  addPart(head, browGeo, matHair, null, [-0.048, 0.046, 0.129], [0.10, -0.32, -0.30]);

  // Subtle dark clenched battle-mouth crease (visible when jaw closed)
  const mouthLine = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.0045, 0.008), matHair);
  mouthLine.position.set(0, -0.034, 0.124);
  head.add(mouthLine);

  // Upper teeth & mouth cavity backdrop (tucked cleanly until roar!)
  const mouthBack = new THREE.Mesh(new THREE.PlaneGeometry(0.064, 0.046), matMouthIn);
  mouthBack.position.set(0, -0.046, 0.118);
  head.add(mouthBack);
  const teethUp = new THREE.Mesh(new THREE.BoxGeometry(0.050, 0.009, 0.010), matTeeth);
  teethUp.position.set(0, -0.032, 0.120);
  head.add(teethUp);

  // Seamless chiseled lower jaw/chin blended flush into headGeo bottom
  const chinGeo = createLoft([
    { y: -0.056, rx: 0.030, rz: 0.044, cz: 0.042 },
    { y: -0.024, rx: 0.062, rz: 0.068, cz: 0.028 },
    { y: 0.010, rx: 0.080, rz: 0.078, cz: 0.018 },
  ], 18);
  addPart(jaw, chinGeo, matSkin, null);
  const teethLo = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.008, 0.010), matTeeth);
  teethLo.position.set(0, -0.004, 0.068);
  jaw.add(teethLo);

  // -------------------------------------------------------------------------
  // ICONIC WILD SSJ4 JET-BLACK HAIR + CASCADING MANE
  // -------------------------------------------------------------------------
  const hairCap = new THREE.SphereGeometry(0.132, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.50);
  addPart(head, hairCap, matHair, outHair, [0, 0.062, -0.018], [-0.42, 0, 0], [1.04, 1.04, 1.08]);

  // Bold central V-bangs + side locks sealing upper forehead triangle cleanly!
  const bangs = [
    { pts: [[0.008, 0.145, 0.060], [0.006, 0.120, 0.128], [-0.010, 0.076, 0.148], [-0.018, 0.040, 0.145]], w: 0.032, d: 0.022 },
    { pts: [[-0.022, 0.142, 0.056], [-0.028, 0.118, 0.124], [-0.018, 0.078, 0.144], [-0.004, 0.050, 0.142]], w: 0.026, d: 0.018 },
    { pts: [[0.052, 0.142, 0.054], [0.078, 0.108, 0.118], [0.104, 0.054, 0.118], [0.108, 0.004, 0.104]], w: 0.029, d: 0.020 },
    { pts: [[-0.052, 0.142, 0.054], [-0.080, 0.110, 0.116], [-0.108, 0.054, 0.112], [-0.108, 0.006, 0.098]], w: 0.029, d: 0.020 },
    { pts: [[0.102, 0.104, 0.028], [0.136, 0.046, 0.062], [0.132, -0.026, 0.068], [0.114, -0.076, 0.058]], w: 0.027, d: 0.018 },
    { pts: [[-0.102, 0.104, 0.028], [-0.136, 0.046, 0.062], [-0.132, -0.026, 0.068], [-0.114, -0.076, 0.058]], w: 0.027, d: 0.018 },
  ];
  createManeSet(head, matHair, outHair, bangs);

  // Dynamic sweeping curved SSJ4 crown spikes (iconic Goku asymmetric fan!)
  const crown = [
    { pts: [[0.06, 0.12, 0.01], [0.17, 0.20, -0.01], [0.30, 0.26, -0.05], [0.43, 0.24, -0.11]], w: 0.060, d: 0.036 },
    { pts: [[0.08, 0.09, -0.02], [0.23, 0.13, -0.05], [0.38, 0.10, -0.10], [0.48, 0.01, -0.15]], w: 0.056, d: 0.032 },
    { pts: [[0.08, 0.06, -0.04], [0.21, 0.03, -0.10], [0.33, -0.07, -0.18], [0.41, -0.16, -0.24]], w: 0.048, d: 0.028 },
    { pts: [[-0.06, 0.12, 0.01], [-0.17, 0.20, -0.01], [-0.31, 0.24, -0.05], [-0.43, 0.20, -0.11]], w: 0.060, d: 0.036 },
    { pts: [[-0.08, 0.09, -0.02], [-0.22, 0.14, -0.05], [-0.37, 0.11, -0.10], [-0.48, 0.03, -0.15]], w: 0.056, d: 0.032 },
    { pts: [[-0.08, 0.06, -0.04], [-0.21, 0.02, -0.10], [-0.33, -0.07, -0.18], [-0.40, -0.17, -0.24]], w: 0.048, d: 0.028 },
    { pts: [[0.01, 0.13, 0.00], [0.06, 0.25, -0.02], [0.12, 0.36, -0.08], [0.15, 0.44, -0.16]], w: 0.058, d: 0.034 },
    { pts: [[-0.02, 0.13, -0.02], [-0.09, 0.24, -0.06], [-0.15, 0.35, -0.13], [-0.19, 0.39, -0.21]], w: 0.054, d: 0.032 },
    { pts: [[0.00, 0.10, -0.05], [0.02, 0.19, -0.16], [0.04, 0.25, -0.29], [0.06, 0.22, -0.43]], w: 0.064, d: 0.038 },
    { pts: [[0.07, 0.09, -0.06], [0.15, 0.14, -0.18], [0.24, 0.12, -0.31], [0.32, 0.05, -0.41]], w: 0.052, d: 0.030 },
    { pts: [[-0.07, 0.09, -0.06], [-0.15, 0.14, -0.18], [-0.24, 0.12, -0.31], [-0.32, 0.05, -0.41]], w: 0.052, d: 0.030 },
  ];
  createManeSet(head, matHair, outHair, crown);

  // Secondary animated cascading SSJ4 mane locks (whip dramatically in beam wind!)
  createManeSet(maneL, matHair, outHair, [
    { pts: [[0, 0.04, 0], [0.08, -0.08, -0.02], [0.14, -0.22, -0.03], [0.16, -0.37, 0.02]], w: 0.052, d: 0.030 },
    { pts: [[0, 0.02, -0.04], [0.10, -0.12, -0.09], [0.16, -0.28, -0.12], [0.20, -0.45, -0.10]], w: 0.056, d: 0.032 },
    { pts: [[0, 0.00, 0.02], [0.05, -0.12, 0.05], [0.07, -0.26, 0.06], [0.06, -0.38, 0.09]], w: 0.038, d: 0.022 },
  ]);
  createManeSet(maneR, matHair, outHair, [
    { pts: [[0, 0.04, 0], [-0.08, -0.08, -0.02], [-0.14, -0.22, -0.03], [-0.16, -0.37, 0.02]], w: 0.052, d: 0.030 },
    { pts: [[0, 0.02, -0.04], [-0.10, -0.12, -0.09], [-0.16, -0.28, -0.12], [-0.20, -0.45, -0.10]], w: 0.056, d: 0.032 },
    { pts: [[0, 0.00, 0.02], [-0.05, -0.12, 0.05], [-0.07, -0.26, 0.06], [-0.06, -0.38, 0.09]], w: 0.038, d: 0.022 },
  ]);
  createManeSet(maneBack, matHair, outHair, [
    { pts: [[0.0, 0.02, 0.0], [0.0, -0.18, -0.09], [0.02, -0.40, -0.15], [0.03, -0.66, -0.14]], w: 0.088, d: 0.048 },
    { pts: [[0.08, 0.01, -0.01], [0.14, -0.18, -0.10], [0.18, -0.38, -0.16], [0.22, -0.62, -0.15]], w: 0.070, d: 0.038 },
    { pts: [[-0.08, 0.01, -0.01], [-0.14, -0.18, -0.10], [-0.18, -0.38, -0.16], [-0.22, -0.62, -0.15]], w: 0.070, d: 0.038 },
    { pts: [[0.05, 0.04, -0.02], [0.12, -0.12, -0.16], [0.18, -0.29, -0.26], [0.22, -0.49, -0.34]], w: 0.062, d: 0.032 },
    { pts: [[-0.05, 0.04, -0.02], [-0.12, -0.12, -0.16], [-0.18, -0.29, -0.26], [-0.22, -0.49, -0.34]], w: 0.062, d: 0.032 },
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
  // Expression controller (determined smirk/grit during charge, wide roar on blast!)
  // -------------------------------------------------------------------------
  function updateMouth(openAmt) {
    const a = Math.max(0, Math.min(1, openAmt));
    const roaring = a > 0.22;
    mouthLine.visible = !roaring;
    mouthBack.visible = roaring;
    teethUp.visible = roaring;
    teethLo.visible = roaring;
    mouthBack.scale.set(0.95 + a * 0.35, 0.45 + a * 0.95, 1);
    mouthBack.position.y = -0.044 - a * 0.008;
    teethUp.position.y = -0.032 - a * 0.002;
    teethLo.position.y = -0.003 + (1 - a) * 0.008;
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
