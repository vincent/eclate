import { validateMachine, type Machine } from '../schema';
import { loadModel } from './loadModel';
import { Viewer } from './Viewer';
import { mountPanel } from './ui/panel';
import { mountControls } from './ui/controls';

const $ = (id: string) => document.getElementById(id)!;

function showError(msg: string): void {
  const e = $('error'); e.style.display = 'block'; e.textContent = msg;
}

async function boot(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const id = params.get('machine') ?? 'demo';
  const base = new URL(`machines/${id}/`, new URL(import.meta.env.BASE_URL, location.href)).href;
  const res = await fetch(base + 'machine.json');
  if (!res.ok) throw new Error(`Cannot load machine "${id}" (${res.status})`);
  const machine = (await res.json()) as Machine;
  const errs = validateMachine(machine);
  if (errs.length) throw new Error('Invalid machine data:\n' + errs.join('\n'));
  const model = await loadModel(machine, base);

  const canvas = document.createElement('canvas');
  $('stage').prepend(canvas);
  const viewer = new Viewer(canvas, machine, model);
  mountPanel($('panel'), machine, viewer.store, (pid) => viewer.focusPart(pid));
  mountControls($('controls'), viewer);

  if (params.has('debug')) {
    (window as unknown as Record<string, unknown>).__partlab = {
      viewer,
      screen: (pid: string) => viewer.partScreen(pid),
      center: (pid: string) => viewer.partCenter(pid).toArray(),
      get selected() { return viewer.store.state.selectedId; },
      get lineCount() { return viewer.connections.object.visible ? viewer.connections.count : 0; },
    };
  }
}

boot().catch((e) => showError(String(e instanceof Error ? e.message : e)));
