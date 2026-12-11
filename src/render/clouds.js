// The sea of clouds under the disc: a raymarched slab of density shaped by 3D Perlin-Worley noise (baked on
// the GPU at load), lit toward the one sun, drawn at reduced resolution and cleaned up two ways: reprojected
// history (temporal accumulation) and a depth-aware upscale, so it stays soft and never blocky.
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, vec2, vec3, vec4, float, int, uint, uvec3, instanceIndex, textureStore, wgslFn, texture, texture3D,
  textureLoad, Loop, If, Break, exp, max, min, mix, smoothstep, clamp, dot, length, normalize, pow, abs, uv,
  screenCoordinate, ivec2, select, getViewPosition, fract,
} from 'three/tsl';

export const CLOUD_TOP = -215;
export const CLOUD_BOTTOM = -640;
const FAR = 15000;

// ------------------------------------------------------------------ 3D noise, baked by compute
const noiseLib = wgslFn(/* wgsl */`
fn era_hash3(p: vec3u) -> vec3f {
  var v = p * 1664525u + vec3u(1013904223u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v = v ^ (v >> vec3u(16u));
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3f(v >> vec3u(8u)) / 16777215.0;
}
`);
const worleyFn = wgslFn(/* wgsl */`
fn era_worley(p: vec3f, freq: f32) -> f32 {
  let x = p * freq;
  let i = floor(x);
  let f = x - i;
  var md = 1.0;
  for (var z = -1; z <= 1; z++) {
    for (var y = -1; y <= 1; y++) {
      for (var xx = -1; xx <= 1; xx++) {
        let o = vec3f(f32(xx), f32(y), f32(z));
        let q = i + o;
        let c = q - floor(q / freq) * freq;
        let r = era_hash3(vec3u(c + vec3f(3.0)));
        let d = o + r - f;
        md = min(md, dot(d, d));
      }
    }
  }
  return clamp(1.0 - sqrt(md), 0.0, 1.0);
}
`, [noiseLib]);
const perlinFn = wgslFn(/* wgsl */`
fn era_perlin(p: vec3f, freq: f32) -> f32 {
  let x = p * freq;
  let i = floor(x);
  let f = x - i;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var n: array<f32, 8>;
  for (var k = 0; k < 8; k++) {
    let o = vec3f(f32(k & 1), f32((k >> 1) & 1), f32((k >> 2) & 1));
    let q = i + o;
    let c = q - floor(q / freq) * freq;
    let g = normalize(era_hash3(vec3u(c + vec3f(11.0))) * 2.0 - 1.0);
    n[k] = dot(g, f - o);
  }
  let a = mix(mix(n[0], n[1], u.x), mix(n[2], n[3], u.x), u.y);
  let b = mix(mix(n[4], n[5], u.x), mix(n[6], n[7], u.x), u.y);
  return mix(a, b, u.z);
}
`, [noiseLib]);
const shapeFn = wgslFn(/* wgsl */`
fn era_shape(p: vec3f) -> vec4f {
  var pf = 0.0;
  var amp = 0.6;
  var fr = 4.0;
  for (var i = 0; i < 4; i++) { pf += amp * era_perlin(p, fr); fr *= 2.0; amp *= 0.5; }
  let perlin = clamp(pf * 0.9 + 0.5, 0.0, 1.0);
  let a = era_worley(p, 4.0);
  let b = era_worley(p, 8.0);
  let c = era_worley(p, 16.0);
  let d = era_worley(p, 32.0);
  let w0 = a * 0.625 + b * 0.25 + c * 0.125;
  let w1 = b * 0.625 + c * 0.25 + d * 0.125;
  let w2 = c * 0.75 + d * 0.25;
  let pw = w0 + perlin * (1.0 - w0);
  return vec4f(pw, w0, w1, w2);
}
`, [perlinFn, worleyFn]);
const detailFn = wgslFn(/* wgsl */`
fn era_detail(p: vec3f) -> vec4f {
  let a = era_worley(p, 3.0);
  let b = era_worley(p, 6.0);
  let c = era_worley(p, 12.0);
  return vec4f(a * 0.625 + b * 0.25 + c * 0.125, b * 0.7 + c * 0.3, c, 1.0);
}
`, [worleyFn]);

async function bake(renderer, size, fn) {
  const tex = new THREE.Storage3DTexture(size, size, size);
  tex.type = THREE.UnsignedByteType;
  tex.format = THREE.RGBAFormat;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  const n = uint(size);
  const compute = Fn(() => {
    const i = instanceIndex;
    const x = i.mod(n);
    const y = i.div(n).mod(n);
    const z = i.div(n.mul(n));
    const p = vec3(x, y, z).add(0.5).div(float(size));
    textureStore(tex, uvec3(x, y, z), fn({ p }));
  })().compute(size * size * size);
  await renderer.computeAsync(compute);
  return tex;
}

export async function createClouds({ renderer, sky, quality }) {
  const shapeTex = await bake(renderer, quality.cloudNoise, shapeFn);
  const detailTex = await bake(renderer, 32, detailFn);

  const u = {
    projInv: uniform(new THREE.Matrix4()),
    camWorld: uniform(new THREE.Matrix4()),
    camPos: uniform(new THREE.Vector3()),
    prevViewProj: uniform(new THREE.Matrix4()),
    wind: uniform(new THREE.Vector3()),
    jitter: uniform(0),
    blend: uniform(0.9),
    historyValid: uniform(0),
    lowSize: uniform(new THREE.Vector2(1, 1)),
    steps: uniform(quality.cloudSteps, 'int'),
    stepScale: uniform(1),
  };

  const shapeNode = texture3D(shapeTex);
  const detailNode = texture3D(detailTex);
  const weather = texture(sky.noise);

  const density = Fn(([p, detail]) => {
    const h = p.y.sub(CLOUD_BOTTOM).div(CLOUD_TOP - CLOUD_BOTTOM);
    const q = p.xz.add(u.wind.xz);
    const w = weather.sample(q.div(6400)).level(0);
    const w2 = weather.sample(q.div(1750).add(vec2(0.37, 0.61))).level(0);
    const coverage = clamp(float(0.68).add(w.r.sub(0.5).mul(0.75)), 0, 1);
    // each billow has its own height, which is what makes the top a sea and not a sheet
    const top = mix(float(0.42), float(1.0), smoothstep(0.22, 0.82, w2.r.mul(0.7).add(w.g.mul(0.3))));
    const profile = smoothstep(0.0, 0.16, h).mul(smoothstep(top.sub(0.42), top, h).oneMinus());
    const s = shapeNode.sample(p.add(u.wind).div(vec3(760, 640, 760))).level(0);
    const fbm = s.g.mul(0.625).add(s.b.mul(0.25)).add(s.a.mul(0.125));
    const base = clamp(s.r.sub(fbm.oneMinus().negate()).div(float(2).sub(fbm)), 0, 1);
    const shaped = base.mul(profile);
    const d = clamp(shaped.sub(coverage.oneMinus()).div(max(coverage, 0.05)), 0, 1).toVar();
    If(detail.greaterThan(0.5).and(d.greaterThan(0.0)), () => {
      const dn = detailNode.sample(p.add(u.wind.mul(1.6)).div(165)).level(0);
      const erode = dn.r.mul(0.34);
      d.assign(clamp(d.sub(erode).div(float(1).sub(erode)), 0, 1));
    });
    return d.mul(0.085);
  });

  const hg = (mu, g) => float((1 - g * g)).div(pow(float(1 + g * g).sub(mu.mul(2 * g)), 1.5));

  /** One frame of marching: rgb = light scattered toward the eye, a = transmittance. */
  const march = (depthNode, depthSize) => Fn(() => {
    const suv = uv();
    const viewPos = getViewPosition(suv, float(1), u.projInv);
    const rd = normalize(u.camWorld.mul(vec4(normalize(viewPos), 0)).xyz).toVar();
    const ro = u.camPos;

    // distance to whatever solid is in front
    const texel = ivec2(suv.mul(depthSize));
    const depth = textureLoad(depthNode, texel).r;
    const solid = getViewPosition(suv, depth, u.projInv);
    const sceneDist = select(depth.greaterThanEqual(0.9999999), float(1e9), length(solid));

    // the part of the ray inside the slab
    const dy = select(abs(rd.y).lessThan(1e-4), float(1e-4), rd.y);
    const ta = float(CLOUD_TOP).sub(ro.y).div(dy);
    const tb = float(CLOUD_BOTTOM).sub(ro.y).div(dy);
    const t0 = max(min(ta, tb), 0.0);
    const t1 = min(min(max(ta, tb), sceneDist), FAR);

    const light = vec3(0).toVar();
    const trans = float(1).toVar();
    const weightedT = float(0).toVar();
    const weight = float(0).toVar();

    If(t1.greaterThan(t0), () => {
      const mu = dot(rd, sky.u.discDir);
      const phase = mix(hg(mu, 0.55), hg(mu, -0.18), 0.35);
      const sunE = sky.u.cloudSun.mul(sky.u.sunIntensity.mul(0.2));
      // interleaved gradient noise, shifted every frame, so history averages the banding away
      const ign = fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715)))));
      const j = fract(ign.add(u.jitter));
      const t = t0.add(max(float(10), t0.mul(0.028)).mul(u.stepScale).mul(j)).toVar();
      Loop({ start: int(0), end: u.steps }, () => {
        If(t.greaterThan(t1).or(trans.lessThan(0.015)), () => { Break(); });
        const ds = max(float(11), t.mul(0.03)).mul(u.stepScale).toVar();
        const p = ro.add(rd.mul(t));
        const d = density(p, float(1));
        If(d.greaterThan(0.0002), () => {
          // optical depth toward the sun
          const od = float(0).toVar();
          const lp = p.toVar();
          const reach = [16, 34, 60, 110, 210];
          for (const len of reach) {
            lp.addAssign(sky.u.sunDir.mul(len));
            od.addAssign(density(lp, float(0)).mul(len));
          }
          const sunLight = exp(od.negate().mul(0.82)).add(exp(od.negate().mul(0.13)).mul(0.34));
          const h = clamp(p.y.sub(CLOUD_BOTTOM).div(CLOUD_TOP - CLOUD_BOTTOM), 0, 1);
          const ambient = mix(sky.u.cloudBottom, sky.u.cloudTop, h).mul(mix(float(0.72), float(1.08), h));
          const s = sunE.mul(sunLight).mul(phase.mul(0.55).add(0.4)).add(ambient);
          const stepT = exp(d.negate().mul(ds));
          const a = trans.mul(stepT.oneMinus());
          light.addAssign(s.mul(a));
          weightedT.addAssign(t.mul(a));
          weight.addAssign(a);
          trans.mulAssign(stepT);
          t.addAssign(ds);
        }).Else(() => {
          t.addAssign(ds.mul(1.35));
        });
      });
      // aerial perspective on the cloud itself, melting into the horizon
      const dist = weightedT.div(max(weight, 1e-4));
      const haze = sky.hazeColor(rd);
      const f = exp(max(dist.sub(600), 0).mul(-0.000135)).oneMinus();
      light.assign(mix(light, haze.mul(trans.oneMinus()), f));
    });

    // past the far limit the sea becomes one band of haze that meets the sky. It eases out above eye level: a hard
    // edge there is invisible on open sky but shows as a line through any smoke in front of it
    const horizon = smoothstep(-0.075, -0.004, rd.y).mul(smoothstep(0.0, 0.032, rd.y).oneMinus())
      .mul(select(sceneDist.greaterThan(FAR * 0.9), float(1), float(0)));
    // exactly the sky's own colour at eye level, so no line shows where the two meet
    const farColor = mix(sky.hazeColor(rd), sky.u.cloudSun, smoothstep(-0.035, 0.0, rd.y).oneMinus().mul(0.12))
      .add(sky.sunHalo(rd).mul(smoothstep(-0.06, 0.0, rd.y).mul(0.8)));
    light.assign(mix(light, farColor, horizon));
    trans.assign(mix(trans, float(0), horizon));

    return vec4(light, trans);
  })();

  /** Blend this frame's march with the reprojected history, clamped to what the neighbourhood allows. */
  const resolve = (currentNode, historyNode) => Fn(() => {
    const suv = uv();
    const px = vec2(1).div(u.lowSize);
    const c = currentNode.sample(suv).toVar();
    const lo = c.toVar();
    const hi = c.toVar();
    const offsets = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
    const sum = c.toVar();
    for (const [x, y] of offsets) {
      const s = currentNode.sample(suv.add(px.mul(vec2(x, y))));
      lo.assign(min(lo, s));
      hi.assign(max(hi, s));
      sum.addAssign(s);
    }
    const blurred = sum.div(9);
    // where the sea was last frame: meet the ray with a plane just under the cloud tops
    const viewPos = getViewPosition(suv, float(1), u.projInv);
    const rd = normalize(u.camWorld.mul(vec4(normalize(viewPos), 0)).xyz);
    const t = float(CLOUD_TOP - 60).sub(u.camPos.y).div(select(abs(rd.y).lessThan(1e-4), float(1e-4), rd.y));
    const dist = select(t.greaterThan(0), min(t, 6000.0), float(6000));
    const world = u.camPos.add(rd.mul(dist));
    const clip = u.prevViewProj.mul(vec4(world, 1));
    const ndc = clip.xy.div(clip.w);
    const huv = vec2(ndc.x.mul(0.5).add(0.5), ndc.y.mul(-0.5).add(0.5));
    const inside = huv.x.greaterThan(0).and(huv.x.lessThan(1)).and(huv.y.greaterThan(0)).and(huv.y.lessThan(1)).and(clip.w.greaterThan(0));
    const hist = historyNode.sample(huv);
    const pad = hi.sub(lo).mul(0.25);
    const clamped = clamp(hist, lo.sub(pad), hi.add(pad));
    const k = select(inside, u.blend.mul(u.historyValid), float(0));
    // with no history to lean on, show the softened neighbourhood instead of raw noise
    const fresh = mix(blurred, c, select(inside, float(0.65), float(0)));
    return mix(fresh, clamped, k);
  })();

  return { u, march, resolve };
}
