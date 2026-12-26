import { useState } from 'react';
import { ChevronLeft } from '../../design/icons';
import { BellPlus, BellRing, IdeaIcon } from '../../design/icons/more';
import type { Topic } from '../../domain/types';
import { useApp } from '../../state/store';
import { useCommunities } from '../../state/communities';
import { followTopic } from '#adapter/communities';
import { navigate } from '../../app/router';
import { Button, IconButton } from '../../design/components/primitives';
import { RoomEmblem } from '../global/parts';
import { ApplySheet } from './ApplySheet';
import { RoomItem } from './RoomItem';

/** One theme world: its rooms, and the topics that still wait for one. */
export function WorldView({ world }: { world: Topic }) {
  const [applying, setApplying] = useState(false);
  return (
    <div className="world">
      <header className="world__head">
        <IconButton label="Zurück" icon={<ChevronLeft size={22} />} onClick={() => navigate('/rooms')} className="chat-head__back" />
        <RoomEmblem room={{ hue: world.hue, glyph: world.glyph, category: 'topic' }} size={52} />
        <div className="world__title">
          <h1>{world.name}</h1>
          <p>{world.description}</p>
        </div>
      </header>
      <TopicRooms world={world} />
      <div className="world__foot">
        <Button icon={<IdeaIcon size={17} />} onClick={() => setApplying(true)}>
          Raum beantragen
        </Button>
        <p className="hint">Ein Raum entsteht, wenn sich genug Menschen dafür interessieren. So bleibt es lebendig statt leer.</p>
      </div>
      {applying && <ApplySheet world={world} onClose={() => setApplying(false)} />}
    </div>
  );
}

/** Rooms and topics of one world. Also used inside a protected area. */
export function TopicRooms({ world }: { world: Topic }) {
  const favorites = useApp((s) => s.favoritesRooms);
  const rooms = useApp((s) => s.rooms);
  const all = useCommunities((s) => s.topics);
  const topics = [world, ...all.filter((t) => t.parentId === world.id)];
  const groups = topics.map((t) => ({ topic: t, rooms: rooms.filter((r) => r.topicId === t.id) }));
  const waiting = groups.filter((g) => g.topic.parentId && !g.rooms.some((r) => r.status === 'active'));
  return (
    <>
      <FollowButton topic={world} wide />
      {groups
        .filter((g) => g.rooms.length)
        .map((g) => (
          <section key={g.topic.id} aria-label={g.topic.name}>
            <h2 className="caps list-label">{g.topic.id === world.id ? 'Räume' : g.topic.name}</h2>
            <ul className="room-list">
              {g.rooms.map((r) => (
                <RoomItem key={r.id} room={r} favorite={favorites.includes(r.id)} />
              ))}
            </ul>
          </section>
        ))}
      {waiting.length > 0 && (
        <section aria-label="Themen ohne Raum">
          <h2 className="caps list-label">Noch ohne Raum</h2>
          <ul className="topic-list">
            {waiting.map((g) => (
              <li key={g.topic.id}>
                <span>{g.topic.name}</span>
                <FollowButton topic={g.topic} />
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="hint list-label">Welchen Themen du folgst, sieht niemand außer dir. Das Team sieht nur, wie viele sich für ein Thema interessieren.</p>
    </>
  );
}

function FollowButton({ topic, wide }: { topic: Topic; wide?: boolean }) {
  const on = useCommunities((s) => s.follows.includes(topic.id));
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    setBusy(true);
    await followTopic(topic.id, !on);
    setBusy(false);
  };
  return (
    <Button size="sm" className={wide ? 'world__follow' : ''} variant={on ? 'secondary' : 'ghost'} aria-pressed={on} aria-label={`${on ? 'Du folgst' : wide ? 'Bei neuen Räumen benachrichtigen' : 'Folgen'}: ${topic.name}`} disabled={busy} icon={on ? <BellRing size={16} /> : <BellPlus size={16} />} onClick={() => void toggle()}>
      {on ? 'Du folgst' : wide ? 'Bei neuen Räumen benachrichtigen' : 'Folgen'}
    </Button>
  );
}
