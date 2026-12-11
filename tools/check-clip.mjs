// Flies the film in code and finds how close the lens comes to anything that stands still.
//   node tools/check-clip.mjs [--min=7]
// check-flyers.mjs covers the moving things. Exits 1 if any building or tree comes nearer than --min metres.
import { startDev, launchBrowser, assertGpu, watchPage, bye } from './browser.mjs';

const min = Number(process.argv.find((a) => a.startsWith('--min='))?.slice(6) ?? 7);
const url = await startDev();
const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
watchPage(page);
await page.goto(`${url}?shot=1&hud=0&q=high`);
await assertGpu(page);
await page.waitForFunction(() => window.__era?.ready, null, { timeout: 180000 });

// CPU on purpose: a one-off geometry query that has to give the same answer on every machine
const report = await page.evaluate(() => {
  const CELL = 25, REACH = 40;
  const grid = new Map();
  const path = [];
  for (let t = 0; t <= window.__era.film.duration; t += 0.05) {
    const p = window.__era.airspace(t).camera.position;
    path.push({ t, p });
    const key = `${Math.floor(p[0] / CELL)},${Math.floor(p[2] / CELL)}`;
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(path.length - 1);
  }
  const near = (x0, x1, z0, z1, visit) => {
    const i0 = Math.floor((x0 - REACH) / CELL), i1 = Math.floor((x1 + REACH) / CELL);
    const j0 = Math.floor((z0 - REACH) / CELL), j1 = Math.floor((z1 + REACH) / CELL);
    if ((i1 - i0) * (j1 - j0) > 4000) return;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const list = grid.get(`${i},${j}`);
      if (list) for (const k of list) visit(path[k]);
    }
  };
  // distance from a point to a triangle (Ericson, Real-Time Collision Detection)
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const at = (a, u, s, v, w) => [a[0] + u[0] * s + v[0] * w, a[1] + u[1] * s + v[1] * w, a[2] + u[2] * s + v[2] * w];
  const toTriangle = (p, a, b, c) => {
    const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a);
    const d1 = dot(ab, ap), d2 = dot(ac, ap);
    let q;
    const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
    const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
    const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
    if (d1 <= 0 && d2 <= 0) q = a;
    else if (d3 >= 0 && d4 <= d3) q = b;
    else if (d6 >= 0 && d5 <= d6) q = c;
    else if (vc <= 0 && d1 >= 0 && d3 <= 0) q = at(a, ab, d1 / (d1 - d3), ac, 0);
    else if (vb <= 0 && d2 >= 0 && d6 <= 0) q = at(a, ab, 0, ac, d2 / (d2 - d6));
    else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) q = at(b, sub(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6)), ac, 0);
    else { const k = 1 / (va + vb + vc); q = at(a, ab, vb * k, ac, vc * k); }
    return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  };

  const closest = new Map();             // per mesh name: the nearest approach
  const note = (name, d, t, where) => {
    const old = closest.get(name);
    if (!old || d < old.d) closest.set(name, { name, d: +d.toFixed(1), t: +t.toFixed(2), where: where.map(Math.round) });
  };
  const kinds = {};
  window.__era.scene.updateMatrixWorld(true);
  window.__era.scene.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes?.position) return;
    const name = o.name || o.parent?.name || 'unnamed';
    kinds[name] = (kinds[name] ?? 0) + 1;
    const g = o.geometry;
    if (o.isInstancedMesh) {
      if (!g.boundingSphere) g.computeBoundingSphere();
      const s = g.boundingSphere, m = o.instanceMatrix.array;
      for (let i = 0; i < o.count; i++) {
        const e = m.subarray(i * 16, i * 16 + 16);
        const scale = Math.hypot(e[0], e[1], e[2]);
        if (scale < 1e-4) continue;
        const cx = e[0] * s.center.x + e[4] * s.center.y + e[8] * s.center.z + e[12];
        const cy = e[1] * s.center.x + e[5] * s.center.y + e[9] * s.center.z + e[13];
        const cz = e[2] * s.center.x + e[6] * s.center.y + e[10] * s.center.z + e[14];
        const r = s.radius * scale * 0.75;
        near(cx - r, cx + r, cz - r, cz + r, ({ t, p }) => {
          const d = Math.hypot(p[0] - cx, p[1] - cy, p[2] - cz) - r;
          if (d < REACH) note(`${name} (instance)`, d, t, [cx, cy, cz]);
        });
      }
      return;
    }
    const pos = g.attributes.position, index = g.index, w = o.matrixWorld.elements;
    const vert = (i) => {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      return [w[0] * x + w[4] * y + w[8] * z + w[12], w[1] * x + w[5] * y + w[9] * z + w[13], w[2] * x + w[6] * y + w[10] * z + w[14]];
    };
    const n = index ? index.count : pos.count;
    for (let i = 0; i + 2 < n; i += 3) {
      const a = vert(index ? index.getX(i) : i), b = vert(index ? index.getX(i + 1) : i + 1), c = vert(index ? index.getX(i + 2) : i + 2);
      const x0 = Math.min(a[0], b[0], c[0]), x1 = Math.max(a[0], b[0], c[0]);
      const y0 = Math.min(a[1], b[1], c[1]), y1 = Math.max(a[1], b[1], c[1]);
      const z0 = Math.min(a[2], b[2], c[2]), z1 = Math.max(a[2], b[2], c[2]);
      if (y1 < 5 || x1 - x0 > 600) continue;
      near(x0, x1, z0, z1, ({ t, p }) => {
        const bx = Math.max(x0 - p[0], 0, p[0] - x1), by = Math.max(y0 - p[1], 0, p[1] - y1), bz = Math.max(z0 - p[2], 0, p[2] - z1);
        const old = closest.get(name);
        if (Math.hypot(bx, by, bz) >= (old ? old.d : REACH)) return;
        const d = toTriangle(p, a, b, c);
        if (d < REACH) note(name, d, t, a);
      });
    }
  });
  return { list: [...closest.values()].sort((a, b) => a.d - b.d), kinds: Object.keys(kinds).length, samples: path.length };
});

console.log(`[clip] ${report.samples} camera positions against ${report.kinds} kinds of mesh`);
for (const r of report.list.slice(0, 14)) console.log(`  ${String(r.d).padStart(6)} m  at ${String(r.t).padStart(5)} s  ${r.name}  near ${r.where.join(', ')}`);
const bad = report.list.filter((r) => r.d < min);
console.log(bad.length ? `[clip] FAIL: ${bad.length} kinds come within ${min} m` : `[clip] PASS: nothing that stands still comes within ${min} m`);
await bye(bad.length ? 1 : 0);
