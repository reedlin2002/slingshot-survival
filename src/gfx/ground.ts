import * as THREE from 'three';
import { ROAD_AREA } from './paint.ts';
import { LAYER, LIGHT_GLSL, SHADOW_AREA, world } from './toon.ts';

const blank = new THREE.Texture();

export const groundUniforms = {
  ...world,
  uRoad: { value: blank },
  uWet: { value: blank },
  uNoise: { value: blank },
  uReflect: { value: blank },
  uShadow: { value: blank },
  uRoadArea: { value: new THREE.Vector4(ROAD_AREA.x, ROAD_AREA.z, ROAD_AREA.w, ROAD_AREA.h) },
  uShadowArea: { value: new THREE.Vector4(SHADOW_AREA.x, SHADOW_AREA.z, SHADOW_AREA.w, SHADOW_AREA.h) },
  uView: { value: new THREE.Vector2(1, 1) },
  /** 門口灑出來的光：0 = 關 */
  uDoor: { value: 0 },
};

const FRAG = /* glsl */ `
${LIGHT_GLSL}
uniform sampler2D uRoad;
uniform sampler2D uWet;
uniform sampler2D uNoise;
uniform sampler2D uReflect;
uniform sampler2D uShadow;
uniform vec4 uRoadArea;
uniform vec4 uShadowArea;
uniform vec2 uView;
uniform float uDoor;
varying vec3 vP;

float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }

/** 雨滴打出來的漣漪 */
vec2 ripple(vec2 p, float t) {
  vec2 cell = floor(p);
  vec2 f = fract(p) - 0.5;
  float h = hash(cell);
  float age = fract(t + h * 9.0);
  vec2 q = f - (vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5) * 0.45;
  float d = length(q);
  float r = age * 0.44;
  float w = smoothstep(0.075, 0.0, abs(d - r)) * (1.0 - age);
  return q / max(d, 0.001) * sin((d - r) * 70.0) * w;
}

void main() {
  vec2 xz = vP.xz;
  vec2 ruv = (xz - uRoadArea.xy) / uRoadArea.zw;
  vec3 road = texture2D(uRoad, clamp(ruv, 0.002, 0.998)).rgb;
  vec4 n1 = texture2D(uNoise, xz * 0.0045);
  vec4 n2 = texture2D(uNoise, xz * 0.021);
  float wet = texture2D(uWet, clamp(ruv, 0.0, 1.0)).r + (n1.r - 0.5) * 0.55 + (n2.g - 0.5) * 0.2;
  float pool = smoothstep(0.4, 0.5, wet);
  float edge = smoothstep(0.32, 0.41, wet) * (1.0 - pool);

  vec2 bump = (n2.gb - 0.5) * (1.0 - pool) * 1.3;
  if (pool > 0.01) bump += (ripple(xz * 0.052, uTime * 0.9) + ripple(xz * 0.037 + 7.0, uTime * 0.7)) * pool * 0.9;

  vec4 shade = texture2D(uShadow, (xz - uShadowArea.xy) / uShadowArea.zw);
  vec3 up = normalize(vec3(bump.x * 0.5, 1.0, bump.y * 0.5));
  vec3 light = uShade * 0.55 + uKey * 0.52 * (1.0 - shade.r * 0.94);
  light += neonAt(xz + bump * 14.0) * 1.15 * (1.0 - shade.r * 0.5);
  light += lampsAt(vP, up, 1.0) * 1.5;

  // 門開了：暖光從門口往外灑，人影拉得很長
  vec2 fromDoor = xz - vec2(180.0, -14.0);
  float spread = abs(fromDoor.x) / (46.0 + fromDoor.y * 0.55);
  float beam = smoothstep(1.0, 0.72, spread) * exp(-fromDoor.y / 210.0) * step(0.0, fromDoor.y);
  light += vec3(1.0, 0.56, 0.2) * beam * uDoor * 4.2 * (1.0 - shade.g * 0.9);

  vec3 c = road * light * mix(1.0, 0.42, pool) * mix(1.0, 0.72, edge);

  // 倒影：柏油是上下拖長的糊影，水窪是清楚的鏡子
  vec2 suv = gl_FragCoord.xy / uView;
  vec2 off = bump * vec2(0.014, 0.03);
  vec3 blurry = vec3(0.0);
  for (int i = 0; i < 5; i++) {
    float k = float(i) - 2.0;
    blurry += textureLod(uReflect, suv + off * 2.2 + vec2(bump.x * 0.008 * k, k * 0.013), 3.0).rgb;
  }
  blurry *= 0.2;
  vec3 mirror = textureLod(uReflect, suv + off, 0.6).rgb;
  float grain = 0.55 + 0.9 * n2.b;
  c += blurry * 0.2 * grain * (1.0 - pool);
  c += mirror * 0.62 * pool;
  c += edge * neonAt(xz) * 0.05;

  // 濕柏油的碎亮點
  float glint = smoothstep(0.72, 0.86, texture2D(uNoise, xz * 0.071).b * (0.75 + 0.5 * n2.g));
  c += glint * (neonAt(xz) * 0.5 + uKey * 0.05) * (1.0 - pool);
  gl_FragColor = vec4(foggy(c, distance(cameraPosition, vP)), 1.0);
}
`;

export function groundMesh(): THREE.Mesh {
  const g = new THREE.PlaneGeometry(900, 1300).rotateX(-Math.PI / 2).translate(180, 0, 580);
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      uniforms: groundUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vP;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vP = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: FRAG,
    }),
  );
  m.layers.set(LAYER.main);
  m.renderOrder = -10;
  return m;
}
