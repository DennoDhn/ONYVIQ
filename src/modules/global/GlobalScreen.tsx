import { useMemo } from 'react';
import { Book, CouncilIcon, EventsIcon, PulseIcon } from '../../design/icons';
import { GLOBAL_ROOM_ID, hasCouncil, roomById, slowModeFor, useApp, useRoom, writeBlock } from '../../state/store';
import { navigate } from '../../app/router';
import { ui } from '../../state/ui';
import { TEXT, extraMenu } from '#adapter/ui';
import { Avatar, IconButton, PresenceLabel, RankMark } from '../../design/components/primitives';
import { ChatView } from './ChatView';
import { RoomEmblem, Subline } from './parts';

export function GlobalScreen() {
  const gid = GLOBAL_ROOM_ID;
  const room = useRoom(gid);
  const online = useApp((s) => s.online[gid]);
  const blocked = useApp((s) => writeBlock(gid, s));
  const slow = useApp((s) => slowModeFor(gid, s));
  const councilAccess = useApp(hasCouncil);
  const menu = [
    { label: 'Pulse – Überblick', icon: <PulseIcon size={19} aria-hidden="true" />, onClick: () => ui.setPulse(true) },
    { label: 'Chatregeln', icon: <Book size={19} aria-hidden="true" />, onClick: () => ui.setRules(true) },
    ...(councilAccess ? [{ label: 'Council', icon: <CouncilIcon size={19} aria-hidden="true" />, onClick: () => navigate('/council') }] : []),
    ...extraMenu(),
  ];
  if (!room) return null;

  return (
    <div className="screen screen--chat">
      <ChatView
        channelId={gid}
        kind="room"
        title="Global"
        hero={{
          title: 'Global Chat',
          subline: <Subline channelId={gid} presence={online} lead={TEXT.lead} />,
        }}
        menu={menu}
        subtitle={<Subline channelId={gid} presence={online} />}
        emblem={<RoomEmblem room={room} size={38} />}
        placeholder="Nachricht schreiben …"
        maxLength={room.policy.maxLength}
        slowModeSeconds={slow}
        composerDisabled={blocked}
        actions={
          <>
            <IconButton label="Pulse – Überblick" icon={<PulseIcon size={19} />} onClick={() => ui.setPulse(true)} />
            <IconButton label="Chatregeln" icon={<Book size={18} />} onClick={() => ui.setRules(true)} className="hide-narrow" />
          </>
        }
      />
      <ContextPanel channelId={gid} />
    </div>
  );
}

const timeFmt = new Intl.DateTimeFormat('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' });

/** Desktop-only context: who is around, upcoming community moments, rules. */
function ContextPanel({ channelId }: { channelId: string }) {
  const channel = useApp((s) => s.channels[channelId]);
  const profiles = useApp((s) => s.profiles);
  const blocked = useApp((s) => s.blocked);
  const reminders = useApp((s) => s.reminders);
  const active = useMemo(() => {
    if (!channel) return [];
    const seen = new Set<string>();
    const out = [];
    for (let i = channel.ids.length - 1; i >= 0 && out.length < 14; i--) {
      const id = channel.byId[channel.ids[i]!]?.authorId;
      if (!id || seen.has(id) || id === 'system' || blocked.includes(id)) continue;
      seen.add(id);
      const p = profiles[id];
      if (p && p.presence !== 'invisible' && p.presence !== 'offline') out.push(p);
    }
    return out;
  }, [channel, profiles, blocked]);
  const events = useApp((s) => s.events).slice(0, 3);

  return (
    <aside className="context" aria-label="Kontext">
      <section className="context__block">
        <h2 className="context__title caps">Gerade aktiv</h2>
        {active.length === 0 && <p className="context__note">Gerade schreibt niemand.</p>}
        <ul className="people">
          {active.map((p) => (
            <li key={p.id}>
              <button className="person" onClick={() => ui.openProfile(p.id)}>
                <Avatar profile={p} size={30} presence={p.presence} />
                <span className="person__text">
                  <span className="person__nick truncate">
                    {p.nick}
                    {p.rank && <RankMark rank={p.rank} />}
                  </span>
                  <span className="person__presence">
                    <PresenceLabel state={p.presence} />
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      {events.length > 0 && <section className="context__block">
        <h2 className="context__title caps">
          <EventsIcon size={13} aria-hidden="true" /> Community-Abende
        </h2>
        <ul className="events-mini">
          {events.map((e) => (
            <li key={e.id} className="event-mini">
              <span className="event-mini__time num">{timeFmt.format(e.startsAt)}</span>
              <span className="event-mini__title">{e.title}</span>
              <span className="event-mini__room">{roomById(e.roomId)?.name} · {e.hostNick}</span>
              {reminders.includes(e.id) && <span className="event-mini__flag">Erinnerung aktiv</span>}
            </li>
          ))}
        </ul>
        {TEXT.eventsNote && <p className="context__note">{TEXT.eventsNote}</p>}
      </section>}
      <section className="context__block">
        <h2 className="context__title caps">Im Global Chat</h2>
        <ul className="rules-mini">
          {roomById(channelId)?.rules.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <button className="text-link" onClick={() => ui.setRules(true)}>
          Alle Community-Regeln
        </button>
      </section>
    </aside>
  );
}
