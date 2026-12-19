import { describe, it, expect, vi } from 'vitest';
import { mulberry32 } from '../../generator/rng';
import { ctxFor, noWishes, rowsOf, rules, run, units } from '../../test/rulekit';
import type { PersonPatch } from '../../test/rulekit';
import type { MonthContext } from '../context';
import { defaultSettings } from '../defaults';
import { fmtH } from '../format';
import type { Level, Settings, WishId } from '../types';
import { evaluatePerson } from './person';
import type { Finding } from './types';

// fmtH is counted (the real one still runs), so that a test can see whether a message text was
// built.
vi.mock('../format', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../format')>();
  return { ...actual, fmtH: vi.fn(actual.fmtH) };
});

const c = ctxFor('2027-02', 1);
const u = (strip: string, id: Parameters<typeof units>[2], ctx = c) => units(run(ctx, rowsOf(ctx, [strip])), ctx, id);

describe('rhythm wishes', () => {
  it('W1: overtime above FPD', () => {
    const s = 'R2 R2 R2 R2 R2 R12 R12 | - R2 R2 R2 R2 - - | R2 R2 R2 R2 R2 - - | R2 R2 R2';
    const ev = run(c, rowsOf(c, [s]));
    expect(ev.persons[0].hours).toBe(150.5);
    expect(units(ev, c, 'W1')).toBeCloseTo(0.5);
  });
});

// --- Beyond the brief: what its examples leave open ---------------------------------------------
// February 2027 starts on a Monday: day i (counted from 0) is weekday i mod 7, and the weekends are
// days 5-6, 12-13, 19-20 and 26-27. A strip starts at day 0; a tail strip holds the 7 days before.

/**
 * The wishes this file tests together: W1, and W4b, whose detail is in `nights.test.ts`. W4c, red
 * now, is there too.
 */
const RHYTHM: WishId[] = ['W1', 'W4b'];
/** Wish levels with only these wishes on: a score is then that of the musts and these wishes. */
function onlyRhythm(): Settings['wishLevels'] {
  const levels = noWishes();
  for (const id of RHYTHM) levels[id] = 3;
  return levels;
}
/** 150.5 h in February 2027, whose FPD is 150 h: half an hour of overtime (W1). */
const OVERTIME = 'R2 R2 R2 R2 R2 R12 R12 | - R2 R2 R2 R2 - - | R2 R2 R2 R2 R2 - - | R2 R2 R2';
/** `n` empty days, then `codes`. */
const pad = (n: number, ...codes: string[]) => [...Array(n).fill('-'), ...codes].join(' ');
/** The findings of wish `id` for one person's strip (and the 7 days before the month). */
const found = (id: WishId, strip: string, tail: string[] = [], ctx = c) =>
  rules(run(ctx, rowsOf(ctx, [strip], tail)), id);

describe('W1 in detail', () => {
  const week = 'R2 R2 R2 R2 R2 - -';
  const fpd = [week, week, week, week].join(' | '); // 20 x 7.5 = 150 h, exactly the FPD

  it('lists the overtime, in hours', () => {
    const s = 'R2 R2 R2 R2 R2 R12 R12 | - R2 R2 R2 R2 - - | R2 R2 R2 R2 R2 - - | R2 R2 R2';
    expect(rules(run(c, rowsOf(c, [s])), 'W1')).toEqual([{
      rule: 'W1',
      severity: 'warning',
      person: 0,
      days: [],
      message: 'přesčas 0,5 h',
      penalty: 0.5 * c.weights.W1,
    }]);
  });
  it('counts every hour over the FPD', () => {
    // 15 R2 and 5 R2 + 2 R12 make 173 h
    expect(u([week, week, week, 'R2 R2 R2 R2 R2 R12 R12'].join(' | '), 'W1')).toBeCloseTo(23);
  });
  it('asks nothing at the FPD or below it, whatever the previous month held', () => {
    expect(u(fpd, 'W1')).toBe(0);
    expect(u('R2 R2', 'W1')).toBe(0);
    expect(units(run(c, rowsOf(c, [fpd], ['R12 R12 R12 R12 R12 R12 R12'])), c, 'W1')).toBe(0);
  });
  it('measures person p against the FPD of person p', () => {
    const t = ctxFor('2027-02', [{}, { activeFrom: '2027-02-15' }]); // FPD 150 h and 75 h
    const [row] = rowsOf(t, [pad(14, 'R2 R2 R2 R2 R2 - - R2 R2 R2 R2 R2 R2')]); // 11 R2 = 82.5 h
    const over = (p: number) => {
      const seen: Finding[] = [];
      evaluatePerson(t, p, row, (f) => seen.push(f));
      return seen.filter((f) => f.rule === 'W1').map((f) => f.message);
    };
    expect([over(0), over(1)]).toEqual([[], ['přesčas 7,5 h']]);
  });
  it('does not take rounding noise for overtime', () => {
    // 20 shifts of 7.15 h add up to 143.00000000000006 h, a hair above the FPD of 20 x 7.15 h
    const k = ctxFor('2027-02', 1, {
      shifts: { ...defaultSettings().shifts, R2: { start: 480, end: 960, hours: 7.15 } },
      fpdHoursPerWeekday: 7.15,
    });
    const ev = run(k, rowsOf(k, [fpd]));
    expect(ev.persons[0].hours).toBeGreaterThan(k.people[0].fpd);
    expect(rules(ev, 'W1')).toEqual([]);
  });
});

describe('the wishes of a person', () => {
  // Both wishes fire: overtime (W1), and three runs of nights, after R2, R1 and N (W4b). Two runs
  // are followed too soon by R1 and N (W4c), which is red and no wish.
  const messy =
    'R1 R2 R2 R1 O R12 R12 | - R2 R2 R2 R2 R12 - | R2 N N - R1 - N | N N - N N N -';
  const ifNeeded = ctxFor('2027-02', [{ prefs: { nights: 'ifNeeded' } }]);
  const row = rowsOf(ifNeeded, [messy])[0];

  it('fire together (the row used below really does fire all of them)', () => {
    const seen = new Set<string>();
    evaluatePerson(ifNeeded, 0, row, (f) => seen.add(f.rule));
    for (const id of RHYTHM) expect(seen).toContain(id);
  });
  it('add up: the findings make the score, and the wishes leave the must units alone', () => {
    // only these wishes on, so that wishes of other files cannot come into it
    const person: PersonPatch[] = [{}];
    const mine = ctxFor('2027-02', person, { wishLevels: onlyRhythm() });
    const none = ctxFor('2027-02', person, { wishLevels: noWishes() });
    const seen: Finding[] = [];
    const withSink = evaluatePerson(mine, 0, row, (f) => seen.push(f));
    const musts = evaluatePerson(none, 0, row);
    expect(withSink).toEqual(evaluatePerson(mine, 0, row));
    expect(withSink.stats).toEqual(musts.stats);
    // the warnings with a fixed penalty (M10, M12) are in both scores
    const wishes = seen.filter((f) => RHYTHM.includes(f.rule as WishId));
    const sum = wishes.reduce((total, f) => total + f.penalty, 0);
    expect(withSink.score - musts.score).toBeCloseTo(sum, 3);
    expect(sum).toBeGreaterThan(0);
  });
  it.each<[WishId, string]>([
    ['W1', OVERTIME],
    ['W4b', 'R2 N N'],
  ])('%s costs the weight of its own level, and nothing when switched off', (id, strip) => {
    const at = (level: Level) =>
      ctxFor('2027-02', 1, { wishLevels: { ...defaultSettings().wishLevels, [id]: level } });
    const cost = (ctx: MonthContext) =>
      found(id, strip, [], ctx).reduce((sum, f) => sum + f.penalty, 0);
    expect(cost(at(1))).toBeGreaterThan(0);
    expect(cost(at(5)) / cost(at(1))).toBe(16); // level 5 is x4, level 1 is x0.25
    expect(u(strip, id, at(5))).toBe(u(strip, id, at(1))); // the units do not depend on the level
    expect(found(id, strip, [], at(0))).toEqual([]);
  });
  it('are switched off one by one: the others go on', () => {
    const k = ctxFor('2027-02', 1, { wishLevels: { ...defaultSettings().wishLevels, W4b: 0 } });
    expect(found('W4b', 'R2 N N', [], k)).toEqual([]);
    expect(found('W1', OVERTIME, [], k)).not.toEqual([]);
  });
  it('builds no message text unless a sink is given', () => {
    vi.mocked(fmtH).mockClear();
    evaluatePerson(ifNeeded, 0, row);
    expect(fmtH).not.toHaveBeenCalled();
    evaluatePerson(ifNeeded, 0, row, () => undefined);
    expect(fmtH).toHaveBeenCalled();
  });
});

describe('the wishes on rows of any kind', () => {
  // A row of 35 cells with a bit of everything, from a fixed seed.
  const people: PersonPatch[] = [{}, {}, {}, {}];
  // only the wishes of this file on, so that wishes of other files cannot come into it
  const t = ctxFor('2027-02', people, { wishLevels: onlyRhythm() });
  const off = ctxFor('2027-02', people, { wishLevels: noWishes() });
  const mineOf = (found: Finding[]) => found.filter((f) => RHYTHM.includes(f.rule as WishId));

  it('are scored the same with and without a sink, and every penalty is listed', () => {
    const random = mulberry32(20270201);
    let listedWishes = 0;
    for (let k = 0; k < 400; k++) {
      const row = new Uint8Array(t.days.length);
      const shifty = random() < 0.5 ? 0.8 : 0.45; // some rows are dense, some sparse
      for (let i = 0; i < row.length; i++) {
        const r = random();
        const code = r < shifty ? 1 + Math.floor(random() * 7) : r < 0.93 ? 0 : 8;
        row[i] = code === 8 ? 8 + Math.floor(random() * 5) : code; // 8 stands for an absence or x
      }
      const p = k % t.people.length;
      const seen: Finding[] = [];
      const withSink = evaluatePerson(t, p, row, (f) => seen.push(f));
      const musts = evaluatePerson(off, p, row);
      expect(withSink).toEqual(evaluatePerson(t, p, row));
      expect(withSink.stats).toEqual(musts.stats);

      const wishes = mineOf(seen);
      const sum = wishes.reduce((total, f) => total + f.penalty, 0);
      expect(withSink.score - musts.score).toBeCloseTo(sum, 3);
      for (const f of wishes) {
        expect(f.severity).toBe('warning');
        expect(f.person).toBe(p);
        expect(f.penalty).toBeGreaterThan(0);
        expect(f.message).not.toBe('');
        for (const d of f.days) expect(Number.isInteger(d) && d >= 0 && d < row.length).toBe(true);
        // a wish is reported only if it touches the month (W1 and the like name no day)
        if (f.days.length > 0) expect(Math.max(...f.days)).toBeGreaterThanOrEqual(t.first);
      }
      listedWishes += wishes.length;

      // a wish that is switched off scores nothing and reports nothing
      const quiet: Finding[] = [];
      evaluatePerson(off, p, row, (f) => quiet.push(f));
      expect(mineOf(quiet)).toEqual([]);
    }
    expect(listedWishes).toBeGreaterThan(1000); // the rows really did fire wishes
  });
});

describe('the findings of a month', () => {
  // Four people and a month that breaks five musts and all of these wishes: coverage (M1), O ->
  // R12 (M2), nights before a request or an absence (M4), hours below the FPD (M6) and a shift too
  // soon after nights (W4c).
  const team: PersonPatch[] = [{}, {}, {}, { activeFrom: '2027-02-08' }];
  const strips = [
    'R1 R2 R2 R1 O R12 R12 | - R2 R2 R2 R2 R12 - | R2 N N - R1 - N | N N - N N N -',
    'R12 R12 R1 R1 R1 R12 R12 | R12 R12 R2 R2 N N N | N N - - R1 R12 R12',
    'N x R1 R1 R1 R1 R1 | N DOV - - R2 R2 R2 | R2 R2 R2 R2 R2 - - | O O O O O - -',
    'R1 R1 - - - - - | N N N - - - - | R2 R2 R2 R2 R2',
  ];
  const tails = ['R1 R1 R1 R1 R1 R1 R1', '- - - - N N N', '- - - - - N N'];
  const levelSets: Array<[string, Settings['wishLevels']]> = [
    ['the default levels', defaultSettings().wishLevels],
    ['every wish off', noWishes()],
    ['only these wishes on', onlyRhythm()],
    ['every wish at 5', { ...defaultSettings().wishLevels, ...Object.fromEntries(
      Object.keys(defaultSettings().wishLevels).map((id) => [id, 5])) }],
    ['a mixture', { ...defaultSettings().wishLevels, W1: 0, W4b: 4 }],
  ];

  it('has a message on every finding', () => {
    const ctx = ctxFor('2027-02', team);
    const ev = run(ctx, rowsOf(ctx, strips, tails));
    expect(ev.findings.every((f) => f.message !== '')).toBe(true);
    const seen = new Set(ev.findings.map((f) => f.rule));
    for (const id of ['M1', 'M2', 'M4', 'M6', 'W4c', ...RHYTHM]) {
      expect(seen).toContain(id); // the month really breaks every rule of this file
    }
  });
  it.each(levelSets)('with %s, the findings add up to the score', (_, wishLevels) => {
    const ctx = ctxFor('2027-02', team, { wishLevels });
    const ev = run(ctx, rowsOf(ctx, strips, tails));
    const sum = ev.findings.reduce((total, f) => total + f.penalty, 0);
    expect(ev.score).toBeGreaterThan(0);
    // The two sums add the same penalties in another order, so they may differ by rounding errors,
    // which grow with the score: hence a relative tolerance. A penalty that lacks a finding would
    // be 1 or more, far above it.
    expect(Math.abs(sum - ev.score)).toBeLessThanOrEqual(1e-12 * Math.max(1, Math.abs(ev.score)));
  });
});
