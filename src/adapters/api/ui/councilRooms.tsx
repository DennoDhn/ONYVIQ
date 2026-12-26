import { Glyph, GLYPHS } from '../../../design/icons/glyphs';
import './mine.css';
import { useState } from 'react';
import { Plus } from '../../../design/icons/more';
import type { Requirement, Room, RoomKind } from '../../../domain/types';
import { kindOf, matches, ROOM_KIND, roomScope } from '../../../domain/rooms';
import { REQUIREMENT_LABEL } from '../../../domain/trust';
import { GLOBAL_ROOM_ID, permit, toast } from '../../../state/core';
import { Button, Segmented } from '../../../design/components/primitives';
import { Sheet } from '../../../design/components/Sheet';
import { updateRoom } from '../later';
import { council, type AdminRoom, type Proposal, type Structure, type TemplateInput } from '../council';
import { Nick, ReasonSheet, useList } from './councilParts';
import { dateTime } from './form';

type Tab = 'rooms' | 'proposals' | 'topics' | 'templates';
type Topic = Structure['topics'][number];
type Template = Structure['templates'][number];
const KINDS = Object.keys(ROOM_KIND) as RoomKind[];
const STATUS: Record<string, string> = { active: '', closed: 'geschlossen', archived: 'archiviert' };

/** Rooms, theme worlds and templates. Nothing of this is fixed in the code. */
export function RoomsDesk() {
  const structure = useList(council.structure);
  const proposals = useList(council.proposals);
  const [tab, setTab] = useState<Tab>('rooms');
  const n = proposals.data?.length;
  const reload = async () => void (await Promise.all([structure.reload(), proposals.reload()]));
  if (!structure.data) return structure.state;
  const s = structure.data;
  return (
    <>
      <div className="toolbar">
        <Segmented<Tab>
          size="sm"
          label="Raumstruktur"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'rooms', label: 'Räume' },
            { value: 'proposals', label: `Anträge${n ? ` (${n})` : ''}` },
            { value: 'topics', label: 'Themen' },
            { value: 'templates', label: 'Vorlagen' },
          ]}
        />
      </div>
      {structure.state}
      {tab === 'rooms' && <Rooms s={s} reload={reload} />}
      {tab === 'proposals' && (proposals.state ?? <Proposals s={s} list={proposals.data!} reload={reload} />)}
      {tab === 'topics' && <Topics s={s} reload={reload} />}
      {tab === 'templates' && <Templates s={s} reload={reload} />}
    </>
  );
}

/* ------------------------------------------------------------------- rooms */

function Rooms({ s, reload }: { s: Structure; reload: () => Promise<void> }) {
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<AdminRoom | null>(null);
  const [create, setCreate] = useState(false);
  const topic = (id?: string) => s.topics.find((t) => t.id === id)?.name;
  return (
    <>
      <div className="toolbar">
        <input className="input input--sm" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Raum suchen" aria-label="Räume durchsuchen" />
        <Button size="sm" icon={<Plus size={16} />} onClick={() => setCreate(true)}>
          Raum anlegen
        </Button>
      </div>
      <ul className="blocklist">
        {s.rooms
          .filter((r) => matches(q, r.name, topic(r.topicId)))
          .map((r) => (
            <li key={r.id}>
              <span>
                <strong>{r.name}</strong>
                <br />
                <small className="hint num">
                  {[r.category === 'global' ? 'Hauptraum' : ROOM_KIND[kindOf(r)].label, topic(r.topicId), STATUS[r.status], r.category !== 'global' && `${r.members} ${r.members === 1 ? 'Mitglied' : 'Mitglieder'}`, r.lastAt ? `zuletzt ${dateTime(r.lastAt)}` : 'noch leer', r.waiting > 0 && `${r.waiting} Anfragen`].filter(Boolean).join(' · ')}
                </small>
              </span>
              <Button size="sm" variant="ghost" aria-label={`${r.name} verwalten`} onClick={() => setEdit(r)}>
                Verwalten
              </Button>
            </li>
          ))}
      </ul>
      {edit && <RoomAdmin room={edit} structure={s} onClose={() => (setEdit(null), void reload())} />}
      {create && <CreateRoom s={s} onClose={() => (setCreate(false), void reload())} />}
    </>
  );
}

const TopicSelect = ({ s, value, onChange, area }: { s: Structure; value: string; onChange: (id: string) => void; area?: string }) => (
  <label className="field">
    <span className="field-label">Thema</span>
    <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
      {!value && <option value="">Bitte wählen</option>}
      {s.topics
        .filter((t) => !t.parentId && (area === undefined || (t.areaId ?? '') === area))
        .map((w) => (
          <optgroup key={w.id} label={w.name}>
            <option value={w.id}>{w.name} (allgemein)</option>
            {s.topics
              .filter((t) => t.parentId === w.id)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
          </optgroup>
        ))}
    </select>
  </label>
);

const TemplateSelect = ({ s, value, onChange }: { s: Structure; value: string; onChange: (id: string) => void }) => (
  <label className="field">
    <span className="field-label">Vorlage</span>
    <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Vom Thema vorgegeben</option>
      {s.templates.map((t) => (
        <option key={t.id} value={t.id}>
          {t.name}
        </option>
      ))}
    </select>
    <span className="hint">{s.templates.find((t) => t.id === value)?.description}</span>
  </label>
);

const Kind = ({ value, onChange }: { value: RoomKind; onChange: (k: RoomKind) => void }) => (
  <label className="field">
    <span className="field-label">Zugang</span>
    <select className="input" value={value} onChange={(e) => onChange(e.target.value as RoomKind)}>
      {KINDS.map((k) => (
        <option key={k} value={k}>
          {ROOM_KIND[k].label}
        </option>
      ))}
    </select>
    <span className="hint">{ROOM_KIND[value].hint}</span>
  </label>
);

const Requires = ({ value, onChange }: { value: Requirement[]; onChange: (r: Requirement[]) => void }) => (
  <fieldset className="radio-list">
    <legend className="field-label">Verlangte Nachweise</legend>
    {(Object.keys(REQUIREMENT_LABEL) as Requirement[]).map((r) => (
      <label key={r} className="check">
        <input type="checkbox" checked={value.includes(r)} onChange={(e) => onChange(e.target.checked ? [...value, r] : value.filter((x) => x !== r))} />
        <span>{REQUIREMENT_LABEL[r]}</span>
      </label>
    ))}
  </fieldset>
);

/** `datetime-local` works in the local time zone of the browser, without an offset. */
const toLocal = (t?: number) => (t ? new Date(t - new Date(t).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '');
const Moment = ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) => (
  <label className="field">
    <span className="field-label">{label}</span>
    <input className="input" type="datetime-local" value={value} onChange={(e) => onChange(e.target.value)} />
  </label>
);
const instant = (v: string) => (v ? new Date(v).getTime() : undefined);

function CreateRoom({ s, onClose }: { s: Structure; onClose: () => void }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [topicId, setTopic] = useState('');
  const [templateId, setTemplate] = useState('');
  const [opens, setOpens] = useState('');
  const [closes, setCloses] = useState('');
  const [busy, setBusy] = useState(false);
  const event = s.templates.find((t) => t.id === templateId)?.kind === 'event';
  return (
    <Sheet open onClose={onClose} kind="dialog" size="sm" title="Raum anlegen" subtitle="Regeln, Zugang und Grenzen kommen aus der Vorlage und lassen sich danach ändern." initialFocus="input">
      <form
        className="reg-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const done = await council.createRoom({ name: name.trim(), description: description.trim(), topicId: topicId || undefined, templateId: templateId || undefined, ...(event ? { opensAt: instant(opens), closesAt: instant(closes) } : {}) });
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
        <TopicSelect s={s} value={topicId} onChange={setTopic} />
        <TemplateSelect s={s} value={templateId} onChange={setTemplate} />
        {event && (
          <>
            <Moment label="Öffnet (freiwillig)" value={opens} onChange={setOpens} />
            <Moment label="Schließt" value={closes} onChange={setCloses} />
          </>
        )}
        <Button variant="primary" block type="submit" disabled={busy || name.trim().length < 3 || description.trim().length < 10 || !topicId || (event && !closes)}>
          Anlegen
        </Button>
      </form>
    </Sheet>
  );
}

/** For those in charge of a room and for the team. The server checks every single field again. */
export function RoomAdmin({ room, structure, onClose }: { room: Room; structure?: Structure; onClose: () => void }) {
  const [name, setName] = useState(room.name);
  const [description, setDescription] = useState(room.description);
  const [rules, setRules] = useState(room.rules.join('\n'));
  const [announcement, setAnnouncement] = useState(room.announcement ?? '');
  const [slow, setSlow] = useState(room.policy.slowModeSeconds);
  // Settings are no content: the administration may set up rooms it cannot read.
  const scope = { scope: { ...roomScope(room), sealed: undefined } };
  const mayAll = permit('room.update', scope).allowed;
  const own = { scope: roomScope(room), ownerId: room.hostId };
  const mayText = mayAll || permit('room.update.own', own).allowed;
  const mayClose = room.id !== GLOBAL_ROOM_ID && permit('room.close', scope).allowed;
  const [status, setStatus] = useState(room.status);
  const layout = mayAll && room.category !== 'global';
  const [position, setPosition] = useState(String(room.position ?? ''));
  const [maxLength, setMaxLength] = useState(room.policy.maxLength);
  const [kind, setKind] = useState(kindOf(room));
  const [requires, setRequires] = useState(room.requires ?? []);
  const [consent, setConsent] = useState(!!room.consent);
  const [topicId, setTopic] = useState(room.topicId ?? '');
  const [opens, setOpens] = useState(toLocal(room.opensAt));
  const [closes, setCloses] = useState(toLocal(room.closesAt));
  const wasPermanent = !!(room as Partial<AdminRoom>).permanent;
  const [permanent, setPermanent] = useState(wasPermanent);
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
    ...(Number(position) > 0 && Number(position) !== room.position && { position: Number(position) }),
    ...(maxLength !== room.policy.maxLength && { maxLength }),
    ...(kind !== kindOf(room) && { kind }),
    ...(requires.join() !== (room.requires ?? []).join() && { requires }),
    ...(consent !== !!room.consent && { consent }),
    ...(topicId && topicId !== room.topicId && { topicId }),
    ...(opens !== toLocal(room.opensAt) && { opensAt: instant(opens) ?? null }),
    ...(closes !== toLocal(room.closesAt) && { closesAt: instant(closes) ?? null }),
    ...(permanent !== wasPermanent && { permanent }),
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
            <input className="input" value={name} maxLength={40} disabled={room.category === 'global'} onChange={(e) => setName(e.target.value)} />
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
      {(permit('room.slowmode', scope).allowed || mayText) && (
        <label className="field">
          <span className="field-label">Slow Mode</span>
          <select className="input" value={slow} onChange={(e) => setSlow(Number(e.target.value))}>
            {[...new Set([0, 5, 15, 30, 60, 300, slow])].map((x) => (
              <option key={x} value={x}>
                {x ? `${x} Sekunden` : 'Aus'}
              </option>
            ))}
          </select>
        </label>
      )}
      {layout && (
        <>
          {structure && <TopicSelect s={structure} value={topicId} onChange={setTopic} area={room.areaId ?? ''} />}
          <Kind value={kind} onChange={setKind} />
          <Requires value={requires} onChange={setRequires} />
          <label className="check">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>Raumregeln müssen vor dem Beitritt akzeptiert werden</span>
          </label>
          {(kind === 'event' || room.closesAt) && (
            <>
              <Moment label="Öffnet (freiwillig)" value={opens} onChange={setOpens} />
              <Moment label="Schließt" value={closes} onChange={setCloses} />
            </>
          )}
          {structure && (
            <label className="check">
              <input type="checkbox" checked={permanent} onChange={(e) => setPermanent(e.target.checked)} />
              <span>Dauerhaft: nicht ins Archiv, wenn es länger still ist</span>
            </label>
          )}
          <label className="field">
            <span className="field-label">Position in der Liste</span>
            <input className="input" type="number" min={1} max={999} value={position} onChange={(e) => setPosition(e.target.value)} />
          </label>
        </>
      )}
      {mayAll && (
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
      )}
      {mayClose && (
        <label className="field">
          <span className="field-label">Zustand</span>
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value as Room['status'])}>
            <option value="active">Aktiv</option>
            <option value="closed">Geschlossen: nur noch lesbar</option>
            <option value="archived">Archiviert: nur noch lesbar, nicht mehr in der Liste</option>
          </select>
        </label>
      )}
    </ReasonSheet>
  );
}

/* --------------------------------------------------------------- proposals */

function Proposals({ s, list, reload }: { s: Structure; list: Proposal[]; reload: () => Promise<void> }) {
  const [open, setOpen] = useState<{ p: Proposal; approve: boolean } | null>(null);
  const [topicId, setTopic] = useState('');
  const [templateId, setTemplate] = useState('');
  if (!list.length) return <p className="hint">Keine offenen Anträge.</p>;
  return (
    <>
      <ul className="cards">
        {list.map((p) => (
          <li key={p.id} className="sanction">
            <h3>{p.name}</h3>
            <p>{p.description}</p>
            <p className="hint">
              <Nick id={p.userId} /> · {dateTime(p.at)} · {p.topic ?? 'ohne Thema'} · {ROOM_KIND[p.kind].label}
            </p>
            {p.own ? (
              <p className="hint">Dein eigener Antrag. Darüber entscheidet eine andere Person.</p>
            ) : (
              <div className="row-end">
                <Button size="sm" onClick={() => setOpen({ p, approve: false })}>
                  Ablehnen
                </Button>
                <Button size="sm" variant="primary" onClick={() => (setTopic(p.topicId ?? ''), setTemplate(''), setOpen({ p, approve: true }))}>
                  Raum eröffnen
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {open && (
        <ReasonSheet
          title={open.approve ? `„${open.p.name}“ eröffnen` : `„${open.p.name}“ ablehnen`}
          action={open.approve ? 'Eröffnen' : 'Ablehnen'}
          onSubmit={async (r) => {
            const ok = await council.decideProposal(open.p.id, open.approve, open.approve ? { topicId: topicId || undefined, templateId: templateId || undefined } : {}, r);
            await reload();
            return ok;
          }}
          onClose={() => setOpen(null)}
        >
          {open.approve && (
            <>
              <TopicSelect s={s} value={topicId} onChange={setTopic} />
              <TemplateSelect s={s} value={templateId} onChange={setTemplate} />
            </>
          )}
        </ReasonSheet>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ topics */

function Topics({ s, reload }: { s: Structure; reload: () => Promise<void> }) {
  const [edit, setEdit] = useState<Partial<Topic> | null>(null);
  const may = permit('structure.manage').allowed;
  const rooms = (id: string) => s.rooms.filter((r) => r.topicId === id && r.status === 'active').length;
  return (
    <>
      <div className="toolbar">
        <p className="hint">Ein Thema bekommt erst dann einen Raum, wenn sich genug Menschen dafür interessieren.</p>
        {may && (
          <Button size="sm" icon={<Plus size={16} />} onClick={() => setEdit({})}>
            Themenwelt
          </Button>
        )}
      </div>
      <div className="cards">
      {s.topics
        .filter((t) => !t.parentId)
        .map((w) => (
          <section key={w.id} className="sanction">
            <h2>
              <span className="glyph-inline"><Glyph char={w.glyph ?? ''} size={18} /></span> {w.name}
              {w.status === 'hidden' && ' · ausgeblendet'}
            </h2>
            <ul className="blocklist">
              {[w, ...s.topics.filter((t) => t.parentId === w.id)].map((t) => (
                <li key={t.id}>
                  <span>
                    {t.id === w.id ? 'Allgemein' : t.name}{' '}
                    <small className="hint num">
                      · {rooms(t.id) === 1 ? '1 Raum' : `${rooms(t.id)} Räume`} · {t.demand} {t.demand === 1 ? 'folgt' : 'folgen'}
                      {t.status === 'hidden' && ' · ausgeblendet'}
                    </small>
                  </span>
                  {may && (
                    <Button size="sm" variant="ghost" aria-label={`${t.name} bearbeiten`} onClick={() => setEdit(t)}>
                      Bearbeiten
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            {may && (
              <Button size="sm" variant="ghost" icon={<Plus size={16} />} onClick={() => setEdit({ parentId: w.id })}>
                Thema in „{w.name}“
              </Button>
            )}
          </section>
        ))}
      </div>
      {edit && <TopicEditor s={s} t={edit} onClose={() => setEdit(null)} onDone={reload} />}
    </>
  );
}

function TopicEditor({ s, t, onClose, onDone }: { s: Structure; t: Partial<Topic>; onClose: () => void; onDone: () => Promise<void> }) {
  const [name, setName] = useState(t.name ?? '');
  const [description, setDescription] = useState(t.description ?? '');
  const [glyph, setGlyph] = useState(t.glyph ?? '');
  const [position, setPosition] = useState(t.position ?? 100);
  const [hidden, setHidden] = useState(t.status === 'hidden');
  const [sensitive, setSensitive] = useState(!!t.sensitive);
  const [templateId, setTemplate] = useState(t.templateId ?? s.topics.find((x) => x.id === t.parentId)?.templateId ?? 'offen');
  const [busy, setBusy] = useState(false);
  const run = async (p: Promise<boolean>) => {
    setBusy(true);
    const ok = await p;
    setBusy(false);
    if (!ok) return;
    await onDone();
    onClose();
  };
  return (
    <Sheet open onClose={onClose} kind="dialog" size="sm" title={t.id ? `„${t.name}“ bearbeiten` : t.parentId ? 'Thema anlegen' : 'Themenwelt anlegen'} initialFocus="input">
      <form
        className="reg-form"
        onSubmit={(e) => {
          e.preventDefault();
          void run(council.saveTopic(t.id, { name: name.trim(), description: description.trim(), ...(glyph.trim() ? { glyph: glyph.trim() } : {}), position, status: hidden ? 'hidden' : 'active', sensitive, templateId, ...(t.id || !t.parentId ? {} : { parentId: t.parentId }) }));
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
        <span className="field-label">Zeichen{t.parentId ? ' (ohne Auswahl wie die Themenwelt)' : ''}</span>
        <div className="glyphs" role="group" aria-label="Zeichen">
          {GLYPHS.map((g) => (
            <button key={g.char} type="button" aria-pressed={glyph === g.char} aria-label={g.name} title={g.name} onClick={() => setGlyph(glyph === g.char && t.parentId ? '' : g.char)}>
              <Glyph char={g.char} size={24} />
            </button>
          ))}
        </div>
        <label className="field">
          <span className="field-label">Position</span>
          <input className="input" type="number" min={1} max={999} value={position} onChange={(e) => setPosition(Number(e.target.value))} />
        </label>
        <label className="field">
          <span className="field-label">Vorlage für neue Räume</span>
          <select className="input" value={templateId} onChange={(e) => setTemplate(e.target.value)}>
            {s.templates.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={sensitive} onChange={(e) => setSensitive(e.target.checked)} />
          <span>Persönliches Thema: Folgen sagt etwas über Gesundheit, Ansichten oder Lebenslage</span>
        </label>
        <label className="check">
          <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />
          <span>Ausblenden. Räume bleiben über Suche und Liste erreichbar.</span>
        </label>
        <Button variant="primary" block type="submit" disabled={busy || name.trim().length < 3}>
          Speichern
        </Button>
        {t.id && (
          <Button variant="ghost" block disabled={busy} onClick={() => void run(council.deleteTopic(t.id!))}>
            Löschen (nur ohne Räume und Unterthemen)
          </Button>
        )}
      </form>
    </Sheet>
  );
}

/* --------------------------------------------------------------- templates */

const EMPTY: TemplateInput = { name: '', description: '', kind: 'open', rules: [], consent: false, requires: [], slowModeSeconds: 0, maxLength: 500 };

function Templates({ s, reload }: { s: Structure; reload: () => Promise<void> }) {
  const [edit, setEdit] = useState<Partial<Template> | null>(null);
  const may = permit('structure.manage').allowed;
  return (
    <>
      <div className="toolbar">
        <p className="hint">Vorlagen gelten für neue Räume. Bestehende ändern sich nicht mit.</p>
        {may && (
          <Button size="sm" icon={<Plus size={16} />} onClick={() => setEdit({})}>
            Vorlage
          </Button>
        )}
      </div>
      <ul className="blocklist">
        {s.templates.map((t) => (
          <li key={t.id}>
            <span>
              <strong>{t.name}</strong> <small className="hint">· {ROOM_KIND[t.kind].label}</small>
              <br />
              <small className="hint">{t.description}</small>
            </span>
            {may && (
              <Button size="sm" variant="ghost" aria-label={`Vorlage ${t.name} bearbeiten`} onClick={() => setEdit(t)}>
                Bearbeiten
              </Button>
            )}
          </li>
        ))}
      </ul>
      {edit && <TemplateEditor t={edit} onClose={() => setEdit(null)} onDone={reload} />}
    </>
  );
}

function TemplateEditor({ t, onClose, onDone }: { t: Partial<Template>; onClose: () => void; onDone: () => Promise<void> }) {
  const [v, setV] = useState<TemplateInput>({ ...EMPTY, ...Object.fromEntries(Object.entries(t).filter(([k]) => k !== 'id')) });
  const [rules, setRules] = useState((t.rules ?? []).join('\n'));
  const [busy, setBusy] = useState(false);
  const put = (p: Partial<TemplateInput>) => setV({ ...v, ...p });
  const run = async (p: Promise<boolean>) => {
    setBusy(true);
    const ok = await p;
    setBusy(false);
    if (!ok) return;
    await onDone();
    onClose();
  };
  return (
    <Sheet open onClose={onClose} kind="dialog" size="sm" title={t.id ? `Vorlage „${t.name}“` : 'Vorlage anlegen'} initialFocus="input">
      <form
        className="reg-form"
        onSubmit={(e) => {
          e.preventDefault();
          const list = rules.split('\n').map((r) => r.trim()).filter(Boolean);
          void run(council.saveTemplate(t.id, { ...v, name: v.name.trim(), description: v.description.trim(), rules: list }));
        }}
      >
        <label className="field">
          <span className="field-label">Name</span>
          <input className="input" value={v.name} maxLength={40} onChange={(e) => put({ name: e.target.value })} />
        </label>
        <label className="field">
          <span className="field-label">Beschreibung</span>
          <input className="input" value={v.description} maxLength={280} onChange={(e) => put({ description: e.target.value })} />
        </label>
        <Kind value={v.kind} onChange={(kind) => put({ kind })} />
        <Requires value={v.requires} onChange={(requires) => put({ requires })} />
        <label className="field">
          <span className="field-label">Regeln (eine je Zeile, höchstens 8)</span>
          <textarea className="input input--area" value={rules} onChange={(e) => setRules(e.target.value)} />
        </label>
        <label className="check">
          <input type="checkbox" checked={v.consent} onChange={(e) => put({ consent: e.target.checked })} />
          <span>Regeln müssen vor dem Beitritt akzeptiert werden</span>
        </label>
        <label className="field">
          <span className="field-label">Slow Mode (Sekunden)</span>
          <input className="input" type="number" min={0} max={3600} value={v.slowModeSeconds} onChange={(e) => put({ slowModeSeconds: Number(e.target.value) })} />
        </label>
        <label className="field">
          <span className="field-label">Höchstlänge einer Nachricht</span>
          <input className="input" type="number" min={50} max={2000} value={v.maxLength} onChange={(e) => put({ maxLength: Number(e.target.value) })} />
        </label>
        <Button variant="primary" block type="submit" disabled={busy || v.name.trim().length < 3}>
          Speichern
        </Button>
        {t.id && (
          <Button variant="ghost" block disabled={busy} onClick={() => void run(council.deleteTemplate(t.id!))}>
            Löschen
          </Button>
        )}
      </form>
    </Sheet>
  );
}
