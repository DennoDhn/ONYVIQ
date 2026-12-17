/**
 * Text hygiene for chat messages. Pure functions, no DOM.
 * Rendering never uses innerHTML: tokens are rendered as React text nodes.
 */

export const LIMITS = {
  roomMaxLength: 500,
  directMaxLength: 2000,
  maxLines: 12,
  maxMentions: 5,
  maxEmojis: 40,
  maxRepeatRun: 12,
  replyExcerpt: 120,
} as const;

const EMOJI_RE = /\p{Extended_Pictographic}/gu;
// Intentional: this regex exists to strip control characters from user input.
// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g;

/** Normalise user input: strip control and bidi-override characters, unify line endings, trim edges, collapse blank-line runs. */
export function normalizeInput(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(CONTROL_RE, '')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

export function countEmojis(text: string): number {
  return text.match(EMOJI_RE)?.length ?? 0;
}

/** Number of user-perceived characters (grapheme clusters). */
export function graphemeLength(text: string): number {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    let n = 0;
    for (const _ of new Intl.Segmenter('de', { granularity: 'grapheme' }).segment(text)) n++;
    return n;
  }
  return [...text].length;
}

export function longestRepeatRun(text: string): number {
  let best = 0;
  let run = 0;
  let prev = '';
  for (const ch of text) {
    if (ch === prev && ch !== ' ') run++;
    else run = 1;
    prev = ch;
    if (run > best) best = run;
  }
  return best;
}

export type ValidationIssue =
  | { code: 'empty' }
  | { code: 'too-long'; max: number }
  | { code: 'too-many-lines'; max: number }
  | { code: 'emoji-flood'; max: number }
  | { code: 'char-flood' }
  | { code: 'mention-flood'; max: number }
  | { code: 'duplicate' };

export function validationMessage(issue: ValidationIssue): string {
  switch (issue.code) {
    case 'empty':
      return 'Die Nachricht ist leer.';
    case 'too-long':
      return `Maximal ${issue.max} Zeichen.`;
    case 'too-many-lines':
      return `Maximal ${issue.max} Zeilen.`;
    case 'emoji-flood':
      return `Bitte höchstens ${issue.max} Emojis pro Nachricht.`;
    case 'char-flood':
      return 'Bitte keine langen Zeichenwiederholungen.';
    case 'mention-flood':
      return `Bitte höchstens ${issue.max} Erwähnungen pro Nachricht.`;
    case 'duplicate':
      return 'Diese Nachricht hast du gerade schon gesendet.';
  }
}

export interface ValidateOptions {
  maxLength: number;
  recentOwnTexts?: string[];
}

export function validateMessage(text: string, opts: ValidateOptions): ValidationIssue | null {
  const t = normalizeInput(text);
  if (!t) return { code: 'empty' };
  if (graphemeLength(t) > opts.maxLength) return { code: 'too-long', max: opts.maxLength };
  if (t.split('\n').length > LIMITS.maxLines) return { code: 'too-many-lines', max: LIMITS.maxLines };
  if (countEmojis(t) > LIMITS.maxEmojis) return { code: 'emoji-flood', max: LIMITS.maxEmojis };
  if (longestRepeatRun(t) > LIMITS.maxRepeatRun) return { code: 'char-flood' };
  if (extractMentionNicks(t).length > LIMITS.maxMentions) return { code: 'mention-flood', max: LIMITS.maxMentions };
  const lower = t.toLowerCase();
  if (opts.recentOwnTexts?.some((r) => r.toLowerCase() === lower)) return { code: 'duplicate' };
  return null;
}

const MENTION_RE = /(^|[\s(])@([\p{L}\p{N}_.-]{2,24})/gu;

export function extractMentionNicks(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(MENTION_RE)) out.add(m[2]!.replace(/[.-]+$/, ''));
  return [...out];
}

export type Token =
  | { type: 'text'; value: string }
  | { type: 'mention'; value: string; nick: string }
  | { type: 'link'; value: string; href: string };

const TOKEN_RE = /(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]])|(?:^|(?<=[\s(]))@([\p{L}\p{N}_.-]{2,24}[\p{L}\p{N}_])/gu;

/** Split text into safe tokens. Only http(s) links are recognised; everything else stays plain text. */
export function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN_RE)) {
    const idx = m.index ?? 0;
    if (idx > last) tokens.push({ type: 'text', value: text.slice(last, idx) });
    if (m[1]) tokens.push({ type: 'link', value: m[1], href: m[1] });
    else tokens.push({ type: 'mention', value: m[0], nick: m[2]! });
    last = idx + m[0].length;
  }
  if (last < text.length) tokens.push({ type: 'text', value: text.slice(last) });
  return tokens;
}

export function excerpt(text: string, max: number = LIMITS.replyExcerpt): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (graphemeLength(flat) <= max) return flat;
  return [...flat].slice(0, max - 1).join('').trimEnd() + '…';
}

/** Nickname rules: 3–20 chars, letters/digits/._-, no impersonation of team terms. */
const RESERVED = /(admin|moderat|onyviq|support|team|offiziell|official|system|founder)/i;
export function validateNick(nick: string): string | null {
  const n = nick.trim();
  if (n.length < 3) return 'Mindestens 3 Zeichen.';
  if (n.length > 20) return 'Höchstens 20 Zeichen.';
  if (!/^[\p{L}\p{N}][\p{L}\p{N}_.-]*$/u.test(n)) return 'Nur Buchstaben, Ziffern sowie . _ -';
  if (RESERVED.test(n)) return 'Dieser Name ist reserviert, um Verwechslungen mit dem Team zu vermeiden.';
  return null;
}
