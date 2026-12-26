import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { AreaAdmin } from '../../../domain/areas';
import type { Id, Role } from '../../../domain/types';
import { REPORT_CATEGORIES } from '../../../domain/types';
import { ACTION_LABEL, GLOBAL_ROOM_ID, permit, roleLabel, toast, useApp } from '../../../state/core';
import { Avatar, Button, EmptyState, Segmented } from '../../../design/components/primitives';
import { Sheet } from '../../../design/components/Sheet';
import { latest } from '../../../state/latest';
import { roomName } from '../actions';
import { council, type AccountFilter, type AccountHistory, type CouncilAccount } from '../council';
import { Nick, ReasonSheet } from './councilParts';
import { dateTime } from './form';
import { SANCTION_LABEL } from './parts';

const TEAM_ROLES: Role[] = ['supporter', 'host', 'eventmanager', 'communitymanager', 'reporter', 'factchecker', 'editor', 'moderator', 'senior-moderator', 'trustreviewer', 'mailagent', 'privacyofficer', 'securityofficer', 'newseditor', 'analyst', 'administrator'];
/** Roles that can be limited to one room or one protected area. */
const PLACES: Partial<Record<Role, { rooms: boolean; areas: boolean; whole: boolean }>> = {
  host: { rooms: true, areas: false, whole: false },
  moderator: { rooms: true, areas: true, whole: true },
  'senior-moderator': { rooms: true, areas: true, whole: true },
  trustreviewer: { rooms: false, areas: true, whole: true },
};
const STATUS: Record<string, string> = { active: 'Aktiv', deletion_pending: 'Löschung vorgemerkt' };
const FILTERS: { value: AccountFilter; label: string }[] = [
  { value: 'all', label: 'Alle' },
  { value: 'new', label: 'Neu' },
  { value: 'sanctioned', label: 'Mit Maßnahme' },
  { value: 'team', label: 'Team' },
];

export function Accounts() {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<AccountFilter>('all');
  const [list, setList] = useState<CouncilAccount[] | null>(null);
  const [more, setMore] = useState(false);
  const [failed, setFailed] = useState(false);
  // The open person is kept apart from the list: a changed list or filter never closes the window.
  const [open, setOpen] = useState<CouncilAccount | null>(null);
  const [newest] = useState(latest);
  const load = useCallback(
    async (offset = 0) => {
      const current = newest();
      const r = await council.accounts(q.trim(), filter, offset);
      if (!current()) return;
      setFailed(!r);
      if (!r) return;
      setList((old) => (offset ? [...(old ?? []), ...r.accounts] : r.accounts));
      setMore(r.more);
    },
    [q, filter, newest],
  );
  const reload = async (id: Id) => {
    const a = (await council.account(id))?.accounts[0];
    if (!a) return;
    setOpen((o) => (o?.id === id ? a : o));
    setList((old) => old?.map((x) => (x.id === id ? a : x)) ?? old);
  };
  useEffect(() => {
    const t = setTimeout(() => void load(), 250);
    return () => clearTimeout(t);
  }, [load]);
  const profiles = useApp((s) => s.profiles);
  return (
    <>
      <div className="toolbar">
        <input className="input input--sm" type="search" value={q} placeholder="Nickname" aria-label="Konten durchsuchen" onChange={(e) => setQ(e.target.value)} />
        <Segmented size="sm" label="Auswahl" value={filter} onChange={setFilter} options={FILTERS} />
      </div>
      {failed ? (
        <EmptyState title="Nicht geladen" action={<Button onClick={() => void load()}>Erneut versuchen</Button>}>
          Die Konten konnten nicht geladen werden.
        </EmptyState>
      ) : !list ? (
        <p className="hint" role="status">
          Wird geladen …
        </p>
      ) : (
        !list.length && <EmptyState title="Kein Konto gefunden">{q ? 'Suche nach einem Teil des Nicknames.' : 'In dieser Auswahl gibt es keine Konten.'}</EmptyState>
      )}
      <ul className="case-list">
        {list?.map((a) => (
          <li key={a.id}>
            <button className="case-row" onClick={() => setOpen(a)}>
              <Avatar profile={profiles[a.id]} size={32} plain />
              <span className="case-row__main">
                <span className="case-row__title">{profiles[a.id]?.nick}</span>
                <span className="case-row__excerpt truncate">{a.grants.map((g) => roleLabel(g.role) + (g.scopeId ? ` (${roomName(g.scopeId)})` : '')).join(', ') || `Mitglied seit ${dateTime(a.createdAt)}`}</span>
              </span>
              <span className="status">{a.sanctions[0] ? SANCTION_LABEL[a.sanctions[0].kind] : (STATUS[a.status] ?? a.status)}</span>
            </button>
          </li>
        ))}
      </ul>
      {more && list && (
        <Button variant="ghost" onClick={() => void load(list.length)}>
          Weitere anzeigen
        </Button>
      )}
      {open && <AccountSheet a={open} onClose={() => setOpen(null)} reload={() => reload(open.id)} />}
    </>
  );
}

type Step = { title: string; action: string; danger?: boolean; run: (reason: string) => Promise<boolean>; form?: 'hours' | 'title'; hint?: ReactNode };

function AccountSheet({ a, onClose, reload }: { a: CouncilAccount; onClose: () => void; reload: () => Promise<void> }) {
  const me = useApp((s) => s.me?.id);
  const rooms = useApp((s) => s.rooms);
  const [step, setStep] = useState<Step | null>(null);
  const [role, setRole] = useState<Role>('host');
  const [place, setPlace] = useState('');
  const [areas, setAreas] = useState<AreaAdmin[]>([]);
  const [hours, setHours] = useState(24);
  const [title, setTitle] = useState('');
  const [link, setLink] = useState<string | null>(null);
  const [history, setHistory] = useState<AccountHistory | null>(null);
  const self = a.id === me;
  const loadHistory = useCallback(async () => {
    if (!self) setHistory((await council.history(a.id)) ?? null);
  }, [a.id, self]);
  useEffect(() => void loadHistory(), [loadHistory]);
  const mayRoles = permit('role.assign').allowed && !self;
  useEffect(() => {
    if (mayRoles && permit('area.manage').allowed) void council.areas().then((r) => r && setAreas(r.areas));
  }, [mayRoles]);
  const at = PLACES[role];
  const mayManage = permit('user.manage').allowed && !self;
  const maySuspend = permit('user.suspend').allowed;
  const done = (p: Promise<boolean>) => p.then(async (ok) => (ok && (toast('Gespeichert', 'positive'), await Promise.all([reload(), loadHistory()])), ok));
  const past = history?.sanctions.filter((s) => !a.sanctions.some((x) => x.id === s.id)) ?? [];
  return (
    <Sheet open onClose={onClose} title={<Nick id={a.id} />} subtitle={`${STATUS[a.status] ?? a.status} · seit ${dateTime(a.createdAt)}${a.mfa === undefined ? '' : ` · zweiter Faktor ${a.mfa ? 'an' : 'aus'}`}`} size="lg">
      <h3 className="field-label">Maßnahmen</h3>
      {a.sanctions.length === 0 && <p className="hint">Keine aktive Maßnahme.</p>}
      <ul className="blocklist">
        {a.sanctions.map((s) => (
          <li key={s.id}>
            <span>
              <strong>{SANCTION_LABEL[s.kind]}</strong> · {s.reason}
              <small className="hint"> {s.expiresAt ? `bis ${dateTime(s.expiresAt)}` : 'ohne festes Ende'}</small>
            </span>
            {!self && permit(s.kind === 'suspend' ? 'user.suspend' : 'user.timeout').allowed && (
              <Button size="sm" variant="ghost" onClick={() => setStep({ title: 'Maßnahme aufheben', action: 'Aufheben', run: (r) => done(council.revokeSanction(s.id, r)) })}>
                Aufheben
              </Button>
            )}
          </li>
        ))}
      </ul>
      {!self && (
        <div className="row-wrap">
          {permit('user.warn').allowed && <Button onClick={() => setStep({ title: 'Verwarnen', action: 'Verwarnen', run: (r) => done(council.sanction(a.id, 'warn', r)) })}>Verwarnen</Button>}
          {permit('user.timeout').allowed && <Button onClick={() => setStep({ title: 'Schreibpause', action: 'Schreibpause verhängen', form: 'hours', run: () => Promise.resolve(false) })}>Schreibpause</Button>}
          {maySuspend && (
            <>
              <Button onClick={() => setStep({ title: 'Konto einschränken', action: 'Einschränken', hint: 'Die Person kann lesen, aber nicht mehr schreiben.', run: (r) => done(council.sanction(a.id, 'restrict', r)) })}>Einschränken</Button>
              <Button variant="danger" onClick={() => setStep({ title: 'Konto sperren', action: 'Sperren', danger: true, hint: 'Beendet sofort alle Sitzungen. Die Person kann einmal Widerspruch einlegen.', run: (r) => done(council.sanction(a.id, 'suspend', r)) })}>
                Sperren
              </Button>
            </>
          )}
        </div>
      )}
      {history && (past.length > 0 || history.cases.length > 0) && (
        <>
          <h3 className="field-label">Verlauf</h3>
          <ol className="timeline">
            {[
              ...past.map((s) => ({ at: s.createdAt, text: `${SANCTION_LABEL[s.kind]}: ${s.reason}${s.revokedAt ? ' (aufgehoben)' : ' (abgelaufen)'}` })),
              ...history.cases.map((c) => ({ at: c.createdAt, text: `Meldung Nr. ${c.number}: ${REPORT_CATEGORIES.find((x) => x.id === c.category)?.label ?? c.category}, ${c.status === 'resolved' ? (c.action ? ACTION_LABEL[c.action] : 'abgeschlossen') : 'offen'}` })),
            ]
              .sort((x, y) => y.at - x.at)
              .map((x, i) => (
                <li key={i}>
                  <span className="num">{dateTime(x.at)}</span> {x.text}
                </li>
              ))}
          </ol>
        </>
      )}
      {mayManage && (
        <>
          <h3 className="field-label">Hilfe beim Zugang</h3>
          <p className="hint">Prüfe zuerst auf einem anderen Weg, dass wirklich diese Person fragt. Sie wird über beides benachrichtigt.</p>
          <div className="row-wrap">
            <Button
              onClick={() =>
                setStep({
                  title: 'Link für neues Passwort',
                  action: 'Link erstellen',
                  hint: 'Der Link gilt eine Stunde und einmal. Ein zweiter Faktor bleibt bestehen.',
                  run: async (r) => {
                    const x = await council.passwordLink(a.id, r);
                    if (x?.url) setLink(x.url);
                    else if (x) toast('Der Link wurde per E-Mail gesendet', 'positive');
                    return !!x;
                  },
                })
              }
            >
              Neues Passwort
            </Button>
            <Button onClick={() => setStep({ title: 'Zweiten Faktor zurücksetzen', action: 'Zurücksetzen', danger: true, hint: 'Entfernt Authenticator-App, Wiederherstellungscodes und Passkeys und meldet alle Geräte ab.', run: (r) => done(council.resetSecondFactor(a.id, r)) })}>Zweiten Faktor zurücksetzen</Button>
          </div>
          {link && (
            <p className="banner banner--accent" role="status">
              <span>Link erstellt. Er wird nur jetzt angeboten: Gib ihn direkt an die Person weiter.</span>
              <button className="text-link" onClick={() => void navigator.clipboard?.writeText(link).then(() => toast('Link kopiert', 'positive'))}>
                Kopieren
              </button>
            </p>
          )}
          <h3 className="field-label">Anerkennung</h3>
          <p className="hint">Ein geprüfter Beitrag zählt für Rang und Level. Titel, Abzeichen und der Rang „Legende“ sind Würdigungen. Nichts davon verleiht Rechte.</p>
          {!!history?.awards.some((x) => x.at) && (
            <div className="chips">
              {history.awards
                .filter((x) => x.at)
                .map((x) => (
                  <button key={x.id} className="chip" aria-label={`${x.name} zurücknehmen`} onClick={() => setStep({ title: `„${x.name}“ zurücknehmen`, action: 'Zurücknehmen', danger: true, hint: 'Nur, wenn die Auszeichnung irrtümlich vergeben wurde.', run: (r) => done(council.correct(a.id, { award: x.id }, r)) })}>
                    {x.name} <span aria-hidden="true">×</span>
                  </button>
                ))}
            </div>
          )}
          <div className="row-wrap">
            <Button onClick={() => setStep({ title: 'Beitrag würdigen', action: 'Danken', hint: 'Die Person sieht deine Begründung.', run: (r) => done(council.recognise(a.id, undefined, r)) })}>Beitrag würdigen</Button>
            <Button onClick={() => (setTitle(''), setStep({ title: 'Auszeichnung vergeben', action: 'Vergeben', form: 'title', run: () => Promise.resolve(false) }))}>Auszeichnung vergeben</Button>
            {history && <Button onClick={() => setStep({ title: history.legend ? 'Rang „Legende“ beenden' : 'Als Legende würdigen', action: history.legend ? 'Beenden' : 'Würdigen', hint: history.legend ? 'Der Rang ergibt sich danach wieder aus den Punkten.' : 'Der höchste Rang. Selten, und immer mit Begründung.', run: (r) => done(council.correct(a.id, { legend: !history.legend }, r)) })}>{history.legend ? 'Legende beenden' : 'Legende'}</Button>}
          </div>
        </>
      )}
      <h3 className="field-label">Rollen</h3>
      {!a.grants.length && <p className="hint">Keine Teamrolle.</p>}
      <ul className="blocklist">
        {a.grants.map((g) => (
          <li key={g.id}>
            <span>
              {roleLabel(g.role)}
              {g.scopeId && ` · ${areas.find((x) => x.id === g.scopeId)?.name ?? roomName(g.scopeId)}`}
            </span>
            {mayRoles && (
              <Button size="sm" variant="ghost" onClick={() => setStep({ title: 'Rolle entziehen', action: 'Entziehen', run: (r) => done(council.revokeRole(g.id, r)) })}>
                Entziehen
              </Button>
            )}
          </li>
        ))}
      </ul>
      {mayRoles && (
        <>
          <p className="hint">Rollenprüfung: {a.roleChecked ? 'bestanden' : 'offen'}. Teamrechte wirken erst nach Prüfung und mit zweitem Faktor oder Passkey.</p>
          <div className="row-wrap">
            <Button variant="ghost" onClick={() => setStep({ title: a.roleChecked ? 'Rollenprüfung zurücknehmen' : 'Rollenprüfung bestätigen', action: 'Speichern', run: (r) => done(council.roleCheck(a.id, !a.roleChecked, r)) })}>
              {a.roleChecked ? 'Prüfung zurücknehmen' : 'Prüfung bestätigen'}
            </Button>
          </div>
          {a.roleChecked && (
            <div className="row-wrap">
              <select className="input input--sm" aria-label="Rolle" value={role} onChange={(e) => (setRole(e.target.value as Role), setPlace(''))}>
                {TEAM_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {roleLabel(r)}
                  </option>
                ))}
              </select>
              {at && (
                <select className="input input--sm" aria-label="Raum oder Bereich" value={place} onChange={(e) => setPlace(e.target.value)}>
                  <option value="">{at.whole ? 'Ganze Plattform, ohne geschützte Räume' : 'Raum wählen'}</option>
                  {at.areas && (
                    <optgroup label="Schutzbereiche">
                      {areas.map((x) => (
                        <option key={x.id} value={`area:${x.id}`}>
                          {x.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {at.rooms && (
                    <optgroup label="Räume">
                      {rooms
                        .filter((r) => r.id !== GLOBAL_ROOM_ID && !r.areaId)
                        .map((r) => (
                          <option key={r.id} value={`room:${r.id}`}>
                            {r.name}
                          </option>
                        ))}
                    </optgroup>
                  )}
                </select>
              )}
              <Button disabled={!!at && !at.whole && !place} onClick={() => setStep({ title: `Rolle vergeben: ${roleLabel(role)}`, action: 'Vergeben', run: (r) => done(council.grant(a.id, role, place.startsWith('room:') ? { roomId: place.slice(5) } : place.startsWith('area:') ? { areaId: place.slice(5) } : {}, r)) })}>
                Rolle vergeben
              </Button>
            </div>
          )}
        </>
      )}
      {step && (
        <ReasonSheet
          title={step.title}
          action={step.action}
          danger={step.danger}
          onSubmit={(r) => {
            if (step.form === 'hours') return done(council.sanction(a.id, 'timeout', r, hours));
            if (step.form === 'title') return title ? done(council.recognise(a.id, title, r)) : (toast('Bitte wähle eine Auszeichnung.'), Promise.resolve(false));
            return step.run(r);
          }}
          onClose={() => setStep(null)}
        >
          {step.hint && <p className="hint">{step.hint}</p>}
          {step.form === 'hours' && <Hours value={hours} onChange={setHours} />}
          {step.form === 'title' && (
            <label className="field">
              <span className="field-label">Auszeichnung</span>
              <select className="input" value={title} onChange={(e) => setTitle(e.target.value)}>
                <option value="">Bitte wählen</option>
                {history?.awards
                  .filter((x) => !x.at)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name} ({x.kind === 'title' ? 'Titel' : 'Abzeichen'})
                    </option>
                  ))}
              </select>
            </label>
          )}
        </ReasonSheet>
      )}
    </Sheet>
  );
}

const Hours = ({ value, onChange }: { value: number; onChange: (h: number) => void }) => (
  <label className="field">
    <span className="field-label">Dauer</span>
    <select className="input" value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {[
        [1, '1 Stunde'],
        [24, '24 Stunden'],
        [72, '3 Tage'],
        [168, '7 Tage'],
        [720, '30 Tage'],
      ].map(([h, l]) => (
        <option key={h} value={h}>
          {l}
        </option>
      ))}
    </select>
  </label>
);
