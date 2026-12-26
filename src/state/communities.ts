import { create } from 'zustand';
import type { Id, Topic } from '../domain/types';

/** Theme worlds. Loaded when somebody opens the rooms, not at the start of the app. */
interface Communities {
  loaded: boolean;
  topics: Topic[];
  follows: Id[];
  /** Topics of the region, if this person entered one. */
  near: Id[];
  /** How much was written in the last day: 1 a little, 2 some, 3 a lot. Rooms without entry are quiet. */
  activity: Record<Id, 1 | 2 | 3>;
}
const EMPTY: Communities = { loaded: false, topics: [], follows: [], activity: {}, near: [] };
export const useCommunities = create<Communities>(() => EMPTY);
window.addEventListener('onyviq:forget', () => useCommunities.setState(EMPTY));
