// A pyramid going up, where the film first reaches the desert: courses of cut blocks, a mud-brick ramp with
// sledges hauled up it, scaffolding, a stone yard with masons, the workers' camp; and rowers on the river.
import { occupyCircle } from '../world/layout.js';
import { Rng } from '../core/math.js';
import { filmCamera } from '../film/path.js';
import { WORK, HAUL, SIT, ROW, WALK } from '../life/crowd.js';
import { Path } from '../life/movers.js';
import { polar, heightAt, waterDistance, frame } from './common.js';
import { course, shade } from '../arch/stonework.js';

const LINEN = [0xf2ead4, 0xe4d4ac, 0xc9a874, 0xf6f0e0, 0xb4603c, 0x3f7078];
const SITE = [71.2, 816];

/** Keep palms, huts and fields off the whole works. */
export function clearWorks() {
  const [x, z] = polar(...SITE);
  const eye = filmCamera(16).position;
  const f = frame(x, 0, z, Math.atan2(eye[0] - x, eye[2] - z));
  for (const [lx, lz, r] of [[0, 0, 48], [-45, 40, 28], [-12, 45, 22], [22, 45, 22], [30, 74, 30], [-52, 68, 28], [0, 72, 24]]) {
    const p = f(lx, 0, lz);
    occupyCircle(p[0], p[2], r);
  }
}

export function buildWorks(ctx) {
  const { m, ground, smoke, movers, crowd } = ctx;
  const rng = new Rng(2601);
  const [x, z] = polar(...SITE);
  const y = heightAt(x, z) - 0.4;
  // the working face looks toward the film's camera
  const eye = filmCamera(16).position;
  const rot = Math.atan2(eye[0] - x, eye[2] - z);
  const f = frame(x, y, z, rot);
  /** A point of the site's own frame, on the ground. */
  const at = (lx, lz) => { const p = f(lx, 0, lz); return [p[0], heightAt(p[0], p[2]), p[2]]; };
  const toward = (a, b) => Math.atan2(b[0] - a[0], b[2] - a[2]);

  ground.blot(x, z, 100, 0xc9a470, 1);
  ground.blot(...[at(20, 62)].map((p) => [p[0], p[2]]).flat(), 46, 0xbd9662, 0.95);

  // ---------------------------------------------------------------- nine courses so far
  const TALL = 2.5;
  for (let k = 0; k < 9; k++) {
    const w = 60 - k * 4.7;
    // the top courses are still being laid: gaps where blocks are yet to go in
    const ragged = k >= 7;
    course(m, rng, { x, y: y + k * TALL, z, w, d: w, h: TALL, rot, color: k % 2 ? 0xdcc08c : 0xcfb07c, length: 3.1, proud: 0.3, ground: y, core: k < 8, skip: ragged ? () => rng.chance(k === 8 ? 0.45 : 0.18) : null });
  }
  // blocks waiting on the top, and men levering one into place
  const top = y + 9 * TALL;
  for (let i = 0; i < 9; i++) {
    const p = f(rng.range(-8, 8), 0, rng.range(-8, 8));
    m.box('ashlar', { x: p[0], y: top, z: p[2], w: 2.2, h: 1.3, d: 1.5, rot: rot + rng.range(-0.4, 0.4), color: 0xe6d0a2, v0: 8 });
  }
  for (let i = 0; i < 12; i++) {
    const p = f(rng.range(-9, 9), 0, rng.range(-9, 9));
    crowd.add('tunic', p[0], p[2], { y: top, pose: i % 2 ? WORK : HAUL, heading: rng.range(0, 6.3), color: rng.pick(LINEN), scale: 1.4 });
  }

  // ---------------------------------------------------------------- scaffolding up the right of the face
  for (let level = 1; level <= 4; level++) {
    const face = 30 - ((level * 3.4) / TALL) * 2.35;
    for (let lx = 10; lx <= 25; lx += 3.75) m.beam('plain', f(lx, (level - 1) * 3.4 - 0.5, face + 3.4), f(lx, level * 3.4 + 0.9, face + 3.4), 0.28, 0x5a3e24);
    const a = f(9.4, level * 3.4, face + 2.4), b = f(25.6, level * 3.4, face + 2.4);
    m.beam('plain', a, b, 0.3, 0x7a5a36);
    m.beam('plain', f(9.4, level * 3.4, face + 3.6), f(25.6, level * 3.4, face + 3.6), 0.3, 0x7a5a36);
    for (let i = 0; i < 3; i++) {
      const p = f(12 + i * 5 + rng.range(-1, 1), 0, face + 3);
      crowd.add('tunic', p[0], p[2], { y: y + level * 3.4 + 0.15, pose: WORK, heading: rot + Math.PI, color: rng.pick(LINEN), scale: 1.35 });
    }
  }

  // ---------------------------------------------------------------- the ramp, running along the working face
  const FOOT = -62, HEAD = 6, RISE = 17.5, LANE = 38;
  const height = (lx) => 0.4 + ((lx - FOOT) / (HEAD - FOOT)) * RISE;
  const MUD = 0xc4935e;
  const spread = (h) => 4.7 + h * 0.42 + 0.5;
  const steps = 14;
  let along = 0;
  for (let i = 0; i < steps; i++) {
    const a = FOOT + i * ((HEAD - FOOT) / steps), b = a + (HEAD - FOOT) / steps;
    const ha = height(a), hb = height(b);
    const len = b - a;
    for (const side of [-1, 1]) {
      const foot0 = f(a, -1.2, LANE + side * spread(ha)), foot1 = f(b, -1.2, LANE + side * spread(hb));
      const top0 = f(a, ha, LANE + side * 4.7), top1 = f(b, hb, LANE + side * 4.7);
      // courses run level: v is the height above the ground
      const uv = [[along, 0], [along + len, 0], [along + len, hb + 1.2], [along, ha + 1.2]];
      if (side > 0) m.quad('brick', foot0, foot1, top1, top0, MUD, uv);
      else m.quad('brick', foot1, foot0, top0, top1, MUD, [uv[1], uv[0], uv[3], uv[2]]);
    }
    along += len;
  }
  // every few courses a darker bed stands proud of the face
  for (const side of [-1, 1]) {
    for (let level = 1.3, i = 0; level < RISE - 0.6; level += 1.55, i++) {
      // from where the ramp first reaches this height to its head
      let from = FOOT;
      while (from < HEAD && height(from) < level + 0.5) from += 1;
      if (HEAD - from < 4) continue;
      const lane = (lx) => LANE + side * (spread(height(lx)) - (spread(height(lx)) - 4.7) * ((level + 1.2) / (height(lx) + 1.2)) + 0.12);
      for (let k = 0; k < 8; k++) {
        const a = from + ((HEAD - from) * k) / 8, b = from + ((HEAD - from) * (k + 1)) / 8;
        m.beam('plaster', f(a, level, lane(a)), f(b, level, lane(b)), 0.22, i % 2 ? 0x8c6238 : 0xd8ac74);
      }
    }
  }
  // fallen brick and spoil along the foot
  for (let i = 0; i < 150; i++) {
    const lx = rng.range(FOOT, HEAD), side = rng.sign();
    const p = at(lx + rng.range(-1, 1), LANE + side * (spread(height(lx)) + rng.range(0.6, 3.4)));
    if (side < 0) continue;
    m.box('ashlar', { x: p[0], y: p[1] - 0.15, z: p[2], w: rng.range(0.4, 1.5), h: rng.range(0.3, 0.75), d: rng.range(0.4, 1.1), rot: rng.range(0, 3.14), color: rng.pick([0xc89c68, 0xb48658, 0xd8b07c]), v0: 3 });
  }
  const deck = [f(FOOT, 0.4, LANE), f(HEAD, 0.4 + RISE, LANE)];
  m.ribbon('plain', Array.from({ length: 25 }, (_, i) => deck[0].map((v, k) => v + (deck[1][k] - v) * (i / 24))), 9.6, 0xb4854e);
  // timber sleepers for the runners to slide on, and a kerb each side
  for (let lx = FOOT + 1; lx < HEAD; lx += 2.1) {
    m.beam('plain', f(lx, height(lx) + 0.12, LANE - 3.2), f(lx, height(lx) + 0.12, LANE + 3.2), 0.34, 0x5c3f24);
  }
  for (const side of [-4.7, 4.7]) m.beam('plaster', f(FOOT, 0.6, LANE + side), f(HEAD, RISE + 0.8, LANE + side), 0.75, 0xb48452);
  // the landing that carries it onto the courses
  const landing = f(HEAD + 6, -1.2, 27);
  m.box('brick', { x: landing[0], y: landing[1], z: landing[2], w: 15, h: RISE + 1.6, d: 33, rot, color: MUD, taper: 0.8, top: 'brick' });

  // two sledges on their way up, each with a block and two files of haulers on the ropes
  const route = new Path(deck.map((p) => [p[0], p[1] + 0.3, p[2]]));
  const slope = RISE / (HEAD - FOOT);
  const haul = (carrier) => {
    for (let i = 0; i < 7; i++) {
      for (const side of [-1.25, 1.25]) {
        const ahead = 5.2 + i * 2.0;
        crowd.aboard(carrier, movers.state, [side, ahead * (carrier.ground ? 0 : slope) - 0.15, ahead], { kind: 'tunic', pose: HAUL, color: rng.pick(LINEN), scale: 1.4 });
      }
    }
    // one pours water ahead of the runners, one beats time
    crowd.aboard(carrier, movers.state, [2.7, 0, 3.4], { kind: 'tunic', pose: WORK, color: 0xf4ecd8, scale: 1.4 });
  };
  for (const offset of [5, 38]) haul(movers.add('sledge', route, { offset, speed: 0.34, scale: 1.15 }));
  // and a third dragged across the flat from the stone yard
  const flat = new Path([at(-92, 58), at(-70, 45), at(-52, 41)]);
  haul(movers.add('sledge', flat, { offset: 4, speed: 0.4, scale: 1.15, ground: true }));
  smoke.add('dust', ...at(-66, 44), 0.9, 0.8);
  smoke.add('dust', ...at(-22, 40), 0.7, 0.6);

  // ---------------------------------------------------------------- the stone yard
  for (let i = 0; i < 46; i++) {
    const lx = -68 + (i % 8) * 4.4 + rng.range(-0.8, 0.8), lz = 66 + Math.floor(i / 8) * 4.6 + rng.range(-0.8, 0.8);
    const p = at(lx, lz);
    if (waterDistance(p[0], p[2]) < 8) continue;
    const turn = rot + rng.range(-0.25, 0.25);
    m.box('ashlar', { x: p[0], y: p[1] - 0.15, z: p[2], w: rng.range(2, 3), h: rng.range(1, 1.7), d: rng.range(1.3, 2), rot: turn, color: shade(0xe0c898, rng.range(0.85, 1.1)), v0: 4 });
    if (i % 3 === 0) {
      const q = at(lx + 2.1, lz + 0.4);
      crowd.add('tunic', q[0], q[2], { pose: WORK, heading: toward(q, p), color: rng.pick(LINEN), scale: 1.4 });
    }
  }
  // bearers between the yard, the camp and the foot of the ramp
  for (const [pts, n] of [[[at(-44, 70), at(-56, 52), at(-60, 40)], 7], [[at(-8, 72), at(-30, 58), at(-50, 44)], 6], [[at(34, 66), at(24, 48), at(18, 36)], 5]]) {
    const path = new Path(pts);
    ground.line(pts.map((p) => [p[0], p[2]]), 3.2, 0xdcbe8c, 0.9);
    for (let i = 0; i < n; i++) crowd.walk(path, { kind: i % 3 ? 'bearer' : 'tunic', offset: (i / n) * path.length * 2 + rng.range(0, 3), speed: rng.range(0.9, 1.5), color: rng.pick(LINEN), scale: 1.4, lane: rng.range(-1.2, 1.2), pose: WALK });
  }

  // ---------------------------------------------------------------- the camp
  const ridgeTent = (lx, lz, turn, len, colr) => {
    const p = at(lx, lz);
    const g = frame(p[0], p[1] - 0.1, p[2], turn);
    const half = len / 2;
    m.quad('plain', g(-half, 0, 2.1), g(half, 0, 2.1), g(half, 2.9, 0), g(-half, 2.9, 0), colr);
    m.quad('plain', g(half, 0, -2.1), g(-half, 0, -2.1), g(-half, 2.9, 0), g(half, 2.9, 0), shade(colr, 0.88));
    m.tri('plain', g(-half, 0, -2.1), g(-half, 0, 2.1), g(-half, 2.9, 0), shade(colr, 0.7));
    m.tri('void', g(half + 0.02, 0, 1.0), g(half + 0.02, 0, -1.0), g(half + 0.02, 1.9, 0), 0x1c130a);
    m.beam('plain', g(-half - 0.4, 2.95, 0), g(half + 0.4, 2.95, 0), 0.18, 0x5a3e24);
    for (const end of [-half, half]) m.beam('plain', g(end, 0, 0), g(end, 3.3, 0), 0.18, 0x5a3e24);
  };
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 5; i++) {
      ridgeTent(8 + i * 10 + rng.range(-1.5, 1.5), 62 + row * 12 + rng.range(-1.2, 1.2), rot + Math.PI / 2 + rng.range(-0.45, 0.45), rng.range(4.6, 6.2), rng.pick([0xd8bc86, 0xc4a06a, 0xe2cc9c, 0xa87c4c, 0xa4542e]));
    }
  }
  for (const [lx, lz] of [[3, 68], [27, 69], [48, 80], [18, 92]]) {
    const p = at(lx, lz);
    m.flame(p[0], p[1] + 0.1, p[2], 0.85, lx);
    smoke.add('chimney', p[0], p[1] + 2, p[2], 1.1, 1.1);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rng.range(-0.2, 0.2);
      const q = [p[0] + Math.cos(a) * 2.8, 0, p[2] + Math.sin(a) * 2.8];
      crowd.add('tunic', q[0], q[2], { pose: SIT, heading: toward(q, p), color: rng.pick(LINEN), scale: 1.35 });
    }
  }
  // bread ovens and water jars
  for (let i = 0; i < 4; i++) {
    const p = at(56 + (i % 2) * 5, 62 + i * 5);
    m.dome('plaster', { x: p[0], y: p[1] - 0.2, z: p[2], r: 1.6, h: 1.8, color: 0xb28658 });
    if (i % 2 === 0) smoke.add('chimney', p[0], p[1] + 1.8, p[2], 0.6, 0.7);
  }
  for (let i = 0; i < 26; i++) {
    const p = at(rng.range(0, 56), rng.pick([56, 68, 80]) + rng.range(-1, 1));
    m.cylinder('plain', { x: p[0], y: p[1], z: p[2], r: 0.42, r2: 0.2, h: 1.1, seg: 8, color: rng.pick([0xa8603c, 0x8c4e30, 0xc07c4c]) });
  }
  for (let i = 0; i < 40; i++) {
    const p = at(rng.range(-30, 60), rng.range(50, 94));
    crowd.add(i % 4 === 0 ? 'bearer' : 'tunic', p[0], p[2], { wander: rng.range(1.5, 4.5), color: rng.pick(LINEN), scale: 1.4 });
  }
}

/** Oarsmen along both sides of each sailing boat. */
export function addRowers(ctx, boats) {
  const rng = new Rng(77001);
  for (const boat of boats) {
    for (let i = 0; i < 4; i++) {
      const along = -4.4 + i * 1.75;
      ctx.crowd.aboard(boat, ctx.movers.state, [-1.15, 0.35, along], { kind: 'rower', pose: ROW, turn: Math.PI, color: rng.pick(LINEN), scale: 1.25 });
      ctx.crowd.aboard(boat, ctx.movers.state, [1.15, 0.35, along], { kind: 'rowerL', pose: ROW, turn: Math.PI, color: rng.pick(LINEN), scale: 1.25 });
    }
    // the steersman at the stern
    ctx.crowd.aboard(boat, ctx.movers.state, [0, 1.65, -3.2], { kind: 'tunic', color: 0xf4ecd8, scale: 1.25 });
  }
}
