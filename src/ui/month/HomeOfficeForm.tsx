import { useEffect, useLayoutEffect, useRef } from 'react';
import type { HomeOffice } from '../../domain/types';
import { MONTH_SCREEN } from '../text';
import { leaveOnTab } from './leaveOnTab';

interface HomeOfficeFormProps {
  /** The home office the cell has now, or null. */
  homeOffice: HomeOffice | null;
  /** A part was pressed: it is stored, and the menu closes. */
  onPick(homeOffice: HomeOffice): void;
  onRemove(): void;
  /** Tab past the last control: the form is to close, and the cell is to take the focus. */
  onLeave(): void;
  /** The form is a different size now, so it is to be put beside the cell again. */
  onResize(): void;
}

const PARTS: readonly HomeOffice[] = ['whole', 'first', 'second'];

/**
 * The form of HO, in the place of the menu's list: a button for the whole shift and for each of
 * its halves (the stored one is pressed), and `Odebrat home office` for a cell that has it. The
 * focus goes to the stored part, or the first.
 */
export function HomeOfficeForm(props: HomeOfficeFormProps) {
  const { homeOffice, onPick, onRemove, onLeave, onResize } = props;
  const { homeOffice: text } = MONTH_SCREEN;
  const form = useRef<HTMLFormElement>(null);

  // The form is not the size of the list that it replaces: it is put beside the cell again.
  useLayoutEffect(() => {
    onResize();
  }, [onResize]);

  useEffect(() => {
    const buttons = form.current?.querySelectorAll<HTMLElement>('button[aria-pressed]');
    (buttons?.[Math.max(0, PARTS.indexOf(homeOffice ?? 'whole'))])?.focus({ preventScroll: true });
  }, [homeOffice]);

  return (
    <form
      ref={form}
      className="month-doctor-form"
      onSubmit={(e) => e.preventDefault()}
      onKeyDown={(e) => leaveOnTab(e, onLeave)}
    >
      <div className="month-doctor-actions">
        {PARTS.map((part) => (
          <button
            key={part}
            type="button"
            className="button"
            aria-pressed={homeOffice === part}
            onClick={() => onPick(part)}
          >
            {text[part]}
          </button>
        ))}
      </div>
      {homeOffice !== null && (
        <div className="month-doctor-actions">
          <button type="button" className="button" onClick={onRemove}>
            {text.remove}
          </button>
        </div>
      )}
    </form>
  );
}
