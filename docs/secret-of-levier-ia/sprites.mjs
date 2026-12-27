// HD-2D Painterly SSS Sprite Shader & grounded billboard factory for Secret of Levier-IA.
import * as THREE from '../vendor/three.module.js';

const SPRITE_VS = /* glsl */ `
  uniform float uFlip;
  uniform float uSway;
  uniform float uTime;
  uniform float uSwayMask;
  uniform vec2 uSquash;
  uniform float uShear;
  uniform float uBreath;
  uniform float uFloatY;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = vec2(uFlip > 0.5 ? (1.0 - uv.x) : uv.x, uv.y);
    vec3 pos = position;
    // Foot-anchored squash & stretch + organic breathing + kinetic lunge shear
    pos.x *= uSquash.x;
    pos.y *= uSquash.y;
    if (uBreath > 0.0001) {
      float b = sin(uTime * 3.2 + modelMatrix[3].x * 0.7 + modelMatrix[3].z * 0.4) * uBreath;
      pos.y *= (1.0 + b * uv.y);
      pos.x *= (1.0 - b * 0.45 * uv.y);
    }
    if (abs(uShear) > 0.0001) {
      pos.x += uShear * uv.y * 1.15;
    }
    pos.y += uFloatY;
    if (uSway > 0.001) {
      float h = clamp(uv.y - uSwayMask, 0.0, 1.0);
      pos.x += sin(uTime * 1.45 + modelMatrix[3].x * 0.4 + h * 2.2) * uSway * h * h;
      pos.z += cos(uTime * 1.12 + modelMatrix[3].z * 0.35 + h * 1.8) * uSway * 0.35 * h * h;
    }
    vec4 wp = modelMatrix * vec4(pos, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SPRITE_FS = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uAmbient;
  uniform vec3 uBounceColor;
  uniform vec3 uSssColor;
  uniform float uSssStrength;
  uniform float uWeaponMode;
  uniform vec3 uWeaponSkinCol;
  uniform vec3 uWeaponEdgeCol;
  uniform float uWeaponGlow;
  uniform vec3 uAuraColor;
  uniform float uAuraStrength;
  uniform float uFlash;
  uniform float uAlphaTest;
  uniform float uOpacity;
  uniform float uTint;
  uniform vec3 uTintColor;
  uniform float uFogDensity;
  uniform vec3 uFogColor;
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    vec4 tex = texture2D(uMap, vUv);
    if (tex.a < uAlphaTest) discard;

    vec3 col = tex.rgb;
    // Soft warm-gold directional shading + refined 4-tap backlit Subsurface Scattering (SSS)
    float aL = texture2D(uMap, vUv + vec2(-0.0075, 0.0)).a;
    float aR = texture2D(uMap, vUv + vec2( 0.0075, 0.0)).a;
    float aU = texture2D(uMap, vUv + vec2( 0.0,  0.0075)).a;
    float aD = texture2D(uMap, vUv + vec2( 0.0, -0.0075)).a;
    float edgeMask = clamp(1.0 - (aL * aR * aU * aD), 0.0, 1.0);

    // Subtle sunlit top-to-bottom canopy gradient + warm ground-bounce tint near feet
    float heightLight = 0.85 + 0.24 * vUv.y;
    float bounceMask = (1.0 - smoothstep(0.0, 0.42, vUv.y)) * 0.22;
    vec3 lit = col * (uAmbient + uSunColor * 0.44 * heightLight) + col * uBounceColor * bounceMask;

    // Painterly backlit SSS rim glow along thin edges, leaves, scarf, hair & wings
    if (uSssStrength > 0.001) {
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      float translucency = smoothstep(0.16, 0.86, lum);
      float sunWrap = 0.42 + 0.58 * vUv.y;
      vec3 sss = uSssColor * uSssStrength * (edgeMask * 0.78 + translucency * 0.22) * sunWrap;
      lit += sss * (0.58 + 0.42 * col);
    }

    // Pixel-locked weapon evolution enchantment on the actual painted sprite (zero floating offset)
    if (uWeaponMode > 0.5 && uWeaponGlow > 0.001) {
      if (uWeaponMode < 1.5) {
        // Mode 1: Yoann's painted Levier Blade segment (crossguard -> tip in yoann.webp)
        vec2 A = vec2(0.62, 0.56);
        vec2 B = vec2(0.895, 0.845);
        vec2 AB = B - A;
        float bt = clamp(dot(vUv - A, AB) / dot(AB, AB), 0.0, 1.0);
        float sd = length(vUv - (A + AB * bt));
        float wMask = smoothstep(0.052, 0.018, sd) * smoothstep(0.0, 0.08, bt + 0.06);
        float wLum = dot(col, vec3(0.299, 0.587, 0.114));
        vec3 enchanted = uWeaponSkinCol * (0.65 + 0.95 * wLum);
        lit = mix(lit, enchanted, wMask * clamp(uWeaponGlow * 0.72, 0.0, 0.68));
        float gleam = pow(max(0.0, 1.0 - abs(bt - fract(uTime * 0.62)) * 5.0), 2.6);
        lit += uWeaponEdgeCol * wMask * (gleam * 0.55 + edgeMask * 0.35) * uWeaponGlow;
      } else {
        // Mode 2: Romain's painted XENO Scepter crystal & astrolabe (romain.webp)
        vec2 C = vec2(0.265, 0.875);
        float od = length(vUv - C);
        float oMask = smoothstep(0.115, 0.025, od);
        float cPulse = 0.72 + 0.28 * sin(uTime * 4.4);
        vec3 cTint = uWeaponSkinCol * (0.72 + 0.65 * dot(col, vec3(0.299, 0.587, 0.114)));
        lit = mix(lit, cTint, oMask * clamp(uWeaponGlow * 0.62, 0.0, 0.58));
        lit += uWeaponEdgeCol * oMask * (0.34 * cPulse + edgeMask * 0.28) * uWeaponGlow;
      }
    }

    // Aura rim pulse (charge tiers, leader swap, boss phase, seal glow)
    if (uAuraStrength > 0.001) {
      float pulse = 0.78 + 0.22 * sin(uTime * 11.0 + vUv.y * 8.0);
      lit += uAuraColor * (edgeMask * 1.2 + 0.16) * uAuraStrength * pulse;
    }

    lit = mix(lit, uTintColor, uTint);
    lit = mix(lit, vec3(1.0, 0.96, 0.86), uFlash);

    // Optional soft aerial perspective fog (helps distant treeline melt cleanly into horizon)
    if (uFogDensity > 0.0001) {
      float dist = length(cameraPosition - vWorldPos);
      float fogF = 1.0 - exp(-pow(dist * uFogDensity, 1.55));
      lit = mix(lit, uFogColor, clamp(fogF, 0.0, 0.82));
    }

    gl_FragColor = vec4(lit, tex.a * uOpacity);
  }
`;

export function createSssSpriteMaterial(tex, opts = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: tex },
      uFlip: { value: opts.flip ? 1.0 : 0.0 },
      uSway: { value: opts.sway ?? 0.0 },
      uSwayMask: { value: opts.swayMask ?? 0.15 },
      uSquash: { value: new THREE.Vector2(1.0, 1.0) },
      uShear: { value: 0.0 },
      uBreath: { value: opts.breath ?? 0.0 },
      uFloatY: { value: 0.0 },
      uTime: { value: 0.0 },
      uSunDir: { value: new THREE.Vector3(0.55, 0.78, -0.4).normalize() },
      uSunColor: { value: new THREE.Color(opts.sunColor || '#ffe4b0') },
      uAmbient: { value: new THREE.Color(opts.ambient || '#92ab9d') },
      uBounceColor: { value: new THREE.Color(opts.bounceColor || '#6c8d52') },
      uSssColor: { value: new THREE.Color(opts.sssColor || '#ffb95e') },
      uSssStrength: { value: opts.sssStrength ?? 0.45 },
      uWeaponMode: { value: opts.weaponMode ?? 0.0 },
      uWeaponSkinCol: { value: new THREE.Color(opts.weaponSkinCol || '#9be7ff') },
      uWeaponEdgeCol: { value: new THREE.Color(opts.weaponEdgeCol || '#e6faff') },
      uWeaponGlow: { value: opts.weaponGlow ?? 0.0 },
      uAuraColor: { value: new THREE.Color('#ffd34e') },
      uAuraStrength: { value: 0.0 },
      uFlash: { value: 0.0 },
      uAlphaTest: { value: opts.alphaTest ?? 0.28 },
      uOpacity: { value: opts.opacity ?? 1.0 },
      uTint: { value: opts.tint ?? 0.0 },
      uTintColor: { value: new THREE.Color(opts.tintColor || '#ffffff') },
      uFogDensity: { value: opts.fogDensity ?? 0.0 },
      uFogColor: { value: new THREE.Color(opts.fogColor || '#cce6da') },
    },
    vertexShader: SPRITE_VS,
    fragmentShader: SPRITE_FS,
    side: THREE.DoubleSide,
    transparent: Boolean(opts.transparent),
    depthWrite: opts.depthWrite ?? true,
  });
}

let _shadowTex = null;
export function getContactShadowTexture() {
  if (_shadowTex) return _shadowTex;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0.0, 'rgba(18, 28, 20, 0.56)');
  grad.addColorStop(0.52, 'rgba(20, 32, 22, 0.26)');
  grad.addColorStop(1.0, 'rgba(20, 32, 22, 0.0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  _shadowTex = new THREE.CanvasTexture(c);
  return _shadowTex;
}

/**
 * Create a grounded character/enemy/landmark sprite group with soft contact shadow.
 * Anchor is at bottom-center (y = 0 = feet on ground).
 */
export function createBillboardEntity(tex, height, aspect, opts = {}) {
  const group = new THREE.Group();
  const width = height * aspect;
  const geo = new THREE.PlaneGeometry(width, height, 1, 6);
  geo.translate(0, height * 0.5, 0);
  const mat = createSssSpriteMaterial(tex, opts);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = opts.renderOrder ?? 2;
  group.add(mesh);

  let shadow = null;
  if (opts.shadow !== false) {
    const sr = opts.shadowRadius ?? (width * 0.42);
    const sGeo = new THREE.CircleGeometry(sr, 20);
    sGeo.rotateX(-Math.PI * 0.5);
    const sMat = new THREE.MeshBasicMaterial({
      map: getContactShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: opts.shadowOpacity ?? 0.82,
    });
    shadow = new THREE.Mesh(sGeo, sMat);
    shadow.position.y = 0.04;
    group.add(shadow);
  }

  return { group, mesh, mat, shadow, width, height };
}

export function loadSpriteTex(url, srgb = true, repeat = false) {
  const loader = new THREE.TextureLoader();
  const tex = loader.load(url);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  return tex;
}
