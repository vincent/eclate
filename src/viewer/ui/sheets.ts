import type { MachineEntry } from 'virtual:machines';
import type { Store } from '../store';

export type { MachineEntry };

export interface Sheets {
  /** Marks `entry` as the open sheet; its view line follows `store`. */
  setActive(entry: MachineEntry, store: Store): void;
  setList(list: MachineEntry[]): void;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
};

/**
 * Machine selector: a native select over a face that shows the open drawing sheet.
 * Lettering is English whatever the machine's language; names stay as authored.
 */
export function mountSheets(root: HTMLElement, list: MachineEntry[], onSelect: (id: string) => void): Sheets {
  let entries = list;
  let active: MachineEntry | null = null;
  let store: Store | null = null;
  let off: (() => void) | null = null;

  // the face repeats what the select already announces
  const face = el('div', 'face');
  face.setAttribute('aria-hidden', 'true');
  const number = el('span', 'n');
  const text = el('span', 't');
  const sheet = el('small');
  const name = el('strong');
  const view = el('em');
  text.append(sheet, name, view);
  face.append(number, text);

  const select = el('select');
  select.setAttribute('aria-label', 'Machines');
  select.onchange = () => {
    const id = select.value;
    select.value = active?.id ?? ''; // setActive moves it once the machine has loaded
    onSelect(id);
  };
  root.replaceChildren(face, select);

  const renderView = (): void => {
    view.textContent = !store ? '' : store.state.explode > 0 ? 'Exploded view' : 'Assembled view';
  };

  const render = (): void => {
    select.replaceChildren(...entries.map((m, i) => {
      const option = el('option');
      option.value = m.id;
      option.lang = m.lang;
      // the space keeps the label readable where the browser shows the option as plain text
      option.append(el('span', 'n', String(i + 1)), ' ', el('span', 't', m.name));
      return option;
    }));
    select.value = active?.id ?? ''; // '' matches no option, so any machine can be picked
    const i = entries.findIndex((m) => m.id === active?.id);
    number.textContent = i < 0 ? '–' : String(i + 1);
    sheet.textContent = i < 0 ? `${entries.length} sheets` : `Sheet ${i + 1} of ${entries.length}`;
    name.textContent = active?.name ?? 'Choose a machine';
    name.lang = active?.lang ?? 'en';
    renderView();
  };

  render();
  return {
    setActive(entry, s) {
      off?.();
      active = entry;
      store = s;
      if (!entries.some((m) => m.id === entry.id)) entries = [...entries, entry];
      off = s.on((_st, k) => { if (k === 'explode') renderView(); });
      render();
    },
    setList(next) {
      entries = active && !next.some((m) => m.id === active!.id) ? [...next, active] : next;
      render();
    },
  };
}
