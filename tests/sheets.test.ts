// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { mountSheets, type MachineEntry } from '../src/viewer/ui/sheets';
import { Store } from '../src/viewer/store';

const list: MachineEntry[] = [
  { id: 'a', name: 'Alpha', lang: 'en', parts: 3 },
  { id: 'b', name: 'Beta', lang: 'fr', parts: 4 },
  { id: 'c', name: 'Gamma', lang: 'es', parts: 5 },
];

function setup() {
  const el = document.createElement('nav');
  const onSelect = vi.fn();
  const sheets = mountSheets(el, list, onSelect);
  const store = new Store();
  sheets.setActive(list[1]!, store);
  return { el, onSelect, sheets, store };
}

const select = (el: HTMLElement) => el.querySelector('select')!;
const ids = (el: HTMLElement) => [...select(el).options].map((o) => o.value);
const pick = (el: HTMLElement, id: string) => {
  select(el).value = id;
  select(el).dispatchEvent(new Event('change'));
};

describe('sheets', () => {
  it('lists one numbered option per machine and shows the active one', () => {
    const { el } = setup();
    expect(ids(el)).toEqual(['a', 'b', 'c']);
    expect(select(el).options[0]!.textContent).toBe('1 Alpha');
    expect(select(el).value).toBe('b');
    expect(el.querySelector('.face .n')!.textContent).toBe('2');
    expect(el.querySelector('small')!.textContent).toBe('Sheet 2 of 3');
    expect(el.querySelector('strong')!.textContent).toBe('Beta');
  });

  it('asks for the picked machine but stays on the active one until it is set', () => {
    const { el, onSelect, sheets, store } = setup();
    pick(el, 'c');
    expect(onSelect).toHaveBeenCalledWith('c');
    expect(select(el).value).toBe('b');
    sheets.setActive(list[2]!, store);
    expect(select(el).value).toBe('c');
    expect(el.querySelector('strong')!.textContent).toBe('Gamma');
  });

  it('selects nothing before a machine is open', () => {
    const el = document.createElement('nav');
    mountSheets(el, list, () => {});
    expect(select(el).selectedIndex).toBe(-1);
    expect(el.querySelector('strong')!.textContent).toBe('Choose a machine');
  });

  it('view line follows explode', () => {
    const { el, store } = setup();
    expect(el.querySelector('em')!.textContent).toBe('Assembled view');
    store.set('explode', 0.5);
    expect(el.querySelector('em')!.textContent).toBe('Exploded view');
  });

  it('setList re-renders and keeps an unlisted active machine', () => {
    const { el, sheets } = setup();
    sheets.setList([list[0]!]);
    expect(ids(el)).toEqual(['a', 'b']);
    expect(select(el).value).toBe('b');
    sheets.setList(list);
    expect(ids(el)).toEqual(['a', 'b', 'c']);
  });
});
