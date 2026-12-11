// Ancient: a great temple facing the river, a stepped monument, terraces cut into the cliff, irrigated fields
// along the water, a mud-brick village, sailing boats and a caravan. Every building here is invented.
import { SITES, ANCIENT, occupyCircle, occupyRect, occupyLine } from '../world/layout.js';
import { Path } from '../life/movers.js';
import { PALM, BUSH } from '../world/trees.js';
import {
  polar, heightAt, waterDistance, isFree, flightClear, frame, riverAt, riverSAtBearing, route, drape, road, house,
  buildable, weight, tangent, outward, along, scatterDisc,
} from './common.js';

const SAND = 0xd9b789, PALE = 0xe6cda4, DEEP = 0xbe9566, RED = 0xa4553a, BLUE = 0x47707a;

export function buildAncient(ctx) {
  const { m, rng, ground, smoke, movers, trees, birds } = ctx;

  /** Column with a flaring capital. */
  const column = (x, y, z, r, h, color = PALE) => {
    m.cylinder('sandstone', { x, y, z, r: r * 1.25, h: 0.7, seg: 12, color: DEEP });
    m.cylinder('sandstone', { x, y: y + 0.7, z, r, r2: r * 0.82, h: h * 0.82, seg: 12, color, cap: false });
    m.cylinder('plain', { x, y: y + 0.7 + h * 0.7, z, r: r * 0.9, h: h * 0.05, seg: 12, color: RED, cap: false });
    m.cylinder('sandstone', { x, y: y + 0.7 + h * 0.82, z, r: r * 0.82, r2: r * 1.35, h: h * 0.12, seg: 12, color });
    m.box('sandstone', { x, y: y + 0.7 + h * 0.94, z, w: r * 2.5, h: h * 0.07, d: r * 2.5, color });
  };

  // ---------------------------------------------------------------- the great temple
  {
    const site = SITES.temple;
    const rot = outward(site.deg);
    const y = heightAt(site.x, site.z);
    const f = frame(site.x, y, site.z, rot);
    const box = (mat, lx, ly, lz, w, h, d, color, extra = {}) => {
      const p = f(lx, ly, lz);
      m.box(mat, { x: p[0], y: p[1], z: p[2], w, h, d, rot, color, ...extra });
    };
    ground.rect(site.x, site.z, 88, 134, rot, 0xd8bd92, 1);
    occupyRect(site.x, site.z, 92, 140, rot);
    box('stone', 0, -4, -3, 82, 5, 128, DEEP);
    // enclosure wall
    for (const [lx, lz, w, d] of [[-39, -4, 3, 124], [39, -4, 3, 124], [0, -65, 81, 3]]) {
      box('stone', lx, 1, lz, w, 8, d, SAND, { taper: 0.97 });
      box('sandstone', lx, 9, lz, w + 1, 0.8, d + 1, PALE);
    }
    // sanctuary
    box('stone', 0, 1, -52, 30, 13, 18, SAND, { taper: 0.94 });
    box('sandstone', 0, 14, -52, 31.5, 1.4, 19.5, PALE);
    box('void', 0, 1, -42.9, 5, 8, 0.4, 0x120c08);
    // the hall of columns, half roofed
    for (let ix = -3; ix <= 3; ix++) {
      for (let iz = 0; iz < 4; iz++) {
        if (ix === 0) continue;
        const p = f(ix * 7.6, 1, -36 + iz * 8.2);
        column(p[0], p[1], p[2], Math.abs(ix) === 1 ? 2.0 : 1.55, Math.abs(ix) === 1 ? 17 : 13);
      }
    }
    for (const side of [-1, 1]) {
      box('sandstone', side * 18.9, 15.1, -28, 18, 1.6, 22, PALE);
      box('sandstone', side * 7.6, 19.1, -23.8, 4.6, 1.6, 29, PALE);
      box('plain', side * 18.9, 14.4, -16.8, 18.2, 0.7, 0.3, BLUE);
    }
    // the open court
    for (let i = 0; i < 7; i++) {
      for (const side of [-1, 1]) {
        const p = f(side * 31, 1, -4 + i * 6);
        column(p[0], p[1], p[2], 1.15, 9);
      }
    }
    for (const side of [-1, 1]) box('sandstone', side * 33.5, 10.5, 14, 9, 1.2, 40, PALE);
    const altar = f(0, 1, 12);
    m.box('stone', { x: altar[0], y: altar[1], z: altar[2], w: 7, h: 2.2, d: 7, rot, color: PALE, taper: 0.8 });
    smoke.add('chimney', altar[0], altar[1] + 3, altar[2], 1.0, 0.8);
    // the great gate: two leaning towers
    for (const side of [-1, 1]) {
      box('sandstone', side * 18.5, 1, 40, 27, 25, 11, SAND, { taper: 0.84, top: false });
      box('sandstone', side * 18.5, 26, 40, 25, 1.2, 11.2, PALE);
      box('sandstone', side * 18.5, 27.2, 40, 23.4, 0.8, 9.6, SAND);
      box('plain', side * 18.5, 22.6, 40, 23.9, 0.9, 10, RED);
      box('plain', side * 18.5, 21.3, 40, 24.1, 0.5, 10.2, BLUE);
      for (const lx of [side * 10, side * 25]) {
        const a = f(lx, 1, 46.4), b = f(lx, 33, 45.2);
        m.beam('plain', a, b, 0.45, 0x6a4a2a);
        const p1 = f(lx, 32.6, 45.2), p2 = f(lx + 4.4, 31.4, 45.8), p3 = f(lx, 30, 45.2);
        m.tri('plain', p1, p3, p2, side > 0 ? RED : 0xe8d6a8);
      }
    }
    box('sandstone', 0, 17, 40, 10.5, 3.4, 8, PALE);
    box('void', 0, 1, 40, 9, 16, 4, 0x1a110a);
    // obelisks
    for (const side of [-1, 1]) {
      const p = f(side * 12, 1, 54);
      if (!flightClear(p[0], p[2], 2, p[1] + 28)) continue;
      m.box('sandstone', { x: p[0], y: p[1], z: p[2], w: 5, h: 1.6, d: 5, rot, color: DEEP });
      m.box('sandstone', { x: p[0], y: p[1] + 1.6, z: p[2], w: 2.9, h: 22, d: 2.9, rot, color: PALE, taper: 0.66, top: false });
      m.hip('gold', { x: p[0], y: p[1] + 23.6, z: p[2], w: 1.9, d: 1.9, h: 2.8, rot, color: 0xf2c25a, over: 0.02 });
    }
    // two seated guardians
    for (const side of [-1, 1]) {
      box('stone', side * 25, 1, 50, 8, 2.6, 10, DEEP);
      box('sandstone', side * 25, 3.6, 51.5, 5, 4, 6, SAND);
      box('sandstone', side * 25, 3.6, 48.5, 5.4, 10, 3.6, SAND, { taper: 0.8 });
      box('sandstone', side * 25, 13.6, 49, 3, 3, 3, PALE);
      box('sandstone', side * 25, 13.4, 48, 5, 3.8, 1.6, DEEP, { taper: 0.55 });
      for (const a of [-1, 1]) box('sandstone', side * 25 + a * 1.4, 1.2, 55, 1.5, 4.4, 1.8, SAND);
    }
    // processional way down to the water, lined with crouching beasts
    const start = f(0, 0, 62);
    let end = f(0, 0, 70);
    for (let lz = 70; lz < 190; lz += 4) { end = f(0, 0, lz); if (waterDistance(end[0], end[2]) < 5) break; }
    road(ctx, [[start[0], start[2]], [end[0], end[2]]], 11, 0xd9c29a);
    const len = Math.hypot(end[0] - start[0], end[2] - start[2]);
    const dx = (end[0] - start[0]) / len, dz = (end[2] - start[2]) / len;
    const brot = along(dx, dz);
    for (let s = 4; s < len - 6; s += 8.5) {
      for (const side of [-1, 1]) {
        const x = start[0] + dx * s - dz * side * 8.4, z = start[2] + dz * s + dx * side * 8.4;
        const gy = heightAt(x, z);
        m.box('stone', { x, y: gy - 0.3, z, w: 4.6, h: 1.4, d: 2.2, rot: brot, color: DEEP });
        m.box('sandstone', { x, y: gy + 1.1, z, w: 3.6, h: 1.1, d: 1.4, rot: brot, color: SAND, taper: 0.88 });
        m.box('sandstone', { x: x - dx * 1.4, y: gy + 2.0, z: z - dz * 1.4, w: 1.1, h: 1.3, d: 1.2, rot: brot, color: PALE });
        occupyCircle(x, z, 3);
      }
    }
    // stone quay and steps
    m.box('stone', { x: end[0] + dx * 1.5, y: -3, z: end[2] + dz * 1.5, w: 9, h: 4.2, d: 40, rot: brot, color: SAND });
    for (let k = 1; k < 4; k++) m.box('stone', { x: end[0] + dx * (5.5 + k * 1.1), y: -3, z: end[2] + dz * (5.5 + k * 1.1), w: 1.2, h: 4.2 - k * 0.8, d: 16, rot: brot, color: DEEP });
    // palm avenues beside the wall
    for (let lz = -60; lz <= 56; lz += 8.5) {
      for (const lx of [-47, 47]) {
        const p = f(lx + rng.range(-1, 1), 0, lz);
        if (flightClear(p[0], p[2], 4, heightAt(p[0], p[2]) + 13) && isFree(p[0], p[2])) trees.add(PALM, p[0], p[2], { scale: rng.range(0.85, 1.15) });
      }
    }
  }

  // ---------------------------------------------------------------- the stepped monument
  {
    const site = SITES.ziggurat;
    const rot = tangent(site.deg) + 0.22;
    const y = heightAt(site.x, site.z) - 0.5;
    ground.rect(site.x, site.z, 122, 122, rot, 0xd6b98c, 0.95);
    occupyRect(site.x, site.z, 126, 126, rot);
    let size = 88, base = y;
    for (let tier = 0; tier < 6; tier++) {
      const h = 8.6 - tier * 0.4;
      m.box('stone', { x: site.x, y: base, z: site.z, w: size, h, d: size, rot, color: tier % 2 ? PALE : SAND, taper: 0.93, top: 'sandstone', topColor: PALE });
      m.box('sandstone', { x: site.x, y: base + h - 0.5, z: site.z, w: size * 0.93 + 1.1, h: 0.9, d: size * 0.93 + 1.1, rot, color: PALE, top: 'sandstone' });
      // recessed niches
      for (let side = 0; side < 4; side++) {
        const g = frame(site.x, base, site.z, rot + side * Math.PI / 2);
        for (let k = -4; k <= 4; k++) {
          if (Math.abs(k) < 2) continue;
          const lx = (k / 4.6) * (size / 2);
          const p = g(lx, 0.6, size / 2 - 0.35 - h * 0.012);
          m.box('stone', { x: p[0], y: p[1], z: p[2], w: size * 0.035, h: h * 0.72, d: 1.2, rot: rot + side * Math.PI / 2, color: DEEP });
        }
      }
      base += h;
      size = size * 0.93 - 9;
    }
    // stairs up all four faces
    const total = base - y;
    for (let side = 0; side < 4; side++) {
      const g = frame(site.x, y, site.z, rot + side * Math.PI / 2);
      const steps = 48;
      const z0 = 88 / 2 + 12, z1 = size / 2 + 5.4;
      for (let k = 0; k < steps; k++) {
        const t = k / steps;
        const p = g(0, 0, z0 + (z1 - z0) * t);
        m.box('sandstone', { x: p[0], y: p[1], z: p[2], w: side % 2 ? 7 : 11, h: total * (t + 1 / steps), d: (z0 - z1) / steps + 0.25, rot: rot + side * Math.PI / 2, color: k % 2 ? PALE : SAND });
      }
    }
    // shrine on the summit
    const g = frame(site.x, base, site.z, rot);
    m.box('stone', { x: site.x, y: base, z: site.z, w: 13, h: 6.5, d: 13, rot, color: PALE });
    m.box('plain', { x: site.x, y: base + 5, z: site.z, w: 13.3, h: 0.8, d: 13.3, rot, color: RED });
    for (let i = -2; i <= 2; i++) for (const lz of [-9, 9]) { const p = g(i * 4.4, 0, lz); column(p[0], p[1], p[2], 0.7, 6); }
    m.box('sandstone', { x: site.x, y: base + 6.7, z: site.z, w: 22, h: 1.2, d: 21, rot, color: PALE });
    m.hip('gold', { x: site.x, y: base + 7.9, z: site.z, w: 9, d: 9, h: 5.5, rot, color: 0xe9b650, over: 0.1 });
    for (const [lx, lz] of [[-9.5, -9], [9.5, -9], [-9.5, 9], [9.5, 9]]) { const p = g(lx, 7.9, lz); smoke.add('chimney', p[0], p[1] + 0.6, p[2], 0.8, 0.6); }
  }

  // ---------------------------------------------------------------- terraces against the cliff
  {
    const deg = 101.5;
    const [x, z] = polar(deg, 497);
    const rot = outward(deg);
    const y = heightAt(...polar(deg, 515)) - 0.5;
    const f = frame(x, y, z, rot);
    occupyRect(x, z, 92, 68, rot);
    ground.rect(x, z, 96, 84, rot, 0xd2b48a, 0.9);
    const levels = [[78, 12, 8, 0], [62, -4, 8, 8.2], [46, -18, 9, 16.4]];
    for (const [w, lz, h, ly] of levels) {
      const mid = f(0, ly - (ly ? 0.2 : 1), lz - 8);
      m.box('stone', { x: mid[0], y: mid[1], z: mid[2], w, h: h + (ly ? 0.2 : 1), d: 16, rot, color: SAND, top: 'sandstone', topColor: PALE });
      const n = Math.floor(w / 4.2);
      for (let i = 0; i <= n; i++) {
        const lx = -w / 2 + 1.2 + (i * (w - 2.4)) / n;
        if (Math.abs(lx) < 6) continue;
        const p = f(lx, ly, lz + 3);
        m.box('sandstone', { x: p[0], y: p[1], z: p[2], w: 1.5, h: h - 1.2, d: 1.5, rot, color: PALE });
      }
      const shade = f(0, ly, lz + 0.15);
      m.box('void', { x: shade[0], y: shade[1], z: shade[2], w: w - 3, h: h - 1.6, d: 0.3, rot, color: 0x3a2818 });
      const roof = f(0, ly + h - 1.2, lz + 1);
      m.box('sandstone', { x: roof[0], y: roof[1], z: roof[2], w: w + 1, h: 1.5, d: 6, rot, color: PALE });
    }
    // the ramp
    for (let k = 0; k < 44; k++) {
      const t = k / 44;
      const p = f(0, -1, 42 - t * 52);
      m.box('sandstone', { x: p[0], y: p[1], z: p[2], w: 9.5, h: 1.2 + t * 24, d: 1.5, rot, color: PALE });
    }
  }

  // ---------------------------------------------------------------- smaller pyramids and one still being built
  // the three on the outer sands are the slice's silhouette from the air
  for (const [deg, r, size] of [[110.5, 528, 34], [113.8, 566, 24], [108, 590, 17], [66, 520, 28], [80.5, 1010, 128], [95, 1052, 94], [106.5, 990, 66], [87.5, 925, 38], [72.5, 1085, 46]]) {
    const [x, z] = polar(deg, r);
    const rot = tangent(deg) + 0.5;
    if (!flightClear(x, z, size * 0.7, heightAt(x, z) + size * 0.65)) continue;
    // laid course by course, so the low sun picks out every step
    const base = heightAt(x, z) - 0.6, tall = size * 0.66;
    const courses = Math.round(size * 0.55);
    for (let k = 0; k < courses; k++) {
      const w = size * (1 - (k / courses) * 0.94);
      m.box('sandstone', { x, y: base + (k * tall) / courses, z, w, h: tall / courses + 0.02, d: w, rot, color: rng.pick([0xd8b57e, 0xcfa970, 0xdfc08c, 0xc9a26a]), taper: 1 - 0.5 / (courses - k + 1) });
    }
    m.hip('gold', { x, y: base + tall * 0.96, z, w: size * 0.09, d: size * 0.09, h: size * 0.07, rot, color: 0xedbc58, over: 0.12 });
    occupyCircle(x, z, size * 0.8);
    ground.blot(x, z, size * 1.3, 0xd9bd90, 0.9);
    if (size > 60) {
      // a paved forecourt, a causeway to the caravan road and a pair of obelisks at its head
      ground.rect(x, z, size * 1.35, size * 1.35, rot, 0xe4c68e, 0.95);
      const [ex, ez] = polar(deg, 872);
      road(ctx, [[x, z], [ex, ez]], 9, 0xf0d8a8, { occupy: false });
      const g = frame(x, 0, z, outward(deg) + Math.PI);
      for (const side of [-1, 1]) {
        const p = g(side * size * 0.2, 0, size * 0.72);
        const py = heightAt(p[0], p[2]);
        m.box('sandstone', { x: p[0], y: py - 0.4, z: p[2], w: 4.4, h: size * 0.3, d: 4.4, rot, color: PALE, taper: 0.62, top: false });
        m.hip('gold', { x: p[0], y: py - 0.4 + size * 0.3, z: p[2], w: 2.7, d: 2.7, h: 3.4, rot, color: 0xf2c25a, over: 0.02 });
      }
    }
  }
  {
    const [x, z] = polar(66, 905);
    const rot = tangent(66) + 0.15;
    const y = heightAt(x, z) - 0.5;
    ground.blot(x, z, 78, 0xc9a572, 1);
    occupyCircle(x, z, 62);
    let size = 60;
    for (let k = 0; k < 8; k++) {
      m.box('stone', { x, y: y + k * 3, z, w: size, h: 3, d: size, rot, color: k % 3 ? SAND : DEEP, top: 'sandstone', topColor: PALE });
      size -= 5.2;
    }
    const g = frame(x, y, z, rot);
    for (let k = 0; k < 40; k++) {
      const t = k / 40;
      const p = g(-52 + t * 44, 0, 24);
      m.box('plaster', { x: p[0], y: p[1], z: p[2], w: 1.3, h: 0.4 + t * 20, d: 7, rot, color: 0xb48a5c });
    }
    for (let i = 0; i < 70; i++) {
      const [bx, bz] = [x + rng.range(-58, 58), z + rng.range(34, 60)];
      if (waterDistance(bx, bz) > 6) m.box('sandstone', { x: bx, y: heightAt(bx, bz) - 0.1, z: bz, w: rng.range(1.6, 2.8), h: rng.range(1, 1.8), d: rng.range(1.4, 2.2), rot: rot + rng.range(-0.3, 0.3), color: PALE });
    }
    for (let i = 0; i < 26; i++) movers.stand('person', x + rng.range(-46, 46), z + rng.range(30, 54), { wander: rng.range(1, 5), color: rng.pick([0xe8dcc0, 0xcbb28a, 0xa8603c]) });
    for (const [dx, dz] of [[-28, 40], [16, 46], [-4, 33]]) smoke.add('dust', x + dx, y + 1.5, z + dz, 1.4);
  }

  // ---------------------------------------------------------------- the village
  {
    const v = SITES.village;
    ground.blot(v.x, v.z, 74, 0xc7a577, 0.95);
    const lanes = [[[101, 745], [106, 785], [112, 800]], [[104, 825], [106, 785], [108, 742]]];
    for (const l of lanes) road(ctx, route(l), 4.5, 0xd7bd90);
    for (const [x, z] of scatterDisc(rng, v.x, v.z, 66, 11.5)) {
      const w = rng.range(5.5, 10), d = rng.range(4.5, 8), rot = tangent(106) + rng.pick([0, Math.PI / 2]) + rng.range(-0.12, 0.12);
      if (!buildable(x, z, w, d, rot, { water: 6 })) continue;
      const wallColor = rng.pick([0xd1ab7c, 0xc29a6c, 0xe0c498, 0xcfa878, 0xebdcbc]);
      const h = rng.range(3, 6.2);
      house(ctx, x, z, rot, { w, d, h, wall: 'plaster', wallColor, roof: 'flat', roofColor: 0xb89468, floor: 3, bay: 2.8, base: 'plaster', baseColor: DEEP });
      const y = heightAt(x, z) + h;
      if (rng.chance(0.35)) m.box('plaster', { x: x + rng.range(-1, 1), y, z: z + rng.range(-1, 1), w: w * 0.5, h: rng.range(2, 2.8), d: d * 0.55, rot, color: wallColor, floor: 2.5, bay: 2.2 });
      if (rng.chance(0.22)) {
        const g = frame(x, y - h * 0.45, z, rot);
        m.quad('plain', g(-w * 0.35, 0, d / 2 + 2.4), g(w * 0.35, 0, d / 2 + 2.4), g(w * 0.35, 0.9, d / 2), g(-w * 0.35, 0.9, d / 2), rng.pick([0xb2503a, 0xd9b45a, 0x3f6f7a, 0xe8dcc0]));
      }
      if (rng.chance(0.08)) smoke.add('chimney', x, y + 1, z, 0.8);
    }
    for (let i = 0; i < 7; i++) {
      const x = v.x + rng.range(-55, 55), z = v.z + rng.range(-55, 55);
      if (!buildable(x, z, 7, 7)) continue;
      const y = heightAt(x, z);
      m.cylinder('plaster', { x, y: y - 0.3, z, r: 3, h: 3.4, color: PALE, cap: false });
      m.dome('plaster', { x, y: y + 3.1, z, r: 3, h: 2.8, color: PALE });
      occupyCircle(x, z, 4);
    }
    for (let i = 0; i < 45; i++) movers.stand('person', v.x + rng.range(-52, 52), v.z + rng.range(-52, 52), { wander: rng.range(0.5, 4), color: rng.pick([0xe8dcc0, 0xcbb28a, 0xa8603c, 0x3f6f7a]) });
    for (const [x, z] of scatterDisc(rng, v.x, v.z, 90, 13)) {
      if (rng.chance(0.4) && isFree(x, z, 3) && waterDistance(x, z) > 5) trees.add(PALM, x, z, { scale: rng.range(0.7, 1.1) });
    }
  }

  // ---------------------------------------------------------------- the caravan road
  const caravan = route([[62, 835], [74, 860], [88, 872], [99, 852], [111, 872], [119, 845]]);
  road(ctx, caravan, 4, 0xdcc295);
  const caravanPath = new Path(drape(caravan, 0));
  for (let i = 0; i < 11; i++) movers.add('camel', caravanPath, { offset: 150 + i * 6.5, speed: 1.7, mode: 'pingpong', ground: true, scale: 1.15 });
  for (let i = 0; i < 3; i++) movers.add('cart', caravanPath, { offset: 40 + i * 140, speed: 1.4, mode: 'pingpong', ground: true });

  // ---------------------------------------------------------------- irrigated fields
  {
    const a = riverSAtBearing(63), b = riverSAtBearing(117);
    const greens = [[0x4f7028, 0x6e8c34], [0x6c8a30, 0x8ca23e], [0x8f9640, 0xb0ac55], [0xc2a452, 0xa88c40], [0x7a5c38, 0x96744a], [0x3f6426, 0x578030]];
    for (const side of [-1, 1]) {
      let s = a;
      while (s < b) {
        const width = rng.range(13, 30);
        const p0 = riverAt(s), p1 = riverAt(s + width - 1.6);
        let near = 9;
        for (let band = 0; band < 3; band++) {
          const depth = rng.range(18, 34);
          const corner = (p, off) => [p.x - p.dz * side * (p.w / 2 + off), p.z + p.dx * side * (p.w / 2 + off)];
          const quad = [corner(p0, near), corner(p1, near), corner(p1, near + depth), corner(p0, near + depth)];
          near += depth + 1.8;
          const cx = (quad[0][0] + quad[2][0]) / 2, cz = (quad[0][1] + quad[2][1]) / 2;
          if (weight(ANCIENT, cx, cz) < 0.5) continue;
          if (![...quad, [cx, cz]].every(([x, z]) => isFree(x, z) && waterDistance(x, z) > 6 && Math.hypot(x, z) < 1180 && heightAt(x, z) < 16)) continue;
          const [base, row] = rng.pick(greens);
          ground.field(quad, base, row, Math.atan2(p0.dz, p0.dx) + (band % 2 ? 0 : Math.PI / 2), rng.range(2.2, 3.6), { edge: 0x8a7a50, edgeWidth: 1.4, seed: rng.int(1, 1e6) });
          // the ditch that waters it
          ground.line([quad[1], quad[2]], 1.3, 0x4a6a60, 0.95);
          if (rng.chance(0.28)) {
            for (let t = 0.1; t < 1; t += rng.range(0.14, 0.3)) {
              const x = quad[0][0] + (quad[3][0] - quad[0][0]) * t, z = quad[0][1] + (quad[3][1] - quad[0][1]) * t;
              trees.add(PALM, x, z, { scale: rng.range(0.65, 1.05) });
            }
          }
          if (rng.chance(0.1)) movers.stand('person', cx, cz, { wander: 3, color: 0xe8dcc0 });
        }
        s += width;
      }
    }
    // palms and reeds right on the banks
    for (let i = 0; i < 300; i++) {
      const p = riverAt(rng.range(a - 20, b + 20));
      const side = rng.sign(), off = p.w / 2 + rng.range(2.5, 8);
      const x = p.x - p.dz * side * off, z = p.z + p.dx * side * off;
      if (!isFree(x, z, 2) || weight(ANCIENT, x, z) < 0.4) continue;
      if (rng.chance(0.45) && flightClear(x, z, 4, heightAt(x, z) + 13)) trees.add(PALM, x, z, { scale: rng.range(0.7, 1.2) });
      else trees.add(BUSH, x, z, { scale: rng.range(0.4, 0.8), tint: 0xf0f4a8 });
    }
    // sails on the river
    const water = [];
    for (let s = a + 10; s <= b - 10; s += 12) { const r = riverAt(s); water.push([r.x, 0.15, r.z]); }
    const river = new Path(water);
    const L = river.length;
    [[0.08, 9], [0.2, -8], [0.34, 11], [0.45, -12], [0.56, 6], [0.69, -9], [0.8, 10], [0.93, -6]].forEach(([k, lane], i) => {
      movers.add('felucca', river, { offset: k * L * (lane > 0 ? 1 : 1), speed: rng.range(2.6, 4.6), mode: 'pingpong', bob: 0.1, lane, scale: i % 3 ? 1 : 1.25, color: i % 4 === 2 ? 0xffd8b0 : 0xffffff });
    });
  }

  // ---------------------------------------------------------------- round huts where the stone age ends
  for (let i = 0; i < 16; i++) {
    const [x, z] = polar(rng.range(59, 67), rng.range(730, 810));
    if (!buildable(x, z, 6, 6, 0, { water: 8 })) continue;
    const y = heightAt(x, z) - 0.2, r = rng.range(2.2, 3.4);
    m.cylinder('plaster', { x, y, z, r, h: 2.4, color: 0xc4a074, cap: false, floor: 2.4, bay: 5 });
    m.cone('thatch', { x, y: y + 2.4, z, r: r + 0.7, h: 2.6, seg: 14, color: 0xb59458 });
    occupyCircle(x, z, r + 1.5);
    if (i % 5 === 0) smoke.add('chimney', x, y + 5, z, 0.9);
  }

  // ---------------------------------------------------------------- ibises
  const [bx, bz] = polar(86, 745);
  birds.flock(bx, 40, bz, { radius: 48, speed: 0.17, count: 30, spread: 14, color: 0xf4f0e6, size: 1.1 });
  const [cx, cz] = polar(105, 470);
  birds.flock(cx, 105, cz, { radius: 70, speed: -0.12, count: 16, spread: 18, size: 1.2, phase: 1 });
}
