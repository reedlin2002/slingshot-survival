import { launch, stepShot } from './shot.ts';
import type { GameState, Shot } from './types.ts';

/** 複製一份只拿來試射的狀態：不記事件，也不會動到原本的遊戲。 */
function cloneForTrial(s: GameState): GameState {
  return {
    ...s,
    heroes: s.heroes.map((h) => ({ ...h })),
    enemies: s.enemies.map((e) => ({ ...e })),
    blasts: [],
    stats: { ...s.stats },
    shot: null,
    events: [],
    quiet: true,
  };
}

/** 試射到底，回傳這一發的成績 */
export function trialShot(s: GameState, who: number, angle: number): Shot {
  const t = cloneForTrial(s);
  launch(t, who, angle);
  const shot = t.shot!;
  while (!stepShot(t)) {
    /* 走到停 */
  }
  return shot;
}

export interface Preview {
  /** 折線的每個轉折點，第一點是角色現在的位置 */
  points: { x: number; y: number }[];
  /** 這段路上會撞到的敵人 */
  enemies: number[];
}

/** 真的模擬一次，走到第 n 次反彈為止，所以虛線跟實際軌跡一定一樣。 */
export function previewShot(s: GameState, who: number, angle: number, bounces: number): Preview {
  const t = cloneForTrial(s);
  launch(t, who, angle);
  const shot = t.shot!;
  const points = [{ x: shot.x, y: shot.y }];
  const enemies = new Set<number>();
  let seen = 0;
  for (;;) {
    const hpBefore = t.enemies.map((e) => [e.id, e.hp] as const);
    const done = stepShot(t);
    for (const [id, hp] of hpBefore) {
      const now = t.enemies.find((e) => e.id === id);
      if (!now || now.hp < hp) enemies.add(id);
    }
    if (done) break;
    if (shot.bounces > seen) {
      seen = shot.bounces;
      points.push({ x: shot.x, y: shot.y });
      if (seen >= bounces) return { points, enemies: [...enemies] };
    }
  }
  points.push({ x: shot.x, y: shot.y });
  return { points, enemies: [...enemies] };
}
