import { CONFIG, type EnemyKind, type PropKind } from '../src/config.ts';
import { createEnemy } from '../src/sim/enemies.ts';
import { applyInput, createGame, isWaiting, step } from '../src/sim/game.ts';
import type { Enemy, GameEvent, GameState, Prop, Shot } from '../src/sim/types.ts';

export const UP = -Math.PI / 2;
export const RIGHT = 0;

/** 一個空場：沒有敵人也沒有機關，四個人站在開場位置 */
export function arena(room = 1, seed = 1): GameState {
  const s = createGame(seed);
  s.room = room;
  s.enemies = [];
  s.props = [];
  s.events = [];
  return s;
}

export function addProp(s: GameState, kind: PropKind, x: number, y: number): Prop {
  const p: Prop = { id: s.nextId++, kind, x, y, wait: 0, gone: false };
  s.props.push(p);
  return p;
}

export function place(s: GameState, who: number, x: number, y: number): void {
  s.heroes[who]!.x = x;
  s.heroes[who]!.y = y;
}

/** 把其他人搬到角落，免得擋路 */
export function tuck(s: GameState, except: number): void {
  const spots = [
    [20, 540],
    [60, 540],
    [300, 540],
    [340, 540],
  ] as const;
  s.heroes.forEach((h, i) => {
    if (i === except) return;
    h.x = spots[i]![0];
    h.y = spots[i]![1];
  });
}

export function addEnemy(s: GameState, kind: EnemyKind, x: number, y: number, hp?: number): Enemy {
  const e = createEnemy(s, kind, x, y);
  if (hp !== undefined) e.hp = e.maxHp = hp;
  return e;
}

/** 一直走到等輸入為止，回傳這段時間發生的所有事件 */
export function runToInput(s: GameState): GameEvent[] {
  const log: GameEvent[] = [];
  let guard = 0;
  do {
    step(s);
    log.push(...s.events);
    if (++guard > 100_000) throw new Error('卡住了');
  } while (!isWaiting(s));
  return log;
}

/** 不管現在輪到誰，直接讓 who 發射 */
export function fire(s: GameState, who: number, angle: number): void {
  s.turn = who;
  s.phase = 'aim';
  s.events = [];
  if (!applyInput(s, { who, angle })) throw new Error('發射被拒絕');
}

/** 發射並只走完這一發，回傳成績與事件 */
export function shoot(s: GameState, who: number, angle: number): { shot: Shot; log: GameEvent[] } {
  fire(s, who, angle);
  const shot = s.shot!;
  const log = [...s.events];
  while (s.shot) {
    step(s);
    log.push(...s.events);
  }
  return { shot, log };
}

export function angleTo(s: GameState, who: number, x: number, y: number): number {
  const h = s.heroes[who]!;
  return Math.atan2(y - h.y, x - h.x);
}

export const heroR = CONFIG.hero.radius;
