import type { Level, Rating, WishId } from '../domain/types';

// The Czech wording of the UI. Each screen that needs labels adds its own here.

/** The months, January first: the name of month `YYYY-MM` is `MONTH_NAMES[MM - 1]`. */
export const MONTH_NAMES: readonly string[] = [
  'Leden',
  'Únor',
  'Březen',
  'Duben',
  'Květen',
  'Červen',
  'Červenec',
  'Srpen',
  'Září',
  'Říjen',
  'Listopad',
  'Prosinec',
];

/** The days of the week, Monday first like `DayInfo.weekday`. */
export const WEEKDAY_ABBREVIATIONS: readonly string[] = ['po', 'út', 'st', 'čt', 'pá', 'so', 'ne'];

export const APP_TITLE = 'Plánování směn';

export const TABS_LABEL = 'Sekce';

export const TAB_LABELS = {
  month: 'Měsíc',
  team: 'Tým',
  rules: 'Pravidla',
} as const;

/** What a tab panel shows until its screen is built. */
export const TAB_PANEL_SOON = 'Připravuje se…';

/** The switch of the page's look: the system's light or dark, or one of them chosen over it. */
export const THEME_SWITCH = {
  label: 'Vzhled',
  system: 'Podle systému',
  light: 'Světlý',
  dark: 'Tmavý',
};

export const START_SCREEN = {
  intro: 'Všechna data zůstávají jen na tomto počítači, nikam se neodesílají.',
  open: 'Otevřít soubor',
  create: 'Začít nový',
};

/**
 * What the page says when it cannot draw the plan. The ways out are the buttons of the start
 * screen, `START_SCREEN`.
 */
export const PLAN_ERROR = {
  title: 'Plán se nepodařilo zobrazit.',
  hint: 'Otevřete soubor s plánem, nebo začněte nový plán.',
};

export const SAVE_BAR = {
  /** Saves into the file in use; a plan with no file yet asks for one, as `saveAs` does. */
  save: 'Uložit',
  /** Asks for a file, saves into it and keeps saving there; the file before stays as it was. */
  saveAs: 'Uložit jako…',
  open: 'Otevřít soubor',
  unsaved: 'Změny nejsou uložené do souboru',
  /** The dialog that asks before another file is opened while changes are not in a file. */
  confirmTitle: 'Neuložené změny',
  confirmOpen: 'Změny, které nejsou uložené do souboru, se ztratí. Otevřít jiný soubor?',
  confirmYes: 'Otevřít jiný soubor',
  confirmNo: 'Zrušit',
  auto: (fileName: string | null): string =>
    `Ukládá se automaticky do ${fileName ?? 'souboru'}`,
  /** `time` is the local time as `H:MM`. */
  saved: (time: string): string => `Uloženo do souboru ${time}`,
};

export const FILE_ERRORS = {
  open: 'Soubor se nepodařilo otevřít.',
  save: 'Soubor se nepodařilo uložit.',
  dismiss: 'Zavřít',
};

/** The Team screen: the labels on the card of a person. */
export const TEAM_SCREEN = {
  add: 'Přidat člověka',
  name: 'Jméno',
  moveUp: 'Posunout nahoru',
  moveDown: 'Posunout dolů',
  remove: 'Odebrat',
  /** Asked before a person is removed. Their shifts, requests and doctor's visits go with them. */
  confirmRemove: (name: string): string =>
    `Odebrat ${name} z týmu? Smažou se i všechny směny, žádosti a návštěvy lékaře této osoby.`,
  activeFrom: 'V týmu od',
  activeTo: 'V týmu do',
  notes: 'Poznámka',
  /** The yearly days of each absence. */
  allowance: { DOV: 'Dovolená / rok', MD: 'MyDay / rok' },
};

/** The button that folds a part of a screen away, and opens it again. */
export const FOLD = { fold: 'Sbalit', unfold: 'Rozbalit' } as const;

/** The Month screen: the head, the grid, the menu of a cell and the list of checks. */
export const MONTH_SCREEN = {
  /** The tooltips of ◀ and ▶: the buttons themselves show the arrows only. */
  previous: 'Předchozí měsíc',
  next: 'Další měsíc',
  /** What the month is: `requests` while it holds nothing but requests, then a draft or closed. */
  /** `fpd` is the month's hours, formatted; the days are those of the month as a whole. */
  info: (fpd: string, workdays: number, twelveDays: number): string =>
    `FPD ${fpd} h · ${workdays} pracovních dní · ${twelveDays} dnů s 12h směnami`,
  coverage: 'Obsazeno',
  covered: '✓',
  /** The columns of the totals of a person. */
  totals: {
    hours: 'Hodiny / FPD',
    overtime: 'Přesčas',
    /** The label of the seven counts, one for each shift, that fold away. */
    counts: 'Počty směn',
  },
  menu: {
    clear: 'Vymazat',
    doctor: 'Lékař…',
    overtime: 'Přesčas…',
    homeOffice: 'Home office…',
    note: 'Poznámka…',
  },
  /**
   * The doctor (code L): the marker of a part of a shift in a cell, the titles, and the form that
   * the menu opens.
   */
  doctor: {
    marker: 'L',
    /** The accessible name of the marker (new text). */
    markerName: 'lékař',
    /** What the title of a cell appends for a note; `from` and `to` are times as `H:MM`. */
    title: (from: string, to: string): string => `lékař ${from}–${to}`,
    /** What the title of a cell appends for a whole day; `hours` is a number as `7,5`. */
    dayTitle: (hours: string): string => `lékař ${hours} h`,
    wholeDay: 'Celý den',
    partDay: 'Část směny',
    hours: 'Hodiny',
    /** Above the buttons, when the hours cannot be stored. */
    hoursRange: 'Zadejte hodiny od 0,25 do 12 po 0,25.',
    from: 'od',
    to: 'do',
    save: 'Uložit lékaře',
    remove: 'Odebrat lékaře',
    /** Above the buttons, when the times cannot be stored. */
    missing: 'Vyplňte čas od i čas do.',
    order: 'Čas od musí být dřív než čas do.',
  },
  /** P, overtime after or before a shift: its marker, title and form. */
  overtime: {
    marker: 'P',
    /** The accessible name of the marker (new text). */
    markerName: 'přesčas',
    /** What the title of a cell appends; `from` and `to` are times as `H:MM`. */
    title: (from: string, to: string): string => `přesčas ${from}–${to}`,
    from: 'od',
    to: 'do',
    save: 'Uložit přesčas',
    remove: 'Odebrat přesčas',
    /** Above the buttons, when a time is not on a quarter hour (new text). */
    quarters: 'Zadejte čas po 15 minutách.',
    overlap: 'Přesčas se nesmí krýt se směnou.',
  },
  /** HO, home office for the whole shift or half of it. */
  homeOffice: {
    marker: 'HO',
    /** The accessible name of the marker (new text). */
    markerName: 'home office',
    whole: 'Celá směna',
    first: '1. polovina',
    second: '2. polovina',
    remove: 'Odebrat home office',
    /** What the title of a cell appends (new text). */
    title: {
      whole: 'home office, celá směna',
      first: 'home office, 1. polovina',
      second: 'home office, 2. polovina',
    },
  },
  /** The menu of a day's header, which switches the day's type (new texts). */
  dayType: {
    weekday: 'Všední den',
    twelve: '12h den',
    calendar: 'Podle kalendáře',
    /** The mark of a day whose type is not the calendar's, its name, and its word in the title. */
    marker: '*',
    switched: 'typ dne změněn',
  },
  /** The note of a cell, and its red mark. */
  note: {
    marker: '!',
    /** The accessible name of the marker (new text). */
    markerName: 'poznámka',
    /** The label of the text box (new text). */
    label: 'Poznámka',
    save: 'Uložit poznámku',
    remove: 'Odebrat poznámku',
  },
  checks: 'Kontrola',
  preferences: 'Preference směn',
  summary: (musts: number, warnings: number): string =>
    `Musí: ${musts} · Upozornění: ${warnings}`,
  /** The dialog that takes cells pasted from Excel, and the button in the head that opens it. */
  paste: {
    open: 'Vložit z Excelu',
    title: 'Vložit z Excelu',
    /** `name` is the person of the first pasted row, `date` the first pasted day as `D. M.`. */
    start: (name: string, date: string): string => `Začátek: ${name}, ${date}`,
    area: 'Sem vložte buňky z Excelu (Ctrl+V)',
    /** `recognised` cells would be stored, `ignored` values would not. */
    summary: (recognised: number, ignored: number): string =>
      `Rozpoznáno: ${recognised} · Ignorováno: ${ignored}`,
    /** `row` and `column` count from 1, in the text as it was pasted. */
    ignoredValue: (value: string, row: number, column: number): string =>
      `${value} (řádek ${row}, sloupec ${column})`,
    namesColumn: 'První sloupec vypadá jako jména, vynechá se.',
    apply: 'Použít',
    cancel: 'Zrušit',
  },
  /** The button in the name cell that copies a row for Excel, and the note after the copy. */
  copyRow: {
    glyph: '📋',
    label: (name: string): string => `Kopírovat řádek ${name}`,
    copied: 'Zkopírováno – vložte do řádku směna v Excelu',
    failed: 'Kopírování se nepodařilo.',
  },
};

/** The Rules screen: its two sections, and the numbers of the first, in the order of the screen. */
export const RULES_SCREEN = {
  settings: 'Nastavení',
  wishes: 'Důležitost přání',
  weeklyRest: 'Týdenní odpočinek (h)',
  maxDaysInRow: 'Max. dní v kuse',
  minWeekendShifts: 'Min. víkendových směn za měsíc',
};

/**
 * What each wish is called on the Rules screen, in the order of the screen: it lists the wishes in
 * the order of these keys.
 */
export const WISH_LABELS: Record<WishId, string> = {
  W1: 'Co nejméně přesčasů',
  W4b: 'Před nočními volno',
};

/** An option of a select, and the value that it stands for. */
export interface Choice<T> {
  value: T;
  label: string;
}

// The options of the survey (spec 6.3), in its order. The wording is the survey's, so that the
// team lead can copy the answers over; the value is what the generator reads.

/** How much a shift is preferred, the most preferred first. No answer is `null`. */
export const RATING_CHOICES: readonly Choice<Rating | null>[] = [
  { value: null, label: '—' },
  { value: 5, label: 'nejvíce preferuji' },
  { value: 4, label: 'spíše preferuji' },
  { value: 3, label: 'neutrální' },
  { value: 2, label: 'spíše nepreferuji' },
  { value: 1, label: 'nejméně preferuji' },
];

/** How much a wish matters, from 0 (off) to 5 (the strongest); 3 is the usual. */
export const LEVEL_CHOICES: readonly Choice<Level>[] = [
  { value: 0, label: '0 – vypnuto' },
  { value: 1, label: '1' },
  { value: 2, label: '2' },
  { value: 3, label: '3 – běžně' },
  { value: 4, label: '4' },
  { value: 5, label: '5 – hodně' },
];
