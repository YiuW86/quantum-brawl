const { chromium } = require('playwright');
(async () => {
  const [,, url, out, w, h] = process.argv;
  const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--allow-file-access-from-files'] });
  const p = await b.newPage({ viewport: { width: +(w||1600), height: +(h||700) } });
  p.on('console', m => console.log('console:', m.text())); p.on('pageerror', e => console.log('ERR', e.message));
  await p.goto(url); await p.waitForFunction('window.done', null, { timeout: 30000 }).catch(e=>console.log('timeout'));
  await p.screenshot({ path: out }); await b.close();
})();
