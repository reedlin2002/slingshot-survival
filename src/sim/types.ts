import type { EnemyKind, HeroKind, PropKind, UpgradeId } from '../config.ts';

/**
 * 唯一的輸入格式：誰、角度。以後連線也只要傳這個。
 *
 * - 發射：who = 輪到的人，angle = 彈出去的方向
 * - 急轉：who = 正在飛的人，angle = 新的方向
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
  /** 鉤手：再幾輪會抓人 */
  timer: number;
  /** 鉤手：從第幾輪開始倒數（整局累計），同一輪內不扣 */
  timerSince: number;
  /** 鉤手：抓著誰，−1 = 沒有 */
  holding: number;
  /** 被撞飛的速度 */
  vx: number;
  vy: number;
  /** 還要暈幾輪 */
  stun: number;
  /** 被貫穿後幾步內不會再被撞第二下 */
  guard: number;
}

/** 場景機關 */
export interface Prop {
  id: number;
  kind: PropKind;
  x: number;
  y: number;
  /** 變電箱：還要幾輪才能再用 */
  wait: number;
  /** 瓦斯桶：爆掉了 */
  gone: boolean;
}

/** 等著引爆的爆炸。先排隊再一個一個處理，連鎖爆炸才不會亂。 */
export interface Blast {
  x: number;
  y: number;
  radius: number;
  enemyDamage: number;
  heroDamage: number;
  /** burster = 爆裂者，gas = 瓦斯桶，bomb = 強化的小爆炸 */
  source: 'burster' | 'gas' | 'bomb';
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
  /** 初速，急轉和輪胎堆的加速都照這個算 */
  launchSpeed: number;
  /** 還剩幾次急轉、已經轉了幾次 */
  turns: number;
  turned: number;
  /** 還有幾步是貫穿狀態 */
  pierce: number;
  /** 下一次撞到敵人的傷害倍率 */
  nextHit: number;
  /** 角色已經停了，只剩被撞飛的敵人還在滑 */
  done: boolean;
  /** 撞到敵人幾次，被撞飛的敵人撞到別隻也算 */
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

export type HurtSource = 'bite' | 'blast' | 'punch' | 'drain';
/** move = 急轉的效果，bump = 被撞飛的敵人撞到，slam = 撞飛後撞牆，shock = 變電箱 */
export type HitSource = 'skill' | 'blast' | 'spark' | 'move' | 'bump' | 'slam' | 'shock';

export type GameEvent =
  | { t: 'room'; room: number }
  | { t: 'turn'; who: number }
  | { t: 'skip'; who: number; status: HeroStatus }
  | { t: 'launch'; who: number }
  /** 急轉；radius 是效果範圍，0 = 沒有範圍 */
  | { t: 'turnShot'; who: number; kind: HeroKind; x: number; y: number; angle: number; radius: number }
  /** 多了一次急轉 */
  | { t: 'charge'; turns: number }
  /** 被撞飛的敵人撞到另一隻 */
  | { t: 'bump'; x: number; y: number; combo: number }
  | { t: 'stun'; enemy: number }
  /** 機關被觸發；targets 是變電箱電到的敵人 */
  | { t: 'prop'; prop: number; kind: PropKind; x: number; y: number; targets: { x: number; y: number }[] }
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
  /** 被抓的人得救；by 是 −1 代表不是我方那一發救的 */
  | { t: 'rescue'; who: number; by: number }
  /** 鉤手把人拉過去：from 是原本的位置 */
  | { t: 'grab'; who: number; enemy: number; fromX: number; fromY: number }
  | { t: 'scream'; who: number }
  /** 巨漢把人打飛：from 是原本的位置 */
  | { t: 'knock'; who: number; enemy: number; fromX: number; fromY: number }
  | { t: 'blast'; x: number; y: number; radius: number; source: Blast['source'] }
  | { t: 'stop'; who: number }
  | { t: 'enter'; who: number }
  | { t: 'spawn'; enemy: number; kind: EnemyKind }
  /** 下一輪有屍潮，從 edge 那一邊來 */
  | { t: 'warn'; edge: Edge }
  | { t: 'horde'; edge: Edge; count: number }
  /** 開始停止生怪 */
  | { t: 'relief' }
  | { t: 'door' }
  /** 強化：從 (x, y) 電到這些敵人 */
  | { t: 'spark'; x: number; y: number; targets: { x: number; y: number }[] }
  | { t: 'clear'; room: number }
  | { t: 'offer'; cards: UpgradeId[] }
  | { t: 'pick'; id: UpgradeId }
  | { t: 'over'; result: 'win' | 'lose' };

/** 場地的哪一邊 */
export type Edge = 'top' | 'right' | 'bottom' | 'left';

export interface Director {
  /** 最近一次算出來的壓力，0–100 */
  pressure: number;
  /** 上一次屍潮在第幾輪來（每間重算），0 = 還沒來過 */
  lastHorde: number;
  /** 預告中的屍潮會在第幾輪來，0 = 沒有預告 */
  hordeAt: number;
  /** 屍潮從哪一邊來 */
  hordeEdge: Edge;
  /** 停止生怪到第幾輪（含），0 = 沒停過 */
  reliefUntil: number;
}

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
  props: Prop[];
  nextId: number;
  shot: Shot | null;
  blasts: Blast[];
  /** 這一輪的尖叫要多引來幾隻殭屍 */
  screams: number;
  director: Director;
  /** 每種強化拿了幾張 */
  upgrades: Record<UpgradeId, number>;
  /** 三選一的牌面 */
  offer: UpgradeId[];
  stats: Stats;
  result: 'win' | 'lose' | null;
  /** 這一步發生的事，給畫面和音效用。每一步開頭清空。 */
  events: GameEvent[];
  /** 試射時不記事件 */
  quiet: boolean;
}
