import { CONFIG } from '../config.ts';
import { emit, hurtEnemy, isAlive, removeDead } from './combat.ts';
import { direction } from './math.ts';
import type { GameState, Mover, Shot } from './types.ts';

const STEP = 1 / CONFIG.stepsPerSecond;

export function launch(s: GameState, who: number, angle: number): void {
  const hero = s.heroes[who]!;
  const dir = direction(angle);
  s.shot = {
    who,
    x: hero.x,
    y: hero.y,
    dx: dir.x,
    dy: dir.y,
    speed: CONFIG.heroes[hero.kind].speed,
    combo: 0,
    walls: 0,
    bounces: 0,
    kills: 0,
    damage: 0,
  };
  s.phase = 'shot';
  emit(s, { t: 'launch', who });
}

/** 前進一步。這一發結束時回傳 true。 */
export function stepShot(s: GameState): boolean {
  const shot = s.shot!;
  const hero = s.heroes[shot.who]!;

  shot.speed -= CONFIG.shot.decel * STEP;
  if (shot.speed <= 0) {
    shot.speed = 0;
    emit(s, { t: 'stop', who: shot.who });
    return true;
  }
  shot.x += shot.dx * shot.speed * STEP;
  shot.y += shot.dy * shot.speed * STEP;

  const walls = bounceWalls(shot, CONFIG.hero.radius);
  if (walls > 0) {
    shot.walls += walls;
    shot.bounces += walls;
    emit(s, { t: 'wall', x: shot.x, y: shot.y });
  }
  hitEnemies(s, shot);
  hero.x = shot.x;
  hero.y = shot.y;
  removeDead(s);
  return false;
}

/** 撞四面牆反彈，回傳撞了幾面 */
export function bounceWalls(m: Mover, r: number): number {
  const { w, h } = CONFIG.field;
  let n = 0;
  if (m.x < r && m.dx < 0) {
    m.x = 2 * r - m.x;
    m.dx = -m.dx;
    n++;
  } else if (m.x > w - r && m.dx > 0) {
    m.x = 2 * (w - r) - m.x;
    m.dx = -m.dx;
    n++;
  }
  if (m.y < r && m.dy < 0) {
    m.y = 2 * r - m.y;
    m.dy = -m.dy;
    n++;
  } else if (m.y > h - r && m.dy > 0) {
    m.y = 2 * (h - r) - m.y;
    m.dy = -m.dy;
    n++;
  }
  return n;
}

/** 沿著法線 (nx, ny) 反射；法線要是單位向量、指向移動者這一側 */
export function reflect(m: Mover, nx: number, ny: number): void {
  const vn = m.dx * nx + m.dy * ny;
  m.dx -= 2 * vn * nx;
  m.dy -= 2 * vn * ny;
}

export function collisionDamage(s: GameState, shot: Shot): number {
  const c = CONFIG.shot;
  const base = CONFIG.heroes[s.heroes[shot.who]!.kind].damage;
  const combo = 1 + Math.min(c.comboBonusMax, c.comboBonus * (shot.combo - 1));
  return base * combo;
}

function hitEnemies(s: GameState, shot: Shot): void {
  for (const e of s.enemies) {
    if (!isAlive(e)) continue;
    const reach = CONFIG.hero.radius + e.radius;
    const nx = shot.x - e.x;
    const ny = shot.y - e.y;
    const d2 = nx * nx + ny * ny;
    if (d2 >= reach * reach) continue;
    const d = Math.sqrt(d2) || 1e-6;
    const ux = nx / d;
    const uy = ny / d;
    // 正在離開就不算撞，否則同一隻會連續扣血
    if (shot.dx * ux + shot.dy * uy >= 0) continue;

    shot.combo++;
    const damage = collisionDamage(s, shot);
    const dead = hurtEnemy(s, e, damage);
    emit(s, { t: 'hit', enemy: e.id, x: e.x, y: e.y, damage, combo: shot.combo, dead });
    if (dead) {
      shot.speed *= 1 - CONFIG.shot.killSlow;
    } else {
      reflect(shot, ux, uy);
      shot.speed *= 1 - CONFIG.shot.bounceSlow;
      shot.x = e.x + ux * reach;
      shot.y = e.y + uy * reach;
      shot.bounces++;
    }
  }
}
