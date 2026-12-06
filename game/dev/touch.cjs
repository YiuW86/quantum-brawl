const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--allow-file-access-from-files'] });
  const p = await b.newPage({ viewport: { width: 800, height: 380 }, hasTouch: true, isMobile: true });
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.goto('file://' + process.cwd() + '/dist/index.html');
  await p.waitForSelector('.title-screen', { timeout: 60000 });
  await p.evaluate(() => { const a = window.__app; a.sel.training = true; a.startMatch(); });
  await p.waitForTimeout(4500);
  const pos = () => p.evaluate(() => { const f = window.__app.match.human; return { x: +f.x.toFixed(2), y: +f.y.toFixed(2), st: f.state }; });
  console.log('start', await pos());
  // joystick drag to the right using pointer events
  const zone = await p.$('.stick-zone'); const bb = await zone.boundingBox();
  const cx = bb.x + 120, cy = bb.y + bb.height * 0.6;
  await p.evaluate(([cx, cy]) => {
    const z = document.querySelector('.stick-zone');
    const ev = (t, x, y) => z.dispatchEvent(new PointerEvent(t, { pointerId: 7, clientX: x, clientY: y, bubbles: true, pointerType: 'touch' }));
    ev('pointerdown', cx, cy); ev('pointermove', cx + 60, cy);
    window.__endStick = () => ev('pointerup', cx + 60, cy);
  }, [cx, cy]);
  await p.waitForTimeout(700);
  console.log('after stick right', await pos());
  await p.evaluate(() => window.__endStick());
  const jb = await (await p.$('.b-jump')).boundingBox();
  await p.touchscreen.tap(jb.x + jb.width / 2, jb.y + jb.height / 2);
  await p.waitForTimeout(250);
  console.log('after jump', await pos());
  const pb = await (await p.$('.b-special')).boundingBox();
  await p.touchscreen.tap(pb.x + pb.width / 2, pb.y + pb.height / 2);
  await p.waitForTimeout(100);
  console.log('after special', await pos());
  await p.screenshot({ path: '/tmp/claude-0/s/256096811966/scratchpad/t1.png' });
  await b.close();
})();
