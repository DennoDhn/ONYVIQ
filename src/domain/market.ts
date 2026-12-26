import { similarity } from './support';

export type ListingKind = 'offer' | 'request' | 'ad';
export const LISTING_KIND: Record<ListingKind, string> = { offer: 'Angebot', request: 'Gesuch', ad: 'Anzeige' };
export const MARKET_CATEGORIES: Record<string, string> = {
  haushalt: 'Haushalt und Garten',
  technik: 'Technik',
  kleidung: 'Kleidung',
  kinder: 'Kinder und Familie',
  freizeit: 'Freizeit und Sport',
  buecher: 'Bücher, Musik, Filme',
  fahrzeuge: 'Fahrräder und Zubehör',
  hilfe: 'Nachbarschaftshilfe',
  kurse: 'Kurse und Unterricht',
  verschenken: 'Zu verschenken',
  sonstiges: 'Sonstiges',
};
/** Paid content has its own categories and is never mixed into those above. */
export const AD_CATEGORIES: Record<string, string> = {
  gastronomie: 'Gastronomie',
  handel: 'Handel',
  handwerk: 'Handwerk',
  dienste: 'Dienstleistung',
  kultur: 'Kultur und Bildung',
  verein: 'Verein und Ehrenamt',
};
export type ListingStatus = 'review' | 'active' | 'paused' | 'ended' | 'rejected';
export const LISTING_STATUS: Record<ListingStatus, string> = { review: 'In Prüfung', active: 'Veröffentlicht', paused: 'Pausiert', ended: 'Beendet', rejected: 'Abgelehnt' };
export const LISTING_DAYS = [7, 14, 30, 60] as const;
/** Listings of one person at the same time: enough for a household, too little for a shop. */
export const MAX_LISTINGS = 10;

export interface Listing {
  id: string;
  kind: ListingKind;
  category: string;
  title: string;
  body: string;
  price: string;
  region?: string;
  city: string;
  provider: string;
  link: string;
  status: ListingStatus;
  reason: string;
  authorId?: string;
  startsAt?: number;
  expiresAt?: number;
  own: boolean;
}

/** What nobody may offer here. A hit does not refuse the listing, it lets a person look at it first. */
const LOOK_AT = /\b(waffe\w*|munition|pistole|messer|drog\w+|cannabis|kokain|ecstasy|medikament\w*|rezeptfrei|tabletten|potenzmittel|falschgeld|ausweis\w*|führerschein kaufen|erotik\w*|escort|sex\w*|krypto\w*|bitcoin|schnell(?:es)? geld|kredit ohne|tiere? abzugeben|welpen?|whatsapp|telegram|vorkasse|western union)\b/i;
export const needsLook = (text: string) => LOOK_AT.test(text) || /(?:\+|00)\d{2}[\d /()-]{7,}|\b0\d{2,5}[ /-]?\d{5,}\b|\bDE\d{2}(?: ?\d{4}){4}/.test(text);
export const sameListing = (a: string, b: string) => similarity(a, b) >= 0.85;
