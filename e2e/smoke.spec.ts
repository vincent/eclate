import { test, expect } from '@playwright/test';

test('viewer smoke', async ({ page, isMobile }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/?machine=drain-pump&debug');
  await page.waitForFunction(() => (window as any).__partlab);
  await page.waitForTimeout(500);

  const { first, firstName, neighbour } = await page.evaluate(() => {
    const m = (window as any).__partlab.machine;
    const p = m.parts[0];
    const c = m.connections.find((x: any) => x.from === p.id || x.to === p.id);
    return { first: p.id, firstName: p.name, neighbour: c.from === p.id ? c.to : c.from };
  });

  const pos = await page.evaluate((id) => (window as any).__partlab.screen(id), first);
  if (isMobile) await page.touchscreen.tap(pos.x, pos.y);
  else await page.mouse.click(pos.x, pos.y);
  await expect(page.getByTestId('part-name')).toHaveText(firstName);

  await page.locator(`button[data-part="${neighbour}"]`).click();
  expect(await page.evaluate(() => (window as any).__partlab.selected)).toBe(neighbour);

  const before = await page.evaluate((id) => (window as any).__partlab.center(id), neighbour);
  await page.locator('#slider').fill('1');
  const after = await page.evaluate((id) => (window as any).__partlab.center(id), neighbour);
  expect(after).not.toEqual(before);

  expect(await page.evaluate(() => (window as any).__partlab.lineCount)).toBe(0);
  await page.locator('#lines').check();
  expect(await page.evaluate(() => (window as any).__partlab.lineCount)).toBeGreaterThan(0);

  expect(errors).toEqual([]);
});
