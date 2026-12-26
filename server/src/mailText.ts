/** Mail from outside is shown as plain text only. No markup, no pictures, nothing that is loaded or run. */

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', euro: '€', ndash: '–', mdash: '—', hellip: '…', bdquo: '„', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', copy: '©', bull: '•', middot: '·' };
const BREAKS = new Set(['br', 'p', 'div', 'tr', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'table', 'ul', 'ol', 'blockquote', 'hr', 'section', 'article', 'header', 'footer']);
const SILENT = new Set(['script', 'style', 'head', 'title', 'template', 'noscript', 'svg', 'object', 'iframe']);

const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (all, e: string) => {
    if (e[0] !== '#') return ENTITIES[e] ?? all;
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '';
  });

/** Removes what could deceive the eye: control characters, reversed writing direction, invisible signs. */
export const clean = (s: string) =>
  s
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '');

export const cleanLine = (s: string, max: number) => clean(s).replace(/\s+/g, ' ').trim().slice(0, max);

/** One pass, linear time, whatever the input looks like. Links keep their real address next to the text. */
export function htmlToText(html: string): string {
  let out = '';
  let i = 0;
  let href = '';
  let linkFrom = 0;
  while (i < html.length) {
    const open = html.indexOf('<', i);
    if (open < 0) {
      out += decode(html.slice(i).replace(/\s+/g, ' '));
      break;
    }
    out += decode(html.slice(i, open).replace(/\s+/g, ' '));
    if (html.startsWith('<!--', open)) {
      const end = html.indexOf('-->', open + 4);
      if (end < 0) break;
      i = end + 3;
      continue;
    }
    const close = html.indexOf('>', open);
    if (close < 0) break;
    const tag = html.slice(open + 1, Math.min(close, open + 4000));
    const name = /^\/?([a-z][a-z0-9]*)/i.exec(tag)?.[1]?.toLowerCase() ?? '';
    i = close + 1;
    if (SILENT.has(name) && tag[0] !== '/') {
      // Searches from here to the next end only: thousands of such blocks must not each read the whole letter.
      const closing = new RegExp(`</${name}[^>]*>?`, 'gi');
      closing.lastIndex = i;
      if (!closing.test(html)) break;
      i = closing.lastIndex;
      continue;
    }
    if (name === 'a') {
      if (tag[0] !== '/') {
        href = decode(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i.exec(tag)?.slice(1).find((x) => x !== undefined) ?? '').trim();
        linkFrom = out.length;
      } else if (href) {
        if (/^https?:|^mailto:/i.test(href) && !out.slice(linkFrom).includes(href)) out += ` [${href.slice(0, 500)}]`;
        href = '';
      }
    }
    if (BREAKS.has(name)) out += tag[0] === '/' && name !== 'li' ? '\n' : name === 'li' && tag[0] !== '/' ? '\n• ' : name === 'br' || name === 'hr' ? '\n' : '';
    else if (name === 'td' || name === 'th') out += ' ';
  }
  return out
    .split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** `Name <a@b>` or a bare address. */
export function parseAddress(raw: string): { name: string; address: string } {
  const m = /^\s*(?:"?([^"<]*)"?\s*)?<([^<>\s]+)>\s*$/.exec(raw.slice(0, 600));
  return m ? { name: cleanLine(m[1] ?? '', 120), address: m[2]!.toLowerCase() } : { name: '', address: raw.trim().toLowerCase().slice(0, 254) };
}
