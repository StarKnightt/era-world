// Things every era needs: placing buildings on real ground, routes, roads, bridges, fields.
import * as THREE from 'three/webgpu';
import { DEG, Rng, lerp, clamp } from '../core/math.js';
import {
  polar, heightAt, slopeAt, waterDistance, isFree, occupyRect, occupyLine, eraWeights, R, RIVER, riverAt, riverSAtBearing,
} from '../world/layout.js';
import { flightClear } from '../film/path.js';
import { frame } from '../arch/mesher.js';
import { SUN_AZIMUTH } from '../render/sky.js';

export { polar, heightAt, slopeAt, waterDistance, isFree, occupyRect, occupyLine, flightClear, frame, riverAt, riverSAtBearing, RIVER, DEG, Rng, lerp, clamp, R };

/** Rotation that turns a box's local x along the direction (dx, dz). */
export const along = (dx, dz) => Math.atan2(-dz, dx);
/** Rotation that turns a box's local x along the circle at this bearing (so local +z faces the centre). */
export const tangent = (deg) => -deg * DEG;
/** Rotation that turns local +z away from the centre. */
export const outward = (deg) => Math.PI - deg * DEG;

/** Rotation that turns local +z toward the sun (for solar panels). */
export const SUN = Math.PI - SUN_AZIMUTH * DEG;

const W = new Float32Array(6);
export const weight = (era, x, z) => eraWeights(x, z, W)[era];

/** Lowest and highest ground under a rotated footprint. */
export function footing(x, z, w, d, rot = 0) {
  const f = frame(x, 0, z, rot);
  let low = 1e9, high = -1e9;
  for (const [a, b] of [[0, 0], [-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5], [0, 0.5], [0, -0.5], [0.5, 0], [-0.5, 0]]) {
    const p = f(a * w, 0, b * d);
    const h = heightAt(p[0], p[2]);
    low = Math.min(low, h);
    high = Math.max(high, h);
  }
  return { low, high };
}

/** Dry, free, not too steep, on the disc. */
export function buildable(x, z, w, d, rot = 0, { water = 5, rise = 4.5, rim = 22, gap = 0.5 } = {}) {
  const reach = Math.hypot(w, d) / 2;
  if (Math.hypot(x, z) > R - rim - reach) return false;
  if (waterDistance(x, z) < water + reach * 0.8) return false;
  const f = frame(x, 0, z, rot);
  const hw = w / 2 + gap, hd = d / 2 + gap;
  for (let i = -1; i <= 1; i += 0.5) {
    for (let j = -1; j <= 1; j += 0.5) {
      const p = f(i * hw, 0, j * hd);
      if (!isFree(p[0], p[2])) return false;
    }
  }
  const { low, high } = footing(x, z, w, d, rot);
  return high - low < rise;
}

/**
 * A house on the ground: walls with windows, a roof, maybe a chimney that smokes.
 * Returns the height of the ridge.
 */
export function house(ctx, x, z, rot, {
  w = 9, d = 6, h = 5, wall = 'plaster', wallColor = 0xd8cdb4, roof = 'gable', roofMat = 'tile', roofColor = 0x8a4b32,
  roofH = null, floor = 2.7, bay = 2.4, chimney = false, smoke = 0, base = 'stone', baseColor = 0x8a7d6c, over = 0.5,
} = {}) {
  const m = ctx.m;
  const { low, high } = footing(x, z, w, d, rot);
  const y = high + 0.05;
  if (y - low > 0.25) m.box(base, { x, y: low - 0.6, z, w: w + 0.3, h: y - low + 0.6, d: d + 0.3, rot, color: baseColor, top: base });
  const seed = ctx.rng.next() * 10;
  m.box(wall, { x, y, z, w, h, d, rot, color: wallColor, floor, bay, seed, top: roof === 'flat' ? 'plain' : false, topColor: roofColor });
  const rh = roofH ?? d * 0.48;
  if (roof === 'gable') m.gable(roofMat, { x, y: y + h, z, w, d, h: rh, rot, color: roofColor, over, wall, wallColor, v0: h });
  else if (roof === 'hip') m.hip(roofMat, { x, y: y + h, z, w, d, h: rh, rot, color: roofColor, over });
  else {
    // parapet
    const f = frame(x, y + h, z, rot);
    for (const [px, pz, pw, pd] of [[0, d / 2, w, 0.35], [0, -d / 2, w, 0.35], [w / 2, 0, 0.35, d], [-w / 2, 0, 0.35, d]]) {
      const p = f(px, 0, pz);
      m.box(wall, { x: p[0], y: p[1], z: p[2], w: pw, h: 0.6, d: pd, rot, color: wallColor });
    }
  }
  if (chimney) {
    const f = frame(x, y + h, z, rot);
    const p = f((ctx.rng.chance(0.5) ? 1 : -1) * w * 0.3, 0, 0);
    m.box('brick', { x: p[0], y: p[1], z: p[2], w: 0.8, h: rh + 1.3, d: 0.8, rot, color: 0x8a5540 });
    if (smoke > 0 && ctx.rng.chance(smoke)) ctx.smoke.add('chimney', p[0], p[1] + rh + 1.6, p[2], ctx.rng.range(0.7, 1.15));
  }
  occupyRect(x, z, w, d, rot, 0.8);
  ctx.houses?.push({ x, z, rot, w, d });
  return y + h + rh;
}

/** A smooth route through [bearing, radius] control points, as [x, z] every few metres. */
export function route(ctrl, spacing = 7) {
  const pts = ctrl.map(([deg, r]) => { const [x, z] = polar(deg, r); return new THREE.Vector3(x, 0, z); });
  const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  return c.getSpacedPoints(Math.max(2, Math.ceil(c.getLength() / spacing))).map((v) => [v.x, v.z]);
}

/** Lay a route over the ground (never below the water). */
export const drape = (pts, lift = 0.2, min = 1.2) => pts.map(([x, z]) => [x, Math.max(heightAt(x, z), min) + lift, z]);

/** A dirt, cobbled or asphalt road painted on the ground. */
export function road(ctx, pts, width, color, { verge = null, dash = false, occupy = true } = {}) {
  if (verge !== null) ctx.ground.line(pts, width + 3, verge, 0.9);
  ctx.ground.line(pts, width, color, 0.97);
  if (dash) ctx.ground.line(pts, 0.5, 0xe8e0c8, 0.8, [5, 6]);
  if (occupy) occupyLine(pts, width + 2.5);
}

/** An arched bridge across the river at river distance `s`. Returns the deck path. */
export function bridge(ctx, s, { width = 7, mat = 'stone', color = 0x9a8c78, rise = 4, arches = null, approach = 16 } = {}) {
  const m = ctx.m;
  const r = riverAt(s);
  const ax = -r.dz, az = r.dx;                       // across the river
  const half = r.w / 2 + approach;
  const n = 36;
  const deck = [];
  const y0 = Math.max(heightAt(r.x - ax * half, r.z - az * half), 1) + 0.3;
  const y1 = Math.max(heightAt(r.x + ax * half, r.z + az * half), 1) + 0.3;
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = (t - 0.5) * 2 * half;
    deck.push([r.x + ax * u, lerp(y0, y1, t) + Math.sin(t * Math.PI) * rise, r.z + az * u]);
  }
  m.ribbon('road', deck, width, mat === 'white' ? 0x777a7c : 0x7d7060, { thickness: 0.9, side: mat, sideColor: color });
  const spans = arches ?? Math.max(1, Math.round(r.w / 14));
  const rot = along(ax, az);
  for (let k = 0; k <= spans; k++) {
    const u = -r.w / 2 + (k / spans) * r.w;
    const t = (u + half) / (2 * half);
    const p = deck[Math.round(clamp(t) * n)];
    m.box(mat, { x: r.x + ax * u, y: -4, z: r.z + az * u, w: 2.6, h: p[1] + 3.4, d: width + 0.6, rot, color });
  }
  // parapets
  for (const side of [-1, 1]) {
    const rail = deck.map((p) => [p[0] + r.dx * side * (width / 2 - 0.2), p[1] + 1.0, p[2] + r.dz * side * (width / 2 - 0.2)]);
    m.ribbon(mat, rail, 0.45, color, { thickness: 1.0 });
  }
  occupyLine(deck.map((p) => [p[0], p[2]]), width + 6);
  return deck;
}

/** Spots on a jittered grid within `radius` of a place. */
export function* scatterDisc(rng, cx, cz, radius, spacing, jitter = 0.35) {
  const n = Math.ceil(radius / spacing);
  for (let i = -n; i <= n; i++) {
    for (let j = -n; j <= n; j++) {
      const x = cx + (i + rng.range(-jitter, jitter)) * spacing, z = cz + (j + rng.range(-jitter, jitter)) * spacing;
      if (Math.hypot(x - cx, z - cz) <= radius) yield [x, z];
    }
  }
}

/**
 * Patchwork fields over an area: a jittered grid of quadrilaterals, painted where the ground suits them.
 * rowsOf(x, z) returns { base, row, spacing } or null.
 */
export function patchwork(ctx, era, { deg0, deg1, r0, r1, size = 46, pick, hedge = null, edge = 0x6b6a3c, tilt = 0 }) {
  const rng = ctx.rng;
  const cells = [];
  let r = r0;
  while (r < r1) {
    const depth = size * rng.range(0.7, 1.4);
    let deg = deg0 + rng.range(0, 3);
    while (deg < deg1) {
      const widthDeg = (size * rng.range(0.65, 1.5)) / r / DEG;
      cells.push([deg, widthDeg, r, depth]);
      deg += widthDeg;
    }
    r += depth;
  }
  for (const [deg, wd, rr, depth] of cells) {
    const skew = rng.range(-0.8, 0.8) + tilt;
    const quad = [polar(deg + 0.15, rr + 1), polar(deg + wd - 0.15, rr + 1), polar(deg + wd - 0.15 + skew, rr + depth - 1), polar(deg + 0.15 + skew, rr + depth - 1)];
    const cx = (quad[0][0] + quad[2][0]) / 2, cz = (quad[0][1] + quad[2][1]) / 2;
    if (weight(era, cx, cz) < 0.55) continue;
    let ok = true;
    for (const [x, z] of [...quad, [cx, cz]]) {
      if (Math.hypot(x, z) > R - 14 || waterDistance(x, z) < 7 || !isFree(x, z) || slopeAt(x, z) > 0.12) { ok = false; break; }
    }
    if (!ok) continue;
    const kind = pick(cx, cz, rng);
    if (!kind) continue;
    const angle = (deg * DEG) + (rng.chance(0.5) ? Math.PI / 2 : 0);
    ctx.ground.field(quad, kind.base, kind.row, angle, kind.spacing, { edge, edgeWidth: 1.8, seed: rng.int(1, 1e6) });
    if (kind.tall) occupyLine([...quad, quad[0]], 3);
    if (hedge && rng.chance(hedge.chance)) {
      const e = rng.int(0, 3);
      const a = quad[e], b = quad[(e + 1) % 4];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let s = 2; s < len; s += hedge.spacing * rng.range(0.7, 1.4)) {
        const x = lerp(a[0], b[0], s / len), z = lerp(a[1], b[1], s / len);
        if (waterDistance(x, z) > 4) ctx.trees.add(hedge.type(rng), x, z, { scale: rng.range(hedge.s0, hedge.s1) });
      }
    }
  }
}
