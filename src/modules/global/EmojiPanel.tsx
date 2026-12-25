import { useEffect, useMemo, useRef, useState } from 'react';
import { EMOJI_GROUPS, pushRecentEmoji, recentEmojis } from './emoji';

export function EmojiPanel({ onPick, onClose }: { onPick: (e: string) => void; onClose: () => void }) {
  const recent = useMemo(() => recentEmojis(), []);
  const groups = recent.length ? [{ id: 'recent', label: 'Zuletzt', emojis: recent }, ...EMOJI_GROUPS] : EMOJI_GROUPS;
  const [active, setActive] = useState(groups[0]!.id);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (ref.current && !ref.current.contains(t) && !t.closest('.composer__tool')) onClose();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [onClose]);
  const group = groups.find((g) => g.id === active) ?? groups[0]!;
  return (
    <div className="emoji-panel" ref={ref} role="dialog" aria-label="Emojis">
      <div className="emoji-panel__tabs" role="tablist">
        {groups.map((g) => (
          <button key={g.id} role="tab" aria-selected={g.id === active} className={`emoji-panel__tab ${g.id === active ? 'is-on' : ''}`} onClick={() => setActive(g.id)} title={g.label} aria-label={g.label}>
            <span aria-hidden="true">{g.emojis[0]}</span>
          </button>
        ))}
      </div>
      <p className="emoji-panel__label caps">{group.label}</p>
      <div className="emoji-panel__grid" role="tabpanel">
        {group.emojis.map((e) => (
          <button key={e} className="emoji-panel__cell" onClick={() => (pushRecentEmoji(e), onPick(e))} aria-label={e}>
            {e}
          </button>
        ))}
      </div>
    </div>
  );
}
