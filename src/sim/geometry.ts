import { CONFIG, type Obstacle, type Solid } from '../config.ts';
import { clamp } from './math.ts';
import type { GameState, Mover, Prop } from './types.ts';

/** 一步是幾秒 */
export const STEP = 1 / CONFIG.stepsPerSecond;

export function obstaclesOf(s: GameState): Obstacle[] {
  return CONFIG.rooms[s.room - 1]!.obstacles;
}

export function propSolid(p: Prop): Solid {
  return { shape: 'circle', x: p.x, y: p.y, r: CONFIG.props[p.kind].radius };
}

/** 場上所有站不進去的東西：障礙物和還在的機關 */
export function solidsOf(s: GameState): Solid[] {
  return [...obstaclesOf(s), ...s.props.filter((p) => !p.gone).map(propSolid)];
}

/** 沿著法線 (nx, ny) 反射；法線是單位向量，指向移動者這一側 */
export function reflect(m: Mover, nx: number, ny: number): void {
  const vn = m.dx * nx + m.dy * ny;
  m.dx -= 2 * vn * nx;
  m.dy -= 2 * vn * ny;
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

/** 圓 (x, y, r) 有沒有疊到障礙物；有的話回傳推出去的方向和距離 */
export function overlap(o: Solid, x: number, y: number, r: number): { nx: number; ny: number; depth: number } | null {
  if (o.shape === 'circle') {
    const dx = x - o.x;
    const dy = y - o.y;
    const d2 = dx * dx + dy * dy;
    const reach = o.r + r;
    if (d2 >= reach * reach) return null;
    const d = Math.sqrt(d2);
    return d > 0 ? { nx: dx / d, ny: dy / d, depth: reach - d } : { nx: 0, ny: 1, depth: reach };
  }
  const hw = o.w / 2;
  const hh = o.h / 2;
  const px = clamp(x, o.x - hw, o.x + hw);
  const py = clamp(y, o.y - hh, o.y + hh);
  const dx = x - px;
  const dy = y - py;
  const d2 = dx * dx + dy * dy;
  if (d2 >= r * r) return null;
  if (d2 > 0) {
    const d = Math.sqrt(d2);
    return { nx: dx / d, ny: dy / d, depth: r - d };
  }
  // 圓心已經在方塊裡：往最近的那一邊推
  const left = x - (o.x - hw);
  const right = o.x + hw - x;
  const top = y - (o.y - hh);
  const bottom = o.y + hh - y;
  const min = Math.min(left, right, top, bottom);
  if (min === left) return { nx: -1, ny: 0, depth: left + r };
  if (min === right) return { nx: 1, ny: 0, depth: right + r };
  if (min === top) return { nx: 0, ny: -1, depth: top + r };
  return { nx: 0, ny: 1, depth: bottom + r };
}

/** 撞障礙物反彈，回傳撞了幾個 */
export function bounceObstacles(m: Mover, r: number, obstacles: Solid[]): number {
  let n = 0;
  for (const o of obstacles) if (bounceOff(m, r, o)) n++;
  return n;
}

/** 撞一個東西反彈，有真的彈到才回傳 true */
export function bounceOff(m: Mover, r: number, o: Solid): boolean {
  const hit = overlap(o, m.x, m.y, r);
  if (!hit) return false;
  m.x += hit.nx * hit.depth;
  m.y += hit.ny * hit.depth;
  if (m.dx * hit.nx + m.dy * hit.ny >= 0) return false;
  reflect(m, hit.nx, hit.ny);
  return true;
}

export function touchesSolid(x: number, y: number, r: number, solids: Solid[]): boolean {
  return solids.some((o) => overlap(o, x, y, r) !== null);
}

/** 把一個圓推回場內、推出障礙物 */
export function keepInside(p: { x: number; y: number }, r: number, solids: Solid[]): void {
  for (const o of solids) {
    const hit = overlap(o, p.x, p.y, r);
    if (!hit) continue;
    p.x += hit.nx * hit.depth;
    p.y += hit.ny * hit.depth;
  }
  p.x = clamp(p.x, r, CONFIG.field.w - r);
  p.y = clamp(p.y, r, CONFIG.field.h - r);
}
