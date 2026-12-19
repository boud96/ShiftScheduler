import type { DayInfo } from './calendar';
import { codeFromName, isTwelveShift } from './codes';
import type { StoredCell } from './types';

/**
 * Whether `cell`, the cell of a person on `day`, is a claimed holiday shift: an R12 or N12 that is
 * pinned, on a public holiday. Before a quarter the team lead asks who wants which holiday and
 * enters that shift for that person, and a shift entered by hand is pinned, so the pin is the
 * claim. A claimed shift is extra: it counts toward neither the minimum of weekend shifts nor the
 * maximum of 12-hour shifts.
 *
 * A holiday on a Saturday or a Sunday is claimed the same way. It is the public holiday that
 * counts (`day.holiday`), not the type of the day, which the settings can override.
 */
export function isClaimed(cell: StoredCell | undefined, day: DayInfo): boolean {
  if (cell === undefined || cell.pinned !== true || !day.holiday) return false;
  const code = codeFromName(cell.code);
  return code !== null && isTwelveShift(code);
}
