import * as THREE from 'three';
import { random, randomRange, seedRng, type Rng } from '../sim/rng.ts';
import { LIGHT_AREA } from './toon.ts';
import type { Theme } from './theme.ts';

/** 標題、招牌、路面字、傷害數字用的粗黑體 */
export const DISPLAY = '"Dela Gothic One", "Noto Sans TC Black", "PingFang TC", "Microsoft JhengHei", sans-serif';

export type Ctx = CanvasRenderingContext2D;

export function sheet(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

export function texture(c: HTMLCanvasElement, opts: { srgb?: boolean; repeat?: boolean; aniso?: number } = {}): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  if (opts.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = opts.aniso ?? 1;
  t.flipY = false;
  return t;
}

export const dice = (seed: number) => {
  const r: Rng = { rng: seedRng(seed) };
  return { next: () => random(r), range: (lo: number, hi: number) => randomRange(r, lo, hi) };
};
export type Dice = ReturnType<typeof dice>;

/** 可以無縫重複的雜訊：R、G、B 三種粗細 */
export function noiseTexture(size = 256): THREE.DataTexture {
  const d = dice(99);
  const out = new Uint8Array(size * size * 4);
  const layer = (cells: number) => {
    const g = Array.from({ length: cells * cells }, () => d.next());
    const at = (x: number, y: number) => g[(y % cells) * cells + (x % cells)]!;
    return (px: number, py: number) => {
      const fx = (px / size) * cells;
      const fy = (py / size) * cells;
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      const s = (t: number) => t * t * (3 - 2 * t);
      const ux = s(fx - ix);
      const uy = s(fy - iy);
      const a = at(ix, iy) * (1 - ux) + at(ix + 1, iy) * ux;
      const b = at(ix, iy + 1) * (1 - ux) + at(ix + 1, iy + 1) * ux;
      return a * (1 - uy) + b * uy;
    };
  };
  const channels = [[4, 8, 16, 32], [16, 32, 64], [64, 128]].map((set) => set.map(layer));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      channels.forEach((fs, c) => {
        let v = 0;
        let w = 0;
        fs.forEach((f, k) => {
          const a = 0.5 ** k;
          v += f(x, y) * a;
          w += a;
        });
        out[i + c] = Math.round((v / w) * 255);
      });
      out[i + 3] = Math.round(d.next() * 255);
    }
  }
  const t = new THREE.DataTexture(out, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** 路面圖蓋住的範圍 */
export const ROAD_AREA = { x: -60, z: -40, w: 480, h: 760 };

/** 畫柏油路：補丁、裂縫、標線、人孔蓋、水溝蓋、垃圾 */
export function paintRoad(theme: Theme, seed: number, scale = 2.7): HTMLCanvasElement {
  const { x: ox, z: oz, w, h } = ROAD_AREA;
  const [c, g] = sheet(Math.round(w * scale), Math.round(h * scale));
  const d = dice(seed);
  g.setTransform(scale, 0, 0, scale, -ox * scale, -oz * scale);
  g.fillStyle = '#46445c';
  g.fillRect(ox, oz, w, h);
  const blob = (x: number, y: number, r: number, color: string, a: number) => {
    const f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, color);
    f.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = a;
    g.fillStyle = f;
    g.fillRect(x - r, y - r, r * 2, r * 2);
    g.globalAlpha = 1;
  };
  for (let i = 0; i < 170; i++) {
    blob(d.range(ox, ox + w), d.range(oz, oz + h), d.range(20, 90), d.next() < 0.6 ? '#1b1930' : '#7d7a9c', d.range(0.1, 0.26));
  }
  // 補過的柏油
  for (let i = 0; i < 6; i++) {
    const x = d.range(10, 290);
    const y = d.range(20, 520);
    const pw = d.range(40, 110);
    const ph = d.range(26, 80);
    g.save();
    g.translate(x, y);
    g.rotate(d.range(-0.06, 0.06));
    g.fillStyle = d.next() < 0.5 ? 'rgba(24,22,42,.5)' : 'rgba(98,94,126,.3)';
    g.fillRect(0, 0, pw, ph);
    g.strokeStyle = 'rgba(8,6,18,.75)';
    g.lineWidth = 1.5;
    g.strokeRect(0, 0, pw, ph);
    g.restore();
  }
  // 石子
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = d.next() < 0.5 ? 'rgba(10,8,22,.4)' : 'rgba(190,186,220,.2)';
    const s = d.range(0.35, 1.2);
    g.fillRect(d.range(ox, ox + w), d.range(oz, oz + h), s, s);
  }
  // 標線先畫在另一張，磨掉一部分再疊上來
  const [mc, m] = sheet(c.width, c.height);
  m.setTransform(scale, 0, 0, scale, -ox * scale, -oz * scale);
  paintMarks(m, theme);
  m.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 2600; i++) {
    m.globalAlpha = d.range(0.25, 0.95);
    const r = d.next() ** 3 * 5 + 0.5;
    m.beginPath();
    m.ellipse(d.range(ox, ox + w), d.range(oz, oz + h), r, r * d.range(0.3, 1), d.range(0, 3), 0, 7);
    m.fill();
  }
  m.globalAlpha = 0.75;
  m.lineWidth = 0.9;
  for (let i = 0; i < 90; i++) crack(m, d, d.range(ox, ox + w), d.range(oz, oz + h), 6);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 0.86;
  g.drawImage(mc, 0, 0);
  g.globalAlpha = 1;
  g.setTransform(scale, 0, 0, scale, -ox * scale, -oz * scale);
  // 裂縫
  for (let i = 0; i < 16; i++) {
    g.strokeStyle = 'rgba(9,7,20,.85)';
    g.lineWidth = d.range(0.6, 1.5);
    crack(g, d, d.range(0, 360), d.range(0, 600), 14);
  }
  // 煞車痕
  for (let i = 0; i < 4; i++) {
    const x = d.range(60, 300);
    const y = d.range(120, 520);
    const bend = d.range(-50, 50);
    g.strokeStyle = 'rgba(10,8,20,.42)';
    g.lineWidth = 5;
    for (const off of [0, 20]) {
      g.beginPath();
      g.moveTo(x + off, y);
      g.quadraticCurveTo(x + off + bend * 0.2, y - 60, x + off + bend, y - 130);
      g.stroke();
    }
  }
  manhole(g, d.range(80, 130), d.range(150, 200), 15);
  manhole(g, d.range(240, 290), d.range(440, 480), 15);
  for (const x of [5, 355]) for (let y = 40; y < 700; y += 118) drain(g, x, y + d.range(-10, 10));
  litter(g, d);
  // 場邊壓暗，視線留在中間
  for (const [x0, x1] of [[ox, 26], [ox + w, 334]] as const) {
    const f = g.createLinearGradient(x0, 0, x1, 0);
    f.addColorStop(0, 'rgba(6,3,18,.75)');
    f.addColorStop(1, 'rgba(6,3,18,0)');
    g.fillStyle = f;
    g.fillRect(Math.min(x0, x1), oz, Math.abs(x1 - x0), h);
  }
  return c;
}

function crack(g: Ctx, d: Dice, x: number, y: number, n: number): void {
  let a = d.range(0, Math.PI * 2);
  g.beginPath();
  g.moveTo(x, y);
  for (let i = 0; i < n; i++) {
    a += d.range(-0.8, 0.8);
    x += Math.cos(a) * d.range(3, 9);
    y += Math.sin(a) * d.range(3, 9);
    g.lineTo(x, y);
  }
  g.stroke();
}

function paintMarks(g: Ctx, theme: Theme): void {
  const white = '#c4bedb';
  g.lineCap = 'butt';
  // 紅線：台灣路邊禁停
  g.fillStyle = '#ff3e58';
  g.fillRect(11, -40, 4.6, 760);
  g.fillRect(344.4, -40, 4.6, 760);
  // 門口的斑馬線
  g.fillStyle = white;
  for (let x = 34; x < 330; x += 32) g.fillRect(x, 16, 17, 46);
  g.fillRect(30, 74, 300, 6);
  // 中間的黃虛線
  g.fillStyle = '#ffc93a';
  for (let y = 104; y < 330; y += 50) g.fillRect(177.5, y, 5, 27);
  // 路面大字，照路上的比例拉長
  g.fillStyle = white;
  g.save();
  g.translate(180, 446);
  g.scale(1, 1.22);
  g.font = `400 118px ${DISPLAY}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(theme.road, 0, 0);
  g.restore();
  // 兩邊的直行箭頭
  for (const x of [76, 284]) {
    g.beginPath();
    g.moveTo(x, 356);
    g.lineTo(x + 13, 384);
    g.lineTo(x + 4.5, 384);
    g.lineTo(x + 4.5, 440);
    g.lineTo(x - 4.5, 440);
    g.lineTo(x - 4.5, 384);
    g.lineTo(x - 13, 384);
    g.fill();
  }
  // 機車停等區的框
  g.strokeStyle = white;
  g.lineWidth = 4;
  g.strokeRect(34, 548, 292, 66);
  g.fillRect(30, 536, 300, 6);
}

function manhole(g: Ctx, x: number, y: number, r: number): void {
  g.fillStyle = '#17152a';
  g.beginPath();
  g.arc(x, y, r + 2, 0, 7);
  g.fill();
  g.fillStyle = '#5f5c78';
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
  g.strokeStyle = '#25223c';
  g.lineWidth = 1.5;
  for (let i = 1; i < 4; i++) {
    g.beginPath();
    g.arc(x, y, (r * i) / 4, 0, 7);
    g.stroke();
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.beginPath();
    g.moveTo(x + Math.cos(a) * r * 0.25, y + Math.sin(a) * r * 0.25);
    g.lineTo(x + Math.cos(a) * r * 0.94, y + Math.sin(a) * r * 0.94);
    g.stroke();
  }
}

function drain(g: Ctx, x: number, y: number): void {
  g.fillStyle = '#6a6786';
  g.fillRect(x - 5, y, 10, 40);
  g.fillStyle = '#0b0918';
  for (let i = 0; i < 9; i++) g.fillRect(x - 3.6, y + 3 + i * 4, 7.2, 2.2);
}

function litter(g: Ctx, d: Dice): void {
  const colors = ['#d8d2ee', '#c9b48a', '#ff6f8e', '#7fd6ff', '#ffd75e'];
  for (let i = 0; i < 42; i++) {
    const side = d.next() < 0.6;
    const x = side ? (d.next() < 0.5 ? d.range(18, 60) : d.range(300, 342)) : d.range(20, 340);
    g.save();
    g.translate(x, d.range(60, 620));
    g.rotate(d.range(0, 6));
    g.fillStyle = 'rgba(5,3,14,.5)';
    g.fillRect(0.8, 1, 7, 4.6);
    g.fillStyle = colors[Math.floor(d.next() * colors.length)]!;
    g.globalAlpha = 0.75;
    if (d.next() < 0.5) g.fillRect(0, 0, d.range(3, 7), d.range(2, 4.6));
    else {
      g.beginPath();
      g.ellipse(0, 0, 3.4, 1.5, 0, 0, 7);
      g.fill();
    }
    g.restore();
  }
}

/** 哪裡會積水：很小一張，邊緣的細節交給 shader 用雜訊補 */
export function paintWet(seed: number): HTMLCanvasElement {
  const { x: ox, z: oz, w, h } = ROAD_AREA;
  const s = 0.25;
  const [c, g] = sheet(w * s, h * s);
  const d = dice(seed + 7);
  g.fillStyle = '#2a2a2a';
  g.fillRect(0, 0, c.width, c.height);
  g.setTransform(s, 0, 0, s, -ox * s, -oz * s);
  g.globalCompositeOperation = 'lighter';
  const puddle = (x: number, y: number, r: number, k: number) => {
    g.save();
    g.translate(x, y);
    g.scale(1, k);
    const f = g.createRadialGradient(0, 0, 0, 0, 0, r);
    f.addColorStop(0, 'rgba(255,255,255,.85)');
    f.addColorStop(0.55, 'rgba(255,255,255,.42)');
    f.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = f;
    g.fillRect(-r, -r, r * 2, r * 2);
    g.restore();
  };
  // 路邊低，水都往兩側積
  for (let i = 0; i < 9; i++) puddle(d.next() < 0.5 ? d.range(4, 60) : d.range(300, 356), d.range(20, 640), d.range(40, 84), d.range(0.9, 1.9));
  for (let i = 0; i < 7; i++) puddle(d.range(80, 280), d.range(60, 640), d.range(34, 70), d.range(0.45, 0.9));
  puddle(180, 40, 110, 0.5);
  return c;
}

export interface Glow {
  x: number;
  z: number;
  r: number;
  color: string;
  /** 0–1 */
  a: number;
}

/** 從上往下看的燈光分布：招牌把地面和路過的人染成什麼顏色 */
export function paintLight(glows: Glow[]): HTMLCanvasElement {
  const s = 0.25;
  const { x: ox, z: oz, w, h } = LIGHT_AREA;
  const [c, g] = sheet(w * s, h * s);
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  g.setTransform(s, 0, 0, s, -ox * s, -oz * s);
  g.globalCompositeOperation = 'lighter';
  for (const l of glows) {
    const f = g.createRadialGradient(l.x, l.z, 0, l.x, l.z, l.r);
    f.addColorStop(0, l.color);
    f.addColorStop(0.45, l.color + '80');
    f.addColorStop(1, l.color + '00');
    g.globalAlpha = l.a;
    g.fillStyle = f;
    g.fillRect(l.x - l.r, l.z - l.r, l.r * 2, l.r * 2);
  }
  return c;
}

/** 招牌貼圖：一張大圖裝下整條街 */
export const SIGNS = { w: 2048, h: 1024, tall: { w: 160, h: 512, n: 8 } } as const;

export interface Tile {
  x: number;
  y: number;
  w: number;
  h: number;
}
export const TILE = {
  safe: { x: 0, y: 520, w: 760, h: 232 },
  board: { x: 768, y: 520, w: 560, h: 232 },
  vending: { x: 1336, y: 520, w: 220, h: 380 },
  shutter: { x: 1564, y: 520, w: 480, h: 380 },
  windows: { x: 0, y: 760, w: 640, h: 256 },
  posters: { x: 1290, y: 0, w: 380, h: 250 },
  shop: { x: 648, y: 760, w: 680, h: 256 },
  hazard: { x: 1290, y: 260, w: 700, h: 60 },
} satisfies Record<string, Tile>;

export function tallTile(i: number): Tile {
  return { x: i * SIGNS.tall.w, y: 0, w: SIGNS.tall.w, h: SIGNS.tall.h };
}

function neonText(g: Ctx, text: string, x: number, y: number, size: number, color: string): void {
  g.font = `400 ${size}px ${DISPLAY}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  // 光暈交給後製的泛光，這裡只留一圈很淡的，字的筆畫才不會糊掉
  g.save();
  g.shadowColor = color;
  g.shadowBlur = size * 0.1;
  g.fillStyle = color;
  g.fillText(text, x, y);
  g.restore();
  g.fillStyle = '#ffffff';
  g.globalAlpha = 0.38;
  g.fillText(text, x, y);
  g.globalAlpha = 1;
}

export function paintSigns(theme: Theme, seed: number): HTMLCanvasElement {
  const [c, g] = sheet(SIGNS.w, SIGNS.h);
  const d = dice(seed + 31);
  g.fillStyle = '#05030c';
  g.fillRect(0, 0, c.width, c.height);
  theme.signs.forEach(([text, color], i) => tallSign(g, tallTile(i), text, color, i));
  board(g, TILE.safe, '安全屋', '#ffffff', true);
  board(g, TILE.board, theme.board[0], theme.board[1], false);
  vending(g, d);
  shutter(g, theme);
  windows(g, d);
  posters(g, d);
  shop(g, d, theme);
  const { x, y, w, h } = TILE.hazard;
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.fillStyle = '#ffc21f';
  g.fillRect(x, y, w, h);
  g.fillStyle = '#17111f';
  for (let i = -2; i < 18; i++) {
    g.beginPath();
    g.moveTo(x + i * 44, y + h);
    g.lineTo(x + i * 44 + 22, y + h);
    g.lineTo(x + i * 44 + 22 + h, y);
    g.lineTo(x + i * 44 + h, y);
    g.fill();
  }
  g.restore();
  return c;
}

/** 直式招牌：燈箱（整塊亮、字是深色）和霓虹（字亮、底是暗的）交錯 */
function tallSign(g: Ctx, t: Tile, text: string, color: string, i: number): void {
  const m = 7;
  const box = i % 3 === 1;
  g.save();
  g.translate(t.x, t.y);
  const f = g.createLinearGradient(0, 0, 0, t.h);
  if (box) {
    f.addColorStop(0, color);
    f.addColorStop(0.5, '#ffffff');
    f.addColorStop(1, color);
  } else {
    f.addColorStop(0, '#150b26');
    f.addColorStop(1, '#0a0616');
  }
  g.fillStyle = f;
  g.beginPath();
  g.roundRect(m, m, t.w - m * 2, t.h - m * 2, 14);
  g.fill();
  g.lineWidth = 9;
  g.strokeStyle = box ? '#1a1030' : color;
  g.shadowColor = color;
  g.shadowBlur = box ? 0 : 20;
  g.stroke();
  g.shadowBlur = 0;
  const step = (t.h - 60) / text.length;
  const size = Math.min(t.w * 0.74, step * 0.94);
  [...text].forEach((ch, k) => {
    const y = 34 + step * (k + 0.5);
    if (box) {
      g.font = `400 ${size}px ${DISPLAY}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = i % 2 ? '#c4123c' : '#1b1440';
      g.fillText(ch, t.w / 2, y);
    } else neonText(g, ch, t.w / 2, y, size, color);
  });
  g.restore();
}

function board(g: Ctx, t: Tile, text: string, color: string, safe: boolean): void {
  g.save();
  g.translate(t.x, t.y);
  g.fillStyle = '#0d0718';
  g.beginPath();
  g.roundRect(6, 6, t.w - 12, t.h - 12, 22);
  g.fill();
  g.lineWidth = 12;
  g.strokeStyle = color;
  g.stroke();
  g.lineWidth = 3;
  g.beginPath();
  g.roundRect(24, 24, t.w - 48, t.h - 48, 12);
  g.stroke();
  neonText(g, text, t.w / 2, t.h / 2 + 6, safe ? 158 : Math.min(150, (t.w - 90) / text.length), color);
  g.restore();
}

function vending(g: Ctx, d: Dice): void {
  const t = TILE.vending;
  g.save();
  g.translate(t.x, t.y);
  g.fillStyle = '#e9f4ff';
  g.fillRect(0, 0, t.w, t.h);
  g.fillStyle = '#2f7dff';
  g.fillRect(0, 0, t.w, 46);
  g.font = `400 32px ${DISPLAY}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff';
  g.fillText('冰涼飲料', t.w / 2, 25);
  const colors = ['#ff3b5c', '#ffb22e', '#29c4ff', '#4ddf8f', '#a56bff', '#ff7fc0'];
  for (let r = 0; r < 3; r++) {
    g.fillStyle = '#c9d9ee';
    g.fillRect(10, 58 + r * 78, t.w - 20, 70);
    for (let k = 0; k < 6; k++) {
      g.fillStyle = colors[Math.floor(d.next() * colors.length)]!;
      g.fillRect(17 + k * 32, 66 + r * 78, 24, 44);
      g.fillStyle = 'rgba(255,255,255,.65)';
      g.fillRect(20 + k * 32, 70 + r * 78, 6, 34);
      g.fillStyle = '#ff4d5e';
      g.fillRect(23 + k * 32, 116 + r * 78, 12, 7);
    }
  }
  g.fillStyle = '#1b2036';
  g.fillRect(16, 312, t.w - 32, 46);
  g.restore();
}

/** 拉下來的鐵捲門，上面有噴漆 */
function shutter(g: Ctx, theme: Theme): void {
  const t = TILE.shutter;
  g.save();
  g.translate(t.x, t.y);
  g.beginPath();
  g.rect(0, 0, t.w, t.h);
  g.clip();
  for (let y = 0; y < t.h; y += 14) {
    const f = g.createLinearGradient(0, y, 0, y + 14);
    f.addColorStop(0, '#6c6a8c');
    f.addColorStop(0.7, '#3c3958');
    f.addColorStop(1, '#17142a');
    g.fillStyle = f;
    g.fillRect(0, y, t.w, 14);
  }
  g.translate(t.w / 2, t.h / 2);
  g.rotate(-0.12);
  g.font = `400 132px ${DISPLAY}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = 22;
  g.strokeStyle = '#12091f';
  g.strokeText('快跑', 0, 0);
  g.lineWidth = 9;
  g.strokeStyle = '#ffffff';
  g.strokeText('快跑', 0, 0);
  const f = g.createLinearGradient(0, -60, 0, 60);
  f.addColorStop(0, theme.signs[2]![1]);
  f.addColorStop(1, theme.signs[0]![1]);
  g.fillStyle = f;
  g.fillText('快跑', 0, 0);
  g.restore();
}

/** 老公寓的窗戶和鐵窗，有的亮有的暗 */
function windows(g: Ctx, d: Dice): void {
  const t = TILE.windows;
  for (let i = 0; i < 4; i++) {
    const x = t.x + i * 160;
    const lit = d.next();
    g.fillStyle = '#231a3c';
    g.fillRect(x, t.y, 160, t.h);
    const f = g.createLinearGradient(0, t.y, 0, t.y + t.h);
    f.addColorStop(0, lit < 0.45 ? '#ffd68a' : lit < 0.7 ? '#7fd8ff' : '#1a1836');
    f.addColorStop(1, lit < 0.45 ? '#e07a2e' : lit < 0.7 ? '#2a6cc4' : '#100d24');
    g.fillStyle = f;
    g.fillRect(x + 14, t.y + 22, 132, 190);
    if (lit < 0.45 && d.next() < 0.6) {
      // 窗邊有個影子在看
      g.fillStyle = 'rgba(30,10,30,.85)';
      g.beginPath();
      g.arc(x + 96, t.y + 118, 24, 0, 7);
      g.fill();
      g.fillRect(x + 66, t.y + 138, 60, 76);
    }
    g.strokeStyle = '#171029';
    g.lineWidth = 7;
    g.strokeRect(x + 14, t.y + 22, 132, 190);
    g.beginPath();
    g.moveTo(x + 80, t.y + 22);
    g.lineTo(x + 80, t.y + 212);
    g.stroke();
    g.lineWidth = 4;
    for (let k = 1; k < 6; k++) {
      g.beginPath();
      g.moveTo(x + 4, t.y + 22 + k * 32);
      g.lineTo(x + 156, t.y + 22 + k * 32);
      g.stroke();
    }
  }
}

function posters(g: Ctx, d: Dice): void {
  const t = TILE.posters;
  const list = [['尋人', '#fff4d6', '#c4123c'], ['出租', '#ffe14d', '#1b1440'], ['小心', '#ff4d5e', '#ffffff']] as const;
  list.forEach(([text, bg, ink], i) => {
    const x = t.x + i * 126 + 4;
    g.fillStyle = bg;
    g.fillRect(x, t.y + 4, 118, t.h - 8);
    g.fillStyle = ink;
    g.font = `400 50px ${DISPLAY}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, x + 59, t.y + 42);
    g.fillRect(x + 22, t.y + 78, 74, 74);
    for (let k = 0; k < 4; k++) g.fillRect(x + 12, t.y + 170 + k * 16, d.range(50, 92), 7);
  });
}

/** 還亮著的店面：貨架剪影 */
function shop(g: Ctx, d: Dice, theme: Theme): void {
  const t = TILE.shop;
  const f = g.createLinearGradient(0, t.y, 0, t.y + t.h);
  f.addColorStop(0, '#fff1c4');
  f.addColorStop(0.5, theme.kind === 'garage' ? '#b8ffe0' : '#ffc06a');
  f.addColorStop(1, theme.kind === 'garage' ? '#2f8f7a' : '#c4531c');
  g.fillStyle = f;
  g.fillRect(t.x, t.y, t.w, t.h);
  g.fillStyle = 'rgba(40,14,34,.9)';
  for (let r = 0; r < 3; r++) {
    const y = t.y + 78 + r * 62;
    g.fillRect(t.x, y, t.w, 7);
    for (let x = t.x + 8; x < t.x + t.w - 30; ) {
      const w = d.range(12, 34);
      const h = d.range(16, 46);
      g.fillRect(x, y - h, w, h);
      x += w + d.range(4, 14);
    }
  }
  g.fillStyle = '#1a1030';
  for (const k of [0, 0.25, 0.5, 0.75, 1]) g.fillRect(t.x + k * (t.w - 12), t.y, 12, t.h);
}
