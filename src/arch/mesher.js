// Builds buildings out of a few primitives and merges everything of one material into one mesh.
// UVs are in METRES (u along the wall, v up from the building's base) so stone courses, bricks, roof tiles and
// windows come out at true size. `color` tints each part; `aux` = (floor height, bay width, seed, bay count)
// drives the window patterns.
import * as THREE from 'three/webgpu';

const colors = new Map();
function rgb(hex) {
  let c = colors.get(hex);
  if (!c) { c = new THREE.Color(hex); colors.set(hex, c); }
  return c;
}
const NOAUX = [0, 0, 0, 0];

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Local → world for something standing at (x, y, z) turned by `rot` about the vertical. */
export function frame(x, y, z, rot = 0) {
  const c = Math.cos(rot), s = Math.sin(rot);
  return (lx, ly, lz) => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c];
}

export class Mesher {
  constructor(name) {
    this.name = name;
    this.buckets = new Map();
    /** While set, everything drawn is thrown away: lets a block be planned (and use its random numbers) but not built. */
    this.mute = false;
  }

  bucket(key) {
    if (this.mute) return { pos: [], nor: [], uv: [], col: [], aux: [], idx: [], n: 0 };
    let b = this.buckets.get(key);
    if (!b) { b = { pos: [], nor: [], uv: [], col: [], aux: [], idx: [], n: 0 }; this.buckets.set(key, b); }
    return b;
  }

  vert(b, p, n, u, v, c, a) {
    b.pos.push(p[0], p[1], p[2]);
    b.nor.push(n[0], n[1], n[2]);
    b.uv.push(u, v);
    b.col.push(c.r, c.g, c.b);
    b.aux.push(a[0], a[1], a[2], a[3]);
    return b.n++;
  }

  /** Flat quad, counter-clockwise from outside: bottom-left, bottom-right, top-right, top-left. */
  quad(mat, p0, p1, p2, p3, color, uvs, aux = NOAUX) {
    const b = this.bucket(mat), c = rgb(color);
    const n = norm(cross(sub(p2, p0), sub(p3, p1)));
    if (!uvs) {
      const w = dist(p0, p1), h = dist(p0, p3);
      uvs = [[0, 0], [w, 0], [w, h], [0, h]];
    }
    const a = this.vert(b, p0, n, uvs[0][0], uvs[0][1], c, aux);
    this.vert(b, p1, n, uvs[1][0], uvs[1][1], c, aux);
    this.vert(b, p2, n, uvs[2][0], uvs[2][1], c, aux);
    this.vert(b, p3, n, uvs[3][0], uvs[3][1], c, aux);
    b.idx.push(a, a + 1, a + 2, a, a + 2, a + 3);
  }

  tri(mat, p0, p1, p2, color, uvs, aux = NOAUX) {
    const b = this.bucket(mat), c = rgb(color);
    const n = norm(cross(sub(p1, p0), sub(p2, p0)));
    if (!uvs) { const w = dist(p0, p1); uvs = [[0, 0], [w, 0], [w / 2, dist(p0, p2)]]; }
    const a = this.vert(b, p0, n, uvs[0][0], uvs[0][1], c, aux);
    this.vert(b, p1, n, uvs[1][0], uvs[1][1], c, aux);
    this.vert(b, p2, n, uvs[2][0], uvs[2][1], c, aux);
    b.idx.push(a, a + 1, a + 2);
  }

  /** A wall face with windows centred on it. */
  face(mat, p0, p1, p2, p3, color, { v0 = 0, floor = 0, bay = 0, seed = 0 } = {}) {
    const w = dist(p0, p1), h = p3[1] - p0[1];
    const bays = bay > 0 ? Math.floor((w - Math.min(0.6, w * 0.1)) / bay) : 0;
    const off = (w - bays * bay) / 2;
    this.quad(mat, p0, p1, p2, p3, color, [[-off, v0], [w - off, v0], [w - off, v0 + h], [-off, v0 + h]], [floor, bay, seed, bays]);
  }

  /**
   * Box standing on y. taper: top size as a fraction of the bottom. top: material for the roof slab, or false.
   */
  box(mat, { x, y, z, w, h, d, rot = 0, color = 0xffffff, taper = 1, top = mat, topColor = color, v0 = 0, floor = 0, bay = 0, seed = 0, bottom = false }) {
    const f = frame(x, y, z, rot);
    const hw = w / 2, hd = d / 2, tw = hw * taper, td = hd * taper;
    const b = [f(-hw, 0, hd), f(hw, 0, hd), f(hw, 0, -hd), f(-hw, 0, -hd)];
    const t = [f(-tw, h, td), f(tw, h, td), f(tw, h, -td), f(-tw, h, -td)];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.face(mat, b[i], b[j], t[j], t[i], color, { v0, floor, bay, seed: seed + i * 0.13 });
    }
    if (top) this.quad(top, t[0], t[1], t[2], t[3], topColor, [[0, 0], [w * taper, 0], [w * taper, d * taper], [0, d * taper]]);
    if (bottom) this.quad(mat, b[3], b[2], b[1], b[0], color);
  }

  /** Pitched roof with the ridge along local x; gable end walls use `wall`. */
  gable(mat, { x, y, z, w, d, h, rot = 0, color, over = 0.5, wall = null, wallColor = 0xffffff, v0 = 0 }) {
    const f = frame(x, y, z, rot);
    const hw = w / 2 + over * 0.7, hd = d / 2 + over, drop = over * (h / (d / 2)) * 0.8;
    const slope = Math.hypot(hd, h + drop);
    const uvs = [[0, 0], [hw * 2, 0], [hw * 2, slope], [0, slope]];
    this.quad(mat, f(-hw, -drop, hd), f(hw, -drop, hd), f(hw, h, 0), f(-hw, h, 0), color, uvs);
    this.quad(mat, f(hw, -drop, -hd), f(-hw, -drop, -hd), f(-hw, h, 0), f(hw, h, 0), color, uvs);
    if (wall) {
      const aw = w / 2, ad = d / 2;
      const guv = [[0, v0], [d, v0], [d / 2, v0 + h]];
      this.tri(wall, f(aw, 0, ad), f(aw, 0, -ad), f(aw, h * 0.97, 0), wallColor, guv);
      this.tri(wall, f(-aw, 0, -ad), f(-aw, 0, ad), f(-aw, h * 0.97, 0), wallColor, guv);
    }
  }

  /** Hipped roof (a pyramid when w == d). */
  hip(mat, { x, y, z, w, d, h, rot = 0, color, over = 0.4 }) {
    const f = frame(x, y, z, rot);
    const hw = w / 2 + over, hd = d / 2 + over, ridge = Math.max(0, (w - d) / 2);
    const a = f(-hw, 0, hd), b = f(hw, 0, hd), c = f(hw, 0, -hd), e = f(-hw, 0, -hd);
    const r1 = f(-ridge, h, 0), r2 = f(ridge, h, 0);
    const s1 = Math.hypot(hd, h), s2 = Math.hypot(hw - ridge, h);
    this.quad(mat, a, b, r2, r1, color, [[0, 0], [hw * 2, 0], [hw + ridge, s1], [hw - ridge, s1]]);
    this.quad(mat, c, e, r1, r2, color, [[0, 0], [hw * 2, 0], [hw + ridge, s1], [hw - ridge, s1]]);
    this.tri(mat, b, c, r2, color, [[0, 0], [hd * 2, 0], [hd, s2]]);
    this.tri(mat, e, a, r1, color, [[0, 0], [hd * 2, 0], [hd, s2]]);
  }

  /** Round wall: cylinder or truncated cone, smooth shaded. */
  cylinder(mat, { x, y, z, r, r2 = r, h, seg = 20, color = 0xffffff, cap = mat, capColor = color, v0 = 0, floor = 0, bay = 0, seed = 0, squash = 1, rot = 0 }) {
    const b = this.bucket(mat), c = rgb(color);
    const circ = Math.PI * 2 * Math.max(r, r2);
    const bays = bay > 0 ? Math.max(3, Math.round(circ / bay)) : 0;
    const aux = [floor, bays ? circ / bays : 0, seed, bays];
    const ny = (r - r2) / h;
    const f = frame(x, y, z, rot);
    const start = b.n;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const sx = Math.sin(a), cz = Math.cos(a);
      const n = norm([sx, ny, cz / squash]);
      const wn = sub(f(n[0], 0, n[2]), f(0, 0, 0));
      const nn = [wn[0], n[1], wn[2]];
      this.vert(b, f(sx * r, 0, cz * r * squash), nn, (i / seg) * circ, v0, c, aux);
      this.vert(b, f(sx * r2, h, cz * r2 * squash), nn, (i / seg) * circ, v0 + h, c, aux);
    }
    for (let i = 0; i < seg; i++) {
      const k = start + i * 2;
      b.idx.push(k, k + 2, k + 3, k, k + 3, k + 1);
    }
    if (cap && r2 > 0.01) this.disc(cap, { x, y: y + h, z, r: r2, seg, color: capColor, squash, rot });
  }

  disc(mat, { x, y, z, r, seg = 20, color, squash = 1, rot = 0, inner = 0 }) {
    const b = this.bucket(mat), c = rgb(color);
    const f = frame(x, y, z, rot);
    const up = [0, 1, 0];
    const start = b.n;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const sx = Math.sin(a), cz = Math.cos(a);
      this.vert(b, f(sx * inner, 0, cz * inner * squash), up, sx * inner, cz * inner, c, NOAUX);
      this.vert(b, f(sx * r, 0, cz * r * squash), up, sx * r, cz * r, c, NOAUX);
    }
    for (let i = 0; i < seg; i++) {
      const k = start + i * 2;
      b.idx.push(k, k + 1, k + 3, k, k + 3, k + 2);
    }
  }

  /** Conical roof. */
  cone(mat, { x, y, z, r, h, seg = 18, color }) {
    this.cylinder(mat, { x, y, z, r, r2: 0.02, h, seg, color, cap: false });
  }

  /** Dome: half an ellipsoid, radius r, height h. */
  dome(mat, { x, y, z, r, h = r, seg = 28, rings = 10, color, bay = 0, floor = 0 }) {
    const b = this.bucket(mat), c = rgb(color);
    const circ = Math.PI * 2 * r;
    const bays = bay > 0 ? Math.round(circ / bay) : 0;
    const aux = [floor, bays ? circ / bays : 0, 0, bays];
    const start = b.n;
    for (let j = 0; j <= rings; j++) {
      const t = (j / rings) * Math.PI / 2;
      const ct = Math.cos(t), st = Math.sin(t);
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        const sx = Math.sin(a), cz = Math.cos(a);
        const n = norm([(sx * ct) / r, st / h, (cz * ct) / r]);
        this.vert(b, [x + sx * r * ct, y + st * h, z + cz * r * ct], n, (i / seg) * circ, t * (r + h) / 2, c, aux);
      }
    }
    const row = seg + 1;
    for (let j = 0; j < rings; j++) {
      for (let i = 0; i < seg; i++) {
        const k = start + j * row + i;
        b.idx.push(k, k + 1, k + row + 1, k, k + row + 1, k + row);
      }
    }
  }

  /**
   * A skin through a stack of closed rings, bottom to top, each the same number of [x, y, z] points running
   * counter-clockwise seen from above. Any footprint and any profile: twists, leans, slanted tops. Windows are
   * laid out round the ring in metres. smooth rounds the corners off in the lighting; cap closes the top.
   */
  loft(mat, rings, color, { floor = 0, bay = 0, seed = 0, smooth = false, cap = null, capColor = color } = {}) {
    const n = rings[0].length;
    const base = rings[0][0][1];
    const run = (ring) => { const u = [0]; for (let i = 0; i < n; i++) u.push(u[i] + dist(ring[i], ring[(i + 1) % n])); return u; };
    const us = rings.map(run);
    const girth = Math.max(...us.map((u) => u[n]));
    const bays = bay > 0 ? Math.max(3, Math.round(girth / bay)) : 0;
    if (smooth) {
      const b = this.bucket(mat), c = rgb(color);
      const aux = [floor, bays ? girth / bays : 0, seed, bays];
      const start = b.n;
      for (let j = 0; j < rings.length; j++) {
        const below = rings[Math.max(0, j - 1)], above = rings[Math.min(rings.length - 1, j + 1)];
        for (let i = 0; i <= n; i++) {
          const k = i % n;
          const along = sub(rings[j][(k + 1) % n], rings[j][(k + n - 1) % n]);
          const up = sub(above[k], below[k]);
          this.vert(b, rings[j][k], norm(cross(along, up)), (us[j][i] / (us[j][n] || 1)) * girth, rings[j][k][1] - base, c, aux);
        }
      }
      const row = n + 1;
      for (let j = 0; j < rings.length - 1; j++) {
        for (let i = 0; i < n; i++) {
          const k = start + j * row + i;
          b.idx.push(k, k + 1, k + row + 1, k, k + row + 1, k + row);
        }
      }
    } else {
      for (let j = 0; j < rings.length - 1; j++) {
        for (let i = 0; i < n; i++) {
          const k = (i + 1) % n;
          const p0 = rings[j][i], p1 = rings[j][k], p2 = rings[j + 1][k], p3 = rings[j + 1][i];
          const w = dist(p0, p1);
          const count = bay > 0 ? Math.floor((w - Math.min(0.6, w * 0.1)) / bay) : 0;
          const off = (w - count * bay) / 2;
          const w1 = dist(p3, p2), mid = w / 2 - off;
          this.quad(mat, p0, p1, p2, p3, color, [[-off, p0[1] - base], [w - off, p1[1] - base], [mid + w1 / 2, p2[1] - base], [mid - w1 / 2, p3[1] - base]], [floor, bay, seed + i * 0.13, count]);
        }
      }
    }
    if (cap) {
      const top = rings[rings.length - 1];
      const mid = [0, 1, 2].map((a) => top.reduce((s, p) => s + p[a], 0) / n);
      for (let i = 0; i < n; i++) this.tri(cap, top[i], top[(i + 1) % n], mid, capColor, [[0, 0], [1, 0], [0.5, 1]]);
    }
  }

  /**
   * Waving cloth. A flag streams from a staff at (x, y, z) along (dx, dz), `length` long and `drop` deep,
   * narrowing to the fly. With hang, a banner `drop` wide and `length` long hangs from a bar there instead.
   */
  flag(x, y, z, dx, dz, length, drop, color, { hang = false, seed = 0 } = {}) {
    const n = 7;
    const p = hang
      ? (t, s) => [x + dx * drop * (s - 0.5), y - length * t, z + dz * drop * (s - 0.5)]
      : (t, s) => [x + dx * length * t, y - drop * (1 - s) * (1 - t * 0.55) - drop * t * 0.2, z + dz * length * t];
    for (let i = 0; i < n; i++) {
      const a = i / n, b = (i + 1) / n;
      this.quad('cloth', p(a, 0), p(b, 0), p(b, 1), p(a, 1), color, [[a * length, 0], [b * length, 0], [b * length, drop], [a * length, drop]], [0, 0, seed, 0]);
    }
  }

  /** A fire: three crossed cards, u across from -1 to 1 and v up from 0 to 1, shaped by the flame material. */
  flame(x, y, z, size, seed = 0) {
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI + seed;
      const dx = Math.cos(a) * size * 0.85, dz = Math.sin(a) * size * 0.85, top = y + size * 2.3;
      this.quad('fire', [x - dx, y, z - dz], [x + dx, y, z + dz], [x + dx, top, z + dz], [x - dx, top, z - dz], 0xffffff, [[-1, 0], [1, 0], [1, 1], [-1, 1]], [0, 0, k * 2.3 + seed, 0]);
    }
  }

  /** Square beam from p0 to p1. */
  beam(mat, p0, p1, t, color) {
    const dir = norm(sub(p1, p0));
    const ref = Math.abs(dir[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
    const s = norm(cross(dir, ref)), u = norm(cross(s, dir));
    const h = t / 2;
    const corner = (p, i, j) => [p[0] + s[0] * h * i + u[0] * h * j, p[1] + s[1] * h * i + u[1] * h * j, p[2] + s[2] * h * i + u[2] * h * j];
    const ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let k = 0; k < 4; k++) {
      const [a, b] = ring[k], [c, d] = ring[(k + 1) % 4];
      this.quad(mat, corner(p0, c, d), corner(p0, a, b), corner(p1, a, b), corner(p1, c, d), color);
    }
  }

  /**
   * A strip along a path of [x, y, z] points: roads, decks, rails, walls seen from above.
   * thickness > 0 adds sides and an underside.
   */
  ribbon(mat, pts, width, color, { thickness = 0, side = mat, sideColor = color, lanes = 0 } = {}) {
    const left = [], right = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1;
      const px = -dz / l * width / 2, pz = dx / l * width / 2;
      left.push([pts[i][0] - px, pts[i][1], pts[i][2] - pz]);
      right.push([pts[i][0] + px, pts[i][1], pts[i][2] + pz]);
    }
    let s = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const len = dist(pts[i], pts[i + 1]);
      const aux = [0, width, 0, lanes];
      this.quad(mat, right[i], right[i + 1], left[i + 1], left[i], color, [[width, s], [width, s + len], [0, s + len], [0, s]], aux);
      if (thickness > 0) {
        const dn = (p) => [p[0], p[1] - thickness, p[2]];
        this.quad(side, dn(left[i]), left[i], left[i + 1], dn(left[i + 1]), sideColor, [[s, 0], [s, thickness], [s + len, thickness], [s + len, 0]]);
        this.quad(side, dn(right[i + 1]), right[i + 1], right[i], dn(right[i]), sideColor, [[s + len, 0], [s + len, thickness], [s, thickness], [s, 0]]);
        this.quad(side, dn(left[i]), dn(left[i + 1]), dn(right[i + 1]), dn(right[i]), sideColor);
      }
      s += len;
    }
  }

  /** Append any three.js geometry with a transform (for one-off shapes). */
  geometry(mat, geo, matrix, color) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(matrix);
    const p = g.attributes.position, n = g.attributes.normal, t = g.attributes.uv;
    const b = this.bucket(mat), c = rgb(color);
    for (let i = 0; i < p.count; i++) {
      const k = this.vert(b, [p.getX(i), p.getY(i), p.getZ(i)], [n.getX(i), n.getY(i), n.getZ(i)], t ? t.getX(i) * 4 : 0, t ? t.getY(i) * 4 : 0, c, NOAUX);
      b.idx.push(k);
    }
  }

  build(materials, scene) {
    const group = new THREE.Group();
    group.name = this.name;
    for (const [key, b] of this.buckets) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
      g.setAttribute('aux', new THREE.Float32BufferAttribute(b.aux, 4));
      g.setIndex(b.n > 65535 ? new THREE.Uint32BufferAttribute(b.idx, 1) : new THREE.Uint16BufferAttribute(b.idx, 1));
      g.computeBoundingSphere();
      const material = materials[key];
      if (!material) throw new Error(`no material "${key}"`);
      const mesh = new THREE.Mesh(g, material);
      mesh.castShadow = !material.userData.noCast;
      mesh.receiveShadow = true;
      mesh.name = `${this.name}:${key}`;
      group.add(mesh);
    }
    this.buckets.clear();
    scene.add(group);
    return group;
  }
}
