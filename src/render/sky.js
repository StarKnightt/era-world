// One atmosphere for everything: the sky dome, the haze on distant things, the environment light, the water's
// reflection and the cloud sea all read these same uniforms, so nothing disagrees about the hour.
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, vec2, vec3, vec4, float, exp, abs, select, max, min, dot, mix, pow, smoothstep, length, normalize,
  sqrt, positionWorld, positionLocal, cameraPosition, positionWorldDirection, output, texture,
  cameraProjectionMatrix, modelViewMatrix,
} from 'three/tsl';
import { DEG, lerp, clamp } from '../core/math.js';
import { SITES } from '../world/layout.js';

export const SUN_AZIMUTH = 192;           // bearing of the sun, degrees clockwise from north

// Two hours of one evening. The film slides from the first to the second.
const GOLD = {
  elevation: 23, disc: 5.2, sunColor: 0xffcf94, sunIntensity: 4.6,
  zenith: [0x3f6cb4, 0.9], mid: [0x82abda, 0.98], horizonSun: [0xffd59c, 1.12], horizonAway: [0xc6d0dc, 0.98],
  glow: [0xffb566, 1.0], hazeSun: [0xf3c68e, 1.0], hazeAway: [0x9fb6d6, 0.92],
  hemiSky: 0xa8c3f0, hemiGround: 0xa68660, hemi: 1.55,
  cloudSun: [0xffddb0, 1.0], cloudTop: [0x9cb2dc, 0.6], cloudBottom: [0x566a96, 0.44], deep: [0x6c84ac, 0.74],
  exposure: 0.92,
};
const DUSK = {
  elevation: 13, disc: 3.1, sunColor: 0xffa45c, sunIntensity: 4.2,
  zenith: [0x45619f, 0.78], mid: [0x98a0c8, 0.9], horizonSun: [0xffb069, 1.18], horizonAway: [0xcdaab4, 0.88],
  glow: [0xff8f45, 1.12], hazeSun: [0xf2a86c, 1.02], hazeAway: [0x9d9cbc, 0.82],
  hemiSky: 0xa2aee6, hemiGround: 0x986c58, hemi: 1.5,
  cloudSun: [0xffb884, 1.05], cloudTop: [0xa7a6cc, 0.62], cloudBottom: [0x605e86, 0.52], deep: [0x77749a, 0.7],
  exposure: 1.0,
};

export function createSky({ renderer, scene, noise }) {
  const col = () => uniform(new THREE.Color());
  const u = {
    sunDir: uniform(new THREE.Vector3(0, 0.3, 1).normalize()),
    // the sun you see sits a little lower than the sun that lights the ground, so it stays in frame
    discDir: uniform(new THREE.Vector3(0, 0.1, 1).normalize()),
    sunColor: col(), sunIntensity: uniform(4),
    zenith: col(), mid: col(), horizonSun: col(), horizonAway: col(), glow: col(),
    hazeSun: col(), hazeAway: col(),
    hazeDensity: uniform(0.00020), hazeFlat: uniform(0.000062), hazeHeight: uniform(240),
    smogDensity: uniform(0.00085), smogColor: col(), cityDensity: uniform(0.00034),
    cloudSun: col(), cloudTop: col(), cloudBottom: col(), deep: col(),
    lamps: uniform(0),                    // windows warm up as the sun goes down
    time: uniform(0),
  };

  const flatSun = vec2(Math.sin(SUN_AZIMUTH * DEG), -Math.cos(SUN_AZIMUTH * DEG));

  /** Colour of the air along rd: what distant things fade into. */
  const hazeColor = Fn(([rd]) => {
    const flat = normalize(rd.xz.add(vec2(1e-5, 0)));
    const toward = pow(max(dot(flat, flatSun).mul(0.5).add(0.5), 0), 3.0);
    const base = mix(u.hazeAway, u.hazeSun, toward);
    const mu = max(dot(rd, u.discDir), 0);
    return base.add(u.glow.mul(pow(mu, 10).mul(0.22).add(pow(mu, 60).mul(0.35))));
  });

  /** The glow around the visible sun. The sky draws it, and so does the far edge of the cloud sea, or a line
   *  shows on the horizon wherever the two meet near the sun. */
  const sunHalo = Fn(([rd]) => {
    const ang = length(rd.sub(u.discDir));
    return u.sunColor.mul(exp(ang.mul(-1 / 0.02)).mul(1.9).add(exp(ang.mul(-1 / 0.085)).mul(0.34)));
  });

  /** Aerial perspective between the camera and a world point: returns (inscatter rgb, transmittance). */
  const aerial = Fn(([world]) => {
    const v = world.sub(cameraPosition);
    const dist = length(v);
    const rd = v.div(max(dist, 1e-3));
    // exponential height haze integrated along the ray
    const k = rd.y.mul(dist).div(u.hazeHeight);
    const x = max(k, -30);
    const flat = abs(x).lessThan(1e-3);
    const safe = select(flat, float(1), x);
    const factor = select(flat, float(1), float(1).sub(exp(safe.negate())).div(safe));
    const atEye = exp(min(cameraPosition.y.negate().div(u.hazeHeight), 1.5));
    const air = max(dist.sub(45), 0);
    // from high up the view crosses much less of the thick low air: keep the whole disc crisp
    const clear = mix(float(1), float(0.5), smoothstep(260, 950, cameraPosition.y));
    const depth = u.hazeDensity.mul(atEye).mul(air).mul(factor).add(u.hazeFlat.mul(air)).mul(clear).toVar();
    const haze = hazeColor(rd).toVar();

    // grey-gold smog that sits over the industrial slice
    const c = vec3(SITES.factory.x * 0.55 + SITES.factory2.x * 0.45, 20, SITES.factory.z * 0.55 + SITES.factory2.z * 0.45);
    const squash = vec3(1, 2.6, 1);
    const o = cameraPosition.sub(c).mul(squash);
    const d = rd.mul(squash);
    const a = dot(d, d);
    const b = dot(o, d);
    const cc = dot(o, o).sub(300 * 300);
    const disc = b.mul(b).sub(a.mul(cc));
    const sq = sqrt(max(disc, 0));
    const t0 = max(b.negate().sub(sq).div(a), 0);
    const t1 = min(b.negate().add(sq).div(a), dist);
    const smogLen = max(t1.sub(t0), 0).mul(smoothstep(0, 4000, disc));
    const smog = smogLen.mul(u.smogDensity);

    // the thin warm air of a working city over today's slice: it starts a few streets out, so the foreground
    // keeps its contrast and each row of buildings behind sits a little further back
    const cc2 = vec3(SITES.interchange.x * 0.45 + SITES.downtown.x * 0.55, 10, SITES.interchange.z * 0.45 + SITES.downtown.z * 0.55);
    const o2 = cameraPosition.sub(cc2).mul(squash);
    const b2 = dot(o2, d);
    const disc2 = b2.mul(b2).sub(a.mul(dot(o2, o2).sub(430 * 430)));
    const sq2 = sqrt(max(disc2, 0));
    const cityLen = max(min(b2.negate().add(sq2).div(a), dist).sub(max(b2.negate().sub(sq2).div(a), 180)), 0).mul(smoothstep(0, 6000, disc2));
    const city = cityLen.mul(u.cityDensity).mul(smoothstep(900, 200, cameraPosition.y));

    const total = depth.add(smog).add(city);
    const T = exp(total.negate());
    const mixed = mix(mix(haze, u.smogColor, smog.div(max(total, 1e-5))), haze.mul(vec3(1.07, 1.01, 0.93)), city.div(max(total, 1e-5)));
    return vec4(mixed, T);
  });

  const fogNode = Fn(() => {
    const a = aerial(positionWorld);
    return vec4(mix(a.rgb, output.rgb, a.a), output.a);
  })();

  const noiseNode = texture(noise);
  /** Sky radiance toward dir (linear HDR). disc: draw the sun; wisps: high thin cloud. */
  const makeSky = ({ disc, wisps, ground }) => Fn(([dirIn]) => {
    const rd = normalize(dirIn).toVar();
    const up = max(rd.y, 0).toVar();
    const flat = normalize(rd.xz.add(vec2(1e-5, 0)));
    const side = pow(max(dot(flat, flatSun).mul(0.5).add(0.5), 0), 3.0);
    const horizon = mix(u.horizonAway, u.horizonSun, side);
    const c = mix(horizon, u.mid, smoothstep(0.0, 0.2, up)).toVar();
    c.assign(mix(c, u.zenith, smoothstep(0.1, 0.72, up)));
    const mu = max(dot(rd, u.discDir), 0).toVar();
    c.addAssign(u.glow.mul(pow(mu, 6).mul(0.22).add(pow(mu, 40).mul(0.38))));

    if (wisps) {
      const p = rd.xz.div(up.add(0.13)).toVar();
      const drift = vec2(u.time.mul(0.0006), u.time.mul(0.0002));
      // soft broken cumulus banks near the horizon, lit on the sun side
      const q = p.mul(0.085).add(drift);
      const warp = noiseNode.sample(q.mul(2.3)).g.sub(0.5).mul(0.05);
      const d0 = noiseNode.sample(q.add(warp)).r.mul(0.72).add(noiseNode.sample(q.mul(3.1).add(warp)).g.mul(0.28)).toVar();
      const toSun = flatSun.mul(0.016);
      const q1 = q.add(toSun);
      const d1 = noiseNode.sample(q1.add(warp)).r.mul(0.72).add(noiseNode.sample(q1.mul(3.1).add(warp)).g.mul(0.28));
      const puff = noiseNode.sample(q.mul(5.3).add(warp)).a;
      const body = smoothstep(0.52, 0.8, d0.sub(puff.mul(0.055)));
      const lit = d0.sub(d1).mul(5.5).add(0.48).clamp(0, 1);
      const cumulus = mix(mix(u.cloudBottom, c, 0.74), u.cloudSun.mul(1.05), lit)
        .add(u.glow.mul(pow(mu, 8).mul(body.oneMinus()).mul(0.8)));
      const band = smoothstep(0.015, 0.09, up).mul(smoothstep(0.62, 0.2, up));
      c.assign(mix(c, cumulus, body.mul(band).mul(0.88)));
      // long cirrus streaks higher up
      // (soft noise only: the grain channel stretched this way looks like scratches on the film)
      const s = p.mul(vec2(0.04, 0.13)).add(drift.mul(0.5)).add(vec2(0.37, 0.61));
      const bend = noiseNode.sample(s.mul(0.7)).r.sub(0.5).mul(0.22);
      const streak = noiseNode.sample(s.add(vec2(0, bend))).r.mul(0.62).add(noiseNode.sample(s.mul(vec2(1.9, 2.3)).add(vec2(0, bend))).g.mul(0.38));
      const veil = smoothstep(0.52, 0.86, streak).mul(smoothstep(0.1, 0.34, up)).mul(0.26);
      c.assign(mix(c, u.cloudSun.mul(1.08).add(u.glow.mul(pow(mu, 4).mul(0.3))), veil.mul(body.oneMinus())));
    }

    // meet the haze exactly at the horizon; below it, the deep air under the cloud sea
    c.assign(mix(hazeColor(rd), c, smoothstep(0.0, 0.085, up)));
    const below = smoothstep(0.0, 0.42, rd.y.negate());
    c.assign(select(rd.y.lessThan(0), mix(hazeColor(rd), u.deep, below), c));
    if (ground) {
      c.assign(mix(c, u.deep.mul(vec3(1.05, 0.95, 0.82)), smoothstep(0.02, 0.3, rd.y.negate())));
    }
    if (disc) {
      const ang = length(rd.sub(u.discDir)).toVar();
      const core = exp(ang.mul(ang).mul(-1 / (0.0068 * 0.0068))).mul(42);
      c.addAssign(u.sunColor.mul(core).add(sunHalo(rd)).mul(smoothstep(-0.01, 0.004, rd.y)));
    }
    return c;
  });

  const skyColor = makeSky({ disc: true, wisps: true, ground: false });
  const skyReflect = makeSky({ disc: false, wisps: false, ground: false });
  const skyEnv = makeSky({ disc: false, wisps: true, ground: true });

  // The dome is drawn after the opaque world so the sky only shades pixels that show it.
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  mat.colorNode = skyColor(positionLocal);
  mat.vertexNode = Fn(() => {
    const clip = cameraProjectionMatrix.mul(vec4(modelViewMatrix.mul(vec4(positionLocal, 0)).xyz, 1));
    return vec4(clip.xy, clip.w.mul(0.9999999), clip.w);
  })();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  dome.name = 'sky';
  scene.add(dome);
  scene.fogNode = fogNode;

  const envScene = new THREE.Scene();
  envScene.backgroundNode = skyEnv(positionWorldDirection);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envTarget = null;
  let envAt = -1;

  const params = { elevation: GOLD.elevation, exposure: GOLD.exposure, sunColor: new THREE.Color(), sunIntensity: 4, hemiSky: new THREE.Color(), hemiGround: new THREE.Color(), hemi: 1 };
  const a = new THREE.Color(), b = new THREE.Color();
  const mixPair = (target, key, k) => {
    a.setHex(GOLD[key][0]).multiplyScalar(GOLD[key][1]);
    b.setHex(DUSK[key][0]).multiplyScalar(DUSK[key][1]);
    target.copy(a).lerp(b, k);
  };

  /** k = 0 golden hour .. 1 sunset. */
  function setHour(k, force = false) {
    k = clamp(k);
    params.elevation = lerp(GOLD.elevation, DUSK.elevation, k);
    params.exposure = lerp(GOLD.exposure, DUSK.exposure, k);
    params.sunColor.setHex(GOLD.sunColor).lerp(b.setHex(DUSK.sunColor), k);
    params.sunIntensity = lerp(GOLD.sunIntensity, DUSK.sunIntensity, k);
    params.hemiSky.setHex(GOLD.hemiSky).lerp(b.setHex(DUSK.hemiSky), k);
    params.hemiGround.setHex(GOLD.hemiGround).lerp(b.setHex(DUSK.hemiGround), k);
    params.hemi = lerp(GOLD.hemi, DUSK.hemi, k);
    const el = params.elevation * DEG, az = SUN_AZIMUTH * DEG;
    u.sunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    const dl = lerp(GOLD.disc, DUSK.disc, k) * DEG;
    u.discDir.value.set(Math.sin(az) * Math.cos(dl), Math.sin(dl), -Math.cos(az) * Math.cos(dl));
    u.sunColor.value.copy(params.sunColor);
    u.sunIntensity.value = params.sunIntensity;
    for (const key of ['zenith', 'mid', 'horizonSun', 'horizonAway', 'glow', 'hazeSun', 'hazeAway', 'cloudSun', 'cloudTop', 'cloudBottom', 'deep']) mixPair(u[key].value, key, k);
    u.smogColor.value.setHex(0xcdb08a).lerp(b.setHex(0xc89474), k).multiplyScalar(0.92);
    u.lamps.value = k;
    if (force || Math.abs(k - envAt) > 0.08) {
      envAt = k;
      if (!envTarget) {
        envTarget = pmrem.fromScene(envScene, 0, 0.1, 10, { size: 128 });
        scene.environment = envTarget.texture;
      } else pmrem.fromScene(envScene, 0, 0.1, 10, { size: 128, renderTarget: envTarget });
    }
  }

  return { u, params, setHour, aerial, hazeColor, sunHalo, skyColor, skyReflect, dome, noise };
}
