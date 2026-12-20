import { useEffect, useMemo, useRef, useState } from 'react';
import { copyText } from '../../clipboard/copy';
import { personRowTsv } from '../../clipboard/tsv';
import type { PastePlan } from '../../clipboard/tsv';
import { addMonths, calendarDayType, fpdForMonth, weekdayCount } from '../../domain/calendar';
import { nameOf } from '../../domain/codes';
import { buildMonthGrid } from '../../domain/context';
import type { MonthGrid } from '../../domain/context';
import { fmtH } from '../../domain/format';
import { evaluateMonth } from '../../domain/rules/evaluate';
import type { MonthEval } from '../../domain/rules/evaluate';
import type { AppData, ISODate, MonthKey, Person, PersonId } from '../../domain/types';
import { useApp } from '../store';
import { MONTH_NAMES, MONTH_SCREEN } from '../text';
import type { MenuChoice } from './CellMenu';
import type { DayTypeChoice } from './DayMenu';
import { ChecksPanel, checksOf, marksOf } from './ChecksPanel';
import type { Check } from './ChecksPanel';
import { Grid } from './Grid';
import type { CellRef } from './Grid';
import { PasteDialog } from './PasteDialog';
import type { PasteStart } from './PasteDialog';
import { PreferencesPanel } from './PreferencesPanel';

/** The month after the one that today is in, by the local date: the one that is still to plan. */
function defaultMonth(): MonthKey {
  const now = new Date();
  const current = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  return addMonths(current, 1);
}

/** The month as the screen shows it: the grid made of the data, and what the rules say of it. */
interface MonthView {
  cells: AppData['cells'];
  doctor: AppData['doctor'];
  /** The hours of an L that has none of its own. */
  absenceHours: number;
  /** The settings: the times of each shift, for the P of a cell. */
  settings: AppData['settings'];
  grid: MonthGrid;
  evaluation: MonthEval;
  /** The name of each person of the grid, in its order. */
  names: string[];
  /** The people of the grid, in its order. */
  people: Person[];
  /** The lines of Kontrola. */
  checks: Check[];
  /** The line under the heading: FPD, working days, days with 12-hour shifts. */
  info: string;
}

function buildView(data: AppData, month: MonthKey): MonthView {
  const grid = buildMonthGrid(data, month);
  const evaluation = evaluateMonth(grid.ctx, grid.rows, true);
  const byId = new Map(data.people.map((person) => [person.id, person.name]));
  const names = grid.personIds.map((id) => byId.get(id) ?? id);
  const byPerson = new Map(data.people.map((person) => [person.id, person]));
  const twelveDays = grid.ctx.days.filter((day) => day.inMonth && day.dayType === 'twelve');
  const fpd = fmtH(fpdForMonth(month, data.settings));
  return {
    cells: data.cells,
    doctor: data.doctor,
    absenceHours: data.settings.absenceHours,
    settings: data.settings,
    grid,
    evaluation,
    names,
    people: grid.personIds.flatMap((id) => byPerson.get(id) ?? []),
    checks: checksOf(evaluation.findings, grid.ctx, names),
    info: MONTH_SCREEN.info(fpd, weekdayCount(month), twelveDays.length),
  };
}

/**
 * Where a paste from Excel starts: at the selected cell, a day of the previous month included, or
 * else at the first person of the grid on day 1 of the month. A selected cell of a person who is no
 * longer in the grid counts for nothing. Null for a month with nobody in the team.
 */
function pasteStart(view: MonthView, selected: CellRef | null): PasteStart | null {
  const { personIds, ctx } = view.grid;
  const at = selected === null ? -1 : personIds.indexOf(selected.personId);
  if (selected !== null && at >= 0) {
    return { personId: selected.personId, name: view.names[at], date: selected.date };
  }
  if (personIds.length === 0) return null;
  return { personId: personIds[0], name: view.names[0], date: ctx.days[ctx.first].date };
}

/** How long the note after a copy stays, in ms. */
const NOTE_MS = 4000;

/** What the note after a copy says. `id` is new for each, so that the same words are read again. */
interface CopyNote {
  id: number;
  text: string;
  failed: boolean;
}

interface MonthScreenProps {
  /** The month to show first. The page leaves it out and gets the month after this one. */
  initialMonth?: MonthKey;
  /**
   * Whether the screen offers the work with Excel: `Vložit z Excelu` (paste from Excel) in the head
   * and the `📋` in each name cell that copies a row. The page leaves it out: both are hidden, not
   * deleted (R53), and their tests show them.
   */
  excel?: boolean;
}

/**
 * The main screen: one month as a grid of people and days, with the checks of the rules under it.
 * An edit goes to the data, and the checks and totals follow it at once. The month, the selected
 * cell and the selected check are the screen's own state, and so are the paste dialog (`Vložit z
 * Excelu`, which starts at the selected cell) and the note that tells how the last copy of a row
 * went. The page shows neither: it hides the work with Excel (R53).
 */
export function MonthScreen({ initialMonth, excel = false }: MonthScreenProps) {
  const { data, dispatch } = useApp();
  const [month, setMonth] = useState<MonthKey>(() => initialMonth ?? defaultMonth());
  /**
   * The cell that was clicked last, and whether its menu is open. The cell stays selected when the
   * menu closes. One state for both, so that a menu cannot be open on a cell that is not selected.
   */
  const [selection, setSelection] = useState<{ cell: CellRef; menuOpen: boolean } | null>(null);
  const selected = selection?.cell ?? null;
  const menuOpen = selection?.menuOpen ?? false;
  /** The key of the line of Kontrola that was clicked. */
  const [picked, setPicked] = useState<string | null>(null);
  /** Whether the dialog that pastes from Excel is open, and the button that opened it. */
  const [pasting, setPasting] = useState(false);
  const pasteButton = useRef<HTMLButtonElement>(null);
  /** How the last copy of a row went, until NOTE_MS have passed or the next one replaces it. */
  const [copyNote, setCopyNote] = useState<CopyNote | null>(null);
  const noteTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(noteTimer.current), []);

  // Building and evaluating a month is the work of the screen: only the data and the month are
  // allowed to start it, not a click that selects something.
  const view = useMemo(() => (data === null ? null : buildView(data, month)), [data, month]);
  const marks = useMemo(() => marksOf(view?.checks ?? [], picked), [view, picked]);
  if (view === null || data === null) return null;

  const show = (to: MonthKey) => {
    setMonth(to);
    setSelection(null);
    setPicked(null);
  };

  /** A click on a cell selects it and opens its menu; a click on the one that is open closes it. */
  const onCell = (cell: CellRef) => {
    const again = selected?.personId === cell.personId && selected.date === cell.date;
    setSelection({ cell, menuOpen: !(again && menuOpen) });
  };

  const closeMenu = () => setSelection((s) => (s === null ? null : { ...s, menuOpen: false }));

  const onChoose = (choice: MenuChoice) => {
    if (selected === null) return;
    const { date, personId } = selected;
    const holdsL = data.cells[date]?.[personId]?.code === 'L';
    switch (choice.type) {
      case 'doctorDay':
        // A whole day replaces any shift, and the part of a shift has no place beside it.
        dispatch({ type: 'setCode', date, personId, code: 'L', hours: choice.hours });
        dispatch({ type: 'setDoctor', date, personId, note: null });
        return;
      case 'doctorPart':
        if (holdsL) dispatch({ type: 'setCode', date, personId, code: null });
        dispatch({ type: 'setDoctor', date, personId, note: choice.note });
        return;
      case 'doctorRemove':
        // Whichever the day has: a shift is not Lékař, and stays.
        if (holdsL) dispatch({ type: 'setCode', date, personId, code: null });
        dispatch({ type: 'setDoctor', date, personId, note: null });
        return;
      case 'overtime':
        dispatch({ type: 'setOvertime', date, personId, overtime: choice.overtime });
        return;
      case 'homeOffice':
        dispatch({ type: 'setHomeOffice', date, personId, homeOffice: choice.homeOffice });
        return;
      case 'note':
        dispatch({ type: 'setNote', date, personId, note: choice.note });
        return;
      default:
        break;
    }
    // A code goes through `withCode`, and `Vymazat` (null) leaves the note of the cell.
    const code = choice.type === 'clear' ? null : nameOf(choice.code);
    dispatch({ type: 'setCode', date, personId, code });
  };

  /**
   * A day's type is stored only where it is not the calendar's own: `Podle kalendáře`, and the
   * type that the calendar gives, delete the date from the overrides (ruling R32).
   */
  const onDayType = (date: ISODate, choice: DayTypeChoice) => {
    const { [date]: _was, ...rest } = data.settings.dayTypeOverrides;
    const overrides =
      choice === 'calendar' || choice === calendarDayType(date)
        ? rest
        : { ...rest, [date]: choice };
    dispatch({ type: 'updateSettings', patch: { dayTypeOverrides: overrides } });
  };

  const closePaste = () => {
    setPasting(false);
    pasteButton.current?.focus();
  };

  const onPaste = (plan: PastePlan) => {
    dispatch({ type: 'applyPaste', plan });
    closePaste();
  };

  /** Copies the row of a person as the page shows it, and tells how that went. */
  const onCopyRow = (personId: PersonId) => {
    const { copied, failed } = MONTH_SCREEN.copyRow;
    // The copy starts here, within the click: a browser lets it through only for a fresh click.
    void copyText(personRowTsv(data, month, personId)).then((ok) => {
      setCopyNote((was) => ({ id: (was?.id ?? 0) + 1, text: ok ? copied : failed, failed: !ok }));
      clearTimeout(noteTimer.current);
      noteTimer.current = setTimeout(() => setCopyNote(null), NOTE_MS);
    });
  };

  const start = pasting ? pasteStart(view, selected) : null;
  const title = `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
  return (
    <section className="month-screen">
      <div className="month-head">
        <div className="month-nav">
          <button
            type="button"
            className="button"
            title={MONTH_SCREEN.previous}
            onClick={() => show(addMonths(month, -1))}
          >
            ◀
          </button>
          <h2>{title}</h2>
          <button
            type="button"
            className="button"
            title={MONTH_SCREEN.next}
            onClick={() => show(addMonths(month, 1))}
          >
            ▶
          </button>
        </div>
        <p className="month-info">{view.info}</p>
        {excel && (
          <div className="month-actions">
            <button
              type="button"
              className="button"
              ref={pasteButton}
              disabled={view.grid.rows.length === 0}
              onClick={() => setPasting(true)}
            >
              {MONTH_SCREEN.paste.open}
            </button>
          </div>
        )}
      </div>
      <Grid
        grid={view.grid}
        evaluation={view.evaluation}
        names={view.names}
        cells={view.cells}
        doctor={view.doctor}
        absenceHours={view.absenceHours}
        settings={view.settings}
        marks={marks}
        selected={selected}
        menuOpen={menuOpen}
        onCell={onCell}
        onChoose={onChoose}
        onCloseMenu={closeMenu}
        onDayType={onDayType}
        onCopyRow={excel ? onCopyRow : undefined}
      />
      <ChecksPanel
        checks={view.checks}
        picked={picked}
        onPick={(key) => setPicked(picked === key ? null : key)}
      />
      <PreferencesPanel people={view.people} />
      {start !== null && (
        <PasteDialog
          data={data}
          month={month}
          start={start}
          onApply={onPaste}
          onClose={closePaste}
        />
      )}
      {/* A live region that is always there, so that what is put into it is read out. */}
      <div className="month-note" role="status">
        {copyNote !== null && (
          <span key={copyNote.id} data-failed={copyNote.failed || undefined}>
            {copyNote.text}
          </span>
        )}
      </div>
    </section>
  );
}
