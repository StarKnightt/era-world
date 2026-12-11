// Fixed viewpoints: used by the screenshot tool, the reference check and the era jump buttons.
import { polar, heightAt } from '../world/layout.js';
import { filmCamera } from './path.js';

/** [bearing, radius, height] → world [x, y, z] */
export const at = (deg, r, y) => { const [x, z] = polar(deg, r); return [x, y, z]; };

export const VIEWS = {
  hero: { position: at(343, 2260, 1185), target: at(343, 150, 0), fov: 45, hour: 0 },
  stone: { position: at(8, 835, 52), target: at(34, 600, 12), fov: 52 },
  ancient: { position: at(68, 765, 58), target: at(95, 555, 20), fov: 50 },
  medieval: { position: at(129, 835, 105), target: at(151, 650, 52), fov: 46 },
  industrial: { position: at(184, 800, 90), target: at(209, 585, 25), fov: 50 },
  today: { position: at(246, 905, 135), target: at(269, 590, 45), fov: 48 },
  future: { position: at(305, 850, 120), target: at(329, 590, 55), fov: 48 },
  finale: { position: at(335, 2330, 945), target: [0, 138, 0], fov: 50, hour: 1 },
  top: { position: [0, 3300, 40], target: [0, 0, 0], fov: 48 },
  // the film's own moment over the highway (traffic, boats), for the checker's slow-motion strip
  motion: { ...filmCamera(43) },
};

/** Never put the camera inside the ground. */
export const clearOfGround = (v, margin = 12) => Math.max(v, heightAt(v[0], v[2]) + margin);
