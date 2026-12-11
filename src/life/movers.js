// Everything that travels: boats, carts, trains, traffic, herds, flying pods — each a pure function of time
// along a path, instanced by shape. Plus the things that turn: windmill sails, turbines, wheels.
import * as THREE from 'three/webgpu';
import { MODELS } from './models.js';
import { Rng, clamp, mod } from '../core/math.js';
import { heightAt } from '../world/layout.js';

/** A polyline you can ask for the point `s` metres along. */
export class Path {
  constructor(points, { closed = false } = {}) {
    this.closed = closed;
    this.p = closed ? [...points, points[0]] : points;
    this.s = [0];
    for (let i = 1; i < this.p.length; i++) {
      const a = this.p[i - 1], b = this.p[i];
      this.s.push(this.s[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
    }
    this.length = this.s[this.s.length - 1];
  }
  at(s, out = {}) {
    s = this.closed ? mod(s, this.length) : clamp(s, 0, this.length);
    let lo = 0, hi = this.s.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.s[m] <= s) lo = m; else hi = m; }
    const a = this.p[lo], b = this.p[hi], len = Math.max(1e-6, this.s[hi] - this.s[lo]);
    const t = (s - this.s[lo]) / len;
    out.x = a[0] + (b[0] - a[0]) * t;
    out.y = a[1] + (b[1] - a[1]) * t;
    out.z = a[2] + (b[2] - a[2]) * t;
    out.dx = (b[0] - a[0]) / len;
    out.dy = (b[1] - a[1]) / len;
    out.dz = (b[2] - a[2]) / len;
    return out;
  }
}

/** Smooth a few control points into a dense polyline. */
export function curve(points, samples = 120, closed = false) {
  const c = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed, 'centripetal');
  const out = c.getSpacedPoints(samples).map((v) => [v.x, v.y, v.z]);
  if (closed) out.pop();
  return out;
}

const FLYING = new Set(['pod', 'airship', 'balloon']);

export function createMovers({ scene }) {
  const movers = [];
  const statics = [];                  // animals and people standing about
  const rotors = [];

  /**
   * type: a key of MODELS. mode: 'loop' wraps, 'pingpong' turns round at the ends.
   * lane: sideways offset. ground: stick to the terrain. bob: float.
   */
  function add(type, path, { offset = 0, speed = 8, color = 0xffffff, mode = 'loop', lane = 0, ground = false, bob = 0, scale = 1, lift = 0 } = {}) {
    movers.push({ type, path, offset, speed, color, mode, lane, ground, bob, scale, lift });
  }
  /** Fill a path with n evenly (but not too evenly) spaced travellers. */
  function stream(type, path, n, { colors = [0xffffff], seed = 1, jitter = 0.7, ...opts } = {}) {
    const rng = new Rng(seed);
    for (let i = 0; i < n; i++) {
      add(typeof type === 'function' ? type(rng, i) : type, path, {
        offset: ((i + rng.range(-jitter, jitter) * 0.5) / n) * (opts.mode === 'pingpong' ? path.length * 2 : path.length),
        color: rng.pick(colors), ...opts,
      });
    }
  }
  function stand(type, x, z, { heading = 0, scale = 1, color = 0xffffff, y = null, wander = 0, seed = 0 } = {}) {
    statics.push({ type, x, y: y ?? heightAt(x, z), z, heading, scale, color, wander, seed: seed || x * 0.37 + z * 0.73 });
  }
  /** An object that spins about its local z axis. */
  function rotor(object, speed, phase = 0) { rotors.push({ object, speed, phase }); scene.add(object.userData.mount ?? object); }

  const out = {};
  function stateAt(m, t, res) {
    let s = m.offset + m.speed * t;
    let dir = 1;
    if (m.mode === 'pingpong') {
      const L = m.path.length;
      s = mod(s, L * 2);
      if (s > L) { s = L * 2 - s; dir = -1; }
    } else s = mod(s, m.path.length);
    m.path.at(s, out);
    const hx = out.dx * dir, hz = out.dz * dir, hy = out.dy * dir;
    const hl = Math.hypot(hx, hz) || 1;
    res.x = out.x + (hz / hl) * -m.lane;
    res.z = out.z + (hx / hl) * m.lane;
    res.y = (m.ground ? heightAt(res.x, res.z) : out.y) + m.lift;
    if (m.bob) res.y += Math.sin(t * 1.4 + m.offset) * m.bob;
    res.yaw = Math.atan2(hx, hz);
    res.pitch = m.ground ? 0 : -Math.atan2(hy, hl);
    return res;
  }
  function staticAt(m, t, res) {
    const w = m.wander;
    const a = t * 0.11 + m.seed;
    res.x = m.x + (w ? Math.sin(a) * w + Math.sin(a * 2.3) * w * 0.3 : 0);
    res.z = m.z + (w ? Math.cos(a * 0.8) * w : 0);
    res.y = w ? heightAt(res.x, res.z) : m.y;
    res.yaw = w ? Math.atan2(Math.cos(a) * w, -Math.sin(a * 0.8) * 0.8 * w) : m.heading;
    res.pitch = 0;
    return res;
  }

  const groups = new Map();
  const matte = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, side: THREE.DoubleSide });
  const gloss = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.28, side: THREE.DoubleSide });
  const GLOSSY = new Set(['car', 'suv', 'van', 'truck', 'bus', 'maglev', 'pod', 'yacht', 'ship']);

  function build() {
    const all = [...movers.map((m) => ({ m, fn: stateAt })), ...statics.map((m) => ({ m, fn: staticAt }))];
    for (const entry of all) {
      let g = groups.get(entry.m.type);
      if (!g) groups.set(entry.m.type, (g = []));
      g.push(entry);
    }
    const c = new THREE.Color();
    for (const [type, entries] of groups) {
      const geo = MODELS[type]();
      const mesh = new THREE.InstancedMesh(geo, GLOSSY.has(type) ? gloss : matte, entries.length);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      entries.forEach((e, i) => mesh.setColorAt(i, c.setHex(e.m.color)));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.name = `movers:${type}`;
      scene.add(mesh);
      entries.mesh = mesh;
    }
    return all.length;
  }

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), p = new THREE.Vector3(), sc = new THREE.Vector3();
  const res = {};
  function update(t) {
    for (const entries of groups.values()) {
      const mesh = entries.mesh;
      for (let i = 0; i < entries.length; i++) {
        const { m, fn } = entries[i];
        fn(m, t, res);
        q.setFromEuler(e.set(res.pitch, res.yaw, 0));
        m4.compose(p.set(res.x, res.y, res.z), q, sc.setScalar(m.scale));
        mesh.setMatrixAt(i, m4);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (const r of rotors) r.object.rotation.z = r.phase + r.speed * t;
  }

  /** Positions of everything airborne at time t, for the lens-distance check. */
  function flyers(t, list) {
    for (const m of movers) {
      if (!FLYING.has(m.type)) continue;
      const r = stateAt(m, t, {});
      const radius = (m.type === 'pod' ? 3.5 : m.type === 'airship' ? 22 : 9) * m.scale;
      list.push({ kind: m.type, x: r.x, y: r.y, z: r.z, radius });
    }
  }

  const isPerson = (s) => s.type === 'person' || s.type === 'hunter';
  /** Everyone standing about, for the check that the film never flies close to a person. */
  const people = () => statics.filter(isPerson).map((s) => ({ x: s.x, y: s.y + 1, z: s.z, radius: 0.9 * s.scale, wander: s.wander || 0 }));

  /**
   * Nothing that flies may come near the lens, and the film never flies close to a person. Flyers that would
   * are moved to another point on their route (or dropped), and people too near the flight path are removed.
   * Call before build().
   */
  function keepClear(cameraAt, duration) {
    const eye = [];
    for (let t = 0; t <= duration; t += 0.1) eye.push(cameraAt(t).position);
    for (let i = statics.length - 1; i >= 0; i--) {
      const s = statics[i];
      if (!isPerson(s)) continue;
      const reach = 64 + (s.wander || 0);
      if (eye.some((e) => (e[0] - s.x) ** 2 + (e[1] - s.y - 1) ** 2 + (e[2] - s.z) ** 2 < reach * reach)) statics.splice(i, 1);
    }
    const NEAR = { pod: 62, airship: 130, balloon: 95 };
    const r = {};
    const clear = (m) => eye.every((e, i) => {
      stateAt(m, i * 0.1, r);
      return (e[0] - r.x) ** 2 + (e[1] - r.y) ** 2 + (e[2] - r.z) ** 2 > NEAR[m.type] ** 2;
    });
    let moved = 0, dropped = 0;
    for (let i = movers.length - 1; i >= 0; i--) {
      const m = movers[i];
      if (!FLYING.has(m.type) || clear(m)) continue;
      const start = m.offset;
      let ok = false;
      for (let k = 1; k < 23 && !ok; k++) {
        m.offset = start + (k * m.path.length) / 23;
        ok = clear(m);
      }
      if (ok) moved++;
      else { movers.splice(i, 1); dropped++; }
    }
    return { moved, dropped };
  }

  return { add, stream, stand, rotor, build, update, flyers, people, keepClear, movers };
}
