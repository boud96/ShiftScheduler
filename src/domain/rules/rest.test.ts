import { describe, it, expect } from 'vitest';
import { brief, ctxFor, noWishes, rowsOf, run, rules } from '../../test/rulekit';
import { buildMonthGrid } from '../context';
import type { MonthContext } from '../context';
import { defaultSettings, newAppData } from '../defaults';
import type { CodeName, Settings } from '../types';
import { evaluateMonth } from './evaluate';
import { MIN_REST_MINUTES, SHORTEST_REST_MINUTES } from './personMusts';
import { BELOW_FPD, HARD, WARNING } from './weights';

// The rest between shifts (M2), by § 90 of the Labour Code (spec §4.3.1). A rest of 11 h or more
// is fine. From 8 h up to 11 h it is a warning when the next rest, the one after the second shift,
// makes up the cut: it lasts at least 22 h minus this rest. Otherwise it is red, and so is a rest
// under 8 h. February 2027 starts on a Monday; day indices are relative to the month's first day.

const shifts = (patch: Partial<Settings['shifts']>) => ({ shifts: { ...defaultSettings().shifts, ...patch } });
const t = ctxFor('2027-02', 1);
const late = ctxFor('2027-02', 1, shifts({ O: { start: 870, end: 1350, hours: 7.5 } })); // O 14:30-22:30
const early = ctxFor('2027-02', 1, shifts({ O20: { start: 690, end: 1170, hours: 7.5 } })); // O20 11:30-19:30
const next = ctxFor('2027-02', [{ nextDay: 'R1' }]);
const m2 = (c: MonthContext, strip: string) => brief(run(c, rowsOf(c, [strip])), 'M2')
  .map(({ severity, days, message }) => ({ severity, days: days.map((i) => i - c.first), message }));

describe('the brief', () => {
  it.each([
    ['O R1', late, 'must', [0, 1], 'R1 hned po O: jen 7,5 h odpočinku (min. 8 h)'],
    ['N O O20', t, 'warning', [0, 1], 'O hned po N: zkrácený odpočinek 8 h, vyrovnaný dalším (14 h)'],
    ['N O O20', early, 'must', [0, 1], 'O hned po N: jen 8 h odpočinku a další ho nevyrovná (min. 11 h)'],
    ['- - - - O20 R12 R1', t, 'warning', [4, 5], 'R12 hned po O20: zkrácený odpočinek 10 h, vyrovnaný dalším (12 h)'],
    ['N O', t, 'warning', [0, 1], 'O hned po N: zkrácený odpočinek 8 h, vyrovnaný dalším'], // no shift the day after
    [`${'- '.repeat(26)}O R12`, next, 'must', [26, 27], 'R12 hned po O: jen 8 h odpočinku a další ho nevyrovná (min. 11 h)'],
    [`${'- '.repeat(27)}O`, next, 'warning', [27], 'R1 1. 3. hned po O: zkrácený odpočinek 8 h, vyrovnaný dalším'],
  ])('M2 on %s, case %#', (strip, c, severity, days, message) => {
    expect(m2(c, strip)).toEqual([{ severity, days, message }]);
  });
});

// Beyond the brief: the cases of the rule that moved here from musts.test.ts, rewritten for the
// law, and what the brief leaves open (the thresholds, the levels' scores, the month's edges).

/** `code` on day index `i` of the month, every other day empty. */
const at = (i: number, code: string) => [...Array(i).fill('-'), code].join(' ');
/** The levels of the findings of M2 on a strip. */
const levels = (c: MonthContext, strip: string) => m2(c, strip).map((f) => f.severity);
/** Coverage that asks for nobody, so that only the rules of a person show up in a score. */
const open = { min: 0, max: null };
const noCoverage = { R1: open, R2: open, O20: open, O: open, N: open, R12: open, N12: open };

describe('M2 between two shifts', () => {
  it('holds the rests of the law: 11 h, and 8 h at the least', () => {
    expect([MIN_REST_MINUTES, SHORTEST_REST_MINUTES]).toEqual([660, 480]);
  });

  // Nothing follows the second shift: the next rest is long, so a rest of 8 h or more is made up.
  it.each([
    ['O R1', ['warning']], // 8 h
    ['O R2', ['warning']], // 10 h
    ['O20 R1', ['warning']], // 10 h
    ['O R12', ['warning']], // 8 h
    ['N O', ['warning']], // 8 h
    ['O20 R2', []], // 12 h
    ['R12 R1', []], // 12 h
    ['R12 R12', []],
    ['N N', []],
    ['N N12', []], // 12 h
    ['R1 R1', []],
    ['N R1', ['must']], // 0 h
    ['N R2', ['must']], // 2 h
    ['N O20', ['must']], // 6 h
    ['N12 R12', ['must']], // 0 h
  ])('finds %s by its rest alone: %j', (strip, found) => {
    expect(levels(t, strip)).toEqual(found);
  });

  it('measures the next rest from the end of the second shift to the start of the third', () => {
    expect(m2(t, 'O R1 R1')).toEqual([{
      severity: 'warning', days: [0, 1], message: 'R1 hned po O: zkrácený odpočinek 8 h, vyrovnaný dalším (16 h)',
    }]);
    expect(m2(t, 'O R12 N12')).toEqual([{
      severity: 'warning', days: [0, 1], message: 'R12 hned po O: zkrácený odpočinek 8 h, vyrovnaný dalším (24 h)',
    }]);
    expect(m2(t, 'O R12 R1')).toEqual([{
      severity: 'must', days: [0, 1], message: 'R12 hned po O: jen 8 h odpočinku a další ho nevyrovná (min. 11 h)',
    }]);
    expect(m2(t, 'O R12 R12')).toEqual([{
      severity: 'must', days: [0, 1], message: 'R12 hned po O: jen 8 h odpočinku a další ho nevyrovná (min. 11 h)',
    }]);
  });

  it('takes a day after the second shift with no shift on it as a long rest', () => {
    for (const after of ['-', 'x', 'DOV', 'NEM']) {
      expect(m2(t, `O R12 ${after}`), after).toEqual([{
        severity: 'warning', days: [0, 1], message: 'R12 hned po O: zkrácený odpočinek 8 h, vyrovnaný dalším',
      }]);
    }
  });

  it('reads as §4.12 proposes, for a rest of 9,5 h', () => {
    // O20 until 20:30 and R2 from 7:00: 9,5 h of rest before the R12, then 13 h before an R2 and
    // 12 h before an R1, of the 12,5 h that make the cut up
    const k = ctxFor('2027-02', 1, shifts({
      O20: { start: 750, end: 1230, hours: 7.5 },
      R2: { start: 420, end: 900, hours: 7.5 },
    }));
    expect(m2(k, 'O20 R12 R2').map((f) => f.message))
      .toEqual(['R12 hned po O20: zkrácený odpočinek 9,5 h, vyrovnaný dalším (13 h)']);
    expect(m2(k, 'O20 R12 R1').map((f) => f.message))
      .toEqual(['R12 hned po O20: jen 9,5 h odpočinku a další ho nevyrovná (min. 11 h)']);
  });

  it('draws its lines at 11 h, at 8 h, and at a next rest of 22 h minus the rest', () => {
    // R2 from 7:00: exactly 11 h after an O20
    expect(m2(ctxFor('2027-02', 1, shifts({ R2: { start: 420, end: 900, hours: 7.5 } })), 'O20 R2')).toEqual([]);
    // R2 from 6:45: 10,75 h
    expect(m2(ctxFor('2027-02', 1, shifts({ R2: { start: 405, end: 885, hours: 7.5 } })), 'O20 R2'))
      .toEqual([{ severity: 'warning', days: [0, 1], message: 'R2 hned po O20: zkrácený odpočinek 10,75 h, vyrovnaný dalším' }]);
    // O until 22:15: 7,75 h before an R1, under the 8 h that a next rest can make up
    expect(m2(ctxFor('2027-02', 1, shifts({ O: { start: 855, end: 1335, hours: 7.5 } })), 'O R1'))
      .toEqual([{ severity: 'must', days: [0, 1], message: 'R1 hned po O: jen 7,75 h odpočinku (min. 8 h)' }]);
    // 10 h, then exactly the 12 h that make it up (the brief's case), and 11,75 h that do not
    expect(levels(ctxFor('2027-02', 1, shifts({ R1: { start: 345, end: 825, hours: 7.5 } })), '- - - - O20 R12 R1'))
      .toEqual(['must']);
  });

  it('reads work that overlaps as no rest at all', () => {
    // N until 7:00 overlaps an R1 from 6:00
    const k = ctxFor('2027-02', 1, shifts({ N: { start: 1380, end: 1860, hours: 7.5 } }));
    expect(m2(k, 'N R1').map((f) => f.message)).toEqual(['R1 hned po N: jen 0 h odpočinku (min. 8 h)']);
  });

  it('quotes no rest at all after a night', () => {
    expect(m2(t, 'N R1').map((f) => f.message)).toEqual(['R1 hned po N: jen 0 h odpočinku (min. 8 h)']);
  });

  it('takes the rest from the shift times in the settings, shown with a decimal comma', () => {
    const k = ctxFor('2027-02', 1, shifts({ R1: { start: 390, end: 870, hours: 7.5 } }));
    expect(m2(k, 'O R1').map((f) => f.message))
      .toEqual(['R1 hned po O: zkrácený odpočinek 8,5 h, vyrovnaný dalším']);
    expect(m2(k, 'O R1 R1').map((f) => f.message))
      .toEqual(['R1 hned po O: zkrácený odpočinek 8,5 h, vyrovnaný dalším (16 h)']);
  });

  it('needs a shift on both of two consecutive days', () => {
    expect(m2(t, 'O - R1')).toEqual([]);
    expect(m2(t, 'O DOV R1')).toEqual([]);
    expect(m2(t, 'O x R1')).toEqual([]);
    expect(levels(t, 'O R1 R1')).toEqual(['warning']);
  });

  it('judges each short rest of a strip against the rest after it', () => {
    // N -> O20: 6 h, red whatever follows; O20 -> R1: 10 h, then nothing
    expect(m2(t, 'N O20 R1')).toEqual([
      { severity: 'must', days: [0, 1], message: 'O20 hned po N: jen 6 h odpočinku (min. 8 h)' },
      { severity: 'warning', days: [1, 2], message: 'R1 hned po O20: zkrácený odpočinek 10 h, vyrovnaný dalším' },
    ]);
    // O -> R1, made up by the 24 h before the next O; that O -> R1 again, with nothing after it
    expect(m2(t, 'O R1 O R1').map((f) => [f.severity, f.days])).toEqual([
      ['warning', [0, 1]],
      ['warning', [2, 3]],
    ]);
  });

  it('is fixed by the law: a minimum that an older plan held changes nothing', () => {
    const data = newAppData();
    Object.assign(data.settings, { minRestHours: 14 }); // as Phase 1 stored it, had it stayed
    const { ctx } = buildMonthGrid(data, '2027-02');
    expect(m2(ctx, 'O20 R2')).toEqual([]); // 12 h
    expect(levels(ctx, 'O R1')).toEqual(['warning']); // 8 h, then nothing
  });
});

describe('the levels of M2', () => {
  const k = ctxFor('2027-02', 1, {
    coverage: noCoverage, wishLevels: noWishes(), minWeekendShifts: 0,
  });

  it('is one red finding on both cells, worth HARD and a must unit', () => {
    const ev = run(k, rowsOf(k, ['O R12 R1']));
    expect(rules(ev, 'M2')).toEqual([{
      rule: 'M2', severity: 'must', person: 0, days: [k.first, k.first + 1],
      message: 'R12 hned po O: jen 8 h odpočinku a další ho nevyrovná (min. 11 h)', penalty: HARD,
    }]);
    expect(ev.persons[0].mustUnits).toBe(2); // M2 and M6
    expect(ev.score).toBe(HARD + BELOW_FPD * (150 - 26.5));
  });

  it('is one warning on both cells, worth WARNING and no must unit', () => {
    const ev = run(k, rowsOf(k, ['O R1']));
    expect(rules(ev, 'M2')).toEqual([{
      rule: 'M2', severity: 'warning', person: 0, days: [k.first, k.first + 1],
      message: 'R1 hned po O: zkrácený odpočinek 8 h, vyrovnaný dalším', penalty: WARNING,
    }]);
    expect(ev.persons[0].mustUnits).toBe(1); // M6 alone
    expect(ev.mustUnits).toBe(1);
    expect(ev.score).toBe(WARNING + BELOW_FPD * (150 - 15));
  });

  it('scores the same without a sink', () => {
    for (const strip of ['O R12 R1', 'O R1', 'N R1', 'O R1 O R1', 'O20 R2']) {
      const rows = rowsOf(k, [strip]);
      expect(evaluateMonth(k, rows), strip).toEqual({ ...run(k, rows), findings: [] });
    }
  });
});

describe('M2 at the edges of the month', () => {
  /** M2 on a month strip after a tail strip, its days relative to the month's first day. */
  const withTail = (c: MonthContext, strip: string, tail: string) =>
    brief(run(c, rowsOf(c, [strip], [tail])), 'M2')
      .map(({ severity, days, message }) => ({ severity, days: days.map((i) => i - c.first), message }));

  it('reads the last day of the previous month for day 1, and no pair inside the tail', () => {
    expect(withTail(t, 'R1', '- - - - - - O')).toEqual([{
      severity: 'warning', days: [-1, 0], message: 'R1 hned po O: zkrácený odpočinek 8 h, vyrovnaný dalším',
    }]);
    expect(withTail(t, '', '- - - - - O R1')).toEqual([]);
  });

  it('sees a night of the previous month', () => {
    const j = ctxFor('2027-01', 1);
    expect(withTail(j, 'R12', '- - - - - - N')).toEqual([{
      severity: 'must', days: [-1, 0], message: 'R12 hned po N: jen 0 h odpočinku (min. 8 h)',
    }]);
  });

  it('measures the next rest of a pair that starts in the tail on day 2', () => {
    expect(withTail(t, 'R12 R1', '- - - - - - O')).toEqual([{
      severity: 'must', days: [-1, 0], message: 'R12 hned po O: jen 8 h odpočinku a další ho nevyrovná (min. 11 h)',
    }]);
  });

  it('measures the next rest of the last pair against the shift stored for the day after', () => {
    expect(m2(next, `${'- '.repeat(26)}O R1`)).toEqual([{
      severity: 'warning', days: [26, 27], message: 'R1 hned po O: zkrácený odpočinek 8 h, vyrovnaný dalším (16 h)',
    }]);
    // with nothing stored there, or no shift, the next rest is long
    for (const c of [t, ctxFor('2027-02', [{ nextDay: 'x' }])]) {
      expect(m2(c, `${'- '.repeat(26)}O R12`)).toEqual([{
        severity: 'warning', days: [26, 27], message: 'R12 hned po O: zkrácený odpočinek 8 h, vyrovnaný dalším',
      }]);
    }
  });

  // The morning after the last night of the month, and the shift after the last one, are on day 1
  // of the next month. The engine reads what is stored there for each person (`nextDay`), and judges
  // the pair that the last day makes with it. The rest after that shift lies past the stored days:
  // it counts as made up, and the next month's plan judges it in full (ruling R26).
  describe('against the day after the month', () => {
    // March 2027 ends on Wed 31 Mar, a weekday.
    const mar = (nextDay?: CodeName, settings: Partial<Settings> = {}) =>
      ctxFor('2027-03', [{ nextDay }], settings);
    const lastOf = (k: MonthContext) => k.days.length - 1;
    /** The findings of M2 when `code` is the last day of the month. */
    const found = (k: MonthContext, code: string) =>
      rules(run(k, rowsOf(k, [at(k.days.length - k.first - 1, code)])), 'M2');

    it.each([['O', 'R1', ['warning']], ['O', 'R2', ['warning']], ['O20', 'R1', ['warning']],
      ['O20', 'R2', []], ['N', 'R1', ['must']], ['N', 'N', []], ['R1', 'R1', []]] as const)(
      '%s on the last day and %s stored for the day after: %j',
      (last, stored, expected) => expect(found(mar(stored), last).map((f) => f.severity)).toEqual(expected),
    );

    it('is one finding on the last day, naming the date of the shift stored', () => {
      const k = mar('R1');
      expect(found(k, 'O')).toEqual([{
        rule: 'M2', severity: 'warning', person: 0, days: [lastOf(k)],
        message: 'R1 1. 4. hned po O: zkrácený odpočinek 8 h, vyrovnaný dalším', penalty: WARNING,
      }]);
      expect(found(k, 'N')).toEqual([{
        rule: 'M2', severity: 'must', person: 0, days: [lastOf(k)],
        message: 'R1 1. 4. hned po N: jen 0 h odpočinku (min. 8 h)', penalty: HARD,
      }]);
    });

    it('quotes no rest at all after a night that ends where the shift begins', () => {
      expect(found(mar('R1'), 'N')[0].message).toBe('R1 1. 4. hned po N: jen 0 h odpočinku (min. 8 h)');
      expect(found(mar('R2'), 'N')[0].message).toBe('R2 1. 4. hned po N: jen 2 h odpočinku (min. 8 h)');
    });

    it('needs a shift on both days', () => {
      expect(found(mar('x'), 'O')).toEqual([]);
      expect(found(mar('DOV'), 'N')).toEqual([]);
      expect(found(mar('R1'), '-')).toEqual([]);
      expect(found(mar('R1'), 'x')).toEqual([]);
    });

    it('takes the rest from the shift times in the settings', () => {
      const settings = shifts({ R1: { start: 390, end: 870, hours: 7.5 } });
      expect(found(mar('R1', settings), 'O')[0].message)
        .toBe('R1 1. 4. hned po O: zkrácený odpočinek 8,5 h, vyrovnaný dalším');
    });

    it('does not look at a person who is not in the team on day 1 of the next month', () => {
      const gone = ctxFor('2027-03', [{ nextDay: 'R1', activeTo: '2027-03-31' }]);
      expect(found(gone, 'O')).toEqual([]);
    });

    it('looks past the end of a year: December into January', () => {
      const k = ctxFor('2027-12', [{ nextDay: 'R12' }]); // N, then R12 on Sat 1 Jan 2028
      expect(found(k, 'N').map((f) => f.message))
        .toEqual(['R12 1. 1. hned po N: jen 0 h odpočinku (min. 8 h)']);
    });

    it('scores a red finding HARD and a must unit, and a warning WARNING, with a sink or without', () => {
      const quiet = { coverage: noCoverage, wishLevels: noWishes(), minWeekendShifts: 0 };
      const rowsFor = (k: MonthContext) => rowsOf(k, [at(30, 'O')]); // an O on Wed 31 March
      // O until 22:30, then the R1 of 1 April: 7,5 h
      const red = mar('R1', { ...quiet, ...shifts({ O: { start: 870, end: 1350, hours: 7.5 } }) });
      const ev = run(red, rowsFor(red));
      expect(ev.persons[0].mustUnits).toBe(2); // M2, and M6 for the hours short of FPD
      expect(ev.score).toBe(HARD + BELOW_FPD * (red.people[0].fpd - 7.5));
      expect(evaluateMonth(red, rowsFor(red))).toMatchObject({ mustUnits: 2, score: ev.score });
      // O until 22:00: 8 h, made up
      const amber = mar('R1', quiet);
      const warned = run(amber, rowsFor(amber));
      expect(warned.persons[0].mustUnits).toBe(1); // M6 alone
      expect(warned.score).toBe(WARNING + BELOW_FPD * (amber.people[0].fpd - 7.5));
      expect(evaluateMonth(amber, rowsFor(amber))).toMatchObject({ mustUnits: 1, score: warned.score });
    });
  });
});
