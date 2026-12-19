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

test('Kontrola and the preferences stay folded after a reload', async ({ page }) => {
  await page.goto(fileUrl);
  await page.getByRole('button', { name: 'Začít nový' }).click();
  await goToMonth(page, 'Leden 2027');
  const month = page.getByRole('tabpanel', { name: 'Měsíc', exact: true });
  const checks = month.getByRole('region', { name: 'Kontrola' });
  const preferences = month.getByRole('region', { name: 'Preference směn' });
  await expect(preferences.getByRole('listitem')).not.toHaveCount(0);
  await checks.getByRole('button', { name: 'Sbalit Kontrola' }).click();
  await preferences.getByRole('button', { name: 'Sbalit Preference směn' }).click();
  await expect(preferences.getByRole('listitem')).toHaveCount(0);
  await expect(checks.getByText(/^Musí: \d+ · Upozornění: \d+$/)).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: 'Začít nový' }).click();
  await showScreen(page, 'Měsíc');
  await goToMonth(page, 'Leden 2027');
  await expect(checks.getByRole('button', { name: 'Rozbalit Kontrola' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await expect(checks.getByText(/^Musí: \d+ · Upozornění: \d+$/)).toBeVisible();
  await expect(preferences.getByRole('button', { name: 'Rozbalit Preference směn' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await expect(preferences.getByRole('listitem')).toHaveCount(0);

  await preferences.getByRole('button', { name: 'Rozbalit Preference směn' }).click();
  await expect(preferences.getByRole('listitem')).not.toHaveCount(0);
});

test('the code of each count stands over its column, and fits it', async ({ page }) => {
  await page.goto(fileUrl);
  await page.getByRole('button', { name: 'Začít nový' }).click();
  await goToMonth(page, 'Leden 2027');
  const month = page.getByRole('tabpanel', { name: 'Měsíc', exact: true });
  const codes = month.getByTestId('counts-codes').locator('> span');
  const counts = month.getByTestId('totals-p1').locator('.month-totals-counts > span');
  await expect(codes).toHaveText(['R1', 'R2', 'O20', 'O', 'N', 'R12', 'N12']);
  for (let k = 0; k < 7; k++) {
    const code = (await codes.nth(k).boundingBox())!;
    const count = (await counts.nth(k).boundingBox())!;
    expect(Math.abs(code.x - count.x)).toBeLessThan(1);
    expect(Math.abs(code.width - count.width)).toBeLessThan(1);
    // The text fits its column: nothing spills over into the next one.
    const spill = await codes.nth(k).evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(spill).toBeLessThanOrEqual(0);
  }
});
