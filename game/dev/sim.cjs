const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--allow-file-access-from-files'] });
  const p = await b.newPage({ viewport: { width: 640, height: 360 } });
  p.on('pageerror', e => console.log('PAGEERR', e.message, e.stack));
  await p.goto('file://' + process.cwd() + '/dist/index.html');
  await p.waitForSelector('.title-screen', { timeout: 60000 });
  for (const stage of ['quantum', 'castle', 'quantum', 'castle']) {
    for (const lvl of [process.argv[2] ? +process.argv[2] : 2]) {
      const r = await p.evaluate(async ([stage, lvl]) => {
        const app = window.__app;
        app.renderer.setAnimationLoop(null);
        const { Match } = { Match: app.match?.constructor };
        const ids = ['penguin', 'hamster', 'duck', 'capybara'];
        const cfg = { stage, players: ids.map(id => ({ char: id, bot: true, level: lvl })), stocks: 3 };
        app.startMatch(cfg);
        await new Promise(r => setTimeout(r, 1200));
        const m = app.match;
        let frames = 0;
        while (m.phase !== 'end' && frames < 60 * 600) { m.update(1 / 60); frames++; }
        const out = { stage, secs: Math.round(frames / 60), place: m.placements.map(f => f.id).join('>'), stats: m.fighters.map(f => `${f.id}: ko${f.stats.kos} fall${f.stats.falls} dealt${Math.round(f.stats.dealt)}`).join(' | ') };
        app.endMatch();
        return out;
      }, [stage, lvl]);
      console.log(JSON.stringify(r));
    }
  }
  await b.close();
})();
