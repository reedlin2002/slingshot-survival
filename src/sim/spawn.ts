import { CONFIG } from '../config.ts';
import { obstaclesOf, touchesObstacle } from './geometry.ts';
import { distance } from './math.ts';
import { randomInt, randomRange } from './rng.ts';
import type { GameState } from './types.ts';

export type Edge = 'top' | 'right' | 'bottom' | 'left';
export const EDGES: Edge[] = ['top', 'right', 'bottom', 'left'];

/** 離最近的（還在場上的）人多遠 */
function gapToHeroes(s: GameState, x: number, y: number): number {
  let gap = Infinity;
  for (const h of s.heroes) {
    if (h.status === 'inside' || h.status === 'dead') continue;
    gap = Math.min(gap, distance(h.x, h.y, x, y));
  }
  return gap;
}

/** 開場：隨機站在上半場，不疊在一起、不站在障礙物上 */
export function openingSpot(s: GameState, r: number): { x: number; y: number } {
  const { w, h } = CONFIG.field;
  let best = { x: w / 2, y: r };
  for (let i = 0; i < 60; i++) {
    const p = { x: randomRange(s, r, w - r), y: randomRange(s, r, h * 0.55) };
    const free =
      gapToHeroes(s, p.x, p.y) >= CONFIG.director.spawnGap &&
      !touchesObstacle(p.x, p.y, r, obstaclesOf(s)) &&
      s.enemies.every((e) => distance(e.x, e.y, p.x, p.y) >= e.radius + r);
    if (free) return p;
    best = p;
  }
  return best;
}

/** 從邊緣出現，離人至少 90；真的找不到就挑離人最遠的 */
export function edgeSpot(s: GameState, r: number, edge?: Edge): { x: number; y: number } {
  const { w, h } = CONFIG.field;
  let best = { x: w / 2, y: r };
  let bestGap = -1;
  for (let i = 0; i < 40; i++) {
    // 指定的那一邊試了一半還不行，就改試其他邊
    const side = edge && i < 20 ? edge : EDGES[randomInt(s, EDGES.length)]!;
    const alongX = randomRange(s, r, w - r);
    const alongY = randomRange(s, r, h - r);
    const p =
      side === 'top'
        ? { x: alongX, y: r }
        : side === 'bottom'
          ? { x: alongX, y: h - r }
          : side === 'left'
            ? { x: r, y: alongY }
            : { x: w - r, y: alongY };
    const gap = gapToHeroes(s, p.x, p.y);
    if (gap >= CONFIG.director.spawnGap) return p;
    if (gap > bestGap) {
      best = p;
      bestGap = gap;
    }
  }
  return best;
}
