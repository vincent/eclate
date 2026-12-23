/** The part of tinyjs's page API (https://tinyjs.app) this app uses. Only the desktop build reaches it. */
interface TinyFile { getFile(): Promise<File> }
interface TinyDir {
  getDirectoryHandle(name: string): Promise<TinyDir>;
  getFileHandle(name: string): Promise<TinyFile>;
}

declare const tiny: {
  api: {
    call(name: string, params?: unknown): Promise<any>;
    on(name: string, fn: (data: any) => void): () => void;
  };
  /** the app's own folder, <app data>/files */
  files: { getDirectory(): Promise<TinyDir> };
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
