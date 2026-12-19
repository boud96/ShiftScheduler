import { vi } from 'vitest';
import type { AppData } from '../domain/types';
import { serialize } from '../storage/saveFile';

// A stand-in for the File System Access API (Edge, Chrome), for the tests of the storage adapter
// and of the store that drives it. A test that stubs the pickers calls `vi.unstubAllGlobals()`
// afterwards.

export type Permission = 'granted' | 'prompt' | 'denied';

/**
 * A stand-in for a FileSystemFileHandle. A test steers and reads it through `state`: the
 * permission, the file's content, what each finished write left in it, and the errors to throw.
 */
export function fakeHandle(
  name: string,
  init: { content?: string; permission?: Permission; answer?: Permission } = {},
) {
  const state = {
    content: init.content ?? '',
    permission: init.permission ?? ('granted' as Permission),
    /** What the permission becomes when the user answers a prompt. */
    answer: init.answer ?? ('granted' as Permission),
    requestError: undefined as unknown,
    writeError: undefined as unknown,
    /** The content each finished (closed) write left in the file. */
    writes: [] as string[],
    writers: [] as Array<{ abort: ReturnType<typeof vi.fn> }>,
  };
  const handle = {
    name,
    getFile: vi.fn(async () => ({ text: async () => state.content })),
    queryPermission: vi.fn(async (_options: unknown) => state.permission),
    requestPermission: vi.fn(async (_options: unknown) => {
      if (state.requestError) throw state.requestError;
      if (state.permission === 'prompt') state.permission = state.answer;
      return state.permission;
    }),
    createWritable: vi.fn(async () => {
      if (state.permission !== 'granted') throw new DOMException('Not allowed.', 'NotAllowedError');
      let pending = '';
      const writer = {
        write: vi.fn(async (data: string) => {
          if (state.writeError) throw state.writeError;
          pending += data;
        }),
        close: vi.fn(async () => {
          state.content = pending;
          state.writes.push(pending);
        }),
        abort: vi.fn(async () => undefined),
      };
      state.writers.push(writer);
      return writer;
    }),
  };
  return { handle, state };
}

export type Fake = ReturnType<typeof fakeHandle>;

/** Puts stubs for both pickers on `window`, to be taken off with `vi.unstubAllGlobals()`. */
export function stubPickers() {
  const open = vi.fn<(options?: unknown) => Promise<unknown>>();
  const save = vi.fn<(options?: unknown) => Promise<unknown>>();
  vi.stubGlobal('showOpenFilePicker', open);
  vi.stubGlobal('showSaveFilePicker', save);
  return { open, save };
}

/** A fake file holding `data`, as a save file. */
export const fileOf = (name: string, data: AppData, init: Parameters<typeof fakeHandle>[1] = {}) =>
  fakeHandle(name, { content: serialize(data), ...init });
