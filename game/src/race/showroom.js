import * as THREE from 'three';
import { buildBike, poseRider } from './bike.js';
import { RIDERS } from './racers.js';
import { glowMat, damp } from '../util.js';

/* The neon garage behind the Derp Racing menus. */
export class Showroom {
  constructor(quality = 'high') {
    const sc = (this.scene = new THREE.Scene());
    sc.background = new THREE.Color(0x120c30);
    sc.fog = new THREE.Fog(0x1a1240, 30, 320);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1500);
    sc.add(new THREE.HemisphereLight(0x9fb8ff, 0x3a2050, 1.5));
    const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(4, 12, 8); sc.add(key);
    const rim = new THREE.DirectionalLight(0xff4fd8, 2); rim.position.set(-6, 3, -6); sc.add(rim);
    const rim2 = new THREE.DirectionalLight(0x4fe8ff, 2); rim2.position.set(6, 3, -6); sc.add(rim2);
    // sky
    const c = document.createElement('canvas'); c.width = 4; c.height = 256; const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#0a0828'); gr.addColorStop(0.5, '#2a1a6e'); gr.addColorStop(0.75, '#a8347e'); gr.addColorStop(1, '#ff8a5c');
    g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
    const st = new THREE.CanvasTexture(c); st.colorSpace = THREE.SRGBColorSpace;
    const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 12), new THREE.MeshBasicMaterial({ map: st, side: THREE.BackSide, fog: false }));
    sky.position.y = -200; sc.add(sky);
    const moon = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 16), new THREE.MeshBasicMaterial({ color: 0xff9ac8, fog: false })); moon.position.set(-200, 160, -600); sc.add(moon);
    // floor
    const floor = new THREE.Mesh(new THREE.CircleGeometry(80, 64), new THREE.MeshStandardMaterial({ color: 0x1a1736, roughness: 0.35, metalness: 0.5 }));
    floor.rotation.x = -Math.PI / 2; sc.add(floor);
    const grid = new THREE.PolarGridHelper(16, 16, 8, 64, 0x4fe8ff, 0x3a2f80); grid.position.y = 0.01; sc.add(grid);
    for (const [r, col] of [[3.4, 0xff4fd8], [6, 0x4fe8ff]]) { const ring = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.12, 64), glowMat(col, 0.9)); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; sc.add(ring); }
    // skyline
    const wc = document.createElement('canvas'); wc.width = 64; wc.height = 128; const w = wc.getContext('2d');
    w.fillStyle = '#141230'; w.fillRect(0, 0, 64, 128);
    for (let y = 4; y < 128; y += 8) for (let x = 4; x < 64; x += 8) if (Math.random() < 0.45) { w.fillStyle = Math.random() < 0.7 ? '#ffd9a0' : Math.random() < 0.5 ? '#4fe8ff' : '#ff4fd8'; w.fillRect(x, y, 4, 4); }
    const wt = new THREE.CanvasTexture(wc); wt.colorSpace = THREE.SRGBColorSpace;
    const bm = new THREE.MeshStandardMaterial({ map: wt, emissiveMap: wt, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.7 });
    const bg = new THREE.BoxGeometry(1, 1, 1); bg.translate(0, 0.5, 0);
    const n = quality === 'low' ? 90 : 160, inst = new THREE.InstancedMesh(bg, bm, n), m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, d = 70 + Math.random() * 180, wd = 8 + Math.random() * 14, h = 20 + Math.random() * Math.random() * 110;
      m.compose(new THREE.Vector3(Math.cos(a) * d, -5, Math.sin(a) * d - 40), new THREE.Quaternion(), new THREE.Vector3(wd, h, wd)); inst.setMatrixAt(i, m);
    }
    sc.add(inst);
    this.bikes = {};
    this.mode = 'menu'; this.t = 0; this.sel = 'penguin'; this.spin = 0;
    this.camPos = new THREE.Vector3(0, 3, 10); this.look = new THREE.Vector3(0, 1, 0);
  }
  bike(id, paintIdx = 0) {
    const key = id;
    let b = this.bikes[key];
    if (b && b.paintIdx !== paintIdx) { this.scene.remove(b.root); b.dispose(); b = null; }
    if (!b) { b = buildBike(id, RIDERS[id].paints[paintIdx]); b.paintIdx = paintIdx; this.scene.add(b.root); this.bikes[key] = b; }
    return b;
  }
  setMode(mode, sel, paints = {}) {
    this.mode = mode; this.sel = sel ?? this.sel;
    const order = ['penguin', 'hamster', 'duck', 'capybara'];
    order.forEach((id, i) => {
      const b = this.bike(id, paints[id] ?? 0);
      b.root.visible = mode !== 'select' || id === this.sel;
      if (mode === 'select') { b.root.position.set(0, 0, 0); }
      else { const k = (i - 1.5) * 2.7; b.root.position.set(k * 0.85, 0, k * 0.53); b.root.rotation.set(0, -0.15, 0); }
    });
    if (mode === 'select') this.spin = 0.8;
  }
  resize(w, h) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.aspect = w / h; }
  update(dt) {
    this.t += dt;
    const a = this.aspect ?? 2;
    if (this.mode === 'select') {
      const b = this.bikes[this.sel];
      if (b) { this.spin = damp(this.spin, 0, 3, dt); b.root.rotation.y = -0.75 + Math.sin(this.t * 0.4) * 0.5 + this.spin * Math.PI * 2; }
      const lx = a > 1.9 ? 0.9 : a > 1.6 ? 0.6 : 0.2;
      this.camPos.set(lx - 1.6, 2.1, 5.4); this.look.set(lx, 1.0, 0);
    } else {
      this.camPos.set(-4 + Math.sin(this.t * 0.15) * 0.8, 2.6, 7.5); this.look.set(1.8, 1.1, -0.5);
    }
    const k = 1 - Math.exp(-3 * dt);
    this.camera.position.lerp(this.camPos, k);
    this._l = this._l ?? this.look.clone(); this._l.lerp(this.look, k);
    this.camera.lookAt(this._l);
    for (const b of Object.values(this.bikes)) {
      if (!b.root.visible) continue;
      b.rider.update(dt, { facing: 1, anim: 'idle', animT: 0, animP: 0, vx: 0, vy: 0, grounded: true, move: null, combo: 0, yawOverride: 0 });
      poseRider(b, Math.sin(this.t * 0.8 + b.root.position.x) * 0.2);
      for (const w of b.wheels) w.rotation.x += dt * 2;
      b.flames.forEach((f) => f.scale.set(1, 0.6 + Math.random() * 0.25, 1));
    }
  }
}
