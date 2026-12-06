const s = new URLSearchParams(location.search).get('s') || 'race';
const P = (id) => `../../dist/photos/${id}.jpg`;
const R = [
  { id: 'penguin', name: 'PINGO', bike: 'FROSTBITE GT', col: '#4fe8ff' },
  { id: 'hamster', name: 'ZAPPY', bike: 'VOLT RUNNER', col: '#ffb347' },
  { id: 'duck', name: 'SIR QUACK', bike: 'GOLDEN LANCE', col: '#ffd24f' },
  { id: 'capybara', name: 'KAPOW', bike: 'MUDSLIDE X', col: '#ff6b5a' },
];
const pips = (n, max = 3) => `<span class="pips">${Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;
const bar = (v) => `<span class="bar">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= v ? 'on' : ''}"></i>`).join('')}</span>`;
const ICON = {
  rocket: `<svg viewBox="0 0 64 64"><path d="M14 50l6-14 26-26c4-4 10-4 10-4s0 6-4 10L26 42l-14 6z" fill="#fff"/><circle cx="40" cy="24" r="5" fill="#ff4d6d"/><path d="M14 50l-6 8 10-4" fill="#ffb02e"/><path d="M20 36l-8-2 8-8 6 2zM28 44l2 8 8-8-2-6z" fill="#ff4d6d"/></svg>`,
  shield: `<svg viewBox="0 0 64 64"><path d="M32 6l22 8v16c0 14-10 24-22 28C20 54 10 44 10 30V14z" fill="#4fe8ff" opacity=".35" stroke="#fff" stroke-width="4"/><path d="M24 32l6 6 12-14" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  boost: `<svg viewBox="0 0 64 64"><path d="M36 4L12 36h16l-4 24 26-34H34z" fill="#ffd24f" stroke="#fff" stroke-width="3" stroke-linejoin="round"/></svg>`,
};
let h = '';
if (s === 'menu') h = `<div class="main-menu dr-menu">
  <div class="mini-logo"><span>QUANTUM</span> <b>BRAWL</b></div>
  <div class="modes">
    <button class="mode brawl"><span class="tag">FIGHT</span><b>BRAWL</b><small>Platform battles, up to 4 fighters</small></button>
    <button class="mode race on"><span class="tag new">NEW!</span><b>DERP<br>RACING</b><small>Sci-fi bike races with rockets, shields & turbo</small></button>
  </div>
  <div class="menu-row"><button class="pill">🏆 CUP MODE</button><button class="pill">⏱ TIME TRIAL</button><button class="pill">⚙ SETTINGS</button></div>
  </div>`;
if (s === 'select') h = `<div class="select-screen dr-select">
  <div class="topbar"><button class="back">‹</button><h2>DERP RACING · PICK YOUR RIDER</h2></div>
  <div class="sel-info">
    <div class="sel-name">ZAPPY</div><div class="sel-title">VOLT RUNNER · LIGHT CLASS</div>
    <div class="sel-desc">Tiny, twitchy and way too fast. Corners like a dream, but bumps send him flying.</div>
    <div class="sel-stats">
      <div><span>TOP SPEED</span>${bar(3)}</div><div><span>ACCEL</span>${bar(5)}</div><div><span>HANDLING</span>${bar(5)}</div><div><span>WEIGHT</span>${bar(1)}</div>
    </div>
    <div class="perk"><b>PERK</b> Starts every race with <em>Turbo Lv1</em></div>
  </div>
  <div class="sel-right">
    <div class="grid">${R.map((c, i) => `<button class="ccard ${c.id === 'hamster' ? 'on' : ''}" style="--cc:${c.col};--tilt:${[-4, 3, -2.5, 4][i]}deg"><i class="tape"></i><img src="${P(c.id)}"><span>${c.name}</span></button>`).join('')}</div>
    <div class="opts"><div class="opt"><label>PAINT</label><div class="swatches"><i style="background:#e0802e" class="on"></i><i style="background:#2b9bff"></i><i style="background:#9b5cff"></i><i style="background:#25d07a"></i></div></div>
    <div class="opt"><label>LAPS</label><div class="step"><b>−</b><span>3</span><b>+</b></div></div>
    <div class="opt"><label>CPU</label><div class="seg"><i>EASY</i><i class="on">NORMAL</i><i>HARD</i></div></div></div>
  <button class="go">NEXT <span>▸</span></button></div>
  </div>`;
const hud = (dim) => `<div class="hud dr-hud ${dim ? 'dim' : ''}">
  <div class="pos"><b>2</b><sup>nd</sup><small>/4</small></div>
  <div class="lap"><span>LAP</span><b>2<small>/3</small></b><span class="time">1:12.48</span></div>
  <div class="order">${['penguin', 'duck', 'hamster', 'capybara'].map((id, i) => `<div class="chip ${id === 'duck' ? 'me' : ''}"><em>${i + 1}</em><img src="${P(id)}"></div>`).join('')}</div>
  <svg class="map" viewBox="-20 -260 260 400"><path d="M0 0 L0 -120 C10 -200 60 -235 110 -230 C170 -220 185 -180 170 -160 C150 -120 150 -80 160 -60 C175 -20 205 0 200 30 C190 90 150 115 140 110 C100 100 60 95 50 90 C20 70 0 40 0 0Z" fill="none" stroke="rgba(255,255,255,.85)" stroke-width="14" stroke-linejoin="round"/><path d="M0 0 L0 -120 C10 -200 60 -235 110 -230 C170 -220 185 -180 170 -160 C150 -120 150 -80 160 -60 C175 -20 205 0 200 30 C190 90 150 115 140 110 C100 100 60 95 50 90 C20 70 0 40 0 0Z" fill="none" stroke="#2a2370" stroke-width="7"/><circle cx="0" cy="-24" r="11" fill="#4fe8ff" stroke="#fff" stroke-width="3"/><circle cx="1" cy="-6" r="13" fill="#ffd24f" stroke="#fff" stroke-width="4"/><circle cx="0" cy="-14" r="10" fill="#ff6b5a"/><circle cx="0" cy="-40" r="10" fill="#ffb347"/></svg>
  <div class="cores"><span>⚡</span><div class="cbar"><i style="width:70%"></i></div><b>7/10</b><small>NEXT UPGRADE</small></div>
  <div class="speedo"><svg viewBox="0 0 200 120"><path d="M20 110 A80 80 0 0 1 180 110" stroke="rgba(255,255,255,.15)" stroke-width="16" fill="none" stroke-linecap="round"/><path d="M20 110 A80 80 0 0 1 160 52" stroke="url(#g)" stroke-width="16" fill="none" stroke-linecap="round"/><defs><linearGradient id="g"><stop offset="0" stop-color="#4fe8ff"/><stop offset="1" stop-color="#ff4fd8"/></linearGradient></defs></svg><b>312</b><small>KM/H</small></div>
  <div class="steer"><button>◀</button><button>▶</button></div>
  <div class="acts">
    <button class="act rocket">${ICON.rocket}<span class="n">×2</span>${pips(2)}</button>
    <button class="act shield cd" style="--p:62%">${ICON.shield}${pips(1)}</button>
    <button class="act boost big">${ICON.boost}<span class="meter"><i style="height:80%"></i></span>${pips(2)}<label>BOOST</label></button>
    <button class="act drift">DRIFT</button>
  </div>
  ${dim ? '' : '<div class="toast">🚀 ROCKET HIT ON ZAPPY! <em>SHIELD BLOCKED</em></div>'}
  <button class="pause">❚❚</button>
</div>`;
if (s === 'race') h = hud(false);
if (s === 'upgrade') h = hud(true) + `<div class="dr-upg">
  <div class="dr-uh"><small>⚡ 10 CORES COLLECTED</small><h1>PICK AN UPGRADE</h1></div>
  <div class="dr-cards">
    <button class="uc rocket">${ICON.rocket}<b>ROCKET POD</b><div class="lv">LV 2 → <em>3</em></div><p>Fire <em>3 homing rockets</em> per salvo. Hits spin racers out.</p>${pips(3)}</button>
    <button class="uc shield on">${ICON.shield}<b>SHIELD DOME</b><div class="lv">LV 1 → <em>2</em></div><p>Blocks hits for <em>4s</em>. At LV3 it <em>reflects rockets</em> back!</p>${pips(2)}</button>
    <button class="uc boost">${ICON.boost}<b>TURBO</b><div class="lv">LV 2 → <em>3</em></div><p>Boost <em>+60% speed</em>, recharges faster, rams rivals aside.</p>${pips(3)}</button>
  </div>
  <div class="dr-auto"><i></i><span>Auto-pick in 3…</span></div></div>`;
if (s === 'results') h = `<div class="dr-res">
  <div class="dr-win">SIR QUACK WINS!</div>
  <div class="dr-tbl">${[['duck', 'SIR QUACK', '3:41.07', 'BEST LAP 1:10.9'], ['capybara', 'KAPOW', '+1.82', '12 ROCKET HITS'], ['hamster', 'ZAPPY', '+4.30', 'MOST CORES · 34'], ['penguin', 'PINGO', '+9.15', 'TOP SPEED 341']].map((r, i) => `<div class="dr-row ${i === 0 ? 'me' : ''}"><em>${i + 1}</em><img src="${P(r[0])}"><b>${r[1]}</b><span>${r[2]}</span><small>${r[3]}</small></div>`).join('')}</div>
  <div class="dr-btns"><button class="pill">↻ REMATCH</button><button class="pill hot">NEXT TRACK ▸</button></div></div>`;
document.getElementById('ui').innerHTML = h;
