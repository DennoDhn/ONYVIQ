import { useEffect, useRef, useState } from 'react';
import { Check, EventsIcon, RoomsIcon } from '../../../design/icons';
import { Bookmark, BookmarkOn, Flag, MapPin, Plus } from '../../../design/icons/more';
import { EVENT_AUDIENCE, EVENT_CATEGORIES, type EventAudience, type EventView } from '../../../domain/events';
import { toast, useApp } from '../../../state/store';
import { ui } from '../../../state/ui';
import { navigate } from '../../../app/router';
import { Button, EmptyState, IconButton } from '../../../design/components/primitives';
import { Sheet } from '../../../design/components/Sheet';
import { companion } from '../companion';
import { ReasonSheet } from './councilParts';
import { Field, Problem, useSubmit } from './form';
import { DayMark, Head, regionName, RegionSelect, Tabs, time, useLive, when } from './mineParts';

type Show = 'next' | 'mine' | 'own';

/** Dates of the community. Who stands behind each one is always written next to it. */
export function TermineScreen({ detail }: { detail?: string }) {
  const [show, setShow] = useState<Show>('next');
  const [f, setF] = useState({ region: '', category: '', audience: '' });
  const [list, setList] = useState<EventView[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [writing, setWriting] = useState(false);
  const load = async () => {
    const l = await companion.events({ show, ...f });
    setFailed(!l);
    if (l) setList(l);
  };
  useEffect(() => {
    setList(null);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show, f]);
  useLive('events', load);
  return (
    <div className="screen screen--page">
      <div className="page">
        <Head
          title="Termine"
          aside={
            <Button variant="primary" size="sm" icon={<Plus size={16} />} onClick={() => setWriting(true)}>
              Vorschlagen
            </Button>
          }
        />
        <Tabs
          label="Termine"
          value={show}
          onChange={setShow}
          options={[
            { value: 'next', label: 'Demnächst' },
            { value: 'mine', label: 'Meine' },
            { value: 'own', label: 'Von mir' },
          ]}
        />
        {show === 'next' && (
          <div className="filters">
            <RegionSelect value={f.region} onChange={(region) => setF({ ...f, region })} />
            <select className="input" aria-label="Thema" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
              <option value="">Alle Themen</option>
              {Object.entries(EVENT_CATEGORIES).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
            <select className="input" aria-label="Anbieter" value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })}>
              <option value="">Alle Anbieter</option>
              {Object.entries(EVENT_AUDIENCE).map(([id, a]) => (
                <option key={id} value={id}>
                  {a.label}
                </option>
              ))}
            </select>
          </div>
        )}
        {failed && !list && <EmptyState title="Nicht geladen" action={<Button onClick={() => void load()}>Erneut versuchen</Button>} />}
        {!list && !failed && (
          <p className="hint" role="status">
            Wird geladen …
          </p>
        )}
        {list && !list.length && (
          <EmptyState icon={<EventsIcon size={24} />} title={show === 'next' ? 'Nichts angekündigt' : show === 'mine' ? 'Nichts vorgemerkt' : 'Noch kein eigener Termin'}>
            {show === 'next' ? 'Schlag selbst etwas vor. Das Team sieht es sich an, bevor es erscheint.' : show === 'mine' ? 'Sag zu oder merk dir einen Termin, dann steht er hier.' : 'Hier stehen deine Vorschläge und ihr Stand.'}
          </EmptyState>
        )}
        {list && (
          <ul className="entries">
            {list.map((e) => (
              <EventEntry key={e.id} e={e} focus={e.id === detail} onChange={() => void load()} />
            ))}
          </ul>
        )}
      </div>
      {writing && <EventForm onClose={() => setWriting(false)} onSent={() => (setShow('own'), void load())} />}
    </div>
  );
}

function EventEntry({ e, focus, onChange }: { e: EventView; focus: boolean; onChange: () => void }) {
  const [editing, setEditing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [open, setOpen] = useState(focus);
  const rooms = useApp((s) => s.rooms);
  const room = e.roomId ? rooms.find((r) => r.id === e.roomId) : undefined;
  const el = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (focus) el.current?.scrollIntoView({ block: 'center' });
  }, [focus]);
  const over = (e.endsAt ?? e.startsAt) < Date.now();
  const cancelled = e.status === 'cancelled';
  const answer = async (state: 'going' | 'saved') => {
    const next = e.mine === state ? null : state;
    if (!(await companion.answerEvent(e.id, next))) return;
    if (next) toast(next === 'going' ? 'Zugesagt. Wir erinnern dich vorher.' : 'Gemerkt');
    onChange();
  };
  const long = e.description.length > 220;
  return (
    <li ref={el} className={`entry ${focus ? 'is-focus' : ''}`}>
      <span className="entry__icon">
        <DayMark at={e.startsAt} />
      </span>
      <div>
        <h2>{e.title}</h2>
        <span className="entry__meta">
          <time dateTime={new Date(e.startsAt).toISOString()}>
            {when(e.startsAt)}
            {e.endsAt ? ` bis ${e.endsAt - e.startsAt < 86_400_000 ? time(e.endsAt) : when(e.endsAt)}` : ''}
          </time>
          {e.going > 0 && <span className="num">{e.going === 1 ? '1 Zusage' : `${e.going} Zusagen`}</span>}
        </span>
      </div>
      {cancelled && (
        <p>
          <span className="mark mark--off">Abgesagt</span> {e.note}
        </p>
      )}
      {!cancelled && e.changedAt && e.note && (
        <p>
          <strong>Geändert:</strong> {e.note}
        </p>
      )}
      {e.description && (
        <p>
          {long && !open ? `${e.description.slice(0, 200).trimEnd()} … ` : e.description}
          {long && !open && (
            <button className="text-link" onClick={() => setOpen(true)}>
              Mehr
            </button>
          )}
        </p>
      )}
      <span className="entry__meta">
        <span className={`mark ${e.audience === 'commercial' ? 'mark--ad' : ''}`}>{e.audience === 'commercial' ? 'Kommerzieller Anbieter' : EVENT_AUDIENCE[e.audience].label}</span>
        <span>{EVENT_CATEGORIES[e.category] ?? ''}</span>
        {(e.place || e.region) && (
          <span>
            <MapPin size={13} aria-hidden="true" /> {[e.place, regionName(e.region)].filter(Boolean).join(', ')}
          </span>
        )}
        {room && (
          <button className="text-link" onClick={() => navigate(`/rooms/${room.id}`)}>
            <RoomsIcon size={13} aria-hidden="true" /> {room.name}
          </button>
        )}
        <span>{e.audience === 'commercial' ? e.provider : `Von ${e.hostNick}`}</span>
        {e.link && (
          <a href={e.link} onClick={(x) => (x.preventDefault(), ui.openLink(e.link))}>
            Weitere Angaben
          </a>
        )}
      </span>
      {e.own && e.status === 'submitted' && <p className="hint">Das Team sieht sich den Vorschlag an. Du bekommst eine Mitteilung.</p>}
      {!cancelled && !over && e.status === 'approved' && (
        <span className="entry__acts">
          <Button size="sm" aria-pressed={e.mine === 'going'} icon={e.mine === 'going' ? <Check size={14} /> : undefined} onClick={() => void answer('going')}>
            {e.mine === 'going' ? 'Dabei' : 'Zusagen'}
          </Button>
          <Button size="sm" variant="ghost" aria-pressed={e.mine === 'saved'} icon={e.mine === 'saved' ? <BookmarkOn size={14} /> : <Bookmark size={14} />} onClick={() => void answer('saved')}>
            {e.mine === 'saved' ? 'Gemerkt' : 'Merken'}
          </Button>
          {!e.own && <IconButton size="sm" label="Termin melden" icon={<Flag size={16} />} onClick={() => ui.openReport({ object: { type: 'event', id: e.id, name: e.title } })} />}
        </span>
      )}
      {e.own && !cancelled && !over && (
        <span className="entry__acts">
          <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
            Ändern
          </Button>
          <Button size="sm" variant="ghost" className="btn--danger-text" onClick={() => setCancelling(true)}>
            {e.status === 'submitted' ? 'Zurückziehen' : 'Absagen'}
          </Button>
        </span>
      )}
      {editing && <ChangeForm e={e} onClose={() => setEditing(false)} onSent={onChange} />}
      {cancelling && (
        <ReasonSheet title={`„${e.title}“ absagen`} action="Absagen" danger onClose={() => setCancelling(false)} onSubmit={async (reason) => (await companion.cancelEvent(e.id, reason)) && (onChange(), true)}>
          <p className="hint">Alle, die zugesagt oder sich den Termin gemerkt haben, bekommen den Grund mitgeteilt.</p>
        </ReasonSheet>
      )}
    </li>
  );
}

/** For fields of type datetime-local, in the time of this device. */
const local = (t: number) => new Date(t - new Date(t).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

export function EventForm({ onClose, onSent }: { onClose: () => void; onSent: () => void }) {
  const rooms = useApp((s) => s.rooms).filter((r) => r.status === 'active' && !r.gate && (r.joined || r.category === 'global'));
  const [f, setF] = useState({ title: '', description: '', audience: 'community' as EventAudience, category: 'treffen', roomId: '', region: '', place: '', link: '', provider: '', start: '', hours: 2 });
  const { busy, failure, run } = useSubmit();
  const text = (k: 'title' | 'place' | 'link' | 'provider') => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }), error: failure?.fields[k] });
  const inRoom = f.audience === 'room';
  return (
    <Sheet open onClose={onClose} title="Termin vorschlagen" subtitle="Das Team sieht sich jeden Vorschlag an, bevor er erscheint.">
      <form
        className="reg-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const { start, roomId, region, ...rest } = f;
          if (!(await run(() => companion.createEvent({ ...rest, link: rest.link.trim(), startsAt: new Date(start).getTime(), roomId: roomId || undefined, region: region || undefined })))) return;
          toast('Dein Vorschlag ist beim Team', 'positive');
          onSent();
          onClose();
        }}
      >
        <label className="field">
          <span className="field-label">Art</span>
          <select className="input" value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value as EventAudience })}>
            {Object.entries(EVENT_AUDIENCE).map(([id, a]) => (
              <option key={id} value={id}>
                {a.label}
              </option>
            ))}
          </select>
          <span className="hint">{EVENT_AUDIENCE[f.audience].text}</span>
        </label>
        <Field label="Titel" maxLength={60} {...text('title')} />
        <div className="two">
          <Field label="Beginn" type="datetime-local" min={local(Date.now())} value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} error={failure?.fields.startsAt} />
          <Field label="Dauer in Stunden" type="number" min={1} max={72} value={f.hours} onChange={(e) => setF({ ...f, hours: Number(e.target.value) })} error={failure?.fields.hours} />
        </div>
        <label className="field">
          <span className="field-label">Raum{inRoom ? '' : ' (freiwillig)'}</span>
          <select className="input" value={f.roomId} onChange={(e) => setF({ ...f, roomId: e.target.value })}>
            <option value="">{inRoom ? 'Bitte wählen' : 'Kein Raum'}</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        {!inRoom && <Field label="Ort" placeholder="Öffentlicher Treffpunkt oder „Online“" maxLength={120} {...text('place')} hint={f.audience === 'community' ? 'Trefft euch beim ersten Mal an einem belebten Ort. Bitte keine Privatadresse.' : undefined} />}
        <div className="two">
          <label className="field">
            <span className="field-label">Thema</span>
            <select className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
              {Object.entries(EVENT_CATEGORIES).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Region</span>
            <RegionSelect id="ev-region" any="Überall" value={f.region} onChange={(region) => setF({ ...f, region })} />
          </label>
        </div>
        <label className="field">
          <span className="field-label">Beschreibung</span>
          <textarea className="input input--area" maxLength={2000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        </label>
        {f.audience === 'commercial' && <Field label="Anbieter" placeholder="Name und Ort" maxLength={120} {...text('provider')} hint="Wird beim Termin genannt." />}
        {(f.audience === 'commercial' || f.audience === 'public') && <Field label="Seite mit weiteren Angaben (freiwillig)" type="url" placeholder="https://" maxLength={300} {...text('link')} />}
        <Problem failure={failure} />
        <Button variant="primary" block type="submit" disabled={busy || f.title.trim().length < 3 || !f.start || (inRoom ? !f.roomId : f.place.trim().length < 2)}>
          Vorschlagen
        </Button>
      </form>
    </Sheet>
  );
}

function ChangeForm({ e, onClose, onSent }: { e: EventView; onClose: () => void; onSent: () => void }) {
  const was = { start: local(e.startsAt), place: e.place, description: e.description };
  const [f, setF] = useState({ ...was, note: '' });
  const { busy, failure, run } = useSubmit();
  return (
    <Sheet open onClose={onClose} title="Termin ändern" subtitle={e.title} size="sm">
      <form
        className="reg-form"
        onSubmit={async (x) => {
          x.preventDefault();
          const p = { startsAt: f.start !== was.start ? new Date(f.start).getTime() : undefined, place: f.place !== was.place ? f.place : undefined, description: f.description !== was.description ? f.description : undefined, note: f.note.trim() };
          if (!(await run(() => companion.changeEvent(e.id, p)))) return;
          toast('Geändert. Alle mit Zusage wissen Bescheid.');
          onSent();
          onClose();
        }}
      >
        <Field label="Beginn" type="datetime-local" value={f.start} onChange={(x) => setF({ ...f, start: x.target.value })} error={failure?.fields.startsAt} />
        <Field label="Ort" maxLength={120} value={f.place} onChange={(x) => setF({ ...f, place: x.target.value })} />
        <label className="field">
          <span className="field-label">Beschreibung</span>
          <textarea className="input input--area" maxLength={2000} value={f.description} onChange={(x) => setF({ ...f, description: x.target.value })} />
        </label>
        <Field label="Was ändert sich?" maxLength={300} value={f.note} onChange={(x) => setF({ ...f, note: x.target.value })} error={failure?.fields.note} hint="Dieser Satz steht in der Mitteilung an alle mit Zusage." />
        <Problem failure={failure} />
        <Button variant="primary" block type="submit" disabled={busy || f.note.trim().length < 5}>
          Speichern
        </Button>
      </form>
    </Sheet>
  );
}
