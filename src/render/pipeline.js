// The frame: scene (MSAA) → cloud march at reduced resolution → temporal resolve → depth-aware composite →
// bloom on real light only → ACES tone mapping → a gentle grade. The film recorder can also accumulate several
// sub-frames before tone mapping, which gives real motion blur and supersampling.
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, texture, textureLoad, uv, vec2, vec3, vec4, float, ivec2, floor, fract, abs, max, mix, pow,
  luminance, renderOutput, perspectiveDepthToViewZ, smoothstep, screenCoordinate, dot, clamp,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';

/** Blend a see-through material so the cloud composite knows something is in front. */
export function overClouds(material) {
  material.blending = THREE.CustomBlending;
  material.blendSrc = THREE.SrcAlphaFactor;
  material.blendDst = THREE.OneMinusSrcAlphaFactor;
  material.blendSrcAlpha = THREE.ZeroFactor;
  material.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  return material;
}

export function createPipeline({ renderer, scene, camera, clouds, quality }) {
  const half = (opts = {}) => new THREE.RenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...opts });
  const sceneRT = new THREE.RenderTarget(4, 4, { type: THREE.HalfFloatType, samples: quality.msaa, depthBuffer: true });
  const depthTex = new THREE.DepthTexture(4, 4);
  depthTex.type = THREE.FloatType;
  sceneRT.depthTexture = depthTex;
  const cloudRT = half();
  let histA = half(), histB = half();
  const hdrRT = half();
  const accumRT = new THREE.RenderTarget(4, 4, { type: THREE.FloatType, depthBuffer: false });

  const fullSize = uniform(new THREE.Vector2(4, 4));
  const near = uniform(camera.near);
  const far = uniform(camera.far);

  // cloud march
  const marchMat = new THREE.NodeMaterial();
  marchMat.fragmentNode = clouds.march(depthTex, fullSize);
  const marchQuad = new THREE.QuadMesh(marchMat);

  // temporal resolve
  const cloudNode = texture(cloudRT.texture);
  const historyNode = texture(histA.texture);
  const resolveMat = new THREE.NodeMaterial();
  resolveMat.fragmentNode = clouds.resolve(cloudNode, historyNode);
  const resolveQuad = new THREE.QuadMesh(resolveMat);

  // composite with a depth-aware upscale: low-res cloud samples only count where the solid behind them matches
  const sceneNode = texture(sceneRT.texture);
  const resolvedNode = texture(histB.texture);
  const distAt = (p) => perspectiveDepthToViewZ(textureLoad(depthTex, ivec2(p.mul(fullSize))).r, near, far).negate();
  const compositeMat = new THREE.NodeMaterial();
  compositeMat.fragmentNode = Fn(() => {
    const suv = uv();
    const scenePx = sceneNode.sample(suv);
    const base = scenePx.rgb;
    const low = clouds.u.lowSize;
    const lp = suv.mul(low).sub(0.5);
    const f = fract(lp);
    const i0 = floor(lp).add(0.5);
    const d = distAt(suv);
    const acc = vec4(0).toVar();
    const wsum = float(0).toVar();
    for (const [ox, oy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const tuv = i0.add(vec2(ox, oy)).div(low);
      const bx = ox ? f.x : f.x.oneMinus();
      const by = oy ? f.y : f.y.oneMinus();
      const ld = distAt(clamp(tuv, 0.0005, 0.9995));
      const sim = float(1).div(float(0.02).add(abs(ld.sub(d)).div(max(d, 1)).mul(18)));
      const w = bx.mul(by).add(0.001).mul(sim);
      acc.addAssign(resolvedNode.sample(tuv).mul(w));
      wsum.addAssign(w);
    }
    const c = acc.div(wsum);
    // alpha holds how much smoke and spray let through; they sit in front of the cloud sea, not under it
    return vec4(mix(base, base.mul(c.a).add(c.rgb), scenePx.a.clamp(0, 1)), 1);
  })();
  const compositeQuad = new THREE.QuadMesh(compositeMat);

  // sub-frame accumulation (film only)
  const hdrNodeForAccum = texture(hdrRT.texture);
  const accumWeight = uniform(1);
  const accumMat = new THREE.NodeMaterial();
  accumMat.fragmentNode = vec4(hdrNodeForAccum.rgb.mul(accumWeight), 1);
  accumMat.blending = THREE.AdditiveBlending;
  accumMat.transparent = true;
  accumMat.depthTest = false;
  accumMat.depthWrite = false;
  const accumQuad = new THREE.QuadMesh(accumMat);

  // present
  const input = texture(hdrRT.texture);
  const glow = bloom(input, 0.16, 0.5, 1.9);
  const grade = {
    saturation: uniform(1.07),
    contrast: uniform(1.06),
    lift: uniform(new THREE.Vector3(0.004, 0.007, 0.016)),
    gain: uniform(new THREE.Vector3(1.025, 1.0, 0.965)),
    vignette: uniform(0.12),
    fade: uniform(0),
  };
  const mapped = renderOutput(vec4(input.rgb.add(glow.rgb), 1));
  const finalNode = Fn(() => {
    const c = mapped.rgb.toVar();
    const l = luminance(c);
    c.assign(c.mul(mix(vec3(1), vec3(grade.gain), smoothstep(0.35, 0.95, l))));
    c.addAssign(vec3(grade.lift).mul(pow(l.oneMinus().clamp(0, 1), 3)));
    c.assign(c.sub(0.46).mul(grade.contrast).add(0.46));
    c.assign(mix(vec3(luminance(c)), c, grade.saturation));
    const q = uv().sub(0.5);
    c.mulAssign(float(1).sub(dot(q, q).mul(grade.vignette).mul(smoothstep(0.08, 0.5, dot(q, q)).mul(2))));
    c.assign(mix(c, vec3(0.98, 0.9, 0.8), grade.fade));
    // half a code value of noise stops the sky banding in 8 bits
    const n = fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715)))));
    c.addAssign(n.sub(0.5).div(255));
    return vec4(c.clamp(0, 1), 1);
  })();
  const post = new THREE.RenderPipeline(renderer);
  post.outputColorTransform = false;
  post.outputNode = finalNode;

  let frame = 0;
  let historyFrames = 0;
  const size = new THREE.Vector2();
  const prevViewProj = new THREE.Matrix4();
  let cloudScale = quality.cloudScale;

  function resize() {
    renderer.getDrawingBufferSize(size);
    const w = Math.max(4, Math.floor(size.x)), h = Math.max(4, Math.floor(size.y));
    const cw = Math.max(4, Math.round(w * cloudScale)), ch = Math.max(4, Math.round(h * cloudScale));
    sceneRT.setSize(w, h);
    hdrRT.setSize(w, h);
    accumRT.setSize(w, h);
    cloudRT.setSize(cw, ch);
    histA.setSize(cw, ch);
    histB.setSize(cw, ch);
    fullSize.value.set(w, h);
    clouds.u.lowSize.value.set(cw, ch);
    historyFrames = 0;
  }

  /** Scene and clouds into the HDR buffer. */
  function renderHDR() {
    camera.updateMatrixWorld();
    near.value = camera.near;
    far.value = camera.far;
    renderer.setRenderTarget(sceneRT);
    renderer.render(scene, camera);

    const cu = clouds.u;
    cu.projInv.value.copy(camera.projectionMatrixInverse);
    cu.camWorld.value.copy(camera.matrixWorld);
    cu.camPos.value.setFromMatrixPosition(camera.matrixWorld);
    cu.jitter.value = (frame * 0.61803398875) % 1;
    cu.historyValid.value = historyFrames > 0 ? 1 : 0;
    cu.prevViewProj.value.copy(prevViewProj);

    renderer.setRenderTarget(cloudRT);
    marchQuad.render(renderer);
    historyNode.value = histA.texture;
    renderer.setRenderTarget(histB);
    resolveQuad.render(renderer);
    resolvedNode.value = histB.texture;
    renderer.setRenderTarget(hdrRT);
    compositeQuad.render(renderer);

    prevViewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const t = histA; histA = histB; histB = t;
    frame++;
    historyFrames++;
  }

  function present(fromAccum = false) {
    input.value = fromAccum ? accumRT.texture : hdrRT.texture;
    renderer.setRenderTarget(null);
    post.render();
  }

  return {
    grade,
    bloom: glow,
    resize,
    renderHDR,
    present,
    render() { renderHDR(); present(false); },
    /** Forget cloud history (after a cut). */
    cut() { historyFrames = 0; },
    setCloudScale(s) { cloudScale = s; resize(); },
    beginAccumulation() {
      renderer.setRenderTarget(accumRT);
      renderer.setClearColor(0x000000, 1);
      renderer.clear();
    },
    accumulate(weight) {
      accumWeight.value = weight;
      renderer.setRenderTarget(accumRT);
      const auto = renderer.autoClear;
      renderer.autoClear = false;
      accumQuad.render(renderer);
      renderer.autoClear = auto;
    },
  };
}
