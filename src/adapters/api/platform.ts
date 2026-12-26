import type { NewsletterTopic } from '../../domain/newsletter';
import type { UserRegion } from '../../domain/regions';
import type { SupportCategory, TicketStatus, WishKind, WishStatus } from '../../domain/support';
import type { Id } from '../../domain/types';
import { api } from './client';
import { attempt, ok } from './actions';

/** Requests of members to the parts new in 0.9. Loaded with the screens that need them. */

export interface Ticket {
  id: Id;
  number: number;
  category: SupportCategory;
  status: TicketStatus;
  subject: string;
  createdAt: number;
  updatedAt: number;
}
export interface TicketDetail extends Ticket {
  canReopen: boolean;
  entries: { id: number; team: boolean; body: string; at: number }[];
}
export interface Wish {
  id: Id;
  number: number;
  kind: WishKind;
  title: string;
  body: string;
  status: WishStatus;
  answer: string;
  votes: number;
  voted: boolean;
  mine: boolean;
  createdAt: number;
}
export interface NewsletterState {
  topics: NewsletterTopic[];
  status: 'none' | 'pending' | 'active' | 'unsubscribed' | 'undeliverable';
}

export const platform = {
  region: () => attempt(async () => (await api<{ region: UserRegion | null }>('GET', '/region')).region),
  setRegion: (r: UserRegion) => api('PUT', '/region', r),
  clearRegion: () => ok(() => api('DELETE', '/region')),
  /** Progress only. If it does not arrive nothing is lost but a number. */
  onboarding: (step: number, done?: 'finished' | 'skipped') => void api('POST', '/onboarding', { step, done }).catch(() => {}),

  tickets: () => attempt(() => api<Ticket[]>('GET', '/tickets')),
  ticket: (id: Id) => attempt(() => api<TicketDetail>('GET', `/tickets/${id}`)),
  createTicket: (t: { category: SupportCategory; subject: string; body: string }) => api<{ id: Id; number: number }>('POST', '/tickets', t),
  addToTicket: (id: Id, body: string) => ok(() => api('POST', `/tickets/${id}`, { body })),
  closeTicket: (id: Id) => ok(() => api('POST', `/tickets/${id}/close`)),

  wishes: (show: 'open' | 'done' | 'mine', sort: 'votes' | 'new') => attempt(() => api<Wish[]>('GET', `/wishes?show=${show}&sort=${sort}`)),
  similar: (title: string) => api<Wish[]>('GET', `/wishes/similar?title=${encodeURIComponent(title)}`).catch(() => [] as Wish[]),
  createWish: (w: { kind: WishKind; title: string; body: string }) => api<{ id: Id }>('POST', '/wishes', w),
  vote: (id: Id, on: boolean) => ok(() => api('PUT', `/wishes/${id}/vote`, { on })),
  withdraw: (id: Id) => ok(() => api('DELETE', `/wishes/${id}`)),

  newsletter: () => attempt(() => api<NewsletterState>('GET', '/newsletter')),
  orderNewsletter: (topics: NewsletterTopic[]) => ok(() => api('PUT', '/newsletter', { topics })),
  changeEmail: (password: string, email: string) => api('POST', '/email', { password, email }),
};
