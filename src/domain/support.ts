export type SupportCategory = 'account' | 'technical' | 'rooms' | 'moderation' | 'privacy' | 'security' | 'other';
export type TicketPriority = 'low' | 'normal' | 'high' | 'urgent';
export type TicketStatus = 'open' | 'waiting' | 'closed';

export const SUPPORT_CATEGORIES: { id: SupportCategory; label: string; hint: string }[] = [
  { id: 'account', label: 'Konto und Anmeldung', hint: 'Passwort, E-Mail-Adresse, zweiter Faktor' },
  { id: 'technical', label: 'Technik', hint: 'Etwas funktioniert nicht oder sieht falsch aus' },
  { id: 'rooms', label: 'Räume und Community', hint: 'Fragen zu Räumen, Themen und Veranstaltungen' },
  { id: 'moderation', label: 'Moderation', hint: 'Rückfragen zu einer Entscheidung' },
  { id: 'privacy', label: 'Datenschutz', hint: 'Vertraulich. Auskunft, Berichtigung, Löschung' },
  { id: 'security', label: 'Sicherheit', hint: 'Vertraulich. Sicherheitslücke oder fremder Zugriff' },
  { id: 'other', label: 'Etwas anderes', hint: '' },
];
export const TICKET_STATUS: Record<TicketStatus, string> = { open: 'Offen', waiting: 'Beantwortet', closed: 'Geschlossen' };
export const TICKET_PRIORITY: Record<TicketPriority, string> = { low: 'Niedrig', normal: 'Normal', high: 'Hoch', urgent: 'Dringend' };
export const CONFIDENTIAL_CATEGORIES: SupportCategory[] = ['privacy', 'security'];

export type WishKind = 'world' | 'feature' | 'improvement' | 'bug';
export type WishStatus = 'new' | 'open' | 'planned' | 'progress' | 'done' | 'declined' | 'merged';
export const WISH_KIND: Record<WishKind, string> = { world: 'Themenwelt', feature: 'Funktion', improvement: 'Verbesserung', bug: 'Fehler' };
export const WISH_STATUS: Record<WishStatus, string> = { new: 'In Prüfung', open: 'Offen', planned: 'Geplant', progress: 'In Arbeit', done: 'Umgesetzt', declined: 'Abgelehnt', merged: 'Zusammengeführt' };

/** Rough likeness of two titles: shared word beginnings. Good enough to point out possible duplicates. */
export function similarity(a: string, b: string): number {
  const words = (s: string) => new Set((s.toLowerCase().match(/[a-zäöüß0-9]{3,}/g) ?? []).filter((w) => !['der', 'die', 'das', 'und', 'für', 'ein', 'eine', 'einen', 'mit', 'von', 'bei', 'mehr', 'auch', 'raum', 'wunsch', 'bitte'].includes(w)).map((w) => w.slice(0, 6)));
  const [x, y] = [words(a), words(b)];
  if (!x.size || !y.size) return 0;
  let same = 0;
  for (const w of x) if (y.has(w)) same++;
  return same / Math.min(x.size, y.size) * (same > 1 || Math.min(x.size, y.size) === 1 ? 1 : 0.6);
}
