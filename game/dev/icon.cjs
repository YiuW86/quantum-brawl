const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--allow-file-access-from-files'] });
  const p = await b.newPage({ viewport: { width: 800, height: 400 } });
  await p.goto('file://' + process.cwd() + '/dist/index.html');
  await p.waitForSelector('.title-screen', { timeout: 60000 });
  const out = await p.evaluate(async () => {
    const app = window.__app;
    // render a big penguin portrait using the app's portrait path
    const sizes = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192, play: 512 };
    const img = new Image(); img.src = app.bigIcon || app.portraits.penguin;
    await img.decode();
    const res = {};
    for (const [k, s] of Object.entries(sizes)) {
      const c = document.createElement('canvas'); c.width = c.height = s; const x = c.getContext('2d');
      const r = s * 0.22;
      x.beginPath(); x.moveTo(r, 0); x.arcTo(s, 0, s, s, r); x.arcTo(s, s, 0, s, r); x.arcTo(0, s, 0, 0, r); x.arcTo(0, 0, s, 0, r); x.closePath(); x.clip();
      const g = x.createLinearGradient(0, 0, s, s); g.addColorStop(0, '#5b4ff0'); g.addColorStop(1, '#e0267a'); x.fillStyle = g; x.fillRect(0, 0, s, s);
      const rg = x.createRadialGradient(s/2, s*0.45, 0, s/2, s*0.45, s*0.55); rg.addColorStop(0, 'rgba(120,240,255,.55)'); rg.addColorStop(1, 'rgba(120,240,255,0)'); x.fillStyle = rg; x.fillRect(0, 0, s, s);
      x.drawImage(img, -s * 0.1, -s * 0.14, s * 1.2, s * 1.2);
      res[k] = c.toDataURL('image/png').split(',')[1];
    }
    return res;
  });
  for (const [k, v] of Object.entries(out)) {
    const dir = k === 'play' ? '/tmp/claude-0/s/256096811966/scratchpad' : `../android/res/mipmap-${k}`;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(dir + (k === 'play' ? '/icon512.png' : '/ic_launcher.png'), Buffer.from(v, 'base64'));
  }
  await b.close();
})();
