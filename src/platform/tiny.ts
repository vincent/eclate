/** The part of tinyjs's page API (https://tinyjs.app) this app uses. Only the desktop build reaches it. */
interface TinyFile { kind: 'file'; getFile(): Promise<File> }
interface TinyDir {
  kind: 'directory';
  getDirectoryHandle(name: string): Promise<TinyDir>;
  getFileHandle(name: string): Promise<TinyFile>;
}

declare const tiny: {
  api: {
    call(name: string, params?: unknown): Promise<any>;
    on(name: string, fn: (data: any) => void): () => void;
  };
  files: {
    /** the app's own folder, <app data>/files */
    getDirectory(): Promise<TinyDir>;
    /** a handle on a path that win.onDrop reported */
    fromDrop(path: string): Promise<TinyFile | TinyDir>;
  };
  /** files dragged onto the window, as filesystem paths */
  win: { onDrop(fn: (paths: string[]) => void): () => void };
};

export const DESKTOP = import.meta.env.MODE === 'desktop';

/** A request to the generator process (scripts/generate/host.ts), through the backend. */
export async function callHost(method: string, params?: unknown): Promise<any> {
  try { return await tiny.api.call('host', { method, params }); }
  catch (e) { throw new Error(String((e as Error)?.message ?? e)); } // the bridge rejects with a bare string
}

export const onHost = (fn: (message: any) => void): (() => void) => tiny.api.on('generate', fn);

/** Reads a file of the workspace the generator writes into. */
export async function workspaceFile(...path: string[]): Promise<File> {
  let dir = await tiny.files.getDirectory();
  for (const name of ['workspace', ...path.slice(0, -1)]) dir = await dir.getDirectoryHandle(name);
  return (await dir.getFileHandle(path[path.length - 1]!)).getFile();
}

/**
 * Files dropped on the window. The page's own drop event can't be used: WebKitGTK hands it no
 * files. Names `accept` rejects arrive empty, without being read. Folders are skipped.
 */
export function onNativeDrop(accept: (name: string) => boolean, fn: (files: File[], unreadable: string[]) => void): () => void {
  return tiny.win.onDrop(async (paths) => {
    const unreadable: string[] = [];
    const files = await Promise.all(paths.map(async (path) => {
      const name = path.split(/[\\/]/).pop()!;
      try {
        const handle = await tiny.files.fromDrop(path);
        if (handle.kind !== 'file') return null;
        return accept(name) ? await handle.getFile() : new File([], name);
      } catch {
        unreadable.push(name);
        return null;
      }
    }));
    fn(files.filter((f) => f !== null), unreadable);
  });
}
