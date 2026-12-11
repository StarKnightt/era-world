// Today: a street grid with traffic, glass towers around a downtown, an elevated highway and its interchange,
// a park, a stadium, and a working harbour.
import { SITES, TODAY, INDUSTRIAL, FUTURE, occupyCircle, occupyLine, occupyRect } from '../world/layout.js';
import { Path, curve } from '../life/movers.js';
import { OAK, POPLAR, BUSH } from '../world/trees.js';
import {
  polar, heightAt, waterDistance, isFree, flightClear, frame, riverAt, riverSAtBearing, route, drape,
  buildable, weight, tangent, along, bridge, scatterDisc, DEG, Rng,
} from './common.js';
import { createTowers, TOWER_KINDS } from './today-towers.js';
import { corridorDistance } from '../film/path.js';
import { cityLife, landmarks } from './today-life.js';

// the mix on a real road: mostly white, silver, grey and black, with the odd muted colour
const CARS = [0xe4e4e2, 0xdcdcda, 0xf0f0ec, 0xaeb2b6, 0x92979c, 0x6a6e74, 0x3a3d42, 0x26282c, 0xc8341c, 0x2c64b4, 0xb8ac94, 0xf0b414, 0xf0b414, 0xf4f4f0];

/** Tiers of seats full of people, a mown pitch with its lines, and two teams on it. */
function stadiumBowl(ctx, { x, y, z, rot }) {
  const { m, crowd } = ctx;
  const rng = new Rng(6006);
  const f = frame(x, y, z, rot);
  const tiers = 8;
  for (let k = 0; k < tiers; k++) {
    const r0 = 24 + (k * 17) / tiers, r1 = 24 + ((k + 1) * 17) / tiers;
    const up = 1.4 + (k * 13) / tiers;
    m.cylinder('plain', { x, y: y + up, z, r: r0, h: 13 / tiers, seg: 56, color: 0xcfc9bc, cap: false, squash: 0.74, rot });
    m.disc('plain', { x, y: y + up + 13 / tiers, z, r: r1, inner: r0, seg: 56, color: k === 3 || k === 4 ? 0x9a3a30 : 0x8e9498, squash: 0.74, rot });
    for (let i = 0; i < 70 + k * 12; i++) {
      const a = rng.range(0, Math.PI * 2), r = rng.range(r0 + 0.5, r1 - 0.4);
      const p = f(Math.sin(a) * r, 0, Math.cos(a) * r * 0.74);
      m.box('paint', { x: p[0], y: y + up + 13 / tiers, z: p[2], w: 0.75, h: 0.95, d: 0.75, rot: rot + a, color: rng.pick([0xe8e4dc, 0xc83a2c, 0x2e62a8, 0xe0a824, 0x24282e, 0x3a7a4c]) });
    }
  }
  // the pitch, mown in stripes, with its white lines
  const flat = (lx, lz, w, d, mat, color, up = 1.5) => { const p = f(lx, up, lz); m.box(mat, { x: p[0], y: p[1], z: p[2], w, h: 0.1, d, rot, color }); };
  m.disc('plain', { x, y: y + 1.35, z, r: 24, seg: 56, color: 0x8a7a62, squash: 0.74, rot });
  for (let i = -5; i < 5; i++) flat(i * 3 + 1.5, 0, 3, 20, 'garden', i % 2 ? 0xc8f490 : 0x9cd070);
  for (const [lx, lz, w, d] of [[0, 10, 30, 0.35], [0, -10, 30, 0.35], [15, 0, 0.35, 20], [-15, 0, 0.35, 20], [0, 0, 0.35, 20], [12, 0, 0.35, 10], [-12, 0, 0.35, 10], [13.5, 5, 3, 0.35], [13.5, -5, 3, 0.35], [-13.5, 5, 3, 0.35], [-13.5, -5, 3, 0.35]]) flat(lx, lz, w, d, 'paint', 0xf4f4f0, 1.58);
  for (let i = 0; i < 22; i++) {
    const p = f(rng.range(-13, 13), 1.65, rng.range(-8.5, 8.5));
    crowd.add('plain', p[0], p[2], { y: p[1], wander: rng.range(0.8, 2.5), color: i % 2 ? 0xf4f4f0 : 0xd0281c, scale: 1.35 });
  }
}

export function buildToday(ctx) {
  const { m, rng, ground, smoke, movers, trees, birds } = ctx;
  const centre = SITES.downtown;
  const base = tangent(centre.deg) + 0.12;
  const grid = frame(centre.x, 0, centre.z, base);
  /** World → grid coordinates. */
  grid.local = (x, z) => {
    const c = Math.cos(base), s = Math.sin(base), dx = x - centre.x, dz = z - centre.z;
    return [dx * c - dz * s, dx * s + dz * c];
  };
  const inside = (x, z) => weight(TODAY, x, z) > 0.55;

  // ---------------------------------------------------------------- the highway first, so nothing sits under it
  const highways = [];
  const elevated = (ctrl, y, width, { lanes = 4, ramp = 70 } = {}) => {
    const flat = route(ctrl, 8);
    const total = (flat.length - 1) * 8;
    const pts = flat.map(([x, z], i) => {
      const s = i * 8;
      const up = Math.min(1, s / ramp, (total - s) / ramp);
      const g = Math.max(heightAt(x, z), 1);
      return [x, g + 0.4 + (y - 0.4) * up * up * (3 - 2 * up), z];
    });
    m.ribbon('road', pts, width, 0x77787a, { thickness: 1.3, side: 'plain', sideColor: 0xa8a296, lanes });
    const offset = (o, up) => pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
      return [p[0] - ((b[2] - a[2]) / l) * o, p[1] + up, p[2] + ((b[0] - a[0]) / l) * o];
    });
    // weathered concrete barriers at the edges and a low one down the middle
    for (const side of [-1, 1]) m.ribbon('plain', offset(side * (width / 2 - 0.2), 0.8), 0.3, 0xa59f93, { thickness: 0.8 });
    m.ribbon('plain', offset(0, 0.55), 0.28, 0x9a958a, { thickness: 0.55 });
    // lamp standards on the middle barrier
    for (let i = 4; i < pts.length - 4; i += 5) {
      const [x, y, z] = pts[i];
      if (corridorDistance(x, y + 9, z) < 20) continue;
      m.beam('iron', [x, y, z], [x, y + 9, z], 0.2, 0x8c9092);
      const [ax, , az] = offset(1.7, 0)[i], [bx, , bz] = offset(-1.7, 0)[i];
      m.beam('iron', [ax, y + 9, az], [bx, y + 9, bz], 0.16, 0x8c9092);
    }
    for (let i = 3; i < pts.length - 3; i += 4) {
      const [x, py, z] = pts[i];
      const g = waterDistance(x, z) < 0 ? -5 : heightAt(x, z) - 0.5;
      if (py - g > 3) m.cylinder('plain', { x, y: g, z, r: 1.35, h: py - g - 1.2, seg: 10, color: 0xa39d90 });
    }
    occupyLine(flat, width + 5);
    highways.push({ pts, width, lanes });
    return pts;
  };
  const ringRoad = elevated([[229.5, 802], [233.5, 788], [237, 772], [243, 748], [250, 742], [258, 762], [268, 780], [278, 760], [286, 724], [293, 700], [301, 650]], 15, 17, { lanes: 4 });
  const radial = elevated([[245.5, 390], [246.5, 520], [247, 640], [247, 742], [248, 840], [250, 940], [252, 1060], [253, 1140]], 8.5, 14, { lanes: 4 });
  // the interchange: two loop ramps
  const knot = SITES.interchange;
  const loops = [];
  for (const [ox, oz, r, dir] of [[46, 26, 34, 1], [-44, -30, 30, -1]]) {
    const f = frame(knot.x, 0, knot.z, tangent(knot.deg));
    const pts = [];
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * Math.PI * 1.75 * dir;
      const p = f(ox + Math.cos(a) * r, 0, oz + Math.sin(a) * r);
      pts.push([p[0], heightAt(p[0], p[2]) + 1.5 + Math.sin((i / 48) * Math.PI) * 8 + (i / 48) * 3, p[2]]);
    }
    m.ribbon('road', pts, 8, 0x77787a, { thickness: 0.9, side: 'plain', sideColor: 0xa8a296, lanes: 2 });
    for (let i = 4; i < pts.length; i += 6) m.cylinder('plain', { x: pts[i][0], y: heightAt(pts[i][0], pts[i][2]) - 0.5, z: pts[i][2], r: 0.8, h: Math.max(0.5, pts[i][1] - heightAt(pts[i][0], pts[i][2]) - 0.6), seg: 8, color: 0xa39d90 });
    occupyLine(pts.map((p) => [p[0], p[2]]), 12);
    loops.push(pts);
  }
  // the land inside the interchange: mown verges in stripes, a service road, clumps of trees
  ground.blot(knot.x, knot.z, 112, 0x7c8450, 0.9);
  for (let k = -9; k <= 9; k++) {
    const f = frame(knot.x, 0, knot.z, tangent(knot.deg) + 0.5);
    const half = Math.sqrt(Math.max(0, 90 * 90 - (k * 9) ** 2));
    const a = f(-half, 0, k * 9), b = f(half, 0, k * 9);
    if (waterDistance(a[0], a[2]) > 6 && waterDistance(b[0], b[2]) > 6) ground.line([[a[0], a[2]], [b[0], b[2]]], 4, k % 2 ? 0x8a9058 : 0x6e7a46, 0.55);
  }
  for (let k = 0; k < 14; k++) {
    const cx = knot.x + rng.range(-95, 95), cz = knot.z + rng.range(-95, 95);
    for (let i = 0; i < 7; i++) {
      const x = cx + rng.range(-7, 7), z = cz + rng.range(-7, 7);
      if (inside(x, z) && isFree(x, z, 3) && waterDistance(x, z) > 6) trees.add(rng.chance(0.2) ? POPLAR : OAK, x, z, { scale: rng.range(0.4, 0.75), tint: rng.pick([0xdce8c0, 0xf0f0c8, 0xc8dcb8]) });
    }
  }

  for (let k = 0; k < 340; k++) {
    const x = knot.x + rng.range(-105, 105), z = knot.z + rng.range(-105, 105);
    if (inside(x, z) && isFree(x, z, 1.5) && waterDistance(x, z) > 5) trees.add(BUSH, x, z, { scale: rng.range(0.18, 0.4), tint: rng.pick([0xd8e0b8, 0xf0e8c0, 0xb8cca8]) });
  }

  // ---------------------------------------------------------------- the park and the stadium
  const park = SITES.park;
  const parkRadius = 82;
  ground.blot(park.x, park.z, parkRadius * 1.3, 0x5c7a30, 1);
  for (const arm of [0, 2.1, 4.2]) ground.line(Array.from({ length: 24 }, (_, i) => { const t = i / 23; const a = arm + t * 2.4; return [park.x + Math.cos(a) * t * parkRadius, park.z + Math.sin(a) * t * parkRadius]; }), 3.2, 0xd8c9a4, 1);
  ground.line(Array.from({ length: 48 }, (_, i) => [park.x + Math.cos(i / 47 * 6.2832) * 52, park.z + Math.sin(i / 47 * 6.2832) * 52]), 3.2, 0xd8c9a4, 1);
  ground.circle(park.x + 18, park.z - 10, 19, 0x7c7a62);
  ground.circle(park.x + 18, park.z - 10, 16.5, 0x2f6272);
  m.disc('glass', { x: park.x + 18, y: heightAt(park.x + 18, park.z - 10) + 0.25, z: park.z - 10, r: 16, seg: 40, color: 0x3a6a7a });
  occupyCircle(park.x + 18, park.z - 10, 19);
  for (const [x, z] of scatterDisc(rng, park.x, park.z, parkRadius, 9.5, 0.45)) {
    if (rng.chance(0.55) && isFree(x, z, 2)) trees.add(rng.chance(0.15) ? POPLAR : OAK, x, z, { scale: rng.range(0.55, 1.0), tint: rng.pick([0xffffff, 0xf4ffd0, 0xfff0b0]) });
  }
  for (let i = 0; i < 50; i++) movers.stand('person', park.x + rng.range(-50, 50), park.z + rng.range(-50, 50), { wander: rng.range(1, 6), color: rng.pick(CARS) });
  occupyCircle(park.x, park.z, parkRadius);

  {
    const [x, z] = polar(288.5, 560);
    const rot = tangent(288.5);
    const y = heightAt(x, z);
    ground.blot(x, z, 68, 0xb7b0a2, 1);
    const ring = (rx, h, color, mat = 'facade') => m.cylinder(mat, { x, y, z, r: rx * 0.9, r2: rx, h, seg: 48, color, cap: false, squash: 0.76, rot, floor: 4, bay: 3 });
    if (flightClear(x, z, 48, y + 24)) {
      ring(44, 15, 0xe8e2d4);
      stadiumBowl(ctx, { x, y, z, rot });
      m.disc('white', { x, y: y + 17.5, z, r: 47, inner: 36, seg: 48, color: 0xf2f2f0, squash: 0.76, rot });
      for (let i = 0; i < 4; i++) {
        const f = frame(x, y, z, rot);
        const p = f([-48, 48, -48, 48][i], 0, [-34, -34, 34, 34][i]);
        m.beam('iron', [p[0], y, p[2]], [p[0], y + 34, p[2]], 0.9, 0x9aa0a4);
        m.box('white', { x: p[0], y: y + 33, z: p[2], w: 5, h: 3, d: 1, rot, color: 0xfff8e0 });
      }
      occupyCircle(x, z, 54);
    }
  }

  // ---------------------------------------------------------------- the towers
  const city = createTowers(ctx);
  const hubs = [[centre.x, centre.z, 150, 1], [SITES.downtownB.x, SITES.downtownB.z, 105, 0.82]];
  const [hx, hz] = polar(262, 700);
  hubs.push([hx, hz, 80, 0.7]);
  const [kx, kz] = polar(283, 665);
  hubs.push([kx, kz, 85, 0.75]);
  const heightHere = (x, z) => {
    let best = 0;
    for (const [cx, cz, radius, k] of hubs) {
      const d = Math.hypot(x - cx, z - cz) / radius;
      best = Math.max(best, Math.max(0, 1 - d * d * 0.72) * k);
    }
    return best;
  };
  /** As tall as asked if the flight allows it, cut down if not, left out if even that is in the way. */
  const raise = (x, z, w, d, h, rot, kind) => {
    const y = heightAt(x, z), reach = Math.max(w, d) * 0.75;
    let tall = h;
    while (tall > 30 && !flightClear(x, z, reach, y + tall * 1.2 + 14, 9)) tall *= 0.78;
    if (!flightClear(x, z, reach, y + tall * 1.2 + 12, 7)) return false;
    city.tower(x, z, w, d, tall, rot, tall < 34 && (kind === 'deco' || kind === 'octagon' || kind === 'twist') ? 'flats' : kind);
    return true;
  };
  // the skyline: a handful of landmarks well above everything else
  for (const [deg, r, w, d, h, kind] of [[266.5, 548, 28, 26, 196, 'octagon'], [275.5, 676, 27, 27, 168, 'twist'], [262.5, 632, 30, 24, 150, 'deco'], [281, 566, 29, 29, 178, 'bundle'], [270.5, 712, 24, 24, 128, 'drum'], [255.5, 602, 27, 22, 142, 'chisel'], [284, 646, 30, 24, 120, 'slab'], [272, 500, 25, 23, 134, 'deco']]) {
    const [x, z] = polar(deg, r);
    if (inside(x, z) && waterDistance(x, z) > 24 && buildable(x, z, w + 6, d + 6, base, { water: 8, rise: 9 })) raise(x, z, w, d, h, base, kind);
  }

  // car parks and low sheds crowd the land beside the highway
  for (let i = 0; i < 260; i++) {
    const [x, z] = polar(rng.range(240.5, 256), rng.range(690, 835));
    const rot = tangent(247) + rng.pick([0, Math.PI / 2]);
    const w = rng.range(18, 32), d = rng.range(18, 28);
    if (!inside(x, z) || !buildable(x, z, w, d, rot, { water: 8, gap: 2.5, rise: 3 }) || !flightClear(x, z, Math.max(w, d) * 0.6, heightAt(x, z) + 12, 8)) continue;
    if (rng.chance(0.55)) { city.carpark(ground, x, z, w, d, rot, CARS); continue; }
    ground.rect(x, z, w + 7, d + 7, rot, 0x9a9890, 0.95);
    city.block(x, z, w * 0.8, d * 0.62, rng.range(5, 10), rot);
  }

  // ---------------------------------------------------------------- blocks on the grid
  const BLOCK = 40, STREET = 11, PITCH = BLOCK + STREET;
  const taken = landmarks(ctx, { inside, grid, pitch: PITCH, clear: flightClear });
  let deck = 0;
  const nextKind = () => TOWER_KINDS[(deck++ * 4) % TOWER_KINDS.length];     // neighbours never match
  for (let i = -8; i <= 8; i++) {
    for (let j = -7; j <= 8; j++) {
      const c = grid(i * PITCH, 0, j * PITCH);
      const x = c[0], z = c[2];
      // a block given over to a building site or a square is planned as before, but not built
      m.mute = taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + 6);
      if (!inside(x, z) || Math.hypot(x, z) > 1150 || Math.hypot(x, z) < 330 || waterDistance(x, z) < 22 || !isFree(x, z)) continue;
      const density = heightHere(x, z);
      const corners = (inset) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const p = grid(i * PITCH + a * (BLOCK / 2 - inset), 0, j * PITCH + b * (BLOCK / 2 - inset)); return [p[0], p[2]]; });
      const dry = corners(0).every(([px, pz]) => waterDistance(px, pz) > 6);
      if (dry) ground.polygon(corners(0), rng.pick([0x99968c, 0x8a8882, 0xa49c8c, 0x908a7e, 0x7e8264]), 0.97);
      const roll = rng.next();
      if (roll < 0.09 && dry) {
        // a pocket park: lawn, crossing paths, a fountain, trees round the edge
        ground.polygon(corners(3), 0x66883a, 1);
        const q = corners(3);
        ground.line([q[0], q[2]], 2.4, 0xd9ccaa, 1);
        ground.line([q[1], q[3]], 2.4, 0xd9ccaa, 1);
        ground.circle(x, z, 5.2, 0xcfc6ae, 1);
        ground.circle(x, z, 3.4, 0x3d7488, 1);
        for (let k = 0; k < 26; k++) { const px = x + rng.range(-17, 17), pz = z + rng.range(-17, 17); if (isFree(px, pz, 2) && Math.hypot(px - x, pz - z) > 8) trees.add(OAK, px, pz, { scale: rng.range(0.45, 0.8), tint: rng.pick([0xffffff, 0xf4ffd0, 0xfff0b0]) }); }
        for (let k = 0; k < 8; k++) movers.stand('person', x + rng.range(-14, 14), z + rng.range(-14, 14), { wander: rng.range(1, 4), color: rng.pick(CARS) });
        occupyRect(x, z, BLOCK, BLOCK, base);
        continue;
      }
      if (density > 0.25 && rng.chance(0.82)) {
        const w = rng.range(15, 29), d = rng.range(14, 27);
        const h = 30 + density * (18 + Math.pow(rng.next(), 2.1) * 118);
        const px = x + rng.range(-5, 5), pz = z + rng.range(-5, 5);
        if (!buildable(px, pz, w + 4, d + 4, base, { water: 8, rise: 8 })) continue;
        raise(px, pz, w, d, h, base + (rng.chance(0.5) ? Math.PI / 2 : 0), nextKind());
        continue;
      }
      // everything else is low, in one of four plans, so no two blocks read alike
      const lot = (lx, lz) => grid(i * PITCH + lx, 0, j * PITCH + lz);
      const fits = (p, w, d, h) => buildable(p[0], p[2], w, d, base, { water: 7, gap: -0.2 }) && flightClear(p[0], p[2], Math.max(w, d) * 0.62, heightAt(p[0], p[2]) + h + 6, 8);
      const tallness = () => (rng.chance(0.12) ? rng.range(22, 36) : rng.range(7, 17) + density * 24);
      if (roll > 0.9 && density < 0.2 && dry) { city.carpark(ground, x, z, 36, 36, base, CARS); continue; }
      if (roll < 0.42) {
        for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const p = lot(a * 10, b * 10), w = rng.range(12, 17.5), d = rng.range(11, 17.5), h = tallness();
          if (!rng.chance(0.12) && fits(p, w, d, h)) city.block(p[0], p[2], w, d, h, base);
        }
      } else if (roll < 0.62) {
        // two or three long bars with planting between
        const bars = rng.chance(0.5) ? [-11, 11] : [-13, 0, 13];
        for (const off of bars) {
          const turned = roll < 0.52;
          const p = turned ? lot(off, 0) : lot(0, off), w = bars.length > 2 ? 8.5 : 12.5, h = tallness();
          if (fits(p, turned ? w : 34, turned ? 34 : w, h)) city.block(p[0], p[2], turned ? w : 34, turned ? 34 : w, h, base);
        }
      } else if (roll < 0.76) {
        // a block built round its own courtyard
        const h = rng.range(10, 20);
        for (const [lx, lz, w, d] of [[0, -13.5, 36, 9], [0, 13.5, 36, 9], [-13.5, 0, 9, 17.4], [13.5, 0, 9, 17.4]]) {
          const p = lot(lx, lz);
          if (fits(p, w, d, h)) city.block(p[0], p[2], w, d, h + rng.range(-1.5, 3), base);
        }
        const q = lot(0, 0);
        if (isFree(q[0], q[2], 4)) trees.add(OAK, q[0], q[2], { scale: 0.65 });
      } else {
        for (const lz of [-13, 0, 13]) {
          for (let lx = -14; lx <= 14; lx += 9.4) {
            const p = lot(lx, lz);
            if (rng.chance(0.9) && fits(p, 8.4, 9, 12)) city.terrace(p[0], p[2], 8.4, 9, base);
          }
        }
      }
    }
  }
  m.mute = false;
  for (const t of taken) occupyCircle(t.x, t.z, t.r);
  // the towers just where the industrial age ends and where the future begins
  for (const [deg, r, w, h, kind] of [[241, 575, 17, 40, 'brick'], [243.5, 530, 20, 62, 'deco'], [239.5, 640, 22, 24, 'brick'], [298, 560, 20, 70, 'drum'], [300.5, 612, 18, 58, 'twist'], [296, 780, 18, 40, 'flats']]) {
    const [x, z] = polar(deg, r);
    if (isFree(x, z, w / 2) && waterDistance(x, z) > w && flightClear(x, z, w * 0.65, heightAt(x, z) + h * 1.2 + 12, 8)) city.tower(x, z, w, w * 0.9, h, tangent(deg), kind);
  }

  // ---------------------------------------------------------------- streets and their traffic
  const streets = [], banks = [];
  const streetLine = (fixed, from, to, alongX) => {
    let run = [];
    const runs = [];
    for (let s = from; s <= to; s += 8) {
      const p = alongX ? grid(s, 0, fixed) : grid(fixed, 0, s);
      const ok = inside(p[0], p[2]) && Math.hypot(p[0], p[2]) < 1150 && Math.hypot(p[0], p[2]) > 330 && waterDistance(p[0], p[2]) > 9 && Math.hypot(p[0] - park.x, p[2] - park.z) > parkRadius;
      if (ok) run.push([p[0], p[2]]);
      else { if (run.length > 5) runs.push(run); run = []; }
    }
    if (run.length > 5) runs.push(run);
    for (const r of runs) {
      streets.push(r);
      ground.line(r, STREET + 4, 0xaaa69c, 0.9, null, 'butt');
      ground.line(r, STREET, 0x5e6062, 0.98, null, 'butt');
      ground.line(r, 1.6, 0x535557, 0.55, null, 'butt');
      ground.line(r, 0.4, 0xc8b472, 0.7, null, 'butt');
      for (const side of [-1, 1]) ground.line(r.map(([x, z], k) => { const a = r[Math.max(0, k - 1)], b = r[Math.min(r.length - 1, k + 1)]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [x - ((b[1] - a[1]) / l) * side * 2.7, z + ((b[0] - a[0]) / l) * side * 2.7]; }), 0.3, 0xe4e2d8, 0.6, [3, 5]);
      const path = new Path(r.map(([x, z]) => [x, heightAt(x, z) + 0.12, z]));
      const n = Math.max(2, Math.floor(path.length / 34));
      if (n > 0) {
        const pick = (g) => (g.chance(0.07) ? 'bus' : g.chance(0.08) ? 'truck' : g.chance(0.12) ? 'van' : g.chance(0.3) ? 'suv' : 'car');
        movers.stream(pick, path, Math.ceil(n * 0.6), { colors: CARS, speed: 9 + rng.range(0, 4), lane: 2.6, ground: true, seed: rng.int(1, 9999) });
        movers.stream('car', new Path([...path.p].reverse()), Math.max(1, Math.floor(n * 0.5)), { colors: CARS, speed: 9 + rng.range(0, 4), lane: 2.6, ground: true, seed: rng.int(1, 9999) });
      }
    }
  };
  for (let j = -7; j <= 8; j++) streetLine(j * PITCH + PITCH / 2, -440, 440, true);
  for (let i = -8; i <= 8; i++) streetLine(i * PITCH + PITCH / 2, -380, 440, false);
  // zebra crossings on all four sides of every junction
  for (let i = -8; i <= 8; i++) {
    for (let j = -7; j <= 8; j++) {
      const lx = i * PITCH + PITCH / 2, lz = j * PITCH + PITCH / 2;
      const c = grid(lx, 0, lz);
      if (!inside(c[0], c[2]) || Math.hypot(c[0], c[2]) > 1140 || Math.hypot(c[0], c[2]) < 340 || waterDistance(c[0], c[2]) < 14 || Math.hypot(c[0] - park.x, c[2] - park.z) < parkRadius + 8) continue;
      ground.rect(c[0], c[2], STREET, STREET, base, 0x5a5c5e, 1);
      for (const side of [-1, 1]) {
        for (let k = -4; k <= 4; k += 2) {
          const a = grid(lx + k, 0, lz + side * 8), b = grid(lx + side * 8, 0, lz + k);
          ground.rect(a[0], a[2], 1.15, 3.9, base, 0xf6f4ea, 0.98);
          ground.rect(b[0], b[2], 3.9, 1.15, base, 0xf6f4ea, 0.98);
        }
      }
    }
  }

  const traffic = (pts, perLane, speed) => {
    const fwd = new Path(pts.map((p) => [p[0], p[1] + 0.1, p[2]]));
    const rev = new Path([...fwd.p].reverse());
    const pick = (g) => (g.chance(0.12) ? 'truck' : g.chance(0.05) ? 'bus' : g.chance(0.14) ? 'van' : g.chance(0.34) ? 'suv' : 'car');
    for (const [path, seed] of [[fwd, 11], [rev, 29]]) {
      for (const lane of [2.4, 5.8]) {
        movers.stream(pick, path, Math.round((path.length / 100) * perLane), { colors: CARS, speed: speed * (lane > 3 ? 0.82 : 1), lane: Math.min(lane, 5.6), seed: seed + Math.round(lane) });
      }
    }
  };
  traffic(ringRoad, 5.2, 23);
  traffic(radial, 4.0, 19);
  for (const [i, pts] of loops.entries()) movers.stream('car', new Path(pts), 9, { colors: CARS, speed: 11, lane: 1.8, seed: 70 + i });

  // ---------------------------------------------------------------- bridges
  for (const [deg, color] of [[258.5, 0xe0ddd4], [284.5, 0xcfc9bc], [295, 0xe6e2da]]) {
    const s = riverSAtBearing(deg);
    const deck = bridge(ctx, s, { width: 12, mat: 'facade', color, rise: 5 });
    movers.stream('car', new Path(deck), 5, { colors: CARS, speed: 11, lane: 2.8, seed: Math.round(deg) });
    movers.stream('car', new Path([...deck].reverse()), 4, { colors: CARS, speed: 10, lane: 2.8, seed: Math.round(deg) + 1 });
    if (deg === 258.5) {
      const r = riverAt(s);
      const mid = deck[deck.length >> 1];
      for (const side of [-1, 1]) {
        const px = mid[0] + r.dx * side * 6.6, pz = mid[2] + r.dz * side * 6.6;
        if (!flightClear(px, pz, 2, 46)) continue;
        m.beam('white', [px, -3, pz], [px, 46, pz], 1.8, 0xf4f2ec);
        for (let k = 2; k < deck.length - 2; k += 3) m.beam('white', [px, 44 - Math.abs(k - deck.length / 2) * 0.35, pz], [deck[k][0] + r.dx * side * 6, deck[k][1] + 0.5, deck[k][2] + r.dz * side * 6], 0.18, 0xf0f0ec);
      }
    }
  }

  // ---------------------------------------------------------------- the harbour
  const quayR = 931;
  for (let deg = 259; deg < 291; deg += 1.25) {
    const [x, z] = polar(deg + 0.6, quayR);
    if (waterDistance(x, z) < -1) continue;
    m.box('facade', { x, y: -5, z, w: 21.5, h: 7.4, d: 9, rot: tangent(deg + 0.6), color: 0xbdb5a6 });
    occupyRect(x, z, 22, 12, tangent(deg + 0.6));
  }
  // piers with sheds, cranes, containers
  for (const [deg, length] of [[263.5, 90], [272, 120], [281, 76]]) {
    const [x0, z0] = polar(deg, 935);
    const [x1, z1] = polar(deg, 935 + length);
    const rot = along(x1 - x0, z1 - z0);
    m.box('facade', { x: (x0 + x1) / 2, y: -5, z: (z0 + z1) / 2, w: length, h: 6.6, d: 15, rot, color: 0xb4ac9e });
    const f = frame((x0 + x1) / 2, 1.6, (z0 + z1) / 2, rot);
    for (let k = -length / 2 + 8; k < length / 2 - 6; k += 7.4) {
      const p = f(k, 0, rng.range(-3, 3));
      const levels = rng.int(1, 3);
      for (let l = 0; l < levels; l++) m.box('paint', { x: p[0], y: 1.6 + l * 2.6, z: p[2], w: 6.6, h: 2.5, d: 2.7, rot, color: rng.pick([0xb5532f, 0x2f6c8c, 0xd8cdb8, 0x3d7a52, 0xc99a2e, 0x8a3a3a]) });
    }
  }
  for (const deg of [261.5, 267, 269.5, 275.5, 278.5, 286]) {
    const f = frame(...[polar(deg, 930)[0], 2.4, polar(deg, 930)[1]], tangent(deg));
    const col = deg % 2 > 1 ? 0xd8702c : 0x2f6a9a;
    for (const [a, b] of [[-5, -4], [5, -4], [-5, 5], [5, 5]]) m.beam('paint', f(a, 0, b), f(a * 0.85, 24, b * 0.8), 1.0, col);
    m.beam('paint', f(-5, 24, 0), f(5, 24, 0), 1.4, col);
    m.beam('paint', f(0, 25, 14), f(0, 25, -34), 1.5, col);
    m.beam('paint', f(0, 34, 1), f(0, 25, -32), 0.35, col);
    m.beam('paint', f(0, 24, 0), f(0, 34, 1), 0.9, col);
    const cab = f(0, 21.5, -14);
    m.box('white', { x: cab[0], y: cab[1], z: cab[2], w: 3, h: 2.4, d: 3, rot: tangent(deg), color: 0xf2f0ea });
  }
  for (let i = 0; i < 130; i++) {
    const [x, z] = polar(rng.range(260, 290), rng.range(896, 921));
    if (!buildable(x, z, 7, 3, tangent(270), { water: 3 })) continue;
    const rot = tangent(bearingOf(x, z));
    const levels = rng.int(1, 3);
    for (let l = 0; l < levels; l++) m.box('paint', { x, y: heightAt(x, z) + l * 2.6, z, w: 6.6, h: 2.5, d: 2.7, rot, color: rng.pick([0xb5532f, 0x2f6c8c, 0xd8cdb8, 0x3d7a52, 0xc99a2e, 0x8a3a3a]) });
    occupyRect(x, z, 7, 3, rot);
  }
  const bayLoop = (deg0, deg1, r, wobble) => {
    const pts = [];
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const [x, z] = polar((deg0 + deg1) / 2 + Math.cos(a) * (deg1 - deg0) / 2, r + Math.sin(a) * wobble);
      pts.push([x, 0.2, z]);
    }
    return new Path(curve(pts, 90, true), { closed: true });
  };
  const outer = bayLoop(263, 286, 1096, 24), mid = bayLoop(264, 284, 1070, 40);
  movers.add('ship', outer, { offset: 0, speed: 4, bob: 0.05, scale: 0.9 });
  movers.add('ship', outer, { offset: outer.length * 0.52, speed: 4, bob: 0.05, scale: 0.75, color: 0xd0e0ff });
  for (let i = 0; i < 7; i++) movers.add('yacht', mid, { offset: (i / 7) * mid.length, speed: 6 + (i % 3), bob: 0.12, lane: rng.range(-14, 14), scale: rng.range(0.7, 1.1) });
  for (let i = 0; i < 22; i++) {
    const [x, z] = polar(rng.range(283, 289.5), rng.range(948, 1010));
    if (waterDistance(x, z) < -4) movers.stand('yacht', x, z, { y: 0.2, heading: tangent(286), scale: rng.range(0.5, 0.8) });
  }
  const riverBoats = [];
  for (let s = riverSAtBearing(242); s <= riverSAtBearing(300); s += 14) { const r = riverAt(s); riverBoats.push([r.x, 0.15, r.z]); }
  const stream = new Path(riverBoats);
  for (let i = 0; i < 7; i++) movers.add('yacht', stream, { offset: (i / 7) * stream.length * 2, speed: 5 + (i % 4), mode: 'pingpong', bob: 0.1, lane: i % 2 ? 9 : -9, scale: 0.65 });

  // ---------------------------------------------------------------- suburbs out toward the rim
  for (let i = 0; i < 1700; i++) {
    const [x, z] = polar(rng.range(241, 297), rng.chance(0.55) ? rng.range(340, 520) : rng.range(700, 1150));
    const rot = base + rng.pick([0, Math.PI / 2]);
    if (!inside(x, z) || !buildable(x, z, 11, 8, rot, { water: 8, gap: 1 }) || !flightClear(x, z, 7, heightAt(x, z) + 12, 8)) continue;
    const y = heightAt(x, z);
    const wallColor = rng.pick([0xe6dccb, 0xd9c3a0, 0xc8d0d4, 0xb98a6c, 0xf0ece4]);
    m.box('plaster', { x, y: y - 0.2, z, w: rng.range(8, 11), h: rng.range(4, 6.5), d: rng.range(6, 8), rot, color: wallColor, floor: 2.8, bay: 2.6, top: false });
    m.hip('tile', { x, y: y + 5, z, w: 10, d: 7.4, h: 2.6, rot, color: rng.pick([0x8a5a48, 0x5e5e64, 0xa8684a, 0x70655c]) });
    occupyRect(x, z, 11, 9, rot, 1);
    if (rng.chance(0.7)) trees.add(rng.chance(0.3) ? BUSH : OAK, x + rng.range(-9, 9), z + rng.range(-9, 9), { scale: rng.range(0.4, 0.7) });
  }

  // sheds with flat white roofs, yards and car parks among the houses
  for (let i = 0; i < 520; i++) {
    const [x, z] = polar(rng.range(241, 298), rng.chance(0.3) ? rng.range(335, 500) : rng.range(690, 1160));
    const rot = base + rng.pick([0, Math.PI / 2]);
    const w = rng.range(18, 38), d = rng.range(12, 24);
    if (!inside(x, z) || !buildable(x, z, w, d, rot, { water: 9, gap: 2 }) || !flightClear(x, z, Math.max(w, d) * 0.6, heightAt(x, z) + 14, 8)) continue;
    if (rng.chance(0.22)) { city.carpark(ground, x, z, w, d, rot, CARS); continue; }
    const y = heightAt(x, z) - 0.2, h = rng.range(5, 9);
    m.box('facade', { x, y, z, w, h, d, rot, color: rng.pick([0xd8d4ca, 0xc4c8c8, 0xcfb898, 0xe8e6de]), floor: 4, bay: 4.5, seed: rng.next() * 9, top: 'plain', topColor: rng.pick([0xe4e4e0, 0xb8bcc0, 0xd4d0c4, 0x8c9094]) });
    for (let k = -w / 2 + 3; k < w / 2 - 2; k += 6) { const p = frame(x, y + h, z, rot)(k, 0, 0); m.box('plain', { x: p[0], y: p[1], z: p[2], w: 2.6, h: 0.5, d: d * 0.6, rot, color: 0xa8b4b8 }); }
    ground.rect(x, z, w + 9, d + 9, rot, 0x8c8e8e, 0.95);
    occupyRect(x, z, w + 4, d + 4, rot);
  }

  // a tree-lined road along both banks, so the streets end somewhere
  {
    const from = riverSAtBearing(243), to = riverSAtBearing(298);
    for (const side of [-1, 1]) {
      let run = [];
      const flush = () => {
        if (run.length > 4) {
          ground.line(run, 17, 0x6c8640, 0.95);
          ground.line(run, 7, 0x606264, 0.98);
          ground.line(run, 0.35, 0xc8b472, 0.8);
          banks.push(run);
          movers.stream('car', new Path(run.map(([x, z]) => [x, heightAt(x, z) + 0.12, z])), Math.max(2, Math.floor(run.length / 5)), { colors: CARS, speed: 10, lane: 1.8, ground: true, seed: rng.int(1, 9999) });
        }
        run = [];
      };
      for (let s = from; s <= to; s += 7) {
        const r = riverAt(s);
        const off = r.w / 2 + 14;
        const x = r.x - r.dz * side * off, z = r.z + r.dx * side * off;
        if (inside(x, z) && waterDistance(x, z) > 9 && Math.hypot(x, z) < 1150) {
          run.push([x, z]);
          for (const k of [-6.5, 6.5]) {
            const tx = r.x - r.dz * side * (off + k), tz = r.z + r.dx * side * (off + k);
            if (rng.chance(0.7) && isFree(tx, tz, 1.5) && waterDistance(tx, tz) > 4) trees.add(OAK, tx, tz, { scale: rng.range(0.4, 0.6) });
          }
        } else flush();
      }
      flush();
    }
  }

  // whatever ground is still bare gets something small: a shop, a yard, a few parked cars, a clump of trees
  for (let i = 0; i < 7600; i++) {
    const [x, z] = polar(rng.range(241, 298), 340 + Math.sqrt(rng.next()) * 800);
    if (!inside(x, z) || waterDistance(x, z) < 9) continue;
    const p = grid.local(x, z);
    // never on a street
    if (Math.abs(mod(p[0], PITCH) - PITCH / 2) < STREET / 2 + 5 || Math.abs(mod(p[1], PITCH) - PITCH / 2) < STREET / 2 + 5) continue;
    const w = rng.range(5, 11), d = rng.range(5, 9);
    if (!buildable(x, z, w, d, base, { water: 9, gap: 0.8 })) continue;
    const roll = rng.next();
    if (roll < 0.48 && flightClear(x, z, 7, heightAt(x, z) + 12, 8)) {
      if (rng.chance(0.5)) city.terrace(x, z, w, d, base);
      else city.block(x, z, w, d, rng.range(4, 9), base);
    } else if (roll < 0.66) {
      for (let k = -1; k <= 1; k++) movers.stand(rng.chance(0.3) ? 'suv' : 'car', x + Math.cos(base) * k * 2.7, z - Math.sin(base) * k * 2.7, { heading: base, color: rng.pick(CARS) });
      occupyRect(x, z, 9, 6, base);
    } else {
      ground.blot(x, z, rng.range(5, 8), 0x45602c, 0.8);
      for (let k = 0; k < 3; k++) {
        const tx = x + rng.range(-3.5, 3.5), tz = z + rng.range(-3.5, 3.5);
        if (isFree(tx, tz, 1)) trees.add(rng.chance(0.3) ? BUSH : OAK, tx, tz, { scale: rng.range(0.38, 0.65), tint: rng.pick([0xffffff, 0xdce8c0, 0xf0f0c8]) });
      }
    }
  }

  // the verges around the interchange: shrubs and young trees wherever no road runs
  for (let k = 0; k < 520; k++) {
    // planted in little groups, the way a verge is
    const cx = knot.x + rng.range(-135, 135), cz = knot.z + rng.range(-135, 135);
    for (let i = 0; i < 6; i++) {
      const x = cx + rng.range(-6, 6), z = cz + rng.range(-6, 6);
      const p = grid.local(x, z);
      if (Math.abs(mod(p[0], PITCH) - PITCH / 2) < STREET / 2 + 1.5 || Math.abs(mod(p[1], PITCH) - PITCH / 2) < STREET / 2 + 1.5) continue;
      if (!inside(x, z) || waterDistance(x, z) < 6 || !isFree(x, z, 1)) continue;
      trees.add(rng.chance(0.65) ? BUSH : OAK, x, z, { scale: rng.range(0.2, 0.48), tint: rng.pick([0xd8e0b8, 0xf0e8c0, 0xb8cca8]) });
    }
  }

  // street trees
  for (let i = 0; i < 2000; i++) {
    const a = rng.int(-8, 8) * PITCH + (rng.chance(0.5) ? 1 : -1) * 7 + PITCH / 2, b = rng.range(-380, 420);
    const p = rng.chance(0.5) ? grid(a, 0, b) : grid(b, 0, a);
    if (inside(p[0], p[2]) && isFree(p[0], p[2], 1) && waterDistance(p[0], p[2]) > 5) trees.add(OAK, p[0], p[2], { scale: rng.range(0.36, 0.56) });
  }

  cityLife(ctx, { runs: streets, half: STREET / 2, grid, pitch: PITCH, inside });
  cityLife(ctx, { runs: banks, half: 3.5, grid, pitch: PITCH, inside: () => false });

  // ---------------------------------------------------------------- gulls
  const [g1, g2] = polar(272, 1010);
  birds.flock(g1, 42, g2, { radius: 55, speed: 0.2, count: 30, spread: 18, color: 0xf6f3ec, size: 1.1 });
  const [g3, g4] = polar(255, 860);
  birds.flock(g3, 36, g4, { radius: 32, speed: -0.26, count: 16, spread: 10, color: 0xf6f3ec, size: 0.9, phase: 2 });
  smoke.add('steam', ...[polar(252, 515)[0], heightAt(...polar(252, 515)) + 34, polar(252, 515)[1]], 0.7, 0.7);
}

const mod = (v, n) => ((v % n) + n) % n;

function bearingOf(x, z) {
  return ((Math.atan2(x, -z) * 180) / Math.PI + 360) % 360;
}
