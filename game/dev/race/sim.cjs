const { chromium } = require('playwright');
(async () => {
  const [,, track='city', human='0', out=''] = process.argv;
  const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--allow-file-access-from-files'] });
  const p = await b.newPage({ viewport: { width: 1560, height: 720 } });
  p.on('pageerror', e => console.log('ERR', e.message)); p.on('console', m => { if (!/GPU stall/.test(m.text())) console.log('console:', m.text()); });
  await p.goto(`file://${__dirname}/sim.html?t=${track}&h=${human}`); await p.waitForFunction('window.done');
  if (out) {
    await p.evaluate(() => step(18)); await p.evaluate(() => shot()); await p.screenshot({ path: out });
  }
  let res = null;
  for (let i = 0; i < 40 && !res; i++) { await p.evaluate(() => step(10)); res = await p.evaluate(() => window.result ? JSON.stringify({ t: race.raceT.toFixed(1), rows: window.result.rows.map(r => [r.name, r.time.toFixed(1), r.finished, r.facts.join(' | '), r.upgrades.map(u=>u.id+u.lv).join(',')]) }) : null); }
  const st = await p.evaluate(() => JSON.stringify({ t: race.raceT.toFixed(1), len: race.track.length.toFixed(0), r: race.racers.map(r => [r.def.name, r.dist.toFixed(0), r.lap, r.stats.hits, r.v.toFixed(0)]) }));
  console.log(res || 'NO FINISH ' + st);
  await b.close();
})();
