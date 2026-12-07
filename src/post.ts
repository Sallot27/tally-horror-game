import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/** Film grain + vignette + chromatic aberration + keyhole mask + fades, applied after tone mapping. */
const DreadShader = {
  uniforms: {
    tDiffuse: { value: null },
    time: { value: 0 }, grain: { value: 0.07 }, vignette: { value: 0.55 }, ca: { value: 0.0015 },
    keyhole: { value: 0 }, fade: { value: 1 }, fadeColor: { value: new THREE.Color(0, 0, 0) },
    distort: { value: 0 }, aspect: { value: 16 / 9 }, dim: { value: 0 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time, grain, vignette, ca, keyhole, fade, distort, aspect, dim; uniform vec3 fadeColor;
    varying vec2 vUv;
    float rand(vec2 co){ return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec2 c = vUv - 0.5; float r2 = dot(c, c);
      vec2 uv = 0.5 + c * (1.0 - distort * r2 * 0.9) + vec2(sin(time * 70.0 + vUv.y * 60.0), 0.0) * distort * 0.006;
      vec2 dir = uv - 0.5; float amt = ca * (0.35 + r2 * 4.0);
      vec3 col;
      col.r = texture2D(tDiffuse, uv + dir * amt).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - dir * amt).b;
      vec2 vc = c * vec2(aspect, 1.0);
      col *= 1.0 - vignette * smoothstep(0.3, 1.05, length(vc));
      col *= 1.0 - dim;
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      float n = rand(vUv * vec2(1920.0, 1080.0) + fract(time * 7.13) * vec2(37.0, 91.0)) - 0.5;
      col += n * grain * (0.45 + (1.0 - lum) * 0.7);
      // keyhole silhouette
      vec2 k = vc; float circ = length(k - vec2(0.0, 0.07)) - 0.12;
      float tw = mix(0.035, 0.085, clamp((0.07 - k.y) / 0.3, 0.0, 1.0));
      float trap = max(abs(k.x) - tw, max(k.y - 0.07, -0.23 - k.y));
      float d = min(circ, trap);
      float mask = 1.0 - smoothstep(-0.006, 0.004, d);
      col *= mix(1.0, mask, keyhole);
      col = mix(col, fadeColor, fade);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export function makePost(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, W = 1920, H = 1080) {
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(1);
  composer.setSize(W, H);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(W / 2, H / 2), 0.32, 0.55, 0.9);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const dread = new ShaderPass(DreadShader);
  composer.addPass(dread);
  return { composer, bloom, u: dread.uniforms as any };
}
