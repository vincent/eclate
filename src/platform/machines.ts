/**
 * Where machines come from. The web build has only the ones baked in from machines/. The desktop app
 * adds those generated on this computer, which live in its workspace and can't be fetched by URL.
 */
import { machines as builtIn, type MachineEntry } from 'virtual:machines';
import { callHost, DESKTOP, workspaceFile } from './tiny';

export const builtInIds = builtIn.map((m) => m.id);

export interface MachineSource {
  data: unknown;
  /** what the model path in `data` is relative to */
  base: string;
  /** the model already read into an object URL (to revoke once loaded); use it instead of data.model */
  modelUrl?: string;
}

export async function readMachine(id: string): Promise<MachineSource> {
  const base = new URL(`${id}/`, new URL(import.meta.env.BASE_URL, location.href)).href;
  if (DESKTOP && !builtInIds.includes(id)) return { base, ...(await readGenerated(id)) };
  const res = await fetch(base + 'machine.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Cannot load machine "${id}" (${res.status})`);
  return { base, data: await res.json() };
}

async function readGenerated(id: string): Promise<{ data: unknown; modelUrl?: string }> {
  try {
    const data = JSON.parse(await (await workspaceFile('machines', id, 'machine.json')).text());
    const model: unknown = data?.model;
    if (typeof model !== 'string' || model.startsWith('procedural:')) return { data };
    return { data, modelUrl: URL.createObjectURL(await workspaceFile('machines', id, model)) };
  } catch (e) {
    throw new Error(`Cannot load machine "${id}": ${(e as Error).message}`);
  }
}

const listeners = new Set<() => void>();
/** Tells watchMachines() that a machine was generated. */
export const machinesChanged = (): void => listeners.forEach((l) => l());

/** Desktop only: calls `on` with the full list now and after every generation. */
export function watchMachines(on: (list: MachineEntry[]) => void): void {
  if (!DESKTOP) return;
  const refresh = async (): Promise<void> => {
    try {
      const generated: MachineEntry[] = await callHost('list');
      const all = [...builtIn, ...generated.filter((m) => !builtInIds.includes(m.id))];
      on(all.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))); // the order of listMachines()
    } catch (e) {
      console.warn(`[machines] generated machines unavailable: ${(e as Error).message}`);
    }
  };
  listeners.add(() => void refresh());
  void refresh();
}
