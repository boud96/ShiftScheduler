import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { MINUTES_PER_DAY } from '../../domain/calendar';
import { overtimeSide } from '../../domain/cell';
import type { Overtime, ShiftTime } from '../../domain/types';
import { MONTH_SCREEN } from '../text';
import { leaveOnTab } from './leaveOnTab';
import { inputTime, minutesOf } from './timeBox';

interface OvertimeFormProps {
  /** The times of the cell's shift: a P may not overlap them. */
  shift: ShiftTime;
  /** The P the cell has now, or null. */
  overtime: Overtime | null;
  onSave(overtime: Overtime): void;
  onRemove(): void;
  /** Tab past the last control: the form is to close, and the cell is to take the focus. */
  onLeave(): void;
  /** The form is a different size now, so it is to be put beside the cell again. */
  onResize(): void;
}

/** The step of the time boxes, in seconds: 15 minutes. */
const STEP = 900;

/** The `HH:MM` of a stored time: a P that ends at midnight (1440) shows as 00:00. */
function boxTime(minutes: number): string {
  return inputTime(minutes % MINUTES_PER_DAY);
}

/**
 * The form of P, in the place of the menu's list: `od` and `do` in steps of 15 minutes, `Uložit
 * přesčas` and, for a cell that has a P, `Odebrat přesčas`. A `do` of 00:00 is the end of the day
 * (R27). If what was typed is no P that the cell's shift allows, the form says why and stores
 * nothing: a time missing, `od` not before `do`, a time off the quarter hours, or a P that
 * overlaps the shift.
 */
export function OvertimeForm(props: OvertimeFormProps) {
  const { shift, overtime, onSave, onRemove, onLeave, onResize } = props;
  const { overtime: text, doctor } = MONTH_SCREEN;
  const fromId = useId();
  const toId = useId();
  const first = useRef<HTMLInputElement>(null);
  const [from, setFrom] = useState(overtime === null ? '' : boxTime(overtime.from));
  const [to, setTo] = useState(overtime === null ? '' : boxTime(overtime.to));
  /** What is wrong with what was sent, until one of the boxes is changed. */
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    first.current?.focus({ preventScroll: true });
  }, []);

  // Its message comes and goes, and changes the height of the form.
  useLayoutEffect(() => {
    onResize();
  }, [problem, onResize]);

  const typed = (set: (value: string) => void) => (e: ChangeEvent<HTMLInputElement>) => {
    set(e.target.value);
    setProblem(null);
  };

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); // first: the page has no form to send anywhere
    const start = minutesOf(from);
    const typedEnd = minutesOf(to);
    const end = typedEnd === 0 ? MINUTES_PER_DAY : typedEnd;
    if (start === null || end === null) return setProblem(doctor.missing);
    if (start >= end) return setProblem(doctor.order);
    if (start % 15 !== 0 || end % 15 !== 0) return setProblem(text.quarters);
    const p = { from: start, to: end };
    if (overtimeSide(shift, p) === null) return setProblem(text.overlap);
    onSave(p);
  };

  return (
    <form
      className="month-doctor-form"
      noValidate
      onSubmit={submit}
      onKeyDown={(e) => leaveOnTab(e, onLeave)}
    >
      <label htmlFor={fromId}>{text.from}</label>
      <input
        id={fromId}
        ref={first}
        type="time"
        step={STEP}
        value={from}
        onChange={typed(setFrom)}
      />
      <label htmlFor={toId}>{text.to}</label>
      <input id={toId} type="time" step={STEP} value={to} onChange={typed(setTo)} />
      {problem !== null && (
        <p role="alert" className="month-doctor-problem">
          {problem}
        </p>
      )}
      <div className="month-doctor-actions">
        <button type="submit" className="button button-primary">
          {text.save}
        </button>
        {overtime !== null && (
          <button type="button" className="button" onClick={onRemove}>
            {text.remove}
          </button>
        )}
      </div>
    </form>
  );
}
