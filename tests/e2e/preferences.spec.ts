import { test, expect } from '@playwright/test';
import type { Locator } from '@playwright/test';
import { fileUrl, goToMonth } from './support';

// The preferences under the plan are a table: a row for each person and a column for each weekday
// shift. A rating is on the colour that its shift has in the plan, in the light theme and in the
// dark, and only a browser computes a colour from the style sheet (R52).

const SHIFTS = ['R1', 'R2', 'O20', 'O', 'N'];

const background = (element: Locator) =>
  element.evaluate((cell) => getComputedStyle(cell).backgroundColor);

test('a rating is on the colour of its shift in the plan, light and dark', async ({ page }) => {
  await page.goto(fileUrl);
  await page.getByRole('button', { name: 'Začít nový' }).click();
  await goToMonth(page, 'Leden 2027');
  const month = page.getByRole('tabpanel', { name: 'Měsíc', exact: true });
  // Monday the 4th: a person on each weekday shift, so that the plan shows each colour.
  const inPlan = (k: number) => month.getByTestId(`cell-p${k + 1}-2027-01-04`);
  for (const [k, code] of SHIFTS.entries()) {
    await inPlan(k).click();
    await page.getByRole('menuitem', { name: code, exact: true }).click();
    await expect(inPlan(k)).toHaveAttribute('data-code', code);
  }
  const table = month.getByRole('table', { name: 'Preference směn' });
  await expect(table).toBeVisible();
  const ratings = table.getByRole('row').nth(1).getByRole('cell');

  const colours: Record<string, string[]> = {};
  for (const theme of ['Světlý', 'Tmavý']) {
    await page.getByRole('combobox', { name: 'Vzhled' }).selectOption({ label: theme });
    colours[theme] = [];
    for (const [k, code] of SHIFTS.entries()) {
      const colour = await background(inPlan(k));
      expect(await background(ratings.nth(k)), `${code}, ${theme}`).toBe(colour);
      colours[theme].push(colour);
    }
  }
  // Each theme has its own palette, and none of its colours is the page showing through.
  expect(colours['Tmavý']).not.toEqual(colours['Světlý']);
  expect([...colours['Světlý'], ...colours['Tmavý']]).not.toContain('rgba(0, 0, 0, 0)');
});
