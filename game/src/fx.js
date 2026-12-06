import * as THREE from 'three';
import { rand, glowTexture, starTexture, ringTexture, blob } from './util.js';

const VS = `
attribute float size; attribute float alpha; attribute vec3 color;
varying float vA; varying vec3 vC;
uniform float scale;
void main(){
  vA = alpha; vC = color;
  vec4 mv = modelViewMatrix * vec4(position,1.0);
  gl_PointSize = size * scale / -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const FS = `
uniform sampler2D map; varying float vA; varying vec3 vC;
void main(){
  vec4 t = texture2D(map, gl_PointCoord);
  gl_FragColor = vec4(vC * t.rgb, t.a * vA);
  if (gl_FragColor.a < 0.01) discard;
}`;

class PointSystem {
  constructor(scene, max, additive, tex) {
    this.max = max;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, scale: { value: 400 } },
      vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 10 : 9;
    scene.add(this.points);
    this.geo = g;
    this.p = [];
    for (let i = 0; i < max; i++) this.p.push({ on: false });
    this.cursor = 0;
  }
  spawn(o) {
    let p = null;
    for (let k = 0; k < this.max; k++) {
      const i = (this.cursor + k) % this.max;
      if (!this.p[i].on) { p = this.p[i]; this.cursor = i + 1; break; }
    }
    if (!p) { p = this.p[this.cursor % this.max]; this.cursor++; }
    p.on = true;
    p.x = o.x; p.y = o.y; p.z = o.z ?? 0;
    p.vx = o.vx ?? 0; p.vy = o.vy ?? 0; p.vz = o.vz ?? 0;
    p.life = p.max = o.life ?? 0.5;
    p.s0 = o.size ?? 1; p.s1 = o.size1 ?? p.s0 * 0.2;
    p.c0 = new THREE.Color(o.color ?? 0xffffff); p.c1 = new THREE.Color(o.color1 ?? o.color ?? 0xffffff);
    p.a0 = o.alpha ?? 1;
    p.drag = o.drag ?? 0; p.grav = o.grav ?? 0;
    return p;
  }
  update(dt) {
    const c = new THREE.Color();
    let n = 0;
    for (let i = 0; i < this.max; i++) {
      const p = this.p[i];
      if (!p.on) { this.alpha[i] = 0; this.size[i] = 0; continue; }
      p.life -= dt;
      if (p.life <= 0) { p.on = false; this.alpha[i] = 0; this.size[i] = 0; continue; }
      n++;
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vy *= k; p.vz *= k;
      p.vy -= p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const t = 1 - p.life / p.max;
      this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
      c.copy(p.c0).lerp(p.c1, t);
      this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b;
      this.size[i] = p.s0 + (p.s1 - p.s0) * t;
      this.alpha[i] = p.a0 * (t < 0.1 ? t / 0.1 : 1 - (t - 0.1) / 0.9);
    }
    const a = this.geo.attributes;
    a.position.needsUpdate = a.color.needsUpdate = a.size.needsUpdate = a.alpha.needsUpdate = true;
    return n;
  }
  clear() { for (const p of this.p) p.on = false; }
}

/** Camera-facing quads that scale+fade (rings, stars, flashes). */
class SpritePool {
  constructor(scene, n, tex) {
    this.items = [];
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      s.visible = false; s.renderOrder = 11;
      scene.add(s);
      this.items.push({ s, life: 0 });
    }
    this.i = 0;
  }
  spawn(x, y, z, color, s0, s1, life, rot = 0, alpha = 1) {
    const it = this.items[this.i++ % this.items.length];
    it.s.visible = true; it.s.position.set(x, y, z);
    it.s.material.color.set(color); it.s.material.rotation = rot;
    it.s0 = s0; it.s1 = s1; it.life = it.max = life; it.a = alpha;
    it.s.scale.setScalar(s0);
    return it;
  }
  update(dt) {
    for (const it of this.items) {
      if (it.life <= 0) continue;
      it.life -= dt;
      if (it.life <= 0) { it.s.visible = false; continue; }
      const t = 1 - it.life / it.max;
      const e = 1 - Math.pow(1 - t, 3);
      it.s.scale.setScalar(it.s0 + (it.s1 - it.s0) * e);
      it.s.material.opacity = it.a * (1 - t);
    }
  }
  clear() { for (const it of this.items) { it.life = 0; it.s.visible = false; } }
}

class Shards {
  constructor(scene, n) {
    this.n = n;
    this.mesh = new THREE.InstancedMesh(blob(0.12, 0.1, 0.1, 0, 0.3), new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.8 }), n);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.p = Array.from({ length: n }, () => ({ life: 0 }));
    this.i = 0;
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3();
    const c = new THREE.Color(0xffffff);
    for (let k = 0; k < n; k++) { this.mesh.setColorAt(k, c); this.m.makeScale(0, 0, 0); this.mesh.setMatrixAt(k, this.m); }
  }
  spawn(x, y, color, n = 6, power = 1) {
    const c = new THREE.Color(color);
    for (let k = 0; k < n; k++) {
      const i = this.i++ % this.n, p = this.p[i];
      p.x = x; p.y = y; p.z = rand(-0.3, 0.6);
      const a = rand(0, Math.PI * 2), sp = rand(3, 9) * power;
      p.vx = Math.cos(a) * sp; p.vy = Math.abs(Math.sin(a)) * sp + 3; p.vz = rand(-2, 4);
      p.rx = rand(0, 6); p.ry = rand(0, 6); p.w = rand(-12, 12);
      p.life = p.max = rand(0.6, 1.1); p.sc = rand(0.6, 1.6) * Math.min(1.6, 0.7 + power * 0.4);
      this.mesh.setColorAt(i, c);
    }
    this.mesh.instanceColor.needsUpdate = true;
  }
  update(dt) {
    const { m, q, e, v, s } = this;
    for (let i = 0; i < this.n; i++) {
      const p = this.p[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      p.vy -= 28 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.rx += p.w * dt; p.ry += p.w * dt * 0.7;
      const sc = p.life > 0 ? p.sc * Math.min(1, p.life / p.max * 3) : 0;
      e.set(p.rx, p.ry, 0); q.setFromEuler(e); v.set(p.x, p.y, p.z); s.setScalar(sc);
      m.compose(v, q, s);
      this.mesh.setMatrixAt(i, m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  clear() { for (const p of this.p) p.life = 0.0001; }
}

export class FX {
  constructor(scene) {
    this.scene = scene;
    this.add = new PointSystem(scene, 900, true, glowTexture());
    this.norm = new PointSystem(scene, 500, false, glowTexture());
    this.rings = new SpritePool(scene, 16, ringTexture());
    this.stars = new SpritePool(scene, 16, starTexture());
    this.flashes = new SpritePool(scene, 16, glowTexture());
    this.shards = new Shards(scene, 80);
    // KO beams
    this.beams = [];
    for (let i = 0; i < 4; i++) {
      const g = new THREE.CylinderGeometry(0.2, 2.2, 30, 12, 1, true);
      g.translate(0, 15, 0);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.visible = false; scene.add(m);
      this.beams.push({ m, life: 0 });
    }
    this.lowQ = false;
  }
  setScale(h, fov) {
    const s = h / (2 * Math.tan((fov * Math.PI) / 360));
    this.add.mat.uniforms.scale.value = s;
    this.norm.mat.uniforms.scale.value = s;
  }
  update(dt) {
    this.add.update(dt); this.norm.update(dt);
    this.rings.update(dt); this.stars.update(dt); this.flashes.update(dt);
    this.shards.update(dt);
    for (const b of this.beams) {
      if (b.life <= 0) continue;
      b.life -= dt;
      const t = 1 - b.life / b.max;
      b.m.visible = b.life > 0;
      b.m.material.opacity = (1 - t) * 0.9;
      b.m.scale.set(1 + t * 2.5, 1, 1 + t * 2.5);
    }
  }
  clear() {
    this.add.clear(); this.norm.clear(); this.rings.clear(); this.stars.clear(); this.flashes.clear(); this.shards.clear();
    for (const b of this.beams) { b.life = 0; b.m.visible = false; }
  }

  /* ------------------------------ presets ------------------------------ */
  hit(x, y, power, color = 0xffe066, dirX = 1) {
    const n = Math.round(8 + power * 10);
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(4, 14) * (0.6 + power * 0.5);
      this.add.spawn({ x, y, z: 0.6, vx: Math.cos(a) * sp + dirX * 4, vy: Math.sin(a) * sp, life: rand(0.15, 0.35), size: rand(0.25, 0.5), size1: 0.02, color: 0xffffff, color1: color, drag: 6 });
    }
    this.stars.spawn(x, y, 0.8, color, 0.4, 1.6 + power * 1.4, 0.18 + power * 0.05, rand(0, 3));
    this.flashes.spawn(x, y, 0.7, 0xffffff, 1, 2 + power * 2, 0.12);
    this.rings.spawn(x, y, 0.5, color, 0.3, 2 + power * 2.5, 0.3);
    if (power > 1.1) { this.shards.spawn(x, y, 0xdddde8, Math.round(power * 3), power * 0.6); this.rings.spawn(x, y, 0.5, 0xffffff, 0.5, 4 + power * 2, 0.4, 0, 0.7); }
  }
  shieldHit(x, y, color) {
    this.rings.spawn(x, y, 0.6, color, 0.5, 2.2, 0.25);
    for (let i = 0; i < 8; i++) { const a = rand(0, 6.28); this.add.spawn({ x, y, z: 0.6, vx: Math.cos(a) * 6, vy: Math.sin(a) * 6, life: 0.25, size: 0.3, color, drag: 5 }); }
  }
  dust(x, y, n = 6, dir = 0, color = 0xd8d0e0) {
    for (let i = 0; i < n; i++) {
      this.norm.spawn({ x: x + rand(-0.3, 0.3), y: y + 0.1, z: rand(-0.3, 0.5), vx: (dir || rand(-1, 1)) * rand(1.5, 4), vy: rand(0.5, 2), life: rand(0.35, 0.6), size: rand(0.5, 0.9), size1: 1.4, color, alpha: 0.55, drag: 4 });
    }
  }
  ringBurst(x, y, color = 0xffffff, size = 2.2) { this.rings.spawn(x, y, 0.3, color, 0.3, size, 0.3); }
  jumpRing(x, y, color) {
    this.rings.spawn(x, y, 0.3, color, 0.4, 2.0, 0.28, 0, 0.8);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; this.add.spawn({ x, y, z: 0.4, vx: Math.cos(a) * 4, vy: Math.sin(a) * 1.5 - 1, life: 0.3, size: 0.25, color, drag: 6 }); }
  }
  muzzle(x, y, z, dirX, color) {
    this.flashes.spawn(x, y, z + 0.2, color, 0.5, 1.4, 0.1);
    for (let i = 0; i < 5; i++) this.add.spawn({ x, y, z, vx: dirX * rand(3, 8), vy: rand(-2, 2), life: 0.15, size: 0.3, color, drag: 8 });
  }
  fire(x, y, z, vx, vy, scale = 1) {
    this.add.spawn({ x: x + rand(-0.08, 0.08), y, z, vx: vx + rand(-0.6, 0.6), vy: vy + rand(-0.5, 0.5), life: rand(0.18, 0.32), size: rand(0.45, 0.7) * scale, size1: 0.1, color: 0xfff0a0, color1: 0xff3a10, drag: 3 });
  }
  smoke(x, y, z = 0, vx = 0, vy = 0.8, size = 0.7, color = 0x8a8a98) {
    this.norm.spawn({ x, y, z, vx: vx + rand(-0.4, 0.4), vy: vy + rand(-0.3, 0.3), life: rand(0.5, 0.9), size: size * rand(0.7, 1.1), size1: size * 2.2, color, alpha: 0.45, drag: 2 });
  }
  spark(x, y, color, n = 4, sp = 6) {
    for (let i = 0; i < n; i++) { const a = rand(0, 6.28); this.add.spawn({ x, y, z: 0.4, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.1, 0.25), size: rand(0.15, 0.3), color, drag: 5 }); }
  }
  explosion(x, y, r = 2) {
    this.flashes.spawn(x, y, 0.5, 0xfff2c0, 1, r * 3.2, 0.22);
    this.rings.spawn(x, y, 0.5, 0xffa040, 0.5, r * 3, 0.35);
    this.rings.spawn(x, y, 0.4, 0xffffff, 0.3, r * 2, 0.2);
    for (let i = 0; i < 34; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(2, 11) * r * 0.5;
      this.add.spawn({ x, y, z: rand(-0.3, 0.6), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp + 1, life: rand(0.25, 0.6), size: rand(0.6, 1.3) * r * 0.5, size1: 0.1, color: 0xfff0a0, color1: 0xff3010, drag: 4 });
    }
    for (let i = 0; i < 14; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(1, 4) * r * 0.5;
      this.norm.spawn({ x, y, z: rand(-0.5, 0.2), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp + 1.5, life: rand(0.7, 1.3), size: r * 0.9, size1: r * 2, color: 0x504850, alpha: 0.6, drag: 2 });
    }
    this.shards.spawn(x, y, 0x5a5048, 6, 1.2);
  }
  electric(x, y, color = 0x7af6ff) {
    for (let i = 0; i < 3; i++) this.add.spawn({ x: x + rand(-0.4, 0.4), y: y + rand(-0.2, 1.2), z: 0.5, vx: rand(-3, 3), vy: rand(-3, 3), life: 0.15, size: rand(0.2, 0.45), color, drag: 2 });
  }
  koBlast(x, y, angle, color) {
    const b = this.beams.find((q) => q.life <= 0) ?? this.beams[0];
    b.m.visible = true; b.life = b.max = 1.1;
    b.m.position.set(x, y, 0);
    b.m.rotation.set(0, 0, angle);
    b.m.material.color.set(color);
    this.flashes.spawn(x, y, 0, 0xffffff, 3, 14, 0.4);
    this.rings.spawn(x, y, 0, color, 2, 16, 0.6);
    for (let i = 0; i < 50; i++) {
      const a = angle + Math.PI / 2 + rand(-0.6, 0.6), sp = rand(8, 26);
      this.add.spawn({ x, y, z: rand(-1, 1), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.4, 1.0), size: rand(0.4, 1.2), size1: 0.05, color: 0xffffff, color1: color, drag: 2.5 });
    }
  }
  respawnHalo(x, y, color) {
    this.rings.spawn(x, y, 0.2, color, 3, 0.5, 0.5, 0, 0.9);
    for (let i = 0; i < 20; i++) { const a = rand(0, 6.28); this.add.spawn({ x: x + Math.cos(a) * 1.5, y: y + rand(-0.2, 2), z: Math.sin(a) * 1.5, vx: 0, vy: rand(1, 4), life: rand(0.4, 0.9), size: rand(0.2, 0.4), color, drag: 1 }); }
  }
  trail(x, y, color, size = 0.5) {
    this.add.spawn({ x: x + rand(-0.15, 0.15), y: y + rand(-0.15, 0.15), z: 0.3, life: 0.35, size, size1: 0.05, color, alpha: 0.7 });
  }
}
