// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { AppProvider } from './store';
import { ThemeSwitch } from './ThemeSwitch';
import { memoryStorage } from '../storage/adapter';
import { inProcessRunner } from '../worker/runner';
import { TAB_PANEL_SOON } from './text';

/** Where the browser keeps the choice. index.html reads it before the first paint. */
const KEY = 'shift-scheduler/theme';

const page = document.documentElement;
const vzhled = () => screen.getByRole('combobox', { name: 'Vzhled' });

beforeEach(() => {
  localStorage.clear();
  page.removeAttribute('data-theme');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the Vzhled switch', () => {
  it('follows the system while nothing is chosen', () => {
    render(<ThemeSwitch />);
    expect(vzhled()).toHaveDisplayValue('Podle systému');
    expect(page).not.toHaveAttribute('data-theme');
  });

  it('puts Tmavý and Světlý on the page, and remembers each', async () => {
    render(<ThemeSwitch />);
    await userEvent.selectOptions(vzhled(), 'Tmavý');
    expect(page).toHaveAttribute('data-theme', 'dark');
    expect(localStorage.getItem(KEY)).toBe('dark');
    await userEvent.selectOptions(vzhled(), 'Světlý');
    expect(page).toHaveAttribute('data-theme', 'light');
    expect(localStorage.getItem(KEY)).toBe('light');
  });

  it('follows the system again after Podle systému, and forgets the choice', async () => {
    page.setAttribute('data-theme', 'dark');
    localStorage.setItem(KEY, 'dark');
    render(<ThemeSwitch />);
    await userEvent.selectOptions(vzhled(), 'Podle systému');
    expect(page).not.toHaveAttribute('data-theme');
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('shows the theme that the page opened with', () => {
    // index.html puts a stored choice on the page before the first paint: the switch reads that.
    page.setAttribute('data-theme', 'light');
    render(<ThemeSwitch />);
    expect(vzhled()).toHaveDisplayValue('Světlý');
  });

  it('switches all the same when the browser refuses to keep the choice', async () => {
    // As a browser does that blocks the data of sites: the storage itself cannot be reached.
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    });
    render(<ThemeSwitch />);
    await userEvent.selectOptions(vzhled(), 'Tmavý');
    expect(page).toHaveAttribute('data-theme', 'dark');
    expect(vzhled()).toHaveDisplayValue('Tmavý');
    await userEvent.selectOptions(vzhled(), 'Podle systému');
    expect(page).not.toHaveAttribute('data-theme');
  });

  it('is read back by the first script of the page, which applies it before the first paint', async () => {
    // index.html keeps its own copy of the key and the values, since it runs before this code
    // loads. Here its script runs on what the switch stored, as at the next visit.
    const html = readFileSync(join(import.meta.dirname, '../../index.html'), 'utf8');
    const firstScript = new Function(/<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '');
    render(<ThemeSwitch />);
    for (const [label, theme] of [['Tmavý', 'dark'], ['Světlý', 'light']] as const) {
      await userEvent.selectOptions(vzhled(), label);
      page.removeAttribute('data-theme'); // the next visit starts with nothing on the page
      firstScript();
      expect(page).toHaveAttribute('data-theme', theme);
    }
    await userEvent.selectOptions(vzhled(), 'Podle systému');
    page.removeAttribute('data-theme');
    firstScript();
    expect(page).not.toHaveAttribute('data-theme');
  });

  it('follows a choice made in another copy of the page that is open', () => {
    render(<ThemeSwitch />);
    // What the browser tells a page when another one changes the storage they share.
    const elsewhere = (key: string | null, newValue: string | null) =>
      act(() => {
        window.dispatchEvent(new StorageEvent('storage', { key, newValue }));
      });

    elsewhere(KEY, 'dark');
    expect(page).toHaveAttribute('data-theme', 'dark');
    expect(vzhled()).toHaveDisplayValue('Tmavý');
    elsewhere('some-other-key', 'light'); // not the theme's: nothing changes
    expect(vzhled()).toHaveDisplayValue('Tmavý');
    elsewhere(KEY, null); // Podle systému there
    expect(page).not.toHaveAttribute('data-theme');
    expect(vzhled()).toHaveDisplayValue('Podle systému');
    elsewhere(KEY, 'light');
    elsewhere(null, null); // the whole storage cleared
    expect(page).not.toHaveAttribute('data-theme');
    expect(vzhled()).toHaveDisplayValue('Podle systému');
  });

  it('is on the page that shows when the plan cannot be drawn', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {}); // React reports the caught error
    const stub = () => <p>{TAB_PANEL_SOON}</p>;
    const broken = () => {
      throw new Error('A screen that cannot be drawn.');
    };
    render(
      <AppProvider storage={memoryStorage()} runner={inProcessRunner}>
        <App screens={{ month: broken, team: stub, rules: stub }} />
      </AppProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Začít nový' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Plán se nepodařilo zobrazit.');
    expect(within(screen.getByRole('alert')).getByRole('combobox', { name: 'Vzhled' })).toBeVisible();
  });

  it('is on the start screen, and in the head of the page once a plan is open', async () => {
    const stub = () => <p>{TAB_PANEL_SOON}</p>;
    render(
      <AppProvider storage={memoryStorage()} runner={inProcessRunner}>
        <App screens={{ month: stub, team: stub, rules: stub }} />
      </AppProvider>,
    );
    expect(vzhled()).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Začít nový' }));
    const head = screen.getByRole('banner');
    expect(within(head).getByRole('combobox', { name: 'Vzhled' })).toBeVisible();
  });
});
