/**
 * 規格只保證 + − × ÷ 與開根號在每個瀏覽器算出一模一樣的結果，
 * Math.sin / Math.cos 可能差最後一位。模擬只要差一位，彈個幾次就會分岔，
 * 之後要連線就對不起來，所以三角函數自己算。
 */

const HALF_PI = Math.PI / 2;

function sinPoly(x: number): number {
  const q = x * x;
  return (
    x *
    (1 +
      q *
        (-1 / 6 +
          q *
            (1 / 120 +
              q * (-1 / 5040 + q * (1 / 362880 + q * (-1 / 39916800 + q * (1 / 6227020800)))))))
  );
}

function cosPoly(x: number): number {
  const q = x * x;
  return (
    1 +
    q *
      (-1 / 2 +
        q *
          (1 / 24 +
            q * (-1 / 720 + q * (1 / 40320 + q * (-1 / 3628800 + q * (1 / 479001600))))))
  );
}

/** 角度（弧度，0 = 右、π/2 = 下）→ 單位方向向量 */
export function direction(angle: number): { x: number; y: number } {
  const quarter = Math.round(angle / HALF_PI);
  const rest = angle - quarter * HALF_PI;
  const s = sinPoly(rest);
  const c = cosPoly(rest);
  switch (((quarter % 4) + 4) % 4) {
    case 0:
      return { x: c, y: s };
    case 1:
      return { x: -s, y: c };
    case 2:
      return { x: -c, y: -s };
    default:
      return { x: s, y: -c };
  }
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function distance(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}
