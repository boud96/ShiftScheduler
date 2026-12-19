import { describe, it, expect, vi } from 'vitest';
import { ctxFor, rowsOf } from '../../test/rulekit';
import { evaluateMonth, tier } from './evaluate';
import type { Finding } from './types';

// evaluateDay is replaced by one that reports a wish, with the message 'wish', on day 1 of the
// month and nothing else. So there is a wish whose day comes before that of M6, which names none,
// and the order of the findings shows whether musts really come first. The persons are real:
// whatever wishes they report belong to the engine, so the test looks at the musts and at the
// grouping, never at the full list.
vi.mock('./day', () => ({
  evaluateDay: (
    ctx: { first: number },
    d: number,
    _rows: Uint8Array[],
    sink?: (f: unknown) => void,
  ) => {
    if (sink && d === ctx.first) {
      sink({ rule: 'W4b', severity: 'wish', person: null, days: [d], message: 'wish', penalty: 1 });
    }
    return { score: 0, stats: { mustUnits: 0 } };
  },
}));

describe('evaluateMonth order of findings', () => {
  it('puts musts before wishes, whatever the day', () => {
    // no weekend minimum, so that the weekend shifts nobody has are no must here
    const c = ctxFor('2027-02', 2, { minWeekendShifts: 0 });
    // O R1 breaks M2 on day 1-2, and both people are below FPD (M6, which has no day)
    const ev = evaluateMonth(c, rowsOf(c, ['O R1', '-']), true);

    const musts = ev.findings.filter((f) => f.severity === 'must');
    expect(musts.map((f) => f.rule)).toEqual(['M2', 'M6', 'M6']);

    // every must comes before every wish
    const severities = ev.findings.map((f) => f.severity);
    expect(severities.slice(0, musts.length).every((s) => s === 'must')).toBe(true);
    expect(severities.slice(musts.length).every((s) => s === 'wish')).toBe(true);
    // and the wish of day 1 is one of those wishes, though its day is before M6, which has none
    const wishAt = ev.findings.findIndex((f) => f.message === 'wish');
    expect(wishAt).toBeGreaterThanOrEqual(musts.length);
  });
});

describe('tier', () => {
  const finding = (patch: Partial<Finding>): Finding => ({
    rule: 'W1',
    severity: 'wish',
    person: 0,
    days: [],
    message: '',
    penalty: 1,
    ...patch,
  });

  // The checks list takes its order from this: the engine sorts by it, and so does Kontrola.
  it('puts a must before a wish', () => {
    const must = tier(finding({ rule: 'M6', severity: 'must' }));
    const wish = tier(finding({}));
    expect(must).toBeLessThan(wish);
  });

  it('is the same for every wish, and for every must', () => {
    expect(tier(finding({ rule: 'W4c' }))).toBe(tier(finding({ rule: 'W1' })));
    expect(tier(finding({ rule: 'M12', severity: 'must' }))).toBe(
      tier(finding({ rule: 'M1', severity: 'must' })),
    );
  });
});
