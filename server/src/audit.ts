import { decide, rolesOf, type Permission, type Resource } from '../../src/domain/permissions';
import type { AuditEvent, Id } from '../../src/domain/types';
import type { Q } from './db';
import { forbidden } from './errors';
import type { Me } from './session';

export interface AuditInput {
  permission: string;
  scope?: AuditEvent['scope'];
  action: string;
  objectType: string;
  objectId: Id;
  caseId?: Id;
  reason?: string;
  outcome?: AuditEvent['outcome'];
  diff?: AuditEvent['diff'];
}

/** The log is read by the senior team. About protected rooms it says that something was decided, not where or why. */
export const audit = (q: Q, me: Me | null, e: AuditInput) => {
  const sealed = e.scope?.sealed;
  return q.run(
    `insert into audit_events (actor_id, actor_roles, permission, scope, action, object_type, object_id, case_id, reason, outcome, diff)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [me?.id ?? null, me ? rolesOf(me.actor) : ['system'], e.permission, JSON.stringify(sealed ? { kind: e.scope!.kind } : { kind: e.scope?.kind ?? 'global', id: e.scope?.id }), e.action, e.objectType, sealed && e.objectType === 'room' ? 'geschützt' : e.objectId, e.caseId ?? null, sealed ? null : (e.reason ?? null), e.outcome ?? 'success', e.diff && !sealed ? JSON.stringify(e.diff) : null],
  );
};

/** Checks a team permission. Refusals are recorded before the request ends. */
export async function requirePermission(q: Q, me: Me, permission: Permission, e: Omit<AuditInput, 'permission' | 'outcome'>, resource: Resource = { scope: e.scope }) {
  const d = decide(me.actor, permission, resource);
  if (d.allowed) return;
  await audit(q, me, { ...e, permission, outcome: 'denied', reason: d.reason });
  const needsMfa = !me.actor.roleChecked && !!me.row.role_checked_at && decide({ ...me.actor, roleChecked: true }, permission, resource).allowed;
  throw needsMfa ? forbidden('Dafür brauchst du die Zwei-Faktor-Anmeldung.', 'mfa_required') : forbidden(`Nicht erlaubt: ${d.reason}`);
}

export async function refuse(q: Q, me: Me, e: AuditInput, reason: string): Promise<never> {
  await audit(q, me, { ...e, outcome: 'denied', reason });
  throw forbidden(`Nicht erlaubt: ${reason}`);
}
