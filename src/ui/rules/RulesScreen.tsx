import { useId } from 'react';
import type { ReactNode } from 'react';
import type { Settings } from '../../domain/types';
import { DecimalField, NumberField } from '../form';
import { useApp } from '../store';
import { RULES_SCREEN } from '../text';

/** A group of controls, named for the page's readers by its heading. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  const headingId = useId();
  return (
    <section className="rules-section" aria-labelledby={headingId}>
      <h2 id={headingId}>{title}</h2>
      <div className="rules-fields">{children}</div>
    </section>
  );
}

/**
 * The rules that the team lead can change: the numbers of the rules. The checks of the Měsíc tab
 * read what is chosen here, and so would the hidden generator, which nothing in the page starts.
 */
export function RulesScreen() {
  const { data, dispatch } = useApp();
  if (data === null) return null;
  const { settings } = data;

  // A patch holds only the setting that changed. Its entries replace those of the settings, so any
  // other entry would put the value that this screen last saw over one that changed since.
  const update = (patch: Partial<Settings>) => dispatch({ type: 'updateSettings', patch });

  return (
    <div className="rules-screen">
      <Section title={RULES_SCREEN.settings}>
        <DecimalField
          label={RULES_SCREEN.weeklyRest}
          min={24}
          max={48}
          step={0.5}
          value={settings.weeklyRestHours}
          onChange={(weeklyRestHours) => update({ weeklyRestHours })}
        />
        <NumberField
          label={RULES_SCREEN.maxDaysInRow}
          min={4}
          max={7}
          value={settings.maxDaysInRow}
          onChange={(maxDaysInRow) => update({ maxDaysInRow })}
        />
        <NumberField
          label={RULES_SCREEN.minWeekendShifts}
          min={0}
          max={5}
          value={settings.minWeekendShifts}
          onChange={(minWeekendShifts) => update({ minWeekendShifts })}
        />
      </Section>
    </div>
  );
}
