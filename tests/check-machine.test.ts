import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkMachine, type Run } from '../scripts/check-machine';

const SRC = resolve(__dirname, '../machines/drain-pump');

describe('check-machine', () => {
  let root: string;
  const mj = () => join(root, 'machines/abc/machine.json');
  /** Stands in for blender: a preview run writes the two images. */
  const fake = (calls: string[][] = []) => (args: string[]): Run => {
    calls.push(args);
    const at = args.indexOf('--preview');
    if (at >= 0) {
      mkdirSync(args[at + 1], { recursive: true });
      for (const f of ['assembled.png', 'exploded.png']) writeFileSync(join(args[at + 1], f), '');
    }
    return { ok: true, output: 'noise\nPART Impeller 12 (0, 0, 0)\n' };
  };
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'eclate-test-'));
    cpSync(SRC, join(root, 'machines/abc'), { recursive: true });
    mkdirSync(join(root, 'scripts'));
    writeFileSync(join(root, 'scripts/build-abc.py'), '');
    writeFileSync(mj(), JSON.stringify({ ...JSON.parse(readFileSync(mj(), 'utf8')), id: 'abc' }));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('builds, validates and renders, keeping only PART lines of blender', () => {
    const calls: string[][] = [];
    const r = checkMachine('abc', { root, blender: fake(calls) });
    expect(r.lines).toContain('PART Impeller 12 (0, 0, 0)');
    expect(r.lines).not.toContain('noise');
    expect(r.ok).toBe(true);
    expect(r.lines.at(-1)).toBe(`preview: ${join(root, '.gen-logs/preview/abc/exploded.png')}`);
    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain('--python-exit-code');
  });
  it('does not render an invalid machine', () => {
    writeFileSync(mj(), JSON.stringify({ ...JSON.parse(readFileSync(mj(), 'utf8')), id: 'other' }));
    const calls: string[][] = [];
    const r = checkMachine('abc', { root, blender: fake(calls) });
    expect(r.ok).toBe(false);
    expect(r.lines.join('\n')).toContain('ID_MISMATCH');
    expect(calls).toHaveLength(1);
  });
  it('reports a failed build, a missing script and a script that renders nothing', () => {
    expect(checkMachine('abc', { root, blender: () => ({ ok: false, output: 'Traceback\nNameError: x' }) }).lines).toContain('NameError: x');
    expect(checkMachine('abc', { root, blender: () => ({ ok: true, output: '' }) }).lines.at(-1)).toMatch(/does the script call preview/);
    expect(checkMachine('nope', { root, blender: fake() }).lines[0]).toMatch(/build-nope\.py not found/);
  });
});
