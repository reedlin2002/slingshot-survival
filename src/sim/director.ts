import { CONFIG } from '../config.ts';
import { emit, healHero, isAwake } from './combat.ts';
import { createEnemy } from './enemies.ts';
import { clamp, distance } from './math.ts';
import { random } from './rng.ts';
import { edgeSpot, openingSpot, randomEdge } from './spawn.ts';
import type { Director, Edge, GameState } from './types.ts';

export function newDirector(): Director {
  return { pressure: 0, lastHorde: 0, hordeAt: 0, hordeEdge: 'top', reliefUntil: 0 };
}

/** 開場：殭屍 4+n 隻 */
export function openRoom(s: GameState): void {
  s.director = newDirector();
  const z = CONFIG.enemies.zombie;
  const count = z.opening + z.openingPerRoom * s.room;
  for (let i = 0; i < count; i++) {
    const p = openingSpot(s, z.radius);
    createEnemy(s, 'zombie', p.x, p.y);
  }
}

/** 壓力：全隊有多慘。平均失血算四個人，死亡算失血 100。 */
export function pressureOf(s: GameState): number {
  const c = CONFIG.director.pressure;
  const lost = s.heroes.reduce((sum, h) => sum + (CONFIG.hero.maxHp - h.hp), 0) / s.heroes.length;
  const grabbed = s.heroes.filter((h) => h.status === 'grabbed').length;
  const down = s.heroes.filter((h) => h.status === 'down').length;
  const people = s.heroes.filter((h) => h.status !== 'inside' && h.status !== 'dead');
  const near = s.enemies.filter((e) => people.some((h) => distance(h.x, h.y, e.x, e.y) <= c.nearRange)).length;
  return clamp(lost * c.hpLoss + grabbed * c.grabbed + down * c.down + near * c.near, 0, c.max);
}

/** 每輪最後：看壓力決定這一輪生什麼 */
export function direct(s: GameState): void {
  const c = CONFIG.director;
  const room = CONFIG.rooms[s.room - 1]!;
  const d = s.director;
  /** 正要結束的這一輪是這間的第幾輪 */
  const round = s.round + 1;
  d.pressure = pressureOf(s);

  // 巨漢照表登場，不管壓力
  if (room.giantRound === round) {
    const p = edgeSpot(s, CONFIG.enemies.giant.radius, { edge: 'top' });
    createEnemy(s, 'giant', p.x, p.y);
  }

  if (relieving(s, round)) {
    // 喘口氣：什麼都不生，預告中的屍潮也取消
    s.screams = 0;
    d.hordeAt = 0;
    return;
  }

  if (d.hordeAt === round) {
    const count = c.horde.size + c.horde.perRoom * s.room;
    emit(s, { t: 'horde', edge: d.hordeEdge, count });
    spawnZombies(s, count, d.hordeEdge);
    d.lastHorde = round;
    d.hordeAt = 0;
  } else if (d.pressure < c.horde.below && round + 1 - d.lastHorde >= c.horde.every) {
    d.hordeAt = round + 1;
    d.hordeEdge = randomEdge(s);
    emit(s, { t: 'warn', edge: d.hordeEdge });
  }

  spawnZombies(s, s.screams);
  s.screams = 0;

  const doorRounds = s.doorOpen ? round - room.doorAfter : 0;
  spawnZombies(s, roll(s, c.trickle.base + c.trickle.perRoom * s.room + c.trickle.perDoorRound * doorRounds));

  if (round % c.special.every === 0) spawnSpecial(s, room.maxSpecials);
}

/** 這一輪是不是在停止生怪；壓力夠高而且隔得夠久就開始停 */
function relieving(s: GameState, round: number): boolean {
  const c = CONFIG.director.relief;
  const d = s.director;
  if (round <= d.reliefUntil) return true;
  const first = d.reliefUntil === 0;
  if (d.pressure < c.at || (!first && round - d.reliefUntil <= c.gap)) return false;
  d.reliefUntil = round + c.rounds - 1;
  emit(s, { t: 'relief' });
  if (first) {
    const awake = s.heroes.filter(isAwake);
    if (awake.length > 0) healHero(s, awake.reduce((a, b) => (b.hp < a.hp ? b : a)), c.heal);
  }
  return true;
}

function spawnZombies(s: GameState, count: number, edge?: Edge): void {
  for (let i = 0; i < count && s.enemies.length < CONFIG.director.maxEnemies; i++) {
    const p = edgeSpot(s, CONFIG.enemies.zombie.radius, edge ? { edge } : {});
    createEnemy(s, 'zombie', p.x, p.y);
  }
}

function spawnSpecial(s: GameState, max: number): void {
  const now = s.enemies.filter((e) => e.kind === 'grappler' || e.kind === 'burster').length;
  if (now >= max || s.enemies.length >= CONFIG.director.maxEnemies) return;
  const kind = random(s) < CONFIG.director.special.grapplerChance ? 'grappler' : 'burster';
  // 鉤手不會走路，別讓他生在出口正前方把門堵死
  const p = edgeSpot(s, CONFIG.enemies[kind].radius, { keepExitClear: kind === 'grappler' });
  createEnemy(s, kind, p.x, p.y);
}

/** 平均 rate 隻：整數部分一定生，小數部分看機率 */
function roll(s: GameState, rate: number): number {
  const whole = Math.floor(rate);
  return whole + (random(s) < rate - whole ? 1 : 0);
}
