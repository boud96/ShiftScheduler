import { describe, expect, it } from 'vitest';
import {
  DOCTOR_HOURS,
  NOTE_MAX,
  isDoctorHours,
  isOvertime,
  overtimeSide,
  overtimeStart,
  withCode,
} from './cell';
import { defaultSettings } from './defaults';
import type { CodeName, Overtime, ShiftTime, StoredCell } from './types';

const s = defaultSettings();
const { R1, N, N12, R12 } = s.shifts;
const P = (from: number, to: number): Overtime => ({ from, to });

describe('the limits of a cell', () => {
  it('has a note of up to 200 characters, and a Lékař of 0,25 to 12 h by 0,25 h', () => {
    expect(NOTE_MAX).toBe(200);
    expect(DOCTOR_HOURS).toEqual({ min: 0.25, max: 12, step: 0.25 });
  });
});

describe('isOvertime', () => {
  it.each([P(0, 15), P(840, 960), P(1425, 1440), P(0, 1440)])(
    'takes a P in quarter hours of one day: %o',
    (p) => expect(isOvertime(p)).toBe(true),
  );
  it.each<[string, unknown]>([
    ['a start off the quarter hours', P(850, 960)],
    ['an end off the quarter hours', P(840, 965)],
    ['an end before the start', P(960, 840)],
    ['an end at the start', P(840, 840)],
    ['a start before midnight', P(-15, 60)],
    ['an end past the day', P(1380, 1455)],
    ['a start at the end of the day', P(1440, 1455)],
    ['a part of a minute', P(840.5, 960)],
    ['no number', P(Number.NaN, 960)],
    ['a time as text', { from: '840', to: 960 }],
    ['no end', { from: 840 }],
    ['null', null],
    ['an array', [840, 960]],
    ['text', 'P 14-16'],
  ])('refuses %s', (_what, value) => expect(isOvertime(value)).toBe(false));
});

describe('isDoctorHours', () => {
  it.each([0.25, 1, 4, 7.5, 11.75, 12])('takes %s h', (hours) => {
    expect(isDoctorHours(hours)).toBe(true);
  });
  it.each<[string, unknown]>([
    ['none', 0],
    ['less than a quarter', 0.2],
    ['more than 12', 12.25],
    ['12,5', 12.5],
    ['a step that is no quarter', 1.1],
    ['a negative number', -1],
    ['no number', Number.NaN],
    ['infinity', Number.POSITIVE_INFINITY],
    ['text', '4'],
    ['null', null],
  ])('refuses %s', (_what, value) => expect(isDoctorHours(value)).toBe(false));
});

describe('a P by its shift', () => {
  it.each<[ShiftTime, Overtime, 'before' | 'after' | null]>([
    [R1, P(840, 960), 'after'], [R1, P(300, 360), 'before'], [R1, P(780, 900), null],
    [N, P(360, 480), 'after'], [N, P(600, 720), 'after'], [N, P(690, 750), 'before'], // past noon: the night's own day
    [N, P(1200, 1320), 'before'], [N, P(300, 420), null], // the night lasts until 6:00
  ])('places a P by its shift, case %#', (shift, p, side) => expect(overtimeSide(shift, p)).toBe(side));

  it('starts a morning P after a night on the next day', () => expect(overtimeStart(N, P(360, 480))).toBe(1800));

  it.each<[ShiftTime, Overtime, number | null]>([
    [R1, P(840, 960), 840], // after a day shift, on its day
    [R1, P(300, 360), 300], // before it
    [R1, P(780, 900), null], // over its end
    [N, P(1200, 1320), 1200], // before a night, on its own day
    [N12, P(360, 720), 1800], // a morning that ends at noon is the morning after
    [N12, P(1020, 1080), 1020],
    [N12, P(720, 780), 720], // past noon it is the night's own day, before it
    [R12, P(1080, 1440), 1080], // up to midnight, after a day shift
  ])('starts a P where its day puts it, case %#', (shift, p, start) => {
    expect(overtimeStart(shift, p)).toBe(start);
  });
});

describe('withCode', () => {
  it.each<[StoredCell | undefined, CodeName | null, number | undefined, StoredCell | undefined]>([
    [{ code: 'R1', overtime: P(840, 960), homeOffice: 'first', note: 'n' }, 'O', undefined, { code: 'O', homeOffice: 'first', note: 'n' }],
    [{ code: 'R1', overtime: P(300, 360) }, 'R12', undefined, { code: 'R12', overtime: P(300, 360) }],
    [{ code: 'N', overtime: P(360, 480) }, 'N12', undefined, { code: 'N12', overtime: P(360, 480) }],
    [{ code: 'N', overtime: P(360, 480) }, 'R1', undefined, { code: 'R1' }], // R1 would overlap it
    [{ code: 'R1', overtime: P(840, 960) }, 'N', undefined, { code: 'N' }], // never to the other side
    [{ code: 'R1', overtime: P(840, 960), homeOffice: 'whole', note: 'n' }, 'DOV', undefined, { code: 'DOV', note: 'n' }],
    [{ code: 'L', hours: 4 }, 'R1', undefined, { code: 'R1' }],
    [{ code: 'R1', overtime: P(840, 960), homeOffice: 'second', note: 'n' }, null, undefined, { note: 'n' }],
    [{ code: 'R1' }, null, undefined, undefined],
    [undefined, 'L', 4, { code: 'L', hours: 4 }],
    [{ code: 'L', hours: 4 }, 'L', undefined, { code: 'L' }], // a new L takes the default hours
  ])('keeps what still fits the new code, case %#', (cell, code, hours, result) => {
    expect(withCode(cell, code, s, hours)).toEqual(result);
  });

  it.each<[StoredCell | undefined, CodeName | null, number | undefined, StoredCell | undefined]>([
    [undefined, 'R1', 4, { code: 'R1' }], // hours only on an L
    [{ code: 'L', hours: 4, note: 'n' }, 'L', 6, { code: 'L', hours: 6, note: 'n' }],
    [{ note: 'n' }, 'R2', undefined, { code: 'R2', note: 'n' }], // a code on a cell with a note
    [{ code: 'x', note: 'n' }, null, undefined, { note: 'n' }],
    [undefined, null, undefined, undefined],
    [{ code: 'R2', homeOffice: 'whole' }, 'x', undefined, { code: 'x' }],
    [{ code: 'R2', homeOffice: 'whole' }, 'N12', undefined, { code: 'N12', homeOffice: 'whole' }],
    [{ code: 'O', overtime: P(600, 840) }, 'O20', undefined, { code: 'O20' }], // over O20
    [{ code: 'R1', overtime: P(0, 300) }, 'N', undefined, { code: 'N' }], // the morning of N
  ])('follows the same rule in other cases, case %#', (cell, code, hours, result) => {
    expect(withCode(cell, code, s, hours)).toEqual(result);
  });

  it('measures a P against the shift times of the settings', () => {
    const early = defaultSettings();
    early.shifts.O = { start: 720, end: 1200, hours: 7.5 }; // 12:00-20:00
    const cell: StoredCell = { code: 'O20', overtime: P(1200, 1260) }; // after O20, 20:00-21:00
    expect(withCode(cell, 'O', s)).toEqual({ code: 'O' }); // O, 14:00-22:00, overlaps it
    expect(withCode(cell, 'O', early)).toEqual({ code: 'O', overtime: P(1200, 1260) });
  });

  it('makes a cell of its own, without a key the app does not know, and leaves its input', () => {
    const p = { from: 840, to: 960, extra: 1 };
    const cell = Object.freeze({ code: 'R1', overtime: Object.freeze(p), pinned: true, other: 'y' });
    const out = withCode(cell as StoredCell, 'R1', s);
    expect(out).toStrictEqual({ code: 'R1', overtime: { from: 840, to: 960 } });
    expect(out?.overtime).not.toBe(p);
  });
});
