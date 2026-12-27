// CPU opponent: reaction-gated defence, spacing, combos, specials, supers.
import { emptyButtons } from './types.mjs';

const P = [
  { react: 20, block: 0.2, combo: 0.3, aggro: 0.6, think: 20 },
  { react: 12, block: 0.5, combo: 0.65, aggro: 1.0, think: 11 },
  { react: 6, block: 0.8, combo: 0.9, aggro: 1.4, think: 6 },
];

const rnd = (n) => Math.floor(Math.random() * n);

export class AI {
  constructor(level) {
    this.level = level;
    this.out = emptyButtons();
    this.next = 0;
    this.reactAt = 0;
    this.seenAttack = false;
    this.blockRoll = undefined;
    this.plan = null;
    this.hold = 0;
  }

  think(me, opp, sim) {
    const o = this.out;
    o.left = o.right = o.up = o.down = o.block = o.dash = false;
    o.light = o.heavy = o.sp1 = o.sp2 = o.ult = o.transform = o.charge = false;
    if (sim.phase !== 'fight') return o;
    const pr = P[this.level] ?? P[1];
    const d = Math.abs(opp.x - me.x);
    const to = opp.x > me.x ? 'right' : 'left';
    const r = Math.random();

    if (me.st === 'attack' && me.moveHit && me.move?.chain) {
      const opts = Object.keys(me.move.chain);
      if (r < pr.combo) {
        const b = opts[rnd(opts.length)];
        if (b !== 'sp2' || me.ki >= 25) o[b] = true;
      }
      return o;
    }

    const oppAtk = opp.st === 'attack' && !!opp.move?.hits;
    if (oppAtk && !this.seenAttack) {
      this.seenAttack = true;
      this.reactAt = sim.frame + pr.react + rnd(6);
    }
    if (!oppAtk) this.seenAttack = false;
    const firstHit = opp.move?.hits?.[0];
    if (oppAtk && firstHit && sim.frame >= this.reactAt && d < 2.6 && opp.t <= firstHit.to) {
      if (this.blockRoll === undefined) this.blockRoll = Math.random() < pr.block;
      if (this.blockRoll) {
        o.block = true;
        const low = opp.move.hits.some((h) => h.type === 'low');
        o.down = low ? Math.random() < 0.9 : Math.random() < 0.12;
        return o;
      }
    } else this.blockRoll = undefined;

    const p = sim.projs.find(
      (q) => q.owner !== me.idx && !q.attached && Math.abs(q.x - me.x) < 3.4 && Math.sign(me.x - q.x) === Math.sign(q.vx),
    );
    if (p && sim.frame >= this.reactAt) {
      if (me.y === 0 && Math.random() < 0.2 + pr.block * 0.3) { o.up = true; o[to] = true; }
      else if (Math.random() < pr.block + 0.2) o.block = true;
      return o;
    }

    if (this.hold > 0) {
      this.hold--;
      if (this.plan === 'walk') o[to] = true;
      else if (this.plan === 'charge') o.charge = true;
      else if (this.plan === 'crouch') o.down = true;
      else if (this.plan === 'sp1') o.sp1 = true;
      return o;
    }
    if (sim.frame < this.next) return o;
    this.next = sim.frame + pr.think + rnd(8);
    this.plan = null;

    if (me.ki >= 100 && d < 7 && !oppAtk && r < 0.08 * pr.aggro) { o.ult = true; return o; }
    if (me.form < me.def.maxForm && me.ki >= 40 && d > 3 && r < 0.05 * pr.aggro) { o.transform = true; return o; }

    if (d > 5.5) {
      if (r < 0.22 * pr.aggro) { o.sp1 = true; this.plan = 'sp1'; this.hold = me.def.id === 'goku' ? 34 : 4; }
      else if (me.ki < 60 && r < 0.45) { this.plan = 'charge'; this.hold = 40 + rnd(40); }
      else { this.plan = 'walk'; this.hold = 20 + rnd(30); }
    } else if (d > 2.7) {
      if (r < 0.14 * pr.aggro && me.ki >= 25) { o.sp2 = true; this.hold = 2; }
      else if (r < 0.3) { o.dash = true; o[to] = true; this.hold = 2; }
      else if (r < 0.46 * pr.aggro) { o.sp1 = true; this.plan = 'sp1'; this.hold = me.def.id === 'goku' ? 12 : 3; }
      else { this.plan = 'walk'; this.hold = 12 + rnd(18); }
    } else if (d > 1.5) {
      if (me.def.id === 'naruto' && r < 0.2 * pr.aggro) { o.sp1 = true; this.plan = 'sp1'; this.hold = 3; }
      else if (me.def.id === 'goku' && r < 0.1 * pr.aggro) { o.sp1 = true; this.plan = 'sp1'; this.hold = 6; }
      else if (r < 0.28) { o.dash = true; o[to] = true; this.hold = 2; }
      else { this.plan = 'walk'; this.hold = 6 + rnd(8); }
    } else {
      const q = Math.random();
      if (q < 0.5) o.light = true;
      else if (q < 0.68) o.heavy = true;
      else if (q < 0.8) { o.down = true; o.light = true; this.plan = 'crouch'; this.hold = 3; }
      else if (q < 0.88) { o.down = true; o.heavy = true; this.plan = 'crouch'; this.hold = 4; }
      else if (q < 0.95 || me.ki < 25) { o.sp1 = true; this.plan = 'sp1'; this.hold = me.def.id === 'goku' ? 6 : 3; }
      else o.sp2 = true;
    }
    return o;
  }
}
