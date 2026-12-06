// Phone controller page (pad.html): joins a TV room over WebRTC and sends input.
import { Peer } from 'peerjs';
import { peerId, peerOpts } from './proto.js';
import { ICONS } from './icons.js';
import { ICONS as UICONS } from './race/racers.js';

const CHARS = [
  { id: 'penguin', name: 'PINGO', color: '#38bdf8' },
  { id: 'hamster', name: 'ZAPPY', color: '#fbbf24' },
  { id: 'duck', name: 'SIR QUACK', color: '#facc15' },
  { id: 'capybara', name: 'KAPOW', color: '#fb923c' },
];
const $ = (s, el = document) => el.querySelector(s);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const app = $('#app');
const params = new URLSearchParams(location.search);
const myId = localStorage.getItem('qbp_id') ?? (() => { const v = Math.random().toString(36).slice(2, 10); localStorage.setItem('qbp_id', v); return v; })();

const S = {
  code: (params.get('room') ?? localStorage.getItem('qbp_room') ?? '').toUpperCase().slice(0, 4),
  peer: null, conn: null, slot: 0, color: '#fff', mode: 'connect', char: 'penguin', ready: false, players: [],
  steer: localStorage.getItem('qbp_steer') ?? 'buttons', wantClose: false, retry: 0,
};
const buzz = (ms) => {
  try {
    if (window.AndroidBridge?.vibrate) window.AndroidBridge.vibrate(Array.isArray(ms) ? ms.reduce((a, b) => a + b, 0) : ms | 0);
    else navigator.vibrate?.(ms);
  } catch (_) {}
};
// inside the Android app the system Back button returns to the game
window.onAndroidBack = () => { S.wantClose = true; try { S.peer?.destroy(); } catch (_) {} location.href = 'index.html'; };
const send = (m) => { try { if (S.conn?.open) S.conn.send(m); } catch (_) {} };

/* ------------------------------ connection ------------------------------ */
function connect() {
  S.code = S.code.toUpperCase();
  if (!/^[A-Z]{4}$/.test(S.code)) { status('Enter the 4-letter room code shown on the TV'); return; }
  localStorage.setItem('qbp_room', S.code);
  status('Connecting…');
  if (!S.peer || S.peer.destroyed) {
    S.peer = new Peer(peerOpts());
    S.peer.on('open', () => dial());
    S.peer.on('error', (e) => {
      if (e.type === 'peer-unavailable') { status(`Room ${S.code} not found. Check the code on the TV.`); if (S.mode !== 'connect') retryLater(); }
      else { status('Network problem (' + e.type + '), retrying…'); retryLater(); }
    });
    S.peer.on('disconnected', () => { try { S.peer.reconnect(); } catch (_) {} });
  } else dial();
}
function dial() {
  try { S.conn?.close(); } catch (_) {}
  const c = S.peer.connect(peerId(S.code), { reliable: true, serialization: 'json' });
  S.conn = c;
  c.on('open', () => { S.retry = 0; send({ t: 'hello', id: myId }); });
  c.on('data', (m) => onMsg(m));
  c.on('close', () => { if (S.conn === c && !S.wantClose) { banner('Connection lost… reconnecting'); retryLater(); } });
  c.on('error', () => {});
}
function retryLater() {
  clearTimeout(S.rt);
  S.rt = setTimeout(() => { if (!S.conn?.open && !S.wantClose) connect(); }, Math.min(5000, 1200 + S.retry++ * 600));
}

function onMsg(m) {
  switch (m.t) {
    case 'welcome': S.slot = m.slot; S.color = m.color; document.documentElement.style.setProperty('--pc', m.color); banner(''); break;
    case 'full': S.wantClose = true; show('connect'); status('This TV already has 4 players.'); break;
    case 'mode': S.char = m.char ?? S.char; if (m.m !== S.mode || m.m === 'lobby') show(m.m); break;
    case 'lobby': { S.players = m.players; const me = m.players[S.slot - 1]; if (me) { S.char = me.char; S.ready = me.ready; } if (S.mode === 'lobby') renderLobby(); break; }
    case 'pick': showPick(m.opts); break;
    case 'vib': buzz(m.ms); break;
  }
}

/* -------------------------------- screens ------------------------------- */
function show(mode) {
  S.mode = mode; S.pickOpts = null;
  document.body.className = 'm-' + mode;
  resetInput();
  if (mode === 'connect') renderConnect();
  else if (mode === 'lobby') renderLobby(true);
  else if (mode === 'menu') renderMenu();
  else if (mode === 'brawl') renderBrawl();
  else if (mode === 'race') renderRace();
  if (mode === 'brawl' || mode === 'race') { try { screen.orientation?.lock?.('landscape').catch(() => {}); } catch (_) {} }
}
function status(t) { const e = $('.status'); if (e) e.textContent = t; }
function banner(t) {
  let b = $('#banner'); if (!b) { b = document.createElement('div'); b.id = 'banner'; document.body.appendChild(b); }
  b.textContent = t; b.classList.toggle('on', !!t);
}
const header = () => `<div class="hdr"><span class="pl">P${S.slot || '?'}</span><span class="rm">ROOM ${S.code}</span><button class="pz" data-pause>${ICONS.pause}</button></div>`;
function wirePause() { app.querySelectorAll('[data-pause]').forEach((b) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); buzz(15); send({ t: 'pause' }); })); }

function renderConnect() {
  app.innerHTML = `<div class="connect">
    <div class="logo">QUANTUM <b>BRAWL</b></div>
    <p class="sub">PHONE CONTROLLER</p>
    <label>ROOM CODE ON THE TV</label>
    <input id="code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${S.code}" placeholder="ABCD">
    <button class="join">JOIN</button>
    <p class="status"></p>
    <p class="tip">On the TV's browser, open <b>yiuw86.github.io/quantum-brawl</b> and choose <b>PLAY ON TV</b>.</p>
    ${window.AndroidBridge ? '<button class="home">‹ BACK TO GAME</button>' : ''}
  </div>`;
  const inp = $('#code');
  inp.addEventListener('input', () => { inp.value = inp.value.toUpperCase().replace(/[^A-Z]/g, ''); });
  const go = () => {
    S.code = inp.value; S.wantClose = false;
    connect();
  };
  $('.join').addEventListener('click', go);
  $('.home')?.addEventListener('click', () => window.onAndroidBack());
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
}

function renderLobby(full) {
  if (full || !$('.lobby')) {
    app.innerHTML = `<div class="lobby">${header()}
      <h2>PICK YOUR CHARACTER</h2>
      <div class="chars">${CHARS.map((c, i) => `<button class="pc" data-id="${c.id}" style="--cc:${c.color};--tilt:${[-3, 2, -2, 3][i]}deg"><img src="photos/${c.id}.jpg" alt=""><span>${c.name}</span><i class="who"></i></button>`).join('')}</div>
      <div class="lrow">
        <button class="ready">READY!</button>
        <button class="st" data-k="brawl">⚔ START BRAWL</button>
        <button class="st race" data-k="race">🏍 START RACE</button>
      </div></div>`;
    app.querySelectorAll('.pc').forEach((b) => b.addEventListener('click', () => { S.char = b.dataset.id; buzz(15); send({ t: 'char', char: S.char }); renderLobby(); }));
    $('.ready').addEventListener('click', () => { S.ready = !S.ready; buzz(25); send({ t: 'ready', v: S.ready }); renderLobby(); });
    app.querySelectorAll('.st').forEach((b) => b.addEventListener('click', () => { buzz(30); send({ t: 'start', k: b.dataset.k }); }));
    wirePause();
  }
  $('.pl').textContent = 'P' + (S.slot || '?');
  app.querySelectorAll('.pc').forEach((b) => {
    b.classList.toggle('on', b.dataset.id === S.char);
    const others = S.players.map((p, i) => p && i !== S.slot - 1 && p.char === b.dataset.id ? 'P' + (i + 1) : null).filter(Boolean);
    $('.who', b).textContent = others.join(' ');
  });
  $('.ready').classList.toggle('on', S.ready);
  $('.ready').textContent = S.ready ? '✔ READY' : 'READY?';
}

function renderMenu() {
  app.innerHTML = `<div class="menu">${header()}
    <div class="dpad">
      <button data-d="up" class="u">▲</button><button data-d="left" class="l">◀</button>
      <button data-d="ok" class="c">OK</button>
      <button data-d="right" class="r">▶</button><button data-d="down" class="d">▼</button>
    </div>
    <div class="side"><p>Use the pad to pick on the TV</p><button data-d="ok" class="okb">A · OK</button><button data-d="back" class="bk">B · BACK</button></div>
  </div>`;
  app.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.classList.add('down'); buzz(12); send({ t: 'nav', d: b.dataset.d }); }));
  app.querySelectorAll('[data-d]').forEach((b) => ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => b.addEventListener(ev, () => b.classList.remove('down'))));
  wirePause();
}

/* -------------------------------- input --------------------------------- */
const B = { x: 0, y: 0, sh: 0, jh: 0 }, R = { st: 0, bo: 0, dr: 0, sh: 0 };
let lastSent = '', steerBtn = 0, tilt = 0, tiltZero = null;
function resetInput() { Object.assign(B, { x: 0, y: 0, sh: 0, jh: 0 }); Object.assign(R, { st: 0, bo: 0, dr: 0, sh: 0 }); steerBtn = 0; lastSent = ''; }
setInterval(() => {
  let m = null;
  if (S.mode === 'brawl') m = { t: 'b', x: +B.x.toFixed(2), y: +B.y.toFixed(2), sh: B.sh, jh: B.jh };
  else if (S.mode === 'race') { R.st = S.steer === 'tilt' && !steerBtn ? +tilt.toFixed(2) : steerBtn; m = { t: 'r', ...R }; }
  if (!m) return;
  const k = JSON.stringify(m);
  if (k !== lastSent) { lastSent = k; send(m); }
}, 33);

function holdBtn(b, down, up) {
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (_) {} b.classList.add('down'); buzz(12); down(); });
  const u = (e) => { e.preventDefault(); b.classList.remove('down'); up?.(); };
  b.addEventListener('pointerup', u); b.addEventListener('pointercancel', u);
  b.addEventListener('contextmenu', (e) => e.preventDefault());
}

function renderBrawl() {
  app.innerHTML = `<div class="pad brawl">${header()}
    <div class="stick-zone"><div class="base"><div class="knob"></div></div><span class="hint">MOVE · flick ▼ to drop</span></div>
    <div class="btns">
      <button class="tb shield" data-b="shield">${ICONS.shield}<span>SHIELD</span></button>
      <button class="tb shoot" data-b="shoot">${ICONS.shoot}<span>SHOOT</span></button>
      <button class="tb special" data-b="special">${ICONS.special}<span>SPECIAL</span></button>
      <button class="tb punch" data-b="punch">${ICONS.punch}<span>PUNCH</span></button>
      <button class="tb jump" data-b="jump">${ICONS.jump}<span>JUMP</span></button>
    </div></div>`;
  wirePause();
  const zone = $('.stick-zone'), base = $('.base'), knob = $('.knob');
  const st = { id: null, ox: 0, oy: 0, lastT: 0 };
  const rad = () => base.offsetWidth * 0.42;
  const moveKnob = (dx, dy) => { knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`; };
  zone.addEventListener('pointerdown', (e) => {
    if (st.id !== null) return; e.preventDefault(); st.id = e.pointerId;
    try { zone.setPointerCapture(e.pointerId); } catch (_) {}
    const r = zone.getBoundingClientRect(); st.ox = e.clientX - r.left; st.oy = e.clientY - r.top;
    base.style.left = st.ox + 'px'; base.style.top = st.oy + 'px'; base.classList.add('on'); moveKnob(0, 0);
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== st.id) return;
    const r = zone.getBoundingClientRect(), R0 = rad();
    let dx = e.clientX - r.left - st.ox, dy = e.clientY - r.top - st.oy;
    const l = Math.hypot(dx, dy);
    if (l > R0 * 1.35) { const k = (l - R0 * 1.35) / l; st.ox += dx * k; st.oy += dy * k; dx -= dx * k; dy -= dy * k; base.style.left = st.ox + 'px'; base.style.top = st.oy + 'px'; }
    const nx = clamp(dx / R0, -1, 1), ny = clamp(-dy / R0, -1, 1), now = performance.now();
    if (ny > -0.3) st.lastT = now;
    if (ny < -0.7 && B.y >= -0.7 && now - st.lastT < 160) send({ t: 'btn', b: 'downTap' });
    B.x = nx; B.y = ny; moveKnob(clamp(dx, -R0, R0), clamp(dy, -R0, R0));
  });
  const end = (e) => { if (e.pointerId !== st.id) return; st.id = null; B.x = B.y = 0; base.classList.remove('on'); moveKnob(0, 0); };
  zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
  app.querySelectorAll('.tb').forEach((b) => {
    const n = b.dataset.b;
    holdBtn(b, () => { if (n === 'shield') B.sh = 1; else { send({ t: 'btn', b: n }); if (n === 'jump') B.jh = 1; } }, () => { if (n === 'shield') B.sh = 0; if (n === 'jump') B.jh = 0; });
  });
}

function onOrient(e) {
  if (e.beta === null) return;
  const ang = screen.orientation?.angle ?? window.orientation ?? 0;
  const v = ang === 90 ? e.beta : ang === 270 || ang === -90 ? -e.beta : e.gamma;
  if (tiltZero === null) tiltZero = v;
  tilt = clamp((v - tiltZero) / 22, -1, 1);
  const ph = $('.tilt .phone'); if (ph) ph.style.transform = `rotate(${tilt * 30}deg)`;
}
async function setSteer(m) {
  S.steer = m; localStorage.setItem('qbp_steer', m);
  window.removeEventListener('deviceorientation', onOrient);
  if (m === 'tilt') {
    try { if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) await DeviceOrientationEvent.requestPermission(); } catch (_) {}
    tiltZero = null; window.addEventListener('deviceorientation', onOrient);
  }
  const p = $('.pad.race'); if (p) p.classList.toggle('tiltm', m === 'tilt');
}

function renderRace() {
  app.innerHTML = `<div class="pad race ${S.steer === 'tilt' ? 'tiltm' : ''}">${header()}
    <div class="steer"><button class="sb l" data-s="-1">◀</button><button class="sb r" data-s="1">▶</button></div>
    <div class="tilt"><div class="phone"><i></i></div><button class="recal">CENTER</button></div>
    <button class="mode-sw">⇄ <span class="b">BUTTONS</span><span class="t">TILT</span></button>
    <div class="acts">
      <button class="ab drift" data-a="drift">DRIFT</button>
      <button class="ab shield" data-a="shield">${UICONS.shield ?? ICONS.shield}<span>SHIELD</span></button>
      <button class="ab fire" data-a="fire">${UICONS.rocket ?? ICONS.shoot}<span>FIRE</span></button>
      <button class="ab boost" data-a="boost">${UICONS.boost ?? ICONS.special}<span>BOOST</span></button>
    </div>
    <div class="pick hide"></div></div>`;
  wirePause();
  app.querySelectorAll('.sb').forEach((b) => holdBtn(b, () => { steerBtn = +b.dataset.s; }, () => { if (steerBtn === +b.dataset.s) steerBtn = 0; }));
  $('.recal').addEventListener('click', () => { tiltZero = null; buzz(20); });
  $('.mode-sw').addEventListener('click', () => { buzz(15); setSteer(S.steer === 'tilt' ? 'buttons' : 'tilt'); });
  app.querySelectorAll('.ab').forEach((b) => {
    const a = b.dataset.a;
    holdBtn(b, () => { if (a === 'fire') send({ t: 'btn', b: 'fire' }); else if (a === 'shield') { R.sh = 1; send({ t: 'btn', b: 'shield' }); } else if (a === 'boost') R.bo = 1; else R.dr = 1; },
      () => { if (a === 'shield') R.sh = 0; else if (a === 'boost') R.bo = 0; else if (a === 'drift') R.dr = 0; });
  });
  if (S.steer === 'tilt') setSteer('tilt');
}

function showPick(opts) {
  S.pickOpts = opts;
  const el = $('.pad.race .pick'); if (!el) return;
  if (!opts) { el.classList.add('hide'); el.innerHTML = ''; return; }
  buzz([40, 60, 40]);
  el.innerHTML = `<h3>PICK AN UPGRADE</h3><div class="cards">${opts.map((o, i) => `<button class="uc" data-i="${i}" style="--uc:${o.color}">${UICONS[o.id] ?? ''}<b>${o.name}</b><em>LV ${o.lv}</em><p>${o.text}</p></button>`).join('')}</div>`;
  el.classList.remove('hide');
  el.querySelectorAll('.uc').forEach((b) => b.addEventListener('click', () => { buzz(30); send({ t: 'pick', i: +b.dataset.i }); el.classList.add('hide'); }));
}

document.addEventListener('visibilitychange', () => { if (!document.hidden && S.mode !== 'connect' && !S.conn?.open) connect(); });
document.addEventListener('contextmenu', (e) => e.preventDefault());
show('connect');
// scanned from the TV's QR code: join straight away
if (/^[A-Z]{4}$/.test(S.code) && params.get('room')) connect();
// fullscreen + keep the screen awake once the player touches the phone
const wake = () => {
  try { if (!document.fullscreenElement && S.mode !== 'connect') document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.catch(() => {}); } catch (_) {}
  try { if (!S.wl) navigator.wakeLock?.request('screen').then((l) => { S.wl = l; l.addEventListener?.('release', () => { S.wl = null; }); }).catch(() => {}); } catch (_) {}
};
document.addEventListener('pointerdown', wake, { capture: true });
