import { expect, test, type Page } from '@playwright/test';
import { drag, snap, tidy, watch, watchCombo } from './helpers.ts';

/** 等到遊戲狀態符合條件，規則先停住，等橫幅收掉、特效演完再拍，拍完繼續 */
async function freeze(page: Page, name: string, ready: () => boolean): Promise<void> {
  await page.waitForFunction(ready, null, { polling: 'raf' });
  await page.evaluate(() => void (window.__game.clock.paused = true));
  await expect(page.locator('.band.on')).toHaveCount(0);
  await page.waitForTimeout(1200);
  await snap(page, name);
  await page.evaluate(() => void (window.__game.clock.paused = false));
}

// 這個最久，排第一個才能跟其他的同時跑
test('電腦高手自己玩到結算', async ({ page }) => {
  const problems = watch(page);
  await page.goto('?autoplay=1&seed=7');
  const comboGap = await watchCombo(page);
  await freeze(page, '3-grabbed', () => window.__game.state.phase === 'aim' && window.__game.state.heroes.some((h) => h.status === 'grabbed'));
  await freeze(page, '4-horde', () => {
    const s = window.__game.state;
    return s.phase === 'aim' && s.director.lastHorde > 0 && s.director.lastHorde === s.round;
  });

  await page.waitForFunction(() => window.__game.state.phase === 'pick', null, { polling: 'raf' });
  await page.evaluate(() => void (window.__game.clock.paused = true));
  await expect(page.locator('.offer')).toHaveCount(3);
  await page.waitForTimeout(700);
  await snap(page, '5-pick');
  await page.evaluate(() => void (window.__game.clock.paused = false));

  await page.waitForFunction(() => window.__game.mode === 'over');
  await page.waitForTimeout(2000);
  await snap(page, '6-result');
  const { result, stats } = await page.evaluate(() => ({ result: window.__game.state.result, stats: window.__game.state.stats }));
  expect(result).toBe('win');
  expect(await comboGap(), '連擊數字被螢幕切掉').toBeGreaterThanOrEqual(0);
  await expect(page.locator('.stats dd')).toHaveText(['全通', String(stats.kills), String(stats.bestCombo), `${stats.rescues} 次`]);
  await expect(page.locator('.go')).toHaveText('再來一局');
  expect(problems).toEqual([]);
});

test('手指拖一發，飛到一半再急轉一次', async ({ page }) => {
  const problems = watch(page);
  await page.goto('?seed=7');
  await expect(page.locator('.logo')).toBeVisible();
  await page.waitForTimeout(1200);
  await snap(page, '1-title');

  await page.locator('.go').tap();
  await page.waitForFunction(() => window.__game.mode === 'play' && window.__game.state.phase === 'aim');
  await page.waitForTimeout(1300);

  // 拖不到 24 px 就取消
  await drag(page, [200, 560], [200, 578]);
  expect(await page.evaluate(() => window.__game.state.phase)).toBe('aim');

  await drag(page, [200, 560], [180, 660], async () => {
    await page.waitForTimeout(400);
    await snap(page, '2-aim');
    expect(await page.evaluate(() => [scrollX, scrollY, document.scrollingElement!.scrollTop])).toEqual([0, 0, 0]);
  });
  await page.waitForFunction(() => window.__game.state.phase === 'shot');
  const start = await page.evaluate(() => ({ x: window.__game.state.shot!.x, y: window.__game.state.shot!.y }));
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => window.__game.state.shot!.y)).toBeLessThan(start.y);

  // 飛行中再拖一次：時間放慢，放手當場轉向
  await drag(page, [200, 500], [110, 540], async () => {
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.__game.clock.bullet)).toBeLessThan(0.2);
  });
  await page.waitForFunction(() => window.__game.state.shot?.turned === 1);

  // 這一輪跑完，換下一個人
  await page.waitForFunction(() => window.__game.state.phase === 'aim' && window.__game.state.turn === 1);
  await expect(page.locator('.card.turn .name')).toHaveText('輪到快遞員');
  expect(problems).toEqual([]);
});

test('小螢幕：沒急轉過的人，第二發會放慢讓他試', async ({ page }) => {
  const problems = watch(page);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('?seed=7');
  // 標題字是從上面掉下來的，等它落定再量
  await page.locator('.title .head').evaluate(async (e) => void (await Promise.all(e.getAnimations().map((a) => a.finished))));
  await tidy(page, '標題');
  await page.locator('.go').tap();
  const myTurn = (turn: number) => page.waitForFunction((t) => window.__game.mode === 'play' && window.__game.state.phase === 'aim' && window.__game.state.turn === t, turn);
  await myTurn(0);
  await page.waitForTimeout(1300);
  await drag(page, [180, 380], [160, 470], () => tidy(page, '瞄準'));

  await myTurn(1);
  await drag(page, [180, 380], [192, 470]);
  await page.waitForFunction(() => window.__game.clock.bullet < 0.1);
  await expect(page.locator('.tip.on')).toHaveText('飛行中再拖一次，當場急轉');
  await tidy(page, '教急轉');
  await drag(page, [180, 380], [110, 400], () => tidy(page, '拖著準備急轉'));
  await page.waitForFunction(() => window.__game.state.shot?.turned === 1);
  expect(problems).toEqual([]);
});

test('三選一一跳出來就選，也能順利走進第五間', async ({ page }) => {
  const problems = watch(page);
  await page.goto('?seed=7');
  await page.locator('.go').tap();
  await page.waitForFunction(() => window.__game.mode === 'play');
  // 直接跳到第四間過關的那一刻，不用真的打四間
  await page.evaluate(() => {
    const s = window.__game.state;
    s.heroes.forEach((h) => (h.status = 'inside'));
    Object.assign(s, { room: 4, phase: 'clear', timer: 1 });
  });
  await page.locator('.offer').first().dispatchEvent('click');
  await page.waitForFunction(() => window.__game.state.room === 5 && window.__game.state.phase === 'aim');
  await page.waitForTimeout(1200);
  expect(problems).toEqual([]);
});

test('靜音、關晃動、最佳紀錄，重新整理後都還在', async ({ page }) => {
  const problems = watch(page);
  await page.goto('?seed=7');
  await page.locator('.go').tap();
  await page.getByRole('button', { name: '靜音' }).tap();
  await page.getByRole('button', { name: '關閉畫面晃動' }).tap();
  await page.evaluate(() => {
    const [key] = Object.keys(localStorage);
    const old = JSON.parse(localStorage.getItem(key!)!);
    localStorage.setItem(key!, JSON.stringify({ ...old, best: { ...old.best, room: 3, combo: 21 } }));
  });
  await page.reload();
  await expect(page.locator('.record')).toHaveText('最遠到第 3 間　最高 21 連擊');
  await page.locator('.go').tap();
  await expect(page.getByRole('button', { name: '打開聲音' })).toBeVisible();
  await expect(page.getByRole('button', { name: '打開畫面晃動' })).toBeVisible();
  expect(problems).toEqual([]);
});
