import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config.ts';
import { direction } from '../src/sim/math.ts';
import { createSandbox, sandboxInput, sandboxStep } from '../src/sim/sandbox.ts';
import { previewShot, trialShot } from '../src/sim/trial.ts';
import type { GameState } from '../src/sim/types.ts';

function empty(x: number, y: number): GameState {
  const s = createSandbox(1);
  s.enemies = [];
  s.heroes[0]!.x = x;
  s.heroes[0]!.y = y;
  return s;
}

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
    const s = empty(300, 300);
    sandboxInput(s, { who: 0, angle: 0.3 });
    const before = { dx: s.shot!.dx, dy: s.shot!.dy };
    while (s.shot!.walls === 0) sandboxStep(s);
    expect(s.shot!.dx).toBeCloseTo(-before.dx, 12);
    expect(s.shot!.dy).toBeCloseTo(before.dy, 12);
    expect(s.heroes[0]!.x).toBeLessThanOrEqual(CONFIG.field.w - CONFIG.hero.radius);
  });

  it('四面牆都關得住，不管往哪個角度射都不會出界', () => {
    const r = CONFIG.hero.radius;
    for (let a = 0; a < 48; a++) {
      const s = empty(180, 280);
      sandboxInput(s, { who: 0, angle: (a / 48) * Math.PI * 2 });
      while (s.phase === 'shot') {
        sandboxStep(s);
        const h = s.heroes[0]!;
        expect(h.x).toBeGreaterThanOrEqual(r - 1e-9);
        expect(h.x).toBeLessThanOrEqual(CONFIG.field.w - r + 1e-9);
        expect(h.y).toBeGreaterThanOrEqual(r - 1e-9);
        expect(h.y).toBeLessThanOrEqual(CONFIG.field.h - r + 1e-9);
      }
    }
  });

  it('沒打死就彈開並減速 4%，打死就穿過去並減速 1%', () => {
    for (const [hp, slow, turns] of [
      [1000, 0.04, true],
      [1, 0.01, false],
    ] as const) {
      const s = empty(180, 400);
      s.enemies = [{ id: 9, kind: 'zombie', x: 180, y: 300, radius: 13, hp, maxHp: hp }];
      sandboxInput(s, { who: 0, angle: -Math.PI / 2 });
      let before = s.shot!.speed;
      while (s.shot!.combo === 0) {
        before = s.shot!.speed;
        sandboxStep(s);
      }
      const step = CONFIG.shot.decel / CONFIG.stepsPerSecond;
      expect(s.shot!.speed).toBeCloseTo((before - step) * (1 - slow), 9);
      expect(s.shot!.dy > 0).toBe(turns);
      expect(s.enemies.length).toBe(turns ? 1 : 0);
    }
  });

  it('每秒減速 420：拳擊手在空場飛 1000/420 秒後停下', () => {
    const s = empty(180, 280);
    sandboxInput(s, { who: 0, angle: 1 });
    let steps = 0;
    while (s.phase === 'shot') {
      sandboxStep(s);
      steps++;
    }
    expect(steps / CONFIG.stepsPerSecond).toBeCloseTo(1000 / 420, 1);
  });
});

describe('預覽與試射', () => {
  it('跟實際發射走一樣的路，而且不會動到原本的狀態', () => {
    const s = createSandbox(5);
    const snapshot = JSON.stringify(s);
    const angle = -1.2;
    const preview = previewShot(s, 0, angle, 2);
    const trial = trialShot(s, 0, angle);
    expect(JSON.stringify(s)).toBe(snapshot);

    sandboxInput(s, { who: 0, angle });
    const corners = [{ x: s.shot!.x, y: s.shot!.y }];
    let last = { combo: 0, damage: 0 };
    while (s.phase === 'shot') {
      const seen = s.shot!.bounces;
      const shot = s.shot!;
      sandboxStep(s);
      if (shot.bounces > seen && corners.length < 3) corners.push({ x: shot.x, y: shot.y });
      last = { combo: shot.combo, damage: shot.damage };
    }
    expect(preview.points).toEqual(corners);
    expect(trial.combo).toBe(last.combo);
    expect(trial.damage).toBe(last.damage);
  });
});
