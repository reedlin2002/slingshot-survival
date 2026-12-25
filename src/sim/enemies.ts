import { CONFIG, type EnemyKind } from '../config.ts';
import { emit, hurtHero, isAlive, isAwake, killEnemy, removeDead, settleBlasts } from './combat.ts';
import { keepInside, overlap, propSolid, solidsOf } from './geometry.ts';
import { clamp, direction, distance } from './math.ts';
import { settle } from './shot.ts';
import type { Enemy, GameState, Hero } from './types.ts';

export function createEnemy(s: GameState, kind: EnemyKind, x: number, y: number): Enemy {
  const c = CONFIG.enemies[kind];
  const hp = c.hp + c.hpPerRoom * s.room;
  const e: Enemy = {
    id: s.nextId++,
    kind,
    x,
    y,
    radius: c.radius,
    hp,
    maxHp: hp,
    timer: kind === 'grappler' ? CONFIG.enemies.grappler.firstGrab : 0,
    timerSince: s.totalRounds,
    holding: -1,
    vx: 0,
    vy: 0,
    stun: 0,
    guard: 0,
  };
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
    if (move === 0 || e.stun > 0) continue;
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
    // 障礙物會翻過去，機關要繞開
    if (CONFIG.enemies[e.kind].pushable > 0) {
      for (const p of s.props) {
        const hit = overlap(propSolid(p), e.x, e.y, e.radius);
        if (!hit) continue;
        e.x += hit.nx * hit.depth;
        e.y += hit.ny * hit.depth;
      }
    }
    e.x = clamp(e.x, e.radius, w - e.radius);
    e.y = clamp(e.y, e.radius, h - e.radius);
  }
}

function touchedHero(s: GameState, e: Enemy): Hero | null {
  const h = nearestHero(s, e, isAwake);
  if (!h) return null;
  return distance(h.x, h.y, e.x, e.y) <= CONFIG.hero.radius + e.radius + CONFIG.enemies.touch ? h : null;
}

/** 敵人攻擊：倒地倒數 → 殭屍咬 → 爆裂者自爆 → 巨漢出拳 → 鉤手 */
export function enemiesAct(s: GameState): void {
  countDown(s);
  const each = (kind: EnemyKind, act: (e: Enemy) => void) => {
    for (const e of s.enemies) if (e.kind === kind && isAlive(e) && e.stun === 0) act(e);
  };
  each('zombie', (e) => {
    const h = touchedHero(s, e);
    if (h) hurtHero(s, h, CONFIG.enemies.zombie.bite, 'bite');
  });
  each('burster', (e) => {
    if (touchedHero(s, e)) killEnemy(s, e);
  });
  settleBlasts(s);
  each('giant', (e) => punch(s, e));
  each('grappler', (e) => grapple(s, e));
  for (const e of s.enemies) if (e.stun > 0) e.stun--;
  removeDead(s);
}

/** 巨漢：一拳打飛。被抓的人有鉤手拉著，只會受傷。 */
function punch(s: GameState, e: Enemy): void {
  const c = CONFIG.enemies.giant;
  const h = touchedHero(s, e);
  if (!h) return;
  const held = h.status === 'grabbed';
  hurtHero(s, h, c.punch, 'punch');
  if (held) return;
  const from = { fromX: h.x, fromY: h.y };
  const d = distance(h.x, h.y, e.x, e.y) || 1;
  h.x += ((h.x - e.x) / d) * c.knock;
  h.y += ((h.y - e.y) / d) * c.knock;
  keepInside(h, CONFIG.hero.radius, solidsOf(s));
  settle(s, h);
  emit(s, { t: 'knock', who: h.id, enemy: e.id, ...from });
}

/** 鉤手：抓著人就扣血、讓他尖叫；沒抓人就倒數，時間到把最近的人拉過來 */
function grapple(s: GameState, e: Enemy): void {
  const c = CONFIG.enemies.grappler;
  const held = s.heroes[e.holding];
  if (held) {
    hurtHero(s, held, c.drain, 'drain');
    if (held.status !== 'grabbed') return;
    s.screams += c.scream;
    emit(s, { t: 'scream', who: held.id });
    return;
  }
  if (e.timer > 0 && e.timerSince < s.totalRounds) e.timer--;
  if (e.timer > 0) return;
  const h = nearestHero(s, e, (v) => v.status === 'ready');
  if (!h || distance(h.x, h.y, e.x, e.y) > c.reach) return;
  const from = { fromX: h.x, fromY: h.y };
  pullTo(s, e, h);
  h.status = 'grabbed';
  e.holding = h.id;
  emit(s, { t: 'grab', who: h.id, enemy: e.id, ...from });
}

/** 把人拉到鉤手身邊：盡量靠原本的方向，被別人佔住或出界就往旁邊轉一點 */
function pullTo(s: GameState, e: Enemy, h: Hero): void {
  const r = CONFIG.hero.radius;
  const { w, h: height } = CONFIG.field;
  const reach = r + e.radius + 1;
  const d = distance(h.x, h.y, e.x, e.y) || 1;
  const ux = (h.x - e.x) / d;
  const uy = (h.y - e.y) / d;
  const others = s.heroes.filter((o) => o.id !== h.id && o.status !== 'dead' && o.status !== 'inside');
  // 0°、+20°、−20°、+40°、−40° …
  for (let i = 0; i < 18; i++) {
    const turn = direction(((i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI) / 9);
    const x = e.x + (ux * turn.x - uy * turn.y) * reach;
    const y = e.y + (ux * turn.y + uy * turn.x) * reach;
    if (x < r || x > w - r || y < r || y > height - r) continue;
    if (others.some((o) => distance(o.x, o.y, x, y) < r * 2)) continue;
    h.x = x;
    h.y = y;
    return;
  }
  h.x = clamp(e.x + ux * reach, r, w - r);
  h.y = clamp(e.y + uy * reach, r, height - r);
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
