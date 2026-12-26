import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ImagePlus, ModBotIcon, Pencil, Reply, Smile, Timer, X } from '../../design/icons';
import type { Command } from '../../domain/commands';
import type { Id, Message, MessageImage, PublicProfile } from '../../domain/types';
import { graphemeLength, validateMessage, validationMessage } from '../../domain/text';
import { ImagePicker, TEXT } from '#adapter/ui';
import { checkOutgoing, sendTyping, useApp } from '../../state/store';
import { ui } from '../../state/ui';
import { Avatar } from '../../design/components/primitives';
import { EclipseSendButton } from '../../design/eclipse/Eclipse';
import type { SlashHandle } from '../modbot/SlashMenu';

const SlashMenu = lazy(() => import('../modbot/SlashMenu').then((m) => ({ default: m.SlashMenu })));
const EmojiPanel = lazy(() => import('./EmojiPanel').then((m) => ({ default: m.EmojiPanel })));

const drafts = new Map<Id, string>();
try {
  const raw = sessionStorage.getItem('onyviq.drafts');
  if (raw) for (const [k, v] of Object.entries(JSON.parse(raw) as Record<string, unknown>)) if (typeof v === 'string' && k.includes('|')) drafts.set(k, v);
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

/** Drafts belong to one person on one device: another account or persona never sees them. */
const draftKey = (channelId: Id) => `${useApp.getState().me?.id ?? ''}|${channelId}`;
window.addEventListener('onyviq:forget', () => {
  drafts.clear();
  try {
    sessionStorage.removeItem('onyviq.drafts');
    localStorage.removeItem('onyviq.emoji.recent');
  } catch {
    /* ignore */
  }
});

interface Props {
  channelId: Id;
  placeholder: string;
  maxLength: number;
  slowModeSeconds: number;
  replyTo: Message | null;
  replyNick?: string;
  editing: Message | null;
  onCancelContext: () => void;
  /** Both return why it was refused, or null. */
  onSend: (text: string, image?: MessageImage) => string | null;
  onEdit: (text: string) => Promise<string | null>;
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
  const [text, setText] = useState(() => drafts.get(draftKey(p.channelId)) ?? '');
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
  const [blockedUntil, setBlockedUntil] = useState(0);
  const [sending, setSending] = useState(false);
  const [sentCount, setSentCount] = useState(0);
  const sendTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(sendTimer.current), []);
  const wait = useCountdown(blockedUntil);

  // Channel switch: restore that channel's draft.
  useEffect(() => {
    setText(drafts.get(draftKey(p.channelId)) ?? '');
    setError(null);
    setImage(null);
  }, [p.channelId]);

  // Editing: prefill.
  const wasEditing = useRef(false);
  useEffect(() => {
    if (!p.editing && wasEditing.current) setText(drafts.get(draftKey(p.channelId)) ?? '');
    wasEditing.current = !!p.editing;
    if (p.editing) {
      setText(p.editing.text);
      requestAnimationFrame(() => {
        ref.current?.focus();
        const len = ref.current?.value.length ?? 0;
        ref.current?.setSelectionRange(len, len);
      });
    }
  }, [p.editing, p.channelId]);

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

  // Tell the others while something is being written, at most every three seconds.
  const typedAt = useRef(0);
  const stopTyping = useCallback(() => {
    if (typedAt.current) sendTyping(p.channelId, false);
    typedAt.current = 0;
  }, [p.channelId]);
  useEffect(() => stopTyping, [stopTyping]);

  const update = (v: string) => {
    setText(v);
    setError(null);
    // A command concerns nobody else: no typing signal, and the draft from before stays.
    if (modbot && !p.editing && v.startsWith('/')) return stopTyping();
    if (!p.editing) {
      if (!v) stopTyping();
      else if (Date.now() - typedAt.current > 3000) {
        typedAt.current = Date.now();
        sendTyping(p.channelId, true);
      }
      if (v) drafts.set(draftKey(p.channelId), v);
      else drafts.delete(draftKey(p.channelId));
      saveDrafts();
    }
  };

  /* ------------------------------------------------- commands for ModBOT */

  const modbot = useApp((s) => !!s.features.modbot && !s.features.modbotOff?.includes(p.channelId));
  const slash = modbot && !p.editing && text.startsWith('/');
  const menu = useRef<SlashHandle>(null);
  const [slashOff, setSlashOff] = useState(false);
  useEffect(() => {
    if (!slash) setSlashOff(false);
  }, [slash]);
  /** The field goes back to the draft from before the slash. */
  const endCommand = () => {
    setText(drafts.get(draftKey(p.channelId)) ?? '');
    setError(null);
  };
  const pickCommand = async (c: Command, complete: boolean) => {
    const rest = text.trim().split(/\s+/).slice(1).join(' ');
    if ((complete || c.arg === 'person') && !rest) {
      const next = `/${c.name}${c.arg ? ' ' : ''}`;
      if (next !== text) {
        setText(next);
        setError(null);
        return requestAnimationFrame(() => (ref.current?.focus(), ref.current?.setSelectionRange(next.length, next.length), setCaret(next.length)));
      }
    }
    endCommand();
    await (await import('../modbot/run')).runCommand(c.id, rest, p.channelId);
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
  const canSend = (!!text.trim() || !!image) && !p.disabledReason && (wait === 0 || !!p.editing) && length <= p.maxLength;

  const submit = useCallback(async () => {
    if (p.disabledReason) return;
    if (p.editing) {
      const issue = validateMessage(text, { maxLength: p.maxLength });
      if (issue) return setError(validationMessage(issue));
      setError(null);
      const refused = await p.onEdit(text);
      if (refused) setError(refused);
      return;
    }
    if (slash) {
      // Never sent, not even when this part of the app cannot be loaded right now.
      const run = await import('../modbot/run').catch(() => null);
      const issue = run ? run.submitCommand(text, p.channelId) : 'Befehle gehen gerade nicht. Der Text wurde nicht gesendet.';
      return issue ? setError(issue) : endCommand();
    }
    const refused = checkOutgoing(p.channelId, text, image ?? undefined);
    if (refused) {
      if (refused.waitMs) setBlockedUntil(Date.now() + refused.waitMs);
      return setError(refused.message);
    }
    const failed = p.onSend(text, image ?? undefined);
    if (failed) return setError(failed);
    stopTyping();
    // Short confirmation on the send blade: one light sweep, the plane lifts off and returns.
    clearTimeout(sendTimer.current);
    setSending(true);
    setSentCount((n) => n + 1);
    sendTimer.current = setTimeout(() => setSending(false), 620);
    setText('');
    setImage(null);
    drafts.delete(draftKey(p.channelId));
    saveDrafts();
    setEmojiOpen(false);
    ref.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p, text, image, stopTyping, slash]);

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
    if (slash && !slashOff && !e.nativeEvent.isComposing && menu.current?.key(e)) return e.preventDefault();
    if (e.key === 'Escape') {
      if (slash && !slashOff) return setSlashOff(true);
      if (emojiOpen) return setEmojiOpen(false);
      if (p.editing || p.replyTo) {
        e.preventDefault();
        p.onCancelContext();
      }
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && (enterSends || slash)) {
      e.preventDefault();
      void submit();
    }
  };

  const addEmoji = (em: string) => {
    const el = ref.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const next = text.slice(0, start) + em + text.slice(end);
    update(next);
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

      {slash && !slashOff && !mentionHits.length && (
        <Suspense fallback={null}>
          <SlashMenu ref={menu} text={text} channelId={p.channelId} onPick={(c, complete) => void pickCommand(c, complete)} />
        </Suspense>
      )}

      {emojiOpen && (
        <Suspense fallback={null}>
          <EmojiPanel onPick={addEmoji} onClose={() => setEmojiOpen(false)} />
        </Suspense>
      )}

      {imagesOpen && <ImagePicker channelId={p.channelId} onPick={(img) => (setImage(img), setImagesOpen(false))} onClose={() => setImagesOpen(false)} />}

      {(p.replyTo || p.editing || image) && (
        <div className="composer-context">
          {p.editing ? <Pencil size={14} aria-hidden="true" /> : p.replyTo ? <Reply size={14} aria-hidden="true" /> : <ImagePlus size={14} aria-hidden="true" />}
          <div className="composer-context__text">
            <span className="composer-context__label">{p.editing ? 'Nachricht bearbeiten' : p.replyTo ? `Antwort an ${p.replyNick ?? ''}` : TEXT.imageAttached}</span>
            <span className="composer-context__excerpt truncate">{p.editing ? p.editing.text : p.replyTo ? p.replyTo.text : image?.alt}</span>
          </div>
          <button
            className="composer-context__close"
            aria-label="Abbrechen"
            onClick={() => {
              if (image && !p.replyTo && !p.editing) setImage(null);
              else p.onCancelContext();
            }}
          >
            <X size={16} />
          </button>
        </div>
      )}

      <div className={`composer ${p.disabledReason ? 'is-disabled' : ''} ${error ? 'has-error' : ''} ${canSend ? 'is-ready' : ''} ${sending ? 'is-sending' : ''}`}>
        <span className="composer__pulse" aria-hidden="true" />
        {modbot && (
          <button className="composer__tool composer__bot" aria-label="ModBOT: Hilfe, Schutz, Feedback" aria-haspopup="dialog" onClick={() => ui.askBot({ command: 'mod', channelId: p.channelId })}>
            <ModBotIcon size={23} aria-hidden="true" />
          </button>
        )}
        <button className={`composer__tool ${emojiOpen ? 'is-on' : ''}`} aria-label="Emoji einfügen" aria-expanded={emojiOpen} onClick={() => setEmojiOpen((v) => !v)} disabled={!!p.disabledReason}>
          <Smile size={23} strokeWidth={1.6} aria-hidden="true" />
        </button>
        {p.allowImages && (
          <button className={`composer__tool ${imagesOpen ? 'is-on' : ''}`} aria-label={TEXT.attachImage} aria-expanded={imagesOpen} onClick={() => setImagesOpen((v) => !v)} disabled={!!p.disabledReason}>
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
          placeholder={p.disabledReason ?? (p.placeholder.length > (narrow === 'xs' ? 14 : narrow === 'sm' ? 19 : 99) ? 'Nachricht …' : p.placeholder)}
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
          aria-invalid={!!error || undefined}
          autoComplete="off"
          spellCheck
        />
        <div className="composer__side">
          {counterVisible && (
            <span className={`composer__count num ${length > p.maxLength ? 'is-over' : ''}`} aria-label={`${length} von ${p.maxLength} Zeichen`}>
              {p.maxLength - length}
            </span>
          )}
          {wait > 0 && !p.editing ? (
            <span className="composer__wait num" role="timer" aria-label={`Slow Mode, noch ${Math.ceil(wait / 1000)} Sekunden`}>
              <Timer size={14} aria-hidden="true" />
              {Math.ceil(wait / 1000)}
            </span>
          ) : (
            <EclipseSendButton
              label={p.editing ? 'Änderung speichern' : 'Senden'}
              onClick={() => void submit()}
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
