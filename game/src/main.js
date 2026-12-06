import * as THREE from 'three';
import { CHARACTERS, charById, Rig } from './characters.js';
import { STAGES, stageById, buildStage } from './stages.js';
import { Match } from './game.js';
import { Controls, vibrate } from './input.js';
import { audio } from './audio.js';
import { FX } from './fx.js';
import { rand, pick, damp, clamp } from './util.js';
import { RaceControls } from './race/controls.js';
import { raceMenus } from './race/menus.js';
import { tvMenus, isTV } from './tv.js';

const $ = (s, el = document) => el.querySelector(s);
const html = (s) => { const t = document.createElement('template'); t.innerHTML = s.trim(); return t.content.firstElementChild; };
const VERSION = '0.2.0';

class App {
  constructor() {
    this.quality = localStorage.getItem('qb_quality') ?? 'high';
    this.canvas = $('#c');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.ui = $('#ui');
    this.controls = new Controls($('#ui'), { onPause: () => this.togglePause() });
    this.raceControls = new RaceControls($('#ui'), { onPause: () => this.togglePause() });
    this.initRaceSel();
    this.initTvKeys();
    this.setBtnSize(localStorage.getItem('qb_btn') ?? 'm');
    this.match = null;
    this.screen = null;
    this.sel = {
      char: localStorage.getItem('qb_char') ?? 'penguin',
      cpus: +(localStorage.getItem('qb_cpus') ?? 3),
      level: +(localStorage.getItem('qb_level') ?? 2),
      stocks: +(localStorage.getItem('qb_stocks') ?? 3),
      cpuChars: ['random', 'random', 'random'],
      stage: 'quantum',
      training: false,
    };
    this.fpsOn = localStorage.getItem('qb_fps') === '1';
    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.onAndroidBack = () => this.back();
    window.onAppPause = () => { if (this.match && this.match.phase === 'play' && !this.match.paused) this.togglePause(); audio.suspend(); };
    window.onAppResume = () => audio.resume();
    document.addEventListener('visibilitychange', () => { if (document.hidden) window.onAppPause(); else audio.resume(); });
    window.addEventListener('keydown', (e) => { if (e.code === 'Escape' && !this.match) this.back(); });
    // unlock audio on the first touch anywhere
    const unlock = () => audio.unlock();
    window.addEventListener('pointerdown', unlock, { capture: true });
    window.addEventListener('keydown', unlock, { capture: true });
  }

  async init() {
    await Promise.race([
      Promise.all([document.fonts.load('100px "Lilita One"'), document.fonts.load('800 20px Nunito')]),
      new Promise((r) => setTimeout(r, 2500)),
    ]);
    this.makePortraits();
    this.makeStageThumbs();
    this.buildMenuScene();
    $('#boot').classList.add('gone');
    setTimeout(() => $('#boot').remove(), 600);
    this.showTitle();
    this.last = performance.now();
    this.fps = { n: 0, t: 0, el: html('<div class="fps"></div>') };
    document.body.appendChild(this.fps.el);
    this.fps.el.style.display = this.fpsOn ? 'block' : 'none';
    this.renderer.setAnimationLoop(() => this.frame());
  }

  resize() {
    this.w = window.innerWidth; this.h = window.innerHeight;
    const pr = this.quality === 'high' ? Math.min(window.devicePixelRatio || 1, 1.6) : Math.min(window.devicePixelRatio || 1, 1.0);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(this.w, this.h);
    if (this.menuCam) { this.menuCam.aspect = this.w / this.h; this.menuCam.updateProjectionMatrix(); }
    this._showroom?.resize(this.w, this.h);
    this.match?.resize?.();
  }

  setBtnSize(s) {
    document.documentElement.style.setProperty('--btn', { s: '0.85', m: '1', l: '1.18' }[s] ?? '1');
    localStorage.setItem('qb_btn', s);
  }

  /* --------------------------- offscreen renders --------------------------- */
  renderToDataURL(scene, cam, w, h, transparent = true) {
    const rt = new THREE.WebGLRenderTarget(w, h, { samples: 4, colorSpace: THREE.SRGBColorSpace });
    const r = this.renderer;
    const prevClear = r.getClearAlpha();
    r.setClearColor(0x000000, transparent ? 0 : 1);
    r.setRenderTarget(rt);
    r.clear();
    r.render(scene, cam);
    const buf = new Uint8Array(w * h * 4);
    r.readRenderTargetPixels(rt, 0, 0, w, h, buf);
    r.setRenderTarget(null);
    r.setClearColor(0x000000, prevClear);
    rt.dispose();
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) img.data.set(buf.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    ctx.putImageData(img, 0, 0);
    return c.toDataURL('image/png');
  }

  makePortraits() {
    this.portraits = {};
    const sc = new THREE.Scene();
    sc.add(new THREE.HemisphereLight(0xdfe8ff, 0x6a5a8a, 1.8));
    const d = new THREE.DirectionalLight(0xffffff, 2.2); d.position.set(2, 4, 5); sc.add(d);
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
    for (const c of CHARACTERS) {
      const rig = new Rig(c.id);
      sc.add(rig.root);
      for (let i = 0; i < 30; i++) rig.update(1 / 30, { facing: 1, anim: 'showcase', yawOverride: 0.35, animT: 0, vx: 0, vy: 0, grounded: true });
      rig.blink = 5;
      for (const e of rig.parts.eyes) e.scale.y = 1;
      cam.position.set(0.7, 1.55, 3.6); cam.lookAt(0.05, 1.3, 0);
      this.portraits[c.id] = this.renderToDataURL(sc, cam, 256, 256);
      sc.remove(rig.root); rig.dispose();
    }
  }

  makeStageThumbs() {
    this.thumbs = {};
    for (const s of STAGES) {
      const sc = new THREE.Scene();
      const v = buildStage(sc, s, 'low');
      v.update(0.5, 0.3);
      const cam = new THREE.PerspectiveCamera(40, 16 / 9, 0.5, 200);
      cam.position.set(0, 5.5, 24); cam.lookAt(0, 2.5, 0);
      this.thumbs[s.id] = this.renderToDataURL(sc, cam, 512, 288, false);
      sc.traverse((o) => { o.geometry?.dispose(); if (o.material) [].concat(o.material).forEach((m) => { m.map?.dispose(); m.dispose(); }); });
    }
  }

  /* ------------------------------ menu scene ------------------------------ */
  buildMenuScene() {
    const sc = (this.menuScene = new THREE.Scene());
    this.menuStage = buildStage(sc, stageById('quantum'), this.quality);
    this.menuCam = new THREE.PerspectiveCamera(38, this.w / this.h, 0.5, 200);
    this.menuFx = new FX(sc);
    this.menuRigs = CHARACTERS.map((c, i) => {
      const r = new Rig(c.id);
      r.root.position.set(-4.5 + i * 3, 0, 0);
      r.home = r.root.position.clone();
      sc.add(r.root);
      r.anim = 'showcase'; r.animT = 0; r.facing = 1; r.yawO = 0.2; r.vy = 0; r.jumpY = 0;
      return r;
    });
    this.menuT = 0;
    this.menuMode = 'title';
    this.camTarget = { pos: new THREE.Vector3(0, 3, 15), look: new THREE.Vector3(0, 1.5, 0) };
    this.menuCam.position.set(0, 4, 18);
  }

  setMenuMode(mode) {
    this.menuMode = mode;
    const sel = this.sel.char;
    this.menuRigs.forEach((r, i) => {
      r.root.visible = mode !== 'select' || r.id === sel;
      r.root.position.copy(r.home);
      if (mode === 'select' && r.id === sel) r.root.position.set(0, 0, 0);
    });
  }

  updateMenu(dt) {
    this.menuT += dt;
    const t = this.menuT;
    this.menuStage.update(dt, 0.25 + Math.sin(t * 0.7) * 0.1);
    this.menuFx.update(dt);
    const ct = this.camTarget;
    if (this.menuMode === 'title') {
      ct.pos.set(Math.sin(t * 0.15) * 3.5, 2.6 + Math.sin(t * 0.2) * 0.4, 12.5);
      ct.look.set(0, 1.3, 0);
    } else if (this.menuMode === 'menu') {
      ct.pos.set(-4.5 + Math.sin(t * 0.12) * 1.2, 2.8, 12.5);
      ct.look.set(-2.5, 1.4, 0);
    } else if (this.menuMode === 'select') {
      const a = this.w / this.h;
      const lx = a > 1.9 ? 0.55 : a > 1.6 ? 0.35 : 0.1;
      ct.pos.set(lx, 1.6, 6.0);
      ct.look.set(lx, 1.0, 0);
    } else {
      ct.pos.set(Math.sin(t * 0.1) * 6, 6, 20); ct.look.set(0, 3, -4);
    }
    const k = 1 - Math.exp(-3 * dt);
    this.menuCam.position.lerp(ct.pos, k);
    this._look = this._look ?? ct.look.clone();
    this._look.lerp(ct.look, k);
    this.menuCam.lookAt(this._look);
    for (const r of this.menuRigs) {
      if (!r.root.visible) continue;
      // occasional celebratory hops
      if (r.anim === 'victory') { r.animT += dt; if (r.animT > 1.6) { r.anim = 'showcase'; r.animT = 0; } }
      else if (this.menuMode !== 'select' && Math.random() < dt * 0.12) { r.anim = 'victory'; r.animT = 0; }
      let s = { facing: 1, anim: r.anim, animT: r.animT, animP: 0, vx: 0, vy: 0, grounded: true, yawOverride: this.menuMode === 'select' ? Math.sin(t * 0.5) * 0.35 + 0.2 : (r.home.x < 0 ? 0.3 : -0.3) };
      if (this.menuMode === 'select' && r.spinT > 0) { r.spinT -= dt; s.yawOverride = 0.2 + (1 - r.spinT / 0.6) * Math.PI * 2; }
      r.update(dt, s);
      if (this.menuMode === 'select' && r.shotT !== undefined) {
        r.shotT += dt;
        if (r.shotT < 0.5) r.update(0, { ...s, anim: 'shoot', animP: r.shotT / 0.5 });
      }
    }
  }

  /* -------------------------------- frame -------------------------------- */
  frame() {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (this.match) {
      const m = this.match;
      m.update(dt);
      if (m.render) m.render(this.renderer); else this.renderer.render(m.scene, m.camera);
    } else if (this.menuMode?.startsWith('race-')) {
      const sr = this.showroom();
      sr.update(dt);
      this.renderer.render(sr.scene, sr.camera);
    } else {
      this.updateMenu(dt);
      this.renderer.render(this.menuScene, this.menuCam);
    }
    if (this.fpsOn) {
      this.fps.n++; this.fps.t += dt;
      if (this.fps.t > 0.5) { this.fps.el.textContent = Math.round(this.fps.n / this.fps.t) + ' FPS'; this.fps.n = 0; this.fps.t = 0; }
    }
  }

  /* ------------------------------- screens -------------------------------- */
  setScreen(el, name) {
    const old = this.screen;
    if (old) { old.classList.add('leave'); setTimeout(() => old.remove(), 300); }
    el.classList.add('screen', 'enter');
    this.ui.appendChild(el);
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('enter')));
    this.screen = el;
    this.screenName = name;
    this.autoFocus?.();
    el.querySelectorAll('[data-click]').forEach((b) => b.addEventListener('pointerdown', () => b.classList.add('press')));
    el.querySelectorAll('[data-click]').forEach((b) => ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => b.addEventListener(ev, () => b.classList.remove('press'))));
  }

  back() {
    if (this.match) { this.togglePause(); return; }
    audio.uiBack();
    switch (this.screenName) {
      case 'menu': this.showTitle(); break;
      case 'brawlmenu': case 'racemenu': this.showMainMenu(); break;
      case 'select': this.tvPlayers?.length ? this.showTvLobby() : this.showBrawlMenu(); break;
      case 'raceselect': this.tvPlayers?.length ? this.showTvLobby() : this.showRaceMenu(); break;
      case 'track': this.cup = null; this.tvPlayers?.length ? this.showTvLobby() : this.showRaceSelect(); break;
      case 'racehowto': this.showRaceMenu(); break;
      case 'tvlobby': this.leaveTv?.(); this.showMainMenu(); break;
      case 'stage': this.tvPlayers?.length ? this.showTvLobby() : this.showSelect(); break;
      case 'settings': this.showMainMenu(); break;
      case 'howto': this.showBrawlMenu(); break;
      case 'title': window.AndroidBridge?.exitApp?.(); break;
      default: this.showMainMenu();
    }
  }

  showTitle() {
    this.setMenuMode('title');
    const el = html(`<div class="title-screen">
      <div class="logo"><div class="l1">QUANTUM</div><div class="l2">BRAWL</div><div class="tagline">PLATFORM FIGHTER</div></div>
      <div class="tap">TAP TO START</div>
      <div class="ver">v${VERSION} prototype</div></div>`);
    el.addEventListener('click', () => { audio.unlock(); audio.uiSelect(); audio.play('menu'); vibrate(20); isTV ? this.showTvLobby() : this.showMainMenu(); });
    this.setScreen(el, 'title');
  }

  showMainMenu() {
    this.setMenuMode('menu');
    audio.play('menu');
    const apk = !!window.AndroidBridge;
    const el = html(`<div class="main-menu mode-menu">
      <div class="mini-logo"><span>QUANTUM</span> <b>BRAWL</b></div>
      <div class="modes">
        <button class="mode brawl" data-click data-a="brawl"><span class="tag">FIGHT</span><b>BRAWL</b><small>Platform battles, up to 4 fighters</small></button>
        <button class="mode race" data-click data-a="race"><span class="tag new">NEW!</span><b>DERP<br>RACING</b><small>Sci-fi bike races with rockets, shields & turbo</small></button>
      </div>
      <div class="menu-row">
        <button class="pill" data-click data-a="tv">${apk ? '🎮 PHONE AS TV CONTROLLER' : '📺 PLAY ON TV · PHONES AS PADS'}</button>
        <button class="pill" data-click data-a="settings">⚙ SETTINGS</button>
      </div></div>`);
    el.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => {
      audio.uiSelect(); vibrate(15);
      const a = b.dataset.a;
      if (a === 'brawl') this.showBrawlMenu();
      else if (a === 'race') this.showRaceMenu();
      else if (a === 'settings') this.showSettings();
      else if (a === 'tv') { if (apk) location.href = 'pad.html'; else this.showTvLobby?.(); }
    }));
    this.setScreen(el, 'menu');
  }

  showBrawlMenu() {
    this.setMenuMode('menu');
    audio.play('menu');
    const el = html(`<div class="main-menu">
      <div class="topbar"><button class="back" data-click>‹</button><h2>BRAWL</h2></div>
      <div class="menu-list">
        <button class="mbtn big" data-click data-a="battle"><span class="ic">⚔</span><div><b>BATTLE</b><small>Fight up to 3 CPU brawlers</small></div></button>
        <button class="mbtn" data-click data-a="training"><span class="ic">🎯</span><div><b>TRAINING</b><small>Practice on a dummy, no limits</small></div></button>
        <button class="mbtn" data-click data-a="howto"><span class="ic">?</span><div><b>HOW TO PLAY</b><small>Controls & moves</small></div></button>
        <button class="mbtn" data-click data-a="settings"><span class="ic">⚙</span><div><b>SETTINGS</b><small>Sound, graphics, controls</small></div></button>
      </div></div>`);
    el.querySelectorAll('.mbtn').forEach((b) => b.addEventListener('click', () => {
      audio.uiSelect(); vibrate(15);
      const a = b.dataset.a;
      if (a === 'battle') { this.sel.training = false; this.showSelect(); }
      else if (a === 'training') { this.sel.training = true; this.showSelect(); }
      else if (a === 'howto') this.showHowTo();
      else if (a === 'settings') this.showSettings();
    }));
    $('.back', el).addEventListener('click', () => this.back());
    this.setScreen(el, 'brawlmenu');
  }

  showSelect() {
    this.setMenuMode('select');
    audio.play('menu');
    const S = this.sel;
    const statBar = (v) => `<span class="bar">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= v ? 'on' : ''}"></i>`).join('')}</span>`;
    const el = html(`<div class="select-screen">
      <div class="topbar"><button class="back" data-click>‹</button><h2>${S.training ? 'TRAINING · ' : ''}CHOOSE YOUR FIGHTER</h2></div>
      <div class="sel-info">
        <div class="sel-name"></div><div class="sel-title"></div>
        <div class="sel-desc"></div>
        <div class="sel-stats"></div>
        <div class="sel-moves"></div>
      </div>
      <div class="sel-right">
        <div class="grid">${CHARACTERS.map((c, i) => `<button class="ccard" data-id="${c.id}" style="--cc:${c.color};--tilt:${[-4, 3, -2.5, 4][i]}deg"><i class="tape"></i><img src="photos/${c.id}.jpg" alt=""><span>${c.name}</span></button>`).join('')}</div>
        <div class="rules ${S.training ? 'hide' : ''}">
          <div class="rule"><label>CPUs</label><div class="stepper" data-k="cpus"><button>−</button><b></b><button>+</button></div></div>
          <div class="rule"><label>LEVEL</label><div class="seg" data-k="level"><button data-v="1">EASY</button><button data-v="2">NORMAL</button><button data-v="3">HARD</button></div></div>
          <div class="rule"><label>STOCKS</label><div class="stepper" data-k="stocks"><button>−</button><b></b><button>+</button></div></div>
        </div>
        <div class="opps ${S.training ? 'hide' : ''}"></div>
        <button class="go" data-click>NEXT <span>▶</span></button>
      </div></div>`);
    const refresh = () => {
      const c = charById(S.char);
      $('.sel-name', el).textContent = c.name; $('.sel-name', el).style.color = c.color;
      $('.sel-title', el).textContent = c.title;
      $('.sel-desc', el).textContent = c.desc;
      $('.sel-stats', el).innerHTML = Object.entries(c.stats).map(([k, v]) => `<div class="st"><em>${k.toUpperCase()}</em>${statBar(v)}</div>`).join('');
      $('.sel-moves', el).innerHTML = `<div><i class="k shoot">SHOOT</i>${c.moves.shoot}</div><div><i class="k special">SPECIAL</i>${c.moves.special}</div>`;
      el.querySelectorAll('.ccard').forEach((b) => b.classList.toggle('on', b.dataset.id === S.char));
      $('[data-k="cpus"] b', el).textContent = S.cpus;
      $('[data-k="stocks"] b', el).textContent = S.stocks;
      el.querySelectorAll('[data-k="level"] button').forEach((b) => b.classList.toggle('on', +b.dataset.v === S.level));
      const opps = $('.opps', el);
      opps.innerHTML = '<label>OPPONENTS <small>tap to change</small></label>' + S.cpuChars.slice(0, S.cpus).map((id, i) => `<button class="opp" data-i="${i}">${id === 'random' ? '<span class="rnd">?</span>' : `<img src="${this.portraits[id]}">`}<em>CPU ${i + 1}</em></button>`).join('');
      opps.querySelectorAll('.opp').forEach((b) => b.addEventListener('click', () => {
        const order = ['random', ...CHARACTERS.map((c) => c.id)];
        const i = +b.dataset.i;
        S.cpuChars[i] = order[(order.indexOf(S.cpuChars[i]) + 1) % order.length];
        audio.uiMove(); refresh();
      }));
      localStorage.setItem('qb_char', S.char); localStorage.setItem('qb_cpus', S.cpus); localStorage.setItem('qb_level', S.level); localStorage.setItem('qb_stocks', S.stocks);
    };
    el.querySelectorAll('.ccard').forEach((b) => b.addEventListener('click', () => {
      const changed = S.char !== b.dataset.id;
      S.char = b.dataset.id;
      this.setMenuMode('select');
      const rig = this.menuRigs.find((r) => r.id === S.char);
      if (changed) { rig.spinT = 0.6; rig.anim = 'victory'; rig.animT = 0.6; } else { rig.shotT = 0; }
      audio.uiMove(); vibrate(15);
      const c = charById(S.char); audio.voice(c.voice.kind, c.voice.base);
      refresh();
    }));
    el.querySelectorAll('.stepper').forEach((st) => {
      const k = st.dataset.k, [dn, up] = st.querySelectorAll('button');
      const lim = k === 'cpus' ? [1, 3] : [1, 5];
      dn.addEventListener('click', () => { S[k] = clamp(S[k] - 1, ...lim); audio.uiMove(); refresh(); });
      up.addEventListener('click', () => { S[k] = clamp(S[k] + 1, ...lim); audio.uiMove(); refresh(); });
    });
    el.querySelectorAll('[data-k="level"] button').forEach((b) => b.addEventListener('click', () => { S.level = +b.dataset.v; audio.uiMove(); refresh(); }));
    $('.back', el).addEventListener('click', () => this.back());
    $('.go', el).addEventListener('click', () => { audio.uiSelect(); vibrate(20); this.showStageSelect(); });
    refresh();
    this.setScreen(el, 'select');
  }

  showStageSelect() {
    this.setMenuMode('stage');
    const el = html(`<div class="stage-screen">
      <div class="topbar"><button class="back" data-click>‹</button><h2>CHOOSE ARENA</h2></div>
      <div class="stages">
        ${STAGES.map((s) => `<button class="scard" data-id="${s.id}" data-click><div class="thumb" style="background-image:url(${this.thumbs[s.id]})"></div><div class="sname">${s.name}</div><div class="ssub">${s.sub}</div></button>`).join('')}
        <button class="scard rnd" data-id="random" data-click><div class="thumb q">?</div><div class="sname">RANDOM</div><div class="ssub">Feeling lucky?</div></button>
      </div></div>`);
    el.querySelectorAll('.scard').forEach((b) => b.addEventListener('click', () => {
      let id = b.dataset.id;
      if (id === 'random') id = pick(STAGES).id;
      this.sel.stage = id;
      b.classList.add('chosen');
      audio.uiSelect(); vibrate(30);
      setTimeout(() => this.startMatch(), 250);
    }));
    $('.back', el).addEventListener('click', () => this.back());
    this.setScreen(el, 'stage');
  }

  showSettings() {
    const el = html(`<div class="settings-screen panel-screen">
      <div class="topbar"><button class="back" data-click>‹</button><h2>SETTINGS</h2></div>
      <div class="panel">
        <div class="row"><label>Music</label><input type="range" min="0" max="1" step="0.05" data-s="music"></div>
        <div class="row"><label>Sound FX</label><input type="range" min="0" max="1" step="0.05" data-s="sfx"></div>
        <div class="row"><label>Graphics</label><div class="seg" data-s="quality"><button data-v="low">PERFORMANCE</button><button data-v="high">QUALITY</button></div></div>
        <div class="row"><label>Button size</label><div class="seg" data-s="btn"><button data-v="s">S</button><button data-v="m">M</button><button data-v="l">L</button></div></div>
        <div class="row"><label>Vibration</label><div class="seg" data-s="haptics"><button data-v="0">OFF</button><button data-v="1">ON</button></div></div>
        <div class="row"><label>Show FPS</label><div class="seg" data-s="fps"><button data-v="0">OFF</button><button data-v="1">ON</button></div></div>
        <p class="note">Quantum Brawl v${VERSION} · prototype build · all art, music & sound generated in code.</p>
      </div></div>`);
    const music = $('[data-s="music"]', el), sfx = $('[data-s="sfx"]', el);
    music.value = audio.musicVol; sfx.value = audio.sfxVol;
    music.addEventListener('input', () => audio.setMusicVol(+music.value));
    sfx.addEventListener('input', () => audio.setSfxVol(+sfx.value));
    sfx.addEventListener('change', () => audio.sfxHit(1));
    const segs = {
      quality: [this.quality, (v) => { this.quality = v; localStorage.setItem('qb_quality', v); this.resize(); }],
      btn: [localStorage.getItem('qb_btn') ?? 'm', (v) => this.setBtnSize(v)],
      haptics: [localStorage.getItem('qb_haptics') ?? '1', (v) => { localStorage.setItem('qb_haptics', v); if (v === '1') vibrate(40); }],
      fps: [this.fpsOn ? '1' : '0', (v) => { this.fpsOn = v === '1'; localStorage.setItem('qb_fps', v); this.fps.el.style.display = this.fpsOn ? 'block' : 'none'; }],
    };
    for (const [k, [cur, set]] of Object.entries(segs)) {
      const seg = $(`[data-s="${k}"]`, el);
      const mark = (v) => seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
      mark(cur);
      seg.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { set(b.dataset.v); mark(b.dataset.v); audio.uiMove(); }));
    }
    $('.back', el).addEventListener('click', () => this.back());
    this.setScreen(el, 'settings');
  }

  showHowTo() {
    const chars = CHARACTERS.map((c) => `<div class="hchar"><img src="${this.portraits[c.id]}"><div><b style="color:${c.color}">${c.name}</b><small>${c.moves.shoot} · ${c.moves.special}</small></div></div>`).join('');
    const el = html(`<div class="howto-screen panel-screen">
      <div class="topbar"><button class="back" data-click>‹</button><h2>HOW TO PLAY</h2></div>
      <div class="panel howto">
        <div class="goal"><b>GOAL:</b> hits raise your opponent's <b class="pct">%</b>. The higher it gets, the farther they fly. Knock them off the arena to take a stock. Last brawler standing wins!</div>
        <div class="hgrid">
          <div><i class="k stick">STICK</i> Move · flick <b>down</b> to drop through platforms / fast-fall</div>
          <div><i class="k jump">JUMP</i> Jump · press again in the air to <b>double jump</b></div>
          <div><i class="k punch">PUNCH</i> Tap for a 3-hit combo · <b>→+Punch</b> smash · <b>↑+Punch</b> uppercut · <b>↓+Punch</b> sweep · in air: spin / spike / juggle</div>
          <div><i class="k shoot">SHOOT</i> Character projectile</div>
          <div><i class="k special">SPECIAL</i> Signature move - also your <b>recovery</b> back to the stage (once per jump)</div>
          <div><i class="k shield">SHIELD</i> Hold to block · <b>+←/→</b> to roll · in the air: <b>dodge</b></div>
        </div>
        <div class="tip">Tip: drifting toward a stage edge auto-grabs the ledge. Jump or push in to climb up.</div>
        <div class="hchars">${chars}</div>
        <div class="tip small">Keyboard: A/D move · W/Space jump · J punch · K shoot · L special · Shift shield · S drop · Esc pause. Gamepads supported.</div>
      </div></div>`);
    $('.back', el).addEventListener('click', () => this.back());
    this.setScreen(el, 'howto');
  }

  /* ------------------------------- match ---------------------------------- */
  buildCfg() {
    const S = this.sel;
    if (this.tvPlayers?.length) {
      const players = this.tvPlayers.map((p) => ({ char: p.char, bot: false, src: p.slot, label: 'P' + p.slot }));
      const fill = this.tvCpus || players.length === 1 ? 4 : players.length;
      while (players.length < fill) {
        const used = players.map((p) => p.char), free = CHARACTERS.filter((c) => !used.includes(c.id));
        players.push({ char: pick(free.length ? free : CHARACTERS).id, bot: true, level: S.level });
      }
      return { stage: S.stage, players, stocks: S.stocks, endOnHumanOut: false, training: false };
    }
    const players = [{ char: S.char, bot: false }];
    if (S.training) players.push({ char: pick(CHARACTERS.filter((c) => c.id !== S.char)).id, bot: true, level: 0 });
    else for (let i = 0; i < S.cpus; i++) {
      let id = S.cpuChars[i];
      if (id === 'random') {
        const used = players.map((p) => p.char);
        const free = CHARACTERS.filter((c) => !used.includes(c.id));
        id = pick(free.length ? free : CHARACTERS).id;
      }
      players.push({ char: id, bot: true, level: S.level });
    }
    return { stage: S.stage, players, stocks: S.training ? 99 : S.stocks, endOnHumanOut: false, training: S.training };
  }

  startMatch(cfg = this.buildCfg()) {
    this.lastCfg = cfg;
    audio.stopMusic(0.4);
    // VS splash
    const st = stageById(cfg.stage);
    const splash = html(`<div class="vs-splash">
      <div class="vs-row">${cfg.players.map((p, i) => `<div class="vs-card" style="--cc:${charById(p.char).color};--d:${i * 0.09}s"><img src="${this.portraits[p.char]}"><b>${charById(p.char).name}</b><small>${p.bot ? (p.level === 0 ? 'DUMMY' : 'CPU') : p.label ?? 'YOU'}</small></div>`).join('<div class="vs">VS</div>')}</div>
      <div class="vs-stage">${st.name}</div></div>`);
    this.ui.appendChild(splash);
    audio.cheer(0.6);
    setTimeout(() => {
      if (this.screen) { this.screen.remove(); this.screen = null; }
      if (this.match) { this.match.dispose(); this.match = null; }
      this.match = new Match(this, cfg);
      this.controls.setVisible(cfg.players.some((p) => !p.bot && !p.src));
      this.controls.reset();
      this.net?.setMode('brawl');
      this.ui.classList.add('in-match');
      setTimeout(() => { splash.classList.add('out'); setTimeout(() => splash.remove(), 500); }, 700);
    }, 900);
  }

  togglePause() {
    const m = this.match;
    if (!m || m.phase === 'end' || m.phase === 'intro' || m.phase === 'done' || m.ended || m.phase === 'results') return;
    if (m.paused) { this.resume(); return; }
    m.setPaused(true);
    audio.duck(0.3, 0.1);
    this.controls.setVisible(false);
    this.raceControls.setVisible(false);
    const el = html(`<div class="pause-overlay"><div class="pbox"><h2>PAUSED</h2>
      <button class="mbtn" data-a="resume">RESUME</button>
      <button class="mbtn" data-a="restart">RESTART</button>
      <button class="mbtn" data-a="select">${m.isRace ? 'CHANGE RIDER' : 'CHANGE FIGHTER'}</button>
      <button class="mbtn" data-a="quit">QUIT TO MENU</button></div></div>`);
    el.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      audio.uiSelect();
      const a = b.dataset.a;
      if (a === 'resume') this.resume();
      else if (a === 'restart') { this.closePause(); m.isRace ? this.startRace(this.lastRaceCfg) : this.startMatch(this.lastCfg); }
      else if (a === 'select') { this.closePause(); this.endMatch(); this.cup = null; this.tvPlayers?.length ? this.showTvLobby() : m.isRace ? this.showRaceSelect() : this.showSelect(); }
      else { this.closePause(); this.endMatch(); this.cup = null; this.tvPlayers?.length ? this.showTvLobby() : this.showMainMenu(); }
    }));
    this.ui.appendChild(el);
    this.pauseEl = el;
    this.net?.setMode('menu');
    this.autoFocus?.();
  }
  closePause() { this.pauseEl?.remove(); this.pauseEl = null; }
  resume() {
    this.closePause();
    this.match.setPaused(false);
    this.net?.setMode(this.match.isRace ? 'race' : 'brawl');
    if (this.match.isRace) for (const h of this.match.humans) if (h.picks.length) this.match.offerAgain?.(h);
    if (this.match.isRace) this.raceControls.setVisible(this.match.humans.some((h) => h.src === 'local'));
    else this.controls.setVisible(!!this.match.human && !this.tvPlayers?.length);
    this.match.app.last = performance.now();
  }
  endMatch() {
    this.controls.setVisible(false);
    this.raceControls.setVisible(false);
    this.ui.classList.remove('in-match', 'race-touch');
    this.net?.setMode('menu');
    if (this.match) { this.match.dispose(); this.match = null; }
    this.resultsEl?.remove();
  }

  showResults(res) {
    const m = this.match;
    this.controls.setVisible(false);
    this.net?.setMode('menu');
    // victory pose for the winner
    const w = m.fighters.find((f) => f.id === res.winner && f.label === res.winnerLabel);
    if (w) { w.victory = true; w.invuln = 99; }
    for (const f of m.fighters) { f.brain = null; f.input.x = 0; }
    m.phase = 'results';
    m.hud.classList.add('dim');
    audio.fanfare();
    setTimeout(() => audio.play('menu'), 2600);
    const confetti = setInterval(() => {
      if (!this.match) return clearInterval(confetti);
      const cols = [0xff4d6d, 0x3d9bff, 0xffd23f, 0x3ee07a, 0xff9cf0];
      for (let i = 0; i < 4; i++) m.fx.add.spawn({ x: m.camLook.x + rand(-7, 7), y: m.camLook.y + 6, z: rand(-1, 2), vx: rand(-1, 1), vy: rand(-2, 0), grav: 3, drag: 0.5, life: 3, size: 0.35, size1: 0.3, color: pick(cols) });
    }, 60);
    const wc = charById(res.winner);
    const youWon = res.humanWon;
    const el = html(`<div class="results">
      <div class="win-banner" style="--cc:${wc.color}"><small>${youWon ? 'VICTORY!' : 'WINNER'}</small><b>${wc.name}</b><em>${res.winnerLabel}</em></div>
      <div class="rpanel">
        <div class="rhead"><span></span><span>KOs</span><span>FALLS</span><span>DMG</span></div>
        ${res.placements.map((p, i) => `<div class="rrow ${i === 0 ? 'first' : ''}" style="--pc:${p.color};--d:${0.3 + i * 0.12}s"><span class="place">${i + 1}</span><img src="${this.portraits[p.id]}"><span class="nm"><b>${p.label}</b> ${p.name}</span><span>${p.stats.kos}</span><span>${p.stats.falls}</span><span>${Math.round(p.stats.dealt)}</span></div>`).join('')}
        <div class="rbtns">
          <button class="mbtn" data-a="again">REMATCH</button>
          <button class="mbtn alt" data-a="select">FIGHTERS</button>
          <button class="mbtn alt" data-a="menu">MENU</button>
        </div>
      </div></div>`);
    el.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      audio.uiSelect(); vibrate(15);
      clearInterval(confetti);
      const a = b.dataset.a;
      el.remove(); this.resultsEl = null;
      if (a === 'again') { this.startMatch(this.lastCfg); }
      else { this.endMatch(); this.tvPlayers?.length ? this.showTvLobby() : a === 'select' ? this.showSelect() : this.showMainMenu(); }
    }));
    this.ui.appendChild(el);
    this.resultsEl = el;
    this.autoFocus?.();
  }
}

Object.assign(App.prototype, raceMenus, tvMenus);
const app = new App();
window.__app = app;
app.init();
void damp;
