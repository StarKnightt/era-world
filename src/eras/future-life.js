// Who lives in the future: people on every garden terrace and podium, walkers and cyclists on the white paths,
// and delivery drones threading between the towers.
import { Rng } from '../core/math.js';
import { RIDE } from '../life/crowd.js';
import { Path } from '../life/movers.js';
import { corridorDistance } from '../film/path.js';
import { heightAt, waterDistance, frame, drape } from './common.js';

const WEAR = [0xffffff, 0xf05a3c, 0x1c9ccc, 0xffb82c, 0x2cb47c, 0x2a3450, 0xe85a9c, 0xf4ecd8, 0x6a4ac8];

/** People standing, strolling and sitting on a terrace a x b (radii) at height y, inside its planted rim. */
export function terrace(crowd, rng, x, y, z, a, b, rot) {
  if (a < 3 || b < 2) return;
  const f = frame(x, y, z, rot);
  const n = Math.min(11, Math.max(3, Math.round((a * b) / 9)));
  for (let i = 0; i < n; i++) {
    const t = rng.range(0, Math.PI * 2), r = rng.range(0.45, 0.7);
    const p = f(Math.sin(t) * a * r, 0.02, Math.cos(t) * b * r);
    crowd.add('plain', p[0], p[2], { y: p[1], wander: rng.chance(0.45) ? rng.range(0.5, 1.2) : 0, heading: t + rot + rng.range(-1, 1), color: rng.pick(WEAR), scale: 1.4 });
  }
}

export function futureLife(ctx, { towers, walks }) {
  const { movers, crowd } = ctx;
  const rng = new Rng(2090);
  // strollers and cyclists on the curving walks
  for (const pts of walks) {
    const path = new Path(drape(pts, 0));
    for (let i = 0; i < Math.round(path.length / 11); i++) crowd.walk(path, { offset: rng.range(0, path.length * 2), speed: rng.range(0.9, 1.6), lane: rng.range(-3.6, 3.6), color: rng.pick(WEAR), scale: 1.4 });
    for (let i = 0; i < Math.round(path.length / 80); i++) crowd.walk(path, { kind: 'cyclist', pose: RIDE, offset: rng.range(0, path.length * 2), speed: rng.range(4, 6), lane: rng.sign() * 2.2, color: rng.pick(WEAR), scale: 1.45 });
  }
  // the round promenade at the foot of every tower
  for (const t of towers) {
    const radius = Math.min(t.r * 2.1, 40);
    const ring = [];
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const x = t.x + Math.cos(a) * radius, z = t.z + Math.sin(a) * radius;
      if (waterDistance(x, z) < 3) { ring.length = 0; break; }
      ring.push([x, heightAt(x, z) + 0.05, z]);
    }
    if (ring.length) {
      const path = new Path(ring);
      for (let i = 0; i < 12; i++) crowd.walk(path, { y: 'path', offset: rng.range(0, path.length), speed: rng.range(0.7, 1.4) * rng.sign(), mode: 'loop', lane: rng.range(-2, 2), color: rng.pick(WEAR), scale: 1.4 });
    }
    // a few people on the grass round about
    for (let i = 0; i < 9; i++) {
      const a = rng.range(0, 6.28), d = rng.range(radius + 3, radius + 22);
      const x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d;
      if (waterDistance(x, z) > 4) crowd.add('plain', x, z, { wander: rng.range(1, 4), color: rng.pick(WEAR), scale: 1.4 });
    }
  }
  // drones: a few circling each tower at its decks, in a slow carousel
  towers.forEach((t, i) => {
    if (i % 2 && i > 12) return;
    const n = 3;
    for (let k = 0; k < n; k++) {
      const height = t.y + t.h * rng.range(0.3, 0.95);
      const radius = t.r + rng.range(7, 16);
      const pts = [];
      for (let j = 0; j < 32; j++) {
        const a = (j / 32) * Math.PI * 2;
        pts.push([t.x + Math.cos(a) * radius, height + Math.sin(a * 3 + k) * 2.5, t.z + Math.sin(a) * radius]);
      }
      // only where the whole circle stays well away from the lens
      if (pts.some((p) => corridorDistance(p[0], p[1], p[2]) < 36)) continue;
      const path = new Path(pts, { closed: true });
      movers.add('drone', path, { offset: rng.range(0, path.length), speed: rng.range(5, 9) * rng.sign(), color: rng.pick([0xffffff, 0xffb82c, 0x1c9ccc]), scale: 1.6 });
    }
  });
}
