import type { Enemy, GameEvent, GameState } from './types.ts';

/** 浮點誤差的容忍值：血剩不到這麼多就當作零 */
const EPS = 1e-9;

export function emit(s: GameState, e: GameEvent): void {
  if (!s.quiet) s.events.push(e);
}

export function isAlive(e: Enemy): boolean {
  return e.hp > EPS;
}

/** 扣敵人的血，回傳有沒有打死 */
export function hurtEnemy(s: GameState, e: Enemy, amount: number): boolean {
  if (!isAlive(e)) return false;
  const dealt = Math.min(e.hp, amount);
  e.hp -= amount;
  if (s.shot) s.shot.damage += dealt;
  if (isAlive(e)) return false;
  e.hp = 0;
  if (s.shot) s.shot.kills++;
  emit(s, { t: 'kill', enemy: e.id, kind: e.kind, x: e.x, y: e.y, last: !s.enemies.some(isAlive) });
  return true;
}

export function removeDead(s: GameState): void {
  if (s.enemies.some((e) => !isAlive(e))) s.enemies = s.enemies.filter(isAlive);
}
