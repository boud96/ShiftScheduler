import type { RefObject } from 'react';
import { MONTH_SCREEN } from '../text';
import { PopupMenu } from './PopupMenu';

/** What the menu of a day's header asks for: a type, or the calendar's own. */
export type DayTypeChoice = 'weekday' | 'twelve' | 'calendar';

interface DayMenuProps {
  /** The button of the day's header: a click on it is not one outside the menu. */
  anchor: RefObject<HTMLElement | null>;
  /** What the menu is called for the page's readers: the day. */
  label: string;
  /** The day's choice as it is stored: its own type, or `calendar` for a day that has none. */
  current: DayTypeChoice;
  onChoose(choice: DayTypeChoice): void;
  /** `restoreFocus`: whether the header is to take the focus again, as it is after the keyboard. */
  onClose(restoreFocus: boolean): void;
}

/**
 * The menu of a day's header: `Všední den`, `12h den` and `Podle kalendáře`, as radios, of which
 * the current choice is checked, so that a screen reader says which type the day has. It stores
 * nothing: it says what was chosen, and closes.
 */
export function DayMenu({ anchor, label, current, onChoose, onClose }: DayMenuProps) {
  const { dayType } = MONTH_SCREEN;
  const item = (choice: DayTypeChoice) => ({
    label: dayType[choice],
    checked: choice === current,
    onPick: () => {
      onChoose(choice);
      onClose(true);
    },
  });
  return (
    <PopupMenu
      anchor={anchor}
      label={label}
      items={[item('weekday'), item('twelve'), item('calendar')]}
      onClose={onClose}
    />
  );
}
