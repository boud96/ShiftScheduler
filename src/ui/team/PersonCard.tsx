import { useLayoutEffect, useRef } from 'react';
import type {
  FairnessCounts,
  Person,
  Preferences,
  Rating,
  WeekdayShift,
} from '../../domain/types';
import { ChoiceSelect, DateField, Field, NumberField, OptionalNumberField } from '../form';
import { useApp } from '../store';
import {
  AFTER_WEEKEND_CHOICES,
  NIGHTS_CHOICES,
  RATING_CHOICES,
  TEAM_SCREEN,
  WEEKEND_CHOICES,
} from '../text';

type AfterNightShift = Preferences['afterNights'][number];

/** The shifts that get a rating, in the order of the survey. */
const RATED_SHIFTS: readonly WeekdayShift[] = ['R1', 'R2', 'O20', 'O', 'N'];

/** The shifts that may come after the day off that follows the last night, in the card's order. */
const AFTER_NIGHT_SHIFTS: readonly AfterNightShift[] = ['R1', 'R2', 'O', 'O20'];

const ALLOWANCE_KEYS: readonly (keyof Person['allowance'])[] = ['DOV', 'MD'];

const COUNT_KEYS: readonly (keyof FairnessCounts)[] = [
  'twelve',
  'nights',
  'holidayTwelve',
  'festive',
];

/** The most that a limit of 12-hour shifts a month takes: as many as the general maximum may be. */
const MAX_TWELVE_LIMIT = 10;

/** The most that a limit of nights a month takes: a night on every day of the longest month. */
const MAX_NIGHTS_LIMIT = 31;

interface PersonCardProps {
  person: Person;
  /** Whether the person is first in the team, and so cannot move up. */
  first: boolean;
  /** Whether the person is last in the team, and so cannot move down. */
  last: boolean;
  /** The general maximum of 12-hour shifts a month, which a person without a limit has. */
  generalMaxTwelve: number;
  /** Puts the cursor in the name when the card appears: for the person who was just added. */
  autoFocus?: boolean;
}

/**
 * The card of one person: who they are, when they are in the team, the survey's answers, and the
 * numbers: allowances, limits and the counts they start with.
 */
export function PersonCard({
  person,
  first,
  last,
  generalMaxTwelve,
  autoFocus = false,
}: PersonCardProps) {
  const { dispatch } = useApp();
  const { prefs } = person;

  const update = (patch: Partial<Person>) =>
    dispatch({ type: 'updatePerson', person: { ...person, ...patch } });
  const updatePrefs = (patch: Partial<Preferences>) => update({ prefs: { ...prefs, ...patch } });

  const rate = (shift: WeekdayShift, rating: Rating | null) => {
    const ratings = { ...prefs.ratings };
    if (rating === null) delete ratings[shift];
    else ratings[shift] = rating;
    updatePrefs({ ratings });
  };

  // The list is kept in the order of the card, whatever the order the boxes were ticked in.
  const setAfterNight = (shift: AfterNightShift, checked: boolean) =>
    updatePrefs({
      afterNights: AFTER_NIGHT_SHIFTS.filter((s) =>
        s === shift ? checked : prefs.afterNights.includes(s),
      ),
    });

  // The arrow that moved the card keeps the focus, wherever the card goes. At the top or the
  // bottom of the team an arrow says that it cannot move the card with aria-disabled, and not
  // with disabled: a browser takes the focus from a button that is disabled and leaves it on the
  // page itself, and handing it to the other arrow would let one press too many, or a key held
  // down, move the card straight back. So a press there does nothing.
  const upArrow = useRef<HTMLButtonElement>(null);
  const downArrow = useRef<HTMLButtonElement>(null);
  const moved = useRef<-1 | 1 | null>(null);
  useLayoutEffect(() => {
    if (moved.current === null) return;
    (moved.current < 0 ? upArrow : downArrow).current?.focus();
    moved.current = null;
  });

  const move = (delta: -1 | 1) => {
    if (delta < 0 ? first : last) return; // at the top or the bottom already
    moved.current = delta;
    dispatch({ type: 'movePerson', personId: person.id, delta });
  };

  const remove = () => {
    if (window.confirm(TEAM_SCREEN.confirmRemove(person.name))) {
      dispatch({ type: 'removePerson', personId: person.id });
    }
  };

  return (
    <article className="person-card" aria-label={person.name}>
      <div className="person-card-head">
        <input
          className="person-name"
          aria-label={TEAM_SCREEN.name}
          value={person.name}
          autoComplete="off" // the name of a colleague, not one for the browser to fill in
          autoFocus={autoFocus}
          onChange={(e) => update({ name: e.target.value })}
        />
        <button
          ref={upArrow}
          type="button"
          className="button"
          aria-label={TEAM_SCREEN.moveUp}
          aria-disabled={first}
          onClick={() => move(-1)}
        >
          ↑
        </button>
        <button
          ref={downArrow}
          type="button"
          className="button"
          aria-label={TEAM_SCREEN.moveDown}
          aria-disabled={last}
          onClick={() => move(1)}
        >
          ↓
        </button>
        <button type="button" className="button button-danger" onClick={remove}>
          {TEAM_SCREEN.remove}
        </button>
      </div>

      <div className="form-field-grid">
        <DateField
          label={TEAM_SCREEN.activeFrom}
          value={person.activeFrom}
          onChange={(activeFrom) => update({ activeFrom })}
        />
        <DateField
          label={TEAM_SCREEN.activeTo}
          value={person.activeTo}
          onChange={(activeTo) => update({ activeTo })}
        />
      </div>

      <div className="form-field-grid">
        {RATED_SHIFTS.map((shift) => (
          <ChoiceSelect
            key={shift}
            label={shift}
            value={prefs.ratings[shift] ?? null}
            choices={RATING_CHOICES}
            onChange={(rating) => rate(shift, rating)}
          />
        ))}
      </div>

      <ChoiceSelect
        label={TEAM_SCREEN.nights}
        value={prefs.nights}
        choices={NIGHTS_CHOICES}
        onChange={(nights) => updatePrefs({ nights })}
      />
      <ChoiceSelect
        label={TEAM_SCREEN.weekends}
        value={prefs.weekendStyle}
        choices={WEEKEND_CHOICES}
        onChange={(weekendStyle) => updatePrefs({ weekendStyle })}
      />
      <ChoiceSelect
        label={TEAM_SCREEN.afterWeekend}
        value={prefs.afterWeekend}
        choices={AFTER_WEEKEND_CHOICES}
        onChange={(afterWeekend) => updatePrefs({ afterWeekend })}
      />

      <fieldset className="form-group">
        <legend>{TEAM_SCREEN.afterNights}</legend>
        <div className="form-check-row">
          {AFTER_NIGHT_SHIFTS.map((shift) => (
            <label key={shift} className="form-check">
              <input
                type="checkbox"
                checked={prefs.afterNights.includes(shift)}
                onChange={(e) => setAfterNight(shift, e.target.checked)}
              />
              <span>{shift}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <Field label={TEAM_SCREEN.notes}>
        {(id) => (
          <textarea
            id={id}
            rows={2}
            value={prefs.notes}
            onChange={(e) => updatePrefs({ notes: e.target.value })}
          />
        )}
      </Field>

      <div className="form-field-grid">
        {ALLOWANCE_KEYS.map((key) => (
          <NumberField
            key={key}
            label={TEAM_SCREEN.allowance[key]}
            value={person.allowance[key]}
            onChange={(days) => update({ allowance: { ...person.allowance, [key]: days } })}
          />
        ))}
      </div>

      <div className="form-field-grid">
        <OptionalNumberField
          label={TEAM_SCREEN.maxTwelve}
          min={0}
          max={MAX_TWELVE_LIMIT}
          placeholder={TEAM_SCREEN.maxTwelveGeneral(generalMaxTwelve)}
          value={person.maxTwelve}
          onChange={(maxTwelve) => update({ maxTwelve })}
        />
        <OptionalNumberField
          label={TEAM_SCREEN.maxNights}
          min={0}
          max={MAX_NIGHTS_LIMIT}
          placeholder={TEAM_SCREEN.maxNightsNone}
          value={person.maxNights}
          onChange={(maxNights) => update({ maxNights })}
        />
      </div>

      <fieldset className="form-group">
        <legend>{TEAM_SCREEN.startingCounts}</legend>
        <div className="form-field-grid">
          {COUNT_KEYS.map((key) => (
            <NumberField
              key={key}
              label={TEAM_SCREEN.counts[key]}
              value={person.startingCounts[key]}
              onChange={(count) =>
                update({ startingCounts: { ...person.startingCounts, [key]: count } })
              }
            />
          ))}
        </div>
      </fieldset>
    </article>
  );
}
