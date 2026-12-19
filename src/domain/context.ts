import { MINUTES_PER_DAY, TAIL_DAYS, addDays, monthDays, tailDays } from './calendar';
import type { DayInfo } from './calendar';
import { workSpan } from './rules/work';
import { withCode } from './cell';
import { Code, codeFromName, isAbsence, isShift, nameOf } from './codes';
import type { CodeInt } from './codes';
import { effectiveWeights } from './rules/weights';
import type {
  AppData,
  ISODate,
  MonthKey,
  Overtime,
  Person,
  PersonId,
  Settings,
  ShiftName,
  WishId,
} from './types';

/**
 * How many days before the tail `EnginePerson.restBefore` looks back on: a week. A shift that began
 * before them ended at least 162 h before the first day of the tail (a night of the day before
 * them ends at 06:00 on their first day), far more than any weekly rest asks for.
 */
export const REST_LOOK_BACK_DAYS = 7;

/** One person as the rule engine sees them in a month. */
export interface EnginePerson {
  id: PersonId;
  /** The hours to reach: active Mon-Fri days times the daily hours, plus the month's adjustment. */
  fpd: number;
  /** 1 on each day of `MonthContext.days` on which the person is in the team, 0 on the others. */
  active: Uint8Array;
  /**
   * The code stored for the person on day 1 of the next month, the day after the last of
   * `MonthContext.days`. It is read only and no cell of the rows: the rules that pair a day with
   * the day after it (M2, M4) read it for the pair that the last day of the month makes, and W4c
   * for the days after a block of nights at the end of the month. It is `Code.EMPTY` when nothing
   * is stored there, and when the person is not in the team on that day.
   */
  nextDay: CodeInt;
  /**
   * The hours stored for the person's whole-day L on each day of `MonthContext.days`: 0 on the
   * other days, and on an L that has none (it counts `Settings.absenceHours`).
   */
  doctorHours: Float64Array;
  /**
   * The P stored for the person on each day of `MonthContext.days`, whatever the code of the cell,
   * or null. Whether it fits the shift of the row is asked where it is read (`workStart`).
   */
  overtime: ReadonlyArray<Overtime | null>;
  /**
   * When the person's last shift on the `REST_LOOK_BACK_DAYS` days before the tail ends, in minutes
   * from midnight of the first day of `MonthContext.days`: 0 or less, or more for a night that ends
   * on that day. Read from the stored cells, like the tail, and no cell of the rows. Null when no
   * shift is stored on those days. The weekly rest (M11) starts the rest before the first shift of
   * the row there.
   */
  restBefore: number | null;
}

/** Everything the rule engine needs about one month, apart from the cells themselves. */
export interface MonthContext {
  month: MonthKey;
  /** The last TAIL_DAYS days of the previous month, then every day of the month. */
  days: DayInfo[];
  /** The index in `days` of day 1 of the month. */
  first: number;
  people: EnginePerson[];
  settings: Settings;
  weights: Record<WishId, number>;
}

/** A month as a grid of codes: one row per person, one column per day of `ctx.days`. */
export interface MonthGrid {
  ctx: MonthContext;
  rows: Uint8Array[];
  /** 1 on each cell the generator must not change and `applyRows` does not write. */
  fixed: Uint8Array[];
  /** The person of each row. */
  personIds: PersonId[];
}

interface Member {
  person: Person;
  active: Uint8Array;
}

const contextDays = (month: MonthKey, settings: Settings): DayInfo[] => [
  ...tailDays(month, settings),
  ...monthDays(month, settings),
];

/**
 * When the last work that person `id` has stored on `dates` ends: a shift, or its P when that ends
 * later. `dates[k]` is the day `k + 1` days before the first day of the tail; the time is in minutes
 * from midnight of that first day. Null if no shift is stored there.
 */
function lastShiftEnd(
  data: AppData,
  id: PersonId,
  dates: readonly ISODate[],
  settings: Settings,
): number | null {
  let last: number | null = null;
  for (let k = 0; k < dates.length; k++) {
    const cell = data.cells[dates[k]]?.[id];
    const code = codeFromName(cell?.code ?? '');
    if (code === null || !isShift(code)) continue;
    const shift = settings.shifts[nameOf(code) as ShiftName];
    const end = -(k + 1) * MINUTES_PER_DAY + workSpan(shift, cell?.overtime)[1];
    if (last === null || end > last) last = end;
  }
  return last;
}

/** Whether the person is in the team on `date`. The first and the last active day count. */
function activeOn(person: Person, date: ISODate): boolean {
  return (
    (person.activeFrom === null || date >= person.activeFrom) &&
    (person.activeTo === null || date <= person.activeTo)
  );
}

/**
 * The people who are in the team on at least one day of the month, in the order of `data.people`,
 * each with the days on which they are. The first and the last active day count as active.
 */
function membersOf(data: AppData, days: DayInfo[]): Member[] {
  const members: Member[] = [];
  for (const person of data.people) {
    const active = Uint8Array.from(days, ({ date }) => (activeOn(person, date) ? 1 : 0));
    if (active.subarray(TAIL_DAYS).includes(1)) members.push({ person, active });
  }
  return members;
}

/**
 * Builds the engine's view of a month from the stored data. The context shares `settings` with
 * `data`, so it must not be edited. A row holds the code of each cell: a cell that holds no code,
 * only a layer such as a note, reads as empty.
 *
 * A cell is fixed when it is a day of the previous month, holds x, an absence or a whole day at the
 * doctor's (L), or lies on a day on which the person is not in the team. Whatever is stored on
 * such a day stays in the row.
 *
 * What is stored for a person on day 1 of the next month goes to `EnginePerson.nextDay`, outside
 * the rows: the month's last day is judged against it, and no move can change it. Of the week
 * before the tail only the end of the person's last shift is kept (`EnginePerson.restBefore`),
 * for the weekly rest.
 *
 * Beside the rows, each person carries what the rules need to know of them: their FPD and the end
 * of their last shift before the tail.
 */
export function buildMonthGrid(data: AppData, month: MonthKey): MonthGrid {
  const { settings } = data;
  const days = contextDays(month, settings);
  const dayAfter = addDays(days[days.length - 1].date, 1);
  const weekBefore = Array.from({ length: REST_LOOK_BACK_DAYS }, (_, k) =>
    addDays(days[0].date, -(k + 1)),
  );
  const adjustments = data.months[month]?.hoursAdjust;
  const people: EnginePerson[] = [];
  const rows: Uint8Array[] = [];
  const fixed: Uint8Array[] = [];

  for (const { person, active } of membersOf(data, days)) {
    const row = new Uint8Array(days.length);
    const locked = new Uint8Array(days.length);
    const doctorHours = new Float64Array(days.length);
    const overtime: Array<Overtime | null> = [];
    let weekdays = 0;
    days.forEach((day, i) => {
      const cell = data.cells[day.date]?.[person.id];
      const code = codeFromName(cell?.code ?? '') ?? Code.EMPTY;
      const inTeam = active[i] === 1;
      row[i] = code;
      if (code === Code.L) doctorHours[i] = cell?.hours ?? 0;
      overtime.push(cell?.overtime ?? null);
      locked[i] =
        !day.inMonth ||
        !inTeam ||
        code === Code.X ||
        code === Code.L ||
        isAbsence(code)
          ? 1
          : 0;
      if (day.inMonth && inTeam && day.weekday < 5) weekdays++;
    });
    const next = activeOn(person, dayAfter) ? data.cells[dayAfter]?.[person.id] : undefined;
    people.push({
      id: person.id,
      fpd: weekdays * settings.fpdHoursPerWeekday + (adjustments?.[person.id] ?? 0),
      active,
      nextDay: codeFromName(next?.code ?? '') ?? Code.EMPTY,
      doctorHours,
      overtime,
      restBefore: lastShiftEnd(data, person.id, weekBefore, settings),
    });
    rows.push(row);
    fixed.push(locked);
  }

  return {
    ctx: {
      month,
      days,
      first: TAIL_DAYS,
      people,
      settings,
      weights: effectiveWeights(settings.wishLevels),
    },
    rows,
    fixed,
    personIds: people.map((p) => p.id),
  };
}

/**
 * Stores `rows` in a copy of `data`: every month cell that is not fixed gets the code in `rows`
 * through `withCode`, so its note stays, and so do a P and HO that still fit the new code; a cell
 * left with nothing is no cell at all. A cell whose code the row keeps is left as it is. `rows` and
 * `fixed` come from `buildMonthGrid(data, month)`, with `rows` changed since. The input is not
 * modified.
 */
export function applyRows(
  data: AppData,
  month: MonthKey,
  rows: Uint8Array[],
  fixed: Uint8Array[],
): AppData {
  const days = contextDays(month, data.settings);
  const members = membersOf(data, days);
  const cells = { ...data.cells };

  for (let i = TAIL_DAYS; i < days.length; i++) {
    const date = days[i].date;
    const day = { ...cells[date] };
    members.forEach(({ person }, p) => {
      if (fixed[p][i] === 1) return;
      const cell = day[person.id];
      const name = nameOf(rows[p][i] as CodeInt);
      if ((cell?.code ?? null) === name) return; // nothing to change: an L keeps its own hours
      const next = withCode(cell, name, data.settings);
      if (next === undefined) delete day[person.id];
      else day[person.id] = next;
    });
    if (Object.keys(day).length > 0) cells[date] = day;
    else delete cells[date];
  }

  return { ...data, cells };
}
