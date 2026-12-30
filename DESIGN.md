# Design

## Overview

Blueprint drawing sheet: deep blue paper with a fine grid, white line art, a double frame with zone ticks, and a title block. Source: the user's mockup (heat pump exploded view).

## Colors

Committed strategy: blue carries the surface. Tokens live in `src/viewer/ui/blueprint.css` (3D equivalents in `src/viewer/blueprint.ts`).

- `--paper` oklch(0.37 0.12 260): sheet and panels.
- `--ink` oklch(0.96 0.012 250): text and lines.
- `--ink-soft` oklch(0.85 0.04 255): secondary text.
- `--rule` ink at 45%: dividers and frame.
- `--mark` oklch(0.85 0.14 88): part in focus only, always with hatching or a label.
- `--ok` / `--bad`: quiz feedback, always with ✓ / ✗ or words.

## Typography

Dosis (self-hosted, 400 to 600). Fixed scale: 12, 13, 14, 16, 22px. Callout labels and title block name are uppercase.

## Elevation

Flat. No shadows, no radius. Regions are separated by 1px rules.

## Components

- Toolbar cells: full-height, divided by rules, hover lightens the cell, focus is a 2px inset outline.
- Explode slider: ruler with ticks at 0, 50, 100.
- Callout: dot on the part, leader line, uppercase name. Clickable.
- Parts list: ruled rows, narrow number column divided by a rule, small soft headings. Current row: number cell inverted. Used by the generate dialog.
- Info panel: hatched swatch and name, prose, connection list with dashed-line swatch.
- Project page: opened by clicking the title (`#about` hash), over the app. Heading and text on the left, contents on the right (dashed swatch per entry, current one hatched in `--mark`), a card with GitHub and back cells, and a Nota strip. Text in `src/viewer/ui/about.ts` restates the README.
- Title block: machine name, view state, three cells (part number, links, explode %).
