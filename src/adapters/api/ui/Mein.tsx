import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowDown, Bell, EventsIcon, Eye, GlobalChat, MarketIcon, ModBotIcon, PrivateChat, RoomsIcon, SignalIcon, TrafficIcon, type Icon } from '../../../design/icons';
import { ArrowUp, EyeOff, Flag, GamesIcon, IdeaIcon, MapPin, QuietIcon, RankIcon, Sliders, SupportIcon } from '../../../design/icons/more';
import { LINKS, MAX_LINKS, TILES, TILE_IDS, beyond, type DashLayout, type TileId } from '../../../domain/dashboard';
import { levelAt, MAX_LEVEL } from '../../../domain/identity';
import { RANK_META } from '../../../domain/reputation';
import { recommend } from '../../../domain/rooms';
import { regionTopics } from '../../../domain/regions';
import type { ModuleId } from '../../../domain/modules';
import type { UserPreferences } from '../../../domain/types';
import { GLOBAL_ROOM_ID, toast, useApp } from '../../../state/store';
import { useCommunities } from '../../../state/communities';
import { ui } from '../../../state/ui';
import { navigate } from '../../../app/router';
import { Avatar, Button, Chip, IconButton, Toggle } from '../../../design/components/primitives';
import { Sheet } from '../../../design/components/Sheet';
import { RoomEmblem } from '../../../modules/global/parts';
import { loadCommunities } from '../communities';
import { companion, type Dashboard } from '../companion';
import { setPrefs } from '../later';
import { useAccount } from '../state';
import { TrafficKindIcon } from './Verkehr';
import { ago, EventLine, regionName, Rubric, useLive } from './mineParts';
import { RegionForm } from './Region';

type PrefKey = 'notifyPrivate' | 'notifyMentions' | 'notifyEvents' | 'notifyTraffic' | 'notifyProgress' & keyof UserPreferences;

const LINK_ICON: Record<string, Icon> = { '/global': GlobalChat, '/rooms': RoomsIcon, '/private': PrivateChat, '/termine': EventsIcon, '/verkehr': TrafficIcon, '/markt': MarketIcon, '/signal': SignalIcon, '/fortschritt': RankIcon, '/support': SupportIcon, '/wishes': IdeaIcon, '/notices': Bell };
const on = (m: ModuleId | undefined, f: object) => !m || !!(f as Record<string, unknown>)[m];

const hello = (h: number) => (h < 5 ? 'Noch wach' : h < 11 ? 'Guten Morgen' : h < 18 ? 'Hallo' : 'Guten Abend');

/** The own start page. Only what somebody chose, in their order, and the same on every device. */
export function MeinScreen() {
  const me = useApp((s) => s.me)!;
  const features = useApp((s) => s.features);
  const [data, setData] = useState<Dashboard | null>(null);
  const [failed, setFailed] = useState(false);
  const [arranging, setArranging] = useState(false);
  const [region, setRegion] = useState(false);
  const load = async () => {
    const d = await companion.dashboard();
    setFailed(!d);
    if (d) setData(d);
  };
  useEffect(() => {
    void load();
    void loadCommunities();
  }, []);
  useLive('dash', load);
  useLive('events', load);
  useLive('traffic', load);
  const tiles = data?.layout.tiles.filter((t) => on(TILES[t].module, features)) ?? [];
  return (
    <div className="screen screen--page">
      <div className="page mine">
        <header className="mine__head">
          {me.look?.sheet && <div className="sheet-look" data-sheet={me.look.sheet} aria-hidden="true" />}
          <Avatar profile={me} size={56} presence={me.presence} />
          <div className="mine__who">
            <h1>
              {hello(new Date().getHours())}, <span className="has-tint" data-tint={me.look?.tint}>{me.nick}</span>
            </h1>
            {data?.region && <p>{regionName(data.region)}</p>}
          </div>
          <IconButton label="Mein ONYVIQ anpassen" icon={<Sliders size={21} />} onClick={() => setArranging(true)} disabled={!data} />
        </header>
        {data && data.layout.links.length > 0 && <Links links={data.layout.links} />}
        {!data && !failed && (
          <p className="hint" role="status">
            Wird geladen …
          </p>
        )}
        {failed && !data && (
          <p className="hint">
            Diese Seite konnte nicht geladen werden.{' '}
            <button className="text-link" onClick={() => void load()}>
              Erneut versuchen
            </button>
          </p>
        )}
        {data && (
          <div className="mine__tiles">
            {tiles.map((t) => (
              <Tile key={t} id={t} d={data} onRegion={() => setRegion(true)} />
            ))}
          </div>
        )}
        {data && <Beyond now={data} />}
        {data && !tiles.length && (
          <p className="hint">
            Hier ist gerade nichts ausgewählt.{' '}
            <button className="text-link" onClick={() => setArranging(true)}>
              Bereiche wählen
            </button>
          </p>
        )}
      </div>
      {arranging && data && <Arrange now={data} onClose={() => setArranging(false)} onSaved={load} />}
      {region && (
        <Sheet open onClose={() => setRegion(false)} title="Deine Region" size="sm">
          <RegionForm onDone={() => (setRegion(false), void loadCommunities(), void load())} />
        </Sheet>
      )}
    </div>
  );
}

/** On a phone the only way there; the rail of a desktop shows them all the time. */
function Beyond({ now }: { now: Dashboard }) {
  const features = useApp((s) => s.features);
  const list = beyond({ ...now.layout, tiles: now.layout.tiles.filter((t) => on(TILES[t].module, features)) }).filter((p) => on(LINKS[p]!.module, features));
  if (!list.length) return null;
  return (
    <nav className="mine__more" aria-label="Weitere Bereiche">
      {list.map((p) => (
        <a key={p} href={`#${p}`}>
          {LINKS[p]!.label}
        </a>
      ))}
    </nav>
  );
}

function Links({ links }: { links: string[] }) {
  const rooms = useApp((s) => s.rooms);
  const features = useApp((s) => s.features);
  return (
    <ul className="mine__links" aria-label="Schnellzugriffe">
      {links.map((l) => {
        const room = l.startsWith('/rooms/') ? rooms.find((r) => l === `/rooms/${r.id}` && r.status === 'active') : undefined;
        const link = LINKS[l];
        if (!room && (!link || !on(link.module, features))) return null;
        const LinkIcon = LINK_ICON[l];
        return (
          <li key={l}>
            <button onClick={() => navigate(l)}>
              <i>{room ? <RoomEmblem room={room} size={34} /> : LinkIcon && <LinkIcon size={26} />}</i>
              <span>{room?.name ?? link!.label}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const None = ({ children }: { children: ReactNode }) => <p className="hint">{children}</p>;

function Tile({ id, d, onRegion }: { id: TileId; d: Dashboard; onRegion: () => void }) {
  const { label, to } = TILES[id];
  switch (id) {
    case 'global':
      return <GlobalTile d={d} />;
    case 'rooms':
      return <RoomsTile d={d} />;
    case 'suggested':
      return <Suggested />;
    case 'private':
      return <PrivateTile />;
    case 'notices':
      return <NoticesTile />;
    case 'dates':
    case 'events': {
      const list = d[id] ?? [];
      return (
        <Rubric title={label} to={to}>
          {list.length ? <ul className="lines">{list.map((e) => <EventLine key={e.id} e={e} />)}</ul> : <None>{id === 'dates' ? 'Nichts vorgemerkt. In den Terminen kannst du zusagen oder dir etwas merken.' : 'Zurzeit ist nichts angekündigt.'}</None>}
        </Rubric>
      );
    }
    case 'traffic':
      return (
        <Rubric title={label} to={to}>
          {d.region ? <TrafficLines d={d} /> : <AskRegion onRegion={onRegion}>Mit deinem Bundesland siehst du hier nur, was dich betrifft.</AskRegion>}
        </Rubric>
      );
    case 'region':
      return <RegionTile d={d} onRegion={onRegion} />;
    case 'progress':
      return d.progress ? (
        <Rubric title={label} to={to} more="Übersicht">
          <Climb level={d.progress.level} points={d.progress.points} />
          <p className="hint">
            {RANK_META[d.progress.rank].label}
            {d.progress.line > 0 && ` · ${d.progress.line === 1 ? 'eine Auszeichnung' : `${d.progress.line} Auszeichnungen`}`}
          </p>
        </Rubric>
      ) : null;
    case 'modbot':
      return (
        <Rubric title={label}>
          <div className="triple">
            <button className="cut" onClick={() => ui.askBot({ command: 'mod' })}>
              <ModBotIcon size={22} />
              <span>Frage stellen</span>
            </button>
            <button className="cut" onClick={() => ui.askBot({ command: 'melden' })}>
              <Flag size={22} />
              <span>Etwas melden</span>
            </button>
            <button className="cut" onClick={() => ui.askBot({ command: 'ruhe' })}>
              <QuietIcon size={22} />
              <span>Ruhe haben</span>
            </button>
          </div>
        </Rubric>
      );
    case 'market':
    case 'ads': {
      const list = d[id] ?? [];
      return (
        <Rubric title={label} to={id === 'ads' ? '/markt/anzeigen' : to}>
          {list.length ? (
            <ul className="lines">
              {list.map((l) => (
                <li key={l.id}>
                  <button className="line" onClick={() => navigate(id === 'ads' ? '/markt/anzeigen' : `/markt/${l.id}`)}>
                    <span className="line__text">
                      <strong className="truncate">{l.title}</strong>
                      <small className="truncate">{[l.price, l.city || regionName(l.region)].filter(Boolean).join(' · ')}</small>
                    </span>
                    {id === 'ads' && <span className="mark mark--ad">Anzeige</span>}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <None>Zurzeit gibt es hier keine Einträge.</None>
          )}
        </Rubric>
      );
    }
    case 'games':
      return <GamesTile />;
  }
}

const AskRegion = ({ children, onRegion }: { children: ReactNode; onRegion: () => void }) => (
  <>
    <None>{children}</None>
    <div>
      <Button size="sm" icon={<MapPin size={15} />} onClick={onRegion}>
        Region angeben
      </Button>
    </div>
  </>
);

function TrafficLines({ d }: { d: Dashboard }) {
  if (!d.traffic?.length) return <None>Keine Meldungen aus {regionName(d.region)}.</None>;
  return (
    <ul className="lines">
      {d.traffic.map((r) => (
        <li key={r.id}>
          <button className="line" onClick={() => navigate(`/verkehr/${r.id}`)}>
            <TrafficKindIcon kind={r.kind} size={22} />
            <span className="line__text">
              <strong className="truncate">{r.place}</strong>
              <small>
                {ago(r.updatedAt)}
                {r.source === 'official' && ' · amtlich'}
              </small>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function GlobalTile({ d }: { d: Dashboard }) {
  const online = useApp((s) => s.online[GLOBAL_ROOM_ID]);
  return (
    <Rubric title="Global Chat" to="/global" more={online ? `${online.toLocaleString('de-DE')} online` : 'Öffnen'}>
      {d.global?.length ? (
        <ul className="talk">
          {d.global.map((m) => (
            <li key={m.id}>
              <b>{m.nick}</b> {m.text}
            </li>
          ))}
        </ul>
      ) : (
        <None>Gerade ist es ruhig.</None>
      )}
    </Rubric>
  );
}

const Activity = ({ n = 0 }: { n?: number }) => (
  <span className="pulse3" role="img" aria-label={['wenig los', 'etwas los', 'einiges los', 'viel los'][n]}>
    {[1, 2, 3].map((x) => (
      <i key={x} className={x <= n ? 'is-on' : ''} />
    ))}
  </span>
);

function RoomsTile({ d }: { d: Dashboard }) {
  const rooms = useApp((s) => s.rooms);
  const favorites = useApp((s) => s.favoritesRooms);
  const mine = rooms.filter((r) => r.status === 'active' && r.category !== 'global' && (r.joined || favorites.includes(r.id))).sort((a, b) => Number(favorites.includes(b.id)) - Number(favorites.includes(a.id)) || (d.activity?.[b.id] ?? 0) - (d.activity?.[a.id] ?? 0));
  return (
    <Rubric title="Meine Räume" to="/rooms" more="Alle Räume">
      {mine.length ? (
        <ul className="lines">
          {mine.slice(0, 5).map((r) => (
            <li key={r.id}>
              <button className="line" onClick={() => navigate(`/rooms/${r.id}`)}>
                <RoomEmblem room={r} size={36} />
                <span className="line__text">
                  <strong className="truncate">{r.name}</strong>
                  <small className="truncate">{r.description}</small>
                </span>
                <Activity n={d.activity?.[r.id]} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <None>Räume, denen du beitrittst, stehen hier.</None>
      )}
    </Rubric>
  );
}

function Suggested({ title = 'Empfohlene Räume', near: only }: { title?: string; near?: string[] }) {
  const all = useApp((s) => s.rooms);
  const interests = useApp((s) => s.me?.interests);
  const { topics, follows, near, activity } = useCommunities();
  const list = useMemo(() => (only ? recommend(all, topics, [], [], 3, only) : recommend(all, topics, follows, interests ?? [], 4, near)), [all, topics, follows, interests, near, only]);
  if (only && !list.length) return null;
  const rows = list.length ? (
    <ul className="lines">
      {list.map(({ room, because }) => (
        <li key={room.id}>
          <button className="line" onClick={() => navigate(`/rooms/${room.id}`)}>
            <RoomEmblem room={room} size={36} />
            <span className="line__text">
              <strong className="truncate">{room.name}</strong>
              <small className="truncate">{because}</small>
            </span>
            <Activity n={activity[room.id]} />
          </button>
        </li>
      ))}
    </ul>
  ) : (
    <None>Folge Themen, dann findest du hier passende Räume.</None>
  );
  return only ? (
    rows
  ) : (
    <Rubric title={title} to="/rooms" more="Themen">
      {rows}
    </Rubric>
  );
}

function PrivateTile() {
  const conversations = useApp((s) => s.conversations);
  const profiles = useApp((s) => s.profiles);
  const blocked = useApp((s) => s.blocked);
  const me = useApp((s) => s.me?.id);
  const list = Object.values(conversations)
    .filter((c) => !c.archived && !blocked.includes(c.peerId) && (c.state === 'accepted' || c.state === 'pending'))
    .sort((a, b) => Number(b.unread > 0) - Number(a.unread > 0) || b.lastActivity - a.lastActivity)
    .slice(0, 4);
  return (
    <Rubric title="Private Nachrichten" to="/private">
      {list.length ? (
        <ul className="lines">
          {list.map((c) => {
            const asks = c.state === 'pending' && c.requestedBy !== me;
            return (
              <li key={c.id}>
                <button className="line" onClick={() => navigate(`/private/${c.id}`)}>
                  <Avatar profile={profiles[c.peerId]} size={36} presence={profiles[c.peerId]?.presence} />
                  <span className="line__text">
                    <strong className="truncate">{profiles[c.peerId]?.nick ?? 'Unbekannt'}</strong>
                    {/* No text of a private message on a page that may lie open. */}
                    <small>{asks ? 'Möchte dir schreiben' : c.state === 'pending' ? 'Anfrage gesendet' : c.unread ? 'Neue Nachricht' : ago(c.lastActivity)}</small>
                  </span>
                  {(c.unread > 0 || asks) && <span className="line__n num">{asks ? 1 : c.unread}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <None>Private Gespräche beginnen mit einer Anfrage, zum Beispiel über ein Profil.</None>
      )}
    </Rubric>
  );
}

function NoticesTile() {
  const n = useApp((s) => s.notices);
  return (
    <Rubric title="Mitteilungen" to="/notices" more="Öffnen">
      <None>{n ? `${n} neu` : 'Nichts Neues.'}</None>
    </Rubric>
  );
}

function GamesTile() {
  const games = useAccount((s) => s.games);
  const conversations = useApp((s) => s.conversations);
  const profiles = useApp((s) => s.profiles);
  const open = Object.values(games).filter((g) => conversations[g.conversationId] && g.status !== 'finished');
  return (
    <Rubric title="Spiele" to="/private" more="Gespräche">
      {open.length ? (
        <ul className="lines">
          {open.map((g) => (
            <li key={g.id}>
              <button className="line" onClick={() => navigate(`/private/${g.conversationId}`)}>
                <GamesIcon size={22} />
                <span className="line__text">
                  <strong className="truncate">Partie mit {profiles[conversations[g.conversationId]!.peerId]?.nick ?? 'Unbekannt'}</strong>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <None>Eine Partie beginnst du in einem privaten Gespräch.</None>
      )}
    </Rubric>
  );
}

function RegionTile({ d, onRegion }: { d: Dashboard; onRegion: () => void }) {
  const near = useMemo(() => (d.region ? regionTopics({ country: 'DE', region: d.region }) : []), [d.region]);
  const traffic = useApp((s) => s.features.traffic);
  if (!d.region) {
    return (
      <Rubric title="Aus deiner Region">
        <AskRegion onRegion={onRegion}>Freiwillig, nur für dich sichtbar und jederzeit löschbar.</AskRegion>
      </Rubric>
    );
  }
  const events = d.events?.filter((e) => e.region === d.region).slice(0, 2) ?? [];
  return (
    <Rubric title={`Aus ${regionName(d.region)}`}>
      <Suggested near={near} />
      {events.length > 0 && <ul className="lines">{events.map((e) => <EventLine key={e.id} e={e} />)}</ul>}
      {traffic && !d.layout.tiles.includes('traffic') && <TrafficLines d={d} />}
      {!events.length && <None>Zurzeit sind keine Termine aus der Region angekündigt.</None>}
    </Rubric>
  );
}

export function Climb({ level, points }: { level: number; points: number }) {
  const [from, to] = [levelAt(level), levelAt(level + 1)];
  const at = level >= MAX_LEVEL ? 1 : Math.max(0, Math.min(1, (points - from) / (to - from)));
  return (
    <div className="climb">
      <div className="climb__bar" style={{ ['--at' as string]: at }} role="progressbar" aria-label={`Weg zu Level ${level + 1}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(at * 100)}>
        <i />
        <b />
      </div>
      <div className="climb__ends num">
        <strong>Level {level}</strong>
        <span>{level >= MAX_LEVEL ? 'Höchstes Level' : `Noch ${(to - points).toLocaleString('de-DE')} Punkte bis ${level + 1}`}</span>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- arranging */

/** Push notices that belong to a part. */
const BELL: Partial<Record<TileId, { pref: PrefKey; label: string }>> = {
  private: { pref: 'notifyPrivate', label: 'Bei neuen Nachrichten benachrichtigen' },
  notices: { pref: 'notifyMentions', label: 'Bei Erwähnungen und Antworten benachrichtigen' },
  dates: { pref: 'notifyEvents', label: 'Bei Änderungen an Terminen benachrichtigen' },
  traffic: { pref: 'notifyTraffic', label: 'Bei bestätigten Meldungen aus meiner Region benachrichtigen' },
  progress: { pref: 'notifyProgress', label: 'Bei neuen Auszeichnungen benachrichtigen' },
};

function Arrange({ now, onClose, onSaved }: { now: Dashboard; onClose: () => void; onSaved: () => Promise<void> }) {
  const features = useApp((s) => s.features);
  const prefs = useApp((s) => s.prefs);
  const rooms = useApp((s) => s.rooms);
  const [layout, setLayout] = useState<DashLayout>(now.layout);
  const [busy, setBusy] = useState(false);
  const usable = TILE_IDS.filter((t) => on(TILES[t].module, features));
  const shown = layout.tiles.filter((t) => usable.includes(t));
  const rest = usable.filter((t) => !shown.includes(t));
  const set = (tiles: TileId[]) => setLayout({ ...layout, tiles });
  const move = (i: number, by: number) => {
    const next = [...shown];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    set(next);
  };
  const places = [
    ...Object.entries(LINKS).filter(([, l]) => on(l.module, features)).map(([path, l]) => ({ path, label: l.label })),
    ...rooms.filter((r) => r.joined && r.status === 'active' && /^r-/.test(r.id)).map((r) => ({ path: `/rooms/${r.id}`, label: r.name })),
  ];
  const toggleLink = (p: string) => setLayout({ ...layout, links: layout.links.includes(p) ? layout.links.filter((x) => x !== p) : [...layout.links, p].slice(0, MAX_LINKS) });
  const finish = async (what: Promise<boolean>, said: string) => {
    setBusy(true);
    if (await what) {
      await onSaved();
      toast(said);
      onClose();
    }
    setBusy(false);
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title="Mein ONYVIQ anpassen"
      subtitle="Gilt auf allen deinen Geräten."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Abbrechen
          </Button>
          <Button variant="primary" busy={busy} onClick={() => void finish(companion.saveDashboard({ ...layout, tiles: shown }), 'Gespeichert')}>
            Speichern
          </Button>
        </>
      }
    >
      <h3 className="field-label">Sichtbar</h3>
      <ul className="arrange">
        {shown.map((t, i) => {
          const bell = BELL[t];
          return (
            <li key={t}>
              <div>
                <strong>{TILES[t].label}</strong>
                <small>{TILES[t].text}</small>
              </div>
              <span className="arrange__acts">
                <IconButton label={`${TILES[t].label} nach oben`} icon={<ArrowUp size={17} />} disabled={!i} onClick={() => move(i, -1)} />
                <IconButton label={`${TILES[t].label} nach unten`} icon={<ArrowDown size={17} />} disabled={i === shown.length - 1} onClick={() => move(i, 1)} />
                <IconButton label={`${TILES[t].label} ausblenden`} icon={<Eye size={19} />} onClick={() => set(shown.filter((x) => x !== t))} />
              </span>
              {bell && (
                <div className="arrange__bell">
                  <Toggle id={`bell-${t}`} checked={!!prefs[bell.pref]} onChange={(v) => setPrefs({ [bell.pref]: v })} label={bell.label} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {rest.length > 0 && (
        <>
          <h3 className="field-label">Ausgeblendet</h3>
          <ul className="arrange">
            {rest.map((t) => (
              <li key={t}>
                <div>
                  <strong>{TILES[t].label}</strong>
                  <small>{TILES[t].text}</small>
                </div>
                <span className="arrange__acts">
                  <IconButton label={`${TILES[t].label} einblenden`} icon={<EyeOff size={19} />} onClick={() => set([...shown, t])} />
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <h3 className="field-label">
        Schnellzugriffe <span className="num muted">{layout.links.length} von {MAX_LINKS}</span>
      </h3>
      <div className="chips">
        {places.map((p) => (
          <Chip key={p.path} selected={layout.links.includes(p.path)} onClick={() => toggleLink(p.path)}>
            {p.label}
          </Chip>
        ))}
      </div>
      <Toggle id="pref-start-mine" checked={!!prefs.startAtMine} onChange={(v) => setPrefs({ startAtMine: v })} label="Beim Öffnen hier beginnen" description="Sonst startet ONYVIQ im Global Chat." />
      {now.custom && (
        <button className="text-link" onClick={() => void finish(companion.resetDashboard(), 'Zurückgesetzt')}>
          Auf Vorgabe zurücksetzen
        </button>
      )}
    </Sheet>
  );
}
