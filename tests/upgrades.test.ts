import { describe, expect, it } from 'vitest';
import { CONFIG, type UpgradeId } from '../src/config.ts';
import { applyInput, closeDoorInput, createGame } from '../src/sim/game.ts';
import type { GameState } from '../src/sim/types.ts';
import { UPGRADE_IDS } from '../src/sim/upgrades.ts';
import { addEnemy, arena, fire, heroR, place, runToInput, shoot, tuck, UP } from './helpers.ts';

function clearedRoom(seed: number): GameState {
  const s = createGame(seed);
  s.doorOpen = true;
  s.heroes[0]!.status = 'inside';
  s.turn = 1;
  applyInput(s, closeDoorInput(s)!);
  runToInput(s);
  return s;
}

/** 拳擊手在下面、面前一隻打不死的殭屍 */
function duel(id: UpgradeId, level: number): GameState {
  const s = arena();
  tuck(s, 0);
  place(s, 0, 180, 500);
  s.upgrades[id] = level;
  return s;
}

describe('三選一', () => {
  it('規格的十種加上改版的兩種都在，過關後給 3 張不同的', () => {
    expect([...UPGRADE_IDS].sort()).toEqual(
      ['armor', 'blast', 'bomb', 'knock', 'power', 'rescue', 'skill', 'spark', 'speed', 'start', 'turn', 'wall'].sort(),
    );
    const seen = new Set<UpgradeId>();
    for (let seed = 1; seed <= 60; seed++) {
      const s = clearedRoom(seed);
      expect(s.phase).toBe('pick');
      expect(new Set(s.offer).size).toBe(3);
      s.offer.forEach((id) => seen.add(id));
    }
    expect(seen.size).toBe(12);
  });

  it('只能選牌面上的三張，選了就進下一間，可以重複拿', () => {
    const s = clearedRoom(1);
    for (const bad of [3, -1, 0.5, NaN]) expect(applyInput(s, { who: 0, angle: bad })).toBe(false);
    s.offer = ['power', 'armor', 'spark'];
    s.upgrades.armor = 1;
    expect(applyInput(s, { who: 0, angle: 1 })).toBe(true);
    expect(s.upgrades.armor).toBe(2);
    expect(s.room).toBe(2);
    expect(s.phase).toBe('aim');
  });
});

describe('十種強化', () => {
  it('碰撞傷害 +30%', () => {
    for (const [level, want] of [
      [1, 16 * 1.3],
      [2, 16 * 1.6],
    ] as const) {
      const s = duel('power', level);
      addEnemy(s, 'zombie', 180, 300, 1e6);
      const hit = shoot(s, 0, UP).log.find((e) => e.t === 'hit')!;
      expect(hit.damage).toBeCloseTo(want, 9);
    }
  });

  it('同一發每撞一次牆傷害 +10%', () => {
    const s = duel('wall', 1);
    // 先往下撞一次牆，再往上撞到殭屍
    addEnemy(s, 'zombie', 180, 300, 1e6);
    const hit = shoot(s, 0, Math.PI / 2).log.find((e) => e.t === 'hit')!;
    expect(hit.damage).toBeCloseTo(16 * 1.1, 9);
  });

  it('初速 +15%', () => {
    const s = duel('speed', 1);
    fire(s, 0, UP);
    expect(s.shot!.speed).toBeCloseTo(1150, 9);
  });

  it('友情技 +40%：傷害和回血都算', () => {
    const s = duel('skill', 1);
    place(s, 1, 180, 300);
    place(s, 3, 180, 200);
    s.heroes[2]!.hp = 50;
    addEnemy(s, 'zombie', 320, 60, 1e6);
    const { log } = shoot(s, 0, UP);
    expect(log.find((e) => e.t === 'zap')!.damage).toBeCloseTo(18 * 1.4, 9);
    expect(s.heroes[2]!.hp).toBeCloseTo(64, 9);
  });

  it('救人或扶人時雙方 +15 血', () => {
    const rescue = duel('rescue', 1);
    rescue.heroes[0]!.hp = 50;
    rescue.heroes[1]!.hp = 40;
    const g = addEnemy(rescue, 'grappler', 180, 100);
    place(rescue, 1, 180, 100 + heroR + g.radius + 1);
    rescue.heroes[1]!.status = 'grabbed';
    g.holding = 1;
    shoot(rescue, 0, UP);
    expect(rescue.heroes.slice(0, 2).map((h) => h.hp)).toEqual([65, 55]);

    const revive = duel('rescue', 2);
    revive.heroes[0]!.hp = 50;
    place(revive, 1, 180, 300);
    revive.heroes[1]!.hp = 0;
    revive.heroes[1]!.status = 'down';
    shoot(revive, 0, UP);
    expect(revive.heroes.slice(0, 2).map((h) => h.hp)).toEqual([80, 60]);
  });

  it('爆裂者範圍 +40%，而且不傷自己人', () => {
    const s = duel('blast', 1);
    addEnemy(s, 'burster', 180, 300, 1);
    const far = addEnemy(s, 'zombie', 300, 300, 1000);
    const { log } = shoot(s, 0, UP);
    expect(log.find((e) => e.t === 'blast')!.radius).toBeCloseTo(112, 9);
    expect(far.hp).toBe(960);
    expect(s.heroes.map((h) => h.hp)).toEqual([100, 100, 100, 100]);
  });

  it('每 5 連擊電最近 2 隻各 20', () => {
    const s = duel('spark', 1);
    // 夾在牆和推不動的鉤手中間，至少撞 5 次
    place(s, 0, 18, 280);
    addEnemy(s, 'grappler', 54, 280, 1e6);
    addEnemy(s, 'zombie', 100, 280, 1e6);
    addEnemy(s, 'zombie', 300, 280, 1e6);
    const { shot, log } = shoot(s, 0, 0);
    const zaps = log.filter((e) => e.t === 'zap' && e.source === 'spark');
    expect(shot.combo).toBeGreaterThanOrEqual(5);
    expect(zaps.length).toBe(Math.floor(shot.combo / 5) * 2);
    expect(zaps.every((e) => e.t === 'zap' && e.damage === 20)).toBe(true);
    expect(s.enemies[2]!.hp).toBe(1e6);
  });

  it('受傷 −20%，疊兩張是 0.8×0.8', () => {
    const { bite } = CONFIG.enemies.zombie;
    for (const [level, want] of [
      [1, bite * 0.8],
      [2, bite * 0.8 * 0.8],
    ] as const) {
      const s = duel('armor', level);
      addEnemy(s, 'zombie', s.heroes[3]!.x, s.heroes[3]!.y - 40, 1e6);
      fire(s, 0, UP);
      const hurt = runToInput(s).find((e) => e.t === 'hurt')!;
      expect(hurt.damage).toBeCloseTo(want, 9);
    }
  });

  it('每間開場全隊 +15 血，不超過上限', () => {
    const s = clearedRoom(1);
    s.heroes[0]!.hp = 95;
    s.offer = ['start', 'armor', 'spark'];
    applyInput(s, { who: 0, angle: 0 });
    expect(s.heroes.map((h) => h.hp)).toEqual([100, 45, 45, 45]);
  });

  it('單發每殺 5 隻就地小爆炸：半徑 60、25 傷害、不傷自己人', () => {
    const s = duel('bomb', 1);
    for (let i = 0; i < 5; i++) addEnemy(s, 'zombie', 180, 420 - i * 40, 1);
    const near = addEnemy(s, 'zombie', 235, 260, 1000);
    const far = addEnemy(s, 'zombie', 320, 260, 1000);
    const { shot, log } = shoot(s, 0, UP);
    const booms = log.filter((e) => e.t === 'blast');
    expect(shot.kills).toBe(5);
    expect(booms.length).toBe(1);
    expect(booms[0]).toMatchObject({ radius: CONFIG.upgrades.bomb.radius, source: 'bomb' });
    expect(near.hp).toBe(975);
    expect(far.hp).toBe(1000);
    expect(s.heroes.every((h) => h.hp === 100)).toBe(true);
  });
});
