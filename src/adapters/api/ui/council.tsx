import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ShieldCheck } from 'lucide-react';
import type { Id, Role, Room } from '../../../domain/types';
import { GLOBAL_ROOM_ID, permit, roleLabel, roomById, toast, useApp } from '../../../state/core';
import { Avatar, Button, EmptyState } from '../../../design/components/primitives';
import { Sheet } from '../../../design/components/Sheet';
import { council, roomName, setRoomSlowMode, updateRoom, type Appeal, type CouncilAccount, type Invite, type Proposal } from '../actions';
import { dateTime } from './form';
import { SANCTION_LABEL } from './parts';

/** Live part of the council. Loaded only when a team member opens it. */
export const CouncilNote = () => <ShieldCheck size={14} aria-hidden="true" />;
export const PolicyProbe = null as null | (() => ReactNode);

const caseScope = { scope: { kind: 'case' as const } };

export const councilTabs = () => [
  { value: 'accounts', label: 'Konten', on: permit('user.suspend').allowed, render: () => <Accounts /> },
  { value: 'appeals', label: 'Widersprüche', on: permit('report.handle.escalated', caseScope).allowed, render: () => <Appeals /> },
  { value: 'rooms', label: 'Räume', on: permit('room.create').allowed, render: () => <Rooms /> },
  { value: 'invites', label: 'Einladungen', on: permit('invite.manage').allowed, render: () => <Invites /> },
  { value: 'ops', label: 'Betrieb', on: permit('audit.read').allowed, render: () => <Ops /> },
];

/** Loads a list, shows waiting and failure, and offers a reload after each change. */
function useList<T>(load: () => Promise<T | undefined>) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    const r = await load();
    setFailed(r === undefined);
    if (r !== undefined) setData(r);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => void reload(), [reload]);
  const state: ReactNode = failed ? (
    <EmptyState title="Nicht geladen" action={<Button onClick={() => void reload()}>Erneut versuchen</Button>}>
      Diese Daten konnten nicht geladen werden.
    </EmptyState>
  ) : !data ? (
    <p className="hint" role="status">
      Wird geladen …
    </p>
  ) : null;
  return { data, state, reload };
}

/** Every decision needs a reason; it ends up in the audit log and, where it concerns a person, with them. */
function ReasonSheet({ title, action, danger, children, onSubmit, onClose }: { title: string; action: string; danger?: boolean; children?: ReactNode; onSubmit: (reason: string) => Promise<boolean>; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open onClose={onClose} kind="dialog" size="sm" title={title}>
      <form
        className="reg-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const done = await onSubmit(reason.trim());
          setBusy(false);
          if (done) onClose();
        }}
      >
        {children}
        <label className="field">
          <span className="field-label">Begründung (Pflicht, wird protokolliert)</span>
          <textarea className="input input--area" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
        </label>
        <Button variant={danger ? 'danger' : 'primary'} block type="submit" disabled={busy || reason.trim().length < 8}>
          {action}
        </Button>
      </form>
    </Sheet>
  );
}

const Nick = ({ id }: { id: Id }) => <>{useApp((s) => s.profiles[id]?.nick) ?? 'Unbekannt'}</>;

/* ---------------------------------------------------------------- accounts */

const TEAM_ROLES: Role[] = ['supporter', 'host', 'editor', 'moderator', 'senior-moderator', 'administrator'];
const STATUS: Record<string, string> = { active: 'Aktiv', deletion_pending: 'Löschung vorgemerkt' };

function Accounts() {
  const [q, setQ] = useState('');
  const [list, setList] = useState<CouncilAccount[] | null>(null);
  const [open, setOpen] = useState<Id | null>(null);
  const load = useCallback(async () => setList((await council.accounts(q.trim())) ?? []), [q]);
  useEffect(() => {
    const t = setTimeout(() => void load(), 250);
    return () => clearTimeout(t);
  }, [load]);
  const profiles = useApp((s) => s.profiles);
  const current = list?.find((a) => a.id === open);
  return (
    <>
      <div className="toolbar">
        <input className="input input--sm" type="search" value={q} placeholder="Nickname" aria-label="Konten durchsuchen" onChange={(e) => setQ(e.target.value)} />
      </div>
      {list && !list.length && <EmptyState title="Kein Konto gefunden">Suche nach einem Teil des Nicknames.</EmptyState>}
      <ul className="case-list">
        {list?.map((a) => (
          <li key={a.id}>
            <button className="case-row" onClick={() => setOpen(a.id)}>
              <Avatar profile={profiles[a.id]} size={32} plain />
              <span className="case-row__main">
                <span className="case-row__title">{profiles[a.id]?.nick}</span>
                <span className="case-row__excerpt truncate">{a.grants.map((g) => roleLabel(g.role) + (g.scopeId ? ` (${roomName(g.scopeId)})` : '')).join(', ') || 'Mitglied'}</span>
              </span>
              <span className="status">{a.sanctions[0] ? SANCTION_LABEL[a.sanctions[0].kind] : (STATUS[a.status] ?? a.status)}</span>
            </button>
          </li>
        ))}
      </ul>
      {current && <AccountSheet a={current} onClose={() => setOpen(null)} reload={load} />}
    </>
  );
}

type Step = { title: string; action: string; danger?: boolean; run: (reason: string) => Promise<boolean>; form?: ReactNode };

function AccountSheet({ a, onClose, reload }: { a: CouncilAccount; onClose: () => void; reload: () => Promise<void> }) {
  const me = useApp((s) => s.me?.id);
  const rooms = useApp((s) => s.rooms);
  const [step, setStep] = useState<Step | null>(null);
  const [role, setRole] = useState<Role>('host');
  const [room, setRoom] = useState('');
  const [hours, setHours] = useState(24);
  const self = a.id === me;
  const mayRoles = permit('role.assign').allowed && !self;
  const done = (p: Promise<boolean>) => p.then(async (ok) => (ok && (toast('Gespeichert', 'positive'), await reload()), ok));
  return (
    <Sheet open onClose={onClose} title={<Nick id={a.id} />} subtitle={`${STATUS[a.status] ?? a.status} · seit ${dateTime(a.createdAt)} · zweiter Faktor ${a.mfa ? 'an' : 'aus'}`} size="lg">
      <h3 className="field-label">Maßnahmen</h3>
      {a.sanctions.length === 0 && <p className="hint">Keine aktive Maßnahme.</p>}
      <ul className="blocklist">
        {a.sanctions.map((s) => (
          <li key={s.id}>
            <span>
              <strong>{SANCTION_LABEL[s.kind]}</strong> · {s.reason}
              <small className="hint"> {s.expiresAt ? `bis ${dateTime(s.expiresAt)}` : 'ohne festes Ende'}</small>
            </span>
            {!self && (
              <Button size="sm" variant="ghost" onClick={() => setStep({ title: 'Maßnahme aufheben', action: 'Aufheben', run: (r) => done(council.revokeSanction(s.id, r)) })}>
                Aufheben
              </Button>
            )}
          </li>
        ))}
      </ul>
      {!self && (
        <div className="row-wrap">
          <Button onClick={() => setStep({ title: 'Verwarnen', action: 'Verwarnen', run: (r) => done(council.sanction(a.id, 'warn', r)) })}>Verwarnen</Button>
          <Button onClick={() => setStep({ title: 'Schreibpause', action: 'Schreibpause verhängen', run: (r) => done(council.sanction(a.id, 'timeout', r, hours)) })}>Schreibpause</Button>
          <Button onClick={() => setStep({ title: 'Konto einschränken', action: 'Einschränken', run: (r) => done(council.sanction(a.id, 'restrict', r)) })}>Einschränken</Button>
          <Button variant="danger" onClick={() => setStep({ title: 'Konto sperren', action: 'Sperren', danger: true, run: (r) => done(council.sanction(a.id, 'suspend', r)) })}>
            Sperren
          </Button>
        </div>
      )}
      <h3 className="field-label">Rollen</h3>
      <ul className="blocklist">
        {a.grants.map((g) => (
          <li key={g.id}>
            <span>
              {roleLabel(g.role)}
              {g.scopeId && ` · ${roomName(g.scopeId)}`}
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
          <p className="hint">Rollenprüfung: {a.roleChecked ? 'bestanden' : 'offen'}. Teamrechte wirken erst nach Prüfung und mit zweitem Faktor.</p>
          <div className="row-wrap">
            <Button variant="ghost" onClick={() => setStep({ title: a.roleChecked ? 'Rollenprüfung zurücknehmen' : 'Rollenprüfung bestätigen', action: 'Speichern', run: (r) => done(council.roleCheck(a.id, !a.roleChecked, r)) })}>
              {a.roleChecked ? 'Prüfung zurücknehmen' : 'Prüfung bestätigen'}
            </Button>
          </div>
          {a.roleChecked && (
            <div className="row-wrap">
              <select className="input input--sm" aria-label="Rolle" value={role} onChange={(e) => setRole(e.target.value as Role)}>
                {TEAM_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {roleLabel(r)}
                  </option>
                ))}
              </select>
              {role === 'host' && (
                <select className="input input--sm" aria-label="Raum" value={room} onChange={(e) => setRoom(e.target.value)}>
                  <option value="">Raum wählen</option>
                  {rooms
                    .filter((r) => r.id !== GLOBAL_ROOM_ID)
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                </select>
              )}
              <Button disabled={role === 'host' && !room} onClick={() => setStep({ title: `Rolle vergeben: ${roleLabel(role)}`, action: 'Vergeben', run: (r) => done(council.grant(a.id, role, role === 'host' ? room : undefined, r)) })}>
                Rolle vergeben
              </Button>
            </div>
          )}
        </>
      )}
      {step && (
        <ReasonSheet title={step.title} action={step.action} danger={step.danger} onSubmit={step.run} onClose={() => setStep(null)}>
          {step.title === 'Schreibpause' && <Hours value={hours} onChange={(h) => (setHours(h), setStep({ ...step, run: (r) => done(council.sanction(a.id, 'timeout', r, h)) }))} />}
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

/* ----------------------------------------------------------------- appeals */

function Appeals() {
  const { data, state, reload } = useList(council.appeals);
  const [open, setOpen] = useState<{ a: Appeal; overturn: boolean } | null>(null);
  if (state) return state;
  if (!data!.length) return <EmptyState title="Keine offenen Widersprüche">Hier erscheinen Einwände gegen Maßnahmen.</EmptyState>;
  return (
    <>
      <ul className="cards">
        {data!.map((a) => (
          <li key={a.id} className="sanction">
            <h2>
              <Nick id={a.userId} /> · {SANCTION_LABEL[a.kind]}
            </h2>
            <p>
              <strong>Entscheidung:</strong> {a.reason} <small className="hint">({dateTime(a.sanctionedAt)})</small>
            </p>
            <p>
              <strong>Einwand:</strong> {a.text}
            </p>
            {a.own ? (
              <p className="hint">Du hast die Maßnahme verhängt. Den Widerspruch prüft eine andere Person.</p>
            ) : (
              <div className="row-end">
                <Button size="sm" onClick={() => setOpen({ a, overturn: false })}>
                  Maßnahme bestätigen
                </Button>
                <Button size="sm" variant="primary" onClick={() => setOpen({ a, overturn: true })}>
                  Maßnahme aufheben
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {open && (
        <ReasonSheet
          title={open.overturn ? 'Maßnahme aufheben' : 'Maßnahme bestätigen'}
          action="Antwort senden"
          onSubmit={async (r) => {
            const ok = await council.decideAppeal(open.a.id, open.overturn, r);
            await reload();
            return ok;
          }}
          onClose={() => setOpen(null)}
        >
          <p className="hint">Die Person sieht deine Begründung.</p>
        </ReasonSheet>
      )}
    </>
  );
}

/* ------------------------------------------------------------------- rooms */

function Rooms() {
  const { data, state, reload } = useList(council.proposals);
  const rooms = useApp((s) => s.rooms);
  const [open, setOpen] = useState<{ p: Proposal; approve: boolean } | null>(null);
  const [category, setCategory] = useState<'lounge' | 'topic'>('topic');
  const [edit, setEdit] = useState<Room | null>(null);
  return (
    <>
      <h2 className="field-label">Vorschläge</h2>
      {state ?? (!data!.length ? <p className="hint">Keine offenen Vorschläge.</p> : null)}
      <ul className="cards">
        {data?.map((p) => (
          <li key={p.id} className="sanction">
            <h3>{p.name}</h3>
            <p>{p.description}</p>
            <p className="hint">
              <Nick id={p.userId} /> · {dateTime(p.at)}
            </p>
            <div className="row-end">
              <Button size="sm" onClick={() => setOpen({ p, approve: false })}>
                Ablehnen
              </Button>
              <Button size="sm" variant="primary" onClick={() => setOpen({ p, approve: true })}>
                Raum eröffnen
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <h2 className="field-label">Bestehende Räume</h2>
      <ul className="blocklist">
        {rooms.map((r) => (
          <li key={r.id}>
            <span className="truncate">
              {r.name} <small className="hint">{r.status === 'active' ? '' : '· geschlossen'}</small>
            </span>
            <Button size="sm" variant="ghost" onClick={() => setEdit(r)}>
              Verwalten
            </Button>
          </li>
        ))}
      </ul>
      {edit && <RoomAdmin room={edit} onClose={() => setEdit(null)} />}
      {open && (
        <ReasonSheet
          title={open.approve ? `„${open.p.name}“ eröffnen` : `„${open.p.name}“ ablehnen`}
          action={open.approve ? 'Eröffnen' : 'Ablehnen'}
          onSubmit={async (r) => {
            const ok = await council.decideProposal(open.p.id, open.approve, category, r);
            await reload();
            return ok;
          }}
          onClose={() => setOpen(null)}
        >
          {open.approve && (
            <label className="field">
              <span className="field-label">Bereich</span>
              <select className="input" value={category} onChange={(e) => setCategory(e.target.value as 'lounge' | 'topic')}>
                <option value="topic">Thema</option>
                <option value="lounge">Lounge</option>
              </select>
            </label>
          )}
        </ReasonSheet>
      )}
    </>
  );
}

/** For hosts of a room and for the team. The server checks every single field again. */
export function RoomAdmin({ room, onClose }: { room: Room; onClose: () => void }) {
  const [name, setName] = useState(room.name);
  const [description, setDescription] = useState(room.description);
  const [rules, setRules] = useState(room.rules.join('\n'));
  const [announcement, setAnnouncement] = useState(room.announcement ?? '');
  const [slow, setSlow] = useState(room.policy.slowModeSeconds);
  const scope = { scope: { kind: 'room' as const, id: room.id } };
  const mayText = permit('room.update', scope).allowed || permit('room.update.own', { ...scope, ownerId: room.hostId }).allowed;
  const mayClose = room.id !== GLOBAL_ROOM_ID && permit('room.close', scope).allowed;
  const [status, setStatus] = useState(room.status);
  const nextRules = rules
    .split('\n')
    .map((r) => r.trim())
    .filter(Boolean);
  const patch = {
    ...(name.trim() !== room.name && { name: name.trim() }),
    ...(description.trim() !== room.description && { description: description.trim() }),
    ...(nextRules.join('\n') !== room.rules.join('\n') && { rules: nextRules }),
    ...(announcement.trim() !== (room.announcement ?? '') && { announcement: announcement.trim() }),
    ...(slow !== room.policy.slowModeSeconds && { slowModeSeconds: slow }),
    ...(status !== room.status && { status }),
  };
  return (
    <ReasonSheet
      title={`${room.name} verwalten`}
      action="Änderungen speichern"
      onSubmit={async (reason) => {
        if (!Object.keys(patch).length) {
          toast('Es gibt nichts zu speichern.');
          return false;
        }
        const ok = await updateRoom(room.id, patch, reason);
        if (ok) toast('Raum aktualisiert', 'positive');
        return ok;
      }}
      onClose={onClose}
    >
      {mayText && (
        <>
          <label className="field">
            <span className="field-label">Name</span>
            <input className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Beschreibung</span>
            <input className="input" value={description} maxLength={280} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Regeln (eine je Zeile, höchstens 8)</span>
            <textarea className="input input--area" value={rules} onChange={(e) => setRules(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Hinweis im Raum</span>
            <input className="input" value={announcement} maxLength={200} onChange={(e) => setAnnouncement(e.target.value)} />
          </label>
        </>
      )}
      {permit('room.slowmode', scope).allowed && (
        <label className="field">
          <span className="field-label">Slow Mode</span>
          <select className="input" value={slow} onChange={(e) => setSlow(Number(e.target.value))}>
            {[...new Set([0, 5, 15, 30, 60, 300, slow])].map((s) => (
              <option key={s} value={s}>
                {s ? `${s} Sekunden` : 'Aus'}
              </option>
            ))}
          </select>
        </label>
      )}
      {mayClose && (
        <label className="check">
          <input type="checkbox" checked={status !== 'active'} onChange={(e) => setStatus(e.target.checked ? 'closed' : 'active')} />
          <span>Raum schließen (Verlauf bleibt lesbar)</span>
        </label>
      )}
    </ReasonSheet>
  );
}

/* ----------------------------------------------------------------- invites */

function Invites() {
  const { data, state, reload } = useList<(Invite & { revokedAt?: number })[]>(council.invites);
  const [label, setLabel] = useState('');
  const [uses, setUses] = useState(1);
  const [code, setCode] = useState<string | null>(null);
  const now = Date.now();
  return (
    <>
      <form
        className="row-wrap"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await council.createInvite(label.trim(), uses, 14);
          if (!r) return;
          setCode(r.code);
          setLabel('');
          await reload();
        }}
      >
        <input className="input input--sm" value={label} maxLength={60} placeholder="Notiz, z. B. Testrunde 1" aria-label="Notiz zur Einladung" onChange={(e) => setLabel(e.target.value)} />
        <select className="input input--sm" aria-label="Anzahl der Konten" value={uses} onChange={(e) => setUses(Number(e.target.value))}>
          {[1, 5, 10, 25].map((n) => (
            <option key={n} value={n}>
              {n === 1 ? '1 Konto' : `${n} Konten`}
            </option>
          ))}
        </select>
        <Button type="submit" variant="primary">
          Einladung erstellen
        </Button>
      </form>
      {code && (
        <p className="banner banner--accent" role="status">
          Code: <strong className="num">{code}</strong> · 14 Tage gültig. Er wird nur jetzt angezeigt.{' '}
          <button className="text-link" onClick={() => void navigator.clipboard?.writeText(code).then(() => toast('Code kopiert', 'positive'))}>
            Kopieren
          </button>
        </p>
      )}
      {state}
      <ul className="blocklist">
        {data?.map((i) => {
          const over = i.revokedAt ? 'zurückgezogen' : i.uses >= i.maxUses ? 'verbraucht' : i.expiresAt && i.expiresAt < now ? 'abgelaufen' : null;
          return (
            <li key={i.id}>
              <span className="truncate">
                {i.label || 'Ohne Notiz'}{' '}
                <small className="hint num">
                  · {i.uses}/{i.maxUses} genutzt{over ? ` · ${over}` : i.expiresAt ? ` · bis ${dateTime(i.expiresAt)}` : ''}
                </small>
              </span>
              {!over && (
                <Button size="sm" variant="ghost" onClick={() => void council.revokeInvite(i.id).then(reload)}>
                  Zurückziehen
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

/* --------------------------------------------------------------- operation */

const METRICS: [string, string, string?][] = [
  ['members', 'Aktive Konten'],
  ['online', 'Gerade online'],
  ['connections', 'Verbindungen'],
  ['openCases', 'Offene Meldungen'],
  ['rssMb', 'Speicher des Servers', 'MB'],
  ['loopP99Ms', 'Reaktionszeit p99', 'ms'],
  ['dbMb', 'Datenbank', 'MB'],
  ['uptimeSeconds', 'Laufzeit', 's'],
];

function Ops() {
  const { data, state, reload } = useList(council.status);
  const slow = useApp((s) => roomById(GLOBAL_ROOM_ID, s)?.policy.slowModeSeconds ?? 0);
  useEffect(() => {
    const t = setInterval(() => !document.hidden && void reload(), 15_000);
    return () => clearInterval(t);
  }, [reload]);
  return (
    <>
      {state}
      {data && (
        <div className="ops-grid">
          {METRICS.map(([k, label, unit]) => (
            <div className="ops-card" key={k}>
              <span className="ops-card__label caps">{label}</span>
              <span className="ops-card__value num">
                {Number(data[k] ?? 0).toLocaleString('de-DE')} {unit}
              </span>
            </div>
          ))}
        </div>
      )}
      <p className="hint">Gemessen auf dem Server, Stand der letzten 15 Sekunden. Version {String(data?.version ?? '–')}</p>
      <h2 className="field-label">Slow Mode im Global Chat</h2>
      <div className="row-wrap">
        {[0, 5, 15, 30].map((s) => (
          <button key={s} className={`chip ${slow === s ? 'is-on' : ''}`} aria-pressed={slow === s} onClick={() => void setRoomSlowMode(GLOBAL_ROOM_ID, s)}>
            {s ? `${s} s` : 'Aus'}
          </button>
        ))}
      </div>
    </>
  );
}
