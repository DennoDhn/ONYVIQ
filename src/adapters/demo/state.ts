import { create } from 'zustand';
import type { Conversation, Id, Interest, PresenceState, PublicProfile, SavedMessage, TitleId, UserPreferences } from '../../domain/types';
import { INTERESTS } from '../../domain/types';
import { TITLE_META } from '../../domain/reputation';
import { DEFAULT_PREFS, sanitizePrefs } from '../../domain/prefs';
import { validateNick } from '../../domain/text';
import { deviceFx, useApp, type MePatch } from '../../state/core';
import { PERSONAS, ROOMS, personaProfile, type Persona } from './seed';
import { loadState, saveState } from './storage';
import { migratePersisted } from './migrate';

/** State that exists only in the demo: chosen persona, simulation controls and local persistence. */

export type Scenario = 'calm' | 'twenty' | 'fivehundred' | 'fivethousand';
export const SCENARIOS: Record<Scenario, { label: string; presence: number; rate: number; writers: number; slowMode: number }> = {
  calm: { label: 'Ruhig', presence: 9, rate: 0.12, writers: 9, slowMode: 0 },
  twenty: { label: '20 Personen', presence: 20, rate: 0.45, writers: 20, slowMode: 0 },
  fivehundred: { label: '500 Personen', presence: 500, rate: 3, writers: 120, slowMode: 0 },
  fivethousand: { label: '5.000 Personen', presence: 5000, rate: 12, writers: 300, slowMode: 5 },
};

/**
 * A self-registered demo identity. Only the nickname, interests and the time of the 18+
 * self-declaration are kept. Names, e-mail, password and birth date are checked in memory
 * during the simulated registration and then discarded (never stored, never sent).
 */
export interface CustomPersona {
  nick: string;
  interests: Interest[];
  adultConfirmedAt: number;
}

export type ConvFlags = Pick<Conversation, 'favorite' | 'archived' | 'muted' | 'imagesAllowed'>;

/** What one persona keeps for itself. Switching the persona never carries it over. */
export interface Own {
  favoritesRooms: Id[];
  saved: SavedMessage[];
  blocked: Id[];
  muted: Id[];
  reminders: Id[];
  convFlags: Record<Id, ConvFlags>;
}

export interface Persisted {
  personaId: string | null;
  custom: CustomPersona | null;
  overrides: Record<string, MePatch>;
  prefs: UserPreferences;
  own: Record<string, Own>;
}

export interface DemoState {
  personaId: string | null;
  custom: CustomPersona | null;
  overrides: Record<string, MePatch>;
  own: Record<string, Own>;
  convFlags: Record<Id, ConvFlags>;
  /** Simulated people under a measure from the Council: they stop writing, so a decision has a visible effect. */
  silenced: Record<Id, { rooms: Id[] | 'all'; until: number }>;
  running: boolean;
  scenario: Scenario;
  /** Load-test override in messages per second; null = scenario rate. */
  rateOverride: number | null;
  burstUntil: number;
  offline: boolean;
  failNext: boolean;
  metrics: { processedPerSec: number; avgBatchMs: number; maxBatchMs: number; renderedRows: number; totalHeld: number; hidden: boolean };
}

export const demoPrefs = (): UserPreferences => ({ ...DEFAULT_PREFS, fx: deviceFx(), receiveImages: true });
export const emptyOwn = (): Own => ({ favoritesRooms: ['r-stammtisch'], saved: [], blocked: [], muted: [], reminders: [], convFlags: {} });

/* ----------------------------------------------------------------- loading */

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const strings = (v: unknown, max = 500): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, max) : []);
const interestsOf = (v: unknown): Interest[] => strings(v).filter((x): x is Interest => INTERESTS.includes(x as Interest));

function cleanOverride(v: unknown): MePatch {
  const o = isObj(v) ? v : {};
  const out: MePatch = {};
  if (typeof o.nick === 'string' && !validateNick(o.nick)) out.nick = o.nick;
  if (typeof o.bio === 'string') out.bio = o.bio.slice(0, 160);
  if (typeof o.interestsVisible === 'boolean') out.interestsVisible = o.interestsVisible;
  if (Array.isArray(o.interests)) out.interests = interestsOf(o.interests);
  if (['online', 'away', 'dnd', 'open', 'invisible'].includes(o.presence as string)) out.presence = o.presence as PresenceState;
  if (o.title === null || (typeof o.title === 'string' && Object.hasOwn(TITLE_META, o.title))) out.title = o.title as TitleId | null;
  return out;
}

function cleanOwn(v: unknown): Own {
  const o = isObj(v) ? v : {};
  const flags: Record<Id, ConvFlags> = {};
  if (isObj(o.convFlags)) for (const [k, f] of Object.entries(o.convFlags)) if (isObj(f)) flags[k] = { favorite: !!f.favorite, archived: !!f.archived, muted: !!f.muted, imagesAllowed: !!f.imagesAllowed };
  const saved = (Array.isArray(o.saved) ? o.saved : []).filter((s): s is SavedMessage => isObj(s) && ['messageId', 'channelId', 'authorNick', 'text'].every((k) => typeof s[k] === 'string'));
  return { favoritesRooms: strings(o.favoritesRooms), saved: saved.slice(0, 200), blocked: strings(o.blocked), muted: strings(o.muted), reminders: strings(o.reminders), convFlags: flags };
}

/** Whatever is found in the browser is treated as untrusted: broken parts fall back, nothing crashes. */
export function sanitizePersisted(raw: unknown): Persisted {
  const d = isObj(raw) ? raw : {};
  const c = isObj(d.custom) && typeof d.custom.nick === 'string' && !validateNick(d.custom.nick) ? { nick: d.custom.nick, interests: interestsOf(d.custom.interests), adultConfirmedAt: Number(d.custom.adultConfirmedAt) || 0 } : null;
  const known = [...PERSONAS.map((p) => p.id), ...(c ? ['p-custom'] : [])];
  return {
    personaId: known.includes(d.personaId as string) ? (d.personaId as string) : null,
    custom: c,
    overrides: isObj(d.overrides) ? Object.fromEntries(Object.entries(d.overrides).map(([k, v]) => [k, cleanOverride(v)])) : {},
    prefs: sanitizePrefs(d.prefs, demoPrefs()),
    own: isObj(d.own) ? Object.fromEntries(Object.entries(d.own).map(([k, v]) => [k, cleanOwn(v)])) : {},
  };
}

const stored = sanitizePersisted(loadState(migratePersisted));

export const initialDemo = () => ({
  silenced: {},
  running: true,
  scenario: 'twenty' as Scenario,
  rateOverride: null,
  burstUntil: 0,
  offline: false,
  failNext: false,
  metrics: { processedPerSec: 0, avgBatchMs: 0, maxBatchMs: 0, renderedRows: 0, totalHeld: 0, hidden: false },
});

export const useDemo = create<DemoState>(() => ({
  personaId: stored.personaId,
  custom: stored.custom,
  overrides: stored.overrides,
  own: stored.own,
  convFlags: (stored.personaId && stored.own[stored.personaId]?.convFlags) || {},
  ...initialDemo(),
}));

useApp.setState({ prefs: stored.prefs });

/* ----------------------------------------------------------------- personas */

export function allPersonas(custom: CustomPersona | null = useDemo.getState().custom): Persona[] {
  if (!custom) return PERSONAS;
  return [
    ...PERSONAS,
    {
      id: 'p-custom',
      nick: custom.nick,
      label: 'Eigene Demo-Identität',
      summary: 'Über die simulierte Registrierung angelegt (18+ per Selbstauskunft, nicht überprüft).',
      grants: [],
      roleChecked: false,
      rank: 'member',
      interests: custom.interests,
      hue: 46,
      bio: '',
    },
  ];
}

export const currentPersona = (): Persona | null => allPersonas().find((p) => p.id === useDemo.getState().personaId) ?? null;

export function meProfile(): PublicProfile | null {
  const p = currentPersona();
  if (!p) return null;
  const base = personaProfile(p);
  const o = useDemo.getState().overrides[p.id] ?? {};
  return {
    ...base,
    nick: o.nick ?? base.nick,
    presence: o.presence ?? base.presence,
    interests: o.interests ?? base.interests,
    interestsVisible: o.interestsVisible ?? base.interestsVisible,
    title: o.title === null ? undefined : (o.title ?? base.title),
    bio: o.bio ?? base.bio,
  };
}

/** Exactly what other people would see: hidden status and hidden interests stay hidden. */
export function publicMe(): PublicProfile | null {
  const me = meProfile();
  if (!me) return null;
  const hidden = me.presence === 'invisible' || !useApp.getState().prefs.showPresence;
  return { ...me, presence: hidden ? 'offline' : me.presence, interests: me.interestsVisible ? me.interests : [] };
}

export const demoRooms = () => ROOMS.map((r) => ({ ...r, policy: { ...r.policy }, joined: r.joined ?? true }));

/* -------------------------------------------------------------- persistence */

const ownNow = (): Own => {
  const s = useApp.getState();
  return { favoritesRooms: s.favoritesRooms, saved: s.saved.slice(0, 200), blocked: s.blocked, muted: s.muted, reminders: s.reminders, convFlags: useDemo.getState().convFlags };
};

/** Files the current lists under the current persona. */
export function stashOwn() {
  const { personaId, own } = useDemo.getState();
  if (personaId && useApp.getState().phase === 'in') useDemo.setState({ own: { ...own, [personaId]: ownNow() } });
}

let persistTimer: ReturnType<typeof setTimeout> | undefined;
let paused = false;

function persistNow() {
  clearTimeout(persistTimer);
  persistTimer = undefined;
  if (paused) return;
  stashOwn();
  const d = useDemo.getState();
  saveState<Persisted>({ personaId: d.personaId, custom: d.custom, overrides: d.overrides, prefs: useApp.getState().prefs, own: d.own });
}

/** Drops a planned write, so that a reset is not undone by it. */
export function withoutPersisting(fn: () => void) {
  paused = true;
  clearTimeout(persistTimer);
  persistTimer = undefined;
  try {
    fn();
  } finally {
    paused = false;
  }
}

// Throttle, not debounce: frequent changes must not postpone the write indefinitely.
const plan = () => {
  if (!paused) persistTimer ??= setTimeout(persistNow, 250);
};
useApp.subscribe((s, p) => {
  if (s.phase === p.phase && s.prefs === p.prefs && s.favoritesRooms === p.favoritesRooms && s.saved === p.saved && s.blocked === p.blocked && s.muted === p.muted && s.reminders === p.reminders) return;
  plan();
});
useDemo.subscribe((s, p) => {
  if (s.personaId === p.personaId && s.overrides === p.overrides && s.custom === p.custom && s.convFlags === p.convFlags) return;
  plan();
});

if (typeof window !== 'undefined') {
  const flush = () => {
    if (persistTimer !== undefined) persistNow();
  };
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());
}
