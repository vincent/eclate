# partlab

Educational web game: explode a 3D machine, learn each part, take quizzes. Static site: TypeScript, three.js, Vite.

## Commands
- `npm run dev`, then `/?machine=<id>` (default `drain-pump`). Add `&debug` to expose `window.__partlab`.
- `npm run typecheck`, `npm test` (vitest), `npm run test:e2e` (Playwright; needs `npx playwright install chromium`).
- `npm run validate:strict`: machine data, warnings fail.
- `npm run gen:types`: regenerate types after a schema change.
- `npm run build`.

CI (`.github/workflows/ci.yml`) runs: gen:types with no diff, typecheck, validate:strict, test. It does not run e2e.

## Layout
- `machines/<id>/`: `model.glb` + `machine.json`. This folder is Vite's `publicDir`.
- `schema/machine.schema.json`: source of truth for machine data.
- `src/machine/`: types, validation, glb reader.
- `src/viewer/`: three.js scene, explode, selection, connections.
- `src/quiz/`: questions, session, spaced repetition, storage. Reaches the viewer only through `ViewerPort` (`src/quiz/ports.ts`).
- `scripts/`: validate, scaffold, and Blender `build-*.py` model generators.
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
