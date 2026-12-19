import type { KeyboardEvent as ReactKeyboardEvent } from 'react';

/**
 * Tab past the last control of a form in the menu closes the form and gives the focus to the cell,
 * as Tab does in the list: `onLeave` is called, and the browser's move is stopped. Shift+Tab is
 * the browser's: out of the first control it goes to the cell, and the move out of the form closes
 * it (`onDialogBlur` of the menu).
 */
export function leaveOnTab(e: ReactKeyboardEvent<HTMLElement>, onLeave: () => void): void {
  if (e.key !== 'Tab' || e.shiftKey) return;
  const controls = e.currentTarget.querySelectorAll<HTMLElement>('input, textarea, button');
  if (document.activeElement !== controls[controls.length - 1]) return;
  e.preventDefault();
  onLeave();
}
