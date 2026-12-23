/**
 * Backend of the desktop app, run by tinyjs on txiki.js (no node). It only finds node, claude and
 * blender and relays the page's requests to the generator process (scripts/generate/host.ts).
 * Optional <app data>/config.json: { "node": "/path", "claude": "/path", "blender": "/path" }.
 */
interface Child { stdin: WritableStream<Uint8Array>; stdout: AsyncIterable<Uint8Array>; kill(): void; wait(): Promise<unknown> }
declare const tjs: {
  env: Record<string, string>;
  stat(path: string): Promise<{ isFile: boolean }>;
  readFile(path: string): Promise<Uint8Array>;
  readDir(path: string): Promise<AsyncIterable<{ name: string }>>;
  spawn(args: string[], opts: object): Child;
};
interface App {
  paths(): Promise<{ data: string; home: string; resources: string }>;
  push(name: string, data: unknown): void;
  spawnHidden(args: string[], opts: object): Child;
}

const TOOLS = ['node', 'claude', 'blender'] as const;
type Tool = (typeof TOOLS)[number];

const windows = () => tjs.env.OS === 'Windows_NT';
const dirname = (file: string) => file.replace(/[\\/][^\\/]*$/, '');

async function find(name: string, dirs: string[]): Promise<string | undefined> {
  for (const dir of dirs) {
    const file = windows() ? `${dir}\\${name}.exe` : `${dir}/${name}`;
    try { if ((await tjs.stat(file)).isFile) return file; } catch { /* not there */ }
  }
  return undefined;
}

/** Where the tools usually are when the PATH of a GUI-launched app misses them. */
async function usualDirs(home: string): Promise<string[]> {
  if (!windows()) return [`${home}/.local/bin`, '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/snap/bin', '/Applications/Blender.app/Contents/MacOS'];
  const programs = tjs.env.ProgramFiles ?? 'C:\\Program Files';
  const blenders: string[] = [];
  try {
    for await (const e of await tjs.readDir(`${programs}\\Blender Foundation`)) blenders.push(e.name);
  } catch { /* no Blender installed there */ }
  blenders.sort((a, b) => b.localeCompare(a, 'en', { numeric: true })); // newest first
  return [`${home}\\.local\\bin`, `${programs}\\nodejs`, ...blenders.map((b) => `${programs}\\Blender Foundation\\${b}`)];
}

/** PATH as the user's terminal sees it (macOS, Linux): version managers set it in the shell's rc files. */
async function shellPath(): Promise<string[]> {
  try {
    const child = tjs.spawn([tjs.env.SHELL || '/bin/sh', '-ilc', 'printf "\\n__PATH__%s\\n" "$PATH"'], { stdin: 'ignore', stdout: 'pipe', stderr: 'ignore' });
    const timer = setTimeout(() => child.kill(), 5000);
    const decoder = new TextDecoder();
    let out = '';
    for await (const chunk of child.stdout) out += decoder.decode(chunk, { stream: true });
    await child.wait();
    clearTimeout(timer);
    return /^__PATH__(.*)$/m.exec(out)?.[1]?.split(':') ?? [];
  } catch { return []; }
}

/** The generator's environment, with the tools' folders on PATH so that they are found by name. */
async function environment(data: string, home: string): Promise<{ env: Record<string, string>; node?: string }> {
  let config: Partial<Record<Tool, string>> = {};
  try { config = JSON.parse(new TextDecoder().decode(await tjs.readFile(`${data}/config.json`))); }
  catch { /* no config.json */ }

  const key = Object.keys(tjs.env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
  const separator = windows() ? ';' : ':';
  const configured = TOOLS.flatMap((t) => (config[t] ? [dirname(config[t]!)] : []));
  let dirs = [...configured, ...(tjs.env[key] ?? '').split(separator), ...(await usualDirs(home))];
  const missing = await Promise.all(TOOLS.map((t) => find(t, dirs))).then((found) => found.some((f) => !f));
  if (missing && !windows()) dirs = [...configured, ...(await shellPath()), ...dirs];
  dirs = [...new Set(dirs.filter(Boolean))];

  const env: Record<string, string> = { ...tjs.env, [key]: dirs.join(separator) };
  const claude = config.claude ?? env.CLAUDE_BIN ?? (await find('claude', dirs));
  if (claude) env.CLAUDE_BIN = claude;
  return { env, node: config.node ?? (await find('node', dirs)) };
}

interface Host { request(method: string, params: unknown): Promise<unknown> }

async function startHost(app: App, onExit: () => void): Promise<Host> {
  const { data, home, resources } = await app.paths();
  const { env, node } = await environment(data, home);
  if (!node) throw new Error(`"node" not found: install Node.js, or set its path in ${data}/config.json`);
  const child = app.spawnHidden(
    // the workspace is under files/ so that the page can read the generated machines
    [node, `${resources}/eclate-host.mjs`, `${data}/files/workspace`, `${resources}/workspace`],
    { env, stdin: 'pipe', stdout: 'pipe', stderr: 'inherit' },
  );

  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  const stopped = () => new Error('the generator process stopped');
  let alive = true;
  let counter = 0;
  void (async () => {
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      for await (const chunk of child.stdout) {
        buffer += decoder.decode(chunk, { stream: true });
        let end: number;
        while ((end = buffer.indexOf('\n')) >= 0) {
          const message = JSON.parse(buffer.slice(0, end));
          buffer = buffer.slice(end + 1);
          if (message.rpc === undefined) { app.push('generate', message); continue; }
          const call = pending.get(message.rpc);
          pending.delete(message.rpc);
          if (message.error !== undefined) call?.reject(new Error(message.error));
          else call?.resolve(message.result);
        }
      }
    } finally {
      alive = false;
      for (const call of pending.values()) call.reject(stopped());
      pending.clear();
      onExit();
      app.push('generate', { closed: true });
    }
  })();

  const writer = child.stdin.getWriter();
  const encoder = new TextEncoder();
  return {
    request(method, params) {
      if (!alive) return Promise.reject(stopped());
      const rpc = ++counter;
      return new Promise((resolve, reject) => {
        pending.set(rpc, { resolve, reject });
        writer.write(encoder.encode(`${JSON.stringify({ rpc, method, params })}\n`)).catch(() => reject(stopped()));
      });
    },
  };
}

let host: Promise<Host> | undefined;

export const api = {
  async host({ method, params }: { method: string; params?: unknown }, app: App): Promise<unknown> {
    let running: Host;
    try {
      running = await (host ??= startHost(app, () => { host = undefined; }));
    } catch (e) {
      host = undefined; // retry next time: the user may have installed what was missing
      if (method === 'status') return { ok: false, problems: [(e as Error).message], busy: false, job: null };
      if (method === 'list') return [];
      throw e;
    }
    return running.request(method, params);
  },
};
