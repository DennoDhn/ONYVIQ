import { describe, expect, it } from 'vitest';
import { canAssignRole, decide, type Actor } from '../../src/domain/permissions';
import type { PermissionGrant, Role, Scope } from '../../src/domain/types';

const grant = (role: Role, scope: Scope = { kind: 'global' }, probation = false): PermissionGrant => ({ role, scope, grantedBy: 'p-owner', grantedAt: '2026-01-01T00:00:00Z', probation });
const adult = (id: string, grants: PermissionGrant[] = [], verified = true): Actor => ({ id, band: 'adult', verified, grants });

describe('permissions: default deny', () => {
  it('a member can send and report but not moderate', () => {
    const m = adult('m');
    expect(decide(m, 'message.send', { band: 'adult' }).allowed).toBe(true);
    expect(decide(m, 'report.create', { band: 'adult' }).allowed).toBe(true);
    expect(decide(m, 'report.read', { band: 'adult', scope: { kind: 'case' } }).allowed).toBe(false);
    expect(decide(m, 'council.access', { band: 'adult' }).allowed).toBe(false);
    expect(decide(m, 'user.suspend', { band: 'adult' }).allowed).toBe(false);
  });

  it('edit/delete only own content', () => {
    const m = adult('m');
    expect(decide(m, 'message.edit.own', { band: 'adult', ownerId: 'm' }).allowed).toBe(true);
    expect(decide(m, 'message.edit.own', { band: 'adult', ownerId: 'x' }).allowed).toBe(false);
    expect(decide(m, 'message.delete.own', { band: 'adult', ownerId: 'x' }).allowed).toBe(false);
  });

  it('suspended actors can do nothing', () => {
    expect(decide({ ...adult('m'), suspended: true }, 'message.send', { band: 'adult' }).allowed).toBe(false);
  });
});

describe('permissions: age band isolation', () => {
  it('never crosses age bands, not even for moderators', () => {
    const mod = adult('mod', [grant('moderator')]);
    expect(decide(mod, 'report.read', { band: 'adult', scope: { kind: 'case' } }).allowed).toBe(true);
    expect(decide(mod, 'report.read', { band: 'youth', scope: { kind: 'case' } }).allowed).toBe(false);
    const youth: Actor = { id: 'y', band: 'youth', verified: false, grants: [] };
    expect(decide(youth, 'message.send', { band: 'adult' }).allowed).toBe(false);
    expect(decide(youth, 'message.send', { band: 'youth' }).allowed).toBe(true);
  });

  it('youth accounts never exercise privileged roles', () => {
    const youthWithRole: Actor = { id: 'y', band: 'youth', verified: true, grants: [grant('moderator')] };
    expect(decide(youthWithRole, 'report.read', { band: 'youth', scope: { kind: 'case' } }).allowed).toBe(false);
  });

  it('unverified adults cannot use privileged roles', () => {
    const unverified = adult('u', [grant('moderator')], false);
    expect(decide(unverified, 'report.read', { band: 'adult', scope: { kind: 'case' } }).allowed).toBe(false);
  });
});

describe('permissions: scope and probation', () => {
  it('a host is limited to their own room', () => {
    const host = adult('h', [grant('host', { kind: 'room', id: 'r-1' })]);
    expect(decide(host, 'room.update.own', { band: 'adult', scope: { kind: 'room', id: 'r-1' }, ownerId: 'h' }).allowed).toBe(true);
    expect(decide(host, 'room.update.own', { band: 'adult', scope: { kind: 'room', id: 'r-2' }, ownerId: 'h' }).allowed).toBe(false);
    expect(decide(host, 'room.close', { band: 'adult', scope: { kind: 'room', id: 'r-1' } }).allowed).toBe(false);
  });

  it('probation withholds high-impact permissions', () => {
    const admin = adult('a', [grant('administrator', { kind: 'global' }, true)]);
    expect(decide(admin, 'report.resolve', { band: 'adult', scope: { kind: 'case' } }).allowed).toBe(true);
    expect(decide(admin, 'user.suspend', { band: 'adult' }).allowed).toBe(false);
    expect(decide(admin, 'role.assign', { band: 'adult' }).allowed).toBe(false);
  });

  it('only senior roles can suspend accounts or read the audit', () => {
    expect(decide(adult('m', [grant('moderator')]), 'user.suspend', { band: 'adult' }).allowed).toBe(false);
    expect(decide(adult('s', [grant('senior-moderator')]), 'user.suspend', { band: 'adult' }).allowed).toBe(true);
    expect(decide(adult('s', [grant('senior-moderator')]), 'audit.read', { band: 'adult' }).allowed).toBe(true);
  });
});

describe('role assignment', () => {
  const owner = adult('o', [grant('owner')]);
  it('forbids self-assignment', () => {
    expect(canAssignRole(owner, 'o', 'moderator', 'adult').allowed).toBe(false);
  });
  it('forbids privileged roles for youth accounts', () => {
    expect(canAssignRole(owner, 'y', 'moderator', 'youth').allowed).toBe(false);
  });
  it('requires role.assign', () => {
    expect(canAssignRole(owner, 'x', 'moderator', 'adult').allowed).toBe(true);
    expect(canAssignRole(adult('m', [grant('moderator')]), 'x', 'host', 'adult').allowed).toBe(false);
  });
});
