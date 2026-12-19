# Shift Scheduler, Phase 2: manual planning — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the app into a sheet that the team lead fills in by hand: the generator hidden, the pins gone, the rules that the review kept shown in red or as warnings, a new cell menu with a whole-day Lékař and three layers on a cell (P, HO, a note), new totals, a preferences panel, and save file version 3.

**Architecture:** The spec's approach A. The deleted rules leave the engine, the types, the settings, the `Tým` card and the save file. `evaluateMonth` stays the one entry point, and each finding is `must` (red) or `warning`. The layers live on `StoredCell` beside its code. One function, `withCode` in `src/domain/cell.ts`, decides what survives a change of code, for the reducer, the paste and the save file alike. The hidden generator keeps compiling: it scores red as HARD and a warning as a small fixed cost.

**Tech Stack:** React 19, TypeScript, Vite (single-file build), Vitest (TZ Europe/Prague) with Testing Library and jsdom, Playwright against `dist/index.html`.

**Spec:** `docs/superpowers/specs/2026-12-19-shift-scheduler-phase-2-design.md`. Decisions R1–R23 are in `docs/superpowers/plans/2026-12-19-shift-scheduler-phase-2-notes.md`; the rulings R24–R35 that this plan makes are listed in Task 18.

**Execution:** subagent-driven, with a review after each block rather than after each task (the user's choice on 2026-12-19): block A is Tasks 1–6, block B Tasks 7–8, block C Tasks 9–12, block D Tasks 13–18, then one review of the whole branch.

## Global Constraints

- Every change starts from a failing test. Never weaken an assertion or re-seed a test to make it pass.
- Don't run the unit and e2e suites at the same time (tests with a time budget go flaky under load). Commands: `npm test` (vitest run), `npm run test:e2e` (builds, then Playwright), `npm run typecheck`. One unit file: `npx vitest run <path>`. One browser spec: `npm run build && npx playwright test <path>`.
- No seed sweep (`SCENARIO_SEEDS`) any more: the generator is hidden and its scenarios are retired (spec §8, notes R2).
- No real names anywhere in the repo: test data uses codes (Operátor 1–8 or A–H).
- Czech UI strings exactly as spec §4.12 proposes (the user approves wording; keep them in `src/ui/text.ts`); text addressed to the user is gender-neutral formal imperative (Phase 1.1 spec §3.9). A text that §4.12 lacks is marked *(new text)* where a task introduces it, and ruling R30 lists it; the user approved the visible ones on 2026-12-19.
- One offline HTML file, no network; code, comments and docs in English; UTC date arithmetic.
- Colours only in the palettes of `src/ui/styles.css` (light `:root`, and the two dark blocks, which stay identical). New colours and markers reach WCAG 4.5:1 in both themes (3:1 for large text), checked by `src/ui/styles.test.ts` and the walk in `tests/e2e/dark-mode.spec.ts`.
- Rule ids stay as they are (M1, M2, M4, M6, M9, M10, M11, M12, W1, W4b, W4c), whatever their level.
- `src/generator/`, `src/worker/` and `src/ui/month/useGenerator.ts` stay and pass `npm run typecheck`. A task that deletes or changes a rule changes the generator's copy of it (`src/generator/moves.ts`) in the same task. Their mechanics tests (`search.test.ts`, `repair.test.ts`) stay while they hold; a task that breaks one narrows or retires it as the task says, never otherwise.
- Work on branch `phase-2`; never push or merge (merging is the user's). Each task ends with a commit of its own files (its last step gives the first line); commit messages follow the repo's style (type prefix `feat:`, `fix:`, `test:`, `docs:`, `ci:` then a plain-English sentence) and end with exactly these two lines after a blank line:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
  `Claude-Session: https://claude.ai/code/session_01BG2nLR3ht8iBvokt5AMANo`
- The build may add rulings to the notes file (R24 onward, same form: what, why, cost if wrong); the last task updates the README and the notes. The release (version, tag) is the user's after the merge: no task tags or releases.
- Tasks 13–17 are the spec's *(my call)* items that make a task of their own. Each one must stay removable without touching the others.

## Review Focus

1. A Phase 1 or Phase 1.1 file with pins, every deleted setting and every deleted person entry opens, and a save right after it holds none of them (spec §6 anti-goal). Tested in Task 7; Task 15 adds `wishLevels`.
2. A cell that holds a note and no code: the engine reads it as empty, `Vymazat` leaves the note, a copied row gives an empty field for it, a paste over it keeps the note, and the file round-trips it. Tested in Tasks 7 and 10.
3. A paste over a cell with layers: the note stays, a P that no longer fits goes, HO goes with a code that is not a shift, and a pasted `L` over an `L` with its own hours takes the default hours. Tested in Task 7.
4. A P on a night when the code changes: a morning P after N stays on N12 and goes on R1, which it would overlap; a P after a day shift never becomes one before a night. Tested in Task 7.
5. The rules at the month's edges: W4c and M2 against the day stored for day 1 of the next month, and an M2 whose next rest lies past the stored days (a warning, ruling R26). Tested in Tasks 3 and 6.

---

### Task 1: Hide the generator, and retire what tested it as a product

**Files:**
- Modify: `src/ui/month/MonthScreen.tsx` (`GenerateControls` and the `useGenerator()` call go), `src/ui/rules/RulesScreen.tsx` (the `generatorTimeBudgetSec` field goes), `src/ui/text.ts` (`MONTH_SCREEN.generate`, `RULES_SCREEN.timeBudget`), `src/ui/styles.css` (`.month-generate*`), `tests/e2e/support.ts` (`setTimeBudget`), `src/test/scenarios.ts` (keeps `jan2027`, `impossible`, `monthEnd`, `mar2027`, `x-weekends` and the helpers they use)
- Delete: `src/ui/month/generate.test.tsx`, `src/generator/scenarios.test.ts`, `tests/e2e/plan-january.spec.ts`, `tests/e2e/plan-quarter.spec.ts`, `tests/e2e/stop.spec.ts`
- Test: `src/ui/month/MonthScreen.test.tsx`, `src/ui/rules/RulesScreen.test.tsx`

**Interfaces:** nothing new. `AppProvider`'s `runner` prop and `Settings.generatorTimeBudgetSec` stay for the hidden generator; no screen reads them.

- [ ] **Step 1: Write the failing tests**

```tsx
it('offers no way to generate a month', () => { // MonthScreen.test.tsx
  renderMonth(plan());
  expect(screen.queryByRole('button', { name: 'Vygenerovat' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Zastavit' })).toBeNull();
  expect(screen.queryByText(/Generuji|Hotovo/)).toBeNull();
});
it('has no box for the time to generate', () => { // RulesScreen.test.tsx; the tests of that box go
  expect(screen.queryByText('Čas na generování (s)')).toBeNull();
});
```
- [ ] **Step 2:** Run `npx vitest run src/ui/month/MonthScreen.test.tsx src/ui/rules/RulesScreen.test.tsx`. Expected: FAIL, the button and the box are found.
- [ ] **Step 3:** Remove what Files lists.
- [ ] **Step 4:** Run `npm run typecheck && npm test`, then, on its own, `npm run test:e2e`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: the generator is hidden, and its scenarios and generating specs are retired`.

### Task 2: Delete the rules that the review dropped

M3, M5, M8, M13, S1, W2, W3, W4a, W4d, W5a–W5d and W6–W10 go, with no line and no score (spec §4.3).

**Files:**
- Delete: `src/domain/rules/weekendWishes.ts`, `preferenceWishes.ts`, `global.ts`, `doctorWish.ts`, and `wishes-weekend.test.ts`, `wishes-preference.test.ts`, `global.test.ts`, `wishes-doctor.test.ts`
- Modify: `src/domain/rules/personMusts.ts` (M3, M5, M8, M13, S1, `twelveDays`, `reportStrong` go; M12 keeps its cap until Task 3), `personWishes.ts` (W2, W3, W4a, W4d go), `person.ts`, `evaluate.ts`, `types.ts`, `weights.ts`; `src/domain/types.ts`, `defaults.ts`, `context.ts`, `history.ts` (only `isClaimed` stays, until Task 5); `src/ui/month/ChecksPanel.tsx` (no `quiet` filter, no `data-strong`), `src/ui/styles.css`, `src/ui/text.ts` (`WISH_LABELS` keeps W1, W4b, W4c); `src/generator/moves.ts` (`breaksPersonMust` loses its M5 and M13 counting), `src/generator/state.ts` (no global score); `src/test/rulekit.ts` (`PersonPatch.doctor` goes)
- Test: `src/domain/rules/engine.test.ts`. Delete the tests of what goes in `musts.test.ts`, `wishes-rhythm.test.ts`, `evaluate.test.ts`, `weights.test.ts`, `context.test.ts`, `history.test.ts`, `rulekit.test.ts` and `MonthScreen.test.tsx`. In `src/generator/search.test.ts`, the months row built with a pinned R12 and limits of its own (it expects M5 and M13) goes, and jan2027 expects `['M1', 'M2', 'M9', 'M10', 'M11']`.

**Interfaces:**
- Produces: `type MustId = 'M1' | 'M2' | 'M4' | 'M6' | 'M9' | 'M10' | 'M11' | 'M12'`; `type WishId = 'W1' | 'W4b' | 'W4c'`; `type RuleId = MustId | WishId`; `Finding` without `quiet` and `strong`; `PersonStats` without `holidayTwelve` and `festive`; `DayStats { mustUnits: number }`; `BASE_WEIGHTS = { W1: 10, W4b: 30, W4c: 40 }`, no `STRONG`; `tier(f)` is 0 for a must and 1 otherwise; `EnginePerson` without `maxNights`, `doctorFrom`, `doctorTo` and `history`.

- [ ] **Step 1: Write the failing test**

```ts
const KEPT = new Set(['M1', 'M2', 'M4', 'M6', 'M9', 'M10', 'M11', 'M12', 'W1', 'W4b', 'W4c']);
it('lists no rule that Phase 2 deletes, on a month built to break them', () => {
  // Default settings. A never works nights and leaves the team on 20 February; A's strip has an R12 on
  // a weekday (M8), a shift after the 20th (M3), more 12-hour shifts than maxTwelvePerMonth (M5) and a
  // single N (S1, W4a, W4d). B and C alternate R1 and O20 (W2, W3) and share weekends and shifts unevenly.
  const t = ctxFor('2027-02', [{ prefs: { nights: 'never' }, activeTo: '2027-02-20' }, {}, {}]);
  const found = run(t, rowsOf(t, [/* the three strips */])).findings.map((f) => f.rule);
  expect(found.filter((rule) => !KEPT.has(rule))).toEqual([]);
});
```
- [ ] **Step 2:** Run `npx vitest run src/domain/rules/engine.test.ts`. Expected: FAIL, listing M3, M5, M8, S1 and wish ids.
- [ ] **Step 3:** Delete as Files lists. In `MonthScreen.test.tsx`, the Kontrola fixture `oneMustOneWish()` makes its wish a W4b (`wishLevels.W4b = 3`; A has R1 on 4 January and N on 5 January), `W7_LINE` becomes `W4B_LINE = 'Operátor A · 4. 1.: před nočními chybí den volna'`, and the tests of S1, the strong tier, quiet findings, W2, W7, W8, W9 and W10 go.
- [ ] **Step 4:** Run `npm run typecheck && npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: the rules the review dropped are gone, from the engine, the checks and the generator`.

### Task 3: Two levels: red and a warning

**Files:**
- Create: `src/domain/rules/report.ts`, `src/domain/rules/nights.ts`, `src/domain/rules/nights.test.ts`
- Modify: `src/domain/rules/types.ts`, `weights.ts`, `evaluate.ts`, `person.ts`, `personMusts.ts` (M12), `personWishes.ts` (W1 alone stays), `restMusts.ts` (M10); `src/domain/types.ts`, `defaults.ts`, `format.ts` (`weekendShifts` goes), `context.ts` (`EnginePerson.maxTwelve` goes); `src/ui/month/ChecksPanel.tsx`, `Grid.tsx` (`belowWeekendMinimum` and the class `below-weekend` go), `src/ui/text.ts`, `src/ui/styles.css`; `src/generator/moves.ts` (the guard); `src/test/rulekit.ts`
- Test: `nights.test.ts`, `musts-rows.test.ts`, `musts.test.ts`, `evaluate.test.ts`, `wishes-rhythm.test.ts` (its W4b and W4c blocks go, rewritten in `nights.test.ts`; its W1 tests stay, with `severity: 'warning'`), `src/generator/search.test.ts`, `src/ui/month/MonthScreen.test.tsx`

**Interfaces:**
- Produces: `Finding.severity: 'must' | 'warning'`; `type RuleId = 'M1' | 'M2' | 'M4' | 'M6' | 'M9' | 'M10' | 'M11' | 'M12' | 'W1' | 'W4b' | 'W4c'` (`MustId` goes); `type WishId = 'W1' | 'W4b'`; `BASE_WEIGHTS = { W1: 10, W4b: 30 }`; `tier(f)` is 0 for `must`, 1 for `warning`; in `weights.ts`, `export const WARNING = 30`, the cost of a warning without a weight of its own (ruling R24; `WEEKEND_SHORT` goes); `PersonStats.weekend: number`, the shifts of any code on the month's Saturdays and Sundays (`days[i].weekday >= 5`, whatever the day's type, spec §4.3.4); `MONTH_SCREEN.summary(musts: number, warnings: number)` gives `Musí: ${musts} · Upozornění: ${warnings}`.
- `report.ts`: `reportMust(sink: Sink, rule: RuleId, person: number | null, days: number[], message: string, penalty: number): void`, `reportWarning(...)` with the same parameters, `span(from: number, to: number): number[]`. The private copies of `report` and `span` go (the notes' open item).
- `nights.ts`: `afterNights(ctx: MonthContext, p: number, row: Uint8Array, stats: PersonStats, sink?: Sink): number` (W4c: HARD and a must unit per finding); `beforeNights(ctx: MonthContext, p: number, row: Uint8Array, sink?: Sink): number` (W4b: `ctx.weights.W4b` per finding).
- `rulekit.ts`: `brief(ev: MonthEval, id: RuleId): Array<Pick<Finding, 'severity' | 'penalty' | 'days' | 'message'>>`; `units()` counts the findings of each rule but W1 and W4b, whose penalties it divides by `ctx.weights[id]`.

- [ ] **Step 1: Write the failing tests**

```ts
// nights.test.ts, musts-rows.test.ts (M10), musts.test.ts (M12). February 2027 starts on a Monday.
const t = ctxFor('2027-02', 1);
const d = t.first;
const two = ctxFor('2027-02', 1, { minWeekendShifts: 2 });
const atEnd = (strip: string) => `${'- '.repeat(26)}${strip}`; // from Sat 27 February
const of = (c: MonthContext, strip: string, id: RuleId) => brief(run(c, rowsOf(c, [strip])), id);
it.each([
  ['N N N R1', [2, 3], 'po nočních žádný den volna (min. 2)'],
  ['N N N - R1', [2, 3, 4], 'po nočních jen 1 den volna (min. 2)'],
])('W4c is red after the nights of %s', (strip, days, message) => {
  expect(of(t, strip, 'W4c')).toEqual([{ severity: 'must', penalty: HARD, days: days.map((k) => d + k), message }]);
});
it('W4c lets the next shift start on the third day', () => expect(of(t, 'N N N - - R12', 'W4c')).toEqual([]));
it('W4c reads the day stored for day 1 of the next month after a block that ends on the last day', () => {
  const next = ctxFor('2027-02', [{ nextDay: 'R1' }]);
  expect(of(next, atEnd('N12 N12'), 'W4c')).toEqual([{ severity: 'must', penalty: HARD,
    days: [next.days.length - 1], message: 'po nočních žádný den volna (min. 2)' }]);
  expect(of(t, atEnd('N12 N12'), 'W4c')).toEqual([]); // nothing stored after the month
});
it('W4b warns of a shift on the day before the first night, and of nothing two days before', () => {
  expect(of(t, 'R1 N N', 'W4b')).toEqual([{ severity: 'warning', penalty: t.weights.W4b, days: [d, d + 1],
    message: 'před nočními chybí den volna' }]);
  expect(of(t, 'R1 - N N', 'W4b')).toEqual([]);
});
it('M10 warns of six days of work, a single day off, then a shift', () => {
  expect(of(t, 'R1 R1 R1 R1 R1 R1 - R1', 'M10').map((f) => [f.severity, f.penalty, f.message]))
    .toEqual([['warning', WARNING, 'po 6 dnech práce jen 1 den volna (lépe 2)']]);
});
it.each([
  ['- - - - - R1', 'víkendových směn: 1 (min. 2)'], // a weekday shift on Sat 6 counts
  ['- - - - - R1 N', null], // and so does a night on Sun 7
  ['- - - - - R12 - | - - - - - DOV DOV | - - - - - DOV DOV', 'víkendových směn: 1 (min. 2)'], // leave lowers nothing
])('M12 counts any code on a Saturday or a Sunday: %s', (strip, message) => {
  expect(of(two, strip, 'M12')).toEqual(message === null ? [] : [{ severity: 'warning', penalty: WARNING, days: [], message }]);
});
// search.test.ts, set up as its tail tests are: N stored for p1 on Mon 1 to Wed 3 February
it('refuses a shift the day after the morning a block of nights ends, and taking a night out of it', () => {
  expect(breaksHardMust(st, { kind: 'set', p, d: first + 4, code: Code.R1 })).toBe(true); // Fri 5
  expect(breaksHardMust(st, { kind: 'set', p, d: first + 1, code: Code.EMPTY })).toBe(true); // N - N
  expect(breaksHardMust(st, { kind: 'set', p, d: first + 5, code: Code.R12 })).toBe(false); // Sat 6
});
// MonthScreen.test.tsx
it('sums up the musts and the warnings', () => { // Task 2's fixture, renamed
  renderMonth(oneMustOneWarning());
  expect(checks().getByText('Musí: 1 · Upozornění: 1')).toBeInTheDocument();
});
it('colours a warning amber, and gives its cells no red outline', () => { // calm(); A: R1 on 4-9 and 11 January
  expect(checks().getByRole('button', { name: 'Operátor A · 4. 1.: po 6 dnech práce jen 1 den volna (lépe 2)' })).toHaveAttribute('data-severity', 'warning');
  expect(cell('A', '2027-01-11')).not.toHaveClass('must');
});
```
- [ ] **Step 2:** Run `npx vitest run src/domain/rules src/generator/search.test.ts src/ui/month/MonthScreen.test.tsx`. Expected: FAIL (no `nights.ts`, `brief` or `WARNING`; M10 and M12 red; W4c a wish).
- [ ] **Step 3: Implement the levels**
  - W4c: a block of nights is N or N12 on days in a row, its last night on day e. A shift on e + 1 (the morning the block ends) gives `po nočních žádný den volna (min. 2)` on days [e, e + 1]; else a shift on e + 2 gives `po nočních jen 1 den volna (min. 2)` on days [e, e + 1, e + 2]. Index `n` (the day after the month) reads `nextDay`; nothing past it is stored, so it holds no shift. Only indices below `n` go in `days`, and a finding counts when one of its days is a day of the month.
  - W4b: a shift on day s − 1 before a block's first night s (s ≥ `ctx.first`) gives `před nočními chybí den volna`, days [s − 1, s]. The check two days before goes, and so does `prefs.afterNights` from W4c.
  - M10: found as today; `reportWarning`, penalty `WARNING`, no must unit, message `po ${n} dnech práce jen 1 den volna (lépe 2)`.
  - M12: `short = settings.minWeekendShifts - stats.weekend`; above 0, a warning with penalty `WARNING * short`, no unit, no days, message `víkendových směn: ${stats.weekend} (min. ${settings.minWeekendShifts})`. No cap.
  - W1: `reportWarning`, as before otherwise. `WISH_LABELS` loses W4c; W4b's label becomes `Před nočními volno`.
  - The guard (`breaksPersonMust`): after `runMusts`, read `stats.mustUnits > 0` (M9; M10 is no must now). When the move changes the row at all, before the early exit for moves that add no shift, check `afterNights(...) > 0`: taking a night away can split a block. M4 and M11 as today; the stats literal follows `PersonStats`. jan2027 expects `['M1', 'M2', 'M9', 'M11', 'W4c']` among the rules its walk sees broken.
  - Kontrola: `data-severity` is `must` or `warning`, with the CSS selector renamed. Tests that expect `wish` as a severity expect `warning`, and the summary assertions read `Upozornění`.
- [ ] **Step 4:** Run `npm run typecheck && npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: each rule is red or a warning, as the review chose`.

### Task 4: Delete the settings and fields that no rule reads

**Files:**
- Modify: `src/domain/types.ts` (`NightsPref`, `WeekendStyle`, `AfterWeekend`, `FairnessCounts` go), `src/domain/calendar.ts` (`DayInfo.festive` goes), `src/domain/defaults.ts`, `src/storage/saveFile.ts`; `src/ui/team/PersonCard.tsx`, `src/ui/team/TeamScreen.tsx` (no `generalMaxTwelve`), `src/ui/rules/RulesScreen.tsx`, `src/ui/form.tsx` (`OptionalNumberField` goes), `src/ui/text.ts`, `src/ui/styles.css`; `src/test/team.ts`, `src/test/rulekit.ts`, `src/test/scenarios.ts`, and the tests of what goes (`form.test.ts`, `team.test.ts`, `rulekit.test.ts`, `defaults.test.ts`, `reducer.test.ts`, `engine.test.ts`)
- Delete: `tests/e2e/limit-box.spec.ts`
- Test: `src/storage/saveFile.test.ts`, `src/ui/team/TeamScreen.test.tsx`, `src/ui/rules/RulesScreen.test.tsx`

**Interfaces:**
- Produces: `Person { id; name; activeFrom; activeTo; prefs: Preferences; allowance: { DOV: number; MD: number } }`; `Preferences { ratings: Partial<Record<WeekdayShift, Rating>>; notes: string }`; `Settings` without `maxTwelvePerMonth`, `twelveTarget`, `fairnessWindowMonths` and `festiveDays`, and `wishLevels` with only the keys of `WishId`.

- [ ] **Step 1: Write the failing tests**

```tsx
// saveFile.test.ts. `file`: a version 2 file whose settings hold maxTwelvePerMonth, twelveTarget, fairnessWindowMonths,
// festiveDays and wishLevels { W1: 3, W2: 4, W4b: 3, W7: 5 }, and whose person holds maxTwelve, maxNights,
// startingCounts and prefs with ratings { O: 5 }, notes 'n', nights, weekendStyle, afterWeekend and afterNights.
it('drops what Phase 2 deleted from the settings and the people, as an older file is read', () => {
  const data = parseSaveFile(file);
  expect(data.people[0].prefs).toEqual({ ratings: { O: 5 }, notes: 'n' });
  expect(Object.keys(data.people[0]).sort()).toEqual(['activeFrom', 'activeTo', 'allowance', 'id', 'name', 'prefs']);
  expect(data.settings.wishLevels).toEqual({ W1: 3, W4b: 3 });
  expect(serialize(data)).not.toMatch(
    /"(maxTwelvePerMonth|twelveTarget|fairnessWindowMonths|festiveDays|maxTwelve|maxNights|startingCounts|nights|weekendStyle|afterWeekend|afterNights|W2|W7)"/);
});
it('shows on a card only what Phase 2 keeps', () => { // TeamScreen.test.tsx
  const card = within(screen.getAllByRole('article')[0]);
  for (const gone of ['Noční', 'Víkendy', 'Po víkendu', 'Max. 12h směn za měsíc', 'Max. nočních za měsíc']) expect(card.queryByText(gone)).toBeNull();
  expect(card.queryByText(/Po posledním nočním|Počáteční počty/)).toBeNull();
  for (const kept of ['V týmu od', 'V týmu do', 'Poznámka', 'Dovolená / rok', 'MyDay / rok']) expect(card.getByText(kept)).toBeInTheDocument();
});
it('has no settings of 12-hour shifts', () => { // RulesScreen.test.tsx
  for (const gone of ['Max. 12h směn za měsíc', 'Cíl 12h směn za měsíc']) expect(screen.queryByText(gone)).toBeNull();
  for (const kept of ['Týdenní odpočinek (h)', 'Max. dní v kuse', 'Min. víkendových směn za měsíc']) expect(screen.getByText(kept)).toBeInTheDocument();
});
```
- [ ] **Step 2:** Run `npx vitest run src/storage/saveFile.test.ts src/ui/team src/ui/rules`. Expected: FAIL.
- [ ] **Step 3:** Delete the fields, the settings, the card's and Pravidla's fields and their texts. In `saveFile.ts`, `completePerson` builds only the kept entries; the four settings and the four `prefs` entries are dropped by name, since unknown keys survive inside the settings and `prefs`; `wishLevels` keeps only the keys of `WishId`.
- [ ] **Step 4:** Run `npm run typecheck && npm test`, then, on its own, `npm run test:e2e`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: the settings and the card entries of the deleted rules go, from the screens and the file`.

### Task 5: Pins and claimed holiday shifts, removed

**Files:**
- Modify: `src/domain/types.ts` (`StoredCell.pinned` goes), `src/domain/context.ts` (a pinned shift is no longer fixed; `EnginePerson.claimed` goes), `src/domain/rules/types.ts` and `person.ts` (`PersonStats.claimedTwelve` goes), `src/storage/saveFile.ts`; `src/ui/reducer.ts` (`togglePin` goes), `src/ui/month/MonthScreen.tsx` (its `storedCell` goes: a pick stores `{ code }`), `CellMenu.tsx` (the pin item, `MenuChoice` `pin` and the `pin` prop go), `Grid.tsx` (📌 and `3+1` go), `src/clipboard/tsv.ts` (its `storedCell` goes), `src/ui/text.ts` (`menu.pin`, `menu.unpin`, `pinned`, `totals.twelveClaimed`), `src/ui/styles.css` (`.month-pin`); `src/test/rulekit.ts` (`PersonPatch.pinned`), `src/test/scenarios.ts` (no `pinned` parameter), `tests/e2e/dark-mode.spec.ts` (its comment on 📌)
- Delete: `src/domain/history.ts`, `src/domain/history.test.ts`
- Test: `src/ui/month/MonthScreen.test.tsx`, `src/ui/month/paste.test.tsx`, `src/storage/saveFile.test.ts`, `src/generator/search.test.ts`, `src/generator/repair.test.ts`

**Interfaces:**
- Produces: `StoredCell { code: CodeName }` (Task 7 widens it); no `togglePin`; `MenuChoice` without `pin`; `PersonStats` without `claimedTwelve`.

- [ ] **Step 1: Write the failing tests**

```tsx
it('stores a shift picked from the menu as its code alone, and offers no pin', async () => { // MonthScreen.test.tsx
  renderMonth(plan(1));
  await choose('A', MONDAY, 'R1');
  expect(stored(MONDAY, 'A')).toEqual({ code: 'R1' });
  expect(cell('A', MONDAY)).toHaveTextContent(/^R1$/);
  await userEvent.click(cell('A', MONDAY));
  expect(itemNames()).not.toContain('Připnout');
  expect(itemNames()).not.toContain('Odepnout');
});
// paste.test.tsx: a pasted R1 is stored as { code: 'R1' }
it('drops a pin as a cell of an older file is read', () => { // saveFile.test.ts; a version 2 file, R12 pinned for p1
  expect(parseSaveFile(file).cells['2027-01-01'].p1).toEqual({ code: 'R12' });
});
```
- [ ] **Step 2:** Run `npx vitest run src/ui/month src/storage`. Expected: FAIL (pins stored, the item shown, the flag kept).
- [ ] **Step 3:** Remove as Files lists. The save file still accepts `pinned` as a boolean in a version 1 or 2 file and leaves it out of the cell it builds. In the generator's tests a cell that a pin fixed is fixed in the grid, `g.fixed[p][d] = 1` after `buildMonthGrid`: 'keeps pins that break a must, and still finishes' becomes 'keeps fixed cells that break a must, and still finishes', with the same assertions; in `repair.test.ts` a strip's `!` marks its cell in `g.fixed`. Delete the pin tests of `MonthScreen.test.tsx`, `reducer.test.ts`, `context.test.ts`, `engine.test.ts` and `rulekit.test.ts`.
- [ ] **Step 4:** Run `npm run typecheck && npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: pins and claimed holiday shifts are gone; an old file's pins are dropped as it opens`.

### Task 6: Rest between shifts (M2) by § 90 of the Labour Code

**Files:**
- Create: `src/domain/rules/rest.test.ts` (the M2 cases of `musts.test.ts` move here, rewritten)
- Modify: `src/domain/rules/personMusts.ts`; `src/domain/types.ts`, `defaults.ts`, `src/storage/saveFile.ts` (`minRestHours` goes, dropped from a file by name), `src/ui/rules/RulesScreen.tsx`, `src/ui/text.ts` (`RULES_SCREEN.minRest`); `src/generator/moves.ts` (the rest table at `MIN_REST_MINUTES`), `src/generator/construct.ts` (skips a move that `leavesTooLittleRest`, ruling R31)
- Test: `rest.test.ts`, `musts.test.ts`, `src/generator/search.test.ts`, `src/ui/month/MonthScreen.test.tsx`, `src/ui/rules/RulesScreen.test.tsx`, `src/storage/saveFile.test.ts`

**Interfaces:**
- Consumes: `reportMust`, `reportWarning`, `WARNING`, `brief` (Task 3).
- Produces: in `personMusts.ts`, `export const MIN_REST_MINUTES = 660` and `export const SHORTEST_REST_MINUTES = 480`; `Settings` without `minRestHours`. Task 8 swaps the shift times in M2 for `workStart` and `workEnd`.

- [ ] **Step 1: Write the failing tests**

```ts
// rest.test.ts. February 2027 starts on a Monday; day indices are relative to the month's first day.
const shifts = (patch: Partial<Settings['shifts']>) => ({ shifts: { ...defaultSettings().shifts, ...patch } });
const t = ctxFor('2027-02', 1);
const late = ctxFor('2027-02', 1, shifts({ O: { start: 870, end: 1350, hours: 7.5 } })); // O 14:30-22:30
const early = ctxFor('2027-02', 1, shifts({ O20: { start: 690, end: 1170, hours: 7.5 } })); // O20 11:30-19:30
const next = ctxFor('2027-02', [{ nextDay: 'R1' }]);
const m2 = (c: MonthContext, strip: string) => brief(run(c, rowsOf(c, [strip])), 'M2')
  .map(({ severity, days, message }) => ({ severity, days: days.map((i) => i - c.first), message }));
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
it('has no setting of the rest between shifts', () => { // RulesScreen.test.tsx
  expect(screen.queryByText('Odpočinek mezi směnami (h)')).toBeNull();
});
// saveFile.test.ts: Task 4's test adds minRestHours: 12 to its file and to its regex
```
- [ ] **Step 2:** Run `npx vitest run src/domain/rules/rest.test.ts src/ui/rules src/storage`. Expected: FAIL.
- [ ] **Step 3: Implement M2**

```
for each pair of days (i - 1, i), i from ctx.first to n (n = the day after the month, its code nextDay),
where both hold a shift, a then b:
  rest = max(0, MINUTES_PER_DAY + start(b) - end(a))
  rest >= MIN_REST_MINUTES          -> no line
  rest <  SHORTEST_REST_MINUTES     -> red: "jen {rest} h odpočinku (min. 8 h)"
  else the next rest, after b:
    day i + 1 (row, or nextDay when i + 1 == n) holds shift c -> next = MINUTES_PER_DAY + start(c) - end(b)
    otherwise (no shift that day, or i == n)                  -> not measured: made up (ruling R26)
    made up when not measured or next >= 22 h - rest:
      warning: "zkrácený odpočinek {rest} h, vyrovnaný dalším ({next} h)", without " ({next} h)" when not measured
    else red: "jen {rest} h odpočinku a další ho nevyrovná (min. 11 h)"
prefix "{b} hned po {a}: ", days [i - 1, i]; for i == n: "{b} {D. M.} hned po {a}: ", days [n - 1]
red: HARD and a must unit; warning: WARNING; hours with fmtH
```
  In `search.test.ts` the rest pre-filter follows the 11 h of the law. Its variants are the default times and 'R2 from 7:00 to 15:00' (no `minRestHours`), and `compare` checks that the engine finds an M2 finding, red or warning, exactly when the filter flags the move. 'skips, while no HARD must is broken, only moves the search could never keep' loses its `tryMove(u) > HARD / 2` check and becomes 'skips, while no HARD must is broken, the moves that leave under 11 h of rest'. The HARD equivalence takes `rest = leavesTooLittleRest(st, m)` before the move and asserts `expect(verdict).toBe(rest || hardRules(g.ctx, st.rows).some((r) => r !== 'M2'))` after it; its walk commits only when `!verdict && delta < HARD / 2`.

  In `MonthScreen.test.tsx` the red M2 fixture becomes C with O on 31 December and R12 on 1 and 2 January: `M2_LINE = 'Operátor C · 1. 1.: R12 hned po O: jen 8 h odpočinku a další ho nevyrovná (min. 11 h)'`. A test about a red M2 line keeps it red the same way, with an R12 after the short rest and a shift the next morning (after an R1 the next rest always makes up 8 h). The other Kontrola tests expect what the rule gives; 'is up to date after an edit', for one, expects `Musí: 0 · Upozornění: 1` after its O and R1.
- [ ] **Step 4:** Run `npm run typecheck && npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: rest between shifts follows § 90: 11 h, or 8 h made up by the next rest`.

### Task 7: Save file version 3: the code L and the layers of a cell

**Files:**
- Create: `src/domain/cell.ts`, `src/domain/cell.test.ts`
- Modify: `src/domain/codes.ts` (`Code.L = 13`, `CODE_NAMES[13] = 'L'`, `isOff` includes L; `isAbsence` does not, see Task 16), `src/domain/types.ts`, `src/domain/context.ts` (an L is fixed for the generator; a cell without a code reads as empty; `applyRows` writes through `withCode`), `src/storage/saveFile.ts`, `src/ui/reducer.ts`, `src/clipboard/tsv.ts`, `src/ui/month/MonthScreen.tsx` (dispatches `setCode`)
- Test: `cell.test.ts`, `src/domain/codes.test.ts`, `src/domain/context.test.ts`, `src/ui/reducer.test.ts`, `src/storage/saveFile.test.ts`, `src/clipboard/tsv.test.ts`

**Interfaces:**
- Produces, in `src/domain/types.ts`: `CodeName = ShiftName | AbsenceName | 'x' | 'L'`; `interface Overtime { from: number; to: number }` (minutes of its day as typed, multiples of 15, `0 <= from < to <= 1440`, ruling R27); `type HomeOffice = 'whole' | 'first' | 'second'`; `interface StoredCell { code?: CodeName; hours?: number; overtime?: Overtime; homeOffice?: HomeOffice; note?: string }` (`hours` only with L, absent for `absenceHours`); `AppData.schemaVersion: 3`.
- Produces, in `src/domain/cell.ts`: `NOTE_MAX = 200`; `DOCTOR_HOURS = { min: 0.25, max: 12, step: 0.25 }`; `isOvertime(v: unknown): v is Overtime`; `isDoctorHours(v: unknown): v is number`; `overtimeStart(shift: ShiftTime, p: Overtime): number | null` (the P's start in minutes from midnight of the day its shift starts; null when it overlaps); `overtimeSide(shift: ShiftTime, p: Overtime): 'before' | 'after' | null`; `withCode(cell: StoredCell | undefined, code: CodeName | null, settings: Settings, hours?: number): StoredCell | undefined`.
- Produces, in `src/ui/reducer.ts` (`setCell` goes): `{ type: 'setCode'; date; personId; code: CodeName | null; hours?: number }` (through `withCode`; null is `Vymazat`; hours outside `DOCTOR_HOURS` are ignored); `{ type: 'setOvertime'; date; personId; overtime: Overtime | null }` (stored only on a shift that it fits); `{ type: 'setHomeOffice'; date; personId; homeOffice: HomeOffice | null }` (only on a shift); `{ type: 'setNote'; date; personId; note: string | null }` (trimmed; empty or null removes it; over `NOTE_MAX` characters is ignored). `setDoctor` stays.
- P's rule (R27): a shift whose `end` is past 1440 is a night. On a night, a P that ends by 12:00 (`to <= 720`) lies on the morning the night ends (start `from + 1440`) and fits when it starts at or after the night's end; any other P lies on the shift's own day, where it fits before the shift when `to <= start`, after it when `from >= end`.
- `withCode`: HO stays on a shift; P stays when it fits on the same side as under the old code; a code that is not a shift drops P and HO; `hours` is the argument given, and only on L; the note always stays; a cell left with nothing is `undefined`.

- [ ] **Step 1: Write the failing tests**

```ts
// cell.test.ts
const s = defaultSettings();
const { R1, N } = s.shifts;
const P = (from: number, to: number) => ({ from, to });
it.each([
  [R1, P(840, 960), 'after'], [R1, P(300, 360), 'before'], [R1, P(780, 900), null],
  [N, P(360, 480), 'after'], [N, P(600, 720), 'after'], [N, P(690, 750), 'before'], // past noon: the night's own day
  [N, P(1200, 1320), 'before'], [N, P(300, 420), null], // the night lasts until 6:00
])('places a P by its shift, case %#', (shift, p, side) => expect(overtimeSide(shift, p)).toBe(side));
it('starts a morning P after a night on the next day', () => expect(overtimeStart(N, P(360, 480))).toBe(1800));
it.each([
  [{ code: 'R1', overtime: P(840, 960), homeOffice: 'first', note: 'n' }, 'O', undefined, { code: 'O', homeOffice: 'first', note: 'n' }],
  [{ code: 'R1', overtime: P(300, 360) }, 'R12', undefined, { code: 'R12', overtime: P(300, 360) }],
  [{ code: 'N', overtime: P(360, 480) }, 'N12', undefined, { code: 'N12', overtime: P(360, 480) }],
  [{ code: 'N', overtime: P(360, 480) }, 'R1', undefined, { code: 'R1' }], // R1 would overlap it
  [{ code: 'R1', overtime: P(840, 960) }, 'N', undefined, { code: 'N' }], // never to the other side
  [{ code: 'R1', overtime: P(840, 960), homeOffice: 'whole', note: 'n' }, 'DOV', undefined, { code: 'DOV', note: 'n' }],
  [{ code: 'L', hours: 4 }, 'R1', undefined, { code: 'R1' }],
  [{ code: 'R1', overtime: P(840, 960), homeOffice: 'second', note: 'n' }, null, undefined, { note: 'n' }],
  [{ code: 'R1' }, null, undefined, undefined],
  [undefined, 'L', 4, { code: 'L', hours: 4 }],
  [{ code: 'L', hours: 4 }, 'L', undefined, { code: 'L' }], // a new L takes the default hours
])('keeps what still fits the new code, case %#', (cell, code, hours, result) => {
  expect(withCode(cell, code, s, hours)).toEqual(result);
});

// saveFile.test.ts. fileWithCell(cell): a valid version 3 file with `cell` for p1 on 2027-01-04.
it('writes version 3, and round-trips L with its hours and every layer', () => {
  const data = newAppData();
  data.cells['2027-01-04'] = { p1: { code: 'L', hours: 4 }, p3: { note: 'jen poznámka' },
    p2: { code: 'R1', overtime: { from: 840, to: 960 }, homeOffice: 'second', note: 'Výměna' } };
  expect(JSON.parse(serialize(data)).schemaVersion).toBe(3);
  expect(parseSaveFile(serialize(data))).toEqual(data);
});
it.each([
  { code: 'R1', overtime: { from: 850, to: 960 } }, { code: 'R1', overtime: { from: 960, to: 840 } },
  { code: 'L', hours: 0 }, { code: 'L', hours: 12.5 }, { code: 'L', hours: 1.1 },
  { code: 'R1', homeOffice: 'half' }, { note: '' }, { note: 'x'.repeat(201) },
])('refuses a damaged cell, case %#', (cell) => expect(() => parseSaveFile(fileWithCell(cell))).toThrow('Soubor je poškozený.'));
it('drops a P and HO that do not fit the code of their cell', () => {
  const read = (cell: object) => parseSaveFile(fileWithCell(cell)).cells['2027-01-04'].p1;
  expect(read({ code: 'DOV', overtime: { from: 840, to: 960 }, homeOffice: 'whole', note: 'n' })).toEqual({ code: 'DOV', note: 'n' });
  expect(read({ code: 'R1', overtime: { from: 780, to: 900 } })).toEqual({ code: 'R1' });
});
it('opens a Phase 1.1 file with pins and every setting Phase 2 deleted, and its next save holds none', () => {
  // phase11: version 2, pinned shifts, the settings and person entries of Tasks 4 and 6, wishLevels with W2-W10
  const saved = serialize(parseSaveFile(phase11));
  expect(saved).not.toMatch(/"(pinned|minRestHours|maxTwelvePerMonth|twelveTarget|fairnessWindowMonths|festiveDays|maxTwelve|maxNights|startingCounts|nights|weekendStyle|afterWeekend|afterNights|W2|W3|W4a|W4c|W4d|W5a|W5b|W5c|W5d|W6|W7|W8|W9|W10)"/);
  expect(parseSaveFile(saved)).toEqual(parseSaveFile(phase11));
});

// reducer.test.ts, from a state with R1 for p1, DOV for p2 and nothing for p3 on one date
it('stores a P only on a shift that it fits, in quarter hours', ...);
//   840-960 on p1: { code: 'R1', overtime }; 780-900 and 845-960 on p1, and 840-960 on p2: no change
it('stores HO only on a shift, and a note on any cell, an empty one included', ...);
//   'first' on p1: { code: 'R1', homeOffice: 'first' }; on p2: no change; note 'n' on p3: { note: 'n' }
it('changes and clears a code through withCode, and keeps the note and the doctor\'s note', ...);
//   p1 { code: 'R1', overtime 840-960, homeOffice: 'first', note: 'n' }: setCode O gives { code: 'O', homeOffice: 'first',
//   note: 'n' }; setCode null gives { note: 'n' }, and data.doctor stays as it was
it('removes a note given as null or blank, and ignores one over 200 characters', ...);
it('stores L only with hours from 0,25 to 12 in steps of 0,25', ...); // 4 stored; 0, 12.5 and 1.1 ignored
// tsv.test.ts
it('pastes a bare L as a whole-day Lékař with the default hours, and L 8-12 as a note', ...);
//   'L': { code: 'L' }; 'L 8-12': no cell write, the doctor's note { from: 480, to: 720 }
it('pastes a code through withCode: the note stays, what no longer fits goes', ...);
//   DOV over { code: 'R1', overtime 840-960, homeOffice: 'first', note: 'n' }: { code: 'DOV', note: 'n' }; R1 over
//   { note: 'n' }: { code: 'R1', note: 'n' }; L over { code: 'L', hours: 4 }: { code: 'L' }; R12 over R1 with P 300-360 keeps it
it('copies L as L, and a cell that holds only a note as an empty field, or as its doctor\'s note', ...);
// context.test.ts
it('reads a cell with only a note as empty and free, and fixes an L', ...); // EMPTY, fixed 0; the L's day fixed 1
// codes.test.ts: codeFromName('L') is Code.L, nameOf(Code.L) is 'L'; isShift and isAbsence false, isOff true
```
- [ ] **Step 2:** Run `npx vitest run src/domain src/storage src/ui/reducer.test.ts src/clipboard`. Expected: FAIL.
- [ ] **Step 3:** Implement as Interfaces says. `SCHEMA_VERSION = 3`; versions 1 to 3 open and a version 4 file is refused as newer (change any test that used 3 for that). A file's cell is valid when its `code` is absent or known, `pinned` absent or a boolean, and each layer has its shape (`isOvertime`, `isDoctorHours`, one of the three parts, a note of 1 to `NOTE_MAX` characters); else the file is damaged. Each cell is then read as `withCode(cell, cell.code ?? null, settings, cell.hours)`, so a pin, a layer that does not fit and an unknown key go (ruling R28), and a cell left with nothing is dropped; `parseSaveFile`'s comment says so. A paste writes `withCode(existing, code, data.settings)`; a copied cell is its code, else its doctor's note, else empty.
- [ ] **Step 4:** Run `npm run typecheck && npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: save file version 3, with the code L and the layers of a cell`.

### Task 8: P and the whole-day Lékař in the hours and the rest rules

**Files:**
- Create: `src/domain/rules/work.ts`, `src/domain/rules/work.test.ts`
- Modify: `src/domain/context.ts` (the two arrays below; `restBefore` counts a stored P), `src/domain/rules/person.ts` (`countMonth`), `personMusts.ts` (M2), `restMusts.ts` (`shiftTimes` moves to `work.ts`; M11 and `longestRest` read work), `src/test/rulekit.ts`
- Test: `work.test.ts`, `src/domain/context.test.ts`, `src/ui/month/MonthScreen.test.tsx`

**Interfaces:**
- Consumes: `Overtime`, `overtimeStart`, `StoredCell` (Task 7); M2's algorithm (Task 6).
- Produces: `EnginePerson.doctorHours: Float64Array`, the stored hours of an L on each day of the row (0 elsewhere, or when the L has none); `EnginePerson.overtime: ReadonlyArray<Overtime | null>`, the P stored on each day of the row, whatever its code.
- Produces, in `work.ts`: `shiftTimes(ctx: MonthContext): Float64Array` (moved as it is); `workStart(ctx: MonthContext, p: number, code: number, i: number): number` and `workEnd(ctx: MonthContext, p: number, code: number, i: number): number`: the start and the end, in minutes from midnight of day i, of shift `code` with the P stored on day i when it fits that shift. The day after the month (`i === ctx.days.length`) has no P. Callers pass a shift code only.
- `countMonth`: an L adds `person.doctorHours[i] || settings.absenceHours`; a shift adds its P's `(to - from) / 60` when it fits.
- `rulekit.ts`: `PersonPatch.cells?: Record<ISODate, StoredCell>`, cells stored for the person with their layers (the strips of `rowsOf` give the same codes).

- [ ] **Step 1: Write the failing tests**

```ts
// work.test.ts. February 2027 starts on a Monday.
const P = (from: number, to: number) => ({ from, to });
const one = (cells: Record<ISODate, StoredCell>, settings: Partial<Settings> = {}) => ctxFor('2027-02', [{ cells }], settings);
const lines = (c: MonthContext, strip: string, id: RuleId) => brief(run(c, rowsOf(c, [strip])), id).map((f) => f.message);
it('counts the hours of a P and of a whole-day Lékař, and no P that the shift overlaps', () => {
  const c = one({ '2027-02-01': { code: 'R1', overtime: P(840, 960) }, '2027-02-02': { code: 'L', hours: 4 }, '2027-02-03': { code: 'L' } });
  expect(run(c, rowsOf(c, ['R1 L L'])).persons[0].hours).toBe(21); // 7,5 + 2 + 4 + 7,5
  const misfit = one({ '2027-02-01': { code: 'R1', overtime: P(840, 960) } });
  expect(run(misfit, rowsOf(misfit, ['O'])).persons[0].hours).toBe(7.5);
});
it('shortens a rest by a P, and reads work that overlaps as no rest', () => {
  expect(lines(one({ '2027-02-02': { code: 'R1', overtime: P(240, 360) } }), 'O R1', 'M2')).toEqual(['R1 hned po O: jen 6 h odpočinku (min. 8 h)']);
  expect(lines(one({ '2027-02-01': { code: 'N', overtime: P(360, 480) } }), 'N R1', 'M2')).toEqual(['R1 hned po N: jen 0 h odpočinku (min. 8 h)']);
});
it('counts a P as work in the weekly rest', () => {
  // O20 until 20:00 on Thu 4, R2 from 8:00 on Sat 6: 36 h, the only long rest from Tue 2 to Mon 8
  const strip = 'R1 R1 R1 O20 - R2 R2 R2 R2';
  expect(lines(one({}), strip, 'M11')).toEqual([]);
  expect(lines(one({ '2027-02-06': { code: 'R2', overtime: P(360, 480) } }), strip, 'M11')).toEqual(['jen 34 h volna v kuse za 7 dní (min. 35 h)']);
});
it('lets a P that only reaches FPD give no overtime, and warns of the hours above it', () => {
  const at = (to: number) => one({ '2027-02-01': { code: 'R1', overtime: P(840, to) } }, { fpdHoursPerWeekday: 0.4 }); // FPD 8 h
  expect([...lines(at(870), 'R1', 'W1'), ...lines(at(870), 'R1', 'M6')]).toEqual([]);
  expect(lines(at(900), 'R1', 'W1')).toEqual(['přesčas 0,5 h']);
});
it('ends the rest before the tail with the P of the last shift before it', () => { // context.test.ts
  // February 2027: O with a P until 24:00 on 18 January, the first of the 7 days looked back on before the tail
  expect(ctxFor('2027-02', [{ cells: { '2027-01-18': { code: 'O', overtime: P(1320, 1440) } } }]).people[0].restBefore)
    .toBe(-7 * MINUTES_PER_DAY + 1440);
});
it('counts a P and a whole-day Lékař in the hours and the overtime of the totals', () => { // MonthScreen.test.tsx
  // plan(1); A: R1 with P 840-960 on MONDAY, L with hours 4 on 2027-01-05
  expect(within(screen.getByTestId('totals-A')).getByTitle('Hodiny / FPD')).toHaveTextContent('13,5 / 157,5');
  expect(within(screen.getByTestId('totals-A')).getByTitle('Přesčas')).toHaveTextContent('-144');
});
```
- [ ] **Step 2:** Run `npx vitest run src/domain src/ui/month/MonthScreen.test.tsx`. Expected: FAIL.
- [ ] **Step 3:** Implement as Interfaces says. M2's rest is `MINUTES_PER_DAY + workStart(ctx, p, b, i) - workEnd(ctx, p, a, i - 1)`, and its next rest likewise; M11 reads `workStart` and `workEnd` where it read the shift times.
- [ ] **Step 4:** Run `npm run typecheck && npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: overtime and a whole-day Lékař count in the hours, and overtime counts as work in the rests`.

### Task 9: The cell menu: every code on every day, NEM and OP in colour, Lékař for a whole day or part of a shift

**Files:**
- Create: `src/ui/month/testkit.tsx` (the helpers of `MonthScreen.test.tsx` from `Probe` and `app` to `choose`, exported; `MonthScreen.test.tsx` keeps its mocks and console guard and imports them), `src/ui/month/DoctorForm.tsx` (out of `CellMenu.tsx`), `src/ui/month/timeBox.ts` (`END_OF_DAY`, `inputTime`, `minutesOf`, moved), `src/ui/month/CellMenu.test.tsx`, `tests/e2e/cell-menu.spec.ts`
- Modify: `src/ui/month/CellMenu.tsx`, `Grid.tsx`, `MonthScreen.tsx`, `src/ui/text.ts`, `src/ui/styles.css`, `tests/e2e/doctor-form.spec.ts` (`openForm` checks `Část směny` before it reaches `od`; the Shift+Tab tests start from the choice), `tests/e2e/dark-mode.spec.ts` (the walk adds a whole-day L for Operátor 2 on 6 January)
- Test: `CellMenu.test.tsx`, `MonthScreen.test.tsx` ('paints each code in the colours of the brief'), the three browser specs

**Interfaces:**
- Consumes: `setCode` with `hours`, `setDoctor`, `DOCTOR_HOURS` (Task 7).
- Produces: `MenuChoice = { type: 'code'; code: CodeInt } | { type: 'clear' } | { type: 'doctorDay'; hours: number } | { type: 'doctorPart'; note: DoctorNote } | { type: 'doctorRemove' }`. `CellMenuProps` lose `dayType`, and gain `cell: StoredCell | undefined` and `absenceHours: number`. `CellMenu` holds `form: 'doctor' | null` in place of `editingNote`. MonthScreen dispatches `doctorDay` as `setCode` L with the hours and `setDoctor` null; `doctorPart` as `setDoctor` with the note, and `setCode` null when the cell holds L; `doctorRemove` as both removals (ruling R29).
- Menu on every day: `R1`, `R2`, `O20`, `O`, `N`, `R12`, `N12` | `Lékař…`, `NEM`, `x`, `OP`, `DOV`, `MD` | `Vymazat`, with a separator between groups.
- Lékař's form: first two radios, `Celý den` and `Část směny`. It opens on `Část směny` when the cell holds a shift or has a part-of-a-shift note, else on `Celý den`; the focus goes to the checked radio, and Shift+Tab from it closes the form as from the first box today. `Celý den` shows a number box `Hodiny` (default: the stored hours, else `absenceHours`; valid by `storableNumber(text, DOCTOR_HOURS.min, DOCTOR_HOURS.max, DOCTOR_HOURS.step)`); `Část směny` shows `od` and `do` as today.
- Texts, in `MONTH_SCREEN.doctor`: `wholeDay: 'Celý den'`, `partDay: 'Část směny'`, `hours: 'Hodiny'`, `hoursRange: 'Zadejte hodiny od 0,25 do 12 po 0,25.'` *(new text)*, `dayTitle: (hours: string) => \`lékař ${hours} h\``.
- CSS: palette variables `--code-nem` (light `#d9d9d9`) and `--code-op` (light `#ccc0da`), with dark values in both dark blocks; `[data-code='L']` joins the rule of `--code-absence`.

- [ ] **Step 1: Write the failing tests**

```tsx
// CellMenu.test.tsx
const ALL = ['R1', 'R2', 'O20', 'O', 'N', 'R12', 'N12', 'Lékař…', 'NEM', 'x', 'OP', 'DOV', 'MD', 'Vymazat'];
it('offers every code in the same order on a weekday and on a 12-hour day', async () => {
  renderMonth(plan(1));
  for (const date of [MONDAY, '2027-01-09']) {
    await userEvent.click(cell('A', date));
    expect(itemNames()).toEqual(ALL);
    expect(within(menu()).getAllByRole('separator')).toHaveLength(2);
    await userEvent.keyboard('{Escape}');
  }
});
it('stores a whole-day Lékař with its hours in place of a shift, and shows them in the title', async () => {
  // R1 for A on MONDAY; Lékař…, Celý den (Hodiny shows 7.5), Hodiny 4, Uložit lékaře
  expect(stored(MONDAY, 'A')).toEqual({ code: 'L', hours: 4 });
  expect(cell('A', MONDAY)).toHaveAttribute('data-code', 'L');
  expect(cell('A', MONDAY)).toHaveAttribute('title', 'Operátor A · 4. 1. · lékař 4 h');
});
it('refuses hours off the steps of 0,25 h from 0,25 to 12', ...); // '12.5', '0', '1.1': alert 'Zadejte hodiny od 0,25 do 12 po 0,25.', nothing stored
it('opens on Část směny for a cell with a shift, and on Celý den for one without', ...); // the checked radio has the focus
it('removes the part-of-a-shift note when a whole day is saved, and the L when a part is saved', ...);
it('removes with Odebrat lékaře whichever the day has', ...);
// MonthScreen.test.tsx, 'paints each code in the colours of the brief, in the light theme':
//   colour('NEM', 'background') is '#d9d9d9', colour('OP', 'background') is '#ccc0da', DOV, MD and L '#c6efce'
// cell-menu.spec.ts (Leden 2027 through goToMonth, Operátor 1): on 2027-01-04 and 2027-01-09, each of R1 R2 O20 O
//   N R12 N12 NEM x OP DOV MD, picked, gives the cell that data-code; Celý den with Hodiny 4 gives data-code L and
//   'lékař 4 h' in the title; Část směny 8:00-12:00 on an R1 gives the small L and 'lékař 8:00–12:00'
```
- [ ] **Step 2:** Run `npx vitest run src/ui/month`. Expected: FAIL.
- [ ] **Step 3:** Move the helpers to `testkit.tsx` first, and run `npm test` green before anything else changes. Then implement as Interfaces says.
- [ ] **Step 4:** Run `npm run typecheck && npm test`, then, on its own, `npm run test:e2e`. Expected: PASS, the contrast walk included.
- [ ] **Step 5:** Commit `feat: the cell menu offers every code on every day, and Lékař for a whole day or part of a shift`.

### Task 10: P, HO and a note in the grid

**Files:**
- Create: `src/ui/month/OvertimeForm.tsx`, `HomeOfficeForm.tsx`, `NoteForm.tsx`, `layers.test.tsx`, `tests/e2e/cell-layers.spec.ts`
- Modify: `src/ui/month/CellMenu.tsx`, `Grid.tsx`, `MonthScreen.tsx`, `src/ui/text.ts`, `src/ui/styles.css`, `tests/e2e/dark-mode.spec.ts` (one cell of the walk gets a P, HO, a note and a part Lékař, all four markers, and has the focus before `check('Měsíc')`, so that the note's window is measured too)
- Test: `layers.test.tsx`, `CellMenu.test.tsx` (`ALL` gains `Poznámka…` before `Vymazat`, and every menu has three separators), `cell-layers.spec.ts`, `dark-mode.spec.ts`

**Interfaces:**
- Consumes: `setOvertime`, `setHomeOffice`, `setNote`, `overtimeSide`, `NOTE_MAX` (Task 7); `timeBox.ts` and the pattern of `DoctorForm` (Task 9).
- Produces: `MenuChoice` adds `{ type: 'overtime'; overtime: Overtime | null } | { type: 'homeOffice'; homeOffice: HomeOffice | null } | { type: 'note'; note: string | null }`; `CellMenuProps` gain `shift: ShiftTime | null`, the times of the cell's shift; `form` gains `'overtime' | 'homeOffice' | 'note'`.
- Menu: a third group before `Vymazat`: `Přesčas…` and `Home office…` only on a cell whose code is a shift, `Poznámka…` on every cell.
- P's form: `od` and `do` with `step={900}`; `do` 00:00 means 1440, and a stored 1440 shows as 00:00 (R27). Its message, the first that applies: the doctor form's `missing` and `order` texts; `Zadejte čas po 15 minutách.` *(new text)*; `Přesčas se nesmí krýt se směnou.` when `overtimeSide(shift, p)` is null. Buttons `Uložit přesčas`, and `Odebrat přesčas` when the cell has a P.
- HO's form: buttons `Celá směna`, `1. polovina`, `2. polovina` (the stored one `aria-pressed="true"`; a press stores and closes), and `Odebrat home office` when set. Note's form: a `<textarea maxLength={NOTE_MAX}>` labelled `Poznámka` *(new text)*, `Uložit poznámku` (a blank text removes the note), and `Odebrat poznámku` when set.
- The cell's title is `${name} · ${shortDate}`, then ` · ` and each of: `lékař 8:00–12:00` or `lékař 7,5 h`; `přesčas 14:00–16:00`; `home office, celá směna` *(new text)*, `home office, 1. polovina` or `home office, 2. polovina` *(new text)*. Markers are `<span role="img" aria-label=…>`: `!` top left in red, named `poznámka`; `P` top right, `přesčas`; `L` bottom left (today's), `lékař`; `HO` bottom right, `home office` (the four names are *(new text)*). The note's text is in an element with `role="tooltip"` that the cell names in `aria-describedby`; it shows while the pointer is over the cell or the cell has the focus (component state; the `hidden` attribute otherwise, so the unit tests see it), never while the cell's menu is open (ruling R33).
- Texts: `MONTH_SCREEN.menu.overtime`, `menu.homeOffice`, `menu.note`, and `MONTH_SCREEN.overtime`, `homeOffice`, `note` with the strings above.

- [ ] **Step 1: Write the failing tests**

```tsx
// layers.test.tsx: plan(1) with R1 for A on MONDAY unless the test says otherwise
it('offers Přesčas… and Home office… on a shift only, and Poznámka… on any cell', ...);
//   R1: Task 9's 14 items with 'Přesčas…', 'Home office…' and 'Poznámka…' before 'Vymazat'; DOV: 'Poznámka…' alone of the three
it('stores a P after the shift, and shows it', async () => {
  // Přesčas…, od 14:00, do 16:00, Uložit přesčas
  expect(stored(MONDAY, 'A')).toEqual({ code: 'R1', overtime: { from: 840, to: 960 } });
  expect(cell('A', MONDAY)).toHaveAttribute('title', 'Operátor A · 4. 1. · přesčas 14:00–16:00');
  expect(within(cell('A', MONDAY)).getByRole('img', { name: 'přesčas' })).toHaveTextContent('P');
});
it('refuses a P that overlaps the shift, or is off the quarter hours', ...);
//   13:00-15:00: alert 'Přesčas se nesmí krýt se směnou.'; 14:10-16:00: 'Zadejte čas po 15 minutách.'; nothing stored
it('reads do 00:00 as midnight', ...); // O, od 22:00 do 00:00: { from: 1320, to: 1440 }, title 'přesčas 22:00–24:00'
it('sets, shows and removes home office', ...); // '1. polovina': { code: 'R1', homeOffice: 'first' }, 'home office, 1. polovina', img 'home office'
it('keeps a note on an empty cell, shows it on pointing and on focus, and keeps it through Vymazat', async () => {
  // an empty cell: Poznámka…, 'Výměna s B', Uložit poznámku
  expect(stored(MONDAY, 'A')).toEqual({ note: 'Výměna s B' });
  expect(cell('A', MONDAY)).toHaveAccessibleDescription('Výměna s B');
  await userEvent.hover(cell('A', MONDAY));
  expect(screen.getByRole('tooltip')).toHaveTextContent('Výměna s B');
  await choose('A', MONDAY, 'Vymazat');
  expect(stored(MONDAY, 'A')).toEqual({ note: 'Výměna s B' });
});
it('drops P and HO and keeps the note when the code becomes an absence', ...); // choose DOV: { code: 'DOV', note }
// cell-layers.spec.ts: P, HO and a note set from the menu, shown (markers, titles, the note's window on hover
//   and on Tab to the cell) and removed, in a real browser
```
- [ ] **Step 2:** Run `npx vitest run src/ui/month`. Expected: FAIL.
- [ ] **Step 3:** Implement as Interfaces says.
- [ ] **Step 4:** Run `npm run typecheck && npm test`, then, on its own, `npm run test:e2e`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: overtime, home office and a note on a cell, with their corner markers`.

### Task 11: The totals: hours, overtime, and seven counts that fold

**Files:**
- Create: `src/ui/remembered.ts`, `src/ui/remembered.test.ts`, `src/ui/FoldButton.tsx`, `tests/e2e/folding.spec.ts`
- Modify: `src/domain/rules/types.ts` and `person.ts` (`PersonStats`), `src/generator/moves.ts` (its stats literal), `src/ui/month/Grid.tsx` (`Totals` and its header), `src/ui/text.ts`, `src/ui/styles.css`
- Test: `remembered.test.ts`, `src/ui/month/MonthScreen.test.tsx`, `src/domain/rules/engine.test.ts`, `folding.spec.ts`

**Interfaces:**
- Produces: `PersonStats { hours: number; weekend: number; perShift: [number, number, number, number, number, number, number]; mustUnits: number }`, `perShift[k]` counting code `Code.R1 + k` (R1, R2, O20, O, N, R12, N12); `twelve` and `nights` go.
- `remembered.ts`: `FOLD_KEYS = { counts: 'shift-scheduler/counts', checks: 'shift-scheduler/checks', preferences: 'shift-scheduler/preferences' } as const`; `useRemembered(key: string): [folded: boolean, setFolded: (folded: boolean) => void]`. Storage holds `'folded'` while folded and nothing while open; a storage that throws, on reading or writing, leaves the toggle working for the visit, as `ThemeSwitch` does (ruling R34).
- `FoldButton({ folded, onToggle, labelId, controls }: { folded: boolean; onToggle(): void; labelId: string; controls: string })`: shows `Sbalit` or `Rozbalit`, with `aria-expanded={!folded}`, `aria-controls={controls}` and `aria-labelledby` of its own id then `labelId`, so that its name is, for example, `Sbalit Počty směn`.
- Totals: `Hodiny / FPD` and `Přesčas` as today, then, unless folded, seven counts, each a span titled with its code; `12h`, `Noci` and the small line go. The header holds the label `Počty směn` and the button.
- Texts: `FOLD = { fold: 'Sbalit', unfold: 'Rozbalit' }`; `MONTH_SCREEN.totals.counts: 'Počty směn'`; `totals.twelve` and `totals.nights` go.

- [ ] **Step 1: Write the failing tests**

```tsx
// MonthScreen.test.tsx, with localStorage cleared after each test
it('counts each shift of a person in seven columns, in the order of the menu', () => {
  // plan(1); A: R1 on 4 and 5 January, N on 6, R12 on 9, N12 on 10
  const totals = within(screen.getByTestId('totals-A'));
  expect(['R1', 'R2', 'O20', 'O', 'N', 'R12', 'N12'].map((c) => totals.getByTitle(c).textContent)).toEqual(['2', '0', '0', '0', '1', '1', '1']);
  expect(totals.queryByTitle('12h') ?? totals.queryByTitle('Noci')).toBeNull();
});
it('folds the counts away and back, and keeps them folded for the next visit', async () => {
  const { unmount } = renderMonth(plan(1));
  await userEvent.click(screen.getByRole('button', { name: 'Sbalit Počty směn' }));
  expect(within(screen.getByTestId('totals-A')).queryByTitle('R1')).toBeNull();
  expect(localStorage.getItem('shift-scheduler/counts')).toBe('folded');
  unmount();
  renderMonth(plan(1));
  expect(screen.getByRole('button', { name: 'Rozbalit Počty směn' })).toHaveAttribute('aria-expanded', 'false');
});
// remembered.test.ts (renderHook): open until folded, the fold kept under its key; with getItem and setItem
//   throwing, it still folds and unfolds
// folding.spec.ts: fold the counts, reload, Začít nový, Měsíc: still folded
```
- [ ] **Step 2:** Run `npx vitest run src/ui`. Expected: FAIL.
- [ ] **Step 3:** Implement as Interfaces says.
- [ ] **Step 4:** Run `npm run typecheck && npm test`, then, on its own, `npm run build && npx playwright test tests/e2e/folding.spec.ts tests/e2e/dark-mode.spec.ts`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: the totals count each shift in seven columns, which fold away and stay so`.

### Task 12: The preferences panel, and Kontrola that folds

**Files:**
- Create: `src/ui/month/PreferencesPanel.tsx`, `src/ui/month/PreferencesPanel.test.tsx`
- Modify: `src/ui/month/ChecksPanel.tsx` (a header row: the heading `Kontrola`, the summary and a `FoldButton`), `MonthScreen.tsx` (the panel below Kontrola), `src/ui/text.ts`, `src/ui/styles.css`
- Test: `PreferencesPanel.test.tsx`, `src/ui/month/MonthScreen.test.tsx`, `tests/e2e/folding.spec.ts`

**Interfaces:**
- Consumes: `useRemembered`, `FOLD_KEYS`, `FoldButton` (Task 11).
- Produces: `preferenceLine(name: string, ratings: Preferences['ratings']): string`; `PreferencesPanel({ people }: { people: readonly Person[] })`, a `<section>` named by its `<h3>` `Preference směn` (as Kontrola is), one line per person in the order given. MonthScreen passes the people of the month's grid in `grid.personIds` order. Equal ratings, and the unrated shifts, keep the order R1, R2, O20, O, N (ruling R35).
- Kontrola's region keeps the name `Kontrola`; folded, its list goes and its summary stays in the header row.
- Text: `MONTH_SCREEN.preferences: 'Preference směn'`.

- [ ] **Step 1: Write the failing tests**

```tsx
// PreferencesPanel.test.tsx
it.each([
  [{ O: 5, R2: 4, R1: 3, O20: 2, N: 1 }, 'Operátor A: O 5 · R2 4 · R1 3 · O20 2 · N 1'],
  [{ N: 5 }, 'Operátor A: N 5 · R1 · R2 · O20 · O'],
  [{ R2: 3, R1: 3 }, 'Operátor A: R1 3 · R2 3 · O20 · O · N'],
])('lists the shifts from the best liked down, the unrated last: %s', (ratings, line) => {
  expect(preferenceLine('Operátor A', ratings)).toBe(line);
});
it('shows a line for each person of the month, in the team order, after Kontrola', ...);
//   plan(2), A rated { O: 5, R2: 4 }, B unrated: region 'Preference směn' reads
//   ['Operátor A: O 5 · R2 4 · R1 · O20 · N', 'Operátor B: R1 · R2 · O20 · O · N'], and follows region 'Kontrola'
it('folds away and stays folded for the next visit', ...); // 'Sbalit Preference směn', key shift-scheduler/preferences
it('folds Kontrola and keeps its summary in sight', async () => { // MonthScreen.test.tsx
  renderMonth(oneMustOneWarning());
  await userEvent.click(screen.getByRole('button', { name: 'Sbalit Kontrola' }));
  expect(lines()).toEqual([]);
  expect(checks().getByText('Musí: 1 · Upozornění: 1')).toBeVisible();
  expect(localStorage.getItem('shift-scheduler/checks')).toBe('folded');
});
// folding.spec.ts: Kontrola and the panel stay folded after a reload too
```
- [ ] **Step 2:** Run `npx vitest run src/ui/month`. Expected: FAIL.
- [ ] **Step 3:** Implement as Interfaces says. `lines()` in `testkit.tsx` reads only the lines (the buttons with `data-severity`), not the fold button.
- [ ] **Step 4:** Run `npm run typecheck && npm test`, then, on its own, `npm run build && npx playwright test tests/e2e/folding.spec.ts tests/e2e/dark-mode.spec.ts`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: each person's preferences below Kontrola, and both fold away`.

### Task 13 *(my call)*: The month's status leaves the screen

**Files:**
- Modify: `src/ui/month/MonthScreen.tsx` (`.month-status` and the view's `status` go), `src/ui/text.ts` (`MONTH_SCREEN.status`), `src/ui/styles.css`, `tests/e2e/dark-mode.spec.ts` (its comment on a closed month)
- Test: `src/ui/month/MonthScreen.test.tsx` (replaces 'says what the month is: requests only, a draft, or closed')

**Interfaces:** `data.months` stays in the file and the reducer, for `hoursAdjust`.

- [ ] **Step 1: Write the failing test**

```tsx
it('shows no status of the month, whatever the file says of it', () => {
  const data = plan(1);
  data.months['2027-01'] = { status: 'draft' };
  data.months['2027-02'] = { status: 'closed' };
  renderMonth(data);
  for (const badge of ['Žádosti', 'Návrh', 'Uzavřeno']) expect(screen.queryByText(badge)).toBeNull();
});
```
- [ ] **Step 2:** Run `npx vitest run src/ui/month/MonthScreen.test.tsx`. Expected: FAIL, `Návrh` is shown.
- [ ] **Step 3:** Remove the badge and its text.
- [ ] **Step 4:** Run `npm run typecheck && npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: the month's status leaves the screen, since only the hidden generator set it`.

### Task 14 *(my call)*: A day's type, switched from its header

**Files:**
- Create: `src/ui/month/PopupMenu.tsx` (the list of `CellMenu` with its placing, keys and closing, taken out so both menus share it), `src/ui/month/DayMenu.tsx`, `src/ui/month/DayMenu.test.tsx`, `tests/e2e/day-type.spec.ts`
- Modify: `src/domain/calendar.ts`, `src/ui/month/CellMenu.tsx`, `Grid.tsx`, `MonthScreen.tsx`, `src/ui/text.ts`, `src/ui/styles.css`
- Test: `src/domain/calendar.test.ts`, `DayMenu.test.tsx`, `day-type.spec.ts`

**Interfaces:**
- Produces: `calendarDayType(date: ISODate): 'weekday' | 'twelve'` ('twelve' for a Saturday, a Sunday or a public holiday), which `describeDays` uses. `PopupMenu` props `{ anchor: RefObject<HTMLButtonElement | null>; label: string; items: ReadonlyArray<{ label: string; onPick(): void } | 'separator'>; onClose(restoreFocus: boolean): void; children?: ReactNode }`; `children` (a form) takes the list's place.
- The header of each day of the month (not of the tail) is a button with `data-testid="day-${date}"` and today's text. It opens `Všední den`, `12h den`, `Podle kalendáře`. `Podle kalendáře`, or the type the calendar gives, deletes the date from `dayTypeOverrides`; the other type stores it, through `updateSettings` (ruling R32). A switched day shows `<span role="img" aria-label="typ dne změněn">*</span>`, and its title is `${shortDate} · typ dne změněn`.
- Texts: `MONTH_SCREEN.dayType = { weekday: 'Všední den', twelve: '12h den', calendar: 'Podle kalendáře', switched: 'typ dne změněn' }`.

- [ ] **Step 1: Write the failing tests**

```tsx
it('switches a Saturday to a weekday, and M1 then asks for the weekday shifts', async () => { // DayMenu.test.tsx
  // calm() with coverage.R1 = { min: 1, max: 1 }; day-2027-01-09, Všední den
  expect((app.data as AppData).settings.dayTypeOverrides).toEqual({ '2027-01-09': 'weekday' });
  expect(lines()).toContain('9. 1.: chybí R1');
  expect(screen.getByTestId('day-2027-01-09')).toHaveAttribute('title', '9. 1. · typ dne změněn');
  expect(within(screen.getByTestId('day-2027-01-09')).getByRole('img', { name: 'typ dne změněn' })).toBeInTheDocument();
});
it('goes back by the calendar, and stores no override equal to it', ...); // Podle kalendáře, and 12h den on a Saturday: {}
it('changes neither the FPD nor the weekend minimum', ...); // Hodiny / FPD and the M12 line as before the switch
// calendar.test.ts: calendarDayType of 2027-01-04 'weekday', of 2027-01-09 and 2027-07-05 (a Monday holiday) 'twelve'
// day-type.spec.ts: the switch in a real browser, by mouse and by keyboard
```
- [ ] **Step 2:** Run `npx vitest run src/domain/calendar.test.ts src/ui/month`. Expected: FAIL.
- [ ] **Step 3:** Move the list mechanics of `CellMenu` into `PopupMenu` first, with `npm test` green before the day menu is added; then implement as Interfaces says.
- [ ] **Step 4:** Run `npm run typecheck && npm test`, then, on its own, `npm run test:e2e`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: a day's header switches its type between a weekday and a 12-hour day`.

### Task 15 *(my call)*: `Důležitost přání` and `wishLevels` go

**Files:**
- Modify: `src/domain/types.ts` (`WishId`, `Level`, `Settings.wishLevels` go), `src/domain/rules/weights.ts` (`BASE_WEIGHTS`, `LEVEL_MULT`, `effectiveWeights` go), `src/domain/context.ts` (`MonthContext.weights` goes), `personWishes.ts`, `nights.ts`, `src/domain/defaults.ts`, `src/storage/saveFile.ts` (drops `wishLevels` by name), `src/ui/rules/RulesScreen.tsx`, `src/ui/text.ts` (`WISH_LABELS`, `LEVEL_CHOICES`, `RULES_SCREEN.wishes`), `src/test/rulekit.ts`
- Test: `src/ui/rules/RulesScreen.test.tsx`, `src/storage/saveFile.test.ts`, `src/domain/rules/weights.test.ts`, and each test that used `noWishes()`, `wishLevels` or `ctx.weights`

**Interfaces:**
- Produces: in `weights.ts`, `OVERTIME_PER_HOUR = 10` (W1, per hour above FPD); W4b costs `WARNING`. `rulekit.ts`: `noWishes` goes; `mustScore(ev: MonthEval): number`, the sum of the penalties of the `must` findings; `units()` divides W1 by `OVERTIME_PER_HOUR` and counts the findings of every other rule.

- [ ] **Step 1: Write the failing tests**

```tsx
it('has no levels of the wishes', () => { // RulesScreen.test.tsx
  expect(screen.queryByText('Důležitost přání')).toBeNull();
  expect(screen.queryByText('Co nejméně přesčasů')).toBeNull();
});
// saveFile.test.ts: Task 7's Phase 1.1 test adds 'wishLevels' to its regex
```
- [ ] **Step 2:** Run `npx vitest run src/ui/rules src/storage`. Expected: FAIL.
- [ ] **Step 3:** Remove as Files lists. `calm()` can no longer switch warnings off, and with its FPD of 0 every shift is overtime. A test that lists the lines of a calm plan with shifts either expects its `přesčas` lines too, or reads only the red lines when it is about a red rule; a test that compared `ev.score` with only the musts in mind compares `mustScore(ev)`; a test that read `ctx.weights` reads `WARNING` or `OVERTIME_PER_HOUR`. Never drop an expected line of the rule a test is about.
- [ ] **Step 4:** Run `npm run typecheck && npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: the levels of the wishes go: every warning the review asked for always shows`.

### Task 16 *(my call)*: A whole-day Lékař in M4

**Files:**
- Modify: `src/domain/rules/personMusts.ts` (M4, and its variant against `nextDay`), `src/generator/moves.ts` (the guard's M4)
- Test: `src/domain/rules/musts.test.ts`, `src/generator/search.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
it('is red for a night that ends on the morning of a whole-day Lékař', () => { // musts.test.ts
  const t = ctxFor('2027-02', 1);
  expect(brief(run(t, rowsOf(t, ['N L'])), 'M4')).toEqual([{ severity: 'must', penalty: HARD,
    days: [t.first, t.first + 1], message: 'noční N končí ráno v den, kdy je L' }]);
  const next = ctxFor('2027-02', [{ nextDay: 'L' }]);
  expect(brief(run(next, rowsOf(next, [`${'- '.repeat(27)}N12`])), 'M4').map((f) => f.message))
    .toEqual(['noční N12 končí ráno 1. 3., kdy je L']);
});
it('refuses a night on the day before a whole-day Lékař', () => { // search.test.ts, as its tail tests: L for p1 on Wed 3 February
  expect(breaksHardMust(st, { kind: 'set', p, d: first + 1, code: Code.N })).toBe(true);
});
```
- [ ] **Step 2:** Run `npx vitest run src/domain/rules/musts.test.ts src/generator/search.test.ts`. Expected: FAIL.
- [ ] **Step 3:** In M4 and in the guard, the morning after a night may hold no `x`, absence or `Code.L`.
- [ ] **Step 4:** Run `npm run typecheck && npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: a night may not end on the morning of a whole-day Lékař`.

### Task 17 *(my call)*: Public holidays in the weekend minimum

**Files:**
- Modify: `src/domain/rules/person.ts` (`countMonth`: `weekend` counts a day with `weekday >= 5 || holiday`)
- Test: `src/domain/rules/musts.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// July 2027 starts on a Thursday; Mon 5 and Tue 6 are public holidays.
it('counts shifts on public holidays that fall on weekdays, by the calendar whatever the day is switched to', () => {
  const t = ctxFor('2027-07', 1, { minWeekendShifts: 2 });
  expect(brief(run(t, rowsOf(t, ['- - - - R12 R12'])), 'M12')).toEqual([]);
  const switched = ctxFor('2027-07', 1, { minWeekendShifts: 2, dayTypeOverrides: { '2027-07-05': 'weekday' } });
  expect(brief(run(switched, rowsOf(switched, ['- - - - R1 R1'])), 'M12')).toEqual([]);
});
```
- [ ] **Step 2:** Run `npx vitest run src/domain/rules/musts.test.ts`. Expected: FAIL, `víkendových směn: 0 (min. 2)`.
- [ ] **Step 3:** Count the holidays in `weekend`.
- [ ] **Step 4:** Run `npm run typecheck && npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: shifts on public holidays count toward the weekend minimum`.

### Task 18: README and notes

**Files:**
- Modify: `README.md`, `docs/superpowers/plans/2026-12-19-shift-scheduler-phase-2-notes.md`

- [ ] **Step 1:** README. The introduction says that the team lead plans by hand, with the checks. The paragraphs on generating, the quarter, pins and claimed shifts go. The e2e list loses `plan-january`, `plan-quarter`, `stop` and `limit-box`, and gains `cell-menu`, `cell-layers`, `folding` and `day-type`. Manual checks: `Vygenerovat` in Firefox and the limit box go; the decimal comma is checked in `Týdenní odpočinek (h)`. The data section describes version 3: the layers, `L` with its hours, and what an older file loses as it opens.
- [ ] **Step 2:** Notes. Add these rulings in the notes' form, each with its why and its cost if wrong, and update the open items (`report` and `span` are shared; `CellMenu.tsx` is split; the M12 test of `engine.test.ts` is rewritten; the "dní"/"dnů" line of the totals is gone).
  - R24: Levels in the engine. `Finding.severity` is `must` or `warning`. A warning adds no must unit and costs the hidden generator `WARNING` (30): M10 per finding, M12 per weekend shift short, a made-up M2, W4b. W1 costs 10 per hour above FPD. Why: spec §9; the generator is hidden and untuned (R2).
  - R25: M2's lines keep today's start, `R1 hned po O:` (against the next month `R1 1. 3. hned po O:`), before §4.12's text. A made-up rest whose next rest was not measured reads without the hours in brackets. Work that overlaps reads as 0 h of rest.
  - R26: The month's edges. An M2 whose next rest lies past day 1 of the next month counts as made up; the next month's plan judges it in full. W4c reads day 1 of the next month as the first day off; the second is not stored, and not checked.
  - R27: P's times. Minutes of its day as typed, in steps of 15, `0 <= from < to <= 1440`. On a night, a P that ends by 12:00 lies on the morning the night ends; any other on the night's own day. `do` 00:00 is midnight at the end of the day. A P cannot cross midnight.
  - R28: The data. Layers on `StoredCell`; the whole-day L as code `L` with optional `hours`; the part-of-a-shift note stays in `AppData.doctor`. A file's cells go through `withCode` as they are read: a pin, a layer that does not fit and an unknown key in a cell are dropped; a layer of the wrong shape makes the file damaged.
  - R29: Lékař's form opens on `Část směny` for a cell with a shift or a part-of-a-shift note, else on `Celý den`; saving one kind removes the other.
  - R30: Texts that §4.12 lacks. The user approved these on 2026-12-19: `Zadejte čas po 15 minutách.`, `Zadejte hodiny od 0,25 do 12 po 0,25.`, `Poznámka` (the note's box), `home office, celá směna`, `home office, 2. polovina`, and M2's `zkrácený odpočinek … h, vyrovnaný dalším` without the hours in brackets (R25). Not shown to the user, so still this plan's proposal: the markers' names `poznámka`, `přesčas`, `lékař`, `home office`, the fold buttons' names (`Sbalit Kontrola` and the like), and W4b's level label `Před nočními volno` (gone with Task 15).
  - R31: The hidden generator keeps every rest at 11 h or more: its construction skips moves that leave less, as its search and repair already did. W4c, now red, joins its guard; M10, now a warning, leaves it.
  - R32: Only the days of the month have the day-type menu; a type equal to the calendar's stores no override.
  - R33: The note's text shows in a small window that is the cell's description, not in its title.
  - R34: The folds are remembered under `shift-scheduler/counts`, `shift-scheduler/checks` and `shift-scheduler/preferences`, as `folded` or nothing; a browser that refuses storage still folds for the visit.
  - R35: In the preferences panel, equal ratings and the unrated shifts keep the order R1, R2, O20, O, N.
- [ ] **Step 3:** Run `npm run typecheck && npm test`, then, on its own, `npm run test:e2e`. Expected: PASS, the whole branch.
- [ ] **Step 4:** Commit `docs: the README and the notes describe Phase 2 and its rulings`.
