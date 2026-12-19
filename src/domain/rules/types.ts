/**
 * M1 coverage, M2 rest between shifts, M4 night before a request or absence, M6 FPD, M9 days in a
 * row, M10 days off after a long run, M11 weekly rest, M12 weekend minimum, W1 overtime, W4b a day
 * off before nights, W4c two days off after them. An id says which rule, not its level: W4c is red
 * and M10 a warning. The ids of the rules that Phase 2 deleted (M3, M5, M7, M8, M13, W2 and the
 * like) are not reused.
 */
export type RuleId =
  | 'M1'
  | 'M2'
  | 'M4'
  | 'M6'
  | 'M9'
  | 'M10'
  | 'M11'
  | 'M12'
  | 'W1'
  | 'W4b'
  | 'W4c';

/** One broken rule, red or a warning, with the text the team lead reads. */
export interface Finding {
  rule: RuleId;
  /** The level: `must` is red, `warning` amber. */
  severity: 'must' | 'warning';
  /** The index in `ctx.people`, or null for a finding about a day or the whole team. */
  person: number | null;
  /** The cells involved, as indices in `ctx.days` (a tail day may be among them). */
  days: number[];
  message: string;
  /** What the finding adds to the score. */
  penalty: number;
}

/** Receives each finding as it is found. Evaluating with no sink builds no findings and no text. */
export type Sink = (f: Finding) => void;

/** What the rules know about one person's month. Counts cover the days of the month only. */
export interface PersonStats {
  /** Hours credited: shifts at their hours, absences at `absenceHours`, a request nothing. */
  hours: number;
  /** R12 and N12, claimed holiday shifts included. */
  twelve: number;
  /**
   * R12 and N12 that are claimed holiday shifts (`EnginePerson.claimed`), which the totals show
   * apart. No rule reads it.
   */
  claimedTwelve: number;
  /** N and N12. */
  nights: number;
  /**
   * The shifts, of any code, on the Saturdays and Sundays of the month: the days with
   * `weekday >= 5`, whatever their type. The weekend minimum (M12) reads it.
   */
  weekend: number;
  /** R1, R2, O20, O, N. */
  perShift: [number, number, number, number, number];
  /** Units of the musts of this person: each HARD unit, plus one for being below FPD. */
  mustUnits: number;
}

/** What the rules know about one day of the month. */
export interface DayStats {
  /** Units of M1: each missing and each extra person. */
  mustUnits: number;
}
