// Breaks up every steep face: slabs of rock jutting as ledges, scrub rooted on them, fallen boulders at the
// foot. And the bare flank of the mountain behind the works gets what such a hillside carries: terraced streets
// climbing it, spoil tips, cart tracks and rough scrub.
import * as THREE from 'three/webgpu';
import { Rng } from '../core/math.js';
import { SITES, INDUSTRIAL, visualWeights, occupyCircle } from '../world/layout.js';
import { BUSH, PINE, POPLAR } from '../world/trees.js';
import { rockShapes } from './stone.js';
import { heap } from './industrial-life.js';
import { polar, heightAt, slopeAt, waterDistance, isFree, flightClear, house, tangent, route, DEG } from './common.js';

// stone, ancient, medieval, industrial, today, future
const ROCK = [[0x7e776a, 0x6a645a], [0xc8945c, 0xa97a48], [0x93886a, 0x7c7258], [0x75604e, 0x5e4c40], [0x8e8e8a, 0x74747a], [0xa6a6a0, 0x8a8c8a]];

export function buildCliffs(ctx) {
  const { m, trees, ground, smoke } = ctx;
  const rng = new Rng(7171);
  const rocks = rockShapes(rng, 1);
  const mat = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ');
  const put = (x, y, z, w, h, d, yaw, color, tilt = 0.18, material = 'rock') => {
    q.setFromEuler(e.set(rng.range(-tilt, tilt), yaw, rng.range(-tilt, tilt)));
    mat.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(w / 2, h, d / 2));
    m.geometry(material, rng.pick(rocks), mat, color);
  };
  const W = new Float32Array(6);
  const era = (x, z) => { visualWeights(x, z, W); return W.indexOf(Math.max(...W)); };

  // the cave mouths keep their own rock
  const cave = SITES.cave;
  const mouths = (x, z) => Math.hypot(x - cave.x, z - cave.z) < 62 && ((x - cave.x) * Math.sin(cave.deg * DEG) - (z - cave.z) * Math.cos(cave.deg * DEG)) > -10;
  const faces = (x, z) => {
    const r = Math.hypot(x, z), deg = ((Math.atan2(x, -z) / DEG) + 360) % 360;
    return r < 440 || Math.hypot(x - cave.x, z - cave.z) < 135 || (deg > 72 && deg < 114 && r < 500);
  };
  const STEP = 8.5;
  for (let gz = -720; gz < 620; gz += STEP) {
    for (let gx = -520; gx < 720; gx += STEP) {
      const x = gx + rng.range(-3.6, 3.6), z = gz + rng.range(-3.6, 3.6);
      const roll = rng.next();
      if (!faces(x, z)) continue;
      const y = heightAt(x, z);
      if (y > 112 || waterDistance(x, z) < 9) continue;
      const slope = slopeAt(x, z, 4);
      // scrub rooted where the face eases a little
      if (slope < 0.22 || slope > 0.4 || roll > 0.2 || mouths(x, z) || !flightClear(x, z, 5, y + 7, 12)) continue;
      const k = era(x, z);
      trees.add(rng.chance(0.12) ? PINE : BUSH, x, z, { y: y - 0.5, scale: rng.range(0.4, 0.9), tint: k === 1 ? 0xd8d0a0 : 0xe0ecc0 });
    }
  }
  // scree: fallen blocks lying where the face meets the flat
  for (let i = 0; i < 5200; i++) {
    const a = rng.range(0, Math.PI * 2), r = rng.range(150, 520);
    const x = i % 3 ? Math.cos(a) * r : cave.x + rng.range(-120, 120), z = i % 3 ? Math.sin(a) * r : cave.z + rng.range(-120, 120);
    if (!faces(x, z) || waterDistance(x, z) < 8 || mouths(x, z) || !isFree(x, z, 3)) continue;
    if (slopeAt(x, z, 3) > 0.16) continue;
    // only just below something steep
    let above = false;
    for (const [dx, dz] of [[16, 0], [-16, 0], [0, 16], [0, -16]]) if (heightAt(x + dx, z + dz) - heightAt(x, z) > 11) above = true;
    if (!above) continue;
    const s = rng.range(0.8, 3.4) * (rng.chance(0.1) ? 1.7 : 1);
    // bedded a third of the way into the ground
    put(x, heightAt(x, z) - s * 0.05, z, s * 1.6, s * 0.7, s * 1.3, rng.range(0, 6.3), rng.pick(ROCK[era(x, z)]), 0.3);
  }

  // ---------------------------------------------------------------- relief: buttresses bedded into the faces,
  // fallen rock heaped along the foot, broken blocks along the top
  function buildRelief() {
    const dice = new Rng(2929);
    // bare rock in each slice's colour: stone, ancient, medieval, industrial, today, future
    const BARE = [0x8c8274, 0xd09c60, 0xa69c76, 0x7a6858, 0x969a9c, 0xc4c4ba];
    const downhill = (x, z) => {
      const gx = heightAt(x + 3, z) - heightAt(x - 3, z), gz = heightAt(x, z + 3) - heightAt(x, z - 3);
      const l = Math.hypot(gx, gz) || 1;
      return [-gx / l, -gz / l];
    };
    const somewhere = (i) => (i % 3 ? polar(dice.range(70, 118), dice.range(370, 545)) : [cave.x + dice.range(-130, 130), cave.z + dice.range(-130, 130)]);

    // buttresses: tall ribs of rock, most of each one inside the hill so none can hang in the air
    const ribs = [];
    for (let i = 0; i < 9000 && ribs.length < 120; i++) {
      // only on the sunlit desert wall: on a shaded face their tips read as pale shards
      const [x, z] = somewhere(i);
      if (era(x, z) !== 1 || !faces(x, z) || mouths(x, z) || waterDistance(x, z) < 12 || slopeAt(x, z, 4) < 0.4) continue;
      const y = heightAt(x, z);
      const half = dice.range(6, 12);
      if (ribs.some(([px, pz]) => Math.hypot(px - x, pz - z) < 11) || !flightClear(x, z, 12, y + half, 14)) continue;
      const [dx, dz] = downhill(x, z);
      const k = era(x, z);
      put(x - dx * 2.6, y - half * 0.2, z - dz * 2.6, dice.range(5, 10), half, dice.range(5, 7), Math.atan2(dx, dz), BARE[k], 0.07, 'cliff');
      ribs.push([x, z]);
    }

    // the foot and the top: where the ground is level but a few strides away it climbs, or falls away
    let fallen = 0, rim = 0;
    for (let i = 0; i < 26000 && (fallen < 330 || rim < 200); i++) {
      const [x, z] = somewhere(i);
      if (!faces(x, z) || mouths(x, z) || waterDistance(x, z) < 9 || slopeAt(x, z, 3) > 0.2 || !isFree(x, z, 2)) continue;
      const y = heightAt(x, z);
      let up = 0, down = 0;
      for (let a = 0; a < 8; a++) {
        const there = heightAt(x + Math.cos(a * 0.785) * 12, z + Math.sin(a * 0.785) * 12) - y;
        up = Math.max(up, there);
        down = Math.min(down, there);
      }
      const k = era(x, z);
      if (up > 8 && fallen < 330) {
        const size = dice.range(0.9, 2.8) * (dice.chance(0.08) ? 2.4 : 1);
        if (!flightClear(x, z, size * 2, y + size, 8)) continue;
        put(x, y, z, size * 1.8, size * 0.75, size * 1.5, dice.range(0, 6.3), BARE[k], 0.35, 'cliff');
        for (let j = 0; j < 4; j++) {
          const px = x + dice.range(-5, 5), pz = z + dice.range(-5, 5), s = dice.range(0.4, 1.2);
          if (isFree(px, pz, 1)) put(px, heightAt(px, pz), pz, s * 1.7, s * 0.7, s * 1.4, dice.range(0, 6.3), BARE[k], 0.4, 'cliff');
        }
        // sand and grit washed down between them
        ground.blot(x, z, dice.range(6, 12), k === 1 ? 0xd0a468 : 0x8c7c64, k === 1 ? 0.6 : 0.45);
        fallen++;
      } else if (down < -9 && rim < 200) {
        const size = dice.range(0.7, 2.3);
        if (!flightClear(x, z, size * 2, y + size, 8)) continue;
        put(x, y - size * 0.1, z, size * 2, size * 0.7, size * 1.6, dice.range(0, 6.3), BARE[k], 0.25, 'cliff');
        if (dice.chance(0.5)) trees.add(BUSH, x + dice.range(-4, 4), z + dice.range(-4, 4), { scale: dice.range(0.4, 1.1), tint: k === 1 ? 0xc8c090 : 0xd0e0b0 });
        rim++;
      }
    }
  }

  // pine woods up the gentler faces, in belts, to a ragged tree line
  for (let i = 0; i < 5200; i++) {
    const a = rng.range(0, Math.PI * 2), r = Math.sqrt(rng.next()) * 420;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const y = heightAt(x, z);
    const k = era(x, z);
    if (k === 1 || k === INDUSTRIAL || y < 16 || y > 92 + Math.sin(a * 7) * 12 || slopeAt(x, z, 4) > 0.36 || !isFree(x, z, 2) || waterDistance(x, z) < 8) continue;
    if (Math.sin(x / 31 + Math.sin(z / 47) * 3) + Math.sin(z / 26) < 0.15 && rng.chance(0.85)) continue;
    trees.add(rng.chance(0.8) ? PINE : BUSH, x, z, { y, scale: rng.range(0.45, 1.0), tint: rng.pick([0xc8d8c0, 0xb4ccb0, 0xd8e0c0]) });
  }

  // ---------------------------------------------------------------- the hillside behind the works
  // cart tracks winding up it
  for (const [r0, wobble] of [[452, 14], [408, -18], [372, 10]]) {
    const pts = route([[181, r0], [193, r0 + wobble], [204, r0 - 8], [216, r0 + wobble * 0.7], [228, r0 - 4], [239, r0 + 6]], 7).filter(([x, z]) => waterDistance(x, z) > 8);
    ground.line(pts, 5, 0xb49474, 0.92);
    // a terrace of houses along the downhill side
    for (let i = 1; i < pts.length - 1; i += 2) {
      const [px, pz] = pts[i];
      const len = Math.hypot(px, pz);
      const x = px + (px / len) * 8, z = pz + (pz / len) * 8;
      const deg = ((Math.atan2(x, -z) / DEG) + 360) % 360;
      if (era(x, z) !== INDUSTRIAL || slopeAt(x, z, 4) > 0.2 || !isFree(x, z, 4) || !flightClear(x, z, 7, heightAt(x, z) + 14)) continue;
      house(ctx, x, z, tangent(deg), { w: rng.range(9, 12.5), d: 6.4, h: rng.range(5, 6.8), wall: 'brick', wallColor: rng.pick([0x9a5640, 0x8a4c3a, 0xa86048]), roofColor: rng.pick([0x8a3a28, 0x4a4c56, 0x6a3428]), floor: 3, bay: 2.6, chimney: true, smoke: 0.25 });
    }
  }
  // spoil tips: long rounded heaps of waste with scrub creeping up their feet, one still smoking
  let tips = 0;
  for (let i = 0; i < 300 && tips < 9; i++) {
    const [x, z] = polar(rng.range(186, 234), rng.range(285, 445));
    const size = rng.range(9, 17);
    if (era(x, z) !== INDUSTRIAL || slopeAt(x, z, 6) > 0.2 || !isFree(x, z, size) || !flightClear(x, z, size * 1.5, heightAt(x, z) + size)) continue;
    const y = heightAt(x, z);
    heap(m, x, y - 1, z, size, rng.pick([0x564a42, 0x625248, 0x705c4c]), tips % 3 ? 1.5 : 1);
    for (let k = 0; k < 22; k++) {
      const a = rng.range(0, 6.3), d = rng.range(0.9, 1.5) * size;
      trees.add(BUSH, x + Math.cos(a) * d, z + Math.sin(a) * d, { scale: rng.range(0.3, 0.9), tint: rng.pick([0xb4a87c, 0xa09c70]) });
    }
    if (tips % 4 === 1) smoke.add('chimney', x, y + size * 0.45, z, 1.6, 0.8);
    occupyCircle(x, z, size + 4);
    tips++;
  }

  buildRelief();
  // rough scrub and thin poplars over the rest
  for (let i = 0; i < 900; i++) {
    const [x, z] = polar(rng.range(180, 240), rng.range(240, 480));
    if (era(x, z) !== INDUSTRIAL || waterDistance(x, z) < 8 || !isFree(x, z, 2) || slopeAt(x, z, 4) > 0.34 || !flightClear(x, z, 3, heightAt(x, z) + 10)) continue;
    trees.add(rng.chance(0.15) ? POPLAR : BUSH, x, z, { scale: rng.range(0.35, 1.1), tint: rng.pick([0xc8bd90, 0xb4b080, 0xd0c8a0]) });
  }
}
