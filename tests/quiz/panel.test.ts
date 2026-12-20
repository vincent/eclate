// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Machine } from '../../src/machine/types';
import sample from '../../machines/drain-pump/machine.json';
import { toQuizMachine } from '../../src/quiz/model';
import { mountQuiz } from '../../src/quiz/ui/panel';
import type { PortState, ViewerPort } from '../../src/quiz/ports';
import { storageKey, type StorageLike } from '../../src/quiz/storage';

const qm = toQuizMachine(sample as unknown as Machine);

function fakeViewer() {
  const state: PortState = { selectedId: null, quiz: false };
  const ls = new Set<(s: PortState, k: string) => void>();
  const v = {
    store: {
      state,
      set(k: keyof PortState, val: unknown) { if (state[k] === val) return; (state as unknown as Record<string, unknown>)[k] = val; for (const l of ls) l(state, k); },
      on(l: (s: PortState, k: string) => void) { ls.add(l); return () => ls.delete(l); },
    },
    focusPart: vi.fn(), explodeTo: vi.fn(), flashPart: vi.fn(),
  };
  return v as unknown as ViewerPort & typeof v;
}
function mem(): StorageLike & { d: Map<string, string> } {
  const d = new Map<string, string>();
  return { d, getItem: (k) => d.get(k) ?? null, setItem: (k, v) => void d.set(k, v), removeItem: (k) => void d.delete(k) };
}
const $ = (el: HTMLElement, id: string) => el.querySelector<HTMLElement>(`[data-testid=${id}]`)!;

describe('quiz panel', () => {
  let el: HTMLElement; let v: ReturnType<typeof fakeViewer>; let b: ReturnType<typeof mem>;
  beforeEach(() => { document.body.innerHTML = '<aside id="quiz"></aside>'; el = document.getElementById('quiz')!; v = fakeViewer(); b = mem(); });

  it('plays a full session, flashes feedback, persists progress', () => {
    const ui = mountQuiz(el, qm, v, b);
    ui.open();
    expect(v.store.state.quiz).toBe(true);
    expect(v.explodeTo).toHaveBeenCalledWith(1);
    $(el, 'start').click();
    for (let i = 0; i < 10; i++) {
      const st = ui.state; if (st.phase !== 'asking') throw new Error('expected asking');
      const q = st.questions[st.index]!;
      if (q.kind === 'identify-part') expect(v.store.state.selectedId).toBe(q.answer);
      const wrong = i === 1;
      const pickId = wrong ? q.options.find((o) => o !== q.answer)! : q.answer;
      el.querySelector<HTMLElement>(`[data-testid=option][data-part="${pickId}"]`)!.click();
      expect($(el, 'feedback').textContent).toContain(wrong ? 'Not quite' : 'Correct');
      expect(v.flashPart).toHaveBeenCalledWith(q.answer, 'ok');
      if (wrong) expect(v.flashPart).toHaveBeenCalledWith(pickId, 'bad');
      $(el, 'next').click();
    }
    expect(el.textContent).toContain('Session complete');
    expect(el.textContent).toContain('9/10 correct');
    const saved = JSON.parse(b.d.get(storageKey('drain-pump'))!);
    expect(Object.values(saved.parts).some((p) => (p as { wrong: number }).wrong === 1)).toBe(true);
    expect(saved.history).toHaveLength(1);

    $(el, 'finish').click();
    expect($(el, 'review')).toBeTruthy(); // weak part offered for review
    ui.close();
    expect(v.store.state.quiz).toBe(false);
    expect(v.store.state.selectedId).toBeNull();
    ui.dispose();
  });

  it('keeps the highlight on the question part and ignores stray clicks in identify mode', () => {
    const ui = mountQuiz(el, qm, v, b); ui.open(); $(el, 'start').click();
    for (let i = 0; i < 10; i++) {
      const st = ui.state; if (st.phase !== 'asking') break;
      const q = st.questions[st.index]!;
      if (q.kind === 'identify-part') {
        v.store.set('selectedId', q.answer === 'sump-hose' ? 'impeller' : 'sump-hose');
        expect(v.store.state.selectedId).toBe(q.answer);
        expect(ui.state.phase).toBe('asking');
        return;
      }
      $(el, 'skip').click(); $(el, 'next').click();
    }
    throw new Error('no identify-part question in session');
  });

  it('keyboard: number key answers, Enter advances, Esc skips', () => {
    const ui = mountQuiz(el, qm, v, b); ui.open(); $(el, 'start').click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '1' }));
    expect(ui.state.phase).toBe('answered');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(ui.state.phase).toBe('asking');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect($(el, 'feedback').textContent).toContain('Skipped');
  });

  it('pick-in-3D answers via selection and shows no options', () => {
    const ui = mountQuiz(el, qm, v, b); ui.open();
    el.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    $(el, 'start').click();
    for (let i = 0; i < 10; i++) {
      const st = ui.state; if (st.phase !== 'asking') break;
      const q = st.questions[st.index]!;
      if (q.kind === 'which-part-does') {
        expect(el.querySelector('[data-testid=option]')).toBeNull();
        v.store.set('selectedId', q.answer);
        expect(ui.state.phase).toBe('answered');
        expect($(el, 'feedback').textContent).toContain('Correct');
        return;
      }
      $(el, 'skip').click(); $(el, 'next').click();
    }
    throw new Error('no which-part-does question in session');
  });

  it('works with storage that throws', () => {
    const bad: StorageLike = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); }, removeItem() { throw new Error('x'); } };
    const ui = mountQuiz(el, qm, v, bad); ui.open(); $(el, 'start').click();
    el.querySelector<HTMLElement>('[data-testid=option]')!.click();
    expect(ui.state.phase).toBe('answered');
  });
});
