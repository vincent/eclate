/**
 * Lists machines/<id>/ for the viewer's machine selector, as the virtual module `virtual:machines`.
 * Dev and build: the build bakes the list in; in dev, a machine added/changed/removed is pushed over HMR.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';

export interface MachineEntry { id: string; name: string; lang: string; parts: number }

const VIRTUAL = 'virtual:machines';
const RESOLVED = '\0' + VIRTUAL;

/** Folders with a machine.json and a model.glb; `_drafts` and other `_`/`.` folders are skipped. Sorted by name. */
export function listMachines(dir: string): MachineEntry[] {
  const out: MachineEntry[] = [];
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    if (!d.isDirectory() || d.name.startsWith('_') || d.name.startsWith('.')) continue;
    const json = join(dir, d.name, 'machine.json');
    if (!existsSync(json) || !existsSync(join(dir, d.name, 'model.glb'))) continue;
    try {
      const m = JSON.parse(readFileSync(json, 'utf8'));
      out.push({ id: d.name, name: String(m.name ?? d.name), lang: String(m.lang ?? 'en'), parts: Array.isArray(m.parts) ? m.parts.length : 0 });
    } catch (e) {
      console.warn(`[machines] skipping ${d.name}: ${(e as Error).message}`);
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

export function machinesPlugin(dir = resolve(import.meta.dirname, '..', 'machines')): Plugin {
  return {
    name: 'partlab-machines',
    resolveId: (id) => (id === VIRTUAL ? RESOLVED : undefined),
    load: (id) => (id === RESOLVED ? `export const machines = ${JSON.stringify(listMachines(dir))};` : undefined),
    configureServer(server) {
      server.watcher.add(dir);
      const onChange = (file: string): void => {
        const f = file.replace(/\\/g, '/');
        if (!f.startsWith(dir.replace(/\\/g, '/') + '/') || !/\/(machine\.json|model\.glb)$/.test(f)) return;
        const mod = server.moduleGraph.getModuleById(RESOLVED);
        if (mod) server.reloadModule(mod);
      };
      server.watcher.on('add', onChange).on('change', onChange).on('unlink', onChange);
    },
  };
}
