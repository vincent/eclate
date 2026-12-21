/** The worked example in the generator prompt: machines/drain-pump plus `assembly` and one more challenge. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '../..');

type Vec3 = [number, number, number];
/** removal order and direction; hoses and the filter are fitted to the housing, so they have it as parent */
const ASSEMBLY: Record<string, { axis: Vec3; order: number; parent?: string }> = {
  'pressure-switch': { axis: [0, 1, 0], order: 0 },
  'pressure-tube': { axis: [0, 0, 1], order: 1 },
  'control-board': { axis: [0, 1, 0], order: 2 },
  'debris-filter': { axis: [-1, 0, 0], order: 0, parent: 'pump-housing' },
  'sump-hose': { axis: [0, 1, 0], order: 1, parent: 'pump-housing' },
  'drain-hose': { axis: [0, -1, 0], order: 1, parent: 'pump-housing' },
  'pump-housing': { axis: [-1, 0, 0], order: 3 },
  impeller: { axis: [-1, 0, 0], order: 4 },
  'pump-motor': { axis: [1, 0, 0], order: 5 },
};

export function exampleMachine(root = ROOT): any {
  const m = JSON.parse(readFileSync(join(root, 'machines/drain-pump/machine.json'), 'utf8'));
  for (const p of m.parts) p.assembly = structuredClone(ASSEMBLY[p.id]);
  m.challenges.push({
    id: 'id-drain-hose', kind: 'identify-part', difficulty: 1,
    prompt: 'Which part carries the pumped water out of the machine?',
    target: 'drain-hose', choices: ['drain-hose', 'sump-hose', 'pressure-tube'],
  });
  return m;
}

export const exampleGeometry = (): string => readFileSync(join(HERE, 'example-geometry.mjs'), 'utf8');
