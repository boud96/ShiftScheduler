import { Code, isNight, isShift } from '../codes';
import type { MonthContext } from '../context';
import { reportMust, reportWarning } from './report';
import type { PersonStats, Sink } from './types';
import { HARD } from './weights';

// The rules of the days around a block of nights: N or N12 on days in a row (spec §4.3.2). A day
// off is any day without a shift: empty, a request or an absence.

/**
 * The code of day `i` of `row`, which holds the tail and the month: `next` (the code stored for
 * day 1 of the next month) on day `n`, the day after the month, and no shift after it, where
 * nothing is stored.
 */
function codeOn(row: Uint8Array, n: number, next: number, i: number): number {
  return i < n ? row[i] : i === n ? next : Code.EMPTY;
}

/**
 * W4c for person `p`, red: the day the last night of a block ends and the day after it hold no
 * shift. With the last night of a block on day e:
 *
 * - a shift on e + 1, the morning the block ends, is `po nočních žádný den volna (min. 2)` on days
 *   e and e + 1;
 * - else a shift on e + 2 is `po nočních jen 1 den volna (min. 2)` on days e, e + 1 and e + 2.
 *
 * Each finding costs HARD and a must unit, which it adds to `stats.mustUnits`; returns the score.
 *
 * The blocks are read over the tail, the month and the day after the month, day `n`: what is
 * stored for the person on day 1 of the next month (`EnginePerson.nextDay`). That day is read as
 * the first day off after a block that ends on the last day of the month; the second is not stored,
 * and not checked (ruling R26). Day `n` is no cell of the row, so no finding names it. A finding
 * counts if one of its days is a day of the month: what lies in the previous month alone was
 * judged with that month.
 *
 * Without a `sink` no array or closure is created.
 */
export function afterNights(
  ctx: MonthContext,
  p: number,
  row: Uint8Array,
  stats: PersonStats,
  sink?: Sink,
): number {
  const { first } = ctx;
  const n = ctx.days.length;
  const next = ctx.people[p].nextDay;
  let units = 0;

  let s = 0;
  while (s <= n) {
    if (!isNight(codeOn(row, n, next, s))) {
      s++;
      continue;
    }
    let e = s;
    while (e < n && isNight(codeOn(row, n, next, e + 1))) e++;

    // A block that goes on to day n is followed by days that hold nothing: e + 1 and e + 2 are
    // days of the row or day n whenever they hold a shift.
    if (isShift(codeOn(row, n, next, e + 1))) {
      if (e + 1 >= first) {
        units++;
        if (sink !== undefined) {
          const days = e + 1 < n ? [e, e + 1] : [e];
          reportMust(sink, 'W4c', p, days, 'po nočních žádný den volna (min. 2)', HARD);
        }
      }
    } else if (isShift(codeOn(row, n, next, e + 2)) && e + 2 >= first) {
      units++;
      if (sink !== undefined) {
        const days = e + 2 < n ? [e, e + 1, e + 2] : [e, e + 1];
        reportMust(sink, 'W4c', p, days, 'po nočních jen 1 den volna (min. 2)', HARD);
      }
    }

    s = e + 1;
  }

  stats.mustUnits += units;
  return HARD * units;
}

/**
 * W4b for person `p`, a warning: the day before the first night of a block holds a shift. Two days
 * off before nights are best, and one is enough, so only the day before is judged: a shift there
 * is `před nočními chybí den volna` on that day and the first night. Each finding costs the weight
 * of W4b in `ctx.weights`, and adds no must unit; returns the score. With the wish switched off
 * (weight 0) nothing is listed.
 *
 * It judges the blocks whose first night is a day of the month, reading the tail for the day
 * before day 1. A block that began in the previous month was judged with that month.
 *
 * Without a `sink` no array or closure is created.
 */
export function beforeNights(ctx: MonthContext, p: number, row: Uint8Array, sink?: Sink): number {
  const n = ctx.days.length;
  const weight = ctx.weights.W4b;
  let score = 0;
  for (let s = ctx.first; s < n; s++) {
    const before = row[s - 1];
    if (!isNight(row[s]) || !isShift(before) || isNight(before)) continue;
    score += weight;
    if (sink !== undefined && weight > 0) {
      reportWarning(sink, 'W4b', p, [s - 1, s], 'před nočními chybí den volna', weight);
    }
  }
  return score;
}
