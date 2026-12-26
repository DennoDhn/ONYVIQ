import { RANK_ORDER, type Rank } from './types';

/**
 * ONYVIQ Identity. Six things that never mix:
 *   level      own progress, grows slowly, never falls
 *   rank       recognition by others
 *   title      one line somebody chose for their profile
 *   badge      what somebody did
 *   role       a task in the team, with rights           → permissions.ts
 *   proof      a checked fact such as being of age       → trust
 * Nothing in this file is ever read by a permission, a proof or the access to a room.
 */

/* ----------------------------------------------------------------- level */

export const MAX_LEVEL = 30;
/** Points that belong to a level. Every level takes 20 more than the one before. */
export const levelAt = (level: number) => 10 * level * (level - 1);
export function levelFor(points: number): number {
  let l = 1;
  while (l < MAX_LEVEL && points >= levelAt(l + 1)) l++;
  return l;
}

export interface Progress {
  /** Days with at least one contribution, at most 20 of a month. How many contributions does not matter. */
  days: number;
  months: number;
  /** Different people who said thanks. */
  people: number;
  reviewed: number;
  hosted: number;
  attended: number;
  ideas: number;
}
export const MAX_DAYS_PER_MONTH = 20;
/** Points towards the level, and how many of each count at most. Shown to everybody as they are. */
export const LEVEL_POINTS: { key: keyof Progress; label: string; each: number; max: number; how: string }[] = [
  { key: 'days', label: 'Tage mit Beteiligung', each: 4, max: 1200, how: 'Ein Beitrag am Tag genügt, mehr bringen nichts. Höchstens 20 Tage im Monat zählen.' },
  { key: 'months', label: 'Monate dabei', each: 10, max: 60, how: 'Zählt auch, wenn du nur liest.' },
  { key: 'people', label: 'Menschen, die Danke sagten', each: 6, max: 200, how: 'Jede Person zählt einmal, egal wie oft sie reagiert.' },
  { key: 'reviewed', label: 'Vom Team bestätigte Beiträge', each: 20, max: 50, how: 'Zum Beispiel ein umgesetzter Raumvorschlag.' },
  { key: 'ideas', label: 'Angenommene Ideen und Fehlerhinweise', each: 20, max: 50, how: 'Sobald ein Vorschlag geplant oder ein Fehler behoben ist.' },
  { key: 'hosted', label: 'Ausgerichtete Veranstaltungen', each: 20, max: 50, how: 'Nach der Veranstaltung.' },
  { key: 'attended', label: 'Besuchte Veranstaltungen', each: 6, max: 60, how: 'Wenn du zugesagt hattest und die Veranstaltung stattfand. Höchstens vier im Monat.' },
];
export const levelPoints = (p: Progress) => LEVEL_POINTS.reduce((s, x) => s + Math.min(p[x.key], x.max) * x.each, 0);

/* -------------------------------------------------------------- cosmetics */

export type CosmeticSlot = 'frame' | 'tint' | 'sheet';
export const SLOTS: Record<CosmeticSlot, { label: string; text: string }> = {
  frame: { label: 'Profilrahmen', text: 'Um dein Bild, überall sichtbar' },
  tint: { label: 'Namensfarbe', text: 'Dein Name im Chat' },
  sheet: { label: 'Profilhintergrund', text: 'Auf deiner Profilkarte und in Mein ONYVIQ' },
};
export interface Cosmetic {
  id: string;
  slot: CosmeticSlot;
  name: string;
  /** Either is enough. Neither: open to everybody. */
  level?: number;
  rank?: Rank;
  /** Belongs to an award and to nothing else. Hidden from everybody who cannot have it. */
  award?: string;
}
export const COSMETICS: Cosmetic[] = [
  { id: 'linie', slot: 'frame', name: 'Linie' },
  { id: 'horizont', slot: 'frame', name: 'Horizont', level: 4 },
  { id: 'facette', slot: 'frame', name: 'Facette', level: 8 },
  { id: 'gezeiten', slot: 'frame', name: 'Gezeiten', level: 12, rank: 'insider' },
  { id: 'leuchtfeuer', slot: 'frame', name: 'Leuchtfeuer', rank: 'ambassador' },
  { id: 'polar', slot: 'frame', name: 'Polarstern', rank: 'elite' },
  { id: 'legende', slot: 'frame', name: 'Legende', rank: 'legacy' },
  { id: 'gruendung', slot: 'frame', name: 'Gründung', award: 'founding-member' },
  { id: 'sand', slot: 'tint', name: 'Sand' },
  { id: 'moos', slot: 'tint', name: 'Moos', level: 3 },
  { id: 'see', slot: 'tint', name: 'See', level: 5 },
  { id: 'heide', slot: 'tint', name: 'Heide', level: 7, rank: 'regular' },
  { id: 'glut', slot: 'tint', name: 'Glut', level: 10 },
  { id: 'morgenlicht', slot: 'tint', name: 'Morgenlicht', award: 'founding-member' },
  { id: 'duene', slot: 'sheet', name: 'Düne' },
  { id: 'hafen', slot: 'sheet', name: 'Hafen', level: 3 },
  { id: 'watt', slot: 'sheet', name: 'Watt', level: 6 },
  { id: 'nacht', slot: 'sheet', name: 'Nacht', level: 9, rank: 'insider' },
  { id: 'polarlicht', slot: 'sheet', name: 'Polarlicht', level: 14, rank: 'ambassador' },
];
const reached = (rank: Rank, wanted: Rank) => RANK_ORDER.indexOf(rank) >= RANK_ORDER.indexOf(wanted);
export const unlocked = (x: Cosmetic, me: { level: number; rank: Rank; awards?: { id: string }[] }) =>
  x.award ? !!me.awards?.some((a) => a.id === x.award) : (!x.level && !x.rank) || (!!x.level && me.level >= x.level) || (!!x.rank && reached(me.rank, x.rank));

export const MAX_BADGES = 3;
/** What somebody chose to show. Everything is optional, and nothing is shown without a choice except the rank. */
export interface Look {
  frame?: string;
  tint?: string;
  sheet?: string;
  title?: string;
  badges?: string[];
  showLevel?: boolean;
  hideRank?: boolean;
}

/** Keeps what is known and unlocked. `awards`: ids this person has. */
export function cleanLook(raw: unknown, me: { level: number; rank: Rank; awards: { id: string; kind: 'title' | 'badge' }[]; off?: string[] }): Look {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: Look = {};
  for (const slot of Object.keys(SLOTS) as CosmeticSlot[]) {
    const x = COSMETICS.find((c) => c.slot === slot && c.id === r[slot]);
    if (x && unlocked(x, me) && !me.off?.includes(x.id)) out[slot] = x.id;
  }
  if (me.awards.some((a) => a.kind === 'title' && a.id === r.title)) out.title = r.title as string;
  const badges = Array.isArray(r.badges) ? [...new Set(r.badges)].filter((b): b is string => me.awards.some((a) => a.kind === 'badge' && a.id === b)).slice(0, MAX_BADGES) : [];
  if (badges.length) out.badges = badges;
  if (r.showLevel === true) out.showLevel = true;
  if (r.hideRank === true) out.hideRank = true;
  return out;
}

/* ----------------------------------------------------------------- awards */

export type AwardRule = 'months' | 'thankers' | 'ideas' | 'bugs' | 'hosted' | 'attended' | 'first';
export const AWARD_RULES: Record<AwardRule, string> = {
  months: 'Monate Mitgliedschaft',
  thankers: 'verschiedene Menschen, die Danke sagten',
  ideas: 'angenommene Ideen',
  bugs: 'behobene Fehler',
  hosted: 'ausgerichtete Veranstaltungen',
  attended: 'besuchte Veranstaltungen',
  first: 'erste Konten',
};
export const AWARD_GLYPHS = ['dawn', 'anchor', 'compass', 'rings', 'hand', 'star', 'arch', 'moon', 'gem', 'aurora', 'founding', 'idea', 'bug', 'flag', 'door', 'pin'] as const;
export interface Award {
  id: string;
  kind: 'title' | 'badge';
  name: string;
  description: string;
  criteria: string;
  glyph: string;
  rule?: AwardRule;
  threshold?: number;
  active: boolean;
}
