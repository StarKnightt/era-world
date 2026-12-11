// Trees with real three-dimensional crowns: clumps of leaf cards around a dark core up close, fewer bigger
// cards in the middle distance, a lumpy solid far away. All instanced; each frame the visible ones are sorted
// into the level of detail their distance deserves.
import * as THREE from 'three/webgpu';
import {
  attribute, uv, texture, positionLocal, positionWorld, cameraPosition, vec3, float, sin, normalize, dot, max, pow,
  smoothstep,
} from 'three/tsl';
import { Rng, fbm2, clamp, smooth, hash2 } from '../core/math.js';
import { R, heightAt, slopeAt, waterDistance, isFree, visualWeights, STONE, ANCIENT, MEDIEVAL, INDUSTRIAL, TODAY, FUTURE, SITES, polar } from './layout.js';

export const OAK = 'oak', PINE = 'pine', POPLAR = 'poplar', PALM = 'palm', BUSH = 'bush';
const WHITE_UV = [0.985, 0.03];

function leafAtlas() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const g = c.getContext('2d');
  const rng = new Rng(404);
  // left: a spray of broad leaves
  for (let i = 0; i < 520; i++) {
    const a = rng.range(0, Math.PI * 2), r = Math.sqrt(rng.next()) * 228;
    const x = 256 + Math.cos(a) * r, y = 256 + Math.sin(a) * r;
    const light = 150 + rng.range(0, 105) - (r / 228) * 10 + (y < 256 ? 14 : -18);
    g.fillStyle = `rgb(${light * rng.range(0.9, 1.04) | 0},${Math.min(255, light * 1.06) | 0},${light * 0.8 | 0})`;
    g.save();
    g.translate(x, y);
    g.rotate(a + rng.range(-1.1, 1.1));
    g.beginPath();
    g.ellipse(0, 0, rng.range(15, 27), rng.range(7, 13), 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  // right: a palm frond, stem along u
  g.strokeStyle = 'rgb(190,180,120)';
  g.lineWidth = 7;
  g.beginPath(); g.moveTo(520, 256); g.lineTo(1000, 256); g.stroke();
  for (let i = 0; i < 46; i++) {
    const t = i / 46;
    const x = 530 + t * 455;
    const len = Math.sin(Math.min(1, t * 0.92 + 0.08) * Math.PI) * 215 + 26;
    for (const side of [-1, 1]) {
      const light = 165 + rng.range(0, 80);
      g.strokeStyle = `rgb(${light * 0.95 | 0},${light | 0},${light * 0.72 | 0})`;
      g.lineWidth = rng.range(8, 12);
      g.beginPath();
      g.moveTo(x, 256);
      g.quadraticCurveTo(x + len * 0.22, 256 + side * len * 0.62, x + len * 0.42 + rng.range(-8, 8), 256 + side * len * 0.98);
      g.stroke();
    }
  }
  // a solid white square for trunks, cores and far crowns
  g.fillStyle = '#fff';
  g.fillRect(990, 0, 34, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false;
  t.anisotropy = 4;
  return t;
}

class Builder {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.sway = []; this.idx = []; this.n = 0; }
  v(p, n, u, c, sway) {
    this.pos.push(...p); this.nor.push(...n); this.uv.push(...u); this.col.push(c.r, c.g, c.b); this.sway.push(sway);
    return this.n++;
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('sway', new THREE.Float32BufferAttribute(this.sway, 1));
    g.setIndex(this.idx);
    return g;
  }
  /** Tapered tube through points [x,y,z,radius]. */
  trunk(points, sides, color, sway = 0) {
    const c = new THREE.Color(color);
    const start = this.n;
    points.forEach(([x, y, z, r], k) => {
      for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        this.v([x + Math.cos(a) * r, y, z - Math.sin(a) * r], [Math.cos(a), 0.1, -Math.sin(a)], WHITE_UV, c, sway * (k / (points.length - 1)));
      }
    });
    for (let k = 0; k < points.length - 1; k++) {
      for (let i = 0; i < sides; i++) {
        const a = start + k * (sides + 1) + i, b = a + sides + 1;
        this.idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  /** Lumpy ellipsoid crown, solid. */
  blob(cx, cy, cz, rx, ry, rz, detail, color, rng, rough = 0.22) {
    const ico = new THREE.IcosahedronGeometry(1, detail);
    const p = ico.attributes.position;
    const cache = new Map();
    const c = new THREE.Color();
    const base = new THREE.Color(color);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
      let k = cache.get(key);
      if (k === undefined) { k = 1 + rng.range(-rough, rough); cache.set(key, k); }
      const l = Math.hypot(x, y, z);
      const shade = 0.62 + 0.46 * clamp((y / l + 1) / 2);
      c.copy(base).multiplyScalar(shade);
      this.idx.push(this.v([cx + x * rx * k, cy + y * ry * k, cz + z * rz * k], [x / l, y / l + 0.25, z / l], WHITE_UV, c, 0.6));
    }
    ico.dispose();
  }
  /** Leaf cards scattered through an ellipsoid, normals pointing out of the crown so it lights as a volume. */
  cards(cx, cy, cz, rx, ry, rz, count, size, color, rng) {
    const base = new THREE.Color(color);
    const c = new THREE.Color();
    const axis = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < count; i++) {
      // even spread over the sphere, then pushed in and out
      const y = 1 - ((i + 0.5) / count) * 1.85;
      const a = i * 2.39996 + rng.range(-0.3, 0.3);
      const rr = Math.sqrt(Math.max(0, 1 - y * y));
      const k = rng.range(0.66, 1.02);
      const dx = Math.cos(a) * rr, dz = Math.sin(a) * rr;
      const px = cx + dx * rx * k, py = cy + y * ry * k, pz = cz + dz * rz * k;
      axis.set(dx + rng.range(-0.5, 0.5), y + rng.range(-0.2, 0.7), dz + rng.range(-0.5, 0.5)).normalize();
      u.crossVectors(Math.abs(axis.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : up, axis).normalize();
      w.crossVectors(axis, u);
      const spin = rng.range(0, Math.PI * 2);
      const cs = Math.cos(spin), sn = Math.sin(spin);
      const s = size * rng.range(0.75, 1.2) / 2;
      const ax = (u.x * cs + w.x * sn) * s, ay = (u.y * cs + w.y * sn) * s, az = (u.z * cs + w.z * sn) * s;
      const bx = (w.x * cs - u.x * sn) * s, by = (w.y * cs - u.y * sn) * s, bz = (w.z * cs - u.z * sn) * s;
      const shade = 0.66 + 0.5 * clamp((y + 0.7) / 1.7) + rng.range(-0.08, 0.08);
      c.copy(base).multiplyScalar(shade);
      const normal = [dx * 0.9, y * 0.8 + 0.45, dz * 0.9];
      const l = Math.hypot(...normal);
      const nn = normal.map((v) => v / l);
      const q = this.n;
      this.v([px - ax - bx, py - ay - by, pz - az - bz], nn, [0.01, 0.02], c, 1);
      this.v([px + ax - bx, py + ay - by, pz + az - bz], nn, [0.49, 0.02], c, 1);
      this.v([px + ax + bx, py + ay + by, pz + az + bz], nn, [0.49, 0.98], c, 1);
      this.v([px - ax + bx, py - ay + by, pz - az + bz], nn, [0.01, 0.98], c, 1);
      this.idx.push(q, q + 1, q + 2, q, q + 2, q + 3);
    }
  }
  frond(origin, heading, length, droop, width, segments, color) {
    const c = new THREE.Color(color);
    const start = this.n;
    const dx = Math.cos(heading), dz = Math.sin(heading);
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const x = origin[0] + dx * length * t, z = origin[2] + dz * length * t;
      const y = origin[1] + length * (0.5 * t - droop * t * t);
      for (const side of [-1, 1]) {
        const lift = -Math.abs(side) * width * 0.22 * Math.sin(Math.PI * Math.min(1, t + 0.1));
        this.v([x - dz * side * width / 2, y + lift, z + dx * side * width / 2], [dx * 0.3 - dz * side * 0.3, 0.9, dz * 0.3 + dx * side * 0.3], [0.51 + t * 0.46, side < 0 ? 0.03 : 0.97], c, 0.4 + t * 0.6);
      }
    }
    for (let i = 0; i < segments; i++) {
      const a = start + i * 2;
      this.idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }
}

/** Geometry for each species at three levels of detail. Heights are in metres at scale 1. */
function prototypes() {
  const out = {};
  const make = (name, fn) => { out[name] = [0, 1, 2].map((lod) => { const b = new Builder(); fn(b, lod, new Rng(name.length * 97 + 5)); return b.geometry(); }); };
  const bark = 0x7a5c3e;

  make(OAK, (b, lod, rng) => {
    if (lod < 2) b.trunk([[0, -0.4, 0, 0.42], [0.1, 2.6, 0, 0.28], [0.2, 4.6, 0.1, 0.18]], lod ? 4 : 7, bark);
    const lobes = [[0, 6.1, 0, 3.4, 2.7], [1.9, 4.9, 0.9, 2.2, 1.8], [-1.7, 5.2, -1.1, 2.3, 1.8], [-0.3, 7.6, 0.8, 2.1, 1.7]];
    if (lod === 0) for (const [x, y, z, r, h] of lobes) { b.blob(x, y, z, r * 0.44, h * 0.44, r * 0.44, 0, 0x2a3815, rng); b.cards(x, y, z, r * 1.08, h * 1.08, r * 1.08, Math.round(r * 15), r * 0.8, 0x66782f, rng); }
    else if (lod === 1) { b.blob(0, 5.9, 0, 1.45, 1.35, 1.45, 0, 0x354519, rng, 0.35); for (const [x, y, z, r, h] of lobes) b.cards(x, y, z, r * 1.12, h * 1.12, r * 1.12, 9, r * 1.12, 0x66782f, rng); }
    else { b.blob(0, 5.4, 0, 2.9, 2.5, 2.9, 0, 0x4d6026, rng, 0.38); b.blob(0.9, 6.9, 0.5, 1.8, 1.6, 1.8, 0, 0x586c2a, rng, 0.4); b.blob(-1.5, 4.7, -0.9, 1.9, 1.5, 1.9, 0, 0x445520, rng, 0.4); }
  });
  make(PINE, (b, lod, rng) => {
    if (lod < 2) b.trunk([[0, -0.4, 0, 0.34], [0, 6, 0, 0.14], [0, 10.4, 0, 0.04]], lod ? 4 : 6, bark);
    const tiers = lod === 0 ? 7 : 4;
    if (lod < 2) {
      for (let i = 0; i < tiers; i++) {
        const t = i / (tiers - 1);
        const y = 2.8 + t * 7.4, r = 2.7 * (1 - t * 0.82);
        b.blob(0, y, 0, r * 0.52, 0.65, r * 0.52, 0, 0x1c2b12, rng, 0.15);
        b.cards(0, y, 0, r, 0.85, r, lod === 0 ? Math.round(8 + r * 6) : 7, lod === 0 ? r * 0.85 + 0.5 : r * 1.4 + 0.5, 0x3f5a24, rng);
      }
    } else {
      b.blob(0, 4.6, 0, 2.2, 3.2, 2.2, 0, 0x34491c, rng, 0.15);
      b.blob(0, 8.2, 0, 1.1, 2.6, 1.1, 0, 0x3b5220, rng, 0.1);
    }
  });
  make(POPLAR, (b, lod, rng) => {
    if (lod < 2) b.trunk([[0, -0.4, 0, 0.3], [0, 4, 0, 0.16]], lod ? 4 : 6, bark);
    if (lod === 0) { b.blob(0, 6.4, 0, 0.8, 4, 0.8, 0, 0x2b3d13, rng); b.cards(0, 6.4, 0, 1.5, 5, 1.5, 62, 1.55, 0x5d7a2a, rng); }
    else if (lod === 1) { b.blob(0, 6.4, 0, 1.0, 4.4, 1.0, 0, 0x3a5019, rng); b.cards(0, 6.4, 0, 1.5, 4.8, 1.5, 16, 2.6, 0x5d7a2a, rng); }
    else b.blob(0, 6.2, 0, 1.5, 5.1, 1.5, 0, 0x486222, rng, 0.2);
  });
  make(BUSH, (b, lod, rng) => {
    if (lod === 0) { b.blob(0, 0.8, 0, 0.9, 0.75, 0.9, 0, 0x2e4014, rng); b.cards(0, 0.95, 0, 1.55, 1.15, 1.55, 24, 1.25, 0x6b8430, rng); }
    else if (lod === 1) { b.blob(0, 0.8, 0, 1.1, 0.9, 1.1, 0, 0x435a1c, rng); b.cards(0, 0.95, 0, 1.5, 1.1, 1.5, 7, 1.9, 0x6b8430, rng); }
    else b.blob(0, 0.8, 0, 1.55, 1.15, 1.55, 0, 0x546e26, rng, 0.25);
  });
  make(PALM, (b, lod, rng) => {
    const top = [1.15, 9.2, 0];
    if (lod < 2) b.trunk([[0, -0.4, 0, 0.36], [0.2, 2.8, 0, 0.27], [0.62, 6, 0, 0.22], [1.15, 9.2, 0, 0.24]], lod ? 4 : 7, 0x7a6248, 0.3);
    else b.trunk([[0, 0, 0, 0.35], [1.15, 9.2, 0, 0.25]], 3, 0x7a6248, 0.3);
    const count = [11, 8, 6][lod];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rng.range(-0.2, 0.2);
      b.frond(top, a, rng.range(3.9, 5), rng.range(0.55, 0.9) + (i % 2) * 0.12, [2.1, 2.3, 2.6][lod], [6, 3, 2][lod], 0x6c8630);
    }
    if (lod === 0) b.blob(1.15, 9.0, 0, 0.5, 0.45, 0.5, 0, 0x8a6a2c, rng, 0.2);
  });
  return out;
}

const CELL = 70;

export function createTrees({ scene, sky, quality }) {
  const atlas = leafAtlas();
  const protos = prototypes();
  const list = [];

  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.86, metalness: 0, side: THREE.DoubleSide });
  const tex = texture(atlas, uv());
  const vcol = attribute('color', 'vec3');
  material.colorNode = tex.rgb.mul(vcol);
  material.opacityNode = tex.a;
  material.alphaTest = 0.42;
  material.alphaToCoverage = true;
  const sway = attribute('sway', 'float');
  const t = sky.u.time;
  const phase = positionLocal.x.mul(0.11).add(positionLocal.z.mul(0.13));
  material.positionNode = positionLocal.add(vec3(
    sin(t.mul(1.35).add(phase)).mul(0.13).add(sin(t.mul(3.1).add(phase.mul(7))).mul(0.045)),
    0,
    sin(t.mul(1.1).add(phase.mul(1.3))).mul(0.09),
  ).mul(sway));
  // leaves glow when the low sun is behind them
  const toEye = normalize(cameraPosition.sub(positionWorld));
  const back = pow(max(dot(toEye, sky.u.sunDir.negate()), 0), 3);
  material.emissiveNode = tex.rgb.mul(vcol).mul(sky.u.sunColor).mul(back.mul(0.55).add(0.035)).mul(smoothstep(0.05, 0.4, sway));

  /** Plant one tree. y defaults to the ground. */
  function add(type, x, z, { y = null, scale = 1, tint = 0xffffff, spin = null } = {}) {
    list.push({ type, x, y: y ?? heightAt(x, z), z, scale, tint, spin: spin ?? ((x * 12.9898 + z * 78.233) % 6.283) });
  }

  /** Forests, thickets and lone trees wherever nothing else stands. */
  function scatter() {
    const rng = new Rng(90210);
    const W = new Float32Array(6);
    const want = Math.round(170000 * quality.trees);
    for (let i = 0; i < want; i++) {
      const a = rng.range(0, Math.PI * 2), r = Math.sqrt(rng.next()) * (R - 12);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const h = heightAt(x, z);
      const wd = waterDistance(x, z);
      if (wd < 6 || h > 82 || h < 0.8) continue;
      const slope = slopeAt(x, z);
      if (slope > 0.24) continue;
      if (!isFree(x, z, 3)) continue;
      visualWeights(x, z, W);
      let era = 0, roll = rng.next();
      for (era = 0; era < 5; era++) { roll -= W[era]; if (roll <= 0) break; }
      const clump = fbm2(x / 85, z / 85, 3, 301);
      const riverside = smooth(45, 12, wd);
      const mountain = smooth(18, 45, h) * smooth(430, 330, r);
      let type = OAK, chance = 0, scale = rng.range(0.7, 1.25), tint = 0xffffff;
      // bare crags above the desert, the works and the two cities; pine woods only on the older sides
      if (mountain > 0.3 && (era === ANCIENT || era === INDUSTRIAL || era === FUTURE)) continue;
      if (mountain > 0.3) { type = PINE; chance = (clump > -0.08 ? 0.55 : 0.05) * (era === TODAY ? 0.15 : 1); tint = 0xd5e0d8; }
      else if (era === STONE) {
        chance = (clump > 0.07 ? 0.72 : 0.016) + riverside * 0.14;
        type = rng.chance(clump > 0.3 ? 0.55 : 0.2) ? PINE : (rng.chance(0.22) ? BUSH : OAK);
        tint = rng.pick([0xe8f4e0, 0xd4e4b8, 0xf0ecb0, 0xbcd4b4]);
      } else if (era === ANCIENT) {
        const green = smooth(70, 25, wd);
        chance = green * (clump > 0.0 ? 0.3 : 0.03) + 0.0015;
        type = green > 0.2 && rng.chance(0.82) ? PALM : BUSH;
        tint = type === BUSH ? 0xd8d0a0 : 0xffffff;
        scale = rng.range(0.75, 1.15);
      } else if (era === MEDIEVAL) {
        chance = (clump > 0.2 ? 0.58 : 0.012) + riverside * 0.14;
        type = rng.chance(0.12) ? POPLAR : (rng.chance(0.12) ? BUSH : OAK);
        tint = rng.pick([0xffffff, 0xf0f4d0, 0xfff2c0]);
      } else if (era === INDUSTRIAL) {
        chance = (clump > 0.4 ? 0.16 : 0.003) + riverside * 0.02;
        type = rng.chance(0.2) ? POPLAR : (rng.chance(0.25) ? BUSH : OAK);
        tint = 0xc8bda0; scale *= 0.82;
      } else if (era === TODAY) {
        chance = clump > 0.36 ? 0.2 : 0.006;
        type = rng.chance(0.15) ? POPLAR : OAK;
        scale *= 0.85;
      } else {
        chance = (clump > 0.16 ? 0.34 : 0.014) + riverside * 0.16;
        type = rng.chance(0.2) ? BUSH : (rng.chance(0.1) ? PALM : OAK);
        tint = rng.pick([0xf4ffd8, 0xe4ffc0, 0xd8f4d8]);
        scale *= 0.9;
      }
      // open the wood where the film crosses from the wild into the first farms, or it fills the frame
      const deg = ((Math.atan2(x, -z) * 180) / Math.PI + 360) % 360;
      if (deg > 50 && deg < 68 && r > 570 && r < 770) chance *= 0.42;
      if (rng.next() > chance) continue;
      if (type === BUSH) scale *= rng.range(0.9, 1.5);
      add(type, x, z, { y: h, scale, tint, spin: rng.range(0, 6.28) });
    }
  }

  const cells = [];
  const meshes = {};

  function finalize() {
    const byCell = new Map();
    const counts = {};
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    for (const tr of list) {
      const key = `${Math.floor(tr.x / CELL)},${Math.floor(tr.z / CELL)}`;
      let cell = byCell.get(key);
      if (!cell) { cell = { trees: [], sphere: new THREE.Sphere(), minY: 1e9, maxY: -1e9 }; byCell.set(key, cell); cells.push(cell); }
      q.setFromAxisAngle(up, tr.spin);
      // no two crowns the same shape or green
      const h1 = hash2(Math.round(tr.x * 7), Math.round(tr.z * 7), 5), h2 = hash2(Math.round(tr.x * 7), Math.round(tr.z * 7), 9), h3 = hash2(Math.round(tr.x * 7), Math.round(tr.z * 7), 13);
      m.compose(p.set(tr.x, tr.y, tr.z), q, s.set(tr.scale * (0.74 + h1 * 0.52), tr.scale * (0.68 + h2 * 0.66), tr.scale * (0.74 + h3 * 0.5)));
      c.setHex(tr.tint);
      const light = 0.74 + h3 * 0.52, warm = (h2 - 0.4) * 0.35;
      // whole stands lean yellow-green or blue-green, and here and there one has turned early
      const stand = clamp(fbm2(tr.x / 60, tr.z / 60, 2, 77) * 2.4, -1, 1);
      const turned = tr.type !== PALM && tr.type !== PINE && h1 > 0.955 ? 1 : 0;
      c.r *= light * (1 + Math.max(0, warm) + stand * 0.34 + turned * 0.85);
      c.g *= light * (1 + stand * 0.08 + turned * 0.12);
      c.b *= light * (1 - Math.max(0, -warm) * 0.2 - stand * 0.24 - turned * 0.25);
      cell.trees.push({ type: tr.type, matrix: Float32Array.from(m.elements), color: Float32Array.of(c.r, c.g, c.b), x: tr.x, y: tr.y, z: tr.z });
      cell.minY = Math.min(cell.minY, tr.y);
      cell.maxY = Math.max(cell.maxY, tr.y + 13 * tr.scale);
      counts[tr.type] = (counts[tr.type] || 0) + 1;
    }
    for (const cell of cells) {
      const box = new THREE.Box3();
      for (const tr of cell.trees) box.expandByPoint(p.set(tr.x, tr.y, tr.z));
      box.max.y = cell.maxY;
      box.expandByScalar(7);
      box.getBoundingSphere(cell.sphere);
    }
    for (const [type, geos] of Object.entries(protos)) {
      const total = counts[type] || 0;
      if (!total) continue;
      meshes[type] = geos.map((geo, lod) => {
        const cap = total;
        const im = new THREE.InstancedMesh(geo, material, cap);
        im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        im.frustumCulled = false;
        im.castShadow = lod < 2;
        im.receiveShadow = lod < 2;
        im.count = 0;
        im.name = `trees:${type}:${lod}`;
        scene.add(im);
        return im;
      });
    }
    return list.length;
  }

  const frustum = new THREE.Frustum();
  const pv = new THREE.Matrix4();
  const grown = new THREE.Sphere();
  function update(camera, lodScale = quality.lod) {
    camera.updateMatrixWorld();
    pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(pv, camera.coordinateSystem);
    const near = 150 * lodScale, mid = 460 * lodScale;
    const used = {};
    for (const type in meshes) used[type] = [0, 0, 0];
    for (const cell of cells) {
      grown.copy(cell.sphere);
      grown.radius += 45;                 // keep the shadows of trees just off screen
      if (!frustum.intersectsSphere(grown)) continue;
      const cellDist = camera.position.distanceTo(cell.sphere.center);
      const mixed = cellDist - cell.sphere.radius < mid;
      for (const tr of cell.trees) {
        let lod = 2;
        if (mixed) {
          const d = Math.hypot(tr.x - camera.position.x, tr.y - camera.position.y, tr.z - camera.position.z);
          lod = d < near ? 0 : d < mid ? 1 : 2;
        }
        const im = meshes[tr.type][lod];
        const k = used[tr.type][lod]++;
        im.instanceMatrix.array.set(tr.matrix, k * 16);
        im.instanceColor.array.set(tr.color, k * 3);
      }
    }
    for (const type in meshes) {
      meshes[type].forEach((im, lod) => {
        const n = used[type][lod];
        im.count = n;
        im.visible = n > 0;
        if (!n) return;
        im.instanceMatrix.clearUpdateRanges();
        im.instanceMatrix.addUpdateRange(0, n * 16);
        im.instanceMatrix.needsUpdate = true;
        im.instanceColor.clearUpdateRanges();
        im.instanceColor.addUpdateRange(0, n * 3);
        im.instanceColor.needsUpdate = true;
      });
    }
  }

  return { add, scatter, finalize, update, get count() { return list.length; } };
}
