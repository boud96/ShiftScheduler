import { test, expect } from '@playwright/test';
import { fileUrl, goToMonth, recordLeaks, setTimeBudget, showScreen } from './support';

const TARGET = 'Leden 2027';

test('plans January 2027 from the built file: all days covered, no must broken, nothing leaves', async ({
  page,
}) => {
  // The run takes the 5 s set below; the wait for its end is allowed 30 s.
  test.setTimeout(60_000);

  const { requests, policyMessages } = recordLeaks(page);

  await page.goto(fileUrl);
  await page.getByRole('button', { name: 'Začít nový' }).click();

  // Pravidla: the run is given 5 s. Měsíc: January 2027.
  await setTimeBudget(page, 5);
  const month = await showScreen(page, 'Měsíc');
  await goToMonth(page, TARGET);

  await month.getByRole('button', { name: 'Vygenerovat', exact: true }).click();
  await expect(month.getByText(/^Hotovo\./)).toBeVisible({ timeout: 30_000 });

  // Every day of the month is covered: the coverage row reads ✓ on all 31.
  await expect(month.locator('[data-testid^="coverage-2027-01-"]')).toHaveText(
    Array<string>(31).fill('✓'),
  );
  // And Kontrola finds no must broken.
  const checks = month.getByRole('region', { name: 'Kontrola', exact: true });
  await expect(checks.getByText(/^Musí: \d+ · Přání: \d+$/)).toHaveText(/^Musí: 0 /);

  expect(requests).toEqual([]);
  expect(policyMessages).toEqual([]);
});
