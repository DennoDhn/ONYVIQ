import type { Id, Millis } from './types';

/**
 * ONYVIQ Signal: regional information, traffic news and local dates. A separate module behind its
 * own switch (`signal`, off by default).
 *
 * Rules, checked by the server and by the database:
 * 1. Two people: whoever wrote an item never publishes it. Every step is written to the audit log.
 * 2. News, notices and traffic need a named source. ONYVIQ does not produce news of its own.
 * 3. Traffic news and dates have an end and disappear afterwards.
 * 4. Corrections and withdrawals stay visible instead of vanishing silently.
 * 5. Which region someone reads is kept on their device only.
 */

export type SignalKind = 'report' | 'notice' | 'traffic' | 'event' | 'community';
export type SignalStatus = 'draft' | 'review' | 'published' | 'corrected' | 'retracted';

export const SIGNAL_KIND: Record<SignalKind, { label: string; needsSource: boolean; needsEnd: boolean; maxHours?: number }> = {
  report: { label: 'Meldung', needsSource: true, needsEnd: false },
  notice: { label: 'Hinweis', needsSource: true, needsEnd: false },
  traffic: { label: 'Verkehr', needsSource: true, needsEnd: true, maxHours: 72 },
  event: { label: 'Termin', needsSource: false, needsEnd: true },
  community: { label: 'Community', needsSource: false, needsEnd: false },
};
export const SIGNAL_KINDS = Object.keys(SIGNAL_KIND) as SignalKind[];

export interface SignalSource {
  /** Named source: authority, organiser, transport company, publisher. */
  name: string;
  url?: string;
}

export interface SignalRegion {
  id: string;
  name: string;
}

export interface SignalInput {
  kind: SignalKind;
  title: string;
  body: string;
  region?: string;
  place?: string;
  sources: SignalSource[];
  startsAt?: Millis;
  expiresAt?: Millis;
}

export interface SignalItem extends SignalInput {
  id: Id;
  status: SignalStatus;
  /** Only the editorial team sees who wrote and who checked. */
  authorId?: Id;
  reviewerId?: Id;
  publishedAt?: Millis;
  updatedAt: Millis;
  correction?: string;
  reviewNote?: string;
}

/** What is missing before an item may be shown. Undefined = complete. */
export function signalProblem(i: SignalInput, now: Millis = Date.now()): string | undefined {
  const k = SIGNAL_KIND[i.kind];
  if (i.title.trim().length < 5) return 'Der Titel ist zu kurz.';
  if (i.body.trim().length < 20) return 'Der Text ist zu kurz.';
  if (k.needsSource && !i.sources.some((s) => s.name.trim())) return `${k.label}: Bitte nenne mindestens eine Quelle.`;
  if (i.sources.some((s) => s.url && !/^https:\/\/[^\s/]+\.[^\s]+$/.test(s.url))) return 'Quellen brauchen eine vollständige https-Adresse.';
  if (k.needsEnd && !i.expiresAt) return `${k.label}: Bitte gib an, bis wann der Eintrag gilt.`;
  if (i.expiresAt && i.expiresAt <= now) return 'Das Ende liegt in der Vergangenheit.';
  if (i.expiresAt && i.startsAt && i.expiresAt <= i.startsAt) return 'Das Ende liegt vor dem Beginn.';
  if (k.maxHours && i.expiresAt! > now + k.maxHours * 3_600_000) return `${k.label} gilt höchstens ${k.maxHours} Stunden. Danach bitte neu prüfen.`;
  return undefined;
}

export const signalLabel = (i: Pick<SignalItem, 'kind' | 'status'>) => (i.status === 'corrected' ? `${SIGNAL_KIND[i.kind].label} · korrigiert` : i.status === 'retracted' ? 'Zurückgezogen' : SIGNAL_KIND[i.kind].label);
