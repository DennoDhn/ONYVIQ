import { useEffect, useMemo } from 'react';
import { BookOpen, CalendarDays, FlaskConical, Gauge, Shield } from 'lucide-react';
import { SCENARIOS, bandOf, permit, roomById, slowModeFor, useApp } from '../../state/store';
import { navigate } from '../../app/router';
import { ui } from '../../state/ui';
import { engine } from '../../adapters/demo/engine';
import { EVENTS, eventStart, globalRoomId } from '../../adapters/demo/seed';
import { FLAGS } from '../../app/flags';
import { Avatar, IconButton, PresenceLabel, RankMark } from '../../design/components/primitives';
import { ChatView } from './ChatView';
import { RoomEmblem, Subline } from './parts';

export function GlobalScreen() {
  const band = useApp(bandOf);
  const gid = globalRoomId(band);
  const room = roomById(gid)!;
  const scenario = useApp((s) => s.demo.scenario);
  const slow = useApp((s) => slowModeFor(gid, s));
  const councilAccess = useApp(() => FLAGS.council && permit('council.access').allowed);
  const menu = [
    ...(FLAGS.pulse ? [{ label: 'Pulse – Überblick', icon: <Gauge size={19} aria-hidden="true" />, onClick: () => ui.setPulse(true) }] : []),
    { label: 'Chatregeln', icon: <BookOpen size={19} aria-hidden="true" />, onClick: () => ui.setRules(true) },
    ...(councilAccess ? [{ label: 'Council', icon: <Shield size={19} aria-hidden="true" />, onClick: () => navigate('/council') }] : []),
    ...(FLAGS.demoStudio ? [{ label: 'Demo Studio', icon: <FlaskConical size={19} aria-hidden="true" />, onClick: () => ui.setStudio(true) }] : []),
  ];
  useEffect(() => {
    engine.focusRoom(null);
    engine.ensureChannel(gid);
  }, [gid]);

  return (
    <div className="screen screen--chat">
      <ChatView
        channelId={gid}
        kind="room"
        title={band === 'youth' ? 'Global · 14–17' : 'Global'}
        hero={{
          title: band === 'youth' ? 'Global Chat · 14–17' : 'Global Chat',
          subline: <Subline channelId={gid} presence={SCENARIOS[scenario].presence + 1} lead="Demo" simulated={false} />,
        }}
        menu={menu}
        subtitle={<Subline channelId={gid} presence={SCENARIOS[scenario].presence + 1} />}
        emblem={<RoomEmblem room={room} size={38} />}
        placeholder={band === 'youth' ? 'Nachricht schreiben … (moderiert)' : 'Nachricht schreiben …'}
        maxLength={room.policy.maxLength}
        slowModeSeconds={slow}
        actions={
          <>
            {FLAGS.pulse && <IconButton label="Pulse – Überblick" icon={<Gauge size={19} />} onClick={() => ui.setPulse(true)} />}
            <IconButton label="Chatregeln" icon={<BookOpen size={18} />} onClick={() => ui.setRules(true)} className="hide-narrow" />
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
  const band = useApp(bandOf);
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
      if (p && p.band === band && p.presence !== 'invisible') out.push(p);
    }
    return out;
  }, [channel, profiles, blocked, band]);
  const events = EVENTS.filter((e) => e.band === band).slice(0, 3);

  return (
    <aside className="context" aria-label="Kontext">
      <section className="context__block">
        <h2 className="context__title caps">Gerade aktiv</h2>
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
      <section className="context__block">
        <h2 className="context__title caps">
          <CalendarDays size={13} aria-hidden="true" /> Community-Abende
        </h2>
        <ul className="events-mini">
          {events.map((e) => (
            <li key={e.id} className="event-mini">
              <span className="event-mini__time num">{timeFmt.format(eventStart(e))}</span>
              <span className="event-mini__title">{e.title}</span>
              <span className="event-mini__room">{roomById(e.roomId)?.name} · {e.hostNick}</span>
              {reminders.includes(e.id) && <span className="event-mini__flag">Erinnerung aktiv</span>}
            </li>
          ))}
        </ul>
        <p className="context__note">Fiktive Beispiel-Veranstaltungen.</p>
      </section>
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
