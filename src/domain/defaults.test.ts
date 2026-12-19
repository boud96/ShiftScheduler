import { describe, it, expect } from 'vitest';
import { defaultSettings, newPerson, newAppData } from './defaults';

/** Minutes from midnight of the start day; `nextDay` adds 24 h. */
const at = (hhmm: string, nextDay = false): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m + (nextDay ? 1440 : 0);
};

describe('defaultSettings', () => {
  it('has the default shift times and counted hours', () => {
    expect(defaultSettings().shifts).toEqual({
      R1: { start: at('06:00'), end: at('14:00'), hours: 7.5 },
      R2: { start: at('08:00'), end: at('16:00'), hours: 7.5 },
      O20: { start: at('12:00'), end: at('20:00'), hours: 7.5 },
      O: { start: at('14:00'), end: at('22:00'), hours: 7.5 },
      N: { start: at('22:00'), end: at('06:00', true), hours: 7.5 },
      R12: { start: at('06:00'), end: at('18:00'), hours: 11.5 },
      N12: { start: at('18:00'), end: at('06:00', true), hours: 11.5 },
    });
  });
  it('covers each shift exactly once, except R2 which needs at least one', () => {
    expect(defaultSettings().coverage).toEqual({
      R1: { min: 1, max: 1 },
      R2: { min: 1, max: null },
      O20: { min: 1, max: 1 },
      O: { min: 1, max: 1 },
      N: { min: 1, max: 1 },
      R12: { min: 1, max: 1 },
      N12: { min: 1, max: 1 },
    });
  });
  it('has the default hours and limits', () => {
    const s = defaultSettings();
    expect(s.absenceHours).toBe(7.5);
    expect(s.fpdHoursPerWeekday).toBe(7.5);
  });
  it('has the limits of the newer rules: 6 days in a row, 2 weekend shifts, 35 h rest', () => {
    const s = defaultSettings();
    expect(s.maxDaysInRow).toBe(6);
    expect(s.minWeekendShifts).toBe(2);
    expect(s.weeklyRestHours).toBe(35);
  });
  it('rates the 2 wishes at level 3', () => {
    const { wishLevels } = defaultSettings();
    expect(Object.keys(wishLevels).sort()).toEqual(['W1', 'W4b']);
    expect(Object.values(wishLevels).every((level) => level === 3)).toBe(true);
  });
  it('has the generator time budget and holds no setting of the deleted rules', () => {
    const s = defaultSettings();
    const deleted = [
      'minRestHours', 'maxTwelvePerMonth', 'twelveTarget', 'fairnessWindowMonths', 'festiveDays',
    ];
    for (const gone of deleted) {
      expect(s).not.toHaveProperty(gone);
    }
    expect(s.generatorTimeBudgetSec).toBe(20);
    expect(s.dayTypeOverrides).toEqual({});
  });
  it('returns a fresh object every time', () => {
    const a = defaultSettings();
    a.coverage.R1.max = 2;
    a.dayTypeOverrides['2027-01-04'] = 'twelve';
    const b = defaultSettings();
    expect(b.coverage.R1.max).toBe(1);
    expect(b.dayTypeOverrides).toEqual({});
  });
});

describe('newPerson', () => {
  it('starts with neutral preferences and the usual allowance', () => {
    expect(newPerson('p9', 'Operátor 9')).toEqual({
      id: 'p9',
      name: 'Operátor 9',
      activeFrom: null,
      activeTo: null,
      prefs: { ratings: {}, notes: '' },
      allowance: { DOV: 25, MD: 5 },
    });
  });
  it('does not share nested objects between people', () => {
    const a = newPerson('a', 'A');
    a.prefs.ratings.R1 = 5;
    a.allowance.DOV = 20;
    const b = newPerson('b', 'B');
    expect(b.prefs.ratings).toEqual({});
    expect(b.allowance.DOV).toBe(25);
  });
});

describe('newAppData', () => {
  it('starts with 8 people, default settings and no cells, months or doctor notes', () => {
    const data = newAppData();
    expect(data.schemaVersion).toBe(2);
    expect(data.people.map((p) => p.id)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8']);
    expect(data.people.map((p) => p.name)).toEqual(
      Array.from({ length: 8 }, (_, i) => `Operátor ${i + 1}`));
    expect(data.settings).toEqual(defaultSettings());
    expect(data.cells).toEqual({});
    expect(data.months).toEqual({});
    expect(data.doctor).toEqual({});
  });
  it('returns independent data every time', () => {
    const a = newAppData();
    a.people[0].activeFrom = '2027-01-18';
    a.cells['2027-01-04'] = { p1: { code: 'R1' } };
    a.doctor['2027-01-04'] = { p1: { from: 480, to: 720 } };
    const b = newAppData();
    expect(b.people[0].activeFrom).toBeNull();
    expect(b.cells).toEqual({});
    expect(b.doctor).toEqual({});
  });
});
