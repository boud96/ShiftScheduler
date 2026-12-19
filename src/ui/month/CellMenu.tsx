import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type {
  FocusEvent as ReactFocusEvent,
  KeyboardEvent as ReactKeyboardEvent,
  RefObject,
} from 'react';
import { CODE_NAMES, Code } from '../../domain/codes';
import type { CodeInt } from '../../domain/codes';
import type { DoctorNote, HomeOffice, Overtime, ShiftTime, StoredCell } from '../../domain/types';
import { MONTH_SCREEN } from '../text';
import { DoctorForm } from './DoctorForm';
import { HomeOfficeForm } from './HomeOfficeForm';
import { NoteForm } from './NoteForm';
import { OvertimeForm } from './OvertimeForm';

/** What an item of the menu asks for. */
export type MenuChoice =
  | { type: 'code'; code: CodeInt }
  | { type: 'clear' }
  /** A whole day of Lékař (code L) with these hours, in place of what the cell holds. */
  | { type: 'doctorDay'; hours: number }
  /** Lékař for a part of a shift: a note beside the cell's code. */
  | { type: 'doctorPart'; note: DoctorNote }
  /** Whichever Lékař the cell has: the L, and the note. */
  | { type: 'doctorRemove' }
  /** The P of the cell's shift, or null to remove it. */
  | { type: 'overtime'; overtime: Overtime | null }
  | { type: 'homeOffice'; homeOffice: HomeOffice | null }
  /** The cell's note; a blank text or null removes it. */
  | { type: 'note'; note: string | null };

/** The codes of the menu's groups, in the order they are offered on every day. */
const SHIFT_CODES: readonly CodeInt[] = [
  Code.R1,
  Code.R2,
  Code.O20,
  Code.O,
  Code.N,
  Code.R12,
  Code.N12,
];
/** After `Lékař…`: the absences, x and the requests. */
const OTHER_CODES: readonly CodeInt[] = [Code.NEM, Code.X, Code.OP, Code.DOV, Code.MD];

/** The space between the cell and its menu, and the space kept free at the edge of the window. */
const GAP = 4;
const MARGIN = 8;

/**
 * The item that the focus goes to on `key`, from item `at` (-1 if it is on none) of `count`: the
 * arrow keys step and go round, Home and End go to the first and the last. Null for any other key.
 */
function itemAfter(key: string, at: number, count: number): number | null {
  switch (key) {
    case 'ArrowDown':
      return (at + 1) % count;
    case 'ArrowUp':
      return at < 0 ? count - 1 : (at - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

interface CellMenuProps {
  /** The button of the cell: a click on it is not one outside the menu, and the focus goes back. */
  anchor: RefObject<HTMLElement | null>;
  /** What the menu is called for the page's readers: the person and the day. */
  label: string;
  /** What the cell holds: the form of Lékař reads its hours and its code from it. */
  cell: StoredCell | undefined;
  /** The hours of a whole day at the doctor's when the cell has none of its own. */
  absenceHours: number;
  /** The part-of-a-shift note of the cell, if it has one: it fills the form, and is removed there. */
  doctor: DoctorNote | null;
  /** The times of the cell's shift, or null when its code is no shift: P and HO need one. */
  shift: ShiftTime | null;
  onChoose(choice: MenuChoice): void;
  /** `restoreFocus`: whether the cell is to take the focus again, as it is after the keyboard. */
  onClose(restoreFocus: boolean): void;
}

/**
 * The menu of a cell: every code, whatever the day, then `Lékař…`, the absences and x, and
 * `Poznámka…` (and `Přesčas…` and `Home office…` on a shift), and `Vymazat`, in groups with a
 * separator between. `Lékař…`, `Přesčas…`, `Home office…` and `Poznámka…` swap the list for their
 * form (`DoctorForm`, `OvertimeForm`, `HomeOfficeForm`, `NoteForm`), which is put beside the cell
 * again as it appears (`onResize`). It sits next to the cell, in the window, so that the scrolling
 * box of the grid does not cut it off, and it closes where the page would rather not have it: on
 * Escape and Tab, on a click outside it, and when the page is resized, or scrolled so that its
 * cell moves; a form also when the focus goes to another element. The focus
 * goes into it, and the arrow keys move it. It does not store anything: it says what was chosen.
 */
export function CellMenu(props: CellMenuProps) {
  const { anchor, label, cell, absenceHours, doctor, shift, onChoose, onClose } = props;
  const box = useRef<HTMLDivElement>(null);
  /** Where the cell was when the menu was put beside it. */
  const placedAt = useRef<{ top: number; left: number } | null>(null);
  /**
   * Whether the main button of the mouse is down on the cell, from its press to its release. A
   * button takes the focus when it is pressed, and for the form that is no move out of it: the
   * click on the cell is the cell's own, and closes the menu (`onCell`). See `onDialogBlur`. Only
   * the main button clicks, and a context menu takes the release of a press (the page never sees
   * it), so no other button is noted, and a context menu clears the press.
   */
  const pressingCell = useRef(false);
  /** The form that has taken the place of the list, if any. */
  const [form, setForm] = useState<'doctor' | 'overtime' | 'homeOffice' | 'note' | null>(null);

  /**
   * Puts the menu beside its cell: below it, or above it when there is no room below, and in the
   * window at the sides. It measures the menu as it is now, so it is to be called again when the
   * menu changes its size.
   */
  const place = useCallback(() => {
    const menu = box.current;
    const cell = anchor.current;
    if (menu === null || cell === null) return;
    const at = cell.getBoundingClientRect();
    placedAt.current = { top: at.top, left: at.left };
    const size = menu.getBoundingClientRect();
    const below = at.bottom + GAP;
    const fits = below + size.height <= window.innerHeight - MARGIN;
    const top = fits ? below : Math.max(MARGIN, at.top - GAP - size.height);
    const left = Math.max(MARGIN, Math.min(at.left, window.innerWidth - size.width - MARGIN));
    menu.style.top = `${top}px`;
    menu.style.left = `${left}px`;
  }, [anchor]);

  // Before the page is painted, so that the menu is not seen where it would otherwise be. The form
  // of the note is not the size of the list, and its message makes it taller: it places itself
  // again, as it appears and with each change of the message (`DoctorForm`).
  useLayoutEffect(place, [place]);

  useEffect(() => {
    box.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const outside = (e: MouseEvent) => {
      const target = e.target;
      if (!(target instanceof Node)) return;
      if (anchor.current?.contains(target)) {
        if (e.button === 0) pressingCell.current = true;
        return;
      }
      if (box.current?.contains(target)) return;
      onClose(false);
    };
    const released = () => {
      pressingCell.current = false;
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      onClose(true);
    };
    const resized = () => onClose(false);
    // A scroll that leaves the cell where it was does not matter: one that began before the menu
    // opened is reported after it (a browser reports a scroll on its next frame), and the menu's
    // own scrolling is no reason to close it either.
    const scrolled = () => {
      const cell = anchor.current;
      const origin = placedAt.current;
      if (cell === null || origin === null) return;
      const at = cell.getBoundingClientRect();
      if (Math.abs(at.top - origin.top) > 0.5 || Math.abs(at.left - origin.left) > 0.5) {
        onClose(false);
      }
    };
    // The scroll of any box on the page reaches the window while it is captured.
    document.addEventListener('mousedown', outside);
    document.addEventListener('mouseup', released);
    document.addEventListener('contextmenu', released);
    document.addEventListener('keydown', escape);
    window.addEventListener('resize', resized);
    window.addEventListener('scroll', scrolled, true);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('mouseup', released);
      document.removeEventListener('contextmenu', released);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('resize', resized);
      window.removeEventListener('scroll', scrolled, true);
    };
  }, [anchor, onClose]);

  const choose = (choice: MenuChoice) => {
    onChoose(choice);
    onClose(true);
  };

  // The focus moving to an element outside the form closes it, and stays where it went. Two moves
  // do not: one to no element, as when another window is switched to (the form is there when it is
  // back), and the one that a press of the mouse on the cell makes, for the click that follows is
  // the cell's own and closes the menu, and a menu closed here would be opened again by it.
  const onDialogBlur = (e: ReactFocusEvent<HTMLDivElement>) => {
    const goingTo = e.relatedTarget;
    if (!(goingTo instanceof Node) || e.currentTarget.contains(goingTo)) return;
    if (pressingCell.current && anchor.current?.contains(goingTo)) return;
    onClose(false);
  };

  if (form !== null) {
    const leave = () => onClose(true);
    return (
      <div ref={box} role="dialog" aria-label={label} className="month-menu" onBlur={onDialogBlur}>
        {form === 'doctor' && (
          <DoctorForm
            cell={cell}
            note={doctor}
            absenceHours={absenceHours}
            onSaveDay={(hours) => choose({ type: 'doctorDay', hours })}
            onSavePart={(note) => choose({ type: 'doctorPart', note })}
            onRemove={() => choose({ type: 'doctorRemove' })}
            onLeave={leave}
            onResize={place}
          />
        )}
        {form === 'overtime' && shift !== null && (
          <OvertimeForm
            shift={shift}
            overtime={cell?.overtime ?? null}
            onSave={(overtime) => choose({ type: 'overtime', overtime })}
            onRemove={() => choose({ type: 'overtime', overtime: null })}
            onLeave={leave}
            onResize={place}
          />
        )}
        {form === 'homeOffice' && (
          <HomeOfficeForm
            homeOffice={cell?.homeOffice ?? null}
            onPick={(homeOffice) => choose({ type: 'homeOffice', homeOffice })}
            onRemove={() => choose({ type: 'homeOffice', homeOffice: null })}
            onLeave={leave}
            onResize={place}
          />
        )}
        {form === 'note' && (
          <NoteForm
            note={cell?.note ?? null}
            onSave={(note) => choose({ type: 'note', note })}
            onRemove={() => choose({ type: 'note', note: null })}
            onLeave={leave}
            onResize={place}
          />
        )}
      </div>
    );
  }

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault(); // the menu closes, and the focus is back on the cell to go on from
      onClose(true);
      return;
    }
    const items = Array.from(box.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const at = items.indexOf(document.activeElement as HTMLElement);
    const to = itemAfter(e.key, at, items.length);
    if (to === null) return;
    e.preventDefault();
    items[to].focus();
  };

  const codeItem = (code: CodeInt) => (
    <button
      key={code}
      type="button"
      role="menuitem"
      tabIndex={-1}
      data-code={CODE_NAMES[code]}
      onClick={() => choose({ type: 'code', code })}
    >
      {CODE_NAMES[code]}
    </button>
  );

  // No `choose`: these open a form, and the menu stays.
  const formItem = (to: 'doctor' | 'overtime' | 'homeOffice' | 'note', text: string) => (
    <button type="button" role="menuitem" tabIndex={-1} onClick={() => setForm(to)}>
      {text}
    </button>
  );

  const separator = <div role="separator" className="month-menu-separator" />;
  return (
    <div ref={box} role="menu" aria-label={label} className="month-menu" onKeyDown={onKeyDown}>
      {SHIFT_CODES.map(codeItem)}
      {separator}
      {formItem('doctor', MONTH_SCREEN.menu.doctor)}
      {OTHER_CODES.map(codeItem)}
      {separator}
      {shift !== null && formItem('overtime', MONTH_SCREEN.menu.overtime)}
      {shift !== null && formItem('homeOffice', MONTH_SCREEN.menu.homeOffice)}
      {formItem('note', MONTH_SCREEN.menu.note)}
      {separator}
      <button
        type="button"
        role="menuitem"
        tabIndex={-1}
        onClick={() => choose({ type: 'clear' })}
      >
        {MONTH_SCREEN.menu.clear}
      </button>
    </div>
  );
}
