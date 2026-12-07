import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { INK } from "./toon";

// Render, ink, bloom, grade. The ink pass draws the line art: it renders the inked meshes' normals and
// depth, and darkens pixels where either jumps. That gives outlines and creases, like a cel.

class InkPass extends Pass {
  private target: THREE.WebGLRenderTarget;
  private normalMat = new THREE.MeshNormalMaterial();
  private quad: FullScreenQuad;
  private mat: THREE.ShaderMaterial;

  constructor(
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    w: number,
    h: number,
    public pr: number,
  ) {
    super();
    this.target = new THREE.WebGLRenderTarget(w, h, { depthTexture: new THREE.DepthTexture(w, h) });
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tNormal: { value: this.target.texture },
        tDepth: { value: this.target.depthTexture },
        uTexel: { value: new THREE.Vector2() },
        uNear: { value: camera.near },
        uFar: { value: camera.far },
        uInk: { value: new THREE.Color(0x0b0622).convertSRGBToLinear() },
        uStrength: { value: 0.9 },
      },
      vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        #include <packing>
        uniform sampler2D tDiffuse; uniform sampler2D tNormal; uniform sampler2D tDepth;
        uniform vec2 uTexel; uniform float uNear; uniform float uFar; uniform vec3 uInk; uniform float uStrength;
        varying vec2 vUv;
        float lin(vec2 uv){ return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, uNear, uFar); }
        vec3 nrm(vec2 uv){ return texture2D(tNormal, uv).xyz * 2.0 - 1.0; }
        void main(){
          vec4 col = texture2D(tDiffuse, vUv);
          vec2 o = uTexel;
          float d = lin(vUv);
          float dl = lin(vUv - vec2(o.x, 0.0)), dr = lin(vUv + vec2(o.x, 0.0));
          float du = lin(vUv + vec2(0.0, o.y)), dd = lin(vUv - vec2(0.0, o.y));
          float lap = abs(dl + dr + du + dd - 4.0 * d) / max(d, 0.05);
          float de = smoothstep(0.012, 0.035, lap);
          vec3 nl = nrm(vUv - vec2(o.x, 0.0)), nr = nrm(vUv + vec2(o.x, 0.0));
          vec3 nu = nrm(vUv + vec2(0.0, o.y)), nd = nrm(vUv - vec2(0.0, o.y));
          float ne = smoothstep(0.35, 0.7, max(length(nl - nr), length(nu - nd)));
          // lines thin out with distance so the far wall doesn't turn into a sketch
          float fade = smoothstep(14.0, 3.0, min(d, min(min(dl, dr), min(du, dd))));
          float e = max(de, ne) * fade;
          col.rgb = mix(col.rgb, uInk, e * uStrength);
          gl_FragColor = col;
        }
      `,
    });
    this.quad = new FullScreenQuad(this.mat);
    this.setSize(w, h);
  }

  setSize(w: number, h: number): void {
    this.target.setSize(w, h);
    const s = Math.max(1, this.pr * 0.7);
    this.mat.uniforms.uTexel.value.set(s / w, s / h);
  }

  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    const { scene, camera } = this;
    const oldOverride = scene.overrideMaterial;
    const oldMask = camera.layers.mask;
    const oldBg = scene.background;
    const oldClear = renderer.getClearColor(new THREE.Color());
    const oldAlpha = renderer.getClearAlpha();
    scene.overrideMaterial = this.normalMat;
    scene.background = null;
    camera.layers.set(INK);
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x8080ff, 1);
    renderer.clear();
    renderer.render(scene, camera);
    scene.overrideMaterial = oldOverride;
    scene.background = oldBg;
    camera.layers.mask = oldMask;
    renderer.setClearColor(oldClear, oldAlpha);
    this.mat.uniforms.tDiffuse.value = readBuffer.texture;
    this.mat.uniforms.uNear.value = camera.near;
    this.mat.uniforms.uFar.value = camera.far;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  dispose(): void {
    this.target.dispose();
    this.mat.dispose();
    this.quad.dispose();
  }
}

const Grade = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uFade: { value: 0 },
    uGlitch: { value: 0 },
    uRes: { value: new THREE.Vector2(1, 1) },
    uAberr: { value: 0.0032 },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uFade; uniform float uGlitch; uniform vec2 uRes; uniform float uAberr;
    varying vec2 vUv;
    float h1(float x){ return fract(sin(x * 91.7) * 43758.5453); }
    void main(){
      vec2 uv = vUv;
      if (uGlitch > 0.0) {
        float band = floor(uv.y * 28.0) + floor(uTime * 24.0) * 7.0;
        float h = h1(band);
        if (h < uGlitch * 0.6) uv.x += (h1(band + 3.1) - 0.5) * 0.09 * uGlitch;
      }
      vec2 c = uv - 0.5;
      float ab = uAberr * (1.0 + uGlitch * 6.0);
      vec3 col;
      col.r = texture2D(tDiffuse, uv + c * ab).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - c * ab).b;
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      // noir: a little less colour, shadows pushed to teal, highlights to sodium amber, blacks pressed down
      col = mix(vec3(l), col, 0.62) * 0.92;
      col *= mix(vec3(0.78, 0.98, 1.06), vec3(1.08, 0.97, 0.82), smoothstep(0.02, 0.45, l));
      col = max(vec3(0.0), col - 0.004) * 1.04;
      col += vec3(0.0, 0.004, 0.006) * (1.0 - smoothstep(0.0, 0.1, l));
      col *= smoothstep(0.95, 0.25, length(c * vec2(1.0, 1.2))) * 0.45 + 0.55;
      gl_FragColor = vec4(col * uFade, 1.0);
    }
  `,
};

export interface Post {
  composer: EffectComposer;
  grade: ShaderPass;
  bloom: UnrealBloomPass;
  /** CSS size, and optionally a new pixel ratio (set the renderer's first). */
  setSize(w: number, h: number, pr?: number): void;
}

/** Call after the renderer has its size and pixel ratio: the composer reads both. */
export function buildPost(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, w: number, h: number, pr: number, samples = 4): Post {
  const composer = new EffectComposer(renderer);
  composer.renderTarget1.samples = samples;
  composer.renderTarget2.samples = samples;
  composer.addPass(new RenderPass(scene, camera));
  const ink = new InkPass(scene, camera, Math.round(w * pr), Math.round(h * pr), pr);
  composer.addPass(ink);
  const bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.75, 0.55, 0.92);
  composer.addPass(bloom);
  const grade = new ShaderPass(Grade);
  grade.uniforms.uRes.value.set(w * pr, h * pr);
  composer.addPass(grade);
  composer.addPass(new OutputPass());
  return {
    composer,
    grade,
    bloom,
    setSize(nw, nh, npr = pr) {
      pr = npr;
      ink.pr = pr;
      // the composer resizes every pass at the effective (device pixel) size
      composer.setPixelRatio(pr);
      composer.setSize(nw, nh);
      grade.uniforms.uRes.value.set(nw * pr, nh * pr);
    },
  };
}
