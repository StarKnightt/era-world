// era world: build the disc, then play it.
import * as THREE from 'three/webgpu';
import { pickQuality } from './core/quality.js';
import { clamp, smooth, DEG } from './core/math.js';
import { buildHeightGrid } from './world/layout.js';
import { createNoiseTexture } from './render/noise.js';
import { createSky } from './render/sky.js';
import { createLighting } from './render/lighting.js';
import { createClouds } from './render/clouds.js';
import { createPipeline } from './render/pipeline.js';
import { createGroundMap } from './world/groundmap.js';
import { createTerrain } from './world/terrain.js';
import { createHeightTexture, createWater } from './world/water.js';
import { createDisc } from './world/disc.js';
import { createTrees } from './world/trees.js';
import { createDetail } from './world/detail.js';
import { createMaterials } from './arch/materials.js';
import { createSmoke } from './life/smoke.js';
import { createMovers } from './life/movers.js';
import { createCrowd } from './life/crowd.js';
import { createBirds } from './life/birds.js';
import { buildEras } from './eras/index.js';
import { VIEWS } from './film/views.js';
import { DURATION, filmCamera, filmEra } from './film/path.js';
import { createFreeFly } from './play/freefly.js';
import { createUI, ERAS } from './ui/ui.js';
import { createLiveSound, renderSoundtrack, toWav } from './audio/sound.js';

const params = new URLSearchParams(location.search);
const quality = pickQuality(params);
const canvas = document.getElementById('c');
const bar = document.querySelector('#loading i');
const label = document.querySelector('#loading span');
const HUD = params.get('hud') !== '0';

const step = async (text, fraction) => {
  if (label) label.textContent = text;
  if (bar) bar.style.width = `${Math.round(fraction * 100)}%`;
  await new Promise((r) => setTimeout(r, 0));
};

async function boot() {
  const t0 = performance.now();
  if (!navigator.gpu) throw new Error('This page needs WebGPU. Try a current Chrome, Edge or Safari.');
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  await renderer.init();
  if (!renderer.backend.isWebGPUBackend) throw new Error('This page needs WebGPU. Try a current Chrome, Edge or Safari.');
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  if (params.has('debug')) console.log('[gpu]', renderer.backend.device?.adapterInfo?.vendor, renderer.backend.device?.adapterInfo?.architecture);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(52, 16 / 9, 2, 30000);
  await step('mixing the light', 0.04);
  const noise = createNoiseTexture();
  const sky = createSky({ renderer, scene, noise });
  sky.setHour(0, true);
  const lighting = createLighting({ scene, camera, renderer, sky, quality });
  lighting.apply();

  await buildHeightGrid((p) => step('raising the land', 0.08 + p * 0.3));
  const ground = createGroundMap(quality.groundMap);
  const materials = createMaterials({ sky, noise });
  const trees = createTrees({ scene, sky, quality });
  const smoke = createSmoke({ scene, sky, noise });
  const crowd = createCrowd({ scene, sky });
  const movers = createMovers({ scene, crowd });
  const birds = createBirds({ scene, sky });
  await buildEras({ scene, sky, materials, ground, trees, smoke, movers, crowd, birds, quality }, (text, p) => step(text, 0.38 + p * 0.24));

  await step('growing the forests', 0.63);
  trees.scatter();
  const treeCount = trees.finalize();
  await step('sowing the fields', 0.67);
  const detail = createDetail({ scene, sky, quality });
  detail.paths(ground);
  detail.scatter(ground.fields);
  const plants = detail.finalize();
  await step('laying the ground', 0.7);
  await createTerrain({ scene, noise, groundMap: ground.texture(), quality, progress: (p) => step('laying the ground', 0.7 + p * 0.1) });
  await step('filling the river', 0.81);
  const heightTexture = createHeightTexture();
  createWater({ scene, sky, noise, heightTexture });
  const disc = createDisc({ scene, sky, noise });
  smoke.add('mist', disc.fall.x, -215, disc.fall.z, 1.0);
  const puffs = smoke.build();
  movers.keepClear(filmCamera, DURATION);
  const travellers = movers.build();
  crowd.keepClear(filmCamera, DURATION);
  const folk = crowd.build();
  // three skeins the opening shot flies past, the first already in the first frame (dark, so it reads against
  // the lit cloud tops): off to one side of the lens, well clear of it
  for (const [when, ahead, side, drop, count, speed, color, size] of [
    [0.2, 420, -244, -96, 19, 0.16, 0x2b2019, 2.3], [1.3, 250, -178, -90, 17, 0.22, 0xfbf6ea, 1.75], [3.3, 150, 88, 0, 13, -0.2, 0x2a1e18, 1.75],
  ]) {
    const c = filmCamera(when);
    const f = new THREE.Vector3(...c.target).sub(new THREE.Vector3(...c.position)).normalize();
    const r = new THREE.Vector3().crossVectors(f, new THREE.Vector3(0, 1, 0)).normalize();
    const u = new THREE.Vector3().crossVectors(r, f);
    const p = new THREE.Vector3(...c.position).addScaledVector(f, ahead).addScaledVector(r, side).addScaledVector(u, -drop);
    birds.flock(p.x, p.y, p.z, { radius: 22, speed, count, spread: 17, size, phase: when, color });
  }
  const flock = birds.build();
  console.log(`[era] ${plants} plants and stones, ${treeCount} trees, ${folk} people, ${travellers} travellers, ${flock} birds, ${puffs} puffs`);

  await step('gathering clouds', 0.86);
  const clouds = await createClouds({ renderer, sky, quality });
  const pipeline = createPipeline({ renderer, scene, camera, clouds, quality });

  let fixedRatio = null;
  let adaptive = 1;
  function resize() {
    const width = window.innerWidth, height = window.innerHeight;
    const pr = fixedRatio ?? Math.min(window.devicePixelRatio || 1, Math.sqrt(quality.maxPixels / (width * height))) * adaptive;
    renderer.setPixelRatio(pr);
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    pipeline.resize();
    lighting.cameraChanged();
  }
  window.addEventListener('resize', resize);
  resize();

  const look = new THREE.Vector3();
  let lensKey = '';
  /** Point the camera; near plane follows altitude so distant water never flickers. */
  function setCamera(position, target, fov) {
    camera.position.fromArray(position);
    look.fromArray(target);
    camera.lookAt(look);
    // on tall screens widen the lens so the subject still fits
    const tall = camera.aspect < 1.2 ? Math.min(2.1, 1.2 / camera.aspect) : 1;
    const vfov = clamp(2 * Math.atan(Math.tan((fov * Math.PI) / 360) * (1 + (tall - 1) * 0.75)) * (180 / Math.PI), 20, 96);
    const near = Math.round(clamp(camera.position.y * 0.012, 1, 14) * 2) / 2;
    const key = `${vfov.toFixed(1)}|${near}`;
    camera.fov = vfov;
    camera.near = near;
    camera.updateProjectionMatrix();
    if (key !== lensKey) { lensKey = key; lighting.cameraChanged(); }
  }

  const state = { time: 0, hour: 0 };
  function setWorld(time, hour) {
    state.time = time;
    state.hour = hour;
    sky.u.time.value = time;
    clouds.u.wind.value.set(time * 7, 0, time * 3);
    sky.setHour(hour);
    lighting.apply();
    movers.update(time);
    smoke.update(time);
  }
  function prepare(all = false) {
    // from high up the air flattens everything: expose a little lower and grade harder
    const high = smooth(280, 820, camera.position.y);
    renderer.toneMappingExposure = sky.params.exposure * (1 - 0.17 * high);
    if (pipeline) {
      pipeline.grade.contrast.value = 1.06 + 0.11 * high;
      pipeline.grade.saturation.value = 1.07 + 0.15 * high;
    }
    birds.update(state.time, camera);
    trees.update(camera);
    detail.update(camera);
    // groups that come back into range are brought up to date before they are drawn
    crowd.cull(camera, quality.lod);
    crowd.update(state.time);
    lighting.beforeRender(all);
  }
  function render(all = false) {
    prepare(all);
    pipeline.render();
  }

  // ---------------------------------------------------------------- modes
  const sound = createLiveSound();
  let mode = 'title';
  let filmT = 0;
  let worldT = 0;
  let hourWant = 0;
  let fixed = null;
  let timeScale = 1;
  let ui = null;

  const fly = createFreeFly({ canvas, onLock: (on) => ui?.locked(on) });

  function setMode(next) {
    mode = next;
    fly.setActive(next === 'fly');
    ui?.show(HUD ? next : 'none');
  }
  function playFilm(from = 0) {
    filmT = from;
    sound.start();
    pipeline.cut();
    setMode('film');
  }
  /** Take the controls wherever the camera happens to be. */
  function takeOff(pose = null) {
    const p = pose ?? { position: camera.position.toArray(), target: look.toArray(), fov: camera.fov };
    const wasTitle = mode === 'title';
    worldT = mode === 'film' ? filmT : worldT;
    hourWant = state.hour;
    fly.from(p.position, p.target, Math.min(60, p.fov));
    setMode('fly');
    sound.start();
    if (wasTitle) { fly.jumpTo(VIEWS.stone, 4.2); }
  }
  function jumpTo(name) {
    if (!VIEWS[name]) return;
    if (mode !== 'fly') {
      fly.from(camera.position.toArray(), look.toArray(), camera.fov);
      worldT = mode === 'film' ? filmT : worldT;
      setMode('fly');
    }
    sound.start();
    hourWant = 0;
    fly.jumpTo(VIEWS[name]);
  }
  const toggleSound = () => {
    sound.setMuted(!sound.muted);
    ui?.muted(sound.muted);
  };

  if (!params.has('shot')) {
    ui = createUI({ onPlay: () => playFilm(), onFly: () => takeOff(), onJump: jumpTo, onMute: toggleSound, stick: fly.stick, lift: fly.lift });
    if (params.has('mute')) toggleSound();
    window.addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const n = /^Digit([0-6])$/.exec(e.code)?.[1];
      if (n !== undefined) jumpTo(n === '0' ? 'hero' : ERAS[n - 1].id);
      else if (e.code === 'KeyM') toggleSound();
      else if (e.code === 'Enter' && mode === 'title' && !(e.target instanceof HTMLButtonElement)) playFilm();
      else if (e.code === 'Escape' && mode === 'film') takeOff();
    });
    document.addEventListener('visibilitychange', () => (document.hidden ? sound.suspend() : sound.resume()));
    // browsers only let sound start after a touch or a key
    for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, () => { if (mode !== 'title') sound.start(); });
  }

  const titlePose = (t) => {
    const c = filmCamera(0);
    const a = Math.sin(t * 0.09) * 2.2 * DEG;
    const [x, y, z] = c.position;
    return { position: [x * Math.cos(a) - z * Math.sin(a), y, x * Math.sin(a) + z * Math.cos(a)], target: c.target, fov: c.fov };
  };

  function tick(dt) {
    let pose;
    if (mode === 'film') {
      filmT = Math.min(DURATION, filmT + dt);
      pose = filmCamera(filmT);
      setCamera(pose.position, pose.target, pose.fov);
      setWorld(filmT, pose.hour);
      ui?.caption(filmEra(filmT));
      ui?.progress(filmT / DURATION);
      if (filmT >= DURATION && HUD) takeOff(pose);
    } else if (mode === 'fly') {
      fly.update(dt);
      worldT += dt;
      pose = fly.pose;
      setCamera(pose.position, pose.target, pose.fov);
      setWorld(worldT, state.hour + (hourWant - state.hour) * (1 - Math.exp(-dt * 1.3)));
      ui?.where(pose.position, pose.target);
    } else {
      worldT += dt;
      pose = fixed ?? titlePose(worldT);
      setCamera(pose.position, pose.target, pose.fov);
      setWorld(worldT, pose.hour ?? 0);
    }
    sound.update(pose.position, pose.target);
    render();
  }

  // ---------------------------------------------------------------- tools talk to the page through this
  const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
  const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

  window.__era = {
    ready: false,
    frames: 0,
    views: VIEWS,
    renderer,
    scene,
    camera,
    /** Everything that flies, plus people, at film time t. */
    airspace(t) {
      const flyers = [], puffs = [];
      birds.flyers(t, flyers);
      movers.flyers(t, flyers);
      smoke.puffs(t, filmCamera(t).position, puffs);
      return { camera: filmCamera(t), flyers, puffs, people: crowd.list(t) };
    },
    get mode() { return mode; },
    get filmTime() { return filmT; },
    play: playFilm,
    jumpTo,
    setPixelRatio(r) { fixedRatio = r; resize(); },
    /** Hold a fixed view and let the clouds settle. */
    async shot(view, { frames = 24, time = 20 } = {}) {
      const v = typeof view === 'string' ? VIEWS[view] : view;
      setCamera(v.position, v.target, v.fov);
      setWorld(v.time ?? time, v.hour ?? 0);
      pipeline.cut();
      for (let i = 0; i < frames; i++) { render(i < 2); await nextFrame(); }
      return this.stats();
    },
    /** Where one frame's time goes, averaged over n frames of the film from time t (milliseconds). */
    async profile(t, n = 40) {
      const sum = {};
      let last;
      const lap = (name) => { const now = performance.now(); sum[name] = (sum[name] ?? 0) + (now - last) / n; last = now; };
      for (let i = 0; i < n; i++) {
        const at = t + i / 60;
        const c = filmCamera(at);
        last = performance.now();
        setCamera(c.position, c.target, c.fov);
        sky.u.time.value = at;
        sky.setHour(c.hour);
        lighting.apply();
        lap('camera+sky');
        movers.update(at); lap('movers');
        crowd.update(at); lap('people');
        smoke.update(at); lap('smoke');
        birds.update(at, camera); lap('birds');
        trees.update(camera); lap('trees');
        detail.update(camera); lap('ground detail');
        lighting.beforeRender(false);
        pipeline.render(); lap('render (cpu)');
        await renderer.backend.device.queue.onSubmittedWorkDone(); lap('gpu wait');
      }
      return sum;
    },
    /** Draw calls and triangles of one whole frame. */
    stats() {
      renderer.info.autoReset = false;
      renderer.info.reset();
      render(true);
      const r = renderer.info.render;
      const out = { draws: r.drawCalls, triangles: r.triangles };
      renderer.info.autoReset = true;
      return out;
    },
    film: {
      duration: DURATION,
      camera: filmCamera,
      /** Settle the clouds on the first frame before recording. */
      async preroll(t = 0) {
        const c = filmCamera(t);
        setCamera(c.position, c.target, c.fov);
        setWorld(t, c.hour);
        pipeline.cut();
        for (let i = 0; i < 32; i++) { render(i < 2); await nextFrame(); }
      },
      /**
       * One finished frame at time t: `samples` renders spread over the shutter, each nudged by part of a
       * pixel, averaged in linear light. That is motion blur and supersampling in one.
       */
      async frame(t, { fps = 60, samples = 6, shutter = 0.5 } = {}) {
        const size = renderer.getDrawingBufferSize(new THREE.Vector2());
        pipeline.beginAccumulation();
        for (let s = 0; s < samples; s++) {
          const at = clamp(t + ((s + 0.5) / samples - 0.5) * (shutter / fps), 0, DURATION);
          const c = filmCamera(at);
          setCamera(c.position, c.target, c.fov);
          setWorld(at, c.hour);
          if (samples > 1) camera.setViewOffset(size.x, size.y, halton(s + 1, 2) - 0.5, halton(s + 1, 3) - 0.5, size.x, size.y);
          prepare(true);
          pipeline.renderHDR();
          pipeline.accumulate(1 / samples);
        }
        camera.clearViewOffset();
        pipeline.present(true);
        await renderer.backend.device.queue.onSubmittedWorkDone();
      },
      /** The soundtrack as base64 WAV. */
      async soundtrack() {
        const bytes = toWav(await renderSoundtrack(DURATION, filmCamera));
        let s = '';
        for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        return btoa(s);
      },
    },
  };

  // world-taste's checker uses fixed cameras
  window.__worldTaste = {
    ready: Promise.resolve(),
    cameras: ['hero', 'stone', 'ancient', 'medieval', 'industrial', 'today', 'future', 'finale', 'motion'],
    setCamera(name) {
      const v = VIEWS[name];
      if (!v) return;
      fixed = v;
      pipeline.cut();
      setMode('fixed');
    },
    setTimeScale(s) { timeScale = s; },
  };

  // look at every slice once behind the loading screen, so no shader compiles in the middle of the film
  const rounds = [...ERAS.map((e) => VIEWS[e.id]), VIEWS.finale, VIEWS.hero];
  for (const [i, v] of rounds.entries()) {
    await step('rehearsing the flight', 0.9 + (i / rounds.length) * 0.09);
    setCamera(v.position, v.target, v.fov);
    setWorld(0, v.hour ?? 0);
    render(true);
    await renderer.backend.device.queue.onSubmittedWorkDone();
  }
  pipeline.cut();

  setCamera(VIEWS.hero.position, VIEWS.hero.target, VIEWS.hero.fov);
  setWorld(0, 0);
  await step('ready', 1);

  const loading = document.getElementById('loading');
  if (!HUD) loading?.remove();
  else {
    loading?.classList.add('done');
    setTimeout(() => loading?.remove(), 900);
  }
  console.log(`[era] built in ${((performance.now() - t0) / 1000).toFixed(1)} s, quality ${quality.name}`);

  if (params.has('shot')) {
    render(true);
  } else {
    const cam = params.get('cam');
    if (cam && VIEWS[cam]) {
      if (HUD) takeOff(VIEWS[cam]);
      else window.__worldTaste.setCamera(cam);
      if (VIEWS[cam].hour) { setWorld(0, VIEWS[cam].hour); hourWant = VIEWS[cam].hour; }
    } else if (params.has('t') || !HUD || params.has('play')) playFilm(Number(params.get('t')) || 0);
    else setMode('title');

    let last = performance.now();
    let slow = 0, frames = 0;
    renderer.setAnimationLoop((now) => {
      window.__era.frames++;
      const real = (now - last) / 1000;
      const dt = Math.min(0.1, Math.max(0, real));
      last = now;
      tick(dt * timeScale);
      // if a weaker machine cannot hold the frame rate, give up some resolution rather than smoothness
      if (!fixedRatio && !params.has('noadapt') && real < 0.5) {
        slow += real;
        if (++frames >= 90) {
          const average = slow / frames;
          const next = average > 1 / 48 ? Math.max(0.6, adaptive - 0.1) : average < 1 / 58 ? Math.min(1, adaptive + 0.05) : adaptive;
          if (next !== adaptive) { adaptive = next; resize(); }
          slow = frames = 0;
        }
      }
    });
  }
  window.__era.ready = true;
}

boot().catch((e) => {
  console.error(e);
  if (label) label.textContent = e.message || String(e);
  document.getElementById('loading')?.classList.add('failed');
});
