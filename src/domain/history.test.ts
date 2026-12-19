import { describe, it, expect } from 'vitest';
import { monthDays, monthOf } from './calendar';
import type { DayInfo } from './calendar';
import { defaultSettings } from './defaults';
import { isClaimed } from './history';
import type { CodeName, ISODate, StoredCell } from './types';

/** The day `date` as the calendar describes it, with `dayTypeOverrides` of the settings. */
function dayOf(date: ISODate, overrides: Record<ISODate, 'weekday' | 'twelve'> = {}): DayInfo {
  const settings = { ...defaultSettings(), dayTypeOverrides: overrides };
  return monthDays(monthOf(date), settings).find((day) => day.date === date) as DayInfo;
}

describe('isClaimed', () => {
  const pinned = (code: CodeName): StoredCell => ({ code, pinned: true });

  it.each<[string, StoredCell, ISODate]>([
    ['a pinned R12 on a holiday', pinned('R12'), '2027-01-01'],
    ['a pinned N12 on a holiday', pinned('N12'), '2027-01-01'],
    ['a pinned R12 on a holiday that is a Saturday', pinned('R12'), '2027-05-08'],
    ['a pinned N12 on Christmas Day', pinned('N12'), '2027-12-25'],
  ])('is true for %s', (_what, cell, date) => {
    expect(isClaimed(cell, dayOf(date))).toBe(true);
  });

  it.each<[string, StoredCell | undefined, ISODate]>([
    ['an R12 on a holiday that is not pinned', { code: 'R12' }, '2027-01-01'],
    ['an R12 on a holiday with pinned: false', { code: 'R12', pinned: false }, '2027-01-01'],
    ['a pinned R12 on a plain Saturday', pinned('R12'), '2027-01-02'],
    ['a pinned N12 on a plain Sunday', pinned('N12'), '2027-01-03'],
    ['a pinned R12 on a plain weekday', pinned('R12'), '2027-01-05'],
    ['a pinned R1 on a holiday', pinned('R1'), '2027-01-01'],
    ['a pinned N on a holiday', pinned('N'), '2027-01-01'],
    ['a pinned vacation day on a holiday', pinned('DOV'), '2027-01-01'],
    ['a pinned request on a holiday', pinned('x'), '2027-01-01'],
    ['no cell on a holiday', undefined, '2027-01-01'],
  ])('is false for %s', (_what, cell, date) => {
    expect(isClaimed(cell, dayOf(date))).toBe(false);
  });

  it('goes by the public holiday, not by the type of the day', () => {
    // a plain Tuesday made a 12-hour day is no holiday; a holiday made a weekday is still one
    expect(isClaimed(pinned('R12'), dayOf('2027-01-05', { '2027-01-05': 'twelve' }))).toBe(false);
    expect(isClaimed(pinned('R12'), dayOf('2027-01-01', { '2027-01-01': 'weekday' }))).toBe(true);
  });
});
