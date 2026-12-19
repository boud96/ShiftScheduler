import { useId } from 'react';
import { FOLD } from './text';

interface FoldButtonProps {
  folded: boolean;
  onToggle(): void;
  /** The id of the text that names what folds: the button's name is its own word, then this. */
  labelId: string;
  /**
   * The id of what folds, or ids separated by spaces; undefined while there is nothing of the sort
   * in the page (it is folded away, or there is nothing to fold), for the attribute may name only
   * what is there.
   */
  controls: string | undefined;
}

/** Sbalit or Rozbalit: folds a part of a screen away, or opens it again. */
export function FoldButton({ folded, onToggle, labelId, controls }: FoldButtonProps) {
  const id = useId();
  return (
    <button
      type="button"
      id={id}
      className="fold-button"
      aria-expanded={!folded}
      aria-controls={controls}
      aria-labelledby={`${id} ${labelId}`}
      onClick={onToggle}
    >
      {folded ? FOLD.unfold : FOLD.fold}
    </button>
  );
}
