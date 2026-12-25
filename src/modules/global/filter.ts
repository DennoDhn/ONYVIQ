import type { Id, Interest } from '../../domain/types';

export interface ChatFilter {
  interests: Interest[];
  personal: boolean;
  people: Id[];
}

export const EMPTY_FILTER: ChatFilter = { interests: [], personal: false, people: [] };

export const filterCount = (f: ChatFilter) => f.interests.length + (f.personal ? 1 : 0) + f.people.length;
