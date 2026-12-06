import * as THREE from 'three';
import { Track, buildTrackScene, updateTrackScene, trackById } from './tracks.js';
import { buildBike, poseRider } from './bike.js';
import { RIDERS, UPGRADES, upgradeById, startLevels, rollUpgrades, ICONS } from './racers.js';
import { charById } from '../characters.js';
import { FX } from '../fx.js';
import { audio } from '../audio.js';
import { vibrate } from '../input.js';
import { clamp, damp, rand, pick } from '../util.js';

/* ---------------------------------------------------------------------------
 * Derp Racing: one race. Racers move in track space (distance + lateral
 * offset); bikes, rockets and mines are drawn in the world from that.
 * cfg: { track, laps, players: [{ char, paint, bot, level, input }], cup }
 * ------------------------------------------------------------------------ */
export const CORES_PER_UPGRADE = 10;
const BASE_TOP = 50, BASE_ACC = 17, BASE_HAND = 36, KMH = 5.2;
const ROCKET_SPEED = 92;
const PLAYER_COLORS = ['#ff4d6d', '#3d9bff', '#ffd23f', '#3ee07a'];
const html = (s) => { const t = document.createElement('template'); t.innerHTML = s.trim(); return t.content.firstElementChild; };
const ord = (n) => n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');
export const fmtTime = (t) => { const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`; };

class Racer {
  constructor(race, i, p) {
    this.race = race; this.i = i;
    this.char = p.char; this.def = charById(p.char); this.rd = RIDERS[p.char];
    this.isBot = !!p.bot; this.level = p.level ?? 2;
    this.input = { steer: 0, boost: false, drift: false, fire: false, shield: false, pick: -1, pickMove: 0 };
    this.src = p.input ?? null; // 'local' | remote slot | null
    this.L = startLevels(p.char);
    const st = this.rd.stats;
    this.top = BASE_TOP * (1 + (st.speed - 3) * 0.035);
    this.acc = BASE_ACC * (1 + (st.accel - 3) * 0.14);
    this.hand = BASE_HAND * (1 + (st.handling - 3) * 0.08);
    this.weight = st.weight;
    this.dist = 0; this.lat = 0; this.latV = 0; this.v = 0; this.steer = 0; this.yaw = 0;
    this.boost = 0.35; this.boosting = false; this.ammo = 1; this.reloadT = 0;
    this.shieldT = 0; this.shieldCD = 0; this.spinT = 0; this.spinA = 0; this.padT = 0; this.empT = 0; this.miniT = 0;
    this.driftT = 0; this.drifting = false; this.draft = 0; this.wallT = 0;
    this.cores = 0; this.coresTotal = 0; this.picks = []; this.pickT = 0; this.pickSel = 1;
    this.stats = { hits: 0, blocked: 0, topSpeed: 0, bestLap: Infinity, cores: 0 };
    this.lapStart = 0; this.lap = 0; this.finished = false; this.finishTime = 0; this.place = i + 1;
    this.bk = buildBike(p.char, p.paint !== undefined ? this.rd.paints[p.paint] : undefined);
    race.scene.add(this.bk.root);
    this.ai = { targetLat: 0, fireCD: rand(2, 5), think: 0, coreLat: null };
  }
  get maxAmmo() { return 1 + this.L.ammo + (this.L.rocket >= 3 ? 1 : 0); }
  get reloadTime() { return [6, 4.5, 3.4][this.L.ammo]; }
  get shieldDur() { return [0, 3, 4.5, 5][this.L.shield]; }
  get shieldCool() { return [0, 12, 10, 9][this.L.shield]; }
  get turboPow() { return [0, 1.3, 1.4, 1.5][this.L.turbo]; }
  get turboDrain() { return [0, 0.42, 0.33, 0.3][this.L.turbo]; }
  get topSpeed() {
    const L = this.L;
    let t = this.top * (1 + L.engine * 0.04);
    if (this.isBot) t *= [0.8, 0.86, 0.93, 0.99][this.level] * this.race.rubber(this);
    return t;
  }
  get color() { return this.def.color; }
}

export class Race {
  constructor(app, cfg) {
    this.app = app; this.cfg = cfg;
    this.isRace = true;
    this.scene = new THREE.Scene();
    this.trackDef = trackById(cfg.track);
    this.track = new Track(this.trackDef);
    this.vis = buildTrackScene(this.scene, this.track, app.quality);
    this.fx = new FX(this.scene);
    this.laps = cfg.laps ?? 3;
    this.t = 0; this.raceT = 0; this.phase = 'intro'; this.phaseT = 0; this.paused = false; this.slow = 1;
    this.racers = cfg.players.map((p, i) => new Racer(this, i, p));
    this.humans = this.racers.filter((r) => !r.isBot);
    // starting grid: 2 columns, behind the line
    this.racers.forEach((r, i) => { r.dist = -6 - Math.floor(i / 2) * 7; r.lat = (i % 2 ? 1 : -1) * 3.2; r.prevDist = r.dist; });
    this.rockets = []; this.mines = [];
    this.rocketGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.9, 8).rotateX(Math.PI / 2);
    this.rocketMat = new THREE.MeshStandardMaterial({ color: 0xe8e8f0, metalness: 0.5, roughness: 0.4, emissive: 0xff3030, emissiveIntensity: 0.4 });
    this.mineGeo = new THREE.IcosahedronGeometry(0.55, 0);
    this.mineMat = new THREE.MeshStandardMaterial({ color: 0x3a3550, emissive: 0xff2050, emissiveIntensity: 0.6, flatShading: true });
    // cameras (one per human, or a single chase camera on the leader if there are none)
    const views = Math.max(1, this.humans.length);
    this.cams = Array.from({ length: views }, () => new THREE.PerspectiveCamera(62, 1, 0.3, 2500));
    this.camState = this.cams.map(() => ({ pos: new THREE.Vector3(), look: new THREE.Vector3(), init: false, shake: 0 }));
    this.camera = this.cams[0];
    this.buildHud();
    this.resize();
    this.introCam();
    audio.play(this.trackDef.music);
    audio.engineStart?.();
  }

  rubber(r) {
    // CPU rubber band around the best human
    const h = this.humans.filter((x) => !x.finished);
    if (!h.length) return 1;
    const lead = Math.max(...h.map((x) => x.dist));
    const d = r.dist - lead;
    return clamp(1 - d * 0.0012, 0.9, 1.08);
  }

  /* --------------------------------- HUD --------------------------------- */
  buildHud() {
    const multi = this.humans.length > 1;
    this.hud = html(`<div class="rhud-root ${multi ? 'multi' : 'single'}"></div>`);
    this.center = html('<div class="r-center"></div>');
    this.hud.appendChild(this.center);
    const mapPath = this.track.svgPath();
    const views = Math.max(1, this.humans.length);
    this.panels = [];
    for (let k = 0; k < views; k++) {
      const r = this.humans[k];
      const p = html(`<div class="rhud v${views} k${k}">
        <div class="pos"><b>-</b><sup></sup><small>/${this.racers.length}</small></div>
        <div class="lap"><span>LAP</span><b>1<small>/${this.laps}</small></b><span class="time">0:00.00</span></div>
        ${r && multi ? `<div class="ptag" style="--pc:${PLAYER_COLORS[typeof r.src === 'number' ? r.src - 1 : k]}">P${typeof r.src === 'number' ? r.src : k + 1} · ${r.def.name}</div>` : ''}
        ${!multi ? `<div class="order">${this.racers.map((x) => `<div class="chip ${x === r ? 'me' : ''}" data-i="${x.i}"><em></em><img src="photos/${x.char}.jpg"></div>`).join('')}</div>` : ''}
        ${!multi || k === 0 ? `<svg class="map ${multi ? 'mini' : ''}" viewBox="-6 -6 212 212"><path d="${mapPath}" fill="none" stroke="rgba(255,255,255,.85)" stroke-width="11" stroke-linejoin="round"/><path d="${mapPath}" fill="none" stroke="#2a2370" stroke-width="5"/>${this.racers.map((x) => `<circle r="${x === r ? 8 : 6}" fill="${x.isBot ? x.def.color : PLAYER_COLORS[this.humans.indexOf(x)]}" stroke="#fff" stroke-width="${x.isBot ? 1.5 : 3}" data-i="${x.i}"/>`).join('')}</svg>` : ''}
        ${r ? `<div class="cores"><span>⚡</span><div class="cbar"><i></i></div><b>0/${CORES_PER_UPGRADE}</b><small>NEXT UPGRADE</small></div>
        <div class="speedo"><svg viewBox="0 0 200 120"><path d="M20 110 A80 80 0 0 1 180 110" stroke="rgba(255,255,255,.15)" stroke-width="16" fill="none" stroke-linecap="round"/><path class="arc" d="M20 110 A80 80 0 0 1 180 110" stroke="url(#sg${k})" stroke-width="16" fill="none" stroke-linecap="round" pathLength="100" stroke-dasharray="0 100"/><defs><linearGradient id="sg${k}"><stop offset="0" stop-color="#4fe8ff"/><stop offset="1" stop-color="#ff4fd8"/></linearGradient></defs></svg><b>0</b><small>KM/H</small></div>
        <div class="gear"><div class="g rocket">${ICONS.rocket}<i></i></div><div class="g shield">${ICONS.shield}<i></i></div><div class="g boost">${ICONS.boost}<i></i></div></div>
        <div class="toast"></div>
        <div class="pick hide"></div>` : ''}
        <div class="wrong hide">WRONG WAY!</div>
      </div>`);
      this.hud.appendChild(p);
      this.panels.push({ el: p, r, cache: {} });
    }
    this.app.ui.appendChild(this.hud);
  }

  resize() {
    const w = this.app.w, h = this.app.h, n = this.cams.length;
    this.views = [];
    if (n === 1) this.views.push([0, 0, w, h]);
    else if (n === 2) { this.views.push([0, h / 2, w, h / 2], [0, 0, w, h / 2]); }
    else { const hw = w / 2, hh = h / 2; this.views.push([0, hh, hw, hh], [hw, hh, hw, hh], [0, 0, hw, hh], [hw, 0, hw, hh]); }
    this.cams.forEach((c, i) => { const v = this.views[i]; c.aspect = v[2] / v[3]; c.updateProjectionMatrix(); });
    if (n >= 3) { this.overCam = this.overCam ?? new THREE.PerspectiveCamera(45, 1, 1, 3000); const v = this.views[3]; this.overCam.aspect = v[2] / v[3]; this.overCam.updateProjectionMatrix(); }
    this.fx.setScale((n === 1 ? h : h / 2) * this.app.renderer.getPixelRatio(), 62);
  }

  render(renderer) {
    const n = this.cams.length;
    if (n === 1) { renderer.setScissorTest(false); renderer.setViewport(0, 0, this.app.w, this.app.h); renderer.render(this.scene, this.cams[0]); return; }
    renderer.setScissorTest(true);
    const draw = (cam, v) => { renderer.setViewport(...v); renderer.setScissor(...v); renderer.render(this.scene, cam); };
    this.cams.forEach((c, i) => draw(c, this.views[i]));
    if (n === 3) {
      // overview camera above the track in the 4th quadrant
      const lead = this.sorted?.[0] ?? this.racers[0];
      const p = this.track.worldPos(lead.dist, 0, 0, new THREE.Vector3());
      this.overCam.position.set(p.x + 60, p.y + 110, p.z + 90); this.overCam.lookAt(p);
      draw(this.overCam, this.views[3]);
    }
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, this.app.w, this.app.h);
  }

  /* ------------------------------- cameras ------------------------------- */
  introCam() {
    for (const c of this.camState) c.init = false;
  }
  updateCams(dt) {
    const f = this.track.frame.bind(this.track);
    const targets = this.humans.length ? this.humans : [this.sorted?.[0] ?? this.racers[0]];
    targets.forEach((r, k) => {
      const cam = this.cams[k], C = this.camState[k];
      let pos, look;
      if (this.phase === 'intro') {
        // sweep in from high above toward the grid
        const u = clamp(this.phaseT / 2.6, 0, 1), e = 1 - Math.pow(1 - u, 3);
        const fr = f(r.dist - 7 - (1 - e) * 60);
        pos = fr.p.clone().addScaledVector(fr.side, r.lat * 0.7 + (1 - e) * 25); pos.y += 3 + (1 - e) * 28;
        const lf = f(r.dist + 8); look = lf.p.clone().addScaledVector(lf.side, r.lat * 0.5); look.y += 1.2;
        cam.position.copy(pos); cam.lookAt(look); C.pos.copy(pos); C.look.copy(look); C.init = true;
        return;
      }
      if (r.finished && this.phase === 'race') {
        // orbit cam after finishing
        const a = this.t * 0.4, p = this.track.worldPos(r.dist, r.lat, 0, new THREE.Vector3());
        pos = p.clone().add(new THREE.Vector3(Math.sin(a) * 9, 4, Math.cos(a) * 9)); look = p.clone(); look.y += 1;
      } else {
        const back = 7.2 + (r.boosting ? 1.3 : 0), fr = f(r.dist - back);
        pos = fr.p.clone().addScaledVector(fr.side, r.lat * 0.82); pos.y += 3.0;
        const lf = f(r.dist + 9); look = lf.p.clone().addScaledVector(lf.side, r.lat * 0.55 + r.steer * 0.6); look.y += 1.3;
      }
      if (!C.init) { C.pos.copy(pos); C.look.copy(look); C.init = true; }
      const k1 = 1 - Math.exp(-dt * 9);
      C.pos.lerp(pos, k1); C.look.lerp(look, 1 - Math.exp(-dt * 12));
      cam.position.copy(C.pos);
      if (C.shake > 0) { C.shake -= dt; cam.position.x += rand(-1, 1) * C.shake * 0.6; cam.position.y += rand(-1, 1) * C.shake * 0.6; }
      cam.lookAt(C.look);
      const fov = 62 + clamp((r.v - 35) / 30, 0, 1) * 8 + (r.boosting || r.padT > 0 ? 7 : 0);
      cam.fov = damp(cam.fov, fov, 4, dt); cam.updateProjectionMatrix();
    });
  }

  /* ------------------------------- update -------------------------------- */
  setPaused(p) { this.paused = p; if (p) audio.engineSet?.(0, false, true); }

  update(dt) {
    if (this.paused) return;
    const realDt = dt;
    // single player picking an upgrade: everything goes slow-mo
    const picking = this.humans.length === 1 && this.humans[0].picks.length > 0;
    this.slow = damp(this.slow, picking ? 0.2 : 1, 8, realDt);
    dt *= this.slow;
    this.t += dt; this.phaseT += realDt;
    updateTrackScene(this.track, this.vis, dt);
    if (this.phase === 'intro' && this.phaseT > 2.6) { this.phase = 'count'; this.phaseT = 0; this.countN = 4; }
    if (this.phase === 'count') {
      const n = 3 - Math.floor(this.phaseT);
      if (n !== this.countN && n >= 0) {
        this.countN = n;
        this.showCenter(n > 0 ? String(n) : 'GO!', n === 0 ? 'go' : '');
        audio.countdown(n === 0);
        this.vis.anim.lights.forEach((l, i) => l.material.color.set(n === 0 ? 0x30ff60 : i < 3 - n + 1 ? 0xff2020 : 0x331111));
        if (n === 0) {
          this.phase = 'race'; this.phaseT = 0;
          for (const r of this.racers) { r.lapStart = 0; if (!r.isBot && r.input.boost) { r.padT = 1; this.toast(r, 'PERFECT START!'); } else if (r.isBot && Math.random() < r.level * 0.25) r.padT = 0.8; }
        }
      }
    }
    for (const h of this.humans) this.readInput(h);
    for (const r of this.racers) if (r.isBot || r.finished) this.think(r, dt);
    const racing = this.phase === 'race' || this.phase === 'done';
    for (const r of this.racers) this.physics(r, racing ? dt : 0);
    this.collide();
    this.updateRockets(dt);
    this.updateMines(dt);
    this.pickups();
    this.rank();
    for (const r of this.racers) this.updateVisual(r, dt);
    this.fx.update(dt);
    this.updateCams(realDt);
    this.updateHud(realDt);
    const me = this.humans[0];
    if (me) audio.engineSet?.(clamp(me.v / 60, 0, 1.3), me.boosting || me.padT > 0, false);
    if (this.phase === 'race') {
      this.raceT += dt;
      const allHumansDone = this.humans.length ? this.humans.every((h) => h.finished) : this.racers.every((r) => r.finished);
      const leaderDone = this.racers.some((r) => r.finished);
      if (allHumansDone) { this.phase = 'done'; this.phaseT = 0; }
      else if (leaderDone && (this.doneT = (this.doneT ?? 0) + dt) > 40) { this.phase = 'done'; this.phaseT = 0; }
    }
    if (this.phase === 'done' && this.phaseT > 2.2 && !this.ended) {
      this.ended = true;
      this.app.endRaceResults?.(this.results());
    }
  }

  offerAgain(r) { if (r.src && r.src !== 'local' && r.picks.length) this.app.net?.sendPick(r.src, r.picks[0].map((u) => ({ id: u, name: upgradeById(u).name, lv: r.L[u] + 1, text: upgradeById(u).lv[r.L[u]], color: upgradeById(u).color }))); }
  buzz(r, ms) { if (r.src === 'local') vibrate(ms); else if (r.src) this.app.net?.vibrate(r.src, ms); }

  readInput(r) {
    if (r.src === 'local') this.app.raceControls.apply(r.input);
    else if (r.src && this.app.net) this.app.net.applyRace(r.src, r.input);
    // upgrade pick
    if (r.picks.length) {
      const I = r.input;
      if (I.pickMove) { r.pickSel = clamp(r.pickSel + I.pickMove, 0, r.picks[0].length - 1); I.pickMove = 0; audio.uiMove(); this.renderPick(r); }
      if (I.pick >= 0) { this.choose(r, I.pick); I.pick = -1; }
      else if (I.fire) { I.fire = false; this.choose(r, r.pickSel); }
    }
  }

  /* --------------------------------- AI ---------------------------------- */
  think(r, dt) {
    const I = r.input, A = r.ai, T = this.track, auto = !r.isBot; // finished humans drive on autopilot
    // look ahead for the corner
    const ahead = 14 + r.v * 0.5;
    let c = 0; for (let k = 0; k < 5; k++) c += T.curvAt(r.dist + ahead * (k / 4));
    c /= 5;
    let target = clamp(-Math.sign(c) * Math.min(1, Math.abs(c) * 55) * T.hw * 0.62, -T.hw + 2, T.hw - 2);
    A.think -= dt;
    if (A.think <= 0) {
      A.think = 0.25;
      // seek energy cores
      A.coreLat = null;
      if (!auto && r.level >= 1) {
        let best = 1e9;
        for (const k of this.vis.anim.cores) {
          if (k.t > 0) continue;
          const ds = this.wrapD(k.s - r.dist);
          if (ds > 6 && ds < 45 && ds < best && Math.abs(k.lat - r.lat) < 7) { best = ds; A.coreLat = k.lat; }
        }
      }
      // dodge mines
      A.dodge = 0;
      for (const m of this.mines) { const ds = this.wrapD(m.s - r.dist); if (ds > 0 && ds < 30 && Math.abs(m.lat - r.lat) < 2.2) A.dodge = m.lat > r.lat ? -1 : 1; }
    }
    if (A.coreLat !== null && Math.abs(c) < 0.012) target = A.coreLat;
    if (A.dodge) target = r.lat + A.dodge * 4;
    // counter-steer the centrifugal push, then steer toward target
    const cf = T.curvAt(r.dist) * r.v * r.v * 0.62;
    let steer = -cf / r.hand + (target - r.lat) * 0.22 - r.latV * 0.14;
    I.steer = clamp(steer, -1, 1);
    I.drift = Math.abs(c) > 0.02 && r.v > 35 && r.level >= 2 && !auto;
    // boost on straights
    I.boost = r.boost > (r.level >= 3 ? 0.3 : 0.5) && Math.abs(c) < 0.008 && r.spinT <= 0;
    if (auto) return;
    // weapons
    A.fireCD -= dt;
    if (r.ammo >= 1 && A.fireCD <= 0) {
      const tgt = this.rocketTarget(r);
      if (tgt && tgt.dist - r.dist < 70 && Math.abs(tgt.lat - r.lat) < 6 && Math.random() < [0, 0.3, 0.5, 0.7][r.level]) I.fire = true;
      A.fireCD = rand(2.5, 5.5) / Math.sqrt(Math.max(1, r.level));
    }
    if (r.shieldCD <= 0 && r.shieldT <= 0) {
      const threat = this.rockets.some((k) => k.target === r && k.owner !== r && r.dist - k.dist < 30 && r.dist - k.dist > 0) || this.mines.some((m) => { const ds = this.wrapD(m.s - r.dist); return ds > 0 && ds < 14 && Math.abs(m.lat - r.lat) < 1.6; });
      if (threat && Math.random() < [0, 0.25, 0.55, 0.85][r.level] * dt * 8) I.shield = true;
    }
    // upgrades: pick right away (prefers actives early)
    while (r.picks.length) this.choose(r, Math.floor(Math.random() * r.picks[0].length), true);
  }

  /* ------------------------------- physics ------------------------------- */
  physics(r, dt) {
    if (dt <= 0) { r.prevDist = r.dist; return; }
    const I = r.input, T = this.track, L = r.L;
    // timers
    for (const k of ['spinT', 'padT', 'empT', 'miniT', 'shieldCD', 'wallT']) if (r[k] > 0) r[k] -= dt;
    if (r.shieldT > 0) { r.shieldT -= dt; if (r.shieldT <= 0) this.shieldEnd(r); }
    if (r.ammo < r.maxAmmo) { r.reloadT += dt; if (r.reloadT >= r.reloadTime) { r.reloadT = 0; r.ammo++; } } else r.reloadT = 0;
    const stunned = r.spinT > 0;
    // actions
    if (I.fire) { I.fire = false; if (!stunned && r.ammo >= 1 && !r.picks.length) this.fire(r); }
    if (I.shield) { I.shield = false; if (r.shieldCD <= 0 && r.shieldT <= 0) this.shieldOn(r); }
    r.boosting = I.boost && r.boost > 0.02 && !stunned && !r.picks.length;
    if (r.boosting) r.boost = Math.max(0, r.boost - r.turboDrain * dt);
    // drafting
    r.draft = 0;
    if (L.slip) for (const o of this.racers) { if (o === r) continue; const ds = o.dist - r.dist; if (ds > 3 && ds < 20 && Math.abs(o.lat - r.lat) < 2.2) r.draft = 1; }
    if (r.draft) r.boost = Math.min(1, r.boost + 0.06 * L.slip * dt);
    // speed
    let top = r.topSpeed, mul = 1;
    if (r.boosting) mul *= r.turboPow;
    if (r.padT > 0 || r.miniT > 0) mul *= 1.28;
    if (r.draft) mul *= 1 + 0.04 * L.slip;
    top *= Math.min(mul, 1.6);
    if (r.empT > 0) top *= 0.62;
    if (stunned) top *= 0.35;
    top *= 1 - T.slope[T.idx(r.dist)] * 0.6;
    const acc = r.acc * (r.boosting || r.padT > 0 ? 2.2 : 1);
    if (r.v < top) r.v = Math.min(top, r.v + acc * (1 - 0.55 * r.v / top) * dt);
    else r.v = Math.max(top, r.v - (stunned ? 40 : 16) * dt);
    // steering
    r.steer = damp(r.steer, stunned ? 0 : I.steer, 10, dt);
    const wasDrift = r.drifting;
    r.drifting = I.drift && Math.abs(I.steer) > 0.35 && r.v > 25 && !stunned;
    if (r.drifting) { r.driftT += dt; if (L.drift) r.boost = Math.min(1, r.boost + (0.12 + 0.1 * L.drift) * dt); }
    if (wasDrift && !r.drifting) { if (r.driftT > 0.8) { r.miniT = 0.45 + r.driftT * 0.15 * (1 + L.drift * 0.5); this.toast(r, r.driftT > 1.8 ? 'SUPER DRIFT BOOST!' : 'DRIFT BOOST!', true); } r.driftT = 0; }
    const grip = 1 + L.grip * 0.12, hand = r.hand * grip * (r.drifting ? 1.45 : 1);
    const cf = T.curvAt(r.dist) * r.v * r.v * 0.62 * (r.drifting ? 0.8 : 1) / (1 + L.grip * 0.15);
    r.latV += (r.steer * hand * clamp(r.v / 20, 0.25, 1) + cf) * dt;
    r.latV *= Math.exp(-(r.drifting ? 2.2 : 3.6) * dt);
    r.lat += r.latV * dt;
    const lim = T.hw - 1.0;
    if (Math.abs(r.lat) > lim) {
      r.lat = Math.sign(r.lat) * lim;
      if (Math.abs(r.latV) > 3 && r.wallT <= 0) { r.wallT = 0.25; this.sparks(r); if (!r.isBot) this.buzz(r, 25); }
      r.latV = -r.latV * 0.25;
      r.v *= 1 - dt * (L.grip ? 0.8 : 1.6);
    }
    r.yaw = Math.atan2(r.latV, Math.max(8, r.v)) + r.steer * 0.12 + (r.drifting ? r.steer * 0.45 : 0);
    r.prevDist = r.dist;
    r.dist += r.v * dt;
    r.stats.topSpeed = Math.max(r.stats.topSpeed, r.v * KMH);
    // laps
    const L0 = this.track.length;
    const lapNow = Math.floor(r.dist / L0);
    if (lapNow > r.lap && r.dist >= 0) {
      r.lap = lapNow;
      const lt = this.raceT - r.lapStart; r.lapStart = this.raceT;
      if (lapNow >= 1) r.stats.bestLap = Math.min(r.stats.bestLap, lt);
      if (lapNow >= this.laps && !r.finished) {
        r.finished = true; r.finishTime = this.raceT;
        if (!r.isBot) { this.showCenter(r.place === 1 ? 'WINNER!' : 'FINISH!', 'fin', r); audio.fanfare(); this.buzz(r, 120); }
      } else if (!r.isBot && lapNow >= 1) {
        this.toast(r, lapNow === this.laps - 1 ? 'FINAL LAP!' : `LAP ${lapNow + 1}`, true);
        if (lapNow === this.laps - 1) audio.cheer(0.8);
      }
    }
  }

  wrapD(d) { const L = this.track.length; d = ((d % L) + L) % L; return d > L / 2 ? d - L : d; }

  collide() {
    const R = this.racers;
    for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
      const a = R[i], b = R[j];
      const ds = this.wrapD(b.dist - a.dist), dl = b.lat - a.lat;
      if (Math.abs(ds) < 2.6 && Math.abs(dl) < 1.5) {
        const push = (1.5 - Math.abs(dl)) * Math.sign(dl || 1);
        const wa = b.weight / (a.weight + b.weight), wb = 1 - wa;
        const ramA = a.boosting && a.L.turbo >= 3, ramB = b.boosting && b.L.turbo >= 3;
        a.lat -= push * wa * 0.5; b.lat += push * wb * 0.5;
        a.latV -= push * wa * (ramB ? 30 : 10); b.latV += push * wb * (ramA ? 30 : 10);
        if (Math.abs(ds) < 1.6) { const back = ds > 0 ? a : b, front = ds > 0 ? b : a; back.v = Math.min(back.v, front.v * 0.98); }
        if ((ramA && !b.shieldT) || (ramB && !a.shieldT)) { const v = ramA ? b : a; if (v.spinT <= 0) this.spin(v, 0.5, ramA ? a : b, 'RAMMED'); }
        if (!a.bumpT || this.t - a.bumpT > 0.4) { a.bumpT = this.t; this.sparks(a, 0.5); if (!a.isBot || !b.isBot) audio.sfxLand?.(); }
      }
    }
  }

  /* ------------------------------ abilities ------------------------------ */
  rocketTarget(r) {
    let best = null, bd = 1e9;
    for (const o of this.racers) {
      if (o === r || o.finished) continue;
      const ds = o.dist - r.dist;
      if (ds > 4 && ds < 130 && ds < bd) { bd = ds; best = o; }
    }
    return best;
  }
  fire(r) {
    r.ammo -= 1;
    const n = r.L.rocket, tgt = this.rocketTarget(r);
    for (let k = 0; k < n; k++) {
      const m = new THREE.Mesh(this.rocketGeo, this.rocketMat);
      this.scene.add(m);
      this.rockets.push({ owner: r, target: tgt, dist: r.dist + 2, lat: r.lat + (k - (n - 1) / 2) * 1.2, v: Math.max(ROCKET_SPEED, r.v + 40), life: 3.2, home: [0, 0.9, 1.3, 1.9][n], mesh: m, y: 1.1, delay: k * 0.08 });
    }
    for (let k = 0; k < r.L.mines; k++) this.dropMine(r, k);
    if (this.isSeen(r)) audio.sfxRocket();
    if (!r.isBot) this.buzz(r, 20);
  }
  dropMine(r, k) {
    const m = new THREE.Mesh(this.mineGeo, this.mineMat); this.scene.add(m);
    this.mines.push({ owner: r, s: this.track.wrap(r.dist - 4 - k * 3), lat: clamp(r.lat + (k ? 2.5 : 0) * (Math.random() < 0.5 ? 1 : -1), -this.track.hw + 1, this.track.hw - 1), arm: 0.8, mesh: m, life: 30 });
  }
  shieldOn(r) {
    r.shieldT = r.shieldDur; r.shieldCD = r.shieldCool + r.shieldDur;
    r.bk.shield.visible = true;
    if (this.isSeen(r)) audio.sfxShield();
  }
  shieldEnd(r) {
    r.bk.shield.visible = false;
    if (r.L.emp) {
      const rad = 14 + r.L.emp * 8;
      for (const o of this.racers) if (o !== r && Math.abs(this.wrapD(o.dist - r.dist)) < rad && o.shieldT <= 0) { o.empT = 1.2 + r.L.emp * 0.8; this.toast(o, 'EMP! SLOWED'); }
      const p = this.track.worldPos(r.dist, r.lat, 1.2, new THREE.Vector3());
      this.fx.rings.spawn(p.x, p.y, p.z, 0x6af0ff, 1, rad * 1.6, 0.5);
      if (this.isSeen(r)) audio.sfxZap();
    }
  }
  spin(r, power = 1, by = null, why = 'HIT') {
    const armor = [1, 0.65, 0.4][r.L.armor];
    r.spinT = 1.25 * power * armor; r.v *= r.L.armor >= 2 ? 0.6 : 0.45;
    r.stats.hits++;
    if (by) by.stats.dealt = (by.stats.dealt ?? 0) + 1;
    if (!r.isBot) { this.buzz(r, 160); this.shake(r, 0.5); this.toast(r, why === 'MINE' ? 'MINE! SPUN OUT' : why === 'RAMMED' ? 'RAMMED!' : 'ROCKET HIT!'); }
    if (by && !by.isBot) this.toast(by, `${why === 'MINE' ? 'MINE' : '🚀 HIT'} ON ${r.def.name}!`, true);
    audio.voice(r.def.voice.kind, r.def.voice.base);
  }
  shake(r, a) { const k = this.humans.indexOf(r); if (k >= 0) this.camState[k].shake = a; }
  isSeen(r) { return this.humans.length === 0 || this.humans.some((h) => Math.abs(this.wrapD(h.dist - r.dist)) < 90); }

  updateRockets(dt) {
    const T = this.track, p = new THREE.Vector3();
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const k = this.rockets[i];
      if (k.delay > 0) { k.delay -= dt; k.mesh.visible = false; continue; }
      k.mesh.visible = true;
      k.life -= dt; k.dist += k.v * dt;
      if (k.target) { const tl = k.target.lat, d = tl - k.lat; k.lat += clamp(d, -1, 1) * k.home * 6 * dt; }
      k.lat = clamp(k.lat, -T.hw + 0.6, T.hw - 0.6);
      T.worldPos(k.dist, k.lat, k.y, p);
      const fr = T.frame(k.dist);
      k.mesh.position.copy(p); k.mesh.lookAt(p.clone().add(fr.t));
      if (Math.random() < 0.9) this.fx.add.spawn({ x: p.x, y: p.y, z: p.z, vx: rand(-1, 1), vy: rand(-0.5, 1), vz: rand(-1, 1), life: 0.35, size: 0.9, size1: 0.1, color: 0xffd080, color1: 0xff4010 });
      if (Math.random() < 0.5) this.fx.norm.spawn({ x: p.x, y: p.y, z: p.z, vy: 0.6, life: 0.8, size: 0.8, size1: 2.2, color: 0xc8c0d8, alpha: 0.45, drag: 1 });
      let hit = null;
      for (const r of this.racers) {
        if (r === k.owner && k.life > 2.8) continue;
        const ds = r.dist - k.dist;
        if (Math.abs(ds) < 2.2 && Math.abs(r.lat - k.lat) < 1.5) { hit = r; break; }
      }
      if (hit || k.life <= 0) {
        this.scene.remove(k.mesh); this.rockets.splice(i, 1);
        this.boom(p, hit);
        if (hit) {
          if (hit.shieldT > 0) {
            hit.stats.blocked++;
            this.fx.rings.spawn(p.x, p.y, p.z, 0x4fe8ff, 1, 5, 0.3);
            if (!hit.isBot) this.toast(hit, 'SHIELD BLOCKED!', true);
            if (!k.owner.isBot) this.toast(k.owner, `${hit.def.name}'S SHIELD BLOCKED IT`);
            if (hit.L.shield >= 3 && k.owner !== hit) {
              // reflect: send a rocket back at the shooter
              const m = new THREE.Mesh(this.rocketGeo, this.rocketMat); this.scene.add(m);
              this.rockets.push({ owner: hit, target: k.owner, dist: hit.dist - 3, lat: hit.lat, v: -50, life: 2, home: 3, mesh: m, y: 1.1, delay: 0 });
              if (!hit.isBot) this.toast(hit, 'REFLECTED!', true);
            }
            if (this.isSeen(hit)) audio.sfxShieldHit();
          } else this.spin(hit, 1, k.owner, 'ROCKET');
        }
      }
    }
  }
  boom(p, hit) {
    this.fx.flashes.spawn(p.x, p.y, p.z, 0xfff2c0, 1, 7, 0.22);
    this.fx.rings.spawn(p.x, p.y, p.z, 0xffa040, 0.5, 6, 0.35);
    for (let i = 0; i < 26; i++) { const a = new THREE.Vector3().randomDirection().multiplyScalar(rand(3, 12)); this.fx.add.spawn({ x: p.x, y: p.y, z: p.z, vx: a.x, vy: Math.abs(a.y) + 2, vz: a.z, life: rand(0.25, 0.6), size: rand(1, 2), size1: 0.1, color: 0xfff0a0, color1: 0xff3010, drag: 3 }); }
    for (let i = 0; i < 8; i++) this.fx.norm.spawn({ x: p.x + rand(-1, 1), y: p.y, z: p.z + rand(-1, 1), vy: rand(1, 3), life: rand(0.7, 1.2), size: 2, size1: 4, color: 0x504850, alpha: 0.55, drag: 2 });
    const seen = this.humans.some((h) => h.bk.root.position.distanceTo(p) < 90) || !this.humans.length;
    if (seen) audio.sfxExplosion(hit ? 0.9 : 0.6);
  }
  updateMines(dt) {
    const p = new THREE.Vector3();
    for (let i = this.mines.length - 1; i >= 0; i--) {
      const m = this.mines[i];
      m.arm -= dt; m.life -= dt;
      this.track.worldPos(m.s, m.lat, 0.5 + Math.sin(this.t * 5 + i) * 0.1, p);
      m.mesh.position.copy(p); m.mesh.rotation.y += dt * 2;
      m.mesh.material.emissiveIntensity = 0.4 + (Math.sin(this.t * 10) > 0 ? 0.8 : 0);
      let hit = null;
      if (m.arm <= 0) for (const r of this.racers) { const ds = this.wrapD(r.dist - m.s); if (Math.abs(ds) < 1.8 && Math.abs(r.lat - m.lat) < 1.4) { hit = r; break; } }
      if (hit || m.life <= 0) {
        this.scene.remove(m.mesh); this.mines.splice(i, 1);
        if (hit) { this.boom(p, hit); if (hit.shieldT > 0) { hit.stats.blocked++; if (!hit.isBot) this.toast(hit, 'SHIELD BLOCKED!', true); } else this.spin(hit, 0.8, m.owner, 'MINE'); }
      }
    }
  }
  sparks(r, k = 1) {
    const p = this.track.worldPos(r.dist, r.lat + Math.sign(r.lat) * 0.6, 0.5, new THREE.Vector3());
    for (let i = 0; i < 10 * k; i++) this.fx.add.spawn({ x: p.x, y: p.y, z: p.z, vx: rand(-6, 6), vy: rand(1, 6), vz: rand(-6, 6), life: rand(0.15, 0.35), size: rand(0.3, 0.6), color: 0xffe080, color1: 0xff6020, grav: 14 });
  }

  /* ------------------------------- pickups ------------------------------- */
  pickups() {
    const A = this.vis.anim, p = new THREE.Vector3();
    for (const r of this.racers) {
      if (r.dist < 0) continue;
      const reach = 1.4 + r.L.magnet * 0.9;
      for (const c of A.cores) {
        if (c.t > 0) continue;
        const ds = this.wrapD(c.s - r.dist);
        if (Math.abs(ds) < 1.8 + r.L.magnet * 0.5 && Math.abs(c.lat - r.lat) < reach) {
          c.t = 14;
          r.cores++; r.coresTotal++; r.stats.cores++;
          r.boost = Math.min(1, r.boost + 0.05);
          if (!r.isBot) {
            this.track.worldPos(c.s, c.lat, 1.1, p);
            for (let i = 0; i < 6; i++) this.fx.add.spawn({ x: p.x, y: p.y, z: p.z, vx: rand(-3, 3), vy: rand(1, 5), vz: rand(-3, 3), life: 0.35, size: 0.6, color: 0xfff27a, drag: 4 });
            audio.sfxPickup?.(r.cores);
          }
          if (r.cores >= CORES_PER_UPGRADE) { r.cores -= CORES_PER_UPGRADE; this.offerUpgrade(r); }
        }
      }
      for (const pad of A.pads) {
        const ds = this.wrapD(pad.s - r.dist);
        if (Math.abs(ds) < 2.6 && Math.abs(pad.lat - r.lat) < 2.4 && r.padT < 0.6) { r.padT = 1.0; if (!r.isBot) { audio.sfxBoost?.(); this.buzz(r, 30); } }
      }
    }
  }
  offerUpgrade(r) {
    const opts = rollUpgrades(r.L);
    if (!opts.length) { r.boost = 1; if (!r.isBot) this.toast(r, 'ALL MAXED! FULL BOOST', true); return; }
    r.picks.push(opts); r.pickT = 6; r.pickSel = Math.min(1, opts.length - 1);
    if (!r.isBot) { this.renderPick(r); audio.sfxUpgrade?.(); this.buzz(r, 40); if (r.src && r.src !== 'local') this.app.net?.sendPick(r.src, opts.map((id) => ({ id, name: upgradeById(id).name, lv: r.L[id] + 1, text: upgradeById(id).lv[r.L[id]], color: upgradeById(id).color }))); }
  }
  choose(r, idx, silent = false) {
    const opts = r.picks.shift(); if (!opts) return;
    const id = opts[clamp(idx, 0, opts.length - 1)];
    r.L[id] = Math.min(upgradeById(id).max, r.L[id] + 1);
    if (id === 'ammo' || id === 'rocket') r.ammo = Math.min(r.maxAmmo, r.ammo + 1);
    if (!silent && !r.isBot) {
      this.toast(r, `${upgradeById(id).name} LV ${r.L[id]}!`, true);
      audio.uiSelect(); vibrate(25);
      if (r.src && r.src !== 'local') this.app.net?.sendPick(r.src, null);
    }
    r.pickT = 6;
    if (!r.isBot) this.renderPick(r);
    if (!r.isBot && r.picks.length && r.src && r.src !== 'local') this.app.net?.sendPick(r.src, r.picks[0].map((u) => ({ id: u, name: upgradeById(u).name, lv: r.L[u] + 1, text: upgradeById(u).lv[r.L[u]], color: upgradeById(u).color })));
  }
  renderPick(r) {
    const P = this.panels.find((q) => q.r === r); if (!P) return;
    const el = P.el.querySelector('.pick');
    if (!r.picks.length) { el.classList.add('hide'); el.innerHTML = ''; return; }
    const opts = r.picks[0];
    el.classList.remove('hide');
    el.innerHTML = `<div class="uh"><small>⚡ ${CORES_PER_UPGRADE} CORES COLLECTED</small><h1>PICK AN UPGRADE</h1></div>
      <div class="ucards">${opts.map((id, i) => { const u = upgradeById(id), lv = r.L[id]; return `<button class="uc ${i === r.pickSel ? 'on' : ''}" data-i="${i}" style="--uc:${u.color}">${ICONS[id]}<b>${u.name}</b><div class="lv">${lv ? `LV ${lv} → <em>${lv + 1}</em>` : '<em>NEW!</em>'}</div><p>${u.lv[lv]}</p><span class="pips">${Array.from({ length: u.max }, (_, k) => `<i class="${k < lv ? 'on' : k === lv ? 'nx' : ''}"></i>`).join('')}</span></button>`; }).join('')}</div>
      <div class="auto"><i></i><span>${r.src === 'local' ? 'Tap a card' : 'Pick on your phone'} · auto-pick soon</span></div>`;
    el.querySelectorAll('.uc').forEach((b) => b.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.choose(r, +b.dataset.i); }));
  }

  /* -------------------------------- rank --------------------------------- */
  rank() {
    const s = [...this.racers].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      return b.dist - a.dist;
    });
    s.forEach((r, i) => { r.place = i + 1; });
    this.sorted = s;
  }

  /* ------------------------------- visuals ------------------------------- */
  updateVisual(r, dt) {
    const bk = r.bk, T = this.track, fr = T.frame(r.dist);
    const p = T.worldPos(r.dist, r.lat, 0.05, bk.root.position);
    const dir = fr.t.clone().multiplyScalar(Math.cos(r.yaw)).addScaledVector(fr.side, Math.sin(r.yaw));
    bk.root.lookAt(p.x + dir.x, p.y + dir.y, p.z + dir.z);
    if (r.spinT > 0) r.spinA += dt * 14 * Math.min(1, r.spinT + 0.3); else r.spinA = damp(r.spinA, Math.round(r.spinA / (Math.PI * 2)) * Math.PI * 2, 10, dt);
    bk.root.rotateY(r.spinA);
    bk.root.rotateZ(-r.steer * 0.32 * clamp(r.v / 30, 0, 1) - (r.drifting ? r.steer * 0.15 : 0));
    for (const w of bk.wheels) w.rotation.x += (r.v * dt) / 0.5;
    const thr = r.boosting || r.padT > 0 || r.miniT > 0 ? 2.4 : 0.5 + clamp(r.v / r.top, 0, 1) * 0.7;
    bk.flames.forEach((f, i) => { const s = thr * (0.85 + Math.random() * 0.3); f.scale.set(i % 2 ? 1 : 1 + (thr - 1) * 0.2, s, 1); f.material.color.setHex(r.miniT > 0 ? 0xff4fd8 : r.padT > 0 ? 0xffd24f : bk.color.accent); });
    bk.shield.visible = r.shieldT > 0;
    if (r.shieldT > 0) { bk.shield.rotation.y += dt * 2; bk.shield.children[0].material.opacity = r.shieldT < 0.8 && Math.sin(this.t * 30) > 0 ? 0.05 : 0.2; }
    // rider
    const anim = r.finished && r.place <= 1 ? 'victory' : r.spinT > 0 ? 'hurt' : 'idle';
    bk.rider.update(dt, { facing: 1, anim, animT: 0.5, animP: 0.5, vx: 0, vy: 0, grounded: true, move: null, combo: 0, yawOverride: 0 });
    if (anim !== 'victory') poseRider(bk, r.steer * clamp(r.v / 30, 0, 1));
    // boost trail particles
    if ((r.boosting || r.padT > 0 || r.miniT > 0) && Math.random() < 0.8) {
      const q = bk.root.localToWorld(new THREE.Vector3(rand(-0.2, 0.2), 0.72, -1.9));
      this.fx.add.spawn({ x: q.x, y: q.y, z: q.z, vx: -dir.x * 6, vy: rand(-0.3, 0.6), vz: -dir.z * 6, life: 0.3, size: 1.1, size1: 0.1, color: 0xffffff, color1: r.miniT > 0 ? 0xff4fd8 : bk.color.accent });
    }
    if (r.drifting && Math.random() < 0.6) {
      const q = bk.root.localToWorld(new THREE.Vector3(0, 0.1, -0.9));
      this.fx.add.spawn({ x: q.x, y: q.y, z: q.z, vx: rand(-2, 2), vy: rand(1, 3), vz: rand(-2, 2), life: 0.3, size: 0.5, color: r.driftT > 1.8 ? 0xff4fd8 : r.driftT > 0.8 ? 0x4fe8ff : 0xffffff, drag: 3 });
    }
    if (r.empT > 0 && Math.random() < 0.4) this.fx.add.spawn({ x: p.x + rand(-1, 1), y: p.y + rand(0.5, 2), z: p.z + rand(-1, 1), life: 0.15, size: 0.6, color: 0x6af0ff });
  }

  /* --------------------------------- HUD --------------------------------- */
  showCenter(text, cls = '', r = null) {
    const P = r ? this.panels.find((q) => q.r === r) : null;
    const host = P ? P.el : this.center;
    const el = html(`<div class="r-big ${cls}">${text}</div>`);
    host.appendChild(el);
    setTimeout(() => el.remove(), 1100);
  }
  toast(r, text, good = false) {
    const P = this.panels.find((q) => q.r === r); if (!P) return;
    const t = P.el.querySelector('.toast');
    t.textContent = text; t.className = 'toast show ' + (good ? 'good' : 'bad');
    clearTimeout(P.toastT); P.toastT = setTimeout(() => { t.className = 'toast'; }, 1600);
  }
  updateHud(dt) {
    for (const P of this.panels) {
      const r = P.r ?? this.sorted[0], C = P.cache, el = P.el;
      const set = (sel, key, val, fn) => { if (C[key] !== val) { C[key] = val; const e = el.querySelector(sel); if (e) fn ? fn(e, val) : (e.textContent = val); } };
      set('.pos b', 'pos', r.place);
      set('.pos sup', 'sup', ord(r.place).replace(/\d+/, ''));
      set('.lap b', 'lap', Math.min(this.laps, Math.max(1, r.lap + 1)), (e, v) => { e.innerHTML = `${v}<small>/${this.laps}</small>`; });
      set('.lap .time', 'time', fmtTime(r.finished ? r.finishTime : this.raceT));
      if (P.r) {
        set('.cores b', 'cores', `${r.cores}/${CORES_PER_UPGRADE}`);
        set('.cbar i', 'cbar', r.cores, (e, v) => { e.style.width = (v / CORES_PER_UPGRADE) * 100 + '%'; });
        set('.speedo b', 'spd', Math.round(r.v * KMH));
        set('.speedo .arc', 'arc', Math.round(clamp(r.v / 75, 0, 1) * 100), (e, v) => e.setAttribute('stroke-dasharray', `${v} 100`));
        set('.g.rocket i', 'ammo', `${Math.floor(r.ammo)}`, (e, v) => { e.textContent = '×' + v; e.parentElement.classList.toggle('empty', v === '0'); });
        set('.g.rocket', 'rl', Math.round((r.reloadT / r.reloadTime) * 20), (e, v) => e.style.setProperty('--p', v * 5 + '%'));
        const sh = r.shieldT > 0 ? 'on' : r.shieldCD > 0 ? 'cd' : 'ready';
        set('.g.shield', 'sh', sh + Math.round(r.shieldCD), (e) => { e.className = 'g shield ' + sh; e.style.setProperty('--p', (r.shieldCD > 0 && sh === 'cd' ? 100 - (r.shieldCD / (r.shieldCool + r.shieldDur)) * 100 : 100) + '%'); });
        set('.g.boost i', 'boost', Math.round(r.boost * 100), (e, v) => { e.style.height = v + '%'; });
        set('.g.boost', 'bst', r.boosting, (e, v) => e.classList.toggle('on', v));
        this.app.raceControls?.setHud?.(r, P.r.src === 'local');
        if (r.picks.length) {
          r.pickT -= dt;
          const bar = el.querySelector('.pick .auto i'); if (bar) bar.style.width = clamp(r.pickT / 6, 0, 1) * 100 + '%';
          if (r.pickT <= 0) this.choose(r, r.pickSel);
        }
      }
      // map + order
      const map = el.querySelector('.map');
      if (map) for (const c of map.querySelectorAll('circle')) { const x = this.racers[+c.dataset.i]; const [mx, my] = this.track.mapXY(x.dist, x.lat); c.setAttribute('cx', mx.toFixed(1)); c.setAttribute('cy', my.toFixed(1)); }
      const ord2 = el.querySelector('.order');
      if (ord2) {
        const key = this.sorted.map((x) => x.i).join();
        if (C.order !== key) { C.order = key; this.sorted.forEach((x, i) => { const ch = ord2.querySelector(`[data-i="${x.i}"]`); ch.style.order = i; ch.querySelector('em').textContent = i + 1; }); }
      }
    }
  }

  /* ------------------------------- results ------------------------------- */
  results() {
    this.rank();
    const avg = (r) => (r.dist > 10 ? r.dist / Math.max(1, this.raceT) : 30);
    const L = this.track.length * this.laps;
    const rows = this.sorted.map((r) => {
      const time = r.finished ? r.finishTime : this.raceT + Math.max(0, L - r.dist) / avg(r);
      const facts = [];
      if (r.stats.bestLap < Infinity) facts.push(`BEST LAP ${fmtTime(r.stats.bestLap)}`);
      if (r.stats.dealt) facts.push(`${r.stats.dealt} HITS`);
      facts.push(`${r.stats.cores} CORES`);
      facts.push(`TOP ${Math.round(r.stats.topSpeed)} KM/H`);
      return { i: r.i, char: r.char, name: r.def.name, bot: r.isBot, human: this.humans.indexOf(r), time, finished: r.finished, facts, upgrades: Object.entries(r.L).filter(([, v]) => v > 0).map(([k, v]) => ({ id: k, lv: v })) };
    });
    return { track: this.trackDef.id, rows, laps: this.laps };
  }

  dispose() {
    audio.engineStop?.();
    this.hud.remove();
    for (const r of this.racers) r.bk.dispose();
    for (const k of this.rockets) this.scene.remove(k.mesh);
    this.vis.dispose();
    this.rocketGeo.dispose(); this.rocketMat.dispose(); this.mineGeo.dispose(); this.mineMat.dispose();
  }
}
export { UPGRADES, PLAYER_COLORS };
void pick;
