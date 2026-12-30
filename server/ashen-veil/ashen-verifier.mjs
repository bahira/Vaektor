#!/usr/bin/env node
// Executable end-to-end verifier for Ashen Veil core sim & authoritative RFC 6455 server.
// Usage: node server/ashen-veil/ashen-verifier.mjs

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

import {
  TICK_DT,
  BADGE_RULES,
  createSquadMatch,
  stepSquad,
  computeSquadOutcome,
  computeEarnedBadges,
} from '../../docs/games/ashen-veil/src/core/sim.mjs';

import {
  OPCODE,
  decodeSnapshot,
} from '../../docs/games/ashen-veil/src/net/protocol.mjs';

import { sha256Hex } from '../../docs/engine/exact-numerics.mjs';
import { createAshenServer } from './ashen-server.mjs';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function encodeClientFrame(opcode, payloadBuf, { mask = true } = {}) {
  const payload = Buffer.isBuffer(payloadBuf) ? payloadBuf : Buffer.from(payloadBuf);
  const len = payload.length;
  const maskBit = mask ? 0x80 : 0x00;
  let header;
  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = maskBit | len;
  } else if (len <= 0xffff) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = maskBit | 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = maskBit | 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  if (!mask) return Buffer.concat([header, payload]);
  const maskKey = crypto.randomBytes(4);
  const masked = Buffer.allocUnsafe(len);
  for (let i = 0; i < len; i++) masked[i] = payload[i] ^ maskKey[i & 3];
  return Buffer.concat([header, maskKey, masked]);
}

function connectWs(baseUrl, { origin = null } = {}) {
  const url = new URL(baseUrl);
  const key = crypto.randomBytes(16).toString('base64');
  const expectedAccept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');

  return new Promise((resolve, reject) => {
    const headers = {
      Connection: 'Upgrade',
      Upgrade: 'websocket',
      'Sec-WebSocket-Key': key,
      'Sec-WebSocket-Version': '13',
    };
    if (origin) headers.Origin = origin;

    const req = http.request({
      hostname: url.hostname,
      port: url.port,
      path: '/ws',
      method: 'GET',
      headers,
    });

    req.once('response', (res) => {
      res.resume();
      reject(Object.assign(new Error(`WS upgrade rejected with HTTP ${res.statusCode}`), { statusCode: res.statusCode }));
    });

    req.once('upgrade', (res, socket, head) => {
      if (res.headers['sec-websocket-accept'] !== expectedAccept) {
        socket.destroy();
        reject(new Error('Invalid Sec-WebSocket-Accept header'));
        return;
      }

      let buffer = head && head.length ? Buffer.from(head) : Buffer.alloc(0);
      const messages = [];
      const waiters = [];
      let closeInfo = null;
      let closed = false;

      function emitMsg(msg) {
        for (let i = 0; i < waiters.length; i++) {
          const w = waiters[i];
          if (w.predicate(msg)) {
            waiters.splice(i, 1);
            clearTimeout(w.timer);
            w.resolve(msg);
            return;
          }
        }
        messages.push(msg);
      }

      function parse() {
        while (buffer.length >= 2) {
          const b0 = buffer[0];
          const b1 = buffer[1];
          const opcode = b0 & 0x0f;
          const masked = (b1 & 0x80) !== 0;
          let len = b1 & 0x7f;
          let offset = 2;
          if (len === 126) {
            if (buffer.length < 4) return;
            len = buffer.readUInt16BE(2);
            offset = 4;
          } else if (len === 127) {
            if (buffer.length < 10) return;
            len = Number(buffer.readBigUInt64BE(2));
            offset = 10;
          }
          const maskLen = masked ? 4 : 0;
          const total = offset + maskLen + len;
          if (buffer.length < total) return;
          let payload = buffer.subarray(offset + maskLen, total);
          if (masked) {
            const m = buffer.subarray(offset, offset + 4);
            const out = Buffer.allocUnsafe(len);
            for (let i = 0; i < len; i++) out[i] = payload[i] ^ m[i & 3];
            payload = out;
          }
          buffer = buffer.subarray(total);

          if (opcode === 0x01) {
            try {
              emitMsg(JSON.parse(payload.toString('utf8')));
            } catch {
              // Ignore unparseable frame in test client.
            }
          } else if (opcode === 0x08) {
            closeInfo = {
              code: payload.length >= 2 ? payload.readUInt16BE(0) : 1000,
              reason: payload.length > 2 ? payload.subarray(2).toString('utf8') : '',
            };
            closed = true;
            socket.end();
          } else if (opcode === 0x09) {
            socket.write(encodeClientFrame(0x0a, payload));
          }
        }
      }

      socket.on('data', (chunk) => {
        buffer = buffer.length ? Buffer.concat([buffer, chunk]) : Buffer.from(chunk);
        parse();
      });
      socket.on('close', () => {
        closed = true;
        while (waiters.length) {
          const w = waiters.shift();
          clearTimeout(w.timer);
          w.reject(new Error('WebSocket closed while waiting for message'));
        }
      });
      socket.on('error', () => {});
      parse();

      resolve({
        messages,
        get closeInfo() { return closeInfo; },
        get closed() { return closed; },
        sendJson(obj) {
          socket.write(encodeClientFrame(0x01, Buffer.from(JSON.stringify(obj), 'utf8')));
        },
        waitFor(predicate, timeoutMs = 4000, label = 'message') {
          const idx = messages.findIndex(predicate);
          if (idx >= 0) {
            const [hit] = messages.splice(idx, 1);
            return Promise.resolve(hit);
          }
          return new Promise((res, rej) => {
            const timer = setTimeout(() => {
              const wIdx = waiters.findIndex((w) => w.resolve === res);
              if (wIdx >= 0) waiters.splice(wIdx, 1);
              rej(new Error(`Timed out waiting for ${label} after ${timeoutMs} ms`));
            }, timeoutMs);
            waiters.push({ predicate, resolve: res, reject: rej, timer });
          });
        },
        waitForClose(timeoutMs = 3000) {
          if (closed) return Promise.resolve(closeInfo);
          return new Promise((res) => {
            const timer = setTimeout(() => res(closeInfo), timeoutMs);
            socket.once('close', () => {
              clearTimeout(timer);
              res(closeInfo);
            });
          });
        },
        close() {
          if (!closed && !socket.destroyed) {
            try {
              const buf = Buffer.allocUnsafe(2);
              buf.writeUInt16BE(1000, 0);
              socket.write(encodeClientFrame(0x08, buf));
            } catch {}
            socket.end();
          }
          socket.destroy();
        },
      });
    });

    req.once('error', reject);
    req.end();
  });
}

function rawHttpGet(baseUrl, rawPath, headers = {}) {
  const url = new URL(baseUrl);
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: url.hostname,
      port: url.port,
      path: rawPath,
      method: 'GET',
      headers,
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks).toString('utf8'),
      }));
    });
    req.once('error', reject);
    req.end();
  });
}

function hashSimState(match) {
  const compact = {
    frame: match.frame,
    time: Number(match.time.toFixed(6)),
    result: match.result,
    deflections: match.deflections,
    intercepts: match.intercepts,
    combos: match.combos,
    fighters: match.fighters.map((u) => [u.label, u.team, u.x, u.y, u.angle, u.hp, u.personalDeflections ?? 0]),
    shots: match.shots.map((s) => [s.x, s.y, s.dx, s.dy, s.team, s.kind ?? null, s.remaining]),
  };
  return sha256Hex(JSON.stringify(compact));
}

async function verifyDeterministicSim() {
  const a = createSquadMatch({ mode: '4v4', variant: 'pillars', seed: 4242, practice: true });
  const b = createSquadMatch({ mode: '4v4', variant: 'pillars', seed: 4242, practice: true });
  for (let i = 0; i < 240; i++) {
    stepSquad(a, {}, [], 'arcane', TICK_DT, {});
    stepSquad(b, {}, [], 'arcane', TICK_DT, {});
  }
  const hashA = hashSimState(a);
  const hashB = hashSimState(b);
  assert.equal(hashA, hashB, 'Two runs with the same seed must produce byte-identical state hash');

  // Outcome contract verification (+1 = Team A, -1 = Team B, 0 = draw)
  assert.deepEqual(computeSquadOutcome({ result: 1, weekly: true }, 0), {
    won: true, draw: false, lost: false, winnerTeam: 0, playerTeam: 0, bossDefeated: true,
  });
  assert.deepEqual(computeSquadOutcome({ result: -1, weekly: false }, 0), {
    won: false, draw: false, lost: true, winnerTeam: 1, playerTeam: 0, bossDefeated: false,
  });
  assert.deepEqual(computeSquadOutcome({ result: -1, weekly: true }, 1), {
    won: true, draw: false, lost: false, winnerTeam: 1, playerTeam: 1, bossDefeated: true,
  });
  assert.deepEqual(computeSquadOutcome({ result: 0, weekly: true }, 0), {
    won: false, draw: true, lost: false, winnerTeam: null, playerTeam: 0, bossDefeated: false,
  });

  // Unified badge rules
  assert.equal(BADGE_RULES.gold.minDeflections, 3);
  const badges = computeEarnedBadges(
    { result: 1, weekly: true, jadeDefeated: true },
    { team: 0, personalDeflections: 3 },
    {},
  );
  assert.deepEqual(badges, { gold: true, silver: true, jade: true });

  return { simHash: hashA, outcomeChecked: true, badgesChecked: true };
}

async function runVerification() {
  const report = { ok: false, checks: {} };
  report.checks.deterministicSim = await verifyDeterministicSim();

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ashen-verifier-'));
  const mmrFile = path.join(tempDir, 'mmr.json');

  // Server 1: real-time 60 Hz / 20 Hz verification
  const server = createAshenServer({
    host: '127.0.0.1',
    port: 0,
    serveDocs: true,
    secret: 'verifier-test-secret-0123456789abcdef',
    mmrFile,
    reconnectGraceMs: 5000,
    afkTakeoverMs: 12000,
  });

  let fastServer = null;
  const openClients = [];

  try {
    const { url } = await server.listen();

    // 1. GET /health + security headers
    const health = await rawHttpGet(url, '/health');
    assert.equal(health.status, 200);
    const healthJson = JSON.parse(health.body);
    assert.equal(healthJson.ok, true);
    assert.deepEqual(healthJson.modes, ['1v1', '2v2', '4v4']);
    assert.ok(health.headers['content-security-policy'], 'CSP header missing');
    assert.equal(health.headers['x-content-type-options'], 'nosniff');
    assert.equal(health.headers['x-frame-options'], 'DENY');
    assert.equal(health.headers['referrer-policy'], 'no-referrer');

    // 2. Path traversal rejection (raw HTTP paths)
    const trav1 = await rawHttpGet(url, '/../../package.json');
    assert.equal(trav1.status, 403, `Expected 403 for traversal, got ${trav1.status}`);
    const trav2 = await rawHttpGet(url, '/%2e%2e/%2e%2e/package.json');
    assert.equal(trav2.status, 403, `Expected 403 for encoded traversal, got ${trav2.status}`);

    // 3. Invalid Origin rejection (HTTP + WS upgrade)
    const badOriginHttp = await rawHttpGet(url, '/health', { Origin: 'https://evil.example' });
    assert.equal(badOriginHttp.status, 403, `Expected 403 on bad Origin HTTP, got ${badOriginHttp.status}`);
    await assert.rejects(
      () => connectWs(url, { origin: 'https://evil.example' }),
      (err) => err.statusCode === 403,
      'Expected WS upgrade 403 on invalid Origin',
    );
    report.checks.httpAndSecurity = { healthOk: true, csp: true, traversalRejected: 403, badOriginRejected: 403 };

    // 4. Create 6-char room, join Team B, set loadout in lobby, start match
    const host = await connectWs(url);
    const guest = await connectWs(url);
    openClients.push(host, guest);

    host.sendJson({
      type: OPCODE.CREATE_ROOM,
      mode: '4v4',
      team: 'A',
      variant: 'standard',
      seed: 9001,
      playerId: 'alice',
      name: 'Alice',
      loadout: { weapon: 'sword', armor: 'plate', form: 'broad', spell: 'arcane', guard: 'shield' },
    });
    const hostWelcome = await host.waitFor((m) => m.type === OPCODE.WELCOME, 3000, 'host welcome');
    assert.match(hostWelcome.code, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
    assert.equal(hostWelcome.label, 'J1');
    assert.equal(hostWelcome.team, 0);
    assert.ok(hostWelcome.token.includes('.'), 'Expected signed HMAC token');

    const hostRoomState = await host.waitFor(
      (m) => m.type === OPCODE.ROOM_STATE && m.code === hostWelcome.code && m.label === 'J1',
      3000,
      'host room_state with seatToken',
    );
    assert.equal(hostRoomState.seatToken, hostWelcome.token, 'ROOM_STATE must deliver own seatToken for client-net.mjs');

    guest.sendJson({
      type: OPCODE.JOIN_ROOM,
      code: hostWelcome.code,
      team: 'B',
      playerId: 'bob',
      name: 'Bob',
      loadout: { weapon: 'bow', armor: 'tunic', form: 'light', spell: 'ember', guard: 'weapon' },
    });
    const guestWelcome = await guest.waitFor((m) => m.type === OPCODE.WELCOME, 3000, 'guest welcome');
    assert.equal(guestWelcome.label, 'J3');
    assert.equal(guestWelcome.team, 1);
    const guestRoomState = await guest.waitFor(
      (m) => m.type === OPCODE.ROOM_STATE && m.label === 'J3' && Boolean(m.seatToken),
      3000,
      'guest room_state with own seatToken',
    );
    assert.equal(guestRoomState.seatToken, guestWelcome.token, 'Guest must only receive own seatToken');

    // Pre-match loadout update succeeds in lobby
    guest.sendJson({
      type: 'set_loadout',
      loadout: { weapon: 'sword', armor: 'tunic', form: 'light', spell: 'arcane', guard: 'weapon' },
    });
    const updatedLobby = await guest.waitFor(
      (m) => m.type === OPCODE.ROOM_STATE && m.seats.find((s) => s.label === 'J3')?.loadout.weapon === 'sword',
      3000,
      'lobby loadout update',
    );
    assert.ok(updatedLobby);

    // Start match
    host.sendJson({ type: OPCODE.START_MATCH });
    const startMatchMsg = await host.waitFor((m) => m.type === OPCODE.START_MATCH, 3000, 'OPCODE.START_MATCH');
    assert.equal(startMatchMsg.lockedLoadouts.J1.weapon, 'sword');
    assert.equal(startMatchMsg.seatToken, hostWelcome.token);
    const matchStart = await host.waitFor((m) => m.type === OPCODE.EVENT && m.event === 'match_start', 3000, 'match_start');
    assert.equal(matchStart.lockedLoadouts.J1.weapon, 'sword');
    assert.equal(matchStart.lockedLoadouts.J3.weapon, 'sword');
    const isSnapshotFrame = (m) =>
      m && typeof m === 'object' && (m.type === OPCODE.SNAPSHOT || (m.type === undefined && typeof m.s === 'number' && typeof m.t === 'number'));
    const firstSnap = await host.waitFor((m) => isSnapshotFrame(m) && m.k === 1, 3000, 'initial keyframe');
    let prevDecodedHost = decodeSnapshot(firstSnap, null);

    // 5. Mid-match loadout cheat attempt MUST be rejected and loadout stays locked!
    host.sendJson({
      type: OPCODE.INPUT,
      seq: 1,
      x: 1,
      y: 0,
      attack: true,
      loadout: { weapon: 'bow', armor: 'plate', form: 'broad' },
    });
    const lockWarn = await host.waitFor(
      (m) => m.type === OPCODE.EVENT && m.event === 'warning' && m.code === 'loadout_locked',
      3000,
      'loadout_locked warning on input',
    );
    assert.equal(lockWarn.lockedLoadout.weapon, 'sword');

    guest.sendJson({
      type: 'set_loadout',
      loadout: { weapon: 'bow', armor: 'plate', form: 'broad' },
    });
    const lockErr = await guest.waitFor(
      (m) => m.type === OPCODE.ERROR && m.code === 'loadout_locked',
      3000,
      'loadout_locked error on set_loadout',
    );
    assert.equal(lockErr.code, 'loadout_locked');

    const activeRoom = server.getRoom(hostWelcome.code);
    assert.equal(activeRoom.match.fighters.find((f) => f.label === 'J1').weapon, 'sword');
    assert.equal(activeRoom.match.fighters.find((f) => f.label === 'J3').weapon, 'sword');
    assert.equal(activeRoom.rejectedLoadoutChanges, 2);
    report.checks.roomAndLockedLoadout = {
      roomCode: hostWelcome.code,
      lobbyUpdateOk: true,
      midMatchRejected: activeRoom.rejectedLoadoutChanges,
    };

    // 6. Disconnect -> bot takeover -> reconnect with HMAC seat token restores control!
    // Runs immediately while activeRoom.status === 'playing' is guaranteed (avoids pacing races).
    // Flip a middle character of the HMAC signature (avoids trailing base64 padding bits).
    const sigMid = hostWelcome.token.length - 8;
    const tamperedChar = hostWelcome.token[sigMid] === 'A' ? 'B' : 'A';
    const tamperedToken = hostWelcome.token.slice(0, sigMid) + tamperedChar + hostWelcome.token.slice(sigMid + 1);
    const guestReconnectProbe = await connectWs(url);
    openClients.push(guestReconnectProbe);
    guestReconnectProbe.sendJson({ type: OPCODE.RECONNECT, token: tamperedToken });
    const badTokErr = await guestReconnectProbe.waitFor(
      (m) => m.type === OPCODE.ERROR && m.code === 'invalid_token',
      3000,
      'invalid_token error',
    );
    assert.equal(badTokErr.code, 'invalid_token');

    host.close();
    const disconnEvt = await guest.waitFor(
      (m) => m.type === OPCODE.EVENT && m.event === 'player_disconnected' && m.label === 'J1',
      3000,
      'player_disconnected event',
    );
    assert.equal(disconnEvt.botTakeover, true);

    const hostReconn = guestReconnectProbe;
    hostReconn.sendJson({ type: OPCODE.RECONNECT, token: hostWelcome.token });
    const reconnWelcome = await hostReconn.waitFor((m) => m.type === OPCODE.WELCOME && m.reconnected, 3000, 'reconnect welcome');
    assert.equal(reconnWelcome.label, 'J1');
    const reconnEvt = await guest.waitFor(
      (m) => m.type === OPCODE.EVENT && m.event === 'player_reconnected' && m.label === 'J1',
      3000,
      'player_reconnected event',
    );
    assert.equal(reconnEvt.label, 'J1');
    report.checks.reconnectHmac = { tamperedTokenRejected: true, botTakeover: true, controlRestored: true };

    // 7. Sequence-numbered input ackSeq progression + 20 Hz snapshot bandwidth measurement (< 3 KiB/s)
    // Sample up to 100 delta snapshots (5.0 s of active 4v4 combat at 20 Hz, incl. opening volley).
    const snapBytes = [];
    const purePayloadBytes = [];
    let maxAckSeq = 0;
    let seqCounter = 2;
    let prevDecodedReconn = null;

    const inputInterval = setInterval(() => {
      const ang = seqCounter * 0.2;
      hostReconn.sendJson({
        type: OPCODE.INPUT,
        seq: seqCounter,
        x: Math.cos(ang),
        y: Math.sin(ang),
        attack: seqCounter % 15 === 0,
        dash: seqCounter % 45 === 0,
      });
      seqCounter += 1;
    }, 50);

    try {
      while (snapBytes.length < 100) {
        const pkt = await hostReconn.waitFor(isSnapshotFrame, 3000, 'delta snapshot');
        const wireLen = Buffer.byteLength(JSON.stringify(pkt), 'utf8');
        if (!prevDecodedReconn && !pkt.k) {
          continue; // wait for fresh keyframe emitted on reconnect
        }
        if (!pkt.k) {
          snapBytes.push(wireLen);
          const noAck = { ...pkt };
          delete noAck.ak;
          delete noAck.type;
          purePayloadBytes.push(Buffer.byteLength(JSON.stringify(noAck), 'utf8'));
        }
        prevDecodedReconn = decodeSnapshot(pkt, prevDecodedReconn);
        const ackVal = Number.isSafeInteger(prevDecodedReconn.ack)
          ? prevDecodedReconn.ack
          : prevDecodedReconn.ack?.J1;
        if (Number.isSafeInteger(ackVal) && ackVal > maxAckSeq) {
          maxAckSeq = ackVal;
        }
        if (prevDecodedReconn.result !== null) break;
      }
    } finally {
      clearInterval(inputInterval);
    }

    assert.ok(snapBytes.length >= 40, `Expected >= 40 active delta snapshots (2.0 s), got ${snapBytes.length}`);
    assert.ok(activeRoom.rewindBuffer.length >= 8, `Expected rewind ring buffer >= 8 ticks, got ${activeRoom.rewindBuffer.length}`);
    assert.ok(maxAckSeq >= 10, `Expected ackSeq progression >= 10, got ${maxAckSeq}`);
    const avgSnapshotBytes = snapBytes.reduce((a, b) => a + b, 0) / Math.max(1, snapBytes.length);
    const avgPureBytes = purePayloadBytes.reduce((a, b) => a + b, 0) / Math.max(1, purePayloadBytes.length);
    const bytesPerSecPlayer = Math.round(avgSnapshotBytes * 20);
    const pureBytesPerSecPlayer = Math.round(avgPureBytes * 20);
    assert.ok(
      bytesPerSecPlayer < 3072,
      `Snapshot bandwidth ${bytesPerSecPlayer} B/s exceeded 3072 B/s budget!`,
    );
    report.checks.snapshotsAndBandwidth = {
      samples: snapBytes.length,
      rewindBufferTicks: activeRoom.rewindBuffer.length,
      avgBytesPerPacket: Number(avgSnapshotBytes.toFixed(1)),
      bytesPerSecAt20Hz: bytesPerSecPlayer,
      pureDeltaBytesPerSecAt20Hz: pureBytesPerSecPlayer,
      kibPerSecAt20Hz: Number((bytesPerSecPlayer / 1024).toFixed(2)),
      maxAckSeq,
    };

    // 8. Rate limiter burst (> 90 msgs/s) safely drops/warns & closes flood without crashing
    const flooder = await connectWs(url);
    openClients.push(flooder);
    for (let i = 0; i < 120; i++) {
      flooder.sendJson({ type: OPCODE.PING, t: i });
    }
    const rateWarn = await flooder.waitFor(
      (m) => m.type === OPCODE.EVENT && m.event === 'rate_limited',
      3000,
      'rate_limited warning',
    );
    assert.equal(rateWarn.limit, 90);
    // Push past 3x threshold (270) to confirm clean 1008 close without server crash.
    for (let i = 0; i < 200; i++) {
      flooder.sendJson({ type: OPCODE.PING, t: 1000 + i });
    }
    const closeInfo = await flooder.waitForClose(2500);
    assert.equal(closeInfo?.code, 1008, `Expected 1008 policy close on extreme flood, got ${closeInfo?.code}`);

    // Confirm server stays completely healthy for existing players.
    const postFloodHealth = await rawHttpGet(url, '/health');
    assert.equal(postFloodHealth.status, 200);
    report.checks.rateLimiter = { warnAt90: true, closeCode1008OnFlood: true, serverStillHealthy: true };

    // 9. Server 2: fast deterministic match finish -> signed SHA-256 receipt + Elo/MMR persistence
    fastServer = createAshenServer({
      host: '127.0.0.1',
      port: 0,
      tickMs: 1, // physics remain fixed 1/60s dt; wall clock runs faster
      secret: 'verifier-fast-secret',
      mmrFile,
    });
    const fast = await fastServer.listen();
    const p1 = await connectWs(fast.url);
    const p2 = await connectWs(fast.url);
    openClients.push(p1, p2);

    p1.sendJson({ type: OPCODE.CREATE_ROOM, mode: '1v1', team: 'A', seed: 777, playerId: 'elo_a', name: 'A' });
    const w1 = await p1.waitFor((m) => m.type === OPCODE.WELCOME, 3000);
    p2.sendJson({ type: OPCODE.JOIN_ROOM, code: w1.code, team: 'B', playerId: 'elo_b', name: 'B' });
    await p2.waitFor((m) => m.type === OPCODE.WELCOME, 3000);
    p1.sendJson({ type: OPCODE.START_MATCH });

    const matchEnd = await p1.waitFor((m) => m.type === OPCODE.EVENT && m.event === 'match_end', 15000, 'match_end');
    assert.ok(matchEnd.receipt, 'Expected signed receipt at match end');
    assert.equal(matchEnd.receipt.kind, 'ashen-match-result');
    assert.match(matchEnd.receipt.receiptSha256, /^[a-f0-9]{64}$/);
    const recomputedSha = sha256Hex(matchEnd.receipt.canonicalJson);
    assert.equal(matchEnd.receipt.receiptSha256, recomputedSha, 'Receipt SHA-256 mismatch');

    const mmrA = fastServer.getMmr('elo_a');
    const mmrB = fastServer.getMmr('elo_b');
    assert.equal(mmrA.mmr + mmrB.mmr, 2400, 'Zero-sum Elo invariant');
    assert.ok(fs.existsSync(mmrFile), 'Expected persisted MMR JSON file');
    const persisted = JSON.parse(fs.readFileSync(mmrFile, 'utf8'));
    assert.equal(persisted.ratings.elo_a.mmr, mmrA.mmr);
    assert.equal(persisted.ratings.elo_b.mmr, mmrB.mmr);

    report.checks.matchReceiptAndMmr = {
      result: matchEnd.result,
      durationSec: matchEnd.durationSec,
      receiptSha256: matchEnd.receipt.receiptSha256,
      mmrA: mmrA.mmr,
      mmrB: mmrB.mmr,
      persisted: true,
    };

    report.ok = true;
    console.log(JSON.stringify(report, null, 2));
  } finally {
    for (const c of openClients) {
      try { c.close(); } catch {}
    }
    await server.close();
    if (fastServer) await fastServer.close();
    try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch {}
  }
}

runVerification().catch((err) => {
  console.error('[ashen-verifier] FAILED:', err);
  process.exit(1);
});
