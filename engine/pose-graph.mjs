// #6: Sparse Pose-Graph SLAM Loop-Closure Optimizer on SE(3).
// Minimizes sum_{(i,j)} || log( Z_ij^{-1} T_i^{-1} T_j ) ||_{Omega_ij}^2 using Gauss-Newton / LM
// with anchor node 0 fixed and exact 6x6 SE(3) adjoint + left-Jacobian-inverse updates.
import { exp, log, jacobianInverse } from '../release/index.mjs';
import { compose, invert, relative, canonicalQuat } from './se3-ops.mjs';
import { adjointSE3, matMul, solveCholesky, solveLinear, transpose } from './linalg.mjs';
import { kulischSum, freivaldsVerifyLinearSystem, createComputeReceipt } from './exact-numerics.mjs';

function normPose(p) {
  const q = canonicalQuat(p);
  return Float64Array.of(q[0], q[1], q[2], q[3], p[4], p[5], p[6]);
}

function edgeWeightMat(edge) {
  if (edge.information && edge.information.length === 36) return Float64Array.from(edge.information);
  const tw = edge.transWeight ?? edge.weight ?? 1.0;
  const rw = edge.rotWeight ?? edge.weight ?? 1.0;
  const out = new Float64Array(36);
  out[0] = tw; out[7] = tw; out[14] = tw;
  out[21] = rw; out[28] = rw; out[35] = rw;
  return out;
}

function edgeCost(poses, edges) {
  let total = 0;
  let maxErr = 0;
  for (let k = 0; k < edges.length; k++) {
    const e = edges[k];
    const pred = relative(poses[e.from], poses[e.to]);
    const errPose = relative(e.measurement, pred);
    const xi = log(errPose);
    const W = edgeWeightMat(e);
    let c = 0;
    for (let r = 0; r < 6; r++) {
      let s = 0;
      for (let m = 0; m < 6; m++) s += W[r * 6 + m] * xi[m];
      c += xi[r] * s;
    }
    total += c;
    const norm = Math.hypot(xi[0], xi[1], xi[2], xi[3], xi[4], xi[5]);
    if (norm > maxErr) maxErr = norm;
  }
  return { cost: total, maxErr };
}

export function optimizePoseGraph(nodes, edges, opts = {}) {
  if (!Array.isArray(nodes) || nodes.length < 2) {
    throw new RangeError('optimizePoseGraph: expected at least 2 node poses');
  }
  if (!Array.isArray(edges) || edges.length === 0) {
    throw new RangeError('optimizePoseGraph: expected non-empty edges array');
  }
  const n = nodes.length;
  const maxIters = opts.maxIters ?? 25;
  const tol = opts.tol ?? 1e-11;
  const anchorIndex = opts.anchorIndex ?? 0;
  const poses = nodes.map(normPose);
  const initial = edgeCost(poses, edges);

  // Map non-anchor node indices to [0, dim/6)
  const freeNodes = [];
  const nodeToSlot = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    if (i === anchorIndex) continue;
    nodeToSlot[i] = freeNodes.length;
    freeNodes.push(i);
  }
  const dim = freeNodes.length * 6;
  let lambda = opts.damping ?? 1e-6;
  let curCost = initial.cost;
  let lastSystem = null;
  let iter = 0;
  let converged = false;

  for (; iter < maxIters; iter++) {
    const H = new Float64Array(dim * dim);
    const b = new Float64Array(dim);

    for (let k = 0; k < edges.length; k++) {
      const e = edges[k];
      const i = e.from, j = e.to;
      if (i < 0 || i >= n || j < 0 || j >= n) throw new RangeError(`Edge node out of range: ${i}->${j}`);
      const Ti = poses[i], Tj = poses[j];
      const pred = relative(Ti, Tj);
      const errPose = relative(e.measurement, pred);
      const xi = log(errPose);
      const W = edgeWeightMat(e);

      // Left-perturbation on node i, j: T <- T * exp(dx)
      //   e_ij = log( Z_ij^{-1} T_i^{-1} T_j )
      //   de_ij / d(dx_j) ≈ J_l(e_ij)^{-1}
      //   de_ij / d(dx_i) ≈ -J_l(e_ij)^{-1} * Ad(T_j^{-1} T_i)
      const rotNorm = Math.hypot(xi[3], xi[4], xi[5]);
      const JlInv = (rotNorm > 1e-7 && Math.abs(Math.sin(0.5 * rotNorm)) > 1e-9)
        ? jacobianInverse(xi)
        : Float64Array.of(
            1, 0, 0, 0, 0, 0,
            0, 1, 0, 0, 0, 0,
            0, 0, 1, 0, 0, 0,
            0, 0, 0, 1, 0, 0,
            0, 0, 0, 0, 1, 0,
            0, 0, 0, 0, 0, 1
          );
      const Ji = matMul(JlInv, adjointSE3(invert(pred)), 6, 6, 6);
      for (let t = 0; t < 36; t++) Ji[t] = -Ji[t];
      const Jj = JlInv;

      const si = nodeToSlot[i], sj = nodeToSlot[j];
      const entries = [];
      if (si >= 0) entries.push({ slot: si, J: Ji });
      if (sj >= 0) entries.push({ slot: sj, J: Jj });

      for (const a of entries) {
        const JaT = transpose(a.J, 6, 6);
        const JaTW = matMul(JaT, W, 6, 6, 6);
        // rhs: b_a += J_a^T W xi
        for (let r = 0; r < 6; r++) {
          let s = 0;
          for (let m = 0; m < 6; m++) s += JaTW[r * 6 + m] * xi[m];
          b[a.slot * 6 + r] -= s;
        }
        for (const c of entries) {
          const block = matMul(JaTW, c.J, 6, 6, 6);
          const rowBase = a.slot * 6;
          const colBase = c.slot * 6;
          for (let r = 0; r < 6; r++) {
            for (let m = 0; m < 6; m++) {
              H[(rowBase + r) * dim + (colBase + m)] += block[r * 6 + m];
            }
          }
        }
      }
    }

    for (let d = 0; d < dim; d++) H[d * dim + d] += lambda;
    let dx;
    let usedCholesky = false;
    try {
      dx = solveCholesky(H, b, dim);
      usedCholesky = true;
    } catch {
      try {
        dx = solveLinear(H, b, dim);
      } catch {
        lambda *= 10;
        continue;
      }
    }
    if (opts.verifyReceipt) {
      lastSystem = { H, dx, b, dim, usedCholesky };
    }

    let stepSq = 0;
    for (let d = 0; d < dim; d++) stepSq += dx[d] * dx[d];
    const stepNorm = Math.sqrt(stepSq);

    const cand = poses.map((p) => Float64Array.from(p));
    for (let s = 0; s < freeNodes.length; s++) {
      const idx = freeNodes[s];
      const delta = dx.subarray(s * 6, s * 6 + 6);
      cand[idx] = normPose(compose(poses[idx], exp(delta)));
    }

    const next = edgeCost(cand, edges);
    if (next.cost <= curCost + 1e-15) {
      for (let i = 0; i < n; i++) poses[i] = cand[i];
      curCost = next.cost;
      lambda = Math.max(1e-12, lambda * 0.35);
      if (stepNorm < tol) { iter += 1; converged = true; break; }
    } else {
      lambda = Math.min(1e6, lambda * 5);
    }
  }

  const final = edgeCost(poses, edges);
  const result = {
    poses,
    initialCost: initial.cost,
    finalCost: final.cost,
    initialMaxError: initial.maxErr,
    finalMaxError: final.maxErr,
    iterations: iter,
    converged: converged || final.cost <= tol,
  };
  if (opts.verifyReceipt) {
    const edgeCosts = [];
    for (let k = 0; k < edges.length; k++) {
      const e = edges[k];
      const xi = log(relative(e.measurement, relative(poses[e.from], poses[e.to])));
      const W = edgeWeightMat(e);
      let c = 0;
      for (let r = 0; r < 6; r++) {
        let s = 0;
        for (let m = 0; m < 6; m++) s += W[r * 6 + m] * xi[m];
        c += xi[r] * s;
      }
      edgeCosts.push(c);
    }
    const kulischFinalCost = kulischSum(edgeCosts);
    const linCheck = lastSystem
      ? freivaldsVerifyLinearSystem(lastSystem.H, lastSystem.dx, lastSystem.b, lastSystem.dim, {
          scaleBits: 20,
          trials: 2,
          tol: 1e-6,
        })
      : { valid: true, maxAbsResidual: 0, freivaldsOk: true };
    result.receipt = createComputeReceipt('pose_graph_slam', {
      nodes: n,
      edges: edges.length,
      iterations: result.iterations,
      converged: result.converged,
      kulischFinalCost,
      finalMaxError: result.finalMaxError,
      usedCholesky: lastSystem?.usedCholesky ?? false,
      linearSystemValid: linCheck.valid,
      linearMaxResidual: linCheck.maxAbsResidual,
    });
  }
  return result;
}
