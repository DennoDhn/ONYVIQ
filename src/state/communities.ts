import { create } from 'zustand';
import type { Id, Topic } from '../domain/types';

/** Theme worlds. Loaded when somebody opens the rooms, not at the start of the app. */
interface Communities {
  loaded: boolean;
  topics: Topic[];
  follows: Id[];
}
const EMPTY: Communities = { loaded: false, topics: [], follows: [] };
export const useCommunities = create<Communities>(() => EMPTY);
window.addEventListener('onyviq:forget', () => useCommunities.setState(EMPTY));
