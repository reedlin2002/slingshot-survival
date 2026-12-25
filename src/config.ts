/**
 * 所有數值都放在這個檔案。
 *
 * - CONFIG：遊戲規則。改完先跑 `npm run sim` 看勝率表，再跑 `npm test`。
 * - FEEL：手感與畫面節奏。不影響勝負，改完直接看畫面。
 *
 * 單位：長度是場地座標（場地 360×560），速度是「每秒幾單位」，時間沒特別寫就是秒。
 */

export type HeroKind = 'boxer' | 'courier' | 'worker' | 'nurse';
export type EnemyKind = 'zombie' | 'burster' | 'grappler' | 'giant';

export const CONFIG = {
  /** 模擬固定每秒 120 步 */
  stepsPerSecond: 120,

  field: { w: 360, h: 560 },

  hero: {
    radius: 16,
    maxHp: 100,
  },

  /** 初速／碰撞傷害 */
  heroes: {
    boxer: { speed: 1000, damage: 16 },
    courier: { speed: 1160, damage: 11 },
    worker: { speed: 920, damage: 20 },
    nurse: { speed: 1000, damage: 10 },
  } satisfies Record<HeroKind, { speed: number; damage: number }>,

  shot: {
    /** 每秒減速多少 */
    decel: 420,
    /** 打死穿過去：減速 1% */
    killSlow: 0.01,
    /** 沒打死彈開：減速 4% */
    bounceSlow: 0.04,
    /** 每多一次連擊，傷害 +5%，最多 +100% */
    comboBonus: 0.05,
    comboBonusMax: 1,
  },

  enemies: {
    zombie: { radius: 13, hp: 19, hpPerRoom: 1 },
  },
};

export const FEEL = {
  /** 拖不到這個距離（螢幕 px）就取消 */
  dragMin: 24,

  /** 命中停格（毫秒） */
  hitStop: { hit: 40, kill: 50, heavy: 60 },

  /** 螢幕晃動：強度（場地單位）與衰減時間（毫秒） */
  shake: { hit: 2.2, kill: 3.6, heavy: 8, wall: 0.8, decay: 220 },

  /** 拖尾保留多久（毫秒） */
  trail: 260,

  /** 傷害數字停留多久（毫秒） */
  number: 700,
};
