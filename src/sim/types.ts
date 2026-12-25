import type { EnemyKind, HeroKind } from '../config.ts';

/**
 * 唯一的輸入格式：誰、角度。以後連線也只要傳這個。
 *
 * - 發射：who = 輪到的人，angle = 彈出去的方向
 * - 提早關門：who = 已經進門的人（angle 不看）
 * - 三選一：angle = 第幾張（0、1、2），who 不看
 */
export interface Input {
  who: number;
  /** 弧度：0 = 右、π/2 = 下、−π/2 = 上 */
  angle: number;
}

export type Phase =
  /** 等輸入：發射，或讓門內的人關門 */
  | 'aim'
  /** 角色在飛 */
  | 'shot'
  /** 停下來喘口氣 */
  | 'settle'
  /** 輪到的人不能動，跳過發射 */
  | 'skip'
  /** 敵人移動 */
  | 'move'
  /** 敵人攻擊 */
  | 'act'
  /** 生怪 */
  | 'spawn'
  /** 這間過關，門關上 */
  | 'clear'
  /** 等輸入：強化三選一 */
  | 'pick'
  /** 整局結束 */
  | 'over';

export type HeroStatus = 'ready' | 'grabbed' | 'down' | 'dead' | 'inside';

export interface Hero {
  id: number;
  kind: HeroKind;
  x: number;
  y: number;
  hp: number;
  status: HeroStatus;
  /** 倒地後還剩幾輪可以救 */
  downLeft: number;
  /** 在第幾輪倒地（整局累計），倒下的那一輪不倒數 */
  downSince: number;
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
  /** 撞到敵人幾次 */
  combo: number;
  /** 撞牆（含障礙物）幾次 */
  walls: number;
  /** 所有反彈次數，預覽用 */
  bounces: number;
  /** 這一發已經觸發過誰的友情技 */
  used: boolean[];
  kills: number;
  damage: number;
  healed: number;
  /** 自己人受的傷 */
  friendlyDamage: number;
  rescued: number;
  revived: number;
  entered: boolean;
}

export type HurtSource = 'bite';
export type HitSource = 'skill';

export type GameEvent =
  | { t: 'room'; room: number }
  | { t: 'turn'; who: number }
  | { t: 'skip'; who: number; status: HeroStatus }
  | { t: 'launch'; who: number }
  | { t: 'wall'; x: number; y: number }
  /** 角色撞到敵人 */
  | { t: 'hit'; enemy: number; x: number; y: number; damage: number; combo: number; dead: boolean }
  /** 碰撞以外的傷害 */
  | { t: 'zap'; enemy: number; x: number; y: number; damage: number; dead: boolean; source: HitSource }
  | { t: 'kill'; enemy: number; kind: EnemyKind; x: number; y: number; last: boolean }
  | { t: 'skill'; who: number; kind: HeroKind; x: number; y: number; targets: { x: number; y: number }[] }
  | { t: 'heal'; who: number; amount: number }
  | { t: 'hurt'; who: number; damage: number; source: HurtSource }
  | { t: 'down'; who: number }
  | { t: 'dead'; who: number }
  | { t: 'revive'; who: number; by: number }
  | { t: 'stop'; who: number }
  | { t: 'enter'; who: number }
  | { t: 'spawn'; enemy: number; kind: EnemyKind }
  | { t: 'door' }
  | { t: 'clear'; room: number }
  | { t: 'over'; result: 'win' | 'lose' };

export interface Stats {
  kills: number;
  bestCombo: number;
  /** 救人次數：救出被抓的 + 扶起倒地的 */
  rescues: number;
}

export interface GameState {
  seed: number;
  rng: number;
  phase: Phase;
  /** 目前階段還剩幾步 */
  timer: number;
  /** 第幾間，1–5 */
  room: number;
  /** 這一間已經過了幾輪 */
  round: number;
  /** 整局累計幾輪 */
  totalRounds: number;
  /** 輪到誰 */
  turn: number;
  doorOpen: boolean;
  heroes: Hero[];
  enemies: Enemy[];
  nextId: number;
  shot: Shot | null;
  stats: Stats;
  result: 'win' | 'lose' | null;
  /** 這一步發生的事，給畫面和音效用。每一步開頭清空。 */
  events: GameEvent[];
  /** 試射時不記事件 */
  quiet: boolean;
}
