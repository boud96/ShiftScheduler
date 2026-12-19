import { MINUTES_PER_DAY, addDays } from '../calendar';
import { CODE_NAMES, Code, isAbsence, isNight, isShift } from '../codes';
import type { EnginePerson, MonthContext } from '../context';
import { fmtH, shortDate } from '../format';
import { reportMust, reportWarning } from './report';
import type { PersonStats, Sink } from './types';
import { BELOW_FPD, HARD, WARNING } from './weights';
import { workEnd, workStart } from './work';

/** A shortfall this small (in hours) is rounding noise in the sum of the hours, not a shortfall. */
const FPD_TOLERANCE = 1e-9;

/**
 * Whether a person who has `hours` in the month is below their FPD, as M6 judges it: not by the
 * rounding error of a sum. Whoever asks the same question (the repair, the totals) asks it here.
 */
export function isBelowFpd(person: Pick<EnginePerson, 'fpd'>, hours: number): boolean {
  return person.fpd - hours > FPD_TOLERANCE;
}

/** The rest between two shifts that § 90 of the Labour Code asks for, in minutes: 11 h (M2). */
export const MIN_REST_MINUTES = 660;
/**
 * The shortest rest between two shifts that § 90 allows, in minutes: 8 h, and only when the next
 * rest makes up the cut (M2).
 */
export const SHORTEST_REST_MINUTES = 480;
/**
 * The rest after a shift that no shift follows on the next day, or that the stored days end with:
 * it is not measured, and it is long.
 */
const LONG_REST = Infinity;

/**
 * The minutes of rest between shift `a` on day `i - 1` and shift `b` on day `i` of person `p`: from
 * the end of the work of the one to the start of the work of the other, a P counting as work
 * (`workStart`, `workEnd`). Work that overlaps leaves no rest, 0. M2 measures every rest here.
 */
function restBetween(ctx: MonthContext, p: number, a: number, b: number, i: number): number {
  const start = workStart(ctx, p, b, i);
  const end = workEnd(ctx, p, a, i - 1);
  return Math.max(0, MINUTES_PER_DAY + start - end);
}

/**
 * The rest after shift `b` on day `i`, before code `c` on the day after it: LONG_REST when `c` is no
 * shift (an empty day, x, an absence) or nothing is stored for that day.
 */
function restAfter(ctx: MonthContext, p: number, b: number, c: number, i: number): number {
  return isShift(c) ? restBetween(ctx, p, b, c, i + 1) : LONG_REST;
}

/**
 * Rule M2 on shift `b` on day `i` after shift `a` on the day before, `c` being the code of the day
 * after `b`: what it costs, 0 for no finding. A rest of MIN_REST_MINUTES (11 h) or more costs
 * nothing. One of SHORTEST_REST_MINUTES (8 h) or more is a warning, WARNING, when the next rest
 * (the one after `b`) makes up the cut: it lasts at least 22 h minus this rest. Any other rest is
 * red, HARD.
 */
function restPenalty(
  ctx: MonthContext,
  p: number,
  a: number,
  b: number,
  c: number,
  i: number,
): number {
  const rest = restBetween(ctx, p, a, b, i);
  if (rest >= MIN_REST_MINUTES) return 0;
  if (
    rest >= SHORTEST_REST_MINUTES &&
    restAfter(ctx, p, b, c, i) >= 2 * MIN_REST_MINUTES - rest
  ) {
    return WARNING;
  }
  return HARD;
}

/**
 * The text of M2's finding after the shifts it names, for the `penalty` that `restPenalty` gave the
 * same codes. A warning quotes the next rest, unless it was not measured.
 */
function restMessage(
  ctx: MonthContext,
  p: number,
  a: number,
  b: number,
  c: number,
  i: number,
  penalty: number,
): string {
  const rest = restBetween(ctx, p, a, b, i);
  const hours = fmtH(rest / 60);
  if (penalty === WARNING) {
    const next = restAfter(ctx, p, b, c, i);
    const measured = next === LONG_REST ? '' : ` (${fmtH(next / 60)} h)`;
    return `zkrácený odpočinek ${hours} h, vyrovnaný dalším${measured}`;
  }
  if (rest < SHORTEST_REST_MINUTES) {
    return `jen ${hours} h odpočinku (min. ${fmtH(SHORTEST_REST_MINUTES / 60)} h)`;
  }
  const least = fmtH(MIN_REST_MINUTES / 60);
  return `jen ${hours} h odpočinku a další ho nevyrovná (min. ${least} h)`;
}

/** Hands a finding of M2 to the sink at the level of its penalty: HARD is red, WARNING amber. */
function reportRest(sink: Sink, p: number, days: number[], message: string, penalty: number): void {
  if (penalty === HARD) reportMust(sink, 'M2', p, days, message, penalty);
  else reportWarning(sink, 'M2', p, days, message, penalty);
}

/**
 * Rules M2, M4, M6 and M12 for person `p`, whose month `row` has been counted into `stats` already
 * (M6 reads `hours`, M12 `weekend`). Adds the person's must units to `stats.mustUnits` and returns
 * their score. M4 and M6 are red; M12 is a warning, which adds no must unit; M2 is red or a
 * warning, as `restPenalty` tells.
 *
 * Rules that look at two days read the last tail day for day 1, but only a finding that touches a
 * day of the month counts. They read the day after the month too, for the pair that its last day
 * makes: what is stored for the person on day 1 of the next month (`EnginePerson.nextDay`). That
 * day is outside the row, so such a finding is on the last day alone. M2 reads the day after its
 * pair as well, for the next rest; the one after the day after the month is not measured, so it
 * counts as made up (ruling R26). Without a `sink` no array, string or closure is created: every
 * one below sits inside an `if (sink !== undefined)`.
 */
export function personMusts(
  ctx: MonthContext,
  p: number,
  row: Uint8Array,
  stats: PersonStats,
  sink?: Sink,
): number {
  const { days, first, settings } = ctx;
  const person = ctx.people[p];
  let score = 0;
  let units = 0;

  for (let i = first; i < days.length; i++) {
    const b = row[i];
    const a = row[i - 1];

    if (isShift(b)) {
      // M2: rest between a shift and the shift of the next day, and the rest after that one, which
      // may make up a short one. The last day is followed by what is stored for the day after it.
      if (isShift(a)) {
        const c = i + 1 < days.length ? row[i + 1] : person.nextDay;
        const penalty = restPenalty(ctx, p, a, b, c, i);
        if (penalty > 0) {
          score += penalty;
          if (penalty === HARD) units++;
          if (sink !== undefined) {
            const message =
              `${CODE_NAMES[b]} hned po ${CODE_NAMES[a]}: ` + restMessage(ctx, p, a, b, c, i, penalty);
            reportRest(sink, p, [i - 1, i], message, penalty);
          }
        }
      }
    } else if (isNight(a) && (b === Code.X || b === Code.L || isAbsence(b))) {
      // M4: a night ends in the morning of the next day, which must not be a request, an absence
      // or a whole-day Lékař.
      // `breaksHardMust` (generator/moves.ts) re-implements this rule and must change with it.
      score += HARD;
      units++;
      if (sink !== undefined) {
        const message = `noční ${CODE_NAMES[a]} končí ráno v den, kdy je ${CODE_NAMES[b]}`;
        reportMust(sink, 'M4', p, [i - 1, i], message, HARD);
      }
    }
  }

  // The last day and the day after the month, which is no cell of the row: the same two rules as
  // above. Most often nothing is stored there, and it costs one comparison.
  const last = days.length - 1;
  const end = row[last];
  const next = person.nextDay;
  if (isShift(next)) {
    // M2, as above: a shift on the last day, a shift stored for the day after. The rest after that
    // shift lies past the stored days: it is not measured (ruling R26).
    if (isShift(end)) {
      const penalty = restPenalty(ctx, p, end, next, Code.EMPTY, days.length);
      if (penalty > 0) {
        score += penalty;
        if (penalty === HARD) units++;
        if (sink !== undefined) {
          const message =
            `${CODE_NAMES[next]} ${shortDate(addDays(days[last].date, 1))} ` +
            `hned po ${CODE_NAMES[end]}: ` +
            restMessage(ctx, p, end, next, Code.EMPTY, days.length, penalty);
          reportRest(sink, p, [last], message, penalty);
        }
      }
    }
  } else if (isNight(end) && (next === Code.X || next === Code.L || isAbsence(next))) {
    // M4, as above: the night of the last day ends on the morning of a request, an absence or a
    // whole-day Lékař.
    score += HARD;
    units++;
    if (sink !== undefined) {
      const message =
        `noční ${CODE_NAMES[end]} končí ráno ${shortDate(addDays(days[last].date, 1))}, ` +
        `kdy je ${CODE_NAMES[next]}`;
      reportMust(sink, 'M4', p, [last], message, HARD);
    }
  }

  // M6: hours at least the person's FPD, BELOW_FPD for each hour short.
  if (isBelowFpd(person, stats.hours)) {
    const short = person.fpd - stats.hours;
    score += BELOW_FPD * short;
    units++;
    if (sink !== undefined) {
      const had = `${fmtH(stats.hours)} h z ${fmtH(person.fpd)} h`;
      reportMust(sink, 'M6', p, [], `${had}: chybí ${fmtH(short)} h do FPD`, BELOW_FPD * short);
    }
  }

  // M12, a warning: at least `minWeekendShifts` shifts of any code on the Saturdays, Sundays and
  // public holidays of the month, WARNING for each one short. The minimum is the same for
  // everyone: neither leave nor a maximum of 12-hour shifts lowers it. The finding names no day.
  const { minWeekendShifts } = settings;
  const weekendShort = minWeekendShifts - stats.weekend;
  if (weekendShort > 0) {
    score += WARNING * weekendShort;
    if (sink !== undefined) {
      const message = `víkendových směn: ${stats.weekend} (min. ${minWeekendShifts})`;
      reportWarning(sink, 'M12', p, [], message, WARNING * weekendShort);
    }
  }

  stats.mustUnits += units;
  return score;
}
