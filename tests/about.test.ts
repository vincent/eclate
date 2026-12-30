// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mountAbout } from '../src/viewer/ui/about';

function setup() {
  document.body.innerHTML = `<div id="app"><button id="inside">x</button></div><section id="about"></section>
    <h1 id="brand"><a href="#about">Éclaté</a></h1>`;
  history.replaceState(null, '', '/?machine=a');
  const root = document.getElementById('about')!;
  const link = document.querySelector<HTMLAnchorElement>('#brand a')!;
  const app = document.getElementById('app')!;
  const about = mountAbout(root, { app, link });
  return { root, link, app, about };
}

const esc = () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

afterEach(() => { document.body.innerHTML = ''; document.body.className = ''; history.replaceState(null, '', '/'); });

describe('project page', () => {
  it('is hidden until the title is clicked', () => {
    const { root, link, app } = setup();
    expect(root.hidden).toBe(true);
    link.click();
    expect(root.hidden).toBe(false);
    expect(location.hash).toBe('#about');
    expect(location.search).toBe('?machine=a');
    expect(app.hasAttribute('inert')).toBe(true);
    expect(document.body.classList.contains('about')).toBe(true);
    expect(link.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement?.id).toBe('about-title');
  });

  it('closes with the title, Esc and the back cell, and gives focus back', () => {
    const { root, link, app } = setup();
    for (const close of [() => link.click(), esc, () => root.querySelector<HTMLButtonElement>('[data-close]')!.click()]) {
      link.click();
      expect(root.hidden).toBe(false);
      close();
      expect(root.hidden).toBe(true);
      expect(location.hash).toBe('');
      expect(location.search).toBe('?machine=a');
      expect(app.hasAttribute('inert')).toBe(false);
      expect(document.activeElement).toBe(link);
    }
  });

  it('opens from the URL and follows the browser history', () => {
    document.body.innerHTML = '<div id="app"></div><section id="about"></section>';
    history.replaceState(null, '', '/?machine=a#about');
    const root = document.getElementById('about')!;
    const about = mountAbout(root, { link: null });
    expect(root.hidden).toBe(false);
    expect(about.isOpen).toBe(true);
    history.replaceState(null, '', '/?machine=a');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(root.hidden).toBe(true);
    expect(about.isOpen).toBe(false);
  });

  it('keeps Esc from reaching the quiz handler while open, and leaves it alone otherwise', () => {
    const { link } = setup();
    const quiz = vi.fn();
    document.addEventListener('keydown', quiz);
    esc();
    expect(quiz).toHaveBeenCalledTimes(1);
    link.click();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true, cancelable: true }));
    esc();
    expect(quiz).toHaveBeenCalledTimes(1);
    document.removeEventListener('keydown', quiz);
  });

  it('leaves Esc to an open modal dialog', () => {
    const { root, link } = setup();
    link.click();
    const dlg = document.createElement('dialog');
    dlg.setAttribute('open', '');
    document.body.append(dlg);
    const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    dlg.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
    expect(root.hidden).toBe(false);
  });

  it('keeps the title inert and focus pending until the intro ends', async () => {
    document.body.className = 'intro';
    document.body.innerHTML = '<div id="app"></div><section id="about"></section><h1 id="brand"><a href="#about">x</a></h1>';
    history.replaceState(null, '', '/?machine=a#about');
    const link = document.querySelector<HTMLAnchorElement>('#brand a')!;
    mountAbout(document.getElementById('about')!, {});
    expect(link.hasAttribute('inert')).toBe(true);
    expect(document.activeElement?.id).not.toBe('about-title');
    document.body.classList.remove('intro');
    await new Promise((r) => setTimeout(r, 0)); // MutationObserver callbacks run as microtasks
    expect(link.hasAttribute('inert')).toBe(false);
    expect(document.activeElement?.id).toBe('about-title');
  });

  it('lets a modified click open the link normally', () => {
    const { root, link } = setup();
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
    expect(root.hidden).toBe(true);
  });

  it('has one contents entry per section, and each target exists', () => {
    const { root } = setup();
    const entries = [...root.querySelectorAll<HTMLButtonElement>('.a-toc button')];
    expect(entries.map((b) => b.textContent)).toEqual(['Summary', 'Install locally', 'Runtime dependencies', 'Generate a machine', 'Links']);
    for (const b of entries) expect(root.querySelector(`#${b.dataset.to}`)).not.toBeNull();
    expect(root.querySelectorAll('.a-toc [aria-current]')).toHaveLength(1);
    entries[2]!.click();
    expect(root.querySelector('.a-toc [aria-current]')).toBe(entries[2]);
  });

  it('links to the GitHub repository, safely', () => {
    const { root } = setup();
    const gh = root.querySelector<HTMLAnchorElement>('.a-card a')!;
    expect(gh.href).toBe('https://github.com/vincent/eclate');
    for (const a of root.querySelectorAll<HTMLAnchorElement>('a[href^="http"]')) {
      expect(a.target).toBe('_blank');
      expect(a.rel).toContain('noopener');
    }
  });
});
