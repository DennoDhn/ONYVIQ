import type { AdviceRow, Announcement, BoxFigures, DeskTicket, DeskTicketDetail, DeskWish, ExportList, Insights, Letter, LetterList, MailDraft, MailFigures, MailLogRow, MailOverview, MailThread, MailThreadDetail, OperationView, OpsLimits, TicketFigures } from '../../domain/desk';
import type { ExportArea } from '../../domain/exportAreas';
import type { SupportCategory } from '../../domain/support';
import type { Id, PublicProfile } from '../../domain/types';
import { attempt, ok, people } from './actions';
import { api } from './client';

/** Requests of the Council parts new in 0.9: mailboxes, tickets, newsletter, wishes, figures, export, operation. */

async function get<T>(path: string): Promise<T | undefined> {
  const r = await attempt(() => api<T>('GET', `/council${path}`));
  const p = (r as { people?: PublicProfile[] } | undefined)?.people;
  if (p) people(p);
  return r;
}
const query = (q: object) => {
  const s = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)]));
  return s.size ? `?${s}` : '';
};
const post = (path: string, body?: unknown) => ok(() => api('POST', `/council${path}`, body));

export interface ThreadFilter {
  box?: string;
  folder: 'inbox' | 'archive' | 'spam' | 'sent';
  status?: 'open' | 'waiting' | 'done';
  assigned?: 'me' | 'nobody';
  q?: string;
  before?: number;
}
export interface TicketFilter {
  status: 'active' | 'open' | 'waiting' | 'closed';
  category?: SupportCategory;
  assigned?: 'me' | 'nobody';
  q?: string;
  before?: number;
}

export const desk = {
  mail: () => get<MailOverview>('/mail'),
  mailFigures: () => get<BoxFigures>('/mail/figures'),
  threads: (f: ThreadFilter) => get<{ items: MailThread[]; more: boolean }>(`/mail/threads${query(f)}`),
  thread: (id: Id) => get<MailThreadDetail>(`/mail/threads/${id}`),
  patchThread: (id: Id, p: { folder?: string; status?: string; assignedTo?: Id | null; unread?: boolean }) => ok(() => api('PATCH', `/council/mail/threads/${id}`, p)),
  reply: (id: Id, body: string) => post(`/mail/threads/${id}/reply`, { body }),
  noteThread: (id: Id, body: string) => post(`/mail/threads/${id}/note`, { body }),
  ticketFrom: (id: Id) => attempt(() => api<{ id: Id }>('POST', `/council/mail/threads/${id}/ticket`)),
  compose: (m: { box: string; to: string; subject: string; body: string; draftId?: Id }) => api<{ id: Id }>('POST', '/council/mail/threads', m),
  saveDraft: (d: Partial<MailDraft> & { box: string; body: string }) => attempt(() => api<{ id: Id }>('PUT', '/council/mail/drafts', { id: d.id, box: d.box, threadId: d.threadId, to: d.to, subject: d.subject, body: d.body })),
  deleteDraft: (id: Id) => ok(() => api('DELETE', `/council/mail/drafts/${id}`)),
  configureBox: (id: string, p: { autoReply?: boolean; autoText?: string; signature?: string }) => ok(() => api('PATCH', `/council/mail/boxes/${id}`, p)),
  delivery: (status?: string) => get<{ figures: MailFigures; log: MailLogRow[] }>(`/mail/delivery${query({ status })}`),
  releaseAddress: (address: string, reason: string) => api('POST', '/council/mail/release-address', { address, reason }),

  tickets: (f: TicketFilter) => get<{ items: DeskTicket[]; more: boolean; categories: SupportCategory[] }>(`/tickets${query(f)}`),
  ticket: (id: Id) => get<DeskTicketDetail>(`/tickets/${id}`),
  ticketFigures: () => get<TicketFigures>('/tickets/figures'),
  updateTicket: (id: Id, p: { status?: string; priority?: string; category?: string; assignedTo?: Id | null }) => ok(() => api('PATCH', `/council/tickets/${id}`, p)),
  answerTicket: (id: Id, body: string, then: 'waiting' | 'closed') => post(`/tickets/${id}/answer`, { body, then }),
  noteTicket: (id: Id, body: string) => post(`/tickets/${id}/note`, { body }),

  wishes: (status: string) => get<{ items: DeskWish[] }>(`/wishes?status=${status}`),
  decideWish: (id: Id, d: { status: string; answer?: string; priority?: number; title?: string }) => post(`/wishes/${id}`, d),
  mergeWish: (id: Id, into: Id) => post(`/wishes/${id}/merge`, { into }),

  letters: () => get<LetterList>('/newsletter'),
  saveLetter: (l: Letter, id?: Id) => api<{ id: Id }>(id ? 'PUT' : 'POST', `/council/newsletter${id ? `/${id}` : ''}`, l),
  previewLetter: (l: Letter) => attempt(() => api<{ subject: string; html: string; text: string; readers: number }>('POST', '/council/newsletter/preview', l)),
  testLetter: (id: Id) => post(`/newsletter/${id}/test`),
  submitLetter: (id: Id) => post(`/newsletter/${id}/submit`),
  releaseLetter: (id: Id, d: { approve: boolean; sendAt?: number }) => post(`/newsletter/${id}/release`, d),
  cancelLetter: (id: Id) => post(`/newsletter/${id}/cancel`),
  deleteLetter: (id: Id) => ok(() => api('DELETE', `/council/newsletter/${id}`)),
  announcements: () => get<Announcement[]>('/announcements'),
  announce: (a: { title: string; body: string; audience: 'all' | 'team' }) => post('/announcements', a),

  insights: (days: number) => get<Insights>(`/insights?days=${days}`),
  advice: () => get<AdviceRow[]>('/advice'),
  decideAdvice: (id: string, state: string, note: string) => post('/advice', { id, state, note }),
  exports: () => get<ExportList>('/exports'),
  createExport: (o: { areas: ExportArea[]; from: string; to: string }) => attempt(() => api<{ id: Id; status: string }>('POST', '/council/exports', o)),
  deleteExport: (id: Id) => ok(() => api('DELETE', `/council/exports/${id}`)),
  scheduleExport: (s: { every: string; areas: ExportArea[]; days: number }) => post('/export-schedules', s),
  unscheduleExport: (id: Id) => ok(() => api('DELETE', `/council/export-schedules/${id}`)),
  grantToken: (label: string, days: number) => attempt(() => api<{ token: string; expiresAt: number }>('POST', '/council/export-tokens', { label, days })),
  revokeToken: (id: Id) => ok(() => api('DELETE', `/council/export-tokens/${id}`)),

  operation: () => get<OperationView>('/operation'),
  setLimits: (l: OpsLimits) => ok(() => api('PUT', '/council/operation/limits', l)),
};
