import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ThumbsUp } from '../../../design/icons/more';
import type { AdviceRow, Few, Grouped, Named } from '../../../domain/desk';
import type { Interest } from '../../../domain/types';
import { Button, EmptyState } from '../../../design/components/primitives';
import { Sheet } from '../../../design/components/Sheet';
import { INTEREST_LABEL } from '../../../modules/identity/labels';
import { desk } from '../desk';
import { Bars, Card, Course, num, Pick } from './deskParts';
import { useList } from './councilParts';
import './platform.css';

const DAYS: [string, string][] = [['7', 'Letzte 7 Tage'], ['30', 'Letzte 30 Tage'], ['90', 'Letzte 90 Tage'], ['365', 'Letztes Jahr']];
const NAME: Record<string, string> = {
  phone: 'Handy', tablet: 'Tablet', desktop: 'Computer', other: 'Andere', unknown: 'Unbekannt', app: 'Installierte App', browser: 'Browser',
  xs: 'Sehr schmal, unter 380 px', s: 'Schmal, 380 bis 639 px', m: 'Mittel, 640 bis 899 px', l: 'Breit, 900 bis 1399 px', xl: 'Sehr breit, ab 1400 px',
};
const named = (l: Named[]) => l.map((x) => ({ ...x, name: NAME[x.name] ?? x.name })).sort((a, b) => b.n - a.n);
const day = (d: string) => `${d.slice(8)}.${d.slice(5, 7)}.`;
const Panel = ({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) => (
  <section>
    <h2>{title}</h2>
    {children}
    {note && <p className="hint">{note}</p>}
  </section>
);

export function InsightsDesk() {
  const [days, setDays] = useState('30');
  const { data, state, reload } = useList(() => desk.insights(Number(days)));
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else void reload();
  }, [days, reload]);
  if (!data) return state;
  const few = (n: Few) => (n === null ? `unter ${data.minGroup}` : num(n));
  const { visitors: v, registration: r, onboarding: o, devices: d, app: a, regions: g, technical: t } = data;
  const total = (l: Named[]) => l.reduce((s, x) => s + x.n, 0);
  const grouped = (x: Grouped) => [...named(x.items), ...(x.rest === null ? [{ name: 'Weitere, zu klein zum Zeigen', n: null }] : x.rest ? [{ name: 'Weitere', n: x.rest }] : [])];
  const course = (f: (p: (typeof v.course)[number]) => number | null) => v.course.map((p) => ({ x: day(p.day), y: f(p) }));
  return (
    <div className="desk">
      <div className="desk__filters">
        <Pick label="Zeitraum" value={days} options={DAYS} onChange={setDays} />
        <span className="hint num">
          {day(data.range.from)} bis {day(data.range.to)}
        </span>
      </div>
      <p className="hint">Nur Summen. Gruppen unter {data.minGroup} Personen zeigen keine Zahl. Gezählt wird ohne Cookies und ohne Wiedererkennung, deshalb sind Aufrufe von Gästen keine Personenzahl. Angemeldete Mitglieder werden je Tag genau gezählt.</p>
      <div className="ops-grid">
        <Card label="Aufrufe der App" value={num(v.visits)} note={`${num(v.members)} angemeldet, ${num(v.guests)} als Gast`} />
        <Card label="Aktiv am Tag" value={few(v.day)} note="Mitglieder, letzter gezählter Tag" />
        <Card label="Aktiv in 7 Tagen" value={few(v.week)} />
        <Card label="Aktiv in 30 Tagen" value={few(v.month)} />
        <Card label="Neue Konten" value={num(r.done)} note={`${num(r.opened)} haben das Formular geöffnet, ${num(r.refused)} abgewiesen`} />
        {data.launch.registered > 0 && <Card label="Vorregistriert" value={num(data.launch.registered)} note={`${num(data.launch.confirmed)} bestätigt, ${num(data.launch.waiting)} warten. Seit Beginn, Einzelheiten unter „Start“`} />}
      </div>
      <div className="figure-grid">
        <Panel title="Besuche">
          <Course label="Aufrufe am Tag" points={course((p) => p.visits)} />
        </Panel>
        <Panel title="Aktive Mitglieder">
          <Course label="Mitglieder am Tag" points={course((p) => p.active)} />
        </Panel>
        <Panel title="Beiträge" note="Offene Räume und Global Chat. Private und geschützte Gespräche werden nicht ausgewertet.">
          <Course label="Nachrichten am Tag" points={course((p) => p.messages)} />
        </Panel>
        <Panel title="Tageszeit" note="Aufrufe nach Uhrzeit in Deutschland, im ganzen Zeitraum.">
          <Course label="Aufrufe je Stunde" points={v.hours.map((y, x) => ({ x: `${x} Uhr`, y }))} />
        </Panel>
        <Panel title="Einstieg" note="Wie weit neue Mitglieder in den ersten Schritten kamen.">
          <Bars total={o.started ?? undefined} rows={[{ name: 'Begonnen', n: o.started }, { name: 'Interessen', n: o.s1 }, { name: 'Räume', n: o.s2 }, { name: 'Privatsphäre', n: o.s3 }, { name: 'Als App', n: o.s4 }, { name: 'Abgeschlossen', n: o.finished }, { name: 'Übersprungen', n: o.skipped }]} />
        </Panel>
        <Panel title="Rückkehr" note="Anteil neuer Konten der letzten Wochen, die nach so vielen Tagen genau an diesem Tag wieder da waren.">
          <ul className="pick-list">
            {r.returned.map((x) => (
              <li key={x.day}>
                <span>Nach {x.day === 1 ? '1 Tag' : `${x.day} Tagen`}</span>
                <strong className="num">{x.base === null || x.n === null ? 'zu wenige' : x.base ? `${Math.round((100 * x.n) / x.base)} % (${num(x.n)} von ${num(x.base)})` : 'noch keine'}</strong>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Geräte">
          <Bars rows={named(d.device)} total={total(d.device)} />
        </Panel>
        <Panel title="Betriebssysteme">
          <Bars rows={grouped(d.os)} />
        </Panel>
        <Panel title="Browser">
          <Bars rows={grouped(d.browser)} />
        </Panel>
        <Panel title="Bildschirmbreite">
          <Bars rows={named(d.screen)} total={total(d.screen)} />
        </Panel>
        <Panel title="Geladene Version" note="Alte Versionen bedeuten: Die Aktualisierung wurde angeboten, aber noch nicht angenommen.">
          <Bars rows={grouped(d.version)} />
        </Panel>
        <Panel title="Installation und Aktualisierung" note="Auf iPhone und iPad meldet der Browser eine Installation nicht. Dort zählt nur, wie oft die App im eigenen Fenster lief.">
          <Bars rows={named(d.mode)} total={total(d.mode)} />
          <ul className="pick-list">
            <li>
              <span>Installation angeboten / durchgeführt</span>
              <strong className="num">
                {num(a.offers)} / {num(a.installed)}
              </strong>
            </li>
            <li>
              <span>Anleitung geöffnet</span>
              <strong className="num">{num(a.help)}</strong>
            </li>
            <li>
              <span>Neue Version angeboten / geladen</span>
              <strong className="num">
                {num(a.updateShown)} / {num(a.updateDone)}
              </strong>
            </li>
          </ul>
        </Panel>
        <Panel title="Technische Probleme" note="Verbindungsabbrüche entstehen auch durch schwachen Empfang und Energiesparen.">
          <ul className="pick-list">
            {([['Verbindung verloren', a.liveLost], ['Verbindung kam nicht zustande', a.liveFailed], ['Seite breiter als der Bildschirm', total(a.overflow)], ['Service Worker nicht verfügbar', a.workerFailed], ['Starts des Servers', t.restarts]] as [string, number][]).map(([l, n]) => (
              <li key={l}>
                <span>{l}</span>
                <strong className="num">{num(n)}</strong>
              </li>
            ))}
            <li>
              <span>Antwortzeit, Mitte / langsamste 5 %</span>
              <strong className="num">{t.p50 === null ? '–' : `bis ${num(t.p50)} / ${t.p95 === null ? 'über 5.000' : `bis ${num(t.p95)}`} ms`}</strong>
            </li>
          </ul>
        </Panel>
        <Panel title="Länder" note="Nur freiwillige Angaben.">
          <Bars rows={grouped(g.countries)} />
        </Panel>
        <Panel title="Bundesländer">
          <Bars rows={grouped(g.states)} />
        </Panel>
        <Panel title="Orte" note="Erst ab zehn Personen.">
          <Bars rows={grouped(g.cities)} />
        </Panel>
        <Panel title="Themen" note="Folgen und Räume je Thema.">
          <Bars rows={data.topics.list.filter((x) => x.follows !== 0).sort((x, y) => (y.follows ?? 0) - (x.follows ?? 0)).slice(0, 12).map((x) => ({ name: `${x.name} (${x.rooms === 1 ? '1 Raum' : `${x.rooms} Räume`})`, n: x.follows }))} />
        </Panel>
        <Panel title="Interessen">
          <Bars rows={grouped(data.topics.interests).map((x) => ({ ...x, name: INTEREST_LABEL[x.name as Interest] ?? x.name }))} />
        </Panel>
      </div>
      <h2 className="field-label">Räume</h2>
      <div className="table-wrap">
        <table className="table table--stack">
          <thead>
            <tr>
              <th>Raum</th>
              <th>Nachrichten</th>
              <th>Zeitraum davor</th>
              <th>Schreibende am Tag</th>
              <th>Mitglieder</th>
              <th>Neu dabei</th>
            </tr>
          </thead>
          <tbody>
            {data.rooms.list.slice(0, 60).map((x) => (
              <tr key={x.id}>
                <td data-label="Raum">
                  {x.name}
                  {x.topic && <small className="hint"> · {x.topic}</small>}
                </td>
                <td data-label="Nachrichten" className="num">
                  {num(x.messages)}
                </td>
                <td data-label="Zeitraum davor" className="num">
                  {num(x.before)}
                </td>
                <td data-label="Schreibende am Tag" className="num">
                  {num(x.writersPerDay)}
                </td>
                <td data-label="Mitglieder" className="num">
                  {few(x.members)}
                </td>
                <td data-label="Neu dabei" className="num">
                  {few(x.joined)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data.rooms.similar.length > 0 && <p className="hint">Sehr ähnliche Namen: {data.rooms.similar.map((s) => `${s.a} und ${s.b}`).join('; ')}</p>}
    </div>
  );
}

const STATE: Record<AdviceRow['state'], string> = { new: 'Neu', accepted: 'Vorgemerkt', dismissed: 'Verworfen', done: 'Erledigt' };
const AREA: Record<string, string> = { rooms: 'Räume', wishes: 'Wünsche', registration: 'Einstieg', compat: 'Geräte', performance: 'Betrieb', mail: 'E-Mail', support: 'Support' };

/** Hints from the figures. Each names its numbers and its rule; nothing happens without a person. */
export function AdviceDesk() {
  const { data, state, reload } = useList(desk.advice);
  const [edit, setEdit] = useState<AdviceRow | null>(null);
  const [all, setAll] = useState(false);
  if (!data) return state;
  const list = data.filter((a) => all || a.state === 'new' || a.state === 'accepted');
  return (
    <div className="desk">
      <p className="hint">Berechnet mit festen Regeln aus den eigenen Zahlen, ohne KI-Dienst. Keine Empfehlung löst von selbst etwas aus.</p>
      <label className="check">
        <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
        <span>Auch erledigte und verworfene zeigen</span>
      </label>
      {!list.length && (
        <EmptyState icon={<ThumbsUp size={22} />} title="Keine offene Empfehlung">
          Sobald die Zahlen etwas nahelegen, steht es hier mit Begründung.
        </EmptyState>
      )}
      <ul className="cards">
        {list.map((a) => (
          <li key={a.id} className="sanction">
            <h2>{a.title}</h2>
            <p className="desk__meta">
              <span>{AREA[a.area] ?? a.area}</span>
              <span>{a.weight === 3 ? 'Wichtig' : a.weight === 2 ? 'Mittel' : 'Hinweis'}</span>
              <span>{STATE[a.state]}</span>
            </p>
            <p>{a.because}</p>
            <p className="hint">Regel: {a.rule}</p>
            {a.note && <p className="hint">Notiz: {a.note}</p>}
            <Button size="sm" onClick={() => setEdit(a)}>
              Entscheiden
            </Button>
          </li>
        ))}
      </ul>
      {edit && <Decide a={edit} onClose={() => (setEdit(null), void reload())} />}
    </div>
  );
}

function Decide({ a, onClose }: { a: AdviceRow; onClose: () => void }) {
  const [state, setState] = useState<string>(a.state === 'new' ? 'accepted' : a.state);
  const [note, setNote] = useState(a.note);
  return (
    <Sheet open onClose={onClose} kind="dialog" size="sm" title={a.title}>
      <form
        className="reg-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await desk.decideAdvice(a.id, state, note.trim())) onClose();
        }}
      >
        <Pick label="Entscheidung" value={state} options={Object.entries(STATE)} onChange={setState} />
        <label className="field">
          <span className="field-label">Notiz für das Team (freiwillig)</span>
          <textarea className="input input--area" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <Button variant="primary" block type="submit">
          Speichern
        </Button>
      </form>
    </Sheet>
  );
}
