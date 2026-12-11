// Industrial: brick mills and sawtooth sheds, a forest of chimneys, a steam train crossing a long viaduct,
// barges on the river, terraced streets, gasholders, and the grey-gold air of all of it.
import { SITES, INDUSTRIAL, occupyCircle, occupyLine, occupyRect } from '../world/layout.js';
import { Path, curve } from '../life/movers.js';
import { workLife, heap } from './industrial-life.js';
import {
  polar, heightAt, waterDistance, isFree, flightClear, frame, riverAt, riverSAtBearing, route, drape, road, house,
  buildable, weight, tangent, along, bridge,
} from './common.js';

const BRICK = [0xa0563c, 0x8e4c38, 0xb06a48, 0x7c4636, 0x9c6a52];
const SLATE = 0x4e5058, IRON = 0x33302e, STONE = 0x8a7c6c;
// from the air the roofs are the colour of the slice: mostly red tile, some slate
const ROOFS = [0xa8452c, 0x93382a, 0xb85436, 0x9e4a34, 0x84382c, SLATE];

export function buildIndustrial(ctx) {
  const { m, rng, ground, smoke, movers, trees, birds } = ctx;

  const chimney = (x, z, h, { r = 2.6, kind = null, scale = 1, density = 0.85 } = {}) => {
    const y = heightAt(x, z);
    if (!flightClear(x, z, r + 1, y + h)) return false;
    const color = rng.pick(BRICK);
    m.box('stone', { x, y: y - 1, z, w: r * 2.9, h: 5, d: r * 2.9, color: STONE });
    m.cylinder('brick', { x, y: y + 4, z, r, r2: r * 0.66, h: h - 4, seg: 18, color, cap: false });
    m.cylinder('stone', { x, y: y + h - 3.4, z, r: r * 0.82, h: 0.8, seg: 18, color: 0xb9a78c });
    m.cylinder('brick', { x, y: y + h, z, r: r * 0.68, r2: r * 0.86, h: 1.3, seg: 18, color, cap: false });
    m.cylinder('brick', { x, y: y + h + 1.3, z, r: r * 0.86, r2: r * 0.74, h: 0.7, seg: 18, color: 0x3a2a24, cap: false });
    m.disc('void', { x, y: y + h + 1.75, z, r: r * 0.7, color: 0x14100e });
    smoke.add(kind ?? (rng.chance(0.6) ? 'factory' : 'factoryPale'), x, y + h + 2.4, z, scale * rng.range(0.75, 1.1), density);
    occupyCircle(x, z, r * 2);
    ground.blot(x, z, r * 6, 0x4c423a, 0.8);
    return true;
  };

  /** A multi-storey mill with a stair tower. */
  const mill = (x, z, rot, w, d, storeys) => {
    const h = storeys * 4.1;
    if (!buildable(x, z, w, d, rot, { water: 4, rise: 7 })) return false;
    if (!flightClear(x, z, Math.max(w, d) * 0.5, heightAt(x, z) + h + 8, 6)) return false;
    const color = rng.pick(BRICK);
    house(ctx, x, z, rot, { w, d, h, wall: 'brick', wallColor: color, roofColor: rng.pick(ROOFS), roofH: d * 0.2, floor: 4.1, bay: 3.5, base: 'stone', baseColor: STONE, over: 0.4 });
    const y = heightAt(x, z);
    // stone string courses and a cornice
    for (let k = 1; k < storeys; k += 2) m.box('stone', { x, y: y + k * 4.1, z, w: w + 0.25, h: 0.35, d: d + 0.25, rot, color: 0xc0ad90, top: false });
    m.box('stone', { x, y: y + h - 0.3, z, w: w + 0.7, h: 0.6, d: d + 0.7, rot, color: 0xc0ad90, top: false });
    const f = frame(x, y, z, rot);
    const t = f(w / 2 - 3.5, 0, d / 2 + 1);
    m.box('brick', { x: t[0], y: y - 0.5, z: t[2], w: 7, h: h + 7, d: 7, rot, color, floor: 4.1, bay: 2.6 });
    m.box('stone', { x: t[0], y: y + h + 6.5, z: t[2], w: 7.8, h: 0.8, d: 7.8, rot, color: 0xc0ad90 });
    m.hip('tile', { x: t[0], y: y + h + 7.3, z: t[2], w: 7, d: 7, h: 4, rot, color: SLATE });
    if (rng.chance(0.5)) {
      const v = f(-w / 4, h + d * 0.2, 0);
      smoke.add('steam', v[0], v[1] + 0.5, v[2], rng.range(0.5, 0.8), 0.7);
    }
    return true;
  };

  /** Weaving sheds: rows of sawtooth roof with north lights. */
  const shed = (x, z, rot, w, d) => {
    if (!buildable(x, z, w, d, rot, { water: 5, rise: 5 })) return false;
    const y = heightAt(x, z) + 0.1;
    if (!flightClear(x, z, Math.max(w, d) * 0.5, y + 12, 6)) return false;
    const color = rng.pick(BRICK);
    m.box('brick', { x, y: y - 1.5, z, w, h: 7.5, d, rot, color, floor: 5.5, bay: 3.4, top: false });
    const f = frame(x, y + 6, z, rot);
    const n = Math.max(2, Math.floor(d / 7));
    const step = d / n;
    const roof = rng.pick(ROOFS);
    for (let i = 0; i < n; i++) {
      const z0 = -d / 2 + i * step, z1 = z0 + step;
      m.quad('tile', f(-w / 2, 0, z1), f(w / 2, 0, z1), f(w / 2, 3.2, z0), f(-w / 2, 3.2, z0), roof);
      m.face('glass', f(w / 2, 0, z0), f(-w / 2, 0, z0), f(-w / 2, 3.2, z0), f(w / 2, 3.2, z0), 0x9ab0b4, { floor: 3.2, bay: 2 });
      m.tri('brick', f(w / 2, 0, z1), f(w / 2, 0, z0), f(w / 2, 3.2, z0), color);
      m.tri('brick', f(-w / 2, 0, z0), f(-w / 2, 0, z1), f(-w / 2, 3.2, z0), color);
    }
    occupyRect(x, z, w, d, rot, 1);
    return true;
  };

  // ---------------------------------------------------------------- the viaduct and its railway
  const A = polar(211.2, 452), B = polar(208.8, 1050);
  const dx = B[0] - A[0], dz = B[1] - A[1], L = Math.hypot(dx, dz);
  const ux = dx / L, uz = dz / L, px = -uz, pz = ux;
  const DECK = 19.5, WIDE = 8;
  const vrot = along(ux, uz);
  const at = (s, side = 0, y = 0) => [A[0] + ux * s + px * side, y, A[1] + uz * s + pz * side];
  {
    const span = 21;
    const count = Math.floor(L / span);
    for (let i = 0; i <= count; i++) {
      const s = i * span;
      const [x, , z] = at(s);
      const g = Math.min(heightAt(x, z), 8);
      const base = waterDistance(x, z) < 0 ? -6 : g - 2;
      m.box('brick', { x, y: base, z, w: 3.8, h: DECK - 1 - base, d: WIDE + 1, rot: vrot, color: 0x9a5c44, taper: 0.96 });
      m.box('stone', { x, y: base, z, w: 5, h: 3.4, d: WIDE + 2.4, rot: vrot, color: STONE });
      m.box('stone', { x, y: DECK - 8.4, z, w: 4.4, h: 0.6, d: WIDE + 1.7, rot: vrot, color: 0xb8a68a });
      occupyCircle(x, z, 8);
      if (i === count) break;
      // the arch between this pier and the next
      const seg = 12;
      const arch = (t) => DECK - 8 + Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)) * 5.6;
      for (let k = 0; k < seg; k++) {
        const t0 = k / seg, t1 = (k + 1) / seg;
        const s0 = s + 1.9 + t0 * (span - 3.8), s1 = s + 1.9 + t1 * (span - 3.8);
        const y0 = arch(t0), y1 = arch(t1), top = DECK - 1;
        const h = WIDE / 2 + 0.3;
        m.quad('brick', at(s0, h, y0), at(s1, h, y1), at(s1, h, top), at(s0, h, top), 0xa4634a, [[s0, y0], [s1, y1], [s1, top], [s0, top]]);
        m.quad('brick', at(s1, -h, y1), at(s0, -h, y0), at(s0, -h, top), at(s1, -h, top), 0xa4634a, [[s1, y1], [s0, y0], [s0, top], [s1, top]]);
        m.quad('stone', at(s0, -h, y0), at(s1, -h, y1), at(s1, h, y1), at(s0, h, y0), 0x8a7664);
      }
      for (const side of [-1, 1]) m.box('brick', { x: at(s + 1, side * (WIDE / 2 + 0.3))[0], y: DECK - 9, z: at(s + 1, side * (WIDE / 2 + 0.3))[2], w: 2, h: 8, d: 0.8, rot: vrot, color: 0xa4634a, top: false });
    }
    const deck = [], ends = 16;
    for (let i = 0; i <= ends; i++) deck.push(at((i / ends) * L, 0, DECK));
    m.ribbon('road', deck, WIDE + 1.4, 0x54483c, { thickness: 1.3, side: 'stone', sideColor: 0xb8a68a });
    for (const side of [-1, 1]) {
      m.ribbon('stone', deck.map((p, i) => at((i / ends) * L, side * (WIDE / 2 + 0.45), DECK + 1.15)), 0.6, 0xb8a68a, { thickness: 1.15 });
      for (const rail of [0.75, 2.25]) m.ribbon('iron', deck.map((p, i) => at((i / ends) * L, side * rail, DECK + 0.18)), 0.16, 0x9a948c, { thickness: 0.18 });
    }
    // tunnel mouth in the mountain side and a station hall at the far end
    const [tx, , tz] = at(-5);
    m.box('stone', { x: tx, y: 4, z: tz, w: 16, h: 28, d: 20, rot: vrot, color: STONE });
    m.box('void', { x: at(3.2)[0], y: DECK, z: at(3.2)[2], w: 0.6, h: 6.4, d: 6.4, rot: vrot, color: 0x0e0a08 });
    const [sx, , sz] = at(L - 14);
    for (const side of [-1, 1]) m.box('brick', { x: at(L - 14, side * 8)[0], y: 2, z: at(L - 14, side * 8)[2], w: 46, h: DECK + 5, d: 3, rot: vrot, color: 0x9a5640, floor: 5, bay: 4 });
    m.gable('tile', { x: sx, y: DECK + 7, z: sz, w: 46, d: 19, h: 8, rot: vrot, color: SLATE, wall: 'brick', wallColor: 0x9a5640 });
    occupyRect(sx, sz, 50, 24, vrot);

    // the train: engine, tender and coaches, timed to be on the viaduct as the camera arrives
    const line = new Path([at(0, 1.5, DECK + 0.2), at(L, 1.5, DECK + 0.2)]);
    const speed = 13;
    const [cx, cz] = polar(209.8, 748);
    const sAt = (cx - A[0]) * ux + (cz - A[1]) * uz;
    const head = sAt - speed * 40.2;
    movers.add('loco', line, { offset: head, speed, scale: 1.12 });
    for (let i = 1; i <= 7; i++) movers.add('coach', line, { offset: head - i * 11.2, speed, scale: 1.08, color: i === 1 ? 0x2c2a28 : i % 2 ? 0x8a3328 : 0x6e4a30 });
    const stack = (t) => { const s = (((head + speed * t + 4.2) % L) + L) % L; const p = line.at(s, {}); return [p.x, p.y + 5.9, p.z]; };
    smoke.trail('steam', stack, 1.35, 3.6);
    // a second, slower goods train going the other way
    const back = new Path([at(L, -1.5, DECK + 0.2), at(0, -1.5, DECK + 0.2)]);
    movers.add('loco', back, { offset: -250, speed: 8 });
    for (let i = 1; i <= 5; i++) movers.add('coach', back, { offset: -250 - i * 10.6, speed: 8, color: 0x4a3c30 });
    smoke.trail('steam', (t) => { const s = (((-246 + 8 * t) % L) + L) % L; const p = back.at(s, {}); return [p.x, p.y + 5.4, p.z]; }, 0.65, 1.6);
  }

  // kept clear for the highway's ramp down out of the city
  occupyLine([polar(229.5, 802), polar(233.5, 788), polar(237, 772), polar(240, 758)], 26);

  // ---------------------------------------------------------------- streets
  const main = route([[181, 598], [190, 590], [200, 570], [210, 582], [222, 614], [233, 640], [241, 668]]);
  road(ctx, main, 9, 0x76695c, { verge: 0x5e5246 });
  const back = route([[183, 490], [195, 482], [206, 470], [218, 488], [232, 570], [240, 620]]);
  road(ctx, back, 7, 0x6e6256);
  const south = route([[183, 855], [194, 838], [205, 815], [216, 870], [228, 905], [238, 900], [243, 870]]);
  road(ctx, south, 7, 0x746758);
  const bs = riverSAtBearing(224);
  const iron = bridge(ctx, bs, { width: 8, mat: 'iron', color: 0x5a3a30, rise: 3 });
  {
    // iron bowstring above the deck
    const r = riverAt(bs);
    for (const side of [-1, 1]) {
      let prev = null;
      for (let i = 0; i < iron.length; i += 3) {
        const t = i / (iron.length - 1);
        const lift = Math.sin(t * Math.PI) * 8 + 1;
        const p = [iron[i][0] + r.dx * side * 4.2, iron[i][1] + lift, iron[i][2] + r.dz * side * 4.2];
        const foot = [p[0], iron[i][1], p[2]];
        if (prev) m.beam('iron', prev, p, 0.55, 0x6a3a2c);
        m.beam('iron', foot, p, 0.28, 0x6a3a2c);
        prev = p;
      }
    }
  }
  movers.stream('cart', new Path(drape(main, 0)), 12, { ground: true, speed: 2.1, mode: 'pingpong', seed: 4 });
  movers.stream('cart', new Path(drape(south, 0)), 7, { ground: true, speed: 1.8, mode: 'pingpong', seed: 9 });

  // ---------------------------------------------------------------- the two great works
  // chimneys set to either side of the flight line, so the camera threads them
  for (const [deg, r, h] of [[190.2, 590, 52], [192.6, 662, 44], [196.8, 582, 60], [199.6, 656, 48], [204.5, 585, 55], [215.6, 598, 50], [220, 682, 46], [225.5, 618, 58], [187, 540, 47], [201, 520, 62], [194, 505, 40], [219, 545, 54], [228, 566, 44], [233, 470, 50], [214, 480, 42], [197, 860, 40], [225, 880, 46], [206.5, 940, 36]]) {
    const [x, z] = polar(deg, r);
    if (waterDistance(x, z) > 8) chimney(x, z, h);
  }
  for (const site of [SITES.factory, SITES.factory2]) {
    ground.blot(site.x, site.z, 130, 0x5c5046, 0.95);
    const base = tangent(site.deg);
    for (let row = -2; row <= 2; row++) {
      for (let col = -2; col <= 2; col++) {
        const f = frame(site.x, 0, site.z, base);
        const p = f(col * 44 + rng.range(-5, 5), 0, row * 31 + rng.range(-4, 4));
        const rot = base + (rng.chance(0.2) ? Math.PI / 2 : 0) + rng.range(-0.06, 0.06);
        if (rng.chance(0.62)) mill(p[0], p[2], rot, rng.range(24, 38), rng.range(12, 17), rng.int(3, 5));
        else shed(p[0], p[2], rot, rng.range(26, 36), rng.range(20, 27));
      }
    }
  }
  // warehouses along the water
  for (let s = riverSAtBearing(184); s < riverSAtBearing(237); s += 27) {
    const r = riverAt(s);
    for (const side of [-1, 1]) {
      const off = r.w / 2 + 13;
      const x = r.x - r.dz * side * off, z = r.z + r.dx * side * off;
      if (rng.chance(0.3) || weight(INDUSTRIAL, x, z) < 0.6) continue;
      mill(x, z, along(r.dx, r.dz), rng.range(18, 25), rng.range(10, 13), rng.int(2, 4));
    }
    // stone quay edge
    for (const side of [-1, 1]) {
      const off = r.w / 2 + 1.2;
      const x = r.x - r.dz * side * off, z = r.z + r.dx * side * off;
      if (weight(INDUSTRIAL, x, z) > 0.7) m.box('stone', { x, y: -4, z, w: 28, h: 5.6, d: 2.4, rot: along(r.dx, r.dz), color: STONE });
    }
  }

  // ---------------------------------------------------------------- terraced streets
  const terraceBlock = (deg, r, rows, length, smokes = 0.22) => {
    const [cx, cz] = polar(deg, r);
    const rot = tangent(deg) + rng.range(-0.15, 0.15);
    const f = frame(cx, 0, cz, rot);
    for (let i = 0; i < rows; i++) {
      const lz = (i - (rows - 1) / 2) * 15;
      const street = [f(-length / 2 - 4, 0, lz + 7.5), f(length / 2 + 4, 0, lz + 7.5)].map((p) => [p[0], p[2]]);
      if (street.every(([x, z]) => waterDistance(x, z) > 5)) ground.line(street, 4.2, 0x726659, 0.95);
      for (let lx = -length / 2; lx < length / 2; lx += 12.4) {
        const p = f(lx + 6, 0, lz);
        if (weight(INDUSTRIAL, p[0], p[2]) < 0.55 || !buildable(p[0], p[2], 12, 6.5, rot, { water: 5, gap: -0.3 })) continue;
        if (!flightClear(p[0], p[2], 7, heightAt(p[0], p[2]) + 12, 8)) continue;
        const color = rng.pick(BRICK);
        house(ctx, p[0], p[2], rot, { w: 12.4, d: 6.5, h: rng.range(5.4, 6.6), wall: 'brick', wallColor: color, roofColor: rng.pick(ROOFS), floor: 2.9, bay: 2.5, roofH: 3, over: 0.25, chimney: true, smoke: smokes });
        const c = frame(p[0], heightAt(p[0], p[2]) + 6, p[2], rot)(-3.4, 0, 0);
        m.box('brick', { x: c[0], y: c[1], z: c[2], w: 1.4, h: 4, d: 0.8, rot, color });
      }
    }
  };
  for (const [deg, r, rows, len] of [[222, 810, 6, 100], [189, 780, 4, 76], [200, 775, 3, 60], [216, 775, 3, 52], [199, 905, 4, 90], [231, 855, 3, 70], [187, 905, 3, 62], [186, 465, 3, 62], [224, 455, 4, 74], [237, 560, 3, 54], [216, 940, 3, 70], [193, 990, 3, 80], [229, 975, 3, 74], [204, 645, 1, 40], [234, 700, 2, 44]]) {
    terraceBlock(deg, r, rows, len);
  }
  // chapel with a stubby tower among the terraces
  for (const [deg, r] of [[194, 790], [227, 770]]) {
    const [x, z] = polar(deg, r);
    if (!buildable(x, z, 24, 12, tangent(deg), { water: 6 })) continue;
    house(ctx, x, z, tangent(deg), { w: 20, d: 11, h: 9, wall: 'stone', wallColor: 0xa8987e, roofColor: SLATE, floor: 7, bay: 4, roofH: 7 });
    const t = frame(x, 0, z, tangent(deg))(13, 0, 0);
    m.box('stone', { x: t[0], y: heightAt(t[0], t[2]), z: t[2], w: 6, h: 21, d: 6, rot: tangent(deg), color: 0xa8987e });
    m.hip('tile', { x: t[0], y: heightAt(t[0], t[2]) + 21, z: t[2], w: 6, d: 6, h: 9, rot: tangent(deg), color: SLATE });
  }

  // ---------------------------------------------------------------- gasworks
  for (const [dx0, dz0, r] of [[0, 0, 19], [-44, 20, 14], [10, -42, 12]]) {
    const x = SITES.gasworks.x + dx0, z = SITES.gasworks.z + dz0;
    if (!flightClear(x, z, r, heightAt(x, z) + 30)) continue;
    const y = heightAt(x, z);
    m.cylinder('iron', { x, y: y - 1, z, r: r - 1.5, h: r * rng.range(0.7, 1.15), seg: 28, color: 0x6a4436 });
    m.dome('iron', { x, y: y - 1 + r * 0.9, z, r: r - 1.5, h: 2.4, color: 0x6a4436 });
    const posts = 14;
    for (let i = 0; i < posts; i++) {
      const a = (i / posts) * Math.PI * 2, b = ((i + 1) / posts) * Math.PI * 2;
      const P = (ang, h) => [x + Math.cos(ang) * r, y + h, z + Math.sin(ang) * r];
      m.beam('iron', P(a, -1), P(a, r * 1.55), 0.55, IRON);
      for (const level of [0.55, 1.05, 1.55]) m.beam('iron', P(a, r * level), P(b, r * level), 0.35, IRON);
      m.beam('iron', P(a, r * 0.55), P(b, r * 1.05), 0.18, IRON);
    }
    occupyCircle(x, z, r + 3);
    ground.blot(x, z, r * 2.2, 0x4a4038, 0.9);
  }

  // ---------------------------------------------------------------- coal, cranes, water towers
  for (let i = 0; i < 46; i++) {
    const [x, z] = polar(rng.range(183, 238), rng.range(440, 960));
    if (weight(INDUSTRIAL, x, z) < 0.7 || !isFree(x, z, 9) || waterDistance(x, z) < 12) continue;
    const r = rng.range(4, 9);
    heap(m, x, heightAt(x, z), z, r, rng.pick([0x46413e, 0x524c48, 0x766050]), r > 6.5 ? 1.35 : 1);
    ground.blot(x, z, r * 2.0, 0x443a32, 0.55);
    occupyCircle(x, z, r + 1);
  }
  for (const deg of [188, 195.5, 214, 218.5, 232]) {
    const r = riverAt(riverSAtBearing(deg));
    const side = rng.sign();
    const x = r.x - r.dz * side * (r.w / 2 + 3), z = r.z + r.dx * side * (r.w / 2 + 3);
    const y = heightAt(x, z);
    if (!flightClear(x, z, 12, y + 24)) continue;
    m.box('iron', { x, y, z, w: 3, h: 4, d: 3, color: IRON });
    m.beam('iron', [x, y + 3, z], [x, y + 17, z], 1.1, 0x5a3428);
    m.beam('iron', [x, y + 4, z], [x + r.dz * side * 11, y + 21, z - r.dx * side * 11], 0.7, 0x5a3428);
    m.beam('iron', [x, y + 17, z], [x + r.dz * side * 11, y + 21, z - r.dx * side * 11], 0.2, IRON);
    m.beam('iron', [x + r.dz * side * 11, y + 21, z - r.dx * side * 11], [x + r.dz * side * 11, y + 6, z - r.dx * side * 11], 0.12, IRON);
  }
  for (const [deg, r] of [[206, 540], [229, 650], [192, 720]]) {
    const [x, z] = polar(deg, r);
    const y = heightAt(x, z);
    if (!isFree(x, z, 6) || !flightClear(x, z, 6, y + 22)) continue;
    for (const [a, b] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) m.beam('iron', [x + a, y, z + b], [x + a * 0.7, y + 15, z + b * 0.7], 0.5, IRON);
    m.cylinder('plain', { x, y: y + 15, z, r: 4, h: 5, color: 0x5a3c28 });
    m.cone('iron', { x, y: y + 20, z, r: 4.4, h: 2.2, color: IRON });
  }

  // ---------------------------------------------------------------- the river works
  const water = [];
  for (let s = riverSAtBearing(181); s <= riverSAtBearing(240); s += 12) { const r = riverAt(s); water.push([r.x, 0.12, r.z]); }
  const river = new Path(water);
  [[0.06, 7], [0.2, -6], [0.37, 8], [0.52, -8], [0.68, 6], [0.86, -5]].forEach(([k, lane], i) => {
    movers.add('barge', river, { offset: k * river.length, speed: 2 + (i % 3) * 0.6, mode: 'pingpong', bob: 0.05, lane, scale: 0.85 });
  });
  for (const [k, sp] of [[0.3, 3.4], [0.75, 2.9]]) {
    movers.add('barge', river, { offset: k * river.length, speed: sp, mode: 'pingpong', bob: 0.05, lane: 0, scale: 0.7, color: 0xffd0b0 });
    smoke.trail('steam', (t) => {
      let s = (k * river.length + sp * t) % (river.length * 2);
      if (s > river.length) s = river.length * 2 - s;
      const p = river.at(s, {});
      return [p.x, 4, p.z];
    }, 0.45, 0.9);
  }

  // ---------------------------------------------------------------- brick, smoke and sidings all the way to the rim
  const stacks = [];
  for (let i = 0; i < 400 && stacks.length < 26; i++) {
    const deg = rng.range(184, 236), r = rng.range(430, 1140);
    const [x, z] = polar(deg, r);
    if (weight(INDUSTRIAL, x, z) < 0.9 || waterDistance(x, z) < 14 || !isFree(x, z, 8)) continue;
    if (stacks.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 78)) continue;
    if (chimney(x, z, rng.range(34, 68) + (r > 940 ? 8 : 0), { r: rng.range(2.4, 3.4), density: 0.55, scale: r > 900 ? 1.15 : 0.9 })) stacks.push([x, z]);
  }
  for (let i = 0; i < 900; i++) {
    const deg = rng.range(183, 238), r = rng.range(430, 1165);
    const [x, z] = polar(deg, r);
    if (weight(INDUSTRIAL, x, z) < 0.7) continue;
    const rot = tangent(deg) + rng.pick([0, Math.PI / 2]) + rng.range(-0.08, 0.08);
    const roll = rng.next();
    if (roll < 0.22) mill(x, z, rot, rng.range(20, 34), rng.range(10, 15), rng.int(2, 4));
    else if (roll < 0.4) shed(x, z, rot, rng.range(20, 34), rng.range(16, 24));
    else terraceBlock(deg, r, rng.int(1, 2), rng.range(36, 62), 0.012);
  }
  // sidings fanned out by the rim
  for (let k = 0; k < 7; k++) {
    const pts = route([[190, 1092 + k * 7], [200, 1100 + k * 7.5], [209, 1088 + k * 6]], 8).filter(([x, z]) => isFree(x, z) && Math.hypot(x, z) < 1176);
    if (pts.length > 3) ground.line(pts, 2.2, 0x1c1816, 0.95);
  }

  workLife(ctx, { streets: [[main, 110, 7], [back, 60, 5], [south, 40, 5]] });

  // ---------------------------------------------------------------- an airship, and pigeons
  const loop = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const [x, z] = polar(212 + Math.cos(a) * 17, 430 + Math.sin(a) * 90);
    loop.push([x, 118 + Math.sin(a * 2) * 5, z]);
  }
  const orbit = new Path(curve(loop, 96, true), { closed: true });
  movers.add('airship', orbit, { offset: orbit.length * 0.18, speed: 6.5 });
  const [p1, p2] = polar(193, 700);
  birds.flock(p1, 70, p2, { radius: 30, speed: 0.33, count: 30, spread: 11, size: 0.75 });
  const [q1, q2] = polar(222, 520);
  birds.flock(q1, 84, q2, { radius: 42, speed: -0.24, count: 18, spread: 13, size: 0.8, phase: 3 });
}
