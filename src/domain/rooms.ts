import type { Id, Interest, Room, RoomKind, Scope, Topic } from './types';

/** What people read about the kinds of rooms. */
export const ROOM_KIND: Record<RoomKind, { label: string; hint: string }> = {
  open: { label: 'Offen', hint: 'Alle Mitglieder können lesen und beitreten.' },
  moderated: { label: 'Moderiert', hint: 'Alle können lesen. Zum Mitschreiben akzeptierst du die Raumregeln.' },
  invite: { label: 'Mit Einladung', hint: 'Sichtbar für alle, lesen können nur eingeladene Personen.' },
  private: { label: 'Privat', hint: 'Nur für eingeladene Personen sichtbar.' },
  protected: { label: 'Geschützt', hint: 'Zutritt nach Anfrage und persönlicher Freigabe.' },
  verified: { label: 'Mit Nachweis', hint: 'Lesbar mit den verlangten Nachweisen.' },
  event: { label: 'Auf Zeit', hint: 'Offen für eine begrenzte Zeit, danach im Archiv.' },
};
export const kindOf = (r: Pick<Room, 'kind'>): RoomKind => r.kind ?? 'open';

/** Same rule as on the server: platform-wide roles do not reach rooms with restricted reading. */
export function roomScope(r: Pick<Room, 'id' | 'kind' | 'areaId'>): Scope {
  const sealed = !!r.areaId || ['invite', 'private', 'protected', 'verified'].includes(kindOf(r));
  return { kind: 'room', id: r.id, ...(r.areaId ? { area: r.areaId } : {}), ...(sealed ? { sealed: true as const } : {}) };
}

/** Invented by the operator or renamed, topics stay found by id; unknown ids simply suggest nothing. */
const INTEREST_TOPICS: Record<Interest, Id[]> = {
  talk: ['t-treffpunkt'],
  friends: ['t-treffpunkt', 't-regional', 't-freizeit'],
  meet: ['t-treffpunkt', 't-regional'],
  flirt: ['t-treffpunkt'],
  photos: ['t-freizeit'],
};

export interface Suggestion {
  room: Room;
  because: string;
}

/**
 * Suggestions use only what somebody has stated on purpose: topics they follow, then interests from
 * the profile. the region if they entered one. Never what they read or write.
 */
export function recommend(rooms: Room[], topics: Topic[], follows: Id[], interests: Interest[], max = 3, near: Id[] = []): Suggestion[] {
  const byId = new Map(topics.map((t) => [t.id, t]));
  const liked = new Set(interests.flatMap((i) => INTEREST_TOPICS[i] ?? []));
  const out: (Suggestion & { score: number })[] = [];
  for (const room of rooms) {
    if (room.status !== 'active' || room.joined || room.areaId || room.gate || !room.topicId) continue;
    const topic = byId.get(room.topicId);
    if (!topic) continue;
    const parent = topic.parentId ? byId.get(topic.parentId) : undefined;
    const followed = follows.includes(topic.id) ? topic : parent && follows.includes(parent.id) ? parent : undefined;
    if (followed) out.push({ room, because: `Du folgst „${followed.name}“`, score: followed === topic ? 3 : 2 });
    else if (near.includes(topic.id)) out.push({ room, because: 'Aus deiner Region', score: 2 - near.indexOf(topic.id) / 10 });
    else if (liked.has(topic.id) || (parent && liked.has(parent.id))) out.push({ room, because: 'Passt zu deinen Interessen', score: 1 });
  }
  return out.sort((a, b) => b.score - a.score || (a.room.position ?? 0) - (b.room.position ?? 0)).slice(0, max).map(({ room, because }) => ({ room, because }));
}

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ß/g, 'ss');
/** One letter wrong, missing, too many or two swapped. */
function near(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y.slice(1) || x === y.slice(1) || x.slice(1) === y || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}
/** Every word has to occur somewhere in the name, the description or the topic. Longer words may contain one typing error. */
export function matches(query: string, ...texts: (string | undefined)[]): boolean {
  const hay = fold(texts.filter(Boolean).join(' '));
  let words: string[] | undefined;
  return fold(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w) || (w.length >= 5 && (words ??= hay.split(/[^\p{L}\p{N}]+/u)).some((h) => near(w, h) || near(w, h.slice(0, w.length)))));
}
/** Best hits first: the name begins with it, contains it, then everything else. */
export const relevance = (query: string, name: string): number => {
  const [q, n] = [fold(query.trim()), fold(name)];
  return n.startsWith(q) ? 0 : n.includes(q) ? 1 : 2;
};
