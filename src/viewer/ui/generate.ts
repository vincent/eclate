/**
 * "Generate machine" dialog. Dev server only: controls.ts imports this behind import.meta.env.DEV,
 * and the API it calls (/__generate, scripts/generate/vite-plugin.ts) exists only under `npm run dev`.
 * Wire types mirror GenEvent in scripts/generate/runner.ts.
 */
type Issue = { severity: 'error' | 'warning'; code: string; message: string };
type GenEvent =
  | { type: 'start'; jobId: string; id: string }
  | { type: 'step'; label: string }
  | { type: 'text'; text: string }
  | { type: 'log'; text: string }
  | { type: 'result'; text: string; costUsd?: number; isError: boolean }
  | { type: 'done'; status: 'ok' | 'invalid' | 'failed' | 'cancelled' | 'timeout'; issues: Issue[]; files: string[]; exitCode: number | null; message: string };

const API = '/__generate';
const HEADERS = { 'X-Partlab': '1' };
const EXTS = '.pdf,.png,.jpg,.jpeg,.webp,.md,.txt';
const isSource = (f: File) => EXTS.split(',').some((x) => f.name.toLowerCase().endsWith(x));
export const slugify = (s: string) => s.toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

const CSS = `
#gen-dlg{width:min(640px,92vw);max-height:88vh;background:var(--paper);color:var(--ink);border:1px solid var(--ink);padding:0;overflow:hidden}
#gen-dlg::backdrop{background:oklch(0.18 0.06 260 / 0.75)}
#gen-dlg form,#gen-dlg .run{display:flex;flex-direction:column;gap:12px;padding:20px;max-height:88vh;box-sizing:border-box;overflow:auto}
#gen-dlg h3{margin:0;font-size:22px;font-weight:600}#gen-dlg label{display:flex;flex-direction:column;gap:4px;font-size:14px}
#gen-dlg input{padding:8px;border:1px solid var(--rule);background:var(--paper-deep);color:inherit;font:inherit}
#gen-dlg .row{display:flex;gap:8px;justify-content:flex-end;align-items:center}
#gen-dlg .warn{border:1px solid var(--bad);color:var(--bad);padding:8px;font-size:14px}
#gen-dlg .hint{font-size:13px;color:var(--ink-soft)}
#gen-dlg ol{margin:0;padding-left:20px;font-size:14px;max-height:220px;overflow:auto}#gen-dlg li.cur{color:var(--mark)}#gen-dlg li.cur::marker{content:'\\25B6  '}
#gen-dlg pre{margin:0;white-space:pre-wrap;font-size:12px;background:var(--paper-deep);padding:8px;max-height:240px;overflow:auto}
#gen-dlg .st-ok{color:var(--ok)}#gen-dlg .st-bad{color:var(--bad)}
#gen-dlg a.btn,#gen-dlg button{padding:8px 14px;min-height:36px;border:1px solid var(--rule);background:transparent;color:inherit;font:inherit;text-decoration:none;cursor:pointer;display:inline-flex;align-items:center}
#gen-dlg a.btn:hover,#gen-dlg button:hover{background:var(--hover)}
#gen-dlg button.primary,#gen-dlg a.primary{background:var(--ink);border-color:var(--ink);color:var(--paper);font-weight:600}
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
const WATCH_KEY = 'partlab:gen:watch';
const SEEN_KEY = 'partlab:gen:seen';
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
  document.body.append(dlg);

  let jobId = '';
  let running = false;
  let machineId = '';
  let timer = 0;

  function showForm(problem?: string, initial: File[] = []): void {
    dlg.replaceChildren();
    const form = el('form');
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
    err.hidden = !problem;
    err.textContent = problem ?? '';
    const start = el('button', { type: 'submit', className: 'primary' }, 'Generate');
    const close = el('button', { type: 'button' }, 'Close');
    close.onclick = () => dlg.close();
    form.append(
      el('h3', {}, 'Generate a machine from a source'),
      el('div', { className: 'hint' }, 'Runs your local claude CLI with the new-machine skill (minutes, uses API credit). Use sources you trust.'),
      err,
      el('label', {}, 'Machine id', id),
      el('label', {}, 'Documents or images (PDF, PNG, JPG, WebP, MD, TXT)', files),
      el('label', {}, 'Link', url),
      el('label', {}, 'Variant', variant),
      el('div', { className: 'row' }, close, start),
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
    const status = el('div', {}, 'Starting…');
    const steps = el('ol');
    const report = el('pre');
    report.hidden = true;
    const issues = el('pre');
    issues.hidden = true;
    const actions = el('div', { className: 'row' });
    const cancel = el('button', { type: 'button' }, 'Cancel');
    const hide = el('button', { type: 'button' }, 'Hide');
    hide.onclick = () => dlg.close();
    cancel.onclick = () => { cancel.disabled = true; void fetch(`${API}/jobs/${jobId}/cancel`, { method: 'POST', headers: HEADERS }); };
    actions.append(hide, cancel);
    const run = el('div', { className: 'run' }, el('h3', {}, `Generating “${machineId}”`), status, steps, report, issues, actions);
    dlg.append(run);

    const t0 = startedAt;
    let cost = '';
    const tick = () => { const s = Math.floor((Date.now() - t0) / 1000); status.textContent = `Working… ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}${cost}`; };
    timer = window.setInterval(tick, 1000);
    tick();

    const addStep = (label: string) => { steps.querySelector('.cur')?.classList.remove('cur'); steps.append(el('li', { className: 'cur' }, label)); steps.scrollTop = steps.scrollHeight; };
    const finish = (e: Extract<GenEvent, { type: 'done' }>) => {
      running = false;
      clearInterval(timer);
      btn.classList.remove('busy');
      steps.querySelector('.cur')?.classList.remove('cur');
      status.className = e.status === 'ok' ? 'st-ok' : 'st-bad';
      status.textContent = `${e.status.toUpperCase()}: ${e.message}`;
      const lines = [...e.issues.map((i) => `${i.severity.toUpperCase()} ${i.code} ${i.message}`)];
      if (e.status !== 'ok' && e.files.length) lines.push('', 'Partial files kept:', ...e.files.map((f) => `  ${f}`));
      if (lines.length) { issues.textContent = lines.join('\n'); issues.hidden = false; }
      actions.replaceChildren(el('button', { type: 'button' }, 'New'), el('button', { type: 'button' }, 'Close'));
      (actions.children[0] as HTMLButtonElement).onclick = () => { markSeen(jobId); showForm(); };
      (actions.children[1] as HTMLButtonElement).onclick = () => { markSeen(jobId); dlg.close(); };
      if (e.status === 'ok') {
        const open = el('a', { className: 'btn primary', href: `/?machine=${encodeURIComponent(machineId)}` }, 'Open machine');
        open.onclick = () => markSeen(jobId);
        actions.append(open);
      }
    };

    void (async () => {
      try {
        const res = await fetch(`${API}/jobs/${jobId}/events`, { headers: HEADERS });
        await readEvents(res, (e) => {
          if (e.type === 'step') addStep(e.label);
          else if (e.type === 'result') {
            report.textContent = e.text; report.hidden = !e.text;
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
