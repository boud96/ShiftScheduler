import { CODE_NAMES, Code, isNight, isShift } from '../codes';
import type { MonthContext } from '../context';
import { fmtH } from '../format';
import type { WishId } from '../types';
import type { PersonStats, Sink } from './types';

/**
 * Overtime this small (in hours) is rounding noise in the sum of the hours, not overtime. M6 has
 * the same tolerance for a shortfall.
 */
const OVERTIME_TOLERANCE = 1e-9;

/** Hands a finding of a wish to the sink. Call it only when there is a sink. */
function report(
  sink: Sink,
  rule: WishId,
  person: number,
  days: number[],
  message: string,
  penalty: number,
): void {
  sink({ rule, severity: 'wish', person, days, message, penalty });
}

/** W1: the hours above the person's FPD. */
function overtime(ctx: MonthContext, p: number, stats: PersonStats, sink?: Sink): number {
  const over = stats.hours - ctx.people[p].fpd;
  if (over <= OVERTIME_TOLERANCE) return 0;
  const penalty = over * ctx.weights.W1;
  if (sink !== undefined && penalty > 0) {
    report(sink, 'W1', p, [], `přesčas ${fmtH(over)} h`, penalty);
  }
  return penalty;
}

/** W4b: the shifts that suit the day before the day off before nights. */
function suitsBeforeNights(code: number): boolean {
  return code === Code.R2 || code === Code.O20 || code === Code.O;
}

/** Whether `code` may follow the one day off after nights: O20, O, or a shift the person chose. */
function mayFollowNights(code: number, afterNights: readonly string[]): boolean {
  if (code === Code.O20 || code === Code.O) return true;
  const name = CODE_NAMES[code];
  for (let k = 0; k < afterNights.length; k++) {
    if (afterNights[k] === name) return true;
  }
  return false;
}

/**
 * W4b and W4c for every run of nights (N and N12, one after the other). A run that began in the
 * previous month counts its days there. W4b judges a run that starts in the month, W4c one by the
 * shift after it, if that is a day of the month. W4b reads two days back from the start of a run,
 * which the tail of the previous month always has.
 */
function nightRuns(ctx: MonthContext, p: number, row: Uint8Array, sink?: Sink): number {
  const { first } = ctx;
  const { W4b, W4c } = ctx.weights;
  const afterNights = ctx.people[p].prefs.afterNights;
  const last = ctx.days.length - 1;
  let score = 0;

  let s = 0;
  while (s <= last) {
    if (!isNight(row[s])) {
      s++;
      continue;
    }
    let e = s;
    while (e < last && isNight(row[e + 1])) e++;

    // W4b: the day before the nights should be off, and the shift before that R2, O20 or O
    if (s >= first) {
      const before = row[s - 2];
      if (isShift(row[s - 1])) {
        const penalty = 2 * W4b;
        score += penalty;
        if (sink !== undefined && penalty > 0) {
          report(sink, 'W4b', p, [s - 1, s], 'před nočními chybí den volna', penalty);
        }
      } else if (isShift(before) && !suitsBeforeNights(before)) {
        const penalty = W4b;
        score += penalty;
        if (sink !== undefined && penalty > 0) {
          const message = `před nočními ${CODE_NAMES[before]} (lépe R2, O20 nebo O)`;
          report(sink, 'W4b', p, [s - 2, s - 1, s], message, penalty);
        }
      }
    }

    // W4c: after the nights 2 days off are best; with only 1 day off the next shift should be mild.
    // A shift right after the nights is M2's business, and with no shift in the row there is
    // nothing to judge.
    const next = e + 2;
    if (next >= first && next <= last && !isShift(row[e + 1]) && isShift(row[next])) {
      const mild = mayFollowNights(row[next], afterNights);
      const penalty = (mild ? 1 : 2) * W4c;
      score += penalty;
      if (sink !== undefined && penalty > 0) {
        const message = mild
          ? 'po nočních jen 1 den volna'
          : `po nočních jen 1 den volna a pak ${CODE_NAMES[row[next]]}`;
        report(sink, 'W4c', p, [e, e + 1, next], message, penalty);
      }
    }

    s = e + 1;
  }
  return score;
}

/**
 * Wishes W1, W4b and W4c for person `p`, whose month `row` has been counted into `stats` already
 * (W1 reads `hours`). Each unit costs the weight of its wish in `ctx.weights`. Returns
 * the person's score; the must units in `stats` are left alone.
 *
 * Rules that look at several days read the 7 days before the month, so that a run that began there
 * counts its days there. A finding is scored and reported only if its last day is a day of the
 * month: what lies wholly in the previous month was judged with that month. "The last day of the
 * month" is the last index of `ctx.days`; a row is as long.
 *
 * Without a `sink` no array, string or closure is created: every one in this file sits inside an
 * `if (sink !== undefined ...)`. A wish whose penalty is 0 (switched off) is not reported. Every
 * other penalty is carried by a finding, so that the findings add up to the score.
 */
export function personWishes(
  ctx: MonthContext,
  p: number,
  row: Uint8Array,
  stats: PersonStats,
  sink?: Sink,
): number {
  return overtime(ctx, p, stats, sink) + nightRuns(ctx, p, row, sink);
}
