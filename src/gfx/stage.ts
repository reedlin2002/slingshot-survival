import * as THREE from 'three';
import { CONFIG } from '../config.ts';
import { groundMesh, groundUniforms } from './ground.ts';
import { noiseTexture, paintRoad, paintWet, texture } from './paint.ts';
import { Post } from './post.ts';
import { skyMesh } from './sky.ts';
import { buildStreet, type Street } from './street.ts';
import { themeOf, type Theme } from './theme.ts';
import { LAYER, LIGHTS, SHADOW_AREA, world } from './toon.ts';

/** 一盞會動的燈：爆炸、招式。life 用完就熄。 */
interface Lamp {
  x: number;
  y: number;
  z: number;
  r: number;
  color: THREE.Color;
  power: number;
  life: number;
  max: number;
}

/** 蓋好的一條街，還沒放上場 */
interface Built {
  room: number;
  street: Street;
  road: THREE.Texture;
  wet: THREE.Texture;
  light: THREE.Texture;
}

function build(room: number, seed: number): Built {
  const t = themeOf(room);
  const { street, light } = buildStreet(t, CONFIG.rooms[room - 1]!.obstacles, seed);
  return {
    room,
    street,
    road: texture(paintRoad(t, seed), { aniso: 8 }),
    wet: texture(paintWet(seed), { srgb: false }),
    light: texture(light, { srgb: false }),
  };
}

/** 拆掉一條街，把顯示卡的記憶體還回去 */
function tearDown(b: Built | null): void {
  if (!b) return;
  b.street.dispose();
  for (const t of [b.road, b.wet, b.light]) t.dispose();
}

/** 影子：把所有會擋光的東西沿著光的方向壓扁，從正上方畫成一張圖。R = 主光、G = 門口的光 */
function shadowMaterial(door: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...world },
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendEquation: THREE.MaxEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    vertexShader: /* glsl */ `
      uniform vec3 uKeyDir;
      void main() {
        vec4 p = vec4(position, 1.0);
        #ifdef USE_INSTANCING
        p = instanceMatrix * p;
        #endif
        vec3 w = (modelMatrix * p).xyz;
        ${door
          ? 'vec3 lamp = vec3(180.0, 150.0, -60.0); vec2 xz = lamp.xz + (w.xz - lamp.xz) * lamp.y / max(12.0, lamp.y - w.y);'
          : 'vec2 xz = w.xz - uKeyDir.xz * (w.y / uKeyDir.y);'}
        vec2 uv = (xz - vec2(${SHADOW_AREA.x.toFixed(1)}, ${SHADOW_AREA.z.toFixed(1)})) / vec2(${SHADOW_AREA.w.toFixed(1)}, ${SHADOW_AREA.h.toFixed(1)});
        gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
      }`,
    fragmentShader: `void main() { gl_FragColor = vec4(${door ? '0.0, 1.0' : '1.0, 0.0'}, 0.0, 1.0); }`,
  });
}

const FOV = 26;
const PITCH = (57 * Math.PI) / 180;

/** 過場鏡頭：標題和結算用 */
export interface Cine {
  eye: [number, number, number];
  at: [number, number, number];
  fov: number;
}

/** 畫面的舞台：場景、鏡頭、燈光和每一幀的繪製順序 */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  /** 所有東西都放這裡面：畫倒影時整個上下翻過來 */
  readonly root = new THREE.Group();
  readonly camera = new THREE.PerspectiveCamera(FOV, 0.5, 60, 4200);
  readonly post = new Post();
  theme: Theme = themeOf(1);

  /** 門開多少 0–1 */
  door = 0;

  private readonly ground = groundMesh();
  private readonly main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  private readonly mirror = new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.HalfFloatType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
  });
  private readonly shadow = new THREE.WebGLRenderTarget(640, 960, { depthBuffer: false });
  private readonly shadowKey = shadowMaterial(false);
  private readonly shadowDoor = shadowMaterial(true);
  private readonly lamps: Lamp[] = [];
  private now: Built | null = null;
  private next: Built | null = null;

  private width = 1;
  private height = 1;
  private ratio = 1;
  private readonly base = new THREE.Vector3();
  private shift = 0;
  private readonly sign = new THREE.Color();
  /** 震動的能量，會自己衰減 */
  private trauma = 0;
  private punch = 0;
  private zoom = 0;
  private readonly look = new THREE.Vector2();
  private readonly lookTo = new THREE.Vector2();
  private zoomTo = 0;
  private cine: Cine | null = null;
  /** 0 = 戰鬥視角、1 = 過場鏡頭 */
  private cineMix = 0;
  private cineTo = 0;
  shaking = true;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.autoClear = false;
    this.root.add(skyMesh());
    this.scene.add(this.root, this.ground);
    groundUniforms.uNoise.value = noiseTexture();
    groundUniforms.uReflect.value = this.mirror.texture;
    groundUniforms.uShadow.value = this.shadow.texture;
  }

  /** 先把下一條街蓋好、貼圖傳到顯示卡，換過去的時候才不會卡一下 */
  prepare(room: number, seed: number): void {
    if (this.next?.room === room) return;
    tearDown(this.next);
    this.next = build(room, seed);
    for (const t of [this.next.road, this.next.wet, this.next.light, this.next.street.signs]) this.renderer.initTexture(t);
  }

  /** 換一條街 */
  setRoom(room: number, seed: number): void {
    const t = themeOf(room);
    this.theme = t;
    if (this.now) this.root.remove(this.now.street.group);
    tearDown(this.now);
    if (this.next?.room !== room) {
      tearDown(this.next);
      this.next = build(room, seed);
    }
    this.now = this.next;
    this.next = null;
    this.root.add(this.now.street.group);
    groundUniforms.uRoad.value = this.now.road;
    groundUniforms.uWet.value = this.now.wet;
    world.uLightMap.value = this.now.light;
    world.uKey.value.setRGB(...t.key);
    world.uShade.value.setRGB(...t.shade);
    world.uRim.value.setRGB(...t.rim);
    world.uFog.value.setRGB(...t.fog);
    this.post.setTheme(t);
  }

  resize(w: number, h: number, ratio: number, insets: { top: number; bottom: number }): void {
    this.width = w;
    this.height = h;
    this.ratio = ratio;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    const pw = Math.round(w * ratio);
    const ph = Math.round(h * ratio);
    // 像素夠密的時候鋸齒本來就不明顯，抗鋸齒少做一半
    const samples = ratio > 1.5 ? 2 : 4;
    if (this.main.samples !== samples) {
      this.main.samples = samples;
      this.main.dispose();
    }
    this.main.setSize(pw, ph);
    this.mirror.setSize(pw >> 1, ph >> 1);
    this.post.resize(pw, ph);
    groundUniforms.uView.value.set(pw, ph);
    this.fit(insets);
  }

  /** 找一個剛好裝得下整個場地的鏡頭距離：近的那邊貼齊畫面寬，上面留給街景，下面留給介面 */
  private fit(insets: { top: number; bottom: number }): void {
    const cam = this.camera;
    cam.fov = FOV;
    cam.aspect = this.width / this.height;
    const { w, h } = CONFIG.field;
    const near = 1 - (2 * insets.bottom) / this.height;
    const roof = 1 - (2 * insets.top) / this.height;
    const p = new THREE.Vector3();
    const place = (dist: number) => {
      this.base.set(w / 2, Math.sin(PITCH) * dist, h / 2 + Math.cos(PITCH) * dist);
      cam.position.copy(this.base);
      cam.lookAt(w / 2, 0, h / 2);
      cam.updateMatrixWorld();
      cam.updateProjectionMatrix();
    };
    let lo = 500;
    let hi = 4000;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      place(mid);
      const x = p.set(w + 9, 0, h + 6).project(cam).x;
      const bottom = p.y;
      const top = p.set(w / 2, 0, 0).project(cam).y;
      // 上緣再往上至少留門的高度
      const fits = x <= 0.995 && top - bottom + 0.3 <= near + roof;
      if (fits) hi = mid;
      else lo = mid;
    }
    place(hi);
    const bottom = p.set(w / 2, 0, h + 6).project(cam).y;
    this.shift = -near - bottom;
    const dist = this.base.distanceTo(p.set(w / 2, 0, h / 2));
    world.uFogRange.value.set(dist * 1.16, dist * 1.62);
    world.uLine.value = 0.95 * (900 / dist);
  }

  /** 鏡頭慢慢靠向某個地方；zoom 0 = 平常、1 = 拉近 */
  focus(x: number, z: number, zoom: number): void {
    this.lookTo.set((x - CONFIG.field.w / 2) * zoom * 0.5, (z - CONFIG.field.h / 2) * zoom * 0.42);
    this.zoomTo = zoom;
  }

  /** 切到過場鏡頭；null = 回到戰鬥視角。cut = 直接跳過去，不滑動 */
  film(shot: Cine | null, cut = false): void {
    if (shot) this.cine = shot;
    this.cineTo = shot ? 1 : 0;
    if (cut) this.cineMix = this.cineTo;
  }

  shake(power: number): void {
    if (this.shaking) this.trauma = Math.min(1, this.trauma + power);
  }

  /** 重擊：鏡頭往前頂一下，加上色差 */
  thump(power: number): void {
    this.punch = Math.max(this.punch, power);
    this.post.uniforms.uPunch.value = Math.max(this.post.uniforms.uPunch.value, power);
  }

  flash(color: THREE.Color, a: number): void {
    this.post.uniforms.uFlash.value.set(color.r, color.g, color.b, Math.max(a, this.post.uniforms.uFlash.value.w));
  }

  lamp(x: number, y: number, z: number, r: number, color: THREE.Color, power: number, ms: number): void {
    const l = { x, y, z, r, color, power, life: ms, max: ms };
    if (this.lamps.length < LIGHTS - 2) this.lamps.push(l);
    else {
      // 滿了就換掉最弱的那盞
      let weak = 0;
      this.lamps.forEach((v, i) => {
        if (v.power * (v.life / v.max) < this.lamps[weak]!.power * (this.lamps[weak]!.life / this.lamps[weak]!.max)) weak = i;
      });
      this.lamps[weak] = l;
    }
  }

  /** 角色身上的光，每一幀更新 */
  aura(slot: 0 | 1, x: number, y: number, z: number, r: number, color: THREE.Color, power: number): void {
    const i = LIGHTS - 2 + slot;
    world.uLampPos.value[i]!.set(x, y, z, r);
    world.uLampCol.value[i]!.set(color.r * power, color.g * power, color.b * power);
  }

  /**
   * 角色往後仰多少（弧度）。鏡頭在斜上方，越靠近畫面下緣越像從頭頂看，
   * 讓他們仰頭補回來，臉和身體才看得到。
   */
  lean(z: number): number {
    const down = Math.atan2(this.base.y, this.base.z - z);
    return Math.max(0, down - 0.62) * (1 - this.cineMix);
  }

  /** 場地座標（y 是高度）→ 畫面上的 CSS px */
  toScreen(x: number, y: number, z: number): { x: number; y: number } {
    const p = new THREE.Vector3(x, y, z).project(this.camera);
    return { x: ((p.x + 1) / 2) * this.width, y: ((1 - p.y) / 2) * this.height };
  }

  /** 畫面上的一點，對到地面的哪裡 */
  toGround(px: number, py: number): { x: number; y: number } {
    const p = new THREE.Vector3((px / this.width) * 2 - 1, 1 - (py / this.height) * 2, 0.5).unproject(this.camera);
    const o = this.camera.position;
    const t = o.y / (o.y - p.y);
    return { x: o.x + (p.x - o.x) * t, y: o.z + (p.z - o.z) * t };
  }

  update(ms: number, time: number): void {
    world.uTime.value = time;
    this.post.uniforms.uTime.value = time % 61;
    for (let i = this.lamps.length - 1; i >= 0; i--) {
      this.lamps[i]!.life -= ms;
      if (this.lamps[i]!.life <= 0) this.lamps.splice(i, 1);
    }
    for (let i = 0; i < LIGHTS - 2; i++) {
      const l = this.lamps[i];
      const k = l ? l.power * (l.life / l.max) ** 1.5 : 0;
      world.uLampCol.value[i]!.set(l ? l.color.r * k : 0, l ? l.color.g * k : 0, l ? l.color.b * k : 0);
      if (l) world.uLampPos.value[i]!.set(l.x, l.y, l.z, l.r);
    }
    const ease = (rate: number) => 1 - Math.exp((-ms / 1000) * rate);
    this.trauma = Math.max(0, this.trauma - ms / 620);
    this.punch *= 1 - ease(9);
    this.post.uniforms.uPunch.value *= 1 - ease(8);
    this.post.uniforms.uFlash.value.w *= 1 - ease(11);
    this.look.lerp(this.lookTo, ease(6));
    this.zoom += (this.zoomTo - this.zoom) * ease(6);
    groundUniforms.uDoor.value += (this.door - groundUniforms.uDoor.value) * ease(3.4);
    const open = groundUniforms.uDoor.value;
    this.now?.street.setDoor(open);
    // 招牌：關著是紅的，開了變暖黃
    this.now?.street.setSafe(this.sign.setRGB(1, 0.2 + 0.5 * open, 0.25 - 0.07 * open));
    const slide = ms / 1100;
    this.cineMix += Math.max(-slide, Math.min(slide, this.cineTo - this.cineMix));
    this.aim(time);
  }

  private aim(time: number): void {
    const cam = this.camera;
    const s = this.trauma * this.trauma;
    const wave = (f: number, o: number) => Math.sin(time * f + o) * 0.6 + Math.sin(time * f * 2.3 + o * 3) * 0.4;
    const cx = CONFIG.field.w / 2;
    const cz = CONFIG.field.h / 2;
    const near = 1 - this.zoom * 0.2 - this.punch * 0.035;
    cam.position.set(
      cx + (this.base.x - cx) * near + this.look.x + wave(47, 1) * s * 15,
      this.base.y * near + wave(53, 2) * s * 11,
      cz + (this.base.z - cz) * near + this.look.y + wave(43, 5) * s * 15,
    );
    const at = new THREE.Vector3(cx + this.look.x + wave(51, 3) * s * 9, 0, cz + this.look.y + wave(39, 4) * s * 9);
    const m = this.cineMix * this.cineMix * (3 - 2 * this.cineMix);
    if (this.cine && m > 0) {
      // 過場時鏡頭微微飄，像手持
      const eye = new THREE.Vector3(...this.cine.eye).add(new THREE.Vector3(Math.sin(time * 0.31) * 9, Math.sin(time * 0.43) * 3, 0));
      cam.position.lerp(eye, m);
      at.lerp(new THREE.Vector3(...this.cine.at), m);
    }
    cam.fov = FOV + ((this.cine?.fov ?? FOV) - FOV) * m;
    cam.lookAt(at);
    cam.rotateZ(wave(37, 7) * s * 0.024);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    // 移軸：整個畫面往上推，透視不變
    cam.projectionMatrix.elements[9]! -= this.shift * (1 - this.zoom * 0.5) * (1 - m);
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  }

  render(): void {
    const r = this.renderer;
    const cam = this.camera;
    this.root.updateMatrixWorld(true);

    // 1. 影子
    cam.layers.set(LAYER.caster);
    r.setRenderTarget(this.shadow);
    r.setClearColor(0x000000, 1);
    r.clear();
    this.scene.overrideMaterial = this.shadowKey;
    r.render(this.scene, cam);
    if (groundUniforms.uDoor.value > 0.02) {
      this.scene.overrideMaterial = this.shadowDoor;
      r.render(this.scene, cam);
    }
    this.scene.overrideMaterial = null;

    // 2. 倒影：整個世界上下翻過來再拍一次
    cam.layers.set(LAYER.mirror);
    world.uMirror.value = -1;
    this.root.scale.y = -1;
    this.root.updateMatrixWorld(true);
    r.setRenderTarget(this.mirror);
    const f = this.theme.fog;
    r.setClearColor(new THREE.Color(f[0] * 1.5, f[1] * 1.5, f[2] * 1.5), 1);
    r.clear();
    r.render(this.scene, cam);
    this.root.scale.y = 1;
    this.root.updateMatrixWorld(true);
    world.uMirror.value = 1;

    // 3. 主畫面
    cam.layers.set(LAYER.main);
    r.setRenderTarget(this.main);
    r.setClearColor(new THREE.Color(...f), 1);
    r.clear();
    r.render(this.scene, cam);

    // 4. 後製
    this.post.render(r, this.main.texture, this.main.width, this.main.height);
  }

  get pixelRatio(): number {
    return this.ratio;
  }
}
