import type { Id, Millis, Requirement } from './types';

export type AccessKind = 'proof' | 'room' | 'area';

export const REQUIREMENT_LABEL: Record<Requirement, string> = { email: 'Bestätigte E-Mail-Adresse', adult: 'Nachgewiesene Volljährigkeit', identity: 'Geprüfte Identität' };
export const OUTCOME_LABEL = { granted: 'Freigegeben', rejected: 'Abgelehnt', revoked: 'Entzogen', excluded: 'Ausgeschlossen', expired: 'Abgelaufen' } as const;

export interface AccessRequest {
  id: Id;
  kind: AccessKind;
  target: string;
  name: string;
  userId?: Id;
  note: string;
  at: Millis;
}

export interface AccessDecision {
  id: Id;
  kind: AccessKind;
  target: string;
  name: string;
  outcome: keyof typeof OUTCOME_LABEL;
  reason: string;
  at: Millis;
  validUntil?: Millis;
  complaint?: { status: 'open' | 'upheld' | 'overturned'; text: string; at: Millis; answer?: string };
}

/** What a person sees about their own proofs and access. */
export interface TrustOverview {
  declaredAdult?: Millis;
  email?: Millis;
  roleChecked?: Millis;
  proofs: { kind: 'adult' | 'identity'; name: string; available: boolean; simulated?: true; since?: Millis; validUntil?: Millis; expired?: true }[];
  requests: AccessRequest[];
  clearances: { kind: 'room' | 'area'; target: string; name: string; since: Millis; until?: Millis }[];
  decisions: AccessDecision[];
}
