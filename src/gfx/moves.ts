import type { HeroKind } from '../config.ts';
import type { Pose } from './rig.ts';

/**
 * 角色的動作，全部用算式擺，沒有動畫檔。
 * t 是秒，seed 讓每個人不要同步。每個函式只改姿勢，位置和方向由 view 決定。
 */

const TAU = Math.PI * 2;

export function reset(p: Pose): void {
  for (const j of Object.values(p)) {
    j.rx = j.ry = j.rz = j.x = j.y = j.z = 0;
    j.sx = j.sy = j.sz = 1;
  }
}

/** 0→1→0 */
const bump = (k: number) => Math.sin(Math.min(1, Math.max(0, k)) * Math.PI);

function blink(p: Pose, t: number, seed: number): void {
  const k = (t * 0.31 + seed * 0.37) % 1;
  if (k < 0.035) p.eyes!.sy = 0.12;
}

/** 站著：每個人有自己的架勢 */
export function heroIdle(p: Pose, kind: HeroKind, t: number, seed: number, eager: number): void {
  const speed = 2.6 + eager * 3;
  const w = Math.sin(t * speed + seed * 2);
  p.body!.y = w * 0.6 + eager * Math.abs(Math.sin(t * speed)) * 2.2;
  p.body!.sy = 1 + w * 0.02;
  p.head!.rz = Math.sin(t * 1.4 + seed) * 0.05;
  p.head!.rx = w * 0.03;
  if (kind === 'boxer') {
    // 拳擊架勢，兩手輪流晃
    p.armL!.rx = -1.45 + w * 0.12;
    p.armR!.rx = -1.3 - w * 0.12;
    p.armL!.rz = 0.32;
    p.armR!.rz = -0.32;
    p.body!.rz = Math.sin(t * speed * 0.5 + seed) * 0.05;
    p.legL!.rx = 0.12;
    p.legR!.rx = -0.12;
  } else if (kind === 'courier') {
    p.armL!.rx = 0.12 + w * 0.08;
    p.armR!.rx = -0.12 - w * 0.08;
    p.armL!.rz = -0.24;
    p.armR!.rz = 0.24;
    // 腳尖一直打拍子
    p.legR!.rx = -Math.max(0, Math.sin(t * 7 + seed)) * 0.24;
  } else if (kind === 'worker') {
    p.armL!.rz = -0.3;
    p.armR!.rx = -0.28 + w * 0.05;
    p.armR!.rz = 0.2;
  } else {
    p.armL!.rx = -0.62 + w * 0.07;
    p.armR!.rx = -0.62 - w * 0.07;
    p.armL!.rz = -0.16;
    p.armR!.rz = 0.16;
  }
  blink(p, t, seed);
}

/** 拉弓：往後縮、蹲低，拉越滿抖越兇 */
export function heroLoad(p: Pose, t: number, pull: number): void {
  const shake = Math.sin(t * 60) * 0.03 * pull;
  p.body!.y = -3.4 * pull;
  p.body!.rx = 0.42 * pull;
  p.body!.rz = shake;
  p.head!.rx = -0.4 * pull;
  p.armL!.rx = 0.95 * pull;
  p.armR!.rx = 0.95 * pull;
  p.armL!.rz = -0.4 * pull;
  p.armR!.rz = 0.4 * pull;
  p.legL!.rx = 0.5 * pull;
  p.legR!.rx = -0.5 * pull;
  p.eyes!.sy = 1 - 0.35 * pull;
}

/** 飛行：整個人趴平往前衝，招牌動作各不相同 */
export function heroFly(p: Pose, kind: HeroKind, t: number, seed: number): void {
  const w = Math.sin(t * 24 + seed);
  p.head!.rx = -0.95;
  p.legL!.rx = 0.25 + w * 0.16;
  p.legR!.rx = 0.25 - w * 0.16;
  if (kind === 'boxer') {
    p.armR!.rx = -3.05;
    p.armR!.y = 3;
    p.armR!.sx = p.armR!.sy = p.armR!.sz = 1.18;
    p.armL!.rx = 0.5;
  } else if (kind === 'courier') {
    p.armL!.rx = 0.72;
    p.armR!.rx = 0.72;
    p.armL!.rz = -0.35;
    p.armR!.rz = 0.35;
  } else if (kind === 'worker') {
    p.armR!.rx = -2.6;
    p.armL!.rx = -2.7;
    p.armL!.rz = 0.3;
  } else {
    p.armL!.rx = -2.85;
    p.armR!.rx = -2.85;
    p.armL!.rz = -0.2;
    p.armR!.rz = 0.2;
  }
}

/** 舉手歡呼 */
export function heroCheer(p: Pose, t: number, seed: number): void {
  const h = Math.abs(Math.sin(t * 6 + seed));
  p.body!.y = h * 7;
  p.legL!.y = p.legR!.y = h * 7;
  p.legL!.rx = -h * 0.4;
  p.legR!.rx = h * 0.4;
  p.armL!.rx = p.armR!.rx = -2.9;
  p.armL!.rz = -0.35 + Math.sin(t * 12) * 0.12;
  p.armR!.rz = 0.35 - Math.sin(t * 12) * 0.12;
  p.head!.rx = -0.15;
}

/** 被抓：吊起來拚命掙扎 */
export function heroGrabbed(p: Pose, t: number, seed: number): void {
  const a = Math.sin(t * 13 + seed);
  const b = Math.sin(t * 17 + seed * 2);
  p.armL!.rx = -2.5 + a * 0.5;
  p.armR!.rx = -2.5 - b * 0.5;
  p.armL!.rz = -0.5;
  p.armR!.rz = 0.5;
  p.legL!.rx = a * 0.8;
  p.legR!.rx = -a * 0.8;
  p.head!.rz = b * 0.16;
  p.body!.rz = a * 0.09;
  p.eyes!.sx = p.eyes!.sy = 1.22;
}

/** 倒地：躺平，只剩胸口在動 */
export function heroDown(p: Pose, t: number, seed: number, dead: boolean): void {
  p.armL!.rz = -1.25;
  p.armR!.rz = 1.25;
  p.legL!.rz = -0.2;
  p.legR!.rz = 0.2;
  p.eyes!.sy = 0.14;
  if (!dead) p.body!.sz = 1 + Math.sin(t * 2.4 + seed) * 0.05;
}

/** 殭屍站著晃 */
export function undeadIdle(p: Pose, t: number, seed: number): void {
  const w = Math.sin(t * 1.9 + seed * 1.7);
  p.body!.rz = w * 0.07;
  p.body!.rx = 0.12;
  p.head!.rz = 0.16 * Math.sin(seed * 5) + Math.sin(t * 1.3 + seed) * 0.1;
  p.armL!.rx = -1.3 + w * 0.12;
  p.armR!.rx = -1.1 - w * 0.12;
  p.armL!.rz = 0.08;
  p.armR!.rz = -0.08;
  if (Math.sin(t * 0.9 + seed * 3) > 0.96) p.head!.ry = Math.sin(t * 40) * 0.2;
}

/** 拖著腳走；k 是走路的相位 */
export function undeadWalk(p: Pose, k: number): void {
  const w = Math.sin(k * TAU);
  p.legL!.rx = w * 0.75;
  p.legR!.rx = -w * 0.55;
  p.body!.y = Math.abs(Math.cos(k * TAU)) * 1.7;
  p.body!.rz = w * 0.15;
  p.body!.rx = 0.22;
  p.head!.rz = -w * 0.16;
  p.armL!.rx = -1.5 + w * 0.2;
  p.armR!.rx = -1.35 - w * 0.2;
}

/** 往前撲一下；k 0→1 */
export function undeadBite(p: Pose, k: number): void {
  const b = bump(k);
  p.body!.rx = 0.1 + b * 0.62;
  p.head!.rx = -b * 0.6;
  p.armL!.rx = -1.3 - b * 0.9;
  p.armR!.rx = -1.3 - b * 0.9;
  p.head!.sx = p.head!.sy = p.head!.sz = 1 + b * 0.2;
}

/** 被電暈：全身抖、頭垂著 */
export function undeadStun(p: Pose, t: number, seed: number): void {
  p.head!.rx = 0.5;
  p.head!.rz = Math.sin(t * 3 + seed) * 0.32;
  p.armL!.rx = -0.12 + Math.sin(t * 50) * 0.08;
  p.armR!.rx = -0.12 - Math.sin(t * 46) * 0.08;
  p.body!.rz = Math.sin(t * 3 + seed) * 0.12;
}

/** 被撞飛：四肢張開 */
export function undeadThrown(p: Pose, t: number, seed: number): void {
  p.armL!.rx = -2.6 + Math.sin(t * 30 + seed) * 0.4;
  p.armR!.rx = -2.3 - Math.sin(t * 27 + seed) * 0.4;
  p.armL!.rz = -0.7;
  p.armR!.rz = 0.7;
  p.legL!.rx = -0.8;
  p.legR!.rx = -0.4;
  p.head!.rx = -0.4;
}

/** 爆裂者：肚子一脹一縮，快爆的時候變很快 */
export function bursterPulse(p: Pose, t: number, seed: number, hot: boolean): void {
  const rate = hot ? 19 : 4.2;
  const w = Math.sin(t * rate + seed);
  const s = 1 + (hot ? 0.09 : 0.045) * w;
  p.body!.sx = p.body!.sz = s;
  p.body!.sy = 1 - (s - 1) * 0.7;
  p.armL!.rx = -0.4 + w * 0.2;
  p.armR!.rx = -0.4 - w * 0.2;
  p.armL!.rz = -0.8;
  p.armR!.rz = 0.8;
  p.head!.y = w * 1.2;
}

/** 鉤手：左右慢慢晃，要出手前把鉤子舉起來 */
export function grapplerSway(p: Pose, t: number, seed: number, ready: number, holding: boolean): void {
  const w = Math.sin(t * 1.5 + seed);
  p.body!.rz = w * 0.045;
  p.head!.ry = Math.sin(t * 0.8 + seed) * 0.32;
  p.eyes!.sy = 1 + Math.sin(t * 2.2) * 0.14;
  p.armL!.rx = -0.75 + w * 0.14;
  p.armL!.rz = -0.24;
  if (holding) {
    p.armR!.rx = -1.5 + Math.sin(t * 9) * 0.05;
    p.armR!.rz = 0.1;
    p.head!.ry = 0;
  } else {
    p.armR!.rx = -0.4 - ready * 2.2 + Math.sin(t * 2.4) * 0.12;
    p.armR!.rz = 0.24 + ready * 0.3;
  }
}

export function giantIdle(p: Pose, t: number): void {
  const w = Math.sin(t * 1.7);
  p.body!.sy = 1 + w * 0.022;
  p.body!.rx = 0.12;
  p.head!.rz = Math.sin(t * 0.9) * 0.08;
  p.armL!.rx = -0.3 + w * 0.07;
  p.armL!.rz = -0.16;
  p.armR!.rx = -0.42 - w * 0.05;
  p.armR!.rz = 0.2;
}

export function giantWalk(p: Pose, k: number): void {
  const w = Math.sin(k * TAU);
  p.legL!.rx = w * 0.5;
  p.legR!.rx = -w * 0.5;
  p.body!.rz = w * 0.11;
  p.body!.y = Math.abs(Math.cos(k * TAU)) * 3;
}

/** 巨漢揮紅綠燈：先高舉再砸下來 */
export function giantSwing(p: Pose, k: number): void {
  const up = Math.min(1, k / 0.35);
  const down = Math.max(0, Math.min(1, (k - 0.35) / 0.16));
  p.armR!.rx = -0.42 - up * 2.1 + down * 2.2;
  p.body!.rx = 0.12 - up * 0.2 + down * 0.44;
  p.head!.rx = down * 0.2;
}
