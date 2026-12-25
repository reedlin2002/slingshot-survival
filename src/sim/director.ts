import { CONFIG } from '../config.ts';
import { createEnemy } from './enemies.ts';
import { random } from './rng.ts';
import { edgeSpot, openingSpot } from './spawn.ts';
import type { GameState } from './types.ts';

export function openRoom(s: GameState): void {
  const z = CONFIG.enemies.zombie;
  const count = z.opening + z.openingPerRoom * s.room;
  for (let i = 0; i < count; i++) {
    const p = openingSpot(s, z.radius);
    createEnemy(s, 'zombie', p.x, p.y);
  }
}

function spawnZombies(s: GameState, count: number): void {
  for (let i = 0; i < count && s.enemies.length < CONFIG.director.maxEnemies; i++) {
    const p = edgeSpot(s, CONFIG.enemies.zombie.radius);
    createEnemy(s, 'zombie', p.x, p.y);
  }
}

/** 平均 rate 隻：整數部分一定生，小數部分看機率 */
function roll(s: GameState, rate: number): number {
  const whole = Math.floor(rate);
  return whole + (random(s) < rate - whole ? 1 : 0);
}

/** 每輪最後：決定這一輪生什麼 */
export function direct(s: GameState): void {
  spawnZombies(s, s.screams);
  s.screams = 0;
  const t = CONFIG.director.trickle;
  const doorRounds = s.doorOpen ? s.round + 1 - CONFIG.rooms[s.room - 1]!.doorAfter : 0;
  spawnZombies(s, roll(s, t.base + t.perRoom * s.room + t.perDoorRound * doorRounds));
}
