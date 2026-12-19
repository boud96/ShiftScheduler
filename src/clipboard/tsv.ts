import { addDays, monthDays, tailDays } from '../domain/calendar';
import { withCode } from '../domain/cell';
import { codeFromName, nameOf } from '../domain/codes';
import { buildMonthGrid } from '../domain/context';
import { isDoctorNote } from '../domain/doctorNote';
import { clock } from '../domain/format';
import type {
  AppData,
  CodeName,
  DoctorNote,
  ISODate,
  MonthKey,
  PersonId,
  StoredCell,
} from '../domain/types';

/**
 * The minutes of a time, if it has them: two digits after a colon or a dot, as `8:30` and `8.30`
 * are both written in Czech.
 */
const MINUTES = String.raw`(?:[:.]([0-5]\d))?`;

/**
 * An `L`, the time the appointment starts, a hyphen or an en dash (U+2013), the time it ends. A
 * time is the hours (0 to 23, with or without a leading zero) and, if given, the minutes
 * (`MINUTES`). The end may also be 24, the end of the day, with no minutes or `:00`: the pattern
 * lets 24 take any minutes, and `parseDoctor` refuses what is past 24:00. Whitespace may follow
 * the L and surround the dash.
 */
const DOCTOR = new RegExp(
  String.raw`^L\s*([01]?\d|2[0-3])${MINUTES}\s*[-\u2013]\s*(2[0-4]|[01]?\d)${MINUTES}$`,
  'i',
);

/**
 * Reads a doctor's appointment as the team lead writes it in Excel, `L` with its time: `L 8-12`,
 * `L8-12`, `l 8:30 - 12:00`, `L 8.30-12` or `L 8–12`. The spaces around the cell are ignored, as
 * for a code. Anything else gives null, so that a cell which is no note is left out and not guessed
 * at: a bare `L` (which a paste reads as the code of a whole day at the doctor's, before it asks
 * here), one time only, an end that is not after the start (a note is a stretch of one
 * day), hours past 23 (24 is the end of the day, and allowed as the end only), minutes that are not
 * two digits from 00 to 59 (`8.5`, `8h30`), and text before the `L` or after the second time.
 */
export function parseDoctor(value: string): DoctorNote | null {
  const match = DOCTOR.exec(value.trim());
  if (match === null) return null;
  const note = {
    from: Number(match[1]) * 60 + Number(match[2] ?? 0),
    to: Number(match[3]) * 60 + Number(match[4] ?? 0),
  };
  return isDoctorNote(note) ? note : null;
}

/**
 * A doctor's note as the team lead writes it in Excel, which `parseDoctor` reads back: `L 8-12`,
 * `L 8:30-12`. The times are those of `clock` (a colon, not a dot) with the `:00` of a whole hour
 * left off, and the end of the day is 24.
 */
export function formatDoctor(note: DoctorNote): string {
  const time = (minutes: number): string => clock(minutes).replace(/:00$/, '');
  return `L ${time(note.from)}-${time(note.to)}`;
}

/**
 * One person's month as a row to paste into Excel: the code of each day, x, absences and a whole
 * day at the doctor's (`L`) included, or nothing on an empty day, separated by tabs. A shift is
 * just its name. A day with a doctor's note and no code gives the note instead (`L 8-12`, see
 * `formatDoctor`). A cell in Excel holds one thing and a code comes first, so that the sheet shows
 * the x and the absences; the note of a day that has a code stays in the app. No layer of a cell is
 * copied: a cell that holds only a note is a day without a code.
 */
export function personRowTsv(data: AppData, month: MonthKey, personId: PersonId): string {
  return monthDays(month, data.settings)
    .map(({ date }) => {
      const code = data.cells[date]?.[personId]?.code;
      if (code !== undefined) return code;
      const note = data.doctor[date]?.[personId];
      return note === undefined ? '' : formatDoctor(note);
    })
    .join('\t');
}

/** Whether a cell of `text` ends at index `i`: at the end of the text, a tab or a line break. */
function endsCell(text: string, i: number): boolean {
  const c = text[i];
  return i >= text.length || c === '\t' || c === '\n' || (c === '\r' && text[i + 1] === '\n');
}

/**
 * The cell of `text` that starts at index `from`, and the index where it ends. A cell quoted from
 * end to end loses its quotes, and its doubled quotes are single; any other cell, one whose quote
 * is never closed or is followed by more text included, is taken as it is.
 */
function readTsvCell(text: string, from: number): [value: string, end: number] {
  if (text[from] === '"') {
    let value = '';
    let i = from + 1;
    for (;;) {
      const quote = text.indexOf('"', i);
      if (quote < 0) break; // never closed
      if (text[quote + 1] === '"') {
        value += text.slice(i, quote + 1); // a doubled quote is one
        i = quote + 2;
        continue;
      }
      if (endsCell(text, quote + 1)) return [value + text.slice(i, quote), quote + 1];
      break; // more text after the quote: the cell is not quoted from end to end
    }
  }
  let end = from;
  while (!endsCell(text, end)) end++;
  return [text.slice(from, end), end];
}

/**
 * Splits text copied from Excel into rows of cells: rows are separated by `\n` or `\r\n`, cells by
 * a tab. One empty line at the very end is the newline after the last row, so it is not a row.
 * Empty cells and the spaces in a cell are kept.
 *
 * Excel puts a cell that holds a line break (Alt+Enter) in quotes, with each quote in it doubled.
 * Such a cell is one cell, without those quotes, and its line break ends no row. A cell that is not
 * quoted from end to end keeps its quotes as they are.
 */
export function parseTsv(text: string): string[][] {
  const rows: string[][] = [];
  let i = 0;
  while (i < text.length) {
    const cells: string[] = [];
    for (;;) {
      const [value, end] = readTsvCell(text, i);
      cells.push(value);
      i = end;
      if (text[i] !== '\t') break; // the end of the row
      i++;
    }
    i += text[i] === '\r' ? 2 : 1; // the line break, \r\n or \n, if any
    rows.push(cells);
  }
  return rows;
}

export interface PastePlan {
  /** The cells to store, row by row. */
  writes: Array<{ personId: PersonId; date: ISODate; code: CodeName }>;
  /**
   * The doctor's notes to store, row by row: the cells that read as `L` with a time. A note is
   * kept beside the code of its day, so such a cell is no entry of `writes`.
   */
  doctorWrites: Array<{ personId: PersonId; date: ISODate; note: DoctorNote }>;
  /**
   * The pasted values that were not used, row by row. `row` and `col` count from 0 in the text as
   * pasted (a names column included), and `value` is the cell as pasted.
   */
  ignored: Array<{ row: number; col: number; value: string }>;
  /**
   * True when the first column was left out as a names column, so that the dialog can say so. It
   * follows from the text alone, not from where the values land.
   */
  namesColumn: boolean;
}

/** What a pasted cell holds: nothing, a code, a doctor's note, or something that is neither. */
type Cell =
  | { kind: 'empty' }
  | { kind: 'code'; code: CodeName }
  | { kind: 'doctor'; note: DoctorNote }
  | { kind: 'other' };

/** Reads a pasted cell as a code or a doctor's note, trimming it as `codeFromName` does. */
function readCell(value: string): Cell {
  const code = codeFromName(value);
  if (code !== null) {
    const name = nameOf(code);
    return name === null ? { kind: 'empty' } : { kind: 'code', code: name };
  }
  const note = parseDoctor(value);
  return note === null ? { kind: 'other' } : { kind: 'doctor', note };
}

/** A value that starts like a doctor's note, an `L` and a digit, whether or not it is a note. */
const LOOKS_LIKE_NOTE = /^L\s*\d/i;

/** A plain number, such as a total: `0`, `12`, `7,5`. */
const NUMBER = /^\d+(?:[.,]\d+)?$/;

/**
 * The first column holds names, not days, when it has a value that is no number and none of its
 * values is a code, a doctor's note or a value that starts like one (`L 8`, a note whose end is
 * missing: a mistake in a day, and no name). A number tells nothing either way: a name is none,
 * and a day column holds one in the total row at the bottom of the sheet of requests, the only
 * value of a first day that nobody asked for. An empty first column is a day column: a copied row
 * whose first day is empty starts that way, and so does one whose first day is a note. The value
 * that starts like a note and is none is listed in `ignored`, as any value that is no use.
 */
function hasNamesColumn(rows: string[][]): boolean {
  const filled = rows
    .map((cells) => cells[0].trim())
    .filter((value) => value !== '' && !NUMBER.test(value))
    .map((value) => (LOOKS_LIKE_NOTE.test(value) ? 'day' : readCell(value).kind));
  return filled.length > 0 && filled.every((kind) => kind === 'other');
}

/**
 * Plans what pasting `text` (cells copied from Excel) does to `month`. The first row goes to
 * `start.personId` and the next rows to the next people of the month grid (`buildMonthGrid`: the
 * people in the team on at least one day of the month, in the order of `data.people`); the first
 * column goes to `start.date` and the next columns to the next dates. Only the last 7 days of the
 * previous month and the days of `month` take a value.
 *
 * Empty cells write nothing. A code goes to `writes` and a doctor's note (`L 8-12`, see
 * `parseDoctor`) to `doctorWrites`, both under the same rules: the same people and the same days. A
 * value that is neither, and a value that has no person (a row beyond the last person, or a start
 * person who is not in the month grid) or no valid date, is listed in `ignored`. A first column
 * holding at least one value that is no number, and only values that are not codes, are not notes
 * and do not start like a note (an `L` and a digit), is taken for names and left out, unlisted;
 * `namesColumn` says so (see `hasNamesColumn`). `data` is not changed.
 */
export function planPaste(
  data: AppData,
  month: MonthKey,
  start: { personId: PersonId; date: ISODate },
  text: string,
): PastePlan {
  const rows = parseTsv(text);
  const namesColumn = hasNamesColumn(rows);
  const skip = namesColumn ? 1 : 0;
  const valid = new Set(
    [...tailDays(month, data.settings), ...monthDays(month, data.settings)].map((day) => day.date),
  );
  const { personIds } = buildMonthGrid(data, month);
  const first = personIds.indexOf(start.personId);
  const plan: PastePlan = { writes: [], doctorWrites: [], ignored: [], namesColumn };

  rows.forEach((cells, row) => {
    const personId = first < 0 ? undefined : personIds[first + row];
    cells.forEach((value, col) => {
      if (col < skip) return; // the names
      const cell = readCell(value);
      if (cell.kind === 'empty') return; // empty: nothing to write, nothing to report
      const date = addDays(start.date, col - skip);
      if (personId === undefined || !valid.has(date) || cell.kind === 'other') {
        plan.ignored.push({ row, col, value });
      } else if (cell.kind === 'code') {
        plan.writes.push({ personId, date, code: cell.code });
      } else {
        plan.doctorWrites.push({ personId, date, note: cell.note });
      }
    });
  });
  return plan;
}

/**
 * What a record kept by day and person holds, with the entry of `personId` on `date` replaced by
 * `value`, or removed for undefined. A day left with nobody is removed too. The record is a copy
 * that may be changed; the days in it are shared, and stay as they are.
 */
function putEntry<T>(
  record: Record<ISODate, Record<PersonId, T>>,
  date: ISODate,
  personId: PersonId,
  value: T | undefined,
): void {
  const { [personId]: _was, ...rest } = record[date] ?? {};
  if (value !== undefined) record[date] = { ...rest, [personId]: value };
  else if (Object.keys(rest).length > 0) record[date] = rest;
  else delete record[date];
}

/**
 * Stores the cells and the doctor's notes of a plan in a copy of `data`. A code goes on its cell
 * through `withCode`, as a code picked in the grid does: the note of the cell stays, and so do a P
 * and HO that still fit the code, and a pasted `L` takes the default hours. A doctor's note goes
 * beside the cell of its day and leaves the cell as it is, and a cell that is stored leaves the
 * doctor's notes of its day, with one exception: a whole day at the doctor's and a part of a shift
 * are kept apart, as the form of Lékař keeps them. A pasted `L` removes the doctor's note of its
 * day, and a pasted note clears the code `L` of its day and leaves what else the cell holds. The
 * notes are stored after the codes. Only `writes` and `doctorWrites` are read, so a plan built by
 * hand needs no `ignored` or `namesColumn`, and one with no notes needs no `doctorWrites`. The
 * plan is taken as it is: `planPaste` makes notes only for people of `data` and only for stretches
 * of one day, as the save file asks.
 */
export function applyPaste(
  data: AppData,
  plan: Pick<PastePlan, 'writes'> & Partial<PastePlan>,
): AppData {
  const cells = { ...data.cells };
  const doctor = { ...data.doctor };
  for (const { personId, date, code } of plan.writes) {
    // A cell given a code is never left with nothing.
    const cell = withCode(cells[date]?.[personId], code, data.settings) as StoredCell;
    cells[date] = { ...cells[date], [personId]: cell };
    if (code === 'L') putEntry(doctor, date, personId, undefined);
  }
  for (const { personId, date, note } of plan.doctorWrites ?? []) {
    doctor[date] = { ...doctor[date], [personId]: note };
    const cell = cells[date]?.[personId];
    if (cell?.code === 'L') putEntry(cells, date, personId, withCode(cell, null, data.settings));
  }
  return { ...data, cells, doctor };
}
