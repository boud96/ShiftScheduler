// What the specs of tests/e2e share. This file is no spec: its name does not end in `.spec.ts`, so
// Playwright does not run it.
import path from 'node:path';
import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

/** The built page, opened from disk. `npm run test:e2e` builds it first. */
export const fileUrl = 'file://' + path.resolve('dist/index.html');

/**
 * What the browser prints when the page's Content Security Policy stops something. csp.spec.ts
 * shows that this matches what Chromium prints, so a spec that finds no such message has not been
 * looking for the wrong text. A request that the policy blocks never reaches the network. Of a
 * blocked `fetch`, frame or request of a worker Playwright sees no request at all, and of a
 * blocked image, style sheet or script one that fails: the console message tells of every
 * attempt. Chromium reports only the page's own violations there. One inside the generator's
 * worker is blocked all the same, but not reported.
 */
export const POLICY_MESSAGE = /\bCSP\b|security[\s-]policy/i;

/** The names of the months as the heading of the Month screen spells them. */
const MONTH_NAMES = [
  'Leden',
  'Únor',
  'Březen',
  'Duben',
  'Květen',
  'Červen',
  'Červenec',
  'Srpen',
  'Září',
  'Říjen',
  'Listopad',
  'Prosinec',
];

/** A heading such as `Leden 2027` as a number of months, to tell which way to step. */
export function monthNumber(heading: string): number {
  const [name, year] = heading.trim().split(' ');
  const index = MONTH_NAMES.indexOf(name);
  if (index < 0 || !/^\d{4}$/.test(year)) {
    throw new Error(`Not the heading of a month: "${heading}"`);
  }
  return Number(year) * 12 + index;
}

/**
 * Records, from now on, each http(s) request of the page and each message of its console about
 * the Content Security Policy. Both lists are to stay empty: the page never reaches the network.
 */
export function recordLeaks(page: Page): { requests: string[]; policyMessages: string[] } {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (/^https?:/.test(request.url())) requests.push(request.url());
  });
  const policyMessages: string[] = [];
  page.on('console', (message) => {
    if (POLICY_MESSAGE.test(message.text())) policyMessages.push(message.text());
  });
  return { requests, policyMessages };
}

/**
 * Switches to a screen and waits for its panel, which it gives back: the panels of the other
 * screens are hidden.
 */
export async function showScreen(
  page: Page,
  screen: 'Měsíc' | 'Tým' | 'Pravidla',
): Promise<Locator> {
  await page.getByRole('tab', { name: screen, exact: true }).click();
  const panel = page.getByRole('tabpanel', { name: screen, exact: true });
  await expect(panel).toBeVisible();
  return panel;
}

/**
 * Steps the Month screen to the month whose heading is `target`, such as `Leden 2027`. The month
 * that the screen opens on depends on today's date, so it reads the heading and counts no clicks.
 */
export async function goToMonth(page: Page, target: string): Promise<void> {
  const month = page.getByRole('tabpanel', { name: 'Měsíc', exact: true });
  const heading = month.getByRole('heading', { level: 2 });
  let shown = (await heading.textContent()) ?? '';
  while (shown !== target) {
    const arrow = monthNumber(shown) < monthNumber(target) ? '▶' : '◀';
    await month.getByRole('button', { name: arrow, exact: true }).click();
    await expect(heading).not.toHaveText(shown);
    shown = (await heading.textContent()) ?? '';
  }
}

/** Gives a run of the generator `seconds` on the Rules screen, and checks that it was stored. */
export async function setTimeBudget(page: Page, seconds: number): Promise<void> {
  const rules = await showScreen(page, 'Pravidla');
  const budget = rules.getByLabel('Čas na generování (s)');
  await budget.fill(String(seconds));
  // A box that is left shows the number that is stored: it shows this one only if it was stored.
  await budget.blur();
  await expect(budget).toHaveValue(String(seconds));
}
