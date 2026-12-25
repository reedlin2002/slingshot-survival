import { CONFIG, type HeroKind, type UpgradeId } from '../config.ts';

const u = CONFIG.upgrades;
const pct = (v: number) => `${Math.round(v * 100)}%`;

export const HERO_NAME: Record<HeroKind, string> = {
  boxer: '拳擊手',
  courier: '快遞員',
  worker: '工人',
  nurse: '護理師',
};

/** 說明裡的數字直接讀 config，改數值時文案不會對不上 */
export const UPGRADE_TEXT: Record<UpgradeId, { name: string; desc: string }> = {
  turn: { name: '身手矯健', desc: `每一發多 ${u.turn} 次急轉` },
  knock: { name: '撞球高手', desc: `把殭屍撞飛造成的傷害 +${pct(u.knock)}` },
  power: { name: '蠻力', desc: `碰撞傷害 +${pct(u.power)}` },
  wall: { name: '彈牆高手', desc: `同一發每撞一次牆，傷害 +${pct(u.wall)}` },
  speed: { name: '橡皮筋加倍', desc: `彈出去的初速 +${pct(u.speed)}` },
  skill: { name: '好默契', desc: `友情技的傷害和回血 +${pct(u.skill)}` },
  rescue: { name: '患難之交', desc: `救人或扶人時，雙方 +${u.rescue} 血` },
  blast: { name: '引爆專家', desc: `爆裂者爆炸範圍 +${pct(u.blast)}，不傷自己人` },
  spark: { name: '靜電', desc: `每 ${u.spark.every} 連擊，電最近 ${u.spark.targets} 隻各 ${u.spark.damage}` },
  armor: { name: '厚外套', desc: `受到的傷害 −${pct(u.armor)}` },
  start: { name: '便當', desc: `每間開場全隊 +${u.start} 血` },
  bomb: { name: '收尾爆竹', desc: `單發每殺 ${u.bomb.every} 隻，就地小爆炸` },
};
