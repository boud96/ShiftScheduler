import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { FocusEvent, MouseEvent, RefObject } from 'react';
import type { DayInfo } from '../../domain/calendar';
import { shiftOf } from '../../domain/cell';
import { CODE_NAMES, Code } from '../../domain/codes';
import type { MonthGrid } from '../../domain/context';
import { clock, fmtH, shortDate } from '../../domain/format';
import type { MonthEval } from '../../domain/rules/evaluate';
import { isBelowFpd } from '../../domain/rules/personMusts';
import type { Finding, PersonStats } from '../../domain/rules/types';
import type { AppData, ISODate, PersonId } from '../../domain/types';
import { FoldButton } from '../FoldButton';
import { FOLD_KEYS, useRemembered } from '../remembered';
import { MONTH_SCREEN, WEEKDAY_ABBREVIATIONS } from '../text';
import { CellMenu } from './CellMenu';
import type { MenuChoice } from './CellMenu';
import { DayMenu } from './DayMenu';
import type { DayTypeChoice } from './DayMenu';
import { cellId } from './ChecksPanel';
import type { Marks } from './ChecksPanel';

/** A cell of the grid: a person on a day. */
export interface CellRef {
  personId: PersonId;
  date: ISODate;
}

/** The class names that are set, as one `className`. */
function classes(...names: (string | false)[]): string {
  return names.filter(Boolean).join(' ');
}

/**
 * What is wrong with the days of the month, for the coverage row: the messages of rule M1 for each
 * day that has any, joined. The key is the day's index in `ctx.days`; a day that is not in the map
 * is covered.
 */
function problemsOf(findings: readonly Finding[]): Map<number, string> {
  const said = new Map<number, string[]>();
  for (const finding of findings) {
    if (finding.rule !== 'M1') continue;
    for (const day of finding.days) said.set(day, [...(said.get(day) ?? []), finding.message]);
  }
  return new Map([...said].map(([day, messages]) => [day, messages.join(', ')]));
}

/** The classes that the head, the cells and the coverage of a day share. */
function dayClasses(day: DayInfo): (string | false)[] {
  return [!day.inMonth && 'tail', day.dayType === 'twelve' && 'twelve'];
}

/** The window of a cell's note, asked for by the pointer or the focus on the cell. */
interface CellTip {
  id: string;
  /**
   * The cell, and where it was in the browser's window when the note's window was placed beside
   * it: a scroll that moves the cell ends the note's window.
   */
  cell: HTMLElement;
  origin: { top: number; bottom: number; left: number };
}

function tipAt(e: MouseEvent<HTMLElement> | FocusEvent<HTMLElement>, id: string): CellTip {
  const at = e.currentTarget.getBoundingClientRect();
  return { id, cell: e.currentTarget, origin: { top: at.top, bottom: at.bottom, left: at.left } };
}

/** The space between a cell and the window of its note. */
const TIP_GAP = 2;

interface NoteWindowProps {
  id: string;
  text: string;
  /** Where its cell was when it was asked for (`CellTip`), or null while it is not. */
  at: CellTip['origin'] | null;
  hidden: boolean;
}

/**
 * The window of a cell's note: under the cell, or above it when it does not fit under it in the
 * browser's window. It is placed before the page is painted, each time it is shown beside a cell,
 * for its height is known only then.
 */
function NoteWindow({ id, text, at, hidden }: NoteWindowProps) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const tip = box.current;
    if (tip === null || at === null || hidden) return;
    const height = tip.getBoundingClientRect().height;
    const below = at.bottom + TIP_GAP;
    const fits = below + height <= window.innerHeight;
    tip.style.top = `${fits ? below : Math.max(0, at.top - TIP_GAP - height)}px`;
    tip.style.left = `${at.left}px`;
  }, [at, hidden, text]);
  return (
    <div ref={box} id={id} role="tooltip" className="month-note-window" hidden={hidden}>
      {text}
    </div>
  );
}

/** A corner marker of a cell: a small mark that has a name for the page's readers. */
function marker(className: string, text: { marker: string; markerName: string }) {
  return (
    <span role="img" aria-label={text.markerName} className={className}>
      {text.marker}
    </span>
  );
}

/** The names of the seven counted shifts, in the order of the counts and of the menu. */
const COUNT_CODES = [Code.R1, Code.R2, Code.O20, Code.O, Code.N, Code.R12, Code.N12].map(
  (code) => CODE_NAMES[code],
);

/**
 * Keeps a cell that takes the focus out from under the names and the totals, which stick to the
 * sides of the grid's scroll box over the cells: the box gets a scroll padding at its start and its
 * end, and a browser scrolls a focused cell into the space between the two. Each padding is its
 * column and one day wider. Chromium leaves a cell that is partly in that space where it is, so
 * with a padding of the column alone a cell could stay half under it. With the day more, a cell
 * that is partly in the space lies clear of the column, and one wholly outside it is scrolled in.
 *
 * The widths are measured, and measured again as they change: a long name, the counts folded
 * away, another font. The head's cells of the days are the month's own, so another month, whose
 * first day is `firstDay`, has them watched anew; each measure reads the cells that are in the head
 * at the time, not a day that has left it and so has no width. jsdom has no layout and no
 * ResizeObserver, so it gets no padding; every browser the page supports has both.
 */
function useStickyPadding(scroller: RefObject<HTMLDivElement | null>, firstDay: ISODate) {
  useEffect(() => {
    const box = scroller.current;
    if (!box || typeof ResizeObserver === 'undefined') return;
    /** The names, the totals and the first day, in the head. */
    const columns = () =>
      ['month-person', 'month-totals', 'month-day'].map((name) =>
        box.querySelector<HTMLElement>(`thead .${name}`),
      );
    const width = (column: HTMLElement | null) =>
      Math.ceil(column?.getBoundingClientRect().width ?? 0);
    const observer = new ResizeObserver(() => {
      const [start, end, more] = columns().map(width);
      box.style.scrollPaddingInline = `${start + more}px ${end + more}px`;
    });
    for (const column of columns()) if (column) observer.observe(column, { box: 'border-box' });
    return () => observer.disconnect();
  }, [scroller, firstDay]);
}

/** The id of the label of the counts, which names the button that folds them. */
const COUNTS_LABEL = 'month-counts-label';

/** The id of the counts of a person: what the button in the head controls, a row each. */
const countsId = (id: PersonId) => `counts-${id}`;

interface TotalsProps {
  id: PersonId;
  stats: PersonStats;
  fpd: number;
  /** The seven counts are folded away. */
  folded: boolean;
}

/**
 * The totals of a person: hours against FPD, overtime, then the count of each shift, which fold
 * away. The hours are red when they are below FPD: the finding of that (M6) names no day, so it
 * marks no cell, and this figure is where it shows. It is below as M6 judges it, not by a
 * rounding error.
 */
function Totals({ id, stats, fpd, folded }: TotalsProps) {
  const { totals } = MONTH_SCREEN;
  const below = isBelowFpd({ fpd }, stats.hours);
  return (
    <td className="month-totals" data-testid={`totals-${id}`}>
      <div className={'month-totals-grid'}>
        <span title={totals.hours} className={classes(below && 'below-fpd')}>
          {`${fmtH(stats.hours)} / ${fmtH(fpd)}`}
        </span>{' '}
        <span title={totals.overtime}>{fmtH(stats.hours - fpd)}</span>{' '}
        {!folded && (
          <span id={countsId(id)} className="month-totals-counts">
            {stats.perShift.map((count, k) => (
              <span key={k} title={CODE_NAMES[Code.R1 + k]}>
                {count}
              </span>
            ))}
          </span>
        )}
      </div>
    </td>
  );
}

interface GridProps {
  grid: MonthGrid;
  evaluation: MonthEval;
  /** The name of each person of `grid`, in its order. */
  names: readonly string[];
  /** What the cells hold, for the form of Lékař: the grid's rows are the codes alone. */
  cells: AppData['cells'];
  /** The doctor's notes: a note sits beside a cell and is not part of the grid's rows. */
  doctor: AppData['doctor'];
  /** The hours that an L has when it has none of its own. */
  absenceHours: number;
  /** The settings: the times of the shifts, for the cell menu's P. */
  settings: AppData['settings'];
  marks: Marks;
  /** The selected cell, and whether its menu is open. */
  selected: CellRef | null;
  menuOpen: boolean;
  onCell(cell: CellRef): void;
  onChoose(choice: MenuChoice): void;
  onCloseMenu(): void;
  /** A day's header switched its type. */
  onDayType(date: ISODate, choice: DayTypeChoice): void;
  /**
   * The button in the name cell of a person was pressed: copy their row. Without it the name cell
   * has no button, as in the page, which hides the work with Excel (R53).
   */
  onCopyRow?(personId: PersonId): void;
}

/**
 * The people and the days of the month as a table: a row for each person and a column for each
 * day, the last days of the previous month first. Each cell is a button that opens its menu. A
 * cell with a doctor's note has a small `L`, and the time of the note in its title; a whole day
 * of Lékař is the code `L`, with its hours in the title. A cell with a
 * red outline is part of a broken must, one with an amber outline of the finding that is selected
 * in Kontrola. The totals of a person follow their row, and under the rows is the coverage of
 * each day. Given `onCopyRow`, the name cell of a person holds a button that copies their row.
 */
export function Grid(props: GridProps) {
  const { grid, evaluation, names, cells, doctor, absenceHours, settings } = props;
  const { marks, selected, menuOpen } = props;
  const { onCell, onChoose, onCloseMenu, onDayType, onCopyRow } = props;
  const { ctx } = grid;
  const problems = problemsOf(evaluation.findings);
  /** The button of the cell whose menu is open. */
  const anchor = useRef<HTMLButtonElement>(null);
  /**
   * Whether the menu that is open, a cell's or a day's, was opened by the mouse or a touch: a click
   * that no key made counts its clicks (`detail`). A Tab leaves a cell or a day in sight, between
   * the names and the totals, but the mouse may open one that is partly under them. The focus that
   * goes back to it as its menu closes then stays where it is, and so does the grid, which the
   * browser would otherwise scroll to bring the cell to the middle (R51).
   */
  const byPointer = useRef(false);
  const giveFocusBack = (button: HTMLButtonElement | null) =>
    button?.focus({ preventScroll: byPointer.current });

  /** The day whose header has its menu open, and the button of that header. */
  const [dayOpen, setDayOpen] = useState<ISODate | null>(null);
  const dayAnchor = useRef<HTMLButtonElement>(null);
  const closeDayMenu = (restoreFocus: boolean) => {
    if (restoreFocus) giveFocusBack(dayAnchor.current);
    setDayOpen(null);
  };

  /** The cell the pointer is over, and the cell that has the focus: the note of either shows. */
  const [pointed, setPointed] = useState<CellTip | null>(null);
  const [focused, setFocused] = useState<CellTip | null>(null);

  // The window is placed once, where its cell was, so a scroll that moves the cell would leave it
  // over another cell: it goes, as the menu does (`CellMenu`). A scroll that leaves the cell where
  // it was does not matter: a browser reports a scroll a frame late, so the one that a Tab to the
  // cell made arrives after the window was placed. A resize always ends it. The scroll of any box
  // on the page reaches the window while it is captured, and the grid's own box is one.
  const tipShown = pointed !== null || focused !== null;
  useEffect(() => {
    if (!tipShown) return;
    const moved = (tip: CellTip | null) => {
      if (tip === null) return null;
      const at = tip.cell.getBoundingClientRect();
      const same =
        Math.abs(at.bottom - tip.origin.bottom) <= 0.5 && Math.abs(at.left - tip.origin.left) <= 0.5;
      return same ? tip : null;
    };
    const scrolled = () => {
      setPointed(moved);
      setFocused(moved);
    };
    const resized = () => {
      setPointed(null);
      setFocused(null);
    };
    window.addEventListener('scroll', scrolled, true);
    window.addEventListener('resize', resized);
    return () => {
      window.removeEventListener('scroll', scrolled, true);
      window.removeEventListener('resize', resized);
    };
  }, [tipShown]);

  const isSelected = (personId: PersonId, date: ISODate) =>
    selected?.personId === personId && selected.date === date;

  const closeMenu = (restoreFocus: boolean) => {
    if (restoreFocus) giveFocusBack(anchor.current);
    onCloseMenu();
  };

  const renderCell = (p: number, i: number) => {
    const day = ctx.days[i];
    const personId = grid.personIds[p];
    const code = grid.rows[p][i];
    const here = isSelected(personId, day.date);
    const open = here && menuOpen;
    const id = cellId(p, i);
    const note = doctor[day.date]?.[personId];
    const name = `${names[p]} · ${shortDate(day.date)}`;
    const hours = ctx.people[p].doctorHours[i] || absenceHours;
    const stored = cells[day.date]?.[personId];
    const text = stored?.note;
    const tipId = `note-${personId}-${day.date}`;
    const listens = text !== undefined || here;
    const titleId = `title-${personId}-${day.date}`;
    const overtime = stored?.overtime;
    const homeOffice = stored?.homeOffice;
    const tip = [pointed, focused].find((t) => t?.id === tipId) ?? null;
    const title = [
      name,
      code === Code.L && MONTH_SCREEN.doctor.dayTitle(fmtH(hours)),
      note !== undefined && MONTH_SCREEN.doctor.title(clock(note.from), clock(note.to)),
      overtime !== undefined && MONTH_SCREEN.overtime.title(clock(overtime.from), clock(overtime.to)),
      homeOffice !== undefined && MONTH_SCREEN.homeOffice.title[homeOffice],
    ]
      .filter(Boolean)
      .join(' · ');
    return (
      <td key={day.date}>
        <button
          type="button"
          ref={open ? anchor : undefined}
          data-testid={`cell-${personId}-${day.date}`}
          data-code={code === Code.EMPTY ? undefined : CODE_NAMES[code]}
          title={title}
          aria-haspopup="menu"
          aria-expanded={open}
          className={classes(
            'month-cell',
            ...dayClasses(day),
            ctx.people[p].active[i] === 0 && 'inactive',
            marks.must.has(id) && 'must',
            marks.picked.has(id) && 'flagged',
            here && 'selected',
          )}
          // With a note, the cell is described by it, and that would take the place of the title:
          // the title's text goes first, so that the person and the day are still told.
          aria-describedby={text === undefined ? undefined : `${titleId} ${tipId}`}
          onClick={(e) => {
            byPointer.current = e.detail > 0;
            onCell({ personId, date: day.date });
          }}
          // Only a cell with a note has a window to show: no other cell sets a tip, which would
          // draw the whole grid again for each cell that the pointer crosses. The selected cell
          // listens too: it takes the focus back as a menu closes, and that is the moment that
          // its note has just been stored, so the render that shows it has not happened yet.
          // Leaving and blur are on every cell: a null for a null draws nothing, and a window
          // that was set for a cell that has since lost its note must still be taken away.
          onMouseEnter={listens ? (e) => setPointed(tipAt(e, tipId)) : undefined}
          onMouseLeave={() => setPointed(null)}
          onFocus={listens ? (e) => setFocused(tipAt(e, tipId)) : undefined}
          onBlur={() => setFocused(null)}
        >
          {code === Code.EMPTY ? null : CODE_NAMES[code]}
          {text !== undefined && marker('note-marker', MONTH_SCREEN.note)}
          {overtime !== undefined && marker('overtime-marker', MONTH_SCREEN.overtime)}
          {note !== undefined && marker('month-doctor-marker', MONTH_SCREEN.doctor)}
          {homeOffice !== undefined && marker('homeoffice-marker', MONTH_SCREEN.homeOffice)}
        </button>
        {text !== undefined && <span id={titleId} hidden>{title}</span>}
        {text !== undefined && (
          <NoteWindow
            id={tipId}
            text={text}
            at={tip === null ? null : tip.origin}
            hidden={open || tip === null}
          />
        )}
        {open && (
          <CellMenu
            anchor={anchor}
            label={name}
            cell={cells[day.date]?.[personId]}
            absenceHours={absenceHours}
            doctor={note ?? null}
            shift={shiftOf(stored?.code, settings)}
            onChoose={onChoose}
            onClose={closeMenu}
          />
        )}
      </td>
    );
  };

  const { totals, copyRow } = MONTH_SCREEN;
  const dayLabel = (day: DayInfo) => (
    <>
      <span className="month-weekday">{WEEKDAY_ABBREVIATIONS[day.weekday]}</span>{' '}
      <span className="month-daynum">{Number(day.date.slice(8))}</span>
    </>
  );
  /** The header of a day of the month: a button that opens the menu of the day's type. */
  const renderDayButton = (day: DayInfo) => {
    const open = dayOpen === day.date;
    const switched = day.dayType !== day.calendarType;
    return (
      <button
        type="button"
        ref={open ? dayAnchor : undefined}
        data-testid={`day-${day.date}`}
        title={[shortDate(day.date), switched && MONTH_SCREEN.dayType.switched]
          .filter(Boolean)
          .join(' · ')}
        aria-haspopup="menu"
        aria-expanded={open}
        className="month-day-button"
        onClick={(e) => {
          byPointer.current = e.detail > 0;
          setDayOpen(open ? null : day.date);
        }}
      >
        {dayLabel(day)}
        {switched && (
          <span role="img" aria-label={MONTH_SCREEN.dayType.switched} className="day-type-marker">
            {MONTH_SCREEN.dayType.marker}
          </span>
        )}
      </button>
    );
  };
  const [countsFolded, setCountsFolded] = useRemembered(FOLD_KEYS.counts);
  const scroller = useRef<HTMLDivElement>(null);
  useStickyPadding(scroller, ctx.days[0].date);
  return (
    <div className="month-grid-scroll" ref={scroller}>
      <table className="month-grid">
        <thead>
          <tr>
            <td className="month-person" />
            {ctx.days.map((day) => (
              <th
                key={day.date}
                scope="col"
                title={day.inMonth ? undefined : shortDate(day.date)}
                className={classes('month-day', ...dayClasses(day))}
              >
                {day.inMonth ? renderDayButton(day) : dayLabel(day)}
                {dayOpen === day.date && (
                  <DayMenu
                    anchor={dayAnchor}
                    label={shortDate(day.date)}
                    current={settings.dayTypeOverrides[day.date] ?? 'calendar'}
                    onChoose={(choice) => onDayType(day.date, choice)}
                    onClose={closeDayMenu}
                  />
                )}
              </th>
            ))}
            <th scope="col" className="month-totals">
              <div className={'month-totals-grid'}>
                <span>{totals.hours}</span> <span>{totals.overtime}</span>
                <span className="month-totals-counts-head">
                  {/* The code of each count, over its column: a title reaches neither a keyboard nor a touch screen. */}
                  {!countsFolded && (
                    <span className="month-totals-counts month-totals-codes" data-testid="counts-codes">
                      {COUNT_CODES.map((name) => (
                        <span key={name}>{name}</span>
                      ))}
                    </span>
                  )}
                  <span className="month-totals-counts-label">
                    <span id={COUNTS_LABEL}>{totals.counts}</span>
                    <FoldButton
                      folded={countsFolded}
                      onToggle={() => setCountsFolded(!countsFolded)}
                      labelId={COUNTS_LABEL}
                      controls={countsFolded ? undefined : grid.personIds.map(countsId).join(' ')}
                    />
                  </span>
                </span>
              </div>
            </th>
          </tr>
        </thead>
        <tbody>
          {grid.personIds.map((personId, p) => (
            <tr key={personId}>
              {/* The row is called after the person alone, not after the button inside it. */}
              <th
                scope="row"
                aria-label={names[p]}
                className={classes('month-person', marks.pickedPerson === p && 'flagged')}
              >
                <div className="month-person-box">
                  <span>{names[p]}</span>
                  {onCopyRow && (
                    <button
                      type="button"
                      className="month-copy"
                      title={copyRow.label(names[p])}
                      aria-label={copyRow.label(names[p])}
                      onClick={() => onCopyRow(personId)}
                    >
                      {copyRow.glyph}
                    </button>
                  )}
                </div>
              </th>
              {ctx.days.map((_, i) => renderCell(p, i))}
              <Totals
                id={personId}
                stats={evaluation.persons[p]}
                fpd={ctx.people[p].fpd}
                folded={countsFolded}
              />
            </tr>
          ))}
          <tr className="month-coverage">
            <th scope="row" className="month-person">
              {MONTH_SCREEN.coverage}
            </th>
            {ctx.days.map((day, i) => {
              const problem = problems.get(i);
              return (
                <td
                  key={day.date}
                  data-testid={`coverage-${day.date}`}
                  className={classes(
                    ...dayClasses(day),
                    problem !== undefined && 'short',
                    marks.pickedDays.has(i) && 'flagged',
                  )}
                >
                  {i < ctx.first ? null : (problem ?? MONTH_SCREEN.covered)}
                </td>
              );
            })}
            <td className="month-totals" />
          </tr>
        </tbody>
      </table>
    </div>
  );
}
