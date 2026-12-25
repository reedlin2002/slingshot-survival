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

/** 場景機關：瓦斯桶、變電箱、輪胎堆 */
export type PropKind = 'gas' | 'power' | 'tire';

export type UpgradeId =
  | 'turn'
  | 'knock'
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

export type Solid =
  | { shape: 'rect'; x: number; y: number; w: number; h: number }
  | { shape: 'circle'; x: number; y: number; r: number };

export type Obstacle = Solid & { look: 'barrier' | 'scooter' | 'sign' | 'bench' | 'lamp' };

export interface RoomConfig {
  /** 撐過幾輪門才會開 */
  doorAfter: number;
  /** 特殊殭屍（鉤手、爆裂者）同時最多幾隻 */
  maxSpecials: number;
  /** 巨漢在第幾輪登場 */
  giantRound?: number;
  /** 障礙物。厚度別超過 26，不然站在上面的殭屍會打不到 */
  obstacles: Obstacle[];
  /** 場景機關 */
  props: { kind: PropKind; x: number; y: number }[];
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

  /** 急轉：飛行中再拖一次，當場改方向 */
  turn: {
    /** 每一發一開始有幾次 */
    start: 1,
    /** 同一發每殺幾隻多一次，最多存幾次 */
    killsPer: 4,
    max: 3,
    /** 急轉後的速度至少是初速的幾倍 */
    speed: 0.65,
    /** 每個角色急轉時的效果 */
    moves: {
      /** 拳擊手：震開身邊的敵人，急轉後第一下傷害加倍 */
      boxer: { radius: 75, damage: 12, push: 460, nextHit: 2 },
      /** 快遞員：多一次急轉，急轉後幾秒內直接貫穿 */
      courier: { extra: 1, pierce: 0.35 },
      /** 工人：砸地，把身邊的敵人震暈幾輪 */
      worker: { radius: 85, damage: 6, stun: 1 },
      /** 護理師：身邊的人（含自己）回血 */
      nurse: { radius: 100, heal: 10 },
    },
  },

  /** 撞飛：沒打死的敵人會滑出去，撞到別隻或撞牆都會痛 */
  knock: {
    /** 撞飛的速度 = 角色當下的速率 × power */
    power: 0.6,
    /** 爆炸中心把敵人炸飛的速度 */
    blast: 420,
    /** 滑行每秒減速多少 */
    friction: 900,
    /** 撞到別的敵人：兩邊各受多少傷、傳過去幾成速度、自己留幾成 */
    bumpDamage: 8,
    pass: 0.8,
    keep: 0.25,
    /** 撞牆或障礙物：受多少傷、彈回幾成速度 */
    wallDamage: 8,
    wallBounce: 0.35,
    /** 撞得比這慢就不痛 */
    minSpeed: 130,
  },

  props: {
    /** 瓦斯桶：碰到就爆，爆炸也會引爆它 */
    gas: { radius: 12, blast: { radius: 85, enemyDamage: 45, heroDamage: 12 } },
    /** 變電箱：電附近的敵人並電暈幾輪，之後要幾輪才能再用 */
    power: { radius: 14, reach: 110, damage: 12, stun: 1, recharge: 4 },
    /** 輪胎堆：撞到會加速，最快到初速的 maxSpeed 倍 */
    tire: { radius: 15, boost: 1.15, maxSpeed: 1.1 },
  },

  /**
   * 血 = hp + hpPerRoom × 第幾間。move 是每輪走多遠。
   * pushable 是敵人互相推擠時的份量：0 = 推不動。
   */
  enemies: {
    /** 離人多近算碰到（邊緣到邊緣） */
    touch: 1.5,
    zombie: { radius: 13, hp: 16, hpPerRoom: 7, move: 45, pushable: 1, bite: 5, opening: 6, openingPerRoom: 2 },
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
      hp: 520,
      hpPerRoom: 120,
      move: 0,
      pushable: 0,
      /** 抓得到多遠 */
      reach: 260,
      /** 出現幾輪後第一次抓人；放開後隔幾輪再抓 */
      firstGrab: 2,
      regrab: 3,
      /** 被抓的人每輪扣幾滴血、尖叫多引來幾隻殭屍 */
      drain: 35,
      scream: 11,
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
    /** 開場的殭屍站在場地上面多少範圍內（0–1） */
    openingDepth: 0.55,
    /** 場上最多幾隻 */
    maxEnemies: 40,
    /** 平時每輪平均生幾隻：base + perRoom × 第幾間，門開後每輪再累加 perDoorRound */
    trickle: { base: 0.5, perRoom: 0.4, perDoorRound: 2.2 },
    /** 壓力 = 平均失血 × hpLoss + 被抓 × grabbed + 倒地 × down + 離人 nearRange 內的敵人數 × near */
    pressure: { hpLoss: 0.5, grabbed: 20, down: 25, near: 3, nearRange: 90, max: 100 },
    /** 屍潮：壓力低於 below、距上次至少 every 輪，來 size + perRoom × 第幾間 隻，前一輪先預告 */
    horde: { below: 50, every: 4, size: 7, perRoom: 2 },
    /** 壓力到 at 就停止生怪 rounds 輪，之後至少隔 gap 輪才能再停；每間第一次停，血最少的人補 heal */
    relief: { at: 60, rounds: 2, gap: 4, heal: 30 },
    /** 每 every 輪補一隻特殊殭屍，grapplerChance 的機率是鉤手，其餘是爆裂者 */
    special: { every: 2, grapplerChance: 0.62 },
  },

  /** 每過一間，從下面抽幾張不同的來選。都可以重複拿，效果疊加。 */
  offer: 3,

  upgrades: {
    /** 每一發多一次急轉 */
    turn: 1,
    /** 撞飛造成的傷害 +60% */
    knock: 0.6,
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
    {
      doorAfter: 7,
      maxSpecials: 1,
      obstacles: [],
      props: [
        { kind: 'gas', x: 96, y: 236 },
        { kind: 'gas', x: 268, y: 306 },
      ],
    },
    {
      doorAfter: 8,
      maxSpecials: 1,
      obstacles: [{ look: 'barrier', shape: 'rect', x: 180, y: 300, w: 130, h: 18 }],
      props: [
        { kind: 'power', x: 62, y: 212 },
        { kind: 'gas', x: 288, y: 196 },
        { kind: 'tire', x: 306, y: 392 },
      ],
    },
    {
      doorAfter: 8,
      maxSpecials: 2,
      obstacles: [
        { look: 'scooter', shape: 'rect', x: 104, y: 236, w: 20, h: 84 },
        { look: 'sign', shape: 'rect', x: 248, y: 356, w: 100, h: 18 },
      ],
      props: [
        { kind: 'gas', x: 200, y: 216 },
        { kind: 'tire', x: 306, y: 168 },
        { kind: 'gas', x: 62, y: 384 },
      ],
    },
    {
      doorAfter: 9,
      maxSpecials: 2,
      obstacles: [
        { look: 'lamp', shape: 'circle', x: 180, y: 200, r: 13 },
        { look: 'bench', shape: 'rect', x: 92, y: 340, w: 18, h: 96 },
      ],
      props: [
        { kind: 'power', x: 290, y: 286 },
        { kind: 'gas', x: 78, y: 170 },
        { kind: 'tire', x: 236, y: 410 },
      ],
    },
    {
      doorAfter: 10,
      maxSpecials: 2,
      giantRound: 4,
      obstacles: [],
      props: [
        { kind: 'power', x: 58, y: 270 },
        { kind: 'power', x: 302, y: 270 },
        { kind: 'gas', x: 180, y: 190 },
        { kind: 'tire', x: 112, y: 404 },
        { kind: 'tire', x: 248, y: 404 },
      ],
    },
  ] as RoomConfig[],

  /** 每個階段演多久（秒）。只影響節奏，不影響勝負。 */
  pace: {
    settle: 0.12,
    skip: 0.7,
    move: 0.36,
    act: 0.32,
    spawn: 0.26,
    clear: 0.9,
  },
};

/** 四種電腦玩家：跑勝率用，高手也負責 ?autoplay=1 */
export const BOTS = {
  /** 高手和只清怪：試幾個平均分布的角度 */
  angles: 36,
  /** 新手：只看幾個隨機角度，射出時再偏幾度以內 */
  noviceAngles: 12,
  noviceWobble: 3,
  /** 急轉：每次看幾個角度，要比「不轉」多幾分才轉，一發最多想幾次 */
  turn: { angles: 24, margin: 6, looks: 6 },
  /** 新手每次有幾成機會想到還能急轉 */
  noviceTurns: 0.8,
  /** 評分：這一發試射完的成績 × 權重 */
  score: {
    damage: 0.6,
    kill: 12,
    rescue: 90,
    revive: 100,
    enter: 130,
    heal: 0.8,
    friendlyDamage: -1.5,
  },
  /** npm run sim：每種跑幾局、一局最多幾輪 */
  games: 200,
  maxRounds: 200,
  /** 過關標準（勝率 %） */
  target: { expertMin: 85, clearerGap: 8, noviceMin: 10, noviceMax: 30, randomMax: 3 },
};

export const FEEL = {
  /** 拖不到這個距離（螢幕 px）就取消；拖到 dragFull 看起來就是拉滿（力道固定，不影響初速） */
  dragMin: 24,
  dragFull: 120,

  /** 命中停格（毫秒） */
  hitStop: { hit: 40, kill: 50, heavy: 60 },

  /** 飛行中按住：時間放慢到幾倍、最多撐多久（毫秒） */
  bullet: { rate: 0.03, ms: 2800 },

  /** 還沒轉過的人：第二發飛到一半先放慢這麼多，看得到提示、來得及試（毫秒） */
  lesson: { rate: 0.07, ms: 3000 },

  /** 急轉用完、速度又掉到 below 以下：剩下那段快轉，不用乾等他停下來 */
  coast: { below: 330, rate: 2.2 },

  /** 救到人、最後一擊：時間放慢到幾倍、多久（毫秒） */
  slowmo: { rate: 0.2, ms: 620 },

  /** ?autoplay=1 的倍速，和三選一停多久給人看（毫秒） */
  autoplay: { speed: 8, pickMs: 900 },

  /** 一幀超過幾毫秒就降解析度 */
  slowFrame: 24,
};
