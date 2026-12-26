import type { Id } from './types';

/** A quiet time: a layer above the own settings that ends by itself. It changes nothing for anybody else. */
export interface Quiet {
  until: number;
  /** No push and no sound. Security notices still arrive. */
  pause: boolean;
  /** Reactions are not shown. */
  noReactions: boolean;
  /** Notes such as "Mira hat den Raum betreten" are not shown. */
  noSystem: boolean;
  /** Hidden for this time only. */
  people: Id[];
}
export const QUIET_HOURS = [1, 3, 8, 24, 72] as const;
export const quietNow = (q: Quiet | null | undefined, now = Date.now()): Quiet | null => (q && q.until > now ? q : null);
