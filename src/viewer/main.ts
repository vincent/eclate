import '@fontsource/dosis/400.css';
import '@fontsource/dosis/500.css';
import '@fontsource/dosis/600.css';
import './ui/blueprint.css';
import { validateMachine } from '../machine/validate';
import type { Machine } from '../machine/types';
import { loadModel } from './loadModel';
import { Viewer } from './Viewer';
import { mountPanel } from './ui/panel';
import { mountControls } from './ui/controls';
import { mountCallouts } from './ui/callouts';
import { mountTitleBlock } from './ui/titleblock';
import { toQuizMachine } from '../quiz/model';
import { mountQuiz } from '../quiz/ui/panel';

const $ = (id: string) => document.getElementById(id)!;

function showError(msg: string): void {
  const e = $('error'); e.style.display = 'block'; e.textContent = msg;
}

async function boot(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const id = params.get('machine') ?? 'drain-pump';
  const base = new URL(`${id}/`, new URL(import.meta.env.BASE_URL, location.href)).href;
  const res = await fetch(base + 'machine.json');
  if (!res.ok) throw new Error(`Cannot load machine "${id}" (${res.status})`);
  const machine = (await res.json()) as Machine;
  const errs = validateMachine(machine).filter((i) => i.severity === 'error');
  if (errs.length) throw new Error('Invalid machine data:\n' + errs.map((i) => `${i.code}: ${i.message}`).join('\n'));
  const model = await loadModel(machine, base);

  const canvas = document.createElement('canvas');
  $('stage').prepend(canvas);
  const viewer = new Viewer(canvas, machine, model);
  mountPanel($('panel'), machine, viewer.store, (pid) => viewer.focusPart(pid));
  mountControls($('controls'), viewer);
  mountCallouts($('stage'), machine, viewer);
  mountTitleBlock($('titleblock'), machine, viewer.store);

  const panelEl = $('panel');
  const quizBtn = document.createElement('button');
  quizBtn.id = 'btn-quiz'; quizBtn.textContent = 'Quiz';
  $('controls').append(quizBtn);
  const quiz = mountQuiz($('quiz'), toQuizMachine(machine), viewer, undefined, () => { panelEl.hidden = false; quizBtn.disabled = false; });
  quizBtn.onclick = () => { panelEl.hidden = true; quizBtn.disabled = true; quiz.open(); };

  if (params.has('debug')) {
    (window as unknown as Record<string, unknown>).__partlab = {
      viewer,
      quiz,
      machine,
      screen: (pid: string) => viewer.partScreen(pid),
      center: (pid: string) => viewer.partCenter(pid).toArray(),
      get selected() { return viewer.store.state.selectedId; },
      get lineCount() { return viewer.connections.object.visible ? viewer.connections.count : 0; },
    };
  }
}

boot().catch((e) => showError(String(e instanceof Error ? e.message : e)));
