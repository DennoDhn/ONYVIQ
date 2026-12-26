import { useEffect, useRef, useState } from 'react';
import { ChevronLeft } from '../../../design/icons';
import { Inbox, Lock, PenLine, Sliders } from '../../../design/icons/more';
import type { MailDraft, Mailbox, MailLogRow, MailOverview, MailThread } from '../../../domain/desk';
import { toast } from '../../../state/core';
import { ui } from '../../../state/ui';
import { navigate, useRoute } from '../../../app/router';
import { Button, EmptyState, IconButton, Segmented, Toggle } from '../../../design/components/primitives';
import { Sheet } from '../../../design/components/Sheet';
import { desk, type ThreadFilter } from '../desk';
import { Assign, Bars, Card, Entry, Genuine, num, Pick, Search, WriteBox, assignee } from './deskParts';
import { Nick, useList } from './councilParts';
import { Field, Problem, dateTime, useSubmit } from './form';
import './platform.css';

type View = 'inbox' | 'sent' | 'drafts' | 'archive' | 'spam' | 'more';
const STATUS: Record<string, string> = { open: 'Offen', waiting: 'Beantwortet', done: 'Erledigt' };
const DELIVERY: Record<string, string> = { queued: 'Wartet', sending: 'Wird gesendet', sent: 'Gesendet', delivered: 'Zugestellt', delayed: 'Verzögert', bounced: 'Unzustellbar', complained: 'Als Spam gemeldet', suppressed: 'Gesperrte Adresse', failed: 'Fehlgeschlagen', cancelled: 'Abgebrochen' };

/** Something new in one of the mailboxes, tickets or proposals. */
export function useDesk(reload: () => Promise<unknown>) {
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const on = () => {
      clearTimeout(t);
      t = setTimeout(() => void reload(), 400);
    };
    window.addEventListener('onyviq:desk', on);
    return () => (clearTimeout(t), window.removeEventListener('onyviq:desk', on));
  }, [reload]);
}

export function MailDesk() {
  const id = useRoute().parts[2];
  return id ? <Thread key={id} id={id} /> : <Boxes />;
}

function Boxes() {
  const { data, state, reload } = useList(desk.mail);
  useDesk(reload);
  const [box, setBox] = useState('');
  const [view, setView] = useState<View>('inbox');
  const [write, setWrite] = useState<Partial<MailDraft> | null>(null);
  if (!data) return state;
  const chosen = data.boxes.find((b) => b.id === box);
  const unread = data.boxes.reduce((s, b) => s + b.unread, 0);
  return (
    <div className="desk">
      {!data.sending && <p className="banner">Der E-Mail-Versand ist noch nicht eingerichtet. Antworten sind erst danach möglich.</p>}
      {data.sending && !data.receiving && <p className="banner">Der Empfang ist noch nicht eingerichtet. Eingehende Nachrichten erscheinen hier, sobald Schlüssel und Webhook von Resend hinterlegt sind.</p>}
      {data.test && <p className="banner">Testbetrieb: E-Mails gehen nur an die hinterlegte Testadresse oder werden nur protokolliert.</p>}
      <div className="desk__filters">
        <Pick label="Postfach" value={box} options={[['', unread ? `Alle Postfächer (${unread} neu)` : 'Alle Postfächer'], ...data.boxes.map((b): [string, string] => [b.id, `${b.id}@${data.domain}${b.unread ? ` (${b.unread} neu)` : ''}`])]} onChange={setBox} />
        <Button icon={<PenLine size={16} />} disabled={!data.sending || !data.boxes.some((b) => b.sends)} onClick={() => setWrite({ box: chosen?.sends ? chosen.id : undefined })}>
          Neue E-Mail
        </Button>
      </div>
      {chosen && (
        <p className="hint">
          {chosen.confidential && <Lock size={13} aria-hidden="true" />} {chosen.name}. {chosen.purpose}
          {chosen.confidential && ' Vertraulich: Jeder Zugriff wird protokolliert.'}
        </p>
      )}
      <Segmented<View>
        size="sm"
        label="Ordner"
        value={view}
        onChange={setView}
        options={[
          { value: 'inbox', label: 'Eingang' },
          { value: 'sent', label: 'Gesendet' },
          { value: 'drafts', label: data.drafts.length ? `Entwürfe (${data.drafts.length})` : 'Entwürfe' },
          { value: 'archive', label: 'Archiv' },
          { value: 'spam', label: 'Spam' },
          { value: 'more', label: 'Versand und Zahlen' },
        ]}
      />
      {view === 'more' ? (
        <More overview={data} box={chosen} onChange={() => void reload()} />
      ) : view === 'drafts' ? (
        <Drafts list={data.drafts.filter((d) => !box || d.box === box)} onOpen={(d) => (d.threadId ? navigate(`/council/mail/${d.threadId}`) : setWrite(d))} onChange={() => void reload()} />
      ) : (
        <Threads key={`${box}${view}`} folder={view} box={box || undefined} />
      )}
      {write && <Compose overview={data} draft={write} onClose={() => (setWrite(null), void reload())} />}
    </div>
  );
}

function Threads({ folder, box }: { folder: ThreadFilter['folder']; box?: string }) {
  const [f, setF] = useState<Pick_>({ status: '', assigned: '', q: '' });
  const [items, setItems] = useState<MailThread[] | null>(null);
  const [more, setMore] = useState(false);
  const load = async (before?: number) => {
    const r = await desk.threads({ folder, box, status: f.status || undefined, assigned: f.assigned || undefined, q: f.q || undefined, before });
    if (!r) return;
    setItems((old) => (before ? [...(old ?? []), ...r.items] : r.items));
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
        <Search label="Betreff, Absender oder Text" onSearch={(q) => setF({ ...f, q })} />
        <Pick label="Status" value={f.status} options={[['', 'Jeder Status'], ['open', 'Offen'], ['waiting', 'Beantwortet'], ['done', 'Erledigt']]} onChange={(status) => setF({ ...f, status })} />
        <Pick label="Zuständig" value={f.assigned} options={[['', 'Alle Zuständigen'], ['me', 'Mir zugewiesen'], ['nobody', 'Nicht zugewiesen']]} onChange={(assigned) => setF({ ...f, assigned })} />
      </div>
      {!items ? (
        <p className="hint" role="status">
          Wird geladen …
        </p>
      ) : !items.length ? (
        <EmptyState icon={<Inbox size={22} />} title="Nichts hier">
          In diesem Ordner liegt keine passende Nachricht.
        </EmptyState>
      ) : (
        <ul className="case-list">
          {items.map((t) => (
            <li key={t.id}>
              <button className={`desk__row ${t.unread ? 'is-unread' : ''}`} onClick={() => navigate(`/council/mail/${t.id}`)}>
                <strong>
                  {t.unread && <span className="sr-only">Neu: </span>}
                  {t.subject || 'Ohne Betreff'}
                </strong>
                <span className="desk__meta num">
                  <span>{t.contactName || t.contact}</span>
                  <span>{t.box}@</span>
                  <span>{STATUS[t.status]}</span>
                  {t.assignedTo && <span>{assignee(t.assignedTo)}</span>}
                  {t.ticket && <span>Ticket {t.ticket}</span>}
                  <span>{dateTime(t.at)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {more && (
        <Button variant="ghost" onClick={() => void load(items!.at(-1)!.at)}>
          Ältere anzeigen
        </Button>
      )}
    </>
  );
}
interface Pick_ {
  status: '' | 'open' | 'waiting' | 'done';
  assigned: '' | 'me' | 'nobody';
  q: string;
}

const size = (n?: number) => (n === undefined ? '' : n > 1_048_576 ? `${(n / 1_048_576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

function Thread({ id }: { id: string }) {
  const { data: t, state, reload } = useList(() => desk.thread(id));
  const overview = useList(desk.mail);
  useDesk(reload);
  const draft = overview.data?.drafts.find((d) => d.threadId === id);
  const saved = useRef<string | undefined>(undefined);
  saved.current ??= draft?.id;
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const patch = async (p: Parameters<typeof desk.patchThread>[1], back?: boolean) => {
    if (!(await desk.patchThread(id, p))) return;
    if (back) navigate('/council/mail');
    else await reload();
  };
  if (!t || !overview.data)
    return (
      <>
        <Button variant="ghost" size="sm" icon={<ChevronLeft size={16} />} onClick={() => navigate('/council/mail')}>
          Zu den Postfächern
        </Button>
        {state ?? overview.state}
      </>
    );
  const entries = [...t.messages.map((m) => ({ at: m.at, m })), ...t.notes.map((n) => ({ at: n.at, n }))].sort((a, b) => a.at - b.at);
  return (
    <div className="desk">
      <div className="desk__bar">
        <Button variant="ghost" size="sm" icon={<ChevronLeft size={16} />} onClick={() => navigate('/council/mail')}>
          Zu den Postfächern
        </Button>
        <div className="row-wrap">
          {t.folder !== 'archive' && (
            <Button size="sm" variant="ghost" onClick={() => void patch({ folder: 'archive' }, true)}>
              Archivieren
            </Button>
          )}
          {t.folder === 'inbox' ? (
            <Button size="sm" variant="ghost" onClick={() => void patch({ folder: 'spam' }, true)}>
              Spam
            </Button>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => void patch({ folder: 'inbox' })}>
              In den Eingang
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => void patch({ unread: true }, true)}>
            Als ungelesen markieren
          </Button>
        </div>
      </div>
      <h2>{t.subject || 'Ohne Betreff'}</h2>
      <p className="desk__meta">
        <span>
          {t.contactName && `${t.contactName}, `}
          {t.contact}
        </span>
        <span>an {t.box}@{overview.data.domain}</span>
        {t.confidential && (
          <span>
            <Lock size={13} aria-hidden="true" /> Vertraulich
          </span>
        )}
        {t.member && (
          <button className="text-link" onClick={() => ui.openProfile(t.member!)}>
            Konto: <Nick id={t.member} />
          </button>
        )}
      </p>
      <div className="desk__filters">
        <Pick label="Status" value={t.status} options={Object.entries(STATUS)} onChange={(status) => void patch({ status })} />
        <Assign value={t.assignedTo} team={t.team} onChange={(assignedTo) => void patch({ assignedTo })} />
        {t.ticketId ? (
          <Button size="sm" onClick={() => navigate(`/council/tickets/${t.ticketId}`)}>
            Ticket {t.ticket}
          </Button>
        ) : (
          <Button size="sm" onClick={async () => {
            const r = await desk.ticketFrom(id);
            if (r) navigate(`/council/tickets/${r.id}`);
          }}>
            Ticket anlegen
          </Button>
        )}
      </div>
      <ol className="thread">
        {entries.map((e) =>
          'n' in e ? (
            <Entry key={e.n.id} kind="note" who={e.n.authorId ? <Nick id={e.n.authorId} /> : 'Team'} at={e.at}>
              {e.n.body}
            </Entry>
          ) : (
            <Entry
              key={e.m.id}
              kind={e.m.out ? 'out' : 'in'}
              who={e.m.out ? e.m.automatic ? 'Automatische Bestätigung' : <>Antwort von {e.m.authorId ? <Nick id={e.m.authorId} /> : 'Team'}</> : e.m.sender}
              at={e.at}
              aside={
                <>
                  <span className="desk__meta">
                    {!e.m.out && <Genuine checks={e.m.checks} />}
                    {e.m.fromHtml && <span>Aus HTML in reinen Text umgewandelt</span>}
                    {e.m.delivery && <span>{DELIVERY[e.m.delivery] ?? e.m.delivery}</span>}
                    {e.m.deliveryError && <span>{e.m.deliveryError}</span>}
                  </span>
                  {e.m.files.length > 0 && (
                    <ul className="pick-list">
                      {e.m.files.map((f) => (
                        <li key={f.id}>
                          <span>
                            {f.name}
                            <small className="num">
                              {f.type} {size(f.size)}
                            </small>
                          </span>
                          {f.allowed ? (
                            <a className="btn btn--sm btn--secondary" href={`/api/council/mail/attachments/${f.id}`} download>
                              Herunterladen
                            </a>
                          ) : (
                            <small className="hint">Aus Sicherheitsgründen gesperrt</small>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              }
            >
              {e.m.body || '(ohne Text)'}
            </Entry>
          ),
        )}
      </ol>
      {!t.sends && <p className="hint">Dieses Postfach empfängt nur.</p>}
      <WriteBox
        key={draft?.id ?? 'new'}
        initial={draft?.body}
        max={20_000}
        actions={t.sends && overview.data.sending ? [{ label: 'Senden', primary: true, run: async (body) => {
          clearTimeout(timer.current);
          const done = await desk.reply(id, body);
          if (done) await reload();
          return done;
        } }] : []}
        onNote={async (body) => {
          const done = await desk.noteThread(id, body);
          if (done) await reload();
          return done;
        }}
        onChange={(body) => {
          // Kept on the server after a short pause, so that a closed browser loses nothing.
          clearTimeout(timer.current);
          timer.current = setTimeout(async () => {
            const r = await desk.saveDraft({ id: saved.current, box: t.box, threadId: id, to: t.contact, subject: t.subject, body });
            saved.current = r?.id ?? saved.current;
          }, 1500);
        }}
      />
    </div>
  );
}

function Drafts({ list, onOpen, onChange }: { list: MailDraft[]; onOpen: (d: MailDraft) => void; onChange: () => void }) {
  if (!list.length) return <EmptyState title="Keine Entwürfe">Angefangene E-Mails liegen hier. Nur du siehst deine Entwürfe.</EmptyState>;
  return (
    <ul className="pick-list">
      {list.map((d) => (
        <li key={d.id}>
          <span>
            {d.subject || 'Ohne Betreff'}
            <small className="num">
              {d.to || 'Noch kein Empfänger'} · {dateTime(d.at)}
            </small>
          </span>
          <Button size="sm" onClick={() => onOpen(d)}>
            Weiterschreiben
          </Button>
          <Button size="sm" variant="ghost" onClick={async () => (await desk.deleteDraft(d.id)) && onChange()}>
            Löschen
          </Button>
        </li>
      ))}
    </ul>
  );
}

function Compose({ overview, draft, onClose }: { overview: MailOverview; draft: Partial<MailDraft>; onClose: () => void }) {
  const boxes = overview.boxes.filter((b) => b.sends);
  const [box, setBox] = useState(draft.box ?? boxes[0]!.id);
  const [to, setTo] = useState(draft.to ?? '');
  const [subject, setSubject] = useState(draft.subject ?? '');
  const [body, setBody] = useState(draft.body ?? '');
  const { busy, failure, run } = useSubmit();
  return (
    <Sheet open onClose={onClose} title="Neue E-Mail" size="lg" initialFocus="input">
      <form
        className="reg-form"
        onSubmit={async (e) => {
          e.preventDefault();
          await run(async () => {
            const r = await desk.compose({ box, to: to.trim(), subject: subject.trim(), body: body.trim(), draftId: draft.id });
            toast('E-Mail ist im Versand', 'positive');
            onClose();
            navigate(`/council/mail/${r.id}`);
          });
        }}
      >
        <label className="field">
          <span className="field-label">Von</span>
          <Pick label="Von" value={box} options={boxes.map((b) => [b.id, `${b.name} <${b.id}@${overview.domain}>`])} onChange={setBox} />
        </label>
        <Field label="An" type="email" autoCapitalize="none" value={to} onChange={(e) => setTo(e.target.value)} error={failure?.fields.to} />
        <Field label="Betreff" maxLength={200} value={subject} onChange={(e) => setSubject(e.target.value)} />
        <label className="field">
          <span className="field-label">Text</span>
          <textarea className="input input--area" maxLength={20_000} value={body} onChange={(e) => setBody(e.target.value)} />
        </label>
        <Problem failure={failure} />
        <div className="row-end">
          <Button
            type="button"
            disabled={busy || !(to || subject || body)}
            onClick={async () => {
              if (await desk.saveDraft({ id: draft.id, box, to, subject, body })) {
      toast('Entwurf gespeichert');
      onClose();
    }
            }}
          >
            Als Entwurf speichern
          </Button>
          <Button variant="primary" type="submit" disabled={busy || !to.includes('@') || !subject.trim() || !body.trim()}>
            Senden
          </Button>
        </div>
      </form>
    </Sheet>
  );
}

/* ---------------------------------------------------- delivery and figures */

function More({ overview, box, onChange }: { overview: MailOverview; box?: Mailbox; onChange: () => void }) {
  const figures = useList(desk.mailFigures);
  const [edit, setEdit] = useState<Mailbox | null>(null);
  return (
    <>
      <h2 className="field-label">Postfächer, letzte 30 Tage</h2>
      {figures.state}
      <ul className="pick-list">
        {overview.boxes
          .filter((b) => !box || b.id === box.id)
          .map((b) => {
            const f = figures.data?.boxes.find((x) => x.id === b.id);
            return (
              <li key={b.id}>
                <span>
                  {b.id}@{overview.domain}
                  <small className="num">
                    {f ? `${num(f.received)} empfangen, ${num(f.sent)} gesendet${f.answerHours !== undefined ? `, erste Antwort meist nach ${num(f.answerHours)} Std` : ''}. ` : ''}
                    {b.autoReply ? 'Automatische Bestätigung an.' : ''}
                    {!b.receives ? 'Nur Versand.' : !b.sends ? 'Nur Empfang.' : ''}
                  </small>
                </span>
                {overview.manage && <IconButton label={`${b.name} einstellen`} icon={<Sliders size={18} />} onClick={() => setEdit(b)} />}
              </li>
            );
          })}
      </ul>
      {overview.manage && <Delivery />}
      {edit && <BoxSheet box={edit} onClose={() => (setEdit(null), onChange())} />}
    </>
  );
}

function BoxSheet({ box, onClose }: { box: Mailbox; onClose: () => void }) {
  const [auto, setAuto] = useState(box.autoReply);
  const [text, setText] = useState(box.autoText);
  const [signature, setSignature] = useState(box.signature);
  return (
    <Sheet open onClose={onClose} title={box.name} subtitle={box.purpose}>
      <form
        className="reg-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await desk.configureBox(box.id, { autoReply: auto, autoText: text.trim(), signature: signature.trim() })) {
      toast('Gespeichert', 'positive');
      onClose();
    }
        }}
      >
        {box.receives && (
          <>
            <Toggle id="box-auto" checked={auto} onChange={setAuto} label="Eingang automatisch bestätigen" description="Einmal je neuem Vorgang. Nie auf automatische Nachrichten, Spam oder unbestätigte Absender." />
            <label className="field">
              <span className="field-label">Text der Bestätigung</span>
              <textarea className="input input--area" maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
            </label>
          </>
        )}
        {box.sends && (
          <label className="field">
            <span className="field-label">Signatur</span>
            <textarea className="input input--area" maxLength={400} value={signature} onChange={(e) => setSignature(e.target.value)} />
          </label>
        )}
        <Button variant="primary" block type="submit">
          Speichern
        </Button>
      </form>
    </Sheet>
  );
}

const KIND: Record<string, string> = { verify: 'Adresse bestätigen', invite: 'Einladung', reset: 'Passwort zurücksetzen', 'password-changed': 'Passwort geändert', 'email-confirm': 'Neue Adresse bestätigen', 'email-requested': 'Adressänderung angefordert', 'email-changed': 'Adresse geändert', security: 'Sicherheit', 'deletion-planned': 'Löschung vorgemerkt', 'deletion-done': 'Konto gelöscht', ticket: 'Supportantwort', digest: 'Erinnerung', newsletter: 'Newsletter', 'newsletter-confirm': 'Newsletter bestätigen', 'newsletter-test': 'Newsletter-Test', receipt: 'Eingangsbestätigung', reply: 'Post aus dem Council', ops: 'Betriebswarnung' };
function Release({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [address, setAddress] = useState('');
  const [reason, setReason] = useState('');
  const { busy, failure, run } = useSubmit();
  return (
    <Sheet open onClose={onClose} kind="dialog" size="sm" title="Adresse freigeben" subtitle="Danach verschickt ONYVIQ wieder E-Mails dorthin. Nach einer Beschwerde nur, wenn die Person das selbst möchte.">
      <form
        className="reg-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!(await run(() => desk.releaseAddress(address, reason)))) return;
          toast('Die Adresse ist wieder frei.');
          onDone();
          onClose();
        }}
      >
        <Problem failure={failure} />
        <Field label="E-Mail-Adresse" type="email" inputMode="email" autoComplete="off" required maxLength={254} value={address} onChange={(e) => setAddress(e.target.value)} error={failure?.fields.address} />
        <Field label="Grund" required minLength={5} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} error={failure?.fields.reason} hint="Steht im Protokoll." />
        <p className="hint">Auch Resend sperrt solche Adressen. Dort muss der Eintrag unter „Suppressions“ ebenfalls entfernt werden.</p>
        <Button variant="primary" block type="submit" disabled={busy}>
          Freigeben
        </Button>
      </form>
    </Sheet>
  );
}

function Delivery() {
  const [status, setStatus] = useState('');
  const [release, setRelease] = useState(false);
  const { data, state, reload } = useList(() => desk.delivery(status || undefined));
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else void reload();
  }, [status, reload]);
  if (!data) return state;
  const f = data.figures;
  const sent = Object.entries(f.byStatus).reduce((s, [k, n]) => s + (['sent', 'delivered', 'delayed'].includes(k) ? n : 0), 0);
  return (
    <>
      <h2 className="field-label">Versand, letzte 30 Tage</h2>
      <div className="ops-grid">
        <Card label="Dienst" value={f.enabled ? (f.provider === 'resend' ? 'Resend' : 'SMTP') : 'aus'} note={f.mode === 'test' ? 'Testbetrieb' : `Höchstens ${num(f.limit)} am Tag`} />
        <Card label="Übergeben" value={num(sent)} note={`${num(f.byStatus.delivered ?? 0)} davon als zugestellt gemeldet`} />
        <Card label="Unzustellbar" value={num((f.byStatus.bounced ?? 0) + (f.byStatus.failed ?? 0) + (f.byStatus.suppressed ?? 0))} note={`${num(f.byStatus.complained ?? 0)} als Spam gemeldet`} />
        <Card label="In der Warteschlange" value={num(f.waiting)} note={f.oldestWaiting ? `Älteste seit ${dateTime(f.oldestWaiting)}` : 'Nichts wartet'} />
        <Card label="Gesperrte Adressen" value={num(f.suppressed)} note="Nach Rückläufern und Beschwerden" />
      </div>
      {f.suppressed > 0 && (
        <Button size="sm" onClick={() => setRelease(true)}>
          Adresse freigeben
        </Button>
      )}
      {release && <Release onClose={() => setRelease(false)} onDone={() => void reload()} />}
      {f.paused && <p className="banner">Der Versand pausiert bis {dateTime(f.paused)}.</p>}
      {f.problem && <p className="banner">Letzte Störung ({dateTime(f.problem.at)}): {f.problem.text}</p>}
      <Bars rows={f.byKind.map((k) => ({ name: KIND[k.kind] ?? k.kind, n: k.n }))} />
      <div className="desk__filters">
        <Pick label="Versandstatus" value={status} options={[['', 'Die letzten 100'], ...Object.entries(DELIVERY)]} onChange={setStatus} />
      </div>
      <ul className="pick-list">
        {data.log.map((r: MailLogRow) => (
          <li key={r.id}>
            <span>
              {KIND[r.kind] ?? r.kind} an {r.to}
              <small className="num">
                {DELIVERY[r.status] ?? r.status} · {dateTime(r.updatedAt)}
                {r.attempts > 1 && ` · ${r.attempts} Versuche`}
                {r.error && ` · ${r.error}`}
              </small>
            </span>
          </li>
        ))}
      </ul>
      {!data.log.length && <p className="hint">Keine E-Mail mit diesem Status.</p>}
    </>
  );
}
