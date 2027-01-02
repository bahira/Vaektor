// VÆKTOR Optional WebGPU Meshlet Cluster Culling Backend
// Runtime wrapper for `docs/vaektor-webgpu-meshlets.wgsl` (@compute @workgroup_size(64)).
// Falls back cleanly to CPU `cullMeshletClusters()` when WebGPU is unavailable or disabled.
// Zero `node:` built-ins, zero external deps, zero `../release/` imports.

import { extractFrustumPlanes } from './frustum-cull.mjs';
import { cullMeshletClusters, packMeshletBuffersForGPU } from './meshlet-clusters.mjs';

export const WEBGPU_MESHLET_WORKGROUP_SIZE = 64;
export const WEBGPU_CULL_UNIFORM_BYTES = 128; // 6*vec4f (96) + vec4f (16) + vec4u (16)

// Inline WGSL copy keeps the module self-contained when served without relative fetch
export const WEBGPU_MESHLET_CULL_WGSL = `// VÆKTOR Optional WebGPU Meshlet Cluster Culling Compute Shader
struct CullUniforms {
  planes: array<vec4<f32>, 6>,
  camPosAndCount: vec4<f32>,
  flags: vec4<u32>,
};

struct MeshletBoundsCone {
  sphere: vec4<f32>,
  cone: vec4<f32>,
};

@group(0) @binding(0) var<uniform> uCull: CullUniforms;
@group(0) @binding(1) var<storage, read> meshlets: array<MeshletBoundsCone>;
@group(0) @binding(2) var<storage, read_write> visibleMask: array<u32>;
@group(0) @binding(3) var<storage, read_write> visibleCounter: atomic<u32>;

@compute @workgroup_size(64)
fn cull_meshlets(@builtin(global_invocation_id) gid: vec3<u32>) {
  let idx = gid.x;
  let total = uCull.flags.x;
  if (idx >= total) {
    return;
  }

  let m = meshlets[idx];
  let center = m.sphere.xyz;
  let radius = m.sphere.w;

  for (var i: u32 = 0u; i < 6u; i = i + 1u) {
    let p = uCull.planes[i];
    let dist = dot(p.xyz, center) + p.w;
    if (dist < -radius) {
      visibleMask[idx] = 0u;
      return;
    }
  }

  if (uCull.flags.y != 0u && m.cone.w < 0.999) {
    let viewVec = center - uCull.camPosAndCount.xyz;
    let dist = length(viewVec);
    let dotAxis = dot(viewVec, m.cone.xyz);
    if (dist > radius && dotAxis >= m.cone.w * dist + radius) {
      visibleMask[idx] = 0u;
      return;
    }
  }

  visibleMask[idx] = 1u;
  atomicAdd(&visibleCounter, 1u);
}
`;

export function isWebGPUMeshletsSupported(nav = globalThis.navigator) {
  return Boolean(nav && nav.gpu && typeof nav.gpu.requestAdapter === 'function');
}

/**
 * Packs exact 128-byte CullUniforms buffer matching `docs/vaektor-webgpu-meshlets.wgsl`.
 * Layout: [0..95] 6x vec4<f32> planes, [96..111] camPos.xyz + count f32, [112..127] flags vec4<u32>.
 */
export function buildCullUniformBuffer(planes, camPos = [0, 0, 0], clusterCount = 0, backfaceCull = true) {
  const buf = new ArrayBuffer(WEBGPU_CULL_UNIFORM_BYTES);
  const f32 = new Float32Array(buf);
  const u32 = new Uint32Array(buf);
  for (let i = 0; i < 6; i++) {
    const p = planes[i];
    const base = i * 4;
    if (Array.isArray(p) || ArrayBuffer.isView(p)) {
      f32[base] = p[0] || 0;
      f32[base + 1] = p[1] || 0;
      f32[base + 2] = p[2] || 0;
      f32[base + 3] = p[3] || 0;
    } else if (planes instanceof Float32Array && planes.length >= 24) {
      f32[base] = planes[base];
      f32[base + 1] = planes[base + 1];
      f32[base + 2] = planes[base + 2];
      f32[base + 3] = planes[base + 3];
    }
  }
  f32[24] = camPos[0] || 0;
  f32[25] = camPos[1] || 0;
  f32[26] = camPos[2] || 0;
  f32[27] = clusterCount >>> 0;
  u32[28] = clusterCount >>> 0;
  u32[29] = backfaceCull ? 1 : 0;
  u32[30] = 0;
  u32[31] = 0;
  return buf;
}

function makeCpuResult(meshletSet, viewProj, camPos, hiZPyramid, opts, reason = null) {
  const r = cullMeshletClusters(meshletSet, viewProj, camPos, hiZPyramid, opts);
  const mask = new Uint32Array(r.totalClusters);
  for (let i = 0; i < r.visibleClusterIds.length; i++) {
    const id = r.visibleClusterIds[i];
    if (id >= 0 && id < mask.length) mask[id] = 1;
  }
  return {
    backend: 'cpu',
    fallbackReason: reason,
    visibleMask: mask,
    visibleClusterIds: r.visibleClusterIds,
    visibleCount: r.visibleCount,
    totalClusters: r.totalClusters,
    visibleTris: r.visibleTris,
    totalTris: r.totalTris,
    frustumCulled: r.frustumCulled,
    coneCulled: r.coneCulled,
    hiZCulled: r.hiZCulled,
    cullPct: r.cullPct,
    dispatchWorkgroups: Math.ceil(r.totalClusters / WEBGPU_MESHLET_WORKGROUP_SIZE),
  };
}

/**
 * Creates an optional WebGPU compute meshlet culler with automatic CPU fallback.
 * Accepts an injected `opts.device` (for testing or shared WebGPU renderers), or
 * requests an adapter/device from `navigator.gpu`.
 */
export async function createWebGPUMeshletCuller(opts = {}) {
  const usage = globalThis.GPUBufferUsage || {
    UNIFORM: 0x0040,
    STORAGE: 0x0080,
    COPY_DST: 0x0008,
    COPY_SRC: 0x0004,
    MAP_READ: 0x0001,
  };
  const mapReadMode = globalThis.GPUMapMode ? globalThis.GPUMapMode.READ : 0x0001;

  let device = opts.device || null;
  let ownedDevice = false;
  let reason = null;

  if (!device) {
    if (!isWebGPUMeshletsSupported(opts.navigator)) {
      reason = 'webgpu-unavailable';
    } else {
      try {
        const adapter = await (opts.navigator || globalThis.navigator).gpu.requestAdapter(opts.adapterOptions);
        if (!adapter) {
          reason = 'no-webgpu-adapter';
        } else {
          device = await adapter.requestDevice();
          ownedDevice = true;
        }
      } catch (err) {
        reason = err && err.message ? err.message : 'webgpu-init-failed';
      }
    }
  }

  if (!device) {
    return {
      backend: 'cpu',
      available: false,
      reason,
      workgroupSize: WEBGPU_MESHLET_WORKGROUP_SIZE,
      async cull(meshletSet, viewProj, camPos = [0, 0, 0], cullOpts = {}) {
        return makeCpuResult(meshletSet, viewProj, camPos, cullOpts.hiZPyramid || null, cullOpts, reason);
      },
      destroy() {},
    };
  }

  let wgsl = opts.wgslSource || null;
  if (!wgsl && opts.wgslUrl && typeof fetch === 'function') {
    try {
      const res = await fetch(opts.wgslUrl);
      if (res.ok) wgsl = await res.text();
    } catch {
      wgsl = null;
    }
  }
  if (!wgsl) wgsl = WEBGPU_MESHLET_CULL_WGSL;

  const shaderModule = device.createShaderModule({ code: wgsl });
  const pipeline = device.createComputePipeline({
    layout: 'auto',
    compute: { module: shaderModule, entryPoint: 'cull_meshlets' },
  });

  const uniformBuf = device.createBuffer({
    size: WEBGPU_CULL_UNIFORM_BYTES,
    usage: usage.UNIFORM | usage.COPY_DST,
  });
  const counterBuf = device.createBuffer({
    size: 4,
    usage: usage.STORAGE | usage.COPY_DST | usage.COPY_SRC,
  });
  const counterReadBuf = device.createBuffer({
    size: 4,
    usage: usage.COPY_DST | usage.MAP_READ,
  });
  const zeroCounter = new Uint32Array([0]);

  let capacity = 0;
  let meshletBuf = null;
  let maskBuf = null;
  let maskReadBuf = null;
  let bindGroup = null;
  let lastMeshletRef = null;

  function ensureCapacity(n) {
    const cap = Math.max(64, Math.ceil(n / 64) * 64);
    if (cap <= capacity && meshletBuf && maskBuf && maskReadBuf) return;
    if (meshletBuf?.destroy) meshletBuf.destroy();
    if (maskBuf?.destroy) maskBuf.destroy();
    if (maskReadBuf?.destroy) maskReadBuf.destroy();
    capacity = cap;
    meshletBuf = device.createBuffer({ size: capacity * 32, usage: usage.STORAGE | usage.COPY_DST });
    maskBuf = device.createBuffer({ size: capacity * 4, usage: usage.STORAGE | usage.COPY_SRC });
    maskReadBuf = device.createBuffer({ size: capacity * 4, usage: usage.COPY_DST | usage.MAP_READ });
    bindGroup = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: uniformBuf } },
        { binding: 1, resource: { buffer: meshletBuf } },
        { binding: 2, resource: { buffer: maskBuf } },
        { binding: 3, resource: { buffer: counterBuf } },
      ],
    });
    lastMeshletRef = null;
  }

  return {
    backend: 'webgpu',
    available: true,
    reason: null,
    workgroupSize: WEBGPU_MESHLET_WORKGROUP_SIZE,
    async cull(meshletSet, viewProj, camPos = [0, 0, 0], cullOpts = {}) {
      const n = meshletSet?.clusters?.length || 0;
      if (n === 0) {
        return makeCpuResult(meshletSet, viewProj, camPos, null, cullOpts, null);
      }
      ensureCapacity(n);
      if (lastMeshletRef !== meshletSet) {
        const packed = packMeshletBuffersForGPU(meshletSet);
        device.queue.writeBuffer(meshletBuf, 0, packed.boundsAndCones);
        lastMeshletRef = meshletSet;
      }

      const planes = extractFrustumPlanes(viewProj);
      const uBuf = buildCullUniformBuffer(planes, camPos, n, cullOpts.backfaceCull !== false);
      device.queue.writeBuffer(uniformBuf, 0, uBuf);
      device.queue.writeBuffer(counterBuf, 0, zeroCounter);

      const workgroups = Math.ceil(n / WEBGPU_MESHLET_WORKGROUP_SIZE);
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginComputePass();
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bindGroup);
      pass.dispatchWorkgroups(workgroups);
      pass.end();
      encoder.copyBufferToBuffer(maskBuf, 0, maskReadBuf, 0, n * 4);
      encoder.copyBufferToBuffer(counterBuf, 0, counterReadBuf, 0, 4);
      device.queue.submit([encoder.finish()]);

      await maskReadBuf.mapAsync(mapReadMode);
      const maskCopy = new Uint32Array(maskReadBuf.getMappedRange(0, n * 4)).slice();
      maskReadBuf.unmap();

      await counterReadBuf.mapAsync(mapReadMode);
      const counterVal = new Uint32Array(counterReadBuf.getMappedRange(0, 4))[0];
      counterReadBuf.unmap();

      const visible = [];
      let visibleTris = 0;
      for (let i = 0; i < n; i++) {
        if (maskCopy[i]) {
          visible.push(meshletSet.clusters[i].id);
          visibleTris += meshletSet.clusters[i].triCount;
        }
      }
      const visibleCount = counterVal || visible.length;
      return {
        backend: 'webgpu',
        fallbackReason: null,
        visibleMask: maskCopy,
        visibleClusterIds: Int32Array.from(visible),
        visibleCount,
        totalClusters: n,
        visibleTris,
        totalTris: meshletSet.totalTris || 0,
        frustumCulled: null,
        coneCulled: null,
        hiZCulled: 0,
        cullPct: ((n - visibleCount) / n) * 100,
        dispatchWorkgroups: workgroups,
      };
    },
    destroy() {
      uniformBuf?.destroy?.();
      counterBuf?.destroy?.();
      counterReadBuf?.destroy?.();
      meshletBuf?.destroy?.();
      maskBuf?.destroy?.();
      maskReadBuf?.destroy?.();
      if (ownedDevice) device?.destroy?.();
    },
  };
}

/**
 * Packs meshlet normal cones into a flat Float32Array(cones.length * 4): [ax, ay, az, cutoff].
 * Accepts `{ axis, cutoff }` (from computeMeshletBoundingCones) or `{ coneAxis, coneCutoff }`.
 */
export function buildNormalConeUniforms(cones = []) {
  const list = Array.isArray(cones) ? cones : [];
  const out = new Float32Array(list.length * 4);
  for (let i = 0; i < list.length; i++) {
    const c = list[i] || {};
    const axis = c.axis || c.coneAxis || [0, 1, 0];
    const cutoff = c.cutoff !== undefined ? c.cutoff : (c.coneCutoff !== undefined ? c.coneCutoff : 1.0);
    const o = i * 4;
    out[o] = Number(axis[0]) || 0;
    out[o + 1] = Number(axis[1]) || 0;
    out[o + 2] = Number(axis[2]) || 0;
    out[o + 3] = Number.isFinite(Number(cutoff)) ? Number(cutoff) : 1.0;
  }
  return out;
}

/**
 * CPU normal-cone backface visibility test matching `cull_meshlets` WGSL logic.
 * Returns `true` if visible, `false` if backface culled.
 */
export function cullMeshletConeCPU(cone, viewPos = [0, 0, 0], center = null) {
  if (!cone) return true;
  const cutoff = cone.cutoff !== undefined ? Number(cone.cutoff) : (cone.coneCutoff !== undefined ? Number(cone.coneCutoff) : 1.0);
  if (!Number.isFinite(cutoff) || cutoff >= 0.999) return true;

  const axis = cone.axis || cone.coneAxis || [0, 1, 0];
  const origin = center || cone.apex || cone.center || [0, 0, 0];
  const vx = (origin[0] || 0) - (viewPos[0] || 0);
  const vy = (origin[1] || 0) - (viewPos[1] || 0);
  const vz = (origin[2] || 0) - (viewPos[2] || 0);
  const dist = Math.hypot(vx, vy, vz);
  if (dist <= 1e-8) return true;

  const aLen = Math.hypot(axis[0] || 0, axis[1] || 0, axis[2] || 0);
  if (aLen <= 1e-8) return true;
  const ax = (axis[0] || 0) / aLen;
  const ay = (axis[1] || 0) / aLen;
  const az = (axis[2] || 0) / aLen;
  const dotAxis = vx * ax + vy * ay + vz * az;
  const radius = Number(cone.radius) || 0;

  if (radius > 0) {
    if (dist > radius && dotAxis >= cutoff * dist + radius) return false;
    return true;
  }
  return !(dotAxis > cutoff * dist);
}
