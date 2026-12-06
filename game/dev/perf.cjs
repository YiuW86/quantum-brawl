const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--allow-file-access-from-files'] });
  const p = await b.newPage({ viewport: { width: 800, height: 380 } });
  await p.goto('file://' + process.cwd() + '/dist/index.html');
  await p.waitForSelector('.title-screen', { timeout: 60000 });
  for (const stage of ['quantum','castle']) {
    const r = await p.evaluate(async (stage) => {
      const a = window.__app; a.sel.stage = stage; a.sel.training = false; a.startMatch();
      await new Promise(r => setTimeout(r, 2500));
      a.renderer.info.autoReset = true;
      a.renderer.render(a.match.scene, a.match.camera);
      const i = a.renderer.info.render; const out = { stage, calls: i.calls, tris: i.triangles };
      a.endMatch(); return out;
    }, stage);
    console.log(JSON.stringify(r));
  }
  await b.close();
})();
