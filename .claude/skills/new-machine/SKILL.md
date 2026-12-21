---
name: new-machine
description: Create a new partlab machine (model.glb + machine.json) from a technical document such as a service manual or course PDF. Use when asked to add, model or generate a new machine.
argument-hint: <document path> <kebab-case-id> [variant]
---

# New partlab machine

Arguments: `$ARGUMENTS` = document path, machine id, optional variant.
Ask only if the document or id is missing. If the document covers several variants and none is named, model the most common one and say which.

## 1. Read
- `docs/authoring.md`, `schema/machine.schema.json`.
- Reference: `machines/induction-motor/machine.json`, `scripts/build-induction-motor.py`.
- The document's text, **and** its figures and exploded views rendered to images (`pdftoppm`) and looked at.

If `machines/<id>/` already exists, stop and ask before overwriting.

## 2. Model
- 10-14 parts a student can tell apart and explain, one named object per part (PascalCase).
- Write `scripts/build-<id>.py` (bpy). Use Blender MCP if connected, else `blender -b --factory-startup -P`.
- Import shared helpers from `scripts/bpy_common.py`. If it does not exist, create it from the reference script's helpers instead of copying them into the new script.
- Metres, Y-up glTF export, origin at each part's centre. Recognisable silhouette, one material per functional group, internal details visible once exploded.
- Output: `machines/<id>/model.glb`.

## 3. Data
Write `machines/<id>/machine.json`:
- Every part: `summary`, `howItWorks` (plain language), `group`, `explode`.
- Connections with correct `type` and `direction`; labels must not name the answer.
- Every part is the target or answer of at least one challenge.
- Facts come from the document. Keep a list of anything added from general knowledge.

## 4. Verify
- Render assembled and exploded views and look at them. Fix hidden parts, overlapping exploded parts, and parts floating or wrongly intersecting when assembled.
- `npm run validate:strict`: 0 errors, 0 warnings.
- Open `/?machine=<id>` in the web viewer; screenshot assembled, exploded and one quiz question. If the Playwright browser is missing, run `npx playwright install chromium`. Put temporary specs and screenshots outside the repo's committed files and remove them afterwards.

## 5. Report
Parts list, simplifications, facts not from the document, anything not tested. Do not commit.
