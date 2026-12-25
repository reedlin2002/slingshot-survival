import { CONFIG } from '../config.ts';
import { enemiesAct, stepMove } from './enemies.ts';
import { launch, stepShot, turnShot } from './shot.ts';
import type { GameEvent, GameState, Shot } from './types.ts';

/** 複製一份只拿來試的狀態：不會動到原本的遊戲 */
function cloneForTrial(s: GameState, quiet = true): GameState {
  return {
    ...s,
    heroes: s.heroes.map((h) => ({ ...h })),
    enemies: s.enemies.map((e) => ({ ...e })),
    props: s.props.map((p) => ({ ...p })),
    blasts: [],
    stats: { ...s.stats },
    director: { ...s.director },
    shot: s.shot && { ...s.shot, used: [...s.shot.used] },
    events: [],
    quiet,
  };
}

/** 等發射時是發射，飛行中就是急轉 */
function send(t: GameState, who: number, angle: number): Shot {
  if (t.shot) turnShot(t, angle);
  else launch(t, who, angle);
  return t.shot!;
}

function finish(t: GameState): Shot {
  const shot = t.shot!;
  while (!stepShot(t)) {
    /* 走到停 */
  }
  return shot;
}

/** 試射到底，回傳這一發的成績；飛行中呼叫就是試急轉 */
export function trialShot(s: GameState, who: number, angle: number): Shot {
  const t = cloneForTrial(s);
  send(t, who, angle);
  return finish(t);
}

/** 飛行中什麼都不做的話，這一發的成績會是多少 */
export function trialCoast(s: GameState): Shot {
  return finish(cloneForTrial(s));
}

export interface Preview {
  /** 折線的每個轉折點，第一點是角色現在的位置 */
  points: { x: number; y: number }[];
  /** 這段路上會受傷的敵人，和其中會死的 */
  enemies: number[];
  deaths: number[];
}

/** 真的模擬一次，走到第 n 次反彈為止，所以虛線跟實際軌跡一定一樣。飛行中呼叫就是預覽急轉。 */
export function previewShot(s: GameState, who: number, angle: number, bounces: number): Preview {
  const t = cloneForTrial(s);
  const hp = new Map(s.enemies.map((e) => [e.id, e.hp]));
  const shot = send(t, who, angle);
  const points = [{ x: shot.x, y: shot.y }];
  const from = shot.bounces;
  let seen = from;
  let done = false;
  while (!done && !shot.done && seen - from < bounces) {
    done = stepShot(t);
    if (shot.bounces === seen) continue;
    seen = shot.bounces;
    points.push({ x: shot.x, y: shot.y });
  }
  if (seen - from < bounces) points.push({ x: shot.x, y: shot.y });
  const now = new Map(t.enemies.map((e) => [e.id, e.hp]));
  return {
    points,
    enemies: [...hp].filter(([id, before]) => (now.get(id) ?? 0) < before).map(([id]) => id),
    deaths: [...hp.keys()].filter((id) => !now.has(id)),
  };
}

export interface Forecast {
  /** 每個人下一次敵人行動會受多少傷 */
  hurts: number[];
  /** 誰會被哪隻鉤手抓走 */
  grabs: { enemy: number; who: number }[];
  /** 會去咬人、打人、自爆的敵人 */
  attackers: number[];
}

/** 如果這一發什麼都沒改變，敵人接下來會做什麼。畫面用來預告危險。 */
export function forecast(s: GameState): Forecast {
  const t = cloneForTrial(s, false);
  t.shot = null;
  const steps = Math.round(CONFIG.pace.move * CONFIG.stepsPerSecond);
  for (let i = 0; i < steps; i++) stepMove(t, steps);
  const touching = t.enemies.filter(
    (e) =>
      e.stun === 0 &&
      e.kind !== 'grappler' &&
      t.heroes.some((h) => {
        if (h.status !== 'ready' && h.status !== 'grabbed') return false;
        const dx = h.x - e.x;
        const dy = h.y - e.y;
        const reach = CONFIG.hero.radius + e.radius + CONFIG.enemies.touch;
        return dx * dx + dy * dy <= reach * reach;
      }),
  );
  enemiesAct(t);
  const hurts = t.heroes.map(() => 0);
  const grabs: Forecast['grabs'] = [];
  for (const e of t.events as GameEvent[]) {
    if (e.t === 'hurt') hurts[e.who]! += e.damage;
    if (e.t === 'grab') grabs.push({ enemy: e.enemy, who: e.who });
  }
  return { hurts, grabs, attackers: touching.map((e) => e.id) };
}
