import { useEffect, useRef, useState } from 'react';
import { Done } from '../../design/icons';
import { REPORT_OBJECT } from '../../domain/modbot';
import { REPORT_CATEGORIES, type Id, type Message, type PublicProfile, type ReportCategory } from '../../domain/types';
import { countModbot, report, searchPeople, toggleBlock } from '#adapter/later';
import { TEXT } from '#adapter/ui';
import { Avatar, Button } from '../../design/components/primitives';
import { toggleMute, upsertProfiles, useApp } from '../../state/store';
import type { ReportTarget } from '../../state/ui';

type Stage = 'subject' | 'reason' | 'details' | 'confirm' | 'done';
type Also = 'none' | 'mute' | 'block';
const clock = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });

/** Somebody from the conversation on screen, or by the beginning of the name. */
export function PersonPicker({ channelId, onPick }: { channelId?: Id; onPick: (id: Id) => void }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<PublicProfile[]>([]);
  const channel = useApp((s) => (channelId ? s.channels[channelId] : undefined));
  const profiles = useApp((s) => s.profiles);
  const meId = useApp((s) => s.me?.id);
  const word = q.trim().replace(/^@/, '');
  useEffect(() => {
    if (word.length < 2) return setFound([]);
    let live = true;
    const t = setTimeout(() => void searchPeople(word).then((l) => live && setFound(l.slice(0, 8))), 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [word]);
  const near = [...new Set([...(channel?.ids ?? [])].reverse().map((id) => channel!.byId[id]!.authorId))].filter((id) => id !== meId && profiles[id] && id !== 'system').slice(0, 6);
  const list = word.length >= 2 ? found : near.map((id) => profiles[id]!);
  return (
    <div className="bot-block">
      <label className="field">
        <span className="field-label">Nickname</span>
        <input className="input" value={q} maxLength={24} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => setQ(e.target.value)} placeholder="Anfang des Namens" />
      </label>
      {list.length > 0 && <p className="bot-label">{word.length >= 2 ? 'Gefunden' : 'Zuletzt in diesem Chat'}</p>}
      <ul className="menu">
        {list.map((p) => (
          <li key={p.id}>
            <button className="menu__item" onClick={() => (upsertProfiles([p]), onPick(p.id))}>
              <Avatar profile={p} size={30} />
              <span>{p.nick}</span>
            </button>
          </li>
        ))}
      </ul>
      {word.length >= 2 && !found.length && <p className="hint">Niemand gefunden, dessen Name so beginnt.</p>}
    </div>
  );
}

/**
 * One way to report, from everywhere: who or what, why, what the team should know, and a last look before
 * anything is sent. It becomes a case in the Council like every other report.
 */
export function ReportFlow({ target, channelId, onClose }: { target?: ReportTarget; channelId?: Id; onClose: () => void }) {
  const [about, setAbout] = useState<ReportTarget | undefined>(target);
  const [stage, setStage] = useState<Stage>(target ? 'reason' : 'subject');
  const [category, setCategory] = useState<ReportCategory | null>(null);
  const [note, setNote] = useState('');
  const [also, setAlso] = useState<Also>('none');
  const [busy, setBusy] = useState(false);
  const [number, setNumber] = useState(0);
  const person = useApp((s) => (about?.subjectId ? s.profiles[about.subjectId] : undefined));
  const blocked = useApp((s) => (about?.subjectId ? s.blocked.includes(about.subjectId) : false));
  const muted = useApp((s) => (about?.subjectId ? s.muted.includes(about.subjectId) : false));
  const channel = useApp((s) => (about?.channelId ?? channelId ? s.channels[(about?.channelId ?? channelId)!] : undefined));
  const message: Message | undefined = about?.messageId ? channel?.byId[about.messageId] : undefined;
  const head = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else head.current?.focus();
  }, [stage]);
  // How many stop at which step tells the team where this is too hard. No name, no content.
  const at = useRef(stage);
  at.current = stage;
  useEffect(() => () => void (at.current !== 'done' && countModbot('left', at.current)), []);

  const name = about?.object?.name ?? person?.nick ?? 'Person';
  const steps: Stage[] = target ? ['reason', 'details', 'confirm'] : ['subject', 'reason', 'details', 'confirm'];
  const label = category && REPORT_CATEGORIES.find((c) => c.id === category)?.label;
  const recent = about?.subjectId && !about.messageId && channel ? channel.ids.map((id) => channel.byId[id]!).filter((m) => m.authorId === about.subjectId && !m.deleted && m.text).slice(-4).reverse() : [];

  const send = async () => {
    if (!category || !about) return;
    setBusy(true);
    const n = await report({ ...about, channelId: about.channelId ?? channelId, category, note });
    if (n !== undefined) {
      if (about.subjectId && also === 'block' && !blocked) await toggleBlock(about.subjectId);
      if (about.subjectId && also === 'mute' && !muted) await toggleMute(about.subjectId);
      setNumber(n);
      setStage('done');
    }
    setBusy(false);
  };

  if (stage === 'done') {
    return (
      <div className="bot-block bot-done" role="status">
        <Done size={34} aria-hidden="true" />
        <h3 ref={head} tabIndex={-1}>
          Deine Meldung ist beim Team
        </h3>
        <p>
          Nummer <span className="num">{number}</span>. {name} erfährt nicht, wer gemeldet hat. Du bekommst eine Mitteilung, sobald der Fall geprüft ist. {TEXT.reportNote}
        </p>
        <Button variant="primary" block onClick={onClose}>
          Fertig
        </Button>
      </div>
    );
  }
  return (
    <div className="bot-block">
      <ol className="bot-steps" aria-label={`Schritt ${steps.indexOf(stage) + 1} von ${steps.length}`}>
        {steps.map((s, i) => (
          <li key={s} className={i <= steps.indexOf(stage) ? 'is-done' : ''} />
        ))}
      </ol>
      <h3 ref={head} tabIndex={-1} className="bot-title">
        {{ subject: 'Wen möchtest du melden?', reason: `${name} melden: Was ist passiert?`, details: 'Möchtest du etwas ergänzen?', confirm: 'Stimmt alles?', done: '' }[stage]}
      </h3>

      {stage === 'subject' && (
        <>
          <PersonPicker
            channelId={channelId}
            onPick={(subjectId) => {
              setAbout({ subjectId, channelId });
              setStage('reason');
            }}
          />
          <p className="hint">Eine einzelne Nachricht meldest du am schnellsten, indem du sie antippst und „Melden“ wählst.</p>
        </>
      )}

      {stage === 'reason' && (
        <>
          {message && <blockquote className="bot-quote">{message.text || 'Bild'}</blockquote>}
          <fieldset className="radio-list">
            <legend className="sr-only">Was ist passiert?</legend>
            {REPORT_CATEGORIES.map((c) => (
              <label key={c.id} className={`radio ${category === c.id ? 'is-on' : ''}`}>
                <input type="radio" name="report-cat" value={c.id} checked={category === c.id} onChange={() => setCategory(c.id)} />
                <span>{c.label}</span>
              </label>
            ))}
          </fieldset>
        </>
      )}

      {stage === 'details' && (
        <>
          {recent.length > 0 && !target?.messageId && (
            <fieldset className="radio-list">
              <legend className="bot-label">Geht es um eine bestimmte Nachricht?</legend>
              {recent.map((m) => (
                <label key={m.id} className="radio bot-pick">
                  <input type="radio" name="report-msg" checked={false} onChange={() => setAbout({ ...about, messageId: m.id })} />
                  <span>
                    <small className="num">{clock.format(m.createdAt)}</small> {m.text.slice(0, 90)}
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          {!target?.messageId && message && (
            <div className="bot-quote bot-quote--own">
              <span>{message.text.slice(0, 140)}</span>
              <button className="text-link" onClick={() => setAbout({ ...about, messageId: undefined })}>
                Doch keine bestimmte
              </button>
            </div>
          )}
          <label className="field">
            <span className="field-label">Ergänzung (optional)</span>
            <textarea className="input input--area" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder={TEXT.reportPlaceholder} />
          </label>
          {person && !person.alias && !blocked && (
            <fieldset className="radio-list">
              <legend className="bot-label">Und für dich selbst?</legend>
              {(
                [
                  ['none', 'Nichts weiter'],
                  ...(muted ? [] : [['mute', `${person.nick} stummschalten`]]),
                  ['block', `${person.nick} blockieren`],
                ] as [Also, string][]
              ).map(([id, text]) => (
                <label key={id} className={`radio ${also === id ? 'is-on' : ''}`}>
                  <input type="radio" name="report-also" checked={also === id} onChange={() => setAlso(id)} />
                  <span>{text}</span>
                </label>
              ))}
            </fieldset>
          )}
        </>
      )}

      {stage === 'confirm' && (
        <>
          <dl className="bot-facts">
            <dt>Gemeldet wird</dt>
            <dd>{about?.object ? `${REPORT_OBJECT[about.object.type]}: ${name}` : message ? `Nachricht von ${name}` : name}</dd>
            {message && (
              <>
                <dt>Text</dt>
                <dd>{message.text.slice(0, 160) || 'Bild'}</dd>
              </>
            )}
            <dt>Grund</dt>
            <dd>{label}</dd>
            {note.trim() && (
              <>
                <dt>Ergänzung</dt>
                <dd>{note.trim()}</dd>
              </>
            )}
            {also !== 'none' && (
              <>
                <dt>Außerdem</dt>
                <dd>{also === 'block' ? `${name} wird für dich blockiert` : `${name} wird für dich stummgeschaltet`}</dd>
              </>
            )}
          </dl>
          <p className="hint">{message ? 'Das Team sieht diese Nachricht als Zusammenhang, nicht deinen ganzen Verlauf.' : 'Das Team sieht nur, was hier steht.'} Bei akuter Gefahr wähle bitte sofort 110 oder 112.</p>
        </>
      )}

      {stage !== 'subject' && (
        <div className="bot-foot">
          <Button variant="ghost" onClick={() => (steps.indexOf(stage) ? setStage(steps[steps.indexOf(stage) - 1]!) : onClose())}>
            {steps.indexOf(stage) ? 'Zurück' : 'Abbrechen'}
          </Button>
          {stage === 'confirm' ? (
            <Button variant="danger" busy={busy} onClick={() => void send()}>
              Meldung senden
            </Button>
          ) : (
            <Button variant="primary" disabled={!category} onClick={() => setStage(steps[steps.indexOf(stage) + 1]!)}>
              Weiter
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
