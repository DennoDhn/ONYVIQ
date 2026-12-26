import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { AwardGlyph } from '../../src/design/icons/awards';
import { AWARD_GLYPHS } from '../../src/domain/identity';
import { Glyph, GLYPHS } from '../../src/design/icons/glyphs';
import * as start from '../../src/design/icons';
import * as more from '../../src/design/icons/more';

const all = Object.entries({ ...start, ...more }).filter(([n, f]) => /^[A-Z]/.test(n) && typeof f === 'function') as [string, start.Icon][];
const html = (f: start.Icon) => renderToStaticMarkup(createElement(f, { size: 20 }));

describe('icons of ONYVIQ (docs/DESIGN_0.10.0.md)', () => {
  it('are drawn on one grid with one line, and stay inside it', () => {
    expect(all.length).toBeGreaterThan(80);
    for (const [name, f] of all) {
      const s = html(f);
      expect(s, name).toContain('viewBox="0 0 24 24"');
      expect(s, name).toContain('aria-hidden="true"');
      expect(s, name).not.toMatch(/stroke-linecap="round"|stroke-linejoin="round"|<image|<text|NaN|undefined/);
      if (s.includes('stroke=')) expect(s, name).toContain('stroke-width="1.6"');
      // Absolute positions are inside the grid.
      for (const m of s.matchAll(/[ML](-?[\d.]+)[ ,](-?[\d.]+)/g)) for (const v of [m[1], m[2]]) expect(Number(v), `${name} ${m[0]}`).toSatisfy((x: number) => x >= 0 && x <= 24);
    }
  });
  it('carry at most one light, and no two are the same drawing', () => {
    const seen = new Map<string, string>();
    for (const [name, f] of all) {
      const s = html(f);
      expect((s.match(/oi__light/g) ?? []).length, name).toBeLessThanOrEqual(1);
      const twin = seen.get(s);
      if (twin) expect(f, `${name} = ${twin}`).toBe(Object.fromEntries(all)[twin]);
      seen.set(s, name);
    }
  });
  it('draw every world and award; an unknown sign stays readable', () => {
    for (const g of GLYPHS) expect(renderToStaticMarkup(createElement(Glyph, { char: g.char, size: 24 })), g.name).toContain('<path');
    for (const g of AWARD_GLYPHS) expect(renderToStaticMarkup(createElement(AwardGlyph, { glyph: g, size: 24 })), g).toContain('<path');
    expect(renderToStaticMarkup(createElement(Glyph, { char: 'K', size: 24 }))).toBe('K');
  });
});
