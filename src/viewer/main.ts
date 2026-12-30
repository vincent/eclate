import { machines } from 'virtual:machines';
import { readMachine, watchMachines } from '../platform/machines';
import { validateMachine } from '../machine/validate';
import type { Machine } from '../machine/types';
import { loadModel, type LoadedModel } from './loadModel';
import { Viewer } from './Viewer';
import { mountPanel } from './ui/panel';
import { mountControls } from './ui/controls';
import { mountCallouts } from './ui/callouts';
import { mountTitleBlock } from './ui/titleblock';
import { mountSheets, type MachineEntry } from './ui/sheets';
import { mountAbout } from './ui/about';
import { toQuizMachine } from '../quiz/model';
import { mountQuiz, type QuizUI } from '../quiz/ui/panel';

const $ = (id: string) => document.getElementById(id)!;
// the view of a URL that names no machine
const DEFAULT_ID = 'tm-9-6115-664-31';
const DEFAULT_EXPLODE = 0.5;
const INTRO_MS = 2000;

// The title holds the page alone first. The first machine loads behind it and flies in as the bars appear.
const intro = new Promise<void>((done) => setTimeout(() => { document.body.classList.remove('intro'); done(); }, INTRO_MS));

function showError(msg: string): void {
  const e = $('error'); e.style.display = 'block'; e.textContent = msg;
}
function clearError(): void { $('error').style.display = 'none'; }

interface Loaded { machine: Machine; model: LoadedModel }
async function load(id: string): Promise<Loaded> {
  const { data, base, modelUrl } = await readMachine(id);
  try {
    const machine = data as Machine;
    const errs = validateMachine(machine).filter((i) => i.severity === 'error');
    if (errs.length) throw new Error('Invalid machine data:\n' + errs.map((i) => `${i.code}: ${i.message}`).join('\n'));
    if (modelUrl) machine.model = modelUrl;
    return { machine, model: await loadModel(machine, base) };
  } finally {
    if (modelUrl) URL.revokeObjectURL(modelUrl);
  }
}

interface Mounted { id: string; viewer: Viewer; quiz: QuizUI }
let current: Mounted | null = null;
let list: MachineEntry[] = machines;
let token = 0;

mountAbout($('about'));
const sheets = mountSheets($('sheets'), list, (id) => { void show(id, true); });

function unmount(m: Mounted): void {
  m.quiz.close();
  m.quiz.dispose();
  m.viewer.dispose();
  $('stage').querySelector('canvas')?.remove();
  $('callouts')?.remove();
  $('quiz').replaceChildren();
  $('panel').hidden = false;
}

function mount(id: string, { machine, model }: Loaded, debug: boolean): Mounted {
  const canvas = document.createElement('canvas');
  $('stage').prepend(canvas);
  const viewer = new Viewer(canvas, machine, model);
  mountPanel($('panel'), machine, viewer.store, (pid) => viewer.focusPart(pid));
  // mountControls rewrites #controls; the dev-only generate button (and its dialog state) must survive
  const generate = document.getElementById('btn-generate');
  generate?.remove();
  mountControls($('controls'), viewer);
  mountCallouts($('stage'), machine, viewer);
  mountTitleBlock($('titleblock'), machine, viewer.store);
  sheets.setActive(list.find((m) => m.id === id) ?? { id, name: machine.name, lang: machine.lang, parts: machine.parts.length }, viewer.store);

  const panelEl = $('panel');
  const quizBtn = document.createElement('button');
  quizBtn.id = 'btn-quiz'; quizBtn.textContent = 'Quiz';
  $('controls').append(quizBtn);
  if (generate) $('controls').append(generate);
  const quiz = mountQuiz($('quiz'), toQuizMachine(machine), viewer, undefined, () => { panelEl.hidden = false; quizBtn.disabled = false; });
  quizBtn.onclick = () => { panelEl.hidden = true; quizBtn.disabled = true; quiz.open(); };

  if (debug) {
    (window as unknown as Record<string, unknown>).__eclate = {
      viewer,
      quiz,
      machine,
      screen: (pid: string) => viewer.partScreen(pid),
      center: (pid: string) => viewer.partCenter(pid).toArray(),
      get selected() { return viewer.store.state.selectedId; },
      get moving() { return viewer.moving; },
      get lineCount() { return viewer.connections.object.visible ? viewer.connections.count : 0; },
    };
  }
  return { id, viewer, quiz };
}

/** Opens a machine in place. The next one is fetched before the current one is touched, so a failure keeps the old one. */
async function show(id: string, push: boolean): Promise<void> {
  if (id === current?.id) return;
  const mine = ++token;
  let loaded: Loaded;
  try { loaded = await load(id); }
  catch (e) { if (mine === token) showError(String(e instanceof Error ? e.message : e)); return; }
  await intro;
  if (mine !== token) return; // a newer request superseded this one
  clearError();
  const explode = current?.viewer.explodeTarget ?? (new URLSearchParams(location.search).has('machine') ? 0 : DEFAULT_EXPLODE);
  if (current) unmount(current);
  const params = new URLSearchParams(location.search);
  if (push) { params.set('machine', id); history.pushState(null, '', `${location.pathname}?${params}${location.hash}`); }
  current = mount(id, loaded, params.has('debug'));
  current.viewer.arrive(explode);
}

const idFromUrl = () => new URLSearchParams(location.search).get('machine') ?? DEFAULT_ID;
window.addEventListener('popstate', () => { void show(idFromUrl(), false); });
void show(idFromUrl(), false);

// desktop app: machines generated on this computer join the built-in ones
watchMachines((all) => { list = all; sheets.setList(list); });

// dev server: a machine generated while the page is open shows up in the selector
import.meta.hot?.accept('virtual:machines', (mod) => {
  if (!mod) return;
  list = mod.machines;
  sheets.setList(list);
});
