// Smoke, steam, dust and spray. Each puff is a soft card whose whole life is a function of time, computed the
// same way on the GPU (to draw it) and in JS (to prove none ever comes near the lens).
import * as THREE from 'three/webgpu';
import {
  Fn, attribute, uniform, texture, uv, vec2, vec3, vec4, float, fract, sin, cos, mix, smoothstep, pow, max, dot,
  length, normalize, cameraProjectionMatrix, cameraViewMatrix, cameraPosition, varying, positionGeometry,
} from 'three/tsl';
import { Rng, fract as jsFract } from '../core/math.js';
import { overClouds } from '../render/pipeline.js';

// life s, rise m, size start/end m, opacity, sunlit colour, shaded colour, puffs, wind multiplier
export const KINDS = {
  campfire: { life: 12, rise: 34, s0: 0.9, s1: 8, alpha: 0.25, lit: 0xc2bbb0, dark: 0x787a84, count: 78, wind: 0.42 },
  chimney: { life: 11, rise: 17, s0: 0.5, s1: 4.6, alpha: 0.34, lit: 0xe4d8c8, dark: 0x9a96a0, count: 22, wind: 0.9 },
  factory: { life: 22, rise: 68, s0: 2.6, s1: 23, alpha: 0.5, lit: 0xcdb59a, dark: 0x5f5a5e, count: 60, wind: 1.35 },
  factoryPale: { life: 18, rise: 54, s0: 2.2, s1: 18, alpha: 0.46, lit: 0xf2e6d4, dark: 0x9d9aa2, count: 48, wind: 1.3 },
  steam: { life: 6, rise: 15, s0: 1.2, s1: 7.5, alpha: 0.62, lit: 0xfff6ea, dark: 0xb9bccb, count: 26, wind: 1.0 },
  dust: { life: 12, rise: 7, s0: 2.5, s1: 13, alpha: 0.2, lit: 0xe8c799, dark: 0xb59a78, count: 20, wind: 1.4 },
  mist: { life: 13, rise: 55, s0: 12, s1: 52, alpha: 0.34, lit: 0xf6eee4, dark: 0xaab6cc, count: 42, wind: 0.5 },
};
const WIND = [4.2, 1.7];                 // metres per second, x and z

/** Where puff `i` of an emitter is at time t (centre, size). */
export function puffAt(e, i, t) {
  const k = KINDS[e.kind];
  const seed = e.seeds[i];
  const age = jsFract(t / (k.life * e.scaleLife) + (i + seed * 0.7) / e.count);
  const secs = age * k.life * e.scaleLife;
  // a trail is born wherever its chimney was at that moment
  const from = e.at ? e.at(t - secs) : null;
  const ex = from ? from[0] : e.x, ey = from ? from[1] : e.y, ez = from ? from[2] : e.z;
  const up = k.rise * e.scale * (1 - Math.pow(1 - age, 1.7));
  const swirl = (1 + age * 5) * e.scale;
  const x = ex + WIND[0] * k.wind * secs * (0.35 + age * 0.65) + Math.sin(seed * 37 + t * 0.45 + age * 7) * swirl;
  const y = ey + up + Math.sin(seed * 91 + t * 0.3) * age * 2 * e.scale;
  const z = ez + WIND[1] * k.wind * secs * (0.35 + age * 0.65) + Math.cos(seed * 53 + t * 0.4 + age * 6) * swirl;
  const size = (k.s0 + (k.s1 - k.s0) * Math.pow(age, 0.75)) * e.scale * (0.75 + seed * 0.5);
  return { x, y, z, size, age };
}

export function createSmoke({ scene, sky, noise }) {
  const emitters = [];
  function add(kind, x, y, z, scale = 1, density = 1) {
    const k = KINDS[kind];
    const count = Math.max(6, Math.round(k.count * density));
    const rng = new Rng(emitters.length * 7919 + 13);
    emitters.push({ kind, x, y, z, scale, count, scaleLife: rng.range(0.9, 1.12), seeds: Array.from({ length: count }, () => rng.next()) });
  }

  /** Smoke from a moving chimney: `at(t)` returns its position at time t. */
  function trail(kind, at, scale = 1, density = 1) {
    add(kind, 0, 0, 0, scale, density);
    emitters[emitters.length - 1].at = at;
  }

  let mesh = null;
  let originAttr = null;
  const trails = [];
  function update(t) {
    for (const { e, start } of trails) {
      const life = KINDS[e.kind].life * e.scaleLife;
      for (let i = 0; i < e.count; i++) {
        const age = jsFract(t / life + (i + e.seeds[i] * 0.7) / e.count);
        const p = e.at(t - age * life);
        originAttr.array.set([p[0], p[1], p[2], e.scale], (start + i) * 4);
      }
    }
    if (trails.length) originAttr.needsUpdate = true;
  }

  function build() {
    const total = emitters.reduce((a, e) => a + e.count, 0);
    const origin = new Float32Array(total * 4);      // xyz, scale
    const motion = new Float32Array(total * 4);      // phase, seed, life, rise
    const shape = new Float32Array(total * 4);       // size0, size1, opacity, wind
    const lit = new Float32Array(total * 3), dark = new Float32Array(total * 3);
    let n = 0;
    const c = new THREE.Color();
    for (const e of emitters) {
      const k = KINDS[e.kind];
      if (e.at) trails.push({ e, start: n });
      for (let i = 0; i < e.count; i++, n++) {
        origin.set([e.x, e.y, e.z, e.scale], n * 4);
        motion.set([(i + e.seeds[i] * 0.7) / e.count, e.seeds[i], k.life * e.scaleLife, k.rise], n * 4);
        shape.set([k.s0, k.s1, k.alpha, k.wind], n * 4);
        c.setHex(k.lit); lit.set([c.r, c.g, c.b], n * 3);
        c.setHex(k.dark); dark.set([c.r, c.g, c.b], n * 3);
      }
    }
    const base = new THREE.PlaneGeometry(2, 2);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.attributes.position);
    g.setAttribute('uv', base.attributes.uv);
    originAttr = new THREE.InstancedBufferAttribute(origin, 4);
    originAttr.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('origin', originAttr);
    g.setAttribute('motion', new THREE.InstancedBufferAttribute(motion, 4));
    g.setAttribute('shape', new THREE.InstancedBufferAttribute(shape, 4));
    g.setAttribute('lit', new THREE.InstancedBufferAttribute(lit, 3));
    g.setAttribute('shade', new THREE.InstancedBufferAttribute(dark, 3));
    g.instanceCount = total;

    const time = sky.u.time;
    const o = attribute('origin', 'vec4');
    const m = attribute('motion', 'vec4');
    const s = attribute('shape', 'vec4');
    const age = fract(time.div(m.z).add(m.x));
    const secs = age.mul(m.z);
    const seed = m.y;
    const swirl = age.mul(5).add(1).mul(o.w);
    const drift = secs.mul(age.mul(0.65).add(0.35)).mul(s.w);
    const center = vec3(
      o.x.add(drift.mul(WIND[0])).add(sin(seed.mul(37).add(time.mul(0.45)).add(age.mul(7))).mul(swirl)),
      o.y.add(m.w.mul(o.w).mul(float(1).sub(pow(age.oneMinus(), 1.7)))).add(sin(seed.mul(91).add(time.mul(0.3))).mul(age).mul(2).mul(o.w)),
      o.z.add(drift.mul(WIND[1])).add(cos(seed.mul(53).add(time.mul(0.4)).add(age.mul(6))).mul(swirl)),
    );
    const size = mix(s.x, s.y, pow(age, 0.75)).mul(o.w).mul(seed.mul(0.5).add(0.75));
    const vCenter = varying(center, 'vSmokeCenter');
    const vAge = varying(age, 'vSmokeAge');
    const vSeed = varying(seed, 'vSmokeSeed');
    const vOpacity = varying(s.z, 'vSmokeOpacity');
    const vLit = varying(attribute('lit', 'vec3'), 'vSmokeLit');
    const vShade = varying(attribute('shade', 'vec3'), 'vSmokeShade');
    const vSize = varying(size, 'vSmokeSize');

    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    mat.vertexNode = Fn(() => {
      const view = cameraViewMatrix.mul(vec4(center, 1));
      const corner = positionGeometry.xy.mul(size);
      return cameraProjectionMatrix.mul(vec4(view.xy.add(corner), view.z, 1));
    })();
    const n2 = texture(noise);
    mat.colorNode = Fn(() => {
      const p = uv().sub(0.5).mul(2);
      const spin = vSeed.mul(40).add(vAge.mul(vSeed.sub(0.5).mul(2.4)));
      const rp = vec2(p.x.mul(cos(spin)).sub(p.y.mul(sin(spin))), p.x.mul(sin(spin)).add(p.y.mul(cos(spin))));
      const a = n2.sample(rp.mul(0.19).add(vSeed.mul(7.7)).add(vAge.mul(0.12))).r;
      const b = n2.sample(rp.mul(0.43).add(vSeed.mul(3.1))).g;
      // the second smoothstep stops the noise carrying a puff out to the square border of its card
      const body = smoothstep(1.0, 0.15, length(p).add(a.sub(0.5).mul(1.25)).add(b.sub(0.5).mul(0.55)))
        .mul(smoothstep(1.0, 0.62, length(p)));
      const fade = smoothstep(0.0, 0.06, vAge).mul(pow(vAge.oneMinus(), 1.25));
      const dist = length(vCenter.sub(cameraPosition));
      // never let a puff bloom across the lens
      const near = smoothstep(vSize.mul(1.6).add(8), vSize.mul(3.5).add(30), dist);
      const alpha = body.mul(fade).mul(vOpacity).mul(near);
      // lit from the sun side and from above
      const sunView = cameraViewMatrix.mul(vec4(sky.u.sunDir, 0)).xy;
      const facing = dot(p, normalize(sunView.add(vec2(0, 0.35)))).mul(0.5).add(0.5);
      const light = smoothstep(0.1, 0.95, facing.add(a.sub(0.5).mul(0.9)));
      const warm = sky.u.sunColor.mul(0.45).add(0.62);
      const c = mix(vShade, vLit.mul(warm).mul(1.15), light);
      const air = sky.aerial(vCenter);
      return vec4(mix(air.rgb, c, air.a), alpha);
    })();
    mesh = new THREE.Mesh(g, overClouds(mat));
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    mesh.name = 'smoke';
    scene.add(mesh);
    return total;
  }

  /** Every puff at time t with the opacity it is drawn at from `eye` (same fades as the shader). */
  function puffs(t, eye, list) {
    for (const e of emitters) {
      const k = KINDS[e.kind];
      for (let i = 0; i < e.count; i++) {
        const p = puffAt(e, i, t);
        const dist = Math.hypot(p.x - eye[0], p.y - eye[1], p.z - eye[2]);
        const a = Math.min(1, Math.max(0, (dist - (p.size * 1.6 + 8)) / (p.size * 1.9 + 22)));
        const fade = Math.min(1, p.age / 0.06) * Math.pow(1 - p.age, 1.25);
        list.push({ kind: e.kind, x: p.x, y: p.y, z: p.z, radius: p.size, alpha: k.alpha * fade * a * a * (3 - 2 * a) });
      }
    }
  }

  return { add, trail, build, update, puffs, emitters };
}
