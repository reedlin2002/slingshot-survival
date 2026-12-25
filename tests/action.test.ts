import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config.ts';
import { applyInput, createGame, isWaiting, step } from '../src/sim/game.ts';
import { forecast, previewShot, trialShot } from '../src/sim/trial.ts';
import type { GameEvent, GameState } from '../src/sim/types.ts';
import { addEnemy, addProp, arena, fire, place, RIGHT, runToInput, shoot, tuck, UP } from './helpers.ts';

/** 發射後走 n 步 */
function fly(s: GameState, who: number, angle: number, steps: number): void {
  fire(s, who, angle);
  for (let i = 0; i < steps; i++) step(s);
}

function finishShot(s: GameState): GameEvent[] {
  const log = [...s.events];
  while (s.phase === 'shot') {
    step(s);
    log.push(...s.events);
  }
  return log;
}

describe('急轉', () => {
  it('飛行中再給一個角度就當場改方向，速度補回初速的幾成', () => {
    const s = arena();
    tuck(s, 0);
    place(s, 0, 180, 500);
    fly(s, 0, UP, 40);
    s.shot!.speed = 100;
    const at = { x: s.shot!.x, y: s.shot!.y };
    expect(applyInput(s, { who: 0, angle: RIGHT })).toBe(true);
    expect(s.shot).toMatchObject({ ...at, turns: 0, turned: 1 });
    expect(s.shot!.dx).toBeCloseTo(1, 12);
    expect(s.shot!.speed).toBeCloseTo(CONFIG.heroes.boxer.speed * CONFIG.turn.speed, 9);
  });

  it('還很快的時候急轉不會變慢', () => {
    const s = arena();
    tuck(s, 0);
    fly(s, 0, UP, 3);
    const speed = s.shot!.speed;
    applyInput(s, { who: 0, angle: RIGHT });
    expect(s.shot!.speed).toBe(speed);
  });

  it('一般人一次、快遞員兩次；同一發每殺幾隻多一次，最多存 3 次', () => {
    const { killsPer } = CONFIG.turn;
    const start = [0, 1, 2, 3].map((who) => {
      const s = arena();
      fire(s, who, UP);
      return s.shot!.turns;
    });
    expect(start).toEqual([1, 2, 1, 1]);

    const s = arena();
    tuck(s, 0);
    place(s, 0, 180, 540);
    for (let i = 0; i < 12; i++) addEnemy(s, 'zombie', 180, 480 - i * 35, 1);
    const { shot, log } = shoot(s, 0, UP);
    expect(shot.kills).toBe(12);
    // 剛好在第 killsPer、2×killsPer 隻的時候各多一次（事件是先給急轉、再報這一隻死了），之後存滿就不再多
    const seen: number[] = [];
    let kills = 0;
    for (const e of log) {
      if (e.t === 'kill') kills++;
      if (e.t === 'charge') seen.push(kills + 1);
    }
    expect(seen).toEqual([killsPer, killsPer * 2]);
    expect(log.filter((e) => e.t === 'charge').map((e) => e.turns)).toEqual([2, 3]);
    expect(shot.turns).toBe(CONFIG.turn.max);
  });

  it('拳擊手：震開身邊的敵人，下一次撞擊傷害加倍、只加倍一次', () => {
    const s = arena();
    tuck(s, 0);
    place(s, 0, 180, 400);
    const near = addEnemy(s, 'zombie', 240, 400, 1e6);
    fly(s, 0, UP, 1);
    applyInput(s, { who: 0, angle: UP });
    expect(near.hp).toBe(1e6 - 12);
    expect(near.vx).toBeGreaterThan(300);
    addEnemy(s, 'grappler', 180, 250, 1e6);
    addEnemy(s, 'grappler', 180, 460, 1e6);
    const hits = finishShot(s).filter((e) => e.t === 'hit');
    expect(hits[0]!.damage).toBeCloseTo(32, 9);
    expect(hits[1]!.damage).toBeCloseTo(16 * 1.05, 9);
  });

  it('快遞員：急轉後短時間內貫穿，沒打死也不會彈開，而且每隻只撞一下', () => {
    const s = arena();
    tuck(s, 1);
    place(s, 1, 180, 500);
    addEnemy(s, 'zombie', 180, 380, 1e6);
    addEnemy(s, 'zombie', 180, 300, 1e6);
    fly(s, 1, UP, 1);
    applyInput(s, { who: 1, angle: UP });
    const log = [...s.events];
    while (s.shot!.pierce > 1) {
      step(s);
      log.push(...s.events);
    }
    expect(s.shot!.dy).toBeCloseTo(-1, 9);
    expect(s.shot!.y).toBeLessThan(290);
    expect(log.filter((e) => e.t === 'hit').length).toBe(2);
  });

  it('工人：把身邊的敵人震暈一輪，那一輪不走也不咬', () => {
    const s = arena();
    tuck(s, 2);
    place(s, 2, 180, 300);
    place(s, 0, 80, 300);
    const z = addEnemy(s, 'zombie', 109, 300, 1e6);
    const far = addEnemy(s, 'zombie', 300, 60, 1e6);
    const from = { x: far.x, y: far.y };
    fly(s, 2, UP, 1);
    applyInput(s, { who: 2, angle: UP });
    expect(z.stun).toBe(1);
    expect(far.stun).toBe(0);
    z.vx = z.vy = 0;
    const log = runToInput(s);
    expect(log.some((e) => e.t === 'hurt' && e.who === 0)).toBe(false);
    expect({ x: z.x, y: z.y }).toEqual({ x: 109, y: 300 });
    expect({ x: far.x, y: far.y }).not.toEqual(from);
    // 下一輪就醒了
    expect(z.stun).toBe(0);
    fire(s, 3, UP);
    expect(runToInput(s).some((e) => e.t === 'hurt' && e.who === 0)).toBe(true);
  });

  it('護理師：自己和身邊的隊友回血，遠的沒有', () => {
    const s = arena();
    tuck(s, 3);
    s.heroes.forEach((h) => (h.hp = 50));
    place(s, 3, 180, 300);
    place(s, 0, 100, 300);
    fly(s, 3, UP, 1);
    applyInput(s, { who: 3, angle: UP });
    expect(s.heroes.map((h) => h.hp)).toEqual([60, 50, 50, 60]);
  });

  it('可以最後一轉去救人：先清怪，再轉向被抓的隊友', () => {
    const s = arena();
    tuck(s, 0);
    place(s, 0, 180, 500);
    addEnemy(s, 'zombie', 180, 400, 1);
    const g = addEnemy(s, 'grappler', 320, 360, 1e6);
    place(s, 1, 286, 360);
    s.heroes[1]!.status = 'grabbed';
    g.holding = 1;
    fire(s, 0, UP);
    while (s.shot!.y > 360) step(s);
    applyInput(s, { who: 0, angle: RIGHT });
    const shot = s.shot!;
    finishShot(s);
    expect(shot).toMatchObject({ kills: 1, rescued: 1 });
    expect(s.heroes[1]!.status).toBe('ready');
  });

  it('同 seed、同樣的步數給同樣的急轉，結果完全相同', () => {
    const play = () => {
      const s = createGame(11);
      const log: GameEvent[] = [];
      for (let i = 0; i < 40 && s.phase !== 'over'; i++) {
        const a = (i * 2.399) % (Math.PI * 2);
        applyInput(s, s.phase === 'pick' ? { who: 0, angle: i % 3 } : { who: s.turn, angle: a });
        for (let n = 0; !isWaiting(s); n++) {
          if (n === 30 + i) applyInput(s, { who: s.turn, angle: a + 2 });
          step(s);
          log.push(...s.events);
        }
      }
      expect(log.some((e) => e.t === 'bump')).toBe(true);
      return JSON.stringify({ s, log });
    };
    expect(play()).toBe(play());
  });

  it('飛行中的預覽和試射跟真的急轉走一樣的路，也不會動到原本的狀態', () => {
    const s = createGame(5);
    fly(s, 0, -1.2, 30);
    const snapshot = JSON.stringify(s);
    const preview = previewShot(s, 0, 0.4, 2);
    const trial = trialShot(s, 0, 0.4);
    expect(JSON.stringify(s)).toBe(snapshot);
    applyInput(s, { who: 0, angle: 0.4 });
    const shot = s.shot!;
    const corners = [{ x: shot.x, y: shot.y }];
    while (s.phase === 'shot') {
      const seen = shot.bounces;
      step(s);
      if (shot.bounces > seen && corners.length < 3) corners.push({ x: shot.x, y: shot.y });
    }
    expect(preview.points).toEqual(corners);
    expect(trial).toEqual(shot);
  });
});

describe('撞飛', () => {
  it('沒打死的殭屍會滑出去，撞到另一隻兩邊各受 8，也算連擊', () => {
    const s = arena();
    tuck(s, 0);
    place(s, 0, 180, 500);
    const a = addEnemy(s, 'zombie', 180, 400, 1e6);
    const b = addEnemy(s, 'zombie', 180, 340, 1e6);
    const { shot, log } = shoot(s, 0, UP);
    const bumps = log.filter((e) => e.t === 'bump').length;
    const zaps = (id: number) => log.flatMap((e) => (e.t === 'zap' && e.source === 'bump' && e.enemy === id ? [e.damage] : []));
    expect(bumps).toBeGreaterThanOrEqual(1);
    expect(zaps(a.id)).toEqual(Array(bumps).fill(8));
    expect(zaps(b.id)).toEqual(Array(bumps).fill(8));
    expect(b.y).toBeLessThan(330);
    expect(a.y).toBeLessThan(390);
    expect(shot.combo).toBe(log.filter((e) => e.t === 'hit').length + bumps);
  });

  it('滑去撞牆受 8 傷害，這樣打死也算擊殺', () => {
    const s = arena();
    tuck(s, 0);
    place(s, 0, 180, 200);
    addEnemy(s, 'zombie', 180, 60, 16 + 5);
    const { shot, log } = shoot(s, 0, UP);
    expect(log.some((e) => e.t === 'zap' && e.source === 'slam' && e.damage === 8 && e.dead)).toBe(true);
    expect(shot.kills).toBe(1);
  });

  it('鉤手推不動', () => {
    const s = arena();
    tuck(s, 0);
    place(s, 0, 180, 400);
    const g = addEnemy(s, 'grappler', 180, 200, 1e6);
    shoot(s, 0, UP);
    expect({ x: g.x, y: g.y }).toEqual({ x: 180, y: 200 });
  });

  it('要等被撞飛的敵人都停了，這一發才算結束', () => {
    const s = arena();
    tuck(s, 0);
    place(s, 0, 180, 300);
    const z = addEnemy(s, 'zombie', 180, 262, 1e6);
    fire(s, 0, UP);
    while (s.shot!.combo === 0) step(s);
    s.shot!.speed = 1;
    step(s);
    expect(s.shot).toMatchObject({ done: true });
    expect(applyInput(s, { who: 0, angle: RIGHT })).toBe(false);
    finishShot(s);
    expect(Math.abs(z.vx) + Math.abs(z.vy)).toBe(0);
  });
});

describe('場景機關', () => {
  it('瓦斯桶：撞到就爆，一桶會引爆另一桶，爆完就沒了', () => {
    const s = arena();
    tuck(s, 0);
    place(s, 0, 180, 500);
    addProp(s, 'gas', 180, 300);
    addProp(s, 'gas', 180, 220);
    const z = addEnemy(s, 'zombie', 240, 300, 1000);
    const { log } = shoot(s, 0, UP);
    expect(log.filter((e) => e.t === 'blast' && e.source === 'gas').length).toBe(2);
    expect(z.hp).toBeLessThanOrEqual(1000 - 45);
    expect(s.props.length).toBe(0);
    // 第二桶離他 108，超過 85 + 16，炸不到
    expect(s.heroes[0]!.hp).toBe(100 - 12);
  });

  it('被撞飛的殭屍也會引爆瓦斯桶', () => {
    const s = arena();
    tuck(s, 0);
    place(s, 0, 180, 540);
    addEnemy(s, 'zombie', 180, 440, 1e6);
    addProp(s, 'gas', 180, 380);
    const { log } = shoot(s, 0, UP);
    const first = log.findIndex((e) => e.t === 'prop');
    expect(first).toBeGreaterThan(0);
    // 第一下撞的是殭屍，瓦斯桶是殭屍撞爆的
    expect(log.slice(0, first).filter((e) => e.t === 'wall').length).toBe(0);
  });

  it('變電箱：電到範圍內的敵人並電暈，4 輪後才能再用', () => {
    const s = arena();
    tuck(s, 0);
    place(s, 0, 180, 500);
    const p = addProp(s, 'power', 180, 300);
    const near = addEnemy(s, 'zombie', 270, 300, 1000);
    const far = addEnemy(s, 'zombie', 330, 60, 1000);
    const { log } = shoot(s, 0, UP);
    expect(log.filter((e) => e.t === 'prop').length).toBe(1);
    expect(near).toMatchObject({ hp: 988, stun: 1 });
    expect(far).toMatchObject({ hp: 1000, stun: 0 });
    expect(p.wait).toBe(4);
    s.enemies = [];
    runToInput(s);
    expect(p.wait).toBe(3);
  });

  it('輪胎堆：彈開而且變快，但不會超過初速的 1.1 倍', () => {
    const s = arena();
    tuck(s, 0);
    place(s, 0, 180, 500);
    addProp(s, 'tire', 180, 300);
    fire(s, 0, UP);
    let before = 0;
    while (s.shot!.walls === 0) {
      before = s.shot!.speed;
      step(s);
    }
    expect(s.shot!.dy).toBeGreaterThan(0);
    expect(s.shot!.speed).toBeGreaterThan(before);
    expect(s.shot!.speed).toBeLessThanOrEqual(1100 + 1e-9);
  });
});

describe('預告', () => {
  it('說會受的傷，跟真的過一輪完全一樣，而且不會動到原本的狀態', () => {
    const s = arena();
    tuck(s, 0);
    place(s, 0, 180, 60);
    place(s, 3, 180, 300);
    addEnemy(s, 'zombie', 180, 240, 1e6);
    addEnemy(s, 'zombie', 240, 300, 1e6);
    addEnemy(s, 'zombie', 40, 160, 1e6);
    const snapshot = JSON.stringify(s);
    const seen = forecast(s);
    expect(JSON.stringify(s)).toBe(snapshot);
    const { bite } = CONFIG.enemies.zombie;
    expect(seen.hurts).toEqual([0, 0, 0, bite * 2]);
    expect(seen.attackers.length).toBe(2);
    // 橫著飛，不碰到任何人
    fire(s, 0, RIGHT);
    const hurt = runToInput(s).filter((e) => e.t === 'hurt');
    expect(hurt.map((e) => [e.who, e.damage])).toEqual([
      [3, bite],
      [3, bite],
    ]);
  });

  it('鉤手這一輪要抓誰，先說', () => {
    const s = arena();
    const g = addEnemy(s, 'grappler', 288, 340, 1e6);
    g.timer = 0;
    expect(forecast(s).grabs).toEqual([{ enemy: g.id, who: 3 }]);
    g.timer = 2;
    g.timerSince = s.totalRounds;
    expect(forecast(s).grabs).toEqual([]);
  });
});
