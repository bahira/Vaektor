// VÆKTOR Declarative Multi-Biome World & Interior/Dungeon Graph Engine (zero deps, zero DOM, verbatim browser).
// Supports multi-climate overworlds, raised boss arenas, meandering rivers & bridge crossings,
// gated barriers, interior/dungeon rooms, BFS portal pathfinding, and deterministic QA validation.

function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / Math.max(1e-12, b - a)));
  return t * t * (3 - 2 * t);
}

export function createWorldSpec(config = {}) {
  const b = config.bounds || {};
  const bounds = {
    minX: b.minX ?? -52,
    maxX: b.maxX ?? 52,
    minZ: b.minZ ?? -42,
    maxZ: b.maxZ ?? 48,
  };
  const biomes = Array.isArray(config.biomes)
    ? config.biomes.map((bm, i) => ({
        id: bm.id ?? `biome_${i}`,
        name: bm.name ?? bm.id ?? `Biome ${i}`,
        climate: bm.climate ?? 'temperate',
        surface: bm.surface ?? (bm.climate === 'desert' ? 'sand' : bm.climate === 'tundra' ? 'snow' : bm.climate === 'volcano' ? 'lava' : 'grass'),
        rect: Array.isArray(bm.rect) && bm.rect.length === 4 ? bm.rect.slice() : [bounds.minX, bounds.maxX, bounds.minZ, bounds.maxZ],
        priority: bm.priority ?? 0,
        baseHeight: bm.baseHeight ?? 0,
      }))
    : [];
  const arenas = Array.isArray(config.arenas)
    ? config.arenas.map((ar, i) => ({
        id: ar.id ?? `arena_${i}`,
        x: ar.x ?? 0,
        z: ar.z ?? 0,
        radius: ar.radius ?? 9.5,
        height: ar.height ?? 1.0,
        ramp: ar.ramp || null,
      }))
    : [];
  const river = config.river
    ? {
        baseZ: config.river.baseZ ?? 12.2,
        amp: config.river.amp ?? 1.4,
        freq: config.river.freq ?? 0.12,
        halfWidth: config.river.halfWidth ?? 2.05,
        carveDepth: config.river.carveDepth ?? 1.2,
        crossings: Array.isArray(config.river.crossings) ? config.river.crossings.map((c) => ({
          minX: c.minX, maxX: c.maxX, deckY: c.deckY ?? null,
        })) : [],
      }
    : null;
  const barriers = Array.isArray(config.barriers)
    ? config.barriers.map((br, i) => ({
        id: br.id ?? `barrier_${i}`,
        minX: br.minX ?? -10,
        maxX: br.maxX ?? 10,
        z: br.z ?? 0,
        open: Boolean(br.open),
        keepInsideZ: br.keepInsideZ ?? null,
      }))
    : [];
  const rooms = Array.isArray(config.rooms)
    ? config.rooms.map((rm) => ({
        id: rm.id,
        name: rm.name ?? rm.id,
        w: rm.w ?? 18,
        d: rm.d ?? 16,
        h: rm.h ?? 7.5,
        isDungeon: Boolean(rm.isDungeon),
        spawn: Array.isArray(rm.spawn) ? [rm.spawn[0], rm.spawn[1]] : [0, 0],
        portals: Array.isArray(rm.portals)
          ? rm.portals.map((p) => ({
              to: p.to === undefined ? null : p.to,
              x: p.x ?? 0,
              z: p.z ?? 0,
              radius: p.radius ?? 2.0,
              locked: Boolean(p.locked),
              returnPos: Array.isArray(p.returnPos) ? [p.returnPos[0], p.returnPos[1]] : null,
            }))
          : [],
      }))
    : [];
  const overworldPortals = Array.isArray(config.overworldPortals)
    ? config.overworldPortals.map((p) => ({
        to: p.to,
        x: p.x ?? 0,
        z: p.z ?? 0,
        radius: p.radius ?? 2.35,
        label: p.label ?? p.to,
        locked: Boolean(p.locked),
        returnPos: Array.isArray(p.returnPos) ? [p.returnPos[0], p.returnPos[1]] : null,
      }))
    : [];
  const interactables = Array.isArray(config.interactables)
    ? config.interactables.map((it, i) => ({
        id: it.id ?? `obj_${i}`,
        kind: it.kind ?? 'chest',
        room: it.room === undefined ? null : it.room,
        x: it.x ?? 0,
        z: it.z ?? 0,
      }))
    : [];

  return {
    bounds,
    biomes,
    arenas,
    river,
    barriers,
    rooms,
    overworldPortals,
    interactables,
    hillAmp: config.hillAmp ?? 0.24,
  };
}

export function riverCenterZ(spec, x) {
  if (!spec.river) return null;
  return spec.river.baseZ + Math.sin(x * spec.river.freq) * spec.river.amp;
}

export function sampleBiomeAt(spec, x, z) {
  let best = null;
  for (let i = 0; i < spec.biomes.length; i++) {
    const bm = spec.biomes[i];
    const [x0, x1, z0, z1] = bm.rect;
    if (x >= x0 && x <= x1 && z >= z0 && z <= z1) {
      if (!best || bm.priority >= best.priority) best = bm;
    }
  }

  let h = (best ? best.baseHeight : 0) +
    Math.sin(x * 0.085) * Math.cos(z * 0.09) * spec.hillAmp;
  let surface = best ? best.surface : 'grass';

  for (let i = 0; i < spec.arenas.length; i++) {
    const ar = spec.arenas[i];
    const d = Math.hypot(x - ar.x, z - ar.z);
    const mask = 1 - smoothstep(ar.radius, ar.radius + 3.2, d);
    if (mask > 0.01) {
      h = Math.max(h * (1 - mask), mask * ar.height);
      if (mask > 0.5) surface = 'stone';
    }
    if (ar.ramp) {
      const r = ar.ramp;
      if (x >= r.minX && x <= r.maxX && z >= Math.min(r.minZ, r.maxZ) && z <= Math.max(r.minZ, r.maxZ)) {
        const rz = smoothstep(r.maxZ, r.minZ, z);
        h = Math.max(h, rz * ar.height);
        surface = 'stone';
      }
    }
  }

  let walkH = h;
  let inRiver = false;
  if (spec.river) {
    const rz = riverCenterZ(spec, x);
    const rDist = Math.abs(z - rz);
    if (rDist < spec.river.halfWidth + 1.6) {
      const carve = 1 - smoothstep(spec.river.halfWidth * 0.65, spec.river.halfWidth + 1.6, rDist);
      h -= carve * spec.river.carveDepth;
      walkH = h;
    }
    const crossing = spec.river.crossings.find((c) => x >= c.minX && x <= c.maxX);
    if (crossing && rDist <= spec.river.halfWidth + 0.9) {
      if (crossing.deckY !== null) {
        const t = rDist / Math.max(0.1, spec.river.halfWidth + 0.9);
        walkH = Math.max(h, crossing.deckY + Math.cos(Math.min(1, t) * Math.PI * 0.5) * 0.34);
        surface = 'wood';
      }
    } else if (rDist < spec.river.halfWidth) {
      inRiver = true;
    }
  }

  return {
    biomeId: best ? best.id : 'default',
    biomeName: best ? best.name : 'Default Zone',
    climate: best ? best.climate : 'temperate',
    terrainHeight: h,
    walkHeight: walkH,
    surface,
    inRiver,
  };
}

export function clampToWalkable(spec, x, z, opts = {}) {
  const r = opts.radius ?? 0.65;
  const roomId = opts.roomId ?? null;
  if (roomId !== null) {
    const rm = spec.rooms.find((m) => m.id === roomId);
    if (!rm) return [x, z];
    const hw = rm.w * 0.5 - 0.55 - r;
    const hd = rm.d * 0.5 - 0.65 - r;
    let nx = Math.max(-hw, Math.min(hw, x));
    let nz = Math.max(-hd, Math.min(hd, z));
    for (const br of spec.barriers) {
      if (!br.open && br.roomId === roomId && nx >= br.minX && nx <= br.maxX && nz < br.z + r) {
        nz = br.z + r;
      }
    }
    return [nx, nz];
  }

  const b = spec.bounds;
  let nx = Math.max(b.minX + r, Math.min(b.maxX - r, x));
  let nz = Math.max(b.minZ + r, Math.min(b.maxZ - r, z));

  if (spec.river) {
    const onCrossing = spec.river.crossings.some((c) => nx >= c.minX && nx <= c.maxX);
    if (!onCrossing) {
      const rz = riverCenterZ(spec, nx);
      const dz = nz - rz;
      const minD = spec.river.halfWidth + r;
      if (Math.abs(dz) < minD) {
        nz = dz >= 0 ? rz + minD : rz - minD;
      }
    }
  }

  const openOverrides = opts.openBarriers || {};
  for (const br of spec.barriers) {
    if (br.roomId) continue;
    const isOpen = openOverrides[br.id] !== undefined ? Boolean(openOverrides[br.id]) : br.open;
    if (isOpen) continue;
    if (nx >= br.minX && nx <= br.maxX) {
      const minInner = br.keepInsideZ ?? (br.z - 2.4);
      if (nz < br.z + r && nz > minInner) nz = br.z + r;
    }
  }
  return [nx, nz];
}

export function findPortalPath(spec, fromRoom = null, toRoom = null, opts = {}) {
  const start = fromRoom ?? null;
  const goal = toRoom ?? null;
  if (start === goal) {
    return { reachable: true, hops: 0, rooms: [start], steps: [] };
  }
  const ignoreLocked = Boolean(opts.ignoreLocked);
  const adj = new Map();
  const addEdge = (a, b, portalPos, locked) => {
    if (locked && !ignoreLocked) return;
    if (!adj.has(a)) adj.set(a, []);
    adj.get(a).push({ to: b, portalPos });
  };

  for (const p of spec.overworldPortals) {
    addEdge(null, p.to, [p.x, p.z], p.locked);
  }
  for (const rm of spec.rooms) {
    for (const p of rm.portals) {
      addEdge(rm.id, p.to, [p.x, p.z], p.locked);
    }
  }

  const queue = [{ room: start, rooms: [start], steps: [] }];
  const visited = new Set([start]);
  while (queue.length > 0) {
    const cur = queue.shift();
    const edges = adj.get(cur.room) || [];
    for (const e of edges) {
      if (visited.has(e.to)) continue;
      const nextRooms = cur.rooms.concat(e.to);
      const nextSteps = cur.steps.concat({ from: cur.room, to: e.to, portalPos: e.portalPos });
      if (e.to === goal) {
        return { reachable: true, hops: nextSteps.length, rooms: nextRooms, steps: nextSteps };
      }
      visited.add(e.to);
      queue.push({ room: e.to, rooms: nextRooms, steps: nextSteps });
    }
  }
  return { reachable: false, hops: -1, rooms: [], steps: [] };
}

export function validateWorldGraph(spec) {
  const errors = [];
  const warnings = [];
  const roomIds = new Set(spec.rooms.map((r) => r.id));
  const b = spec.bounds;

  // 1. Validate overworld portals
  let portalCount = spec.overworldPortals.length;
  for (const p of spec.overworldPortals) {
    if (!roomIds.has(p.to)) {
      errors.push(`Overworld portal target missing room: "${p.to}"`);
    }
    if (p.x < b.minX || p.x > b.maxX || p.z < b.minZ || p.z > b.maxZ) {
      errors.push(`Overworld portal to "${p.to}" out of world bounds: (${p.x}, ${p.z})`);
    }
    if (sampleBiomeAt(spec, p.x, p.z).inRiver) {
      warnings.push(`Overworld portal to "${p.to}" sits inside uncrossed river: (${p.x}, ${p.z})`);
    }
  }

  // 2. Validate interior rooms & portals
  for (const rm of spec.rooms) {
    const hw = rm.w * 0.5;
    const hd = rm.d * 0.5;
    if (Math.abs(rm.spawn[0]) > hw || Math.abs(rm.spawn[1]) > hd) {
      errors.push(`Room "${rm.id}" spawn (${rm.spawn[0]}, ${rm.spawn[1]}) outside [${rm.w}x${rm.d}]`);
    }
    for (const p of rm.portals) {
      portalCount++;
      if (p.to !== null && !roomIds.has(p.to)) {
        errors.push(`Room "${rm.id}" portal target missing room: "${p.to}"`);
      }
      if (Math.abs(p.x) > hw || Math.abs(p.z) > hd) {
        errors.push(`Room "${rm.id}" portal to "${p.to}" outside room bounds: (${p.x}, ${p.z})`);
      }
    }
    const path = findPortalPath(spec, null, rm.id, { ignoreLocked: true });
    if (!path.reachable) {
      errors.push(`Room "${rm.id}" is unreachable from overworld`);
    }
  }

  // 3. Validate interactables
  for (const it of spec.interactables) {
    if (it.room === null) {
      if (it.x < b.minX || it.x > b.maxX || it.z < b.minZ || it.z > b.maxZ) {
        errors.push(`Interactable "${it.id}" outside overworld bounds: (${it.x}, ${it.z})`);
      } else if (sampleBiomeAt(spec, it.x, it.z).inRiver) {
        warnings.push(`Interactable "${it.id}" sits inside uncrossed river: (${it.x}, ${it.z})`);
      }
    } else if (!roomIds.has(it.room)) {
      errors.push(`Interactable "${it.id}" references missing room: "${it.room}"`);
    } else {
      const rm = spec.rooms.find((r) => r.id === it.room);
      if (Math.abs(it.x) > rm.w * 0.5 || Math.abs(it.z) > rm.d * 0.5) {
        errors.push(`Interactable "${it.id}" outside room "${it.room}" bounds: (${it.x}, ${it.z})`);
      }
    }
  }

  // 4. Check overworld portal spawn against closed barriers
  for (const br of spec.barriers) {
    if (br.open || br.roomId) continue;
    for (const p of spec.overworldPortals) {
      if (p.x >= br.minX && p.x <= br.maxX && Math.abs(p.z - br.z) < 0.75) {
        warnings.push(`Overworld portal "${p.to}" overlaps closed barrier "${br.id}"`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    stats: {
      biomeCount: spec.biomes.length,
      roomCount: spec.rooms.length,
      portalCount,
      interactableCount: spec.interactables.length,
    },
  };
}

/**
 * Computes structural portal-graph connectivity metrics from the overworld (`null`).
 */
export function computeWorldConnectivityMetrics(spec) {
  const biomes = Array.isArray(spec?.biomes) ? spec.biomes : [];
  const rooms = Array.isArray(spec?.rooms) ? spec.rooms : [];
  const overworldPortals = Array.isArray(spec?.overworldPortals) ? spec.overworldPortals : [];
  const roomIds = new Set(rooms.map((r) => r.id));

  const adj = new Map();
  let portalCount = 0;
  const addEdge = (from, to) => {
    portalCount++;
    if (to !== null && !roomIds.has(to)) return;
    if (!adj.has(from)) adj.set(from, []);
    adj.get(from).push(to);
  };

  for (const p of overworldPortals) {
    addEdge(null, p.to);
  }
  for (const rm of rooms) {
    const portals = Array.isArray(rm.portals) ? rm.portals : [];
    for (const p of portals) {
      addEdge(rm.id, p.to === undefined ? null : p.to);
    }
  }

  const depths = new Map([[null, 0]]);
  const queue = [null];
  while (queue.length > 0) {
    const cur = queue.shift();
    const curDepth = depths.get(cur);
    const nextList = adj.get(cur) || [];
    for (const next of nextList) {
      if (!depths.has(next)) {
        depths.set(next, curDepth + 1);
        queue.push(next);
      }
    }
  }

  const reachableRooms = [];
  const unreachableRooms = [];
  let maxDepth = 0;
  for (const rm of rooms) {
    if (depths.has(rm.id)) {
      reachableRooms.push(rm.id);
      const d = depths.get(rm.id);
      if (d > maxDepth) maxDepth = d;
    } else {
      unreachableRooms.push(rm.id);
    }
  }

  const nodeCount = Math.max(1, 1 + rooms.length);
  const avgDegree = Number((portalCount / nodeCount).toFixed(4));

  return {
    biomeCount: biomes.length,
    roomCount: rooms.length,
    portalCount,
    reachableRooms,
    unreachableRooms,
    avgDegree,
    maxDepth,
    isFullyConnected: unreachableRooms.length === 0,
  };
}
