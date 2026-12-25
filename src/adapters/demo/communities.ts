import type { Id, Room, RoomKind, RoomNotify } from '../../domain/types';
import { permit, toast, useApp } from '../../state/core';
import { useCommunities } from '../../state/communities';
import { TOPICS } from './topics';

/** Rooms and theme worlds of the demo. Same names as `adapters/api/communities`; nothing leaves this tab. */

const patch = (id: Id, p: Partial<Room>) => useApp.setState((s) => ({ rooms: s.rooms.map((r) => (r.id === id ? { ...r, ...p } : r)) }));

export async function loadCommunities(): Promise<void> {
  if (!useCommunities.getState().loaded) useCommunities.setState({ loaded: true, topics: TOPICS, follows: ['t-freizeit'] });
}

export async function followTopic(id: Id, on: boolean) {
  useCommunities.setState((s) => ({ follows: on ? [...s.follows, id] : s.follows.filter((x) => x !== id) }));
}

export async function setRoomNotify(id: Id, notify: RoomNotify) {
  patch(id, { notify });
}

export async function requestRoom(id: Id, _note: string): Promise<boolean> {
  patch(id, { gate: { read: false, missing: [], request: { status: 'open', at: Date.now() } } });
  toast('Anfrage simuliert (Demo). Es wurde nichts gesendet.');
  return true;
}

export async function applyForRoom(_p: { name: string; description: string; topicId?: Id; kind: RoomKind }): Promise<boolean> {
  const d = permit('room.propose');
  toast(d.allowed ? 'Antrag geprüft (Demo). Es wurde nichts gesendet.' : d.reason, d.allowed ? 'positive' : 'danger');
  return d.allowed;
}

/** Admission is decided on a server. The demo has none, so it shows nobody here. */
export interface RoomMembers {
  members: { userId: Id; joined: boolean; via?: string; until?: number }[];
  clearance: boolean;
}
export const roomMembers = async (_id: Id): Promise<RoomMembers | undefined> => ({ members: [], clearance: false });
export const inviteToRoom = async (_id: Id, _nick: string) => false;
export const removeFromRoom = async (_id: Id, _userId: Id, _reason: string) => false;
