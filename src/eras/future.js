// The future: white towers of many shapes wrapped in hanging gardens, sky bridges, a maglev loop,
// lanes of flying pods, glass domes, solar fields and wind turbines. The brightest slice, the payoff.
import * as THREE from 'three/webgpu';
import { SITES, FUTURE, occupyCircle, occupyLine, occupyRect } from '../world/layout.js';
import { Mesher } from '../arch/mesher.js';
import { Path, curve } from '../life/movers.js';
import { OAK, BUSH, PALM } from '../world/trees.js';
import { corridorDistance } from '../film/path.js';
import { createFutureTowers, reachOf } from './future-towers.js';
import { futureLife } from './future-life.js';
import {
  polar, heightAt, waterDistance, isFree, flightClear, frame, riverAt, riverSAtBearing, route, drape,
  buildable, weight, tangent, along, bridge, scatterDisc, DEG, SUN,
} from './common.js';

const WHITE = 0xf6f4ee, PEARL = 0xe6e8e4, GLASS = [0x8fd0d4, 0x9cc4dc, 0xb4dcd0, 0xd2c8a4];

export function buildFuture(ctx) {
  const { m, rng, ground, smoke, movers, trees, birds } = ctx;
  const inside = (x, z) => weight(FUTURE, x, z) > 0.55;

  // ---------------------------------------------------------------- towers
  const build = createFutureTowers(ctx);
  const placed = [];
  // the hoops open toward the camera as it comes in
  const [eyeX, eyeZ] = polar(305, 850);
  const tryTower = (deg, rad, h, r, kind) => {
    const [x, z] = polar(deg, rad);
    const reach = reachOf(kind, r, h);
    const solid = kind === 'hoop' ? reach * 0.7 : reach;
    if (waterDistance(x, z) < solid + 6 || !isFree(x, z, r * 1.6)) return null;
    const y = heightAt(x, z);
    if (!flightClear(x, z, reach, y + h * 1.25 + 8, 9)) return null;
    if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + reach + 9)) return null;
    const t = build(x, z, h, r, kind, Math.atan2(eyeX - x, eyeZ - z));
    placed.push(t);
    return t;
  };
  // the landmarks first, framed by the camera; no two neighbours share a form
  for (const [deg, rad, h, r, kind] of [
    [346.5, 668, 184, 17, 'petals'], [321, 535, 156, 14, 'sail'], [336, 512, 136, 14, 'diagrid'], [338, 700, 122, 14, 'forest'],
    [316.5, 628, 116, 12, 'needle'], [326.5, 668, 118, 10, 'hoop'], [334.5, 546, 152, 12, 'helix'], [318, 560, 92, 12, 'canopy'],
    [342, 570, 124, 12, 'bloom'], [352, 600, 112, 11, 'helix'], [309, 640, 82, 12, 'forest'], [331, 645, 98, 10, 'needle'],
    [351, 735, 76, 11, 'canopy'], [312, 590, 126, 12, 'diagrid'], [328, 462, 112, 12, 'sail'], [349, 505, 96, 12, 'bloom'],
    [316, 735, 70, 9, 'sail'], [307, 520, 108, 12, 'petals'],
  ]) {
    // if the exact spot is taken, try a little to each side before giving up
    for (const [dd, dr] of [[0, 0], [2.5, 0], [-2.5, 0], [0, 34], [0, -34], [3.5, 30], [-3.5, -30]]) {
      if (tryTower(deg + dd, rad + dr, h, r, kind)) break;
    }
  }
  const MIX = ['forest', 'needle', 'helix', 'canopy', 'diagrid', 'sail', 'bloom', 'petals'];
  let next = 0;
  for (let i = 0; i < 320 && placed.length < 34; i++) {
    const deg = rng.range(304, 357), rad = rng.range(380, 920);
    const [x, z] = polar(deg, rad);
    if (!inside(x, z)) continue;
    const core = 1 - Math.min(1, Math.hypot(x - SITES.futureCore.x, z - SITES.futureCore.z) / 340);
    if (tryTower(deg, rad, 34 + core * rng.range(40, 92) + rng.range(0, 22), rng.range(6.5, 11), MIX[next % MIX.length])) next++;
  }

  // sky bridges between neighbours
  let bridges = 0;
  for (let i = 0; i < placed.length && bridges < 9; i++) {
    for (let j = i + 1; j < placed.length && bridges < 9; j++) {
      const a = placed[i], b = placed[j];
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      // only between the forms that are solid right down the middle
      const joins = (t) => ['forest', 'diagrid', 'helix', 'bloom', 'needle'].includes(t.kind);
      if (d > 85 || d < 30 || !joins(a) || !joins(b)) continue;
      const level = Math.min(a.h, b.h) * rng.range(0.4, 0.7);
      const pts = [];
      for (let k = 0; k <= 14; k++) {
        const t = k / 14;
        pts.push([a.x + (b.x - a.x) * t, a.y + level + Math.sin(t * Math.PI) * 4, a.z + (b.z - a.z) * t]);
      }
      if (pts.some((p) => corridorDistance(p[0], p[1], p[2]) < 22)) continue;
      m.ribbon('white', pts, 4.2, WHITE, { thickness: 1.2 });
      m.ribbon('glass', pts.map((p) => [p[0], p[1] + 2.4, p[2]]), 3.4, 0x9cc4dc, { thickness: 2.2 });
      bridges++;
    }
  }

  // ---------------------------------------------------------------- the maglev loop
  const loopCtrl = [[301, 790, 17], [309, 735, 21], [320, 748, 24], [332, 735, 26], [343, 760, 22], [354, 800, 18], [356, 880, 15], [345, 870, 15], [333, 862, 16], [320, 855, 16], [307, 865, 15], [300, 848, 15]];
  const loop = curve(loopCtrl.map(([deg, r, y]) => { const [x, z] = polar(deg, r); return [x, Math.max(heightAt(x, z), 1) + y - 4, z]; }), 260, true);
  m.ribbon('white', [...loop, loop[0]], 4.6, WHITE, { thickness: 1.3 });
  m.ribbon('glass', [...loop, loop[0]].map((p) => [p[0], p[1] + 0.12, p[2]]), 1.2, 0x50e0e8, {});
  for (let i = 0; i < loop.length; i += 9) {
    const [x, y, z] = loop[i];
    const g = waterDistance(x, z) < 0 ? -5 : heightAt(x, z) - 0.5;
    m.cylinder('white', { x, y: g, z, r: 1.5, r2: 0.75, h: Math.max(1, y - g - 2.6), seg: 12, color: PEARL, cap: false });
    m.cylinder('white', { x, y: y - 2.6, z, r: 0.75, r2: 2.2, h: 1.4, seg: 12, color: PEARL });
  }
  occupyLine(loop.map((p) => [p[0], p[2]]), 11);
  const rail = new Path(loop, { closed: true });
  for (const start of [0.05, 0.38, 0.71]) {
    for (let k = 0; k < 5; k++) movers.add('maglev', rail, { offset: start * rail.length - k * 15.2, speed: 27, lift: 0.1 });
  }

  // ---------------------------------------------------------------- lanes of flying pods
  const lane = (ctrl, count, speed, color) => {
    const pts = curve(ctrl.map(([deg, r, y]) => { const [x, z] = polar(deg, r); return [x, y, z]; }), 150, true);
    // lift any stretch that would pass near the lens
    const lift = pts.map(([x, y, z]) => {
      let up = 0;
      while (corridorDistance(x, y + up, z) < 34 && up < 90) up += 3;
      return up;
    });
    const smooth = lift.map((_, i) => {
      let best = 0, sum = 0;
      for (let k = -8; k <= 8; k++) { const v = lift[(i + k + lift.length) % lift.length]; best = Math.max(best, v); sum += v; }
      return best * 0.7 + (sum / 17) * 0.3;
    });
    const path = new Path(pts.map(([x, y, z], i) => {
      let up = smooth[i];
      while (corridorDistance(x, y + up, z) < 30 && up < 120) up += 3;
      return [x, y + up, z];
    }), { closed: true });
    movers.stream('pod', path, count, { colors: [color, 0xffffff, 0xd8f0f4], speed, seed: Math.round(speed * 7), scale: 1.15 });
  };
  lane([[303, 560, 52], [318, 610, 62], [333, 640, 56], [348, 620, 66], [350, 520, 74], [332, 430, 82], [312, 450, 66]], 16, 24, 0xffffff);
  lane([[306, 720, 36], [320, 695, 42], [336, 760, 38], [352, 700, 46], [344, 640, 100], [322, 590, 112], [308, 640, 70]], 13, -29, 0xffe0b0);
  lane([[298, 600, 110], [322, 520, 128], [344, 560, 142], [356, 700, 120], [336, 820, 96], [310, 760, 90]], 11, 33, 0xc8e8ff);
  lane([[312, 900, 55], [330, 930, 62], [350, 880, 52], [342, 760, 88], [318, 790, 74]], 10, 22, 0xffffff);

  // ---------------------------------------------------------------- glass domes full of green
  for (const [dx, dz, r] of [[0, 0, 30], [-50, 18, 19], [42, -28, 22], [20, 46, 15]]) {
    const x = SITES.domes.x + dx, z = SITES.domes.z + dz;
    if (waterDistance(x, z) < r + 4) continue;
    const y = heightAt(x, z) - 0.5;
    m.cylinder('white', { x, y, z, r: r + 1.8, h: 2.2, seg: 40, color: WHITE });
    m.dome('glass', { x, y: y + 2.2, z, r, h: r * 0.82, seg: 40, color: 0x9ad8cc, bay: 4.4, floor: 3.4 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      let prev = null;
      for (let k = 0; k <= 8; k++) {
        const t = (k / 8) * Math.PI / 2;
        const p = [x + Math.cos(a) * Math.cos(t) * (r + 0.3), y + 2.2 + Math.sin(t) * (r * 0.82 + 0.3), z + Math.sin(a) * Math.cos(t) * (r + 0.3)];
        if (prev) m.beam('white', prev, p, 0.55, WHITE);
        prev = p;
      }
    }
    occupyCircle(x, z, r + 5);
    ground.circle(x, z, r + 9, 0xe0dccf, 0.95);
  }

  // ---------------------------------------------------------------- engineered trees round a plaza
  {
    const [px, pz] = polar(338, 435);
    ground.circle(px, pz, 54, 0xd8d2c0, 1);
    ground.circle(px, pz, 40, 0x5a8434, 1);
    ground.circle(px, pz, 17, 0x2f7a82, 1);
    occupyCircle(px, pz, 50);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const x = px + Math.cos(a) * 31, z = pz + Math.sin(a) * 31;
      const y = heightAt(x, z), h = rng.range(26, 44), spread = h * 0.34;
      if (!flightClear(x, z, spread, y + h + 5)) continue;
      m.cylinder('garden', { x, y: y - 0.5, z, r: 2.6, r2: 1.5, h: h * 0.82, seg: 14, color: rng.pick([0xe0f0a0, 0xd0e0ff, 0xf0d0e0]), cap: false });
      const rim = [];
      for (let k = 0; k < 16; k++) {
        const b = (k / 16) * Math.PI * 2;
        const p0 = [x + Math.cos(b) * 1.4, y + h * 0.72, z + Math.sin(b) * 1.4];
        const p1 = [x + Math.cos(b) * spread * 0.5, y + h * 0.92, z + Math.sin(b) * spread * 0.5];
        const p2 = [x + Math.cos(b) * spread, y + h, z + Math.sin(b) * spread];
        m.beam('white', p0, p1, 0.5, WHITE);
        m.beam('white', p1, p2, 0.35, WHITE);
        rim.push(p2);
      }
      rim.forEach((p, k) => m.beam('white', p, rim[(k + 1) % rim.length], 0.3, WHITE));
      m.disc('solar', { x, y: y + h - 0.2, z, r: spread * 0.72, inner: spread * 0.3, seg: 32, color: 0x24507a });
    }
  }

  // ---------------------------------------------------------------- pavilions with living roofs
  for (let i = 0; i < 260; i++) {
    const [x, z] = polar(rng.range(301, 358), rng.chance(0.5) ? rng.range(350, 640) : rng.range(640, 1130));
    const r = rng.range(5, 12);
    if (!inside(x, z) || !isFree(x, z, r + 3) || waterDistance(x, z) < r + 6 || Math.hypot(x, z) > 1170) continue;
    const y = heightAt(x, z) - 0.4, h = rng.range(4, 10);
    if (!flightClear(x, z, r, y + h + 4, 8)) continue;
    const squash = rng.range(0.55, 1), rot = rng.range(0, 3.14);
    const floors = Math.max(1, Math.floor(h / 3.4));
    for (let k = 0; k < floors; k++) {
      const rr = r * (1 - k * 0.14);
      m.cylinder('glass', { x, y: y + k * 3.4, z, r: rr * 0.9, h: 2.8, seg: 22, color: rng.pick(GLASS), floor: 2.8, bay: 2.2, cap: false, squash, rot });
      m.cylinder('white', { x, y: y + k * 3.4 + 2.8, z, r: rr + 0.5, h: 0.6, seg: 22, color: WHITE, squash, rot });
    }
    m.disc('garden', { x, y: y + floors * 3.4 + 0.05, z, r: r * (1 - (floors - 1) * 0.14), seg: 22, color: 0xd8f4a0, squash, rot });
    occupyCircle(x, z, r + 1.5);
  }

  // ---------------------------------------------------------------- curving walks
  const walks = [];
  for (const ctrl of [
    [[302, 420], [312, 520], [324, 500], [336, 590], [348, 560], [357, 640]],
    [[303, 760], [314, 690], [326, 720], [338, 640], [350, 690], [358, 780]],
    [[305, 900], [318, 1000], [332, 880], [346, 960], [356, 1100]],
    [[322, 380], [326, 520], [320, 640], [327, 760], [322, 900]],
  ]) {
    const pts = route(ctrl, 6);
    walks.push(pts);
    ground.line(pts, 6.5, 0xd2ccb8, 0.97);
    ground.line(pts, 1.1, 0x58c8c8, 0.9);
    movers.stream('pod', new Path(drape(pts, 1.6, 2)), 3, { speed: 8, mode: 'pingpong', seed: pts.length, scale: 0.45 });
    for (let i = 0; i < pts.length; i += 9) {
      const [x, z] = pts[i];
      if (waterDistance(x, z) > 3) movers.stand('person', x + rng.range(-4, 4), z + rng.range(-4, 4), { wander: 3, color: rng.pick([0xffffff, 0xe86a50, 0x40a0c0]) });
    }
  }
  for (const deg of [308, 326, 339.5]) bridge(ctx, riverSAtBearing(deg), { width: 6, mat: 'white', color: WHITE, rise: 7, arches: 1, approach: 22 });

  // ---------------------------------------------------------------- solar fields, panels turned to the sun
  for (const [site, radius] of [[SITES.solar, 92], [SITES.solar2, 70]]) {
    ground.blot(site.x, site.z, radius * 1.25, 0x9aa468, 0.95);
    const rot = SUN;
    const f = frame(site.x, 0, site.z, rot);
    for (let row = -radius; row <= radius; row += 6.4) {
      for (let col = -radius; col <= radius; col += 13) {
        const c = f(col, 0, row);
        if (Math.hypot(col, row) > radius || waterDistance(c[0], c[2]) < 8 || Math.hypot(c[0], c[2]) > 1170 || !isFree(c[0], c[2], 2)) continue;
        const g = heightAt(c[0], c[2]);
        const p = (a, b, y) => { const q = f(col + a, 0, row + b); return [q[0], g + y, q[2]]; };
        m.quad('solar', p(-6, 1.8, 0.7), p(6, 1.8, 0.7), p(6, -1.7, 3.0), p(-6, -1.7, 3.0), 0x1d3c68);
        m.beam('iron', p(-4, -0.2, 0), p(-4, -0.2, 1.8), 0.25, 0x9aa0a4);
        m.beam('iron', p(4, -0.2, 0), p(4, -0.2, 1.8), 0.25, 0x9aa0a4);
      }
    }
    occupyCircle(site.x, site.z, radius + 3);
  }

  // ---------------------------------------------------------------- wind turbines along the rim
  for (const [i, [deg, r]] of [[304, 1135], [310, 1158], [316.5, 1140], [349.5, 1110], [356, 1085], [303, 1060]].entries()) {
    const [x, z] = polar(deg, r);
    if (waterDistance(x, z) < 10) continue;
    const y = heightAt(x, z);
    m.cylinder('white', { x, y: y - 1, z, r: 2.2, r2: 1.1, h: 58, seg: 14, color: WHITE });
    const [tx, tz] = polar(deg - 10, 500);
    const yaw = Math.atan2(tx - x, tz - z);
    m.box('white', { x: x + Math.sin(yaw) * 0.8, y: y + 56, z: z + Math.cos(yaw) * 0.8, w: 2.4, h: 2.6, d: 6, rot: yaw, color: WHITE });
    const rm = new Mesher('turbine');
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      const P = (rad, s) => [Math.cos(a) * rad - Math.sin(a) * s, Math.sin(a) * rad + Math.cos(a) * s, 0];
      rm.quad('white', P(1, -0.8), P(10, -1.5), P(26, -0.2), P(26, 0.25), WHITE);
      rm.quad('white', P(1, -0.8), P(26, 0.25), P(10, 1.0), P(1, 0.8), WHITE);
    }
    rm.beam('white', [0, 0, -1.2], [0, 0, 1], 1.6, WHITE);
    const mount = new THREE.Group();
    mount.position.set(x + Math.sin(yaw) * 4.2, y + 57.3, z + Math.cos(yaw) * 4.2);
    mount.rotation.y = yaw;
    const rotor = rm.build(ctx.materials, mount);
    rotor.userData.mount = mount;
    movers.rotor(rotor, 0.9 + (i % 3) * 0.12, i);
    occupyCircle(x, z, 6);
  }

  // ---------------------------------------------------------------- street planting everywhere else
  for (const [x, z] of scatterDisc(rng, SITES.futureCore.x, SITES.futureCore.z, 230, 17, 0.45)) {
    if (inside(x, z) && isFree(x, z, 2.5) && waterDistance(x, z) > 5 && rng.chance(0.5)) {
      trees.add(rng.chance(0.15) ? PALM : rng.chance(0.4) ? BUSH : OAK, x, z, { scale: rng.range(0.5, 0.9), tint: rng.pick([0xffffff, 0xe0ffc8]) });
    }
  }

  futureLife(ctx, { towers: placed, walks });

  const [b1, b2] = polar(333, 775);
  birds.flock(b1, 72, b2, { radius: 45, speed: 0.2, count: 22, spread: 14, color: 0xf6f3ec, size: 1.0 });
  const [b3, b4] = polar(314, 470);
  birds.flock(b3, 110, b4, { radius: 60, speed: -0.15, count: 18, spread: 18, color: 0xf6f3ec, size: 1.1, phase: 2 });
}
