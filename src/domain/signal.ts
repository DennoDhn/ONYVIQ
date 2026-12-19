import type { Id } from './types';

/**
 * ONYVIQ Signal – preparation only (v0.5). The module stays behind `FLAGS.signal` and has no
 * screen, feed or editor yet. This file fixes the data shape and the rules every later
 * implementation must keep:
 *
 * 1. Fictional (demo) items are always marked as fictional and are never presented as news.
 * 2. Nothing from Signal is indexed while the app is a demo (robots: noindex on the app shell;
 *    a public Signal later needs its own, separate decision and legal review).
 * 3. Publishing needs an editorial role with a separate role check (`article.publish`); the
 *    author never publishes alone, and every state change is written to the audit log.
 */

export type SignalKind = 'report' | 'notice' | 'event' | 'community';
export type SignalStatus = 'draft' | 'review' | 'published' | 'corrected' | 'retracted';

export interface SignalSource {
  /** Named source (outlet, authority, organiser). Required for `report` and `notice`. */
  name: string;
  url?: string;
}

export interface SignalItem {
  id: Id;
  kind: SignalKind;
  title: string;
  summary: string;
  region?: string;
  sources: SignalSource[];
  status: SignalStatus;
  authorId: Id;
  /** Second person who approved publication (four-eyes principle). */
  reviewerId?: Id;
  publishedAt?: number;
  correctedAt?: number;
  correctionNote?: string;
  /** Demo content. Must be shown with a visible "Fiktiv" label and never as real news. */
  fictional: boolean;
}

/** Label that must accompany an item wherever it is shown. */
export function signalLabel(item: SignalItem): string {
  if (item.fictional) return 'Fiktives Beispiel – keine echte Meldung';
  if (item.status === 'corrected') return 'Korrigiert';
  if (item.status === 'retracted') return 'Zurückgezogen';
  return item.kind === 'report' ? 'Meldung' : item.kind === 'notice' ? 'Hinweis' : item.kind === 'event' ? 'Termin' : 'Community';
}

/** Whether an item may appear as current news. Fictional or unreviewed items never may. */
export function presentableAsNews(item: SignalItem): boolean {
  if (item.fictional) return false;
  if (item.status !== 'published' && item.status !== 'corrected') return false;
  if (!item.reviewerId || item.reviewerId === item.authorId) return false;
  if ((item.kind === 'report' || item.kind === 'notice') && item.sources.length === 0) return false;
  return true;
}
