import { MINUTES_PER_DAY } from './calendar';
import { codeFromName, isShift } from './codes';
import type {
  CodeName,
  HomeOffice,
  Overtime,
  Settings,
  ShiftName,
  ShiftTime,
  StoredCell,
} from './types';

/** The most characters that the note of a cell may have. */
export const NOTE_MAX = 200;

/** The hours that a whole day at the doctor's (L) may have: 0,25 to 12 h, in steps of 0,25 h. */
export const DOCTOR_HOURS: Readonly<{ min: number; max: number; step: number }> = {
  min: 0.25,
  max: 12,
  step: 0.25,
};

/** The step of the times of a P, in minutes. */
const OVERTIME_STEP = 15;

/** Noon, in minutes from midnight: on a night, a P that ends by then is the morning after it. */
const NOON = 12 * 60;

const HOME_OFFICE: ReadonlySet<unknown> = new Set<HomeOffice>(['whole', 'first', 'second']);

/** Whether a number of minutes is one of the quarter hours that a P is typed in. */
const isQuarter = (minutes: number): boolean => Number.isInteger(minutes / OVERTIME_STEP);

/**
 * Whether `value` is a P as a cell keeps one: times in steps of 15 minutes, with
 * `0 <= from < to <= 1440`. Where it lies by its shift is not asked here (see `overtimeSide`).
 */
export function isOvertime(value: unknown): value is Overtime {
  if (typeof value !== 'object' || value === null) return false;
  const { from, to } = value as { from?: unknown; to?: unknown };
  return (
    typeof from === 'number' &&
    typeof to === 'number' &&
    isQuarter(from) &&
    isQuarter(to) &&
    from >= 0 &&
    from < to &&
    to <= MINUTES_PER_DAY
  );
}

/** Whether `value` is hours that a whole day at the doctor's may have (`DOCTOR_HOURS`). */
export function isDoctorHours(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    value >= DOCTOR_HOURS.min &&
    value <= DOCTOR_HOURS.max &&
    Number.isInteger(value / DOCTOR_HOURS.step)
  );
}

/** Whether `value` is a part of a shift that home office may take. */
export function isHomeOffice(value: unknown): value is HomeOffice {
  return HOME_OFFICE.has(value);
}

/** Whether `value` is the note of a cell: text of 1 to `NOTE_MAX` characters. */
export function isNote(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 1 && value.length <= NOTE_MAX;
}

/** The times of the shift that `code` names in the settings, or null when it names no shift. */
export function shiftOf(code: CodeName | null | undefined, settings: Settings): ShiftTime | null {
  const c = codeFromName(code ?? '');
  return c !== null && isShift(c) ? settings.shifts[code as ShiftName] : null;
}

/**
 * When the P `p` starts, in minutes from midnight of the day its shift starts, or null when it
 * overlaps the shift (ruling R27). A shift that ends past midnight (`end` over 1440) is a night.
 * On a night, a P that ends by 12:00 lies on the morning the night ends, so it starts at
 * `from + 1440`, and fits when that is at or after the end of the night. Any other P lies on the
 * shift's own day, where it fits before the shift when it ends by its start, and after it when it
 * starts at or after its end.
 */
export function overtimeStart(shift: ShiftTime, p: Overtime): number | null {
  if (shift.end > MINUTES_PER_DAY && p.to <= NOON) {
    const start = p.from + MINUTES_PER_DAY;
    return start >= shift.end ? start : null;
  }
  return p.to <= shift.start || p.from >= shift.end ? p.from : null;
}

/** Which side of its shift the P `p` lies on, or null when it overlaps the shift (R27). */
export function overtimeSide(shift: ShiftTime, p: Overtime): 'before' | 'after' | null {
  const start = overtimeStart(shift, p);
  if (start === null) return null;
  return start < shift.start ? 'before' : 'after';
}

/**
 * The cell with `code` in place of the code it held, null for none (`Vymazat`), and with what of
 * the cell still fits it:
 * - HO stays on a shift;
 * - a P stays on a shift when it lies on the same side of it as of the old one, which must be a
 *   shift too: a change of code never moves it to the other side, and a P that would overlap goes;
 * - a code that is no shift drops the P and HO;
 * - `hours` is the argument given, and only on an L: a new L without it takes the default hours;
 * - the note always stays.
 *
 * Nothing else of the cell is kept: no pin, no key the app does not know. A cell left with
 * nothing is undefined. The cell is not changed.
 */
export function withCode(
  cell: StoredCell | undefined,
  code: CodeName | null,
  settings: Settings,
  hours?: number,
): StoredCell | undefined {
  const next: StoredCell = {};
  if (code !== null) next.code = code;
  if (code === 'L' && hours !== undefined) next.hours = hours;
  const shift = shiftOf(code, settings);
  if (shift !== null && cell !== undefined) {
    const p = cell.overtime;
    const was = shiftOf(cell.code, settings);
    if (p !== undefined && was !== null) {
      const side = overtimeSide(was, p);
      if (side !== null && overtimeSide(shift, p) === side) {
        next.overtime = { from: p.from, to: p.to };
      }
    }
    if (cell.homeOffice !== undefined) next.homeOffice = cell.homeOffice;
  }
  if (cell?.note !== undefined) next.note = cell.note;
  return Object.keys(next).length > 0 ? next : undefined;
}
