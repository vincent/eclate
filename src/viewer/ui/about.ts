/**
 * Project page: opened by the title ("Éclaté", top-left), shown at the `#about` hash.
 * The text restates README.md and docs/authoring.md; keep them in step.
 * Lettering is English, like the rest of the chrome.
 */

const REPO = 'https://github.com/vincent/eclate';
const SECTIONS = [
  { id: 'summary', title: 'Summary' },
  { id: 'install', title: 'Install locally' },
  { id: 'runtime', title: 'Runtime dependencies' },
  { id: 'generate', title: 'Generate a machine' },
  { id: 'links', title: 'Links' },
] as const;

const ext = (href: string, text: string): string => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;
const code = (text: string): string => `<pre><code>${text}</code></pre>`;

const BODY: Record<(typeof SECTIONS)[number]['id'], string> = {
  summary: `
    <p class="lead">Turn a service manual into a 3D machine you can take apart, study and quiz yourself on.</p>
    <p>Éclaté is an educational game for vocational students and curious adults. Drag one slider from assembled to fully exploded, pick any part to read what it is, how it works and what it connects to, then quiz yourself: identify parts, match them to their job, find what they connect to. Parts you miss come back sooner, and progress stays in your browser.</p>
    <p>A machine is plain data: a <code>model.glb</code> and a <code>machine.json</code> (parts, connections, questions). The engine knows nothing about any particular machine, and Claude can write new ones from a PDF, an image or a web page. Nine machines are included, from a diesel generator to a washing machine.</p>
    <p>It is a static site written in TypeScript with three.js and Vite, also packaged as a desktop app.</p>
    <p>${ext(REPO, 'Source on GitHub')}</p>`,
  install: `
    <p>You need <a href="https://nodejs.org" target="_blank" rel="noopener">Node.js</a> 22.22.2 or later, 24.15.0 or later, or 26 or later.</p>
    ${code(`git clone ${REPO}.git
cd eclate
npm install
npm run dev`)}
    <p>Open the URL Vite prints. Add <code>?machine=&lt;id&gt;</code> to go straight to one machine, for example <code>?machine=drain-pump</code>.</p>
    <p><code>npm run build</code> makes the static site, <code>npm test</code> runs the unit tests. If you would rather not build anything, ${ext(`${REPO}/releases/tag/nightly`, 'download the desktop app')}.</p>`,
  runtime: `
    <p>Viewing machines and taking quizzes needs nothing beyond the browser (or Node, to serve it). Generating a machine runs on your computer, in the dev server or the desktop app. The hosted web version cannot do it. Install:</p>
    <ul>
      <li><strong>Node.js</strong>, as above.</li>
      <li><strong>${ext('https://claude.com/claude-code', 'Claude Code')}</strong>: the <code>claude</code> command, logged in.</li>
      <li><strong>${ext('https://www.blender.org', 'Blender')}</strong>: the <code>blender</code> command, to build the 3D model.</li>
      <li><strong>pdftoppm</strong> (poppler), only to read PDF sources.</li>
    </ul>
    <p>On Windows, use the native <code>claude.exe</code>, and probably Git for Windows too. If the desktop app cannot find a tool, give its path in <code>config.json</code> in the app's data folder:</p>
    ${code(`{ "node": "/path/to/node", "claude": "/path/to/claude", "blender": "/path/to/blender" }`)}
    <p><strong>Cost and trust.</strong> A run takes minutes and spends API credit. It also runs code that Claude wrote after reading your source, so only use sources you trust.</p>`,
  generate: `
    <p>With the dev server or the desktop app running:</p>
    <ol>
      <li>Click <strong>Generate machine</strong> in the toolbar, or drop a file anywhere on the page.</li>
      <li>Give the machine an id, then add files (PDF, PNG, JPG, WebP, Markdown, text) and/or a link.</li>
      <li>Wait. Claude writes the Blender script, describes each part, maps the connections and writes the quiz, and the result is validated.</li>
      <li>Click <strong>Open machine</strong>. It joins the machine selector.</li>
    </ol>
    <p>From a terminal, the same thing:</p>
    ${code(`npm run generate -- manual.pdf https://example.com/page --id coffee-grinder
npm run check-machine -- coffee-grinder`)}
    <p><code>check-machine</code> rebuilds the model, solves the explode, validates and renders previews. A lighter generator, <code>npm run generate:json</code>, needs no Blender and makes a schematic model. Hand-writing a machine and every field are covered in ${ext(`${REPO}/blob/main/docs/authoring.md`, 'docs/authoring.md')}.</p>`,
  links: `
    <ul>
      <li>${ext(REPO, 'GitHub repository')}</li>
      <li>${ext(`${REPO}/issues`, 'Report a problem or ask for something')}</li>
      <li>${ext(`${REPO}/blob/main/docs/authoring.md`, 'Authoring guide')}</li>
      <li>${ext('https://vincent.github.io/eclate/', 'Play it in your browser')}</li>
      <li>${ext(`${REPO}/releases/tag/nightly`, 'Desktop app, nightly build')}</li>
    </ul>`,
};

export interface About {
  open(): void;
  close(): void;
  readonly isOpen: boolean;
}

export interface AboutOptions {
  app?: HTMLElement | null;
  /** The title's link; clicking it toggles the page. */
  link?: HTMLAnchorElement | null;
  win?: Window;
}

export function mountAbout(root: HTMLElement, opts: AboutOptions = {}): About {
  const doc = root.ownerDocument;
  const win = opts.win ?? (doc.defaultView as Window);
  const app = opts.app === undefined ? doc.getElementById('app') : opts.app;
  const link = opts.link === undefined ? doc.querySelector<HTMLAnchorElement>('#brand a') : opts.link;

  root.hidden = true;
  root.lang = 'en';
  root.innerHTML = `
    <header class="a-head"><h2 id="about-title" tabindex="-1">The project</h2></header>
    <div class="a-main">${SECTIONS.map((s, i) => `
      <section class="a-sec" id="about-${s.id}" aria-labelledby="about-${s.id}-h">
        <h3 id="about-${s.id}-h"><span class="n">${i + 1}</span>${s.title}</h3>
        ${BODY[s.id]}
      </section>`).join('')}
    </div>
    <nav class="a-toc" aria-label="Contents">
      <h3>Contents</h3>
      <ul>${SECTIONS.map((s, i) => `<li><button type="button" data-to="about-${s.id}"${i === 0 ? ' aria-current="true"' : ''}>${s.title}</button></li>`).join('')}</ul>
    </nav>
    <div class="a-card">
      <span class="q" aria-hidden="true">?</span>
      <span class="t"><strong>Project</strong><small>What Éclaté is, how to run it</small></span>
      <a class="cell" href="${REPO}" target="_blank" rel="noopener">GitHub</a>
      <button class="cell" type="button" data-close>Back to the machine</button>
    </div>
    <p class="a-nota"><b>Nota</b><span>Generating a machine runs on your computer and spends Claude API credit. The hosted web version only views and quizzes.</span></p>`;

  const main = root.querySelector<HTMLElement>('.a-main')!;
  const entries = [...root.querySelectorAll<HTMLButtonElement>('.a-toc button')];
  const secs = [...root.querySelectorAll<HTMLElement>('.a-sec')];
  const reduced = (): boolean => !!win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const isHash = (): boolean => win.location.hash === '#about';
  const intro = (): boolean => doc.body.classList.contains('intro');
  let shown = false;
  let focusPending = false;

  // the section at the top of the scroll area, or the last one once scrolled to the end
  const spy = (): void => {
    const top = main.getBoundingClientRect().top + 24;
    const atEnd = main.scrollHeight > main.clientHeight && main.scrollTop + main.clientHeight >= main.scrollHeight - 2;
    let at = atEnd ? secs.length - 1 : 0;
    if (!atEnd) secs.forEach((s, i) => { if (s.getBoundingClientRect().top <= top) at = i; });
    entries.forEach((b, i) => { if (i === at) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
  };
  main.addEventListener('scroll', spy, { passive: true });
  entries.forEach((b, i) => {
    b.onclick = () => {
      secs[i]!.scrollIntoView?.({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' });
      entries.forEach((x) => x.removeAttribute('aria-current'));
      b.setAttribute('aria-current', 'true');
    };
  });

  // While the title holds the page alone, the page is invisible: the link stays inert and focus waits.
  const syncIntro = (): void => {
    link?.toggleAttribute('inert', intro());
    if (!intro() && focusPending && shown) { focusPending = false; root.querySelector<HTMLElement>('#about-title')!.focus(); }
  };
  new MutationObserver(syncIntro).observe(doc.body, { attributes: true, attributeFilter: ['class'] });
  syncIntro();

  const apply = (): void => {
    const want = isHash();
    if (want === shown) return;
    shown = want;
    root.hidden = !want;
    doc.body.classList.toggle('about', want);
    if (app) { app.toggleAttribute('inert', want); if (want) app.setAttribute('aria-hidden', 'true'); else app.removeAttribute('aria-hidden'); }
    link?.setAttribute('aria-expanded', String(want));
    focusPending = want && intro();
    if (want) { main.scrollTop = 0; spy(); if (!focusPending) root.querySelector<HTMLElement>('#about-title')!.focus(); }
    else link?.focus();
  };
  const go = (hash: boolean): void => {
    const { pathname, search } = win.location;
    win.history.pushState(null, '', `${pathname}${search}${hash ? '#about' : ''}`);
    apply();
  };

  win.addEventListener('popstate', apply);
  win.addEventListener('hashchange', apply);
  // Capture phase: while the page is open the quiz underneath (a document listener: Escape skips,
  // digits answer) must get no key. An open modal dialog (the generate dialog) keeps its keys and its own Escape.
  win.addEventListener('keydown', (e) => {
    if (!shown || doc.querySelector('dialog[open]')) return;
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); go(false); }
  }, true);
  root.querySelector<HTMLButtonElement>('[data-close]')!.onclick = () => go(false);
  if (link) {
    link.setAttribute('aria-expanded', 'false');
    link.onclick = (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return; // let the browser open a new tab
      e.preventDefault();
      go(!isHash());
    };
  }
  apply();

  return {
    open: () => { if (!isHash()) go(true); },
    close: () => { if (isHash()) go(false); },
    get isOpen() { return shown; },
  };
}
