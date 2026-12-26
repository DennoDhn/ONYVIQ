import { useState, type ReactNode } from 'react';
import { Check } from '../../../design/icons';
import { LAUNCH_FEATURES, LAUNCH_FEATURE_IDS, LAUNCH_MODES, localLabel, type CheckLevel, type LaunchCheck, type LaunchDesk as Desk, type LaunchMode, type LaunchSettings } from '../../../domain/launch';
import type { Interest } from '../../../domain/types';
import { toast } from '../../../state/core';
import { Button, Chip, Toggle } from '../../../design/components/primitives';
import { INTEREST_LABEL } from '../../../modules/identity/labels';
import { attempt, ok } from '../actions';
import { api } from '../client';
import { ReasonSheet, useList } from './councilParts';
import { Bars, Card, Course, num } from './deskParts';
import { Field, dateTime } from './form';
import { Tabs } from './mineParts';
import './platform.css';
import './launch.css';

interface Founder {
  id: string;
  nick: string;
  createdAt: number;
  preregistered: boolean;
  confirmed: boolean;
  waiting: boolean;
  founding: 'campaign' | 'operator' | 'excluded' | null;
  grantedAt?: number;
}
const get = <T,>(p: string) => attempt(() => api<T>('GET', `/council/launch${p}`));
const put = (patch: Partial<LaunchSettings>, reason: string) => ok(() => api('PUT', '/council/launch', { ...patch, reason }));
const day = (d: string) => `${d.slice(8)}.${d.slice(5, 7)}.`;

/** From the closed alpha to the open community: where it stands, what is missing, who decides. */
export function LaunchDesk() {
  const { data, state, reload } = useList(() => get<Desk>(''));
  const [view, setView] = useState<'release' | 'campaign' | 'founders'>('release');
  if (!data) return state;
  return (
    <div className="desk">
      <Tabs
        label="Startsteuerung"
        value={view}
        onChange={setView}
        options={[
          { value: 'release', label: 'Freigabe' },
          { value: 'campaign', label: 'Kampagne' },
          { value: 'founders', label: 'Gründung' },
        ]}
      />
      {view === 'release' ? <Release d={data} reload={reload} /> : view === 'campaign' ? <Campaign d={data} /> : <Founders manage={data.manage} />}
    </div>
  );
}

const REGISTRATION = { open: 'geöffnet', closed: 'geschlossen', full: 'voll, Gesamtlimit erreicht', tomorrow: 'für heute voll, Tageslimit erreicht' };
const LEVEL: Record<CheckLevel, [string, string]> = {
  registration: ['Für die Vorregistrierung', 'Solange davon etwas fehlt, lässt sich das Formular nicht öffnen.'],
  release: ['Zusätzlich für den Community-Start', 'Ohne diese Punkte bleibt der Community-Bereich geschlossen, unabhängig vom Datum.'],
  advice: ['Empfohlen', 'Hält nichts auf, bleibt aber sichtbar offen.'],
};

type Ask = { title: string; action: string; danger?: boolean; text: ReactNode; run: (reason: string) => Promise<boolean> };
function Release({ d, reload }: { d: Desk; reload: () => Promise<void> }) {
  const s = d.settings;
  const [ask, setAsk] = useState<Ask | null>(null);
  const [note, setNote] = useState(s.maintenanceText);
  const [group, setGroup] = useState('25');
  const lacks = (l: 'registration' | 'release') => d.checks.filter((c) => !c.ok && (c.level === 'registration' || c.level === l)).length;
  const mode = (m: LaunchMode) =>
    setAsk({ title: LAUNCH_MODES[m].label, action: 'Umschalten', text: `${LAUNCH_MODES[m].text}${m === 'alpha' ? ' Die Vorregistrierung wird geschlossen. Wer wartet, wartet weiter.' : m === 'open' ? ' Alle Wartenden mit bestätigter Adresse bekommen Zugang und eine E-Mail. Das lässt sich nicht zurücknehmen.' : ''}`, run: (r) => put(m === 'alpha' ? { mode: m, registration: false } : { mode: m }, r) });
  return (
    <>
      <div className="ops-grid">
        <Card label="Stand" value={LAUNCH_MODES[s.mode].label} note={d.openedAt ? `seit ${dateTime(d.openedAt)}` : `Geplant: ${localLabel(s.startsAt) || 'kein Datum'}`} />
        <Card label="Vorregistrierung" value={REGISTRATION[d.view.registration]} note={lacks('registration') ? `${lacks('registration')} Voraussetzungen offen` : 'Alle Voraussetzungen erfüllt'} />
        <Card label="Community-Start" value={lacks('release') ? 'noch gesperrt' : 'möglich'} note={lacks('release') ? `${lacks('release')} Voraussetzungen offen` : 'Alle Voraussetzungen erfüllt'} />
        <Card label="Wartung" value={s.maintenance ? 'an' : 'aus'} />
      </div>
      <p className="hint">Das Datum löst nichts aus. Jede Öffnung ist eine Entscheidung, wird begründet und protokolliert.</p>

      {d.manage && (
        <section className="launch-switches" aria-label="Schalten">
          <div className="row-wrap">
            {(Object.keys(LAUNCH_MODES) as LaunchMode[]).filter((m) => m !== s.mode).map((m) => (
              <Button key={m} disabled={m === 'open' && lacks('release') > 0} onClick={() => mode(m)}>
                {m === 'open' ? 'Community öffnen' : `Auf ${LAUNCH_MODES[m].label} schalten`}
              </Button>
            ))}
            {s.mode !== 'alpha' && (
              <Button variant={s.registration ? 'secondary' : 'primary'} disabled={!s.registration && lacks('registration') > 0} onClick={() => setAsk({ title: s.registration ? 'Vorregistrierung schließen' : 'Vorregistrierung öffnen', action: s.registration ? 'Schließen' : 'Öffnen', text: s.registration ? 'Das Formular verschwindet sofort. Bestehende Vorregistrierungen bleiben.' : 'Jede Person ab 18 kann sich dann ohne Einladung vorregistrieren.', run: (r) => put({ registration: !s.registration }, r) })}>
                {s.registration ? 'Vorregistrierung schließen' : 'Vorregistrierung öffnen'}
              </Button>
            )}
          </div>
          {s.mode === 'prelaunch' && (
            <div className="row-wrap launch-switches__line">
              <Field label="Erste Gruppe einlassen" type="number" min={1} max={100000} value={group} onChange={(e) => setGroup(e.target.value)} hint="In der Reihenfolge der Vorregistrierung, nur mit bestätigter Adresse." />
              <Button
                disabled={lacks('release') > 0 || !(Number(group) >= 1)}
                onClick={() =>
                  setAsk({
                    title: `${group} Wartende einlassen`,
                    action: 'Einlassen',
                    text: 'Sie bekommen sofort Zugang und eine E-Mail. Das lässt sich nicht zurücknehmen.',
                    run: async (reason) => {
                      const r = await attempt(() => api<{ released: number }>('POST', '/council/launch/release', { n: Number(group), reason }));
                      if (r) toast(`${r.released} Konten freigegeben`, 'positive');
                      return !!r;
                    },
                  })
                }
              >
                Einlassen
              </Button>
            </div>
          )}
          <div className="row-wrap launch-switches__line">
            <Field label="Text der Wartungsseite" value={note} maxLength={400} onChange={(e) => setNote(e.target.value)} hint="Während der Wartung kommt nur das Team hinein." />
            <Button variant={s.maintenance ? 'primary' : 'secondary'} disabled={!s.maintenance && note.trim().length < 10} onClick={() => setAsk({ title: s.maintenance ? 'Wartung beenden' : 'Wartung einschalten', action: s.maintenance ? 'Beenden' : 'Einschalten', danger: !s.maintenance, text: s.maintenance ? 'ONYVIQ öffnet sich für alle wieder.' : 'Alle außer dem Team werden sofort auf die Wartungsseite geführt. Nicht gesendete Texte bleiben auf ihren Geräten.', run: (r) => put({ maintenance: !s.maintenance, maintenanceText: note.trim() }, r) })}>
              {s.maintenance ? 'Wartung beenden' : 'Wartung einschalten'}
            </Button>
          </div>
        </section>
      )}

      {(Object.keys(LEVEL) as CheckLevel[]).map((l) => (
        <section key={l}>
          <h2 className="field-label">{LEVEL[l][0]}</h2>
          <p className="hint">{LEVEL[l][1]}</p>
          <ul className="launch-checks">
            {d.checks.filter((c) => c.level === l).map((c) => (
              <CheckRow key={c.id} c={c} manage={d.manage} onAsk={setAsk} />
            ))}
          </ul>
        </section>
      ))}

      {d.manage && <Settings key={JSON.stringify(s)} d={d} onAsk={setAsk} />}
      {ask && (
        <ReasonSheet
          title={ask.title}
          action={ask.action}
          danger={ask.danger}
          onSubmit={async (r) => {
            const done = await ask.run(r);
            await reload();
            return done;
          }}
          onClose={() => setAsk(null)}
        >
          <p className="hint">{ask.text}</p>
        </ReasonSheet>
      )}
    </>
  );
}

function CheckRow({ c, manage, onAsk }: { c: LaunchCheck; manage: boolean; onAsk: (a: Ask) => void }) {
  return (
    <li className={c.ok ? 'is-ok' : ''}>
      <span className="launch-checks__mark" aria-hidden="true">
        {c.ok && <Check size={16} />}
      </span>
      <span>
        <strong>{c.label}</strong> <small className="hint">{c.ok ? 'erfüllt' : 'offen'}</small>
        <small className="hint">{c.text}</small>
        {c.manual && c.ok && (
          <small className="hint">
            Bestätigt von {c.by}, {dateTime(c.at!)}: {c.note}
          </small>
        )}
      </span>
      {c.manual && manage && (
        <Button size="sm" variant="ghost" onClick={() => onAsk({ title: c.label, action: c.ok ? 'Wieder öffnen' : 'Bestätigen', text: c.ok ? 'Der Punkt gilt danach wieder als offen.' : `${c.text} Bestätige nur, was wirklich geschehen ist, und schreibe dazu, wann und wie.`, run: (reason) => ok(() => api('PUT', `/council/launch/checks/${c.id}`, { on: !c.ok, reason })) })}>
          {c.ok ? 'Zurücknehmen' : 'Bestätigen'}
        </Button>
      )}
    </li>
  );
}

function Settings({ d, onAsk }: { d: Desk; onAsk: (a: Ask) => void }) {
  const [f, setF] = useState(d.settings);
  const set = <K extends keyof LaunchSettings>(k: K, v: LaunchSettings[K]) => setF({ ...f, [k]: v });
  const keys = ['startsAt', 'countdown', 'campaignFrom', 'campaignTo', 'rewardsAt', 'limitTotal', 'limitDay', 'later'] as const;
  const patch = Object.fromEntries(keys.filter((k) => JSON.stringify(f[k]) !== JSON.stringify(d.settings[k])).map((k) => [k, f[k]])) as Partial<LaunchSettings>;
  const time = (k: 'campaignFrom' | 'campaignTo' | 'rewardsAt', label: string, hint: string) => <Field label={label} type="datetime-local" value={f[k].length === 10 ? `${f[k]}T00:00` : f[k]} onChange={(e) => set(k, e.target.value)} hint={hint} />;
  // Switched off on the server: shown as coming anyway, whatever is chosen here.
  const forced = d.view.later.filter((x) => !d.settings.later.includes(x));
  return (
    <section>
      <h2 className="field-label">Einstellungen</h2>
      <div className="launch-form">
        <Field label="Geplanter Start" type="date" value={f.startsAt.slice(0, 10)} onChange={(e) => set('startsAt', e.target.value + (e.target.value && f.startsAt.length > 10 ? f.startsAt.slice(10) : ''))} hint="Nur eine Ankündigung." />
        <Field label="Uhrzeit (freiwillig)" type="time" value={f.startsAt.slice(11)} disabled={!f.startsAt} onChange={(e) => set('startsAt', f.startsAt.slice(0, 10) + (e.target.value ? `T${e.target.value}` : ''))} />
        {time('campaignFrom', 'Gründungskampagne ab', 'Leer: ab sofort.')}
        {time('campaignTo', 'Gründungskampagne bis', 'Leer: bis zur Öffnung der Community.')}
        {time('rewardsAt', 'Auszeichnungen ab', 'Leer: mit der Öffnung. Nie davor.')}
        <Field label="Höchstzahl Vorregistrierungen" type="number" min={0} value={String(f.limitTotal)} onChange={(e) => set('limitTotal', Number(e.target.value))} hint="0: ohne Grenze." />
        <Field label="Höchstzahl am Tag" type="number" min={0} value={String(f.limitDay)} onChange={(e) => set('limitDay', Number(e.target.value))} hint={`0: richtet sich nach dem Mailtarif. Zurzeit ${d.dayLimit ? num(d.dayLimit) : 'ohne Grenze'}${d.mailLimit ? ` bei ${num(d.mailLimit)} Mails am Tag` : ''}.`} />
      </div>
      <Toggle id="launch-countdown" checked={f.countdown} onChange={(v) => set('countdown', v)} label="Countdown zeigen" description="Zählt auf der Startseite bis zum geplanten Start." />
      <h3 className="field-label">Auf der Startseite als „kommt später“ zeigen</h3>
      <div className="chips">
        {LAUNCH_FEATURE_IDS.filter((x) => !forced.includes(x)).map((x) => (
          <Chip key={x} selected={f.later.includes(x)} onClick={() => set('later', f.later.includes(x) ? f.later.filter((y) => y !== x) : [...f.later, x])}>
            {LAUNCH_FEATURES[x].name}
          </Chip>
        ))}
      </div>
      <p className="hint">{forced.length ? `Ohnehin so gezeigt, weil ausgeschaltet: ${forced.map((x) => LAUNCH_FEATURES[x].name).join(', ')}. ` : ''}Module selbst schaltest du unter Betrieb.</p>
      <Button disabled={!Object.keys(patch).length} onClick={() => onAsk({ title: 'Einstellungen speichern', action: 'Speichern', text: 'Gilt sofort für die Startseite und alle weiteren Vorregistrierungen.', run: (r) => put(patch, r) })}>
        Einstellungen speichern
      </Button>
    </section>
  );
}

function Campaign({ d }: { d: Desk }) {
  const f = d.figures;
  const rest = (n: number | null) => (n === null ? [{ name: 'Weitere, zu klein zum Zeigen', n: null }] : n ? [{ name: 'Weitere', n }] : []);
  const visits = f.visits.reduce((s, x) => s + x.n, 0);
  return (
    <>
      <div className="ops-grid">
        <Card label="Aufrufe der Startseite" value={num(visits)} note={`30 Tage. ${num(f.opened)} öffneten das Formular`} />
        <Card label="Vorregistriert" value={num(f.registered)} note={d.settings.limitTotal ? `von höchstens ${num(d.settings.limitTotal)}` : undefined} />
        <Card label="E-Mail bestätigt" value={num(f.confirmed)} note={`${num(f.registered - f.confirmed)} noch offen`} />
        <Card label="Warten auf Zugang" value={num(f.waiting)} note={`${num(f.released)} freigegeben`} />
        <Card label="Gründungsmitglieder" value={num(f.founders)} note={`${num(f.granted)} schon ausgezeichnet`} />
        <Card label="Newsletter bestätigt" value={num(f.newsletter)} />
        <Card label="Mails" value={num(f.mail.waiting)} note={`warten auf Versand, ${num(f.mail.failed)} nicht zugestellt`} />
      </div>
      <p className="hint">Aufrufe sind keine Personen: gezählt wird ohne Cookies und ohne Wiedererkennung. Kampagne: {d.view.founding ? 'läuft' : 'läuft nicht'}.</p>
      <div className="figure-grid">
        <section>
          <h2>Verlauf</h2>
          <Course label="Vorregistrierungen am Tag" points={f.course.map((x) => ({ x: day(x.day), y: x.registered }))} />
          <Course label="Aufrufe der Startseite am Tag" points={f.visits.map((x) => ({ x: day(x.day), y: x.n }))} />
        </section>
        <section>
          <h2>Regionen</h2>
          <Bars rows={[...f.regions.items, ...rest(f.regions.rest)]} />
          <p className="hint">Freiwillige Angabe. Ohne Angabe: {f.withoutRegion === null ? 'zu wenige zum Zeigen' : num(f.withoutRegion)}.</p>
        </section>
        <section>
          <h2>Interessen</h2>
          <Bars rows={[...f.interests.items.map((x) => ({ ...x, name: INTEREST_LABEL[x.name as Interest] ?? x.name })), ...rest(f.interests.rest)]} />
        </section>
      </div>
    </>
  );
}

const STATE = { campaign: 'gehört durch die Kampagne dazu', operator: 'von euch aufgenommen', excluded: 'von euch ausgenommen' };
function Founders({ manage }: { manage: boolean }) {
  const { data, state, reload } = useList(() => get<Founder[]>('/founders'));
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<{ f: Founder; on: boolean } | null>(null);
  if (!data) return state;
  const list = data.filter((f) => f.nick.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <>
      <p className="hint">Wer sich in der Kampagne vorregistriert und die Adresse bestätigt, gehört von selbst dazu. Über Konten von früher entscheidest du hier. Vergeben wird einmal, zur Öffnung der Community. Zurücknehmen lässt sich eine vergebene Auszeichnung im Konto der Person.</p>
      <Field label="Suchen" value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="blocklist">
        {list.map((f) => {
          const on = f.founding === 'campaign' || f.founding === 'operator';
          return (
            <li key={f.id}>
              <span>
                <strong>{f.nick}</strong> {f.founding && `· ${STATE[f.founding]}`}
                <br />
                <small className="hint">
                  {f.preregistered ? 'Vorregistriert' : 'Mit Einladung'} am {dateTime(f.createdAt)}
                  {f.confirmed ? '' : ' · Adresse nicht bestätigt'}
                  {f.waiting ? ' · wartet' : ''}
                  {f.grantedAt ? ` · ausgezeichnet am ${dateTime(f.grantedAt)}` : ''}
                </small>
              </span>
              {manage && !f.grantedAt && (
                <Button size="sm" variant="ghost" onClick={() => setOpen({ f, on: !on })}>
                  {on ? 'Ausnehmen' : 'Aufnehmen'}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {!list.length && <p className="hint">Kein Konto gefunden.</p>}
      {open && (
        <ReasonSheet
          title={`${open.f.nick} ${open.on ? 'als Gründungsmitglied aufnehmen' : 'ausnehmen'}`}
          action={open.on ? 'Aufnehmen' : 'Ausnehmen'}
          onSubmit={async (reason) => {
            const done = await ok(() => api('PUT', `/council/launch/founders/${open.f.id}`, { on: open.on, reason }));
            await reload();
            return done;
          }}
          onClose={() => setOpen(null)}
        >
          <p className="hint">Es geht um Titel, Siegel, Rahmen und Namensfarbe. Rechte sind damit nicht verbunden.</p>
        </ReasonSheet>
      )}
    </>
  );
}
