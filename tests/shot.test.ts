import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config.ts';
import { applyInput, createGame, step } from '../src/sim/game.ts';
import { direction } from '../src/sim/math.ts';
import { previewShot, trialShot } from '../src/sim/trial.ts';
import { addEnemy, arena, heroR, place, shoot, tuck, UP } from './helpers.ts';

const { w, h } = CONFIG.field;

describe('方向函式', () => {
  it('跟 Math.sin / Math.cos 幾乎一樣，而且一定是單位向量', () => {
    for (let a = -10; a <= 10; a += 0.137) {
      const d = direction(a);
      expect(d.x).toBeCloseTo(Math.cos(a), 9);
      expect(d.y).toBeCloseTo(Math.sin(a), 9);
      expect(d.x * d.x + d.y * d.y).toBeCloseTo(1, 9);
    }
  });
});

describe('反彈', () => {
  it('撞右牆後水平方向反轉、垂直方向不變', () => {
    const s = arena();
    tuck(s, 0);
    place(s, 0, 300, 300);
    applyInput(s, { who: 0, angle: -0.3 });
    const shot = s.shot!;
    const before = { dx: shot.dx, dy: shot.dy };
    while (shot.walls === 0) step(s);
    expect(shot.dx).toBeCloseTo(-before.dx, 12);
    expect(shot.dy).toBeCloseTo(before.dy, 12);
    expect(shot.x).toBeLessThanOrEqual(w - heroR);
  });

  it('四面牆都關得住，不管往哪個角度射都不會出界', () => {
    for (let a = 0; a < 48; a++) {
      const s = arena();
      place(s, 0, 180, 280);
      applyInput(s, { who: 0, angle: (a / 48) * Math.PI * 2 });
      while (s.phase === 'shot') {
        step(s);
        const p = s.heroes[0]!;
        expect(p.x).toBeGreaterThanOrEqual(heroR - 1e-9);
        expect(p.x).toBeLessThanOrEqual(w - heroR + 1e-9);
        expect(p.y).toBeGreaterThanOrEqual(heroR - 1e-9);
        expect(p.y).toBeLessThanOrEqual(h - heroR + 1e-9);
      }
    }
  });

  it('撞障礙物也會反彈，而且不會穿進去', () => {
    for (const room of [2, 3, 4]) {
      for (const o of CONFIG.rooms[room - 1]!.obstacles) {
        const s = arena(room);
        tuck(s, 0);
        const halfH = o.shape === 'rect' ? o.h / 2 : o.r;
        place(s, 0, o.x, o.y + halfH + 60);
        applyInput(s, { who: 0, angle: UP });
        const shot = s.shot!;
        while (shot.walls === 0) step(s);
        expect(shot.dy).toBeGreaterThan(0);
        expect(shot.y).toBeGreaterThanOrEqual(o.y + halfH + heroR - 1e-9);
      }
    }
  });

  it('沒打死就彈開並減速 4%，打死就穿過去並減速 1%', () => {
    for (const [hp, slow, turnsBack] of [
      [1000, 0.04, true],
      [1, 0.01, false],
    ] as const) {
      const s = arena();
      tuck(s, 0);
      place(s, 0, 180, 400);
      addEnemy(s, 'zombie', 180, 300, hp);
      applyInput(s, { who: 0, angle: UP });
      const shot = s.shot!;
      let before = shot.speed;
      while (shot.combo === 0) {
        before = shot.speed;
        step(s);
      }
      const perStep = CONFIG.shot.decel / CONFIG.stepsPerSecond;
      expect(shot.speed).toBeCloseTo((before - perStep) * (1 - slow), 9);
      expect(shot.dy > 0).toBe(turnsBack);
      expect(s.enemies.length).toBe(turnsBack ? 1 : 0);
    }
  });

  it('每秒減速 420：四個角色在空場各飛「初速 ÷ 420」秒後停下', () => {
    for (let who = 0; who < 4; who++) {
      const s = arena();
      tuck(s, who);
      place(s, who, 180, 280);
      s.turn = who;
      applyInput(s, { who, angle: 0 });
      let steps = 0;
      while (s.phase === 'shot') {
        step(s);
        steps++;
      }
      const speed = CONFIG.heroes[s.heroes[who]!.kind].speed;
      expect(steps / CONFIG.stepsPerSecond).toBeCloseTo(speed / 420, 1);
    }
  });
});

describe('連擊', () => {
  it('同一發每多一次連擊傷害 +5%', () => {
    const s = arena();
    tuck(s, 0);
    place(s, 0, 180, 500);
    addEnemy(s, 'zombie', 180, 400, 1);
    addEnemy(s, 'zombie', 180, 300, 1);
    addEnemy(s, 'zombie', 180, 200, 1);
    const { log } = shoot(s, 0, UP);
    const hits = log.filter((e) => e.t === 'hit').map((e) => e.damage);
    expect(hits[0]).toBeCloseTo(16, 9);
    expect(hits[1]).toBeCloseTo(16 * 1.05, 9);
    expect(hits[2]).toBeCloseTo(16 * 1.1, 9);
  });

  it('加成最多 +100%', () => {
    const s = arena();
    tuck(s, 0);
    // 夾在牆和推不動的鉤手中間來回撞，縫只有 5
    place(s, 0, 18, 280);
    addEnemy(s, 'grappler', 54, 280, 1e9);
    const { shot, log } = shoot(s, 0, 0);
    const hits = log.filter((e) => e.t === 'hit').map((e) => e.damage);
    expect(shot.combo).toBeGreaterThan(21);
    expect(Math.max(...hits)).toBeCloseTo(32, 9);
  });
});

describe('預覽與試射', () => {
  it('跟實際發射走一樣的路，而且不會動到原本的狀態', () => {
    const s = createGame(5);
    const snapshot = JSON.stringify(s);
    const angle = -1.2;
    const preview = previewShot(s, 0, angle, 2);
    const trial = trialShot(s, 0, angle);
    expect(JSON.stringify(s)).toBe(snapshot);

    applyInput(s, { who: 0, angle });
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
