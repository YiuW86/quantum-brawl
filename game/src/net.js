// TV host: phones join over WebRTC (PeerJS cloud signalling) and act as gamepads.
// Protocol (JSON):
//  phone -> tv  hello{id} char{char} ready{v} nav{d} b{x,y,sh,jh} r{st,bo,dr,sh} btn{b} pick{i} pause{} start{k}
//  tv -> phone  welcome{slot,color} lobby{players,mode} mode{m,char} pick{opts|null} vib{ms} full{}
import { Peer } from 'peerjs';
import { CHARACTERS } from './characters.js';
import { PLAYER_HEX } from './proto.js';
export { PLAYER_HEX };
import { peerId, peerOpts } from './proto.js';

const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export class NetHost {
  constructor(app) {
    this.app = app;
    this.slots = [null, null, null, null]; // {id, conn, char, ready, b, r}
    this.mode = 'lobby';
    this.status = 'starting';
    this.listeners = new Set();
    this.open();
  }

  open(tries = 0) {
    this.code = Array.from({ length: 4 }, () => ALPHA[Math.floor(Math.random() * ALPHA.length)]).join('');
    this.peer = new Peer(peerId(this.code), peerOpts());
    this.peer.on('open', () => { this.status = 'ready'; this.emit(); });
    this.peer.on('connection', (c) => this.accept(c));
    this.peer.on('disconnected', () => { this.status = 'reconnecting'; this.emit(); try { this.peer.reconnect(); } catch (_) {} });
    this.peer.on('error', (e) => {
      if (e.type === 'unavailable-id' && tries < 5) { this.peer.destroy(); this.open(tries + 1); return; }
      if (e.type === 'peer-unavailable') return;
      this.status = 'error'; this.error = e.type; this.emit();
    });
  }

  get padUrl() {
    const base = location.protocol.startsWith('http') ? new URL('pad.html', location.href).href.split('?')[0] : 'https://yiuw86.github.io/quantum-brawl/pad.html';
    const ps = new URLSearchParams(location.search).get('ps');
    return `${base}?room=${this.code}${ps ? '&ps=' + ps : ''}`;
  }

  accept(conn) {
    conn.on('data', (raw) => {
      let m = raw; if (typeof raw === 'string') { try { m = JSON.parse(raw); } catch (_) { return; } }
      this.onMsg(conn, m);
    });
    conn.on('close', () => this.drop(conn));
    conn.on('error', () => this.drop(conn));
  }

  send(conn, m) { try { if (conn?.open) conn.send(m); } catch (_) {} }
  sendSlot(slot, m) { this.send(this.slots[slot - 1]?.conn, m); }
  broadcast(m) { for (const s of this.slots) if (s) this.send(s.conn, m); }

  onMsg(conn, m) {
    if (m.t === 'hello') {
      // rejoin into the same slot when the phone reconnects
      let i = this.slots.findIndex((s) => s && s.id === m.id);
      if (i < 0) i = this.slots.findIndex((s) => !s);
      if (i < 0) { this.send(conn, { t: 'full' }); setTimeout(() => conn.close(), 300); return; }
      const old = this.slots[i];
      if (old && old.conn !== conn) try { old.conn.close(); } catch (_) {}
      const used = this.slots.filter((s, k) => s && k !== i).map((s) => s.char);
      const char = old?.char ?? (CHARACTERS.find((c) => !used.includes(c.id)) ?? CHARACTERS[i]).id;
      this.slots[i] = { id: m.id, conn, char, ready: old?.ready ?? false, b: { x: 0, y: 0, sh: 0, jh: 0 }, r: { st: 0, bo: 0, dr: 0, sh: 0 }, q: [], online: true };
      this.send(conn, { t: 'welcome', slot: i + 1, color: PLAYER_HEX[i] });
      this.send(conn, { t: 'mode', m: this.mode, char });
      this.app.audio?.uiSelect?.();
      this.emit(); return;
    }
    const i = this.slots.findIndex((s) => s && s.conn === conn);
    if (i < 0) return;
    const s = this.slots[i], slot = i + 1;
    switch (m.t) {
      case 'char': if (CHARACTERS.some((c) => c.id === m.char)) { s.char = m.char; this.emit(); } break;
      case 'ready': s.ready = !!m.v; this.emit(); break;
      case 'nav': this.app.remoteNav?.(m.d, slot); break;
      case 'b': Object.assign(s.b, m); break;
      case 'r': Object.assign(s.r, m); break;
      case 'btn': s.q.push(m.b); break;
      case 'pick': s.q.push('pick' + (m.i | 0)); break;
      case 'pause': this.app.remotePause?.(slot); break;
      case 'start': if (this.app.screenName === 'tvlobby' && !this.app.match) this.app.startTv?.(m.k === 'race' ? 'race' : 'brawl'); break;
    }
  }

  drop(conn) {
    const i = this.slots.findIndex((s) => s && s.conn === conn);
    if (i < 0) return;
    const s = this.slots[i];
    s.online = false; s.b = { x: 0, y: 0, sh: 0, jh: 0 }; s.r = { st: 0, bo: 0, dr: 0, sh: 0 };
    // in the lobby a dropped phone frees its slot; mid game it keeps it so it can rejoin
    if (this.mode === 'lobby') this.slots[i] = null;
    this.emit();
  }

  /** Players currently connected, in slot order: [{slot, char, ready}] */
  players() { return this.slots.map((s, i) => s && s.online ? { slot: i + 1, char: s.char, ready: s.ready } : null).filter(Boolean); }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() {
    for (const fn of this.listeners) fn(this);
    this.broadcast({ t: 'lobby', players: this.slots.map((s) => s && s.online ? { char: s.char, ready: s.ready } : null), mode: this.mode });
  }

  setMode(m) {
    this.mode = m;
    for (const s of this.slots) if (s) { s.q.length = 0; this.send(s.conn, { t: 'mode', m, char: s.char }); }
    if (m === 'lobby') { this.slots = this.slots.map((s) => s && s.online ? s : null); for (const s of this.slots) if (s) s.ready = false; this.emit(); }
  }

  /** brawl: write a phone's state into a fighter input */
  applyBrawl(slot, f) {
    const s = this.slots[slot - 1], I = f.input;
    if (!s) { I.x = 0; I.y = 0; I.shield = false; I.jumpHeld = false; return; }
    I.x = s.b.x || 0; I.y = s.b.y || 0; I.shield = !!s.b.sh; I.jumpHeld = !!s.b.jh;
    for (const b of s.q) if (['jump', 'punch', 'shoot', 'special', 'downTap'].includes(b)) I[b] = true;
    s.q.length = 0;
  }

  /** race: write a phone's state into a racer input */
  applyRace(slot, I) {
    const s = this.slots[slot - 1];
    if (!s) { I.steer = 0; I.boost = I.drift = I.shield = false; return; }
    I.steer = Math.max(-1, Math.min(1, s.r.st || 0)); I.boost = !!s.r.bo; I.drift = !!s.r.dr; I.shield = !!s.r.sh;
    for (const b of s.q) {
      if (b === 'fire') I.fire = true;
      else if (b === 'shield') I.shield = true;
      else if (b.startsWith('pick')) I.pick = +b.slice(4);
    }
    s.q.length = 0;
  }

  sendPick(slot, opts) { this.sendSlot(slot, { t: 'pick', opts }); }
  vibrate(slot, ms) { this.sendSlot(slot, { t: 'vib', ms }); }

  close() {
    this.listeners.clear();
    for (const s of this.slots) if (s) try { s.conn.close(); } catch (_) {}
    try { this.peer.destroy(); } catch (_) {}
  }
}
