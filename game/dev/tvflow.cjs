// End-to-end TV test: local PeerJS server + static server, one TV page and two phone pads.
// usage: node dev/tvflow.cjs <outdir> <path-to-node_modules-with-peer>
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const OUT = process.argv[2] || '/tmp/claude-0/s/256096811966/scratchpad';
const PEERMOD = process.argv[3] || '/tmp/claude-0/s/256096811966/scratchpad/peersrv/node_modules/peer';
const DIST = path.join(__dirname, '..', 'dist');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const { ExpressPeerServer } = require(PEERMOD);
  const express = require(path.join(PEERMOD, '..', 'express'));
  const ex = express(), ps = ex.listen(9000, '127.0.0.1');
  ex.use('/', ExpressPeerServer(ps, { path: '/' }));
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.png': 'image/png' };
  const srv = http.createServer((q, s) => {
    const f = path.join(DIST, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
    fs.readFile(f, (e, d) => { if (e) { s.writeHead(404); s.end(); return; } s.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); s.end(d); });
  }).listen(8088, '127.0.0.1');
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const errs = [];
  const watch = (p, n) => { p.on('console', (m) => { if (m.type() === 'error') errs.push(n + ': ' + m.text()); }); p.on('pageerror', (e) => errs.push(n + ' PAGEERR ' + e.message)); };
  const tv = await b.newPage({ viewport: { width: 1280, height: 720 } }); watch(tv, 'tv');
  await tv.goto('http://127.0.0.1:8088/index.html?tv=1&ps=127.0.0.1:9000');
  await tv.waitForSelector('.title-screen', { timeout: 60000 }); await sleep(800);
  await tv.keyboard.press('Enter'); await tv.waitForSelector('.tv-lobby');
  await tv.waitForFunction(() => /^[A-Z]{4}$/.test(document.querySelector('.tvl-join .code')?.textContent), null, { timeout: 20000 });
  const code = await tv.$eval('.tvl-join .code', (e) => e.textContent);
  console.log('room', code);
  const phone = async (n) => {
    const p = await b.newPage({ viewport: { width: 860, height: 400 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); watch(p, 'phone' + n);
    await p.goto(`http://127.0.0.1:8088/pad.html?room=${code}&ps=127.0.0.1:9000`);
    await p.waitForSelector('.lobby', { timeout: 20000 });
    return p;
  };
  const p1 = await phone(1), p2 = await phone(2);
  await p2.click('.pc[data-id="capybara"]'); await p2.click('.ready'); await sleep(600);
  await tv.screenshot({ path: OUT + '/tv1_lobby.png' });
  await p1.screenshot({ path: OUT + '/ph1_lobby.png' });
  // start a race from phone 1
  await p1.click('.st.race'); await tv.waitForSelector('.track-screen'); await p1.waitForSelector('.menu');
  await p1.screenshot({ path: OUT + '/ph2_menu.png' });
  await p1.dispatchEvent('[data-d="right"]', 'pointerdown'); await sleep(300);
  await tv.screenshot({ path: OUT + '/tv2_track.png' });
  await p1.dispatchEvent('[data-d="ok"]', 'pointerdown');
  await tv.waitForFunction(() => window.__app.match?.isRace, null, { timeout: 20000 });
  await p1.waitForSelector('.pad.race');
  console.log('race track', await tv.evaluate(() => window.__app.match.track.def?.id ?? window.__app.lastRaceCfg.track));
  await tv.waitForFunction(() => window.__app.match.phase === 'race', null, { timeout: 40000 });
  const b1 = await p1.$('.ab.boost'); const bb = await b1.boundingBox();
  await p1.touchscreen.tap(bb.x + 5, bb.y + 5);
  await p1.dispatchEvent('.ab.boost', 'pointerdown'); await p2.dispatchEvent('.sb.l', 'pointerdown');
  await sleep(1500);
  const st = await tv.evaluate(() => window.__app.match.humans.map((h) => ({ src: h.src, boost: h.input.boost, steer: h.input.steer, v: +h.v.toFixed(1) })));
  console.log('race inputs', JSON.stringify(st));
  await p1.dispatchEvent('.ab.boost', 'pointerup'); await p2.dispatchEvent('.sb.l', 'pointerup');
  await tv.evaluate(() => { const m = window.__app.match; m.offerUpgrade(m.humans[0]); });
  await p1.waitForSelector('.pick:not(.hide)', { timeout: 5000 });
  await sleep(400);
  await tv.screenshot({ path: OUT + '/tv3_race.png' });
  await p1.screenshot({ path: OUT + '/ph3_pick.png' });
  await p1.click('.pick .uc[data-i="2"]'); await sleep(600);
  console.log('picks left', await tv.evaluate(() => window.__app.match.humans[0].picks.length));
  await p2.screenshot({ path: OUT + '/ph4_race.png' });
  // pause from phone 2, quit to lobby with the d-pad
  await p2.dispatchEvent('[data-pause]', 'pointerdown'); await tv.waitForSelector('.pause-overlay');
  await p2.waitForSelector('.menu', { timeout: 5000 });
  for (const d of ['down', 'down', 'down', 'down', 'ok']) { await p2.dispatchEvent(`[data-d="${d}"]`, 'pointerdown'); await sleep(250); }
  await tv.waitForSelector('.tv-lobby', { timeout: 8000 });
  await p1.waitForSelector('.lobby');
  console.log('back in lobby');
  // brawl
  await p2.click('.st[data-k="brawl"]'); await tv.waitForSelector('.stage-screen'); await sleep(500);
  await p1.dispatchEvent('[data-d="ok"]', 'pointerdown');
  await tv.waitForFunction(() => window.__app.match && !window.__app.match.isRace, null, { timeout: 20000 });
  await p1.waitForSelector('.pad.brawl'); await tv.waitForFunction(() => window.__app.match.phase === 'play', null, { timeout: 40000 }); await sleep(300);
  const x0 = await tv.evaluate(() => window.__app.match.fighters.map((f) => f.x.toFixed(2)));
  const z = await (await p1.$('.stick-zone')).boundingBox();
  await p1.touchscreen.tap(z.x + 100, z.y + 150);
  await p1.evaluate(({ x, y }) => {
    const zone = document.querySelector('.stick-zone');
    const ev = (t, cx) => zone.dispatchEvent(new PointerEvent(t, { pointerId: 7, clientX: cx, clientY: y, bubbles: true }));
    ev('pointerdown', x); ev('pointermove', x + 90);
  }, { x: z.x + 120, y: z.y + 160 });
  await p2.dispatchEvent('.tb.jump', 'pointerdown'); await sleep(1200);
  const x1 = await tv.evaluate(() => window.__app.match.fighters.map((f) => f.x.toFixed(2) + (f.src ? '@' + f.src : '')));
  console.log('brawl x before', x0.join(' '), 'after', x1.join(' '));
  await tv.screenshot({ path: OUT + '/tv4_brawl.png' });
  await p1.screenshot({ path: OUT + '/ph5_brawl.png' });
  console.log(errs.slice(0, 12).join('\n') || 'no errors');
  await b.close(); srv.close(); ps.close?.(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
