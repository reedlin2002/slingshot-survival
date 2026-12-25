import { BOTS } from '../config.ts';
import { applyInput, createGame, isWaiting, step } from '../sim/game.ts';
import { createBot, type BotName } from './bots.ts';

export interface Outcome {
  bot: BotName;
  seed: number;
  win: boolean;
  /** 打到第幾間 */
  room: number;
  rounds: number;
  kills: number;
  bestCombo: number;
  rescues: number;
  /** 超過輪數上限還沒打完 */
  timeout: boolean;
}

/** 讓電腦玩完一整局，跟玩家走一模一樣的輸入口 */
export function playGame(bot: BotName, seed: number): Outcome {
  const s = createGame(seed);
  const player = createBot(bot, seed);
  while (s.phase !== 'over' && s.totalRounds <= BOTS.maxRounds) {
    const input = isWaiting(s) ? player.decide(s) : player.steer(s);
    if (input && !applyInput(s, input)) throw new Error(`${bot} seed ${seed}：輸入被拒絕`);
    if (!isWaiting(s)) step(s);
  }
  return {
    bot,
    seed,
    win: s.result === 'win',
    room: s.room,
    rounds: s.totalRounds,
    kills: s.stats.kills,
    bestCombo: s.stats.bestCombo,
    rescues: s.stats.rescues,
    timeout: s.phase !== 'over',
  };
}
