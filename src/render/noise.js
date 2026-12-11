// One tileable noise texture shared by ground, water, rock, smoke and sky.
// R: soft fbm, G: finer fbm, B: grain, A: cell (Worley) noise. 512² on the CPU takes ~150 ms, so no GPU pass.
import * as THREE from 'three/webgpu';
import { Rng } from '../core/math.js';

function tileValue(n, period, seed) {
  const rng = new Rng(seed);
  const lattice = new Float32Array(period * period);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rng.next();
  const out = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    const fy = (y / n) * period, iy = fy | 0, ty = fy - iy, sy = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < n; x++) {
      const fx = (x / n) * period, ix = fx | 0, tx = fx - ix, sx = tx * tx * (3 - 2 * tx);
      const a = lattice[iy % period * period + ix % period], b = lattice[iy % period * period + (ix + 1) % period];
      const c = lattice[(iy + 1) % period * period + ix % period], d = lattice[(iy + 1) % period * period + (ix + 1) % period];
      out[y * n + x] = a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
    }
  }
  return out;
}

function tileFbm(n, base, octaves, seed) {
  const out = new Float32Array(n * n);
  let amp = 0.5, total = 0;
  for (let o = 0; o < octaves; o++) {
    const layer = tileValue(n, base << o, seed + o * 7);
    for (let i = 0; i < out.length; i++) out[i] += layer[i] * amp;
    total += amp;
    amp *= 0.55;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

function tileWorley(n, cells, seed) {
  const rng = new Rng(seed);
  const pts = new Float32Array(cells * cells * 2);
  for (let i = 0; i < pts.length; i++) pts[i] = rng.next();
  const out = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    const fy = (y / n) * cells, iy = fy | 0;
    for (let x = 0; x < n; x++) {
      const fx = (x / n) * cells, ix = fx | 0;
      let best = 9;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const cx = (ix + i + cells) % cells, cy = (iy + j + cells) % cells, k = (cy * cells + cx) * 2;
          const dx = ix + i + pts[k] - fx, dy = iy + j + pts[k + 1] - fy;
          const d = dx * dx + dy * dy;
          if (d < best) best = d;
        }
      }
      out[y * n + x] = Math.min(1, Math.sqrt(best));
    }
  }
  return out;
}

export function createNoiseTexture() {
  const n = 512;
  const channels = [tileFbm(n, 4, 5, 3), tileFbm(n, 12, 4, 19), tileValue(n, 128, 31), tileWorley(n, 24, 47)];
  const data = new Uint8Array(n * n * 4);
  for (let c = 0; c < 4; c++) {
    const src = channels[c];
    let lo = 1e9, hi = -1e9;
    for (let i = 0; i < src.length; i++) { lo = Math.min(lo, src[i]); hi = Math.max(hi, src[i]); }
    for (let i = 0; i < src.length; i++) data[i * 4 + c] = Math.round(((src[i] - lo) / (hi - lo)) * 255);
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}
