import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config.ts';
import { applyInput, step } from '../src/sim/game.ts';
import type { GameEvent, GameState } from '../src/sim/types.ts';
import { addEnemy, angleTo, arena, fire, heroR, place, runToInput, shoot, tuck, UP } from './helpers.ts';

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

/** 佈置：快遞員被鉤手抓住，拳擊手在正下方 */
function grabbed(): GameState {
  const s = arena();
  tuck(s, 0);
  place(s, 0, 180, 500);
  const g = addEnemy(s, 'grappler', 180, 100);
  place(s, 1, 180, 100 + heroR + g.radius + 1);
  s.heroes[1]!.status = 'grabbed';
  g.holding = 1;
  return s;
}

describe('敵人的血量', () => {
  it('殭屍和鉤手一間比一間硬，爆裂者和巨漢固定', () => {
    const { zombie, burster, grappler, giant } = CONFIG.enemies;
    for (let room = 1; room <= 5; room++) {
      const s = arena(room);
      expect(addEnemy(s, 'zombie', 50, 50).hp).toBe(zombie.hp + zombie.hpPerRoom * room);
      expect(addEnemy(s, 'burster', 50, 50).hp).toBe(burster.hp);
      expect(addEnemy(s, 'grappler', 50, 50).hp).toBe(grappler.hp + grappler.hpPerRoom * room);
      expect(addEnemy(s, 'giant', 50, 50).hp).toBe(giant.hp);
    }
    expect(zombie.hpPerRoom).toBeGreaterThan(0);
    expect(grappler.hpPerRoom).toBeGreaterThan(0);
  });
});

describe('爆裂者', () => {
  it('被打死就爆炸：半徑 80，敵人受 40、自己人受 12（發射的人也算）', () => {
    const s = arena();
    tuck(s, 0);
    place(s, 0, 180, 400);
    place(s, 1, 250, 250);
    addEnemy(s, 'burster', 180, 250, 1);
    const near = addEnemy(s, 'zombie', 100, 250, 1000);
    const far = addEnemy(s, 'zombie', 40, 60, 1000);
    const { shot, log } = shoot(s, 0, UP);
    expect(log.filter((e) => e.t === 'blast').length).toBe(1);
    expect(near.hp).toBe(960);
    expect(far.hp).toBe(1000);
    expect(s.heroes.map((h) => h.hp)).toEqual([88, 88, 100, 100]);
    expect(shot.friendlyDamage).toBe(24);
  });

  it('會連鎖爆炸，連鎖打死的也算擊殺', () => {
    const s = arena();
    tuck(s, 0);
    place(s, 0, 180, 500);
    addEnemy(s, 'burster', 180, 380, 1);
    addEnemy(s, 'burster', 180, 290);
    addEnemy(s, 'burster', 180, 200);
    const { shot, log } = shoot(s, 0, UP);
    expect(log.filter((e) => e.t === 'blast').length).toBe(3);
    expect(shot.kills).toBe(3);
    expect(s.enemies.length).toBe(0);
  });

  it('每輪走 35，貼到人就爆炸', () => {
    const s = arena();
    const b = addEnemy(s, 'burster', 288, 300);
    applyInput(s, { who: 0, angle: UP });
    runToInput(s);
    expect(b.y).toBeCloseTo(335, 0);
    s.enemies = [];
    const close = addEnemy(s, 'burster', 288, 470);
    s.turn = 1;
    applyInput(s, { who: 1, angle: UP });
    const log = runToInput(s);
    expect(log.filter((e) => e.t === 'blast').length).toBe(1);
    expect(s.heroes[3]!.hp).toBe(88);
    expect(s.enemies).not.toContain(close);
    // 自爆不是我方打死的
    expect(s.stats.kills).toBe(0);
  });
});

describe('鉤手', () => {
  it('不移動，出現 2 輪後把 260 內最近的人拉到身邊抓住', () => {
    const s = arena();
    place(s, 0, 60, 300);
    const g = addEnemy(s, 'grappler', 180, 200);
    // 模擬「上一輪生怪時出現」
    g.timerSince = -1;
    applyInput(s, { who: 0, angle: Math.PI });
    let log = runToInput(s);
    expect(log.some((e) => e.t === 'grab')).toBe(false);
    expect(g.timer).toBe(1);
    const nearest = s.heroes.reduce((a, b) => (dist(a, g) <= dist(b, g) ? a : b));
    // 讓不是最近的那個人發射，不影響誰最近
    fire(s, nearest.id === 1 ? 2 : 1, Math.PI / 2);
    log = [];
    while (s.phase !== 'act') {
      step(s);
      log.push(...s.events);
    }
    const grab = log.find((e) => e.t === 'grab');
    expect(grab).toBeDefined();
    const victim = s.heroes[g.holding]!;
    expect(victim.status).toBe('grabbed');
    expect(dist(victim, g)).toBeCloseTo(heroR + g.radius + 1, 6);
    expect(g).toMatchObject({ x: 180, y: 200 });
  });

  it('260 之外抓不到', () => {
    const s = arena();
    const g = addEnemy(s, 'grappler', 180, 20);
    g.timer = 0;
    applyInput(s, { who: 0, angle: Math.PI / 2 });
    runToInput(s);
    expect(s.heroes.every((h) => h.status === 'ready')).toBe(true);
  });

  it('被抓的人每輪扣血，並尖叫多引來一群殭屍', () => {
    const { drain, scream } = CONFIG.enemies.grappler;
    const s = grabbed();
    applyInput(s, { who: 0, angle: 0 });
    const log: GameEvent[] = [];
    while (s.phase !== 'spawn') {
      step(s);
      log.push(...s.events);
    }
    expect(s.heroes[1]!.hp).toBe(100 - drain);
    expect(log.filter((e) => e.t === 'hurt')).toEqual([{ t: 'hurt', who: 1, damage: drain, source: 'drain' }]);
    expect(log.filter((e) => e.t === 'scream').length).toBe(1);
    expect(log.filter((e) => e.t === 'spawn' && e.kind === 'zombie').length).toBeGreaterThanOrEqual(scream);
  });

  it('輪到被抓的人：不能發射，但殭屍照樣行動、照樣扣血', () => {
    const s = grabbed();
    const z = addEnemy(s, 'zombie', 340, 200, 1e9);
    expect(applyInput(s, { who: 0, angle: 0 })).toBe(true);
    while (s.phase !== 'skip') step(s);
    expect(s.turn).toBe(1);
    // 被抓的人這時候送輸入沒有用
    expect(applyInput(s, { who: 1, angle: UP })).toBe(false);
    const before = { hp: s.heroes[1]!.hp, x: z.x, y: z.y, round: s.round };
    const log = runToInput(s);
    expect(log.some((e) => e.t === 'launch')).toBe(false);
    expect(dist(z, before)).toBeCloseTo(45, 6);
    expect(s.heroes[1]!.hp).toBe(before.hp - CONFIG.enemies.grappler.drain);
    expect(s.round).toBe(before.round + 1);
    expect(s.turn).toBe(2);
  });

  it('撞到被抓的隊友會救出他，這一發立刻停在他旁邊', () => {
    const s = grabbed();
    const { shot, log } = shoot(s, 0, UP);
    expect(s.heroes[1]!.status).toBe('ready');
    expect(shot.rescued).toBe(1);
    expect(shot.speed).toBe(0);
    expect(s.stats.rescues).toBe(1);
    expect(log.some((e) => e.t === 'rescue' && e.who === 1 && e.by === 0)).toBe(true);
    expect(dist(s.heroes[0]!, s.heroes[1]!)).toBeCloseTo(heroR * 2, 6);
    // 救人不會放友情技，也沒飛去撞後面的鉤手
    expect(log.some((e) => e.t === 'skill' || e.t === 'hit')).toBe(false);
  });

  it('先清一圈、最後停在隊友身上：前面撞到的殭屍都算數', () => {
    const s = grabbed();
    const a = addEnemy(s, 'zombie', 180, 400, 1);
    const b = addEnemy(s, 'zombie', 180, 300, 1);
    const { shot } = shoot(s, 0, UP);
    expect(shot.kills).toBe(2);
    expect(shot.rescued).toBe(1);
    expect(a.hp + b.hp).toBe(0);
  });

  it('放開後隔 3 輪再抓', () => {
    const s = grabbed();
    const g = s.enemies[0]!;
    shoot(s, 0, UP);
    expect(g.holding).toBe(-1);
    expect(g.timer).toBe(3);
    const seen: number[] = [];
    let grabbedAgain = 0;
    while (!grabbedAgain) {
      const log = runToInput(s);
      seen.push(g.timer);
      grabbedAgain = log.filter((e) => e.t === 'grab').length;
      if (!grabbedAgain) applyInput(s, { who: s.turn, angle: Math.PI / 2 });
    }
    // 救人的那一輪不倒數，之後三輪 3 → 2 → 1 → 抓
    expect(seen).toEqual([3, 2, 1, 0]);
  });

  it('打死鉤手也能救人，而且這一發不會停下', () => {
    const s = grabbed();
    place(s, 0, 60, 100);
    s.enemies[0]!.hp = 1;
    const { shot } = shoot(s, 0, angleTo(s, 0, 180, 90));
    expect(s.heroes[1]!.status).toBe('ready');
    expect(shot.kills).toBe(1);
    expect(shot.rescued).toBe(1);
    expect(shot.walls).toBeGreaterThan(0);
  });

  it('被抓到倒地時，鉤手會鬆手', () => {
    const s = grabbed();
    s.heroes[1]!.hp = 10;
    applyInput(s, { who: 0, angle: 0 });
    while (s.phase !== 'spawn') step(s);
    expect(s.heroes[1]).toMatchObject({ status: 'down', hp: 0 });
    expect(s.enemies[0]).toMatchObject({ holding: -1, timer: 3 });
  });
});

describe('巨漢', () => {
  it('每輪走 60，一拳 15 血並把人打飛 160', () => {
    const s = arena(5);
    const c = CONFIG.enemies.giant;
    place(s, 3, 180, 240);
    const g = addEnemy(s, 'giant', 180, 240 - 60 - heroR - c.radius);
    applyInput(s, { who: 0, angle: Math.PI / 2 });
    const log: GameEvent[] = [];
    while (s.phase !== 'act') {
      step(s);
      log.push(...s.events);
    }
    expect(g.y).toBeCloseTo(240 - heroR - c.radius, 6);
    expect(log.some((e) => e.t === 'hurt' && e.who === 3 && e.damage === 15 && e.source === 'punch')).toBe(true);
    expect(log.some((e) => e.t === 'knock' && e.who === 3)).toBe(true);
    expect(s.heroes[3]).toMatchObject({ x: 180, hp: 85 });
    expect(s.heroes[3]!.y).toBeCloseTo(400, 6);
  });

  it('打飛也不會飛出場外', () => {
    const s = arena(5);
    place(s, 3, 180, 520);
    addEnemy(s, 'giant', 180, 465);
    applyInput(s, { who: 0, angle: Math.PI / 2 });
    runToInput(s);
    expect(s.heroes[3]!.y).toBeLessThanOrEqual(CONFIG.field.h - heroR);
  });
});

describe('互相推擠', () => {
  it('敵人不會疊成一坨，也不會跑出場外', () => {
    const s = arena();
    for (let i = 0; i < 20; i++) addEnemy(s, 'zombie', 180 + (i % 5), 300 + (i % 4), 1e9);
    for (let i = 0; i < 3; i++) {
      applyInput(s, { who: s.turn, angle: Math.PI });
      runToInput(s);
      if (s.phase !== 'aim') break;
    }
    const zs = s.enemies;
    let worst = Infinity;
    zs.forEach((a, i) => zs.slice(i + 1).forEach((b) => (worst = Math.min(worst, dist(a, b)))));
    expect(worst).toBeGreaterThan(20);
    for (const e of zs) {
      expect(e.x).toBeGreaterThanOrEqual(e.radius - 1e-9);
      expect(e.x).toBeLessThanOrEqual(CONFIG.field.w - e.radius + 1e-9);
    }
  });
});
