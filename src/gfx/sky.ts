import * as THREE from 'three';
import { LAYER, world } from './toon.ts';

/** 城市上空：越靠近地平線越被霓虹染亮，雲慢慢飄 */
export function skyMesh(): THREE.Mesh {
  const g = new THREE.PlaneGeometry(5200, 2600).translate(180, 1000, -1250);
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      uniforms: { uTime: world.uTime, uFog: world.uFog, uRim: world.uRim },
      depthWrite: false,
      vertexShader: `varying vec2 vP; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = vec2(position.x, position.y); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uFog;
        uniform vec3 uRim;
        varying vec2 vP;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {
          float h = clamp(vP.y / 1500.0, 0.0, 1.0);
          vec2 q = vec2(vP.x * 0.0022 + uTime * 0.012, vP.y * 0.0055);
          float cloud = noise(q) * 0.6 + noise(q * 2.3 + 4.0) * 0.3 + noise(q * 5.1) * 0.1;
          vec3 low = uFog * 5.2 + vec3(0.13, 0.02, 0.09);
          vec3 c = mix(low, vec3(0.006, 0.005, 0.02), smoothstep(0.0, 0.62, h));
          // 雲底被城市照亮，分兩階，跟角色的打光一致
          c += (smoothstep(0.52, 0.56, cloud) * 0.6 + smoothstep(0.64, 0.68, cloud) * 0.4) * (uFog * 1.7 + uRim * 0.012) * (1.0 - h);
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
  m.renderOrder = -20;
  m.frustumCulled = false;
  m.layers.enable(LAYER.mirror);
  return m;
}
