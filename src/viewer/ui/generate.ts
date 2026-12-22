/**
 * "Generate machine" dialog. Dev server only: controls.ts imports this behind import.meta.env.DEV,
 * and the API it calls (/__generate, scripts/generate/vite-plugin.ts) exists only under `npm run dev`.
 * Wire types mirror GenEvent in scripts/generate/runner.ts.
 */
import type { Machine } from '../../machine/types';

type Issue = { severity: 'error' | 'warning'; code: string; message: string };
type GenEvent =
  | { type: 'start'; jobId: string; id: string }
  | { type: 'step'; label: string }
  | { type: 'text'; text: string }
  | { type: 'log'; text: string }
  | { type: 'result'; text: string; costUsd?: number; isError: boolean; stats?: { durationMs?: number } }
  | { type: 'done'; status: 'ok' | 'invalid' | 'failed' | 'cancelled' | 'timeout'; issues: Issue[]; files: string[]; exitCode: number | null; message: string };

const API = '/__generate';
const HEADERS = { 'X-Eclate': '1' };
const EXTS = '.pdf,.png,.jpg,.jpeg,.webp,.md,.txt';
const isSource = (f: File) => EXTS.split(',').some((x) => f.name.toLowerCase().endsWith(x));
export const slugify = (s: string) => s.toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

// Laid out as a parts list: a fixed head and foot, ruled rows between them.
const CSS = `
#gen-dlg{width:min(640px,92vw);max-height:88vh;background:var(--paper);color:var(--ink);border:1px solid var(--ink);padding:0;overflow:hidden}
#gen-dlg::backdrop{background:oklch(0.18 0.06 260 / 0.75)}
#gen-dlg .sheet{display:flex;flex-direction:column;max-height:calc(88vh - 2px)}
#gen-dlg .hd{display:flex;border-bottom:1px solid var(--ink)}
#gen-dlg h3{flex:1;min-width:0;margin:0;padding:12px 16px;font-size:22px;font-weight:600;line-height:1.2;overflow-wrap:anywhere}
#gen-dlg h3.name{text-transform:uppercase}
#gen-dlg .time{box-sizing:content-box;min-width:7ch;display:flex;align-items:center;justify-content:flex-end;padding:0 16px;border-left:1px solid var(--rule);font-variant-numeric:tabular-nums;white-space:nowrap}
#gen-dlg .status,#gen-dlg .warn,#gen-dlg .note,#gen-dlg .sum{padding:8px 16px;border-bottom:1px solid var(--rule);overflow-wrap:anywhere}
#gen-dlg .status{flex:none;max-height:30vh;overflow:auto;white-space:pre-wrap}
#gen-dlg .warn{color:var(--bad)}#gen-dlg .warn::before{content:'\\2717  '}
#gen-dlg .st-ok{color:var(--ok)}#gen-dlg .st-bad{color:var(--bad)}
#gen-dlg .body{flex:1;min-height:0;overflow:auto}
#gen-dlg .note,#gen-dlg small{font-size:13px;color:var(--ink-soft)}
#gen-dlg .field{display:grid;grid-template-columns:112px minmax(0,1fr);border-bottom:1px solid var(--rule)}
#gen-dlg .field>label{padding:14px 16px;border-right:1px solid var(--rule)}
#gen-dlg .field>div{display:flex;flex-direction:column;gap:4px;padding:8px 12px}
#gen-dlg .body>:last-child{border-bottom:0}
#gen-dlg input{width:100%;box-sizing:border-box;min-height:36px;padding:6px 8px;border:1px solid var(--rule);background:var(--paper-deep);color:inherit;font:inherit}
#gen-dlg input::file-selector-button{margin-right:10px;padding:2px 10px;border:1px solid var(--rule);background:var(--paper);color:inherit;font:inherit;cursor:pointer}
#gen-dlg input::file-selector-button:hover{background:var(--hover)}
#gen-dlg ol{list-style:none;margin:0;padding:0;counter-reset:step}
#gen-dlg li{counter-increment:step;display:grid;grid-template-columns:44px minmax(0,1fr);border-bottom:1px solid var(--rule)}
#gen-dlg li:last-child{border-bottom:0}
#gen-dlg li::before{content:counter(step);padding:6px 0;border-right:1px solid var(--rule);text-align:center;font-variant-numeric:tabular-nums}
#gen-dlg li.cur::before{background:var(--ink);color:var(--paper);font-weight:600}
#gen-dlg li span{padding:6px 14px;overflow-wrap:anywhere}
#gen-dlg table{width:100%;table-layout:fixed;border-collapse:separate;border-spacing:0}
#gen-dlg th,#gen-dlg td{padding:6px 14px;border-bottom:1px solid var(--rule);text-align:left;vertical-align:top;overflow-wrap:anywhere}
#gen-dlg th{position:sticky;top:0;background:var(--paper);font-size:12px;font-weight:500;color:var(--ink-soft)}
#gen-dlg th.n{width:44px}#gen-dlg th.sev{width:96px}#gen-dlg th.grp{width:38%}
#gen-dlg .n{padding-left:0;padding-right:0;border-right:1px solid var(--rule);text-align:center;font-variant-numeric:tabular-nums}
#gen-dlg details{border-bottom:1px solid var(--rule)}
#gen-dlg summary{display:grid;grid-template-columns:44px minmax(0,1fr);align-items:center;min-height:44px;list-style:none;cursor:pointer}
#gen-dlg summary::-webkit-details-marker{display:none}
#gen-dlg summary::before{content:'+';align-self:stretch;display:flex;align-items:center;justify-content:center;border-right:1px solid var(--rule);margin-right:14px;font-size:16px}
#gen-dlg details[open]>summary{border-bottom:1px solid var(--rule)}
#gen-dlg details[open]>summary::before{content:'\\2212'}
#gen-dlg summary:hover{background:var(--hover)}
#gen-dlg pre{margin:0;padding:10px 16px;white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;background:var(--paper-deep)}
#gen-dlg .foot{display:flex;justify-content:flex-end;border-top:1px solid var(--ink)}
#gen-dlg .foot>*{display:flex;align-items:center;justify-content:center;min-width:104px;min-height:48px;padding:0 18px;border:0;border-left:1px solid var(--rule);background:transparent;color:inherit;font:inherit;text-decoration:none;cursor:pointer}
#gen-dlg .foot>:hover:not(:disabled){background:var(--hover)}
#gen-dlg .foot>:active:not(:disabled){background:oklch(0.96 0.012 250 / 0.2)}
#gen-dlg .foot>:disabled{opacity:.45;cursor:default}
#gen-dlg .foot>.primary{background:var(--ink);border-left-color:var(--ink);color:var(--paper);font-weight:600}
#gen-dlg .foot>.primary:hover:not(:disabled),#gen-dlg .foot>.primary:active:not(:disabled){background:var(--ink-soft)}
#gen-dlg .foot>.primary:focus-visible{outline-color:var(--paper);outline-offset:-5px}
@media (max-width:700px){
#gen-dlg .field{grid-template-columns:minmax(0,1fr)}#gen-dlg .field>label{padding:8px 12px 0;border-right:0}#gen-dlg .field>div{padding-top:4px}
#gen-dlg input{min-height:44px}#gen-dlg .foot>*{flex:1;min-width:0}#gen-dlg .foot>:first-child{border-left:0}}
#gen-drop{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;box-sizing:border-box;margin:0;border:0;padding:var(--m);background:oklch(0.18 0.06 260 / 0.75);color:var(--ink);pointer-events:none}
#gen-drop div{height:100%;box-sizing:border-box;border:2px dashed var(--mark);display:flex;align-items:center;justify-content:center;padding:16px}
#gen-drop p{margin:0;padding:16px 24px;background:var(--paper);border:1px solid var(--ink);text-align:center}
#gen-drop strong{display:block;font-size:22px;font-weight:600}#gen-drop small{font-size:13px;color:var(--ink-soft)}
#btn-generate.busy{animation:genpulse 1.2s infinite}@keyframes genpulse{50%{opacity:.5}}
@media (prefers-reduced-motion:reduce){#btn-generate.busy{animation:none;text-decoration:underline}}
`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
}

/** A ruled table. `cols` are [heading, class]; all content goes in as text nodes. */
function table(label: string, cols: [string, string?][], rows: string[][], rowProps: Partial<HTMLTableRowElement> = {}): HTMLTableElement {
  const cells = (tag: 'th' | 'td', texts: string[]) => texts.map((text, i) => el(tag, { className: cols[i]?.[1] ?? '' }, text));
  const node = el('table', {},
    el('thead', {}, el('tr', {}, ...cells('th', cols.map(([heading]) => heading)))),
    el('tbody', {}, ...rows.map((row) => el('tr', rowProps, ...cells('td', row)))),
  );
  node.setAttribute('aria-label', label);
  return node;
}

const fold = (title: string, content: Node, open = false) => el('details', { open }, el('summary', {}, title), content);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Fills `into` with the parts of the machine just generated, and titles the sheet with its name. */
async function listParts(id: string, into: HTMLElement, title: HTMLElement): Promise<boolean> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}${encodeURIComponent(id)}/machine.json`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const m = (await res.json()) as Machine;
    const rows = m.parts.map((p, i) => [String(i + 1), p.name, p.group ?? '–']);
    const questions = m.challenges.filter((c) => c.kind !== 'symptom-suspects').length; // the quiz ignores those
    into.replaceChildren(
      table('Parts list', [['No.', 'n'], ['Part'], ['Group', 'grp']], rows, { lang: m.lang }),
      el('div', { className: 'sum' }, [plural(m.parts.length, 'part'), plural(m.connections.length, 'link'), plural(questions, 'question')].join(' · ')),
    );
    Object.assign(title, { textContent: m.name, lang: m.lang, className: 'name' });
    return true;
  } catch (e) {
    into.replaceChildren(el('div', { className: 'sum' }, `Parts list unavailable: ${(e as Error).message}`));
    return false;
  }
}

async function toBase64(f: File): Promise<string> {
  const bytes = new Uint8Array(await f.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Reads an SSE response body and calls `on` for each event. */
async function readEvents(res: Response, on: (e: GenEvent) => void): Promise<void> {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buf += value;
    let i: number;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, i);
      buf = buf.slice(i + 2);
      if (chunk.startsWith('data: ')) on(JSON.parse(chunk.slice(6)));
    }
  }
}

// Per-tab memory (sessionStorage survives a reload, not a new tab): which job this tab is watching,
// and whether the user already dealt with its result. Lets a reload resume without a fresh tab
// ever popping up somebody's old result.
const WATCH_KEY = 'eclate:gen:watch';
const SEEN_KEY = 'eclate:gen:seen';
const get = (k: string) => { try { return sessionStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string) => { try { sessionStorage.setItem(k, v); } catch { /* storage unavailable */ } };
const isSeen = (id: string) => get(SEEN_KEY) === id;
const markSeen = (id: string) => set(SEEN_KEY, id);
const markWatched = (id: string) => set(WATCH_KEY, id);
const isWatched = (id: string) => get(WATCH_KEY) === id;

export function mountGenerate(controls: HTMLElement): void {
  if (document.getElementById('btn-generate')) return;
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);

  const btn = document.createElement('button');
  btn.id = 'btn-generate';
  btn.textContent = 'Generate machine';
  controls.append(btn);

  const dlg = document.createElement('dialog');
  dlg.id = 'gen-dlg';
  dlg.setAttribute('aria-labelledby', 'gen-title');
  document.body.append(dlg);

  let jobId = '';
  let running = false;
  let machineId = '';
  let timer = 0;

  function showForm(problem?: string, initial: File[] = []): void {
    dlg.replaceChildren();
    const form = el('form', { className: 'sheet' });
    form.method = 'dialog';
    const id = el('input', { type: 'text', name: 'id', placeholder: 'e.g. coffee-grinder', pattern: '[a-z0-9]+(-[a-z0-9]+)*', required: true, maxLength: 40 });
    const variant = el('input', { type: 'text', name: 'variant', placeholder: 'optional, e.g. "model WT7200C", "le tout en français"' });
    const files = el('input', { type: 'file', multiple: true, accept: EXTS });
    const url = el('input', { type: 'url', placeholder: 'https://… (optional)' });
    let idTouched = false;
    id.oninput = () => (idTouched = true);
    const suggest = (s: string) => { if (!idTouched && s) id.value = slugify(s); };
    files.onchange = () => suggest(files.files?.[0]?.name ?? '');
    url.onchange = () => { try { suggest(new URL(url.value).pathname.split('/').filter(Boolean).pop() ?? new URL(url.value).hostname); } catch { /* ignore */ } };
    const err = el('div', { className: 'warn' });
    err.setAttribute('role', 'alert');
    err.hidden = !problem;
    err.textContent = problem ?? '';
    const start = el('button', { type: 'submit', className: 'primary' }, 'Generate');
    const close = el('button', { type: 'button' }, 'Close');
    close.onclick = () => dlg.close();
    const field = (label: string, input: HTMLInputElement, hint?: string) => {
      input.id = `gen-${label.toLowerCase().replaceAll(' ', '-')}`;
      const value = el('div', {}, input);
      if (hint) {
        value.append(el('small', { id: `${input.id}-hint` }, hint));
        input.setAttribute('aria-describedby', `${input.id}-hint`);
      }
      return el('div', { className: 'field' }, el('label', { htmlFor: input.id }, label), value);
    };
    form.append(
      el('div', { className: 'hd' }, el('h3', { id: 'gen-title' }, 'Generate a machine from a source')),
      err,
      el('div', { className: 'body' },
        el('div', { className: 'note' }, 'Runs your local claude CLI with the new-machine skill (minutes, uses API credit). Give at least one file or link, from sources you trust.'),
        field('Machine id', id),
        field('Files', files, 'PDF, PNG, JPG, WebP, MD or TXT'),
        field('Link', url),
        field('Variant', variant),
      ),
      el('div', { className: 'foot' }, close, start),
    );
    form.onsubmit = async (ev) => {
      ev.preventDefault();
      start.disabled = true;
      err.hidden = true;
      try {
        const body = {
          id: id.value.trim(), variant: variant.value.trim() || undefined, url: url.value.trim() || undefined,
          files: await Promise.all([...(files.files ?? [])].map(async (f) => ({ name: f.name, dataBase64: await toBase64(f) }))),
        };
        const res = await fetch(`${API}/jobs`, { method: 'POST', headers: { ...HEADERS, 'content-type': 'application/json' }, body: JSON.stringify(body) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
        machineId = body.id;
        jobId = data.jobId;
        markWatched(jobId);
        showRun();
      } catch (e) {
        err.textContent = (e as Error).message;
        err.hidden = false;
        start.disabled = false;
      }
    };
    dlg.append(form);
    if (initial.length) select(initial);
  }

  /** Puts dropped files in the open form's file input, as if the user had picked them. */
  function select(dropped: File[]): void {
    const input = dlg.querySelector<HTMLInputElement>('input[type=file]')!;
    const ok = dropped.filter(isSource);
    const dt = new DataTransfer();
    for (const f of ok) dt.items.add(f);
    input.files = dt.files;
    input.dispatchEvent(new Event('change')); // suggests the id
    const skipped = dropped.filter((f) => !isSource(f)).map((f) => f.name);
    if (!skipped.length) return;
    const warn = dlg.querySelector<HTMLElement>('.warn')!;
    warn.textContent = [warn.textContent, `Ignored (unsupported type): ${skipped.join(', ')}`].filter(Boolean).join(' · ');
    warn.hidden = false;
  }

  /** Progress view for a job. `startedAt` lets a reattached page show the true elapsed time. */
  function showRun(startedAt = Date.now()): void {
    running = true;
    btn.classList.add('busy');
    dlg.replaceChildren();
    const title = el('h3', { id: 'gen-title' }, `Generating “${machineId}”`);
    const time = el('span', { className: 'time' });
    const status = el('div', { className: 'status' }, 'Working…');
    status.setAttribute('role', 'status'); // announced when the job ends; the clock stays out of it
    const steps = el('ol');
    const body = el('div', { className: 'body' }, steps);
    const cancel = el('button', { type: 'button' }, 'Cancel');
    const hide = el('button', { type: 'button' }, 'Hide');
    hide.onclick = () => dlg.close();
    cancel.onclick = () => { cancel.disabled = true; void fetch(`${API}/jobs/${jobId}/cancel`, { method: 'POST', headers: HEADERS }); };
    const actions = el('div', { className: 'foot' }, hide, cancel);
    dlg.append(el('div', { className: 'sheet' }, el('div', { className: 'hd' }, title, time), status, body, actions));

    let cost = '';
    let report = '';
    let durationMs: number | undefined;
    const tick = () => { time.textContent = `${clock(Math.floor((Date.now() - startedAt) / 1000))}${cost}`; };
    timer = window.setInterval(tick, 1000);
    tick();

    const settle = () => {
      const cur = steps.querySelector('.cur');
      cur?.classList.remove('cur');
      cur?.removeAttribute('aria-current');
    };
    const addStep = (label: string) => {
      settle();
      const li = el('li', { className: 'cur' }, el('span', {}, label));
      li.setAttribute('aria-current', 'step');
      steps.append(li);
      body.scrollTop = body.scrollHeight;
    };
    const finish = (e: Extract<GenEvent, { type: 'done' }>) => {
      running = false;
      clearInterval(timer);
      btn.classList.remove('busy');
      settle();
      const ok = e.status === 'ok';
      status.className = `status ${ok ? 'st-ok' : 'st-bad'}`;
      status.textContent = `${e.status.toUpperCase()}: ${e.message}`;
      // the run's own duration: the clock would be wrong for a result reopened later
      time.hidden = durationMs === undefined;
      time.textContent = durationMs === undefined ? '' : clock(Math.round(durationMs / 1000));
      title.textContent = machineId;

      const parts = el('div');
      const claude = report ? fold('Claude’s report', el('pre', {}, report)) : null;
      body.replaceChildren(parts);
      if (e.issues.length) body.append(table('Issues', [['Severity', 'sev'], ['Issue']], e.issues.map((i) => [i.severity.toUpperCase(), `${i.code}: ${i.message}`])));
      if (!ok && e.files.length) body.append(table('Partial files', [['Partial files kept']], e.files.map((f) => [f])));
      if (steps.children.length) body.append(fold(`Build steps (${steps.children.length})`, steps, !ok));
      if (claude) body.append(claude);
      body.scrollTop = 0;

      const again = el('button', { type: 'button' }, 'New');
      const close = el('button', { type: 'button' }, 'Close');
      again.onclick = () => { markSeen(jobId); showForm(); };
      close.onclick = () => { markSeen(jobId); dlg.close(); };
      actions.replaceChildren(again, close);
      let primary: HTMLElement = close;
      if (ok) {
        const open = el('a', { className: 'primary', href: `/?machine=${encodeURIComponent(machineId)}` }, 'Open machine');
        open.onclick = () => markSeen(jobId);
        actions.append(open);
        primary = open;
        void listParts(machineId, parts, title).then((listed) => { if (!listed && claude) claude.open = true; });
      }
      if (dlg.open) primary.focus();
    };

    void (async () => {
      try {
        const res = await fetch(`${API}/jobs/${jobId}/events`, { headers: HEADERS });
        await readEvents(res, (e) => {
          if (e.type === 'step') addStep(e.label);
          else if (e.type === 'result') {
            report = e.text;
            durationMs = e.stats?.durationMs;
            if (e.costUsd !== undefined) cost = ` · $${e.costUsd.toFixed(2)}`;
          } else if (e.type === 'done') finish(e);
        });
      } catch (e) {
        if (running) finish({ type: 'done', status: 'failed', issues: [], files: [], exitCode: null, message: `Lost connection to the dev server: ${(e as Error).message}` });
      }
    })();
  }

  type JobInfo = { jobId: string; id: string; startedAt: number; finished: boolean };
  const attach = (j: JobInfo) => { jobId = j.jobId; machineId = j.id; markWatched(j.jobId); showRun(j.startedAt); };
  /** Worth reattaching: still running, or finished while this tab was watching and not yet acknowledged. */
  const pending = (j: JobInfo | null | undefined): j is JobInfo => !!j && (!j.finished || (isWatched(j.jobId) && !isSeen(j.jobId)));

  // After a page reload the server still has the job; reconnect (its event history replays).
  // Running: just pulse the button. Finished while this tab watched it and unseen: open the dialog so the result is not missed.
  void (async () => {
    try {
      const s = await (await fetch(`${API}/status`, { headers: HEADERS })).json();
      if (running || dlg.firstChild || !pending(s.job)) return;
      attach(s.job);
      if (s.job.finished) dlg.showModal();
    } catch { /* API not available: leave the button as is */ }
  })();

  /** Opens the dialog, optionally with files dropped on the page. A running job takes precedence over them. */
  async function open(dropped: File[] = []): Promise<void> {
    if (!dlg.open) dlg.showModal();
    if (running) return;
    if (dropped.length) {
      if (dlg.querySelector('form')) return select(dropped);
      // a finished result on screen makes way for the new request
      if (dlg.firstChild) { markSeen(jobId); dlg.replaceChildren(); }
    }
    let problem: string | undefined;
    let job: JobInfo | null | undefined;
    try {
      const res = await fetch(`${API}/status`, { headers: HEADERS });
      const s = await res.json();
      job = s.job;
      if (!res.ok) problem = s.error ?? `HTTP ${res.status}`;
      else if (!s.ok) problem = s.problems.join('. ');
      else if (s.busy) problem = 'Another generation is already running.';
    } catch (e) { problem = `Generate API not reachable: ${(e as Error).message}`; }
    if (dlg.firstChild) return;
    if (pending(job) && (!job.finished || !dropped.length)) return attach(job);
    if (job && dropped.length) markSeen(job.jobId);
    showForm(problem, dropped);
  }
  btn.onclick = () => void open();

  // Shown while a file is over the window. A popover sits in the top layer, so it also covers the open dialog.
  const dropTitle = el('strong');
  const types = EXTS.replaceAll('.', '').replaceAll(',', ', ').toUpperCase();
  const overlay = el('div', { id: 'gen-drop', popover: 'manual' }, el('div', {}, el('p', {}, dropTitle, el('small', {}, types))));
  document.body.append(overlay);

  // File drops anywhere on the page. dragover and drop cancel the default, or the browser would navigate to the file.
  const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
  window.addEventListener('dragover', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dropTitle.textContent = running ? 'Generation running: drop to see progress' : 'Drop to generate a machine';
    if (!overlay.matches(':popover-open')) overlay.showPopover();
  });
  // no relatedTarget: the drag left the window (or was cancelled), not just moved between elements
  window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) overlay.hidePopover(); });
  window.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    overlay.hidePopover();
    const dropped = [...e.dataTransfer!.files];
    if (dropped.some(isSource)) void open(dropped);
  });
}
