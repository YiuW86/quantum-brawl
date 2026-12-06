const { chromium } = require('playwright');
const OUT = process.argv[2] || '/tmp/claude-0/s/256096811966/scratchpad';
const TRACK = process.argv[3] || 'city';
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--allow-file-access-from-files','--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const errs = [];
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  await p.goto('file://' + process.cwd() + '/dist/index.html');
  await p.waitForSelector('.title-screen', { timeout: 60000 });
  await p.waitForTimeout(1000);
  await p.click('.title-screen'); await p.waitForTimeout(1200);
  await p.screenshot({ path: OUT + '/r1_menu.png' });
  await p.click('[data-a="race"]'); await p.waitForTimeout(1500);
  await p.screenshot({ path: OUT + '/r2_racemenu.png' });
  await p.click('[data-a="race"]'); await p.waitForTimeout(2500);
  await p.click('.ccard[data-id="capybara"]'); await p.waitForTimeout(1500);
  await p.screenshot({ path: OUT + '/r3_select.png' });
  await p.click('.go'); await p.waitForTimeout(4000);
  await p.screenshot({ path: OUT + '/r4_track.png' });
  await p.click(`.scard[data-id="${TRACK}"]`); await p.waitForTimeout(1200);
  await p.screenshot({ path: OUT + '/r5_splash.png' });
  // let the human drive by autopilot, fast forward to mid race
  await p.waitForFunction('window.__app.match && window.__app.match.isRace', null, { timeout: 30000 });
  await p.evaluate(() => { const m = __app.match, h = m.humans[0]; const o = m.readInput.bind(m); m._ri = o; m.readInput = (x) => { o(x); const b = x.isBot; x.isBot = true; x.level = 3; m.think(x, 1/30); x.isBot = b; }; for (let i = 0; i < 30 * 30; i++) m.update(1/30); });
  await p.waitForTimeout(800);
  await p.screenshot({ path: OUT + '/r6_race.png' });
  // force an upgrade offer to show the picker
  await p.evaluate(() => { const m = __app.match; m.readInput = m._ri; m.offerUpgrade(m.humans[0]); });
  await p.waitForTimeout(700);
  await p.screenshot({ path: OUT + '/r7_pick.png' });
  await p.click('.pick .uc[data-i="0"]'); await p.waitForTimeout(300);
  await p.evaluate(() => { const m = __app.match; for (let i = 0; i < 30 * 140 && !m.ended; i++) m.update(1/30); });
  await p.waitForTimeout(2500);
  await p.screenshot({ path: OUT + '/r8_results.png' });
  console.log(errs.slice(0, 10).join('\n') || 'no errors');
  await b.close();
})();
