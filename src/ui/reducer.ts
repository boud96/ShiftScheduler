import {
  NOTE_MAX,
  isDoctorHours,
  isHomeOffice,
  isOvertime,
  overtimeSide,
  shiftOf,
  withCode,
} from '../domain/cell';
import { applyRows, buildMonthGrid } from '../domain/context';
import { newPerson } from '../domain/defaults';
import { isDoctorNote } from '../domain/doctorNote';
import type {
  AppData,
  CodeName,
  DoctorNote,
  HomeOffice,
  ISODate,
  MonthKey,
  MonthMeta,
  Overtime,
  Person,
  PersonId,
  Settings,
  StoredCell,
} from '../domain/types';
import { applyPaste } from '../clipboard/tsv';
import type { PastePlan } from '../clipboard/tsv';

/**
 * Everything that changes the app data. The reducer is pure, so what is random or depends on the
 * time comes in the action: the id of a new person and the time a month was generated.
 */
export type Action =
  | { type: 'load'; data: AppData }
  /**
   * Gives the cell of a person on a day a code, or none for null (`Vymazat`), through
   * `withCode`: the note stays, and so do a P and HO that still fit the code. `hours` are those of
   * an L, kept on an L only; without them an L takes the default hours. Hours outside
   * `DOCTOR_HOURS` are ignored: the action does nothing.
   */
  | { type: 'setCode'; date: ISODate; personId: PersonId; code: CodeName | null; hours?: number }
  /**
   * Stores a P on the cell, or removes it for null. A P is stored only in quarter hours of one day,
   * on a cell with a shift that it does not overlap (`overtimeSide`); any other is ignored.
   */
  | { type: 'setOvertime'; date: ISODate; personId: PersonId; overtime: Overtime | null }
  /** Stores HO on the cell, or removes it for null. It is stored only on a cell with a shift. */
  | { type: 'setHomeOffice'; date: ISODate; personId: PersonId; homeOffice: HomeOffice | null }
  /**
   * Stores the note of the cell, trimmed, on any cell, an empty one included. A note that is null
   * or blank removes it; one of more than `NOTE_MAX` characters is ignored.
   */
  | { type: 'setNote'; date: ISODate; personId: PersonId; note: string | null }
  /**
   * Stores the doctor's note of a person on a day beside the day's cell, which it does not touch;
   * null deletes the note. A person who is not in the team, and a note that is not a time span of
   * one day, are ignored: the save file drops the note of the first, and a file holding the second
   * is refused.
   */
  | { type: 'setDoctor'; date: ISODate; personId: PersonId; note: DoctorNote | null }
  /** Stores a paste: the cells and the doctor's notes of the plan, in this one step. */
  | { type: 'applyPaste'; plan: PastePlan }
  | {
      type: 'applyGenerated';
      month: MonthKey;
      /** The month a run found, a row per person of `personIds`. */
      rows: Uint8Array[];
      /** The cells the run could not change, aligned with `rows`: `buildMonthGrid(...).fixed`. */
      fixed: Uint8Array[];
      seed: number;
      /** The people of the rows: `buildMonthGrid(...).personIds` when the run started. */
      personIds: PersonId[];
      /** When the run ended, as an ISO time. */
      generatedAt: string;
    }
  | { type: 'updatePerson'; person: Person }
  /** The new person is named after the size of the team. `id` is unique, e.g. a random UUID. */
  | { type: 'addPerson'; id: PersonId }
  | { type: 'removePerson'; personId: PersonId }
  | { type: 'movePerson'; personId: PersonId; delta: -1 | 1 }
  /** The entries of `patch` replace those of the settings as they are, nested ones whole. */
  | { type: 'updateSettings'; patch: Partial<Settings> };

/** A copy of the record without `key`. */
function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  const { [key]: _removed, ...rest } = record;
  return rest;
}

/** What is kept for each person on each day: the cells and the doctor's notes. */
type ByDay<T> = Record<ISODate, Record<PersonId, T>>;

/**
 * The record with `value` stored for the person on the date. Null removes it, and the day with it
 * when it was the last one there; the same record comes back when there was nothing to remove.
 */
function putByDay<T>(
  record: ByDay<T>,
  date: ISODate,
  personId: PersonId,
  value: T | null,
): ByDay<T> {
  const day = record[date];
  if (value === null) {
    if (day === undefined || !Object.hasOwn(day, personId)) return record;
    const rest = without(day, personId);
    const next = { ...record };
    if (Object.keys(rest).length > 0) next[date] = rest;
    else delete next[date];
    return next;
  }
  return { ...record, [date]: { ...day, [personId]: value } };
}

/** The record without the person, and without the days that held nobody else. */
function withoutPerson<T>(record: ByDay<T>, personId: PersonId): ByDay<T> {
  const rest: ByDay<T> = {};
  for (const [date, day] of Object.entries(record)) {
    if (!Object.hasOwn(day, personId)) rest[date] = day;
    else if (Object.keys(day).length > 1) rest[date] = without(day, personId);
  }
  return rest;
}

/** The data with the cell of the person on the date replaced; undefined removes it. */
function putCell(
  data: AppData,
  date: ISODate,
  personId: PersonId,
  cell: StoredCell | undefined,
): AppData {
  const cells = putByDay(data.cells, date, personId, cell ?? null);
  return cells === data.cells ? data : { ...data, cells };
}

/** The cell without one of its layers, or undefined when that leaves nothing. */
function withoutLayer(
  cell: StoredCell,
  layer: 'overtime' | 'homeOffice' | 'note',
): StoredCell | undefined {
  const rest = { ...cell };
  delete rest[layer];
  return Object.keys(rest).length > 0 ? rest : undefined;
}

function setCode(data: AppData, a: Extract<Action, { type: 'setCode' }>): AppData {
  if (a.hours !== undefined && !isDoctorHours(a.hours)) return data;
  const cell = data.cells[a.date]?.[a.personId];
  return putCell(data, a.date, a.personId, withCode(cell, a.code, data.settings, a.hours));
}

function setOvertime(data: AppData, a: Extract<Action, { type: 'setOvertime' }>): AppData {
  const cell = data.cells[a.date]?.[a.personId];
  if (cell === undefined) return data;
  if (a.overtime === null) {
    return cell.overtime === undefined
      ? data
      : putCell(data, a.date, a.personId, withoutLayer(cell, 'overtime'));
  }
  const shift = shiftOf(cell.code, data.settings);
  if (shift === null || !isOvertime(a.overtime) || overtimeSide(shift, a.overtime) === null) {
    return data;
  }
  const overtime = { from: a.overtime.from, to: a.overtime.to };
  return putCell(data, a.date, a.personId, { ...cell, overtime });
}

function setHomeOffice(data: AppData, a: Extract<Action, { type: 'setHomeOffice' }>): AppData {
  const cell = data.cells[a.date]?.[a.personId];
  if (cell === undefined) return data;
  if (a.homeOffice === null) {
    return cell.homeOffice === undefined
      ? data
      : putCell(data, a.date, a.personId, withoutLayer(cell, 'homeOffice'));
  }
  if (shiftOf(cell.code, data.settings) === null || !isHomeOffice(a.homeOffice)) return data;
  return putCell(data, a.date, a.personId, { ...cell, homeOffice: a.homeOffice });
}

function setNote(data: AppData, a: Extract<Action, { type: 'setNote' }>): AppData {
  const cell = data.cells[a.date]?.[a.personId];
  const note = a.note?.trim() ?? '';
  if (note.length > NOTE_MAX) return data;
  if (note === '') {
    return cell?.note === undefined
      ? data
      : putCell(data, a.date, a.personId, withoutLayer(cell, 'note'));
  }
  return putCell(data, a.date, a.personId, { ...cell, note });
}

function setDoctor(
  data: AppData,
  date: ISODate,
  personId: PersonId,
  note: DoctorNote | null,
): AppData {
  // A note for someone who is not in the team is dropped by `parseSaveFile`, and one that is no
  // time span makes it refuse the file, so neither is stored.
  if (note !== null && !(isDoctorNote(note) && data.people.some((p) => p.id === personId))) {
    return data;
  }
  const doctor = putByDay(data.doctor, date, personId, note);
  return doctor === data.doctor ? data : { ...data, doctor };
}

/**
 * Stores a month found by a run that started some time ago. The rows and the fixed cells of the run
 * are matched to people by id against the grid as it is now, so a person added, removed or moved
 * since is handled. A cell is written only if it was free when the run started and is free now:
 * an edit made during the run is kept, and so is a cell that the run could not change, such as an
 * x or an absence that the team lead has cleared since. The run's rows still hold such a cell as
 * it was.
 */
function applyGenerated(data: AppData, a: Extract<Action, { type: 'applyGenerated' }>): AppData {
  const grid = buildMonthGrid(data, a.month);
  const run = new Map(a.personIds.map((id, i) => [id, { row: a.rows[i], fixed: a.fixed[i] }]));
  const rows: Uint8Array[] = [];
  const fixed: Uint8Array[] = [];
  grid.personIds.forEach((id, p) => {
    const found = run.get(id);
    if (found === undefined) {
      // A person who was not in the run: nothing to write for them.
      rows.push(grid.rows[p]);
      fixed.push(new Uint8Array(grid.ctx.days.length).fill(1));
    } else {
      rows.push(found.row);
      fixed.push(grid.fixed[p].map((now, i) => now | found.fixed[i]));
    }
  });
  const applied = applyRows(data, a.month, rows, fixed);
  const meta: MonthMeta = {
    ...applied.months[a.month],
    status: 'draft',
    seed: a.seed,
    generatedAt: a.generatedAt,
  };
  return { ...applied, months: { ...applied.months, [a.month]: meta } };
}

/** The month without the hours adjustment of the person. */
function dropAdjustment(meta: MonthMeta, personId: PersonId): MonthMeta {
  if (meta.hoursAdjust?.[personId] === undefined) return meta;
  return { ...meta, hoursAdjust: without(meta.hoursAdjust, personId) };
}

/**
 * The team without the person, and without what is kept for them: their cells, their doctor's
 * notes and their hours adjustments. A note must not outlive its person: `data.doctor` holds notes
 * of people in the team only, and `parseSaveFile` drops the others.
 */
function removePerson(data: AppData, personId: PersonId): AppData {
  if (!data.people.some((p) => p.id === personId)) return data;
  const months = Object.fromEntries(
    Object.entries(data.months).map(([month, meta]) => [month, dropAdjustment(meta, personId)]),
  );
  return {
    ...data,
    people: data.people.filter((p) => p.id !== personId),
    cells: withoutPerson(data.cells, personId),
    doctor: withoutPerson(data.doctor, personId),
    months,
  };
}

function movePerson(data: AppData, personId: PersonId, delta: -1 | 1): AppData {
  const from = data.people.findIndex((p) => p.id === personId);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= data.people.length) return data;
  const people = [...data.people];
  [people[from], people[to]] = [people[to], people[from]];
  return { ...data, people };
}

/**
 * The data after the action. The input is not modified. An action that has nothing to do (a person
 * who is not there) gives the same data back, so that a caller can tell by identity.
 */
export function reduce(data: AppData, a: Action): AppData {
  switch (a.type) {
    case 'load':
      return a.data;
    case 'setCode':
      return setCode(data, a);
    case 'setOvertime':
      return setOvertime(data, a);
    case 'setHomeOffice':
      return setHomeOffice(data, a);
    case 'setNote':
      return setNote(data, a);
    case 'setDoctor':
      return setDoctor(data, a.date, a.personId, a.note);
    case 'applyPaste':
      return applyPaste(data, a.plan);
    case 'applyGenerated':
      return applyGenerated(data, a);
    case 'updatePerson':
      if (!data.people.some((p) => p.id === a.person.id)) return data;
      return { ...data, people: data.people.map((p) => (p.id === a.person.id ? a.person : p)) };
    case 'addPerson':
      if (data.people.some((p) => p.id === a.id)) return data;
      return {
        ...data,
        people: [...data.people, newPerson(a.id, `Operátor ${data.people.length + 1}`)],
      };
    case 'removePerson':
      return removePerson(data, a.personId);
    case 'movePerson':
      return movePerson(data, a.personId, a.delta);
    case 'updateSettings':
      return { ...data, settings: { ...data.settings, ...a.patch } };
  }
}
