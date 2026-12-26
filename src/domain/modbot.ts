import type { ArticleChange } from './knowledge';
import type { Id } from './types';

/** What the assistant loads once. */
export interface ModbotInfo {
  active: boolean;
  /** Commands the team switched off, everywhere or in one room. */
  off: string[];
  rooms: Record<Id, { active: boolean; off: string[] }>;
  articles: ArticleChange[];
}

/** An own report and how far it is. What was decided about somebody else is not told. */
export interface OwnReport {
  number: number;
  category: string;
  what: string;
  state: 'received' | 'review' | 'done';
  at: number;
  doneAt?: number;
}
export const REPORT_STATE: Record<OwnReport['state'], string> = { received: 'Eingegangen', review: 'Wird geprüft', done: 'Abgeschlossen' };
export const REPORT_OBJECT: Record<string, string> = { message: 'Nachricht', person: 'Person', event: 'Veranstaltung', listing: 'Eintrag im Markt', traffic: 'Verkehrsmeldung' };
