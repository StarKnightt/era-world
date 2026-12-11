// Small hand-built shapes for everything that moves. Forward is +z, the ground or waterline is y = 0.
// Vertex colours; white areas take the instance's own colour.
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const v = new THREE.Vector3();
const s = new THREE.Vector3();

function part(geo, color, x = 0, y = 0, z = 0, { rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  g.applyMatrix4(m4.compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), s.set(sx, sy, sz)));
  const c = new THREE.Color(color);
  const col = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < g.attributes.position.count; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  return g;
}
const box = (w, h, d, color, x, y, z, o) => part(new THREE.BoxGeometry(w, h, d), color, x, y, z, o);
const cyl = (r1, r2, h, n, color, x, y, z, o) => part(new THREE.CylinderGeometry(r1, r2, h, n), color, x, y, z, o);
const ball = (r, color, x, y, z, o, n = 10) => part(new THREE.SphereGeometry(r, n, Math.max(5, n - 3)), color, x, y, z, o);
const tube = (pts, r, color, n = 10, sides = 5) => part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), n, r, sides, false), color);
/** A tube that thins from radius r0 at its start to r1 at its tip: trunks, tusks, tails. */
function taper(pts, r0, r1, color, n = 20, sides = 8) {
  const path = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(path, n, r0, sides, false);
  const p = g.attributes.position, at = new THREE.Vector3(), here = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    path.getPointAt(i / n, at);
    const k = 1 + (r1 / r0 - 1) * (i / n);
    for (let j = 0; j <= sides; j++) {
      const v = i * (sides + 1) + j;
      here.fromBufferAttribute(p, v).sub(at).multiplyScalar(k).add(at);
      p.setXYZ(v, here.x, here.y, here.z);
    }
  }
  return part(g, color);
}
const merge = (list) => { const g = mergeGeometries(list, false); g.computeBoundingSphere(); return g; };

/** A boat hull: pointed at both ends, flared, with a flat deck. */
function hull(length, beam, depth, color, deckColor, rise = 0.5) {
  const n = 14;
  const pos = [], col = [];
  const side = new THREE.Color(color), deck = new THREE.Color(deckColor);
  const station = (i) => {
    const t = i / n * 2 - 1;
    const w = (beam / 2) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 2.4)), 0.7) + 0.04;
    const z = t * length / 2;
    const top = depth * (0.62 + rise * Math.pow(Math.abs(t), 3));
    return { z, w, top };
  };
  const tri = (a, b, c, k) => { pos.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) col.push(k.r, k.g, k.b); };
  for (let i = 0; i < n; i++) {
    const a = station(i), b = station(i + 1);
    for (const sgn of [-1, 1]) {
      const at = [sgn * a.w, a.top, a.z], bt = [sgn * b.w, b.top, b.z];
      const ab = [sgn * a.w * 0.5, -depth * 0.35, a.z * 0.92], bb = [sgn * b.w * 0.5, -depth * 0.35, b.z * 0.92];
      if (sgn > 0) { tri(ab, bb, bt, side); tri(ab, bt, at, side); } else { tri(bb, ab, at, side); tri(bb, at, bt, side); }
    }
    const l0 = [-a.w, a.top * 0.9, a.z], r0 = [a.w, a.top * 0.9, a.z], l1 = [-b.w, b.top * 0.9, b.z], r1 = [b.w, b.top * 0.9, b.z];
    tri(l0, l1, r1, deck); tri(l0, r1, r0, deck);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** A sail bellied by the wind. */
function sail(w, h, color, x, y, z, belly = 1.1, taperTop = 1) {
  const g = new THREE.PlaneGeometry(w, h, 6, 5);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / w + 0.5, t = p.getY(i) / h + 0.5;
    p.setX(i, p.getX(i) * (1 + (taperTop - 1) * t));
    p.setZ(i, Math.sin(u * Math.PI) * Math.sin(Math.min(1, t * 0.85 + 0.1) * Math.PI) * belly);
  }
  g.computeVertexNormals();
  return part(g, color, x, y, z);
}

/** Roughens a part into matted hair: ragged outline, streaked colour, sun-bleached on the back. */
function shag(g, amount = 0.14) {
  const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color;
  const hash = (a, b, d) => { const h = Math.sin(a * 127.1 + b * 311.7 + d * 74.7) * 43758.5453; return h - Math.floor(h); };
  for (let i = 0; i < p.count; i++) {
    const x = Math.round(p.getX(i) * 40) / 40, y = Math.round(p.getY(i) * 40) / 40, z = Math.round(p.getZ(i) * 40) / 40;
    const k = (hash(x, y, z) - 0.4) * amount;
    p.setXYZ(i, p.getX(i) + n.getX(i) * k, p.getY(i) + n.getY(i) * k - Math.max(0, k) * 0.8, p.getZ(i) + n.getZ(i) * k);
    const tone = 0.62 + hash(Math.round(x * 5), Math.round(y * 1.5), Math.round(z * 5)) * 0.75 + Math.max(0, y - 3.1) * 0.28;
    c.setXYZ(i, c.getX(i) * tone, c.getY(i) * tone * 0.98, c.getZ(i) * tone * 0.94);
  }
  // the smooth normals stay: the ragged edge and streaked colour read as hair, new normals would read as rock
  return g;
}
/** Long hair hanging in a skirt along the flanks, the chest and under the chin. */
const fringe = () => Array.from({ length: 150 }, (_, i) => {
  const t = (i * 0.618034) % 1, u = (i * 0.754877) % 1;
  const side = i % 2 ? 1 : -1;
  const z = -2.0 + t * 4.2;
  const front = Math.max(0, z - 0.4);
  const x = side * (1.3 - Math.abs(z + 0.2) * 0.12 + u * 0.14);
  const y = 1.75 + u * 0.9 + front * 0.16;
  const long = 0.55 + ((i * 7) % 11) * 0.085;
  return part(new THREE.ConeGeometry(0.15, long, 4), [0x3a2414, 0x5a3a20, 0x2c1b0e, 0x7a5430][i % 4], x, y - long * 0.25, z, { rx: Math.PI, rz: side * 0.12 });
});

const wheel = (r, w, x, y, z, color = 0x1c1a18) => cyl(r, r, w, 10, color, x, y, z, { rz: Math.PI / 2 });

/**
 * A convex side profile of [z, y] points, swept across a half width that narrows by `tuck` toward the top:
 * the shape of a car body or its glasshouse. Points run along the bottom toward +z, then back over the top.
 */
function shell(profile, half, color, tuck = 0) {
  const ys = profile.map((p) => p[1]);
  const lo = Math.min(...ys), span = Math.max(...ys) - lo || 1;
  const side = (i, sgn) => { const [z, y] = profile[i]; return [sgn * half * (1 - tuck * ((y - lo) / span)), y, z]; };
  const pos = [];
  const n = profile.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    pos.push(...side(i, -1), ...side(i, 1), ...side(j, 1), ...side(i, -1), ...side(j, 1), ...side(j, -1));
  }
  for (let i = 1; i < n - 1; i++) pos.push(...side(0, 1), ...side(i + 1, 1), ...side(i, 1), ...side(0, -1), ...side(i, -1), ...side(i + 1, -1));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return part(g, color);
}
/** Four (or more) wheels with pale hubs, tucked just inside the body. */
const wheels = (r, w, x, zs) => [-1, 1].flatMap((a) => zs.flatMap((z) => [wheel(r, w, a * x, r, z, 0x161616), wheel(r * 0.52, 0.04, a * (x + w / 2 + 0.01), r, z, 0x8a8c8e)]));
const GLASS = 0x222c34;

export const MODELS = {
  // road vehicles at true size: a saloon is 4.5 m long, 1.8 wide and 1.45 high
  car: () => merge([
    shell([[-2.18, 0.3], [2.12, 0.3], [2.26, 0.52], [2.16, 0.76], [1.15, 0.94], [-2.02, 0.98], [-2.25, 0.78]], 0.9, 0xffffff, 0.05),
    shell([[-1.62, 0.95], [1.12, 0.93], [0.36, 1.38], [-1.08, 1.41]], 0.83, GLASS, 0.2),
    shell([[-1.12, 1.39], [0.4, 1.36], [0.22, 1.45], [-0.98, 1.47]], 0.67, 0xffffff, 0.08),
    box(1.45, 0.11, 0.05, 0x7a1c16, 0, 0.74, -2.23), box(1.35, 0.09, 0.05, 0xc8c8bc, 0, 0.62, 2.22),
    ...wheels(0.32, 0.22, 0.8, [-1.38, 1.36]),
  ]),
  suv: () => merge([
    shell([[-2.28, 0.4], [2.18, 0.4], [2.32, 0.72], [2.2, 1.02], [1.1, 1.14], [-2.32, 1.16]], 0.95, 0xffffff, 0.04),
    shell([[-2.26, 1.12], [1.12, 1.11], [0.46, 1.66], [-2.14, 1.69]], 0.89, GLASS, 0.14),
    shell([[-2.16, 1.67], [0.5, 1.64], [0.32, 1.76], [-2.04, 1.78]], 0.77, 0xffffff, 0.06),
    box(1.6, 0.14, 0.05, 0x7a1c16, 0, 0.98, -2.33),
    ...wheels(0.38, 0.26, 0.84, [-1.45, 1.42]),
  ]),
  van: () => merge([
    shell([[-2.6, 0.45], [2.45, 0.45], [2.62, 0.95], [2.42, 1.32], [1.78, 2.14], [-2.6, 2.2]], 1.0, 0xffffff, 0.05),
    shell([[0.9, 1.42], [2.38, 1.4], [1.86, 2.04], [0.9, 2.05]], 1.005, GLASS, 0.05),
    box(1.8, 0.16, 0.05, 0x7a1c16, 0, 0.9, -2.62),
    ...wheels(0.37, 0.25, 0.88, [-1.65, 1.7]),
  ]),
  truck: () => merge([
    shell([[2.0, 0.9], [4.3, 0.9], [4.4, 2.0], [4.1, 3.2], [2.0, 3.25]], 1.22, 0xd8d6d0, 0.05),
    shell([[2.9, 2.1], [4.4, 2.08], [4.15, 2.95], [2.9, 2.95]], 1.23, GLASS, 0.03),
    box(2.5, 2.65, 7.4, 0xffffff, 0, 2.45, -2.05), box(2.52, 0.07, 7.42, 0x8a8a88, 0, 3.8, -2.05),
    box(2.0, 0.3, 9.8, 0x1e1e1e, 0, 0.95, -0.85),
    ...wheels(0.52, 0.36, 1.04, [-5.0, -3.75, 2.3, 3.55]),
  ]),
  bus: () => merge([
    shell([[-5.35, 0.5], [5.28, 0.5], [5.45, 1.15], [5.3, 3.0], [4.9, 3.18], [-5.25, 3.18], [-5.45, 2.9]], 1.25, 0xffffff, 0.03),
    box(2.52, 0.95, 9.4, GLASS, 0, 2.22, -0.3), box(2.3, 1.25, 0.06, GLASS, 0, 2.1, 5.43),
    box(1.7, 0.24, 3.0, 0xb8b8b4, 0, 3.3, -1.6), box(1.5, 0.2, 1.4, 0xb8b8b4, 0, 3.28, 2.4),
    ...wheels(0.52, 0.36, 1.07, [-3.4, 3.5]),
  ]),
  // a block on wooden runners, with the two ropes running out ahead to the haulers
  sledge: () => merge([
    box(0.34, 0.32, 6.4, 0x5a3e24, -1.15, 0.16, 0), box(0.34, 0.32, 6.4, 0x5a3e24, 1.15, 0.16, 0), box(2.7, 0.22, 5.4, 0x7a5634, 0, 0.42, 0),
    box(2.3, 2.1, 3.5, 0xe6d0a0, 0, 1.58, -0.3), box(2.36, 0.12, 0.14, 0x4a3a28, 0, 2.66, -1.2), box(2.36, 0.12, 0.14, 0x4a3a28, 0, 2.66, 0.6),
    box(0.09, 0.09, 15, 0x5a4028, -1.1, 1.15, 10.2), box(0.09, 0.09, 15, 0x5a4028, 1.1, 1.15, 10.2),
  ]),
  cart: () => merge([
    box(1.7, 0.35, 3, 0x8a6238, 0, 1.15, -0.8), box(1.5, 0.8, 2.2, 0xcdae6a, 0, 1.7, -0.9),
    wheel(0.85, 0.18, -1.05, 0.85, -0.8, 0x5a3e22), wheel(0.85, 0.18, 1.05, 0.85, -0.8, 0x5a3e22),
    box(0.12, 0.12, 2.2, 0x5a3e22, 0, 1.05, 1.1),
    ball(0.72, 0x6e4c33, 0, 1.25, 2.4, { sz: 1.6, sx: 0.85 }), ball(0.36, 0x5c3f2a, 0, 1.75, 3.5, { sz: 1.3 }),
    ...[-0.35, 0.35].flatMap((a) => [1.8, 3.0].map((z) => box(0.2, 0.8, 0.2, 0x4a3322, a, 0.4, z))),
  ]),
  camel: () => merge([
    ball(0.85, 0xb98a55, 0, 1.9, 0, { sz: 1.55, sx: 0.75 }), ball(0.55, 0xa87b4a, 0, 2.7, -0.2, { sz: 1.1, sx: 0.8 }),
    tube([[0, 2.0, 1.1], [0, 2.3, 1.8], [0, 3.2, 2.05]], 0.22, 0xb98a55), ball(0.28, 0xb98a55, 0, 3.3, 2.3, { sz: 1.6 }),
    ...[-0.35, 0.35].flatMap((a) => [-0.8, 0.8].map((z) => box(0.2, 1.6, 0.2, 0x9a7044, a, 0.8, z))),
    box(0.3, 0.9, 0.35, 0x3d3a55, 0, 3.55, -0.15), ball(0.2, 0xd9cbb0, 0, 4.15, -0.15),
  ]),
  felucca: () => merge([
    hull(15, 3.8, 1.2, 0x6b4a2c, 0xb08a58, 1.1),
    cyl(0.12, 0.16, 11, 6, 0x5a3e24, 0, 6, 1.6),
    sail(7.6, 8.4, 0xf4e8cc, 0, 6.6, 1.7, 1.5, 0.55),
    box(1.8, 0.9, 2.6, 0xc9a870, 0, 1.2, -3.2),
    box(0.4, 1.2, 0.4, 0x4a3b30, 0, 1.7, -5.4),
    box(8.2, 0.14, 0.14, 0x5a3e24, 0, 2.4, 1.7),
  ]),
  canoe: () => merge([
    hull(7, 1.15, 0.5, 0x5a3b22, 0x7a5634, 0.6),
    box(0.35, 0.85, 0.3, 0x3a2a1e, 0, 0.75, -1.4), ball(0.2, 0x4a3222, 0, 1.35, -1.4),
    box(0.35, 0.85, 0.3, 0x3a2a1e, 0, 0.75, 1.2), ball(0.2, 0x4a3222, 0, 1.35, 1.2),
  ]),
  barge: () => merge([
    hull(22, 4.6, 1.2, 0x2c2723, 0x4a4038, 0.2),
    box(3.2, 1.0, 11, 0x1c1a19, 0, 1.2, 0.5), ball(1.6, 0x26221f, 0, 1.4, 4, { sy: 0.55 }), ball(1.7, 0x2e2925, 0, 1.4, -1, { sy: 0.5 }),
    box(2.6, 1.9, 3, 0x8a3f2c, 0, 1.7, -7.6), box(2.9, 0.18, 3.3, 0x3a3029, 0, 2.75, -7.6), cyl(0.22, 0.26, 2.2, 8, 0x1d1b1a, 0.6, 3.4, -6.6),
  ]),
  ship: () => merge([
    hull(74, 13, 4.2, 0x7c2f24, 0x6a6560, 0.15),
    ...Array.from({ length: 21 }, (_, i) => {
      const col = [0xb5532f, 0x2f6c8c, 0xd8cdb8, 0x3d7a52, 0xc99a2e, 0x8a3a3a][(i * 7) % 6];
      const row = Math.floor(i / 3), lane = i % 3;
      return box(3.2, 2.4 + ((i * 5) % 3) * 1.2, 6.6, col, (lane - 1) * 3.4, 4.2 + ((i * 5) % 3) * 0.6, -14 + row * 7);
    }),
    box(10, 9, 6, 0xe8e2d6, 0, 7, -26), box(11, 1.6, 6.6, 0x33414c, 0, 10.4, -26), cyl(1.2, 1.4, 4, 12, 0xd85a2a, 0, 13.6, -27),
  ]),
  yacht: () => merge([
    hull(14, 3.6, 1.3, 0xf2efe8, 0xcbb89a, 0.35), box(2.4, 1.1, 5, 0xf4f1ea, 0, 1.4, -0.8), box(2.45, 0.45, 4.2, 0x25333d, 0, 1.6, -0.8),
    cyl(0.07, 0.09, 12, 6, 0xdedede, 0, 7, 1.5), sail(4.4, 10, 0xfaf6ee, 0, 7, 1.4, 0.6, 0.15),
  ]),
  loco: () => merge([
    box(2.5, 0.5, 10.4, 0x1b1918, 0, 1.3, 0),
    cyl(1.15, 1.15, 6.4, 16, 0x233028, 0, 2.7, 1.4, { rx: Math.PI / 2 }), cyl(1.2, 1.2, 0.5, 16, 0x151412, 0, 2.7, 4.8, { rx: Math.PI / 2 }),
    cyl(0.42, 0.3, 1.7, 10, 0x151412, 0, 4.4, 3.8), ball(0.55, 0xc39a45, 0, 3.8, 1.4, { sy: 1.1 }),
    box(2.7, 2.7, 2.9, 0x233028, 0, 3.0, -3.4), box(2.9, 0.25, 3.3, 0x151412, 0, 4.5, -3.4), box(2.75, 0.8, 2.0, 0x0e1216, 0, 3.5, -3.4),
    box(2.6, 0.18, 10.5, 0x9a2c20, 0, 1.62, 0),
    ...[-1, 1].flatMap((a) => [[-3.4, 0.95], [-1.0, 1.1], [1.3, 1.1], [3.8, 0.7]].map(([z, r]) => wheel(r, 0.25, a * 1.22, r, z, 0x6a2018))),
  ]),
  coach: () => merge([
    box(2.7, 2.5, 9.4, 0xffffff, 0, 2.6, 0), box(2.75, 0.85, 8.4, 0x1f2428, 0, 2.95, 0), box(2.9, 0.3, 9.7, 0x3a332e, 0, 4.0, 0), box(2.2, 0.4, 9.2, 0x1b1918, 0, 1.2, 0),
    ...[-1, 1].flatMap((a) => [-3.4, -2.1, 2.1, 3.4].map((z) => wheel(0.55, 0.22, a * 1.15, 0.55, z))),
  ]),
  maglev: () => merge([
    ball(1.55, 0xf6f8f8, 0, 1.7, 0, { sz: 4.7, sy: 0.95 }, 24),
    box(2.9, 0.55, 10.4, 0x16323c, 0, 2.15, 0), box(3.18, 0.16, 9, 0x35c4c9, 0, 1.25, 0), box(1.6, 0.5, 11, 0x9aa5a8, 0, 0.45, 0),
  ]),
  pod: () => merge([
    ball(1.3, 0xffffff, 0, 0, 0, { sz: 2.1, sy: 0.7 }, 18), ball(0.95, 0x17303c, 0, 0.42, 0.7, { sz: 1.5, sy: 0.75 }, 14),
    box(5.2, 0.16, 1.0, 0xd9e2e4, 0, 0, -0.7),
    ...[-2.7, 2.7].map((x) => part(new THREE.TorusGeometry(0.82, 0.2, 8, 20), 0xeef2f2, x, 0, -0.7, { rx: Math.PI / 2 })),
    ...[-2.7, 2.7].map((x) => cyl(0.55, 0.55, 0.1, 14, 0x46d6e0, x, -0.12, -0.7)),
  ]),
  drone: () => merge([
    box(0.9, 0.34, 0.9, 0xffffff, 0, 0, 0), box(2.3, 0.1, 0.13, 0x2c3238, 0, 0.1, 0, { ry: Math.PI / 4 }), box(2.3, 0.1, 0.13, 0x2c3238, 0, 0.1, 0, { ry: -Math.PI / 4 }),
    ...[-0.8, 0.8].flatMap((x) => [-0.8, 0.8].map((z) => cyl(0.44, 0.44, 0.05, 10, 0x56dce4, x, 0.22, z))),
    box(0.52, 0.4, 0.52, 0xc89a5c, 0, -0.4, 0),
  ]),
  airship: () => merge([
    ball(7, 0xd9c9a6, 0, 0, 0, { sz: 3.1 }, 28),
    // gores: the seams of the envelope, a dark band round the nose and a painted stripe
    ...[-14, -8, -2, 4, 10, 15].map((z) => part(new THREE.TorusGeometry(7.04 * Math.sqrt(Math.max(0.05, 1 - (z / 21.7) ** 2)), 0.12, 5, 32), 0x9a8664, 0, 0, z)),
    part(new THREE.TorusGeometry(3.1, 0.5, 6, 28), 0x7a3424, 0, 0, 19.6), box(0.3, 1.5, 24, 0x8a3b2a, 6.92, 0, 0), box(0.3, 1.5, 24, 0x8a3b2a, -6.92, 0, 0),
    ...[-3, -1, 1, 3].map((z) => box(3.1, 0.8, 1.1, 0x182028, 0, -7.9, 2 + z)),
    ...[0, 1, 2, 3].map((i) => box(i % 2 ? 0.3 : 9, i % 2 ? 9 : 0.3, 5, 0x8a3b2a, 0, 0, -19, {})),
    box(3, 2.2, 9, 0x5a3b26, 0, -8.2, 2), cyl(0.12, 0.12, 2.6, 6, 0x2a2420, 1.1, -6.6, 5), cyl(0.12, 0.12, 2.6, 6, 0x2a2420, -1.1, -6.6, -1),
  ]),
  balloon: () => merge([
    ball(6.5, 0xffffff, 0, 8, 0, { sy: 1.15 }, 24), cyl(5.0, 1.2, 4.6, 20, 0xe8d9b8, 0, 1.9, 0), box(1.8, 1.4, 1.8, 0x6a4526, 0, -2.4, 0),
    ...[-0.8, 0.8].flatMap((x) => [-0.8, 0.8].map((z) => cyl(0.05, 0.05, 2.4, 4, 0x3a2a1a, x, -0.6, z))),
  ]),
  // high domed head, a hump over the shoulders and a back that falls away to the rump
  mammoth: () => merge([
    shag(ball(1.55, 0x573822, 0, 2.5, -0.65, { sz: 1.3, sx: 0.88, sy: 0.96 }, 22), 0.34),
    shag(ball(1.62, 0x4a2e1b, 0, 2.95, 0.55, { sx: 0.9, sy: 1.05 }, 22), 0.34),
    shag(ball(0.95, 0x6a4426, 0, 4.05, 0.5, { sx: 0.85, sy: 0.75 }, 16), 0.3),
    shag(ball(0.95, 0x503320, 0, 3.15, 2.1, { sy: 1.1, sx: 0.86 }, 18), 0.2),
    shag(ball(0.66, 0x7a5230, 0, 4.05, 2.15, { sy: 1.05 }, 14), 0.3),
    ...fringe(),
    taper([[0, 2.95, 2.8], [0, 2.15, 3.45], [0, 1.2, 3.55], [0, 0.55, 3.45], [0.15, 0.4, 3.85]], 0.46, 0.13, 0x452c1c, 24, 9),
    ...[-1, 1].map((x) => taper([[x * 0.48, 2.55, 2.75], [x * 1.02, 1.45, 3.45], [x * 1.28, 1.05, 4.45], [x * 0.95, 1.65, 5.2], [x * 0.38, 2.45, 5.1]], 0.19, 0.025, 0xf0e4c6, 28, 7)),
    ...[-1, 1].map((x) => ball(0.5, 0x3a2416, x * 0.88, 3.3, 1.65, { sx: 0.24, sy: 1.15, sz: 0.85 })),
    ...[-1, 1].map((x) => ball(0.07, 0x080604, x * 0.7, 3.45, 2.72, {}, 6)),
    ...[-0.82, 0.82].flatMap((x) => [-1.35, 1.2].map((z) => shag(part(new THREE.CylinderGeometry(0.52, 0.4, 2.1, 12, 6), 0x42291a, x, 1.05, z), 0.2))),
    ...[-0.82, 0.82].flatMap((x) => [-1.35, 1.2].map((z) => cyl(0.43, 0.47, 0.22, 12, 0x2c1e14, x, 0.11, z))),
    taper([[0, 2.85, -2.55], [0, 2.1, -2.95], [0, 1.3, -2.85]], 0.17, 0.05, 0x3a2416, 10, 6),
  ]),
  deer: () => merge([
    ball(0.55, 0x8a603a, 0, 1.15, 0, { sz: 1.7, sx: 0.75 }), tube([[0, 1.3, 0.7], [0, 1.9, 1.05]], 0.17, 0x8a603a, 4, 5), ball(0.22, 0x7a5230, 0, 2.0, 1.2, { sz: 1.5 }),
    ...[-0.25, 0.25].flatMap((x) => [-0.6, 0.6].map((z) => box(0.12, 0.9, 0.12, 0x5a3c24, x, 0.45, z))),
    ...[-0.16, 0.16].map((x) => tube([[x, 2.15, 1.15], [x * 2.6, 2.65, 1.0], [x * 2.2, 2.95, 1.3]], 0.04, 0xcbb690, 6, 4)),
  ]),
  sheep: () => merge([
    ball(0.55, 0xeee8da, 0, 0.75, 0, { sz: 1.4 }, 8), ball(0.25, 0x33291f, 0, 0.95, 0.85, {}, 6),
    ...[-0.22, 0.22].flatMap((x) => [-0.4, 0.4].map((z) => box(0.1, 0.5, 0.1, 0x33291f, x, 0.25, z))),
  ]),
};
