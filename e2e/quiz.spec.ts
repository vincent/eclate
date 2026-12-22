import { test, expect } from '@playwright/test';

test('quiz session: no leaks, feedback, persistence', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/?machine=drain-pump&debug');
  await page.waitForFunction(() => (window as any).__partlab);
  await page.evaluate(() => localStorage.clear());

  await page.locator('#btn-quiz').click();
  await expect(page.locator('#panel')).toBeHidden();
  await page.getByTestId('start').click();

  const names: string[] = await page.evaluate(() => (window as any).__partlab.machine.parts.map((p: any) => p.name));
  for (let i = 0; i < 10; i++) {
    await expect(page.getByTestId('prompt')).toBeVisible();
    // the info panel must be empty during the quiz (no part name/summary leak)
    expect(await page.locator('#panel').innerText()).toBe('');
    const correct = await page.evaluate(() => {
      const quiz = (window as any).__partlab.quiz;
      const q = quiz.state.questions[quiz.state.index];
      return { id: q.answer, kind: q.kind, wrongId: q.options.find((o: string) => o !== q.answer) };
    });
    // miss the last question only: the session seed varies per run, and a later correct answer
    // on the same part would take it out of the weak parts offered for review
    const miss = i === 9;
    const target = miss ? correct.wrongId : correct.id;
    await page.locator(`[data-testid=option][data-part="${target}"]`).click();
    await expect(page.getByTestId('feedback')).toContainText(miss ? 'Not quite' : 'Correct');
    await page.keyboard.press('Enter');
  }
  await expect(page.getByText('Session complete')).toBeVisible();
  await expect(page.getByText('9/10 correct')).toBeVisible();
  expect(names.length).toBeGreaterThan(0);

  // progress persists across reload
  const stored = await page.evaluate(() => localStorage.getItem('partlab:v1:progress:drain-pump'));
  expect(stored).toContain('"wrong":1');
  await page.reload();
  await page.waitForFunction(() => (window as any).__partlab);
  await page.locator('#btn-quiz').click();
  await expect(page.getByTestId('review')).toBeVisible();

  expect(errors).toEqual([]);
});

test('quiz keyboard: number keys answer, Esc skips', async ({ page }) => {
  await page.goto('/?machine=drain-pump&debug');
  await page.waitForFunction(() => (window as any).__partlab);
  await page.evaluate(() => localStorage.clear());
  await page.locator('#btn-quiz').click();
  await page.getByTestId('start').click();
  await page.keyboard.press('1');
  await expect(page.getByTestId('feedback')).not.toBeEmpty();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('feedback')).toContainText('Skipped');
});
