import { clock } from '../../domain/format';

/** The end of the day, 24:00, in minutes from midnight: the latest that a note can end. */
export const END_OF_DAY = 24 * 60;

/**
 * Minutes from midnight as the `HH:MM` that a time box takes: `clock` with the hour padded to two
 * digits. The box has no 24:00, so the end of the day, which a note can have, is shown as 23:59.
 */
export function inputTime(minutes: number): string {
  return clock(Math.min(minutes, END_OF_DAY - 1)).padStart(5, '0');
}

/**
 * The minutes from midnight of the `HH:MM` in a time box, or null for a box with no time of the
 * day in it: nothing, an hour past 23, or minutes past 59. A browser gives nothing for a time
 * that is not one, but a note that the reducer would not store must not be sent to it either.
 */
export function minutesOf(value: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  return match === null ? null : Number(match[1]) * 60 + Number(match[2]);
}
