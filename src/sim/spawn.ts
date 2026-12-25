import { CONFIG } from '../config.ts';
import { solidsOf, touchesSolid } from './geometry.ts';
import { distance } from './math.ts';
import { randomInt, randomRange } from './rng.ts';
import type { Edge, GameState } from './types.ts';

interface Spot {
  x: number;
  y: number;
}

const EDGES: Edge[] = ['top', 'right', 'bottom', 'left'];

export function randomEdge(s: GameState): Edge {
  return EDGES[randomInt(s, EDGES.length)]!;
}

/** 離最近的（還在場上的）人多遠 */
function gapToHeroes(s: GameState, p: Spot): number {
  let gap = Infinity;
  for (const h of s.heroes) {
    if (h.status === 'inside' || h.status === 'dead') continue;
    gap = Math.min(gap, distance(h.x, h.y, p.x, p.y));
  }
  return gap;
}

function crowded(s: GameState, p: Spot, r: number): boolean {
  return s.enemies.some((e) => distance(e.x, e.y, p.x, p.y) < e.radius + r);
}

/** 開場：隨機站在上半場，不疊在一起、不站在障礙物上 */
export function openingSpot(s: GameState, r: number): Spot {
  const { w, h } = CONFIG.field;
  let best: Spot = { x: w / 2, y: r };
  for (let i = 0; i < 60; i++) {
    const p = { x: randomRange(s, r, w - r), y: randomRange(s, r, h * CONFIG.director.openingDepth) };
    const legal =
      gapToHeroes(s, p) >= CONFIG.director.spawnGap && !touchesSolid(p.x, p.y, r, solidsOf(s)) && !crowded(s, p, r);
    if (legal) return p;
    best = p;
  }
  return best;
}

function onEdge(s: GameState, edge: Edge, r: number): Spot {
  const { w, h } = CONFIG.field;
  switch (edge) {
    case 'top':
      return { x: randomRange(s, r, w - r), y: r };
    case 'bottom':
      return { x: randomRange(s, r, w - r), y: h - r };
    case 'left':
      return { x: r, y: randomRange(s, r, h - r) };
    case 'right':
      return { x: w - r, y: randomRange(s, r, h - r) };
  }
}

/** 站在這裡會擋住出口嗎 */
function blocksExit(p: Spot, r: number): boolean {
  const reach = r + CONFIG.hero.radius;
  return p.y < reach * 2 && Math.abs(p.x - CONFIG.exit.x) < CONFIG.exit.w / 2 + reach;
}

/**
 * 從邊緣出現，離人至少 90。
 * 盡量不疊在別的敵人身上；真的沒位子才挑離人最遠的。
 * 指定了哪一邊就只從那一邊來：擠滿了寧可疊著一起衝，預告才不會騙人。整條邊都有人守著才換邊。
 */
export function edgeSpot(s: GameState, r: number, opts: { edge?: Edge; keepExitClear?: boolean } = {}): Spot {
  let spare: Spot | null = null;
  let farthest: Spot = { x: CONFIG.field.w / 2, y: r };
  let farGap = -1;
  for (let i = 0; i < 60; i++) {
    if (opts.edge && i === 40 && spare) return spare;
    const p = onEdge(s, opts.edge && i < 40 ? opts.edge : randomEdge(s), r);
    if (opts.keepExitClear && blocksExit(p, r)) continue;
    const gap = gapToHeroes(s, p);
    if (gap > farGap) {
      farthest = p;
      farGap = gap;
    }
    if (gap < CONFIG.director.spawnGap) continue;
    if (!crowded(s, p, r)) return p;
    spare ??= p;
  }
  return spare ?? farthest;
}
