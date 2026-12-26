import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { EventsIcon, Info, MarketIcon, MineIcon, ModBotIcon, RoomsIcon, TrafficIcon, type Icon } from '../../design/icons';
import { BugIcon, Download, Flag, IdeaIcon, QuietIcon, RankIcon, Scroll, ShieldBan, SupportIcon, VolumeX } from '../../design/icons/more';
import type { Command, CommandId } from '../../domain/commands';
import type { Id } from '../../domain/types';
import { needInfo, suggestions, useBot } from './run';
import './modbot.css';

export const COMMAND_ICON: Record<CommandId, Icon> = {
  mod: ModBotIcon, hilfe: Info, melden: Flag, blockieren: ShieldBan, stumm: VolumeX, ruhe: QuietIcon, regeln: Scroll, support: SupportIcon, raeume: RoomsIcon, idee: IdeaIcon, bug: BugIcon, app: Download,
  mein: MineIcon, fortschritt: RankIcon, verkehr: TrafficIcon, termine: EventsIcon, markt: MarketIcon,
};
export interface SlashHandle {
  /** Takes a key of the text field. True when it was used here. */
  key: (e: { key: string; shiftKey: boolean }) => boolean;
}

/** Overview of the commands while somebody types a slash. Only on this screen. */
export function SlashMenu({ text, channelId, onPick, ref }: { text: string; channelId: Id; onPick: (c: Command, complete: boolean) => void; ref: Ref<SlashHandle> }) {
  useBot((s) => s.info);
  useEffect(() => void needInfo(), []);
  const [at, setAt] = useState(0);
  useEffect(() => setAt(0), [text]);
  const list = suggestions(text, channelId);
  const box = useRef<HTMLUListElement>(null);
  const i = Math.min(at, list.length - 1);
  useEffect(() => {
    // Within the list only: scrolling the page would push the chat away.
    const el = box.current?.children[i] as HTMLElement | undefined;
    if (el && box.current) box.current.scrollTop = Math.min(el.offsetTop - 8, Math.max(box.current.scrollTop, el.offsetTop + el.offsetHeight - box.current.clientHeight + 8));
  }, [i]);
  useImperativeHandle(ref, () => ({
    key: (e) => {
      const c = list[i];
      if (!c) return false;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') setAt((i + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length);
      else if (e.key === 'Tab' && !e.shiftKey) onPick(c, true);
      else if (e.key === 'Enter' && !e.shiftKey) onPick(c, false);
      else return false;
      return true;
    },
  }));
  if (!list.length) return null;
  return (
    <div className="slash">
      <p className="slash__head">
        <ModBotIcon size={16} aria-hidden="true" /> Befehle <span>Nur für dich, wird nicht gesendet</span>
      </p>
      <ul ref={box} role="listbox" aria-label="Befehle von ModBOT" id="slash-list">
        {list.map((c, n) => {
          const Icon = COMMAND_ICON[c.id];
          return (
            <li key={c.id} role="option" aria-selected={n === i}>
              <button tabIndex={-1} className={`slash__item ${n === i ? 'is-on' : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(c, false)}>
                <Icon size={19} aria-hidden="true" />
                <span>
                  <b>/{c.name}</b>
                  {c.arg && <i>{c.arg === 'person' ? ' Nickname' : ' deine Frage'}</i>}
                  <small>{c.text}</small>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
