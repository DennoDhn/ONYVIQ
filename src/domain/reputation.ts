import type { Rank, TitleId } from './types';

/**
 * Reputation is cosmetic recognition. It is configured, interpretable and separate from permissions.
 * Inputs are reviewed contributions, not message counts, streaks or presence time.
 */
export const RANK_META: Record<Rank, { label: string; description: string }> = {
  member: { label: 'Neu an Bord', description: 'Willkommen in der Community.' },
  regular: { label: 'Wegbegleiter', description: 'Verlässlich, freundlich und gern gelesen.' },
  insider: { label: 'Lotse', description: 'Kennt die Community und hilft Neuen beim Ankommen.' },
  ambassador: { label: 'Leuchtfeuer', description: 'Prägt Gespräche konstruktiv und respektvoll mit.' },
  elite: { label: 'Polarstern', description: 'Von vielen über lange Zeit geschätzt.' },
  legacy: { label: 'Legende', description: 'Seltene Würdigung für prägende Mitglieder, vom Team vergeben.' },
};

export const TITLE_META: Record<TitleId, { label: string; restricted?: boolean }> = {
  'early-member': { label: 'Von Beginn an' },
  pioneer: { label: 'Community-Pionier' },
  veteran: { label: 'Langjähriges Mitglied' },
  'community-hero': { label: 'Community-Vorbild' },
  'lounge-legend': { label: 'Raumlegende' },
  'night-owl': { label: 'Nachteule' },
  'original-member': { label: 'Gründungsmitglied' },
  'top-helper': { label: 'Helfende Hand' },
  founder: { label: 'Gründung', restricted: true },
};

export type ReputationSignal = 'helpful-thanks' | 'reviewed-contribution' | 'event-hosted' | 'idea-accepted' | 'moderation-upheld' | 'tenure-month';

/** Weights are explicit and reviewable. Thanks from the same person count once per day and are capped. */
export const SIGNAL_WEIGHT: Record<ReputationSignal, number> = {
  'helpful-thanks': 3,
  'reviewed-contribution': 8,
  'event-hosted': 10,
  'idea-accepted': 8,
  'moderation-upheld': -20,
  'tenure-month': 2,
};

/** Thanks from one single person never carry anybody to the next rank. */
export const MAX_POINTS_PER_PERSON = 12;
/** Two people who thank each other count as one friendly word each, not as a ladder. */
export const MAX_POINTS_MUTUAL = 3;
/** Somebody's thanks count once they have taken part on that many days themselves. */
export const MIN_DAYS_TO_THANK = 2;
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

/** A rank also needs recognition by this many different people. Many points from few friends are not enough. */
export const RANK_PEOPLE: Record<Rank, number> = { member: 0, regular: 3, insider: 8, ambassador: 20, elite: 40, legacy: 0 };

/** Next state of a rank. Points alone keep a rank that somebody already has; to rise, enough people are needed as well. */
export function settleRank(current: Rank, score: number, people: number): Rank {
  if (current === 'legacy') return current;
  const order: Rank[] = ['member', 'regular', 'insider', 'ambassador', 'elite'];
  const byScore = rankForScore(score);
  if (order.indexOf(byScore) <= order.indexOf(current)) return byScore;
  const rise = [...order].reverse().find((r) => score >= RANK_THRESHOLD[r] && people >= RANK_PEOPLE[r]) ?? 'member';
  return order.indexOf(rise) > order.indexOf(current) ? rise : current;
}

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
