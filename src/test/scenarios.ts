import { addDays } from '../domain/calendar';
import { codeFromName, nameOf } from '../domain/codes';
import { newAppData } from '../domain/defaults';
import type { AppData, CodeName, ISODate, MonthKey, PersonId } from '../domain/types';
import { syntheticTeam } from './team';

/** The months the generator is tested on. */
export type ScenarioName =
  | 'jan2027'
  | 'mar2027'
  | 'impossible'
  | 'monthEnd'
  | 'x-weekends';

export interface Scenario {
  data: AppData;
  month: MonthKey;
}

/** Stores `code` for person `id` on `date`. */
function put(data: AppData, date: ISODate, id: PersonId, code: CodeName, pinned = false): void {
  const day = (data.cells[date] ??= {});
  day[id] = pinned ? { code, pinned } : { code };
}

/** Stores `code` for person `id` on every date from `from` to `to`, both included. */
function putRange(
  data: AppData,
  from: ISODate,
  to: ISODate,
  id: PersonId,
  code: CodeName,
  pinned = false,
): void {
  for (let date = from; date <= to; date = addDays(date, 1)) put(data, date, id, code, pinned);
}

/** Stores a strip of codes separated by spaces, `-` for none, for person `id` from `from` on. */
function putStrip(data: AppData, from: ISODate, id: PersonId, strip: string): void {
  strip.split(' ').forEach((token, k) => {
    if (token === '-') return;
    const code = codeFromName(token);
    if (code === null) throw new Error(`Unknown code "${token}" in strip "${strip}"`);
    put(data, addDays(from, k), id, nameOf(code) as CodeName);
  });
}

/** A plan with the synthetic team and no cells. */
function plan(): AppData {
  const data = newAppData();
  data.people = syntheticTeam();
  return data;
}

/** What each person worked from 25 to 31 December 2026: the tail of January 2027. */
const JANUARY_TAIL: Record<PersonId, string> = {
  A: 'R12 R12 - R1 R1 R1 -',
  B: '- - - R2 R2 R2 R2',
  C: '- - - O O O O',
  D: 'N12 N12 - - N N N',
  E: '- - R12 O20 O20 O20 O20',
  F: '- - N12 - - - -',
  G: '- - - R2 R2 - -',
  H: '- - - N - R2 R1',
};

/**
 * January 2027 after the December above. A, G and H have asked for 1 to 3 January off; B is on
 * leave on the 1st and has asked for the 2nd and the 3rd off. So only C, D, E and F can work the
 * six 12-hour shifts of those days.
 */
function january(): AppData {
  const data = plan();
  for (const [id, strip] of Object.entries(JANUARY_TAIL)) putStrip(data, '2026-12-25', id, strip);
  for (const id of ['A', 'G', 'H']) putRange(data, '2027-01-01', '2027-01-03', id, 'x');
  put(data, '2027-01-01', 'B', 'DOV');
  putRange(data, '2027-01-02', '2027-01-03', 'B', 'x');
  return data;
}

/** The 12-hour days of January 2027: New Year's Day and the five weekends. */
const JANUARY_TWELVE_DAYS: readonly ISODate[] = [
  '2027-01-01',
  '2027-01-02',
  '2027-01-03',
  '2027-01-09',
  '2027-01-10',
  '2027-01-16',
  '2027-01-17',
  '2027-01-23',
  '2027-01-24',
  '2027-01-30',
  '2027-01-31',
];

/**
 * A month of the generator tests, with the synthetic team:
 *
 * - `jan2027`: January 2027 (a holiday and 5 weekends) after a December tail, with four people
 *   unavailable on 1 to 3 January;
 * - `mar2027`: March 2027, with Easter (Good Friday and Easter Monday), and no requests;
 * - `impossible`: February 2027, a plain month of 4 weekends, with everyone but H off on the
 *   weekend of 13 and 14 February, whose four 12-hour shifts H alone cannot cover;
 * - `monthEnd`: `jan2027`, with requests already stored for Mon 1 February 2027, the day after the
 *   month: C, E and F have asked for it off, and D is on leave. So none of the four, who are the
 *   people who work nights most willingly, can work the night of Sun 31 January.
 * - `x-weekends`: January 2027 with no tail, where D has asked for every 12-hour day off but
 *   Saturday 16 January, New Year's Day included. So D can have one weekend shift at most, short
 *   of the minimum of two.
 *
 * Each call returns fresh objects.
 */
export function scenario(name: ScenarioName): Scenario {
  switch (name) {
    case 'jan2027':
      return { data: january(), month: '2027-01' };
    case 'mar2027':
      return { data: plan(), month: '2027-03' };
    case 'impossible': {
      const data = plan();
      for (const id of ['A', 'B', 'C', 'D', 'E', 'F', 'G']) {
        putRange(data, '2027-02-13', '2027-02-14', id, 'x');
      }
      return { data, month: '2027-02' };
    }
    case 'monthEnd': {
      const data = january();
      for (const id of ['C', 'E', 'F']) put(data, '2027-02-01', id, 'x');
      put(data, '2027-02-01', 'D', 'DOV');
      return { data, month: '2027-01' };
    }
    case 'x-weekends': {
      const data = plan();
      for (const date of JANUARY_TWELVE_DAYS) if (date !== '2027-01-16') put(data, date, 'D', 'x');
      return { data, month: '2027-01' };
    }
  }
}
