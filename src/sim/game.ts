import { CONFIG } from '../config.ts';
import { emit, removeDead, settleBlasts } from './combat.ts';
import { direct, newDirector, openRoom } from './director.ts';
import { enemiesAct, stepMove } from './enemies.ts';
import { haltAll, slideEnemies } from './knock.ts';
import { placeProps, rechargeProps } from './props.ts';
import { seedRng } from './rng.ts';
import { canTurn, launch, stepShot, turnShot } from './shot.ts';
import type { GameState, Input, Phase } from './types.ts';
import { drawOffer, noUpgrades } from './upgrades.ts';

export function createGame(seed: number): GameState {
  const s: GameState = {
    seed,
    rng: seedRng(seed),
    phase: 'aim',
    timer: 0,
    room: 0,
    round: 0,
    totalRounds: 0,
    turn: 0,
    doorOpen: false,
    heroes: CONFIG.order.map((kind, id) => ({
      id,
      kind,
      x: CONFIG.hero.startX[id]!,
      y: CONFIG.hero.startY,
      hp: CONFIG.hero.maxHp,
      status: 'inside',
      downLeft: 0,
      downSince: 0,
    })),
    enemies: [],
    props: [],
    nextId: 1,
    shot: null,
    blasts: [],
    screams: 0,
    director: newDirector(),
    upgrades: noUpgrades(),
    offer: [],
    stats: { kills: 0, bestCombo: 0, rescues: 0 },
    result: null,
    events: [],
    quiet: false,
  };
  startRoom(s, 1);
  return s;
}

/** 這個狀態在等玩家輸入嗎（不等的時候一直呼叫 step 就好） */
export function isWaiting(s: GameState): boolean {
  return s.phase === 'aim' || s.phase === 'pick' || s.phase === 'over';
}

/** 門內有人的話，回傳「提早關門」的輸入 */
export function closeDoorInput(s: GameState): Input | null {
  const inside = s.heroes.find((h) => h.status === 'inside');
  return inside && s.phase === 'aim' ? { who: inside.id, angle: 0 } : null;
}

/** 唯一的輸入口。輸入不合法就什麼都不做，回傳 false。 */
export function applyInput(s: GameState, input: Input): boolean {
  if (s.phase === 'aim') {
    const hero = s.heroes[input.who];
    if (!hero) return false;
    if (hero.status === 'inside') {
      clearRoom(s);
      return true;
    }
    if (input.who !== s.turn || !Number.isFinite(input.angle)) return false;
    launch(s, input.who, input.angle);
    return true;
  }
  if (s.phase === 'shot') {
    if (!canTurn(s) || input.who !== s.shot!.who || !Number.isFinite(input.angle)) return false;
    turnShot(s, input.angle);
    return true;
  }
  if (s.phase === 'pick') {
    const id = s.offer[input.angle];
    if (!id) return false;
    s.upgrades[id]++;
    s.offer = [];
    emit(s, { t: 'pick', id });
    startRoom(s, s.room + 1);
    return true;
  }
  return false;
}

/** 前進 1/120 秒。等輸入的時候呼叫也沒關係，什麼都不會變。 */
export function step(s: GameState): void {
  s.events.length = 0;
  switch (s.phase) {
    case 'aim':
    case 'pick':
    case 'over':
      return;
    case 'shot':
      if (!stepShot(s)) return;
      s.shot = null;
      // 最後一個能動的人進門了，或這一發害自己倒下，就不用等敵人了
      if (!roomEnded(s)) wait(s, 'settle');
      return;
    case 'move':
      stepMove(s, ticks('move'));
      break;
  }
  // 敵人行動時的爆炸也會把別隻炸飛
  slideEnemies(s);
  settleBlasts(s);
  removeDead(s);
  if (--s.timer > 0) return;
  switch (s.phase) {
    case 'settle':
    case 'skip':
      wait(s, 'move');
      return;
    case 'move':
      enemiesAct(s);
      if (!roomEnded(s)) wait(s, 'act');
      return;
    case 'act':
      direct(s);
      wait(s, 'spawn');
      return;
    case 'spawn':
      endRound(s);
      return;
    case 'clear':
      afterClear(s);
      return;
  }
}

type Timed = keyof typeof CONFIG.pace;

function ticks(phase: Timed): number {
  return Math.round(CONFIG.pace[phase] * CONFIG.stepsPerSecond);
}

function wait(s: GameState, phase: Timed & Phase): void {
  s.phase = phase;
  s.timer = ticks(phase);
}

function startRoom(s: GameState, room: number): void {
  s.room = room;
  s.round = 0;
  s.doorOpen = false;
  s.enemies = [];
  s.screams = 0;
  const bonus = CONFIG.upgrades.start * s.upgrades.start;
  for (const h of s.heroes) {
    if (h.status !== 'inside') h.hp = CONFIG.hero.returnHp;
    h.hp = Math.min(CONFIG.hero.maxHp, h.hp + bonus);
    h.status = 'ready';
    h.x = CONFIG.hero.startX[h.id]!;
    h.y = CONFIG.hero.startY;
  }
  emit(s, { t: 'room', room });
  placeProps(s);
  openRoom(s);
  beginTurn(s, 0);
}

function beginTurn(s: GameState, who: number): void {
  haltAll(s);
  s.turn = who;
  const hero = s.heroes[who]!;
  if (hero.status === 'ready') {
    s.phase = 'aim';
    emit(s, { t: 'turn', who });
  } else {
    wait(s, 'skip');
    emit(s, { t: 'skip', who, status: hero.status });
  }
}

function endRound(s: GameState): void {
  s.round++;
  s.totalRounds++;
  rechargeProps(s);
  if (!s.doorOpen && s.round >= CONFIG.rooms[s.room - 1]!.doorAfter) {
    s.doorOpen = true;
    emit(s, { t: 'door' });
  }
  // 已進門的人直接跳過，不花一輪
  let next = s.turn;
  do next = (next + 1) % s.heroes.length;
  while (s.heroes[next]!.status === 'inside');
  beginTurn(s, next);
}

/** 外面沒有能動的人：有人進門就關門過關，沒有就輸 */
function roomEnded(s: GameState): boolean {
  if (s.heroes.some((h) => h.status === 'ready')) return false;
  if (s.heroes.some((h) => h.status === 'inside')) clearRoom(s);
  else finish(s, 'lose');
  return true;
}

function clearRoom(s: GameState): void {
  emit(s, { t: 'clear', room: s.room });
  wait(s, 'clear');
}

function afterClear(s: GameState): void {
  if (s.room >= CONFIG.rooms.length) {
    finish(s, 'win');
    return;
  }
  s.offer = drawOffer(s);
  s.phase = 'pick';
  emit(s, { t: 'offer', cards: [...s.offer] });
}

function finish(s: GameState, result: 'win' | 'lose'): void {
  s.phase = 'over';
  s.result = result;
  emit(s, { t: 'over', result });
}
