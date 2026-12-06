import * as THREE from 'three';
import { glowMat, bannerTexture } from '../util.js';

/* ---------------------------------------------------------------------------
 * Derp Racing tracks. A track is a closed Catmull-Rom spline; racers live in
 * "track space" (distance s along the spline + lateral offset), so physics is
 * simple and robust; the world is only used for drawing.
 * ------------------------------------------------------------------------ */
export const TRACKS = [
  {
    id: 'city', name: 'NEON CITY', sub: 'Night run through the megacity', music: 'race', hw: 9,
    pts: [[0, 0, 0], [0, 0, -200], [55, 10, -360], [190, 24, -400], [300, 14, -290], [285, 0, -120], [360, -6, 50], [250, 0, 190], [90, 6, 165], [10, 2, 90]],
    theme: { sky: ['#0a0828', '#2a1a6e', '#a8347e', '#ff8a5c', '#1a0f3a'], fog: 0x3a1f6a, fogNear: 80, fogFar: 520, hemi: [0x9fb8ff, 0x3a2050, 1.5], sun: [0xffe0f0, 2.0], road: 'city', edgeL: 0xff4fd8, edgeR: 0x4fe8ff },
  },
  {
    id: 'canyon', name: 'CASTLE CANYON', sub: 'Dusty cliffs & old castle walls', music: 'castle', hw: 9.5,
    pts: [[0, 0, 0], [0, 4, -180], [-70, 16, -320], [-220, 26, -350], [-330, 16, -240], [-300, 4, -90], [-380, -2, 60], [-280, 4, 200], [-130, 10, 180], [-50, 4, 90]],
    theme: { sky: ['#3d7fd8', '#77b2f0', '#bfe0ff', '#ffe6b0', '#f4c68a'], fog: 0xe8c9a0, fogNear: 90, fogFar: 560, hemi: [0xdfefff, 0x8a6040, 1.6], sun: [0xfff0d0, 2.6], road: 'canyon', edgeL: 0xd8322c, edgeR: 0xf2f0e8 },
  },
  {
    id: 'orbit', name: 'ORBIT STATION', sub: 'Zero-g loops above the planet', music: 'quantum', hw: 9,
    pts: [[0, 0, 0], [0, 4, -170], [60, 34, -300], [200, 52, -300], [280, 28, -190], [250, -6, -50], [320, -24, 100], [200, -10, 220], [60, 8, 180], [-10, 6, 90]],
    theme: { sky: ['#02010a', '#0a0630', '#1a0f4a', '#2a1450', '#050314'], fog: 0x0a0630, fogNear: 160, fogFar: 900, hemi: [0xa8c8ff, 0x302060, 1.4], sun: [0xffffff, 2.4], road: 'orbit', edgeL: 0x8a5cff, edgeR: 0x4fe8ff, space: true },
  },
];
export const trackById = (id) => TRACKS.find((t) => t.id === id) ?? TRACKS[0];

const UPV = new THREE.Vector3(0, 1, 0);

export class Track {
  constructor(def) {
    this.def = def;
    this.hw = def.hw;
    this.curve = new THREE.CatmullRomCurve3(def.pts.map((p) => new THREE.Vector3(...p)), true, 'centripetal');
    this.length = this.curve.getLength();
    const N = (this.N = Math.ceil(this.length / 2));
    this.step = this.length / N;
    this.pos = []; this.tan = []; this.side = []; this.curv = new Float32Array(N); this.slope = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const u = i / N;
      this.pos.push(this.curve.getPointAt(u));
      const t = this.curve.getTangentAt(u);
      this.tan.push(t);
      this.side.push(new THREE.Vector3().crossVectors(t, UPV).normalize());
    }
    for (let i = 0; i < N; i++) {
      const a = this.tan[(i - 2 + N) % N], b = this.tan[(i + 2) % N];
      const ang = Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z); // signed heading change (+ = turning right)
      this.curv[i] = -ang / (4 * this.step);
      this.slope[i] = this.tan[i].y;
    }
  }
  wrap(s) { return ((s % this.length) + this.length) % this.length; }
  idx(s) { return Math.floor(this.wrap(s) / this.step) % this.N; }
  /** World frame at distance s (interpolated). */
  frame(s, out = { p: new THREE.Vector3(), t: new THREE.Vector3(), side: new THREE.Vector3() }) {
    const w = this.wrap(s) / this.step, i = Math.floor(w) % this.N, j = (i + 1) % this.N, f = w - Math.floor(w);
    out.p.lerpVectors(this.pos[i], this.pos[j], f);
    out.t.lerpVectors(this.tan[i], this.tan[j], f).normalize();
    out.side.lerpVectors(this.side[i], this.side[j], f).normalize();
    return out;
  }
  curvAt(s) { return this.curv[this.idx(s)]; }
  worldPos(s, lat, y = 0, out = new THREE.Vector3()) {
    const f = this.frame(s, _f);
    return out.copy(f.p).addScaledVector(f.side, lat).setY(f.p.y + y);
  }
  /** SVG path of the layout seen from above (normalized to a 200x200 box). */
  svgPath() {
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (const p of this.pos) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
    const sc = 180 / Math.max(maxX - minX, maxZ - minZ);
    const ox = 100 - ((minX + maxX) / 2) * sc, oz = 100 - ((minZ + maxZ) / 2) * sc;
    this.map = { sc, ox, oz };
    let d = '';
    for (let i = 0; i < this.N; i += 3) { const p = this.pos[i]; d += (i ? 'L' : 'M') + (p.x * sc + ox).toFixed(1) + ' ' + (p.z * sc + oz).toFixed(1); }
    return d + 'Z';
  }
  mapXY(s, lat) { const p = this.worldPos(s, lat, 0, _v); return [p.x * this.map.sc + this.map.ox, p.z * this.map.sc + this.map.oz]; }
}
const _f = { p: new THREE.Vector3(), t: new THREE.Vector3(), side: new THREE.Vector3() };
const _v = new THREE.Vector3();

/* ------------------------------ textures --------------------------------- */
function canvas(w, h, fn) { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; }
function skyTex(stops) {
  return canvas(4, 512, (g) => { const gr = g.createLinearGradient(0, 0, 0, 512); [0, 0.42, 0.6, 0.7, 1].forEach((p, i) => gr.addColorStop(p, stops[i])); g.fillStyle = gr; g.fillRect(0, 0, 4, 512); });
}
function roadTex(kind) {
  return canvas(256, 256, (g) => {
    if (kind === 'canyon') {
      g.fillStyle = '#8a7058'; g.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 32) for (let x = (y / 32) % 2 ? -24 : 0; x < 256; x += 48) {
        const v = 110 + Math.random() * 40; g.fillStyle = `rgb(${v + 30},${v + 10},${v - 15})`; g.fillRect(x + 2, y + 2, 44, 28);
      }
      g.fillStyle = 'rgba(255,240,200,.5)'; g.fillRect(124, 30, 8, 90);
    } else if (kind === 'orbit') {
      g.fillStyle = '#141a3a'; g.fillRect(0, 0, 256, 256);
      g.strokeStyle = 'rgba(120,180,255,.35)'; g.lineWidth = 2;
      for (let y = 0; y < 300; y += 44) for (let x = 0; x < 300; x += 50) { const ox = (y / 44) % 2 ? 25 : 0; g.beginPath(); for (let k = 0; k < 7; k++) { const a = (k / 6) * Math.PI * 2; g.lineTo(x + ox + Math.cos(a) * 24, y + Math.sin(a) * 24); } g.stroke(); }
      g.fillStyle = 'rgba(140,220,255,.7)'; g.fillRect(124, 40, 8, 100);
    } else {
      g.fillStyle = '#1a1830'; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 600; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.04})`; g.fillRect(Math.random() * 256, Math.random() * 256, 3, 3); }
      g.strokeStyle = 'rgba(120,140,255,.18)'; g.lineWidth = 2; for (let x = 0; x <= 256; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke(); }
      g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(84, 40, 4, 120); g.fillRect(168, 40, 4, 120);
    }
  });
}
function winTex() {
  return canvas(64, 128, (g) => {
    g.fillStyle = '#141230'; g.fillRect(0, 0, 64, 128);
    for (let y = 4; y < 128; y += 8) for (let x = 4; x < 64; x += 8) if (Math.random() < 0.45) { g.fillStyle = Math.random() < 0.7 ? '#ffd9a0' : Math.random() < 0.5 ? '#4fe8ff' : '#ff4fd8'; g.fillRect(x, y, 4, 4); }
  });
}
function chevronTex() {
  return canvas(128, 128, (g) => {
    g.fillStyle = 'rgba(255,170,30,.3)'; g.fillRect(0, 0, 128, 128);
    g.strokeStyle = '#ffd24f'; g.lineWidth = 12; g.lineJoin = 'round';
    for (const y of [24, 64]) { g.beginPath(); g.moveTo(20, y + 30); g.lineTo(64, y); g.lineTo(108, y + 30); g.stroke(); }
  });
}
function checkerTex() { return canvas(128, 32, (g) => { for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * 8, y * 8, 8, 8); } }); }

/* ------------------------------- builder --------------------------------- */
/** Builds the visible track into `scene`; returns animated bits. */
export function buildTrackScene(scene, track, quality = 'high') {
  const T = track.def.theme, N = track.N, HW = track.hw;
  const disposables = [];
  const keep = (o) => { disposables.push(o); return o; };
  scene.background = new THREE.Color(T.fog);
  scene.fog = new THREE.Fog(T.fog, T.fogNear, T.fogFar);
  scene.add(new THREE.HemisphereLight(...T.hemi));
  const sun = new THREE.DirectionalLight(...T.sun); sun.position.set(-120, 200, 80); scene.add(sun);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1400, 24, 16), new THREE.MeshBasicMaterial({ map: skyTex(T.sky), side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -10; scene.add(sky);
  const anim = { cores: [], pads: [], spin: [], t: 0 };

  // stars + planet (night & space)
  if (track.def.id !== 'canyon') {
    const a = [];
    for (let i = 0; i < (T.space ? 2200 : 900); i++) { const v = new THREE.Vector3().randomDirection(); if (!T.space && v.y < 0.12) v.y = Math.abs(v.y) + 0.12; v.multiplyScalar(1200); a.push(v.x, v.y, v.z); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: T.space ? 2 : 1.6, sizeAttenuation: false, fog: false })));
    const p = new THREE.Mesh(new THREE.SphereGeometry(T.space ? 380 : 120, 48, 24), T.space
      ? new THREE.MeshStandardMaterial({ map: planetTex(), fog: false, roughness: 1, emissive: 0x102040, emissiveIntensity: 0.4 })
      : new THREE.MeshBasicMaterial({ color: 0xff9ac8, fog: false }));
    p.position.set(T.space ? 200 : -360, T.space ? -620 : 300, T.space ? -300 : -900); scene.add(p);
    const ring = new THREE.Mesh(new THREE.RingGeometry(T.space ? 470 : 160, T.space ? 640 : 220, 96), new THREE.MeshBasicMaterial({ color: T.space ? 0xc8a8ff : 0xffd0f0, transparent: true, opacity: 0.35, side: THREE.DoubleSide, fog: false }));
    ring.position.copy(p.position); ring.rotation.set(1.25, 0.2, 0.3); scene.add(ring);
    anim.spin.push([p, 0.01]);
  } else {
    const sunM = new THREE.Mesh(new THREE.CircleGeometry(70, 32), new THREE.MeshBasicMaterial({ color: 0xfff3c8, fog: false }));
    sunM.position.set(-500, 380, -900); sunM.lookAt(0, 0, 0); scene.add(sunM);
    // puffy clouds
    const cm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true, fog: false });
    for (let i = 0; i < 18; i++) {
      const c = new THREE.Group(); const x = -800 + Math.random() * 1400, z = -900 + Math.random() * 1400;
      for (let k = 0; k < 4; k++) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(18 + Math.random() * 14, 1), cm); m.position.set(k * 22 - 30, Math.random() * 8, Math.random() * 10); m.scale.y = 0.6; c.add(m); }
      c.position.set(x, 160 + Math.random() * 80, z); scene.add(c);
    }
  }

  // ---- road ribbon + edges
  const ribbon = (o0, o1, y0, y1, mat, vRep = 0) => {
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const k = i % N, p = track.pos[k], sd = track.side[k];
      pos.push(p.x + sd.x * o0, p.y + y0, p.z + sd.z * o0, p.x + sd.x * o1, p.y + y1, p.z + sd.z * o1);
      uv.push(0, i * vRep, 1, i * vRep);
      if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); scene.add(m); return m;
  };
  const rt = roadTex(T.road);
  ribbon(-HW, HW, 0.02, 0.02, new THREE.MeshStandardMaterial({ map: rt, roughness: T.road === 'canyon' ? 0.9 : 0.35, metalness: T.road === 'canyon' ? 0 : 0.4, side: THREE.DoubleSide }), track.step / 10);
  // underside
  ribbon(-HW - 0.8, HW + 0.8, -1.2, -1.2, new THREE.MeshStandardMaterial({ color: T.road === 'canyon' ? 0x6a5040 : 0x1c1838, roughness: 0.7, side: THREE.DoubleSide }));
  for (const s of [-1, 1]) ribbon(s * (HW + 0.8), s * (HW + 0.8), -1.2, 0.02, new THREE.MeshStandardMaterial({ color: T.road === 'canyon' ? 0x7a5a44 : 0x2a2450, side: THREE.DoubleSide }));
  if (T.road === 'canyon') {
    // red/white kerbs
    const kt = canvas(16, 64, (g) => { g.fillStyle = '#d8322c'; g.fillRect(0, 0, 16, 32); g.fillStyle = '#f2f0e8'; g.fillRect(0, 32, 16, 32); });
    const km = new THREE.MeshStandardMaterial({ map: kt, roughness: 0.6, side: THREE.DoubleSide });
    ribbon(-HW - 0.8, -HW, 0.05, 0.05, km, track.step / 4); ribbon(HW, HW + 0.8, 0.05, 0.05, km, track.step / 4);
  } else {
    const gl = glowMat(T.edgeL, 1); gl.side = THREE.DoubleSide; ribbon(-HW - 0.7, -HW, 0.06, 0.06, gl);
    const gr = glowMat(T.edgeR, 1); gr.side = THREE.DoubleSide; ribbon(HW, HW + 0.7, 0.06, 0.06, gr);
    // translucent barrier walls
    const bm = new THREE.MeshStandardMaterial({ color: T.space ? 0x5a8cff : 0x3a3470, roughness: 0.3, metalness: 0.5, transparent: true, opacity: T.space ? 0.25 : 0.55, side: THREE.DoubleSide, depthWrite: false });
    for (const s of [-1, 1]) ribbon(s * (HW + 0.75), s * (HW + 0.75), 0, 1.1, bm);
    const cap = glowMat(T.space ? 0x8af4ff : 0xffffff, 0.5); cap.side = THREE.DoubleSide;
    for (const s of [-1, 1]) ribbon(s * (HW + 0.7), s * (HW + 0.8), 1.1, 1.1, cap);
  }

  // ---- start line + gantry
  {
    const f = track.frame(0);
    const sl = new THREE.Mesh(new THREE.PlaneGeometry(HW * 2, 2.4), new THREE.MeshBasicMaterial({ map: checkerTex() }));
    sl.material.map.repeat.set(HW / 2, 1);
    sl.position.copy(f.p).setY(f.p.y + 0.06); sl.lookAt(sl.position.clone().add(UPV)); sl.rotation.z = Math.atan2(f.t.x, f.t.z); scene.add(sl);
    const g = new THREE.Group(); g.position.copy(f.p); g.lookAt(f.p.clone().add(f.t)); scene.add(g);
    const pm = new THREE.MeshStandardMaterial({ color: T.road === 'canyon' ? 0x6a4a30 : 0x2a2a48, metalness: 0.5, roughness: 0.4 });
    for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(1, 9, 1), pm); p.position.set(s * (HW + 1.5), 4.5, 0); g.add(p); }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(HW * 2 + 4, 2.2, 1), pm); beam.position.y = 9; g.add(beam);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(HW * 1.6, 2), new THREE.MeshBasicMaterial({ map: bannerTexture([{ text: 'DERP RACING', size: 150, color: '#ffd24f' }], { w: 1024, h: 128, bg: '#1b1b4a' }) }));
    sign.position.set(0, 9, -0.52); sign.rotation.y = Math.PI; g.add(sign);
    anim.lights = [];
    for (let i = 0; i < 3; i++) { const l = new THREE.Mesh(new THREE.CircleGeometry(0.55, 16), new THREE.MeshBasicMaterial({ color: 0x331111 })); l.position.set(-2.4 + i * 2.4, 7.2, -0.6); l.rotation.y = Math.PI; g.add(l); anim.lights.push(l); }
  }

  // ---- arches / gates every ~110 m
  const archCount = Math.floor(track.length / 110);
  const archGeo = new THREE.TorusGeometry(HW + 2.2, 0.45, 6, 40, Math.PI);
  const frameGeo = new THREE.TorusGeometry(HW + 2.2, 0.95, 6, 40, Math.PI);
  const frameMat = new THREE.MeshStandardMaterial({ color: T.road === 'canyon' ? 0x7a5a3a : 0x24204a, metalness: 0.5, roughness: 0.5, flatShading: true });
  for (let i = 1; i < archCount; i++) {
    const f = track.frame((i / archCount) * track.length);
    const g = new THREE.Group(); g.position.copy(f.p); g.lookAt(f.p.clone().add(f.t)); scene.add(g);
    if (T.road === 'canyon') {
      // wooden gate with pennants
      const fr = new THREE.Mesh(frameGeo, frameMat); g.add(fr);
      for (let k = 0; k < 7; k++) { const a = (k + 0.5) / 7 * Math.PI; const fl = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.6, 3), new THREE.MeshStandardMaterial({ color: k % 2 ? 0xd8322c : 0xffd24f, flatShading: true })); fl.position.set(Math.cos(a) * (HW + 1.2), Math.sin(a) * (HW + 1.2) - 0.8, 0); fl.rotation.z = Math.PI; g.add(fl); }
    } else {
      const ar = new THREE.Mesh(archGeo, glowMat(i % 2 ? T.edgeR : T.edgeL, 0.95)); g.add(ar);
      const fr = new THREE.Mesh(frameGeo, frameMat); fr.position.z = 0.8; g.add(fr);
    }
  }

  // ---- boost pads
  const padMat = new THREE.MeshBasicMaterial({ map: chevronTex(), transparent: true, depthWrite: false });
  const pads = [];
  for (const [u, lat] of [[0.08, -3], [0.27, 3.5], [0.45, 0], [0.62, -4], [0.8, 3]]) {
    const s = u * track.length, f = track.frame(s);
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 5), padMat);
    pad.position.copy(f.p).addScaledVector(f.side, lat); pad.position.y += 0.08;
    pad.rotation.order = 'YXZ'; pad.rotation.y = Math.atan2(f.t.x, f.t.z); pad.rotation.x = -Math.PI / 2;
    scene.add(pad); pads.push({ s, lat });
  }
  anim.pads = pads; anim.padMat = padMat;

  // ---- supports / scenery
  const rnd = mulberry(7 + track.def.id.length);
  const farFromTrack = (x, z, d) => { for (let k = 0; k < N; k += 4) { const p = track.pos[k]; if ((p.x - x) ** 2 + (p.z - z) ** 2 < d * d) return false; } return true; };
  let minY = 1e9; for (const p of track.pos) minY = Math.min(minY, p.y);
  if (!T.space) {
    const colM = new THREE.MeshStandardMaterial({ color: T.road === 'canyon' ? 0x8a6448 : 0x2a2450, roughness: 0.7, metalness: T.road === 'canyon' ? 0 : 0.4, flatShading: true });
    const geo = new THREE.CylinderGeometry(1.4, 2, 1, 8); geo.translate(0, -0.5, 0);
    const inst = new THREE.InstancedMesh(geo, colM, Math.ceil(N / 12)); const m = new THREE.Matrix4(); let n = 0;
    const ground = T.road === 'canyon' ? minY - 25 : minY - 45;
    for (let k = 0; k < N; k += 12) { const p = track.pos[k]; m.compose(new THREE.Vector3(p.x, p.y - 1.2, p.z), new THREE.Quaternion(), new THREE.Vector3(1, p.y - 1.2 - ground, 1)); inst.setMatrixAt(n++, m); }
    inst.count = n; scene.add(inst);
    const gp = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), new THREE.MeshStandardMaterial({ color: T.road === 'canyon' ? 0xd8a874 : 0x120f2a, roughness: 1 }));
    gp.rotation.x = -Math.PI / 2; gp.position.y = ground; scene.add(gp);
    if (T.road === 'city') {
      const wt = winTex();
      const bm = new THREE.MeshStandardMaterial({ map: wt, emissiveMap: wt, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.7 });
      const bg = new THREE.BoxGeometry(1, 1, 1); bg.translate(0, 0.5, 0);
      const cnt = quality === 'low' ? 260 : 460;
      const bi = new THREE.InstancedMesh(bg, bm, cnt); let c = 0;
      for (let i = 0; i < 6000 && c < cnt; i++) {
        const x = -350 + rnd() * 1100, z = -700 + rnd() * 1100;
        if (!farFromTrack(x, z, 34)) continue;
        const w = 10 + rnd() * 16, h = 30 + rnd() * rnd() * 160;
        m.compose(new THREE.Vector3(x, ground, z), new THREE.Quaternion(), new THREE.Vector3(w, h + 50, w)); bi.setMatrixAt(c++, m);
      }
      bi.count = c; scene.add(bi);
      // holo billboards
      for (let i = 0; i < 6; i++) {
        const f = track.frame(((i + 0.5) / 6) * track.length), sgn = i % 2 ? 1 : -1;
        const b = new THREE.Mesh(new THREE.PlaneGeometry(26, 9), new THREE.MeshBasicMaterial({ map: bannerTexture([{ text: ['DERP RACING', 'ZAPPY COLA', 'KAPOW!', 'QUACK FM', 'PINGO ICE', 'BRAWL ARENA'][i], size: 130, color: ['#ffd24f', '#4fe8ff', '#ff6b5a', '#ffd24f', '#bfe8ff', '#ff4fd8'][i] }], { w: 1024, h: 340, bg: ['#2a1a6e', '#14305a', '#4a1430', '#3a2a10', '#102a4a', '#2a1050'][i] }), side: THREE.DoubleSide, fog: false }));
        b.position.copy(f.p).addScaledVector(f.side, sgn * (HW + 18)); b.position.y += 16; b.lookAt(b.position.clone().addScaledVector(f.side, -sgn).addScaledVector(f.t, -0.6)); scene.add(b);
      }
    } else {
      // canyon walls: stacked sandstone blocks along both sides
      const rm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true, vertexColors: false });
      const rg = new THREE.IcosahedronGeometry(1, 1); rg.translate(0, 0.6, 0);
      const cnt = quality === 'low' ? 220 : 380;
      const ri = new THREE.InstancedMesh(rg, rm, cnt); let c = 0; const col = new THREE.Color();
      for (let k = 0; k < N && c < cnt; k += 3) {
        for (const sgn of [-1, 1]) {
          if (rnd() < 0.35) continue;
          const p = track.pos[k], sd = track.side[k], d = HW + 14 + rnd() * 30;
          const x = p.x + sd.x * sgn * d, z = p.z + sd.z * sgn * d;
          if (!farFromTrack(x, z, HW + 10)) continue;
          const h = 18 + rnd() * 50, w = 9 + rnd() * 12;
          m.compose(new THREE.Vector3(x, ground, z), new THREE.Quaternion().setFromAxisAngle(UPV, rnd() * 6), new THREE.Vector3(w, h + (p.y - ground), w * 0.9)); ri.setMatrixAt(c, m);
          col.setHSL(0.07 + rnd() * 0.03, 0.45, 0.45 + rnd() * 0.15); ri.setColorAt(c, col); c++;
        }
      }
      ri.count = c; scene.add(ri);
      // castles on the cliffs
      const stone = new THREE.MeshStandardMaterial({ color: 0xc8bca8, roughness: 0.9, flatShading: true });
      const roof = new THREE.MeshStandardMaterial({ color: 0x3a5ad8, roughness: 0.6, flatShading: true });
      for (let i = 0; i < 7; i++) {
        const f = track.frame(((i + 0.3) / 7) * track.length), sgn = i % 2 ? 1 : -1;
        const base = f.p.clone().addScaledVector(f.side, sgn * (HW + 40)); base.y = ground;
        const g = new THREE.Group(); g.position.copy(base); scene.add(g);
        const H = f.p.y - ground + 30;
        const wall = new THREE.Mesh(new THREE.BoxGeometry(26, H - 8, 8), stone); wall.position.y = (H - 8) / 2; g.add(wall);
        for (const tx of [-13, 13]) {
          const tw = new THREE.Mesh(new THREE.CylinderGeometry(4, 4.6, H, 10), stone); tw.position.set(tx, H / 2, 0); g.add(tw);
          const rf = new THREE.Mesh(new THREE.ConeGeometry(5.4, 9, 10), roof); rf.position.set(tx, H + 4.5, 0); g.add(rf);
          const fl = new THREE.Mesh(new THREE.PlaneGeometry(4, 2.4), new THREE.MeshStandardMaterial({ color: 0xd8322c, side: THREE.DoubleSide })); fl.position.set(tx + 2, H + 10, 0); g.add(fl);
        }
        g.lookAt(f.p.x, base.y, f.p.z);
      }
    }
  } else {
    // asteroids + space station rings
    const am = new THREE.MeshStandardMaterial({ color: 0x6a6480, roughness: 1, flatShading: true });
    const ag = new THREE.IcosahedronGeometry(1, 0);
    const cnt = quality === 'low' ? 120 : 220;
    const ai = new THREE.InstancedMesh(ag, am, cnt); const m = new THREE.Matrix4(); let c = 0;
    for (let i = 0; i < 4000 && c < cnt; i++) {
      const x = -400 + rnd() * 1100, y = -150 + rnd() * 300, z = -700 + rnd() * 1100;
      if (!farFromTrack(x, z, 30) && Math.abs(y) < 80) continue;
      const s = 2 + rnd() * rnd() * 22;
      m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 6, rnd() * 6, 0)), new THREE.Vector3(s, s * (0.6 + rnd() * 0.6), s)); ai.setMatrixAt(c++, m);
    }
    ai.count = c; scene.add(ai); anim.asteroids = ai;
    const st = new THREE.Group(); st.position.set(120, 120, -620); scene.add(st);
    const sm = new THREE.MeshStandardMaterial({ color: 0xb8c0d8, metalness: 0.6, roughness: 0.4, flatShading: true });
    st.add(new THREE.Mesh(new THREE.TorusGeometry(80, 6, 8, 48), sm));
    st.add(new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 90, 12), sm));
    const win = new THREE.Mesh(new THREE.TorusGeometry(80, 6.3, 4, 48), new THREE.MeshBasicMaterial({ color: 0xffd9a0, wireframe: true, transparent: true, opacity: 0.5 })); st.add(win);
    st.rotation.x = 1.1; anim.spin.push([st, 0.05]);
    // nebula glows
    const ng = new THREE.SpriteMaterial({ color: 0xff4fd8, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, map: softTex() });
    for (let i = 0; i < 6; i++) { const s = new THREE.Sprite(ng.clone()); s.material.color.setHSL(0.7 + rnd() * 0.25, 0.9, 0.6); s.scale.setScalar(400 + rnd() * 400); s.position.set(-800 + rnd() * 1600, 100 + rnd() * 400, -1100 + rnd() * 300); scene.add(s); }
  }

  // ---- energy cores (rows across the track)
  const coreGeo = new THREE.OctahedronGeometry(0.5);
  const coreMat = new THREE.MeshStandardMaterial({ color: 0xfff27a, emissive: 0xffc81e, emissiveIntensity: 1.6, flatShading: true });
  const cores = [];
  for (let s = 60; s < track.length - 20; s += 58) {
    const n = 3 + Math.floor(rnd() * 2), center = (rnd() - 0.5) * HW;
    for (let k = 0; k < n; k++) cores.push({ s: s + k * 2.5 * (rnd() < 0.5 ? 1 : 0), lat: THREE.MathUtils.clamp(center + (k - (n - 1) / 2) * 2.4, -HW + 1.2, HW - 1.2), t: 0 });
  }
  const ci = new THREE.InstancedMesh(coreGeo, coreMat, cores.length); ci.frustumCulled = false; scene.add(ci);
  anim.cores = cores; anim.coreMesh = ci;
  return { anim, dispose: () => { scene.traverse((o) => { o.geometry?.dispose(); if (o.material) [].concat(o.material).forEach((m) => { m.map?.dispose(); m.dispose(); }); }); void keep; } };
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();
export function updateTrackScene(track, vis, dt) {
  const A = vis.anim; A.t += dt;
  for (const [o, sp] of A.spin) o.rotation.y += sp * dt;
  const ci = A.coreMesh;
  for (let i = 0; i < A.cores.length; i++) {
    const c = A.cores[i];
    if (c.t > 0) c.t -= dt;
    const sc = c.t > 0 ? Math.max(0, 1 - (6 - c.t) * 4) * 0 : 1;
    track.worldPos(c.s, c.lat, 1.1 + Math.sin(A.t * 3 + i) * 0.15, _p);
    _q.setFromEuler(_e.set(0, A.t * 2 + i, 0));
    _s.setScalar(c.t > 0 ? 0.0001 : sc);
    _m.compose(_p, _q, _s); ci.setMatrixAt(i, _m);
  }
  ci.instanceMatrix.needsUpdate = true;
  if (A.padMat.map) A.padMat.map.offset.y = -A.t * 1.5;
}

function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function planetTex() {
  return canvas(512, 256, (g, w, h) => {
    g.fillStyle = '#1a4a9a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(${60 + Math.random() * 60},${140 + Math.random() * 60},${80 + Math.random() * 40},.8)`; g.beginPath(); g.ellipse(Math.random() * w, h * 0.15 + Math.random() * h * 0.7, 10 + Math.random() * 50, 6 + Math.random() * 20, 0, 0, 7); g.fill(); }
    for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(Math.random() * w, Math.random() * h, 30 + Math.random() * 90, 3 + Math.random() * 5); }
  });
}
let _soft = null;
function softTex() {
  if (_soft) return _soft;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  return (_soft = new THREE.CanvasTexture(c));
}
