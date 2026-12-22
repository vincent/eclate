import './quiz.css';
import type { Question, QuizMachine } from '../model';
import type { ViewerPort } from '../ports';
import { buildPool } from '../generators';
import { buildSession } from '../session';
import { grade } from '../grade';
import { current, initialState, reduce, type QuizEvent, type QuizState } from '../controller';
import { emptyProgress, recordSession, updatePart, type Progress } from '../srs';
import { loadProgress, resetProgress, saveProgress, type StorageLike } from '../storage';

const SESSION_LENGTH = 10;

export interface QuizUI { open(): void; close(): void; readonly state: QuizState; dispose(): void }

export function mountQuiz(el: HTMLElement, qm: QuizMachine, viewer: ViewerPort, backend?: StorageLike, onClose: () => void = () => {}): QuizUI {
  const ids = new Set(qm.parts.map((p) => p.id));
  let progress: Progress = loadProgress(qm.id, ids, backend);
  let state: QuizState = initialState;
  let isOpen = false;
  let pick3d = false;
  let lastKey = '';
  const name = (id: string) => qm.partById.get(id)?.name ?? id;
  const g = (q: Question, a: string) => grade(qm, q, a);

  const h = <K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, cls?: string): HTMLElementTagNameMap[K] => {
    const e = document.createElement(tag);
    if (text !== undefined) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  };
  const btn = (text: string, onClick: () => void, testid?: string, autofocus = false) => {
    const b = h('button', text); b.type = 'button'; b.onclick = onClick;
    if (testid) b.dataset.testid = testid;
    if (autofocus) b.dataset.autofocus = '1';
    return b;
  };

  const missedParts = () => Object.entries(progress.parts).filter(([, p]) => p.wrong > 0 && p.box === 0).map(([id]) => id);

  function start(onlyParts?: Set<string>): void {
    const seed = Date.now() >>> 0;
    const qs = buildSession(buildPool(qm, seed), progress, seed, Date.now(), { n: SESSION_LENGTH, onlyParts });
    dispatch({ type: 'start', questions: qs });
  }

  function dispatch(ev: QuizEvent): void {
    const prev = state;
    state = reduce(state, ev, g);
    if (prev.phase === 'asking' && state.phase === 'answered') {
      const r = state.results[state.results.length - 1]!;
      progress = updatePart(progress, r.partId, r.correct, Date.now());
      saveProgress(qm.id, progress, backend);
    }
    if (prev.phase === 'answered' && state.phase === 'summary') {
      progress = recordSession(progress, { at: Date.now(), score: state.score, correct: state.summary.correct, total: state.summary.total });
      saveProgress(qm.id, progress, backend);
    }
    render();
    syncViewer();
  }

  /** Drive the 3D view from the current question/phase (once per transition). */
  function syncViewer(): void {
    const key = state.phase === 'asking' || state.phase === 'answered' ? `${state.phase}:${state.index}` : state.phase;
    if (key === lastKey) return;
    lastKey = key;
    const st = viewer.store;
    if (state.phase === 'asking') {
      const q = current(state);
      const subject = q.kind === 'identify-part' ? q.answer : q.kind === 'connects-to' ? q.partId : null;
      st.set('selectedId', subject);
      if (subject) viewer.focusPart(subject);
    } else if (state.phase === 'answered') {
      const q = current(state);
      viewer.flashPart(q.answer, 'ok');
      if (state.answer && state.answer !== q.answer) viewer.flashPart(state.answer, 'bad');
      st.set('selectedId', q.answer);
      viewer.focusPart(q.answer);
    } else {
      st.set('selectedId', null);
    }
  }

  function usesPick(q: Question): boolean { return pick3d && q.kind === 'which-part-does'; }

  const offStore = viewer.store.on((s, k) => {
    if (!isOpen || k !== 'selectedId' || state.phase !== 'asking') return;
    const q = current(state);
    if (usesPick(q)) { if (s.selectedId) dispatch({ type: 'answer', answer: s.selectedId }); return; }
    const subject = q.kind === 'identify-part' ? q.answer : q.kind === 'connects-to' ? q.partId : null;
    if (s.selectedId !== subject) viewer.store.set('selectedId', subject); // keep the highlight on the question's part
  });

  function render(): void {
    el.replaceChildren();
    if (!isOpen) return;
    if (state.phase === 'idle') {
      el.append(h('h2', `Quiz: ${qm.name}`));
      const seen = Object.values(progress.parts).filter((p) => p.seen > 0).length;
      const mastered = Object.values(progress.parts).filter((p) => p.box === 3).length;
      el.append(h('p', `Parts seen ${seen}/${qm.parts.length} · mastered ${mastered} · best score ${progress.best}`));
      const label = h('label'); const cb = document.createElement('input');
      cb.type = 'checkbox'; cb.checked = pick3d; cb.onchange = () => { pick3d = cb.checked; };
      label.append(cb, ' Answer “which part…” questions by clicking in 3D');
      el.append(label);
      const row = h('div', undefined, 'row');
      row.append(btn('Start quiz', () => start(), 'start', true));
      const missed = missedParts();
      if (missed.length) row.append(btn(`Review weak parts (${missed.length})`, () => start(new Set(missed)), 'review'));
      row.append(btn('Reset progress', () => { resetProgress(qm.id, backend); progress = emptyProgress(); render(); }, 'reset'));
      row.append(btn('Back to learning', close, 'exit'));
      el.append(row);
      return;
    }
    if (state.phase === 'summary') {
      const s = state.summary;
      el.append(h('h2', 'Session complete'));
      el.append(h('p', `Score ${state.score} · ${s.correct}/${s.total} correct (${Math.round(s.accuracy * 100)}%)`));
      if (s.missedParts.length) {
        el.append(h('p', 'Review these parts:'));
        const ul = h('ul'); for (const id of s.missedParts) ul.append(h('li', name(id))); el.append(ul);
      } else el.append(h('p', 'No misses. Nice!'));
      const row = h('div', undefined, 'row');
      if (s.missedParts.length) row.append(btn('Review missed', () => { dispatch({ type: 'quit' }); start(new Set(s.missedParts)); }, 'review-missed', true));
      row.append(btn('Play again', () => { dispatch({ type: 'quit' }); start(); }, 'again', !s.missedParts.length));
      row.append(btn('Finish', () => dispatch({ type: 'quit' }), 'finish'));
      el.append(row);
      return;
    }
    const st = state;
    const q = current(st);
    const answered = st.phase === 'answered';
    const meta = h('div', undefined, 'meta');
    meta.append(h('span', `Question ${st.index + 1} / ${st.questions.length}`), h('span', `Score ${st.score}`));
    const bar = h('div', undefined, 'bar'); const fill = document.createElement('i');
    fill.style.width = `${((st.index + (answered ? 1 : 0)) / st.questions.length) * 100}%`; bar.append(fill);
    el.append(meta, bar);
    const prompt = h('h2', q.prompt); prompt.dataset.testid = 'prompt'; el.append(prompt);

    if (usesPick(q) && !answered) {
      el.append(h('p', 'Click the part in the 3D view. Esc to skip.'));
    } else {
      const opts = h('div', undefined, 'opts'); opts.setAttribute('role', 'group'); opts.setAttribute('aria-label', 'Answers');
      q.options.forEach((id, i) => {
        const b = btn(`${i + 1}. ${name(id)}`, () => dispatch({ type: 'answer', answer: id }), 'option', i === 0);
        b.dataset.part = id;
        if (st.phase === 'asking') b.disabled = st.eliminated.includes(id);
        else {
          b.disabled = true;
          if (id === q.answer) { b.classList.add('ok'); b.textContent += ' ✓'; }
          else if (id === st.answer) { b.classList.add('bad'); b.textContent += ' ✗'; }
        }
        opts.append(b);
      });
      el.append(opts);
    }

    const fb = h('div', undefined, 'fb'); fb.setAttribute('role', 'status'); fb.setAttribute('aria-live', 'polite'); fb.dataset.testid = 'feedback';
    if (st.phase === 'answered') {
      const ok = st.grade.correct;
      fb.classList.add(ok ? 'ok' : 'bad');
      const head = h('strong', ok ? `✓ Correct +${st.points}` : st.answer === null ? `Skipped — answer: ${name(q.answer)}` : `✗ Not quite — answer: ${name(q.answer)}`);
      fb.append(head, h('br'), st.grade.explanation);
    }
    el.append(fb);

    const row = h('div', undefined, 'row');
    if (st.phase === 'asking') {
      row.append(btn('Hint (−3)', () => dispatch({ type: 'hint' }), 'hint'), btn('Skip', () => dispatch({ type: 'skip' }), 'skip'));
    } else {
      row.append(btn(st.index + 1 >= st.questions.length ? 'Finish' : 'Next', () => dispatch({ type: 'next' }), 'next', true));
    }
    row.append(btn('Quit', () => dispatch({ type: 'quit' }), 'quit'));
    el.append(row);
    el.querySelector<HTMLElement>('[data-autofocus]')?.focus();
  }

  const onKey = (e: KeyboardEvent): void => {
    if (!isOpen || e.ctrlKey || e.metaKey || e.altKey) return;
    if (['INPUT', 'SELECT', 'OPTION'].includes((e.target as HTMLElement | null)?.tagName ?? '')) return;
    if (state.phase === 'asking') {
      const q = current(state);
      if (e.key === 'Escape') { dispatch({ type: 'skip' }); e.preventDefault(); }
      else if (e.key === 'h') dispatch({ type: 'hint' });
      else if (!usesPick(q) && /^[1-9]$/.test(e.key)) {
        const id = q.options[Number(e.key) - 1];
        if (id && state.phase === 'asking' && !state.eliminated.includes(id)) dispatch({ type: 'answer', answer: id });
      }
    } else if (state.phase === 'answered' && (e.key === 'Enter' || e.key === ' ' || e.key === 'n')) {
      e.preventDefault(); dispatch({ type: 'next' });
    }
  };
  document.addEventListener('keydown', onKey);

  function open(): void {
    if (isOpen) return;
    isOpen = true;
    viewer.store.set('quiz', true);
    viewer.store.set('selectedId', null);
    viewer.explodeTo(1);
    el.hidden = false;
    state = initialState; lastKey = '';
    render();
  }
  function close(): void {
    if (!isOpen) return;
    isOpen = false;
    state = initialState; lastKey = '';
    viewer.store.set('selectedId', null);
    viewer.store.set('quiz', false);
    el.hidden = true;
    el.replaceChildren();
    onClose();
  }

  el.hidden = true;
  return {
    open, close,
    get state() { return state; },
    dispose() { offStore(); document.removeEventListener('keydown', onKey); },
  };
}
