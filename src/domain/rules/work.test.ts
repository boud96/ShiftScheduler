import { describe, it, expect } from 'vitest';
import { brief, ctxFor, rowsOf, run } from '../../test/rulekit';
import type { MonthContext } from '../context';
import type { ISODate, Settings, StoredCell } from '../types';
import type { RuleId } from './types';

// P, the overtime of a cell, and the whole-day Lékař count in the hours, and a P counts as work in
// the rests (M2, M11). February 2027 starts on a Monday.

const P = (from: number, to: number) => ({ from, to });
const one = (cells: Record<ISODate, StoredCell>, settings: Partial<Settings> = {}) =>
  ctxFor('2027-02', [{ cells }], settings);
const lines = (c: MonthContext, strip: string, id: RuleId) =>
  brief(run(c, rowsOf(c, [strip])), id).map((f) => f.message);

describe('work', () => {
  it('counts the hours of a P and of a whole-day Lékař, and no P that the shift overlaps', () => {
    const c = one({
      '2027-02-01': { code: 'R1', overtime: P(840, 960) },
      '2027-02-02': { code: 'L', hours: 4 },
      '2027-02-03': { code: 'L' },
    });
    expect(run(c, rowsOf(c, ['R1 L L'])).persons[0].hours).toBe(21); // 7,5 + 2 + 4 + 7,5
    const misfit = one({ '2027-02-01': { code: 'R1', overtime: P(840, 960) } });
    expect(run(misfit, rowsOf(misfit, ['O'])).persons[0].hours).toBe(7.5);
  });

  it('shortens a rest by a P, and reads work that overlaps as no rest', () => {
    expect(lines(one({ '2027-02-02': { code: 'R1', overtime: P(240, 360) } }), 'O R1', 'M2')).toEqual([
      'R1 hned po O: jen 6 h odpočinku (min. 8 h)',
    ]);
    expect(lines(one({ '2027-02-01': { code: 'N', overtime: P(360, 480) } }), 'N R1', 'M2')).toEqual([
      'R1 hned po N: jen 0 h odpočinku (min. 8 h)',
    ]);
  });

  it('ends the work of a shift with its P, in M2', () => {
    // O ends at 22:00; a P to 24:00 leaves 6 h before R1 (8 h without it, which a long rest makes up)
    expect(lines(one({ '2027-02-01': { code: 'O', overtime: P(1320, 1440) } }), 'O R1', 'M2')).toEqual([
      'R1 hned po O: jen 6 h odpočinku (min. 8 h)',
    ]);
    // N ends at 06:00; a P from 06:00 to 10:00 overlaps R2 (08:00): 0 h, where 2 h are left without it
    expect(lines(one({ '2027-02-01': { code: 'N', overtime: P(360, 600) } }), 'N R2', 'M2')).toEqual([
      'R2 hned po N: jen 0 h odpočinku (min. 8 h)',
    ]);
    // the P before the O of Wed 3 shortens the next rest of R1 to 22 h (24 h without it)
    expect(lines(one({ '2027-02-03': { code: 'O', overtime: P(720, 840) } }), 'O R1 O', 'M2')).toEqual([
      'R1 hned po O: zkrácený odpočinek 8 h, vyrovnaný dalším (22 h)',
    ]);
  });

  it('ends the work of a shift with its P, in the weekly rest', () => {
    // O20 until 20:00 on Thu 4; a P to 24:00 leaves 32 h before R2 on Sat 6
    const strip = 'R1 R1 R1 O20 - R2 R2 R2 R2';
    expect(lines(one({ '2027-02-04': { code: 'O20', overtime: P(1200, 1440) } }), strip, 'M11')).toEqual([
      'jen 32 h volna v kuse za 7 dní (min. 35 h)',
    ]);
  });

  it('counts a P as work in the weekly rest', () => {
    // O20 until 20:00 on Thu 4, R2 from 8:00 on Sat 6: 36 h, the only long rest from Tue 2 to Mon 8
    const strip = 'R1 R1 R1 O20 - R2 R2 R2 R2';
    expect(lines(one({}), strip, 'M11')).toEqual([]);
    expect(lines(one({ '2027-02-06': { code: 'R2', overtime: P(360, 480) } }), strip, 'M11')).toEqual([
      'jen 34 h volna v kuse za 7 dní (min. 35 h)',
    ]);
  });

  it('lets a P that only reaches FPD give no overtime, and warns of the hours above it', () => {
    const at = (to: number) =>
      one({ '2027-02-01': { code: 'R1', overtime: P(840, to) } }, { fpdHoursPerWeekday: 0.4 }); // FPD 8 h
    expect([...lines(at(870), 'R1', 'W1'), ...lines(at(870), 'R1', 'M6')]).toEqual([]);
    expect(lines(at(900), 'R1', 'W1')).toEqual(['přesčas 0,5 h']);
  });
});
