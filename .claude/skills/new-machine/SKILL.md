---
name: new-machine
description: Create a new eclate machine (model.glb + machine.json) from a technical source such as a service manual, course PDF, web page or images. Use when asked to add, model or generate a new machine.
argument-hint: <source path or URL>... <kebab-case-id> [variant] [--headless]
---

# New eclate machine

Arguments: `$ARGUMENTS` = one or more sources, the machine id, optional variant, optional `--headless`.
A source is a file path (PDF, markdown/text, PNG/JPG/WebP image) or an `http(s)` URL. Read URLs with WebFetch.
If several variants are covered and none is named, model the most common one and say which.

**Interactive** (default): ask only if no source or no id was given.
**Headless** (`--headless`, used by `npm run generate` and the dev UI): there is nobody to answer. Never ask. Decide, and state each decision in the final report. If something blocks you (no readable source, `machines/<id>/` exists), stop and make the first line of your final message `ERROR: <reason>`.

**Be quick.** Send independent tool calls together in one turn. Read PDFs with the Read tool (`pdftotext` and `pdfinfo` are not permitted). Change files with Write and Edit only, and run one plain command per Bash call: `sed`, Python one-offs and chained commands are refused. Everything needed to write a machine is on this page: do not read `docs/`, `schema/`, `bpy_common.py` or other machines unless `check-machine` reports something this page does not explain.

## 1. Read
All sources at once: their text **and** their figures and exploded views (render PDF pages with `pdftoppm` and look at them; read image sources directly).

If `machines/<id>/` already exists: interactive, stop and ask before overwriting; headless, stop with `ERROR:`.

## 2. Write both files in the same turn
10-14 parts a student can tell apart and explain.

### `scripts/build-<id>.py`
```python
"""Build machines/<id>/model.glb. Run: blender -b --factory-startup -P scripts/build-<id>.py [-- --preview <dir>]"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from bpy_common import *  # noqa: E402,F403  (resets the scene; also gives math, bmesh, Vector, Matrix)

OUT = Path(__file__).resolve().parent.parent / "machines" / "<id>" / "model.glb"
STEEL = mat("Steel", (0.55, 0.57, 0.60), 0.25, 0.9)

part("Shaft", [xcyl(0.02, -0.2, 0.2, STEEL), ring(0.02, 0.04, -0.01, 0.01, STEEL)])  # one call per part

export_glb(OUT)
preview(OUT, assembled=(1.6, (0, 0, 0)), exploded=(5.0, (0, 0, 0.3)), view=(0.35, -1, 0.45))
```
Metres, Blender Z-up, front is -Y. One named object per part (PascalCase), one material per functional group, a recognisable silhouette, internal details visible once exploded. `preview` takes (camera distance, look-at target): scale both to the model (assembled distance about 4x its largest dimension, exploded about 12x).

Helpers from `bpy_common` (use them, do not redefine them; each returns a new object unless noted):
- `mat(name, rgb, rough=0.45, metal=0.0)` material
- `box(size, loc, material, bevel=0.0, rot=None)` (`rot`: XYZ radians or a 3x3 Matrix) · `slab(x0, x1, y0, y1, z0, z1, material, bevel=0.0)` box by its min/max
- `cyl(r, depth, loc, material, axis=(0,0,1), seg=40, r2=None)` cylinder or cone centred on `loc`
- `disc(r, z0, z1, material, x=0, y=0, seg=48)` · `xcyl(r, x0, x1, material, y=0, z=0, seg=40)` · `ycyl(r, y0, y1, material, x=0, z=0, seg=40)` solid cylinder along Z / X / Y between two ends
- `ring(r0, r1, z0, z1, material, x=0, y=0, seg=64)` hollow cylinder about Z
- `revolve(profile, material, seg=64, loc=(0,0,0))` solid of revolution about Z; profile = closed loop of (radius, z)
- `tube(points, radius, material, res=10)` smooth curve through points · `pipe(points, radius, material, seg=16)` straight runs, returns a **list**
- `text(body, size, loc, material, depth=0.01, angle=0.0)` lettering flat in XY
- `cut(target, cutter)` boolean difference, consumes `cutter`
- `polar(a, r, x=0, y=0, z=0)` Vector at angle `a` (radians) on a circle around (x, y) at height z
- `obj(name, bm, material)` object from a bmesh
- `part(name, pieces)` joins a list of pieces into the named part · `export_glb(out)` · `preview(out, ...)`

### `machines/<id>/machine.json`
```json
{
  "$schema": "../../schema/machine.schema.json",
  "schemaVersion": 1, "id": "hand-pump", "name": "Hand pump", "lang": "en", "model": "model.glb",
  "parts": [
    { "id": "barrel", "name": "Barrel", "mesh": "Barrel", "group": "body",
      "summary": "The upright tube that the piston slides inside, with an inlet at the bottom.", "howItWorks": "Its smooth bore lets the piston seal against the wall while moving. Water enters from below through the foot valve and is trapped here, so each stroke lifts a fixed volume towards the spout.",
      "explode": [0, 1, 0], "assembly": { "axis": [0, -1, 0], "order": 1 } },
    { "id": "piston", "name": "Piston", "mesh": "Piston", "group": "body",
      "summary": "A plug with a seal that the handle moves up and down.", "howItWorks": "Pulling it up lowers the pressure underneath, so outside air pushes water into the barrel. On the way down a small valve in the piston opens and lets that water pass above it, ready to be lifted.",
      "explode": [0, 1, 0], "assembly": { "axis": [0, 1, 0], "order": 0, "parent": "barrel" } }
  ],
  "connections": [
    { "id": "piston-barrel", "from": "piston", "to": "barrel", "type": "mechanical", "direction": "both", "label": "Slides and seals" }
  ],
  "challenges": [
    { "id": "id-barrel", "kind": "identify-part", "difficulty": 1, "prompt": "What is the highlighted part?", "target": "barrel", "choices": ["barrel", "piston"] },
    { "id": "does-suction", "kind": "which-part-does", "difficulty": 2, "prompt": "Which part creates the suction?", "answer": "piston", "distractors": ["barrel"], "explanation": "Its upstroke lowers the pressure." }
  ]
}
```
- Every part: `summary` (one sentence, about 12 words) and `howItWorks` (2-3 sentences, 25-40 words: the mechanism, with specifics from the source) in plain language, `group`, `assembly`. Optional `parent` = the part it is mounted on: its `order` must be **higher** than the child's (removed after it), and the child must not slide opposite to the parent's `axis`, or the solver ignores the parent or yields a zero `explode`. Keep `explode` as `[0, 1, 0]`: the solver overwrites it.
- `assembly.axis` is a unit vector in **glTF** coordinates (Y-up: Blender `(x, y, z)` = glTF `(x, z, -y)`), the direction the part slides off. `order` is the removal order, 0 first.
- `mesh` equals the name given to `part()`, and every part in the model has one entry. Part ids are kebab-case.
- Connections: `type` is mechanical | electrical | fluid | gas | signal; `direction` is forward | both; `label` (max 60 chars) must not name the answer. Every part is connected, and all of them form one graph.
- Challenges: every part is the `target` or `answer` of at least one; `choices` includes the target; `distractors` excludes the answer; no repeated prompt.
- Facts come from the sources. Keep a list of anything added from general knowledge.

## 3. Check
`npm run check-machine -- <id>` builds the model, computes `explode`, validates this machine (warnings fail) and renders `assembled.png` and `exploded.png` in `.gen-logs/preview/<id>/`. Do not run those steps one by one. Fix what it reports, then look at both images together. Make at most one pass of visual fixes (hidden or floating parts, wrong intersections, bad framing), rerun it, and stop.

Interactive only: use Blender MCP while modelling if it is connected, and open `/?machine=<id>` in the web viewer to screenshot assembled, exploded and one quiz question (`npx playwright install chromium` if the browser is missing; keep temporary specs and screenshots out of the committed files).
Headless: the previews and `check-machine` are the check; say that the viewer was not tested.

## 4. Report
Parts list, simplifications, facts not from the sources, decisions taken headless, anything not tested. This is your last message; the dev UI shows it verbatim. Do not commit.
