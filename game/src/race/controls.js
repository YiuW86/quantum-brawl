import { clamp } from '../util.js';
import { vibrate } from '../input.js';
import { ICONS } from './racers.js';

/* Local racing controls: on-screen steering buttons or phone tilt, ability buttons,
   keyboard and gamepad. Writes into a racer's input object. */
export class RaceControls {
  constructor(root, { onPause }) {
    this.root = root; this.onPause = onPause;
    this.mode = localStorage.getItem('qb_steer') ?? 'buttons'; // 'buttons' | 'tilt'
    this.sens = +(localStorage.getItem('qb_tilt') ?? 22);
    this.s = { left: false, right: false, boost: false, drift: false, fire: false, shield: false, pickMove: 0 };
    this.keys = new Set(); this.padPrev = {};
    this.tilt = 0; this.tiltZero = null; this.tiltRaw = 0; this.tiltOk = false;
    this.enabled = false;
    this.build();
    window.addEventListener('keydown', (e) => {
      if (!this.enabled || e.repeat) return;
      this.keys.add(e.code);
      if (['KeyJ', 'Space', 'KeyX', 'Enter'].includes(e.code)) this.s.fire = true;
      if (['KeyK', 'KeyZ'].includes(e.code)) this.s.shield = true;
      if (['KeyA', 'ArrowLeft'].includes(e.code)) this.s.pickMove = -1;
      if (['KeyD', 'ArrowRight'].includes(e.code)) this.s.pickMove = 1;
      if (e.code === 'KeyP') this.onPause();
      if (!this.root.classList.contains('no-touch')) this.root.classList.add('no-touch');
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    this.onOrient = (e) => {
      if (e.beta === null) return;
      this.tiltOk = true;
      const ang = (screen.orientation?.angle ?? window.orientation ?? 0);
      // in landscape the steering axis is beta; its sign depends on which way the phone is turned
      let v = ang === 90 ? e.beta : ang === 270 || ang === -90 ? -e.beta : e.gamma;
      this.tiltRaw = v;
      if (this.tiltZero === null) this.tiltZero = v;
      this.tilt = clamp((v - this.tiltZero) / this.sens, -1, 1);
    };
  }

  build() {
    const el = document.createElement('div');
    el.className = 'race-ui';
    el.innerHTML = `
      <div class="steer"><button class="st l" data-b="left">◀</button><button class="st r" data-b="right">▶</button></div>
      <div class="tilt-ind"><div class="phone"><i></i></div><span>TILT TO STEER</span><button class="recal">CENTER</button></div>
      <div class="acts">
        <button class="act rocket" data-b="fire">${ICONS.rocket}<span class="n">×1</span></button>
        <button class="act shield" data-b="shield">${ICONS.shield}</button>
        <button class="act boost" data-b="boost">${ICONS.boost}<span class="meter"><i></i></span><label>BOOST</label></button>
        <button class="act drift" data-b="drift">DRIFT</button>
      </div>
      <button class="rpause" aria-label="Pause"><svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/></svg></button>`;
    this.root.appendChild(el);
    this.el = el;
    el.querySelectorAll('[data-b]').forEach((b) => {
      const name = b.dataset.b;
      const down = (e) => {
        e.preventDefault(); try { b.setPointerCapture?.(e.pointerId); } catch (_) {}
        b.classList.add('down');
        if (name === 'fire' || name === 'shield') this.s[name] = true; else this.s[name] = true;
        if (name === 'left') this.s.pickMove = -1;
        if (name === 'right') this.s.pickMove = 1;
        vibrate(10);
      };
      const up = (e) => { e.preventDefault(); b.classList.remove('down'); if (!['fire', 'shield'].includes(name)) this.s[name] = false; };
      b.addEventListener('pointerdown', down); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    });
    el.querySelector('.rpause').addEventListener('click', () => this.onPause());
    el.querySelector('.recal').addEventListener('pointerdown', (e) => { e.stopPropagation(); this.tiltZero = this.tiltRaw; vibrate(20); });
    this.setMode(this.mode);
  }

  setMode(m) {
    this.mode = m; localStorage.setItem('qb_steer', m);
    this.el.classList.toggle('tilt', m === 'tilt');
    if (m === 'tilt') this.startTilt(); else window.removeEventListener('deviceorientation', this.onOrient);
  }
  async startTilt() {
    try { if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) await DeviceOrientationEvent.requestPermission(); } catch (_) {}
    window.removeEventListener('deviceorientation', this.onOrient);
    window.addEventListener('deviceorientation', this.onOrient);
  }
  setVisible(v) {
    this.el.classList.toggle('show', v); this.enabled = v;
    if (v) this.tiltZero = null;
    if (!v) Object.assign(this.s, { left: false, right: false, boost: false, drift: false, fire: false, shield: false, pickMove: 0 });
  }

  /** Reflect a racer's ability state on the buttons. */
  setHud(r, local) {
    if (!local) return;
    const c = this.cache ?? (this.cache = {});
    const pk = r.picks.length > 0;
    if (c.pk !== pk) { c.pk = pk; this.el.classList.toggle('picking', pk); }
    const a = Math.floor(r.ammo);
    if (c.a !== a) { c.a = a; this.el.querySelector('.rocket .n').textContent = '×' + a; this.el.querySelector('.rocket').classList.toggle('empty', a === 0); }
    const rl = Math.round((a < r.maxAmmo ? r.reloadT / r.reloadTime : 1) * 20);
    if (c.rl !== rl) { c.rl = rl; this.el.querySelector('.rocket').style.setProperty('--p', rl * 5 + '%'); }
    const sh = r.shieldT > 0 ? 100 : r.shieldCD > 0 ? Math.round(100 - (r.shieldCD / (r.shieldCool + r.shieldDur)) * 100) : 100;
    if (c.sh !== sh) { c.sh = sh; const b = this.el.querySelector('.shield'); b.style.setProperty('--p', sh + '%'); b.classList.toggle('cd', r.shieldCD > 0 && r.shieldT <= 0); b.classList.toggle('on', r.shieldT > 0); }
    const bo = Math.round(r.boost * 100);
    if (c.bo !== bo) { c.bo = bo; this.el.querySelector('.boost .meter i').style.height = bo + '%'; }
    if (this.mode === 'tilt') { const t = Math.round(this.tilt * 20); if (c.t !== t) { c.t = t; this.el.querySelector('.tilt-ind .phone').style.transform = `rotate(${this.tilt * 30}deg)`; } }
  }

  apply(I) {
    const s = this.s, k = this.keys;
    let steer = 0;
    if (this.mode === 'tilt' && this.tiltOk) steer = this.tilt;
    if (s.left || k.has('KeyA') || k.has('ArrowLeft')) steer = -1;
    if (s.right || k.has('KeyD') || k.has('ArrowRight')) steer = 1;
    let boost = s.boost || k.has('KeyL') || k.has('ShiftLeft') || k.has('ArrowUp') || k.has('KeyW');
    let drift = s.drift || k.has('KeyS') || k.has('ArrowDown') || k.has('KeyC');
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const p = pads && [...pads].find((q) => q && q.connected);
    if (p) {
      const ax = p.axes[0] ?? 0;
      if (Math.abs(ax) > 0.15) steer = ax;
      if (p.buttons[14]?.pressed) steer = -1;
      if (p.buttons[15]?.pressed) steer = 1;
      const b = (i) => !!p.buttons[i]?.pressed;
      const edge = (i, fn) => { if (b(i) && !this.padPrev[i]) fn(); this.padPrev[i] = b(i); };
      edge(0, () => (s.fire = true)); edge(1, () => (s.shield = true)); edge(9, () => this.onPause());
      edge(14, () => (s.pickMove = -1)); edge(15, () => (s.pickMove = 1));
      if (b(7) || b(2) || b(6) && false) boost = true;
      if (b(4) || b(5) || b(3) || b(6)) drift = true;
      const sx = ax > 0.6 ? 1 : ax < -0.6 ? -1 : 0;
      if (sx && sx !== this.padPrev.sx) s.pickMove = sx; this.padPrev.sx = sx;
    }
    I.steer = steer; I.boost = boost; I.drift = drift;
    if (s.fire) { I.fire = true; s.fire = false; }
    if (s.shield) { I.shield = true; s.shield = false; }
    if (s.pickMove) { I.pickMove = s.pickMove; s.pickMove = 0; }
  }
}
