import type { DashLayout } from '../../domain/dashboard';
import type { Award, AwardRule } from '../../domain/identity';
import type { ArticleChange } from '../../domain/knowledge';
import type { Listing } from '../../domain/market';
import type { ModbotSettings, RuleId, Step } from '../../domain/modRules';
import type { TrafficReport } from '../../domain/traffic';
import type { Id, PublicProfile, Rank } from '../../domain/types';
import { attempt, ok, people } from './actions';
import { api } from './client';

/** Team area of what is new in 0.10. Only loaded there. */

export interface Signal {
  id: number;
  roomId: Id;
  room: string;
  rule: RuleId;
  detail: string;
  userId: Id;
  messageId?: Id;
  text: string | null;
  earlier: number;
  at: number;
}
export interface ModbotDesk {
  manage: boolean;
  settings: ModbotSettings;
  queue: Signal[];
  rooms: { id: Id; name: string; active: boolean; hints: boolean; off: string[] }[];
  articles: (ArticleChange & { version: number; versions: number; at: number })[];
  signals: { rule: RuleId; step: Step; n: number }[];
  use: { kind: string; key: string; n: number }[];
}
export interface IdentityDesk {
  awards: (Award & { holders: number })[];
  ranks: { rank: Rank; n: number | null }[];
  levels: { from: number; n: number | null }[];
  cosmetics: { id: string; n: number | null }[];
  off: string[];
}
export type AwardForm = Omit<Award, 'id' | 'rule' | 'threshold'> & { rule: AwardRule | null; threshold: number | null };
export type DeskReport = TrafficReport & { status: 'active' | 'over' | 'removed'; authorId?: Id };
export type DeskListing = Listing & { flagged: boolean; days: number };

async function withPeople<T>(path: string): Promise<T | undefined> {
  const r = await attempt(() => api<T & { people?: PublicProfile[] }>('GET', path));
  if (r?.people) people(r.people);
  return r;
}
const article = (id: string) => `/council/knowledge/${encodeURIComponent(id)}`;

export const team = {
  modbot: () => withPeople<ModbotDesk>('/council/modbot'),
  saveModbot: (settings: ModbotSettings, reason: string) => ok(() => api('PUT', '/council/modbot', { settings, reason })),
  modbotRoom: (id: Id, r: { active: boolean; hints: boolean; off: string[] }) => ok(() => api('PUT', `/council/modbot/rooms/${encodeURIComponent(id)}`, r)),
  signal: (id: number, action: 'dismiss' | 'case', reason: string) => attempt(() => api<{ number?: number }>('POST', `/council/modbot/signals/${id}`, { action, reason })),
  saveArticle: (a: ArticleChange) => ok(() => api('PUT', article(a.id), { area: a.area, title: a.title, body: a.body, words: a.words, route: a.route, hidden: a.hidden })),
  dropArticle: (id: string) => ok(() => api('DELETE', article(id))),
  versions: (id: string) => attempt(() => api<{ version: number; title: string; body: string; words: string; route: string; hidden: boolean; by: string; at: number }[]>('GET', article(id))),

  identity: () => attempt(() => api<IdentityDesk>('GET', '/council/identity')),
  saveAward: (id: string | undefined, a: AwardForm, reason: string) => ok(() => (id ? api('PUT', `/council/awards/${id}`, { ...a, reason }) : api('POST', '/council/awards', { ...a, reason }))),
  cosmetics: (off: string[], reason: string) => ok(() => api('PUT', '/council/cosmetics', { off, reason })),

  dashboard: () => attempt(() => api<{ layout: DashLayout; custom: number }>('GET', '/council/dashboard')),
  saveDashboard: (layout: DashLayout, reason: string) => ok(() => api('PUT', '/council/dashboard', { layout, reason })),

  traffic: () => withPeople<{ reports: DeskReport[] }>('/council/traffic'),
  endTraffic: (id: Id, status: 'over' | 'removed', reason: string) => ok(() => api('POST', `/council/traffic/${id}`, { status, reason })),
  market: (show: 'review' | 'active' | 'all') => withPeople<{ items: DeskListing[]; ads: boolean }>(`/council/market?show=${show}`),
  decideListing: (id: Id, approve: boolean, reason: string) => ok(() => api('POST', `/council/market/${id}`, { approve, reason })),
};
