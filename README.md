# Shift scheduler

A single HTML page that plans a team's shifts one month at a time. It generates a draft that follows the rules (every shift covered on every day, rest between shifts and a weekly rest, a limit on 12-hour shifts and on days in a row, a minimum of weekend shifts, monthly hours against the norm) and leans toward each person's preferences. The planner then adjusts the draft by hand. Every change is checked on the spot against the same rules the generator works with, and the result is copied into Excel.

The page runs in the browser, offline, from a file on disk. It needs no server, no account and no install, and it never makes a network request. The build adds a Content-Security-Policy that makes the browser refuse connections, so this is enforced and not only promised.

The page is in Czech. This README quotes its labels in Czech with an English gloss in parentheses. Code, comments and docs are in English.

A quarter is planned one month after another, as there is no button for the whole quarter. Start the real quarter from `Začít nový` (Start new), or from a file in which no month before January was generated. Every generated month inside the fairness window feeds the running counts, a trial draft included, so a trial of December that was generated and saved would count toward the quarter, and its last days would stand in January's tail. Before January, enter the last two weeks of December: on the `Prosinec 2026` (December 2026) page, or at least its last 7 days, the faded cells at the start of January's grid. The rules for days in a row, for the days off after a long run and for the weekly rest (rules M9, M10 and M11 of the design) read them, and the weekly rest also reads the week before those 7 days. An empty day there counts as free and nothing warns about it, so the generator may build a seventh day in a row, or a short rest, across New Year that the app never shows.

Generate the first month with `Vygenerovat` (Generate), check it in `Kontrola` (Checks) and adjust it by hand, then step on with `▶` and generate the next. If a month ends with someone below FPD in `Kontrola`, generate that month again, or raise `Čas na generování (s)` (Time to generate, s) on the `Pravidla` (Rules) tab; it is 20 s by default. Each run starts from the months before it, drafts included: the rest and the days in a row at the boundary, and the running counts that fairness balances between people. So the starting counts on a card of the `Tým` (Team) tab are the counts before the first planned month. A month that was generated already is not redone when an earlier one changes: generate it again. On a public holiday, a pin on an R12 or N12 (`Připnout`, Pin, or a shift entered by hand) means a claimed shift. It is extra, and counts toward neither the minimum of weekend shifts nor the maximum of 12-hour shifts; the 12h figure shows it as `3+1`. That holds for a pin made only to keep a generated holiday shift on the next run, too. When the quarter is done, save the file (see [The data](#the-data)).

The design is in [`docs/superpowers/specs/2026-11-04-shift-scheduler-design.md`](docs/superpowers/specs/2026-11-04-shift-scheduler-design.md) and the plan for the first phase in [`docs/superpowers/plans/2026-11-04-shift-scheduler-phase-1.md`](docs/superpowers/plans/2026-11-04-shift-scheduler-phase-1.md). Phase 1.1, which brought the quarterly planning and the rules that go with it, has its design in [`docs/superpowers/specs/2026-11-07-shift-scheduler-phase-1-1-design.md`](docs/superpowers/specs/2026-11-07-shift-scheduler-phase-1-1-design.md) and its plan in [`docs/superpowers/plans/2026-11-08-shift-scheduler-phase-1-1.md`](docs/superpowers/plans/2026-11-08-shift-scheduler-phase-1-1.md).

## Develop

You need Node.js `^22.22.2 || ^24.15.0 || >=26`: 22.22.2 or newer on the 22 line, 24.15.0 or newer on the 24 line, or 26 and later. That is what jsdom, which runs the unit tests, asks for; Vite and Vitest accept less.

| Command | What it does |
|---|---|
| `npm ci` | Installs the exact dependencies of `package-lock.json`. |
| `npm run dev` | Starts the dev server. The Content-Security-Policy is added by the build only, so the dev server does not enforce it. |
| `npm run typecheck` | Type-checks the code, the tests and the configs. |
| `npm test` | Runs the unit tests (Vitest). |
| `npm run build` | Type-checks, then writes the whole page to `dist/index.html`. |
| `npm run test:e2e` | Builds, then runs the end-to-end tests (Playwright) against `dist/index.html` opened from disk. |

The end-to-end tests run in headless Chromium only, in the Europe/Prague time zone as the unit tests do. Install it once with `npx playwright install chromium`. If the browser that Playwright downloads cannot run on your system, set `PLAYWRIGHT_CHROMIUM` to a Chromium or Chrome that you have installed.

The end-to-end specs are in `tests/e2e`:

- `smoke.spec.ts`: the built file is a single file and opens from disk without any request.
- `csp.spec.ts`: the built page carries the Content-Security-Policy, and the browser enforces it. A `fetch` from the page is blocked and nothing leaves, and so are an image, a style sheet, a script and a frame from the network, and a `fetch` from a worker started from a blob, as the generator's is.
- `grid-colours.spec.ts`: in a new plan, the gaps in the coverage row are red on the grey weekend columns too, and the hours below FPD are red. Only a browser tells which of two style rules wins, so jsdom cannot do this.
- `plan-january.spec.ts`: starts a new plan and plans January 2027 with the real generator, in its worker, from the built file. Every day must be covered, `Kontrola` (Checks) must report no broken must, no request may leave, and no policy violation may show on the page (the spec sees only the page's own violations: one inside the generator's worker is blocked all the same, but not reported to it). It takes a few seconds, since the run has a time budget of 5 s.
- `plan-quarter.spec.ts`: plans January, February and March 2027 in turn, as `plan-january.spec.ts` plans January, with 5 s for each run. Each month starts from the drafts of the months before it, and each must end with every day covered and no broken must; a failure names the musts that `Kontrola` finds broken. It takes about 17 s.
- `doctor-form.spec.ts`: the form of a doctor's note (`Lékař…`, Doctor…) with a real keyboard and mouse: Tab and Shift+Tab through the parts of a time box, a click on the cell of the open form, Enter, and the form staying in the window. jsdom has no parts in a time box and does not show what a browser does with a press of the mouse, so only a browser tells.
- `limit-box.spec.ts`: an `e` typed into `Max. nočních za měsíc` (Max. nights per month) does not erase the limit: a 2 stays, and an empty box stays empty. (It is an `e` because Chromium lets only `e`, `E`, `+`, `-` and `.` into a number box.) `Kontrola` shows the limit at work, in its line about nights over it. A browser reports a box that holds a letter as empty, which jsdom does not.
- `date-box.spec.ts`: `V týmu do` (In the team until) on a card of `Tým` (Team) keeps its date when a part of it is deleted, as when the year is deleted to type it again, and shows the date whole again when the box is left; a date emptied part by part is cleared when the box is left. A browser gives an empty value for a date typed in part, and sends no change when the last part is cleared. jsdom shows neither.
- `team-arrows.spec.ts`: the ↑ and ↓ of a card on `Tým`. The arrow that moved the card keeps the focus, at the top and the bottom too, where it can no longer move the card and a press of it does nothing. A disabled button there would lose the focus to the page itself, which only a browser shows.
- `stop.spec.ts`: `Zastavit` (Stop) ends a run of 60 s within seconds, through the real worker of the built file, and the month found so far is in the grid.
- `dark-mode.spec.ts`: `Vzhled` (Look). The page follows the light or dark of the system, and `Světlý` (Light) or `Tmavý` (Dark) overrides it. A choice is kept for the next visit and is on the page before its first paint, and a browser that refuses to keep it still switches. With the system set to dark, the spec walks every screen: a month with every code, a pin, a doctor's note, the faded tail and greyed days, then the menu of a cell, the doctor's form, the note after a copy, the paste dialog, `Kontrola`, `Tým`, `Pravidla` and the question before another file. It measures each text against what is really behind it: 4.5:1 as WCAG AA asks, 3:1 for large text and for the faded days. What the browser draws by itself, such as the `--:--` of an empty time box, has no style to read and is not measured.
- `contrast-maths.spec.ts`: the maths of `contrast.ts`, with no browser: the colours it reads, the ones it refuses, and the contrast ratios of WCAG.

`tests/e2e/support.ts` and `tests/e2e/contrast.ts` are no specs. `support.ts` holds what the specs share: the address of the built file, the pattern that tells a policy violation in the console, the month names of the heading, a record of the requests and the policy violations of a page, and the steps to a screen, to a month and to a time to generate. `contrast.ts` measures the contrast of the texts on the page for `dark-mode.spec.ts`: the page hands over the colours that the browser computed, and they are read and measured outside it. A colour that it cannot read, such as one written in `oklch()`, stops the measure instead of passing unseen.

## Deliver a build

1. Run `npm ci` and `npm run build`.
2. Send `dist/index.html`. That one file is the whole tool.
3. The user opens it from disk in current Edge or Chrome. Saving to the file, with auto-save, works there.
4. Firefox works too, but cannot write to a file by itself: `Uložit` (Save) and `Uložit jako…` (Save as…) download a copy each time.

GitHub builds it too: `.github/workflows/build.yml` runs the typecheck, the unit tests and the browser tests on every push, and keeps the built file as a download of the run. A version tag such as `v1.1.1` also publishes a GitHub Release with the file attached as `planovani-smen-1.1.1.html`, with notes in Czech on how to open it. On GitHub's slower machines each unit test gets 60 s and a browser spec one retry; the trace of a first try that failed is kept as a download of the run, also when the retry passed. A `test.only` left in a spec fails the run there.

Before you hand a build out, go through [Manual checks before handing out a build](#manual-checks-before-handing-out-a-build).

## The data

**The save file is the real data.** It is one JSON file that holds everything: the team with its names, preferences and limits per person, the settings, the requests, the doctor's notes, the months and the starting counts. The default name is `plan-smen.json`. Keep it with your other work files, in a folder that is backed up. Files saved by Phase 1 (version 1) still open, and a save writes version 2, which a Phase 1 build refuses (`Soubor je z novější verze aplikace.`, The file is from a newer version of the app).

**The plan is never kept in the browser.** The page always opens at its start screen: `Otevřít soubor` (Open file) or `Začít nový` (Start new). Phase 1.1 and older kept a copy of the plan in the browser and opened it by themselves; this version neither reads nor writes that copy, and leaves alone what an older version left there. The one thing the browser keeps is the choice of `Vzhled` (see below).

- In Edge and Chrome, once you have opened a file or saved to one, every change is written to it by itself, about a second after the change. The bar at the top says so: `Ukládá se automaticky do …` (Saving automatically to …).
- The bar has three buttons:
  - `Uložit` (Save) writes the plan into the file in use at once. A new plan, which has no file yet, asks for a name first.
  - `Uložit jako…` (Save as…) asks for a name, writes the plan there, and from then on saves into the new file. The file before stays as it was at that moment. That is how to keep a backup: save as a new name, and the old file is the backup; or save the backup as a new name, then open the main file again with `Otevřít soubor`.
  - `Otevřít soubor` (Open file) replaces the page's plan with the file's, and saves into that file from then on. Changes on the page that are not in a file are lost, so the page asks first (`Neuložené změny`, Unsaved changes).
- The browser asks you to confirm before the page is closed or reloaded while it holds changes that are not in a file. Changes that are not in a file are gone once the page is closed: the next start opens the file.
- In Firefox, `Uložit` and `Uložit jako…` download the file, and `Otevřít soubor` opens it through a file chooser. The bar says `Změny nejsou uložené do souboru` (Changes are not saved to the file) until you save.

**The look: `Vzhled`.** The page is light or dark as the system is set (`Podle systému`, By the system), unless `Světlý` (Light) or `Tmavý` (Dark) is chosen in `Vzhled`, at the top right of the page and under the buttons of the start screen. The browser keeps the choice under `shift-scheduler/theme` for the next visit, and a small script in `index.html` puts it on the page before the first paint, so a dark page never flashes light. Another copy of the page that is open at the same time takes the choice at once. A browser that blocks the data of sites forgets the choice when the page closes. The colours come from the palettes at the top of `src/ui/styles.css`. The light one is the page as it always was, with the codes in the colours of the team lead's Excel. The dark one gives each code a darker shade of the same hue, with light text. No other rule names a colour, and `src/ui/styles.test.ts` fails if one does, since such a colour would stay the same in both themes.

**No team data is in this repository.** Names, preferences and requests exist only in the user's save file. Tests and examples use a made-up team of eight people, A to H, in `src/test/team.ts`, and the placeholder people of a new plan, `Operátor 1` to `Operátor 8`. Never commit a save file, a screenshot of a real plan or a real name. `.gitignore` helps: it ignores every JSON file, whatever its name and wherever it is, except `package.json`, `package-lock.json` and `tsconfig.json`, so a new JSON file of the project needs an exception line there.

## Manual checks before handing out a build

The automated tests cannot cover other browsers, the operating system's dialogs or a Czech browser locale. Check the following by hand, with the freshly built `dist/index.html` opened from disk (not from the dev server).

**Firefox**

- The page opens from disk.
- Generating works in its blob worker: `Vygenerovat` (Generate) runs and ends with `Hotovo` (Done).
- Opening and saving work through the download fallback: `Uložit` and `Uložit jako…` download `plan-smen.json`, and `Otevřít soubor` loads it again.
- Cancelling the file picker of `Otevřít soubor` changes nothing. This relies on the file input's `cancel` event.
- Copying a row works: the `📋` button in a person's name cell, then paste into Excel.

**Edge and Chrome, in a normal (headed) window**

- Copying a row works through the Clipboard API.
- Saving to a file and auto-save work: `Uložit` writes the file you picked, and later changes reach it by themselves.
- `Uložit jako…` asks for a name even with a file in use, writes the new file, and later changes reach the new file only: the old one keeps what it had.
- After a reload, the page shows its start screen, not the plan.
- That includes `requestPermission` after a slow file pick. Open a file and take more than 5 s in the picker, so that the click is no longer fresh when the page asks for write access. Check that the page can still write to the file, or says plainly that it cannot.
- A file that refuses write access, or cannot be written to, is given up: move or delete the file you are saving to, or refuse the question about write access, and press `Uložit` (Save). The page opens the save picker in its place, with the name of that file suggested, and if you cancel it, the next press opens the picker at once. Answering the question very slowly may make the browser refuse the picker: the message `Soubor se nepodařilo uložit.` (The file could not be saved.) shows, and the next press works.

**Doctor's form with a real keyboard, Edge and Firefox**

- On a cell, choose `Lékař…` (Doctor…), type `0800`, Tab, `1200`, Enter. The cell shows `L` and its tooltip `lékař 8:00–12:00` (doctor 8:00–12:00).
- In Firefox, Shift+Tab inside the form keeps it open.

**Czech decimal comma**

- In Czech Edge, Chrome and Firefox, type `10,5` into `Odpočinek mezi směnami (h)` (Rest between shifts, h) on the `Pravidla` (Rules) tab.
- `Kontrola` should then use 10,5 h. For example, an `O` followed by an `R2` on the next day leaves 10 h of rest, so its line must end `(min. 10,5 h)`.
- Likewise `35,5` in `Týdenní odpočinek (h)` (Weekly rest, h) is taken as 35.5: the box still shows 35,5 once it is left.

**A typo in a limit box, Firefox and Edge**

- On the `Tým` (Team) tab, in `Max. nočních za měsíc` (Max. nights per month) holding 2, type `e` and leave the box: the 2 stays. Type `e`, not another letter: Chromium and Edge let only `e`, `E`, `+`, `-` and `.` into a number box, so a letter such as `a` tests nothing. In an empty one it stays empty, that is, no limit. A limit of nights is a rule that the generator never breaks, so a limit that a typo erased would let it give nights without a word.

**Excel paste of a note**

- Copy a real Excel row that holds `L 8-12` and paste it with `Vložit z Excelu` (Paste from Excel). The preview counts it under `Rozpoznáno` (Recognised). Press `Použít` (Apply), and the cell gets the `L` marker. Excel may copy unusual spaces, and only a real Excel shows that.

**`Přidat člověka`** (Add person)

- It works from disk: on the `Tým` tab the button adds a new card at the end of the list. It needs `crypto.randomUUID`, which a page opened from `file://` may not have in every browser.

**Focus**

- The focus stays sensible after the ↑ and ↓ buttons (`Posunout nahoru`, `Posunout dolů`: Move up, Move down) on the `Tým` (Team) tab.
- The focus stays sensible after closing the dialogs: `Vložit z Excelu` (Paste from Excel), and the question `Neuložené změny` (Unsaved changes) that comes before another file is opened.
