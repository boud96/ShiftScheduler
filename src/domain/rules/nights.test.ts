import { describe, it, expect } from 'vitest';
import { mulberry32 } from '../../generator/rng';
import { brief, ctxFor, rowsOf, run } from '../../test/rulekit';
import type { PersonPatch } from '../../test/rulekit';
import { Code, isNight, isShift } from '../codes';
import type { MonthContext } from '../context';
import { defaultSettings } from '../defaults';
import type { Level } from '../types';
import { evaluateMonth } from './evaluate';
import { afterNights, beforeNights } from './nights';
import type { Finding, PersonStats, RuleId } from './types';
import { BASE_WEIGHTS, HARD, LEVEL_MULT } from './weights';

// February 2027 starts on a Monday: day k of the month (counted from 0) is weekday k mod 7, and its
// weekends are days 5-6, 12-13, 19-20 and 26-27. A strip starts on Mon 1 February; a tail strip
// holds the 7 days before it, Mon 25 to Sun 31 January.
const t = ctxFor('2027-02', 1);
const d = t.first;
const atEnd = (strip: string) => `${'- '.repeat(26)}${strip}`; // from Sat 27 February
const of = (c: MonthContext, strip: string, id: RuleId) => brief(run(c, rowsOf(c, [strip])), id);

describe('nights', () => {
  it.each([
    ['N N N R1', [2, 3], 'po nočních žádný den volna (min. 2)'],
    ['N N N - R1', [2, 3, 4], 'po nočních jen 1 den volna (min. 2)'],
  ])('W4c is red after the nights of %s', (strip, days, message) => {
    expect(of(t, strip, 'W4c')).toEqual([
      { severity: 'must', penalty: HARD, days: days.map((k) => d + k), message },
    ]);
  });
  it('W4c lets the next shift start on the third day', () =>
    expect(of(t, 'N N N - - R12', 'W4c')).toEqual([]));
  it(
    'W4c reads the day stored for day 1 of the next month after a block that ends on the last day',
    () => {
      const next = ctxFor('2027-02', [{ nextDay: 'R1' }]);
      expect(of(next, atEnd('N12 N12'), 'W4c')).toEqual([{ severity: 'must', penalty: HARD,
        days: [next.days.length - 1], message: 'po nočních žádný den volna (min. 2)' }]);
      expect(of(t, atEnd('N12 N12'), 'W4c')).toEqual([]); // nothing stored after the month
    },
  );
  it(
    'W4b warns of a shift on the day before the first night, and of nothing two days before',
    () => {
      expect(of(t, 'R1 N N', 'W4b')).toEqual([{ severity: 'warning', penalty: t.weights.W4b,
        days: [d, d + 1], message: 'před nočními chybí den volna' }]);
      expect(of(t, 'R1 - N N', 'W4b')).toEqual([]);
    },
  );
});

// --- Beyond the brief: what its examples leave open ---------------------------------------------

const NONE = 'po nočních žádný den volna (min. 2)';
const ONE = 'po nočních jen 1 den volna (min. 2)';
const BEFORE = 'před nočními chybí den volna';

/** `n` empty days, then `codes`. */
const pad = (n: number, ...codes: string[]) => [...Array(n).fill('-'), ...codes].join(' ');
/** What the findings of rule `id` say, their days counted from day 1 (the tail is negative). */
const said = (id: RuleId, strip: string, tail = '', c: MonthContext = t) =>
  brief(run(c, rowsOf(c, [strip], [tail])), id).map((f) => ({
    message: f.message,
    days: f.days.map((k) => k - c.first),
  }));
/** Stats with nothing counted, for a rule called on its own. */
const fresh = (c: MonthContext = t): PersonStats => ({
  ...evaluateMonth(c, rowsOf(c, [])).persons[0],
  mustUnits: 0,
});

describe('W4c in detail', () => {
  it('asks nothing when no shift follows the nights, or none before the third day', () => {
    expect(said('W4c', 'N N N')).toEqual([]);
    expect(said('W4c', 'N N N -')).toEqual([]);
    expect(said('W4c', 'N N N - x DOV R1')).toEqual([]);
    expect(said('W4c', pad(24, 'N', 'N', 'N'))).toEqual([]); // Sun 28 is off, then the month ends
    expect(said('W4c', pad(27, 'N12'))).toEqual([]); // the nights reach the last day
  });
  it.each(['R1', 'R2', 'O20', 'O', 'R12'])('is red for %s on the morning the nights end', (c) => {
    expect(said('W4c', `N N N ${c}`)).toEqual([{ message: NONE, days: [2, 3] }]);
  });
  it.each(['R1', 'R2', 'O20', 'O', 'N', 'R12', 'N12'])(
    'is red for %s after a single day off: no shift is mild enough',
    (code) => expect(said('W4c', `N N N - ${code}`)).toEqual([{ message: ONE, days: [2, 3, 4] }]),
  );
  it('takes a request or an absence for a day off', () => {
    for (const off of ['x', 'DOV', 'MD', 'OP', 'NEM']) {
      expect(said('W4c', `N N N ${off} R1`)).toEqual([{ message: ONE, days: [2, 3, 4] }]);
      expect(said('W4c', `N N N ${off} ${off} R1`)).toEqual([]);
    }
  });
  it('judges each block of nights on its own, a single night too', () => {
    expect(said('W4c', 'N N - R1 - N12 R12')).toEqual([
      { message: ONE, days: [1, 2, 3] },
      { message: NONE, days: [5, 6] },
    ]);
    // a night taken out of a block splits it in two: the first ends a day before the second
    expect(said('W4c', 'N - N')).toEqual([{ message: ONE, days: [0, 1, 2] }]);
  });
  it('looks at the first days of the month after nights at the end of the last one', () => {
    expect(said('W4c', 'R1', '- - - - N N N')).toEqual([{ message: NONE, days: [-1, 0] }]);
    expect(said('W4c', '- R1', '- - - - N N N')).toEqual([{ message: ONE, days: [-1, 0, 1] }]);
    expect(said('W4c', 'R1', '- - - N N N -')).toEqual([{ message: ONE, days: [-2, -1, 0] }]);
    expect(said('W4c', '', '- - N N N - R1')).toEqual([]); // all of it last month's
    expect(said('W4c', '', '- - - N N R1 -')).toEqual([]);
  });
  it('sees a shift on the last day of the month', () => {
    expect(said('W4c', pad(23, 'N', 'N', 'N', '-', 'R1'))).toEqual([
      { message: ONE, days: [25, 26, 27] },
    ]);
  });
  it('reads the day stored for day 1 of the next month as the day after the one day off', () => {
    // N12 on Sat 27, Sun 28 off, and what is stored for Mon 1 March: no cell of the finding
    const next = (nextDay: 'R1' | 'N' | 'x') => ctxFor('2027-02', [{ nextDay }]);
    expect(said('W4c', pad(26, 'N12'), '', next('R1'))).toEqual([{ message: ONE, days: [26, 27] }]);
    expect(said('W4c', pad(26, 'N12'), '', next('N'))).toEqual([{ message: ONE, days: [26, 27] }]);
    expect(said('W4c', pad(26, 'N12'), '', next('x'))).toEqual([]);
    expect(said('W4c', pad(26, 'N12', 'R12'), '', next('x'))).toEqual([
      { message: NONE, days: [26, 27] },
    ]);
  });
  it('takes a night stored for day 1 of the next month for the rest of the block', () => {
    // the block goes on into March, and nothing is stored after its day 1
    for (const nextDay of ['N', 'N12'] as const) {
      expect(said('W4c', atEnd('N12 N12'), '', ctxFor('2027-02', [{ nextDay }]))).toEqual([]);
    }
  });
  it('does not look at a person who is not in the team on day 1 of the next month', () => {
    const gone = ctxFor('2027-02', [{ nextDay: 'R1', activeTo: '2027-02-28' }]);
    expect(said('W4c', atEnd('N12 N12'), '', gone)).toEqual([]);
  });
  it('costs HARD and a must unit for each finding, with a sink or without', () => {
    const [row] = rowsOf(t, ['N N - R1 - N12 R12']);
    const quiet = fresh();
    const loud = fresh();
    const seen: Finding[] = [];
    expect(afterNights(t, 0, row, loud, (f) => seen.push(f))).toBe(2 * HARD);
    expect(afterNights(t, 0, row, quiet)).toBe(2 * HARD);
    expect([loud.mustUnits, quiet.mustUnits]).toEqual([2, 2]);
    expect(seen.map((f) => [f.rule, f.severity, f.person, f.penalty])).toEqual([
      ['W4c', 'must', 0, HARD],
      ['W4c', 'must', 0, HARD],
    ]);
  });
});

describe('W4b in detail', () => {
  it.each(['R1', 'R2', 'O20', 'O', 'R12'])('warns of %s on the day before the nights', (code) => {
    expect(said('W4b', `${code} N N`)).toEqual([{ message: BEFORE, days: [0, 1] }]);
  });
  it('asks nothing of nights with a day off before them, whatever lies two days before', () => {
    expect(said('W4b', 'N N N')).toEqual([]);
    expect(said('W4b', pad(10, 'N', 'N', 'N'))).toEqual([]);
    for (const off of ['-', 'x', 'DOV', 'OP']) {
      for (const code of ['R1', 'R2', 'O20', 'O', 'N', 'R12', 'N12']) {
        expect(said('W4b', `${code} ${off} N N N`)).toEqual([]);
      }
    }
  });
  it('judges each block of nights on its own, and only the blocks that start in the month', () => {
    expect(said('W4b', 'R1 N - R2 N N - O N12')).toEqual([
      { message: BEFORE, days: [0, 1] },
      { message: BEFORE, days: [3, 4] },
      { message: BEFORE, days: [7, 8] },
    ]);
    expect(said('W4b', 'N N', '- - - - R1 N N')).toEqual([]); // begun last month
    expect(said('W4b', 'N N N', '- - - - - - R1')).toEqual([{ message: BEFORE, days: [-1, 0] }]);
    expect(said('W4b', 'N N N', '- - - - - R1 -')).toEqual([]);
  });
  it('sees a night on the last day of the month', () => {
    expect(said('W4b', pad(26, 'R12', 'N12'))).toEqual([{ message: BEFORE, days: [26, 27] }]);
  });
  it('costs the weight of its level for each finding, and is not listed when switched off', () => {
    const at = (level: Level) =>
      ctxFor('2027-02', 1, { wishLevels: { ...defaultSettings().wishLevels, W4b: level } });
    const [row] = rowsOf(t, ['R1 N - R2 N N']);
    for (const level of [1, 2, 3, 4, 5] as const) {
      const weight = BASE_WEIGHTS.W4b * LEVEL_MULT[level];
      expect(of(at(level), 'R1 N', 'W4b')).toEqual([
        { severity: 'warning', penalty: weight, days: [d, d + 1], message: BEFORE },
      ]);
      expect(beforeNights(at(level), 0, row)).toBe(2 * weight);
    }
    expect(of(at(0), 'R1 N', 'W4b')).toEqual([]);
    expect(beforeNights(at(0), 0, row, () => expect.unreachable())).toBe(0);
  });
});

/**
 * W4c and W4b the slow way, from the words of the rules. Index `n` is day 1 of the next month,
 * `next` its stored code, and nothing is stored after it. A block of nights ends on day e when e
 * holds a night and e + 1 none. W4c: a shift on e + 1 is red on [e, e + 1], else a shift on e + 2
 * on [e, e + 1, e + 2]; the findings name the days before n, and count when one of them is a day of
 * the month. W4b: each night of the month whose day before holds a shift other than a night.
 */
function slowNights(ctx: MonthContext, row: Uint8Array, next: number) {
  const n = ctx.days.length;
  const code = (i: number) => (i < n ? row[i] : i === n ? next : Code.EMPTY);
  const after: Array<{ days: number[]; message: string }> = [];
  for (let e = 0; e <= n; e++) {
    if (!isNight(code(e)) || isNight(code(e + 1))) continue;
    const named = isShift(code(e + 1)) ? [e, e + 1] : isShift(code(e + 2)) ? [e, e + 1, e + 2] : [];
    const days = named.filter((k) => k < n);
    if (!days.some((k) => k >= ctx.first)) continue;
    after.push({ days, message: named.length === 2 ? NONE : ONE });
  }
  const before: Array<{ days: number[]; message: string }> = [];
  for (let s = ctx.first; s < n; s++) {
    const shiftBefore = isShift(code(s - 1)) && !isNight(code(s - 1));
    if (isNight(code(s)) && shiftBefore) before.push({ days: [s - 1, s], message: BEFORE });
  }
  return { after, before };
}

describe('the rules of nights, on rows of any kind', () => {
  /** People with different codes stored for day 1 of the next month. */
  const people: PersonPatch[] = [
    {}, { nextDay: 'R1' }, { nextDay: 'O' }, { nextDay: 'N' }, { nextDay: 'N12' }, { nextDay: 'x' },
  ];
  const ctx = ctxFor('2027-02', people);

  it('find what the rules say, and score alike with a sink or without', () => {
    const random = mulberry32(20270219);
    let listed = 0;
    for (let k = 0; k < 600; k++) {
      const p = k % people.length;
      const row = new Uint8Array(ctx.days.length);
      const dense = k % 2 === 0 ? 0.8 : 0.5; // some rows are dense, some sparse
      for (let i = 0; i < row.length; i++) {
        const r = random();
        if (r < dense) row[i] = 1 + Math.floor(random() * 7); // R1 to N12
        else if (r >= 0.93) row[i] = 8 + Math.floor(random() * 5); // an absence or x
      }
      const slow = slowNights(ctx, row, ctx.people[p].nextDay);

      const quiet = fresh(ctx);
      const loud = fresh(ctx);
      const after: Finding[] = [];
      const score = afterNights(ctx, p, row, loud, (f) => after.push(f));
      expect(after.map(({ days, message }) => ({ days, message }))).toEqual(slow.after);
      for (const f of after) {
        expect([f.rule, f.severity, f.person, f.penalty]).toEqual(['W4c', 'must', p, HARD]);
      }
      expect([score, loud.mustUnits]).toEqual([HARD * slow.after.length, slow.after.length]);
      expect([afterNights(ctx, p, row, quiet), quiet.mustUnits]).toEqual([score, loud.mustUnits]);

      const { W4b } = ctx.weights;
      const before: Finding[] = [];
      const cost = beforeNights(ctx, p, row, (f) => before.push(f));
      expect(before.map(({ days, message }) => ({ days, message }))).toEqual(slow.before);
      for (const f of before) {
        expect([f.rule, f.severity, f.person, f.penalty]).toEqual(['W4b', 'warning', p, W4b]);
      }
      expect(cost).toBe(W4b * slow.before.length);
      expect(beforeNights(ctx, p, row)).toBe(cost);

      listed += after.length + before.length;
    }
    expect(listed).toBeGreaterThan(1000); // the rows really did break both rules
  });
});
