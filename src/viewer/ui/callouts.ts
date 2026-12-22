import type { Machine } from '../../machine/types';
import type { Viewer } from '../Viewer';

/** Below this explode factor parts overlap too much to label them all. */
const SHOW_AT = 0.25;
/** Stages narrower than this only label the selected part. */
const NARROW = 600;
const ROW = 20;
const STUB = 14;
const EDGE = 8;

/** Spread sorted label rows so they do not overlap, staying inside [min, max]. */
export function stack(ys: number[], min: number, max: number, gap: number): number[] {
  const out = ys.map((y) => Math.max(min, Math.min(max, y)));
  for (let i = 1; i < out.length; i++) out[i] = Math.max(out[i]!, out[i - 1]! + gap);
  for (let i = out.length - 1; i >= 0; i--) out[i] = Math.min(out[i]!, i === out.length - 1 ? max : out[i + 1]! - gap);
  return out;
}

/** Leader-line part names over the 3D view. Hidden while parts fly, and during a quiz: they are the answers. */
export function mountCallouts(stage: HTMLElement, machine: Machine, viewer: Viewer): void {
  const NS = 'http://www.w3.org/2000/svg';
  const layer = document.createElement('div');
  layer.id = 'callouts';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  layer.append(svg);
  stage.append(layer);

  const items = machine.parts.map((p) => {
    const label = document.createElement('button');
    label.type = 'button';
    label.textContent = p.name;
    label.dataset.label = p.id;
    label.onclick = () => viewer.store.set('selectedId', p.id);
    label.onpointerenter = () => viewer.store.set('hoveredId', p.id);
    label.onpointerleave = () => viewer.store.set('hoveredId', null);
    const line = document.createElementNS(NS, 'polyline');
    const dot = document.createElementNS(NS, 'circle');
    dot.setAttribute('r', '2.5');
    svg.append(line, dot);
    layer.append(label);
    return { id: p.id, label, line, dot, x: 0, y: 0, w: 0 };
  });

  viewer.onRender(() => {
    const { quiz, selectedId, explode } = viewer.store.state;
    const hide = quiz || viewer.moving; // names are quiz answers; in flight they only jitter
    layer.hidden = hide;
    if (hide) return;
    const box = layer.getBoundingClientRect();
    const narrow = box.width < NARROW;
    const shown = items.filter((it) => {
      const on = it.id === selectedId || (!narrow && explode >= SHOW_AT);
      it.label.hidden = !on;
      it.line.style.display = it.dot.style.display = on ? '' : 'none';
      it.label.classList.toggle('mark', it.id === selectedId);
      it.line.classList.toggle('mark', it.id === selectedId);
      it.dot.classList.toggle('mark', it.id === selectedId);
      return on;
    });
    // columns sit beside the whole model, so they do not jump with the selection
    const span = viewer.screenSpan();
    const minX = span.min - box.left, maxX = span.max - box.left, mid = (minX + maxX) / 2;
    for (const it of shown) {
      const a = viewer.partScreen(it.id);
      it.x = a.x - box.left; it.y = a.y - box.top; it.w = it.label.offsetWidth;
    }
    for (const left of [true, false]) {
      const side = shown.filter((it) => (it.x < mid) === left).sort((a, b) => a.y - b.y);
      const ys = stack(side.map((it) => it.y), ROW, box.height - ROW, ROW);
      side.forEach((it, i) => {
        const y = ys[i]!;
        const end = left
          ? Math.max(it.w + EDGE, minX - STUB - 12)
          : Math.min(box.width - it.w - EDGE, maxX + STUB + 12);
        const elbow = left ? end + STUB : end - STUB;
        it.label.style.transform = `translate(${left ? end - it.w : end}px, ${y}px) translateY(-50%)`;
        it.line.setAttribute('points', `${it.x},${it.y} ${elbow},${y} ${end},${y}`);
        it.dot.setAttribute('cx', String(it.x));
        it.dot.setAttribute('cy', String(it.y));
      });
    }
  });
}
