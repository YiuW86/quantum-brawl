import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const randi = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const sign = (v) => (v < 0 ? -1 : 1);

function hash3(x, y, z, seed) {
  let h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 19.19) * 43758.5453;
  return h - Math.floor(h);
}

/** Low-poly faceted blob: an icosphere scaled to radii, with deterministic vertex jitter. */
export function blob(rx, ry, rz, detail = 1, jitter = 0.07, seed = 1) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const kx = Math.round(v.x * 1000), ky = Math.round(v.y * 1000), kz = Math.round(v.z * 1000);
    const j = 1 + (hash3(kx, ky, kz, seed) - 0.5) * 2 * jitter;
    p.setXYZ(i, v.x * rx * j, v.y * ry * j, v.z * rz * j);
  }
  g.computeVertexNormals();
  return g;
}

/** Jitter any geometry a bit for a hand-made low-poly feel. */
export function rough(g, amt = 0.03, seed = 3) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const kx = Math.round(x * 1000), ky = Math.round(y * 1000), kz = Math.round(z * 1000);
    p.setXYZ(i,
      x + (hash3(kx, ky, kz, seed) - 0.5) * amt,
      y + (hash3(ky, kz, kx, seed + 1) - 0.5) * amt,
      z + (hash3(kz, kx, ky, seed + 2) - 0.5) * amt);
  }
  g.computeVertexNormals();
  return g;
}

const matCache = new Map();
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshStandardMaterial({
    color, flatShading: true, roughness: opts.rough ?? 0.85, metalness: opts.metal ?? 0.0,
    emissive: opts.emissive ?? 0x000000, emissiveIntensity: opts.ei ?? 1,
    transparent: !!opts.transparent, opacity: opts.opacity ?? 1, side: opts.side ?? THREE.FrontSide,
  });
  matCache.set(key, m);
  return m;
}
export function glowMat(color, opacity = 1) {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
}

export function mesh(geo, material, x = 0, y = 0, z = 0, parent) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  if (parent) parent.add(m);
  return m;
}

export function group(parent, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  if (parent) parent.add(g);
  return g;
}

/** Radial gradient sprite texture (for glows / particles). */
let _glowTex = null;
export function glowTexture() {
  if (_glowTex) return _glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.25, 'rgba(255,255,255,0.75)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 64, 64);
  _glowTex = new THREE.CanvasTexture(c);
  return _glowTex;
}
let _starTex = null;
export function starTexture() {
  if (_starTex) return _starTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  x.translate(64, 64);
  x.fillStyle = '#fff';
  x.shadowColor = '#fff';
  x.shadowBlur = 12;
  x.beginPath();
  const n = 8;
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? 14 : 58;
    const a = (i / (n * 2)) * Math.PI * 2;
    x.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  x.closePath();
  x.fill();
  _starTex = new THREE.CanvasTexture(c);
  return _starTex;
}
let _ringTex = null;
export function ringTexture() {
  if (_ringTex) return _ringTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(64, 64, 30, 64, 64, 62);
  gr.addColorStop(0, 'rgba(255,255,255,0)');
  gr.addColorStop(0.7, 'rgba(255,255,255,0.9)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 128, 128);
  _ringTex = new THREE.CanvasTexture(c);
  return _ringTex;
}

/** Text banner texture. */
export function bannerTexture(lines, opts = {}) {
  const w = opts.w ?? 1024, h = opts.h ?? 512;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.fillStyle = opts.bg ?? '#2a2a7a';
  x.fillRect(0, 0, w, h);
  if (opts.deco) opts.deco(x, w, h);
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  lines.forEach((ln, i) => {
    x.font = `${ln.size ?? 170}px "Lilita One", Impact, sans-serif`;
    x.lineWidth = ln.stroke ?? 18;
    x.strokeStyle = ln.strokeColor ?? '#1b1b4a';
    x.lineJoin = 'round';
    const y = h * (ln.y ?? (lines.length === 1 ? 0.5 : 0.3 + i * 0.4));
    x.strokeText(ln.text, w / 2, y);
    x.fillStyle = ln.color ?? '#fff';
    x.fillText(ln.text, w / 2, y);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export const V3 = THREE.Vector3;
