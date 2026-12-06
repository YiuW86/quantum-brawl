import { rand } from './util.js';

const LV = {
  0: { react: 0.6, aggro: 0, shield: 0, shoot: 0, accuracy: 0.3, dummy: true },
  1: { react: 0.32, aggro: 0.45, shield: 0.08, shoot: 0.25, accuracy: 0.6 },
  2: { react: 0.18, aggro: 0.7, shield: 0.3, shoot: 0.35, accuracy: 0.8 },
  3: { react: 0.08, aggro: 0.92, shield: 0.55, shoot: 0.45, accuracy: 0.95 },
};

export class Bot {
  constructor(f, level = 2) {
    this.f = f;
    this.L = LV[level] ?? LV[2];
    this.t = rand(0, 0.3);
    this.hold = { x: 0, y: 0, shield: false };
    this.shieldT = 0;
    this.wander = rand(-3, 3);
    this.wanderT = 0;
  }

  think(dt) {
    const f = this.f, g = f.game, I = f.input, L = this.L;
    I.x = this.hold.x; I.y = this.hold.y; I.shield = this.hold.shield;
    if (this.shieldT > 0) { this.shieldT -= dt; if (this.shieldT <= 0) this.hold.shield = false; }
    if (f.dead) return;
    if (f.state === 'respawn') { if (f.stateT > rand(0.5, 1.2)) { I.x = -Math.sign(f.x) || 1; } return; }
    const M = g.mainPlat;
    const offStage = f.x < M.x1 - 0.2 || f.x > M.x2 + 0.2 || (f.y < M.y - 0.3 && !f.grounded);

    // ---- recovery: always responsive (bots should not suicide)
    if (offStage && f.state !== 'ledge') {
      const toward = f.x < 0 ? 1 : -1;
      this.hold.x = toward; this.hold.y = 0; this.hold.shield = false;
      I.x = toward; I.shield = false;
      const edgeX = toward > 0 ? M.x1 : M.x2;
      const distX = Math.abs(f.x - edgeX);
      if (f.state === 'air' || f.state === 'hitstun') {
        if (f.vy < 1 && f.y < M.y + 1.5) {
          if (f.jumps > 0) I.jump = true;
          else if (!f.specialUsed && f.state === 'air') {
            if (f.id === 'hamster') { if (f.y > M.y - 2.2 || distX > 3) { I.y = 0.3; I.special = true; } }
            else I.special = true;
          }
        }
      }
      return;
    }
    if (f.state === 'ledge') { if (f.stateT > rand(0.25, 0.8)) { I.x = f.facing; if (Math.random() < 0.4) I.jump = true; } return; }

    this.t -= dt;
    if (this.t > 0) return;
    this.t = L.react * rand(0.7, 1.4);

    // ---- pick target
    let tgt = null, best = 1e9;
    for (const o of g.fighters) {
      if (o === f || o.dead || o.state === 'respawn') continue;
      const d = Math.abs(o.x - f.x) + Math.abs(o.y - f.y) * 1.5 + (o.isBot ? 2 : 0);
      if (d < best) { best = d; tgt = o; }
    }
    this.hold.y = 0;
    if (!tgt) { this.hold.x = 0; return; }
    const dx = tgt.x - f.x, dy = tgt.cy - f.cy, adx = Math.abs(dx), dir = Math.sign(dx) || 1;
    const air = !f.grounded;

    if (L.dummy) { this.hold.x = Math.random() < 0.3 ? (Math.random() < 0.5 ? -1 : 1) * 0.6 : 0; if (Math.abs(f.x) > 5) this.hold.x = -Math.sign(f.x) * 0.6; if (Math.random() < 0.08) I.jump = true; return; }
    // ---- defend
    const threat = (tgt.state === 'attack' || tgt.state === 'aerial' || tgt.state === 'special') && adx < 2.6 && Math.abs(dy) < 2;
    if (threat && Math.random() < L.shield && !air) {
      this.hold.shield = true; this.hold.x = 0; this.shieldT = rand(0.25, 0.5);
      if (Math.random() < 0.3) { this.hold.x = -dir; }
      return;
    }
    if (this.hold.shield) return;

    // ---- target offstage: edge guard with projectiles
    const tOff = tgt.x < M.x1 || tgt.x > M.x2;
    if (tOff) {
      const edge = tgt.x < 0 ? M.x1 + 1.2 : M.x2 - 1.2;
      this.hold.x = Math.abs(f.x - edge) > 0.8 ? Math.sign(edge - f.x) : 0;
      if (Math.abs(dy) < 2.5 && Math.random() < L.shoot * 1.5) { I.x = dir * 0.1; I.shoot = true; f.facing = dir; }
      return;
    }

    const range = f.id === 'duck' ? 2.2 : 1.6;
    // ---- attack if close
    if (adx < range && Math.abs(dy) < 1.4 && Math.random() < L.aggro) {
      I.x = dir * 0.3; f.facing = air ? f.facing : dir;
      if (air) {
        if (dy < -0.6 && f.x > M.x1 + 1 && f.x < M.x2 - 1) I.y = -1;
        else if (dy > 0.6) I.y = 1;
        else if (Math.sign(dx) === f.facing) I.x = dir;
      } else {
        const r = Math.random();
        if (dy > 0.7) I.y = 1;
        else if (r < 0.35) I.x = dir; // ftilt (strong)
        else if (r < 0.5) I.y = -1;
        else I.x = 0;
      }
      I.punch = true;
      if (Math.random() < 0.15 && !air) I.special = true;
      this.hold.x = 0;
      return;
    }
    if (adx < range * 1.6 && dy > 1.2 && dy < 4 && !air) { I.jump = true; this.hold.x = dir * 0.5; return; }
    if (adx < 1.5 && dy > 1.0 && air) { I.y = 1; I.punch = true; return; }

    // ---- ranged
    if (Math.abs(dy) < 1.0 && adx > 3.5 && adx < 14 && Math.random() < L.shoot) {
      this.hold.x = 0; I.x = dir * 0.2; f.facing = dir; I.shoot = true;
      if (f.id === 'hamster') this.t *= 0.5;
      return;
    }

    // ---- approach, keeping away from the edges
    let want = dir;
    const nx = f.x + want * 1.2;
    if ((nx < M.x1 + 0.6 || nx > M.x2 - 0.6) && !g.platAt(nx, f.y)) want = 0;
    if (Math.random() > L.accuracy) want = Math.random() < 0.5 ? -dir : 0;
    this.hold.x = want;
    // chase vertically
    if (dy > 2.0 && Math.random() < 0.5) I.jump = true;
    if (dy < -2 && f.grounded && f.plat?.thin && Math.random() < 0.5) I.downTap = true;
    if (!air && Math.random() < 0.04) I.jump = true;
  }
}
