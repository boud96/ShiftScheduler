import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type {
  FocusEvent as ReactFocusEvent,
  KeyboardEvent as ReactKeyboardEvent,
  ReactNode,
  RefObject,
} from 'react';

/** An item of the list: what it says and what it does when it is picked. */
export interface PopupItem {
  label: string;
  /** Set as `data-code` of the item, for the styles and the tests that look for a code. */
  code?: string;
  /**
   * Whether the item is the current one of a choice, such as the type of a day. An item that has
   * it is a radio of the menu (`menuitemradio`), which a screen reader says is checked or not; one
   * without it is a plain item.
   */
  checked?: boolean;
  /** What the item does. The menu stays open: an item that is to close it calls `onClose`. */
  onPick(): void;
}

/** The items of the list, plain ones and radios, for the focus and the keys. */
const ITEMS = '[role="menuitem"], [role="menuitemradio"]';

/** The space between the anchor and its menu, and the space kept free at the edge of the window. */
const GAP = 4;
const MARGIN = 8;

/**
 * The item that the focus goes to on `key`, from item `at` (-1 if it is on none) of `count`: the
 * arrow keys step and go round, Home and End go to the first and the last. Null for any other key.
 */
function itemAfter(key: string, at: number, count: number): number | null {
  switch (key) {
    case 'ArrowDown':
      return (at + 1) % count;
    case 'ArrowUp':
      return at < 0 ? count - 1 : (at - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

interface PopupMenuProps {
  /** The element the menu belongs to: a click on it is not one outside the menu, and the focus
   * goes back. */
  anchor: RefObject<HTMLElement | null>;
  /** What the menu is called for the page's readers. */
  label: string;
  items: ReadonlyArray<PopupItem | 'separator'>;
  /** `restoreFocus`: whether the anchor is to take the focus again, as it is after the keyboard. */
  onClose(restoreFocus: boolean): void;
  /**
   * A form that takes the list's place. A function gets `place`, which puts the menu beside its
   * anchor again: a form is not the size of the list, and calls it as it appears and with each
   * change of its size (the `onResize` of the forms).
   */
  children?: ReactNode | ((place: () => void) => ReactNode);
}

/**
 * A list of items in a small window beside a button, and the forms that may take its place. It
 * sits next to the anchor, in the window, so that the scrolling box of the page does not cut it
 * off, and it closes where the page would rather not have it: on Escape and Tab, on a click
 * outside it, and when the page is resized, or scrolled so that its anchor moves; a form also
 * when the focus goes to another element. The focus goes into it, and the arrow keys, Home and End
 * move it. It stores nothing: what an item does is the item's own.
 */
export function PopupMenu({
  anchor,
  label,
  items,
  onClose,
  children,
}: PopupMenuProps) {
  const box = useRef<HTMLDivElement>(null);
  /** Where the anchor was when the menu was put beside it. */
  const placedAt = useRef<{ top: number; left: number } | null>(null);
  /**
   * Whether the main button of the mouse is down on the anchor, from its press to its release. A
   * button takes the focus when it is pressed, and for the form that is no move out of it: the
   * click on the anchor is its own, and closes the menu. See `onDialogBlur`. Only the main button
   * clicks, and a context menu takes the release of a press (the page never sees it), so no other
   * button is noted, and a context menu clears the press.
   */
  const pressingAnchor = useRef(false);

  /**
   * Puts the menu beside its anchor: below it, or above it when there is no room below, and in the
   * window at the sides. It measures the menu as it is now, so it is to be called again when the
   * menu changes its size.
   */
  const place = useCallback(() => {
    const menu = box.current;
    const button = anchor.current;
    if (menu === null || button === null) return;
    const at = button.getBoundingClientRect();
    placedAt.current = { top: at.top, left: at.left };
    const size = menu.getBoundingClientRect();
    const below = at.bottom + GAP;
    const fits = below + size.height <= window.innerHeight - MARGIN;
    const top = fits ? below : Math.max(MARGIN, at.top - GAP - size.height);
    const left = Math.max(
      MARGIN,
      Math.min(at.left, window.innerWidth - size.width - MARGIN),
    );
    menu.style.top = `${top}px`;
    menu.style.left = `${left}px`;
  }, [anchor]);

  // Before the page is painted, so that the menu is not seen where it would otherwise be. The form
  // of the note is not the size of the list, and its message makes it taller: it places itself
  // again, as it appears and with each change of the message (`DoctorForm`).
  useLayoutEffect(place, [place]);

  useEffect(() => {
    box.current
      ?.querySelector<HTMLElement>(ITEMS)
      ?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const outside = (e: MouseEvent) => {
      const target = e.target;
      if (!(target instanceof Node)) return;
      if (anchor.current?.contains(target)) {
        if (e.button === 0) pressingAnchor.current = true;
        return;
      }
      if (box.current?.contains(target)) return;
      onClose(false);
    };
    const released = () => {
      pressingAnchor.current = false;
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      onClose(true);
    };
    const resized = () => onClose(false);
    // A scroll that leaves the anchor where it was does not matter: one that began before the menu
    // opened is reported after it (a browser reports a scroll on its next frame), and the menu's
    // own scrolling is no reason to close it either.
    const scrolled = () => {
      const button = anchor.current;
      const origin = placedAt.current;
      if (button === null || origin === null) return;
      const at = button.getBoundingClientRect();
      if (
        Math.abs(at.top - origin.top) > 0.5 ||
        Math.abs(at.left - origin.left) > 0.5
      ) {
        onClose(false);
      }
    };
    // The scroll of any box on the page reaches the window while it is captured.
    document.addEventListener('mousedown', outside);
    document.addEventListener('mouseup', released);
    document.addEventListener('contextmenu', released);
    document.addEventListener('keydown', escape);
    window.addEventListener('resize', resized);
    window.addEventListener('scroll', scrolled, true);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('mouseup', released);
      document.removeEventListener('contextmenu', released);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('resize', resized);
      window.removeEventListener('scroll', scrolled, true);
    };
  }, [anchor, onClose]);

  // The focus moving to an element outside the form closes it, and stays where it went. Two moves
  // do not: one to no element, as when another window is switched to (the form is there when it is
  // back), and the one that a press of the mouse on the anchor makes, for the click that follows is
  // the anchor's own and closes the menu, and a menu closed here would be opened again by it.
  const onDialogBlur = (e: ReactFocusEvent<HTMLDivElement>) => {
    const goingTo = e.relatedTarget;
    if (!(goingTo instanceof Node) || e.currentTarget.contains(goingTo)) return;
    if (pressingAnchor.current && anchor.current?.contains(goingTo)) return;
    onClose(false);
  };

  if (children !== undefined && children !== null) {
    return (
      <div
        ref={box}
        role="dialog"
        aria-label={label}
        className="month-menu"
        onBlur={onDialogBlur}
      >
        {typeof children === 'function' ? children(place) : children}
      </div>
    );
  }

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault(); // the menu closes, and the focus is back on the anchor to go on from
      onClose(true);
      return;
    }
    const buttons = Array.from(
      box.current?.querySelectorAll<HTMLElement>(ITEMS) ?? [],
    );
    const at = buttons.indexOf(document.activeElement as HTMLElement);
    const to = itemAfter(e.key, at, buttons.length);
    if (to === null) return;
    e.preventDefault();
    buttons[to].focus();
  };

  return (
    <div
      ref={box}
      role="menu"
      aria-label={label}
      className="month-menu"
      onKeyDown={onKeyDown}
    >
      {items.map((entry, i) =>
        entry === 'separator' ? (
          <div
            key={`separator-${i}`}
            role='separator'
            className="month-menu-separator"
          />
        ) : (
          <button
            key={`${i}-${entry.label}`}
            type="button"
            role={entry.checked === undefined ? 'menuitem' : 'menuitemradio'}
            aria-checked={entry.checked}
            tabIndex={-1}
            data-code={entry.code}
            onClick={entry.onPick}
          >
            {entry.label}
          </button>
        ),
      )}
    </div>
  );
}
