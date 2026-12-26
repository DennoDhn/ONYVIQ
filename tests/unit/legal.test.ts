import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { legalBody, legalProblems } from '../../src/domain/legalPage';

describe('legal pages', () => {
  it('refuses every draft of the repository as it is', () => {
    for (const f of ['01-impressum', '02-datenschutz', '03-nutzungsbedingungen']) expect(legalProblems(readFileSync(`docs/rechtsentwuerfe/${f}.md`, 'utf8')).length).toBeGreaterThanOrEqual(3);
  });
  it('accepts a complete text and leaves no markup or script in it', () => {
    const text = `# Impressum\n\n**Anbieter**\nZeile 1\nZeile 2\n\n| A | B |\n|---|---|\n| eins | **zwei** |\n\n- a\n- b\n\n<script>x</script> [Mail](mailto:a@example.org) [Regeln](04-regeln.md) ${'Text '.repeat(50)}`;
    expect(legalProblems(text)).toEqual([]);
    const html = legalBody(text);
    expect(html).toContain('Anbieter</strong><br>Zeile 1<br>Zeile 2');
    expect(html).toContain('<td data-label="B"><strong>zwei</strong></td>');
    expect(html).toContain('<a href="mailto:a@example.org">Mail</a>');
    expect(html).not.toMatch(/<script|04-regeln/);
  });
});
