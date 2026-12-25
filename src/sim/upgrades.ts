import { CONFIG, type UpgradeId } from '../config.ts';
import { randomInt } from './rng.ts';
import type { GameState, Shot } from './types.ts';

export const UPGRADE_IDS = Object.keys(CONFIG.upgrades) as UpgradeId[];

export function noUpgrades(): Record<UpgradeId, number> {
  return Object.fromEntries(UPGRADE_IDS.map((id) => [id, 0])) as Record<UpgradeId, number>;
}

/** 抽幾張不同的強化來選 */
export function drawOffer(s: GameState): UpgradeId[] {
  const pool = [...UPGRADE_IDS];
  const cards: UpgradeId[] = [];
  while (cards.length < CONFIG.offer) cards.push(pool.splice(randomInt(s, pool.length), 1)[0]!);
  return cards;
}

/** 碰撞傷害的倍率（不含連擊） */
export function damageFactor(s: GameState, shot: Shot): number {
  const { power, wall } = CONFIG.upgrades;
  return (1 + power * s.upgrades.power) * (1 + wall * s.upgrades.wall * shot.walls);
}

export function speedFactor(s: GameState): number {
  return 1 + CONFIG.upgrades.speed * s.upgrades.speed;
}

/** 撞飛傷害的倍率 */
export function knockFactor(s: GameState): number {
  return 1 + CONFIG.upgrades.knock * s.upgrades.knock;
}

export function skillFactor(s: GameState): number {
  return 1 + CONFIG.upgrades.skill * s.upgrades.skill;
}

/** 受傷倍率：每張 −20%，一張一張乘上去，所以永遠不會變成零。不用 **，各瀏覽器結果不保證一樣。 */
export function hurtFactor(s: GameState): number {
  let f = 1;
  for (let i = 0; i < s.upgrades.armor; i++) f *= 1 - CONFIG.upgrades.armor;
  return f;
}
