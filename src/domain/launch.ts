/** The way from the closed alpha to the open community. Shared by server, start page and Council. */

export type LaunchMode = 'alpha' | 'prelaunch' | 'open';
export const LAUNCH_MODES: Record<LaunchMode, { label: string; text: string }> = {
  alpha: { label: 'Geschlossene Alpha', text: 'Startseite wie bisher. Zugang nur mit Einladung.' },
  prelaunch: { label: 'Pre-Release', text: 'Die öffentliche Vorstellungsseite ist sichtbar. Der Community-Bereich bleibt geschlossen.' },
  open: { label: 'Community geöffnet', text: 'Wer sich vorregistriert und die E-Mail-Adresse bestätigt hat, kommt hinein.' },
};

/** What the presentation shows. `later`: visible, but named as coming. */
export type LaunchFeatureId = 'global' | 'rooms' | 'private' | 'dashboard' | 'identity' | 'events' | 'modbot' | 'regional' | 'app' | 'traffic' | 'market' | 'games';
export const LAUNCH_FEATURES: Record<LaunchFeatureId, { name: string; text: string }> = {
  global: { name: 'Global Chat', text: 'Ein Raum für alle. Reinkommen, mitlesen, mitreden.' },
  rooms: { name: 'Themenwelten', text: 'Von Technik bis Familie. Jeder Raum hat eigene Regeln und Menschen, die sich darum kümmern.' },
  private: { name: 'Private Nachrichten', text: 'Gespräche zu zweit beginnen erst, wenn beide zustimmen.' },
  dashboard: { name: 'Mein ONYVIQ', text: 'Deine Startseite, so angeordnet, wie du sie brauchst.' },
  identity: { name: 'Ränge, Titel und Rahmen', text: 'Anerkennung für das, was du beiträgst. Nicht für die Zahl deiner Nachrichten.' },
  events: { name: 'Veranstaltungen', text: 'Termine aus der Community, mit Zusage und Erinnerung.' },
  modbot: { name: 'ModBOT', text: 'Hilfe direkt im Chat, nur für dich sichtbar. Über Maßnahmen entscheiden Menschen.' },
  regional: { name: 'Deine Region', text: 'Räume und Termine aus deiner Gegend, wenn du sie angibst. Ohne Ortung.' },
  app: { name: 'Als App', text: 'Auf iPhone, Android und Computer installierbar, ohne App-Store.' },
  traffic: { name: 'Verkehr', text: 'Hinweise von Mitgliedern für ihre Gegend.' },
  market: { name: 'Marktplatz', text: 'Private Angebote und Gesuche, einzeln geprüft.' },
  games: { name: 'Minispiele', text: 'Eine kurze Runde im privaten Gespräch.' },
};
export const LAUNCH_FEATURE_IDS = Object.keys(LAUNCH_FEATURES) as LaunchFeatureId[];

export const FOUNDING_REWARDS = [
  { id: 'title', name: 'Titel „Gründungsmitglied“', text: 'Unter deinem Namen im Profil.' },
  { id: 'seal', name: 'Gründungssiegel', text: 'Ein eigenes Abzeichen.' },
  { id: 'frame', name: 'Profilrahmen „Gründung“', text: 'Um dein Bild, im ganzen Chat sichtbar.' },
  { id: 'tint', name: 'Namensfarbe „Morgenlicht“', text: 'Ein Farbton, den es sonst nicht gibt.' },
] as const;

/** `2026-12-28` or `2026-12-28T18:00`, always German time. Empty: not set. */
export type LocalTime = string;
export const LOCAL_TIME = /^$|^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(T([01]\d|2[0-3]):[0-5]\d)?$/;
export function instant(t: LocalTime): number | null {
  if (!t) return null;
  const utc = Date.parse(`${t.length === 10 ? `${t}T00:00` : t}:00Z`);
  if (Number.isNaN(utc)) return null;
  // What a clock in Berlin shows at that moment, taken as if it were UTC, gives the distance. Twice, for the days when it changes.
  const wall = (x: number) => Date.parse(`${new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'medium' }).format(x).replace(' ', 'T')}Z`);
  const first = utc - (wall(utc) - utc);
  return utc - (wall(first) - first);
}
/** „Montag, 28. Dezember 2026“, with the time if there is one. */
export function localLabel(t: LocalTime): string {
  const at = instant(t);
  if (at === null) return '';
  const day = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(at);
  return t.length > 10 ? `${day}, ${t.slice(11)} Uhr` : day;
}

/** What everybody may know, part of the public configuration. */
export interface LaunchView {
  mode: LaunchMode;
  /** Text of the maintenance page. Null: no maintenance. */
  maintenance: string | null;
  registration: 'open' | 'closed' | 'full' | 'tomorrow';
  startsAt: LocalTime;
  countdown: boolean;
  /** The campaign runs: whoever registers now belongs to the founding members. */
  founding: boolean;
  later: LaunchFeatureId[];
}

export interface LaunchSettings {
  mode: LaunchMode;
  registration: boolean;
  maintenance: boolean;
  maintenanceText: string;
  startsAt: LocalTime;
  countdown: boolean;
  campaignFrom: LocalTime;
  campaignTo: LocalTime;
  /** Rewards are given from this time on, but never before the community is open. */
  rewardsAt: LocalTime;
  /** 0: no limit. */
  limitTotal: number;
  /** 0: as many as the mail plan can carry. */
  limitDay: number;
  later: LaunchFeatureId[];
}
export const LAUNCH_DEFAULTS: LaunchSettings = { mode: 'alpha', registration: false, maintenance: false, maintenanceText: '', startsAt: '2026-12-28', countdown: true, campaignFrom: '', campaignTo: '', rewardsAt: '', limitTotal: 500, limitDay: 0, later: [] };

/** `registration`: needed before anybody can register in public. `release`: needed on top before the community opens. `advice`: open points. */
export type CheckLevel = 'registration' | 'release' | 'advice';
export interface LaunchCheck {
  id: string;
  level: CheckLevel;
  label: string;
  text: string;
  ok: boolean;
  /** Confirmed by a person, not measured. */
  manual: boolean;
  by?: string;
  at?: number;
  note?: string;
}

export interface LaunchDesk {
  settings: LaunchSettings;
  view: LaunchView;
  openedAt: number | null;
  /** What the limit of today comes from. */
  dayLimit: number;
  mailLimit: number;
  checks: LaunchCheck[];
  manage: boolean;
  figures: LaunchFigures;
}
export interface LaunchFigures {
  /** Guests who opened the start page, last 30 days. Starts of the app, not people. */
  visits: { day: string; n: number }[];
  opened: number;
  registered: number;
  confirmed: number;
  waiting: number;
  released: number;
  founders: number;
  granted: number;
  excluded: number;
  newsletter: number;
  course: { day: string; registered: number; confirmed: number }[];
  regions: { items: { name: string; n: number }[]; rest: number | null };
  interests: { items: { name: string; n: number }[]; rest: number | null };
  withoutRegion: number | null;
  mail: { waiting: number; failed: number };
}

/** What a waiting person sees about the own registration. */
export interface WaitingInfo {
  since: number;
  founding: boolean;
}
