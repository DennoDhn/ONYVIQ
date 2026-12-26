import { useEffect, useRef, useState } from 'react';
import { Check, Info, Timer, TrafficIcon, type Icon } from '../../../design/icons';
import { Flag, Plus, RoadworksIcon, ShieldBan, TransitIcon, Warning, Zap } from '../../../design/icons/more';
import { CONFIRMATIONS, TRAFFIC, TRAFFIC_KINDS, type TrafficKind, type TrafficReport } from '../../../domain/traffic';
import { toast, useApp } from '../../../state/store';
import { permit } from '../../../state/core';
import { ui } from '../../../state/ui';
import { Button, EmptyState, IconButton } from '../../../design/components/primitives';
import { Sheet } from '../../../design/components/Sheet';
import { companion } from '../companion';
import { Field, Problem, useSubmit } from './form';
import { ago, Head, regionName, RegionSelect, time, useLive, when } from './mineParts';

const KIND_ICON: Record<TrafficKind, Icon> = { jam: TrafficIcon, hazard: Warning, closure: ShieldBan, roadworks: RoadworksIcon, transit: TransitIcon, disruption: Zap, notice: Info };
export function TrafficKindIcon({ kind, size = 22 }: { kind: TrafficKind; size?: number }) {
  const K = KIND_ICON[kind];
  return <K size={size} />;
}

/** What members see on the road, and what the team enters from a public source. The two never look alike. */
export function VerkehrScreen({ detail }: { detail?: string }) {
  const [list, setList] = useState<TrafficReport[] | null>(null);
  const [region, setRegion] = useState<string | null>(null);
  const [kind, setKind] = useState<TrafficKind | ''>('');
  const [writing, setWriting] = useState(false);
  const [failed, setFailed] = useState(false);
  const first = useRef(true);
  const load = async () => {
    // Opened from a notice: that report is wanted, wherever it is.
    let r = await companion.traffic({ region: region ?? undefined, kind: kind || undefined });
    if (r && first.current && r.region && !detail) {
      first.current = false;
      setRegion(r.region);
      r = await companion.traffic({ region: r.region, kind: kind || undefined });
    }
    first.current = false;
    setFailed(!r);
    if (r) setList(r.reports);
  };
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [region, kind]);
  useLive('traffic', load);
  // Each report ends by itself, also on a page that stays open.
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const shown = list?.filter((r) => r.expiresAt > now);
  return (
    <div className="screen screen--page">
      <div className="page">
        <Head
          title="Verkehr"
          aside={
            <Button variant="primary" size="sm" icon={<Plus size={16} />} onClick={() => setWriting(true)}>
              Melden
            </Button>
          }
        />
        <div className="filters">
          <RegionSelect value={region ?? ''} onChange={setRegion} />
          <select className="input" aria-label="Art" value={kind} onChange={(e) => setKind(e.target.value as TrafficKind | '')}>
            <option value="">Alle Arten</option>
            {TRAFFIC_KINDS.map((k) => (
              <option key={k} value={k}>
                {TRAFFIC[k].label}
              </option>
            ))}
          </select>
        </div>
        <p className="hint">Beobachtungen von Mitgliedern sind nicht geprüft und enden von selbst. ONYVIQ zeigt keine automatischen Verkehrsdaten. Bitte nicht während der Fahrt bedienen.</p>
        {failed && !list && <EmptyState title="Nicht geladen" action={<Button onClick={() => void load()}>Erneut versuchen</Button>} />}
        {shown && !shown.length && (
          <EmptyState icon={<TrafficIcon size={24} />} title="Keine Meldungen">
            {region ? `Aus ${regionName(region)} liegt gerade nichts vor.` : 'Gerade liegt nichts vor.'} Das heißt nicht, dass überall freie Fahrt ist.
          </EmptyState>
        )}
        {shown && (
          <ul className="entries">
            {shown.map((r) => (
              <Report key={r.id} r={r} focus={r.id === detail} now={now} onChange={() => void load()} />
            ))}
          </ul>
        )}
      </div>
      {writing && <TrafficForm region={region ?? ''} onClose={() => setWriting(false)} onSent={() => void load()} />}
    </div>
  );
}

function Report({ r, focus, now, onChange }: { r: TrafficReport; focus: boolean; now: number; onChange: () => void }) {
  const official = r.source === 'official';
  const el = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (focus) el.current?.scrollIntoView({ block: 'center' });
  }, [focus]);
  const vote = async (still: boolean) => {
    if (await companion.voteTraffic(r.id, still)) {
      toast(still ? 'Danke, bestätigt' : 'Danke für den Hinweis');
      onChange();
    }
  };
  return (
    <li ref={el} className={`entry ${official ? 'entry--official' : ''} ${focus ? 'is-focus' : ''}`}>
      <span className="entry__icon">
        <TrafficKindIcon kind={r.kind} size={24} />
      </span>
      <h2>{r.place}</h2>
      <span className="entry__meta">
        <span>{TRAFFIC[r.kind].label}</span>
        <span>{regionName(r.region)}</span>
        <time dateTime={new Date(r.updatedAt).toISOString()}>{ago(r.updatedAt, now)}</time>
      </span>
      {r.details && <p>{r.details}</p>}
      <span className="entry__meta">
        {official ? (
          <>
            <span className="mark">Amtliche Quelle</span>
            <a href={r.sourceUrl} onClick={(e) => (e.preventDefault(), ui.openLink(r.sourceUrl))}>
              {r.sourceName}
            </a>
          </>
        ) : (
          <span>
            Von einem Mitglied
            {r.still >= CONFIRMATIONS ? `, von ${r.still} bestätigt` : r.still ? ', einmal bestätigt' : ', noch nicht bestätigt'}
          </span>
        )}
        <span className="num">
          <Timer size={13} aria-hidden="true" /> bis {r.expiresAt - now < 86_400_000 ? time(r.expiresAt) : when(r.expiresAt, now)}
        </span>
      </span>
      {!official && (
        <span className="entry__acts">
          {r.own ? (
            <Button size="sm" onClick={() => void vote(false)}>
              Ist vorbei
            </Button>
          ) : (
            <>
              <Button size="sm" aria-pressed={r.mine === true} icon={r.mine === true ? <Check size={14} /> : undefined} onClick={() => void vote(true)}>
                Stimmt noch
              </Button>
              <Button size="sm" variant="ghost" aria-pressed={r.mine === false} icon={r.mine === false ? <Check size={14} /> : undefined} onClick={() => void vote(false)}>
                Ist vorbei
              </Button>
              <IconButton size="sm" label="Meldung beanstanden" icon={<Flag size={16} />} onClick={() => ui.openReport({ object: { type: 'traffic', id: r.id, name: r.place } })} />
            </>
          )}
        </span>
      )}
    </li>
  );
}

export function TrafficForm({ region, onClose, onSent, official: only }: { region: string; onClose: () => void; onSent: () => void; official?: boolean }) {
  const team = useApp(() => permit('traffic.manage').allowed);
  const [f, setF] = useState({ kind: 'jam' as TrafficKind, region, place: '', details: '' });
  const [official, setOfficial] = useState(!!only);
  const [src, setSrc] = useState({ name: '', url: 'https://', hours: 24 });
  const { busy, failure, run } = useSubmit();
  return (
    <Sheet open onClose={onClose} title={official ? 'Amtliche Meldung eintragen' : 'Verkehr melden'} subtitle={official ? 'Nur mit Quelle, die jede Person nachlesen kann.' : 'Nur, was du selbst gesehen hast. Bitte nicht während der Fahrt.'}>
      <form
        className="reg-form"
        onSubmit={async (e) => {
          e.preventDefault();
          let joined = false;
          if (!(await run(async () => (joined = !!(await companion.reportTraffic({ ...f, official: official ? src : undefined })).joined)))) return;
          toast(joined ? 'Das wurde schon gemeldet. Deine Bestätigung zählt mit.' : 'Danke, gemeldet', 'positive');
          onSent();
          onClose();
        }}
      >
        {team && !only && (
          <label className="reg-check">
            <input type="checkbox" checked={official} onChange={(e) => setOfficial(e.target.checked)} />
            <span>Als Team aus einer amtlichen Quelle eintragen</span>
          </label>
        )}
        <div className="two">
          <label className="field">
            <span className="field-label">Art</span>
            <select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as TrafficKind })}>
              {TRAFFIC_KINDS.map((k) => (
                <option key={k} value={k}>
                  {TRAFFIC[k].label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Region</span>
            <RegionSelect id="tr-region" any="Bitte wählen" value={f.region} onChange={(v) => setF({ ...f, region: v })} />
          </label>
        </div>
        <Field label="Wo?" placeholder="A7, Rendsburg Richtung Norden" maxLength={80} value={f.place} onChange={(e) => setF({ ...f, place: e.target.value })} error={failure?.fields.place} />
        <Field label="Was ist los? (freiwillig)" maxLength={400} value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} hint="Keine Kennzeichen und keine Namen." />
        {official && (
          <>
            <Field label="Quelle" placeholder="Zum Beispiel: Autobahn GmbH" maxLength={80} value={src.name} onChange={(e) => setSrc({ ...src, name: e.target.value })} />
            <Field label="Adresse der Quelle" type="url" value={src.url} onChange={(e) => setSrc({ ...src, url: e.target.value })} />
            <Field label="Gilt für Stunden" type="number" min={1} max={TRAFFIC[f.kind].max} value={src.hours} onChange={(e) => setSrc({ ...src, hours: Number(e.target.value) })} />
          </>
        )}
        {failure?.fields.region && <p className="hint is-error">{failure.fields.region}</p>}
        <Problem failure={failure} />
        <Button variant="primary" block type="submit" disabled={busy || !f.region || f.place.trim().length < 3 || (official && (src.name.trim().length < 3 || !/^https:\/\/.{4}/.test(src.url)))}>
          {official ? 'Eintragen' : 'Melden'}
        </Button>
        {!official && <p className="hint">Endet nach etwa {TRAFFIC[f.kind].hours === 1 ? 'einer Stunde' : `${TRAFFIC[f.kind].hours} Stunden`}, wenn niemand sie bestätigt.</p>}
      </form>
    </Sheet>
  );
}
