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

export type UpgradeId =
  | 'power'
  | 'wall'
  | 'speed'
  | 'skill'
  | 'rescue'
  | 'blast'
  | 'spark'
  | 'armor'
  | 'start'
  | 'bomb';

export type Obstacle =
  | { look: 'barrier' | 'scooter' | 'sign' | 'bench'; shape: 'rect'; x: number; y: number; w: number; h: number }
  | { look: 'lamp'; shape: 'circle'; x: number; y: number; r: number };

export interface RoomConfig {
  /** 撐過幾輪門才會開 */
  doorAfter: number;
  /** 特殊殭屍（鉤手、爆裂者）同時最多幾隻 */
  maxSpecials: number;
  /** 巨漢在第幾輪登場 */
  giantRound?: number;
  /** 障礙物。厚度別超過 26，不然站在上面的殭屍會打不到 */
  obstacles: Obstacle[];
}

export const CONFIG = {
  /** 模擬固定每秒 120 步 */
  stepsPerSecond: 120,

  field: { w: 360, h: 560 },

  /** 出口：上緣中央 */
  exit: { x: 180, w: 90 },

  hero: {
    radius: 16,
    maxHp: 100,
    /** 被扶起來時的血 */
    reviveHp: 30,
    /** 上一間沒進門的人，這一間的血 */
    returnHp: 30,
    /** 倒地後幾輪內沒人扶就死亡 */
    downRounds: 4,
    /** 開場站位：下緣，四個人平均排開 */
    startX: [72, 144, 216, 288],
    startY: 532,
  },

  /** 輪流的固定順序 */
  order: ['boxer', 'courier', 'worker', 'nurse'] as HeroKind[],

  /** 初速／碰撞傷害：友情技 */
  heroes: {
    boxer: { speed: 1000, damage: 16, skill: { radius: 90, damage: 30 } },
    courier: { speed: 1160, damage: 11, skill: { targets: 3, damage: 18 } },
    worker: { speed: 920, damage: 20, skill: { width: 28, damage: 32 } },
    nurse: { speed: 1000, damage: 10, skill: { heal: 10 } },
  },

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

  /**
   * 血 = hp + hpPerRoom × 第幾間。move 是每輪走多遠。
   * pushable 是敵人互相推擠時的份量：0 = 推不動。
   */
  enemies: {
    zombie: { radius: 13, hp: 19, hpPerRoom: 1, move: 45, pushable: 1, bite: 3, opening: 4, openingPerRoom: 1 },
    burster: {
      radius: 17,
      hp: 30,
      hpPerRoom: 0,
      move: 35,
      pushable: 1,
      blast: { radius: 80, enemyDamage: 40, heroDamage: 12 },
    },
    grappler: {
      radius: 17,
      hp: 185,
      hpPerRoom: 15,
      move: 0,
      pushable: 0,
      /** 抓得到多遠 */
      reach: 260,
      /** 出現幾輪後第一次抓人；放開後隔幾輪再抓 */
      firstGrab: 2,
      regrab: 3,
      /** 被抓的人每輪扣幾滴血、尖叫多引來幾隻殭屍 */
      drain: 15,
      scream: 4,
    },
    giant: {
      radius: 34,
      hp: 250,
      hpPerRoom: 0,
      move: 60,
      pushable: 0.1,
      punch: 15,
      knock: 160,
    },
  },

  director: {
    /** 新的敵人離人至少多遠 */
    spawnGap: 90,
    /** 場上最多幾隻 */
    maxEnemies: 34,
    /** 平時每輪平均生幾隻：base + perRoom × 第幾間，門開後每輪再累加 perDoorRound */
    trickle: { base: 0.1, perRoom: 0.2, perDoorRound: 0.7 },
    /** 壓力 = 平均失血 × hpLoss + 被抓 × grabbed + 倒地 × down + 離人 nearRange 內的敵人數 × near */
    pressure: { hpLoss: 0.5, grabbed: 20, down: 25, near: 3, nearRange: 90, max: 100 },
    /** 屍潮：壓力低於 below、距上次至少 every 輪，來 size + perRoom × 第幾間 隻，前一輪先預告 */
    horde: { below: 50, every: 4, size: 5, perRoom: 1 },
    /** 壓力到 at 就停止生怪 rounds 輪，之後至少隔 gap 輪才能再停；每間第一次停，血最少的人補 heal */
    relief: { at: 60, rounds: 2, gap: 4, heal: 30 },
    /** 每 every 輪補一隻特殊殭屍，grapplerChance 的機率是鉤手，其餘是爆裂者 */
    special: { every: 3, grapplerChance: 0.62 },
  },

  /** 每過一間，從下面抽幾張不同的來選。都可以重複拿，效果疊加。 */
  offer: 3,

  upgrades: {
    /** 碰撞傷害 +30% */
    power: 0.3,
    /** 同一發每撞一次牆，傷害 +10% */
    wall: 0.1,
    /** 初速 +15% */
    speed: 0.15,
    /** 友情技（傷害和回血）+40% */
    skill: 0.4,
    /** 救人或扶人時，雙方 +15 血 */
    rescue: 15,
    /** 爆裂者的爆炸範圍 +40%，而且不傷自己人 */
    blast: 0.4,
    /** 每 5 連擊，電最近 2 隻各 20 */
    spark: { every: 5, targets: 2, damage: 20 },
    /** 受傷 −20% */
    armor: 0.2,
    /** 每間開場全隊 +15 血 */
    start: 15,
    /** 單發每殺 5 隻，就地小爆炸 */
    bomb: { every: 5, radius: 60, damage: 25 },
  },

  /** 第 1–5 間 */
  rooms: [
    { doorAfter: 7, maxSpecials: 1, obstacles: [] },
    {
      doorAfter: 8,
      maxSpecials: 1,
      obstacles: [{ look: 'barrier', shape: 'rect', x: 180, y: 300, w: 130, h: 18 }],
    },
    {
      doorAfter: 8,
      maxSpecials: 2,
      obstacles: [
        { look: 'scooter', shape: 'rect', x: 104, y: 236, w: 20, h: 84 },
        { look: 'sign', shape: 'rect', x: 248, y: 356, w: 100, h: 18 },
      ],
    },
    {
      doorAfter: 9,
      maxSpecials: 2,
      obstacles: [
        { look: 'lamp', shape: 'circle', x: 180, y: 200, r: 13 },
        { look: 'bench', shape: 'rect', x: 92, y: 340, w: 18, h: 96 },
      ],
    },
    { doorAfter: 10, maxSpecials: 2, giantRound: 4, obstacles: [] },
  ] as RoomConfig[],

  /** 每個階段演多久（秒）。只影響節奏，不影響勝負。 */
  pace: {
    settle: 0.12,
    skip: 0.7,
    move: 0.42,
    act: 0.4,
    spawn: 0.3,
    clear: 0.9,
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
