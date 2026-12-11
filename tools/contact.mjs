// Frames of the film at chosen times, tiled into contact sheets so the whole flight can be judged at once.
//   node tools/contact.mjs                     every 2.5 s
//   node tools/contact.mjs 8 12.5 40           those times only (full size in .shots/film-<t>.png)
//   node tools/contact.mjs --q=film 20         with the heavy film settings
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT, startDev, launchBrowser, assertGpu, watchPage, bye } from './browser.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => { const a = args.find((x) => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : def; };
const asked = args.filter((a) => !a.startsWith('--')).map(Number);
const times = asked.length ? asked : Array.from({ length: 30 }, (_, i) => Math.min(72.9, i * 2.5));
const dir = path.join(ROOT, '.shots', 'contact');
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(dir, { recursive: true });

const url = await startDev();
const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: Number(opt('w', 1280)), height: Number(opt('h', 720)) } });
const errors = watchPage(page);
await page.goto(`${url}?shot=1&hud=0&q=${opt('q', 'high')}`);
await assertGpu(page);
await page.waitForFunction(() => window.__era?.ready || document.querySelector('#loading.failed'), null, { timeout: 180000 });
await page.evaluate(() => document.getElementById('loading')?.remove());

for (const [i, t] of times.entries()) {
  await page.evaluate((t) => window.__era.film.preroll(t), t);
  const file = path.join(dir, `f${String(i).padStart(2, '0')}.png`);
  await page.screenshot({ path: file });
  if (asked.length) fs.copyFileSync(file, path.join(ROOT, '.shots', `film-${t}.png`));
  process.stdout.write(`${t} `);
}
console.log('');

if (!asked.length) {
  // 6 frames to a sheet, 2 across, each labelled by its position
  for (let s = 0, n = 0; s < times.length; s += 6, n++) {
    const count = Math.min(6, times.length - s);
    const inputs = [];
    const chains = [];
    for (let k = 0; k < 6; k++) {
      inputs.push('-i', path.join(dir, `f${String(s + Math.min(k, count - 1)).padStart(2, '0')}.png`));
      chains.push(`[${k}:v]scale=800:450,drawtext=fontfile='C\\:/Windows/Fonts/arial.ttf':text='${times[s + Math.min(k, count - 1)]}s':x=10:y=10:fontsize=28:fontcolor=white:box=1:boxcolor=black@0.5[v${k}]`);
    }
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...inputs, '-filter_complex', `${chains.join(';')};[v0][v1][v2][v3][v4][v5]xstack=inputs=6:layout=0_0|w0_0|0_h0|w0_h0|0_h0+h2|w0_h0+h2`, '-frames:v', '1', path.join(ROOT, '.shots', `sheet-${n}.png`)]);
    console.log(`sheet-${n}.png: ${times.slice(s, s + 6).join(', ')} s`);
  }
}
const unique = [...new Set(errors)];
if (unique.length) console.error(unique.slice(0, 10).join('\n'));
await bye(unique.length ? 1 : 0);
