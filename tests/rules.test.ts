import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config.ts';
import { applyInput, closeDoorInput, createGame, step } from '../src/sim/game.ts';
import type { GameEvent, GameState } from '../src/sim/types.ts';
import { addEnemy, angleTo, arena, heroR, place, runToInput, shoot, tuck, UP } from './helpers.ts';

function count(log: GameEvent[], t: GameEvent['t']): number {
  return log.filter((e) => e.t === t).length;
}

describe('開場', () => {
  it('四個人滿血站在下緣，殭屍的數量和血照 config', () => {
    const { opening, openingPerRoom, hp, hpPerRoom } = CONFIG.enemies.zombie;
    const s = createGame(1);
    expect(s.heroes.map((h) => h.hp)).toEqual([100, 100, 100, 100]);
    expect(s.heroes.every((h) => h.status === 'ready' && h.y > CONFIG.field.h - 60)).toBe(true);
    expect(s.enemies.length).toBe(opening + openingPerRoom);
    expect(s.enemies.every((e) => e.kind === 'zombie' && e.hp === hp + hpPerRoom)).toBe(true);
    expect(s.phase).toBe('aim');
    expect(s.turn).toBe(0);
  });
});

describe('輸入', () => {
  it('不是輪到的人不能發射', () => {
    const s = createGame(1);
    expect(applyInput(s, { who: 1, angle: UP })).toBe(false);
    expect(applyInput(s, { who: 9, angle: UP })).toBe(false);
    expect(applyInput(s, { who: 0, angle: NaN })).toBe(false);
    expect(s.phase).toBe('aim');
    expect(applyInput(s, { who: 0, angle: UP })).toBe(true);
    expect(s.phase).toBe('shot');
    // 飛行中只收正在飛的人的急轉，而且次數用完就不收
    expect(applyInput(s, { who: 1, angle: UP })).toBe(false);
    expect(applyInput(s, { who: 0, angle: NaN })).toBe(false);
    expect(applyInput(s, { who: 0, angle: UP })).toBe(true);
    expect(applyInput(s, { who: 0, angle: UP })).toBe(false);
  });

  it('等輸入的時候一直呼叫 step 什麼都不會變', () => {
    const s = createGame(1);
    s.events = [];
    const before = JSON.stringify(s);
    for (let i = 0; i < 500; i++) step(s);
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe('同 seed 同輸入', () => {
  function play(seed: number, rounds: number): string {
    const s = createGame(seed);
    const log: GameEvent[] = [];
    let a = seed;
    for (let i = 0; i < rounds && s.phase !== 'over'; i++) {
      a = (a * 7.13 + 1.7) % (Math.PI * 2);
      applyInput(s, s.phase === 'pick' ? { who: 0, angle: i % 3 } : { who: s.turn, angle: a });
      log.push(...runToInput(s));
    }
    return JSON.stringify({ s, log });
  }

  it('結果完全相同，連每一步的事件都一樣', () => {
    for (const seed of [1, 7, 42, 20261225]) expect(play(seed, 60)).toBe(play(seed, 60));
  });

  it('seed 不同結果就不同', () => {
    expect(play(1, 5)).not.toBe(play(2, 5));
  });

  it('把狀態存成 JSON 再讀回來，接著玩結果還是一樣', () => {
    const a = createGame(3);
    applyInput(a, { who: 0, angle: -1.1 });
    for (let i = 0; i < 50; i++) step(a);
    const b = JSON.parse(JSON.stringify(a)) as GameState;
    runToInput(a);
    runToInput(b);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });
});

describe('輪流', () => {
  it('固定順序：拳擊手 → 快遞員 → 工人 → 護理師 → 拳擊手', () => {
    const s = arena();
    const seen: number[] = [];
    for (let i = 0; i < 5; i++) {
      seen.push(s.turn);
      s.enemies = [];
      applyInput(s, { who: s.turn, angle: 0 });
      runToInput(s);
    }
    expect(s.heroes.map((h) => h.kind)).toEqual(['boxer', 'courier', 'worker', 'nurse']);
    expect(seen).toEqual([0, 1, 2, 3, 0]);
  });

  it('輪到倒地或死亡的人：不能發射，但殭屍照樣行動、輪數照算', () => {
    for (const status of ['down', 'dead'] as const) {
      const s = arena();
      s.heroes[1]!.status = status;
      s.heroes[1]!.downLeft = 4;
      const z = addEnemy(s, 'zombie', 180, 60, 1e9);
      // 直直往上，不要順路把快遞員扶起來
      applyInput(s, { who: 0, angle: UP });
      while (s.phase !== 'skip') step(s);
      const log = [...s.events];
      const from = { x: z.x, y: z.y };
      log.push(...runToInput(s));
      expect(log.some((e) => e.t === 'skip' && e.who === 1 && e.status === status)).toBe(true);
      // 走了兩輪：拳擊手那輪、快遞員跳過那輪
      expect(s.round).toBe(2);
      expect(Math.hypot(z.x - from.x, z.y - from.y)).toBeCloseTo(45, 6);
      expect(s.turn).toBe(2);
    }
  });

  it('已進門的人直接跳過，不花一輪', () => {
    const s = arena();
    s.doorOpen = true;
    s.heroes[1]!.status = 'inside';
    applyInput(s, { who: 0, angle: 0 });
    const log = runToInput(s);
    expect(count(log, 'skip')).toBe(0);
    expect(s.round).toBe(1);
    expect(s.turn).toBe(2);
  });
});

describe('殭屍', () => {
  it('每輪走 45，碰到人咬一口', () => {
    const { bite } = CONFIG.enemies.zombie;
    const s = arena();
    tuck(s, 0);
    place(s, 0, 180, 532);
    const z = addEnemy(s, 'zombie', 180, 300, 1e9);
    applyInput(s, { who: 0, angle: 0 });
    runToInput(s);
    const moved = Math.hypot(z.x - 180, z.y - 300);
    expect(moved).toBeCloseTo(45, 6);

    const t = arena();
    addEnemy(t, 'zombie', 288, 470, 1e9);
    applyInput(t, { who: 0, angle: Math.PI });
    const log = runToInput(t);
    expect(log.filter((e) => e.t === 'hurt')).toEqual([{ t: 'hurt', who: 3, damage: bite, source: 'bite' }]);
    expect(t.heroes[3]!.hp).toBe(100 - bite);
  });
});

describe('友情技', () => {
  it('撞到站著的隊友會穿過去，每發每人只觸發一次', () => {
    const s = arena();
    tuck(s, 0);
    place(s, 0, 180, 500);
    place(s, 1, 180, 300);
    addEnemy(s, 'zombie', 40, 40, 1e9);
    // 直直往上：撞牆彈回來會再經過快遞員一次
    const { shot, log } = shoot(s, 0, UP);
    expect(shot.walls).toBeGreaterThan(0);
    expect(log.filter((e) => e.t === 'skill').map((e) => e.who)).toEqual([1]);
    expect(shot.used).toEqual([false, true, false, false]);
    // 方向沒被隊友改變：只有上下牆的反彈
    expect(shot.dx).toBeCloseTo(0, 9);
  });

  it('下一發又可以再觸發', () => {
    const s = arena();
    tuck(s, 0);
    place(s, 0, 180, 500);
    place(s, 1, 180, 300);
    expect(count(shoot(s, 0, UP).log, 'skill')).toBe(1);
    place(s, 0, 180, 500);
    expect(count(shoot(s, 0, UP).log, 'skill')).toBe(1);
  });

  it('拳擊手：半徑 90 內的敵人各受 30', () => {
    const s = arena();
    tuck(s, 1);
    place(s, 0, 180, 300);
    place(s, 1, 180, 500);
    const near = addEnemy(s, 'zombie', 250, 300, 1000);
    const far = addEnemy(s, 'zombie', 300, 300, 1000);
    shoot(s, 1, UP);
    expect(near.hp).toBe(970);
    expect(far.hp).toBe(1000);
  });

  it('快遞員：打最近 3 隻，各 18', () => {
    const s = arena();
    tuck(s, 0);
    place(s, 0, 180, 500);
    place(s, 1, 180, 300);
    const list = [60, 90, 120, 150].map((d) => addEnemy(s, 'zombie', 180 + d, 250, 1000));
    shoot(s, 0, UP);
    expect(list.map((e) => e.hp)).toEqual([982, 982, 982, 1000]);
  });

  it('工人：十字範圍各寬 28，傷害 32', () => {
    const s = arena();
    tuck(s, 0);
    place(s, 0, 180, 500);
    place(s, 2, 180, 300);
    const row = addEnemy(s, 'zombie', 30, 310, 1000);
    const column = addEnemy(s, 'zombie', 205, 60, 1000);
    const outside = addEnemy(s, 'zombie', 60, 200, 1000);
    const { log } = shoot(s, 0, UP);
    const zaps = log.filter((e) => e.t === 'zap');
    expect(zaps.map((e) => e.enemy)).toEqual([row.id, column.id]);
    expect(zaps.every((e) => e.damage === 32)).toBe(true);
    expect(outside.hp).toBe(1000);
  });

  it('護理師：站著的全隊各回 10 血，不超過上限，倒地的不算', () => {
    const s = arena();
    tuck(s, 0);
    place(s, 0, 180, 500);
    place(s, 3, 180, 300);
    s.heroes[0]!.hp = 50;
    s.heroes[1]!.hp = 95;
    s.heroes[2]!.hp = 0;
    s.heroes[2]!.status = 'down';
    shoot(s, 0, UP);
    expect(s.heroes.map((h) => h.hp)).toEqual([60, 100, 0, 100]);
  });
});

describe('倒地與扶人', () => {
  it('撞到倒地的隊友會扶起他（30 血），這一發立刻停在他旁邊', () => {
    const s = arena();
    tuck(s, 0);
    place(s, 0, 180, 500);
    place(s, 1, 180, 300);
    s.heroes[1]!.status = 'down';
    s.heroes[1]!.hp = 0;
    const behind = addEnemy(s, 'zombie', 180, 200, 1000);
    const { shot, log } = shoot(s, 0, UP);
    expect(s.heroes[1]).toMatchObject({ status: 'ready', hp: 30 });
    expect(shot.revived).toBe(1);
    expect(s.stats.rescues).toBe(1);
    expect(shot.speed).toBe(0);
    // 停在他旁邊，沒有繼續飛去撞後面那隻
    expect(behind.hp).toBe(1000);
    expect(Math.hypot(s.heroes[0]!.x - 180, s.heroes[0]!.y - 300)).toBeCloseTo(heroR * 2, 6);
    expect(count(log, 'skill')).toBe(0);
  });

  it('血歸零就倒地，4 輪內沒人扶就死亡', () => {
    const s = arena();
    place(s, 3, 300, 60);
    s.heroes[3]!.hp = 1;
    addEnemy(s, 'zombie', 300, 89, 1e9);
    applyInput(s, { who: 0, angle: Math.PI });
    const first = runToInput(s);
    expect(count(first, 'down')).toBe(1);
    expect(s.heroes[3]).toMatchObject({ status: 'down', hp: 0, downLeft: 4 });
    const left: number[] = [];
    // 快遞員、工人各射一輪；護理師自己那輪跳過；拳擊手再射一輪
    while (s.heroes[3]!.status === 'down') {
      s.enemies = [];
      applyInput(s, { who: s.turn, angle: Math.PI });
      while (s.phase !== 'aim' && s.phase !== 'over') {
        const before = s.totalRounds;
        step(s);
        if (s.totalRounds > before) left.push(s.heroes[3]!.downLeft);
      }
    }
    expect(left).toEqual([3, 2, 1, 0]);
    expect(s.heroes[3]!.status).toBe('dead');
  });
});

describe('門', () => {
  it('撐過 7/8/8/9/10 輪後門才打開', () => {
    expect(CONFIG.rooms.map((r) => r.doorAfter)).toEqual([7, 8, 8, 9, 10]);
    for (let room = 1; room <= 5; room++) {
      const s = arena(room);
      let opened = 0;
      while (!s.doorOpen) {
        s.enemies = [];
        for (const h of s.heroes) h.hp = 100;
        applyInput(s, { who: s.turn, angle: 0 });
        opened += count(runToInput(s), 'door');
      }
      expect(s.round).toBe(CONFIG.rooms[room - 1]!.doorAfter);
      expect(opened).toBe(1);
    }
  });

  it('門沒開時撞出口會彈回來，開了就進門、這一發結束', () => {
    for (const open of [false, true]) {
      const s = arena();
      tuck(s, 0);
      place(s, 0, 180, 300);
      s.doorOpen = open;
      const { shot, log } = shoot(s, 0, UP);
      expect(shot.entered).toBe(open);
      expect(count(log, 'enter')).toBe(open ? 1 : 0);
      expect(s.heroes[0]!.status).toBe(open ? 'inside' : 'ready');
      if (!open) expect(shot.walls).toBeGreaterThan(0);
    }
  });

  it('門寬 90：整個人要塞得進去，卡到門框就只是撞牆', () => {
    expect(CONFIG.exit.w).toBe(90);
    const s = arena();
    tuck(s, 0);
    s.doorOpen = true;
    place(s, 0, 180 + 45 - heroR + 1, 300);
    expect(shoot(s, 0, UP).shot.entered).toBe(false);
    place(s, 0, 180 + 45 - heroR - 1, 300);
    expect(shoot(s, 0, UP).shot.entered).toBe(true);
  });

  it('外面沒有能動的人時自動關門過關，不用再等一輪', () => {
    const s = arena();
    tuck(s, 0);
    s.doorOpen = true;
    s.heroes[1]!.status = 'down';
    s.heroes[2]!.status = 'dead';
    s.heroes[3]!.status = 'inside';
    place(s, 0, 180, 300);
    applyInput(s, { who: 0, angle: UP });
    const log = runToInput(s);
    expect(count(log, 'clear')).toBe(1);
    expect(s.phase).toBe('pick');
  });

  it('有人進門後可以提早關門；沒人進門就沒有這個輸入', () => {
    const s = arena();
    s.doorOpen = true;
    expect(closeDoorInput(s)).toBeNull();
    s.heroes[2]!.status = 'inside';
    const close = closeDoorInput(s)!;
    expect(close.who).toBe(2);
    expect(applyInput(s, close)).toBe(true);
    runToInput(s);
    expect(s.phase).toBe('pick');
  });

  it('進門的人血量不變，沒進門的人（含死亡）下一間 30 血回來', () => {
    const s = arena();
    s.doorOpen = true;
    s.heroes[0]!.status = 'inside';
    s.heroes[0]!.hp = 77;
    s.heroes[1]!.status = 'dead';
    s.heroes[1]!.hp = 0;
    s.heroes[3]!.hp = 100;
    s.turn = 2;
    applyInput(s, closeDoorInput(s)!);
    runToInput(s);
    applyInput(s, { who: 0, angle: 0 });
    expect(s.room).toBe(2);
    expect(s.heroes.map((h) => h.hp)).toEqual([77, 30, 30, 30]);
    expect(s.heroes.every((h) => h.status === 'ready')).toBe(true);
    expect(s.doorOpen).toBe(false);
    expect(s.round).toBe(0);
  });
});

describe('輸贏', () => {
  it('沒人能動、也沒人進門就輸', () => {
    const s = arena();
    for (const i of [0, 1, 2]) s.heroes[i]!.status = 'down';
    s.heroes[3]!.hp = 1;
    place(s, 3, 180, 300);
    s.turn = 3;
    addEnemy(s, 'zombie', 60, 540, 1e9);
    addEnemy(s, 'zombie', 20, 500, 1e9);
    applyInput(s, { who: 3, angle: angleTo(s, 3, 40, 520) });
    // 讓她停在殭屍旁邊被咬
    while (s.phase === 'shot') step(s);
    s.enemies = [];
    addEnemy(s, 'zombie', s.heroes[3]!.x, s.heroes[3]!.y - 40, 1e9);
    const log = runToInput(s);
    expect(s.phase).toBe('over');
    expect(s.result).toBe('lose');
    expect(log.some((e) => e.t === 'over' && e.result === 'lose')).toBe(true);
  });

  it('第 5 間過關就贏，前面四間過關是三選一', () => {
    for (let room = 1; room <= 5; room++) {
      const s = arena(room);
      s.doorOpen = true;
      s.heroes[1]!.status = 'inside';
      applyInput(s, closeDoorInput(s)!);
      runToInput(s);
      expect(s.phase).toBe(room === 5 ? 'over' : 'pick');
      expect(s.result).toBe(room === 5 ? 'win' : null);
    }
  });

  it('結束後不再收輸入', () => {
    const s = arena(5);
    s.doorOpen = true;
    s.heroes[1]!.status = 'inside';
    applyInput(s, closeDoorInput(s)!);
    runToInput(s);
    expect(applyInput(s, { who: 0, angle: 0 })).toBe(false);
  });
});
