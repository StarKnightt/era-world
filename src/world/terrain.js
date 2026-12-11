// The land: square chunks with three levels of detail, clipped to the disc, and one material that knows which
// era it is standing in (weights are baked per vertex), where the water is and how steep the ground is.
import * as THREE from 'three/webgpu';
import {
  Fn, attribute, texture, positionWorld, normalWorldGeometry, cameraPosition, vec2, vec3, float, color, mix,
  smoothstep, max, abs, sin, atan, length, normalize, transformNormalToView, sRGBTransferEOTF, clamp, floor, fract,
} from 'three/tsl';
import { R, EXTENT, SITES, heightAt, visualWeights, waterDistance } from './layout.js';

const CHUNKS = 16;
const SIZE = (EXTENT * 2) / CHUNKS;

function buildChunk(cx, cz, quads, normalStep, midX, midZ) {
  const n = quads + 1;
  const count = n * n + n * 4;
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  const eraA = new Float32Array(count * 3);
  const eraB = new Float32Array(count * 3);
  const info = new Float32Array(count * 2);       // distance to water, openness
  const W = new Float32Array(6);
  const x0 = -EXTENT + cx * SIZE, z0 = -EXTENT + cz * SIZE, step = SIZE / quads;

  const put = (k, i, j, drop) => {
    let x = x0 + i * step, z = z0 + j * step;
    const r = Math.hypot(x, z);
    if (r > R) { x *= R / r; z *= R / r; }
    const y = heightAt(x, z);
    pos.set([x - midX, y - drop, z - midZ], k * 3);
    const d = normalStep;
    const nx = heightAt(x - d, z) - heightAt(x + d, z);
    const nz = heightAt(x, z - d) - heightAt(x, z + d);
    const l = Math.hypot(nx, 2 * d, nz);
    nor.set([nx / l, (2 * d) / l, nz / l], k * 3);
    visualWeights(x, z, W);
    eraA.set([W[0], W[1], W[2]], k * 3);
    eraB.set([W[3], W[4], W[5]], k * 3);
    const e = 9;
    const around = (heightAt(x + e, z) + heightAt(x - e, z) + heightAt(x, z + e) + heightAt(x, z - e)) / 4;
    info.set([waterDistance(x, z), Math.min(1, Math.max(0.55, 1 - (around - y) * 0.09))], k * 2);
  };

  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) put(j * n + i, i, j, 0);
  // skirts hide the cracks between levels of detail
  const edges = [
    (t) => [t, 0], (t) => [quads, t], (t) => [quads - t, quads], (t) => [0, quads - t],
  ];
  const index = [];
  for (let j = 0; j < quads; j++) {
    for (let i = 0; i < quads; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  }
  edges.forEach((edge, e) => {
    const base = n * n + e * n;
    for (let t = 0; t < n; t++) {
      const [i, j] = edge(t);
      put(base + t, i, j, 7);
      if (t < quads) {
        const [i2, j2] = edge(t + 1);
        const a = j * n + i, b = j2 * n + i2, c = base + t, d = base + t + 1;
        index.push(a, b, c, b, d, c, a, c, b, b, c, d);
      }
    }
  });

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('eraA', new THREE.BufferAttribute(eraA, 3));
  g.setAttribute('eraB', new THREE.BufferAttribute(eraB, 3));
  g.setAttribute('info', new THREE.BufferAttribute(info, 2));
  g.setIndex(index);
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

function createGroundMaterial({ noise, groundMap }) {
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  const n = texture(noise);
  const map = texture(groundMap);
  const a = attribute('eraA', 'vec3');
  const b = attribute('eraB', 'vec3');
  const info = attribute('info', 'vec2');

  /** Height of the ribs down a cliff face, from the distance along it and the height. */
  const rib = (u, y) => n.sample(vec2(u.div(72), y.div(260))).r.add(n.sample(vec2(u.div(90).add(0.37), y.div(400))).g.mul(0.4));
  const surface = Fn(() => {
    const p = positionWorld;
    const xz = p.xz;
    const big = n.sample(xz.div(430));
    // each finer octave is bent by the coarser one, so the tile never shows
    const mid = n.sample(xz.div(97).add(big.gr.mul(0.42)));
    const fine = n.sample(vec2(xz.x.mul(0.8).sub(xz.y.mul(0.6)), xz.x.mul(0.6).add(xz.y.mul(0.8))).div(17.3).add(mid.rg.mul(0.25)));
    const grain = n.sample(xz.div(3.1));
    const wd = info.x;

    // Each slice has its own ground, far enough apart in hue and brightness to read from two kilometres up.
    // stone age: deep wild green, with a little straw in the open
    const stone = mix(color(0x324d16), color(0x597022), smoothstep(0.38, 0.64, big.r)).toVar();
    stone.assign(mix(stone, color(0x8f8a38), smoothstep(0.64, 0.82, mid.r).mul(0.8)));
    stone.assign(mix(stone, color(0x223a10), smoothstep(0.58, 0.82, fine.g).mul(0.85)));
    // ancient: gold sand with wind ripples, green only where the river waters it
    const ripple = sin(xz.x.mul(0.9).add(xz.y.mul(0.55)).add(mid.g.mul(11))).mul(0.5).add(0.5);
    const sand = mix(color(0xdba85f), color(0xedc782), smoothstep(0.35, 0.7, mid.r))
      .mul(ripple.mul(0.07).add(0.965)).mul(big.g.mul(0.16).add(0.92));
    const irrigated = mix(color(0x55702a), color(0x85903c), smoothstep(0.35, 0.65, mid.g));
    const wet = smoothstep(80, 30, wd.add(mid.r.sub(0.5).mul(60)).add(fine.r.sub(0.5).mul(14)));
    const ancient = mix(sand, irrigated, wet);
    // medieval: farmed meadow in patches: lush, grazed, gone to straw, and trodden bare
    const patchA = n.sample(xz.div(163).add(vec2(0.21, 0.83)).add(mid.rg.mul(0.06)));
    const patchB = n.sample(xz.div(64).add(vec2(0.57, 0.11)).add(mid.gr.mul(0.1)));
    const medieval = mix(color(0x74982a), color(0xa3b238), smoothstep(0.34, 0.66, big.r)).toVar();
    medieval.assign(mix(medieval, color(0x56801f), smoothstep(0.48, 0.7, patchA.r).mul(0.85)));
    medieval.assign(mix(medieval, color(0xc4a848), smoothstep(0.6, 0.8, mid.g).mul(0.75)));
    medieval.assign(mix(medieval, color(0xaca850), smoothstep(0.52, 0.74, patchB.g).mul(0.6)));
    medieval.assign(mix(medieval, color(0x8a7442), smoothstep(0.62, 0.76, patchB.r).mul(smoothstep(0.4, 0.6, patchA.g)).mul(0.55)));
    stone.assign(mix(stone, color(0x627624), smoothstep(0.5, 0.72, patchA.g).mul(0.65)));
    stone.assign(mix(stone, color(0x6e5c30), smoothstep(0.64, 0.78, patchB.r).mul(0.55)));
    // industrial: soot and brick dust
    const industrial = mix(color(0x382b25), color(0x57403a), smoothstep(0.35, 0.65, mid.r)).toVar();
    industrial.assign(mix(industrial, color(0x6e4234), smoothstep(0.5, 0.72, big.g).mul(0.75)));
    industrial.assign(mix(industrial, color(0x24201e), smoothstep(0.62, 0.82, fine.g).mul(0.6)));
    // yards paved in stone setts, laid in rows, with darker joints; cinders and standing water between them
    const lay = n.sample(xz.div(88).add(vec2(0.31, 0.57)));
    const cobbled = smoothstep(0.47, 0.52, lay.r).mul(smoothstep(24, 15, p.y)).mul(smoothstep(0.09, 0.045, normalWorldGeometry.y.oneMinus()));
    const turn = vec2(xz.x.mul(0.94).sub(xz.y.mul(0.34)), xz.x.mul(0.34).add(xz.y.mul(0.94)));
    const row = floor(turn.y.div(1.5));
    const cell = vec2(turn.x.div(2.3).add(row.mul(0.5)), turn.y.div(1.5));
    const joint = max(smoothstep(0.13, 0.04, fract(cell.x)), smoothstep(0.18, 0.06, fract(cell.y)));
    const sett = mix(color(0x6a615a), color(0x8a7e72), fract(floor(cell.x).mul(0.37).add(row.mul(0.61)))).mul(joint.mul(-0.5).add(1));
    industrial.assign(mix(industrial, sett, cobbled.mul(0.92)));
    industrial.assign(mix(industrial, color(0x97765c), smoothstep(0.6, 0.66, lay.g).mul(cobbled.oneMinus()).mul(0.7)));
    industrial.assign(mix(industrial, color(0x35404a), smoothstep(0.69, 0.72, patchB.g)));
    // today: cool pale concrete, the odd lawn
    const today = mix(color(0x6a6e70), color(0x86867f), smoothstep(0.4, 0.62, mid.r)).toVar();
    today.assign(mix(today, color(0x58703a), smoothstep(0.56, 0.68, fine.g).mul(0.8)));
    // future: a planned landscape. Deep mown lawns in broad stripes, beds of planting, and pale walks with
    // clean edges in rings and spokes round the centre; paving only close under the tallest towers
    const core = xz.sub(vec2(SITES.futureCore.x, SITES.futureCore.z));
    const reach = length(core);
    const lowland = smoothstep(30, 17, p.y).mul(smoothstep(330, 420, length(xz)));
    const park = smoothstep(430, 380, reach);
    const rings = smoothstep(0.945, 0.962, sin(reach.div(9.5))).mul(lowland).mul(park);
    const spokes = smoothstep(0.986, 0.992, sin(atan(core.y, core.x).mul(7).add(reach.div(70)))).mul(lowland).mul(park);
    const plaza = smoothstep(96, 88, reach).mul(lowland);
    const stripe = smoothstep(0.42, 0.58, fract(xz.x.mul(0.8).add(xz.y.mul(0.6)).div(9)));
    const lawn = mix(color(0x3f7a1e), color(0x5c9a2c), smoothstep(0.38, 0.62, mid.g)).mul(stripe.mul(0.2).add(0.9)).toVar();
    // shrubbery and flower beds
    const beds = n.sample(xz.div(52).add(vec2(0.63, 0.29)));
    const planting = smoothstep(0.66, 0.675, beds.r);
    lawn.assign(mix(lawn, color(0x34641c), planting.mul(0.8)));
    lawn.assign(mix(lawn, color(0x8c7c9c), planting.mul(smoothstep(0.55, 0.6, grain.g)).mul(0.55)));
    // from the whole-disc views the walks, the paving and a paler sage carry, so the slice still reads apart
    const high = smoothstep(320, 900, cameraPosition.y);
    const far = smoothstep(330, 170, reach.add(mid.r.sub(0.5).mul(150))).mul(high).mul(lowland);
    const future = mix(mix(lawn, color(0x94bc78), high.mul(0.42)), color(0xcfcab8), max(max(rings, spokes), max(plaza.mul(0.75), far.mul(0.42)))).toVar();

    // Across a border the two grounds interlock in patches, tongues of one running into the other, instead of
    // fading evenly like paint. (Only the colour: the weights everything else uses are unchanged.)
    const j1 = n.sample(xz.div(41));
    const j2 = n.sample(xz.div(41).add(vec2(0.47, 0.19)));
    const fray = n.sample(xz.div(11.5).add(vec2(0.13, 0.71))).g.sub(0.5);
    const patchy = (w, blob, sign) => {
      const edge = w.mul(w.oneMinus()).mul(4).clamp(0, 1);
      return w.add(blob.sub(0.5).mul(1.35).add(fray.mul(0.8 * sign)).mul(edge)).clamp(0, 1).pow(1.2);
    };
    const s0 = patchy(a.x, j1.r, 1), s1 = patchy(a.y, j2.r, -1), s2 = patchy(a.z, j1.g, 1);
    const s3 = patchy(b.x, j2.g, -1), s4 = patchy(b.y, j1.r, 1), s5 = patchy(b.z, j2.r, -1);
    const total = max(s0.add(s1).add(s2).add(s3).add(s4).add(s5), 0.001);
    const c = stone.mul(s0).add(ancient.mul(s1)).add(medieval.mul(s2))
      .add(industrial.mul(s3)).add(today.mul(s4)).add(future.mul(s5)).div(total).toVar();
    c.mulAssign(fine.r.mul(0.3).add(grain.b.mul(0.18)).add(0.76));
    // close to, the ground breaks into clods, tufts' shadows and bare specks instead of one flat colour
    const near = smoothstep(520, 90, length(p.sub(cameraPosition)));
    const clods = n.sample(vec2(xz.x.mul(0.6).add(xz.y.mul(0.8)), xz.y.mul(0.6).sub(xz.x.mul(0.8))).div(5.7));
    const specks = n.sample(xz.div(1.45).add(clods.rg.mul(0.3)));
    const open = b.y.add(b.z.mul(0.6)).oneMinus();                 // paved and tended ground stays even
    c.mulAssign(mix(float(1), smoothstep(0.26, 0.76, clods.g).mul(0.36).add(0.82), near.mul(open)));
    c.mulAssign(mix(float(1), smoothstep(0.32, 0.7, specks.b).mul(0.34).add(0.83), near.mul(open)));
    c.assign(mix(c, c.mul(vec3(1.34, 1.16, 0.86)), smoothstep(0.64, 0.76, specks.r).mul(smoothstep(0.55, 0.7, clods.r)).mul(near).mul(open).mul(0.75)));

    // bare rock on anything steep, banded in strata
    const slope = normalWorldGeometry.y.oneMinus();
    // only the central massif counts as mountain; grassy hills stay grassy
    const mountain = smoothstep(30, 80, p.y.add(mid.r.sub(0.5).mul(28))).mul(smoothstep(470, 370, length(xz)));
    const rockMask = smoothstep(0.21, 0.35, slope.add(fine.g.sub(0.5).mul(0.11)).add(mountain.mul(0.1))).toVar();
    // beds of rock: thick and thin layers that dip and wander, each its own shade, with a dark undercut
    const across = xz.x.add(xz.y.mul(0.8));
    const dip = n.sample(xz.div(140)).r.mul(16).add(n.sample(xz.div(33)).g.mul(5));
    const bed = p.y.add(dip).div(5.3);
    const layer = fract(floor(bed).mul(0.618).add(floor(bed.mul(2.7)).mul(0.317)));
    const undercut = smoothstep(0.24, 0.02, fract(bed));
    // joints that cross the beds and break them into blocks
    const crack = n.sample(vec2(across.div(23).add(floor(bed).mul(0.137)), p.y.div(60)));
    const cleft = smoothstep(0.055, 0.0, abs(crack.g.sub(0.5)));
    const block = n.sample(vec2(across.div(13), p.y.div(9)));
    const strata = layer.mul(0.7).add(block.r.mul(0.5));
    // the rock keeps its slice's colour, so the six wedges run all the way in to the summit
    const rockBase = mix(color(0x8a7c6c), color(0x6c635b), smoothstep(0.35, 0.65, mid.g)).toVar();
    rockBase.assign(mix(rockBase, color(0x6d6e52), a.x.mul(0.65)));
    rockBase.assign(mix(rockBase, color(0xd09a5c), a.y));
    rockBase.assign(mix(rockBase, color(0xa39a74), a.z.mul(0.75)));
    rockBase.assign(mix(rockBase, color(0x5a4e48), b.x.mul(0.7)));
    rockBase.assign(mix(rockBase, color(0x969aa0), b.y.mul(0.8)));
    rockBase.assign(mix(rockBase, color(0xdcdcd2), b.z.mul(0.75)));
    const rock = rockBase.mul(strata.mul(0.34).add(0.76)).mul(undercut.mul(-0.12).add(1)).mul(cleft.mul(-0.14).add(1))
      .mul(grain.r.mul(0.24).add(0.88)).toVar();
    // broad buttresses catching the light, shaded gullies between them
    const gn = normalWorldGeometry;
    const wz = gn.z.mul(gn.z), wx = gn.x.mul(gn.x);
    const ribHere = rib(p.x, p.y).mul(wz).add(rib(p.z, p.y).mul(wx)).div(wz.add(wx).add(0.001));
    rock.mulAssign(smoothstep(0.42, 0.98, ribHere).mul(0.44).add(0.76));
    // scrub and grass catch on the ledges
    const ledge = smoothstep(0.5, 0.3, slope).mul(smoothstep(0.54, 0.62, n.sample(xz.div(19)).g)).mul(smoothstep(110, 75, p.y));
    rock.assign(mix(rock, mix(color(0x3c5018), color(0x66702a), grain.g), ledge.mul(b.x.mul(0.6).oneMinus()).mul(a.y.mul(0.85).oneMinus()).mul(0.85)));
    c.assign(mix(c, rock, rockMask));
    // snow on the crown of the mountain
    // it lies deep in the gullies and thins to streaks on the ribs
    const gully = n.sample(vec2(atan(xz.y, xz.x).mul(3.1), p.y.div(190))).g.sub(0.5);
    const snow = smoothstep(112, 128, p.y.add(mid.r.sub(0.5).mul(30)).add(fine.r.sub(0.5).mul(14)).add(gully.mul(120)))
      .mul(smoothstep(0.6, 0.36, slope.add(grain.g.sub(0.5).mul(0.2)).add(undercut.mul(0.12))));
    c.assign(mix(c, vec3(0.86, 0.88, 0.93), snow));

    // river banks: sand and shingle in the wild, a stone quay in the cities
    const city = b.x.add(b.y).add(b.z);
    const bank = smoothstep(8.5, 3.0, wd.add(fine.r.sub(0.5).mul(7)));
    const bankColor = mix(mix(color(0xcbb290), color(0xa08a68), grain.r), color(0x9b9389).mul(grain.b.mul(0.2).add(0.9)), city);
    c.assign(mix(c, bankColor, bank));
    // and a dark wet margin where the water laps it
    const lap = smoothstep(3.2, 0.7, wd.add(grain.g.sub(0.5).mul(2.2)));
    c.assign(mix(c, mix(c.mul(vec3(0.46, 0.43, 0.34)), color(0x3c3c1c), city.oneMinus().mul(0.3)), lap.mul(city.mul(-0.7).add(1))));

    // whatever the eras painted: fields, roads, squares
    const muv = xz.add(EXTENT).div(EXTENT * 2);
    const m = map.sample(muv);
    const painted = sRGBTransferEOTF(m.rgb.div(max(m.a, 0.004)));
    c.assign(mix(c, painted.mul(grain.b.mul(0.2).add(fine.r.mul(0.14)).add(0.83)), m.a.mul(rockMask.oneMinus())));

    // wet edge and river bed
    const damp = smoothstep(0.75, 0.12, p.y);
    c.mulAssign(damp.mul(-0.38).add(1));
    c.assign(mix(c, color(0x4c4630), smoothstep(0.05, -1.2, p.y)));
    // gravel bars standing out of the river: pale, speckled with pebbles, dark only where the water laps them
    const shoal = smoothstep(-1.6, -3.4, wd).mul(smoothstep(0.16, 0.4, p.y.add(fine.r.sub(0.5).mul(0.16))));
    const pebble = n.sample(xz.div(3.7)).g;
    const gravel = mix(color(0xb4aa92), color(0xcfc4aa), smoothstep(0.35, 0.65, fine.g)).mul(smoothstep(0.3, 0.7, pebble).mul(0.55).add(0.68));
    c.assign(mix(c, gravel, shoal));
    return c.mul(info.y);
  });

  mat.colorNode = surface();
  mat.roughnessNode = mix(float(0.93), float(0.3), max(smoothstep(0.7, 0.05, positionWorld.y), smoothstep(2.4, 0.6, info.x).mul(0.85)));
  mat.normalNode = Fn(() => {
    const p = positionWorld;
    const steep = smoothstep(0.1, 0.3, normalWorldGeometry.y.oneMinus());
    const flat = vec2(p.x.add(p.y.mul(0.7)), p.z.sub(p.y.mul(0.6)));
    // Two unrelated reads tilt the normal directly (differencing an 8-bit height bands). Grass and rock use fixed
    // scales and are blended: a scale that varies with slope sweeps the UVs and draws rings across the hills.
    const tilt = (scale) => {
      const q = flat.div(scale);
      return vec2(n.sample(q).g, n.sample(q.add(vec2(0.43, 0.71))).g).sub(0.5);
    };
    const t = mix(tilt(7).mul(0.55), tilt(23).mul(1.1).add(tilt(6).mul(0.6)), steep);
    const near = smoothstep(750, 90, length(p.sub(cameraPosition)));
    // capped, or a cliff turned from the sun catches it in bright patches
    const bump = clamp(vec3(t.x, 0, t.y).mul(near.mul(0.75).add(0.25)), -0.42, 0.42);
    // relief on the faces: ribs and gullies running down them, a ledge at the lip of every bed
    const gn = normalWorldGeometry;
    const face = smoothstep(0.18, 0.34, gn.y.oneMinus());
    const alongX = rib(p.x.add(1.7), p.y).sub(rib(p.x.sub(1.7), p.y)).mul(gn.z.mul(gn.z));
    const alongZ = rib(p.z.add(1.7), p.y).sub(rib(p.z.sub(1.7), p.y)).mul(gn.x.mul(gn.x));
    const dip = n.sample(p.xz.div(140)).r.mul(16).add(n.sample(p.xz.div(33)).g.mul(5));
    const bed = p.y.add(dip).div(5.3);
    const s = fract(bed);
    const hard = smoothstep(0.34, 0.62, n.sample(vec2(p.x.add(p.z.mul(0.8)).div(90), floor(bed).mul(0.217))).r);
    const lip = smoothstep(0.4, 0.56, s).mul(smoothstep(0.82, 0.64, s)).mul(0.85).sub(smoothstep(0.22, 0.03, s).mul(0.55)).mul(hard);
    const relief = clamp(vec3(alongX.mul(-2.3), lip, alongZ.mul(-2.3)), -0.7, 0.7);
    return transformNormalToView(normalize(gn.add(bump.mul(face.mul(-0.5).add(1))).add(relief.mul(face))));
  })();
  return mat;
}

export async function createTerrain({ scene, noise, groundMap, quality, progress }) {
  const material = createGroundMaterial({ noise, groundMap });
  const group = new THREE.Group();
  group.name = 'terrain';
  const levels = quality.terrainLevels;                // [quads, switch distance]
  let done = 0;
  for (let cz = 0; cz < CHUNKS; cz++) {
    for (let cx = 0; cx < CHUNKS; cx++) {
      const x0 = -EXTENT + cx * SIZE, z0 = -EXTENT + cz * SIZE;
      const nx = Math.max(x0, Math.min(0, x0 + SIZE)), nz = Math.max(z0, Math.min(0, z0 + SIZE));
      done++;
      if (Math.hypot(nx, nz) > R - 1) continue;        // wholly off the disc
      const midX = x0 + SIZE / 2, midZ = z0 + SIZE / 2;
      const lod = new THREE.LOD();
      lod.position.set(midX, 0, midZ);
      for (const [quads, distance] of levels) {
        const mesh = new THREE.Mesh(buildChunk(cx, cz, quads, Math.max(2.5, SIZE / quads), midX, midZ), material);
        mesh.receiveShadow = true;
        mesh.castShadow = true;
        lod.addLevel(mesh, distance);
      }
      group.add(lod);
    }
    if (progress) await progress(done / (CHUNKS * CHUNKS));
  }
  scene.add(group);
  return { group, material };
}
