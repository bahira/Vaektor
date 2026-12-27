#!/usr/bin/env node
// Zero-dependency stdio MCP server for the VAEKTOR SE(3) engine (JSON-RPC 2.0).
// Supports both NDJSON (\n-delimited) and Content-Length framing on stdin/stdout.
// All diagnostics go to stderr; stdout carries JSON-RPC 2.0 messages exclusively.

import fs from 'node:fs/promises';
import {
  loadVaektorWasm,
  compose,
  invert,
  relative,
  transformPoint,
  interpolate,
  geodesicDistance,
  solveTwoBoneIK,
  forwardKinematics,
  encodePosesBase64,
  decodePosesBase64,
  buildPoseSuperPages,
  certifiedNearestPose,
  getEngineInfo,
  runSelfCheck,
} from '../engine/index.mjs';

const SERVER_NAME = 'vaektor-mcp';
const SERVER_VERSION = '3.12.0';
const SUPPORTED_PROTOCOLS = new Set(['2025-03-26', '2024-11-05']);
const DEFAULT_PROTOCOL = '2025-03-26';
const MAX_BATCH = 10000;
const REPO_ROOT_URL = new URL('../', import.meta.url);

const RESOURCES = [
  {
    uri: 'vaektor://receipt',
    name: 'Production Receipt',
    description: 'Cryptographic production receipt (release/vaektor_receipt.json)',
    mimeType: 'application/json',
    relPath: 'release/vaektor_receipt.json',
  },
  {
    uri: 'vaektor://claims',
    name: 'Grounded Claims',
    description: 'xeno-audit-cli grounded claims file (release/claims.json)',
    mimeType: 'application/json',
    relPath: 'release/claims.json',
  },
  {
    uri: 'vaektor://abi',
    name: 'Frozen C99 ABI Header',
    description: 'Frozen 6-function Float64 SE(3) ABI header (release/vaektor.h)',
    mimeType: 'text/x-c',
    relPath: 'release/vaektor.h',
  },
  {
    uri: 'vaektor://skill',
    name: 'vaektor-engine Skill',
    description: 'Agent skill documentation (.agents/skills/vaektor-engine/SKILL.md)',
    mimeType: 'text/markdown',
    relPath: '.agents/skills/vaektor-engine/SKILL.md',
  },
];

const vecSchema = (len, desc) => ({
  type: 'array',
  items: { type: 'number' },
  minItems: len,
  maxItems: len,
  description: desc,
});

const TOOLS = [
  {
    name: 'vaektor_info',
    description: 'Return VAEKTOR version, WASM size/SHA-256/exports, conventions, backends, receipt, and claims.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'vaektor_se3_exp',
    description: 'Compute SE(3) exponential map exp(xi) on zero-import FP64 vaektor.wasm. Pass either twist [6] or twists [N][6] (max 10000).',
    inputSchema: {
      type: 'object',
      properties: {
        twist: vecSchema(6, 'Single twist [rho_x, rho_y, rho_z, phi_x, phi_y, phi_z] (rad)'),
        twists: {
          type: 'array',
          items: vecSchema(6, 'Twist [rho(3), phi(3)]'),
          minItems: 1,
          maxItems: MAX_BATCH,
          description: 'Batch of twists (max 10000)',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'vaektor_se3_log',
    description: 'Compute SE(3) logarithm log(pose) on zero-import FP64 vaektor.wasm. Pass either pose [7] or poses [N][7] (max 10000).',
    inputSchema: {
      type: 'object',
      properties: {
        pose: vecSchema(7, 'Single pose [qw, qx, qy, qz, tx, ty, tz]'),
        poses: {
          type: 'array',
          items: vecSchema(7, 'Pose [qw, qx, qy, qz, tx, ty, tz]'),
          minItems: 1,
          maxItems: MAX_BATCH,
          description: 'Batch of poses (max 10000)',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'vaektor_se3_jacobian',
    description: 'Compute 6x6 left Jacobian J_l(twist) or inverse J_l^{-1}(twist) on vaektor.wasm (guards theta = 2*pi*k singularities).',
    inputSchema: {
      type: 'object',
      properties: {
        twist: vecSchema(6, 'Twist [rho_x, rho_y, rho_z, phi_x, phi_y, phi_z]'),
        inverse: { type: 'boolean', description: 'If true, compute J_l^{-1}(twist) instead of J_l(twist)' },
      },
      required: ['twist'],
      additionalProperties: false,
    },
  },
  {
    name: 'vaektor_se3_compose',
    description: 'Rigid-body SE(3) group operations: compose(a,b), invert(a), relative(a,b)=a^-1*b, or transform_point(a,point).',
    inputSchema: {
      type: 'object',
      properties: {
        op: { type: 'string', enum: ['compose', 'invert', 'relative', 'transform_point'] },
        a: vecSchema(7, 'Primary pose [qw, qx, qy, qz, tx, ty, tz]'),
        b: vecSchema(7, 'Secondary pose (required for compose and relative)'),
        point: vecSchema(3, '3D point [x, y, z] (required for transform_point)'),
      },
      required: ['op', 'a'],
      additionalProperties: false,
    },
  },
  {
    name: 'vaektor_se3_interpolate',
    description: 'Geodesic SE(3) interpolation a * exp(t * log(a^-1 * b)) for scalar t or array of t values.',
    inputSchema: {
      type: 'object',
      properties: {
        a: vecSchema(7, 'Start pose [qw, qx, qy, qz, tx, ty, tz]'),
        b: vecSchema(7, 'End pose [qw, qx, qy, qz, tx, ty, tz]'),
        t: {
          oneOf: [
            { type: 'number' },
            { type: 'array', items: { type: 'number' }, minItems: 1, maxItems: MAX_BATCH },
          ],
          description: 'Interpolation parameter(s) in [0, 1] (extrapolation allowed)',
        },
      },
      required: ['a', 'b', 't'],
      additionalProperties: false,
    },
  },
  {
    name: 'vaektor_ik_2bone',
    description: 'Analytic 3D two-bone inverse kinematics returning unit quaternions, pure-rotation twists, elbow/end points, and error.',
    inputSchema: {
      type: 'object',
      properties: {
        root: vecSchema(3, 'Root joint position [x, y, z]'),
        target: vecSchema(3, 'Target end-effector position [x, y, z]'),
        l1: { type: 'number', exclusiveMinimum: 0, description: 'Upper segment length' },
        l2: { type: 'number', exclusiveMinimum: 0, description: 'Lower segment length' },
        pole: vecSchema(3, 'Pole vector hint [x, y, z]'),
        restDir: vecSchema(3, 'Unit rest direction of segments (default [0, -1, 0])'),
      },
      required: ['root', 'target', 'l1', 'l2'],
      additionalProperties: false,
    },
  },
  {
    name: 'vaektor_fk_chain',
    description: 'Batched SE(3) forward kinematics across a named or indexed parent/child bone hierarchy.',
    inputSchema: {
      type: 'object',
      properties: {
        bones: {
          type: 'array',
          minItems: 1,
          maxItems: MAX_BATCH,
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              parent: { oneOf: [{ type: 'string' }, { type: 'integer' }, { type: 'null' }] },
              rest: vecSchema(3, 'Local rest offset [x, y, z]'),
            },
            required: ['name'],
            additionalProperties: false,
          },
        },
        twists: {
          type: 'array',
          items: vecSchema(6, 'Local joint twist [rho(3), phi(3)]'),
          minItems: 1,
          maxItems: MAX_BATCH,
        },
      },
      required: ['bones', 'twists'],
      additionalProperties: false,
    },
  },
  {
    name: 'vaektor_pose_codec',
    description: 'Encode or decode SE(3) pose trajectories using the compact VKP1 twist delta varint codec (base64 transport).',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['encode', 'decode'] },
        poses: {
          type: 'array',
          items: vecSchema(7, 'Pose [qw, qx, qy, qz, tx, ty, tz]'),
          minItems: 1,
          maxItems: MAX_BATCH,
        },
        base64: { type: 'string', description: 'Base64-encoded VKP1 payload (for decode)' },
        delta: { type: 'boolean', description: 'Enable delta coding (default true)' },
        stepRotation: { type: 'number', exclusiveMinimum: 0, description: 'Rotation quantization step (rad)' },
        stepTranslation: { type: 'number', exclusiveMinimum: 0, description: 'Translation quantization step (m)' },
      },
      required: ['action'],
      additionalProperties: false,
    },
  },
  {
    name: 'vaektor_s2_nearest_pose',
    description: 'Exact S2 SE(3) geodesic nearest-pose branch-and-bound search with optional XPv4-ADAPTIVE fallback.',
    inputSchema: {
      type: 'object',
      properties: {
        poses: {
          type: 'array',
          items: vecSchema(7, 'Candidate pose [qw, qx, qy, qz, tx, ty, tz]'),
          minItems: 1,
          maxItems: MAX_BATCH,
        },
        query: vecSchema(7, 'Query pose [qw, qx, qy, qz, tx, ty, tz]'),
        rotWeight: { type: 'number', minimum: 0, description: 'Rotation weight vs translation (default 1.0)' },
        pageSize: { type: 'integer', minimum: 1, maximum: 512, description: 'Super-page size (default 32)' },
        adaptive: { type: 'boolean', description: 'Enable XPv4-ADAPTIVE flat-scan guard (default true)' },
      },
      required: ['poses', 'query'],
      additionalProperties: false,
    },
  },
  {
    name: 'vaektor_verify_selfcheck',
    description: 'Run the live 6-point VAEKTOR self-check (zero-import WASM, identity, pi round-trip, batch parity, 2*pi guard, IK).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
];

function asFiniteVec(val, len, label) {
  if (!Array.isArray(val) || val.length !== len) {
    throw new RangeError(`${label}: expected array of exactly ${len} numbers`);
  }
  const out = new Float64Array(len);
  for (let i = 0; i < len; i++) {
    const v = val[i];
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      throw new RangeError(`${label}[${i}]: expected finite number`);
    }
    out[i] = v;
  }
  return out;
}

function asPoseMatrix(val, label) {
  if (!Array.isArray(val) || val.length < 1 || val.length > MAX_BATCH) {
    throw new RangeError(`${label}: expected 1..${MAX_BATCH} poses`);
  }
  const out = new Float64Array(val.length * 7);
  for (let i = 0; i < val.length; i++) {
    const p = asFiniteVec(val[i], 7, `${label}[${i}]`);
    out.set(p, i * 7);
  }
  return { count: val.length, flat: out };
}

function asTwistMatrix(val, label) {
  if (!Array.isArray(val) || val.length < 1 || val.length > MAX_BATCH) {
    throw new RangeError(`${label}: expected 1..${MAX_BATCH} twists`);
  }
  const out = new Float64Array(val.length * 6);
  for (let i = 0; i < val.length; i++) {
    const tw = asFiniteVec(val[i], 6, `${label}[${i}]`);
    out.set(tw, i * 6);
  }
  return { count: val.length, flat: out };
}

function unpackRows(flat, count, stride) {
  const rows = new Array(count);
  for (let i = 0; i < count; i++) {
    const o = i * stride;
    const row = new Array(stride);
    for (let j = 0; j < stride; j++) row[j] = flat[o + j];
    rows[i] = row;
  }
  return rows;
}

async function callTool(name, args, runtime) {
  const a = args && typeof args === 'object' ? args : {};
  const { vk, batch } = runtime;

  switch (name) {
    case 'vaektor_info':
      return await getEngineInfo();

    case 'vaektor_se3_exp': {
      const hasOne = a.twist !== undefined;
      const hasMany = a.twists !== undefined;
      if (hasOne === hasMany) {
        throw new RangeError('Provide exactly one of "twist" or "twists"');
      }
      if (hasOne) {
        const pose = vk.exp(asFiniteVec(a.twist, 6, 'twist'));
        return { backend: 'wasm', pose: Array.from(pose) };
      }
      const { count, flat } = asTwistMatrix(a.twists, 'twists');
      batch.twists.set(flat);
      batch.expBatch(count);
      return { backend: 'wasm', count, poses: unpackRows(batch.poses, count, 7) };
    }

    case 'vaektor_se3_log': {
      const hasOne = a.pose !== undefined;
      const hasMany = a.poses !== undefined;
      if (hasOne === hasMany) {
        throw new RangeError('Provide exactly one of "pose" or "poses"');
      }
      if (hasOne) {
        const twist = vk.log(asFiniteVec(a.pose, 7, 'pose'));
        return { backend: 'wasm', twist: Array.from(twist) };
      }
      const { count, flat } = asPoseMatrix(a.poses, 'poses');
      batch.logIn.set(flat);
      batch.logBatch(count);
      return { backend: 'wasm', count, twists: unpackRows(batch.logOut, count, 6) };
    }

    case 'vaektor_se3_jacobian': {
      const twist = asFiniteVec(a.twist, 6, 'twist');
      const isInv = Boolean(a.inverse);
      const mat = isInv ? vk.jacobianInverse(twist) : vk.jacobian(twist);
      return {
        backend: 'wasm',
        inverse: isInv,
        matrix: Array.from(mat),
        rows: unpackRows(mat, 6, 6),
      };
    }

    case 'vaektor_se3_compose': {
      const poseA = asFiniteVec(a.a, 7, 'a');
      switch (a.op) {
        case 'compose': {
          const poseB = asFiniteVec(a.b, 7, 'b');
          return { op: a.op, pose: Array.from(compose(poseA, poseB)) };
        }
        case 'invert':
          return { op: a.op, pose: Array.from(invert(poseA)) };
        case 'relative': {
          const poseB = asFiniteVec(a.b, 7, 'b');
          return { op: a.op, pose: Array.from(relative(poseA, poseB)) };
        }
        case 'transform_point': {
          const pt = asFiniteVec(a.point, 3, 'point');
          return { op: a.op, point: Array.from(transformPoint(poseA, pt)) };
        }
        default:
          throw new RangeError(`Unsupported op "${a.op}"`);
      }
    }

    case 'vaektor_se3_interpolate': {
      const poseA = asFiniteVec(a.a, 7, 'a');
      const poseB = asFiniteVec(a.b, 7, 'b');
      const distance = geodesicDistance(poseA, poseB);
      if (typeof a.t === 'number') {
        if (!Number.isFinite(a.t)) throw new RangeError('t must be finite');
        return { distance, t: a.t, pose: Array.from(interpolate(poseA, poseB, a.t)) };
      }
      if (Array.isArray(a.t) && a.t.length >= 1 && a.t.length <= MAX_BATCH) {
        const poses = a.t.map((tv, idx) => {
          if (typeof tv !== 'number' || !Number.isFinite(tv)) {
            throw new RangeError(`t[${idx}] must be finite`);
          }
          return Array.from(interpolate(poseA, poseB, tv));
        });
        return { distance, count: poses.length, poses };
      }
      throw new RangeError(`t must be a finite number or array of 1..${MAX_BATCH} finite numbers`);
    }

    case 'vaektor_ik_2bone': {
      const root = asFiniteVec(a.root, 3, 'root');
      const target = asFiniteVec(a.target, 3, 'target');
      if (typeof a.l1 !== 'number' || !(a.l1 > 0)) throw new RangeError('l1 must be > 0');
      if (typeof a.l2 !== 'number' || !(a.l2 > 0)) throw new RangeError('l2 must be > 0');
      const pole = a.pole !== undefined ? asFiniteVec(a.pole, 3, 'pole') : [0, 0, 1];
      const restDir = a.restDir !== undefined ? asFiniteVec(a.restDir, 3, 'restDir') : [0, -1, 0];
      return solveTwoBoneIK(root, target, a.l1, a.l2, pole, restDir);
    }

    case 'vaektor_fk_chain': {
      if (!Array.isArray(a.bones) || a.bones.length < 1 || a.bones.length > MAX_BATCH) {
        throw new RangeError(`bones: expected 1..${MAX_BATCH} entries`);
      }
      const { count, flat } = asTwistMatrix(a.twists, 'twists');
      if (count !== a.bones.length) {
        throw new RangeError(`twists length (${count}) must match bones length (${a.bones.length})`);
      }
      const bones = a.bones.map((b, i) => {
        if (!b || typeof b.name !== 'string' || b.name.length === 0) {
          throw new RangeError(`bones[${i}].name must be a non-empty string`);
        }
        return {
          name: b.name,
          parent: b.parent ?? null,
          rest: b.rest !== undefined ? Array.from(asFiniteVec(b.rest, 3, `bones[${i}].rest`)) : [0, 0, 0],
        };
      });
      return { count, bones: forwardKinematics(bones, flat) };
    }

    case 'vaektor_pose_codec': {
      if (a.action === 'encode') {
        const { count, flat } = asPoseMatrix(a.poses, 'poses');
        const opts = {};
        if (a.delta !== undefined) opts.delta = Boolean(a.delta);
        if (a.stepRotation !== undefined) opts.stepRotation = a.stepRotation;
        if (a.stepTranslation !== undefined) opts.stepTranslation = a.stepTranslation;
        const base64 = encodePosesBase64(flat, opts);
        const byteLength = Buffer.from(base64, 'base64').byteLength;
        const rawBytes = count * 7 * 8;
        return {
          format: 'VKP1',
          count,
          base64,
          byteLength,
          rawBytes,
          compressionRatio: Number((rawBytes / byteLength).toFixed(3)),
        };
      }
      if (a.action === 'decode') {
        if (typeof a.base64 !== 'string' || a.base64.length === 0) {
          throw new RangeError('base64 must be a non-empty string');
        }
        const decoded = decodePosesBase64(a.base64);
        const count = decoded.length / 7;
        return { format: 'VKP1', count, poses: unpackRows(decoded, count, 7) };
      }
      throw new RangeError(`Unsupported action "${a.action}"`);
    }

    case 'vaektor_s2_nearest_pose': {
      const { count, flat } = asPoseMatrix(a.poses, 'poses');
      const query = asFiniteVec(a.query, 7, 'query');
      const rotWeight = a.rotWeight ?? 1.0;
      if (typeof rotWeight !== 'number' || !(rotWeight >= 0) || !Number.isFinite(rotWeight)) {
        throw new RangeError('rotWeight must be a non-negative finite number');
      }
      const pageSize = a.pageSize ?? 32;
      if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 512) {
        throw new RangeError('pageSize must be an integer in 1..512');
      }
      const adaptive = a.adaptive ?? true;
      const pages = buildPoseSuperPages(flat, pageSize);
      const res = certifiedNearestPose(flat, pages, query, rotWeight, { adaptive });
      return {
        ...res,
        savedPct: Number(((1 - res.logCalls / count) * 100).toFixed(2)),
      };
    }

    case 'vaektor_verify_selfcheck':
      return await runSelfCheck();

    default: {
      const err = new Error(`Unknown tool: ${name}`);
      err.code = -32601;
      throw err;
    }
  }
}

function sendMessage(obj, framed) {
  const json = JSON.stringify(obj);
  if (framed) {
    const byteLen = Buffer.byteLength(json, 'utf8');
    process.stdout.write(`Content-Length: ${byteLen}\r\n\r\n${json}`);
  } else {
    process.stdout.write(`${json}\n`);
  }
}

function sendError(id, code, message, framed) {
  sendMessage({ jsonrpc: '2.0', id, error: { code, message } }, framed);
}

async function handleRequest(msg, framed, runtime) {
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    if (msg && Object.prototype.hasOwnProperty.call(msg, 'id')) {
      sendError(msg.id ?? null, -32600, 'Invalid Request', framed);
    }
    return;
  }

  const isNotification = !Object.prototype.hasOwnProperty.call(msg, 'id');
  const id = msg.id;
  const params = msg.params && typeof msg.params === 'object' ? msg.params : {};

  if (isNotification) {
    return; // e.g. notifications/initialized, notifications/cancelled
  }

  try {
    switch (msg.method) {
      case 'initialize': {
        const reqVer = params.protocolVersion;
        const protocolVersion = SUPPORTED_PROTOCOLS.has(reqVer) ? reqVer : DEFAULT_PROTOCOL;
        sendMessage(
          {
            jsonrpc: '2.0',
            id,
            result: {
              protocolVersion,
              capabilities: { tools: {}, resources: {} },
              serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
            },
          },
          framed
        );
        return;
      }

      case 'ping':
        sendMessage({ jsonrpc: '2.0', id, result: {} }, framed);
        return;

      case 'tools/list':
        sendMessage({ jsonrpc: '2.0', id, result: { tools: TOOLS } }, framed);
        return;

      case 'tools/call': {
        const toolName = params.name;
        if (typeof toolName !== 'string' || !TOOLS.some((t) => t.name === toolName)) {
          sendError(id, -32602, `Unknown tool: ${String(toolName)}`, framed);
          return;
        }
        try {
          const result = await callTool(toolName, params.arguments, runtime);
          sendMessage(
            {
              jsonrpc: '2.0',
              id,
              result: {
                content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
                structuredContent: result,
              },
            },
            framed
          );
        } catch (toolErr) {
          const payload = { error: toolErr?.message ?? String(toolErr) };
          sendMessage(
            {
              jsonrpc: '2.0',
              id,
              result: {
                content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
                isError: true,
              },
            },
            framed
          );
        }
        return;
      }

      case 'resources/list':
        sendMessage(
          {
            jsonrpc: '2.0',
            id,
            result: {
              resources: RESOURCES.map(({ uri, name, description, mimeType }) => ({
                uri,
                name,
                description,
                mimeType,
              })),
            },
          },
          framed
        );
        return;

      case 'resources/read': {
        const uri = params.uri;
        const entry = RESOURCES.find((r) => r.uri === uri);
        if (!entry) {
          sendError(id, -32002, `Resource not found: ${String(uri)}`, framed);
          return;
        }
        const text = await fs.readFile(new URL(entry.relPath, REPO_ROOT_URL), 'utf8');
        sendMessage(
          {
            jsonrpc: '2.0',
            id,
            result: {
              contents: [{ uri: entry.uri, mimeType: entry.mimeType, text }],
            },
          },
          framed
        );
        return;
      }

      default:
        sendError(id, -32601, `Method not found: ${msg.method}`, framed);
    }
  } catch (err) {
    sendError(id, err?.code ?? -32603, err?.message ?? String(err), framed);
  }
}

async function main() {
  const vk = await loadVaektorWasm();
  const batch = vk.createBatch(MAX_BATCH);
  const runtime = { vk, batch };

  let buf = Buffer.alloc(0);
  let queue = Promise.resolve();

  const enqueue = (rawText, framed) => {
    queue = queue
      .then(async () => {
        let msg;
        try {
          msg = JSON.parse(rawText);
        } catch {
          sendError(null, -32700, 'Parse error', framed);
          return;
        }
        await handleRequest(msg, framed, runtime);
      })
      .catch((err) => {
        process.stderr.write(`[vaektor-mcp] fatal request error: ${err?.stack ?? err}\n`);
      });
  };

  process.stdin.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);

    for (;;) {
      if (buf.length === 0) break;

      // Check for Content-Length framed message (case-insensitive)
      const headPreview = buf.subarray(0, Math.min(buf.length, 32)).toString('ascii');
      if (/^content-length:/i.test(headPreview)) {
        const sepIdx = buf.indexOf('\r\n\r\n');
        const sepLen = sepIdx !== -1 ? 4 : 0;
        const altIdx = sepIdx === -1 ? buf.indexOf('\n\n') : -1;
        const headerEnd = sepIdx !== -1 ? sepIdx : altIdx;
        const delimLen = sepIdx !== -1 ? sepLen : 2;
        if (headerEnd === -1) break;

        const headerStr = buf.subarray(0, headerEnd).toString('ascii');
        const match = /content-length:\s*(\d+)/i.exec(headerStr);
        if (!match) {
          buf = buf.subarray(headerEnd + delimLen);
          sendError(null, -32700, 'Invalid Content-Length header', true);
          continue;
        }
        const contentLen = Number.parseInt(match[1], 10);
        const bodyStart = headerEnd + delimLen;
        if (buf.length < bodyStart + contentLen) break;

        const body = buf.subarray(bodyStart, bodyStart + contentLen).toString('utf8');
        buf = buf.subarray(bodyStart + contentLen);
        enqueue(body, true);
        continue;
      }

      // Skip blank leading newlines before NDJSON messages
      if (buf[0] === 0x0d || buf[0] === 0x0a) {
        buf = buf.subarray(1);
        continue;
      }

      const nlIdx = buf.indexOf(0x0a);
      if (nlIdx === -1) break;
      const line = buf.subarray(0, nlIdx).toString('utf8').trim();
      buf = buf.subarray(nlIdx + 1);
      if (line.length > 0) enqueue(line, false);
    }
  });

  process.stdin.on('end', async () => {
    const tail = buf.toString('utf8').trim();
    if (tail.length > 0) enqueue(tail, false);
    await queue;
  });

  process.stdin.resume();
}

main().catch((err) => {
  process.stderr.write(`[vaektor-mcp] startup failed: ${err?.stack ?? err}\n`);
  process.exit(1);
});
