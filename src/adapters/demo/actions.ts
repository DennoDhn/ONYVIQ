import type { ModbotInfo, OwnReport } from '../../domain/modbot';
import type { Quiet } from '../../domain/quiet';
import type { ReportTarget } from '../../state/ui';
import type { AuditEvent, CaseStatus, Conversation, Id, Interest, Message, ModerationActionKind, ModerationCase, PublicProfile, ReactionKind, ReportCategory, UserPreferences } from '../../domain/types';
import { mayDecideCase, rolesOf, type Permission } from '../../domain/permissions';
import { excerpt, nickKey, normalizeInput, validateNick } from '../../domain/text';
import { nextCase, nextRequest } from '../../domain/stateMachines';
import { validateRegistration, type RegistrationErrors, type RegistrationInput } from '../../domain/registration';
import { uid } from '../../domain/random';
import {
  ACTION_LABEL,
  appendMessages,
  checkOutgoing,
  dmChannel,
  dropMessage,
  emptyChannel,
  noteSent,
  permit,
  resolveMentions,
  roomById,
  signedOutState,
  toast,
  updateMessage,
  upsertProfiles,
  useApp,
  type MePatch,
  type SendOptions,
} from '../../state/core';
import { PERSONAS } from './seed';
import { clearState } from './storage';
import { allPersonas, currentPersona, demoPrefs, demoRooms, emptyOwn, initialDemo, meProfile, publicMe, stashOwn, useDemo, withoutPersisting, type DemoState } from './state';

const set = useApp.setState;
const get = useApp.getState;

/** The engine registers itself here, keeping the actions free of timers. */
export const engineHooks = {
  onOwnMessage: (_channelId: Id, _message: Message) => {},
  onPersonaStart: () => {},
  onStop: () => {},
  onRequestSent: (_conversationId: Id) => {},
  onRequestAccepted: (_conversationId: Id) => {},
  onImagesAllowed: (_conversationId: Id) => {},
  onImageConsentAsked: (_conversationId: Id) => {},
};

/* ------------------------------------------------------------------ session */

/** Derives the shared "me" from the chosen persona. */
export function syncMe() {
  const p = currentPersona();
  const profile = meProfile();
  // What the demo can show is known before a persona is chosen: the first page names it.
  const features = { ...get().features, privateImages: true, communities: true, modbot: true };
  if (!p || !profile) return set({ features, phase: 'guest', me: null, actor: null, roleLabel: '' });
  const { own } = useDemo.getState();
  const fresh = get().phase !== 'in';
  const { convFlags: _flags, ...lists } = own[p.id] ?? emptyOwn();
  set({
    phase: 'in',
    me: { ...profile, titles: p.title ? [p.title, 'early-member', 'pioneer'] : ['early-member'] },
    actor: { id: p.id, roleChecked: p.roleChecked, grants: p.grants },
    roleLabel: p.label,
    features,
    ...(fresh ? lists : {}),
  });
}

export function startPersona(personaId: string) {
  stashOwn();
  const { own } = useDemo.getState();
  set({ ...signedOutState(), phase: 'guest' });
  useDemo.setState({ personaId, convFlags: own[personaId]?.convFlags ?? {}, silenced: {} });
  syncMe();
  engineHooks.onPersonaStart();
}

/**
 * Simulated registration. Validates in memory (18+, required fields) and keeps only the
 * nickname, interests and the time of the self-declaration. Nothing is sent anywhere.
 */
export function registerCustom(input: RegistrationInput, interests: Interest[]): { ok: true } | { ok: false; errors: RegistrationErrors } {
  const errors = validateRegistration(input, PERSONAS.map((p) => p.nick));
  if (Object.keys(errors).length) return { ok: false, errors };
  const { own, overrides } = useDemo.getState();
  const { 'p-custom': _o, ...restOwn } = own;
  const { 'p-custom': _v, ...restOverrides } = overrides;
  useDemo.setState({ custom: { nick: input.nick.trim(), interests, adultConfirmedAt: Date.now() }, own: restOwn, overrides: restOverrides });
  startPersona('p-custom');
  return { ok: true };
}

export async function signOut() {
  engineHooks.onStop();
  stashOwn();
  set({ ...signedOutState(), phase: 'guest' });
  useDemo.setState({ personaId: null, convFlags: {} });
}

/** Removes everything this demo ever stored in the browser, including drafts and recent emojis. */
export function resetDemo() {
  engineHooks.onStop();
  withoutPersisting(() => {
    set({ ...signedOutState(), phase: 'guest', prefs: demoPrefs(), rooms: demoRooms(), toasts: [], link: 'online', linkNote: null });
    useDemo.setState({ personaId: null, custom: null, overrides: {}, own: {}, convFlags: {}, ...initialDemo() } satisfies Partial<DemoState>);
  });
  clearState();
  window.dispatchEvent(new Event('onyviq:forget'));
}

export async function setPrefs(patch: Partial<UserPreferences>) {
  set((s) => ({ prefs: { ...s.prefs, ...patch } }));
  const me = publicMe();
  if (me && 'showPresence' in patch) upsertProfiles([me]);
  // Narrowing contact requests withdraws open incoming requests that are no longer allowed.
  if (patch.allowRequests) {
    for (const c of Object.values(get().conversations)) if (c.state === 'pending' && c.requestedBy !== me?.id && !mayAsk(c.peerId)) patchConversation(c.id, { state: 'ended' });
  }
  // Turning images off also withdraws pending image offers.
  if (patch.receiveImages === false) {
    for (const c of Object.values(get().conversations)) if (c.imageOffer) patchConversation(c.id, { imageOffer: false });
  }
}

/** Whether this person may currently ask for contact, following the viewer's own setting. */
export function mayAsk(peerId: Id): boolean {
  const { allowRequests } = get().prefs;
  if (allowRequests === 'everyone') return true;
  if (allowRequests === 'nobody') return false;
  const mine = meProfile()?.interests ?? [];
  return (get().profiles[peerId]?.interests ?? []).some((i) => mine.includes(i));
}

export async function checkNick(nick: string): Promise<string | null> {
  const issue = validateNick(nick);
  if (issue) return issue;
  const key = nickKey(nick.trim());
  const taken = Object.values(get().profiles).some((p) => p.id !== get().me?.id && nickKey(p.nick) === key);
  return taken ? 'Dieser oder ein sehr ähnlicher Nickname ist in der Demo schon vergeben.' : null;
}

/** Returns a message when the change was refused. */
export async function setMe(patch: MePatch): Promise<string | null> {
  const p = currentPersona();
  if (!p) return 'Nicht angemeldet';
  if (patch.nick !== undefined) {
    const issue = await checkNick(patch.nick);
    if (issue) return issue;
  }
  useDemo.setState((s) => ({ overrides: { ...s.overrides, [p.id]: { ...s.overrides[p.id], ...patch } } }));
  syncMe();
  const me = publicMe();
  if (me) upsertProfiles([me]);
  return null;
}

export async function loadProfile(_id: Id): Promise<void> {}

export async function findPerson(nick: string): Promise<Id | null> {
  return Object.values(get().profiles).find((x) => x.nick.toLowerCase() === nick.toLowerCase())?.id ?? null;
}

/* -------------------------------------------------------------------- audit */

export function audit(entry: Omit<AuditEvent, 'id' | 'at' | 'actorId' | 'actorRoles' | 'simulated'> & { actorId?: Id }) {
  const actor = get().actor;
  const ev: AuditEvent = { id: uid('aud'), at: new Date().toISOString(), actorRoles: actor ? rolesOf(actor) : ['member'], simulated: true, ...entry, actorId: entry.actorId ?? actor?.id ?? 'system' };
  set((st) => ({ audit: [ev, ...st.audit].slice(0, 500) }));
  return ev;
}

export async function loadAudit(_filter?: { more?: boolean; q?: string; outcome?: AuditEvent['outcome'] }): Promise<{ more: boolean; searched: boolean }> {
  return { more: false, searched: false };
}

/* ----------------------------------------------------------------- sending */

/** Returns why nothing was sent, or null. */
export function sendMessage(channelId: Id, rawText: string, opts: SendOptions = {}): string | null {
  const s = get();
  if (!s.me) return 'Nicht angemeldet';
  const text = normalizeInput(rawText);
  const refused = checkOutgoing(channelId, text, opts.image);
  if (refused) return refused.message;
  const ch = s.channels[channelId] ?? emptyChannel();
  const target = opts.replyToId ? ch.byId[opts.replyToId] : undefined;
  const clientId = uid('c');
  const msg: Message = {
    id: `${channelId}:own:${clientId}`,
    clientId,
    channelId,
    kind: 'user',
    authorId: s.me.id,
    text,
    createdAt: Date.now(),
    mentions: resolveMentions(text),
    reactions: {},
    delivery: 'pending',
    replyTo: target && { messageId: target.id, authorId: target.authorId, excerpt: excerpt(target.deleted ? '' : target.text) },
    image: opts.image,
    seq: ch.seq,
  };
  appendMessages(channelId, [msg]);
  noteSent(channelId, text);
  deliver(channelId, msg.id);
  return null;
}

/** Simulated transport. Honest states: pending while offline, failed when the demo forces an error. */
function deliver(channelId: Id, id: Id) {
  const demo = useDemo.getState();
  if (demo.offline) return; // stays pending until reconnect
  if (demo.failNext) {
    useDemo.setState({ failNext: false });
    setTimeout(() => updateMessage(channelId, id, { delivery: 'failed' }), 650);
    return;
  }
  setTimeout(() => {
    if (useDemo.getState().offline) return; // the connection went away in between
    updateMessage(channelId, id, { delivery: 'sent' });
    const m = get().channels[channelId]?.byId[id];
    if (m) engineHooks.onOwnMessage(channelId, m);
  }, 180 + Math.random() * 220);
}

export function retryMessage(channelId: Id, id: Id) {
  const m = get().channels[channelId]?.byId[id];
  if (!m || m.delivery !== 'failed') return;
  updateMessage(channelId, id, { delivery: 'pending' });
  deliver(channelId, id);
}

export const discardMessage = dropMessage;

export function flushPending() {
  for (const [cid, ch] of Object.entries(get().channels)) {
    for (const id of ch.ids.slice(-300)) if (ch.byId[id]?.delivery === 'pending') deliver(cid, id);
  }
}

export async function editMessage(channelId: Id, id: Id, raw: string): Promise<string | null> {
  const m = get().channels[channelId]?.byId[id];
  if (!m) return 'Diese Nachricht gibt es nicht mehr.';
  const d = permit('message.edit.own', { ownerId: m.authorId });
  if (!d.allowed) return d.reason;
  const text = normalizeInput(raw);
  updateMessage(channelId, id, { text, editedAt: Date.now(), mentions: resolveMentions(text) });
  return null;
}

function blank(channelId: Id, id: Id, by: 'author' | 'moderation') {
  updateMessage(channelId, id, { deleted: by, text: '', reactions: {}, image: undefined });
  set((s) => {
    const ch = s.channels[channelId];
    if (!ch) return {};
    const byId = Object.fromEntries(Object.entries(ch.byId).map(([k, m]) => [k, m.replyTo?.messageId === id ? { ...m, replyTo: { ...m.replyTo, excerpt: 'Nachricht gelöscht' } } : m]));
    return { channels: { ...s.channels, [channelId]: { ...ch, byId } }, saved: s.saved.filter((x) => x.messageId !== id) };
  });
}

export async function deleteMessage(channelId: Id, id: Id) {
  const m = get().channels[channelId]?.byId[id];
  if (!m) return;
  const d = permit('message.delete.own', { ownerId: m.authorId });
  if (!d.allowed) return toast(d.reason, 'danger');
  blank(channelId, id, 'author');
}

export async function removeByTeam(channelId: Id, id: Id, reason: string) {
  const scope = { kind: 'room' as const, id: channelId };
  const d = permit('message.remove', { scope });
  audit({ permission: 'message.remove', scope, action: 'message.remove', objectType: 'message', objectId: id, outcome: d.allowed ? 'success' : 'denied', reason: d.allowed ? reason : d.reason });
  if (!d.allowed) return toast(`Nicht erlaubt: ${d.reason}`, 'danger');
  blank(channelId, id, 'moderation');
  toast('Nachricht entfernt', 'positive');
}

export function react(channelId: Id, id: Id, kind: ReactionKind, actorId: Id) {
  updateMessage(channelId, id, (m) => {
    if (m.deleted) return {};
    const list = m.reactions[kind] ?? [];
    return { reactions: { ...m.reactions, [kind]: list.includes(actorId) ? list.filter((x) => x !== actorId) : [...list, actorId] } };
  });
}

export async function toggleReaction(channelId: Id, id: Id, kind: ReactionKind) {
  const me = get().me;
  if (me) react(channelId, id, kind, me.id);
}

export async function toggleSave(channelId: Id, id: Id) {
  const s = get();
  if (s.saved.some((x) => x.messageId === id)) {
    set({ saved: s.saved.filter((x) => x.messageId !== id) });
    return toast('Aus „Gespeichert“ entfernt');
  }
  const m = s.channels[channelId]?.byId[id];
  if (!m) return;
  set({ saved: [{ messageId: id, channelId, authorNick: s.profiles[m.authorId]?.nick ?? 'Unbekannt', text: m.text, savedAt: Date.now() }, ...s.saved] });
  toast('Privat gespeichert', 'positive');
}

/** Searches what is loaded: there is no server in the demo. */
export async function searchMessages(channelId: Id, query: string): Promise<Message[]> {
  const s = get();
  const q = query.toLowerCase();
  const ch = s.channels[channelId];
  if (!ch) return [];
  const out: Message[] = [];
  for (let i = ch.ids.length - 1; i >= 0 && out.length < 60; i--) {
    const m = ch.byId[ch.ids[i]!]!;
    if (m.kind !== 'user' || m.deleted) continue;
    if (m.text.toLowerCase().includes(q) || (s.profiles[m.authorId]?.nick.toLowerCase() ?? '').startsWith(q.replace(/^@/, ''))) out.push(m);
  }
  return out;
}

/** Makes sure a message is loaded, so the list can jump to it. */
export async function reveal(channelId: Id, messageId: Id, _seq?: number): Promise<boolean> {
  return !!get().channels[channelId]?.byId[messageId];
}

/* --------------------------------------------------------- safety controls */

export async function toggleBlock(userId: Id) {
  const s = get();
  const on = s.blocked.includes(userId);
  set({ blocked: on ? s.blocked.filter((x) => x !== userId) : [...s.blocked, userId] });
  for (const c of Object.values(s.conversations)) {
    if (c.peerId !== userId) continue;
    const next = nextRequest(c.state, on ? 'unblock' : 'block');
    if (next) patchConversation(c.id, { state: next });
  }
  const nick = s.profiles[userId]?.nick ?? 'Person';
  toast(on ? `${nick} ist nicht mehr blockiert` : `${nick} ist blockiert. Ihr könnt euch nicht mehr schreiben.`, on ? 'neutral' : 'positive');
}

export async function toggleMute(userId: Id) {
  const s = get();
  const on = s.muted.includes(userId);
  set({ muted: on ? s.muted.filter((x) => x !== userId) : [...s.muted, userId] });
  const nick = s.profiles[userId]?.nick ?? 'Person';
  toast(on ? `${nick} ist wieder sichtbar` : `${nick} ist für dich stummgeschaltet`);
}

export async function searchPeople(q: string): Promise<PublicProfile[]> {
  const w = q.toLowerCase();
  return Object.values(get().profiles).filter((p) => p.id !== get().me?.id && p.id !== 'system' && p.nick.toLowerCase().startsWith(w)).slice(0, 8);
}

/* The demo has the built-in help and protection. Nothing is counted. */
export const loadModbot = async (): Promise<ModbotInfo | null> => ({ active: true, off: [], rooms: {}, articles: [] });
export const countModbot = (_kind: string, _key = '') => {};
export async function myReports(): Promise<OwnReport[]> {
  const { cases, actor } = get();
  return cases.filter((c) => c.reporterId === actor?.id).map((c, i, all) => ({ number: all.length - i, category: c.category, what: c.messageId ? 'message' : 'person', state: c.status === 'resolved' ? 'done' : c.status === 'open' ? 'received' : 'review', at: c.createdAt }));
}
export async function setQuiet(q: (Omit<Quiet, 'until'> & { hours: number }) | null): Promise<boolean> {
  set((s) => (s.me ? { me: { ...s.me, quiet: q && { until: Date.now() + q.hours * 3_600_000, pause: q.pause, noReactions: q.noReactions, noSystem: q.noSystem, people: q.people } } } : {}));
  return true;
}

export async function report(input: ReportTarget & { category: ReportCategory; note?: string }): Promise<number | undefined> {
  const s = get();
  if (!s.actor || !input.subjectId) return undefined;
  const m = input.channelId && input.messageId ? s.channels[input.channelId]?.byId[input.messageId] : undefined;
  const priority = ['sexual', 'minor'].includes(input.category) ? 'critical' : ['harassment', 'fraud', 'unwanted-images', 'privacy'].includes(input.category) ? 'high' : 'normal';
  const c: ModerationCase = {
    id: uid('case'),
    category: input.category,
    priority,
    status: priority === 'critical' ? 'escalated' : 'open',
    reporterId: s.actor.id,
    subjectId: input.subjectId,
    messageId: input.messageId,
    channelId: input.channelId,
    excerpt: m ? excerpt(m.text, 280) : undefined,
    note: input.note?.slice(0, 500) || undefined,
    createdAt: Date.now(),
    conflict: true,
    timeline: [{ at: Date.now(), actorId: s.actor.id, text: 'Meldung eingegangen' }],
  };
  set((st) => ({ cases: [c, ...st.cases] }));
  return get().cases.filter((x) => x.reporterId === c.reporterId).length;
}

/* ------------------------------------------------------------- moderation */

export async function loadCases(_all: boolean): Promise<void> {}

const grantsOf = (id: Id) => allPersonas().find((p) => p.id === id)?.grants ?? [];

function guarded(permission: Permission, c: ModerationCase, action: string, decides: boolean, reason?: string): boolean {
  const scope = { kind: 'case' as const, id: c.id };
  let d = permit(permission, { scope });
  if (d.allowed && decides) d = mayDecideCase(get().actor!, c, grantsOf(c.subjectId));
  audit({ permission, scope, action, objectType: 'case', objectId: c.id, caseId: c.id, outcome: d.allowed ? 'success' : 'denied', reason: d.allowed ? reason : d.reason });
  if (!d.allowed) toast(`Nicht erlaubt: ${d.reason}`, 'danger');
  return d.allowed;
}

function patchCase(id: Id, patch: Partial<ModerationCase>, line: string) {
  set((s) => ({ cases: s.cases.map((c) => (c.id === id ? { ...c, ...patch, timeline: [...c.timeline, { at: Date.now(), actorId: s.actor?.id ?? 'system', text: line }] } : c)) }));
}

export async function caseTransition(id: Id, event: 'assign' | 'start-review' | 'escalate' | 'reopen') {
  const c = get().cases.find((x) => x.id === id);
  if (!c) return;
  const next = nextCase(c.status, event);
  if (!next) return toast('Dieser Statuswechsel ist nicht vorgesehen.', 'danger');
  const perm: Permission = event === 'assign' ? 'report.assign' : event === 'escalate' ? 'report.escalate' : 'report.resolve';
  const label = { assign: 'Fall übernommen', 'start-review': 'Prüfung begonnen', escalate: 'An Senior-Moderation eskaliert', reopen: 'Fall wieder geöffnet' }[event];
  if (guarded(perm, c, `case.${event}`, event !== 'escalate')) patchCase(id, { status: next as CaseStatus, assigneeId: event === 'assign' ? get().me?.id : event === 'escalate' ? undefined : c.assigneeId }, label);
}

export interface Resolution {
  action: ModerationActionKind;
  reason: string;
  hours?: number;
  removeMessage?: boolean;
}

const ACTION_PERMISSION: Record<ModerationActionKind, Permission> = { none: 'report.resolve', warn: 'user.warn', 'remove-message': 'message.remove', timeout: 'user.timeout', 'room-ban': 'user.timeout', restrict: 'user.timeout', suspend: 'user.suspend' };

export async function resolveCase(id: Id, r: Resolution): Promise<boolean> {
  const c = get().cases.find((x) => x.id === id);
  if (!c) return false;
  if (!nextCase(c.status, 'resolve')) {
    toast('Fall kann in diesem Status nicht abgeschlossen werden.', 'danger');
    return false;
  }
  if (!guarded(ACTION_PERMISSION[r.action], c, `case.resolve.${r.action}`, true, r.reason)) return false;
  patchCase(id, { status: 'resolved', action: r.action, reason: r.reason }, `Abgeschlossen: ${ACTION_LABEL[r.action]}`);
  if ((r.action === 'remove-message' || r.removeMessage) && c.channelId && c.messageId) blank(c.channelId, c.messageId, 'moderation');
  // Measures against simulated people take effect in the simulation: they stop writing.
  if (['timeout', 'room-ban', 'restrict', 'suspend'].includes(r.action)) {
    const until = r.action === 'timeout' ? Date.now() + (r.hours ?? 24) * 3600_000 : Infinity;
    useDemo.setState((s) => ({ silenced: { ...s.silenced, [c.subjectId]: { until, rooms: r.action === 'room-ban' && c.channelId ? [c.channelId] : 'all' } } }));
    const p = get().profiles[c.subjectId];
    if (p && r.action === 'suspend') upsertProfiles([{ ...p, presence: 'offline' }]);
  }
  toast(`Fall abgeschlossen · ${ACTION_LABEL[r.action]}`, 'positive');
  return true;
}

export async function setRoomSlowMode(roomId: Id, seconds: number, reason = 'Aktivitätsspitze') {
  const scope = { kind: 'room' as const, id: roomId };
  const d = permit('room.slowmode', { scope });
  const before = roomById(roomId)?.policy.slowModeSeconds ?? 0;
  audit({ permission: 'room.slowmode', scope, action: 'room.slowmode', objectType: 'room', objectId: roomId, outcome: d.allowed ? 'success' : 'denied', reason: d.allowed ? reason : d.reason, diff: d.allowed ? [{ field: 'slowModeSeconds', before: String(before), after: String(seconds) }] : undefined });
  if (!d.allowed) return toast(`Nicht erlaubt: ${d.reason}`, 'danger');
  set((s) => ({ rooms: s.rooms.map((r) => (r.id === roomId ? { ...r, policy: { ...r.policy, slowModeSeconds: seconds } } : r)) }));
  toast(seconds ? `Slow Mode: ${seconds} s` : 'Slow Mode aus', 'positive');
}

/* --------------------------------------------------------------- rooms */

export async function toggleFavoriteRoom(id: Id) {
  const s = get();
  const on = s.favoritesRooms.includes(id);
  set({ favoritesRooms: on ? s.favoritesRooms.filter((x) => x !== id) : [...s.favoritesRooms, id] });
  toast(on ? 'Aus Favoriten entfernt' : 'Zu Favoriten hinzugefügt', on ? 'neutral' : 'positive');
}

export async function setMembership(roomId: Id, on: boolean, _accept = false) {
  set((s) => ({ rooms: s.rooms.map((r) => (r.id === roomId ? { ...r, joined: on } : r)) }));
}

export async function toggleReminder(eventId: Id) {
  const s = get();
  const on = s.reminders.includes(eventId);
  set({ reminders: on ? s.reminders.filter((x) => x !== eventId) : [...s.reminders, eventId] });
  toast(on ? 'Erinnerung entfernt' : 'Erinnerung gesetzt (nur lokal in der Demo)', on ? 'neutral' : 'positive');
}

/* ------------------------------------------------------------ conversations */

export function patchConversation(id: Id, patch: Partial<Conversation>) {
  const c = get().conversations[id];
  if (!c) return;
  const next = { ...c, ...patch };
  set((s) => ({ conversations: { ...s.conversations, [id]: next } }));
  if (['favorite', 'archived', 'muted', 'imagesAllowed'].some((k) => k in patch)) {
    useDemo.setState((d) => ({ convFlags: { ...d.convFlags, [c.peerId]: { favorite: next.favorite, archived: next.archived, muted: next.muted, imagesAllowed: next.imagesAllowed } } }));
  }
}

export async function setConversationFlags(id: Id, flags: { favorite?: boolean; archived?: boolean; muted?: boolean }) {
  patchConversation(id, flags);
}

export async function requestContact(peerId: Id, note?: string): Promise<Id | null> {
  const s = get();
  const peer = s.profiles[peerId];
  if (!s.me || !peer) return null;
  if (s.blocked.includes(peerId)) {
    toast('Du hast diese Person blockiert.', 'danger');
    return null;
  }
  const existing = Object.values(s.conversations).find((c) => c.peerId === peerId);
  if (existing && (existing.state === 'accepted' || existing.state === 'pending')) return existing.id;
  const id = existing?.id ?? uid('conv');
  const now = Date.now();
  const conv: Conversation = {
    id,
    peerId,
    state: 'pending',
    requestedBy: s.me.id,
    requestNote: note?.trim().slice(0, 200) || undefined,
    favorite: false,
    archived: false,
    muted: false,
    imagesAllowed: false,
    peerAllowsImages: false,
    unread: 0,
    peerTyping: false,
    createdAt: existing?.createdAt ?? now,
    lastActivity: now,
  };
  set((st) => ({ conversations: { ...st.conversations, [id]: conv }, channels: { ...st.channels, [dmChannel(id)]: st.channels[dmChannel(id)] ?? emptyChannel() } }));
  toast(`Anfrage an ${peer.nick} gesendet`, 'positive');
  engineHooks.onRequestSent(id);
  return id;
}

export async function respondRequest(id: Id, accept: boolean) {
  const c = get().conversations[id];
  const next = c && nextRequest(c.state, accept ? 'accept' : 'decline');
  if (!next) return;
  patchConversation(id, { state: next, lastActivity: Date.now() });
  if (accept) engineHooks.onRequestAccepted(id);
  toast(accept ? 'Anfrage angenommen' : 'Anfrage abgelehnt', accept ? 'positive' : 'neutral');
}

export async function markConversationRead(id: Id) {
  if (get().conversations[id]?.unread) patchConversation(id, { unread: 0 });
}

/* ------------------------------------------------------------ image consent */

/**
 * Images in private conversations need the recipient's separate consent per person.
 * Received images are always shown covered first. In the demo, all images are fictional
 * files shipped with the app; nothing is uploaded.
 */
export async function setImagesAllowed(id: Id, allow: boolean) {
  const c = get().conversations[id];
  if (!c) return;
  patchConversation(id, { imageOffer: false, imagesAllowed: allow });
  toast(allow ? 'Bilder von dieser Person erlaubt. Sie werden zuerst verdeckt angezeigt.' : 'Diese Person kann dir keine Bilder senden.', allow ? 'positive' : 'neutral');
  if (allow && c.imageOffer) engineHooks.onImagesAllowed(id);
}

export async function askImageConsent(id: Id) {
  const c = get().conversations[id];
  if (!c || c.state !== 'accepted' || c.peerAllowsImages || c.imageConsentAsked) return;
  patchConversation(id, { imageConsentAsked: true });
  toast('Anfrage gesendet: Die Person entscheidet, ob sie Bilder von dir möchte.', 'positive');
  engineHooks.onImageConsentAsked(id);
}

