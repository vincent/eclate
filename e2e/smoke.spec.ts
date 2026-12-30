import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';

test('intro: title alone, then the bars', async ({ page }) => {
  await page.goto('/?machine=drain-pump');
  const brand = page.getByRole('heading', { name: 'Éclaté' });
  await expect(brand).toBeVisible();
  for (const id of ['#controls', '#sheets', '#panel']) await expect(page.locator(id)).toBeHidden();
  await expect(page.locator('canvas')).toHaveCount(0);
  await expect(brand.getByRole('link')).toHaveCSS('pointer-events', 'none');

  for (const id of ['#controls', '#sheets', '#panel']) await expect(page.locator(id)).toBeVisible();
  await expect(page.locator('canvas')).toHaveCount(1);
  await expect.poll(async () => (await brand.boundingBox())!.y).toBeLessThan(60);
  await expect.poll(async () => (await brand.boundingBox())!.x).toBeLessThan(60);
});

test('the title opens the project page and closes it again', async ({ page }) => {
  await page.goto('/?machine=drain-pump');
  const title = page.getByRole('link', { name: 'Éclaté' });
  await expect(page.locator('#panel')).toBeVisible(); // the intro is over
  await title.click();
  const about = page.locator('#about');
  await expect(about).toBeVisible();
  await expect(page.locator('#app')).toBeHidden();
  expect(page.url()).toContain('?machine=drain-pump#about');
  await expect(about.getByRole('heading', { level: 3 })).toHaveText(['1Summary', '2Install locally', '3Runtime dependencies', '4Generate a machine', '5Links', 'Contents']);
  await expect(about.getByRole('link', { name: 'GitHub', exact: true })).toHaveAttribute('href', 'https://github.com/vincent/eclate');
  await page.keyboard.press('Escape');
  await expect(about).toBeHidden();
  await expect(page.locator('#panel')).toBeVisible();
  expect(page.url()).toContain('?machine=drain-pump');
  expect(page.url()).not.toContain('#about');
});

test('viewer smoke', async ({ page, isMobile }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/?machine=drain-pump&debug');
  await page.waitForFunction(() => (window as any).__eclate);
  await page.waitForFunction(() => !(window as any).__eclate.moving); // parts fly in on load

  const { first, firstName, neighbour } = await page.evaluate(() => {
    const m = (window as any).__eclate.machine;
    const p = m.parts[0];
    const c = m.connections.find((x: any) => x.from === p.id || x.to === p.id);
    return { first: p.id, firstName: p.name, neighbour: c.from === p.id ? c.to : c.from };
  });

  const pos = await page.evaluate((id) => (window as any).__eclate.screen(id), first);
  if (isMobile) await page.touchscreen.tap(pos.x, pos.y);
  else await page.mouse.click(pos.x, pos.y);
  await expect(page.getByTestId('part-name')).toHaveText(firstName);

  await page.locator(`button[data-part="${neighbour}"]`).click();
  expect(await page.evaluate(() => (window as any).__eclate.selected)).toBe(neighbour);

  const before = await page.evaluate((id) => (window as any).__eclate.center(id), neighbour);
  await page.locator('#slider').fill('1');
  const after = await page.evaluate((id) => (window as any).__eclate.center(id), neighbour);
  expect(after).not.toEqual(before);

  // names are hidden while parts fly
  await page.locator('#btn-explode').click();
  await expect(page.locator('#callouts')).toBeHidden();
  await expect(page.locator('#callouts')).toBeVisible();

  expect(await page.evaluate(() => (window as any).__eclate.lineCount)).toBe(0);
  await page.locator('#lines').check();
  expect(await page.evaluate(() => (window as any).__eclate.lineCount)).toBeGreaterThan(0);

  expect(errors).toEqual([]);
});

test('machine selector lists machines/ and swaps in place', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const dirs = readdirSync(join(import.meta.dirname, '..', 'machines'), { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('_') && existsSync(join(import.meta.dirname, '..', 'machines', d.name, 'machine.json')));

  await page.goto('/?machine=drain-pump&debug');
  await page.waitForFunction(() => (window as any).__eclate);
  const select = page.locator('#sheets select');
  await expect(select.locator('option')).toHaveCount(dirs.length);
  await expect(select).toHaveValue('drain-pump');

  await page.locator('#slider').fill('0.5');
  await page.evaluate(() => { (window as any).__marker = 1; });
  const other = dirs.map((d) => d.name).find((n) => n !== 'drain-pump')!;
  await select.selectOption(other);
  await expect(page).toHaveURL(new RegExp(`machine=${other}`));
  await expect(select).toHaveValue(other);
  expect(await page.evaluate(() => (window as any).__eclate.machine.id)).toBe(other);
  expect(await page.evaluate(() => (window as any).__marker)).toBe(1); // no reload
  await expect(page.locator('#slider')).toHaveValue('0.5'); // explode carried over
  await expect(page.locator('#error')).toBeHidden();
  await expect(page.locator('canvas')).toHaveCount(1);

  await page.goBack();
  await expect(page).toHaveURL(/machine=drain-pump/);
  await expect(select).toHaveValue('drain-pump');
  expect(await page.evaluate(() => (window as any).__marker)).toBe(1);
  expect(errors).toEqual([]);
});
