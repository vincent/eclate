import type { Viewer } from '../Viewer';

export function mountControls(el: HTMLElement, v: Viewer): void {
  el.innerHTML = `
   <button id="btn-explode">Explode</button>
   <span class="ruler">
    <input id="slider" type="range" min="0" max="1" step="0.01" value="0" aria-label="Explode">
    <span class="scale" aria-hidden="true"><span>0</span><span>50</span><span>100</span></span>
   </span>
   <label><input id="lines" type="checkbox"> Connections</label>
   <label><input id="traces" type="checkbox"> Trace lines</label>
   <button id="btn-reset">Reset view</button>`;
  const q = <T extends HTMLElement>(s: string) => el.querySelector<T>(s)!;
  const slider = q<HTMLInputElement>('#slider');
  const btn = q<HTMLButtonElement>('#btn-explode');
  slider.oninput = () => v.setExplode(parseFloat(slider.value));
  btn.onclick = () => v.explodeTo(v.store.state.explode > 0.5 ? 0 : 1);
  q<HTMLInputElement>('#lines').onchange = (e) => v.store.set('showLines', (e.target as HTMLInputElement).checked);
  q<HTMLInputElement>('#traces').onchange = (e) => v.store.set('showTraces', (e.target as HTMLInputElement).checked);
  q('#btn-reset').onclick = () => v.resetView();
  // Dev server and desktop app only: the web build has no generator, so no dialog.
  if (import.meta.env.DEV || import.meta.env.MODE === 'desktop') void import('./generate').then((m) => m.mountGenerate(el));
  v.store.on((s, k) => {
    if (k !== 'explode') return;
    slider.value = String(s.explode);
    btn.textContent = s.explode > 0.5 ? 'Assemble' : 'Explode';
  });
}
