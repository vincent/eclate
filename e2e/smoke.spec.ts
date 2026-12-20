import { test, expect } from '@playwright/test';

test('viewer smoke', async ({ page, isMobile }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/?machine=demo&debug');
  await page.waitForFunction(() => (window as any).__partlab);
  await page.waitForTimeout(300);

  const pos = await page.evaluate(() => (window as any).__partlab.screen('motor'));
  if (isMobile) await page.touchscreen.tap(pos.x, pos.y);
  else await page.mouse.click(pos.x, pos.y);
  await expect(page.getByTestId('part-name')).toHaveText('Motor');

  await page.locator('button[data-part="pump"]').click();
  expect(await page.evaluate(() => (window as any).__partlab.selected)).toBe('pump');

  const before = await page.evaluate(() => (window as any).__partlab.center('valve'));
  await page.locator('#slider').fill('1');
  const after = await page.evaluate(() => (window as any).__partlab.center('valve'));
  expect(after).not.toEqual(before);

  expect(await page.evaluate(() => (window as any).__partlab.lineCount)).toBe(0);
  await page.locator('#lines').check();
  expect(await page.evaluate(() => (window as any).__partlab.lineCount)).toBeGreaterThan(0);

  expect(errors).toEqual([]);
});
