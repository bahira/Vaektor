// Fighter entity: state machine, physics, moves, SE(3) animation sampling.
import { NJ, POSE_SIZE, blend, solve } from './rig.mjs';
import { clipOf, sampleClip } from './poses.mjs';
import { emptyButtons } from './types.mjs';

export const G = 26;
export const DT = 1 / 60;
export const JUMP_V = 10.5;
export const JUMP_X = 4.4;
export const WALK_F = 4.0;
export const WALK_B = 3.0;
export const STAGE = 9.2;
export const MAX_HP = 1000;

const BUF = ['light', 'heavy', 'sp1', 'sp2', 'ult', 'transform'];
const smooth = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

export class Fighter {
  constructor(idx, def) {
    this.idx = idx;
    this.def = def;
    this.x = 0; this.y = 0; this.vx = 0; this.vy = 0; this.facing = 1;
    this.jumpVx = 0;
    this.hp = MAX_HP; this.ki = 0; this.form = 0;
    this.st = 'idle'; this.t = 0; this.stun = 0; this.invuln = 0; this.armor = 0; this.crouch = false;
    this.move = null; this.hitDone = []; this.moveHit = false; this.hold = 0;
    this.combo = 0; this.comboDmg = 0; this.comboT = 0; this.juggle = 0; this.bounce = false;
    this.prev = emptyButtons(); this.buf = null; this.bufAge = 0;
    this.dashBack = false;
    this.visible = true;
    this.speedMul = 1; this.dmgMul = 1;
    this.clip = 'idle'; this.animF = 0;
    this.poseNow = new Float64Array(POSE_SIZE);
    this.poseFrom = new Float64Array(POSE_SIZE);
    this.tmp = new Float64Array(POSE_SIZE);
    this.blendT = 99; this.blendDur = 1;
    this.world = new Float64Array(NJ * 7);
    sampleClip(def.id, clipOf(def.id, 'idle'), 0, this.poseNow, blend);
    solve(this.poseNow, this.world);
  }

  get airborne() { return this.y > 0 || this.vy > 0; }
  get vulnerable() {
    return !['down', 'getup', 'ko', 'koDown', 'intro', 'win'].includes(this.st) && this.invuln <= 0;
  }

  setAnim(clip, blendFrames = 5) {
    this.clip = clip;
    this.animF = 0;
    if (blendFrames > 0) {
      this.poseFrom.set(this.poseNow);
      this.blendT = 0;
      this.blendDur = blendFrames;
    } else this.blendT = 99;
  }

  set(st, clip, blendFrames = 5) {
    if (this.st === st && this.clip === clip) return;
    this.st = st;
    this.t = 0;
    this.move = null;
    this.setAnim(clip, blendFrames);
  }

  face(opp) {
    if (Math.abs(opp.x - this.x) > 0.02) this.facing = opp.x > this.x ? 1 : -1;
  }

  setForm(n, sim) {
    this.form = n;
    this.speedMul = n > 0 ? 1.18 : 1;
    this.dmgMul = 1 + 0.15 * n;
    sim.events.push(n > 0 ? { k: 'transform', who: this.idx, form: n } : { k: 'formEnd', who: this.idx });
    if (n > 0) sim.events.push({ k: 'sfx', name: 'transform' });
  }

  updatePose() {
    sampleClip(this.def.id, clipOf(this.def.id, this.clip), this.animF, this.tmp, blend);
    if (this.blendT < this.blendDur) {
      this.blendT++;
      blend(this.poseFrom, this.tmp, smooth(this.blendT / this.blendDur), this.poseNow);
    } else this.poseNow.set(this.tmp);
    solve(this.poseNow, this.world);
  }

  update(inp, opp, sim) {
    const p = this.prev;
    const pressed = (k) => inp[k] && !p[k];
    const dir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    const fwd = dir * this.facing;
    const ctl = sim.phase === 'fight' && this.hp > 0;
    this.t++;
    this.animF++;
    if (this.invuln > 0) this.invuln--;
    if (this.armor > 0) this.armor--;
    if (this.comboT > 0 && --this.comboT === 0) { this.combo = 0; this.comboDmg = 0; }
    if (this.form > 0 && sim.phase === 'fight') {
      this.ki -= 0.06;
      if (this.ki <= 0) { this.ki = 0; this.setForm(0, sim); }
    }
    for (const k of BUF) if (pressed(k)) { this.buf = k; this.bufAge = 0; }
    if (this.buf && ++this.bufAge > 9) this.buf = null;

    switch (this.st) {
      case 'intro': case 'win': case 'ko': case 'koDown':
        this.vx *= 0.8;
        break;
      case 'idle': case 'walk': case 'crouch': case 'land':
        if (this.st === 'land' && this.t < 5) { this.vx *= 0.7; break; }
        this.neutral(inp, opp, sim, dir, fwd, pressed, ctl);
        break;
      case 'jump':
        this.vx = this.jumpVx;
        if (ctl && this.buf === 'light') this.startMove('airL', sim);
        else if (ctl && this.buf === 'heavy') this.startMove('airH', sim);
        if (this.y <= 0 && this.vy <= 0 && this.t > 2) this.land(sim);
        break;
      case 'attack':
        this.attack(inp, opp, sim, ctl);
        break;
      case 'dash': {
        const sp = this.dashBack ? -9.5 : 11.5;
        this.vx = this.facing * sp * (this.t < 11 ? 1 : 0.35) * this.speedMul;
        if (this.t > 9 && ctl && this.buf && this.buf !== 'ult' && this.buf !== 'transform' && this.buf !== 'sp2') {
          this.startMove(this.buf === 'light' ? 'L1' : this.buf === 'heavy' ? 'H' : 'sp1', sim);
          break;
        }
        if (this.t >= 16) this.set('idle', 'idle');
        break;
      }
      case 'block':
        this.vx *= 0.8;
        if (this.stun > 0) { this.stun--; break; }
        if (!ctl) { this.set('idle', 'idle'); break; }
        this.crouch = inp.down;
        this.clip = this.crouch ? 'blockLow' : 'block';
        if (!(inp.block || (fwd < 0 && sim.threatTo(this, opp)))) this.set('idle', 'idle');
        break;
      case 'hit':
        this.vx *= 0.82;
        if (--this.stun <= 0) { this.combo = 0; this.comboDmg = 0; this.set('idle', 'idle'); }
        break;
      case 'launch':
        if (this.y <= 0 && this.vy <= 0 && this.t > 3) {
          sim.events.push({ k: 'land', x: this.x, who: this.idx });
          if (this.bounce) {
            this.bounce = false; this.vy = 5.5; this.vx *= 0.6; this.y = 0.01;
            sim.events.push({ k: 'shake', amp: 0.45 });
            sim.events.push({ k: 'sfx', name: 'heavy' });
          } else {
            this.vx = 0; this.vy = 0;
            this.set(this.hp <= 0 ? 'koDown' : 'down', 'down');
          }
        }
        break;
      case 'down':
        this.vx = 0;
        if (this.t >= 24) {
          this.set('getup', 'getup'); this.invuln = 34; this.juggle = 0; this.combo = 0; this.comboDmg = 0;
        }
        break;
      case 'getup':
        if (this.t >= 22) this.set('idle', 'idle');
        break;
      case 'charge':
        this.vx *= 0.7;
        this.face(opp);
        if (!ctl || !inp.charge) { this.set('idle', 'idle'); break; }
        this.ki = Math.min(100, this.ki + 0.5);
        if (this.t % 8 === 1) sim.events.push({ k: 'charge', who: this.idx });
        break;
      case 'transform':
        this.vx = 0;
        if (this.t === 14) this.setForm(this.form + 1, sim);
        if (this.t >= 44) this.set('idle', 'idle');
        break;
    }

    if (this.y > 0 || this.vy > 0) this.vy -= G * DT;
    this.x += this.vx * DT;
    this.y += this.vy * DT;
    if (this.y < 0) { this.y = 0; if (this.vy < 0) this.vy = 0; }
    if (this.x > STAGE) { this.x = STAGE; if (this.vx > 0) this.vx = 0; }
    if (this.x < -STAGE) { this.x = -STAGE; if (this.vx < 0) this.vx = 0; }
    this.updatePose();
    const q = this.prev;
    q.left = inp.left; q.right = inp.right; q.up = inp.up; q.down = inp.down; q.block = inp.block; q.dash = inp.dash;
    q.light = inp.light; q.heavy = inp.heavy; q.sp1 = inp.sp1; q.sp2 = inp.sp2; q.ult = inp.ult;
    q.transform = inp.transform; q.charge = inp.charge;
  }

  neutral(inp, opp, sim, dir, fwd, pressed, ctl) {
    this.face(opp);
    this.crouch = false;
    if (ctl) {
      if (this.buf && this.tryAction(inp, sim)) return;
      if (inp.charge) { this.set('charge', 'charge'); this.vx = 0; return; }
      if (pressed('up')) {
        this.vy = JUMP_V; this.jumpVx = dir * JUMP_X; this.vx = this.jumpVx;
        this.set('jump', 'jump');
        sim.events.push({ k: 'jump', who: this.idx });
        sim.events.push({ k: 'sfx', name: 'jump' });
        return;
      }
      if (pressed('dash')) { this.startDash(dir || this.facing, sim); return; }
      if (inp.block || (fwd < 0 && sim.threatTo(this, opp))) {
        this.crouch = inp.down;
        this.set('block', this.crouch ? 'blockLow' : 'block');
        this.vx = 0;
        return;
      }
      if (inp.down) { this.set('crouch', 'crouch'); this.vx = 0; return; }
      if (dir !== 0) {
        this.set('walk', fwd > 0 ? 'walkF' : 'walkB');
        this.vx = dir * (fwd > 0 ? WALK_F : WALK_B) * this.speedMul;
        return;
      }
    }
    this.set('idle', 'idle');
    this.vx = 0;
  }

  tryAction(inp, sim) {
    const b = this.buf;
    const crouch = inp.down;
    this.buf = null;
    const deny = () => { sim.events.push({ k: 'sfx', name: 'deny' }); return false; };
    if (b === 'ult') {
      if (this.ki >= 100) { this.startMove('ult', sim); return true; }
      return deny();
    }
    if (b === 'transform') {
      if (this.form < this.def.maxForm && this.ki >= 40) { this.set('transform', 'transform'); this.vx = 0; return true; }
      return deny();
    }
    if (b === 'sp2') {
      if (this.ki >= 25) { this.startMove('sp2', sim); return true; }
      return deny();
    }
    this.startMove(b === 'sp1' ? 'sp1' : b === 'light' ? (crouch ? 'cL' : 'L1') : crouch ? 'cH' : 'H', sim);
    return true;
  }

  startMove(id, sim) {
    const m = this.def.moves[id];
    if (!m) return;
    if (m.kiCost) this.ki -= m.kiCost;
    this.st = 'attack';
    this.t = 0;
    this.move = m;
    this.hitDone = [];
    this.moveHit = false;
    this.hold = 0;
    this.buf = null;
    this.setAnim(m.clip, 3);
    if (m.air) {
      this.vx = this.jumpVx;
      if (id === 'airH') { this.vx = this.facing * 7.5; this.vy = Math.min(this.vy, -11); }
    } else {
      this.vx = 0;
      if (this.y > 0) this.vy = 0;
    }
    if (m.super) sim.startSuper(this, m.name);
    sim.events.push({ k: 'move', who: this.idx, name: m.name });
  }

  attack(inp, opp, sim, ctl) {
    const m = this.move;
    if (m.holdAt !== undefined && this.t === m.holdAt && inp.sp1 && this.hold < (m.holdMax ?? 0)) {
      this.t--; this.animF--; this.hold++;
      this.ki = Math.min(100, this.ki + 0.15);
      if (this.hold % 6 === 1) sim.events.push({ k: 'charge', who: this.idx });
      this.vx = 0;
      return;
    }
    if (m.invuln && this.t >= m.invuln[0] && this.t <= m.invuln[1]) this.invuln = 2;
    if (m.armor && this.t >= m.armor[0] && this.t <= m.armor[1]) this.armor = 2;
    if (m.air) {
      this.vx = this.jumpVx;
      if (m.id === 'airH') { this.vx = this.facing * 7.5; this.vy = Math.min(this.vy, -11); }
      if (this.y <= 0 && this.vy <= 0 && this.t > 2) { this.land(sim); return; }
    } else if (m.advance && this.t >= m.advance[0] && this.t <= m.advance[1]) {
      this.vx = this.facing * m.advance[2] * this.speedMul;
    } else this.vx *= 0.7;
    if (m.teleport === this.t) sim.teleport(this, opp);
    if (m.spawn && m.spawn.frame === this.t) sim.spawn(this, m.spawn.kind);
    if (this.moveHit && m.cancelFrom !== undefined && this.t >= m.cancelFrom && this.buf && ctl) {
      const next = m.chain?.[this.buf];
      if (next && (!this.def.moves[next].kiCost || this.ki >= this.def.moves[next].kiCost)) {
        this.startMove(next, sim);
        return;
      }
    }
    if (this.t >= m.total) {
      if (this.y > 0) {
        this.st = 'jump'; this.t = 0; this.move = null; this.setAnim('jump', 4); this.animF = 20;
      } else this.set('idle', 'idle');
    }
  }

  land(sim) {
    this.y = 0; this.vy = 0; this.vx *= 0.3;
    this.set('land', 'land');
    sim.events.push({ k: 'land', x: this.x, who: this.idx });
    sim.events.push({ k: 'sfx', name: 'land' });
  }

  startDash(dir, sim) {
    this.dashBack = dir !== this.facing;
    this.set('dash', this.dashBack ? 'dashB' : 'dashF');
    if (this.dashBack) this.invuln = 9;
    sim.events.push({ k: 'dash', x: this.x, who: this.idx, back: this.dashBack });
    sim.events.push({ k: 'sfx', name: 'dash' });
  }
}
