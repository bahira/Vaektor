import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { createPresetImage } from '../engine/img-to-vaektor.mjs';
import { encodePNG } from '../scripts/image-io.mjs';

const execFileAsync = promisify(execFile);
const SERVER_PATH = fileURLToPath(new URL('./vaektor-mcp.mjs', import.meta.url));
const SETUP_PATH = fileURLToPath(new URL('./setup.mjs', import.meta.url));

function createMcpClient({ framed = false, extraHeaders = [] } = {}) {
  const child = spawn(process.execPath, [SERVER_PATH], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let buf = Buffer.alloc(0);
  let nextId = 1;
  const pending = new Map();
  let stderr = '';

  child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });

  const dispatch = (msg) => {
    const id = Array.isArray(msg) ? msg[0]?.id : msg.id;
    const key = Array.isArray(msg) ? `batch:${id}` : id;
    const entry = pending.get(key) || pending.get(id);
    if (entry) {
      pending.delete(key);
      pending.delete(id);
      entry.resolve(msg);
    }
  };

  child.stdout.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      if (buf.length === 0) break;
      if (framed) {
        const sep = buf.indexOf('\r\n\r\n');
        if (sep === -1) break;
        const m = /^content-length:\s*(\d+)\s*$/im.exec(buf.subarray(0, sep).toString('ascii'));
        assert.ok(m, 'Missing Content-Length header in framed response');
        const len = Number.parseInt(m[1], 10);
        if (buf.length < sep + 4 + len) break;
        const msg = JSON.parse(buf.subarray(sep + 4, sep + 4 + len).toString('utf8'));
        buf = buf.subarray(sep + 4 + len);
        dispatch(msg);
      } else {
        const nl = buf.indexOf(0x0a);
        if (nl === -1) break;
        const line = buf.subarray(0, nl).toString('utf8').trim();
        buf = buf.subarray(nl + 1);
        if (!line) continue;
        dispatch(JSON.parse(line));
      }
    }
  });

  const sendRaw = (obj) => {
    const json = JSON.stringify(obj);
    if (framed) {
      const len = Buffer.byteLength(json, 'utf8');
      const headers = [...extraHeaders, `Content-Length: ${len}`].join('\r\n');
      child.stdin.write(`${headers}\r\n\r\n${json}`);
    } else {
      child.stdin.write(`${json}\n`);
    }
  };

  const request = (method, params) => {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timeout waiting for ${method} (stderr: ${stderr})`));
      }, 5000);
      pending.set(id, {
        resolve: (msg) => { clearTimeout(timer); resolve(msg); },
      });
      sendRaw({ jsonrpc: '2.0', id, method, params });
    });
  };

  const batchRequest = (items) => {
    const key = `batch:${items[0].id}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(key);
        reject(new Error(`Timeout waiting for batch (stderr: ${stderr})`));
      }, 5000);
      pending.set(key, {
        resolve: (msg) => { clearTimeout(timer); resolve(msg); },
      });
      sendRaw(items);
    });
  };

  const notify = (method, params) => sendRaw({ jsonrpc: '2.0', method, params });
  const close = () => new Promise((resolve) => {
    child.once('close', () => resolve({ stderr }));
    child.stdin.end();
  });

  return { request, batchRequest, notify, close };
}

test('vaektor-mcp 2025-06-18 NDJSON: 60 tools, 17 resources, 10 prompts, batch, structured errors', async () => {
  const client = createMcpClient({ framed: false });
  try {
    const init = await client.request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'test-client', version: '2.0.0' },
    });
    assert.equal(init.result.protocolVersion, '2025-06-18');
    assert.equal(init.result.serverInfo.name, 'vaektor-mcp');
    assert.equal(init.result.serverInfo.version, '3.13.0');
    assert.equal(typeof init.result.instructions, 'string');
    assert.ok(init.result.instructions.includes('vaektor_convert_pose'));
    assert.ok(init.result.capabilities.prompts);
    assert.ok(init.result.capabilities.logging);
    client.notify('notifications/initialized', {});

    const ping = await client.request('ping');
    assert.deepEqual(ping.result, {});

    const logLvl = await client.request('logging/setLevel', { level: 'warning' });
    assert.deepEqual(logLvl.result, {});
    const badLvl = await client.request('logging/setLevel', { level: 'nope' });
    assert.equal(badLvl.error.code, -32602);

    // JSON-RPC 2.0 batch array request
    const batchResp = await client.batchRequest([
      { jsonrpc: '2.0', id: 901, method: 'ping' },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 902, method: 'resources/templates/list' },
    ]);
    assert.equal(Array.isArray(batchResp), true);
    assert.equal(batchResp.length, 2);
    assert.deepEqual(batchResp[0].result, {});
    assert.deepEqual(batchResp[1].result, { resourceTemplates: [] });

    // 64 tools with annotations + outputSchema
    const toolsList = await client.request('tools/list');
    assert.equal(toolsList.result.tools.length, 64);
    for (const t of toolsList.result.tools) {
      assert.equal(typeof t.title, 'string');
      assert.equal(t.annotations?.readOnlyHint, true);
      assert.equal(t.annotations?.destructiveHint, false);
      assert.equal(t.annotations?.idempotentHint, true);
      assert.equal(t.annotations?.openWorldHint, false);
      assert.ok(t.outputSchema, `Missing outputSchema on ${t.name}`);
    }

    // 18 resources
    const resList = await client.request('resources/list');
    assert.equal(resList.result.resources.length, 18);
    for (const r of resList.result.resources) {
      const read = await client.request('resources/read', { uri: r.uri });
      assert.equal(read.result.contents.length, 1);
      assert.ok(read.result.contents[0].text.length > 0, `Empty resource ${r.uri}`);
    }

    // 11 prompts
    const promptList = await client.request('prompts/list');
    assert.equal(promptList.result.prompts.length, 11);
    for (const p of promptList.result.prompts) {
      const got = await client.request('prompts/get', { name: p.name, arguments: {} });
      assert.equal(got.result.messages.length, 1);
      assert.equal(got.result.messages[0].role, 'user');
      assert.ok(got.result.messages[0].content.text.length > 20);
    }

    const call = async (name, args = {}) => {
      const resp = await client.request('tools/call', { name, arguments: args });
      assert.ok(resp.result, `Expected result for ${name}: ${JSON.stringify(resp)}`);
      // Verify compact JSON (no pretty newlines)
      assert.equal(resp.result.content[0].text.includes('\n'), false, `Expected compact JSON for ${name}`);
      return resp.result;
    };

    // 1. vaektor_info
    const info = await call('vaektor_info');
    assert.equal(info.structuredContent.wasm.bytes, 11054);
    assert.equal(info.structuredContent.wasm.imports, 0);

    // 2. vaektor_se3_exp (scalar + batch)
    const exp1 = await call('vaektor_se3_exp', { twist: [0.3, -0.2, 0.5, Math.PI, 0, 0] });
    const pose1 = exp1.structuredContent.pose;
    const expBatch = await call('vaektor_se3_exp', {
      twists: [
        [0, 0, 0, 0, 0, 0],
        [0.1, 0.2, 0.3, 0.4, -0.5, 0.6],
      ],
    });
    assert.equal(expBatch.structuredContent.count, 2);
    assert.equal(expBatch.structuredContent.poses[0][0], 1);

    // 3. vaektor_se3_log
    const log1 = await call('vaektor_se3_log', { pose: pose1 });
    const expRt = await call('vaektor_se3_exp', { twist: log1.structuredContent.twist });
    for (let i = 0; i < 7; i++) {
      assert.ok(Math.abs(expRt.structuredContent.pose[i] - pose1[i]) < 1e-13);
    }

    // 4. vaektor_se3_jacobian + self-healing structured errors
    const jac = await call('vaektor_se3_jacobian', { twist: [0.2, -0.1, 0.4, 0.3, -0.2, 0.5] });
    assert.equal(jac.structuredContent.matrix.length, 36);
    const singErr = await call('vaektor_se3_jacobian', { twist: [0, 0, 0, 2 * Math.PI, 0, 0], inverse: true });
    assert.equal(singErr.isError, true);
    assert.equal(singErr.structuredContent.code, 'SINGULARITY_2PI');

    const badLen = await call('vaektor_se3_exp', { twist: [1, 2, 3] });
    assert.equal(badLen.isError, true);
    assert.equal(badLen.structuredContent.code, 'INVALID_VECTOR_LENGTH');

    // 5. vaektor_se3_compose (scalar + geodesic_distance + batch)
    const pose2 = expBatch.structuredContent.poses[1];
    const rel = await call('vaektor_se3_compose', { op: 'relative', a: pose1, b: pose2 });
    const rebuilt = await call('vaektor_se3_compose', { op: 'compose', a: pose1, b: rel.structuredContent.pose });
    for (let i = 0; i < 7; i++) {
      assert.ok(Math.abs(rebuilt.structuredContent.pose[i] - pose2[i]) < 1e-13);
    }
    const gDist = await call('vaektor_se3_compose', { op: 'geodesic_distance', a: pose1, b: pose2, rotWeight: 1.5 });
    assert.ok(gDist.structuredContent.distance > 0);
    const pts = await call('vaektor_se3_compose', { op: 'transform_point', a: [1, 0, 0, 0, 2, 3, 4], points: [[1, 1, 1], [0, 0, 0]] });
    assert.equal(pts.structuredContent.count, 2);
    assert.deepEqual(pts.structuredContent.points[0], [3, 4, 5]);
    const invBatch = await call('vaektor_se3_compose', { op: 'invert', poses: [pose1, pose2] });
    assert.equal(invBatch.structuredContent.count, 2);

    // 6. vaektor_se3_interpolate
    const interp = await call('vaektor_se3_interpolate', { a: [1, 0, 0, 0, 0, 0, 0], b: pose2, t: [0, 0.5, 1] });
    assert.equal(interp.structuredContent.count, 3);

    // 7. vaektor_ik_2bone
    const ik = await call('vaektor_ik_2bone', { root: [0, 1.4, 0], target: [0.1, 1.15, 0.35], l1: 0.3, l2: 0.27, pole: [0.5, 0, -0.5] });
    assert.ok(ik.structuredContent.error < 1e-12);

    // 8. vaektor_fk_chain
    const fk = await call('vaektor_fk_chain', {
      bones: [{ name: 'hip', rest: [0, 1, 0] }, { name: 'spine', parent: 'hip', rest: [0, 0.5, 0] }],
      twists: [[0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]],
    });
    assert.deepEqual(fk.structuredContent.bones[1].worldPose, [1, 0, 0, 0, 0, 1.5, 0]);

    // 9. vaektor_pose_codec
    const enc = await call('vaektor_pose_codec', { action: 'encode', poses: [pose1, pose2], delta: true });
    assert.equal(enc.structuredContent.format, 'VKP1');
    const dec = await call('vaektor_pose_codec', { action: 'decode', base64: enc.structuredContent.base64 });
    assert.equal(dec.structuredContent.count, 2);

    // 10. vaektor_s2_nearest_pose
    const cloud = Array.from({ length: 64 }, (_, i) => [1, 0, 0, 0, Math.floor(i / 8) * 10 + (i % 8) * 0.1, 0, 0]);
    const nn = await call('vaektor_s2_nearest_pose', { poses: cloud, query: [1, 0, 0, 0, 30.22, 0, 0], pageSize: 8, adaptive: true });
    assert.equal(nn.structuredContent.index, 26);
    assert.ok(nn.structuredContent.pagesPruned > 0);

    // 11. vaektor_s3_filter (synthetic + omitSeries)
    const s3 = await call('vaektor_s3_filter', {
      synthetic: { steps: 200, dt: 0.01, spikeEvery: 40, spikeAngle: 1.5 },
      omitSeries: true,
    });
    assert.equal(s3.structuredContent.count, 200);
    assert.ok(s3.structuredContent.healed > 0);
    assert.ok(s3.structuredContent.improvementRatio > 1);
    assert.equal(s3.structuredContent.filtered, undefined);

    // 12. vaektor_convert_pose across all 5 formats + bad matrix error code
    const convV = await call('vaektor_convert_pose', { from: 'vaektor', pose: pose2, degrees: true });
    const convX = await call('vaektor_convert_pose', {
      from: 'xyzw',
      quaternion: convV.structuredContent.xyzw.quaternion,
      translation: convV.structuredContent.xyzw.translation,
      to: ['pose'],
    });
    for (let i = 0; i < 7; i++) {
      assert.ok(Math.abs(convX.structuredContent.pose[i] - convV.structuredContent.pose[i]) < 1e-13);
    }
    const convM = await call('vaektor_convert_pose', { from: 'matrix4', matrix4: convV.structuredContent.matrix4ColMajor, to: ['pose'] });
    for (let i = 0; i < 7; i++) {
      assert.ok(Math.abs(convM.structuredContent.pose[i] - convV.structuredContent.pose[i]) < 1e-13);
    }
    const convE = await call('vaektor_convert_pose', { from: 'euler', euler: convV.structuredContent.eulerZYX, order: 'ZYX', degrees: true, translation: [1, 2, 3], to: ['pose'] });
    assert.equal(convE.structuredContent.pose[4], 1);
    const convAA = await call('vaektor_convert_pose', { from: 'axis_angle', axis: [0, 1, 0], angle: 90, degrees: true, to: ['axisAngle'] });
    assert.ok(Math.abs(convAA.structuredContent.axisAngle.angle - 90) < 1e-12);
    const badMat = await call('vaektor_convert_pose', { from: 'matrix4', matrix4: [2,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1] });
    assert.equal(badMat.isError, true);
    assert.equal(badMat.structuredContent.code, 'INVALID_ROTATION_MATRIX');

    // 13. vaektor_pipeline (single round-trip chaining + recursive guard)
    const pipe = await call('vaektor_pipeline', {
      includeIntermediate: false,
      steps: [
        { tool: 'vaektor_se3_compose', arguments: { op: 'relative', a: pose1, b: pose2 } },
        { tool: 'vaektor_se3_log', arguments: { pose: '$prev.pose' } },
        { tool: 'vaektor_se3_jacobian', arguments: { twist: '$step[1].twist', inverse: true } },
      ],
    });
    assert.equal(pipe.structuredContent.stepCount, 3);
    assert.equal(pipe.structuredContent.steps, undefined);
    assert.equal(pipe.structuredContent.finalResult.matrix.length, 36);
    const recErr = await call('vaektor_pipeline', { steps: [{ tool: 'vaektor_pipeline', arguments: { steps: [] } }] });
    assert.equal(recErr.isError, true);

    // 14. vaektor_verify_selfcheck
    const selfcheck = await call('vaektor_verify_selfcheck');
    assert.equal(selfcheck.structuredContent.pass, true);

    // 15. vaektor_se3_spline
    const sp = await call('vaektor_se3_spline', {
      poses: [[1, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 1, 0, 0], [1, 0, 0, 0, 2, 1, 0]],
      u: 1.0,
      includeVelocity: true,
    });
    assert.equal(sp.structuredContent.pose.length, 7);
    assert.equal(sp.structuredContent.velocityTwist.length, 6);

    // 16. vaektor_frechet_mean
    const fm = await call('vaektor_frechet_mean', {
      poses: [[1, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 2, 0, 0]],
      includeCovariance: true,
    });
    assert.equal(fm.structuredContent.converged, true);
    assert.ok(Math.abs(fm.structuredContent.mean[4] - 1) < 1e-10);
    assert.equal(fm.structuredContent.covariance.length, 36);

    // 17. vaektor_register_points
    const reg = await call('vaektor_register_points', {
      sourcePoints: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]],
      targetPoints: [[2, 0, 0], [3, 0, 0], [2, 1, 0], [2, 0, 1]],
    });
    assert.ok(reg.structuredContent.rmsError < 1e-12);
    assert.ok(Math.abs(reg.structuredContent.pose[4] - 2) < 1e-12);

    // 18. vaektor_chain_ik
    const cik = await call('vaektor_chain_ik', {
      joints: [
        { offset: [0.5, 0, 0], axis: [0, 0, 1], angle: 0.1 },
        { offset: [0.5, 0, 0], axis: [0, 0, 1], angle: 0.2 },
        { offset: [0.5, 0, 0], axis: [0, 0, 1], angle: -0.1 },
      ],
      target: [1.0, 0.5, 0],
    });
    assert.equal(cik.structuredContent.converged, true);

    // 19. vaektor_pose_graph
    const pg = await call('vaektor_pose_graph', {
      nodes: [[1, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 1.1, 0.05, 0]],
      edges: [{ from: 0, to: 1, measurement: [1, 0, 0, 0, 1, 0, 0] }],
    });
    assert.equal(pg.structuredContent.converged, true);
    assert.ok(pg.structuredContent.finalMaxError < 1e-10);

    // 20. vaektor_screw_decompose
    const sd = await call('vaektor_screw_decompose', { poseOrTwist: [0, 0, 2, 0, 0, 1], bodyRadius: 0.5 });
    assert.ok(Math.abs(sd.structuredContent.angleRad - 1) < 1e-12);
    assert.ok(sd.structuredContent.sweptRadius >= 0.5);

    // 21. vaektor_dual_quat
    const dq = await call('vaektor_dual_quat', { op: 'to_dq', pose: [1, 0, 0, 0, 1, 2, 3] });
    assert.equal(dq.structuredContent.dualQuat.length, 8);
    const dqBack = await call('vaektor_dual_quat', { op: 'to_pose', dualQuat: dq.structuredContent.dualQuat });
    assert.ok(Math.abs(dqBack.structuredContent.pose[6] - 3) < 1e-12);

    // 22. vaektor_trajectory_diff
    const td = await call('vaektor_trajectory_diff', {
      trajA: [[1, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 1, 0, 0]],
      trajB: [[1, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 1.5, 0, 0]],
    });
    assert.equal(td.structuredContent.frames, 2);
    assert.ok(Math.abs(td.structuredContent.ateTransMax - 0.5) < 1e-12);

    // 23. vaektor_rigid_fracture
    const rf = await call('vaektor_rigid_fracture', {
      count: 16, origin: [0, 3, 0], blastOrigin: [0, 0, 0], blastImpulse: 18, steps: 10, dt: 0.05, floorY: 0, seed: 42,
    });
    assert.equal(rf.structuredContent.count, 16);
    assert.equal(rf.structuredContent.poses.length, 16);
    assert.ok(rf.structuredContent.maxSpeed > 0);
    for (const p of rf.structuredContent.poses) {
      assert.ok(Math.abs(Math.hypot(p[0], p[1], p[2], p[3]) - 1) < 1e-12);
    }

    // 24. vaektor_crowd_step
    const cs = await call('vaektor_crowd_step', {
      vehicles: 12,
      pedestrians: 20,
      hazards: [{ origin: [0, 0, 0], panicRadius: 20, launchRadius: 10, blastImpulse: 16 }],
      steps: 8,
      dt: 0.05,
      seed: 77,
    });
    assert.equal(cs.structuredContent.totalAgents, 32);
    assert.equal(cs.structuredContent.poses.length, 32);
    assert.ok(cs.structuredContent.fleeingCount > 0);
    assert.ok(cs.structuredContent.launchedCount >= 0);
    assert.ok(cs.structuredContent.maxSpeed > 0);

    // 25. vaektor_rig_evaluate
    const rig = await call('vaektor_rig_evaluate', {
      bones: [
        { name: 'root', parent: -1, restPose: [1, 0, 0, 0, 0, 0, 0] },
        { name: 'arm', parent: 0, restPose: [1, 0, 0, 0, 0, 1, 0] },
      ],
      twists: [
        [0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 1.5707963267948966],
      ],
      points: [[0, 1.5, 0]],
      joints: [[0, 1, 0, 0]],
      weights: [[0.5, 0.5, 0, 0]],
    });
    assert.equal(rig.structuredContent.boneCount, 2);
    assert.equal(rig.structuredContent.skinDualQuats.length, 2);
    assert.equal(rig.structuredContent.skinnedPoints.length, 1);

    // 26. vaektor_hitbox_check
    const hb = await call('vaektor_hitbox_check', {
      items: [
        { id: 'orb', hitbox: { type: 'sphere', radius: 0.6 }, pose: [1, 0, 0, 0, 0, 0, 0] },
        { id: 'box', hitbox: { type: 'obb', halfExtents: [0.5, 0.5, 0.5] }, pose: [1, 0, 0, 0, 0.8, 0, 0] },
      ],
      ray: { origin: [0, 0, -4], dir: [0, 0, 1] },
    });
    assert.equal(hb.structuredContent.collisionCount, 1);
    assert.equal(hb.structuredContent.rayHits.length, 1);
    assert.equal(hb.structuredContent.rayHits[0].id, 'orb');

    // 27. vaektor_cloth_step
    const cl = await call('vaektor_cloth_step', {
      cols: 8,
      rows: 6,
      wind: [0, 0, 3.0],
      steps: 12,
      floorY: 0,
      colliders: [{ hitbox: { type: 'sphere', radius: 0.4 }, pose: [1, 0, 0, 0, 0, 1.4, 0.2] }],
    });
    assert.equal(cl.structuredContent.vertexCount, 9 * 7);
    assert.ok(cl.structuredContent.maxStretch < 0.25);

    // 28. vaektor_camera_director
    const cam = await call('vaektor_camera_director', {
      op: 'cutscene',
      t: 1.5,
      isPortrait: true,
      shots: [{ id: 's1', duration: 3, keyframes: [{ eye: [0, 3, 10], target: [0, 1, 0] }, { eye: [5, 4, 8], target: [0, 1, 0] }] }],
    });
    assert.equal(cam.structuredContent.shotId, 's1');
    assert.equal(cam.structuredContent.pose.length, 7);
    assert.equal(cam.structuredContent.active, true);

    // 29. vaektor_world_layout
    const worldSpec = {
      bounds: { minX: -20, maxX: 20, minZ: -20, maxZ: 20 },
      biomes: [{ id: 'snow', climate: 'tundra', rect: [-20, 20, -20, 20], priority: 1 }],
      rooms: [{ id: 'vault', w: 10, d: 10, portals: [{ to: null, x: 0, z: 4 }] }],
      overworldPortals: [{ to: 'vault', x: 0, z: -5 }],
    };
    const wVal = await call('vaektor_world_layout', { op: 'validate', spec: worldSpec });
    assert.equal(wVal.structuredContent.valid, true);
    const wPath = await call('vaektor_world_layout', { op: 'path', spec: worldSpec, fromRoom: null, toRoom: 'vault' });
    assert.equal(wPath.structuredContent.reachable, true);
    assert.equal(wPath.structuredContent.hops, 1);

    // 30. vaektor_rpg_simulate
    const rpgStrike = await call('vaektor_rpg_simulate', { op: 'strike', atk: 48, def: 8, risk: 15, chainStep: 1, rollHit: 0.1, rollCrit: 0.1 });
    assert.equal(rpgStrike.structuredContent.hit, true);
    const rpgWep = await call('vaektor_rpg_simulate', { op: 'weapon_progression', wxp: 350 });
    assert.equal(rpgWep.structuredContent.rank, 4);
    const rpgRank = await call('vaektor_rpg_simulate', { op: 'style_rank', score: 220 });
    assert.equal(rpgRank.structuredContent.rank, 'SSS');
    const rpgQuest = await call('vaektor_rpg_simulate', {
      op: 'quest_step',
      questSpec: { sideQuests: [{ id: 'q1', eventType: 'chest', need: 1, rewardGold: 100 }] },
      events: [{ type: 'chest', id: 'c1' }],
      claimQuestId: 'q1',
    });
    assert.equal(rpgQuest.structuredContent.claim.ok, true);

    // 31. vaektor_glb_inspect (synthetic GLB 2.0 base64 + path traversal rejection)
    const posBuf = Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0, 2, 0]).buffer);
    const idxBuf = Buffer.from(new Uint16Array([0, 1, 2, 0]).buffer); // 4th uint16 pads to 4-byte align
    const binBuf = Buffer.concat([posBuf, idxBuf]);
    const gltfJson = JSON.stringify({
      asset: { version: '2.0', generator: 'vaektor-test' },
      buffers: [{ byteLength: binBuf.byteLength }],
      bufferViews: [
        { buffer: 0, byteOffset: 0, byteLength: posBuf.byteLength },
        { buffer: 0, byteOffset: posBuf.byteLength, byteLength: 6 },
      ],
      accessors: [
        { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 2, 0] },
        { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' },
      ],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    });
    const jsonPadLen = (4 - (Buffer.byteLength(gltfJson, 'utf8') % 4)) % 4;
    const jsonBuf = Buffer.from(gltfJson + ' '.repeat(jsonPadLen), 'utf8');
    const totalLen = 12 + 8 + jsonBuf.byteLength + 8 + binBuf.byteLength;
    const glb = Buffer.alloc(totalLen);
    glb.writeUInt32LE(0x46546c67, 0);
    glb.writeUInt32LE(2, 4);
    glb.writeUInt32LE(totalLen, 8);
    glb.writeUInt32LE(jsonBuf.byteLength, 12);
    glb.writeUInt32LE(0x4e4f534a, 16);
    jsonBuf.copy(glb, 20);
    const binOff = 20 + jsonBuf.byteLength;
    glb.writeUInt32LE(binBuf.byteLength, binOff);
    glb.writeUInt32LE(0x004e4942, binOff + 4);
    binBuf.copy(glb, binOff + 8);
    const glbOk = await call('vaektor_glb_inspect', { base64: glb.toString('base64'), rigMode: 'auto' });
    assert.equal(glbOk.structuredContent.vertCount, 3);
    assert.equal(glbOk.structuredContent.triCount, 1);
    assert.equal(glbOk.structuredContent.boneCount > 0, true);
    const glbTrav = await call('vaektor_glb_inspect', { path: '../package.json' });
    assert.equal(glbTrav.isError, true);

    // 32. vaektor_mesh_generate
    const mg = await call('vaektor_mesh_generate', { primitive: 'torus', segsU: 16, segsV: 8, includeObj: true });
    assert.equal(mg.structuredContent.triCount, 16 * 8 * 2);
    assert.ok(mg.structuredContent.obj.startsWith('# VÆKTOR Mesh'));

    // 33. vaektor_particle_sim
    const ps = await call('vaektor_particle_sim', { count: 48, steps: 10, floorY: 0, sampleLimit: 6, seed: 99 });
    assert.ok(ps.structuredContent.activeCount > 0);
    assert.ok(ps.structuredContent.sampleParticles.length <= 6);

    // 34. vaektor_scene_scaffold
    const scf = await call('vaektor_scene_scaffold', { template: 'hd2d-action-rpg', name: 'Chrono Spire', climates: ['desert', 'tundra'] });
    assert.equal(scf.structuredContent.slug, 'chrono-spire');
    assert.ok(scf.structuredContent.files.length >= 3);

    // 35. vaektor_se3_mitm_search (Z_2 q ~ -q invariance + pruning + greedy clustering)
    const mitmA = Array.from({ length: 32 }, (_, i) => [1, 0, 0, 0, Math.floor(i / 8) * 10 + (i % 8) * 0.05, 0, 0]);
    const mitmB = Array.from({ length: 32 }, (_, i) => [1, 0, 0, 0, 0, Math.floor(i / 8) * 10 + (i % 8) * 0.05, 0]);
    const mitmTgt = [-1, 0, 0, 0, 20.1, 30.15, 0]; // negated quaternion q ~ -q
    const mitm = await call('vaektor_se3_mitm_search', { libA: mitmA, libB: mitmB, target: mitmTgt, blockSize: 8, wTrans: 0.5, cluster: true });
    assert.equal(mitm.structuredContent.bestA, 18);
    assert.equal(mitm.structuredContent.bestB, 27);
    assert.ok(mitm.structuredContent.bestDist < 1e-12);
    assert.ok(mitm.structuredContent.blocksOpened < mitm.structuredContent.blocksTotal);
    assert.ok(mitm.structuredContent.prunedPct > 0);
    assert.equal(mitm.structuredContent.usedFlatFallback, false);

    // 36. vaektor_exact_numerics (Kulisch92 + Mahler (2-U))
    const kSum = await call('vaektor_exact_numerics', { op: 'kulisch_sum', values: [1e100, Math.PI, -1e100] });
    assert.equal(kSum.structuredContent.exact, Math.PI);
    assert.equal(kSum.structuredContent.naive, 0);
    assert.equal(kSum.structuredContent.receiptSha256.length, 64);

    const ghost = new Array(256).fill(0);
    ghost[0] = 2; ghost[1] = -1;
    const mh = await call('vaektor_exact_numerics', { op: 'mahler_logdet', coeffs: ghost });
    assert.ok(Math.abs(mh.structuredContent.logDetPerDim - Math.LN2) < 1e-13);

    // 37. vaektor_freivalds_verify (valid + CRT blind-spot forgery catch)
    const convOk = await call('vaektor_freivalds_verify', { op: 'conv1d', x: [1, 2, 3, 4, 5], w: [2, -1], y: [0, 1, 2, 3] });
    assert.equal(convOk.structuredContent.valid, true);
    const convBad = await call('vaektor_freivalds_verify', { op: 'conv1d', x: [1, 2, 3, 4, 5], w: [2, -1], y: [0, 1 + 30030, 2, 3] });
    assert.equal(convBad.structuredContent.valid, false);

    // 38. vaektor_valuation_rbf_filter (0 false negatives)
    const rbfVals = [0, 0.2, 0.8, 1.5, 2.0, 3.0, 5.0, -4.0, 0.01];
    const vf = await call('vaektor_valuation_rbf_filter', { values: rbfVals, tau: 0.05, mode: 'ieee-order', includeIndices: true });
    assert.equal(vf.structuredContent.falseNegatives, 0);
    assert.ok(vf.structuredContent.prunedCount > 0);
    assert.ok(Array.isArray(vf.structuredContent.keptIndices));

    // 39. vaektor_se3_mitm_benchmark
    const mb = await call('vaektor_se3_mitm_benchmark', { nA: 64, nB: 64, blockSize: 16, sigma: 0.02, cluster: true });
    assert.equal(mb.structuredContent.exactMatch, true);
    assert.equal(mb.structuredContent.antipodalMatch, true);
    assert.ok(mb.structuredContent.prunedPct > 50);

    // 40. vaektor_img_to_scene (preset -> GLB + base64 PNG -> standalone HTML)
    const i2vPreset = await call('vaektor_img_to_scene', {
      preset: 'neon-crest',
      mode: 'extrude',
      resolution: 20,
      includeCode: true,
      includeGlbBase64: true,
    });
    assert.equal(i2vPreset.structuredContent.mode, 'extrude');
    assert.ok(i2vPreset.structuredContent.vertices > 0 && i2vPreset.structuredContent.triangles > 0);
    assert.ok(i2vPreset.structuredContent.glbBytes > 100 && typeof i2vPreset.structuredContent.glbBase64 === 'string');
    assert.ok(i2vPreset.structuredContent.esmCode.includes('imgToVaektor'));

    const sampleImg = createPresetImage('orbital-relic', 24);
    const pngDataUrl = `data:image/png;base64,${Buffer.from(encodePNG(sampleImg.width, sampleImg.height, sampleImg.data)).toString('base64')}`;
    const i2vPng = await call('vaektor_img_to_scene', {
      imageBase64: pngDataUrl,
      mode: 'relief',
      resolution: 16,
      includeCode: false,
      includeHtml: true,
    });
    assert.equal(i2vPng.structuredContent.source, 'base64');
    assert.ok(i2vPng.structuredContent.html.includes('<!doctype html>') && i2vPng.structuredContent.html.includes('webgl2'));

    const i2vPareto = await call('vaektor_img_to_scene', {
      preset: 'neon-crest',
      pareto: 'knee',
      includeCode: false,
    });
    assert.equal(i2vPareto.structuredContent.pareto.profile, 'knee');
    assert.ok(i2vPareto.structuredContent.pareto.frontier.length >= 2);
    assert.ok(i2vPareto.structuredContent.pareto.picks.knee);

    const i2vHi = await call('vaektor_img_to_scene', {
      preset: 'neon-crest',
      pareto: 'high-fidelity',
      includeCode: false,
    });
    assert.equal(i2vHi.structuredContent.pareto.profile, 'high-fidelity');

    const i2vUnknown = await call('vaektor_img_to_scene', { preset: 'neon-crest', bogusKey: 1 });
    assert.equal(i2vUnknown.isError, true);
    assert.equal(i2vUnknown.structuredContent.code, 'INVALID_ARGUMENT');

    const i2vConflict = await call('vaektor_img_to_scene', { imagePath: 'README.md', imageBase64: pngDataUrl });
    assert.equal(i2vConflict.isError, true);
    assert.equal(i2vConflict.structuredContent.code, 'INVALID_ARGUMENT');

    const i2vB64Path = await call('vaektor_img_to_scene', { imageBase64: fileURLToPath(new URL('../package.json', import.meta.url)) });
    assert.equal(i2vB64Path.isError, true);
    assert.equal(i2vB64Path.structuredContent.code, 'IMAGE_DECODE_ERROR');

    const i2vMissing = await call('vaektor_img_to_scene', { imagePath: '/nonexistent/path/vaektor_missing.png' });
    assert.equal(i2vMissing.isError, true);
    assert.equal(i2vMissing.structuredContent.code, 'IMAGE_IO_ERROR');

    // RigMesh-3D dual-view articulated mode + GLB round-trip + conflict validation
    const rigImgW = 48;
    const rigImgH = 64;
    const mkRigPng = (front) => {
      const rgba = new Uint8ClampedArray(rigImgW * rigImgH * 4);
      const cx = rigImgW * 0.5;
      const dot = (x, y, rx, ry, r, g, b) => {
        for (let yy = Math.floor(y - ry); yy <= Math.ceil(y + ry); yy++) {
          for (let xx = Math.floor(x - rx); xx <= Math.ceil(x + rx); xx++) {
            if (xx < 0 || yy < 0 || xx >= rigImgW || yy >= rigImgH) continue;
            if (((xx - x) / rx) ** 2 + ((yy - y) / ry) ** 2 <= 1) {
              const o = (yy * rigImgW + xx) * 4;
              rgba[o] = r; rgba[o + 1] = g; rgba[o + 2] = b; rgba[o + 3] = 255;
            }
          }
        }
      };
      const seg = (x0, y0, x1, y1, rad, r, g, b) => {
        const s = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
        for (let i = 0; i <= s; i++) dot(x0 + (x1 - x0) * (i / s), y0 + (y1 - y0) * (i / s), rad, rad, r, g, b);
      };
      const br = front ? 78 : 58;
      dot(cx, rigImgH * 0.11, rigImgW * 0.085, rigImgH * 0.085, br + 10, 82, 92);
      seg(cx, rigImgH * 0.17, cx, rigImgH * 0.22, rigImgW * 0.045, 50, 56, 66);
      dot(cx, rigImgH * 0.31, rigImgW * 0.14, rigImgH * 0.11, br + 6, 78, 88);
      dot(cx, rigImgH * 0.44, rigImgW * 0.115, rigImgH * 0.09, br, 72, 82);
      seg(cx - rigImgW * 0.16, rigImgH * 0.25, cx - rigImgW * 0.38, rigImgH * 0.54, rigImgW * 0.045, br + 4, 80, 90);
      seg(cx + rigImgW * 0.16, rigImgH * 0.25, cx + rigImgW * 0.38, rigImgH * 0.54, rigImgW * 0.045, br + 4, 80, 90);
      seg(cx - rigImgW * 0.095, rigImgH * 0.52, cx - rigImgW * 0.12, rigImgH * 0.94, rigImgW * 0.052, br - 4, 68, 80);
      seg(cx + rigImgW * 0.095, rigImgH * 0.52, cx + rigImgW * 0.12, rigImgH * 0.94, rigImgW * 0.052, br - 4, 68, 80);
      return `data:image/png;base64,${Buffer.from(encodePNG(rigImgW, rigImgH, rgba)).toString('base64')}`;
    };
    const rigFrontUrl = mkRigPng(true);
    const rigBackUrl = mkRigPng(false);
    const i2vRig = await call('vaektor_img_to_scene', {
      imageBase64: rigFrontUrl,
      backImageBase64: rigBackUrl,
      mode: 'articulated',
      resolution: 32,
      includeCode: false,
      includeGlbBase64: true,
    });
    assert.equal(i2vRig.isError, undefined, JSON.stringify(i2vRig.structuredContent));
    assert.equal(i2vRig.structuredContent.mode, 'articulated');
    assert.equal(i2vRig.structuredContent.rigMeta.boneCount, 20);
    assert.equal(i2vRig.structuredContent.rigMeta.submeshCount, 6);
    assert.equal(i2vRig.structuredContent.rigMeta.jointCapCount, 5);
    assert.equal(i2vRig.structuredContent.rigMeta.hasBackView, true);
    assert.equal(i2vRig.structuredContent.rigMeta.preservedSourceSkin, false);
    assert.ok(typeof i2vRig.structuredContent.rigMeta.technique === 'string' && i2vRig.structuredContent.rigMeta.technique.length > 0);
    assert.ok(i2vRig.structuredContent.glbBytes > 10000);

    const i2vGlb = await call('vaektor_img_to_scene', {
      glbBase64: i2vRig.structuredContent.glbBase64,
      name: 'mcp-glb-roundtrip',
      includeCode: false,
    });
    assert.equal(i2vGlb.isError, undefined, JSON.stringify(i2vGlb.structuredContent));
    assert.equal(i2vGlb.structuredContent.source, 'glb-base64');
    assert.equal(i2vGlb.structuredContent.rigMeta.preservedSourceSkin, true);
    assert.equal(i2vGlb.structuredContent.rigMeta.boneCount, 20);

    const i2vBackConflict = await call('vaektor_img_to_scene', {
      imageBase64: rigFrontUrl,
      backImagePath: 'README.md',
      backImageBase64: rigBackUrl,
    });
    assert.equal(i2vBackConflict.isError, true);
    assert.equal(i2vBackConflict.structuredContent.code, 'INVALID_ARGUMENT');

    const i2vGlbConflict = await call('vaektor_img_to_scene', {
      glbBase64: i2vRig.structuredContent.glbBase64,
      preset: 'neon-crest',
    });
    assert.equal(i2vGlbConflict.isError, true);
    assert.equal(i2vGlbConflict.structuredContent.code, 'INVALID_ARGUMENT');

    // Multi-archetype skeletonType checks (winged 26b, mech 22b, quadruped 20b)
    for (const [skel, expectedBones, expectedParts, expectedCaps] of [
      ['winged', 26, 8, 7],
      ['mech', 22, 8, 7],
      ['quadruped', 20, 7, 6],
    ]) {
      const rArch = await call('vaektor_img_to_scene', {
        imageBase64: rigFrontUrl,
        mode: 'articulated',
        skeletonType: skel,
        resolution: 32,
        includeCode: false,
      });
      assert.equal(rArch.isError, undefined, `${skel}: ${JSON.stringify(rArch.structuredContent)}`);
      assert.equal(rArch.structuredContent.rigMeta.skeletonType, skel);
      assert.equal(rArch.structuredContent.rigMeta.boneCount, expectedBones);
      assert.equal(rArch.structuredContent.rigMeta.submeshCount, expectedParts);
      assert.equal(rArch.structuredContent.rigMeta.jointCapCount, expectedCaps);
    }

    // Resource #13: vaektor://algebraic-jewels
    const ajRes = await client.request('resources/read', { uri: 'vaektor://algebraic-jewels' });
    assert.ok(ajRes.result.contents[0].text.includes('xeno-algebraic-jewels'));
  } finally {
    const { stderr } = await client.close();
    assert.equal(stderr, '');
  }
});

test('vaektor-mcp multi-header Content-Length framing (Content-Type before Content-Length)', async () => {
  const client = createMcpClient({
    framed: true,
    extraHeaders: ['Content-Type: application/vscode-jsonrpc; charset=utf-8'],
  });
  try {
    const init = await client.request('initialize', { protocolVersion: '2024-11-05' });
    assert.equal(init.result.protocolVersion, '2024-11-05');
    const ping = await client.request('ping');
    assert.deepEqual(ping.result, {});
  } finally {
    const { stderr } = await client.close();
    assert.equal(stderr, '');
  }
});

test('vaektor-mcp CLI flags & setup.mjs --doctor --json', async () => {
  const v = await execFileAsync(process.execPath, [SERVER_PATH, '--version']);
  assert.ok(v.stdout.includes('3.13.0') && v.stdout.includes('2025-06-18'));

  const h = await execFileAsync(process.execPath, [SERVER_PATH, '--help']);
  assert.ok(h.stdout.includes('Tools (64)'));
  assert.ok(h.stdout.includes('Resources (18)'));
  assert.ok(h.stdout.includes('Prompts (11)'));

  const sc = await execFileAsync(process.execPath, [SERVER_PATH, '--selfcheck']);
  assert.equal(JSON.parse(sc.stdout).pass, true);

  const pc = await execFileAsync(process.execPath, [SERVER_PATH, '--print-config', 'antigravity']);
  assert.ok(JSON.parse(pc.stdout).mcpServers.vaektor);

  const doc = await execFileAsync(process.execPath, [SETUP_PATH, '--doctor', '--json']);
  const report = JSON.parse(doc.stdout);
  assert.equal(report.pass, true);
  assert.equal(report.counts.tools, 64);
  assert.equal(report.counts.resources, 18);
  assert.equal(report.counts.prompts, 11);
  assert.equal(report.companions.craftXlWasm.bytes, 4086);
  assert.equal(report.companions.craftXlWasm.imports, 0);
  assert.equal(report.companions.physicsXlWasm.bytes, 2946);
  assert.equal(report.companions.physicsXlWasm.imports, 0);
  assert.equal(report.framing.multiHeaderContentLength, true);
  assert.ok(report.compactJsonSavings.savedPct > 25);
});

test('vaektor-mcp vaektor_img_to_scene supports RigMesh-3D asset preset titan-ix', async () => {
  const client = createMcpClient({ framed: false });
  try {
    await client.request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'rigmesh-preset-test', version: '1.0.0' },
    });
    const res = await client.request('tools/call', {
      name: 'vaektor_img_to_scene',
      arguments: { preset: 'titan-ix', resolution: 32, includeThreeJs: true, includeCode: true },
    });
    assert.equal(res.result.isError, undefined, JSON.stringify(res.result));
    const sc = res.result.structuredContent;
    assert.equal(sc.mode, 'articulated');
    assert.equal(sc.rigMeta?.skeletonType, 'mech');
    assert.equal(sc.rigMeta?.boneCount, 22);
    assert.ok(sc.threeJsCode?.includes("skeletonType: 'mech'") || sc.threeJsSnippet?.includes("skeletonType: 'mech'"), JSON.stringify(Object.keys(sc)));
    assert.ok(sc.code?.includes('skeletonType: "mech"') || sc.esmCode?.includes('skeletonType: "mech"'), JSON.stringify(Object.keys(sc)));
  } finally {
    const { stderr } = await client.close();
    assert.equal(stderr, '');
  }
});

test('vaektor-mcp supports vaektor_receipt_verify, vaektor_frustum_cull, and Unity/Godot exports', async () => {
  const client = createMcpClient({ framed: false });
  try {
    await client.request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'eco-v4-test', version: '1.0.0' },
    });

    const seedHex = '9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60';
    const signed = await client.request('tools/call', {
      name: 'vaektor_receipt_verify',
      arguments: {
        action: 'sign',
        seedHex,
        payload: { task: 'se3-mcp', pose_count: 8, max_err: 1e-15 },
      },
    });
    assert.equal(signed.result.isError, undefined, JSON.stringify(signed.result));
    assert.equal(signed.result.structuredContent.valid, true);
    assert.equal(signed.result.structuredContent.signatureValid, true);
    const receipt = signed.result.structuredContent.receipt;

    const verified = await client.request('tools/call', {
      name: 'vaektor_receipt_verify',
      arguments: { action: 'verify', receipt },
    });
    assert.equal(verified.result.structuredContent.valid, true);

    const tampered = { ...receipt, pose_count: 999 };
    const bad = await client.request('tools/call', {
      name: 'vaektor_receipt_verify',
      arguments: { action: 'verify', receipt: tampered },
    });
    assert.equal(bad.result.structuredContent.valid, false);

    // Simple identity NDC ortho matrix [-1, 1]^3
    const vp = [
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      0, 0, 0, 1,
    ];
    const cull = await client.request('tools/call', {
      name: 'vaektor_frustum_cull',
      arguments: {
        viewProj: vp,
        leafSize: 1,
        aabbs: [
          { min: [-0.2, -0.2, -0.2], max: [0.2, 0.2, 0.2] },
          { min: [5.0, 5.0, 5.0], max: [6.0, 6.0, 6.0] },
          { min: [-5.0, -5.0, -5.0], max: [-4.0, -4.0, -4.0] },
        ],
      },
    });
    assert.equal(cull.result.isError, undefined, JSON.stringify(cull.result));
    assert.deepEqual(cull.result.structuredContent.visibleIndices, [0]);
    assert.equal(cull.result.structuredContent.culledItems, 2);

    const eng = await client.request('tools/call', {
      name: 'vaektor_img_to_scene',
      arguments: { preset: 'neon-crest', mode: 'extrude', resolution: 16, includeCode: false, includeUnity: true, includeGodot: true },
    });
    assert.equal(eng.result.isError, undefined, JSON.stringify(eng.result));
    assert.ok(eng.result.structuredContent.unityCode?.includes('using UnityEngine;'));
    assert.ok(eng.result.structuredContent.godotCode?.includes('extends Node3D'));
  } finally {
    const { stderr } = await client.close();
    assert.equal(stderr, '');
  }
});

test('vaektor-mcp supports vaektor_megascans_inspect for Fab / Quixel Megascans bundles', async () => {
  const client = createMcpClient({ framed: false });
  try {
    await client.request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'megascans-test', version: '1.0.0' },
    });

    const resp = await client.request('tools/call', {
      name: 'vaektor_megascans_inspect',
      arguments: {
        files: [
          'Nordic_Basalt_LOD2.glb',
          'Nordic_Basalt_LOD0.glb',
          'Nordic_Basalt_4K_Albedo.jpg',
          'Nordic_Basalt_4K_NormalGL.png',
          'Nordic_Basalt_4K_Roughness.jpg',
          'Nordic_Basalt_4K_AO.jpg',
          'metadata.json',
        ],
        metadataJson: JSON.stringify({
          id: 'ms_nordic_01',
          name: 'Nordic Basalt Column',
          meta: [{ key: 'physicalSize', value: '2.0x3.2m' }],
        }),
      },
    });
    assert.equal(resp.result.isError, undefined, JSON.stringify(resp.result));
    const sc = resp.result.structuredContent;
    assert.equal(sc.kind, '3d-asset');
    assert.equal(sc.preferredLod, 'LOD0');
    assert.equal(sc.readyForPbrBundle, true);
    assert.equal(sc.metadata.name, 'Nordic Basalt Column');
    assert.equal(sc.metadata.physicalSize, '2.0x3.2m');
    assert.ok(sc.activeChannels.includes('albedo'));
    assert.ok(sc.activeChannels.includes('normal'));
    assert.ok(sc.activeChannels.includes('roughness'));
    assert.ok(sc.activeChannels.includes('ao'));
  } finally {
    const { stderr } = await client.close();
    assert.equal(stderr, '');
  }
});

test('vaektor-mcp supports vaektor_visual_oracle, vaektor_meshlet_build, Hi-Z culling & RaySynapse TS export', async () => {
  const client = createMcpClient({ framed: false });
  try {
    await client.request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'raysynapse-synergy-test', version: '1.0.0' },
    });

    const oraclePresets = await client.request('tools/call', {
      name: 'vaektor_visual_oracle',
      arguments: { action: 'presets', look: 'golden' },
    });
    assert.equal(oraclePresets.result.isError, undefined);
    assert.equal(oraclePresets.result.structuredContent.ok, true);
    assert.equal(oraclePresets.result.structuredContent.lookPresetIds.length, 8);
    assert.ok(oraclePresets.result.structuredContent.presets.golden);

    const oracleGround = await client.request('tools/call', {
      name: 'vaektor_visual_oracle',
      arguments: {
        action: 'grounding',
        groundY: 0,
        items: [{ id: 'bad', x: 0, z: 0, minY: 0.5, maxY: 1.5 }],
      },
    });
    assert.equal(oracleGround.result.structuredContent.ok, false);
    assert.ok(oracleGround.result.structuredContent.grounding.codes.includes('VK-GEO-FLOATING'));

    // Ortho [-5,5]x[-5,5] depth [1,20]
    const vp = [
      0.2, 0, 0, 0,
      0, 0.2, 0, 0,
      0, 0, -2 / 19, 0,
      0, 0, -21 / 19, 1,
    ];
    const hiz = await client.request('tools/call', {
      name: 'vaektor_frustum_cull',
      arguments: {
        viewProj: vp,
        leafSize: 1,
        occluders: [{ min: [-3, -3, -5], max: [3, 3, -4] }],
        aabbs: [
          { min: [-0.5, -0.5, -3], max: [0.5, 0.5, -2] },
          { min: [-0.5, -0.5, -14], max: [0.5, 0.5, -12] },
        ],
      },
    });
    assert.equal(hiz.result.isError, undefined);
    assert.deepEqual(hiz.result.structuredContent.visibleIndices, [0]);
    assert.ok(hiz.result.structuredContent.occlusionCulledNodes >= 1);

    const ml = await client.request('tools/call', {
      name: 'vaektor_meshlet_build',
      arguments: { shape: 'sphere', maxTris: 32, radius: 1.5, viewProj: vp, camPos: [0, 0, 6] },
    });
    assert.equal(ml.result.isError, undefined);
    assert.ok(ml.result.structuredContent.clusterCount >= 8);
    assert.ok(ml.result.structuredContent.culling.coneCulled > 0);
    assert.equal(ml.result.structuredContent.wgslShader, 'docs/vaektor-webgpu-meshlets.wgsl');

    const rs = await client.request('tools/call', {
      name: 'vaektor_img_to_scene',
      arguments: { preset: 'neon-crest', mode: 'extrude', resolution: 12, includeCode: false, includeRaySynapse: true, raySynapseLook: 'dusk' },
    });
    assert.equal(rs.result.isError, undefined);
    assert.ok(rs.result.structuredContent.raySynapseCode?.includes('export const VAEKTOR_ASSET_MANIFEST'));
    assert.ok(rs.result.structuredContent.raySynapseCode?.includes('look: "dusk"'));
  } finally {
    const { stderr } = await client.close();
    assert.equal(stderr, '');
  }
});

test('vaektor-mcp Grok-5 craft tools (5) and vaektor://craft-playbook resource', async () => {
  const client = createMcpClient({ framed: false });
  try {
    await client.request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'grok5-craft-test', version: '1.0.0' },
    });

    const call = async (name, args = {}) => {
      const resp = await client.request('tools/call', { name, arguments: args });
      assert.ok(resp.result, `Expected result for ${name}: ${JSON.stringify(resp)}`);
      assert.equal(resp.result.content[0].text.includes('\n'), false, `Expected compact JSON for ${name}`);
      return resp.result;
    };

    // 1. vaektor_craft_audit (bad + clean)
    const badAudit = await call('vaektor_craft_audit', {
      html: '<script src="https://cdn.jsdelivr.net/npm/a.js"></script><script>ctx.filter="blur(4px)";</script>',
    });
    assert.equal(badAudit.isError, undefined);
    assert.equal(badAudit.structuredContent.ok, false);
    assert.ok(badAudit.structuredContent.defects.length >= 2);

    const cleanAudit = await call('vaektor_craft_audit', {
      html: '<!doctype html><meta name="viewport" content="width=device-width,viewport-fit=cover"><style>body{height:100dvh}@media (prefers-reduced-motion: reduce){}</style><script>document.addEventListener("visibilitychange",()=>{});</script>',
    });
    assert.equal(cleanAudit.structuredContent.ok, true);
    assert.equal(cleanAudit.structuredContent.score, 100);

    // 2. vaektor_foley_recipe (list + single recipe + invalid)
    const foleyList = await call('vaektor_foley_recipe', {});
    assert.equal(foleyList.structuredContent.count, 12);
    assert.equal(Object.keys(foleyList.structuredContent.presets).length, 12);
    assert.equal(foleyList.structuredContent.recipe, null);

    const foleyOne = await call('vaektor_foley_recipe', { presetId: 'ceramic-crack' });
    assert.equal(foleyOne.structuredContent.recipe.presetId, 'ceramic-crack');
    assert.ok(foleyOne.structuredContent.recipe.codeSnippet.includes('.catch('));

    const foleyBad = await call('vaektor_foley_recipe', { presetId: 'nope' });
    assert.equal(foleyBad.isError, true);

    // 3. vaektor_craft_tokens
    const tok = await call('vaektor_craft_tokens', { palette: 'celestial-brass', includeReset: true, includeFoil: true });
    assert.equal(tok.isError, undefined);
    assert.equal(tok.structuredContent.paletteId, 'celestial-brass');
    assert.equal(tok.structuredContent.paletteIds.length, 8);
    assert.ok(tok.structuredContent.css.includes('@property --vk-foil-angle'));
    assert.ok(tok.structuredContent.grainDataURI.startsWith('data:image/svg+xml,'));

    // 4. vaektor_sim_kernel_step across all 7 ops
    for (const [op, extra] of [
      ['boids', { count: 32, steps: 3 }],
      ['wave', { width: 16, height: 16, steps: 4 }],
      ['gray-scott', { width: 16, height: 16, steps: 3, preset: 'mitosis' }],
      ['chladni', { count: 32, steps: 3, mode: 'circular', n: 2, m: 3 }],
      ['lbm', { width: 16, height: 10, steps: 2 }],
      ['dijkstra', { width: 5, height: 5 }],
      ['log-zoom', { logScale: -9 }],
    ]) {
      const sim = await call('vaektor_sim_kernel_step', { op, ...extra });
      assert.equal(sim.isError, undefined, `${op}: ${JSON.stringify(sim.structuredContent)}`);
      assert.equal(sim.structuredContent.op, op);
      assert.ok(Array.isArray(sim.structuredContent.preview) && sim.structuredContent.preview.length > 0);
    }

    // 5. vaektor_bake_craft_texture (size <= 128 cap verified)
    const tex = await call('vaektor_bake_craft_texture', { kind: 'zellige-glaze', size: 24, seed: 7 });
    assert.equal(tex.isError, undefined);
    assert.equal(tex.structuredContent.kind, 'zellige-glaze');
    assert.equal(tex.structuredContent.size, 24);
    assert.equal(tex.structuredContent.stats.albedoMean.length, 3);
    assert.equal(tex.structuredContent.sampleBytes.albedo.length, 16);
    assert.equal(tex.structuredContent.sampleBytes.normal.length, 16);
    assert.equal(tex.structuredContent.sampleBytes.orm.length, 16);

    // Resource #14: vaektor://craft-playbook
    const pb = await client.request('resources/read', { uri: 'vaektor://craft-playbook' });
    const pbText = pb.result.contents[0].text;
    assert.equal(pb.result.contents[0].mimeType, 'text/markdown');
    assert.ok(pbText.includes('vaektor-craft-xl.wasm'));
    assert.ok(pbText.includes('auditCraftHtml'));
    assert.ok(pbText.includes('zellige-glaze'));
    assert.ok(pbText.includes('celestial-brass'));
  } finally {
    const { stderr } = await client.close();
    assert.equal(stderr, '');
  }
});

test('vaektor-mcp Top 200 Inédits: 10 new tools, 3 new resources, 3 new prompts, 14 demos & 9 blueprints', async () => {
  const client = createMcpClient({ framed: false });
  try {
    await client.request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'top200-mcp-test', version: '1.0.0' },
    });

    const call = async (name, args = {}) => {
      const resp = await client.request('tools/call', { name, arguments: args });
      assert.ok(resp.result, `Expected result for ${name}: ${JSON.stringify(resp)}`);
      assert.equal(resp.result.isError, undefined, `${name} error: ${JSON.stringify(resp.result.structuredContent)}`);
      assert.equal(resp.result.content[0].text.includes('\n'), false, `Expected compact JSON for ${name}`);
      return resp.result.structuredContent;
    };

    // 1. vaektor_se3_ekf_step
    const ekf = await call('vaektor_se3_ekf_step', {
      twist: [0.1, 0, 0, 0, 0, 0.1],
      dt: 0.1,
      measurement: [1, 0, 0, 0, 0.01, 0, 0],
    });
    assert.equal(ekf.updated.accepted, true);
    assert.equal(ekf.state.pose.length, 7);
    assert.equal(ekf.state.covariance.length, 36);

    // 2. vaektor_se3_fuzz_cert
    const fz = await call('vaektor_se3_fuzz_cert', { trials: 32, seed: 42 });
    assert.equal(fz.pass, true);
    assert.equal(fz.trials, 32);
    assert.equal(fz.failureCount, 0);

    // 3. vaektor_se3_control (all 9 ops)
    for (const op of ['adjoint', 'lie_bracket', 'pd', 'min_jerk', 'fabrik', 'bch', 'right_jacobian', 'polar', 'gimbal']) {
      const r = await call('vaektor_se3_control', { op });
      assert.equal(r.op, op);
    }
    const gRisk = await call('vaektor_se3_control', { op: 'gimbal' });
    assert.equal(gRisk.atRisk, true);
    const rj = await call('vaektor_se3_control', { op: 'right_jacobian', inverse: true });
    assert.equal(rj.matrix.length, 36);

    // 4. vaektor_geometry_pro (all 9 ops)
    for (const op of ['ray_tri', 'bvh_raycast', 'gjk', 'convex_hull', 'qem_simplify', 'volume', 'obb', 'pack_shelf', 'uv_stretch']) {
      const r = await call('vaektor_geometry_pro', { op });
      assert.equal(r.op, op);
    }
    const rayHit = await call('vaektor_geometry_pro', { op: 'ray_tri' });
    assert.equal(rayHit.hit, true);
    const vol = await call('vaektor_geometry_pro', { op: 'volume', shape: 'box', radius: 1 });
    assert.ok(Math.abs(vol.volume - 1) < 1e-6);

    // 5. vaektor_anim_graph (all 9 ops)
    for (const op of ['crossfade', 'additive', 'blend1d', 'root_motion', 'foot_lock', 'look_at', 'spring_step', 'bake_vkp1', 'compress']) {
      const r = await call('vaektor_anim_graph', { op });
      assert.equal(r.op, op);
    }
    const baked = await call('vaektor_anim_graph', { op: 'bake_vkp1' });
    assert.equal(baked.magic, 'VKP1');
    assert.ok(baked.byteLength > 0);

    // 6. vaektor_physics_step (all 7 ops)
    for (const op of ['rigid_step', 'ballistic_arc', 'astar_nav', 'orca_step', 'flow_field', 'impact_damage', 'energy_audit']) {
      const r = await call('vaektor_physics_step', { op });
      assert.equal(r.op, op);
    }
    const nav = await call('vaektor_physics_step', { op: 'astar_nav' });
    assert.equal(nav.found, true);
    const ea = await call('vaektor_physics_step', { op: 'energy_audit' });
    assert.equal(ea.energy.finite, true);

    // 7. vaektor_color_lighting (all 10 ops)
    for (const op of ['oklab', 'wcag_audit', 'agx', 'kelvin', 'sun_pos', 'sh9_const', 'sky', 'oklch_ramp', 'ev100', 'pbr_library']) {
      const r = await call('vaektor_color_lighting', { op });
      assert.equal(r.op, op);
    }
    const pbrLib = await call('vaektor_color_lighting', { op: 'pbr_library' });
    assert.equal(pbrLib.materialCount, 24);
    assert.equal(pbrLib.iorCount, 22);

    // 8. vaektor_music_dsp (all 8 ops)
    for (const op of ['scale_quantize', 'euclidean', 'markov_melody', 'chords', 'binaural_pan', 'acoustic_occlusion', 'fanfare_stats', 'loudness']) {
      const r = await call('vaektor_music_dsp', { op });
      assert.equal(r.op, op);
    }
    const occ = await call('vaektor_music_dsp', { op: 'acoustic_occlusion' });
    assert.equal(occ.occluded, true);

    // 9. vaektor_export_asset (all 10 formats)
    for (const format of ['glb', 'obj', 'esm', 'html', 'usda', 'babylon', 'webgpu', 'unity', 'godot', 'raysynapse']) {
      const ex = await call('vaektor_export_asset', { format, preset: 'neon-crest', mode: 'extrude', resolution: 12 });
      assert.equal(ex.format, format);
      assert.ok(ex.byteLength > 0, `Empty export for ${format}`);
      assert.ok(ex.preview.length > 0, `Empty preview for ${format}`);
      if (format === 'glb') {
        assert.equal(ex.isBinary, true);
        assert.ok(ex.preview.startsWith('hex:676c5446'));
      }
      if (format === 'usda') assert.ok(ex.preview.startsWith('#usda 1.0'));
    }

    // 10. vaektor_xl_physics (verlet + particle_field)
    for (const op of ['verlet', 'particle_field']) {
      const xl = await call('vaektor_xl_physics', { op, count: 256, steps: 4, seed: 42 });
      assert.equal(xl.backend, 'xl-simd128');
      assert.equal(xl.wasmBytes, 2946);
      assert.equal(xl.zeroImport, true);
      assert.equal(xl.hasSimd128, true);
      assert.ok(xl.maxErr < 1e-5, `${op} maxErr=${xl.maxErr}`);
      assert.equal(xl.preview.length, 4);
    }

    // Synced vaektor://examples (15 flagship docs/*.html labs)
    const exRes = await client.request('resources/read', { uri: 'vaektor://examples' });
    const exData = JSON.parse(exRes.result.contents[0].text);
    assert.equal(exData.liveDemos.length, 15);
    const ids = new Set(exData.liveDemos.map((d) => d.id));
    for (const reqId of ['atelier-craft', 'megascans-vault', 'chrono-aether', 'house-always-wins', 'obsidian-caldera', 'rigmesh-arena', 'motion-lab']) {
      assert.ok(ids.has(reqId), `Missing flagship lab ${reqId} in vaektor://examples`);
    }

    // Synced vaektor://game-systems (39 mirrors)
    const gsRes = await client.request('resources/read', { uri: 'vaektor://game-systems' });
    const gsData = JSON.parse(gsRes.result.contents[0].text);
    assert.equal(gsData.browserEngineModules.length, 39);

    // 4 new resources incl. vaektor://human-motion-guide
    const t200 = await client.request('resources/read', { uri: 'vaektor://top200-catalog' });
    assert.equal(t200.result.contents[0].mimeType, 'text/markdown');
    assert.ok(t200.result.contents[0].text.includes('MH-001..100') && t200.result.contents[0].text.includes('NH-001..100'));

    const pbr = await client.request('resources/read', { uri: 'vaektor://pbr-materials' });
    assert.equal(pbr.result.contents[0].mimeType, 'application/json');
    const pbrData = JSON.parse(pbr.result.contents[0].text);
    assert.equal(pbrData.materialCount, 24);
    assert.equal(pbrData.iorCount, 22);

    const expM = await client.request('resources/read', { uri: 'vaektor://exporters-matrix' });
    assert.equal(expM.result.contents[0].mimeType, 'application/json');
    const expData = JSON.parse(expM.result.contents[0].text);
    assert.equal(expData.count, 12);

    const hmg = await client.request('resources/read', { uri: 'vaektor://human-motion-guide' });
    assert.equal(hmg.result.contents[0].mimeType, 'text/markdown');
    assert.ok(hmg.result.contents[0].text.includes('M = diag(-1, 1, 1)'));

    // Human motion tools (#61-64) + bvh export via vaektor_export_asset
    const bvhExp = await call('vaektor_export_asset', { format: 'bvh', preset: 'neon-crest' });
    assert.equal(bvhExp.format, 'bvh');
    assert.ok(bvhExp.preview.startsWith('HIERARCHY'));

    const mc = await call('vaektor_motion_compose', {
      duration: 4.0,
      fps: 30,
      events: [
        { type: 'shift', at: 0.2, duration: 3.4, x: 0.04 },
        { type: 'wave', at: 0.4, duration: 1.8, side: 'right' },
        { type: 'gesture', at: 0.5, duration: 1.2, purpose: 'inform' },
      ],
      includeBvhPreview: true,
    });
    assert.equal(mc.jointCount, 51);
    assert.equal(mc.audit.ok, true);
    assert.equal(mc.ajianRowLength, 207);
    assert.ok(mc.bvhByteLength > 1000);

    const ml = await call('vaektor_motion_locomotion', { mode: 'curved', pace: 'sprint', turnDeg: 75, duration: 2.0 });
    assert.equal(ml.fps, 60);
    assert.equal(ml.audit.ok, true);

    const mlSp = await call('vaektor_motion_locomotion', { mode: 'sparse', duration: 2.0 });
    assert.equal(mlSp.audit.ok, true);

    const mck = await call('vaektor_motion_check', { locomotion: { pace: 'jog', duration: 2.0 } });
    assert.equal(mck.source, 'locomotion');
    assert.equal(mck.ok, true);

    const bvhOut = await call('vaektor_bvh_codec', { op: 'export_bvh', duration: 1.0, fps: 15, includePayload: true });
    assert.equal(bvhOut.canonical51, true);
    const bvhIn = await call('vaektor_bvh_codec', { op: 'parse_bvh', bvhText: bvhOut.payload });
    assert.equal(bvhIn.canonical51, true);
    assert.equal(bvhIn.jointCount, 51);
    const ajOut = await call('vaektor_bvh_codec', { op: 'export_ajian_json', duration: 1.0, fps: 15, includePayload: true });
    assert.equal(ajOut.rowLength, 207);
    const ajIn = await call('vaektor_bvh_codec', { op: 'parse_ajian_json', ajianJson: ajOut.payload });
    assert.equal(ajIn.jointCount, 51);
    const rt = await call('vaektor_bvh_codec', { op: 'retarget_rigmesh', duration: 1.0, fps: 15 });
    assert.equal(rt.boneCount, 20);
    assert.equal(rt.mirrorX, true);

    // Synced build_vaektor_game_scene prompt (9 blueprint templates)
    const pList = await client.request('prompts/list');
    const bgs = pList.result.prompts.find((p) => p.name === 'build_vaektor_game_scene');
    assert.ok(bgs);
    const tplDesc = bgs.arguments.find((arg) => arg.name === 'template').description;
    for (const tpl of [
      'raw-webgl2-pbr', 'hd2d-action-rpg', 'arena-fighter', 'expand-existing',
      'interactive-essay', 'kinetic-artifact', 'simulation-lab',
      'webgpu-compute-sim', 'robotics-digital-twin',
    ]) {
      assert.ok(tplDesc.includes(tpl), `Missing blueprint template ${tpl} in build_vaektor_game_scene`);
    }

    // 4 new prompts
    for (const pName of ['audit_and_harden_html_page', 'design_robotics_controller', 'compose_interactive_audio_scene', 'choreograph_and_certify_human_motion']) {
      const got = await client.request('prompts/get', { name: pName, arguments: {} });
      assert.equal(got.result.messages.length, 1);
      assert.ok(got.result.messages[0].content.text.length > 40);
    }

    // vaektor_scene_scaffold accepts new blueprint template
    const scRob = await call('vaektor_scene_scaffold', { template: 'robotics-digital-twin', name: 'Arm Twin' });
    assert.equal(scRob.template, 'robotics-digital-twin');
  } finally {
    const { stderr } = await client.close();
    assert.equal(stderr, '');
  }
});
