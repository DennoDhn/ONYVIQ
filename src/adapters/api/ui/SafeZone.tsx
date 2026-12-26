import { useEffect, useState } from 'react';
import { ChevronLeft, SafeZoneIcon } from '../../../design/icons';
import { EyeOff } from '../../../design/icons/more';
import type { AreaView, HelpOffer } from '../../../domain/areas';
import { REQUIREMENT_LABEL } from '../../../domain/trust';
import { useApp } from '../../../state/core';
import { useCommunities } from '../../../state/communities';
import { navigate } from '../../../app/router';
import { Button, IconButton, Section, Toggle } from '../../../design/components/primitives';
import { Sheet } from '../../../design/components/Sheet';
import { TopicRooms } from '../../../modules/lounges/WorldView';
import { quickLeave } from '../../../modules/lounges/RoomView';
import '../../../modules/lounges/rooms.css';
import { attempt } from '../actions';
import { api } from '../client';
import { loadCommunities } from '../communities';
import { refresh } from '../live';
import { useAccount } from '../state';

const AREA = 'safe-zone';
const dateFmt = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium' });

/** The protected area. Shown only while the operator has opened it. */
export function SafeZoneScreen() {
  const area = useAccount((s) => s.areas.find((a) => a.id === AREA));
  const [help, setHelp] = useState<HelpOffer[]>([]);
  // The topics of the area are only told to members, so they are read again when the person gets in.
  useEffect(() => void loadCommunities(), [area?.state]);
  useEffect(() => {
    void attempt(() => api<HelpOffer[]>('GET', '/help')).then((h) => h && setHelp(h));
  }, []);
  if (!area) return null;
  return (
    <div className="screen screen--page">
      <div className="page">
        <header className="page-head page-head--sub">
          <IconButton label="Zurück zu den Räumen" icon={<ChevronLeft size={22} />} onClick={() => navigate('/rooms')} />
          <h1 className="page-head__title display">{area.name}</h1>
          <Button size="sm" icon={<EyeOff size={16} />} onClick={quickLeave}>
            Schnell verlassen
          </Button>
        </header>
        <p className="hint">{area.description}</p>
        {area.state === 'member' ? <Inside area={area} /> : <Admission area={area} />}
        <Section title="Hilfe in Notlagen" id="sec-help">
          <p className="hint">ONYVIQ ist keine Beratungsstelle und wird nicht rund um die Uhr gelesen. Diese Stellen helfen dir direkt:</p>
          <ul className="help-list">
            {help.map((h) => (
              <li key={h.id}>
                <span>
                  <strong>{h.name}</strong>
                  <small className="hint">{h.text}</small>
                </span>
                {h.phone && <a href={`tel:${h.phone.replace(/\s/g, '')}`}>{h.phone}</a>}
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </div>
  );
}

const Limits = () => (
  <ul className="rules-list">
    <li>Außerhalb des Bereichs sehen Mitglieder weder Beiträge noch wer dazugehört.</li>
    <li>Wer im Bereich ist, kann mitlesen und sich etwas merken. Vollständige Anonymität gibt es nicht.</li>
    <li>Nach einer Meldung können die zuständigen Moderatorinnen den Beitrag deinem Konto zuordnen.</li>
    <li>Teile keine Adressen, Klarnamen oder Einzelheiten, an denen dich jemand erkennt.</li>
  </ul>
);

function Admission({ area }: { area: AreaView }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Section title="Aufnahme" id="sec-admission">
        <p className="prose">{area.admission}</p>
        {area.requires.length > 0 && <p className="hint">Voraussetzungen: {area.requires.map((r) => REQUIREMENT_LABEL[r] + (area.missing.includes(r) ? ' (fehlt dir noch)' : '')).join(', ')}.</p>}
        {area.state === 'pending' ? (
          <p className="banner banner--accent" role="status">
            Dein Antrag wird geprüft. Du bekommst eine neutrale Mitteilung.
          </p>
        ) : area.state === 'excluded' || area.state === 'rejected' ? (
          <>
            <p className="banner">{area.state === 'excluded' ? 'Du bist von diesem Bereich ausgeschlossen.' : 'Dein letzter Antrag wurde abgelehnt. Ein neuer ist nach 30 Tagen möglich.'}</p>
            <Button onClick={() => navigate('/profile/zugang')}>Entscheidung und Beschwerde</Button>
          </>
        ) : area.missing.length ? (
          <Button variant="primary" onClick={() => navigate('/profile/zugang')}>
            Nachweise ansehen
          </Button>
        ) : (
          <form
            className="reg-form"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              if (await attempt(() => api('POST', `/areas/${area.id}/apply`, { note: note.trim() }))) await refresh();
              setBusy(false);
            }}
          >
            <label className="field">
              <span className="field-label">Ein paar Worte zu deinem Antrag (freiwillig)</span>
              <textarea className="input input--area" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
              <span className="hint">Bitte schildere hier nichts Belastendes und schicke keine Ausweise. Der Text wird nach der Entscheidung gelöscht.</span>
            </label>
            <Button variant="primary" type="submit" disabled={busy}>
              Aufnahme beantragen
            </Button>
          </form>
        )}
      </Section>
      <Section title="Was du wissen solltest" id="sec-limits">
        <Limits />
      </Section>
    </>
  );
}

function Inside({ area }: { area: AreaView }) {
  const world = useCommunities((s) => s.topics.find((t) => t.id === area.topicId));
  const s = area.settings!;
  const [leaving, setLeaving] = useState(false);
  return (
    <>
      {s.confirmed && world && (
        <Section title="Räume" id="sec-rooms">
          <TopicRooms world={world} />
        </Section>
      )}
      <Settings key={`${s.alias}${s.useAlias}${s.noRequests}${s.confirmed}`} area={area} />
      <Section title="Was du wissen solltest" id="sec-limits">
        <Limits />
      </Section>
      <Section title="Bereich verlassen" id="sec-leave">
        <p className="hint">Geht jederzeit und ohne Begründung. Deine Beiträge bleiben unter dem gewählten Namen stehen; löschen kannst du sie vorher selbst.{area.until ? ` Deine Aufnahme gilt bis ${dateFmt.format(area.until)}.` : ''}</p>
        <Button onClick={() => setLeaving(true)}>Bereich verlassen</Button>
      </Section>
      {leaving && (
        <Sheet open onClose={() => setLeaving(false)} kind="dialog" size="sm" title="Bereich verlassen?" subtitle="Für eine Rückkehr stellst du einen neuen Antrag.">
          <div className="row-end">
            <Button variant="ghost" onClick={() => setLeaving(false)}>
              Abbrechen
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                if (await attempt(() => api('POST', `/areas/${area.id}/leave`))) await refresh();
              }}
            >
              Verlassen
            </Button>
          </div>
        </Sheet>
      )}
    </>
  );
}

function Settings({ area }: { area: AreaView }) {
  const s = area.settings!;
  const nick = useApp((st) => st.me?.nick);
  const [useAlias, setUse] = useState(s.useAlias);
  const [alias, setAlias] = useState(s.alias ?? '');
  const [noRequests, setNo] = useState(s.noRequests);
  const [read, setRead] = useState(s.confirmed);
  const [busy, setBusy] = useState(false);
  const changed = useAlias !== s.useAlias || alias.trim() !== (s.alias ?? '') || noRequests !== s.noRequests || !s.confirmed;
  return (
    <Section title={s.confirmed ? 'Deine Einstellungen' : 'Bevor es losgeht'} id="sec-area-settings">
      {!s.confirmed && (
        <p className="banner banner--accent">
          <SafeZoneIcon size={16} aria-hidden="true" /> <span>Schön, dass du da bist. Lege fest, wie du hier auftrittst. Danach öffnen sich die Räume.</span>
        </p>
      )}
      <Toggle id="area-alias" checked={useAlias} onChange={setUse} label="Unter einem Pseudonym schreiben" description={useAlias ? 'Andere sehen nur diesen Namen, nicht dein Profil.' : `Andere sehen deinen Nickname „${nick}“ und dein Profil.`} />
      {useAlias && (
        <label className="field">
          <span className="field-label">Dein Pseudonym</span>
          <input className="input" value={alias} maxLength={20} onChange={(e) => setAlias(e.target.value)} autoComplete="off" />
          <span className="hint">Nichts, woran man dich erkennt. Änderbar alle 14 Tage.</span>
        </label>
      )}
      <Toggle id="area-requests" checked={noRequests} onChange={setNo} label="Keine neuen Nachrichtenanfragen" description="Gilt in ganz ONYVIQ. Bestehende Gespräche bleiben. Den Grund erfährt niemand." />
      {!s.confirmed && (
        <label className="check">
          <input type="checkbox" checked={read} onChange={(e) => setRead(e.target.checked)} />
          <span>Ich habe „Was du wissen solltest“ gelesen und behandle vertraulich, was andere erzählen.</span>
        </label>
      )}
      <Button
        variant="primary"
        disabled={busy || !changed || !read || (useAlias && alias.trim().length < 3)}
        onClick={async () => {
          setBusy(true);
          const ok = await attempt(() => api('PATCH', `/areas/${area.id}`, { ...(useAlias && alias.trim() !== s.alias ? { alias: alias.trim() } : {}), useAlias, noRequests, confirm: true }));
          if (ok) await refresh();
          setBusy(false);
        }}
      >
        {s.confirmed ? 'Speichern' : 'Bereich betreten'}
      </Button>
    </Section>
  );
}
