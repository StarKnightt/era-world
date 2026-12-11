// Builds the six slices in order. Each gets its own mesher so it can be culled as a block.
import { Mesher } from '../arch/mesher.js';
import { Rng } from '../core/math.js';
import { buildStone } from './stone.js';
import { buildAncient } from './ancient.js';
import { buildMedieval } from './medieval.js';
import { buildIndustrial } from './industrial.js';
import { buildToday } from './today.js';
import { buildFuture } from './future.js';
import { buildBorders } from './borders.js';
import { buildCliffs } from './cliffs.js';

const ERAS = [
  ['raising the caves', 'stone', buildStone],
  ['raising the temples', 'ancient', buildAncient],
  ['raising the castle', 'medieval', buildMedieval],
  ['firing the furnaces', 'industrial', buildIndustrial],
  ['switching the city on', 'today', buildToday],
  ['growing the future', 'future', buildFuture],
  ['blending the ages', 'borders', buildBorders],
  ['breaking the cliffs', 'cliffs', buildCliffs],
];

export async function buildEras(ctx, progress) {
  let i = 0;
  for (const [text, name, build] of ERAS) {
    if (progress) await progress(text, i / ERAS.length);
    ctx.m = new Mesher(name);
    ctx.rng = new Rng(1000 + i * 77);
    build(ctx);
    ctx.m.build(ctx.materials, ctx.scene);
    i++;
  }
}
