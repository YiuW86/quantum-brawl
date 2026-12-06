import * as THREE from 'three';
import { Rig, charById } from './characters.js';
import { clamp, damp, rand, blob, glowMat } from './util.js';
import { audio } from './audio.js';

/* --------------------------------------------------------------------------
 * Move data. Offsets are for facing right; ang in degrees (0 = forward, 90 = up).
 * ------------------------------------------------------------------------ */
const BASE = {
  jab1: { dur: 0.2, hits: [{ t0: 0.05, t1: 0.11, ox: 0.8, oy: 0.95, r: 0.55, dmg: 3, kb: 2.2, kbg: 0.25, ang: 75 }], combo: 'jab2' },
  jab2: { dur: 0.2, hits: [{ t0: 0.05, t1: 0.11, ox: 0.8, oy: 0.95, r: 0.55, dmg: 3, kb: 2.2, kbg: 0.25, ang: 75 }], combo: 'jab3' },
  jab3: { dur: 0.36, hits: [{ t0: 0.08, t1: 0.15, ox: 0.9, oy: 0.95, r: 0.68, dmg: 5, kb: 6, kbg: 1.1, ang: 40 }], lunge: 3 },
  ftilt: { dur: 0.46, hits: [{ t0: 0.14, t1: 0.22, ox: 1.0, oy: 0.95, r: 0.72, dmg: 11, kb: 6.5, kbg: 2.25, ang: 38 }], lunge: 6, heavy: true },
  utilt: { dur: 0.42, hits: [{ t0: 0.08, t1: 0.2, ox: 0.35, oy: 1.85, r: 0.8, dmg: 9, kb: 7.5, kbg: 1.9, ang: 88 }], heavy: true },
  dtilt: { dur: 0.32, hits: [{ t0: 0.07, t1: 0.14, ox: 0.95, oy: 0.3, r: 0.62, dmg: 6, kb: 5, kbg: 1.15, ang: 22 }] },
  nair: { dur: 0.42, air: true, hits: [{ t0: 0.06, t1: 0.3, ox: 0, oy: 0.9, r: 1.05, dmg: 8, kb: 5, kbg: 1.35, ang: 45 }], landLag: 0.1 },
  fair: { dur: 0.4, air: true, hits: [{ t0: 0.1, t1: 0.2, ox: 0.95, oy: 0.95, r: 0.72, dmg: 10, kb: 6, kbg: 1.95, ang: 40 }], landLag: 0.12, heavy: true },
  uair: { dur: 0.38, air: true, hits: [{ t0: 0.08, t1: 0.2, ox: 0.2, oy: 1.95, r: 0.78, dmg: 8, kb: 6.5, kbg: 1.7, ang: 85 }], landLag: 0.08 },
  dair: { dur: 0.5, air: true, hits: [{ t0: 0.14, t1: 0.26, ox: 0.1, oy: -0.1, r: 0.72, dmg: 11, kb: 5, kbg: 1.55, ang: -75 }], landLag: 0.22, heavy: true },
};
const MOD = {
  penguin: { r: 1, d: 1, s: 1 },
  hamster: { r: 1.0, d: 0.95, s: 0.8 },
  duck: { r: 1.45, d: 1.18, s: 1.12, ox: 1.35 },
  capybara: { r: 1.1, d: 1.15, s: 1.18 },
};
function movesFor(id) {
  const m = MOD[id], out = {};
  for (const [k, v] of Object.entries(BASE)) {
    out[k] = {
      ...v, name: k, dur: v.dur * m.s, landLag: (v.landLag ?? 0) * m.s,
      hits: v.hits.map((h) => ({ ...h, t0: h.t0 * m.s, t1: h.t1 * m.s, r: h.r * m.r, ox: h.ox * (m.ox ?? 1), oy: h.oy, dmg: Math.round(h.dmg * m.d) })),
    };
  }
  return out;
}

export const SHOOT = {
  penguin: { cd: 0.55, dur: 0.3, at: 0.1 },
  hamster: { cd: 0.13, dur: 0.16, at: 0.02 },
  duck: { cd: 0.6, dur: 0.34, at: 0.14 },
  capybara: { cd: 1.3, dur: 0.45, at: 0.12 },
};

export const PLAYER_COLORS = ['#ff4d6d', '#3d9bff', '#ffd23f', '#3ee07a'];

let _uid = 1;

export class Fighter {
  constructor(game, charId, slot, opts = {}) {
    this.game = game;
    this.uid = _uid++;
    this.def = charById(charId);
    this.id = charId;
    this.slot = slot;
    this.isBot = !!opts.bot;
    this.level = opts.level ?? 2;
    this.tagColor = opts.bot ? '#a0a8c0' : PLAYER_COLORS[slot];
    this.label = opts.label ?? (opts.bot ? 'CPU' : `P${slot + 1}`);
    this.rig = new Rig(charId);
    this.rig.setBubbleColor(this.def.color);
    game.scene.add(this.rig.root);
    game.scene.add(this.rig.shadow);
    this.moves = movesFor(charId);
    this.P = this.def.phys;
    this.stocks = opts.stocks ?? 3;
    this.stats = { kos: 0, falls: 0, dealt: 0, taken: 0 };
    this.input = { x: 0, y: 0, jump: false, jumpHeld: false, punch: false, shoot: false, special: false, shield: false, downTap: false };
    this.buffer = {};
    this.reset(...game.stage.spawns[slot % game.stage.spawns.length]);
  }

  reset(x, y) {
    this.x = x; this.y = y; this.vx = 0; this.vy = 0;
    this.facing = x > 0 ? -1 : 1;
    this.grounded = false; this.plat = null;
    this.jumps = 1; this.specialUsed = false;
    this.damage = 0;
    this.state = 'air'; this.stateT = 0;
    this.move = null; this.moveT = 0; this.hitVictims = new Set(); this.combo = 0;
    this.hitstun = 0; this.hitlag = 0; this.invuln = 0;
    this.shieldHP = 1; this.shootCd = 0;
    this.dropT = 0; this.fastFall = false;
    this.anim = 'fall'; this.animT = 0; this.animP = 0;
    this.lastHitBy = null; this.lastHitT = 0;
    this.thrust = 0; this.ledgeT = 0;
    this.respawnT = 0; this.dead = false;
    this.shotN = 0;
  }

  get cx() { return this.x; }
  get cy() { return this.y + 0.9; }
  get alive() { return !this.dead && this.stocks > 0; }

  setState(s) { this.state = s; this.stateT = 0; }

  /* ------------------------------- input -------------------------------- */
  press(name) { this.buffer[name] = 0.13; }
  consume(name) { if (this.buffer[name] > 0) { this.buffer[name] = 0; return true; } return false; }

  readInput(dt) {
    const i = this.input;
    for (const k of ['jump', 'punch', 'shoot', 'special']) if (i[k]) { this.press(k); i[k] = false; }
    if (i.downTap) { this.press('down'); i.downTap = false; }
    for (const k in this.buffer) this.buffer[k] -= dt;
  }

  /* ------------------------------- update ------------------------------- */
  update(dt) {
    const g = this.game;
    if (this.dead) {
      this.respawnT -= dt;
      if (this.respawnT <= 0 && this.stocks > 0) this.respawn();
      return;
    }
    this.readInput(dt);
    if (this.hitlag > 0) { this.hitlag -= dt; return; }
    this.stateT += dt; this.animT += dt;
    if (this.invuln > 0) this.invuln -= dt;
    if (this.shootCd > 0) this.shootCd -= dt;
    if (this.dropT > 0) this.dropT -= dt;
    if (this.state !== 'shield') this.shieldHP = Math.min(1, this.shieldHP + dt * 0.14);
    this.thrust = damp(this.thrust, 0, 8, dt);
    const I = this.input, P = this.P;
    const ix = Math.abs(I.x) > 0.25 ? I.x : 0;
    const air = !this.grounded;

    switch (this.state) {
      case 'respawn': {
        this.vx = 0; this.vy = 0;
        if (this.stateT > 2.5 || ix || this.buffer.jump > 0 || this.buffer.punch > 0 || this.buffer.shoot > 0 || this.buffer.special > 0 || I.y < -0.5) {
          this.game.respawnPlatformOff(this);
          this.invuln = 1.5; this.setState('air'); this.jumps = 1;
        }
        return this.post(dt);
      }
      case 'hitstun': {
        this.hitstun -= dt;
        // light DI / drift
        this.vx += ix * 6 * dt;
        if (this.hitstun <= 0) this.setState(this.grounded ? 'idle' : 'air');
        break;
      }
      case 'stun': { // shield broken
        if (this.stateT > 2.2) this.setState('idle');
        this.vx = damp(this.vx, 0, 10, dt);
        if (Math.random() < 0.2) g.fx.spark(this.x, this.y + 2, 0xffe066, 1, 2);
        break;
      }
      case 'ledge': {
        this.vx = 0; this.vy = 0;
        const toward = ix * this.facing > 0.3;
        if (this.stateT > 0.18 && (toward || this.buffer.jump > 0 || I.y > 0.5 || this.stateT > 1.6)) {
          const jumpUp = this.consume('jump') || I.y > 0.5;
          if (jumpUp) { this.vy = P.jump * 1.05; this.x += this.facing * 0.5; this.y = this.ledgeY + 0.3; this.setState('air'); this.anim = 'jump'; audio.sfxJump(); }
          else { this.x = this.ledgeX + this.facing * 0.7; this.y = this.ledgeY; this.grounded = true; this.plat = this.game.mainPlat; this.setState('idle'); this.invuln = 0.3; }
        } else if (I.y < -0.6 && this.stateT > 0.18) { this.setState('air'); this.ledgeCd = 0.6; this.x -= this.facing * 0.3; }
        return this.post(dt);
      }
      case 'attack': case 'aerial': {
        this.moveT += dt;
        const m = this.move;
        if (m.lunge && this.moveT < m.dur * 0.4 && this.grounded) this.vx = this.facing * m.lunge;
        if (this.moveT >= m.dur) {
          if (m.combo && this.buffer.punch > 0 && this.grounded) { this.consume('punch'); this.startMove(m.combo); }
          else this.setState(this.grounded ? 'idle' : 'air');
        } else if (this.state === 'attack' && !this.grounded) this.state = 'aerial';
        break;
      }
      case 'shoot': {
        this.moveT += dt;
        const sd = SHOOT[this.id];
        if (!this.shotFired && this.moveT >= sd.at) { this.shotFired = true; this.game.spawnShot(this); }
        if (this.moveT >= sd.dur) this.setState(this.grounded ? 'idle' : 'air');
        break;
      }
      case 'special': this.updateSpecial(dt); break;
      case 'shield': {
        this.shieldHP -= dt * 0.28;
        if (this.shieldHP <= 0) { this.breakShield(); break; }
        if (!I.shield) { this.setState('idle'); break; }
        if (ix && this.stateT > 0.05) { this.startRoll(Math.sign(ix)); break; }
        if (this.consume('jump')) { this.setState('idle'); this.doJump(); }
        break;
      }
      case 'roll': {
        if (this.stateT > 0.36) { this.setState('idle'); this.vx = 0; }
        else this.vx = this.rollDir * 9 * (1 - this.stateT / 0.4);
        break;
      }
      case 'dodge': {
        this.vx = damp(this.vx, 0, 6, dt); this.vy = damp(this.vy, 0, 6, dt);
        if (this.stateT > 0.38) this.setState('air');
        break;
      }
      case 'landlag': if (this.stateT > this.lagT) this.setState('idle'); break;
    }

    // ---------------- actionable states
    const actionable = this.state === 'idle' || this.state === 'run' || this.state === 'air';
    if (actionable) {
      // facing
      if (!air && ix) this.facing = Math.sign(ix);
      // jumps
      if (this.consume('jump')) this.doJump();
      else if (this.consume('special')) this.startSpecial();
      else if (this.consume('shoot')) this.startShoot(ix);
      else if (this.consume('punch')) this.startAttack(ix, I.y);
      else if (I.shield && !air) { this.setState('shield'); audio.sfxShield(); }
      else if (I.shield && air && !this.dodged) this.startDodge(ix, I.y);
      // drop through / fast fall
      if (this.buffer.down > 0) {
        if (!air && this.plat && this.plat.thin) { this.consume('down'); this.dropT = 0.25; this.grounded = false; this.plat = null; this.y -= 0.05; this.setState('air'); }
        else if (air && this.vy < 4 && !this.fastFall) { this.consume('down'); this.fastFall = true; this.game.fx.spark(this.x, this.y + 1.6, 0xffffff, 3, 3); }
      }
    }

    // ---------------- horizontal movement
    const canMove = this.state === 'idle' || this.state === 'run' || this.state === 'air' || this.state === 'aerial' || (this.state === 'shoot' && air) || (this.state === 'special' && this.id !== 'hamster');
    if (!air) {
      if (canMove && (this.state === 'idle' || this.state === 'run')) {
        const target = ix * P.run;
        this.vx = damp(this.vx, target, ix ? 14 : 18, dt);
        const wasRun = this.state === 'run';
        this.state = Math.abs(ix) > 0 ? 'run' : 'idle';
        if (this.state === 'run' && !wasRun && Math.abs(this.vx) < 2) this.game.fx.dust(this.x, this.y, 3, -this.facing);
        if (this.state === 'run' && Math.random() < dt * 6) this.game.fx.dust(this.x - this.facing * 0.3, this.y, 1, -this.facing * 0.5);
      } else if (this.state !== 'roll' && this.state !== 'attack') {
        this.vx = damp(this.vx, 0, this.state === 'hitstun' ? 3 : 12, dt);
      } else if (this.state === 'attack' && !this.move.lunge) this.vx = damp(this.vx, 0, 12, dt);
    } else {
      if (this.state === 'hitstun' || this.state === 'dodge') {
        this.vx *= Math.exp(-0.7 * dt);
      } else if (canMove) {
        const target = ix * P.air;
        if (Math.abs(this.vx) > P.air * 1.05 && Math.sign(this.vx) === Math.sign(target || this.vx)) this.vx *= Math.exp(-1.2 * dt);
        else this.vx = damp(this.vx, target, 6, dt);
      }
    }

    // ---------------- gravity
    if (air && this.state !== 'ledge' && !(this.state === 'special' && this.noGrav)) {
      let gmul = this.state === 'hitstun' ? 0.72 : 1;
      if (this.state === 'dodge') gmul = 0.2;
      this.vy -= P.grav * gmul * dt;
      const maxFall = this.fastFall ? P.fall * 1.6 : P.fall;
      if (this.state !== 'hitstun' && this.vy < -maxFall) this.vy = this.fastFall ? -maxFall : damp(this.vy, -maxFall, 10, dt);
      if (this.fastFall && this.vy > -maxFall) this.vy = Math.min(this.vy, -maxFall * 0.9);
    }
    this.post(dt);
  }

  post(dt) {
    const prevY = this.y;
    // moving platform carry
    if (this.grounded && this.plat && this.plat.dx !== undefined) { this.x += this.plat.dx; this.y += this.plat.dy; }
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.collide(prevY + (this.grounded && this.plat ? this.plat.dy ?? 0 : 0));
    this.updateAnim(dt);
  }

  /* ------------------------------ collision ----------------------------- */
  collide(prevY) {
    const g = this.game;
    const wasGrounded = this.grounded;
    if (this.state === 'respawn') return;
    let landed = null;
    if (this.vy <= 0.01) {
      for (const p of g.plats) {
        if (p.thin && (this.dropT > 0 || (this.state === 'hitstun' && this.input.y < -0.5 && false))) continue;
        if (this.x < p.x1 - 0.15 || this.x > p.x2 + 0.15) continue;
        const top = p.y;
        if (prevY >= top - 0.06 && this.y <= top + 0.001) { landed = p; break; }
        if (wasGrounded && this.plat === p && Math.abs(this.y - top) < 0.35) { landed = p; break; }
      }
    }
    if (landed) {
      const impact = -this.vy;
      this.y = landed.y;
      if (!wasGrounded) this.onLand(impact);
      this.vy = 0; this.grounded = true; this.plat = landed;
    } else {
      if (wasGrounded) { this.grounded = false; this.plat = null; if (this.state === 'idle' || this.state === 'run') this.setState('air'); }
    }
    // solid main block sides / bottom
    const M = g.mainPlat;
    const hw = 0.42;
    if (this.x > M.x1 - hw && this.x < M.x2 + hw && this.y < M.y - 0.02 && this.y + 1.6 > M.bottom) {
      const dl = this.x - (M.x1 - hw), dr = (M.x2 + hw) - this.x, db = (this.y + 1.6) - M.bottom;
      const mn = Math.min(dl, dr, db);
      if (mn === db && this.vy > 0) { this.y = M.bottom - 1.6; this.vy = Math.min(0, this.vy); }
      else if (mn === dl) { this.x = M.x1 - hw; if (this.vx > 0) this.vx = this.state === 'hitstun' ? -this.vx * 0.5 : 0; }
      else { this.x = M.x2 + hw; if (this.vx < 0) this.vx = this.state === 'hitstun' ? -this.vx * 0.5 : 0; }
    }
    // ledge grab
    if (this.ledgeCd > 0) this.ledgeCd -= 1 / 60;
    if (!this.grounded && this.vy <= 3 && (this.state === 'air' || this.state === 'special') && !(this.ledgeCd > 0) && !this.isLedgeTaken) {
      for (const [ex, side] of [[M.x1, -1], [M.x2, 1]]) {
        const dx = (this.x - ex) * side;
        if (dx > 0.1 && dx < 0.95 && this.y < M.y - 0.4 && this.y > M.y - 1.9) {
          if (g.fighters.some((o) => o !== this && o.state === 'ledge' && o.ledgeX === ex)) continue;
          this.setState('ledge');
          this.facing = -side; this.ledgeX = ex; this.ledgeY = M.y;
          this.x = ex + side * 0.5; this.y = M.y - 1.45; this.vx = this.vy = 0;
          this.jumps = 1; this.specialUsed = false; this.fastFall = false; this.dodged = false;
          this.invuln = Math.max(this.invuln, 0.4);
          g.fx.spark(ex, M.y, 0xffffff, 6, 4);
          break;
        }
      }
    }
  }

  onLand(impact) {
    const g = this.game;
    this.jumps = 1; this.specialUsed = false; this.fastFall = false; this.dodged = false;
    this.rig.land(clamp(impact / 15, 0.3, 1.4));
    if (impact > 6) { g.fx.dust(this.x, this.y, impact > 14 ? 8 : 4); audio.sfxLand(); }
    if (this.state === 'aerial') { this.lagT = this.move.landLag; this.setState(this.lagT > 0 ? 'landlag' : 'idle'); }
    else if (this.state === 'hitstun') {
      if (impact > 14 && this.hitstun > 0.15) { this.vy = impact * 0.45; this.grounded = false; this.hitstun *= 0.6; g.fx.dust(this.x, this.y, 10); g.shake(0.15); return; }
      this.setState('landlag'); this.lagT = 0.15;
    } else if (this.state === 'air' || this.state === 'dodge') this.setState('idle');
    else if (this.state === 'special' && this.stateT > 0.15) { this.setState('landlag'); this.lagT = 0.15; }
  }

  /* ------------------------------ actions ------------------------------- */
  doJump() {
    const g = this.game, P = this.P;
    if (this.grounded) {
      this.vy = P.jump; this.grounded = false; this.plat = null;
      if (Math.abs(this.input.x) > 0.25) this.vx = this.input.x * P.air;
      this.setState('air'); this.anim = 'jump'; this.animT = 0;
      this.rig.stretch(1); g.fx.dust(this.x, this.y, 5); audio.sfxJump();
    } else if (this.jumps > 0) {
      this.jumps--;
      this.vy = P.djump; this.fastFall = false;
      if (Math.abs(this.input.x) > 0.25) { this.vx = this.input.x * P.air; this.facing = Math.sign(this.input.x); }
      this.setState('air'); this.anim = 'djump'; this.animT = 0;
      g.fx.jumpRing(this.x, this.y + 0.2, this.def.color);
      audio.sfxDJump();
    }
  }

  startAttack(ix, iy) {
    const air = !this.grounded;
    let name;
    if (air) {
      if (iy > 0.5) name = 'uair';
      else if (iy < -0.5) name = 'dair';
      else if (ix) { name = 'fair'; this.facing = Math.sign(ix); }
      else name = 'nair';
    } else {
      if (iy > 0.5) name = 'utilt';
      else if (iy < -0.5) name = 'dtilt';
      else if (Math.abs(ix) > 0.6) { name = 'ftilt'; this.facing = Math.sign(ix); }
      else name = 'jab1';
    }
    this.startMove(name);
  }

  startMove(name) {
    const m = this.moves[name];
    this.move = m; this.moveT = 0; this.hitVictims = new Set();
    this.setState(m.air ? 'aerial' : 'attack');
    this.anim = m.air ? 'air' : 'attack'; this.animT = 0;
    if (name === 'jab1') this.combo = 0; else this.combo++;
    audio.sfxSwing(m.heavy ? 1.4 : 0.8);
  }

  startShoot(ix) {
    if (this.shootCd > 0) { this.press('shoot'); this.buffer.shoot = Math.min(this.buffer.shoot, this.shootCd + 0.02); return; }
    if (ix) this.facing = Math.sign(ix);
    this.setState('shoot'); this.moveT = 0; this.shotFired = false;
    this.anim = 'shoot'; this.animT = 0; this.shotN++;
    this.shootCd = SHOOT[this.id].cd;
  }

  startDodge(ix, iy) {
    this.dodged = true;
    this.setState('dodge');
    const l = Math.hypot(ix, iy);
    if (l > 0.3) { this.vx = (ix / l) * 9; this.vy = (iy / l) * 9; } else { this.vx *= 0.3; this.vy = Math.max(this.vy, 0) * 0.3; }
    this.invuln = Math.max(this.invuln, 0.3);
    this.game.fx.ringBurst(this.x, this.y + 0.9, 0xbfe8ff, 2);
    audio.sfxShield();
  }
  startRoll(dir) {
    this.setState('roll'); this.rollDir = dir; this.facing = -dir;
    this.invuln = Math.max(this.invuln, 0.3);
    this.game.fx.dust(this.x, this.y, 4, -dir);
  }
  breakShield() {
    this.shieldHP = 0.3;
    this.setState('stun'); this.vy = 10; this.grounded = false;
    this.game.fx.explosion(this.x, this.y + 0.9, 1);
    audio.sfxShieldBreak();
    this.game.shake(0.3);
  }

  startSpecial() {
    if (this.specialUsed) return;
    this.specialUsed = true;
    const ix = this.input.x;
    if (Math.abs(ix) > 0.25) this.facing = Math.sign(ix);
    this.setState('special'); this.moveT = 0; this.hitVictims = new Set(); this.lastMultiHit = -1;
    this.anim = 'special'; this.animT = 0; this.noGrav = false;
    this.grounded = false; this.plat = null;
    const g = this.game;
    switch (this.id) {
      case 'penguin': this.vy = Math.max(this.vy, 4); audio.sfxJet(); break;
      case 'hamster': this.noGrav = true; this.vx = this.facing * 21; this.vy = 3.5; audio.sfxZap(); g.fx.ringBurst(this.x, this.y + 0.9, 0x7af6ff, 2.5); break;
      case 'duck': this.vy = 12.5; this.vx *= 0.5; audio.sfxSpin(); break;
      case 'capybara': this.vy = Math.max(this.vy, 2); this.vx *= 0.4; break;
    }
  }

  updateSpecial(dt) {
    const g = this.game, t = this.stateT, ix = Math.abs(this.input.x) > 0.25 ? this.input.x : 0;
    let end = 0.6;
    switch (this.id) {
      case 'penguin': {
        end = 0.75;
        if (t < 0.62) {
          this.vy = damp(this.vy, 15.5, 9, dt);
          this.vx = damp(this.vx, ix * 6.5, 5, dt);
          this.thrust = 1;
          for (const sx of [-0.2, 0.2]) g.fx.fire(this.x + sx - this.facing * 0.35, this.y + 0.3, -0.4, -this.vx * 0.2, -10, 1.1);
          // flame hitbox under the jetpack, multi-hit
          this.multiHit(0.12, { ox: -0.3, oy: -0.1, r: 0.8, dmg: 2, kb: 4, kbg: 0.4, ang: -60 });
        }
        break;
      }
      case 'hamster': {
        end = 0.42;
        if (t < 0.3) {
          this.vx = this.facing * 21 * (1 - t / 0.5); this.vy = 3 * (1 - t / 0.3);
          g.fx.electric(this.x, this.y);
          g.fx.trail(this.x - this.facing * 0.4, this.y + 0.9, 0x7af6ff, 0.9);
          this.singleHit({ ox: 0.3, oy: 0.9, r: 1.0, dmg: 9, kb: 6.5, kbg: 1.8, ang: 35 });
        } else { this.noGrav = false; this.vx *= Math.exp(-6 * dt); }
        break;
      }
      case 'duck': {
        end = 0.68;
        if (t < 0.55) {
          this.vx = damp(this.vx, ix * 6, 4, dt);
          if (t < 0.4) this.vy = Math.max(this.vy, 6 * (1 - t / 0.4));
          if (Math.random() < 0.6) { const a = rand(0, 6.28); g.fx.trail(this.x + Math.cos(a) * 1.4, this.y + 0.8 + Math.sin(a) * 0.3, 0xffffff, 0.5); }
          if (t < 0.45) this.multiHit(0.1, { ox: 0, oy: 0.9, r: 1.6, dmg: 2, kb: 3.5, kbg: 0.3, ang: 80 });
          else this.singleHit({ ox: 0, oy: 0.9, r: 1.7, dmg: 5, kb: 7, kbg: 1.8, ang: 60 }, 'fin');
        }
        break;
      }
      case 'capybara': {
        end = 0.6;
        if (t < 0.14) { this.vy *= Math.exp(-8 * dt); this.vx *= Math.exp(-6 * dt); }
        else if (!this.blasted) {
          this.blasted = true;
          this.vy = 17.5; this.vx = ix * 4;
          g.explode(this, this.x, this.y - 0.4, 2.0, { dmg: 10, kb: 6.5, kbg: 1.6 }, false);
          audio.sfxRocket();
        } else {
          this.vx = damp(this.vx, ix * 5, 4, dt);
          g.fx.smoke(this.x, this.y - 0.1, 0, 0, -1, 0.5);
        }
        break;
      }
    }
    if (t >= end) { this.blasted = false; this.noGrav = false; this.setState(this.grounded ? 'idle' : 'air'); }
  }

  /** helper: periodic multi-hit while special is active */
  multiHit(period, h) {
    const slot = Math.floor(this.stateT / period);
    if (slot !== this.lastMultiHit) { this.lastMultiHit = slot; this.hitVictims = new Set(); }
    this.activeHit = h;
  }
  singleHit(h, key = 'main') {
    if (this.hitKey !== key) { this.hitKey = key; this.hitVictims = new Set(); }
    this.activeHit = h;
  }

  /** Active hitboxes this frame (world space). */
  hitboxes() {
    const out = [];
    if (this.hitlag > 0 && !(this.state === 'attack' || this.state === 'aerial')) return out;
    if (this.state === 'attack' || this.state === 'aerial') {
      for (const h of this.move.hits) if (this.moveT >= h.t0 && this.moveT <= h.t1) out.push(h);
    } else if (this.state === 'special' && this.activeHit) {
      out.push(this.activeHit);
    }
    this.activeHit = null;
    return out.map((h) => ({ ...h, x: this.x + h.ox * this.facing, y: this.y + h.oy }));
  }

  /* -------------------------------- hits -------------------------------- */
  takeHit(attacker, h, dirX) {
    const g = this.game;
    if (this.invuln > 0 || this.dead || this.state === 'respawn') return false;
    if (this.state === 'shield') {
      this.shieldHP -= h.dmg * 0.045;
      this.vx = dirX * (2 + h.dmg * 0.3);
      g.fx.shieldHit(this.x, this.y + 0.9, this.def.color);
      audio.sfxShieldHit();
      this.hitlag = 0.05;
      if (this.shieldHP <= 0) this.breakShield();
      return 'shield';
    }
    this.damage = Math.min(999, this.damage + h.dmg);
    this.stats.taken += h.dmg;
    if (attacker) { attacker.stats.dealt += h.dmg; this.lastHitBy = attacker; this.lastHitT = g.time; }
    const w = this.P.weight;
    const v = (h.kb + this.damage * h.kbg * 0.1) / w;
    let ang = (h.ang * Math.PI) / 180;
    let vx = Math.cos(ang) * v * dirX, vy = Math.sin(ang) * v;
    if (this.grounded && vy < 0 && v > 10) vy = -vy * 0.8; // spikes on ground pop up
    this.vx = vx; this.vy = vy;
    if (vy > 0) { this.grounded = false; this.plat = null; }
    this.hitstun = v * 0.028 + 0.08;
    this.setState('hitstun');
    this.anim = v > 14 ? 'tumble' : 'hurt'; this.animT = 0;
    this.fastFall = false; this.specialUsed = false;
    this.jumps = Math.max(this.jumps, v > 14 ? 1 : this.jumps);
    const lag = 0.04 + h.dmg * 0.0055 + (v > 25 ? 0.08 : 0);
    this.hitlag = lag;
    if (attacker && (attacker.state === 'attack' || attacker.state === 'aerial' || attacker.state === 'special')) attacker.hitlag = lag;
    this.rig.flash(0.14);
    const power = clamp(v / 18, 0.3, 2.2);
    g.fx.hit(this.x - dirX * 0.2, this.y + 0.9, power, attacker ? new THREE.Color(attacker.def.color).getHex() : 0xffe066, dirX);
    audio.sfxHit(power);
    if (Math.random() < 0.6 || power > 1) audio.voice(this.def.voice.kind, this.def.voice.base);
    g.shake(clamp(power * 0.12, 0.03, 0.4));
    g.onHit(this, attacker, power);
    if (v > 26) g.slowmo(0.12, 0.35);
    return true;
  }

  die() {
    this.dead = true;
    this.stocks--;
    this.stats.falls++;
    this.respawnT = 1.4;
    this.rig.root.visible = false;
    this.rig.shadow.visible = false;
  }

  respawn() {
    this.dead = false;
    this.rig.root.visible = true;
    this.rig.shadow.visible = true;
    const sp = this.game.respawnPoint(this);
    this.reset(sp.x, sp.y);
    this.setState('respawn');
    this.invuln = 99;
    this.game.respawnPlatformOn(this, sp.x, sp.y);
    this.game.fx.respawnHalo(sp.x, sp.y, this.def.color);
  }

  /* ----------------------------- animation ------------------------------ */
  updateAnim(dt) {
    const r = this.rig;
    let anim = this.anim, p = 0;
    switch (this.state) {
      case 'idle': case 'landlag': anim = 'idle'; break;
      case 'run': anim = 'run'; break;
      case 'air': case 'dodge':
        if (this.anim === 'djump' && this.animT < 0.4) anim = 'djump';
        else anim = this.vy > 1 ? 'jump' : 'fall';
        break;
      case 'ledge': anim = 'jump'; break;
      case 'respawn': anim = 'idle'; break;
      case 'attack': anim = 'attack'; p = this.moveT / this.move.dur; break;
      case 'aerial': anim = 'air'; p = this.moveT / this.move.dur; break;
      case 'shoot': anim = 'shoot'; p = this.moveT / SHOOT[this.id].dur; break;
      case 'special': anim = 'special'; p = this.stateT / 0.6; break;
      case 'shield': anim = 'shield'; break;
      case 'roll': anim = 'run'; break;
      case 'hitstun': anim = this.anim === 'tumble' ? 'tumble' : 'hurt'; break;
      case 'stun': anim = 'hurt'; break;
    }
    if (this.victory && this.grounded && (this.state === 'idle' || this.state === 'run' || this.state === 'landlag')) anim = 'victory';
    if (anim !== this.anim) { this.anim = anim; if (anim !== 'djump') this.animT = 0; }
    this.animP = p;
    r.root.position.set(this.x, this.y, 0);
    if (this.state === 'ledge') r.root.position.y += 0.3;
    r.update(dt, {
      facing: this.facing, anim, animT: this.animT, animP: p, vx: this.vx, vy: this.vy, grounded: this.grounded,
      move: this.move?.name, combo: this.state === 'shoot' ? this.shotN : this.combo, thrust: this.thrust,
      shield: this.state === 'shield', shieldHP: this.shieldHP, invuln: this.invuln > 0 && this.state !== 'respawn' && this.invuln < 50 || this.state === 'respawn',
      reload: this.id === 'capybara' ? this.shootCd - 0.6 : 0,
    });
    if (this.state === 'dodge' || this.state === 'roll') {
      r.root.visible = Math.floor(this.stateT * 30) % 2 === 0;
    } else if (!this.dead) r.root.visible = true;
    // shadow on the surface below
    const below = this.game.surfaceBelow(this.x, this.y);
    if (below !== null) {
      const h = this.y - below;
      r.shadow.visible = !this.dead;
      r.shadow.position.set(this.x, below + 0.02, 0.1);
      const s = clamp(1 - h / 8, 0.25, 1);
      r.shadow.scale.setScalar(s);
      r.shadow.material.opacity = 0.35 * s;
    } else r.shadow.visible = false;
  }

  dispose() {
    this.game.scene.remove(this.rig.root);
    this.game.scene.remove(this.rig.shadow);
    this.rig.dispose();
  }
}

/* ------------------------------ projectiles -------------------------------- */
function fishMesh() {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0x9aa4b4, flatShading: true, metalness: 0.3, roughness: 0.5 });
  const b = new THREE.Mesh(blob(0.42, 0.2, 0.15, 1, 0.08, 3), m); g.add(b);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.28, 4), m); tail.rotation.z = Math.PI / 2; tail.position.x = -0.48; tail.scale.z = 0.3; g.add(tail);
  const e = new THREE.Mesh(blob(0.06, 0.06, 0.03, 0), new THREE.MeshBasicMaterial({ color: 0xffffff })); e.position.set(0.26, 0.05, 0.12); g.add(e);
  const pu = new THREE.Mesh(blob(0.03, 0.03, 0.02, 0), new THREE.MeshBasicMaterial({ color: 0x000000 })); pu.position.set(0.28, 0.05, 0.15); g.add(pu);
  return g;
}
function laserMesh() {
  const g = new THREE.Group();
  const c = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.4, 6), glowMat(0xffffff, 1)); c.rotation.z = Math.PI / 2; g.add(c);
  const o = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 1.6, 6), glowMat(0x22d3ee, 0.7)); o.rotation.z = Math.PI / 2; g.add(o);
  return g;
}
function rockMesh() {
  return new THREE.Mesh(blob(0.32, 0.28, 0.3, 0, 0.25, 7), new THREE.MeshStandardMaterial({ color: 0x8c8a90, flatShading: true }));
}
function rocketMesh() {
  const g = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({ color: 0xb59a4a, flatShading: true, metalness: 0.4 });
  const h = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.55, 6), gold); h.rotation.z = -Math.PI / 2; h.position.x = 0.3; g.add(h);
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.5, 6), new THREE.MeshStandardMaterial({ color: 0x5a5a4a, flatShading: true })); b.rotation.z = Math.PI / 2; b.position.x = -0.15; g.add(b);
  for (let i = 0; i < 3; i++) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.3, 0.03), gold); f.position.x = -0.35; f.rotation.x = (i / 3) * Math.PI * 2; g.add(f); }
  return g;
}

export class Projectile {
  constructor(game, owner, kind, x, y, dir) {
    this.game = game; this.owner = owner; this.kind = kind; this.dir = dir;
    this.x = x; this.y = y; this.t = 0; this.dead = false;
    const K = {
      fish: { vx: 15, vy: 2.5, g: 7, life: 1.4, r: 0.5, dmg: 7, kb: 5, kbg: 1.15, ang: 30, mk: fishMesh },
      laser: { vx: 32, vy: 0, g: 0, life: 0.6, r: 0.38, dmg: 3, kb: 2, kbg: 0.3, ang: 15, mk: laserMesh },
      rock: { vx: 12.5, vy: 7, g: 24, life: 2, r: 0.42, dmg: 8, kb: 5, kbg: 1.35, ang: 50, mk: rockMesh },
      rocket: { vx: 5, vy: 0, g: 0, life: 2.2, r: 0.5, dmg: 12, kb: 6.5, kbg: 1.9, ang: 40, mk: rocketMesh },
    }[kind];
    this.k = K;
    this.vx = K.vx * dir; this.vy = K.vy;
    this.mesh = K.mk();
    this.mesh.position.set(x, y, 0);
    if (dir < 0) this.mesh.rotation.y = Math.PI;
    game.scene.add(this.mesh);
  }
  update(dt) {
    const g = this.game, k = this.k;
    this.t += dt;
    if (this.kind === 'rocket') { this.vx = this.dir * Math.min(24, 5 + this.t * 40); g.fx.smoke(this.x - this.dir * 0.5, this.y, 0, -this.dir * 2, 0.5, 0.45); g.fx.fire(this.x - this.dir * 0.55, this.y, 0, -this.dir * 6, 0, 0.6); }
    if (this.kind === 'fish') { g.fx.fire(this.x - this.dir * 0.5, this.y, 0, -this.dir * 3, 0.5, 0.8); this.mesh.rotation.z = Math.sin(this.t * 25) * 0.25; }
    if (this.kind === 'rock') { this.mesh.rotation.x += dt * 10; this.mesh.rotation.z -= dt * 8 * this.dir; }
    if (this.kind === 'laser' && Math.random() < 0.5) g.fx.trail(this.x - this.dir * 0.5, this.y, 0x22d3ee, 0.4);
    this.vy -= k.g * dt;
    this.x += this.vx * dt; this.y += this.vy * dt;
    this.mesh.position.set(this.x, this.y, 0.1);
    if (this.kind === 'rock' || this.kind === 'fish') this.mesh.rotation.z += 0; // keep
    if (this.t > k.life) return this.kill(true);
    // stage collision
    const M = g.mainPlat;
    if (this.x > M.x1 && this.x < M.x2 && this.y < M.y + 0.1 && this.y > M.bottom) return this.kill(true);
    // hit fighters
    for (const f of g.fighters) {
      if (f === this.owner || f.dead || f.state === 'respawn') continue;
      const dx = f.x - this.x, dy = f.cy - this.y;
      if (dx * dx + dy * dy < (k.r + 0.7) ** 2) {
        if (f.invuln > 0) continue;
        if (this.kind === 'rocket') { g.explode(this.owner, this.x, this.y, 1.9, k, true); return this.kill(false); }
        const res = f.takeHit(this.owner, k, this.dir);
        if (res) { return this.kill(true); }
      }
    }
  }
  kill(effect) {
    if (this.dead) return;
    this.dead = true;
    const g = this.game;
    if (effect) {
      if (this.kind === 'rocket') g.explode(this.owner, this.x, this.y, 1.9, this.k, true);
      else if (this.kind === 'laser') g.fx.spark(this.x, this.y, 0x7af6ff, 5, 5);
      else if (this.kind === 'rock') g.fx.shards.spawn(this.x, this.y, 0x8c8a90, 5, 0.7);
      else { g.fx.spark(this.x, this.y, 0xffa040, 8, 6); g.fx.smoke(this.x, this.y); }
    }
    g.scene.remove(this.mesh);
  }
}
