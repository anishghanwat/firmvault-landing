// Exports the hero loop: node design/loop/render.js [seconds...]
// With no times it writes assets/firmvault-loop.mp4 and its poster; with times it only writes stills to $OUT.
// Needs playwright, ffmpeg and the Inter font.
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '../..'), FPS = 30, POSTER = 10;
const types = { '.html': 'text/html', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
(async () => {
  const server = http.createServer((q, r) => {
    const file = path.join(root, q.url);
    if (!fs.existsSync(file)) { r.writeHead(404); return r.end(); }
    r.setHeader('content-type', types[path.extname(file)] || 'application/octet-stream');
    fs.createReadStream(file).pipe(r);
  }).listen(0, '127.0.0.1');
  await new Promise(done => server.once('listening', done));
  const browser = await chromium.launch();
  const open = async () => {
    const page = await browser.newPage({ viewport: { width: 1024, height: 960 }, deviceScaleFactor: 1.25 });
    page.on('pageerror', e => { throw e; });
    await page.goto(`http://127.0.0.1:${server.address().port}/design/loop/index.html`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    return page;
  };
  const pages = await Promise.all([1, 2, 3, 4].map(open));
  const shot = async (t, o = {}, page = pages[0]) => { await page.evaluate(v => seek(v), t); return page.screenshot(o); };
  const times = process.argv.slice(2).map(Number);
  if (times.length) for (const t of times) await shot(t, { path: path.join(process.env.OUT || '.', `loop-${t}.png`) });
  else {
    await shot(POSTER, { path: path.join(root, 'assets/firmvault-loop-poster.jpg'), type: 'jpeg', quality: 86 });
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', FPS, '-c:v', 'png', '-i', '-',
      '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryslow', '-crf', '25',
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart',
      path.join(root, 'assets/firmvault-loop.mp4')], { stdio: ['pipe', 'inherit', 'inherit'] });
    const closed = new Promise(done => ff.on('close', done));
    const frames = Math.round(await pages[0].evaluate(() => DURATION) * FPS);
    for (let i = 0; i < frames; i += pages.length) {
      const batch = await Promise.all(pages.slice(0, frames - i).map((page, n) => shot((i + n) / FPS, {}, page)));
      for (const png of batch) if (!ff.stdin.write(png)) await new Promise(d => ff.stdin.once('drain', d));
    }
    ff.stdin.end();
    if (await closed) process.exitCode = 1;
  }
  await browser.close(); server.close();
})();
