import { CODE_NAMES, isShift } from '../codes';
import type { MonthContext } from '../context';
import { overtimeStart } from '../cell';
import type { Overtime, ShiftName, ShiftTime } from '../types';

/**
 * The start and the end of each shift code in the settings of a month context, in minutes from
 * midnight of the day the shift starts: entry `2 * code` is the start, `2 * code + 1` the end.
 * Read from a table, they cost the rules no lookup by name. They are worked out once per context,
 * which, like the rest table of the moves, must not be edited.
 */
const SHIFT_TIMES = new WeakMap<MonthContext, Float64Array>();

export function shiftTimes(ctx: MonthContext): Float64Array {
  let times = SHIFT_TIMES.get(ctx);
  if (times === undefined) {
    times = new Float64Array(2 * CODE_NAMES.length);
    for (let code = 0; code < CODE_NAMES.length; code++) {
      if (!isShift(code)) continue;
      const { start, end } = ctx.settings.shifts[CODE_NAMES[code] as ShiftName];
      times[2 * code] = start;
      times[2 * code + 1] = end;
    }
    SHIFT_TIMES.set(ctx, times);
  }
  return times;
}

/**
 * The start and the end of the work of a shift with its P, in minutes from midnight of the day the
 * shift starts: from the earlier start to the later end. A P that overlaps the shift (or none) is
 * no work: the shift's own times.
 */
export function workSpan(shift: ShiftTime, p: Overtime | null | undefined): [number, number] {
  if (p === null || p === undefined) return [shift.start, shift.end];
  const start = overtimeStart(shift, p);
  if (start === null) return [shift.start, shift.end];
  const end = start + (p.to - p.from);
  return [Math.min(shift.start, start), Math.max(shift.end, end)];
}

/** The P stored for person `p` on day `i` of the row; the day after the month has none. */
function overtimeOn(ctx: MonthContext, p: number, i: number): Overtime | null {
  return i < ctx.days.length ? ctx.people[p].overtime[i] : null;
}

/**
 * When the work of shift `code` on day `i` starts for person `p`, in minutes from midnight of day
 * `i`: the start of the shift, or of the P stored on that day when it fits the shift and comes
 * earlier. `code` is a shift code.
 */
export function workStart(ctx: MonthContext, p: number, code: number, i: number): number {
  const start = shiftTimes(ctx)[2 * code];
  const o = overtimeOn(ctx, p, i);
  if (o === null) return start;
  return workSpan(ctx.settings.shifts[CODE_NAMES[code] as ShiftName], o)[0];
}

/** When that work ends, in minutes from midnight of day `i`: see `workStart`. */
export function workEnd(ctx: MonthContext, p: number, code: number, i: number): number {
  const end = shiftTimes(ctx)[2 * code + 1];
  const o = overtimeOn(ctx, p, i);
  if (o === null) return end;
  return workSpan(ctx.settings.shifts[CODE_NAMES[code] as ShiftName], o)[1];
}
