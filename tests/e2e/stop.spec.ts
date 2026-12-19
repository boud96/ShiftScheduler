import { test, expect } from '@playwright/test';
import { fileUrl, setTimeBudget, showScreen } from './support';

// Zastavit (Stop) through the real worker of the built file: the page tells the worker to stop,
// the worker hears it at its next report of progress, and the run ends like a finished one, with
// the best month so far. The unit tests stop a fake worker and the search in the page's thread.

test('Zastavit ends a run of 60 s within seconds, and the month it found is there', async ({
  page,
}) => {
  await page.goto(fileUrl);
  await page.getByRole('button', { name: 'Začít nový' }).click();
  // A run far longer than the wait for its end below, whatever the default time to generate.
  await setTimeBudget(page, 60);
  const month = await showScreen(page, 'Měsíc');

  await month.getByRole('button', { name: 'Vygenerovat', exact: true }).click();
  // Its first report of progress is in: the worker is searching.
  await expect(month.getByText(/^Generuji… [1-9]\d*\s%$/)).toBeVisible({ timeout: 15_000 });

  const stopped = Date.now();
  await month.getByRole('button', { name: 'Zastavit', exact: true }).click();
  await expect(month.getByText(/^Hotovo\./)).toBeVisible({ timeout: 15_000 });
  // The run would have gone on to its 60 s: it ended at the stop, after its last report.
  expect(Date.now() - stopped).toBeLessThan(5_000);
  // The month it had found so far is in the grid: its first draft covers days.
  await expect(month.locator('[data-testid^="coverage-"]', { hasText: '✓' }).first()).toBeVisible();
});
