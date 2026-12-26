import { describe, expect, it } from 'vitest';
import { can, canSomewhere, type Actor } from '../../src/domain/permissions';
import { matches, recommend, relevance, ROOM_KIND, roomScope } from '../../src/domain/rooms';
import type { Role, Room, RoomKind, Scope, Topic } from '../../src/domain/types';
import { isSealed, judge, type Viewer } from '../../server/src/access';

const room = (r: Partial<Room>): Room => ({ id: 'r-x', slug: 'x', name: 'X', description: '', category: 'topic', status: 'active', rules: [], policy: { slowModeSeconds: 0, maxLength: 500 }, hue: 0, glyph: '◇', joined: false, ...r }) as Room;
const actor = (role: Role, scope: Scope = { kind: 'global' }): Actor => ({ id: 'u1', roleChecked: true, grants: [{ role, scope, grantedBy: 'x', grantedAt: '2026-01-01' }] }) as Actor;
const viewer: Viewer = { id: 'u1', bannedRooms: new Set(), view: { providers: ['p'], areas: true } };
const row = (r: object) => ({ id: 'r-x', kind: 'open', area_id: null, requires: [], needs: [], email_ok: true, proofs: null, ...r });
const soon = Date.now() + 60_000;

describe('who may read a room', () => {
  it('client and server agree for which rooms platform-wide roles are not enough', () => {
    for (const kind of Object.keys(ROOM_KIND) as RoomKind[])
      for (const areaId of [undefined, 'safe-zone']) expect([kind, areaId, !!roomScope(room({ kind, areaId })).sealed]).toEqual([kind, areaId, isSealed(row({ kind, area_id: areaId ?? null }))]);
  });

  it('clearance and proof are separate, and neither replaces the other', () => {
    const r = { kind: 'protected', needs: ['adult'] };
    expect(judge(viewer, row({ ...r, cleared_until: soon })).read).toBe(false);
    expect(judge(viewer, row({ ...r, proofs: { adult: soon } })).read).toBe(false);
    expect(judge(viewer, row({ ...r, cleared_until: soon, proofs: { identity: soon } })).missing).toEqual(['adult']);
    expect(judge(viewer, row({ ...r, cleared_until: soon, proofs: { adult: soon } })).read).toBe(true);
  });

  it('reading ends with whatever runs out first', () => {
    const v = judge(viewer, row({ kind: 'protected', needs: ['adult'], cleared_until: soon + 5000, proofs: { adult: soon } }));
    expect(v.until).toBe(soon);
    expect(judge(viewer, row({ kind: 'protected', cleared_until: Date.now() - 1 })).read).toBe(false);
  });

  it('private rooms and areas stay invisible without belonging to them', () => {
    expect(judge(viewer, row({ kind: 'private' })).visible).toBe(false);
    expect(judge(viewer, row({ kind: 'invite' }))).toMatchObject({ visible: true, read: false });
    expect(judge(viewer, row({ area_id: 'safe-zone' })).visible).toBe(false);
    expect(judge({ ...viewer, view: { providers: [], areas: false } }, row({ area_id: 'safe-zone', area_until: soon })).visible).toBe(false);
    expect(judge(viewer, row({ area_id: 'safe-zone', area_until: soon })).read).toBe(true);
  });
});

describe('roles and protected rooms', () => {
  const sealed = roomScope(room({ id: 'r-a', areaId: 'safe-zone' }));
  it('platform-wide roles, the owner included, have no access to content', () => {
    for (const role of ['moderator', 'senior-moderator', 'administrator', 'owner'] as Role[]) {
      expect(can(actor(role), 'message.remove', { scope: roomScope(room({ kind: 'open' })) })).toBe(true);
      expect(can(actor(role), 'message.remove', { scope: sealed })).toBe(false);
      expect(can(actor(role), 'report.read', { scope: sealed })).toBe(false);
    }
  });
  it('an assignment counts for its own area only', () => {
    const guard = actor('moderator', { kind: 'area', id: 'safe-zone' });
    expect(can(guard, 'message.remove', { scope: sealed })).toBe(true);
    expect(can(guard, 'message.remove', { scope: roomScope(room({ areaId: 'other' })) })).toBe(false);
    expect(can(guard, 'message.remove', { scope: roomScope(room({ kind: 'open' })) })).toBe(false);
  });
  it('moderation does not include decisions about access, and the other way round', () => {
    for (const role of ['moderator', 'senior-moderator', 'administrator'] as Role[]) expect(canSomewhere(actor(role), 'trust.review')).toBe(false);
    for (const p of ['report.read', 'message.remove', 'trust.appeal', 'area.manage', 'user.manage'] as const) expect(canSomewhere(actor('trustreviewer'), p)).toBe(false);
  });
});

describe('finding rooms', () => {
  const topics = [
    { id: 't-w', name: 'Welt' },
    { id: 't-a', name: 'Thema', parentId: 't-w' },
    { id: 't-treffpunkt', name: 'Treffpunkt' },
  ] as Topic[];
  it('suggests from followed topics first, then from stated interests, and says why', () => {
    const rooms = [room({ id: 'r-1', topicId: 't-treffpunkt' }), room({ id: 'r-2', topicId: 't-a' })];
    expect(recommend(rooms, topics, ['t-w'], ['talk']).map((s) => [s.room.id, s.because])).toEqual([
      ['r-2', 'Du folgst „Welt“'],
      ['r-1', 'Passt zu deinen Interessen'],
    ]);
    expect(recommend(rooms, topics, [], [])).toEqual([]);
  });
  it('never suggests protected, joined or closed rooms', () => {
    const base = { topicId: 't-a' };
    const rooms = [room({ ...base, joined: true }), room({ ...base, status: 'archived' }), room({ ...base, areaId: 'safe-zone' }), room({ ...base, gate: { missing: [] } as unknown as Room['gate'] })];
    expect(recommend(rooms, topics, ['t-a'], [])).toEqual([]);
  });
  it('search ignores case, accents and the order of words', () => {
    expect(matches('BUROS cafe', 'Café für Büros')).toBe(true);
    expect(matches('strasse', 'Auf der Straße')).toBe(true);
    expect(matches('katze', 'Hund', undefined)).toBe(false);
  });
});

describe('Suche und Region', () => {
  it('verzeiht einen Tippfehler in längeren Wörtern, nicht in kurzen', () => {
    for (const q of ['kochen', 'kohcen', 'kocen', 'kochhen', 'kachen', 'KÖCHEN']) expect(matches(q, 'Kochen am Abend'), q).toBe(true);
    for (const q of ['kohhcen', 'laufen', 'kohc']) expect(matches(q, 'Kochen am Abend'), q).toBe(false);
    expect(matches('kohcen abend', 'Kochen am Abend')).toBe(true);
    expect(matches('kochen morgen', 'Kochen am Abend')).toBe(false);
  });
  it('zeigt Namen, die so beginnen, zuerst', () => {
    expect(['Gemeinsam kochen', 'Kochen', 'Rezepte'].sort((a, b) => relevance('kochen', a) - relevance('kochen', b))).toEqual(['Kochen', 'Gemeinsam kochen', 'Rezepte']);
  });
  it('schlägt Regionales nach dem Gefolgten vor und nie einen Raum mit Zugangsprüfung', () => {
    const topic = (id: string) => ({ id, name: id, hue: 0, glyph: '', position: 0 }) as unknown as Topic;
    const room = (id: string, topicId: string, x: Partial<Room> = {}) => ({ id, name: id, topicId, status: 'active', joined: false, position: 0, ...x }) as unknown as Room;
    const topics = [topic('nord'), topic('musik')];
    const rooms = [room('a', 'nord'), room('b', 'musik'), room('c', 'nord', { gate: 'approval' as unknown as Room['gate'] }), room('d', 'nord', { areaId: 'safe' })];
    expect(recommend(rooms, topics, ['musik'], [], 5, ['nord']).map((s) => [s.room.id, s.because])).toEqual([
      ['b', 'Du folgst „musik“'],
      ['a', 'Aus deiner Region'],
    ]);
  });
});
