import { Lock, Star } from '../../design/icons/more';
import type { Room } from '../../domain/types';
import { kindOf, ROOM_KIND } from '../../domain/rooms';
import { useApp } from '../../state/store';
import { toggleFavoriteRoom } from '#adapter/later';
import { navigate } from '../../app/router';
import { RoomEmblem } from '../global/parts';

const timeFmt = new Intl.DateTimeFormat('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' });

export function RoomItem({ room, active, favorite, note }: { room: Room; active?: boolean; favorite: boolean; note?: string }) {
  const closed = room.status !== 'active';
  const event = useApp((s) => s.events.find((e) => e.roomId === room.id));
  const online = useApp((s) => s.online[room.id]);
  const kind = kindOf(room);
  const facts = [online !== undefined && `${online}\u00a0online`, room.joined === false && 'Beitritt möglich', kind !== 'open' && ROOM_KIND[kind].label].filter(Boolean);
  return (
    <li className={`room-item ${active ? 'is-active' : ''} ${closed ? 'is-closed' : ''}`}>
      <button className="room-item__main" onClick={() => navigate(`/rooms/${room.id}`)} aria-current={active ? 'page' : undefined}>
        <RoomEmblem room={room} size={44} />
        <span className="room-item__text">
          <span className="room-item__name truncate">{room.name}</span>
          <span className="room-item__desc truncate">{note ?? room.description}</span>
          <span className="room-item__meta">
            {closed ? (
              <span className="room-item__closed">
                <Lock size={11} aria-hidden="true" /> Geschlossen · Archiv
              </span>
            ) : room.gate ? (
              <span className="room-item__closed">
                <Lock size={11} aria-hidden="true" /> {room.gate.request?.status === 'open' ? 'Anfrage läuft' : ROOM_KIND[kind].label}
              </span>
            ) : (
              <>
                {facts.join('\u00a0· ')}
                {event && (
                  <span className="room-item__event">
                    {facts.length > 0 && '· '}
                    <span className="num">{timeFmt.format(event.startsAt)}</span> {event.title}
                  </span>
                )}
              </>
            )}
          </span>
        </span>
      </button>
      {!room.gate && (
        <button className={`room-item__fav ${favorite ? 'is-on' : ''}`} aria-pressed={favorite} aria-label={favorite ? `${room.name} aus Favoriten entfernen` : `${room.name} zu Favoriten`} onClick={() => toggleFavoriteRoom(room.id)}>
          <Star size={17} aria-hidden="true" fill={favorite ? 'currentColor' : 'none'} />
        </button>
      )}
    </li>
  );
}
