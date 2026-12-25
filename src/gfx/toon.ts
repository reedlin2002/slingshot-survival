import * as THREE from 'three';

/** 同時最多幾盞會動的燈（爆炸、招式、門口） */
export const LIGHTS = 8;

/** 哪一次繪製看得到：主畫面、地面倒影、影子 */
export const LAYER = { main: 0, mirror: 1, caster: 2 } as const;

/** 光照圖蓋住的範圍（場地座標） */
export const LIGHT_AREA = { x: -140, z: -160, w: 640, h: 900 };

/** 影子圖蓋住的範圍 */
export const SHADOW_AREA = { x: -40, z: -40, w: 440, h: 660 };

const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
blank.needsUpdate = true;

/** 全部材質共用的環境參數，改一次全部生效 */
export const world = {
  uTime: { value: 0 },
  /** 倒影那一次是 −1：世界上下顛倒，打光要翻回來 */
  uMirror: { value: 1 },
  uKeyDir: { value: new THREE.Vector3(-0.56, 0.66, 0.5).normalize() },
  uKey: { value: new THREE.Color(0.95, 1.05, 1.5) },
  uShade: { value: new THREE.Color(0.2, 0.18, 0.42) },
  uRimDir: { value: new THREE.Vector3(0.35, 0.45, -0.82).normalize() },
  uRim: { value: new THREE.Color(0.6, 0.9, 1.9) },
  uNeon: { value: 2.2 },
  uLightMap: { value: blank as THREE.Texture },
  uLightArea: { value: new THREE.Vector4(LIGHT_AREA.x, LIGHT_AREA.z, LIGHT_AREA.w, LIGHT_AREA.h) },
  uLampPos: { value: Array.from({ length: LIGHTS }, () => new THREE.Vector4(0, 0, 0, 1)) },
  uLampCol: { value: Array.from({ length: LIGHTS }, () => new THREE.Vector3()) },
  uFog: { value: new THREE.Color(0.05, 0.04, 0.13) },
  /** 霧從多遠開始、多遠全滿 */
  uFogRange: { value: new THREE.Vector2(900, 1700) },
  uLine: { value: 1.15 },
  uLineCol: { value: new THREE.Color(0.012, 0.008, 0.03) },
};

export const LIGHT_GLSL = /* glsl */ `
uniform float uTime;
uniform float uMirror;
uniform vec3 uKeyDir;
uniform vec3 uKey;
uniform vec3 uShade;
uniform vec3 uRimDir;
uniform vec3 uRim;
uniform float uNeon;
uniform sampler2D uLightMap;
uniform vec4 uLightArea;
uniform vec4 uLampPos[${LIGHTS}];
uniform vec3 uLampCol[${LIGHTS}];
uniform vec3 uFog;
uniform vec2 uFogRange;

vec3 neonAt(vec2 xz) {
  vec3 c = texture2D(uLightMap, (xz - uLightArea.xy) / uLightArea.zw).rgb;
  return c * c * uNeon;
}

vec3 lampsAt(vec3 p, vec3 n, float soft) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${LIGHTS}; i++) {
    vec3 to = uLampPos[i].xyz - p;
    float d = length(to);
    float fall = clamp(1.0 - d / uLampPos[i].w, 0.0, 1.0);
    float face = dot(n, to / max(d, 0.001));
    sum += uLampCol[i] * fall * fall * mix(smoothstep(-0.1, 0.12, face), max(face, 0.0), soft);
  }
  return sum;
}

vec3 foggy(vec3 c, float dist) {
  return mix(c, uFog, smoothstep(uFogRange.x, uFogRange.y, dist));
}
`;

const VERT = /* glsl */ `
attribute vec2 aFx;
varying vec3 vN;
varying vec3 vP;
varying vec3 vC;
varying vec2 vFx;
varying vec4 vTint;
varying vec4 vMisc;
#ifdef USE_INSTANCING
attribute vec4 iTint;
attribute vec4 iMisc;
#endif
void main() {
  vec4 p = vec4(position, 1.0);
  vec3 n = normal;
  vTint = vec4(0.0);
  vMisc = vec4(0.0);
#ifdef USE_INSTANCING
  p = instanceMatrix * p;
  n = mat3(instanceMatrix) * n;
  vTint = iTint;
  vMisc = iMisc;
#endif
  vec4 w = modelMatrix * p;
  vN = mat3(modelMatrix) * n;
  vP = w.xyz;
  vC = color;
  vFx = aFx;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const FRAG = /* glsl */ `
${LIGHT_GLSL}
varying vec3 vN;
varying vec3 vP;
varying vec3 vC;
varying vec2 vFx;
varying vec4 vTint;
varying vec4 vMisc;
void main() {
  vec3 V = normalize(cameraPosition - vP);
  vec3 N = normalize(vN);
  vec3 P = vP;
  float ndv = max(dot(N, V), 0.0);
  N.y *= uMirror;
  P.y *= uMirror;

  // 主光分兩階，交界是硬的
  float nl = dot(N, uKeyDir);
  float lit = 0.3 * smoothstep(-0.5, -0.4, nl) + 0.7 * smoothstep(0.1, 0.17, nl);
  vec3 light = mix(uShade, uKey, lit);

  // 霓虹：順著法線往外查地面的光，面向招牌的那一側就會被染色
  float low = 1.0 - 0.55 * smoothstep(30.0, 220.0, P.y);
  light += neonAt(P.xz + N.xz * 52.0) * low * (0.75 + 0.25 * N.y);
  light += lampsAt(P, N, 0.0);

  // 腳邊暗、上半身亮，人才站得住
  float ground = mix(0.55, 1.0, smoothstep(0.0, 17.0, P.y));
  // tint 的 a 是負的：直接當底色用（碎塊）
  vec3 own = vTint.a < 0.0 ? vC * vTint.rgb : vC;
  vec3 base = mix(own, vec3(dot(own, vec3(0.3, 0.59, 0.11))), vMisc.z);
  vec3 c = base * light * ground;

  // 亮面：一小塊硬邊反光
  vec3 H = normalize(uKeyDir + vec3(V.x, V.y * uMirror, V.z));
  c += vFx.y * smoothstep(0.35, 0.55, pow(max(dot(N, H), 0.0), 48.0)) * uKey * 1.1;

  // 邊緣光：從背後打過來，把人跟暗背景分開
  float rim = smoothstep(0.52, 0.7, 1.0 - ndv) * smoothstep(-0.25, 0.45, dot(N, uRimDir));
  c += rim * uRim * (0.12 + base) * ground;

  c += base * vFx.x * (1.0 + vMisc.x);
  c = mix(c, vTint.rgb, max(vTint.a, 0.0));
  gl_FragColor = vec4(foggy(c, distance(cameraPosition, vP)), 1.0);
}
`;

const LINE_VERT = /* glsl */ `
uniform float uLine;
uniform vec3 uLineCol;
attribute vec3 aHull;
varying vec3 vL;
varying float vD;
#ifdef USE_INSTANCING
attribute vec4 iLine;
#endif
void main() {
  vec4 p = vec4(position, 1.0);
  vec3 n = aHull;
  float wide = 1.0;
  vL = uLineCol;
#ifdef USE_INSTANCING
  p = instanceMatrix * p;
  n = mat3(instanceMatrix) * n;
  wide = 1.0 + iLine.a;
  vL = mix(uLineCol, iLine.rgb, step(0.001, iLine.a));
#endif
  vec4 w = modelMatrix * p;
  n = normalize(mat3(modelMatrix) * n);
  vD = distance(cameraPosition, w.xyz);
  // 遠近都差不多粗
  w.xyz += n * uLine * wide * vD / 900.0;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const LINE_FRAG = /* glsl */ `
uniform vec3 uFog;
uniform vec2 uFogRange;
varying vec3 vL;
varying float vD;
void main() {
  gl_FragColor = vec4(mix(vL, uFog, smoothstep(uFogRange.x, uFogRange.y, vD)), 1.0);
}
`;

export const toon = new THREE.ShaderMaterial({
  uniforms: world,
  vertexShader: VERT,
  fragmentShader: FRAG,
  vertexColors: true,
});

export const outline = new THREE.ShaderMaterial({
  uniforms: world,
  vertexShader: LINE_VERT,
  fragmentShader: LINE_FRAG,
  side: THREE.BackSide,
});

/** 不會動的東西：本體加外框 */
export function solidMesh(geo: THREE.BufferGeometry, opts: { line?: boolean; caster?: boolean; mirror?: boolean } = {}): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Mesh(geo, toon);
  if (opts.mirror !== false) body.layers.enable(LAYER.mirror);
  if (opts.caster) body.layers.enable(LAYER.caster);
  group.add(body);
  if (opts.line !== false) group.add(new THREE.Mesh(geo, outline));
  return group;
}
