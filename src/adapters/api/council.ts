import type { AreaAdmin, HelpOffer } from '../../domain/areas';
import type { EventView } from '../../domain/events';
import type { ModuleId } from '../../domain/modules';
import type { AccessDecision, AccessKind, AccessRequest } from '../../domain/trust';
import type { Id, ModerationActionKind, PublicProfile, ReportCategory, Requirement, Role, Room, RoomKind, SanctionKind, Sanction, TitleId, Topic } from '../../domain/types';
import { attempt, ok, people } from './actions';
import { api } from './client';

/** Requests of the team area. Its own file, so that members never load it. */

export interface CouncilAccount {
  id: Id;
  status: string;
  createdAt: number;
  /** Only for those who may suspend accounts. */
  roleChecked?: boolean;
  mfa?: boolean;
  grants: { id: Id; role: Role; scopeKind: string; scopeId: Id | null }[];
  sanctions: Sanction[];
}
export interface Appeal {
  id: Id;
  text: string;
  createdAt: number;
  kind: SanctionKind;
  reason: string;
  userId: Id;
  decidedBy: Id | null;
  sanctionedAt: number;
  own?: boolean;
}
export interface Invite {
  id: Id;
  label: string;
  maxUses: number;
  uses: number;
  expiresAt: number | null;
  createdAt: number;
}
export type AccountFilter = 'all' | 'team' | 'sanctioned' | 'new';
export interface AccountHistory {
  sanctions: { id: Id; kind: SanctionKind; reason: string; by?: Id; createdAt: number; expiresAt?: number; revokedAt?: number; appeal?: string }[];
  cases: { number: number; category: ReportCategory; status: string; action?: ModerationActionKind; createdAt: number }[];
  titles: TitleId[];
  legend: boolean;
  /** What this person has (`at`) and what could be given. */
  awards: { id: string; name: string; kind: 'title' | 'badge'; at?: number }[];
}
export type PlannedEvent = EventView;
export interface ServerStatus {
  version: string;
  uptimeSeconds: number;
  connections: number;
  online: number;
  rssMb: number;
  loopP99Ms: number;
  members: number;
  openCases: number;
  dbMb: number;
  messages: number;
  errors: number;
  dropped: number;
  registration: string;
  modules: Record<string, boolean>;
  figures: Record<string, number | null>;
  course: { at: number; rssMb: number; connections: number; loopP99Ms: number; messages: number; errors: number }[];
  faults: { id: string; source: 'app' | 'server'; message: string; place: string; version: string; count: number; lastAt: number }[];
}
export interface Proposal {
  id: Id;
  name: string;
  description: string;
  userId: Id;
  at: number;
  topicId?: Id;
  topic?: string;
  kind: RoomKind;
  own?: boolean;
}
export interface NewRoom {
  name: string;
  description: string;
  topicId?: Id;
  templateId?: Id;
  kind?: RoomKind;
  opensAt?: number;
  closesAt?: number;
}
export interface TopicInput {
  name: string;
  description: string;
  parentId?: Id;
  glyph?: string;
  position?: number;
  status?: 'active' | 'hidden';
  sensitive?: boolean;
  templateId?: Id;
}
export interface TemplateInput {
  name: string;
  description: string;
  kind: RoomKind;
  rules: string[];
  consent: boolean;
  requires: Requirement[];
  slowModeSeconds: number;
  maxLength: number;
}
export type AdminRoom = Room & { permanent: boolean; members: number; lastAt?: number; waiting: number };
export interface Structure {
  topics: (Topic & { status: 'active' | 'hidden'; templateId: Id; demand: number })[];
  templates: (TemplateInput & { id: Id })[];
  rooms: AdminRoom[];
}
export interface AccessDeskData {
  requests: AccessRequest[];
  grants: { id: string; kind: AccessKind; target: string; name: string; userId: Id; since: number; until?: number }[];
  complaints: (AccessDecision & { userId: Id; decidedBy?: Id; own: boolean })[];
}
export interface ModuleState {
  id: ModuleId;
  allowed: boolean;
  on: boolean;
  reason: string;
  at?: number;
}

async function withPeople<T extends { people: PublicProfile[] }>(path: string): Promise<T | undefined> {
  const r = await attempt(() => api<T>('GET', path));
  if (r) people(r.people);
  return r;
}
export const council = {
  accounts: (q: string, filter: AccountFilter, offset = 0) => withPeople<{ accounts: CouncilAccount[]; more: boolean; people: PublicProfile[] }>(`/council/accounts?q=${encodeURIComponent(q)}&filter=${filter}&offset=${offset}`),
  account: (id: Id) => withPeople<{ accounts: CouncilAccount[]; people: PublicProfile[] }>(`/council/accounts?id=${id}`),
  history: (user: Id) => withPeople<AccountHistory & { people: PublicProfile[] }>(`/council/accounts/${user}/history`),
  resetSecondFactor: (user: Id, reason: string) => ok(() => api('POST', `/council/accounts/${user}/reset-2fa`, { reason })),
  passwordLink: (user: Id, reason: string) => attempt(() => api<{ url: string | null }>('POST', `/council/accounts/${user}/password-link`, { reason })),
  recognise: (user: Id, title: string | undefined, reason: string) => ok(() => api('POST', `/council/accounts/${user}/recognition`, { title, reason })),
  correct: (user: Id, what: { award: string } | { legend: boolean }, reason: string) => ok(() => api('POST', `/council/accounts/${user}/recognition/correct`, { ...what, reason })),
  events: () => attempt(() => api<{ events: PlannedEvent[]; approve: boolean }>('GET', '/council/events')),
  submitEvent: (e: { title: string; description: string; roomId?: Id; startsAt: number; hours: number }) => attempt(() => api<{ status: string }>('POST', '/council/events', e)),
  decideEvent: (id: Id, approve: boolean, reason: string) => ok(() => api('POST', `/council/events/${id}`, { approve, reason })),
  createRoom: (r: NewRoom) => ok(() => api('POST', '/rooms', r)),
  structure: () => withPeople<Structure & { people: PublicProfile[] }>('/council/structure'),
  saveTopic: (id: Id | undefined, t: Partial<TopicInput>) => ok(() => (id ? api('PATCH', `/council/topics/${id}`, t) : api('POST', '/council/topics', t))),
  deleteTopic: (id: Id) => ok(() => api('DELETE', `/council/topics/${id}`)),
  saveTemplate: (id: Id | undefined, t: TemplateInput) => ok(() => (id ? api('PUT', `/council/templates/${id}`, t) : api('POST', '/council/templates', t))),
  deleteTemplate: (id: Id) => ok(() => api('DELETE', `/council/templates/${id}`)),
  access: () => withPeople<AccessDeskData & { people: PublicProfile[] }>('/council/access'),
  decideAccess: (id: Id, approve: boolean, reason: string, days?: number) => ok(() => api('POST', `/council/access/requests/${id}`, { approve, reason, days })),
  revokeAccess: (g: { kind: AccessKind; userId: Id; target: string }, reason: string, exclude: boolean) => ok(() => api('POST', '/council/access/revoke', { kind: g.kind, userId: g.userId, target: g.target, reason, exclude })),
  decideComplaint: (id: Id, overturn: boolean, answer: string) => ok(() => api('POST', `/council/access/complaints/${id}`, { overturn, answer })),
  areas: () => withPeople<{ areas: AreaAdmin[]; help: HelpOffer[]; people: PublicProfile[] }>('/council/areas'),
  configureArea: (id: Id, p: Partial<Pick<AreaAdmin, 'name' | 'description' | 'admission' | 'requires' | 'memberDays' | 'releaseNote'>>, reason: string) => ok(() => api('PATCH', `/council/areas/${id}`, { ...p, reason })),
  openArea: (id: Id, open: boolean, reason: string) => ok(() => api('POST', `/council/areas/${id}/open`, { open, reason })),
  saveHelp: (items: Omit<HelpOffer, 'id'>[]) => ok(() => api('PUT', '/council/help', { items })),
  modules: () => attempt(() => api<ModuleState[]>('GET', '/council/modules')),
  setModule: (id: ModuleId, on: boolean, reason: string) => ok(() => api('PUT', `/council/modules/${id}`, { on, reason })),
  sanction: (user: Id, action: 'warn' | 'timeout' | 'restrict' | 'suspend', reason: string, hours?: number) => ok(() => api('POST', `/council/accounts/${user}/sanctions`, { action, reason, hours })),
  revokeSanction: (id: Id, reason: string) => ok(() => api('POST', `/council/sanctions/${id}/revoke`, { reason })),
  roleCheck: (user: Id, on: boolean, reason: string) => ok(() => api('PUT', `/council/accounts/${user}/role-check`, { on, reason })),
  grant: (user: Id, role: Role, at: { roomId?: Id; areaId?: Id }, reason: string) => ok(() => api('POST', `/council/accounts/${user}/roles`, { role, ...at, reason })),
  revokeRole: (grant: Id, reason: string) => ok(() => api('POST', `/council/roles/${grant}/revoke`, { reason })),
  appeals: async () => (await withPeople<{ appeals: Appeal[]; people: PublicProfile[] }>('/council/appeals'))?.appeals,
  decideAppeal: (id: Id, overturn: boolean, answer: string) => ok(() => api('POST', `/council/appeals/${id}`, { overturn, answer })),
  invites: () => attempt(() => api<Invite[]>('GET', '/council/invites')),
  createInvite: (label: string, maxUses: number, days: number, email?: string) => attempt(() => api<{ id: Id; code: string }>('POST', '/council/invites', { label, maxUses, days, email })),
  revokeInvite: (id: Id) => ok(() => api('DELETE', `/council/invites/${id}`)),
  proposals: async () => (await withPeople<{ proposals: Proposal[]; people: PublicProfile[] }>('/council/proposals'))?.proposals,
  decideProposal: (id: Id, approve: boolean, o: Pick<NewRoom, 'topicId' | 'templateId'>, answer: string) => ok(() => api('POST', `/council/proposals/${id}`, { approve, ...o, answer })),
  status: () => attempt(() => api<ServerStatus>('GET', '/council/status')),
};
