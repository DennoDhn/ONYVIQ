import { useState } from 'react';
import { Done } from '../../../design/icons';
import { Pending } from '../../../design/icons/more';
import type { AreaAdmin, HelpOffer } from '../../../domain/areas';
import type { Requirement } from '../../../domain/types';
import { REQUIREMENT_LABEL } from '../../../domain/trust';
import { roleLabel, toast } from '../../../state/core';
import { Button } from '../../../design/components/primitives';
import { Sheet } from '../../../design/components/Sheet';
import { council } from '../council';
import { Nick, ReasonSheet, useList } from './councilParts';
import './access.css';

/** Setting up protected areas. Content and requests are not visible here. */
export function AreasDesk() {
  const { data, state, reload } = useList(council.areas);
  const [edit, setEdit] = useState<AreaAdmin | null>(null);
  const [toggle, setToggle] = useState<AreaAdmin | null>(null);
  const [help, setHelp] = useState(false);
  if (!data) return state;
  return (
    <>
      {state}
      {data.areas.map((a) => (
        <section key={a.id} className="sanction">
          <h2>
            {a.name} · {a.open ? 'geöffnet' : 'geschlossen'}
          </h2>
          <p>{a.description}</p>
          <p className="hint num">
            {a.members} {a.members === 1 ? 'Mitglied' : 'Mitglieder'} · {a.waiting} offene Anträge
          </p>
          <h3 className="field-label">Voraussetzungen für die Öffnung</h3>
          <ul className="check-list">
            {a.checks.map((c) => (
              <li key={c.label} className={c.ok ? 'is-done' : ''}>
                {c.ok ? <Done size={16} aria-label="erfüllt" /> : <Pending size={16} aria-label="offen" />} {c.label}
              </li>
            ))}
          </ul>
          <h3 className="field-label">Zugewiesene Moderation</h3>
          {a.moderators.length ? (
            <ul className="blocklist">
              {a.moderators.map((m) => (
                <li key={m.grantId}>
                  <span>
                    <Nick id={m.userId} /> <small className="hint">· {roleLabel(m.role as 'moderator')}</small>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="hint">Noch niemand. Zuweisen kannst du unter „Konten“ mit einer Rolle für diesen Bereich.</p>
          )}
          <div className="row-wrap">
            <Button onClick={() => setEdit(a)}>Einrichten</Button>
            <Button variant={a.open ? 'danger' : 'primary'} disabled={!a.open && a.checks.some((c) => !c.ok)} onClick={() => setToggle(a)}>
              {a.open ? 'Bereich schließen' : 'Bereich öffnen'}
            </Button>
          </div>
        </section>
      ))}
      <div className="toolbar">
        <h2 className="field-label">Hilfsangebote</h2>
        <Button size="sm" onClick={() => setHelp(true)}>
          Bearbeiten
        </Button>
      </div>
      <p className="hint">Vor der Öffnung und danach regelmäßig prüfen: Stimmen Namen, Nummern und Zeiten noch?</p>
      <ul className="blocklist">
        {data.help.map((h) => (
          <li key={h.id}>
            <span>
              <strong>{h.name}</strong> <small className="hint">{h.text}</small>
            </span>
            <span className="num">{h.phone}</span>
          </li>
        ))}
      </ul>
      {edit && <Configure area={edit} onClose={() => setEdit(null)} onDone={reload} />}
      {toggle && (
        <ReasonSheet
          title={toggle.open ? 'Bereich schließen' : 'Bereich öffnen'}
          action={toggle.open ? 'Schließen' : 'Öffnen'}
          danger={toggle.open}
          onSubmit={async (r) => {
            const ok = await council.openArea(toggle.id, !toggle.open, r);
            await reload();
            return ok;
          }}
          onClose={() => setToggle(null)}
        >
          <p className="hint">{toggle.open ? 'Der Bereich verschwindet sofort für alle, auch für die Mitglieder. Beiträge und Aufnahmen bleiben erhalten.' : 'Mitglieder sehen den Bereich und können die Aufnahme beantragen.'}</p>
        </ReasonSheet>
      )}
      {help && <HelpEditor offers={data.help} onClose={() => setHelp(false)} onDone={reload} />}
    </>
  );
}

function Configure({ area, onClose, onDone }: { area: AreaAdmin; onClose: () => void; onDone: () => Promise<void> }) {
  const [description, setDescription] = useState(area.description);
  const [admission, setAdmission] = useState(area.admission);
  const [requires, setRequires] = useState(area.requires);
  const [memberDays, setDays] = useState(area.memberDays);
  const [releaseNote, setNote] = useState(area.releaseNote);
  return (
    <ReasonSheet
      title={`${area.name} einrichten`}
      action="Speichern"
      onSubmit={async (reason) => {
        const p = {
          ...(description.trim() !== area.description && { description: description.trim() }),
          ...(admission.trim() !== area.admission && { admission: admission.trim() }),
          ...(requires.join() !== area.requires.join() && { requires }),
          ...(memberDays !== area.memberDays && { memberDays }),
          ...(releaseNote.trim() !== area.releaseNote && { releaseNote: releaseNote.trim() }),
        };
        if (!Object.keys(p).length) return toast('Es gibt nichts zu speichern.'), false;
        const ok = await council.configureArea(area.id, p, reason);
        await onDone();
        return ok;
      }}
      onClose={onClose}
    >
      <label className="field">
        <span className="field-label">Beschreibung</span>
        <textarea className="input input--area" value={description} maxLength={400} onChange={(e) => setDescription(e.target.value)} />
      </label>
      <label className="field">
        <span className="field-label">Aufnahmeverfahren (sehen alle, die sich bewerben)</span>
        <textarea className="input input--area" value={admission} maxLength={1500} onChange={(e) => setAdmission(e.target.value)} />
        <span className="hint">Lege das Verfahren erst nach rechtlicher Prüfung fest. Alter oder Identität allein sagen nicht, ob jemand zur Zielgruppe gehört.</span>
      </label>
      <fieldset className="radio-list">
        <legend className="field-label">Zusätzlich verlangte Nachweise</legend>
        {(Object.keys(REQUIREMENT_LABEL) as Requirement[]).map((r) => (
          <label key={r} className="check">
            <input type="checkbox" checked={requires.includes(r)} onChange={(e) => setRequires(e.target.checked ? [...requires, r] : requires.filter((x) => x !== r))} />
            <span>{REQUIREMENT_LABEL[r]}</span>
          </label>
        ))}
      </fieldset>
      <label className="field">
        <span className="field-label">Aufnahme gilt (Tage)</span>
        <input className="input" type="number" min={1} max={1095} value={memberDays} onChange={(e) => setDays(Number(e.target.value))} />
      </label>
      <label className="field">
        <span className="field-label">Vermerk zur Freigabe</span>
        <input className="input" value={releaseNote} maxLength={400} onChange={(e) => setNote(e.target.value)} placeholder="Wer hat wann organisatorisch, technisch und rechtlich freigegeben?" />
      </label>
    </ReasonSheet>
  );
}

function HelpEditor({ offers, onClose, onDone }: { offers: HelpOffer[]; onClose: () => void; onDone: () => Promise<void> }) {
  const [items, setItems] = useState(offers.map(({ id: _id, ...o }) => o));
  const [busy, setBusy] = useState(false);
  const change = (i: number, p: Partial<(typeof items)[number]>) => setItems(items.map((x, n) => (n === i ? { ...x, ...p } : x)));
  return (
    <Sheet open onClose={onClose} title="Hilfsangebote" subtitle="Erscheinen im Schutzbereich. Trage nur Stellen ein, die du geprüft hast." size="lg">
      {items.map((o, i) => (
        <fieldset key={i} className="reg-group help-edit">
          <legend className="reg-group__legend">Angebot {i + 1}</legend>
          <input className="input" aria-label="Name" value={o.name} maxLength={80} placeholder="Name" onChange={(e) => change(i, { name: e.target.value })} />
          <input className="input" aria-label="Beschreibung" value={o.text} maxLength={280} placeholder="Wofür, wann erreichbar" onChange={(e) => change(i, { text: e.target.value })} />
          <input className="input" aria-label="Telefon" value={o.phone} maxLength={40} placeholder="Telefon" onChange={(e) => change(i, { phone: e.target.value })} />
          <input className="input" aria-label="Internetadresse" value={o.url} maxLength={300} placeholder="https://" onChange={(e) => change(i, { url: e.target.value })} />
          <Button size="sm" variant="ghost" onClick={() => setItems(items.filter((_, n) => n !== i))}>
            Entfernen
          </Button>
        </fieldset>
      ))}
      <div className="row-wrap">
        <Button onClick={() => setItems([...items, { name: '', text: '', phone: '', url: '' }])} disabled={items.length >= 20}>
          Hinzufügen
        </Button>
        <Button
          variant="primary"
          disabled={busy || items.some((o) => o.name.trim().length < 3)}
          onClick={async () => {
            setBusy(true);
            const ok = await council.saveHelp(items);
            setBusy(false);
            if (!ok) return;
            await onDone();
            onClose();
          }}
        >
          Speichern
        </Button>
      </div>
    </Sheet>
  );
}
