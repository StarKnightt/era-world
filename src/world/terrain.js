// The land: square chunks with three levels of detail, clipped to the disc, and one material that knows which
// era it is standing in (weights are baked per vertex), where the water is and how steep the ground is.
import * as THREE from 'three/webgpu';
import {
  Fn, attribute, texture, positionWorld, normalWorldGeometry, cameraPosition, vec2, vec3, float, color, mix,
  smoothstep, max, abs, sin, atan, length, normalize, transformNormalToView, sRGBTransferEOTF, clamp,
} from 'three/tsl';
import { R, EXTENT, SITES, heightAt, eraWeights, waterDistance } from './layout.js';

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
    eraWeights(x, z, W);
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
    // medieval: bright farmed meadow
    const medieval = mix(color(0x74982a), color(0xa3b238), smoothstep(0.34, 0.66, big.r)).toVar();
    medieval.assign(mix(medieval, color(0xc4a848), smoothstep(0.6, 0.8, mid.g).mul(0.75)));
    // industrial: soot and brick dust
    const industrial = mix(color(0x382b25), color(0x57403a), smoothstep(0.35, 0.65, mid.r)).toVar();
    industrial.assign(mix(industrial, color(0x6e4234), smoothstep(0.5, 0.72, big.g).mul(0.75)));
    industrial.assign(mix(industrial, color(0x24201e), smoothstep(0.62, 0.82, fine.g).mul(0.6)));
    // today: cool pale concrete, the odd lawn
    const today = mix(color(0x6a6e70), color(0x86867f), smoothstep(0.4, 0.62, mid.r)).toVar();
    today.assign(mix(today, color(0x58703a), smoothstep(0.56, 0.68, fine.g).mul(0.8)));
    // future: a planned landscape. Mint-green gardens, thin white walks in rings and spokes round the centre,
    // and broad pale terraces under the towers
    const core = xz.sub(vec2(SITES.futureCore.x, SITES.futureCore.z));
    const reach = length(core);
    const rings = smoothstep(0.86, 0.95, sin(reach.div(11).add(big.g.mul(3))));
    const spokes = smoothstep(0.985, 0.997, sin(atan(core.y, core.x).mul(11).add(reach.div(130))));
    const plaza = smoothstep(330, 170, reach.add(mid.r.sub(0.5).mul(150)));
    const lawn = mix(color(0x5e9440), color(0x98c070), smoothstep(0.38, 0.62, mid.g));
    // mown beds, so the lawns have the grain of a tended park rather than one flat green
    const garden = mix(lawn, color(0x4a7c34), smoothstep(0.55, 0.62, fine.r).mul(0.55));
    // from drone height it is mostly lawn; from the whole-disc views the pale terraces and a silver-sage planting
    // carry, so the slice reads white-green and cannot be mistaken for the farms or the wild valley
    const high = smoothstep(320, 900, cameraPosition.y);
    const paved = plaza.mul(mix(float(0.3), float(0.74), high));
    const future = mix(mix(garden, color(0xb9d2b0), high.mul(0.55)), color(0xdcdccc), max(max(rings, spokes).mul(0.9), paved)).toVar();

    const c = stone.mul(a.x).add(ancient.mul(a.y)).add(medieval.mul(a.z))
      .add(industrial.mul(b.x)).add(today.mul(b.y)).add(future.mul(b.z)).toVar();
    c.mulAssign(fine.r.mul(0.3).add(grain.b.mul(0.18)).add(0.76));

    // bare rock on anything steep, banded in strata
    const slope = normalWorldGeometry.y.oneMinus();
    // only the central massif counts as mountain; grassy hills stay grassy
    const mountain = smoothstep(30, 80, p.y.add(mid.r.sub(0.5).mul(28))).mul(smoothstep(470, 370, length(xz)));
    const rockMask = smoothstep(0.21, 0.35, slope.add(fine.g.sub(0.5).mul(0.11)).add(mountain.mul(0.1))).toVar();
    const strata = n.sample(vec2(xz.x.add(xz.y).div(310), p.y.div(23))).g;
    const streak = n.sample(vec2(xz.x.sub(xz.y).div(21), p.y.div(140))).r;
    // the rock keeps its slice's colour, so the six wedges run all the way in to the summit
    const rockBase = mix(color(0x8a7c6c), color(0x6c635b), smoothstep(0.35, 0.65, mid.g)).toVar();
    rockBase.assign(mix(rockBase, color(0x6d6e52), a.x.mul(0.65)));
    rockBase.assign(mix(rockBase, color(0xd09a5c), a.y));
    rockBase.assign(mix(rockBase, color(0xa39a74), a.z.mul(0.75)));
    rockBase.assign(mix(rockBase, color(0x5a4e48), b.x.mul(0.7)));
    rockBase.assign(mix(rockBase, color(0x969aa0), b.y.mul(0.8)));
    rockBase.assign(mix(rockBase, color(0xdcdcd2), b.z.mul(0.75)));
    const rock = rockBase.mul(strata.mul(0.55).add(0.72)).mul(streak.mul(0.35).add(0.82)).mul(grain.r.mul(0.24).add(0.88));
    c.assign(mix(c, rock, rockMask));
    // snow on the crown of the mountain
    const snow = smoothstep(108, 140, p.y.add(mid.r.sub(0.5).mul(40)).add(fine.r.sub(0.5).mul(16)))
      .mul(smoothstep(0.52, 0.28, slope.add(grain.g.sub(0.5).mul(0.2))));
    c.assign(mix(c, vec3(0.86, 0.88, 0.93), snow));

    // river banks: sand and shingle in the wild, a stone quay in the cities
    const city = b.x.add(b.y).add(b.z);
    const bank = smoothstep(8.5, 3.0, wd.add(fine.r.sub(0.5).mul(7)));
    const bankColor = mix(mix(color(0xcbb290), color(0xa08a68), grain.r), color(0x9b9389).mul(grain.b.mul(0.2).add(0.9)), city);
    c.assign(mix(c, bankColor, bank));

    // whatever the eras painted: fields, roads, squares
    const muv = xz.add(EXTENT).div(EXTENT * 2);
    const m = map.sample(muv);
    const painted = sRGBTransferEOTF(m.rgb.div(max(m.a, 0.004)));
    c.assign(mix(c, painted.mul(grain.b.mul(0.2).add(fine.r.mul(0.14)).add(0.83)), m.a.mul(rockMask.oneMinus())));

    // wet edge and river bed
    const damp = smoothstep(0.75, 0.12, p.y);
    c.mulAssign(damp.mul(-0.38).add(1));
    c.assign(mix(c, color(0x4c4630), smoothstep(0.05, -1.2, p.y)));
    return c.mul(info.y);
  });

  mat.colorNode = surface();
  mat.roughnessNode = mix(float(0.93), float(0.42), smoothstep(0.7, 0.05, positionWorld.y));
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
    const t = mix(tilt(7).mul(0.55), tilt(23).mul(0.8), steep);
    const near = smoothstep(750, 90, length(p.sub(cameraPosition)));
    // capped, or a cliff turned from the sun catches it in bright patches
    const bump = clamp(vec3(t.x, 0, t.y).mul(near.mul(0.75).add(0.25)), -0.32, 0.32);
    return transformNormalToView(normalize(normalWorldGeometry.add(bump)));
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
