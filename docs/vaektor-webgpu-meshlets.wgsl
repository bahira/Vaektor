// VÆKTOR Optional WebGPU Meshlet Cluster Culling Compute Shader
// Pairs directly with `engine/meshlet-clusters.mjs` packMeshletBuffersForGPU().
// Conservative 6-plane frustum sphere test + normal-cone backface rejection.

struct CullUniforms {
  planes: array<vec4<f32>, 6>,
  camPosAndCount: vec4<f32>, // xyz = camPos, w = clusterCount (bitcast u32 or float)
  flags: vec4<u32>,          // x = clusterCount, y = backfaceCull (0/1), z = reserved, w = reserved
};

struct MeshletBoundsCone {
  sphere: vec4<f32>, // xyz = center, w = radius
  cone: vec4<f32>,   // xyz = axis, w = sin(maxAngle) cutoff (>=0.999 disables)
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

  // Stage 1: Gribb-Hartmann 6-plane frustum sphere test
  for (var i: u32 = 0u; i < 6u; i = i + 1u) {
    let p = uCull.planes[i];
    let dist = dot(p.xyz, center) + p.w;
    if (dist < -radius) {
      visibleMask[idx] = 0u;
      return;
    }
  }

  // Stage 2: Conservative normal-cone backface cluster rejection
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
