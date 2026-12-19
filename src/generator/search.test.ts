// src/generator/search.test.ts
import { describe, it, expect, vi } from 'vitest';
import { newAppData } from '../domain/defaults';
import { buildMonthGrid } from '../domain/context';
import { evaluateMonth } from '../domain/rules/evaluate';
import { Code, isShift } from '../domain/codes';
import { syntheticTeam } from '../test/team';
import { SearchState } from './state';
import { breaksHardMust, leavesTooLittleRest, proposeAnyMove, proposeMove } from './moves';
import type { Move } from './moves';
import { construct } from './construct';
import { search } from './search';
import { repairHours } from './repair';
import { mulberry32 } from './rng';
import type { MonthContext, MonthGrid } from '../domain/context';
import { HARD } from '../domain/rules/weights';
import type { RuleId } from '../domain/rules/types';
import type { CodeName, PersonId, Settings } from '../domain/types';
import { scenario } from '../test/scenarios';
import type { ScenarioName } from '../test/scenarios';

// The repair runs as it always does, unless a test gives it another implementation.
vi.mock('./repair', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./repair')>();
  return { ...actual, repairHours: vi.fn(actual.repairHours) };
});

const jan = () => { const d = newAppData(); d.people = syntheticTeam(); return buildMonthGrid(d, '2027-01'); };

describe('generator core', () => {
  it('incremental score equals a full evaluation', () => {
    const g = jan(); const st = new SearchState(g.ctx, g.rows, g.fixed); const rnd = mulberry32(7);
    construct(st, rnd);
    for (let i = 0; i < 5000; i++) {
      const m = proposeMove(st, rnd); if (!m) continue;
      st.tryMove(m); if (rnd() < 0.5) st.commit(); else st.revert();
      if (i % 250 === 0) {
        const full = evaluateMonth(g.ctx, st.rows).score;
        expect(st.score).toBe(full);
      }
    }
  });
  it('incremental score equals a full evaluation when cells are stored for the day after', () => {
    // Mon 1 February is the day after this month: what the people have stored there makes pairs
    // with the last day, whichever way the moves go.
    const { data, month } = scenario('jan2027');
    data.cells['2027-02-01'] = {
      A: { code: 'R1' }, B: { code: 'N' }, C: { code: 'x' }, D: { code: 'DOV' },
      E: { code: 'x' }, F: { code: 'O' }, G: { code: 'R2' }, H: { code: 'N' },
    };
    const g = buildMonthGrid(data, month);
    const st = new SearchState(g.ctx, g.rows, g.fixed);
    const rnd = mulberry32(17);
    construct(st, rnd);
    // proposeMove skips the moves that would break a must that costs HARD, such as a night on the
    // last day before an x: propose without that pre-filter, so that the walk takes such moves too.
    const last = g.ctx.days.length - 1;
    const atTheEnd = (rows: Uint8Array[]) =>
      evaluateMonth(g.ctx, rows, true).findings.filter(
        (f) => (f.rule === 'M2' || f.rule === 'M4') && f.days.length === 1 && f.days[0] === last,
      ).length;
    let seen = 0;
    for (let i = 0; i < 3000; i++) {
      const m = proposeAnyMove(st, rnd); if (!m) continue;
      st.tryMove(m);
      const full = evaluateMonth(g.ctx, st.rows);
      expect(st.score).toBe(full.score);
      expect(st.mustUnits).toBe(full.mustUnits);
      seen += atTheEnd(st.rows);
      if (rnd() < 0.5) st.commit(); else st.revert();
    }
    // the walk did put the last day against a stored cell wrongly now and then
    expect(seen).toBeGreaterThan(0);
    const reset = evaluateMonth(g.ctx, st.rows);
    expect(st.score).toBe(reset.score);
    expect(st.mustUnits).toBe(reset.mustUnits);
  });
  it('never changes fixed cells', async () => {
    const d = newAppData(); d.people = syntheticTeam();
    d.cells['2027-01-05'] = { A: { code: 'DOV' } }; d.cells['2027-01-06'] = { B: { code: 'O' } };
    const g = buildMonthGrid(d, '2027-01');
    g.fixed[1][7 + 5] = 1; // B's O of the 6th is fixed in the grid
    const r = await search(g.ctx, g.rows, g.fixed, { seed: 1, maxIterations: 20000 });
    for (let p = 0; p < g.rows.length; p++) for (let i = 0; i < g.rows[p].length; i++)
      if (g.fixed[p][i]) expect(r.rows[p][i]).toBe(g.rows[p][i]);
  });
  it('is deterministic for a seed', async () => {
    const g = jan();
    const a = await search(g.ctx, g.rows, g.fixed, { seed: 3, maxIterations: 20000 });
    const b = await search(g.ctx, g.rows, g.fixed, { seed: 3, maxIterations: 20000 });
    expect(a.rows).toEqual(b.rows);
  });
  it('keeps fixed cells that break a must, and still finishes', async () => {
    const d = newAppData(); d.people = syntheticTeam();
    // O, R12 and R1 on three days in a row: 8 h of rest, then too short a rest to make it up, so
    // M2 is red
    d.cells['2027-01-06'] = { C: { code: 'O' } };
    d.cells['2027-01-07'] = { C: { code: 'R12' } };
    d.cells['2027-01-08'] = { C: { code: 'R1' } };
    const g = buildMonthGrid(d, '2027-01');
    for (const day of [5, 6, 7]) g.fixed[2][7 + day] = 1; // C's three shifts are fixed
    const r = await search(g.ctx, g.rows, g.fixed, { seed: 1, maxIterations: 20000 });
    expect([r.rows[2][7 + 5], r.rows[2][7 + 6], r.rows[2][7 + 7]])
      .toEqual([Code.O, Code.R12, Code.R1]);
    const m2 = evaluateMonth(g.ctx, r.rows, true).findings.filter((f) => f.rule === 'M2');
    expect(m2.filter((f) => f.severity === 'must')).toHaveLength(1);
    // the repair at the end of a month that stays red takes some 15 s, so the time limit is wider
  }, 60_000);
  it('reports progress and honours shouldStop', async () => {
    const g = jan(); let calls = 0;
    const r = await search(g.ctx, g.rows, g.fixed, { seed: 1, maxIterations: 1e9, progressEvery: 1000, shouldStop: () => calls >= 3 }, () => { calls++; });
    expect(calls).toBe(3); expect(r.iterations).toBeLessThan(10000);
  });
});

describe('generator limits', () => {
  /** The broken musts that cost HARD: all but a missing person (M1) and hours below FPD (M6). */
  const hardFindings = (ctx: MonthContext, rows: Uint8Array[]) =>
    evaluateMonth(ctx, rows, true).findings.filter(
      (f) => f.severity === 'must' && f.penalty >= HARD,
    );

  it('leaves a gap rather than break a must', () => {
    // Wed 13 Jan: everyone but H has x, and after H's fixed night of the 12th only another night
    // leaves H 12 h of rest.
    const d = newAppData();
    d.people = syntheticTeam();
    d.cells['2027-01-12'] = { H: { code: 'N' } };
    d.cells['2027-01-13'] = {
      A: { code: 'x' },
      B: { code: 'x' },
      C: { code: 'x' },
      D: { code: 'x' },
      E: { code: 'x' },
      F: { code: 'x' },
      G: { code: 'x' },
    };
    const g = buildMonthGrid(d, '2027-01');
    g.fixed[7][7 + 11] = 1; // H's night of the 12th
    const st = new SearchState(g.ctx, g.rows, g.fixed);
    construct(st, mulberry32(1));

    // H gets the night; R1, O20, O and R2 stay uncovered that day.
    const { X, N } = Code;
    expect(st.rows.map((row) => row[7 + 12])).toEqual([X, X, X, X, X, X, X, N]);
    expect(hardFindings(g.ctx, st.rows)).toEqual([]);
  });

  it('refuses a move on a fixed cell and leaves the month as it was', () => {
    const d = newAppData();
    d.people = syntheticTeam();
    d.cells['2027-01-05'] = { A: { code: 'DOV' } };
    const g = buildMonthGrid(d, '2027-01');
    const st = new SearchState(g.ctx, g.rows, g.fixed);
    construct(st, mulberry32(1));
    const rows = st.snapshot();
    const score = st.score;

    // A's DOV on Tue 5 Jan (day 7 + 4) is fixed, and so is every day of December (days 0 to 6)
    expect(() => st.tryMove({ kind: 'set', p: 0, d: 7 + 4, code: Code.R1 })).toThrow();
    expect(() => st.tryMove({ kind: 'swapRange', p: 1, q: 0, d: 7, len: 7 })).toThrow();
    expect(() => st.tryMove({ kind: 'shiftMove', p: 1, from: 6, to: 7 + 2 })).toThrow();
    expect(st.rows).toEqual(rows);
    expect(st.score).toBe(score);

    // no refused move is left in hand: the next one is tried as usual
    st.tryMove({ kind: 'set', p: 1, d: 7 + 4, code: Code.EMPTY });
    st.revert();
    expect(st.rows).toEqual(rows);
  });

  it('scores the rows it is reset to afresh', () => {
    const g = jan();
    const st = new SearchState(g.ctx, g.rows, g.fixed);
    const rnd = mulberry32(8);
    construct(st, rnd);
    const draft = st.snapshot();
    for (let i = 0; i < 200; i++) {
      const m = proposeMove(st, rnd);
      if (m) {
        st.tryMove(m);
        st.commit();
      }
    }

    st.reset(draft);
    const full = evaluateMonth(g.ctx, draft);
    expect(st.rows).toEqual(draft);
    expect(st.score).toBe(full.score);
    expect(st.mustUnits).toBe(full.mustUnits);
  });

  it('improves on the draft it starts from', async () => {
    const g = jan();
    const st = new SearchState(g.ctx, g.rows, g.fixed);
    construct(st, mulberry32(2)); // the draft search(seed 2) starts from
    const r = await search(g.ctx, g.rows, g.fixed, { seed: 2, maxIterations: 20000 });
    expect(r.score).toBeLessThan(st.score);
  });

  it('returns rows that score what it reports, after all its iterations', async () => {
    const g = jan();
    const r = await search(g.ctx, g.rows, g.fixed, { seed: 2, maxIterations: 20000 });
    const full = evaluateMonth(g.ctx, r.rows);
    expect(r.score).toBe(full.score);
    expect(r.mustUnits).toBe(full.mustUnits);
    expect(r.iterations).toBe(20000);
    expect(hardFindings(g.ctx, r.rows)).toEqual([]);
  });

  it('finishes a month with nobody in the team', async () => {
    const d = newAppData();
    d.people = [];
    const g = buildMonthGrid(d, '2027-01');
    const r = await search(g.ctx, g.rows, g.fixed, { seed: 1, maxIterations: 1000 });
    // every shift is missing: 20 weekdays with R1, O20, O, N and R2, and 11 12-hour days
    expect(r.rows).toEqual([]);
    expect(r.mustUnits).toBe(20 * 5 + 11 * 2);
  });

  it('reports the temperature, which falls from 60 to 0.3 in each segment', async () => {
    const g = jan();
    // an infinite time budget is none: the segments are counted in iterations all the same
    for (const timeBudgetMs of [undefined, Infinity]) {
      const temperatures: number[] = [];
      const opts = { seed: 1, maxIterations: 8000, restarts: 4, progressEvery: 500, timeBudgetMs };
      await search(g.ctx, g.rows, g.fixed, opts, (p) => {
        temperatures.push(p.temperature);
      });
      // 4 segments of 2000 iterations, a report after every 500: T = 60 * (0.3 / 60)^f after
      // about a quarter, a half, three quarters and all of a segment is 16, 4.25, 1.13 and 0.30
      const want = [16, 4.25, 1.13, 0.3];
      expect(temperatures).toHaveLength(16);
      temperatures.forEach((t, k) => expect(Math.abs(t / want[k % 4] - 1)).toBeLessThan(0.02));
    }
  });

  it('with a time budget, cools every segment in its share of the time', async () => {
    // The test's clock moves on 0.5 ms at each reading, so a segment's time is counted in readings
    // and the segments get their share however busy the machine is. The repair is left out here:
    // it reads the clock at each trade, and its time is the business of the tests of the repair.
    let now = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => (now += 0.5));
    const { repairHours: real } = await vi.importActual<typeof import('./repair')>('./repair');
    vi.mocked(repairHours).mockImplementation(() => 0);
    try {
      const g = jan();
      const temperatures: number[] = [];
      // 4 segments of 300 ms of the test's clock, with a report after every 10 iterations
      const budget = 1200;
      const opts = { seed: 1, maxIterations: 1e9, timeBudgetMs: budget, restarts: 4, progressEvery: 10 };
      now = 0;
      const r = await search(g.ctx, g.rows, g.fixed, opts, (p) => {
        temperatures.push(p.temperature);
      });

      // The temperature falls within a segment and rises when the next one starts from the best:
      // 4 segments, each starting hot (60) and cooling to near 0.3 before its time is up. Each
      // report reads the clock, and time passes between two, so it falls at every report.
      const segments: number[][] = [[]];
      temperatures.forEach((t, k) => {
        if (k > 0 && t > temperatures[k - 1]) segments.push([]);
        segments[segments.length - 1].push(t);
      });
      expect(segments).toHaveLength(4);
      for (const segment of segments) {
        expect(Math.max(...segment)).toBeGreaterThan(10);
        expect(Math.min(...segment)).toBeLessThan(2);
        segment.slice(1).forEach((t, k) => expect(t).toBeLessThan(segment[k]));
      }
      // It ends when the budget is spent, not after its billion iterations.
      expect(now).toBeGreaterThanOrEqual(budget);
      expect(now).toBeLessThan(budget + 10);
      expect(r.iterations).toBeLessThan(1e9);
    } finally {
      clock.mockRestore();
      vi.mocked(repairHours).mockImplementation(real);
    }
  });

  it('with a time budget, still stops after maxIterations', async () => {
    const g = jan();
    const opts = { seed: 1, maxIterations: 3000, timeBudgetMs: 60_000 };
    const r = await search(g.ctx, g.rows, g.fixed, opts);
    expect(r.iterations).toBe(3000);
  });

  it('returns its first draft when the time budget is already spent', async () => {
    const g = jan();
    const st = new SearchState(g.ctx, g.rows, g.fixed);
    construct(st, mulberry32(1));
    const opts = { seed: 1, maxIterations: 1e9, timeBudgetMs: 0 };
    const r = await search(g.ctx, g.rows, g.fixed, opts);
    expect(r.iterations).toBe(0);
    expect(r.rows).toEqual(st.rows);
  });
});

describe('rest pre-filter', () => {
  /**
   * The pairs of days with under 11 h of rest that the engine finds (M2): red, or a warning for a
   * rest from 8 h that the next rest makes up. The pre-filter keeps the 11 h of the law for both.
   */
  const restFindings = (ctx: MonthContext, rows: Uint8Array[]) =>
    evaluateMonth(ctx, rows, true).findings.filter((f) => f.rule === 'M2');

  /**
   * Rows with a random code that fits the day in every free cell of the month, and then, until
   * the engine finds no pair of days with too little rest, the later shift of each such pair
   * emptied (for a pair that the last day makes with the day after the month, the last day's).
   * Many shifts are covered twice: a must that costs HARD is broken all along.
   */
  function randomRows(g: MonthGrid, rnd: () => number): Uint8Array[] {
    const { ctx } = g;
    const rows = g.rows.map((row) => row.slice());
    rows.forEach((row, p) => {
      for (let i = ctx.first; i < row.length; i++) {
        if (g.fixed[p][i] !== 0) continue;
        const choices =
          ctx.days[i].dayType === 'weekday'
            ? [Code.EMPTY, Code.EMPTY, Code.R1, Code.R2, Code.O20, Code.O, Code.N]
            : [Code.EMPTY, Code.EMPTY, Code.R12, Code.N12];
        row[i] = choices[Math.floor(rnd() * choices.length)];
      }
    });
    for (;;) {
      const short = restFindings(ctx, rows);
      if (short.length === 0) return rows;
      for (const f of short) rows[f.person as number][f.days[f.days.length - 1]] = Code.EMPTY;
    }
  }

  // The rest is the law's 11 h, measured from the shift times: the defaults, and other times.
  const variants: Array<[string, (s: Settings) => void]> = [
    ['the default times', () => {}],
    [
      'R2 from 7:00 to 15:00',
      (s) => {
        s.shifts.R2 = { start: 420, end: 900, hours: 7.5 };
      },
    ],
  ];

  /** What each person has stored for Mon 1 February 2027, the day after January. */
  const MORNING_AFTER: Record<PersonId, CodeName> = {
    A: 'R1', B: 'R2', C: 'O', D: 'N', E: 'R1', F: 'O20', G: 'R2', H: 'N',
  };

  /**
   * Walks random moves over a month in which a HARD must is broken, and checks the verdict of the
   * pre-filter on each against the engine: the engine finds an M2 finding, red or a warning,
   * exactly when the pre-filter flags the move. Returns how many moves it flagged and let pass,
   * and how many left too little rest at the end of the month, against the day after it.
   */
  function compare(adjust: (s: Settings) => void, shiftsOnTheFirst: boolean) {
    const { data, month } = scenario('jan2027'); // a tail of nights, and requests
    adjust(data.settings);
    if (shiftsOnTheFirst) {
      for (const [id, code] of Object.entries(MORNING_AFTER)) {
        (data.cells['2027-02-01'] ??= {})[id] = { code };
      }
    }
    const g = buildMonthGrid(data, month);
    const rnd = mulberry32(31);
    const st = new SearchState(g.ctx, randomRows(g, rnd), g.fixed);
    expect(restFindings(g.ctx, st.rows)).toEqual([]);
    // with no pre-filter every pick is proposed, those that leave too little rest too
    expect(st.score).toBeGreaterThan(HARD);

    let flagged = 0;
    let passed = 0;
    let atTheEnd = 0;
    for (let k = 0; k < 2000; k++) {
      const m = proposeAnyMove(st, rnd);
      if (!m) continue;
      const verdict = leavesTooLittleRest(st, m);
      st.tryMove(m);
      const found = restFindings(g.ctx, st.rows);
      expect(found.length > 0, JSON.stringify(m)).toBe(verdict);
      if (found.some((f) => f.days.length === 1)) atTheEnd++;
      if (verdict) flagged++;
      else passed++;
      // walk on, but never into a month with too little rest somewhere
      if (!verdict && rnd() < 0.5) st.commit();
      else st.revert();
    }
    return { flagged, passed, atTheEnd };
  }

  it.each(variants)(
    'tells exactly the moves after which the engine finds too little rest (%s)',
    (_, adjust) => {
      const { flagged, passed } = compare(adjust, false);
      expect(flagged).toBeGreaterThan(200);
      expect(passed).toBeGreaterThan(200);
    },
  );

  it.each(variants)(
    'tells them at the end of the month too, against a shift stored for the day after (%s)',
    (_, adjust) => {
      const { flagged, passed, atTheEnd } = compare(adjust, true);
      expect(flagged).toBeGreaterThan(200);
      expect(passed).toBeGreaterThan(200);
      // the moves that matter here are the ones on the last day: some of them were walked
      expect(atTheEnd).toBeGreaterThan(5);
    },
  );

  it('proposes no move that leaves under 11 h of rest, whatever the score of the month', () => {
    const { data, month } = scenario('jan2027');
    const g = buildMonthGrid(data, month);
    const rnd = mulberry32(33);
    const st = new SearchState(g.ctx, randomRows(g, rnd), g.fixed);
    // a month with a HARD must broken: no search guard against the musts is on
    expect(st.score).toBeGreaterThan(HARD);

    let proposed = 0;
    for (let k = 0; k < 3000; k++) {
      const m = proposeMove(st, rnd);
      if (!m) continue;
      proposed++;
      expect(leavesTooLittleRest(st, m), JSON.stringify(m)).toBe(false);
      st.tryMove(m);
      if (rnd() < 0.5) st.commit();
      else st.revert();
    }
    expect(proposed).toBeGreaterThan(1000);
  });

  it('skips, while no HARD must is broken, the moves that leave under 11 h of rest', () => {
    const g = jan();
    const st = new SearchState(g.ctx, g.rows, g.fixed);
    const rnd = mulberry32(32);
    construct(st, rnd);
    expect(st.score).toBeLessThan(HARD / 2);

    let skipped = 0;
    for (let k = 0; k < 3000; k++) {
      const u = proposeAnyMove(st, rnd);
      if (u && leavesTooLittleRest(st, u)) skipped++;
      const m = proposeMove(st, rnd);
      if (!m) continue;
      expect(leavesTooLittleRest(st, m)).toBe(false);
      const delta = st.tryMove(m);
      if (delta < HARD / 2 && rnd() < 0.5) st.commit();
      else st.revert();
    }
    expect(skipped).toBeGreaterThan(300);
  });
});

describe('pre-filter of the musts that cost HARD', () => {
  const grid = (name: ScenarioName) => {
    const { data, month } = scenario(name);
    return buildMonthGrid(data, month);
  };

  /** The rules of the findings that cost HARD. */
  const hardRules = (ctx: MonthContext, rows: Uint8Array[]) =>
    evaluateMonth(ctx, rows, true)
      .findings.filter((f) => f.severity === 'must' && f.penalty >= HARD)
      .map((f) => f.rule);

  /**
   * Months in which moves can break the musts that cost HARD, with the musts that a walk over each
   * sees broken among others: a night before a request (M4) where requests follow days of the
   * month.
   */
  const months: Array<[string, () => MonthGrid, RuleId[]]> = [
    [
      'January after a December of nights',
      () => grid('jan2027'),
      ['M1', 'M2', 'M9', 'M11', 'W4c'],
    ],
    ['February with a weekend off for all but H', () => grid('impossible'), ['M4']],
    ['January before requests on 1 February', () => grid('monthEnd'), ['M4']],
  ];

  it.each(months)(
    'tells exactly the moves that leave under 11 h of rest or break another must that costs HARD (%s)',
    (_, make, expected) => {
      const g = make();
      const st = new SearchState(g.ctx, g.rows, g.fixed);
      const rnd = mulberry32(43);
      construct(st, rnd);
      expect(st.score).toBeLessThan(HARD / 2);
      // with no pre-filter every pick is proposed, those that break a must too

      const kinds = new Set<Move['kind']>();
      const broken = new Set<RuleId>();
      let breaking = 0;
      let keeping = 0;
      for (let k = 0; k < 3000; k++) {
        const m = proposeAnyMove(st, rnd);
        if (!m) continue;
        kinds.add(m.kind);
        const verdict = breaksHardMust(st, m);
        const rest = leavesTooLittleRest(st, m);
        const delta = st.tryMove(m);
        // a rest from 8 h that the next rest makes up is only a warning, which the filter flags too
        expect(verdict, JSON.stringify(m))
          .toBe(rest || hardRules(g.ctx, st.rows).some((r) => r !== 'M2'));
        // any other move is flagged exactly when it makes the score worse by HARD / 2 or more
        if (!rest) expect(delta >= HARD / 2, JSON.stringify(m)).toBe(verdict);
        if (verdict) {
          breaking++;
          for (const rule of hardRules(g.ctx, st.rows)) broken.add(rule);
        } else {
          keeping++;
        }
        // walk on, but never into a month with a HARD must broken or a rest under 11 h
        if (!verdict && delta < HARD / 2 && rnd() < 0.5) st.commit();
        else st.revert();
      }
      expect(breaking).toBeGreaterThan(300);
      expect(keeping).toBeGreaterThan(300);
      expect([...kinds].sort()).toEqual(['exchange', 'set', 'shiftMove', 'swapDay', 'swapRange']);
      expect([...broken]).toEqual(expect.arrayContaining(expected));
    },
  );

  it("refuses a first shift of the month that leaves the tail's last 7 days too little rest", () => {
    // From Fri 22 January: R1, a day off, R12, O, a day off, R1, R1, O, a day off and R12 on Sun
    // 31, whose rests are at most 32 h but for the time after the last R12. An R1 on Mon 1
    // February ends that time after 12 h, and the 7 days from Mon 25 January hold no rest of 35 h.
    const data = newAppData();
    const stored: Array<[string, CodeName]> = [
      ['2027-01-22', 'R1'], ['2027-01-24', 'R12'], ['2027-01-25', 'O'], ['2027-01-27', 'R1'],
      ['2027-01-28', 'R1'], ['2027-01-29', 'O'], ['2027-01-31', 'R12'],
    ];
    for (const [date, code] of stored) data.cells[date] = { p1: { code } };
    const g = buildMonthGrid(data, '2027-02');
    const st = new SearchState(g.ctx, g.rows, g.fixed);
    const p = g.personIds.indexOf('p1');
    const first = g.ctx.first;
    expect(breaksHardMust(st, { kind: 'set', p, d: first, code: Code.R1 })).toBe(true);
    // a day later the rest after the R12 is 36 h, and the window passes
    expect(breaksHardMust(st, { kind: 'set', p, d: first + 1, code: Code.R1 })).toBe(false);
  });

  it("lets a person work after a tail whose last 7 days end with a night, whatever they hold", () => {
    // From Mon 25 January: R1, R1, O, a day off, R1, R1 and an N12 on Sun 31, after an R1 on Sun
    // 24: no rest of 35 h in those 7 days, which January shows. The N12 ends in February, so
    // February decides nothing of that window, and gives the person shifts all the same.
    const data = newAppData();
    const stored: Array<[string, CodeName]> = [
      ['2027-01-24', 'R1'], ['2027-01-25', 'R1'], ['2027-01-26', 'R1'], ['2027-01-27', 'O'],
      ['2027-01-29', 'R1'], ['2027-01-30', 'R1'], ['2027-01-31', 'N12'],
    ];
    for (const [date, code] of stored) data.cells[date] = { p1: { code } };
    const g = buildMonthGrid(data, '2027-02');
    const st = new SearchState(g.ctx, g.rows, g.fixed);
    const weekly = evaluateMonth(g.ctx, st.rows, true).findings.filter((f) => f.rule === 'M11');
    expect(weekly).toEqual([]);
    // an R2 on Thu 4 February, 74 h after the N12
    const p = g.personIds.indexOf('p1');
    expect(breaksHardMust(st, { kind: 'set', p, d: g.ctx.first + 3, code: Code.R2 })).toBe(false);
  });

  it('refuses a night on the day before a whole-day Lékař', () => {
    const data = newAppData();
    data.cells['2027-02-03'] = { p1: { code: 'L' } }; // Wed 3 February
    const g = buildMonthGrid(data, '2027-02');
    const st = new SearchState(g.ctx, g.rows, g.fixed);
    const p = g.personIds.indexOf('p1');
    expect(breaksHardMust(st, { kind: 'set', p, d: g.ctx.first + 1, code: Code.N })).toBe(true);
  });

  it('refuses a night on the last day when day 1 of the next month is a whole-day Lékař', () => {
    const data = newAppData();
    data.cells['2027-03-01'] = { p1: { code: 'L' } }; // Mon 1 March, past the month's last day
    const g = buildMonthGrid(data, '2027-02');
    const st = new SearchState(g.ctx, g.rows, g.fixed);
    const p = g.personIds.indexOf('p1');
    const last = g.ctx.days.length - 1; // Sun 28 February
    expect(breaksHardMust(st, { kind: 'set', p, d: last, code: Code.N })).toBe(true);
    expect(breaksHardMust(st, { kind: 'set', p, d: last, code: Code.R2 })).toBe(false);
  });

  it(
    'refuses a shift the day after the morning a block of nights ends, and taking a night out of it',
    () => {
      // N stored for p1 on Mon 1 to Wed 3 February: the nights end on the morning of Thu 4
      const data = newAppData();
      for (const date of ['2027-02-01', '2027-02-02', '2027-02-03']) {
        data.cells[date] = { p1: { code: 'N' } };
      }
      const g = buildMonthGrid(data, '2027-02');
      const st = new SearchState(g.ctx, g.rows, g.fixed);
      const p = g.personIds.indexOf('p1');
      const first = g.ctx.first;
      // Fri 5
      expect(breaksHardMust(st, { kind: 'set', p, d: first + 4, code: Code.R1 })).toBe(true);
      // N - N
      expect(breaksHardMust(st, { kind: 'set', p, d: first + 1, code: Code.EMPTY })).toBe(true);
      // Sat 6
      expect(breaksHardMust(st, { kind: 'set', p, d: first + 5, code: Code.R12 })).toBe(false);
    },
  );

  it('lets the search propose only moves that break no such must, while none is broken', () => {
    const g = grid('jan2027');
    const st = new SearchState(g.ctx, g.rows, g.fixed);
    const rnd = mulberry32(44);
    construct(st, rnd);
    for (let k = 0; k < 2000; k++) {
      const m = proposeMove(st, rnd);
      if (!m) continue;
      expect(breaksHardMust(st, m), JSON.stringify(m)).toBe(false);
      const delta = st.tryMove(m);
      expect(delta).toBeLessThan(HARD / 2);
      if (rnd() < 0.5) st.commit();
      else st.revert();
    }
    expect(st.score).toBeLessThan(HARD / 2);
  });
});

describe('exchange', () => {
  /** How many shifts `row` holds on the days of the month. */
  const shifts = (g: MonthGrid, row: Uint8Array) => {
    let count = 0;
    for (let i = g.ctx.first; i < row.length; i++) if (isShift(row[i])) count++;
    return count;
  };

  it('hands back as many shifts as it hands over, on two ranges apart, and keeps each day', () => {
    const g = jan();
    const st = new SearchState(g.ctx, g.rows, g.fixed);
    const rnd = mulberry32(5);
    construct(st, rnd);
    let seen = 0;
    const lengths = new Set<number>();
    for (let k = 0; k < 20000 && seen < 300; k++) {
      const m = proposeMove(st, rnd);
      if (!m || m.kind !== 'exchange') continue;
      seen++;
      lengths.add(m.len);
      // at least one day between the ranges
      expect(m.e + m.len < m.d || m.e > m.d + m.len, JSON.stringify(m)).toBe(true);
      const before = st.snapshot();
      st.tryMove(m);
      for (const p of [m.p, m.q]) expect(shifts(g, st.rows[p])).toBe(shifts(g, before[p]));
      for (let i = g.ctx.first; i < g.ctx.days.length; i++) {
        const day = (rows: Uint8Array[]) => rows.map((row) => row[i]).sort();
        expect(day(st.rows)).toEqual(day(before));
        const inside = (i >= m.d && i < m.d + m.len) || (i >= m.e && i < m.e + m.len);
        st.rows.forEach((row, p) => {
          if (!inside || (p !== m.p && p !== m.q)) expect(row[i]).toBe(before[p][i]);
        });
      }
      if (rnd() < 0.5) st.commit();
      else st.revert();
    }
    expect(seen).toBe(300);
    expect([...lengths].sort()).toEqual([1, 2]);
  });

  it('refuses an exchange whose ranges overlap or touch, or that changes a fixed cell', () => {
    const d = newAppData();
    d.people = syntheticTeam();
    d.cells['2027-01-20'] = { A: { code: 'DOV' } };
    const g = buildMonthGrid(d, '2027-01');
    const st = new SearchState(g.ctx, g.rows, g.fixed);
    construct(st, mulberry32(1));
    const rows = st.snapshot();
    const score = st.score;

    // Wed 20 Jan is day 7 + 19
    const tries: Move[] = [
      { kind: 'exchange', p: 1, q: 2, d: 7 + 3, e: 7 + 4, len: 1 }, // the ranges touch
      { kind: 'exchange', p: 1, q: 2, d: 7 + 3, e: 7 + 4, len: 2 }, // they overlap
      { kind: 'exchange', p: 1, q: 2, d: 7 + 3, e: 7 + 3, len: 1 }, // the same range
      { kind: 'exchange', p: 0, q: 1, d: 7 + 3, e: 7 + 19, len: 1 }, // A's DOV
      { kind: 'exchange', p: 1, q: 2, d: 6, e: 7 + 10, len: 1 }, // a day of December
    ];
    for (const m of tries) expect(() => st.tryMove(m), JSON.stringify(m)).toThrow();
    expect(st.rows).toEqual(rows);
    expect(st.score).toBe(score);

    // no refused move is left in hand: the next one is tried as usual
    st.tryMove({ kind: 'exchange', p: 1, q: 2, d: 7 + 3, e: 7 + 5, len: 1 });
    st.revert();
    expect(st.rows).toEqual(rows);
  });
});

describe('construct', () => {
  it('leaves a shift that two people can take to the days in order, which take the better', () => {
    // Everyone but D and G has asked for Saturday 13 February off, so only D or G can work the
    // night of Friday 12 February, which ends that morning. D likes nights; G never works them.
    const d = newAppData();
    d.people = syntheticTeam();
    d.cells['2027-02-13'] = Object.fromEntries(
      ['A', 'B', 'C', 'E', 'F', 'H'].map((id) => [id, { code: 'x' as const }]),
    );
    const g = buildMonthGrid(d, '2027-02');
    const st = new SearchState(g.ctx, g.rows, g.fixed);
    construct(st, mulberry32(1));
    const friday = g.ctx.days.findIndex((day) => day.date === '2027-02-12');
    expect(st.rows[g.personIds.indexOf('D')][friday]).toBe(Code.N);
  });

  it('first gives a shift that only one person can take to that person', () => {
    // Everyone but H has asked for 13 and 14 February off, so only H can work those days, and only
    // H the night of Friday 12 February, which ends on the morning of the 13th. Taken first, that
    // night leaves H the nights of the weekend, N12 after N: just its two R12 stay uncovered.
    const { data, month } = scenario('impossible');
    const g = buildMonthGrid(data, month);
    const st = new SearchState(g.ctx, g.rows, g.fixed);
    construct(st, mulberry32(1));
    const h = g.personIds.indexOf('H');
    const at = (date: string) => g.ctx.days.findIndex((day) => day.date === date);
    const dates = ['2027-02-12', '2027-02-13', '2027-02-14'];
    expect(dates.map((date) => st.rows[h][at(date)])).toEqual([Code.N, Code.N12, Code.N12]);
    const gaps = evaluateMonth(g.ctx, st.rows, true).findings.filter((f) => f.rule === 'M1');
    expect(gaps.map((f) => `${g.ctx.days[f.days[0]].date} ${f.message}`)).toEqual([
      '2027-02-13 chybí R12',
      '2027-02-14 chybí R12',
    ]);
  });

  it('leaves a shift uncovered rather than give a rest under 11 h, of which M2 only warns', () => {
    // Operátor 1 alone, with x on every day of February but Fri 5 and Sat 6, and a coverage that
    // asks for an O on a weekday and an R12 on a 12-hour day. After the O of the Friday, the R12 of
    // the Saturday leaves 8 h of rest, which the x of the Sunday makes up: M2 would warn of it and
    // no more, but the generator keeps every rest at 11 h or more (ruling R31).
    const data = newAppData();
    data.people = data.people.slice(0, 1);
    for (const range of Object.values(data.settings.coverage)) range.min = 0;
    data.settings.coverage.O.min = 1;
    data.settings.coverage.R12.min = 1;
    for (let day = 1; day <= 28; day++) {
      const date = `2027-02-${String(day).padStart(2, '0')}`;
      if (day !== 5 && day !== 6) data.cells[date] = { p1: { code: 'x' } };
    }
    const g = buildMonthGrid(data, '2027-02');
    const st = new SearchState(g.ctx, g.rows, g.fixed);
    construct(st, mulberry32(1));
    const at = (date: string) => g.ctx.days.findIndex((day) => day.date === date);
    const [friday, saturday] = [at('2027-02-05'), at('2027-02-06')];
    expect([st.rows[0][friday], st.rows[0][saturday]]).toEqual([Code.O, Code.EMPTY]);
    expect(evaluateMonth(g.ctx, st.rows, true).findings.filter((f) => f.rule === 'M2')).toEqual([]);
  });
});
