import * as THREE from 'three';
import type { Obstacle } from '../config.ts';
import { Kit, type Paint, type V3 } from './kit.ts';
import { dice, paintLight, paintSigns, SIGNS, tallTile, texture, TILE, type Dice, type Glow, type Tile } from './paint.ts';
import type { Theme } from './theme.ts';
import { LAYER, solidMesh, world } from './toon.ts';

const CONCRETE: Paint = { c: 0x8d8bb0 };
const DARK: Paint = { c: 0x231d3c };
const METAL: Paint = { c: 0x7d84a6, gloss: 0.7 };
const BLACK: Paint = { c: 0x120c1e, gloss: 0.4 };

/** 貼圖的平面，會發光。亂數 seed 讓每塊招牌各自閃爍。 */
class Panels {
  private readonly pos: number[] = [];
  private readonly uv: number[] = [];
  private readonly glow: number[] = [];
  private readonly index: number[] = [];

  /** 中心點、寬高、繞 Y 軸轉幾度、亮度、閃爍程度（0 = 不閃） */
  add(t: Tile, at: V3, w: number, h: number, yaw = 0, bright = 1, flicker = 0): this {
    const n = this.pos.length / 3;
    const cx = Math.cos(yaw);
    const sx = Math.sin(yaw);
    for (const [px, py] of [[-0.5, 0.5], [0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]] as const) {
      this.pos.push(at[0] + px * w * cx, at[1] + py * h, at[2] - px * w * sx);
      this.uv.push((t.x + (px + 0.5) * t.w) / SIGNS.w, (t.y + (0.5 - py) * t.h) / SIGNS.h);
      this.glow.push(bright, flicker, n * 0.37);
    }
    this.index.push(n, n + 2, n + 1, n, n + 3, n + 2);
    return this;
  }

  build(map: THREE.Texture): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.glow, 3));
    g.setIndex(this.index);
    const m = new THREE.Mesh(g, panelMaterial(map));
    m.layers.enable(LAYER.mirror);
    m.frustumCulled = false;
    return m;
  }
}

function panelMaterial(map: THREE.Texture, tint = new THREE.Color(1, 1, 1)): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...world, uMap: { value: map }, uTint: { value: tint } },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute vec3 aGlow;
      varying vec2 vUv;
      varying float vGlow;
      varying float vD;
      void main() {
        vUv = uv;
        // 接觸不良：偶爾連閃幾下
        float beat = step(0.86, fract(sin(floor(uTime * 1.3 + aGlow.z) * 91.7) * 43.7));
        float blink = beat * step(0.45, fract(uTime * 11.0 + aGlow.z));
        vGlow = aGlow.x * (1.0 - blink * aGlow.y);
        vec4 w = modelMatrix * vec4(position, 1.0);
        vD = distance(cameraPosition, w.xyz);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uTint;
      uniform vec3 uFog;
      uniform vec2 uFogRange;
      varying vec2 vUv;
      varying float vGlow;
      varying float vD;
      void main() {
        vec3 c = texture2D(uMap, vUv).rgb * uTint;
        c *= vGlow * (0.6 + 0.62 * max(c.r, max(c.g, c.b)));
        gl_FragColor = vec4(mix(c, uFog, 0.6 * smoothstep(uFogRange.x, uFogRange.y, vD)), 1.0);
      }`,
  });
}

/** 停在路邊的機車，也拿來當第 3 間的障礙物。車頭朝 +Z，長 40。 */
export function scooterKit(color: number): Kit {
  const body: Paint = { c: color, gloss: 1 };
  const k = new Kit();
  for (const z of [-14, 14]) {
    k.tube(6, 6, 4, BLACK, { at: [0, 6, z], rot: [0, 0, Math.PI / 2] }, 14);
    k.tube(3, 3, 4.4, METAL, { at: [0, 6, z], rot: [0, 0, Math.PI / 2] }, 10);
  }
  return k
    .box(9, 3, 16, DARK, { at: [0, 7, 2] }, 0.3)
    .box(11, 10, 19, body, { at: [0, 12, -10] }, 0.4)
    .box(9.6, 4, 19, { c: 0x2a2036, gloss: 0.5 }, { at: [0, 19, -8] }, 0.45)
    .box(11.5, 19, 5, body, { at: [0, 15, 10.4], rot: [-0.22, 0, 0] }, 0.4)
    .box(9, 6, 11, body, { at: [0, 10, 15] }, 0.45)
    .ball(3.4, { c: 0xfff2c4, glow: 1.8 }, { at: [0, 19, 13.4], scale: [1.3, 1, 0.6] }, 10)
    .box(20, 2.2, 2.2, BLACK, { at: [0, 25.6, 8] }, 0.4)
    .box(6, 3.4, 4, body, { at: [0, 25, 8.4] }, 0.4)
    .ball(2.6, METAL, { at: [-10.6, 30, 8], scale: [1.2, 0.8, 0.4] }, 8)
    .ball(2.6, METAL, { at: [10.6, 30, 8], scale: [1.2, 0.8, 0.4] }, 8)
    .box(5, 2.6, 1.4, { c: 0xff2f48, glow: 2.2 }, { at: [0, 14.6, -19.6] }, 0.3)
    .box(8, 5, 0.8, { c: 0xe8ecff }, { at: [0, 8.6, -20] }, 0.2);
}

function cone(k: Kit, x: number, z: number, y = 0): void {
  k.box(13, 1.6, 13, { c: 0xff5a1f }, { at: [x, y + 0.8, z] }, 0.3);
  k.cone(5, 18, { c: 0xff5a1f, gloss: 0.4 }, { at: [x, y + 10, z] }, 12);
  k.tube(2.7, 3.8, 4, { c: 0xffffff, glow: 0.5 }, { at: [x, y + 10.4, z] }, 12);
}

function lantern(k: Kit, x: number, y: number, z: number, s = 1): void {
  k.ball(8 * s, { c: 0xff2a34, glow: 1.9 }, { at: [x, y, z], scale: [1, 0.86, 1] }, 12);
  k.tube(3.4 * s, 3.4 * s, 2, { c: 0xffc23c, glow: 0.8 }, { at: [x, y + 7 * s, z] }, 10);
  k.tube(3.4 * s, 3.4 * s, 2, { c: 0xffc23c, glow: 0.8 }, { at: [x, y - 7 * s, z] }, 10);
  k.box(1.6, 8 * s, 1.6, { c: 0xffc23c, glow: 0.4 }, { at: [x, y - 12 * s, z] }, 0.2);
}

/** 一段下垂的電線 */
function cable(k: Kit, a: V3, b: V3, sag: number, thick = 0.8): void {
  const n = 10;
  const p = (t: number) => new THREE.Vector3(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t);
  for (let i = 0; i < n; i++) {
    const p0 = p(i / n);
    const p1 = p((i + 1) / n);
    const mid = p0.clone().add(p1).multiplyScalar(0.5);
    const dir = p1.clone().sub(p0);
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()));
    k.tube(thick, thick, dir.length() * 1.04, BLACK, { at: [mid.x, mid.y, mid.z], rot: [e.x, e.y, e.z] }, 5);
  }
}

export interface Street {
  group: THREE.Group;
  /** 招牌的貼圖 */
  signs: THREE.Texture;
  /** 鐵捲門：0 = 關、1 = 全開 */
  setDoor(open: number): void;
  /** 安全屋招牌的顏色 */
  setSafe(color: THREE.Color): void;
  dispose(): void;
}

/** 出口的門洞：寬 90 */
const DOOR = { x: 180, w: 90, h: 66, z: -8 };

export function buildStreet(theme: Theme, obstacles: Obstacle[], seed: number): { street: Street; light: HTMLCanvasElement } {
  const d = dice(seed * 77 + 5);
  const group = new THREE.Group();
  const map = texture(paintSigns(theme, seed), { aniso: 4 });
  const solid = new Kit();
  const low = new Kit();
  const panels = new Panels();
  const glows: Glow[] = [];
  const strip: Paint = { c: theme.strip, glow: 1.7 };
  const wall = (i: number): Paint => ({ c: theme.walls[i % theme.walls.length]! });

  curbs(low, strip);
  facade(solid, panels, glows, theme, wall, d);
  sides(solid, panels, glows, theme, wall, d);
  clutter(low, d, theme);
  overhead(solid, theme);
  for (const o of obstacles) obstacleKit(low, o, theme);

  group.add(solidMesh(solid.build()));
  group.add(solidMesh(low.build(), { caster: true }));
  group.add(panels.build(map));

  // 門裡面：暖光，和貨架的影子
  const inside = new Kit()
    .box(DOOR.w, DOOR.h, 1, { c: 0xffc476, glow: 1.5 }, { at: [DOOR.x, DOOR.h / 2, DOOR.z - 40] }, 0)
    .box(1, DOOR.h, 40, { c: 0xffa650, glow: 0.9 }, { at: [DOOR.x - DOOR.w / 2, DOOR.h / 2, DOOR.z - 20] }, 0)
    .box(1, DOOR.h, 40, { c: 0xffa650, glow: 0.9 }, { at: [DOOR.x + DOOR.w / 2, DOOR.h / 2, DOOR.z - 20] }, 0)
    .box(DOOR.w, 1, 44, { c: 0xffb866, glow: 0.8 }, { at: [DOOR.x, 0.4, DOOR.z - 20] }, 0);
  for (const y of [18, 34, 50]) {
    inside.box(DOOR.w - 8, 2, 8, { c: 0x7a3a1c }, { at: [DOOR.x, y, DOOR.z - 34] }, 0);
    for (let x = -36; x < 36; x += d.range(7, 12)) {
      inside.box(d.range(4, 8), d.range(5, 11), 5, { c: [0xc23a2c, 0x2c7a5c, 0xe8b23a, 0x3a5ac2][Math.floor(d.next() * 4)]! }, { at: [DOOR.x + x, y + 6, DOOR.z - 34] }, 0.2);
    }
  }
  group.add(solidMesh(inside.build(), { line: false }));

  // 鐵捲門
  const slats = new Kit();
  for (let i = 0; i < 11; i++) slats.box(DOOR.w, 5.4, 3, { c: i % 2 ? 0x8f93b8 : 0x7a7ea6, gloss: 0.5 }, { at: [0, -3 - i * 6, 0] }, 0.35);
  slats.box(DOOR.w - 4, 4, 4, { c: 0xffc21f }, { at: [0, -65, 0.6] }, 0.3);
  const shutter = solidMesh(slats.build());
  shutter.position.set(DOOR.x, DOOR.h + 1, DOOR.z + 1);
  group.add(shutter);

  // 安全屋的招牌自己一塊，顏色會跟著門變
  const safeTint = new THREE.Color(1, 0.2, 0.25);
  const safe = new Panels().add(TILE.safe, [DOOR.x, 96, 4.4], 150, 46, 0, 0.92, 0.25).build(map);
  safe.material = panelMaterial(map, safeTint);
  group.add(safe);

  return {
    light: paintLight(glows),
    street: {
      group,
      signs: map,
      setDoor(open) {
        shutter.scale.y = Math.max(0.05, 1 - open);
      },
      setSafe(color) {
        safeTint.copy(color);
      },
      dispose() {
        map.dispose();
        group.traverse((o) => {
          if (o instanceof THREE.Mesh) o.geometry.dispose();
        });
      },
    },
  };
}

/** 場邊的護欄：矮，才不會擋到後面的人。上面一條燈，就是牆的位置。 */
function curbs(k: Kit, strip: Paint): void {
  for (let i = 0; i < 9; i++) {
    const z = 32 + i * 64;
    for (const s of [-1, 1]) {
      const x = s < 0 ? -5.5 : 365.5;
      k.box(9, 9, 61, i % 2 ? CONCRETE : { c: 0xa19fc4 }, { at: [x, 4.5, z] }, 0.22);
      k.box(9.4, 2.6, 14, { c: 0xffc21f }, { at: [x, 7.8, z - 16] }, 0.3);
      k.box(1.6, 1.6, 57, strip, { at: [x - s * 4.4, 8.4, z] }, 0.3);
    }
  }
  // 上緣的護欄空出門口
  for (const [x, w] of [[64, 124], [296, 124]] as const) {
    k.box(w, 8, 8, CONCRETE, { at: [x, 4, -4.4] }, 0.22);
    k.box(w - 4, 1.6, 1.6, strip, { at: [x, 8, -0.8] }, 0.3);
  }
  // 下緣：路障
  for (let i = 0; i < 6; i++) k.box(56, 8, 9, i % 2 ? { c: 0xe9e4ff } : { c: 0xff4d5e }, { at: [30 + i * 60, 4, 565.5] }, 0.22);
  k.box(356, 1.6, 1.6, strip, { at: [180, 7.6, 560.6] }, 0.3);
}

/** 正前方的安全屋：鐵捲門、招牌、二樓以上的老公寓 */
function facade(k: Kit, p: Panels, glows: Glow[], theme: Theme, wall: (i: number) => Paint, d: Dice): void {
  const z = DOOR.z;
  const main = wall(0);
  const h = 204;
  // 牆留一個門洞
  k.box(205, 78, 46, main, { at: [32.5, 39, z - 24] }, 0.02);
  k.box(205, 78, 46, main, { at: [327.5, 39, z - 24] }, 0.02);
  k.box(500, h - 66, 46, main, { at: [180, 66 + (h - 66) / 2, z - 24] }, 0.01);
  // 門框：黑黃斜紋
  for (const s of [-1, 1]) {
    k.box(10, DOOR.h + 10, 10, DARK, { at: [DOOR.x + s * (DOOR.w / 2 + 5), DOOR.h / 2 + 5, z + 2] }, 0.2);
    p.add(TILE.hazard, [DOOR.x + s * (DOOR.w / 2 + 5), DOOR.h / 2 + 4, z + 7.6], 8, DOOR.h, 0, 0.7);
    k.ball(3.6, { c: 0xfff0c4, glow: 3 }, { at: [DOOR.x + s * (DOOR.w / 2 + 5), DOOR.h + 6, z + 9] }, 10);
  }
  k.box(DOOR.w + 26, 9, 14, DARK, { at: [DOOR.x, DOOR.h + 5, z + 3] }, 0.25);
  k.box(158, 52, 7, DARK, { at: [DOOR.x, 96, 0] }, 0.1);
  glows.push({ x: 180, z: 34, r: 150, color: '#ff8a5c', a: 0.2 });

  // 一樓兩側：一邊店面還亮著，一邊拉下鐵門
  p.add(TILE.shop, [52, 34, z + 0.6], 118, 56, 0, 0.8);
  k.box(130, 6, 26, { c: theme.strip }, { at: [52, 70, z + 10], rot: [0.32, 0, 0] }, 0.2);
  for (let i = 0; i < 6; i++) k.box(11, 6.4, 26.4, { c: 0x9a94b8 }, { at: [-2 + i * 22, 70.2, z + 10], rot: [0.32, 0, 0] }, 0.2);
  glows.push({ x: 52, z: 22, r: 120, color: '#ffa24a', a: 0.4 });
  p.add(TILE.shutter, [312, 35, z + 0.6], 112, 66, 0, 0.42);
  p.add(TILE.posters, [246, 40, z + 0.9], 24, 22, 0, 0.5);
  p.add(TILE.board, [312, 96, 2], 116, 46, 0, 0.84, 0.35);
  k.box(122, 52, 6, DARK, { at: [312, 96, -2] }, 0.1);
  glows.push({ x: 312, z: 30, r: 130, color: theme.board[1], a: 0.42 });

  // 二樓以上：窗戶、鐵窗、冷氣、雨棚、水管
  for (let f = 0; f < 1; f++) {
    const y = 148 + f * 66;
    k.box(504, 5, 12, { c: 0x2c2446 }, { at: [180, y - 28, z + 3] }, 0.2);
    for (let i = 0; i < 6; i++) {
      const x = -32 + i * 84;
      const tile = { ...TILE.windows, x: TILE.windows.x + Math.floor(d.next() * 4) * 160, w: 160 };
      p.add(tile, [x, y, z + 0.6], 48, 44, 0, 0.75);
      if (d.next() < 0.6) {
        k.box(20, 14, 12, { c: 0xb9bdd8 }, { at: [x + 38, y - 14, z + 6] }, 0.18);
        k.tube(5, 5, 1.4, { c: 0x4a4570 }, { at: [x + 38, y - 14, z + 12.4], rot: [Math.PI / 2, 0, 0] }, 12);
      }
      if (d.next() < 0.55) k.box(56, 3, 18, { c: [0x2f8f7a, 0xc4583a, 0x4a6ac4][Math.floor(d.next() * 3)]! }, { at: [x, y + 27, z + 8], rot: [0.4, 0, 0] }, 0.2);
    }
  }
  for (const x of [98, 266, 402]) k.tube(2.4, 2.4, h - 80, METAL, { at: [x, 78 + (h - 80) / 2, z + 3] }, 8);
  roof(k, p, h, z, theme, d);
}

/** 屋頂：女兒牆、鐵皮加蓋、水塔、天線，後面一整片城市 */
function roof(k: Kit, p: Panels, h: number, z: number, theme: Theme, d: Dice): void {
  k.box(508, 12, 8, { c: 0x3a3058 }, { at: [180, h + 5, z - 2] }, 0.2);
  // 鐵皮屋，斜屋頂
  k.box(118, 44, 60, { c: 0x4d8f86 }, { at: [70, h + 22, z - 44] }, 0.03);
  k.box(134, 5, 76, { c: 0xc4553c }, { at: [70, h + 49, z - 40], rot: [0.16, 0, 0.03] }, 0.2);
  p.add({ ...TILE.windows, w: 160 }, [48, h + 24, z - 13.4], 34, 26, 0, 1);
  p.add({ ...TILE.windows, x: TILE.windows.x + 320, w: 160 }, [96, h + 24, z - 13.4], 34, 26, 0, 1);
  // 不鏽鋼水塔，架在鐵架上
  for (const [x, s] of [[238, 1], [282, 0.84]] as const) {
    for (const dx of [-11, 11]) k.box(3, 22, 3, DARK, { at: [x + dx * s, h + 11, z - 30] }, 0);
    k.tube(16 * s, 16 * s, 34 * s, { c: 0x9fabd0, gloss: 1 }, { at: [x, h + 22 + 17 * s, z - 34] }, 16);
    k.shell(16 * s, 0, 0.5, { c: 0xb8c3e4, gloss: 1 }, { at: [x, h + 22 + 34 * s, z - 34], scale: [1, 0.4, 1] }, [0, 1], 16);
    for (const dy of [8, 20]) k.ring(16.4 * s, 1, DARK, { at: [x, h + 22 + dy * s, z - 34], rot: [Math.PI / 2, 0, 0] }, 1, 18);
  }
  for (const x of [150, 330, 352]) {
    k.tube(0.9, 0.9, 62, DARK, { at: [x, h + 34, z - 20] }, 5);
    for (let i = 0; i < 4; i++) k.box(26 - i * 5, 1.4, 1.4, DARK, { at: [x, h + 40 + i * 7, z - 20] }, 0);
  }
  // 遠方的大樓：越遠越淡，窗戶零星亮著
  for (let layer = 0; layer < 2; layer++) {
    const far = z - 190 - layer * 210;
    for (let i = 0; i < 9; i++) {
      const w = d.range(56, 104);
      const top = d.range(230, 420) + layer * 130;
      const x = -160 + i * 86 + d.range(-14, 14);
      k.box(w, top, 40, { c: layer ? 0x2a2150 : 0x33285c }, { at: [x, top / 2, far] }, 0.01);
      // 一層樓一層樓地亮：有的整排都亮，有的只剩一兩戶
      for (let r = 0; r < Math.floor(top / 13); r++) {
        const busy = d.next() < 0.16 ? 0.8 : 0.13;
        const warm = d.next() < 0.72;
        for (let c = 0; c < Math.floor((w - 8) / 8); c++) {
          if (d.next() > busy) continue;
          k.box(4.4, 4.2, 1, { c: warm ? 0xffa24a : 0x58c4ff, glow: layer ? 0.28 : 0.5 }, { at: [x - w / 2 + 8 + c * 8, top - 10 - r * 13, far + 20.6] }, 0);
        }
      }
      if (d.next() < 0.4) k.ball(2.4, { c: 0xff2a3c, glow: 2.4 }, { at: [x, top + 6, far] }, 8);
    }
  }
  k.ball(46, { c: 0xffd9c0, glow: 1.5 }, { at: [330, 700, z - 700] }, 20);
  void theme;
}

/** 兩側的騎樓和直式招牌。招牌正對鏡頭，越遠越密。 */
function sides(k: Kit, p: Panels, glows: Glow[], theme: Theme, wall: (i: number) => Paint, d: Dice): void {
  for (const s of [-1, 1]) {
    const at = (x: number) => (s < 0 ? -x : 360 + x);
    k.box(74, 4, 720, { c: 0x5c5684 }, { at: [at(47), 2, 300] }, 0.05);
    for (let i = 0; i < 5; i++) {
      const z = 40 + i * 140;
      const h = 210 + d.range(-20, 70);
      k.box(80, h - 62, 136, wall(i + (s < 0 ? 0 : 1)), { at: [at(120), 62 + (h - 62) / 2, z] }, 0.02);
      k.box(4, 62, 136, { c: 0x2a2146 }, { at: [at(126), 31, z] }, 0);
      p.add(d.next() < 0.6 ? TILE.shop : TILE.shutter, [at(122), 32, z], 104, 52, s < 0 ? Math.PI / 2 : -Math.PI / 2, 0.85);
      // 騎樓的柱子
      for (const dz of [-62, 62]) k.box(13, 62, 13, wall(i + 1), { at: [at(86), 31, z + dz] }, 0.1);
      k.box(10, 7, 132, { c: theme.strip }, { at: [at(80), 62, z], rot: [0, 0, s * 0.5] }, 0.2);
      glows.push({ x: at(60), z, r: 95, color: '#ff9a4a', a: 0.3 });
    }
    // 直式招牌
    for (let i = 0; i < 4; i++) {
      const n = (s < 0 ? 0 : 4) + i;
      const [, color] = theme.signs[n]!;
      const z = 10 + i * 118;
      const w = 34;
      const h = 108;
      const x = at(30 + (i % 2) * 12);
      const y = 92 + (i % 2) * 16;
      k.box(w + 5, h + 5, 7, DARK, { at: [x, y, z - 4] }, 0.12);
      for (const dy of [-36, 36]) k.box(46, 2.6, 2.6, METAL, { at: [x + s * 34, y + dy, z - 5] }, 0.2);
      p.add(tallTile(n), [x, y, z], w, h, 0, 0.9, i === 1 || i === 3 ? 0.75 : 0);
      glows.push({ x: s < 0 ? 18 : 342, z: z + 26, r: 132, color, a: 0.9 });
      glows.push({ x: s < 0 ? 104 : 256, z: z + 34, r: 110, color, a: 0.22 });
    }
  }
}

/** 人行道上的雜物：機車、販賣機、塑膠椅、垃圾袋、盆栽 */
function clutter(k: Kit, d: Dice, theme: Theme): void {
  const paints = [0xff4d5e, 0x29c4ff, 0xf4f0ff, 0xffc531, 0x5a4ae0, 0x2ec48a];
  for (const s of [-1, 1]) {
    const at = (x: number) => (s < 0 ? -x : 360 + x);
    for (let i = 0; i < 7; i++) {
      const z = 70 + i * 74 + d.range(-14, 14);
      const roll = d.next();
      if (roll < 0.42) k.kit(scooterKit(paints[Math.floor(d.next() * paints.length)]!), { at: [at(27), 4, z], rot: [0, s * (Math.PI / 2 + d.range(-0.2, 0.2)), 0] });
      else if (roll < 0.62) {
        // 紅色塑膠椅疊起來
        const n = 2 + Math.floor(d.next() * 4);
        for (let j = 0; j < n; j++) k.tube(5.6, 7, 3, { c: 0xff3b4a, gloss: 0.6 }, { at: [at(24), 9 + j * 3.6, z] }, 10);
        k.tube(7, 7.6, 8, { c: 0xff3b4a, gloss: 0.6 }, { at: [at(24), 8, z + 18] }, 10);
      } else if (roll < 0.82) {
        for (let j = 0; j < 3; j++) k.ball(d.range(7, 10), { c: j === 1 ? 0xff6fb5 : 0x2c2446, gloss: 0.9 }, { at: [at(22 + d.range(-5, 7)), 10, z + j * 13 - 12], scale: [1, 0.86, 1] }, 10);
      } else {
        k.tube(7, 5.4, 10, { c: 0xb8583a }, { at: [at(24), 9, z] }, 10);
        for (let j = 0; j < 5; j++) k.ball(6, { c: 0x2fae6a }, { at: [at(24) + d.range(-5, 5), 18 + d.range(0, 9), z + d.range(-5, 5)] }, 8);
      }
    }
  }
  cone(k, 14, 578);
  cone(k, 346, 580);
  if (theme.kind === 'bridge') for (const x of [100, 180, 260]) cone(k, x, 582);
}

/** 頭上的東西：電線、燈籠、棚子 */
function overhead(k: Kit, theme: Theme): void {
  cable(k, [-60, 196, 20], [420, 178, -4], 26);
  cable(k, [-60, 182, 60], [420, 204, 10], 34, 0.6);
  if (theme.kind === 'market' || theme.kind === 'temple') {
    cable(k, [-50, 168, 6], [410, 168, 6], 30, 0.6);
    for (let i = 0; i < 9; i++) {
      const t = (i + 0.5) / 9;
      lantern(k, -50 + 460 * t, 168 - 30 * 4 * t * (1 - t) - 12, 6, 1.05);
    }
  }
  if (theme.kind === 'bridge') {
    k.box(560, 42, 70, { c: 0x59618a }, { at: [180, 190, 0] }, 0.05);
    k.box(560, 8, 74, { c: 0x353b5c }, { at: [180, 168, 0] }, 0.1);
    for (let i = 0; i < 9; i++) k.box(12, 4, 2, { c: 0xff3b4a, glow: 3 }, { at: [-40 + i * 55, 176, 38] }, 0.3);
  }
}

/** 場內的障礙物，大小跟 config 裡的碰撞範圍一致 */
function obstacleKit(k: Kit, o: Obstacle, theme: Theme): void {
  if (o.look === 'barrier' && o.shape === 'rect') {
    for (const s of [-1, 1]) {
      k.box(6, 26, 6, METAL, { at: [o.x + s * (o.w / 2 - 9), 13, o.y] }, 0.3);
      k.box(8, 4, o.h + 8, METAL, { at: [o.x + s * (o.w / 2 - 9), 2, o.y] }, 0.3);
      k.ball(4.6, { c: 0xffa41f, glow: 3.4 }, { at: [o.x + s * (o.w / 2 - 9), 32, o.y] }, 10);
    }
    for (const y of [11, 22]) {
      k.box(o.w, 8, 6, { c: 0xf4f0ff, gloss: 0.4 }, { at: [o.x, y, o.y] }, 0.25);
      for (let i = 0; i < 5; i++) k.box(11, 8.4, 6.6, { c: 0xff3048, glow: 0.35 }, { at: [o.x - o.w / 2 + 15 + i * ((o.w - 30) / 4), y, o.y] }, 0.2);
    }
  } else if (o.look === 'scooter' && o.shape === 'rect') {
    k.kit(scooterKit(0xff4d5e), { at: [o.x, 0, o.y - o.h / 4], scale: 0.98 });
    k.kit(scooterKit(0x29c4ff), { at: [o.x, 0, o.y + o.h / 4], scale: 0.98 });
  } else if (o.look === 'sign' && o.shape === 'rect') {
    // 掉下來的霓虹招牌，還在漏電
    k.box(o.w, 15, o.h, DARK, { at: [o.x, 8, o.y] }, 0.2);
    k.box(o.w - 6, 11, 1.6, { c: theme.strip, glow: 1.2 }, { at: [o.x, 8.6, o.y + o.h / 2] }, 0.3);
    k.box(o.w - 8, 1.6, o.h - 6, { c: theme.strip, glow: 2.4 }, { at: [o.x, 16, o.y] }, 0.3);
    for (const s of [-1, 0, 1]) k.box(14, 2.4, 4, { c: 0xffffff, glow: 2.6 }, { at: [o.x + s * 28, 17, o.y] }, 0.3);
    k.tube(1.6, 1.6, 24, METAL, { at: [o.x + o.w / 2 - 6, 18, o.y - 4], rot: [0.5, 0, 0.7] }, 6);
  } else if (o.look === 'lamp' && o.shape === 'circle') {
    k.tube(o.r, o.r + 1, 8, CONCRETE, { at: [o.x, 4, o.y] }, 14);
    k.tube(3, 4, 92, METAL, { at: [o.x, 52, o.y] }, 10);
    k.tube(o.r * 0.7, o.r * 0.7, 3, { c: 0xffc21f }, { at: [o.x, 20, o.y] }, 12);
    k.box(30, 4, 9, DARK, { at: [o.x, 99, o.y] }, 0.3);
    k.box(26, 2.4, 7, { c: 0xfff0c8, glow: 5 }, { at: [o.x, 96.4, o.y] }, 0.3);
  } else if (o.look === 'bench' && o.shape === 'rect') {
    for (const s of [-1, 1]) k.box(o.w - 2, 10, 5, CONCRETE, { at: [o.x, 5, o.y + s * (o.h / 2 - 12)] }, 0.2);
    for (let i = 0; i < 3; i++) k.box(5, 3, o.h, { c: 0xb8683a, gloss: 0.4 }, { at: [o.x - 6 + i * 6, 12, o.y] }, 0.3);
    k.box(3, 10, o.h, { c: 0x9a5430, gloss: 0.4 }, { at: [o.x - 9, 20, o.y], rot: [0, 0, 0.2] }, 0.3);
  }
}

/** 三種機關的模型 */
export function propKits(): Record<'gas' | 'power' | 'tire', Kit> {
  const gas: Paint = { c: 0xe8edff, gloss: 0.9 };
  const g = new Kit()
    .tube(10.5, 11.5, 4, { c: 0x5d6488 }, { at: [0, 2, 0] }, 18)
    .tube(11.4, 11.4, 21, gas, { at: [0, 14.5, 0] }, 18)
    .shell(11.4, 0, 0.5, gas, { at: [0, 25, 0], scale: [1, 0.62, 1] }, [0, 1], 18)
    .tube(11.8, 11.8, 6.4, { c: 0xff2a3c, glow: 0.55 }, { at: [0, 15, 0] }, 18)
    .tube(3, 3.4, 6, METAL, { at: [0, 34, 0] }, 10)
    .ring(7, 1.5, { c: 0x5d6488, gloss: 0.6 }, { at: [0, 36, 0], rot: [Math.PI / 2, 0, 0] })
    .ball(2.8, { c: 0xff2a3c, glow: 1.6 }, { at: [0, 38.6, 0], scale: [1.4, 0.7, 1.4] }, 10);
  for (let i = 0; i < 4; i++) g.tube(1.2, 1.2, 7, { c: 0x5d6488 }, { at: [Math.cos(i * 1.57) * 7, 32.6, Math.sin(i * 1.57) * 7] }, 6);
  const green: Paint = { c: 0x2f9a7c, gloss: 0.6 };
  const bolt = [[1, 6], [-4, -0.6], [-0.6, -0.6], [-1.6, -6], [4, 1.2], [0.6, 1.2]] as const;
  const p = new Kit()
    .box(29, 4, 25, CONCRETE, { at: [0, 2, 0] }, 0.2)
    .box(26, 34, 21, green, { at: [0, 20, 0] }, 0.12)
    .box(28, 4, 23, { c: 0x237a62, gloss: 0.6 }, { at: [0, 38, 0] }, 0.3)
    .box(1.2, 28, 1, { c: 0x14503f }, { at: [0, 20, 10.8] }, 0)
    .box(10, 10, 1.2, { c: 0xffd21f, glow: 0.9 }, { at: [-6.4, 25, 10.8], rot: [0, 0, Math.PI / 4] }, 0.1)
    .slab(bolt, 1, { c: 0x17101f }, { at: [-6.4, 25, 11.4], scale: [0.62, 0.62, 1] })
    .slab(bolt, 1.2, { c: 0x8ff6ff, glow: 3 }, { at: [0, 40, 0.4], rot: [-Math.PI / 2, 0, 0], scale: [1.15, 1.15, 1] });
  for (let i = 0; i < 4; i++) p.box(8, 1.2, 1, { c: 0x14503f }, { at: [6.8, 15 + i * 3, 10.8] }, 0);
  for (const s of [-1, 1]) {
    p.tube(2.4, 2.8, 8, { c: 0xe8d0b8 }, { at: [s * 8, 43, -4] }, 8);
    p.ball(2.4, { c: 0x8ff6ff, glow: 2.4 }, { at: [s * 8, 48, -4] }, 8);
  }
  const t = new Kit();
  for (let i = 0; i < 3; i++) {
    t.ring(9.8, 5.2, { c: i === 1 ? 0xffc21f : 0x3a3454, gloss: 0.7 }, { at: [i === 1 ? 0.8 : 0, 5.2 + i * 9, 0], rot: [Math.PI / 2, 0, 0] }, 1, 22);
  }
  t.ring(9.8, 1.6, { c: 0x4dffa1, glow: 2 }, { at: [0, 28, 0], rot: [Math.PI / 2, 0, 0] }, 1, 22);
  return { gas: g, power: p, tire: t };
}
