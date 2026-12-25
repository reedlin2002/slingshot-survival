import type { UpgradeId } from '../config.ts';

/** 全部手寫的 SVG：粗黑框、白底，顏色由外面的 CSS 變數 --c 決定 */
const wrap = (inner: string) =>
  `<svg viewBox="0 0 64 64" aria-hidden="true"><g fill="#fff" stroke="#0b0516" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">${inner}</g></svg>`;

const C = 'var(--c)';

export const UPGRADE_ICON: Record<UpgradeId, string> = {
  // 折返的箭頭
  turn: wrap(`<path fill="${C}" d="M8 50 30 30H18V18h34v34H40V40L18 60z"/>`),
  // 兩顆球對撞
  knock: wrap(
    `<circle cx="18" cy="38" r="13" fill="${C}"/><circle cx="47" cy="38" r="13"/><path d="m32 4 3 9 9-3-6 8 6 7-9-2-3 8-3-8-9 2 6-7-6-8 9 3z" fill="#ffe14d"/>`,
  ),
  // 拳頭
  power: wrap(
    `<path fill="${C}" d="M12 28q0-8 7-8 2-6 8-5 4-4 9 0 7-1 8 6 8 0 8 9v10q0 14-14 14H26q-14 0-14-14z"/><path fill="none" d="M20 20v11m8-15v14m9-13v13m-25 4h22q6 0 6 6t-6 6h-6"/>`,
  ),
  // 撞牆折線
  wall: wrap(
    `<path d="M48 4h12v56H48z"/><path fill="none" stroke-width="13" d="M8 12 42 31 14 52"/><path fill="none" stroke="${C}" stroke-width="6" d="M8 12 42 31 14 52"/><path fill="${C}" d="M6 58 11 43l12 9z"/>`,
  ),
  // 彈弓
  speed: wrap(
    `<path fill="${C}" d="M27 60V42Q12 38 12 20V8h9v12q0 13 11 13t11-13V8h9v12q0 18-15 22v18z"/><path fill="none" stroke="#ffe14d" stroke-width="5" d="M16 11q16 20 32 0"/>`,
  ),
  // 擊掌
  skill: wrap(
    `<path fill="${C}" d="M6 56V28l6-14 6 2-2 12h10q6 0 5 6l-4 16q-2 6-8 6z"/><path d="M58 56V28l-6-14-6 2 2 12H38q-6 0-5 6l4 16q2 6 8 6z"/><path fill="#ffe14d" d="m32 2 2.6 7H42l-6 4.5 2 7-6-4-6 4 2-7L22 9h7.4z"/>`,
  ),
  // 愛心加十字
  rescue: wrap(`<path fill="${C}" d="M32 58C4 38 6 10 20 10q8 0 12 8 4-8 12-8c14 0 16 28-12 48z"/><path d="M28 22h8v8h8v8h-8v8h-8v-8h-8v-8h8z"/>`),
  // 炸彈
  blast: wrap(
    `<circle cx="27" cy="39" r="20" fill="${C}"/><path d="m38 16 8 8-5 5-9-8z"/><path fill="none" d="M44 18q5-8 12-3"/><path fill="#ffe14d" stroke-width="3" d="m56 4 2 7 5 3-6 2-2 6-3-6-6-1 5-4z"/><path fill="none" stroke="#fff" d="M15 37q1-9 9-11"/>`,
  ),
  // 閃電
  spark: wrap(`<path fill="${C}" d="M37 3 10 36h17l-6 25 33-36H36z"/>`),
  // 厚外套
  armor: wrap(
    `<path fill="${C}" d="M22 6 6 16l-2 26 10 2 1-10v24h34V34l1 10 10-2-2-26L42 6q-10 9-20 0z"/><path fill="none" d="M32 12v46M22 6q2 14 10 16 8-2 10-16"/><path d="M20 38h7m11 0h7" fill="none"/>`,
  ),
  // 便當
  start: wrap(
    `<rect x="5" y="16" width="54" height="38" rx="7" fill="${C}"/><path d="M11 22h24v26H11z"/><circle cx="23" cy="35" r="5" fill="#ff4d5e" stroke-width="3"/><path fill="#ffe14d" d="M40 22h13v11H40z"/><path fill="#5fd35f" d="M40 38h13v10H40z"/>`,
  ),
  // 一串鞭炮
  bomb: wrap(
    `<path fill="none" d="M34 4q-6 14 2 26T30 60"/><path fill="${C}" d="m10 14 16-4 3 10-16 4zM38 18l16 4-3 10-16-4zM8 36l16-4 3 10-16 4zM36 42l16 4-3 10-16-4z"/>`,
  ),
};

const line = (inner: string) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;

export const ICON = {
  sound: line(`<path fill="currentColor" d="M3 9.5v5h4l5 4v-13l-5 4z"/><path d="M15.5 9q2.2 3 0 6M18.5 6.5q4.2 5.5 0 11"/>`),
  mute: line(`<path fill="currentColor" d="M3 9.5v5h4l5 4v-13l-5 4z"/><path d="m16 9.5 5 5m0-5-5 5"/>`),
  shake: line(`<rect x="8" y="4" width="8" height="16" rx="2" fill="currentColor"/><path d="M4.5 8v8M1.5 10v4M19.5 8v8M22.5 10v4"/>`),
  still: line(`<rect x="8" y="4" width="8" height="16" rx="2" fill="currentColor"/><path d="M3 4 21 20" stroke="#0b0516" stroke-width="5"/><path d="M3 4 21 20"/>`),
  door: line(`<path d="M5 21V3h14v18M2 21h20"/><circle cx="15" cy="12" r="1.3" fill="currentColor"/>`),
  lock: line(`<path d="M9.5 14.5 14.5 9.5M8 11l-3 3a3.5 3.5 0 0 0 5 5l3-3M16 13l3-3a3.5 3.5 0 0 0-5-5l-3 3"/>`),
};
