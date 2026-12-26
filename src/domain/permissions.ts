import type { Id, PermissionGrant, Role, Scope } from './types';

/**
 * Action/resource permissions. Default deny.
 * Rank, title and cosmetics are deliberately absent from every check.
 * This module is pure and shared: the demo adapter uses it for UX, a future server must use
 * the same matrix as its authority on every HTTP and socket event.
 */
export type Permission =
  | 'message.send'
  | 'message.edit.own'
  | 'message.delete.own'
  | 'message.remove'
  | 'report.create'
  | 'report.read'
  | 'report.assign'
  | 'report.resolve'
  | 'report.escalate'
  | 'report.handle.escalated'
  | 'user.warn'
  | 'user.timeout'
  | 'user.suspend'
  | 'user.manage'
  | 'invite.manage'
  | 'room.propose'
  | 'room.create'
  | 'room.update.own'
  | 'room.update'
  | 'room.close'
  | 'room.slowmode'
  | 'room.members.own'
  | 'room.members'
  | 'structure.manage'
  | 'area.manage'
  | 'trust.review'
  | 'trust.appeal'
  | 'event.submit'
  | 'event.approve'
  | 'article.draft'
  | 'article.review'
  | 'article.publish'
  | 'location.update.own'
  | 'support.handle'
  | 'mail.general'
  | 'mail.privacy'
  | 'mail.security'
  | 'mail.moderation'
  | 'mail.manage'
  | 'newsletter.draft'
  | 'newsletter.release'
  | 'announce.publish'
  | 'wish.manage'
  | 'insights.read'
  | 'insights.export'
  | 'insights.grant'
  | 'ops.manage'
  | 'modbot.manage'
  | 'identity.manage'
  | 'traffic.manage'
  | 'market.review'
  | 'ads.release'
  | 'role.assign'
  | 'audit.read'
  | 'flags.manage'
  | 'council.access';

const BASE: Permission[] = ['message.send', 'message.edit.own', 'message.delete.own', 'report.create', 'room.propose'];
const MOD: Permission[] = ['council.access', 'report.read', 'report.assign', 'report.resolve', 'report.escalate', 'message.remove', 'user.warn', 'user.timeout', 'room.slowmode', 'room.members'];

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  member: BASE,
  supporter: [...BASE, 'council.access', 'support.handle'],
  scout: [...BASE, 'council.access'],
  host: [...BASE, 'council.access', 'room.update.own', 'room.members.own', 'event.submit'],
  eventmanager: [...BASE, 'council.access', 'event.submit'],
  reporter: [...BASE, 'council.access', 'article.draft'],
  journalist: [...BASE, 'council.access', 'article.draft'],
  photographer: [...BASE, 'council.access'],
  factchecker: [...BASE, 'council.access', 'article.review'],
  editor: [...BASE, 'council.access', 'article.draft', 'article.review', 'article.publish'],
  locationmanager: [...BASE, 'council.access', 'location.update.own'],
  communitymanager: [...BASE, 'council.access', 'room.propose', 'event.submit', 'event.approve', 'wish.manage', 'newsletter.draft', 'identity.manage', 'traffic.manage', 'market.review'],
  moderator: [...BASE, ...MOD, 'traffic.manage', 'market.review'],
  'senior-moderator': [...BASE, ...MOD, 'report.handle.escalated', 'user.suspend', 'audit.read', 'mail.moderation', 'traffic.manage', 'market.review', 'modbot.manage'],
  // Decides who gets in, without any insight into rooms or cases. Complaints go to somebody else.
  trustreviewer: [...BASE, 'council.access', 'trust.review'],
  // Post and statistics. Each of these roles sees its own part only, and none of them moderates.
  mailagent: [...BASE, 'council.access', 'mail.general', 'support.handle'],
  privacyofficer: [...BASE, 'council.access', 'mail.privacy'],
  securityofficer: [...BASE, 'council.access', 'mail.security'],
  newseditor: [...BASE, 'council.access', 'newsletter.draft'],
  analyst: [...BASE, 'council.access', 'insights.read', 'insights.export'],
  // Not the confidential mailboxes for privacy and security: these are assigned on their own.
  administrator: [...BASE, ...MOD, 'report.handle.escalated', 'user.suspend', 'user.manage', 'invite.manage', 'audit.read', 'room.create', 'room.update', 'room.close', 'role.assign', 'event.approve', 'structure.manage', 'area.manage', 'trust.appeal', 'support.handle', 'mail.general', 'mail.moderation', 'mail.manage', 'newsletter.draft', 'newsletter.release', 'announce.publish', 'wish.manage', 'insights.read', 'insights.export', 'ops.manage', 'modbot.manage', 'identity.manage', 'traffic.manage', 'market.review', 'ads.release'],
  owner: [...BASE, ...MOD, 'report.handle.escalated', 'user.suspend', 'user.manage', 'invite.manage', 'audit.read', 'room.create', 'room.update', 'room.close', 'role.assign', 'event.approve', 'structure.manage', 'area.manage', 'trust.review', 'trust.appeal', 'flags.manage', 'support.handle', 'mail.general', 'mail.moderation', 'mail.manage', 'newsletter.draft', 'newsletter.release', 'announce.publish', 'wish.manage', 'insights.read', 'insights.export', 'ops.manage', 'mail.privacy', 'mail.security', 'insights.grant', 'modbot.manage', 'identity.manage', 'traffic.manage', 'market.review', 'ads.release'],
};

/** Permissions withheld from a grant on probation. */
const PROBATION_DENY: Permission[] = ['ads.release', 'modbot.manage', 'user.suspend', 'role.assign', 'room.close', 'article.publish', 'flags.manage', 'trust.review', 'trust.appeal', 'area.manage', 'mail.privacy', 'mail.security', 'mail.manage', 'newsletter.release', 'insights.export', 'insights.grant', 'ops.manage'];

/**
 * Roles beyond member. They require a separate role check (identity and suitability of
 * moderators, editors, journalists, event organisers, venue operators), distinct from sign-up.
 */
export const PRIVILEGED_ROLES: Role[] = Object.keys(ROLE_PERMISSIONS).filter((r) => r !== 'member') as Role[];

export interface Actor {
  id: Id;
  /** Separate role check passed. Never derived from rank, title or activity. */
  roleChecked: boolean;
  grants: PermissionGrant[];
  suspended?: boolean;
  /** Restricted while a moderation case (e.g. suspected minor) is open: read-only. */
  restricted?: boolean;
}

export interface Resource {
  /** Scope of the object (room id, case id ...). */
  scope?: Scope;
  ownerId?: Id;
}

/** Permissions a restricted account keeps (reading is not a permission). */
const RESTRICTED_ALLOW: Permission[] = ['report.create'];

export interface Decision {
  allowed: boolean;
  reason: string;
  grant?: PermissionGrant;
}

function scopeCovers(grant: Scope, target: Scope | undefined): boolean {
  // Protected rooms are closed to platform-wide roles: access there is always assigned on its own.
  if (grant.kind === 'global') return !target?.sealed;
  if (!target) return false;
  if (grant.kind === 'area') return !!grant.id && grant.id === (target.kind === 'area' ? target.id : target.area);
  if (grant.kind !== target.kind) return false;
  return grant.id === undefined ? !target.sealed : grant.id === target.id;
}

/**
 * Decide whether an actor may perform a permission on a resource.
 * Order: suspension → restriction → ownership rules → grants (scope, probation, role check).
 */
export function decide(actor: Actor, permission: Permission, resource: Resource = {}): Decision {
  if (actor.suspended) return { allowed: false, reason: 'Account gesperrt' };
  if (actor.restricted && !RESTRICTED_ALLOW.includes(permission)) return { allowed: false, reason: 'Konto vorübergehend eingeschränkt (Prüfung läuft)' };

  const ownOnly = permission.endsWith('.own');
  if (ownOnly && resource.ownerId !== actor.id) return { allowed: false, reason: 'Nur eigene Inhalte' };

  const memberGrant: PermissionGrant = { role: 'member', scope: { kind: 'global' }, grantedBy: 'system', grantedAt: '1970-01-01T00:00:00Z' };
  const grants = [memberGrant, ...actor.grants];

  for (const grant of grants) {
    // Special roles only after the separate role check.
    if (grant.role !== 'member' && !actor.roleChecked) continue;
    const perms = ROLE_PERMISSIONS[grant.role];
    if (!perms.includes(permission)) continue;
    if (grant.probation && PROBATION_DENY.includes(permission)) continue;
    if (grant.role !== 'member' && !scopeCovers(grant.scope, resource.scope)) continue;
    return { allowed: true, reason: `Rolle ${grant.role}`, grant };
  }
  return { allowed: false, reason: 'Keine Berechtigung' };
}

export function can(actor: Actor, permission: Permission, resource: Resource = {}): boolean {
  return decide(actor, permission, resource).allowed;
}

/**
 * True when any of the actor's grants carries the permission, whatever its scope. Used to decide
 * whether an area is shown at all (e.g. the Council for a room host). Never sufficient to act on an object.
 */
export function canSomewhere(actor: Actor, permission: Permission): boolean {
  if (can(actor, permission)) return true;
  return actor.grants.some((g) => can(actor, permission, { scope: g.scope, ownerId: actor.id }));
}

/** Team seniority. Sanctions and role changes only ever go downwards. */
export function seniority(grants: readonly Pick<PermissionGrant, 'role'>[]): number {
  const level: Partial<Record<Role, number>> = { owner: 4, administrator: 3, 'senior-moderator': 2, moderator: 1 };
  return Math.max(0, ...grants.map((g) => level[g.role] ?? 0));
}

/**
 * Conflict of interest: nobody decides a case they reported or that concerns themselves,
 * and nobody sanctions someone of equal or higher team seniority.
 */
export function mayDecideCase(actor: Actor, c: { reporterId: Id; subjectId: Id; status: string }, subjectGrants: readonly Pick<PermissionGrant, 'role'>[] = [], scope: Scope = { kind: 'case' }): Decision {
  if (c.subjectId === actor.id || c.reporterId === actor.id) return { allowed: false, reason: 'Du bist an diesem Fall beteiligt' };
  if (c.status === 'escalated' && !can(actor, 'report.handle.escalated', { scope })) return { allowed: false, reason: 'Eskalierte Fälle entscheidet die Senior-Moderation' };
  if (seniority(subjectGrants) > 0 && seniority(actor.grants) <= seniority(subjectGrants)) return { allowed: false, reason: 'Teammitglieder prüft nur eine höhere Rolle' };
  return { allowed: true, reason: 'zulässig' };
}

/**
 * A role can never be assigned by the same person who receives it, nor by someone lacking role.assign.
 * Special roles additionally require the target's separate role check.
 */
export function canAssignRole(assigner: Actor, targetId: Id, role: Role, targetRoleChecked: boolean): Decision {
  if (assigner.id === targetId) return { allowed: false, reason: 'Keine Eigenzuweisung' };
  if (role !== 'member' && !targetRoleChecked) return { allowed: false, reason: 'Besondere Rollen erst nach gesonderter Rollenprüfung' };
  return decide(assigner, 'role.assign', { scope: { kind: 'global' } });
}

export function rolesOf(actor: Actor): Role[] {
  return ['member', ...actor.grants.map((g) => g.role)];
}
