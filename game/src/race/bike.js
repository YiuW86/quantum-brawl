import * as THREE from 'three';
import { paint, shape, add, Builder, darker, Rig } from '../characters.js';
import { group, glowMat } from '../util.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Merge the direct painted-mesh children of a group per material (fewer draw calls). */
function bakeGroup(g, mats) {
  const buckets = new Map();
  for (const o of [...g.children]) {
    if (!o.isMesh || !mats.includes(o.material)) continue;
    o.updateMatrix();
    const geo = o.geometry.clone().applyMatrix4(o.matrix);
    if (!buckets.has(o.material)) buckets.set(o.material, []);
    buckets.get(o.material).push(geo);
    g.remove(o); o.geometry.dispose();
  }
  for (const [m, list] of buckets) g.add(new THREE.Mesh(list.length > 1 ? mergeGeometries(list) : list[0], m));
}

/** Bike paint jobs per racer: main colour, accent neon. */
export const BIKE_COLORS = {
  penguin: { main: 0x2b3350, accent: 0x4fe8ff, trim: 0xd8dbe6 },
  hamster: { main: 0xe0802e, accent: 0x22d3ee, trim: 0xf4e3c8 },
  duck: { main: 0xf2c230, accent: 0xff4fd8, trim: 0x3a3f55 },
  capybara: { main: 0x8c3a2c, accent: 0xffb02e, trim: 0x2e2e36 },
};

/** Sleek hub-less sci-fi motorbike (+Z forward), ~2.6 long. */
export function buildBike(id, paintHex) {
  const c = { ...BIKE_COLORS[id] };
  if (paintHex !== undefined && paintHex !== null) c.main = paintHex;
  const b = new Builder();
  const root = new THREE.Group();
  const neon = b.glow(c.accent, 2.4);
  const DARK = 0x1d2030;
  // main hull: stretched teardrop, accent stripe along the sides
  const hull = shape(0.34, 0.3, 1.15, 3, { sculpt: (x, y, z) => (1 - 0.35 * Math.max(0, z) * Math.max(0, z)) * (y < 0 ? 0.8 : 1) });
  add(root, paint(hull, (x, y, z) => (Math.abs(y) < 0.06 && Math.abs(x) > 0.2 ? c.accent : y > 0.12 ? c.main : y < -0.12 ? DARK : darker(c.main, 0.82)), 0.05), b.GLOSS, 0, 0.72, 0.05);
  // front fairing + windshield
  const fair = shape(0.3, 0.24, 0.55, 2, { sculpt: (x, y, z) => 1 - 0.45 * Math.max(0, z) });
  add(root, paint(fair, (x, y) => (y > 0.08 ? c.trim : c.main), 0.04), b.GLOSS, 0, 0.86, 0.95, -0.25);
  const ws = shape(0.22, 0.04, 0.32, 1);
  add(root, paint(ws, 0x7fe6ff, 0.03), b.glow(0x2a8cff, 0.5), 0, 1.06, 0.72, -0.55);
  // headlight
  add(root, paint(shape(0.16, 0.06, 0.05, 1), 0xffffff, 0), b.glow(0xffffff, 3), 0, 0.82, 1.42, 0.1);
  // seat + tail
  add(root, paint(shape(0.24, 0.08, 0.5, 2), DARK, 0.06), b.VC, 0, 1.0, -0.35);
  const tail = shape(0.28, 0.16, 0.5, 2, { sculpt: (x, y, z) => 1 + 0.3 * Math.max(0, -z) });
  add(root, paint(tail, (x, y) => (y > 0 ? c.main : c.trim), 0.05), b.GLOSS, 0, 0.92, -0.95, 0.2);
  // thruster nozzles with glow rings
  const flames = [];
  for (const sx of [-0.17, 0.17]) {
    const n = new THREE.CylinderGeometry(0.09, 0.12, 0.3, 10); n.rotateX(Math.PI / 2);
    add(root, paint(n, 0x5a6070), b.METAL, sx, 0.72, -1.2);
    const r = new THREE.TorusGeometry(0.1, 0.025, 4, 12);
    add(root, paint(r, c.accent), neon, sx, 0.72, -1.35);
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.9, 8), glowMat(c.accent, 0.85));
    f.rotation.x = -Math.PI / 2; f.position.set(sx, 0.72, -1.82); root.add(f);
    const f2 = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.5, 6), glowMat(0xffffff, 0.9));
    f2.rotation.x = -Math.PI / 2; f2.position.set(sx, 0.72, -1.6); root.add(f2);
    flames.push(f, f2);
  }
  // handlebars
  const bar = new THREE.CylinderGeometry(0.03, 0.03, 0.8, 6); bar.rotateZ(Math.PI / 2);
  add(root, paint(bar, 0x3a3f50), b.METAL, 0, 1.12, 0.55);
  for (const sx of [-0.4, 0.4]) add(root, paint(shape(0.05, 0.05, 0.1, 1), DARK), b.VC, sx, 1.12, 0.55);
  // hub-less neon wheels: outer tyre + glowing inner ring + fork arms
  const wheels = [];
  for (const [z, r] of [[0.95, 0.5], [-0.85, 0.55]]) {
    const w = group(root, 0, r, z);
    const tyre = new THREE.TorusGeometry(r - 0.07, 0.09, 8, 28); tyre.rotateY(Math.PI / 2);
    add(w, paint(tyre, 0x16181f, 0.08), b.VC);
    const ring = new THREE.TorusGeometry(r - 0.17, 0.03, 4, 28); ring.rotateY(Math.PI / 2);
    add(w, paint(ring, c.accent), neon);
    for (let i = 0; i < 6; i++) { const k = new THREE.BoxGeometry(0.06, 0.04, 0.1); const a = (i / 6) * Math.PI * 2; add(w, paint(k, 0x9aa0b0), b.METAL, 0, Math.sin(a) * (r - 0.03), Math.cos(a) * (r - 0.03), a); }
    wheels.push(w);
    const fork = new THREE.BoxGeometry(0.06, 0.12, 0.5);
    for (const sx of [-0.14, 0.14]) add(root, paint(fork, darker(c.main, 0.7)), b.METAL, sx, r + 0.18, z * 0.72, z > 0 ? -0.5 : 0.4);
  }
  // under-glow strip
  const ug = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 2.4), glowMat(c.accent, 0.35));
  ug.rotation.x = -Math.PI / 2; ug.position.y = 0.04; root.add(ug);
  // rocket pod (shown when the racer has rockets)
  const pod = group(root, 0.38, 0.9, -0.2);
  { const g = new THREE.CylinderGeometry(0.1, 0.1, 0.6, 8); g.rotateX(Math.PI / 2); add(pod, paint(g, 0x4a4f60), b.METAL); }
  for (const dy of [-0.04, 0.04]) { const g = new THREE.ConeGeometry(0.04, 0.12, 6); g.rotateX(Math.PI / 2); add(pod, paint(g, 0xff4d4d), b.GLOSS, 0, dy, 0.34); }
  // shield dome (hidden until used)
  const shield = new THREE.Group(); shield.position.y = 1.15; shield.scale.set(1.15, 1, 1.5); shield.visible = false; root.add(shield);
  shield.add(new THREE.Mesh(new THREE.IcosahedronGeometry(1.7, 2), new THREE.MeshBasicMaterial({ color: 0x4fe8ff, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false })));
  shield.add(new THREE.Mesh(new THREE.IcosahedronGeometry(1.72, 1), new THREE.MeshBasicMaterial({ color: 0x9af6ff, wireframe: true, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })));
  bakeGroup(root, b.mats); for (const w of wheels) bakeGroup(w, b.mats); bakeGroup(pod, b.mats);
  // rider: the brawler sits on the seat, leaning forward to the bars
  const rider = new Rig(id, 0.62);
  rider.root.position.set(0, 0.95, -0.38);
  root.add(rider.root);
  return { root, wheels, flames, pod, shield, rider, mats: b.mats, color: c, dispose() { rider.dispose(); root.traverse((o) => { if (o.isMesh && !rider.root.getObjectById(o.id)) { o.geometry.dispose(); if (o.material && !b.mats.includes(o.material)) o.material.dispose(); } }); for (const m of b.mats) m.dispose(); } };
}

/** Pose the rider (call after rider.update). */
export function poseRider(bk, lean = 0) {
  const r = bk.rider;
  r.body.rotation.x = 0.35;
  r.root.rotation.z = -lean * 0.5;
  const v = new THREE.Vector3();
  for (const a of r.parts.arms) {
    v.set(a.side * 0.25, -0.35, 1).normalize();
    a.sh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), v);
  }
  for (const f of r.parts.feet) f.visible = false;
}
