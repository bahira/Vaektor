// Match simulation: rounds, hit resolution, projectiles, super freeze.
import { DT, Fighter, MAX_HP, STAGE } from './fighter.mjs';
import { CHARS } from './moves.mjs';
import { emptyButtons } from './types.mjs';

const START_X = 2.6;
const ROUND_TIME = 60 * 60;

export class Match {
  constructor(cfg) {
    this.cfg = cfg;
    this.f = [new Fighter(0, CHARS[cfg.chars[0]]), new Fighter(1, CHARS[cfg.chars[1]])];
    this.projs = [];
    this.events = [];
    this.phase = 'intro';
    this.phaseT = 0;
    this.frame = 0;
    this.round = 1;
    this.wins = [0, 0];
    this.timer = ROUND_TIME;
    this.freeze = 0;
    this.slowT = 0;
    this.superT = null;
    this.lastWinner = -1;
    this.timeUp = false;
    this.matchWinner = -1;
    this.nextId = 1;
    this.resetRound();
  }

  resetRound() {
    const [a, b] = this.f;
    a.x = -START_X; b.x = START_X;
    a.y = b.y = 0; a.vx = b.vx = a.vy = b.vy = 0;
    a.facing = 1; b.facing = -1;
    for (const f of this.f) {
      f.hp = MAX_HP; f.form = 0; f.speedMul = 1; f.dmgMul = 1;
      f.combo = 0; f.comboDmg = 0; f.comboT = 0; f.juggle = 0; f.invuln = 0; f.armor = 0; f.stun = 0;
      f.buf = null; f.visible = true;
      f.set('intro', 'idle', 0);
    }
    this.projs = [];
    this.timer = ROUND_TIME;
    this.phase = 'intro';
    this.phaseT = 0;
    this.freeze = 0;
    this.slowT = 0;
    this.superT = null;
    this.timeUp = false;
  }

  other(f) { return this.f[1 - f.idx]; }

  threatTo(me, opp) {
    if (opp.st === 'attack' && opp.move?.hits && Math.abs(opp.x - me.x) < 3.0) return true;
    for (const p of this.projs) {
      if (p.owner !== me.idx && !p.attached && Math.abs(p.x - me.x) < 3.6 && Math.sign(me.x - p.x) === Math.sign(p.vx)) return true;
    }
    return false;
  }

  startSuper(f, name) {
    this.superT = { who: f.idx, name, t: 0, dur: 65 };
    this.events.push({ k: 'super', who: f.idx, name, t: this.frame });
  }

  teleport(f, opp) {
    const from = f.x;
    let nx = opp.x - opp.facing * 1.05;
    if (Math.abs(nx) > STAGE - 0.2) nx = opp.x + opp.facing * 1.05;
    f.x = nx;
    f.facing = opp.x > f.x ? 1 : -1;
    this.events.push({ k: 'teleport', who: f.idx, from, to: nx });
    this.events.push({ k: 'sfx', name: 'teleport' });
  }

  spawn(owner, kind) {
    const p = {
      id: this.nextId++, owner: owner.idx, kind,
      x: owner.x + owner.facing * (kind === 'clone' ? 0.7 : 0.9),
      y: kind === 'clone' ? 0 : 1.75,
      vx: owner.facing * (kind === 'clone' ? 10.5 : 15),
      r: kind === 'clone' ? 0.55 : 0.85,
      life: kind === 'clone' ? 46 : 110,
      hitsLeft: kind === 'clone' ? 1 : 7,
      cd: 0, attached: false, facing: owner.facing, dead: false, anim: 0,
    };
    this.projs.push(p);
    this.events.push({ k: 'spawn', kind, id: p.id });
    this.events.push({ k: 'sfx', name: kind === 'clone' ? 'poof' : 'whoosh' });
  }

  step(inputs) {
    this.frame++;
    this.phaseT++;
    if (this.slowT > 0) this.slowT--;
    if (this.superT) {
      if (++this.superT.t >= this.superT.dur) this.superT = null;
      return;
    }
    if (this.freeze > 0) { this.freeze--; return; }
    const [a, b] = this.f;
    if (this.phase === 'intro') {
      const u = Math.min(1, Math.max(0, (this.phaseT - 15) / 60));
      a.x = -5.4 + (5.4 - START_X) * u;
      b.x = 5.4 - (5.4 - START_X) * u;
      for (const f of this.f) f.clip = u > 0 && u < 1 ? 'walkF' : 'idle';
      if (this.phaseT === 12) this.events.push({ k: 'round', phase: 'round', text: this.round === this.cfg.roundsToWin * 2 - 1 ? 'FINAL ROUND' : `ROUND ${this.round}` });
      if (this.phaseT >= 96) {
        this.phase = 'fight';
        this.phaseT = 0;
        for (const f of this.f) f.set('idle', 'idle', 6);
        this.events.push({ k: 'round', phase: 'fight', text: 'FIGHT!' });
        this.events.push({ k: 'sfx', name: 'fight' });
      }
    }
    const first = this.frame % 2 === 0 ? a : b;
    const second = first === a ? b : a;
    first.update(inputs[first.idx], second, this);
    second.update(inputs[second.idx], first, this);
    this.pushApart();
    if (this.phase === 'fight' || this.phase === 'ko') {
      this.resolveHits();
      this.updateProjs();
    }
    this.flow();
  }

  pushApart() {
    const [a, b] = this.f;
    const solid = (f) => !['down', 'koDown', 'ko'].includes(f.st);
    if (!solid(a) || !solid(b)) return;
    if (a.y > 1.3 || b.y > 1.3) return;
    const min = 0.74;
    const dx = b.x - a.x;
    if (Math.abs(dx) >= min) return;
    const s = dx === 0 ? a.facing : Math.sign(dx);
    const push = (min - Math.abs(dx)) / 2;
    a.x -= s * push;
    b.x += s * push;
    if (a.x < -STAGE) { a.x = -STAGE; b.x = a.x + min; }
    if (b.x < -STAGE) { b.x = -STAGE; a.x = b.x + min; }
    if (a.x > STAGE) { a.x = STAGE; b.x = a.x - min; }
    if (b.x > STAGE) { b.x = STAGE; a.x = b.x - min; }
  }

  hurtbox(v) {
    const low = v.st === 'crouch' || (v.st === 'block' && v.crouch) || v.st === 'charge' || v.st === 'transform';
    const h = v.st === 'down' || v.st === 'koDown' ? 0.5 : low ? 1.15 : 1.72;
    return { x0: v.x - 0.32, x1: v.x + 0.32, y0: v.y, y1: v.y + h };
  }

  resolveHits() {
    const pending = [];
    for (const a of this.frame % 2 === 0 ? this.f : [this.f[1], this.f[0]]) {
      const v = this.other(a);
      if (a.st !== 'attack' || !a.move?.hits) continue;
      const hits = a.move.hits;
      for (let i = 0; i < hits.length; i++) {
        const h = hits[i];
        if (a.t < h.from || a.t > h.to) continue;
        const last = a.hitDone[i];
        if (last !== undefined && (!h.multi || a.t - last < h.multi)) continue;
        const w = h.beam ? 40 : h.w;
        let x0 = a.x + a.facing * h.x;
        let x1 = a.x + a.facing * (h.x + w);
        if (x0 > x1) [x0, x1] = [x1, x0];
        const y0 = a.y + h.y;
        const hb = this.hurtbox(v);
        if (x1 < hb.x0 || x0 > hb.x1 || y0 + h.h < hb.y0 || y0 > hb.y1) continue;
        a.hitDone[i] = a.t;
        const hx = Math.max(hb.x0, Math.min(hb.x1, a.x + a.facing * Math.min(h.x + 0.5, 1.2)));
        pending.push({ a, v, h, hx, hy: Math.min(hb.y1 - 0.2, y0 + h.h / 2) });
      }
    }
    for (const p of pending) this.applyHit(p.a, p.v, p.h, p.a.facing, false, p.hx, p.hy);
  }

  applyHit(a, v, h, dir, isProj, hx, hy) {
    if (!v.vulnerable) return false;
    if (v.juggle >= 4 && v.airborne) return false;
    const color = a.def.colors.main;
    let blocked = false;
    if (v.st === 'block') {
      if (h.type === 'low') blocked = v.crouch;
      else if (h.type === 'high') blocked = !v.crouch;
      else blocked = true;
    }
    if (!isProj) a.moveHit = true;
    if (blocked) {
      v.stun = Math.round(h.stun * 0.7);
      v.vx = dir * Math.min(1.2, h.kb * 0.3 + 0.4) * 60;
      if (h.chip) v.hp = Math.max(1, v.hp - h.chip);
      a.ki = Math.min(100, a.ki + 1.5);
      this.freeze = 4;
      this.events.push({ k: 'hit', x: hx, y: hy, power: 0.4, blocked: true, who: a.idx, color });
      this.events.push({ k: 'sfx', name: 'block' });
      return true;
    }
    const counter = v.st === 'attack' && v.move?.hits && v.t < v.move.hits[0].from;
    let dmg = h.dmg * Math.max(0.35, 1 - 0.1 * v.combo) * a.dmgMul * (counter ? 1.2 : 1);
    dmg = Math.round(dmg);
    v.hp -= dmg;
    v.combo++;
    v.comboDmg += dmg;
    v.comboT = 55;
    a.ki = Math.min(100, a.ki + dmg * 0.085 + 1.5);
    v.ki = Math.min(100, v.ki + dmg * 0.05);
    this.freeze = h.lift ? 9 : h.dmg > 70 ? 8 : 5;
    this.events.push({ k: 'hit', x: hx, y: hy, power: h.dmg > 70 || h.lift ? 1 : 0.6, blocked: false, who: a.idx, color });
    this.events.push({ k: 'sfx', name: h.dmg > 70 || h.lift ? 'heavy' : 'light' });
    this.events.push({ k: 'shake', amp: h.dmg > 70 || h.lift ? 0.35 : 0.14 });
    if (v.hp <= 0) {
      v.hp = 0;
      this.ko(v, dir);
      return true;
    }
    if (v.armor > 0 && !h.lift) return true;
    if (h.lift) {
      v.juggle++;
      v.set('launch', 'launch', 3);
      v.vy = h.lift * (v.juggle > 2 ? 0.8 : 1);
      v.vx = dir * h.kb;
      v.bounce = h.lift < 8;
      v.y = Math.max(v.y, 0.02);
    } else {
      v.set('hit', h.type === 'high' || h.y + h.h / 2 > 0.95 ? 'hitHigh' : 'hitLow', 3);
      v.stun = h.stun + (counter ? 4 : 0);
      v.vx = dir * h.kb * 10.8;
    }
    return true;
  }

  ko(v, dir) {
    v.set('launch', 'launch', 3);
    v.vy = 9;
    v.vx = dir * 6.5;
    v.bounce = true;
    v.juggle = 99;
    v.y = Math.max(v.y, 0.02);
    if (this.phase === 'fight') {
      this.phase = 'ko';
      this.phaseT = 0;
      this.timeUp = false;
      this.slowT = 26;
      this.events.push({ k: 'ko', who: v.idx });
      this.events.push({ k: 'round', phase: 'ko', text: 'K.O.' });
      this.events.push({ k: 'sfx', name: 'ko' });
    }
  }

  updateProjs() {
    for (const p of this.projs) {
      if (p.dead) continue;
      p.life--;
      p.anim++;
      const owner = this.f[p.owner];
      const v = this.f[1 - p.owner];
      if (!p.attached) {
        p.x += p.vx * DT;
        if (Math.abs(p.x) > STAGE + 0.6 || p.life <= 0) {
          p.dead = true;
          if (p.kind === 'shuriken') this.events.push({ k: 'boom', x: p.x, y: p.y, size: 2.5, color: '#7dd3fc' });
          else this.events.push({ k: 'boom', x: p.x, y: 0.9, size: 0.8, color: '#ffffff' });
          continue;
        }
      }
      const hb = this.hurtbox(v);
      const hit = p.x + p.r > hb.x0 && p.x - p.r < hb.x1 && p.y + 1.2 > hb.y0 && p.y - 0.6 < hb.y1;
      if (p.kind === 'clone') {
        if (hit) {
          this.applyHit(owner, v, { from: 0, to: 0, x: 0, y: 0, w: 0, h: 0, dmg: 80, stun: 30, kb: 1.5, lift: 11, type: 'mid' }, p.facing, true, p.x, 1.1);
          p.dead = true;
          this.events.push({ k: 'boom', x: p.x, y: 1.0, size: 0.9, color: '#ffffff' });
        }
      } else if (!p.attached) {
        if (hit) {
          p.attached = true;
          p.vx = 0;
          p.hitsLeft = 7;
          p.cd = 5;
          p.y = 1.15;
          this.events.push({ k: 'boom', x: p.x, y: 1.15, size: 3.2, color: '#7dd3fc' });
          this.events.push({ k: 'sfx', name: 'explode' });
          this.events.push({ k: 'shake', amp: 0.7 });
        }
      } else {
        p.x += (v.x - p.x) * 0.5;
        if (--p.cd <= 0) {
          p.cd = 5;
          if (!v.vulnerable || v.st === 'block') {
            if (v.st === 'block') this.applyHit(owner, v, { from: 0, to: 0, x: 0, y: 0, w: 0, h: 0, dmg: 40, stun: 22, kb: 1.2, type: 'mid', chip: 6 }, p.facing, true, p.x, 1.1);
            p.dead = true;
            continue;
          }
          const last = --p.hitsLeft <= 0;
          this.applyHit(owner, v, { from: 0, to: 0, x: 0, y: 0, w: 0, h: 0, dmg: last ? 70 : 50, stun: 26, kb: last ? 7 : 0.05, lift: last ? 9 : undefined, type: 'mid' }, p.facing, true, p.x, 1.1);
          if (last) { p.dead = true; this.events.push({ k: 'boom', x: p.x, y: 1.2, size: 2.6, color: '#bae6fd' }); }
        }
      }
    }
    if (this.projs.some((p) => p.dead)) this.projs = this.projs.filter((p) => !p.dead);
  }

  flow() {
    const [a, b] = this.f;
    switch (this.phase) {
      case 'fight':
        if (this.cfg.mode === 'training') {
          for (const f of this.f) {
            f.ki = 100;
            if (f.comboT === 0 && f.hp < MAX_HP && !['hit', 'launch', 'down'].includes(f.st)) f.hp = Math.min(MAX_HP, f.hp + 12);
          }
        } else if (--this.timer <= 0) {
          this.phase = 'ko';
          this.phaseT = 0;
          this.timeUp = true;
          this.events.push({ k: 'round', phase: 'ko', text: 'TIME UP' });
          this.events.push({ k: 'sfx', name: 'ko' });
        }
        break;
      case 'ko':
        if (this.phaseT >= 150) {
          const w = a.hp <= 0 && b.hp <= 0 ? -1 : a.hp <= 0 ? 1 : b.hp <= 0 ? 0 : a.hp > b.hp ? 0 : b.hp > a.hp ? 1 : -1;
          this.lastWinner = w;
          if (w >= 0) {
            this.wins[w]++;
            const f = this.f[w];
            if (!['launch', 'down', 'koDown', 'ko'].includes(f.st)) f.set('win', 'win', 10);
          } else {
            this.wins[0]++;
            this.wins[1]++;
          }
          const perfect = w >= 0 && this.f[w].hp >= MAX_HP;
          this.phase = 'roundEnd';
          this.phaseT = 0;
          this.events.push({ k: 'round', phase: 'roundEnd', text: w < 0 ? 'DRAW' : perfect ? `PERFECT — ${this.f[w].def.name} WINS` : `${this.f[w].def.name} WINS` });
          this.events.push({ k: 'sfx', name: 'win' });
        }
        break;
      case 'roundEnd':
        if (this.phaseT >= 170) {
          const need = this.cfg.roundsToWin;
          if (this.wins[0] >= need || this.wins[1] >= need) {
            this.matchWinner = this.wins[0] > this.wins[1] ? 0 : this.wins[1] > this.wins[0] ? 1 : -1;
            this.phase = 'matchEnd';
            this.phaseT = 0;
            this.events.push({ k: 'round', phase: 'matchEnd', text: this.matchWinner < 0 ? 'DRAW GAME' : `${this.f[this.matchWinner].def.name} WINS` });
          } else {
            this.round++;
            this.resetRound();
          }
        }
        break;
    }
  }
}

export const neutralInput = () => [emptyButtons(), emptyButtons()];
