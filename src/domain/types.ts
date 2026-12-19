/** A calendar date as `YYYY-MM-DD`. All date arithmetic on it is done in UTC. */
export type ISODate = string;
/** A month as `YYYY-MM`. */
export type MonthKey = string;
export type PersonId = string;

export type ShiftName = 'R1' | 'R2' | 'O20' | 'O' | 'N' | 'R12' | 'N12';
export type WeekdayShift = 'R1' | 'R2' | 'O20' | 'O' | 'N';
export type AbsenceName = 'DOV' | 'MD' | 'OP' | 'NEM';
/**
 * The code a stored cell can hold. `x` is a request for "no shift that day", not an absence. `L` is
 * a whole day at the doctor's (Lékař): a day off with hours, and no absence either.
 */
export type CodeName = ShiftName | AbsenceName | 'x' | 'L';

export type Rating = 1 | 2 | 3 | 4 | 5;

export interface Preferences {
  ratings: Partial<Record<WeekdayShift, Rating>>;
  notes: string;
}

export interface Person {
  id: PersonId;
  name: string;
  activeFrom: ISODate | null;
  activeTo: ISODate | null;
  prefs: Preferences;
  allowance: { DOV: number; MD: number };
}

/** The warnings whose weight the team lead sets: W1 overtime and W4b a day off before nights. */
export type WishId = 'W1' | 'W4b';
/** How much a wish matters: 0 switches it off, 5 is the strongest. */
export type Level = 0 | 1 | 2 | 3 | 4 | 5;

/** How many people may hold a shift on one day; `max: null` means no upper limit. */
export interface Range {
  min: number;
  max: number | null;
}
/** Minutes from midnight of the start day; `end` may exceed 1440 (a shift ending next day). */
export interface ShiftTime {
  start: number;
  end: number;
  hours: number;
}

export interface Settings {
  shifts: Record<ShiftName, ShiftTime>;
  absenceHours: number;
  fpdHoursPerWeekday: number;
  coverage: Record<ShiftName, Range>;
  /** The most working days a person may have in a row. */
  maxDaysInRow: number;
  /** The fewest shifts, of any code, a person has on the Saturdays and Sundays of a month. */
  minWeekendShifts: number;
  /** The rest, in hours, that every 7 consecutive days must contain. */
  weeklyRestHours: number;
  wishLevels: Record<WishId, Level>;
  dayTypeOverrides: Record<ISODate, 'weekday' | 'twelve'>;
  generatorTimeBudgetSec: number;
}

/**
 * Overtime (P) beside a shift, in minutes of its day as typed: multiples of 15, with
 * `0 <= from < to <= 1440` (ruling R27). On a night, a P that ends by 12:00 lies on the morning
 * the night ends; any other lies on the shift's own day (see `overtimeStart`).
 */
export interface Overtime {
  from: number;
  to: number;
}

/** Home office (HO) on a shift: the whole of it, its first half or its second half. */
export type HomeOffice = 'whole' | 'first' | 'second';

/**
 * What is kept for a person on a day: a code, and the layers beside it. A cell may hold a note and
 * no code. `hours` goes only with L: the hours of that whole day at the doctor's, absent for
 * `Settings.absenceHours`. `overtime` goes only with a shift that it does not overlap, and
 * `homeOffice` only with a shift. `note` holds 1 to `NOTE_MAX` characters. `withCode` changes the
 * code and keeps what still fits.
 */
export interface StoredCell {
  code?: CodeName;
  hours?: number;
  overtime?: Overtime;
  homeOffice?: HomeOffice;
  note?: string;
}

/**
 * A doctor's appointment on one day, kept beside the code of that day's cell and not instead of
 * it. Minutes from midnight, whole numbers, with `0 <= from < to <= 1440`.
 */
export interface DoctorNote {
  from: number;
  to: number;
}

/**
 * The record of a month that the app planned: written when the month is generated
 * (`applyGenerated`), and kept when it is closed.
 */
export interface MonthMeta {
  status: 'draft' | 'closed';
  seed?: number;
  generatedAt?: string;
  hoursAdjust?: Record<PersonId, number>;
}

export interface AppData {
  schemaVersion: 3;
  people: Person[];
  settings: Settings;
  cells: Record<ISODate, Record<PersonId, StoredCell>>;
  /** Doctor's appointments by day and person; a person in it is in `people`. */
  doctor: Record<ISODate, Record<PersonId, DoctorNote>>;
  months: Record<MonthKey, MonthMeta>;
}
