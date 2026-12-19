// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { FOLD_KEYS, useRemembered } from './remembered';

// A warning from React would end up in the output: the tests fail on it.
let errors: MockInstance;

beforeEach(() => {
  errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  const calls = [...errors.mock.calls];
  vi.restoreAllMocks();
  localStorage.clear();
  expect(calls).toEqual([]);
});

describe('useRemembered', () => {
  it('is open until folded, and keeps the fold under its key', () => {
    const { result, unmount } = renderHook(() => useRemembered(FOLD_KEYS.checks));
    expect(result.current[0]).toBe(false);
    act(() => result.current[1](true));
    expect(result.current[0]).toBe(true);
    expect(localStorage.getItem('shift-scheduler/checks')).toBe('folded');
    unmount();
    expect(renderHook(() => useRemembered(FOLD_KEYS.checks)).result.current[0]).toBe(true);
    expect(renderHook(() => useRemembered(FOLD_KEYS.counts)).result.current[0]).toBe(false);
  });

  it('keeps nothing while open', () => {
    const { result } = renderHook(() => useRemembered(FOLD_KEYS.counts));
    act(() => result.current[1](true));
    act(() => result.current[1](false));
    expect(result.current[0]).toBe(false);
    expect(localStorage.getItem('shift-scheduler/counts')).toBeNull();
  });

  it('names the three folds', () => {
    expect(FOLD_KEYS).toEqual({
      counts: 'shift-scheduler/counts',
      checks: 'shift-scheduler/checks',
      preferences: 'shift-scheduler/preferences',
    });
  });

  it('still folds and unfolds for the visit when the storage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { result } = renderHook(() => useRemembered(FOLD_KEYS.counts));
    expect(result.current[0]).toBe(false);
    act(() => result.current[1](true));
    expect(result.current[0]).toBe(true);
    act(() => result.current[1](false));
    expect(result.current[0]).toBe(false);
  });
});
