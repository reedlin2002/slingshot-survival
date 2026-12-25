/** 設定和最佳紀錄，存在這台裝置的 localStorage */
export interface Best {
  room: number;
  won: boolean;
  kills: number;
  combo: number;
  rescues: number;
}

interface Saved {
  mute: boolean;
  shake: boolean;
  best: Best;
}

const KEY = 'slingshot-survival';
const NONE: Best = { room: 0, won: false, kills: 0, combo: 0, rescues: 0 };

function read(): Saved {
  const base: Saved = { mute: false, shake: true, best: { ...NONE } };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>;
    return { ...base, ...raw, best: { ...NONE, ...raw.best } };
  } catch {
    // 無痕模式不給存，或存的東西壞了：當作第一次玩
    return base;
  }
}

export const saved = read();

export function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    /* 存不了就算了，不影響遊戲 */
  }
}

/** 每一項分開記最好的。回傳這一局刷新了哪幾項。 */
export function submit(run: Best): (keyof Best)[] {
  const b = saved.best;
  const broke: (keyof Best)[] = [];
  if (run.room > b.room || (run.won && !b.won)) broke.push('room');
  for (const k of ['kills', 'combo', 'rescues'] as const) if (run[k] > b[k]) broke.push(k);
  saved.best = {
    room: Math.max(b.room, run.room),
    won: b.won || run.won,
    kills: Math.max(b.kills, run.kills),
    combo: Math.max(b.combo, run.combo),
    rescues: Math.max(b.rescues, run.rescues),
  };
  save();
  return broke;
}
