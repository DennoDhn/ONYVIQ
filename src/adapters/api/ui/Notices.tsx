import { useCallback, useEffect, useState } from 'react';
import { AtSign, Bell, CouncilIcon, EventsIcon, Reply, MarketIcon, RoomsIcon, TrafficIcon, type Icon } from '../../../design/icons';
import { AdsIcon, DoorOpen, Flag, GamesIcon, Gavel, IdeaIcon, Key, RankIcon, SupportIcon } from '../../../design/icons/more';
import type { Notice, NoticeKind, PublicProfile } from '../../../domain/types';
import { upsertProfiles, useApp } from '../../../state/core';
import { ui } from '../../../state/ui';
import { navigate } from '../../../app/router';
import { Avatar, Button, EmptyState } from '../../../design/components/primitives';
import { api } from '../client';
import { attempt } from '../actions';
import { dateTime } from './form';

const KIND: Record<NoticeKind, [Icon, string]> = {
  mention: [AtSign, 'hat dich erwähnt'],
  reply: [Reply, 'hat dir geantwortet'],
  report: [Flag, 'Deine Meldung'],
  proposal: [RoomsIcon, 'Dein Raumvorschlag'],
  appeal: [Gavel, 'Dein Widerspruch'],
  sanction: [Gavel, 'Nachricht vom Team'],
  security: [Key, 'Sicherheit'],
  rank: [RankIcon, 'Anerkennung'],
  event: [EventsIcon, 'Veranstaltung'],
  game: [GamesIcon, 'möchte mit dir spielen'],
  role: [CouncilIcon, 'Teamrolle'],
  room: [DoorOpen, 'Raum'],
  access: [Key, 'Zugang'],
  ticket: [SupportIcon, 'Deine Anfrage'],
  wish: [IdeaIcon, 'Dein Vorschlag'],
  news: [AdsIcon, 'Ankündigung'],
  traffic: [TrafficIcon, 'Verkehr'],
  market: [MarketIcon, 'Markt'],
};
/** A newer server may know kinds this version does not. */
const kindOf = (k: NoticeKind): [Icon, string] => KIND[k] ?? [Bell, 'Mitteilung'];

/** Everything that waited for this person. Opening the list marks it as seen, the new entries stay highlighted. */
export function NoticesScreen() {
  const [items, setItems] = useState<Notice[] | null>(null);
  const [more, setMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const profiles = useApp((s) => s.profiles);
  const unseen = useApp((s) => s.notices);
  const load = useCallback(async (before?: number) => {
    const r = await attempt(() => api<{ items: Notice[]; more: boolean; people: PublicProfile[] }>('GET', `/notices${before ? `?before=${before}` : ''}`));
    setFailed(!r);
    if (!r) return;
    upsertProfiles(r.people.filter((p) => p.id !== useApp.getState().me?.id));
    setItems((old) => (before ? [...(old ?? []), ...r.items] : r.items.map((i) => ({ ...i, seen: i.seen && !old?.some((o) => o.id === i.id && !o.seen) }))));
    setMore(r.more);
    if (!before && r.items.some((i) => !i.seen)) void api('POST', '/notices/seen', { id: r.items[0]!.id }).catch(() => {});
  }, []);
  // Also when something new arrives while the list is open.
  useEffect(() => {
    if (unseen || !items) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unseen, load]);

  const open = (n: Notice) => {
    if (n.channelId && n.messageId) ui.jumpTo({ channelId: n.channelId, messageId: n.messageId });
    if (n.url) navigate(n.url);
  };
  return (
    <div className="screen screen--page">
      <div className="page">
        <header className="page-head page-head--council">
          <h1 className="page-head__title display">Mitteilungen</h1>
          <Button size="sm" onClick={() => navigate('/global')}>Zum Global Chat</Button>
        </header>
        {failed && !items ? (
          <EmptyState title="Nicht geladen" action={<Button onClick={() => void load()}>Erneut versuchen</Button>}>
            Deine Mitteilungen konnten nicht geladen werden.
          </EmptyState>
        ) : !items ? (
          <p className="hint" role="status">
            Wird geladen …
          </p>
        ) : !items.length ? (
          <EmptyState icon={<Bell size={22} />} title="Alles gelesen">
            Hier erscheinen Erwähnungen, Antworten und Nachrichten vom Team. Sie werden nach 60 Tagen gelöscht.
          </EmptyState>
        ) : (
          <>
            <ul className="case-list">
              {items.map((n) => {
                const [Icon, label] = kindOf(n.kind);
                const actor = n.actorId ? profiles[n.actorId] : undefined;
                return (
                  <li key={n.id}>
                    <button className={`case-row notice ${n.seen ? '' : 'is-new'}`} onClick={() => open(n)}>
                      {actor ? <Avatar profile={actor} size={32} plain /> : <Icon size={20} aria-hidden="true" className="notice__icon" />}
                      <span className="case-row__main">
                        <span className="case-row__title">
                          {actor ? `${actor.nick} ${label}` : label}
                          {!n.seen && <span className="request-tag">Neu</span>}
                        </span>
                        <span className="notice__text">{n.text}</span>
                        <span className="hint num">{dateTime(n.at)}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {more && (
              <Button variant="ghost" onClick={() => void load(items.at(-1)!.id)}>
                Ältere Mitteilungen
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
