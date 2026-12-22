import type { Machine } from '../../machine/types';
import type { Store } from '../store';

// The drawing's own lettering follows the machine's language, like its content.
const WORDS = {
  en: { part: 'Part', of: 'of', links: 'Links', explode: 'Exploded' },
  fr: { part: 'Repère', of: 'sur', links: 'Liaisons', explode: 'Éclaté' },
};

export function mountTitleBlock(el: HTMLElement, machine: Machine, store: Store): void {
  const w = machine.lang.startsWith('fr') ? WORDS.fr : WORDS.en;
  el.lang = machine.lang;
  el.innerHTML = `<dl>
    <div><dt>${w.part}</dt><dd></dd></div>
    <div><dt>${w.links}</dt><dd></dd></div>
    <div><dt>${w.explode}</dt><dd></dd></div></dl>`;
  const [part, links, pct] = el.querySelectorAll('dd');
  const render = (): void => {
    const { selectedId, explode, quiz } = store.state;
    const i = machine.parts.findIndex((p) => p.id === selectedId);
    const neighbours = new Set(machine.connections.flatMap((c) => (c.from === selectedId ? [c.to] : c.to === selectedId ? [c.from] : [])));
    // part number and link count would hint at the answer during a quiz
    part!.textContent = quiz || i < 0 ? `– ${w.of} ${machine.parts.length}` : `${i + 1} ${w.of} ${machine.parts.length}`;
    links!.textContent = quiz ? '–' : String(i < 0 ? machine.connections.length : neighbours.size);
    pct!.textContent = `${Math.round(explode * 100)} %`;
  };
  store.on(render);
  render();
}
