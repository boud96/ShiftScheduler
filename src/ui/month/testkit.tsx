import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { newAppData } from '../../domain/defaults';
import type { AppData, CodeName, ISODate, MonthKey, PersonId, WishId } from '../../domain/types';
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
 * below FPD, no shift is required (nor any weekend shift), and every wish is switched off.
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
  for (const id of Object.keys(settings.wishLevels) as WishId[]) settings.wishLevels[id] = 0;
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
