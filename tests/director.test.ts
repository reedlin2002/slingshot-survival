import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config.ts';
import { direct, pressureOf } from '../src/sim/director.ts';
import { createGame } from '../src/sim/game.ts';
import { seedRng } from '../src/sim/rng.ts';
import type { GameEvent, GameState } from '../src/sim/types.ts';
import { addEnemy, arena, place } from './helpers.ts';

/** 只跑導演：當作第 round 輪結束，回傳這一輪的事件 */
function runRound(s: GameState, round: number): GameEvent[] {
  s.round = round - 1;
  s.events = [];
  direct(s);
  return [...s.events];
}

/** 讓壓力固定在 p：靠失血堆出來 */
function setLoss(s: GameState, loss: number): void {
  for (const h of s.heroes) h.hp = CONFIG.hero.maxHp - loss;
}

const has = (log: GameEvent[], t: GameEvent['t']) => log.some((e) => e.t === t);
const spawned = (log: GameEvent[]) => log.filter((e) => e.t === 'spawn').length;

describe('壓力', () => {
  it('平均失血×0.5 + 被抓×20 + 倒地×25 + 離人 90 內的敵人×3', () => {
    const s = arena();
    expect(pressureOf(s)).toBe(0);
    s.heroes[0]!.hp = 60;
    expect(pressureOf(s)).toBeCloseTo(5, 9);
    s.heroes[1]!.status = 'grabbed';
    expect(pressureOf(s)).toBeCloseTo(25, 9);
    s.heroes[2]!.status = 'down';
    s.heroes[2]!.hp = 0;
    expect(pressureOf(s)).toBeCloseTo((140 / 4) * 0.5 + 20 + 25, 9);
    addEnemy(s, 'zombie', 288, 532 - 89);
    addEnemy(s, 'zombie', 288, 532 - 91);
    expect(pressureOf(s)).toBeCloseTo((140 / 4) * 0.5 + 45 + 3, 9);
  });

  it('上限 100', () => {
    const s = arena();
    for (const h of s.heroes) {
      h.hp = 0;
      h.status = 'down';
    }
    expect(pressureOf(s)).toBe(100);
  });
});

describe('屍潮', () => {
  it('前一輪先預告，下一輪來 size+n×perRoom 隻，兩次至少隔 4 輪', () => {
    const { size, perRoom } = CONFIG.director.horde;
    for (let room = 1; room <= 5; room++) {
      const s = arena(room);
      const warns: number[] = [];
      const hordes: number[] = [];
      for (let r = 1; r <= 12; r++) {
        s.enemies = [];
        const log = runRound(s, r);
        if (has(log, 'warn')) warns.push(r);
        const horde = log.find((e) => e.t === 'horde');
        if (horde) {
          hordes.push(r);
          expect(horde.count).toBe(size + perRoom * room);
          expect(spawned(log)).toBeGreaterThanOrEqual(size + perRoom * room);
        }
      }
      expect(hordes).toEqual([4, 8, 12]);
      expect(warns).toEqual([3, 7, 11]);
    }
  });

  it('壓力 50 以上不會預告屍潮', () => {
    const s = arena();
    setLoss(s, 100);
    for (const h of s.heroes) h.hp = 0.001;
    expect(pressureOf(s)).toBeGreaterThanOrEqual(49.9);
    s.heroes[0]!.status = 'grabbed';
    s.director.reliefUntil = 2;
    for (let r = 3; r <= 6; r++) expect(has(runRound(s, r), 'warn')).toBe(false);
  });

  it('從預告的那一邊來', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = arena(1, seed);
      s.heroes.forEach((h, i) => place(s, h.id, 120 + i * 40, 280));
      runRound(s, 3);
      const edge = s.director.hordeEdge;
      s.enemies = [];
      const horde = runRound(s, 4).find((e) => e.t === 'horde');
      expect(horde?.edge).toBe(edge);
      const r = CONFIG.enemies.zombie.radius;
      const onEdge = s.enemies.filter((e) =>
        edge === 'top' ? e.y === r : edge === 'bottom' ? e.y === 560 - r : edge === 'left' ? e.x === r : e.x === 360 - r,
      );
      expect(onEdge.length).toBeGreaterThanOrEqual(CONFIG.director.horde.size + CONFIG.director.horde.perRoom);
    }
  });
});

describe('停止生怪', () => {
  it('壓力 ≥60 就停 2 輪，之後至少隔 4 輪才能再停', () => {
    const s = arena(5);
    s.heroes[0]!.status = 'grabbed';
    s.heroes[1]!.status = 'grabbed';
    s.heroes[2]!.status = 'grabbed';
    expect(pressureOf(s)).toBeGreaterThanOrEqual(60);
    const starts: number[] = [];
    const quiet: number[] = [];
    for (let r = 1; r <= 14; r++) {
      if (r === 4) continue; // 巨漢登場那一輪另外測
      s.enemies = [];
      s.screams = 4;
      const log = runRound(s, r);
      if (has(log, 'relief')) starts.push(r);
      if (spawned(log) === 0) quiet.push(r);
    }
    expect(starts).toEqual([1, 7, 13]);
    expect(quiet).toEqual([1, 2, 7, 8, 13, 14]);
  });

  it('每間第一次停時，血最少的人 +30，第二次就不補了', () => {
    const s = arena();
    s.heroes.forEach((h, i) => (h.hp = [40, 20, 60, 50][i]!));
    s.heroes[0]!.status = 'grabbed';
    s.heroes[2]!.status = 'grabbed';
    runRound(s, 1);
    expect(s.heroes.map((h) => h.hp)).toEqual([40, 50, 60, 50]);
    s.heroes[1]!.hp = 5;
    s.heroes[3]!.hp = 5;
    expect(has(runRound(s, 7), 'relief')).toBe(true);
    expect(s.heroes[1]!.hp).toBe(5);
  });

  it('開始停止生怪時，預告中的屍潮取消', () => {
    const s = arena();
    expect(has(runRound(s, 3), 'warn')).toBe(true);
    for (const h of s.heroes.slice(0, 3)) h.status = 'grabbed';
    const log = runRound(s, 4);
    expect(has(log, 'horde')).toBe(false);
    expect(s.director.hordeAt).toBe(0);
  });
});

describe('平時生怪', () => {
  const { base, perRoom, perDoorRound } = CONFIG.director.trickle;

  /** 固定壓力在 50–60 之間：不會有屍潮也不會停，只剩平時的量 */
  function average(room: number, doorRounds: number): number {
    let total = 0;
    const games = 3000;
    const s = arena(room);
    const c = CONFIG.rooms[room - 1]!;
    for (let i = 0; i < games; i++) {
      s.rng = seedRng(i);
      s.enemies = [];
      s.director.lastHorde = 999;
      s.doorOpen = doorRounds > 0;
      const round = doorRounds > 0 ? c.doorAfter + doorRounds : 1;
      total += runRound(s, round).filter((e) => e.t === 'spawn' && e.kind === 'zombie').length;
    }
    return total / games;
  }

  it('每輪平均 base+perRoom×n 隻', () => {
    for (let room = 1; room <= 5; room++) expect(average(room, 0)).toBeCloseTo(base + perRoom * room, 1);
  });

  it('門開後每輪再累加 perDoorRound', () => {
    for (const k of [1, 2, 5]) expect(average(1, k)).toBeCloseTo(base + perRoom + perDoorRound * k, 1);
  });

  it('從邊緣出現、離人至少 90、場上不超過上限', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const s = createGame(seed);
      s.room = 5;
      s.enemies = [];
      s.heroes.forEach((h, i) => place(s, h.id, 40 + ((seed * 37 + i * 83) % 280), 40 + ((seed * 53 + i * 131) % 480)));
      s.screams = 60;
      runRound(s, 1);
      expect(s.enemies.length).toBe(CONFIG.director.maxEnemies);
      for (const e of s.enemies) {
        const atEdge = e.x === e.radius || e.x === 360 - e.radius || e.y === e.radius || e.y === 560 - e.radius;
        expect(atEdge).toBe(true);
        for (const h of s.heroes) expect(Math.hypot(h.x - e.x, h.y - e.y)).toBeGreaterThanOrEqual(90);
      }
    }
  });
});

describe('特殊殭屍', () => {
  const { every, grapplerChance } = CONFIG.director.special;

  it('每 every 輪補一隻，同時最多 1/1/2/2/2 隻', () => {
    [1, 1, 2, 2, 2].forEach((max, i) => {
      const s = arena(i + 1);
      const at: number[] = [];
      for (let r = 1; r <= 12; r++) {
        const before = s.enemies.length;
        const log = runRound(s, r);
        const specials = log.filter((e) => e.t === 'spawn' && (e.kind === 'grappler' || e.kind === 'burster'));
        if (specials.length > 0) at.push(r);
        expect(specials.length).toBeLessThanOrEqual(1);
        expect(s.enemies.length).toBeGreaterThanOrEqual(before);
        const alive = s.enemies.filter((e) => e.kind === 'grappler' || e.kind === 'burster').length;
        expect(alive).toBeLessThanOrEqual(max);
      }
      expect(at).toEqual(max === 1 ? [every] : [every, every * 2]);
    });
  });

  it('62% 鉤手、38% 爆裂者，鉤手不會堵在出口', () => {
    let grapplers = 0;
    const n = 3000;
    const s = arena();
    for (let i = 0; i < n; i++) {
      s.rng = seedRng(i + 1);
      s.enemies = [];
      s.director.lastHorde = 999;
      runRound(s, every);
      const e = s.enemies.find((v) => v.kind !== 'zombie')!;
      if (e.kind !== 'grappler') continue;
      grapplers++;
      const overDoor = e.y < 66 && Math.abs(e.x - 180) < 45 + 33;
      expect(overDoor).toBe(false);
    }
    expect(grapplers / n).toBeCloseTo(grapplerChance, 1);
  });

  it('巨漢只在第 5 間第 4 輪登場', () => {
    for (let room = 1; room <= 5; room++) {
      const s = arena(room);
      const at: number[] = [];
      for (let r = 1; r <= 12; r++) if (runRound(s, r).some((e) => e.t === 'spawn' && e.kind === 'giant')) at.push(r);
      expect(at).toEqual(room === 5 ? [4] : []);
    }
  });
});
