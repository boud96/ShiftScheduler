import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { fileUrl, goToMonth, showScreen } from './support';

// The names stick to the left of the grid and the totals to its right, over the cells that scroll
// under them. A cell that takes the focus, by Tab or by Shift+Tab, is scrolled into the space
// between them, so a keyboard user sees the cell that Enter opens (WCAG 2.2 SC 2.4.11). How far a
// browser scrolls a focused cell only a browser shows.
//
// The mouse reaches a cell, or a day of the head, wherever a part of it is in sight, also partly
// under a sticky column. A menu that the mouse opened gives the focus back to its cell or its day
// where it is: the grid stays where the click left it. One that a key opened gives it back as Tab
// would, in sight.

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

/** How far the grid's box is scrolled to the side: what changes when the grid jumps. */
function scrolled(page: Page): Promise<number> {
  return page.evaluate(
    () => (document.querySelector('.month-grid-scroll') as HTMLElement).scrollLeft,
  );
}

/**
 * Scrolls the grid so that the element with the test id `id`, a cell or a day of the head, lies
 * half under a sticky column, the names or the totals, and gives back the middle of its half in
 * sight: where the mouse clicks it. The columns stick, so only the element moves.
 */
async function halfUnder(
  page: Page,
  id: string,
  column: 'names' | 'totals',
): Promise<{ x: number; y: number }> {
  const spot = await page.evaluate(
    ([id, column]) => {
      const box = document.querySelector('.month-grid-scroll') as HTMLElement;
      const item = document.querySelector(`[data-testid="${id}"]`) as HTMLElement;
      // The sticky columns of a row of the body, which line up with those of the head.
      const first = document.querySelector('[data-testid^="cell-p1-"]') as HTMLElement;
      const row = first.closest('tr') as HTMLTableRowElement;
      const names = (row.querySelector('th.month-person') as HTMLElement).getBoundingClientRect();
      const totals = (row.querySelector('td.month-totals') as HTMLElement).getBoundingClientRect();
      const edge = column === 'names' ? names.right : totals.left;
      const at = item.getBoundingClientRect();
      box.scrollLeft += at.left + at.width / 2 - edge;
      const now = item.getBoundingClientRect();
      const from = Math.max(now.left, names.right);
      const to = Math.min(now.right, totals.left);
      const middle = { x: (from + to) / 2, y: (now.top + now.bottom) / 2 };
      return { ...middle, seen: to - from, width: now.width };
    },
    [id, column] as const,
  );
  expect(spot.seen, `${id}: a part of it is in sight`).toBeGreaterThan(5);
  expect(spot.width - spot.seen, `${id}: a part of it is under the ${column}`).toBeGreaterThan(5);
  return spot;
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
  // The preferences under the grid have a row header of their own for the person.
  const grid = month.locator('table.month-grid');
  const names = await grid.getByRole('rowheader', { name }).boundingBox();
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

test('a mouse pick in a cell partly under the totals leaves the grid where it was', async ({
  page,
}) => {
  await open(page);
  await goToMonth(page, 'Leden 2027');
  const cell = page.getByTestId('cell-p1-2027-01-20');
  const spot = await halfUnder(page, 'cell-p1-2027-01-20', 'totals');
  const before = await scrolled(page);
  await page.mouse.click(spot.x, spot.y);
  await page.getByRole('menuitem', { name: 'R1', exact: true }).click();
  await expect(cell).toHaveAttribute('data-code', 'R1');
  await expect(cell).toBeFocused();
  expect(await scrolled(page)).toBe(before);
});

test('a mouse pick in a cell partly under the names leaves the grid where it was', async ({
  page,
}) => {
  await open(page);
  await goToMonth(page, 'Leden 2027');
  const cell = page.getByTestId('cell-p1-2027-01-10');
  const spot = await halfUnder(page, 'cell-p1-2027-01-10', 'names');
  const before = await scrolled(page);
  await page.mouse.click(spot.x, spot.y);
  await page.getByRole('menuitem', { name: 'R1', exact: true }).click();
  await expect(cell).toHaveAttribute('data-code', 'R1');
  await expect(cell).toBeFocused();
  expect(await scrolled(page)).toBe(before);
});

test('a note saved from a cell partly under the totals leaves the grid where it was', async ({
  page,
}) => {
  await open(page);
  await goToMonth(page, 'Leden 2027');
  const cell = page.getByTestId('cell-p2-2027-01-20');
  const spot = await halfUnder(page, 'cell-p2-2027-01-20', 'totals');
  const before = await scrolled(page);
  await page.mouse.click(spot.x, spot.y);
  await page.getByRole('menuitem', { name: 'Poznámka…' }).click();
  await page.getByRole('textbox', { name: 'Poznámka' }).fill('Výměna');
  await page.getByRole('button', { name: 'Uložit poznámku' }).click();
  await expect(cell.getByRole('img', { name: 'poznámka' })).toBeVisible();
  await expect(cell).toBeFocused();
  expect(await scrolled(page)).toBe(before);
});

test('a mouse pick for a day partly under the totals leaves the grid where it was', async ({
  page,
}) => {
  await open(page);
  await goToMonth(page, 'Leden 2027');
  const day = page.getByTestId('day-2027-01-20');
  const spot = await halfUnder(page, 'day-2027-01-20', 'totals');
  const before = await scrolled(page);
  await page.mouse.click(spot.x, spot.y);
  await page.getByRole('menuitemradio', { name: '12h den' }).click();
  await expect(day).toHaveAttribute('title', '20. 1. · typ dne změněn');
  await expect(day).toBeFocused();
  expect(await scrolled(page)).toBe(before);
});

test('a keyboard pick brings its cell back in sight when the grid was scrolled off it', async ({
  page,
}) => {
  // The cell had the focus, then the grid was scrolled, by a wheel say, so that it is half under
  // the totals. The menu was opened by a key, so the focus it gives back scrolls the cell into
  // sight, as Tab does.
  await open(page);
  await goToMonth(page, 'Leden 2027');
  const cell = page.getByTestId('cell-p1-2027-01-20');
  await cell.focus();
  await halfUnder(page, 'cell-p1-2027-01-20', 'totals');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'R1', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(cell).toHaveAttribute('data-code', 'R1');
  await expect(cell).toBeFocused();
  const { left, right } = await covered(page);
  expect(left, 'the names cover it').toBeLessThanOrEqual(0.5);
  expect(right, 'the totals cover it').toBeLessThanOrEqual(0.5);
});
