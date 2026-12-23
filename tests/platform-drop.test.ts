import { afterEach, describe, expect, it, vi } from 'vitest';
import { onNativeDrop } from '../src/platform/tiny';

describe('onNativeDrop', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reads accepted files, names the others, skips folders and reports unreadable paths', async () => {
    const read: string[] = [];
    let drop!: (paths: string[]) => unknown;
    vi.stubGlobal('tiny', {
      win: { onDrop: (fn: typeof drop) => ((drop = fn), () => {}) },
      files: {
        fromDrop: async (path: string) => {
          if (path.endsWith('gone.md')) throw new Error('nope');
          if (path.endsWith('folder')) return { kind: 'directory' };
          return { kind: 'file', getFile: async () => (read.push(path), new File(['x'], path.split(/[\\/]/).pop()!)) };
        },
      },
    });
    const got = vi.fn();
    onNativeDrop((name) => name.endsWith('.pdf'), got);
    await drop(['/home/a/Manuel été.pdf', 'C:\\docs\\archive.zip', '/home/a/folder', '/home/a/gone.md']);

    const [files, unreadable] = got.mock.calls[0] as [File[], string[]];
    expect(files.map((f) => [f.name, f.size])).toEqual([['Manuel été.pdf', 1], ['archive.zip', 0]]);
    expect(unreadable).toEqual(['gone.md']);
    expect(read).toEqual(['/home/a/Manuel été.pdf']);
  });
});
