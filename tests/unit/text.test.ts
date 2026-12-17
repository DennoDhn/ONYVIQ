import { describe, expect, it } from 'vitest';
import { excerpt, extractMentionNicks, normalizeInput, tokenize, validateMessage, validateNick } from '../../src/domain/text';

describe('normalizeInput', () => {
  it('strips control and bidi override characters', () => {
    expect(normalizeInput('a\u0007b\u202Ec\u200Bd')).toBe('abcd');
  });
  it('trims and unifies line endings', () => {
    expect(normalizeInput('  hi\r\nthere  ')).toBe('hi\nthere');
  });
});

describe('validateMessage', () => {
  const opts = { maxLength: 500 };
  it('accepts ordinary text', () => expect(validateMessage('Hallo zusammen 👋', opts)).toBeNull());
  it('rejects empty input', () => expect(validateMessage('   ', opts)).toEqual({ code: 'empty' }));
  it('rejects overlong input', () => expect(validateMessage('a b '.repeat(200), opts)?.code).toBe('too-long'));
  it('rejects character floods', () => expect(validateMessage('neiiiiiiiiiiiiiiiiiiin', opts)?.code).toBe('char-flood'));
  it('rejects emoji floods', () => expect(validateMessage('😀 '.repeat(41), opts)?.code).toBe('emoji-flood'));
  it('rejects mention floods', () => expect(validateMessage('@aa @bb @cc @dd @ee @ff', opts)?.code).toBe('mention-flood'));
  it('rejects immediate duplicates', () => expect(validateMessage('Hallo', { ...opts, recentOwnTexts: ['hallo'] })).toEqual({ code: 'duplicate' }));
});

describe('tokenize', () => {
  it('recognises mentions and http(s) links only', () => {
    const t = tokenize('Hi @Ida.sky schau https://example.org/x. und javascript:alert(1)');
    expect(t.filter((x) => x.type === 'mention').map((x) => (x as { nick: string }).nick)).toEqual(['Ida.sky']);
    expect(t.filter((x) => x.type === 'link').map((x) => (x as { href: string }).href)).toEqual(['https://example.org/x']);
    expect(t.map((x) => x.value).join('')).toBe('Hi @Ida.sky schau https://example.org/x. und javascript:alert(1)');
  });
  it('does not treat e-mail addresses as mentions', () => {
    expect(tokenize('mail@example.org').some((x) => x.type === 'mention')).toBe(false);
  });
  it('extracts unique mention nicks', () => expect(extractMentionNicks('@Anker und @Anker, @Flut_')).toEqual(['Anker', 'Flut_']));
});

describe('excerpt and nicknames', () => {
  it('shortens long text with an ellipsis', () => {
    const e = excerpt('x'.repeat(300), 20);
    expect([...e]).toHaveLength(20);
    expect(e.endsWith('…')).toBe(true);
  });
  it('validates nick rules', () => {
    expect(validateNick('Nordlicht88')).toBeNull();
    expect(validateNick('ab')).not.toBeNull();
    expect(validateNick('Admin_Max')).not.toBeNull();
    expect(validateNick('ONYVIQ-Team')).not.toBeNull();
    expect(validateNick('hey<script>')).not.toBeNull();
  });
});
