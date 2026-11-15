import { useEffect, useState } from 'react';
import type { ChangeEvent } from 'react';
import { THEME_SWITCH } from './text';

/** The system's theme, or one chosen over it. */
type Choice = 'system' | 'light' | 'dark';

/**
 * Where the browser keeps a chosen theme. index.html reads it before the first paint, so that a
 * page set to Tmavý does not flash light first: the two must use the same key and values.
 */
const KEY = 'shift-scheduler/theme';

/** A stored value as a choice: anything but `light` and `dark`, nothing included, is the system's. */
const asChoice = (value: string | null): Choice =>
  value === 'light' || value === 'dark' ? value : 'system';

/** The theme on the page: the one index.html put there, or the one chosen since. */
function onPage(): Choice {
  return asChoice(document.documentElement.getAttribute('data-theme'));
}

/** Puts a choice on the page; the style sheet does the rest. */
function show(choice: Choice) {
  if (choice === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', choice);
}

/** Keeps the choice for the next time the page opens. A browser that refuses just forgets it. */
function remember(choice: Choice) {
  try {
    if (choice === 'system') window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, choice);
  } catch {
    // Storage blocked, or a private window: the theme still changes, for this visit.
  }
}

/**
 * Vzhled: the page follows the light or dark of the system, unless Světlý or Tmavý is chosen. The
 * choice is all that the page keeps in the browser; the plan itself only ever goes to a file.
 */
export function ThemeSwitch() {
  const [choice, setChoice] = useState<Choice>(onPage);

  // Another copy of the page, open at the same time, shares the storage: a choice made there is
  // taken here too, so that the two do not differ until one of them is reloaded. A `null` key
  // means that the whole storage was cleared, and its `newValue` is `null` too.
  useEffect(() => {
    const follow = (event: StorageEvent) => {
      if (event.key !== KEY && event.key !== null) return;
      const next = asChoice(event.newValue);
      show(next);
      setChoice(next);
    };
    window.addEventListener('storage', follow);
    return () => window.removeEventListener('storage', follow);
  }, []);

  const change = (event: ChangeEvent<HTMLSelectElement>) => {
    const next = asChoice(event.target.value);
    show(next);
    remember(next);
    setChoice(next);
  };

  return (
    <label className="theme-switch">
      <span>{THEME_SWITCH.label}</span>
      <select value={choice} onChange={change}>
        <option value="system">{THEME_SWITCH.system}</option>
        <option value="light">{THEME_SWITCH.light}</option>
        <option value="dark">{THEME_SWITCH.dark}</option>
      </select>
    </label>
  );
}
