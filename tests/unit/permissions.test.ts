import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { PERMISSION_LABEL } from '../../src/domain/permissionLabels';
import { canAssignRole, decide, ROLE_PERMISSIONS, type Actor, type Permission } from '../../src/domain/permissions';
import type { PermissionGrant, Role, Scope } from '../../src/domain/types';

const grant = (role: Role, scope: Scope = { kind: 'global' }, probation = false): PermissionGrant => ({ role, scope, grantedBy: 'p-owner', grantedAt: '2026-01-01T00:00:00Z', probation });
const member = (id: string, grants: PermissionGrant[] = [], roleChecked = true): Actor => ({ id, roleChecked, grants });

describe('permissions: default deny', () => {
  it('a member can send and report but not moderate', () => {
    const m = member('m');
    expect(decide(m, 'message.send').allowed).toBe(true);
    expect(decide(m, 'report.create').allowed).toBe(true);
    expect(decide(m, 'report.read', { scope: { kind: 'case' } }).allowed).toBe(false);
    expect(decide(m, 'council.access').allowed).toBe(false);
    expect(decide(m, 'user.suspend').allowed).toBe(false);
  });

  it('edit/delete only own content', () => {
    const m = member('m');
    expect(decide(m, 'message.edit.own', { ownerId: 'm' }).allowed).toBe(true);
    expect(decide(m, 'message.edit.own', { ownerId: 'x' }).allowed).toBe(false);
    expect(decide(m, 'message.delete.own', { ownerId: 'x' }).allowed).toBe(false);
  });

  it('suspended actors can do nothing', () => {
    expect(decide({ ...member('m'), suspended: true }, 'message.send').allowed).toBe(false);
    expect(decide({ ...member('m'), suspended: true }, 'report.create').allowed).toBe(false);
  });

  it('a restricted account (open case, e.g. suspected minor) can only report', () => {
    const r: Actor = { ...member('r'), restricted: true };
    expect(decide(r, 'message.send').allowed).toBe(false);
    expect(decide(r, 'room.propose').allowed).toBe(false);
    expect(decide(r, 'report.create').allowed).toBe(true);
  });
});

describe('permissions: special roles need the separate role check', () => {
  it('a moderator without role check has no moderation rights', () => {
    const unchecked = member('u', [grant('moderator')], false);
    expect(decide(unchecked, 'report.read', { scope: { kind: 'case' } }).allowed).toBe(false);
    expect(decide(unchecked, 'council.access').allowed).toBe(false);
    // ... but keeps every member permission
    expect(decide(unchecked, 'message.send').allowed).toBe(true);
  });

  it('a checked moderator can read cases', () => {
    const mod = member('mod', [grant('moderator')]);
    expect(decide(mod, 'report.read', { scope: { kind: 'case' } }).allowed).toBe(true);
  });

  it('no automatic admin rights: rank-like or cosmetic data never grants anything', () => {
    const veteran = { ...member('v'), rank: 'legacy', title: 'community-hero' } as unknown as Actor;
    expect(decide(veteran, 'role.assign').allowed).toBe(false);
    expect(decide(veteran, 'council.access').allowed).toBe(false);
  });
});

describe('permissions: scope and probation', () => {
  it('a host is limited to their own room', () => {
    const host = member('h', [grant('host', { kind: 'room', id: 'r-1' })]);
    expect(decide(host, 'room.update.own', { scope: { kind: 'room', id: 'r-1' }, ownerId: 'h' }).allowed).toBe(true);
    expect(decide(host, 'room.update.own', { scope: { kind: 'room', id: 'r-2' }, ownerId: 'h' }).allowed).toBe(false);
    expect(decide(host, 'room.close', { scope: { kind: 'room', id: 'r-1' } }).allowed).toBe(false);
  });

  it('probation withholds high-impact permissions', () => {
    const admin = member('a', [grant('administrator', { kind: 'global' }, true)]);
    expect(decide(admin, 'report.resolve', { scope: { kind: 'case' } }).allowed).toBe(true);
    expect(decide(admin, 'user.suspend').allowed).toBe(false);
    expect(decide(admin, 'role.assign').allowed).toBe(false);
  });

  it('only senior roles can suspend accounts or read the audit', () => {
    expect(decide(member('m', [grant('moderator')]), 'user.suspend').allowed).toBe(false);
    expect(decide(member('s', [grant('senior-moderator')]), 'user.suspend').allowed).toBe(true);
    expect(decide(member('s', [grant('senior-moderator')]), 'audit.read').allowed).toBe(true);
  });

  it('publishing in Signal needs the editor role, not the reporter role', () => {
    expect(decide(member('r', [grant('reporter')]), 'article.publish').allowed).toBe(false);
    expect(decide(member('e', [grant('editor')]), 'article.publish').allowed).toBe(true);
    expect(decide(member('e', [grant('editor', { kind: 'global' }, true)]), 'article.publish').allowed).toBe(false);
  });
});

describe('role assignment', () => {
  const owner = member('o', [grant('owner')]);
  it('forbids self-assignment', () => {
    expect(canAssignRole(owner, 'o', 'moderator', true).allowed).toBe(false);
  });
  it('requires the target’s separate role check for special roles', () => {
    expect(canAssignRole(owner, 'x', 'moderator', false).allowed).toBe(false);
    expect(canAssignRole(owner, 'x', 'member', false).allowed).toBe(true);
  });
  it('requires role.assign', () => {
    expect(canAssignRole(owner, 'x', 'moderator', true).allowed).toBe(true);
    expect(canAssignRole(member('m', [grant('moderator')]), 'x', 'host', true).allowed).toBe(false);
  });
});

it('docs/permission-matrix.md states what the code grants', () => {
  const doc = readFileSync('docs/permission-matrix.md', 'utf8');
  for (const [id, label] of Object.entries(PERMISSION_LABEL)) {
    const line = doc.split('\n').find((l) => l.startsWith(`| ${label} (\`${id}\`) |`));
    const has = Object.entries(ROLE_PERMISSIONS).filter(([, p]) => p.includes(id as Permission)).map(([r]) => r);
    const all = Object.keys(ROLE_PERMISSIONS);
    expect(line?.split(' | ')[1]?.replace(/ \|$/, ''), id).toBe(has.length === all.length ? 'alle' : has.length === all.length - 1 && !has.includes('member') ? 'alle außer member' : has.join(', ') || '–');
  }
});
