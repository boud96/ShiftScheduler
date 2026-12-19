import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { fileUrl, goToMonth } from './support';

// A day's header switches the day's type: by mouse, and by keyboard. The mark and the title tell a
// switched day, the menu's radios which type it has, and the menu sits beside the header, in the
// window.

async function open(page: Page) {
  await page.goto(fileUrl);
  await page.getByRole('button', { name: 'Začít nový' }).click();
  await goToMonth(page, 'Leden 2027');
  return page.getByRole('tabpanel', { name: 'Měsíc', exact: true });
}

test('a click on a Saturday switches it to a weekday, and the calendar takes it back', async ({
  page,
}) => {
  const month = await open(page);
  const head = month.getByTestId('day-2027-01-09');
  const column = month
    .locator('th.twelve')
    .filter({ has: page.getByTestId('day-2027-01-09') });
  await expect(head).toHaveAttribute('title', '9. 1.');
  await expect(column).toHaveCount(1);
  await head.click();
  const header = await head.boundingBox();
  const at = await page.getByRole('menu', { name: '9. 1.' }).boundingBox();
  expect(at!.y).toBeGreaterThanOrEqual(header!.y + header!.height);
  await expect(page.getByRole('menuitemradio', { checked: true })).toHaveText('Podle kalendáře');
  await page.getByRole('menuitemradio', { name: 'Všední den' }).click();
  await expect(head).toHaveAttribute('title', '9. 1. · typ dne změněn');
  await expect(head.getByRole('img', { name: 'typ dne změněn' })).toBeVisible();
  await expect(column).toHaveCount(0);

  await head.click();
  await expect(page.getByRole('menuitemradio', { checked: true })).toHaveText('Všední den');
  await page.getByRole('menuitemradio', { name: 'Podle kalendáře' }).click();
  await expect(head).toHaveAttribute('title', '9. 1.');
  await expect(head.getByRole('img')).toHaveCount(0);
  await expect(column).toHaveCount(1);
});

test('the keyboard opens the menu, moves in it, picks, and gives the focus back', async ({
  page,
}) => {
  const month = await open(page);
  const head = month.getByTestId('day-2027-01-04');
  await head.focus();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('menuitemradio', { name: 'Všední den' }),
  ).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(head).toBeFocused();

  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(head).toHaveAttribute('title', '4. 1. · typ dne změněn');
  await expect(head).toBeFocused();
  await expect(
    month
      .locator('th.twelve')
      .filter({ has: page.getByTestId('day-2027-01-04') }),
  ).toHaveCount(1);
});
