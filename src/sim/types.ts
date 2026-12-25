import type { EnemyKind, HeroKind } from '../config.ts';

/** 唯一的輸入格式：誰、角度。以後連線也只要傳這個。 */
export interface Input {
  who: number;
  /** 弧度：0 = 右、π/2 = 下、−π/2 = 上 */
  angle: number;
}

export type Phase =
  /** 等輸入：發射 */
  | 'aim'
  /** 角色在飛 */
  | 'shot';

export interface Hero {
  id: number;
  kind: HeroKind;
  x: number;
  y: number;
  hp: number;
}

export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
}

/** 在飛的角色：位置、單位方向、速率 */
export interface Mover {
  x: number;
  y: number;
  dx: number;
  dy: number;
  speed: number;
}

/** 一發的全部狀態與成績 */
export interface Shot extends Mover {
  who: number;
  /** 撞到殭屍幾次 */
  combo: number;
  /** 撞牆（含障礙物）幾次 */
  walls: number;
  /** 所有反彈次數，預覽用 */
  bounces: number;
  kills: number;
  damage: number;
}

export type GameEvent =
  | { t: 'launch'; who: number }
  | { t: 'wall'; x: number; y: number }
  | { t: 'hit'; enemy: number; x: number; y: number; damage: number; combo: number; dead: boolean }
  | { t: 'kill'; enemy: number; kind: EnemyKind; x: number; y: number; last: boolean }
  | { t: 'stop'; who: number };

export interface GameState {
  seed: number;
  rng: number;
  phase: Phase;
  turn: number;
  heroes: Hero[];
  enemies: Enemy[];
  nextId: number;
  shot: Shot | null;
  /** 這一步發生的事，給畫面和音效用。每一步開頭清空。 */
  events: GameEvent[];
  /** 試射時不記事件 */
  quiet: boolean;
}
