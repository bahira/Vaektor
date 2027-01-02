// VÆKTOR Craft Simulation Kernels — zero-dependency isomorphic ESM.
// Zero `node:` imports, zero `../release/` imports, zero external deps or CDN URLs.
// Provides:
//   - O(N) counting-sort 3D/2D Boids (Uint32Array, zero Uint16 wrap, zero row-wrap leak)
//   - CFL-clamped 2D Wave Equation heightfield (matches xl/vaektor_craft_sim.xl)
//   - Gray-Scott 9-point isotropic reaction-diffusion
//   - Chladni square & circular Bessel/Ritz standing-wave grain solver
//   - D2Q9 Lattice Boltzmann 2D with Smagorinsky eddy viscosity
//   - Divergence-free 2D curl noise
//   - Binary min-heap Dijkstra grid pathfinder
//   - Float64 log10 anchor-relative multiscale zoom (1e-15 m .. 1e21 m)
//   - Optional freestanding 0-import XL WASM32 SIMD128 loader + JS fallback

const PI = Math.PI;
const TWO_PI = Math.PI * 2;
const HALF_PI = Math.PI * 0.5;
const INV_2PI = 1 / TWO_PI;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function mulberry32(seed = 42) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function polySin(x) {
  const k = Math.floor(x * INV_2PI + 0.5);
  let r = x - k * TWO_PI;
  if (r > HALF_PI) r = PI - r;
  else if (r < -HALF_PI) r = -PI - r;
  const r2 = r * r;
  return r * (1.0 + r2 * (-0.16666667 + r2 * (0.0083333315 - r2 * 0.0001984090)));
}

// ---------------------------------------------------------------------------
// 1. O(N) Spatial Counting-Sort Boids (3D / 2D, Uint32Array)
// ---------------------------------------------------------------------------
export function createBoidsState(
  count = 256,
  { width = 10, height = 6, depth = 10, cellSize = 1.25, seed = 42 } = {},
) {
  const n = Math.max(1, Math.floor(Number(count) || 256));
  const w = Math.max(0.5, Number.isFinite(width) ? width : 10);
  const h = Math.max(0.5, Number.isFinite(height) ? height : 6);
  const is2D = !Number.isFinite(depth) || depth <= 0;
  const d = is2D ? 0 : Math.max(0.5, depth);
  const cs = Math.max(0.25, Number.isFinite(cellSize) ? cellSize : 1.25);

  const gx = Math.max(1, Math.ceil(w / cs));
  const gy = Math.max(1, Math.ceil(h / cs));
  const gz = is2D ? 1 : Math.max(1, Math.ceil(d / cs));
  const numCells = gx * gy * gz;

  const px = new Float32Array(n);
  const py = new Float32Array(n);
  const pz = new Float32Array(n);
  const vx = new Float32Array(n);
  const vy = new Float32Array(n);
  const vz = new Float32Array(n);
  const ax = new Float32Array(n);
  const ay = new Float32Array(n);
  const az = new Float32Array(n);

  const rng = mulberry32(seed);
  for (let i = 0; i < n; i++) {
    px[i] = rng() * w;
    py[i] = rng() * h;
    pz[i] = is2D ? 0 : rng() * d;
    const ang = rng() * TWO_PI;
    const spd = 1.2 + rng() * 1.4;
    vx[i] = Math.cos(ang) * spd;
    vy[i] = (rng() * 2 - 1) * spd * (is2D ? 0.9 : 0.45);
    vz[i] = is2D ? 0 : Math.sin(ang) * spd;
  }

  return {
    count: n,
    width: w,
    height: h,
    depth: d,
    is2D,
    cellSize: cs,
    gx,
    gy,
    gz,
    numCells,
    px,
    py,
    pz,
    vx,
    vy,
    vz,
    ax,
    ay,
    az,
    // Strictly Uint32Array so >65535 agents or cells never wrap.
    cellCounts: new Uint32Array(numCells),
    cellOffsets: new Uint32Array(numCells + 1),
    cellCursor: new Uint32Array(numCells),
    sortedIndices: new Uint32Array(n),
    agentCell: new Uint32Array(n),
  };
}

export function stepBoids(state, dt = 0.016, opts = {}) {
  const safeDt = Number.isFinite(dt) ? clamp(dt, 0, 0.05) : 0.016;
  const n = state.count;
  const { width, height, depth, is2D, cellSize, gx, gy, gz, numCells } = state;
  const { px, py, pz, vx, vy, vz, ax, ay, az } = state;
  const { cellCounts, cellOffsets, cellCursor, sortedIndices, agentCell } = state;

  const invCell = 1 / cellSize;
  const perception = Math.max(0.1, opts.perception ?? cellSize * 0.95);
  const perc2 = perception * perception;
  const sepDist = Math.max(0.05, opts.separationDist ?? perception * 0.45);
  const sep2 = sepDist * sepDist;
  const wCoh = opts.cohesion ?? 0.9;
  const wAli = opts.alignment ?? 1.1;
  const wSep = opts.separation ?? 1.85;
  const wBounds = opts.boundsWeight ?? 2.6;
  const wTarget = opts.targetWeight ?? 0.0;
  const target = opts.target || null;
  const maxSpeed = Math.max(0.2, opts.maxSpeed ?? 4.2);
  const minSpeed = Math.max(0.0, Math.min(maxSpeed, opts.minSpeed ?? 0.7));
  const maxForce = Math.max(0.5, opts.maxForce ?? 9.0);
  const margin = Math.max(0.2, Math.min(Math.min(width, height) * 0.35, opts.margin ?? 0.9));

  // Pass 1: counting sort histogram
  cellCounts.fill(0);
  const gyStride = gx;
  const gzStride = gx * gy;
  for (let i = 0; i < n; i++) {
    const cx = clamp(Math.floor(px[i] * invCell), 0, gx - 1);
    const cy = clamp(Math.floor(py[i] * invCell), 0, gy - 1);
    const cz = is2D ? 0 : clamp(Math.floor(pz[i] * invCell), 0, gz - 1);
    const cid = cz * gzStride + cy * gyStride + cx;
    agentCell[i] = cid;
    cellCounts[cid] += 1;
  }

  // Pass 2: prefix sum
  let offset = 0;
  for (let c = 0; c < numCells; c++) {
    cellOffsets[c] = offset;
    cellCursor[c] = offset;
    offset += cellCounts[c];
  }
  cellOffsets[numCells] = offset;

  // Pass 3: scatter agent indices
  for (let i = 0; i < n; i++) {
    const cid = agentCell[i];
    const dst = cellCursor[cid];
    sortedIndices[dst] = i;
    cellCursor[cid] = dst + 1;
  }

  // Pass 4: neighbor query with explicit grid boundary checks (NO row-wrap leak)
  for (let i = 0; i < n; i++) {
    const ix = px[i];
    const iy = py[i];
    const iz = pz[i];
    const ivx = vx[i];
    const ivy = vy[i];
    const ivz = vz[i];

    const cx = clamp(Math.floor(ix * invCell), 0, gx - 1);
    const cy = clamp(Math.floor(iy * invCell), 0, gy - 1);
    const cz = is2D ? 0 : clamp(Math.floor(iz * invCell), 0, gz - 1);

    const z0 = is2D ? 0 : Math.max(0, cz - 1);
    const z1 = is2D ? 0 : Math.min(gz - 1, cz + 1);
    const y0 = Math.max(0, cy - 1);
    const y1 = Math.min(gy - 1, cy + 1);
    const x0 = Math.max(0, cx - 1);
    const x1 = Math.min(gx - 1, cx + 1);

    let cohX = 0, cohY = 0, cohZ = 0;
    let aliX = 0, aliY = 0, aliZ = 0;
    let sepX = 0, sepY = 0, sepZ = 0;
    let neighbors = 0;

    for (let nz = z0; nz <= z1; nz++) {
      const zOff = nz * gzStride;
      for (let ny = y0; ny <= y1; ny++) {
        const yOff = zOff + ny * gyStride;
        for (let nx = x0; nx <= x1; nx++) {
          const cid = yOff + nx;
          const start = cellOffsets[cid];
          const end = cellOffsets[cid + 1];
          for (let s = start; s < end; s++) {
            const j = sortedIndices[s];
            if (j === i) continue;
            const dx = px[j] - ix;
            const dy = py[j] - iy;
            const dz = is2D ? 0 : (pz[j] - iz);
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 >= perc2 || d2 < 1e-10) continue;
            neighbors += 1;
            cohX += px[j];
            cohY += py[j];
            cohZ += pz[j];
            aliX += vx[j];
            aliY += vy[j];
            aliZ += vz[j];
            if (d2 < sep2) {
              const invD = 1 / Math.sqrt(d2);
              const w = invD / Math.max(0.05, Math.sqrt(d2));
              sepX -= dx * w;
              sepY -= dy * w;
              sepZ -= dz * w;
            }
          }
        }
      }
    }

    let fx = 0, fy = 0, fz = 0;
    if (neighbors > 0) {
      const invN = 1 / neighbors;
      // Cohesion toward neighbor centroid
      let cxv = cohX * invN - ix;
      let cyv = cohY * invN - iy;
      let czv = is2D ? 0 : (cohZ * invN - iz);
      const cl = Math.hypot(cxv, cyv, czv);
      if (cl > 1e-6) {
        const s = maxSpeed / cl;
        fx += (cxv * s - ivx) * wCoh;
        fy += (cyv * s - ivy) * wCoh;
        fz += (czv * s - ivz) * wCoh;
      }
      // Alignment
      const al = Math.hypot(aliX, aliY, aliZ);
      if (al > 1e-6) {
        const s = maxSpeed / al;
        fx += (aliX * s - ivx) * wAli;
        fy += (aliY * s - ivy) * wAli;
        fz += (aliZ * s - ivz) * wAli;
      }
      // Separation
      const sl = Math.hypot(sepX, sepY, sepZ);
      if (sl > 1e-6) {
        const s = maxSpeed / sl;
        fx += (sepX * s - ivx) * wSep;
        fy += (sepY * s - ivy) * wSep;
        fz += (sepZ * s - ivz) * wSep;
      }
    }

    // Soft bounds steering
    if (ix < margin) fx += ((margin - ix) / margin) * maxForce * wBounds * 0.4;
    else if (ix > width - margin) fx -= ((ix - (width - margin)) / margin) * maxForce * wBounds * 0.4;
    if (iy < margin) fy += ((margin - iy) / margin) * maxForce * wBounds * 0.4;
    else if (iy > height - margin) fy -= ((iy - (height - margin)) / margin) * maxForce * wBounds * 0.4;
    if (!is2D) {
      if (iz < margin) fz += ((margin - iz) / margin) * maxForce * wBounds * 0.4;
      else if (iz > depth - margin) fz -= ((iz - (depth - margin)) / margin) * maxForce * wBounds * 0.4;
    }

    // Optional target attraction
    if (target && wTarget > 0) {
      const tdx = (Number(target[0]) || 0) - ix;
      const tdy = (Number(target[1]) || 0) - iy;
      const tdz = is2D ? 0 : ((Number(target[2]) || 0) - iz);
      const tl = Math.hypot(tdx, tdy, tdz);
      if (tl > 1e-6) {
        fx += (tdx / tl) * maxSpeed * wTarget;
        fy += (tdy / tl) * maxSpeed * wTarget;
        fz += (tdz / tl) * maxSpeed * wTarget;
      }
    }

    const fl = Math.hypot(fx, fy, fz);
    if (fl > maxForce && fl > 1e-6) {
      const s = maxForce / fl;
      fx *= s;
      fy *= s;
      fz *= s;
    }

    ax[i] = Number.isFinite(fx) ? fx : 0;
    ay[i] = Number.isFinite(fy) ? fy : 0;
    az[i] = is2D ? 0 : (Number.isFinite(fz) ? fz : 0);
  }

  // Pass 5: integrate with NaN-guarded speed clamping
  for (let i = 0; i < n; i++) {
    let nvx = vx[i] + ax[i] * safeDt;
    let nvy = vy[i] + ay[i] * safeDt;
    let nvz = is2D ? 0 : (vz[i] + az[i] * safeDt);
    const spd = Math.hypot(nvx, nvy, nvz);
    if (!Number.isFinite(spd) || spd < 1e-6) {
      nvx = minSpeed;
      nvy = 0;
      nvz = 0;
    } else if (spd > maxSpeed) {
      const s = maxSpeed / spd;
      nvx *= s;
      nvy *= s;
      nvz *= s;
    } else if (spd < minSpeed) {
      const s = minSpeed / spd;
      nvx *= s;
      nvy *= s;
      nvz *= s;
    }

    let npx = px[i] + nvx * safeDt;
    let npy = py[i] + nvy * safeDt;
    let npz = is2D ? 0 : (pz[i] + nvz * safeDt);

    if (npx < 0) { npx = 0; nvx = Math.abs(nvx); }
    else if (npx > width) { npx = width; nvx = -Math.abs(nvx); }
    if (npy < 0) { npy = 0; nvy = Math.abs(nvy); }
    else if (npy > height) { npy = height; nvy = -Math.abs(nvy); }
    if (!is2D) {
      if (npz < 0) { npz = 0; nvz = Math.abs(nvz); }
      else if (npz > depth) { npz = depth; nvz = -Math.abs(nvz); }
    }

    px[i] = npx;
    py[i] = npy;
    pz[i] = npz;
    vx[i] = nvx;
    vy[i] = nvy;
    vz[i] = nvz;
  }

  return state;
}

// ---------------------------------------------------------------------------
// 2. CFL-Clamped 2D Wave Equation Heightfield
// ---------------------------------------------------------------------------
export function createWaveField(width = 64, height = 64) {
  const w = Math.max(4, Math.floor(Number(width) || 64));
  const h = Math.max(4, Math.floor(Number(height) || 64));
  const total = w * h;
  return {
    width: w,
    height: h,
    prev: new Float32Array(total),
    curr: new Float32Array(total),
    next: new Float32Array(total),
    time: 0,
  };
}

export function splatWaveImpulse(field, u = 0.5, v = 0.5, radius = 0.06, strength = 0.5) {
  const { width: w, height: h, curr } = field;
  const cx = clamp(Number.isFinite(u) ? u : 0.5, 0, 1) * (w - 1);
  const cy = clamp(Number.isFinite(v) ? v : 0.5, 0, 1) * (h - 1);
  const rPx = Math.max(1.0, clamp(Number.isFinite(radius) ? radius : 0.06, 0.005, 0.5) * Math.min(w, h));
  const amp = Number.isFinite(strength) ? clamp(strength, -4, 4) : 0.5;

  const x0 = Math.max(1, Math.floor(cx - rPx));
  const x1 = Math.min(w - 2, Math.ceil(cx + rPx));
  const y0 = Math.max(1, Math.floor(cy - rPx));
  const y1 = Math.min(h - 2, Math.ceil(cy + rPx));

  for (let y = y0; y <= y1; y++) {
    const dy = y - cy;
    const row = y * w;
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const dist = Math.hypot(dx, dy);
      if (dist >= rPx) continue;
      const t = dist / rPx;
      const bell = 0.5 * (1 + Math.cos(t * PI));
      curr[row + x] = clamp(curr[row + x] + amp * bell, -4, 4);
    }
  }
  return field;
}

function waveStepKernelJS(prev, curr, next, w, h, c2In, damp) {
  const c2 = Number.isFinite(c2In) ? clamp(c2In, 0, 0.48) : 0;
  const d = Number.isFinite(damp) ? damp : 0.992;
  const total = w * h;
  for (let idx = 0; idx < total; idx++) {
    const y = (idx / w) | 0;
    const x = idx - y * w;
    if (y > 0 && y + 1 < h && x > 0 && x + 1 < w) {
      const c = curr[idx];
      const lap = curr[idx - 1] + curr[idx + 1] + curr[idx - w] + curr[idx + w] - 4 * c;
      let v = (2 * c - prev[idx] + c2 * lap) * d;
      if (!Number.isFinite(v)) v = 0;
      else if (v > 4) v = 4;
      else if (v < -4) v = -4;
      next[idx] = v;
    } else {
      next[idx] = 0;
    }
  }
  return next;
}

export function stepWaveField(field, dt = 0.016, { damping = 0.992, waveSpeed = 0.42 } = {}) {
  const safeDt = Number.isFinite(dt) ? clamp(dt, 0, 0.05) : 0.016;
  const spd = Number.isFinite(waveSpeed) ? Math.max(0, waveSpeed) : 0.42;
  const scaled = spd * Math.min(1.5, safeDt * 60);
  const c2 = Math.min(0.48, scaled * scaled);
  waveStepKernelJS(field.prev, field.curr, field.next, field.width, field.height, c2, damping);
  const tmp = field.prev;
  field.prev = field.curr;
  field.curr = field.next;
  field.next = tmp;
  field.time += safeDt;
  return field;
}

// ---------------------------------------------------------------------------
// 3. Gray-Scott 9-Point Isotropic Reaction-Diffusion
// ---------------------------------------------------------------------------
export const GRAY_SCOTT_PRESETS = Object.freeze({
  coral: Object.freeze({ f: 0.0545, k: 0.062, du: 0.16, dv: 0.08, label: 'Coral Growth' }),
  mitosis: Object.freeze({ f: 0.0367, k: 0.0649, du: 0.16, dv: 0.08, label: 'Mitosis Cells' }),
  spots: Object.freeze({ f: 0.030, k: 0.062, du: 0.16, dv: 0.08, label: 'Soliton Spots' }),
  waves: Object.freeze({ f: 0.014, k: 0.045, du: 0.16, dv: 0.08, label: 'Traveling Waves' }),
});

export function createGrayScottState(width = 64, height = 64, preset = 'coral', seed = 7) {
  const w = Math.max(8, Math.floor(Number(width) || 64));
  const h = Math.max(8, Math.floor(Number(height) || 64));
  const key = Object.prototype.hasOwnProperty.call(GRAY_SCOTT_PRESETS, preset) ? preset : 'coral';
  const p = GRAY_SCOTT_PRESETS[key];
  const total = w * h;
  const u = new Float32Array(total);
  const v = new Float32Array(total);
  const uNext = new Float32Array(total);
  const vNext = new Float32Array(total);
  u.fill(1.0);

  const rng = mulberry32(seed);
  // Central seed patch + sparse satellite seeds
  const r0 = Math.max(2, Math.floor(Math.min(w, h) * 0.1));
  const cx = (w >> 1);
  const cy = (h >> 1);
  for (let y = cy - r0; y <= cy + r0; y++) {
    const yy = ((y % h) + h) % h;
    for (let x = cx - r0; x <= cx + r0; x++) {
      const xx = ((x % w) + w) % w;
      const idx = yy * w + xx;
      u[idx] = 0.5 + (rng() - 0.5) * 0.08;
      v[idx] = 0.25 + (rng() - 0.5) * 0.06;
    }
  }
  for (let s = 0; s < 5; s++) {
    const sx = Math.floor(rng() * w);
    const sy = Math.floor(rng() * h);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const idx = (((sy + dy) % h) + h) % h * w + (((sx + dx) % w) + w) % w;
        u[idx] = 0.52;
        v[idx] = 0.24 + rng() * 0.04;
      }
    }
  }

  return {
    width: w,
    height: h,
    u,
    v,
    uNext,
    vNext,
    preset: key,
    params: { ...p },
    stepCount: 0,
  };
}

export function stepGrayScott(state, steps = 4, opts = {}) {
  const nSteps = Math.max(0, Math.min(64, Math.floor(Number(steps) || 0)));
  const { width: w, height: h } = state;
  const f = Number.isFinite(opts.f) ? opts.f : state.params.f;
  const k = Number.isFinite(opts.k) ? opts.k : state.params.k;
  const du = clamp(Number.isFinite(opts.du) ? opts.du : state.params.du, 0, 0.28);
  const dv = clamp(Number.isFinite(opts.dv) ? opts.dv : state.params.dv, 0, 0.28);
  const dt = clamp(Number.isFinite(opts.dt) ? opts.dt : 1.0, 0, 1.5);

  for (let s = 0; s < nSteps; s++) {
    const { u, v, uNext, vNext } = state;
    for (let y = 0; y < h; y++) {
      const yUp = (y === 0 ? h - 1 : y - 1) * w;
      const yMid = y * w;
      const yDn = (y === h - 1 ? 0 : y + 1) * w;
      for (let x = 0; x < w; x++) {
        const xL = x === 0 ? w - 1 : x - 1;
        const xR = x === w - 1 ? 0 : x + 1;
        const idx = yMid + x;
        const uVal = u[idx];
        const vVal = v[idx];

        // 9-point isotropic stencil: center -1.0, orthogonal 0.2, diagonal 0.05
        const lapU =
          -uVal +
          0.2 * (u[yMid + xL] + u[yMid + xR] + u[yUp + x] + u[yDn + x]) +
          0.05 * (u[yUp + xL] + u[yUp + xR] + u[yDn + xL] + u[yDn + xR]);
        const lapV =
          -vVal +
          0.2 * (v[yMid + xL] + v[yMid + xR] + v[yUp + x] + v[yDn + x]) +
          0.05 * (v[yUp + xL] + v[yUp + xR] + v[yDn + xL] + v[yDn + xR]);

        const uvv = uVal * vVal * vVal;
        const nu = uVal + (du * lapU - uvv + f * (1 - uVal)) * dt;
        const nv = vVal + (dv * lapV + uvv - (f + k) * vVal) * dt;
        uNext[idx] = Number.isFinite(nu) ? clamp(nu, 0, 1) : 1;
        vNext[idx] = Number.isFinite(nv) ? clamp(nv, 0, 1) : 0;
      }
    }
    state.u = uNext;
    state.v = vNext;
    state.uNext = u;
    state.vNext = v;
    state.stepCount += 1;
  }
  return state;
}

// ---------------------------------------------------------------------------
// 4. Chladni Square & Circular Bessel/Ritz Standing-Wave Solver
// ---------------------------------------------------------------------------
function besselJ(order, z) {
  const n = Math.max(0, Math.floor(Math.abs(order)));
  const x = Math.abs(z);
  if (x < 1e-8) return n === 0 ? 1 : 0;
  if (x > 8.0) {
    // Hankel asymptotic approximation for smooth high-argument circular modes
    const amp = Math.sqrt(2 / (PI * x));
    const phase = x - (n * 0.5 + 0.25) * PI;
    return amp * Math.cos(phase);
  }
  // Alternating power series J_n(x) = sum (-1)^k (x/2)^(2k+n) / (k! (k+n)!)
  const half = x * 0.5;
  let fact = 1;
  for (let i = 2; i <= n; i++) fact *= i;
  let term = Math.pow(half, n) / fact;
  let sum = term;
  const negHalf2 = -half * half;
  for (let k = 1; k <= 16; k++) {
    term *= negHalf2 / (k * (k + n));
    sum += term;
    if (Math.abs(term) < 1e-9) break;
  }
  return sum;
}

export function chladniField(x, y, n = 3, m = 5, mode = 'square') {
  const fx = Number.isFinite(x) ? x : 0;
  const fy = Number.isFinite(y) ? y : 0;
  if (mode === 'circular') {
    const r = Math.hypot(fx, fy);
    const theta = Math.atan2(fy, fx);
    const ord = Math.max(0, Math.round(Math.abs(n)));
    const radIdx = Math.max(1, Math.round(Math.abs(m)));
    const alpha = (radIdx + 0.5 * ord - 0.25) * PI;
    return besselJ(ord, alpha * Math.min(r, 1.4)) * Math.cos(ord * theta);
  }
  return Math.cos(n * PI * fx) * Math.cos(m * PI * fy) - Math.cos(m * PI * fx) * Math.cos(n * PI * fy);
}

export function createChladniGrains(count = 4096, seed = 101) {
  const n = Math.max(1, Math.floor(Number(count) || 4096));
  const px = new Float32Array(n);
  const py = new Float32Array(n);
  const vx = new Float32Array(n);
  const vy = new Float32Array(n);
  const rng = mulberry32(seed);
  for (let i = 0; i < n; i++) {
    px[i] = rng() * 2 - 1;
    py[i] = rng() * 2 - 1;
  }
  return { count: n, px, py, vx, vy, seed: (seed >>> 0) || 101 };
}

function chladniStepSquareKernelJS(px, py, vx, vy, count, nMode, mMode, dt, excitation, damp) {
  const nPi = nMode * PI;
  const mPi = mMode * PI;
  const invScale = 1.0 / (1.0 + 0.15 * (nPi + mPi));
  const cdt = Number.isFinite(dt) ? clamp(dt, 0, 0.05) : 0.016;
  const exc = Number.isFinite(excitation) ? Math.max(0, excitation) : 0.9;
  const dmp = Number.isFinite(damp) ? damp : 0.86;

  for (let i = 0; i < count; i++) {
    const x = px[i];
    const y = py[i];
    const cnx = polySin(nPi * x + HALF_PI);
    const snx = polySin(nPi * x);
    const cmx = polySin(mPi * x + HALF_PI);
    const smx = polySin(mPi * x);
    const cny = polySin(nPi * y + HALF_PI);
    const sny = polySin(nPi * y);
    const cmy = polySin(mPi * y + HALF_PI);
    const smy = polySin(mPi * y);

    const fval = cnx * cmy - cmx * cny;
    const dfdx = -nPi * snx * cmy + mPi * smx * cny;
    const dfdy = -mPi * cnx * smy + nPi * cmx * sny;

    const fx = -fval * dfdx * invScale * exc * 1.4;
    const fy = -fval * dfdy * invScale * exc * 1.4;

    let nvx = (vx[i] + fx * cdt) * dmp;
    let nvy = (vy[i] + fy * cdt) * dmp;
    if (!Number.isFinite(nvx)) nvx = 0;
    if (!Number.isFinite(nvy)) nvy = 0;

    let nx = x + nvx * cdt;
    let ny = y + nvy * cdt;
    if (nx < -1.0) { nx = -1.0; nvx = -nvx * 0.35; }
    else if (nx > 1.0) { nx = 1.0; nvx = -nvx * 0.35; }
    if (ny < -1.0) { ny = -1.0; nvy = -nvy * 0.35; }
    else if (ny > 1.0) { ny = 1.0; nvy = -nvy * 0.35; }

    px[i] = nx;
    py[i] = ny;
    vx[i] = nvx;
    vy[i] = nvy;
  }
  return { px, py, vx, vy };
}

export function stepChladniGrains(
  grains,
  dt = 0.016,
  { n = 3, m = 5, mode = 'square', excitation = 0.9, damping = 0.86 } = {},
) {
  if (mode === 'square') {
    chladniStepSquareKernelJS(grains.px, grains.py, grains.vx, grains.vy, grains.count, n, m, dt, excitation, damping);
    return grains;
  }

  // Circular Bessel/Ritz mode via central-difference potential gradient
  const cdt = Number.isFinite(dt) ? clamp(dt, 0, 0.05) : 0.016;
  const exc = Number.isFinite(excitation) ? Math.max(0, excitation) : 0.9;
  const dmp = Number.isFinite(damping) ? damping : 0.86;
  const eps = 1e-3;
  const { count, px, py, vx, vy } = grains;
  for (let i = 0; i < count; i++) {
    const x = px[i];
    const y = py[i];
    const f0 = chladniField(x, y, n, m, 'circular');
    const dfdx = (chladniField(x + eps, y, n, m, 'circular') - chladniField(x - eps, y, n, m, 'circular')) / (2 * eps);
    const dfdy = (chladniField(x, y + eps, n, m, 'circular') - chladniField(x, y - eps, n, m, 'circular')) / (2 * eps);
    const fx = -f0 * dfdx * exc * 0.85;
    const fy = -f0 * dfdy * exc * 0.85;
    let nvx = (vx[i] + fx * cdt) * dmp;
    let nvy = (vy[i] + fy * cdt) * dmp;
    if (!Number.isFinite(nvx)) nvx = 0;
    if (!Number.isFinite(nvy)) nvy = 0;
    let nx = x + nvx * cdt;
    let ny = y + nvy * cdt;
    const r = Math.hypot(nx, ny);
    if (r > 1.0) {
      nx /= r;
      ny /= r;
      nvx *= -0.35;
      nvy *= -0.35;
    }
    px[i] = nx;
    py[i] = ny;
    vx[i] = nvx;
    vy[i] = nvy;
  }
  return grains;
}

// ---------------------------------------------------------------------------
// 5. D2Q9 Lattice Boltzmann 2D with Smagorinsky Eddy Viscosity
// ---------------------------------------------------------------------------
const LBM_CX = [0, 1, 0, -1, 0, 1, -1, -1, 1];
const LBM_CY = [0, 0, 1, 0, -1, 1, 1, -1, -1];
const LBM_W = [4 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 36, 1 / 36, 1 / 36, 1 / 36];
const LBM_OPP = [0, 3, 4, 1, 2, 7, 8, 5, 6];

export function createLBM2D(
  width = 64,
  height = 32,
  { omega = 1.65, inflow = 0.08, smagorinsky = 0.12 } = {},
) {
  const w = Math.max(8, Math.floor(Number(width) || 64));
  const h = Math.max(8, Math.floor(Number(height) || 32));
  const cells = w * h;
  const f = new Float32Array(cells * 9);
  const fTmp = new Float32Array(cells * 9);
  const obstacle = new Uint8Array(cells);
  const rho = new Float32Array(cells);
  const ux = new Float32Array(cells);
  const uy = new Float32Array(cells);
  const speed = new Float32Array(cells);

  const u0 = clamp(Number.isFinite(inflow) ? inflow : 0.08, 0, 0.2);
  const ox = w * 0.25;
  const oy = h * 0.5;
  const rad = Math.max(2, h * 0.12);
  const rad2 = rad * rad;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const dx = x - ox;
      const dy = y - oy;
      if (dx * dx + dy * dy <= rad2) obstacle[idx] = 1;
      rho[idx] = 1.0;
      ux[idx] = obstacle[idx] ? 0 : u0;
      uy[idx] = 0;
      speed[idx] = obstacle[idx] ? 0 : u0;

      const u2 = ux[idx] * ux[idx];
      const base = idx * 9;
      for (let q = 0; q < 9; q++) {
        const cu = 3 * (LBM_CX[q] * ux[idx]);
        f[base + q] = LBM_W[q] * (1 + cu + 0.5 * cu * cu - 1.5 * u2);
      }
    }
  }

  return {
    width: w,
    height: h,
    omega: clamp(Number.isFinite(omega) ? omega : 1.65, 0.5, 1.95),
    inflow: u0,
    smagorinsky: clamp(Number.isFinite(smagorinsky) ? smagorinsky : 0.12, 0, 0.5),
    f,
    fTmp,
    obstacle,
    rho,
    ux,
    uy,
    speed,
    stepCount: 0,
  };
}

export function stepLBM2D(lbm, steps = 1) {
  const nSteps = Math.max(0, Math.min(32, Math.floor(Number(steps) || 0)));
  const { width: w, height: h, obstacle, rho, ux, uy, speed } = lbm;
  const tau0 = 1 / lbm.omega;
  const smagFactor = 18 * lbm.smagorinsky * lbm.smagorinsky;
  const uIn = lbm.inflow;

  for (let s = 0; s < nSteps; s++) {
    const f = lbm.f;
    const fTmp = lbm.fTmp;

    // Collision + macroscopic update
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        const base = idx * 9;
        if (obstacle[idx] || y === 0 || y === h - 1) {
          // Bounce-back solid & top/bottom no-slip walls
          rho[idx] = 1.0;
          ux[idx] = 0;
          uy[idx] = 0;
          speed[idx] = 0;
          for (let q = 0; q < 9; q++) {
            fTmp[base + q] = f[base + LBM_OPP[q]];
          }
          continue;
        }

        let r = 0, mx = 0, my = 0;
        for (let q = 0; q < 9; q++) {
          const fq = f[base + q];
          r += fq;
          mx += LBM_CX[q] * fq;
          my += LBM_CY[q] * fq;
        }
        if (!Number.isFinite(r) || r <= 1e-4) r = 1.0;
        let vx = clamp(mx / r, -0.35, 0.35);
        let vy = clamp(my / r, -0.35, 0.35);
        if (x === 0) {
          r = 1.0;
          vx = uIn;
          vy = 0;
        }
        rho[idx] = r;
        ux[idx] = vx;
        uy[idx] = vy;
        speed[idx] = Math.hypot(vx, vy);

        // Non-equilibrium momentum flux tensor for Smagorinsky LES
        const u2 = vx * vx + vy * vy;
        let pxx = 0, pxy = 0, pyy = 0;
        for (let q = 0; q < 9; q++) {
          const cu = 3 * (LBM_CX[q] * vx + LBM_CY[q] * vy);
          const feq = LBM_W[q] * r * (1 + cu + 0.5 * cu * cu - 1.5 * u2);
          const fneq = f[base + q] - feq;
          pxx += LBM_CX[q] * LBM_CX[q] * fneq;
          pxy += LBM_CX[q] * LBM_CY[q] * fneq;
          pyy += LBM_CY[q] * LBM_CY[q] * fneq;
        }
        const qNorm = Math.sqrt(pxx * pxx + 2 * pxy * pxy + pyy * pyy);
        const tauEff = 0.5 * (tau0 + Math.sqrt(tau0 * tau0 + (smagFactor * qNorm) / r));
        const omegaEff = clamp(1 / tauEff, 0.25, 1.96);

        for (let q = 0; q < 9; q++) {
          const cu = 3 * (LBM_CX[q] * vx + LBM_CY[q] * vy);
          const feq = LBM_W[q] * r * (1 + cu + 0.5 * cu * cu - 1.5 * u2);
          const next = f[base + q] + omegaEff * (feq - f[base + q]);
          fTmp[base + q] = Number.isFinite(next) ? Math.max(0, next) : feq;
        }
      }
    }

    // Streaming
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const srcBase = (y * w + x) * 9;
        for (let q = 0; q < 9; q++) {
          const nx = x + LBM_CX[q];
          const ny = y + LBM_CY[q];
          if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
            f[(ny * w + nx) * 9 + q] = fTmp[srcBase + q];
          }
        }
      }
    }

    // Zero-gradient outflow on right boundary
    for (let y = 1; y < h - 1; y++) {
      const dst = (y * w + (w - 1)) * 9;
      const src = (y * w + (w - 2)) * 9;
      for (let q = 0; q < 9; q++) f[dst + q] = f[src + q];
    }

    lbm.stepCount += 1;
  }
  return lbm;
}

// ---------------------------------------------------------------------------
// 6. Divergence-Free 2D Curl Noise
// ---------------------------------------------------------------------------
function hash2(ix, iy, seed) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function gradNoise2(x, y, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);

  const dot = (gx, gy, dx, dy) => {
    const ang = hash2(gx, gy, seed) * TWO_PI;
    return Math.cos(ang) * dx + Math.sin(ang) * dy;
  };
  const n00 = dot(ix, iy, fx, fy);
  const n10 = dot(ix + 1, iy, fx - 1, fy);
  const n01 = dot(ix, iy + 1, fx, fy - 1);
  const n11 = dot(ix + 1, iy + 1, fx - 1, fy - 1);
  const nx0 = n00 + (n10 - n00) * ux;
  const nx1 = n01 + (n11 - n01) * ux;
  return nx0 + (nx1 - nx0) * uy;
}

export function curlNoise2D(x, y, seed = 17) {
  const sx = Number.isFinite(x) ? x : 0;
  const sy = Number.isFinite(y) ? y : 0;
  const s = (seed | 0) || 17;
  const eps = 1e-3;
  const inv2e = 0.5 / eps;
  const dNdy = (gradNoise2(sx, sy + eps, s) - gradNoise2(sx, sy - eps, s)) * inv2e;
  const dNdx = (gradNoise2(sx + eps, sy, s) - gradNoise2(sx - eps, sy, s)) * inv2e;
  return [dNdy, -dNdx];
}

// ---------------------------------------------------------------------------
// 7. Binary Min-Heap Dijkstra Grid Pathfinder
// ---------------------------------------------------------------------------
export function dijkstraGrid(costs, width, height, startIdx, goalIdx) {
  const w = Math.floor(Number(width) || 0);
  const h = Math.floor(Number(height) || 0);
  const total = w * h;
  const start = Math.floor(Number(startIdx));
  const goal = Math.floor(Number(goalIdx));
  if (
    !costs ||
    w <= 0 ||
    h <= 0 ||
    costs.length < total ||
    start < 0 || start >= total ||
    goal < 0 || goal >= total ||
    !(costs[start] > 0 && Number.isFinite(costs[start])) ||
    !(costs[goal] > 0 && Number.isFinite(costs[goal]))
  ) {
    return { path: new Int32Array(0), cost: Infinity, visited: 0 };
  }
  if (start === goal) {
    return { path: Int32Array.of(start), cost: 0, visited: 1 };
  }

  const dist = new Float64Array(total);
  dist.fill(Infinity);
  const prev = new Int32Array(total);
  prev.fill(-1);
  const done = new Uint8Array(total);

  // Binary min-heap storing (nodeIdx, priority)
  const heapNode = [];
  const heapDist = [];
  const push = (node, d) => {
    let i = heapNode.length;
    heapNode.push(node);
    heapDist.push(d);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapDist[p] <= d) break;
      heapNode[i] = heapNode[p];
      heapDist[i] = heapDist[p];
      i = p;
    }
    heapNode[i] = node;
    heapDist[i] = d;
  };
  const pop = () => {
    const topNode = heapNode[0];
    const lastNode = heapNode.pop();
    const lastDist = heapDist.pop();
    const len = heapNode.length;
    if (len > 0) {
      let i = 0;
      while (true) {
        const l = i * 2 + 1;
        const r = l + 1;
        let sm = i;
        let smD = lastDist;
        if (l < len && heapDist[l] < smD) { sm = l; smD = heapDist[l]; }
        if (r < len && heapDist[r] < smD) { sm = r; smD = heapDist[r]; }
        if (sm === i) break;
        heapNode[i] = heapNode[sm];
        heapDist[i] = heapDist[sm];
        i = sm;
      }
      heapNode[i] = lastNode;
      heapDist[i] = lastDist;
    }
    return topNode;
  };

  dist[start] = 0;
  push(start, 0);
  let visited = 0;

  while (heapNode.length > 0) {
    const u = pop();
    if (done[u]) continue;
    done[u] = 1;
    visited += 1;
    if (u === goal) break;

    const ux = u % w;
    const uy = (u / w) | 0;
    const du = dist[u];

    const relax = (v) => {
      if (done[v]) return;
      const c = costs[v];
      if (!(c > 0 && Number.isFinite(c))) return;
      const nd = du + c;
      if (nd < dist[v]) {
        dist[v] = nd;
        prev[v] = u;
        push(v, nd);
      }
    };
    if (ux > 0) relax(u - 1);
    if (ux + 1 < w) relax(u + 1);
    if (uy > 0) relax(u - w);
    if (uy + 1 < h) relax(u + w);
  }

  if (!Number.isFinite(dist[goal])) {
    return { path: new Int32Array(0), cost: Infinity, visited };
  }
  const rev = [];
  let cur = goal;
  while (cur !== -1) {
    rev.push(cur);
    cur = prev[cur];
  }
  rev.reverse();
  return { path: Int32Array.from(rev), cost: dist[goal], visited };
}

// ---------------------------------------------------------------------------
// 8. Float64 Log-Space Multiscale Zoom (1e-15 m .. 1e21 m)
// ---------------------------------------------------------------------------
function formatScaleLabel(scaleMeters) {
  if (scaleMeters < 1e-12) return `${(scaleMeters * 1e15).toPrecision(3)} fm`;
  if (scaleMeters < 1e-9) return `${(scaleMeters * 1e12).toPrecision(3)} pm`;
  if (scaleMeters < 1e-6) return `${(scaleMeters * 1e9).toPrecision(3)} nm`;
  if (scaleMeters < 1e-3) return `${(scaleMeters * 1e6).toPrecision(3)} µm`;
  if (scaleMeters < 1) return `${(scaleMeters * 1e3).toPrecision(3)} mm`;
  if (scaleMeters < 1e3) return `${scaleMeters.toPrecision(3)} m`;
  if (scaleMeters < 1e6) return `${(scaleMeters * 1e-3).toPrecision(3)} km`;
  if (scaleMeters < 1e9) return `${(scaleMeters * 1e-6).toPrecision(3)} Mm`;
  if (scaleMeters < 1.495978707e11) return `${(scaleMeters * 1e-9).toPrecision(3)} Gm`;
  if (scaleMeters < 9.4607304725808e15) return `${(scaleMeters / 1.495978707e11).toPrecision(3)} AU`;
  if (scaleMeters < 9.4607304725808e18) return `${(scaleMeters / 9.4607304725808e15).toPrecision(3)} ly`;
  if (scaleMeters < 9.4607304725808e21) return `${(scaleMeters / 9.4607304725808e18).toPrecision(3)} kly`;
  return `${(scaleMeters / 9.4607304725808e21).toPrecision(3)} Mly`;
}

export function evalLogSpaceZoom(logScale, anchor = [0, 0], worldPoints = []) {
  const ls = Number.isFinite(logScale) ? clamp(logScale, -15, 21) : 0;
  const scaleMeters = Math.pow(10, ls);
  const exponent = Math.floor(ls);
  const ax = Number(Array.isArray(anchor) ? anchor[0] : (anchor?.x ?? 0)) || 0;
  const ay = Number(Array.isArray(anchor) ? anchor[1] : (anchor?.y ?? 0)) || 0;
  const invScale = 1 / scaleMeters;
  const pts = Array.isArray(worldPoints) ? worldPoints : [];

  const projected = new Array(pts.length);
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const wx = Number(Array.isArray(p) ? p[0] : (p?.x ?? 0)) || 0;
    const wy = Number(Array.isArray(p) ? p[1] : (p?.y ?? 0)) || 0;
    // Float64 anchor subtraction prevents catastrophic cancellation at planetary/quantum scales
    const sx = (wx - ax) * invScale;
    const sy = (wy - ay) * invScale;
    const visible = Number.isFinite(sx) && Number.isFinite(sy) && Math.abs(sx) <= 2 && Math.abs(sy) <= 2;
    projected[i] = { x: sx, y: sy, visible };
  }

  return {
    scaleMeters,
    exponent,
    label: formatScaleLabel(scaleMeters),
    projected,
  };
}

// ---------------------------------------------------------------------------
// 9. Optional Freestanding 0-Import XL WASM32 SIMD128 Loader (+ JS Fallback)
// ---------------------------------------------------------------------------
function nowPerf() {
  if (typeof globalThis !== 'undefined' && globalThis.performance && typeof globalThis.performance.now === 'function') {
    return globalThis.performance.now();
  }
  return Date.now();
}

export async function loadCraftXl(wasmUrl = null) {
  const stats = {
    wasmBytes: 0,
    zeroImport: false,
    hasSimd128: false,
    exports: [],
    lastWaveMs: 0,
    lastChladniMs: 0,
    calls: 0,
  };

  function makeJsFallback() {
    return {
      backend: 'js',
      stats,
      stepWave(prev, curr, next, w, h, c2, damp) {
        const t0 = nowPerf();
        waveStepKernelJS(prev, curr, next, w, h, c2, damp);
        stats.lastWaveMs = nowPerf() - t0;
        stats.calls += 1;
        return next;
      },
      stepChladni(px, py, vx, vy, count, n, m, dt, exc, damp) {
        const t0 = nowPerf();
        chladniStepSquareKernelJS(px, py, vx, vy, count, n, m, dt, exc, damp);
        stats.lastChladniMs = nowPerf() - t0;
        stats.calls += 1;
        return { px, py, vx, vy };
      },
    };
  }

  if (wasmUrl === null || wasmUrl === undefined || typeof WebAssembly === 'undefined') {
    return makeJsFallback();
  }

  let bytes = null;
  try {
    if (wasmUrl instanceof ArrayBuffer) {
      bytes = new Uint8Array(wasmUrl);
    } else if (ArrayBuffer.isView(wasmUrl)) {
      bytes = new Uint8Array(wasmUrl.buffer, wasmUrl.byteOffset, wasmUrl.byteLength);
    } else if (
      (typeof wasmUrl === 'string' || (typeof URL !== 'undefined' && wasmUrl instanceof URL)) &&
      typeof globalThis.fetch === 'function'
    ) {
      const res = await globalThis.fetch(wasmUrl);
      if (!res.ok) return makeJsFallback();
      bytes = new Uint8Array(await res.arrayBuffer());
    } else {
      return makeJsFallback();
    }
  } catch {
    return makeJsFallback();
  }

  let instance;
  try {
    // Empty import object strictly enforces the 0-import invariant.
    const mod = await WebAssembly.instantiate(bytes, {});
    instance = mod.instance;
  } catch {
    return makeJsFallback();
  }

  const exports = instance.exports;
  const memory = exports.memory;
  if (
    !memory ||
    typeof exports.xl_wasm_reset !== 'function' ||
    typeof exports.xl_wasm_alloc !== 'function' ||
    typeof exports.xl_wave_step_f32 !== 'function' ||
    typeof exports.xl_chladni_step_f32 !== 'function'
  ) {
    return makeJsFallback();
  }

  stats.wasmBytes = bytes.byteLength;
  stats.zeroImport = true;
  stats.hasSimd128 = true;
  stats.exports = Object.keys(exports);

  let capWave = 0;
  let capChladni = 0;
  let prevPtr = 0, currPtr = 0, nextPtr = 0;
  let pxPtr = 0, pyPtr = 0, vxPtr = 0, vyPtr = 0;

  function ensureArenas(needWave, needChladni) {
    const nw = Math.max(capWave, needWave);
    const nc = Math.max(capChladni, needChladni);
    if (nw === capWave && nc === capChladni && (capWave > 0 || capChladni > 0)) return;
    exports.xl_wasm_reset();
    prevPtr = nw > 0 ? exports.xl_wasm_alloc(nw * 4) : 0;
    currPtr = nw > 0 ? exports.xl_wasm_alloc(nw * 4) : 0;
    nextPtr = nw > 0 ? exports.xl_wasm_alloc(nw * 4) : 0;
    pxPtr = nc > 0 ? exports.xl_wasm_alloc(nc * 4) : 0;
    pyPtr = nc > 0 ? exports.xl_wasm_alloc(nc * 4) : 0;
    vxPtr = nc > 0 ? exports.xl_wasm_alloc(nc * 4) : 0;
    vyPtr = nc > 0 ? exports.xl_wasm_alloc(nc * 4) : 0;
    if ((nw > 0 && (!prevPtr || !currPtr || !nextPtr)) || (nc > 0 && (!pxPtr || !pyPtr || !vxPtr || !vyPtr))) {
      throw new Error('Craft XL WASM linear-memory allocation failed');
    }
    capWave = nw;
    capChladni = nc;
  }

  return {
    backend: 'xl-simd128',
    stats,
    stepWave(prev, curr, next, w, h, c2, damp) {
      const iw = w | 0;
      const ih = h | 0;
      const total = iw * ih;
      if (iw < 1 || ih < 1 || total <= 0) return next;
      const t0 = nowPerf();
      ensureArenas(total, capChladni);
      const viewPrev = new Float32Array(memory.buffer, prevPtr, total);
      const viewCurr = new Float32Array(memory.buffer, currPtr, total);
      viewPrev.set(prev.subarray(0, total));
      viewCurr.set(curr.subarray(0, total));
      exports.xl_wave_step_f32(prevPtr, currPtr, nextPtr, iw, ih, total, c2, damp);
      const viewNext = new Float32Array(memory.buffer, nextPtr, total);
      next.set(viewNext);
      stats.lastWaveMs = nowPerf() - t0;
      stats.calls += 1;
      return next;
    },
    stepChladni(px, py, vx, vy, count, n, m, dt, exc, damp) {
      const ic = count | 0;
      if (ic <= 0) return { px, py, vx, vy };
      const t0 = nowPerf();
      ensureArenas(capWave, ic);
      let vPx = new Float32Array(memory.buffer, pxPtr, ic);
      let vPy = new Float32Array(memory.buffer, pyPtr, ic);
      let vVx = new Float32Array(memory.buffer, vxPtr, ic);
      let vVy = new Float32Array(memory.buffer, vyPtr, ic);
      vPx.set(px.subarray(0, ic));
      vPy.set(py.subarray(0, ic));
      vVx.set(vx.subarray(0, ic));
      vVy.set(vy.subarray(0, ic));
      exports.xl_chladni_step_f32(pxPtr, pyPtr, vxPtr, vyPtr, ic, n, m, dt, exc, damp);
      vPx = new Float32Array(memory.buffer, pxPtr, ic);
      vPy = new Float32Array(memory.buffer, pyPtr, ic);
      vVx = new Float32Array(memory.buffer, vxPtr, ic);
      vVy = new Float32Array(memory.buffer, vyPtr, ic);
      px.set(vPx);
      py.set(vPy);
      vx.set(vVx);
      vy.set(vVy);
      stats.lastChladniMs = nowPerf() - t0;
      stats.calls += 1;
      return { px, py, vx, vy };
    },
  };
}
