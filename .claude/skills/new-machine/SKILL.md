---
name: new-machine
description: Create a new partlab machine (model.glb + machine.json) from a technical source such as a service manual, course PDF, web page or images. Use when asked to add, model or generate a new machine.
argument-hint: <source path or URL>... <kebab-case-id> [variant] [--headless]
---

# New partlab machine

Arguments: `$ARGUMENTS` = one or more sources, the machine id, optional variant, optional `--headless`.
A source is a file path (PDF, markdown/text, PNG/JPG/WebP image) or an `http(s)` URL. Read URLs with WebFetch.
If several variants are covered and none is named, model the most common one and say which.

**Interactive** (default): ask only if no source or no id was given.
**Headless** (`--headless`, used by `npm run generate` and the dev UI): there is nobody to answer. Never ask. Decide, and state each decision in the final report. If something blocks you (no readable source, `machines/<id>/` exists), stop and make the first line of your final message `ERROR: <reason>`.

## 1. Read
- `docs/authoring.md`, `schema/machine.schema.json`.
- Reference: `machines/induction-motor/machine.json`, `scripts/build-induction-motor.py`, `scripts/bpy_common.py`.
- Every source's text, **and** its figures and exploded views: render PDF pages to images (`pdftoppm`) and look at them; read image sources directly.

If `machines/<id>/` already exists: interactive, stop and ask before overwriting; headless, stop with `ERROR:`.

## 2. Model
- 10-14 parts a student can tell apart and explain, one named object per part (PascalCase).
- Write `scripts/build-<id>.py` (bpy). Use Blender MCP if connected and interactive, else `blender -b --factory-startup -P scripts/build-<id>.py`.
- Start the script like `scripts/build-induction-motor.py`: `sys.path.insert(...)` then `from bpy_common import *` (helpers `mat box cyl revolve tube cut part export_glb preview`). Do not copy helpers into the new script; add genuinely reusable ones to `bpy_common.py`.
- Metres, Y-up glTF export, origin at each part's centre. Recognisable silhouette, one material per functional group, internal details visible once exploded.
- Output: `machines/<id>/model.glb`.

## 3. Data
Write `machines/<id>/machine.json`:
- Every part: `summary`, `howItWorks` (plain language), `group`, `explode`, and `assembly` (`axis` unit vector in glTF coordinates, `order` removal order with 0 = first off, `parent` if it is mounted on another part). Rough `explode` values are fine: the solver recomputes them.
- Connections with correct `type` and `direction`; labels must not name the answer.
- Every part is the target or answer of at least one challenge.
- Facts come from the sources. Keep a list of anything added from general knowledge.

## 4. Verify
- `npm run solve-explode -- machines/<id>/machine.json` writes `explode` from each part's `assembly` and the model's bounding boxes (no overlaps, earlier-removed parts furthest out). Use `--dry-run` to see the changes first; it reformats the JSON file.
- Render assembled and exploded views (`preview(...)` in `bpy_common.py`, run with `-- --preview <dir>`, dir outside the repo) and look at them. Fix hidden parts, overlapping exploded parts, and parts floating or wrongly intersecting when assembled.
- `npm run validate:strict`: 0 errors, 0 warnings.
- Interactive: open `/?machine=<id>` in the web viewer; screenshot assembled, exploded and one quiz question. If the Playwright browser is missing, run `npx playwright install chromium`. Put temporary specs and screenshots outside the repo's committed files and remove them afterwards.
- Headless: skip the viewer screenshots (the previews and `validate:strict` are the check) and say so.

## 5. Report
Parts list, simplifications, facts not from the sources, decisions taken headless, anything not tested. This is your last message; the dev UI shows it verbatim. Do not commit.
