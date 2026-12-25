import { BOTS, CONFIG } from '../config.ts';
import { STEP } from '../sim/geometry.ts';
import { random, randomInt, randomRange, seedRng, type Rng } from '../sim/rng.ts';
import { canTurn } from '../sim/shot.ts';
import { trialCoast, trialShot } from '../sim/trial.ts';
import type { GameState, Input, Shot } from '../sim/types.ts';

export type BotName = 'expert' | 'clearer' | 'novice' | 'random';

export interface Bot {
  /** 等輸入時要做什麼 */
  decide(s: GameState): Input;
  /** 飛行中每一步問一次：要不要急轉 */
  steer(s: GameState): Input | null;
}

type Weights = typeof BOTS.score;

const TAU = Math.PI * 2;

/** 只清怪：同高手，但救人和扶人算 0 分 */
const CLEARER: Weights = { ...BOTS.score, rescue: 0, revive: 0 };

function score(shot: Shot, w: Weights): number {
  return (
    shot.damage * w.damage +
    shot.kills * w.kill +
    shot.rescued * w.rescue +
    shot.revived * w.revive +
    (shot.entered ? w.enter : 0) +
    shot.healed * w.heal +
    shot.friendlyDamage * w.friendlyDamage
  );
}

function best(s: GameState, angles: number[], w: Weights): { angle: number; score: number } {
  let top = angles[0]!;
  let topScore = -Infinity;
  for (const angle of angles) {
    const v = score(trialShot(s, s.turn, angle), w);
    if (v > topScore) {
      top = angle;
      topScore = v;
    }
  }
  return { angle: top, score: topScore };
}

function aimAt(s: GameState, x: number, y: number): number {
  const h = s.shot ?? s.heroes[s.turn]!;
  return Math.atan2(y - h.y, x - h.x);
}

const exitAngle = (s: GameState) => aimAt(s, CONFIG.exit.x, 0);

/** 平均分布的角度，門開後加上直接瞄準出口 */
function thorough(s: GameState, count: number): number[] {
  const list = Array.from({ length: count }, (_, i) => (i / count) * TAU);
  if (s.doorOpen) list.push(exitAngle(s));
  return list;
}

/** 幾個隨機角度，加上瞄準出口、直接或靠一次側牆反彈瞄準要救的人 */
function casual(s: GameState, rng: Rng): number[] {
  const list = Array.from({ length: BOTS.noviceAngles }, () => random(rng) * TAU);
  if (s.doorOpen) list.push(exitAngle(s));
  const r = CONFIG.hero.radius;
  for (const h of s.heroes) {
    if (h.status !== 'grabbed' && h.status !== 'down') continue;
    list.push(aimAt(s, h.x, h.y));
    // 靠側牆反彈：瞄準目標在牆另一邊的鏡像
    list.push(aimAt(s, 2 * r - h.x, h.y));
    list.push(aimAt(s, 2 * (CONFIG.field.w - r) - h.x, h.y));
  }
  return list;
}

/** 電腦玩家有自己的亂數，不會動到遊戲的亂數 */
export function createBot(name: BotName, seed: number): Bot {
  const rng: Rng = { rng: seedRng(seed ^ 0x5bd1e995) };
  const wobble = (BOTS.noviceWobble * Math.PI) / 180;
  const weights = name === 'clearer' ? CLEARER : BOTS.score;

  /** 這一發想過幾次急轉、上次想的時候彈了幾下 */
  let looks = 0;
  let seen = 0;
  /** 新手：打算在第幾次反彈後急轉，−1 = 沒想到要轉 */
  let plan = -1;
  const planTurn = (from: number) => (random(rng) < BOTS.noviceTurns ? from + 1 + randomInt(rng, 3) : -1);

  const aim = (s: GameState, count: number) => {
    if (name === 'novice') {
      const pick = best(s, casual(s, rng), weights);
      return { ...pick, angle: pick.angle + randomRange(rng, -wobble, wobble) };
    }
    return best(s, thorough(s, count), weights);
  };

  return {
    decide(s) {
      // 強化都隨機選
      if (s.phase === 'pick') return { who: 0, angle: randomInt(rng, s.offer.length) };
      looks = 0;
      seen = 0;
      plan = planTurn(0);
      return { who: s.turn, angle: name === 'random' ? random(rng) * TAU : aim(s, BOTS.angles).angle };
    },
    steer(s) {
      if (!canTurn(s)) return null;
      const shot = s.shot!;
      const who = shot.who;
      if (name === 'random') return random(rng) < STEP ? { who, angle: random(rng) * TAU } : null;
      if (name === 'novice') {
        if (plan < 0 || shot.bounces < plan) return null;
        plan = planTurn(shot.bounces);
        return { who, angle: aim(s, 0).angle };
      }
      // 剛彈了一下，或快停了，才停下來想
      const slow = shot.speed < shot.launchSpeed * 0.3;
      if (looks >= BOTS.turn.looks || (shot.bounces === seen && !slow)) return null;
      seen = shot.bounces;
      looks++;
      const turn = aim(s, BOTS.turn.angles);
      return turn.score > score(trialCoast(s), weights) + BOTS.turn.margin ? { who, angle: turn.angle } : null;
    },
  };
}
