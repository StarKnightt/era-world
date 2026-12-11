// Surfaces. Every pattern is box-filtered with screen derivatives, so a brick wall is bricks up close and a
// steady brick colour from the other side of the disc, with no shimmer in between.
import * as THREE from 'three/webgpu';
import {
  attribute, uv, texture, positionWorld, normalWorldGeometry, vec2, vec3, float, mix, smoothstep, floor, fract,
  fwidth, max, min, sin, dot, abs, step, color, atan, reflect, normalize, cameraPosition, cameraViewMatrix, vec4, bumpMap, positionLocal, normalLocal,
} from 'three/tsl';

export function createMaterials({ sky, noise }) {
  const n = texture(noise);
  const tint = attribute('color', 'vec3');
  const aux = attribute('aux', 'vec4');
  const U = uv();
  const lamps = sky.u.lamps;

  const hash = (p) => fract(sin(dot(p, vec2(12.9898, 78.233))).mul(43758.5453));
  // aux is constant over a face but interpolation jitters it by a few ulps, which a hash would turn into
  // speckle, so every seed is snapped to a whole number first
  const seedId = floor(aux.z.mul(37).add(0.5)).mod(289);
  /** Coverage of the first `duty` of every unit period of x, filtered over one pixel. */
  const pulse = (x, duty) => {
    const w = max(fwidth(x), 1e-4);
    const area = (v) => floor(v).mul(duty).add(min(fract(v), duty));
    return area(x.add(w.mul(0.5))).sub(area(x.sub(w.mul(0.5)))).div(w);
  };
  /** 1 while a pattern of this frequency is still resolvable, 0 when it has to become its average. */
  const sharp = (x) => smoothstep(0.75, 0.3, max(fwidth(x), 1e-5));

  /** Rain streaks, stains and grime at the foot of a wall. */
  const weather = (base, strength = 1) => {
    const stain = n.sample(U.div(vec2(19, 23)).add(aux.z.mul(0.37))).r;
    const streak = n.sample(vec2(U.x.div(4.3), U.y.div(37)).add(aux.z.mul(0.71))).g;
    const grain = n.sample(U.div(2.1)).b;
    const k = stain.sub(0.5).mul(0.34).add(streak.sub(0.5).mul(0.22)).add(grain.sub(0.5).mul(0.14)).mul(strength).add(1);
    const foot = mix(float(1).sub(float(0.22).mul(strength)), float(1), smoothstep(0.0, 3.2, U.y));
    return base.mul(k).mul(foot);
  };

  /** Courses of blocks: returns [mortar coverage, per-block random]. */
  const courses = (height, length, mortar) => {
    const y = U.y.div(height);
    const row = floor(y);
    const x = U.x.div(length).add(hash(vec2(row, 3.1)));
    const joint = max(pulse(y, mortar / height), pulse(x, mortar / length));
    const id = hash(vec2(floor(x), row));
    return [joint, mix(float(0.5), id, sharp(x).mul(sharp(y)))];
  };

  /** Window openings driven by aux = (floor height, bay width, seed, bays). */
  const windows = (wide, tall, sill = float(0.28)) => {
    const has = step(0.5, aux.w).mul(step(0.01, aux.y));
    const bx = U.x.div(max(aux.y, 0.01));
    const by = U.y.div(max(aux.x, 0.01));
    const inRange = step(0.0, bx).mul(step(bx, aux.w));
    const m = pulse(bx.sub(float(1).sub(wide).mul(0.5)), wide).mul(pulse(by.sub(sill), tall));
    const cell = vec2(floor(bx), floor(by));
    const rnd = hash(cell.add(vec2(seedId.mul(0.71), seedId.mul(0.37))));
    return { mask: m.mul(has).mul(inRange), rnd: mix(float(0.5), rnd, sharp(bx).mul(sharp(by))), by };
  };
  const litWindows = (w, share = 0.35) => {
    const on = smoothstep(1 - share, 1 - share + 0.02, w.rnd);
    return vec3(1.0, 0.62, 0.26).mul(w.mask).mul(on.mul(0.9).add(0.06)).mul(lamps).mul(1.5);
  };

  const make = (name, { rough = 0.9, metal = 0, side = THREE.FrontSide } = {}) => {
    const m = new THREE.MeshStandardNodeMaterial({ roughness: rough, metalness: metal, side });
    m.name = name;
    return m;
  };
  const M = {};

  // ---- weathered ashlar: temples, walls, viaducts
  {
    const m = (M.stone = make('stone', { rough: 0.93 }));
    const [joint, id] = courses(0.85, 1.75, 0.09);
    const block = tint.mul(id.sub(0.5).mul(0.3).add(1));
    m.colorNode = weather(mix(block, tint.mul(0.58), joint.mul(0.85)));
    // bevelled arrises catch the low sun
    m.roughnessNode = float(0.9);
  }
  // ---- cut stone laid block by block: the geometry gives joints and ledges; this gives every face its grain,
  // pitting and rain streaks, and the dirt that climbs up from the ground (U.y = height above the base)
  {
    const m = (M.ashlar = make('ashlar', { rough: 0.94 }));
    const p = positionWorld;
    // upright faces are mapped along and up; flat ones from above
    const flat = smoothstep(0.7, 0.85, normalWorldGeometry.y);
    const along = mix(p.x.add(p.z.mul(0.83)), p.x, flat);
    const rise = mix(p.y, p.z, flat);
    const grain = n.sample(vec2(along.div(1.9), rise.div(1.6))).r;
    const pit = n.sample(vec2(along.div(0.6), rise.div(0.55))).b;
    const blotch = n.sample(vec2(along.div(14), rise.div(10))).g;
    const streak = mix(n.sample(vec2(along.div(2.4), rise.div(23))).r, float(0.4), flat);
    const stone = tint.mul(grain.mul(0.3).add(0.85)).mul(pit.mul(0.22).add(0.89)).mul(blotch.mul(0.36).add(0.81))
      .mul(smoothstep(0.55, 0.8, streak).mul(-0.2).add(1));
    const dirt = smoothstep(5.5, 0.2, U.y.add(blotch.sub(0.5).mul(5))).mul(flat.oneMinus());
    const moss = smoothstep(0.6, 0.78, n.sample(vec2(along.div(5), rise.div(3))).r).mul(dirt);
    m.colorNode = mix(mix(stone, stone.mul(vec3(0.56, 0.47, 0.35)), dirt.mul(0.9)), vec3(0.1, 0.11, 0.045), moss.mul(0.5));
    m.normalNode = bumpMap(texture(noise, U.div(vec2(1.5, 1.1))).r, float(1.4));
  }
  // ---- big smooth dressed stone: pyramid faces, plazas
  {
    const m = (M.sandstone = make('sandstone', { rough: 0.92 }));
    const [joint, id] = courses(1.3, 3.1, 0.07);
    const eroded = n.sample(U.div(vec2(31, 8))).g;
    m.colorNode = weather(tint.mul(id.sub(0.5).mul(0.16).add(1)).mul(eroded.mul(0.26).add(0.87)).mul(joint.mul(-0.3).add(1)), 0.8);
  }
  // ---- brick with tall windows: mills, terraces
  {
    const m = (M.brick = make('brick'));
    const [joint, id] = courses(0.34, 0.82, 0.07);
    const body = tint.mul(id.sub(0.5).mul(0.36).add(1));
    const wall = weather(mix(body, vec3(0.5, 0.44, 0.36).mul(0.8), joint.mul(0.55)), 1.15);
    const w = windows(float(0.5), float(0.62), float(0.2));
    const bx = U.x.div(max(aux.y, 0.01)), by = U.y.div(max(aux.x, 0.01));
    // glazing bars and a stone lintel over each opening
    const bars = max(pulse(bx.mul(4), 0.1), pulse(by.mul(4), 0.1));
    const lintel = pulse(bx.sub(0.2), 0.6).mul(pulse(by.sub(0.82), 0.09)).mul(step(0.5, aux.w));
    const glass = mix(vec3(0.035, 0.045, 0.055), vec3(0.16, 0.19, 0.2), w.rnd);
    const pane = mix(glass, vec3(0.09, 0.075, 0.06), bars);
    m.colorNode = mix(mix(wall, vec3(0.55, 0.48, 0.38), lintel), pane, w.mask);
    m.roughnessNode = mix(float(0.92), float(0.18), w.mask);
    m.emissiveNode = litWindows(w, 0.45);
  }
  // ---- limewashed walls with small windows: cottages, adobe
  {
    const m = (M.plaster = make('plaster'));
    const w = windows(float(0.34), float(0.4), float(0.34));
    const wall = weather(tint, 0.9);
    m.colorNode = mix(wall, vec3(0.045, 0.038, 0.03), w.mask);
    m.roughnessNode = mix(float(0.92), float(0.35), w.mask);
    m.emissiveNode = litWindows(w, 0.4);
  }
  // ---- half-timbered houses
  {
    const m = (M.timber = make('timber'));
    const w = windows(float(0.36), float(0.42), float(0.3));
    const bx = U.x.div(max(aux.y, 0.01)), by = U.y.div(max(aux.x, 0.01));
    const post = pulse(bx.add(0.035), 0.07);
    const rail = pulse(by.add(0.04), 0.085);
    const diag = pulse(bx.add(by.mul(hash(vec2(floor(bx), floor(by))).greaterThan(0.5).select(1, -1))), 0.055)
      .mul(step(0.62, hash(vec2(floor(bx).add(7), floor(by)))));
    const beams = max(max(post, rail), diag).mul(step(0.5, aux.w)).mul(step(aux.x.mul(0.9), U.y));
    const wall = mix(weather(tint, 0.9), vec3(0.075, 0.045, 0.026), beams);
    const mask = w.mask.mul(beams.oneMinus());
    m.colorNode = mix(wall, vec3(0.04, 0.036, 0.03), mask);
    m.roughnessNode = mix(float(0.9), float(0.32), mask);
    m.emissiveNode = litWindows(w, 0.45);
  }
  // ---- clay tiles and slates
  {
    const m = (M.tile = make('tile', { rough: 0.82, side: THREE.DoubleSide }));
    const y = U.y.div(0.55);
    const row = floor(y);
    const x = U.x.div(0.44).add(row.mul(0.5));
    const id = mix(float(0.5), hash(vec2(floor(x), row)), sharp(x));
    const lap = mix(float(0.88), fract(y).mul(0.4).add(0.68), sharp(y));
    const gap = pulse(x, 0.12).mul(0.25);
    const moss = smoothstep(0.58, 0.82, n.sample(U.div(11)).r);
    const patches = n.sample(U.div(vec2(5, 3.4))).g.mul(0.36).add(0.82);
    const base = tint.mul(id.sub(0.5).mul(0.4).add(1)).mul(lap).mul(gap.oneMinus()).mul(patches);
    m.colorNode = mix(base, vec3(0.1, 0.11, 0.045), moss.mul(0.4));
  }
  // ---- thatch and reed
  {
    const m = (M.thatch = make('thatch', { rough: 0.98, side: THREE.DoubleSide }));
    const straw = n.sample(vec2(U.x.div(1.3), U.y.div(9))).g;
    const layer = pulse(U.y.div(1.15), 0.2).mul(0.25);
    m.colorNode = tint.mul(straw.mul(0.75).add(0.62)).mul(layer.oneMinus()).mul(n.sample(U.div(4)).r.mul(0.3).add(0.85));
  }
  // ---- timber, tarred hulls, canvas, earth: plain and rough
  {
    const m = (M.plain = make('plain', { rough: 0.9, side: THREE.DoubleSide }));
    m.colorNode = tint.mul(n.sample(U.div(vec2(1.9, 7))).g.mul(0.3).add(n.sample(U.div(13)).r.mul(0.2)).add(0.75));
  }
  // ---- paint, car bodies, boat hulls
  {
    const m = (M.paint = make('paint', { rough: 0.42, metal: 0.1 }));
    m.colorNode = tint;
  }
  // ---- iron and steel
  {
    const m = (M.iron = make('iron', { rough: 0.5, metal: 0.65, side: THREE.DoubleSide }));
    const rust = smoothstep(0.55, 0.8, n.sample(U.div(vec2(3, 7))).r);
    m.colorNode = mix(tint, vec3(0.19, 0.09, 0.045), rust.mul(0.45));
  }
  // ---- gold caps and bright metal
  {
    const m = (M.gold = make('gold', { rough: 0.26, metal: 1 }));
    m.colorNode = tint;
  }
  // ---- gilded capstones: bright from every side, not a mirror that can fall on a dark patch of sky
  {
    const m = (M.gilt = make('gilt', { rough: 0.3, metal: 0.45 }));
    m.colorNode = tint;
    m.emissiveNode = tint.mul(sky.u.sunColor).mul(0.16);
  }
  // ---- flags and banners: U.x is the distance from the edge that is made fast, so the free end moves most
  {
    const m = (M.cloth = make('cloth', { rough: 0.85, side: THREE.DoubleSide }));
    const t = sky.u.time;
    const wave = sin(U.x.mul(1.9).sub(t.mul(5.2)).add(aux.z)).mul(U.x.mul(0.11).min(0.5));
    m.positionNode = positionLocal.add(normalLocal.mul(wave));
    m.colorNode = tint.mul(sin(U.x.mul(1.9).sub(t.mul(5.2)).add(aux.z).add(1.3)).mul(0.14).add(0.96));
    m.emissiveNode = tint.mul(0.07);
  }
  // ---- posters and lit signs: they hold their colour in shade
  {
    const m = (M.sign = make('sign', { rough: 0.6, side: THREE.DoubleSide }));
    m.colorNode = tint;
    m.emissiveNode = tint.mul(0.3);
  }
  // ---- glass curtain walls
  {
    const m = (M.glass = make('glass', { rough: 0.07, metal: 0.82 }));
    const bx = U.x.div(max(aux.y, 0.01)), by = U.y.div(max(aux.x, 0.01));
    const has = step(0.5, aux.w);
    const mullion = max(pulse(bx.add(0.03), 0.085), pulse(by.add(0.02), 0.075)).mul(has);
    const slab = pulse(by.add(0.1), 0.19).mul(has);
    const cell = vec2(floor(bx), floor(by));
    const keep = sharp(bx).mul(sharp(by));
    const id = cell.add(vec2(seedId.mul(0.53), seedId.mul(0.29)));
    const rnd = mix(float(0.5), hash(id), keep);
    // blinds and slightly different panes break up the mirror
    const pane = tint.mul(rnd.sub(0.5).mul(0.1).add(1));
    const blind = smoothstep(0.95, 0.96, rnd);
    const c = mix(pane, vec3(0.5, 0.46, 0.38), blind.mul(0.3));
    const frameColor = mix(tint, vec3(0.62, 0.6, 0.56), 0.62);
    // mirrored rays that run low meet the rest of the city, a soft darker band; those that climb meet the sky
    const V = normalize(cameraPosition.sub(positionWorld));
    const R = reflect(V.negate(), normalWorldGeometry);
    const clutter = n.sample(vec2(atan(R.x, R.z).mul(0.5), R.y.mul(0.9))).r;
    const low = smoothstep(0.1, -0.22, R.y.add(clutter.sub(0.5).mul(0.12)));
    const seen = mix(vec3(1), vec3(0.58, 0.52, 0.47), low);
    // clouds drift across the faces as the view moves
    const cloud = smoothstep(0.52, 0.72, n.sample(vec2(atan(R.x, R.z).mul(0.45), R.y.mul(1.5))).g).mul(smoothstep(0.02, 0.2, R.y));
    const glance = dot(V, normalWorldGeometry).abs().oneMinus().pow(1.8).mul(0.7).add(0.3);
    const mirror = mix(sky.skyReflect(normalize(vec3(R.x, R.y.abs().add(0.03), R.z))), vec3(1.25, 1.1, 0.95), cloud.mul(0.75))
      .mul(glance).mul(low.mul(-0.7).add(1));
    const inside = mullion.oneMinus().mul(slab.oneMinus()).mul(has).mul(keep);
    // lights go on floor by floor, in runs of neighbouring rooms
    const working = step(0.84, hash(vec2(floor(by), seedId.mul(0.77).add(3.1))));
    const lit = working.mul(step(0.4, hash(vec2(floor(bx.div(3)), floor(by).add(seedId))))).mul(inside);
    const open = smoothstep(0.09, 0.08, hash(id.add(9.3))).mul(inside).mul(lit.oneMinus());
    const body = mix(mix(c.mul(seen), tint.mul(0.6), open.mul(0.5)), vec3(0.8, 0.68, 0.5), lit.mul(0.34));
    m.colorNode = mix(mix(body, frameColor, slab.mul(0.8)), frameColor.mul(0.86), mullion);
    m.metalnessNode = mix(mix(float(0.9), float(0.25), max(slab, blind)), float(0.35), max(lit, open.mul(0.4)));
    m.roughnessNode = mix(rnd.mul(0.06).add(0.04), float(0.42), max(mullion, slab));
    // no two sheets of glass sit quite flat, so the sky breaks differently in each
    const tilt = vec3(hash(id.add(7.1)).sub(0.5), hash(id.add(3.3)).sub(0.5).mul(0.6), hash(id.add(11.9)).sub(0.5)).mul(keep.mul(0.018).mul(has));
    m.normalNode = normalize(cameraViewMatrix.mul(vec4(normalWorldGeometry.add(tilt), 0)).xyz);
    const w = { mask: mullion.oneMinus().mul(slab.oneMinus()).mul(has), rnd };
    m.emissiveNode = litWindows(w, 0.22).mul(0.7).add(vec3(1.0, 0.7, 0.38).mul(lit).mul(0.12))
      .add(mirror.mul(inside.add(keep.oneMinus().mul(has).mul(0.7))).mul(0.34));
  }
  // ---- concrete and stucco blocks with windows
  {
    const m = (M.facade = make('facade'));
    // each building picks its own habit: punched windows, ribbons, tall slots or balconies
    const kind = hash(vec2(seedId, 4.7));
    const ribbon = step(0.74, kind);
    const slot = step(kind, 0.2);
    const wide = mix(mix(hash(vec2(seedId, 1.3)).mul(0.3).add(0.46), float(0.94), ribbon), float(0.36), slot);
    const tall = mix(mix(hash(vec2(seedId, 2.9)).mul(0.22).add(0.42), float(0.46), ribbon), float(0.74), slot);
    const sill = float(0.9).sub(tall).mul(0.6);
    const w = windows(wide, tall, sill);
    const bx = U.x.div(max(aux.y, 0.01)), by = U.y.div(max(aux.x, 0.01));
    const has = step(0.5, aux.w).mul(step(0.01, aux.y));
    const balcony = pulse(by.add(0.04), 0.13).mul(step(0.42, kind)).mul(step(kind, 0.6)).mul(has);
    const shade = pulse(by.sub(0.09), 0.1).mul(step(0.42, kind)).mul(step(kind, 0.6)).mul(has);
    const wall = weather(tint, 0.7).mul(n.sample(U.div(vec2(aux.y.max(1).mul(3), 41))).r.mul(0.16).add(0.92));
    const open = smoothstep(0.8, 0.82, w.rnd);
    // set back in the wall: shadow under each lintel, sky in the lower panes, a bright sill and a centre bar
    const inner = fract(by).sub(sill).div(max(tall, 0.05)).clamp(0, 1);
    const crisp = sharp(by);
    const mirrored = mix(vec3(0.3, 0.36, 0.4), vec3(0.05, 0.08, 0.11), smoothstep(0.15, 0.7, inner.add(w.rnd.sub(0.5).mul(0.5))));
    const pane = mix(mix(mix(vec3(0.05, 0.08, 0.11), vec3(0.3, 0.36, 0.4), w.rnd), mirrored, crisp.mul(0.6)), vec3(0.52, 0.46, 0.35), open);
    const recessed = pane.mul(smoothstep(0.7, 0.92, inner).mul(crisp).mul(-0.62).add(1));
    const bar = pulse(bx.sub(0.482), 0.036).mul(sharp(bx.mul(6)));
    const glass = mix(recessed, vec3(0.42, 0.4, 0.37), bar);
    const ledge = pulse(by.sub(sill).add(0.055), 0.055).mul(pulse(bx.sub(float(1).sub(wide).mul(0.5)).add(0.04), wide.add(0.08))).mul(has);
    const shop = step(U.y, 4.2).mul(has);
    const clad = mix(mix(wall, wall.mul(1.22), balcony).mul(shade.mul(-0.4).add(1)), wall.mul(1.35), ledge);
    const opening = w.mask.mul(balcony.oneMinus());
    m.colorNode = mix(mix(clad, glass, opening), vec3(0.07, 0.065, 0.06), shop.mul(pulse(bx, 0.82)));
    m.roughnessNode = mix(float(0.85), float(0.09), opening);
    const warm = smoothstep(0.31, 0.315, w.rnd).mul(smoothstep(0.37, 0.365, w.rnd)).mul(opening).mul(bar.oneMinus());
    m.metalnessNode = opening.mul(open.oneMinus()).mul(warm.oneMinus()).mul(0.75);
    m.emissiveNode = litWindows(w, 0.28).add(vec3(1.0, 0.66, 0.3).mul(warm).mul(0.32));
  }
  // ---- the future's white composite, with thin shadow gaps
  {
    const m = (M.white = make('white', { rough: 0.38, metal: 0.05, side: THREE.DoubleSide }));
    const seam = max(pulse(U.x.div(3.6), 0.025), pulse(U.y.div(3.6), 0.025));
    const soft = n.sample(U.div(29)).r.mul(0.08).add(0.96);
    m.colorNode = tint.mul(soft).mul(seam.mul(-0.22).add(1));
  }
  // ---- asphalt with painted lanes (aux.y = width, aux.w = lanes)
  {
    const m = (M.road = make('road', { rough: 0.86 }));
    const w = max(aux.y, 0.1);
    const lanes = max(aux.w, 1);
    const across = U.x.div(w);
    const marked = step(0.5, aux.w);
    // wear: two polished wheel paths in each lane, patched stretches, grime and the joints between deck spans
    const lane = across.mul(lanes);
    const inLane = fract(lane);
    const tracks = max(smoothstep(0.15, 0.05, abs(inLane.sub(0.27))), smoothstep(0.15, 0.05, abs(inLane.sub(0.73)))).mul(marked).mul(sharp(lane.mul(3)));
    const patch = smoothstep(0.6, 0.63, n.sample(vec2(floor(lane).mul(0.37).add(0.11), U.y.div(210))).r);
    const grime = n.sample(U.div(vec2(8, 52))).g;
    const joint = pulse(U.y.div(26), 0.012).mul(marked);
    const asphalt = tint.mul(n.sample(U.div(5)).g.mul(0.16).add(0.92)).mul(grime.mul(0.34).add(0.83))
      .mul(tracks.mul(-0.13).add(1)).mul(patch.mul(-0.17).add(1)).mul(joint.mul(-0.35).add(1));
    // paint: 3 m dashes every 12 m, a solid line inside each shoulder, a double yellow down the middle; half worn off
    const dash = pulse(lane.add(0.018), 0.036).mul(pulse(U.y.div(12), 0.28)).mul(smoothstep(0.1, 0.13, across)).mul(smoothstep(0.9, 0.87, across)).mul(step(0.04, abs(across.sub(0.5))));
    const middle = smoothstep(0.007, 0.003, abs(abs(across.sub(0.5)).sub(0.012)));
    const edge = smoothstep(0.009, 0.004, abs(min(across, across.oneMinus()).sub(0.055)));
    const worn = smoothstep(0.2, 0.75, n.sample(U.div(vec2(2.7, 11))).r).mul(0.55).add(0.4);
    const seen = marked.mul(sharp(across.mul(10)));
    const painted = mix(asphalt, vec3(0.52, 0.51, 0.47), max(dash, edge).mul(seen).mul(worn));
    m.colorNode = mix(painted, vec3(0.48, 0.34, 0.09), middle.mul(seen).mul(worn));
  }
  // ---- solar panels
  {
    const m = (M.solar = make('solar', { rough: 0.14, metal: 0.75 }));
    const grid = max(pulse(U.x.div(1.6), 0.06), pulse(U.y.div(1.1), 0.08));
    m.colorNode = mix(tint, vec3(0.62, 0.66, 0.7), grid.mul(0.75));
  }
  // ---- living walls and roof meadows
  {
    const m = (M.garden = make('garden', { rough: 0.95, side: THREE.DoubleSide }));
    // projected from three sides, so leaves stay round on any wall however it curves
    const p = positionWorld;
    const side = normalWorldGeometry.abs().pow(vec3(4));
    const total = side.x.add(side.y).add(side.z);
    const tri = (scale) => n.sample(p.zy.div(scale)).mul(side.x).add(n.sample(p.xz.div(scale)).mul(side.y)).add(n.sample(p.xy.div(scale).add(0.37)).mul(side.z)).div(total);
    const fine = tri(float(4.3)), broad = tri(float(17));
    const leaf = mix(color(0x2a4816), color(0x74983a), smoothstep(0.28, 0.72, fine.a.mul(0.65).add(fine.g.mul(0.35))));
    const bloom = smoothstep(0.7, 0.8, broad.g).mul(smoothstep(0.62, 0.75, fine.b));
    m.colorNode = mix(leaf.mul(tint).mul(broad.r.mul(0.7).add(0.62)), vec3(0.62, 0.4, 0.46), bloom.mul(0.45));
  }

  // ---- tipped coal, slag and spoil: dull, gritty, streaked where the rain runs down it
  {
    const m = (M.coal = make('coal', { rough: 0.9 }));
    const p = positionWorld;
    const soft = n.sample(vec2(p.x.add(p.y.mul(0.6)).div(41), p.z.sub(p.y.mul(0.4)).div(41))).r;
    const grit = n.sample(vec2(p.x.add(p.y).div(37), p.z.sub(p.y).div(33))).b;
    const run = smoothstep(0.36, 0.64, n.sample(vec2(p.x.add(p.z).div(19), p.y.div(110))).g);
    m.colorNode = tint.mul(soft.mul(0.45).add(0.75)).mul(grit.mul(0.5).add(0.75)).mul(run.mul(0.55).add(0.72));
  }
  // ---- rock standing out of a cliff, bedded in step with the ground behind it
  {
    const m = (M.cliff = make('cliff', { rough: 0.97 }));
    const p = positionWorld;
    const bed = p.y.add(n.sample(p.xz.div(140)).r.mul(16)).add(n.sample(p.xz.div(33)).g.mul(5)).div(5.3);
    const layer = fract(floor(bed).mul(0.618).add(floor(bed.mul(2.7)).mul(0.317)));
    const block = n.sample(vec2(p.x.add(p.z.mul(0.8)).div(60), p.y.div(44))).g;
    const grit = n.sample(vec2(p.x.add(p.y).div(31), p.z.sub(p.y).div(34))).g;
    m.colorNode = tint.mul(layer.mul(0.26).add(block.mul(0.3)).add(0.6)).mul(grit.mul(0.36).add(0.82));
  }
  // ---- raw rock: boulders, megaliths, cave mouths
  {
    const m = (M.rock = make('rock', { rough: 0.95 }));
    const p = positionWorld;
    const a = n.sample(vec2(p.x.add(p.z).div(11), p.y.div(4.7))).g;
    const b = n.sample(vec2(p.x.sub(p.z).div(3.1), p.y.div(3.7))).r;
    const crack = smoothstep(0.34, 0.46, n.sample(vec2(p.x.add(p.y).div(2.3), p.z.sub(p.y).div(2.9))).r);
    const base = tint.mul(a.mul(0.6).add(0.55)).mul(b.mul(0.42).add(0.74)).mul(crack.mul(0.28).add(0.76));
    const lichen = smoothstep(0.55, 0.8, n.sample(p.xz.div(5.3)).r).mul(smoothstep(0.4, 0.8, normalWorldGeometry.y));
    m.colorNode = mix(base, vec3(0.19, 0.2, 0.08), lichen.mul(0.7));
  }
  // ---- firelight
  {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false });
    m.name = 'fire';
    m.userData.noCast = true;
    const t = sky.u.time;
    // tongues of flame: a tapering body torn by two layers of noise rushing upward, white-yellow at the heart
    const slow = n.sample(vec2(U.x.mul(0.19).add(aux.z.mul(0.17)), U.y.mul(0.5).sub(t.mul(0.8)))).g;
    const quick = n.sample(vec2(U.x.mul(0.43).add(aux.z.mul(0.43)), U.y.mul(1.1).sub(t.mul(1.7)))).r;
    const tear = slow.sub(0.5).mul(1.5).add(quick.sub(0.5).mul(1.1));
    const across = abs(U.x.add(tear.mul(U.y).mul(0.8)));
    const width = U.y.oneMinus().max(0).pow(0.8).mul(0.78).add(tear.mul(0.3)).max(0.02);
    const body = smoothstep(width, width.mul(0.4), across).mul(smoothstep(1.0, 0.55, U.y.sub(tear.mul(0.5)))).mul(smoothstep(0.0, 0.08, U.y));
    const heart = smoothstep(0.95, 0.15, across.div(width).add(U.y.mul(1.25)));
    m.colorNode = mix(vec3(2.1, 0.3, 0.015), vec3(3.9, 1.9, 0.28), heart);
    m.opacityNode = body;
    M.fire = m;
  }
  // ---- dark openings
  {
    const m = (M.void = make('void', { rough: 1 }));
    m.colorNode = tint;
    m.userData.noCast = true;
  }

  return M;
}
