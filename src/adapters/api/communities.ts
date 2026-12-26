import type { Id, PublicProfile, Room, RoomKind, RoomNotify, Topic } from '../../domain/types';
import { toast, upsertProfiles, useApp } from '../../state/core';
import { useCommunities } from '../../state/communities';
import { attempt, findPerson } from './actions';
import { api } from './client';
import { refresh } from './live';

/** Rooms and theme worlds. Loaded with the rooms screen. Same names as `adapters/demo/communities`. */

const ok = async (fn: () => Promise<unknown>) => (await attempt(async () => (await fn(), true))) === true;
const room = (id: Id) => `/rooms/${encodeURIComponent(id)}`;
const patch = (id: Id, p: Partial<Room>) => useApp.setState((s) => ({ rooms: s.rooms.map((r) => (r.id === id ? { ...r, ...p } : r)) }));

export async function loadCommunities(): Promise<void> {
  if (!useApp.getState().features.communities) return useCommunities.setState({ loaded: true, topics: [], follows: [] });
  void api<{ id: Id; level: 1 | 2 | 3 }[]>('GET', '/rooms/activity').then((l) => useCommunities.setState({ activity: Object.fromEntries(l.map((x) => [x.id, x.level])) }), () => {});
  const r = await attempt(() => api<{ topics: Topic[]; follows: Id[]; near: Id[] }>('GET', '/communities'));
  if (r) useCommunities.setState({ ...r, loaded: true });
}
window.addEventListener('onyviq:structure', () => useCommunities.getState().loaded && void loadCommunities());

export async function followTopic(id: Id, on: boolean) {
  if (!(await ok(() => api('PUT', `/topics/${id}/follow`, { on })))) return;
  useCommunities.setState((s) => ({ follows: on ? [...s.follows, id] : s.follows.filter((x) => x !== id) }));
}

export async function setRoomNotify(id: Id, notify: RoomNotify) {
  if (await ok(() => api('PUT', `${room(id)}/notify`, { notify }))) patch(id, { notify });
}

export async function requestRoom(id: Id, note: string): Promise<boolean> {
  const done = await ok(() => api('POST', `${room(id)}/request`, { note: note.trim() }));
  if (done) await refresh();
  return done;
}

export async function applyForRoom(p: { name: string; description: string; topicId?: Id; kind: RoomKind }): Promise<boolean> {
  const done = await ok(() => api('POST', '/proposals', { ...p, name: p.name.trim(), description: p.description.trim() }));
  if (done) toast('Dein Antrag ist beim Team. Du bekommst eine Mitteilung, sobald entschieden ist.', 'positive');
  return done;
}

export interface RoomMembers {
  members: { userId: Id; joined: boolean; via?: string; until?: number }[];
  clearance: boolean;
}
export async function roomMembers(id: Id): Promise<RoomMembers | undefined> {
  const r = await attempt(() => api<RoomMembers & { people: PublicProfile[] }>('GET', `${room(id)}/members`));
  if (r) upsertProfiles(r.people.filter((p) => p.id !== useApp.getState().me?.id));
  return r;
}
export async function inviteToRoom(id: Id, nick: string): Promise<boolean> {
  const userId = await findPerson(nick.trim());
  if (!userId) return (toast(`${nick.trim()} wurde nicht gefunden.`), false);
  const done = await ok(() => api('POST', `${room(id)}/invite`, { userId }));
  if (done) toast('Eingeladen. Die Person bekommt eine Mitteilung.', 'positive');
  return done;
}
export const removeFromRoom = (id: Id, userId: Id, reason: string) => ok(() => api('POST', `${room(id)}/members/${userId}/remove`, { reason }));
