import type { MonthContext } from '../context';
import { fmtH } from '../format';
import { reportWarning } from './report';
import type { PersonStats, Sink } from './types';
import { OVERTIME_PER_HOUR } from './weights';

/**
 * Overtime this small (in hours) is rounding noise in the sum of the hours, not overtime. M6 has
 * the same tolerance for a shortfall.
 */
const OVERTIME_TOLERANCE = 1e-9;

/**
 * W1 for person `p`, a warning: the hours above the person's FPD, each at the weight of W1 in
 * `OVERTIME_PER_HOUR`. The month has been counted into `stats` already (W1 reads `hours`). Returns
 * the score; the must units in `stats` are left alone. The penalty is carried by the finding, so
 * that the findings add up to the score.
 *
 * Without a `sink` no string is built: the text sits inside an `if (sink !== undefined ...)`.
 */
export function personWishes(
  ctx: MonthContext,
  p: number,
  stats: PersonStats,
  sink?: Sink,
): number {
  const over = stats.hours - ctx.people[p].fpd;
  if (over <= OVERTIME_TOLERANCE) return 0;
  const penalty = over * OVERTIME_PER_HOUR;
  if (sink !== undefined) {
    reportWarning(sink, 'W1', p, [], `přesčas ${fmtH(over)} h`, penalty);
  }
  return penalty;
}
