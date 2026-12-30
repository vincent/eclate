# eclate

Educational web game: explode a 3D machine, learn each part, take quizzes. Static site: TypeScript, three.js, Vite.

## Commands
- `npm run dev`, then `/?machine=<id>` (without it: `tm-9-6115-664-31` at 50% explode). Add `&debug` to expose `window.__eclate`.
- `npm run typecheck`, `npm test` (vitest), `npm run test:e2e` (Playwright; needs `npx playwright install chromium`; also starts a dev server on :4174 with a fake claude).
- `npm run validate:strict`: machine data, warnings fail.
- `npm run gen:types`: regenerate types after a schema change.
- `npm run build`.
- `npm run desktop:dev` / `desktop:build`: desktop app with generation (needs the tinyjs CLI, or `TINYJS=<path>`). `desktop:assets` only fills `desktop/frontend` and `desktop/resources`.
- `npm run generate -- <file|url>... --id <id>`: generate a machine with the local `claude` CLI and the `new-machine` skill. Same thing from the dev-server UI ("Generate machine" button, dev only). See `docs/authoring.md`.
- `npm run check-machine -- <id>`: build `scripts/build-<id>.py`, solve explode, validate that machine, render previews. The `new-machine` skill inlines the `bpy_common` helpers and a sample `machine.json` (checked by `tests/skill-reference.test.ts`).
- `npm run solve-explode -- machines/<id>/machine.json [--dry-run]`: computes `explode` from each part's optional `assembly` (axis, order, parent) and the model's boxes. Rewrites the file.
- `npm run generate:json -- <doc> --id <id>`: lighter generator (one text-only `claude -p` per attempt, schematic primitive model, retries on validator errors, failures go to `machines/_drafts/<id>/`). Dev only; see `docs/authoring.md`.

CI (`.github/workflows/ci.yml`) runs: gen:types with no diff, typecheck, validate:strict, test. It does not run e2e. On `main` it then calls `desktop.yml`, which builds the desktop app on three OSes and replaces the `nightly` pre-release (notes: `desktop/RELEASE_NOTES.md`).

## Layout
- `machines/<id>/`: `model.glb` + `machine.json`. This folder is Vite's `publicDir`.
- `schema/machine.schema.json`: source of truth for machine data.
- `src/machine/`: types, validation, glb reader.
- `src/viewer/`: three.js scene, explode, selection, connections. `main.ts` swaps machines in place (machine selector, `ui/sheets.ts`); the project page opened by the title is `ui/about.ts` (text restates README and `docs/authoring.md`); the list comes from the `virtual:machines` module (`scripts/machines-index.ts`), built from `machines/*/` that hold `machine.json` + `model.glb` (`_`-prefixed folders ignored).
- `src/quiz/`: questions, session, spaced repetition, storage. Reaches the viewer only through `ViewerPort` (`src/quiz/ports.ts`).
- `src/machine/explode-solver.ts`: pure AABB explode solver (`assembly` -> `explode`).
- `scripts/generate-json/`: the `generate:json` pipeline (prompt, sandbox, geometry lib). Never imported by `src/`.
- `scripts/`: validate, scaffold, and Blender `build-*.py` model generators (shared helpers in `bpy_common.py`).
- `scripts/generate/`: runner, dev-server plugin and CLI that drive `claude` + the `new-machine` skill. The UI is `src/viewer/ui/generate.ts`, loaded only in dev and in the desktop build.
- `desktop/`: tinyjs app. Its backend runs on txiki.js (no `node:*`), so it only relays to `scripts/generate/host.ts`, bundled and run under node. `scripts/build-desktop.ts` assembles it.
- `src/platform/`: what differs between web and desktop (where machines come from, how to reach the generator), switched on `import.meta.env.MODE === 'desktop'`.
- `tests/` unit tests, `e2e/` browser tests.

## Rules
- The engine is generic: machine-specific content goes in `machines/`, never in `src/`.
- `src/machine/types.ts` is generated: edit the schema, then `npm run gen:types`.
- Part ids key the saved progress in `localStorage`; renaming one drops its history.
- A part's `mesh` must equal a glTF node name. `explode` is in glTF coordinates (Y-up); Blender `(x, y, z)` = glTF `(x, z, -y)`.
- Change a generated model by editing its `scripts/build-*.py` and rebuilding (`blender -b --factory-startup -P <script>`), not the `.glb`.
- New machine: use the `/new-machine` skill. Field reference: `docs/authoring.md`.

## Gotcha
`jsdom` needs Node `^22.22.2`, `^24.15.0` or `>=26`. On older Node, `tests/quiz/panel.test.ts` fails to start: vitest reports all other tests passed plus 1 unhandled error.
