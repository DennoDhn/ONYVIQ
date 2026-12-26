import { useEffect, useState } from 'react';
import { Done } from '../../../design/icons';
import { Warning } from '../../../design/icons/more';
import type { OperationView, OpsLimits } from '../../../domain/desk';
import { toast } from '../../../state/core';
import { Button } from '../../../design/components/primitives';
import { desk } from '../desk';
import { Card, Course, num } from './deskParts';
import { useList } from './councilParts';
import { Field, dateTime } from './form';
import './platform.css';

const clock = new Intl.DateTimeFormat('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
const gb = (mb?: number | null) => (mb === undefined || mb === null ? '–' : mb >= 10_240 ? `${num(Math.round(mb / 102.4) / 10)} GB` : `${num(mb)} MB`);

/** State of the machine. Measured by the app itself, without root; what only the system knows comes from the check of the server. */
export function ServerDesk() {
  const { data, state, reload } = useList(desk.operation);
  useEffect(() => {
    const t = setInterval(() => !document.hidden && void reload(), 60_000);
    return () => clearInterval(t);
  }, [reload]);
  if (!data) return state;
  const { now, report, limits, course, forecast, database } = data;
  const line = (f: (p: OperationView['course'][number]) => number | null) => course.map((p) => ({ x: clock.format(p.at), y: f(p) }));
  const used = now.diskTotalMb && now.diskFreeMb !== undefined ? Math.round(100 - (100 * now.diskFreeMb) / now.diskTotalMb) : null;
  return (
    <div className="desk">
      {data.problems.length ? (
        <ul className="cards">
          {data.problems.map((p) => (
            <li key={p.id} className="sanction">
              <Warning size={16} aria-hidden="true" /> <strong>Achtung:</strong> {p.text}
            </li>
          ))}
        </ul>
      ) : (
        <p className="desk__state" role="status">
          <Done size={16} aria-hidden="true" /> Alle Werte liegen innerhalb der Schwellen.
        </p>
      )}
      <div className="ops-grid">
        <Card label="Prozessor" value={now.cpuPct === undefined ? '–' : `${num(now.cpuPct)} %`} note={`${now.cores === 1 ? '1 Kern' : `${now.cores} Kerne`}${now.load1 !== undefined ? `, Last ${num(now.load1)}` : ''}`} />
        <Card label="Freier Arbeitsspeicher" value={gb(now.memFreeMb)} note={`von ${gb(now.memTotalMb)} verfügbar`} />
        <Card label="Swap belegt" value={gb(now.swapUsedMb)} note={`von ${gb(now.swapTotalMb)}`} />
        <Card label="Speicherplatz" value={used === null ? '–' : `${used} %`} note={`${gb(now.diskFreeMb)} frei von ${gb(now.diskTotalMb)}`} />
        <Card label="Verbindungen zur Datenbank" value={num(database.connections)} note={`von ${num(database.max)}, die App nutzt höchstens ${num(database.pool)}`} />
        {report ? (
          <>
            <Card label="Letzte Sicherung" value={report.lastBackup ? dateTime(report.lastBackup) : 'keine'} />
            <Card label="Ausgefallene Dienste" value={num(report.failedUnits.length)} note={report.failedUnits.join(', ') || 'Alle laufen'} />
            <Card label="Neustarts des Dienstes" value={num(report.restarts)} note="Von systemd, seit dem letzten Start des Servers" />
            <Card label="Zertifikat" value={report.certDays === null ? '–' : `${num(report.certDays)} Tage`} note="noch gültig" />
          </>
        ) : null}
      </div>
      {!report && <p className="hint">Dienste, Sicherung und Zertifikat meldet die Serverprüfung. Sie hat noch keinen Bericht abgelegt.</p>}
      {report && !report.fresh && <p className="banner">Der Bericht der Serverprüfung ist von {dateTime(report.at)} und damit veraltet.</p>}
      {report?.problems.map((p) => (
        <p className="banner" key={p}>
          {p}
        </p>
      ))}
      <h2 className="field-label">Verlauf der letzten Tage</h2>
      <div className="figure-grid">
        <section>
          <Course label="Prozessor" points={line((p) => p.cpu)} format={(n) => `${num(n)} %`} limit={limits.cpuPct} />
        </section>
        <section>
          <Course label="Freier Arbeitsspeicher" points={line((p) => p.memFree)} format={gb} limit={limits.memFreeMb} />
        </section>
        <section>
          <Course label="Swap" points={line((p) => p.swap)} format={gb} />
        </section>
        <section>
          <Course label="Speicher der App" points={line((p) => p.rss)} format={gb} />
        </section>
        <section>
          <Course label="Antwortzeit, langsamste 5 %" points={line((p) => p.p95)} format={(n) => `${num(n)} ms`} />
        </section>
        <section>
          <Course label="Verbindungen" points={line((p) => p.connections)} />
        </section>
        <section>
          <Course label="Wartende E-Mails" points={line((p) => p.queue)} />
        </section>
        <section>
          <Course label="Datenbank" points={line((p) => p.dbMb)} format={gb} />
        </section>
      </div>
      <h2 className="field-label">Entwicklung</h2>
      <p>
        Datenbank: {forecast.database.perDay === null ? `noch kein klarer Trend (${forecast.database.days} Tage gemessen).` : `wächst im Mittel um ${num(forecast.database.perDay)} MB am Tag.`} Speicherplatz:{' '}
        {forecast.disk.perDay === null ? `noch kein klarer Trend (${forecast.disk.days} Tage gemessen).` : `${num(forecast.disk.perDay)} MB am Tag.`}
        {forecast.disk.daysToLimit !== null && ` Bleibt es dabei, ist die Schwelle in etwa ${num(forecast.disk.daysToLimit)} Tagen erreicht.`}
      </p>
      <p className="hint">Eine Fortschreibung gibt es erst ab zehn Messtagen und nur bei gleichmäßiger Entwicklung. Sie sagt nichts darüber, wie viele Menschen der Server trägt.</p>
      {data.manage && <Limits key={JSON.stringify(limits)} value={limits} onSaved={() => void reload()} />}
    </div>
  );
}

const FIELD: [keyof OpsLimits, string][] = [
  ['cpuPct', 'Prozessor über (%)'],
  ['memFreeMb', 'Freier Speicher unter (MB)'],
  ['swapUsedMb', 'Swap über (MB)'],
  ['diskPct', 'Speicherplatz über (%)'],
  ['p95Ms', 'Antwortzeit über (ms)'],
  ['loopMs', 'Reaktionszeit der App über (ms)'],
  ['queue', 'Wartende E-Mails über'],
  ['dbPct', 'Datenbankverbindungen über (%)'],
  ['backupHours', 'Sicherung älter als (Std)'],
];
function Limits({ value, onSaved }: { value: OpsLimits; onSaved: () => void }) {
  const [l, setL] = useState(value);
  return (
    <form
      className="reg-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await desk.setLimits(l)) {
      toast('Schwellen gespeichert', 'positive');
      onSaved();
    }
      }}
    >
      <h2 className="field-label">Schwellen für Warnungen</h2>
      <p className="hint">Gewarnt wird erst, wenn ein Wert etwa eine halbe Stunde über der Schwelle liegt.</p>
      <div className="check-grid">
        {FIELD.map(([k, label]) => (
          <Field key={k} label={label} type="number" inputMode="numeric" value={Number.isNaN(l[k]) ? '' : l[k]} onChange={(e) => setL({ ...l, [k]: e.target.valueAsNumber })} />
        ))}
      </div>
      <Button type="submit" disabled={Object.values(l).some((n) => !Number.isInteger(n))}>
        Schwellen speichern
      </Button>
    </form>
  );
}
