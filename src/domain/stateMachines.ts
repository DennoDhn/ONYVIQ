import type { CaseStatus, DeliveryState, RequestState } from './types';

/**
 * Explicit transition tables. Anything not listed is forbidden.
 */
type Table<S extends string, E extends string> = Record<S, Partial<Record<E, S>>>;

function transition<S extends string, E extends string>(table: Table<S, E>, state: S, event: E): S | null {
  return table[state][event] ?? null;
}

export type DeliveryEvent = 'ack' | 'deliver' | 'read' | 'fail' | 'retry';
const DELIVERY: Table<DeliveryState, DeliveryEvent> = {
  pending: { ack: 'sent', fail: 'failed' },
  failed: { retry: 'pending' },
  sent: { deliver: 'delivered', read: 'read' },
  delivered: { read: 'read' },
  read: {},
};
export const nextDelivery = (s: DeliveryState, e: DeliveryEvent) => transition(DELIVERY, s, e);

export type RequestEvent = 'accept' | 'decline' | 'block' | 'unblock';
const REQUEST: Table<RequestState, RequestEvent> = {
  pending: { accept: 'accepted', decline: 'declined', block: 'blocked' },
  accepted: { block: 'blocked' },
  declined: { block: 'blocked' },
  // Lifting a block never restores the old contact, but a new request becomes possible.
  blocked: { unblock: 'ended' },
  ended: { block: 'blocked' },
  closed: { block: 'blocked' },
};
export const nextRequest = (s: RequestState, e: RequestEvent) => transition(REQUEST, s, e);

export type CaseEvent = 'assign' | 'start-review' | 'escalate' | 'resolve' | 'reopen';
const CASE: Table<CaseStatus, CaseEvent> = {
  open: { assign: 'assigned', escalate: 'escalated' },
  assigned: { 'start-review': 'review', escalate: 'escalated', resolve: 'resolved' },
  review: { escalate: 'escalated', resolve: 'resolved' },
  escalated: { assign: 'assigned', resolve: 'resolved' },
  resolved: { reopen: 'review' },
};
export const nextCase = (s: CaseStatus, e: CaseEvent) => transition(CASE, s, e);

export const CASE_STATUS_LABEL: Record<CaseStatus, string> = {
  open: 'Offen',
  assigned: 'Zugewiesen',
  review: 'In Prüfung',
  escalated: 'Eskaliert',
  resolved: 'Gelöst',
};
