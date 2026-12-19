// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { newAppData } from '../../domain/defaults';
import type {
  AppData,
  CodeName,
  ISODate,
  PersonId,
  Settings,
} from '../../domain/types';
import { memoryStorage } from '../../storage/adapter';
import { syntheticTeam } from '../../test/team';
import { inProcessRunner } from '../../worker/runner';
import { App } from '../App';
import { MonthScreen } from '../month/MonthScreen';
import { reduce } from '../reducer';
import { AppProvider, useApp } from '../store';
import { RulesScreen } from './RulesScreen';

// The tests look at the actions that reach the reducer, so it calls through to the real one and
// keeps a record of the calls.
vi.mock('../reducer', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../reducer')>();
  return { ...actual, reduce: vi.fn(actual.reduce) };
});

// A warning from React, or an error from jsdom, would end up in the output: the tests fail on it.
let errors: MockInstance;

beforeEach(() => {
  errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.mocked(reduce).mockClear();
});

afterEach(() => {
  const calls = [...errors.mock.calls];
  vi.restoreAllMocks(); // the spies
  expect(calls).toEqual([]);
});

/** The latest value of `useApp()`: a test reads what the screen stored through it. */
let app: ReturnType<typeof useApp>;

function Probe() {
  app = useApp();
  return null;
}

const settings = () => (app.data as AppData).settings;

/** The actions that the reducer has been given since the test began, in order. */
const dispatched = () => vi.mocked(reduce).mock.calls.map(([, action]) => action);

/** The plan with the made-up operators A to H and no cells. */
function plan(): AppData {
  return { ...newAppData(), people: syntheticTeam() };
}

/** Stores `code` for `person` on `date`. */
function put(data: AppData, date: ISODate, person: PersonId, code: CodeName) {
  (data.cells[date] ??= {})[person] = { code };
}

function renderRules(data: AppData | null = newAppData()) {
  return render(
    <AppProvider storage={memoryStorage(data)} runner={inProcessRunner}>
      <RulesScreen />
      <Probe />
    </AppProvider>,
  );
}

// The numbers of the screen, in its order, as the briefs give them: Phase 1.1 the weekly rest, the
// days in a row and the weekend minimum. `stored` is what a new plan holds, `valid` numbers inside
// the range that differ from it, and `invalid` ones the box must not store. A number written with
// an exponent (`4e1`, `5e0`, `3e0`) is in range for its box, but it is not a plain number. A number
// a hair off the step, such as 35.0000000001, is no number on the step. The weekly rest is the one
// with a half hour, and its box (`decimal`) is a text box that takes a decimal comma or point in
// any browser language (notes R39); the others are number boxes of whole numbers.
const NUMBERS = [
  {
    label: 'Týdenní odpočinek (h)',
    key: 'weeklyRestHours',
    decimal: true,
    min: 24,
    max: 48,
    step: 0.5,
    stored: 35,
    valid: ['24', '24,5', '35.5', '36,5', '48'],
    invalid: [
      '23.5', '23', '48.5', '49', '100', '30.25', '30.3', '-30', '4e1',
      '35.0000000001', '34.9999999999', '36.4999999999', '36.5000000001', // a hair off the step
      '23,5', '48,5', '30,25', '35,0000000001', '35,,5', '35,5,0', ',5',
    ],
  },
  {
    label: 'Max. dní v kuse',
    key: 'maxDaysInRow',
    decimal: false,
    min: 4,
    max: 7,
    step: 1,
    stored: 6,
    valid: ['4', '5', '7'],
    invalid: ['3', '8', '5.5', '-1', '5e0', '6.0000000001', '5.9999999999'],
  },
  {
    label: 'Min. víkendových směn za měsíc',
    key: 'minWeekendShifts',
    decimal: false,
    min: 0,
    max: 5,
    step: 1,
    stored: 2,
    valid: ['0', '3', '5'],
    invalid: ['6', '2.5', '-1', '3e0', '2.0000000001', '1.9999999999'],
  },
] as const satisfies ReadonlyArray<{
  label: string;
  key: keyof Settings;
  decimal: boolean;
  min: number;
  max: number;
  step: number;
  stored: number;
  valid: readonly string[];
  invalid: readonly string[];
}>;

type NumberRow = (typeof NUMBERS)[number];

const number = (label: string) => screen.getByRole('spinbutton', { name: label });
/** The box of the weekly rest: a text box, which a decimal comma does not trip up. */
const rest = () => screen.getByRole('textbox', { name: 'Týdenní odpočinek (h)' });
/** The box of a number of the table. */
const boxOf = (n: NumberRow) => (n.decimal ? rest() : number(n.label));
/** The number a valid text of the table stands for: a comma is a decimal mark too. */
const numberOf = (text: string) => Number(text.replace(',', '.'));
/** What the box of `n` holds for the stored number `value`: the text box shows a comma. */
const showing = (n: NumberRow, value: number) =>
  n.decimal ? String(value).replace('.', ',') : value;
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
  it('has no setting of the rest between shifts', () => {
    renderRules();
    expect(screen.queryByText('Odpočinek mezi směnami (h)')).toBeNull();
  });

  it('has no levels of the wishes', () => {
    renderRules();
    expect(screen.queryByText('Důležitost přání')).toBeNull();
    expect(screen.queryByText('Co nejméně přesčasů')).toBeNull();
  });
});

// --- The screen -------------------------------------------------------------------------------

describe('the screen', () => {
  it('has one section, named by its heading', () => {
    renderRules();
    const section = screen.getByRole('region', { name: 'Nastavení' });
    expect(
      within(section).getByRole('heading', { level: 2, name: 'Nastavení' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('region')).toHaveLength(1);
  });

  it('holds the three numbers, in the order of the screen, in Nastavení', () => {
    renderRules();
    const region = screen.getByRole('region', { name: 'Nastavení' });
    const section = within(region);
    const boxes = [...region.querySelectorAll('input')];
    expect(boxes.map((box) => box.labels?.[0]?.textContent)).toEqual(NUMBERS.map((n) => n.label));
    // The weekly rest is a text box, the whole numbers are number boxes.
    expect(section.getAllByRole('textbox')).toEqual([boxes[0]]);
    expect(section.getAllByRole('spinbutton')).toEqual(boxes.slice(1));
    expect(section.queryByRole('combobox')).toBeNull();
  });

  it('shows the numbers that are stored', () => {
    const data = newAppData();
    Object.assign(data.settings, {
      weeklyRestHours: 36.5,
      maxDaysInRow: 5,
      minWeekendShifts: 3,
    });
    renderRules(data);
    expect(rest()).toHaveValue('36,5');
    expect(number('Max. dní v kuse')).toHaveValue(5);
    expect(number('Min. víkendových směn za měsíc')).toHaveValue(3);
  });

  it('shows the defaults of a new plan', () => {
    renderRules();
    expect(NUMBERS.map((n) => (boxOf(n) as HTMLInputElement).value)).toEqual(['35', '6', '2']);
  });

  it('shows the settings of another plan that is opened', async () => {
    renderRules();
    await userEvent.clear(number('Max. dní v kuse')); // a box that waits for a number
    const other = newAppData();
    Object.assign(other.settings, {
      weeklyRestHours: 30,
      maxDaysInRow: 7,
      minWeekendShifts: 0,
    });
    act(() => {
      app.dispatch({ type: 'load', data: other });
    });
    expect(rest()).toHaveValue('30');
    expect(number('Max. dní v kuse')).toHaveValue(7);
    expect(number('Min. víkendových směn za měsíc')).toHaveValue(0);
  });

  it('has no settings of 12-hour shifts', () => {
    renderRules();
    for (const gone of ['Max. 12h směn za měsíc', 'Cíl 12h směn za měsíc']) {
      expect(screen.queryByText(gone)).toBeNull();
    }
    for (const kept of ['Týdenní odpočinek (h)', 'Max. dní v kuse', 'Min. víkendových směn za měsíc']) {
      expect(screen.getByText(kept)).toBeInTheDocument();
    }
  });

  it('has no box for the time to generate', () => {
    renderRules();
    expect(screen.queryByText('Čas na generování (s)')).toBeNull();
  });

  it('shows nothing until there is a plan', () => {
    const { container } = renderRules(null);
    expect(container).toBeEmptyDOMElement();
  });
});

// --- The numbers ------------------------------------------------------------------------------

describe.each(NUMBERS.filter((n) => !n.decimal))('the whole number $label', (n) => {
  it('is a number box with the range of the brief', () => {
    renderRules();
    const box = number(n.label);
    expect(box).toHaveAttribute('type', 'number');
    expect(box).toHaveAttribute('min', String(n.min));
    expect(box).toHaveAttribute('max', String(n.max));
    expect(box).toHaveAttribute('step', String(n.step));
  });
});

describe('the weekly rest', () => {
  // A number box reads a comma by the browser's own language: in an English browser `35,5` became
  // 35, unseen. A text box with a decimal keyboard reads it in any language. Its range and step
  // are in the table above: what it stores and what it keeps out.
  it('is a text box with a decimal keyboard', () => {
    renderRules();
    expect(rest()).toHaveAttribute('type', 'text');
    expect(rest()).toHaveAttribute('inputmode', 'decimal');
  });

  it('takes a half hour typed with a decimal comma, and shows it with a comma', async () => {
    renderRules();
    await enter(rest(), '36,5');
    expect(settings().weeklyRestHours).toBe(36.5);
    expect(rest()).toHaveValue('36,5');
    await userEvent.tab();
    expect(rest()).toHaveValue('36,5');
    // 36 was good on the way to 36,5, and `36,` was no number yet.
    expect(dispatched()).toEqual([
      { type: 'updateSettings', patch: { weeklyRestHours: 36 } },
      { type: 'updateSettings', patch: { weeklyRestHours: 36.5 } },
    ]);
  });

  it('shows a half hour typed with a point with a comma, once it is left', async () => {
    renderRules();
    await enter(rest(), '36.5');
    expect(rest()).toHaveValue('36.5'); // what is typed stays as it is while the box is in use
    await userEvent.tab();
    expect(rest()).toHaveValue('36,5');
    expect(settings().weeklyRestHours).toBe(36.5);
  });
});

describe.each(NUMBERS)('the number $label', (n) => {
  it('is stored under its own setting, and nothing else changes', async () => {
    renderRules();
    const before = settings();
    await enter(boxOf(n), n.valid[1]);
    expect(settings()).toEqual({ ...before, [n.key]: numberOf(n.valid[1]) });
    expect(settings().shifts).toBe(before.shifts);
    expect(settings().coverage).toBe(before.coverage);
  });

  it('takes the least, the most and the numbers between', () => {
    renderRules();
    for (const text of n.valid) {
      paste(boxOf(n), text);
      expect(settings()[n.key], text).toBe(numberOf(text));
      // A number box shows the number; the text box what was put in it, until it is left.
      expect(boxOf(n)).toHaveValue(n.decimal ? text : Number(text));
    }
  });

  it('does not store a number outside the range or off the step', async () => {
    renderRules();
    const box = boxOf(n);
    for (const text of n.invalid) {
      await userEvent.click(box); // the focus is in the box
      paste(box, text);
      expect(settings()[n.key], text).toBe(n.stored);
      await userEvent.tab(); // and leaving it shows the number that is stored
      expect(box, text).toHaveValue(showing(n, n.stored));
    }
  });

  it('keeps the stored number while the box is empty, and shows it on leaving', async () => {
    renderRules();
    const box = boxOf(n);
    await userEvent.clear(box);
    expect(box).toHaveValue(n.decimal ? '' : null); // the new number can be typed
    expect(settings()[n.key]).toBe(n.stored);

    await userEvent.tab();
    expect(box).toHaveValue(showing(n, n.stored));
    expect(settings()[n.key]).toBe(n.stored);
  });

  it('leaves the plan as it is when the number typed again is the one stored', async () => {
    renderRules();
    const before = app.data;
    await enter(boxOf(n), String(n.stored)); // emptied, then the same number
    expect(boxOf(n)).toHaveValue(showing(n, n.stored));
    expect(app.data).toBe(before); // nothing changed, so nothing is to be saved
  });
});

describe('typing a number', () => {
  it('stores each number on the way that is good, and the last one stays', async () => {
    renderRules();
    const box = rest();
    await userEvent.clear(box);
    await userEvent.type(box, '3');
    expect(settings().weeklyRestHours).toBe(35); // 3 h is less than the least, 24 h
    await userEvent.type(box, '0');
    expect(box).toHaveValue('30');
    expect(settings().weeklyRestHours).toBe(30);
  });

  it('takes a half hour of rest', async () => {
    renderRules();
    const box = rest();
    await enter(box, '36.5');
    expect(box).toHaveValue('36.5');
    expect(settings().weeklyRestHours).toBe(36.5);
  });

  it('does not take a fraction where only whole numbers are', async () => {
    renderRules();
    const box = number('Max. dní v kuse');
    await enter(box, '5.5');
    expect(settings().maxDaysInRow).toBe(5); // the "5" on the way to 5.5
    await userEvent.tab();
    expect(box).toHaveValue(5);
  });
});

// --- What is dispatched -----------------------------------------------------------------------

describe('what the screen dispatches', () => {
  it.each(NUMBERS)('stores $label with updateSettings, and that setting alone', (n) => {
    renderRules();
    paste(boxOf(n), n.valid[1]);
    expect(dispatched()).toEqual([
      { type: 'updateSettings', patch: { [n.key]: numberOf(n.valid[1]) } },
    ]);
  });

  it('dispatches nothing for a number that is not good, or is the one stored', async () => {
    renderRules();
    for (const n of NUMBERS) {
      for (const text of [...n.invalid, String(n.stored)]) paste(boxOf(n), text);
    }
    expect(dispatched()).toEqual([]);
  });
});

// --- In the app -------------------------------------------------------------------------------

/** The Měsíc tab, on the month of the examples. */
const January = () => <MonthScreen initialMonth="2027-01" />;
const Nothing = () => null;

function renderApp(data: AppData) {
  return render(
    <AppProvider storage={memoryStorage(data)} runner={inProcessRunner}>
      <App screens={{ month: January, team: Nothing }} />
      <Probe />
    </AppProvider>,
  );
}

describe('the Pravidla tab', () => {
  it('shows the screen in place of the placeholder', async () => {
    renderApp(plan());
    await userEvent.click(screen.getByRole('tab', { name: 'Pravidla' }));
    // The panels of the other tabs stay in the page, hidden: ask the one that is shown.
    const panel = within(screen.getByRole('tabpanel', { name: 'Pravidla' }));
    expect(panel.getByRole('region', { name: 'Nastavení' })).toBeVisible();
    expect(panel.getByRole('textbox', { name: 'Týdenní odpočinek (h)' })).toBeVisible();
    expect(panel.getAllByRole('spinbutton')).toHaveLength(2);
    expect(panel.queryByRole('combobox')).toBeNull();
    expect(panel.queryByText('Připravuje se…')).toBeNull();
  });

  it('changes what the Měsíc tab checks', async () => {
    // C works R2 from Monday 4 to Sunday 10 January: 7 days in a row.
    const data = plan();
    for (const day of ['04', '05', '06', '07', '08', '09', '10']) {
      put(data, `2027-01-${day}`, 'C', 'R2');
    }
    renderApp(data);
    const shown = () => within(screen.getByRole('tabpanel'));
    const line = /Operátor C · 4\. 1\.: 7 dní v kuse \(max\. 6\)/;
    expect(shown().getByText(line)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'Pravidla' }));
    await enter(shown().getByRole('spinbutton', { name: 'Max. dní v kuse' }), '5');
    await userEvent.click(screen.getByRole('tab', { name: 'Měsíc' }));
    expect(shown().getByText(/C · 4\. 1\.: 7 dní v kuse \(max\. 5\)/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'Pravidla' }));
    await enter(shown().getByRole('spinbutton', { name: 'Max. dní v kuse' }), '7');
    await userEvent.click(screen.getByRole('tab', { name: 'Měsíc' }));
    expect(shown().queryByText(/dní v kuse/)).toBeNull();
  });
});

describe('the page as it runs', () => {
  it('works under StrictMode, which renders everything twice', async () => {
    render(
      <StrictMode>
        <AppProvider storage={memoryStorage(newAppData())} runner={inProcessRunner}>
          <RulesScreen />
          <Probe />
        </AppProvider>
      </StrictMode>,
    );
    await enter(rest(), '30.5');
    expect(rest()).toHaveValue('30.5');
    expect(settings().weeklyRestHours).toBe(30.5);
  });
});
