// The people of the works: shifts streaming along the streets and quays, gangs shovelling coal, porters with
// sacks, and the clutter of a yard (heaps, barrels, crates, parked carts).
import { occupyCircle } from '../world/layout.js';
import * as THREE from 'three/webgpu';
import { Rng } from '../core/math.js';
import { WORK } from '../life/crowd.js';
import { Path } from '../life/movers.js';
import { polar, heightAt, waterDistance, isFree, drape, riverAt, riverSAtBearing, weight } from './common.js';
import { INDUSTRIAL } from '../world/layout.js';

const CLOTH = [0x2e2a2a, 0x3a342c, 0x54402c, 0x2c3a4c, 0x8a7a60, 0x8a3a28, 0xc8bca4, 0x4a4a50];

/** Shapes for tipped waste: rounded cones with gullies run down their sides, some with a second summit. */
function tipShapes() {
  const rng = new Rng(8181);
  const SEG = 30, RINGS = 7;
  return Array.from({ length: 5 }, () => {
    const p1 = rng.range(0, 6.3), p2 = rng.range(0, 6.3), p3 = rng.range(0, 6.3);
    const g1 = rng.int(4, 6), g2 = rng.int(9, 12);
    const second = rng.chance(0.6) ? [rng.range(-0.4, 0.4), rng.range(-0.4, 0.4), rng.range(0.45, 0.75)] : null;
    const rise = (t) => (Math.sqrt(1.03) - Math.sqrt(t * t + 0.03)) / (Math.sqrt(1.03) - Math.sqrt(0.03));
    const lift = (x, z, y) => (second ? Math.max(y, second[2] * rise(Math.min(1, Math.hypot(x - second[0], z - second[1]) / 0.65))) : y);
    const pos = [0, lift(0, 0, 0.94), 0], index = [];
    for (let k = 1; k <= RINGS; k++) {
      const t = k / RINGS;
      for (let i = 0; i < SEG; i++) {
        const a = (i / SEG) * Math.PI * 2;
        const gully = Math.sin(a * g1 + p1 + t * 1.4) * 0.6 + Math.sin(a * g2 + p2) * 0.4;
        const r = t * (1 + Math.sin(a * 2 + p3) * 0.14 + gully * 0.07 * t);
        const x = Math.sin(a) * r, z = Math.cos(a) * r;
        const y = k === RINGS ? -0.12 : lift(x, z, rise(t) * (1 + gully * 0.36 * Math.sin(t * Math.PI))) + rng.range(-0.035, 0.035);
        pos.push(x, y, z);
      }
    }
    const at = (k, i) => 1 + (k - 1) * SEG + (i % SEG);
    for (let i = 0; i < SEG; i++) {
      index.push(0, at(1, i), at(1, i + 1));
      for (let k = 1; k < RINGS; k++) index.push(at(k, i), at(k + 1, i), at(k + 1, i + 1), at(k, i), at(k + 1, i + 1), at(k, i + 1));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  });
}
let TIPS = null;

/** A tipped heap of radius r, drawn out `long` times along one axis, with lumps rolled to its foot. */
export function heap(m, x, y, z, r, color, long = 1) {
  TIPS ??= tipShapes();
  // its own dice, so a heap never shifts anything laid out after it
  const rng = new Rng(Math.floor(Math.abs(x * 131 + z * 977)) + 3);
  const turn = rng.range(0, 6.3);
  const mat = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y - 0.1, z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn),
    new THREE.Vector3(r * 1.05 * long, r * 0.62, r * 1.05),
  );
  m.geometry('coal', rng.pick(TIPS), mat, color);
  for (let i = 0; i < 12; i++) {
    const a = rng.range(0, 6.3), s = rng.range(0.25, 0.75);
    const lx = Math.cos(a) * r * 1.1 * long * rng.range(0.85, 1.15), lz = Math.sin(a) * r * 1.1 * rng.range(0.85, 1.15);
    m.box('coal', { x: x + lx * Math.cos(turn) + lz * Math.sin(turn), y: y - 0.15, z: z - lx * Math.sin(turn) + lz * Math.cos(turn), w: s, h: s * 0.7, d: s, rot: a, color });
  }
}

export function workLife(ctx, { streets }) {
  const { m, ground, smoke, movers, crowd } = ctx;
  const rng = new Rng(1851);
  // shifts changing: a steady two-way stream on every street
  for (const [pts, count, width] of streets) {
    const path = new Path(drape(pts, 0));
    for (let i = 0; i < count; i++) {
      crowd.walk(path, { kind: rng.chance(0.22) ? 'bearer' : 'worker', offset: rng.range(0, path.length * 2), speed: rng.range(0.9, 1.7), lane: rng.range(-width / 2, width / 2), color: rng.pick(CLOTH), scale: 1.35 });
    }
  }
  // along both quays
  const a = riverSAtBearing(185), b = riverSAtBearing(236);
  for (const side of [-1, 1]) {
    const pts = [];
    for (let s = a; s <= b; s += 14) {
      const r = riverAt(s), off = r.w / 2 + 4.6;
      const x = r.x - r.dz * side * off, z = r.z + r.dx * side * off;
      if (weight(INDUSTRIAL, x, z) > 0.7) pts.push([x, z]);
    }
    if (pts.length < 3) continue;
    const quay = new Path(drape(pts, 0));
    for (let i = 0; i < 46; i++) crowd.walk(quay, { kind: i % 3 ? 'worker' : 'bearer', offset: rng.range(0, quay.length * 2), speed: rng.range(0.7, 1.4), lane: rng.range(-1.2, 1.2), color: rng.pick(CLOTH), scale: 1.35 });
  }

  // the open yards under the film's path: knots of workers, coal gangs, stacked goods
  let heaps = 0, stacks = 0, knots = 0;
  for (let i = 0; i < 2200 && (heaps < 26 || stacks < 34 || knots < 60); i++) {
    const [x, z] = polar(rng.range(186, 232), rng.range(520, 690));
    if (weight(INDUSTRIAL, x, z) < 0.75 || waterDistance(x, z) < 8 || !isFree(x, z, 5)) continue;
    const y = heightAt(x, z);
    const roll = rng.next();
    if (roll < 0.22 && heaps < 26) {
      heaps++;
      const r = rng.range(2.4, 4.4);
      heap(m, x, y, z, r, rng.chance(0.75) ? 0x4a4542 : 0x7a6252);
      ground.blot(x, z, r * 1.9, 0x3a322c, 0.5);
      for (let k = 0; k < 5; k++) {
        const t = rng.range(0, 6.28);
        crowd.add('worker', x + Math.sin(t) * (r + 0.9), z + Math.cos(t) * (r + 0.9), { pose: WORK, heading: t + Math.PI, color: rng.pick(CLOTH), scale: 1.35 });
      }
      occupyCircle(x, z, r + 1.5);
    } else if (roll < 0.5 && stacks < 34) {
      stacks++;
      const turn = rng.range(0, 3.14);
      for (let k = 0; k < 11; k++) {
        const ox = (k % 4) * 1.35 - 2, oz = Math.floor(k / 4) * 1.35 - 1.2;
        const px = x + Math.cos(turn) * ox + Math.sin(turn) * oz, pz = z - Math.sin(turn) * ox + Math.cos(turn) * oz;
        if (rng.chance(0.55)) m.cylinder('plain', { x: px, y: y - 0.1, z: pz, r: 0.55, h: 1.35, seg: 9, color: rng.pick([0x7a4a24, 0x5c3a1e, 0x8a6234]) });
        else m.box('plain', { x: px, y: y - 0.1, z: pz, w: 1.15, h: rng.range(0.8, 1.9), d: 1.15, rot: turn, color: rng.pick([0xb08a54, 0x8a6a40, 0xc4a870]) });
      }
      for (let k = 0; k < 3; k++) crowd.add(k ? 'bearer' : 'worker', x + rng.range(-5, 5), z + rng.range(-5, 5), { wander: rng.range(1, 3), color: rng.pick(CLOTH), scale: 1.35 });
      occupyCircle(x, z, 3.2);
    } else if (knots < 60) {
      knots++;
      const n = rng.int(3, 7);
      for (let k = 0; k < n; k++) crowd.add(rng.chance(0.2) ? 'plain' : 'worker', x + rng.range(-3.5, 3.5), z + rng.range(-3.5, 3.5), { wander: rng.chance(0.55) ? rng.range(0.8, 3) : 0, heading: rng.range(0, 6.3), color: rng.pick(CLOTH), scale: 1.35 });
      if (rng.chance(0.22)) movers.stand('cart', x + rng.range(-6, 6), z + rng.range(-6, 6), { heading: rng.range(0, 6.3), scale: 1.1 });
      if (rng.chance(0.14)) smoke.add('steam', x, y + 0.6, z, 0.45, 0.5);
      occupyCircle(x, z, 3);
    }
  }
}
