// The single source of truth for the shape of the world: where each era sits, where the river runs, how high
// the ground is, and what ground is already taken. Everything else asks this module.
//
// Coordinates: metres, y up. The disc is centred on the origin. Bearings are clockwise from north (-Z) when
// seen from above, so the six eras read clockwise: stone 0-60°, ancient 60-120°, medieval 120-180°,
// industrial 180-240°, today 240-300°, future 300-360°.
import { clamp, lerp, smooth, noise2, fbm2, ridged2, DEG, mod } from '../core/math.js';

export const R = 1200;                 // disc radius
export const WATER_Y = 0;              // one water level for the whole river system
export const ERA_NAMES = ['stone', 'ancient', 'medieval', 'industrial', 'today', 'future'];
export const STONE = 0, ANCIENT = 1, MEDIEVAL = 2, INDUSTRIAL = 3, TODAY = 4, FUTURE = 5;

/** World x,z at a bearing (degrees) and radius. */
export const polar = (deg, r) => [Math.sin(deg * DEG) * r, -Math.cos(deg * DEG) * r];
/** Bearing in degrees 0..360 of a world point. */
export const bearing = (x, z) => mod(Math.atan2(x, -z) / DEG, 360);

// ------------------------------------------------------------------ era blending
const BLEND = 0.085;                   // half-width of a border, in slices (≈ 5°)

/** Weight of each era at a point: soft, wobbly borders, never a line. Writes into `out` (length 6). */
export function eraWeights(x, z, out = new Float32Array(6)) {
  out.fill(0);
  const warp = noise2(x / 90, z / 90, 11) * 2.4 + noise2(x / 31, z / 31, 12) * 1.2;
  const u = mod(bearing(x, z) + warp, 360) / 60;
  const k = Math.round(u);             // nearest border
  const d = u - k;
  if (Math.abs(d) < BLEND) {
    const s = smooth(-BLEND, BLEND, d);
    out[mod(k, 6)] += s;
    out[mod(k - 1, 6)] += 1 - s;
  } else out[mod(Math.floor(u), 6)] = 1;
  return out;
}

/** How far (degrees) the visible border swings from the true one at a point: tens of metres either way. */
export function borderSwing(x, z) {
  const metres = noise2(x / 150, z / 150, 71) * 95 + noise2(x / 62, z / 62, 72) * 44 + noise2(x / 24, z / 24, 73) * 15;
  return metres / Math.max(Math.hypot(x, z), 190) / DEG;
}

/**
 * The weights as the eye sees them: the same six slices with borders that wander, so the disc never reads as a pie
 * chart. For ground colour and planting only; heights, the sound mix and the building rules keep eraWeights.
 */
export function visualWeights(x, z, out = new Float32Array(6)) {
  out.fill(0);
  const u = mod(bearing(x, z) + borderSwing(x, z), 360) / 60;
  const k = Math.round(u);
  const d = u - k;
  if (Math.abs(d) < BLEND) {
    const s = smooth(-BLEND, BLEND, d);
    out[mod(k, 6)] += s;
    out[mod(k - 1, 6)] += 1 - s;
  } else out[mod(Math.floor(u), 6)] = 1;
  return out;
}

// ------------------------------------------------------------------ the river
// bearing, radius, width. It rises in a pool under the central mountain and leaves over the rim as a waterfall.
const RIVER_CTRL = [
  [352, 300, 20], [4, 345, 18], [10, 470, 24], [17, 628, 36], [29, 708, 42], [43, 668, 36], [56, 632, 38],
  [70, 648, 48], [84, 656, 52], [99, 694, 48], [113, 700, 40], [127, 780, 34], [141, 806, 30], [155, 802, 28],
  [168, 726, 28], [182, 660, 28], [196, 686, 28], [209, 702, 30], [222, 698, 30], [236, 758, 40],
  [248, 842, 58], [262, 884, 84], [277, 858, 70], [290, 762, 42], [303, 700, 32], [318, 704, 30],
  [331, 790, 30], [342, 905, 34], [348, 1060, 40], [350.5, 1260, 52],
];

function catmull(a, b, c, d, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
}

/** Sampled river centre line: {x, z, w, s} with s = metres along it. */
export const RIVER = (() => {
  const pts = RIVER_CTRL.map(([deg, r, w]) => { const [x, z] = polar(deg, r); return { x, z, w }; });
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(pts.length - 1, i + 2)];
    for (let k = 0; k < 12; k++) {
      const t = k / 12;
      out.push({ x: catmull(a.x, b.x, c.x, d.x, t), z: catmull(a.z, b.z, c.z, d.z, t), w: lerp(b.w, c.w, t) });
    }
  }
  out.push({ ...pts[pts.length - 1] });
  let s = 0;
  out.forEach((p, i) => { if (i) s += Math.hypot(p.x - out[i - 1].x, p.z - out[i - 1].z); p.s = s; });
  return out;
})();
export const RIVER_LENGTH = RIVER[RIVER.length - 1].s;

/** Position, direction and width at `s` metres along the river. */
export function riverAt(s) {
  s = clamp(s, 0, RIVER_LENGTH);
  let lo = 0, hi = RIVER.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (RIVER[m].s <= s) lo = m; else hi = m; }
  const a = RIVER[lo], b = RIVER[hi];
  const t = (s - a.s) / Math.max(1e-4, b.s - a.s);
  const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
  return { x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), w: lerp(a.w, b.w, t), dx: dx / l, dz: dz / l };
}

/** River arc length closest to a bearing (for placing boats and bridges). */
export function riverSAtBearing(deg) {
  let best = 0, bd = 1e9;
  for (const p of RIVER) {
    const d = Math.abs(((bearing(p.x, p.z) - deg + 540) % 360) - 180) + (Math.hypot(p.x, p.z) < 400 ? 90 : 0);
    if (d < bd) { bd = d; best = p.s; }
  }
  return best;
}

// Signed distance to the water's edge (negative inside the river), on a grid because it is asked for millions
// of times. Cells farther than REACH keep REACH.
const DG = 512, EXT = 1260, REACH = 220;
const edgeGrid = new Float32Array(DG * DG).fill(REACH);
{
  const cell = (EXT * 2) / (DG - 1);
  for (let i = 0; i < RIVER.length - 1; i++) {
    const a = RIVER[i], b = RIVER[i + 1];
    const pad = REACH + Math.max(a.w, b.w);
    const x0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - pad + EXT) / cell));
    const x1 = Math.min(DG - 1, Math.ceil((Math.max(a.x, b.x) + pad + EXT) / cell));
    const z0 = Math.max(0, Math.floor((Math.min(a.z, b.z) - pad + EXT) / cell));
    const z1 = Math.min(DG - 1, Math.ceil((Math.max(a.z, b.z) + pad + EXT) / cell));
    const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1;
    for (let gz = z0; gz <= z1; gz++) {
      const pz = gz * cell - EXT;
      for (let gx = x0; gx <= x1; gx++) {
        const px = gx * cell - EXT;
        const t = clamp(((px - a.x) * dx + (pz - a.z) * dz) / l2);
        const d = Math.hypot(px - a.x - dx * t, pz - a.z - dz * t) - lerp(a.w, b.w, t) / 2;
        const k = gz * DG + gx;
        if (d < edgeGrid[k]) edgeGrid[k] = d;
      }
    }
  }
}
function sampleGrid(grid, n, x, z) {
  const fx = clamp((x + EXT) / (EXT * 2)) * (n - 1), fz = clamp((z + EXT) / (EXT * 2)) * (n - 1);
  const ix = Math.min(n - 2, fx | 0), iz = Math.min(n - 2, fz | 0);
  const tx = fx - ix, tz = fz - iz, k = iz * n + ix;
  return lerp(lerp(grid[k], grid[k + 1], tx), lerp(grid[k + n], grid[k + n + 1], tx), tz);
}

/** The harbour bay in the modern slice: signed distance, negative inside. */
function bayDistance(x, z) {
  const deg = bearing(x, z), r = Math.hypot(x, z);
  const wob = noise2(x / 70, z / 70, 41) * 14;
  const side = (Math.min(deg - 258, 291 - deg)) * DEG * r;   // metres inside the angular span
  const radial = Math.min(r - 935, 1148 - r);
  return -Math.min(side, radial) + wob;
}

/** Signed distance to the nearest water edge, metres; negative in water. */
export const waterDistance = (x, z) => Math.min(sampleGrid(edgeGrid, DG, x, z), bayDistance(x, z));

// ------------------------------------------------------------------ places
const at = (deg, r) => { const [x, z] = polar(deg, r); return { x, z, deg, r }; };
/** Named places, shared by terrain shaping, the era builders and the camera. */
export const SITES = {
  mountain: { x: 0, z: 0 },
  cave: at(33, 548),
  camp: at(26, 585),
  herdA: at(41, 905),
  herdB: at(17, 880),
  herdC: at(48, 470),
  hunters: at(22, 790),
  stones: at(55, 740),
  temple: at(93, 548),
  ziggurat: at(81, 782),
  village: at(106, 785),
  escarpment: at(94, 435),
  town: at(150, 652),
  windmills: at(134, 915),
  windmills2: at(167, 905),
  factory: at(197, 552),
  factory2: at(222, 580),
  gasworks: at(231, 510),
  viaductIn: at(211, 875),
  viaductOut: at(209, 505),
  terraces: at(222, 810),
  downtown: at(270, 620),
  downtownB: at(257, 560),
  park: at(278, 420),
  interchange: at(247, 740),
  harbour: at(273, 960),
  futureCore: at(327, 590),
  futureB: at(344, 640),
  domes: at(336, 960),
  solar: at(311, 940),
  solar2: at(322, 1060),
};

// ------------------------------------------------------------------ height
/** Smooth round mound: 1 at the centre, 0 at `radius`. */
const mound = (x, z, s, radius) => { const d = Math.hypot(x - s.x, z - s.z) / radius; return d >= 1 ? 0 : (1 - d * d) * (1 - d * d); };
/** Plateau: 1 within `inner`, easing to 0 at `outer`. */
const pad = (x, z, s, inner, outer) => 1 - smooth(inner, outer, Math.hypot(x - s.x, z - s.z));

const W = new Float32Array(6);
function rawHeight(x, z) {
  const r = Math.hypot(x, z);
  eraWeights(x, z, W);
  const wd = waterDistance(x, z);
  const away = smooth(10, 150, wd);                   // hills stay clear of the river

  let h = 6 + fbm2(x / 330, z / 330, 4, 1) * 7 + fbm2(x / 70, z / 70, 3, 2) * 1.1;
  // each era's own ground
  h += W[STONE] * away * (ridged2(x / 210, z / 210, 4, 3) * 26 - 7);
  h += W[ANCIENT] * (Math.sin((x * 0.8 + z * 0.6) / 17 + fbm2(x / 90, z / 90, 2, 5) * 5) * 1.5 + 1) * away;
  h += W[MEDIEVAL] * away * (fbm2(x / 150, z / 150, 3, 7) * 13 + 3);
  h += W[INDUSTRIAL] * away * (fbm2(x / 190, z / 190, 3, 9) * 5);
  h = lerp(h, 6.5, (W[TODAY] * 0.9 + W[FUTURE] * 0.75));
  h += W[FUTURE] * away * (smooth(0.0, 0.5, fbm2(x / 120, z / 120, 2, 13)) * 3);

  // the central mountain: a ridged peak every era looks back at
  const m = clamp(1 - (r + fbm2(x / 95, z / 95, 3, 21) * 70) / 395);
  if (m > 0) {
    const ridge = ridged2(x / 105, z / 105, 5, 23);
    h += Math.pow(m, 1.75) * 172 * (0.55 + ridge * 0.75) + m * ridged2(x / 34, z / 34, 3, 25) * 9;
  }

  // stone age: a rocky bluff with a steep face toward the river
  {
    const s = SITES.cave;
    const ox = Math.sin(s.deg * DEG), oz = -Math.cos(s.deg * DEG);        // outward
    const along = (x - s.x) * -oz + (z - s.z) * ox, out = (x - s.x) * ox + (z - s.z) * oz;
    const face = 1 - smooth(-4, 7, out + fbm2(x / 19, z / 19, 3, 27) * 6);  // sharp drop at out = 0
    const back = smooth(-130, -45, out);
    const length = 1 - smooth(55, 105, Math.abs(along) + fbm2(x / 40, z / 40, 2, 28) * 15);
    h += face * back * length * (30 + ridged2(x / 26, z / 26, 3, 29) * 10);
  }
  // ancient: the escarpment behind the great temple, vertical flutes like a desert cliff
  {
    const deg = bearing(x, z);
    const span = smooth(72, 82, deg) * (1 - smooth(105, 115, deg));
    if (span > 0) {
      const flute = ridged2(deg * 0.55, r / 130, 3, 33) * 24 + ridged2(deg * 2.1, r / 40, 2, 34) * 7;
      const face = 1 - smooth(447, 470, r + flute);
      const top = smooth(270, 400, r);
      h += span * face * top * (52 + fbm2(x / 60, z / 60, 2, 35) * 9);
    }
  }
  // medieval: the town's hill, and a bare ridge for the windmills
  {
    const t = SITES.town;
    const d = Math.hypot(x - t.x, z - t.z) + fbm2(x / 45, z / 45, 3, 37) * 13;
    h += 40 * (1 - smooth(58, 190, d)) + 16 * (1 - smooth(10, 62, d));
    h += mound(x, z, SITES.windmills, 150) * 27 + mound(x, z, SITES.windmills2, 105) * 19;
  }
  // level ground where big things stand
  const level = (s, inner, outer, y) => { const k = pad(x, z, s, inner, outer); if (k > 0) h = lerp(h, y, k); };
  level(SITES.temple, 82, 125, 9);
  level(SITES.ziggurat, 76, 105, 7);
  level(SITES.village, 45, 85, 6);
  level(SITES.factory, 85, 135, 7);
  level(SITES.factory2, 70, 120, 7);
  level(SITES.gasworks, 40, 75, 8);
  level(SITES.domes, 60, 100, 7);
  level(SITES.solar, 95, 140, 7);

  // rim: the land breaks up a little before it ends
  h -= smooth(R - 60, R, r) * (2 + ridged2(x / 40, z / 40, 3, 51) * 5);
  h = Math.max(h, 1.6);                // dry land stays clear of the water plane

  // water: carve the river and the bay below the water line, with a shelving bank
  if (wd < 26) {
    let bed = -1.1 - smooth(0, 12, -wd) * 2.6;
    // stone age sandbars break the river into braids
    const wild = W[STONE];
    if (wild > 0.01 && wd < -3) {
      const bar = smooth(0.22, 0.5, fbm2(x / 17 + 3, z / 38, 3, 61));
      bed = lerp(bed, 0.55, bar * wild);
    }
    if (wd <= 0) h = lerp(0.1, bed, smooth(0, 5, -wd));
    else {
      const bankTop = Math.max(0.9, Math.min(h, 3.4));
      const k = smooth(0, 26, wd);
      h = lerp(lerp(0.1, bankTop, smooth(0, 7, wd)), h, k * k);
    }
  }
  return h;
}

// The height grid everything reads. 1024² over the disc ≈ 2.5 m per cell.
export const HN = 1024;
export const HEIGHT = new Float32Array(HN * HN);
export const EXTENT = EXT;
let built = false;
export async function buildHeightGrid(progress) {
  if (built) return;
  const cell = (EXT * 2) / (HN - 1);
  for (let j = 0; j < HN; j++) {
    const z = j * cell - EXT;
    for (let i = 0; i < HN; i++) {
      const x = i * cell - EXT;
      HEIGHT[j * HN + i] = x * x + z * z > (R + 24) * (R + 24) ? 0 : rawHeight(x, z);
    }
    if (progress && j % 64 === 63) await progress((j + 1) / HN);
  }
  built = true;
}

/** Ground height at a point (valid after buildHeightGrid). */
export const heightAt = (x, z) => sampleGrid(HEIGHT, HN, x, z);

/** 0 on flat ground, 1 on a cliff. */
export function slopeAt(x, z, d = 2.5) {
  const hx = heightAt(x + d, z) - heightAt(x - d, z);
  const hz = heightAt(x, z + d) - heightAt(x, z - d);
  return 1 - (2 * d) / Math.hypot(hx, 2 * d, hz);
}

// ------------------------------------------------------------------ occupancy
// A 2 m grid of "something stands here", so trees never grow through walls or out of roads.
const ON = 1250;
const occupied = new Uint8Array(ON * ON);
const cellOf = (v) => Math.floor((v + EXT) / (EXT * 2) * ON);
export function occupyCircle(x, z, radius) {
  const r = radius * ON / (EXT * 2), cx = (x + EXT) / (EXT * 2) * ON, cz = (z + EXT) / (EXT * 2) * ON;
  for (let j = Math.floor(cz - r); j <= cz + r; j++) {
    for (let i = Math.floor(cx - r); i <= cx + r; i++) {
      if (i >= 0 && j >= 0 && i < ON && j < ON && (i + 0.5 - cx) ** 2 + (j + 0.5 - cz) ** 2 <= r * r + 0.6) occupied[j * ON + i] = 1;
    }
  }
}
/** Rotated rectangle: centre, width (local x), depth (local z), rotation about y. */
export function occupyRect(x, z, w, d, rot = 0, margin = 0) {
  const c = Math.cos(rot), s = Math.sin(rot), hw = w / 2 + margin, hd = d / 2 + margin;
  const reach = Math.hypot(hw, hd);
  for (let j = cellOf(z - reach); j <= cellOf(z + reach); j++) {
    for (let i = cellOf(x - reach); i <= cellOf(x + reach); i++) {
      if (i < 0 || j < 0 || i >= ON || j >= ON) continue;
      const px = (i + 0.5) / ON * EXT * 2 - EXT - x, pz = (j + 0.5) / ON * EXT * 2 - EXT - z;
      if (Math.abs(px * c - pz * s) <= hw && Math.abs(px * s + pz * c) <= hd) occupied[j * ON + i] = 1;
    }
  }
}
export function occupyLine(pts, width) {
  for (let k = 0; k < pts.length - 1; k++) {
    const [ax, az] = pts[k], [bx, bz] = pts[k + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / (width * 0.4 + 1)));
    for (let i = 0; i <= n; i++) occupyCircle(lerp(ax, bx, i / n), lerp(az, bz, i / n), width / 2);
  }
}
export function isFree(x, z, radius = 0) {
  const test = (px, pz) => { const i = cellOf(px), j = cellOf(pz); return i >= 0 && j >= 0 && i < ON && j < ON && !occupied[j * ON + i]; };
  if (!test(x, z)) return false;
  if (radius > 0) return test(x + radius, z) && test(x - radius, z) && test(x, z + radius) && test(x, z - radius);
  return true;
}
