// The future's towers: nine forms that can be told apart by outline alone. All white structure, pale glass and
// planting, so they belong to one city.
import { heightAt, occupyCircle } from '../world/layout.js';
import { PALM, BUSH, OAK } from '../world/trees.js';
import { frame } from './common.js';
import { terrace } from './future-life.js';
import { Rng } from '../core/math.js';

const WHITE = 0xf6f4ee, PEARL = 0xe6e8e4, GLASS = [0x8fd0d4, 0x9cc4dc, 0xb4dcd0, 0xd2c8a4, 0x7fb8d8];
const LEAF = [0xffffff, 0xe8ffc0, 0xc8f0c8];

/** How far each form reaches from its centre, as a multiple of its radius (the hoop depends on height). */
export const reachOf = (kind, r, h) => (kind === 'hoop' ? h * 0.5 : r * ({ sail: 1.9, petals: 1.8, canopy: 2.1, forest: 1.5, needle: 1.35 }[kind] ?? 1.35));

export function createFutureTowers(ctx) {
  const { m, rng, ground, trees, crowd } = ctx;
  const folk = new Rng(4242);              // its own stream, so the people move no buildings

  /** A ring of n points: an ellipse a × b, turned by rot, with its corners squared off by `square`. */
  const oval = (x, y, z, a, b, rot = 0, n = 28, square = 1) => {
    const f = frame(x, y, z, rot);
    return Array.from({ length: n }, (_, i) => {
      const t = (i / n) * Math.PI * 2;
      const s = Math.sin(t), c = Math.cos(t);
      return f(Math.sign(s) * Math.pow(Math.abs(s), square) * a, 0, Math.sign(c) * Math.pow(Math.abs(c), square) * b);
    });
  };
  /** A flat white lip around a floor: the slab edge that reads from far away. */
  const lip = (x, y, z, a, b, rot, thick = 0.7, square = 1, color = WHITE) => {
    m.loft('white', [oval(x, y, z, a, b, rot, 28, square), oval(x, y + thick, z, a, b, rot, 28, square)], color, { cap: 'white' });
  };
  /** Shrubs around the edge of a terrace. */
  const planting = (x, y, z, a, b, rot, count) => {
    terrace(crowd, folk, x, y - 0.1, z, a, b, rot);
    const f = frame(x, y, z, rot);
    for (let i = 0; i < count; i++) {
      const t = (i / count) * Math.PI * 2 + rng.range(-0.2, 0.2);
      const p = f(Math.sin(t) * a, 0, Math.cos(t) * b);
      trees.add(rng.chance(0.15) ? OAK : BUSH, p[0], p[2], { y: p[1], scale: rng.range(0.5, 1.1) * (rng.chance(0.15) ? 0.55 : 1), tint: rng.pick(LEAF) });
    }
  };
  /** A quad wound so that it faces along `out`. */
  const facing = (mat, p0, p1, p2, p3, out, color, uvs, aux) => {
    const ax = p2[0] - p0[0], ay = p2[1] - p0[1], az = p2[2] - p0[2];
    const bx = p3[0] - p1[0], by = p3[1] - p1[1], bz = p3[2] - p1[2];
    const dot = (ay * bz - az * by) * out[0] + (az * bx - ax * bz) * out[1] + (ax * by - ay * bx) * out[2];
    if (dot >= 0) m.quad(mat, p0, p1, p2, p3, color, uvs, aux);
    else m.quad(mat, p1, p0, p3, p2, color, [uvs[1], uvs[0], uvs[3], uvs[2]], aux);
  };

  const forms = {
    /** Floors that swell and pinch, twisting as they rise, with ribs sweeping up the outside. */
    bloom(x, y, z, h, r, glass, seed) {
      const FLOOR = 4.4, floors = Math.floor(h / FLOOR);
      const radius = (t, k) => r * (1 - 0.34 * t * t) * (1 + 0.17 * Math.sin(k * 0.52 + seed));
      let top = r;
      for (let k = 0; k < floors; k++) {
        const t = k / floors, rr = radius(t, k);
        const cx = x + Math.sin(k * 0.27 + seed) * r * 0.14, cz = z + Math.cos(k * 0.27 + seed) * r * 0.14;
        const fy = y + k * FLOOR;
        m.cylinder('glass', { x: cx, y: fy, z: cz, r: rr * 0.8, h: FLOOR - 0.65, seg: 30, color: glass, floor: FLOOR, bay: 2.2, seed, cap: false });
        m.cylinder('white', { x: cx, y: fy + FLOOR - 0.65, z: cz, r: rr, h: 0.65, seg: 30, color: WHITE });
        if (k % 4 === 1) {
          m.cylinder('garden', { x: cx, y: fy + FLOOR, z: cz, r: rr * 0.97, h: 1.15, seg: 30, color: 0xe0f8a8, cap: false });
          planting(cx, fy + FLOOR + 0.1, cz, rr * 0.92, rr * 0.92, 0, Math.round(rr * 0.7));
        }
        top = rr;
      }
      const roof = y + floors * FLOOR;
      for (let i = 0; i < 4; i++) {
        let prev = null;
        for (let k = 0; k <= floors; k += 2) {
          const t = k / floors, a = seed + (i / 4) * Math.PI * 2 + t * 1.7, rr = r * (1 - 0.34 * t * t) * 1.2;
          const p = [x + Math.cos(a) * rr, y + k * FLOOR, z + Math.sin(a) * rr];
          if (prev) m.beam('white', prev, p, 0.75, PEARL);
          prev = p;
        }
      }
      m.dome('glass', { x, y: roof, z, r: top * 0.8, h: top * 0.9, color: glass, bay: 3, floor: 3 });
      m.cylinder('white', { x, y: roof + top * 0.85, z, r: 0.4, r2: 0.1, h: h * 0.14, seg: 8, color: WHITE });
    },

    /** A twisted square shaft wrapped by two ribbons of garden, ending in a slanted crown. */
    helix(x, y, z, h, r, glass, seed) {
      const steps = Math.round(h / 4);
      const at = (k) => { const t = k / steps; return { y: y + t * h, s: r * (1.02 - 0.34 * t), rot: seed + t * 2.5 }; };
      const rings = [];
      for (let k = 0; k <= steps; k++) { const a = at(k); rings.push(oval(x, a.y, z, a.s, a.s, a.rot, 24, 0.55)); }
      const last = rings[steps];
      rings[steps] = last.map((p, i) => [p[0], p[1] + Math.cos((i / last.length) * Math.PI * 2) * r * 0.9, p[2]]);
      m.loft('glass', rings, glass, { floor: 4, bay: 2.2, seed, smooth: true, cap: 'white', capColor: WHITE });
      // a point on the twisting skin: kf rings up, af points round, pushed out by `push`
      const skin = (kf, af, push) => {
        const k = Math.min(steps - 2, Math.floor(kf)), a = Math.floor(af) % 24, b = (a + 1) % 24, u = af - Math.floor(af), v = kf - k;
        const mixed = [0, 1, 2].map((c) => (rings[k][a][c] * (1 - u) + rings[k][b][c] * u) * (1 - v) + (rings[k + 1][a][c] * (1 - u) + rings[k + 1][b][c] * u) * v);
        return [x + (mixed[0] - x) * push, mixed[1], z + (mixed[2] - z) * push];
      };
      // two planted channels winding up it: one unbroken band with foliage spilling over its edges
      for (const start of [3, 15]) {
        const n = (steps - 2) * 5;
        let prev = null;
        for (let i = 0; i <= n; i++) {
          const kf = i / 5, af = (start + kf * 0.4) % 24;
          const p = skin(kf, af, 1.03);
          const wide = 0.75 + 0.3 * Math.sin(i * 1.7) + 0.2 * Math.sin(i * 0.6);
          const lo = [p[0], p[1] - wide, p[2]], hi = [p[0], p[1] + wide, p[2]];
          if (prev) m.quad('garden', prev[0], lo, hi, prev[1], 0xe0f8a8);
          prev = [lo, hi];
          const q = skin(kf, af + folk.range(-0.35, 0.35), 1.06);
          trees.add(BUSH, q[0], q[2], { y: q[1] + folk.range(-1.4, 0.4), scale: folk.range(0.4, 0.9), tint: folk.pick(LEAF) });
        }
      }
    },

    /** A thin curved blade that leans as it rises to a point. */
    sail(x, y, z, h, r, glass, seed) {
      const steps = Math.round(h / 4.5);
      const tall = h * 1.1;
      const rings = [], front = [], back = [];
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const wide = r * 1.6 * (1 - Math.pow(t, 2.4)) + 0.5, deep = r * 0.5 * (1 - 0.55 * t) + 0.3;
        const shift = r * 1.15 * t * t - r * 0.35;
        const f = frame(x, y + t * tall, z, seed);
        const c = f(shift, 0, 0);
        rings.push(oval(c[0], c[1], c[2], wide, deep, seed, 28, 0.9));
        front.push(f(shift + wide + 0.2, 0, 0));
        back.push(f(shift - wide - 0.2, 0, 0));
      }
      m.loft('glass', rings, glass, { floor: 4.5, bay: 2, seed, smooth: true, cap: 'white', capColor: WHITE });
      for (let k = 0; k < steps; k++) {
        m.beam('white', front[k], front[k + 1], 1.5, WHITE);
        m.beam('white', back[k], back[k + 1], 1.5, WHITE);
        if (k % 4 === 3) {
          const grown = (ring) => { const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cz = ring.reduce((s, p) => s + p[2], 0) / ring.length; return ring.map((p) => [cx + (p[0] - cx) * 1.08, p[1], cz + (p[2] - cz) * 1.16]); };
          const g = grown(rings[k]);
          m.loft('white', [g, g.map((p) => [p[0], p[1] + 0.8, p[2]])], WHITE, { cap: 'garden', capColor: 0xd8f4a0 });
        }
      }
      m.beam('white', front[steps], [front[steps][0], front[steps][1] + h * 0.12, front[steps][2]], 0.4, WHITE);
    },

    /** A hanging forest: offset terraces, each one a garden. */
    forest(x, y, z, h, r, glass, seed) {
      const tiers = Math.max(5, Math.round(h / 15));
      const th = h / tiers;
      for (let k = 0; k < tiers; k++) {
        const t = k / tiers;
        const a = r * (1.2 - 0.5 * t) * rng.range(0.9, 1.08), b = r * (0.92 - 0.38 * t) * rng.range(0.9, 1.1);
        const turn = seed + k * 0.62;
        const cx = x + Math.cos(turn * 1.7) * r * 0.26 * (1 - t), cz = z + Math.sin(turn * 1.7) * r * 0.26 * (1 - t);
        const fy = y + k * th;
        m.loft('glass', [oval(cx, fy, cz, a * 0.82, b * 0.82, turn, 28, 0.6), oval(cx, fy + th - 1.4, cz, a * 0.82, b * 0.82, turn, 28, 0.6)], glass, { floor: 3.4, bay: 2.2, seed: seed + k, smooth: true });
        lip(cx, fy + th - 1.4, cz, a * 1.12, b * 1.12, turn, 1.4, 0.6);
        m.loft('garden', [oval(cx, fy + th, cz, a * 1.08, b * 1.08, turn, 28, 0.6), oval(cx, fy + th + 0.7, cz, a * 1.02, b * 1.02, turn, 28, 0.6)], 0xd8f4a0, { cap: 'garden' });
        planting(cx, fy + th + 0.7, cz, a * 0.98, b * 0.98, turn, Math.round((a + b) * 0.9));
      }
    },

    /** A building shaped as a standing ring. */
    hoop(x, y, z, h, r, glass, seed, yaw) {
      const radius = h * 0.47, half = Math.max(4.2, h * 0.048), deep = Math.max(5.5, h * 0.062);
      const cy = y + radius + half * 0.4;
      const f = frame(x, 0, z, yaw);
      const side = f(1, 0, 0), ex = [side[0] - x, 0, side[2] - z];
      const front = f(0, 0, 1), ez = [front[0] - x, 0, front[2] - z];
      const n = 64;
      const point = (i, dr, dz) => {
        const a = (i / n) * Math.PI * 2;
        const rr = radius + dr;
        return [x + ex[0] * Math.cos(a) * rr + ez[0] * dz, cy + Math.sin(a) * rr, z + ex[2] * Math.cos(a) * rr + ez[2] * dz];
      };
      const step = (Math.PI * 2 * radius) / n;
      for (let i = 0; i < n; i++) {
        const a = ((i + 0.5) / n) * Math.PI * 2;
        const radial = [ex[0] * Math.cos(a), Math.sin(a), ex[2] * Math.cos(a)];
        const u0 = i * step, u1 = (i + 1) * step;
        const uv = (w) => [[u0, 0], [u1, 0], [u1, w], [u0, w]];
        const bays = [3.8, 2.4, seed, 999];
        for (const s of [-1, 1]) {
          facing('glass', point(i, -half, s * deep), point(i + 1, -half, s * deep), point(i + 1, half, s * deep), point(i, half, s * deep), [ez[0] * s, 0, ez[2] * s], glass, uv(half * 2), bays);
          facing('white', point(i, s * half, -deep), point(i + 1, s * half, -deep), point(i + 1, s * half, deep), point(i, s * half, deep), [radial[0] * s, radial[1] * s, radial[2] * s], WHITE, uv(deep * 2), [0, 0, 0, 0]);
          m.beam('white', point(i, half, s * deep), point(i + 1, half, s * deep), 1.5, WHITE);
          m.beam('white', point(i, -half, s * deep), point(i + 1, -half, s * deep), 1.5, WHITE);
        }
        // trees along the top of the arc
        if (Math.sin(a) > 0.55) {
          const p = point(i, half + 0.3, rng.range(-deep * 0.6, deep * 0.6));
          trees.add(BUSH, p[0], p[2], { y: p[1], scale: rng.range(1, 1.7), tint: rng.pick(LEAF) });
        }
      }
      // two splayed feet
      for (const s of [-1, 1]) {
        const foot = [x + ex[0] * s * radius * 0.52, y, z + ex[2] * s * radius * 0.52];
        m.cylinder('white', { x: foot[0], y: y - 1, z: foot[2], r: deep * 1.25, r2: deep * 0.7, h: radius * 0.2, seg: 20, color: WHITE });
      }
    },

    /** Two curved shells that part at the waist and meet again at the top, with a sky garden between them. */
    petals(x, y, z, h, r, glass, seed) {
      const steps = Math.round(h / 4.5);
      for (const s of [-1, 1]) {
        const rings = [], edge = [];
        for (let k = 0; k <= steps; k++) {
          const t = k / steps;
          const apart = r * (0.45 + 0.95 * Math.sin(Math.PI * t * 0.93)) * (t > 0.9 ? 1 - (t - 0.9) * 5 : 1);
          const f = frame(x, y + t * h * (s > 0 ? 1.12 : 0.94), z, seed);
          const c = f(s * apart, 0, 0);
          const wide = r * 0.52 * (1 - 0.7 * t * t) + 0.35, deep = r * 1.0 * (1 - 0.75 * Math.pow(t, 2.2)) + 0.35;
          rings.push(oval(c[0], c[1], c[2], wide, deep, seed, 24, 1));
          edge.push(f(s * (apart + wide + 0.25), 0, 0));
        }
        m.loft('glass', rings, glass, { floor: 4.5, bay: 2.1, seed, smooth: true, cap: 'white', capColor: WHITE });
        for (let k = 0; k < steps; k++) m.beam('white', edge[k], edge[k + 1], 1.3, WHITE);
        for (let k = 3; k < steps; k += 4) m.loft('white', [rings[k], rings[k].map((p) => [p[0], p[1] + 0.9, p[2]])].map((ring) => { const cx = ring.reduce((a, p) => a + p[0], 0) / ring.length, cz = ring.reduce((a, p) => a + p[2], 0) / ring.length; return ring.map((p) => [cx + (p[0] - cx) * 1.1, p[1], cz + (p[2] - cz) * 1.1]); }), WHITE, {});
      }
      for (const t of [0.42, 0.7]) {
        const rr = r * (0.45 + 0.95 * Math.sin(Math.PI * t * 0.93));
        lip(x, y + t * h, z, rr, rr * 0.7, seed, 1.2);
        m.disc('garden', { x, y: y + t * h + 1.25, z, r: rr * 0.95, seg: 28, color: 0xd8f4a0, squash: 0.7, rot: seed });
        planting(x, y + t * h + 1.3, z, rr * 0.6, rr * 0.4, seed, 9);
      }
    },

    /** A needle carrying round decks like leaves up a stalk. */
    needle(x, y, z, h, r, glass, seed) {
      const tall = h * 1.12;
      m.cylinder('white', { x, y, z, r: r * 0.5, r2: r * 0.16, h: tall, seg: 20, color: WHITE });
      for (let i = 0; i < 3; i++) {
        const a = seed + (i / 3) * Math.PI * 2;
        m.beam('white', [x + Math.cos(a) * r * 1.2, y, z + Math.sin(a) * r * 1.2], [x + Math.cos(a) * r * 0.28, y + tall * 0.55, z + Math.sin(a) * r * 0.28], 1.5, WHITE);
      }
      [[0.36, 1.3], [0.58, 1.05], [0.76, 0.82], [0.9, 0.56]].forEach(([t, k], i) => {
        const dy = y + tall * t, rr = r * k;
        const ox = x + Math.cos(seed + i * 2.2) * r * 0.18, oz = z + Math.sin(seed + i * 2.2) * r * 0.18;
        m.cylinder('white', { x: ox, y: dy - 3.2, z: oz, r: rr * 0.4, r2: rr, h: 2.2, seg: 32, color: WHITE, cap: false });
        m.cylinder('glass', { x: ox, y: dy - 1, z: oz, r: rr * 0.96, h: 5.6, seg: 32, color: glass, floor: 2.8, bay: 2, seed, cap: false });
        m.cylinder('white', { x: ox, y: dy + 4.6, z: oz, r: rr * 1.08, h: 0.9, seg: 32, color: WHITE });
        m.disc('garden', { x: ox, y: dy + 5.55, z: oz, r: rr * 0.98, seg: 28, color: 0xd8f4a0 });
        planting(ox, dy + 5.6, oz, rr * 0.82, rr * 0.82, 0, Math.round(rr));
      });
      m.cylinder('white', { x, y: y + tall, z, r: 0.5, r2: 0.08, h: h * 0.16, seg: 8, color: WHITE });
    },

    /** An hourglass in a white diagonal lattice. */
    diagrid(x, y, z, h, r, glass, seed) {
      const steps = 22;
      const radius = (t) => r * (1.2 - 0.62 * Math.sin(Math.PI * Math.min(1, t * 0.86)) + 0.1 * t);
      const rings = Array.from({ length: steps + 1 }, (_, k) => oval(x, y + (k / steps) * h, z, radius(k / steps), radius(k / steps), 0, 32));
      m.loft('glass', rings, glass, { floor: 4.2, bay: 2.1, seed, smooth: true });
      const strands = 9;
      for (const dir of [-1, 1]) {
        for (let i = 0; i < strands; i++) {
          let prev = null;
          for (let k = 0; k <= steps; k++) {
            const t = k / steps, a = (i / strands) * Math.PI * 2 + dir * t * 2.7 + seed;
            const rr = radius(t) + 0.45;
            const p = [x + Math.sin(a) * rr, y + t * h, z + Math.cos(a) * rr];
            if (prev) m.beam('white', prev, p, 0.75, WHITE);
            prev = p;
          }
        }
      }
      const top = radius(1);
      lip(x, y + h, z, top * 1.14, top * 1.14, 0, 1.3);
      planting(x, y + h + 1.3, z, top * 0.95, top * 0.95, 0, Math.round(top * 1.4));
      m.dome('glass', { x, y: y + h + 1.3, z, r: top * 0.66, h: top * 0.6, color: glass, bay: 3, floor: 3 });
    },

    /** A white stem spreading into broad garden platforms, like a tree. */
    canopy(x, y, z, h, r, glass, seed) {
      m.cylinder('white', { x, y, z, r: r * 0.46, r2: r * 0.3, h, seg: 24, color: WHITE });
      m.cylinder('glass', { x, y: y + 2, z, r: r * 0.52, r2: r * 0.4, h: h * 0.4, seg: 28, color: glass, floor: 3.8, bay: 2.1, seed, cap: false });
      [[0.46, 1.25, 0], [0.7, 1.55, 2.4], [1.0, 2.05, 4.6]].forEach(([t, k, a], i) => {
        const dy = y + h * t, rr = r * k;
        const out = i < 2 ? r * 0.55 : 0;
        const cx = x + Math.cos(seed + a) * out, cz = z + Math.sin(seed + a) * out;
        m.cylinder('white', { x: cx, y: dy - rr * 0.4, z: cz, r: r * 0.3, r2: rr, h: rr * 0.4, seg: 36, color: PEARL, cap: false });
        m.cylinder('glass', { x: cx, y: dy, z: cz, r: rr * 0.94, h: 3.6, seg: 36, color: glass, floor: 3.6, bay: 2.2, seed, cap: false });
        m.cylinder('white', { x: cx, y: dy + 3.6, z: cz, r: rr * 1.04, h: 0.9, seg: 36, color: WHITE });
        m.disc('garden', { x: cx, y: dy + 4.55, z: cz, r: rr * 0.96, seg: 36, color: 0xd8f4a0 });
        planting(cx, dy + 4.6, cz, rr * 0.82, rr * 0.82, 0, Math.round(rr * 1.1));
        planting(cx, dy + 4.6, cz, rr * 0.45, rr * 0.45, 0, Math.round(rr * 0.5));
      });
    },
  };

  /** One tower of the given form. `yaw` turns the hoop's opening. */
  return function tower(x, z, h, r, kind, yaw = 0) {
    const ground0 = heightAt(x, z) - 0.3;
    const glass = rng.pick(GLASS), seed = rng.range(0, 6.28);
    // a planted podium, not for the forms that stand on their own feet
    const base = ground0 + 6.8;
    const pod = kind === 'hoop' ? r * 1.2 : r * 1.55;
    if (kind !== 'hoop') {
      const squash = rng.range(0.72, 1), turn = rng.range(0, 3.14);
      m.loft('glass', [oval(x, ground0, z, pod, pod * squash, turn), oval(x, ground0 + 6, z, pod, pod * squash, turn)], glass, { floor: 3, bay: 2.4, smooth: true });
      lip(x, ground0 + 6, z, pod * 1.12, pod * 1.12 * squash, turn, 0.8);
      m.loft('garden', [oval(x, ground0 + 6.8, z, pod * 1.04, pod * 1.04 * squash, turn), oval(x, ground0 + 6.9, z, pod, pod * squash, turn)], 0xd0f0a0, { cap: 'garden' });
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + seed;
        trees.add(rng.chance(0.2) ? PALM : BUSH, x + Math.cos(a) * pod * 0.86 * Math.min(1, squash + 0.1), z + Math.sin(a) * pod * 0.86 * squash, { y: ground0 + 6.9, scale: rng.range(0.5, 1.0) });
      }
      terrace(crowd, folk, x, ground0 + 6.92, z, pod * 0.95, pod * 0.95 * squash, turn);
    }
    forms[kind](x, kind === 'hoop' ? ground0 + 1 : base, z, h, r, glass, seed, yaw);
    const reach = reachOf(kind, r, h);
    occupyCircle(x, z, Math.max(r * 1.8, kind === 'hoop' ? reach * 0.8 : reach));
    ground.circle(x, z, r * 2.9, 0x567c38, 0.9);
    ground.circle(x, z, r * 2.05, 0xc9c3ae, 0.97);
    ground.line(Array.from({ length: 40 }, (_, i) => [x + Math.cos(i / 39 * 6.2832) * r * 2.9, z + Math.sin(i / 39 * 6.2832) * r * 2.9]), 2.4, 0xd8d2be, 0.97);
    return { x, z, y: ground0, h: kind === 'hoop' ? h : h + 6.8, r: reach, kind };
  };
}
