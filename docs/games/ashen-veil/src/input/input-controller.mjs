// SRP: Keyboard, pointer aim/target-lock, fixed/floating virtual pad, and combat action button bindings.
const MOVE_KEYS = new Set(['KeyW', 'KeyZ', 'KeyA', 'KeyQ', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
const COMBAT_KEYS = new Set([...MOVE_KEYS, 'Space', 'KeyF', 'KeyE', 'KeyC', 'ShiftLeft', 'ShiftRight']);

export function createInputController({
  canvas,
  pad,
  knob,
  actionButtons = {},
  unproject = (x, y) => ({ x, y }),
  isMatchActive = () => true,
  isModalOpen = () => false,
  isBlocked = () => false,
  isAgentControlled = () => false,
  getSquad = () => null,
  getHeroTeam = () => 0,
  getStickConfig = () => ({ mode: 'fixed', radius: 0.35 }),
  onAction = () => {},
  onTargetPick = () => {},
  onTargetLock = () => {},
  onWorldGate = () => {},
  onEscapeModal = () => {},
  onUnlockAudio = () => {},
} = {}) {
  const keys = new Set();
  let touch = { x: 0, y: 0 };
  let joystick = null;
  let stickOrigin = null;
  let aim = undefined;

  const pressed = (...codes) => Number(codes.some((c) => keys.has(c)));

  function releaseStick() {
    joystick = null;
    stickOrigin = null;
    touch = { x: 0, y: 0 };
    if (pad) Object.assign(pad.style, { left: '', top: '', bottom: '' });
    if (knob) knob.style.transform = '';
  }

  function clearAll() {
    keys.clear();
    aim = undefined;
    releaseStick();
  }

  function startStick(event, owner, origin) {
    if (joystick !== null) return;
    onUnlockAudio();
    event.preventDefault();
    joystick = event.pointerId;
    stickOrigin = origin;
    owner.setPointerCapture(event.pointerId);
    movePad(event);
  }

  function movePad(event) {
    if (joystick !== event.pointerId || !stickOrigin || !pad) return;
    const { radius: stickRadius } = getStickConfig();
    const dx = event.clientX - stickOrigin.x;
    const dy = event.clientY - stickOrigin.y;
    const length = Math.hypot(dx, dy);
    const radius = Math.max(18, pad.getBoundingClientRect().width * (stickRadius || 0.35));
    const mag = Math.max(0, Math.min(1, (length / radius - 0.12) / 0.88));
    touch = length ? { x: (dx / length) * mag, y: (dy / length) * mag } : { x: 0, y: 0 };
    if (knob) knob.style.transform = `translate(${touch.x * 28}px,${touch.y * 28}px)`;
    if (mag > 0.25) onAction('move');
  }

  function handleKey(event, down) {
    const code = event.code;
    if (code === 'Escape' && down && !event.repeat && isModalOpen()) {
      event.preventDefault();
      onEscapeModal();
      return;
    }
    if (!isMatchActive() || isModalOpen()) return;
    if (down && (isBlocked() || event.target?.matches?.('select,input,textarea'))) return;
    if ((code === 'KeyT' || code === 'Escape') && getSquad() && down && !event.repeat) {
      event.preventDefault();
      onTargetLock(code === 'KeyT' ? { lock: true } : { unlock: true });
      return;
    }
    if (code === 'KeyG' && down && !event.repeat && onWorldGate()) {
      event.preventDefault();
      return;
    }
    if (!COMBAT_KEYS.has(code)) return;
    event.preventDefault();
    if (down) {
      onUnlockAudio();
      keys.add(code);
      if (!event.repeat) {
        if (code === 'Space') onAction('attack', 0.16);
        if (code === 'KeyF') onAction('cast');
        if (code === 'KeyE') onAction('parry');
        if (code === 'KeyC') onAction('cover');
        if (code === 'ShiftLeft' || code === 'ShiftRight') onAction('dash', 0.14);
        if (MOVE_KEYS.has(code)) onAction('move');
      }
    } else {
      keys.delete(code);
    }
  }

  const onKeyDown = (e) => handleKey(e, true);
  const onKeyUp = (e) => handleKey(e, false);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  if (pad) {
    pad.onpointerdown = (ev) => {
      if (isBlocked() || isAgentControlled()) return;
      const r = pad.getBoundingClientRect();
      startStick(ev, pad, { x: r.left + r.width / 2, y: r.top + r.height / 2 });
    };
  }

  if (canvas) {
    canvas.onpointerdown = (ev) => {
      if (!isMatchActive() || isModalOpen() || isBlocked() || isAgentControlled()) return;
      onUnlockAudio();
      const rect = canvas.getBoundingClientRect();
      const { mode } = getStickConfig();
      if (ev.pointerType === 'touch' && mode === 'floating' && ev.clientX < rect.left + rect.width * 0.38 && ev.clientY > rect.top + rect.height * 0.52) {
        startStick(ev, canvas, { x: ev.clientX, y: ev.clientY });
        return;
      }
      aim = unproject(((ev.clientX - rect.left) * 768) / rect.width, ((ev.clientY - rect.top) * 512) / rect.height);
      const squad = getSquad();
      if (squad) {
        const heroTeam = getHeroTeam();
        const selected = squad.fighters
          .filter((u) => u.hp > 0 && u.team !== heroTeam)
          .sort((a, b) => Math.hypot(a.x - aim.x, a.y - 48 - aim.y) - Math.hypot(b.x - aim.x, b.y - 48 - aim.y))[0];
        if (selected && Math.hypot(selected.x - aim.x, selected.y - 48 - aim.y) < (ev.pointerType === 'touch' ? 42 : 31)) {
          onTargetPick(selected.label);
          if (ev.pointerType === 'touch') return;
        }
        if (ev.pointerType === 'touch') return;
      }
      onAction('attack', 0.24);
    };
  }

  for (const node of [canvas, pad].filter(Boolean)) {
    node.onpointermove = movePad;
    node.onlostpointercapture = (ev) => { if (ev.pointerId === joystick) releaseStick(); };
    node.onpointercancel = node.onlostpointercapture;
  }

  for (const [btn, fn] of Array.isArray(actionButtons) ? actionButtons : Object.values(actionButtons)) {
    if (!btn) continue;
    btn.onpointerdown = (ev) => {
      onUnlockAudio();
      if (ev.pointerType === 'touch' && !isBlocked() && !isAgentControlled()) fn();
    };
    btn.onclick = (ev) => {
      onUnlockAudio();
      if (ev?.pointerType !== 'touch' && !isBlocked()) fn();
    };
  }

  return {
    getMoveVector: () => ({
      x: pressed('KeyD', 'ArrowRight') - pressed('KeyQ', 'KeyA', 'ArrowLeft') + touch.x,
      y: pressed('KeyS', 'ArrowDown') - pressed('KeyW', 'KeyZ', 'ArrowUp') + touch.y,
    }),
    getAim: () => aim,
    clearAim: () => { aim = undefined; },
    releaseStick,
    clearAll,
    destroy() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    },
  };
}
