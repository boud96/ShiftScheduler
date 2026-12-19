import { test, expect } from '@playwright/test';
import { fileUrl, goToMonth } from './support';

// The menu of a cell offers every code on every day, and Lékař for a whole day or a part of a
// shift. The pick of each code is shown as the code of the cell, which the style sheet colours.

const CODES = ['R1', 'R2', 'O20', 'O', 'N', 'R12', 'N12', 'NEM', 'x', 'OP', 'DOV', 'MD'];

test('every code can be picked on a weekday and on a Saturday', async ({ page }) => {
  await page.goto(fileUrl);
  await page.getByRole('button', { name: 'Začít nový' }).click();
  await goToMonth(page, 'Leden 2027');
  const month = page.getByRole('tabpanel', { name: 'Měsíc', exact: true });
  const cell = (date: string) => month.getByTestId(`cell-p1-${date}`);

  for (const date of ['2027-01-04', '2027-01-09']) {
    for (const code of CODES) {
      await cell(date).click();
      await page.getByRole('menuitem', { name: code, exact: true }).click();
      await expect(cell(date)).toHaveAttribute('data-code', code);
    }
  }
});

test('NEM and OP are painted in colours of their own, not the green of the absences', async ({
  page,
}) => {
  await page.goto(fileUrl);
  await page.getByRole('button', { name: 'Začít nový' }).click();
  await goToMonth(page, 'Leden 2027');
  const month = page.getByRole('tabpanel', { name: 'Měsíc', exact: true });
  const colour = async (code: string, date: string) => {
    const cell = month.getByTestId(`cell-p1-${date}`);
    await cell.click();
    await page.getByRole('menuitem', { name: code, exact: true }).click();
    return cell.evaluate((el) => getComputedStyle(el).backgroundColor);
  };
  const dov = await colour('DOV', '2027-01-04');
  const nem = await colour('NEM', '2027-01-05');
  const op = await colour('OP', '2027-01-06');
  expect(new Set([dov, nem, op]).size).toBe(3);
});

test('Lékař for a whole day makes the code L with its hours, and for a part a small L', async ({
  page,
}) => {
  await page.goto(fileUrl);
  await page.getByRole('button', { name: 'Začít nový' }).click();
  await goToMonth(page, 'Leden 2027');
  const month = page.getByRole('tabpanel', { name: 'Měsíc', exact: true });
  const cell = (date: string) => month.getByTestId(`cell-p1-${date}`);

  await cell('2027-01-04').click();
  await page.getByRole('menuitem', { name: 'Lékař…' }).click();
  await page.getByRole('radio', { name: 'Celý den' }).check();
  await page.getByLabel('Hodiny').fill('4,5');
  await page.getByRole('button', { name: 'Uložit lékaře' }).click();
  await expect(cell('2027-01-04')).toHaveAttribute('data-code', 'L');
  await expect(cell('2027-01-04')).toHaveAttribute('title', /lékař 4,5 h$/);

  await cell('2027-01-05').click();
  await page.getByRole('menuitem', { name: 'R1', exact: true }).click();
  await cell('2027-01-05').click();
  await page.getByRole('menuitem', { name: 'Lékař…' }).click();
  await expect(page.getByRole('radio', { name: 'Část směny' })).toBeChecked(); // it has a shift
  await page.getByLabel('od', { exact: true }).fill('08:00');
  await page.getByLabel('do', { exact: true }).fill('12:00');
  await page.getByRole('button', { name: 'Uložit lékaře' }).click();
  await expect(cell('2027-01-05')).toHaveAttribute('data-code', 'R1');
  await expect(cell('2027-01-05')).toHaveText('R1L');
  await expect(cell('2027-01-05')).toHaveAttribute('title', /lékař 8:00–12:00$/);
});
