import { useEffect, useState, type ReactNode } from 'react';
import { Plus, Share2, ShieldCheck } from 'lucide-react';
import type { Room } from '../../../domain/types';
import { GLOBAL_ROOM_ID, permit, roomById, toast, useApp } from '../../../state/core';
import { canSomewhere } from '../../../domain/permissions';
import { Button, EmptyState } from '../../../design/components/primitives';
import { Sheet } from '../../../design/components/Sheet';
import { council, setRoomSlowMode, updateRoom, type Appeal, type Invite, type PlannedEvent, type Proposal, type ServerStatus } from '../actions';
import { Accounts } from './councilAccounts';
import { Nick, ReasonSheet, useList } from './councilParts';
import { SignalDesk } from './Signal';
import { dateTime } from './form';
import { SANCTION_LABEL } from './parts';

/** Live part of the council. Loaded only when a team member opens it. */
export const CouncilNote = () => <ShieldCheck size={14} aria-hidden="true" />;
export const PolicyProbe = null as null | (() => ReactNode);

const may = (p: 'event.submit' | 'event.approve' | 'article.draft' | 'article.review') => {
  const { actor } = useApp.getState();
  return !!actor && canSomewhere(actor, p);
};
const caseScope = { scope: { kind: 'case' as const } };

export const councilTabs = () => [
  { value: 'accounts', label: 'Konten', on: permit('user.warn').allowed, render: () => <Accounts /> },
  { value: 'appeals', label: 'Widersprüche', on: permit('report.handle.escalated', caseScope).allowed, render: () => <Appeals /> },
  { value: 'rooms', label: 'Räume', on: permit('room.create').allowed, render: () => <Rooms /> },
  { value: 'events', label: 'Termine', on: may('event.submit') || may('event.approve'), render: () => <Events /> },
  { value: 'signal', label: 'Signal', on: useApp.getState().features.signal && (may('article.draft') || may('article.review')), render: () => <SignalDesk /> },
  { value: 'invites', label: 'Einladungen', on: permit('invite.manage').allowed, render: () => <Invites /> },
  { value: 'ops', label: 'Betrieb', on: permit('audit.read').allowed, render: () => <Ops /> },
];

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
  const [create, setCreate] = useState(false);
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
      <div className="toolbar">
        <h2 className="field-label">Bestehende Räume</h2>
        <Button size="sm" icon={<Plus size={16} />} onClick={() => setCreate(true)}>
          Raum anlegen
        </Button>
      </div>
      <ul className="blocklist">
        {rooms.map((r) => (
          <li key={r.id}>
            <span className="truncate">
              {r.name} <small className="hint">{[r.category === 'lounge' ? 'Lounge' : r.category === 'topic' ? 'Thema' : 'Hauptraum', r.status === 'closed' && 'geschlossen', r.status === 'archived' && 'archiviert'].filter(Boolean).join(' · ')}</small>
            </span>
            <Button size="sm" variant="ghost" onClick={() => setEdit(r)}>
              Verwalten
            </Button>
          </li>
        ))}
      </ul>
      {edit && <RoomAdmin room={edit} onClose={() => setEdit(null)} />}
      {create && <CreateRoom onClose={() => setCreate(false)} />}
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
          {open.approve && <Category value={category} onChange={setCategory} />}
        </ReasonSheet>
      )}
    </>
  );
}

const Category = ({ value, onChange }: { value: string; onChange: (c: 'lounge' | 'topic') => void }) => (
  <label className="field">
    <span className="field-label">Bereich</span>
    <select className="input" value={value} onChange={(e) => onChange(e.target.value as 'lounge' | 'topic')}>
      <option value="topic">Thema</option>
      <option value="lounge">Lounge</option>
    </select>
  </label>
);

function CreateRoom({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<'lounge' | 'topic'>('topic');
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open onClose={onClose} kind="dialog" size="sm" title="Raum anlegen" subtitle="Der Raum ist sofort für alle sichtbar." initialFocus="input">
      <form
        className="reg-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const done = await council.createRoom(name.trim(), description.trim(), category);
          setBusy(false);
          if (!done) return;
          toast('Raum angelegt', 'positive');
          onClose();
        }}
      >
        <label className="field">
          <span className="field-label">Name</span>
          <input className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">Beschreibung</span>
          <input className="input" value={description} maxLength={280} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <Category value={category} onChange={setCategory} />
        <Button variant="primary" block type="submit" disabled={busy || name.trim().length < 3 || description.trim().length < 10}>
          Anlegen
        </Button>
      </form>
    </Sheet>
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
  const mayLayout = permit('room.update', scope).allowed;
  const [category, setCategory] = useState(room.category);
  const [position, setPosition] = useState(String(room.position ?? ''));
  const [maxLength, setMaxLength] = useState(room.policy.maxLength);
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
    ...(category !== room.category && category !== 'global' && { category }),
    ...(Number(position) > 0 && Number(position) !== room.position && { position: Number(position) }),
    ...(maxLength !== room.policy.maxLength && { maxLength }),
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
      {mayLayout && (
        <>
          {room.category !== 'global' && (
            <>
              <Category value={category} onChange={setCategory} />
              <label className="field">
                <span className="field-label">Position in der Liste</span>
                <input className="input" type="number" min={1} max={999} value={position} onChange={(e) => setPosition(e.target.value)} />
              </label>
            </>
          )}
          <label className="field">
            <span className="field-label">Höchstlänge einer Nachricht</span>
            <select className="input" value={maxLength} onChange={(e) => setMaxLength(Number(e.target.value))}>
              {[...new Set([280, 500, 1000, 1500, 2000, room.policy.maxLength])]
                .sort((x, y) => x - y)
                .map((n) => (
                  <option key={n} value={n}>
                    {n} Zeichen
                  </option>
                ))}
            </select>
          </label>
        </>
      )}
      {mayClose && (
        <label className="field">
          <span className="field-label">Zustand</span>
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value as Room['status'])}>
            <option value="active">Aktiv</option>
            <option value="closed">Geschlossen: nur noch lesbar</option>
            <option value="archived">Archiviert: nur noch lesbar, dauerhaft beendet</option>
          </select>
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
  const [days, setDays] = useState(14);
  const [code, setCode] = useState<string | null>(null);
  const [revoke, setRevoke] = useState<Invite | null>(null);
  const link = code && `${location.origin}/#/join/${code}`;
  const now = Date.now();
  return (
    <>
      <form
        className="row-wrap"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await council.createInvite(label.trim(), uses, days);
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
        <select className="input input--sm" aria-label="Gültigkeit" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          {[1, 7, 14, 30, 90].map((n) => (
            <option key={n} value={n}>
              {n === 1 ? '1 Tag' : `${n} Tage`}
            </option>
          ))}
        </select>
        <Button type="submit" variant="primary">
          Einladung erstellen
        </Button>
      </form>
      {code && link && (
        <div className="sanction" role="status">
          <h2>Einladung bereit</h2>
          <p>
            Code: <strong className="num">{code}</strong>
          </p>
          <p className="hint">Code und Link werden nur jetzt angezeigt. Gib sie nur Personen, die du kennst.</p>
          <div className="row-wrap">
            <Button
              size="sm"
              variant="primary"
              icon={<Share2 size={14} />}
              onClick={() => {
                if (navigator.share) void navigator.share({ title: 'Einladung zu ONYVIQ', url: link }).catch(() => {});
                else void navigator.clipboard?.writeText(link).then(() => toast('Link kopiert', 'positive'));
              }}
            >
              Link teilen
            </Button>
            <Button size="sm" onClick={() => void navigator.clipboard?.writeText(code).then(() => toast('Code kopiert', 'positive'))}>
              Code kopieren
            </Button>
          </div>
        </div>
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
                <Button size="sm" variant="ghost" onClick={() => setRevoke(i)}>
                  Zurückziehen
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {revoke && (
        <Sheet open onClose={() => setRevoke(null)} kind="dialog" size="sm" title="Einladung zurückziehen?" subtitle={`„${revoke.label || 'Ohne Notiz'}“ lässt sich danach nicht mehr nutzen. Schon angelegte Konten bleiben.`}>
          <div className="row-end">
            <Button variant="ghost" onClick={() => setRevoke(null)}>
              Abbrechen
            </Button>
            <Button variant="danger" onClick={() => void council.revokeInvite(revoke.id).then(() => (setRevoke(null), reload()))}>
              Zurückziehen
            </Button>
          </div>
        </Sheet>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ events */

const localInput = (t: number) => new Date(t - new Date(t).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

function Events() {
  const { data, state, reload } = useList(council.events);
  const rooms = useApp((s) => s.rooms);
  const actor = useApp((s) => s.actor);
  const [open, setOpen] = useState<{ e: PlannedEvent; approve: boolean } | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [starts, setStarts] = useState(() => localInput(Math.ceil(Date.now() / 3_600_000 + 24) * 3_600_000));
  const [hours, setHours] = useState(2);
  const [busy, setBusy] = useState(false);
  // A host plans only for the own room.
  const mine = rooms.filter((r) => r.status === 'active' && (data?.approve || (actor && permit('event.submit', { scope: { kind: 'room', id: r.id } }).allowed)));
  const [room, setRoom] = useState('');
  const roomId = room || mine[0]?.id || '';
  return (
    <>
      <p className="hint">Feste Zeiten bringen Menschen zusammen. Der Termin erscheint unter „Pulse“ und im Raum, und wer mag, lässt sich 15 Minuten vorher erinnern.</p>
      {state}
      {data && !data.events.length && <p className="hint">Noch keine Termine geplant.</p>}
      <ul className="cards">
        {data?.events.map((e) => (
          <li key={e.id} className="sanction">
            <h2>{e.title}</h2>
            {e.description && <p>{e.description}</p>}
            <p className="hint num">
              {dateTime(e.startsAt)} · {roomById(e.roomId)?.name} · Host {e.hostNick} · {e.status === 'approved' ? 'freigegeben' : 'wartet auf Freigabe'}
            </p>
            <div className="row-end">
              {(data.approve || e.own) && (
                <Button size="sm" onClick={() => setOpen({ e, approve: false })}>
                  {e.status === 'approved' ? 'Absagen' : 'Ablehnen'}
                </Button>
              )}
              {data.approve && e.status === 'submitted' && (
                <Button size="sm" variant="primary" onClick={() => setOpen({ e, approve: true })}>
                  Freigeben
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {data && mine.length > 0 && (
        <form
          className="reg-form"
          onSubmit={async (ev) => {
            ev.preventDefault();
            setBusy(true);
            const r = await council.submitEvent({ title: title.trim(), description: description.trim(), roomId, startsAt: new Date(starts).getTime(), hours });
            setBusy(false);
            if (!r) return;
            toast(r.status === 'approved' ? 'Termin veröffentlicht' : 'Termin eingereicht', 'positive');
            setTitle('');
            setDescription('');
            await reload();
          }}
        >
          <h2 className="field-label">Termin planen</h2>
          <label className="field">
            <span className="field-label">Titel</span>
            <input className="input" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} placeholder="z. B. Offene Runde am Mittwoch" />
          </label>
          <label className="field">
            <span className="field-label">Beschreibung (freiwillig)</span>
            <input className="input" value={description} maxLength={280} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Raum</span>
            <select className="input" value={roomId} onChange={(e) => setRoom(e.target.value)}>
              {mine.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Beginn</span>
            <input className="input" type="datetime-local" value={starts} onChange={(e) => setStarts(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Dauer</span>
            <select className="input" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
              {[1, 2, 3, 4, 6].map((h) => (
                <option key={h} value={h}>
                  {h === 1 ? '1 Stunde' : `${h} Stunden`}
                </option>
              ))}
            </select>
          </label>
          <Button variant="primary" type="submit" disabled={busy || title.trim().length < 3 || !starts || !roomId}>
            {data.approve ? 'Veröffentlichen' : 'Zur Freigabe einreichen'}
          </Button>
        </form>
      )}
      {open && (
        <ReasonSheet
          title={open.approve ? `„${open.e.title}“ freigeben` : `„${open.e.title}“ absagen`}
          action={open.approve ? 'Freigeben' : 'Absagen'}
          onSubmit={async (r) => {
            const ok = await council.decideEvent(open.e.id, open.approve, r);
            await reload();
            return ok;
          }}
          onClose={() => setOpen(null)}
        >
          {!open.approve && open.e.status === 'approved' && <p className="hint">Alle, die sich erinnern lassen wollten, bekommen eine Mitteilung.</p>}
        </ReasonSheet>
      )}
    </>
  );
}

/* --------------------------------------------------------------- operation */

const num = (n: number) => n.toLocaleString('de-DE');
export function duration(seconds: number): string {
  const [d, h, m] = [Math.floor(seconds / 86_400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60];
  return d ? `${d} T ${h} Std` : h ? `${h} Std ${m} min` : `${m} min`;
}
const MODULE: Record<string, string> = { mail: 'E-Mail-Versand', push: 'Push-Mitteilungen', privateImages: 'Private Bilder', signal: 'Signal', games: 'Spiele' };
const REGISTRATION: Record<string, string> = { closed: 'geschlossen', invite: 'nur mit Einladung', open: 'offen' };

type Course = ServerStatus['course'][number];
const clock = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });

function Ops() {
  const { data, state, reload } = useList(council.status);
  const slow = useApp((s) => roomById(GLOBAL_ROOM_ID, s)?.policy.slowModeSeconds ?? 0);
  useEffect(() => {
    const t = setInterval(() => !document.hidden && void reload(), 15_000);
    return () => clearInterval(t);
  }, [reload]);
  if (!data) return state;
  const peak = (k: Exclude<keyof Course, 'at'>, unit = '') => {
    const top = data.course.reduce<Course | null>((best, x) => (!best || x[k] > best[k] ? x : best), null);
    return top ? `Höchstwert 24 Std: ${num(top[k])}${unit} um ${clock.format(top.at)}` : 'Verlauf entsteht nach fünf Minuten';
  };
  const cards: [string, string, string?][] = [
    ['Aktive Konten', num(data.members)],
    ['Gerade online', num(data.online), `${num(data.connections)} Verbindungen. ${peak('connections')}`],
    ['Offene Meldungen', num(data.openCases)],
    ['Speicher des Servers', `${num(data.rssMb)} MB`, peak('rssMb', ' MB')],
    ['Reaktionszeit p99', `${num(data.loopP99Ms)} ms`, peak('loopP99Ms', ' ms')],
    ['Serverfehler', num(data.errors), `Seit dem Start. ${peak('errors')}`],
    ['Abgeworfene Verbindungen', num(data.dropped), 'Zu langsam zum Mitlesen, verbinden sich neu'],
    ['Datenbank', `${num(data.dbMb)} MB`],
    ['Laufzeit', duration(data.uptimeSeconds), `Version ${data.version}`],
  ];
  return (
    <>
      {state}
      <div className="ops-grid">
        {cards.map(([label, value, note]) => (
          <div className="ops-card" key={label}>
            <span className="ops-card__label caps">{label}</span>
            <span className="ops-card__value num">{value}</span>
            {note && <span className="hint num">{note}</span>}
          </div>
        ))}
      </div>
      <p className="hint">Gemessen auf dem Server, Stand der letzten 15 Sekunden.</p>

      <h2 className="field-label">Fehler der letzten 14 Tage</h2>
      {data.faults.length ? (
        <ul className="blocklist">
          {data.faults.map((f) => (
            <li key={f.id}>
              <span className="fault">
                <code>{f.message}</code>
                <small className="hint num">
                  {f.source === 'app' ? 'App' : 'Server'} · {f.count}-mal · zuletzt {dateTime(f.lastAt)} · {f.version}
                  {f.place && ` · ${f.place}`}
                </small>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="hint">Keine Fehler aufgezeichnet. Gezählt werden Stelle und Häufigkeit, nie Personen oder Inhalte.</p>
      )}

      <h2 className="field-label">Schalter</h2>
      <dl className="facts">
        <div>
          <dt>Registrierung</dt>
          <dd>{REGISTRATION[data.registration] ?? data.registration}</dd>
        </div>
        {Object.entries(data.modules).map(([k, on]) => (
          <div key={k}>
            <dt>{MODULE[k] ?? k}</dt>
            <dd>{on ? 'an' : 'aus'}</dd>
          </div>
        ))}
      </dl>
      <p className="hint">Diese Schalter stehen in der Konfiguration auf dem Server und lassen sich hier nicht ändern.</p>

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
