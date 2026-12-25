import { expect, type Page } from '@playwright/test';

/** 收集 console 的錯誤和警告，測試最後要是空的 */
export function watch(page: Page): string[] {
  const seen: string[] = [];
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && seen.push(`${m.type()}：${m.text()}`));
  page.on('pageerror', (e) => seen.push(`例外：${e.message}`));
  return seen;
}

/** 全程盯著連擊數字，回傳它最靠右的時候離螢幕右邊還有幾 px（描邊 4 px 也算進去） */
export async function watchCombo(page: Page): Promise<() => Promise<number>> {
  const far = await page.evaluateHandle(() => {
    const seen = { right: 0 };
    const look = () => {
      for (const e of document.querySelectorAll('.combo.on b, .combo.on em')) seen.right = Math.max(seen.right, e.getBoundingClientRect().right + 4);
      requestAnimationFrame(look);
    };
    look();
    return seen;
  });
  return () => far.evaluate((seen) => innerWidth - seen.right);
}

/** 用真的觸控事件拖一段。hold 是手指還按著的時候要做的事 */
export async function drag(page: Page, from: [number, number], to: [number, number], hold?: () => Promise<void>): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: [number, number]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: at[0], y: at[1] }] : [] });
  await touch('touchStart', from);
  for (let i = 1; i <= 8; i++) await touch('touchMove', [from[0] + ((to[0] - from[0]) * i) / 8, from[1] + ((to[1] - from[1]) * i) / 8]);
  await hold?.();
  await touch('touchEnd');
  await cdp.detach();
}

/** 檢查完版面再存圖，存在 e2e/shots/ */
export async function snap(page: Page, name: string): Promise<void> {
  await tidy(page, name);
  await page.screenshot({ path: `e2e/shots/${name}.png` });
}

/** 只檢查版面 */
export async function tidy(page: Page, name: string): Promise<void> {
  expect(await layoutProblems(page), `${name} 的版面`).toEqual([]);
}

/** 按鈕至少 44 px、東西沒超出畫面、字沒被切掉、各區塊沒疊在一起 */
function layoutProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const box = (e: Element) => e.getBoundingClientRect();
    const shown = (e: Element) => box(e).width > 0 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const name = (e: Element) => `${e.className || e.tagName}「${e.textContent!.trim().slice(0, 12)}」`;
    const all = (css: string) => [...document.querySelectorAll(css)].filter(shown);

    for (const b of all('button')) {
      const r = box(b);
      if (r.width < 44 || r.height < 44) out.push(`按鈕太小 ${name(b)} ${r.width.toFixed(0)}×${r.height.toFixed(0)}`);
    }
    // 橫幅本來就要衝出左右兩邊，不算
    for (const e of all('#ui *').filter((v) => v.childElementCount === 0 && v.textContent!.trim() && !v.closest('.band'))) {
      const r = box(e);
      if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) out.push(`超出畫面 ${name(e)}`);
      if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible') out.push(`字被切掉 ${name(e)}`);
    }
    const areas = all('.top > *, .alerts .chip, .strip > *, .cards, .combo, .screen .head, .offer, .team, .screen > .note, .stats, .go, .record');
    areas.forEach((a, i) => {
      for (const b of areas.slice(i + 1)) {
        const p = box(a);
        const q = box(b);
        const w = Math.min(p.right, q.right) - Math.max(p.left, q.left);
        const h = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
        if (w > 1 && h > 1) out.push(`疊在一起 ${name(a)} 和 ${name(b)}`);
      }
    });
    return out;
  });
}
