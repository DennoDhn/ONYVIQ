import { useEffect, useRef, useState } from 'react';
import { ChevronLeft } from '../../../design/icons';
import { SupportIcon } from '../../../design/icons/more';
import type { DeskTicket } from '../../../domain/desk';
import { SUPPORT_CATEGORIES, TICKET_PRIORITY, TICKET_STATUS, type SupportCategory } from '../../../domain/support';
import { ui } from '../../../state/ui';
import { navigate, useRoute } from '../../../app/router';
import { Button, EmptyState, Segmented } from '../../../design/components/primitives';
import { desk, type TicketFilter } from '../desk';
import { Assign, Card, Entry, num, Pick, Search, WriteBox, assignee } from './deskParts';
import { useDesk } from './councilMail';
import { Nick, useList } from './councilParts';
import { dateTime } from './form';
import './platform.css';

const label = (c: SupportCategory) => SUPPORT_CATEGORIES.find((x) => x.id === c)?.label ?? c;

export function TicketDesk() {
  const id = useRoute().parts[2];
  const [view, setView] = useState<'list' | 'figures'>('list');
  if (id) return <Detail key={id} id={id} />;
  return (
    <div className="desk">
      <Segmented
        size="sm"
        label="Ansicht"
        value={view}
        onChange={setView}
        options={[
          { value: 'list', label: 'Anfragen' },
          { value: 'figures', label: 'Zahlen' },
        ]}
      />
      {view === 'list' ? <Queue /> : <Figures />}
    </div>
  );
}

function Queue() {
  const [f, setF] = useState<{ status: TicketFilter['status']; category: '' | SupportCategory; assigned: '' | 'me' | 'nobody'; q: string }>({ status: 'active', category: '', assigned: '', q: '' });
  const [items, setItems] = useState<DeskTicket[] | null>(null);
  const [cats, setCats] = useState<SupportCategory[]>([]);
  const [more, setMore] = useState(false);
  const load = async (before?: number) => {
    const r = await desk.tickets({ status: f.status, category: f.category || undefined, assigned: f.assigned || undefined, q: f.q || undefined, before });
    if (!r) return;
    setItems((old) => (before ? [...(old ?? []), ...r.items] : r.items));
    setCats(r.categories);
    setMore(r.more);
  };
  const call = useRef(load);
  call.current = load;
  useEffect(() => void call.current(), [f]);
  const [reload] = useState(() => () => call.current());
  useDesk(reload);
  return (
    <>
      <div className="desk__filters">
        <Search label="Nummer oder Betreff" onSearch={(q) => setF({ ...f, q })} />
        <Pick label="Status" value={f.status} options={[['active', 'Alle laufenden'], ['open', 'Offen'], ['waiting', 'Beantwortet'], ['closed', 'Geschlossen']]} onChange={(status) => setF({ ...f, status })} />
        <Pick label="Kategorie" value={f.category} options={[['', 'Jede Kategorie'], ...cats.map((c): [SupportCategory, string] => [c, label(c)])]} onChange={(category) => setF({ ...f, category })} />
        <Pick label="Zuständig" value={f.assigned} options={[['', 'Alle Zuständigen'], ['me', 'Mir zugewiesen'], ['nobody', 'Nicht zugewiesen']]} onChange={(assigned) => setF({ ...f, assigned })} />
      </div>
      {!items ? (
        <p className="hint" role="status">
          Wird geladen …
        </p>
      ) : !items.length ? (
        <EmptyState icon={<SupportIcon size={22} />} title="Keine Anfragen">
          Zu dieser Auswahl gibt es keine Anfrage.
        </EmptyState>
      ) : (
        <ul className="case-list">
          {items.map((t) => (
            <li key={t.id}>
              <button className="desk__row" onClick={() => navigate(`/council/tickets/${t.id}`)}>
                <strong>{t.subject}</strong>
                <span className="desk__meta num">
                  <span>Nr. {t.number}</span>
                  {t.priority !== 'normal' && <span className={`prio prio--${t.priority === 'urgent' ? 'critical' : t.priority}`}>{TICKET_PRIORITY[t.priority]}</span>}
                  <span>{TICKET_STATUS[t.status]}</span>
                  <span>{label(t.category)}</span>
                  <span>{t.userId ? <Nick id={t.userId} /> : t.byMail ? 'per E-Mail' : 'Konto gelöscht'}</span>
                  <span>{assignee(t.assignedTo)}</span>
                  <span>{dateTime(t.updatedAt)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {more && f.status === 'closed' && (
        <Button variant="ghost" onClick={() => void load(items!.at(-1)!.updatedAt)}>
          Ältere anzeigen
        </Button>
      )}
      {more && f.status !== 'closed' && <p className="hint">Es gibt mehr Anfragen, als hier Platz haben. Grenze die Auswahl ein.</p>}
    </>
  );
}

function Detail({ id }: { id: string }) {
  const { data: t, state, reload } = useList(() => desk.ticket(id));
  useDesk(reload);
  const back = (
    <Button variant="ghost" size="sm" icon={<ChevronLeft size={16} />} onClick={() => navigate('/council/tickets')}>
      Zu den Anfragen
    </Button>
  );
  if (!t)
    return (
      <>
        {back}
        {state}
      </>
    );
  const after = async (p: Promise<boolean>) => {
    const done = await p;
    if (done) await reload();
    return done;
  };
  const answer = (then: 'waiting' | 'closed') => (body: string) => after(desk.answerTicket(id, body, then));
  return (
    <div className="desk">
      <div className="desk__bar">
        {back}
        {t.status === 'closed' ? (
          <Button size="sm" onClick={() => void after(desk.updateTicket(id, { status: 'open' }))}>
            Wieder öffnen
          </Button>
        ) : (
          <Button size="sm" onClick={() => void after(desk.updateTicket(id, { status: 'closed' }))}>
            Schließen
          </Button>
        )}
      </div>
      <h2>{t.subject}</h2>
      <p className="desk__meta num">
        <span>Nr. {t.number}</span>
        <span>{TICKET_STATUS[t.status]}</span>
        {t.userId && (
          <button className="text-link" onClick={() => ui.openProfile(t.userId!)}>
            <Nick id={t.userId} />
          </button>
        )}
        {t.contact && (
          <button className="text-link" onClick={() => navigate(`/council/mail/${t.contact!.threadId}`)}>
            {t.contact.name || t.contact.address}
          </button>
        )}
        {t.others > 0 && <span>{t.others === 1 ? '1 weitere Anfrage' : `${t.others} weitere Anfragen`} dieser Person</span>}
      </p>
      <div className="desk__filters">
        <Pick label="Priorität" value={t.priority} options={Object.entries(TICKET_PRIORITY) as [typeof t.priority, string][]} onChange={(priority) => void after(desk.updateTicket(id, { priority }))} />
        <Pick label="Kategorie" value={t.category} options={t.categories.map((c) => [c, label(c)])} onChange={(category) => void after(desk.updateTicket(id, { category }))} />
        <Assign value={t.assignedTo} onChange={(assignedTo) => void after(desk.updateTicket(id, { assignedTo }))} />
      </div>
      <ol className="thread">
        {t.entries.map((e) => (
          <Entry key={e.id} kind={e.kind === 'question' ? 'in' : e.kind === 'answer' ? 'out' : e.kind} at={e.at} who={e.authorId ? <Nick id={e.authorId} /> : e.kind === 'question' ? (t.contact?.address ?? 'Mitglied') : 'Team'}>
            {e.body}
          </Entry>
        ))}
      </ol>
      {t.userId || t.contact ? (
        <WriteBox
          actions={[
            { label: 'Antworten und schließen', run: answer('closed') },
            { label: 'Antworten', primary: true, run: answer('waiting') },
          ]}
          onNote={(body) => after(desk.noteTicket(id, body))}
        />
      ) : (
        <WriteBox actions={[]} onNote={(body) => after(desk.noteTicket(id, body))} />
      )}
      {t.contact && <p className="hint">Die Antwort geht als E-Mail an {t.contact.address}.</p>}
    </div>
  );
}

function Figures() {
  const { data, state } = useList(desk.ticketFigures);
  if (!data) return state;
  const hours = (h?: number) => (h === undefined ? '–' : h < 48 ? `${num(h)} Std` : `${num(Math.round(h / 24))} Tage`);
  return (
    <>
      <div className="ops-grid">
        <Card label="Laufende Anfragen" value={num(data.open)} note={`${num(data.unanswered)} noch ohne Antwort`} />
        <Card label="Neu in 30 Tagen" value={num(data.month)} />
        <Card label="Bis zur ersten Antwort" value={hours(data.firstAnswerHours)} note="Mittlerer Wert (Median), 90 Tage" />
        <Card label="Bis zum Abschluss" value={hours(data.closeHours)} note="Mittlerer Wert (Median), 90 Tage" />
        <Card label="Wieder geöffnet" value={num(data.reopened)} note="In 90 Tagen" />
      </div>
      <h2 className="field-label">Kategorien: letzte 30 Tage und die 30 davor</h2>
      <ul className="pick-list">
        {data.categories.map((c) => (
          <li key={c.category}>
            <span>{label(c.category)}</span>
            <span className="num" style={{ flex: 'none' }}>
              {num(c.now)} <small style={{ display: 'inline' }}>vorher {num(c.before)}</small>
            </span>
          </li>
        ))}
      </ul>
      <h2 className="field-label">Häufige Begriffe im Betreff</h2>
      {data.words.length ? <p>{data.words.map((w) => `${w.word} (${w.n})`).join(', ')}</p> : <p className="hint">Noch kein Begriff kam oft genug vor.</p>}
    </>
  );
}
