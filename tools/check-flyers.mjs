// Flies the whole film in code and measures how large every flying thing (and every person) gets on screen.
//   node tools/check-flyers.mjs [--step=0.05]
// Exits 1 if anything breaks the limits.
import { startDev, launchBrowser, assertGpu, watchPage, bye } from './browser.mjs';

const step = Number(process.argv.find((a) => a.startsWith('--step='))?.slice(7) ?? 0.05);
const url = await startDev();
const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
watchPage(page);
await page.goto(`${url}?shot=1&hud=0&q=high`);
await assertGpu(page);
await page.waitForFunction(() => window.__era?.ready, null, { timeout: 180000 });

const report = await page.evaluate((step) => {
  // largest share of the frame height anything may take, and the closest it may come, metres
  const LIMIT = {
    bird: { size: 0.045, near: 45 },
    pod: { size: 0.14, near: 55 },
    airship: { size: 0.22, near: 110 },
    balloon: { size: 0.18, near: 80 },
    drone: { size: 0.09, near: 36 },
    person: { size: 0.085, near: 28 },          // the detail pass wants figures that read at 20-40 m
    smoke: { cover: 0.16 },                 // share of frame height × opacity
  };
  const worst = {};
  const bad = new Map();
  const note = (key, entry) => {
    const old = bad.get(key);
    if (!old || entry.score > old.score) bad.set(key, entry);
  };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = (a) => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
  let checked = 0;
  for (let t = 0; t <= window.__era.film.duration; t += step) {
    const air = window.__era.airspace(t);
    const eye = air.camera.position;
    const F = unit(sub(air.camera.target, eye));
    const R = unit([-F[2], 0, F[0]]);
    const U = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]];
    const th = Math.tan((air.camera.fov * Math.PI) / 360);
    const see = (o) => {
      const v = sub([o.x, o.y, o.z], eye);
      const d = Math.hypot(...v);
      const z = dot(v, F);
      const inFrame = z > 0 && Math.abs(dot(v, R) / z) < th * (16 / 9) + o.radius / z && Math.abs(dot(v, U) / z) < th + o.radius / z;
      return { d, inFrame, size: o.radius / Math.max(d, 0.1) / th };
    };
    const solid = (o, kind, i) => {
      const s = see(o);
      s.d -= o.wander || 0;
      checked++;
      const w = (worst[kind] ??= { closest: 1e9, closestAt: 0, biggest: 0, biggestAt: 0 });
      if (s.d < w.closest) { w.closest = s.d; w.closestAt = t; }
      if (s.inFrame && s.size > w.biggest) { w.biggest = s.size; w.biggestAt = t; }
      const lim = LIMIT[kind];
      if (s.d < lim.near || (s.inFrame && s.size > lim.size)) note(`${kind}#${i}`, { kind, i, t: +t.toFixed(2), d: Math.round(s.d), size: +s.size.toFixed(3), at: [Math.round(o.x), Math.round(o.y), Math.round(o.z)], score: Math.max(lim.near / Math.max(s.d, 1), s.inFrame ? s.size / lim.size : 0) });
    };
    air.flyers.forEach((o, i) => solid(o, o.kind, i));
    air.people.forEach((o, i) => solid(o, 'person', i));
    air.puffs.forEach((o, i) => {
      if (o.alpha < 0.02) return;
      const s = see(o);
      checked++;
      if (!s.inFrame) return;
      const cover = Math.min(1.5, s.size) * o.alpha;
      const w = (worst.smoke ??= { closest: 1e9, closestAt: 0, biggest: 0, biggestAt: 0 });
      if (s.d < w.closest) { w.closest = s.d; w.closestAt = t; }
      if (cover > w.biggest) { w.biggest = cover; w.biggestAt = t; }
      if (cover > LIMIT.smoke.cover) note(`smoke#${i}`, { kind: `smoke:${o.kind}`, i, t: +t.toFixed(2), d: Math.round(s.d), size: +cover.toFixed(3), at: [Math.round(o.x), Math.round(o.y), Math.round(o.z)], score: cover / LIMIT.smoke.cover });
    });
  }
  return { worst, checked, bad: [...bad.values()].sort((a, b) => b.score - a.score) };
}, step);

console.log(`[flyers] ${report.checked.toLocaleString()} object-moments checked every ${step} s over the whole film`);
for (const [kind, w] of Object.entries(report.worst)) {
  console.log(`[flyers] ${kind.padEnd(8)} closest ${w.closest.toFixed(0).padStart(4)} m (t=${w.closestAt.toFixed(1)})   largest on screen ${(w.biggest * 100).toFixed(1)}% (t=${w.biggestAt.toFixed(1)})`);
}
if (report.bad.length) {
  const kinds = {};
  for (const b of report.bad) kinds[b.kind] = (kinds[b.kind] ?? 0) + 1;
  console.log(`[flyers] ${report.bad.length} over the limit:`, JSON.stringify(kinds));
  for (const b of report.bad.slice(0, 40)) console.log(`   ${b.kind} #${b.i} t=${b.t} d=${b.d}m size=${(b.size * 100).toFixed(1)}% at ${b.at}`);
} else console.log('[flyers] PASS: nothing flies close to the lens');
await bye(report.bad.length ? 1 : 0);
