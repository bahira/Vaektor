import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SERVER_PATH = fileURLToPath(new URL('./vaektor-mcp.mjs', import.meta.url));

function createMcpClient({ framed = false } = {}) {
  const child = spawn(process.execPath, [SERVER_PATH], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let buf = Buffer.alloc(0);
  let nextId = 1;
  const pending = new Map();
  let stderr = '';

  child.stderr.on('data', (d) => {
    stderr += d.toString('utf8');
  });

  child.stdout.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      if (buf.length === 0) break;
      if (framed) {
        const sep = buf.indexOf('\r\n\r\n');
        if (sep === -1) break;
        const m = /content-length:\s*(\d+)/i.exec(buf.subarray(0, sep).toString('ascii'));
        assert.ok(m, 'Missing Content-Length header in framed response');
        const len = Number.parseInt(m[1], 10);
        if (buf.length < sep + 4 + len) break;
        const msg = JSON.parse(buf.subarray(sep + 4, sep + 4 + len).toString('utf8'));
        buf = buf.subarray(sep + 4 + len);
        const entry = pending.get(msg.id);
        if (entry) {
          pending.delete(msg.id);
          entry.resolve(msg);
        }
      } else {
        const nl = buf.indexOf(0x0a);
        if (nl === -1) break;
        const line = buf.subarray(0, nl).toString('utf8').trim();
        buf = buf.subarray(nl + 1);
        if (!line) continue;
        const msg = JSON.parse(line);
        const entry = pending.get(msg.id);
        if (entry) {
          pending.delete(msg.id);
          entry.resolve(msg);
        }
      }
    }
  });

  const sendRaw = (obj) => {
    const json = JSON.stringify(obj);
    if (framed) {
      const len = Buffer.byteLength(json, 'utf8');
      child.stdin.write(`Content-Length: ${len}\r\n\r\n${json}`);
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
        resolve: (msg) => {
          clearTimeout(timer);
          resolve(msg);
        },
      });
      sendRaw({ jsonrpc: '2.0', id, method, params });
    });
  };

  const notify = (method, params) => {
    sendRaw({ jsonrpc: '2.0', method, params });
  };

  const close = () =>
    new Promise((resolve) => {
      child.once('close', () => resolve({ stderr }));
      child.stdin.end();
    });

  return { request, notify, close };
}

test('vaektor-mcp stdio NDJSON: handshake, 11 tools, 4 resources, error recovery', async () => {
  const client = createMcpClient({ framed: false });
  try {
    const init = await client.request('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'test-client', version: '1.0.0' },
    });
    assert.equal(init.result.protocolVersion, '2025-03-26');
    assert.equal(init.result.serverInfo.name, 'vaektor-mcp');
    assert.equal(init.result.serverInfo.version, '3.12.0');
    client.notify('notifications/initialized', {});

    const ping = await client.request('ping');
    assert.deepEqual(ping.result, {});

    const toolsList = await client.request('tools/list');
    assert.equal(toolsList.result.tools.length, 11);

    const resList = await client.request('resources/list');
    assert.equal(resList.result.resources.length, 4);
    for (const r of resList.result.resources) {
      const read = await client.request('resources/read', { uri: r.uri });
      assert.equal(read.result.contents.length, 1);
      assert.ok(read.result.contents[0].text.length > 0, `Empty resource ${r.uri}`);
    }

    const call = async (name, args = {}) => {
      const resp = await client.request('tools/call', { name, arguments: args });
      assert.ok(resp.result, `Expected result for ${name}: ${JSON.stringify(resp)}`);
      return resp.result;
    };

    // 1. vaektor_info
    const info = await call('vaektor_info');
    assert.equal(info.structuredContent.wasm.bytes, 11054);
    assert.equal(info.structuredContent.wasm.imports, 0);

    // 2. vaektor_se3_exp (scalar + batch)
    const exp1 = await call('vaektor_se3_exp', { twist: [0.3, -0.2, 0.5, Math.PI, 0, 0] });
    const pose1 = exp1.structuredContent.pose;
    assert.equal(pose1.length, 7);
    const expBatch = await call('vaektor_se3_exp', {
      twists: [
        [0, 0, 0, 0, 0, 0],
        [0.1, 0.2, 0.3, 0.4, -0.5, 0.6],
      ],
    });
    assert.equal(expBatch.structuredContent.count, 2);
    assert.equal(expBatch.structuredContent.poses[0][0], 1);

    // 3. vaektor_se3_log (scalar + batch)
    const log1 = await call('vaektor_se3_log', { pose: pose1 });
    assert.equal(log1.structuredContent.twist.length, 6);
    const expRt = await call('vaektor_se3_exp', { twist: log1.structuredContent.twist });
    for (let i = 0; i < 7; i++) {
      assert.ok(Math.abs(expRt.structuredContent.pose[i] - pose1[i]) < 1e-13);
    }
    const logBatch = await call('vaektor_se3_log', { poses: expBatch.structuredContent.poses });
    assert.equal(logBatch.structuredContent.count, 2);

    // 4. vaektor_se3_jacobian (forward & inverse + 2*pi singularity error recovery)
    const jac = await call('vaektor_se3_jacobian', { twist: [0.2, -0.1, 0.4, 0.3, -0.2, 0.5] });
    assert.equal(jac.structuredContent.matrix.length, 36);
    const jinv = await call('vaektor_se3_jacobian', { twist: [0.2, -0.1, 0.4, 0.3, -0.2, 0.5], inverse: true });
    assert.equal(jinv.structuredContent.inverse, true);

    const singErr = await call('vaektor_se3_jacobian', { twist: [0, 0, 0, 2 * Math.PI, 0, 0], inverse: true });
    assert.equal(singErr.isError, true);

    const badLen = await call('vaektor_se3_exp', { twist: [1, 2, 3] });
    assert.equal(badLen.isError, true);

    // 5. vaektor_se3_compose
    const pose2 = expBatch.structuredContent.poses[1];
    const rel = await call('vaektor_se3_compose', { op: 'relative', a: pose1, b: pose2 });
    const rebuilt = await call('vaektor_se3_compose', { op: 'compose', a: pose1, b: rel.structuredContent.pose });
    for (let i = 0; i < 7; i++) {
      assert.ok(Math.abs(rebuilt.structuredContent.pose[i] - pose2[i]) < 1e-13);
    }
    const inv1 = await call('vaektor_se3_compose', { op: 'invert', a: pose1 });
    assert.equal(inv1.structuredContent.pose.length, 7);
    const pt = await call('vaektor_se3_compose', { op: 'transform_point', a: [1, 0, 0, 0, 2, 3, 4], point: [1, 1, 1] });
    assert.deepEqual(pt.structuredContent.point, [3, 4, 5]);

    // 6. vaektor_se3_interpolate
    const interp = await call('vaektor_se3_interpolate', { a: [1, 0, 0, 0, 0, 0, 0], b: pose2, t: [0, 0.5, 1] });
    assert.equal(interp.structuredContent.count, 3);
    assert.ok(interp.structuredContent.distance > 0);

    // 7. vaektor_ik_2bone
    const ik = await call('vaektor_ik_2bone', {
      root: [0, 1.4, 0],
      target: [0.1, 1.15, 0.35],
      l1: 0.30,
      l2: 0.27,
      pole: [0.5, 0, -0.5],
    });
    assert.ok(ik.structuredContent.error < 1e-12);

    // 8. vaektor_fk_chain
    const fk = await call('vaektor_fk_chain', {
      bones: [
        { name: 'hip', rest: [0, 1, 0] },
        { name: 'spine', parent: 'hip', rest: [0, 0.5, 0] },
      ],
      twists: [
        [0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0],
      ],
    });
    assert.equal(fk.structuredContent.count, 2);
    assert.deepEqual(fk.structuredContent.bones[1].worldPose, [1, 0, 0, 0, 0, 1.5, 0]);

    // 9. vaektor_pose_codec
    const poses = expBatch.structuredContent.poses;
    const enc = await call('vaektor_pose_codec', { action: 'encode', poses, delta: true });
    assert.equal(enc.structuredContent.format, 'VKP1');
    const dec = await call('vaektor_pose_codec', { action: 'decode', base64: enc.structuredContent.base64 });
    assert.equal(dec.structuredContent.count, 2);

    // 10. vaektor_s2_nearest_pose
    const cloud = [];
    for (let i = 0; i < 64; i++) {
      cloud.push([1, 0, 0, 0, Math.floor(i / 8) * 10 + (i % 8) * 0.1, 0, 0]);
    }
    const nn = await call('vaektor_s2_nearest_pose', {
      poses: cloud,
      query: [1, 0, 0, 0, 30.22, 0, 0],
      pageSize: 8,
      adaptive: true,
    });
    assert.equal(nn.structuredContent.index, 26);
    assert.ok(nn.structuredContent.pagesPruned > 0);

    // 11. vaektor_verify_selfcheck
    const selfcheck = await call('vaektor_verify_selfcheck');
    assert.equal(selfcheck.structuredContent.pass, true);
  } finally {
    const { stderr } = await client.close();
    assert.equal(stderr, '');
  }
});

test('vaektor-mcp Content-Length framing support', async () => {
  const client = createMcpClient({ framed: true });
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
