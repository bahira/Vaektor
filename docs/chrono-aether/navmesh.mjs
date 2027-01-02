// CHRONO AETHER — Pillar 11: Zero-Dependency Grid NavMesh & A* Pathfinding
// Supports dynamic obstacles (destructible crates/pillars), smooth waypoint
// pruning, and automated zone reachability auditing for AI playtesting!

export function buildZoneNavMesh(zone, dynamicObstacles = [], cellSize = 1.0, pad = 0.72) {
  const wb = zone?.walkBounds || { xMin: -20, xMax: 20, zMin: -20, zMax: 20 };
  const minX = wb.xMin;
  const maxX = wb.xMax;
  const minZ = wb.zMin;
  const maxZ = wb.zMax;
  const cols = Math.max(4, Math.ceil((maxX - minX) / cellSize) + 1);
  const rows = Math.max(4, Math.ceil((maxZ - minZ) / cellSize) + 1);
  const grid = new Uint8Array(cols * rows);

  const obs = [];
  if (Array.isArray(zone?.obstacles)) {
    for (let i = 0; i < zone.obstacles.length; i++) obs.push(zone.obstacles[i]);
  }
  if (Array.isArray(dynamicObstacles)) {
    for (let i = 0; i < dynamicObstacles.length; i++) obs.push(dynamicObstacles[i]);
  }

  for (let rz = 0; rz < rows; rz++) {
    const z = minZ + rz * cellSize;
    for (let cx = 0; cx < cols; cx++) {
      const x = minX + cx * cellSize;
      let blocked = 0;
      for (let i = 0; i < obs.length; i++) {
        const o = obs[i];
        const rad = (o.r || 1.0) + pad;
        const dx = x - o.x;
        const dz = z - o.z;
        if (dx * dx + dz * dz < rad * rad) {
          blocked = 1;
          break;
        }
      }
      grid[rz * cols + cx] = blocked;
    }
  }
  return { minX, maxX, minZ, maxZ, cellSize, cols, rows, grid };
}

function worldToCell(nav, x, z) {
  const cx = Math.max(0, Math.min(nav.cols - 1, Math.round((x - nav.minX) / nav.cellSize)));
  const rz = Math.max(0, Math.min(nav.rows - 1, Math.round((z - nav.minZ) / nav.cellSize)));
  return [cx, rz];
}

function snapWalkable(nav, cx, rz) {
  if (nav.grid[rz * nav.cols + cx] === 0) return [cx, rz];
  for (let r = 1; r <= 6; r++) {
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        const nx = cx + dx, nz = rz + dz;
        if (nx >= 0 && nx < nav.cols && nz >= 0 && nz < nav.rows && nav.grid[nz * nav.cols + nx] === 0) {
          return [nx, nz];
        }
      }
    }
  }
  return null;
}

const DIRS_8 = [
  [1, 0, 1.0], [-1, 0, 1.0], [0, 1, 1.0], [0, -1, 1.0],
  [1, 1, 1.4142], [-1, 1, 1.4142], [1, -1, 1.4142], [-1, -1, 1.4142],
];

export function findPathAStar(nav, sx, sz, gx, gz) {
  if (!nav || !nav.grid) return [];
  const rawS = worldToCell(nav, sx, sz);
  const rawG = worldToCell(nav, gx, gz);
  const start = snapWalkable(nav, rawS[0], rawS[1]);
  const goal = snapWalkable(nav, rawG[0], rawG[1]);
  if (!start || !goal) return [];

  const n = nav.cols * nav.rows;
  const gScore = new Float32Array(n).fill(Infinity);
  const fScore = new Float32Array(n).fill(Infinity);
  const cameFrom = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const inOpen = new Uint8Array(n);

  const sIdx = start[1] * nav.cols + start[0];
  const gIdx = goal[1] * nav.cols + goal[0];
  if (sIdx === gIdx) return [[gx, gz]];

  const heur = (cx, rz) => {
    const dx = Math.abs(cx - goal[0]);
    const dz = Math.abs(rz - goal[1]);
    return (dx + dz) + (1.4142 - 2.0) * Math.min(dx, dz);
  };

  const open = [sIdx];
  inOpen[sIdx] = 1;
  gScore[sIdx] = 0;
  fScore[sIdx] = heur(start[0], start[1]);

  let found = false;
  while (open.length > 0) {
    let bestI = 0;
    let bestF = fScore[open[0]];
    for (let i = 1; i < open.length; i++) {
      const f = fScore[open[i]];
      if (f < bestF) { bestF = f; bestI = i; }
    }
    const cur = open.splice(bestI, 1)[0];
    inOpen[cur] = 0;
    if (cur === gIdx) { found = true; break; }
    closed[cur] = 1;

    const cy = (cur / nav.cols) | 0;
    const cx = cur - cy * nav.cols;
    for (let d = 0; d < 8; d++) {
      const [dx, dz, cost] = DIRS_8[d];
      const nx = cx + dx, nz = cy + dz;
      if (nx < 0 || nx >= nav.cols || nz < 0 || nz >= nav.rows) continue;
      const nIdx = nz * nav.cols + nx;
      if (closed[nIdx] || nav.grid[nIdx] !== 0) continue;
      // Disallow diagonal corner cutting through blocked orthogonal cells
      if (dx !== 0 && dz !== 0) {
        if (nav.grid[cy * nav.cols + nx] !== 0 || nav.grid[nz * nav.cols + cx] !== 0) continue;
      }
      const tentG = gScore[cur] + cost;
      if (tentG < gScore[nIdx]) {
        cameFrom[nIdx] = cur;
        gScore[nIdx] = tentG;
        fScore[nIdx] = tentG + heur(nx, nz);
        if (!inOpen[nIdx]) { open.push(nIdx); inOpen[nIdx] = 1; }
      }
    }
  }
  if (!found) return [];

  const rev = [];
  let cur = gIdx;
  while (cur !== -1) {
    const cy = (cur / nav.cols) | 0;
    const cx = cur - cy * nav.cols;
    rev.push([nav.minX + cx * nav.cellSize, nav.minZ + cy * nav.cellSize]);
    cur = cameFrom[cur];
  }
  rev.reverse();
  if (rev.length > 0) {
    rev[rev.length - 1] = [gx, gz];
  }
  // Collinear waypoint smoothing
  if (rev.length <= 2) return rev;
  const out = [rev[0]];
  for (let i = 1; i < rev.length - 1; i++) {
    const a = out[out.length - 1], b = rev[i], c = rev[i + 1];
    const d1x = b[0] - a[0], d1z = b[1] - a[1];
    const d2x = c[0] - b[0], d2z = c[1] - b[1];
    const l1 = Math.hypot(d1x, d1z) || 1;
    const l2 = Math.hypot(d2x, d2z) || 1;
    if ((d1x / l1) * (d2x / l2) + (d1z / l1) * (d2z / l2) < 0.992) {
      out.push(b);
    }
  }
  out.push(rev[rev.length - 1]);
  return out;
}

export function auditZoneNavigation(zone, dynamicObstacles = [], cellSize = 1.0) {
  const nav = buildZoneNavMesh(zone, dynamicObstacles, cellSize, 0.55);
  const sp = zone?.spawn || [0, 0];
  const targets = [];
  for (const ex of (zone?.exits || [])) targets.push({ kind: 'exit', id: ex.id, x: ex.x, z: ex.z });
  for (const ch of (zone?.chests || [])) targets.push({ kind: 'chest', id: ch.id, x: ch.x, z: ch.z });
  for (const dp of (zone?.drawPoints || [])) targets.push({ kind: 'draw', id: dp.id, x: dp.x, z: dp.z });
  for (const lm of (zone?.landmarks || [])) targets.push({ kind: 'landmark', id: lm.id, x: lm.x, z: lm.z });
  for (const npc of (zone?.npcs || [])) targets.push({ kind: 'npc', id: npc.id, x: npc.x, z: npc.z });

  const unreachable = [];
  for (const t of targets) {
    const path = findPathAStar(nav, sp[0], sp[1], t.x, t.z);
    if (path.length === 0) unreachable.push(t);
  }
  return {
    ok: unreachable.length === 0,
    zoneId: zone?.id || 'unknown',
    checked: targets.length,
    unreachable,
    nav,
  };
}
