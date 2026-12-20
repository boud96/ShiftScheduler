import { test, expect } from '@playwright/test';
import { fileUrl, goToMonth, showScreen } from './support';

// A number box reads what is typed by the browser's own language, and an English one takes no
// comma: `35,5` became 35 there, without a word. A box for a number with a decimal part is a text
// box that takes a comma or a point in any language (notes R39), as a Czech user types on an
// English work laptop.

test.use({ locale: 'en-US' });

test('Týdenní odpočinek (h) takes 35,5 in an English browser, and the checks use it', async ({
  page,
}) => {
  await page.goto(fileUrl);
  await page.getByRole('button', { name: 'Začít nový' }).click();
  expect(await page.evaluate(() => navigator.language)).toBe('en-US');

  const rules = await showScreen(page, 'Pravidla');
  const box = rules.getByLabel('Týdenní odpočinek (h)');
  await box.clear();
  await box.pressSequentially('35,5');
  await box.press('Tab');
  await expect(box).toHaveValue('35,5');

  // Nine R1 in a row leave no 7 days with more than 16 h of rest in one piece: M11 names the least
  // it asks for, which is what was stored.
  const month = await showScreen(page, 'Měsíc');
  await goToMonth(page, 'Leden 2027');
  for (let day = 1; day <= 9; day++) {
    const cell = month.getByTestId(`cell-p1-2027-01-0${day}`);
    await cell.click();
    await page.getByRole('menuitem', { name: 'R1', exact: true }).click();
    await expect(cell).toHaveAttribute('data-code', 'R1');
  }
  const checks = month.getByRole('region', { name: 'Kontrola' });
  await expect(checks.getByText(/jen 16 h volna v kuse za 7 dní \(min\. 35,5 h\)/)).toBeVisible();
});
