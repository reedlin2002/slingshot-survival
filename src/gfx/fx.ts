import * as THREE from 'three';
import { Kit } from './kit.ts';
import { plainLook, restPose, RigPool, type RigDef } from './rig.ts';
import { CELL, SpriteBatch, tone, type Mode } from './sprites.ts';
import type { Stage } from './stage.ts';
import { LAYER, world } from './toon.ts';

interface Bit {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  drag: number;
  life: number;
  max: number;
  from: number;
  to: number;
  /** 寬是高的幾倍 */
  aspect: number;
  /** 固定的長度，0 = 照 aspect 算 */
  len: number;
  rot: number;
  spin: number;
  cell: number;
  mode: Mode;
  color: THREE.Color;
  a: number;
  add: number;
  boost: number;
  lift: number;
  /** 圓環一開始多寬，越擴散越細；0 = 不是圓環 */
  wide: number;
  /** 方向跟著速度走 */
  follow: boolean;
}

interface Chunk {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  size: number;
  life: number;
  max: number;
  color: THREE.Color;
}

interface Splat {
  x: number;
  z: number;
  size: number;
  rot: number;
  cell: number;
  color: THREE.Color;
  a: number;
  age: number;
}

const TAU = Math.PI * 2;
/** 特效專用的亂數，不影響規則 */
const rnd = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

const WHITE = new THREE.Color(1, 1, 1);

/** 全部的打擊特效：火花、星芒、衝擊波、碎塊、噴漿、數字、閃電、拖尾、雨 */
export class Fx {
  /** 貼地的（在人腳下）、空中的、最上層的數字和標記 */
  readonly floor = new SpriteBatch(420, { order: 1 });
  readonly air = new SpriteBatch(1500, { order: 20, mirror: true });
  readonly top = new SpriteBatch(700, { order: 30, depth: false });
  private readonly bits: Bit[] = [];
  private readonly chunks: Chunk[] = [];
  private readonly splats: Splat[] = [];
  private readonly rocks: RigPool;
  private readonly trail = new Trail();
  private readonly rain = rainMesh();

  constructor(private readonly stage: Stage) {
    const def: RigDef = { body: { geo: new Kit().box(5, 4, 4.4, { c: 0xffffff, gloss: 0.8 }, {}, 0.3, 1).build(), pivot: [0, 0, 0] } };
    this.rocks = new RigPool(def, 150);
    stage.root.add(this.floor.mesh, this.air.mesh, this.top.mesh, this.rocks.group, this.trail.mesh);
    stage.scene.add(this.rain);
  }

  clear(): void {
    this.bits.length = 0;
    this.chunks.length = 0;
    this.splats.length = 0;
    this.trail.clear();
  }

  private bit(b: Partial<Bit> & { x: number; y: number; z: number; max: number; from: number; cell: number }): void {
    if (this.bits.length > 1100) this.bits.shift();
    this.bits.push({
      vx: 0, vy: 0, vz: 0, gravity: 0, drag: 0, life: b.max, to: b.from, aspect: 1, len: 0, rot: 0, spin: 0,
      mode: 0, color: WHITE, a: 1, add: 1, boost: 1, lift: 0, wide: 0, follow: false, ...b,
    });
  }

  /** 火花往外噴；dir 有給就集中往那個方向 */
  sparks(x: number, y: number, z: number, n: number, color: string, speed: number, dir?: number, spread = 0.7): void {
    for (let i = 0; i < n; i++) {
      const a = dir === undefined ? rnd(0, TAU) : dir + rnd(-spread, spread);
      const v = speed * rnd(0.35, 1);
      this.bit({
        x, y, z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: rnd(-40, 190), gravity: 420, drag: 2.6,
        max: rnd(180, 420), from: rnd(4, 8), to: 0.5, aspect: rnd(3, 6), cell: CELL.streak, mode: 2, follow: true,
        color: tone(color), boost: 2.6,
      });
    }
  }

  /** 漫畫式的撞擊星芒 */
  star(x: number, y: number, z: number, size: number, color: string): void {
    const rot = rnd(0, TAU);
    this.bit({ x, y, z, max: 150, from: size * 0.7, to: size * 1.25, cell: CELL.burst, rot, color: tone(color), add: 0, boost: 1.2, lift: 26 });
    this.bit({ x, y, z, max: 120, from: size * 0.45, to: size * 0.7, cell: CELL.burst, rot: rot + 0.3, color: WHITE, add: 0, boost: 1.3, lift: 28 });
    this.bit({ x, y, z, max: 190, from: size * 2.2, to: size * 0.4, cell: CELL.star, rot: rnd(-0.3, 0.3), color: tone(color), boost: 1.7, lift: 30 });
  }

  /** 貼地往外擴的圓環 */
  ring(x: number, z: number, from: number, to: number, color: string, ms: number, boost = 2, cell: number = CELL.band, y = 1.2): void {
    const wide = cell === CELL.band ? Math.min(15, 4 + to * 0.1) : 0;
    this.bit({ x, y, z, max: ms, from: from * 2, to: to * 2, cell, mode: 1, color: tone(color), boost, wide });
  }

  /** 光暈。往鏡頭拉近一點，下半圈才不會插進地裡被切掉 */
  glow(x: number, y: number, z: number, size: number, color: string, ms: number, boost = 1.6): void {
    this.bit({ x, y, z, max: ms, from: size, to: size * 0.4, cell: CELL.glow, color: tone(color), boost, lift: Math.min(58, 12 + size * 0.4) });
  }

  puffs(x: number, z: number, n: number, color: string, size: number, speed: number, dir?: number): void {
    for (let i = 0; i < n; i++) {
      const a = dir === undefined ? (i / n) * TAU + rnd(-0.3, 0.3) : dir + rnd(-0.6, 0.6);
      const v = speed * rnd(0.5, 1);
      this.bit({
        x: x + Math.cos(a) * 5, y: rnd(3, 9), z: z + Math.sin(a) * 5, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: rnd(8, 34), drag: 4,
        max: rnd(260, 520), from: size * rnd(0.6, 1), to: size * rnd(1.2, 1.7), cell: Math.random() < 0.5 ? CELL.puff : CELL.puff2,
        rot: rnd(0, TAU), spin: rnd(-2, 2), color: tone(color), a: 0.5, add: 0.25,
      });
    }
  }

  /** 立體碎塊，會彈會滾 */
  debris(x: number, y: number, z: number, n: number, color: string, speed: number, dir?: number): void {
    for (let i = 0; i < n; i++) {
      if (this.chunks.length >= 150) this.chunks.shift();
      const a = dir === undefined ? rnd(0, TAU) : dir + rnd(-0.9, 0.9);
      const v = speed * rnd(0.3, 1);
      const max = rnd(520, 1000);
      this.chunks.push({
        x, y, z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: rnd(90, 290), rx: rnd(0, 6), ry: rnd(0, 6),
        size: rnd(0.55, 1.5), life: max, max, color: tone(color),
      });
    }
  }

  /** 噴得到處都是的黏液，會留在地上 */
  goo(x: number, z: number, color: string, size: number): void {
    if (this.splats.length > 80) this.splats.shift();
    this.splats.push({ x, z, size: size * rnd(0.85, 1.2), rot: rnd(0, TAU), cell: CELL.goo + Math.floor(rnd(0, 4)), color: tone(color), a: 0.8, age: 0 });
    for (let i = 0; i < 7; i++) {
      const a = rnd(0, TAU);
      const v = rnd(60, 190);
      this.bit({
        x, y: 14, z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: rnd(60, 220), gravity: 620, max: rnd(260, 460),
        from: rnd(5, 11), to: 2, cell: CELL.dot, color: tone(color), add: 0, boost: 1.25,
      });
    }
  }

  scorch(x: number, z: number, size: number): void {
    if (this.splats.length > 80) this.splats.shift();
    this.splats.push({ x, z, size, rot: rnd(0, TAU), cell: CELL.scorch, color: tone('#070410'), a: 0.85, age: 0 });
  }

  /** 傷害、回血的數字，跳起來再落下 */
  number(x: number, y: number, z: number, value: number, color: string, size: number, sign: '' | '+' | '-' = ''): void {
    const text = sign + String(Math.max(1, Math.round(value)));
    const drift = rnd(-16, 16);
    const w = size * 0.62;
    [...text].forEach((ch, i) => {
      const cell = ch === '+' ? CELL.add : ch === '-' ? CELL.minus : CELL.digit + Number(ch);
      this.bit({
        x: x + (i - (text.length - 1) / 2) * w, y, z, vx: drift, vy: 116, gravity: 230, max: 620,
        from: size, to: size, cell, color: tone(color), add: 0, boost: 1.25, lift: 60, spin: 0,
      });
    });
  }

  /** 符號往上飄：骷髏、鎖鏈、星星、愛心 */
  icon(x: number, y: number, z: number, cell: number, color: string, size: number, ms = 700): void {
    this.bit({ x, y, z, vy: 62, drag: 1.6, max: ms, from: size, to: size * 0.92, cell, color: tone(color), add: 0, boost: 1.4, lift: 60 });
  }

  /** 折來折去的閃電，兩端固定 */
  bolt(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: string, width = 7): void {
    const n = Math.max(3, Math.round(Math.hypot(x1 - x0, z1 - z0) / 22));
    for (let layer = 0; layer < 2; layer++) {
      let px = x0;
      let pz = z0;
      let py = y0;
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        const j = i === n ? 0 : 11;
        const x = x0 + (x1 - x0) * t + rnd(-j, j);
        const z = z0 + (z1 - z0) * t + rnd(-j, j);
        const y = y0 + (y1 - y0) * t + rnd(-j, j) * 0.5;
        const len = Math.hypot(x - px, z - pz) + 5;
        this.bit({
          x: (x + px) / 2, y: (y + py) / 2, z: (z + pz) / 2, max: 110 + layer * 90, from: layer ? width : width * 2.2, to: 0.6, aspect: len / (layer ? width : width * 2.2),
          rot: Math.atan2(z - pz, x - px), cell: CELL.solid, mode: 2, color: layer ? WHITE : tone(color), boost: 2.6, a: layer ? 1 : 0.5,
        });
        px = x;
        py = y;
        pz = z;
      }
    }
    this.glow(x1, y1, z1, 44, color, 200, 2);
  }

  /** 咬痕 */
  bitmark(x: number, y: number, z: number): void {
    this.bit({ x, y, z, max: 240, from: 30, to: 44, cell: CELL.claw, rot: rnd(-0.6, 0.6), color: tone('#ff3048'), add: 0.3, boost: 2, lift: 34 });
  }

  /** 貼地的一道光，工人的十字衝擊用 */
  beam(x: number, z: number, dir: number, len: number, width: number, color: string): void {
    this.bit({ x, y: 1.6, z, max: 380, from: width, to: width * 0.3, aspect: 1, rot: -dir, cell: CELL.solid, mode: 1, color: tone(color), boost: 1.1, a: 0.7, len });
    this.bit({ x, y: 1.8, z, max: 260, from: width * 0.42, to: 1, aspect: 1, rot: -dir, cell: CELL.solid, mode: 1, color: tone('#fff6d8'), boost: 1.5, len });
  }

  blast(x: number, z: number, r: number, color: string): void {
    this.bit({ x, y: 20, z, max: 200, from: r * 1.2, to: r * 2.2, cell: CELL.burst, rot: rnd(0, 6), color: tone(color), add: 0, boost: 1.25, lift: 40 });
    this.bit({ x, y: 20, z, max: 150, from: r * 0.8, to: r * 1.4, cell: CELL.burst, rot: rnd(0, 6), color: tone('#fff0b8'), add: 0, boost: 1.5, lift: 44 });
    this.ring(x, z, r * 0.4, r * 1.5, color, 300, 0.5, CELL.glow);
    this.ring(x, z, r * 0.3, r * 1.04, color, 420, 2.4);
    this.puffs(x, z, 13, '#5a4668', r * 0.6, r * 2.1);
    this.puffs(x, z, 6, color, r * 0.42, r * 1.2);
    this.sparks(x, 18, z, 24, color, r * 6);
    this.debris(x, 12, z, 11, '#4a4260', r * 2.8);
    this.scorch(x, z, r * 1.35);
    this.stage.lamp(x, 46, z, r * 3.2, tone(color), 2.6, 420);
  }

  /** 拖尾：每一幀記一個位置 */
  follow(x: number, y: number, z: number, color: string, width: number, hot: number): void {
    this.trail.add(x, y, z, width);
    this.trail.paint(tone(color), hot);
  }

  update(ms: number): void {
    const dt = ms / 1000;
    for (let i = this.splats.length - 1; i >= 0; i--) {
      const s = this.splats[i]!;
      s.age += ms;
      const fade = 1 - Math.max(0, s.age - 9000) / 6000;
      if (fade <= 0) {
        this.splats.splice(i, 1);
        continue;
      }
      const grow = Math.min(1, 0.45 + s.age / 130);
      this.floor.push({ x: s.x, y: 0.5, z: s.z, w: s.size * grow, h: s.size * grow, rot: s.rot, cell: s.cell, mode: 1, color: s.color, a: s.a * fade });
    }
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i]!;
      b.life -= ms;
      if (b.life <= 0) {
        this.bits.splice(i, 1);
        continue;
      }
      const slow = Math.exp(-b.drag * dt);
      b.vx *= slow;
      b.vz *= slow;
      b.vy = b.vy * slow - b.gravity * dt;
      b.x += b.vx * dt;
      b.y = Math.max(0.6, b.y + b.vy * dt);
      b.z += b.vz * dt;
      b.rot += b.spin * dt;
      const t = 1 - b.life / b.max;
      const ease = 1 - (1 - t) * (1 - t);
      const size = b.from + (b.to - b.from) * ease;
      const isText = b.cell >= CELL.digit && b.cell <= CELL.minus;
      // 數字一開始彈大一下
      const pop = isText ? 1 + 0.7 * Math.max(0, 1 - t * 7) : 1;
      const batch = b.lift >= 60 ? this.top : b.mode === 1 ? this.floor : this.air;
      batch.push({
        x: b.x, y: b.y, z: b.z, w: b.len || size * b.aspect * pop, h: size * pop,
        rot: b.follow ? Math.atan2(b.vz, b.vx) : b.rot, cell: b.cell, mode: b.mode, color: b.color,
        a: b.a * (isText ? Math.min(1, (1 - t) * 3.4) : b.wide ? 1 - t : 1 - t * t), add: b.add, boost: b.boost, lift: b.lift,
        arc: b.wide ? 1 + (b.wide * (1 - ease)) / (size / 2) + 0.012 : 1,
      });
    }
    this.rocks.begin();
    const look = plainLook();
    const pose = restPose(this.rocks.def);
    const m = new THREE.Matrix4();
    for (let i = this.chunks.length - 1; i >= 0; i--) {
      const c = this.chunks[i]!;
      c.life -= ms;
      if (c.life <= 0) {
        this.chunks.splice(i, 1);
        continue;
      }
      c.vy -= 760 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.z += c.vz * dt;
      if (c.y < 2 && c.vy < 0) {
        c.y = 2;
        c.vy *= -0.42;
        c.vx *= 0.6;
        c.vz *= 0.6;
      }
      c.rx += dt * 11;
      c.ry += dt * 8;
      const k = c.size * Math.min(1, (c.life / c.max) * 3);
      look.tint = [c.color.r, c.color.g, c.color.b, -1];
      m.makeRotationFromEuler(new THREE.Euler(c.rx, c.ry, 0)).scale(new THREE.Vector3(k, k, k)).setPosition(c.x, c.y, c.z);
      this.rocks.add(m, pose, look);
    }
    this.rocks.end();
    this.trail.update(ms);
    this.floor.flush();
    this.air.flush();
    this.top.flush();
  }
}

const TRAIL = 46;

/** 飛行的光帶：越舊越細越淡 */
class Trail {
  readonly mesh: THREE.Mesh;
  private readonly points: { x: number; y: number; z: number; w: number; age: number }[] = [];
  private readonly pos = new Float32Array(TRAIL * 2 * 3);
  private readonly side = new Float32Array(TRAIL * 2 * 2);
  private readonly geo = new THREE.BufferGeometry();
  private readonly uniforms = { uColor: { value: new THREE.Color() }, uHot: { value: 0 }, uTime: world.uTime };

  constructor() {
    const index: number[] = [];
    for (let i = 0; i < TRAIL - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    this.geo.setIndex(index);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('aSide', new THREE.BufferAttribute(this.side, 2));
    this.mesh = new THREE.Mesh(
      this.geo,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        vertexShader: `attribute vec2 aSide; varying vec2 vS; void main() { vS = aSide; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform vec3 uColor; uniform float uHot; varying vec2 vS;
          void main() {
            float edge = 1.0 - abs(vS.x);
            float core = smoothstep(0.5, 0.92, edge);
            float a = vS.y * vS.y;
            vec3 c = mix(uColor * 1.5, vec3(1.0, 0.96, 0.9) * (1.6 + uHot * 2.0), core * (0.5 + 0.5 * vS.y));
            gl_FragColor = vec4(c * a * smoothstep(0.0, 0.4, edge), 1.0);
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 15;
    this.mesh.layers.enable(LAYER.mirror);
  }

  clear(): void {
    this.points.length = 0;
  }

  paint(c: THREE.Color, hot: number): void {
    this.uniforms.uColor.value.copy(c);
    this.uniforms.uHot.value = hot;
  }

  add(x: number, y: number, z: number, w: number): void {
    const last = this.points[this.points.length - 1];
    if (last && Math.hypot(last.x - x, last.z - z) < 3) return;
    this.points.push({ x, y, z, w, age: 0 });
    if (this.points.length > TRAIL) this.points.shift();
  }

  update(ms: number): void {
    const life = 300;
    for (const p of this.points) p.age += ms;
    while (this.points.length && this.points[0]!.age > life) this.points.shift();
    const n = this.points.length;
    for (let i = 0; i < n; i++) {
      const p = this.points[i]!;
      const a = this.points[Math.max(0, i - 1)]!;
      const b = this.points[Math.min(n - 1, i + 1)]!;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = Math.hypot(dx, dz) || 1;
      const k = 1 - p.age / life;
      const w = p.w * k;
      this.pos.set([p.x - (dz / d) * w, p.y, p.z + (dx / d) * w, p.x + (dz / d) * w, p.y, p.z - (dx / d) * w], i * 6);
      this.side.set([-1, k, 1, k], i * 4);
    }
    this.geo.setDrawRange(0, Math.max(0, n - 1) * 6);
    this.geo.attributes.position!.needsUpdate = true;
    this.geo.attributes.aSide!.needsUpdate = true;
  }
}

/** 雨絲：全部在 shader 裡動 */
function rainMesh(): THREE.Mesh {
  const n = 230;
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 1, 0, 0.5, 1, 0, 0.5, 0, 0, -0.5, 0, 0], 3));
  g.setIndex([0, 2, 1, 0, 3, 2]);
  const seed = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) seed.set([Math.random(), Math.random(), Math.random(), rnd(0.6, 1)], i * 4);
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
  g.instanceCount = n;
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      uniforms: { uTime: world.uTime, uRim: world.uRim },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 aSeed; uniform float uTime; varying float vA;
        void main() {
          float fall = fract(aSeed.y + uTime * (1.5 + aSeed.w));
          vec3 p = vec3(-60.0 + aSeed.x * 480.0, 330.0 * (1.0 - fall), -60.0 + aSeed.z * 700.0);
          p.x += position.x * 1.1 + position.y * 5.0;
          p.y += position.y * 44.0 * aSeed.w;
          vA = position.y * smoothstep(0.0, 0.12, fall);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `uniform vec3 uRim; varying float vA; void main() { gl_FragColor = vec4((vec3(0.35, 0.4, 0.6) + uRim * 0.12) * vA * 0.26, 1.0); }`,
    }),
  );
  m.frustumCulled = false;
  m.renderOrder = 25;
  return m;
}
