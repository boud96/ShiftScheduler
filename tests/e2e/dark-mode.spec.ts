import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { lowContrast, luminance, paletteContrast, parseColour } from './contrast';
import { fileUrl, goToMonth, showScreen } from './support';

// Vzhled: the page follows the light or dark of the system, unless Světlý or Tmavý is chosen over
// it. src/ui/styles.test.ts guards the palettes in the style sheet; these specs show them at work
// in a browser, and measure what the dark palette does to every text the screens show.

const vzhled = (page: Page) => page.getByRole('combobox', { name: 'Vzhled' });

/** How light the page is behind its content: WCAG's relative luminance, 0 black to 1 white. */
async function pageLightness(page: Page): Promise<number> {
  const value = await page.evaluate(
    () => getComputedStyle(document.documentElement).backgroundColor,
  );
  const [r, g, b, a] = parseColour(value);
  if (a !== 1) throw new Error(`The page has no background of its own: "${value}"`);
  return luminance([r, g, b]);
}

const DARK = 0.05;
const LIGHT = 0.8;

test.describe('with the system set to dark', () => {
  test.use({ colorScheme: 'dark' });

  test('the page is dark while nothing is chosen, and Světlý makes it light', async ({ page }) => {
    await page.goto(fileUrl);
    await expect(vzhled(page)).toHaveValue('system');
    expect(await pageLightness(page)).toBeLessThan(DARK);
    // The browser draws its own parts dark too: check boxes, the list of a select, scroll bars.
    expect(await page.evaluate(() => getComputedStyle(document.body).colorScheme)).toBe('dark');

    await vzhled(page).selectOption({ label: 'Světlý' });
    expect(await pageLightness(page)).toBeGreaterThan(LIGHT);
    await vzhled(page).selectOption({ label: 'Podle systému' });
    expect(await pageLightness(page)).toBeLessThan(DARK);
  });

  test('prints light all the same, as paper needs', async ({ page }) => {
    // A browser prints without the backgrounds by default: the light text of the dark palette
    // would go on white paper.
    await page.goto(fileUrl);
    await page.emulateMedia({ media: 'print' });
    expect(await pageLightness(page)).toBeGreaterThan(LIGHT);
    await vzhled(page).selectOption({ label: 'Tmavý' });
    expect(await pageLightness(page)).toBeGreaterThan(LIGHT);
    await page.emulateMedia({ media: 'screen' });
    expect(await pageLightness(page)).toBeLessThan(DARK);
  });

  test('every text on every screen reads at WCAG AA', async ({ page }) => {
    const found: string[] = [];
    const check = async (where: string) => {
      // The pointer out of the way: a cell under it is lightened by --hover-filter, which the
      // measure does not follow.
      await page.mouse.move(0, 0);
      const { low, measured } = await lowContrast(page);
      expect(measured, `the texts measured on ${where}`).toBeGreaterThan(0);
      for (const text of low) {
        found.push(`${where}: ${text.where} ${text.ratio} (needs ${text.needed})`);
      }
    };

    await page.goto(fileUrl);
    await expect(page.getByRole('button', { name: 'Začít nový' })).toBeVisible();
    await check('start screen');

    await page.getByRole('button', { name: 'Začít nový' }).click();
    const month = page.getByRole('tabpanel', { name: 'Měsíc', exact: true });
    const cell = (person: string, date: string) => month.getByTestId(`cell-${person}-${date}`);
    const put = async (person: string, date: string, item: string) => {
      await cell(person, date).click();
      await page.getByRole('menuitem', { name: item, exact: true }).click();
    };

    // The last days of December, which January shows faded as its tail.
    await goToMonth(page, 'Prosinec 2026');
    await put('p1', '2026-12-30', 'R1');
    await put('p2', '2026-12-31', 'O');

    // January: Monday the 4th covered by five people, every other code nearby, a doctor's note,
    // and someone who joins the team on the 11th, so that the days before are greyed.
    await goToMonth(page, 'Leden 2027');
    for (const [person, code] of [['p1', 'R1'], ['p2', 'R2'], ['p3', 'O20'], ['p4', 'O'], ['p5', 'N']]) {
      await put(person, '2027-01-04', code);
    }
    for (const [person, code] of [['p6', 'DOV'], ['p7', 'MD'], ['p8', 'OP'], ['p1', 'NEM'], ['p2', 'x']]) {
      await put(person, '2027-01-05', code);
    }
    await put('p6', '2027-01-02', 'R12');
    await put('p7', '2027-01-02', 'N12');
    // Operátor 3 on the 6th gets all four markers: a shift with a P after it, home office, a note
    // and a part of Lékař.
    await put('p3', '2027-01-06', 'R1');
    await cell('p3', '2027-01-06').click();
    await page.getByRole('menuitem', { name: 'Přesčas…', exact: true }).click();
    await page.getByLabel('od', { exact: true }).fill('14:00');
    await page.getByLabel('do', { exact: true }).fill('16:00');
    await page.getByRole('button', { name: 'Uložit přesčas' }).click();
    await put('p3', '2027-01-06', 'Home office…');
    await page.getByRole('button', { name: 'Celá směna' }).click();
    await put('p3', '2027-01-06', 'Poznámka…');
    await page.getByRole('textbox', { name: 'Poznámka' }).fill('Výměna s Operátorem 4');
    await page.getByRole('button', { name: 'Uložit poznámku' }).click();
    await cell('p3', '2027-01-06').click();
    await page.getByRole('menuitem', { name: 'Lékař…' }).click();
    await page.getByRole('radio', { name: 'Část směny' }).check();
    await page.getByLabel('od', { exact: true }).fill('08:00');
    await page.getByLabel('do', { exact: true }).fill('12:00');
    await page.getByRole('button', { name: 'Uložit lékaře' }).click();
    // A whole day of Lékař for Operátor 2 (6 January): the code L, in the absence green.
    await cell('p2', '2027-01-06').click();
    await page.getByRole('menuitem', { name: 'Lékař…' }).click();
    await page.getByRole('radio', { name: 'Celý den' }).check();
    await page.getByRole('button', { name: 'Uložit lékaře' }).click();
    await expect(cell('p2', '2027-01-06')).toHaveAttribute('data-code', 'L');
    await showScreen(page, 'Tým');
    await page
      .getByRole('article', { name: 'Operátor 8', exact: true })
      .getByLabel('V týmu od')
      .fill('2027-01-11');
    await showScreen(page, 'Měsíc');
    await put('p8', '2027-01-07', 'x');
    await expect(month.getByTestId('coverage-2027-01-04')).toHaveText('✓');
    // The focus on the cell with the four markers shows its note in its window.
    await cell('p3', '2027-01-06').focus();
    await expect(page.getByRole('tooltip')).toBeVisible();
    await check('Měsíc');

    const checks = month.getByRole('region', { name: 'Kontrola', exact: true });
    await checks.locator('.month-check[data-severity="must"]').first().click();
    await check('Měsíc, a must selected in Kontrola');

    await cell('p4', '2027-01-07').click();
    await expect(page.getByRole('menu')).toBeVisible();
    await check('the menu of a cell');
    await page.keyboard.press('Escape');

    await cell('p5', '2027-01-07').click();
    await page.getByRole('menuitem', { name: 'Lékař…' }).click();
    await page.getByRole('radio', { name: 'Část směny' }).check();
    await page.getByRole('button', { name: 'Uložit lékaře' }).click(); // with no times
    await expect(page.getByRole('alert')).toHaveText('Vyplňte čas od i čas do.');
    await check('the doctor’s form, with what is missing');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();

    await month.getByRole('button', { name: 'Kopírovat řádek Operátor 1' }).click();
    await expect(month.locator('.month-note > span')).toBeVisible();
    await check('the note after a copy');

    await month.getByRole('button', { name: 'Vložit z Excelu', exact: true }).click();
    const paste = page.getByRole('dialog', { name: 'Vložit z Excelu' });
    await paste.getByRole('textbox').fill('Operátor 1\tR1\tfoo');
    await expect(paste.getByText('Ignorováno: 1', { exact: false })).toBeVisible();
    await check('the paste dialog, with a value left out');
    await paste.getByRole('button', { name: 'Zrušit' }).click();

    await showScreen(page, 'Tým');
    await check('Tým');
    await showScreen(page, 'Pravidla');
    await check('Pravidla');

    // The plan has changes that are in no file, so opening another one asks first.
    await page.getByRole('button', { name: 'Otevřít soubor' }).click();
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await check('the question before another file');
    await page.getByRole('button', { name: 'Zrušit' }).click();

    // What the walk above does not bring about: a saved file and a closed month, a failed open or
    // save, the note after a copy that worked, a pointer over a primary button.
    for (const [text, background] of [
      ['--ok-text', '--ok-bg'],
      ['--danger-text', '--danger-bg'],
      ['--inverse', '--text'],
      ['--on-accent', '--accent-strong'],
    ]) {
      const contrast = await paletteContrast(page, text, background);
      if (!(contrast >= 4.5)) {
        found.push(`palette: ${text} on ${background} ${contrast.toFixed(2)}`);
      }
    }

    expect(found).toEqual([]);
  });
});

test.describe('with the system set to light', () => {
  test.use({ colorScheme: 'light' });

  test('the page is light while nothing is chosen, and Tmavý makes it dark', async ({ page }) => {
    await page.goto(fileUrl);
    expect(await pageLightness(page)).toBeGreaterThan(LIGHT);
    await vzhled(page).selectOption({ label: 'Tmavý' });
    expect(await pageLightness(page)).toBeLessThan(DARK);
    expect(await page.evaluate(() => getComputedStyle(document.body).colorScheme)).toBe('dark');
  });

  test('keeps Tmavý for the next visit, and is dark before its own script runs', async ({ page }) => {
    // The moment the page is read and before its script runs: the theme must be set by then, or
    // the first paint would be light.
    await page.addInitScript(() => {
      document.addEventListener('readystatechange', () => {
        if (document.readyState === 'interactive') {
          document.documentElement.dataset.themeBeforeScript =
            document.documentElement.getAttribute('data-theme') ?? 'none';
        }
      });
    });
    await page.goto(fileUrl);
    await vzhled(page).selectOption({ label: 'Tmavý' });
    await page.reload();

    await expect(page.locator('html')).toHaveAttribute('data-theme-before-script', 'dark');
    await expect(vzhled(page)).toHaveValue('dark');
    expect(await pageLightness(page)).toBeLessThan(DARK);
  });

  test('switches all the same when the browser refuses to keep the choice', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    // As a browser does that blocks the data of sites: the storage itself cannot be reached.
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('The operation is insecure.', 'SecurityError');
        },
      });
    });
    await page.goto(fileUrl);
    await vzhled(page).selectOption({ label: 'Tmavý' });
    expect(await pageLightness(page)).toBeLessThan(DARK);
    await page.getByRole('button', { name: 'Začít nový' }).click();
    await expect(page.getByRole('tabpanel', { name: 'Měsíc', exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  });
});
