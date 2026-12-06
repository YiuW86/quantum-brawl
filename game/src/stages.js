import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { blob, rough, mesh, group, glowMat, bannerTexture, glowTexture, rand, pick, damp } from './util.js';

/* ---------------------------------------------------------------------------
 * Stage data shared by physics: platforms are {x, y, w, thin, move?}
 *  - y is the top surface. thin platforms can be jumped through / dropped through.
 * ------------------------------------------------------------------------ */
export const STAGES = [
  {
    id: 'quantum', name: 'QUANTUM ARENA', sub: 'Orbital Colosseum', music: 'quantum',
    main: { x1: -8.6, x2: 8.6, y: 0 },
    platforms: [
      { x: -5.2, y: 3.2, w: 4.2, thin: true },
      { x: 5.2, y: 3.2, w: 4.2, thin: true },
      { x: 0, y: 6.1, w: 4.6, thin: true },
    ],
    blast: { l: -20, r: 20, t: 17, b: -10 },
    spawns: [[-6, 1], [6, 1], [-2.2, 1], [2.2, 1]],
    sky: 0x120f33, fog: 0x1a1745,
  },
  {
    id: 'castle', name: 'BRAWL ARENA', sub: 'Castle Courtyard', music: 'castle',
    main: { x1: -9.2, x2: 9.2, y: 0 },
    platforms: [
      { x: -5.8, y: 3.0, w: 3.8, thin: true },
      { x: 5.8, y: 3.0, w: 3.8, thin: true },
      { x: 0, y: 5.6, w: 3.6, thin: true, move: { ax: 3.2, ay: 0.4, sp: 0.5 } },
    ],
    blast: { l: -21, r: 21, t: 17, b: -8.6 }, ground: -9,
    spawns: [[-6.5, 1], [6.5, 1], [-2.4, 1], [2.4, 1]],
    sky: 0x9ec5ff, fog: 0xf6d6e4,
  },
];
export const stageById = (id) => STAGES.find((s) => s.id === id);


/** Merge static meshes under root into one mesh per material look (fewer draw calls). */
function bake(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  const remove = [];
  const mtx = new THREE.Matrix4();
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.userData.dynamic) return;
    for (let a = o.parent; a && a !== root; a = a.parent) if (a.userData.dynamic) return;
    const m = o.material;
    if (Array.isArray(m)) return;
    const key = [m.type, m.color?.getHex(), m.emissive?.getHex(), m.emissiveIntensity, m.transparent, m.opacity, m.blending, m.map?.uuid, m.side, m.metalness, m.roughness, m.flatShading].join('|');
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && !(name === 'uv' && m.map)) g.deleteAttribute(name);
    if (!g.attributes.normal) g.computeVertexNormals();
    mtx.multiplyMatrices(inv, o.matrixWorld);
    g.applyMatrix4(mtx);
    if (!buckets.has(key)) buckets.set(key, { m, list: [] });
    buckets.get(key).list.push(g);
    remove.push(o);
  });
  for (const o of remove) o.parent.remove(o);
  for (const { m, list } of buckets.values()) {
    const merged = list.length === 1 ? list[0] : mergeGeometries(list);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, m);
    if (m.transparent) mesh.renderOrder = 2;
    root.add(mesh);
  }
}

/* ------------------------------- crowd ----------------------------------- */
class Crowd {
  constructor(parent, spots, kind) {
    this.n = spots.length;
    this.spots = spots;
    this.kind = kind;
    let bodyG, headG, eyeG, pupG;
    const eyeY = kind === 'alien' ? 0.78 : 0.7;
    const arms = (w, len, y, col) => {
      const a1 = new THREE.BoxGeometry(w, len, w); a1.translate(0, len / 2, 0); a1.rotateZ(0.5); a1.translate(-0.3, y, 0);
      const a2 = new THREE.BoxGeometry(w, len, w); a2.translate(0, len / 2, 0); a2.rotateZ(-0.5); a2.translate(0.3, y, 0);
      return [a1.toNonIndexed(), a2.toNonIndexed()];
    };
    const strip = (g) => { g = g.index ? g.toNonIndexed() : g; for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal') g.deleteAttribute(n); return g; };
    if (kind === 'alien') {
      bodyG = mergeGeometries([blob(0.45, 0.55, 0.4, 1, 0.12, 5), ...arms(0.14, 0.45, 0.15)].map(strip));
      headG = blob(0.42, 0.38, 0.38, 1, 0.1, 6); headG.translate(0, 0.72, 0);
      const ant = new THREE.ConeGeometry(0.05, 0.35, 4); ant.translate(0.15, 1.18, 0);
      const ant2 = ant.clone(); ant2.translate(-0.3, 0, 0);
      const b1 = blob(0.08, 0.08, 0.08, 0); b1.translate(0.15, 1.36, 0);
      const b2 = blob(0.08, 0.08, 0.08, 0); b2.translate(-0.15, 1.36, 0);
      headG = mergeGeometries([headG, ant, ant2, b1, b2].map(strip));
    } else if (kind === 'robot') {
      bodyG = mergeGeometries([rough(new THREE.BoxGeometry(0.66, 0.6, 0.45), 0.04), ...arms(0.13, 0.42, 0.1)].map(strip));
      headG = rough(new THREE.BoxGeometry(0.62, 0.42, 0.45), 0.03); headG.translate(0, 0.66, 0);
      const ant = new THREE.CylinderGeometry(0.03, 0.03, 0.3, 4); ant.translate(0, 1.0, 0);
      const tip = blob(0.07, 0.07, 0.07, 0); tip.translate(0, 1.17, 0);
      headG = mergeGeometries([headG, ant, tip].map(strip));
    } else {
      bodyG = mergeGeometries([rough(new THREE.BoxGeometry(0.6, 0.75, 0.42), 0.05), ...arms(0.14, 0.5, 0.2)].map(strip));
      headG = rough(new THREE.BoxGeometry(0.48, 0.46, 0.44), 0.04); headG.translate(0, 0.66, 0);
      const hair = new THREE.BoxGeometry(0.52, 0.14, 0.48); hair.translate(0, 0.92, -0.02);
      headG = mergeGeometries([headG, hair].map(strip));
    }
    const e1 = blob(0.13, 0.13, 0.08, 0, 0.05); e1.translate(-0.14, eyeY, 0.36);
    const e2 = blob(0.13, 0.13, 0.08, 0, 0.05); e2.translate(0.14, eyeY, 0.36);
    eyeG = mergeGeometries([e1, e2]);
    const p1 = blob(0.06, 0.06, 0.04, 0); p1.translate(-0.13, eyeY, 0.43);
    const p2 = blob(0.06, 0.06, 0.04, 0); p2.translate(0.13, eyeY, 0.43);
    pupG = mergeGeometries([p1, p2]);
    const mk = (g, m) => { const im = new THREE.InstancedMesh(g, m, this.n); im.frustumCulled = false; parent.add(im); return im; };
    const std = (c) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.9 });
    this.body = mk(bodyG, std(0xffffff));
    this.head = mk(headG, std(0xffffff));
    this.eye = mk(eyeG, kind === 'robot' ? new THREE.MeshBasicMaterial({ color: 0x7af6ff }) : std(0xffffff));
    this.pup = mk(pupG, std(0x111111));
    const alienCols = [0x7bd96b, 0x9b7be8, 0x58c4d8, 0x8fa0b8, 0xd86ba8, 0x6bd9a4, 0xb8c05a, 0x7f8ea8];
    const shirt = [0x3b82f6, 0x22c55e, 0xef4444, 0xeab308, 0xa855f7, 0x14b8a6, 0xf97316];
    const skin = [0xf5c9a0, 0xe0a878, 0xb07850, 0xf8d8b8];
    const c = new THREE.Color();
    this.phase = [];
    for (let i = 0; i < this.n; i++) {
      if (kind === 'robot') {
        const col = pick([0x6a7a9a, 0x8a96b0, 0x5a6a8a, 0x9a8ab8]);
        this.body.setColorAt(i, c.set(col).multiplyScalar(0.85));
        this.head.setColorAt(i, c.set(col));
      } else if (kind === 'alien') {
        const col = pick(alienCols);
        this.body.setColorAt(i, c.set(col).multiplyScalar(0.8));
        this.head.setColorAt(i, c.set(col));
      } else {
        this.body.setColorAt(i, c.set(pick(shirt)));
        this.head.setColorAt(i, c.set(pick(skin)));
      }
      this.eye.setColorAt(i, c.set(0xffffff));
      this.pup.setColorAt(i, c.set(kind === 'robot' ? 0x2ad8ff : 0x111111));
      this.phase.push(rand(0, 10));
    }
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.s = new THREE.Vector3();
    this.p = new THREE.Vector3();
    this.t = 0;
    this.update(0, 0);
  }
  update(dt, hype) {
    this.t += dt;
    const { m, q, s, p } = this;
    for (let i = 0; i < this.n; i++) {
      const sp = this.spots[i], ph = this.phase[i];
      const jump = Math.max(0, Math.sin(this.t * (4 + hype * 6) + ph)) * (0.06 + hype * 0.45);
      p.set(sp.x, sp.y + jump, sp.z);
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, sp.ry + Math.sin(this.t * 1.3 + ph) * 0.2);
      s.setScalar(sp.s);
      m.compose(p, q, s);
      this.body.setMatrixAt(i, m);
      this.head.setMatrixAt(i, m);
      this.eye.setMatrixAt(i, m);
      this.pup.setMatrixAt(i, m);
    }
    for (const im of [this.body, this.head, this.eye, this.pup]) im.instanceMatrix.needsUpdate = true;
  }
}

/** Seats on a curved tiered grandstand behind the stage. */
function grandstandSpots(rows, perRow, radius0, z0, y0, rowH, rowD, arc, scale = 1) {
  const spots = [];
  for (let r = 0; r < rows; r++) {
    const rad = radius0 + r * rowD;
    for (let i = 0; i < perRow; i++) {
      const a = -arc / 2 + (i + 0.5 + rand(-0.3, 0.3)) * (arc / perRow);
      const x = Math.sin(a) * rad;
      const z = z0 - Math.cos(a) * rad + radius0;
      spots.push({ x, y: y0 + r * rowH, z, ry: -a, s: scale * rand(0.85, 1.15) });
    }
  }
  return spots;
}

/* ----------------------------- shared bits -------------------------------- */
function platformMesh(p, style) {
  const g = new THREE.Group();
  if (style === 'holo') {
    const top = mesh(new THREE.BoxGeometry(p.w, 0.22, 2.2), new THREE.MeshStandardMaterial({ color: 0x2a3a6a, emissive: 0x1a5a9a, emissiveIntensity: 0.6, flatShading: true, metalness: 0.5, roughness: 0.4 }), 0, -0.11, 0, g);
    const edge = mesh(new THREE.BoxGeometry(p.w + 0.08, 0.06, 0.08), glowMat(0x5ef0ff, 1), 0, -0.02, 1.12, g);
    mesh(new THREE.BoxGeometry(p.w + 0.08, 0.06, 0.08), glowMat(0x5ef0ff, 0.8), 0, -0.02, -1.12, g);
    const under = mesh(new THREE.CylinderGeometry(p.w * 0.16, 0.05, 0.45, 6), new THREE.MeshStandardMaterial({ color: 0x4a5080, flatShading: true, metalness: 0.4, emissive: 0x1a2a5a }), 0, -0.44, 0, g);
    under.scale.z = 0.4;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0x3ad8ff, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.6 }));
    glow.scale.set(p.w * 0.9, 1.2, 1); glow.position.y = -0.9; g.add(glow);
    void top; void edge;
  } else {
    const wood = [0x9b6a3e, 0x8a5c34, 0xa87448, 0x7f5530];
    const n = Math.round(p.w / 0.45);
    for (let i = 0; i < n; i++) {
      const pl = mesh(rough(new THREE.BoxGeometry(p.w / n - 0.04, 0.2, 2.0), 0.04, i), new THREE.MeshStandardMaterial({ color: pick(wood), flatShading: true, roughness: 0.9 }), -p.w / 2 + (i + 0.5) * (p.w / n), -0.1 + rand(-0.02, 0.02), 0, g);
      void pl;
    }
    const beamM = new THREE.MeshStandardMaterial({ color: 0x5e3d22, flatShading: true });
    mesh(new THREE.BoxGeometry(p.w, 0.16, 0.18), beamM, 0, -0.26, 0.8, g);
    mesh(new THREE.BoxGeometry(p.w, 0.16, 0.18), beamM, 0, -0.26, -0.8, g);
  }
  return g;
}

/* ============================ QUANTUM ARENA ================================ */
function octaSlab(w, d, h, mat) {
  // octagonal prism with flat faces toward camera, top at y=0
  const g = new THREE.CylinderGeometry(1, 1, h, 8, 1);
  g.rotateY(Math.PI / 8);
  const ap = Math.cos(Math.PI / 8);
  g.scale(w / 2 / ap, 1, d / 2 / ap);
  g.translate(0, -h / 2, 0);
  return new THREE.Mesh(g, mat);
}

function buildQuantum(scene, def, quality) {
  const root = new THREE.Group();
  scene.add(root);
  scene.background = new THREE.Color(def.sky);
  scene.fog = new THREE.Fog(def.fog, 30, 80);
  root.add(new THREE.HemisphereLight(0xa8b8ff, 0x4a2a70, 1.6));
  const key = new THREE.DirectionalLight(0xfff0ff, 1.9); key.position.set(3, 10, 9); root.add(key);
  const rim = new THREE.DirectionalLight(0x60e8ff, 1.0); rim.position.set(-6, 4, -6); root.add(rim);

  const steel = new THREE.MeshStandardMaterial({ color: 0x4f5a7c, flatShading: true, metalness: 0.45, roughness: 0.5 });
  const steel2 = new THREE.MeshStandardMaterial({ color: 0x3c4564, flatShading: true, metalness: 0.45, roughness: 0.55 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1e2236, flatShading: true, metalness: 0.5, roughness: 0.6 });
  const rivetM = new THREE.MeshStandardMaterial({ color: 0x8a93b0, flatShading: true, metalness: 0.6, roughness: 0.4 });
  const pink = glowMat(0xff5ce0, 1), cyan = glowMat(0x4fe8ff, 1);

  // ---- main stage: octagonal riveted slab on legs
  const M = def.main, W = M.x2 - M.x1, D = 5.2;
  const main = group(root);
  main.add(octaSlab(W, D, 0.6, steel));
  const lower = octaSlab(W - 0.4, D - 0.3, 0.9, steel2); lower.position.y = -0.6; main.add(lower);
  // top panel seams
  for (const x of [-W * 0.33, W * 0.33]) mesh(new THREE.BoxGeometry(0.05, 0.02, D * 0.85), dark, x, 0.005, 0, main);
  for (const sx of [-1, 1]) mesh(new THREE.BoxGeometry(W * 0.3, 0.02, 0.05), dark, sx * W * 0.33, 0.005, 0.2, main);
  // rivets along the front face and top corners
  const rv = new THREE.CylinderGeometry(0.06, 0.06, 0.05, 6); rv.rotateX(Math.PI / 2);
  const ap = D / 2;
  for (let i = 0; i < 14; i++) mesh(rv, rivetM, -W * 0.38 + i * (W * 0.76 / 13), -0.3, ap + 0.01, main);
  for (const [x, z] of [[-W * 0.4, 1.8], [W * 0.4, 1.8], [-W * 0.4, -1.8], [W * 0.4, -1.8], [-W * 0.2, 2.1], [W * 0.2, 2.1]]) {
    const r = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 6), rivetM, x, 0.02, z, main); void r;
  }
  // neon: thin strip along the front top edge, thick bar on the front face, angled side strips, cyan back
  // neon along the real octagon edges: pink on the front three edges, cyan on the back one
  const apo = Math.cos(Math.PI / 8), sxo = W / 2 / apo, szo = D / 2 / apo;
  const corner = (i) => { const a = Math.PI / 8 + (i * Math.PI) / 4; return new THREE.Vector3(Math.sin(a) * sxo, 0, Math.cos(a) * szo); };
  const strip = (i, matl, y, h, push) => {
    const a = corner(i), b = corner(i + 1);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const len = a.distanceTo(b) * 0.92;
    const out = mid.clone().setY(0).normalize().multiplyScalar(push);
    const m = mesh(new THREE.BoxGeometry(len, h, 0.07), matl, mid.x + out.x, y, mid.z + out.z, main);
    m.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
    return m;
  };
  strip(7, pink, -0.02, 0.07, 0.05); strip(0, pink, -0.02, 0.07, 0.05); strip(6, pink, -0.02, 0.07, 0.05);
  strip(3, cyan, -0.02, 0.07, 0.05);
  mesh(new THREE.BoxGeometry(W * 0.36, 0.22, 0.08), pink, 0, -0.85, (D - 0.3) / 2 + 0.03, main);
  // central grate with violet glow
  const grate = group(main, 0, 0.01, 0.15);
  mesh(new THREE.BoxGeometry(5.4, 0.02, 3.4), new THREE.MeshBasicMaterial({ color: 0x14082e }), 0, -0.01, 0, grate);
  const grateGlow = mesh(new THREE.PlaneGeometry(5.2, 3.2), glowMat(0x9a4aff, 0.5), 0, -0.005, 0, grate); grateGlow.rotation.x = -Math.PI / 2;
  for (let i = 0; i < 15; i++) mesh(new THREE.BoxGeometry(0.1, 0.07, 3.3), dark, -2.6 + i * (5.2 / 14), 0.03, 0, grate);
  for (let i = 0; i < 7; i++) mesh(new THREE.BoxGeometry(5.3, 0.06, 0.08), dark, 0, 0.03, -1.6 + i * (3.2 / 6), grate);
  mesh(new THREE.BoxGeometry(5.7, 0.1, 0.18), steel2, 0, 0.04, 1.78, grate);
  mesh(new THREE.BoxGeometry(5.7, 0.1, 0.18), steel2, 0, 0.04, -1.78, grate);
  for (const sx of [-1, 1]) mesh(new THREE.BoxGeometry(0.18, 0.1, 3.7), steel2, sx * 2.85, 0.04, 0, grate);
  // legs
  for (const sx of [-1, 1]) {
    mesh(new THREE.BoxGeometry(2.4, 8, 3.2), steel2, sx * W * 0.3, -5.5, 0, main);
    mesh(new THREE.BoxGeometry(2.7, 0.3, 3.5), dark, sx * W * 0.3, -1.65, 0, main);
  }
  // purple underglow + fog
  const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xb060ff, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.9 }));
  core.scale.set(16, 5, 1); core.position.set(0, -4, 1); main.add(core);
  const fogs = [];
  for (let i = 0; i < 5; i++) {
    const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0x7a3ad8, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.35, fog: false }));
    f.scale.set(rand(22, 34), rand(5, 8), 1); f.position.set(-24 + i * 12, rand(-7, -5), rand(-4, 3));
    root.add(f); fogs.push(f);
  }
  // scattered rocks on the deck
  const rockM = new THREE.MeshStandardMaterial({ color: 0x8a8898, flatShading: true, roughness: 0.9 });
  for (let i = 0; i < 12; i++) {
    const sx = i % 2 ? 1 : -1;
    const r = mesh(blob(rand(0.12, 0.3), rand(0.1, 0.18), rand(0.12, 0.26), 0, 0.2, i), rockM, sx * rand(3.4, M.x2 - 0.8), 0.07, rand(-2, 1.6), main);
    r.rotation.y = rand(0, 3);
  }

  // ---- floating holo platforms (glass with cyan edges)
  const plats = def.platforms.map((p) => { const g = platformMesh(p, 'holo'); g.position.set(p.x, p.y, 0); root.add(g); return g; });

  // ---- background: curved shelf stands on both sides with neon edges
  const bg = group(root);
  const shelfM = new THREE.MeshStandardMaterial({ color: 0x2c2c52, flatShading: true, metalness: 0.3, roughness: 0.7, side: THREE.DoubleSide });
  const rows = 5, R0 = 24, CZ = -4;
  const arcs = [[Math.PI - 1.25, 0.95], [Math.PI + 0.3, 0.95]]; // left and right sections, gap in the middle for the gate
  const spots = [];
  const per = quality === 'low' ? 11 : 17;
  for (let r = 0; r < rows; r++) {
    const rad = R0 + r * 1.6, y = -3.2 + r * 2.6;
    for (const [a0, len] of arcs) {
      const shelf = new THREE.Mesh(new THREE.RingGeometry(rad - 0.2, rad + 1.6, 24, 1, a0 - Math.PI / 2 + Math.PI, len), shelfM);
      void shelf;
      const floor = new THREE.Mesh(new THREE.CylinderGeometry(rad + 1.6, rad + 1.6, 0.35, 24, 1, false, a0, len), shelfM);
      floor.position.set(0, y, CZ); bg.add(floor);
      const lip = new THREE.Mesh(new THREE.CylinderGeometry(rad - 0.2, rad - 0.2, 0.28, 24, 1, true, a0, len), cyan);
      lip.position.set(0, y + 0.1, CZ); bg.add(lip);
      const back = new THREE.Mesh(new THREE.CylinderGeometry(rad + 1.6, rad + 1.6, 2.6, 24, 1, true, a0, len), shelfM);
      back.position.set(0, y + 1.3, CZ); bg.add(back);
      for (let i = 0; i < per; i++) {
        const a = a0 + (i + 0.5 + rand(-0.25, 0.25)) * (len / per);
        const rr = rad + 0.7;
        spots.push({ x: Math.sin(a) * rr, y: y + 0.2, z: CZ + Math.cos(a) * rr, ry: a + Math.PI, s: rand(1.0, 1.3) });
      }
    }
  }
  const alienSpots = [], robotSpots = [];
  for (const sp of spots) (Math.random() < 0.3 ? robotSpots : alienSpots).push(sp);
  const crowd = new Crowd(bg, alienSpots, 'alien');
  const robots = new Crowd(bg, robotSpots, 'robot');
  // central tower wall with barred door + hanging banner
  const gate = group(bg, 0, -3.2, CZ - R0 - 2);
  mesh(new THREE.BoxGeometry(12, 22, 2), steel2, 0, 9, -1, gate);
  mesh(new THREE.BoxGeometry(5.6, 7, 0.5), new THREE.MeshBasicMaterial({ color: 0x0c0a1c }), 0, 3.5, 0.1, gate);
  for (let i = 0; i < 7; i++) mesh(new THREE.BoxGeometry(0.16, 6.6, 0.16), steel, -2.4 + i * 0.8, 3.3, 0.4, gate);
  for (const y of [1.2, 5.2]) mesh(new THREE.BoxGeometry(5.4, 0.18, 0.18), steel, 0, y, 0.45, gate);
  for (const [w, h, x, y] of [[0.22, 7.4, -3, 3.7], [0.22, 7.4, 3, 3.7], [6.2, 0.22, 0, 7.4]]) mesh(new THREE.BoxGeometry(w, h, 0.22), pink, x, y, 0.6, gate);
  mesh(new THREE.BoxGeometry(7, 0.12, 0.12), cyan, 0, 8.4, 0.5, gate);
  const bannerTex = bannerTexture([{ text: 'QUANTUM', color: '#ffffff', size: 175 }, { text: 'BRAWL', color: '#5ef0e0', size: 195 }], {
    bg: '#6a2fc8',
    deco: (x, w, h) => { x.fillStyle = 'rgba(0,0,0,.18)'; for (let i = 0; i < 6; i++) x.fillRect(i * w / 6 + 40, 0, 18, h); },
  });
  const bGeo = new THREE.PlaneGeometry(7, 3.6, 10, 2);
  { const p = bGeo.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 2.2) * 0.12); bGeo.computeVertexNormals(); }
  mesh(bGeo, new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.9, emissive: 0xffffff, emissiveMap: bannerTex, emissiveIntensity: 0.35, side: THREE.DoubleSide }), 0, 13.4, 0.4, gate);
  mesh(new THREE.CylinderGeometry(0.06, 0.06, 7.6, 5), steel, 0, 15.25, 0.4, gate).rotation.z = Math.PI / 2;
  // floating cargo container
  const crate = group(bg, -9, 14, -14);
  crate.userData.dynamic = true;
  const crateM = new THREE.MeshStandardMaterial({ color: 0x6e7896, flatShading: true, metalness: 0.4 });
  mesh(new THREE.BoxGeometry(3.6, 2.2, 2.2), crateM, 0, 0, 0, crate);
  for (let i = 0; i < 9; i++) mesh(new THREE.BoxGeometry(0.1, 2.3, 2.3), steel2, -1.65 + i * 0.41, 0, 0, crate);
  crate.rotation.set(0.25, 0.6, 0.25);
  // accent lights
  const pl1 = new THREE.PointLight(0xff4fd8, 30, 18); pl1.position.set(0, 1.5, 6); root.add(pl1);
  const pl2 = new THREE.PointLight(0x9a4aff, 40, 14); pl2.position.set(0, -2, 1); root.add(pl2);
  const motes = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 300 }, (_, i) => (i % 3 === 0 ? rand(-40, 40) : i % 3 === 1 ? rand(-6, 22) : rand(-26, 4))), 3)),
    new THREE.PointsMaterial({ color: 0xc8a8ff, size: 0.1, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
  bg.add(motes);
  grateGlow.userData.dynamic = true;
  bake(main); bake(bg); plats.forEach(bake);
  let t = 0;
  return {
    root, crowd, plats,
    update(dt, hype) {
      t += dt;
      crowd.update(dt, hype); robots.update(dt, hype);
      crate.position.y = 14 + Math.sin(t * 0.6) * 0.6;
      crate.rotation.y = 0.6 + Math.sin(t * 0.3) * 0.2;
      crate.position.x = -9 + Math.sin(t * 0.12) * 3;
      grateGlow.material.opacity = 0.4 + Math.sin(t * 2) * 0.12;
      core.material.opacity = 0.75 + Math.sin(t * 1.6) * 0.15;
      fogs.forEach((f, i) => { f.position.x += dt * 0.4 * (i % 2 ? 1 : -1); if (f.position.x > 34) f.position.x = -34; if (f.position.x < -34) f.position.x = 34; });
      pl1.intensity = 24 + Math.sin(t * 3) * 6;
    },
  };
}

/* ============================ CASTLE ARENA ================================= */
function skyTexture(top, mid, bot) {
  const c = document.createElement('canvas'); c.width = 4; c.height = 256;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, top); g.addColorStop(0.55, mid); g.addColorStop(1, bot);
  x.fillStyle = g; x.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function flag(parent, x, y, z, col, len = 1.6) {
  const g = group(parent, x, y, z);
  mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 5), new THREE.MeshStandardMaterial({ color: 0x6a5a4a, flatShading: true }), 0, 1.2, 0, g);
  const geo = new THREE.PlaneGeometry(len, len * 0.5, 6, 1); geo.translate(len / 2, 2.1, 0);
  { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) if (p.getX(i) > len * 0.8) p.setY(i, 2.1 + (p.getY(i) - 2.1) * 0.5); }
  const f = mesh(geo, new THREE.MeshStandardMaterial({ color: col, flatShading: true, side: THREE.DoubleSide }), 0, 0, 0, g);
  f.userData.base = geo.attributes.position.array.slice();
  f.userData.dynamic = true;
  return f;
}

function tower(parent, x, z, r, h, stone, stoneD, roofCol, flagCol, flags) {
  const g = group(parent, x, 0, z);
  mesh(rough(new THREE.CylinderGeometry(r, r * 1.05, h, 8, 4), 0.12), stone, 0, h / 2, 0, g);
  // stone block accents
  for (let i = 0; i < 10; i++) {
    const a = rand(-0.9, 0.9), y = rand(1, h - 1);
    const b = mesh(new THREE.BoxGeometry(r * 0.35, 0.45, 0.2), stoneD, Math.sin(a) * r * 1.02, y, Math.cos(a) * r * 1.02, g); b.rotation.y = a;
  }
  // overhanging crenellated top ring
  mesh(new THREE.CylinderGeometry(r * 1.2, r * 1.02, 0.9, 8), stone, 0, h + 0.2, 0, g);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const m = mesh(new THREE.BoxGeometry(r * 0.55, 0.9, 0.5), stone, Math.sin(a) * r * 1.1, h + 1.1, Math.cos(a) * r * 1.1, g); m.rotation.y = a;
  }
  // arched window
  mesh(new THREE.BoxGeometry(0.7, 1.2, 0.2), new THREE.MeshBasicMaterial({ color: 0x2a2630 }), 0, h - 2.2, r * 1.0, g);
  if (roofCol) {
    mesh(new THREE.ConeGeometry(r * 1.15, r * 2.2, 8), new THREE.MeshStandardMaterial({ color: roofCol, flatShading: true }), 0, h + 0.65 + r * 1.1, 0, g);
    flags.push(flag(g, 0, h + 0.65 + r * 2.2 - 0.3, 0, flagCol, 2));
  }
  return g;
}

function buildCastle(scene, def, quality) {
  const root = new THREE.Group();
  scene.add(root);
  scene.background = skyTexture('#8cc0f0', '#cfc6f2', '#f6d2e4');
  scene.fog = new THREE.Fog(def.fog, 40, 110);
  root.add(new THREE.HemisphereLight(0xfff4fa, 0x7a8a5a, 1.7));
  const sun = new THREE.DirectionalLight(0xfff0d6, 2.5); sun.position.set(-7, 12, 10); root.add(sun);

  const GY = def.ground;
  const stone = new THREE.MeshStandardMaterial({ color: 0xa6a4ac, flatShading: true, roughness: 0.95 });
  const stoneD = new THREE.MeshStandardMaterial({ color: 0x8e8c96, flatShading: true, roughness: 0.95 });
  const stoneL = new THREE.MeshStandardMaterial({ color: 0xbab8c0, flatShading: true, roughness: 0.95 });
  const woodD = new THREE.MeshStandardMaterial({ color: 0x8a4e22, flatShading: true });

  // ---- ground: grass with a sandy courtyard
  const ground = group(root, 0, GY, 0);
  const grass = mesh(new THREE.PlaneGeometry(200, 120), new THREE.MeshStandardMaterial({ color: 0x7cb84e, flatShading: true }), 0, 0, -30, ground); grass.rotation.x = -Math.PI / 2;
  const sand = mesh(new THREE.CircleGeometry(16, 12), new THREE.MeshStandardMaterial({ color: 0xdcb47a, flatShading: true }), 0, 0.02, 2, ground); sand.rotation.x = -Math.PI / 2; sand.scale.set(2.2, 1, 1);

  // ---- main stage: planks on a stone-brick base down to the ground
  const M = def.main, W = M.x2 - M.x1, D = 4.6;
  const main = group(root);
  const woodCols = [0xc27a3e, 0xb46e36, 0xcc8446, 0xa8642e];
  const n = Math.round(W / 0.62);
  for (let i = 0; i < n; i++) {
    const x = M.x1 + (i + 0.5) * (W / n);
    // planks split in two along z with a staggered seam, like the art
    const split = rand(-1, 1);
    for (const [z0, z1] of [[-D / 2, split], [split, D / 2]]) {
      const pl = mesh(rough(new THREE.BoxGeometry(W / n - 0.06, 0.32, z1 - z0 - 0.05), 0.05, i), new THREE.MeshStandardMaterial({ color: pick(woodCols), flatShading: true, roughness: 0.85 }), x, -0.16 + rand(-0.02, 0.01), (z0 + z1) / 2, main);
      void pl;
    }
  }
  mesh(new THREE.BoxGeometry(W + 0.3, 0.32, 0.32), woodD, 0, -0.35, D / 2 + 0.05, main);
  mesh(new THREE.BoxGeometry(W + 0.3, 0.32, 0.32), woodD, 0, -0.35, -D / 2 - 0.05, main);
  // trapdoor hatches near the back
  for (const sx of [-1, 1]) {
    mesh(new THREE.BoxGeometry(2.2, 0.04, 1.2), new THREE.MeshBasicMaterial({ color: 0x2a1a10 }), sx * 5.6, 0.005, -1.4, main);
    mesh(new THREE.BoxGeometry(2.4, 0.08, 0.12), woodD, sx * 5.6, 0.02, -0.75, main);
  }
  // stone bricks
  const rowH = 0.85, baseW = W - 0.2;
  const rowsN = Math.ceil((-0.5 - GY) / rowH);
  for (let r = 0; r < rowsN; r++) {
    const y = -0.5 - rowH / 2 - r * rowH;
    const bw = 1.25, off = r % 2 ? bw / 2 : 0;
    const cnt = Math.ceil(baseW / bw) + 1;
    for (let i = 0; i < cnt; i++) {
      const x0 = -baseW / 2 + i * bw - off, x1 = Math.min(x0 + bw, baseW / 2);
      const xa = Math.max(x0, -baseW / 2);
      if (x1 - xa < 0.2) continue;
      mesh(rough(new THREE.BoxGeometry(x1 - xa - 0.07, rowH - 0.07, D - 0.3), 0.06, r * 40 + i), pick([stone, stone, stoneD, stoneL]), (xa + x1) / 2, y, 0, main);
    }
  }
  // barrels & crates stacked at the back corners
  const barrelM = new THREE.MeshStandardMaterial({ color: 0x9a6232, flatShading: true }), hoop = new THREE.MeshStandardMaterial({ color: 0x55505e, flatShading: true, metalness: 0.4 });
  const crateM = new THREE.MeshStandardMaterial({ color: 0xc08850, flatShading: true });
  const barrel = (x, y, z) => {
    const g = group(main, x, y, z);
    mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.0, 9), barrelM, 0, 0.5, 0, g);
    mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.5, 9), barrelM, 0, 0.5, 0, g);
    mesh(new THREE.TorusGeometry(0.47, 0.035, 3, 12), hoop, 0, 0.2, 0, g).rotation.x = Math.PI / 2;
    mesh(new THREE.TorusGeometry(0.47, 0.035, 3, 12), hoop, 0, 0.8, 0, g).rotation.x = Math.PI / 2;
  };
  const crate = (x, y, z, s = 1) => {
    const g = group(main, x, y, z); g.scale.setScalar(s); g.rotation.y = rand(-0.2, 0.2);
    mesh(new THREE.BoxGeometry(1, 1, 1), crateM, 0, 0.5, 0, g);
    for (const zz of [0.51, -0.51]) {
      const x1 = mesh(new THREE.BoxGeometry(1.3, 0.12, 0.04), woodD, 0, 0.5, zz, g); x1.rotation.z = 0.78;
      const x2 = mesh(new THREE.BoxGeometry(1.3, 0.12, 0.04), woodD, 0, 0.5, zz, g); x2.rotation.z = -0.78;
    }
    for (const [w, h, yy] of [[1.04, 0.1, 0.05], [1.04, 0.1, 0.95]]) mesh(new THREE.BoxGeometry(w, h, 1.04), woodD, 0, yy, 0, g);
  };
  crate(-7.8, 0, -1.6); crate(-6.8, 0, -1.7, 0.9); barrel(-8.2, 1, -1.6); barrel(-6.0, 0, -1.9); barrel(-7.4, 0, -0.6);
  crate(7.3, 0, -1.7); crate(7.3, 1, -1.7, 0.85); crate(6.2, 0, -1.6, 0.9); barrel(8.3, 0, -1.5); barrel(6.4, 0.9, -1.7);

  // ---- floating wooden platforms
  const plats = def.platforms.map((p) => { const g = platformMesh(p, 'wood'); g.position.set(p.x, p.y, 0); root.add(g); return g; });

  // ---- castle wall + towers
  const flags = [];
  const bg = group(root, 0, GY, -30);
  const WH = 13.5;
  mesh(rough(new THREE.BoxGeometry(80, WH, 2.5, 12, 4, 1), 0.18), stone, 0, WH / 2, 0, bg);
  for (let i = 0; i < 40; i++) if (i % 2 === 0) mesh(new THREE.BoxGeometry(1.5, 1.3, 2.6), stone, -39 + i * 2, WH + 0.65, 0, bg);
  // walkway lip under the crenellations
  mesh(new THREE.BoxGeometry(80, 0.5, 3), stoneD, 0, WH - 0.2, 0.2, bg);
  for (let i = 0; i < 70; i++) {
    const b = mesh(new THREE.BoxGeometry(rand(0.9, 1.6), rand(0.4, 0.6), 0.2), pick([stoneD, stoneL]), rand(-38, 38), rand(1, WH - 1.5), 1.28, bg); void b;
  }
  tower(bg, -15, 1.4, 3.2, 20, stone, stoneD, 0xd0493a, 0xd84040, flags);
  tower(bg, 11, 1.4, 3, 22, stone, stoneD, 0x3f6ed0, 0x3f6ed0, flags);
  tower(bg, 27, 1.0, 3, 19, stone, stoneD, 0x3f6ed0, 0xf0c030, flags);
  tower(bg, -32, 0.5, 3.4, 18, stone, stoneD, 0x3f6ed0, 0x3f6ed0, flags);
  // pennant banner "BRAWL ARENA"
  const bTex = bannerTexture([{ text: 'BRAWL', color: '#ffffff', size: 210, y: 0.28 }, { text: 'ARENA', color: '#ffd23a', size: 210, y: 0.56 }], {
    w: 640, h: 900, bg: '#3a5ac8',
    deco: (x, w, h) => {
      x.clearRect(0, 0, w, h);
      x.beginPath(); x.moveTo(0, 0); x.lineTo(w, 0); x.lineTo(w, h * 0.72); x.lineTo(w / 2, h); x.lineTo(0, h * 0.72); x.closePath();
      x.fillStyle = '#3a5ac8'; x.fill();
      x.lineWidth = 34; x.strokeStyle = '#e8b830'; x.stroke();
    },
  });
  const pen = mesh(new THREE.PlaneGeometry(6, 8.4), new THREE.MeshStandardMaterial({ map: bTex, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: bTex, emissiveIntensity: 0.2 }), 0, WH - 4.6, 1.45, bg);
  void pen;
  mesh(new THREE.CylinderGeometry(0.1, 0.1, 6.8, 6), woodD, 0, WH - 0.4, 1.5, bg).rotation.z = Math.PI / 2;

  // ---- side bleachers with crowd (+ sheep)
  const standM = new THREE.MeshStandardMaterial({ color: 0x9a6a3e, flatShading: true });
  const spots = [];
  const per = quality === 'low' ? 9 : 14;
  for (const side of [-1, 1]) {
    const st = group(root, side * 21, GY, -6);
    st.rotation.y = -side * 0.55;
    for (let r = 0; r < 5; r++) {
      mesh(new THREE.BoxGeometry(14, 0.5, 1.8), standM, 0, 1 + r * 1.3, 4 - r * 1.8, st);
      mesh(new THREE.BoxGeometry(14, 1 + r * 1.3, 0.3), woodD, 0, (1 + r * 1.3) / 2, 4.8 - r * 1.8, st);
    }
    st.updateMatrixWorld(true);
    for (let r = 0; r < 5; r++) for (let i = 0; i < per; i++) {
      if (side === 1 && r === 0 && i === 3) continue; // seat for the sheep
      const v = new THREE.Vector3(-6.5 + (i + rand(0.2, 0.8)) * (13 / per), 1.25 + r * 1.3, 4 - r * 1.8).applyMatrix4(st.matrixWorld);
      spots.push({ x: v.x, y: v.y, z: v.z, ry: -side * 0.55 + rand(-0.15, 0.15), s: rand(1.1, 1.35) });
    }
    if (side === 1) {
      const sv = new THREE.Vector3(-6.5 + 3.5 * (13 / per), 1.25, 4).applyMatrix4(st.matrixWorld);
      const sheep = group(root, sv.x, sv.y + 0.6, sv.z); sheep.rotation.y = -0.6;
      for (let k = 0; k < 6; k++) mesh(blob(0.55, 0.5, 0.5, 1, 0.15, k), new THREE.MeshStandardMaterial({ color: 0xf6f2ec, flatShading: true }), rand(-0.4, 0.4), rand(-0.2, 0.3), rand(-0.3, 0.3), sheep);
      mesh(blob(0.32, 0.36, 0.3, 1, 0.1), new THREE.MeshStandardMaterial({ color: 0x3a3436, flatShading: true }), -0.1, 0.2, 0.75, sheep);
      sheep.userData.dynamic = true; sheep.userData.y0 = sheep.position.y;
      root.userData.sheep = sheep;
    }
    bake(st);
  }
  const crowd = new Crowd(root, spots, 'human');
  // ---- hills, clouds
  const hillCols = [0x86c25a, 0x74b04c, 0x92cc66];
  for (let i = 0; i < 7; i++) mesh(blob(rand(16, 24), rand(7, 12), 10, 1, 0.18, i), new THREE.MeshStandardMaterial({ color: pick(hillCols), flatShading: true }), -66 + i * 22, GY + 2, -55 - rand(0, 10), root);
  const cloudM = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, emissive: 0xffeef4, emissiveIntensity: 0.35 });
  const clouds = [];
  for (let i = 0; i < 7; i++) {
    const c = group(root, rand(-50, 50), rand(16, 26), rand(-50, -36));
    c.userData.dynamic = true;
    for (let k = 0; k < 4; k++) mesh(blob(rand(1.8, 3), rand(1.3, 2), rand(1.5, 2.2), 1, 0.15, k + i * 4), cloudM, k * 2.2 - 3.3, k === 1 || k === 2 ? 0.8 : rand(-0.3, 0.2), rand(-0.6, 0.6), c);
    clouds.push(c);
  }
  bake(main); bake(bg); bake(ground); plats.forEach(bake);
  let t = 0;
  const sheep = root.userData.sheep;
  return {
    root, crowd, plats,
    update(dt, hype) {
      t += dt;
      crowd.update(dt, hype);
      for (const f of flags) {
        const pos = f.geometry.attributes.position, b0 = f.userData.base;
        for (let i = 0; i < pos.count; i++) { const x = b0[i * 3]; pos.setZ(i, Math.sin(t * 5 + x * 2.5) * 0.16 * x); }
        pos.needsUpdate = true;
      }
      for (const c of clouds) { c.position.x += dt * 0.6; if (c.position.x > 60) c.position.x = -60; }
      if (sheep) sheep.position.y = sheep.userData.y0 + Math.abs(Math.sin(t * 5)) * 0.35 * hype;
    },
  };
}

export function buildStage(scene, def, quality = 'high') {
  return def.id === 'quantum' ? buildQuantum(scene, def, quality) : buildCastle(scene, def, quality);
}

/** Moving-platform kinematics (positions shared by physics + visuals). */
export function platformPos(p, t) {
  if (!p.move) return { x: p.x, y: p.y };
  return { x: p.x + Math.sin(t * p.move.sp) * p.move.ax, y: p.y + Math.sin(t * p.move.sp * 2) * p.move.ay };
}
void damp;
