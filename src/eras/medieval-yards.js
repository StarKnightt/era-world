// Houses do not sit on bare lawn: each gets a trodden dooryard, a fenced vegetable plot, a woodpile, and a lane
// to its neighbour. Hedgerows divide the meadows, and the road under the walls is busy.
import { Rng } from '../core/math.js';
import { MEDIEVAL, occupyCircle } from '../world/layout.js';
import { BUSH, OAK } from '../world/trees.js';
import { Path } from '../life/movers.js';
import { WORK } from '../life/crowd.js';
import { polar, heightAt, waterDistance, isFree, flightClear, frame, weight, drape } from './common.js';

const DRESS = [0x8a3a2a, 0x3a4a7a, 0x6a5a3a, 0xd8c8a4, 0x4a6a3a, 0xa8602c, 0x5a3a5a, 0xb8a070];

export function villageLife(ctx, { houses, town }) {
  const { m, ground, trees, movers, crowd } = ctx;
  const rng = new Rng(5678);
  const out = houses.filter((h) => Math.hypot(h.x - town.x, h.z - town.z) > 118);
  const fronts = [];
  for (const h of out) {
    const f = frame(h.x, 0, h.z, h.rot);
    const front = f(0, 0, h.d / 2 + 3);
    if (waterDistance(front[0], front[2]) < 5) continue;
    ground.blot(front[0], front[2], rng.range(6, 9), rng.pick([0xb89c6c, 0xa88a5c, 0xc4aa7a]), 0.85);
    fronts.push([front[0], front[2]]);
    // the plot behind
    const back = -(h.d / 2 + 5.5);
    const c = f(0, 0, back);
    const w = Math.max(6, h.w * 0.9);
    if (waterDistance(c[0], c[2]) > 8 && isFree(c[0], c[2], 3)) {
      const quad = [[-w / 2, back - 3.6], [w / 2, back - 3.6], [w / 2, back + 3.2], [-w / 2, back + 3.2]].map(([lx, lz]) => { const p = f(lx, 0, lz); return [p[0], p[2]]; });
      ground.field(quad, rng.pick([0x6a5230, 0x7a5c34, 0x5c6a2a]), rng.pick([0x4c7a28, 0x86a034, 0x3c6a22]), h.rot + (rng.chance(0.5) ? 0 : Math.PI / 2), 1.5, { edge: 0x7a6844, edgeWidth: 0.8, seed: rng.int(1, 1e6) });
      for (let i = 0; i < 3; i++) {
        const [ax, az] = quad[i], [bx, bz] = quad[(i + 1) % 4];
        const len = Math.hypot(bx - ax, bz - az);
        for (let s = 0; s <= len; s += 1.7) {
          const x = ax + ((bx - ax) * s) / len, z = az + ((bz - az) * s) / len;
          m.beam('plain', [x, heightAt(x, z) - 0.2, z], [x, heightAt(x, z) + 1.15, z], 0.2, 0x7a5c38);
        }
        for (const up of [0.55, 0.95]) m.beam('plain', [ax, heightAt(ax, az) + up, az], [bx, heightAt(bx, bz) + up, bz], 0.13, 0x8a6c44);
      }
      occupyCircle(c[0], c[2], 4);
    }
    if (rng.chance(0.55)) {
      const p = f(h.w / 2 + 1.6, 0, rng.range(-2, 2));
      const y = heightAt(p[0], p[2]);
      for (let k = 0; k < 6; k++) m.beam('plain', [p[0] - 0.9, y + 0.2 + Math.floor(k / 3) * 0.38, p[2] + (k % 3) * 0.4 - 0.4], [p[0] + 0.9, y + 0.2 + Math.floor(k / 3) * 0.38, p[2] + (k % 3) * 0.4 - 0.4], 0.34, rng.pick([0x8a6238, 0x6e4a28]));
    }
    const folk = rng.int(1, 3);
    for (let i = 0; i < folk; i++) crowd.add('tunic', front[0] + rng.range(-3, 3), front[2] + rng.range(-3, 3), { wander: rng.chance(0.6) ? rng.range(0.8, 2.6) : 0, heading: rng.range(0, 6.3), color: rng.pick(DRESS), scale: 1.35 });
    if (rng.chance(0.12)) movers.stand('cart', front[0] + rng.range(-5, 5), front[2] + rng.range(-5, 5), { heading: rng.range(0, 6.3), scale: 1.1 });
  }
  // a lane from each door to the nearest one already joined
  fronts.forEach(([x, z], i) => {
    let best = null, near = 42;
    for (let j = 0; j < i; j++) {
      const d = Math.hypot(fronts[j][0] - x, fronts[j][1] - z);
      if (d < near) { near = d; best = fronts[j]; }
    }
    if (!best || waterDistance((x + best[0]) / 2, (z + best[1]) / 2) < 6) return;
    const bend = [(x + best[0]) / 2 + rng.range(-4, 4), (z + best[1]) / 2 + rng.range(-4, 4)];
    ground.line([[x, z], bend, best], 2.6, 0xbfa472, 0.9);
    if (near > 14 && rng.chance(0.5)) {
      const way = new Path(drape([[x, z], bend, best], 0));
      crowd.walk(way, { kind: rng.chance(0.4) ? 'bearer' : 'tunic', offset: rng.range(0, way.length), speed: rng.range(0.8, 1.3), color: rng.pick(DRESS), scale: 1.35 });
    }
  });

  // strip fields on the open meadow between the villages and the works, folk at work in them, a flock grazing
  const FIELDS = [[170.6, 642, 0], [168.4, 628, 1], [172.6, 604, 2], [169.6, 596, 3], [174.3, 640, 1], [166.4, 652, 2], [173.6, 570, 0], [167.2, 576, 3]];
  const CROPS = [[0xc8a848, 0xe4c860], [0x6a5230, 0x8a6e40], [0x5c8426, 0x7ea834], [0xa89c3c, 0xd0b850]];
  for (const [deg, r, crop] of FIELDS) {
    const [x, z] = polar(deg, r);
    const rot = Math.atan2(x, z) + rng.range(-0.15, 0.15);
    const f = frame(x, 0, z, rot);
    const w = rng.range(24, 32), d = rng.range(15, 20);
    const corners = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([lx, lz]) => { const p = f(lx, 0, lz); return [p[0], p[2]]; });
    if (!isFree(x, z, 8) || corners.some(([px, pz]) => waterDistance(px, pz) < 8 || !isFree(px, pz, 1.5))) continue;
    ground.field(corners, CROPS[crop][0], CROPS[crop][1], rot, 2.2, { edge: 0x6a7a2c, edgeWidth: 1.6, seed: rng.int(1, 1e6) });
    occupyCircle(x, z, Math.min(w, d) * 0.55);
    for (let i = 0; i < 3; i++) {
      const p = f(rng.range(-w / 2 + 2, w / 2 - 2), 0, rng.range(-d / 2 + 2, d / 2 - 2));
      crowd.add('tunic', p[0], p[2], { pose: WORK, heading: rng.range(0, 6.3), color: rng.pick(DRESS), scale: 1.4 });
    }
  }
  for (const [deg, r] of [[171.4, 616], [165.8, 622]]) {
    const [x, z] = polar(deg, r);
    for (let i = 0; i < 18; i++) {
      const px = x + rng.range(-11, 11), pz = z + rng.range(-11, 11);
      if (isFree(px, pz, 1)) movers.stand('sheep', px, pz, { heading: rng.range(0, 6.3), wander: rng.range(0, 1.4), scale: 1.2 });
    }
  }

  // hedgerows across the open meadows, with a tree standing in them here and there
  for (let made = 0, tries = 0; made < 85 && tries < 1500; tries++) {
    const [x, z] = polar(rng.range(124, 178), rng.range(480, 980));
    if (weight(MEDIEVAL, x, z) < 0.8 || waterDistance(x, z) < 12 || !isFree(x, z, 3)) continue;
    const a = (rng.chance(0.5) ? 0 : Math.PI / 2) + Math.atan2(z, x) + rng.range(-0.2, 0.2);
    const len = rng.range(26, 70);
    let planted = 0;
    for (let s = 0; s < len; s += rng.range(1.9, 2.6)) {
      const px = x + Math.cos(a) * s, pz = z + Math.sin(a) * s;
      if (waterDistance(px, pz) < 6 || !isFree(px, pz, 1) || !flightClear(px, pz, 3, heightAt(px, pz) + 8)) break;
      trees.add(rng.chance(0.07) ? OAK : BUSH, px, pz, { scale: rng.range(0.55, 0.8), tint: rng.pick([0xc8dca0, 0xb4cc90, 0xdce4a8]) });
      planted++;
    }
    if (planted > 5) made++;
  }

  // the road under the walls: people and carts going round to the fair
  const loop = [];
  for (let a = -2.5; a <= 0.45; a += 0.12) loop.push([town.x + Math.cos(a) * 109, town.z + Math.sin(a) * 109]);
  ground.line(loop, 4.2, 0xc0a674, 0.95);
  const road = new Path(drape(loop, 0));
  for (let i = 0; i < 52; i++) crowd.walk(road, { kind: rng.chance(0.3) ? 'bearer' : 'tunic', offset: rng.range(0, road.length * 2), speed: rng.range(0.8, 1.5), lane: rng.range(-1.6, 1.6), color: rng.pick(DRESS), scale: 1.4 });
  movers.stream('cart', road, 6, { ground: true, speed: 1.3, mode: 'pingpong', seed: 17, scale: 1.2 });
}
