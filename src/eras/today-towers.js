// The modern city's buildings: nine kinds of tower that differ in outline, not just in size, the low blocks
// between them, and the clutter every real roof carries.
import { heightAt, occupyRect } from '../world/layout.js';
import { OAK } from '../world/trees.js';
import { corridorDistance, filmCamera } from '../film/path.js';
import { frame } from './common.js';
import { roofPlant } from './today-life.js';
import { Rng } from '../core/math.js';

const GLASS = [0x8db2c6, 0x5d7d97, 0xa8916a, 0x7f9d90, 0xbccad1, 0x52636f, 0x9db7c4, 0x6d8c9e];
const STONE = [0xd8cfbf, 0xc4b8a4, 0xe6e2d8, 0xcfb292, 0xa9aaa8, 0xece7dc];
const BRICK = [0x9c6e5c, 0x8a6454, 0xb08c76];
const ROOF = [0x8f8b82, 0x77736c, 0xb4b0a6, 0x6a6660, 0x9c8a74, 0xc8c4ba];
const TILE = [0xa4583e, 0x8c4c3a, 0xb46a48, 0x6a6a70];

export const TOWER_KINDS = ['deco', 'slab', 'drum', 'twist', 'chisel', 'octagon', 'flats', 'bundle', 'brick'];

export function createTowers(ctx) {
  const { m, rng, movers, trees } = ctx;
  const plant = new Rng(31337);            // its own stream, so adding roof plant moves no buildings

  /** Corners of a rectangle, optionally cut, as a ring at height y (counter-clockwise from above). */
  const ring = (x, y, z, rot, w, d, cut = 0) => {
    const f = frame(x, y, z, rot);
    const a = w / 2, b = d / 2, c = Math.min(cut, a * 0.9, b * 0.9);
    const pts = c > 0
      ? [[-a + c, b], [a - c, b], [a, b - c], [a, -b + c], [a - c, -b], [-a + c, -b], [-a, -b + c], [-a, b - c]]
      : [[-a, b], [a, b], [a, -b], [-a, -b]];
    return pts.map(([px, pz]) => f(px, 0, pz));
  };

  /** A box placed in the frame of a building at (x, z). */
  const part = (x, z, rot) => (lx, y, lz, w, h, d, mat, color, extra = {}) => {
    const p = frame(x, 0, z, rot)(lx, 0, lz);
    m.box(mat, { x: p[0], y, z: p[2], w, h, d, rot, color, ...extra });
  };

  /** Ledges and piers on the walls the film passes close to, so they have real depth. */
  const relief = (x, y, z, w, h, d, rot, storey, bay, color) => {
    if (corridorDistance(x, y + h * 0.7, z) > 170) return;
    for (let k = storey; k < h - 0.4; k += storey) m.box('facade', { x, y: y + k - 0.17, z, w: w + 0.7, h: 0.34, d: d + 0.7, rot, color, bottom: true });
    const f = frame(x, y, z, rot);
    for (const [span, place] of [[w, (u, side) => f(u, 0, side * (d / 2 + 0.16))], [d, (u, side) => f(side * (w / 2 + 0.16), 0, u)]]) {
      const bays = Math.floor((span - Math.min(0.6, span * 0.1)) / bay);
      for (let i = 0; i <= bays; i += 2) {
        for (const side of [-1, 1]) {
          const p = place((i - bays / 2) * bay, side);
          m.box('facade', { x: p[0], y, z: p[2], w: 0.46, h: h + 0.5, d: 0.46, rot, color });
        }
      }
    }
  };

  /** Parapet, stair head, air handlers and one of: water tank, fans, panels, garden, helipad. */
  const roof = (x, y, z, w, d, rot, { wall = 0xc8c4ba, mast = 0.35 } = {}) => {
    const put = part(x, z, rot);
    const f = frame(x, y, z, rot);
    for (const s of [-1, 1]) {
      put(0, y, s * (d / 2 - 0.15), w, 0.9, 0.3, 'plain', wall);
      put(s * (w / 2 - 0.15), y, 0, 0.3, 0.9, d - 0.6, 'plain', wall);
    }
    if (Math.min(w, d) < 7) return;
    roofPlant(m, plant, x, y, z, w, d, rot);
    const sx = rng.range(-w * 0.22, w * 0.22), sz = rng.range(-d * 0.1, d * 0.1);
    put(sx, y, sz, w * rng.range(0.2, 0.34), rng.range(1.8, 3.6), d * rng.range(0.18, 0.3), 'plain', rng.pick(ROOF));
    const side = rng.sign(), row = side * d * 0.31;
    const count = Math.max(2, Math.floor(w / 4.2));
    for (let i = 0; i < count; i++) put(-w * 0.36 + (i * w * 0.72) / (count - 1), y, row, 1.7, rng.range(0.7, 1.3), 1.5, 'plain', rng.pick([0xd6d3cb, 0x9ea09e, 0xe4e2da]));
    const extra = rng.int(0, 5);
    const p = f(-w * 0.22, 0, -row * 0.85);
    if (extra === 0) {
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) m.beam('iron', [p[0] + a, y, p[2] + b], [p[0] + a, y + 2, p[2] + b], 0.25, 0x55504a);
      m.cylinder('plain', { x: p[0], y: y + 2, z: p[2], r: 1.7, h: 2.7, seg: 12, color: 0x8a6a4c });
      m.cone('iron', { x: p[0], y: y + 4.7, z: p[2], r: 1.9, h: 1.1, seg: 12, color: 0x6a625a });
    } else if (extra === 1) {
      for (let i = 0; i < 3; i++) {
        const q = f(-w * 0.26 + i * 3.1, 0, -row * 0.85);
        m.cylinder('plain', { x: q[0], y, z: q[2], r: 1.2, h: 1.4, seg: 14, color: 0xb4b6b4, capColor: 0x3a3c3e });
      }
    } else if (extra === 2) {
      for (let i = 0; i < 3; i++) put(0, y + 0.5, -row + side * i * 1.9, w * 0.7, 0.16, 1.2, 'solar', 0x1c2c4a);
    } else if (extra === 3) {
      put(-w * 0.1, y, -row * 0.8, w * 0.6, 0.4, d * 0.28, 'garden', 0xa8d878);
    } else if (extra === 4 && Math.min(w, d) > 13) {
      const q = f(w * 0.12, 0, -row * 0.6), r = Math.min(w, d) * 0.24;
      m.disc('plain', { x: q[0], y: y + 0.15, z: q[2], r, seg: 24, color: 0x5c5f62 });
      m.disc('plain', { x: q[0], y: y + 0.2, z: q[2], r: r * 0.86, inner: r * 0.72, seg: 24, color: 0xd8b438 });
    }
    if (rng.chance(mast)) {
      // antennas only up high: on a low roof close to the lens one reads as a stray pole
      const length = rng.range(7, 17);
      if (y - heightAt(p[0], p[2]) > 38) m.beam('iron', [p[0], y, p[2]], [p[0], y + length, p[2]], 0.28, 0xb8bcbe);
    }
  };

  const EYES = [44, 45, 46, 47, 48, 49, 50].map((t) => filmCamera(t).position);
  /** Real depth on a glass face: a slab edge at every floor and fins down it, between two rings of its outline. */
  const proud = (x, z, lower, upper, storey, { slab = 0xb4aea2, fin = 0x828c94, every = 3.8 } = {}) => {
    if (Math.min(...EYES.map((e) => Math.hypot(e[0] - x, e[2] - z))) > 230) return;
    const n = lower.length;
    const out = (p, k, up = 0) => [x + (p[0] - x) * k, p[1] + up, z + (p[2] - z) * k];
    const at = (u, i) => [0, 1, 2].map((a) => lower[i][a] + (upper[i][a] - lower[i][a]) * u);
    const floors = Math.max(1, Math.round((upper[0][1] - lower[0][1]) / storey));
    for (let f = 0; f <= floors; f++) {
      const ringAt = Array.from({ length: n }, (_, i) => at(f / floors, i));
      m.loft('white', [ringAt.map((p) => out(p, 1.045, -0.2)), ringAt.map((p) => out(p, 1.045, 0.2))], slab, {});
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const side = Math.hypot(lower[j][0] - lower[i][0], lower[j][2] - lower[i][2]);
      const bays = Math.max(1, Math.round(side / every));
      for (let b = 0; b < bays; b++) {
        const t = b / bays;
        const foot = [0, 1, 2].map((a) => lower[i][a] + (lower[j][a] - lower[i][a]) * t);
        const head = [0, 1, 2].map((a) => upper[i][a] + (upper[j][a] - upper[i][a]) * t);
        m.beam('white', out(foot, 1.035), out(head, 1.035), 0.2, fin);
      }
    }
  };

  /** One tower. Returns the height it reaches above its ground. */
  const tower = (x, z, w, d, h, rot, kind) => {
    const y = heightAt(x, z) - 0.3;
    const glass = rng.pick(GLASS), stone = rng.pick(STONE), seed = rng.next() * 10;
    const pod = rng.range(5, 10);
    const pw = w + rng.range(3, 8), pd = d + rng.range(2, 6);
    const podRoof = rng.pick(ROOF);
    m.box('facade', { x, y, z, w: pw, h: pod, d: pd, rot, color: rng.pick(STONE), floor: 3.4, bay: 3, seed, top: 'plain', topColor: podRoof });
    const put = part(x, z, rot);
    for (const s of [-1, 1]) put(0, y + pod, s * (pd / 2 - 0.2), pw, 0.8, 0.4, 'plain', 0xd8d4ca);
    if (rng.chance(0.45)) put(0, y + pod, pd / 2 - 1.6, pw - 2, 0.35, 2.2, 'garden', 0xa8d878);
    const b = y + pod;

    if (kind === 'deco') {
      // stone setbacks climbing to a stepped crown and a needle
      let at = b;
      for (const [share, k] of [[0.48, 1], [0.24, 0.76], [0.16, 0.56], [0.08, 0.38], [0.04, 0.22]]) {
        const th = h * share, cw = w * k, cd = d * k;
        put(0, at, 0, cw, th, cd, 'facade', stone, { floor: 3.6, bay: 2.3, seed, v0: at - y, top: 'plain', topColor: 0xa49e92 });
        for (const s of [-1, 1]) {
          for (const u of [-0.5, -0.17, 0.17, 0.5]) {
            put(u * cw, at, s * (cd / 2 + 0.15), 0.8, th + 1.2, 0.7, 'facade', 0xe8e0ce);
          }
        }
        at += th;
        put(0, at - 0.3, 0, cw + 0.9, 0.7, cd + 0.9, 'facade', 0xe8e0ce);
      }
      m.beam('iron', [x, at, z], [x, at + h * 0.16, z], 0.8, 0xd8dcde);
    } else if (kind === 'slab') {
      // a thin glass wall of a building with a stone service core standing proud at one end
      const sw = w * 1.3, sd = d * 0.52;
      put(-1.5, b, 0, sw, h, sd, 'glass', glass, { floor: 3.8, bay: 1.7, seed, top: 'plain', topColor: 0x7d7a72 });
      put(sw / 2 + 0.2, b, 0, 4, h + 5, sd * 0.78, 'facade', stone, { floor: 3.8, bay: 3.6, seed });
      for (let k = 1; k < 4; k++) put(-1.5, b + (h * k) / 4, 0, sw + 0.5, 1.0, sd + 0.5, 'white', 0xdcdad2);
      const q = frame(x, 0, z, rot)(-1.5, 0, 0);
      roof(q[0], b + h, q[2], sw, sd, rot, { mast: 0.7 });
    } else if (kind === 'drum') {
      // a glass drum with an open ring held above its roof
      const r = Math.min(w, d) * 0.52;
      m.cylinder('glass', { x, y: b, z, r, h, seg: 36, color: glass, floor: 3.9, bay: 2.2, seed, capColor: 0x8a867c, cap: 'plain' });
      for (let k = h * 0.34; k < h; k += h * 0.33) m.cylinder('white', { x, y: b + k, z, r: r + 0.5, h: 1.3, seg: 36, color: 0xdedbd2 });
      m.cylinder('white', { x, y: b + h + 4.5, z, r: r + 1.1, h: 1.1, seg: 36, color: 0xe4e2da, cap: false });
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        m.beam('white', [x + Math.cos(a) * r * 0.94, b + h, z + Math.sin(a) * r * 0.94], [x + Math.cos(a) * (r + 1), b + h + 5.4, z + Math.sin(a) * (r + 1)], 0.5, 0xe4e2da);
      }
      m.cylinder('plain', { x, y: b + h, z, r: r * 0.42, h: 3.2, seg: 18, color: 0xa8a59c });
    } else if (kind === 'twist') {
      const floors = Math.floor(h / 4);
      const rings = [];
      for (let k = 0; k <= floors; k++) {
        const t = k / floors;
        rings.push(ring(x, b + k * 4, z, rot + t * 1.35, w * (1 - t * 0.24), d * 0.78 * (1 - t * 0.24), Math.min(w, d) * 0.17));
      }
      m.loft('glass', rings, glass, { floor: 4, bay: 2.1, seed, cap: 'plain', capColor: 0x8a867c });
      for (let k = 0; k < floors; k++) proud(x, z, rings[k], rings[k + 1], 4);
      for (let i = 1; i < rings[0].length; i += 2) {
        for (let k = 0; k < floors; k += 2) m.beam('white', rings[k][i], rings[Math.min(floors, k + 2)][i], 0.55, 0xdedcd4);
      }
    } else if (kind === 'chisel') {
      // glass walls rising to one steep slanted roof
      const lean = h * 0.17;
      const top = ring(x, b + h - lean, z, rot, w * 0.82, d * 0.76, 1.8);
      const c = Math.cos(rot), s = Math.sin(rot);
      const slanted = top.map((p) => [p[0], p[1] + lean * (((p[0] - x) * c - (p[2] - z) * s) / (w * 0.82) + 0.5), p[2]]);
      m.loft('glass', [ring(x, b, z, rot, w, d, 2.2), slanted], glass, { floor: 3.9, bay: 2, seed, cap: 'glass' });
      for (let i = 0; i < slanted.length; i++) m.beam('white', slanted[i], slanted[(i + 1) % slanted.length], 0.8, 0xe6e4dc);
    } else if (kind === 'octagon') {
      // cut corners, two setbacks and a mast
      let at = b;
      for (const [share, k] of [[0.74, 1], [0.17, 0.76], [0.09, 0.5]]) {
        const cut = Math.min(w, d) * 0.28 * k;
        m.loft('glass', [ring(x, at, z, rot, w * k, d * k, cut), ring(x, at + h * share, z, rot, w * k, d * k, cut)], glass, { floor: 3.9, bay: 1.9, seed, cap: 'plain', capColor: 0xb4b0a6 });
        proud(x, z, ring(x, at, z, rot, w * k, d * k, cut), ring(x, at + h * share, z, rot, w * k, d * k, cut), 3.9);
        at += h * share;
        m.loft('white', [ring(x, at - 0.8, z, rot, w * k + 0.8, d * k + 0.8, cut), ring(x, at + 0.4, z, rot, w * k + 0.8, d * k + 0.8, cut)], 0xe2dfd6, {});
      }
      m.beam('iron', [x, at, z], [x, at + h * 0.14, z], 0.7, 0xd8dcde);
      m.beam('iron', [x, at + h * 0.14, z], [x, at + h * 0.2, z], 0.3, 0xd8dcde);
    } else if (kind === 'flats') {
      // apartments: a balcony at every floor down both long sides, split by fins
      const fw = w * 1.08, fd = d * 0.6, wall = rng.pick([0xf0ece2, 0xe2d4c0, 0xd8dcda, 0xd8b498]);
      put(0, b, 0, fw, h, fd, 'facade', wall, { floor: 3.1, bay: 2.7, seed, top: 'plain', topColor: rng.pick(ROOF) });
      for (let k = 3.1; k < h; k += 3.1) for (const s of [-1, 1]) put(0, b + k, s * (fd / 2 + 0.75), fw * 0.94, 0.25, 1.5, 'white', 0xece9e0, { bottom: true });
      const fin = rng.pick([0xa8664c, 0x7c8c90, 0xe8e4da, 0xc89a5c]);
      for (const u of [-0.48, 0, 0.48]) put(u * fw, b, 0, 1.1, h + 1.6, fd + 3.2, 'plain', fin);
      roof(x, b + h, z, fw, fd, rot);
    } else if (kind === 'bundle') {
      // four square shafts that stop at different heights
      const shares = [1, 0.84, 0.66, 0.5], turn = rng.int(0, 3);
      const spots = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      spots.forEach(([a, c], i) => {
        const th = h * shares[(i + turn) % 4];
        const q = frame(x, 0, z, rot)(a * w * 0.235, 0, c * d * 0.235);
        m.box('glass', { x: q[0], y: b, z: q[2], w: w * 0.46, h: th, d: d * 0.46, rot, color: glass, floor: 3.9, bay: 1.9, seed: seed + i, top: 'plain', topColor: 0x77746c });
        roof(q[0], b + th, q[2], w * 0.46, d * 0.46, rot, { wall: 0x9aa0a4, mast: shares[(i + turn) % 4] === 1 ? 1 : 0 });
      });
    } else {
      // older brick, with stone bands and a heavy cornice
      const wall = rng.pick(BRICK), bw = w * 0.84, bd = d * 0.84;
      put(0, b, 0, bw, h, bd, 'facade', wall, { floor: 3.4, bay: 2.3, seed, top: 'plain', topColor: 0x7a766c });
      relief(x, b, z, bw, h, bd, rot, 3.4, 2.3, wall);
      for (const k of [0.1, 0.66, 0.9]) put(0, b + h * k, 0, bw + 0.8, 0.8, bd + 0.8, 'facade', 0xe0d6c4);
      put(0, b + h, 0, bw + 1.8, 1.3, bd + 1.8, 'facade', 0xe0d6c4, { bottom: true });
      roof(x, b + h + 1.3, z, bw, bd, rot, { wall: 0xd8cebc });
    }
    occupyRect(x, z, pw + 1, pd + 1, rot);
  };

  /** One low building with a furnished roof. */
  const block = (x, z, w, d, h, rot) => {
    const y = heightAt(x, z) - 0.2;
    const kind = rng.next();
    const glassy = kind < 0.16;
    const color = glassy ? rng.pick(GLASS) : kind < 0.34 ? rng.pick(BRICK) : rng.pick(STONE);
    const bay = rng.range(2.3, 3.4), floor = rng.range(3.0, 3.6);
    m.box(glassy ? 'glass' : 'facade', { x, y, z, w, h, d, rot, color, floor, bay, seed: rng.next() * 9, top: 'plain', topColor: rng.pick(ROOF) });
    if (!glassy && h > 11) relief(x, y, z, w, h, d, rot, floor, bay, color);
    roof(x, y + h, z, w, d, rot, { wall: glassy ? 0x9aa0a4 : color, mast: 0.12 });
    occupyRect(x, z, w, d, rot, 1);
  };

  /** A pitched-roof town house. */
  const terrace = (x, z, w, d, rot) => {
    const y = heightAt(x, z) - 0.2, h = rng.range(6, 9.5);
    m.box('plaster', { x, y, z, w, h, d, rot, color: rng.pick([0xe6dccb, 0xd9c3a0, 0xc8d0d4, 0xb98a6c, 0xf0ece4]), floor: 2.9, bay: 2.5, top: false, seed: rng.next() * 9 });
    m.gable('tile', { x, y: y + h, z, w, d, h: d * 0.28, rot, color: rng.pick(TILE), over: 0.3, wall: 'plaster', wallColor: 0xe6dccb });
    occupyRect(x, z, w, d, rot, 0.6);
  };

  /** A car park: bays painted on the tarmac and most of them full. */
  const carpark = (ground, x, z, w, d, rot, colors) => {
    ground.rect(x, z, w, d, rot, 0x6c6e70, 1);
    const f = frame(x, 0, z, rot);
    for (let row = -d / 2 + 4; row <= d / 2 - 4; row += 9) {
      for (let col = -w / 2 + 2.4; col <= w / 2 - 2.4; col += 2.9) {
        const line = f(col - 1.45, 0, row);
        ground.rect(line[0], line[2], 0.5, 5, rot, 0xd8d6cc, 0.75);
        if (rng.chance(0.62)) {
          const p = f(col, 0, row);
          movers.stand(rng.chance(0.25) ? 'suv' : 'car', p[0], p[2], { heading: rot + (rng.chance(0.5) ? Math.PI : 0), color: rng.pick(colors), y: heightAt(p[0], p[2]) + 0.05 });
        }
      }
    }
    for (let k = -1; k <= 1; k++) {
      const p = f(k * w * 0.34, 0, 0);
      trees.add(OAK, p[0], p[2], { scale: 0.34 });
    }
    occupyRect(x, z, w, d, rot);
  };

  return { tower, block, terrace, carpark, roof };
}
