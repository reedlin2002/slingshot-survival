import { CONFIG } from '../config.ts';
import { emit, healHero, isAlive, zapEnemy } from './combat.ts';
import { distance } from './math.ts';
import type { Enemy, GameState, Hero } from './types.ts';

/** 離 (x, y) 最近的 n 隻，一樣近就看編號，順序才固定 */
export function nearestEnemies(s: GameState, x: number, y: number, n: number): Enemy[] {
  return s.enemies
    .filter(isAlive)
    .map((e) => ({ e, d: distance(e.x, e.y, x, y) }))
    .sort((a, b) => a.d - b.d || a.e.id - b.e.id)
    .slice(0, n)
    .map((v) => v.e);
}

/** 友情技：隊友被撞到時放一次，從他站的位置出發 */
export function useSkill(s: GameState, mate: Hero): void {
  let targets: Enemy[] = [];
  let damage = 0;
  switch (mate.kind) {
    case 'boxer': {
      const c = CONFIG.heroes.boxer.skill;
      damage = c.damage;
      targets = s.enemies.filter((e) => isAlive(e) && distance(e.x, e.y, mate.x, mate.y) <= c.radius + e.radius);
      break;
    }
    case 'courier': {
      const c = CONFIG.heroes.courier.skill;
      damage = c.damage;
      targets = nearestEnemies(s, mate.x, mate.y, c.targets);
      break;
    }
    case 'worker': {
      const c = CONFIG.heroes.worker.skill;
      const half = c.width / 2;
      damage = c.damage;
      targets = s.enemies.filter(
        (e) => isAlive(e) && (Math.abs(e.x - mate.x) <= half + e.radius || Math.abs(e.y - mate.y) <= half + e.radius),
      );
      break;
    }
    case 'nurse':
      break;
  }
  emit(s, {
    t: 'skill',
    who: mate.id,
    kind: mate.kind,
    x: mate.x,
    y: mate.y,
    targets: targets.map((e) => ({ x: e.x, y: e.y })),
  });
  for (const e of targets) zapEnemy(s, e, damage, 'skill');
  if (mate.kind === 'nurse') {
    for (const h of s.heroes) if (h.status === 'ready') healHero(s, h, CONFIG.heroes.nurse.skill.heal);
  }
}
