import type { WishId } from '../types';

/**
 * M1 coverage, M2 rest between shifts, M4 night before a request or absence, M6 FPD, M9 days in a
 * row, M10 days off after a long run, M11 weekly rest, M12 weekend minimum. The ids of the rules
 * that Phase 2 deleted (M3, M5, M7, M8, M13) are not reused.
 */
export type MustId = 'M1' | 'M2' | 'M4' | 'M6' | 'M9' | 'M10' | 'M11' | 'M12';
export type RuleId = MustId | WishId;

/** One broken must or one unmet wish, with the text the team lead reads. */
export interface Finding {
  rule: RuleId;
  severity: 'must' | 'wish';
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
   * R12 and N12 that are claimed holiday shifts (`EnginePerson.claimed`). They are extra: they
   * count toward neither the minimum of weekend shifts nor the maximum of 12-hour shifts, so those
   * rules read `twelve - claimedTwelve`.
   */
  claimedTwelve: number;
  /** N and N12. */
  nights: number;
  /** R1, R2, O20, O, N. */
  perShift: [number, number, number, number, number];
  /**
   * Units of the musts of this person: each HARD unit, plus one for being below FPD and one for
   * being below the weekend minimum.
   */
  mustUnits: number;
}

/** What the rules know about one day of the month. */
export interface DayStats {
  /** Units of M1: each missing and each extra person. */
  mustUnits: number;
}
