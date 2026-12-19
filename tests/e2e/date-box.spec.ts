import { test, expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { fileUrl, showScreen } from './support';

// A date box that holds only some parts of a date has no value in a browser: the value is the
// empty text, the same as that of an empty box, and only `validity.badInput` tells them apart.
// Chromium sends a change when the first part of a date is deleted, and none for the parts after
// it. A page that took the empty text for a cleared date would drop the last day of a person in the
// team when the year is deleted to type it again, and would miss a date that is cleared part by
// part. jsdom has no parts in a date box, so the unit tests can only stub this; these tests delete
// parts of the real box (DateField in src/ui/form.tsx).
//
// What is stored is seen on the Month screen: a person whose last day in the team lies in 2020 is
// in no month that the screen opens on, and is there again once that date is cleared.

/** The box of the first person's last day in the team, on the Team screen. */
const lastDayBox = (page: Page) =>
  page
    .getByRole('tabpanel', { name: 'Tým', exact: true })
    .getByRole('article', { name: 'Operátor 1', exact: true })
    .getByLabel('V týmu do', { exact: true });

/** The cells of the first person on the Month screen: none while they are not in the team. */
const firstPersonCells = (page: Page) =>
  page.getByRole('tabpanel', { name: 'Měsíc', exact: true }).locator('[data-testid^="cell-p1-"]');

/** What the box holds as far as the page can tell: its value, and whether it is a date in part. */
const state = (box: Locator) =>
  box.evaluate((input: HTMLInputElement) => ({
    value: input.value,
    inPart: input.validity.badInput,
  }));

/** A new plan whose first person left the team on 31 January 2020; the Team screen is shown. */
async function leftIn2020(page: Page) {
  await page.goto(fileUrl);
  await page.getByRole('button', { name: 'Začít nový' }).click();
  await showScreen(page, 'Tým');
  await lastDayBox(page).fill('2020-01-31');
  await showScreen(page, 'Měsíc');
  await expect(firstPersonCells(page)).toHaveCount(0);
  await showScreen(page, 'Tým');
}

test('a date left with a part deleted is kept, and the box shows it whole again', async ({
  page,
}) => {
  await leftIn2020(page);
  const box = lastDayBox(page);
  await box.focus();
  await page.keyboard.press('Backspace'); // the first part of the date
  expect(await state(box)).toEqual({ value: '', inPart: true });

  await box.blur();
  await expect(box).toHaveValue('2020-01-31');
  await showScreen(page, 'Měsíc');
  await expect(firstPersonCells(page)).toHaveCount(0);
});

test('a date emptied part by part is cleared when the box is left', async ({ page }) => {
  await leftIn2020(page);
  const box = lastDayBox(page);
  await box.focus();
  for (let part = 0; part < 3; part++) {
    if (part > 0) await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Backspace');
  }
  expect(await state(box)).toEqual({ value: '', inPart: false });

  await box.blur();
  await expect(box).toHaveValue('');
  await showScreen(page, 'Měsíc');
  await expect(firstPersonCells(page)).not.toHaveCount(0);
});
