import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { buildMonthGrid } from '../../domain/context';
import { newAppData } from '../../domain/defaults';
import { evaluateMonth } from '../../domain/rules/evaluate';
import type { AppData, CodeName, ISODate, MonthKey, PersonId } from '../../domain/types';
import { memoryStorage } from '../../storage/adapter';
import { syntheticTeam } from '../../test/team';
import { inProcessRunner } from '../../worker/runner';
import { AppProvider, useApp } from '../store';
import { MonthScreen } from './MonthScreen';

// The helpers that the tests of the month screen share: the plan to start from, the screen
// rendered on it, and what a test reads of it and does to it.

/** The latest value of `useApp()`: a test reads what the screen stored through it. */
export let app: ReturnType<typeof useApp>;

export function Probe() {
  app = useApp();
  return null;
}

/** The plan with the first `count` made-up operators, A to H, and no cells. */
export function plan(count = 8): AppData {
  return { ...newAppData(), people: syntheticTeam().slice(0, count) };
}

/**
 * A plan in which nothing is wrong and nothing is wished for, until a test makes it so: no one is
 * below FPD, no shift is required (nor any weekend shift). The warnings cannot be switched off: a
 * plan with shifts holds overtime (W1) against its FPD of 0.
 */
export function calm(count = 8): AppData {
  const data = plan(count);
  const { settings } = data;
  settings.fpdHoursPerWeekday = 0;
  settings.minWeekendShifts = 0;
  for (const range of Object.values(settings.coverage)) {
    range.min = 0;
    range.max = null;
  }
  return data;
}

/**
 * Sets each person's FPD of `month` to the hours the cells give them, with `hoursAdjust`, so that
 * the plan holds no overtime (W1) and no shortfall (M6). It is for a test about another rule: the
 * overtime lines cannot be switched off any more, and in `calm()` (FPD 0) every shift is overtime.
 * Call it once the cells are stored, before the screen is rendered.
 */
export function settleHours(data: AppData, month: MonthKey = '2027-01'): AppData {
  const { ctx, rows, personIds } = buildMonthGrid(data, month);
  const { persons } = evaluateMonth(ctx, rows);
  const hoursAdjust: Record<PersonId, number> = {};
  personIds.forEach((id, i) => {
    const adjusted = ctx.people[i].fpd - (data.months[month]?.hoursAdjust?.[id] ?? 0);
    hoursAdjust[id] = persons[i].hours - adjusted;
  });
  data.months[month] = { ...(data.months[month] ?? { status: 'draft' }), hoursAdjust };
  return data;
}

/** Stores `code` for `person` on `date`. */
export function put(data: AppData, date: ISODate, person: PersonId, code: CodeName) {
  (data.cells[date] ??= {})[person] = { code };
}

/** Stores a doctor's note for `person` on `date`, in minutes from midnight. */
export function putNote(data: AppData, date: ISODate, person: PersonId, from: number, to: number) {
  (data.doctor[date] ??= {})[person] = { from, to };
}

export function renderMonth(data: AppData = plan(), month: MonthKey = '2027-01') {
  return render(
    <AppProvider storage={memoryStorage(data)} runner={inProcessRunner}>
      <MonthScreen initialMonth={month} />
      <Probe />
    </AppProvider>,
  );
}

export const MONDAY = '2027-01-04';

export const cell = (person: PersonId, date: ISODate) => screen.getByTestId(`cell-${person}-${date}`);
/**
 * The queries of the grid alone. The screen has a second table, the preferences (R52), with a row
 * header for each person and a column header for each weekday shift.
 */
export const grid = () =>
  within(document.querySelector('table.month-grid') as HTMLElement);
export const stored = (date: ISODate, person: PersonId) => (app.data as AppData).cells[date]?.[person];
export const storedNote = (date: ISODate, person: PersonId) =>
  (app.data as AppData).doctor[date]?.[person];
export const menu = () => screen.getByRole('menu');
export const item = (name: string) => screen.getByRole('menuitem', { name });
export const itemNames = () => within(menu()).getAllByRole('menuitem').map((i) => i.textContent);
export const heading = () => screen.getByRole('heading', { level: 2 }).textContent;
export const checks = () => within(screen.getByRole('region', { name: 'Kontrola' }));
/** The buttons of the lines of the checks list, in order: not the button that folds the panel. */
export const lineButtons = () =>
  checks()
    .queryAllByRole('button')
    .filter((line) => line.hasAttribute('data-severity'));
/** The text of each line of the checks list, in order. */
export const lines = () => lineButtons().map((line) => line.textContent);
/** The radio of the form of Lékař that picks a part of a shift. */
export const partRadio = () => screen.getByRole('radio', { name: 'Část směny' });
export const next = () => userEvent.click(screen.getByText('▶'));
export const previous = () => userEvent.click(screen.getByText('◀'));

/** Opens the menu of a cell and picks an item. */
export async function choose(person: PersonId, date: ISODate, name: string) {
  await userEvent.click(cell(person, date));
  await userEvent.click(item(name));
}
