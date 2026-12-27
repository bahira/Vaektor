// Keyboard + gamepad + on-screen touch -> per-player button state.
import { emptyButtons } from './types.mjs';

const MAP1 = {
  KeyA: 'left', KeyD: 'right', KeyW: 'up', KeyS: 'down',
  KeyJ: 'light', KeyK: 'heavy', KeyU: 'sp1', KeyI: 'sp2', KeyO: 'ult',
  KeyL: 'block', ShiftLeft: 'dash', KeyY: 'charge', KeyT: 'transform',
};
const MAP2 = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
  Numpad1: 'light', Numpad2: 'heavy', Numpad3: 'block', Numpad4: 'sp1', Numpad5: 'sp2', Numpad6: 'ult',
  Numpad0: 'dash', Numpad7: 'charge', Numpad9: 'transform',
  Digit1: 'light', Digit2: 'heavy', Digit3: 'block', Digit4: 'sp1', Digit5: 'sp2', Digit6: 'ult',
  Digit0: 'dash', Digit7: 'charge', Digit9: 'transform',
};
const PAD = {
  0: 'up', 1: 'sp1', 2: 'light', 3: 'heavy', 4: 'block', 5: 'sp2', 6: 'charge', 7: 'ult',
  10: 'dash', 11: 'transform', 12: 'up', 13: 'down', 14: 'left', 15: 'right',
};
const BUTTONS = ['left', 'right', 'up', 'down', 'block', 'dash', 'light', 'heavy', 'sp1', 'sp2', 'ult', 'transform', 'charge'];

export class Input {
  constructor() {
    this.keys = new Set();
    this.tap = [false, false];
    this.lastL = [0, 0];
    this.lastR = [0, 0];
    this.wasL = [false, false];
    this.wasR = [false, false];
    this.out = [emptyButtons(), emptyButtons()];
    this.touch = [emptyButtons(), emptyButtons()];
    this.pulses = [{}, {}];

    window.addEventListener('keydown', (e) => {
      if (MAP1[e.code] || MAP2[e.code]) e.preventDefault();
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.clearTouch(); });
  }

  setTouch(i, next) {
    const prev = this.touch[i];
    const pulse = this.pulses[i];
    for (const b of BUTTONS) {
      if (next[b] && !prev[b]) pulse[b] = 5;
      prev[b] = next[b];
    }
  }

  setTouchButton(i, key, on) {
    const prev = this.touch[i];
    if (on && !prev[key]) this.pulses[i][key] = 5;
    prev[key] = on;
  }

  clearTouch() {
    for (const t of this.touch) for (const b of BUTTONS) t[b] = false;
    this.pulses = [{}, {}];
  }

  readPad(gp, o) {
    if (!gp) return;
    const b = gp.buttons;
    const down = (i) => !!b[i]?.pressed;
    for (const k in PAD) if (down(Number(k))) o[PAD[k]] = true;
    if ((gp.axes[0] ?? 0) > 0.45) o.right = true;
    if ((gp.axes[0] ?? 0) < -0.45) o.left = true;
    if ((gp.axes[1] ?? 0) > 0.55) o.down = true;
    if ((gp.axes[1] ?? 0) < -0.55) o.up = true;
  }

  poll(single, frame) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (let i = 0; i < 2; i++) {
      const o = this.out[i];
      for (const k of BUTTONS) o[k] = false;
      const maps = single ? (i === 0 ? [MAP1, MAP2] : []) : [i === 0 ? MAP1 : MAP2];
      for (const m of maps) for (const code in m) if (this.keys.has(code)) o[m[code]] = true;
      if (single) {
        if (i === 0) { this.readPad(pads[0], o); this.readPad(pads[1], o); }
      } else this.readPad(pads[i], o);
      const t = this.touch[i];
      const pulse = this.pulses[i];
      for (const b of BUTTONS) {
        if (t[b]) o[b] = true;
        const n = pulse[b];
        if (n && n > 0) { o[b] = true; pulse[b] = n - 1; }
        else if (n === 0) delete pulse[b];
      }
      const l = o.left, r = o.right;
      if (l && !this.wasL[i]) { if (frame - this.lastL[i] < 15) this.tap[i] = true; this.lastL[i] = frame; }
      if (r && !this.wasR[i]) { if (frame - this.lastR[i] < 15) this.tap[i] = true; this.lastR[i] = frame; }
      this.wasL[i] = l;
      this.wasR[i] = r;
      if (this.tap[i]) { o.dash = true; this.tap[i] = false; }
    }
  }

  get(i) { return this.out[i]; }
}
