import Ajv2020 from 'ajv/dist/2020.js';
import schema from '../../schema/machine.schema.json' with { type: 'json' };
import type { Machine } from './types.js';

export type Severity = 'error' | 'warning';
export interface Issue {
  severity: Severity;
  /** stable rule code, e.g. DANGLING_REF */
  code: string;
  message: string;
  /** JSON-pointer-ish location */
  path?: string;
}

export interface ValidateOptions {
  /** Node names found in the .glb; enables mesh checks when given. */
  glb?: { all: string[]; meshNodes: string[] };
}

const ajv = new Ajv2020({ allErrors: true, strict: false });
const checkSchema = ajv.compile(schema);

const err = (code: string, message: string, path?: string): Issue => ({ severity: 'error', code, message, path });
const warn = (code: string, message: string, path?: string): Issue => ({ severity: 'warning', code, message, path });

function dupes<T>(items: T[], key: (t: T) => string): string[] {
  const seen = new Set<string>();
  const out = new Set<string>();
  for (const i of items) (seen.has(key(i)) ? out : seen).add(key(i));
  return [...out];
}

/** Schema validation + semantic checks. Pure; safe to reuse in the engine loader. */
export function validateMachine(input: unknown, opts: ValidateOptions = {}): Issue[] {
  if (!checkSchema(input)) {
    return (checkSchema.errors ?? []).map((e) =>
      err('SCHEMA', `${e.message}${e.params && 'additionalProperty' in e.params ? ` (${e.params.additionalProperty})` : ''}`, e.instancePath || '/'),
    );
  }
  const m = input as unknown as Machine;
  const issues: Issue[] = [];
  const partIds = new Set(m.parts.map((p) => p.id));

  for (const id of dupes(m.parts, (p) => p.id)) issues.push(err('DUPLICATE_ID', `duplicate part id "${id}"`, '/parts'));
  for (const id of dupes(m.connections, (c) => c.id)) issues.push(err('DUPLICATE_ID', `duplicate connection id "${id}"`, '/connections'));
  for (const id of dupes(m.challenges, (c) => c.id)) issues.push(err('DUPLICATE_ID', `duplicate challenge id "${id}"`, '/challenges'));
  for (const n of dupes(m.parts, (p) => p.mesh)) issues.push(err('DUPLICATE_MESH', `mesh node "${n}" is used by more than one part`, '/parts'));

  m.parts.forEach((p, i) => {
    if (p.explode.every((v) => v === 0)) issues.push(err('ZERO_EXPLODE', `part "${p.id}" has an all-zero explode vector`, `/parts/${i}/explode`));
  });

  const ref = (id: string, path: string, what: string) => {
    if (!partIds.has(id)) issues.push(err('DANGLING_REF', `${what} references unknown part "${id}"`, path));
  };

  // --- assembly ---
  const byId = new Map(m.parts.map((p) => [p.id, p]));
  const cycleReported = new Set<string>();
  m.parts.forEach((p, i) => {
    const a = p.assembly;
    if (!a) return;
    const at = `/parts/${i}/assembly`;
    const len = Math.hypot(...a.axis);
    if (Math.abs(len - 1) > 1e-3) issues.push(err('ASSEMBLY_AXIS_NOT_UNIT', `part "${p.id}": assembly.axis must be a unit vector (length is ${len.toFixed(3)})`, `${at}/axis`));
    if (a.parent !== undefined) {
      if (!partIds.has(a.parent)) issues.push(err('ASSEMBLY_PARENT_UNKNOWN', `part "${p.id}": assembly.parent references unknown part "${a.parent}"`, `${at}/parent`));
      else {
        // follow the chain; a cycle exists if it comes back to a part already on the chain
        const chain: string[] = [p.id];
        let cur = byId.get(a.parent);
        while (cur && !chain.includes(cur.id)) {
          chain.push(cur.id);
          cur = cur.assembly?.parent ? byId.get(cur.assembly.parent) : undefined;
        }
        if (cur) {
          const cycle = chain.slice(chain.indexOf(cur.id));
          const key = [...cycle].sort().join('>');
          if (!cycleReported.has(key)) {
            cycleReported.add(key);
            issues.push(err('ASSEMBLY_CYCLE', `assembly.parent cycle: ${[...cycle, cur.id].join(' -> ')}`, at));
          }
        }
      }
    }
    const el = Math.hypot(...p.explode);
    if (!a.parent && el > 0 && len > 0) {
      const cos = (p.explode[0] * a.axis[0] + p.explode[1] * a.axis[1] + p.explode[2] * a.axis[2]) / (el * len);
      if (cos < 0.99) issues.push(warn('EXPLODE_NOT_ALONG_AXIS', `part "${p.id}": explode [${p.explode.join(', ')}] is not along assembly.axis [${a.axis.join(', ')}]; run npm run solve-explode`, `/parts/${i}/explode`));
    }
  });

  m.connections.forEach((c, i) => {
    ref(c.from, `/connections/${i}/from`, `connection "${c.id}"`);
    ref(c.to, `/connections/${i}/to`, `connection "${c.id}"`);
    if (c.from === c.to) issues.push(err('SELF_LOOP', `connection "${c.id}" connects part "${c.from}" to itself`, `/connections/${i}`));
  });

  const referenced = new Set<string>();
  const seenPrompts = new Map<string, string>();
  m.challenges.forEach((c, i) => {
    const at = `/challenges/${i}`;
    const what = `challenge "${c.id}"`;
    let ids: string[] = [];
    if (c.kind === 'identify-part') {
      ids = [c.target, ...c.choices];
      if (!c.choices.includes(c.target)) issues.push(err('CHOICES_MISSING_TARGET', `${what}: choices must include target "${c.target}"`, `${at}/choices`));
    } else if (c.kind === 'which-part-does') {
      ids = [c.answer, ...c.distractors];
      if (c.distractors.includes(c.answer)) issues.push(err('DISTRACTOR_IS_ANSWER', `${what}: distractors contain the answer "${c.answer}"`, `${at}/distractors`));
    } else {
      ids = c.suspects;
    }
    ids.forEach((id) => ref(id, at, what));
    if (!(c.kind === 'symptom-suspects')) ids.forEach((id) => referenced.add(id));
    // identify-part prompts are legitimately generic; only flag same prompt AND same target
    const text = c.kind === 'symptom-suspects' ? c.symptom : c.kind === 'identify-part' ? `${c.prompt}|${c.target}` : c.prompt;
    const prev = seenPrompts.get(text);
    if (prev) issues.push(warn('DUPLICATE_PROMPT', `${what} has the same prompt as "${prev}"`, at));
    else seenPrompts.set(text, c.id);
  });

  // --- graph checks (only over valid edges) ---
  const adj = new Map<string, Set<string>>([...partIds].map((id) => [id, new Set()]));
  for (const c of m.connections) {
    if (partIds.has(c.from) && partIds.has(c.to) && c.from !== c.to) {
      adj.get(c.from)!.add(c.to);
      adj.get(c.to)!.add(c.from);
    }
  }
  const orphans = [...adj].filter(([, n]) => n.size === 0).map(([id]) => id);
  for (const id of orphans) issues.push(warn('ORPHAN_PART', `part "${id}" has no connections`, '/connections'));

  const seen = new Set<string>(orphans);
  const comps: string[][] = [];
  for (const start of adj.keys()) {
    if (seen.has(start)) continue;
    const comp: string[] = [];
    const stack = [start];
    seen.add(start);
    while (stack.length) {
      const cur = stack.pop()!;
      comp.push(cur);
      for (const n of adj.get(cur)!) if (!seen.has(n)) (seen.add(n), stack.push(n));
    }
    comps.push(comp);
  }
  if (comps.length > 1) {
    comps.sort((a, b) => b.length - a.length);
    for (const comp of comps.slice(1)) {
      issues.push(warn('UNREACHABLE_PARTS', `parts [${comp.join(', ')}] are not connected to the main group [${comps[0].slice(0, 3).join(', ')}${comps[0].length > 3 ? ', ...' : ''}]`, '/connections'));
    }
  }

  for (const p of m.parts) {
    if (!referenced.has(p.id)) issues.push(warn('PART_NO_CHALLENGE', `part "${p.id}" is not used by any challenge`, '/challenges'));
  }
  for (const [i, p] of m.parts.entries()) {
    if (/\bTODO\b/.test(`${p.summary} ${p.howItWorks}`)) issues.push(warn('TODO_TEXT', `part "${p.id}" still has TODO text`, `/parts/${i}`));
  }

  // --- glb checks ---
  if (opts.glb) {
    const nodes = new Set(opts.glb.all);
    m.parts.forEach((p, i) => {
      if (!nodes.has(p.mesh)) issues.push(err('MESH_NOT_IN_GLB', `part "${p.id}": mesh node "${p.mesh}" not found in ${m.model}`, `/parts/${i}/mesh`));
    });
    const used = new Set(m.parts.map((p) => p.mesh));
    const unmapped = opts.glb.meshNodes.filter((n) => !used.has(n));
    if (unmapped.length) issues.push(warn('GLB_NODE_UNMAPPED', `glb mesh nodes not mapped to any part: ${unmapped.join(', ')}`, '/parts'));
  }

  return issues;
}
