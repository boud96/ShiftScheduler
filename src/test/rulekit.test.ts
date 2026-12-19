import { describe, it, expect } from 'vitest';
import { Code } from '../domain/codes';
import { defaultSettings, newPerson } from '../domain/defaults';
import { evaluateMonth } from '../domain/rules/evaluate';
import type { Finding } from '../domain/rules/types';
import { BASE_WEIGHTS, HARD, WARNING } from '../domain/rules/weights';
import { brief, ctxFor, noWishes, rowsOf, rules, run, units } from './rulekit';

/** The non-empty cells of a row as [index, code] pairs. */
const used = (row: Uint8Array) => Array.from(row).flatMap((v, i) => (v === Code.EMPTY ? [] : [[i, v]]));

describe('ctxFor', () => {
  it('makes the given number of default people, p1, p2, ...', () => {
    const c = ctxFor('2027-02', 3);
    expect(c.month).toBe('2027-02');
    expect(c.first).toBe(7);
    expect(c.days).toHaveLength(7 + 28);
    expect(c.people.map((p) => p.id)).toEqual(['p1', 'p2', 'p3']);
    expect(c.people.map((p) => p.fpd)).toEqual([150, 150, 150]);
    expect(c.people.every((p) => p.active.every((a) => a === 1))).toBe(true);
    expect(c.people[0].prefs).toEqual(newPerson('x', 'x').prefs);
  });
  it('lays each patch over a default person', () => {
    const c = ctxFor('2027-02', [
      { prefs: { nights: 'never' } },
      { activeFrom: '2027-02-15', activeTo: '2027-02-21' }, // Mon 15 - Sun 21
      {},
    ]);
    expect(c.people[0].prefs).toEqual({ ...newPerson('x', 'x').prefs, nights: 'never' });
    expect(c.people[1].fpd).toBe(5 * 7.5);
    expect(c.people[2].prefs.nights).toBe('normal');
  });
  it('pins the shifts of a patch, and a pinned 12-hour shift on a holiday is claimed', () => {
    // Fri 1 Jan 2027 is a public holiday, Sat 2 Jan is not
    const c = ctxFor('2027-01', [
      { pinned: { '2027-01-01': 'R12', '2027-01-02': 'R12', '2027-01-04': 'R1' } },
      {},
    ]);
    expect(Array.from(c.people[0].claimed.subarray(c.first, c.first + 5))).toEqual([1, 0, 0, 0, 0]);
    expect(c.people[1].claimed.every((x) => x === 0)).toBe(true);
  });
  it('stores the code of a patch on day 1 of the next month, also past the end of a year', () => {
    const c = ctxFor('2027-02', [{ nextDay: 'x' }, {}, { nextDay: 'R1' }]);
    expect(c.people.map((p) => p.nextDay)).toEqual([Code.X, Code.EMPTY, Code.R1]);
    const december = ctxFor('2027-12', [{ nextDay: 'DOV' }]);
    expect(december.people[0].nextDay).toBe(Code.DOV);
  });
  it('stores the codes of a patch on the 7 days before the tail, which are no cells of the rows', () => {
    // February's tail starts on Mon 25 January: a night on Sun 24 ends at 06:00 that day, and an
    // R1 on Mon 18, the first of the 7 days, at 14:00 a week before
    const c = ctxFor('2027-02', [{ before: '- - - - - - N' }, {}, { before: 'R1 | x' }]);
    expect(c.people.map((p) => p.restBefore)).toEqual([360, null, -7 * 1440 + 840]);
    expect(ctxFor('2027-01', [{ before: '- - - - - - N12' }]).people[0].restBefore).toBe(360);
    expect(() => ctxFor('2027-02', [{ before: 'R1 R1 R1 R1 R1 R1 R1 R1' }])).toThrow('room for 7');
    expect(() => ctxFor('2027-02', [{ before: 'R3' }])).toThrow('Unknown code "R3"');
  });
  it('lays the settings over the defaults', () => {
    const wishLevels = { ...defaultSettings().wishLevels, W4b: 5 as const };
    const c = ctxFor('2027-02', 1, { minRestHours: 10, wishLevels });
    expect(c.settings.minRestHours).toBe(10);
    expect(c.settings.maxTwelvePerMonth).toBe(3);
    expect(c.weights.W4b).toBe(BASE_WEIGHTS.W4b * 4);
  });
});

describe('rowsOf', () => {
  const c = ctxFor('2027-02', 3);

  it('gives an empty row per person, as long as the context, when there are no strips', () => {
    const rows = rowsOf(c, []);
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r.length)).toEqual([35, 35, 35]);
    expect(rows.map(used)).toEqual([[], [], []]);
  });
  it('reads a month strip and a tail strip per person, and leaves the rest empty', () => {
    const rows = rowsOf(c, ['R1 R2', '- O'], ['N', '- - - - - - N12']);
    expect(rows.map(used)).toEqual([
      [[0, Code.N], [7, Code.R1], [8, Code.R2]],
      [[6, Code.N12], [8, Code.O]],
      [],
    ]);
  });
  it('reads codes in any case, and the requests and absences', () => {
    const [row] = rowsOf(c, ['x X dov Nem']);
    expect(used(row)).toEqual([[7, Code.X], [8, Code.X], [9, Code.DOV], [10, Code.NEM]]);
  });
  it('ignores | whether or not spaces surround it', () => {
    const [row] = rowsOf(c, ['R1 R2|R1 | R2']);
    expect(used(row)).toEqual([[7, Code.R1], [8, Code.R2], [9, Code.R1], [10, Code.R2]]);
  });
  it('fills a whole month or tail exactly', () => {
    const [row] = rowsOf(c, [Array(28).fill('R1').join(' ')], [Array(7).fill('N').join(' ')]);
    expect(used(row)).toHaveLength(35);
  });
  it('rejects what it cannot place instead of dropping it', () => {
    expect(() => rowsOf(c, ['R1 R3'])).toThrow('Unknown code "R3"');
    expect(() => rowsOf(c, [Array(29).fill('R1').join(' ')])).toThrow('room for 28');
    expect(() => rowsOf(c, [], [Array(8).fill('N').join(' ')])).toThrow('room for 7');
    expect(() => rowsOf(c, ['R1', 'R1', 'R1', 'R1'])).toThrow('More strips than the 3 people');
  });
});

describe('run, rules, brief, units and noWishes', () => {
  const c = ctxFor('2027-02', 1);
  const wish = (penalty: number): Finding =>
    ({ rule: 'W1', severity: 'warning', person: 0, days: [], message: 'přesčas', penalty });

  it('run evaluates the month with the explanations on', () => {
    const rows = rowsOf(c, ['O R1']);
    expect(run(c, rows)).toEqual(evaluateMonth(c, rows, true));
    expect(run(c, rows).findings.length).toBeGreaterThan(0);
  });
  it('rules picks the findings of one rule, and gives none for a rule that found nothing', () => {
    const ev = run(c, rowsOf(c, ['O R1']));
    expect(rules(ev, 'M2').map((f) => f.rule)).toEqual(['M2']);
    expect(rules(ev, 'M6')).toHaveLength(1);
    expect(rules(ev, 'M9')).toEqual([]);
  });
  it('brief gives the level, the penalty, the days and the text of each finding of a rule', () => {
    // N on Mon 1 ends on the morning of a request (M4), and there is no weekend shift (M12)
    const ev = run(c, rowsOf(c, ['N x']));
    expect(brief(ev, 'M4')).toEqual([{
      severity: 'must',
      penalty: HARD,
      days: [7, 8],
      message: 'noční N končí ráno v den, kdy je x',
    }]);
    expect(brief(ev, 'M12')).toEqual([{
      severity: 'warning',
      penalty: 2 * WARNING,
      days: [],
      message: 'víkendových směn: 0 (min. 2)',
    }]);
    expect(brief(ev, 'M9')).toEqual([]);
  });
  it('units counts the findings of a must, whatever their penalty', () => {
    // O -> R1 leaves 8 h of rest: one finding of M2, however much HARD it is worth
    const ev = run(c, rowsOf(c, ['O R1']));
    expect(rules(ev, 'M2')[0].penalty).toBe(1e9);
    expect(units(ev, c, 'M2')).toBe(1);
    expect(units(ev, c, 'M9')).toBe(0);
  });
  it('units counts the findings of every rule with a fixed penalty, red or a warning', () => {
    // R1 from Mon 1 to Sat 6, one day off, R1 on Mon 8 (M10, a warning); N on Thu 11 and R1 on the
    // morning it ends (W4c, red); a single weekend shift, on Sat 6 (M12, WARNING for the one short)
    const ev = run(c, rowsOf(c, ['R1 R1 R1 R1 R1 R1 - | R1 - - N R1']));
    expect(rules(ev, 'M12')[0].penalty).toBe(WARNING);
    expect([units(ev, c, 'M10'), units(ev, c, 'W4c'), units(ev, c, 'M12')]).toEqual([1, 1, 1]);
  });
  it('units divides the penalties of a wish by its weight', () => {
    const ev = { ...run(c, rowsOf(c, [])), findings: [wish(30), wish(15)] };
    expect(units(ev, c, 'W1')).toBe(45 / BASE_WEIGHTS.W1);
    expect(units(ev, c, 'W4b')).toBe(0);
    const strong = ctxFor('2027-02', 1, { wishLevels: { ...defaultSettings().wishLevels, W1: 5 } });
    expect(units(ev, strong, 'W1')).toBe(45 / (BASE_WEIGHTS.W1 * 4));
  });
  it('units of a wish that is switched off is 0, not NaN', () => {
    const off = ctxFor('2027-02', 1, { wishLevels: noWishes() });
    const ev = { ...run(off, rowsOf(off, [])), findings: [wish(0)] };
    expect(units(ev, off, 'W1')).toBe(0);
  });
  it('noWishes gives fresh levels with every wish off, so that every weight is 0', () => {
    const levels = noWishes();
    expect(Object.keys(levels).sort()).toEqual(Object.keys(defaultSettings().wishLevels).sort());
    expect(Object.values(levels).every((level) => level === 0)).toBe(true);
    expect(noWishes()).not.toBe(levels);
    const off = ctxFor('2027-02', 1, { wishLevels: noWishes() });
    expect(Object.values(off.weights).every((weight) => weight === 0)).toBe(true);
  });
});
