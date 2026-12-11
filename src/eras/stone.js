// Stone age: a wild braided river, cave mouths in a bluff, a camp with its smoke, mammoths far out on the
// grass, a handful of hunters, and a ring of standing stones where the next age begins.
import * as THREE from 'three/webgpu';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { noise2 } from '../core/math.js';
import { SITES, STONE, occupyCircle } from '../world/layout.js';
import { Path } from '../life/movers.js';
import { OAK, PINE, BUSH } from '../world/trees.js';
import { buildStoneCamp, clearStoneSites } from './stone-camp.js';
import { polar, heightAt, waterDistance, isFree, flightClear, frame, riverAt, riverSAtBearing, route, drape, weight, along, DEG } from './common.js';

/** A handful of lumpy rock shapes, reused everywhere. */
export function rockShapes(rng, detail = 2) {
  return Array.from({ length: 6 }, (_, shape) => {
    const ico = new THREE.IcosahedronGeometry(1, detail);
    ico.deleteAttribute('uv');
    ico.deleteAttribute('normal');
    const g = mergeVertices(ico);
    const p = g.attributes.position;
    // a few random flat cuts give broken faces and hard edges, noise gives the weathering
    const cuts = Array.from({ length: 6 }, () => ({ n: new THREE.Vector3(rng.range(-1, 1), rng.range(-0.6, 1), rng.range(-1, 1)).normalize(), d: rng.range(0.55, 0.85) }));
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      v.multiplyScalar(1.08 + noise2(v.x * 2.1 + shape * 9, v.y * 2.1 + v.z * 1.7, 3) * 0.28 + noise2(v.x * 4.7, v.z * 4.7 + v.y * 3.9, shape + 4) * 0.1);
      for (const c of cuts) { const over = v.dot(c.n) - c.d; if (over > 0) v.addScaledVector(c.n, -over * 0.92); }
      p.setXYZ(i, v.x, v.y, v.z);
    }
    const flat = g.toNonIndexed();
    flat.computeVertexNormals();
    g.computeVertexNormals();
    // halfway between faceted and smooth
    const smoothN = g.toNonIndexed().attributes.normal;
    const n = flat.attributes.normal;
    for (let i = 0; i < n.count; i++) {
      v.fromBufferAttribute(n, i).lerp(new THREE.Vector3().fromBufferAttribute(smoothN, i), 0.45).normalize();
      n.setXYZ(i, v.x, v.y, v.z);
    }
    return flat;
  });
}

export function buildStone(ctx) {
  const { m, rng, ground, smoke, movers, trees, birds } = ctx;
  clearStoneSites();
  const rocks = rockShapes(rng);
  const mat = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const boulder = (x, y, z, r, color = 0x8c7f70, flat = 0.75) => {
    q.setFromEuler(e.set(rng.range(-0.4, 0.4), rng.range(0, 6.3), rng.range(-0.4, 0.4)));
    mat.compose(p.set(x, y - r * 0.28, z), q, s.set(r * rng.range(0.8, 1.35), r * flat * rng.range(0.8, 1.2), r * rng.range(0.8, 1.2)));
    m.geometry('rock', rng.pick(rocks), mat, color);
  };

  // ---- the caves
  const cave = SITES.cave;
  const ox = Math.sin(cave.deg * DEG), oz = -Math.cos(cave.deg * DEG);
  const tx = -oz, tz = ox;
  const spot = (a, o) => [cave.x + tx * a + ox * o, cave.z + tz * a + oz * o];
  const facing = Math.atan2(ox, oz);
  for (const [a, wide, tall, lit] of [[-36, 8, 6.5, false], [-2, 15, 11, true], [31, 15, 11.5, true]]) {
    // walk out until the cliff has dropped to the flat
    const [fx, fz] = spot(a, 34);
    const base = heightAt(fx, fz);
    let o = -20;
    while (o < 30) { const [x, z] = spot(a, o); if (heightAt(x, z) < base + 3.5) break; o += 0.5; }
    const [x, z] = spot(a, o + 0.6);
    const y = heightAt(x, z) - 1;
    const f = frame(x, y, z, facing);
    const seg = 16;
    const rim = (ang, k) => {
      const wob = 1 + Math.sin(ang * 5.3 + a) * 0.1 + Math.sin(ang * 11.7 + a) * 0.06;
      return f(Math.cos(ang) * (wide / 2) * wob * k, Math.sin(ang) * tall * wob * k, 0.25 + (1 - k) * 0.12);
    };
    for (let i = 0; i < seg; i++) {
      const a0 = Math.PI * (i / seg), a1 = Math.PI * ((i + 1) / seg);
      // rock lit at the lip, falling away into the dark
      const bands = [[1, 0.9, 0x4a382a], [0.9, 0.78, 0x2c1f15], [0.78, 0.62, 0x170f09]];
      for (const [outer, inner, colr] of bands) m.quad('void', rim(a0, outer), rim(a1, outer), rim(a1, inner), rim(a0, inner), colr);
      m.tri('void', f(0, 0.2, 0.34), rim(a0, 0.62), rim(a1, 0.62), 0x070403);
      if (lit) {
        [[0.38, 0.27, 0x180a04], [0.3, 0.2, 0x2a1105], [0.21, 0.135, 0x461c07], [0.12, 0.075, 0x6c300a]].forEach(([w2, t2, glow], k) => {
          const edge = (ang) => f(Math.cos(ang) * wide * w2 * (1 + Math.sin(ang * 7 + k) * 0.12), Math.max(0.15, Math.sin(ang) * tall * t2 * (1 + Math.sin(ang * 9 + a) * 0.18)), 0.42 + k * 0.02);
          m.tri('sign', f(0.5, 0.15, 0.43 + k * 0.02), edge(a0), edge(a1), glow);
        });
      }
    }
    // a jaw of rock around the mouth, seated against the face (never higher than the ground behind it)
    for (let i = 0; i <= 17; i++) {
      const ang = Math.PI * (i / 17);
      const q0 = f(Math.cos(ang) * (wide / 2 + 1.7), Math.sin(ang) * (tall + 1.2), -0.7 + rng.range(-0.5, 0.8));
      const behind = f(Math.cos(ang) * (wide / 2 + 1.7), 0, -7);
      boulder(q0[0], Math.min(q0[1], heightAt(behind[0], behind[2]) - 0.5), q0[2], rng.range(1.7, 3.3), rng.pick([0x7e7265, 0x6c6258, 0x8a7e70]), rng.range(0.6, 1.0));
    }
    // shoulders of rock running out either side give the mouth its depth
    for (const hand of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        const q0 = f(hand * (wide / 2 + 1.5 + rng.range(-0.5, 1.5)), 0.4, 0.8 + k * 1.5);
        boulder(q0[0], heightAt(q0[0], q0[2]) + 0.8 - k * 0.15, q0[2], 2.9 - k * 0.45, 0x71675c, 0.85);
      }
    }
    // bones picked clean by the door
    for (let k = 0; k < 7; k++) {
      const q0 = f(rng.range(-wide * 0.6, wide * 0.6), 0, rng.range(3, 7));
      const t = rng.range(0, 6.3), len = rng.range(0.7, 2);
      m.beam('plain', [q0[0], heightAt(q0[0], q0[2]) + 0.15, q0[2]], [q0[0] + Math.cos(t) * len, heightAt(q0[0], q0[2]) + rng.range(0.15, 0.6), q0[2] + Math.sin(t) * len], 0.18, 0xe8dcc4);
    }
    for (let i = 0; i < 9; i++) {
      const q0 = f(rng.range(-wide, wide), 0.4, rng.range(2, 9));
      boulder(q0[0], heightAt(q0[0], q0[2]) + 0.2, q0[2], rng.range(0.5, 1.7));
    }
    if (lit) {
      const g0 = f(rng.range(-2, 2), 0.3, 1.2);
      m.flame(g0[0], g0[1], g0[2], 1.15, a);
      smoke.add('campfire', g0[0], g0[1] + 3, g0[2], 0.42, 1.5);
    }
    ground.blot(x + ox * 8, z + oz * 8, 17, 0x6a543c, 0.9);
    occupyCircle(x + ox * 5, z + oz * 5, 12);
  }
  // scree along the foot of the bluff
  for (let i = 0; i < 90; i++) {
    const [x, z] = spot(rng.range(-95, 95), rng.range(4, 22));
    if (waterDistance(x, z) > 3 && isFree(x, z)) boulder(x, heightAt(x, z) + 0.2, z, rng.range(0.4, 2.2));
  }

  // ---- the camp
  const camp = SITES.camp;
  const cy = heightAt(camp.x, camp.z);
  ground.blot(camp.x, camp.z, 30, 0x7a6244, 0.95);
  occupyCircle(camp.x, camp.z, 24);
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2;
    boulder(camp.x + Math.cos(a) * 2.1, cy + 0.15, camp.z + Math.sin(a) * 2.1, 0.55, 0x6a625a);
  }
  for (let k = 0; k < 4; k++) {
    const f = frame(camp.x, cy + 0.1, camp.z, (k / 4) * Math.PI);
    m.beam('plain', f(-2, 0.2, 0.4), f(1.4, 0.7, -0.2), 0.35, 0x3a2616);
  }
  m.flame(camp.x, cy + 0.1, camp.z, 1.5, 0.4);
  smoke.add('campfire', camp.x, cy + 3.4, camp.z, 1.15, 1.4);
  const hides = [0xa8875c, 0x8f6c46, 0xbda072, 0x7d5d3e];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rng.range(-0.2, 0.2);
    const d = rng.range(10, 20);
    const x = camp.x + Math.cos(a) * d, z = camp.z + Math.sin(a) * d;
    if (waterDistance(x, z) < 4) continue;
    const y = heightAt(x, z) - 0.2, r = rng.range(2.4, 3.8), h = rng.range(3.2, 4.8);
    m.cylinder('thatch', { x, y, z, r, r2: 0.3, h, seg: 11, color: rng.pick(hides), cap: false });
    for (let k = 0; k < 5; k++) {
      const b = (k / 5) * Math.PI * 2;
      m.beam('plain', [x + Math.cos(b) * 0.3, y + h - 0.2, z + Math.sin(b) * 0.3], [x - Math.cos(b) * 0.9, y + h + 1.3, z - Math.sin(b) * 0.9], 0.14, 0x4a3420);
    }
  }
  for (let i = 0; i < 4; i++) {
    const x = camp.x + rng.range(-24, 24), z = camp.z + rng.range(-24, 24);
    const y = heightAt(x, z), f = frame(x, y, z, rng.range(0, 3));
    m.beam('plain', f(-2, 0, 0), f(-2, 2.2, 0), 0.18, 0x4a3420);
    m.beam('plain', f(2, 0, 0), f(2, 2.2, 0), 0.18, 0x4a3420);
    m.beam('plain', f(-2.2, 2.2, 0), f(2.2, 2.2, 0), 0.15, 0x4a3420);
    for (let k = -1; k <= 1; k++) m.quad('plain', f(k * 1.2 - 0.45, 0.7, 0), f(k * 1.2 + 0.45, 0.8, 0), f(k * 1.2 + 0.45, 2.15, 0), f(k * 1.2 - 0.45, 2.15, 0), 0x8a4a34);
  }
  for (let i = 0; i < 11; i++) {
    const a = rng.range(0, 6.3), d = rng.range(3.5, 22);
    movers.stand(i % 3 ? 'person' : 'hunter', camp.x + Math.cos(a) * d, camp.z + Math.sin(a) * d, { heading: rng.range(0, 6.3), color: rng.pick([0x6a4a30, 0x58402c, 0x7a5a3c]), scale: 1.05 });
  }
  // a path worn down to the water
  ground.line(route([[26, 585], [27, 625], [30, 660], [34, 690]]), 2.4, 0x8a704e, 0.85);

  // ---- other bands out toward the rim: a clearing, a few hide tents and a tall thread of smoke
  for (const [deg, r] of [[15, 1040], [37, 1090], [47, 965], [8, 760]]) {
    const [x, z] = polar(deg, r);
    if (waterDistance(x, z) < 22) continue;
    const y = heightAt(x, z);
    ground.blot(x, z, 34, 0x8a7448, 0.95);
    occupyCircle(x, z, 22);
    smoke.add('campfire', x, y + 3, z, 1.35, 0.9);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.4, d = rng.range(7, 13);
      const tx = x + Math.cos(a) * d, tz = z + Math.sin(a) * d;
      const ty = heightAt(tx, tz) - 0.2, tr = rng.range(2.6, 3.6), th = rng.range(3.4, 4.6);
      m.cylinder('thatch', { x: tx, y: ty, z: tz, r: tr, r2: 0.3, h: th, seg: 10, color: rng.pick([0xa8875c, 0xbda072, 0x9c7850]), cap: false });
    }
    for (let i = 0; i < 6; i++) movers.stand('person', x + rng.range(-12, 12), z + rng.range(-12, 12), { wander: 1.5, color: 0x6a4a30 });
  }

  // ---- hunters creeping up on the herd
  const h = SITES.hunters;
  for (let i = 0; i < 7; i++) {
    movers.stand('hunter', h.x + rng.range(-16, 16), h.z + rng.range(-16, 16), { heading: 1, wander: rng.range(2, 6), scale: 1.1 });
  }

  // ---- herds
  const herd = (site, count, deg, spread, size = 1, reach = 34) => {
    const dx = Math.cos(deg * DEG), dz = Math.sin(deg * DEG);
    const taken = [];
    for (let i = 0; i < count; i++) {
      let bx = 0, bz = 0, room = false;
      for (let go = 0; go < 14 && !room; go++) {
        bx = site.x + rng.range(-spread, spread) * 1.5; bz = site.z + rng.range(-spread, spread) * 1.5;
        room = taken.every(([x, z]) => Math.hypot(x - bx, z - bz) > 14 * size);
      }
      if (!room) continue;
      taken.push([bx, bz]);
      const path = new Path([[bx - dx * reach, 0, bz - dz * reach], [bx + dx * reach, 0, bz + dz * reach]]);
      if (waterDistance(bx, bz) < 9) continue;
      movers.add('mammoth', path, { offset: reach + rng.range(-reach / 3, reach / 3), speed: rng.range(0.8, 1.2), mode: 'pingpong', ground: true, scale: (i === 0 ? 1.75 : rng.range(0.8, 1.5)) * size });
    }
    ground.blot(site.x, site.z, spread * 1.7, 0xa08a58, 0.5);
    smoke.add('dust', site.x, heightAt(site.x, site.z) + 1, site.z, 1.2, 0.8);
  };
  herd(SITES.herdA, 10, 30, 36);
  herd(SITES.herdB, 6, 70, 26);
  herd(SITES.herdC, 5, 120, 22);
  // the two herds in the film's view, always well off: open grass is kept clear round them so they read from the air
  for (const [deg, r, count, spread] of [[57.5, 576, 11, 19], [49.5, 750, 8, 16]]) {
    const [x, z] = polar(deg, r);
    herd({ x, z }, count, deg, spread, 1.3, 16);
    occupyCircle(x, z, spread + 16);
  }
  // a hunting party downwind of them
  const [px, pz] = polar(51.5, 592);
  for (let i = 0; i < 6; i++) {
    movers.stand('hunter', px + rng.range(-9, 9), pz + rng.range(-9, 9), { heading: 3.6, wander: rng.range(1.5, 4), scale: 1.2 });
  }
  for (let i = 0; i < 12; i++) {
    const [bx, bz] = polar(46 + rng.range(-3, 3), 742 + rng.range(-22, 22));
    if (waterDistance(bx, bz) < 6) continue;
    movers.stand('deer', bx, bz, { heading: rng.range(0, 6.3), wander: rng.range(0, 3), scale: 1.2 });
  }

  // red deer grazing the near bank
  const [gx, gz] = polar(29.1, 622);
  for (let i = 0; i < 11; i++) {
    const x = gx + rng.range(-14, 14), z = gz + rng.range(-14, 14);
    if (waterDistance(x, z) > 7) movers.stand('deer', x, z, { heading: rng.range(0, 6.3), wander: rng.range(0.5, 4), scale: rng.range(1.15, 1.5) });
  }
  occupyCircle(gx, gz, 22);

  // ---- dugout canoes
  const a = riverSAtBearing(14), b = riverSAtBearing(52);
  const water = [];
  for (let s = a; s <= b; s += 12) { const r = riverAt(s); water.push([r.x, 0.12, r.z]); }
  const river = new Path(water);
  movers.add('canoe', river, { offset: 120, speed: 3.2, mode: 'pingpong', bob: 0.07, lane: 7, scale: 1.2 });
  movers.add('canoe', river, { offset: 205, speed: 2.7, mode: 'pingpong', bob: 0.07, lane: -8, scale: 1.1 });
  movers.add('canoe', river, { offset: 480, speed: 2.9, mode: 'pingpong', bob: 0.07, lane: 3 });

  // ---- stones, shingle and driftwood along the banks
  for (let i = 0; i < 520; i++) {
    const s = rng.range(a - 40, b + 30);
    const r = riverAt(s);
    const side = rng.sign();
    const off = r.w / 2 + rng.range(-5, 9);
    const x = r.x - r.dz * side * off, z = r.z + r.dx * side * off;
    if (weight(STONE, x, z) < 0.5) continue;
    boulder(x, Math.max(heightAt(x, z), -0.2), z, rng.chance(0.07) ? rng.range(1.5, 3.2) : rng.range(0.35, 1.1), rng.pick([0x95897a, 0x7d7266, 0xa89a86]), 0.6);
    if (i % 3 === 0 && waterDistance(x, z) > 2) trees.add(BUSH, x + rng.range(-5, 5), z + rng.range(-5, 5), { scale: rng.range(0.4, 0.95), tint: 0xe6eeb0 });
  }
  // outcrops on the high ground
  for (let i = 0; i < 90; i++) {
    const [x, z] = polar(rng.range(2, 56), rng.range(380, 1120));
    if (waterDistance(x, z) < 15 || !isFree(x, z)) continue;
    const base = heightAt(x, z);
    const n = rng.int(1, 5);
    for (let k = 0; k < n; k++) boulder(x + rng.range(-5, 5), base + 0.3, z + rng.range(-5, 5), rng.range(0.8, 3.2));
  }

  buildStoneCamp(ctx, { boulder, rocks });

  // ---- birds
  const [b1x, b1z] = polar(38, 800);
  birds.flock(b1x, 46, b1z, { radius: 55, speed: 0.16, count: 26, spread: 16, color: 0xf1ede2, size: 1.15 });
  const [b2x, b2z] = polar(30, 455);
  birds.flock(b2x, 92, b2z, { radius: 80, speed: -0.1, count: 20, spread: 22, size: 1.25, phase: 2 });
  const [b3x, b3z] = polar(14, 905);
  birds.flock(b3x, 58, b3z, { radius: 45, speed: 0.19, count: 18, spread: 12, size: 1.1, phase: 4 });

  // tall dead pines on the bluff top give it a ragged skyline
  for (let i = 0; i < 70; i++) {
    const [x, z] = spot(rng.range(-80, 80), rng.range(-75, -10));
    if (isFree(x, z)) trees.add(rng.chance(0.7) ? PINE : OAK, x, z, { scale: rng.range(0.6, 1.05), tint: 0xd8e0c0 });
  }
}
