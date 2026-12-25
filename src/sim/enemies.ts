import { CONFIG, type EnemyKind } from '../config.ts';
import { emit, hurtHero, isAlive, isAwake, removeDead } from './combat.ts';
import { clamp, distance } from './math.ts';
import type { Enemy, GameState, Hero } from './types.ts';

/** 移動後只要離這麼近就算貼到人（互推時會有一點點縫） */
const TOUCH_SLACK = 1.5;

export function createEnemy(s: GameState, kind: EnemyKind, x: number, y: number): Enemy {
  const c = CONFIG.enemies[kind];
  const hp = c.hp + c.hpPerRoom * s.room;
  const e: Enemy = { id: s.nextId++, kind, x, y, radius: c.radius, hp, maxHp: hp };
  s.enemies.push(e);
  emit(s, { t: 'spawn', enemy: e.id, kind });
  return e;
}

function nearestHero(s: GameState, e: Enemy, wanted: (h: Hero) => boolean): Hero | null {
  let best: Hero | null = null;
  let bestD = Infinity;
  for (const h of s.heroes) {
    if (!wanted(h)) continue;
    const d = distance(h.x, h.y, e.x, e.y);
    if (d < bestD) {
      best = h;
      bestD = d;
    }
  }
  return best;
}

/** 全部敵人往最近的人走一小步；steps 是這個階段總共幾步。障礙物直接翻過去。 */
export function stepMove(s: GameState, steps: number): void {
  for (const e of s.enemies) {
    const move = CONFIG.enemies[e.kind].move;
    if (move === 0) continue;
    const target = nearestHero(s, e, isAwake);
    if (!target) continue;
    const dx = target.x - e.x;
    const dy = target.y - e.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1e-6;
    const gap = d - CONFIG.hero.radius - e.radius;
    // gap 是負的代表疊到人了，慢慢退開
    const len = clamp(gap, -2, move / steps);
    e.x += (dx / d) * len;
    e.y += (dy / d) * len;
  }
  separate(s);
}

/** 敵人之間互相推開，不要疊成一坨 */
function separate(s: GameState): void {
  const list = s.enemies;
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i]!;
      const b = list[j]!;
      const reach = a.radius + b.radius;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= reach * reach) continue;
      const wa = CONFIG.enemies[a.kind].pushable;
      const wb = CONFIG.enemies[b.kind].pushable;
      if (wa + wb === 0) continue;
      const d = Math.sqrt(d2);
      const ux = d > 0 ? dx / d : 1;
      const uy = d > 0 ? dy / d : 0;
      const push = ((reach - d) * 0.5) / (wa + wb);
      a.x -= ux * push * wa;
      a.y -= uy * push * wa;
      b.x += ux * push * wb;
      b.y += uy * push * wb;
    }
  }
  const { w, h } = CONFIG.field;
  for (const e of list) {
    e.x = clamp(e.x, e.radius, w - e.radius);
    e.y = clamp(e.y, e.radius, h - e.radius);
  }
}

function touchedHero(s: GameState, e: Enemy): Hero | null {
  const h = nearestHero(s, e, isAwake);
  if (!h) return null;
  return distance(h.x, h.y, e.x, e.y) <= CONFIG.hero.radius + e.radius + TOUCH_SLACK ? h : null;
}

/** 敵人攻擊、倒地倒數 */
export function enemiesAct(s: GameState): void {
  countDown(s);
  for (const e of s.enemies) {
    if (e.kind !== 'zombie' || !isAlive(e)) continue;
    const h = touchedHero(s, e);
    if (h) hurtHero(s, h, CONFIG.enemies.zombie.bite, 'bite');
  }
  removeDead(s);
}

/** 倒地的人倒數一輪；這一輪才倒下的不算 */
function countDown(s: GameState): void {
  for (const h of s.heroes) {
    if (h.status !== 'down' || h.downSince >= s.totalRounds) continue;
    h.downLeft--;
    if (h.downLeft > 0) continue;
    h.status = 'dead';
    emit(s, { t: 'dead', who: h.id });
  }
}
