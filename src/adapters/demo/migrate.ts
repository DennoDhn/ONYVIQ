/**
 * Migration of locally stored demo state between storage versions.
 *
 * v2 (v0.2–v0.4) → v3 (v0.5):
 * - the separate youth area is gone: a youth demo identity is dropped, a youth persona
 *   selection is reset; age bands disappear from the self-registered identity
 * - six themes → three (OBSIDIAN, SAPHIR, PLATIN); three effect levels → two (Ruhig, Lebendig)
 * - bot ids `b-adult-N` → `b-N` in block/mute lists and conversation flags
 * - `rejectImages` → `prefs.receiveImages`
 *
 * v3 (v0.5) → v4 (v0.6): bookmarks, blocks and favourites belong to one persona instead of all.
 * Unknown or broken data returns null, and the demo starts fresh.
 */

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

const THEME_MAP: Record<string, 'obsidian' | 'saphir' | 'platin'> = {
  'obsidian-gold': 'obsidian',
  'midnight-sapphire': 'saphir',
  'arctic-platinum': 'platin',
  obsidian: 'obsidian',
  saphir: 'saphir',
  platin: 'platin',
};

const FX_MAP: Record<string, 'calm' | 'vivid'> = { eco: 'calm', signature: 'calm', ultra: 'vivid', calm: 'calm', vivid: 'vivid' };

const botIdV3 = (id: string) => id.replace(/^b-(?:adult|youth)-(\d+)$/, 'b-$1');
const isYouthBot = (id: string) => id.startsWith('b-youth-');

function mapIds(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  return list.filter((x): x is string => typeof x === 'string' && !isYouthBot(x)).map(botIdV3);
}

/** Lists that used to be shared by every persona. */
const SHARED = ['favoritesRooms', 'saved', 'blocked', 'muted', 'reminders', 'convFlags'];

function toV4(v3: Obj): Obj {
  const data: Obj = { ...v3 };
  const own: Obj = {};
  for (const k of SHARED) {
    if (k in data) own[k] = data[k];
    delete data[k];
  }
  delete data.seenIntro;
  data.own = typeof data.personaId === 'string' ? { [data.personaId]: own } : {};
  return data;
}

/** The result is only a shape; every value is checked again by `sanitizePersisted`. */
export function migratePersisted(old: unknown, version: number): Obj | null {
  if (!isObj(old)) return null;
  if (version === 3) return toV4(old);
  return version === 2 ? toV4(toV3(old)) : null;
}

export function toV3(old: Obj): Obj {
  const data: Obj = { ...old };

  // Youth area removed.
  const custom = isObj(data.custom) ? data.custom : null;
  if (custom && custom.band !== 'adult') {
    data.custom = null;
    if (data.personaId === 'p-custom') data.personaId = null;
  } else if (custom) {
    data.custom = { nick: String(custom.nick ?? 'Gast'), interests: Array.isArray(custom.interests) ? custom.interests : [], adultConfirmedAt: Date.now() };
  }
  if (data.personaId === 'p-jonte') data.personaId = null;

  // Preferences.
  const prefs: Obj = isObj(data.prefs) ? { ...data.prefs } : {};
  prefs.theme = THEME_MAP[String(prefs.theme)] ?? 'obsidian';
  prefs.fx = FX_MAP[String(prefs.fx)] ?? 'vivid';
  prefs.receiveImages = data.rejectImages !== true;
  data.prefs = prefs;
  delete data.rejectImages;

  // Bot ids.
  data.blocked = mapIds(data.blocked);
  data.muted = mapIds(data.muted);
  const flags: Obj = {};
  if (isObj(data.convFlags)) {
    for (const [k, v] of Object.entries(data.convFlags)) {
      if (isYouthBot(k) || !isObj(v)) continue;
      flags[botIdV3(k)] = { favorite: !!v.favorite, archived: !!v.archived, muted: !!v.muted, imagesAllowed: false };
    }
  }
  data.convFlags = flags;

  // Room favourites of removed youth rooms simply no longer match a room.
  if (Array.isArray(data.favoritesRooms)) data.favoritesRooms = data.favoritesRooms.filter((r) => typeof r === 'string' && !r.startsWith('y-'));

  return data;
}
