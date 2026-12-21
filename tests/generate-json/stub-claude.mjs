#!/usr/bin/env node
// Stand-in for `claude -p` (used through CLAUDE_BIN). Reads the prompt from stdin, saves it as
// $STUB_DIR/prompt-N.txt and replies with $STUB_DIR/reply-N.txt (the last reply repeats once N runs past it).
import { appendFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
if (args[0] === '--version') { console.log('0.0.0-stub'); process.exit(0); }
const dir = process.env.STUB_DIR;
let prompt = '';
for await (const c of process.stdin) prompt += c;
const n = readdirSync(dir).filter((f) => f.startsWith('prompt-')).length + 1;
writeFileSync(join(dir, `prompt-${n}.txt`), prompt);
appendFileSync(join(dir, 'args.txt'), JSON.stringify(args) + '\n');
if (existsSync(join(dir, 'fail'))) { console.error('stub: boom'); process.exit(3); }
const replies = readdirSync(dir).filter((f) => f.startsWith('reply-')).length;
const text = readFileSync(join(dir, `reply-${Math.min(n, replies)}.txt`), 'utf8');
console.log(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: text }));
