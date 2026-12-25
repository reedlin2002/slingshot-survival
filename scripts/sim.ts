import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { playGame, type Outcome } from '../src/bots/play.ts';
import type { BotName } from '../src/bots/bots.ts';
import { BOTS } from '../src/config.ts';

/**
 * npm run sim：四種電腦玩家各跑 200 局，印勝率表，沒達標就以 1 結束。
 * 每種都用同一組 seed（1–200），每次跑結果都一樣。
 */

const BOT_NAME: Record<BotName, string> = {
  expert: '高手',
  clearer: '只清怪',
  novice: '新手',
  random: '亂射',
};
const NAMES = Object.keys(BOT_NAME) as BotName[];

interface Job {
  bot: BotName;
  seed: number;
}

if (process.send) {
  // 子行程：收到一局就打一局
  process.on('message', (job: Job) => process.send!(playGame(job.bot, job.seed)));
} else {
  await main();
}

function runAll(jobs: Job[]): Promise<Outcome[]> {
  const results: Outcome[] = [];
  const workers = Math.min(jobs.length, Math.max(1, availableParallelism() - 1));
  let next = 0;
  return new Promise((resolve, reject) => {
    for (let i = 0; i < workers; i++) {
      const child = fork(fileURLToPath(import.meta.url));
      const feed = () => {
        const job = jobs[next++];
        if (job) child.send(job);
        else child.disconnect();
      };
      child.on('message', (o: Outcome) => {
        results.push(o);
        if (results.length === jobs.length) resolve(results);
        feed();
      });
      child.on('error', reject);
      child.on('exit', (code) => code && reject(new Error(`子行程異常結束：${code}`)));
      feed();
    }
  });
}

/** 中文字佔兩格，補空白要照顯示寬度算 */
function pad(text: string, width: number, right = false): string {
  const w = [...text].reduce((n, ch) => n + (ch.codePointAt(0)! > 0x2e80 ? 2 : 1), 0);
  const fill = ' '.repeat(Math.max(0, width - w));
  return right ? fill + text : text + fill;
}

async function main(): Promise<void> {
  const games = BOTS.games;
  const start = Date.now();
  const jobs = NAMES.flatMap((bot) => Array.from({ length: games }, (_, i) => ({ bot, seed: i + 1 })));
  const all = await runAll(jobs);
  const avg = (list: Outcome[], f: (o: Outcome) => number) => list.reduce((n, o) => n + f(o), 0) / list.length;

  const head = ['玩家', '勝率', '平均到第幾間', '平均輪數', '最長輪數', '平均擊殺', '平均救人', '最高連擊'];
  const widths = [8, 8, 14, 10, 10, 10, 10, 10];
  console.log(`\n四種電腦玩家各 ${games} 局（seed 1–${games}），${((Date.now() - start) / 1000).toFixed(1)} 秒\n`);
  console.log(head.map((h, i) => pad(h, widths[i]!, i > 0)).join(' '));
  console.log('-'.repeat(widths.reduce((a, b) => a + b + 1, -1)));
  const rate = {} as Record<BotName, number>;
  for (const bot of NAMES) {
    const list = all.filter((o) => o.bot === bot);
    rate[bot] = (list.filter((o) => o.win).length / list.length) * 100;
    const row = [
      BOT_NAME[bot],
      `${rate[bot].toFixed(1)}%`,
      avg(list, (o) => o.room).toFixed(2),
      avg(list, (o) => o.rounds).toFixed(1),
      String(Math.max(...list.map((o) => o.rounds))),
      avg(list, (o) => o.kills).toFixed(1),
      avg(list, (o) => o.rescues).toFixed(1),
      String(Math.max(...list.map((o) => o.bestCombo))),
    ];
    console.log(row.map((c, i) => pad(c, widths[i]!, i > 0)).join(' '));
  }

  const t = BOTS.target;
  const longest = Math.max(...all.map((o) => o.rounds));
  const checks: [string, boolean, string][] = [
    [`高手 ≥${t.expertMin}%`, rate.expert >= t.expertMin, `${rate.expert.toFixed(1)}%`],
    [
      `只清怪比高手低至少 ${t.clearerGap} 個百分點`,
      rate.expert - rate.clearer >= t.clearerGap,
      `低 ${(rate.expert - rate.clearer).toFixed(1)}`,
    ],
    [`新手 ${t.noviceMin}–${t.noviceMax}%`, rate.novice >= t.noviceMin && rate.novice <= t.noviceMax, `${rate.novice.toFixed(1)}%`],
    [`亂射 ≤${t.randomMax}%`, rate.random <= t.randomMax, `${rate.random.toFixed(1)}%`],
    [`沒有一局超過 ${BOTS.maxRounds} 輪`, longest <= BOTS.maxRounds && !all.some((o) => o.timeout), `最長 ${longest} 輪`],
  ];
  console.log('');
  for (const [name, ok, got] of checks) console.log(`${ok ? '達標　' : '沒達標'} ${pad(name, 38)} ${got}`);
  const passed = checks.every(([, ok]) => ok);
  console.log(passed ? '\n全部達標' : '\n有項目沒達標，請調 src/config.ts');
  process.exitCode = passed ? 0 : 1;
}
