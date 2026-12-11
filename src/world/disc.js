// What makes it a disc: the cliff around the rim, the rock underneath it that tapers away into the clouds,
// and the river falling off the edge.
import * as THREE from 'three/webgpu';
import {
  Fn, attribute, texture, positionWorld, normalWorldGeometry, vec2, vec3, vec4, float, color, mix, smoothstep, uv,
  atan, pow, max,
} from 'three/tsl';
import { R, RIVER, heightAt, eraWeights, polar, bearing } from './layout.js';
import { overClouds } from '../render/pipeline.js';
import { fbm2, ridged2, lerp, clamp, smooth, DEG } from '../core/math.js';

const SEG = 1080;
const DEPTHS = [0, 1.6, 4, 7, 11, 15, 20, 26, 32, 39, 47, 56, 66, 77, 89, 102, 116, 132, 150, 172, 198, 230, 268, 315, 372, 440, 515, 590];

// topsoil and rock for each era
const SOIL = [0x59612a, 0xc29c68, 0x5c6a2a, 0x6a5a45, 0x6e7048, 0x4c7030];
const ROCK = [0x86776a, 0xb48c62, 0x93877a, 0x76685c, 0x84796e, 0x8c8478];

function rimGeometry() {
  const rows = DEPTHS.length;
  const pos = new Float32Array((SEG + 1) * rows * 3);
  const col = new Float32Array((SEG + 1) * rows * 3);
  const info = new Float32Array((SEG + 1) * rows * 2);       // metres below the top, arc length
  const W = new Float32Array(6);
  const c = new THREE.Color(), rock = new THREE.Color(), soil = new THREE.Color(), t = new THREE.Color();
  for (let i = 0; i <= SEG; i++) {
    const deg = ((i % SEG) / SEG) * 360;
    const [ex, ez] = polar(deg, R);
    const top = heightAt(ex * 0.9995, ez * 0.9995);
    eraWeights(ex * 0.98, ez * 0.98, W);
    rock.setRGB(0, 0, 0); soil.setRGB(0, 0, 0);
    for (let e = 0; e < 6; e++) {
      t.setHex(ROCK[e]); rock.r += t.r * W[e]; rock.g += t.g * W[e]; rock.b += t.b * W[e];
      t.setHex(SOIL[e]); soil.r += t.r * W[e]; soil.g += t.g * W[e]; soil.b += t.b * W[e];
    }
    const arc = deg * DEG * R;
    // wrap the noise around the circle so there is no seam
    const cx = Math.sin(deg * DEG), cz = -Math.cos(deg * DEG);
    for (let j = 0; j < rows; j++) {
      const d = DEPTHS[j];
      const taper = Math.pow(d / 600, 1.9) * 900;
      const buttress = fbm2(cx * 11 + d / 260, cz * 11 - d / 310, 4, 71) * 48;
      const ledge = (ridged2(cx * 31 + d / 90, cz * 31 + d / 17, 3, 73) - 0.45) * 20;
      const spur = (ridged2(cx * 64, cz * 64 + d / 120, 2, 75) - 0.4) * 13;
      const grow = smooth(0, 24, d);
      const radius = R + 0.3 - taper + (buttress + ledge + spur) * grow - smooth(0, 3, d) * 1.2;
      const y = j === 0 ? top + 0.05 : top - d - (fbm2(cx * 40, cz * 40, 2, 77) * 5) * grow;
      const k = (i * rows + j);
      pos.set([cx * radius, y, cz * radius], k * 3);
      c.copy(rock);
      const topsoil = 1 - smooth(1.5, 7 + fbm2(cx * 90, cz * 90, 2, 79) * 6, d);
      c.lerp(soil, clamp(topsoil));
      col.set([c.r, c.g, c.b], k * 3);
      info.set([d, arc], k * 2);
    }
  }
  const index = [];
  for (let i = 0; i < SEG; i++) {
    for (let j = 0; j < rows - 1; j++) {
      const a = i * rows + j, b = (i + 1) * rows + j;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('info', new THREE.BufferAttribute(info, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Where the river reaches the edge. */
export function waterfallSpot() {
  let best = RIVER[RIVER.length - 1];
  for (const p of RIVER) if (Math.abs(Math.hypot(p.x, p.z) - R) < Math.abs(Math.hypot(best.x, best.z) - R) && p.s > 500) best = p;
  return { deg: bearing(best.x, best.z), width: best.w };
}

export function createDisc({ scene, sky, noise }) {
  const n = texture(noise);
  const group = new THREE.Group();
  group.name = 'disc';

  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
  const info = attribute('info', 'vec2');
  mat.colorNode = Fn(() => {
    const base = attribute('color', 'vec3');
    const y = positionWorld.y;
    const arc = info.y;
    const wob = n.sample(vec2(arc.div(530), y.div(700))).r.mul(22);
    const strata = n.sample(vec2(arc.div(900), y.add(wob).div(61))).g;
    const fine = n.sample(vec2(arc.div(160), y.add(wob).div(11))).g;
    const crack = n.sample(vec2(arc.div(31), y.div(260))).r;
    const grain = n.sample(vec2(arc.div(7.1), y.div(5.3))).b;
    const c = base.mul(strata.mul(0.72).add(0.62)).mul(fine.mul(0.34).add(0.82))
      .mul(smoothstep(0.2, 0.5, crack).mul(0.38).add(0.68)).mul(grain.mul(0.22).add(0.89)).toVar();
    // pale and rusty bands
    c.assign(mix(c, c.mul(vec3(1.35, 1.17, 0.95)), smoothstep(0.62, 0.75, strata)));
    // vegetation clinging to the ledges
    const ledge = smoothstep(0.35, 0.75, normalWorldGeometry.y);
    const moss = ledge.mul(smoothstep(0.42, 0.62, n.sample(vec2(arc.div(120), y.div(45))).r)).mul(smoothstep(150, 20, info.x));
    c.assign(mix(c, color(0x3f5322), moss));
    return c;
  })();
  const cliff = new THREE.Mesh(rimGeometry(), mat);
  cliff.receiveShadow = true;
  cliff.name = 'cliff';
  group.add(cliff);

  // ---- the waterfall
  const fall = waterfallSpot();
  const NW = 28, NH = 80;
  const pos = [], uvs = [], index = [];
  for (let j = 0; j <= NH; j++) {
    const t = j / NH;
    const drop = 330 * Math.pow(t, 1.7);
    const out = R - 1.5 + 46 * Math.sqrt(t) + (j === 0 ? -3 : 0);
    const spread = fall.width * (1 + t * 0.9);
    for (let i = 0; i <= NW; i++) {
      const s = i / NW - 0.5;
      const deg = fall.deg + (s * spread) / R / DEG;
      const bulge = (1 - 4 * s * s) * 7 * Math.sqrt(t);
      const [x, z] = polar(deg, out + bulge);
      pos.push(x, 0.25 - drop, z);
      uvs.push(i / NW, t);
    }
  }
  for (let j = 0; j < NH; j++) {
    for (let i = 0; i < NW; i++) {
      const a = j * (NW + 1) + i, b = a + NW + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  wg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  wg.setIndex(index);
  const wm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const time = sky.u.time;
  wm.colorNode = Fn(() => {
    const u = uv();
    const t = u.y;
    const fallSpeed = pow(max(t, 0.001), 0.6);
    const a = n.sample(vec2(u.x.mul(2.4), fallSpeed.mul(1.7).sub(time.mul(0.34)))).g;
    const b = n.sample(vec2(u.x.mul(6.1).add(0.3), fallSpeed.mul(3.1).sub(time.mul(0.52)))).r;
    const streak = smoothstep(0.28, 0.72, a.mul(0.55).add(b.mul(0.45)));
    const edge = smoothstep(0.0, 0.16, u.x).mul(smoothstep(1.0, 0.84, u.x));
    const alpha = edge.mul(mix(float(0.92), streak, smoothstep(0.02, 0.45, t))).mul(smoothstep(1.0, 0.45, t));
    const lit = mix(sky.u.cloudTop.mul(1.1), sky.u.cloudSun.mul(1.25), streak);
    return vec4(lit, alpha);
  })();
  const water = new THREE.Mesh(wg, overClouds(wm));
  water.name = 'waterfall';
  group.add(water);

  scene.add(group);
  const [fx, fz] = polar(fall.deg, R + 40);
  return { group, fall: { ...fall, x: fx, z: fz } };
}
