import { useEffect, useState } from 'react';
import { ChevronLeft } from '../../../design/icons';
import { SupportIcon } from '../../../design/icons/more';
import { SUPPORT_CATEGORIES, TICKET_STATUS, type SupportCategory } from '../../../domain/support';
import { toast, useApp } from '../../../state/core';
import { navigate } from '../../../app/router';
import { Button, EmptyState, IconButton, Section } from '../../../design/components/primitives';
import { platform } from '../platform';
import { useList } from './councilParts';
import { Field, Problem, dateTime, useSubmit } from './form';
import './platform.css';

const label = (c: SupportCategory) => SUPPORT_CATEGORIES.find((x) => x.id === c)?.label ?? c;

/** Requests to the team: write one, read the answers, close or continue it. */
export function SupportScreen({ detail }: { detail?: string }) {
  return (
    <div className="screen screen--page">
      <div className="page">{detail && detail !== 'neu' ? <TicketView key={detail} id={detail} onBack={() => navigate('/support')} /> : <Overview onOpen={(id) => navigate(`/support/${id}`)} />}</div>
    </div>
  );
}

export function Overview({ onOpen, embedded }: { onOpen: (id: string) => void; embedded?: boolean }) {
  const { data, state, reload } = useList(platform.tickets);
  return (
    <>
      {!embedded && (
        <>
          <header className="page-head page-head--sub">
            <IconButton label="Zurück zum Profil" icon={<ChevronLeft size={22} />} onClick={() => navigate('/profile')} />
            <h1 className="page-head__title display">Hilfe und Support</h1>
          </header>
          <p className="hint">Schreib dem Team, wenn etwas nicht funktioniert oder du eine Frage hast. Einzelne Nachrichten meldest du besser direkt im Chat über „Melden“.</p>
        </>
      )}
      <TicketForm onSent={(id) => (void reload(), onOpen(id))} />
      <Section title="Deine Anfragen">
        {state}
        {data &&
          (data.length ? (
            <ul className="case-list">
              {data.map((t) => (
                <li key={t.id}>
                  <button className="desk__row" onClick={() => onOpen(t.id)}>
                    <strong>{t.subject}</strong>
                    <span className="desk__meta num">
                      <span>Nr. {t.number}</span>
                      <span className={`status status--${t.status === 'closed' ? 'resolved' : 'open'}`}>{TICKET_STATUS[t.status]}</span>
                      <span>{label(t.category)}</span>
                      <span>{dateTime(t.updatedAt)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={<SupportIcon size={22} />} title="Noch keine Anfrage">
              Antworten des Teams erscheinen hier und in deinen Mitteilungen.
            </EmptyState>
          ))}
      </Section>
    </>
  );
}

export function TicketForm({ category: first = '', onSent }: { category?: SupportCategory | ''; onSent: (id: string, number: number) => void }) {
  const [category, setCategory] = useState<SupportCategory | ''>(first);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const { busy, failure, run } = useSubmit();
  const hint = SUPPORT_CATEGORIES.find((c) => c.id === category)?.hint;
  return (
    <form
      className="reg-form"
      onSubmit={async (e) => {
        e.preventDefault();
        await run(async () => {
          const t = await platform.createTicket({ category: category as SupportCategory, subject: subject.trim(), body: body.trim() });
          toast(`Anfrage Nr. ${t.number} ist beim Team`, 'positive');
          setCategory('');
          setSubject('');
          setBody('');
          onSent(t.id, t.number);
        });
      }}
    >
      <label className="field">
        <span className="field-label">Worum geht es?</span>
        <select className="input" value={category} onChange={(e) => setCategory(e.target.value as SupportCategory)}>
          <option value="">Bitte wählen</option>
          {SUPPORT_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        {hint && <span className="hint">{hint}</span>}
      </label>
      <Field label="Betreff" value={subject} maxLength={120} onChange={(e) => setSubject(e.target.value)} error={failure?.fields.subject} />
      <label className="field">
        <span className="field-label">Beschreibung</span>
        <textarea className="input input--area" value={body} maxLength={5000} onChange={(e) => setBody(e.target.value)} />
        <span className={`hint ${failure?.fields.body ? 'is-error' : ''}`}>{failure?.fields.body ?? 'Gib nie dein Passwort oder einen Code weiter. Das Team fragt nicht danach.'}</span>
      </label>
      <Problem failure={failure} />
      <Button variant="primary" block type="submit" disabled={busy || !category || subject.trim().length < 3 || body.trim().length < 10}>
        Anfrage senden
      </Button>
    </form>
  );
}

export function TicketView({ id, onBack }: { id: string; onBack: () => void }) {
  const { data: t, state, reload } = useList(() => platform.ticket(id));
  const notices = useApp((s) => s.notices);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  // An answer arrives as a notice: then this page is out of date.
  useEffect(() => void reload(), [notices, reload]);
  const act = async (fn: () => Promise<boolean>) => {
    setBusy(true);
    const done = await fn();
    await reload();
    setBusy(false);
    return done;
  };
  return (
    <>
      <header className="page-head page-head--sub">
        <IconButton label="Zurück zu den Anfragen" icon={<ChevronLeft size={22} />} onClick={onBack} />
        <h1 className="page-head__title display">{t ? t.subject : 'Anfrage'}</h1>
      </header>
      {state}
      {t && (
        <>
          <p className="desk__meta num">
            <span>Nr. {t.number}</span>
            <span>{TICKET_STATUS[t.status]}</span>
            <span>{label(t.category)}</span>
          </p>
          <ol className="thread">
            {t.entries.map((e) => (
              <li key={e.id} className={`thread__item ${e.team ? '' : 'thread__item--own'}`}>
                <div className="thread__head">
                  <strong>{e.team ? 'Team ONYVIQ' : 'Du'}</strong>
                  <span className="num">{dateTime(e.at)}</span>
                </div>
                <p className="thread__text">{e.body}</p>
              </li>
            ))}
          </ol>
          {t.status !== 'closed' || t.canReopen ? (
            <form
              className="reg-form"
              onSubmit={async (e) => {
                e.preventDefault();
                if (await act(() => platform.addToTicket(id, body.trim()))) setBody('');
              }}
            >
              <label className="field">
                <span className="field-label">{t.status === 'closed' ? 'Doch noch nicht erledigt?' : 'Antworten'}</span>
                <textarea className="input input--area" value={body} maxLength={5000} onChange={(e) => setBody(e.target.value)} />
              </label>
              <div className="row-end">
                {t.status !== 'closed' && (
                  <Button variant="ghost" type="button" disabled={busy} onClick={() => void act(() => platform.closeTicket(id))}>
                    Erledigt, schließen
                  </Button>
                )}
                <Button variant="primary" type="submit" disabled={busy || !body.trim()}>
                  {t.status === 'closed' ? 'Wieder öffnen' : 'Senden'}
                </Button>
              </div>
            </form>
          ) : (
            <p className="hint">Diese Anfrage ist abgeschlossen. Für etwas Neues stelle bitte eine neue Anfrage.</p>
          )}
        </>
      )}
    </>
  );
}
