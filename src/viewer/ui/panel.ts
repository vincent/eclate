import type { Machine } from '../../machine/types';
import type { Store } from '../store';

export function mountPanel(el: HTMLElement, machine: Machine, store: Store, onFocus: (id: string) => void): void {
  const byId = new Map(machine.parts.map((p) => [p.id, p]));
  const render = (): void => {
    if (store.state.quiz) { el.replaceChildren(); return; } // never leak answers during a quiz
    const p = store.state.selectedId ? byId.get(store.state.selectedId) : undefined;
    el.replaceChildren();
    const h = document.createElement('h2');
    if (!p) {
      h.textContent = 'Select a part';
      const t = document.createElement('p');
      t.textContent = 'Tap or click a part to learn about it.';
      el.append(h, t);
      return;
    }
    h.textContent = p.name;
    h.className = 'part';
    h.dataset.testid = 'part-name';
    const s = document.createElement('p'); s.textContent = p.summary;
    for (const n of [h, s]) n.lang = machine.lang;
    const hw = document.createElement('p'); hw.textContent = p.howItWorks; hw.lang = machine.lang;
    const ch = document.createElement('h3'); ch.textContent = 'Connected to';
    const box = document.createElement('div'); box.className = 'conn';
    const seen = new Set<string>();
    for (const c of machine.connections) {
      const id = c.from === p.id ? c.to : c.to === p.id ? c.from : null;
      if (!id || seen.has(id)) continue;
      const q = byId.get(id); if (!q) continue;
      seen.add(id);
      const b = document.createElement('button');
      b.textContent = q.name; b.dataset.part = id; b.title = `${c.type}: ${c.label}`;
      b.onclick = () => { store.set('selectedId', id); onFocus(id); };
      box.append(b);
    }
    el.append(h, s, hw, ch, box);
  };
  store.on((_s, k) => { if (k === 'selectedId' || k === 'quiz') render(); });
  render();
}
