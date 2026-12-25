import { CONFIG } from '../config.ts';
import { emit, isAlive, zapEnemy } from './combat.ts';
import { obstaclesOf, overlap, propSolid, STEP } from './geometry.ts';
import { triggerProp } from './props.ts';
import type { Enemy, GameState } from './types.ts';
import { knockFactor } from './upgrades.ts';

export function isSliding(e: Enemy): boolean {
  return e.vx !== 0 || e.vy !== 0;
}

function halt(e: Enemy): void {
  e.vx = 0;
  e.vy = 0;
}

export function haltAll(s: GameState): void {
  for (const e of s.enemies) halt(e);
}

/** 被撞飛的敵人滑行一步，撞到牆、機關或別的敵人都會再傳下去 */
export function slideEnemies(s: GameState): void {
  for (const e of s.enemies) {
    if (e.guard > 0) e.guard--;
    if (!isSliding(e)) continue;
    const v = Math.sqrt(e.vx * e.vx + e.vy * e.vy);
    const left = v - CONFIG.knock.friction * STEP;
    if (left <= 0 || !isAlive(e)) {
      halt(e);
      continue;
    }
    e.vx *= left / v;
    e.vy *= left / v;
    e.x += e.vx * STEP;
    e.y += e.vy * STEP;
    slam(s, e);
    bump(s, e);
  }
}

/** 撞牆、障礙物、機關：彈回來，夠快就受傷 */
function slam(s: GameState, e: Enemy): void {
  const k = CONFIG.knock;
  const r = e.radius;
  const { w, h } = CONFIG.field;
  let impact = 0;
  const rebound = (nx: number, ny: number) => {
    const vn = e.vx * nx + e.vy * ny;
    if (vn >= 0) return;
    impact = Math.max(impact, -vn);
    e.vx -= (1 + k.wallBounce) * vn * nx;
    e.vy -= (1 + k.wallBounce) * vn * ny;
  };
  if (e.x < r) {
    e.x = r;
    rebound(1, 0);
  } else if (e.x > w - r) {
    e.x = w - r;
    rebound(-1, 0);
  }
  if (e.y < r) {
    e.y = r;
    rebound(0, 1);
  } else if (e.y > h - r) {
    e.y = h - r;
    rebound(0, -1);
  }
  for (const o of obstaclesOf(s)) {
    const hit = overlap(o, e.x, e.y, r);
    if (!hit) continue;
    e.x += hit.nx * hit.depth;
    e.y += hit.ny * hit.depth;
    rebound(hit.nx, hit.ny);
  }
  for (const p of s.props) {
    if (p.gone) continue;
    const hit = overlap(propSolid(p), e.x, e.y, r);
    if (!hit) continue;
    e.x += hit.nx * hit.depth;
    e.y += hit.ny * hit.depth;
    const before = impact;
    rebound(hit.nx, hit.ny);
    if (impact > before && impact >= k.minSpeed) triggerProp(s, p);
  }
  if (impact >= k.minSpeed) zapEnemy(s, e, k.wallDamage * knockFactor(s), 'slam');
}

/** 撞到別的敵人：把速度傳過去，兩邊都痛，也算一次連擊 */
function bump(s: GameState, e: Enemy): void {
  const k = CONFIG.knock;
  for (const o of s.enemies) {
    if (o === e || !isAlive(o)) continue;
    if (!isAlive(e)) return;
    const dx = o.x - e.x;
    const dy = o.y - e.y;
    const reach = e.radius + o.radius;
    const d2 = dx * dx + dy * dy;
    if (d2 >= reach * reach) continue;
    const d = Math.sqrt(d2) || 1e-6;
    const ux = dx / d;
    const uy = dy / d;
    const rel = (e.vx - o.vx) * ux + (e.vy - o.vy) * uy;
    if (rel <= 0) continue;
    const push = CONFIG.enemies[o.kind].pushable;
    o.vx += ux * rel * k.pass * push;
    o.vy += uy * rel * k.pass * push;
    // 推不動的（鉤手）就像撞牆一樣彈回來
    const lose = push > 0 ? rel * (1 - k.keep) : rel * (1 + k.wallBounce);
    e.vx -= ux * lose;
    e.vy -= uy * lose;
    if (rel < k.minSpeed) continue;
    if (s.shot) s.shot.combo++;
    emit(s, { t: 'bump', x: (e.x + o.x) / 2, y: (e.y + o.y) / 2, combo: s.shot ? s.shot.combo : 0 });
    const damage = k.bumpDamage * knockFactor(s);
    zapEnemy(s, o, damage, 'bump');
    zapEnemy(s, e, damage, 'bump');
  }
}
