import * as THREE from 'three';
import { buildBike, poseRider } from '../../src/race/bike.js';
import { Rig } from '../../src/characters.js';
import { glowMat } from '../../src/util.js';

const S = new URLSearchParams(location.search).get('s') || 'race';
const W = innerWidth, H = innerHeight;
const r = new THREE.WebGLRenderer({ antialias: true, canvas: document.getElementById('c') });
r.setSize(W, H); r.setPixelRatio(1);
r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace;
const sc = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(58, W / H, 0.1, 900);
sc.add(new THREE.HemisphereLight(0x9fb8ff, 0x3a2050, 1.5));
const sun = new THREE.DirectionalLight(0xffe0f0, 2.2); sun.position.set(-20, 40, 30); sc.add(sun);

// ---- sky: dusk gradient + planet
function skyTex() {
  const c = document.createElement('canvas'); c.width = 4; c.height = 512; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, '#0a0828'); gr.addColorStop(0.45, '#2a1a6e'); gr.addColorStop(0.62, '#a8347e'); gr.addColorStop(0.7, '#ff8a5c'); gr.addColorStop(1, '#1a0f3a');
  g.fillStyle = gr; g.fillRect(0, 0, 4, 512);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const sky = new THREE.Mesh(new THREE.SphereGeometry(800, 24, 16), new THREE.MeshBasicMaterial({ map: skyTex(), side: THREE.BackSide, fog: false }));
sc.add(sky);
sc.fog = new THREE.Fog(0x3a1f6a, 60, 420);
{
  const p = new THREE.Mesh(new THREE.SphereGeometry(90, 32, 16), new THREE.MeshBasicMaterial({ color: 0xff9ac8, fog: false }));
  p.position.set(-260, 210, -620); sc.add(p);
  const ring = new THREE.Mesh(new THREE.RingGeometry(120, 165, 64), new THREE.MeshBasicMaterial({ color: 0xffd0f0, transparent: true, opacity: 0.45, side: THREE.DoubleSide, fog: false }));
  ring.position.copy(p.position); ring.rotation.set(1.2, 0.3, 0.3); sc.add(ring);
  const stars = new THREE.BufferGeometry(); const a = [];
  for (let i = 0; i < 900; i++) { const v = new THREE.Vector3().randomDirection(); if (v.y < 0.15) v.y = Math.abs(v.y) + 0.15; v.multiplyScalar(700); a.push(v.x, v.y, v.z); }
  stars.setAttribute('position', new THREE.Float32BufferAttribute(a, 3));
  sc.add(new THREE.Points(stars, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false })));
}

// ---- track
const pts = [[0, 0, 0], [0, 0, -120], [30, 6, -210], [110, 14, -230], [170, 8, -160], [160, 0, -60], [200, -4, 30], [140, 0, 110], [50, 4, 90]].map((p) => new THREE.Vector3(...p));
const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
const N = 700, HW = 8;
const frame = (t) => { const p = curve.getPointAt(t), tg = curve.getTangentAt(t); const side = new THREE.Vector3().crossVectors(tg, new THREE.Vector3(0, 1, 0)).normalize(); return { p, tg, side }; };
function ribbon(off0, off1, y, color, mat, uvRep = 1) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const { p, side } = frame((i % N) / N);
    for (const o of [off0, off1]) { pos.push(p.x + side.x * o, p.y + y, p.z + side.z * o); }
    uv.push(0, i * uvRep, 1, i * uvRep);
    if (i < N) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat || new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.3, side: THREE.DoubleSide }));
  sc.add(m); return m;
}
function roadTex() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#1a1830'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 600; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.04})`; g.fillRect(Math.random() * 256, Math.random() * 256, 3, 3); }
  g.strokeStyle = 'rgba(120,140,255,.18)'; g.lineWidth = 2; for (let x = 0; x <= 256; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke(); }
  g.beginPath(); g.moveTo(0, 0); g.lineTo(256, 0); g.stroke();
  g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(84, 40, 4, 120); g.fillRect(168, 40, 4, 120);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const RACE = S === 'race' || S === 'upgrade';
if (RACE) {
const rt = roadTex(); rt.repeat.set(1, 0.6);
ribbon(-HW, HW, 0.02, 0, new THREE.MeshStandardMaterial({ map: rt, roughness: 0.35, metalness: 0.4, side: THREE.DoubleSide }), 1);
{ const m = glowMat(0xff4fd8, 1); m.side = THREE.DoubleSide; ribbon(-HW - 0.6, -HW, 0.06, 0, m); }
{ const m = glowMat(0x4fe8ff, 1); m.side = THREE.DoubleSide; ribbon(HW, HW + 0.6, 0.06, 0, m); }
// underside / supports
ribbon(-HW - 0.6, -HW - 0.6, 0, 0x262040).geometry; 
for (let i = 0; i < 60; i++) {
  const { p } = frame(i / 60);
  const h = p.y + 40;
  const col = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2, h, 8), new THREE.MeshStandardMaterial({ color: 0x2a2450, roughness: 0.6, metalness: 0.4 }));
  col.position.set(p.x, p.y - h / 2 - 0.5, p.z); sc.add(col);
}
// low barriers with glowing caps
for (const s of [-1, 1]) {
  const pos = [], idx = [];
  for (let i = 0; i <= N; i++) { const { p, side } = frame((i % N) / N); const o = s * (HW + 0.6); pos.push(p.x + side.x * o, p.y, p.z + side.z * o, p.x + side.x * o, p.y + 1.1, p.z + side.z * o); if (i < N) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  sc.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x3a3470, roughness: 0.3, metalness: 0.5, transparent: true, opacity: 0.6, side: THREE.DoubleSide })));
}
// arches
for (let i = 0; i < 14; i++) {
  const t = i / 14 + 0.012, { p, tg } = frame(t);
  const g = new THREE.Group(); g.position.copy(p); g.lookAt(p.clone().add(tg)); sc.add(g);
  const arch = new THREE.Mesh(new THREE.TorusGeometry(HW + 2, 0.45, 6, 40, Math.PI), glowMat(i % 2 ? 0x4fe8ff : 0xff4fd8, 0.95));
  g.add(arch);
  const frameM = new THREE.Mesh(new THREE.TorusGeometry(HW + 2, 0.9, 6, 40, Math.PI), new THREE.MeshStandardMaterial({ color: 0x24204a, metalness: 0.6, roughness: 0.4 }));
  frameM.position.z = 0.8; g.add(frameM);
}
// energy cores floating along the racing line
const coreM = new THREE.MeshStandardMaterial({ color: 0xfff27a, emissive: 0xffd02e, emissiveIntensity: 1.8, flatShading: true });
const cores = [];
for (let i = 0; i < 90; i++) {
  const t = (i * 0.0111) % 1, { p, side } = frame(t);
  const o = Math.sin(i * 0.7) * 4;
  const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.45), coreM);
  m.position.set(p.x + side.x * o, p.y + 1.2, p.z + side.z * o); m.rotation.y = i; sc.add(m); cores.push(m);
}
// boost pads
for (const t of [0.05, 0.32, 0.6, 0.83]) {
  const { p, tg, side } = frame(t);
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(5, 5), new THREE.MeshBasicMaterial({ map: chevron(), transparent: true }));
  pad.rotation.x = -Math.PI / 2; pad.rotation.z = Math.atan2(-tg.x, -tg.z) + Math.PI;
  pad.position.set(p.x + side.x * 3, p.y + 0.08, p.z + side.z * 3); sc.add(pad);
}
function chevron() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = 'rgba(255,170,30,.25)'; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#ffd24f'; g.lineWidth = 12; g.lineJoin = 'round';
  for (const y of [30, 70]) { g.beginPath(); g.moveTo(20, y + 30); g.lineTo(64, y); g.lineTo(108, y + 30); g.stroke(); }
  return new THREE.CanvasTexture(c);
}
}
// city skyline
function winTex() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#141230'; g.fillRect(0, 0, 64, 128);
  for (let y = 4; y < 128; y += 8) for (let x = 4; x < 64; x += 8) if (Math.random() < 0.45) { g.fillStyle = Math.random() < 0.7 ? '#ffd9a0' : Math.random() < 0.5 ? '#4fe8ff' : '#ff4fd8'; g.fillRect(x, y, 4, 4); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}
{
  const wt = winTex();
  const bm = new THREE.MeshStandardMaterial({ map: wt, emissiveMap: wt, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.7 });
  const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
  const inst = new THREE.InstancedMesh(geo, bm, 420); const m = new THREE.Matrix4(); let n = 0;
  for (let i = 0; i < 2000 && n < 420; i++) {
    const x = -300 + Math.random() * 760, z = -500 + Math.random() * 800;
    const u = curve.getUtoTmapping(0, 0); void u;
    let near = false; for (let k = 0; k < 200; k++) { const p = curve.getPointAt(k / 200); if (Math.hypot(p.x - x, p.z - z) < 60) { near = true; break; } }
    if (near) continue;
    const w = 8 + Math.random() * 14, h = 20 + Math.random() * Math.random() * 120;
    m.compose(new THREE.Vector3(x, -45, z), new THREE.Quaternion(), new THREE.Vector3(w, h + 45, w)); inst.setMatrixAt(n++, m);
  }
  inst.count = n; sc.add(inst);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), new THREE.MeshStandardMaterial({ color: 0x120f2a, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -45; sc.add(ground);
}

// ---- bikes
const ids = ['penguin', 'hamster', 'duck', 'capybara'];
const bikes = {};
for (const id of ids) bikes[id] = buildBike(id);
function place(bk, t, off, lean = 0, yLift = 0) {
  const { p, tg, side } = frame(t);
  bk.root.position.set(p.x + side.x * off, p.y + 0.05 + yLift, p.z + side.z * off);
  bk.root.lookAt(bk.root.position.clone().add(tg)); bk.root.rotateZ(-lean);
  sc.add(bk.root);
}
function pose(bk, lean = 0) {
  bk.rider.update(1 / 60, { facing: 1, anim: 'idle', animT: 0, animP: 0, vx: 0, vy: 0, grounded: true, move: null, combo: 0, yawOverride: 0 });
  poseRider(bk, lean);
}
function shieldOn(bk, color = 0x66ccff) {
  const s = new THREE.Mesh(new THREE.IcosahedronGeometry(1.9, 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
  s.scale.set(1, 0.85, 1.35); s.position.y = 1.1; bk.root.add(s);
  const w = new THREE.Mesh(new THREE.IcosahedronGeometry(1.92, 1), new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending }));
  w.scale.copy(s.scale); w.position.copy(s.position); bk.root.add(w);
}
function rocket(from, to) {
  const g = new THREE.Group(); sc.add(g);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.9, 8), new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 0.5 }));
  body.rotation.x = Math.PI / 2; g.add(body);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.3, 8), new THREE.MeshStandardMaterial({ color: 0xff3a3a })); tip.rotation.x = Math.PI / 2; tip.position.z = 0.6; g.add(tip);
  g.position.copy(from); g.lookAt(to);
  // smoke trail
  const n = 14; for (let i = 1; i <= n; i++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.1 + i * 0.022, 6, 4), i < 4 ? glowMat(0xffa030, 0.9) : new THREE.MeshBasicMaterial({ color: 0xd8d0f0, transparent: true, opacity: 0.55 * (1 - i / n) }));
    s.position.copy(from.clone().lerp(to, -i * 0.014)); s.position.y += Math.sin(i) * 0.08; sc.add(s);
  }
}
function boostFx(bk) { for (const f of bk.flames) f.scale.set(1.6, 2.4, 1.6); }
function speedLines() {
  const g = new THREE.BufferGeometry(), a = [];
  for (let i = 0; i < 160; i++) { const ang = Math.random() * Math.PI * 2, rr = 2.5 + Math.random() * 4; const x = Math.cos(ang) * rr * 1.6, y = Math.sin(ang) * rr, z = -3 - Math.random() * 6; a.push(x, y, z, x * 1.25, y * 1.25, z + 2.5); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3));
  const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22 })); cam.add(l); sc.add(cam);
}

function chase(t, off, back = 7.5, up = 2.9, look = 10) {
  const { p, tg, side } = frame(t);
  const tgt = new THREE.Vector3(p.x + side.x * off, p.y, p.z + side.z * off);
  cam.position.copy(tgt).addScaledVector(tg, -back); cam.position.y += up;
  const la = curve.getPointAt((t + look / curve.getLength()) % 1); la.y += 1.2; la.addScaledVector(side, off * 0.6);
  cam.lookAt(la);
}

if (S === 'race' || S === 'upgrade') {
  const t0 = 0.035;
  const L = curve.getLength();
  const at = (m) => (t0 + m / L) % 1;
  place(bikes.duck, at(0), 1.5, 0.12); pose(bikes.duck, 0.12);
  place(bikes.capybara, at(14), -3.8, -0.1); pose(bikes.capybara); bikes.capybara.pod.visible = true;
  place(bikes.hamster, at(26), 3.5, 0.05); pose(bikes.hamster); shieldOn(bikes.hamster, 0x4fe8ff);
  place(bikes.penguin, at(44), -1.2, 0); pose(bikes.penguin); boostFx(bikes.penguin);
  bikes.duck.pod.visible = true;
  const from = bikes.duck.root.position.clone().add(new THREE.Vector3(0.4, 1.0, 0)).addScaledVector(frame(at(0)).tg, 4.5);
  const to = bikes.hamster.root.position.clone().add(new THREE.Vector3(0, 1.1, 0));
  rocket(from, to);
  chase(at(0), 1.5);
  speedLines();
  cam.fov = 64; cam.updateProjectionMatrix();
} else {
  // showroom: floor disc in a hangar looking at the city
  sc.fog = new THREE.Fog(0x1a1240, 30, 300);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 64), new THREE.MeshStandardMaterial({ color: 0x1a1736, roughness: 0.25, metalness: 0.6 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, 0); sc.add(floor);
  const grid = new THREE.PolarGridHelper(14, 16, 8, 64, 0x4fe8ff, 0x3a2f80); grid.position.y = 0.01; sc.add(grid);
  for (const [rr, c] of [[3.4, 0xff4fd8], [6, 0x4fe8ff]]) { const ring = new THREE.Mesh(new THREE.RingGeometry(rr, rr + 0.12, 64), glowMat(c, 0.9)); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; sc.add(ring); }
  const key = new THREE.SpotLight(0xffffff, 300, 40, 0.6, 0.5); key.position.set(4, 12, 8); sc.add(key);
  const rim = new THREE.DirectionalLight(0xff4fd8, 2); rim.position.set(-6, 3, -6); sc.add(rim);
  const rim2 = new THREE.DirectionalLight(0x4fe8ff, 2); rim2.position.set(6, 3, -6); sc.add(rim2);
  sky.position.set(0, -150, 0);
  if (S === 'menu') {
    const order = ['penguin', 'hamster', 'duck', 'capybara'];
    order.forEach((id, i) => { const bk = bikes[id]; const k = (i - 1.5) * 2.7; bk.root.position.set(5.6 + k * 0.85, 0, -1.8 + k * 0.53); bk.root.rotation.y = -0.15; sc.add(bk.root); pose(bk); });
    cam.position.set(-0.5, 2.4, 7.2); cam.lookAt(5.5, 1.1, -2.5);
  } else if (S === 'select') {
    const bk = bikes.hamster; bk.root.position.set(1.8, 0, 0); bk.root.rotation.y = -0.75; sc.add(bk.root); pose(bk); bk.pod.visible = true;
    cam.position.set(-0.6, 2.2, 5.6); cam.lookAt(1.1, 1.05, 0);
  } else if (S === 'results') {
    const steps = [[0, 2.0, 'duck'], [-3.2, 1.3, 'capybara'], [3.2, 0.8, 'hamster']];
    for (const [x, h, id] of steps) {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.5, h, 8), new THREE.MeshStandardMaterial({ color: 0x2f2a66, metalness: 0.5, roughness: 0.3 }));
      st.position.set(x, h / 2, 0); sc.add(st);
      const top = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.06, 4, 32), glowMat(id === 'duck' ? 0xffd24f : 0x4fe8ff, 1)); top.rotation.x = Math.PI / 2; top.position.set(x, h, 0); sc.add(top);
      const rg = new Rig(id, 1); rg.root.position.set(x, h, 0); sc.add(rg.root);
      for (let k = 0; k < 40; k++) rg.update(1 / 60, { facing: 1, anim: id === 'duck' ? 'victory' : 'idle', animT: 0.5, animP: 0.5, vx: 0, vy: 0, grounded: true, move: null, combo: 0, yawOverride: x * -0.08 });
    }
    const bk = bikes.duck; bk.root.position.set(0, 0, -3.6); bk.root.rotation.y = 0.5; sc.add(bk.root); pose(bk); bk.rider.root.visible = false;
    const b2 = bikes.capybara; b2.root.position.set(-5.5, 0, -3); b2.root.rotation.y = -0.4; sc.add(b2.root); b2.rider.root.visible = false;
    const b3 = bikes.hamster; b3.root.position.set(5.5, 0, -3); b3.root.rotation.y = 0.9; sc.add(b3.root); b3.rider.root.visible = false;
    // confetti
    const cg = new THREE.BufferGeometry(), a = [], cc = []; const col = new THREE.Color();
    for (let i = 0; i < 400; i++) { a.push((Math.random() - 0.5) * 16, Math.random() * 9, (Math.random() - 0.5) * 6 + 1); col.setHSL(Math.random(), 0.9, 0.6); cc.push(col.r, col.g, col.b); }
    cg.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); cg.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3));
    sc.add(new THREE.Points(cg, new THREE.PointsMaterial({ size: 0.12, vertexColors: true })));
    cam.position.set(4.2, 3.6, 10.5); cam.lookAt(4.2, 2.6, 0);
  }
}
r.render(sc, cam);
window.done = true;
