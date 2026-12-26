import { useState } from 'react';
import { Download, KeyRound, PackageOpen } from 'lucide-react';
import type { ExportList, ExportRow } from '../../../domain/desk';
import { EXPORT_AREAS, EXPORT_AREA_IDS, type ExportArea } from '../../../domain/exportAreas';
import { toast } from '../../../state/core';
import { Button, EmptyState } from '../../../design/components/primitives';
import { Sheet } from '../../../design/components/Sheet';
import { desk } from '../desk';
import { num, Pick } from './deskParts';
import { useList } from './councilParts';
import { Field, dateTime } from './form';
import './platform.css';

const iso = (offset = 0) => new Date(Date.now() - offset * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const STATUS: Record<ExportRow['status'], string> = { ready: 'Bereit', blocked: 'Gesperrt durch den Datenschutzfilter', failed: 'Fehlgeschlagen', deleted: 'Gelöscht' };
const EVERY = { day: 'Täglich', week: 'Wöchentlich', month: 'Monatlich' };

/** Packages for analysis outside. The server decides what is in them and checks every one before it can be loaded. */
export function ExportDesk() {
  const { data, state, reload } = useList(desk.exports);
  const [areas, setAreas] = useState<ExportArea[]>(EXPORT_AREA_IDS);
  const [from, setFrom] = useState(iso(29));
  const [to, setTo] = useState(iso());
  const [every, setEvery] = useState<'once' | 'day' | 'week' | 'month'>('once');
  const [busy, setBusy] = useState(false);
  if (!data) return state;
  const act = async (p: Promise<boolean>, text?: string) => {
    if ((await p) && text) toast(text, 'positive');
    await reload();
  };
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
  return (
    <div className="desk">
      <p className="hint">Enthält nur Summen und technische Angaben. Nie enthalten sind Passwörter, Schlüssel, Nachrichten, E-Mails, Adressen, vollständige IP-Adressen und Inhalte geschützter Räume. Ein automatischer Filter prüft jedes Paket und sperrt es bei einem Fund.</p>
      {!data.enabled && <p className="banner">Auf dem Server ist noch kein Ordner für Exporte eingerichtet.</p>}
      <form
        className="reg-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          if (every === 'once') {
            const r = await desk.createExport({ areas, from, to });
            if (r) toast(r.status === 'ready' ? 'Export ist bereit' : 'Der Datenschutzfilter hat diesen Export gesperrt', r.status === 'ready' ? 'positive' : 'danger');
          } else if (await desk.scheduleExport({ every, areas, days })) toast('Zeitplan angelegt', 'positive');
          await reload();
          setBusy(false);
        }}
      >
        <fieldset className="check-grid">
          <legend className="field-label">Bereiche</legend>
          {EXPORT_AREA_IDS.map((a) => (
            <label key={a}>
              <input type="checkbox" checked={areas.includes(a)} onChange={(e) => setAreas(e.target.checked ? [...areas, a] : areas.filter((x) => x !== a))} />
              {EXPORT_AREAS[a]}
            </label>
          ))}
        </fieldset>
        <div className="row-wrap">
          <Button type="button" size="sm" variant="ghost" onClick={() => setAreas(areas.length === EXPORT_AREA_IDS.length ? [] : EXPORT_AREA_IDS)}>
            {areas.length === EXPORT_AREA_IDS.length ? 'Keinen auswählen' : 'Alle auswählen'}
          </Button>
        </div>
        <div className="desk__filters">
          <Pick label="Häufigkeit" value={every} options={[['once', 'Einmal'], ['day', 'Täglich'], ['week', 'Wöchentlich'], ['month', 'Monatlich']]} onChange={setEvery} />
          <label className="field">
            <span className="field-label">Von</span>
            <input className="input" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Bis</span>
            <input className="input" type="date" value={to} min={from} max={iso()} onChange={(e) => setTo(e.target.value)} />
          </label>
        </div>
        {every !== 'once' && <p className="hint">Jedes Paket umfasst dann die jeweils letzten {days} Tage.</p>}
        <Button variant="primary" type="submit" disabled={busy || !data.enabled || !areas.length || !(days >= 1)}>
          {busy ? 'Wird erstellt …' : every === 'once' ? 'Export erstellen' : 'Zeitplan anlegen'}
        </Button>
      </form>

      {data.schedules.length > 0 && (
        <>
          <h2 className="field-label">Zeitpläne</h2>
          <ul className="pick-list">
            {data.schedules.map((s) => (
              <li key={s.id}>
                <span>
                  {EVERY[s.every]}, {s.areas.length} Bereiche, {s.days} Tage
                  <small className="num">Nächster Lauf {dateTime(s.nextAt)}</small>
                </span>
                <Button size="sm" variant="ghost" onClick={() => void act(desk.unscheduleExport(s.id), 'Zeitplan gelöscht')}>
                  Löschen
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}

      <h2 className="field-label">Pakete</h2>
      <p className="hint">Pakete werden nach {data.retentionDays} Tagen gelöscht.</p>
      {!data.exports.length && (
        <EmptyState icon={<PackageOpen size={22} />} title="Noch kein Paket">
          Erstellte Pakete stehen hier zum Herunterladen.
        </EmptyState>
      )}
      <ul className="pick-list">
        {data.exports.map((x) => (
          <li key={x.id}>
            <span>
              {x.from} bis {x.to}
              <small className="num">
                {STATUS[x.status]} · {x.areas.length} Bereiche · {num(Math.max(1, Math.round(x.size / 1024)))} KB · Version {x.version} · {dateTime(x.createdAt)}
                {x.scheduled && ' · nach Zeitplan'}
              </small>
              {x.status === 'ready' && <small title={x.sha256}>SHA-256 {x.sha256.slice(0, 16)}…</small>}
              {x.findings.map((f, i) => (
                <small key={i}>
                  {f.file}: {f.kind} ({f.count})
                </small>
              ))}
            </span>
            {x.status === 'ready' && (
              <a className="btn btn--secondary btn--sm" href={`/api/council/exports/${x.id}/file`} download aria-label={`Export ${x.from} bis ${x.to} herunterladen`}>
                <Download size={16} aria-hidden="true" />
              </a>
            )}
            {x.status !== 'deleted' && (
              <Button size="sm" variant="ghost" onClick={() => void act(desk.deleteExport(x.id))}>
                Löschen
              </Button>
            )}
          </li>
        ))}
      </ul>
      {data.grant && <Tokens list={data.tokens} onChange={() => void reload()} />}
    </div>
  );
}

function Tokens({ list, onChange }: { list: ExportList['tokens']; onChange: () => void }) {
  const [label, setLabel] = useState('');
  const [days, setDays] = useState('7');
  const [token, setToken] = useState<string | null>(null);
  const [now] = useState(Date.now);
  return (
    <>
      <h2 className="field-label">Lesezugänge für die Auswertung</h2>
      <p className="hint">Ein Zugang darf nur fertige Pakete auflisten und herunterladen, sonst nichts. Er läuft von selbst ab, jeder Abruf steht im Audit.</p>
      <form
        className="desk__filters"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await desk.grantToken(label.trim(), Number(days));
          if (!r) return;
          setToken(r.token);
          setLabel('');
          onChange();
        }}
      >
        <Field label="Wofür" maxLength={60} value={label} onChange={(e) => setLabel(e.target.value)} />
        <Pick label="Gültigkeit" value={days} options={[['1', '1 Tag'], ['7', '7 Tage'], ['14', '14 Tage'], ['30', '30 Tage']]} onChange={setDays} />
        <Button type="submit" icon={<KeyRound size={16} />} disabled={label.trim().length < 2}>
          Zugang anlegen
        </Button>
      </form>
      <ul className="pick-list">
        {list.map((t) => (
          <li key={t.id}>
            <span>
              {t.label}
              <small className="num">
                {t.revoked ? 'Widerrufen' : t.expiresAt < now ? 'Abgelaufen' : `Gültig bis ${dateTime(t.expiresAt)}`} · {t.uses === 1 ? '1 Abruf' : `${num(t.uses)} Abrufe`}
                {t.lastUsedAt && `, zuletzt ${dateTime(t.lastUsedAt)}`}
              </small>
            </span>
            {!t.revoked && t.expiresAt > now && (
              <Button size="sm" variant="ghost" onClick={async () => (await desk.revokeToken(t.id)) && onChange()}>
                Widerrufen
              </Button>
            )}
          </li>
        ))}
      </ul>
      {token && (
        <Sheet open onClose={() => setToken(null)} kind="dialog" size="sm" title="Zugang angelegt" subtitle="Der Schlüssel wird nur jetzt angezeigt.">
          <code className="secret token-once">{token}</code>
          <Button
            variant="primary"
            block
            onClick={() =>
              void navigator.clipboard?.writeText(token).then(
                () => toast('Kopiert. Leere danach die Zwischenablage.', 'positive'),
                () => toast('Bitte markieren und von Hand kopieren.'),
              )
            }
          >
            Kopieren
          </Button>
        </Sheet>
      )}
    </>
  );
}
