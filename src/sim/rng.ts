/** 亂數狀態就是一個整數，直接存在遊戲狀態裡，複製狀態就等於複製亂數。 */
export interface Rng {
  rng: number;
}

export function seedRng(seed: number): number {
  // 先攪一下，讓 1、2、3 這種相鄰的 seed 也差很多
  let h = (seed ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** mulberry32：回傳 [0, 1) */
export function random(r: Rng): number {
  r.rng = (r.rng + 0x6d2b79f5) >>> 0;
  let t = r.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function randomRange(r: Rng, lo: number, hi: number): number {
  return lo + (hi - lo) * random(r);
}

/** 回傳 0 … n−1 */
export function randomInt(r: Rng, n: number): number {
  return Math.floor(random(r) * n);
}
