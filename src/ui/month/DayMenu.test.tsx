// @vitest-environment jsdom
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import type { AppData } from '../../domain/types';
import { app, calm, lines, menu, put, renderMonth } from './testkit';

// A warning from React, or an error from jsdom, would end up in the output: the tests fail on it.
let errors: MockInstance;

beforeEach(() => {
  errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  const calls = [...errors.mock.calls];
  vi.restoreAllMocks();
  expect(calls).toEqual([]);
});

const SATURDAY = '2027-01-09';
const MONDAY = '2027-01-04';
const head = (date: string) => screen.getByTestId(`day-${date}`);
const overrides = () => (app.data as AppData).settings.dayTypeOverrides;

/** The data of the plan in which every day needs one R1. */
function needsR1() {
  const data = calm();
  data.settings.coverage.R1 = { min: 1, max: 1 };
  return data;
}

it('switches a Saturday to a weekday, and M1 then asks for the weekday shifts', async () => {
  renderMonth(needsR1());
  expect(lines()).not.toContain('9. 1.: chybí R1');
  await userEvent.click(head(SATURDAY));
  await userEvent.click(screen.getByRole('menuitemradio', { name: 'Všední den' }));
  expect(overrides()).toEqual({ [SATURDAY]: 'weekday' });
  expect(lines()).toContain('9. 1.: chybí R1');
  expect(head(SATURDAY)).toHaveAttribute('title', '9. 1. · typ dne změněn');
  expect(
    within(head(SATURDAY)).getByRole('img', { name: 'typ dne změněn' }),
  ).toBeInTheDocument();
  expect(screen.queryByRole('menu')).toBeNull();
});

it('offers the three choices, and switches a weekday to a 12-hour day', async () => {
  renderMonth(needsR1());
  await userEvent.click(head(MONDAY));
  expect(
    within(menu())
      .getAllByRole('menuitemradio')
      .map((i) => i.textContent),
  ).toEqual(['Všední den', '12h den', 'Podle kalendáře']);
  await userEvent.click(screen.getByRole('menuitemradio', { name: '12h den' }));
  expect(overrides()).toEqual({ [MONDAY]: 'twelve' });
  expect(head(MONDAY)).toHaveAttribute('title', '4. 1. · typ dne změněn');
});

it('goes back by the calendar, and stores no override equal to it', async () => {
  const data = needsR1();
  data.settings.dayTypeOverrides = {
    [SATURDAY]: 'weekday',
    [MONDAY]: 'twelve',
  };
  renderMonth(data);
  expect(
    within(head(SATURDAY)).getByRole('img', { name: 'typ dne změněn' }),
  ).toBeInTheDocument();
  await userEvent.click(head(SATURDAY));
  await userEvent.click(
    screen.getByRole('menuitemradio', { name: 'Podle kalendáře' }),
  );
  expect(overrides()).toEqual({ [MONDAY]: 'twelve' });
  expect(head(SATURDAY)).toHaveAttribute('title', '9. 1.');
  expect(within(head(SATURDAY)).queryByRole('img')).toBeNull();
  // Všední den on a Monday is the calendar's too: nothing is stored for it.
  await userEvent.click(head(MONDAY));
  await userEvent.click(screen.getByRole('menuitemradio', { name: 'Všední den' }));
  expect(overrides()).toEqual({});
  // 12h den on a Saturday is what the calendar says: nothing is stored for it.
  await userEvent.click(head(SATURDAY));
  await userEvent.click(screen.getByRole('menuitemradio', { name: '12h den' }));
  expect(overrides()).toEqual({});
});

it('goes by the calendar on a public holiday that falls on a weekday', async () => {
  renderMonth(calm(), '2027-07');
  await userEvent.click(head('2027-07-05'));
  await userEvent.click(screen.getByRole('menuitemradio', { name: 'Všední den' }));
  expect(overrides()).toEqual({ '2027-07-05': 'weekday' });
  await userEvent.click(head('2027-07-05'));
  await userEvent.click(screen.getByRole('menuitemradio', { name: '12h den' }));
  expect(overrides()).toEqual({});
});

it('changes neither the FPD nor the weekend minimum', async () => {
  const data = calm();
  data.settings.fpdHoursPerWeekday = 7.5;
  data.settings.minWeekendShifts = 2;
  put(data, MONDAY, 'A', 'R1');
  put(data, SATURDAY, 'A', 'R12');
  renderMonth(data);
  const totals = () => screen.getByTestId('totals-A').textContent;
  const before = { totals: totals(), lines: lines() };
  expect(before.lines.join('|')).toContain('víkendových směn');
  await userEvent.click(head(SATURDAY));
  await userEvent.click(screen.getByRole('menuitemradio', { name: 'Všední den' }));
  expect(overrides()).toEqual({ [SATURDAY]: 'weekday' });
  expect(totals()).toBe(before.totals);
  expect(lines().filter((l) => l?.includes('víkendových'))).toEqual(
    before.lines.filter((l) => l?.includes('víkendových')),
  );
});

it('takes the keys of a menu, and gives the focus back to the header', async () => {
  renderMonth(needsR1());
  head(MONDAY).focus();
  await userEvent.keyboard('{Enter}');
  expect(screen.getByRole('menuitemradio', { name: 'Všední den' })).toHaveFocus();
  await userEvent.keyboard('{ArrowDown}{ArrowDown}');
  expect(
    screen.getByRole('menuitemradio', { name: 'Podle kalendáře' }),
  ).toHaveFocus();
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('menu')).toBeNull();
  expect(head(MONDAY)).toHaveFocus();
  await userEvent.keyboard('{Enter}{ArrowDown}{Enter}');
  expect(overrides()).toEqual({ [MONDAY]: 'twelve' });
  expect(head(MONDAY)).toHaveFocus();
});

it('has no header button for a day of the tail', () => {
  renderMonth(needsR1());
  expect(screen.queryByTestId('day-2026-12-28')).toBeNull();
});

// A screen reader hears which type the day has: the three items are radios, and the current one is
// checked. That is `Podle kalendáře` for a day with no stored type, and else the stored type.
describe("the day menu's radios", () => {
  const checkedItem = () => within(menu()).getByRole('menuitemradio', { checked: true });
  const radios = () =>
    within(menu())
      .getAllByRole('menuitemradio')
      .map((radio) => [radio.textContent, radio.getAttribute('aria-checked')]);

  it('check Podle kalendáře on a day with no stored type, and else the stored type', async () => {
    const data = needsR1();
    data.settings.dayTypeOverrides = { [SATURDAY]: 'weekday', [MONDAY]: 'twelve' };
    renderMonth(data);
    await userEvent.click(head('2027-01-05'));
    expect(radios()).toEqual([
      ['Všední den', 'false'],
      ['12h den', 'false'],
      ['Podle kalendáře', 'true'],
    ]);
    await userEvent.keyboard('{Escape}');
    await userEvent.click(head(SATURDAY));
    expect(radios()).toEqual([
      ['Všední den', 'true'],
      ['12h den', 'false'],
      ['Podle kalendáře', 'false'],
    ]);
    await userEvent.keyboard('{Escape}');
    await userEvent.click(head(MONDAY));
    expect(radios()).toEqual([
      ['Všední den', 'false'],
      ['12h den', 'true'],
      ['Podle kalendáře', 'false'],
    ]);
  });

  it('follow a switch of the type', async () => {
    renderMonth(needsR1());
    await userEvent.click(head(SATURDAY));
    expect(checkedItem()).toHaveTextContent('Podle kalendáře');
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Všední den' }));
    await userEvent.click(head(SATURDAY));
    expect(checkedItem()).toHaveTextContent('Všední den');
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Podle kalendáře' }));
    await userEvent.click(head(SATURDAY));
    expect(checkedItem()).toHaveTextContent('Podle kalendáře');
  });

  it('check the stored type even where a file stores the type the calendar gives', async () => {
    // The app stores no such type (R32), but a file may hold one.
    const data = needsR1();
    data.settings.dayTypeOverrides = { [SATURDAY]: 'twelve' };
    renderMonth(data);
    await userEvent.click(head(SATURDAY));
    expect(checkedItem()).toHaveTextContent('12h den');
  });

  it("leave the header's name as it was", async () => {
    const data = needsR1();
    data.settings.dayTypeOverrides = { [SATURDAY]: 'weekday' };
    renderMonth(data);
    // The weekday, the day, and the name of the mark of a switch. A browser puts a space before the
    // mark's name, and jsdom does not.
    expect(head(SATURDAY)).toHaveAccessibleName(/^so 9 ?typ dne změněn$/);
    expect(head(MONDAY)).toHaveAccessibleName('po 4');
  });
});
