import { clamp } from './util.js';

export function vibrate(ms) {
  if (localStorage.getItem('qb_haptics') === '0') return;
  try {
    if (window.AndroidBridge?.vibrate) window.AndroidBridge.vibrate(ms | 0);
    else navigator.vibrate?.(ms);
  } catch (e) { /* ignore */ }
}

import { ICONS } from './icons.js';

export class Controls {
  constructor(root, { onPause }) {
    this.root = root;
    this.onPause = onPause;
    this.state = { x: 0, y: 0, jump: false, jumpHeld: false, punch: false, shoot: false, special: false, shield: false, downTap: false };
    this.keys = new Set();
    this.stick = { id: null, ox: 0, oy: 0, x: 0, y: 0, lastY: 0, lastT: 0 };
    this.enabled = false;
    this.usingTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    this.buildDOM();
    this.bindKeys();
    this.padPrev = {};
  }

  buildDOM() {
    const el = document.createElement('div');
    el.className = 'touch-ui';
    el.innerHTML = `
      <div class="stick-zone"><div class="stick-base"><div class="stick-knob"></div></div><div class="stick-hint">MOVE</div></div>
      <div class="btns">
        <button class="tb b-shield" data-b="shield">${ICONS.shield}<span>SHIELD</span></button>
        <button class="tb b-shoot" data-b="shoot">${ICONS.shoot}<span>SHOOT</span></button>
        <button class="tb b-special" data-b="special">${ICONS.special}<span>SPECIAL</span></button>
        <button class="tb b-punch" data-b="punch">${ICONS.punch}<span>PUNCH</span></button>
        <button class="tb b-jump" data-b="jump">${ICONS.jump}<span>JUMP</span></button>
      </div>
      <button class="pause-btn" aria-label="Pause">${ICONS.pause}</button>`;
    this.root.appendChild(el);
    this.el = el;
    const zone = el.querySelector('.stick-zone');
    this.base = el.querySelector('.stick-base');
    this.knob = el.querySelector('.stick-knob');
    const s = this.stick;
    const R = () => this.base.offsetWidth * 0.42;
    zone.addEventListener('pointerdown', (e) => {
      if (s.id !== null) return;
      e.preventDefault();
      s.id = e.pointerId;
      try { zone.setPointerCapture(e.pointerId); } catch (_) {}
      const r = zone.getBoundingClientRect();
      s.ox = e.clientX - r.left; s.oy = e.clientY - r.top;
      this.base.style.left = s.ox + 'px'; this.base.style.top = s.oy + 'px';
      this.base.classList.add('on');
      s.x = s.y = 0; this.moveKnob(0, 0);
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== s.id) return;
      const r = zone.getBoundingClientRect();
      let dx = e.clientX - r.left - s.ox, dy = e.clientY - r.top - s.oy;
      const rad = R(), l = Math.hypot(dx, dy);
      if (l > rad * 1.35) { // drag the base along (floating stick)
        const k = (l - rad * 1.35) / l;
        s.ox += dx * k; s.oy += dy * k; dx -= dx * k; dy -= dy * k;
        this.base.style.left = s.ox + 'px'; this.base.style.top = s.oy + 'px';
      }
      const nx = clamp(dx / rad, -1, 1), ny = clamp(-dy / rad, -1, 1);
      const now = performance.now();
      if (ny > -0.3) s.lastT = now;
      if (ny < -0.7 && s.y >= -0.7 && now - s.lastT < 160) this.state.downTap = true;
      s.x = nx; s.y = ny;
      this.moveKnob(clamp(dx, -rad, rad), clamp(dy, -rad, rad));
    });
    const end = (e) => {
      if (e.pointerId !== s.id) return;
      s.id = null; s.x = s.y = 0;
      this.base.classList.remove('on');
      this.moveKnob(0, 0);
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);

    el.querySelectorAll('.tb').forEach((b) => {
      const name = b.dataset.b;
      const down = (e) => {
        e.preventDefault();
        try { b.setPointerCapture?.(e.pointerId); } catch (_) {}
        b.classList.add('down');
        if (name === 'shield') this.state.shield = true;
        else this.state[name] = true;
        if (name === 'jump') this.state.jumpHeld = true;
        vibrate(12);
      };
      const up = (e) => {
        e.preventDefault();
        b.classList.remove('down');
        if (name === 'shield') this.state.shield = false;
        if (name === 'jump') this.state.jumpHeld = false;
      };
      b.addEventListener('pointerdown', down);
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    });
    el.querySelector('.pause-btn').addEventListener('click', () => this.onPause());
  }

  moveKnob(dx, dy) { this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`; }

  bindKeys() {
    const map = { KeyJ: 'punch', KeyZ: 'punch', KeyK: 'shoot', KeyX: 'shoot', KeyL: 'special', KeyC: 'special', Space: 'jump', KeyW: 'jump', ArrowUp: 'jump' };
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (!this.enabled) return;
      const b = map[e.code];
      if (b) { this.state[b] = true; if (b === 'jump') this.state.jumpHeld = true; }
      if (e.code === 'KeyS' || e.code === 'ArrowDown') this.state.downTap = true;
      if (e.code === 'Escape' || e.code === 'KeyP') this.onPause();
      if (this.usingTouch) { this.usingTouch = false; this.root.classList.add('no-touch'); }
    });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); if (['Space', 'KeyW', 'ArrowUp'].includes(e.code)) this.state.jumpHeld = false; });
  }

  setVisible(v) { this.el.classList.toggle('show', v); this.enabled = v; if (!v) this.reset(); }
  reset() {
    Object.assign(this.state, { x: 0, y: 0, jump: false, punch: false, shoot: false, special: false, shield: false, downTap: false });
    this.stick.id = null; this.base.classList.remove('on'); this.moveKnob(0, 0);
    this.el.querySelectorAll('.tb.down').forEach((b) => b.classList.remove('down'));
  }

  /** Writes the merged controller state into a fighter's input (one-shot presses consumed). */
  apply(f) {
    const s = this.state, k = this.keys, I = f.input;
    let x = this.stick.x, y = this.stick.y;
    if (k.has('KeyA') || k.has('ArrowLeft')) x = -1;
    if (k.has('KeyD') || k.has('ArrowRight')) x = 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y = -1;
    if (k.has('KeyW') || k.has('ArrowUp')) y = Math.max(y, 0.8);
    let shield = s.shield || k.has('ShiftLeft') || k.has('ShiftRight') || k.has('Semicolon');
    // gamepad
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const p = pads && [...pads].find((q) => q && q.connected);
    if (p) {
      const ax = p.axes[0] ?? 0, ay = p.axes[1] ?? 0;
      if (Math.abs(ax) > 0.2) x = ax;
      if (Math.abs(ay) > 0.2) y = -ay;
      if (p.buttons[14]?.pressed) x = -1;
      if (p.buttons[15]?.pressed) x = 1;
      if (p.buttons[13]?.pressed) y = -1;
      const b = (i) => !!p.buttons[i]?.pressed;
      const edge = (i, name) => { if (b(i) && !this.padPrev[i]) s[name] = true; this.padPrev[i] = b(i); };
      edge(0, 'jump'); edge(2, 'punch'); edge(3, 'shoot'); edge(1, 'special');
      if (b(9) && !this.padPrev[9]) this.onPause(); this.padPrev[9] = b(9);
      if (b(4) || b(5) || b(6) || b(7)) shield = true;
      if (y < -0.7 && !(this.padPrev.down)) s.downTap = true;
      this.padPrev.down = y < -0.7;
    }
    I.x = x; I.y = y; I.shield = shield;
    I.jumpHeld = s.jumpHeld;
    for (const n of ['jump', 'punch', 'shoot', 'special', 'downTap']) { if (s[n]) { I[n] = true; s[n] = false; } }
  }
}
