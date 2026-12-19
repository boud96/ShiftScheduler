import type { RefObject } from "react";
import { MONTH_SCREEN } from "../text";
import { PopupMenu } from "./PopupMenu";

/** What the menu of a day's header asks for: a type, or the calendar's own. */
export type DayTypeChoice = "weekday" | "twelve" | "calendar";

interface DayMenuProps {
  /** The button of the day's header: a click on it is not one outside the menu. */
  anchor: RefObject<HTMLElement | null>;
  /** What the menu is called for the page's readers: the day. */
  label: string;
  onChoose(choice: DayTypeChoice): void;
  /** `restoreFocus`: whether the header is to take the focus again, as it is after the keyboard. */
  onClose(restoreFocus: boolean): void;
}

/**
 * The menu of a day's header: `Všední den`, `12h den` and `Podle kalendáře`. It stores nothing: it
 * says what was chosen, and closes.
 */
export function DayMenu({ anchor, label, onChoose, onClose }: DayMenuProps) {
  const { dayType } = MONTH_SCREEN;
  const item = (choice: DayTypeChoice) => ({
    label: dayType[choice],
    onPick: () => {
      onChoose(choice);
      onClose(true);
    },
  });
  return (
    <PopupMenu
      anchor={anchor}
      label={label}
      items={[item("weekday"), item("twelve"), item("calendar")]}
      onClose={onClose}
    />
  );
}
