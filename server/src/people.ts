import type { Id, PresenceState, PublicProfile, Role, UserPreferences } from '../../src/domain/types';
import type { Look } from '../../src/domain/identity';
import { sanitizePrefs } from '../../src/domain/prefs';
import type { Quiet } from '../../src/domain/quiet';
import { TITLE_META } from '../../src/domain/reputation';
import { aliasViews } from './areas';
import type { Q, Row } from './db';

export interface Person {
  id: Id;
  nick: string;
  presence: PresenceState;
  prefs: UserPreferences;
  interests: PublicProfile['interests'];
  interestsVisible: boolean;
  rank: PublicProfile['rank'];
  title: PublicProfile['title'] | null;
  level: number;
  look: Look;
  quiet: Quiet | null;
  bio: string;
  hue: number;
  roles: Role[];
  /** Gone, or not in the community yet: for others there is nobody. */
  deleted: boolean;
}

function badge(roles: Role[]): PublicProfile['teamBadge'] {
  const has = (...r: Role[]) => r.some((x) => roles.includes(x));
  if (has('owner', 'administrator')) return 'team';
  if (has('moderator', 'senior-moderator')) return 'moderator';
  if (has('host')) return 'host';
  if (has('editor')) return 'editor';
  if (has('reporter', 'journalist', 'photographer')) return 'press';
  if (has('supporter')) return 'support';
  return undefined;
}

const SELECT = `select p.*, u.status, u.waiting_since, case when u.role_checked_at is null then '{}' else
    coalesce((select array_agg(distinct g.role) from role_grants g where g.user_id = p.user_id and g.revoked_at is null), '{}') end as roles
  from profiles p join users u on u.id = p.user_id`;

const toPerson = (r: Row): Person => ({
  id: r.user_id,
  nick: r.nick,
  presence: r.presence,
  prefs: sanitizePrefs(r.prefs),
  interests: r.interests,
  interestsVisible: r.interests_visible,
  rank: r.rank,
  title: r.title,
  level: r.level,
  look: r.look ?? {},
  quiet: r.quiet ?? null,
  bio: r.bio,
  hue: r.hue,
  roles: r.roles,
  deleted: r.status === 'deleted' || !!r.waiting_since,
});

/** Bounded read-through cache of public people data, invalidated on every change. */
export class People {
  private cache = new Map<Id, Person>();
  constructor(
    private q: Q,
    private isOnline: (id: Id) => boolean,
    private max = 3000,
  ) {}

  private awards = new Map<string, { id: string; kind: string; name: string; glyph: string }>();
  private off = new Set<string>();
  setAwards(list: { id: string; kind: string; name: string; glyph: string }[], off: string[]) {
    this.awards = new Map(list.map((a) => [a.id, a]));
    this.off = new Set(off);
  }

  invalidate(id: Id) {
    this.cache.delete(id);
  }

  async load(ids: Iterable<Id>): Promise<Map<Id, Person>> {
    const out = new Map<Id, Person>();
    const missing: Id[] = [];
    for (const id of new Set(ids)) {
      const hit = this.cache.get(id);
      if (hit) out.set(id, hit);
      else missing.push(id);
    }
    if (missing.length) {
      for (const r of await this.q.rows(`${SELECT} where p.user_id = any($1)`, [missing])) {
        const p = toPerson(r);
        out.set(p.id, p);
        this.cache.set(p.id, p);
      }
      while (this.cache.size > this.max) this.cache.delete(this.cache.keys().next().value!);
    }
    return out;
  }

  async get(id: Id) {
    return (await this.load([id])).get(id);
  }

  /** What other people see. Invisible, hidden and absent are indistinguishable. */
  visiblePresence(p: Person): PresenceState {
    if (p.deleted || p.presence === 'invisible' || !p.prefs.showPresence || !this.isOnline(p.id)) return 'offline';
    return p.presence;
  }

  publicView(p: Person): PublicProfile {
    const { look } = p;
    const team = badge(p.roles);
    const wanted = look.title ?? p.title ?? undefined;
    const line = wanted ? this.awards.get(wanted) : undefined;
    const badges = (look.badges ?? []).flatMap((b) => this.awards.get(b) ?? []).map(({ id, name, glyph }) => ({ id, name, glyph }));
    // A name in colour is decoration. People of the team are recognised by their badge alone.
    const style = { frame: this.shown(look.frame), tint: team ? undefined : this.shown(look.tint), sheet: this.shown(look.sheet) };
    return {
      id: p.id,
      nick: p.nick,
      presence: this.visiblePresence(p),
      interests: p.interestsVisible ? p.interests : [],
      interestsVisible: p.interestsVisible,
      rank: look.hideRank ? undefined : p.rank,
      title: line && Object.hasOwn(TITLE_META, line.id) ? (line.id as PublicProfile['title']) : undefined,
      line: line?.name,
      badges: badges.length ? badges : undefined,
      level: look.showLevel ? p.level : undefined,
      look: style.frame || style.tint || style.sheet ? style : undefined,
      teamBadge: team,
      bio: p.bio || undefined,
      hue: p.hue,
    };
  }

  private shown = (id?: string) => (id && !this.off.has(id) ? id : undefined);

  async views(ids: Iterable<Id>): Promise<PublicProfile[]> {
    const all = [...new Set(ids)];
    // Pseudonyms have a name and a colour. Whose they are is never part of the answer.
    const aliases = all.filter((i) => i.startsWith('a:'));
    const people = [...(await this.load(all.filter((i) => !i.startsWith('a:')))).values()].map((p) => this.publicView(p));
    return aliases.length ? [...people, ...(await aliasViews(this.q, aliases))] : people;
  }
}
