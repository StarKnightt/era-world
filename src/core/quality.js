// Three settings of the same world. The film one is heavier because it is rendered frame by frame.
const HIGH = {
  name: 'high',
  maxPixels: 2.3e6, msaa: 4,
  shadowMap: 2048, shadowSplits: [110, 380, 1200, 3800],
  cloudScale: 0.5, cloudSteps: 56, cloudNoise: 96,
  groundMap: 4096,
  terrainLevels: [[64, 0], [32, 430], [16, 1000]],
  trees: 1, lod: 1,
};
const LOW = {
  name: 'low',
  maxPixels: 0.85e6, msaa: 4,
  shadowMap: 1024, shadowSplits: [160, 900],
  cloudScale: 0.4, cloudSteps: 36, cloudNoise: 64,
  groundMap: 2048,
  terrainLevels: [[32, 0], [16, 340], [8, 850]],
  trees: 0.5, lod: 0.6,
};
const FILM = {
  ...HIGH,
  name: 'film',
  maxPixels: 1e9,
  shadowMap: 4096, shadowSplits: [90, 300, 1000, 3800],
  cloudScale: 0.75, cloudSteps: 88, cloudNoise: 128,
  groundMap: 8192,
  terrainLevels: [[64, 0], [32, 800], [16, 1900]],
  trees: 1, lod: 1.8,
};

export function pickQuality(params) {
  const base = tier(params);
  // single settings can be overridden for measuring, e.g. ?x.cloudSteps=24
  for (const [k, v] of params) if (k.startsWith('x.')) base[k.slice(2)] = JSON.parse(v);
  return base;
}

function tier(params) {
  const q = params.get('q');
  if (params.has('film') || q === 'film') return { ...FILM };
  if (q === 'low') return { ...LOW };
  if (q === 'high') return { ...HIGH };
  const touch = matchMedia('(pointer: coarse)').matches;
  const small = Math.min(screen.width, screen.height) < 900;
  return touch && small ? { ...LOW } : { ...HIGH };
}
