// @vitest-environment jsdom
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { preferenceLine } from './PreferencesPanel';
import { plan, renderMonth } from './testkit';

// The preferences panel: one line per person under Kontrola, the shifts from the best liked down.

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

it.each([
  [{ O: 5, R2: 4, R1: 3, O20: 2, N: 1 } as const, 'Operátor A: O 5 · R2 4 · R1 3 · O20 2 · N 1'],
  [{ N: 5 } as const, 'Operátor A: N 5 · R1 · R2 · O20 · O'],
  [{ R2: 3, R1: 3 } as const, 'Operátor A: R1 3 · R2 3 · O20 · O · N'],
])('lists the shifts from the best liked down, the unrated last: %j', (ratings, line) => {
  expect(preferenceLine('Operátor A', ratings)).toBe(line);
});

function twoPeople() {
  const data = plan(2);
  data.people[0].prefs = { ...data.people[0].prefs, ratings: { O: 5, R2: 4 } };
  data.people[1].prefs = { ...data.people[1].prefs, ratings: {} };
  return data;
}

const panel = () => screen.getByRole('region', { name: 'Preference směn' });
const panelLines = () =>
  within(panel())
    .getAllByRole('listitem')
    .map((line) => line.textContent);

it('shows a line for each person of the month, in the team order, after Kontrola', () => {
  renderMonth(twoPeople());
  expect(panelLines()).toEqual([
    'Operátor A: O 5 · R2 4 · R1 · O20 · N',
    'Operátor B: R1 · R2 · O20 · O · N',
  ]);
  const kontrola = screen.getByRole('region', { name: 'Kontrola' });
  expect(kontrola.compareDocumentPosition(panel()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it('folds away and stays folded for the next visit', async () => {
  const { unmount } = renderMonth(twoPeople());
  await userEvent.click(screen.getByRole('button', { name: 'Sbalit Preference směn' }));
  expect(within(panel()).queryAllByRole('listitem')).toEqual([]);
  expect(localStorage.getItem('shift-scheduler/preferences')).toBe('folded');
  unmount();
  renderMonth(twoPeople());
  expect(screen.getByRole('button', { name: 'Rozbalit Preference směn' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  expect(within(panel()).queryAllByRole('listitem')).toEqual([]);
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
