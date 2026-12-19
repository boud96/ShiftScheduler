import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { fileUrl, goToMonth, showScreen } from './support';

// The names stick to the left of the grid and the totals to its right, over the cells that scroll
// under them. A cell that takes the focus, by Tab or by Shift+Tab, is scrolled into the space
// between them, so a keyboard user sees the cell that Enter opens (WCAG 2.2 SC 2.4.11). How far a
// browser scrolls a focused cell only a browser shows.

/**
 * How many pixels of the focused cell the names of its row cover at its left, and its totals at
 * its right, with the cell's test id. Zero or less is none.
 */
async function covered(page: Page): Promise<{ id: string; left: number; right: number }> {
  return page.evaluate(() => {
    const cell = document.activeElement as HTMLElement;
    const row = cell.closest('tr') as HTMLTableRowElement;
    const at = cell.getBoundingClientRect();
    const names = (row.querySelector('th.month-person') as HTMLElement).getBoundingClientRect();
    const totals = (row.querySelector('td.month-totals') as HTMLElement).getBoundingClientRect();
    return {
      id: cell.dataset.testid ?? '',
      left: names.right - at.left,
      right: at.right - totals.left,
    };
  });
}

/**
 * Puts the focus on the first cell of the first person's row, Tabs to its last cell, then
 * Shift+Tabs back to the first. Every cell on the way is seen whole, between the names and the
 * totals: a fraction of a pixel is the rounding of the layout. `days` is the number of the row's
 * cells: by default January's 31 and the 7 days of the tail before it.
 */
async function walkTheRow(page: Page, month: Locator, days = 38) {
  const cells = month.locator('[data-testid^="cell-p1-"]');
  await expect(cells).toHaveCount(days);
  const forth = Array.from({ length: days - 1 }, (_, k) => ['Tab', k + 1] as const);
  const back = Array.from({ length: days - 1 }, (_, k) => ['Shift+Tab', days - 2 - k] as const);
  await cells.first().focus();
  for (const [key, k] of [['', 0] as const, ...forth, ...back]) {
    if (key !== '') await page.keyboard.press(key);
    await expect(cells.nth(k)).toBeFocused();
    const { id, left, right } = await covered(page);
    expect(left, `${key || 'focus'} to ${id}: the names cover it`).toBeLessThanOrEqual(0.5);
    expect(right, `${key || 'focus'} to ${id}: the totals cover it`).toBeLessThanOrEqual(0.5);
  }
}

async function open(page: Page) {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(fileUrl);
  await page.getByRole('button', { name: 'Začít nový' }).click();
}

test('Tab and Shift+Tab along a row keep the focused cell in sight, the counts unfolded', async ({
  page,
}) => {
  await open(page);
  await goToMonth(page, 'Leden 2027');
  const month = page.getByRole('tabpanel', { name: 'Měsíc', exact: true });
  await expect(month.getByTestId('totals-p1').getByTitle('R1', { exact: true })).toBeVisible();
  await walkTheRow(page, month);
});

test('Tab and Shift+Tab along a row keep the focused cell in sight, the counts folded', async ({
  page,
}) => {
  await open(page);
  await goToMonth(page, 'Leden 2027');
  const month = page.getByRole('tabpanel', { name: 'Měsíc', exact: true });
  await month.getByRole('button', { name: 'Sbalit Počty směn' }).click();
  await expect(month.getByTestId('totals-p1').getByTitle('R1', { exact: true })).toHaveCount(0);
  await walkTheRow(page, month);
});

test('Tab and Shift+Tab along a row keep the focused cell in sight beside a long name', async ({
  page,
}) => {
  // The names column is as wide as its longest name: a padding of a fixed width would leave the
  // cells beside a long one under it.
  await open(page);
  const team = await showScreen(page, 'Tým');
  const name = 'Operátor 1 s opravdu dlouhým jménem';
  await team.getByRole('textbox', { name: 'Jméno' }).first().fill(name);
  const month = await showScreen(page, 'Měsíc');
  await goToMonth(page, 'Leden 2027');
  const names = await month.getByRole('rowheader', { name }).boundingBox();
  expect(names!.width).toBeGreaterThan(250);
  await walkTheRow(page, month);
});

test('Tab and Shift+Tab along a row keep the focused cell in sight in another month', async ({
  page,
}) => {
  // Another month puts other days in the grid's head: the widths are measured on its own days.
  await open(page);
  await goToMonth(page, 'Únor 2027');
  const month = page.getByRole('tabpanel', { name: 'Měsíc', exact: true });
  await walkTheRow(page, month, 35); // the 7 days of the tail, and the 28 of February
  await goToMonth(page, 'Leden 2027');
  await month.getByRole('button', { name: 'Sbalit Počty směn' }).click();
  await walkTheRow(page, month);
});
