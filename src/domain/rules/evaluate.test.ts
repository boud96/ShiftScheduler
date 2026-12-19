import { describe, it, expect, vi } from 'vitest';
import { ctxFor, rowsOf } from '../../test/rulekit';
import { evaluateMonth, tier } from './evaluate';
import type { Finding } from './types';

// evaluateDay is replaced by one that reports a warning, with the message 'warning', on day 1 of
// the month and nothing else. So there is a warning whose day comes before that of M6, which names
// none, and the order of the findings shows whether musts really come first. The persons are real:
// whatever warnings they report belong to the engine, so the test looks at the musts and at the
// grouping, never at the full list.
vi.mock('./day', () => ({
  evaluateDay: (
    ctx: { first: number },
    d: number,
    _rows: Uint8Array[],
    sink?: (f: unknown) => void,
  ) => {
    if (sink && d === ctx.first) {
      const message = 'warning';
      sink({ rule: 'W4b', severity: 'warning', person: null, days: [d], message, penalty: 1 });
    }
    return { score: 0, stats: { mustUnits: 0 } };
  },
}));

describe('evaluateMonth order of findings', () => {
  it('puts musts before warnings, whatever the day', () => {
    // the weekend shifts nobody has are warnings (M12), with no day
    const c = ctxFor('2027-02', 2);
    // O -> R12 breaks M2 on days 1-2 (the 12 h before the R1 do not make up its 8 h), and both
    // people are below FPD (M6, which has no day)
    const ev = evaluateMonth(c, rowsOf(c, ['O R12 R1', '-']), true);

    const musts = ev.findings.filter((f) => f.severity === 'must');
    expect(musts.map((f) => f.rule)).toEqual(['M2', 'M6', 'M6']);

    // every must comes before every warning
    const severities = ev.findings.map((f) => f.severity);
    expect(severities.slice(0, musts.length).every((s) => s === 'must')).toBe(true);
    expect(severities.slice(musts.length).every((s) => s === 'warning')).toBe(true);
    // and the warning of day 1 is one of those warnings, though its day is before M6, which has
    // none
    const warningAt = ev.findings.findIndex((f) => f.message === 'warning');
    expect(warningAt).toBeGreaterThanOrEqual(musts.length);
  });
});

describe('tier', () => {
  const finding = (patch: Partial<Finding>): Finding => ({
    rule: 'W1',
    severity: 'warning',
    person: 0,
    days: [],
    message: '',
    penalty: 1,
    ...patch,
  });

  // The checks list takes its order from this: the engine sorts by it, and so does Kontrola.
  it('puts a must before a warning', () => {
    const must = tier(finding({ rule: 'M6', severity: 'must' }));
    const warning = tier(finding({}));
    expect(must).toBeLessThan(warning);
  });

  it('is the same for every warning, and for every must, whatever the rule', () => {
    expect(tier(finding({ rule: 'M10' }))).toBe(tier(finding({ rule: 'W1' })));
    expect(tier(finding({ rule: 'W4c', severity: 'must' }))).toBe(
      tier(finding({ rule: 'M1', severity: 'must' })),
    );
  });
});
