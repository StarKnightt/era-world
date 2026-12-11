// Masonry as real geometry: courses of separate blocks that stand a little proud or shy of one another, quoins
// at the corners, flared cornices, plinths, crenellations, arched openings and plank doors. Used for the few
// buildings the film passes close enough to count the stones.
import * as THREE from 'three/webgpu';
import { frame } from './mesher.js';

const c = new THREE.Color();
/** The same stone, a little lighter or darker. */
export function shade(hex, k) {
  c.setHex(hex).multiplyScalar(k);
  return c.getHex();
}

/**
 * One course of blocks round a rectangle w x d (centre x, z, base y, turned rot). `batter` pulls the course in
 * from the one below. The core behind the blocks is filled so no gap shows through.
 */
export function course(m, rng, { x, y, z, w, d, h, rot = 0, color, mat = 'ashlar', length = 2.4, proud = 0.16, core = true, skip = null, ground = y - 6, vary = 0.15 }) {
  if (core) m.box(mat, { x, y, z, w: w - 0.7, h, d: d - 0.7, rot, color: shade(color, 0.7), top: mat, topColor: color, v0: y - ground });
  for (let side = 0; side < 4; side++) {
    const long = side % 2 ? d : w, half = (side % 2 ? w : d) / 2;
    const turn = rot + side * Math.PI / 2;
    const g = frame(x, y, z, turn);
    let at = -long / 2;
    while (at < long / 2 - 0.05) {
      let len = length * rng.range(0.65, 1.4);
      if (long / 2 - at - len < length * 0.5) len = long / 2 - at;
      const mid = at + len / 2;
      at += len;
      if (skip && skip(side, mid)) continue;
      const out = rng.range(-proud, proud);
      const p = g(mid, 0, half - 0.34 + out);
      m.box(mat, { x: p[0], y: p[1] + 0.03, z: p[2], w: len - 0.09, h: h - 0.07, d: 0.7, rot: turn, color: shade(color, rng.range(1 - vary - 0.03, 1 + vary * 0.85)), v0: y - ground });
    }
  }
}

/** A stack of courses from y up to y + height. size(t) gives [w, d] at fraction t of the way up. */
export function courses(m, rng, { x, y, z, rot = 0, height, each = 1.2, size, color, mat = 'ashlar', length, proud, skip, ground = y, vary }) {
  const n = Math.max(1, Math.round(height / each));
  const h = height / n;
  for (let i = 0; i < n; i++) {
    const [w, d] = size(i / n);
    course(m, rng, { x, y: y + i * h, z, w, d, h, rot, color, mat, length, proud, ground, vary, skip: skip ? (side, at) => skip(side, at, i * h, h) : null });
  }
}

/** Long and short stones alternating up the four corners. */
export function quoins(m, { x, y, z, w, d, height, rot = 0, color, each = 1.1, mat = 'ashlar' }) {
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      let k = 0;
      for (let h = 0; h < height - each * 0.5; h += each, k++) {
        const a = k % 2 ? 2.3 : 1.3, b = k % 2 ? 1.3 : 2.3;
        const p = frame(x, y, z, rot)(sx * (w / 2 - a / 2 + 0.22), h, sz * (d / 2 - b / 2 + 0.22));
        m.box(mat, { x: p[0], y: p[1], z: p[2], w: a, h: each - 0.12, d: b, rot, color, v0: h });
      }
    }
  }
}

/** A ledge that flares out and is capped by a slab: throws a hard shadow line. */
export function cornice(m, { x, y, z, w, d, rot = 0, color, out = 0.7, h = 0.9, mat = 'ashlar' }) {
  m.box(mat, { x, y, z, w, h: h * 0.62, d, rot, color: shade(color, 0.92), taper: 1 + (out * 2) / Math.max(w, d), top: false, v0: 8 });
  m.box(mat, { x, y: y + h * 0.62, z, w: w + out * 2.4, h: h * 0.38, d: d + out * 2.4, rot, color: shade(color, 1.08), bottom: true, v0: 8 });
}

/** Merlons round the top of a rectangle, with arrow notches between them. */
export function crenels(m, { x, y, z, w, d, rot = 0, color, gap = 2.1, h = 1.5, thick = 0.7, mat = 'ashlar' }) {
  for (let side = 0; side < 4; side++) {
    const long = side % 2 ? d : w, half = (side % 2 ? w : d) / 2;
    const turn = rot + side * Math.PI / 2;
    const g = frame(x, y, z, turn);
    const base = g(0, 0, half - thick / 2);
    m.box(mat, { x: base[0], y: base[1], z: base[2], w: long, h: h * 0.45, d: thick, rot: turn, color, v0: 8 });
    const n = Math.max(2, Math.floor(long / gap));
    for (let i = 0; i < n; i++) {
      const p = g(-long / 2 + (i + 0.5) * (long / n), h * 0.45, half - thick / 2);
      m.box(mat, { x: p[0], y: p[1], z: p[2], w: (long / n) * 0.58, h, d: thick, rot: turn, color, v0: 8 });
      m.box(mat, { x: p[0], y: p[1] + h, z: p[2], w: (long / n) * 0.66, h: 0.18, d: thick + 0.2, rot: turn, color: shade(color, 1.1), v0: 8 });
    }
  }
}

/**
 * An opening in a wall face: the face is at distance 0 along local +z of `rot`, centred on (x, y, z).
 * A dark recess with jambs, a sill and a head that stand out from the wall; `arch` rounds the head with
 * wedge stones.
 */
export function opening(m, { x, y, z, rot, w, h, color, arch = true, depth = 0.55, mat = 'ashlar' }) {
  const f = frame(x, y, z, rot);
  const at = (lx, ly, lz, bw, bh, bd, col, bmat = mat) => { const p = f(lx, ly, lz); m.box(bmat, { x: p[0], y: p[1], z: p[2], w: bw, h: bh, d: bd, rot, color: col, v0: 7 }); };
  at(0, 0, 0.05, w, h, 0.12, 0x0d0906, 'void');
  const jamb = Math.max(0.22, w * 0.2);
  for (const s of [-1, 1]) at(s * (w / 2 + jamb / 2), 0, depth / 2 - 0.05, jamb, h, depth, shade(color, 1.1));
  at(0, -0.3, depth / 2 + 0.06, w + jamb * 3, 0.3, depth + 0.15, shade(color, 1.15));
  if (arch) {
    const n = 7;
    for (let i = 0; i <= n; i++) {
      const a = Math.PI * (i / n);
      at(Math.cos(a) * (w / 2 + jamb * 0.35), h + Math.sin(a) * (w / 2) - 0.16, depth / 2 - 0.05, jamb * 1.15, jamb * 1.25, depth, shade(color, i % 2 ? 1.12 : 1.0));
    }
    // the dark half-round under the arch
    for (let i = 0; i < n; i++) {
      const a0 = Math.PI * (i / n), a1 = Math.PI * ((i + 1) / n);
      m.tri('void', f(0, h - 0.05, 0.14), f(Math.cos(a0) * w / 2, h + Math.sin(a0) * w / 2, 0.14), f(Math.cos(a1) * w / 2, h + Math.sin(a1) * w / 2, 0.14), 0x0d0906);
    }
  } else at(0, h, depth / 2 + 0.02, w + jamb * 2.6, Math.max(0.35, h * 0.12), depth + 0.1, shade(color, 1.12));
}

/** A door of upright planks with iron straps, set just proud of the wall face. */
export function door(m, rng, { x, y, z, rot, w, h, color = 0x5a3a1e }) {
  const f = frame(x, y, z, rot);
  const n = Math.max(3, Math.round(w / 0.55));
  for (let i = 0; i < n; i++) {
    const p = f(-w / 2 + (i + 0.5) * (w / n), 0, 0.22);
    m.box('plain', { x: p[0], y: p[1], z: p[2], w: w / n - 0.05, h: h * (1 - Math.abs((i + 0.5) / n - 0.5) * 0.08), d: 0.16, rot, color: shade(color, rng.range(0.8, 1.2)) });
  }
  for (const u of [0.16, 0.55, 0.86]) {
    const p = f(0, h * u, 0.34);
    m.box('iron', { x: p[0], y: p[1], z: p[2], w: w * 0.96, h: 0.17, d: 0.1, rot, color: 0x2a2826 });
  }
}

/** Fallen stones and drifted spoil along the foot of a rectangle. */
export function footRubble(m, rng, { x, y, z, w, d, rot = 0, color, count = 40, mat = 'ashlar' }) {
  for (let i = 0; i < count; i++) {
    const side = rng.int(0, 3);
    const long = side % 2 ? d : w, half = (side % 2 ? w : d) / 2;
    const g = frame(x, y, z, rot + side * Math.PI / 2);
    const p = g(rng.range(-long / 2, long / 2), -0.2, half + rng.range(0.3, 3.2));
    m.box(mat, { x: p[0], y: p[1], z: p[2], w: rng.range(0.4, 1.7), h: rng.range(0.3, 0.9), d: rng.range(0.4, 1.3), rot: rng.range(0, 3.14), color: shade(color, rng.range(0.65, 0.98)) });
  }
}
