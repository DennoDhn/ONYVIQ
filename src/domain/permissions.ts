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
  | 'event.submit'
  | 'event.approve'
  | 'article.draft'
  | 'article.review'
  | 'article.publish'
  | 'location.update.own'
  | 'support.handle'
  | 'role.assign'
  | 'audit.read'
  | 'flags.manage'
  | 'council.access';

export const PERMISSION_LABEL: Record<Permission, string> = {
  'message.send': 'Nachrichten senden',
  'message.edit.own': 'Eigene Nachrichten bearbeiten',
  'message.delete.own': 'Eigene Nachrichten löschen',
  'message.remove': 'Nachrichten entfernen (Moderation)',
  'report.create': 'Melden',
  'report.read': 'Meldungen einsehen',
  'report.assign': 'Meldungen zuweisen',
  'report.resolve': 'Meldungen abschließen',
  'report.escalate': 'Meldungen eskalieren',
  'report.handle.escalated': 'Eskalierte Meldungen entscheiden',
  'user.warn': 'Verwarnen',
  'user.timeout': 'Zeitlich stummschalten',
  'user.suspend': 'Account sperren',
  'user.manage': 'Konten verwalten',
  'invite.manage': 'Einladungen verwalten',
  'room.propose': 'Raum vorschlagen',
  'room.create': 'Raum erstellen',
  'room.update.own': 'Eigenen Raum bearbeiten',
  'room.update': 'Räume bearbeiten',
  'room.close': 'Räume schließen',
  'room.slowmode': 'Slow Mode steuern',
  'event.submit': 'Veranstaltung einreichen',
  'event.approve': 'Veranstaltung freigeben',
  'article.draft': 'Artikel entwerfen',
  'article.review': 'Artikel prüfen',
  'article.publish': 'Artikel veröffentlichen',
  'location.update.own': 'Eigene Location pflegen',
  'support.handle': 'Supporttickets bearbeiten',
  'role.assign': 'Rollen vergeben',
  'audit.read': 'Audit einsehen',
  'flags.manage': 'Feature Flags verwalten',
  'council.access': 'Council-Arbeitsbereich',
};

const BASE: Permission[] = ['message.send', 'message.edit.own', 'message.delete.own', 'report.create', 'room.propose'];
const MOD: Permission[] = ['council.access', 'report.read', 'report.assign', 'report.resolve', 'report.escalate', 'message.remove', 'user.warn', 'user.timeout', 'room.slowmode'];

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  member: BASE,
  supporter: [...BASE, 'council.access', 'support.handle'],
  scout: [...BASE, 'council.access'],
  host: [...BASE, 'council.access', 'room.create', 'room.update.own', 'event.submit'],
  eventmanager: [...BASE, 'council.access', 'event.submit'],
  reporter: [...BASE, 'council.access', 'article.draft'],
  journalist: [...BASE, 'council.access', 'article.draft'],
  photographer: [...BASE, 'council.access'],
  factchecker: [...BASE, 'council.access', 'article.review'],
  editor: [...BASE, 'council.access', 'article.draft', 'article.review', 'article.publish'],
  locationmanager: [...BASE, 'council.access', 'location.update.own'],
  communitymanager: [...BASE, 'council.access', 'room.propose', 'event.submit', 'event.approve'],
  moderator: [...BASE, ...MOD],
  'senior-moderator': [...BASE, ...MOD, 'report.handle.escalated', 'user.suspend', 'audit.read'],
  administrator: [...BASE, ...MOD, 'report.handle.escalated', 'user.suspend', 'user.manage', 'invite.manage', 'audit.read', 'room.create', 'room.update', 'room.close', 'role.assign', 'event.approve'],
  owner: [...BASE, ...MOD, 'report.handle.escalated', 'user.suspend', 'user.manage', 'invite.manage', 'audit.read', 'room.create', 'room.update', 'room.close', 'role.assign', 'event.approve', 'flags.manage'],
};

/** Permissions withheld from a grant on probation. */
const PROBATION_DENY: Permission[] = ['user.suspend', 'role.assign', 'room.close', 'article.publish', 'flags.manage'];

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
  if (grant.kind === 'global') return true;
  if (!target) return false;
  if (grant.kind !== target.kind) return false;
  return grant.id === undefined || grant.id === target.id;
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
export function mayDecideCase(actor: Actor, c: { reporterId: Id; subjectId: Id; status: string }, subjectGrants: readonly Pick<PermissionGrant, 'role'>[] = []): Decision {
  if (c.subjectId === actor.id || c.reporterId === actor.id) return { allowed: false, reason: 'Du bist an diesem Fall beteiligt' };
  if (c.status === 'escalated' && !can(actor, 'report.handle.escalated', { scope: { kind: 'case' } })) return { allowed: false, reason: 'Eskalierte Fälle entscheidet die Senior-Moderation' };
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
