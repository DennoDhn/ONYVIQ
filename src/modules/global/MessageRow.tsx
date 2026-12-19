import { memo, useState, type ReactNode } from 'react';
import { AlertCircle, Check, CheckCheck, Clock3, CornerUpLeft, Eye, MoreHorizontal, RotateCcw, SmilePlus } from 'lucide-react';
import type { Density, Message, PublicProfile, ReactionKind } from '../../domain/types';
import { REACTIONS } from '../../domain/types';
import { tokenize } from '../../domain/text';
import { playFx } from '../../design/eclipse/fx';
import { Avatar, RankMark, TeamBadge, TitleTag } from '../../design/components/primitives';

export type RowAction =
  | { type: 'actions' }
  | { type: 'reply' }
  | { type: 'react'; kind: ReactionKind }
  | { type: 'profile'; userId: string }
  | { type: 'mention'; nick: string }
  | { type: 'jump'; messageId: string }
  | { type: 'retry' }
  | { type: 'link'; href: string };

export interface RowProps {
  message: Message;
  author: PublicProfile | undefined;
  meId: string;
  meNick: string;
  density: Density;
  grouped: boolean;
  own: boolean;
  mentionsMe: boolean;
  replyAuthorNick?: string;
  replyState?: 'ok' | 'blocked' | 'filtered' | 'missing' | 'deleted';
  /** The quoted message is directly above: a small "↩ nick" marker replaces the quote line. */
  replyInline?: boolean;
  highlighted: boolean;
  animate: boolean;
  reduceCosmetics: boolean;
  allowLinks: boolean;
  quickTools: boolean;
  onAction: (m: Message, a: RowAction) => void;
}

const timeFmt = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });
const fullFmt = new Intl.DateTimeFormat('de-DE', { dateStyle: 'full', timeStyle: 'short' });

function Text({ m, meNick, allowLinks, onAction }: { m: Message; meNick?: string; allowLinks: boolean; onAction: RowProps['onAction'] }) {
  const out: ReactNode[] = [];
  tokenize(m.text).forEach((t, i) => {
    if (t.type === 'text') out.push(t.value);
    else if (t.type === 'mention') {
      const lead = t.value.startsWith('@') ? '' : t.value[0];
      const isMe = meNick && t.nick.toLowerCase() === meNick.toLowerCase();
      out.push(lead);
      out.push(
        <button
          key={i}
          className={`mention ${isMe ? 'mention--me' : ''}`}
          onClick={(e) => {
            e.stopPropagation();
            onAction(m, { type: 'mention', nick: t.nick });
          }}
        >
          @{t.nick}
        </button>,
      );
    } else if (allowLinks) {
      out.push(
        <a
          key={i}
          className="link"
          href={t.href}
          rel="noopener noreferrer nofollow ugc"
          target="_blank"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onAction(m, { type: 'link', href: t.href });
          }}
        >
          {t.value}
        </a>,
      );
    } else out.push(<span key={i} className="link link--inert">{t.value}</span>);
  });
  return <>{out}</>;
}

function Delivery({ m }: { m: Message }) {
  switch (m.delivery) {
    case 'pending':
      return (
        <span className="delivery delivery--pending" title="Wird gesendet">
          <Clock3 size={12} aria-hidden="true" />
          <span className="sr-only">Wird gesendet</span>
        </span>
      );
    case 'sent':
      return (
        <span className="delivery" title="Gesendet">
          <Check size={13} aria-hidden="true" />
          <span className="sr-only">Gesendet</span>
        </span>
      );
    case 'delivered':
      return (
        <span className="delivery" title="Zugestellt">
          <CheckCheck size={13} aria-hidden="true" />
          <span className="sr-only">Zugestellt</span>
        </span>
      );
    case 'read':
      return (
        <span className="delivery delivery--read" title="Gelesen">
          <CheckCheck size={13} aria-hidden="true" />
          <span className="sr-only">Gelesen</span>
        </span>
      );
    default:
      return null;
  }
}

function ProtectedImage({ m }: { m: Message }) {
  const [shown, setShown] = useState(false);
  const img = m.image!;
  return (
    <div className="msg__image" style={{ aspectRatio: `${img.width} / ${img.height}` }}>
      {shown ? (
        <img src={img.src} alt={img.alt} width={img.width} height={img.height} loading="lazy" decoding="async" />
      ) : (
        <button className="msg__image-cover" onClick={(e) => (e.stopPropagation(), setShown(true))}>
          <Eye size={18} aria-hidden="true" />
          <span>Geschützte Vorschau</span>
          <small>Tippen zum Anzeigen · Demo-Bild</small>
        </button>
      )}
    </div>
  );
}

function Reactions({ m, meId, onAction, compact }: { m: Message; meId: string; onAction: RowProps['onAction']; compact: boolean }) {
  const list = REACTIONS.filter((r) => (m.reactions[r.kind]?.length ?? 0) > 0);
  if (!list.length) return null;
  return (
    <div className={`reactions ${compact ? 'reactions--compact' : ''}`}>
      {list.map((r) => {
        const who = m.reactions[r.kind] ?? [];
        const mine = who.includes(meId);
        return (
          <button
            key={r.kind}
            className={`reaction ${mine ? 'is-mine' : ''}`}
            aria-pressed={mine}
            aria-label={`${r.label}: ${who.length}${mine ? ', auch von dir' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              if (!mine) playFx(e.currentTarget, 'pulse');
              onAction(m, { type: 'react', kind: r.kind });
            }}
          >
            <span aria-hidden="true">{r.emoji}</span>
            <span key={who.length} className="num reaction__count">{who.length > 99 ? '99+' : who.length}</span>
          </button>
        );
      })}
    </div>
  );
}

function ReplyQuote({ m, nick, state, onAction }: { m: Message; nick?: string; state: RowProps['replyState']; onAction: RowProps['onAction'] }) {
  const r = m.replyTo!;
  const text =
    state === 'blocked' ? 'Nachricht einer blockierten Person' : state === 'missing' ? 'Ursprüngliche Nachricht nicht mehr verfügbar' : state === 'deleted' ? 'Gelöschte Nachricht' : r.excerpt || 'Gelöschte Nachricht';
  return (
    <button
      className={`quote ${state !== 'ok' && state !== 'filtered' ? 'quote--muted' : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        if (state !== 'blocked') onAction(m, { type: 'jump', messageId: r.messageId });
      }}
    >
      <CornerUpLeft className="quote__icon" size={13} strokeWidth={2} aria-hidden="true" />
      <span className="sr-only">Antwort auf </span>
      <span className="quote__nick">{state === 'blocked' ? 'Blockiert' : nick}</span>
      <span className="quote__text">{text}</span>
    </button>
  );
}

export const MessageRow = memo(function MessageRow(p: RowProps) {
  const { message: m, author, density, grouped, own, onAction } = p;
  const time = timeFmt.format(m.createdAt);

  if (m.kind === 'system') {
    return (
      <div className="msg-system" data-id={m.id} role="note">
        <span className="msg-system__mark caps">System</span>
        <span className="msg-system__text">{m.text}</span>
      </div>
    );
  }

  const deleted = !!m.deleted;
  const nick = author?.nick ?? 'Unbekannt';
  const cosmetics = !p.reduceCosmetics;
  // ECLIPSE row meta: [rank insignia] nick · time · state · official role · title
  const meta = (
    <>
      {author?.rank && <RankMark rank={author.rank} />}
      <button className={`msg__nick ${cosmetics && author?.cosmetics?.nameAccent ? 'msg__nick--accent' : ''}`} onClick={(e) => (e.stopPropagation(), onAction(m, { type: 'profile', userId: m.authorId }))}>
        {nick}
      </button>
      {author?.teamBadge && <TeamBadge kind={author.teamBadge} />}
      {density !== 'compact' && (
        <time className="msg__time num" dateTime={new Date(m.createdAt).toISOString()} title={fullFmt.format(m.createdAt)}>
          {time}
        </time>
      )}
      {density !== 'compact' && m.editedAt && !deleted && <span className="msg__edited">bearbeitet</span>}
      {density !== 'compact' && own && <Delivery m={m} />}
      {author?.title && cosmetics && density !== 'compact' && <TitleTag title={author.title} />}
    </>
  );

  const body = deleted ? (
    <p className="msg__text msg__text--deleted">{m.deleted === 'moderation' ? 'Von der Moderation entfernt' : 'Nachricht gelöscht'}</p>
  ) : (
    <>
      {m.replyTo && !p.replyInline && <ReplyQuote m={m} nick={p.replyAuthorNick} state={p.replyState} onAction={onAction} />}
      {m.image && <ProtectedImage m={m} />}
      {m.text && (
        <p className="msg__text" dir="auto">
          {m.replyTo && p.replyInline && (
            <button
              className="msg__replyto"
              aria-label={`Antwort auf ${p.replyAuthorNick ?? ''}: „${m.replyTo.excerpt}“`}
              title={`Antwort auf ${p.replyAuthorNick ?? ''}: „${m.replyTo.excerpt}“`}
              onClick={(e) => (e.stopPropagation(), onAction(m, { type: 'jump', messageId: m.replyTo!.messageId }))}
            >
              <CornerUpLeft size={12} strokeWidth={2} aria-hidden="true" />
              <span className="msg__replyto-nick">{p.replyAuthorNick}</span>
            </button>
          )}
          <Text m={m} meNick={p.meNick} allowLinks={p.allowLinks} onAction={onAction} />
        </p>
      )}
    </>
  );

  const status = density === 'compact' && m.editedAt && !deleted ? <span className="msg__edited"> · bearbeitet</span> : null;

  const tools = p.quickTools && !deleted && (
    <div className="msg__tools" role="toolbar" aria-label="Nachrichtenaktionen">
      <button className="msg__tool" aria-label="Gefällt mir" title="Gefällt mir" onClick={(e) => (e.stopPropagation(), onAction(m, { type: 'react', kind: 'like' }))}>
        <span aria-hidden="true">👍</span>
      </button>
      <button className="msg__tool" aria-label="Reagieren" title="Reagieren" onClick={(e) => (e.stopPropagation(), onAction(m, { type: 'actions' }))}>
        <SmilePlus size={15} aria-hidden="true" />
      </button>
      <button className="msg__tool" aria-label="Antworten" title="Antworten" onClick={(e) => (e.stopPropagation(), onAction(m, { type: 'reply' }))}>
        <CornerUpLeft size={15} aria-hidden="true" />
      </button>
      <button className="msg__tool" aria-label="Mehr" title="Mehr" onClick={(e) => (e.stopPropagation(), onAction(m, { type: 'actions' }))}>
        <MoreHorizontal size={15} aria-hidden="true" />
      </button>
    </div>
  );

  const failed = m.delivery === 'failed' && (
    <div className="msg__failed" role="alert">
      <AlertCircle size={14} aria-hidden="true" />
      <span>Nicht gesendet.</span>
      <button onClick={(e) => (e.stopPropagation(), onAction(m, { type: 'retry' }))}>
        <RotateCcw size={13} aria-hidden="true" /> Erneut senden
      </button>
    </div>
  );
  const pendingNote = m.delivery === 'pending' && <div className="msg__pending">Wird gesendet, sobald eine Verbindung besteht …</div>;

  const cls = [
    'msg',
    `msg--${density}`,
    own ? 'msg--own' : 'msg--other',
    grouped ? 'msg--grouped' : '',
    p.mentionsMe ? 'msg--mention' : '',
    p.highlighted ? 'msg--highlight' : '',
    p.animate ? 'msg--enter' : '',
    deleted ? 'msg--deleted' : '',
    cosmetics && author?.rank ? `msg--rank-${author.rank}` : '',
    author?.teamBadge ? 'msg--official' : '',
  ].join(' ');

  const open = () => onAction(m, { type: 'actions' });
  const onKey = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      open();
    }
  };

  if (density === 'compact') {
    return (
      <div className={cls} data-id={m.id}>
        <div className="msg__line" tabIndex={0} onClick={open} onKeyDown={onKey}>
          <time className="msg__time num" dateTime={new Date(m.createdAt).toISOString()}>
            {time}
          </time>
          <span className="msg__who">{meta}</span>
          <div className="msg__content">
            {body}
            {status}
            <Reactions m={m} meId={p.meId} onAction={onAction} compact />
            {failed}
            {pendingNote}
          </div>
          {own && <Delivery m={m} />}
        </div>
        {tools}
      </div>
    );
  }

  return (
    <div className={cls} data-id={m.id}>
      <div className="msg__gutter">
        {!grouped && (
          <button className="msg__avatar" onClick={(e) => (e.stopPropagation(), onAction(m, { type: 'profile', userId: m.authorId }))}>
            <span className="sr-only">Profil von {nick}</span>
            <Avatar profile={author} size={density === 'comfort' ? 52 : 40} plain={!cosmetics} presence={author?.presence === 'online' ? 'online' : undefined} />
          </button>
        )}
      </div>
      <div className="msg__main">
        {!grouped && <div className="msg__meta">{meta}</div>}
        <div className="msg__bubble" tabIndex={0} onClick={open} onKeyDown={onKey}>
          {own && <span className="sr-only">Deine Nachricht: </span>}
          {body}
          {grouped && m.editedAt && !deleted && <span className="msg__edited"> · bearbeitet</span>}
          {grouped && own && <Delivery m={m} />}
        </div>
        <Reactions m={m} meId={p.meId} onAction={onAction} compact={false} />
        {failed}
        {pendingNote}
      </div>
      {tools}
    </div>
  );
});
