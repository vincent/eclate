# partlab
Educational web game for vocational students and curious adults: explode a 3D machine, learn each part (what it is, how it works, what it connects to), then take quizzes. Machines are data files (parts + connection graph + challenges). Later: symptom-based diagnose challenges over the same graph.
Stack target: three.js, TypeScript, Vite, static site.

## Machine data
See `docs/authoring.md`. Commands: `npm run validate[:strict]`, `npm run scaffold -- <model.glb>`, `npm run gen:types`, `npm test`.
Dev-only generators (need the `claude` CLI, not part of the shipped app): `npm run generate` (agentic, Blender), `npm run generate:json -- <doc> --id <slug>` (text in, schematic model out), and `npm run solve-explode -- machines/<id>/machine.json` (computes `explode` from each part's `assembly`).
