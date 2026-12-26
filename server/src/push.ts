import { quietNow } from '../../src/domain/quiet';
import * as webpush from 'web-push';
import type { CasePriority, Id, Message, UserPreferences } from '../../src/domain/types';
import type { Channel } from './chat';
import { peerOf } from './chat';
import type { Config } from './config';
import type { Db } from './db';
import { invalid } from './errors';
import type { Hub } from './hub';
import type { People } from './people';

/** Browser push services only. The server must never be talked into calling arbitrary addresses. */
const HOSTS = [/^fcm\.googleapis\.com$/, /^([a-z0-9-]+\.)*push\.apple\.com$/, /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/];

export function assertEndpoint(url: string) {
  const u = URL.parse(url);
  if (!u || u.protocol !== 'https:' || u.port || !HOSTS.some((h) => h.test(u.hostname))) throw invalid('Dieser Push-Dienst wird nicht unterstützt.');
}

export function inQuietHours(timeZone: string, now = new Date()): boolean {
  let h: number;
  try {
    h = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone }).format(now));
  } catch {
    h = now.getUTCHours();
  }
  return h >= 22 || h < 7;
}

type Kind = 'mention' | 'private' | 'request' | 'case' | 'event' | 'support';
/** Neutral texts: neither names nor message contents reach a push service or a lock screen. */
const TEXT: Record<Kind, { title: string; url: string }> = {
  mention: { title: 'Jemand hat dich erwähnt oder dir geantwortet', url: '#/global' },
  private: { title: 'Neue private Nachricht', url: '#/private' },
  request: { title: 'Neue Nachrichtenanfrage', url: '#/private' },
  case: { title: 'Dringende Meldung im Council', url: '#/council' },
  event: { title: 'Ein Termin, an den du erinnert werden wolltest, beginnt gleich', url: '#/termine' },
  support: { title: 'Das Team hat dir geantwortet', url: '#/support' },
};
const PREF: Partial<Record<Kind, keyof UserPreferences>> = { mention: 'notifyMentions', event: 'notifyEvents', private: 'notifyPrivate', request: 'notifyRequests' };

export class Pusher {
  readonly enabled: boolean;
  constructor(
    cfg: Config,
    private db: Db,
    private hub: Hub,
    private people: People,
    private deliver: (sub: webpush.PushSubscription, payload: string) => Promise<unknown> = (s, p) => webpush.sendNotification(s, p, { TTL: 3600, timeout: 8000 }),
  ) {
    this.enabled = !!cfg.VAPID_PUBLIC_KEY;
    if (this.enabled) webpush.setVapidDetails(cfg.VAPID_SUBJECT, cfg.VAPID_PUBLIC_KEY, cfg.VAPID_PRIVATE_KEY);
  }

  async onPrivate(m: Message, ch: Channel) {
    if (!this.enabled || m.kind !== 'user') return;
    const peer = peerOf(ch.conv!, m.authorId);
    const muted = await this.db.one('select 1 from conversation_members where conversation_id = $1 and user_id = $2 and muted', [ch.conv!.id, peer]);
    if (!muted) await this.notify(peer, 'private', m.authorId, `#/private/${ch.conv!.id}`);
  }

  async onRequest(to: Id) {
    if (this.enabled) await this.notify(to, 'request');
  }

  async onCase(priority: CasePriority) {
    if (!this.enabled || priority !== 'critical') return;
    const team = await this.db.rows(`select distinct g.user_id from role_grants g join users u on u.id = g.user_id where g.revoked_at is null and u.role_checked_at is not null and g.role in ('senior-moderator', 'administrator', 'owner')`);
    for (const t of team) await this.notify(t.user_id, 'case');
  }

  async notify(userId: Id, kind: Kind, from?: Id, url = TEXT[kind].url) {
    if (!this.enabled || this.hub.isWatching(userId)) return;
    const p = await this.people.get(userId);
    const pref = PREF[kind];
    if (!p || p.deleted || (pref && !p.prefs[pref])) return;
    if (p.presence === 'dnd' && kind !== 'case') return;
    const quiet = quietNow(p.quiet);
    if (quiet && kind !== 'case' && (quiet.pause || (from && quiet.people.includes(from)))) return;
    if (from && (await this.db.one('select 1 from blocks where user_id = $1 and target_id = $2 union all select 1 from mutes where user_id = $1 and target_id = $2', [userId, from]))) return;
    const subs = await this.db.rows('select * from push_subscriptions where user_id = $1', [userId]);
    await Promise.all(
      subs.map(async (s) => {
        if (p.prefs.quietHours && kind !== 'case' && inQuietHours(s.time_zone)) return;
        try {
          await this.deliver({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title: TEXT[kind].title, tag: kind, url }));
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) await this.db.run('delete from push_subscriptions where id = $1', [s.id]);
          else throw e;
        }
      }),
    );
  }
}
