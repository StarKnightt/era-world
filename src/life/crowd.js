// People. Small figures that walk, work, haul, sit round fires, row and pedal. One instanced shape per role,
// posed in the vertex shader; where each one is at time t is a pure function of time, so the film can render
// frame by frame and the lens check can ask about any moment. Legs cycle in step with the distance covered.
import * as THREE from 'three/webgpu';
import {
  Fn, attribute, positionGeometry, normalGeometry, normalLocal, vec3, float, sin, cos, abs, max, mix, step, fract,
} from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { heightAt, slopeAt } from '../world/layout.js';
import { Rng, mod } from '../core/math.js';

export const WALK = 0, IDLE = 1, WORK = 2, HAUL = 3, SIT = 4, ROW = 5, RIDE = 6, JAB = 7;
/** Nobody comes closer to the lens than this, metres. */
export const NEAR = 32;

const HIP = 0.85, SHOULDER = 1.4;
// limb: 0 body, 1 left leg, 2 right leg, 3 left arm, 4 right arm, 5 something that never moves (a bicycle)
// shade: 0 clothes, 1 skin, 2 trousers, 3 hair, 4 wood and hide, 5 metal
function part(geo, limb, shade, x, y, z, rx = 0, ry = 0, rz = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  if (rx) g.rotateX(rx);
  if (rz) g.rotateZ(rz);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  const n = g.attributes.position.count;
  const info = new Float32Array(n * 3);
  // whether this vertex bends with the torso
  const upper = (limb === 0 && y > HIP) || limb === 3 || limb === 4 ? 1 : 0;
  for (let i = 0; i < n; i++) info.set([limb, shade, upper], i * 3);
  g.setAttribute('info', new THREE.BufferAttribute(info, 3));
  g.setAttribute('pivot', new THREE.BufferAttribute(new Float32Array(n), 1));
  return g;
}
/** A leg that swings from a hip `z` metres fore or aft of the middle (four-legged animals). */
function hung(g, z) { g.attributes.pivot.array.fill(z); return g; }
/** Parts of an animal that must not bend the way a walking person's torso does. */
function stiff(g) { for (let i = 2; i < g.attributes.info.array.length; i += 3) g.attributes.info.array[i] = 0; return g; }
const box = (w, h, d, ...at) => part(new THREE.BoxGeometry(w, h, d), ...at);
const cyl = (top, bottom, h, n, ...at) => part(new THREE.CylinderGeometry(top, bottom, h, n), ...at);
const ball = (r, ...at) => part(new THREE.IcosahedronGeometry(r, 0), ...at);

const legs = (shade = 2) => [-1, 1].flatMap((s) => {
  const limb = s < 0 ? 1 : 2;
  return [box(0.17, 0.82, 0.2, limb, shade, s * 0.12, 0.45, 0), box(0.18, 0.09, 0.3, limb, 3, s * 0.12, 0.045, 0.05)];
});
const arms = (shade = 0) => [-1, 1].flatMap((s) => {
  const limb = s < 0 ? 3 : 4;
  return [box(0.12, 0.56, 0.13, limb, shade, s * 0.33, 1.17, 0), box(0.1, 0.13, 0.1, limb, 1, s * 0.33, 0.82, 0)];
});
const trunk = (shade = 0) => cyl(0.27, 0.2, 0.66, 7, 0, shade, 0, 1.17, 0);
const head = () => [ball(0.15, 0, 1, 0, 1.69, 0), ball(0.158, 0, 3, 0, 1.74, -0.035)];
const merge = (list) => mergeGeometries(list, false);

const oarsman = (s) => merge([...legs(1), trunk(), ...head(), ...arms(1), box(3.1, 0.07, 0.08, 4, 4, s * 1.5, 0.78, 0.2, 0, 0, -0.3 * s), box(0.7, 0.05, 0.22, 4, 4, s * 2.95, 0.34, 0.2, 0, 0, -0.3 * s)]);

const SHAPES = {
  // a horse in a cloth caparison: diagonal pairs of legs step together
  horse: () => merge([
    ...[[-0.2, 0.62, 1], [0.2, -0.62, 1], [0.2, 0.62, 2], [-0.2, -0.62, 2]].map(([x, z, limb]) => hung(box(0.15, 0.86, 0.17, limb, 4, x, 0.43, z), z)),
    stiff(box(0.6, 0.62, 1.6, 0, 4, 0, 1.16, 0)), stiff(box(0.66, 0.42, 1.12, 0, 0, 0, 1.12, -0.08)),
    stiff(box(0.3, 0.82, 0.36, 0, 4, 0, 1.66, 0.86, 0.62)), stiff(box(0.26, 0.28, 0.62, 0, 4, 0, 1.98, 1.28, 0.28)),
    stiff(box(0.1, 0.66, 0.5, 0, 3, 0, 1.78, 0.72, 0.62)), stiff(box(0.16, 0.74, 0.18, 0, 3, 0, 1.0, -0.92, 0.35)),
  ]),
  plain: () => merge([...legs(), trunk(), ...head(), ...arms()]),
  // long garment to the knee: ancient and medieval dress
  tunic: () => merge([...legs(1), cyl(0.2, 0.34, 0.56, 8, 0, 0, 0, 0.7, 0), trunk(), ...head(), ...arms(1)]),
  hunter: () => merge([
    ...legs(), trunk(), ...head(), ...arms(1), cyl(0.3, 0.36, 0.28, 7, 0, 4, 0, 1.36, -0.02), cyl(0.22, 0.3, 0.32, 7, 0, 4, 0, 0.8, 0),
    box(0.055, 2.5, 0.055, 4, 4, 0.37, 1.35, 0.1), cyl(0, 0.09, 0.32, 5, 4, 5, 0.37, 2.74, 0.1),
  ]),
  worker: () => merge([...legs(), trunk(), ...head(), ...arms(), cyl(0.17, 0.19, 0.09, 8, 0, 3, 0, 1.84, 0), box(0.2, 0.04, 0.14, 0, 3, 0, 1.81, 0.17)]),
  // carries a sack or a block on one shoulder
  bearer: () => merge([...legs(), trunk(), ...head(), ...arms(), box(0.42, 0.36, 0.66, 0, 4, 0.24, 1.66, -0.04)]),
  rower: () => oarsman(1),
  rowerL: () => oarsman(-1),
  cyclist: () => merge([
    ...legs(), trunk(), ...head(), ...arms(), ball(0.17, 0, 5, 0, 1.8, 0),
    ...[-0.58, 0.58].map((z) => part(new THREE.TorusGeometry(0.35, 0.08, 5, 12), 5, 3, 0, 0.38, z, 0, Math.PI / 2)),
    box(0.1, 0.11, 1.1, 5, 5, 0, 0.62, 0), box(0.1, 0.55, 0.1, 5, 5, 0, 0.6, -0.34), box(0.1, 0.62, 0.1, 5, 5, 0, 0.68, 0.52), box(0.46, 0.08, 0.09, 5, 5, 0, 0.99, 0.5), box(0.1, 0.1, 0.55, 5, 5, 0, 0.4, -0.3),
  ]),
  // mounted: helmet, surcoat in the instance colour, a lance with a pennant
  knight: () => merge([
    ...legs(5), trunk(), ball(0.19, 0, 5, 0, 1.7, 0), box(0.05, 0.3, 0.3, 0, 0, 0, 1.92, -0.04), ...arms(5),
    box(0.07, 3.4, 0.07, 4, 4, 0.4, 1.9, 0.05), box(0.04, 0.4, 0.7, 4, 0, 0.4, 3.3, -0.3), box(0.08, 0.62, 0.5, 3, 0, -0.43, 1.05, 0.12),
  ]),
};

/** The same figure from a long way off: two legs, a body, a head, and whatever gives its outline. */
function farShape(kind) {
  if (kind === 'horse') {
    return merge([
      ...[[0.62, 1], [-0.62, 2]].map(([z, limb]) => hung(box(0.5, 0.86, 0.18, limb, 4, 0, 0.43, z), z)),
      stiff(box(0.64, 0.58, 1.62, 0, 0, 0, 1.15, 0)), stiff(box(0.28, 0.8, 0.5, 0, 4, 0, 1.75, 1.0, 0.6)),
    ]);
  }
  const extra = kind === 'hunter' ? [box(0.09, 2.6, 0.09, 4, 4, 0.37, 1.35, 0.1)]
    : kind === 'knight' ? [box(0.1, 3.4, 0.1, 4, 4, 0.4, 1.9, 0.05)]
      : kind === 'bearer' ? [box(0.42, 0.36, 0.66, 0, 4, 0.24, 1.66, -0.04)]
        : kind === 'cyclist' ? [box(0.12, 0.6, 1.5, 5, 3, 0, 0.4, 0)]
          : kind.startsWith('rower') ? [box(3.1, 0.09, 0.1, 4, 4, kind === 'rower' ? 1.5 : -1.5, 0.7, 0.2)] : [];
  return merge([box(0.17, 0.86, 0.2, 1, 2, -0.12, 0.45, 0), box(0.17, 0.86, 0.2, 2, 2, 0.12, 0.45, 0), box(0.5, 0.68, 0.28, 0, 0, 0, 1.17, 0), box(0.27, 0.3, 0.27, 0, 1, 0, 1.68, 0), ...extra]);
}

const SKIN = [0.30, 0.15, 0.075], SKIN2 = [0.58, 0.35, 0.21];

export function createCrowd({ scene, sky }) {
  const people = [];

  /**
   * One person. Standing by default; `wander` walks them round a small circle. `y` pins them to a deck, a wall or
   * a terrace instead of the ground.
   */
  function add(kind, x, z, { y = null, heading = 0, pose = IDLE, color = 0xd8c8a8, scale = 1.2, wander = 0 } = {}) {
    const p = { kind, x, y, z, heading, pose, color, scale, wander };
    if (wander > 0 && pose === IDLE) p.pose = WALK;
    people.push(p);
    return p;
  }
  /** Walks (or hauls, or rides) along a route: path is a movers Path. */
  function walk(path, { kind = 'plain', offset = 0, speed = 1.2, mode = 'pingpong', lane = 0, y = null, color = 0xd8c8a8, scale = 1.2, pose = WALK, lift = 0 } = {}) {
    people.push({ kind, path, offset, speed, mode, lane, y, color, scale, pose, lift });
  }
  /** Sits or stands on something that moves (a boat, a horse, a sledge). at = [right, up, forward] in its frame. */
  function aboard(carrier, state, at, { kind = 'plain', color = 0xd8c8a8, scale = 1.2, pose = IDLE, turn = 0 } = {}) {
    people.push({ kind, carrier, state, at, color, scale, pose, turn });
  }

  const tmp = {}, pt = {};
  function place(p, t, out) {
    if (p.carrier) {
      p.state(p.carrier, t, tmp);
      const s = Math.sin(tmp.yaw), c = Math.cos(tmp.yaw), [r, u, f] = p.at, k = p.carrier.scale ?? 1;
      out.x = tmp.x + (r * c + f * s) * k;
      out.z = tmp.z + (-r * s + f * c) * k;
      out.y = tmp.y + u * k;
      out.yaw = tmp.yaw + p.turn;
    } else if (p.path) {
      const L = p.path.length;
      let s = p.offset + p.speed * t, dir = 1;
      if (p.mode === 'pingpong') { s = mod(s, L * 2); if (s > L) { s = L * 2 - s; dir = -1; } } else s = mod(s, L);
      p.path.at(s, pt);
      const hx = pt.dx * dir, hz = pt.dz * dir, hl = Math.hypot(hx, hz) || 1;
      out.x = pt.x - (hz / hl) * p.lane;
      out.z = pt.z + (hx / hl) * p.lane;
      // y: 'path' follows the route's own heights (a ramp, a bridge deck); a number pins it; otherwise the ground
      out.y = (p.y === 'path' ? pt.y : p.y ?? heightAt(out.x, out.z)) + p.lift;
      out.yaw = Math.atan2(hx, hz);
    } else if (p.wander > 0) {
      const w = p.wander, a = p.phase + (t * 0.75) / w * p.turnWay;
      out.x = p.x + Math.cos(a) * w;
      out.z = p.z + Math.sin(a) * w;
      out.y = p.y ?? heightAt(out.x, out.z);
      out.yaw = Math.atan2(-Math.sin(a) * p.turnWay, Math.cos(a) * p.turnWay);
    } else {
      out.x = p.x;
      out.z = p.z;
      out.y = p.y ?? (p.ground ??= heightAt(p.x, p.z));
      out.yaw = p.heading;
    }
    return out;
  }
  const moves = (p) => p.carrier || p.path || p.wander > 0;

  /** Drop anyone the film would fly too close to. Call before build(). */
  function keepClear(cameraAt, duration) {
    const eye = [];
    for (let t = 0; t <= duration; t += 0.25) eye.push(cameraAt(t).position);
    const rng = new Rng(61);
    const out = {};
    let dropped = 0;
    for (let i = people.length - 1; i >= 0; i--) {
      const p = people[i];
      // nobody stands on a cliff face
      if (!p.carrier && !p.path && p.y == null && slopeAt(p.x, p.z, 3) > 0.28) { people.splice(i, 1); dropped++; continue; }
      p.phase ??= rng.range(0, Math.PI * 2);
      p.turnWay ??= rng.sign();
      const near = (k) => {
        place(p, k * 0.25, out);
        const dx = eye[k][0] - out.x, dy = eye[k][1] - out.y - 1, dz = eye[k][2] - out.z;
        return dx * dx + dy * dy + dz * dz < NEAR * NEAR;
      };
      let bad = false;
      for (let k = 0; k < eye.length && !bad; k++) bad = near(k);
      if (bad) { people.splice(i, 1); dropped++; }
    }
    return dropped;
  }

  const groups = [];
  function build() {
    const time = sky.u.time;
    const info = attribute('info', 'vec3');
    const iPos = attribute('iPos', 'vec4');
    const iAnim = attribute('iAnim', 'vec4');      // pose, phase, scale, radians per second
    const iColor = attribute('iColor', 'vec3');
    const limb = info.x, shade = info.y, upper = info.z;
    const hip = vec3(0, 0, attribute('pivot', 'float'));
    const is = (v, k) => step(abs(v.sub(k)), 0.5);

    const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.84, metalness: 0 });
    material.positionNode = Fn(() => {
      const pose = iAnim.x, ph = time.mul(iAnim.w).add(iAnim.y);
      const walk = is(pose, WALK), idle = is(pose, IDLE), work = is(pose, WORK), haul = is(pose, HAUL);
      const sit = is(pose, SIT), row = is(pose, ROW), ride = is(pose, RIDE), jab = is(pose, JAB);
      const legL = is(limb, 1), legR = is(limb, 2), armL = is(limb, 3), armR = is(limb, 4);
      const side = legL.sub(legR).add(armL).sub(armR);
      const swing = sin(ph);
      const legA = walk.mul(swing.mul(side).mul(0.55))
        .add(haul.mul(swing.mul(side).mul(0.4)))
        .add(sit.add(row).mul(-1.45))
        .add(ride.mul(swing.mul(side).mul(0.45).sub(0.8)))
        .add(work.add(jab.mul(2)).mul(side.mul(0.17)))
        .add(idle.mul(side.mul(0.04)));
      const hammer = sin(ph.mul(2.2));
      const gesture = max(sin(ph.mul(0.27)).sub(0.75), 0).mul(-5.5).mul(armR);
      const armA = walk.mul(swing.mul(side).mul(-0.45))
        .add(idle.mul(sin(ph.mul(0.5).add(side)).mul(0.1).add(gesture)))
        .add(work.mul(hammer.mul(0.75).sub(1.5)))
        .add(haul.mul(-1.2))
        .add(sit.mul(sin(ph.mul(0.7).add(side.mul(2))).mul(0.16).sub(0.62)))
        .add(row.mul(swing.mul(0.45).sub(1.2)))
        .add(ride.mul(-1.15))
        .add(jab.mul(mix(float(-1.1), max(swing, 0).mul(1.2).sub(2.5), armR)));
      const lean = walk.mul(0.07)
        .add(idle.mul(sin(ph.mul(0.31)).mul(0.035)))
        .add(work.mul(hammer.mul(0.12).add(0.3)))
        .add(haul.mul(swing.mul(0.05).add(0.52)))
        .add(sit.mul(0.1))
        .add(row.mul(swing.mul(0.38)))
        .add(ride.mul(0.45))
        .add(jab.mul(swing.mul(0.12).add(0.16)))
        .mul(upper);
      const drop = sit.mul(0.56).add(row.mul(0.5)).add(walk.add(haul).mul(abs(cos(ph)).mul(-0.04))).mul(is(limb, 5).oneMinus());

      // turn about the horizontal axis at height `at`: a positive angle swings what is above it forward
      const turn = (v, angle, at) => {
        const c = cos(angle), s = sin(angle), y = v.y.sub(at);
        return vec3(v.x, y.mul(c).sub(v.z.mul(s)).add(at), y.mul(s).add(v.z.mul(c)));
      };
      const isArm = armL.add(armR), isLeg = legL.add(legR);
      const p0 = positionGeometry, n0 = normalGeometry;
      let p = mix(p0, turn(p0, armA, float(SHOULDER)), isArm);
      let n = mix(n0, turn(n0, armA, float(0)), isArm);
      p = mix(p, turn(p.sub(hip), legA, float(HIP)).add(hip), isLeg);
      n = mix(n, turn(n, legA, float(0)), isLeg);
      p = turn(p, lean, float(HIP));
      n = turn(n, lean, float(0));
      p = p.sub(vec3(0, drop, 0)).mul(iAnim.z);
      const c = cos(iPos.w), s = sin(iPos.w);
      const spin = (v) => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
      normalLocal.assign(spin(n));
      return spin(p).add(iPos.xyz);
    })();

    const tone = fract(iAnim.y.mul(7.31));
    const skin = mix(vec3(...SKIN), vec3(...SKIN2), tone);
    let col = iColor;
    col = mix(col, skin, step(0.5, shade));
    col = mix(col, iColor.mul(0.3).add(vec3(0.03, 0.024, 0.02)), step(1.5, shade));
    col = mix(col, vec3(0.03, 0.02, 0.012), step(2.5, shade));
    col = mix(col, vec3(0.16, 0.085, 0.035), step(3.5, shade));
    col = mix(col, vec3(0.42, 0.43, 0.45), step(4.5, shade));
    material.colorNode = col;

    // grouped by role and by patch of ground, so whatever is out of view or far off can be treated as one
    const byKind = new Map();
    const first = {};
    for (const p of people) {
      p.phase ??= 0;
      p.turnWay ??= 1;
      place(p, 0, first);
      const key = `${p.kind}|${Math.floor(first.x / 260)}|${Math.floor(first.z / 260)}`;
      if (!byKind.has(key)) byKind.set(key, []);
      byKind.get(key).push(p);
    }
    const rng = new Rng(77);
    const c = new THREE.Color();
    const shapes = {}, simple = {};
    for (const [key, list] of byKind) {
      const kind = key.split('|')[0];
      const dressed = (base) => {
        const geo = new THREE.InstancedBufferGeometry();
        for (const name of ['position', 'normal', 'info', 'pivot']) geo.setAttribute(name, base.attributes[name]);
        return geo;
      };
      const g = dressed((shapes[kind] ??= SHAPES[kind]()));
      const coarse = dressed((simple[kind] ??= farShape(kind)));
      const pos = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 4), 4);
      pos.setUsage(THREE.DynamicDrawUsage);
      const anim = new Float32Array(list.length * 4), color = new Float32Array(list.length * 3);
      const out = {};
      list.forEach((p, i) => {
        p.phase ??= rng.range(0, Math.PI * 2);
        p.turnWay ??= rng.sign();
        const speed = p.path ? p.speed : p.wander ? 0.75 : 0;
        // a full stride (two steps) covers about 1.35 m at full size
        const rate = p.pose === WALK || p.pose === HAUL ? (Math.max(speed, 0.35) / (1.35 * p.scale)) * Math.PI * 2
          : p.pose === ROW ? 2.4 : p.pose === RIDE ? 5.5 : p.pose === WORK ? rng.range(1.6, 2.6) : p.pose === JAB ? rng.range(1.8, 3.2) : rng.range(1.1, 2);
        anim.set([p.pose, p.phase, p.scale * rng.range(0.93, 1.07), rate], i * 4);
        c.setHex(p.color);
        color.set([c.r, c.g, c.b], i * 3);
        place(p, 0, out);
        pos.array.set([out.x, out.y, out.z, out.yaw], i * 4);
      });
      const anims = new THREE.InstancedBufferAttribute(anim, 4), colors = new THREE.InstancedBufferAttribute(color, 3);
      // a sphere round everywhere these people go during the film
      const box = new THREE.Box3(), q = new THREE.Vector3();
      for (const p of list) {
        for (let t = 0; t <= (moves(p) ? 73 : 0); t += 6) { place(p, t, out); box.expandByPoint(q.set(out.x, out.y, out.z)); }
      }
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      sphere.radius += 6;
      const [near, far] = [g, coarse].map((geo, i) => {
        geo.setAttribute('iPos', pos);
        geo.setAttribute('iAnim', anims);
        geo.setAttribute('iColor', colors);
        geo.instanceCount = list.length;
        geo.boundingSphere = sphere;
        const mesh = new THREE.Mesh(geo, material);
        mesh.castShadow = i === 0;
        mesh.receiveShadow = true;
        mesh.name = `people:${key}:${i ? 'far' : 'near'}`;
        scene.add(mesh);
        return mesh;
      });
      far.visible = false;
      groups.push({ list, pos, moving: list.some(moves), near, far, sphere });
    }
    return people.length;
  }

  const at = {};
  function update(t) {
    for (const g of groups) {
      if (!g.moving || !(g.near.visible || g.far.visible)) continue;
      const a = g.pos.array;
      for (let i = 0; i < g.list.length; i++) {
        const p = g.list[i];
        if (!moves(p)) continue;
        place(p, t, at);
        a[i * 4] = at.x; a[i * 4 + 1] = at.y; a[i * 4 + 2] = at.z; a[i * 4 + 3] = at.yaw;
      }
      g.pos.needsUpdate = true;
    }
  }

  /**
   * Close to, the full figure with its shadow; further off, the simple one; past `reach`, where a person is
   * hardly a pixel, nothing.
   */
  function cull(camera, detail = 1) {
    for (const g of groups) {
      const d = Math.max(0, camera.position.distanceTo(g.sphere.center) - g.sphere.radius * 0.7);
      g.near.visible = d < 170 * detail;
      g.far.visible = !g.near.visible && d < 640 * detail;
    }
  }

  /** Where everyone is at time t, for the lens check. */
  function list(t, out = []) {
    const o = {};
    for (const p of people) {
      place(p, t, o);
      out.push({ x: o.x, y: o.y + 1, z: o.z, radius: 0.95 * p.scale, wander: 0 });
    }
    return out;
  }

  return { add, walk, aboard, keepClear, build, update, cull, list, get count() { return people.length; } };
}
