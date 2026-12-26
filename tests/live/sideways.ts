import type { Page } from '@playwright/test';

/** Rows that are meant to be pushed sideways. Everything else that can be is a fault. */
const ROWS = '.land__tour, .profile-jump, .tabs, .segmented, .ec-seg, .council-nav, .split-list__tabs, .emoji-panel__tabs, .table-wrap:has(.table--matrix)';

/** Runs in the page: what can be pushed sideways, what stands outside the screen, which field makes iOS zoom. */
function measure(rows: string) {
  const out = new Set<string>();
  const name = (e: Element) => `${e.tagName.toLowerCase()}.${(e.getAttribute('class') ?? '').trim().split(/\s+/).slice(0, 2).join('.')}`;
  const root = document.scrollingElement!;
  if (root.scrollWidth > innerWidth + 1) out.add(`page ${innerWidth} → ${root.scrollWidth}`);
  if (scrollX !== 0) out.add(`page stands at ${scrollX}`);
  const coarse = matchMedia('(pointer: coarse)').matches;
  for (const e of document.body.querySelectorAll('*')) {
    const c = getComputedStyle(e);
    if (c.display === 'none' || c.visibility === 'hidden' || e.closest(rows)) continue;
    if ((c.overflowX === 'auto' || c.overflowX === 'scroll') && e.clientWidth && e.scrollWidth > e.clientWidth + 1) out.add(`${name(e)} ${e.clientWidth} → ${e.scrollWidth}`);
    if (e.matches('input:not([type=checkbox], [type=radio], [type=range], [type=file]), textarea, select') && coarse && parseFloat(c.fontSize) < 16) out.add(`${name(e)} zooms on iOS: ${c.fontSize}`);
    if (e.matches('button, a, input, textarea, select, h1, h2, h3, p, label') && !e.closest('.sr-only')) {
      // Rows skipped by content-visibility keep old measures until they are seen.
      if (e.checkVisibility && !e.checkVisibility({ contentVisibilityAuto: true })) continue;
      const r = e.getBoundingClientRect();
      if (r.width && r.height && (r.right > innerWidth + 1 || r.left < -1)) out.add(`${name(e)} at ${Math.round(r.left)}…${Math.round(r.right)} of ${innerWidth}`);
    }
  }
  return [...out];
}
export const sideways = (page: Page) => page.evaluate(measure, ROWS);

/**
 * Measures in every frame from the very first one: while fonts load, light moves and screens change.
 * To be called before the page is opened; `seen` gives what was found at any moment.
 */
export async function watchSideways(page: Page) {
  await page.addInitScript((rows: string) => {
    const seen = new Set<string>();
    (window as unknown as { __sideways: Set<string> }).__sideways = seen;
    // A single frame may still show the measures from before a change of size. Three in a row are no such moment.
    let before = new Map<string, number>();
    let scrollers: Element[] = [];
    let frame = 0;
    const look = () => {
      const now = new Map<string, number>();
      const found = (what: string) => {
        const n = (before.get(what) ?? 0) + 1;
        now.set(what, n);
        if (n >= 3) seen.add(what);
      };
      const root = document.scrollingElement;
      if (root && root.scrollWidth > innerWidth + 1) found(`page ${innerWidth} → ${root.scrollWidth}`);
      // Looking for everything that scrolls is expensive, measuring it is not.
      if (frame++ % 10 === 0)
        scrollers = [...document.querySelectorAll('.welcome, .app *, .overlay *')].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowX) && !e.closest(rows));
      for (const e of scrollers) if (e.clientWidth && e.scrollWidth > e.clientWidth + 1) found(`${e.getAttribute('class')} ${e.clientWidth} → ${e.scrollWidth}`);
      before = now;
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, ROWS);
  return () => page.evaluate(() => [...(window as unknown as { __sideways: Set<string> }).__sideways]);
}

/** What a finger does: pushes the start page or the open screen as far as it goes, then lets go. */
export const pushStart = (page: Page) =>
  page.locator('.welcome').evaluate((el) => {
    el.scrollTo(9999, 0);
    const x = el.scrollLeft;
    el.scrollTo(0, 0);
    return x;
  });

export const SIZES: [number, number][] = [
  [320, 568],
  [375, 667],
  [390, 844],
  [393, 852],
  [414, 896],
  [430, 932],
  [768, 1024],
  [568, 320],
  [667, 375],
  [896, 414],
  [1440, 900],
];
