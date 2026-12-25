import * as THREE from 'three';
import type { Theme } from './theme.ts';

const QUAD_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const DOWN = /* glsl */ `
uniform sampler2D uMap;
uniform vec2 uTexel;
uniform float uFirst;
varying vec2 vUv;
vec3 tap(vec2 o) {
  vec3 c = texture2D(uMap, vUv + o * uTexel).rgb;
  if (uFirst > 0.5) {
    // 只留亮的部分，太亮的壓一下，免得一兩顆像素閃爍
    float l = max(c.r, max(c.g, c.b));
    c *= smoothstep(0.7, 1.9, l);
    c /= 1.0 + 0.12 * l;
  }
  return c;
}
void main() {
  vec3 c = tap(vec2(0.0)) * 0.25;
  c += (tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0))) * 0.125;
  c += (tap(vec2(-2.0, 0.0)) + tap(vec2(2.0, 0.0)) + tap(vec2(0.0, -2.0)) + tap(vec2(0.0, 2.0))) * 0.0625;
  gl_FragColor = vec4(c, 1.0);
}`;

const UP = /* glsl */ `
uniform sampler2D uMap;
uniform sampler2D uBase;
uniform vec2 uTexel;
uniform float uMix;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(uMap, vUv).rgb * 4.0;
  c += (texture2D(uMap, vUv + vec2(uTexel.x, 0.0)).rgb + texture2D(uMap, vUv - vec2(uTexel.x, 0.0)).rgb
      + texture2D(uMap, vUv + vec2(0.0, uTexel.y)).rgb + texture2D(uMap, vUv - vec2(0.0, uTexel.y)).rgb) * 2.0;
  c += texture2D(uMap, vUv + uTexel).rgb + texture2D(uMap, vUv - uTexel).rgb
     + texture2D(uMap, vUv + vec2(uTexel.x, -uTexel.y)).rgb + texture2D(uMap, vUv + vec2(-uTexel.x, uTexel.y)).rgb;
  gl_FragColor = vec4(texture2D(uBase, vUv).rgb + c / 16.0 * uMix, 1.0);
}`;

const FINAL = /* glsl */ `
uniform sampler2D uMap;
uniform sampler2D uBloom;
uniform float uTime;
uniform float uAspect;
uniform vec3 uLow;
uniform vec3 uHigh;
uniform float uPunch;
uniform float uFocus;
uniform float uGray;
uniform float uDanger;
uniform vec4 uFlash;
uniform vec2 uEye;
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  vec2 from = vUv - uEye;
  vec2 dir = from * vec2(uAspect, 1.0);
  float r = length(dir);

  // 重擊：畫面從撞擊點往外撕開紅藍邊
  vec2 split = from * uPunch * 0.013 * smoothstep(0.05, 0.7, r);
  vec3 c = vec3(
    texture2D(uMap, vUv + split).r,
    texture2D(uMap, vUv).g,
    texture2D(uMap, vUv - split).b);
  c += texture2D(uBloom, vUv).rgb * 0.66;

  // 曝光：亮部慢慢收，霓虹才不會死白
  c = 1.0 - exp(-c * 1.18);
  float l = dot(c, vec3(0.3, 0.59, 0.11));
  c = mix(c + uLow * 0.3 * (1.0 - l), c * uHigh, smoothstep(0.0, 0.75, l));
  c = mix(vec3(l), c, 1.14);
  c = clamp(c, 0.0, 1.0);
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.6);

  // 子彈時間：外圈退成冷色，只剩角色周圍有顏色
  float far = smoothstep(0.1, 0.52, r);
  vec3 cold = vec3(dot(c, vec3(0.3, 0.59, 0.11))) * vec3(0.52, 0.66, 1.12);
  c = mix(c, cold, uFocus * (0.35 + 0.65 * far) * 0.86);
  // 速度線
  float a = atan(dir.y, dir.x);
  float ray = hash(vec2(floor(a * 34.0), floor(uTime * 16.0)));
  c += smoothstep(0.86, 1.0, ray) * smoothstep(0.42, 0.95, r) * uFocus * 0.26;

  c = mix(c, vec3(dot(c, vec3(0.3, 0.59, 0.11))) * vec3(0.92, 0.95, 1.1), uGray);

  // 暗角，上緣重一點，把視線壓在街上
  float v = smoothstep(1.02, 0.35, length((vUv - vec2(0.5, 0.46)) * vec2(1.06, 0.98)));
  c *= mix(0.42, 1.0, v);
  c += vec3(1.0, 0.06, 0.12) * uDanger * pow(1.0 - v, 1.1) * 1.1;

  c = mix(c, uFlash.rgb, uFlash.a);
  c = mix(12.92 * c, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  // 一點點雜訊，暗部漸層才不會有一圈一圈的紋
  c += (hash(vUv * 900.0 + fract(uTime) * 17.0) - 0.5) * 0.008;
  gl_FragColor = vec4(c, 1.0);
}`;

const LEVELS = 5;

/** 後製：泛光、曝光、調色、暗角，加上子彈時間和重擊的畫面效果 */
export class Post {
  readonly uniforms = {
    uMap: { value: null as THREE.Texture | null },
    uBloom: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uAspect: { value: 1 },
    uLow: { value: new THREE.Vector3() },
    uHigh: { value: new THREE.Vector3(1, 1, 1) },
    /** 重擊的力道 0–1 */
    uPunch: { value: 0 },
    /** 子彈時間 0–1 */
    uFocus: { value: 0 },
    /** 去色（輸了）0–1 */
    uGray: { value: 0 },
    /** 紅色警戒 0–1 */
    uDanger: { value: 0 },
    uFlash: { value: new THREE.Vector4(1, 1, 1, 0) },
    /** 效果的中心：角色在畫面上的位置 */
    uEye: { value: new THREE.Vector2(0.5, 0.5) },
  };

  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.OrthographicCamera();
  private readonly quad: THREE.Mesh;
  private readonly down: THREE.ShaderMaterial;
  private readonly up: THREE.ShaderMaterial;
  private readonly final: THREE.ShaderMaterial;
  private readonly downs: THREE.WebGLRenderTarget[] = [];
  private readonly ups: THREE.WebGLRenderTarget[] = [];

  constructor() {
    const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({ vertexShader: QUAD_VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false });
    this.down = pass(DOWN, { uMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
    this.up = pass(UP, { uMap: { value: null }, uBase: { value: null }, uTexel: { value: new THREE.Vector2() }, uMix: { value: 1 } });
    this.final = pass(FINAL, this.uniforms);
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad = new THREE.Mesh(tri, this.final);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    const target = () =>
      new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter });
    for (let i = 0; i < LEVELS; i++) {
      this.downs.push(target());
      if (i < LEVELS - 1) this.ups.push(target());
    }
  }

  setTheme(t: Theme): void {
    this.uniforms.uLow.value.set(...t.low);
    this.uniforms.uHigh.value.set(...t.high);
  }

  resize(w: number, h: number): void {
    this.uniforms.uAspect.value = w / h;
    this.downs.forEach((t, i) => t.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
    this.ups.forEach((t, i) => t.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
  }

  private draw(r: THREE.WebGLRenderer, m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void {
    this.quad.material = m;
    r.setRenderTarget(to);
    r.render(this.scene, this.cam);
  }

  render(r: THREE.WebGLRenderer, source: THREE.Texture, w: number, h: number): void {
    let from = source;
    let fw = w;
    let fh = h;
    this.downs.forEach((to, i) => {
      this.down.uniforms.uMap!.value = from;
      this.down.uniforms.uTexel!.value.set(1 / fw, 1 / fh);
      this.down.uniforms.uFirst!.value = i === 0 ? 1 : 0;
      this.draw(r, this.down, to);
      from = to.texture;
      fw = to.width;
      fh = to.height;
    });
    for (let i = LEVELS - 2; i >= 0; i--) {
      this.up.uniforms.uMap!.value = from;
      this.up.uniforms.uBase!.value = this.downs[i]!.texture;
      this.up.uniforms.uTexel!.value.set(1 / fw, 1 / fh);
      this.up.uniforms.uMix!.value = 0.86;
      const to = this.ups[i]!;
      this.draw(r, this.up, to);
      from = to.texture;
      fw = to.width;
      fh = to.height;
    }
    this.uniforms.uMap.value = source;
    this.uniforms.uBloom.value = from;
    this.draw(r, this.final, null);
  }
}
