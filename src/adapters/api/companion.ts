import type { EventAudience, EventView } from '../../domain/events';
import type { DashLayout } from '../../domain/dashboard';
import type { Award, Look, Progress } from '../../domain/identity';
import type { Listing, ListingKind } from '../../domain/market';
import type { TrafficKind, TrafficReport } from '../../domain/traffic';
import type { Id, PublicProfile, Rank } from '../../domain/types';
import { attempt, ok, people } from './actions';
import { api } from './client';

/** Requests of the screens new in 0.10. Loaded with them. */

export interface Dashboard {
  layout: DashLayout;
  /** The person arranged it. */
  custom: boolean;
  region: string | null;
  traffic?: TrafficReport[];
  events?: EventView[];
  dates?: EventView[];
  market?: Listing[];
  ads?: Listing[];
  activity?: Record<Id, 1 | 2 | 3> | null;
  progress?: { level: number; points: number; rank: Rank; line: number } | null;
  global?: { id: Id; nick: string; text: string; at: number }[] | null;
}
export interface OwnAward extends Award {
  at?: number;
  reason?: string;
  /** How far, where that can be counted. */
  have?: number;
}
export interface Recognition {
  rank: Rank;
  score: number;
  next: { rank: Rank; at: number; people: number } | null;
  people: number;
  reviewed: number;
  hosted: number;
  sanctions: number;
  months: number;
  level: number;
  points: number;
  progress: Progress;
  look: Look;
  off: string[];
  awards: OwnAward[];
}
export interface ListingInput {
  kind: ListingKind;
  category: string;
  title: string;
  body: string;
  price: string;
  region?: string;
  city: string;
  provider: string;
  link: string;
  days: number;
}
export interface EventInput {
  title: string;
  description: string;
  roomId?: Id;
  startsAt: number;
  hours: number;
  audience?: EventAudience;
  category?: string;
  region?: string;
  place: string;
  link: string;
  provider: string;
}
const query = (o: Record<string, string | number | undefined>) => new URLSearchParams(Object.entries(o).flatMap(([k, v]) => (v === undefined || v === '' ? [] : [[k, String(v)]]))).toString();

export const companion = {
  dashboard: () => attempt(() => api<Dashboard>('GET', '/dashboard')),
  saveDashboard: (l: DashLayout) => ok(() => api('PUT', '/dashboard', l)),
  resetDashboard: () => ok(() => api('DELETE', '/dashboard')),

  recognition: () => attempt(() => api<Recognition>('GET', '/recognition')),
  setLook: (l: Look) => ok(() => api('PUT', '/look', l)),

  traffic: (o: { region?: string; kind?: TrafficKind }) => attempt(() => api<{ reports: TrafficReport[]; region: string | null }>('GET', `/traffic?${query(o)}`)),
  reportTraffic: (r: { kind: TrafficKind; region: string; place: string; details: string; official?: { name: string; url: string; hours: number } }) => api<{ joined?: boolean }>('POST', '/traffic', r),
  voteTraffic: (id: Id, still: boolean) => ok(() => api('PUT', `/traffic/${id}/vote`, { still })),

  events: (o: { show: 'next' | 'mine' | 'own'; region?: string; category?: string; audience?: string; q?: string }) => attempt(async () => (await api<{ events: EventView[] }>('GET', `/events/all?${query(o)}`)).events),
  createEvent: (e: EventInput) => api('POST', '/events', e),
  answerEvent: (id: Id, state: 'going' | 'saved' | null) => ok(() => api('PUT', `/events/${id}/answer`, { state })),
  changeEvent: (id: Id, e: { startsAt?: number; hours?: number; place?: string; description?: string; note: string }) => api('PATCH', `/events/${id}`, e),
  cancelEvent: (id: Id, reason: string) => ok(() => api('POST', `/events/${id}/cancel`, { reason })),

  market: (o: { show: 'market' | 'ads' | 'own'; kind?: string; category?: string; region?: string; q?: string; before?: number }) =>
    attempt(async () => {
      const r = await api<{ items: Listing[]; people: PublicProfile[] }>('GET', `/market?${query(o)}`);
      people(r.people);
      return r.items;
    }),
  saveListing: (l: ListingInput, id?: Id) => api<{ status?: string }>(id ? 'PUT' : 'POST', id ? `/market/${id}` : '/market', l),
  manageListing: (id: Id, action: 'pause' | 'resume' | 'extend' | 'end') => ok(() => api('POST', `/market/${id}`, { action })),
};
