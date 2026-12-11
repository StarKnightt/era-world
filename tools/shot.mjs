// Screenshots of fixed views on the real GPU.
//   node tools/shot.mjs hero stone            named views
//   node tools/shot.mjs all --w=1920 --h=1080
//   node tools/shot.mjs --view=x,y,z,tx,ty,tz,fov --name=close
// Exits 1 on any page, shader or WebGPU validation error.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, startDev, launchBrowser, assertGpu, watchPage, bye } from './browser.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => { const a = args.find((x) => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : def; };
const names = args.filter((a) => !a.startsWith('--'));
const W = Number(opt('w', 1600)), H = Number(opt('h', 900));
const out = path.resolve(ROOT, opt('out', '.shots'));
fs.mkdirSync(out, { recursive: true });

const url = await startDev();
const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const errors = watchPage(page, { echo: args.includes('--echo') });
await page.goto(`${url}?shot=1&hud=0&q=${opt('q', 'high')}${opt('params', '') ? `&${opt('params', '')}` : ''}`);
await assertGpu(page);
try {
  await page.waitForFunction(() => window.__era?.ready || document.querySelector('#loading.failed'), null, { timeout: Number(opt('timeout', 180000)) });
} catch (e) {
  console.error(errors.slice(0, 12).join('\n'));
  await bye(1, 'page never became ready');
}
if (await page.$('#loading.failed')) {
  console.error(errors.slice(0, 12).join('\n'));
  await bye(1, await page.textContent('#loading span'));
}
await page.evaluate(() => { const l = document.getElementById('loading'); if (l) l.remove(); });

const views = [];
const custom = opt('view', '');
if (custom) {
  const [x, y, z, tx, ty, tz, fov, hour] = custom.split(',').map(Number);
  views.push([opt('name', 'custom'), { position: [x, y, z], target: [tx, ty, tz], fov: fov || 50, hour: hour || 0 }]);
}
const known = await page.evaluate(() => Object.keys(window.__era.views));
for (const n of names.includes('all') ? known : names) views.push([n, n]);

for (const [name, view] of views) {
  const t = Date.now();
  const stats = await page.evaluate(([v, time]) => window.__era.shot(v, { time }), [view, Number(opt('t', 20))]);
  const file = path.join(out, `${name}.png`);
  await page.screenshot({ path: file });
  console.log(`[shot] ${name} → ${path.relative(ROOT, file)}  draws ${stats.draws}  tris ${stats.triangles}  (${Date.now() - t} ms)`);
}

const unique = [...new Set(errors)];
if (unique.length) console.error(`\n${unique.length} error(s):\n${unique.slice(0, 15).map((e) => e.slice(0, 900)).join('\n')}`);
await bye(unique.length ? 1 : 0);
