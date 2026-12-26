import type { Id } from './types';

export type EventAudience = 'public' | 'community' | 'room' | 'commercial';
/** Who stands behind an event. Always shown, so that nobody takes an advertisement for a meeting of friends. */
export const EVENT_AUDIENCE: Record<EventAudience, { label: string; text: string }> = {
  community: { label: 'Community', text: 'Treffen von Mitgliedern für Mitglieder' },
  room: { label: 'Im Raum', text: 'Findet in einem Raum von ONYVIQ statt' },
  public: { label: 'Öffentlich', text: 'Öffentlicher Termin, von Mitgliedern empfohlen' },
  commercial: { label: 'Kommerziell', text: 'Von einem gewerblichen Anbieter' },
};
export const EVENT_CATEGORIES: Record<string, string> = {
  treffen: 'Treffen',
  gespraech: 'Gesprächsrunde',
  spiele: 'Spiele',
  kultur: 'Kultur und Musik',
  sport: 'Sport und Bewegung',
  familie: 'Familie',
  markt: 'Markt und Fest',
  bildung: 'Bildung',
  sonstiges: 'Sonstiges',
};
export interface EventView {
  id: Id;
  title: string;
  description: string;
  roomId?: Id;
  hostNick: string;
  startsAt: number;
  endsAt?: number;
  audience: EventAudience;
  category: string;
  region?: string;
  place: string;
  link: string;
  provider: string;
  status: 'submitted' | 'approved' | 'cancelled';
  /** Last message about a change or the reason of a cancellation. */
  note: string;
  changedAt?: number;
  going: number;
  mine?: 'going' | 'saved';
  reminder: boolean;
  own: boolean;
}
