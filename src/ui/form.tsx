import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { fmtH } from '../domain/format';
import type { ISODate } from '../domain/types';
import type { Choice } from './text';

// The pieces that the forms of the Team and the Rules screens are made of.

/** A plain number: digits, and digits after a point. No sign, no exponent, nothing to the side. */
const PLAIN_NUMBER = /^\d+(\.\d+)?$/;

/**
 * The number that the text is, if it may be stored: a plain number within `min` and `max` that
 * lies on the step, counted from `min`. Otherwise null. The count of steps has to be exactly a
 * whole number: a number a hair off the step is not on it. So the step has to be one that a
 * binary number holds exactly (1, 0.5, 0.25): the division by a step of 0.1 is not exact, and a
 * good number such as 0.3 would be refused.
 */
export function storableNumber(
  text: string,
  min: number,
  max: number,
  step: number,
): number | null {
  if (!PLAIN_NUMBER.test(text)) return null;
  const n = Number(text);
  if (n < min || n > max) return null;
  const steps = (n - min) / step;
  return steps === Math.round(steps) ? n : null;
}

/**
 * `storableNumber` for a box that takes a number with a decimal part, typed with a comma or a
 * point as the decimal mark: `35,5` and `35.5` are both 35.5, whatever the browser's language.
 * The boxes of `Týdenní odpočinek (h)` and of Lékař's `Hodiny` read their text with it.
 */
export function storableDecimal(
  text: string,
  min: number,
  max: number,
  step: number,
): number | null {
  return storableNumber(text.replace(',', '.'), min, max, step);
}

/**
 * A box with its label above it. The label points at the box by its id and does not wrap it: the
 * text of a label that wraps a select includes all its options, and the label of a box is to be
 * the label alone, for the page's readers and for the tests that find a box by it.
 */
export function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="form-field">
      <label className="form-field-label" htmlFor={id}>
        {label}
      </label>
      {children(id)}
    </div>
  );
}

/** The value of an option in the page, which holds text only: `null` is the empty text. */
const keyOf = (value: string | number | null): string => (value === null ? '' : String(value));

export function ChoiceSelect<T extends string | number | null>(props: {
  label: string;
  value: T;
  choices: readonly Choice<T>[];
  onChange: (value: T) => void;
}) {
  const { label, value, choices, onChange } = props;
  return (
    <Field label={label}>
      {(id) => (
        <select
          id={id}
          value={keyOf(value)}
          onChange={(e) => {
            const picked = choices.find((choice) => keyOf(choice.value) === e.target.value);
            if (picked !== undefined) onChange(picked.value);
          }}
        >
          {choices.map((choice) => (
            <option key={keyOf(choice.value)} value={keyOf(choice.value)}>
              {choice.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

/** The text that a number box holds for a stored number: empty while there is none. */
const textOf = (value: number | null): string => (value === null ? '' : String(value));

interface NumberBoxProps {
  label: string;
  /** The stored number; null where there is none, in a box that may be empty. */
  value: number | null;
  min: number;
  /** Undefined: no limit, but the number has to be one that stays exact. */
  max: number | undefined;
  step: number;
  /** Stores a number that is good and is not the one stored. */
  onNumber: (value: number) => void;
}

/**
 * The box of `NumberField`. What is typed stays in the box as it is, even while it is no
 * number yet (the box is empty, a minus sign): only a number that is good is stored, and when the
 * box is left it shows the number that is stored. A number is good when it is within `min` and
 * `max` and on the step: with a step of 0.5 a half is good, with a step of 1 only a whole number
 * is.
 */
function NumberBox(props: NumberBoxProps) {
  const { label, value, min, max, step, onNumber } = props;
  const limit = max ?? Number.MAX_SAFE_INTEGER; // beyond it a number cannot be exact
  const [text, setText] = useState(textOf(value));
  const [shown, setShown] = useState(value);
  if (value !== shown) {
    // The number changed other than by typing here, e.g. another plan was opened.
    setShown(value);
    setText(textOf(value));
  }
  return (
    <Field label={label}>
      {(id) => (
        <input
          id={id}
          type="number"
          min={min}
          max={max}
          step={step}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (e.target.value === '') return; // an empty box stores nothing
            const typed = storableNumber(e.target.value, min, limit, step);
            if (typed !== null && typed !== value) onNumber(typed);
          }}
          onBlur={(e) => {
            setText(textOf(value));
            // A box that holds a letter has '' for its text. Where the text is '' already nothing
            // is drawn again, and the letter would stay: the box is told.
            if (e.target.validity.badInput) e.target.value = textOf(value);
          }}
        />
      )}
    </Field>
  );
}

interface NumberFieldProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  /** The least number the box takes, 0 or more: the box takes no minus sign. Default 0. */
  min?: number;
  /** The most it takes. Default: no limit, but the number has to be one that stays exact. */
  max?: number;
  /**
   * The distance between the numbers it takes, counted from `min`. Default 1: whole numbers. A
   * number a hair off the step is not taken. It has to be a step that a binary number holds
   * exactly: 1, 0.5, 0.25.
   */
  step?: number;
}

/**
 * A number in a range, by default a whole number of at least 0. An empty box stores nothing: the
 * stored number stays, and the box shows it again when it is left.
 */
export function NumberField(props: NumberFieldProps) {
  const { label, value, onChange, min = 0, max, step = 1 } = props;
  return (
    <NumberBox label={label} value={value} min={min} max={max} step={step} onNumber={onChange} />
  );
}

interface DecimalFieldProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  /** As in `NumberField`: a step that a binary number holds exactly, such as 0.5. */
  step: number;
}

/**
 * A number with a decimal part, such as the hours of `Týdenní odpočinek (h)`. It is a text box with
 * a decimal keyboard, as Lékař's `Hodiny` is, not a number box: a number box reads a comma by the
 * browser's own language, and in an English browser `35,5` became 35 without a word. It takes a
 * comma or a point (`storableDecimal`) and shows the stored number with a comma. What is typed
 * stays in the box as it is: only a number that is good is stored, and when the box is left it
 * shows the number that is stored.
 */
export function DecimalField({ label, value, onChange, min, max, step }: DecimalFieldProps) {
  const [text, setText] = useState(fmtH(value));
  /** The stored number that the box last showed or stored itself. */
  const [shown, setShown] = useState(value);
  if (value !== shown) {
    // The number changed other than by typing here, e.g. another plan was opened.
    setShown(value);
    setText(fmtH(value));
  }
  return (
    <Field label={label}>
      {(id) => (
        <input
          id={id}
          type="text"
          inputMode="decimal"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            const typed = storableDecimal(e.target.value, min, max, step);
            if (typed === null || typed === value) return;
            setShown(typed); // what is typed stays as it is: `36.5` does not turn into `36,5` yet
            onChange(typed);
          }}
          onBlur={() => setText(fmtH(value))}
        />
      )}
    </Field>
  );
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The stored date for what a date box holds: null when it is empty, never an empty text. Undefined
 * when it holds anything but `YYYY-MM-DD` (a browser lets a year have more than four digits): that
 * is not to be stored, and clearing the date instead would drop it unseen.
 */
function storedDate(text: string): ISODate | null | undefined {
  if (text === '') return null;
  return ISO_DATE.test(text) ? text : undefined;
}

interface DateFieldProps {
  label: string;
  /** The stored date; null where there is none, and the box is empty. */
  value: ISODate | null;
  /** Stores a date that is not the one stored, or null for a box that is emptied. */
  onChange: (value: ISODate | null) => void;
}

/**
 * A date that may be left out, such as the last day a person is in the team. What is typed stays
 * in the box as it is: only a whole date is stored, and when the box is left it shows the date that
 * is stored.
 *
 * A browser gives the empty text for a box that holds only some parts of a date (the year deleted
 * to type it again), and says so in `validity.badInput`. That box is not empty, so it stores
 * nothing: else the date would be gone while the box still shows most of it. Chromium sends a
 * change when the first part of a date is deleted and none for the parts after it, so a box that
 * is emptied part by part only says so when it is left: then it stores null.
 */
export function DateField({ label, value, onChange }: DateFieldProps) {
  const [text, setText] = useState(value ?? '');
  const [shown, setShown] = useState(value);
  if (value !== shown) {
    // The date changed other than by typing here, e.g. another plan was opened.
    setShown(value);
    setText(value ?? '');
  }
  return (
    <Field label={label}>
      {(id) => (
        <input
          id={id}
          type="date"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (e.target.validity.badInput) return; // typed in part: no date, and not empty
            const date = storedDate(e.target.value);
            if (date !== undefined && date !== value) onChange(date);
          }}
          onBlur={(e) => {
            const box = e.target;
            if (box.validity.badInput) {
              // Where the text is the stored one already, nothing is drawn again and the parts
              // would stay: the box is told.
              box.value = value ?? '';
              setText(value ?? '');
            } else if (box.value === '' && value !== null) {
              onChange(null); // emptied part by part
            } else {
              setText(value ?? '');
            }
          }}
        />
      )}
    </Field>
  );
}
