import { describe, expect, it } from 'vitest';
import { graphemeLength, nickKey, normalizeInput, validateNick } from '../../src/domain/text';
import { canSomewhere, can, mayDecideCase, type Actor } from '../../src/domain/permissions';
import { isWeakPassword } from '../../src/domain/registration';

describe('nicknames', () => {
  it.each(['Аdmin', 'M0derator', '0nyviq', 'Ａdmin', 'Adm1n', 'Team', 'Team_Hilfe', 'MyTeam', 'Support2', 'ONYVIQ.de', 'mod', 'Teаm'])('refuses the impersonation %s', (n) => {
    expect(validateNick(n)).not.toBeNull();
  });
  it.each(['Steamfan', 'Selin.Nord', 'Jörg', 'Модный', 'Modest', 'Nordlicht', 'Zoë_92', 'Systemix', 'Amodeus'])('accepts %s', (n) => {
    expect(validateNick(n)).toBeNull();
  });
  it('treats look-alikes as the same name', () => {
    for (const n of ['selin_nord', 'Se1in.Nord', 'SELINNORD', 'Sélin.Nord']) expect(nickKey(n)).toBe(nickKey('Selin.Nord'));
    expect(nickKey('Selma')).not.toBe(nickKey('Selin'));
  });
});

describe('emoji sequences', () => {
  it('keeps joined emojis as one character', () => {
    expect(normalizeInput('👨‍👩‍👧')).toBe('👨‍👩‍👧');
    expect(graphemeLength(normalizeInput('👩🏽‍💻 ❤️‍🔥'))).toBe(3);
  });
  it('still strips stray joiners', () => {
    expect(normalizeInput('a\u200Db\u200D')).toBe('ab');
    expect(normalizeInput('\u200D👍\u200Dx')).toBe('👍x');
  });
});

describe('team rules', () => {
  const g = (role: 'host' | 'moderator' | 'senior-moderator' | 'administrator', room?: string) => ({ role, scope: room ? { kind: 'room' as const, id: room } : { kind: 'global' as const }, grantedBy: 'x', grantedAt: '' });
  const mod: Actor = { id: 'm', roleChecked: true, grants: [g('moderator')] };
  const senior: Actor = { id: 's', roleChecked: true, grants: [g('senior-moderator')] };
  it('shows the Council to a room host without granting global rights', () => {
    const host: Actor = { id: 'h', roleChecked: true, grants: [g('host', 'r1')] };
    expect(canSomewhere(host, 'council.access')).toBe(true);
    expect(canSomewhere({ ...host, roleChecked: false }, 'council.access')).toBe(false);
    expect(can(host, 'room.update.own', { scope: { kind: 'room', id: 'r2' }, ownerId: 'h' })).toBe(false);
  });
  it('blocks conflicts of interest and escalated cases', () => {
    expect(mayDecideCase(mod, { reporterId: 'a', subjectId: 'm', status: 'open' }).allowed).toBe(false);
    expect(mayDecideCase(mod, { reporterId: 'm', subjectId: 'b', status: 'open' }).allowed).toBe(false);
    expect(mayDecideCase(mod, { reporterId: 'a', subjectId: 'b', status: 'escalated' }).allowed).toBe(false);
    expect(mayDecideCase(senior, { reporterId: 'a', subjectId: 'b', status: 'escalated' }).allowed).toBe(true);
    expect(mayDecideCase(senior, { reporterId: 'a', subjectId: 'b', status: 'open' }, [{ role: 'senior-moderator' }]).allowed).toBe(false);
  });
});

it('recognises weak passwords', () => {
  expect(isWeakPassword('1234567890')).toBe(true);
  expect(isWeakPassword('aaaaaaaaaaaa')).toBe(true);
  expect(isWeakPassword('nordlicht2026', ['nordlicht@example.org'])).toBe(true);
  expect(isWeakPassword('kupfer-regen-tasse')).toBe(false);
});
