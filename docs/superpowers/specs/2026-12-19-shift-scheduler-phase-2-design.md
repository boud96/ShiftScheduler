# Shift Scheduler, Phase 2: manual planning (design)

Phase 2 turns the app into a sheet that the team lead fills in by hand. The rules stay, as checks that warn and guide; the generator is hidden.

It builds on the main design, [`2026-11-04-shift-scheduler-design.md`](2026-11-04-shift-scheduler-design.md), and on Phase 1.1, [`2026-11-07-shift-scheduler-phase-1-1-design.md`](2026-11-07-shift-scheduler-phase-1-1-design.md). Everything there still holds unless this document changes it. The decisions behind it, with the team lead's answers, are R1–R23 in [`../plans/2026-12-19-shift-scheduler-phase-2-notes.md`](../plans/2026-12-19-shift-scheduler-phase-2-notes.md). Items marked *(my call)* were not decided by the user or the team lead and wait for the user's review of this document.

The main design's §14 used "Phase 2" for closing months, `Přehled` (Overview), yearly DOV/MD tracking, the paste-back and the whole-team copy. None of those is in this phase.

## 1. Why now

In December 2026 the team lead decided to plan the shifts by hand. The instructions, which the user passed on:
- plan by hand, and keep some rules to warn and guide;
- delete the pins;
- keep a short list of rules, delete a few named ones and add a ban on more than 6 shifts in a row;
- a new cell menu, three layers on a cell (overtime, home office, a note) and new totals;
- the colleagues' names and their preferences 1–5 below the grid.

On 19 December 2026 the user went through them in ten points. The team lead then answered a review page of every rule ("Revize pravidel směn") and six follow-up questions. There is no deadline.

## 2. How the team lead plans a month

1. Open the plan's file.
2. Enter requests and absences as today: from the cell menu, or by a paste from Excel.
3. For each person and day, pick a shift from the cell menu. Add overtime (P), home office (HO) or a note where needed.
4. Read `Kontrola` (Checks): a red line is a broken must, an amber line a warning. Read the totals: the hours against FPD, the overtime or the hours missing, and how many of each shift a person has.
5. When deciding who takes which shift, look at the preferences panel below the grid.
6. Save.

## 3. Approaches

How to turn the generator's rule engine into checks for planning by hand. Three ways were considered.

- **A. Delete the dropped rules, and give every kept rule a level.** The engine keeps its one entry point, `evaluateMonth`, and its parts. Deleted rules leave the code, the types, the settings, the `Tým` (Team) card and the save file. Each finding is red or a warning, and `Kontrola` and the grid show that. The hidden generator scores red as a hard must and a warning as a wish, with no tuning.
  - Trade-off: the most change now, in rules, tests, settings, the card and the file; but what the code holds is what the app does.
- **B. Keep every rule and switch the dropped ones off.** The least change, and the generator stays as it is.
  - Trade-off: the settings and data of deleted rules stay in the file and the code with nothing reading them, against R21, and every reader must know which rules are off.
- **C. A new, small check engine for planning, beside the generator's.** The generator stays untouched.
  - Trade-off: M2, M9, M11 and the others would exist twice and drift apart.

*(My call)* **A.** It is what the decisions say: a deleted rule is gone (R4), its settings are dropped (R21), and one engine serves both the checks and the hidden generator.

## 4. Changes

### 4.1 The generator, hidden

- Hide all of `GenerateControls` on `Měsíc` (Month): `Vygenerovat` (Generate), `Zastavit` (Stop), the progress `Generuji… N %` and the outcome line `Hotovo. Porušená pravidla: N`. Hide `Čas na generování (s)` on `Pravidla` (Rules). Nothing brings them back.
- Keep `src/generator/`, `src/worker/` and `useGenerator.ts`, compiling and type-checked. Where the generator repeats a deleted rule (in `moves.ts`: M5, M13 and the claimed holidays), that part goes with the rule. Its rest table follows the fixed 11 h of §4.3.1. It may keep its own day-type limit on the codes it writes, though M8 is gone.
- `generatorTimeBudgetSec` stays in the settings and the file, for the generator.
- *(My call)* The month's status (`Žádosti` / `Návrh` / `Uzavřeno`) goes from the screen too. Only a generator run sets `Návrh` (Draft), and nothing sets `Uzavřeno` (Closed), so every month planned by hand would read `Žádosti` (Requests). `data.months` stays in the file: it also holds `hoursAdjust`.

### 4.2 Pins, removed

Gone: the menu item `Připnout` / `Odepnout` (Pin / Unpin), the 📌 marker, `togglePin`, the pin that a pick from the menu or a paste sets, pinned cells in the generator's fixed cells, and claimed holiday shifts (`isClaimed`, `claimed`, `claimedTwelve`, the totals' `3+1`). A file with `pinned` opens; the flag is dropped as it is read.

### 4.3 The rules

| Rule | Level | A line when | Change in Phase 2 |
|---|---|---|---|
| M1 coverage | red | a shift of the day's type has fewer people than its minimum or more than its maximum | only the codes of the day's type count, as today (§4.3.4) |
| M2 rest between shifts | red or warning | a rest is under 11 h (§4.3.1) | by § 90 of the Labour Code; `minRestHours` goes |
| M4 night before a day off | red | a night ends on the morning of an `x`, an absence or a whole-day Lékař | Lékař added *(my call)* |
| M6 hours below FPD | red | the month's hours are below FPD | P and Lékař's hours count (§4.3.6) |
| M9 days in a row | red | more than `maxDaysInRow` (6) working days in a row | none |
| M10 day off after 6 | warning | 6 working days, then a single day off, then a shift | was red |
| M11 weekly rest | red | some 7 days hold no rest of 35 h | P counts as work |
| M12 weekend minimum | warning | fewer than `minWeekendShifts` (2) shifts on Saturdays, Sundays and public holidays | was red; any code counts; no cap; no claimed holidays |
| W1 overtime | warning | the month's hours are above FPD | was a wish |
| W4b before nights | warning | a shift on the day before the first night of a block | the R2/O20/O part goes |
| W4c after nights | red | a shift on the morning a block of nights ends or on the day after | was a wish; `afterNights` goes |

Deleted, with no line and no score: M3, M5, M8, M13, S1, W2, W3, W4a, W4d, W5a, W5b, W5c, W5d, W6, W7, W8, W9, W10.

A **day off** in these rules is any day without a shift: empty, `x`, an absence (DOV, MD, OP, NEM) or a whole-day Lékař (§4.5). A **block of nights** is nights (N or N12) on days in a row.

#### 4.3.1 Rest between shifts (M2)

- A rest is the time from the end of one stretch of work to the start of the next. A stretch of work is a shift together with its P (§4.6), from the earlier start to the later end.
- At least 11 h: no line.
- From 8 h up to 11 h: a **warning** when the next rest is longer by at least the cut, that is at least 22 h minus this rest (8 h needs 14 h, 10 h needs 12 h). Otherwise **red**.
- Under 8 h: **red**.
- The thresholds are fixed by law. The setting `Odpočinek mezi směnami (h)` goes from `Pravidla`, and the 12 h stored in old files is dropped.
- *(My reading)* § 90 speaks of rest "within 24 consecutive hours"; the check looks at the rest between consecutive stretches of work, which is how the team lead put the rule.
- The next rest is the one after the second stretch of work; it is long whenever the day after holds no shift.

#### 4.3.2 Nights (W4c, W4b)

- **After nights (W4c), red.** The day the last night of a block ends and the day after hold no shift. Example: N on Monday to Wednesday; Thursday, the morning the last night ends, and Friday are off; the next shift may start on Saturday.
- **Before nights (W4b), warning.** The day before the first night of a block holds a shift. Ideally there are 2 days off, and 1 is enough.
- The card's `Po posledním nočním (po 1 dni volna) může přijít` (After the last night, after 1 day off, may come) goes, and so do W4c's mild shift and W4b's preference for R2, O20 or O two days before nights.

#### 4.3.3 Days in a row (M9, M10)

Runs are counted as today: a working day is a day a shift starts; a night counts on the day it starts, and the morning it ends is free; a day off (§4.3) ends a run. M9 is red past `maxDaysInRow` (6, a setting). M10 is a warning for 6 working days, then a single day off, then a shift; its 6 stays fixed in code.

#### 4.3.4 Coverage and day types (M1)

- M1 checks what it checks today: a weekday needs R1, R2, O20, O and N, and a 12-hour day R12 and N12, each between its minimum and maximum (only R2 may double). A shift of the other type counts toward neither.
- The cell menu offers every shift on every day, since M8 is deleted. The team lead may plan an R12 on a weekday, for someone making up hours; M1 then lists what the day still lacks.
- **Switching a day's type, new.** To plan a whole day in the other type's shifts, the team lead switches its type, and M1 then expects that type's shifts. Today only the save file can do this (`dayTypeOverrides`). *(My call)* Each day's header in the grid opens a small menu with `Všední den` (Weekday), `12h den` (12-hour day) and `Podle kalendáře` (By the calendar, which removes the override). A switched day's header shows a mark and says so in its title.
- A switch changes neither FPD, which counts Monday to Friday, nor the days of the weekend minimum, which are calendar days (§4.3.5).

#### 4.3.5 Weekend minimum (M12)

- A warning when a person has fewer than `minWeekendShifts` (2) shifts in the month on Saturdays, Sundays and public holidays.
- Any shift code counts: R12 and N12, and a weekday shift that the team lead put on such a day.
- *(My reading, R12 of the notes)* Public holidays count, as Phase 1.1 §3.4 decided. The follow-up question named only Saturday and Sunday because it asked about the codes.
- The minimum is the same for everyone. Leave does not lower it; the team lead's answer to the open question `m12-leave`. The cap by a person's maximum of 12-hour shifts goes with M5 (it was Phase 1.1's R31), and a claimed holiday shift no longer exists (§4.2).
- As today, the line names no day. The totals no longer show it, since the `12h` column goes (§4.7): it is a line in `Kontrola`.

#### 4.3.6 Hours, FPD and overtime (M6, W1)

- A person's hours in a month: each shift's hours, `absenceHours` (7,5 h) for each absence, the hours of each whole-day Lékař, and the hours of each P.
- FPD is as today: the person's weekdays in the team × `fpdHoursPerWeekday`, plus `hoursAdjust`.
- M6 is red below FPD, as today (`isBelowFpd`). W1 is a warning above FPD, with today's line `přesčas 4,5 h`.
- P first fills FPD; only the hours above it are overtime. So a P that only brings a person up to FPD gives no W1 line.

#### 4.3.7 How the levels show

- `Finding.severity` holds the level: red stays `must`, and a warning replaces `wish` *(builder's call on the name)*. M2 sets it per finding.
- The grid and `Kontrola` work as today: the cells of a broken must have the red outline; the cells of the selected line the amber one; red lines first, then warnings, with their colour bars.
- The summary `Musí: N · Přání: M` (Musts · Wishes) becomes `Musí: N · Upozornění: M` (Warnings), for the user to approve (§4.12).
- The strong tier (`strong`, `data-strong`, its 8 px bar) goes with S1. The quiet findings were all in deleted rules.
- *(My call)* `Důležitost přání` (Importance of wishes) goes from `Pravidla`, and `wishLevels` from the settings and the file. A level of 0 would hide a warning the team lead asked for, with nothing on screen to say why. The hidden generator uses its default weights.

### 4.4 The cell menu and colours

- *(My call on the order: the team lead's, with DOV and MD after OP)* `R1`, `R2`, `O20`, `O`, `N`, `R12`, `N12`, then `Lékař…`, `NEM`, `x`, `OP`, `DOV`, `MD`, then `Přesčas…`, `Home office…`, `Poznámka…`, then `Vymazat` (Clear). Separators between the four groups.
- Every code is offered on every day. `Přesčas…` and `Home office…` show only on a cell with a shift.
- NEM is grey and OP purple, in both themes, with new palette variables. DOV and MD keep the absence green. *(My call)* The whole-day Lékař takes the absence green too.

### 4.5 Lékař

`Lékař…` opens a form with a choice:

- **`Celý den` (Whole day).** A new code, `L`, on the day, in place of any shift. It has hours: by default `absenceHours` (7,5 h), changed in the form in steps of 0,25 h from 0,25 to 12 h *(my call on the range)*. The cell shows `L`, and its title the hours. The hours count toward the month's hours (§4.3.6). Everywhere else it is an absence: a day off for the rules (§4.3), M4 protects its morning, and it covers no shift.
- **`Část směny` (Part of a shift).** Today's note with a time from–to (`DoctorNote`, `AppData.doctor`), with its `L` in the bottom-left corner and the time in the title. It changes no hours and no rule (W10 is deleted).
  - *(My call)* The note may still stand on a day without a shift, as Phase 1.1 allowed, so old files keep their notes.
- `Odebrat lékaře` (Remove the doctor) removes whichever the day has.

The whole-day `L` copies to Excel as `L`. A pasted bare `L` becomes a whole-day Lékař with the default hours, as any code name does (`codeFromName`), and `L 8-12` stays a note. Phase 1.1's R37 still holds: a first column of names is not mistaken for days.

### 4.6 Layers: P, HO and a note

Each layer is stored on the cell, next to its code *(builder's call on the shape)*.

- **P, overtime.** `Přesčas…` opens a form with `od` (from) and `do` (to), in steps of 15 minutes, on a shift only.
  - It may not overlap its shift: it lies before the shift's start or after its end. For a night, a morning time is the morning the night ends *(builder's call on the exact rule)*.
  - *(My call)* A P keeps its side of the shift. A change of code never moves it from before the shift to after it, or the other way round; if it no longer fits on its side, it goes.
  - Its hours count toward the month's hours (§4.3.6), and it counts as work in M2 and M11.
  - The cell shows `P` in its top-right corner, and the time in its title.
- **HO, home office.** `Home office…` offers `Celá směna` (The whole shift), `1. polovina` (First half) and `2. polovina` (Second half), on a shift only. It changes no hours and no rule. The cell shows `HO` in its bottom-right corner, and the part in its title.
- **A note.** `Poznámka…` opens a text box, on any cell, an empty one included *(my call: at most 200 characters)*. The cell shows a red `!` in its top-left corner. Pointing at the cell or focusing it shows the text in a small window.
- **When the code changes.** What still fits stays: HO stays on a shift, and P stays if it does not overlap the new shift. A code that is not a shift drops P and HO. The note always stays. `Vymazat` clears the code, P and HO, and keeps the note and the doctor's note, as Phase 1.1's R14 keeps the doctor's note.
- **Corners.** `!` top left, `P` top right (where 📌 was), `L` bottom left (as today), `HO` bottom right. Each marker has an accessible name.

### 4.7 Totals

- `Hodiny / FPD` (Hours / FPD) and `Přesčas` (Overtime) stay, always shown, as today: `Přesčas` is the hours minus FPD, negative when hours are missing. Both include P and Lékař's hours.
- `12h` and `Noci` (Nights) go, with the `3+1` of claimed holidays and the red mark of M12. The small line `R1 n · R2 n · O20 n · O n · N n` under the figures goes too.
- Seven narrow columns count each person's `R1`, `R2`, `O20`, `O`, `N`, `R12` and `N12` in the month, in the menu's order.
- A toggle in the header folds the seven columns away and back. The browser remembers it as it remembers the theme (`shift-scheduler/theme`). *(My call)* They are shown until folded.

### 4.8 The preferences panel, and folding

- *(My call on the place)* A panel below `Kontrola`, which stays right under the grid: one line per person in the month, in the team's order. Each line has the name, then R1, R2, O20, O and N from the rating 5 (likes most) down to 1 (likes least), each with its rating; shifts without a rating come last, with none. For example: `Operátor A: O 5 · R2 4 · R1 3 · O20 2 · N 1`.
- It only reads; the ratings are edited on the `Tým` card, as today.
- `Kontrola` and the panel each fold with a toggle in their heading. The browser remembers each, like the counts' toggle. *(My call)* Both are open until folded.
- *(My call)* Folded, `Kontrola` still shows its summary `Musí: N · Upozornění: M` in its heading, so a broken must never drops out of sight.

### 4.9 Tým and Pravidla

- The `Tým` card keeps the name, the arrows, `Odebrat` (Remove), `V týmu od` / `V týmu do` (In the team from / to), the ratings of R1, R2, O20, O and N, `Poznámka`, `Dovolená / rok` and `MyDay / rok`.
- It loses `Noční`, `Víkendy`, `Po víkendu`, `Po posledním nočním…`, `Max. 12h směn za měsíc`, `Max. nočních za měsíc` and `Počáteční počty…` (Starting counts).
- `Pravidla` keeps `Týdenní odpočinek (h)` (Weekly rest), `Max. dní v kuse` (Max days in a row) and `Min. víkendových směn za měsíc` (Min weekend shifts a month).
- It loses `Odpočinek mezi směnami (h)`, `Max. 12h směn za měsíc`, `Cíl 12h směn za měsíc`, `Důležitost přání`, and, hidden, `Čas na generování (s)`.

### 4.10 The save file, version 3

- `schemaVersion: 3`. New: the layers on a cell (§4.6), and the code `L` with its hours (§4.5).
- Files of versions 1 and 2 open. Dropped as they are read:
  - `pinned` on a cell;
  - from the settings: `minRestHours`, `maxTwelvePerMonth`, `twelveTarget`, `wishLevels`, `fairnessWindowMonths`, `festiveDays`;
  - from a person: `maxTwelve`, `maxNights`, `startingCounts`, and from `prefs`: `nights`, `weekendStyle`, `afterWeekend`, `afterNights`.

  Today unknown keys survive inside the settings, `prefs` and cells, so these need dropping by name.
- Kept: `generatorTimeBudgetSec`, `dayTypeOverrides`, `data.months` (with `hoursAdjust`), the doctor's notes.
- A save writes version 3. An older build refuses a version 3 file, as it refuses any newer one today.

### 4.11 Copy and paste with Excel

As they are (R22), except: a paste pins nothing, and the code `L` copies and pastes like any code (§4.5). No layer is copied or pasted.

### 4.12 Czech texts for the user to approve

Text addressed to the user keeps Phase 1.1's rule (§3.9): gender-neutral, formal imperative. Proposals:

| Where | Proposed text |
|---|---|
| Menu | `Lékař…`, `Přesčas…`, `Home office…`, `Poznámka…`, `Vymazat` |
| Lékař's form | `Celý den` · `Část směny` · `Hodiny` · `od` · `do` · `Uložit lékaře` · `Odebrat lékaře` |
| P's form | `od` · `do` · `Uložit přesčas` · `Odebrat přesčas` · `Přesčas se nesmí krýt se směnou.` |
| HO | `Celá směna` · `1. polovina` · `2. polovina` · `Odebrat home office` |
| Note | `Uložit poznámku` · `Odebrat poznámku` |
| Cell titles | `lékař 7,5 h` · `lékař 8:00–12:00` · `přesčas 14:00–16:00` · `home office, 1. polovina` |
| Day header | `Všední den` · `12h den` · `Podle kalendáře` · `typ dne změněn` |
| Toggles | `Počty směn` · `Preference směn` · `Sbalit` / `Rozbalit` |
| Kontrola summary | `Musí: 2 · Upozornění: 5` |
| M2, red | `jen 7,5 h odpočinku (min. 8 h)` · `jen 9,5 h odpočinku a další ho nevyrovná (min. 11 h)` |
| M2, warning | `zkrácený odpočinek 9,5 h, vyrovnaný dalším (13 h)` |
| W4c, red | `po nočních žádný den volna (min. 2)` · `po nočních jen 1 den volna (min. 2)` |
| M10, warning | `po 6 dnech práce jen 1 den volna (lépe 2)` |
| M12, warning | `víkendových směn: 1 (min. 2)` |

Lines that stay as today: M1 `chybí R1`, M4, M6, M9, M11, W1 `přesčas 4,5 h` and W4b `před nočními chybí den volna`.

## 5. Already right, no change

- FPD, and absences at 7,5 h on any day; `hoursAdjust`.
- One code per cell; `x` and absences entered by the team lead; NEM by hand.
- Only R2 is doubled; public holidays are 12-hour days.
- The previous month's last 7 days, shown faded and read by the rules across the boundary.
- `Uložit`, `Uložit jako…`, `Otevřít soubor`, the start screen and the theme.

## 6. Goals, non-goals, anti-goals

**Goals**
- The team lead plans a month by hand in the grid, and sees every kept rule at the level the review chose.
- Each person's hours, overtime and counts of each shift are in view, and their preferences beside the plan.
- Files saved by Phase 1 and Phase 1.1 open.

**Non-goals**
- The generator and its tuning (hidden, R1).
- Anything new for Excel (R22).
- The main design's later items: closing months, `Přehled`, yearly DOV/MD tracking, the paste-back, the whole-team copy.
- Editing shift times, coverage or holidays on screen. The day-type switch is the one exception.

**Anti-goals** (a failure even if everything else works)
- A red rule broken without `Kontrola` showing it, or a rule shown at another level than the review chose.
- A line from a deleted rule.
- Hours in the totals that differ from what M6 and W1 judge.
- A Phase 1 or Phase 1.1 file that does not open, or a pin or a deleted setting that survives a save.
- A generator control reachable on screen.
- A real name anywhere in the repository.

## 7. Constraints

- The earlier constraints still apply: one offline HTML file with no network request; a Czech UI with code and docs in English; no real names or team data in the repository; UTC date arithmetic; the save file is the real store.
- New colours and markers meet WCAG 4.5:1 in both themes (3:1 for large text), checked by the browser walk of `dark-mode.spec.ts` and by `styles.test.ts`.
- Every change starts from a failing test, and no assertion is weakened to pass.
- The unit and browser suites never run at the same time: the tests with a time budget fail under load.
- No seed sweep (R2).

## 8. Testing

- **Unit.**
  - Each kept rule at its level: a rest of 7,5 h (red); 8 h then 14 h (warning) and 8 h then 13,5 h (red); 10 h then 12 h (warning); P that shortens a rest; nights with 0, 1 and 2 days off after them; a shift the day before nights; 6 days, then 1 day off, then a shift; the weekend minimum with a weekday holiday, leave, and a weekday shift on a Saturday; W1 with P below and above FPD.
  - The hours with P and a whole-day Lékař.
  - The save file: version 1 and 2 files lose what §4.10 drops; version 3 round-trips the layers and `L`'s hours.
  - The reducer's layers when the code changes or is cleared; the menu's items on a weekday and a 12-hour day.
- **Browser.** Every code from the menu on both kinds of day; Lékař as a whole day and as part of a shift; P, HO and a note set, shown and removed; the day-type switch; the counts, the panel and `Kontrola` folded, and still folded after a reload; NEM, OP, `L` and the four markers in the contrast walk.
- **Retired:** `plan-january.spec.ts`, `plan-quarter.spec.ts`, `stop.spec.ts`, `limit-box.spec.ts` (its limit boxes go), `generate.test.tsx`, `generator/scenarios.test.ts` and the sweep, the pin tests, and the tests of deleted rules. The mechanics' tests in `search.test.ts` and `repair.test.ts` stay while they hold.
- *(My call)* A mechanics test that fixes cells with pins fixes them with `x`, an absence or the fixed cells of its context instead. The rest pre-filter's tests that assume it matches M2 exactly are narrowed or retired: the filter keeps 11 h, while M2 now lets a made-up rest of 8–11 h pass as a warning.

## 9. Left to the builder

- The shape of the levels in the engine, and how the hidden generator scores them (red as HARD or GAP as today, warnings as wishes).
- The data shape of the layers and of `L`'s hours, and the migration code.
- P's exact time rules around nights and the month's edges; M2 when the next rest lies beyond the stored days.
- The look of the toggles, the panel, the day-header menu and the markers.
- The order of the work, in the plan. The *(my call)* items that make a task of their own (the month status, the day-header menu, `wishLevels`, Lékař in M4, the holidays in M12) come late, so that a change after the user's review costs one task.
- Not the builder's: the version and the tag of the release, which are the user's after the merge.
