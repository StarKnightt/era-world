// Small math kit shared by everything on the CPU side: seeded randomness, value noise, easing.
// All world generation is seeded, so every run (and every film frame) builds the same world.

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => clamp((v - a) / (b - a));
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mod = (v, m) => ((v % m) + m) % m;
export const fract = (v) => v - Math.floor(v);

/** mulberry32: tiny, fast, good enough, and reproducible. */
export class Rng {
  constructor(seed = 1) { this.s = seed >>> 0; }
  next() {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return Math.floor(this.range(a, b + 1)); }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  chance(p) { return this.next() < p; }
  sign() { return this.next() < 0.5 ? -1 : 1; }
}

/** Deterministic 0..1 hash of two integers. */
export function hash2(x, y, seed = 0) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Value noise in -1..1. */
export function noise2(x, y, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
  const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}

/** Fractal noise, roughly -1..1. */
export function fbm2(x, y, octaves = 4, seed = 0) {
  let f = 0, amp = 0.5, fr = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    f += amp * noise2(x * fr, y * fr, seed + i * 17);
    norm += amp;
    fr *= 2.03;
    amp *= 0.5;
  }
  return f / norm;
}

/** Ridged noise 0..1, for rock. */
export function ridged2(x, y, octaves = 4, seed = 0) {
  let f = 0, amp = 0.5, fr = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(noise2(x * fr, y * fr, seed + i * 31));
    f += amp * n * n;
    norm += amp;
    fr *= 2.11;
    amp *= 0.5;
  }
  return f / norm;
}

export const easeInOut = (t) => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10); };
