import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { DOCTOR_HOURS } from '../../domain/cell';
import { codeFromName, isShift } from '../../domain/codes';
import type { DoctorNote, StoredCell } from '../../domain/types';
import { storableNumber } from '../form';
import { MONTH_SCREEN } from '../text';
import { END_OF_DAY, inputTime, minutesOf } from './timeBox';

interface DoctorFormProps {
  /** What the cell holds: its code says whether it has a shift, or a whole day of Lékař. */
  cell: StoredCell | undefined;
  /** The part-of-a-shift note the cell has now, or null. */
  note: DoctorNote | null;
  /** The hours that a whole day takes when the cell has none of its own. */
  absenceHours: number;
  /** `Uložit lékaře` on `Celý den`, with hours that are good. */
  onSaveDay(hours: number): void;
  /** `Uložit lékaře` on `Část směny`, with times that make a note. */
  onSavePart(note: DoctorNote): void;
  onRemove(): void;
  /** Tab past the last control: the form is to close, and the cell is to take the focus. */
  onLeave(): void;
  /** The form is a different size now, so it is to be put beside the cell again. */
  onResize(): void;
}

type Mode = 'day' | 'part';

/** Whether the cell holds a shift, which a part of a shift belongs to. */
function holdsShift(cell: StoredCell | undefined): boolean {
  const code = codeFromName(cell?.code ?? '');
  return code !== null && isShift(code);
}

/**
 * The form of Lékař, in the place of the menu's list: a choice of `Celý den` (the hours of a whole
 * day at the doctor's, in place of the shift) and `Část směny` (the time the appointment starts and
 * the time it ends, a note beside the shift), then `Uložit lékaře` and, for a cell that has either,
 * `Odebrat lékaře`. It opens on `Část směny` for a cell that holds a shift or has a note, and else
 * on `Celý den`, and the focus goes to the radio that is checked. Hours must be on the steps of
 * `DOCTOR_HOURS`; a note must start before it ends. If what was typed makes neither, the form says
 * why and stores nothing. Enter in a box stores.
 */
export function DoctorForm(props: DoctorFormProps) {
  const { cell, note, absenceHours, onSaveDay, onSavePart, onRemove, onLeave, onResize } = props;
  const { doctor } = MONTH_SCREEN;
  const radioName = useId();
  const hoursId = useId();
  const fromId = useId();
  const toId = useId();
  const checked = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<Mode>(note !== null || holdsShift(cell) ? 'part' : 'day');
  const [hours, setHours] = useState(String(cell?.code === 'L' ? (cell.hours ?? absenceHours) : absenceHours));
  const [from, setFrom] = useState(note === null ? '' : inputTime(note.from));
  const [to, setTo] = useState(note === null ? '' : inputTime(note.to));
  /** What is wrong with what was sent, until one of the boxes is changed. */
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    checked.current?.focus({ preventScroll: true });
  }, []);

  // The form appears, the boxes swap and its message comes and goes: each changes its height, and a
  // form that was under the cell may no longer fit there (or one that was above it may fit under it).
  useLayoutEffect(() => {
    onResize();
  }, [mode, problem, onResize]);

  const typed = (set: (value: string) => void) => (e: ChangeEvent<HTMLInputElement>) => {
    set(e.target.value);
    setProblem(null);
  };

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); // first: the page has no form to send anywhere
    if (mode === 'day') {
      const typedHours = storableNumber(hours, DOCTOR_HOURS.min, DOCTOR_HOURS.max, DOCTOR_HOURS.step);
      if (typedHours === null) setProblem(doctor.hoursRange);
      else onSaveDay(typedHours);
      return;
    }
    const start = minutesOf(from);
    // A note that ends at the end of the day shows 23:59, and keeps its end while the box still
    // does: a note saved with no change is the note it was.
    const keepsEnd = note?.to === END_OF_DAY && to === inputTime(END_OF_DAY);
    const end = keepsEnd ? END_OF_DAY : minutesOf(to);
    if (start === null || end === null) setProblem(doctor.missing);
    else if (start >= end) setProblem(doctor.order);
    else onSavePart({ from: start, to: end });
  };

  // Tab past the last control closes the form and gives the focus to the cell, as Tab does in the
  // list. The last control is a button, so the focus on it is the place to leave from. Shift+Tab
  // is the browser's: from the checked radio it goes to the cell, and the move out of the form
  // closes it (`onDialogBlur`).
  const onKeyDown = (e: ReactKeyboardEvent<HTMLFormElement>) => {
    if (e.key !== 'Tab' || e.shiftKey) return;
    const controls = e.currentTarget.querySelectorAll<HTMLElement>('input, button');
    if (document.activeElement !== controls[controls.length - 1]) return;
    e.preventDefault();
    onLeave();
  };

  const radio = (value: Mode, label: string) => (
    <label className="month-doctor-mode">
      <input
        type="radio"
        name={radioName}
        checked={mode === value}
        ref={mode === value ? checked : undefined}
        onChange={() => {
          setMode(value);
          setProblem(null);
        }}
      />
      {label}
    </label>
  );

  const hasDoctor = note !== null || cell?.code === 'L';
  return (
    <form className="month-doctor-form" noValidate onSubmit={submit} onKeyDown={onKeyDown}>
      <div className="month-doctor-modes">
        {radio('day', doctor.wholeDay)}
        {radio('part', doctor.partDay)}
      </div>
      {mode === 'day' ? (
        <>
          <label htmlFor={hoursId}>{doctor.hours}</label>
          <input
            id={hoursId}
            type="number"
            min={DOCTOR_HOURS.min}
            max={DOCTOR_HOURS.max}
            step={DOCTOR_HOURS.step}
            value={hours}
            onChange={typed(setHours)}
          />
        </>
      ) : (
        <>
          <label htmlFor={fromId}>{doctor.from}</label>
          <input id={fromId} type="time" value={from} onChange={typed(setFrom)} />
          <label htmlFor={toId}>{doctor.to}</label>
          <input id={toId} type="time" value={to} onChange={typed(setTo)} />
        </>
      )}
      {problem !== null && (
        <p role="alert" className="month-doctor-problem">
          {problem}
        </p>
      )}
      <div className="month-doctor-actions">
        <button type="submit" className="button button-primary">
          {doctor.save}
        </button>
        {hasDoctor && (
          <button type="button" className="button" onClick={onRemove}>
            {doctor.remove}
          </button>
        )}
      </div>
    </form>
  );
}
