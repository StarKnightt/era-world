// Where one age runs into the next. Nothing stops at a line: for 60 m or so either side of each border the
// ground is blotched with the neighbour's earth, its trees seed across, and a few of its buildings stand among
// the other's. Runs after all six slices, so it only fills ground nobody has taken.
import { Rng } from '../core/math.js';
import { OAK, PINE, PALM, BUSH, POPLAR } from '../world/trees.js';
import { occupyCircle, occupyRect, borderSwing } from '../world/layout.js';
import { polar, heightAt, waterDistance, isFree, flightClear, buildable, frame, house, tangent, R, DEG } from './common.js';

// each side of a border: ground colour to feather across, trees to seed, and a small building of that age
const SIDE = {
  stone: {
    earth: [0x4c6a22, 0x7a8434, 0x8a7448],
    trees: [[OAK, 0.9], [PINE, 0.7], [BUSH, 0.8]],
    build(ctx, x, z, rot, rng) {
      const y = heightAt(x, z) - 0.2, r = rng.range(2.3, 3.2), h = r * 1.7;
      ctx.m.cylinder('thatch', { x, y, z, r, r2: 0.3, h, seg: 10, color: rng.pick([0xa8875c, 0xbda072, 0x8c6440]), cap: false });
      for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; ctx.m.beam('plain', [x + Math.sin(a) * 0.3, y + h - 0.4, z + Math.cos(a) * 0.3], [x - Math.sin(a) * 0.9, y + h + 1.2, z - Math.cos(a) * 0.9], 0.14, 0x3e2a18); }
      occupyCircle(x, z, r + 1);
    },
  },
  ancient: {
    earth: [0xdcb06a, 0xe8c586, 0xc9a470],
    trees: [[PALM, 0.9], [BUSH, 0.5], [PALM, 0.75]],
    build(ctx, x, z, rot, rng) {
      if (rng.chance(0.3)) {
        // a broken colonnade
        const f = frame(x, heightAt(x, z) - 0.3, z, rot);
        for (let i = -2; i <= 2; i++) { const p = f(i * 3, 0, 0); ctx.m.cylinder('sandstone', { x: p[0], y: p[1], z: p[2], r: 0.8, r2: 0.68, h: rng.range(1.5, 6), seg: 10, color: 0xd6c29c }); }
        occupyRect(x, z, 15, 3, rot);
      } else house(ctx, x, z, rot, { w: rng.range(5.5, 8), d: rng.range(4.5, 6.5), h: rng.range(3, 4.8), wall: 'plaster', wallColor: rng.pick([0xd1ab7c, 0xe0c498, 0xc29a6c]), roof: 'flat', roofColor: 0xb89468, floor: 3, bay: 2.8, base: 'plaster', baseColor: 0xbe9566 });
    },
  },
  medieval: {
    earth: [0x7ca02c, 0xa8b440, 0xb49a52],
    trees: [[OAK, 0.8], [POPLAR, 0.7], [BUSH, 0.8]],
    build(ctx, x, z, rot, rng) {
      const thatch = rng.chance(0.45);
      house(ctx, x, z, rot, { w: rng.range(6.5, 9.5), d: 6, h: rng.range(3.6, 5.2), wall: 'timber', wallColor: rng.pick([0xecdfc0, 0xd8c49c]), roofMat: thatch ? 'thatch' : 'tile', roofColor: thatch ? 0xc4a052 : rng.pick([0x9c4a30, 0x8a4230]), roofH: 4.2, chimney: true, smoke: 0.25 });
    },
  },
  industrial: {
    earth: [0x463831, 0x5c4438, 0x6e4a3a],
    trees: [[POPLAR, 0.6], [BUSH, 0.6], [OAK, 0.55]],
    build(ctx, x, z, rot, rng) {
      house(ctx, x, z, rot, { w: rng.range(8, 13), d: rng.range(6, 7.5), h: rng.range(5, 8.5), wall: 'brick', wallColor: rng.pick([0x9a5640, 0x8a4c3a, 0xa86048]), roofColor: rng.pick([0x8a3a28, 0x4a4c56]), floor: 3, bay: 2.6, chimney: true, smoke: 0.45 });
    },
  },
  today: {
    earth: [0x8a8a82, 0x9c988c, 0x6c8044],
    trees: [[OAK, 0.55], [OAK, 0.45], [BUSH, 0.6]],
    build(ctx, x, z, rot, rng) {
      const y = heightAt(x, z) - 0.2, w = rng.range(8, 13), d = rng.range(7, 11), h = rng.range(6, 13);
      ctx.m.box('facade', { x, y, z, w, h, d, rot, color: rng.pick([0xd8cfbf, 0xe6e2d8, 0x9c6e5c, 0xa9aaa8]), floor: 3.2, bay: 2.6, seed: rng.next() * 9, top: 'plain', topColor: 0x8f8b82 });
      ctx.m.box('plain', { x: x + 1, y: y + h, z, w: 2.4, h: 1.2, d: 2, rot, color: 0xc4c8ca });
      occupyRect(x, z, w, d, rot, 1);
    },
  },
  future: {
    earth: [0x7cb056, 0xd8dcc8, 0xa4c880],
    trees: [[OAK, 0.6], [PALM, 0.65], [BUSH, 0.8]],
    build(ctx, x, z, rot, rng) {
      const y = heightAt(x, z) - 0.3, r = rng.range(4, 7), floors = rng.int(1, 3);
      for (let k = 0; k < floors; k++) {
        const rr = r * (1 - k * 0.16);
        ctx.m.cylinder('glass', { x, y: y + k * 3.3, z, r: rr * 0.9, h: 2.7, seg: 20, color: 0x9cc4dc, floor: 2.7, bay: 2.2, cap: false, squash: 0.8, rot });
        ctx.m.cylinder('white', { x, y: y + k * 3.3 + 2.7, z, r: rr + 0.45, h: 0.6, seg: 20, color: 0xf6f4ee, squash: 0.8, rot });
      }
      ctx.m.disc('garden', { x, y: y + floors * 3.3 + 0.05, z, r: r * (1 - (floors - 1) * 0.16), seg: 20, color: 0xd8f4a0, squash: 0.8, rot });
      occupyCircle(x, z, r + 1.5);
    },
  },
};

// bearing of each border, the age before it and the age after it
const BORDERS = [[60, 'stone', 'ancient'], [120, 'ancient', 'medieval'], [180, 'medieval', 'industrial'], [240, 'industrial', 'today'], [300, 'today', 'future'], [360, 'future', 'stone']];

export function buildBorders(ctx) {
  const { trees } = ctx;
  const rng = new Rng(60606);
  /** A point `metres` to one side of the border as it is seen (it wanders), at radius r. */
  const beside = (deg, r, metres) => {
    let d = deg;
    // the swing depends on the point, so home in on it
    for (let i = 0; i < 3; i++) d = deg - borderSwing(...polar(d, r));
    return polar(d + metres / r / DEG, r);
  };
  for (const [deg, before, after] of BORDERS) {
    for (let r = 405; r < 1165; r += 8) {
      // each side's trees seed across, thickest near the line
      for (const way of [-1, 1]) {
        const from = SIDE[way < 0 ? after : before];           // what spills across comes from the other side
        const reach = Math.abs(rng.range(-1, 1) * rng.range(0.25, 1)) * 62 + 3;
        for (let i = 0; i < 3; i++) {
          const [x, z] = beside(deg, r + rng.range(-6, 6), way * (reach + rng.range(-9, 9)));
          if (rng.chance(0.66 - reach / 130) && Math.hypot(x, z) < R - 14 && waterDistance(x, z) > 5 && isFree(x, z, 2)) {
            const [type, size] = rng.pick(from.trees);
            if (flightClear(x, z, 4, heightAt(x, z) + 12)) trees.add(type, x, z, { scale: size * rng.range(0.65, 1.1) });
          }
        }
      }
      if (rng.chance(0.55)) {
        const way = rng.sign();
        const from = SIDE[way < 0 ? after : before];
        const [x, z] = beside(deg, r + rng.range(-4, 4), way * rng.range(8, 48));
        const rot = tangent(deg) + rng.pick([0, Math.PI / 2]) + rng.range(-0.3, 0.3);
        if (Math.hypot(x, z) < R - 20 && buildable(x, z, 14, 12, rot, { water: 8, rise: 4 }) && flightClear(x, z, 9, heightAt(x, z) + 15, 10)) {
          from.build(ctx, x, z, rot, rng);
        }
      }
    }
  }
}
