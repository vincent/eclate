import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listMachines } from '../scripts/machines-index';

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'partlab-machines-')); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); vi.restoreAllMocks(); });

function machine(id: string, json: string | object, glb = true): void {
  mkdirSync(join(dir, id));
  writeFileSync(join(dir, id, 'machine.json'), typeof json === 'string' ? json : JSON.stringify(json));
  if (glb) writeFileSync(join(dir, id, 'model.glb'), '');
}

describe('listMachines', () => {
  it('lists valid machines sorted by name', () => {
    machine('b', { name: 'Zeta pump', lang: 'en', parts: [{}, {}] });
    machine('a', { name: 'Alpha motor', lang: 'fr', parts: [{}] });
    expect(listMachines(dir)).toEqual([
      { id: 'a', name: 'Alpha motor', lang: 'fr', parts: 1 },
      { id: 'b', name: 'Zeta pump', lang: 'en', parts: 2 },
    ]);
  });

  it('skips _drafts, dot folders, missing model.glb, loose files and bad JSON', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    machine('ok', { name: 'Ok', lang: 'en', parts: [] });
    machine('_drafts', { name: 'Draft', lang: 'en', parts: [] });
    machine('.hidden', { name: 'Hidden', lang: 'en', parts: [] });
    machine('no-glb', { name: 'No glb', lang: 'en', parts: [] }, false);
    machine('broken', '{ nope');
    writeFileSync(join(dir, 'notes.txt'), 'x');
    expect(listMachines(dir).map((m) => m.id)).toEqual(['ok']);
    expect(warn).toHaveBeenCalledOnce();
  });
});
