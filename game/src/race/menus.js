import * as THREE from 'three';
import { CHARACTERS, charById } from '../characters.js';
import { audio } from '../audio.js';
import { vibrate } from '../input.js';
import { clamp, pick } from '../util.js';
import { Race, fmtTime, PLAYER_COLORS } from './race.js';
import { RIDERS, ICONS, upgradeById } from './racers.js';
import { TRACKS, trackById, Track, buildTrackScene, updateTrackScene } from './tracks.js';
import { Showroom } from './showroom.js';

const $ = (s, el = document) => el.querySelector(s);
const html = (s) => { const t = document.createElement('template'); t.innerHTML = s.trim(); return t.content.firstElementChild; };
const CUP_POINTS = [10, 7, 5, 3];

/* App methods for the Derp Racing menus (mixed into App.prototype). */
export const raceMenus = {
  initRaceSel() {
    const g = (k, d) => localStorage.getItem('qb_r_' + k) ?? d;
    this.rsel = { char: g('char', 'hamster'), paints: JSON.parse(g('paints', '{}')), laps: +g('laps', 3), level: +g('level', 2), track: g('track', 'city'), mode: 'race', cpus: 3 };
  },
  saveRaceSel() {
    const S = this.rsel;
    localStorage.setItem('qb_r_char', S.char); localStorage.setItem('qb_r_paints', JSON.stringify(S.paints));
    localStorage.setItem('qb_r_laps', S.laps); localStorage.setItem('qb_r_level', S.level); localStorage.setItem('qb_r_track', S.track);
  },
  showroom() {
    if (!this._showroom) { this._showroom = new Showroom(this.quality); this._showroom.resize(this.w, this.h); }
    return this._showroom;
  },
  setRaceMenuMode(mode) {
    this.menuMode = 'race-' + mode;
    this.showroom().setMode(mode === 'select' ? 'select' : 'menu', this.rsel.char, this.rsel.paints);
  },

  showRaceMenu() {
    this.setRaceMenuMode('menu');
    audio.play('race');
    const best = (id) => { const t = +localStorage.getItem('qb_tt_' + id); return t ? fmtTime(t) : '--'; };
    const el = html(`<div class="main-menu race-menu">
      <div class="topbar"><button class="back" data-click>‹</button><h2>DERP RACING</h2></div>
      <div class="menu-list">
        <button class="mbtn big" data-click data-a="race"><span class="ic">🏁</span><div><b>QUICK RACE</b><small>One race against 3 CPU riders</small></div></button>
        <button class="mbtn" data-click data-a="cup"><span class="ic">🏆</span><div><b>DERP CUP</b><small>All 3 tracks, most points wins</small></div></button>
        <button class="mbtn" data-click data-a="tt"><span class="ic">⏱</span><div><b>TIME TRIAL</b><small>Solo, beat your best · ${TRACKS.map((t) => best(t.id)).join(' · ')}</small></div></button>
        <button class="mbtn" data-click data-a="howto"><span class="ic">?</span><div><b>HOW TO RACE</b><small>Controls, cores & upgrades</small></div></button>
      </div></div>`);
    el.querySelectorAll('.mbtn').forEach((b) => b.addEventListener('click', () => {
      audio.uiSelect(); vibrate(15);
      const a = b.dataset.a;
      if (a === 'howto') return this.showRaceHowTo();
      this.rsel.mode = a;
      this.showRaceSelect();
    }));
    $('.back', el).addEventListener('click', () => this.back());
    this.setScreen(el, 'racemenu');
  },

  showRaceSelect() {
    const S = this.rsel;
    this.setRaceMenuMode('select');
    const bar = (v) => `<span class="bar">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= v ? 'on' : ''}"></i>`).join('')}</span>`;
    const tv = this.tvPlayers?.length;
    const el = html(`<div class="select-screen race-select">
      <div class="topbar"><button class="back" data-click>‹</button><h2>${{ race: 'QUICK RACE', cup: 'DERP CUP', tt: 'TIME TRIAL' }[S.mode]} · PICK YOUR RIDER</h2></div>
      <div class="sel-info">
        <div class="sel-name"></div><div class="sel-title"></div>
        <div class="sel-desc"></div>
        <div class="sel-stats"></div>
        <div class="perk"></div>
      </div>
      <div class="sel-right">
        <div class="grid">${CHARACTERS.map((c, i) => `<button class="ccard" data-id="${c.id}" style="--cc:${c.color};--tilt:${[-4, 3, -2.5, 4][i]}deg"><i class="tape"></i><img src="photos/${c.id}.jpg" alt=""><span>${c.name}</span></button>`).join('')}</div>
        <div class="rules">
          <div class="rule"><label>PAINT</label><div class="swatches"></div></div>
          ${S.mode !== 'cup' ? `<div class="rule"><label>LAPS</label><div class="stepper" data-k="laps"><button>−</button><b></b><button>+</button></div></div>` : ''}
          ${S.mode !== 'tt' ? `<div class="rule"><label>CPU</label><div class="seg" data-k="level"><button data-v="1">EASY</button><button data-v="2">NORMAL</button><button data-v="3">HARD</button></div></div>` : ''}
        </div>
        <div class="rule steer-rule"><label>STEERING</label><div class="seg" data-k="steer"><button data-v="buttons">◀ ▶ BUTTONS</button><button data-v="tilt">📱 TILT PHONE</button></div></div>
        <button class="go" data-click>NEXT <span>▶</span></button>
      </div></div>`);
    const refresh = () => {
      const c = charById(S.char), R = RIDERS[S.char];
      $('.sel-name', el).textContent = c.name; $('.sel-name', el).style.color = c.color;
      $('.sel-title', el).textContent = `${R.bike} · ${R.cls}`;
      $('.sel-desc', el).textContent = R.desc;
      $('.sel-stats', el).innerHTML = Object.entries(R.stats).map(([k, v]) => `<div class="st"><em>${k.toUpperCase()}</em>${bar(v)}</div>`).join('');
      const pu = upgradeById(R.perk);
      $('.perk', el).innerHTML = `<b>PERK</b> Starts with <em>${pu.name} LV ${R.perk === 'rocket' || R.perk === 'turbo' || R.perk === 'shield' ? 2 : 1}</em>`;
      el.querySelectorAll('.ccard').forEach((b) => b.classList.toggle('on', b.dataset.id === S.char));
      const cur = S.paints[S.char] ?? 0;
      $('.swatches', el).innerHTML = R.paints.map((p, i) => `<button data-i="${i}" class="${i === cur ? 'on' : ''}" style="background:#${p.toString(16).padStart(6, '0')}"></button>`).join('');
      $('.swatches', el).querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { S.paints[S.char] = +b.dataset.i; this.showroom().setMode('select', S.char, S.paints); this.showroom().spin = 0.3; audio.uiMove(); refresh(); }));
      const lp = $('[data-k="laps"] b', el); if (lp) lp.textContent = S.laps;
      el.querySelectorAll('[data-k="level"] button').forEach((b) => b.classList.toggle('on', +b.dataset.v === S.level));
      el.querySelectorAll('[data-k="steer"] button').forEach((b) => b.classList.toggle('on', b.dataset.v === this.raceControls.mode));
      this.saveRaceSel();
    };
    el.querySelectorAll('.ccard').forEach((b) => b.addEventListener('click', () => {
      S.char = b.dataset.id;
      this.setRaceMenuMode('select');
      audio.uiMove(); vibrate(15);
      const c = charById(S.char); audio.voice(c.voice.kind, c.voice.base);
      refresh();
    }));
    const st = $('[data-k="laps"]', el);
    if (st) { const [dn, up] = st.querySelectorAll('button'); dn.addEventListener('click', () => { S.laps = clamp(S.laps - 1, 1, 5); audio.uiMove(); refresh(); }); up.addEventListener('click', () => { S.laps = clamp(S.laps + 1, 1, 5); audio.uiMove(); refresh(); }); }
    el.querySelectorAll('[data-k="level"] button').forEach((b) => b.addEventListener('click', () => { S.level = +b.dataset.v; audio.uiMove(); refresh(); }));
    el.querySelectorAll('[data-k="steer"] button').forEach((b) => b.addEventListener('click', () => { this.raceControls.setMode(b.dataset.v); audio.uiMove(); refresh(); }));
    $('.back', el).addEventListener('click', () => this.back());
    $('.go', el).addEventListener('click', () => {
      audio.uiSelect(); vibrate(20);
      if (S.mode === 'cup') { this.cup = { idx: 0, tracks: TRACKS.map((t) => t.id), pts: {} }; this.startRace(); }
      else this.showTrackSelect();
    });
    if (tv) el.querySelector('.steer-rule')?.classList.add('hide');
    refresh();
    this.setScreen(el, 'raceselect');
  },

  makeTrackThumbs() {
    if (this.trackThumbs) return;
    this.trackThumbs = {};
    for (const d of TRACKS) {
      const sc = new THREE.Scene(), tr = new Track(d), vis = buildTrackScene(sc, tr, 'low');
      updateTrackScene(tr, vis, 0.1);
      const f = tr.frame(tr.length * 0.06), cam = new THREE.PerspectiveCamera(55, 16 / 9, 0.5, 2500);
      cam.position.copy(f.p).addScaledVector(f.t, -16).addScaledVector(f.side, -4); cam.position.y += 11; cam.lookAt(tr.frame(tr.length * 0.06 + 45).p);
      this.trackThumbs[d.id] = this.renderToDataURL(sc, cam, 512, 288, false);
      vis.dispose();
    }
  },
  showTrackSelect() {
    this.setRaceMenuMode('track');
    this.makeTrackThumbs();
    const tt = this.rsel.mode === 'tt';
    const el = html(`<div class="stage-screen track-screen">
      <div class="topbar"><button class="back" data-click>‹</button><h2>CHOOSE TRACK</h2></div>
      <div class="stages">
        ${TRACKS.map((s) => { const b = +localStorage.getItem('qb_tt_' + s.id); return `<button class="scard" data-id="${s.id}" data-click><div class="thumb" style="background-image:url(${this.trackThumbs[s.id]})"></div><div class="sname">${s.name}</div><div class="ssub">${tt ? `BEST: ${b ? fmtTime(b) : '--'}` : s.sub}</div></button>`; }).join('')}
        <button class="scard rnd" data-id="random" data-click><div class="thumb q">?</div><div class="sname">RANDOM</div><div class="ssub">Feeling lucky?</div></button>
      </div></div>`);
    el.querySelectorAll('.scard').forEach((b) => b.addEventListener('click', () => {
      let id = b.dataset.id;
      if (id === 'random') id = pick(TRACKS).id;
      this.rsel.track = id; this.saveRaceSel();
      b.classList.add('chosen'); audio.uiSelect(); vibrate(30);
      this.cup = null;
      setTimeout(() => this.startRace(), 250);
    }));
    $('.back', el).addEventListener('click', () => this.back());
    this.setScreen(el, 'track');
  },

  showRaceHowTo() {
    const ups = ['rocket', 'shield', 'turbo', 'engine', 'grip', 'armor', 'magnet', 'mines', 'emp', 'slip', 'drift', 'ammo'].map((id) => { const u = upgradeById(id); return `<div class="hup" style="--uc:${u.color}">${ICONS[id]}<div><b>${u.name}</b><small>${u.lv[u.max - 1]}</small></div></div>`; }).join('');
    const el = html(`<div class="howto-screen panel-screen">
      <div class="topbar"><button class="back" data-click>‹</button><h2>HOW TO RACE</h2></div>
      <div class="panel howto">
        <div class="goal"><b>GOAL:</b> finish first! Your bike speeds up by itself, you just steer. Grab <b class="pct">⚡ energy cores</b>: every ${10} cores you <b>pick 1 of 3 upgrades</b>. Upgrades stack up to level 3.</div>
        <div class="hgrid">
          <div><i class="k stick">STEER</i> ◀ ▶ buttons or <b>tilt the phone</b> (choose in rider select). Lean into corners or you drift wide!</div>
          <div><i class="k shoot">ROCKET</i> Fires homing rockets at the racer ahead. Reloads over time.</div>
          <div><i class="k shield">SHIELD</i> A dome that blocks rockets, mines and rams. Recharges.</div>
          <div><i class="k special">BOOST</i> Hold to burn your boost meter. Cores and drifting refill it.</div>
          <div><i class="k punch">DRIFT</i> Hold while steering to slide through corners, release for a mini-turbo.</div>
          <div><i class="k jump">PADS</i> Drive over the yellow chevrons for a free speed burst.</div>
        </div>
        <div class="hups">${ups}</div>
        <div class="tip small">Keyboard: A/D steer · J fire · K shield · L/Shift boost · S drift · P pause. Gamepads: stick, A fire, B shield, RT boost, LB drift.</div>
      </div></div>`);
    $('.back', el).addEventListener('click', () => this.back());
    this.setScreen(el, 'racehowto');
  },

  /* ------------------------------- racing ------------------------------- */
  buildRaceCfg() {
    const S = this.rsel;
    const track = this.cup ? this.cup.tracks[this.cup.idx] : S.track;
    let players;
    if (this.tvPlayers?.length) {
      players = this.tvPlayers.map((p) => ({ char: p.char, paint: p.slot % 4, bot: false, input: p.slot }));
    } else players = [{ char: S.char, paint: S.paints[S.char] ?? 0, bot: false, input: 'local' }];
    if (S.mode !== 'tt' && !(this.tvPlayers?.length >= 2 && this.tvCpus === false)) {
      const used = players.map((p) => p.char);
      while (players.length < 4) {
        const free = CHARACTERS.filter((c) => !used.includes(c.id));
        const id = (free.length ? pick(free) : pick(CHARACTERS)).id; used.push(id);
        players.push({ char: id, paint: Math.floor(Math.random() * 4), bot: true, level: S.level });
      }
    }
    return { track, laps: this.cup ? 3 : S.laps, players, mode: S.mode };
  },
  startRace(cfg = this.buildRaceCfg()) {
    this.lastRaceCfg = cfg;
    audio.stopMusic(0.4);
    const td = trackById(cfg.track);
    const splash = html(`<div class="vs-splash race-splash">
      <div class="vs-row">${cfg.players.map((p, i) => `<div class="vs-card" style="--cc:${charById(p.char).color};--d:${i * 0.09}s"><img src="photos/${p.char}.jpg"><b>${charById(p.char).name}</b><small>${p.bot ? 'CPU' : this.tvPlayers?.length ? 'P' + (i + 1) : 'YOU'}</small></div>`).join('')}</div>
      <div class="vs-stage">${this.cup ? `CUP RACE ${this.cup.idx + 1}/3 · ` : ''}${td.name}</div></div>`);
    this.ui.appendChild(splash);
    setTimeout(() => {
      if (this.screen) { this.screen.remove(); this.screen = null; }
      if (this.match) { this.match.dispose(); this.match = null; }
      this.match = new Race(this, cfg);
      this.match.resize();
      const local = cfg.players.some((p) => p.input === 'local');
      this.raceControls.setVisible(local);
      this.ui.classList.add('in-match', 'race-touch');
      this.net?.setMode('race');
      setTimeout(() => { splash.classList.add('out'); setTimeout(() => splash.remove(), 500); }, 500);
    }, 900);
  },

  endRaceResults(res) {
    const m = this.match;
    this.raceControls.setVisible(false);
    m.hud.classList.add('dim');
    audio.fanfare(); setTimeout(() => audio.play('menu'), 2600);
    const cfg = this.lastRaceCfg;
    // cup points
    let cupRows = null;
    if (this.cup) {
      res.rows.forEach((r, i) => { this.cup.pts[r.char] = (this.cup.pts[r.char] ?? 0) + (CUP_POINTS[i] ?? 0); r.pts = CUP_POINTS[i] ?? 0; });
      this.cup.chars = this.cup.chars ?? Object.fromEntries(res.rows.map((r) => [r.char, r]));
      if (this.cup.idx === 2) cupRows = Object.entries(this.cup.pts).sort((a, b) => b[1] - a[1]);
    }
    // time trial record
    let record = '';
    if (cfg.mode === 'tt') {
      const t = res.rows[0].time, k = 'qb_tt_' + res.track, old = +localStorage.getItem(k);
      if (res.rows[0].finished && (!old || t < old)) { localStorage.setItem(k, t); record = old ? `NEW RECORD! −${(old - t).toFixed(2)}s` : 'FIRST RECORD SET!'; }
    }
    const win = res.rows[0];
    const me = res.rows.find((r) => r.human >= 0);
    const youWon = win.human >= 0;
    const placeTxt = (i) => ['1ST', '2ND', '3RD', '4TH'][i];
    const el = html(`<div class="results race-results">
      <div class="win-banner" style="--cc:${charById(win.char).color}"><small>${record || (cfg.mode === 'tt' ? 'TIME TRIAL' : youWon ? (this.tvPlayers?.length ? 'WINNER!' : 'YOU WIN!') : me ? `YOU FINISHED ${placeTxt(res.rows.indexOf(me))}` : 'WINNER')}</small><b>${cfg.mode === 'tt' ? fmtTime(win.time) : win.name}</b><em>${trackById(res.track).name}</em></div>
      <div class="rpanel">
        ${res.rows.map((r, i) => `<div class="rrow rrace ${i === 0 ? 'first' : ''} ${r.human >= 0 ? 'me' : ''}" style="--pc:${r.human >= 0 ? PLAYER_COLORS[r.human] : charById(r.char).color};--d:${0.3 + i * 0.12}s"><span class="place">${i + 1}</span><img src="photos/${r.char}.jpg"><span class="nm"><b>${r.human >= 0 ? (this.tvPlayers?.length ? 'P' + (r.human + 1) : 'YOU') : 'CPU'}</b> ${r.name}<small>${r.facts.slice(0, 2).join(' · ')}</small></span><span class="tm">${i === 0 || cfg.mode === 'tt' ? fmtTime(r.time) : '+' + (r.time - res.rows[0].time).toFixed(2)}</span>${r.pts !== undefined ? `<span class="pts">+${r.pts}</span>` : ''}<span class="ups">${r.upgrades.map((u) => `<i style="--uc:${upgradeById(u.id).color}" title="${upgradeById(u.id).name}">${ICONS[u.id]}<em>${u.lv}</em></i>`).join('')}</span></div>`).join('')}
        ${cupRows ? `<div class="cupfinal"><b>CUP STANDINGS</b>${cupRows.map(([c, p], i) => `<span>${i + 1}. ${charById(c).name} <em>${p}</em></span>`).join('')}</div>` : this.cup ? `<div class="cupfinal"><b>CUP AFTER RACE ${this.cup.idx + 1}/3</b>${Object.entries(this.cup.pts).sort((a, b) => b[1] - a[1]).map(([c, p]) => `<span>${charById(c).name} <em>${p}</em></span>`).join('')}</div>` : ''}
        <div class="rbtns">
          ${this.cup && this.cup.idx < 2 ? '<button class="mbtn" data-a="nextcup">NEXT RACE ▶</button>' : '<button class="mbtn" data-a="again">REMATCH</button>'}
          ${!this.cup ? '<button class="mbtn alt" data-a="track">TRACKS</button>' : ''}
          <button class="mbtn alt" data-a="menu">MENU</button>
        </div>
      </div></div>`);
    el.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      audio.uiSelect(); vibrate(15);
      const a = b.dataset.a;
      el.remove(); this.resultsEl = null;
      if (a === 'again') this.startRace(this.cup ? (this.cup.idx = 0, this.cup.pts = {}, this.buildRaceCfg()) : { ...cfg, players: cfg.players });
      else if (a === 'nextcup') { this.cup.idx++; const c = this.buildRaceCfg(); c.players = cfg.players; c.track = this.cup.tracks[this.cup.idx]; this.startRace(c); }
      else { this.endMatch(); this.cup = null; if (a === 'track') { this.showTrackSelect(); } else this.tvPlayers?.length ? this.showTvLobby() : this.showMainMenu(); }
    }));
    this.ui.appendChild(el);
    this.resultsEl = el;
    this.autoFocus?.();
    this.net?.setMode('menu');
  },
};
