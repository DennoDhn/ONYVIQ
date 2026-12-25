import { create } from 'zustand';
import type { Conversation, Id, PermissionGrant, PublicProfile, Room, Sanction, SavedMessage, TitleId, UserPreferences } from '../../domain/types';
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
  rooms?: Room[];
  bannedRooms?: Id[];
  favorites?: Id[];
  saved?: SavedMessage[];
  blocked?: Id[];
  muted?: Id[];
  conversations?: Conversation[];
  openCases?: number | null;
  people?: PublicProfile[];
  features?: ServerFeatures;
}

interface LiveState {
  account: Account | null;
  env: string;
  serverVersion: string | null;
}

export const useAccount = create<LiveState>(() => ({ account: null, env: '', serverVersion: null }));
