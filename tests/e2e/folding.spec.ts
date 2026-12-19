import { test, expect } from '@playwright/test';
import { fileUrl, goToMonth, showScreen } from './support';

// A fold of the Month screen is the one thing, with the theme, that the page keeps in the browser.

test('the counts stay folded after a reload', async ({ page }) => {
  await page.goto(fileUrl);
  await page.getByRole('button', { name: 'Začít nový' }).click();
  await goToMonth(page, 'Leden 2027');
  const month = page.getByRole('tabpanel', { name: 'Měsíc', exact: true });
  const counts = month.getByTestId('totals-p1').getByTitle('R1', { exact: true });
  await expect(counts).toBeVisible();
  await month.getByRole('button', { name: 'Sbalit Počty směn' }).click();
  await expect(counts).toHaveCount(0);

  await page.reload();
  await page.getByRole('button', { name: 'Začít nový' }).click();
  await showScreen(page, 'Měsíc');
  await goToMonth(page, 'Leden 2027');
  await expect(month.getByRole('button', { name: 'Rozbalit Počty směn' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await expect(month.getByTestId('totals-p1').getByTitle('R1', { exact: true })).toHaveCount(0);

  await month.getByRole('button', { name: 'Rozbalit Počty směn' }).click();
  await expect(month.getByTestId('totals-p1').getByTitle('R1', { exact: true })).toBeVisible();
});
