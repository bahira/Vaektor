import * as THREE from './vendor/three.module.js';

/* ============================================================================
 * VÆKTOR v3.12.0 — 2027 Swiss Aerospace WebGL2 + Real-WASM SE(3) Engine
 * Zero external CDN. Zero bare imports. Driven by ./vaektor.wasm (11 054 B).
 * ============================================================================ */

const SWARM_COUNT = 512;
const S2_CLUSTERS = 32;
const S2_PER_CLUSTER = 32;
const S2_TOTAL = S2_CLUSTERS * S2_PER_CLUSTER;
const CHAIN_LINKS = 12;

const WASM_PTR = {
  twist: 131072,
  pose: 131072 + 64,
  twistBack: 131072 + 128,
  jac: 131072 + 256,
  jacInv: 131072 + 640,
  batchIn: 131072 + 1024,
  batchOut: 131072 + 1024 + 16384 * 6 * 8,
  batchLogOut: 131072 + 1024 + 16384 * 6 * 8 + 16384 * 7 * 8,
};

/* --- Exact FP64 JS reference fallback (matches release/vaektor_noalloc.cjs) --- */
function jsExpInto(inp, i, out, o) {
  const rx = inp[i], ry = inp[i + 1], rz = inp[i + 2];
  const x = inp[i + 3], y = inp[i + 4], z = inp[i + 5];
  const th = Math.hypot(Math.hypot(x, y), z);
  const s = th * th;
  let B, C, k, ch;
  if (th < 1e-4) {
    B = 0.5 - s / 24 + (s * s) / 720;
    C = 1 / 6 - s / 120 + (s * s) / 5040;
    k = 0.5 - s / 48 + (s * s) / 3840;
    ch = 1 - 0.125 * s;
  } else {
    const half = 0.5 * th;
    const sh = Math.sin(half);
    ch = Math.cos(half);
    B = (2 * sh * sh) / s;
    C = (th - 2 * sh * ch) / (s * th);
    k = sh / th;
  }
  const ax = y * rz - z * ry, ay = z * rx - x * rz, az = x * ry - y * rx;
  const bx = y * az - z * ay, by = z * ax - x * az, bz = x * ay - y * ax;
  out[o] = ch; out[o + 1] = x * k; out[o + 2] = y * k; out[o + 3] = z * k;
  out[o + 4] = rx + B * ax + C * bx;
  out[o + 5] = ry + B * ay + C * by;
  out[o + 6] = rz + B * az + C * bz;
}

function jsLogInto(inp, i, out, o) {
  const mag = Math.max(Math.abs(inp[i]), Math.abs(inp[i + 1]), Math.abs(inp[i + 2]), Math.abs(inp[i + 3]));
  if (!(mag > 0)) return -2;
  let w = inp[i] / mag, x = inp[i + 1] / mag, y = inp[i + 2] / mag, z = inp[i + 3] / mag;
  const n = Math.hypot(w, x, y, z);
  w /= n; x /= n; y /= n; z /= n;
  if (w < 0 || (w === 0 && (x < 0 || (x === 0 && (y < 0 || (y === 0 && z < 0)))))) {
    w = -w; x = -x; y = -y; z = -z;
  }
  const v = Math.hypot(Math.hypot(x, y), z);
  const th = 2 * Math.atan2(v, w);
  const s = th * th;
  const f = v < 1e-8 ? 2 : th / v;
  const px = x * f, py = y * f, pz = z * f;
  const D = th < 1e-2 ? 1 / 12 + s / 720 + (s * s) / 30240 : (1 - 0.5 * f * w) / s;
  const tx = inp[i + 4], ty = inp[i + 5], tz = inp[i + 6];
  const ax = py * tz - pz * ty, ay = pz * tx - px * tz, az = px * ty - py * tx;
  const bx = py * az - pz * ay, by = pz * ax - px * az, bz = px * ay - py * ax;
  out[o] = tx - 0.5 * ax + D * bx;
  out[o + 1] = ty - 0.5 * ay + D * by;
  out[o + 2] = tz - 0.5 * az + D * bz;
  out[o + 3] = px; out[o + 4] = py; out[o + 5] = pz;
  return 0;
}

function mul3(a, b) {
  const c = new Float64Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    let s = 0;
    for (let k = 0; k < 3; k++) s += a[3 * i + k] * b[3 * k + j];
    c[3 * i + j] = s;
  }
  return c;
}

function jacBlocks(p0, p1, p2, r0, r1, r2) {
  const th = Math.hypot(Math.hypot(p0, p1), p2), s = th * th;
  let B, c, e, d, f, g;
  if (th < 0.1) {
    const s2 = s * s, s3 = s2 * s, s4 = s2 * s2;
    B = 0.5 - s / 24 + s2 / 720 - s3 / 40320 + s4 / 3628800;
    c = 1 / 6 - s / 120 + s2 / 5040 - s3 / 362880 + s4 / 39916800;
    e = 1 / 24 - s / 720 + s2 / 40320 - s3 / 3628800 + s4 / 479001600;
    d = 1 / 24 - s / 360 + s2 / 13440 - s3 / 907200 + s4 / 95800320;
    f = 1 / 120 - s / 2520 + s2 / 120960 - s3 / 9979200 + s4 / 1245404160;
    g = 1 / 720 - s / 20160 + s2 / 1209600 - s3 / 119750400 + s4 / 17435658240;
  } else {
    const half = 0.5 * th, sh = Math.sin(half), ch = Math.cos(half);
    const cs = 1 - 2 * sh * sh, sn = 2 * sh * ch;
    B = (2 * sh * sh) / s;
    c = (th - sn) / (s * th);
    e = (s / 2 - 2 * sh * sh) / (s * s);
    d = (2 * sh * sh - 0.5 * th * sn) / (s * s);
    f = (th * cs + 2 * th - 3 * sn) / (2 * s * s * th);
    g = (s + th * sn - 8 * sh * sh) / (2 * s * s * s);
  }
  const A = [0, -p2, p1, p2, 0, -p0, -p1, p0, 0];
  const C = [0, -r2, r1, r2, 0, -r0, -r1, r0, 0];
  const dot = p0 * r0 + p1 * r1 + p2 * r2;
  const wx = -s * r0 - dot * p0, wy = -s * r1 - dot * p1, wz = -s * r2 - dot * p2;
  const H = [0, -wz, wy, wz, 0, -wx, -wy, wx, 0];
  const p = [p0, p1, p2], r = [r0, r1, r2];
  const inv = 0.5 - g * s * s, eQ = e - g * s;
  const J3 = new Float64Array(9), Q = new Float64Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const o = 3 * i + j, di = i === j ? 1 : 0, pp = p[i] * p[j], pr = p[i] * r[j] + r[i] * p[j];
    J3[o] = di + B * A[o] + c * (pp - s * di);
    Q[o] = inv * C[o] + c * (pr - 2 * dot * di) + eQ * H[o] - d * dot * A[o] - 2 * f * dot * (pp - s * di);
  }
  return { J3, Q, th, s };
}

function jsJac(inp, out) {
  const { J3, Q } = jacBlocks(inp[3], inp[4], inp[5], inp[0], inp[1], inp[2]);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    out[r * 6 + c] = J3[3 * r + c]; out[r * 6 + 3 + c] = Q[3 * r + c];
    out[(r + 3) * 6 + c] = 0; out[(r + 3) * 6 + 3 + c] = J3[3 * r + c];
  }
  return 0;
}

function jsJacInv(inp, out) {
  const { Q, th, s } = jacBlocks(inp[3], inp[4], inp[5], inp[0], inp[1], inp[2]);
  const p = [inp[3], inp[4], inp[5]], A = [0, -p[2], p[1], p[2], 0, -p[0], -p[1], p[0], 0];
  let D;
  if (th < 0.1) {
    D = 1 / 12 + s / 720 + (s * s) / 30240 + (s * s * s) / 1209600 + (s * s * s * s) / 47900160;
  } else {
    const half = 0.5 * th, sh = Math.sin(half), ch = Math.cos(half);
    if (Math.abs(sh) < 1e-12) return -2;
    D = (1 - (half * ch) / sh) / s;
  }
  const Ji = new Float64Array(9);
  for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
    const di = a === b ? 1 : 0;
    Ji[3 * a + b] = di - 0.5 * A[3 * a + b] + D * (p[a] * p[b] - s * di);
  }
  const T = mul3(mul3(Ji, Q), Ji);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    out[r * 6 + c] = Ji[3 * r + c]; out[r * 6 + 3 + c] = -T[3 * r + c];
    out[(r + 3) * 6 + c] = 0; out[(r + 3) * 6 + 3 + c] = Ji[3 * r + c];
  }
  return 0;
}

/* --- WASM bridge --- */
const vk = { isWasm: false, bytes: 0, imports: 0, ex: null, mem: null };

function vkMemF64() {
  return new Float64Array(vk.mem.buffer);
}

function vkExp(tw, pose) {
  if (vk.isWasm) {
    const f = vkMemF64();
    f.set(tw, WASM_PTR.twist / 8);
    const rc = vk.ex.vaektor_se3_exp(WASM_PTR.twist, WASM_PTR.pose);
    for (let i = 0; i < 7; i++) pose[i] = f[WASM_PTR.pose / 8 + i];
    return rc;
  }
  jsExpInto(tw, 0, pose, 0);
  return 0;
}

function vkLog(pose, tw) {
  if (vk.isWasm) {
    const f = vkMemF64();
    f.set(pose, WASM_PTR.pose / 8);
    const rc = vk.ex.vaektor_se3_log(WASM_PTR.pose, WASM_PTR.twistBack);
    for (let i = 0; i < 6; i++) tw[i] = f[WASM_PTR.twistBack / 8 + i];
    return rc;
  }
  return jsLogInto(pose, 0, tw, 0);
}

function vkExpBatch(twistsIn, posesOut, count) {
  if (vk.isWasm) {
    const f = vkMemF64();
    f.set(twistsIn.subarray(0, count * 6), WASM_PTR.batchIn / 8);
    const rc = vk.ex.vaektor_se3_exp_batch(WASM_PTR.batchIn, WASM_PTR.batchOut, count);
    posesOut.set(f.subarray(WASM_PTR.batchOut / 8, WASM_PTR.batchOut / 8 + count * 7));
    return rc;
  }
  for (let i = 0; i < count; i++) jsExpInto(twistsIn, i * 6, posesOut, i * 7);
  return 0;
}

function vkJac(tw, J, Ji) {
  if (vk.isWasm) {
    const f = vkMemF64();
    f.set(tw, WASM_PTR.twist / 8);
    const r1 = vk.ex.vaektor_se3_jacobian(WASM_PTR.twist, WASM_PTR.jac);
    const r2 = vk.ex.vaektor_se3_jacobian_inv(WASM_PTR.twist, WASM_PTR.jacInv);
    for (let i = 0; i < 36; i++) {
      J[i] = f[WASM_PTR.jac / 8 + i];
      Ji[i] = f[WASM_PTR.jacInv / 8 + i];
    }
    return { r1, r2 };
  }
  return { r1: jsJac(tw, J), r2: jsJacInv(tw, Ji) };
}

function ensureThemeAndChrome() {
  const key = 'xeno_dso_theme';
  const saved = localStorage.getItem(key);
  if (saved === 'light' || saved === 'dark') {
    document.documentElement.setAttribute('data-theme', saved);
  }
  const themeBtn = document.getElementById('themeToggle');
  if (themeBtn) {
    const sync = () => {
      const t = document.documentElement.getAttribute('data-theme') || 'dark';
      themeBtn.textContent = t === 'light' ? 'VOID' : 'PAPER';
    };
    sync();
    themeBtn.addEventListener('click', () => {
      const nxt = (document.documentElement.getAttribute('data-theme') || 'dark') === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', nxt);
      localStorage.setItem(key, nxt);
      sync();
    });
  }

  const ecoBtn = document.getElementById('ecoBtn');
  const ecoDrawer = document.getElementById('ecoDrawer');
  const ecoClose = document.getElementById('ecoClose');
  if (ecoBtn && ecoDrawer) {
    const toggle = (force) => {
      const open = typeof force === 'boolean' ? force : !ecoDrawer.classList.contains('open');
      ecoDrawer.classList.toggle('open', open);
      ecoBtn.setAttribute('aria-expanded', String(open));
    };
    ecoBtn.addEventListener('click', () => toggle());
    if (ecoClose) ecoClose.addEventListener('click', () => toggle(false));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') toggle(false);
    });
  }

  document.querySelectorAll('[data-copy]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const txt = btn.getAttribute('data-copy');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).catch(() => {});
      }
      const old = btn.textContent;
      btn.textContent = 'COPIED';
      setTimeout(() => { btn.textContent = old; }, 1100);
    });
  });

  document.querySelectorAll('[data-ctab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-ctab');
      document.querySelectorAll('[data-ctab]').forEach((b) => b.classList.toggle('active', b === btn));
      document.querySelectorAll('[data-cpane]').forEach((p) => p.classList.toggle('active', p.getAttribute('data-cpane') === id));
    });
  });
}

/* --- Twist sculptor & 6x6 Jacobian panel --- */
const PRESETS = {
  screw: [0.65, -0.35, 0.85, 0.48, 0.96, 1.15],
  small: [0.40, 0.20, -0.10, 6e-6, -5e-6, 6e-6],
  pi:    [0.35, -0.25, 0.20, Math.PI, 0.0, 0.0],
  sing:  [0.20, 0.10, 0.00, 0.0, 0.0, 2.0 * Math.PI],
  id:    [0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
};

const activeTwist = Float64Array.from(PRESETS.screw);
let activeJTab = 'J';
const jacCells = [];

function initJacobianUI(onTwistChange) {
  const jacGrid = document.getElementById('jacGrid');
  if (jacGrid) {
    for (let i = 0; i < 36; i++) {
      const c = document.createElement('div');
      c.className = 'jac-cell';
      jacGrid.appendChild(c);
      jacCells.push(c);
    }
  }
  const map = [
    ['tx', 0], ['ty', 1], ['tz', 2],
    ['rx', 3], ['ry', 4], ['rz', 5],
  ];
  map.forEach(([id, idx]) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', () => {
      activeTwist[idx] = Number(el.value);
      updateJacobianPanel();
      if (onTwistChange) onTwistChange();
    });
  });

  document.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const name = btn.getAttribute('data-preset');
      const preset = PRESETS[name];
      if (!preset) return;
      document.querySelectorAll('[data-preset]').forEach((b) => b.classList.toggle('active', b === btn));
      activeTwist.set(preset);
      map.forEach(([id, idx]) => {
        const el = document.getElementById(id);
        if (el) el.value = String(Math.max(Number(el.min), Math.min(Number(el.max), preset[idx])));
      });
      updateJacobianPanel();
      if (onTwistChange) onTwistChange();
    });
  });

  document.querySelectorAll('[data-jtab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeJTab = btn.getAttribute('data-jtab');
      document.querySelectorAll('[data-jtab]').forEach((b) => b.classList.toggle('active', b === btn));
      updateJacobianPanel();
    });
  });
}

const _jPose = new Float64Array(7);
const _jBack = new Float64Array(6);
const _jMat = new Float64Array(36);
const _jInv = new Float64Array(36);
const _jErr = new Float64Array(36);

function updateJacobianPanel() {
  const valMap = [['txv', 0], ['tyv', 1], ['tzv', 2], ['rxv', 3], ['ryv', 4], ['rzv', 5]];
  valMap.forEach(([id, idx]) => {
    const el = document.getElementById(id);
    if (!el) return;
    const v = activeTwist[idx];
    el.textContent = (Math.abs(v) < 1e-3 && v !== 0) ? v.toExponential(1) : v.toFixed(2);
  });

  vkExp(activeTwist, _jPose);
  vkLog(_jPose, _jBack);
  const { r2 } = vkJac(activeTwist, _jMat, _jInv);

  const th = Math.hypot(Math.hypot(activeTwist[3], activeTwist[4]), activeTwist[5]);
  const qnErr = Math.abs(Math.hypot(Math.hypot(_jPose[0], _jPose[1]), Math.hypot(_jPose[2], _jPose[3])) - 1);
  let rtErr = 0;
  for (let i = 0; i < 6; i++) rtErr = Math.max(rtErr, Math.abs(activeTwist[i] - _jBack[i]));

  let jErr = 0;
  if (r2 === 0) {
    for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) {
      let s = 0;
      for (let k = 0; k < 6; k++) s += _jMat[r * 6 + k] * _jInv[k * 6 + c];
      const e = Math.abs(s - (r === c ? 1 : 0));
      _jErr[r * 6 + c] = e;
      if (e > jErr) jErr = e;
    }
  }

  const branch = th < 1e-4 ? 'S1 BERNSTEIN' : (Math.abs(th - Math.PI) < 0.05 ? 'CANONICAL π' : (r2 !== 0 ? 'SINGULAR 2πk' : 'DOUBLE-ANGLE'));
  const elBranch = document.getElementById('telBranch');
  if (elBranch) elBranch.textContent = branch;
  const elRt = document.getElementById('telRt');
  if (elRt) {
    elRt.textContent = rtErr.toExponential(2);
    elRt.className = 't-v' + (th > Math.PI + 0.01 ? ' warn' : ' ok');
  }
  const elJac = document.getElementById('telJac');
  if (elJac) {
    elJac.textContent = r2 === 0 ? jErr.toExponential(2) : 'GUARD (-2)';
    elJac.className = 't-v' + (r2 !== 0 ? ' bad' : ' ok');
  }
  const elQn = document.getElementById('telQn');
  if (elQn) elQn.textContent = qnErr.toExponential(2);
  const elAlert = document.getElementById('jacAlert');
  if (elAlert) elAlert.style.display = r2 !== 0 ? 'block' : 'none';

  const hudDrift = document.getElementById('hudDrift');
  if (hudDrift) hudDrift.textContent = rtErr.toExponential(1);

  if (jacCells.length !== 36) return;
  const src = activeJTab === 'J' ? _jMat : (activeJTab === 'Ji' ? _jInv : _jErr);
  let maxAbs = 1e-12;
  for (let i = 0; i < 36; i++) maxAbs = Math.max(maxAbs, Math.abs(src[i]));

  for (let i = 0; i < 36; i++) {
    const cell = jacCells[i];
    if (r2 !== 0 && activeJTab !== 'J') {
      cell.textContent = '—';
      cell.style.background = 'rgba(255, 77, 0, 0.16)';
      cell.style.color = '#ff8533';
      continue;
    }
    const v = src[i];
    cell.textContent = activeJTab === 'Err'
      ? (v === 0 ? '0' : v.toExponential(0))
      : (Math.abs(v) < 1e-12 ? '0.00' : v.toFixed(2));
    const norm = Math.min(1, Math.abs(v) / (activeJTab === 'Err' ? Math.max(1e-14, maxAbs) : Math.max(1, maxAbs)));
    const isUpperRight = Math.floor(i / 6) < 3 && (i % 6) >= 3;
    const isZeroBlock = Math.floor(i / 6) >= 3 && (i % 6) < 3;
    if (activeJTab === 'Err') {
      cell.style.background = `rgba(0, 229, 153, ${(0.05 + norm * 0.28).toFixed(3)})`;
      cell.style.color = norm > 0.35 ? '#00e599' : '';
    } else if (isZeroBlock && Math.abs(v) < 1e-12) {
      cell.style.background = 'rgba(128,128,140,0.04)';
      cell.style.color = 'var(--text-dim)';
    } else if (isUpperRight) {
      cell.style.background = `rgba(255, 77, 0, ${(0.06 + norm * 0.42).toFixed(3)})`;
      cell.style.color = norm > 0.55 ? '#fff' : '';
    } else {
      cell.style.background = `rgba(245, 245, 242, ${(0.03 + norm * 0.18).toFixed(3)})`;
      cell.style.color = '';
    }
  }
}

/* --- Live 16,384-Pose Browser Benchmark --- */
function initBenchmark() {
  const trigger = (btn) => {
    const N = 16384;
    const status = document.getElementById('benchStatus');
    const parity = document.getElementById('benchParityPill');
    if (status) status.textContent = 'EXECUTING 16,384 POSES × 11 RUNS…';
    if (btn) btn.disabled = true;

    setTimeout(() => {
      let seed = 0x9E3779B9;
      const rng = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296 - 0.5;
      };
      const x = new Float64Array(N * 6);
      const posesJs = new Float64Array(N * 7);
      const logsJs = new Float64Array(N * 6);
      for (let i = 0; i < N; i++) {
        x[i * 6] = rng() * 4; x[i * 6 + 1] = rng() * 4; x[i * 6 + 2] = rng() * 4;
        x[i * 6 + 3] = rng() * 2.5; x[i * 6 + 4] = rng() * 2.5; x[i * 6 + 5] = rng() * 2.5;
      }

      const med = (fn) => {
        for (let w = 0; w < 5; w++) fn();
        const a = [];
        for (let r = 0; r < 11; r++) {
          const t0 = performance.now();
          fn();
          a.push(((performance.now() - t0) * 1e6) / N);
        }
        a.sort((u, v) => u - v);
        return a[5];
      };

      const jExp = med(() => { for (let i = 0; i < N; i++) jsExpInto(x, i * 6, posesJs, i * 7); });
      const jLog = med(() => { for (let i = 0; i < N; i++) jsLogInto(posesJs, i * 7, logsJs, i * 6); });

      let wExp = NaN, wLog = NaN, maxDiff = 0;
      if (vk.isWasm) {
        const memF = vkMemF64();
        memF.set(x, WASM_PTR.batchIn / 8);
        wExp = med(() => { vk.ex.vaektor_se3_exp_batch(WASM_PTR.batchIn, WASM_PTR.batchOut, N); });
        wLog = med(() => { vk.ex.vaektor_se3_log_batch(WASM_PTR.batchOut, WASM_PTR.batchLogOut, N); });
        for (let k = 0; k < N * 7; k++) {
          const d = Math.abs(posesJs[k] - memF[WASM_PTR.batchOut / 8 + k]);
          if (d > maxDiff) maxDiff = d;
        }
      }

      const maxNs = Math.max(jExp, jLog, Number.isNaN(wExp) ? 0 : wExp, Number.isNaN(wLog) ? 0 : wLog, 1);
      const setBar = (bId, vId, ns) => {
        const b = document.getElementById(bId);
        const v = document.getElementById(vId);
        if (!b || !v) return;
        if (Number.isNaN(ns)) {
          b.style.width = '0%';
          v.textContent = 'HTTP REQUIRED';
          return;
        }
        b.style.width = `${Math.max(4, Math.min(100, (ns / maxNs) * 100)).toFixed(1)}%`;
        v.textContent = `${ns.toFixed(1)} ns · ${(1000 / ns).toFixed(1)}M/s`;
      };
      setBar('barWasmExp', 'valWasmExp', wExp);
      setBar('barJsExp', 'valJsExp', jExp);
      setBar('barWasmLog', 'valWasmLog', wLog);
      setBar('barJsLog', 'valJsLog', jLog);

      if (parity) {
        parity.textContent = vk.isWasm
          ? `MAX DIFF ${maxDiff.toExponential(2)} · 0 IMPORTS`
          : 'JS FALLBACK ONLY';
      }
      if (status) status.textContent = 'COMPLETE — N=16,384, MEDIAN OF 11 RUNS (YOUR CPU).';
      if (btn) btn.disabled = false;
    }, 24);
  };

  const b1 = document.getElementById('runBenchBtn');
  if (b1) b1.addEventListener('click', () => trigger(b1));
  const heroBench = document.getElementById('heroBenchBtn');
  if (heroBench) heroBench.addEventListener('click', () => {
    const sec = document.getElementById('benchmark');
    if (sec) sec.scrollIntoView({ behavior: 'smooth' });
    setTimeout(() => trigger(b1), 280);
  });
}

/* --- Full-Viewport Real-Time Three.js r170 + WASM Game Engine Stage --- */
function init3DEngine() {
  const canvas = document.getElementById('stageCanvas');
  if (!canvas) return null;

  let renderer = null;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false });
  } catch (err) {
    return init2DFallbackStage(canvas);
  }

  const isCoarsePointer = window.matchMedia?.('(pointer: coarse)').matches;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isCoarsePointer ? 1.5 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x070709, 1);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x070709, 0.042);

  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 120);

  /* Lighting: Swiss studio titanium key + incandescent vermilion rim */
  const hemi = new THREE.HemisphereLight(0xf5f5f2, 0x101014, 0.72);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 2.35);
  key.position.set(8, 13, 7);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xff4d00, 1.85);
  rim.position.set(-9, 3.5, -8);
  scene.add(rim);
  const fill = new THREE.PointLight(0xd9e8ff, 18, 28, 2);
  fill.position.set(0, 5.5, 4);
  scene.add(fill);

  /* Custom GLSL infinite precision gallery floor grid */
  const gridGeo = new THREE.PlaneGeometry(140, 140);
  gridGeo.rotateX(-Math.PI / 2);
  const gridMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vWorld;
      uniform float uTime;
      void main() {
        vec2 g1 = abs(fract(vWorld.xz * 0.5 - 0.5) - 0.5) / fwidth(vWorld.xz * 0.5);
        float line1 = 1.0 - min(min(g1.x, g1.y), 1.0);
        vec2 g2 = abs(fract(vWorld.xz * 0.1 - 0.5) - 0.5) / fwidth(vWorld.xz * 0.1);
        float line2 = 1.0 - min(min(g2.x, g2.y), 1.0);
        float dist = length(vWorld.xz);
        float fade = exp(-dist * dist * 0.0045);
        float axisX = smoothstep(0.045, 0.0, abs(vWorld.z));
        float axisZ = smoothstep(0.045, 0.0, abs(vWorld.x));
        float pulse = 0.72 + 0.28 * sin(dist * 0.65 - uTime * 1.8);
        vec3 col = vec3(0.18, 0.18, 0.21) * line1 * 0.48
                 + vec3(0.36, 0.36, 0.40) * line2 * 0.68
                 + vec3(1.0, 0.30, 0.0) * (axisX + axisZ) * 0.65 * pulse;
        float alpha = clamp((line1 * 0.26 + line2 * 0.45 + (axisX + axisZ) * 0.55) * fade, 0.0, 0.85);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const floor = new THREE.Mesh(gridGeo, gridMat);
  floor.position.y = -2.6;
  scene.add(floor);

  /* Shared materials */
  const matTitanium = new THREE.MeshStandardMaterial({ color: 0xe6e6e1, metalness: 0.88, roughness: 0.22 });
  const matGraphite = new THREE.MeshStandardMaterial({ color: 0x1e1e26, metalness: 0.72, roughness: 0.34 });
  const matVermilion = new THREE.MeshStandardMaterial({
    color: 0xff4d00, emissive: 0xff3b00, emissiveIntensity: 0.9, metalness: 0.4, roughness: 0.25,
  });

  /* === MODE 1: 512x Instanced SE(3) Orbital Astrolabe + Gyroscopic Core === */
  const swarmGroup = new THREE.Group();
  scene.add(swarmGroup);

  const coreGroup = new THREE.Group();
  swarmGroup.add(coreGroup);
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.036, 20, 144), matTitanium);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.028, 16, 112), matGraphite);
  const ring3 = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.022, 16, 96), matVermilion);
  const coreOct = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), matTitanium);
  const coreWire = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.OctahedronGeometry(0.68, 0)),
    new THREE.LineBasicMaterial({ color: 0xff4d00, transparent: true, opacity: 0.78 }),
  );
  /* Subtle architectural equatorial horizon rings */
  const eqRingA = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.008, 8, 160), new THREE.MeshBasicMaterial({ color: 0x3b3b46, transparent: true, opacity: 0.55 }));
  eqRingA.rotation.x = Math.PI / 2;
  const eqRingB = new THREE.Mesh(new THREE.TorusGeometry(4.9, 0.007, 8, 180), new THREE.MeshBasicMaterial({ color: 0xff4d00, transparent: true, opacity: 0.25 }));
  eqRingB.rotation.x = Math.PI / 2;
  coreGroup.add(ring1, ring2, ring3, coreOct, coreWire, eqRingA, eqRingB);

  const shardGeo = new THREE.BoxGeometry(0.055, 0.055, 0.34);
  const shardMat = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, metalness: 0.84, roughness: 0.24 });
  const swarmMesh = new THREE.InstancedMesh(shardGeo, shardMat, SWARM_COUNT);
  const cWhite = new THREE.Color(0xe6e6e1);
  const cGraph = new THREE.Color(0x525260);
  const cHot = new THREE.Color(0xff4d00);
  const swarmSeeds = new Float64Array(SWARM_COUNT * 4);
  let rs = 0x51C0DE;
  const sRand = () => { rs = (Math.imul(rs, 1664525) + 1013904223) >>> 0; return rs / 4294967296; };
  for (let i = 0; i < SWARM_COUNT; i++) {
    /* Distribute across a wide 3D tilted galactic torus/band (not a column!) */
    const angle = ((i * 2.399963229728653) % (Math.PI * 2));
    const band = Math.pow(sRand(), 0.65);
    const orbitR = 2.15 + band * 3.85;
    const tilt = (sRand() - 0.5) * 1.45;
    const speed = 0.22 + sRand() * 0.55;
    swarmSeeds[i * 4] = orbitR;
    swarmSeeds[i * 4 + 1] = angle;
    swarmSeeds[i * 4 + 2] = tilt;
    swarmSeeds[i * 4 + 3] = speed;
    swarmMesh.setColorAt(i, i % 11 === 0 ? cHot : (i % 3 === 0 ? cGraph : cWhite));
  }
  if (swarmMesh.instanceColor) swarmMesh.instanceColor.needsUpdate = true;
  swarmGroup.add(swarmMesh);

  /* Ambient deep-space precision dust field */
  const dustCount = 240;
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const r = 6 + sRand() * 14;
    const a = sRand() * Math.PI * 2;
    dustPos[i * 3] = Math.cos(a) * r;
    dustPos[i * 3 + 1] = (sRand() - 0.5) * 7.5;
    dustPos[i * 3 + 2] = Math.sin(a) * r;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({ color: 0x8a8a93, size: 0.04, transparent: true, opacity: 0.45 });
  scene.add(new THREE.Points(dustGeo, dustMat));

  const swarmTwists = new Float64Array(SWARM_COUNT * 6);
  const swarmPoses = new Float64Array(SWARM_COUNT * 7);

  /* Live geodesic screw curve driven by activeTwist (synced to Jacobian panel!) */
  const helixPts = new Float32Array(65 * 3);
  const helixGeo = new THREE.BufferGeometry();
  helixGeo.setAttribute('position', new THREE.BufferAttribute(helixPts, 3));
  const helixLine = new THREE.Line(helixGeo, new THREE.LineBasicMaterial({ color: 0xff4d00 }));
  scene.add(helixLine);

  const _stepTw = new Float64Array(6);
  const _stepP = new Float64Array(7);
  function rebuildHelix() {
    for (let s = 0; s <= 64; s++) {
      const t = (s / 64) * 2.2;
      for (let d = 0; d < 6; d++) _stepTw[d] = activeTwist[d] * t;
      vkExp(_stepTw, _stepP);
      helixPts[s * 3] = _stepP[4] * 1.45;
      helixPts[s * 3 + 1] = _stepP[5] * 1.45;
      helixPts[s * 3 + 2] = _stepP[6] * 1.45;
    }
    helixGeo.attributes.position.needsUpdate = true;
  }

  /* === MODE 2: 12-DOF Kinematic Spine === */
  const chainGroup = new THREE.Group();
  chainGroup.visible = false;
  scene.add(chainGroup);
  const linkMeshes = [];
  const segGeo = new THREE.BoxGeometry(0.24, 0.24, 0.62);
  const jointGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.30, 20);
  jointGeo.rotateZ(Math.PI / 2);
  for (let i = 0; i < CHAIN_LINKS; i++) {
    const g = new THREE.Group();
    const beam = new THREE.Mesh(segGeo, i % 2 === 0 ? matTitanium : matGraphite);
    beam.position.z = 0.31;
    const joint = new THREE.Mesh(jointGeo, i === CHAIN_LINKS - 1 ? matVermilion : matGraphite);
    g.add(beam, joint);
    chainGroup.add(g);
    linkMeshes.push(g);
  }
  const tipPts = new Float32Array(120 * 3);
  const tipGeo = new THREE.BufferGeometry();
  tipGeo.setAttribute('position', new THREE.BufferAttribute(tipPts, 3));
  const tipLine = new THREE.Line(tipGeo, new THREE.LineBasicMaterial({ color: 0xff4d00 }));
  chainGroup.add(tipLine);
  let tipHead = 0;

  /* === MODE 3: S2 3D Spatial AABB + S³ Super-Page Pruner === */
  const s2Group = new THREE.Group();
  s2Group.visible = false;
  scene.add(s2Group);

  const s2Poses = new Float64Array(S2_TOTAL * 7);
  const s2Pages = [];
  const s2Mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 0.08, 0.08), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.5 }), S2_TOTAL);
  s2Group.add(s2Mesh);

  let s2Seed = 42;
  const r2 = () => { s2Seed = (Math.imul(s2Seed, 1664525) + 1013904223) >>> 0; return s2Seed / 4294967296; };
  const dummy = new THREE.Object3D();
  const s2Boxes = [];
  const _twTmp = new Float64Array(6);
  const _pTmp = new Float64Array(7);

  for (let p = 0; p < S2_CLUSTERS; p++) {
    const cx = ((p % 4) - 1.5) * 2.55;
    const cy = ((Math.floor(p / 4) % 2) - 0.5) * 2.35;
    const cz = (Math.floor(p / 8) - 1.5) * 2.55;
    let minX = 1e9, minY = 1e9, minZ = 1e9, maxX = -1e9, maxY = -1e9, maxZ = -1e9;
    const start = p * S2_PER_CLUSTER;
    for (let i = 0; i < S2_PER_CLUSTER; i++) {
      const idx = start + i;
      _twTmp[0] = cx + (r2() - 0.5) * 0.9;
      _twTmp[1] = cy + (r2() - 0.5) * 0.9;
      _twTmp[2] = cz + (r2() - 0.5) * 0.9;
      _twTmp[3] = (r2() - 0.5) * 0.4;
      _twTmp[4] = (r2() - 0.5) * 0.4;
      _twTmp[5] = (r2() - 0.5) * 0.4;
      jsExpInto(_twTmp, 0, _pTmp, 0);
      s2Poses.set(_pTmp, idx * 7);
      minX = Math.min(minX, _pTmp[4]); maxX = Math.max(maxX, _pTmp[4]);
      minY = Math.min(minY, _pTmp[5]); maxY = Math.max(maxY, _pTmp[5]);
      minZ = Math.min(minZ, _pTmp[6]); maxZ = Math.max(maxZ, _pTmp[6]);
      dummy.position.set(_pTmp[4], _pTmp[5], _pTmp[6]);
      dummy.quaternion.set(_pTmp[1], _pTmp[2], _pTmp[3], _pTmp[0]);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      s2Mesh.setMatrixAt(idx, dummy.matrix);
      s2Mesh.setColorAt(idx, cGraph);
    }
    const sx = maxX - minX + 0.14, sy = maxY - minY + 0.14, sz = maxZ - minZ + 0.14;
    const boxGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(sx, sy, sz));
    const boxMat = new THREE.LineBasicMaterial({ color: 0x3f3f4a, transparent: true, opacity: 0.45 });
    const boxLine = new THREE.LineSegments(boxGeo, boxMat);
    boxLine.position.set((minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5);
    s2Group.add(boxLine);
    s2Boxes.push(boxLine);
    s2Pages.push({ start, end: start + S2_PER_CLUSTER, minX, minY, minZ, maxX, maxY, maxZ });
  }
  s2Mesh.instanceMatrix.needsUpdate = true;

  const queryOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), matVermilion);
  s2Group.add(queryOrb);
  const lockPts = new Float32Array(6);
  const lockGeo = new THREE.BufferGeometry();
  lockGeo.setAttribute('position', new THREE.BufferAttribute(lockPts, 3));
  const lockLine = new THREE.Line(lockGeo, new THREE.LineBasicMaterial({ color: 0x00e599 }));
  s2Group.add(lockLine);

  /* === MODE 4: Singularity Armor (θ = π canonical & θ = 2π guard) === */
  const singGroup = new THREE.Group();
  singGroup.visible = false;
  scene.add(singGroup);
  const singFrame = new THREE.Group();
  const sArmX = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 0.08), matVermilion); sArmX.position.x = 1.1;
  const sArmY = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.2, 0.08), matTitanium); sArmY.position.y = 1.1;
  const sArmZ = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 2.2), matGraphite); sArmZ.position.z = 1.1;
  const sCage = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.4, 1.4, 1.4)), new THREE.LineBasicMaterial({ color: 0xf5f5f2, transparent: true, opacity: 0.45 }));
  singFrame.add(sArmX, sArmY, sArmZ, sCage);
  const piGate = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.018, 12, 128), new THREE.MeshBasicMaterial({ color: 0x00e599, transparent: true, opacity: 0.5 }));
  const twoPiGate = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.022, 12, 128), new THREE.MeshBasicMaterial({ color: 0xff4d00, transparent: true, opacity: 0.55 }));
  twoPiGate.rotation.y = Math.PI / 2;
  singGroup.add(singFrame, piGate, twoPiGate);

  /* --- Camera orbit (drag-only; never hijacks vertical scroll) --- */
  let mode = 'swarm';
  let yaw = 0.62, pitch = 0.34, radius = 9.6;
  let tYaw = yaw, tPitch = pitch, dragging = false, lx = 0, ly = 0;

  canvas.addEventListener('pointerdown', (e) => {
    dragging = true; lx = e.clientX; ly = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    tYaw -= (e.clientX - lx) * 0.0065;
    tPitch = Math.max(-0.95, Math.min(1.15, tPitch + (e.clientY - ly) * 0.0055));
    lx = e.clientX; ly = e.clientY;
  });
  canvas.addEventListener('pointerup', () => { dragging = false; });

  document.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      mode = btn.getAttribute('data-mode');
      document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('active', b === btn));
      swarmGroup.visible = mode === 'swarm';
      helixLine.visible = mode === 'swarm' || mode === 'singularity';
      chainGroup.visible = mode === 'chain';
      s2Group.visible = mode === 's2';
      singGroup.visible = mode === 'singularity';
      radius = mode === 's2' ? 11.4 : (mode === 'chain' ? 8.6 : 9.6);
    });
  });

  function resize() {
    const w = Math.max(300, canvas.clientWidth || window.innerWidth);
    const h = Math.max(300, canvas.clientHeight || window.innerHeight);
    const aspect = w / h;
    camera.aspect = aspect;
    camera.fov = aspect < 1.0
      ? Math.min(68, (2 * Math.atan(Math.tan((42 * Math.PI) / 360) / Math.max(0.56, aspect * 0.96)) * 180) / Math.PI)
      : 42;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 120));
  resize();
  rebuildHelix();

  /* --- Render loop + live silicon telemetry --- */
  const hudUs = document.getElementById('hudUs');
  const hudFps = document.getElementById('hudFps');
  const hudS2 = document.getElementById('hudS2');
  const hudLabel = document.getElementById('hudModeLabel');

  const matTmp = new THREE.Matrix4();
  const qTmp = new THREE.Quaternion();
  const posTmp = new THREE.Vector3();
  const scaleTmp = new THREE.Vector3(1, 1, 1);
  const cDim = new THREE.Color(0x282832);
  const cMint = new THREE.Color(0x00e599);
  const accPos = new THREE.Vector3();
  const accQ = new THREE.Quaternion();
  const stepQ = new THREE.Quaternion();
  const stepP = new THREE.Vector3();

  let fpsFrames = 0, fpsLast = performance.now();
  const tStart = performance.now();

  function frame() {
    if (document.hidden) {
      fpsLast = performance.now();
      requestAnimationFrame(frame);
      return;
    }
    const now = performance.now();
    const t = (now - tStart) * 0.001;
    gridMat.uniforms.uTime.value = t;

    if (!dragging) tYaw += 0.0019;
    yaw += (tYaw - yaw) * 0.08;
    pitch += (tPitch - pitch) * 0.08;
    camera.position.set(
      Math.sin(yaw) * Math.cos(pitch) * radius,
      Math.sin(pitch) * radius + 0.65,
      Math.cos(yaw) * Math.cos(pitch) * radius,
    );
    camera.lookAt(0, 0.05, 0);

    let wasmUs = 0;

    if (mode === 'swarm') {
      ring1.rotation.set(t * 0.28, t * 0.18, 0.22);
      ring2.rotation.set(-t * 0.24, t * 0.36, -0.34);
      ring3.rotation.set(t * 0.45, -t * 0.28, 0.48);
      coreOct.rotation.set(t * 0.4, t * 0.6, 0);
      coreWire.rotation.copy(coreOct.rotation);

      for (let i = 0; i < SWARM_COUNT; i++) {
        const orbitR = swarmSeeds[i * 4];
        const ang = swarmSeeds[i * 4 + 1] + t * 0.18 * swarmSeeds[i * 4 + 3];
        const tilt = swarmSeeds[i * 4 + 2] + Math.sin(ang * 2.0 + t * 0.45) * 0.28;
        const o = i * 6;
        /* Keep local twist rotation bounded in [-1.2, 1.2] rad so V_l(phi)*rho preserves wide orbital radius */
        swarmTwists[o] = Math.cos(ang) * orbitR;
        swarmTwists[o + 1] = Math.sin(tilt) * (0.45 + 0.18 * orbitR);
        swarmTwists[o + 2] = Math.sin(ang) * orbitR;
        swarmTwists[o + 3] = Math.sin(ang + t * 0.4) * 0.55;
        swarmTwists[o + 4] = Math.cos(t * 0.35 + i * 0.05) * 0.65;
        swarmTwists[o + 5] = Math.cos(ang) * 0.45;
      }

      const w0 = performance.now();
      vkExpBatch(swarmTwists, swarmPoses, SWARM_COUNT);
      wasmUs = (performance.now() - w0) * 1000;

      for (let i = 0; i < SWARM_COUNT; i++) {
        const p = i * 7;
        posTmp.set(swarmPoses[p + 4], swarmPoses[p + 5], swarmPoses[p + 6]);
        qTmp.set(swarmPoses[p + 1], swarmPoses[p + 2], swarmPoses[p + 3], swarmPoses[p]);
        const s = i % 11 === 0 ? 1.55 : (i % 5 === 0 ? 1.2 : 0.92);
        scaleTmp.set(s, s, s);
        matTmp.compose(posTmp, qTmp, scaleTmp);
        swarmMesh.setMatrixAt(i, matTmp);
      }
      swarmMesh.instanceMatrix.needsUpdate = true;
      if (hudLabel) hudLabel.textContent = 'MODE 01 · 512× WASM BATCH';
      if (hudS2) hudS2.textContent = '96.9%';
    } else if (mode === 'chain') {
      accPos.set(0, -1.6, 0);
      accQ.identity();
      const w0 = performance.now();
      for (let i = 0; i < CHAIN_LINKS; i++) {
        _twTmp[0] = 0; _twTmp[1] = 0.02; _twTmp[2] = 0.52;
        _twTmp[3] = Math.sin(t * 0.9 + i * 0.38) * 0.32;
        _twTmp[4] = Math.cos(t * 0.65 + i * 0.25) * 0.28;
        _twTmp[5] = Math.sin(t * 0.45 + i * 0.5) * 0.16;
        vkExp(_twTmp, _pTmp);
        linkMeshes[i].position.copy(accPos);
        linkMeshes[i].quaternion.copy(accQ);
        stepP.set(_pTmp[4], _pTmp[5], _pTmp[6]).applyQuaternion(accQ);
        stepQ.set(_pTmp[1], _pTmp[2], _pTmp[3], _pTmp[0]);
        accPos.add(stepP);
        accQ.multiply(stepQ);
      }
      wasmUs = (performance.now() - w0) * 1000;
      tipPts[tipHead * 3] = accPos.x;
      tipPts[tipHead * 3 + 1] = accPos.y;
      tipPts[tipHead * 3 + 2] = accPos.z;
      tipHead = (tipHead + 1) % 120;
      tipGeo.attributes.position.needsUpdate = true;
      if (hudLabel) hudLabel.textContent = 'MODE 02 · 12-DOF CHAIN';
    } else if (mode === 's2') {
      const qx = Math.sin(t * 0.55) * 3.4;
      const qy = Math.sin(t * 0.85) * 1.4;
      const qz = Math.cos(t * 0.45) * 3.4;
      queryOrb.position.set(qx, qy, qz);
      const w0 = performance.now();
      const scored = s2Pages.map((pg, idx) => {
        const dx = qx < pg.minX ? pg.minX - qx : (qx > pg.maxX ? qx - pg.maxX : 0);
        const dy = qy < pg.minY ? pg.minY - qy : (qy > pg.maxY ? qy - pg.maxY : 0);
        const dz = qz < pg.minZ ? pg.minZ - qz : (qz > pg.maxZ ? qz - pg.maxZ : 0);
        return { pg, idx, lb: Math.hypot(dx, dy, dz) };
      }).sort((a, b) => a.lb - b.lb);

      let bestDist = Infinity, bestIdx = 0, pruned = 0;
      const visited = new Uint8Array(S2_CLUSTERS);
      for (let s = 0; s < scored.length; s++) {
        const it = scored[s];
        if (it.lb > bestDist) { pruned++; continue; }
        visited[it.idx] = 1;
        for (let k = it.pg.start; k < it.pg.end; k++) {
          const d = Math.hypot(s2Poses[k * 7 + 4] - qx, s2Poses[k * 7 + 5] - qy, s2Poses[k * 7 + 6] - qz);
          if (d < bestDist) { bestDist = d; bestIdx = k; }
        }
      }
      wasmUs = (performance.now() - w0) * 1000;
      for (let p = 0; p < S2_CLUSTERS; p++) {
        s2Boxes[p].material.color.setHex(visited[p] ? 0xff4d00 : 0x2d2d37);
        s2Boxes[p].material.opacity = visited[p] ? 0.92 : 0.28;
        const start = p * S2_PER_CLUSTER;
        for (let i = 0; i < S2_PER_CLUSTER; i++) {
          s2Mesh.setColorAt(start + i, (start + i) === bestIdx ? cMint : (visited[p] ? cHot : cDim));
        }
      }
      if (s2Mesh.instanceColor) s2Mesh.instanceColor.needsUpdate = true;
      lockPts[0] = qx; lockPts[1] = qy; lockPts[2] = qz;
      lockPts[3] = s2Poses[bestIdx * 7 + 4];
      lockPts[4] = s2Poses[bestIdx * 7 + 5];
      lockPts[5] = s2Poses[bestIdx * 7 + 6];
      lockGeo.attributes.position.needsUpdate = true;
      if (hudS2) hudS2.textContent = `${((pruned / S2_CLUSTERS) * 100).toFixed(1)}%`;
      if (hudLabel) hudLabel.textContent = `MODE 03 · S2 PRUNED ${pruned}/${S2_CLUSTERS}`;
    } else if (mode === 'singularity') {
      const ang = (t * 0.65) % (2.05 * Math.PI);
      _twTmp[0] = Math.sin(t * 0.5) * 0.6;
      _twTmp[1] = Math.cos(t * 0.4) * 0.4;
      _twTmp[2] = 0;
      _twTmp[3] = ang * 0.7071; _twTmp[4] = ang * 0.7071; _twTmp[5] = 0;
      const w0 = performance.now();
      vkExp(_twTmp, _pTmp);
      vkLog(_pTmp, _jBack);
      wasmUs = (performance.now() - w0) * 1000;
      singFrame.position.set(_pTmp[4], _pTmp[5], _pTmp[6]);
      singFrame.quaternion.set(_pTmp[1], _pTmp[2], _pTmp[3], _pTmp[0]);
      if (hudLabel) hudLabel.textContent = `MODE 04 · θ=${ang.toFixed(2)} RAD`;
    }

    renderer.render(scene, camera);

    fpsFrames++;
    if (now - fpsLast >= 350) {
      const fps = Math.round((fpsFrames * 1000) / (now - fpsLast));
      if (hudFps) hudFps.textContent = `${fps}`;
      if (hudUs) hudUs.textContent = wasmUs >= 1 ? `${wasmUs.toFixed(0)} µs` : (mode === 'swarm' ? '< 100 µs' : '< 50 µs');
      fpsFrames = 0;
      fpsLast = now;
    }
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
  return { rebuildHelix };
}

/* Crisp 2D fallback ONLY if WebGL context cannot be created (e.g. restricted GPU driver) */
function init2DFallbackStage(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return { rebuildHelix() {} };
  const hudLabel = document.getElementById('hudModeLabel');
  if (hudLabel) hudLabel.textContent = '2D FALLBACK STAGE';
  const resize = () => {
    canvas.width = Math.max(600, canvas.clientWidth || 1280);
    canvas.height = Math.max(400, canvas.clientHeight || 720);
  };
  window.addEventListener('resize', resize);
  resize();
  const tw = new Float64Array(6), p = new Float64Array(7);
  const draw = (ms) => {
    if (document.hidden) { requestAnimationFrame(draw); return; }
    const t = ms * 0.001, W = canvas.width, H = canvas.height;
    ctx.fillStyle = '#070709';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,77,0,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let s = 0; s <= 90; s++) {
      const frac = s / 90;
      tw[0] = activeTwist[0] * frac * 2; tw[1] = activeTwist[1] * frac * 2; tw[2] = activeTwist[2] * frac * 2;
      tw[3] = activeTwist[3] * frac * 3 + t * 0.25; tw[4] = activeTwist[4] * frac * 3; tw[5] = activeTwist[5] * frac * 3;
      vkExp(tw, p);
      const sx = W * 0.55 + p[4] * 110;
      const sy = H * 0.48 - p[5] * 110;
      if (s === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
  return { rebuildHelix() {} };
}

/* --- Boot --- */
async function boot() {
  ensureThemeAndChrome();
  const stage = init3DEngine();
  initJacobianUI(() => {
    if (stage && stage.rebuildHelix) stage.rebuildHelix();
  });
  initBenchmark();
  updateJacobianPanel();

  const badge = document.getElementById('wasmBadge');
  try {
    const res = await fetch('./vaektor.wasm', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bytes = await res.arrayBuffer();
    const mod = await WebAssembly.compile(bytes);
    const imports = WebAssembly.Module.imports(mod).length;
    if (imports !== 0) throw new Error(`Expected 0 imports, got ${imports}`);
    const inst = await WebAssembly.instantiate(mod, {});
    vk.isWasm = true;
    vk.bytes = bytes.byteLength;
    vk.imports = imports;
    vk.ex = inst.exports;
    vk.mem = inst.exports.memory;
    if (badge) {
      badge.textContent = `WASM32 · ${vk.bytes.toLocaleString('en-US')} B · 0 IMPORTS`;
      badge.classList.add('live');
    }
    updateJacobianPanel();
    if (stage && stage.rebuildHelix) stage.rebuildHelix();
  } catch (err) {
    vk.isWasm = false;
    if (badge) badge.textContent = 'JS FP64 FALLBACK';
    updateJacobianPanel();
  }
}

boot();
