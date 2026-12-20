# Shift scheduler

A single HTML page that a team lead fills in by hand to plan a team's shifts one month at a time. The page checks every change on the spot against the rules (every shift covered on every day, rest between shifts and a weekly rest, a limit on days in a row, a minimum of weekend shifts, monthly hours against the norm). A broken rule shows in red in `Kontrola` (Checks), and a rule that only warns shows in amber. The result is copied into Excel. The generator of earlier versions is hidden, not deleted: its code stays in the repository, and nothing in the page starts it.

The page runs in the browser, offline, from a file on disk. It needs no server, no account and no install, and it never makes a network request. The build adds a Content-Security-Policy that makes the browser refuse connections, so this is enforced and not only promised.

The page is in Czech. This README quotes its labels in Czech with an English gloss in parentheses. Code, comments and docs are in English.

A month is planned on its own page, and `▶` steps to the next. The rules for rest between shifts, for a night before a day off, for days in a row, for the days off before and after nights and for the weekly rest (M2, M4, M9, M10, M11, W4b and W4c) read the last days of the month before, which the grid shows faded at its start: before January, enter the last two weeks of December on the `Prosinec 2026` (December 2026) page, or at least its last 7 days, and the weekly rest also reads the week before those 7 days. An empty day there counts as free and nothing warns about it. When the plan is done, save the file (see [The data](#the-data)).

The design is in [`docs/superpowers/specs/2026-11-04-shift-scheduler-design.md`](docs/superpowers/specs/2026-11-04-shift-scheduler-design.md) and the plan for the first phase in [`docs/superpowers/plans/2026-11-04-shift-scheduler-phase-1.md`](docs/superpowers/plans/2026-11-04-shift-scheduler-phase-1.md). Phase 1.1, which brought the quarterly planning and the rules that go with it, has its design in [`docs/superpowers/specs/2026-11-07-shift-scheduler-phase-1-1-design.md`](docs/superpowers/specs/2026-11-07-shift-scheduler-phase-1-1-design.md) and its plan in [`docs/superpowers/plans/2026-11-08-shift-scheduler-phase-1-1.md`](docs/superpowers/plans/2026-11-08-shift-scheduler-phase-1-1.md). Phase 2, which turned the app into a sheet that is filled in by hand, has its design in [`docs/superpowers/specs/2026-12-19-shift-scheduler-phase-2-design.md`](docs/superpowers/specs/2026-12-19-shift-scheduler-phase-2-design.md), its plan in [`docs/superpowers/plans/2026-12-19-shift-scheduler-phase-2.md`](docs/superpowers/plans/2026-12-19-shift-scheduler-phase-2.md) and its decisions and open items in [`docs/superpowers/plans/2026-12-19-shift-scheduler-phase-2-notes.md`](docs/superpowers/plans/2026-12-19-shift-scheduler-phase-2-notes.md).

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
- `csp.spec.ts`: the built page carries the Content-Security-Policy, and the browser enforces it. A `fetch` from the page is blocked and nothing leaves, and so are an image, a style sheet, a script and a frame from the network, and a `fetch` from a worker started from a blob, as the hidden generator's would be.
- `grid-colours.spec.ts`: in a new plan, the gaps in the coverage row are red on the grey weekend columns too, and the hours below FPD are red. Only a browser tells which of two style rules wins, so jsdom cannot do this.
- `cell-menu.spec.ts`: the menu of a cell offers every code on a weekday and on a Saturday. NEM and OP have colours of their own, not the green of the absences. `Lékař…` (Doctor…) for a whole day makes the code `L` with its hours, and for a part of a shift a small `L`.
- `cell-layers.spec.ts`: P, home office and a note are set from the menu of a cell, shown (the corner markers, the title, the note's window on pointing and on Tab to the cell) and removed. The home-office form opens beside its cell. The note's window goes when the grid is scrolled from under it, and stays when a Tab scrolls the grid to the cell. In a short browser window, a long note on the last row opens its window above its cell.
- `grid-focus.spec.ts`: Tab and Shift+Tab along a whole row of the grid at 1280×720, with the counts unfolded and folded, beside a long name, and in another month. At each step the focused cell is wholly in sight between the names and the totals, which stick to the sides of the grid. A code, a note and a day's type picked with the mouse in a cell or a day half under the names or the totals leave the grid where it was. A code picked with the keyboard brings its cell back in sight after the grid was scrolled away from it. Only a browser scrolls a focused cell into view.
- `folding.spec.ts`: the folds of the counts, of `Kontrola` and of the preferences panel survive a reload, and the code of each count stands over its column and fits it.
- `preferences.spec.ts`: the table of `Preference směn` (Shift preferences) under the plan. Each rating is on the colour that its shift has in the plan, in the light theme and in the dark. Only a browser computes a colour from the style sheet.
- `day-type.spec.ts`: the header of a day switches the day's type, by mouse and by keyboard, and the calendar's type takes it back. The mark and the title tell a switched day, the menu's radios which type the day has, and the menu opens below the header.
- `decimal-comma.spec.ts`: in an English Chromium, `35,5` typed into `Týdenní odpočinek (h)` (Weekly rest, h) is stored as 35.5 h, and the checks of the month measure the weekly rest against it. A number box would drop the comma in an English browser, and jsdom has no browser language.
- `doctor-form.spec.ts`: the form of a doctor's note (`Lékař…`, Doctor…) with a real keyboard and mouse: Tab and Shift+Tab through the parts of a time box, a click on the cell of the open form, Enter, and the form staying in the window. jsdom has no parts in a time box and does not show what a browser does with a press of the mouse, so only a browser tells.
- `date-box.spec.ts`: `V týmu do` (In the team until) on a card of `Tým` (Team) keeps its date when a part of it is deleted, as when the year is deleted to type it again, and shows the date whole again when the box is left; a date emptied part by part is cleared when the box is left. A browser gives an empty value for a date typed in part, and sends no change when the last part is cleared. jsdom shows neither.
- `team-arrows.spec.ts`: the ↑ and ↓ of a card on `Tým`. The arrow that moved the card keeps the focus, at the top and the bottom too, where it can no longer move the card and a press of it does nothing. A disabled button there would lose the focus to the page itself, which only a browser shows.
- `dark-mode.spec.ts`: `Vzhled` (Look). The page follows the light or dark of the system, and `Světlý` (Light) or `Tmavý` (Dark) overrides it. A choice is kept for the next visit and is on the page before its first paint, and a browser that refuses to keep it still switches. With the system set to dark, the spec walks every screen: a month with every code, a cell with the markers of a P, home office, a note and a part of Lékař, a whole day of Lékař, the faded tail and greyed days, then the menu of a cell, the doctor's form, the note after a copy, the paste dialog, `Kontrola`, `Tým`, `Pravidla` and the question before another file. It measures each text against what is really behind it: 4.5:1 as WCAG AA asks, 3:1 for large text and for the faded days. What the browser draws by itself, such as the `--:--` of an empty time box, has no style to read and is not measured.
- `contrast-maths.spec.ts`: the maths of `contrast.ts`, with no browser: the colours it reads, the ones it refuses, and the contrast ratios of WCAG.

`tests/e2e/support.ts` and `tests/e2e/contrast.ts` are no specs. `support.ts` holds what the specs share: the address of the built file, the pattern that tells a policy violation in the console, the month names of the heading, a record of the requests and the policy violations of a page, and the steps to a screen and to a month. `contrast.ts` measures the contrast of the texts on the page for `dark-mode.spec.ts`: the page hands over the colours that the browser computed, and they are read and measured outside it. A colour that it cannot read, such as one written in `oklch()`, stops the measure instead of passing unseen.

## Deliver a build

1. Run `npm ci` and `npm run build`.
2. Send `dist/index.html`. That one file is the whole tool.
3. The user opens it from disk in current Edge or Chrome. Saving to the file, with auto-save, works there.
4. Firefox works too, but cannot write to a file by itself: `Uložit` (Save) and `Uložit jako…` (Save as…) download a copy each time.

GitHub builds it too: `.github/workflows/build.yml` runs the typecheck, the unit tests and the browser tests on every push, and keeps the built file as a download of the run. A version tag such as `v1.1.1` also publishes a GitHub Release with the file attached as `planovani-smen-1.1.1.html`, with notes in Czech on how to open it. On GitHub's slower machines each unit test gets 60 s and a browser spec one retry; the trace of a first try that failed is kept as a download of the run, also when the retry passed. A `test.only` left in a spec fails the run there.

Before you hand a build out, go through [Manual checks before handing out a build](#manual-checks-before-handing-out-a-build).

## The data

**The save file is the real data.** It is one JSON file that holds everything: the team with its names, ratings, leave allowances and dates in the team per person, the settings, the cells with their layers, the doctor's notes of a part of a shift and the months. The default name is `plan-smen.json`. Keep it with your other work files, in a folder that is backed up. A save writes version 3, which a Phase 1 or Phase 1.1 build refuses (`Soubor je z novější verze aplikace.`, The file is from a newer version of the app).

A cell of version 3 holds a code and layers on top of it: a P (overtime) with its times, home office (the whole shift, its first half or its second half) and a note of up to 200 characters. A whole day at the doctor's is the code `L`, with its own hours from 0,25 to 12 in steps of 0,25; the doctor's note of a part of a shift stays apart, in the `doctor` entry. The month's `status` is still saved, but no screen shows it.

Files of versions 1 and 2 still open, and a save writes them as version 3. As an older file opens, it loses what Phase 2 deleted: every pin; the settings of the deleted rules (`minRestHours`, `maxTwelvePerMonth`, `twelveTarget`, `fairnessWindowMonths`, `festiveDays`, `wishLevels`), so that the rest between shifts is the law's, whatever the file said; and, on each person, `nights`, `weekendStyle`, `afterWeekend`, `afterNights`, `maxTwelve`, `maxNights` and `startingCounts`. Each cell is read again as it opens: a layer that does not fit its code (a P or home office on an absence, a P that overlaps its shift) is dropped, and so is a key the app does not know. A file whose layer has the wrong shape (a P that is not in quarter hours, `hours` outside 0,25–12, a note that is empty or over 200 characters) is refused as damaged (`Soubor je poškozený.`, The file is damaged). Version 1 lacks the doctor's notes, which a save then writes as none.

**The plan is never kept in the browser.** The page always opens at its start screen: `Otevřít soubor` (Open file) or `Začít nový` (Start new). Phase 1.1 and older kept a copy of the plan in the browser and opened it by themselves; this version neither reads nor writes that copy, and leaves alone what an older version left there. The only things the browser keeps are the choice of `Vzhled` (see below) and which folds of the Month screen are closed: the counts, `Kontrola` and the preferences panel, under `shift-scheduler/counts`, `shift-scheduler/checks` and `shift-scheduler/preferences`. A browser that refuses storage still folds them for the visit.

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

- On a cell, choose `Lékař…` (Doctor…), then `Část směny` (Part of a shift), press Tab to reach the first time box, type `0800`, Tab, `1200`, Enter. The cell shows a small `L` and its tooltip `lékař 8:00–12:00` (doctor 8:00–12:00).
- In Firefox, Shift+Tab inside the form keeps it open.

**Czech decimal comma**

- In Edge, Chrome and Firefox, Czech and English, type `35,5` into `Týdenní odpočinek (h)` (Weekly rest, h) on the `Pravidla` (Rules) tab. It is taken as 35.5: the box shows 35,5 once it is left, and `35.5` turns into 35,5 too. The box is a text box with a decimal keyboard, so it reads a comma and a point in any browser language; `decimal-comma.spec.ts` checks an English Chromium.
- Likewise `7,5` in `Hodiny` (Hours) of `Lékař…` for a whole day: the cell shows `L` and its tooltip `lékař 7,5 h`. That box is the same kind of text box.

**Excel paste of a note**

- Copy a real Excel row that holds `L 8-12` and paste it with `Vložit z Excelu` (Paste from Excel). The preview counts it under `Rozpoznáno` (Recognised). Press `Použít` (Apply), and the cell gets the `L` marker. Excel may copy unusual spaces, and only a real Excel shows that.

**`Přidat člověka`** (Add person)

- It works from disk: on the `Tým` tab the button adds a new card at the end of the list. It needs `crypto.randomUUID`, which a page opened from `file://` may not have in every browser.

**Focus**

- The focus stays sensible after the ↑ and ↓ buttons (`Posunout nahoru`, `Posunout dolů`: Move up, Move down) on the `Tým` (Team) tab.
- The focus stays sensible after closing the dialogs: `Vložit z Excelu` (Paste from Excel), and the question `Neuložené změny` (Unsaved changes) that comes before another file is opened.
