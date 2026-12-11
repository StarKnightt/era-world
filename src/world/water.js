// River, canals and harbour: one flat disc at the water line. It reflects the same sky as everything else,
// shows the bed where it is shallow, and takes a different colour in each era (silty, clear, sooty, deep blue).
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, texture, positionWorld, cameraPosition, vec2, vec3, float, color, mix, smoothstep, max, dot,
  normalize, reflect, pow, abs, length, atan, transformNormalToView, fract,
} from 'three/tsl';
import { R, EXTENT, HEIGHT, HN, eraWeights, polar } from './layout.js';

// deep colour, shallow colour for each era
const TINT = [
  [0x24544c, 0x7d8050], [0x3f5c38, 0x948650], [0x2a5550, 0x75805a],
  [0x4a4030, 0x7a6644], [0x14486a, 0x4e8584], [0x0c5c6e, 0x5cb0a0],
];

function bearingTint(which) {
  const n = 512;
  const data = new Uint8Array(n * 4);
  const W = new Float32Array(6);
  const c = new THREE.Color(), out = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const [x, z] = polar((i / n) * 360, 700);
    eraWeights(x, z, W);
    out.setRGB(0, 0, 0);
    for (let e = 0; e < 6; e++) { c.setHex(TINT[e][which]); out.r += c.r * W[e]; out.g += c.g * W[e]; out.b += c.b * W[e]; }
    out.convertLinearToSRGB();
    data.set([out.r * 255, out.g * 255, out.b * 255, 255], i * 4);
  }
  const t = new THREE.DataTexture(data, n, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export function createHeightTexture() {
  const data = new Uint16Array(HN * HN);
  for (let i = 0; i < data.length; i++) data[i] = THREE.DataUtils.toHalfFloat(HEIGHT[i]);
  const t = new THREE.DataTexture(data, HN, HN, THREE.RedFormat, THREE.HalfFloatType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export function createWater({ scene, sky, noise, heightTexture }) {
  const n = texture(noise);
  const heights = texture(heightTexture);
  const deepMap = texture(bearingTint(0));
  const shallowMap = texture(bearingTint(1));
  const time = sky.u.time;

  const huv = (xz) => xz.add(EXTENT).div(EXTENT * 2).mul(HN - 1).add(0.5).div(HN);

  const waveNormal = Fn(() => {
    const p = positionWorld.xz;
    const e = float(0.018);
    const layer = (scale, vx, vz) => {
      const q = p.div(scale).add(vec2(time.mul(vx), time.mul(vz)));
      const h = n.sample(q).g;
      return vec2(h.sub(n.sample(q.add(vec2(e, 0))).g), h.sub(n.sample(q.add(vec2(0, e))).g));
    };
    const near = smoothstep(1400, 120, length(positionWorld.sub(cameraPosition)));
    const slope = layer(float(53), 0.008, 0.005).mul(0.42)
      .add(layer(float(19), -0.012, 0.015).mul(near.mul(0.2).add(0.12)))
      .add(layer(float(7.1), 0.027, -0.021).mul(near.mul(0.2)));
    return normalize(vec3(slope.x, 1.0, slope.y));
  });

  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0, roughness: 0.22 });
  const N = waveNormal();
  const V = normalize(cameraPosition.sub(positionWorld));
  const ground = heights.sample(huv(positionWorld.xz)).r;
  const depth = max(ground.negate(), 0);
  // a little more mirror than physics: from a drone a river reads as sky
  const fresnel = pow(max(dot(N, V), 0).oneMinus(), 3.4).mul(0.9).add(0.1);
  const bearingU = fract(atan(positionWorld.x, positionWorld.z.negate()).div(Math.PI * 2));

  mat.colorNode = Fn(() => {
    const u = vec2(bearingU, 0.5);
    const deep = deepMap.sample(u).rgb;
    const shallow = shallowMap.sample(u).rgb;
    const body = mix(shallow, deep, smoothstep(0.15, 2.6, depth)).toVar();
    // silt swirls
    const swirl = n.sample(positionWorld.xz.div(95).add(time.mul(0.0023))).r;
    body.mulAssign(swirl.mul(0.34).add(0.83));
    const foam = smoothstep(0.32, 0.02, depth).mul(smoothstep(0.52, 0.75, n.sample(positionWorld.xz.div(9).add(time.mul(0.021))).g));
    return mix(body.mul(fresnel.oneMinus()), vec3(0.75, 0.73, 0.68), foam.mul(0.6));
  })();

  mat.emissiveNode = Fn(() => {
    const r = reflect(V.negate(), N).toVar();
    const up = vec3(r.x, abs(r.y).add(0.015), r.z);
    const refl = sky.skyReflect(normalize(up)).toVar();
    // low reflections meet the far bank, not open sky
    const bank = smoothstep(2.2, 0.2, depth).mul(smoothstep(0.32, 0.05, r.y));
    refl.assign(mix(refl, refl.mul(vec3(0.28, 0.3, 0.2)), bank));
    const h = normalize(V.add(sky.u.discDir));
    const glint = pow(max(dot(N, h), 0), 1400).mul(18);
    return refl.mul(fresnel).mul(1.12).add(sky.u.sunColor.mul(glint));
  })();
  mat.normalNode = transformNormalToView(N);
  mat.envNode = color(0x000000);

  const geo = new THREE.RingGeometry(0.1, R - 0.4, 360, 24);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'water';
  scene.add(mesh);
  return { mesh };
}
