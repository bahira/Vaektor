// Pure deterministic simulation engine for Ashen Veil (zero DOM, zero host RNG).
// Authoritative rules shared by browser client, Node server, verifier, and balance harness.

export const ARENA_WIDTH = 768;
export const ARENA_HEIGHT = 512;
export const ARENA_BOUNDS = Object.freeze({ minX: 112, maxX: 655, minY: 190, maxY: 435 });
export const SHOT_BOUNDS = Object.freeze({ minX: 100, maxX: 670, minY: 175, maxY: 452 });

export const TICK_HZ = 60;
export const TICK_DT = 1 / TICK_HZ;
export const MATCH_DURATION_S = 120;

export const DASH_COOLDOWN = 0.78;
export const DASH_DURATION = 0.17;
export const RIPOSTE_WINDOW = 0.68;
export const PERFECT_DODGE_WINDOW = 0.14;

export const gear = Object.freeze({
  tunic: Object.freeze({ label: 'Tunique', color: '#507477', edge: '#9ac4b1', width: 11, guard: 0 }),
  plate: Object.freeze({ label: 'Cuirasse', color: '#39475d', edge: '#d7b47a', width: 16, guard: 8 }),
});

export const forms = Object.freeze({
  light: Object.freeze({ width: 0.89, height: 1.06 }),
  broad: Object.freeze({ width: 1.15, height: 1 }),
});

export const spells = Object.freeze({
  ember: Object.freeze({ speed: 435, range: 480, radius: 59, damage: 39, cooldown: 1.72, color: '#ff9d60', core: '#fff2bc' }),
  arcane: Object.freeze({ speed: 625, range: 540, radius: 36, damage: 30, cooldown: 1.28, color: '#91c0ff', core: '#e8f1ff' }),
});

export const weapons = Object.freeze({
  sword: Object.freeze({ reach: 105, damage: 16, cooldown: 0.46, windup: 0.075, push: 15 }),
  bow: Object.freeze({ reach: 330, damage: 19, cooldown: 0.54, windup: 0.12, push: 8 }),
});

export const skins = Object.freeze({
  standard: true,
  obsidian: true,
});

export const pveStyles = Object.freeze({
  balanced: Object.freeze({ id: 'balanced', parryBonus: 0, dashCdDelta: 0, dashDurBonus: 0, attackCdDelta: 0 }),
  warden: Object.freeze({ id: 'warden', parryBonus: 0.045, dashCdDelta: 0.16, dashDurBonus: 0, attackCdDelta: 0 }),
  vanguard: Object.freeze({ id: 'vanguard', parryBonus: 0, dashCdDelta: -0.14, dashDurBonus: 0.018, attackCdDelta: 0.065 }),
});

export const trophyColors = Object.freeze({
  silver: '#c5e3f8',
  gold: '#f8ca64',
  jade: '#6de5bd',
});

// Unified badge specification (aligned with docs/gdd/03-ashen-veil.md:102):
//   gold   (Sceau doré)       : 3+ personal deflections in a single match
//   silver (Éclat argenté)    : winning the weekly challenge
//   jade   (Rocaille de jade) : defeating the secret Jade Guardian boss
export const BADGE_RULES = Object.freeze({
  gold: Object.freeze({
    id: 'gold',
    label: 'Sceau doré',
    condition: 'personalDeflections >= 3',
    minDeflections: 3,
    color: '#f8ca64',
  }),
  silver: Object.freeze({
    id: 'silver',
    label: 'Éclat argenté',
    condition: 'weekly && won',
    color: '#c5e3f8',
  }),
  jade: Object.freeze({
    id: 'jade',
    label: 'Rocaille de jade',
    condition: 'jadeDefeated',
    color: '#6de5bd',
  }),
});

export const terrainLabels = Object.freeze({
  standard: 'Colisée',
  bridge: 'Pont étroit',
  pillars: 'Crypte à piliers',
  embers: 'Colisée des braises',
});

export const arenaVariants = Object.freeze(['standard', 'bridge', 'pillars', 'embers']);

// PvP coefficients leave the Crypte and Pacte weapon curves independent.
export const squadBalance = Object.freeze({ bowDamage: 0.85, emberCooldown: 0.88 });
export const squadTiming = Object.freeze({ attack: 0.15, cast: 0.15, dash: 0.11, parry: 0.09 });
export const squadLabels = Object.freeze(['J1', 'J2', 'IA A1', 'IA A2', 'J3', 'J4', 'IA B1', 'IA B2']);
export const skinSlots = Object.freeze(['J1', 'J2', 'J3', 'J4']);
export const skinLimit = 700 * 1024;

export const terrainPillars = Object.freeze([
  Object.freeze({ x: 342, y: 286 }),
  Object.freeze({ x: 426, y: 371 }),
]);

export const gateReach = 52;
export const worldGates = Object.freeze([
  Object.freeze({ id: 'crypt', label: 'Crypte · PvE', x: 205, y: 270 }),
  Object.freeze({ id: 'pact', label: 'Pacte · Duo IA', x: 384, y: 216 }),
  Object.freeze({ id: 'arena', label: 'Arène · 4v4', x: 563, y: 270 }),
]);

export const cryptEncounters = Object.freeze([
  Object.freeze({ title: 'Garde des cendres', hp: 100, x: 515, y: 300, pattern: '' }),
  Object.freeze({ title: 'Sentinelle des runes', hp: 130, x: 529, y: 245, pattern: 'burst' }),
  Object.freeze({ title: 'Veilleur du basalte', hp: 185, x: 510, y: 335, pattern: 'charge' }),
]);

export const secretSigil = Object.freeze({ x: 606, y: 397 });

export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const angleBetween = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
export const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
export const angleDelta = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

// Deterministic Mulberry32 PRNG (fully seeded, reproducible across runtimes).
export function createRng(seed = 1) {
  let state = (Number(seed) >>> 0) || 1;
  return function nextFloat() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function withinRadius(a, b, radius) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const squared = dx * dx + dy * dy;
  const limit = radius * radius;
  if (Math.abs(squared - limit) <= limit * Number.EPSILON * 4) {
    return distance(a, b) < radius;
  }
  return squared < limit;
}

export function segmentHits(target, arrow, x, y, radius) {
  const dx = arrow.x - x;
  const dy = arrow.y - y;
  const square = dx * dx + dy * dy;
  const t = square ? clamp(((target.x - x) * dx + (target.y - y) * dy) / square, 0, 1) : 0;
  return withinRadius({ x: x + t * dx, y: y + t * dy }, target, radius);
}

export function squadSweep(shot, x, y, unit, radius = 17) {
  const dx = x - shot.x;
  const dy = y - shot.y;
  const t = clamp(((unit.x - shot.x) * dx + (unit.y - shot.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return withinRadius({ x: shot.x + t * dx, y: shot.y + t * dy }, unit, radius);
}

export function rememberDodge(boss, inside) {
  return inside && boss.warning && boss.timer > 0 && boss.timer <= PERFECT_DODGE_WINDOW ? boss.warning : null;
}

export function grantRiposte(hero, warning, inside) {
  if (inside || hero.dodgeThreat !== warning) return false;
  hero.dodgeThreat = null;
  hero.riposte = RIPOSTE_WINDOW;
  return true;
}

export function walk(actor, x, y, amount) {
  const length = Math.max(1, Math.hypot(x, y));
  actor.x = clamp(actor.x + (x / length) * amount, ARENA_BOUNDS.minX, ARENA_BOUNDS.maxX);
  actor.y = clamp(actor.y + (y / length) * amount, ARENA_BOUNDS.minY, ARENA_BOUNDS.maxY);
}

export function separate(hero, boss, gap) {
  const dx = hero.x - boss.x;
  const dy = hero.y - boss.y;
  if (!withinRadius(hero, boss, gap)) return;
  const length = Math.hypot(dx, dy);
  const x = length ? dx / length : 1;
  const y = length ? dy / length : 0;
  walk(hero, x, y, (gap - length) / 2);
  walk(boss, -x, -y, Math.max(0, gap - distance(hero, boss)));
  walk(hero, x, y, Math.max(0, gap - distance(hero, boss)));
}

export function dangerAt(actor, boss, warning) {
  if (warning.kind === 'burst') return withinRadius(actor, warning, warning.radius);
  const origin = Number.isFinite(warning.x) && Number.isFinite(warning.y) ? warning : boss;
  return withinRadius(actor, origin, warning.radius) && Math.abs(angleDelta(angleBetween(origin, actor), warning.angle)) < 0.59;
}

export function equip(hero, slot, choice) {
  const options = { armor: gear, form: forms, weapon: weapons, skin: skins }[slot];
  if (!options || !Object.hasOwn(options, choice)) return false;
  hero[slot] = choice;
  return true;
}

export function makeGame(mode = 'crypt') {
  const duel = mode === 'duel';
  const maxHp = duel ? 165 : 230;
  return {
    mode,
    clock: 0,
    roundTime: 0,
    started: false,
    hero: {
      x: 235,
      y: 360,
      hp: 100,
      shownHp: 100,
      flinch: 0,
      angle: 0,
      form: 'light',
      skin: 'standard',
      armor: 'tunic',
      weapon: 'sword',
      swordXP: 0,
      bowXP: 0,
      attack: 0,
      spellCooldown: 0,
      parryLeft: 0,
      parryCooldown: 0,
      parryHeld: false,
      coverCooldown: 0,
      strike: null,
      dash: 0,
      dashLeft: 0,
      dodgeThreat: null,
      riposte: 0,
      moving: false,
    },
    boss: {
      x: 511,
      y: 278,
      hp: maxHp,
      shownHp: maxHp,
      maxHp,
      flinch: 0,
      pushX: 0,
      pushY: 0,
      angle: Math.PI,
      form: 'broad',
      armor: 'plate',
      weapon: 'sword',
      attack: 0,
      timer: 1.5,
      warning: null,
      patterns: 0,
      moving: false,
    },
    effects: [],
    arrows: [],
    cues: [],
  };
}

export function nearestWorldGate(hero) {
  return worldGates.find((gate) => withinRadius(hero, gate, gateReach)) ?? null;
}

export function canEnterSecret(state) {
  return Boolean(state?.cryptStage === 1 && state?.cryptWon && distance(state.hero, secretSigil) < 55);
}

export function stepWorld(game, x, y, dt = TICK_DT) {
  const hero = game.hero;
  game.clock += dt;
  hero.moving = Boolean(x || y);
  if (hero.moving) {
    hero.angle = Math.atan2(y, x);
    walk(hero, x, y, 192 * dt);
  }
}

function applyDuelDamage(game, target, amount, source) {
  const dealt = Math.min(target.hp, amount);
  target.hp -= dealt;
  target.flinch = 0.13;
  game.effects.push({ kind: 'hit', x: target.x, y: target.y - 44, life: 0.58, value: dealt, source });
}

function applyDuelHit(game, weapon, dx, dy) {
  const { hero, boss } = game;
  if (boss.hp <= 0) return;
  const riposte = hero.riposte > 0;
  if (riposte) {
    hero.riposte = 0;
    game.cues.push('riposte');
  }
  applyDuelDamage(game, boss, Math.round(weapons[weapon].damage * (riposte ? 1.5 : 1)), riposte ? 'riposte' : weapon);
  boss.pushX = dx * weapons[weapon].push;
  boss.pushY = dy * weapons[weapon].push;
  hero[weapon + 'XP']++;
  game.cues.push('hit');
  if (!boss.hp) game.cues.push('win');
}

function releaseStrike(game, strike) {
  const { hero, boss } = game;
  const weapon = weapons[strike.weapon];
  const angle = strike.angle;
  hero.angle = angle;
  game.cues.push(strike.weapon);
  if (strike.weapon === 'bow') {
    game.arrows.push({ x: hero.x, y: hero.y, dx: Math.cos(angle), dy: Math.sin(angle), left: weapon.reach });
    return;
  }
  game.effects.push({ kind: 'slash', x: hero.x, y: hero.y, angle, life: 0.18 });
  if (!withinRadius(hero, boss, weapon.reach)) return;
  const targetAngle = angleBetween(hero, boss);
  if (Math.abs(angleDelta(angle, targetAngle)) < 0.9) {
    applyDuelHit(game, 'sword', Math.cos(targetAngle), Math.sin(targetAngle));
  }
}

function advanceFeedback(unit, dt) {
  unit.shownHp = Math.max(unit.hp, unit.shownHp - dt * 67);
  unit.flinch = Math.max(0, unit.flinch - dt);
}

function modeDifficulty(game) {
  return game.mode === 'duel' ? game.difficulty : 'normal';
}

export function tick(game, input = {}, dt = TICK_DT) {
  const { hero, boss } = game;
  const diff = modeDifficulty(game);
  const training = diff === 'training';
  const expert = diff === 'expert';
  game.cues.length = 0;
  game.clock += dt;
  game.effects = game.effects.filter((effect) => (effect.life -= dt) > 0);
  advanceFeedback(hero, dt);
  const pushRatio = boss.flinch ? Math.min(1, dt / boss.flinch) : 0;
  if (pushRatio) {
    const pushX = boss.pushX * pushRatio;
    const pushY = boss.pushY * pushRatio;
    const travel = Math.hypot(pushX, pushY);
    if (travel) walk(boss, pushX / travel, pushY / travel, travel);
    boss.pushX -= pushX;
    boss.pushY -= pushY;
  }
  advanceFeedback(boss, dt);
  if (hero.hp <= 0 || boss.hp <= 0) return;
  if (!game.started) {
    game.started = Boolean(input.x || input.y || input.attack || input.cast || input.parry || input.dash || boss.warning);
    if (!game.started) return;
  }
  game.roundTime += dt;
  hero.parryLeft = Math.max(0, hero.parryLeft - dt);
  hero.parryCooldown = Math.max(0, hero.parryCooldown - dt);
  hero.coverCooldown = Math.max(0, hero.coverCooldown - dt);
  if (input.cover && !hero.coverCooldown && game.pact && !game.coverSpent) {
    game.coverSpent = true;
    hero.coverCooldown = 8;
    game.cover = 2;
    game.cues.push('cover');
  }
  game.cover = Math.max(0, (game.cover || 0) - dt);
  if (input.parry && !hero.parryHeld && !hero.parryCooldown && !hero.dashLeft && !input.dash) {
    hero.guard = input.parry === 'shield' ? 'shield' : 'weapon';
    hero.parryLeft = (hero.guard === 'shield' ? 0.24 : 0.13) + (hero.pveStyle === 'warden' ? 0.045 : 0);
    hero.parryCooldown = hero.guard === 'shield' ? 1.6 : 1.1;
    if (input.aim) hero.angle = angleBetween(hero, input.aim);
    else if (!input.x && !input.y) hero.angle = angleBetween(hero, boss);
    hero.strike = null;
  }
  hero.parryHeld = Boolean(input.parry);
  hero.attack = Math.max(0, hero.attack - dt);
  hero.spellCooldown = Math.max(0, hero.spellCooldown - dt);
  hero.dash = Math.max(0, hero.dash - dt);
  hero.dashLeft = Math.max(0, hero.dashLeft - dt);
  hero.riposte = Math.max(0, hero.riposte - dt);
  const x = input.x || 0;
  const y = input.y || 0;
  hero.moving = Boolean(x || y);
  if (hero.moving && !hero.dashLeft) hero.angle = Math.atan2(y, x);
  if (input.dash && !hero.dash) {
    hero.strike = null;
    hero.dash = DASH_COOLDOWN + (hero.pveStyle === 'warden' ? 0.16 : hero.pveStyle === 'vanguard' ? -0.14 : 0);
    hero.dashLeft = DASH_DURATION + (hero.pveStyle === 'vanguard' ? 0.018 : 0);
    hero.dodgeThreat = rememberDodge(boss, Boolean(boss.warning && dangerAt(hero, boss, boss.warning)));
    game.cues.push('dash');
  }
  if (hero.dashLeft) {
    walk(hero, Math.cos(hero.angle), Math.sin(hero.angle), 595 * dt);
    if (Math.floor(game.clock * 60) % 3 === 0) game.effects.push({ kind: 'trail', x: hero.x, y: hero.y, life: 0.18 });
  } else if (hero.moving) {
    walk(hero, x, y, 192 * dt);
  }
  separate(hero, boss, game.mode === 'duel' ? 32 : 39);
  if (hero.strike) {
    hero.strike.remaining -= dt;
    if (hero.strike.remaining <= 0) {
      releaseStrike(game, hero.strike);
      hero.strike = null;
    }
  }
  if (input.attack && !hero.attack && !hero.dashLeft && !hero.parryLeft) {
    const weapon = weapons[hero.weapon];
    const angle = input.aim ? angleBetween(hero, input.aim) : hero.moving ? hero.angle : angleBetween(hero, boss);
    hero.angle = angle;
    hero.attack = weapon.cooldown + (hero.pveStyle === 'vanguard' ? 0.065 : 0);
    hero.strike = { weapon: hero.weapon, angle, remaining: weapon.windup };
    game.cues.push(hero.weapon === 'bow' ? 'drawBow' : 'windSword');
  }
  if (input.cast && !hero.spellCooldown && !hero.dashLeft && !hero.parryLeft) {
    const kind = Object.hasOwn(spells, input.cast) ? input.cast : 'ember';
    const spec = spells[kind];
    const angle = angleBetween(hero, boss);
    hero.angle = angle;
    hero.spellCooldown = spec.cooldown;
    game.arrows.push({ kind, x: hero.x, y: hero.y, dx: Math.cos(angle), dy: Math.sin(angle), left: spec.range });
    game.cues.push('cast');
  }
  game.arrows = game.arrows.filter((arrow) => {
    const spell = spells[arrow.kind];
    const travel = Math.min((spell?.speed ?? 720) * dt, arrow.left);
    const startX = arrow.x;
    const startY = arrow.y;
    arrow.x += arrow.dx * travel;
    arrow.y += arrow.dy * travel;
    arrow.left -= travel;
    if (arrow.hostile) {
      if (!segmentHits(hero, arrow, startX, startY, 22)) return arrow.left > 0;
      const facing = Math.abs(angleDelta(hero.angle, Math.atan2(-arrow.dy, -arrow.dx))) < (hero.guard === 'shield' ? 1.05 : 0.68);
      if (hero.parryLeft && facing) {
        game.cues.push(hero.guard === 'shield' ? 'block' : 'reflect');
        game.pactMessage = hero.guard === 'shield' ? 'Orbe bloquée.' : 'Orbe déviée vers le Champion.';
        if (hero.guard === 'shield') return false;
        const heading = angleBetween(hero, boss);
        Object.assign(arrow, { hostile: false, reflected: true, x: hero.x, y: hero.y, dx: Math.cos(heading), dy: Math.sin(heading), left: 520 });
        return true;
      }
      if (game.cover > 0 && game.coverActor?.hp > 0) {
        applyDuelDamage(game, game.coverActor, 16, 'enemy');
        game.cover = 0;
        game.cues.push('intercept');
        game.pactMessage = 'Le Veilleur a encaissé l’orbe pour toi.';
        return false;
      }
      game.pactMessage = hero.parryLeft ? 'Orbe hors angle.' : hero.parryCooldown ? 'Fenêtre de parade expirée.' : 'Orbe reçue avant la parade.';
      applyDuelDamage(game, hero, 24, 'enemy');
      game.cues.push('hurt');
      if (!hero.hp) game.cues.push('defeat');
      return false;
    }
    const struck = segmentHits(boss, arrow, startX, startY, 22);
    if (spell) {
      if (arrow.left > 0 && !struck) return true;
      if (struck) {
        arrow.x = boss.x;
        arrow.y = boss.y;
      }
      game.effects.push({ kind: 'spellBlast', spell: arrow.kind, x: arrow.x, y: arrow.y, life: 0.42 });
      if (withinRadius(arrow, boss, spell.radius)) {
        applyDuelDamage(game, boss, arrow.reflected ? 27 : spell.damage, 'magic');
        boss.pushX = arrow.dx * 12;
        boss.pushY = arrow.dy * 12;
        game.cues.push('hit');
        if (!boss.hp) game.cues.push('win');
      }
      return false;
    }
    if (struck) {
      applyDuelHit(game, 'bow', arrow.dx, arrow.dy);
      return false;
    }
    return arrow.left > 0;
  });
  if (boss.hp <= 0) return;
  const duel = game.mode === 'duel';
  boss.timer -= dt;
  boss.attack = Math.max(0, boss.attack - dt);
  if (boss.warning) {
    boss.moving = false;
    if (boss.timer <= 0) {
      boss.attack = 0.32;
      const orb = boss.warning.orb;
      if (orb) {
        const heading = angleBetween(boss, { x: boss.warning.x, y: boss.warning.y });
        game.arrows.push({ kind: 'arcane', hostile: true, x: boss.x, y: boss.y, dx: Math.cos(heading), dy: Math.sin(heading), left: 520 });
      }
      const inside = !orb && dangerAt(hero, boss, boss.warning);
      if (inside) {
        hero.strike = null;
        applyDuelDamage(game, hero, (boss.warning.charge ? 22 : boss.warning.kind === 'burst' ? 29 : 23) - gear[hero.armor].guard, 'enemy');
        game.cues.push('hurt');
        if (!hero.hp) game.cues.push('defeat');
      } else if (!orb && grantRiposte(hero, boss.warning, inside)) {
        game.cues.push('perfect');
        game.effects.push({ kind: 'perfect', x: hero.x, y: hero.y, life: 0.55 });
      }
      hero.dodgeThreat = null;
      if (!orb) game.effects.push({ ...boss.warning, kind: 'impact', shape: boss.warning.kind, life: 0.24 });
      if (boss.warning.charge) {
        const dx = boss.warning.x - boss.x;
        const dy = boss.warning.y - boss.y;
        walk(boss, dx, dy, Math.min(178, Math.hypot(dx, dy)));
        separate(hero, boss, 32);
      }
      boss.warning = null;
      boss.timer = duel ? (training ? 0.90 : expert ? 0.51 : 0.68) : 0.9;
    }
    return;
  }
  boss.angle = angleBetween(boss, hero);
  const range = distance(boss, hero);
  boss.moving = !boss.flinch && (range > 79 || duel);
  if (boss.moving) {
    const heading = duel && range < 117 ? boss.angle + (boss.patterns % 2 ? 1.6 : -1.6) : boss.angle;
    walk(boss, Math.cos(heading), Math.sin(heading), (duel ? (training ? 106 : expert ? 141 : 132) : 80) * dt);
    separate(hero, boss, duel ? 32 : 39);
  }
  if ((game.pact || game.trainingParry) && boss.timer <= 0) {
    const target = { kind: 'burst', orb: true, x: hero.x, y: hero.y, radius: 27, duration: game.pactStage === 1 ? 0.58 : 0.85 };
    boss.warning = target;
    boss.timer = target.duration;
    game.cues.push('warning');
    return;
  }
  const charge = game.drill === 'charge' || (duel && !game.drill && !training && range >= 137 && range < (expert ? 310 : 265));
  if (!boss.flinch && boss.timer <= 0 && (!duel || range < 137 || charge)) {
    game.cues.push('warning');
    const alternate = boss.patterns++ % 2 === 1;
    const burst = charge || (game.drill ? game.drill === 'burst' : alternate);
    boss.warning = burst
      ? { kind: 'burst', x: hero.x, y: hero.y, radius: charge ? 64 : 91, charge }
      : { kind: 'cone', x: boss.x, y: boss.y, radius: duel ? 136 : 153, angle: boss.angle };
    boss.timer = (charge ? 0.65 : burst ? 0.82 : duel ? 0.49 : 0.64) + (training ? 0.2 : expert ? -0.06 : 0);
    boss.warning.duration = boss.timer;
  }
}

export function resultOf(round) {
  if (round.boss.hp <= 0) return 1;
  if (round.hero.hp <= 0) return -1;
  return 0;
}

export function duelObservation(game) {
  const { hero, boss } = game;
  return {
    time: game.roundTime,
    hero: {
      x: hero.x,
      y: hero.y,
      hp: hero.hp,
      angle: hero.angle,
      weapon: hero.weapon,
      attack: hero.attack,
      dash: hero.dash,
      riposte: hero.riposte,
      spellCooldown: hero.spellCooldown,
    },
    projectiles: game.arrows.filter((a) => a.hostile).map(({ x, y, dx, dy }) => ({ x, y, dx, dy })),
    boss: {
      x: boss.x,
      y: boss.y,
      hp: boss.hp,
      warning: boss.warning ? { ...boss.warning, remaining: boss.timer } : null,
    },
  };
}

export function normalizeAction(action, spell = 'arcane') {
  const axis = (value) => (Number.isFinite(value) ? clamp(value, -1, 1) : 0);
  const x = axis(action?.x);
  const y = axis(action?.y);
  const length = Math.max(1, Math.hypot(x, y));
  const point = action?.aim;
  const aim = Number.isFinite(point?.x) && Number.isFinite(point?.y)
    ? { x: clamp(point.x, 0, ARENA_WIDTH), y: clamp(point.y, 0, ARENA_HEIGHT) }
    : undefined;
  const validSpell = Object.hasOwn(spells, spell) ? spell : 'arcane';
  return {
    x: x / length,
    y: y / length,
    aim,
    attack: action?.attack === true,
    dash: action?.dash === true,
    cover: action?.cover === true,
    parry: action?.parry === true ? (action.guard === 'shield' ? 'shield' : 'weapon') : (action?.parry === 'shield' || action?.parry === 'weapon' ? action.parry : undefined),
    cast: action?.cast === true ? validSpell : (Object.hasOwn(spells, action?.cast) ? action.cast : undefined),
  };
}

export function practiceAgent({ hero, boss }) {
  const dx = boss.x - hero.x;
  const dy = boss.y - hero.y;
  const range = Math.max(1, Math.hypot(dx, dy));
  const warning = boss.warning;
  if (warning && warning.remaining < 0.50 && dangerAt(hero, boss, warning)) {
    let choice = { x: 0, y: 0 };
    let best = -Infinity;
    for (let i = 0; i < 16; i++) {
      const angle = (i * Math.PI) / 8;
      const x = Math.cos(angle);
      const y = Math.sin(angle);
      const landing = {
        x: clamp(hero.x + x * 95, ARENA_BOUNDS.minX, ARENA_BOUNDS.maxX),
        y: clamp(hero.y + y * 95, ARENA_BOUNDS.minY, ARENA_BOUNDS.maxY),
      };
      const safe = !dangerAt(landing, boss, warning);
      const travel = Math.hypot(landing.x - hero.x, landing.y - hero.y);
      const position = Math.hypot(landing.x - boss.x, landing.y - boss.y);
      const target = hero.weapon === 'bow' ? 200 : 75;
      const score = (safe ? 500 : 0) + Math.min(75, travel) - 0.7 * Math.abs(target - position);
      if (score > best) {
        best = score;
        choice = { x, y };
      }
    }
    return { ...choice, dash: hero.dash <= 0 && warning.remaining <= 0.17 };
  }
  const ranged = hero.weapon === 'bow';
  const preferred = ranged ? 207 : 72;
  const move = range > preferred + 12 ? 1 : range < preferred - 12 ? -1 : 0;
  return {
    x: (dx / range) * move,
    y: (dy / range) * move,
    aim: boss,
    attack: range < (ranged ? 289 : 94),
    cast: range < (ranged ? 330 : 155) && hero.spellCooldown <= 0,
  };
}

export function tacticalPartner(observation, order) {
  const proposal = practiceAgent(observation);
  if (order === 'auto' || observation.boss.warning) return proposal;
  const { hero, boss } = observation;
  const dx = boss.x - hero.x;
  const dy = boss.y - hero.y;
  const gap = Math.max(1, Math.hypot(dx, dy));
  if (order === 'attack') return { ...proposal, x: gap > 135 ? dx / gap : 0, y: gap > 135 ? dy / gap : 0 };
  const retreat = gap < 225 ? -1 : gap > 265 ? 1 : 0;
  return { ...proposal, x: (dx / gap) * retreat, y: (dy / gap) * retreat };
}

export function simulateBracketMatch(challenger, champion) {
  const duel = makeGame('duel');
  duel.difficulty = 'normal';
  duel.hero.weapon = 'bow';
  let action = {};
  for (let frame = 0; frame < 2400 && duel.hero.hp > 0 && duel.boss.hp > 0; frame++) {
    if (frame % 4 === 0) action = normalizeAction(practiceAgent(duelObservation(duel)), 'arcane');
    tick(duel, action, TICK_DT);
  }
  return duel.boss.hp <= 0 || (duel.hero.hp > 0 && duel.hero.hp / 100 > duel.boss.hp / duel.boss.maxHp) ? challenger : champion;
}

export function bufferSquadActions(unit, action, dt) {
  const buffer = (unit.buffer ??= {});
  for (const key of Object.keys(squadTiming)) {
    const held = Boolean(action?.[key]);
    const state = (buffer[key] ??= { held: false, left: 0, value: undefined });
    state.left = held && !state.held ? squadTiming[key] : Math.max(0, state.left - dt);
    state.held = held;
    if (held) state.value = action[key];
  }
  return buffer;
}

export function emberZone(time) {
  const index = Math.floor(time / 12);
  return { x: [273, 384, 495][index % 3], y: index % 2 ? 274 : 371 };
}

export function applySquadTerrain(match, variant = 'standard') {
  const validVariant = arenaVariants.includes(variant) ? variant : 'standard';
  match.variant = validVariant;
  if (validVariant === 'bridge') {
    for (const unit of match.fighters) {
      const offset = (unit.slot % 2) ? 149 : 118; // sword frontline, bow backline
      unit.x = unit.team ? 384 + offset : 384 - offset;
      unit.y = 293 + Math.floor(unit.slot / 2) * 56;
    }
  }
  return match;
}

export function weekConfig(date = new Date()) {
  const days = Math.floor(date.getTime() / 86400000);
  const monday = days - ((days + 3) % 7);
  const number = Math.floor((monday - 4) / 7);
  return {
    key: new Date(monday * 86400000).toISOString().slice(0, 10),
    variant: ['bridge', 'pillars', 'embers'][((number % 3) + 3) % 3],
    bow: number % 2 === 0,
  };
}

export function ghostObservation(unit, target, match) {
  const threat = match.shots.some((shot) => shot.team !== unit.team && shot.kind && distance(unit, shot) < 64);
  return { range: Math.min(4, Math.floor(distance(unit, target) / 60)), threat };
}

export function makeGhostPolicy(ghostProfile, fallbackAi = squadAI) {
  const profile = Array.isArray(ghostProfile) ? ghostProfile : [];
  return function ghostPolicy(unit, target, match) {
    if (!profile.length) return fallbackAi(unit, target, match);
    const { range, threat } = ghostObservation(unit, target, match);
    const candidates = profile.filter((entry) => entry.range === range && entry.threat === threat);
    const pool = candidates.length ? candidates : profile;
    const chosen = pool[(Math.floor(match.time * 5) + unit.slot) % pool.length];
    const angle = angleBetween(unit, target);
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    return normalizeAction(
      {
        x: dx * chosen.forward - dy * chosen.side,
        y: dy * chosen.forward + dx * chosen.side,
        aim: target,
        attack: chosen.attack,
        dash: chosen.dash,
        cast: Boolean(chosen.cast),
        parry: threat && Boolean(chosen.parry),
        guard: chosen.parry,
      },
      chosen.cast === 'ember' ? 'ember' : 'arcane',
    );
  };
}

const MODE_ROSTERS = Object.freeze({
  '1v1': Object.freeze([
    Object.freeze({ label: 'J1', team: 0, slot: 0, human: true, y: 312 }),
    Object.freeze({ label: 'J3', team: 1, slot: 0, human: true, y: 312 }),
  ]),
  '2v2': Object.freeze([
    Object.freeze({ label: 'J1', team: 0, slot: 0, human: true, y: 266 }),
    Object.freeze({ label: 'IA A1', team: 0, slot: 1, human: false, y: 356 }),
    Object.freeze({ label: 'J3', team: 1, slot: 0, human: true, y: 266 }),
    Object.freeze({ label: 'IA B1', team: 1, slot: 1, human: false, y: 356 }),
  ]),
  '4v4': Object.freeze(
    squadLabels.map((label, index) => {
      const slot = index % 4;
      const team = Math.floor(index / 4);
      return Object.freeze({ label, team, slot, human: slot < 2, y: 224 + slot * 62 });
    }),
  ),
});

function createFighterFromSpec(spec, loadout = null) {
  const base = makeGame('duel').hero;
  const fighter = {
    ...base,
    label: spec.label,
    team: spec.team,
    slot: spec.slot,
    human: spec.human,
    maxHp: 100,
    x: spec.team ? 566 : 202,
    y: spec.y,
    angle: spec.team ? Math.PI : 0,
    weapon: spec.slot % 2 ? 'bow' : 'sword',
    poseStrike: 0,
    armor: spec.slot % 2 ? 'tunic' : 'plate',
    form: spec.slot % 2 ? 'light' : 'broad',
    pending: null,
    personalDeflections: 0,
  };
  if (loadout && typeof loadout === 'object') {
    for (const slotName of ['weapon', 'armor', 'form', 'skin']) {
      if (loadout[slotName] !== undefined) equip(fighter, slotName, loadout[slotName]);
    }
  }
  return fighter;
}

export function makeSquad(practice = true) {
  return createSquadMatch({ mode: '4v4', practice, variant: 'standard' });
}

export function createSquadMatch(opts = {}) {
  const mode = opts.mode === '1v1' || opts.mode === '2v2' || opts.mode === '4v4' ? opts.mode : '4v4';
  const roster = MODE_ROSTERS[mode];
  const seed = (Number(opts.seed) >>> 0) || 1;
  const tickMs = Number.isFinite(opts.tickMs) && opts.tickMs > 0 ? opts.tickMs : 1000 / TICK_HZ;
  const loadouts = opts.loadouts && typeof opts.loadouts === 'object' ? opts.loadouts : {};
  const rng = createRng(seed);

  const fighters = roster.map((spec) => createFighterFromSpec(spec, loadouts[spec.label] ?? null));

  const match = {
    mode,
    seed,
    tickMs,
    dt: tickMs / 1000,
    frame: 0,
    variant: 'standard',
    view: opts.view ?? 'J1',
    insignia: opts.insignia ?? 'none',
    fighters,
    practice: opts.practice !== false,
    weekly: opts.weekly ?? null,
    ghost: Boolean(opts.ghost),
    jadeDefeated: Boolean(opts.jadeDefeated),
    policies: opts.policies && typeof opts.policies === 'object' ? { ...opts.policies } : undefined,
    shots: [],
    effects: [],
    cues: [],
    time: 0,
    result: null,
    deflections: 0,
    combos: 0,
    intercepts: 0,
  };

  if (opts.weekly) {
    const cfg = typeof opts.weekly === 'object' ? opts.weekly : weekConfig();
    match.weekly = cfg.key;
    applySquadTerrain(match, cfg.variant);
    const j1 = match.fighters[0];
    if (j1) {
      j1.weapon = cfg.bow ? 'bow' : 'sword';
      j1.armor = cfg.bow ? 'tunic' : 'plate';
      j1.form = cfg.bow ? 'light' : 'broad';
    }
    if (cfg.bow) {
      const a1 = match.fighters.find((u) => u.label === 'IA A1');
      const b1 = match.fighters.find((u) => u.label === 'IA B1');
      if (a1) a1.weapon = 'bow';
      if (b1) b1.weapon = 'bow';
    }
  } else {
    applySquadTerrain(match, opts.variant ?? 'standard');
  }

  // Optional deterministic spawn jitter applied AFTER terrain placement so bridge/pillars seeds diverge cleanly.
  if (opts.randomizePositions) {
    for (const unit of match.fighters) {
      unit.x = clamp(unit.x + (rng() - 0.5) * 28, ARENA_BOUNDS.minX, ARENA_BOUNDS.maxX);
      const minY = match.variant === 'bridge' ? 278 : ARENA_BOUNDS.minY;
      const maxY = match.variant === 'bridge' ? 374 : ARENA_BOUNDS.maxY;
      unit.y = clamp(unit.y + (rng() - 0.5) * 28, minY, maxY);
      if (match.variant === 'pillars') {
        for (const pillar of terrainPillars) {
          const dxp = unit.x - pillar.x;
          const dyp = unit.y - pillar.y;
          const distP = Math.hypot(dxp, dyp);
          if (distP < 36.2) {
            const pushAngle = distP > 1e-6 ? Math.atan2(dyp, dxp) : (unit.team === 0 ? Math.PI : 0);
            unit.x = clamp(pillar.x + Math.cos(pushAngle) * 36.2, ARENA_BOUNDS.minX, ARENA_BOUNDS.maxX);
            unit.y = clamp(pillar.y + Math.sin(pushAngle) * 36.2, ARENA_BOUNDS.minY, ARENA_BOUNDS.maxY);
          }
        }
      }
    }
  }

  if (opts.ghost && Array.isArray(opts.ghostProfile) && opts.ghostProfile.length > 0) {
    match.policies = { ...(match.policies ?? {}), J3: makeGhostPolicy(opts.ghostProfile) };
    const j3 = match.fighters.find((u) => u.label === 'J3');
    if (j3 && opts.ghostWeapon) equip(j3, 'weapon', opts.ghostWeapon === 'bow' ? 'bow' : 'sword');
  }

  return match;
}

export function lockSquadTarget(unit, enemies, action) {
  const ordered = enemies
    .filter((enemy) => distance(unit, enemy) <= 345)
    .sort((a, b) => distance(unit, a) - distance(unit, b));
  const current = ordered.findIndex((enemy) => enemy.label === unit.locked);
  if (action?.unlock || action?.lock === 'clear') {
    unit.locked = null;
  } else if (action?.lock === 'prev' && ordered.length) {
    unit.locked = ordered[(current - 1 + ordered.length) % ordered.length]?.label ?? null;
  } else if (action?.lock || action?.pick) {
    const pickLabel = action.pick || (typeof action.lock === 'string' && action.lock !== 'next' ? action.lock : null);
    const chosen = pickLabel
      ? ordered.find((enemy) => enemy.label === pickLabel)
      : ordered[(current + 1) % ordered.length];
    unit.locked = chosen?.label ?? null;
  } else if (current < 0) {
    unit.locked = null;
  }
  return enemies.find((enemy) => enemy.label === unit.locked) ?? null;
}

export function commandCompanion(match, unit, active, action) {
  const ally = active
    .filter((friend) => friend.team === unit.team && !friend.human && !friend.coverLeft)
    .sort((first, second) => distance(first, unit) - distance(second, unit))[0];
  if (!ally || unit.coverCooldown > 0) return;
  const protectedUnit = action.protect === undefined
    ? unit
    : active.find((friend) => friend.team === unit.team && friend.label === action.protect);
  const focus = active.find((enemy) => enemy.team !== unit.team && enemy.label === unit.locked);
  if ((action.order === 'focus' && !focus) || (!action.order && !protectedUnit)) return;
  unit.coverCooldown = 8;
  if (action.order) {
    ally.order = action.order;
    ally.orderLeft = 2.5;
    ally.orderTarget = focus?.label;
  } else {
    ally.orderLeft = 0;
    ally.coverLeft = 2;
    ally.protect = protectedUnit.label;
  }
  match.effects.push({ kind: 'perfect', x: ally.x, y: ally.y, life: 0.4 });
  match.cues.push({ kind: 'cover', unit: unit.label });
}

export function squadPads() {
  return Array.from(globalThis.navigator?.getGamepads?.() ?? []).filter(Boolean);
}

export function squadAI(unit, target, match) {
  if (unit.orderLeft > 0 && unit.order === 'focus') {
    target = match.fighters.find((enemy) => enemy.hp > 0 && enemy.label === unit.orderTarget) ?? target;
  }
  const gap = distance(unit, target);
  const dx = (target.x - unit.x) / Math.max(1, gap);
  const dy = (target.y - unit.y) / Math.max(1, gap);
  const protectedUnit = unit.coverLeft > 0 && match.fighters.find((friend) => friend.label === unit.protect && friend.hp > 0);
  if (protectedUnit) {
    const incoming = match.shots
      .filter((shot) => {
        if (shot.team === unit.team || !shot.kind) return false;
        const x = protectedUnit.x - shot.x;
        const y = protectedUnit.y - shot.y;
        const forward = x * shot.dx + y * shot.dy;
        return forward > 0 && forward < 270 && Math.abs(x * shot.dy - y * shot.dx) < 31;
      })
      .sort((a, b) => distance(a, protectedUnit) - distance(b, protectedUnit))[0];
    const towardX = incoming ? -incoming.dx : dx;
    const towardY = incoming ? -incoming.dy : dy;
    const point = { x: protectedUnit.x + towardX * 35, y: protectedUnit.y + towardY * 35 };
    const length = Math.max(12, distance(unit, point));
    return { x: (point.x - unit.x) / length, y: (point.y - unit.y) / length, aim: target };
  }
  if (unit.orderLeft > 0 && unit.order === 'retreat') return { x: -dx, y: -dy, aim: target };
  const preferred = unit.weapon === 'bow' ? 214 : 78;
  const move = gap > preferred + 14 ? 1 : gap < preferred - 24 ? -1 : 0;
  // Mirror-symmetric strafe around x = 384 so Team A and Team B don't drift toward opposite walls.
  const strafeSign = (unit.team === 0 ? -1 : 1) * (unit.slot % 2 === 0 ? 1 : -1);
  let steerX = dx * move - dy * 0.22 * strafeSign;
  let steerY = dy * move + dx * 0.22 * strafeSign;
  // Smooth tangential pillar avoidance so melee units flank instead of stalling against pillars.
  if (match.variant === 'pillars') {
    for (const pillar of terrainPillars) {
      const toPillarX = pillar.x - unit.x;
      const toPillarY = pillar.y - unit.y;
      const pDist = Math.hypot(toPillarX, toPillarY);
      if (pDist < 70 && toPillarX * dx + toPillarY * dy > 10) {
        const px = toPillarX / Math.max(1, pDist);
        const py = toPillarY / Math.max(1, pDist);
        // Perpendicular options: (-py, px) and (py, -px); pick the clearer side toward the target / arena center.
        const t1x = -py;
        const t1y = px;
        const t2x = py;
        const t2y = -px;
        const s1 = t1x * dx + t1y * dy + (1 - Math.abs((unit.y + t1y * 40 - 312) / 160)) * 0.15;
        const s2 = t2x * dx + t2y * dy + (1 - Math.abs((unit.y + t2y * 40 - 312) / 160)) * 0.15;
        const chosenX = s1 >= s2 ? t1x : t2x;
        const chosenY = s1 >= s2 ? t1y : t2y;
        const weight = clamp((70 - pDist) / 40, 0.35, 1.0);
        steerX += chosenX * weight;
        steerY += chosenY * weight;
      }
    }
  }
  const steerLen = Math.hypot(steerX, steerY);
  if (steerLen > 1) {
    steerX /= steerLen;
    steerY /= steerLen;
  }
  const incoming = match.shots.some((shot) => shot.team !== unit.team && shot.kind && distance(shot, unit) < 39);
  const needsCover =
    unit.human &&
    (unit.coverCooldown ?? 0) <= 0 &&
    match.shots.some((shot) => {
      if (!shot.kind || shot.team === unit.team) return false;
      const rx = unit.x - shot.x;
      const ry = unit.y - shot.y;
      const forward = rx * shot.dx + ry * shot.dy;
      const perp = Math.abs(rx * shot.dy - ry * shot.dx);
      return forward > 0 && forward < 210 && perp < 36;
    });
  return {
    x: steerX,
    y: steerY,
    aim: target,
    attack: gap <= weapons[unit.weapon].reach,
    cast: gap < 300 ? 'arcane' : undefined,
    parry: incoming ? 'weapon' : undefined,
    cover: needsCover || undefined,
  };
}

export function assistPlayerAction(squad, action, mode = 'off') {
  if (!mode || mode === 'off' || squad?.weekly) return action;
  const unit = squad.fighters[0];
  if (!unit) return action;
  const target =
    squad.fighters.find((enemy) => enemy.label === unit.locked && enemy.hp > 0) ??
    squad.fighters.filter((enemy) => enemy.team !== unit.team && enemy.hp > 0).sort((a, b) => distance(unit, a) - distance(unit, b))[0];
  if (!target) return action;
  const decision = squadAI(unit, target, squad);
  if (mode === 'move' && !action.x && !action.y) return { ...action, x: decision.x, y: decision.y };
  if (mode === 'guard' && !action.parry) return { ...action, parry: decision.parry };
  return action;
}

export function squadPadAction(pad, unit, target, spell = 'arcane') {
  const axis = (value) => (Math.abs(value ?? 0) > 0.18 ? value : 0);
  const x = axis(pad.axes[2]);
  const y = axis(pad.axes[3]);
  const lock = Boolean(pad.buttons[3]?.pressed);
  const cover = Boolean(pad.buttons[12]?.pressed);
  const command = { lock: lock && !unit.lockHeld, cover: cover && !unit.coverHeld };
  unit.lockHeld = lock;
  unit.coverHeld = cover;
  return {
    ...normalizeAction(
      {
        x: axis(pad.axes[0]),
        y: axis(pad.axes[1]),
        aim: x || y ? { x: unit.x + 160 * x, y: unit.y + 160 * y } : target,
        attack: pad.buttons[0]?.pressed,
        cast: pad.buttons[2]?.pressed,
        parry: pad.buttons[4]?.pressed,
        guard: pad.buttons[5]?.pressed ? 'shield' : 'weapon',
        dash: pad.buttons[1]?.pressed,
      },
      spell,
    ),
    ...command,
  };
}

export function stepSquad(match, human = {}, pads = [], spell = 'arcane', dt = TICK_DT, remote = null) {
  match.cues.length = 0;
  const padList = Array.isArray(pads) ? pads : [];
  if (match.result !== null || (!remote && !match.practice && padList.length < 3)) return;
  match.time += dt;
  match.frame = (match.frame ?? 0) + 1;
  const active = match.fighters.filter((unit) => unit.hp > 0);
  const hits = [];

  function queueDamage(source, target, amount, kind) {
    if (!target.dashLeft) hits.push({ source, target, amount, kind });
  }

  const pendingShots = [];

  function launch(unit, angle, kind, speed, remaining, amount) {
    pendingShots.push({
      source: unit,
      team: unit.team,
      x: unit.x,
      y: unit.y,
      dx: Math.cos(angle),
      dy: Math.sin(angle),
      kind,
      speed,
      remaining,
      amount,
    });
  }

  const safeHuman = human && typeof human === 'object' ? human : {};

  // Pass 1: Decide actions on frozen start-of-tick state so neither team sees same-tick mutations.
  const plans = [];
  for (const unit of active) {
    const enemies = active.filter((target) => target.team !== unit.team);
    const target = enemies.reduce((closest, enemy) => (!closest || distance(unit, enemy) < distance(unit, closest) ? enemy : closest), null);
    if (!target) continue;
    const padIndex = unit.team * 2 + unit.slot - 1;
    const pad = padIndex >= 0 ? padList[padIndex] : undefined;
    const rawAction =
      match.policies?.[unit.label]?.(unit, target, match) ??
      (remote && unit.human
        ? (remote[unit.label] ?? squadAI(unit, target, match))
        : unit === match.fighters[0]
          ? safeHuman
          : unit.human && pad
            ? squadPadAction(pad, unit, target, spell)
            : squadAI(unit, target, match));
    const action = rawAction && typeof rawAction === 'object' ? rawAction : {};
    const locked = unit.human ? lockSquadTarget(unit, enemies, action) : null;
    if ((action.cover || action.order) && unit.human) commandCompanion(match, unit, active, action);
    plans.push({ unit, enemies, target, action, locked });
  }

  // Pass 2a: Timers, buffers, angle, and movement (with smooth pillar circle push-out).
  for (const plan of plans) {
    const { unit, target, action, locked } = plan;
    for (const timer of ['attack', 'spellCooldown', 'parryCooldown', 'parryLeft', 'dash', 'dashLeft', 'flinch', 'riposte', 'poseStrike', 'coverCooldown', 'coverLeft', 'castPose', 'orderLeft']) {
      unit[timer] = Math.max(0, (unit[timer] ?? 0) - dt);
    }
    const buffer = bufferSquadActions(unit, action, dt);
    plan.buffer = buffer;
    const x = Number.isFinite(action.x) ? action.x : 0;
    const y = Number.isFinite(action.y) ? action.y : 0;
    unit.angle = angleBetween(unit, locked ?? action.aim ?? target);
    if (unit.flinch && unit.knock) {
      walk(unit, Math.cos(unit.knock.angle), Math.sin(unit.knock.angle), unit.knock.speed * dt);
    }
    const moving = Boolean(x || y);
    const acceleration = Math.min(1, dt * (moving ? 25 : 34));
    unit.moveX = (unit.moveX ?? 0) + (x - (unit.moveX ?? 0)) * acceleration;
    unit.moveY = (unit.moveY ?? 0) + (y - (unit.moveY ?? 0)) * acceleration;
    unit.moving = moving || Math.hypot(unit.moveX, unit.moveY) > 0.16;
    if ((action.dash || buffer.dash.left) && !unit.dash && !unit.parryLeft) {
      buffer.dash.left = 0;
      unit.dash = 1.65;
      unit.dashLeft = 0.16;
      unit.pending = null;
      unit.dashAngle = moving ? Math.atan2(y, x) : unit.angle;
      match.effects.push({ kind: 'dashWake', x: unit.x, y: unit.y, angle: unit.dashAngle, life: 0.22 });
      match.cues.push({ kind: 'dash', unit: unit.label });
    }
    if (unit.dashLeft) walk(unit, Math.cos(unit.dashAngle), Math.sin(unit.dashAngle), 435 * dt);
    else walk(unit, unit.moveX, unit.moveY, (unit.parryLeft ? 100 : 192) * dt);
    if (buffer.parry.left && !unit.parryCooldown && !unit.dashLeft) {
      buffer.parry.left = 0;
      unit.guard = buffer.parry.value === 'shield' ? 'shield' : 'weapon';
      unit.pending = null;
      unit.parryLeft = unit.guard === 'shield' ? 0.24 : 0.13;
      unit.parryCooldown = unit.guard === 'shield' ? 1.6 : 1.1;
    }
    if (match.variant === 'bridge') unit.y = clamp(unit.y, 278, 374);
    if (match.variant === 'pillars') {
      for (const pillar of terrainPillars) {
        const dxp = unit.x - pillar.x;
        const dyp = unit.y - pillar.y;
        const distP = Math.hypot(dxp, dyp);
        if (distP < 36.2) {
          const pushAngle = distP > 1e-6 ? Math.atan2(dyp, dxp) : (unit.team === 0 ? Math.PI : 0);
          unit.x = clamp(pillar.x + Math.cos(pushAngle) * 36.2, ARENA_BOUNDS.minX, ARENA_BOUNDS.maxX);
          unit.y = clamp(pillar.y + Math.sin(pushAngle) * 36.2, ARENA_BOUNDS.minY, ARENA_BOUNDS.maxY);
        }
      }
    }
  }

  // Pass 2b: Resolve pending attacks, start windups, and cast spells using synchronized post-move positions.
  for (const { unit, enemies, action, locked, buffer } of plans) {
    if (unit.pending && (unit.pending.wait -= dt) <= 0) {
      const { weapon, angle, lockedLabel } = unit.pending;
      unit.pending = null;
      unit.poseStrike = 0.18;
      const spec = weapons[weapon];
      if (weapon === 'bow') {
        launch(unit, angle, undefined, 510, spec.reach, spec.damage * squadBalance.bowDamage);
      } else {
        match.effects.push({ kind: 'slash', x: unit.x, y: unit.y, angle, life: 0.13 });
        const victims = lockedLabel ? enemies.filter((enemy) => enemy.label === lockedLabel) : enemies;
        for (const enemy of victims) {
          if (distance(unit, enemy) <= spec.reach && Math.cos(angle - angleBetween(unit, enemy)) > 0.62) {
            queueDamage(unit, enemy, spec.damage, 'sword');
          }
        }
      }
    }
    if ((action.attack || buffer.attack.left) && !unit.attack && !unit.parryLeft && !unit.dashLeft) {
      buffer.attack.left = 0;
      const spec = weapons[unit.weapon];
      unit.attack = spec.cooldown;
      unit.pending = { weapon: unit.weapon, angle: unit.angle, lockedLabel: locked?.label, wait: spec.windup };
      match.cues.push({ kind: unit.weapon === 'bow' ? 'drawBow' : 'windSword', unit: unit.label });
    }
    const rawSpell = action.cast || (buffer.cast.left ? buffer.cast.value : undefined);
    const spellKind = rawSpell && Object.hasOwn(spells, rawSpell) ? rawSpell : undefined;
    if (spellKind && !unit.spellCooldown && !unit.parryLeft && !unit.dashLeft) {
      buffer.cast.left = 0;
      const spec = spells[spellKind];
      unit.spellCooldown = spec.cooldown * (spellKind === 'ember' ? squadBalance.emberCooldown : 1);
      unit.castPose = 0.22;
      unit.castKind = spellKind;
      match.cues.push({ kind: 'cast', unit: unit.label });
      launch(unit, unit.angle, spellKind, spec.speed, spec.range, spec.damage);
    }
  }

  if (pendingShots.length) match.shots.push(...pendingShots);

  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i];
      const b = active[j];
      const gap = distance(a, b);
      if (gap >= 29) continue;
      const angle = gap ? angleBetween(a, b) : 0;
      walk(a, -Math.cos(angle), -Math.sin(angle), (29 - gap) / 2);
      walk(b, Math.cos(angle), Math.sin(angle), (29 - gap) / 2);
    }
  }

  if (match.variant === 'bridge') {
    for (const unit of active) unit.y = clamp(unit.y, 278, 374);
  }

  match.shots = match.shots.filter((shot) => {
    const length = Math.min(shot.remaining, shot.speed * dt);
    const x = shot.x + shot.dx * length;
    const y = shot.y + shot.dy * length;
    if (match.variant === 'pillars' && terrainPillars.some((pillar) => squadSweep(shot, x, y, pillar, 29))) {
      return false;
    }
    const target = active
      .filter((unit) => unit.team !== shot.team && !unit.dashLeft && squadSweep(shot, x, y, unit))
      .sort((a, b) => distance(shot, a) - distance(shot, b))[0];
    if (target) {
      if (shot.kind && target.coverLeft > 0 && !target.human) {
        target.coverLeft = 0;
        match.intercepts++;
        match.effects.push({ kind: 'guardImpact', style: 'cover', x: target.x, y: target.y - 23, angle: Math.atan2(-shot.dy, -shot.dx), life: 0.32 });
        match.cues.push({ kind: 'block', unit: target.protect });
        return false;
      }
      const facing = Math.cos(target.angle - Math.atan2(-shot.dy, -shot.dx));
      if (target.parryLeft && facing > (target.guard === 'shield' ? 0.28 : 0.64) && !shot.reflected) {
        target.parryLeft = 0;
        match.effects.push({ kind: 'guardImpact', style: target.guard, x: target.x, y: target.y - 23, angle: Math.atan2(-shot.dy, -shot.dx), life: 0.32 });
        match.cues.push({ kind: target.guard === 'shield' ? 'block' : 'reflect', unit: target.label });
        if (target.guard === 'shield') return false;
        target.riposte = 0.7;
        match.deflections++;
        target.personalDeflections = (target.personalDeflections ?? 0) + 1;
        Object.assign(shot, {
          x: target.x,
          y: target.y,
          dx: -shot.dx,
          dy: -shot.dy,
          team: target.team,
          source: target,
          amount: shot.amount * 0.65,
          reflected: true,
          remaining: 220,
        });
        return true;
      }
      queueDamage(shot.source, target, shot.amount, shot.kind ? 'magic' : 'bow');
      if (shot.kind) {
        match.effects.push({ kind: 'spellBlast', spell: shot.kind, x, y, life: 0.42, radius: spells[shot.kind].radius });
      }
      return false;
    }
    shot.x = x;
    shot.y = y;
    shot.remaining -= length;
    return shot.remaining > 0 && x >= SHOT_BOUNDS.minX && x <= SHOT_BOUNDS.maxX && y >= SHOT_BOUNDS.minY && y <= SHOT_BOUNDS.maxY;
  });

  for (const { source, target, amount, kind } of hits) {
    // A close follow-up after an ally's deflection is recorded without bonus damage.
    if (source !== target.markedBy && source.team === target.markedBy?.team && match.time - target.markedAt <= 0.8) {
      match.combos++;
      target.markedBy = null;
    }
    if (source.riposte) {
      target.markedBy = source;
      target.markedAt = match.time;
    }
    const value = Math.min(target.hp, Math.round(amount * (target.armor === 'plate' ? 0.85 : 1)));
    if (!value) continue;
    target.hp -= value;
    target.knock = { angle: angleBetween(source, target), speed: kind === 'sword' ? 94 : 48 };
    target.flinch = 0.16;
    match.cues.push({ kind: 'hit', source: kind, unit: source.label, target: target.label });
    match.effects.push({
      kind: 'hit',
      x: target.x,
      y: target.y - 36,
      life: 0.38,
      source: kind,
      value,
      angle: target.knock.angle,
      attacker: source.label,
      victim: target.label,
      primary: source.label === match.view || target.label === match.view,
    });
    target.shownHp = target.hp;
  }

  if (match.variant === 'embers' && Math.floor((match.time + 2) / 12) > Math.floor((match.time + 2 - dt) / 12)) {
    const hazard = emberZone(match.time);
    for (const unit of active) {
      if (!unit.dashLeft && distance(unit, hazard) < 61) {
        unit.hp = unit.shownHp = Math.max(0, unit.hp - 14);
      }
    }
    match.effects.push({ kind: 'spellBlast', spell: 'ember', x: hazard.x, y: hazard.y, life: 0.42, radius: 61 });
  }

  match.effects = match.effects.filter((effect) => (effect.life -= dt) > 0);

  const alive = [0, 1].map((team) => match.fighters.filter((unit) => unit.team === team && unit.hp > 0).length);
  if (!alive[0] || !alive[1] || match.time >= MATCH_DURATION_S) {
    const total = [0, 1].map((team) => match.fighters.filter((unit) => unit.team === team).reduce((sum, unit) => sum + unit.hp, 0));
    match.result = Math.sign(alive[0] - alive[1] || total[0] - total[1]);
  }
}

// CRITICAL P0 FIX:
// In stepSquad, match.result = +1 means Team A (team === 0) win, -1 means Team B (team === 1) win, 0 means draw.
export function computeSquadOutcome(squad, playerTeam = 0) {
  const result = squad?.result ?? null;
  const pTeam = playerTeam === 1 ? 1 : 0;
  const winSign = pTeam === 0 ? 1 : -1;
  const won = result === winSign;
  const draw = result === 0;
  const lost = result !== null && result !== 0 && !won;
  const winnerTeam = result === 1 ? 0 : result === -1 ? 1 : null;
  const bossDefeated = Boolean(won && squad?.weekly);
  return { won, draw, lost, winnerTeam, playerTeam: pTeam, bossDefeated };
}

// CRITICAL P0 FIX:
// Unified badge rule matching docs/gdd/03-ashen-veil.md:102:
//   gold   (Sceau doré)       : personalDeflections >= 3
//   silver (Éclat argenté)    : weekly && won
//   jade   (Rocaille de jade) : jadeDefeated (secret Jade Guardian boss)
export function computeEarnedBadges(squad, playerFighter, existingBadges = {}) {
  const badges = {
    gold: Boolean(existingBadges?.gold),
    silver: Boolean(existingBadges?.silver),
    jade: Boolean(existingBadges?.jade),
  };
  const pTeam = playerFighter?.team ?? 0;
  const outcome = computeSquadOutcome(squad, pTeam);
  if ((playerFighter?.personalDeflections ?? 0) >= BADGE_RULES.gold.minDeflections) {
    badges.gold = true;
  }
  if (Boolean(squad?.weekly && outcome.won)) {
    badges.silver = true;
  }
  if (Boolean(squad?.jadeDefeated)) {
    badges.jade = true;
  }
  return badges;
}
