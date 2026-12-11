// What the ground is made of up close: grass tufts, meadow flowers, loose stones, reeds along the water and
// crops standing in rows in the fields. All instanced; only what is near the camera and in view is drawn.
// Planted along the film's route, where it can be seen.
import * as THREE from 'three/webgpu';
import { attribute, positionLocal, vec3, sin } from 'three/tsl';
import { Rng, fbm2, hash2 } from '../core/math.js';
import { filmCamera } from '../film/path.js';
import {
  R, heightAt, slopeAt, waterDistance, isFree, visualWeights as eraWeights, RIVER_LENGTH, riverAt, polar,
  STONE, ANCIENT, MEDIEVAL, INDUSTRIAL, TODAY, FUTURE,
} from './layout.js';

const CELL = 48;
const REACH = { tuft: 270, bloom: 230, reed: 360, crop: 330, stone: 330 };

/** Blades fanned from one root: dark at the foot, pale at the tip, the tips free to sway. */
function blades(count, height, spread, width, lean, seed, tip = 1.25) {
  const rng = new Rng(seed);
  const pos = [], nor = [], col = [], sway = [];
  for (let i = 0; i < count; i++) {
    const a = rng.range(0, Math.PI * 2), r = Math.sqrt(rng.next()) * spread;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const h = height * rng.range(0.6, 1.15);
    const out = rng.range(0.15, lean);
    const face = rng.range(0, Math.PI * 2);
    const wx = Math.cos(face) * width, wz = Math.sin(face) * width;
    const top = [x + Math.cos(a) * out * h, h, z + Math.sin(a) * out * h];
    pos.push(x - wx, -0.05, z - wz, x + wx, -0.05, z + wz, ...top);
    const n = [Math.cos(a) * 0.35, 0.94, Math.sin(a) * 0.35];
    nor.push(...n, ...n, ...n);
    col.push(0.62, 0.62, 0.62, 0.62, 0.62, 0.62, tip, tip, tip * 0.92);
    sway.push(0, 0, 1);
  }
  return { pos, nor, col, sway };
}
function toGeometry({ pos, nor, col, sway }) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('sway', new THREE.Float32BufferAttribute(sway, 1));
  return g;
}
/** Little four-petalled heads held at different heights. */
function blooms() {
  const rng = new Rng(51);
  const pos = [], nor = [], col = [], sway = [];
  for (let i = 0; i < 9; i++) {
    const x = rng.range(-0.8, 0.8), z = rng.range(-0.8, 0.8), y = rng.range(0.34, 0.72), s = rng.range(0.13, 0.2);
    const quad = [[x - s, y, z], [x, y + 0.04, z + s], [x + s, y, z], [x, y + 0.04, z - s]];
    for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...quad[k]); nor.push(0, 1, 0); col.push(1, 1, 1); sway.push(0.7); }
  }
  return toGeometry({ pos, nor, col, sway });
}
function rockGeometry() {
  const rng = new Rng(9);
  const g = new THREE.IcosahedronGeometry(1, 0);
  const p = g.attributes.position;
  const cache = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(2)},${p.getY(i).toFixed(2)},${p.getZ(i).toFixed(2)}`;
    if (!cache.has(key)) cache.set(key, rng.range(0.65, 1.3));
    const k = cache.get(key);
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.6, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  g.deleteAttribute('uv');
  const n = p.count;
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  g.setAttribute('sway', new THREE.Float32BufferAttribute(new Float32Array(n), 1));
  return g;
}
/** Reeds: tall thin blades, some topped with a brown seed head. */
function reedGeometry() {
  const base = blades(16, 2.4, 0.75, 0.075, 0.22, 77, 1.3);
  const rng = new Rng(78);
  for (let i = 0; i < 5; i++) {
    const x = rng.range(-0.55, 0.55), z = rng.range(-0.55, 0.55), y = rng.range(1.7, 2.5);
    for (const [ax, az] of [[0.09, 0], [0, 0.09]]) {
      const q = [[x - ax, y, z - az], [x + ax, y, z + az], [x + ax, y + 0.55, z + az], [x - ax, y + 0.55, z - az]];
      for (const k of [0, 1, 2, 0, 2, 3]) { base.pos.push(...q[k]); base.nor.push(0, 0.7, 0.7); base.col.push(0.52, 0.3, 0.2); base.sway.push(0.9); }
    }
  }
  return toGeometry(base);
}

export function createDetail({ scene, sky, quality }) {
  const geometries = {
    tuft: toGeometry(blades(11, 0.95, 0.75, 0.1, 0.55, 3)),
    bloom: blooms(),
    reed: reedGeometry(),
    crop: toGeometry(blades(13, 1.15, 0.55, 0.12, 0.26, 12, 1.35)),
    stone: rockGeometry(),
  };
  const items = Object.fromEntries(Object.keys(geometries).map((k) => [k, []]));
  const scale = quality.trees;                       // the phone setting plants half as much

  // where the film goes while it is low: a coarse grid of "seen up close"
  const eyes = [];
  for (let t = 5.5; t <= 63; t += 0.5) eyes.push(filmCamera(t));
  const GRID = 24, nearCache = new Map();
  /** Distance over the ground from the film, counting both where it flies and the foreground it looks down on. */
  function filmDistance(x, z) {
    const key = Math.floor(x / GRID) * 4096 + Math.floor(z / GRID);
    let d = nearCache.get(key);
    if (d === undefined) {
      const cx = (Math.floor(x / GRID) + 0.5) * GRID, cz = (Math.floor(z / GRID) + 0.5) * GRID;
      d = 1e9;
      for (const e of eyes) {
        const px = e.position[0], pz = e.position[2];
        const mx = px + (e.target[0] - px) * 0.7, mz = pz + (e.target[2] - pz) * 0.7;
        d = Math.min(d, Math.hypot(px - cx, pz - cz), Math.hypot(mx - cx, mz - cz));
      }
      nearCache.set(key, d);
    }
    return d;
  }

  const c = new THREE.Color();
  function add(kind, x, z, size, color, { y = null, tall = 1 } = {}) {
    c.setHex(color);
    items[kind].push({ x, y: y ?? heightAt(x, z), z, size, tall, spin: hash2(Math.round(x * 9), Math.round(z * 9), 3) * 6.283, r: c.r, g: c.g, b: c.b });
  }

  /** Worn earth paths wandering through the open country the film looks down on. Call before the ground is baked. */
  function paths(ground) {
    const rng = new Rng(808);
    const earth = { [STONE]: 0x9a7c54, [ANCIENT]: 0xe4c894, [MEDIEVAL]: 0xc4a874, [INDUSTRIAL]: 0x86705c, [FUTURE]: 0xece6d4 };
    const W = new Float32Array(6);
    for (let made = 0, tries = 0; made < 90 && tries < 4000; tries++) {
      let [x, z] = polar(rng.range(8, 236), rng.range(470, 960));
      if (filmDistance(x, z) > 210 || waterDistance(x, z) < 14 || !isFree(x, z, 2)) continue;
      eraWeights(x, z, W);
      const era = W.indexOf(Math.max(...W));
      if (era === TODAY || !(era in earth)) continue;
      let a = rng.range(0, 6.28);
      const pts = [[x, z]];
      for (let i = 0; i < 16; i++) {
        a += rng.range(-0.45, 0.45);
        x += Math.cos(a) * 7; z += Math.sin(a) * 7;
        if (waterDistance(x, z) < 5 || !isFree(x, z) || Math.hypot(x, z) > R - 10) break;
        pts.push([x, z]);
      }
      if (pts.length < 6) continue;
      ground.line(pts, rng.range(1.5, 2.6), earth[era], 0.85);
      made++;
    }
  }

  /** Meadow, scrub, stones and reeds. `fields` are the painted fields, which get crops in their rows. */
  function scatter(fields) {
    const rng = new Rng(4711);
    const W = new Float32Array(6);
    const inField = (x, z) => fields.some((f) => (x - f.cx) ** 2 + (z - f.cz) ** 2 < f.r2 && inside(f.pts, x, z));
    const step = 4.1;
    for (let gz = -R; gz < R; gz += step) {
      for (let gx = -R; gx < R; gx += step) {
        const x = gx + rng.range(-1.9, 1.9), z = gz + rng.range(-1.9, 1.9);
        const roll = rng.next(), pick = rng.next(), size = rng.range(0.65, 1.45) * (rng.chance(0.1) ? 1.5 : 1);
        if (x * x + z * z > (R - 14) ** 2) continue;
        const far = filmDistance(x, z);
        if (far > 250) continue;
        const wd = waterDistance(x, z);
        if (wd < 3.5 || !isFree(x, z, 0.8) || slopeAt(x, z) > 0.34) continue;
        eraWeights(x, z, W);
        // near a border either side's planting may turn up, so the two run into each other
        let era = 0, left = pick;
        for (era = 0; era < 5; era++) { left -= W[era]; if (left <= 0) break; }
        const patch = fbm2(x / 23, z / 23, 3, 911);
        const clump = patch > 0.02 ? 1 : 0.28;
        const keep = (p) => roll < p * scale * (far > 190 ? 0.55 : 1);
        if (inField(x, z)) continue;
        if (era === STONE) {
          if (keep(0.72 * clump)) add('tuft', x, z, size * 1.2, patch > 0.2 ? rng.pick([0xc4b060, 0xb4a44c]) : rng.pick([0x7c9c30, 0x93a83a, 0x66862a]));
          else if (keep(0.72 * clump + 0.05) && fbm2(x / 19, z / 19, 2, 55) > 0.12) add('bloom', x, z, size * 1.05, [0xf8f4e4, 0xf8d43c, 0xd478e0, 0xf46840][Math.floor(Math.abs(fbm2(x / 37, z / 37, 2, 63)) * 19) % 4]);
          if (rng.chance(0.012)) add('stone', x, z, rng.range(0.35, 1.5), rng.pick([0x8c8476, 0x6e675c, 0xa49a88]));
        } else if (era === ANCIENT) {
          const green = wd < 55;
          if (keep(green ? 0.34 * clump : 0.045 * clump)) add('tuft', x, z, size * (green ? 1.05 : 0.7), green ? rng.pick([0x88a438, 0xa8b44c]) : rng.pick([0xb49a58, 0x9c8c4c]));
          if (rng.chance(0.022)) add('stone', x, z, rng.range(0.2, 0.9), rng.pick([0xc8a472, 0xb08c60, 0xdcc094]));
        } else if (era === MEDIEVAL) {
          if (keep(0.6 * clump)) add('tuft', x, z, size * 1.05, patch > 0.2 ? rng.pick([0xd4c058, 0xc4b850]) : rng.pick([0x8cb034, 0xa4bc3c, 0x74982c]));
          else if (keep(0.6 * clump + 0.06) && fbm2(x / 21, z / 21, 2, 57) > 0.12) add('bloom', x, z, size * 1.05, [0xfaf6e8, 0xf8d430, 0xe8482c, 0x8c9cf4][Math.floor(Math.abs(fbm2(x / 39, z / 39, 2, 65)) * 19) % 4]);
          if (rng.chance(0.005)) add('stone', x, z, rng.range(0.3, 1.0), 0xa89c88);
        } else if (era === INDUSTRIAL) {
          if (keep(0.07 * clump)) add('tuft', x, z, size * 0.75, rng.pick([0x6c6c38, 0x807448]));
          if (rng.chance(0.02)) add('stone', x, z, rng.range(0.25, 0.8), rng.pick([0x3c322c, 0x7c5442, 0x5c5048]));
        } else if (era === FUTURE) {
          if (keep(0.12 * clump)) add('tuft', x, z, size * 0.7, rng.pick([0x78b048, 0x98c860]));
          // beds planted in drifts of one colour
          else if (keep(0.5) && fbm2(x / 16, z / 16, 2, 59) > 0.24) add('bloom', x, z, size * 1.1, [0xf4f0ff, 0xf070b0, 0xf8c430, 0x70b8f8][Math.floor(Math.abs(fbm2(x / 60, z / 60, 2, 61)) * 17) % 4]);
        }
      }
    }
    // the nearest ground of the whole film: the open bank before the stone-age camp
    for (const [deg, at, spread] of [[34.6, 626, 44], [33.2, 652, 22], [35.6, 598, 22], [29.5, 642, 24]]) {
      const [cx, cz] = polar(deg, at);
      for (let i = 0; i < spread * 52; i++) {
        const a = rng.range(0, Math.PI * 2), d = Math.sqrt(rng.next()) * spread;
        const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
        if (waterDistance(x, z) < 3.5) continue;
        const drift = fbm2(x / 9, z / 9, 3, 401);
        if (drift > 0.3 && rng.chance(0.4)) add('bloom', x, z, rng.range(0.7, 1.15), fbm2(x / 23, z / 23, 2, 402) > 0 ? rng.pick([0xe8e4d0, 0xe0c048]) : rng.pick([0xa878b8, 0xe8e4d0]));
        else if (drift > -0.26) add('tuft', x, z, rng.range(0.55, 1.75), drift > 0.08 ? rng.pick([0xb4a458, 0x98903e]) : rng.pick([0x7c9a30, 0x90a438, 0x62822a]));
        if (rng.chance(0.012)) add('stone', x, z, rng.range(0.3, 1.1), rng.pick([0x9c9484, 0x7c7466]));
      }
    }
    // driftstones and a little sedge on the gravel bars
    for (let i = 0; i < 9000; i++) {
      const [x, z] = polar(rng.range(2, 58), rng.range(430, 1080));
      if (waterDistance(x, z) > -3 || heightAt(x, z) < 0.3) continue;
      if (rng.chance(0.8)) add('stone', x, z, rng.range(0.2, 0.75), rng.pick([0xb8b0a0, 0x989082, 0xd0c8b6]));
      else add('tuft', x, z, rng.range(0.5, 1.0), rng.pick([0x8c9a40, 0xa8a050]));
    }
    for (let i = 0; i < 16000; i++) {
      const [x, z] = polar(rng.range(2, 58), rng.range(430, 1080));
      const h = heightAt(x, z);
      if (waterDistance(x, z) > -2.5 || h < -0.55 || h > 0.3 || fbm2(x / 5, z / 5, 2, 411) < -0.05) continue;
      add('stone', x, z, rng.range(0.55, 1.7), rng.pick([0xa8a090, 0x888072, 0xc0b8a6]));
    }
    // reeds and wet stones along the banks
    for (let s = 40; s < RIVER_LENGTH - 20; s += 1.5) {
      const p = riverAt(s);
      for (const side of [-1, 1]) {
        const roll = rng.next(), off = p.w / 2 + rng.range(-0.9, 2.4);
        const x = p.x - p.dz * side * off, z = p.z + p.dx * side * off;
        if (x * x + z * z > (R - 20) ** 2 || filmDistance(x, z) > 300) continue;
        eraWeights(x, z, W);
        const wild = W[STONE] + W[ANCIENT] + W[MEDIEVAL] + W[FUTURE];
        if (wild < 0.6 || !isFree(x, z)) continue;
        const stand = fbm2(s / 19, side * 7.3, 2, 313);
        if (stand > -0.02 && roll < 0.85 * scale) {
          const tone = W[ANCIENT] > 0.5 ? rng.pick([0x8cac3c, 0xb4b450]) : W[FUTURE] > 0.5 ? rng.pick([0x84b44c, 0xa4c864]) : rng.pick([0x849c38, 0xa49c44, 0x6c8c30]);
          add('reed', x, z, rng.range(0.7, 1.25), tone, { y: Math.max(heightAt(x, z), -0.15) });
          if (rng.chance(0.5)) add('reed', x + rng.range(-1.1, 1.1), z + rng.range(-1.1, 1.1), rng.range(0.55, 0.9), tone, { y: -0.1 });
        } else if (roll > 0.9) add('stone', x, z, rng.range(0.3, 1.1), rng.pick([0x6e665a, 0x8c8272]), { y: Math.max(heightAt(x, z), -0.1) });
      }
    }
    // crops in their rows
    for (const f of fields) {
      const far = filmDistance(f.cx, f.cz);
      if (far > 250) continue;
      const reach = Math.sqrt(f.r2);
      const dx = Math.cos(f.angle), dz = Math.sin(f.angle);
      const gap = Math.max(2.6, f.spacing);
      c.setHex(f.base);
      const furrowed = c.r > c.g * 1.25;                       // bare ploughland: ridges of clods, no crop
      const ripe = !furrowed && c.r > c.g * 0.8;
      const colour = ripe ? 0xe4c048 : 0x74a82c;
      for (let d = -reach; d <= reach; d += gap) {
        for (let t = -reach; t <= reach; t += far > 170 ? 2.1 : 1.35) {
          const x = f.cx + dx * t - dz * d + rng.range(-0.18, 0.18), z = f.cz + dz * t + dx * d + rng.range(-0.18, 0.18);
          if (!inside(f.pts, x, z) || !isFree(x, z) || waterDistance(x, z) < 4 || rng.next() > scale) continue;
          if (furrowed) { if (rng.chance(0.55)) add('stone', x, z, rng.range(0.24, 0.5), f.row); }
          else add('crop', x, z, rng.range(0.75, 1.1), colour, { tall: ripe ? 1.15 : 0.8 });
        }
      }
    }
  }

  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  const shade = attribute('color', 'vec3');
  material.colorNode = shade;
  const sway = attribute('sway', 'float');
  const t = sky.u.time;
  const phase = positionLocal.x.mul(0.13).add(positionLocal.z.mul(0.17));
  material.positionNode = positionLocal.add(vec3(sin(t.mul(1.9).add(phase)).mul(0.14), 0, sin(t.mul(1.4).add(phase.mul(1.7))).mul(0.1)).mul(sway));
  material.emissiveNode = shade.mul(0.035);

  const cells = new Map();
  const meshes = {};
  function finalize() {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    let total = 0;
    for (const [kind, list] of Object.entries(items)) {
      if (!list.length) continue;
      total += list.length;
      for (const it of list) {
        const key = `${Math.floor(it.x / CELL)},${Math.floor(it.z / CELL)}`;
        let cell = cells.get(key);
        if (!cell) cells.set(key, (cell = { x: (Math.floor(it.x / CELL) + 0.5) * CELL, z: (Math.floor(it.z / CELL) + 0.5) * CELL, y: it.y, kinds: {} }));
        const bucket = (cell.kinds[kind] ??= { matrix: [], color: [] });
        q.setFromAxisAngle(up, it.spin);
        m.compose(p.set(it.x, it.y, it.z), q, s.set(it.size, it.size * it.tall, it.size));
        bucket.matrix.push(...m.elements);
        bucket.color.push(it.r, it.g, it.b);
      }
      const mesh = new THREE.InstancedMesh(geometries[kind], material, list.length);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      mesh.count = 0;
      mesh.name = `detail:${kind}`;
      scene.add(mesh);
      meshes[kind] = mesh;
      list.length = 0;
    }
    for (const cell of cells.values()) {
      cell.sphere = new THREE.Sphere(new THREE.Vector3(cell.x, cell.y, cell.z), CELL * 0.9);
      for (const b of Object.values(cell.kinds)) { b.matrix = Float32Array.from(b.matrix); b.color = Float32Array.from(b.color); }
    }
    return total;
  }

  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4();
  function update(camera, reachScale = quality.lod) {
    camera.updateMatrixWorld();
    pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(pv, camera.coordinateSystem);
    const used = {};
    for (const kind in meshes) used[kind] = 0;
    for (const cell of cells.values()) {
      const d = camera.position.distanceTo(cell.sphere.center);
      if (d > 360 * reachScale + CELL || !frustum.intersectsSphere(cell.sphere)) continue;
      for (const kind in cell.kinds) {
        if (d > REACH[kind] * reachScale + CELL * 0.5) continue;
        const b = cell.kinds[kind], mesh = meshes[kind];
        mesh.instanceMatrix.array.set(b.matrix, used[kind] * 16);
        mesh.instanceColor.array.set(b.color, used[kind] * 3);
        used[kind] += b.color.length / 3;
      }
    }
    for (const kind in meshes) {
      const mesh = meshes[kind], n = used[kind];
      mesh.count = n;
      mesh.visible = n > 0;
      if (!n) continue;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, n * 16);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.clearUpdateRanges();
      mesh.instanceColor.addUpdateRange(0, n * 3);
      mesh.instanceColor.needsUpdate = true;
    }
  }

  return { paths, scatter, finalize, update };
}

/** Is (x, z) inside the polygon [[x, z], ...]? */
function inside(pts, x, z) {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i], [xj, zj] = pts[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}
