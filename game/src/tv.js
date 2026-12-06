// "Play on TV": lobby with QR code, phones as gamepads, and arrow-key / D-pad menu navigation.
import qrcode from 'qrcode-generator';
import { NetHost, PLAYER_HEX } from './net.js';
import { charById } from './characters.js';
import { audio } from './audio.js';

const $ = (s, el = document) => el.querySelector(s);
const html = (s) => { const t = document.createElement('template'); t.innerHTML = s.trim(); return t.content.firstElementChild; };

export const isTV = /tizen|smart-?tv|web0s|webos|hbbtv|netcast|viera|bravia|aft[a-z]{1,3}\b/i.test(navigator.userAgent) || new URLSearchParams(location.search).has('tv');

export const tvMenus = {
  showTvLobby() {
    if (!this.net) this.net = new NetHost(this);
    const net = this.net;
    net.setMode('lobby');
    this.setMenuMode('menu');
    audio.play('menu');
    if (this.tvCpus === undefined) this.tvCpus = true;
    const el = html(`<div class="tv-lobby">
      <div class="topbar"><button class="back" data-click>‹</button><h2>PLAY ON TV</h2></div>
      <div class="tvl-join">
        <div class="qr"></div>
        <div class="jtxt">
          <small>SCAN WITH YOUR PHONE</small>
          <span class="or">or open</span>
          <code class="url"></code>
          <span class="or">and enter room</span>
          <div class="code"></div>
          <div class="status"></div>
        </div>
      </div>
      <div class="tvl-slots">${[1, 2, 3, 4].map((n) => `<div class="tslot" data-s="${n}" style="--pc:${PLAYER_HEX[n - 1]}"><span class="pn">P${n}</span><div class="ph"></div><b></b><em></em></div>`).join('')}</div>
      <div class="tvl-actions">
        <button class="mbtn big" data-click data-a="brawl">⚔ BRAWL</button>
        <button class="mbtn big race" data-click data-a="race">🏍 DERP RACING</button>
        <button class="mbtn alt" data-click data-a="cpu"></button>
      </div>
      <div class="tvl-hint">Phones pick a character, then press a mode here, with the TV remote, or from any phone's D-pad.</div>
    </div>`);
    let lastCode = null;
    const render = () => {
      if (net.code !== lastCode && net.status === 'ready') {
        lastCode = net.code;
        const q = qrcode(0, 'M'); q.addData(net.padUrl); q.make();
        $('.qr', el).innerHTML = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
      }
      $('.url', el).textContent = net.padUrl.split('?')[0].replace(/^https?:\/\//, '');
      $('.code', el).textContent = net.status === 'ready' || net.status === 'reconnecting' ? net.code : '····';
      $('.status', el).textContent = { starting: 'Opening room…', ready: '● Room open', reconnecting: 'Reconnecting…', error: `Network error (${net.error}). Check the TV's internet.` }[net.status] ?? '';
      $('.status', el).className = 'status ' + net.status;
      const ps = net.slots;
      el.querySelectorAll('.tslot').forEach((t, i) => {
        const s = ps[i] && ps[i].online ? ps[i] : null;
        t.classList.toggle('on', !!s); t.classList.toggle('ready', !!s?.ready);
        $('.ph', t).style.backgroundImage = s ? `url(photos/${s.char}.jpg)` : '';
        $('b', t).textContent = s ? charById(s.char).name : 'JOIN!';
        $('em', t).textContent = s ? (s.ready ? 'READY!' : 'choosing…') : 'waiting for phone';
      });
      const n = net.players().length;
      el.querySelectorAll('[data-a="brawl"],[data-a="race"]').forEach((b) => b.classList.toggle('dis', n === 0));
      $('[data-a="cpu"]', el).textContent = `CPU RIVALS: ${this.tvCpus ? 'ON' : 'OFF'}`;
    };
    const off = net.on(render);
    render();
    const obs = new MutationObserver(() => { if (!el.isConnected) { off(); obs.disconnect(); } });
    obs.observe(this.ui, { childList: true });
    el.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => {
      const a = b.dataset.a;
      if (a === 'cpu') { this.tvCpus = !this.tvCpus; audio.uiMove(); render(); return; }
      this.startTv(a);
    }));
    $('.back', el).addEventListener('click', () => this.back());
    this.setScreen(el, 'tvlobby');
  },

  startTv(kind) {
    const players = this.net?.players() ?? [];
    if (!players.length) { audio.uiBack?.(); this.flashLobby('Join with a phone first!'); return; }
    audio.uiSelect();
    this.tvPlayers = players.map((p) => ({ slot: p.slot, char: p.char }));
    if (kind === 'brawl') { this.sel.training = false; this.showStageSelect(); } else { this.rsel.mode = 'quick'; this.cup = null; this.showTrackSelect(); }
    this.net.setMode('menu');
  },

  flashLobby(msg) {
    const h = $('.tvl-hint', this.screen); if (!h) return;
    h.textContent = msg; h.classList.remove('flash'); void h.offsetWidth; h.classList.add('flash');
  },

  leaveTv() { this.net?.close(); this.net = null; this.tvPlayers = null; },

  remotePause() { if (this.match && !this.resultsEl) this.togglePause(); },

  remoteNav(d) {
    if (this.match && !this.match.paused && !this.resultsEl) return;
    if (d === 'back') { if (this.pauseEl) this.resume(); else if (!this.resultsEl) this.back(); return; }
    if (d === 'ok') this.navOk(); else this.navMove(d);
  },

  /* ----------------------- spatial navigation ----------------------- */
  navItems() {
    const root = this.pauseEl ?? this.resultsEl ?? this.screen;
    if (!root) return [];
    return [...root.querySelectorAll('button')].filter((b) => !b.disabled && b.offsetParent !== null && b.getBoundingClientRect().width > 0);
  },
  setNavFocus(b) {
    this.navFocus?.classList.remove('focus');
    this.navFocus = b;
    if (b) { b.classList.add('focus'); b.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); }
  },
  autoFocus() {
    this.navFocus = null;
    if (!(isTV || this.usedNav || this.net)) return;
    setTimeout(() => { if (!this.navItems().includes(this.navFocus)) this.navMove('init'); }, 60);
  },
  navMove(dir) {
    if (dir !== 'init') this.usedNav = true;
    const items = this.navItems();
    if (!items.length) return;
    const cur = items.includes(this.navFocus) ? this.navFocus : null;
    if (!cur) {
      const pref = items.find((b) => b.matches('.go, .mbtn.big, .mode, .scard, .ccard.on')) ?? items.find((b) => !b.matches('.back')) ?? items[0];
      this.setNavFocus(pref); if (dir !== 'init') audio.uiMove?.(); return;
    }
    const r0 = cur.getBoundingClientRect(), cx = r0.left + r0.width / 2, cy = r0.top + r0.height / 2;
    const v = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[dir];
    if (!v) return;
    let best = null, bestS = 1e9;
    for (const b of items) {
      if (b === cur) continue;
      const r = b.getBoundingClientRect();
      // nearest point of b's box to the current centre, along the move axis
      const tx = Math.max(r.left, Math.min(cx, r.right)), ty = Math.max(r.top, Math.min(cy, r.bottom));
      const dx = (v[0] ? r.left + r.width / 2 : tx) - cx, dy = (v[1] ? r.top + r.height / 2 : ty) - cy;
      const along = dx * v[0] + dy * v[1];
      if (along <= 4) continue;
      const across = Math.abs(dx * v[1] + dy * v[0]);
      const s = along + across * 2.2;
      if (s < bestS) { bestS = s; best = b; }
    }
    if (best) { this.setNavFocus(best); audio.uiMove?.(); }
  },
  navOk() {
    const items = this.navItems();
    if (this.navFocus && items.includes(this.navFocus)) { this.navFocus.click(); return; }
    if (!items.length) { (this.screen)?.click(); return; }
    this.navMove('down');
  },

  initTvKeys() {
    if (isTV) document.body.classList.add('tv');
    window.addEventListener('keydown', (e) => {
      const k = e.keyCode;
      if (k === 10009 || k === 461 || e.key === 'GoBack' || e.key === 'BrowserBack') { e.preventDefault(); if (this.pauseEl) this.resume(); else this.back(); return; }
      const inMenu = !this.match || this.match.paused || this.resultsEl;
      if (!inMenu) return;
      const dir = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }[e.key];
      if (dir) { e.preventDefault(); this.navMove(dir); }
      else if (e.key === 'Enter' && (this.navFocus || isTV || this.screenName === 'title')) { e.preventDefault(); this.navOk(); }
    });
  },
};

