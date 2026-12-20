// @vitest-environment jsdom
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { plan, renderMonth } from './testkit';

// The preferences panel under Kontrola: a table with a row for each person and a column for each
// weekday shift, the rating of a shift on the colour that the plan gives it (R52).

// A warning from React would end up in the output: the tests fail on it.
let errors: MockInstance;

beforeEach(() => {
  errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  const calls = [...errors.mock.calls];
  vi.restoreAllMocks();
  localStorage.clear();
  expect(calls).toEqual([]);
});

function twoPeople() {
  const data = plan(2);
  data.people[0].prefs = { ratings: { O: 5, R2: 4, N: 1 }, notes: 'Noci jen o víkendu' };
  data.people[1].prefs = { ...data.people[1].prefs, ratings: {} };
  return data;
}

const panel = () => screen.getByRole('region', { name: 'Preference směn' });
const table = () => within(panel()).getByRole('table', { name: 'Preference směn' });
/** The text of each cell of the table, a list for each row, the head's row first. */
const tableText = () =>
  within(table())
    .getAllByRole('row')
    .map((row) => Array.from(row.querySelectorAll('th, td'), (cell) => cell.textContent));

it('shows a row for each person of the month, in the team order, after Kontrola', () => {
  renderMonth(twoPeople());
  expect(tableText()).toEqual([
    ['', 'R1', 'R2', 'O20', 'O', 'N', 'Poznámka'],
    ['Operátor A', '—', '4', '—', '5', '1', 'Noci jen o víkendu'],
    ['Operátor B', '—', '—', '—', '—', '—', ''],
  ]);
  const kontrola = screen.getByRole('region', { name: 'Kontrola' });
  expect(kontrola.compareDocumentPosition(panel()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it('gives the rating of a shift the code of that shift, which the plan colours', () => {
  // The rules of the style sheet that colour a cell of the plan by its code colour these cells
  // too, in either theme: only a browser shows the colours (preferences.spec.ts).
  renderMonth(twoPeople());
  for (const row of within(table()).getAllByRole('row').slice(1)) {
    const codes = Array.from(row.querySelectorAll('td'), (cell) => cell.getAttribute('data-code'));
    expect(codes).toEqual(['R1', 'R2', 'O20', 'O', 'N', null]);
  }
});

it('says under the table what each number means, in the words of the survey', () => {
  renderMonth(twoPeople());
  const legend =
    '5 nejvíce preferuji · 4 spíše preferuji · 3 neutrální · ' +
    '2 spíše nepreferuji · 1 nejméně preferuji';
  expect(within(panel()).getByText(legend)).toBeInTheDocument();
});

it('folds away and stays folded for the next visit', async () => {
  const { unmount } = renderMonth(twoPeople());
  await userEvent.click(screen.getByRole('button', { name: 'Sbalit Preference směn' }));
  expect(within(panel()).queryByRole('table')).toBeNull();
  expect(localStorage.getItem('shift-scheduler/preferences')).toBe('folded');
  unmount();
  renderMonth(twoPeople());
  expect(screen.getByRole('button', { name: 'Rozbalit Preference směn' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  expect(within(panel()).queryByRole('table')).toBeNull();
});

it('names only elements that are there with aria-controls of a fold button', async () => {
  renderMonth(twoPeople());
  const buttons = ['Kontrola', 'Preference směn', 'Počty směn'];
  for (const name of buttons) {
    const fold = screen.getByRole('button', { name: `Sbalit ${name}` });
    const ids = (fold.getAttribute('aria-controls') ?? '').split(' ');
    expect(ids).not.toContain('');
    for (const id of ids) expect(document.getElementById(id), id).not.toBeNull();
  }
  for (const name of buttons) await userEvent.click(screen.getByRole('button', { name: `Sbalit ${name}` }));
  for (const name of buttons) {
    expect(screen.getByRole('button', { name: `Rozbalit ${name}` })).not.toHaveAttribute('aria-controls');
  }
});
