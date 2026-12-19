import { addMonths, monthDays } from './calendar';
import type { DayInfo } from './calendar';
import { Code, codeFromName, isNight, isShift, isTwelveShift } from './codes';
import type { AppData, FairnessCounts, MonthKey, PersonId, StoredCell } from './types';

const noCounts = (): FairnessCounts => ({ twelve: 0, nights: 0, holidayTwelve: 0, festive: 0 });

/** The most months the fairness history looks back over, whatever `fairnessWindowMonths` says. */
const MAX_LOOK_BACK = 24;

/** The sum of two sets of counts, field by field. */
export function addCounts(a: FairnessCounts, b: FairnessCounts): FairnessCounts {
  return {
    twelve: a.twelve + b.twelve,
    nights: a.nights + b.nights,
    holidayTwelve: a.holidayTwelve + b.holidayTwelve,
    festive: a.festive + b.festive,
  };
}

/**
 * Whether `cell`, the cell of a person on `day`, is a claimed holiday shift: an R12 or N12 that is
 * pinned, on a public holiday. Before a quarter the team lead asks who wants which holiday and
 * enters that shift for that person, and a shift entered by hand is pinned, so the pin is the
 * claim. A claimed shift is extra: it counts toward neither the minimum of weekend shifts nor the
 * maximum of 12-hour shifts, and not as a 12-hour shift in the fairness counts.
 *
 * A holiday on a Saturday or a Sunday is claimed the same way. It is the public holiday that
 * counts (`day.holiday`), not the type of the day, which the settings can override.
 */
export function isClaimed(cell: StoredCell | undefined, day: DayInfo): boolean {
  if (cell === undefined || cell.pinned !== true || !day.holiday) return false;
  const code = codeFromName(cell.code);
  return code !== null && isTwelveShift(code);
}

/**
 * The counts that W7 balances, for one person over the days of `month`, read from the cells stored
 * for it, whatever the status of the month (`historyCounts` decides which months to ask for):
 *
 * - `twelve`: R12 and N12, but not a claimed holiday shift;
 * - `nights`: N and N12;
 * - `holidayTwelve`: R12 and N12 on a public holiday, claimed or not;
 * - `festive`: a shift of any kind on a festive day.
 *
 * Like the counts of a month being planned, they take every stored shift of the month, whether or
 * not the person was in the team that day.
 */
export function monthCounts(data: AppData, month: MonthKey, personId: PersonId): FairnessCounts {
  const counts = noCounts();
  for (const day of monthDays(month, data.settings)) {
    const cell = data.cells[day.date]?.[personId];
    const code = codeFromName(cell?.code ?? '') ?? Code.EMPTY;
    if (!isShift(code)) continue;
    if (day.festive) counts.festive++;
    if (isNight(code)) counts.nights++;
    if (isTwelveShift(code)) {
      if (day.holiday) counts.holidayTwelve++;
      if (!isClaimed(cell, day)) counts.twelve++;
    }
  }
  return counts;
}

/**
 * What the person has already worked, as far as W7 is concerned, when `month` is planned: the sum
 * of `monthCounts` over the planned months among the `settings.fairnessWindowMonths` months before
 * `month`. The window is at most 24 months, whatever the setting says, and 0 or less means none. A
 * setting that is no number, which only a hand-edited file holds, counts as JavaScript reads it as
 * a number: `"6"` as 6, and `"six"` as none.
 *
 * A planned month is one with a record in `data.months`: the app writes it when it generates a
 * month, and a closed month has one too. A draft counts as much as a closed month. A month without
 * a record does not count, whatever its cells hold: it holds requests, or only the last days of an
 * earlier month entered as context (the December tail of a January). The starting counts of the
 * person stand for what came before the first planned month of the file, and most likely cover
 * those days, so counting them again would count them twice. The starting counts are not in the
 * result.
 */
export function historyCounts(data: AppData, month: MonthKey, personId: PersonId): FairnessCounts {
  const lookBack = Math.min(Math.max(data.settings.fairnessWindowMonths, 0), MAX_LOOK_BACK);
  let total = noCounts();
  for (let back = 1; back <= lookBack; back++) {
    const earlier = addMonths(month, -back);
    if (!Object.hasOwn(data.months, earlier)) continue;
    total = addCounts(total, monthCounts(data, earlier, personId));
  }
  return total;
}
