// @vitest-environment jsdom
import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { MONDAY, cell, choose, item, itemNames, plan, put, renderMonth, stored } from './testkit';

// P, HO and a note of a cell: the menu's third group, the forms, and the markers in the grid.

let errors: MockInstance;

beforeEach(() => {
  errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  const calls = [...errors.mock.calls];
  vi.restoreAllMocks();
  expect(calls).toEqual([]);
});

const BASE = ['R1', 'R2', 'O20', 'O', 'N', 'R12', 'N12', 'Lékař…', 'NEM', 'x', 'OP', 'DOV', 'MD'];

/** A plan of one person with `code` on Monday. */
function withCode(code: 'R1' | 'O' | 'DOV', count = 1) {
  const data = plan(count);
  put(data, MONDAY, 'A', code);
  return data;
}

const button = (name: string) => screen.getByRole('button', { name });

/** Types a time into a box, the way the doctor's form tests do. */
async function typeTime(label: string, time: string) {
  const box = screen.getByLabelText(label, { exact: true });
  await userEvent.clear(box);
  if (time !== '') await userEvent.type(box, time);
}

it('offers Přesčas… and Home office… on a shift only, and Poznámka… on any cell', async () => {
  const data = withCode('R1', 3);
  put(data, MONDAY, 'B', 'DOV');
  renderMonth(data);
  await userEvent.click(cell('A', MONDAY));
  expect(itemNames()).toEqual([...BASE, 'Přesčas…', 'Home office…', 'Poznámka…', 'Vymazat']);
  expect(within(screen.getByRole('menu')).getAllByRole('separator')).toHaveLength(3);
  await userEvent.keyboard('{Escape}');
  for (const person of ['B', 'C']) {
    await userEvent.click(cell(person, MONDAY));
    expect(itemNames()).toEqual([...BASE, 'Poznámka…', 'Vymazat']);
    expect(within(screen.getByRole('menu')).getAllByRole('separator')).toHaveLength(3);
    await userEvent.keyboard('{Escape}');
  }
});

it('stores a P after the shift, and shows it', async () => {
  renderMonth(withCode('R1'));
  await choose('A', MONDAY, 'Přesčas…');
  await typeTime('od', '14:00');
  await typeTime('do', '16:00');
  await userEvent.click(button('Uložit přesčas'));
  expect(stored(MONDAY, 'A')).toEqual({ code: 'R1', overtime: { from: 840, to: 960 } });
  expect(cell('A', MONDAY)).toHaveAttribute('title', 'Operátor A · 4. 1. · přesčas 14:00–16:00');
  expect(within(cell('A', MONDAY)).getByRole('img', { name: 'přesčas' })).toHaveTextContent('P');
});

it('refuses a P that overlaps the shift, or is off the quarter hours', async () => {
  renderMonth(withCode('R1'));
  await choose('A', MONDAY, 'Přesčas…');
  await typeTime('od', '13:00');
  await typeTime('do', '15:00');
  await userEvent.click(button('Uložit přesčas'));
  expect(screen.getByRole('alert')).toHaveTextContent('Přesčas se nesmí krýt se směnou.');
  await typeTime('od', '14:10');
  await typeTime('do', '16:00');
  await userEvent.click(button('Uložit přesčas'));
  expect(screen.getByRole('alert')).toHaveTextContent('Zadejte čas po 15 minutách.');
  await typeTime('od', '');
  await userEvent.click(button('Uložit přesčas'));
  expect(screen.getByRole('alert')).toHaveTextContent('Vyplňte čas od i čas do.');
  expect(stored(MONDAY, 'A')).toEqual({ code: 'R1' });
});

it('reads do 00:00 as midnight, and shows it so', async () => {
  renderMonth(withCode('O'));
  await choose('A', MONDAY, 'Přesčas…');
  await typeTime('od', '22:00');
  await typeTime('do', '00:00');
  await userEvent.click(button('Uložit přesčas'));
  expect(stored(MONDAY, 'A')).toEqual({ code: 'O', overtime: { from: 1320, to: 1440 } });
  expect(cell('A', MONDAY)).toHaveAttribute('title', 'Operátor A · 4. 1. · přesčas 22:00–24:00');
  await userEvent.click(cell('A', MONDAY));
  await userEvent.click(item('Přesčas…'));
  expect(screen.getByLabelText('do', { exact: true })).toHaveValue('00:00');
});

it('removes a P with Odebrat přesčas, offered only when there is one', async () => {
  const data = withCode('R1');
  data.cells[MONDAY].A.overtime = { from: 840, to: 960 };
  renderMonth(data);
  await choose('A', MONDAY, 'Přesčas…');
  expect(screen.getByLabelText('od', { exact: true })).toHaveValue('14:00');
  await userEvent.click(button('Odebrat přesčas'));
  expect(stored(MONDAY, 'A')).toEqual({ code: 'R1' });
  await choose('A', MONDAY, 'Přesčas…');
  expect(screen.queryByRole('button', { name: 'Odebrat přesčas' })).toBeNull();
});

it('sets, shows and removes home office', async () => {
  renderMonth(withCode('R1'));
  await choose('A', MONDAY, 'Home office…');
  expect(screen.queryByRole('button', { name: 'Odebrat home office' })).toBeNull();
  await userEvent.click(button('1. polovina'));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(stored(MONDAY, 'A')).toEqual({ code: 'R1', homeOffice: 'first' });
  expect(cell('A', MONDAY)).toHaveAttribute('title', 'Operátor A · 4. 1. · home office, 1. polovina');
  expect(within(cell('A', MONDAY)).getByRole('img', { name: 'home office' })).toHaveTextContent('HO');

  await choose('A', MONDAY, 'Home office…');
  expect(button('1. polovina')).toHaveAttribute('aria-pressed', 'true');
  expect(button('Celá směna')).toHaveAttribute('aria-pressed', 'false');
  await userEvent.click(button('2. polovina'));
  expect(stored(MONDAY, 'A')).toEqual({ code: 'R1', homeOffice: 'second' });
  expect(cell('A', MONDAY)).toHaveAttribute('title', 'Operátor A · 4. 1. · home office, 2. polovina');
  await choose('A', MONDAY, 'Home office…');
  await userEvent.click(button('Celá směna'));
  expect(cell('A', MONDAY)).toHaveAttribute('title', 'Operátor A · 4. 1. · home office, celá směna');

  await choose('A', MONDAY, 'Home office…');
  await userEvent.click(button('Odebrat home office'));
  expect(stored(MONDAY, 'A')).toEqual({ code: 'R1' });
  expect(within(cell('A', MONDAY)).queryByRole('img', { name: 'home office' })).toBeNull();
});

it('keeps a note on an empty cell, shows it on pointing and on focus, and keeps it through Vymazat', async () => {
  renderMonth(plan(1));
  await choose('A', MONDAY, 'Poznámka…');
  await userEvent.type(screen.getByRole('textbox', { name: 'Poznámka' }), 'Výměna s B');
  await userEvent.click(button('Uložit poznámku'));
  expect(stored(MONDAY, 'A')).toEqual({ note: 'Výměna s B' });
  // The note is the description, and the title with the person and the day is still told.
  expect(cell('A', MONDAY)).toHaveAccessibleDescription('Operátor A · 4. 1. Výměna s B');
  expect(within(cell('A', MONDAY)).getByRole('img', { name: 'poznámka' })).toHaveTextContent('!');
  // The menu gave the focus back to the cell, so its note shows; the focus leaving hides it.
  expect(screen.getByRole('tooltip')).toHaveTextContent('Výměna s B');
  await userEvent.unhover(cell('A', MONDAY));
  await userEvent.tab();
  expect(screen.queryByRole('tooltip')).toBeNull();

  await userEvent.hover(cell('A', MONDAY));
  expect(screen.getByRole('tooltip')).toHaveTextContent('Výměna s B');
  await userEvent.unhover(cell('A', MONDAY));
  expect(screen.queryByRole('tooltip')).toBeNull();

  await userEvent.tab({ shift: true });
  expect(cell('A', MONDAY)).toHaveFocus();
  expect(screen.getByRole('tooltip')).toHaveTextContent('Výměna s B');

  // Never while the menu is open.
  await userEvent.click(cell('A', MONDAY));
  expect(screen.queryByRole('tooltip')).toBeNull();
  await userEvent.click(item('Vymazat'));
  expect(stored(MONDAY, 'A')).toEqual({ note: 'Výměna s B' });
});

it('removes the note with a blank text, or with Odebrat poznámku', async () => {
  const data = plan(1);
  (data.cells[MONDAY] ??= {}).A = { code: 'R1', note: 'x' };
  renderMonth(data);
  await choose('A', MONDAY, 'Poznámka…');
  const box = screen.getByRole('textbox', { name: 'Poznámka' });
  expect(box).toHaveValue('x');
  expect(box).toHaveAttribute('maxlength', '200');
  await userEvent.clear(box);
  await userEvent.click(button('Uložit poznámku'));
  expect(stored(MONDAY, 'A')).toEqual({ code: 'R1' });
  await choose('A', MONDAY, 'Poznámka…');
  expect(screen.queryByRole('button', { name: 'Odebrat poznámku' })).toBeNull();
  await userEvent.type(screen.getByRole('textbox', { name: 'Poznámka' }), 'y');
  await userEvent.click(button('Uložit poznámku'));
  await choose('A', MONDAY, 'Poznámka…');
  await userEvent.click(button('Odebrat poznámku'));
  expect(stored(MONDAY, 'A')).toEqual({ code: 'R1' });
});

it('drops P and HO and keeps the note when the code becomes an absence', async () => {
  const data = plan(1);
  (data.cells[MONDAY] ??= {}).A = {
    code: 'R1',
    overtime: { from: 840, to: 960 },
    homeOffice: 'whole',
    note: 'x',
  };
  renderMonth(data);
  await choose('A', MONDAY, 'DOV');
  expect(stored(MONDAY, 'A')).toEqual({ code: 'DOV', note: 'x' });
  expect(within(cell('A', MONDAY)).queryByRole('img', { name: 'přesčas' })).toBeNull();
  expect(within(cell('A', MONDAY)).queryByRole('img', { name: 'home office' })).toBeNull();
});

/** Puts every cell at `top()` in the window: jsdom has no layout, and a scroll is a cell that moved. */
function cellsAt(top: () => number) {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const y = this.getAttribute('data-testid')?.startsWith('cell-') ? top() : 0;
    return { top: y, bottom: y + 30, left: 200, right: 234, width: 34, height: 30 } as DOMRect;
  });
}

async function withNoteWindow(top: () => number) {
  cellsAt(top);
  const data = plan(1);
  (data.cells[MONDAY] ??= {}).A = { code: 'R1', note: 'Výměna s B' };
  renderMonth(data);
  await userEvent.hover(cell('A', MONDAY));
  expect(screen.getByRole('tooltip')).toHaveTextContent('Výměna s B');
}

it('hides the note window of a cell when a scroll moves the cell, and shows it again on pointing', async () => {
  let top = 100;
  await withNoteWindow(() => top);
  // A scroll that leaves the cell where it was (a browser reports one a frame late) changes nothing.
  fireEvent(cell('A', MONDAY), new Event('scroll'));
  expect(screen.getByRole('tooltip')).toBeInTheDocument();
  top = 140; // the grid was scrolled under the window
  fireEvent(cell('A', MONDAY), new Event('scroll')); // the grid's box does not bubble: captured
  expect(screen.queryByRole('tooltip')).toBeNull();
  await userEvent.unhover(cell('A', MONDAY));
  await userEvent.hover(cell('A', MONDAY));
  expect(screen.getByRole('tooltip')).toHaveTextContent('Výměna s B');
});

it('hides the note window of a cell when the page is resized', async () => {
  await withNoteWindow(() => 100);
  fireEvent(window, new Event('resize'));
  expect(screen.queryByRole('tooltip')).toBeNull();
});

it('opens the note window under its cell, or above it when there is no room under it', async () => {
  // The cell is 30 px high and the note window 120 px; the window of jsdom is 768 px high.
  let top = 100;
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const cellTop = this.getAttribute('data-testid')?.startsWith('cell-') ? top : null;
    const tip = this.getAttribute('role') === 'tooltip';
    const [y, height] = cellTop !== null ? [cellTop, 30] : [0, tip ? 120 : 0];
    return { top: y, bottom: y + height, left: 200, right: 234, width: 34, height } as DOMRect;
  });
  const data = plan(1);
  (data.cells[MONDAY] ??= {}).A = { code: 'R1', note: 'Výměna s B' };
  renderMonth(data);
  await userEvent.hover(cell('A', MONDAY));
  expect(screen.getByRole('tooltip').style.top).toBe('132px'); // 100 + 30 + 2: under it
  expect(screen.getByRole('tooltip').style.left).toBe('200px');
  await userEvent.unhover(cell('A', MONDAY));

  top = 640; // 640 + 30 + 2 + 120 = 792: no room under it
  await userEvent.hover(cell('A', MONDAY));
  expect(screen.getByRole('tooltip').style.top).toBe('518px'); // 640 - 2 - 120: above it
  expect(screen.getByRole('tooltip').style.left).toBe('200px');
});

// The keyboard paths of the three forms: where the focus goes, Escape, and Tab past the last control.
it.each([
  ['Přesčas…', () => screen.getByLabelText('od', { exact: true }), 'Uložit přesčas'],
  ['Home office…', () => button('Celá směna'), '2. polovina'],
  ['Poznámka…', () => screen.getByRole('textbox', { name: 'Poznámka' }), 'Uložit poznámku'],
])('%s: takes the focus, closes on Escape, and on Tab past its last control', async (name, first, last) => {
  renderMonth(withCode('R1'));
  await choose('A', MONDAY, name);
  expect(first()).toHaveFocus();
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(cell('A', MONDAY)).toHaveFocus();

  await choose('A', MONDAY, name);
  act(() => button(last).focus());
  await userEvent.tab();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(cell('A', MONDAY)).toHaveFocus();
});

it('Home office…: the focus goes to the stored part', async () => {
  const data = plan(1);
  (data.cells[MONDAY] ??= {}).A = { code: 'R1', homeOffice: 'first' };
  renderMonth(data);
  await choose('A', MONDAY, 'Home office…');
  expect(button('1. polovina')).toHaveFocus();
  expect(button('1. polovina')).toHaveAttribute('aria-pressed', 'true');
});

it('takes away the window of a cell that was pointed at while it was selected, once it has a note', async () => {
  const TUESDAY = '2027-01-05';
  renderMonth(plan(1));
  await userEvent.click(cell('A', MONDAY)); // selected: it listens to the pointer
  await userEvent.keyboard('{Escape}');
  await userEvent.hover(cell('A', MONDAY));
  act(() => cell('A', TUESDAY).focus());
  await userEvent.keyboard('{Enter}'); // the selection moves to the next day
  await userEvent.keyboard('{Escape}');
  await userEvent.unhover(cell('A', MONDAY)); // the pointer leaves a cell that no longer listens

  // A note by the keyboard alone (the pointer is not over the cell), then the focus goes away.
  act(() => cell('A', MONDAY).focus());
  await userEvent.keyboard('{Enter}');
  fireEvent.click(item('Poznámka…'));
  await userEvent.type(screen.getByRole('textbox', { name: 'Poznámka' }), 'Výměna s B');
  fireEvent.click(button('Uložit poznámku'));
  expect(stored(MONDAY, 'A')).toEqual({ note: 'Výměna s B' });
  act(() => cell('A', TUESDAY).focus());
  expect(screen.queryByRole('tooltip')).toBeNull();
});

it.each([
  ['Přesčas…', () => screen.getByLabelText('od', { exact: true })],
  ['Home office…', () => button('Celá směna')],
  ['Poznámka…', () => screen.getByRole('textbox', { name: 'Poznámka' })],
])('%s: closes on Shift+Tab out of its first control, and the cell has the focus', async (name, first) => {
  renderMonth(withCode('R1'));
  await choose('A', MONDAY, name);
  expect(first()).toHaveFocus();
  await userEvent.tab({ shift: true });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(cell('A', MONDAY)).toHaveFocus();
});
