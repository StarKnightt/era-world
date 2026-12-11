// Medieval: a walled town stacked up its hill around a keep, patchwork fields, windmills turning on the
// ridges, a stone bridge, and the ruins of the age before at the border.
import * as THREE from 'three/webgpu';
import { SITES, MEDIEVAL, occupyCircle, occupyLine, occupyRect } from '../world/layout.js';
import { Mesher } from '../arch/mesher.js';
import { Path } from '../life/movers.js';
import { OAK, POPLAR, BUSH } from '../world/trees.js';
import { fbm2 } from '../core/math.js';
import {
  polar, heightAt, waterDistance, isFree, flightClear, frame, riverAt, riverSAtBearing, route, drape, road, house,
  buildable, weight, tangent, outward, along, bridge, patchwork, DEG,
} from './common.js';
import { keep, fair, clearFair, riders, townLife, banner as pennon } from './medieval-detail.js';
import { villageLife } from './medieval-yards.js';

const WALL = 0xb7a68c, WALLD = 0x9c8c74, ROOFS = [0x9c4a30, 0x8a4230, 0xa85a36, 0x7c4a3c, 0x5f5d66, 0xb0663c];

/** Windmill sails: a rotor that turns about its local z. */
export function windmillRotor(ctx, x, y, z, yaw, { radius = 13, speed = 0.55, phase = 0 } = {}) {
  const rm = new Mesher('sails');
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2;
    const dx = Math.cos(a), dy = Math.sin(a), px = -dy, py = dx;
    const at = (r, s, lift = 0) => [dx * r + px * s, dy * r + py * s, lift];
    rm.beam('plain', at(0, 0), at(radius, 0), 0.38, 0x4a3420);
    rm.quad('plain', at(radius * 0.22, 0.25, -0.06), at(radius * 0.98, 0.25, -0.06), at(radius * 0.98, 2.7, 0.2), at(radius * 0.22, 2.7, 0.2), 0xeadfc4);
    for (let r = radius * 0.22; r <= radius; r += radius * 0.13) rm.beam('plain', at(r, 0, 0.1), at(r, 2.75, 0.26), 0.12, 0x5a4228);
    rm.beam('plain', at(radius * 0.22, 2.75, 0.26), at(radius * 0.98, 2.75, 0.26), 0.14, 0x5a4228);
  }
  rm.beam('plain', [0, 0, -1.6], [0, 0, 0.6], 1.1, 0x3c2a1a);
  const mount = new THREE.Group();
  mount.position.set(x, y, z);
  mount.rotation.y = yaw;
  const rotor = rm.build(ctx.materials, mount);
  rotor.userData.mount = mount;
  ctx.movers.rotor(rotor, speed, phase);
}

export function buildMedieval(ctx) {
  const { m, rng, ground, smoke, movers, trees, birds } = ctx;
  const town = SITES.town;
  const top = heightAt(town.x, town.z);
  const gateAngle = Math.atan2(town.z, town.x) + 0.25;           // faces out toward the river
  const around = (a, r) => [town.x + Math.cos(a) * r, town.z + Math.sin(a) * r];

  const banner = (x, y, z, color) => pennon(m, x, y, z, color);
  clearFair(town);
  ctx.houses = [];

  const tower = (x, z, r, h, { roof = true, roofColor = 0x8e4a32, merlons = false, flag = false } = {}) => {
    const g = heightAt(x, z);
    m.cylinder('stone', { x, y: g - 3, z, r: r * 1.12, r2: r, h: 6, seg: 16, color: WALLD, cap: false });
    m.cylinder('stone', { x, y: g + 3, z, r, h: h - 3, seg: 16, color: WALL });
    m.cylinder('stone', { x, y: g + h, z, r: r + 0.55, h: 1.5, seg: 16, color: WALL });
    // arrow slits
    for (let k = 0; k < 5; k++) {
      const a = k * 2.2 + x;
      m.box('void', { x: x + Math.cos(a) * r, y: g + h * (0.35 + (k % 3) * 0.2), z: z + Math.sin(a) * r, w: 0.5, h: 1.7, d: 0.5, rot: -a, color: 0x151009 });
    }
    if (roof) {
      m.cone('tile', { x, y: g + h + 1.5, z, r: r + 1.1, h: r * 2.1, seg: 18, color: roofColor });
      if (flag) banner(x, g + h + 1.5 + r * 2.0, z, 0xb23a2a);
    } else if (merlons) {
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        m.box('stone', { x: x + Math.cos(a) * (r + 0.2), y: g + h + 1.5, z: z + Math.sin(a) * (r + 0.2), w: 1.3, h: 1.1, d: 0.8, rot: -a + Math.PI / 2, color: WALL });
      }
    }
    occupyCircle(x, z, r + 2);
  };

  const wallRun = (ax, az, bx, bz, height, thick = 2.6) => {
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(len / 7));
    const rot = along(bx - ax, bz - az);
    for (let i = 0; i < n; i++) {
      const x = ax + (bx - ax) * (i + 0.5) / n, z = az + (bz - az) * (i + 0.5) / n;
      const g0 = heightAt(ax + (bx - ax) * i / n, az + (bz - az) * i / n);
      const g1 = heightAt(ax + (bx - ax) * (i + 1) / n, az + (bz - az) * (i + 1) / n);
      const hi = Math.max(g0, g1) + height, lo = Math.min(g0, g1) - 3;
      m.box('stone', { x, y: lo, z, w: len / n + 0.35, h: hi - lo, d: thick, rot, color: WALL });
      m.box('ashlar', { x, y: lo, z, w: len / n + 0.4, h: Math.min(g0, g1) + 1.9 - lo, d: thick + 1.1, rot, color: WALLD, taper: 0.9 });
      m.box('ashlar', { x, y: hi - 0.45, z, w: len / n + 0.4, h: 0.45, d: thick + 0.5, rot, color: 0xcbbb9e, v0: 8 });
      for (const face of [-1, 1]) {
        const s = frame(x, hi - height * 0.5, z, rot)(0, 0, face * (thick / 2 + 0.04));
        m.box('void', { x: s[0], y: s[1], z: s[2], w: 0.32, h: 1.7, d: 0.12, rot, color: 0x120c08 });
      }
      const f = frame(x, hi, z, rot);
      for (let k = -1; k <= 1; k++) {
        const p = f(k * (len / n) / 3, 0, thick / 2 - 0.3);
        m.box('stone', { x: p[0], y: p[1], z: p[2], w: len / n / 5, h: 1.15, d: 0.55, rot, color: WALL });
      }
    }
    occupyLine([[ax, az], [bx, bz]], thick + 5);
  };

  // ---------------------------------------------------------------- the walls
  const N = 15;
  const outer = [];
  for (let i = 0; i < N; i++) {
    const a = gateAngle + (i + 0.5) * (Math.PI * 2 / N);
    outer.push(around(a, 92 + fbm2(Math.cos(a) * 2, Math.sin(a) * 2, 2, 5) * 9));
  }
  for (let i = 0; i < N; i++) {
    const [ax, az] = outer[i], [bx, bz] = outer[(i + 1) % N];
    if (i !== N - 1) wallRun(ax, az, bx, bz, 9);
  }
  outer.forEach(([x, z], i) => {
    const gate = i === 0 || i === N - 1;
    const h = gate ? 20 : rng.range(13.5, 17);
    if (!flightClear(x, z, 6, heightAt(x, z) + h + 10)) tower(x, z, 4.6, 11, { roof: false, merlons: true });
    else tower(x, z, gate ? 5.6 : 4.3, h, { roofColor: i % 4 === 2 ? 0x56565f : 0x92482f, flag: gate || i % 5 === 0 });
  });
  {
    // the gatehouse between the two gate towers
    const [ax, az] = outer[N - 1], [bx, bz] = outer[0];
    const x = (ax + bx) / 2, z = (az + bz) / 2, rot = along(bx - ax, bz - az);
    const g = heightAt(x, z);
    const len = Math.hypot(bx - ax, bz - az);
    m.box('stone', { x, y: g - 3, z, w: len - 8, h: 16, d: 5.5, rot, color: WALL });
    m.hip('tile', { x, y: g + 13, z, w: len - 8, d: 6, h: 5, rot, color: 0x8e4a32 });
    for (const side of [-1, 1]) {
      const f = frame(x, g, z, rot);
      const p = f(0, 0, side * 2.6);
      m.box('void', { x: p[0], y: p[1], z: p[2], w: 5, h: 6.4, d: 0.5, rot, color: 0x140e08 });
    }
    occupyRect(x, z, len, 9, rot);
  }
  const inner = [];
  for (let i = 0; i < 8; i++) inner.push(around(gateAngle + 0.4 + i * (Math.PI / 4), 36 + (i % 2) * 4));
  for (let i = 0; i < 8; i++) {
    const [ax, az] = inner[i], [bx, bz] = inner[(i + 1) % 8];
    if (i !== 7) wallRun(ax, az, bx, bz, 11, 3);
  }
  inner.forEach(([x, z], i) => {
    const h = 16 + (i % 3) * 2;
    if (flightClear(x, z, 5, heightAt(x, z) + h + 9)) tower(x, z, 3.8, h, { roofColor: 0x55555e, flag: i % 3 === 0 });
    else tower(x, z, 4, 12, { roof: false, merlons: true });
  });

  // ---------------------------------------------------------------- the keep
  {
    const rot = gateAngle * -1 + 0.2;
    const [x, z] = around(gateAngle + Math.PI, 6);
    keep(ctx, { x, z, rot, gate: around(gateAngle, 100) });
    occupyRect(x, z, 28, 25, rot);
    // great hall beside it
    const [hx, hz] = around(gateAngle + 2.2, 24);
    house(ctx, hx, hz, -gateAngle - 2.2 + Math.PI / 2, { w: 22, d: 10, h: 9, wall: 'stone', wallColor: WALL, roofColor: 0x8e4a32, floor: 4, bay: 4, roofH: 7 });
  }

  townLife(ctx, { around, outer });
  fair(ctx, town);

  // ---------------------------------------------------------------- the church
  {
    const a = Math.atan2(-town.z, -town.x) + 0.35;             // on the far side from the flight line
    const [x, z] = around(a, 62);
    const rot = -a + Math.PI / 2;
    const g = heightAt(x, z);
    house(ctx, x, z, rot, { w: 30, d: 13, h: 13, wall: 'stone', wallColor: 0xc9b99c, roofColor: 0x585a66, floor: 11, bay: 4.4, roofH: 10, over: 0.3 });
    const f = frame(x, g, z, rot);
    const t = f(-19, 0, 0);
    m.box('stone', { x: t[0], y: g - 3, z: t[2], w: 8.5, h: 31, d: 8.5, rot, color: 0xc9b99c });
    for (let side = 0; side < 4; side++) {
      const fs = frame(t[0], g, t[2], rot + side * Math.PI / 2);
      const p = fs(0, 21, 4.35);
      m.box('void', { x: p[0], y: p[1], z: p[2], w: 2.6, h: 4.6, d: 0.3, rot: rot + side * Math.PI / 2, color: 0x1a120a });
    }
    m.box('stone', { x: t[0], y: g + 28, z: t[2], w: 9.6, h: 1.2, d: 9.6, rot, color: 0xd6c8ac });
    m.hip('tile', { x: t[0], y: g + 29.2, z: t[2], w: 8, d: 8, h: 23, rot, color: 0x55616a, over: 0.3 });
    m.beam('gold', [t[0], g + 52, t[2]], [t[0], g + 56, t[2]], 0.3, 0xf0c860);
    for (const [dx, dz] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) {
      const p = frame(t[0], g, t[2], rot)(dx, 0, dz);
      m.hip('tile', { x: p[0], y: g + 29.2, z: p[2], w: 1.6, d: 1.6, h: 6, rot, color: 0x55616a, over: 0.1 });
    }
  }

  // ---------------------------------------------------------------- houses, street by street
  const market = gateAngle + 0.05;
  road(ctx, Array.from({ length: 12 }, (_, i) => around(market + Math.sin(i * 0.7) * 0.07, 40 + i * 5.2)), 6, 0xa89a82, { occupy: true });
  for (const [mx, mz] of [around(market + 0.16, 58)]) {
    ground.blot(mx, mz, 17, 0xb4a488, 1);
    occupyCircle(mx, mz, 12);
    for (let i = 0; i < 12; i++) {
      const x = mx + rng.range(-9, 9), z = mz + rng.range(-9, 9), y = heightAt(x, z);
      const rot = rng.range(0, 3);
      const f = frame(x, y, z, rot);
      const col = rng.pick([0xc2452e, 0xe6c35a, 0x3f6a86, 0xeee2c6, 0x5b7a3a]);
      m.quad('plain', f(-1.7, 2.1, 1.3), f(1.7, 2.1, 1.3), f(1.7, 2.9, -0.2), f(-1.7, 2.9, -0.2), col);
      m.box('plain', { x, y, z, w: 2.8, h: 1, d: 1.2, rot, color: 0x7a5a36 });
    }
    for (let i = 0; i < 60; i++) movers.stand('person', mx + rng.range(-11, 11), mz + rng.range(-11, 11), { wander: rng.range(0.3, 2), color: rng.pick([0x8a3a2a, 0x3a4a6a, 0x6a5a3a, 0xcabb98, 0x4a6a3a]) });
  }
  ground.blot(town.x, town.z, 118, 0x9c8a6a, 0.9);
  for (const [radius, deep] of [[48, 7], [59, 7], [70, 7.5], [80.5, 6.5]]) {
    let a = rng.range(0, 1);
    const end = a + Math.PI * 2;
    ground.line(Array.from({ length: 60 }, (_, i) => around((i / 59) * Math.PI * 2, radius + 5.2)), 3, 0xb0a086, 0.9);
    while (a < end) {
      const w = rng.range(6.2, 10.5);
      const step = (w + rng.range(0.4, 1.8)) / radius;
      const [x, z] = around(a + step / 2, radius + rng.range(-1.2, 1.2));
      const rot = along(-Math.sin(a + step / 2), Math.cos(a + step / 2)) + rng.range(-0.1, 0.1);
      a += step;
      const d = deep * rng.range(0.85, 1.1);
      const h = rng.range(4.6, 8.4);
      if (!buildable(x, z, w, d, rot, { rise: 9, gap: -0.6 })) continue;
      if (!flightClear(x, z, w / 2, heightAt(x, z) + h + 5, 10)) continue;
      const timber = rng.chance(0.6);
      house(ctx, x, z, rot, {
        w, d, h, wall: timber ? 'timber' : 'plaster',
        wallColor: timber ? rng.pick([0xe4d6b6, 0xd8c49c, 0xf0e6cc, 0xcfa980]) : rng.pick([0xcdbc9a, 0xc2a888, 0xdccba8, 0xb89c80]),
        roofColor: rng.pick(ROOFS), roofH: d * rng.range(0.55, 0.75), floor: 2.6, bay: 2.1, chimney: rng.chance(0.7), smoke: 0.3,
      });
    }
  }
  for (let i = 0; i < 60; i++) {
    const [x, z] = around(rng.range(0, 6.3), rng.range(42, 90));
    if (isFree(x, z, 1.5)) trees.add(rng.chance(0.3) ? POPLAR : OAK, x, z, { scale: rng.range(0.4, 0.65) });
  }

  // ---------------------------------------------------------------- bridge and roads
  const bs = riverSAtBearing(146);
  const deck = bridge(ctx, bs, { width: 7.5, color: WALL, rise: 3.5 });
  // a company of knights crossing, with flags along the parapets
  const half = (side) => deck.map((p, i) => {
    const a = deck[Math.max(0, i - 1)], b = deck[Math.min(deck.length - 1, i + 1)];
    const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1;
    return [p[0] - (dz / l) * side * 1.8, p[1] + 0.05, p[2] + (dx / l) * side * 1.8];
  });
  const crossing = new Path([...half(1), ...half(-1).reverse()], { closed: true });
  riders(ctx, crossing, 8, { speed: 1.5, mode: 'loop', y: 'path', start: 4, seed: 3 });
  for (let i = 3; i < deck.length - 2; i += 6) {
    const dx = deck[i + 1][0] - deck[i - 1][0], dz = deck[i + 1][2] - deck[i - 1][2], l = Math.hypot(dx, dz);
    for (const side of [-1, 1]) pennon(m, deck[i][0] - (dz / l) * side * 3.6, deck[i][1] + 0.9, deck[i][2] + (dx / l) * side * 3.6, side > 0 ? 0xc02a1e : 0x1e4a9c, 0.75);
  }
  const gate = around(gateAngle, 100);
  const nearEnd = Math.hypot(deck[0][0] - town.x, deck[0][2] - town.z) < Math.hypot(deck.at(-1)[0] - town.x, deck.at(-1)[2] - town.z) ? deck[0] : deck.at(-1);
  const farEnd = nearEnd === deck[0] ? deck.at(-1) : deck[0];
  const toGate = [gate, [(gate[0] + nearEnd[0]) / 2 + 14, (gate[1] + nearEnd[2]) / 2], [nearEnd[0], nearEnd[2]]];
  road(ctx, toGate, 6, 0xb09a78);
  const south = [[farEnd[0], farEnd[2]], polar(142, 900), polar(133, 945), polar(124, 900), polar(120, 830)];
  road(ctx, south, 5, 0xb09a78);
  const west = [gate, polar(161, 735), polar(167, 800), polar(175, 850), polar(183, 855)];
  road(ctx, west, 5, 0xac9876);
  for (const [pts, n] of [[toGate, 3], [south, 5], [west, 4]]) {
    const path = new Path(drape(pts.map((p) => p), 0));
    movers.stream('cart', path, n, { ground: true, speed: 1.6, mode: 'pingpong', seed: n });
  }
  // houses outside the walls, along the roads
  for (const pts of [toGate, south, west]) {
    for (let i = 0; i < pts.length - 1; i++) {
      for (let t = 0.12; t < 1; t += 0.16) {
        const x0 = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, z0 = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t;
        const dx = pts[i + 1][0] - pts[i][0], dz = pts[i + 1][1] - pts[i][1], l = Math.hypot(dx, dz);
        const side = rng.sign();
        const x = x0 - (dz / l) * side * 10, z = z0 + (dx / l) * side * 10;
        const w = rng.range(7, 10), rot = along(dx, dz);
        if (weight(MEDIEVAL, x, z) < 0.6 || !rng.chance(0.6) || !buildable(x, z, w, 6, rot, { water: 7 })) continue;
        if (!flightClear(x, z, 6, heightAt(x, z) + 10)) continue;
        house(ctx, x, z, rot, { w, d: 6, h: rng.range(3.6, 5), wall: 'timber', wallColor: 0xe4d6b6, roofMat: rng.chance(0.5) ? 'thatch' : 'tile', roofColor: rng.chance(0.5) ? 0xb09050 : rng.pick(ROOFS), roofH: 4, chimney: true, smoke: 0.5 });
      }
    }
  }

  // ---------------------------------------------------------------- windmills
  const mills = [[134, 915], [137.5, 955], [130.5, 878], [166, 900], [169.5, 940]];
  mills.forEach(([deg, r], i) => {
    const [x, z] = polar(deg, r);
    const g = heightAt(x, z);
    const h = 15.5;
    if (!flightClear(x, z, 15, g + h + 15)) return;
    m.cylinder('stone', { x, y: g - 1.5, z, r: 5.4, h: 3, color: WALLD, cap: false });
    m.cylinder('plaster', { x, y: g + 1.5, z, r: 4.9, r2: 3.5, h: h - 1.5, color: 0xf2e8d2, floor: 5, bay: 5.5, cap: false });
    m.cylinder('plain', { x, y: g + h, z, r: 3.9, h: 1.2, color: 0x4a3420 });
    m.cone('tile', { x, y: g + h + 1.2, z, r: 4.3, h: 4.6, color: 0x6a4a3a });
    const [tx, tz] = polar(deg - 7, r - 190);                  // sails turn toward the flight
    const yaw = Math.atan2(tx - x, tz - z);
    windmillRotor(ctx, x + Math.sin(yaw) * 4.9, g + h - 0.6, z + Math.cos(yaw) * 4.9, yaw, { radius: 13.5, speed: 0.55 + (i % 3) * 0.1, phase: i * 0.9 });
    occupyCircle(x, z, 15);
    ground.blot(x, z, 20, 0xb09c70, 0.9);
  });

  // ---------------------------------------------------------------- farms
  for (let i = 0; i < 26; i++) {
    const [x, z] = polar(rng.range(124, 176), rng.range(440, 1130));
    const rot = rng.range(0, 3.14);
    if (weight(MEDIEVAL, x, z) < 0.8 || !buildable(x, z, 30, 26, rot, { water: 14 }) || !flightClear(x, z, 16, heightAt(x, z) + 10)) continue;
    ground.blot(x, z, 22, 0xa89066, 0.95);
    const f = frame(x, 0, z, rot);
    house(ctx, x, z, rot, { w: 11, d: 6.5, h: 4.4, wall: 'timber', wallColor: 0xe6d8b8, roofMat: 'thatch', roofColor: 0xb59652, roofH: 4.2, chimney: true, smoke: 0.7 });
    const b = f(2, 0, 13);
    if (buildable(b[0], b[2], 13, 7, rot + Math.PI / 2, { water: 5 })) house(ctx, b[0], b[2], rot + Math.PI / 2, { w: 13, d: 7, h: 4, wall: 'plaster', wallColor: 0x8a6a46, roofColor: rng.pick(ROOFS), roofH: 4, bay: 5 });
    for (let k = 0; k < 4; k++) {
      const p = f(-12 + rng.range(-3, 3), 0, rng.range(-8, 8));
      const y = heightAt(p[0], p[2]);
      m.dome('thatch', { x: p[0], y: y - 0.2, z: p[2], r: rng.range(1.7, 2.5), h: rng.range(2.2, 3.4), color: 0xd0ac52 });
    }
    occupyRect(x, z, 34, 30, rot);
    for (let k = 0; k < 5; k++) movers.stand('person', x + rng.range(-14, 14), z + rng.range(-14, 14), { wander: 2, color: 0x7a5a3a });
  }
  // flocks of sheep
  for (let fl = 0; fl < 7; fl++) {
    const [x, z] = polar(rng.range(126, 174), rng.range(480, 1100));
    if (waterDistance(x, z) < 20 || !isFree(x, z, 12)) continue;
    ground.blot(x, z, 24, 0x7c8c3c, 0.9);
    occupyCircle(x, z, 16);
    for (let i = 0; i < 24; i++) movers.stand('sheep', x + rng.range(-14, 14), z + rng.range(-14, 14), { heading: rng.range(0, 6.3), wander: rng.range(0, 1.5), scale: 1.15 });
  }

  // ---------------------------------------------------------------- villages round their spires, out in the fields
  for (const [deg, r, n] of [[131, 1065, 22], [146.5, 1020, 28], [160, 1085, 24], [172, 760, 18], [137, 545, 16], [166, 520, 14], [154, 905, 20]]) {
    const [cx, cz] = polar(deg, r);
    ground.blot(cx, cz, 58, 0xb7a27a, 0.95);
    const g = heightAt(cx, cz);
    const face = tangent(deg) + rng.range(-0.4, 0.4);
    if (buildable(cx, cz, 20, 10, face, { water: 8 }) && flightClear(cx, cz, 16, g + 46)) {
      house(ctx, cx, cz, face, { w: 18, d: 9, h: 9, wall: 'stone', wallColor: 0xd2c4a6, roofColor: 0x9c4630, floor: 7, bay: 4, roofH: 7 });
      const t = frame(cx, 0, cz, face)(-12, 0, 0);
      m.box('stone', { x: t[0], y: g - 2, z: t[2], w: 6, h: 24, d: 6, rot: face, color: 0xd2c4a6 });
      m.hip('tile', { x: t[0], y: g + 22, z: t[2], w: 6, d: 6, h: 17, rot: face, color: 0x4f5660, over: 0.25 });
    }
    for (let i = 0; i < n * 3; i++) {
      const a = rng.range(0, 6.28), d = 13 + Math.sqrt(rng.next()) * 40;
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      const w = rng.range(7, 11), rot = face + rng.pick([0, Math.PI / 2]) + rng.range(-0.2, 0.2);
      if (weight(MEDIEVAL, x, z) < 0.6 || !buildable(x, z, w, 6.5, rot, { water: 7 }) || !flightClear(x, z, 6, heightAt(x, z) + 12)) continue;
      const thatch = rng.chance(0.2);
      house(ctx, x, z, rot, { w, d: 6.5, h: rng.range(3.8, 6), wall: 'timber', wallColor: rng.pick([0xecdfc0, 0xd8c49c, 0xf2e8d0]), roofMat: thatch ? 'thatch' : 'tile', roofColor: thatch ? 0xc4a052 : rng.pick([0xb04c2e, 0x9c4228, 0xc05c34]), roofH: 4.6, chimney: true, smoke: 0.05 });
    }
  }

  villageLife(ctx, { houses: ctx.houses, town });
  ctx.houses = null;

  // ---------------------------------------------------------------- fields and hedgerows
  patchwork(ctx, MEDIEVAL, {
    deg0: 121, deg1: 180, r0: 380, r1: 1180, size: 52, edge: 0x2f4416,
    pick: (x, z, r) => {
      if (Math.hypot(x - town.x, z - town.z) < 128) return null;
      if (r.chance(0.06)) return null;
      return r.pick([
        { base: 0x6e9a26, row: 0x8cb232, spacing: 3.2 },
        { base: 0xe6c63a, row: 0xc8a82a, spacing: 2.8 },
        { base: 0x93582e, row: 0x744222, spacing: 3.4 },
        { base: 0xb4c04a, row: 0x93a234, spacing: 4 },
        { base: 0x3f6a1c, row: 0x5c8826, spacing: 3 },
        { base: 0xefd37c, row: 0xd2b052, spacing: 2.4 },
      ]);
    },
    hedge: { chance: 0.6, spacing: 6, s0: 0.4, s1: 0.75, type: (r) => (r.chance(0.6) ? BUSH : r.chance(0.5) ? OAK : POPLAR) },
  });
  // orchards
  for (let o = 0; o < 6; o++) {
    const [x, z] = polar(rng.range(128, 172), rng.range(500, 1050));
    const rot = rng.range(0, 3);
    if (!buildable(x, z, 36, 28, rot, { water: 10 })) continue;
    const f = frame(x, 0, z, rot);
    for (let i = -3; i <= 3; i++) for (let j = -2; j <= 2; j++) { const p = f(i * 5.4, 0, j * 5.4); trees.add(OAK, p[0], p[2], { scale: 0.42, tint: 0xfff4c0 }); }
    occupyRect(x, z, 36, 28, rot);
  }

  // ---------------------------------------------------------------- ruins of the age before
  // roofless temples: a stepped floor, two colonnades with gaps, a few lintels still up, drums in the grass
  for (const [deg, r, bays, turn] of [[121.5, 700, 8, 0.25], [124.5, 596, 5, -0.5], [118.5, 770, 6, 0.9]]) {
    const [x, z] = polar(deg, r);
    const rot = tangent(deg) + turn;
    const y = heightAt(x, z);
    const long = bays * 5.2;
    if (waterDistance(x, z) < long / 2 + 4 || !flightClear(x, z, long / 2 + 3, y + 14)) continue;
    for (let k = 0; k < 3; k++) m.box('sandstone', { x, y: y - 1.6 + k * 0.8, z, w: long + 9 - k * 2.2, h: 0.85, d: 20 - k * 2.2, rot, color: 0xc4ac86 });
    const f = frame(x, y + 0.8, z, rot);
    for (const side of [-5.6, 5.6]) {
      let before = 0;
      for (let i = 0; i <= bays; i++) {
        const whole = rng.chance(0.55);
        const tall = whole ? 9 : rng.range(1.2, 6.5);
        const p = f(i * 5.2 - long / 2, 0, side);
        m.cylinder('sandstone', { x: p[0], y: p[1], z: p[2], r: 1.05, r2: 0.86, h: tall, seg: 12, color: rng.pick([0xd6c29c, 0xcbb590, 0xddcba6]) });
        if (whole) m.box('sandstone', { x: p[0], y: p[1] + tall, z: p[2], w: 2.5, h: 0.7, d: 2.5, rot, color: 0xd9c6a0 });
        if (whole && before === 9) {
          const q = f((i - 0.5) * 5.2 - long / 2, 0, side);
          m.box('sandstone', { x: q[0], y: q[1] + 9.7, z: q[2], w: 7.4, h: 1.2, d: 1.9, rot, color: 0xcfba94 });
        }
        before = tall;
      }
    }
    for (let i = 0; i < 9; i++) {
      const a = f(rng.range(-long * 0.7, long * 0.7), 0, rng.sign() * rng.range(10, 16));
      const turnBy = rng.range(0, 3.14), len = rng.range(1.5, 4.5);
      const gy = heightAt(a[0], a[2]) + 0.7;
      m.beam('sandstone', [a[0], gy, a[2]], [a[0] + Math.cos(turnBy) * len, gy, a[2] + Math.sin(turnBy) * len], 1.5, 0xc2aa84);
    }
    for (let i = 0; i < 14; i++) {
      const p = f(rng.range(-long * 0.6, long * 0.6), 0, rng.sign() * rng.range(8.5, 13));
      trees.add(BUSH, p[0], p[2], { scale: rng.range(0.5, 1.1) });
    }
    occupyCircle(x, z, long / 2 + 6);
    ground.blot(x, z, long * 0.8, 0xb59a6c, 0.8);
  }

  // ---------------------------------------------------------------- rowing boats and birds
  const a = riverSAtBearing(122), b = riverSAtBearing(176);
  const water = [];
  for (let s = a; s <= b; s += 12) { const r = riverAt(s); water.push([r.x, 0.12, r.z]); }
  const river = new Path(water);
  movers.add('canoe', river, { offset: river.length * 0.3, speed: 2.4, mode: 'pingpong', bob: 0.06, lane: 5 });
  movers.add('barge', river, { offset: river.length * 0.62, speed: 1.8, mode: 'pingpong', bob: 0.05, lane: -5, scale: 0.6 });
  movers.add('felucca', river, { offset: river.length * 0.85, speed: 3, mode: 'pingpong', bob: 0.08, lift: -0.3, lane: 3, scale: 0.8 });
  const [c1, c2] = polar(151, 585);
  birds.flock(c1, top + 52, c2, { radius: 34, speed: 0.28, count: 34, spread: 15, size: 0.9 });
  const [d1, d2] = polar(131, 850);
  birds.flock(d1, 62, d2, { radius: 50, speed: -0.2, count: 22, spread: 12, color: 0xe9e4da, size: 0.9, phase: 2 });
}
