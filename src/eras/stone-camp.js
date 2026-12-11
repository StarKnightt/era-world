// The living part of the stone age, placed where the film looks: a camp of hide tents at the foot of the bluff
// with people round its fires, the cave in use, a mammoth hunt across the river and a ring of standing stones.
import * as THREE from 'three/webgpu';
import { occupyCircle } from '../world/layout.js';
import { Rng } from '../core/math.js';
import { SIT, WORK, JAB, WALK } from '../life/crowd.js';
import { Path } from '../life/movers.js';
import { BUSH } from '../world/trees.js';
import { polar, heightAt, frame, route, drape } from './common.js';

const HIDES = [0xb89468, 0x9a7248, 0xcfb184, 0x7e5a38, 0xa8845a, 0x8c6440];
const FURS = [0x6a4a30, 0x8a6840, 0x4e3624, 0xa8865a, 0x735236, 0x5c4630];
const spot = (deg, r) => { const [x, z] = polar(deg, r); return { x, z, y: heightAt(x, z) }; };
const facing = (x, z, to) => Math.atan2(to.x - x, to.z - z);

/** Ground kept open (no trees, no stray rocks) so the camp, the hunt and the circle read from the air. */
export function clearStoneSites() {
  for (const [deg, r, radius] of [
    [39.8, 612, 40], [39.2, 644, 22], [38.2, 660, 15], [36.4, 573, 19], [43.9, 618, 18], [40.5, 580, 22],
    // and open ground between the camp and where the film first sees it
    [33.5, 640, 17], [30.5, 650, 15], [32, 620, 16], [29, 634, 12],
    [41.4, 719, 31], [40.2, 698, 16], [44.2, 712, 17], [48.6, 725, 26], [46, 705, 14],
    // the line of sight from the river to the camp
    [35.2, 641, 15], [35, 620, 16], [34.5, 600, 15], [33.8, 656, 11], [36.6, 657, 13], [34.2, 585, 11],
  ]) occupyCircle(...polar(deg, r), radius);
}

export function buildStoneCamp(ctx, { boulder, rocks }) {
  const { m, ground, smoke, movers, crowd, trees } = ctx;
  const rng = new Rng(5150);

  /** A cone of stitched hides on poles that cross above it, with a dark doorway. */
  function tent(deg, r, radius, h, door) {
    const { x, y, z } = spot(deg, r);
    const base = y - 0.15, n = 11;
    const at = (a, up) => { const rad = radius + (0.24 - radius) * (up / h); return [x + Math.sin(a) * rad, base + up, z + Math.cos(a) * rad]; };
    const main = rng.pick(HIDES);
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
      // two tiers of panels, so the seams show
      m.quad('plain', at(a0, 0), at(a1, 0), at(a1, h * 0.55), at(a0, h * 0.55), rng.chance(0.55) ? main : rng.pick(HIDES));
      m.quad('plain', at(a0, h * 0.55), at(a1, h * 0.55), at(a1, h), at(a0, h), rng.chance(0.55) ? main : rng.pick(HIDES));
      const band = (up, rise, colr) => {
        const out = (p) => [x + (p[0] - x) * 1.025, p[1], z + (p[2] - z) * 1.025];
        m.quad('plain', out(at(a0, up)), out(at(a1, up)), out(at(a1, up + rise)), out(at(a0, up + rise)), colr);
      };
      if (rng.chance(0.3)) band(h * rng.range(0.1, 0.55), h * rng.range(0.1, 0.22), rng.pick([0x6a4a30, 0x8a6a48, 0x4a3424]));
      band(h * 0.82, h * 0.18, 0x4a3426);
    }
    const lift = (p) => [x + (p[0] - x) * 1.05, p[1], z + (p[2] - z) * 1.05];
    m.tri('void', lift(at(door - 0.34, 0.1)), lift(at(door + 0.34, 0.1)), lift(at(door, h * 0.5)), 0x140c07);
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2 + 0.3;
      m.beam('plain', [x + Math.sin(a) * 0.4, base + h - 0.6, z + Math.cos(a) * 0.4], [x - Math.sin(a) * 1.1, base + h + rng.range(1.3, 2.1), z - Math.cos(a) * 1.1], 0.16, 0x3e2a18);
    }
    occupyCircle(x, z, radius + 1);
  }

  /** A low domed hut of hides over bent poles, weighted with stones. */
  function domeHut(deg, r, radius) {
    const { x, y, z } = spot(deg, r);
    m.dome('thatch', { x, y: y - 0.25, z, r: radius, h: radius * 0.78, seg: 12, rings: 5, color: rng.pick([0x9a7a52, 0x7e5e3c, 0xb09468]) });
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + rng.range(-0.2, 0.2);
      let prev = null;
      for (let i = 0; i <= 5; i++) {
        const t = (i / 5) * Math.PI / 2;
        const p = [x + Math.sin(a) * Math.cos(t) * (radius + 0.08), y - 0.2 + Math.sin(t) * (radius * 0.78 + 0.08), z + Math.cos(a) * Math.cos(t) * (radius + 0.08)];
        if (prev) m.beam('plain', prev, p, 0.14, 0x4a3420);
        prev = p;
      }
      boulder(x + Math.sin(a) * (radius + 0.3), y + 0.2, z + Math.cos(a) * (radius + 0.3), rng.range(0.3, 0.6), 0x6a625a);
    }
    const door = facing(x, z, spot(39.8, 615));
    const f = frame(x, y, z, door);
    m.tri('void', f(-0.75, 0, radius + 0.06), f(0.75, 0, radius + 0.06), f(0, radius * 0.55, radius * 0.9), 0x140c07);
    occupyCircle(x, z, radius + 1);
  }

  /** A lean-to: hides slung from a ridge pole, open on one side. */
  function leanTo(deg, r, turn) {
    const { x, y, z } = spot(deg, r);
    const f = frame(x, y - 0.1, z, turn);
    for (const s of [-3, 0, 3]) m.beam('plain', f(s, 0, 0.9), f(s, 2.8, 0.9), 0.2, 0x4a3420);
    m.beam('plain', f(-3.3, 2.8, 0.9), f(3.3, 2.8, 0.9), 0.2, 0x4a3420);
    for (let i = 0; i < 5; i++) {
      const x0 = -3 + i * 1.2, sag = rng.range(-0.15, 0.15);
      m.quad('plain', f(x0, 0, -2.2), f(x0 + 1.2, 0, -2.2), f(x0 + 1.2, 2.8 + sag, 0.9), f(x0, 2.8, 0.9), rng.pick(HIDES));
    }
    for (let i = 0; i < 3; i++) { const p = f(rng.range(-2.4, 2.4), 0, rng.range(-0.3, 0.8)); crowd.add('tunic', p[0], p[2], { pose: SIT, heading: turn, color: rng.pick(FURS), scale: 1.3 }); }
    occupyCircle(x, z, 4);
  }

  /** Stones round a fire, a tall thread of smoke and people sitting about it. */
  function fire(deg, r, { sitters = 6, size = 1, smoky = 0.9 } = {}) {
    const { x, y, z } = spot(deg, r);
    ground.blot(x, z, 6 * size, 0x2e2218, 0.85);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      boulder(x + Math.cos(a) * 1.5 * size, y + 0.2, z + Math.sin(a) * 1.5 * size, 0.42 * size, 0x6a625a);
    }
    for (let k = 0; k < 4; k++) {
      const f = frame(x, y + 0.1, z, (k / 4) * Math.PI);
      m.beam('plain', f(-1.6 * size, 0.15, 0.3), f(1.1 * size, 0.6, -0.15), 0.3, 0x2c1c10);
    }
    m.flame(x, y + 0.15, z, 1.15 * size, deg);
    ground.blot(x, z, 8 * size, 0xb06a30, 0.4);
    smoke.add('campfire', x, y + 2.8 * size, z, 0.75 * size, smoky);
    for (let i = 0; i < sitters; i++) {
      const a = (i / sitters) * Math.PI * 2 + rng.range(-0.25, 0.25), d = 3.1 * size + rng.range(0, 0.7);
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      crowd.add(i % 3 ? 'tunic' : 'hunter', px, pz, { pose: SIT, heading: facing(px, pz, { x, z }), color: rng.pick(FURS), scale: 1.35 });
    }
    occupyCircle(x, z, 5 * size);
  }

  /** A frame of poles with a hide laced into it, and someone scraping it. */
  function hideFrame(deg, r, turn, worker = true) {
    const { x, y, z } = spot(deg, r);
    const f = frame(x, y, z, turn);
    for (const s of [-1.9, 1.9]) m.beam('plain', f(s, -0.2, 0), f(s * 0.92, 3.1, 0), 0.2, 0x4a3420);
    for (const h of [0.5, 2.9]) m.beam('plain', f(-2, h, 0), f(2, h, 0), 0.15, 0x4a3420);
    m.quad('plain', f(-1.5, 0.75, 0.02), f(1.4, 0.9, 0.02), f(1.6, 2.65, 0.02), f(-1.35, 2.5, 0.02), rng.pick(HIDES));
    if (worker) {
      const p = f(0.2, 0, 1.15);
      crowd.add('tunic', p[0], p[2], { pose: WORK, heading: turn + Math.PI, color: rng.pick(FURS), scale: 1.3 });
    }
  }

  /** A rail hung with strips of meat and skins. */
  function rack(deg, r, turn) {
    const { x, y, z } = spot(deg, r);
    const f = frame(x, y, z, turn);
    for (const s of [-2.6, 2.6]) m.beam('plain', f(s, -0.2, 0), f(s, 2.5, 0), 0.2, 0x4a3420);
    m.beam('plain', f(-2.8, 2.5, 0), f(2.8, 2.5, 0), 0.16, 0x4a3420);
    for (let k = -2.2; k <= 2.2; k += 0.62) m.quad('plain', f(k, 1.2 + rng.range(-0.2, 0.3), 0), f(k + 0.36, 1.3, 0), f(k + 0.36, 2.48, 0), f(k, 2.48, 0), rng.pick([0x8a3420, 0xa04a30, 0x7a2c1c, 0xb89468]));
  }

  // ---------------------------------------------------------------- the camp at the foot of the bluff
  const camp = spot(39.8, 615);
  ground.blot(camp.x, camp.z, 42, 0x8c6c44, 0.97);
  ground.blot(...polar(39, 640), 20, 0x8c6c44, 0.8);
  // set where they would be: out of the wind, at odd angles, no two the same
  for (const [deg, r, radius, h] of [[37.4, 603, 4.2, 7.6], [40.2, 592, 4.9, 8.8], [43.1, 610, 3.8, 6.6], [42.3, 596, 3.2, 5.4], [36.4, 622, 3.0, 5.2]]) {
    const p = spot(deg, r);
    tent(deg, r, radius, h, facing(p.x, p.z, camp) + rng.range(-0.5, 0.5));
  }
  domeHut(38.7, 583, 3.9);
  domeHut(43.8, 624, 3.3);
  domeHut(41.8, 579, 2.9);
  domeHut(36.7, 590, 2.6);
  leanTo(44.4, 603, 4.0);
  leanTo(39.1, 570, 0.4);
  fire(39.6, 614, { sitters: 8, size: 1.25, smoky: 1.3 });
  fire(41.4, 634, { sitters: 5 });
  fire(37.5, 633, { sitters: 4, size: 0.85, smoky: 0.6 });
  rack(38.2, 643, 0.9);
  rack(42.6, 640, 2.3);
  hideFrame(40.8, 624, 0.4);
  hideFrame(38.0, 610, 2.0);
  hideFrame(43.5, 633, 1.2);
  // the path to the water, busy both ways
  const track = route([[39.8, 616], [39.1, 632], [39.6, 648], [38.4, 664], [37.4, 677]], 5);
  ground.line(track, 2.6, 0xa4845a, 0.95);
  const down = new Path(drape(track, 0));
  for (let i = 0; i < 6; i++) crowd.walk(down, { kind: i % 2 ? 'bearer' : 'hunter', offset: i * 22 + rng.range(0, 9), speed: rng.range(0.9, 1.4), color: rng.pick(FURS), scale: 1.3, lane: rng.range(-1, 1) });
  for (let i = 0; i < 18; i++) {
    const p = spot(39.8 + rng.range(-3.2, 3.2), 617 + rng.range(-24, 24));
    crowd.add(i % 4 === 0 ? 'hunter' : 'tunic', p.x, p.z, { wander: rng.range(1.2, 4), color: rng.pick(FURS), scale: i % 5 === 0 ? 0.85 : 1.3 });
  }

  // ---------------------------------------------------------------- the ground between the camp and the river
  // a track trodden down to the water, with people on it
  const worn = route([[39.2, 610], [37.0, 621], [35.4, 630], [34.2, 640], [34.9, 652], [35.6, 664]], 4);
  ground.line(worn, 5.5, 0x9c8050, 0.75);
  ground.line(worn, 2.4, 0xb89a68, 0.97);
  const water = new Path(drape(worn, 0));
  for (let i = 0; i < 7; i++) crowd.walk(water, { kind: i % 2 ? 'bearer' : 'tunic', offset: i * 17 + rng.range(0, 8), speed: rng.range(0.8, 1.3), color: rng.pick(FURS), scale: 1.35, lane: rng.range(-0.9, 0.9) });
  // boulders left by the river in its floods, and thickets
  for (const [deg, r, size] of [[33.6, 632, 2.6], [33.9, 636, 1.4], [35.9, 645, 2.0], [32.9, 612, 1.7], [36.2, 600, 1.2], [34.6, 662, 2.3], [31.8, 650, 1.5], [35.1, 617, 0.9], [33.1, 646, 0.8], [34.0, 598, 2.1]]) {
    const p = spot(deg, r);
    boulder(p.x, p.y + size * 0.35, p.z, size, rng.pick([0x9c9282, 0x847a6c]), 0.8);
    for (let k = 0; k < 3; k++) boulder(p.x + rng.range(-3, 3), p.y + 0.25, p.z + rng.range(-3, 3), rng.range(0.35, 0.8), 0x8c8272);
    for (let k = 0; k < 3; k++) trees.add(BUSH, p.x + rng.range(-4.5, 4.5), p.z + rng.range(-4.5, 4.5), { scale: rng.range(0.5, 1.1), tint: rng.pick([0xe0ecb0, 0xc8dca0, 0xf0e4a8]) });
  }
  // thickets and young birches
  for (let i = 0; i < 70; i++) {
    const p = spot(rng.range(31.6, 37.0), rng.range(590, 662));
    if (worn.some(([x, z]) => Math.hypot(x - p.x, z - p.z) < 5)) continue;
    trees.add(BUSH, p.x, p.z, { scale: rng.range(0.28, 0.85), tint: rng.pick([0xe0ecb0, 0xc8dca0, 0xf4dc98]) });
  }
  // gatherers bent over among the flowers
  for (const [deg, r] of [[34.4, 622], [34.7, 619], [33.5, 640], [36.1, 636], [35.3, 606], [32.8, 630]]) {
    const p = spot(deg, r);
    crowd.add('tunic', p.x, p.z, { pose: WORK, heading: rng.range(0, 6.3), color: rng.pick(FURS), scale: 1.35 });
  }
  fire(35.0, 608, { sitters: 3, size: 0.75, smoky: 0.5 });
  rack(33.9, 616, 1.8);

  // ---------------------------------------------------------------- the cave in use
  fire(36.5, 573, { sitters: 4, size: 0.9, smoky: 0.8 });
  for (let i = 0; i < 4; i++) {
    const p = spot(35.6 + i * 0.7 + rng.range(-0.2, 0.2), 566 + rng.range(-2, 3));
    crowd.add('hunter', p.x, p.z, { heading: rng.range(0, 6.3), color: rng.pick(FURS), scale: 1.3 });
  }
  hideFrame(35.0, 577, 2.4);

  // ---------------------------------------------------------------- the hunt: a bull brought to bay
  const bay = spot(41.4, 719);
  ground.blot(bay.x, bay.z, 30, 0x9a7c4c, 0.95);
  // it turns to face the river, where most of the spears are
  const [wx, wz] = polar(37, 700);
  const head = facing(bay.x, bay.z, { x: wx, z: wz });
  movers.stand('mammoth', bay.x, bay.z, { heading: head, scale: 2.5 });
  let n = 0;
  for (const [side, d0, count] of [[-0.35, 14, 7], [1.15, 19, 4], [-1.75, 16, 5], [0.45, 25, 3]]) {
    for (let i = 0; i < count; i++, n++) {
      const a = head + side + rng.range(-0.34, 0.34);
      const d = d0 + rng.range(-2.5, 4.5);
      const x = bay.x + Math.sin(a) * d, z = bay.z + Math.cos(a) * d;
      const crouched = n % 5 === 3;
      crowd.add('hunter', x, z, { pose: crouched ? SIT : JAB, heading: facing(x, z, bay) + rng.range(-0.25, 0.25), color: rng.pick(FURS), scale: rng.range(1.3, 1.55) });
      // some have already thrown
      if (n % 4 === 1) {
        const y = heightAt(x, z);
        const from = [x + (bay.x - x) * 0.32, y + rng.range(4.4, 5.8), z + (bay.z - z) * 0.32];
        const to = [x + (bay.x - x) * 0.55, from[1] + 0.35, z + (bay.z - z) * 0.55];
        m.beam('plain', from, to, 0.17, 0x5a4026);
      }
    }
  }
  // two more run in from the flank, and spears already stand in its back
  for (const side of [-1, 1]) {
    const a = head + side * 1.3;
    const path = new Path(drape([[bay.x + Math.sin(a) * 36, bay.z + Math.cos(a) * 36], [bay.x + Math.sin(a) * 15, bay.z + Math.cos(a) * 15]], 0));
    for (let i = 0; i < 3; i++) crowd.walk(path, { kind: 'hunter', offset: i * 9, speed: 3.2, color: rng.pick(FURS), scale: 1.45, lane: (i - 1) * 2.2 });
  }
  for (let k = 0; k < 4; k++) {
    const a = head + rng.range(-1.6, 1.6);
    const root = [bay.x + Math.sin(a) * 2.6, bay.y + rng.range(7, 8.6), bay.z + Math.cos(a) * 2.6];
    m.beam('plain', root, [root[0] + Math.sin(a) * 2.2, root[1] + 2.1, root[2] + Math.cos(a) * 2.2], 0.17, 0x5a4026);
  }
  smoke.add('dust', bay.x + 5, bay.y + 0.8, bay.z + 3, 1.0, 0.9);
  smoke.add('dust', bay.x - 6, bay.y + 0.8, bay.z - 2, 0.8, 0.7);
  // a cow and a calf making off
  for (const [deg, r, s] of [[44.4, 712, 1.5], [45.1, 706, 0.8]]) {
    const p = spot(deg, r);
    movers.stand('mammoth', p.x, p.z, { heading: facing(bay.x, bay.z, p), scale: s });
  }

  // ---------------------------------------------------------------- the stone circle
  const ring = spot(48.6, 725);
  ground.blot(ring.x, ring.z, 27, 0x96804e, 0.96);
  const mat = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const STONES = 17;
  for (let i = 0; i < STONES; i++) {
    const a = (i / STONES) * Math.PI * 2 + rng.range(-0.06, 0.06);
    const x = ring.x + Math.sin(a) * 18.5, z = ring.z + Math.cos(a) * 18.5;
    const tall = rng.range(2.5, 4.3), wide = rng.range(1.15, 1.8);
    q.setFromAxisAngle(up, a + rng.range(-0.25, 0.25));
    mat.compose(new THREE.Vector3(x, heightAt(x, z) + tall * 0.72, z), q, new THREE.Vector3(wide, tall, wide * 0.62));
    m.geometry('rock', rng.pick(rocks), mat, rng.pick([0x7c725f, 0x6a6252, 0x8a8068]));
    ground.blot(x, z, 3.4, 0x5a4a30, 0.7);
  }
  // three doorways of stone in the middle
  for (let k = 0; k < 3; k++) {
    const a = head + (k - 1) * 1.5 + Math.PI;
    const cx = ring.x + Math.sin(a) * 7.5, cz = ring.z + Math.cos(a) * 7.5;
    const f = frame(cx, heightAt(cx, cz) - 0.5, cz, a);
    for (const s of [-2.1, 2.1]) {
      const p = f(s, 0, 0);
      m.box('rock', { x: p[0], y: p[1], z: p[2], w: 2.1, h: 7.6, d: 1.6, rot: a, color: 0x776d5c, taper: 0.86 });
    }
    const p = f(0, 7.5, 0);
    m.box('rock', { x: p[0], y: p[1], z: p[2], w: 7.2, h: 1.4, d: 2.1, rot: a, color: 0x706756 });
  }
  fire(48.6, 725, { sitters: 0, size: 1.1, smoky: 1.1 });
  const circle = Array.from({ length: 33 }, (_, i) => { const a = (i / 32) * Math.PI * 2; return [ring.x + Math.sin(a) * 12.5, 0, ring.z + Math.cos(a) * 12.5]; });
  const dance = new Path(circle);
  for (let i = 0; i < 12; i++) crowd.walk(dance, { kind: 'tunic', offset: (i / 12) * dance.length, speed: 1.25, mode: 'loop', color: rng.pick(FURS), scale: 1.35 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.7;
    const x = ring.x + Math.sin(a) * 4, z = ring.z + Math.cos(a) * 4;
    crowd.add('tunic', x, z, { pose: JAB, heading: facing(x, z, ring), color: 0xa8865a, scale: 1.35 });
  }
}
