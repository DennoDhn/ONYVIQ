import { create } from 'zustand';
import type { CommunityEvent, Conversation, GameMatch, Id, PermissionGrant, PublicProfile, Room, Sanction, SavedMessage, TitleId, UserPreferences } from '../../domain/types';
import type { WaitingInfo } from '../../domain/launch';
import type { AreaView } from '../../domain/areas';
import type { Features } from '../../state/core';

/** Account details that only the live build knows. */
export interface Account {
  id: Id;
  email: string;
  emailVerified: boolean;
  createdAt: number;
  sessionId: Id;
  grants: PermissionGrant[];
  roleChecked: boolean;
  mfaNeeded: boolean;
  mfa: boolean;
  suspended: boolean;
  restricted: boolean;
  timeoutUntil: number | null;
  deletionAt: number | null;
  sanctions: (Sanction & { seen?: boolean })[];
  prefs: UserPreferences;
  /** Not greeted yet: the first steps are shown once. */
  welcome: boolean;
  /** The terms changed since this person agreed. */
  termsDue: boolean;
  /** Mail to this address came back or was refused. */
  mailProblem?: boolean;
}

export interface ServerFeatures extends Features {
  env: string;
  version?: string;
}

export interface Bootstrap {
  me: Account;
  profile: PublicProfile & { titles: TitleId[] };
  serverTime: number;
  locked: boolean;
  /** Why the community is closed for this account, although nothing is wrong with it. */
  gate?: 'waiting' | 'maintenance';
  waiting?: WaitingInfo;
  rooms?: Room[];
  areas?: AreaView[];
  bannedRooms?: Id[];
  favorites?: Id[];
  saved?: SavedMessage[];
  blocked?: Id[];
  muted?: Id[];
  conversations?: Conversation[];
  events?: CommunityEvent[];
  reminders?: Id[];
  notices?: number;
  people?: PublicProfile[];
  features?: ServerFeatures;
}

interface LiveState {
  account: Account | null;
  env: string;
  gate: Bootstrap['gate'] | null;
  waiting: WaitingInfo | null;
  serverVersion: string | null;
  /** Current game per private conversation (module `games`). */
  games: Record<Id, GameMatch>;
  /** Protected areas that are open, with the own standing in each. */
  areas: AreaView[];
}

export const useAccount = create<LiveState>(() => ({ account: null, env: '', gate: null, waiting: null, serverVersion: null, games: {}, areas: [] }));
