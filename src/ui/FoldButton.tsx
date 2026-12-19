import { useId } from 'react';
import { FOLD } from './text';

interface FoldButtonProps {
  folded: boolean;
  onToggle(): void;
  /** The id of the text that names what folds: the button's name is its own word, then this. */
  labelId: string;
  /** The id of what folds, or ids separated by spaces. */
  controls: string;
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
