# Éclaté

**Turn a service manual into a 3D machine you can take apart, study and quiz yourself on.**

[![CI](https://github.com/vincent/eclate/actions/workflows/ci.yml/badge.svg)](https://github.com/vincent/eclate/actions/workflows/ci.yml)

**[Play it in your browser](https://vincent.github.io/eclate/)**

An educational web game for vocational students and curious adults. Static site built with TypeScript, three.js and Vite.

<p align="center">
  <img src="docs/screencast-x6-x4.gif" width="640" alt="A figure from a diesel engine handbook is turned into a 3D piston and connecting rod, which is then exploded and inspected part by part">
  <br>
  <a href="docs/screencast-x6.mp4">Watch the full video</a>
</p>

## From manual to machine

In the clip above, one figure from a diesel engine handbook becomes a piston and connecting rod with 14 parts, 13 links and 14 questions, in under two minutes.

1. **Drop a source.** A PDF, an image, a text file or a link.
2. **Claude builds it.** It writes a Blender script for the model, describes each part, maps the connections and writes the quiz. The result is validated before you open it.
3. **Explore it.** The new machine joins the others in the machine selector.

Generation runs on the dev server or in the [desktop app](#desktop-app), not on the web. It uses your local [Claude Code](https://claude.com/claude-code) CLI and Blender (plus `pdftoppm` for PDFs), takes minutes and spends API credit. It runs code written after reading your source, so **only use sources you trust**. Details in [docs/authoring.md](docs/authoring.md#generating-from-a-source).

## Learn how it works

![Exploded view of a diesel auxiliary power unit, each part named with a leader line, on a blueprint drawing sheet](docs/screenshot.png)

- **Take it apart.** Drag one slider from assembled to fully exploded.
- **Pick any part.** Read what it is, how it works and what it connects to.
- **Follow the links.** Show mechanical, electrical, fluid, gas and signal connections on the model, or trace lines back to where each part sits.
- **Quiz yourself.** Identify parts, match them to their job, find what they connect to. Parts you miss come back sooner, and progress stays in your browser.

## Quick start

Needs [Node.js](https://nodejs.org) 22.22.2+, 24.15.0+ or 26+.

```sh
git clone https://github.com/vincent/eclate.git
cd eclate
npm install
npm run dev
```

Open the URL Vite prints. Add `?machine=<id>` to go straight to one machine. Click the title for the project page (install and generation notes).

## Desktop app

The same viewer and quiz in a window, with generation, built with [tinyjs](https://tinyjs.app/). It is meant for developers: to generate, the computer needs [Node.js](https://nodejs.org), a logged-in [Claude Code](https://claude.com/claude-code) CLI and Blender (on Windows, the native `claude.exe` and probably Git for Windows). Generated machines stay in the app's data folder, for example `~/.local/share/dev.eclate.app/files/workspace/` on Linux.

**[Download the nightly build](https://github.com/vincent/eclate/releases/tag/nightly)** (install notes on that page).

To build it, install the tinyjs CLI (tested: 0.83.2), then:

```sh
npm run desktop:dev     # run it
npm run desktop:build   # desktop/dist/
```

Each OS is built on that OS (the `desktop` workflow does all three, unsigned; every push to `main` that passes CI replaces the `nightly` release). Tested on Linux only; macOS and Windows builds are untested. Needs macOS 15+, or Linux with glibc 2.35+, WebKitGTK 4.1 and Ayatana AppIndicator, or Windows with WebView2.

If a tool is not found, give its path in `config.json` in the app's data folder (`~/.local/share/dev.eclate.app/` on Linux): `{ "node": "/path/to/node", "claude": "/path/to/claude", "blender": "/path/to/blender" }`.

## Machines included

| Machine | id | Parts |
| --- | --- | ---: |
| 5 kW 28 VDC diesel auxiliary power unit | `tm-9-6115-664-31` | 14 |
| Gate valve | `doe-hdbk-1018-135` | 14 |
| Pinch valve | `doe-hdbk-1018-156` | 13 |
| Piston and connecting rod | `piston` | 14 |
| Three-phase magnetic controller | `mag-control` | 13 |
| Molded case circuit breaker | `circuit-breaker` | 12 |
| Washing machine drain pump | `drain-pump` | 9 |
| Three-phase induction motor | `induction-motor` | 13 |
| Top-load washing machine (WT7200) | `wt7200` | 13 |

## For developers

A machine is data: a `model.glb` and a `machine.json` (parts, connection graph, challenges) in `machines/<id>/`. The engine knows nothing about any particular machine. To write one by hand, see [docs/authoring.md](docs/authoring.md).

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Type-check and build the static site |
| `npm test` | Unit tests |
| `npm run test:e2e` | Browser tests (first run `npx playwright install chromium`) |
| `npm run validate[:strict]` | Check machine data; `:strict` also fails on warnings |
| `npm run scaffold -- <model.glb>` | Start a `machine.json` from a model |
| `npm run gen:types` | Regenerate types after a schema change |
| `npm run generate -- <file\|url>... --id <id>` | Generate a machine with Claude and Blender |
| `npm run generate:json -- <doc> --id <id>` | Lighter generator: text in, schematic model out, no Blender |
| `npm run solve-explode -- machines/<id>/machine.json` | Compute `explode` from each part's `assembly` |

```
machines/   one folder per machine
schema/     source of truth for machine data
src/        engine: machine loading, 3D viewer, quiz
scripts/    validation, generation, Blender model scripts
```
