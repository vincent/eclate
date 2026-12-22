import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';

// Dev-only feature: runs against the dev server on :4174, which uses a fake claude (see playwright.config.ts).
// The fake copies machines/drain-pump to machines/<id>; each test removes what it created.
test.use({ baseURL: 'http://localhost:4174' });
test.describe.configure({ mode: 'serial' });

const created = (id: string) => join(import.meta.dirname, '..', 'machines', id);

test('upload a pdf, watch steps, open the generated machine', async ({ page }, info) => {
  const id = `e2e-gen-${info.project.name}`;
  test.info().annotations.push({ type: 'note', description: 'writes machines/' + id });
  try {
    await page.goto('/?machine=drain-pump&debug');
    await page.waitForFunction(() => (window as any).__eclate);
    await page.locator('#btn-generate').click();
    const dlg = page.locator('#gen-dlg');
    await expect(dlg).toBeVisible();
    await dlg.locator('input[type=file]').setInputFiles({ name: 'Service Manual.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 fake') });
    await expect(dlg.locator('input[name=id]')).toHaveValue('service-manual'); // suggested from the file name
    await dlg.locator('input[name=id]').fill(id);
    await dlg.getByRole('button', { name: 'Generate' }).click();

    await expect(dlg.getByText('OK: Machine generated and validated.')).toBeVisible({ timeout: 20000 });
    // the fake claude copies drain-pump: its parts make up the list
    const { name, parts } = JSON.parse(readFileSync(join(created('drain-pump'), 'machine.json'), 'utf8'));
    await expect(dlg.getByRole('heading')).toHaveText(name);
    const rows = dlg.getByRole('table', { name: 'Parts list' }).locator('tbody tr');
    await expect(rows).toHaveCount(parts.length);
    await expect(rows.first()).toContainText(parts[0].name);
    await dlg.getByText(/^Build steps/).click(); // folded once the list is there
    await expect(dlg.locator('li', { hasText: 'Building the model in Blender' })).toBeVisible();
    await expect(dlg.locator('pre').first()).toContainText('Parts:');
    await expect(dlg.getByText('$0.42')).toHaveCount(0); // cost is shown only while running
    const open = dlg.getByRole('link', { name: 'Open machine' });
    await open.click();
    await expect(page).toHaveURL(new RegExp(`machine=${id}$`));
    await expect(page.locator('#btn-explode')).toBeVisible(); // viewer mounted = machine.json + model.glb loaded and valid
    await expect(page.locator('#error')).toBeHidden();
  } finally {
    rmSync(created(id), { recursive: true, force: true });
  }
});

test('dropping a file on the page opens the dialog with it selected', async ({ page }) => {
  await page.goto('/?machine=drain-pump');
  await expect(page.locator('#btn-generate')).toBeVisible();
  const drop = async (...names: string[]) => {
    const dataTransfer = await page.evaluateHandle((list) => {
      const dt = new DataTransfer();
      for (const n of list) dt.items.add(new File(['x'], n));
      return dt;
    }, names);
    await page.dispatchEvent('body', 'drop', { dataTransfer });
  };
  const dlg = page.locator('#gen-dlg');
  const selected = () => dlg.locator('input[type=file]').evaluate((i: HTMLInputElement) => [...i.files!].map((f) => f.name));

  await drop('archive.zip'); // nothing supported: ignored
  await expect(dlg).toBeHidden();

  await drop('Service Manual.PDF', 'archive.zip');
  await expect(dlg).toBeVisible();
  await expect(dlg.locator('input[name=id]')).toHaveValue('service-manual');
  expect(await selected()).toEqual(['Service Manual.PDF']);
  await expect(dlg.locator('.warn')).toContainText('archive.zip');

  await dlg.locator('input[name=variant]').fill('model X');
  await drop('other.md');
  await expect.poll(selected).toEqual(['other.md']);
  await expect(dlg.locator('input[name=variant]')).toHaveValue('model X'); // same form, not rebuilt
});

test('dragging a file over the page shows the drop overlay', async ({ page }, info) => {
  await page.goto('/?machine=drain-pump');
  await expect(page.locator('#btn-generate')).toBeVisible();
  const transfer = (kind: 'file' | 'text') => page.evaluateHandle((k) => {
    const dt = new DataTransfer();
    if (k === 'file') dt.items.add(new File(['x'], 'manual.pdf'));
    else dt.setData('text/plain', 'hello');
    return dt;
  }, kind);
  const [file, text] = [await transfer('file'), await transfer('text')];
  const overlay = page.locator('#gen-drop');

  await page.dispatchEvent('body', 'dragover', { dataTransfer: text });
  await expect(overlay).toBeHidden();

  await page.dispatchEvent('body', 'dragover', { dataTransfer: file });
  await expect(overlay).toContainText('Drop to generate a machine');
  await page.screenshot({ path: info.outputPath('drop-viewer.png') });
  await page.dispatchEvent('body', 'dragleave', { dataTransfer: file }); // no relatedTarget: left the window
  await expect(overlay).toBeHidden();

  await page.dispatchEvent('body', 'dragover', { dataTransfer: file });
  await page.dispatchEvent('body', 'drop', { dataTransfer: file });
  await expect(overlay).toBeHidden();
  await expect(page.locator('#gen-dlg input[name=id]')).toHaveValue('manual');

  await page.dispatchEvent('#gen-dlg', 'dragover', { dataTransfer: file });
  await expect(overlay).toBeVisible();
  await page.screenshot({ path: info.outputPath('drop-dialog.png') });
});

test('rejects bad input and can cancel a running job', async ({ page }, info) => {
  const id = `slow-${info.project.name}`;
  try {
    await page.goto('/?machine=drain-pump');
    await page.locator('#btn-generate').click();
    const dlg = page.locator('#gen-dlg');
    await dlg.locator('input[name=id]').fill('drain-pump'); // exists
    await dlg.locator('input[type=url]').fill('https://example.com/manual');
    await dlg.getByRole('button', { name: 'Generate' }).click();
    await expect(dlg.locator('.warn')).toContainText('already exists');

    await dlg.locator('input[name=id]').fill(id);
    await dlg.getByRole('button', { name: 'Generate' }).click();
    await expect(dlg.getByText('Working…')).toBeVisible();
    await expect(page.locator('#btn-generate')).toHaveClass(/busy/);
    await dlg.getByRole('button', { name: 'Cancel' }).click();
    await expect(dlg.getByText('CANCELLED')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('#btn-generate')).not.toHaveClass(/busy/);
  } finally {
    rmSync(created(id), { recursive: true, force: true });
  }
});

test('reload mid-run reattaches to the running job', async ({ page }, info) => {
  const id = `slow-reload-${info.project.name}`;
  try {
    await page.goto('/?machine=drain-pump');
    await page.locator('#btn-generate').click();
    const dlg = page.locator('#gen-dlg');
    await dlg.locator('input[name=id]').fill(id);
    await dlg.locator('input[type=url]').fill('https://example.com/manual');
    await dlg.getByRole('button', { name: 'Generate' }).click();
    await expect(dlg.locator('li', { hasText: 'Reading doc.pdf' })).toBeVisible();

    await page.reload();
    await expect(page.locator('#btn-generate')).toHaveClass(/busy/); // pulses, dialog not forced open
    await expect(dlg).toBeHidden();
    await page.locator('#btn-generate').click();
    await expect(dlg.getByText('Working…')).toBeVisible();
    await expect(dlg.locator('li', { hasText: 'Reading doc.pdf' })).toBeVisible(); // history replayed
    await dlg.getByRole('button', { name: 'Cancel' }).click();
    await expect(dlg.getByText('CANCELLED')).toBeVisible({ timeout: 15000 });
  } finally {
    rmSync(created(id), { recursive: true, force: true });
  }
});

test('reload after finish shows the result once, then the form', async ({ page }, info) => {
  const id = `e2e-gen-done-${info.project.name}`;
  try {
    await page.goto('/?machine=drain-pump');
    await page.locator('#btn-generate').click();
    const dlg = page.locator('#gen-dlg');
    await dlg.locator('input[name=id]').fill(id);
    await dlg.locator('input[type=url]').fill('https://example.com/manual');
    await dlg.getByRole('button', { name: 'Generate' }).click();
    await expect(dlg.getByText('OK: Machine generated and validated.')).toBeVisible({ timeout: 20000 });

    await page.reload();
    await expect(dlg).toBeVisible(); // opened on its own: the result was never acknowledged
    await expect(dlg.getByText('OK: Machine generated and validated.')).toBeVisible();
    await expect(dlg.getByRole('link', { name: 'Open machine' })).toBeVisible();
    await dlg.getByRole('button', { name: 'Close' }).click();

    await page.reload();
    await expect(dlg).toBeHidden();
    await page.locator('#btn-generate').click();
    await expect(dlg.locator('input[name=id]')).toBeVisible(); // acknowledged: plain form again
  } finally {
    rmSync(created(id), { recursive: true, force: true });
  }
});
