// The painted ground: fields, roads, plazas, paths. Eras draw on one big canvas in world metres; the terrain
// shader lays it over the natural ground. Alpha is coverage.
import * as THREE from 'three/webgpu';
import { EXTENT } from './layout.js';
import { Rng } from '../core/math.js';

export function createGroundMap(size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const k = size / (EXTENT * 2);
  const X = (x) => (x + EXTENT) * k;
  const hex = (c) => (typeof c === 'number' ? `#${c.toString(16).padStart(6, '0')}` : c);

  const path = (pts, closed) => {
    ctx.beginPath();
    pts.forEach(([x, z], i) => (i ? ctx.lineTo(X(x), X(z)) : ctx.moveTo(X(x), X(z))));
    if (closed) ctx.closePath();
  };

  const api = {
    canvas,
    /** Every field painted, so crops can be planted in its rows. */
    fields: [],
    polygon(pts, color, alpha = 1) {
      path(pts, true);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = hex(color);
      ctx.fill();
      ctx.globalAlpha = 1;
    },
    circle(x, z, r, color, alpha = 1) {
      ctx.beginPath();
      ctx.arc(X(x), X(z), r * k, 0, Math.PI * 2);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = hex(color);
      ctx.fill();
      ctx.globalAlpha = 1;
    },
    /** A soft-edged blot, for trampled earth and soot. */
    blot(x, z, r, color, alpha = 1) {
      const g = ctx.createRadialGradient(X(x), X(z), 0, X(x), X(z), r * k);
      const c = new THREE.Color(color).convertLinearToSRGB();
      const rgb = `${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)}`;
      g.addColorStop(0, `rgba(${rgb},${alpha})`);
      g.addColorStop(0.55, `rgba(${rgb},${alpha * 0.75})`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(X(x - r), X(z - r), r * 2 * k, r * 2 * k);
    },
    rect(x, z, w, d, rot, color, alpha = 1) {
      ctx.save();
      ctx.translate(X(x), X(z));
      ctx.rotate(-rot);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = hex(color);
      ctx.fillRect(-w * k / 2, -d * k / 2, w * k, d * k);
      ctx.restore();
    },
    line(pts, width, color, alpha = 1, dash = null, cap = 'round') {
      path(pts, false);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = hex(color);
      ctx.lineWidth = Math.max(0.6, width * k);
      ctx.lineJoin = 'round';
      ctx.lineCap = dash ? 'butt' : cap;
      ctx.setLineDash(dash ? dash.map((v) => v * k) : []);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    },
    /** A field: filled polygon with furrows or crop rows at an angle, and a darker boundary. */
    field(pts, base, row, angle, spacing, { alpha = 0.96, edge = null, edgeWidth = 1.6, seed = 1 } = {}) {
      const rng = new Rng(seed);
      ctx.save();
      path(pts, true);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = hex(base);
      ctx.fill();
      ctx.clip();
      let cx = 0, cz = 0, rad = 0;
      for (const [x, z] of pts) { cx += x / pts.length; cz += z / pts.length; }
      for (const [x, z] of pts) rad = Math.max(rad, Math.hypot(x - cx, z - cz));
      api.fields.push({ pts, base, row, angle, spacing, cx, cz, r2: rad * rad });
      ctx.translate(X(cx), X(cz));
      ctx.rotate(angle);
      ctx.strokeStyle = hex(row);
      ctx.lineWidth = Math.max(0.7, spacing * 0.42 * k);
      for (let d = -rad; d <= rad; d += spacing) {
        ctx.globalAlpha = alpha * rng.range(0.35, 0.8);
        ctx.beginPath();
        ctx.moveTo(-rad * k, d * k);
        ctx.lineTo(rad * k, d * k);
        ctx.stroke();
      }
      // uneven growth
      for (let i = 0; i < 7; i++) {
        ctx.globalAlpha = rng.range(0.08, 0.2);
        ctx.fillStyle = rng.chance(0.5) ? hex(row) : '#e6d29a';
        ctx.beginPath();
        ctx.ellipse(rng.range(-rad, rad) * k, rng.range(-rad, rad) * k, rng.range(3, rad * 0.5) * k, rng.range(2, rad * 0.3) * k, rng.range(0, 3), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      if (edge !== null) api.line([...pts, pts[0]], edgeWidth, edge, 0.9);
    },
    texture() {
      const t = new THREE.CanvasTexture(canvas);
      // stored premultiplied and raw so mipmaps don't darken the edges; the shader un-multiplies and decodes
      t.colorSpace = THREE.NoColorSpace;
      t.premultiplyAlpha = true;
      t.flipY = false;
      t.anisotropy = 8;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      return t;
    },
  };
  return api;
}
