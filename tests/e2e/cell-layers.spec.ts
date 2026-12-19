import { test, expect } from '@playwright/test';
import { fileUrl, goToMonth } from './support';

// P, HO and a note set from the menu of a cell, shown (the markers, the title, the note's window
// on pointing and on Tab to the cell) and removed, in a real browser.

test('P, HO and a note are set, shown and removed', async ({ page }) => {
  await page.goto(fileUrl);
  await page.getByRole('button', { name: 'Začít nový' }).click();
  await goToMonth(page, 'Leden 2027');
  const month = page.getByRole('tabpanel', { name: 'Měsíc', exact: true });
  const cell = month.getByTestId('cell-p1-2027-01-04');
  const other = month.getByTestId('cell-p1-2027-01-05');
  const open = async (item: string) => {
    await cell.click();
    await page.getByRole('menuitem', { name: item, exact: true }).click();
  };

  await cell.click();
  await page.getByRole('menuitem', { name: 'R1', exact: true }).click();

  await open('Přesčas…');
  await page.getByLabel('od', { exact: true }).fill('14:00');
  await page.getByLabel('do', { exact: true }).fill('16:00');
  await page.getByRole('button', { name: 'Uložit přesčas' }).click();
  await expect(cell.getByRole('img', { name: 'přesčas' })).toHaveText('P');

  await open('Home office…');
  await page.getByRole('button', { name: '2. polovina' }).click();
  await expect(cell.getByRole('img', { name: 'home office' })).toHaveText('HO');

  await open('Poznámka…');
  await page.getByRole('textbox', { name: 'Poznámka' }).fill('Výměna s B');
  await page.getByRole('button', { name: 'Uložit poznámku' }).click();
  await expect(cell.getByRole('img', { name: 'poznámka' })).toHaveText('!');
  await expect(cell).toHaveAttribute(
    'title',
    'Operátor 1 · 4. 1. · přesčas 14:00–16:00 · home office, 2. polovina',
  );

  // The note's window shows on pointing, goes with the pointer, and shows on Tab to the cell.
  const window = page.getByRole('tooltip');
  await other.focus();
  await expect(window).toBeHidden();
  await cell.hover();
  await expect(window).toHaveText('Výměna s B');
  await page.mouse.move(0, 0);
  await expect(window).toBeHidden();
  await other.focus();
  await page.keyboard.press('Shift+Tab');
  await expect(cell).toBeFocused();
  await expect(window).toHaveText('Výměna s B');

  await open('Přesčas…');
  await page.getByRole('button', { name: 'Odebrat přesčas' }).click();
  await open('Home office…');
  await page.getByRole('button', { name: 'Odebrat home office' }).click();
  await open('Poznámka…');
  await page.getByRole('button', { name: 'Odebrat poznámku' }).click();
  await expect(cell.getByRole('img')).toHaveCount(0);
  await expect(cell).toHaveAttribute('title', 'Operátor 1 · 4. 1.');
});

test('the home-office form opens beside its cell, not at the top of the screen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(fileUrl);
  await page.getByRole('button', { name: 'Začít nový' }).click();
  await goToMonth(page, 'Leden 2027');
  const month = page.getByRole('tabpanel', { name: 'Měsíc', exact: true });
  // The last person's row: the list does not fit under it, and a form that took its place would
  // end up far above the cell.
  const cell = month.getByTestId('cell-p8-2027-01-04');
  await cell.click();
  await page.getByRole('menuitem', { name: 'R1', exact: true }).click();
  await cell.click();
  await page.getByRole('menuitem', { name: 'Home office…' }).click();
  const form = page.getByRole('dialog');
  await expect(form).toBeVisible();
  const at = (await cell.boundingBox())!;
  const box = (await form.boundingBox())!;
  const gap = Math.min(Math.abs(box.y - (at.y + at.height)), Math.abs(box.y + box.height - at.y));
  expect(gap).toBeLessThan(12);
});

test("the note's window goes when the grid is scrolled from under it", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(fileUrl);
  await page.getByRole('button', { name: 'Začít nový' }).click();
  await goToMonth(page, 'Leden 2027');
  const month = page.getByRole('tabpanel', { name: 'Měsíc', exact: true });
  const cell = month.getByTestId('cell-p1-2027-01-20');
  await cell.click();
  await page.getByRole('menuitem', { name: 'Poznámka…' }).click();
  await page.getByRole('textbox', { name: 'Poznámka' }).fill('Výměna s B');
  await page.getByRole('button', { name: 'Uložit poznámku' }).click();
  // The menu gave the focus back to the cell, so the window shows under it.
  await expect(cell).toBeFocused();
  await expect(page.getByRole('tooltip')).toHaveText('Výměna s B');
  await month.locator('.month-grid-scroll').evaluate((box) => {
    box.scrollLeft += 150;
  });
  await expect(page.getByRole('tooltip')).toBeHidden();
});

test("a Tab that scrolls the grid to a note's cell still shows its window, under the cell", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(fileUrl);
  await page.getByRole('button', { name: 'Začít nový' }).click();
  await goToMonth(page, 'Leden 2027');
  const month = page.getByRole('tabpanel', { name: 'Měsíc', exact: true });
  const scroller = month.locator('.month-grid-scroll');
  const cell = month.getByTestId('cell-p1-2027-01-31');
  const before = month.getByTestId('cell-p1-2027-01-30');
  await cell.click();
  await page.getByRole('menuitem', { name: 'Poznámka…' }).click();
  await page.getByRole('textbox', { name: 'Poznámka' }).fill('Výměna s B');
  await page.getByRole('button', { name: 'Uložit poznámku' }).click();
  // Back to the left, with the focus on the day before: the Tab has to scroll to reach the cell.
  await before.focus();
  await scroller.evaluate((box) => {
    box.scrollLeft = 0;
  });
  await page.waitForTimeout(100);
  const from = await scroller.evaluate((box) => box.scrollLeft);
  await page.keyboard.press('Tab');
  await expect(cell).toBeFocused();
  expect(await scroller.evaluate((box) => box.scrollLeft)).toBeGreaterThan(from);
  await page.waitForTimeout(200); // a browser reports the scroll a frame late
  const tip = page.getByRole('tooltip');
  await expect(tip).toHaveText('Výměna s B');
  const at = (await cell.boundingBox())!;
  const box = (await tip.boundingBox())!;
  expect(Math.abs(box.x - at.x)).toBeLessThan(2);
  expect(Math.abs(box.y - (at.y + at.height))).toBeLessThan(6);
});

test("the note's window opens above its cell when it does not fit under it", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(fileUrl);
  await page.getByRole('button', { name: 'Začít nový' }).click();
  await goToMonth(page, 'Leden 2027');
  const month = page.getByRole('tabpanel', { name: 'Měsíc', exact: true });
  // The last person's row, and a note of the most characters there are.
  const cell = month.getByTestId('cell-p8-2027-01-20');
  const text = 'Výměna směny s B: dopoledne v kanceláři, odpoledne doma. '.repeat(4).slice(0, 200);
  expect(text).toHaveLength(200);
  await cell.click();
  await page.getByRole('menuitem', { name: 'Poznámka…' }).click();
  await page.getByRole('textbox', { name: 'Poznámka' }).fill(text);
  await page.getByRole('button', { name: 'Uložit poznámku' }).click();

  // A short window, as a laptop at 150 % leaves: the row is just above its bottom, with the page
  // scrolled to its top.
  await page.evaluate(() => window.scrollTo(0, 0));
  const row = (await cell.boundingBox())!;
  const height = Math.ceil(row.y + row.height + 60);
  await page.setViewportSize({ width: 1280, height });
  await page.mouse.move(0, 0);
  await cell.hover();
  const tip = page.getByRole('tooltip');
  await expect(tip).toHaveText(text);
  const at = (await cell.boundingBox())!;
  const box = (await tip.boundingBox())!;
  expect(at.y + at.height + box.height).toBeGreaterThan(height); // there is no room under the cell
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(height);
  expect(Math.abs(box.y + box.height - at.y)).toBeLessThan(6); // just above the cell
  expect(Math.abs(box.x - at.x)).toBeLessThan(2);
});
