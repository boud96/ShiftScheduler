import { useId } from 'react';
import type { Person, WeekdayShift } from '../../domain/types';
import { FoldButton } from '../FoldButton';
import { FOLD_KEYS, useRemembered } from '../remembered';
import { MONTH_SCREEN, RATING_CHOICES, TEAM_SCREEN } from '../text';

/** The weekday shifts, which a person rates: the columns of the table, in the order of the menu. */
const SHIFTS: readonly WeekdayShift[] = ['R1', 'R2', 'O20', 'O', 'N'];

/** What a shift without a rating shows: the survey's answer of none, as the `Tým` card has it. */
const NO_RATING = RATING_CHOICES.find((choice) => choice.value === null)?.label ?? '';

/** The line under the table: each number with the survey's words for it, from 5 down to 1. */
const LEGEND = RATING_CHOICES.filter((choice) => choice.value !== null)
  .map((choice) => `${choice.value} ${choice.label}`)
  .join(' · ');

interface PreferencesPanelProps {
  people: readonly Person[];
}

/**
 * What each person of the month likes to work, for the team lead to plan by (R52): a table with a
 * row for each person, in the team's order, a column for each weekday shift, and the person's
 * note last. A rating is a number from 5 (likes most) to 1 (likes least), or `—` for none. Its
 * cell has the code of its shift, as a cell of the plan has, so the rules of the style sheet that
 * colour the plan give it the same colour, in either theme. A line under the table says what the
 * numbers mean.
 */
export function PreferencesPanel({ people }: PreferencesPanelProps) {
  const headingId = useId();
  const bodyId = useId();
  const [folded, setFolded] = useRemembered(FOLD_KEYS.preferences);
  return (
    <section className="month-preferences" aria-labelledby={headingId}>
      <div className="month-panel-head">
        <h3 id={headingId}>{MONTH_SCREEN.preferences}</h3>
        <FoldButton
          folded={folded}
          onToggle={() => setFolded(!folded)}
          labelId={headingId}
          controls={folded ? undefined : bodyId}
        />
      </div>
      {!folded && (
        <div id={bodyId}>
          <table className="month-preferences-table" aria-labelledby={headingId}>
            <thead>
              <tr>
                <td />
                {SHIFTS.map((shift) => (
                  <th key={shift} scope="col">
                    {shift}
                  </th>
                ))}
                <th scope="col">{TEAM_SCREEN.notes}</th>
              </tr>
            </thead>
            <tbody>
              {people.map((person) => (
                <tr key={person.id}>
                  <th scope="row">{person.name}</th>
                  {SHIFTS.map((shift) => (
                    <td key={shift} data-code={shift}>
                      {person.prefs.ratings[shift] ?? NO_RATING}
                    </td>
                  ))}
                  <td className="month-preferences-note">{person.prefs.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="month-preferences-legend">{LEGEND}</p>
        </div>
      )}
    </section>
  );
}
