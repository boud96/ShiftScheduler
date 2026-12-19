// src/storage/saveFile.test.ts
import { describe, it, expect } from 'vitest';
import { serialize, parseSaveFile, SaveFileError } from './saveFile';
import { newAppData, newPerson } from '../domain/defaults';
import type { AppData, Person } from '../domain/types';

describe('save file', () => {
  it('round-trips', () => {
    const d = newAppData();
    expect(parseSaveFile(serialize(d))).toEqual(d);
  });
  it.each([
    ['{', 'Tohle není soubor s plánem směn.'],
    ['{"app":"other"}', 'Tohle není soubor s plánem směn.'],
    ['{"app":"shift-scheduler","schemaVersion":4}', 'Soubor je z novější verze aplikace.'],
    ['{"app":"shift-scheduler","schemaVersion":3}', 'Soubor je poškozený.'],
    ['{"app":"shift-scheduler","schemaVersion":2}', 'Soubor je poškozený.'],
    ['{"app":"shift-scheduler","schemaVersion":1}', 'Soubor je poškozený.'],
  ])('rejects %s', (text, msg) => {
    expect(() => parseSaveFile(text)).toThrow(SaveFileError);
    expect(() => parseSaveFile(text)).toThrow(msg);
  });
  it('fills settings missing from older files', () => {
    const d = newAppData();
    const raw = JSON.parse(serialize(d));
    delete raw.settings.generatorTimeBudgetSec;
    expect(parseSaveFile(JSON.stringify(raw)).settings.generatorTimeBudgetSec).toBe(20);
  });
});

describe('what Phase 2 deleted', () => {
  /** A version 2 file with every setting and person entry of the deleted rules, and wishes W2, W7. */
  const olderFile = (): string => {
    const raw: Record<string, any> = JSON.parse(serialize(newAppData()));
    Object.assign(raw.settings, {
      minRestHours: 12,
      maxTwelvePerMonth: 3,
      twelveTarget: 2,
      fairnessWindowMonths: 6,
      festiveDays: ['12-24'],
      wishLevels: { W1: 3, W2: 4, W4b: 3, W7: 5 },
    });
    Object.assign(raw.people[0], {
      maxTwelve: 2,
      maxNights: 4,
      startingCounts: { twelve: 1, nights: 1, holidayTwelve: 1, festive: 1 },
      prefs: {
        ratings: { O: 5 },
        notes: 'n',
        nights: 'never',
        weekendStyle: 'single',
        afterWeekend: 'want',
        afterNights: ['R1'],
      },
    });
    return JSON.stringify(raw);
  };
  it('drops what Phase 2 deleted from the settings and the people, as an older file is read', () => {
    const data = parseSaveFile(olderFile());
    expect(data.people[0].prefs).toEqual({ ratings: { O: 5 }, notes: 'n' });
    expect(Object.keys(data.people[0]).sort()).toEqual(
      ['activeFrom', 'activeTo', 'allowance', 'id', 'name', 'prefs']);
    expect(data.settings.wishLevels).toEqual({ W1: 3, W4b: 3 });
    expect(serialize(data)).not.toMatch(
      /"(minRestHours|maxTwelvePerMonth|twelveTarget|fairnessWindowMonths|festiveDays|maxTwelve|maxNights|startingCounts|nights|weekendStyle|afterWeekend|afterNights|W2|W7)"/);
  });
});

describe('the pins of an older file', () => {
  /** A version 2 file with R12 pinned for p1, and a plain N for p2, on a day of January. */
  const pinnedFile = (version: number): string => {
    const raw: Record<string, any> = JSON.parse(serialize(newAppData()));
    raw.schemaVersion = version;
    raw.cells['2027-01-01'] = { p1: { code: 'R12', pinned: true }, p2: { code: 'N', pinned: false } };
    return JSON.stringify(raw);
  };
  it('drops a pin as a cell of an older file is read', () => {
    for (const version of [1, 2]) {
      const file = pinnedFile(version);
      expect(parseSaveFile(file).cells['2027-01-01'].p1).toEqual({ code: 'R12' });
      expect(parseSaveFile(file).cells['2027-01-01'].p2).toStrictEqual({ code: 'N' });
    }
  });
  it('writes no pin in the next save', () => {
    expect(serialize(parseSaveFile(pinnedFile(2)))).not.toContain('pinned');
  });
});

// Beyond the brief: what parseSaveFile checks (ruling R27), in the order it checks it.

const NOT_A_PLAN = 'Tohle není soubor s plánem směn.';
const TOO_NEW = 'Soubor je z novější verze aplikace.';
const CORRUPT = 'Soubor je poškozený.';

/** A plan with a little of everything: shifts, requests, absences, a closed and a draft month. */
function samplePlan(): AppData {
  const d = newAppData();
  d.cells['2027-01-04'] = {
    p1: { code: 'R1' },
    p2: { code: 'x' },
    p3: { code: 'N' },
  };
  d.cells['2027-02-28'] = { p1: { code: 'DOV' } };
  d.months['2027-01'] = { status: 'closed', seed: 7, generatedAt: '2027-01-02T10:00:00.000Z' };
  d.months['2027-02'] = { status: 'draft', hoursAdjust: { p1: -7.5 } };
  return d;
}

/**
 * The sample plan with what version 2 added: doctor's notes (one beside a shift, one on a day of
 * its own, the shortest and the longest possible).
 */
function planWithDoctor(): AppData {
  const d = samplePlan();
  d.doctor['2027-01-04'] = { p1: { from: 480, to: 720 }, p2: { from: 1439, to: 1440 } };
  d.doctor['2027-01-19'] = { p3: { from: 0, to: 1440 } };
  d.doctor['2027-02-10'] = { p1: { from: 0, to: 1 } };
  return d;
}

type Raw = Record<string, any>;
type Edit = (raw: Raw) => void;

/** A plan (the sample plan unless given) as file text, after `edit` has changed its parsed JSON. */
function fileWith(edit: Edit, plan: AppData = samplePlan()): string {
  const raw: Raw = JSON.parse(serialize(plan));
  edit(raw);
  return JSON.stringify(raw);
}

/** What parseSaveFile makes of a plan (the sample plan unless given) after `edit`. */
const parsedWith = (edit: Edit, plan?: AppData): AppData => parseSaveFile(fileWith(edit, plan));

/** The message of the SaveFileError that parsing the text throws. */
function messageOf(text: string): string {
  try {
    parseSaveFile(text);
  } catch (e) {
    expect(e).toBeInstanceOf(SaveFileError);
    return (e as SaveFileError).message;
  }
  return 'did not throw';
}

/** The message of the SaveFileError for a plan (the sample plan unless given) after `edit`. */
const errorWith = (edit: Edit, plan?: AppData): string => messageOf(fileWith(edit, plan));

describe('serialize', () => {
  it('writes pretty JSON with the app marker first, then the data', () => {
    const d = samplePlan();
    const text = serialize(d);
    expect(text.startsWith('{\n  "app": "shift-scheduler",\n  "schemaVersion": 3,\n')).toBe(true);
    expect(JSON.parse(text)).toEqual({ app: 'shift-scheduler', ...d });
  });
});

describe('SaveFileError', () => {
  it('is an Error that carries the message', () => {
    const e = new SaveFileError('Soubor je poškozený.');
    expect(e).toBeInstanceOf(Error);
    expect(e).toBeInstanceOf(SaveFileError);
    expect(e.name).toBe('SaveFileError');
    expect(e.message).toBe('Soubor je poškozený.');
  });
});

describe('parseSaveFile', () => {
  it('round-trips a plan with pins, requests, absences and months', () => {
    const d = samplePlan();
    expect(parseSaveFile(serialize(d))).toEqual(d);
  });

  it('drops the app marker and any unknown top-level key', () => {
    const parsed = parsedWith((raw) => { raw.futureThing = { a: 1 }; });
    expect(Object.keys(parsed).sort()).toEqual(
      ['cells', 'doctor', 'months', 'people', 'schemaVersion', 'settings']);
    expect(parsed).toEqual(samplePlan());
  });

  describe('is it a plan file at all?', () => {
    it.each([
      ['empty text', ''],
      ['broken JSON', '{"app":"shift-scheduler",'],
      ['a JSON array', '[]'],
      ['JSON null', 'null'],
      ['a JSON number', '42'],
      ['a JSON string', '"shift-scheduler"'],
      ['no app marker', '{"schemaVersion":1}'],
      ['a different app', '{"app":"other","schemaVersion":1}'],
      ['an app marker that is not a string', '{"app":["shift-scheduler"],"schemaVersion":1}'],
      ['the wrong case', '{"app":"Shift-Scheduler","schemaVersion":1}'],
    ])('%s is not a plan', (_what, text) => {
      expect(messageOf(text)).toBe(NOT_A_PLAN);
    });

    it('checks the marker before the version', () => {
      expect(messageOf('{"app":"other","schemaVersion":4}')).toBe(NOT_A_PLAN);
    });
  });

  describe('schemaVersion', () => {
    it.each([4, 3.5, 99])('%s is from a newer version', (version) => {
      expect(errorWith((raw) => { raw.schemaVersion = version; })).toBe(TOO_NEW);
    });

    it('is checked before the rest of the file', () => {
      const text = '{"app":"shift-scheduler","schemaVersion":4,"people":"nonsense"}';
      expect(messageOf(text)).toBe(TOO_NEW);
    });

    it.each([
      ['missing', undefined],
      ['zero', 0],
      ['negative', -1],
      ['not a whole number below 1', 0.5],
      ['not a whole number between two versions', 1.5],
      ['not a whole number between the last two versions', 2.5],
      ['a string', '1'],
      ['null', null],
      ['a boolean', true],
      ['an array', [1]],
    ])('%s is corrupt', (_what, version) => {
      const message = errorWith((raw) => {
        if (version === undefined) delete raw.schemaVersion;
        else raw.schemaVersion = version;
      });
      expect(message).toBe(CORRUPT);
    });
  });

  describe('people', () => {
    it.each([
      ['missing', (raw: Raw) => { delete raw.people; }],
      ['not an array', (raw: Raw) => { raw.people = { p1: { id: 'p1', name: 'A' } }; }],
      ['null', (raw: Raw) => { raw.people = null; }],
      ['holding null', (raw: Raw) => { raw.people.push(null); }],
      ['holding a string', (raw: Raw) => { raw.people.push('p9'); }],
      ['holding an array', (raw: Raw) => { raw.people.push([]); }],
      ['a person without an id', (raw: Raw) => { delete raw.people[0].id; }],
      ['a person with an empty id', (raw: Raw) => { raw.people[0].id = ''; }],
      ['a person with a numeric id', (raw: Raw) => { raw.people[0].id = 1; }],
      ['a person without a name', (raw: Raw) => { delete raw.people[0].name; }],
      ['a person with a numeric name', (raw: Raw) => { raw.people[0].name = 7; }],
      ['two people with the same id', (raw: Raw) => { raw.people[1].id = raw.people[0].id; }],
    ])('%s is corrupt', (_what, edit) => {
      expect(errorWith(edit)).toBe(CORRUPT);
    });

    // The plan is kept in plain objects keyed by person id, where such an id would read what
    // every object has: `doctor[date]['constructor']` would be a note on every day with one.
    it.each(['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf'])(
      'a person whose id %s names what every object has is corrupt',
      (id) => {
        expect(errorWith((raw) => { raw.people[0].id = id; })).toBe(CORRUPT);
      },
    );

    it('accepts no people and an empty name, and completes a person from the defaults', () => {
      expect(parsedWith((raw) => { raw.people = []; }).people).toEqual([]);
      const people = [{ id: 'a', name: '' }, { id: 'b', name: 'B' }];
      expect(parsedWith((raw) => { raw.people = people; }).people)
        .toEqual([newPerson('a', ''), newPerson('b', 'B')]);
    });
  });

  // A person in the file may lack an entry that the app now has (an older file, a hand edit). The
  // app builds a month straight from the person, so each entry is completed from newPerson(id,
  // name) the way the settings are completed from the defaults, and no person is refused for it.
  describe('a person', () => {
    /** The first person of the sample plan, as the raw JSON of the file has it. */
    const first = (raw: Raw): Raw => raw.people[0];
    /** The people of the sample plan after `edit`, as parsed. */
    const peopleWith = (edit: Edit): Person[] => parsedWith(edit).people;
    const defaults = (): Person => newPerson('p1', 'Operátor 1');

    /** A person with every entry set to something other than the default. */
    function filledIn(): Person {
      return {
        id: 'p1',
        name: 'Operátor 1',
        activeFrom: '2027-01-10',
        activeTo: '2027-12-31',
        prefs: {
          ratings: { R1: 5, O20: 1, N: 3 },
          notes: 'Chce volné pondělky.',
        },
        allowance: { DOV: 20, MD: 3 },
      };
    }

    it('keeps every entry that the file has', () => {
      const given = filledIn();
      expect(peopleWith((raw) => { raw.people[0] = given; })[0]).toEqual(given);
    });

    it('is the defaults of newPerson when the file has only the id and the name', () => {
      const parsed = peopleWith((raw) => { raw.people = [{ id: 'p1', name: 'Operátor 1' }]; });
      expect(parsed).toEqual([defaults()]);
    });

    it.each([
      'prefs', 'allowance', 'activeFrom', 'activeTo',
    ])('gets the default %s when the file has none', (entry) => {
      const parsed = peopleWith((raw) => { delete first(raw)[entry]; });
      expect(parsed[0]).toEqual(parsedWith(() => undefined).people[0]); // the others as they were
      expect(parsed[0][entry as keyof Person]).toEqual(defaults()[entry as keyof Person]);
    });

    it.each([
      ['null', null], ['a number', 7], ['a string', 'normal'], ['an array', []], ['true', true],
    ])('takes prefs and allowance that are %s for missing', (_what, value) => {
      const parsed = peopleWith((raw) => {
        for (const entry of ['prefs', 'allowance']) first(raw)[entry] = value;
      });
      expect(parsed[0]).toEqual(defaults());
    });

    describe('prefs', () => {
      it('are completed entry by entry', () => {
        const parsed = peopleWith((raw) => { first(raw).prefs = { notes: 'Pozn.' }; });
        expect(parsed[0].prefs).toEqual({ ...defaults().prefs, notes: 'Pozn.' });
      });
      it.each(['ratings', 'notes'])(
        'get the default %s when the file lacks it', (entry) => {
          const given = filledIn().prefs;
          delete (given as unknown as Raw)[entry];
          const parsed = peopleWith((raw) => { first(raw).prefs = given; });
          expect(parsed[0].prefs[entry as keyof Person['prefs']])
            .toEqual(defaults().prefs[entry as keyof Person['prefs']]);
          // and what the file has stays
          const kept = Object.keys(given) as Array<keyof Person['prefs']>;
          for (const key of kept) expect(parsed[0].prefs[key]).toEqual(given[key]);
        });
      it('have ratings that are completed too: a missing or odd one is empty, a partial one stays', () => {
        const ratingsOf = (ratings: unknown) =>
          peopleWith((raw) => { first(raw).prefs = { ratings }; })[0].prefs.ratings;
        expect(ratingsOf(undefined)).toEqual({});
        for (const odd of [null, 5, 'R1', [], [1, 2], true]) expect(ratingsOf(odd)).toEqual({});
        expect(ratingsOf({ R1: 5 })).toEqual({ R1: 5 }); // no rating is made up for the others
        expect(ratingsOf({ R1: 5, N: 2 })).toEqual({ R1: 5, N: 2 });
      });
    });

    describe('allowance', () => {
      it('are completed entry by entry', () => {
        const parsed = peopleWith((raw) => {
          first(raw).allowance = { DOV: 12 };
        });
        expect(parsed[0].allowance).toEqual({ DOV: 12, MD: 5 });
      });
    });

    describe('activeFrom and activeTo', () => {
      it.each(['2027-01-01', '2027-12-31', '2028-02-29', '2000-02-29'])(
        'keep the real date %s', (date) => {
          const parsed = peopleWith((raw) => { first(raw).activeFrom = date; first(raw).activeTo = date; });
          expect([parsed[0].activeFrom, parsed[0].activeTo]).toEqual([date, date]);
        });
      it.each([
        ['an impossible date', '2027-02-30'], ['a date out of form', '2027-1-4'],
        ['a date with a time', '2027-01-04T00:00'], ['a month', '2027-01'], ['the empty text', ''],
        ['text', 'zítra'], ['a number', 20270104], ['true', true], ['an array', ['2027-01-04']],
        ['an object', { date: '2027-01-04' }], ['undefined', undefined],
      ])('stay null for %s', (_what, value) => {
        const parsed = peopleWith((raw) => {
          first(raw).activeFrom = value;
          first(raw).activeTo = value;
        });
        expect([parsed[0].activeFrom, parsed[0].activeTo]).toEqual([null, null]);
      });
      it('are judged one by one', () => {
        const parsed = peopleWith((raw) => {
          first(raw).activeFrom = '2027-03-01';
          first(raw).activeTo = 'nikdy';
        });
        expect([parsed[0].activeFrom, parsed[0].activeTo]).toEqual(['2027-03-01', null]);
      });
    });

    it('is judged person by person, and the order stays', () => {
      const parsed = peopleWith((raw) => {
        raw.people = [{ id: 'z', name: 'Z' }, filledIn(), { id: 'a', name: 'A', prefs: 5 }];
      });
      expect(parsed.map((p) => p.id)).toEqual(['z', 'p1', 'a']);
      expect(parsed[0]).toEqual(newPerson('z', 'Z'));
      expect(parsed[1]).toEqual(filledIn());
      expect(parsed[2]).toEqual(newPerson('a', 'A'));
    });

    it('drops an entry that the app does not know', () => {
      const parsed = peopleWith((raw) => { first(raw).futureThing = { a: 1 }; });
      expect(Object.keys(parsed[0]).sort()).toEqual([
        'activeFrom', 'activeTo', 'allowance', 'id', 'name', 'prefs',
      ]);
    });

    it('is not shared between two parses, nor with the defaults', () => {
      const text = fileWith((raw) => { raw.people = [{ id: 'p1', name: 'Operátor 1' }]; });
      const a = parseSaveFile(text);
      a.people[0].prefs.ratings.R1 = 5;
      a.people[0].allowance.DOV = 1;
      expect(parseSaveFile(text).people[0]).toEqual(defaults());
      expect(newPerson('p1', 'Operátor 1')).toEqual(defaults());
    });

    it('still has to have a name and a unique id', () => {
      expect(errorWith((raw) => { raw.people = [{ id: 'a' }]; })).toBe(CORRUPT);
      expect(errorWith((raw) => { raw.people = [{ name: 'A' }]; })).toBe(CORRUPT);
      expect(errorWith((raw) => { raw.people = [{ id: 'a', name: 'A' }, { id: 'a', name: 'B' }]; }))
        .toBe(CORRUPT);
    });
  });

  describe('settings', () => {
    it.each([
      ['missing', undefined],
      ['null', null],
      ['an array', []],
      ['a string', 'default'],
      ['a number', 3],
    ])('%s is corrupt', (_what, settings) => {
      const message = errorWith((raw) => {
        if (settings === undefined) delete raw.settings;
        else raw.settings = settings;
      });
      expect(message).toBe(CORRUPT);
    });

    it('fills in everything for empty settings', () => {
      expect(parsedWith((raw) => { raw.settings = {}; }).settings).toEqual(newAppData().settings);
    });

    it('fills in missing settings and missing entries of shifts, coverage and wishLevels', () => {
      const defaults = newAppData().settings;
      const parsed = parsedWith((raw) => {
        raw.settings.weeklyRestHours = 30;
        delete raw.settings.generatorTimeBudgetSec;
        raw.settings.shifts.R1.hours = 8;
        delete raw.settings.shifts.N12;
        raw.settings.coverage.R2 = { min: 2, max: 3 };
        delete raw.settings.coverage.O;
        raw.settings.wishLevels.W1 = 5;
        delete raw.settings.wishLevels.W4b;
      }).settings;
      // What the file has stays.
      expect(parsed.weeklyRestHours).toBe(30);
      expect(parsed.shifts.R1).toEqual({ ...defaults.shifts.R1, hours: 8 });
      expect(parsed.coverage.R2).toEqual({ min: 2, max: 3 });
      expect(parsed.wishLevels.W1).toBe(5);
      // What it lacks comes from the defaults.
      expect(parsed.generatorTimeBudgetSec).toBe(defaults.generatorTimeBudgetSec);
      expect(parsed.shifts.N12).toEqual(defaults.shifts.N12);
      expect(parsed.coverage.O).toEqual(defaults.coverage.O);
      expect(parsed.wishLevels.W4b).toBe(defaults.wishLevels.W4b);
      // Nothing else changed.
      expect(parsed).toEqual({
        ...defaults,
        weeklyRestHours: 30,
        shifts: { ...defaults.shifts, R1: { ...defaults.shifts.R1, hours: 8 } },
        coverage: { ...defaults.coverage, R2: { min: 2, max: 3 } },
        wishLevels: { ...defaults.wishLevels, W1: 5 },
      });
    });

    it('treats shifts, coverage and wishLevels that are not objects as missing', () => {
      const defaults = newAppData().settings;
      const parsed = parsedWith((raw) => {
        raw.settings.shifts = 5;
        raw.settings.coverage = null;
        raw.settings.wishLevels = [1, 2];
      }).settings;
      expect(parsed.shifts).toEqual(defaults.shifts);
      expect(parsed.coverage).toEqual(defaults.coverage);
      expect(parsed.wishLevels).toEqual(defaults.wishLevels);
    });

    it('gives each parse its own settings objects', () => {
      const a = parsedWith((raw) => { raw.settings = {}; });
      a.settings.shifts.R1.hours = 99;
      a.settings.dayTypeOverrides['2027-01-04'] = 'twelve';
      const b = parsedWith((raw) => { raw.settings = {}; });
      expect(b.settings).toEqual(newAppData().settings);
    });
  });

  describe('cells', () => {
    it.each([
      ['missing', undefined],
      ['null', null],
      ['an array', []],
      ['a string', '2027-01-04'],
    ])('%s is corrupt', (_what, cells) => {
      const message = errorWith((raw) => {
        if (cells === undefined) delete raw.cells;
        else raw.cells = cells;
      });
      expect(message).toBe(CORRUPT);
    });

    it.each([
      '2027-02-30', '2027-02-29', '2027-13-01', '2027-00-10', '2027-01-00', '2027-01-32',
      '2027-1-4', '27-01-04', '2027-01', '2027-01-04T00:00', ' 2027-01-04', '2027/01/04',
      '2027-01-0４', // a full-width 4
      '', 'today',
    ])('the date key "%s" is corrupt', (date) => {
      expect(errorWith((raw) => { raw.cells[date] = { p1: { code: 'R1' } }; })).toBe(CORRUPT);
    });

    it.each(['2028-02-29', '2027-12-31', '2027-01-01', '2000-02-29', '2026-12-25', '0099-12-31'])(
      'the real date %s is accepted', (date) => {
        const parsed = parsedWith((raw) => { raw.cells[date] = { p1: { code: 'R1' } }; });
        expect(parsed.cells[date]).toEqual({ p1: { code: 'R1' } });
      });

    it.each([
      ['null', null],
      ['an array', []],
      ['a string', 'R1'],
      ['a number', 1],
    ])('a day holding %s is corrupt', (_what, day) => {
      expect(errorWith((raw) => { raw.cells['2027-01-05'] = day; })).toBe(CORRUPT);
    });

    it.each([
      ['null', null],
      ['a string', 'R1'],
      ['an array', ['R1']],
      ['a numeric code', { code: 1 }],
      ['a code that does not exist', { code: 'R3' }],
      ['a code in the wrong case', { code: 'r1' }],
      ['a code with spaces', { code: ' R1' }],
      ['the empty code', { code: '' }],
      ['a pin that is a string', { code: 'R1', pinned: 'yes' }],
      ['a pin that is a number', { code: 'R1', pinned: 1 }],
      ['a pin that is null', { code: 'R1', pinned: null }],
      ['a code that is null', { code: null }],
    ])('a cell holding %s is corrupt', (_what, cell) => {
      expect(errorWith((raw) => { raw.cells['2027-01-05'] = { p1: cell }; })).toBe(CORRUPT);
    });

    it('accepts every code the app knows, a pin of an older file too, and an empty day', () => {
      const codes = ['R1', 'R2', 'O20', 'O', 'N', 'R12', 'N12', 'DOV', 'MD', 'OP', 'NEM', 'x', 'L'];
      const day: Raw = {};
      codes.forEach((code, i) => { day[`q${i}`] = i % 2 ? { code, pinned: true } : { code }; });
      day.off = { code: 'N', pinned: false };
      const parsed = parsedWith((raw) => {
        raw.cells['2027-03-01'] = day;
        raw.cells['2027-03-02'] = {};
      });
      // The pins are dropped: each cell is its code alone.
      expect(parsed.cells['2027-03-01']).toEqual(
        Object.fromEntries(Object.entries(day).map(([id, cell]) => [id, { code: cell.code }])));
      expect(parsed.cells['2027-03-02']).toEqual({});
    });

    it('is corrupt when only a later cell of a day, or a later day, is bad', () => {
      const good = { p1: { code: 'R1' }, p2: { code: 'N', pinned: true } };
      const laterCell = { ...good, p3: { code: 'R3' } };
      expect(errorWith((raw) => { raw.cells = { '2027-01-04': laterCell }; })).toBe(CORRUPT);
      const laterDay = { '2027-01-04': good, '2027-01-05': good, '2027-01-06': { p1: 'R1' } };
      expect(errorWith((raw) => { raw.cells = laterDay; })).toBe(CORRUPT);
      const laterDate = { '2027-01-04': good, '2027-01-05': good, '2027-01-33': good };
      expect(errorWith((raw) => { raw.cells = laterDate; })).toBe(CORRUPT);
    });

    it('does not ask whether the person is still in the team', () => {
      const parsed = parsedWith((raw) => { raw.cells['2027-01-05'] = { gone: { code: 'OP' } }; });
      expect(parsed.cells['2027-01-05']).toEqual({ gone: { code: 'OP' } });
    });
  });

  describe('months', () => {
    it('are optional and become an empty object', () => {
      expect(parsedWith((raw) => { delete raw.months; }).months).toEqual({});
    });

    it.each([
      ['null', null],
      ['an array', []],
      ['a string', 'draft'],
    ])('months that are %s are corrupt', (_what, months) => {
      expect(errorWith((raw) => { raw.months = months; })).toBe(CORRUPT);
    });

    it.each([
      '2027-13', '2027-00', '2027-1', '2027-01-01', '27-01', '2027/01', '2027-1x', '', 'january',
    ])('the month key "%s" is corrupt', (month) => {
      expect(errorWith((raw) => { raw.months[month] = { status: 'draft' }; })).toBe(CORRUPT);
    });

    it.each(['2027-01', '2027-09', '2027-10', '2027-12', '1999-02'])(
      'the month key %s is accepted', (month) => {
        const parsed = parsedWith((raw) => { raw.months[month] = { status: 'closed' }; });
        expect(parsed.months[month]).toEqual({ status: 'closed' });
      });

    it.each([
      ['null', null],
      ['a string', 'draft'],
      ['an array', []],
      ['no status', {}],
      ['an unknown status', { status: 'open' }],
      ['a status in the wrong case', { status: 'Draft' }],
      ['a numeric status', { status: 1 }],
    ])('a month holding %s is corrupt', (_what, meta) => {
      expect(errorWith((raw) => { raw.months['2027-03'] = meta; })).toBe(CORRUPT);
    });

    it('keeps the seed, the time and the hours adjustment as the app wrote them', () => {
      const parsed = parseSaveFile(serialize(samplePlan()));
      expect(parsed.months['2027-01']).toEqual({
        status: 'closed',
        seed: 7,
        generatedAt: '2027-01-02T10:00:00.000Z',
      });
      expect(parsed.months['2027-02']).toEqual({ status: 'draft', hoursAdjust: { p1: -7.5 } });
    });
  });
});

// Version 2 (Phase 1.1) adds doctor's notes and three settings. A file that Phase 1 wrote
// (version 1) must still open, with all of it at the defaults.
describe('save file version 2', () => {
  /** Turns the raw JSON of a version 2 file into what Phase 1 wrote: version 1, none of the new. */
  function asPhase1(raw: Raw): void {
    raw.schemaVersion = 1;
    delete raw.doctor;
    for (const key of ['maxDaysInRow', 'minWeekendShifts', 'weeklyRestHours']) {
      delete raw.settings[key];
    }
  }

  it('opens a version 1 file with the new fields at their defaults', () => {
    const text = fileWith((raw) => {
      raw.settings.absenceHours = 8; // a setting that the file has, and that must stay
      asPhase1(raw);
    });
    // The file is what Phase 1 wrote: none of the new fields is in it.
    const file: Raw = JSON.parse(text);
    expect(file.schemaVersion).toBe(1);
    expect(file).not.toHaveProperty('doctor');
    expect(file.settings).not.toHaveProperty('maxDaysInRow');
    expect(file.settings).not.toHaveProperty('minWeekendShifts');
    expect(file.settings).not.toHaveProperty('weeklyRestHours');

    const parsed = parseSaveFile(text);
    expect(parsed.schemaVersion).toBe(3);
    expect(parsed.doctor).toEqual({});
    expect(parsed.people).toHaveLength(8);
    expect(parsed.settings.maxDaysInRow).toBe(6);
    expect(parsed.settings.minWeekendShifts).toBe(2);
    expect(parsed.settings.weeklyRestHours).toBe(35);
    // Everything else is as the file had it.
    const expected = samplePlan();
    expected.settings.absenceHours = 8;
    expect(parsed).toEqual(expected);
  });

  it('writes version 3 when an opened version 1 file is saved again', () => {
    const parsed = parseSaveFile(fileWith(asPhase1));
    const saved = serialize(parsed);
    expect(JSON.parse(saved).schemaVersion).toBe(3);
    expect(parseSaveFile(saved)).toEqual(parsed);
  });

  it('opens a version 2 file as it is, at the current version', () => {
    const data = planWithDoctor();
    const text = fileWith((raw) => { raw.schemaVersion = 2; }, data);
    expect(JSON.parse(text).schemaVersion).toBe(2);
    expect(parseSaveFile(text)).toEqual(data);
    expect(parseSaveFile(text).schemaVersion).toBe(3);
  });

  it('treats a version 2 file without a doctor entry as one without notes', () => {
    expect(parsedWith((raw) => { delete raw.doctor; })).toEqual(samplePlan());
  });

  it('refuses version 4 as from a newer version, whatever else the file holds', () => {
    expect(errorWith((raw) => { raw.schemaVersion = 4; }, planWithDoctor())).toBe(TOO_NEW);
    expect(messageOf('{"app":"shift-scheduler","schemaVersion":4}')).toBe(TOO_NEW);
  });

  describe('doctor notes', () => {
    /** Replaces the note of p1 on 4 January, which `planWithDoctor` has. */
    const setNote = (note: unknown): Edit => (raw) => { raw.doctor['2027-01-04'].p1 = note; };
    /** Adds a note on `date` for p1. */
    const noteOn = (date: string): Edit => (raw) => {
      raw.doctor[date] = { p1: { from: 480, to: 720 } };
    };

    it.each<[string, Edit]>([
      ['from equal to to', setNote({ from: 600, to: 600 })],
      ['from after to', setNote({ from: 720, to: 480 })],
      ['from a fraction', setNote({ from: 480.5, to: 720 })],
      ['to a fraction', setNote({ from: 480, to: 720.5 })],
      ['from below 0', setNote({ from: -1, to: 60 })],
      ['to above 1440', setNote({ from: 1380, to: 1441 })],
      ['from at 1440 or later', setNote({ from: 1440, to: 1500 })],
      ['from as text', setNote({ from: '480', to: 720 })],
      ['to as text', setNote({ from: 480, to: '12:00' })],
      ['from null', setNote({ from: null, to: 720 })],
      ['no to', setNote({ from: 480 })],
      ['no from', setNote({ to: 720 })],
      ['an empty note', setNote({})],
      ['a note that is null', setNote(null)],
      ['a note that is text', setNote('L 8-12')],
      ['a note that is an array', setNote([480, 720])],
      ['a note that is a number', setNote(480)],
      ['an unreal date', noteOn('2027-02-30')],
      ['a month in place of a date', noteOn('2027-01')],
      ['a date out of form', noteOn('2027-1-4')],
      ['a date with a time', noteOn('2027-01-04T00:00')],
      ['an empty date', noteOn('')],
      ['a bad note of a person who is not in the team',
        (raw) => { raw.doctor['2027-01-04'].p99 = { from: 720, to: 480 }; }],
      ['a day that is null', (raw) => { raw.doctor['2027-01-05'] = null; }],
      ['a day that is an array', (raw) => { raw.doctor['2027-01-05'] = []; }],
      ['a day that is text', (raw) => { raw.doctor['2027-01-05'] = 'p1'; }],
      ['doctor that is null', (raw) => { raw.doctor = null; }],
      ['doctor that is an array', (raw) => { raw.doctor = []; }],
      ['doctor that is text', (raw) => { raw.doctor = 'L 8-12'; }],
      ['a bad note after good ones on the same day', (raw) => {
        raw.doctor['2027-03-01'] = {
          p1: { from: 480, to: 720 }, p2: { from: 510, to: 570 }, p4: { from: 720, to: 480 },
        };
      }],
      ['a bad note on a later day', (raw) => {
        raw.doctor['2027-03-01'] = { p1: { from: 480, to: 720 } };
        raw.doctor['2027-03-02'] = { p1: { from: 480, to: 2000 } };
      }],
    ])('refuses a broken doctor note: %s', (_what, edit) => {
      expect(errorWith(edit, planWithDoctor())).toBe(CORRUPT);
    });

    it('keeps the notes that the file has, the shortest and the longest included', () => {
      const parsed = parseSaveFile(serialize(planWithDoctor()));
      expect(parsed.doctor).toEqual({
        '2027-01-04': { p1: { from: 480, to: 720 }, p2: { from: 1439, to: 1440 } },
        '2027-01-19': { p3: { from: 0, to: 1440 } },
        '2027-02-10': { p1: { from: 0, to: 1 } },
      });
    });

    it('accepts a day without notes', () => {
      expect(parsedWith((raw) => { raw.doctor['2027-01-05'] = {}; }, planWithDoctor()).doctor)
        .toEqual({ ...planWithDoctor().doctor, '2027-01-05': {} });
    });

    it('drops the notes of a person who is not in the team', () => {
      // p99 is nobody of the file, and has a note beside those of p1 and p2. p3 has left the file,
      // with a note on a day of its own, and with cells. The other notes and every cell stay.
      const parsed = parsedWith((raw) => {
        raw.doctor['2027-01-04'].p99 = { from: 480, to: 720 };
        raw.people = raw.people.filter((person: Raw) => person.id !== 'p3');
      }, planWithDoctor());
      const want = planWithDoctor();
      want.people = want.people.filter((person) => person.id !== 'p3');
      delete want.doctor['2027-01-19']; // the day held nothing else
      expect(parsed).toEqual(want);
      expect(parsed.doctor).toEqual({
        '2027-01-04': { p1: { from: 480, to: 720 }, p2: { from: 1439, to: 1440 } },
        '2027-02-10': { p1: { from: 0, to: 1 } },
      });
      expect(parsed.cells).toEqual(samplePlan().cells); // p3's N on 4 January included
      expect(parseSaveFile(serialize(parsed))).toEqual(parsed); // and what is left is a plan
    });

    it('drops the notes of strangers from a day, and keeps a day that was empty already', () => {
      const parsed = parsedWith((raw) => {
        raw.doctor['2027-01-05'] = {};
        raw.doctor['2027-01-06'] = { p98: { from: 60, to: 120 }, p99: { from: 120, to: 180 } };
        raw.doctor['2027-01-07'] = { p98: { from: 60, to: 120 }, p2: { from: 60, to: 120 } };
      }, planWithDoctor());
      expect(parsed.doctor).toEqual({
        ...planWithDoctor().doctor,
        '2027-01-05': {},
        '2027-01-07': { p2: { from: 60, to: 120 } },
      });
    });
  });
});

// Version 3 (Phase 2) adds the code L, with its hours, and the layers of a cell: a P, HO and a
// note. Files of versions 1 and 2 still open, and their next save holds nothing Phase 2 deleted.
describe('save file version 3', () => {
  /** A valid version 3 file with `cell` for p1 on 2027-01-04. */
  const fileWithCell = (cell: object): string => {
    const raw: Raw = JSON.parse(serialize(newAppData()));
    expect(raw.schemaVersion).toBe(3);
    raw.cells['2027-01-04'] = { p1: cell };
    return JSON.stringify(raw);
  };

  /**
   * A file as Phase 1.1 wrote it: version 2, with pinned shifts, a doctor's note, and every
   * setting and person entry that Phase 2 deleted, at Phase 1.1's defaults (wishLevels W1 to W10).
   */
  const phase11 = ((): string => {
    const raw: Raw = JSON.parse(serialize(newAppData()));
    raw.schemaVersion = 2;
    Object.assign(raw.settings, {
      minRestHours: 12,
      maxTwelvePerMonth: 3,
      twelveTarget: 2,
      wishLevels: {
        W1: 3, W2: 3, W3: 3, W4a: 3, W4b: 3, W4c: 3, W4d: 3, W5a: 3,
        W5b: 3, W5c: 3, W5d: 3, W6: 3, W7: 3, W8: 3, W9: 3, W10: 3,
      },
      fairnessWindowMonths: 6,
      festiveDays: ['12-24', '12-25', '12-26', '12-31', '01-01'],
    });
    for (const person of raw.people) {
      Object.assign(person, {
        prefs: {
          ratings: { R1: 4 },
          nights: 'normal',
          weekendStyle: 'whole',
          afterWeekend: 'any',
          afterNights: [],
          notes: '',
        },
        maxTwelve: null,
        maxNights: null,
        startingCounts: { twelve: 0, nights: 0, holidayTwelve: 0, festive: 0 },
      });
    }
    raw.cells = {
      '2027-01-01': { p1: { code: 'R12', pinned: true }, p2: { code: 'N12' } },
      '2027-01-04': {
        p1: { code: 'R1', pinned: false },
        p3: { code: 'DOV' },
        p4: { code: 'x', pinned: true },
      },
    };
    raw.doctor = { '2027-01-04': { p1: { from: 480, to: 720 } } };
    raw.months = {
      '2027-01': { status: 'draft', seed: 7, generatedAt: '2026-12-01T10:00:00.000Z' },
    };
    return JSON.stringify(raw, null, 2);
  })();

  it('writes version 3, and round-trips L with its hours and every layer', () => {
    const data = newAppData();
    data.cells['2027-01-04'] = { p1: { code: 'L', hours: 4 }, p3: { note: 'jen poznámka' },
      p2: { code: 'R1', overtime: { from: 840, to: 960 }, homeOffice: 'second', note: 'Výměna' } };
    expect(JSON.parse(serialize(data)).schemaVersion).toBe(3);
    expect(parseSaveFile(serialize(data))).toEqual(data);
  });

  it.each([
    { code: 'R1', overtime: { from: 850, to: 960 } }, { code: 'R1', overtime: { from: 960, to: 840 } },
    { code: 'L', hours: 0 }, { code: 'L', hours: 12.5 }, { code: 'L', hours: 1.1 },
    { code: 'R1', homeOffice: 'half' }, { note: '' }, { note: 'x'.repeat(201) },
  ])('refuses a damaged cell, case %#', (cell) => expect(() => parseSaveFile(fileWithCell(cell))).toThrow('Soubor je poškozený.'));

  it.each<[string, object]>([
    ['a P that is no object', { code: 'R1', overtime: 'P 14-16' }],
    ['a P without an end', { code: 'R1', overtime: { from: 840 } }],
    ['a P past the day', { code: 'R1', overtime: { from: 1380, to: 1455 } }],
    ['hours as text', { code: 'L', hours: '4' }],
    ['hours that are null', { code: 'L', hours: null }],
    ['HO in another case', { code: 'R1', homeOffice: 'Whole' }],
    ['HO that is true', { code: 'R1', homeOffice: true }],
    ['a note that is no text', { note: 5 }],
    ['a note that is null', { code: 'R1', note: null }],
    ['an unknown code beside a note', { code: 'HO', note: 'n' }],
  ])('refuses a cell with a layer of the wrong shape: %s', (_what, cell) => {
    expect(messageOf(fileWithCell(cell))).toBe(CORRUPT);
  });

  it('takes the layers at their limits', () => {
    const read = (cell: object) => parseSaveFile(fileWithCell(cell)).cells['2027-01-04'].p1;
    expect(read({ code: 'L', hours: 0.25 })).toEqual({ code: 'L', hours: 0.25 });
    expect(read({ code: 'L', hours: 12 })).toEqual({ code: 'L', hours: 12 });
    expect(read({ note: 'x'.repeat(200) })).toEqual({ note: 'x'.repeat(200) });
    expect(read({ code: 'R12', overtime: { from: 1080, to: 1440 } }))
      .toEqual({ code: 'R12', overtime: { from: 1080, to: 1440 } });
    for (const homeOffice of ['whole', 'first', 'second']) {
      expect(read({ code: 'N', homeOffice })).toEqual({ code: 'N', homeOffice });
    }
  });

  it('drops a P and HO that do not fit the code of their cell', () => {
    const read = (cell: object) => parseSaveFile(fileWithCell(cell)).cells['2027-01-04'].p1;
    expect(read({ code: 'DOV', overtime: { from: 840, to: 960 }, homeOffice: 'whole', note: 'n' })).toEqual({ code: 'DOV', note: 'n' });
    expect(read({ code: 'R1', overtime: { from: 780, to: 900 } })).toEqual({ code: 'R1' });
  });

  it('drops hours that are not on an L, a pin and a key it does not know', () => {
    const read = (cell: object) => parseSaveFile(fileWithCell(cell)).cells['2027-01-04'].p1;
    expect(read({ code: 'R1', hours: 4 })).toStrictEqual({ code: 'R1' });
    expect(read({ code: 'L', hours: 4, pinned: true })).toStrictEqual({ code: 'L', hours: 4 });
    expect(read({ code: 'R1', futureThing: { a: 1 }, note: 'n' }))
      .toStrictEqual({ code: 'R1', note: 'n' });
    expect(read({ code: 'R1', overtime: { from: 840, to: 960, by: 'A' } }))
      .toStrictEqual({ code: 'R1', overtime: { from: 840, to: 960 } });
  });

  it('measures a P against the shift times of the file', () => {
    const raw: Raw = JSON.parse(fileWithCell({ code: 'R1', overtime: { from: 780, to: 900 } }));
    raw.settings.shifts.R1 = { start: 300, end: 780, hours: 7.5 }; // 05:00-13:00
    expect(parseSaveFile(JSON.stringify(raw)).cells['2027-01-04'].p1)
      .toEqual({ code: 'R1', overtime: { from: 780, to: 900 } });
  });

  it('drops a cell left with nothing, and a day that this leaves empty', () => {
    const parsed = parsedWith((raw) => {
      raw.cells['2027-01-05'] = {
        p1: {}, p2: { pinned: true }, p3: { hours: 4 }, p4: { note: 'n' },
      };
      raw.cells['2027-01-06'] = { p1: {}, p2: { futureThing: 1 } };
      raw.cells['2027-01-07'] = {};
    });
    expect(parsed.cells['2027-01-05']).toStrictEqual({ p4: { note: 'n' } });
    expect(parsed.cells).not.toHaveProperty('2027-01-06');
    expect(parsed.cells['2027-01-07']).toStrictEqual({}); // empty in the file already
    expect(parseSaveFile(serialize(parsed))).toEqual(parsed);
  });

  it('opens a Phase 1.1 file with pins and every setting Phase 2 deleted, and its next save holds none', () => {
    // phase11: version 2, pinned shifts, the settings and person entries of Tasks 4 and 6, wishLevels with W2-W10
    const saved = serialize(parseSaveFile(phase11));
    expect(saved).not.toMatch(/"(pinned|minRestHours|maxTwelvePerMonth|twelveTarget|fairnessWindowMonths|festiveDays|maxTwelve|maxNights|startingCounts|nights|weekendStyle|afterWeekend|afterNights|W2|W3|W4a|W4c|W4d|W5a|W5b|W5c|W5d|W6|W7|W8|W9|W10)"/);
    expect(parseSaveFile(saved)).toEqual(parseSaveFile(phase11));
    expect(JSON.parse(saved).schemaVersion).toBe(3);
    expect(parseSaveFile(saved).cells).toEqual({
      '2027-01-01': { p1: { code: 'R12' }, p2: { code: 'N12' } },
      '2027-01-04': { p1: { code: 'R1' }, p3: { code: 'DOV' }, p4: { code: 'x' } },
    });
    expect(parseSaveFile(saved).doctor).toEqual({ '2027-01-04': { p1: { from: 480, to: 720 } } });
  });
});
