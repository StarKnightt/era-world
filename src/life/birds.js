// Flocks: egrets over the river, crows over the town, gulls in the harbour. Analytic paths, wings flapped on
// the GPU.
import * as THREE from 'three/webgpu';
import { attribute, positionLocal, vec3, sin, uniform } from 'three/tsl';
import { Rng } from '../core/math.js';

export function createBirds({ scene, sky }) {
  const flocks = [];
  /** centre, orbit radius, angular speed (rad/s), count, spread (m), colour, wingspan scale */
  function flock(x, y, z, { radius = 60, speed = 0.12, count = 24, spread = 18, color = 0x241c16, size = 1, phase = 0, squash = 0.6 } = {}) {
    const rng = new Rng(flocks.length * 311 + 17);
    const birds = Array.from({ length: count }, () => ({
      ox: rng.range(-1, 1) * spread, oy: rng.range(-0.35, 0.35) * spread, oz: rng.range(-1, 1) * spread,
      p: rng.range(0, 6.28), f: rng.range(0.8, 1.25), s: rng.range(0.8, 1.2) * size,
    }));
    flocks.push({ x, y, z, radius, speed, spread, color, phase, squash, birds });
  }

  function birdAt(f, b, t, out) {
    const a = f.phase + f.speed * t;
    const cx = f.x + Math.cos(a) * f.radius, cz = f.z + Math.sin(a) * f.radius * f.squash;
    const hx = -Math.sin(a) * f.radius * Math.sign(f.speed), hz = Math.cos(a) * f.radius * f.squash * Math.sign(f.speed);
    out.x = cx + b.ox + Math.sin(t * 0.7 * b.f + b.p) * 3;
    out.y = f.y + b.oy + Math.sin(a * 2.3) * 6 + Math.sin(t * 1.1 * b.f + b.p * 2) * 1.6;
    out.z = cz + b.oz + Math.cos(t * 0.6 * b.f + b.p) * 3;
    out.yaw = Math.atan2(hx, hz);
    out.size = b.s;
    return out;
  }

  let mesh = null;
  const flat = [];
  function build() {
    for (const f of flocks) for (const b of f.birds) flat.push({ f, b });
    // body and two swept wings, nose toward +z, wingspan about 2 m
    const pos = [
      0, 0, 0.55, 0.09, 0, -0.1, -0.09, 0, -0.1,
      0.09, 0, -0.1, 0, 0, -0.62, -0.09, 0, -0.1,
      0.06, 0, 0.18, 0.62, 0, 0.0, 0.07, 0, -0.14,
      0.62, 0, 0.0, 1.15, 0, -0.3, 0.07, 0, -0.14,
      -0.06, 0, 0.18, -0.07, 0, -0.14, -0.62, 0, 0.0,
      -0.62, 0, 0.0, -0.07, 0, -0.14, -1.15, 0, -0.3,
    ];
    const wing = [0, 0, 0, 0, 0, 0, 0, 0.6, 0, 0.6, 1, 0, 0, 0, 0.6, 0.6, 0, 1];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('wing', new THREE.Float32BufferAttribute(wing, 1));
    const phase = new Float32Array(flat.length * 2);
    flat.forEach(({ b }, i) => phase.set([b.p, b.f], i * 2));
    g.setAttribute('beat', new THREE.InstancedBufferAttribute(phase, 2));
    g.computeVertexNormals();
    const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    const beat = attribute('beat', 'vec2');
    const w = attribute('wing', 'float');
    // flap, then glide for a while
    const flap = sin(sky.u.time.mul(beat.y.mul(8.5)).add(beat.x)).mul(sin(sky.u.time.mul(0.55).add(beat.x.mul(3))).mul(0.4).add(0.6));
    mat.positionNode = positionLocal.add(vec3(0, flap.mul(w).mul(0.55), 0));
    mesh = new THREE.InstancedMesh(g, mat, flat.length);
    const c = new THREE.Color();
    flat.forEach(({ f }, i) => mesh.setColorAt(i, c.setHex(f.color)));
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.name = 'birds';
    scene.add(mesh);
    return flat.length;
  }

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3();
  const out = {};
  function update(t, camera) {
    for (let i = 0; i < flat.length; i++) {
      birdAt(flat[i].f, flat[i].b, t, out);
      p.set(out.x, out.y, out.z);
      // in free flight a bird that would hit the lens simply is not drawn
      const near = camera ? Math.min(1, Math.max(0, (camera.position.distanceTo(p) - 14) / 10)) : 1;
      m4.compose(p, q.setFromAxisAngle(up, out.yaw), s.setScalar(out.size * near));
      mesh.setMatrixAt(i, m4);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  function flyers(t, list) {
    for (const { f, b } of flat) {
      const r = birdAt(f, b, t, {});
      list.push({ kind: 'bird', x: r.x, y: r.y, z: r.z, radius: 1.2 * r.size });
    }
  }

  return { flock, build, update, flyers };
}
