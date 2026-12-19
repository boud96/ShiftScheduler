import { CODE_NAMES, Code, isAbsence, isNight, isShift, isTwelveShift } from '../codes';
import { overtimeStart } from '../cell';
import type { MonthContext } from '../context';
import type { ShiftName } from '../types';
import { afterNights, beforeNights } from './nights';
import { personMusts } from './personMusts';
import { personWishes } from './personWishes';
import { runMusts, weeklyRest } from './restMusts';
import type { PersonStats, Sink } from './types';

/**
 * Counts the month days of `row`, the cells of person `p`, into `stats`. The previous month's tail
 * is not counted. A P that fits its shift adds its hours, a whole-day L its own hours (or
 * `absenceHours`). A shift on a day outside the person's time in the team counts like any other. A
 * shift of any code on a Saturday or a Sunday counts in `weekend`, whatever the type of the day.
 */
function countMonth(ctx: MonthContext, p: number, row: Uint8Array, stats: PersonStats): void {
  const { days, first } = ctx;
  const { shifts, absenceHours } = ctx.settings;
  const person = ctx.people[p];
  const { perShift } = stats;
  let hours = 0;
  let twelve = 0;
  let nights = 0;
  let weekend = 0;

  for (let i = first; i < days.length; i++) {
    const code = row[i];
    if (isShift(code)) {
      const shift = shifts[CODE_NAMES[code] as ShiftName];
      hours += shift.hours;
      const o = person.overtime[i];
      if (o !== null && overtimeStart(shift, o) !== null) hours += (o.to - o.from) / 60;
      if (isNight(code)) nights++;
      if (days[i].weekday >= 5) weekend++;
      if (isTwelveShift(code)) {
        twelve++;
      } else {
        perShift[code - Code.R1]++;
      }
    } else if (code === Code.L) {
      hours += person.doctorHours[i] || absenceHours;
    } else if (isAbsence(code)) {
      hours += absenceHours;
    }
  }

  stats.hours = hours;
  stats.twelve = twelve;
  stats.nights = nights;
  stats.weekend = weekend;
}

/**
 * The score and the stats of person `p`, whose cells are `row` (the 7 tail days, then the month).
 * Every finding goes to `sink`, if there is one. The generator calls this millions of times with
 * no sink: then nothing is created but the result, and no message text is built.
 */
export function evaluatePerson(
  ctx: MonthContext,
  p: number,
  row: Uint8Array,
  sink?: Sink,
): { score: number; stats: PersonStats } {
  const stats: PersonStats = {
    hours: 0,
    twelve: 0,
    nights: 0,
    weekend: 0,
    perShift: [0, 0, 0, 0, 0],
    mustUnits: 0,
  };
  countMonth(ctx, p, row, stats);
  const score =
    personMusts(ctx, p, row, stats, sink) +
    runMusts(ctx, p, row, stats, sink) +
    weeklyRest(ctx, p, row, stats, sink) +
    afterNights(ctx, p, row, stats, sink) +
    personWishes(ctx, p, stats, sink) +
    beforeNights(ctx, p, row, sink);
  return { score, stats };
}
