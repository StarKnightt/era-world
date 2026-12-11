// The film: one continuous take, 73 seconds. Pure math (no three.js) so the era builders can ask where the
// camera will fly and keep their towers out of the way, and so tools can check every flying thing against it.
import { polar, heightAt } from '../world/layout.js';
import { clamp, smooth } from '../core/math.js';

export const DURATION = 73;

// time, camera [bearing, radius, altitude], what it looks at [bearing, radius, altitude], vertical fov
const KEYS = [
  [0.0, [343, 2260, 1185], [343, 150, 0], 45],
  [2.6, [349, 1920, 900], [2, 60, 60], 49],
  [5.0, [361, 1330, 330], [23, 560, 20], 52],
  [7.2, [370, 835, 70], [31, 640, 14], 56],
  [9.4, [377, 700, 36], [37, 600, 20], 58],
  [11.8, [389, 668, 31], [46, 620, 18], 58],
  [14.2, [405, 668, 34], [66, 680, 20], 58],
  [16.6, [421, 672, 40], [82, 740, 24], 56],
  [19.2, [434, 668, 50], [93, 560, 24], 54],
  [21.6, [447, 634, 47], [102, 565, 22], 55],
  [24.2, [463, 668, 42], [132, 690, 40], 56],
  [26.6, [485, 738, 74], [148, 660, 66], 52],
  [29.0, [501, 716, 108], [153, 640, 76], 52],
  [31.4, [514, 696, 100], [172, 640, 45], 54],
  [33.8, [530, 668, 55], [192, 580, 28], 58],
  [36.4, [549, 626, 46], [207, 585, 28], 58],
  [38.8, [561, 620, 43], [220, 610, 24], 58],
  [41.0, [574, 640, 48], [236, 650, 22], 58],
  [43.4, [592, 690, 66], [257, 610, 45], 56],
  [45.8, [606, 668, 74], [268, 580, 56], 56],
  [48.2, [621, 618, 68], [281, 615, 55], 58],
  [50.4, [633, 622, 72], [297, 660, 36], 58],
  [52.6, [648, 676, 62], [315, 640, 45], 57],
  [55.2, [665, 688, 66], [327, 590, 62], 56],
  [57.6, [677, 646, 72], [336, 600, 66], 56],
  [59.6, [686, 607, 82], [344, 622, 80], 56],
  [61.4, [690.5, 600, 128], [343, 480, 92], 55],
  [63.8, [693, 660, 300], [335, 150, 80], 54],
  [66.4, [694.5, 1250, 610], [340, 0, 70], 52],
  [69.2, [695, 2010, 835], [0, 0, 115], 50],
  [70.8, [695, 2270, 925], [0, 0, 135], 50],
  [73.0, [695.4, 2330, 945], [0, 0, 138], 50],
];

// Today is flown on its own keys: it climbs out of the industrial smoke, passes the interchange high and fast, so
// the road is only a part of the skyline with the river behind it, then drops into the future. Same times as the
// keys they replace; nothing before 38.8 s or after 55.2 s moves.
const HIGH = [
  [41.0, [574, 618, 74], [243, 668, 38], 57],
  [43.4, [593, 570, 148], [263, 664, 88], 55],
  [45.8, [609, 582, 160], [273, 580, 112], 54],
  [48.2, [622, 596, 158], [286, 590, 130], 53],
  [50.4, [634, 624, 142], [304, 610, 112], 53],
  [52.6, [648, 668, 106], [318, 624, 74], 55],
];

// Cartesian keys, with bearings that keep counting past 360 so the camera always goes the same way round.
const toKeys = (list) => list.map(([t, c, l, fov]) => {
  const [x, z] = polar(c[0], c[1]);
  const [tx, tz] = polar(l[0], l[1]);
  return { t, v: [x, c[2], z, tx, l[2], tz, fov] };
});
// time-aware Catmull-Rom tangents
const tangents = (K) => K.map((k, i) => {
  const a = K[Math.max(0, i - 1)], b = K[Math.min(K.length - 1, i + 1)];
  const dt = b.t - a.t;
  const edge = i === 0 || i === K.length - 1;
  return k.v.map((_, j) => (edge ? 0 : (b.v[j] - a.v[j]) / dt));
});

// `laid` is what the buildings are arranged around; `flown` is where the camera goes. They differ only over today,
// where the flown path is high above the laid one (tools/check-clip.mjs proves it stays clear).
const laid = { K: toKeys(KEYS) };
laid.TAN = tangents(laid.K);
const flown = { K: toKeys(KEYS.map((k) => HIGH.find((h) => h[0] === k[0]) ?? k)) };
// the two keys either side of the new stretch keep their old tangents, so the rest of the film is untouched
flown.TAN = tangents(flown.K).map((tan, i) => (flown.K[i].t === 38.8 || flown.K[i].t === 55.2 ? laid.TAN[i] : tan));

function sample(t, { K, TAN } = flown) {
  t = clamp(t, 0, DURATION);
  let i = 0;
  while (i < K.length - 2 && K[i + 1].t <= t) i++;
  const a = K[i], b = K[i + 1], h = b.t - a.t;
  const u = (t - a.t) / h, u2 = u * u, u3 = u2 * u;
  return a.v.map((p0, j) => (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * h * TAN[i][j] + (-2 * u3 + 3 * u2) * b.v[j] + (u3 - u2) * h * TAN[i + 1][j]);
}

/** Camera at film time t: position, target, fov, and how far the evening has gone (0 golden .. 1 sunset). */
export function filmCamera(t) {
  const v = sample(t);
  const position = [v[0], v[1], v[2]];
  // stay clear of whatever the ground does
  const floor = heightAt(position[0], position[2]) + 16;
  if (Math.hypot(position[0], position[2]) < 1195 && position[1] < floor) position[1] = floor;
  return { position, target: [v[3], v[4], v[5]], fov: v[6], hour: filmHour(t) };
}
export const filmHour = (t) => smooth(52, 70, t);

/** Which era the film is over at time t (0..5), or -1 for the wide shots. */
export function filmEra(t) {
  const starts = [6.0, 15.3, 24.4, 33.8, 43.2, 52.2, 63.0];
  if (t < starts[0] || t >= starts[6]) return -1;
  let e = 0;
  while (t >= starts[e + 1]) e++;
  return e;
}

// The corridor the camera uses while it is low, for keeping buildings out of it.
const CORRIDOR = [];
for (let t = 5.5; t <= 64; t += 0.1) { const v = sample(t, laid); CORRIDOR.push([v[0], v[1], v[2]]); }

/** Closest the low part of the flight comes to a point. */
export function corridorDistance(x, y, z) {
  let best = 1e18;
  for (const [cx, cy, cz] of CORRIDOR) {
    const d = (cx - x) ** 2 + (cy - y) ** 2 + (cz - z) ** 2;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

/** True when something of horizontal radius `radius` and height `top` at (x, z) leaves the camera room. */
export function flightClear(x, z, radius, top, margin = 16) {
  const reach = radius + margin;
  for (const [cx, cy, cz] of CORRIDOR) {
    if (top < cy - 11) continue;
    const dx = cx - x, dz = cz - z;
    if (dx * dx + dz * dz < reach * reach) return false;
  }
  return true;
}
