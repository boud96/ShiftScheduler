import { TAIL_DAYS, addDays, addMonths } from '../domain/calendar';
import { codeFromName, nameOf } from '../domain/codes';
import type { CodeInt } from '../domain/codes';
import { REST_LOOK_BACK_DAYS, buildMonthGrid } from '../domain/context';
import type { MonthContext } from '../domain/context';
import { newAppData, newPerson } from '../domain/defaults';
import { evaluateMonth } from '../domain/rules/evaluate';
import type { MonthEval } from '../domain/rules/evaluate';
import { OVERTIME_PER_HOUR } from '../domain/rules/weights';
import type { Finding, RuleId } from '../domain/rules/types';
import type {
  CodeName,
  ISODate,
  MonthKey,
  Preferences,
  Settings,
  StoredCell,
} from '../domain/types';

/** What to change on a default person (see `newPerson`). */
export interface PersonPatch {
  prefs?: Partial<Preferences>;
  activeFrom?: ISODate | null;
  activeTo?: ISODate | null;
  /** The code stored for the person on day 1 of the month after the one asked for. */
  nextDay?: CodeName;
  /**
   * The codes stored for the person on the `REST_LOOK_BACK_DAYS` days before the tail, as a strip
   * read like those of `rowsOf`. They are no cells of the rows: the context reads the last shift
   * among them (`EnginePerson.restBefore`).
   */
  before?: string;
  /**
   * Cells stored for the person with their layers (a P, the hours of an L): the context reads
   * them, whatever the rows hold. The strips of `rowsOf` give the same codes, so a test that wants
   * the shifts in the rows names them there too.
   */
  cells?: Record<ISODate, StoredCell>;
}

/**
 * A month context for rule tests: `people` default people (or one per patch), on top of the
 * default settings with `settings` laid over them. Person i gets the id `p${i + 1}`.
 */
export function ctxFor(
  month: MonthKey,
  people: number | PersonPatch[],
  settings: Partial<Settings> = {},
): MonthContext {
  const patches: PersonPatch[] =
    typeof people === 'number' ? Array.from({ length: people }, () => ({})) : people;
  const data = newAppData();
  data.settings = { ...data.settings, ...settings };
  data.people = patches.map((patch, i) => {
    const person = newPerson(`p${i + 1}`, `Operátor ${i + 1}`);
    person.prefs = { ...person.prefs, ...patch.prefs };
    person.activeFrom = patch.activeFrom ?? null;
    person.activeTo = patch.activeTo ?? null;
    if (patch.nextDay !== undefined) {
      const after = `${addMonths(month, 1)}-01`;
      (data.cells[after] ??= {})[person.id] = { code: patch.nextDay };
    }
    for (const [date, cell] of Object.entries(patch.cells ?? {})) {
      (data.cells[date] ??= {})[person.id] = cell;
    }
    if (patch.before !== undefined) {
      const week = new Uint8Array(REST_LOOK_BACK_DAYS);
      fillRow(week, patch.before, 0, REST_LOOK_BACK_DAYS);
      const from = addDays(`${month}-01`, -TAIL_DAYS - REST_LOOK_BACK_DAYS);
      week.forEach((code, k) => {
        const name = nameOf(code as CodeInt);
        if (name !== null) (data.cells[addDays(from, k)] ??= {})[person.id] = { code: name };
      });
    }
    return person;
  });
  return buildMonthGrid(data, month).ctx;
}

/** Writes the codes of a strip into `row` from index `from`; the strip may hold `room` codes. */
function fillRow(row: Uint8Array, strip: string, from: number, room: number): void {
  const tokens = strip.replace(/\|/g, ' ').split(/\s+/).filter(Boolean);
  if (tokens.length > room) {
    throw new Error(`Strip "${strip}" has ${tokens.length} codes, but there is room for ${room}`);
  }
  tokens.forEach((token, k) => {
    if (token === '-') return;
    const code = codeFromName(token);
    if (code === null) throw new Error(`Unknown code "${token}" in strip "${strip}"`);
    row[from + k] = code;
  });
}

/**
 * Rows for a context from text strips, one strip per person: codes separated by spaces, `-` for an
 * empty cell, `|` ignored (use it to mark weeks). A `month` strip starts at day 1 of the month, a
 * `tail` strip at the first of the 7 days before it. Whatever a strip leaves out stays empty.
 */
export function rowsOf(ctx: MonthContext, month: string[], tail: string[] = []): Uint8Array[] {
  if (month.length > ctx.people.length || tail.length > ctx.people.length) {
    throw new Error(`More strips than the ${ctx.people.length} people in the context`);
  }
  return ctx.people.map((_, p) => {
    const row = new Uint8Array(ctx.days.length);
    fillRow(row, tail[p] ?? '', 0, ctx.first);
    fillRow(row, month[p] ?? '', ctx.first, ctx.days.length - ctx.first);
    return row;
  });
}

/**
 * The score of the musts alone: the sum of the penalties of the findings at the `must` level.
 * `ev.score` also holds the warnings (W1, W4b, M10, M12 and the M2 rests from 8 h up to 11 h), so
 * a test that compares the score with only the musts in mind compares this. The findings must have
 * been listed (see `run`).
 */
export function mustScore(ev: MonthEval): number {
  return ev.findings
    .filter((f) => f.severity === 'must')
    .reduce((sum, f) => sum + f.penalty, 0);
}

/** Evaluates a month with every finding listed. */
export function run(ctx: MonthContext, rows: Uint8Array[]): MonthEval {
  return evaluateMonth(ctx, rows, true);
}

/** The findings of one rule. */
export function rules(ev: MonthEval, id: RuleId): Finding[] {
  return ev.findings.filter((f) => f.rule === id);
}

/** The findings of one rule as a test compares them: level, penalty, days and text. */
export function brief(
  ev: MonthEval,
  id: RuleId,
): Array<Pick<Finding, 'severity' | 'penalty' | 'days' | 'message'>> {
  return rules(ev, id).map(({ severity, penalty, days, message }) => ({
    severity,
    penalty,
    days,
    message,
  }));
}

/**
 * How much of a rule there is in an evaluation. For W1: its penalties divided by
 * `OVERTIME_PER_HOUR`, the hours above FPD. For every other rule, whose penalty is a fixed tier and
 * no weight, it counts findings, not units: one M1 finding can stand for several missing people
 * (its penalty is GAP times the number missing), so a caller who wants people sums penalty / GAP.
 */
export function units(ev: MonthEval, id: RuleId): number {
  const found = rules(ev, id);
  if (id !== 'W1') return found.length;
  return found.reduce((sum, f) => sum + f.penalty, 0) / OVERTIME_PER_HOUR;
}
