import { useId } from 'react';
import type { Person, Preferences, WeekdayShift } from '../../domain/types';
import { FoldButton } from '../FoldButton';
import { FOLD_KEYS, useRemembered } from '../remembered';
import { MONTH_SCREEN } from '../text';

/** The weekday shifts in the order that equal ratings, and the unrated shifts, keep (ruling R35). */
const SHIFTS: readonly WeekdayShift[] = ['R1', 'R2', 'O20', 'O', 'N'];

/**
 * The line of a person: their name, then the shifts from the best liked down, each with its rating.
 * A shift without a rating comes last, bare.
 */
export function preferenceLine(name: string, ratings: Preferences['ratings']): string {
  const rated = SHIFTS.filter((shift) => ratings[shift] !== undefined);
  // The sort is stable, so equal ratings keep the order of SHIFTS.
  rated.sort((a, b) => (ratings[b] ?? 0) - (ratings[a] ?? 0));
  const unrated = SHIFTS.filter((shift) => ratings[shift] === undefined);
  const parts = [...rated.map((shift) => `${shift} ${ratings[shift]}`), ...unrated];
  return `${name}: ${parts.join(' · ')}`;
}

interface PreferencesPanelProps {
  people: readonly Person[];
}

/** What each person of the month likes to work, a line each, for the team lead to plan by. */
export function PreferencesPanel({ people }: PreferencesPanelProps) {
  const headingId = useId();
  const listId = useId();
  const [folded, setFolded] = useRemembered(FOLD_KEYS.preferences);
  return (
    <section className="month-preferences" aria-labelledby={headingId}>
      <div className="month-panel-head">
        <h3 id={headingId}>{MONTH_SCREEN.preferences}</h3>
        <FoldButton
          folded={folded}
          onToggle={() => setFolded(!folded)}
          labelId={headingId}
          controls={folded ? undefined : listId}
        />
      </div>
      {!folded && (
        <ul id={listId} className="month-preferences-list">
          {people.map((person) => (
            <li key={person.id}>{preferenceLine(person.name, person.prefs.ratings)}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
