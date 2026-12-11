// What makes the modern streets read as lived in: pavements full of people, cyclists at the kerb, people on the
// crossings, bus stops with queues, street trees, and on the roofs water tanks, plant and billboards.
import { Rng } from '../core/math.js';
import { filmCamera } from '../film/path.js';
import { RIDE } from '../life/crowd.js';
import { Path } from '../life/movers.js';
import { OAK } from '../world/trees.js';
import { heightAt, isFree, frame, waterDistance, polar } from './common.js';

const WEAR = [0xe8e4dc, 0x2c2e34, 0xc83a2c, 0x2e62a8, 0xe0a824, 0x3a7a4c, 0x8a8e94, 0xd86a30, 0x5a3a6a, 0xf4f0e8, 0x24408a];
const SIGNS = [0xe8402c, 0x1c78d0, 0xffc428, 0x24a868, 0xf4f0e8, 0xe85a9c, 0x30c4c8, 0xff7a1c];

// where the film is while it is over the city
const EYES = Array.from({ length: 15 }, (_, i) => filmCamera(40 + i).position);
/** Distance over the ground from the film's flight past the city. */
export const fromFilm = (x, z) => Math.min(...EYES.map((e) => Math.hypot(e[0] - x, e[2] - z)));

/** A hoarding on steel legs with a bold abstract poster, turned to face the flight. */
function billboard(m, rng, x, y, z, w) {
  const eye = filmCamera(45).position;
  const rot = Math.atan2(eye[0] - x, eye[2] - z) + rng.range(-0.35, 0.35);
  const f = frame(x, y, z, rot);
  const h = w * 0.46, lift = 2.2;
  for (const s of [-w * 0.36, w * 0.36]) {
    m.beam('iron', f(s, -0.3, -0.3), f(s, lift + h * 0.8, -0.3), 0.4, 0x5a5e62);
    m.beam('iron', f(s, -0.3, -2.4), f(s, lift + h * 0.6, -0.3), 0.25, 0x5a5e62);
  }
  const back = f(0, lift, -0.15);
  m.box('iron', { x: back[0], y: back[1], z: back[2], w: w + 0.5, h: h + 0.4, d: 0.25, rot, color: 0x2e3236 });
  const quad = (x0, y0, x1, y1, color, out) => m.quad('sign', f(x0, lift + y0, out), f(x1, lift + y0, out), f(x1, lift + y1, out), f(x0, lift + y1, out), color);
  // a muted ground, a "photograph" built of patches of related colour, and lines of lettering
  const [paper, ink, ...hues] = rng.pick([
    [0xe8e0d0, 0x2a3038, 0x3c6c8c, 0x7ca4b4, 0xd8b484, 0x5c7c4c], [0x1e2c44, 0xf0ece0, 0xc86c3c, 0xe8b45c, 0x8c3c44, 0x3c5c84],
    [0x8c2c28, 0xf4ecdc, 0xd89c4c, 0x5c1c20, 0xe8c4a4, 0xb44c34], [0x2c5c50, 0xf0ecdc, 0x84b49c, 0xd8d4a4, 0x1c3c38, 0x5c9470],
  ]);
  quad(-w / 2, 0.2, w / 2, h + 0.2, paper, 0.02);
  const left = rng.chance(0.5);
  const x0 = left ? -w * 0.47 : -w * 0.03, pw = w * 0.5;
  quad(x0, 0.45, x0 + pw, h - 0.05, hues[0], 0.04);
  for (let i = 0; i < 7; i++) {
    const a = rng.range(0, 0.75), b = rng.range(0, 0.65);
    quad(x0 + a * pw, 0.45 + b * (h - 0.5), x0 + (a + rng.range(0.12, 0.25)) * pw, 0.45 + (b + rng.range(0.12, 0.35)) * (h - 0.5), rng.pick(hues), 0.05 + i * 0.002);
  }
  const t0 = left ? w * 0.09 : -w * 0.44;
  for (const [up, tall, long] of [[0.7, 0.17, 1], [0.49, 0.13, 0.75], [0.3, 0.045, 0.9], [0.2, 0.045, 0.7]]) {
    // each line broken into "words"
    let at = t0;
    while (at < t0 + w * 0.35 * long) {
      const word = rng.range(0.04, 0.11) * w;
      quad(at, h * up, Math.min(at + word, t0 + w * 0.36 * long), h * (up + tall), ink, 0.06);
      at += word + w * 0.015;
    }
  }
}

/** Extra rooftop plant on a roof w x d at height y: a water tank on stilts, ducts, a cluster of units. */
export function roofPlant(m, rng, x, y, z, w, d, rot) {
  if (Math.min(w, d) < 7 || fromFilm(x, z) > 520) return;
  const f = frame(x, y, z, rot);
  const above = y - heightAt(x, z);
  if (rng.chance(0.17) && above > 9 && above < 48 && Math.min(w, d) > 10) {
    billboard(m, rng, x, y + 0.8, z, Math.min(21, Math.max(w, d) * 1.05));
    return;
  }
  const flat = (lx, lz, fw, fd, up, mat, color) => { const p = f(lx, up, lz); m.box(mat, { x: p[0], y: p[1], z: p[2], w: fw, h: 0.18, d: fd, rot, color }); };
  const use = rng.next();
  if (use < 0.11 && Math.min(w, d) > 10) {
    // a pool with its deck, loungers and umbrellas
    flat(0, 0, w * 0.82, d * 0.78, 0.1, 'plain', 0xe8dcc4);
    flat(-w * 0.1, 0, w * 0.46, d * 0.4, 0.3, 'sign', 0x28b8d8);
    for (let i = 0; i < 4; i++) {
      const p = f(w * 0.28, 0.3, -d * 0.27 + i * d * 0.18);
      m.cone('paint', { x: p[0], y: p[1] + 1.4, z: p[2], r: 1.2, h: 0.55, seg: 9, color: rng.pick([0xe8402c, 0xf4f0e8, 0xffc428]) });
      m.beam('iron', [p[0], p[1], p[2]], [p[0], p[1] + 1.5, p[2]], 0.12, 0xd0d4d6);
    }
    return;
  }
  if (use < 0.3) {
    // a planted roof with paths across it
    flat(0, 0, w * 0.84, d * 0.8, 0.1, 'garden', 0xb4e080);
    flat(0, 0, w * 0.84, 0.9, 0.3, 'plain', 0xe0d4ba);
    flat(rng.range(-w * 0.2, w * 0.2), 0, 0.9, d * 0.8, 0.3, 'plain', 0xe0d4ba);
    for (let i = 0; i < 6; i++) { const p = f(rng.range(-w * 0.36, w * 0.36), 0.2, rng.range(-d * 0.34, d * 0.34)); m.dome('garden', { x: p[0], y: p[1], z: p[2], r: rng.range(0.7, 1.4), h: rng.range(0.7, 1.3), seg: 7, rings: 3, color: 0x90c060 }); }
    return;
  }
  if (use < 0.37 && Math.min(w, d) > 11) {
    // a court up top, lines and all
    flat(0, 0, w * 0.76, d * 0.68, 0.12, 'sign', rng.pick([0xc8603c, 0x3c8c6c, 0x3c70a8]));
    for (const [lx, lz, lw, ld] of [[0, d * 0.3, w * 0.7, 0.25], [0, -d * 0.3, w * 0.7, 0.25], [w * 0.35, 0, 0.25, d * 0.6], [-w * 0.35, 0, 0.25, d * 0.6], [0, 0, 0.25, d * 0.6]]) flat(lx, lz, lw, ld, 0.32, 'paint', 0xf4f4f0);
    return;
  }
  if (rng.chance(0.4)) {
    const p = f(rng.sign() * w * 0.27, 0, rng.sign() * d * 0.24);
    const r = rng.range(1.5, 2.2);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) m.beam('iron', [p[0] + a * r * 0.6, y, p[2] + b * r * 0.6], [p[0] + a * r * 0.6, y + 2.6, p[2] + b * r * 0.6], 0.26, 0x4a4640);
    m.cylinder('plain', { x: p[0], y: y + 2.4, z: p[2], r, h: r * 1.7, seg: 12, color: rng.pick([0x9a6a40, 0x7a5434, 0xb88c5c]) });
    for (const up of [0.35, 1.2]) m.cylinder('iron', { x: p[0], y: y + 2.4 + up * r, z: p[2], r: r + 0.06, h: 0.14, seg: 12, color: 0x33302c, cap: false });
    m.cone('iron', { x: p[0], y: y + 2.4 + r * 1.7, z: p[2], r: r + 0.25, h: r * 0.7, seg: 12, color: 0x6a625a });
  }
  // rows of condensers with dark fan grilles
  const rows = rng.int(1, 2), per = rng.int(2, 5);
  const ox = rng.range(-w * 0.18, w * 0.12), oz = rng.range(-d * 0.2, d * 0.2);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < per; i++) {
      const lx = ox + (i - per / 2) * 1.5, lz = oz + j * 1.7;
      if (Math.abs(lx) > w * 0.42 || Math.abs(lz) > d * 0.42) continue;
      const p = f(lx, 0, lz);
      m.box('plain', { x: p[0], y: p[1], z: p[2], w: 1.15, h: 0.95, d: 1.25, rot, color: rng.pick([0xe4e6e4, 0xc4c8ca, 0xa8acae]) });
      m.disc('plain', { x: p[0], y: p[1] + 0.97, z: p[2], r: 0.4, seg: 10, color: 0x24282a });
    }
  }
  // a duct run
  const a = f(-w * 0.38, 0.45, -d * 0.36), b = f(w * rng.range(0.05, 0.36), 0.45, -d * 0.36);
  m.beam('iron', a, b, 0.6, 0xb8bec2);
}

/** A concrete frame going up with a tower crane over it. */
function site(ctx, rng, x, z, rot, floors) {
  const { m, crowd } = ctx;
  const y = heightAt(x, z);
  const f = frame(x, y, z, rot);
  for (let k = 0; k <= floors; k++) {
    m.box('plain', { x, y: y + k * 3.6, z, w: 26, h: 0.45, d: 18, rot, color: 0xb8b4aa, bottom: true });
    if (k === floors) break;
    for (let i = -2; i <= 2; i++) for (const lz of [-8, 0, 8]) m.beam('plain', f(i * 6, k * 3.6, lz), f(i * 6, (k + 1) * 3.6, lz), 0.7, 0xa8a49a);
    if (k < floors - 3) m.box('paint', { x: f(0, 0, 9.1)[0], y: y + k * 3.6 + 0.5, z: f(0, 0, 9.1)[2], w: 25.6, h: 2.9, d: 0.2, rot, color: k % 2 ? 0x2c8c5c : 0x3c78b4 });
  }
  const top = floors * 3.6 + 24;
  const mast = [18, 0];
  for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.beam('paint', f(mast[0] + dx, 0, mast[1] + dz), f(mast[0] + dx, top, mast[1] + dz), 0.45, 0xf4b414);
  for (let h = 0; h < top - 3; h += 3.2) {
    m.beam('paint', f(mast[0] - 1, h, 1), f(mast[0] + 1, h + 3.2, 1), 0.25, 0xf4b414);
    m.beam('paint', f(mast[0] + 1, h, -1), f(mast[0] - 1, h + 3.2, -1), 0.25, 0xf4b414);
  }
  m.beam('paint', f(mast[0] + 13, top, 0), f(mast[0] - 30, top, 0), 1.3, 0xf4b414);
  m.beam('paint', f(mast[0], top + 8, 0), f(mast[0] - 26, top + 0.6, 0), 0.22, 0xf4b414);
  m.beam('paint', f(mast[0], top + 8, 0), f(mast[0] + 11, top + 0.6, 0), 0.22, 0xf4b414);
  m.beam('paint', f(mast[0], top, 0), f(mast[0], top + 8, 0), 0.8, 0xf4b414);
  const cw = f(mast[0] + 11, top - 2.4, 0);
  m.box('plain', { x: cw[0], y: cw[1], z: cw[2], w: 4.5, h: 2.4, d: 2.6, rot, color: 0x6c7074 });
  m.beam('iron', f(mast[0] - 17, top, 0), f(mast[0] - 17, floors * 3.6 + 5, 0), 0.14, 0x3a3e42);
  const load = f(mast[0] - 17, floors * 3.6 + 3.6, 0);
  m.box('paint', { x: load[0], y: load[1], z: load[2], w: 5, h: 1.2, d: 2, rot, color: 0xd04c24 });
  for (let i = 0; i < 14; i++) { const p = f(rng.range(-11, 11), floors * 3.6 + 0.45, rng.range(-7, 7)); crowd.add('worker', p[0], p[2], { y: p[1], wander: rng.range(0.5, 2), color: rng.pick([0xff8a1c, 0xffd21c]), scale: 1.4 }); }
}

/**
 * Building sites and crowded squares, each taking over a whole block of the grid near the flight. Returns the
 * ground they take, so the blocks planned there can be left unbuilt.
 */
export function landmarks(ctx, { inside, grid, pitch, clear }) {
  const { m, ground, crowd, trees } = ctx;
  const rng = new Rng(424242);
  const blocks = [];
  for (let i = -8; i <= 8; i++) {
    for (let j = -7; j <= 8; j++) {
      const c = grid(i * pitch, 0, j * pitch);
      if (inside(c[0], c[2]) && waterDistance(c[0], c[2]) > 36 && isFree(c[0], c[2], 21) && fromFilm(c[0], c[2]) < 320) blocks.push([c[0], c[2], rng.next()]);
    }
  }
  blocks.sort((a, b) => a[2] - b[2]);
  const taken = [];
  const apart = (x, z) => taken.every((t) => Math.hypot(t.x - x, t.z - z) > 95);
  const rot = Math.atan2(grid(1, 0, 0)[2] - grid(0, 0, 0)[2], grid(1, 0, 0)[0] - grid(0, 0, 0)[0]) * -1;
  let built = 0, squares = 0;
  for (const [x, z] of blocks) {
    if (!apart(x, z)) continue;
    if (built < 3 && clear(x, z, 34, heightAt(x, z) + 78)) {
      ground.rect(x, z, 40, 40, rot, 0xb49468, 0.98);
      site(ctx, rng, x, z, rot, rng.int(5, 9));
      taken.push({ x, z, r: 22 });
      built++;
    } else if (squares < 3) {
      ground.circle(x, z, 20, 0xd8c8a8, 1);
      ground.circle(x, z, 14, 0xbca484, 1);
      ground.circle(x, z, 5.5, 0x3c8ca8, 1);
      m.cylinder('plain', { x, y: heightAt(x, z), z, r: 5.8, h: 0.7, seg: 24, color: 0xe8e0d0, cap: false });
      for (let k = 0; k < 130; k++) {
        const a = rng.range(0, 6.28), d = rng.range(7, 19);
        crowd.add('plain', x + Math.cos(a) * d, z + Math.sin(a) * d, { wander: rng.chance(0.5) ? rng.range(0.8, 2.5) : 0, heading: rng.range(0, 6.3), color: rng.pick(WEAR), scale: 1.5 });
      }
      for (let k = 0; k < 11; k++) {
        const a = (k / 11) * Math.PI * 2;
        const px = x + Math.cos(a) * 16, pz = z + Math.sin(a) * 16;
        m.cone('paint', { x: px, y: heightAt(px, pz) + 2.4, z: pz, r: 2.1, h: 1.1, seg: 10, color: rng.pick(SIGNS) });
        m.beam('iron', [px, heightAt(px, pz), pz], [px, heightAt(px, pz) + 2.5, pz], 0.16, 0x8c9296);
      }
      for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2 + 0.15; trees.add(OAK, x + Math.cos(a) * 21, z + Math.sin(a) * 21, { scale: 0.45 }); }
      taken.push({ x, z, r: 21 });
      squares++;
    }
  }
  return taken;
}

/**
 * Street life along the runs of the grid: runs = [[x, z], ...][], each a stretch of street's centre line.
 * half = half the carriageway width.
 */
export function cityLife(ctx, { runs, half, grid, pitch, inside }) {
  const { m, crowd, trees } = ctx;
  const rng = new Rng(2025);
  const beside = (pts, off) => pts.map(([x, z], k) => {
    const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [x - ((b[1] - a[1]) / l) * off, z + ((b[0] - a[0]) / l) * off];
  });
  for (const run of runs) {
    const mid = run[run.length >> 1];
    const near = fromFilm(mid[0], mid[1]);
    const path = new Path(run.map(([x, z]) => [x, heightAt(x, z) + 0.12, z]));
    const busy = near < 330, seen = near < 560;
    for (const side of [-1, 1]) {
      // pavement
      const walkers = Math.round(path.length / (busy ? 13 : seen ? 34 : 120));
      for (let i = 0; i < walkers; i++) {
        crowd.walk(path, { kind: 'plain', y: 'path', offset: rng.range(0, path.length * 2), speed: rng.range(0.9, 1.6), lane: side * (half + rng.range(0.7, 2.0)), color: rng.pick(WEAR), scale: 1.4 });
      }
      // street trees in their own strip, with gaps for the doors
      const edge = beside(run, side * (half + 2.6));
      for (let k = 1; k < edge.length - 1; k += 2) {
        const [x, z] = edge[k];
        if (rng.chance(seen ? 0.82 : 0.4) && isFree(x, z, 0.5) && waterDistance(x, z) > 5) trees.add(OAK, x, z, { scale: rng.range(0.34, 0.5), tint: rng.pick([0xf0ffd0, 0xdcecb8, 0xfff4b8]) });
      }
    }
    // cyclists at the kerb, each way
    if (seen) {
      for (let i = 0; i < Math.round(path.length / (busy ? 55 : 130)); i++) {
        const way = rng.sign();
        crowd.walk(path, { kind: 'cyclist', pose: RIDE, y: 'path', offset: rng.range(0, path.length * 2), speed: rng.range(3.5, 5.5), lane: way * (half - 0.8), color: rng.pick(WEAR), scale: 1.45 });
      }
    }
    // a bus shelter with people waiting
    if (seen && path.length > 60 && rng.chance(0.75)) {
      const k = rng.int(2, run.length - 3);
      const side = rng.sign();
      const [x, z] = beside(run, side * (half + 1.5))[k];
      const a = run[k - 1], b = run[k + 1];
      const rot = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
      const y = heightAt(x, z);
      const f = frame(x, y, z, rot);
      const back = side * 1.0;
      for (const s of [-2.2, 2.2]) m.beam('iron', f(s, 0, back), f(s, 2.7, back), 0.18, 0x3a4044);
      const roof = f(0, 2.7, 0.2 * side);
      m.box('paint', { x: roof[0], y: roof[1], z: roof[2], w: 5.2, h: 0.22, d: 2.2, rot, color: rng.pick([0x1c78d0, 0xe8402c, 0x24a868]), bottom: true });
      const glass = f(0, 0.3, back);
      m.box('glass', { x: glass[0], y: glass[1], z: glass[2], w: 4.4, h: 2.1, d: 0.1, rot, color: 0x9ac4d4 });
      const ad = f(2.35, 0.4, 0.2 * side);
      m.box('sign', { x: ad[0], y: ad[1], z: ad[2], w: 0.16, h: 1.9, d: 1.3, rot, color: rng.pick(SIGNS) });
      for (let i = 0; i < 5; i++) {
        const q = f(rng.range(-2.6, 2.6), 0, rng.range(-0.5, 0.5));
        crowd.add('plain', q[0], q[2], { heading: rot + (side > 0 ? Math.PI : 0), color: rng.pick(WEAR), scale: 1.4 });
      }
    }
  }
  // people crossing at the junctions the film passes
  for (let i = -8; i <= 8; i++) {
    for (let j = -7; j <= 8; j++) {
      const lx = i * pitch + pitch / 2, lz = j * pitch + pitch / 2;
      const c = grid(lx, 0, lz);
      if (!inside(c[0], c[2]) || waterDistance(c[0], c[2]) < 14 || fromFilm(c[0], c[2]) > 360) continue;
      for (const [ax, az, bx, bz] of [[-7.5, 8, 7.5, 8], [8, -7.5, 8, 7.5], [-7.5, -8, 7.5, -8]]) {
        if (rng.chance(0.4)) continue;
        const a = grid(lx + ax, 0, lz + az), b = grid(lx + bx, 0, lz + bz);
        const way = new Path([[a[0], heightAt(a[0], a[2]) + 0.12, a[2]], [b[0], heightAt(b[0], b[2]) + 0.12, b[2]]]);
        const n = rng.int(2, 6);
        for (let k = 0; k < n; k++) crowd.walk(way, { y: 'path', offset: rng.range(0, way.length * 2), speed: rng.range(1, 1.7), lane: rng.range(-1.3, 1.3), color: rng.pick(WEAR), scale: 1.4 });
      }
    }
  }
}
