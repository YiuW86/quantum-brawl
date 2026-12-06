import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { blob, rough, group, mesh, glowMat, damp, lerp, clamp, TAU } from './util.js';

/* ---------------------------------------------------------------------------
 * Character roster. Gameplay numbers live here so the fighter code stays generic.
 * ------------------------------------------------------------------------ */
export const CHARACTERS = [
  {
    id: 'penguin', name: 'PINGO', title: 'Jetpack Rascal', color: '#38bdf8', color2: '#e11d48',
    desc: 'Rocket-boosted brawler. Lobs flaming fish and blasts sky-high with his jetpack.',
    stats: { power: 3, speed: 3, range: 3, weight: 3 },
    phys: { run: 7.6, air: 6.4, jump: 13.2, djump: 12.4, grav: 34, fall: 17, weight: 1.0 },
    moves: { shoot: 'Flaming Fish', special: 'Jet Boost' },
    voice: { base: 520, kind: 'squawk' },
  },
  {
    id: 'hamster', name: 'ZAPPY', title: 'Twin-Laser Maniac', color: '#fbbf24', color2: '#22d3ee',
    desc: 'Fast and frantic. Rapid-fire twin lasers and an electric dash.',
    stats: { power: 2, speed: 5, range: 4, weight: 2 },
    phys: { run: 8.8, air: 7.2, jump: 13.6, djump: 12.8, grav: 36, fall: 18, weight: 0.9 },
    moves: { shoot: 'Twin Lasers', special: 'Zap Dash' },
    voice: { base: 900, kind: 'squeak' },
  },
  {
    id: 'duck', name: 'SIR QUACK', title: 'Stone Sword Knight', color: '#facc15', color2: '#f97316',
    desc: 'Heavy hitter with the longest reach. Whirlwind slash carries him back to safety.',
    stats: { power: 5, speed: 2, range: 4, weight: 4 },
    phys: { run: 6.8, air: 5.8, jump: 12.6, djump: 11.8, grav: 34, fall: 16.5, weight: 1.12 },
    moves: { shoot: 'Rock Toss', special: 'Whirlwind' },
    voice: { base: 330, kind: 'quack' },
  },
  {
    id: 'capybara', name: 'KAPOW', title: 'Bazooka Boss', color: '#fb923c', color2: '#dc2626',
    desc: 'Slow, sturdy and explosive. Rockets pack a huge punch - even straight down.',
    stats: { power: 5, speed: 1, range: 5, weight: 5 },
    phys: { run: 6.2, air: 5.4, jump: 12.2, djump: 11.4, grav: 33, fall: 16, weight: 1.28 },
    moves: { shoot: 'Rocket', special: 'Rocket Jump' },
    voice: { base: 180, kind: 'grunt' },
  },
];
export const charById = (id) => CHARACTERS.find((c) => c.id === id);

/* ---------------------------------------------------------------------------
 * Model building: every part is a faceted mesh with per-face painted vertex
 * colours (crisp low-poly colour patches + subtle hand-painted variation).
 * ------------------------------------------------------------------------ */
const UP = new THREE.Vector3(0, -1, 0);
const tmpV = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const _c = new THREE.Color();

function hash(x, y, z) {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return h - Math.floor(h);
}

class Builder {
  constructor() {
    this.mats = [];
    this.VC = this.mk({ rough: 0.78 });
    this.METAL = this.mk({ rough: 0.42, metal: 0.45 });
    this.GLOSS = this.mk({ rough: 0.22 });
  }
  mk(o) {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: o.rough, metalness: o.metal ?? 0, emissive: o.emissive ?? 0x000000, emissiveIntensity: o.ei ?? 1 });
    m.userData.baseEmissive = new THREE.Color(o.emissive ?? 0x000000);
    m.userData.baseEI = o.ei ?? 1;
    this.mats.push(m);
    return m;
  }
  glow(color, ei = 1.8) { return this.mk({ rough: 0.4, emissive: color, ei }); }
}

/** Paint a geometry: col is a hex or fn(x,y,z,nx,ny,nz) -> hex (centroid in local units + face normal). */
function paint(g, col, jit = 0.07) {
  if (g.index) g = g.toNonIndexed();
  for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal') g.deleteAttribute(n);
  g.computeVertexNormals();
  const p = g.attributes.position, nr = g.attributes.normal;
  const colors = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i += 3) {
    const cx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3;
    const cy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
    const cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    const hex = typeof col === 'function' ? col(cx, cy, cz, nr.getX(i), nr.getY(i), nr.getZ(i)) : col;
    _c.set(hex);
    const k = 1 + (hash(cx * 50, cy * 50, cz * 50) - 0.5) * 2 * jit;
    for (let v = 0; v < 3; v++) { colors[(i + v) * 3] = _c.r * k; colors[(i + v) * 3 + 1] = _c.g * k; colors[(i + v) * 3 + 2] = _c.b * k; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

/** Faceted ellipsoid with optional sculpt(nx,ny,nz) -> radial scale and boxiness. */
function shape(rx, ry, rz, detail = 3, o = {}) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    let s = 1;
    if (o.box) { const q = o.box; s /= Math.pow(Math.pow(Math.abs(v.x), q) + Math.pow(Math.abs(v.y), q) + Math.pow(Math.abs(v.z), q), 1 / q); }
    if (o.sculpt) s *= o.sculpt(v.x, v.y, v.z);
    const j = 1 + (hash(Math.round(v.x * 1e3), Math.round(v.y * 1e3), Math.round(v.z * 1e3) + (o.seed ?? 0)) - 0.5) * 2 * (o.jit ?? 0.025);
    p.setXYZ(i, v.x * rx * s * j, v.y * ry * s * j, v.z * rz * s * j);
  }
  return g;
}

function add(parent, g, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

/** Big glossy googly eye; look = pupil offset (-1..1). */
function eye(parent, b, x, y, z, r, look = [0, 0], sideways = 0) {
  const g = group(parent, x, y, z);
  add(g, paint(shape(r, r, r * 0.9, 2), (cx, cy) => (cy < -r * 0.55 ? 0xdcdce8 : 0xffffff), 0.02), b.GLOSS);
  const pu = group(g, look[0] * r * 0.42, look[1] * r * 0.42, r * 0.8);
  add(pu, paint(shape(r * 0.34, r * 0.34, r * 0.2, 1), 0x0c0c12, 0), b.GLOSS);
  add(pu, paint(shape(r * 0.09, r * 0.09, r * 0.05, 0), 0xffffff, 0), b.GLOSS, -r * 0.1, r * 0.11, r * 0.12);
  g.rotation.y = sideways;
  g.userData.pupil = pu;
  return g;
}

/** Thick headband following the head + knot + two long fluttering tails. */
function bandana(parent, b, y, rx, rz, color, tilt = 0.15, zOff = 0, knotSide = 1) {
  const g = group(parent, 0, y, zOff);
  const col = (cx, cy) => (cy > 0.04 ? color : new THREE.Color(color).multiplyScalar(0.82).getHex());
  const band = new THREE.TorusGeometry(1, 0.085, 6, 28); band.rotateX(Math.PI / 2); band.scale(rx, 1.15, rz);
  add(g, paint(band, col, 0.1), b.VC);
  g.rotation.x = -tilt;
  const kx = knotSide * rx * 0.45, kz = -rz * 0.9;
  add(g, paint(shape(0.11, 0.09, 0.09, 1), color, 0.1), b.VC, kx, 0, kz, 0, 0, 0.5);
  add(g, paint(shape(0.08, 0.07, 0.07, 1), color, 0.1), b.VC, kx + knotSide * 0.1, 0.03, kz - 0.02, 0, 0, -0.4);
  const tails = [];
  for (let s = 0; s < 2; s++) {
    let prev = group(g, kx, 0.02 - s * 0.06, kz - 0.03);
    prev.rotation.y = knotSide * (s ? -0.3 : 0.6);
    const chain = [];
    for (let i = 0; i < 4; i++) {
      const seg = group(prev, 0, 0, i === 0 ? 0 : -0.15);
      const w = 0.13 - i * 0.018;
      const geo = new THREE.BoxGeometry(w, 0.035, 0.17, 2, 1, 2);
      if (i === 3) { const p = geo.attributes.position; for (let k = 0; k < p.count; k++) if (p.getZ(k) < 0) p.setZ(k, p.getZ(k) - (p.getX(k) > 0 ? 0.08 : 0.02)); }
      add(seg, paint(geo, i % 2 ? color : new THREE.Color(color).multiplyScalar(0.9).getHex(), 0.08), b.VC, 0, 0, -0.075);
      chain.push(seg);
      prev = seg;
    }
    tails.push({ chain, phase: s * 1.7 });
  }
  return { g, tails };
}

function cape(parent, b, y, z, w, h, color) {
  const root = group(parent, 0, y, z);
  const segs = [];
  let prev = root;
  const n = 4;
  for (let i = 0; i < n; i++) {
    const seg = group(prev, 0, i === 0 ? 0 : -h / n, 0);
    const ww = w * (1 + i * 0.14);
    const geo = new THREE.BoxGeometry(ww, h / n + 0.02, 0.05, 5, 1, 1);
    if (i === n - 1) {
      const p = geo.attributes.position;
      for (let k = 0; k < p.count; k++) if (p.getY(k) < 0) p.setY(k, p.getY(k) - Math.abs(Math.sin(p.getX(k) * 11 + 1)) * 0.22);
    }
    rough(geo, 0.04, 9 + i);
    add(seg, paint(geo, (cx, cy, cz) => (cz < 0 ? new THREE.Color(color).multiplyScalar(0.78).getHex() : color), 0.1), b.VC, 0, -h / n / 2, 0);
    segs.push(seg);
    prev = seg;
  }
  return segs;
}

function makeArm(parent, b, side, x, y, z, len, thick, color, handColor) {
  const sh = group(parent, x, y, z);
  const m = add(sh, paint(shape(thick, len * 0.55, thick, 2), color, 0.08), b.VC, 0, -len * 0.42, 0);
  if (handColor) add(sh, paint(shape(thick * 0.85, thick * 0.7, thick * 0.85, 1), handColor, 0.06), b.VC, 0, -len * 0.9, 0.02);
  const hand = group(sh, 0, -len * 0.92, 0);
  return { sh, hand, mesh: m, side, q: new THREE.Quaternion() };
}

function strapLoop(parent, b, r, y, rotX, rotY, color, scaleY = 0.9) {
  const t = new THREE.TorusGeometry(r, 0.04, 4, 24); t.scale(1, 1, 1.0);
  const m = add(parent, paint(t, color, 0.08), b.VC, 0, y, 0, rotX, rotY, 0);
  m.scale.set(1, scaleY, 1);
  return m;
}

function foot(parent, b, x, color, toes = true) {
  const f = add(parent, paint(shape(0.17, 0.07, 0.22, 1), color, 0.06), b.VC, x, 0.06, 0.12);
  if (toes) for (const tx of [-0.09, 0, 0.09]) add(f, paint(shape(0.06, 0.05, 0.07, 0), color, 0.06), b.VC, tx, -0.01, 0.2);
  return f;
}

const darker = (hex, k = 0.8) => new THREE.Color(hex).multiplyScalar(k).getHex();

/* --------------------------------- PENGUIN -------------------------------- */
function buildPenguin(b, body) {
  const DARK = 0x4a5168, WHITE = 0xe9e7f1, WHITE2 = 0xd6d3e3, ORANGE = 0xf2962c, RED = 0xc4312c, STEEL = 0x8e96a8, STEELD = 0x555c70;
  // egg body; white face + belly painted on
  const bg = shape(0.62, 0.92, 0.58, 3, { sculpt: (x, y) => 1 + 0.1 * -y - 0.06 * Math.max(0, y - 0.4) });
  add(body, paint(bg, (x, y, z) => {
    const nx = x / 0.62, ny = y / 0.92, nz = z / 0.58;
    const belly = ny < 0.28 && nz > 0.12 + 0.6 * Math.pow(Math.abs(nx), 1.3) - Math.min(0, ny) * 0.3;
    if (!belly) return ny > 0.55 ? darker(DARK, 0.85) : DARK;
    return ny < -0.4 ? WHITE2 : WHITE;
  }, 0.07), b.VC, 0, 0.92, 0);
  // beak (pointed, slightly open)
  const up = shape(0.17, 0.1, 0.28, 2, { sculpt: (x, y, z) => 1 - 0.55 * Math.max(0, z) });
  add(body, paint(up, (x, y) => (y > 0 ? ORANGE : darker(ORANGE, 0.88)), 0.05), b.VC, 0, 1.33, 0.6, 0.15);
  const lo = shape(0.12, 0.06, 0.2, 1, { sculpt: (x, y, z) => 1 - 0.5 * Math.max(0, z) });
  add(body, paint(lo, darker(ORANGE, 0.8), 0.05), b.VC, 0, 1.23, 0.58, 0.35);
  const eyes = [eye(body, b, -0.22, 1.52, 0.42, 0.2, [0.55, -0.2], -0.35), eye(body, b, 0.23, 1.5, 0.42, 0.21, [-0.3, 0.45], 0.35)];
  const bd = bandana(body, b, 1.69, 0.4, 0.38, RED, 0.2, -0.03, -1);
  // tattered scarf
  const sc = new THREE.TorusGeometry(0.6, 0.12, 6, 20); sc.rotateX(Math.PI / 2);
  add(body, paint(rough(sc, 0.05, 4), (x, y) => (y > 0 ? RED : darker(RED, 0.8)), 0.1), b.VC, 0, 1.12, 0.02, 0.12);
  const st = new THREE.BoxGeometry(0.28, 0.42, 0.06, 3, 2, 1);
  { const p = st.attributes.position; for (let k = 0; k < p.count; k++) if (p.getY(k) < 0) p.setY(k, p.getY(k) - Math.abs(Math.sin(p.getX(k) * 20)) * 0.1); }
  add(body, paint(st, RED, 0.1), b.VC, 0.3, 0.9, 0.54, -0.2, 0.3, -0.25);
  // crossed straps with buckles
  strapLoop(body, b, 0.62, 0.72, Math.PI / 2 - 0.25, 0.55, 0x4d4642);
  strapLoop(body, b, 0.63, 0.62, Math.PI / 2 + 0.3, -0.4, 0x4d4642);
  add(body, paint(new THREE.BoxGeometry(0.12, 0.1, 0.05), 0xa8a8b0), b.METAL, 0.05, 0.66, 0.6);
  // jetpack
  const jp = group(body, 0, 1.0, -0.52);
  add(jp, paint(rough(new THREE.BoxGeometry(0.66, 0.66, 0.34, 3, 3, 2), 0.05), (x, y, z) => (z < -0.1 ? darker(STEEL, 0.9) : STEEL), 0.06), b.METAL);
  add(jp, paint(new THREE.BoxGeometry(0.44, 0.16, 0.1), STEELD), b.METAL, 0, 0.18, -0.2);
  add(jp, paint(new THREE.BoxGeometry(0.44, 0.08, 0.1), STEELD), b.METAL, 0, -0.05, -0.2);
  for (const sx of [-0.33, 0.33]) add(jp, paint(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 6), STEELD), b.METAL, sx, 0, -0.05);
  const flames = [];
  for (const sx of [-0.2, 0.2]) {
    add(jp, paint(new THREE.CylinderGeometry(0.11, 0.14, 0.24, 8), STEELD), b.METAL, sx, -0.42, -0.05);
    add(jp, paint(new THREE.TorusGeometry(0.13, 0.03, 4, 10), 0xff8a3a), b.glow(0xff6a1a, 1.2), sx, -0.54, -0.05, Math.PI / 2);
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.65, 8), glowMat(0xffa030, 0.9));
    f.rotation.x = Math.PI; f.position.set(sx, -0.8, -0.05); jp.add(f);
    const f2 = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.38, 6), glowMat(0xfff0b0, 1));
    f2.rotation.x = Math.PI; f2.position.set(sx, -0.66, -0.05); jp.add(f2);
    flames.push(f, f2);
  }
  const capeSegs = cape(body, b, 1.12, -0.36, 0.66, 0.85, 0xb9302a);
  const armL = makeArm(body, b, -1, -0.58, 1.02, 0.08, 0.5, 0.14, DARK);
  const armR = makeArm(body, b, 1, 0.58, 1.02, 0.08, 0.5, 0.14, DARK);
  for (const a of [armL, armR]) {
    add(a.sh, paint(shape(0.2, 0.15, 0.2, 2), STEEL, 0.06), b.METAL, 0, -0.05, 0); // shoulder pad
    add(a.sh, paint(rough(new THREE.CylinderGeometry(0.17, 0.2, 0.34, 8, 2), 0.03), (x, y) => (Math.abs(y) < 0.04 ? STEELD : STEEL), 0.06), b.METAL, 0, -0.33, 0);
    add(a.sh, paint(new THREE.TorusGeometry(0.19, 0.035, 4, 10), STEELD), b.METAL, 0, -0.2, 0, Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const c = add(a.hand, paint(new THREE.ConeGeometry(0.045, 0.2, 5), 0xc8342c, 0.05), b.GLOSS, (i - 1.5) * 0.075, -0.06, 0.04, Math.PI + 0.25, 0, 0);
      void c;
    }
  }
  const feet = [foot(body, b, -0.24, ORANGE), foot(body, b, 0.24, ORANGE)];
  return { eyes, tails: bd.tails, cape: capeSegs, arms: [armL, armR], feet, flames, jet: jp };
}

/* --------------------------------- HAMSTER -------------------------------- */
function blaster(parent, b) {
  const g = group(parent, 0, 0, 0);
  const M = 0x7d8596, D = 0x3d4250;
  const glow = b.glow(0x22d3ee, 2.2);
  add(g, paint(new THREE.CylinderGeometry(0.14, 0.15, 0.46, 10), M, 0.05), b.METAL, 0, -0.12, 0);
  for (let i = 0; i < 4; i++) add(g, paint(new THREE.TorusGeometry(0.145, 0.04, 5, 12), 0x8af4ff, 0), glow, 0, 0.04 - i * 0.1, 0, Math.PI / 2);
  add(g, paint(new THREE.CylinderGeometry(0.18, 0.18, 0.08, 10), D), b.METAL, 0, 0.12, 0);
  add(g, paint(new THREE.CylinderGeometry(0.17, 0.17, 0.08, 10), D), b.METAL, 0, -0.36, 0);
  add(g, paint(new THREE.CylinderGeometry(0.085, 0.1, 0.24, 8), D), b.METAL, 0, -0.5, 0);
  add(g, paint(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 8), 0xb8faff, 0), glow, 0, -0.63, 0);
  add(g, paint(new THREE.BoxGeometry(0.22, 0.22, 0.2), D), b.METAL, 0, 0.08, 0.14);
  add(g, paint(new THREE.BoxGeometry(0.06, 0.3, 0.06), M), b.METAL, 0.16, -0.1, 0.05);
  const muzzle = group(g, 0, -0.68, 0);
  return { g, muzzle };
}

function buildHamster(b, body) {
  const FUR = 0xdb8a3e, FUR2 = 0xc8762f, CREAM = 0xf4e3c8, PINK = 0xf0a0a6, MOUTH = 0x5a1a1e;
  const bg = shape(0.62, 0.66, 0.56, 3, { sculpt: (x, y) => 1 + 0.1 * -y });
  add(body, paint(bg, (x, y, z) => {
    const nx = x / 0.62, ny = y / 0.66, nz = z / 0.56;
    if (nz > 0.05 + 0.45 * Math.abs(nx) && ny < 0.7) return CREAM;
    return ny > 0.4 ? FUR2 : FUR;
  }), b.VC, 0, 0.72, 0);
  const hg = shape(0.6, 0.54, 0.54, 3, { sculpt: (x, y) => 1 + 0.05 * -y });
  add(body, paint(hg, (x, y, z) => {
    const nx = x / 0.6, ny = y / 0.54, nz = z / 0.54;
    if ((nz > 0.25 && ny < 0.15) || (nz > 0.55 && ny < 0.5 && Math.abs(nx) < 0.55)) return CREAM;
    if (ny < -0.45) return CREAM;
    return ny > 0.6 ? FUR2 : FUR;
  }), b.VC, 0, 1.4, 0.02);
  for (const sx of [-1, 1]) add(body, paint(shape(0.22, 0.18, 0.2, 2), CREAM, 0.05), b.VC, sx * 0.3, 1.24, 0.28);
  // ears
  for (const sx of [-1, 1]) {
    add(body, paint(shape(0.18, 0.2, 0.08, 2), FUR, 0.06), b.VC, sx * 0.37, 1.84, -0.04, 0, 0, -sx * 0.35);
    add(body, paint(shape(0.11, 0.13, 0.04, 1), PINK, 0.05), b.VC, sx * 0.37, 1.83, 0.02, 0, 0, -sx * 0.35);
  }
  // spiky hair tuft
  for (let i = 0; i < 5; i++) add(body, paint(new THREE.ConeGeometry(0.075, 0.26, 5), i % 2 ? FUR : FUR2, 0.06), b.VC, -0.14 + i * 0.07, 1.9, 0.08, 0.35, 0, (i - 2) * 0.35);
  // face: nose, wide open mouth, buck teeth
  add(body, paint(shape(0.08, 0.055, 0.06, 1), 0xe07a86, 0.05), b.GLOSS, 0, 1.37, 0.6);
  add(body, paint(shape(0.22, 0.17, 0.1, 2), MOUTH, 0.05), b.VC, 0, 1.13, 0.5, 0.1);
  add(body, paint(shape(0.13, 0.06, 0.07, 1), 0xf07a90, 0.05), b.VC, 0, 1.06, 0.55);
  for (const sx of [-1, 1]) add(body, paint(rough(new THREE.BoxGeometry(0.085, 0.12, 0.04), 0.01), 0xffffff, 0.02), b.GLOSS, sx * 0.048, 1.25, 0.58);
  const eyes = [eye(body, b, -0.22, 1.54, 0.42, 0.2, [0.45, 0.25], -0.3), eye(body, b, 0.23, 1.53, 0.42, 0.21, [-0.5, -0.15], 0.3)];
  const bd = bandana(body, b, 1.7, 0.5, 0.46, 0xb5452e, 0.25, 0.02, -1);
  strapLoop(body, b, 0.62, 0.74, Math.PI / 2 - 0.15, 0.6, 0x6b4a33);
  add(body, paint(new THREE.BoxGeometry(0.16, 0.12, 0.06), 0x9a9aa4), b.METAL, 0.27, 0.95, 0.5, 0, 0.4, 0);
  const armL = makeArm(body, b, -1, -0.57, 0.98, 0.06, 0.42, 0.14, FUR, PINK);
  const armR = makeArm(body, b, 1, 0.57, 0.98, 0.06, 0.42, 0.14, FUR, PINK);
  const gL = blaster(armL.hand, b), gR = blaster(armR.hand, b);
  const feet = [foot(body, b, -0.24, PINK), foot(body, b, 0.24, PINK)];
  return { eyes, tails: bd.tails, arms: [armL, armR], feet, guns: [gL, gR] };
}

/* ----------------------------------- DUCK --------------------------------- */
function buildDuck(b, body) {
  const Y = 0xf4c430, Y2 = 0xe3ad20, OR = 0xf08c1c, MOUTH = 0x6a1e16, PINK = 0xe86f7a;
  add(body, paint(shape(0.64, 0.68, 0.6, 3, { sculpt: (x, y) => 1 + 0.08 * -y }), (x, y) => (y < -0.4 ? Y2 : Y), 0.08), b.VC, 0, 0.78, 0);
  add(body, paint(shape(0.55, 0.52, 0.53, 3), (x, y) => (y > 0.42 ? darker(Y, 0.95) : Y), 0.08), b.VC, 0, 1.44, 0.03);
  // curly head tuft
  for (let i = 0; i < 3; i++) add(body, paint(new THREE.ConeGeometry(0.1 - i * 0.015, 0.42 - i * 0.08, 6), Y, 0.06), b.VC, 0.02 + i * 0.06, 2.0 - i * 0.03, -0.04 - i * 0.05, -0.35 - i * 0.25, 0, -0.25 - i * 0.2);
  // big open bill
  add(body, paint(shape(0.34, 0.1, 0.31, 2, { sculpt: (x, y, z) => 1 - 0.15 * Math.max(0, z) }), (x, y) => (y > 0 ? OR : darker(OR, 0.85)), 0.05), b.VC, 0, 1.38, 0.47, -0.22);
  add(body, paint(shape(0.29, 0.08, 0.26, 2), darker(OR, 0.82), 0.05), b.VC, 0, 1.12, 0.45, 0.35);
  add(body, paint(shape(0.24, 0.13, 0.14, 2), MOUTH, 0.04), b.VC, 0, 1.24, 0.5);
  add(body, paint(shape(0.15, 0.06, 0.1, 1), PINK, 0.05), b.VC, 0, 1.17, 0.56);
  const eyes = [eye(body, b, -0.22, 1.62, 0.37, 0.21, [0.4, -0.1], -0.3), eye(body, b, 0.23, 1.61, 0.37, 0.21, [-0.15, 0.3], 0.3)];
  const bd = bandana(body, b, 1.76, 0.46, 0.43, 0xb73a25, 0.22, -0.02, -1);
  // shoulder pauldron + chest strap + emblem
  add(body, paint(shape(0.26, 0.12, 0.26, 2), 0x9aa0aa, 0.06), b.METAL, -0.5, 1.12, 0.12, 0, 0, 0.45);
  add(body, paint(shape(0.2, 0.08, 0.2, 1), 0x7a808a, 0.06), b.METAL, -0.55, 1.03, 0.14, 0, 0, 0.6);
  strapLoop(body, b, 0.63, 0.82, Math.PI / 2 + 0.35, 0.4, 0x6b4a33);
  add(body, paint(shape(0.16, 0.14, 0.06, 1), 0xa0a6b0, 0.06), b.METAL, 0.06, 1.0, 0.55, 0, 0, 0.3);
  add(body, paint(shape(0.06, 0.06, 0.04, 0), 0xb03030, 0), b.GLOSS, 0.06, 1.0, 0.6);
  const armL = makeArm(body, b, -1, -0.6, 0.98, 0.0, 0.44, 0.16, Y2);
  const armR = makeArm(body, b, 1, 0.6, 0.98, 0.0, 0.44, 0.16, Y2);
  for (const a of [armL, armR]) for (let i = 0; i < 3; i++) add(a.sh, paint(new THREE.ConeGeometry(0.06, 0.18, 4), Y2, 0.06), b.VC, (i - 1) * 0.07, -0.46, -0.02, Math.PI);
  // stone sword along hand -Y
  const sword = group(armR.hand, 0, 0, 0);
  const STONE = 0xa8a9ab, WOOD = 0x7a4a2a;
  add(sword, paint(rough(new THREE.CylinderGeometry(0.055, 0.055, 0.32, 6), 0.015), (x, y) => (Math.sin(y * 40) > 0 ? WOOD : darker(WOOD, 0.75)), 0), b.VC, 0, 0.06, 0);
  add(sword, paint(shape(0.08, 0.08, 0.08, 1), darker(WOOD, 0.8)), b.VC, 0, 0.24, 0);
  add(sword, paint(rough(new THREE.BoxGeometry(0.48, 0.1, 0.15), 0.03), WOOD, 0.08), b.VC, 0, -0.12, 0);
  const bladeGeo = new THREE.BoxGeometry(0.32, 1.4, 0.1, 3, 8, 1);
  { const p = bladeGeo.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < -0.5) p.setX(i, p.getX(i) * (0.35 + 0.65 * (0.7 + y) / 0.2 * 0)); if (y < -0.62) p.setX(i, p.getX(i) * 0.3); if (Math.abs(p.getX(i)) > 0.1) p.setZ(i, p.getZ(i) * 0.45); } }
  rough(bladeGeo, 0.07, 31);
  const blade = add(sword, paint(bladeGeo, (x, y, z) => (Math.abs(x) > 0.12 ? 0xc2c3c5 : hash(Math.round(y * 6), 1, 2) > 0.8 ? 0x8a8b8e : STONE), 0.1), b.VC, 0, -0.88, 0);
  const trail = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 1.3), glowMat(0xffffff, 0));
  trail.position.y = -0.88; sword.add(trail);
  const feet = [foot(body, b, -0.25, OR), foot(body, b, 0.25, OR)];
  return { eyes, tails: bd.tails, arms: [armL, armR], feet, sword, blade, swordTrail: trail };
}

/* --------------------------------- CAPYBARA ------------------------------- */
function buildCapybara(b, body) {
  const FUR = 0xb07c58, FUR2 = 0x9a6847, FUR3 = 0xbf8f6c, SN = 0x8c5d40, DARK = 0x3a1d12, RED = 0xb8322c;
  const furFn = (x, y, z) => (hash(Math.round(x * 8), Math.round(y * 8), Math.round(z * 8)) > 0.7 ? FUR2 : FUR);
  add(body, paint(shape(0.62, 0.9, 0.56, 3, { sculpt: (x, y) => 1 + 0.12 * -y, box: 2.3 }), (x, y, z) => (z > 0.3 && y < 0.2 ? FUR3 : furFn(x, y, z)), 0.07), b.VC, 0, 0.94, 0);
  // long rounded capybara head pointing forward
  add(body, paint(shape(0.4, 0.36, 0.6, 3, { box: 2.5, sculpt: (x, y, z) => 1 - 0.08 * Math.max(0, z) }), (x, y, z) => (z > 0.35 ? SN : furFn(x, y, z)), 0.07), b.VC, 0, 1.74, 0.16, 0.12);
  for (const sx of [-1, 1]) add(body, paint(shape(0.055, 0.04, 0.03, 0), DARK, 0), b.VC, sx * 0.1, 1.76, 0.77);
  add(body, paint(shape(0.17, 0.12, 0.08, 2), 0x4a1810, 0.04), b.VC, 0, 1.56, 0.66, 0.35);
  add(body, paint(shape(0.1, 0.045, 0.05, 1), 0xe0707a, 0.04), b.VC, 0, 1.51, 0.68, 0.35);
  for (const sx of [-1, 1]) add(body, paint(rough(new THREE.BoxGeometry(0.08, 0.13, 0.04), 0.01), 0xf6f2e8, 0.02), b.GLOSS, sx * 0.045, 1.63, 0.74, 0.3);
  for (const sx of [-1, 1]) add(body, paint(shape(0.1, 0.09, 0.06, 1), SN, 0.06), b.VC, sx * 0.3, 2.06, -0.16, 0, 0, -sx * 0.4);
  for (let i = 0; i < 4; i++) add(body, paint(new THREE.ConeGeometry(0.05, 0.18, 4), FUR2, 0.06), b.VC, -0.09 + i * 0.06, 2.1, -0.05, 0.2, 0, (i - 1.5) * 0.45);
  const eyes = [eye(body, b, -0.3, 1.88, 0.3, 0.14, [0.5, 0.2], -0.6), eye(body, b, 0.31, 1.88, 0.3, 0.14, [-0.2, -0.1], 0.6)];
  const bd = bandana(body, b, 1.96, 0.41, 0.5, RED, 0.3, 0.06, -1);
  const sc = new THREE.TorusGeometry(0.5, 0.12, 6, 20); sc.rotateX(Math.PI / 2);
  add(body, paint(rough(sc, 0.05, 6), (x, y) => (y > 0 ? RED : darker(RED, 0.8)), 0.1), b.VC, 0, 1.38, 0.03, 0.1);
  const capeSegs = cape(body, b, 1.38, -0.42, 0.78, 1.2, 0xb02a26);
  const armL = makeArm(body, b, -1, -0.58, 1.2, 0.12, 0.44, 0.15, FUR2, SN);
  const armR = makeArm(body, b, 1, 0.58, 1.2, 0.12, 0.44, 0.15, FUR2, SN);
  // bazooka on an aim pivot at chest height, barrel along +Z
  const aim = group(body, 0, 1.2, 0.42);
  aim.scale.setScalar(1.25);
  const MT = 0x6f6458, RUST = 0x8a5a3c, GOLD = 0xb59a4a, BLK = 0x2e2e32;
  const cyl = (r1, r2, h, col, z, y = 0, seg = 10) => { const g = new THREE.CylinderGeometry(r1, r2, h, seg); g.rotateX(Math.PI / 2); return add(aim, paint(g, col, 0.06), b.METAL, 0, y, z); };
  cyl(0.14, 0.14, 1.5, RUST, 0.15);
  cyl(0.18, 0.21, 0.32, MT, -0.62);
  cyl(0.17, 0.17, 0.1, BLK, -0.42);
  cyl(0.18, 0.15, 0.22, MT, 0.86);
  cyl(0.15, 0.15, 0.06, BLK, 0.5);
  cyl(0.055, 0.065, 0.36, BLK, 0.05, 0.24, 8);
  cyl(0.065, 0.065, 0.03, 0x60d0ff, 0.24, 0.24, 8);
  add(aim, paint(new THREE.BoxGeometry(0.06, 0.18, 0.06), BLK), b.METAL, 0, 0.15, 0.05);
  add(aim, paint(new THREE.BoxGeometry(0.08, 0.24, 0.1), BLK), b.METAL, 0, -0.21, 0.08, 0.2);
  add(aim, paint(new THREE.BoxGeometry(0.08, 0.2, 0.1), BLK), b.METAL, 0, -0.2, -0.3, -0.15);
  const warhead = group(aim, 0, 0, 1.05);
  { const g = new THREE.ConeGeometry(0.18, 0.55, 8); g.rotateX(Math.PI / 2); add(warhead, paint(g, GOLD, 0.06), b.METAL, 0, 0, 0.27); }
  { const g = new THREE.CylinderGeometry(0.18, 0.12, 0.16, 8); g.rotateX(Math.PI / 2); add(warhead, paint(g, darker(GOLD, 0.85), 0.06), b.METAL); }
  const muzzle = group(aim, 0, 0, 1.15);
  const feet = [foot(body, b, -0.25, FUR2), foot(body, b, 0.25, FUR2)];
  return { eyes, tails: bd.tails, cape: capeSegs, arms: [armL, armR], feet, aim, warhead, muzzle };
}

const BUILDERS = { penguin: buildPenguin, hamster: buildHamster, duck: buildDuck, capybara: buildCapybara };


/* ---------------------------------------------------------------------------
 * Rig: procedural animation of a character model.
 * ------------------------------------------------------------------------ */
const SHOULDER_Y = 1.0;
const dirs = {
  down: new THREE.Vector3(0, -1, 0),
};

export class Rig {
  constructor(id, scale = 1) {
    this.id = id;
    const b = new Builder();
    this.root = new THREE.Group();
    this.spin = group(this.root, 0, 0.9, 0);
    this.squash = group(this.spin, 0, -0.9, 0);
    this.face = group(this.squash);
    this.body = group(this.face);
    this.parts = BUILDERS[id](b, this.body);
    this.mats = b.mats;
    this.bakeBody();
    this.root.scale.setScalar(scale);
    this.root.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    this.t = Math.random() * 10;
    this.yaw = 0;
    this.sq = 1; this.sqv = 0;
    this.flashT = 0;
    this.flipAngle = 0;
    this.blink = 2;
    // shield bubble
    this.bubble = new THREE.Mesh(new THREE.IcosahedronGeometry(1.05, 1), glowMat(0x66ccff, 0.35));
    this.bubble.position.y = 0.9;
    this.bubble.visible = false;
    this.root.add(this.bubble);
    // blob shadow
    const sh = new THREE.Mesh(new THREE.CircleGeometry(0.62, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2;
    this.shadow = sh;
    for (const a of this.parts.arms) a.sh.quaternion.setFromUnitVectors(UP, new THREE.Vector3(a.side * 0.4, -0.9, 0.1).normalize());
  }

  /** Merge the static meshes directly under the body (fewer draw calls per fighter). */
  bakeBody() {
    const feet = new Set(this.parts.feet);
    const buckets = new Map();
    for (const o of [...this.body.children]) {
      if (!o.isMesh || feet.has(o)) continue;
      o.updateMatrix();
      let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal' && n !== 'color') g.deleteAttribute(n);
      if (!g.attributes.color) { const c = new Float32Array(g.attributes.position.count * 3).fill(1); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
      g.applyMatrix4(o.matrix);
      if (!buckets.has(o.material)) buckets.set(o.material, []);
      buckets.get(o.material).push(g);
      this.body.remove(o);
      o.geometry.dispose();
    }
    for (const [m, list] of buckets) {
      const merged = list.length === 1 ? list[0] : mergeGeometries(list);
      this.body.add(new THREE.Mesh(merged, m));
    }
  }

  setBubbleColor(c) { this.bubble.material.color.set(c); }

  flash(t = 0.12) { this.flashT = t; }
  land(power = 1) { this.sqv -= 3.5 * power; }
  stretch(power = 1) { this.sqv += 3 * power; }

  aimArm(arm, x, y, z, k, dt) {
    tmpV.set(x, y, z).normalize();
    tmpQ.setFromUnitVectors(UP, tmpV);
    arm.sh.quaternion.slerp(tmpQ, 1 - Math.exp(-k * dt));
  }

  /** s: animation state supplied by the fighter */
  update(dt, s) {
    this.t += dt;
    const t = this.t, P = this.parts, f = s.facing;
    // ---- yaw / facing (3/4 view toward camera)
    let yawTarget = f * 0.62;
    if (s.anim === 'victory' || s.anim === 'showcase') yawTarget = s.yawOverride ?? 0.25 * f;
    if (s.anim === 'special' && this.id === 'duck') {
      this.yaw += dt * 28;
    } else {
      // unwrap duck spin
      if (Math.abs(this.yaw - yawTarget) > Math.PI) { const d = this.yaw - yawTarget; this.yaw = yawTarget + ((((d + Math.PI) % TAU) + TAU) % TAU) - Math.PI; }
      this.yaw = damp(this.yaw, yawTarget, 16, dt);
    }
    this.face.rotation.y = this.yaw;
    const th = this.yaw;
    // forward vector in face-local space (points toward world facing dir)
    const fx = f * Math.cos(th), fz = f * Math.sin(th) * (Math.abs(Math.sin(th)) > 0.01 ? Math.sign(Math.sin(th)) * f : 1);
    const fwd = { x: f * Math.cos(th), z: Math.abs(Math.sin(th)) };
    void fx; void fz;

    // ---- squash & stretch spring
    this.sqv += (1 - this.sq) * 220 * dt;
    this.sqv *= Math.exp(-14 * dt);
    this.sq += this.sqv * dt;
    let sy = clamp(this.sq, 0.7, 1.3);
    if (s.anim === 'jump') sy *= 1.06;
    if (s.anim === 'shield') sy *= 0.92;
    this.squash.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));

    // ---- flips / tumble / lean
    let rz = 0;
    if (s.anim === 'djump') {
      this.flipAngle = -f * TAU * clamp(s.animT / 0.38, 0, 1);
      rz = this.flipAngle;
    } else if (s.anim === 'tumble') {
      this.flipAngle += -f * dt * clamp(Math.hypot(s.vx, s.vy) * 0.7, 4, 16);
      rz = this.flipAngle;
    } else if (s.anim === 'air' && s.move === 'nair') {
      rz = -f * TAU * clamp(s.animT / 0.32, 0, 1);
    } else {
      this.flipAngle = 0;
      if (s.anim === 'run') rz = -f * 0.14;
      else if (s.anim === 'dash' ) rz = -f * 0.5;
      else if (s.anim === 'hurt') rz = f * 0.35;
      else if (s.anim === 'attack' && s.move === 'ftilt') rz = -f * 0.25 * Math.sin(clamp(s.animP, 0, 1) * Math.PI);
    }
    this.spin.rotation.z = damp(this.spin.rotation.z, rz, s.anim === 'djump' || s.anim === 'tumble' || s.move === 'nair' ? 1000 : 14, dt);

    // ---- body bob
    let bob = 0;
    if (s.anim === 'idle' || s.anim === 'showcase') bob = Math.sin(t * 3.2) * 0.025;
    if (s.anim === 'run') bob = Math.abs(Math.sin(t * 13)) * 0.09;
    if (s.anim === 'victory') bob = Math.abs(Math.sin(t * 6)) * 0.35;
    this.body.position.y = bob;
    this.body.rotation.x = s.anim === 'run' ? 0.08 : 0;

    // ---- feet
    const [fl, fr] = P.feet;
    if (s.anim === 'run') {
      const c = t * 13;
      fl.position.y = 0.05 + Math.max(0, Math.sin(c)) * 0.18; fr.position.y = 0.05 + Math.max(0, -Math.sin(c)) * 0.18;
      fl.position.z = 0.12 + Math.cos(c) * 0.2; fr.position.z = 0.12 - Math.cos(c) * 0.2;
    } else if (!s.grounded) {
      fl.position.y = damp(fl.position.y, 0.0, 10, dt); fr.position.y = damp(fr.position.y, 0.12, 10, dt);
      fl.position.z = damp(fl.position.z, 0.2, 10, dt); fr.position.z = damp(fr.position.z, 0.0, 10, dt);
    } else {
      for (const ft of P.feet) { ft.position.y = damp(ft.position.y, 0.05, 14, dt); ft.position.z = damp(ft.position.z, 0.12, 14, dt); }
    }

    // ---- arms
    const [aL, aR] = P.arms;
    const front = f > 0 ? aR : aL, back = f > 0 ? aL : aR;
    const k = 22;
    const p = clamp(s.animP ?? 0, 0, 1);
    const ext = Math.sin(Math.min(1, p * 1.6) * Math.PI * 0.5);
    const idleArms = () => {
      if (this.id === 'hamster') {
        const w = Math.sin(t * 3) * 0.05;
        this.aimArm(aL, -0.5, -0.35 + w, 0.8, 10, dt); this.aimArm(aR, 0.5, -0.35 - w, 0.8, 10, dt);
      } else if (this.id === 'capybara') {
        this.aimArm(aL, 0.1, -0.5, 0.9, 10, dt); this.aimArm(aR, 0.1, -0.4, 0.9, 10, dt);
      } else if (this.id === 'duck') {
        this.aimArm(aR, 0.5, 0.75, 0.3, 10, dt); this.aimArm(aL, -0.45, -0.6, 0.5, 10, dt);
      } else {
        const w = Math.sin(t * 3.2) * 0.1;
        this.aimArm(aL, -0.55, -0.8 + w, 0.25, 10, dt); this.aimArm(aR, 0.55, -0.8 - w, 0.25, 10, dt);
      }
    };
    switch (s.anim) {
      case 'run': {
        if (this.id === 'hamster' || this.id === 'capybara' || this.id === 'duck') { idleArms(); break; }
        const sw = Math.sin(t * 13) * 0.7;
        this.aimArm(aL, -0.4, -0.8, sw, k, dt); this.aimArm(aR, 0.4, -0.8, -sw, k, dt);
        break;
      }
      case 'jump': case 'djump': case 'fall':
        if (this.id === 'hamster' || this.id === 'capybara') { idleArms(); break; }
        if (this.id === 'duck') { this.aimArm(aR, 0.5, 0.8, 0.1, 12, dt); this.aimArm(aL, -0.9, 0.3, 0.2, 12, dt); break; }
        this.aimArm(aL, -0.9, s.vy > 0 ? 0.4 : 0.8, 0.1, 12, dt); this.aimArm(aR, 0.9, s.vy > 0 ? 0.4 : 0.8, 0.1, 12, dt);
        break;
      case 'attack': case 'air': {
        const m = s.move;
        if (this.id === 'duck') {
          // sword swings with the right arm in all melee moves
          let a0, a1;
          if (m === 'utilt' || m === 'uair') { a0 = [fwd.x, -0.6, fwd.z]; a1 = [-fwd.x * 0.4, 1, 0.2]; }
          else if (m === 'dair') { a0 = [fwd.x, 0.6, fwd.z]; a1 = [0, -1, 0.3]; }
          else if (m === 'nair') { a0 = [fwd.x, 0, fwd.z]; a1 = [fwd.x, 0, fwd.z]; }
          else { a0 = [-fwd.x * 0.3, 1, 0.1]; a1 = [fwd.x, -0.35, fwd.z]; }
          const e = Math.min(1, p * 2.2);
          this.aimArm(aR, lerp(a0[0], a1[0], e), lerp(a0[1], a1[1], e), lerp(a0[2], a1[2], e), 60, dt);
          this.aimArm(aL, -0.7, 0.1, 0.3, 12, dt);
          P.swordTrail.material.opacity = p > 0.1 && p < 0.6 ? 0.45 : damp(P.swordTrail.material.opacity, 0, 12, dt);
          break;
        }
        if (m === 'utilt' || m === 'uair') {
          this.aimArm(front, fwd.x * 0.3, lerp(-0.5, 1, ext), lerp(0.6, 0.2, ext), 40, dt);
          this.aimArm(back, -front.side * 0.7, -0.5, 0.2, 12, dt);
        } else if (m === 'dair') {
          this.aimArm(aL, -0.3, -1, 0.2, 40, dt); this.aimArm(aR, 0.3, -1, 0.2, 40, dt);
        } else if (m === 'nair') {
          this.aimArm(aL, -1, 0, 0.1, 40, dt); this.aimArm(aR, 1, 0, 0.1, 40, dt);
        } else {
          const arm = s.combo % 2 ? back : front;
          const other = arm === front ? back : front;
          this.aimArm(arm, lerp(arm.side * 0.4, fwd.x * 1.3, ext), lerp(-0.6, m === 'ftilt' ? 0.05 : -0.1, ext), lerp(0.3, fwd.z, ext), 50, dt);
          this.aimArm(other, other.side * 0.4, -0.7, 0.4, 14, dt);
        }
        break;
      }
      case 'shoot': {
        const recoil = Math.max(0, 1 - p * 4) * 0.4;
        if (this.id === 'hamster') {
          this.aimArm(aL, fwd.x, -0.05 + (s.combo % 2 ? recoil : 0), fwd.z, 40, dt);
          this.aimArm(aR, fwd.x, 0.05 + (s.combo % 2 ? 0 : recoil), fwd.z, 40, dt);
        } else if (this.id === 'capybara') {
          this.aimArm(aL, 0.1, -0.4, 0.9, 10, dt); this.aimArm(aR, 0.1, -0.3, 0.9, 10, dt);
        } else if (this.id === 'duck') {
          this.aimArm(aL, lerp(-0.3, fwd.x, ext), lerp(0.9, 0, ext), fwd.z, 40, dt);
          this.aimArm(aR, 0.5, 0.75, 0.3, 10, dt);
        } else {
          this.aimArm(front, lerp(front.side * 0.2, fwd.x, ext), lerp(0.9, 0.2, ext), fwd.z, 40, dt);
          this.aimArm(back, back.side * 0.5, -0.6, 0.3, 12, dt);
        }
        break;
      }
      case 'special': {
        if (this.id === 'penguin') { this.aimArm(aL, -0.6, -0.6, -0.4, 14, dt); this.aimArm(aR, 0.6, -0.6, -0.4, 14, dt); }
        else if (this.id === 'hamster') { this.aimArm(aL, -0.3, -0.3, -1, 20, dt); this.aimArm(aR, 0.3, -0.3, -1, 20, dt); }
        else if (this.id === 'duck') { this.aimArm(aR, 1, -0.05, 0, 60, dt); this.aimArm(aL, -1, 0.1, 0, 30, dt); }
        else { this.aimArm(aL, 0, -0.6, 0.8, 14, dt); this.aimArm(aR, 0, -0.5, 0.8, 14, dt); }
        break;
      }
      case 'shield':
        this.aimArm(aL, 0.3, 0.3, 1, 20, dt); this.aimArm(aR, -0.3, 0.4, 1, 20, dt);
        break;
      case 'hurt': case 'tumble': {
        const w = Math.sin(t * 25) * 0.5;
        this.aimArm(aL, -1, 0.5 + w, 0.3, 20, dt); this.aimArm(aR, 1, 0.5 - w, 0.3, 20, dt);
        break;
      }
      case 'victory': {
        const w = Math.sin(t * 6);
        if (this.id === 'duck') { this.aimArm(aR, 0.2, 1, 0.1, 12, dt); this.aimArm(aL, -0.9, 0.4 + w * 0.3, 0.2, 12, dt); }
        else { this.aimArm(aL, -0.5, 1, 0.2 + w * 0.2, 12, dt); this.aimArm(aR, 0.5, 1, 0.2 - w * 0.2, 12, dt); }
        break;
      }
      default: idleArms();
    }
    if (P.swordTrail && s.anim !== 'attack' && s.anim !== 'air') P.swordTrail.material.opacity = damp(P.swordTrail.material.opacity, s.anim === 'special' ? 0.4 : 0, 12, dt);

    // capybara bazooka aim: points toward world facing, or down during rocket jump
    if (P.aim) {
      let ay = Math.atan2(fwd.x, fwd.z), ax = 0;
      if (s.anim === 'special') ax = 1.25;
      if (s.anim === 'victory' || s.anim === 'showcase') { ax = -0.5; }
      if (s.anim === 'shoot') ax = -Math.max(0, 1 - p * 3) * 0.35;
      P.aim.rotation.y = damp(P.aim.rotation.y, ay, 20, dt);
      P.aim.rotation.x = damp(P.aim.rotation.x, ax, 20, dt);
      P.warhead.visible = !(s.anim === 'shoot' && p < 0.75) && !(s.reload > 0);
    }

    // jetpack flames
    if (P.flames) {
      const th2 = s.thrust ?? 0;
      const fl2 = th2 > 0 ? th2 * (0.8 + Math.random() * 0.5) : (s.anim === 'djump' ? 0.6 : 0.0);
      for (const fm of P.flames) { fm.visible = fl2 > 0.02; fm.scale.set(1, fl2 * 1.6, 1); }
    }

    // ---- tails / cape physics-ish flutter
    const speed = Math.hypot(s.vx, s.vy);
    const wind = clamp(speed / 10, 0, 1);
    for (const tl of P.tails) {
      tl.chain.forEach((seg, i) => {
        seg.rotation.x = Math.sin(t * (6 + wind * 10) + i * 1.2 + tl.phase) * (0.25 + wind * 0.3) - 0.4 + wind * 0.5;
        seg.rotation.y = Math.sin(t * 5 + i + tl.phase) * 0.2;
      });
    }
    if (P.cape) {
      P.cape.forEach((seg, i) => {
        const base = i === 0 ? -0.2 - wind * 0.9 - (s.vy < -3 ? 0.5 : 0) : -0.12 * wind;
        seg.rotation.x = damp(seg.rotation.x, base + Math.sin(t * (5 + wind * 8) - i * 0.9) * (0.08 + wind * 0.15), 10, dt);
      });
    }

    // ---- eyes: googly wobble + blink
    this.blink -= dt;
    let eyeS = 1;
    if (this.blink < 0) { eyeS = 0.15; if (this.blink < -0.1) this.blink = 2 + Math.random() * 3; }
    if (s.anim === 'hurt' || s.anim === 'tumble') eyeS = 1.25;
    for (const e of P.eyes) {
      e.scale.y = damp(e.scale.y, eyeS, 30, dt);
      const pu = e.userData.pupil;
      pu.position.x += (Math.sin(t * 7 + e.position.x * 9) * 0.02 - s.vx * 0.002 - pu.position.x * 0.1) * 0.5;
    }

    // ---- shield bubble
    this.bubble.visible = !!s.shield;
    if (s.shield) {
      const sc = 0.55 + 0.6 * s.shieldHP;
      this.bubble.scale.setScalar(sc * (1 + Math.sin(t * 20) * 0.02));
      this.bubble.rotation.y += dt;
    }

    // ---- hit flash / invuln flicker
    if (this.flashT > 0) this.flashT -= dt;
    const fla = this.flashT > 0 ? 1 : 0;
    const inv = s.invuln ? 0.35 + Math.sin(t * 30) * 0.25 : 0;
    const em = Math.max(fla, inv);
    if (em !== this._lastEm) {
      for (const m of this.mats) {
        if (em > 0) { m.emissive.setRGB(em, em, em * (fla ? 1 : 1.2)); m.emissiveIntensity = fla ? 1.2 : 0.8; }
        else { m.emissive.copy(m.userData.baseEmissive); m.emissiveIntensity = m.userData.baseEI; }
      }
      this._lastEm = em;
    }
  }

  /** World-space muzzle positions for projectile spawning. */
  muzzleWorld(i = 0, out = new THREE.Vector3()) {
    const P = this.parts;
    if (P.guns) return P.guns[i % 2].muzzle.getWorldPosition(out);
    if (P.muzzle) return P.muzzle.getWorldPosition(out);
    return null;
  }

  dispose() {
    this.root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    for (const m of this.mats) m.dispose();
  }
}
export { paint, shape, add, Builder, darker };
