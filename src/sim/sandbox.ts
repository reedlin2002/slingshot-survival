import { CONFIG } from '../config.ts';
import { randomRange, seedRng } from './rng.ts';
import { launch, stepShot } from './shot.ts';
import type { Enemy, GameState, Input } from './types.ts';

/** 手感測試場：一個拳擊手、一堆不會動的假殭屍，清完再補一批。 */
export function createSandbox(seed: number): GameState {
  const s: GameState = {
    seed,
    rng: seedRng(seed),
    phase: 'aim',
    turn: 0,
    heroes: [{ id: 0, kind: 'boxer', x: 180, y: 520, hp: CONFIG.hero.maxHp }],
    enemies: [],
    nextId: 1,
    shot: null,
    events: [],
    quiet: false,
  };
  fill(s);
  return s;
}

function fill(s: GameState): void {
  const z = CONFIG.enemies.zombie;
  for (let tries = 0; s.enemies.length < 18 && tries < 400; tries++) {
    const x = randomRange(s, z.radius, CONFIG.field.w - z.radius);
    const y = randomRange(s, z.radius, 430);
    const clear = s.enemies.every((e) => (e.x - x) ** 2 + (e.y - y) ** 2 > (z.radius * 2 + 2) ** 2);
    if (!clear) continue;
    const e: Enemy = { id: s.nextId++, kind: 'zombie', x, y, radius: z.radius, hp: z.hp + 1, maxHp: z.hp + 1 };
    s.enemies.push(e);
  }
}

export function sandboxInput(s: GameState, input: Input): boolean {
  if (s.phase !== 'aim' || input.who !== s.turn) return false;
  launch(s, input.who, input.angle);
  return true;
}

export function sandboxStep(s: GameState): void {
  s.events.length = 0;
  if (s.phase !== 'shot') return;
  if (!stepShot(s)) return;
  s.shot = null;
  s.phase = 'aim';
  if (s.enemies.length === 0) fill(s);
}
