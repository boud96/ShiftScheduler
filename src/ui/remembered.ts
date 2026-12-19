import { useState } from 'react';

/**
 * Where the browser keeps each fold of the screens. Like the theme, a fold is a small view state
 * and not part of the plan: the plan only ever goes to a file.
 */
export const FOLD_KEYS = {
  counts: 'shift-scheduler/counts',
  checks: 'shift-scheduler/checks',
  preferences: 'shift-scheduler/preferences',
} as const;

/** What the storage holds while a part is folded; while it is open the storage holds nothing. */
const FOLDED = 'folded';

/** Whether the storage says `key` is folded. A browser that refuses to answer says it is open. */
function read(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === FOLDED;
  } catch {
    return false;
  }
}

/** Keeps the fold for the next visit. A browser that refuses just forgets it. */
function write(key: string, folded: boolean) {
  try {
    if (folded) window.localStorage.setItem(key, FOLDED);
    else window.localStorage.removeItem(key);
  } catch {
    // Storage blocked, or a private window: the part still folds, for this visit.
  }
}

/**
 * Whether a part of a screen is folded away, kept in the browser under `key`. It is open until
 * someone folds it.
 */
export function useRemembered(
  key: string,
): [folded: boolean, setFolded: (folded: boolean) => void] {
  const [folded, setState] = useState(() => read(key));
  const setFolded = (next: boolean) => {
    write(key, next);
    setState(next);
  };
  return [folded, setFolded];
}
