import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, CornerUpLeft, ImagePlus, Pencil, Smile, Timer, X } from 'lucide-react';
import type { Id, Message, MessageImage, PublicProfile } from '../../domain/types';
import { checkSend, DEFAULT_SEND_POLICY } from '../../domain/rateLimit';
import { graphemeLength, validateMessage, validationMessage } from '../../domain/text';
import { EMOJI_GROUPS, pushRecentEmoji, recentEmojis } from './emoji';
import { useApp } from '../../state/store';
import { ui } from '../../state/ui';
import { Avatar } from '../../design/components/primitives';
import { EclipseSendButton } from '../../design/eclipse/Eclipse';

const drafts = new Map<Id, string>();
try {
  const raw = sessionStorage.getItem('onyviq.drafts');
  if (raw) for (const [k, v] of Object.entries(JSON.parse(raw) as Record<string, string>)) drafts.set(k, v);
} catch {
  /* ignore */
}
function saveDrafts() {
  try {
    sessionStorage.setItem('onyviq.drafts', JSON.stringify(Object.fromEntries(drafts)));
  } catch {
    /* ignore */
  }
}

export const DEMO_IMAGES: MessageImage[] = [
  { src: 'demo/weser-sunset.svg', alt: 'Illustration: Sonnenuntergang über einem Fluss (fiktives Demo-Bild)', width: 1200, height: 800 },
  { src: 'demo/harbour-night.svg', alt: 'Illustration: Hafen bei Nacht mit Lichtern (fiktives Demo-Bild)', width: 1200, height: 800 },
  { src: 'demo/coffee-table.svg', alt: 'Illustration: Kaffeetasse auf einem Holztisch (fiktives Demo-Bild)', width: 1200, height: 900 },
];

interface Props {
  channelId: Id;
  placeholder: string;
  maxLength: number;
  slowModeSeconds: number;
  replyTo: Message | null;
  replyNick?: string;
  editing: Message | null;
  onCancelContext: () => void;
  onSend: (text: string, image?: MessageImage) => void;
  onEdit: (text: string) => void;
  disabledReason?: string;
  allowImages: boolean;
  mentionPool: PublicProfile[];
}

function useCountdown(until: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until <= now) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [until, now]);
  return Math.max(0, until - now);
}

export function Composer(p: Props) {
  const narrow = useNarrow();
  const ref = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState(() => drafts.get(p.channelId) ?? '');
  const [error, setError] = useState<string | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [imagesOpen, setImagesOpen] = useState(false);
  // A focused field that unmounts (route change) fires no blur: release the typing layout.
  useEffect(() => () => ui.setComposerFocused(false), []);
  const [image, setImage] = useState<MessageImage | null>(null);
  const [mentionIdx, setMentionIdx] = useState(0);
  const [caret, setCaret] = useState(0);
  const enterPref = useApp((s) => s.prefs.enter);
  const sendLog = useApp((s) => s.sendLog[p.channelId]);
  const recentOwn = useApp((s) => s.recentOwn[p.channelId]);
  const [blockedUntil, setBlockedUntil] = useState(0);
  const [sending, setSending] = useState(false);
  const [sentCount, setSentCount] = useState(0);
  const sendTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(sendTimer.current), []);
  const wait = useCountdown(blockedUntil);

  // Channel switch: restore that channel's draft.
  useEffect(() => {
    setText(drafts.get(p.channelId) ?? '');
    setError(null);
    setImage(null);
  }, [p.channelId]);

  // Editing: prefill.
  useEffect(() => {
    if (p.editing) {
      setText(p.editing.text);
      requestAnimationFrame(() => {
        ref.current?.focus();
        const len = ref.current?.value.length ?? 0;
        ref.current?.setSelectionRange(len, len);
      });
    }
  }, [p.editing]);

  useEffect(() => {
    if (p.replyTo) ref.current?.focus();
  }, [p.replyTo]);

  // Slow mode countdown derived from the last own message.
  useEffect(() => {
    const last = sendLog?.[sendLog.length - 1];
    if (p.slowModeSeconds > 0 && last) setBlockedUntil(Math.max(blockedUntil, last + p.slowModeSeconds * 1000));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sendLog, p.slowModeSeconds]);

  // Auto-size.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [text]);

  const update = (v: string) => {
    setText(v);
    setError(null);
    if (!p.editing) {
      if (v) drafts.set(p.channelId, v);
      else drafts.delete(p.channelId);
      saveDrafts();
    }
  };

  /* ------------------------------------------------------------ mentions */

  const mentionQuery = useMemo(() => {
    const before = text.slice(0, caret);
    const m = /(^|\s)@([\p{L}\p{N}_.-]{0,20})$/u.exec(before);
    return m ? m[2]! : null;
  }, [text, caret]);

  const mentionHits = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    return p.mentionPool.filter((x) => x.nick.toLowerCase().startsWith(q)).slice(0, 6);
  }, [mentionQuery, p.mentionPool]);

  const insertMention = (nick: string) => {
    const before = text.slice(0, caret).replace(/@([\p{L}\p{N}_.-]{0,20})$/u, `@${nick} `);
    const next = before + text.slice(caret);
    update(next);
    requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.setSelectionRange(before.length, before.length);
      setCaret(before.length);
    });
  };

  /* -------------------------------------------------------------- submit */

  const length = graphemeLength(text);
  const canSend = (!!text.trim() || !!image) && !p.disabledReason && wait === 0 && length <= p.maxLength;

  const submit = useCallback(() => {
    if (p.disabledReason) return;
    if (p.editing) {
      const issue = validateMessage(text, { maxLength: p.maxLength });
      if (issue) return setError(validationMessage(issue));
      p.onEdit(text);
      setText(drafts.get(p.channelId) ?? '');
      return;
    }
    if (!image) {
      const issue = validateMessage(text, { maxLength: p.maxLength, recentOwnTexts: recentOwn });
      if (issue) return setError(validationMessage(issue));
    }
    const check = checkSend(sendLog ?? [], Date.now(), { ...DEFAULT_SEND_POLICY, slowModeSeconds: p.slowModeSeconds });
    if (!check.ok) {
      setBlockedUntil(Date.now() + check.waitMs);
      setError(check.reason === 'slow-mode' ? 'Slow Mode ist aktiv. Gleich kannst du wieder schreiben.' : 'Kurz durchatmen – du hast gerade viele Nachrichten gesendet.');
      return;
    }
    p.onSend(text, image ?? undefined);
    // Short confirmation on the send blade: one light sweep, the plane lifts off and returns.
    clearTimeout(sendTimer.current);
    setSending(true);
    setSentCount((n) => n + 1);
    sendTimer.current = setTimeout(() => setSending(false), 620);
    setText('');
    setImage(null);
    drafts.delete(p.channelId);
    saveDrafts();
    setEmojiOpen(false);
    ref.current?.focus();
  }, [p, text, image, recentOwn, sendLog]);

  const isTouch = typeof matchMedia !== 'undefined' && matchMedia('(hover: none)').matches;
  const enterSends = enterPref === 'send' || (enterPref === 'auto' && !isTouch);

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionHits.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setMentionIdx((i) => (i + (e.key === 'ArrowDown' ? 1 : mentionHits.length - 1)) % mentionHits.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        insertMention(mentionHits[Math.min(mentionIdx, mentionHits.length - 1)]!.nick);
        return;
      }
    }
    if (e.key === 'Escape') {
      if (emojiOpen) return setEmojiOpen(false);
      if (p.editing || p.replyTo) {
        e.preventDefault();
        p.onCancelContext();
        if (p.editing) setText(drafts.get(p.channelId) ?? '');
      }
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && enterSends) {
      e.preventDefault();
      submit();
    }
  };

  const addEmoji = (em: string) => {
    const el = ref.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const next = text.slice(0, start) + em + text.slice(end);
    update(next);
    pushRecentEmoji(em);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + em.length, start + em.length);
    });
  };

  const counterVisible = length > p.maxLength * 0.8;

  return (
    <div className="composer-wrap">
      {mentionHits.length > 0 && (
        <ul className="mention-pop" role="listbox" aria-label="Erwähnen">
          {mentionHits.map((h, i) => (
            <li key={h.id} role="option" aria-selected={i === mentionIdx}>
              <button className={`mention-pop__item ${i === mentionIdx ? 'is-on' : ''}`} onMouseDown={(e) => (e.preventDefault(), insertMention(h.nick))}>
                <Avatar profile={h} size={24} />
                <span>{h.nick}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {emojiOpen && <EmojiPanel onPick={addEmoji} onClose={() => setEmojiOpen(false)} />}

      {imagesOpen && (
        <div className="image-pick" role="dialog" aria-label="Demo-Bild auswählen">
          <p className="image-pick__note">Nur fiktive, lokal mitgelieferte Demo-Bilder. Es wird nichts hochgeladen.</p>
          <div className="image-pick__grid">
            {DEMO_IMAGES.map((img) => (
              <button
                key={img.src}
                className="image-pick__item"
                onClick={() => {
                  setImage(img);
                  setImagesOpen(false);
                }}
              >
                <img src={img.src} alt={img.alt} />
              </button>
            ))}
          </div>
        </div>
      )}

      {(p.replyTo || p.editing || image) && (
        <div className="composer-context">
          {p.editing ? <Pencil size={14} aria-hidden="true" /> : p.replyTo ? <CornerUpLeft size={14} aria-hidden="true" /> : <ImagePlus size={14} aria-hidden="true" />}
          <div className="composer-context__text">
            <span className="composer-context__label">{p.editing ? 'Nachricht bearbeiten' : p.replyTo ? `Antwort an ${p.replyNick ?? ''}` : 'Demo-Bild angehängt'}</span>
            <span className="composer-context__excerpt truncate">{p.editing ? p.editing.text : p.replyTo ? p.replyTo.text : image?.alt}</span>
          </div>
          <button
            className="composer-context__close"
            aria-label="Abbrechen"
            onClick={() => {
              if (image && !p.replyTo && !p.editing) setImage(null);
              else {
                p.onCancelContext();
                if (p.editing) setText(drafts.get(p.channelId) ?? '');
              }
            }}
          >
            <X size={16} />
          </button>
        </div>
      )}

      <div className={`composer ${p.disabledReason ? 'is-disabled' : ''} ${error ? 'has-error' : ''} ${canSend ? 'is-ready' : ''} ${sending ? 'is-sending' : ''}`}>
        <span className="composer__pulse" aria-hidden="true" />
        <button className={`composer__tool ${emojiOpen ? 'is-on' : ''}`} aria-label="Emoji einfügen" aria-expanded={emojiOpen} onClick={() => setEmojiOpen((v) => !v)} disabled={!!p.disabledReason}>
          <Smile size={23} strokeWidth={1.6} aria-hidden="true" />
        </button>
        {p.allowImages && (
          <button className={`composer__tool ${imagesOpen ? 'is-on' : ''}`} aria-label="Demo-Bild anhängen" aria-expanded={imagesOpen} onClick={() => setImagesOpen((v) => !v)} disabled={!!p.disabledReason}>
            <ImagePlus size={20} aria-hidden="true" />
          </button>
        )}
        <label className="sr-only" htmlFor={`composer-${p.channelId}`}>
          Nachricht
        </label>
        <textarea
          id={`composer-${p.channelId}`}
          ref={ref}
          className="composer__input"
          rows={1}
          value={text}
          placeholder={p.disabledReason ?? (p.placeholder.length > (narrow === 'xs' ? 14 : narrow === 'sm' ? 24 : 99) ? 'Nachricht …' : p.placeholder)}
          disabled={!!p.disabledReason}
          onChange={(e) => {
            update(e.target.value);
            setCaret(e.target.selectionStart);
            setMentionIdx(0);
          }}
          onSelect={(e) => setCaret((e.target as HTMLTextAreaElement).selectionStart)}
          onKeyDown={onKeyDown}
          onFocus={() => ui.setComposerFocused(true)}
          onBlur={() => setTimeout(() => ui.setComposerFocused(false), 120)}
          enterKeyHint={enterSends ? 'send' : 'enter'}
          aria-describedby={`composer-hint-${p.channelId}`}
          maxLength={p.maxLength * 4}
          autoComplete="off"
          spellCheck
        />
        <div className="composer__side">
          {counterVisible && (
            <span className={`composer__count num ${length > p.maxLength ? 'is-over' : ''}`} aria-label={`${length} von ${p.maxLength} Zeichen`}>
              {p.maxLength - length}
            </span>
          )}
          {wait > 0 ? (
            <span className="composer__wait num" role="timer" aria-label={`Slow Mode, noch ${Math.ceil(wait / 1000)} Sekunden`}>
              <Timer size={14} aria-hidden="true" />
              {Math.ceil(wait / 1000)}
            </span>
          ) : (
            <EclipseSendButton
              label={p.editing ? 'Änderung speichern' : 'Senden'}
              onClick={submit}
              disabled={!canSend}
              ready={canSend}
              sending={sending}
              sentCount={sentCount}
              icon={p.editing ? <Check size={22} strokeWidth={2.4} aria-hidden="true" /> : undefined}
            />
          )}
        </div>
      </div>
      <div id={`composer-hint-${p.channelId}`} className={`composer-hint ${error ? 'is-error' : ''}`} aria-live="polite">
        {error ??
          (p.slowModeSeconds > 0 ? (
            <span>
              Slow Mode · <span className="num">{p.slowModeSeconds}</span> s zwischen Nachrichten
            </span>
          ) : null)}
      </div>
    </div>
  );
}

function EmojiPanel({ onPick, onClose }: { onPick: (e: string) => void; onClose: () => void }) {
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
          <button key={e} className="emoji-panel__cell" onClick={() => onPick(e)} aria-label={e}>
            {e}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Phone width class: a long placeholder ("Nachricht in Technik & Digitales") would be cut
 *  without an ellipsis in a textarea, so it is shortened instead. */
function useNarrow(): 'xs' | 'sm' | null {
  const read = (): 'xs' | 'sm' | null => (typeof matchMedia !== 'function' ? null : matchMedia('(max-width: 379px)').matches ? 'xs' : matchMedia('(max-width: 599px)').matches ? 'sm' : null);
  const [narrow, setNarrow] = useState(read);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const queries = [matchMedia('(max-width: 379px)'), matchMedia('(max-width: 599px)')];
    const on = () => setNarrow(read());
    queries.forEach((q) => q.addEventListener('change', on));
    return () => queries.forEach((q) => q.removeEventListener('change', on));
  }, []);
  return narrow;
}
