// The one sun (cascaded shadows, long at golden hour) and the sky fill.
import * as THREE from 'three/webgpu';
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';

export function createLighting({ scene, camera, renderer, sky, quality }) {
  const splits = quality.shadowSplits;
  const sun = new THREE.DirectionalLight(0xffffff, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(quality.shadowMap, quality.shadowMap);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 9000;
  sun.shadow.bias = -0.00006;
  sun.shadow.normalBias = 0.6;
  scene.add(sun, sun.target);

  const far = splits[splits.length - 1];
  const csm = new CSMShadowNode(sun, {
    cascades: splits.length,
    maxFar: far,
    mode: 'custom',
    lightMargin: 900,
    customSplitsCallback: (count, near, f, target) => { for (const s of splits) target.push(Math.min(1, s / f)); },
  });
  csm.fade = true;
  csm._init({ camera, renderer });          // pin the cascades to the one camera
  sun.shadow.shadowNode = csm;
  csm.lights.forEach((l, i) => {
    l.shadow.radius = [2.2, 2.0, 1.6, 1.2][i] ?? 1.5;
    l.shadow.autoUpdate = false;
  });

  const hemi = new THREE.HemisphereLight(0xa8c3f0, 0x9a7a55, 1);
  scene.add(hemi);

  let frame = 0;
  return {
    sun,
    csm,
    apply() {
      const p = sky.params;
      sun.position.copy(sky.u.sunDir.value).multiplyScalar(1000);
      sun.color.copy(p.sunColor);
      sun.intensity = p.sunIntensity;
      hemi.color.copy(p.hemiSky);
      hemi.groundColor.copy(p.hemiGround);
      hemi.intensity = p.hemi;
      scene.environmentIntensity = 0.55;
    },
    /** Near cascades every frame; the far ones move slowly, so they are redrawn in turns. */
    beforeRender(all = false) {
      frame++;
      csm.lights.forEach((l, i) => {
        l.shadow.needsUpdate = all || i < 2 || frame < 4 || frame % csm.lights.length === i;
      });
    },
    cameraChanged() { if (csm.mainFrustum) csm.updateFrustums(); },
  };
}
