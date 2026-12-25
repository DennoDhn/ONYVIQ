import { memo } from 'react';
import type { Id, PublicProfile, Room } from '../../domain/types';
import { LogoMark } from '../../design/Logo';
import { TEXT } from '#adapter/ui';
import { useApp } from '../../state/store';

export const RoomEmblem = memo(function RoomEmblem({ room, size = 40 }: { room: Pick<Room, 'hue' | 'glyph' | 'category'>; size?: number }) {
  if (room.category === 'global') {
    return (
      <span className="emblem emblem--global" style={{ width: size, height: size }} aria-hidden="true">
        <LogoMark size={Math.round(size * 0.62)} />
      </span>
    );
  }
  return (
    <span className="emblem" style={{ width: size, height: size, ['--hue' as string]: room.hue, fontSize: size * 0.42 }} aria-hidden="true">
      {room.glyph}
    </span>
  );
});

function typingText(ids: Id[], profiles: Record<Id, PublicProfile>): string {
  const names = ids.map((id) => profiles[id]?.nick).filter(Boolean) as string[];
  if (!names.length) return '';
  if (names.length === 1) return `${names[0]} schreibt`;
  if (names.length === 2) return `${names[0]} und ${names[1]} schreiben`;
  return `${names[0]} und ${names.length - 1} weitere schreiben`;
}

/** Fixed-height subline: presence count or typing indicator, never shifting the header. */
export function Subline({ channelId, presence, extra, lead }: { channelId: Id; presence?: number; extra?: string; lead?: string }) {
  const typing = useApp((s) => s.channels[channelId]?.typing);
  const profiles = useApp((s) => s.profiles);
  const blocked = useApp((s) => s.blocked);
  const t = typingText((typing ?? []).filter((id) => !blocked.includes(id)), profiles);
  const mark = lead && (
    <>
      <span className="subline__lead">{lead}</span>
      <span className="subline__dot" aria-hidden="true">
        •
      </span>
    </>
  );
  return (
    <span className="subline">
      {t ? (
        <>
        {mark}
        <span className="subline__typing" aria-live="polite">
          <span className="typing-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span className="truncate">{t}</span>
        </span>
        </>
      ) : (
        <span className="subline__presence">
          {mark}
          {presence !== undefined && (
            <>
              <span className="presence-dot presence-dot--online presence-dot--inline" aria-hidden="true" />
              <span className="num">{presence.toLocaleString('de-DE')}</span>&nbsp;online
            </>
          )}
          {extra && <span className="subline__extra">{extra}</span>}
          {TEXT.simulated && !lead && <span className="subline__sim">&nbsp;· {TEXT.simulated}</span>}
        </span>
      )}
    </span>
  );
}
