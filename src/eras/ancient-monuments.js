// The three ancient monuments the film looks hard at, built stone by stone: the stepped pyramids with their
// gilded capstones, the step pyramid with its stairs, pilasters and doorways, and the temple's walls and gate.
import { Rng } from '../core/math.js';
import { WALK, IDLE } from '../life/crowd.js';
import { Path } from '../life/movers.js';
import { frame } from './common.js';
import { course, courses, cornice, opening, door, footRubble, shade } from '../arch/stonework.js';

const SAND = 0xd9b789, PALE = 0xe6cda4, DEEP = 0xbe9566, RED = 0xa4553a, BLUE = 0x47707a;
const ROBES = [0xf2ead4, 0xe4d4ac, 0xf6f0e0, 0xb4603c, 0x3f7078, 0xcbb28a];

/** A true pyramid, course by course, each stepped back from the one below, with a gilded capstone. */
export function pyramid(ctx, { x, z, base, size, rot, close }) {
  const { m } = ctx;
  const rng = new Rng(Math.round(x * 13 + z * 7) | 1);
  const tall = size * 0.66;
  const n = Math.max(22, Math.round(tall / Math.max(1.1, tall / 31)));
  const h = tall / n;
  const width = (k) => size * (1 - (k / n) * 0.96);
  for (let k = 0; k < n - 1; k++) {
    const w = width(k);
    // weathered stone: whole bands run lighter or darker
    const tone = rng.pick([0xd8b57e, 0xcfa970, 0xdfc08c, 0xc9a26a]);
    course(m, rng, { x, y: base + k * h, z, w, d: w, h: h + 0.02, rot, color: k % 5 === 4 ? shade(tone, 0.86) : tone, length: close ? 2.5 : 5.5, proud: close ? 0.2 : 0.42, ground: base });
  }
  const top = base + (n - 1) * h;
  const w = width(n - 1);
  m.box('ashlar', { x, y: top, z, w: w + 0.8, h: 0.5, d: w + 0.8, rot, color: PALE, v0: 8 });
  m.hip('gilt', { x, y: top + 0.5, z, w, d: w, h: w * 0.72, rot, color: 0xffcc55, over: 0.04 });
  footRubble(m, rng, { x, y: base + 0.6, z, w: size, d: size, rot, color: DEEP, count: Math.round(size * 0.8) });
}

/** Six tiers of coursed stone with pilasters and a flared cornice each, stairs with balustrades up all sides. */
export function stepPyramid(ctx, { x, y, z, rot, column }) {
  const { m, smoke, crowd } = ctx;
  const rng = new Rng(8181);
  let size = 88, base = y;
  const tiers = [];
  for (let tier = 0; tier < 6; tier++) {
    const h = 8.6 - tier * 0.4;
    const tone = tier % 2 ? PALE : SAND;
    const s = size;
    courses(m, rng, { x, y: base, z, rot, height: h - 1.0, each: 1.28, size: (t) => [s * (1 - 0.06 * t), s * (1 - 0.06 * t)], color: tone, length: 2.7, proud: 0.06, ground: y, vary: 0.09 });
    cornice(m, { x, y: base + h - 1.0, z, w: s * 0.94, d: s * 0.94, rot, color: PALE, out: 0.75, h: 1.0 });
    for (let side = 0; side < 4; side++) {
      const turn = rot + side * Math.PI / 2;
      const g = frame(x, base, z, turn);
      const half = s / 2;
      // pilasters standing out from the wall, closer to the corners than to the stair
      const stair = 9.5;
      const run = half - stair - 2.2;
      const count = Math.max(0, Math.floor(run / 5.4));
      for (const hand of [-1, 1]) {
        for (let k = 0; k <= count; k++) {
          const lx = hand * (stair + (count ? (k / count) * run : run / 2));
          const p = g(lx, 0, half - 0.55);
          m.box('ashlar', { x: p[0], y: p[1], z: p[2], w: 1.7, h: h - 1.0, d: 1.7, rot: turn, color: shade(PALE, 1.04), taper: 0.9, v0: base - y });
          const cap = g(lx, h - 1.55, half - 0.55);
          m.box('ashlar', { x: cap[0], y: cap[1], z: cap[2], w: 2.15, h: 0.4, d: 2.15, rot: turn, color: shade(PALE, 1.12), v0: 8 });
        }
      }
      // doorways at ground level, with plank doors
      if (tier === 0) {
        for (const lx of [-26, 26]) {
          const p = g(lx, 0.6, half + 0.1);
          opening(m, { x: p[0], y: p[1], z: p[2], rot: turn, w: 3.4, h: 4.2, color: PALE, arch: false, depth: 0.9 });
          door(m, rng, { x: p[0], y: p[1], z: p[2], rot: turn, w: 3.1, h: 4.0 });
          const band = g(lx, 5.7, half + 0.45);
          m.box('plain', { x: band[0], y: band[1], z: band[2], w: 5.6, h: 0.5, d: 0.3, rot: turn, color: RED });
        }
      }
    }
    tiers.push([base, h, s]);
    base += h;
    size = size * 0.93 - 9;
  }
  const total = base - y;
  const z0 = 88 / 2 + 12, z1 = size / 2 + 5.4;
  for (let side = 0; side < 4; side++) {
    const turn = rot + side * Math.PI / 2;
    const g = frame(x, y, z, turn);
    const wide = side % 2 ? 8 : 12;
    const steps = 52;
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const p = g(0, 0, z0 + (z1 - z0) * t);
      m.box('ashlar', { x: p[0], y: p[1], z: p[2], w: wide, h: total * (t + 1 / steps), d: (z0 - z1) / steps + 0.25, rot: turn, color: k % 2 ? PALE : shade(SAND, 0.95), v0: 0 });
    }
    // balustrades: a raked stone beam each side, with a block at its foot
    for (const hand of [-1, 1]) {
      const lx = hand * (wide / 2 + 0.7);
      m.beam('ashlar', g(lx, 0.9, z0 + 0.6), g(lx, total + 0.9, z1), 1.25, shade(PALE, 1.08));
      const foot = g(lx, -0.2, z0 + 1.4);
      m.box('ashlar', { x: foot[0], y: foot[1], z: foot[2], w: 2.2, h: 2.6, d: 2.2, rot: turn, color: DEEP, v0: 0 });
      const head = g(lx, 2.4, z0 + 1.5);
      m.box('ashlar', { x: head[0], y: head[1], z: head[2], w: 1.5, h: 1.3, d: 1.8, rot: turn, color: PALE, v0: 8 });
    }
    // priests and porters on the climb
    const climb = new Path([g(1.8, 0.5, z0 + 1), g(1.8, total + 0.5, z1 - 0.4)]);
    for (let i = 0; i < 7; i++) crowd.walk(climb, { kind: i % 3 ? 'tunic' : 'bearer', y: 'path', offset: (i / 7) * climb.length * 2, speed: 0.8, color: rng.pick(ROBES), scale: 1.4, lane: rng.range(-2.6, 0.4), pose: WALK });
    for (let i = 0; i < 16; i++) {
      const p = g(rng.range(-30, 30), 0, z0 + rng.range(2, 12));
      crowd.add('tunic', p[0], p[2], { wander: rng.chance(0.6) ? rng.range(1, 3.5) : 0, heading: turn + Math.PI, color: rng.pick(ROBES), scale: 1.4 });
    }
  }
  footRubble(m, rng, { x, y: y + 0.6, z, w: 89, d: 89, rot, color: DEEP, count: 70 });
  // shrine on the summit
  const g = frame(x, base, z, rot);
  courses(m, rng, { x, y: base, z, rot, height: 6.4, each: 1.07, size: () => [13, 13], color: PALE, length: 2.2, proud: 0.08, ground: y });
  for (let side = 0; side < 4; side++) {
    const turn = rot + side * Math.PI / 2;
    const p = frame(x, base, z, turn)(0, 0.1, 6.55);
    opening(m, { x: p[0], y: p[1], z: p[2], rot: turn, w: 2.6, h: 4.2, color: PALE, arch: false });
  }
  m.box('plain', { x, y: base + 5, z, w: 13.5, h: 0.8, d: 13.5, rot, color: RED });
  for (let i = -2; i <= 2; i++) for (const lz of [-9, 9]) { const p = g(i * 4.4, 0, lz); column(p[0], p[1], p[2], 0.7, 6); }
  cornice(m, { x, y: base + 6.7, z, w: 21, d: 20, rot, color: PALE, out: 0.6, h: 1.4 });
  m.hip('gilt', { x, y: base + 8.1, z, w: 9, d: 9, h: 5.5, rot, color: 0xffc44c, over: 0.1 });
  for (const [lx, lz] of [[-9.5, -9], [9.5, -9], [-9.5, 9], [9.5, 9]]) { const p = g(lx, 8.1, lz); smoke.add('chimney', p[0], p[1] + 0.6, p[2], 0.8, 0.6); }
}

/** A standing figure carved in low relief, h metres tall, facing along local x (hand = which way). */
function relief(m, f, lx, base, face, h, hand) {
  const stone = shade(SAND, 0.74), light = shade(PALE, 1.1);
  const slab = (dx, dy, w, hh, colr = stone) => {
    const up = base + dy * h;
    const p = f(lx + dx * h * hand, up, face(up + hh * h / 2));
    return { p, w: w * h, h: hh * h, colr };
  };
  for (const s of [
    slab(-0.07, 0, 0.065, 0.3), slab(0.07, 0, 0.065, 0.3), slab(0, 0.29, 0.23, 0.14, light), slab(0, 0.43, 0.17, 0.17),
    slab(0, 0.6, 0.27, 0.07, light), slab(0, 0.68, 0.11, 0.11), slab(-0.015, 0.8, 0.16, 0.05, light), slab(-0.02, 0.85, 0.09, 0.15),
    slab(0.17, 0.5, 0.2, 0.05), slab(0.29, 0.05, 0.03, 0.78, light),
  ]) m.box('ashlar', { x: s.p[0], y: s.p[1], z: s.p[2], w: s.w, h: s.h, d: 0.42, rot: f.rot, color: s.colr, v0: 8 });
}

/** Walls, sanctuary and the great gate of the temple, in the temple's own frame f (rotation rot). */
export function templeStonework(ctx, { f, rot }) {
  const { m, crowd } = ctx;
  const rng = new Rng(3434);
  f.rot = rot;
  const ground = f(0, 1, 0)[1];
  const stack = (lx, ly, lz, w, d, height, color, { taper = 1, each = 1.33, length = 3, proud = 0.025 } = {}) => {
    const p = f(lx, ly, lz);
    courses(m, rng, { x: p[0], y: p[1], z: p[2], rot, height, each, size: (t) => [w * (1 - (1 - taper) * t), d * (1 - (1 - taper) * t)], color, length, proud, ground, vary: 0.05 });
  };
  const ledge = (lx, ly, lz, w, d, color, out, h) => { const p = f(lx, ly, lz); cornice(m, { x: p[0], y: p[1], z: p[2], w, d, rot, color, out, h }); };
  const slab = (mat, lx, ly, lz, w, h, d, color, extra = {}) => { const p = f(lx, ly, lz); m.box(mat, { x: p[0], y: p[1], z: p[2], w, h, d, rot, color, v0: 8, ...extra }); };

  // enclosure wall with buttresses and a flared coping
  for (const [lx, lz, w, d] of [[-39, -4, 3, 124], [39, -4, 3, 124], [0, -65, 81, 3]]) {
    stack(lx, 1, lz, w, d, 8, SAND);
    ledge(lx, 9, lz, w, d, PALE, 0.5, 1.0);
    const long = Math.max(w, d);
    for (let s = -long / 2 + 5; s <= long / 2 - 4; s += 10.4) {
      const outer = lx ? Math.sign(lx) * 1.7 : 0;
      slab('ashlar', lx ? lx + outer : lx + s, 1, lx ? lz + s : lz - 1.7, lx ? 1.0 : 1.9, 6.6, lx ? 1.9 : 1.0, PALE, { taper: 0.82, v0: 0 });
    }
  }
  // sanctuary
  stack(0, 1, -52, 30, 18, 13, SAND, { taper: 0.94 });
  ledge(0, 14, -52, 28.2, 17, PALE, 0.9, 1.6);
  {
    const p = f(0, 1, -43.3);
    opening(m, { x: p[0], y: p[1], z: p[2], rot, w: 4.4, h: 7.6, color: PALE, arch: false, depth: 0.9 });
    door(m, rng, { x: p[0], y: p[1], z: p[2], rot, w: 2.0, h: 7.3, color: 0x6a4222 });
  }
  // the great gate: two leaning towers of coursed stone
  for (const side of [-1, 1]) {
    const cx = side * 18.5;
    stack(cx, 1, 40, 27, 11, 25, SAND, { taper: 0.84, each: 1.25, length: 2.7, proud: 0.012 });
    ledge(cx, 26, 40, 22.9, 9.4, PALE, 1.1, 2.0);
    // painted bands under the cornice
    slab('plain', cx, 23.1, 40, 23.6, 0.8, 10.0, RED);
    slab('plain', cx, 21.9, 40, 23.9, 0.45, 10.2, BLUE);
    // a rounded moulding down each corner
    for (const a of [-1, 1]) for (const b of [-1, 1]) m.beam('ashlar', f(cx + a * 13.6, 1, 40 + b * 5.55), f(cx + a * 11.45, 26, 40 + b * 4.68), 0.75, shade(PALE, 1.1));
    const face = (up) => 40 + 5.62 - 0.88 * ((up - 1) / 25);
    // two great figures, a column of small signs between them and a register above
    relief(m, f, cx - 3.4, 3.2, face, 15.5, 1);
    relief(m, f, cx + 4.2, 3.2, face, 11.5, -1);
    for (let row = 0; row < 2; row++) {
      for (let s = -9; s <= 9; s += 1.15) {
        const up = 19.4 + row * 1.15;
        slab('ashlar', cx + s, up, face(up), rng.range(0.35, 0.8), rng.range(0.45, 0.85), 0.3, shade(SAND, rng.range(0.68, 0.8)));
      }
    }
    // the slots the flag masts stand in
    for (const lx of [side * 10, side * 25]) {
      for (let up = 2; up < 21; up += 2.4) slab('void', lx, up, face(up + 1.2) - 0.05, 1.15, 2.42, 0.25, 0x6a5034);
    }
    // little windows high up
    for (const dx of [-6, 0, 6]) {
      const p = f(cx + dx, 23.9, face(24.4) + 0.05);
      opening(m, { x: p[0], y: p[1], z: p[2], rot, w: 0.8, h: 0.8, color: PALE, arch: false, depth: 0.35 });
    }
  }
  // the doorway between them: jambs, a lintel with its own cornice, two doors standing open
  slab('void', 0, 1, 38.5, 9, 16, 1.5, 0x1a110a);
  for (const side of [-1, 1]) stack(side * 5.4, 1, 43, 2.2, 4.4, 16, PALE, { each: 1.33, length: 1.4, proud: 0.015 });
  slab('ashlar', 0, 17, 42, 13.4, 2.8, 6.8, PALE);
  ledge(0, 19.8, 42, 13.2, 6.6, PALE, 0.9, 1.6);
  slab('gold', 0, 18.2, 45.5, 5.2, 0.7, 0.2, 0xeec050);
  for (const side of [-1, 1]) {
    const p = f(side * 3.1, 1, 45.4);
    door(m, rng, { x: p[0], y: p[1], z: p[2], rot: rot + side * 0.9, w: 3.6, h: 13.5, color: 0x6e4424 });
  }
  // steps up to the gate
  for (let k = 0; k < 4; k++) slab('ashlar', 0, 0.9 - k * 0.45, 47.4 + k * 1.1, 16 - k * 0.2, 0.5, 1.2, shade(PALE, 0.95), { v0: 3 });
  {
    const p = f(0, 1.4, -4);
    footRubble(m, rng, { x: p[0], y: p[1], z: p[2], w: 82, d: 128, rot, color: DEEP, count: 90 });
  }
  // priests in the court, guards at the gate, a procession coming up from the river
  for (let i = 0; i < 30; i++) {
    const p = f(rng.range(-24, 24), 1.05, rng.range(-2, 30));
    crowd.add('tunic', p[0], p[2], { y: p[1], wander: rng.chance(0.6) ? rng.range(1, 3) : 0, heading: rot, color: rng.pick(ROBES), scale: 1.4 });
  }
  for (const side of [-1, 1]) for (const lx of [7.4, 9.4]) { const p = f(side * lx, 1.1, 48.5); crowd.add('hunter', p[0], p[2], { y: p[1], heading: rot, color: 0xf2ead4, scale: 1.4, pose: IDLE }); }
}

/** The procession on the way between the gate and the quay. */
export function procession(ctx, { start, end }) {
  const rng = new Rng(9090);
  const way = new Path([[start[0], 0, start[2]], [end[0], 0, end[2]]]);
  for (let i = 0; i < 26; i++) {
    ctx.crowd.walk(way, { kind: i % 6 === 0 ? 'bearer' : 'tunic', offset: (Math.floor(i / 2) / 13) * way.length * 2, speed: 0.9, lane: i % 2 ? 2.1 : -2.1, color: i % 6 === 0 ? 0xb4603c : rng.pick(ROBES), scale: 1.4 });
  }
}
