import { useState } from 'react';
import type { RefObject } from 'react';
import { CODE_NAMES, Code } from '../../domain/codes';
import type { CodeInt } from '../../domain/codes';
import type { DoctorNote, HomeOffice, Overtime, ShiftTime, StoredCell } from '../../domain/types';
import { MONTH_SCREEN } from '../text';
import { DoctorForm } from './DoctorForm';
import { HomeOfficeForm } from './HomeOfficeForm';
import { NoteForm } from './NoteForm';
import { OvertimeForm } from './OvertimeForm';
import { PopupMenu } from './PopupMenu';
import type { PopupItem } from './PopupMenu';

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
  /** The form that has taken the place of the list, if any. */
  const [form, setForm] = useState<'doctor' | 'overtime' | 'homeOffice' | 'note' | null>(null);

  const choose = (choice: MenuChoice) => {
    onChoose(choice);
    onClose(true);
  };

  const codeItem = (code: CodeInt): PopupItem => ({
    label: CODE_NAMES[code],
    code: CODE_NAMES[code],
    onPick: () => choose({ type: 'code', code }),
  });

  // No `choose`: these open a form, and the menu stays.
  const formItem = (
    to: 'doctor' | 'overtime' | 'homeOffice' | 'note',
    text: string,
  ): PopupItem => ({
    label: text,
    onPick: () => setForm(to),
  });

  const items: Array<PopupItem | 'separator'> = [
    ...SHIFT_CODES.map(codeItem),
    'separator',
    formItem('doctor', MONTH_SCREEN.menu.doctor),
    ...OTHER_CODES.map(codeItem),
    'separator',
    ...(shift !== null
      ? [
          formItem('overtime', MONTH_SCREEN.menu.overtime),
          formItem('homeOffice', MONTH_SCREEN.menu.homeOffice),
        ]
      : []),
    formItem('note', MONTH_SCREEN.menu.note),
    'separator',
    { label: MONTH_SCREEN.menu.clear, onPick: () => choose({ type: 'clear' }) },
  ];

  const leave = () => onClose(true);
  return (
    <PopupMenu anchor={anchor} label={label} items={items} onClose={onClose}>
      {form === null
        ? undefined
        : (place) => (
            <>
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
            </>
          )}
    </PopupMenu>
  );
}
