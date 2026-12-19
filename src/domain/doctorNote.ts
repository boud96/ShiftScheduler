import { MINUTES_PER_DAY } from './calendar';
import type { DoctorNote } from './types';

/**
 * Whether `value` is a doctor's note as the save file keeps one: whole minutes from midnight, with
 * `0 <= from < to <= 1440`. The app stores only such notes and `parseSaveFile` refuses a file that
 * holds another, so both ask here: a note that the app stored and its parser refused would make
 * the whole file refuse to open.
 */
export function isDoctorNote(value: unknown): value is DoctorNote {
  if (typeof value !== 'object' || value === null) return false;
  const { from, to } = value as { from?: unknown; to?: unknown };
  return (
    typeof from === 'number' &&
    typeof to === 'number' &&
    Number.isInteger(from) &&
    Number.isInteger(to) &&
    from >= 0 &&
    from < to &&
    to <= MINUTES_PER_DAY
  );
}
