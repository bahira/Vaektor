// CHRONO AETHER — Off-Thread Transferable RigMesh-3D Worker (Module Web Worker)
// Imports imgToVaektor from ../engine/img-to-vaektor.mjs so 20/26-bone rigging &
// dual-view PBR atlas synthesis run off the main thread with zero UI/render jank.

import { imgToVaektor, loadHoloStackXl } from '../engine/img-to-vaektor.mjs';

let xlInitPromise = null;
let xlRef = null;

function ensureXl() {
  if (xlInitPromise) return xlInitPromise;
  xlInitPromise = (async () => {
    try {
      xlRef = await loadHoloStackXl('../vaektor-xl-holostack.wasm');
    } catch {
      xlRef = null;
    }
    return xlRef;
  })();
  return xlInitPromise;
}

function detachView(view, transferSet) {
  if (!view || !ArrayBuffer.isView(view)) return null;
  let out = view;
  // Ensure the buffer belongs solely to this view (slice if it is a subarray)
  if (out.byteOffset !== 0 || out.byteLength !== out.buffer.byteLength) {
    out = out.slice();
  }
  transferSet.add(out.buffer);
  return out;
}

function packRig(rig, transferSet) {
  if (!rig) return null;
  const sk = rig.skeleton;
  let packedSkel = null;
  if (sk) {
    const nameToIndexEntries = sk.nameToIndex instanceof Map
      ? Array.from(sk.nameToIndex.entries())
      : (sk.nameToIndex && typeof sk.nameToIndex === 'object' ? Object.entries(sk.nameToIndex) : []);
    packedSkel = {
      count: sk.count,
      names: sk.names,
      nameToIndexEntries,
      parents: detachView(sk.parents, transferSet),
      restPoses: detachView(sk.restPoses, transferSet),
      bindWorldPoses: detachView(sk.bindWorldPoses, transferSet),
      invBindPoses: detachView(sk.invBindPoses, transferSet),
    };
  }
  return {
    skeletonType: rig.skeletonType,
    boneCount: rig.boneCount,
    boneNames: rig.boneNames,
    parents: detachView(rig.parents, transferSet),
    bonePartGroup: detachView(rig.bonePartGroup, transferSet),
    restBonePos: detachView(rig.restBonePos, transferSet),
    boneSegments: rig.boneSegments || null,
    landmarks: rig.landmarks || null,
    partMap: detachView(rig.partMap, transferSet),
    skeleton: packedSkel,
  };
}

self.onmessage = async (ev) => {
  const msg = ev && ev.data;
  if (!msg || typeof msg.id === 'undefined') return;
  const { id, frontBuffer, frontW, frontH, backBuffer, backW, backH, opts } = msg;

  try {
    await ensureXl();
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();

    const frontImg = {
      width: frontW,
      height: frontH,
      data: new Uint8ClampedArray(frontBuffer),
    };
    const backImg = (backBuffer && backW > 0 && backH > 0)
      ? { width: backW, height: backH, data: new Uint8ClampedArray(backBuffer) }
      : null;

    const asset = imgToVaektor(frontImg, {
      ...(opts || {}),
      backImage: backImg,
      xlAccelerator: xlRef,
    });

    const rigMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    const transferSet = new Set();
    const m = asset.mesh;
    const tx = asset.textures;

    const payload = {
      id,
      ok: true,
      rigMs,
      dualView: Boolean(backImg),
      bounds: asset.bounds,
      stats: asset.stats,
      mesh: {
        positions: detachView(m.positions, transferSet),
        normals: detachView(m.normals, transferSet),
        uvs: detachView(m.uvs, transferSet),
        tangents: detachView(m.tangents, transferSet),
        indices: detachView(m.indices, transferSet),
        joints: detachView(m.joints, transferSet),
        weights: detachView(m.weights, transferSet),
        partLabels: detachView(m.partLabels, transferSet),
      },
      rig: packRig(m.rig, transferSet),
      textures: tx ? {
        width: tx.width,
        height: tx.height,
        tileWidth: tx.tileWidth,
        tileHeight: tx.tileHeight,
        hasBackView: Boolean(tx.hasBackView),
        albedo: detachView(tx.albedo, transferSet),
        normal: detachView(tx.normal, transferSet),
        orm: detachView(tx.orm, transferSet),
        emissive: detachView(tx.emissive, transferSet),
      } : null,
    };

    self.postMessage(payload, Array.from(transferSet));
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      error: err?.message || String(err),
    });
  }
};
