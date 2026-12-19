import { describe, it, expect } from 'vitest';
import { brief, ctxFor, rowsOf, run, rules } from '../../test/rulekit';
import type { PersonPatch } from '../../test/rulekit';
import { buildMonthGrid } from '../context';
import type { MonthContext } from '../context';
import { defaultSettings, newAppData } from '../defaults';
import type { CodeName, Settings } from '../types';
import { evaluateMonth } from './evaluate';
import type { RuleId } from './types';
import { BELOW_FPD, GAP, HARD, OVERTIME_PER_HOUR, WARNING } from './weights';
const c = ctxFor('2027-02', 1);
const n = (strip: string, id: Parameters<typeof rules>[1], tail?: string) =>
  rules(run(c, rowsOf(c, [strip], tail ? [tail] : [])), id).length;

// The rest between shifts (M2) is tested in rest.test.ts.
describe('musts', () => {
  it('M4: x or absence blocks the night ending that morning', () => {
    expect(n('N x', 'M4')).toBe(1); expect(n('N DOV', 'M4')).toBe(1); expect(n('O x', 'M4')).toBe(0);
  });
  it('M6: below FPD is a must, with the shortfall in the message', () => {
    const f = rules(run(c, rowsOf(c, ['R1 R1 R1'])), 'M6');
    expect(f).toHaveLength(1);
    expect(f[0].message).toBe('22,5 h z 150 h: chybí 127,5 h do FPD');
  });
  it('M1: coverage on a weekday', () => {
    const t = ctxFor('2027-02', 6);
    const mon = (ev: ReturnType<typeof run>) => rules(ev, 'M1').filter((f) => f.days.includes(t.first)).map((f) => f.message);
    expect(mon(run(t, rowsOf(t, ['R1', 'R2', 'O20', 'O', 'N', 'R2'])))).toEqual([]);
    expect(mon(run(t, rowsOf(t, ['R1', 'R1', 'O20', 'O', '-', 'R2'])))).toEqual(expect.arrayContaining(['chybí N', 'R1 2×']));
  });
  it('M1: coverage on a 12-hour day', () => {
    const t = ctxFor('2027-02', 2);
    const sat = rules(run(t, rowsOf(t, ['- - - - - R12', '- - - - - R12'])), 'M1').filter((f) => f.days.includes(t.first + 5));
    expect(sat.map((f) => f.message).sort()).toEqual(['R12 2×', 'chybí N12']);
  });
  it('scores hard violations above everything else', () => {
    // O -> R12 leaves 8 h of rest, which the 12 h before the R1 do not make up (M2, red)
    expect(run(c, rowsOf(c, ['O R12 R1'])).score).toBeGreaterThanOrEqual(HARD);
  });
  // July 2027 starts on a Thursday; Mon 5 and Tue 6 are public holidays.
  it('counts shifts on weekday public holidays, by the calendar whatever the day is switched to', () => {
    const t = ctxFor('2027-07', 1, { minWeekendShifts: 2 });
    expect(brief(run(t, rowsOf(t, ['- - - - R12 R12'])), 'M12')).toEqual([]);
    const switched = ctxFor('2027-07', 1, {
      minWeekendShifts: 2,
      dayTypeOverrides: { '2027-07-05': 'weekday' },
    });
    expect(brief(run(switched, rowsOf(switched, ['- - - - R1 R1'])), 'M12')).toEqual([]);
  });
});

// Beyond the brief: what its tests leave open (finding shape, settings, the previous month's tail,
// units and scores).

/** `code` on day index `i` of the month, every other day empty. */
const at = (i: number, code: string) => [...Array(i).fill('-'), code].join(' ');
/** Coverage that asks for nobody, so that only the rules of a person show up in a score. */
const open = { min: 0, max: null };
const noCoverage = { R1: open, R2: open, O20: open, O: open, N: open, R12: open, N12: open };
/** Sat 6, Sun 7, Sat 13, Sun 14 and Sat 20 Feb 2027: five 12-hour shifts. */
const five = '- - - - - R12 R12 | - - - - - R12 R12 | - - - - - R12';

describe('M4 in detail', () => {
  it('is one finding on the night and the next day', () => {
    expect(rules(run(c, rowsOf(c, ['N x'])), 'M4')).toEqual([{
      rule: 'M4', severity: 'must', person: 0, days: [c.first, c.first + 1],
      message: 'noční N končí ráno v den, kdy je x', penalty: HARD,
    }]);
    expect(rules(run(c, rowsOf(c, ['- - - - - N12 DOV'])), 'M4')[0].message)
      .toBe('noční N12 končí ráno v den, kdy je DOV');
  });
  it.each(['x', 'DOV', 'MD', 'OP', 'NEM'])('a night before %s breaks it', (code) => {
    expect(n(`N ${code}`, 'M4')).toBe(1);
  });
  it('is red for a night that ends on the morning of a whole-day Lékař', () => {
    const t = ctxFor('2027-02', 1);
    expect(brief(run(t, rowsOf(t, ['N L'])), 'M4')).toEqual([{ severity: 'must', penalty: HARD,
      days: [t.first, t.first + 1], message: 'noční N končí ráno v den, kdy je L' }]);
    const next = ctxFor('2027-02', [{ nextDay: 'L' }]);
    expect(brief(run(next, rowsOf(next, [`${'- '.repeat(27)}N12`])), 'M4').map((f) => f.message))
      .toEqual(['noční N12 končí ráno 1. 3., kdy je L']);
  });
  it('lets a night end on a free day or on a shift', () => {
    expect(n('N -', 'M4')).toBe(0);
    expect(n('N N', 'M4')).toBe(0);
  });
  it('sees a night on the last day of the previous month, but not one inside the tail', () => {
    const f = rules(run(c, rowsOf(c, ['x'], ['- - - - - - N'])), 'M4');
    expect(f.map((x) => [x.days, x.message]))
      .toEqual([[[c.first - 1, c.first], 'noční N končí ráno v den, kdy je x']]);
    expect(n('', 'M4', '- - - - - N x')).toBe(0);
  });
  it('has nothing to say about the last night of the month when nothing is stored for its morning', () => {
    expect(n(at(27, 'N'), 'M4')).toBe(0);
  });
});

describe('M6 in detail', () => {
  it('is one finding for the person, worth BELOW_FPD per missing hour', () => {
    expect(rules(run(c, rowsOf(c, ['R1 R1 R1'])), 'M6')).toEqual([{
      rule: 'M6', severity: 'must', person: 0, days: [],
      message: '22,5 h z 150 h: chybí 127,5 h do FPD', penalty: BELOW_FPD * 127.5,
    }]);
  });
  it('counts the absences, and nothing for a request', () => {
    expect(n(Array(20).fill('DOV').join(' '), 'M6')).toBe(0); // 20 x 7.5 h = FPD exactly
    expect(rules(run(c, rowsOf(c, [[...Array(19).fill('DOV'), 'x'].join(' ')])), 'M6')[0].message)
      .toBe('142,5 h z 150 h: chybí 7,5 h do FPD');
  });
  it('measures against the FPD of the person, not of the month', () => {
    const v = ctxFor('2027-02', [{ activeFrom: '2027-02-15' }]); // 10 working days from Mon 15
    const from15 = (count: number) =>
      [...Array(14).fill('-'), ...Array(count).fill('R1')].join(' ');
    expect(rules(run(v, rowsOf(v, [from15(10)])), 'M6')).toHaveLength(0);
    expect(rules(run(v, rowsOf(v, [from15(9)])), 'M6')[0].message)
      .toBe('67,5 h z 75 h: chybí 7,5 h do FPD');
  });
  it('does not take float noise for a shortfall', () => {
    // 20 shifts of 7.1 h add up to 141.99999999999994, while the fund is 20 * 7.1 = 142.
    const shifts = { ...defaultSettings().shifts, R1: { start: 360, end: 840, hours: 7.1 } };
    const k = ctxFor('2027-02', 1, { shifts, fpdHoursPerWeekday: 7.1 });
    const ev = run(k, rowsOf(k, [Array(20).fill('R1').join(' ')]));
    expect(ev.persons[0].hours).toBeLessThan(142);
    expect(rules(ev, 'M6')).toHaveLength(0);
  });
});

describe('M1 in detail', () => {
  const t = ctxFor('2027-02', 7);
  const onMonday = (ev: ReturnType<typeof run>) =>
    rules(ev, 'M1').filter((f) => f.days.includes(t.first));
  it('is a GAP for a missing person and HARD per extra person, for that day alone', () => {
    expect(onMonday(run(t, rowsOf(t, ['R1', 'R2', 'O20', 'O'])))).toEqual([{
      rule: 'M1', severity: 'must', person: null, days: [t.first],
      message: 'chybí N', penalty: GAP,
    }]);
    expect(onMonday(run(t, rowsOf(t, ['R1', 'R1', 'R1', 'O20', 'O', 'N', 'R2'])))).toEqual([{
      rule: 'M1', severity: 'must', person: null, days: [t.first],
      message: 'R1 3×', penalty: 2 * HARD,
    }]);
  });
  it('asks for the weekday shifts on a weekday, and for R12 and N12 on a 12-hour day', () => {
    const k = ctxFor('2027-02', 1);
    const m1 = rules(run(k, rowsOf(k, [])), 'M1');
    const on = (d: number) => m1.filter((f) => f.days.includes(d)).map((f) => f.message).sort();
    expect(on(k.first)).toEqual(['chybí N', 'chybí O', 'chybí O20', 'chybí R1', 'chybí R2']);
    expect(on(k.first + 5)).toEqual(['chybí N12', 'chybí R12']);
    expect(m1).toHaveLength(20 * 5 + 8 * 2);
  });
  it('follows the coverage in the settings', () => {
    const coverage = {
      ...defaultSettings().coverage,
      R1: { min: 2, max: 3 },
      R2: { min: 0, max: 0 },
      O20: open,
      O: open,
      N: open,
    };
    const k = ctxFor('2027-02', 5, { coverage });
    const monday = (strips: string[]) => rules(run(k, rowsOf(k, strips)), 'M1')
      .filter((f) => f.days.includes(k.first)).map((f) => [f.message, f.penalty]);
    expect(monday([])).toEqual([['chybí R1', 2 * GAP]]);
    expect(monday(['R1', 'R1', 'R2'])).toEqual([['R2 1×', HARD]]);
    expect(monday(['R1', 'R1', 'R1', 'R1', 'R2']).sort())
      .toEqual([['R1 4×', HARD], ['R2 1×', HARD]]);
  });
});

// An exact score is the score of the musts alone only in a month with no warning. The contexts here keep
// the default FPD and the plans stay below it, so W1 never fires. A test whose plan also holds a
// warning compares `mustScore`. The weekend minimum (M12) is switched off in these contexts too: it is
// tested apart, and would add WARNING to the score for each weekend shift that a person has not
// got.
describe('must units and scores', () => {
  const k = ctxFor('2027-02', 1, {
    coverage: noCoverage, minWeekendShifts: 0,
  });
  it('count a unit per broken rule or shift over the limit, and one for being below FPD', () => {
    // O -> R12 leaves 8 h of rest, which the 12 h before the R1 do not make up: M2, red
    const rest = run(k, rowsOf(k, ['O R12 R1']));
    expect(rest.persons[0].mustUnits).toBe(2); // M2 and M6
    expect(rest.days.every((d) => d.mustUnits === 0)).toBe(true);
    expect(rest.mustUnits).toBe(2);
    expect(rest.score).toBe(HARD + BELOW_FPD * (150 - 26.5));
    const twelve = run(k, rowsOf(k, [five]));
    expect(twelve.persons[0].mustUnits).toBe(1); // only M6: a 12-hour shift has no maximum
    expect(twelve.score).toBe(BELOW_FPD * (150 - 57.5));
  });
  it('count a missing person for each gap, and a person below FPD', () => {
    const bare = ctxFor('2027-02', 1, { minWeekendShifts: 0 });
    const ev = run(bare, rowsOf(bare, []));
    expect(ev.mustUnits).toBe(20 * 5 + 8 * 2 + 1);
    expect(ev.score).toBe((20 * 5 + 8 * 2) * GAP + BELOW_FPD * 150);
  });
});

// The morning after the last night of the month, and the shift after the last one, are on day 1 of
// the next month. The engine reads what is stored there for each person (`nextDay`), as it reads
// the tail of the previous month, and judges the pairs of days that the end of the month makes.
// Those of the rest between shifts (M2) are tested in rest.test.ts.
describe('the day after the month', () => {
  // February 2027 ends on Sun 28 Feb, a 12-hour day, and March on Wed 31 Mar, a weekday.
  const feb = (nextDay?: CodeName) => ctxFor('2027-02', [{ nextDay }]);
  const mar = (nextDay?: CodeName, settings = {}) => ctxFor('2027-03', [{ nextDay }], settings);
  const lastOf = (k: ReturnType<typeof feb>) => k.days.length - 1;
  /** The findings of rule `id` when `code` is the last day of the month. */
  const found = (k: ReturnType<typeof feb>, code: string, id: Parameters<typeof rules>[1]) =>
    rules(run(k, rowsOf(k, [at(k.days.length - k.first - 1, code)])), id);

  describe('M4', () => {
    it.each(['x', 'DOV', 'MD', 'OP', 'NEM'] as const)(
      'is broken by a night on the last day and %s stored for the morning after',
      (next) => {
        const k = feb(next);
        expect(found(k, 'N12', 'M4')).toEqual([{
          rule: 'M4', severity: 'must', person: 0, days: [lastOf(k)],
          message: `noční N12 končí ráno 1. 3., kdy je ${next}`, penalty: HARD,
        }]);
      },
    );
    it('holds for N as well as N12', () => {
      const k = mar('x');
      expect(found(k, 'N', 'M4').map((f) => f.message)).toEqual(['noční N končí ráno 1. 4., kdy je x']);
    });
    it('has nothing to say when the morning after is free, or holds a shift', () => {
      expect(found(feb(), 'N12', 'M4')).toEqual([]);
      expect(found(mar('R1'), 'N', 'M4')).toEqual([]); // a shift: M2, not M4
      expect(found(mar('N'), 'N', 'M4')).toEqual([]);
    });
    it('is about nights: another shift before a request or an absence is fine', () => {
      expect(found(feb('x'), 'R12', 'M4')).toEqual([]);
      expect(found(mar('DOV'), 'O', 'M4')).toEqual([]);
      expect(found(feb('x'), '-', 'M4')).toEqual([]);
    });
    it('does not look at a person who is not in the team on day 1 of the next month', () => {
      const gone = ctxFor('2027-02', [{ nextDay: 'x', activeTo: '2027-02-28' }]);
      expect(gone.people[0].nextDay).toBe(0);
      expect(found(gone, 'N12', 'M4')).toEqual([]);
      const still = ctxFor('2027-02', [{ nextDay: 'x', activeTo: '2027-03-01' }]);
      expect(found(still, 'N12', 'M4')).toHaveLength(1);
    });
    it('looks past the end of a year: December into January', () => {
      const k = ctxFor('2027-12', [{ nextDay: 'x' }]); // Fri 31 Dec 2027, then Sat 1 Jan 2028
      expect(found(k, 'N', 'M4').map((f) => [f.days, f.message]))
        .toEqual([[[lastOf(k)], 'noční N končí ráno 1. 1., kdy je x']]);
    });
    it('reads the next day from the data that the context is built from', () => {
      const data = newAppData();
      data.cells['2028-01-01'] = { [data.people[0].id]: { code: 'DOV' } };
      const g = buildMonthGrid(data, '2027-12');
      g.rows[0][g.ctx.days.length - 1] = 5; // N on Fri 31 Dec
      const m4 = evaluateMonth(g.ctx, g.rows, true).findings.filter((f) => f.rule === 'M4');
      expect(m4.map((f) => f.message)).toEqual(['noční N končí ráno 1. 1., kdy je DOV']);
    });
  });

  describe('score and units', () => {
    const k = ctxFor('2027-02', [{ nextDay: 'x' }], {
      coverage: noCoverage, minWeekendShifts: 0,
    });
    it('count a unit and HARD for each, with a sink or without', () => {
      const ev = run(k, rowsOf(k, [at(27, 'N12')]));
      expect(ev.persons[0].mustUnits).toBe(2); // M4, and M6 for the hours short of FPD
      expect(ev.score).toBe(HARD + BELOW_FPD * (150 - 11.5));
      expect(evaluateMonth(k, rowsOf(k, [at(27, 'N12')]))).toMatchObject({ mustUnits: 2, score: ev.score });
    });
    it('are what they were when nothing is stored for the day after', () => {
      const bare = ctxFor('2027-02', 1, {
        coverage: noCoverage, minWeekendShifts: 0,
      });
      const ev = run(bare, rowsOf(bare, [at(27, 'N12')]));
      expect(ev.persons[0].mustUnits).toBe(1);
      expect(ev.score).toBe(BELOW_FPD * (150 - 11.5));
    });
    it('add the unit to the person of the last day only, and leave the others alone', () => {
      const two = ctxFor('2027-02', [{ nextDay: 'x' }, { nextDay: 'x' }],
        { coverage: noCoverage, minWeekendShifts: 0 });
      const ev = run(two, rowsOf(two, [at(27, 'N12'), at(27, 'R12')]));
      expect(ev.persons.map((s) => s.mustUnits)).toEqual([2, 1]);
    });
  });
});

// The weekend minimum (M12). February 2027 starts on a Monday, so its weekends are days 5-6,
// 12-13, 19-20 and 26-27 (counted from 0). January 2027 starts on Friday 1 Jan, a public holiday: day 0 is a holiday and
// its weekends are days 1-2, 8-9, 15-16, 22-23 and 29-30.

/** A strip with the codes of `shifts` (a day counted from 0, and its code), nothing elsewhere. */
const strip = (shifts: Record<number, string>): string => {
  const last = Math.max(...Object.keys(shifts).map(Number));
  return Array.from({ length: last + 1 }, (_, d) => shifts[d] ?? '-').join(' ');
};
/** A strip with R12 on the given days (counted from 0). */
const r12 = (...days: number[]): string => strip(Object.fromEntries(days.map((d) => [d, 'R12'])));
/** A month with nothing to score but the rules of the person: no coverage, no FPD. */
const bare = (people: PersonPatch[], settings: Partial<Settings> = {}, month = '2027-02') =>
  ctxFor(month, people, {
    coverage: noCoverage, fpdHoursPerWeekday: 0, ...settings,
  });
/** The findings of rule `id` for the strips of a team. */
const found = (ctx: MonthContext, id: Parameters<typeof rules>[1], ...strips: string[]) =>
  rules(run(ctx, rowsOf(ctx, strips)), id);

describe('M12, a warning', () => {
  const two = ctxFor('2027-02', 1, { minWeekendShifts: 2 });
  const of = (k: MonthContext, s: string, id: RuleId) => brief(run(k, rowsOf(k, [s])), id);

  it.each([
    ['- - - - - R1', 'víkendových směn: 1 (min. 2)'], // a weekday shift on Sat 6 counts
    ['- - - - - R1 N', null], // and so does a night on Sun 7
    // leave lowers nothing
    ['- - - - - R12 - | - - - - - DOV DOV | - - - - - DOV DOV', 'víkendových směn: 1 (min. 2)'],
  ])('M12 counts any code on a Saturday or a Sunday: %s', (strip, message) => {
    expect(of(two, strip, 'M12')).toEqual(
      message === null ? [] : [{ severity: 'warning', penalty: WARNING, days: [], message }],
    );
  });
});

describe('M12 in detail', () => {
  it('is a warning for one weekend shift: WARNING, no days, the count in the text', () => {
    expect(found(c, 'M12', r12(5))).toEqual([{
      rule: 'M12', severity: 'warning', person: 0, days: [],
      message: 'víkendových směn: 1 (min. 2)', penalty: WARNING,
    }]);
  });
  it('asks WARNING for each shift short: none at all is two short', () => {
    expect(found(c, 'M12')).toEqual([{
      rule: 'M12', severity: 'warning', person: 0, days: [],
      message: 'víkendových směn: 0 (min. 2)', penalty: 2 * WARNING,
    }]);
  });
  it('is met by two weekend shifts of any code, on any weekends, and by more', () => {
    expect(found(c, 'M12', r12(5, 6))).toEqual([]);
    expect(found(c, 'M12', r12(5, 19))).toEqual([]);
    expect(found(c, 'M12', strip({ 5: 'N12', 12: 'R12' }))).toEqual([]);
    expect(found(c, 'M12', strip({ 12: 'O', 26: 'R2' }))).toEqual([]);
    expect(found(c, 'M12', r12(5, 6, 12, 13))).toEqual([]);
  });
  it('takes a shift on a weekday for no weekend shift, whatever its code', () => {
    expect(found(c, 'M12', 'R1 R1 R1 R1 R1')).toHaveLength(1);
    expect(found(c, 'M12', strip({ 0: 'R12', 1: 'N12', 5: 'R12' })).map((f) => f.message))
      .toEqual(['víkendových směn: 1 (min. 2)']);
  });
  it("counts the day of the week, whatever the day's type", () => {
    // Sat 6 switched to a weekday, and Mon 8 to a 12-hour day
    const dayTypeOverrides = { '2027-02-06': 'weekday', '2027-02-08': 'twelve' } as const;
    const switched = ctxFor('2027-02', 1, { dayTypeOverrides });
    expect(found(switched, 'M12', strip({ 5: 'R1', 6: 'R12' }))).toEqual([]);
    expect(found(switched, 'M12', strip({ 5: 'R1', 7: 'R12' })).map((f) => f.message))
      .toEqual(['víkendových směn: 1 (min. 2)']);
  });
  it('counts the shifts on the Saturdays and Sundays of the month in the stats', () => {
    // R1 on Mon 1, Sat 6 and Sun 7 (N), DOV on Sat 13, x on Sun 14, N12 on Sat 20
    const month = strip({ 0: 'R1', 5: 'R1', 6: 'N', 12: 'DOV', 13: 'x', 19: 'N12' });
    expect(run(c, rowsOf(c, [month])).persons[0].weekend).toBe(3);
  });
  it('follows the minimum in the settings and quotes it', () => {
    const three = ctxFor('2027-02', 1, { minWeekendShifts: 3 });
    expect(found(three, 'M12', r12(5, 6))).toEqual([{
      rule: 'M12', severity: 'warning', person: 0, days: [],
      message: 'víkendových směn: 2 (min. 3)', penalty: WARNING,
    }]);
    expect(found(ctxFor('2027-02', 1, { minWeekendShifts: 0 }), 'M12')).toEqual([]);
  });
  it('is asked of everyone, also of someone who joins in the month', () => {
    const joiner = ctxFor('2027-02', [{ activeFrom: '2027-02-15' }]);
    expect(found(joiner, 'M12').map((f) => f.penalty)).toEqual([2 * WARNING]);
  });
  it('is judged for each person on their own', () => {
    const two = ctxFor('2027-02', 2);
    expect(found(two, 'M12', r12(5, 6)).map((f) => [f.person, f.penalty]))
      .toEqual([[1, 2 * WARNING]]);
  });
  it('counts the shifts of the month only', () => {
    const withTail = run(c, rowsOf(c, [r12(5)], ['R12 R12 R12 R12 R12 R12 R12']));
    expect(rules(withTail, 'M12')).toHaveLength(1);
  });
  it('is no must unit, however many shifts are short', () => {
    const k = bare([{}]);
    const none = run(k, rowsOf(k, []));
    expect([none.persons[0].mustUnits, none.mustUnits, none.score]).toEqual([0, 0, 2 * WARNING]);
    // The FPD is 0, so each R12 (11.5 h) is overtime (W1), which the score holds as well.
    const one = run(k, rowsOf(k, [r12(5)]));
    expect([one.persons[0].mustUnits, one.mustUnits, one.score])
      .toEqual([0, 0, WARNING + 11.5 * OVERTIME_PER_HOUR]);
    const met = run(k, rowsOf(k, [r12(5, 6)]));
    expect([met.persons[0].mustUnits, met.mustUnits, met.score])
      .toEqual([0, 0, 23 * OVERTIME_PER_HOUR]);
  });
});
