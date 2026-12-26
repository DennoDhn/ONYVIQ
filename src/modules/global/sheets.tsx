import { useEffect, useState } from 'react';
import { Pencil, ProfileIcon, Reply, Search } from '../../design/icons';
import { Bookmark, BookmarkOn, Copy, Flag, ShieldBan, Trash, VolumeX } from '../../design/icons/more';
import type { Id, Interest, Message, PublicProfile } from '../../domain/types';
import { REACTIONS } from '../../domain/types';
import { Sheet } from '../../design/components/Sheet';
import { Avatar, Button, Chip, EmptyState, Toggle } from '../../design/components/primitives';
import { TEXT } from '#adapter/ui';
import { searchMessages } from '#adapter/later';
import { EMPTY_FILTER, filterCount, type ChatFilter } from './filter';
import { INTEREST_LABEL } from '../identity/labels';

/* ----------------------------------------------------------- message actions */

export function ActionsSheet({
  message,
  author,
  own,
  saved,
  meId,
  onClose,
  onReact,
  onReply,
  onCopy,
  onSave,
  onEdit,
  onDelete,
  onDiscard,
  onRemove,
  onProfile,
  onMute,
  onBlock,
  onReport,
}: {
  message: Message | null;
  author?: PublicProfile;
  own: boolean;
  saved: boolean;
  meId: Id;
  onClose: () => void;
  onReact: (k: (typeof REACTIONS)[number]['kind']) => void;
  onReply: () => void;
  onCopy: () => void;
  onSave: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onDiscard: () => void;
  /** Only for the team: remove for everyone, with a reason. */
  onRemove?: (reason: string) => void;
  onProfile: () => void;
  onMute: () => void;
  /** Only with ModBOT, which explains first what blocking means. */
  onBlock?: () => void;
  onReport: () => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [reason, setReason] = useState('');
  if (!message) return null;
  const deleted = !!message.deleted;
  // Not on the server yet: nobody else can see, quote or react to it.
  const unsent = message.delivery === 'pending' || message.delivery === 'failed';
  const run = (fn: () => void) => () => {
    fn();
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={own ? 'Deine Nachricht' : `Nachricht von ${author?.nick ?? 'Unbekannt'}`} size="sm" className="actions-sheet">
      {!deleted && <p className="actions-sheet__preview">{message.text || message.image?.alt}</p>}
      {!deleted && !unsent && (
        <div className="react-row" role="group" aria-label="Reagieren">
          {REACTIONS.map((r) => {
            const mine = message.reactions[r.kind]?.includes(meId);
            return (
              <button key={r.kind} className={`react-row__btn ${mine ? 'is-mine' : ''}`} aria-pressed={!!mine} onClick={run(() => onReact(r.kind))}>
                <span className="react-row__emoji" aria-hidden="true">
                  {r.emoji}
                </span>
                <span className="react-row__label">{r.label}</span>
              </button>
            );
          })}
        </div>
      )}
      <ul className="menu">
        {!deleted && !unsent && (
          <li>
            <button className="menu__item" onClick={run(onReply)}>
              <Reply size={18} /> Antworten
            </button>
          </li>
        )}
        {!deleted && message.text && (
          <li>
            <button className="menu__item" onClick={run(onCopy)}>
              <Copy size={18} /> Text kopieren
            </button>
          </li>
        )}
        {!deleted && !unsent && (
          <li>
            <button className="menu__item" onClick={run(onSave)}>
              {saved ? <BookmarkOn size={18} /> : <Bookmark size={18} />} {saved ? 'Nicht mehr speichern' : 'Privat speichern'}
            </button>
          </li>
        )}
        {own && !deleted && !unsent && message.text && (
          <li>
            <button className="menu__item" onClick={run(onEdit)}>
              <Pencil size={18} /> Bearbeiten
            </button>
          </li>
        )}
        {unsent && (
          <li>
            <button className="menu__item menu__item--danger" onClick={run(onDiscard)}>
              <Trash size={18} /> Nicht senden
            </button>
          </li>
        )}
        {own && !deleted && !unsent && (
          <li>
            {confirmDelete ? (
              <div className="menu__confirm">
                <span>Nachricht für alle löschen?</span>
                <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>
                  Abbrechen
                </Button>
                <Button variant="danger" size="sm" onClick={run(onDelete)}>
                  Löschen
                </Button>
              </div>
            ) : (
              <button className="menu__item menu__item--danger" onClick={() => setConfirmDelete(true)}>
                <Trash size={18} /> Löschen
              </button>
            )}
          </li>
        )}
        {!own && (
          <>
            <li>
              <button className="menu__item" onClick={run(onProfile)}>
                <ProfileIcon size={18} /> Profil ansehen
              </button>
            </li>
            <li>
              <button className="menu__item" onClick={run(onMute)}>
                <VolumeX size={18} /> {author?.alias ? 'Vorerst ausblenden' : `${author?.nick ?? 'Person'} stummschalten`}
              </button>
            </li>
            {onBlock && !author?.alias && (
              <li>
                <button className="menu__item" onClick={run(onBlock)}>
                  <ShieldBan size={18} /> {author?.nick ?? 'Person'} blockieren
                </button>
              </li>
            )}
            <li>
              <button className="menu__item menu__item--danger" onClick={run(onReport)}>
                <Flag size={18} /> Melden
              </button>
            </li>
            {onRemove && !deleted && (
              <li>
                {removing ? (
                  <form
                    className="menu__form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (reason.trim().length >= 8) run(() => onRemove(reason.trim()))();
                    }}
                  >
                    <label className="field">
                      <span className="field-label">Begründung (wird protokolliert)</span>
                      <input className="input" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} autoFocus />
                    </label>
                    <Button variant="danger" size="sm" type="submit" disabled={reason.trim().length < 8}>
                      Für alle entfernen
                    </Button>
                  </form>
                ) : (
                  <button className="menu__item menu__item--danger" onClick={() => setRemoving(true)}>
                    <Trash size={18} /> Als Team entfernen
                  </button>
                )}
              </li>
            )}
          </>
        )}
      </ul>
    </Sheet>
  );
}

/* --------------------------------------------------------------- search */

const timeFmt = new Intl.DateTimeFormat('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' });

function Highlight({ text, q }: { text: string; q: string }) {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0 || !q) return <>{text}</>;
  const start = Math.max(0, i - 40);
  return (
    <>
      {start > 0 && '…'}
      {text.slice(start, i)}
      <mark>{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length, i + q.length + 80)}
    </>
  );
}

export function SearchSheet({
  open,
  onClose,
  channelId,
  hidden,
  profiles,
  saved,
  onJump,
}: {
  open: boolean;
  onClose: () => void;
  channelId: Id;
  hidden: (authorId: Id) => boolean;
  profiles: Record<Id, PublicProfile>;
  saved: { messageId: Id; authorNick: string; text: string; channelId: Id }[];
  onJump: (id: Id) => void;
}) {
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<'search' | 'saved'>('search');
  const [results, setResults] = useState<Message[]>([]);
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  useEffect(() => {
    const query = q.trim();
    if (!open || query.length < 2) {
      setResults([]);
      setState('idle');
      return;
    }
    let current = true;
    setState('busy');
    const t = setTimeout(() => {
      searchMessages(channelId, query).then(
        (r) => current && (setResults(r.filter((m) => !hidden(m.authorId))), setState('done')),
        () => current && setState('error'),
      );
    }, 220);
    return () => {
      current = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, channelId, open]);

  return (
    <Sheet open={open} onClose={onClose} title="Suchen" initialFocus="input" size="md">
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'search'} className={`tabs__item ${tab === 'search' ? 'is-on' : ''}`} onClick={() => setTab('search')}>
          Verlauf
        </button>
        <button role="tab" aria-selected={tab === 'saved'} className={`tabs__item ${tab === 'saved' ? 'is-on' : ''}`} onClick={() => setTab('saved')}>
          Gespeichert <span className="num tabs__count">{saved.length}</span>
        </button>
      </div>
      {tab === 'search' ? (
        <>
          <div className="search-field">
            <Search size={17} aria-hidden="true" />
            <input type="search" placeholder="Text oder @Nickname" value={q} onChange={(e) => setQ(e.target.value)} aria-label={TEXT.searchLabel} />
          </div>
          <p className="hint" role={state === 'error' ? 'alert' : 'status'}>
            {state === 'error' ? 'Die Suche ist gerade nicht erreichbar.' : state === 'busy' ? 'Suche läuft …' : TEXT.searchHint}
          </p>
          {state === 'done' && results.length === 0 && <EmptyState title="Keine Treffer">Versuche ein anderes Wort oder einen Nickname.</EmptyState>}
          <ul className="results">
            {results.map((m) => (
              <li key={m.id}>
                <button
                  className="result"
                  onClick={() => {
                    onClose();
                    setTimeout(() => onJump(m.id), 60);
                  }}
                >
                  <Avatar profile={profiles[m.authorId]} size={28} />
                  <span className="result__body">
                    <span className="result__meta">
                      <strong>{profiles[m.authorId]?.nick}</strong>
                      <span className="num">{timeFmt.format(m.createdAt)}</span>
                    </span>
                    <span className="result__text">
                      <Highlight text={m.text} q={q.trim().replace(/^@/, '')} />
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : saved.length === 0 ? (
        <EmptyState icon={<Bookmark size={22} />} title="Noch nichts gespeichert">
          Tippe auf eine Nachricht und wähle „Privat speichern“. Nur du siehst diese Liste.
        </EmptyState>
      ) : (
        <ul className="results">
          {saved.map((s) => (
            <li key={s.messageId}>
              <button
                className="result"
                onClick={() => {
                  onClose();
                  setTimeout(() => onJump(s.messageId), 60);
                }}
              >
                <span className="result__body">
                  <span className="result__meta">
                    <strong>{s.authorNick}</strong>
                  </span>
                  <span className="result__text">{s.text}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

/* --------------------------------------------------------------- filter */


export function FilterSheet({
  open,
  onClose,
  filter,
  onChange,
  interests,
  recentAuthors,
}: {
  open: boolean;
  onClose: () => void;
  filter: ChatFilter;
  onChange: (f: ChatFilter) => void;
  interests: Interest[];
  recentAuthors: PublicProfile[];
}) {
  const toggleInterest = (i: Interest) => onChange({ ...filter, interests: filter.interests.includes(i) ? filter.interests.filter((x) => x !== i) : [...filter.interests, i] });
  const togglePerson = (id: Id) => onChange({ ...filter, people: filter.people.includes(id) ? filter.people.filter((x) => x !== id) : [...filter.people, id] });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Ansicht filtern"
      subtitle="Filter ändern nur deine Ansicht. Der Chat bleibt für alle gleich."
      footer={
        <>
          <Button variant="ghost" onClick={() => onChange(EMPTY_FILTER)} disabled={!filterCount(filter)}>
            Alle anzeigen
          </Button>
          <Button variant="primary" onClick={onClose}>
            Fertig
          </Button>
        </>
      }
    >
      <h3 className="field-label">Interessen</h3>
      <p className="hint">Zeigt Nachrichten von Personen, die dieses Interesse öffentlich angeben.</p>
      <div className="chips">
        {interests.map((i) => (
          <Chip key={i} selected={filter.interests.includes(i)} onClick={() => toggleInterest(i)}>
            {INTEREST_LABEL[i]}
          </Chip>
        ))}
      </div>
      <div className="divider" />
      <Toggle id="flt-personal" checked={filter.personal} onChange={(v) => onChange({ ...filter, personal: v })} label="Nur an mich" description="Erwähnungen, Antworten auf dich und deine eigenen Nachrichten." />
      <div className="divider" />
      <h3 className="field-label">Bestimmte Personen</h3>
      {recentAuthors.length === 0 ? (
        <p className="hint">Noch keine aktiven Personen.</p>
      ) : (
        <div className="chips">
          {recentAuthors.slice(0, 16).map((p) => (
            <Chip key={p.id} selected={filter.people.includes(p.id)} onClick={() => togglePerson(p.id)} icon={<Avatar profile={p} size={18} plain />}>
              {p.nick}
            </Chip>
          ))}
        </div>
      )}
    </Sheet>
  );
}
