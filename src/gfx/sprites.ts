import * as THREE from 'three';
import { DISPLAY, dice, sheet, texture, type Ctx } from './paint.ts';
import { LAYER } from './toon.ts';

/** 特效圖集裡的格子 */
export const CELL = {
  glow: 0, ring: 1, band: 2, star: 3, burst: 4, puff: 5, puff2: 6, streak: 7,
  goo: 8, scorch: 12, plus: 13, skull: 14, bang: 15,
  digit: 16, add: 26, minus: 27, dizzy: 30, bolt: 31,
  chevron: 32, dot: 33, solid: 34, dash: 35, lock: 36, drop: 37, slash: 38, claw: 39,
  aim: 40, heart: 41, shard: 42, arrow: 43,
} as const;

/** 0 = 永遠面向鏡頭、1 = 平貼地面、2 = 沿著 rot 的方向拉長 */
export type Mode = 0 | 1 | 2;

export interface Sprite {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  rot?: number;
  cell: number;
  mode?: Mode;
  color: THREE.Color;
  a?: number;
  /** 1 = 純發光疊加、0 = 一般遮蓋 */
  add?: number;
  /** 0–1：只畫圓周的幾成，從正上方順時針（血條環用）。大於 1：畫成圓環，超過的部分是環寬佔半徑的幾成 */
  arc?: number;
  /** 亮度倍率，超過 1 會泛光 */
  boost?: number;
  /** 往鏡頭方向挪多少，避免被人擋住 */
  lift?: number;
}

const GRID = 8;
const SIZE = 128;

/** 紅色頻道 = 填色的地方、黑 = 外框 */
function paintAtlas(): HTMLCanvasElement {
  const [c, g] = sheet(GRID * SIZE, GRID * SIZE);
  const d = dice(4242);
  const cell = (i: number, draw: (g: Ctx) => void) => {
    g.save();
    g.translate((i % GRID) * SIZE + SIZE / 2, Math.floor(i / GRID) * SIZE + SIZE / 2);
    g.beginPath();
    g.rect(-SIZE / 2 + 1, -SIZE / 2 + 1, SIZE - 2, SIZE - 2);
    g.clip();
    g.fillStyle = '#fff';
    g.strokeStyle = '#fff';
    g.lineJoin = 'round';
    g.lineCap = 'round';
    draw(g);
    g.restore();
  };
  const radial = (stops: [number, number][]) => {
    const f = g.createRadialGradient(0, 0, 0, 0, 0, 62);
    for (const [at, a] of stops) f.addColorStop(at, `rgba(255,255,255,${a})`);
    return f;
  };
  const spikes = (n: number, inner: number, outer: number, jitter: number) => {
    g.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const r = i % 2 ? inner : outer * (1 - jitter * d.next());
      const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath();
  };
  /** 先描黑框再填白 */
  const inked = (path: () => void, w = 12) => {
    path();
    g.lineWidth = w;
    g.strokeStyle = '#000';
    g.stroke();
    g.fillStyle = '#fff';
    g.fill();
  };
  cell(CELL.glow, () => {
    g.fillStyle = radial([[0, 1], [0.18, 0.62], [0.45, 0.2], [1, 0]]);
    g.fillRect(-64, -64, 128, 128);
  });
  cell(CELL.ring, () => {
    g.fillStyle = radial([[0, 0], [0.8, 0], [0.88, 1], [0.94, 1], [1, 0]]);
    g.fillRect(-64, -64, 128, 128);
  });
  cell(CELL.band, () => {
    // 衝擊波的圓環是 shader 現畫的，這裡只要整格填滿
    g.fillRect(-63, -63, 126, 126);
  });
  cell(CELL.star, () => {
    spikes(4, 11, 61, 0);
    g.fill();
  });
  cell(CELL.burst, () => inked(() => spikes(11, 30, 56, 0.24), 9));
  for (const i of [CELL.puff, CELL.puff2]) {
    cell(i, () => {
      g.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + d.next();
        const r = d.range(16, 27);
        g.moveTo(Math.cos(a) * 24 + r, Math.sin(a) * 24);
        g.arc(Math.cos(a) * 24, Math.sin(a) * 24, r, 0, 7);
      }
      g.fill();
    });
  }
  cell(CELL.streak, () => {
    const f = g.createLinearGradient(-62, 0, 62, 0);
    f.addColorStop(0, 'rgba(255,255,255,0)');
    f.addColorStop(0.75, 'rgba(255,255,255,1)');
    f.addColorStop(1, 'rgba(255,255,255,.2)');
    g.fillStyle = f;
    g.beginPath();
    g.moveTo(-62, 0);
    g.quadraticCurveTo(20, -13, 62, 0);
    g.quadraticCurveTo(20, 13, -62, 0);
    g.fill();
  });
  for (let i = 0; i < 4; i++) {
    cell(CELL.goo + i, () => {
      g.beginPath();
      const n = 13;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const r = d.range(20, 40);
        g.moveTo(Math.cos(a) * r * 0.5 + 16, Math.sin(a) * r * 0.5);
        g.arc(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, d.range(10, 19), 0, 7);
        const far = d.range(40, 57);
        const s = d.range(2, 7);
        g.moveTo(Math.cos(a) * far + s, Math.sin(a) * far);
        g.arc(Math.cos(a) * far, Math.sin(a) * far, s, 0, 7);
      }
      g.fill();
    });
  }
  cell(CELL.scorch, () => {
    g.fillStyle = radial([[0, 0.95], [0.5, 0.75], [1, 0]]);
    g.fillRect(-64, -64, 128, 128);
    g.lineWidth = 5;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + d.next() * 0.3;
      g.beginPath();
      g.moveTo(Math.cos(a) * 18, Math.sin(a) * 18);
      g.lineTo(Math.cos(a) * d.range(40, 60), Math.sin(a) * d.range(40, 60));
      g.stroke();
    }
  });
  cell(CELL.plus, () => inked(() => { g.beginPath(); g.roundRect(-14, -46, 28, 92, 6); g.roundRect(-46, -14, 92, 28, 6); }));
  cell(CELL.skull, () => {
    inked(() => { g.beginPath(); g.arc(0, -10, 38, 0, 7); g.roundRect(-22, 14, 44, 34, 8); });
    g.fillStyle = '#000';
    g.beginPath();
    g.arc(-15, -8, 11, 0, 7);
    g.arc(15, -8, 11, 0, 7);
    g.fill();
    for (const x of [-10, 0, 10]) g.fillRect(x - 2, 30, 4, 18);
  });
  cell(CELL.bang, () => inked(() => { g.beginPath(); g.moveTo(-15, -54); g.lineTo(15, -54); g.lineTo(8, 16); g.lineTo(-8, 16); g.closePath(); g.moveTo(13, 40); g.arc(0, 40, 13, 0, 7); }));
  const glyph = (i: number, text: string) =>
    cell(i, () => {
      g.font = `400 104px ${DISPLAY}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineWidth = 20;
      g.strokeStyle = '#000';
      g.strokeText(text, 0, 6);
      g.fillStyle = '#fff';
      g.fillText(text, 0, 6);
    });
  for (let i = 0; i < 10; i++) glyph(CELL.digit + i, String(i));
  glyph(CELL.add, '+');
  glyph(CELL.minus, '-');
  cell(CELL.dizzy, () => inked(() => spikes(5, 22, 50, 0), 10));
  cell(CELL.bolt, () => inked(() => { g.beginPath(); for (const [x, y] of [[10, -56], [-34, 8], [-6, 8], [-14, 56], [34, -10], [6, -10]] as const) g.lineTo(x, y); g.closePath(); }, 10));
  cell(CELL.chevron, () => { g.lineWidth = 24; g.beginPath(); g.moveTo(-22, -40); g.lineTo(22, 0); g.lineTo(-22, 40); g.stroke(); });
  cell(CELL.dot, () => { g.beginPath(); g.arc(0, 0, 52, 0, 7); g.fill(); });
  cell(CELL.solid, () => g.fillRect(-63, -63, 126, 126));
  cell(CELL.dash, () => { g.lineWidth = 9; for (let i = 0; i < 12; i++) { g.beginPath(); g.arc(0, 0, 54, (i / 12) * Math.PI * 2, (i / 12) * Math.PI * 2 + 0.3); g.stroke(); } });
  cell(CELL.lock, () => {
    g.lineWidth = 26;
    g.strokeStyle = '#000';
    const links = () => { for (const s of [-1, 1]) { g.save(); g.rotate(-0.7); g.beginPath(); g.roundRect(-20 + s * 20, -15, 40, 30, 15); g.stroke(); g.restore(); } };
    links();
    g.lineWidth = 11;
    g.strokeStyle = '#fff';
    links();
  });
  cell(CELL.drop, () => { g.beginPath(); g.moveTo(0, -56); g.quadraticCurveTo(38, 4, 0, 44); g.quadraticCurveTo(-38, 4, 0, -56); g.fill(); });
  cell(CELL.slash, () => { g.beginPath(); g.arc(0, 34, 62, Math.PI * 1.08, Math.PI * 1.92); g.arc(0, 56, 68, Math.PI * 1.86, Math.PI * 1.14, true); g.closePath(); g.fill(); });
  cell(CELL.claw, () => { g.lineWidth = 11; for (const x of [-26, 0, 26]) { g.beginPath(); g.moveTo(x + 16, -48); g.quadraticCurveTo(x - 6, 0, x - 16, 48); g.stroke(); } });
  cell(CELL.aim, () => { g.lineWidth = 12; for (let i = 0; i < 4; i++) { g.rotate(Math.PI / 2); g.beginPath(); g.moveTo(-52, -24); g.lineTo(-52, -52); g.lineTo(-24, -52); g.stroke(); } });
  cell(CELL.heart, () => inked(() => { g.beginPath(); g.moveTo(0, 46); g.bezierCurveTo(-70, -6, -36, -62, 0, -24); g.bezierCurveTo(36, -62, 70, -6, 0, 46); }));
  cell(CELL.shard, () => { g.beginPath(); g.moveTo(-40, 34); g.lineTo(6, -50); g.lineTo(40, 26); g.closePath(); g.fill(); });
  cell(CELL.arrow, () => inked(() => { g.beginPath(); g.moveTo(-46, -30); g.lineTo(46, -30); g.lineTo(0, 44); g.closePath(); }));
  return c;
}

let atlas: THREE.CanvasTexture | null = null;

/** 一批貼片，一次畫完。每一幀從頭塞一次，不用管誰要刪掉。 */
export class SpriteBatch {
  readonly mesh: THREE.Mesh;
  private readonly data: THREE.InstancedInterleavedBuffer;
  private readonly array: Float32Array;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private n = 0;

  constructor(private readonly capacity: number, opts: { order: number; depth?: boolean; mirror?: boolean }) {
    this.array = new Float32Array(capacity * 16);
    this.data = new THREE.InstancedInterleavedBuffer(this.array, 16);
    this.data.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0.5, 0, 0.5, 0.5, 0, 0.5, -0.5, 0, -0.5, -0.5, 0], 3));
    this.geo.setIndex([0, 2, 1, 0, 3, 2]);
    ['a0', 'a1', 'a2', 'a3'].forEach((name, i) => this.geo.setAttribute(name, new THREE.InterleavedBufferAttribute(this.data, 4, i * 4)));
    atlas ??= texture(paintAtlas(), { srgb: false });
    atlas.generateMipmaps = true;
    atlas.minFilter = THREE.LinearMipmapLinearFilter;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uAtlas: { value: atlas } },
      transparent: true,
      depthWrite: false,
      depthTest: opts.depth !== false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `
        attribute vec4 a0;
        attribute vec4 a1;
        attribute vec4 a2;
        attribute vec4 a3;
        varying vec2 vUv;
        varying vec2 vQ;
        varying vec4 vCol;
        varying vec2 vMix;
        void main() {
          vec3 c = (modelMatrix * vec4(a0.xyz, 1.0)).xyz;
          float s = sin(a0.w);
          float k = cos(a0.w);
          vec2 q = position.xy * a1.xy;
          vec3 w;
          if (a1.w > 1.5) {
            vec3 along = vec3(k, 0.0, s);
            vec3 side = normalize(cross(along, cameraPosition - c));
            w = c + along * q.x + side * q.y;
          } else {
            q = vec2(q.x * k - q.y * s, q.x * s + q.y * k);
            if (a1.w > 0.5) w = c + vec3(q.x, 0.0, -q.y);
            else w = c + vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * q.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * q.y;
          }
          w += normalize(cameraPosition - w) * a3.w;
          vQ = position.xy * 2.0;
          vec2 cell = vec2(mod(a1.z, ${GRID}.0), floor(a1.z / ${GRID}.0));
          vUv = (cell + vec2(position.x + 0.5, 0.5 - position.y) * 0.985 + 0.0075) / ${GRID}.0;
          vCol = vec4(a2.rgb * a3.z, a2.a);
          vMix = a3.xy;
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uAtlas;
        varying vec2 vUv;
        varying vec2 vQ;
        varying vec4 vCol;
        varying vec2 vMix;
        void main() {
          vec4 t = texture2D(uAtlas, vUv);
          float a = t.a * vCol.a;
          if (vMix.y < 1.0) {
            float turn = atan(vQ.x, vQ.y) / 6.2831853;
            a *= step(turn < 0.0 ? turn + 1.0 : turn, vMix.y);
          }
          if (vMix.y > 1.0) {
            float r = length(vQ);
            float soft = fwidth(r) * 1.4;
            float hole = 2.0 - vMix.y;
            a = vCol.a * (1.0 - smoothstep(1.0 - soft, 1.0, r)) * max(smoothstep(hole - soft, hole, r), 0.2 * r * r * r * r * r);
          }
          if (a < 0.004) discard;
          vec3 ink = vec3(0.02, 0.01, 0.04);
          gl_FragColor = vec4(mix(ink, vCol.rgb, t.r / max(t.a, 0.001) * step(0.001, t.a)) * a, a * (1.0 - vMix.x));
        }`,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = opts.order;
    if (opts.mirror) this.mesh.layers.enable(LAYER.mirror);
  }

  push(s: Sprite): void {
    if (this.n >= this.capacity) return;
    const o = this.n++ * 16;
    const a = this.array;
    a[o] = s.x;
    a[o + 1] = s.y;
    a[o + 2] = s.z;
    a[o + 3] = s.rot ?? 0;
    a[o + 4] = s.w;
    a[o + 5] = s.h;
    a[o + 6] = s.cell;
    a[o + 7] = s.mode ?? 0;
    a[o + 8] = s.color.r;
    a[o + 9] = s.color.g;
    a[o + 10] = s.color.b;
    a[o + 11] = s.a ?? 1;
    a[o + 12] = s.add ?? 0;
    a[o + 13] = s.arc ?? 1;
    a[o + 14] = s.boost ?? 1;
    a[o + 15] = s.lift ?? 0;
  }

  flush(): void {
    this.geo.instanceCount = this.n;
    this.data.clearUpdateRanges();
    this.data.addUpdateRange(0, this.n * 16);
    this.data.needsUpdate = true;
    this.n = 0;
  }
}

/** 顏色字串 → 線性空間，存起來重複用 */
const cache = new Map<string, THREE.Color>();
export function tone(css: string): THREE.Color {
  let c = cache.get(css);
  if (!c) cache.set(css, (c = new THREE.Color(css)));
  return c;
}
