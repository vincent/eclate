import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { validateMachine, type Issue } from '../src/machine/validate.js';
import { readGlbNodes } from '../src/machine/glb.js';
import { buildSkeleton } from '../scripts/scaffold-machine.js';
import type { Machine } from '../src/machine/types.js';

const load = (): Machine => JSON.parse(readFileSync('machines/drain-pump/machine.json', 'utf8'));
const glb = readGlbNodes(readFileSync('machines/drain-pump/model.glb'));
const codes = (issues: Issue[]) => issues.map((i) => i.code);

describe('drain-pump sample', () => {
  it('has zero errors and warnings', () => {
    expect(validateMachine(load(), { glb })).toEqual([]);
  });
  it('covers all edge types and both live challenge kinds', () => {
    const m = load();
    expect(new Set(m.connections.map((c) => c.type))).toEqual(new Set(['mechanical', 'electrical', 'fluid', 'gas', 'signal']));
    expect(new Set(m.challenges.map((c) => c.kind))).toEqual(new Set(['identify-part', 'which-part-does', 'symptom-suspects']));
  });
});

// each case mutates a fresh copy of the sample and must yield the given rule code
const cases: Array<[string, string, (m: any) => void, 'error' | 'warning']> = [
  ['SCHEMA', 'unknown edge type', (m) => (m.connections[0].type = 'magnetic'), 'error'],
  ['SCHEMA', 'missing part field', (m) => delete m.parts[0].howItWorks, 'error'],
  ['SCHEMA', 'extra property', (m) => (m.parts[0].colour = 'red'), 'error'],
  ['SCHEMA', 'bad explode length', (m) => (m.parts[0].explode = [1, 2]), 'error'],
  ['DUPLICATE_ID', 'duplicate part id', (m) => (m.parts[1].id = m.parts[0].id), 'error'],
  ['DUPLICATE_ID', 'duplicate challenge id', (m) => (m.challenges[1].id = m.challenges[0].id), 'error'],
  ['DUPLICATE_MESH', 'two parts share a mesh', (m) => (m.parts[1].mesh = m.parts[0].mesh), 'error'],
  ['ZERO_EXPLODE', 'zero explode', (m) => (m.parts[0].explode = [0, 0, 0]), 'error'],
  ['DANGLING_REF', 'connection to unknown part', (m) => (m.connections[0].to = 'ghost'), 'error'],
  ['DANGLING_REF', 'challenge answer unknown', (m) => (m.challenges[3].answer = 'ghost'), 'error'],
  ['DANGLING_REF', 'suspect unknown', (m) => (m.challenges[8].suspects.push('ghost')), 'error'],
  ['SELF_LOOP', 'self loop', (m) => (m.connections[0].to = m.connections[0].from), 'error'],
  ['CHOICES_MISSING_TARGET', 'target not in choices', (m) => (m.challenges[0].choices = ['pump-housing', 'pump-motor']), 'error'],
  ['DISTRACTOR_IS_ANSWER', 'answer in distractors', (m) => m.challenges[3].distractors.push('impeller'), 'error'],
  ['ORPHAN_PART', 'part without connections', (m) => (m.connections = m.connections.filter((c: any) => c.from !== 'pressure-tube' && c.to !== 'pressure-tube')), 'warning'],
  ['UNREACHABLE_PARTS', 'graph split in two', (m) => (m.connections = m.connections.filter((c: any) => c.id !== 'switch-to-board')), 'warning'],
  ['PART_NO_CHALLENGE', 'unused part', (m) => (m.challenges = m.challenges.filter((c: any) => !JSON.stringify(c).includes('pressure-tube'))), 'warning'],
  ['DUPLICATE_PROMPT', 'same prompt twice', (m) => (m.challenges[4].prompt = m.challenges[3].prompt), 'warning'],
  ['TODO_TEXT', 'todo left in text', (m) => (m.parts[0].summary = 'TODO'), 'warning'],
  ['MESH_NOT_IN_GLB', 'mesh typo', (m) => (m.parts[0].mesh = 'PumpMotro'), 'error'],
  ['ASSEMBLY_AXIS_NOT_UNIT', 'axis length 2', (m) => (m.parts[0].assembly = { axis: [2, 0, 0], order: 0 }), 'error'],
  ['ASSEMBLY_PARENT_UNKNOWN', 'unknown parent', (m) => (m.parts[0].assembly = { axis: [1, 0, 0], order: 0, parent: 'ghost' }), 'error'],
  ['ASSEMBLY_CYCLE', 'self parent', (m) => (m.parts[0].assembly = { axis: [1, 0, 0], order: 0, parent: m.parts[0].id }), 'error'],
  ['ASSEMBLY_CYCLE', 'two-part cycle', (m) => {
    m.parts[0].assembly = { axis: [1, 0, 0], order: 0, parent: m.parts[1].id };
    m.parts[1].assembly = { axis: [1, 0, 0], order: 1, parent: m.parts[0].id };
  }, 'error'],
  ['EXPLODE_NOT_ALONG_AXIS', 'explode differs from axis', (m) => (m.parts[0].assembly = { axis: [0, 1, 0], order: 0 }), 'warning'],
  ['EXPLODE_NOT_ALONG_AXIS', 'explode opposite to axis', (m) => (m.parts[0].assembly = { axis: [-1, 0, 0], order: 0 }), 'warning'],
  ['SCHEMA', 'assembly without order', (m) => (m.parts[0].assembly = { axis: [1, 0, 0] }), 'error'],
  ['GLB_NODE_UNMAPPED', 'glb node without part', (m) => { m.parts.pop(); }, 'warning'],
];

describe('validation rules', () => {
  it.each(cases)('%s: %s', (code, _label, mutate, severity) => {
    const m = load();
    mutate(m);
    const hit = validateMachine(m, { glb }).find((i) => i.code === code);
    expect(hit, `expected ${code}`).toBeDefined();
    expect(hit!.severity).toBe(severity);
  });

  it('accepts a consistent assembly', () => {
    const m = load();
    m.parts[0].assembly = { axis: [1, 0, 0], order: 0 }; // pump-motor explodes along +x
    m.parts[1].assembly = { axis: [0, 0, 1], order: 1, parent: m.parts[0].id }; // child: axis check skipped
    expect(validateMachine(m, { glb })).toEqual([]);
  });

  it('reports a cycle once', () => {
    const m = load();
    m.parts[0].assembly = { axis: [1, 0, 0], order: 0, parent: m.parts[1].id };
    m.parts[1].assembly = { axis: [1, 0, 0], order: 1, parent: m.parts[0].id };
    expect(validateMachine(m, { glb }).filter((i) => i.code === 'ASSEMBLY_CYCLE')).toHaveLength(1);
  });

  it('names the offending part id in messages', () => {
    const m = load();
    m.parts[0].mesh = 'PumpMotro';
    expect(validateMachine(m, { glb }).find((i) => i.code === 'MESH_NOT_IN_GLB')!.message).toContain(m.parts[0].id);
  });

  it('does not run graph checks when schema fails', () => {
    const m: any = load();
    m.connections[0].type = 'magnetic';
    expect(new Set(codes(validateMachine(m, { glb })))).toEqual(new Set(['SCHEMA']));
  });
});

describe('scaffold', () => {
  it('produces a schema-valid skeleton that only warns', () => {
    const sk = buildSkeleton(glb, 'drain-pump', 'Drain pump', 'model.glb');
    const issues = validateMachine(sk, { glb });
    expect(issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(codes(issues)).toContain('TODO_TEXT');
    expect(sk.parts).toHaveLength(9);
  });
});
