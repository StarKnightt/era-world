// Real-time frame rate while the film plays, at 1920x1080 on the RTX 4060: the page's own frames are counted
// over three seconds at moments across the film, with the frame limiter off so the headroom shows.
//   node tools/perf.mjs [--q=high] [--w=1920 --h=1080] [--dist] [--params=...]
import path from 'node:path';
import { startDev, serveStatic, launchBrowser, assertGpu, watchPage, bye, ROOT } from './browser.mjs';

const opt = (name, def) => { const a = process.argv.find((x) => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : def; };
const url = process.argv.includes('--dist') ? await serveStatic(path.join(ROOT, 'dist')) : await startDev();
const moments = [['whole disc', 0.2], ['dive', 4], ['stone age', 8.5], ['ancient', 18], ['medieval', 27.5], ['industrial', 36], ['today', 45], ['future', 55], ['rise', 61.5], ['finale', 69]];
const browser = await launchBrowser({ extraArgs: ['--disable-frame-rate-limit', '--disable-gpu-vsync'] });
const page = await browser.newPage({ viewport: { width: Number(opt('w', 1920)), height: Number(opt('h', 1080)) }, deviceScaleFactor: 1 });
const errors = watchPage(page);
await page.goto(`${url}?q=${opt('q', 'high')}&noadapt&mute&${opt('params', '')}`);
await assertGpu(page);
await page.waitForFunction(() => window.__era?.ready, null, { timeout: 180000 });
let worst = 1e9;
for (const [name, t] of moments) {
  const fps = await page.evaluate(async (t) => {
    window.__era.play(t);
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    await wait(500);
    const a = window.__era.frames, t0 = performance.now();
    await wait(2800);
    await window.__era.renderer.backend.device.queue.onSubmittedWorkDone();
    return ((window.__era.frames - a) * 1000) / (performance.now() - t0);
  }, t);
  worst = Math.min(worst, fps);
  console.log(`[perf] ${name.padEnd(12)} ${fps.toFixed(0).padStart(4)} fps`);
}
console.log(`[perf] slowest moment ${worst.toFixed(0)} fps ${worst >= 60 ? '(holds 60)' : '(BELOW 60)'}`);
if (errors.length) console.error(errors.slice(0, 5).join('\n'));
await bye(errors.length || worst < 60 ? 1 : 0);
