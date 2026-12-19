import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { NOTE_MAX } from '../../domain/cell';
import { MONTH_SCREEN } from '../text';
import { leaveOnTab } from './leaveOnTab';

interface NoteFormProps {
  /** The note the cell has now, or null. */
  note: string | null;
  /** `Uložit poznámku`: a blank text is a request to remove the note. */
  onSave(note: string): void;
  onRemove(): void;
  /** Tab past the last control: the form is to close, and the cell is to take the focus. */
  onLeave(): void;
  /** The form is a different size now, so it is to be put beside the cell again. */
  onResize(): void;
}

/**
 * The form of a note, in the place of the menu's list: a text box of at most `NOTE_MAX`
 * characters, `Uložit poznámku` (a blank text removes the note) and, for a cell that has a note,
 * `Odebrat poznámku`.
 */
export function NoteForm(props: NoteFormProps) {
  const { note, onSave, onRemove, onLeave, onResize } = props;
  const { note: text } = MONTH_SCREEN;
  const id = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState(note ?? '');

  useEffect(() => {
    box.current?.focus({ preventScroll: true });
  }, []);

  useLayoutEffect(() => {
    onResize();
  }, [onResize]);

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); // first: the page has no form to send anywhere
    onSave(value);
  };

  return (
    <form
      className="month-doctor-form"
      noValidate
      onSubmit={submit}
      onKeyDown={(e) => leaveOnTab(e, onLeave)}
    >
      <label htmlFor={id}>{text.label}</label>
      <textarea
        id={id}
        ref={box}
        rows={4}
        maxLength={NOTE_MAX}
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <div className="month-doctor-actions">
        <button type="submit" className="button button-primary">
          {text.save}
        </button>
        {note !== null && (
          <button type="button" className="button" onClick={onRemove}>
            {text.remove}
          </button>
        )}
      </div>
    </form>
  );
}
