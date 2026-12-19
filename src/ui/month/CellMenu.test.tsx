// @vitest-environment jsdom
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import {
  MONDAY,
  cell,
  menu,
  item,
  itemNames,
  plan,
  put,
  putNote,
  renderMonth,
  stored,
  storedNote,
} from './testkit';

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

const ALL = ['R1', 'R2', 'O20', 'O', 'N', 'R12', 'N12', 'Lékař…', 'NEM', 'x', 'OP', 'DOV', 'MD', 'Poznámka…', 'Vymazat'];

const radio = (name: string) => screen.getByRole('radio', { name });
const hours = () => screen.getByLabelText('Hodiny');

/** Opens the menu of a cell and chooses `Lékař…`. */
async function openDoctor(person: string, date: string) {
  await userEvent.click(cell(person, date));
  await userEvent.click(item('Lékař…'));
}

it('offers every code in the same order on a weekday and on a 12-hour day', async () => {
  renderMonth(plan(1));
  for (const date of [MONDAY, '2027-01-09']) {
    await userEvent.click(cell('A', date));
    expect(itemNames()).toEqual(ALL);
    expect(within(menu()).getAllByRole('separator')).toHaveLength(3);
    await userEvent.keyboard('{Escape}');
  }
});

it('stores whichever code is picked on whichever day', async () => {
  renderMonth(plan(1));
  for (const [date, code] of [
    [MONDAY, 'R12'],
    ['2027-01-09', 'R1'],
    ['2027-01-09', 'N'],
  ] as const) {
    await userEvent.click(cell('A', date));
    await userEvent.click(item(code));
    expect(stored(date, 'A')).toStrictEqual({ code });
  }
});

it('stores a whole-day Lékař with its hours in place of a shift, and shows them in the title', async () => {
  const data = plan(1);
  put(data, MONDAY, 'A', 'R1');
  renderMonth(data);
  await openDoctor('A', MONDAY);
  await userEvent.click(radio('Celý den'));
  expect(hours()).toHaveValue('7,5');
  await userEvent.clear(hours());
  await userEvent.type(hours(), '4');
  await userEvent.click(screen.getByRole('button', { name: 'Uložit lékaře' }));
  expect(stored(MONDAY, 'A')).toEqual({ code: 'L', hours: 4 });
  expect(cell('A', MONDAY)).toHaveAttribute('data-code', 'L');
  expect(cell('A', MONDAY)).toHaveTextContent(/^L$/);
  expect(cell('A', MONDAY)).toHaveAttribute('title', 'Operátor A · 4. 1. · lékař 4 h');
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('gives the title of an L with no hours of its own the default hours, with a comma', () => {
  const data = plan(1);
  put(data, MONDAY, 'A', 'L');
  renderMonth(data);
  expect(cell('A', MONDAY)).toHaveAttribute('title', 'Operátor A · 4. 1. · lékař 7,5 h');
});

it('shows the stored hours of an L in the form', async () => {
  const data = plan(1);
  (data.cells[MONDAY] ??= {}).A = { code: 'L', hours: 3.25 };
  renderMonth(data);
  await openDoctor('A', MONDAY);
  expect(radio('Celý den')).toBeChecked();
  expect(hours()).toHaveValue('3,25');
  expect(screen.getByRole('button', { name: 'Odebrat lékaře' })).toBeInTheDocument();
});

it.each(['12.5', '12,5', '0', '1,1', '1.1', '7,5,5', '7,', ''])('refuses the hours %s, says why, and stores nothing', async (text) => {
  renderMonth(plan(1));
  await openDoctor('A', MONDAY);
  await userEvent.clear(hours());
  if (text !== '') await userEvent.type(hours(), text);
  await userEvent.click(screen.getByRole('button', { name: 'Uložit lékaře' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Zadejte hodiny od 0,25 do 12 po 0,25.');
  expect(stored(MONDAY, 'A')).toBeUndefined();
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  await userEvent.type(hours(), '1'); // a change takes the message away
  expect(screen.queryByRole('alert')).toBeNull();
});

it.each([
  ['7,5', 7.5],
  ['7.5', 7.5],
  ['0,5', 0.5],
  ['1,0', 1],
  ['0,25', 0.25],
])('stores the hours %s as %s, whatever language the browser speaks', async (text, value) => {
  renderMonth(plan(1));
  await openDoctor('A', MONDAY);
  await userEvent.clear(hours());
  await userEvent.type(hours(), text);
  await userEvent.click(screen.getByRole('button', { name: 'Uložit lékaře' }));
  expect(stored(MONDAY, 'A')).toEqual({ code: 'L', hours: value });
});

it('has a text box for the hours that offers a decimal keypad', async () => {
  renderMonth(plan(1));
  await openDoctor('A', MONDAY);
  expect(hours()).toHaveAttribute('type', 'text');
  expect(hours()).toHaveAttribute('inputmode', 'decimal');
});

it('opens on Část směny for a cell with a shift, and on Celý den for one without', async () => {
  const data = plan(3);
  put(data, MONDAY, 'A', 'R1');
  putNote(data, MONDAY, 'C', 480, 720);
  renderMonth(data);
  await openDoctor('A', MONDAY);
  expect(radio('Část směny')).toBeChecked();
  expect(radio('Část směny')).toHaveFocus();
  expect(screen.getByLabelText('od')).toBeInTheDocument();
  expect(screen.queryByLabelText('Hodiny')).toBeNull();
  await userEvent.keyboard('{Escape}');

  await openDoctor('B', MONDAY);
  expect(radio('Celý den')).toBeChecked();
  expect(radio('Celý den')).toHaveFocus();
  expect(screen.queryByLabelText('od')).toBeNull();
  await userEvent.keyboard('{Escape}');

  await openDoctor('C', MONDAY); // a note and no shift: the note is a part of a shift
  expect(radio('Část směny')).toBeChecked();
  expect(screen.getByLabelText('od')).toHaveValue('08:00');
});

it('swaps the boxes with the radios', async () => {
  renderMonth(plan(1));
  await openDoctor('A', MONDAY);
  await userEvent.click(radio('Část směny'));
  expect(screen.getByLabelText('od')).toBeInTheDocument();
  expect(screen.queryByLabelText('Hodiny')).toBeNull();
  await userEvent.click(radio('Celý den'));
  expect(hours()).toBeInTheDocument();
  expect(screen.queryByLabelText('od')).toBeNull();
});

it('closes on Shift+Tab from the checked radio, and the cell has the focus', async () => {
  renderMonth(plan(1));
  await openDoctor('A', MONDAY);
  await userEvent.tab({ shift: true });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(cell('A', MONDAY)).toHaveFocus();
});

it('removes the part-of-a-shift note when a whole day is saved, and the L when a part is saved', async () => {
  const data = plan(1);
  putNote(data, MONDAY, 'A', 480, 720);
  renderMonth(data);
  await openDoctor('A', MONDAY);
  await userEvent.click(radio('Celý den'));
  await userEvent.click(screen.getByRole('button', { name: 'Uložit lékaře' }));
  expect(stored(MONDAY, 'A')).toEqual({ code: 'L', hours: 7.5 });
  expect(storedNote(MONDAY, 'A')).toBeUndefined();

  await openDoctor('A', MONDAY);
  await userEvent.click(radio('Část směny'));
  await userEvent.type(screen.getByLabelText('od'), '09:00');
  await userEvent.type(screen.getByLabelText('do'), '10:00');
  await userEvent.click(screen.getByRole('button', { name: 'Uložit lékaře' }));
  expect(stored(MONDAY, 'A')).toBeUndefined();
  expect(storedNote(MONDAY, 'A')).toEqual({ from: 540, to: 600 });
});

it('keeps the shift when a part is saved, and the note of the cell when a whole day is', async () => {
  const data = plan(1);
  (data.cells[MONDAY] ??= {}).A = { code: 'R1', note: 'x' };
  renderMonth(data);
  await openDoctor('A', MONDAY);
  await userEvent.type(screen.getByLabelText('od'), '09:00');
  await userEvent.type(screen.getByLabelText('do'), '10:00');
  await userEvent.click(screen.getByRole('button', { name: 'Uložit lékaře' }));
  expect(stored(MONDAY, 'A')).toEqual({ code: 'R1', note: 'x' });

  await openDoctor('A', MONDAY);
  await userEvent.click(radio('Celý den'));
  await userEvent.click(screen.getByRole('button', { name: 'Uložit lékaře' }));
  expect(stored(MONDAY, 'A')).toEqual({ code: 'L', hours: 7.5, note: 'x' });
});

it('removes with Odebrat lékaře whichever the day has, and never a shift', async () => {
  const data = plan(3);
  (data.cells[MONDAY] ??= {}).A = { code: 'L', hours: 4 };
  putNote(data, MONDAY, 'B', 480, 720);
  put(data, MONDAY, 'C', 'R1');
  putNote(data, MONDAY, 'C', 480, 720);
  renderMonth(data);
  await openDoctor('A', MONDAY);
  await userEvent.click(screen.getByRole('button', { name: 'Odebrat lékaře' }));
  expect(stored(MONDAY, 'A')).toBeUndefined();
  await openDoctor('B', MONDAY);
  await userEvent.click(screen.getByRole('button', { name: 'Odebrat lékaře' }));
  expect(storedNote(MONDAY, 'B')).toBeUndefined();
  await openDoctor('C', MONDAY);
  await userEvent.click(screen.getByRole('button', { name: 'Odebrat lékaře' }));
  expect(storedNote(MONDAY, 'C')).toBeUndefined();
  expect(stored(MONDAY, 'C')).toEqual({ code: 'R1' });
});

it('offers no removal for a cell with no doctor', async () => {
  const data = plan(1);
  put(data, MONDAY, 'A', 'R1');
  renderMonth(data);
  await openDoctor('A', MONDAY);
  expect(screen.queryByRole('button', { name: 'Odebrat lékaře' })).toBeNull();
});
