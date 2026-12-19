// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { newAppData } from '../../domain/defaults';
import type { AppData } from '../../domain/types';
import { memoryStorage } from '../../storage/adapter';
import { syntheticTeam } from '../../test/team';
import { inProcessRunner } from '../../worker/runner';
import { App } from '../App';
import { MonthScreen } from '../month/MonthScreen';
import { AppProvider, useApp } from '../store';
import { TeamScreen } from './TeamScreen';

// A warning from React, or an error from jsdom, would end up in the output: the tests fail on it.
let errors: MockInstance;

beforeEach(() => {
  errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  const calls = [...errors.mock.calls];
  vi.restoreAllMocks(); // the spies, window.confirm among them
  expect(calls).toEqual([]);
});

/** The latest value of `useApp()`: a test reads what the screen stored through it. */
let app: ReturnType<typeof useApp>;

function Probe() {
  app = useApp();
  return null;
}

const people = () => (app.data as AppData).people;

function renderTeam(data: AppData = newAppData()) {
  return render(
    <AppProvider storage={memoryStorage(data)} runner={inProcessRunner}>
      <TeamScreen />
      <Probe />
    </AppProvider>,
  );
}

/** The plan with its first `count` people: most tests need no more than a few cards. */
function team(count: number): AppData {
  const data = newAppData();
  data.people = data.people.slice(0, count);
  return data;
}

/** The made-up operators A to H, each with answers of their own (the first `count` of them). */
const surveyed = (count = 8): AppData => ({
  ...newAppData(),
  people: syntheticTeam().slice(0, count),
});

/** The control with this label on the card with this index (the first by default). */
const field = (label: string, card = 0) => screen.getAllByLabelText(label)[card];
// R1, R2, O and O20 label a select on each card; the kind of box picks it.
const ofKind = <T extends HTMLElement>(label: string, kind: string): T[] =>
  screen.getAllByLabelText(label).filter((box) => box.matches(kind)) as T[];
const select = (name: string, card = 0) => ofKind<HTMLSelectElement>(name, 'select')[card];
const button = (name: string, card = 0) => screen.getAllByRole('button', { name })[card];

const names = () => screen.getAllByLabelText('Jméno').map((box) => (box as HTMLInputElement).value);
const optionsOf = (box: HTMLSelectElement) => Array.from(box.options, (option) => option.text);

/** Replaces what is in a box, by typing. */
async function enter(box: HTMLElement, text: string) {
  await userEvent.clear(box);
  await userEvent.type(box, text);
}

/** Puts a whole text into a box at once, as a paste does: no number on the way is stored. */
function paste(box: HTMLElement, text: string) {
  fireEvent.change(box, { target: { value: text } });
}

// --- The brief's tests -----------------------------------------------------------------------

describe('the brief', () => {
  it('shows what is typed into a name', async () => {
    renderTeam();
    const first = field('Jméno');
    await enter(first, 'Nové jméno');
    expect(first).toHaveValue('Nové jméno');
    expect(people()[0].name).toBe('Nové jméno');
    expect(people()[1].name).toBe('Operátor 2'); // the other cards are as they were
  });

  it('adds a person', async () => {
    renderTeam();
    expect(screen.getAllByLabelText('Jméno')).toHaveLength(8);
    await userEvent.click(screen.getByRole('button', { name: 'Přidat člověka' }));
    expect(screen.getAllByLabelText('Jméno')).toHaveLength(9);
  });

  it('removes a person when the question is answered yes', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderTeam();
    await userEvent.click(button('Odebrat'));
    expect(screen.getAllByLabelText('Jméno')).toHaveLength(7);
  });

  it('moves a person down, and the second name is first', async () => {
    renderTeam();
    await userEvent.click(button('Posunout dolů'));
    expect(names().slice(0, 3)).toEqual(['Operátor 2', 'Operátor 1', 'Operátor 3']);
  });
});

// --- The card ---------------------------------------------------------------------------------

describe('a card', () => {
  it('is there for each person, named after them, in the order of the team', () => {
    renderTeam();
    expect(names()).toEqual(Array.from({ length: 8 }, (_, i) => `Operátor ${i + 1}`));
    expect(screen.getAllByRole('article')).toHaveLength(8);
    expect(screen.getByRole('article', { name: 'Operátor 3' })).toBeInTheDocument();
  });

  it('holds the ratings, the dates, the note, the allowances and the buttons', () => {
    renderTeam(team(1));
    const card = within(screen.getAllByRole('article')[0]);
    const selects = card.getAllByRole('combobox').map((box) => (box as HTMLSelectElement).labels?.[0]?.textContent);
    expect(selects).toEqual(['R1', 'R2', 'O20', 'O', 'N']);
    for (const name of ['Jméno', 'Poznámka']) {
      expect(card.getByRole('textbox', { name })).toBeInTheDocument();
    }
    for (const label of ['V týmu od', 'V týmu do']) {
      expect(card.getByLabelText(label)).toHaveAttribute('type', 'date');
    }
    for (const name of ['Dovolená / rok', 'MyDay / rok']) {
      expect(card.getByRole('spinbutton', { name })).toBeInTheDocument();
    }
    expect(card.getAllByRole('spinbutton')).toHaveLength(2);
    for (const name of ['Posunout nahoru', 'Posunout dolů', 'Odebrat']) {
      expect(card.getByRole('button', { name })).toBeInTheDocument();
    }
  });

  it('shows on a card only what Phase 2 keeps', () => {
    renderTeam();
    const card = within(screen.getAllByRole('article')[0]);
    for (const gone of ['Noční', 'Víkendy', 'Po víkendu', 'Max. 12h směn za měsíc', 'Max. nočních za měsíc']) {
      expect(card.queryByText(gone)).toBeNull();
    }
    expect(card.queryByText(/Po posledním nočním|Počáteční počty/)).toBeNull();
    for (const kept of ['V týmu od', 'V týmu do', 'Poznámka', 'Dovolená / rok', 'MyDay / rok']) {
      expect(card.getByText(kept)).toBeInTheDocument();
    }
  });

  it('shows what is stored for a person, in the words of the survey', () => {
    renderTeam(surveyed(6));
    // Operátor B: R1 5, R2 4, O20 3, O 1, N 2.
    expect(select('R1', 1)).toHaveDisplayValue('nejvíce preferuji');
    expect(select('R2', 1)).toHaveDisplayValue('spíše preferuji');
    expect(select('O20', 1)).toHaveDisplayValue('neutrální');
    expect(select('O', 1)).toHaveDisplayValue('nejméně preferuji');
    expect(select('N', 1)).toHaveDisplayValue('spíše nepreferuji');
  });

  it('leaves the other people as they were when one is changed', async () => {
    renderTeam(surveyed(4));
    const before = people();
    await userEvent.selectOptions(select('R1', 2), 'neutrální');
    await userEvent.selectOptions(select('N', 2), 'nejméně preferuji');
    expect(people().filter((_, i) => i !== 2)).toEqual(before.filter((_, i) => i !== 2));
    expect(people()[2].prefs.ratings.R1).toBe(3);
  });
});

// --- Ratings ----------------------------------------------------------------------------------

describe('a rating', () => {
  it('offers the survey answers, from the most preferred, and none', () => {
    renderTeam(team(2));
    for (const shift of ['R1', 'R2', 'O20', 'O', 'N']) {
      expect(optionsOf(select(shift))).toEqual([
        '—',
        'nejvíce preferuji',
        'spíše preferuji',
        'neutrální',
        'spíše nepreferuji',
        'nejméně preferuji',
      ]);
    }
  });

  it('shows no rating as — for a person who has none', () => {
    renderTeam(team(2));
    for (const shift of ['R1', 'R2', 'O20', 'O', 'N']) {
      expect(select(shift)).toHaveDisplayValue('—');
    }
  });

  it('is stored as 5 for the most preferred down to 1 for the least', async () => {
    renderTeam(team(2));
    // Each step changes the rating, so each is a change the screen has to store.
    const steps: Array<[string, number]> = [
      ['nejvíce preferuji', 5],
      ['spíše preferuji', 4],
      ['neutrální', 3],
      ['spíše nepreferuji', 2],
      ['nejméně preferuji', 1],
    ];
    for (const [answer, rating] of steps) {
      await userEvent.selectOptions(select('R1'), answer);
      expect(people()[0].prefs.ratings.R1, answer).toBe(rating);
    }
  });

  it('is stored under the shift of its own select', async () => {
    renderTeam(team(2));
    for (const shift of ['R1', 'R2', 'O20', 'O', 'N']) {
      await userEvent.selectOptions(select(shift), 'spíše preferuji');
    }
    expect(people()[0].prefs.ratings).toEqual({ R1: 4, R2: 4, O20: 4, O: 4, N: 4 });
  });

  it('is removed by —, and the other ratings stay', async () => {
    renderTeam(surveyed(2)); // Operátor A: R1 4, R2 5, O20 2, O 2, N 1
    await userEvent.selectOptions(select('R1'), '—');
    expect(people()[0].prefs.ratings).toEqual({ R2: 5, O20: 2, O: 2, N: 1 });
    expect(people()[0].prefs.ratings).not.toHaveProperty('R1');
    expect(select('R1')).toHaveDisplayValue('—');
  });
});

// --- The other answers of the survey ----------------------------------------------------------

describe('the note', () => {
  it('keeps the note of a person', async () => {
    renderTeam(team(2));
    await enter(field('Poznámka'), 'Ve škole o některých víkendech');
    expect(people()[0].prefs.notes).toBe('Ve škole o některých víkendech');
    expect(field('Poznámka')).toHaveValue('Ve škole o některých víkendech');
    expect(field('Poznámka', 1)).toHaveValue('');
  });
});

// --- Dates ------------------------------------------------------------------------------------

describe('the dates a person is in the team', () => {
  it('stores them as YYYY-MM-DD', () => {
    renderTeam(team(2));
    fireEvent.change(field('V týmu od'), { target: { value: '2027-01-15' } });
    fireEvent.change(field('V týmu do'), { target: { value: '2027-03-31' } });
    expect(people()[0].activeFrom).toBe('2027-01-15');
    expect(people()[0].activeTo).toBe('2027-03-31');
    expect(field('V týmu od')).toHaveValue('2027-01-15');
    expect(field('V týmu do')).toHaveValue('2027-03-31');
    expect(field('V týmu od', 1)).toHaveValue('');
  });

  it('stores null, not an empty text, when a date is cleared', () => {
    const data = team(2);
    data.people[0].activeFrom = '2027-01-15';
    data.people[0].activeTo = '2027-03-31';
    renderTeam(data);
    expect(field('V týmu od')).toHaveValue('2027-01-15');

    fireEvent.change(field('V týmu od'), { target: { value: '' } });
    expect(people()[0].activeFrom).toBeNull();
    expect(people()[0].activeTo).toBe('2027-03-31'); // the other date stays

    fireEvent.change(field('V týmu do'), { target: { value: '' } });
    expect(people()[0].activeTo).toBeNull();
    expect(field('V týmu od')).toHaveValue('');
  });

  it('keeps the stored date when the box holds something but a YYYY-MM-DD date', () => {
    // A browser lets the year have more than four digits: one digit too many is not to clear
    // the date, and it is not to be stored. Left, the box shows the stored date again.
    const data = team(2);
    data.people[0].activeFrom = '2027-01-15';
    renderTeam(data);
    fireEvent.change(field('V týmu od'), { target: { value: '20271-01-15' } });
    expect(people()[0].activeFrom).toBe('2027-01-15');
    fireEvent.blur(field('V týmu od'));
    expect(field('V týmu od')).toHaveValue('2027-01-15');
  });

  it('keeps the stored date while the box holds a date typed in part', () => {
    // A browser gives '' for a date box with its year deleted, and says so in `validity.badInput`.
    const data = team(2);
    data.people[0].activeTo = '2027-03-31';
    renderTeam(data);
    const box = field('V týmu do') as HTMLInputElement;
    Object.defineProperty(box, 'validity', { value: { badInput: true }, configurable: true });
    fireEvent.change(box, { target: { value: '' } });
    fireEvent.blur(box);
    expect(people()[0].activeTo).toBe('2027-03-31');
    expect(box).toHaveValue('2027-03-31');
  });
});

// --- Numbers ----------------------------------------------------------------------------------

describe('the numbers', () => {
  it('start from what is stored', () => {
    renderTeam(team(2));
    expect(field('Dovolená / rok')).toHaveValue(25);
    expect(field('MyDay / rok')).toHaveValue(5);
  });

  it('are stored as the allowance that they are labelled for', async () => {
    renderTeam(team(2));
    await enter(field('Dovolená / rok'), '20');
    await enter(field('MyDay / rok'), '3');
    expect(people()[0].allowance).toEqual({ DOV: 20, MD: 3 });
    expect(people()[1].allowance).toEqual({ DOV: 25, MD: 5 }); // the next card is as it was
  });

  it('keep the last whole number while the box is empty, and show it on leaving', async () => {
    renderTeam(team(2));
    const box = field('Dovolená / rok');
    await userEvent.clear(box);
    expect(box).toHaveValue(null); // he can type the new number
    expect(people()[0].allowance.DOV).toBe(25);

    await userEvent.tab();
    expect(box).toHaveValue(25);
    expect(people()[0].allowance.DOV).toBe(25);
  });

  it('can be replaced by typing: every number on the way is stored, the last stays', async () => {
    renderTeam(team(2));
    const box = field('Dovolená / rok');
    await userEvent.clear(box);
    await userEvent.type(box, '1');
    expect(people()[0].allowance.DOV).toBe(1);
    await userEvent.type(box, '8');
    expect(box).toHaveValue(18);
    expect(people()[0].allowance.DOV).toBe(18);
  });

  it('leave the plan as it is when the number typed again is the one stored', async () => {
    renderTeam(team(2));
    const before = app.data;
    await enter(field('MyDay / rok'), '5'); // emptied, then the same number
    expect(field('MyDay / rok')).toHaveValue(5);
    expect(app.data).toBe(before); // nothing changed, so nothing is to be saved
  });

  it('store 0, but not a negative number', async () => {
    renderTeam(team(2));
    const box = field('MyDay / rok');
    await enter(box, '0');
    expect(people()[0].allowance.MD).toBe(0);

    await enter(box, '-3');
    expect(people()[0].allowance.MD).toBe(0); // not changed to -3
    await userEvent.tab();
    expect(box).toHaveValue(0);
  });

  it('do not store a number that cannot be exact, nor one too long to be a number', async () => {
    renderTeam(team(2));
    const box = field('MyDay / rok');
    await enter(box, '9'.repeat(30));
    const stored = people()[0].allowance.MD;
    expect(Number.isSafeInteger(stored)).toBe(true); // JSON keeps it as it is
    expect(JSON.parse(JSON.stringify(stored))).toBe(stored);
    await enter(box, '9'.repeat(400)); // would be Infinity, which a file would hold as null
    expect(Number.isFinite(people()[0].allowance.MD)).toBe(true);
  });

  it('do not store a fraction', async () => {
    renderTeam(team(2));
    const box = field('MyDay / rok');
    await enter(box, '2.5');
    expect(Number.isInteger(people()[0].allowance.MD)).toBe(true);
    expect(people()[0].allowance.MD).toBe(2); // the "2" on the way to 2.5
    await userEvent.tab();
    expect(box).toHaveValue(2);
  });

  it('do not store a number a hair off a whole number', async () => {
    renderTeam(team(2));
    for (const [label, text] of [
      ['Dovolená / rok', '25.0000000001'],
      ['MyDay / rok', '4.9999999999'],
    ] as const) {
      const box = field(label);
      await enter(box, text);
      expect(Object.values(people()[0].allowance).every(Number.isInteger)).toBe(true);
      await userEvent.tab();
      expect(Number.isInteger(Number((box as HTMLInputElement).value))).toBe(true);
    }
    expect(people()[0].allowance).toEqual({ DOV: 25, MD: 4 }); // the whole numbers on the way
  });

  it('show the numbers of another plan that is opened for the same people', async () => {
    renderTeam(team(2));
    await userEvent.clear(field('Dovolená / rok')); // a box that waits for a number
    const other = newAppData();
    other.people[0].allowance.DOV = 30;
    other.people[1].allowance.MD = 2;
    act(() => {
      app.dispatch({ type: 'load', data: other });
    });
    expect(field('Dovolená / rok')).toHaveValue(30);
    expect(field('MyDay / rok', 1)).toHaveValue(2);
    expect(field('MyDay / rok')).toHaveValue(5);
  });
});

// --- Order ------------------------------------------------------------------------------------

describe('the order of the team', () => {
  it('has no way up for the first person and no way down for the last', () => {
    // aria-disabled, not disabled: a disabled button would lose the focus at the end of a move
    renderTeam(team(3));
    const up = screen.getAllByRole('button', { name: 'Posunout nahoru' });
    const down = screen.getAllByRole('button', { name: 'Posunout dolů' });
    expect(up.map((b) => b.getAttribute('aria-disabled'))).toEqual(['true', 'false', 'false']);
    expect(down.map((b) => b.getAttribute('aria-disabled'))).toEqual(['false', 'false', 'true']);
  });

  it('stops at the top when Enter is held on ↑, with the focus on that ↑', async () => {
    renderTeam(team(3));
    button('Posunout nahoru', 1).focus(); // Operátor 2
    await userEvent.keyboard('{Enter}{Enter}{Enter}');
    expect(names()).toEqual(['Operátor 2', 'Operátor 1', 'Operátor 3']);
    expect(button('Posunout nahoru', 0)).toHaveFocus();
    expect(button('Posunout nahoru', 0)).toHaveAttribute('aria-disabled', 'true');
  });

  it('changes nothing on an arrow that cannot move the card', async () => {
    renderTeam(team(3));
    const before = people();
    await userEvent.click(button('Posunout nahoru', 0));
    await userEvent.click(button('Posunout dolů', 2));
    expect(people()).toBe(before);
  });

  it('moves a person up', async () => {
    renderTeam(team(3));
    await userEvent.click(button('Posunout nahoru', 2));
    expect(names()).toEqual(['Operátor 1', 'Operátor 3', 'Operátor 2']);
    expect(people().map((p) => p.id)).toEqual(['p1', 'p3', 'p2']);
  });

  it('moves a person down, with the answers on the card', async () => {
    renderTeam(surveyed(2));
    await userEvent.click(button('Posunout dolů', 0));
    expect(names().slice(0, 2)).toEqual(['Operátor B', 'Operátor A']);
    expect(select('R1', 0)).toHaveDisplayValue('nejvíce preferuji'); // B
    expect(select('R1', 1)).toHaveDisplayValue('spíše preferuji'); // A
  });

  it('moves the arrows to the ends of the new order', async () => {
    renderTeam(team(3));
    await userEvent.click(button('Posunout dolů', 0));
    expect(button('Posunout nahoru', 0)).toHaveAttribute('aria-disabled', 'true'); // Operátor 2
    expect(button('Posunout nahoru', 1)).toHaveAttribute('aria-disabled', 'false'); // Operátor 1
  });
});

// --- Adding -----------------------------------------------------------------------------------

describe('adding a person', () => {
  it('puts a new person last, named after the size of the team, with an id', async () => {
    renderTeam(team(3));
    await userEvent.click(screen.getByRole('button', { name: 'Přidat člověka' }));
    expect(names()).toEqual(['Operátor 1', 'Operátor 2', 'Operátor 3', 'Operátor 4']);
    const ids = people().map((p) => p.id);
    expect(new Set(ids).size).toBe(4);
    expect(ids[3]).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/); // a UUID
  });

  it('gives each new person a different id', async () => {
    renderTeam(team(2));
    await userEvent.click(screen.getByRole('button', { name: 'Přidat člověka' }));
    await userEvent.click(screen.getByRole('button', { name: 'Přidat člověka' }));
    expect(names().slice(2)).toEqual(['Operátor 3', 'Operátor 4']);
    expect(new Set(people().map((p) => p.id)).size).toBe(4);
  });

  it('puts the cursor in the name of the new person, to type it', async () => {
    renderTeam(team(2));
    expect(document.body).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Přidat člověka' }));
    expect(field('Jméno', 2)).toHaveFocus();
    await userEvent.keyboard('!');
    expect(names()[2]).toBe('Operátor 3!');
  });

  it('shows the answers of a new person on the new card', async () => {
    renderTeam(team(2));
    await userEvent.click(screen.getByRole('button', { name: 'Přidat člověka' }));
    expect(select('R1', 2)).toHaveDisplayValue('—');
    expect(field('Poznámka', 2)).toHaveValue('');
    expect(field('Dovolená / rok', 2)).toHaveValue(25);
    expect(button('Posunout dolů', 2)).toHaveAttribute('aria-disabled', 'true'); // the last now
    expect(button('Posunout dolů', 1)).toHaveAttribute('aria-disabled', 'false');
  });
});

// --- Removing ---------------------------------------------------------------------------------

describe('removing a person', () => {
  it('asks with the name, and removes the person, their shifts, requests and notes', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderTeam(team(3));
    act(() => {
      app.dispatch({ type: 'setCell', date: '2027-01-05', personId: 'p1', cell: { code: 'R1' } });
      app.dispatch({ type: 'setCell', date: '2027-01-05', personId: 'p2', cell: { code: 'x' } });
      const note = { from: 480, to: 720 };
      app.dispatch({ type: 'setDoctor', date: '2027-01-05', personId: 'p1', note });
      app.dispatch({ type: 'setDoctor', date: '2027-01-06', personId: 'p2', note });
    });

    await userEvent.click(button('Odebrat', 0));
    expect(confirm).toHaveBeenCalledOnce();
    expect(confirm).toHaveBeenCalledWith(
      'Odebrat Operátor 1 z týmu? Smažou se i všechny směny, žádosti a návštěvy lékaře této osoby.',
    );
    expect(names()).toEqual(['Operátor 2', 'Operátor 3']);
    expect(app.data?.cells).toEqual({ '2027-01-05': { p2: { code: 'x' } } });
    expect(app.data?.doctor).toEqual({ '2027-01-06': { p2: { from: 480, to: 720 } } });
  });

  it('asks for the person of the card that was pressed, by the name as it is now', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderTeam(team(5));
    await enter(field('Jméno', 2), 'Jiné jméno');
    await userEvent.click(button('Odebrat', 2));
    expect(confirm).toHaveBeenCalledWith(
      'Odebrat Jiné jméno z týmu? Smažou se i všechny směny, žádosti a návštěvy lékaře této osoby.',
    );
    expect(names()).toEqual(['Operátor 1', 'Operátor 2', 'Operátor 4', 'Operátor 5']);
  });

  it('keeps the person and everything of theirs when the question is answered no', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderTeam(team(2));
    act(() => {
      app.dispatch({ type: 'setCell', date: '2027-01-05', personId: 'p1', cell: { code: 'R1' } });
    });
    const before = app.data;

    await userEvent.click(button('Odebrat', 0));
    expect(confirm).toHaveBeenCalledOnce();
    expect(names()).toHaveLength(2);
    expect(app.data).toBe(before);
  });
});

// --- In the app -------------------------------------------------------------------------------

describe('the Tým tab', () => {
  it('shows the cards, and the button that adds a person', async () => {
    render(
      <AppProvider storage={memoryStorage(newAppData())} runner={inProcessRunner}>
        <App />
        <Probe />
      </AppProvider>,
    );
    await userEvent.click(screen.getByRole('tab', { name: 'Tým' }));
    const panel = within(screen.getByRole('tabpanel', { name: 'Tým' }));
    expect(panel.getAllByLabelText('Jméno')).toHaveLength(8);
    expect(panel.getByRole('button', { name: 'Přidat člověka' })).toBeVisible();
    expect(panel.queryByText('Připravuje se…')).toBeNull();

    await userEvent.click(panel.getByRole('button', { name: 'Přidat člověka' }));
    expect(panel.getAllByLabelText('Jméno')).toHaveLength(9);
    expect(people()).toHaveLength(9);
  });
});

describe('the page as it runs', () => {
  it('works under StrictMode, which renders everything twice', async () => {
    render(
      <StrictMode>
        <AppProvider storage={memoryStorage(team(2))} runner={inProcessRunner}>
          <TeamScreen />
          <Probe />
        </AppProvider>
      </StrictMode>,
    );
    await enter(field('Dovolená / rok'), '12');
    expect(field('Dovolená / rok')).toHaveValue(12);
    expect(people()[0].allowance.DOV).toBe(12);

    await userEvent.click(screen.getByRole('button', { name: 'Přidat člověka' }));
    expect(names()).toEqual(['Operátor 1', 'Operátor 2', 'Operátor 3']);
    expect(field('Jméno', 2)).toHaveFocus();
  });
});
