import { CONFIG, type HeroKind, type UpgradeId } from '../config.ts';
import type { Edge } from '../sim/types.ts';

const u = CONFIG.upgrades;
const pct = (v: number) => `${Math.round(v * 100)}%`;

export const TITLE = '彈射求生';

export const HERO_NAME: Record<HeroKind, string> = {
  boxer: '拳擊手',
  courier: '快遞員',
  worker: '工人',
  nurse: '護理師',
};

/** 急轉時每個人做的事 */
export const MOVE_TEXT: Record<HeroKind, string> = {
  boxer: '震開旁邊的殭屍，下一擊兩倍',
  courier: '多轉一次，轉完直接貫穿',
  worker: '原地砸地，把殭屍震暈',
  nurse: '幫旁邊的人補血',
};

export const EDGE_TEXT: Record<Edge, string> = { top: '上面', right: '右邊', bottom: '下面', left: '左邊' };

/** 第一間的教學，一次只出現一句 */
export const TIPS = {
  launch: '按住往後拖，放手彈出去',
  skill: '撞到隊友，他會幫你出招',
  rescue: '撞到被抓的人就能救他',
  turn: '飛行中再拖一次，當場急轉',
};

/** 連擊到幾下，喊什麼 */
export const SHOUTS: [number, string][] = [
  [24, '封神'],
  [16, '狂到不行'],
  [10, '夭壽強'],
  [5, '漂亮'],
];

/** 說明裡的數字直接讀 config，改數值時文案不會對不上 */
export const UPGRADE_TEXT: Record<UpgradeId, { name: string; desc: string; color: string }> = {
  turn: { name: '身手矯健', desc: `每一發多 ${u.turn} 次急轉`, color: '#29e3ff' },
  knock: { name: '撞球高手', desc: `把殭屍撞飛造成的傷害 +${pct(u.knock)}`, color: '#ff9f2e' },
  power: { name: '蠻力', desc: `碰撞傷害 +${pct(u.power)}`, color: '#ff4d5e' },
  wall: { name: '彈牆高手', desc: `同一發每撞一次牆，傷害 +${pct(u.wall)}`, color: '#a56bff' },
  speed: { name: '橡皮筋加倍', desc: `彈出去的初速 +${pct(u.speed)}`, color: '#1fe0d0' },
  skill: { name: '好默契', desc: `友情技的傷害和回血 +${pct(u.skill)}`, color: '#ff8fc8' },
  rescue: { name: '患難之交', desc: `救人或扶人時，雙方 +${u.rescue} 血`, color: '#ff5c8a' },
  blast: { name: '引爆專家', desc: `爆裂者爆炸範圍 +${pct(u.blast)}，不傷自己人`, color: '#ff7a26' },
  spark: { name: '靜電', desc: `每 ${u.spark.every} 連擊，電最近 ${u.spark.targets} 隻各 ${u.spark.damage}`, color: '#ffe14d' },
  armor: { name: '厚外套', desc: `受到的傷害 −${pct(u.armor)}`, color: '#6f9bff' },
  start: { name: '便當', desc: `每間開場全隊 +${u.start} 血`, color: '#7ddc4d' },
  bomb: { name: '收尾爆竹', desc: `單發每殺 ${u.bomb.every} 隻，就地小爆炸`, color: '#ff3b4a' },
};
