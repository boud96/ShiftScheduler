import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { fileUrl, showScreen } from './support';

// The arrows of a card on the Team screen move the person up or down the team. To do so React
// takes a card out of the page and puts it back where it goes. At the top or the bottom an arrow
// cannot move the card: a disabled button there would lose the focus, which the browser would
// leave on the page itself, so the arrow is only marked so (aria-disabled), keeps the focus, and a
// press of it does nothing. jsdom keeps the focus where it was in any case, so only a browser
// shows this.

/** The cards of the Team screen, in their order. */
const cards = (page: Page) =>
  page.getByRole('tabpanel', { name: 'Tým', exact: true }).getByRole('article');

/** An arrow of the card of `name`. */
const arrow = (page: Page, name: string, which: 'Posunout nahoru' | 'Posunout dolů') =>
  page
    .getByRole('tabpanel', { name: 'Tým', exact: true })
    .getByRole('article', { name, exact: true })
    .getByRole('button', { name: which, exact: true });

test('the arrow that moved a card keeps the focus, also at the top and the bottom', async ({
  page,
}) => {
  await page.goto(fileUrl);
  await page.getByRole('button', { name: 'Začít nový' }).click();
  await showScreen(page, 'Tým');

  // Down: the card moves below the next one, and its ↓ still has the focus.
  await arrow(page, 'Operátor 1', 'Posunout dolů').click();
  await expect(cards(page).nth(1)).toHaveAccessibleName('Operátor 1');
  await expect(arrow(page, 'Operátor 1', 'Posunout dolů')).toBeFocused();

  // Up to the top, where ↑ can no longer move it: ↑ keeps the focus, and Enter does nothing.
  await arrow(page, 'Operátor 1', 'Posunout nahoru').click();
  await expect(cards(page).nth(0)).toHaveAccessibleName('Operátor 1');
  await expect(arrow(page, 'Operátor 1', 'Posunout nahoru')).toBeDisabled();
  await expect(arrow(page, 'Operátor 1', 'Posunout nahoru')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(cards(page).nth(0)).toHaveAccessibleName('Operátor 1');
  await expect(arrow(page, 'Operátor 1', 'Posunout nahoru')).toBeFocused();

  // Down to the bottom, the same with ↓.
  await arrow(page, 'Operátor 7', 'Posunout dolů').click();
  await expect(cards(page).nth(7)).toHaveAccessibleName('Operátor 7');
  await expect(arrow(page, 'Operátor 7', 'Posunout dolů')).toBeDisabled();
  await expect(arrow(page, 'Operátor 7', 'Posunout dolů')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(cards(page).nth(7)).toHaveAccessibleName('Operátor 7');
});
