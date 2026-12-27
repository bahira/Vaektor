// Binds the 60 Hz SE(3) fight simulation to the 3D Sunset Temple stage, SSS fighters, dynamic energy bounce lights & VFX.
import * as THREE from 'three';
import { Stage3D } from './stage3d.mjs';
import { FighterView } from './fighter-view.mjs';
import { Aura, Ball, Beam, Shuriken, Sparks } from './fx.mjs';
import { HAND_L, HAND_R, NJ, POSE_SIZE, blend, solve } from './rig.mjs';
import { clipOf, sampleClip } from './poses.mjs';

export class View {
  constructor(container) {
    this.stage = new Stage3D(container);
    this.fighters = [];
    this.auras = [];
    this.beams = [];
    this.balls = [];
    this.sparks = [];
    this.clones = [];
    this.shurikens = [];
    this.forms = [-1, -1];
    this.shakeWho = -1;
    this.sssOn = true;
    this.hitboxesOn = false;
    this.energy = 0;
    this.v1 = new THREE.Vector3();
    this.v2 = new THREE.Vector3();
    this.ePos = new THREE.Vector3(0, 1.2, 0.5);
    this.eCol = new THREE.Color(0x38bdf8);

    const S = this.stage.scene;
    for (let i = 0; i < 2; i++) {
      const a = new Aura(), b = new Ball(0x60a5fa), bm = new Beam(), sp = new Sparks();
      this.auras.push(a); this.balls.push(b); this.beams.push(bm); this.sparks.push(sp);
      S.add(a.group, b.group, bm.group, sp.group);
    }
    const buf = new Float64Array(POSE_SIZE);
    const world = new Float64Array(NJ * 7);
    sampleClip('naruto', clipOf('naruto', 'sp1'), 26, buf, blend);
    solve(buf, world);
    for (let i = 0; i < 2; i++) {
      const v = new FighterView('naruto', true);
      v.root.visible = false;
      S.add(v.root);
      this.clones.push({ v, world });
    }
    for (let i = 0; i < 2; i++) {
      const s = new Shuriken();
      S.add(s.group);
      this.shurikens.push(s);
    }
  }

  setMatch(sim) {
    for (const f of this.fighters) {
      this.stage.scene.remove(f.root);
      f.dispose();
    }
    this.fighters = sim.f.map((f) => {
      const v = new FighterView(f.def.id);
      v.setSSS(this.sssOn);
      v.setShowHitbox(this.hitboxesOn);
      this.stage.scene.add(v.root);
      return v;
    });
    this.forms = [-1, -1];
    this.stage.fx.clear();
    for (const b of this.balls) b.hide();
    for (const b of this.beams) b.hide();
  }

  setSSS(on) {
    this.sssOn = Boolean(on);
    this.stage.setSSS(on);
    for (const f of this.fighters) f.setSSS(on);
  }

  setHitboxes(on) {
    this.hitboxesOn = Boolean(on);
    for (const f of this.fighters) f.setShowHitbox(on);
  }

  handle(e, sim) {
    const fx = this.stage.fx;
    switch (e.k) {
      case 'hit': {
        const c = e.blocked ? 0xcbd5e1 : e.color;
        fx.flash(e.x, e.y, 0.35, 0xffffff, e.blocked ? 0.7 : 0.9 + e.power * 0.75, 0.12, true, 1.3);
        fx.flash(e.x, e.y, 0.35, c, e.blocked ? 0.9 : 1.45 + e.power * 0.9, 0.24, false, 0.8);
        fx.burst(e.x, e.y, 0.35, c, e.blocked ? 8 : 18 + e.power * 16, 5 + e.power * 7, 0.45, 0.15, -9);
        fx.ring(e.x, e.y, 0.35, c, 0.2, e.blocked ? 0.9 : 1.4 + e.power * 1.6, 0.32);
        fx.light(e.x, e.y, 1.2, c, 8 + e.power * 10, 0.22);
        if (!e.blocked && e.power >= 1) {
          fx.ring(e.x, 0.03, 0, 0xffffff, 0.3, 2.5, 0.42, true, 0.65);
          this.stage.addScorch(e.x, 0.95);
        }
        this.shakeWho = 1 - e.who;
        break;
      }
      case 'shake': this.stage.shake(e.amp); break;
      case 'ko': {
        const f = sim.f[e.who];
        this.stage.shake(1);
        fx.flash(f.x, 1, 0.4, 0xffffff, 5.2, 0.52);
        fx.burst(f.x, 1, 0.4, 0xffffff, 60, 12, 0.9, 0.2, -5);
        fx.ring(f.x, 1, 0.4, 0xffffff, 0.3, 5.2, 0.72);
        this.stage.addScorch(f.x, 1.8);
        break;
      }
      case 'land':
        fx.dust(e.x, 0, 0, 10);
        fx.ring(e.x, 0.03, 0, 0xd6c3a5, 0.2, 1.15, 0.35, true, 0.42);
        break;
      case 'dash': fx.dust(e.x, 0, 0, e.back ? 10 : 14); break;
      case 'jump': fx.dust(sim.f[e.who].x, 0, 0, 6); break;
      case 'teleport':
        for (const x of [e.from, e.to]) {
          fx.flash(x, 1, 0.3, 0xffffff, 1.6, 0.2, true);
          fx.burst(x, 1, 0.3, 0xfef08a, 22, 6, 0.4, 0.12, 0);
          fx.ring(x, 1, 0.3, 0xfef08a, 0.1, 1.5, 0.3);
        }
        break;
      case 'spawn':
        if (e.kind === 'clone') {
          const p = sim.projs.find((q) => q.id === e.id);
          if (p) { fx.burst(p.x, 0.9, 0.2, 0xffffff, 26, 3, 0.5, 0.3, 0.5); fx.flash(p.x, 0.9, 0.3, 0xffffff, 2, 0.2); }
        }
        break;
      case 'boom':
        fx.flash(e.x, e.y, 0.4, 0xffffff, e.size * 1.6, 0.25);
        fx.flash(e.x, e.y, 0.4, e.color, e.size * 2.4, 0.5);
        fx.burst(e.x, e.y, 0.4, e.color, 70, e.size * 5, 0.9, 0.22, -4);
        fx.burst(e.x, e.y, 0.4, 0xffffff, 30, e.size * 3, 0.6, 0.16, -2);
        fx.ring(e.x, e.y, 0.4, e.color, 0.3, e.size * 2.2, 0.5);
        fx.ring(e.x, 0.03, 0, 0xffffff, 0.3, e.size * 2.6, 0.6, true, 0.72);
        fx.light(e.x, e.y, 1.6, e.color, 16 * e.size, 0.45);
        this.stage.addScorch(e.x, Math.min(2.6, 0.8 + e.size * 0.55));
        this.stage.shake(Math.min(0.9, 0.25 * e.size));
        break;
      case 'transform': {
        const f = sim.f[e.who];
        const col = f.def.colors.aura[e.form - 1] ?? '#ffffff';
        fx.ring(f.x, 1, 0.3, col, 0.3, 3.8, 0.6);
        fx.ring(f.x, 0.03, 0, col, 0.3, 4.4, 0.72, true);
        fx.burst(f.x, 1, 0.3, col, 80, 9, 0.9, 0.2, -2);
        fx.flash(f.x, 1.1, 0.4, col, 3.6, 0.5);
        fx.light(f.x, 1.5, 1.2, col, 24, 0.6);
        this.stage.shake(0.55);
        break;
      }
      case 'formEnd': fx.dust(sim.f[e.who].x, 0.5, 0, 14, 0xffffff, 0.8); break;
      case 'super': {
        const f = sim.f[e.who];
        this.stage.shake(0.35);
        fx.ring(f.x, 1, 0.3, 0xffffff, 0.2, 4.5, 0.6);
        fx.burst(f.x, 1, 0.3, 0xffffff, 40, 7, 0.6, 0.16, 0);
        break;
      }
      case 'charge': {
        const f = sim.f[e.who];
        fx.ring(f.x, 0.03, 0, 0xbfdbfe, 1.4, 0.2, 0.3, true, 0.5);
        break;
      }
    }
  }

  update(dt, sim, time) {
    const fx = this.stage.fx;
    const [a, b] = sim.f;
    let energy = 0;
    let bestEStr = 0;

    for (let i = 0; i < 2; i++) {
      const f = sim.f[i];
      const v = this.fighters[i];
      if (!v) continue;
      const shaking = sim.freeze > 0 && this.shakeWho === i;
      v.apply(f.world, f.x, f.y, f.facing, shaking ? Math.sin(time * 260) * 0.04 : 0);
      v.root.visible = f.visible;
      if (this.forms[i] !== f.form) {
        this.forms[i] = f.form;
        v.setForm(f.form);
      }
      v.tick(time);

      const superOn = f.st === 'attack' && !!f.move?.super;
      const chargeOn = f.st === 'charge';
      const transOn = f.st === 'transform';
      const auraCol = transOn || f.form > 0 || superOn
        ? f.def.colors.aura[Math.min(Math.max(f.form - 1, 0), f.def.maxForm - 1)]
        : '#bfe3ff';
      const power = Math.min(1.1, (f.form > 0 ? 0.65 : 0) + (chargeOn ? 0.52 + 0.12 * Math.sin(time * 20) : 0) + (transOn ? 1.0 : 0) + (superOn ? 0.52 : 0));
      const au = this.auras[i];
      au.group.position.set(f.x, f.y, 0);
      au.set(auraCol, f.visible ? power : 0, dt, time);

      if (power > 0.3 && bestEStr < power) {
        bestEStr = power * 0.85;
        this.ePos.set(f.x, f.y + 1.1, 0.35);
        this.eCol.set(auraCol);
      }
      if (f.form > 0 && f.visible && Math.random() < dt * 50) {
        fx.p(f.x + (Math.random() - 0.5) * 0.7, f.y + Math.random() * 1.8, (Math.random() - 0.5) * 0.5, 0, 1.5 + Math.random() * 2, 0, 0.6, 0.12, auraCol, 0, 0.5);
      }
      if (chargeOn && Math.random() < dt * 65) {
        const ang = Math.random() * 6.28, r = 1.1 + Math.random() * 0.8;
        fx.p(f.x + Math.cos(ang) * r, f.y + 1 + Math.sin(ang) * r, (Math.random() - 0.5) * 0.6, -Math.cos(ang) * r * 3, -Math.sin(ang) * r * 3, 0, 0.33, 0.1, 0xdbeafe);
      }
      this.sparks[i].update(f.x, f.y, f.form === 2 ? 0x7dd3fc : 0xfde047, f.visible && f.form > 0 && f.def.id === 'goku' && sim.frame % 2 === 0);

      const ball = this.balls[i];
      let showBall = false, beamOn = false;
      if (f.st === 'attack' && f.move) {
        const m = f.move;
        const t = f.t;
        if (f.def.id === 'naruto' && m.id === 'sp1' && t >= 3 && t <= 42) {
          v.jointWorld(f.world, HAND_R, f.x, f.y, f.facing, this.v1, 0.14, -0.04);
          ball.set(this.v1, t < 18 ? 0.08 + 0.22 * (t / 18) : 0.31, time, 0x38bdf8);
          showBall = true; energy = Math.max(energy, 0.6);
          if (1.25 > bestEStr) { bestEStr = 1.25; this.ePos.copy(this.v1); this.eCol.set(0x38bdf8); }
          if (t >= 18 && Math.random() < dt * 80) fx.p(this.v1.x, this.v1.y, (Math.random() - 0.5) * 0.5, -f.facing * 3, (Math.random() - 0.5) * 2, 0, 0.3, 0.14, 0x7dd3fc);
        } else if (f.def.id === 'naruto' && m.id === 'ult' && t >= 4 && t <= 36) {
          v.jointWorld(f.world, HAND_R, f.x, f.y, f.facing, this.v1, 0, 0.24);
          ball.set(this.v1, 0.14 + 0.32 * Math.min(1, t / 30), time, 0xbae6fd);
          showBall = true; energy = 1;
          bestEStr = 1.4; this.ePos.copy(this.v1); this.eCol.set(0xbae6fd);
        } else if (f.def.id === 'goku' && (m.id === 'sp1' || m.id === 'ult')) {
          const h = m.hits[0];
          v.jointWorld(f.world, HAND_R, f.x, f.y, f.facing, this.v1);
          v.jointWorld(f.world, HAND_L, f.x, f.y, f.facing, this.v2);
          this.v1.lerp(this.v2, 0.5);
          if (t >= 3 && t < h.from) {
            ball.set(this.v1, (m.id === 'ult' ? 0.52 : 0.32) * Math.min(1, t / (h.from - 6)) + f.hold * 0.004, time, 0x38bdf8);
            showBall = true; energy = Math.max(energy, m.id === 'ult' ? 1 : 0.6);
            if (1.3 > bestEStr) { bestEStr = 1.3; this.ePos.copy(this.v1); this.eCol.set(0x38bdf8); }
          }
          if (t >= h.from && t <= h.to) {
            this.v1.x += f.facing * 0.18;
            const grow = Math.min(1, (t - h.from + 1) / 3);
            const col = f.form === 2 ? 0x38bdf8 : 0x60a5fa;
            this.beams[i].set(this.v1, f.facing, 40, h.h * (m.id === 'ult' ? 0.34 : 0.42) * (1 + f.hold * 0.01) * grow, time, col, m.id === 'ult' ? 1.2 : 1.0);
            beamOn = true; energy = 1;
            bestEStr = 1.5; this.ePos.set(this.v1.x + f.facing * 1.4, this.v1.y, 0.4); this.eCol.set(col);
            for (let k = 0; k < 3; k++) {
              fx.p(this.v1.x + f.facing * Math.random() * 9, this.v1.y + (Math.random() - 0.5) * h.h, (Math.random() - 0.5) * h.h, f.facing * (6 + Math.random() * 8), (Math.random() - 0.5) * 3, 0, 0.35, 0.18, col);
            }
          }
        }
      }
      if (!showBall) ball.hide();
      if (!beamOn) this.beams[i].hide();
    }

    // Feed real-time SSS energy bounce light to both fighters
    for (const v of this.fighters) v.setEnergyLight(this.ePos, this.eCol, bestEStr);

    for (const c of this.clones) c.v.root.visible = false;
    for (const s of this.shurikens) s.hide();
    let ci = 0, si = 0;
    for (const p of sim.projs) {
      if (p.kind === 'clone') {
        const c = this.clones[ci++];
        if (!c) continue;
        c.v.root.visible = true;
        c.v.apply(c.world, p.x, 0, p.facing);
        if (Math.random() < dt * 75) fx.p(p.x - p.facing * 0.3, 0.3 + Math.random() * 1.4, (Math.random() - 0.5) * 0.4, -p.facing * 2, 0.3, 0, 0.3, 0.2, 0xfff1d6, 0, 1, 0.5);
      } else {
        const s = this.shurikens[si++];
        if (!s) continue;
        s.set(p.x, p.y, time, p.attached ? 1.5 : 1);
        energy = 1;
        for (let k = 0; k < 2; k++) {
          const ang = Math.random() * 6.28;
          fx.p(p.x + Math.cos(ang) * 0.8, p.y + Math.sin(ang) * 0.8, (Math.random() - 0.5) * 0.4, Math.cos(ang) * 3 - p.vx * 0.2, Math.sin(ang) * 3, 0, 0.35, 0.16, 0xbae6fd);
        }
      }
    }
    if (sim.superT) energy = 1;

    const cine = sim.superT ? { x: sim.f[sim.superT.who].x, y: 0, dir: sim.f[sim.superT.who].facing } : null;
    this.stage.update(dt, {
      mid: (a.x + b.x) / 2,
      spread: Math.abs(a.x - b.x),
      top: Math.max(a.y, b.y),
      cine,
      ko: sim.phase === 'ko' && sim.slowT > 0,
    });
    this.energy = energy;
  }
}
