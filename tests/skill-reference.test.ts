/** The new-machine skill inlines the helper list and a sample machine.json: keep both true. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateMachine } from '../src/machine/validate';

const read = (f: string) => readFileSync(resolve(__dirname, '..', f), 'utf8');
const skill = read('.claude/skills/new-machine/SKILL.md');

describe('new-machine skill reference', () => {
  it('lists every bpy_common helper with its parameters', () => {
    const defs = [...read('scripts/bpy_common.py').matchAll(/^def (\w+)\((.*)\):$/gm)];
    expect(defs.length).toBeGreaterThan(10);
    for (const [, name, params] of defs) {
      const listed = new RegExp(`\`${name}\\(([^\`]*)\\)\``).exec(skill)?.[1];
      expect(listed, name).toBeDefined();
      if (listed!.endsWith('...')) continue;
      const names = (s: string) => s.replace(/\([^)]*\)/g, '').split(',').map((p) => p.split('=')[0].trim());
      expect(names(listed!), name).toEqual(names(params));
    }
  });
  it('has a sample machine.json without errors or warnings', () => {
    const sample = /```json\n([\s\S]*?)\n```/.exec(skill)![1];
    // placeholder explode is replaced by the solver before validation
    const data = JSON.parse(sample);
    for (const p of data.parts) p.explode = p.assembly.axis;
    expect(validateMachine(data)).toEqual([]);
  });
});
