import { describe, it, expect, vi } from 'vitest';
import { ctxFor, noWishes, rowsOf, run } from '../../test/rulekit';
import { defaultSettings } from '../defaults';
import { fmtH } from '../format';
import { evaluateDay } from './day';
import { evaluateMonth } from './evaluate';
import { evaluatePerson } from './person';
import type { Finding } from './types';
import { GAP, HARD } from './weights';

// Every call of fmtH is counted, so that a test can see whether a message text was built.
vi.mock('../format', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../format')>();
  return { ...actual, fmtH: vi.fn(actual.fmtH) };
});

const c = ctxFor('2027-02', 1);
/** Sat 6, Sun 7, Sat 13, Sun 14 and Sat 20 Feb 2027. */
const five = '- - - - - R12 R12 | - - - - - R12 R12 | - - - - - R12';

describe('PersonStats', () => {
  // January 2027: Fri 1 Jan is a holiday. The tail is Fri 25 Dec to Thu 31 Dec 2026, with the 25th
  // and 26th holidays.
  const j = ctxFor('2027-01', 1);
  const month = 'N12 R12 R12 | R1 R2 O20 O | N';
  const tail = 'R12 N12 R12 - - - N12';

  it('counts hours, shifts and nights of the month', () => {
    const { persons } = run(j, rowsOf(j, [month], [tail]));
    expect(persons[0]).toEqual({
      hours: 3 * 11.5 + 5 * 7.5,
      twelve: 3,
      claimedTwelve: 0, // nothing is pinned
      nights: 2, // N12 and N
      weekend: 2, // R12 on Sat 2 and Sun 3 Jan
      perShift: [1, 1, 1, 1, 1], // R1, R2, O20, O, N
      // N12 -> R12 leaves no rest (M2), 72 h is below the FPD of 157.5 h (M6), Thu 31 Dec to Fri
      // 8 Jan are 9 days in a row, 3 over the maximum (M9), the windows of 7 days from Fri 1
      // and Sat 2 Jan hold no rest of 35 h (M11), and the nights of 31 Dec and 1 Jan are followed
      // by no day off (W4c)
      mustUnits: 1 + 1 + 3 + 2 + 1,
    });
  });
  it('does not count the previous month, though it holds 12-hour shifts', () => {
    const { persons } = run(j, rowsOf(j, [], [tail]));
    expect(persons[0]).toMatchObject({
      hours: 0,
      twelve: 0,
      nights: 0,
    });
    expect(persons[0].perShift).toEqual([0, 0, 0, 0, 0]);
  });
  it('counts the claimed holiday shifts of the month, not those of the tail or empty cells', () => {
    // Fri 25 Dec 2026 (in the tail) and Fri 1 Jan are holidays, and a shift is pinned on both
    const k = ctxFor('2027-01', [{ pinned: { '2026-12-25': 'R12', '2027-01-01': 'N12' } }]);
    expect(k.people[0].claimed[0]).toBe(1); // the context claims the tail day as well
    expect(run(k, rowsOf(k, ['N12 R12'], ['R12'])).persons[0])
      .toMatchObject({ twelve: 2, claimedTwelve: 1 }); // Sat 2 Jan is no holiday
    // the claim stands on the shift in the row: with 1 Jan empty there is nothing to count
    expect(run(k, rowsOf(k, ['- R12'], ['R12'])).persons[0])
      .toMatchObject({ twelve: 1, claimedTwelve: 0 });
  });
  it('credits the hours of each code from the settings', () => {
    const shifts = { ...defaultSettings().shifts, R1: { start: 360, end: 840, hours: 8.25 } };
    const k = ctxFor('2027-02', 1, { shifts, absenceHours: 8 });
    // R1 8.25 h, four absences 8 h each, and a request nothing
    expect(run(k, rowsOf(k, ['R1 DOV x MD OP NEM'])).persons[0].hours).toBe(8.25 + 4 * 8);
  });
  it('gives the stats of each person, in the order of the context', () => {
    const t = ctxFor('2027-02', 2);
    const { persons } = run(t, rowsOf(t, ['R1', 'N12']));
    expect(persons.map((s) => [s.hours, s.nights])).toEqual([[7.5, 0], [11.5, 1]]);
  });
});

describe('DayStats and evaluateDay', () => {
  const t = ctxFor('2027-02', 3);
  it('counts a missing person for each code short of its minimum', () => {
    const rows = rowsOf(t, ['R2', 'R2', 'R2']);
    expect(evaluateDay(t, t.first, rows)).toEqual({ score: 4 * GAP, stats: { mustUnits: 4 } });
  });
  it('scores HARD for each extra person and GAP for each missing one, and counts them all', () => {
    // two extra on R1; R2, O20, O and N missing
    expect(evaluateDay(t, t.first, rowsOf(t, ['R1', 'R1', 'R1']))).toEqual({
      score: 2 * HARD + 4 * GAP,
      stats: { mustUnits: 6 },
    });
    // nobody on R1, which wants three: three missing, besides the four other gaps
    const coverage = { ...defaultSettings().coverage, R1: { min: 3, max: 3 } };
    const k = ctxFor('2027-02', 3, { coverage });
    expect(evaluateDay(k, k.first, rowsOf(k, []))).toEqual({
      score: 7 * GAP,
      stats: { mustUnits: 7 },
    });
  });
  it('counts one unit for each missing or extra person on a 12-hour day', () => {
    const rows = rowsOf(t, ['- - - - - R12', '- - - - - R12']);
    expect(evaluateDay(t, t.first + 5, rows))
      .toEqual({ score: HARD + GAP, stats: { mustUnits: 2 } });
  });
  it('asks nothing of a 12-hour day for the weekday shifts', () => {
    const rows = rowsOf(t, ['- - - - - R2']);
    expect(evaluateDay(t, t.first + 5, rows))
      .toEqual({ score: 2 * GAP, stats: { mustUnits: 2 } });
  });
  it('gives one DayStats per day of the month in evaluateMonth', () => {
    const ev = run(t, rowsOf(t, ['R2']));
    expect(ev.days).toHaveLength(28);
    expect(ev.days[0]).toEqual({ mustUnits: 4 });
    expect(ev.days[5]).toEqual({ mustUnits: 2 });
  });
});

describe('evaluatePerson', () => {
  it('uses the preferences, the FPD and the active days of person p', () => {
    const t = ctxFor('2027-02', [{}, {}, { activeFrom: '2027-02-15' }]);
    const row = rowsOf(t, ['N', 'N', 'N'])[0];
    const findingsOf = (p: number) => {
      const found: Finding[] = [];
      evaluatePerson(t, p, row, (f) => found.push(f));
      return found;
    };
    const rulesOf = (p: number, severity: Finding['severity']) =>
      findingsOf(p).filter((f) => f.severity === severity).map((f) => f.rule).sort();
    // everyone is short of FPD (M6), and of the weekend minimum (M12, a warning), with a single
    // night
    for (const p of [0, 1, 2]) {
      expect([rulesOf(p, 'must'), rulesOf(p, 'warning')]).toEqual([['M6'], ['M12']]);
    }
    expect(evaluatePerson(t, 2, row).stats.mustUnits).toBe(1);
  });
  it('measures person p against the FPD of person p', () => {
    const t = ctxFor('2027-02', [{}, { activeFrom: '2027-02-15' }]); // FPD 150 h and 75 h
    const tenDays = [...Array(14).fill('-'), ...Array(10).fill('R1')].join(' '); // 75 h from Mon 15
    const [row] = rowsOf(t, [tenDays]);
    const short = (p: number) => {
      const found: Finding[] = [];
      evaluatePerson(t, p, row, (f) => found.push(f));
      return found.some((f) => f.rule === 'M6');
    };
    expect([short(0), short(1)]).toEqual([true, false]);
  });
});

describe('the sink', () => {
  // M2 (O -> R1), M6 and, with no weekend shift, M12 (a warning)
  const row = rowsOf(c, ['O R1 -'])[0];
  it('gets every finding of a person, and changes neither the score nor the stats', () => {
    const seen: Finding[] = [];
    const withSink = evaluatePerson(c, 0, row, (f) => seen.push(f));
    expect(withSink).toEqual(evaluatePerson(c, 0, row));
    const musts = seen.filter((f) => f.severity === 'must');
    expect(musts.map((f) => f.rule).sort()).toEqual(['M2', 'M6']);
    expect(seen.filter((f) => f.severity === 'warning').map((f) => f.rule)).toEqual(['M12']);
  });
  it('gets every finding of a day, and changes nothing else', () => {
    const t = ctxFor('2027-02', 2);
    const rows = rowsOf(t, ['- - - - - R12', '- - - - - R12']);
    const seen: Finding[] = [];
    const withSink = evaluateDay(t, t.first + 5, rows, (f) => seen.push(f));
    expect(withSink).toEqual(evaluateDay(t, t.first + 5, rows));
    expect(seen.map((f) => f.message).sort()).toEqual(['R12 2×', 'chybí N12']);
  });
  it('is not needed for the score: evaluateMonth gives the same without explain', () => {
    const rows = rowsOf(c, ['O R1']);
    const quiet = evaluateMonth(c, rows);
    const loud = evaluateMonth(c, rows, true);
    expect(quiet.findings).toEqual([]);
    expect(loud.findings.length).toBeGreaterThan(0);
    expect({ ...loud, findings: [] }).toEqual(quiet);
  });
  it('builds no message text unless a sink is given', () => {
    const broken = rowsOf(c, ['O R1']); // breaks M2 and M6, which both format hours
    vi.mocked(fmtH).mockClear();
    evaluatePerson(c, 0, broken[0]);
    expect(fmtH).not.toHaveBeenCalled();
    evaluatePerson(c, 0, broken[0], () => undefined);
    expect(fmtH).toHaveBeenCalled();
  });
});

describe('evaluateMonth', () => {
  it('sums the scores of the persons and the days, and counts the must units of both', () => {
    const t = ctxFor('2027-02', 3, { wishLevels: noWishes() });
    const rows = rowsOf(t, ['R1 R2 O', 'O R1 - N', 'N12 - - - - R12']);
    const ev = evaluateMonth(t, rows);
    let score = 0;
    let units = 0;
    t.people.forEach((_, p) => {
      const r = evaluatePerson(t, p, rows[p]);
      score += r.score;
      units += r.stats.mustUnits;
    });
    for (let d = t.first; d < t.days.length; d++) {
      const r = evaluateDay(t, d, rows);
      score += r.score;
      units += r.stats.mustUnits;
    }
    expect(ev.score).toBeCloseTo(score, 3);
    expect(ev.mustUnits).toBe(units);
    expect(ev.persons).toHaveLength(3);
    expect(ev.days).toHaveLength(28);
  });
  it('lists musts first, then by first day, those without a day last', () => {
    const t = ctxFor('2027-02', 2);
    const ev = run(t, rowsOf(t, [`${five} | - - R12 R12`, 'O R1']));
    const first = (f: Finding) =>
      f.days.length > 0 ? Math.min(...f.days) : Number.MAX_SAFE_INTEGER;
    const severities = ev.findings.map((f) => f.severity);
    const mustsFirst = (a: string, b: string) => (a === b ? 0 : a === 'must' ? -1 : 1);
    expect(severities).toEqual([...severities].sort(mustsFirst));
    const musts = ev.findings.filter((f) => f.severity === 'must');
    const keys = musts.map(first);
    expect(keys).toEqual([...keys].sort((a, b) => a - b));
    expect(musts.slice(-2).map((f) => [f.rule, f.person])).toEqual([['M6', 0], ['M6', 1]]);
    // the second person has no weekend shift either: M12, a warning, after every must
    expect(ev.findings.filter((f) => f.severity === 'warning').map((f) => [f.rule, f.person]))
      .toEqual([['M12', 1]]);
  });
  it('scores what it lists: with the wishes off, the score is the sum of the penalties', () => {
    const t = ctxFor('2027-02', [{}, {}, {}], { wishLevels: noWishes() });
    const ev = run(t, rowsOf(t, [
      'R1 N - N', // a single day off after the night of Tue: W4c; no weekend shift: M12
      `${five} | - - R12 R12`, // R12 on weekdays: M1 on those days
      'O R1 R12 - - - N12 N | N DOV', // M2, M4; a single weekend shift: M12
    ]));
    const musts = ev.findings.filter((f) => f.severity === 'must');
    expect(new Set(musts.map((f) => f.rule))).toEqual(new Set(['M1', 'M2', 'M4', 'M6', 'W4c']));
    const warnings = ev.findings.filter((f) => f.severity === 'warning');
    expect(warnings.map((f) => [f.rule, f.person])).toEqual([['M12', 0], ['M12', 2]]);
    expect(ev.score).toBeCloseTo(ev.findings.reduce((sum, f) => sum + f.penalty, 0), 3);
  });
});

const KEPT = new Set(['M1', 'M2', 'M4', 'M6', 'M9', 'M10', 'M11', 'M12', 'W1', 'W4b', 'W4c']);

describe('the rules of Phase 2', () => {
  it('lists no rule that Phase 2 deletes, on a month built to break them', () => {
    // Default settings. A never works nights and leaves the team on 20 February; A's strip has an
    // R12 on a weekday (M8), a shift after the 20th (M3), more 12-hour shifts than
    // maxTwelvePerMonth (M5) and a single N (S1, W4a, W4d). B and C alternate R1 and O20 (W2, W3)
    // and share weekends and shifts unevenly.
    const t = ctxFor('2027-02', [{ prefs: { nights: 'never' }, activeTo: '2027-02-20' }, {}, {}]);
    const a = 'R12 R1 N - - R12 R12 | R12 - - - - R12 R12 | R12 R12 - - - - - | R1 R1 R1';
    const b = 'R1 O20 R1 O20 R1 O20 R1 | O20 R1 O20 R1 O20 R1 O20 | R1 O20 R1 O20 - - - | - - - -';
    const c = 'O20 R1 O20 R1 O20 R1 O20 | R1 O20 R1 O20 R1 O20 R1 | O20 R1 O20 R1 - - - | - - - -';
    const found = run(t, rowsOf(t, [a, b, c])).findings.map((f) => f.rule);
    expect(found).toContain('M1'); // the strips do break the rules that stay
    expect(found.filter((rule) => !KEPT.has(rule))).toEqual([]);
  });
});
