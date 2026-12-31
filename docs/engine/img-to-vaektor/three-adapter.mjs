// First-Class Three.js Adapter for VÆKTOR HoloStack-3D & ImgToVÆKTOR.
// Dependency Inversion: zero hard import of `three`; accepts THREE namespace as parameter.

function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function hasNonZeroEmissive(tex) {
  const data = tex?.data ?? tex;
  if (!data || typeof data.length !== 'number') return false;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] > 6 || data[i + 1] > 6 || data[i + 2] > 6) return true;
  }
  return false;
}

function makeDataTexture(tex, width, height, THREE, isSRGB = false) {
  if (!tex) return null;
  const raw = tex.data ?? (tex instanceof Uint8ClampedArray || tex instanceof Uint8Array ? tex : null);
  const w = tex.width ?? width;
  const h = tex.height ?? height;
  if (!raw || !w || !h) return null;
  const data = raw instanceof Uint8Array
    ? raw
    : new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  const dt = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  if (isSRGB && 'SRGBColorSpace' in THREE && 'colorSpace' in dt) {
    dt.colorSpace = THREE.SRGBColorSpace;
  }
  dt.flipY = false;
  if ('ClampToEdgeWrapping' in THREE) {
    dt.wrapS = THREE.ClampToEdgeWrapping;
    dt.wrapT = THREE.ClampToEdgeWrapping;
  }
  if ('LinearFilter' in THREE) dt.magFilter = THREE.LinearFilter;
  if ('LinearMipmapLinearFilter' in THREE) dt.minFilter = THREE.LinearMipmapLinearFilter;
  dt.generateMipmaps = true;
  dt.needsUpdate = true;
  return dt;
}

export function toThreeBufferGeometry(asset, THREE) {
  const m = asset.mesh;
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(m.positions), 3));
  if (m.normals) geom.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(m.normals), 3));
  if (m.uvs) {
    geom.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(m.uvs), 2));
    if (asset.textures?.ao || asset.textures?.orm || asset.rawImages?.orm) {
      geom.setAttribute('uv2', new THREE.BufferAttribute(new Float32Array(m.uvs), 2));
    }
  }
  const hasTexAlbedo = Boolean(asset.textures?.albedo || asset.rawImages?.albedo);
  if (m.colors && (!hasTexAlbedo || asset.mode !== 'articulated')) {
    const lin = new Float32Array(m.colors.length);
    for (let i = 0; i < m.colors.length; i++) lin[i] = srgbToLinear(Math.max(0, Math.min(1, m.colors[i])));
    geom.setAttribute('color', new THREE.BufferAttribute(lin, 3));
  }
  if (m.sliceT) geom.setAttribute('aSliceT', new THREE.BufferAttribute(new Float32Array(m.sliceT), 1));
  if (m.joints && m.weights) {
    const jArr = m.joints instanceof Uint16Array ? new Uint16Array(m.joints) : Uint16Array.from(m.joints);
    const wArr = m.weights instanceof Float32Array ? new Float32Array(m.weights) : Float32Array.from(m.weights);
    geom.setAttribute('skinIndex', new THREE.BufferAttribute(jArr, 4));
    geom.setAttribute('skinWeight', new THREE.BufferAttribute(wArr, 4));
  }
  if (m.indices) {
    const vCount = (m.positions.length / 3) | 0;
    const idxArr = (m.indices instanceof Uint16Array || m.indices instanceof Uint32Array)
      ? m.indices
      : (vCount > 65535 ? Uint32Array.from(m.indices) : Uint16Array.from(m.indices));
    geom.setIndex(new THREE.BufferAttribute(idxArr, 1));
  }
  if (typeof geom.computeBoundingSphere === 'function') geom.computeBoundingSphere();
  return geom;
}

export function toThreeMaterial(asset, THREE, opts = {}) {
  const isVoxel = asset.mode === 'voxel-tomo' || asset.mode === 'voxel';
  const useVertexColors = opts.vertexColors ?? (isVoxel && !asset.textures?.albedo);
  const textures = asset.textures || {};
  const tw = textures.width;
  const th = textures.height;
  const createdTextures = [];
  const hasOrm = Boolean(textures.orm);
  const hasRoughMap = hasOrm || Boolean(textures.roughness);
  const hasMetalMap = hasOrm || Boolean(textures.metallic);

  const matFactor = asset.material || {};
  const params = {
    roughness: hasRoughMap ? 1.0 : (opts.roughness ?? matFactor.roughnessFactor ?? asset.options?.roughness ?? (isVoxel ? 0.52 : 0.42)),
    metalness: hasMetalMap ? 1.0 : (opts.metalness ?? matFactor.metallicFactor ?? asset.options?.metallic ?? (isVoxel ? 0.14 : 0.24)),
    side: THREE.DoubleSide ?? 2,
    vertexColors: Boolean(useVertexColors),
  };

  if (!useVertexColors) {
    if (textures.albedo) {
      const map = makeDataTexture(textures.albedo, tw, th, THREE, true);
      if (map) { params.map = map; createdTextures.push(map); }
    } else if (!asset.mesh?.colors && !asset.rawImages?.albedo) {
      params.color = Array.isArray(matFactor.baseColorFactor)
        ? ((Math.round(Math.min(1, matFactor.baseColorFactor[0]) * 255) << 16)
          | (Math.round(Math.min(1, matFactor.baseColorFactor[1]) * 255) << 8)
          | Math.round(Math.min(1, matFactor.baseColorFactor[2]) * 255))
        : 0xc8ccd4;
    }
    const normalMap = makeDataTexture(textures.normal, tw, th, THREE, false);
    if (normalMap) { params.normalMap = normalMap; createdTextures.push(normalMap); }
    if (textures.orm) {
      const ormMap = makeDataTexture(textures.orm, tw, th, THREE, false);
      if (ormMap) {
        params.roughnessMap = ormMap;
        params.metalnessMap = ormMap;
        params.aoMap = ormMap;
        createdTextures.push(ormMap);
      }
    } else {
      const roughnessMap = makeDataTexture(textures.roughness, tw, th, THREE, false);
      if (roughnessMap) { params.roughnessMap = roughnessMap; createdTextures.push(roughnessMap); }
      const metalnessMap = makeDataTexture(textures.metallic, tw, th, THREE, false);
      if (metalnessMap) { params.metalnessMap = metalnessMap; createdTextures.push(metalnessMap); }
      const aoMap = makeDataTexture(textures.ao, tw, th, THREE, false);
      if (aoMap) { params.aoMap = aoMap; createdTextures.push(aoMap); }
    }
    if (textures.emissive && hasNonZeroEmissive(textures.emissive)) {
      const emMap = makeDataTexture(textures.emissive, tw, th, THREE, true);
      if (emMap) {
        params.emissiveMap = emMap;
        params.emissive = 0xffffff;
        createdTextures.push(emMap);
      }
    }
  }

  const material = new THREE.MeshStandardMaterial(params);
  material.userData = material.userData || {};
  material.userData.vaektorTextures = createdTextures;
  return material;
}

export function toThreeInstancedVoxels(asset, THREE, opts = {}) {
  const vox = asset.mesh?.voxels;
  if (!vox || !vox.count) {
    throw new Error('Asset does not contain mesh.voxels (use mode: "voxel-tomo")');
  }
  const s = vox.voxelSize * (opts.scale ?? 0.98);
  const box = new THREE.BoxGeometry(s, s, s);
  const mat = new THREE.MeshStandardMaterial({
    roughness: opts.roughness ?? 0.48,
    metalness: opts.metalness ?? 0.16,
  });
  const inst = new THREE.InstancedMesh(box, mat, vox.count);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  const applyMatrices = (explode = 0) => {
    for (let i = 0; i < vox.count; i++) {
      const o = i * 3;
      dummy.position.set(
        vox.positions[o],
        vox.positions[o + 1],
        vox.positions[o + 2] + vox.sliceT[i] * explode
      );
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
  };

  for (let i = 0; i < vox.count; i++) {
    const o = i * 3;
    color.setRGB(vox.colors[o] / 255, vox.colors[o + 1] / 255, vox.colors[o + 2] / 255);
    inst.setColorAt(i, color);
  }
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  applyMatrices(opts.explode ?? 0);

  return {
    instancedMesh: inst,
    count: vox.count,
    setExplode(amount = 0) {
      applyMatrices(amount);
    },
    dispose() {
      box.dispose();
      mat.dispose();
    },
  };
}

export function toThreeHoloStack(asset, THREE, opts = {}) {
  const group = new THREE.Group();
  group.name = asset.name || 'vaektor_holostack';

  let disposeInner = () => {};
  let applyExplode = () => {};

  if (opts.instanced && asset.mesh?.voxels?.count) {
    const iv = toThreeInstancedVoxels(asset, THREE, opts);
    group.add(iv.instancedMesh);
    applyExplode = (amt) => iv.setExplode(amt);
    disposeInner = () => iv.dispose();
  } else {
    const geom = toThreeBufferGeometry(asset, THREE);
    const mat = toThreeMaterial(asset, THREE, opts);
    const mesh = new THREE.Mesh(geom, mat);
    mesh.name = `${group.name}_mesh`;
    group.add(mesh);

    const restPos = new Float32Array(asset.mesh.positions);
    const sliceT = asset.mesh.sliceT || null;
    applyExplode = (amt = 0) => {
      if (!sliceT) return;
      const attr = geom.getAttribute('position');
      const arr = attr.array;
      for (let i = 0; i < sliceT.length; i++) {
        arr[i * 3 + 2] = restPos[i * 3 + 2] + sliceT[i] * amt;
      }
      attr.needsUpdate = true;
    };
    if (opts.explode) applyExplode(opts.explode);
    disposeInner = () => {
      geom.dispose();
      const texList = mat.userData?.vaektorTextures || [];
      for (const t of texList) if (t && typeof t.dispose === 'function') t.dispose();
      mat.dispose();
    };
  }

  return {
    group,
    setExplode(amount = 0) {
      applyExplode(amount);
    },
    update(t = 0, cfg = {}) {
      if (cfg.spin) group.rotation.y = t * (cfg.spinSpeed ?? 0.65);
      if (cfg.breathe) {
        const s = 1 + Math.sin(t * 2.4) * 0.015;
        group.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s));
      }
      if (Number.isFinite(cfg.explode)) applyExplode(cfg.explode);
    },
    dispose() {
      disposeInner();
    },
  };
}

function jsSingleQuote(s) {
  return "'" + String(s)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029') + "'";
}

export function generateThreeJSCode(asset, opts = {}) {
  const name = asset?.name || 'holostack_asset';
  const mode = opts.mode || asset?.mode || 'holostack';
  return `// Auto-generated Three.js integration snippet for VÆKTOR HoloStack-3D (${JSON.stringify(name)})
import * as THREE from 'three';
import { imgToVaektor, toThreeHoloStack } from 'vaektor-workspace/img-to-vaektor';

export function buildHoloStackNode(imageSource, opts = {}) {
  const asset = imgToVaektor(imageSource, {
    mode: ${jsSingleQuote(mode)},
    resolution: ${asset?.options?.resolution ?? 72},
    slices: ${asset?.mesh?.holostackMeta?.slices ?? 16},
    ...opts,
  });
  return toThreeHoloStack(asset, THREE, {
    instanced: ${mode === 'voxel-tomo'},
    explode: 0.0,
    ...opts,
  });
}

// Usage in Three.js animation loop:
// const holo = buildHoloStackNode(rgbaImage);
// scene.add(holo.group);
// holo.setExplode(0.35); // Live volumetric slice separation!
// holo.update(clock.getElapsedTime(), { spin: true, breathe: true });
`;
}

function poseToColMajor16(pose, o = 0) {
  const w = pose[o], x = pose[o + 1], y = pose[o + 2], z = pose[o + 3];
  const tx = pose[o + 4], ty = pose[o + 5], tz = pose[o + 6];
  const xx = x * x, yy = y * y, zz = z * z;
  const xy = x * y, xz = x * z, yz = y * z;
  const wx = w * x, wy = w * y, wz = w * z;
  return [
    1 - 2 * (yy + zz), 2 * (xy + wz),     2 * (xz - wy),     0,
    2 * (xy - wz),     1 - 2 * (xx + zz), 2 * (yz + wx),     0,
    2 * (xz + wy),     2 * (yz - wx),     1 - 2 * (xx + yy), 0,
    tx,                ty,                tz,                1,
  ];
}

function setBoneQuat(bone, qx, qy, qz, qw) {
  if (!bone?.quaternion) return;
  if (typeof bone.quaternion.set === 'function') bone.quaternion.set(qx, qy, qz, qw);
  else {
    bone.quaternion.x = qx;
    bone.quaternion.y = qy;
    bone.quaternion.z = qz;
    bone.quaternion.w = qw;
  }
}

function setBonePos(bone, tx, ty, tz) {
  if (!bone?.position) return;
  if (typeof bone.position.set === 'function') bone.position.set(tx, ty, tz);
  else {
    bone.position.x = tx;
    bone.position.y = ty;
    bone.position.z = tz;
  }
}

/**
 * First-class Three.js SkinnedMesh builder for any articulated VÆKTOR RigMesh-3D asset.
 * Uses Dependency Inversion: zero hard `three` import; accepts THREE namespace + optional pose sampler.
 */
export function toThreeSkinnedMesh(asset, THREE, opts = {}) {
  const rig = asset.rig ?? asset.mesh?.rig;
  if (!rig || !rig.skeleton || !asset.mesh?.joints || !asset.mesh?.weights) {
    throw new Error('Asset is not rigged (use mode: "articulated" or adaptModelToVaektorRig)');
  }
  const skel = rig.skeleton;
  const n = skel.count;
  if (n <= 0) {
    throw new Error('Asset skeleton has zero bones');
  }
  const geom = toThreeBufferGeometry(asset, THREE);
  const mat = toThreeMaterial(asset, THREE, opts);

  const bones = new Array(n);
  const rootBones = [];
  const boneMap = new Map();
  for (let i = 0; i < n; i++) {
    const bone = new THREE.Bone();
    bone.name = skel.names[i];
    const o = i * 7;
    // restPoses layout is [qw, qx, qy, qz, tx, ty, tz]; Three.js quaternion is [x, y, z, w]
    setBoneQuat(bone, skel.restPoses[o + 1], skel.restPoses[o + 2], skel.restPoses[o + 3], skel.restPoses[o]);
    setBonePos(bone, skel.restPoses[o + 4], skel.restPoses[o + 5], skel.restPoses[o + 6]);
    const p = skel.parents[i];
    if (p >= 0 && bones[p] && typeof bones[p].add === 'function') {
      bones[p].add(bone);
    } else {
      rootBones.push(bone);
    }
    bones[i] = bone;
    boneMap.set(bone.name, bone);
  }

  let boneInverses;
  if (typeof THREE.Matrix4 === 'function' && skel.invBindPoses && skel.invBindPoses.length >= n * 7) {
    boneInverses = new Array(n);
    for (let i = 0; i < n; i++) {
      const m = new THREE.Matrix4();
      const arr = poseToColMajor16(skel.invBindPoses, i * 7);
      if (typeof m.fromArray === 'function') m.fromArray(arr);
      else if (m.elements) m.elements.set ? m.elements.set(arr) : (m.elements = arr);
      boneInverses[i] = m;
    }
  }

  const skeleton = boneInverses ? new THREE.Skeleton(bones, boneInverses) : new THREE.Skeleton(bones);
  const skinnedMesh = new THREE.SkinnedMesh(geom, mat);
  skinnedMesh.name = `${asset.name || 'rigmesh'}_skinned`;
  if (typeof skinnedMesh.add === 'function') {
    for (const rb of rootBones) skinnedMesh.add(rb);
  }
  if (typeof skinnedMesh.updateMatrixWorld === 'function') skinnedMesh.updateMatrixWorld(true);
  if (typeof skinnedMesh.bind === 'function') skinnedMesh.bind(skeleton);

  const group = new THREE.Group();
  group.name = asset.name || 'vaektor_rigmesh';
  group.add(skinnedMesh);

  const poseSampler = opts.samplePose ?? null;

  function resetToRest() {
    for (let i = 0; i < n; i++) {
      const bone = bones[i];
      const o = i * 7;
      setBoneQuat(bone, skel.restPoses[o + 1], skel.restPoses[o + 2], skel.restPoses[o + 3], skel.restPoses[o]);
      setBonePos(bone, skel.restPoses[o + 4], skel.restPoses[o + 5], skel.restPoses[o + 6]);
    }
  }

  function applyLocalPose(worldPoses) {
    for (let b = 0; b < n; b++) {
      const bone = bones[b];
      if (!bone?.quaternion) continue;
      const p = skel.parents[b];
      const wo = b * 7;
      let qw, qx, qy, qz, tx, ty, tz;
      if (p < 0) {
        qw = worldPoses[wo]; qx = worldPoses[wo + 1]; qy = worldPoses[wo + 2]; qz = worldPoses[wo + 3];
        tx = worldPoses[wo + 4]; ty = worldPoses[wo + 5]; tz = worldPoses[wo + 6];
      } else {
        const po = p * 7;
        const pw = worldPoses[po], px = -worldPoses[po + 1], py = -worldPoses[po + 2], pz = -worldPoses[po + 3];
        const cw = worldPoses[wo], cx = worldPoses[wo + 1], cy = worldPoses[wo + 2], cz = worldPoses[wo + 3];
        qw = pw * cw - px * cx - py * cy - pz * cz;
        qx = pw * cx + px * cw + py * cz - pz * cy;
        qy = pw * cy - px * cz + py * cw + pz * cx;
        qz = pw * cz + px * cy - py * cx + pz * cw;
        const dx = worldPoses[wo + 4] - worldPoses[po + 4];
        const dy = worldPoses[wo + 5] - worldPoses[po + 5];
        const dz = worldPoses[wo + 6] - worldPoses[po + 6];
        const ix = pw * dx + py * dz - pz * dy;
        const iy = pw * dy + pz * dx - px * dz;
        const iz = pw * dz + px * dy - py * dx;
        const iw = -px * dx - py * dy - pz * dz;
        tx = ix * pw + iw * -px + iy * -pz - iz * -py;
        ty = iy * pw + iw * -py + iz * -px - ix * -pz;
        tz = iz * pw + iw * -pz + ix * -py - iy * -px;
      }
      const ql = Math.hypot(qw, qx, qy, qz) || 1;
      setBoneQuat(bone, qx / ql, qy / ql, qz / ql, qw / ql);
      setBonePos(bone, tx, ty, tz);
    }
  }

  return {
    group,
    skinnedMesh,
    skeleton,
    bones,
    boneMap,
    playClip(clipName = 'idle', timeSec = 0, overrides = {}) {
      if (poseSampler) {
        const pose = poseSampler(rig, clipName, timeSec, overrides);
        applyLocalPose(pose.worldPoses);
        return pose;
      }
      // Clean fallback oscillation (reset first so stale rotations never leak across clip switches)
      resetToRest();
      const s = Math.sin(timeSec * (clipName === 'walk' ? 6.0 : 2.2));
      const lThigh = boneMap.get('lThigh');
      const rThigh = boneMap.get('rThigh');
      const lArm = boneMap.get('lUpperArm');
      const rArm = boneMap.get('rUpperArm');
      if (clipName === 'walk') {
        setBoneQuat(lThigh, Math.sin(-s * 0.25), 0, 0, Math.cos(-s * 0.25));
        setBoneQuat(rThigh, Math.sin(s * 0.25), 0, 0, Math.cos(s * 0.25));
        setBoneQuat(lArm, Math.sin(s * 0.22), 0, 0, Math.cos(s * 0.22));
        setBoneQuat(rArm, Math.sin(-s * 0.22), 0, 0, Math.cos(-s * 0.22));
      } else {
        const chest = boneMap.get('chest');
        setBoneQuat(chest, Math.sin(s * 0.03), 0, 0, Math.cos(s * 0.03));
      }
      return null;
    },
    setBoneEuler(boneName, rx = 0, ry = 0, rz = 0) {
      const bone = boneMap.get(boneName);
      if (!bone?.rotation) return false;
      if (typeof bone.rotation.set === 'function') bone.rotation.set(rx, ry, rz);
      else { bone.rotation.x = rx; bone.rotation.y = ry; bone.rotation.z = rz; }
      return true;
    },
    resetPose() {
      resetToRest();
    },
    dispose() {
      geom.dispose();
      const texList = mat.userData?.vaektorTextures || [];
      for (const t of texList) if (t && typeof t.dispose === 'function') t.dispose();
      if (typeof skeleton.dispose === 'function') skeleton.dispose();
      mat.dispose();
    },
  };
}

export function generateThreeJSSkinnedCode(asset, opts = {}) {
  const name = asset?.name || 'rigmesh_character';
  const skeletonType = opts.skeletonType ?? asset?.rig?.skeletonType ?? asset?.mesh?.rigMeta?.skeletonType ?? asset?.options?.skeletonType ?? 'auto';
  const boneCount = asset?.rig?.boneCount ?? asset?.mesh?.rig?.boneCount ?? 20;
  const resolution = opts.resolution ?? asset?.options?.resolution ?? 72;
  return `// Auto-generated Three.js SkinnedMesh integration for VÆKTOR RigMesh-3D (${JSON.stringify(name)}, ${skeletonType}, ${boneCount} bones)
import * as THREE from 'three';
import { adaptModelToVaektorRig, toThreeSkinnedMesh, sampleArticulatedPose } from 'vaektor-workspace/img-to-vaektor';

export function buildRiggedCharacter(frontImage, backImage = null, opts = {}) {
  // Accepts { front, back }, a single image/turnaround sheet, OR a real .glb ArrayBuffer/Uint8Array!
  const asset = adaptModelToVaektorRig(backImage ? { front: frontImage, back: backImage } : frontImage, {
    name: ${jsSingleQuote(name)},
    skeletonType: ${jsSingleQuote(skeletonType)},
    resolution: ${resolution},
    ...opts,
  });
  return toThreeSkinnedMesh(asset, THREE, {
    samplePose: sampleArticulatedPose,
    ...opts,
  });
}

// Usage in Three.js animation loop:
// const hero = buildRiggedCharacter(frontImg, backImg);
// scene.add(hero.group);
// hero.playClip('walk', clock.getElapsedTime()); // Full ${boneCount}-bone SE(3) skeletal animation!
// hero.setBoneEuler('head', 0, 0.35, 0);         // Direct live joint posing!
`;
}
