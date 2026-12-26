/** Legal texts from simple Markdown (headings, paragraphs, lists, tables, bold, links). Used for the drafts in the build and by `onyviq legal`. */
const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const inline = (s: string) =>
  esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`(.+?)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|mailto:[^)\s]+|\/[^)\s]*)\)/g, '<a href="$2">$1</a>')
    // Links between the drafts lead nowhere outside the repository.
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
const cells = (l: string) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => inline(c.trim()));

export function legalBody(markdown: string): string {
  const out: string[] = [];
  const lines = markdown.replace(/\r/g, '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!;
    if (!l.trim() || l.startsWith('> **ENTWURF')) continue;
    const h = /^(#{1,3}) (.*)/.exec(l);
    if (h) out.push(`<h${h[1]!.length}>${inline(h[2]!)}</h${h[1]!.length}>`);
    else if (/^\|/.test(l)) {
      const head = cells(l);
      i += 1;
      const rows: string[] = [];
      while (/^\|/.test(lines[i + 1] ?? '')) rows.push(`<tr>${cells(lines[++i]!).map((c, k) => `<td data-label="${head[k]?.replace(/<[^>]+>/g, '') ?? ''}">${c}</td>`).join('')}</tr>`);
      out.push(`<table><thead><tr>${head.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`);
    } else if (/^- /.test(l)) {
      const items = [l.slice(2)];
      while (/^- /.test(lines[i + 1] ?? '')) items.push(lines[++i]!.slice(2));
      out.push(`<ul>${items.map((x) => `<li>${inline(x)}</li>`).join('')}</ul>`);
    } else {
      // Lines of an address stay lines.
      const text = [l];
      while (lines[i + 1]?.trim() && !/^([#|>]|- )/.test(lines[i + 1]!)) text.push(lines[++i]!);
      out.push(`<p>${text.map((x) => inline(x.trim())).join('<br>')}</p>`);
    }
  }
  return out.join('\n');
}

export const LEGAL_CSS =
  'body{background:#0b0d10;color:#dedbd3;font:1rem/1.6 system-ui,sans-serif;margin:0}main{max-width:70ch;margin:auto;padding:2rem 5% 4rem;overflow-wrap:anywhere;hyphens:auto}h1,h2,h3,strong{color:#f3f1ec}h1{line-height:1.15;font-weight:400}h2{margin-top:2.2em;font-size:1.2rem}a{color:#d8bf8e}table{width:100%;border-collapse:collapse;font-size:.92rem}th,td{text-align:left;vertical-align:top;padding:.6em .8em .6em 0;border-bottom:1px solid #2a2d33}@media(max-width:640px){thead{display:none}tr{display:block;padding:.8em 0;border-bottom:1px solid #2a2d33}td{display:block;border:0;padding:.1em 0}td:not(:first-child)::before{content:attr(data-label) ": ";color:#979590}td:first-child{color:#f3f1ec;font-weight:600}}';

export const legalHtml = (title: string, body: string, top = '') =>
  `<!doctype html>\n<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)} · ONYVIQ</title><link rel="stylesheet" href="${top ? '/entwurf.css' : 'legal.css'}"></head><body><main>${top}\n${body}\n<p><a href="/">Zurück zu ONYVIQ</a></p></main></body></html>\n`;

/** What must not reach the public: open blanks, the mark of a draft, the questions to the reviewer. */
export function legalProblems(text: string): string[] {
  const out: string[] = [];
  const blanks = [...text.matchAll(/【[^】]*】/g)].map((m) => m[0]);
  if (blanks.length) out.push(`${blanks.length} offene Angaben: ${[...new Set(blanks)].slice(0, 6).join(' ')}${blanks.length > 6 ? ' …' : ''}`);
  if (/ENTWURF/.test(text)) out.push('Der Hinweis „ENTWURF“ steht noch im Text.');
  if (/^## Offene Fragen/m.test(text)) out.push('Der Abschnitt „Offene Fragen für die Prüfung“ ist noch enthalten.');
  if (text.trim().length < 200) out.push('Der Text ist sehr kurz.');
  return out;
}
