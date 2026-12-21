#!/usr/bin/env node
// Stand-in for the claude CLI in tests. Mode comes from FAKE_MODE; FAKE_SRC is a machine dir to copy.
import { cpSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
if (args[0] === '--version') { console.log('0.0.0-fake'); process.exit(0); }
const prompt = args[args.indexOf('-p') + 1] ?? '';
const id = /Machine id: (\S+)/.exec(prompt)?.[1] ?? 'unknown';
const mode = process.env.FAKE_MODE ?? (id.startsWith('slow-') ? 'slow' : 'ok');
const delay = Number(process.env.FAKE_DELAY_MS ?? 0);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = (o) => { console.log(JSON.stringify(o)); };
const tool = (name, input) => out({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input }] } });
const text = (t) => out({ type: 'assistant', message: { content: [{ type: 'text', text: t }] } });

out({ type: 'system', subtype: 'init' });
tool('Skill', { skill: 'new-machine' });
await sleep(delay);
tool('Read', { file_path: '/tmp/x/doc.pdf' });
await sleep(delay);
if (mode === 'args') { text(JSON.stringify(args)); }
if (mode === 'slow') { text('working'); await sleep(60000); }
if (mode === 'ok' || mode === 'broken') {
  tool('Bash', { command: 'blender -b --factory-startup -P scripts/build-x.py' });
  await sleep(delay);
  const dest = join(process.cwd(), 'machines', id);
  mkdirSync(join(process.cwd(), 'machines'), { recursive: true });
  cpSync(process.env.FAKE_SRC, dest, { recursive: true });
  const mj = join(dest, 'machine.json');
  const data = JSON.parse(readFileSync(mj, 'utf8'));
  data.id = id;
  if (mode === 'broken') data.parts = [];
  writeFileSync(mj, JSON.stringify(data));
  tool('Bash', { command: 'npm run validate:strict' });
}
if (mode === 'fail') {
  out({ type: 'result', subtype: 'error_max_budget_usd', is_error: true, result: 'budget exceeded', total_cost_usd: 1.5 });
  process.exit(1);
}
out({ type: 'result', subtype: 'success', is_error: false, result: mode === 'blocked' ? 'ERROR: no readable source' : 'Parts: ...', total_cost_usd: 0.42 });
