// Plays the page the way a person would, on a desktop and on a phone, and screenshots each state.
//   node tools/ui-check.mjs [--dist | --url=https://...]
// --dist tests the built index.html instead of the dev server, --url a page that is already served.
import fs from 'node:fs';
import path from 'node:path';
import { devices } from 'playwright';
import { ROOT, startDev, serveStatic, launchBrowser, assertGpu, watchPage, bye } from './browser.mjs';

const out = path.join(ROOT, '.shots');
fs.mkdirSync(out, { recursive: true });
const given = process.argv.find((a) => a.startsWith('--url='))?.slice('--url='.length);
const url = given ?? (process.argv.includes('--dist') ? await serveStatic(path.join(ROOT, 'dist')) : await startDev());
const browser = await launchBrowser();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const failures = [];
const expect = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures.push(what); };

async function open(context, query = '') {
  const page = await context.newPage();
  const errors = watchPage(page);
  await page.goto(url + query);
  await page.waitForFunction(() => window.__era?.ready || document.querySelector('#loading.failed'), null, { timeout: 180000 });
  await sleep(1200);
  return { page, errors };
}
const shot = (page, name) => page.screenshot({ path: path.join(out, `ui-${name}.png`) });
const mode = (page) => page.evaluate(() => window.__era.mode);
const eye = (page) => page.evaluate(() => window.__era.camera.position.toArray().map(Math.round));

// ---------------- desktop
const desktop = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const d = await open(desktop);
await assertGpu(d.page);
expect(await mode(d.page) === 'title', 'opens on the title');
await shot(d.page, '1-title');
await d.page.click('button.primary');
await sleep(9000);
expect(await mode(d.page) === 'film', 'play starts the film');
const t = await d.page.evaluate(() => window.__era.filmTime);
expect(t > 6 && t < 11, `film runs in real time (t=${t.toFixed(1)} s after 9 s)`);
await shot(d.page, '2-film');
await d.page.keyboard.press('Escape');
await sleep(600);
expect(await mode(d.page) === 'fly', 'esc leaves the film for free flight');
const a = await eye(d.page);
await d.page.keyboard.down('KeyW');
await sleep(1200);
await d.page.keyboard.up('KeyW');
const b = await eye(d.page);
expect(Math.hypot(a[0] - b[0], a[2] - b[2]) > 15, `W flies forward (${a} → ${b})`);
await d.page.keyboard.down('Space');
await sleep(900);
await d.page.keyboard.up('Space');
const c = await eye(d.page);
expect(c[1] > b[1] + 8, `space goes up (${b[1]} → ${c[1]})`);
for (const [i, era] of [[3, 'medieval'], [5, 'today']]) {
  await d.page.click(`.ui-eras button[data-era="${era}"]`);
  await sleep(3400);
  const p = await eye(d.page);
  const want = await d.page.evaluate((e) => window.__era.views[e].position.map(Math.round), era);
  expect(Math.hypot(p[0] - want[0], p[1] - want[1], p[2] - want[2]) < 8, `button ${i} flies to ${era}`);
  await shot(d.page, `3-fly-${era}`);
}
await d.page.keyboard.press('Digit0');
await sleep(3000);
await shot(d.page, '4-fly-disc');
await d.page.mouse.click(640, 300);
await sleep(400);
const locked = await d.page.evaluate(() => !!document.pointerLockElement);
console.log(`     pointer lock after click: ${locked} (headless may refuse it)`);
await d.page.close();

// recording mode shows nothing but the world
const r = await open(desktop, '?hud=0');
await sleep(1500);
const visible = await r.page.evaluate(() => [...document.body.children].filter((n) => n.tagName !== 'SCRIPT' && n.tagName !== 'CANVAS' && getComputedStyle(n).display !== 'none' && getComputedStyle(n).opacity !== '0').map((n) => n.className || n.id));
expect(visible.length === 0, `?hud=0 hides all UI (${visible.join(',') || 'nothing visible'})`);
expect(await mode(r.page) === 'film', '?hud=0 plays the film');
await shot(r.page, '5-nohud');
await r.page.close();

// ---------------- phone
for (const [name, viewport] of [['portrait', { width: 390, height: 844 }], ['landscape', { width: 844, height: 390 }]]) {
  const phone = await browser.newContext({ ...devices['Pixel 7'], viewport });
  const p = await open(phone);
  await shot(p.page, `6-phone-${name}-title`);
  await p.page.tap('.ui-title button[data-a="fly"]');
  await sleep(5200);
  expect(await mode(p.page) === 'fly', `phone ${name}: tap starts free flight`);
  await shot(p.page, `7-phone-${name}-fly`);
  const q = await p.page.evaluate(() => ({
    quality: window.__era.renderer.getPixelRatio(),
    overflow: document.documentElement.scrollWidth > window.innerWidth,
    small: [...document.querySelectorAll('.ui button')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 34).length,
    off: [...document.querySelectorAll('.ui button')].filter((b) => { const r = b.getBoundingClientRect(); return b.offsetParent && (r.left < -1 || r.right > window.innerWidth + 1 || r.bottom > window.innerHeight + 1 || r.top < -1); }).length,
  }));
  expect(!q.overflow && !q.off, `phone ${name}: every button on screen (${q.off} off, ${q.small} small)`);
  expect(p.errors.length === 0, `phone ${name}: no errors`);
  if (p.errors.length) console.log(p.errors.slice(0, 5).join('\n'));
  await phone.close();
}

// ---------------- sound: render a stretch offline and measure it
const s = await open(desktop, '?mute');
const wav = await s.page.evaluate(() => window.__era.film.soundtrack());
const buf = Buffer.from(wav, 'base64');
fs.writeFileSync(path.join(out, 'soundtrack.wav'), buf);
const samples = new Int16Array(buf.buffer, buf.byteOffset + 44, (buf.length - 44) >> 1);
const rms = (from, to) => { let sum = 0, n = 0; for (let i = Math.floor(from * 96000); i < Math.floor(to * 96000) && i < samples.length; i++) { sum += (samples[i] / 32768) ** 2; n++; } return 10 * Math.log10(sum / n + 1e-12); };
let peak = 0;
for (const v of samples) peak = Math.max(peak, Math.abs(v));
console.log(`     soundtrack ${(samples.length / 96000).toFixed(1)} s, peak ${(peak / 32768).toFixed(2)}`);
for (const [name, from, to] of [['overview', 1, 4], ['stone', 8, 14], ['ancient', 17, 23], ['medieval', 26, 32], ['industrial', 35, 41], ['today', 45, 50], ['future', 54, 60], ['finale', 67, 71]]) {
  const level = rms(from, to);
  expect(level > -48 && level < -8, `sound over ${name}: ${level.toFixed(1)} dB`);
}
expect(peak < 32767, 'soundtrack does not clip');

const errors = [...new Set([...d.errors, ...r.errors, ...s.errors])];
if (errors.length) console.error(`\n${errors.length} page error(s):\n${errors.slice(0, 12).map((e) => e.slice(0, 600)).join('\n')}`);
await bye(errors.length || failures.length ? 1 : 0);
