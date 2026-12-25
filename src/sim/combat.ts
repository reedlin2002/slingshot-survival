import { CONFIG } from '../config.ts';
import type { Enemy, GameEvent, GameState, Hero, HitSource, HurtSource } from './types.ts';

/** 浮點誤差的容忍值：血剩不到這麼多就當作零 */
const EPS = 1e-9;

export function emit(s: GameState, e: GameEvent): void {
  if (!s.quiet) s.events.push(e);
}

export function isAlive(e: Enemy): boolean {
  return e.hp > EPS;
}

/** 還醒著、會被攻擊的人：站著的和被抓的 */
export function isAwake(h: Hero): boolean {
  return h.status === 'ready' || h.status === 'grabbed';
}

/** 扣敵人的血，回傳有沒有打死 */
export function hurtEnemy(s: GameState, e: Enemy, amount: number): boolean {
  if (!isAlive(e)) return false;
  const shot = s.shot;
  if (shot) shot.damage += Math.min(e.hp, amount);
  e.hp -= amount;
  if (isAlive(e)) return false;
  e.hp = 0;
  if (shot) {
    shot.kills++;
    s.stats.kills++;
  }
  emit(s, { t: 'kill', enemy: e.id, kind: e.kind, x: e.x, y: e.y, last: !s.enemies.some(isAlive) });
  return true;
}

/** 碰撞以外的傷害：多記一筆事件給畫面 */
export function zapEnemy(s: GameState, e: Enemy, amount: number, source: HitSource): void {
  if (!isAlive(e)) return;
  const dead = hurtEnemy(s, e, amount);
  emit(s, { t: 'zap', enemy: e.id, x: e.x, y: e.y, damage: amount, dead, source });
}

export function removeDead(s: GameState): void {
  if (s.enemies.some((e) => !isAlive(e))) s.enemies = s.enemies.filter(isAlive);
}

export function hurtHero(s: GameState, h: Hero, amount: number, source: HurtSource): void {
  if (!isAwake(h)) return;
  const dealt = Math.min(h.hp, amount);
  h.hp -= dealt;
  if (s.shot) s.shot.friendlyDamage += dealt;
  emit(s, { t: 'hurt', who: h.id, damage: amount, source });
  if (h.hp > EPS) return;
  h.hp = 0;
  h.status = 'down';
  h.downLeft = CONFIG.hero.downRounds;
  h.downSince = s.totalRounds;
  emit(s, { t: 'down', who: h.id });
}

export function healHero(s: GameState, h: Hero, amount: number): void {
  if (!isAwake(h)) return;
  const healed = Math.min(CONFIG.hero.maxHp - h.hp, amount);
  if (healed <= 0) return;
  h.hp += healed;
  if (s.shot) s.shot.healed += healed;
  emit(s, { t: 'heal', who: h.id, amount: healed });
}

/** 扶起倒地的人 */
export function reviveHero(s: GameState, h: Hero, by: Hero): void {
  h.status = 'ready';
  h.hp = CONFIG.hero.reviveHp;
  s.stats.rescues++;
  if (s.shot) s.shot.revived++;
  emit(s, { t: 'revive', who: h.id, by: by.id });
}
