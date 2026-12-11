// What the film sees close in the middle ages: the keep stone by stone, a fair on the hillside under the walls,
// knights riding the bridge, people in the lanes and guards on the wall walk.
import { occupyCircle } from '../world/layout.js';
import { Rng } from '../core/math.js';
import { filmCamera } from '../film/path.js';
import { WALK, IDLE } from '../life/crowd.js';
import { Path } from '../life/movers.js';
import { heightAt, frame } from './common.js';
import { courses, cornice, crenels, opening, door, footRubble, shade } from '../arch/stonework.js';

const WALL = 0xb7a68c, TRIM = 0xcbbb9e, TIMBER = 0x5c3f22;
const DRESS = [0x8a3a2a, 0x3a4a7a, 0x6a5a3a, 0xd8c8a4, 0x4a6a3a, 0xa8602c, 0x5a3a5a, 0xb8a070];
const HERALD = [0xc02a1e, 0x1e4a9c, 0xe8b82a, 0x1e7a46, 0xf0e6cc];

/** A staff with a flag streaming from it, downwind. */
export function banner(m, x, y, z, color, size = 1) {
  m.beam('plain', [x, y, z], [x, y + 5 * size, z], 0.2 * size, 0x4a3420);
  m.flag(x, y + 4.9 * size, z, 0.92, 0.4, 4.2 * size, 2.1 * size, color, { seed: x + z });
}

/** The keep: a battered plinth, coursed walls between buttresses, slits and paired windows, hoardings, turrets. */
export function keep(ctx, { x, z, rot, gate }) {
  const { m, crowd } = ctx;
  const rng = new Rng(1155);
  const g = heightAt(x, z);
  const W = 20, D = 17, H = 34;
  courses(m, rng, { x, y: g - 4, z, rot, height: 8.4, each: 1.2, size: (t) => [W + 4.4 - t * 4, D + 4.4 - t * 4], color: shade(WALL, 0.94), length: 2.3, proud: 0.12, ground: g });
  cornice(m, { x, y: g + 4.4, z, w: W + 0.2, d: D + 0.2, rot, color: TRIM, out: 0.45, h: 0.6 });
  courses(m, rng, { x, y: g + 5, z, rot, height: H - 5, each: 1.15, size: () => [W, D], color: WALL, length: 2.0, proud: 0.09, ground: g });
  for (const up of [13.6, 23.4]) cornice(m, { x, y: g + up, z, w: W + 0.3, d: D + 0.3, rot, color: TRIM, out: 0.4, h: 0.55 });

  // which face looks at the film, and which at the town gate
  const eye = filmCamera(29).position;
  const facing = (px, pz) => [0, 1, 2, 3].map((s) => { const a = rot + s * Math.PI / 2; return [Math.sin(a) * (px - x) + Math.cos(a) * (pz - z), s]; }).sort((a, b) => b[0] - a[0]);
  const toCamera = facing(eye[0], eye[2]);
  const doorSide = facing(gate[0], gate[1])[0][1];

  for (let side = 0; side < 4; side++) {
    const turn = rot + side * Math.PI / 2;
    const half = (side % 2 ? W : D) / 2, wide = side % 2 ? D : W;
    const f = frame(x, g, z, turn);
    const on = (lx, up, out = 0) => f(lx, up, half + out);
    // two buttresses a face, stepping back as they climb
    for (const lx of [-wide * 0.22, wide * 0.22]) {
      for (const [lo, hi, proud] of [[0, 13.6, 1.5], [13.6, 23.4, 1.0], [23.4, 29.5, 0.55]]) {
        const p = on(lx, lo, proud / 2 - 0.1);
        m.box('ashlar', { x: p[0], y: p[1], z: p[2], w: 1.5, h: hi - lo - 0.7, d: proud, rot: turn, color: TRIM, v0: lo });
        const cap = on(lx, hi - 0.7, proud / 2 - 0.1);
        m.box('ashlar', { x: cap[0], y: cap[1], z: cap[2], w: 1.75, h: 0.7, d: proud + 0.3, rot: turn, color: shade(TRIM, 1.08), taper: 0.6, v0: 8 });
      }
    }
    // arrow slits, set where an archer would stand rather than in a grid
    for (const [lx, up] of [[0, 7.2], [-wide * 0.36, 10.5], [wide * 0.36, 16.4], [0, 18.6], [-wide * 0.36, 25.2]]) {
      const p = on(lx, up, 0.05);
      opening(m, { x: p[0], y: p[1], z: p[2], rot: turn, w: 0.38, h: 2.5, color: TRIM, arch: false, depth: 0.32 });
      const cross = on(lx, up + 1.5, 0.2);
      m.box('void', { x: cross[0], y: cross[1], z: cross[2], w: 1.0, h: 0.28, d: 0.1, rot: turn, color: 0x0d0906 });
    }
    // the great hall's paired windows
    for (const lx of [-1.15, 1.15]) {
      const p = on(lx, 26.2, 0.05);
      opening(m, { x: p[0], y: p[1], z: p[2], rot: turn, w: 1.35, h: 2.4, color: TRIM, depth: 0.5 });
    }
    if (side === doorSide) {
      // raised door with a stair up to it
      m.box('ashlar', { x: f(0, -2, half + 0.4)[0], y: g - 2, z: f(0, -2, half + 0.4)[2], w: 6.4, h: 10.6, d: 2.2, rot: turn, color: shade(WALL, 1.04), v0: 0 });
      const at = on(0, 2.6, 1.52);
      opening(m, { x: at[0], y: at[1], z: at[2], rot: turn, w: 3.0, h: 3.6, color: TRIM, depth: 0.55 });
      door(m, rng, { x: at[0], y: at[1], z: at[2], rot: turn, w: 2.8, h: 3.7 });
      for (let k = 0; k < 9; k++) {
        const s = on(0, -1, 2.2 + k * 0.62);
        m.box('ashlar', { x: s[0], y: s[1], z: s[2], w: 3.6, h: 3.6 - k * 0.38, d: 0.64, rot: turn, color: shade(TRIM, 0.95), v0: 0 });
      }
    }
    // corbels carrying the parapet out past the wall
    for (let lx = -wide / 2 + 0.7; lx <= wide / 2 - 0.5; lx += 1.45) {
      for (const [dy, out, hh] of [[0, 0.3, 0.55], [0.55, 0.75, 0.55]]) {
        const p = on(lx, H - 1.1 + dy, out / 2);
        m.box('ashlar', { x: p[0], y: p[1], z: p[2], w: 0.55, h: hh, d: out, rot: turn, color: TRIM, v0: 8 });
      }
    }
    // timber hoardings on the two faces the film sees
    if (side === toCamera[0][1] || side === toCamera[1][1]) {
      const run = wide - 7.5, deck = H - 2.6, out = 2.3;
      for (let lx = -run / 2; lx <= run / 2 + 0.01; lx += run / 5) {
        m.beam('plain', on(lx, deck - 2.1, 0.1), on(lx, deck, out), 0.34, TIMBER);
        m.beam('plain', on(lx, deck, 0), on(lx, deck, out + 0.2), 0.34, TIMBER);
        m.beam('plain', on(lx, deck, out), on(lx, deck + 3.1, out), 0.3, TIMBER);
      }
      m.beam('plain', on(-run / 2, deck + 0.1, out / 2), on(run / 2, deck + 0.1, out / 2), 0.2, 0x6a4a2a);
      for (let lx = -run / 2; lx < run / 2 - 0.2; lx += 0.62) {
        const tall = Math.abs(((lx + run / 2) % 3.1) - 1.55) < 0.35 ? 0.9 : 2.3;
        const p = on(lx + 0.3, deck + 0.15, out + 0.06);
        m.box('plain', { x: p[0], y: p[1], z: p[2], w: 0.54, h: tall, d: 0.14, rot: turn, color: shade(0x8a6438, rng.range(0.75, 1.2)) });
      }
      m.quad('plain', on(-run / 2 - 0.5, deck + 2.9, out + 0.8), on(run / 2 + 0.5, deck + 2.9, out + 0.8), on(run / 2 + 0.5, deck + 4.3, -0.1), on(-run / 2 - 0.5, deck + 4.3, -0.1), 0x6e4c2c);
    }
    // a long banner down the face
    if (side === toCamera[0][1]) {
      const p = on(0, 22.4, 1.15);
      m.flag(p[0], p[1], p[2], Math.cos(turn), -Math.sin(turn), 8.2, 3.2, 0xb01e16, { hang: true });
      m.beam('plain', on(-1.9, 22.5, 1.1), on(1.9, 22.5, 1.1), 0.22, TIMBER);
    }
  }
  cornice(m, { x, y: g + H, z, w: W + 1.6, d: D + 1.6, rot, color: TRIM, out: 0.25, h: 0.7 });
  crenels(m, { x, y: g + H + 0.7, z, w: W + 2.1, d: D + 2.1, rot, color: WALL, gap: 2.3, h: 1.5 });
  m.hip('tile', { x, y: g + H + 0.7, z, w: 15.5, d: 12.5, h: 9.6, rot, color: 0x51525c });
  const f = frame(x, g, z, rot);
  for (const [lx, lz] of [[-10, -8.5], [10, -8.5], [-10, 8.5], [10, 8.5]]) {
    const p = f(lx, 0, lz);
    courses(m, rng, { x: p[0], y: g - 3, z: p[2], rot: rot + 0.78, height: 3, each: 1.0, size: () => [5.4, 5.4], color: shade(WALL, 0.9), length: 1.4, proud: 0.1, ground: g });
    m.cylinder('stone', { x: p[0], y: g - 3, z: p[2], r: 3.15, h: H + 8, seg: 20, color: WALL, cap: false });
    for (const up of [0.4, 4.6, 13.6, 23.4, H]) {
      m.cylinder('ashlar', { x: p[0], y: g + up, z: p[2], r: 3.45, r2: 3.35, h: 0.55, seg: 20, color: TRIM, v0: 8 });
    }
    for (let k = 0; k < 9; k++) {
      const a = k * 1.9 + lx;
      const px = p[0] + Math.sin(a) * 3.14, pz = p[2] + Math.cos(a) * 3.14;
      opening(m, { x: px, y: g + 6 + k * 3.7, z: pz, rot: a, w: 0.34, h: 1.9, color: TRIM, arch: false, depth: 0.28 });
    }
    // the fighting top
    m.cylinder('ashlar', { x: p[0], y: g + H + 4.3, z: p[2], r: 3.15, r2: 3.9, h: 1.0, seg: 20, color: TRIM, v0: 8, cap: false });
    m.cylinder('stone', { x: p[0], y: g + H + 5.3, z: p[2], r: 3.9, h: 0.9, seg: 20, color: WALL });
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      m.box('ashlar', { x: p[0] + Math.sin(a) * 3.65, y: g + H + 6.2, z: p[2] + Math.cos(a) * 3.65, w: 1.05, h: 1.15, d: 0.55, rot: a, color: WALL, v0: 8 });
    }
    m.cone('tile', { x: p[0], y: g + H + 6.2, z: p[2], r: 3.5, h: 9, seg: 20, color: 0x8e4a32 });
    banner(m, p[0], g + H + 14.9, p[2], 0xe8b82a, 0.85);
  }
  footRubble(m, rng, { x, y: g + 0.2, z, w: W + 5, d: D + 5, rot, color: shade(WALL, 0.8), count: 30 });
  // sentries on the roof walk
  for (let i = 0; i < 8; i++) {
    const p = f(rng.range(-9, 9), H + 0.75, (i % 2 ? 1 : -1) * 8.4);
    crowd.add('hunter', p[0], p[2], { y: p[1], heading: rng.range(0, 6.3), color: rng.pick(HERALD), scale: 1.35 });
  }
}

/** Where the fair stands: on the slope under the walls, on the side the film comes from. */
const fairSpot = (town) => ({ x: town.x + Math.cos(-0.72) * 131, z: town.z + Math.sin(-0.72) * 131 });

export function clearFair(town) {
  const c = fairSpot(town);
  occupyCircle(c.x, c.z, 33);
  const out = { x: town.x + Math.cos(-1.02) * 140, z: town.z + Math.sin(-1.02) * 140 };
  occupyCircle(out.x, out.z, 17);
}

/** Stalls with striped awnings, pavilions, carts, a sheep pen, a crowd and flags. */
export function fair(ctx, town) {
  const { m, ground, smoke, movers, crowd } = ctx;
  const rng = new Rng(1789);
  const c = fairSpot(town);
  const out = Math.atan2(c.x - town.x, c.z - town.z);          // yaw facing away from the town
  const base = frame(c.x, 0, c.z, out);
  const at = (lx, lz) => { const p = base(lx, 0, lz); return [p[0], heightAt(p[0], p[2]), p[2]]; };
  ground.blot(c.x, c.z, 40, 0xb49a6c, 0.98);

  const stall = (lx, lz, turn, color) => {
    const p = at(lx, lz);
    const f = frame(p[0], p[1], p[2], turn);
    for (const [sx, sz, h] of [[-2, 1.3, 2.5], [2, 1.3, 2.5], [-2, -1.3, 3.3], [2, -1.3, 3.3]]) m.beam('plain', f(sx, -0.8, sz), f(sx, h, sz), 0.2, TIMBER);
    for (let i = 0; i < 6; i++) {
      const x0 = -2.35 + i * 0.783, x1 = x0 + 0.783;
      m.quad('plain', f(x0, 2.45, 1.75), f(x1, 2.45, 1.75), f(x1, 3.4, -1.55), f(x0, 3.4, -1.55), i % 2 ? 0xf0e6cc : color);
      m.tri('plain', f(x0, 2.45, 1.75), f(x1, 2.45, 1.75), f((x0 + x1) / 2, 2.0, 1.78), i % 2 ? 0xf0e6cc : color);
    }
    const table = f(0, 0, 0.7);
    m.box('plain', { x: table[0], y: p[1] - 0.5, z: table[2], w: 3.8, h: 1.55, d: 1.0, rot: turn, color: 0x7a5430 });
    for (let i = 0; i < 9; i++) {
      const q = f(-1.6 + i * 0.4, 1.05, 0.7 + rng.range(-0.25, 0.25));
      m.box('plain', { x: q[0], y: q[1], z: q[2], w: 0.3, h: rng.range(0.16, 0.42), d: 0.3, rot: turn, color: rng.pick([0xc43a22, 0xe8b82a, 0x6a8a2a, 0xd8884a, 0x8a5a9a]) });
    }
    const seller = f(0, 0, -0.5);
    crowd.add('tunic', seller[0], seller[2], { heading: turn, color: rng.pick(DRESS), scale: 1.35 });
    for (let i = 0; i < 2; i++) {
      const b = f(rng.range(-1.7, 1.7), 0, 2.2 + rng.range(0, 0.9));
      crowd.add(rng.chance(0.3) ? 'bearer' : 'tunic', b[0], b[2], { heading: turn + Math.PI, color: rng.pick(DRESS), scale: 1.35 });
    }
  };
  for (let i = 0; i < 6; i++) stall(-17 + i * 6.6, -9, out + rng.range(-0.1, 0.1), rng.pick(HERALD.slice(0, 4)));
  for (let i = 0; i < 6; i++) stall(-17 + i * 6.6, 6, out + Math.PI + rng.range(-0.1, 0.1), rng.pick(HERALD.slice(0, 4)));
  // striped pavilions at either end
  for (const [lx, lz, color] of [[-24, 4, 0xb82418], [23, -2, 0x1e4a9c], [20, 13, 0xe0a81e]]) {
    const p = at(lx, lz);
    const n = 14;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
      const q = (a, r, h) => [p[0] + Math.sin(a) * r, p[1] + h, p[2] + Math.cos(a) * r];
      const colr = i % 2 ? 0xf2e8d0 : color;
      m.quad('plain', q(a0, 3.6, -0.5), q(a1, 3.6, -0.5), q(a1, 3.6, 2.4), q(a0, 3.6, 2.4), colr);
      m.tri('plain', q(a0, 4.1, 2.4), q(a1, 4.1, 2.4), [p[0], p[1] + 5.6, p[2]], colr);
    }
    banner(m, p[0], p[1] + 5.4, p[2], color, 0.6);
  }
  for (let i = 0; i < 58; i++) {
    const p = at(rng.range(-22, 22), rng.range(-6, 3));
    crowd.add(rng.chance(0.2) ? 'bearer' : 'tunic', p[0], p[2], { wander: rng.range(0.6, 3.2), color: rng.pick(DRESS), scale: i % 9 === 0 ? 0.9 : 1.35 });
  }
  // a roasting fire with people round it
  const fire = at(-23, -7);
  m.flame(fire[0], fire[1] + 0.2, fire[2], 0.85, 1);
  smoke.add('chimney', fire[0], fire[1] + 2, fire[2], 1.1, 1.1);
  for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; crowd.add('tunic', fire[0] + Math.sin(a) * 2.6, fire[2] + Math.cos(a) * 2.6, { heading: a + Math.PI, color: rng.pick(DRESS), scale: 1.35 }); }
  // a pen of sheep
  const pen = at(8, 19);
  const q = frame(pen[0], pen[1], pen[2], out);
  const corners = [[-8, -4], [8, -4], [8, 4], [-8, 4]];
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % 4];
    for (const h of [0.55, 1.15]) m.beam('plain', q(a[0], h, a[1]), q(b[0], h, b[1]), 0.15, TIMBER);
    for (let s = 0; s < 1; s += 0.2) m.beam('plain', q(a[0] + (b[0] - a[0]) * s, -1, a[1] + (b[1] - a[1]) * s), q(a[0] + (b[0] - a[0]) * s, 1.35, a[1] + (b[1] - a[1]) * s), 0.2, TIMBER);
  });
  for (let i = 0; i < 11; i++) { const p = q(rng.range(-6.5, 6.5), 0, rng.range(-2.8, 2.8)); movers.stand('sheep', p[0], p[2], { heading: rng.range(0, 6.3), wander: 0.4, scale: 1.2 }); }
  // parked and passing carts
  for (const [lx, lz, h] of [[-19, 14, 0.4], [-12, 17, 2.0], [28, 6, 3.6], [-30, -4, 1.1]]) { const p = at(lx, lz); movers.stand('cart', p[0], p[2], { heading: out + h, scale: 1.15 }); }
  const lane = new Path([at(-34, -1.5), at(0, -1.5), at(34, -3)]);
  movers.add('cart', lane, { offset: 8, speed: 1.1, mode: 'pingpong', ground: true, scale: 1.15 });
  movers.add('cart', lane, { offset: 55, speed: 1.3, mode: 'pingpong', ground: true, scale: 1.15 });
  // flags round the edge
  for (let i = 0; i < 10; i++) { const p = at(-27 + i * 6, i % 2 ? -15 : -16.5); banner(m, p[0], p[1] - 0.3, p[2], HERALD[i % HERALD.length], 0.9); }
  // a mounted company circling the jousting ground beside it
  const field = { x: town.x + Math.cos(-1.02) * 140, z: town.z + Math.sin(-1.02) * 140 };
  ground.blot(field.x, field.z, 19, 0xc0a874, 0.95);
  const ring = new Path(Array.from({ length: 41 }, (_, i) => { const a = (i / 40) * Math.PI * 2; return [field.x + Math.cos(a) * 12, 0, field.z + Math.sin(a) * 12]; }));
  riders(ctx, ring, 8, { speed: 3.4, mode: 'loop', seed: 12 });
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    crowd.add('tunic', field.x + Math.cos(a) * 16.5, field.z + Math.sin(a) * 16.5, { heading: Math.atan2(-Math.cos(a), -Math.sin(a)), color: rng.pick(DRESS), scale: 1.3 });
  }
}

/** Knights in file: a horse in its colours with a rider and lance on it. */
export function riders(ctx, path, count, { speed = 2, mode = 'pingpong', y = null, gap = null, start = 0, seed = 1 } = {}) {
  const rng = new Rng(seed * 997);
  for (let i = 0; i < count; i++) {
    const offset = start + i * (gap ?? path.length / count);
    const color = HERALD[(i + seed) % HERALD.length];
    const lane = 0;
    ctx.crowd.walk(path, { kind: 'horse', offset, speed, mode, y, lane, color, scale: 1.5, pose: WALK });
    ctx.crowd.walk(path, { kind: 'knight', offset, speed, mode, y, lane, color, scale: 1.4, pose: IDLE, lift: 0.78 });
  }
}

/** People in the lanes between the house rings and guards walking the wall. */
export function townLife(ctx, { around, outer }) {
  const { m, crowd } = ctx;
  const rng = new Rng(2468);
  for (const [radius, n] of [[42, 16], [53.5, 26], [64.5, 30], [75.5, 32], [86, 22]]) {
    const pts = Array.from({ length: 73 }, (_, i) => { const p = around((i / 72) * Math.PI * 2, radius); return [p[0], 0, p[1]]; });
    const lane = new Path(pts);
    for (let i = 0; i < n; i++) crowd.walk(lane, { kind: rng.chance(0.25) ? 'bearer' : 'tunic', offset: rng.range(0, lane.length), speed: rng.range(0.7, 1.4) * rng.sign(), mode: 'loop', lane: rng.range(-1.2, 1.2), color: rng.pick(DRESS), scale: 1.3 });
  }
  const eye = filmCamera(27).position;
  outer.forEach(([ax, az], i) => {
    const [bx, bz] = outer[(i + 1) % outer.length];
    if (i === outer.length - 1) return;
    const top = Math.max(heightAt(ax, az), heightAt(bx, bz)) + 9.05;
    const walkway = new Path([[ax * 0.88 + bx * 0.12, top, az * 0.88 + bz * 0.12], [ax * 0.12 + bx * 0.88, top, az * 0.12 + bz * 0.88]]);
    crowd.walk(walkway, { kind: 'hunter', y: 'path', offset: rng.range(0, 20), speed: 0.8, color: rng.pick(HERALD), scale: 1.3 });
    if (i % 2 === 0) crowd.walk(walkway, { kind: 'hunter', y: 'path', offset: rng.range(20, 50), speed: 0.7, color: rng.pick(HERALD), scale: 1.3 });
    // long banners down the outside of the wall facing the film
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    const len = Math.hypot(bx - ax, bz - az);
    let nx = (bz - az) / len, nz = -(bx - ax) / len;
    const centre = around(0, 0);
    if (nx * (mx - centre[0]) + nz * (mz - centre[1]) < 0) { nx = -nx; nz = -nz; }
    if (nx * (eye[0] - mx) + nz * (eye[2] - mz) <= 0) return;
    for (const t of [0.35, 0.65]) {
      const px = ax + (bx - ax) * t + nx * 1.75, pz = az + (bz - az) * t + nz * 1.75;
      m.flag(px, top - 0.6, pz, (bx - ax) / len, (bz - az) / len, 5.4, 2.2, HERALD[(i + (t > 0.5 ? 1 : 0)) % 3], { hang: true, seed: i * 2 + t });
      m.beam('plain', [px - (bx - ax) / len * 1.3, top - 0.55, pz - (bz - az) / len * 1.3], [px + (bx - ax) / len * 1.3, top - 0.55, pz + (bz - az) / len * 1.3], 0.2, TIMBER);
    }
  });
}
