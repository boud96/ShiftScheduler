import { defineConfig } from '@playwright/test';

// Set PLAYWRIGHT_CHROMIUM to a locally installed Chromium or Chrome when the browser
// downloaded by `npx playwright install chromium` cannot run on this OS.
const executablePath = process.env.PLAYWRIGHT_CHROMIUM;

export default defineConfig({
  testDir: 'tests/e2e',
  // A `test.only` left in a spec would make CI run that test alone, and pass: CI refuses it.
  forbidOnly: !!process.env.CI,
  // GitHub's runners are slower than a desktop, and the generator's runs have a time budget, so a
  // spec gets one more try there. Locally a failure fails at once.
  retries: process.env.CI ? 1 : 0,
  // On CI, a failure and a spec that passed only on its second try are marked in the run's summary.
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    browserName: 'chromium',
    // The team's time zone, as in the unit tests, whatever the machine's: GitHub's runners are in
    // UTC, and the clock changes in a planned month only in a zone that has them.
    timezoneId: 'Europe/Prague',
    // On CI a first try that fails keeps its trace, even when the second try passes: the run
    // keeps it as a download (build.yml). Locally a failure fails at once, with no trace.
    trace: process.env.CI ? 'retain-on-first-failure' : 'off',
    launchOptions: executablePath ? { executablePath } : {},
  },
});
