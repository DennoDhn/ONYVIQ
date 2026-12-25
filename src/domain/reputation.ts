import type { Rank, TitleId } from './types';

/**
 * Reputation is cosmetic recognition. It is configured, interpretable and separate from permissions.
 * Inputs are reviewed contributions, not message counts, streaks or presence time.
 */
export const RANK_META: Record<Rank, { label: string; description: string }> = {
  member: { label: 'Member', description: 'Willkommen in der Community.' },
  regular: { label: 'Regular', description: 'Verlässlich, freundlich und regelmäßig im Gespräch.' },
  insider: { label: 'Insider', description: 'Kennt die Community und hilft Neuen beim Ankommen.' },
  ambassador: { label: 'Ambassador', description: 'Prägt Gespräche konstruktiv und respektvoll mit.' },
  elite: { label: 'Elite', description: 'Langfristig herausragende, geprüfte Beiträge.' },
  legacy: { label: 'Legacy', description: 'Seltene Würdigung für prägende Mitglieder.' },
};

export const TITLE_META: Record<TitleId, { label: string; restricted?: boolean }> = {
  'early-member': { label: 'Early Member' },
  pioneer: { label: 'Pioneer' },
  veteran: { label: 'Veteran' },
  'community-hero': { label: 'Community Hero' },
  'lounge-legend': { label: 'Lounge Legend' },
  'night-owl': { label: 'Night Owl' },
  'original-member': { label: 'Original Member' },
  'top-helper': { label: 'Top Helper' },
  founder: { label: 'Founder', restricted: true },
};

export type ReputationSignal = 'helpful-thanks' | 'reviewed-contribution' | 'event-hosted' | 'moderation-upheld' | 'tenure-month';

/** Weights are explicit and reviewable. Thanks from the same person count once per day and are capped. */
export const SIGNAL_WEIGHT: Record<ReputationSignal, number> = {
  'helpful-thanks': 3,
  'reviewed-contribution': 8,
  'event-hosted': 10,
  'moderation-upheld': -20,
  'tenure-month': 2,
};

/** Thanks from one single person never carry anybody to the next rank. */
export const MAX_POINTS_PER_PERSON = 12;
/** Being there counts a little, and only for the first year. It never reaches a rank by itself. */
export const MAX_TENURE_MONTHS = 12;

export const RANK_THRESHOLD: Record<Rank, number> = {
  member: 0,
  regular: 40,
  insider: 120,
  ambassador: 300,
  elite: 700,
  legacy: Number.POSITIVE_INFINITY, // awarded by review only
};

export function rankForScore(score: number): Rank {
  const ordered: Rank[] = ['elite', 'ambassador', 'insider', 'regular', 'member'];
  return ordered.find((r) => score >= RANK_THRESHOLD[r]) ?? 'member';
}

/** The next rank that can be reached with points; the highest one is awarded by people only. */
export function nextRank(rank: Rank): { rank: Rank; at: number } | null {
  const order: Rank[] = ['member', 'regular', 'insider', 'ambassador', 'elite'];
  const next = order[order.indexOf(rank) + 1];
  return next ? { rank: next, at: RANK_THRESHOLD[next] } : null;
}
