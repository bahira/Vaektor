import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  utf8Encode,
  sha256Bytes,
  sha256Hex,
  sha512Bytes,
  ed25519PublicKeyFromSeed,
  ed25519Sign,
  ed25519Verify,
  canonicalJson,
  signSe3Receipt,
  verifySe3Receipt,
  VAEKTOR_SE3_SCHEMA,
  XL_MIND_SE3_SCHEMA,
} from './ed25519-receipt.mjs';
import {
  FRUSTUM_OUTSIDE,
  FRUSTUM_INTERSECT,
  FRUSTUM_INSIDE,
  extractFrustumPlanes,
  testAABBFrustum,
  testSphereFrustum,
  buildQuantizedBVH,
  cullBVHFrustum,
} from './frustum-cull.mjs';

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToHex(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += bytes[i].toString(16).padStart(2, '0');
  return s;
}

// Column-major WebGL mat4 helpers (NDC z in [-1, 1])
function mat4Multiply(a, b) {
  const out = new Float64Array(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + row] * b[col * 4 + k];
      out[col * 4 + row] = sum;
    }
  }
  return out;
}

function mat4Perspective(fovYRad, aspect, near, far) {
  const f = 1 / Math.tan(fovYRad * 0.5);
  const nf = 1 / (near - far);
  const out = new Float64Array(16);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

function mat4LookAt(eye, target, up) {
  let fx = target[0] - eye[0];
  let fy = target[1] - eye[1];
  let fz = target[2] - eye[2];
  const fl = Math.hypot(fx, fy, fz);
  fx /= fl; fy /= fl; fz /= fl;

  // s = normalize(f x up)
  let sx = fy * up[2] - fz * up[1];
  let sy = fz * up[0] - fx * up[2];
  let sz = fx * up[1] - fy * up[0];
  const sl = Math.hypot(sx, sy, sz);
  sx /= sl; sy /= sl; sz /= sl;

  // u = s x f
  const ux = sy * fz - sz * fy;
  const uy = sz * fx - sx * fz;
  const uz = sx * fy - sy * fx;

  const out = new Float64Array(16);
  out[0] = sx;  out[4] = sy;  out[8]  = sz;  out[12] = -(sx * eye[0] + sy * eye[1] + sz * eye[2]);
  out[1] = ux;  out[5] = uy;  out[9]  = uz;  out[13] = -(ux * eye[0] + uy * eye[1] + uz * eye[2]);
  out[2] = -fx; out[6] = -fy; out[10] = -fz; out[14] =   fx * eye[0] + fy * eye[1] + fz * eye[2];
  out[15] = 1;
  return out;
}

// Deterministic PRNG (Mulberry32)
function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- Static hygiene & mirror parity ---

test('zero dependencies and zero node: built-ins in engine modules', () => {
  for (const rel of ['engine/ed25519-receipt.mjs', 'engine/frustum-cull.mjs']) {
    const src = fs.readFileSync(rel, 'utf8');
    const codeOnly = src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    assert.doesNotMatch(codeOnly, /\bfrom\s+['"]node:/);
    assert.doesNotMatch(codeOnly, /\bimport\s+['"]node:/);
    assert.doesNotMatch(codeOnly, /\brequire\s*\(/);
    assert.doesNotMatch(codeOnly, /\bBuffer\b/);
    assert.equal(src, fs.readFileSync(`docs/${rel}`, 'utf8'), `docs/${rel} must match ${rel} byte-for-byte`);
  }
});

// --- SHA-256 / SHA-512 / UTF-8 ---

test('FIPS 180-4 SHA-256 and SHA-512 test vectors', () => {
  assert.equal(
    sha256Hex(''),
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
  );
  assert.equal(
    sha256Hex('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  );
  assert.equal(bytesToHex(sha256Bytes(utf8Encode('abc'))), sha256Hex('abc'));

  assert.equal(
    bytesToHex(sha512Bytes(new Uint8Array(0))),
    'cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce' +
    '47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e'
  );
  assert.equal(
    bytesToHex(sha512Bytes(utf8Encode('abc'))),
    'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a' +
    '2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f'
  );

  // Multibyte UTF-8 check (2-byte, 3-byte, 4-byte surrogate pair)
  const sample = 'é€🚀';
  assert.deepEqual(
    utf8Encode(sample),
    Uint8Array.from([0xc3, 0xa9, 0xe2, 0x82, 0xac, 0xf0, 0x9f, 0x9a, 0x80])
  );
});

// --- RFC 8032 Ed25519 Official Test Vectors 1, 2, 3 ---

const RFC8032_VECTORS = [
  {
    name: 'Test 1 (empty message)',
    seed: '9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60',
    pub:  'd75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a',
    msg:  '',
    sig:  'e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e06522490155' +
          '5fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b',
  },
  {
    name: 'Test 2 (1-byte message 0x72)',
    seed: '4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb',
    pub:  '3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c',
    msg:  '72',
    sig:  '92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da' +
          '085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00',
  },
  {
    name: 'Test 3 (2-byte message 0xaf82)',
    seed: 'c5aa8df43f9f837bedb7442f31dcb7b166d38535076f094b85ce3a2e0b4458f7',
    pub:  'fc51cd8e6218a1a38da47ed00230f0580816ed13ba3303ac5deb911548908025',
    msg:  'af82',
    sig:  '6291d657deec24024827e69c3abe01a30ce548a284743a445e3680d7db5ac3ac' +
          '18ff9b538d16f290ae67f760984dc6594a7c15e9716ed28dc027beceea1ec40a',
  },
];

test('RFC 8032 Ed25519 Test Vectors 1, 2, 3 match bit-for-bit', () => {
  for (const tv of RFC8032_VECTORS) {
    const seed = hexToBytes(tv.seed);
    const msg = hexToBytes(tv.msg);
    const expectedPub = hexToBytes(tv.pub);
    const expectedSig = hexToBytes(tv.sig);

    const derivedPub = ed25519PublicKeyFromSeed(seed);
    assert.equal(bytesToHex(derivedPub), tv.pub, `${tv.name}: pubkey mismatch`);

    const sig = ed25519Sign(msg, seed);
    assert.equal(bytesToHex(sig), tv.sig, `${tv.name}: signature mismatch`);

    assert.equal(ed25519Verify(msg, expectedSig, expectedPub), true, `${tv.name}: verify failed`);
  }
});

test('Ed25519 rejects tampered messages, signatures, pubkeys, and non-canonical S >= L / y >= p', () => {
  const tv = RFC8032_VECTORS[2];
  const msg = hexToBytes(tv.msg);
  const sig = hexToBytes(tv.sig);
  const pub = hexToBytes(tv.pub);

  // Tampered message
  const badMsg = msg.slice();
  badMsg[0] ^= 0x01;
  assert.equal(ed25519Verify(badMsg, sig, pub), false);

  // Tampered signature byte in R and in S
  const badSigR = sig.slice();
  badSigR[5] ^= 0x80;
  assert.equal(ed25519Verify(msg, badSigR, pub), false);

  const badSigS = sig.slice();
  badSigS[40] ^= 0x01;
  assert.equal(ed25519Verify(msg, badSigS, pub), false);

  // Tampered pubkey
  const badPub = pub.slice();
  badPub[0] ^= 0x01;
  assert.equal(ed25519Verify(msg, sig, badPub), false);

  // Non-canonical S = originalS + L (malleability attack)
  const L = (1n << 252n) + 27742317777372353535851937790883648493n;
  let origS = 0n;
  for (let i = 63; i >= 32; i--) origS = (origS << 8n) | BigInt(sig[i]);
  const nonCanonSig = sig.slice();
  let badS = origS + L;
  for (let i = 32; i < 64; i++) {
    nonCanonSig[i] = Number(badS & 0xffn);
    badS >>= 8n;
  }
  assert.equal(ed25519Verify(msg, nonCanonSig, pub), false);

  // S == L exactly
  const sigEqL = sig.slice();
  let lVal = L;
  for (let i = 32; i < 64; i++) {
    sigEqL[i] = Number(lVal & 0xffn);
    lVal >>= 8n;
  }
  assert.equal(ed25519Verify(msg, sigEqL, pub), false);

  // Non-canonical y == p (2^255 - 19) in pubkey
  const nonCanonPub = new Uint8Array(32);
  let pVal = (1n << 255n) - 19n;
  for (let i = 0; i < 32; i++) {
    nonCanonPub[i] = Number(pVal & 0xffn);
    pVal >>= 8n;
  }
  assert.equal(ed25519Verify(msg, sig, nonCanonPub), false);

  // Wrong lengths
  assert.equal(ed25519Verify(msg, sig.slice(0, 63), pub), false);
  assert.equal(ed25519Verify(msg, sig, pub.slice(0, 31)), false);
});

// --- canonicalJson & SE(3) Receipts ---

test('canonicalJson is deterministic and validates input types', () => {
  const a = { z: 1, a: { d: true, b: [3, null, 'hi'], c: -0 }, skip: undefined };
  const b = { a: { c: 0, b: [3, null, 'hi'], d: true }, z: 1 };
  assert.equal(canonicalJson(a), '{"a":{"b":[3,null,"hi"],"c":0,"d":true},"z":1}');
  assert.equal(canonicalJson(a), canonicalJson(b));
  assert.throws(() => canonicalJson(NaN));
  assert.throws(() => canonicalJson(Infinity));
  assert.throws(() => canonicalJson([1, undefined]));
});

test('signSe3Receipt and verifySe3Receipt round-trip and reject tampering (vaektor.se3.receipt.v1)', () => {
  const seedHex = RFC8032_VECTORS[0].seed;
  const payload = {
    domain: 'se3_rigid_pose',
    max_ortho_err: 2.2e-16,
    steps: [1, 2, 3],
    meta: { z: 'last', a: 'first' },
  };

  const receipt = signSe3Receipt(payload, seedHex);
  assert.equal(receipt.schema, VAEKTOR_SE3_SCHEMA);
  assert.equal(receipt.signature_alg, 'ed25519');
  assert.equal(receipt.public_key_hex, RFC8032_VECTORS[0].pub);

  const ok = verifySe3Receipt(receipt);
  assert.equal(ok.valid, true);
  assert.equal(ok.schema, VAEKTOR_SE3_SCHEMA);
  assert.equal(ok.digestValid, true);
  assert.equal(ok.signatureValid, true);
  assert.equal(ok.reason, null);
  assert.equal(ok.computedSha256, receipt.receipt_sha256);

  // Tamper payload
  const badPayload = { ...receipt, max_ortho_err: 1e-3 };
  const r1 = verifySe3Receipt(badPayload);
  assert.equal(r1.valid, false);
  assert.equal(r1.digestValid, false);

  // Tamper digest
  const badDigest = { ...receipt, receipt_sha256: '0'.repeat(64) };
  const r2 = verifySe3Receipt(badDigest);
  assert.equal(r2.valid, false);
  assert.equal(r2.digestValid, false);

  // Tamper signature
  const flipped = receipt.signature_hex.slice(0, -1) + (receipt.signature_hex.endsWith('0') ? '1' : '0');
  const r3 = verifySe3Receipt({ ...receipt, signature_hex: flipped });
  assert.equal(r3.valid, false);
  assert.equal(r3.digestValid, true);
  assert.equal(r3.signatureValid, false);

  // Tamper pubkey
  const r4 = verifySe3Receipt({ ...receipt, public_key_hex: RFC8032_VECTORS[1].pub });
  assert.equal(r4.valid, false);
  assert.equal(r4.digestValid, true);
  assert.equal(r4.signatureValid, false);

  // Unsigned receipt still verifies digest
  const { signature_hex, signature_alg, public_key_hex, ...unsigned } = receipt;
  const r5 = verifySe3Receipt(unsigned);
  assert.equal(r5.valid, true);
  assert.equal(r5.digestValid, true);
  assert.equal(r5.signatureValid, null);

  // Unsupported schema
  const r6 = verifySe3Receipt({ ...receipt, schema: 'unknown.schema.v9' });
  assert.equal(r6.valid, false);
});

test('xl.mind.se3.receipt.v1 round-trip and real xeno-lang sample receipt verification', () => {
  // Round-trip signing with xl.mind.se3.receipt.v1 schema
  const signedXl = signSe3Receipt(
    { domain: 'se3_contact_plan', certified: true, horizon: 6 },
    RFC8032_VECTORS[1].seed,
    { schema: XL_MIND_SE3_SCHEMA }
  );
  assert.equal(signedXl.schema, XL_MIND_SE3_SCHEMA);
  assert.equal(signedXl.signature.alg, 'ed25519');
  const roundTrip = verifySe3Receipt(signedXl);
  assert.equal(roundTrip.valid, true);
  assert.equal(roundTrip.schema, XL_MIND_SE3_SCHEMA);
  assert.equal(roundTrip.digestValid, true);
  assert.equal(roundTrip.signatureValid, true);

  // Official signed sample from bahira/xeno-lang docs/xeno_receipt_verifier.html
  // (contains 0.0 / 20.0-style float lexeme latent_norm_drift: 0.0).
  const rawSample =
    '{"schema": "xl.mind.se3.receipt.v1", "domain": "se3_contact_plan", "scenario": "quadruped_gait", ' +
    '"horizon": 12, "switch_penalty": 0.65, "latent_dim": 24, "certified": true, ' +
    '"plan": {"solver": "xl_se3_planner", "best_mask": 3697, "best_bits": [1, 0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1], ' +
    '"best_qubo": -27.55890673553922, "const_offset": 16.200000000000003, "elapsed_ms": 0.064537}, ' +
    '"audit": {"certified": true, "best_mask": 3697, "best_bits": [1, 0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1], ' +
    '"best_obj": -11.358906735539218, "greedy_obj": -10.347886821785767, "max_ortho_err": 1.4323396501034603e-15, ' +
    '"latent_norm_drift": 0.0, "goal_geodesic_dist": 0.32055892919052653, "nodes_visited": 241, ' +
    '"pruned_subtrees": 3584, "wasm_parity_ready": true}, ' +
    '"receipt_sha256": "a2708804452b3c22daf1d76f18f1c9313e69be169d5424e4991fa4b214ff69c5", ' +
    '"signature": {"alg": "ed25519", "public_key_hex": "03a107bff3ce10be1d70dd18e74bc09967e4d6309ba50d5f1ddc8664125531b8", ' +
    '"signature_hex": "85e52f5defaadc04a4d9d09e07016804ca3abff98e7cf97edd3ad831c80408400d5a919859efceea0002f41dfcc310345eb3d6687142f3cd8243f5e2422d0f00"}}';

  const sampleRes = verifySe3Receipt(rawSample);
  assert.equal(sampleRes.valid, true, `xeno-lang sample failed: ${sampleRes.reason}`);
  assert.equal(sampleRes.digestValid, true);
  assert.equal(sampleRes.signatureValid, true);
  assert.equal(sampleRes.computedSha256, 'a2708804452b3c22daf1d76f18f1c9313e69be169d5424e4991fa4b214ff69c5');

  // Tamper one field in the raw JSON sample
  const tamperedRaw = rawSample.replace('"horizon": 12', '"horizon": 13');
  const tamperedRes = verifySe3Receipt(tamperedRaw);
  assert.equal(tamperedRes.valid, false);
  assert.equal(tamperedRes.digestValid, false);
});

// --- Frustum Extraction & Primitives ---

test('extractFrustumPlanes, testAABBFrustum, and testSphereFrustum with real WebGL viewProj', () => {
  const proj = mat4Perspective(Math.PI / 3, 16 / 9, 1.0, 100.0);
  const view = mat4LookAt([0, 0, 10], [0, 0, 0], [0, 1, 0]);
  const vp = mat4Multiply(proj, view);
  const planes = extractFrustumPlanes(vp);

  assert.equal(planes.length, 24);
  for (let i = 0; i < 6; i++) {
    const o = i * 4;
    const len = Math.hypot(planes[o], planes[o + 1], planes[o + 2]);
    assert.ok(Math.abs(len - 1) < 1e-12, `plane ${i} not unit length: ${len}`);
  }

  // Strictly inside center of frustum (z = 0 is distance 10 from eye at z = 10)
  assert.equal(testAABBFrustum(planes, [-1, -1, -1], [1, 1, 1]), FRUSTUM_INSIDE);
  assert.equal(testSphereFrustum(planes, [0, 0, 0], 1.0), FRUSTUM_INSIDE);

  // Behind camera (z > 10) -> OUTSIDE
  assert.equal(testAABBFrustum(planes, [-1, -1, 15], [1, 1, 20]), FRUSTUM_OUTSIDE);
  assert.equal(testSphereFrustum(planes, [0, 0, 20], 2.0), FRUSTUM_OUTSIDE);

  // Beyond far plane (z < -90) -> OUTSIDE
  assert.equal(testAABBFrustum(planes, [-2, -2, -120], [2, 2, -100]), FRUSTUM_OUTSIDE);
  assert.equal(testSphereFrustum(planes, [0, 0, -110], 5.0), FRUSTUM_OUTSIDE);

  // Straddling near plane (z = 9 is distance 1) -> INTERSECT
  assert.equal(testAABBFrustum(planes, [-0.5, -0.5, 8.5], [0.5, 0.5, 9.5]), FRUSTUM_INTERSECT);
  assert.equal(testSphereFrustum(planes, [0, 0, 9.0], 0.5), FRUSTUM_INTERSECT);

  // Negative radius -> OUTSIDE
  assert.equal(testSphereFrustum(planes, [0, 0, 0], -1), FRUSTUM_OUTSIDE);
});

// --- INT8-Quantized BVH Fuzzing & Edge Cases ---

test('INT8-quantized BVH achieves 0 false negatives across 500 AABBs x 10 cameras and culls >40%', () => {
  const rng = makeRng(0x5e3b0001);
  const count = 500;
  const aabbs = [];
  const flatF32 = new Float32Array(count * 6);

  for (let i = 0; i < count; i++) {
    const cx = (rng() - 0.5) * 200;
    const cy = (rng() - 0.5) * 80;
    const cz = (rng() - 0.5) * 200;
    const hx = 0.2 + rng() * 3.5;
    const hy = 0.2 + rng() * 3.5;
    const hz = 0.2 + rng() * 3.5;
    const min = [cx - hx, cy - hy, cz - hz];
    const max = [cx + hx, cy + hy, cz + hz];
    aabbs.push({ min, max });
    const o = i * 6;
    flatF32[o] = min[0]; flatF32[o + 1] = min[1]; flatF32[o + 2] = min[2];
    flatF32[o + 3] = max[0]; flatF32[o + 4] = max[1]; flatF32[o + 5] = max[2];
  }

  const bvh = buildQuantizedBVH(aabbs, { leafSize: 4 });
  assert.equal(bvh.itemCount, count);
  assert.ok(bvh.nodeBoundsI8 instanceof Int8Array);
  for (let i = 0; i < bvh.nodeBoundsI8.length; i++) {
    assert.ok(bvh.nodeBoundsI8[i] >= -127 && bvh.nodeBoundsI8[i] <= 127);
  }

  // Also verify flat Float32Array input builds identically sized BVH
  const bvhFlat = buildQuantizedBVH(flatF32, { leafSize: 4 });
  assert.equal(bvhFlat.itemCount, count);
  assert.equal(bvhFlat.nodeCount, bvh.nodeCount);

  // Verify quantized root strictly encloses every exact item AABB
  const c0 = 0.5 * (bvh.rootMin[0] + bvh.rootMax[0]);
  const c1 = 0.5 * (bvh.rootMin[1] + bvh.rootMax[1]);
  const c2 = 0.5 * (bvh.rootMin[2] + bvh.rootMax[2]);
  const qRootMin = [
    c0 + bvh.nodeBoundsI8[0] * bvh.scale[0],
    c1 + bvh.nodeBoundsI8[1] * bvh.scale[1],
    c2 + bvh.nodeBoundsI8[2] * bvh.scale[2],
  ];
  const qRootMax = [
    c0 + bvh.nodeBoundsI8[3] * bvh.scale[0],
    c1 + bvh.nodeBoundsI8[4] * bvh.scale[1],
    c2 + bvh.nodeBoundsI8[5] * bvh.scale[2],
  ];
  for (let i = 0; i < count; i++) {
    for (let a = 0; a < 3; a++) {
      assert.ok(qRootMin[a] <= aabbs[i].min[a], `root min failed to enclose item ${i} axis ${a}`);
      assert.ok(qRootMax[a] >= aabbs[i].max[a], `root max failed to enclose item ${i} axis ${a}`);
    }
  }

  // 10 diverse camera poses (tight/off-axis frustums)
  const cameras = [
    { eye: [0, 20, 120],    target: [0, 0, -20],    fovDeg: 45, near: 1, far: 160 },
    { eye: [110, 15, 110],  target: [-50, 0, -50],  fovDeg: 40, near: 2, far: 180 },
    { eye: [-120, 30, 0],   target: [40, 0, 10],    fovDeg: 35, near: 1, far: 140 },
    { eye: [0, 140, 10],    target: [0, 0, 0],      fovDeg: 38, near: 10, far: 170 },
    { eye: [80, 5, -120],   target: [10, 0, 20],    fovDeg: 42, near: 1, far: 150 },
    { eye: [-90, -20, -90], target: [80, 10, 80],   fovDeg: 32, near: 1, far: 160 },
    { eye: [130, 10, -40],  target: [150, 0, -40],  fovDeg: 45, near: 1, far: 90 }, // looking away / edge
    { eye: [0, 0, 0],       target: [100, 0, 100],  fovDeg: 50, near: 0.5, far: 120 },
    { eye: [-70, 50, 100],  target: [-10, -10, 0],  fovDeg: 36, near: 1, far: 130 },
    { eye: [40, -15, 130],  target: [40, 0, -100],  fovDeg: 30, near: 5, far: 150 },
  ];

  let totalChecks = 0;
  let totalFalseNegatives = 0;
  const skippedNodeRatios = [];
  const culledItemRatios = [];

  for (let c = 0; c < cameras.length; c++) {
    const cam = cameras[c];
    const proj = mat4Perspective((cam.fovDeg * Math.PI) / 180, 16 / 9, cam.near, cam.far);
    const view = mat4LookAt(cam.eye, cam.target, [0, 1, 0]);
    const vp = mat4Multiply(proj, view);
    const planes = extractFrustumPlanes(vp);

    const res = cullBVHFrustum(bvh, vp);
    const visibleSet = new Set(res.visibleIndices);

    // Ensure no duplicate item indices returned
    assert.equal(visibleSet.size, res.visibleIndices.length, `cam ${c}: duplicate visible indices`);

    for (let i = 0; i < count; i++) {
      totalChecks++;
      const exact = testAABBFrustum(planes, aabbs[i].min, aabbs[i].max);
      if (exact !== FRUSTUM_OUTSIDE && !visibleSet.has(i)) {
        totalFalseNegatives++;
      }
    }

    assert.ok(res.testedNodes > 0);
    // Nodes skipped (either culled directly or never descended into) / total BVH nodes
    skippedNodeRatios.push((bvh.nodeCount - (res.testedNodes - res.culledNodes)) / bvh.nodeCount);
    culledItemRatios.push((count - res.visibleIndices.length) / count);
  }

  assert.equal(totalChecks, 5000);
  assert.equal(totalFalseNegatives, 0, `expected 0 false negatives, got ${totalFalseNegatives}`);

  const avgSkippedNodes = skippedNodeRatios.reduce((a, b) => a + b, 0) / skippedNodeRatios.length;
  const avgCulledItems = culledItemRatios.reduce((a, b) => a + b, 0) / culledItemRatios.length;
  assert.ok(
    avgSkippedNodes > 0.40 && avgCulledItems > 0.40,
    `expected >40% culled on tight/off-axis frustums, got avgSkippedNodes=${(avgSkippedNodes * 100).toFixed(1)}% avgCulledItems=${(avgCulledItems * 100).toFixed(1)}%`
  );
});

test('BVH edge cases: empty array, degenerate point AABB, identical centroids', () => {
  const proj = mat4Perspective(Math.PI / 3, 1, 1, 50);
  const view = mat4LookAt([0, 0, 10], [0, 0, 0], [0, 1, 0]);
  const vp = mat4Multiply(proj, view);

  // Empty
  const emptyBvh = buildQuantizedBVH([]);
  assert.equal(emptyBvh.nodeCount, 0);
  assert.equal(emptyBvh.itemCount, 0);
  const emptyRes = cullBVHFrustum(emptyBvh, vp);
  assert.equal(emptyRes.visibleIndices.length, 0);
  assert.equal(emptyRes.testedNodes, 0);
  assert.equal(emptyRes.culledNodes, 0);
  assert.equal(emptyRes.totalItems, 0);

  // Single degenerate zero-volume point AABB inside frustum
  const ptInside = buildQuantizedBVH([{ min: [0, 0, 0], max: [0, 0, 0] }]);
  const resIn = cullBVHFrustum(ptInside, vp);
  assert.deepEqual(Array.from(resIn.visibleIndices), [0]);

  // Single degenerate zero-volume point AABB outside frustum (behind camera)
  const ptOutside = buildQuantizedBVH([{ min: [0, 0, 25], max: [0, 0, 25] }]);
  const resOut = cullBVHFrustum(ptOutside, vp);
  assert.equal(resOut.visibleIndices.length, 0);
  assert.equal(resOut.culledNodes, 1);

  // Exact on-plane point (near plane at z = 9)
  const ptOnPlane = buildQuantizedBVH([{ min: [0, 0, 9], max: [0, 0, 9] }]);
  const resPlane = cullBVHFrustum(ptOnPlane, vp);
  assert.deepEqual(Array.from(resPlane.visibleIndices), [0]);

  // Identical centroids exceeding leafSize (forces fallback split without infinite loop)
  const stacked = Array.from({ length: 10 }, () => ({ min: [-1, -1, -1], max: [1, 1, 1] }));
  const stackedBvh = buildQuantizedBVH(stacked, { leafSize: 2 });
  assert.equal(stackedBvh.itemCount, 10);
  const stackedRes = cullBVHFrustum(stackedBvh, vp);
  assert.equal(stackedRes.visibleIndices.length, 10);
});

test('IM020: subnormal extent terminates fast, NaN/Inf rejected, 1e307 stays finite', () => {
  // 1) Subnormal AABB previously triggered an infinite loop when half / 127 underflowed to 0
  const t0 = performance.now();
  const subBvh = buildQuantizedBVH([{ min: [0, 0, 0], max: [1e-322, 0, 0] }]);
  const elapsedMs = performance.now() - t0;
  assert.ok(elapsedMs < 50, `subnormal buildQuantizedBVH too slow: ${elapsedMs.toFixed(2)} ms`);
  assert.equal(subBvh.nodeCount, 1);
  assert.ok(Number.isFinite(subBvh.scale[0]) && subBvh.scale[0] > 0);
  assert.ok(Number.isNaN(subBvh.invScale[0]) === false);

  // 2) extractFrustumPlanes rejects NaN and Infinity with RangeError
  const infMat = new Float64Array(16);
  infMat[0] = Infinity;
  assert.throws(() => extractFrustumPlanes(infMat), RangeError);
  const nanMat = new Float64Array(16);
  nanMat[5] = NaN;
  assert.throws(() => extractFrustumPlanes(nanMat), RangeError);
  const ovfMat = new Float64Array(16);
  ovfMat[0] = 1e308; ovfMat[3] = 1e308;
  assert.throws(() => extractFrustumPlanes(ovfMat), RangeError);

  // 3) buildQuantizedBVH rejects NaN/Inf in both object array and flat typed array
  assert.throws(() => buildQuantizedBVH([{ min: [0, NaN, 0], max: [1, 1, 1] }]), RangeError);
  assert.throws(() => buildQuantizedBVH(new Float64Array([0, 0, 0, Infinity, 1, 1])), RangeError);

  // 4) testAABBFrustum never returns FRUSTUM_INSIDE on manually poisoned NaN planes
  const badPlanes = new Float64Array(24);
  badPlanes[0] = NaN;
  assert.notEqual(testAABBFrustum(badPlanes, [0, 0, 0], [1, 1, 1]), FRUSTUM_INSIDE);

  // 5) Extreme finite 1e307 AABBs build and cull without Infinity/NaN center overflow
  const huge = [
    { min: [1e307, -1e307, 1e307], max: [1.5e307, -0.5e307, 1.5e307] },
    { min: [-1.5e307, 0.5e307, -1.5e307], max: [-1e307, 1e307, -1e307] },
  ];
  const hugeBvh = buildQuantizedBVH(huge, { leafSize: 1 });
  assert.ok(hugeBvh.scale.every((v) => Number.isFinite(v) && v >= 0));
  assert.ok(hugeBvh.invScale.every((v) => Number.isFinite(v) && v >= 0));
  const vp = mat4Multiply(mat4Perspective(Math.PI / 3, 1, 1, 100), mat4LookAt([0, 0, 10], [0, 0, 0], [0, 1, 0]));
  const hugeRes = cullBVHFrustum(hugeBvh, vp);
  assert.ok(hugeRes.testedNodes > 0);
});
