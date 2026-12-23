/**
 * Usage: npm run desktop:dev | desktop:build
 * Fills desktop/ (frontend/: the viewer built for the app; resources/: the generator, bundled to run
 * without node_modules), then runs `tinyjs dev` or `tinyjs build` there.
 * Needs the tinyjs CLI (https://tinyjs.app) on PATH, or TINYJS=<path to it>.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { build as bundle } from 'esbuild';
import { build as buildViewer } from 'vite';

const TINYJS_VERSION = '0.83.2'; // the version tested; CI installs it (.github/workflows/desktop.yml)

const root = resolve(import.meta.dirname, '..');
const desktop = join(root, 'desktop');
const frontend = join(desktop, 'frontend');
const resources = join(desktop, 'resources');
const workspace = join(resources, 'workspace');

/** Bundled viewer and generator. `npm run desktop:assets` stops here. */
async function assets(): Promise<void> {
  await buildViewer({ root, mode: 'desktop', logLevel: 'warn', build: { outDir: frontend, emptyOutDir: true } });
  rmSync(join(frontend, '_drafts'), { recursive: true, force: true }); // failed generate:json runs

  rmSync(resources, { recursive: true, force: true });
  const node = (entry: string, outfile: string) => bundle({
    entryPoints: [join(root, entry)], outfile, bundle: true, platform: 'node', format: 'esm', target: 'node20', logLevel: 'warning',
  });
  await node('scripts/generate/host.ts', join(resources, 'eclate-host.mjs'));
  await node('scripts/check-machine.ts', join(workspace, 'tools/check-machine.mjs'));

  // the workspace claude runs in; "claude/" becomes ".claude/" there (syncWorkspace)
  mkdirSync(join(workspace, 'claude/skills/new-machine'), { recursive: true });
  mkdirSync(join(workspace, 'scripts'), { recursive: true });
  copyFileSync(join(root, '.claude/skills/new-machine/SKILL.md'), join(workspace, 'claude/skills/new-machine/SKILL.md'));
  copyFileSync(join(root, 'scripts/bpy_common.py'), join(workspace, 'scripts/bpy_common.py'));
  writeFileSync(join(workspace, 'package.json'), `${JSON.stringify({ private: true, type: 'module', scripts: { 'check-machine': 'node tools/check-machine.mjs' } }, null, 2)}\n`);
}

const command = process.argv[2];
if (command !== 'dev' && command !== 'build' && command !== 'assets') (console.error('usage: build-desktop.ts dev|build|assets'), process.exit(2));
await assets();
if (command !== 'assets') {
  const shell = process.platform === 'win32'; // tinyjs is a .cmd there
  const path = process.env.TINYJS || 'tinyjs';
  const tinyjs = shell ? `"${path}"` : path;
  const version = spawnSync(tinyjs, ['version'], { encoding: 'utf8', shell });
  if (version.error || version.status !== 0) (console.error(`"${path}" not found: install it from https://tinyjs.app or set TINYJS`), process.exit(1));
  if (!version.stdout.includes(TINYJS_VERSION)) console.warn(`warning: tested with tinyjs ${TINYJS_VERSION}, found ${version.stdout.trim()}`);
  process.exit(spawnSync(tinyjs, [command!], { cwd: desktop, stdio: 'inherit', shell }).status ?? 1);
}
