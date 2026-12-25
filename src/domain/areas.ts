import type { Id, Millis, Requirement } from './types';

/** A protected area as one person sees it. */
export interface AreaView {
  id: Id;
  name: string;
  description: string;
  /** How admission works, in the operator's words. */
  admission: string;
  requires: Requirement[];
  missing: Requirement[];
  state: 'none' | 'pending' | 'member' | 'rejected' | 'excluded';
  /** Topic world of the area, for members. */
  topicId?: Id;
  until?: Millis;
  settings?: { alias?: string; useAlias: boolean; noRequests: boolean; confirmed: boolean };
}

export interface HelpOffer {
  id: Id;
  name: string;
  text: string;
  phone: string;
  url: string;
}

export interface AreaAdmin {
  id: Id;
  name: string;
  description: string;
  admission: string;
  requires: Requirement[];
  memberDays: number;
  releaseNote: string;
  open: boolean;
  members: number;
  waiting: number;
  moderators: { userId: Id; role: string; grantId: Id }[];
  /** What is still missing before the area may be opened. */
  checks: { label: string; ok: boolean }[];
}
