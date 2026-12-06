import * as THREE from 'three';
import { buildStage, stageById, platformPos } from './stages.js';
import { Fighter, Projectile, PLAYER_COLORS } from './fighter.js';
import { Bot } from './ai.js';
import { FX } from './fx.js';
import { audio } from './audio.js';
import { vibrate } from './input.js';
import { clamp, damp, rand, glowMat } from './util.js';

const dmgColor = (d) => {
  const t = clamp(d / 160, 0, 1);
  const c = new THREE.Color().setHSL(0.15 - t * 0.17, 1, 1 - Math.min(t * 1.4, 0.55));
  return '#' + c.getHexString();
};

export class Match {
  constructor(app, cfg) {
    this.app = app;
    this.cfg = cfg;
    this.scene = new THREE.Scene();
    this.def = stageById(cfg.stage);
    this.stage = this.def;
    this.view = buildStage(this.scene, this.def, app.quality);
    this.fx = new FX(this.scene);
    this.time = 0;
    this.camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.5, 200);
    this.camPos = new THREE.Vector3(0, 4, 26);
    this.camLook = new THREE.Vector3(0, 2, 0);
    this.shakeAmt = 0;
    this.timeScale = 1; this.slowT = 0;
    this.hype = 0;
    // physics platforms
    const M = this.def.main;
    this.mainPlat = { x1: M.x1, x2: M.x2, y: M.y, bottom: M.y - 1.6, thin: false };
    this.plats = [this.mainPlat, ...this.def.platforms.map((p) => ({ def: p, x1: p.x - p.w / 2, x2: p.x + p.w / 2, y: p.y, thin: true, dx: 0, dy: 0 }))];
    // fighters
    this.fighters = cfg.players.map((p, i) => {
      const f = new Fighter(this, p.char, i, { bot: p.bot, level: p.level, stocks: cfg.stocks, label: p.label });
      f.src = p.bot ? null : (p.src ?? 'local');
      if (p.bot) f.brain = new Bot(f, p.level);
      return f;
    });
    this.human = this.fighters.find((f) => !f.isBot) ?? null;
    this.projectiles = [];
    this.placements = [];
    this.phase = 'intro'; this.phaseT = 0;
    this.paused = false;
    // respawn platforms
    this.respawnPlats = this.fighters.map((f) => {
      const g = new THREE.Group();
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.6, 0.18, 12), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: f.def.color, emissiveIntensity: 0.8, flatShading: true, transparent: true }));
      g.add(disc);
      const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.95, 1.4, 12, 1, true), glowMat(f.def.color, 0.35));
      glow.position.y = -0.8; g.add(glow);
      g.visible = false; this.scene.add(g);
      return { g, disc, owner: f, on: false, fade: 0 };
    });
    this.buildHUD();
    this.fighters.forEach((f) => { f.setState('idle'); f.grounded = true; f.plat = this.mainPlat; f.y = 0; });
    audio.play(this.def.music);
    this.lastHumanDamage = 0;
  }

  /* -------------------------------- HUD --------------------------------- */
  buildHUD() {
    const hud = document.createElement('div');
    hud.className = 'hud';
    hud.innerHTML = `<div class="cards"></div><div class="tags"></div><div class="center-text"></div><div class="ko-pop"></div>`;
    this.app.ui.appendChild(hud);
    this.hud = hud;
    const cards = hud.querySelector('.cards');
    this.cards = this.fighters.map((f) => {
      const c = document.createElement('div');
      c.className = 'pcard';
      c.style.setProperty('--pc', f.tagColor);
      c.style.setProperty('--cc', f.def.color);
      c.innerHTML = `<div class="pc-portrait"><img src="${this.app.portraits[f.id]}"></div>
        <div class="pc-info"><div class="pc-name"><b>${f.label}</b> ${f.def.name}</div>
        <div class="pc-dmg"><span class="num">0</span><span class="pct">%</span></div>
        <div class="pc-stocks"></div></div>`;
      cards.appendChild(c);
      const tag = document.createElement('div');
      tag.className = 'ptag' + (f.isBot ? ' bot' : '');
      tag.style.setProperty('--pc', f.tagColor);
      tag.textContent = f.label;
      hud.querySelector('.tags').appendChild(tag);
      const off = document.createElement('div'); off.className = 'offscreen'; off.style.setProperty('--pc', f.tagColor);
      off.innerHTML = `<img src="${this.app.portraits[f.id]}">`;
      hud.querySelector('.tags').appendChild(off);
      return { c, num: c.querySelector('.num'), stocks: c.querySelector('.pc-stocks'), tag, off, lastDmg: -1, lastStocks: -1 };
    });
    this.centerText = hud.querySelector('.center-text');
    this.koPop = hud.querySelector('.ko-pop');
  }

  showCenter(text, cls = '', dur = 900) {
    const el = this.centerText;
    el.className = 'center-text';
    void el.offsetWidth;
    el.textContent = text;
    el.className = 'center-text show ' + cls;
    clearTimeout(this._ct);
    if (dur) this._ct = setTimeout(() => el.classList.remove('show'), dur);
  }

  updateHUD() {
    const w = this.app.w, h = this.app.h;
    const v = new THREE.Vector3();
    this.fighters.forEach((f, i) => {
      const C = this.cards[i];
      const d = Math.floor(f.damage);
      if (d !== C.lastDmg) {
        C.num.textContent = d;
        C.num.style.color = dmgColor(d);
        if (d > C.lastDmg && C.lastDmg >= 0) { C.c.classList.remove('hit'); void C.c.offsetWidth; C.c.classList.add('hit'); }
        C.lastDmg = d;
      }
      if (f.stocks !== C.lastStocks) {
        C.stocks.innerHTML = f.stocks > 9 ? '<span class="inf">∞</span>' : Array.from({ length: Math.max(0, f.stocks) }, () => '<i></i>').join('');
        C.c.classList.toggle('out', f.stocks <= 0);
        C.lastStocks = f.stocks;
      }
      // name tag above head + offscreen indicator
      const vis = !f.dead && f.stocks > 0;
      v.set(f.x, f.y + 2.35, 0).project(this.camera);
      const sx = (v.x * 0.5 + 0.5) * w, sy = (-v.y * 0.5 + 0.5) * h;
      const inside = sx > 0 && sx < w && sy > 0 && sy < h;
      C.tag.style.display = vis && inside ? 'block' : 'none';
      if (vis && inside) C.tag.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -100%)`;
      C.off.style.display = vis && !inside ? 'block' : 'none';
      if (vis && !inside) {
        const ox = clamp(sx, 40, w - 40), oy = clamp(sy, 110, h - 40);
        C.off.style.transform = `translate(${ox}px, ${oy}px) translate(-50%, -50%)`;
      }
    });
  }

  /* ------------------------------ helpers ------------------------------- */
  buzz(f, ms) { if (f.src === 'local') vibrate(ms); else if (f.src) this.app.net?.vibrate(f.src, ms); }
  shake(a) { this.shakeAmt = Math.min(1.2, this.shakeAmt + a); }
  slowmo(scale, dur) { this.timeScale = scale; this.slowT = dur; }
  onHit(victim, attacker, power) {
    this.hype = Math.min(1, this.hype + power * 0.25);
    if (victim?.src) this.buzz(victim, Math.round(20 + power * 40));
    if (attacker?.src && attacker !== victim) this.buzz(attacker, Math.round(10 + power * 15));
  }

  surfaceBelow(x, y) {
    let best = null;
    for (const p of this.plats) if (x >= p.x1 && x <= p.x2 && p.y <= y + 0.05 && (best === null || p.y > best)) best = p.y;
    return best;
  }
  platAt(x, y) { return this.plats.find((p) => x >= p.x1 && x <= p.x2 && p.y <= y + 0.1 && p.y > y - 6); }

  respawnPoint(f) {
    const idx = this.fighters.indexOf(f);
    const xs = [-3, 3, -1, 1];
    return { x: xs[idx % 4], y: 9.5 };
  }
  respawnPlatformOn(f, x, y) {
    const r = this.respawnPlats[this.fighters.indexOf(f)];
    r.on = true; r.g.visible = true; r.g.position.set(x, y - 0.1, 0); r.fade = 1;
  }
  respawnPlatformOff(f) {
    const r = this.respawnPlats[this.fighters.indexOf(f)];
    r.on = false;
  }

  spawnShot(f) {
    const dir = f.facing;
    let x = f.x + dir * 0.9, y = f.y + 1.05;
    const mz = f.rig.muzzleWorld(f.shotN);
    if (mz) { x = mz.x + dir * 0.1; y = mz.y; }
    let kind;
    switch (f.id) {
      case 'penguin': kind = 'fish'; y = f.y + 1.1; audio.sfxFish(); break;
      case 'hamster': kind = 'laser'; audio.sfxLaser(); this.fx.muzzle(x, y, 0.3, dir, 0x7af6ff); break;
      case 'duck': kind = 'rock'; y = f.y + 1.5; audio.sfxThrow(); break;
      case 'capybara': kind = 'rocket'; audio.sfxRocket(); this.fx.muzzle(x, y, 0.3, dir, 0xffb040); f.vx -= dir * 3; for (let i = 0; i < 5; i++) this.fx.smoke(f.x - dir * 1.2, y, 0, -dir * 3, 0.5, 0.6); break;
    }
    this.projectiles.push(new Projectile(this, f, kind, x, y, dir));
  }

  explode(owner, x, y, r, k) {
    this.fx.explosion(x, y, r);
    audio.sfxExplosion(r / 2);
    this.shake(0.35);
    this.hype = Math.min(1, this.hype + 0.3);
    for (const f of this.fighters) {
      if (f === owner || f.dead || f.state === 'respawn') continue;
      const dx = f.x - x, dy = f.cy - y;
      if (dx * dx + dy * dy < (r + 0.65) ** 2) {
        const ang = clamp((Math.atan2(dy, Math.abs(dx)) * 180) / Math.PI, 25, 90);
        f.takeHit(owner, { dmg: k.dmg, kb: k.kb, kbg: k.kbg, ang }, Math.sign(dx) || 1);
      }
    }
  }

  /* -------------------------------- loop -------------------------------- */
  update(rawDt) {
    if (this.paused) return;
    if (this.slowT > 0) { this.slowT -= rawDt; if (this.slowT <= 0) this.timeScale = 1; }
    const dt = Math.min(rawDt, 1 / 30) * this.timeScale;
    this.time += dt;
    this.phaseT += rawDt;

    // intro countdown
    if (this.phase === 'intro') {
      const n = 3 - Math.floor(this.phaseT / 0.75);
      if (n !== this._lastCount) {
        this._lastCount = n;
        if (n > 0) { this.showCenter(String(n), 'count', 700); audio.countdown(false); }
        else { this.showCenter('BRAWL!', 'go', 900); audio.countdown(true); this.phase = 'play'; this.hype = 0.8; vibrate(60); }
      }
    }

    // moving platforms
    for (const p of this.plats) {
      if (!p.def) continue;
      const pp = platformPos(p.def, this.time);
      const w = p.x2 - p.x1;
      p.dx = pp.x - (p.x1 + w / 2); p.dy = pp.y - p.y;
      p.x1 = pp.x - w / 2; p.x2 = pp.x + w / 2; p.y = pp.y;
    }
    this.view.plats.forEach((g, i) => { const p = this.plats[i + 1]; g.position.set((p.x1 + p.x2) / 2, p.y, 0); });

    // inputs
    if (this.phase === 'play') {
      for (const f of this.fighters) {
        if (!f.src || f.dead) continue;
        if (f.src === 'local') this.app.controls.apply(f);
        else this.app.net?.applyBrawl(f.src, f);
      }
      for (const f of this.fighters) if (f.brain) f.brain.think(dt);
    }
    for (const f of this.fighters) {
      if (this.phase !== 'play') { f.input.x = 0; f.input.y = 0; f.input.shield = false; }
      f.update(dt);
    }

    // hit resolution
    for (const a of this.fighters) {
      if (a.dead) continue;
      const hbs = a.hitboxes();
      for (const h of hbs) {
        for (const d of this.fighters) {
          if (d === a || d.dead || d.state === 'respawn' || a.hitVictims.has(d)) continue;
          const sy = clamp(h.y, d.y + 0.4, d.y + 1.4);
          const dx = h.x - d.x, dy = h.y - sy;
          if (dx * dx + dy * dy < (h.r + 0.55) ** 2) {
            a.hitVictims.add(d);
            const dirX = h.ox === 0 ? (Math.sign(d.x - a.x) || a.facing) : a.facing;
            d.takeHit(a, h, dirX);
          }
        }
      }
    }

    // projectiles
    for (const p of this.projectiles) p.update(dt);
    this.projectiles = this.projectiles.filter((p) => !p.dead);

    // blast zones
    const B = this.def.blast;
    for (const f of this.fighters) {
      if (f.dead || f.state === 'respawn') continue;
      const outTop = f.y > B.t && f.state === 'hitstun';
      if (f.x < B.l || f.x > B.r || f.y < B.b || outTop) this.ko(f);
    }

    // respawn platforms
    for (const r of this.respawnPlats) {
      if (!r.on && r.g.visible) { r.fade -= rawDt * 3; r.g.scale.setScalar(Math.max(0.01, r.fade)); if (r.fade <= 0) r.g.visible = false; }
      if (r.on) { r.g.position.x = r.owner.x; r.g.rotation.y += rawDt * 2; r.g.scale.setScalar(1); }
    }

    this.hype = damp(this.hype, 0.05, 0.7, dt);
    this.view.update(dt, this.hype);
    this.fx.update(dt);
    this.updateCamera(rawDt);
    this.updateHUD();

    if (this.phase === 'play') this.checkEnd();
    if (this.phase === 'end' && this.phaseT > 2.4 && !this._endCalled) { this._endCalled = true; this.app.showResults(this.results()); }
  }

  ko(f) {
    const B = this.def.blast;
    const x = clamp(f.x, B.l + 1, B.r - 1), y = clamp(f.y, B.b + 1, B.t - 1);
    let ang;
    if (f.x < B.l) ang = -Math.PI / 2; else if (f.x > B.r) ang = Math.PI / 2; else if (f.y < B.b) ang = 0; else ang = Math.PI;
    this.fx.koBlast(x, y, ang, new THREE.Color(f.def.color).getHex());
    audio.sfxKO();
    this.shake(0.9);
    this.hype = 1;
    const killer = f.lastHitBy && this.time - f.lastHitT < 7 ? f.lastHitBy : null;
    if (killer) killer.stats.kos++;
    f.die();
    if (f.src) this.buzz(f, 220); else if (this.human?.src === 'local') vibrate(90);
    if (f.stocks <= 0) this.placements.unshift(f);
    const card = this.cards[this.fighters.indexOf(f)];
    card.c.classList.remove('kod'); void card.c.offsetWidth; card.c.classList.add('kod');
    if (f.stocks <= 0) this.popKO(`${f.label} ELIMINATED!`, f.tagColor);
    else if (killer) this.popKO(`${killer.label} KO'd ${f.label}!`, killer.tagColor);
    else this.popKO(`${f.label} SELF-DESTRUCT!`, f.tagColor);
  }

  popKO(text, color) {
    const el = this.koPop;
    el.style.setProperty('--pc', color);
    el.textContent = text;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  }

  checkEnd() {
    const alive = this.fighters.filter((f) => f.stocks > 0);
    const humanOut = this.human && this.human.stocks <= 0;
    if (alive.length <= 1 || (humanOut && this.cfg.endOnHumanOut)) {
      this.phase = 'end'; this.phaseT = 0;
      for (const f of alive) if (!this.placements.includes(f)) this.placements.unshift(f);
      for (const f of this.fighters) if (!this.placements.includes(f)) this.placements.push(f);
      this.winner = this.placements[0];
      this.slowmo(0.25, 1.4);
      this.showCenter('GAME!', 'game', 2200);
      audio.stopMusic(1.5);
      audio.cheer(1.5);
      vibrate(300); for (const f of this.fighters) if (f.src && f.src !== 'local') this.buzz(f, 300);
    }
  }

  results() {
    return {
      stage: this.def.id,
      placements: this.placements.map((f) => ({ id: f.id, label: f.label, color: f.tagColor, bot: f.isBot, stats: f.stats, name: f.def.name })),
      winner: this.winner?.id,
      winnerLabel: this.winner?.label,
      humanWon: this.winner && !this.winner.isBot,
    };
  }

  updateCamera(dt) {
    const cam = this.camera;
    cam.aspect = this.app.w / this.app.h;
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, n = 0;
    for (const f of this.fighters) {
      if (f.dead) continue;
      n++;
      const B = this.def.blast;
      const x = clamp(f.x, B.l + 4, B.r - 4), y = clamp(f.y, B.b + 3, B.t - 3);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y + 2);
    }
    if (!n) { minX = -6; maxX = 6; minY = 0; maxY = 4; }
    minX = Math.min(minX, -3); maxX = Math.max(maxX, 3);
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    const w = maxX - minX + 7, h = maxY - minY + 6;
    const vfov = (cam.fov * Math.PI) / 180;
    const distH = h / 2 / Math.tan(vfov / 2);
    const distW = w / 2 / (Math.tan(vfov / 2) * cam.aspect);
    let dist = clamp(Math.max(distH, distW), 15, 36);
    if (this.phase === 'end' && this.winner && !this.winner.dead) dist = 12;
    const tx = this.phase === 'end' && this.winner && !this.winner.dead ? this.winner.x : clamp(cx * 0.85, -8, 8);
    const ty = this.phase === 'end' && this.winner && !this.winner.dead ? this.winner.y + 1.2 : clamp(cy * 0.8 + 1.6, 0.8, 9.5);
    const k = 1 - Math.exp(-3.5 * dt);
    this.camLook.x += (tx - this.camLook.x) * k;
    this.camLook.y += (ty - this.camLook.y) * k;
    this.camPos.x += (tx - this.camPos.x) * k;
    this.camPos.y += (ty + dist * 0.16 - this.camPos.y) * k;
    this.camPos.z += (dist - this.camPos.z) * k;
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 2.2);
    const s = this.shakeAmt * this.shakeAmt * 0.9;
    cam.position.set(this.camPos.x + rand(-s, s), this.camPos.y + rand(-s, s), this.camPos.z);
    cam.lookAt(this.camLook.x, this.camLook.y, 0);
    cam.updateProjectionMatrix();
    this.fx.setScale(this.app.h * this.app.renderer.getPixelRatio(), cam.fov);
  }

  setPaused(p) { this.paused = p; }

  dispose() {
    for (const f of this.fighters) f.dispose();
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    this.scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.map?.dispose(); m.dispose(); });
    });
    if (this.scene.background?.isTexture) this.scene.background.dispose();
    this.hud.remove();
    clearTimeout(this._ct);
  }
}
export { PLAYER_COLORS };
