import { useCallback, useEffect, useState } from 'react';
import { SignalIcon } from '../../../design/icons';
import { ExternalLink, MapPin } from '../../../design/icons/more';
import { SIGNAL_KIND, SIGNAL_KINDS, signalLabel, signalProblem, type SignalInput, type SignalItem, type SignalKind, type SignalRegion } from '../../../domain/signal';
import type { Id, PublicProfile } from '../../../domain/types';
import { toast, upsertProfiles, useApp } from '../../../state/core';
import { latest } from '../../../state/latest';
import { ui } from '../../../state/ui';
import { Button, EmptyState } from '../../../design/components/primitives';
import { Sheet } from '../../../design/components/Sheet';
import { attempt } from '../actions';
import { api } from '../client';
import { Nick, ReasonSheet, useList } from './councilParts';
import { dateTime } from './form';

/** Signal (module, off by default): what members read, and the desk of the editorial team. */

const REGION_KEY = 'onyviq.signal.region';
const readRegion = () => {
  try {
    return localStorage.getItem(REGION_KEY) ?? '';
  } catch {
    return '';
  }
};

interface Feed {
  regions: SignalRegion[];
  items: SignalItem[];
  more: boolean;
}

export function SignalScreen() {
  // The chosen region stays on this device. The server only sees the filter of a request and does not store it.
  const [region, setRegion] = useState(readRegion);
  const [kind, setKind] = useState<SignalKind | ''>('');
  const [data, setData] = useState<Feed | null>(null);
  const [failed, setFailed] = useState(false);
  const [newest] = useState(latest);
  const load = useCallback(
    async (before?: number) => {
      const current = newest();
      const q = new URLSearchParams({ ...(region ? { region } : {}), ...(kind ? { kind } : {}), ...(before ? { before: String(before) } : {}) });
      const r = await attempt(() => api<Feed>('GET', `/signal?${q}`));
      if (!current()) return;
      setFailed(!r);
      if (r) setData((old) => (before && old ? { ...r, items: [...old.items, ...r.items] } : r));
    },
    [region, kind, newest],
  );
  useEffect(() => {
    void load();
    let t: ReturnType<typeof setTimeout>;
    const changed = () => {
      clearTimeout(t);
      t = setTimeout(() => void load(), Math.random() * 8000);
    };
    window.addEventListener('onyviq:signal', changed);
    return () => {
      clearTimeout(t);
      window.removeEventListener('onyviq:signal', changed);
    };
  }, [load]);
  return (
    <div className="screen screen--page">
      <div className="page">
        <header className="page-head page-head--council">
          <div>
            <h1 className="page-head__title display">Signal</h1>
            <p className="page-head__sub">Regionale Informationen mit Quelle, geprüft von zwei Personen.</p>
          </div>
        </header>
        <div className="toolbar">
          {!!data?.regions.length && (
            <select
              className="input input--sm"
              aria-label="Region"
              value={region}
              onChange={(e) => {
                setRegion(e.target.value);
                try {
                  localStorage.setItem(REGION_KEY, e.target.value);
                } catch {
                  /* storage unavailable: the choice lasts until the app is closed */
                }
              }}
            >
              <option value="">Alle Regionen</option>
              {data.regions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          )}
          <select className="input input--sm" aria-label="Art" value={kind} onChange={(e) => setKind(e.target.value as SignalKind | '')}>
            <option value="">Alles</option>
            {SIGNAL_KINDS.map((k) => (
              <option key={k} value={k}>
                {SIGNAL_KIND[k].label}
              </option>
            ))}
          </select>
        </div>
        {failed && !data ? (
          <EmptyState title="Nicht geladen" action={<Button onClick={() => void load()}>Erneut versuchen</Button>}>
            Signal konnte nicht geladen werden.
          </EmptyState>
        ) : !data ? (
          <p className="hint" role="status">
            Wird geladen …
          </p>
        ) : !data.items.length ? (
          <EmptyState icon={<SignalIcon size={22} />} title="Gerade nichts Neues">
            Hier erscheinen nur geprüfte Einträge. Bei Gefahr informieren dich Behörden und die offiziellen Warndienste, nicht ONYVIQ.
          </EmptyState>
        ) : (
          <ul className="cards">
            {data.items.map((i) => (
              <Item key={i.id} i={i} region={data.regions.find((r) => r.id === i.region)?.name} />
            ))}
          </ul>
        )}
        {data?.more && (
          <Button variant="ghost" onClick={() => void load(data.items.at(-1)!.publishedAt)}>
            Ältere Einträge
          </Button>
        )}
      </div>
    </div>
  );
}

function Item({ i, region, children }: { i: SignalItem; region?: string; children?: React.ReactNode }) {
  return (
    <li className="sanction signal-item">
      <p className="hint num">
        <strong>{signalLabel(i)}</strong>
        {region && ` · ${region}`}
        {i.publishedAt && ` · ${dateTime(i.publishedAt)}`}
      </p>
      <h2>{i.title}</h2>
      {i.body && <p className="signal-item__body">{i.body}</p>}
      {(i.place || i.startsAt || i.expiresAt) && (
        <p className="hint num">
          {i.place && (
            <>
              <MapPin size={13} aria-hidden="true" /> {i.place}{' '}
            </>
          )}
          {i.startsAt && `ab ${dateTime(i.startsAt)} `}
          {i.expiresAt && `bis ${dateTime(i.expiresAt)}`}
        </p>
      )}
      {i.correction && (
        <p className="hint">
          {i.status === 'retracted' ? 'Zurückgezogen' : 'Korrektur'}: {i.correction}
        </p>
      )}
      {i.sources.length > 0 && (
        <p className="hint">
          Quelle:{' '}
          {i.sources.map((s, n) => (
            <span key={n}>
              {n > 0 && ', '}
              {s.url ? (
                <button className="text-link" onClick={() => ui.openLink(s.url!)}>
                  {s.name} <ExternalLink size={12} aria-hidden="true" />
                </button>
              ) : (
                s.name
              )}
            </span>
          ))}
        </p>
      )}
      {children}
    </li>
  );
}

/* -------------------------------------------------------------------- desk */

interface Desk {
  items: SignalItem[];
  regions: SignalRegion[];
  publish: boolean;
  people: PublicProfile[];
}
type Step = 'submit' | 'publish' | 'return' | 'correct' | 'retract' | 'discard';
const STATUS: Record<SignalItem['status'], string> = { draft: 'Entwurf', review: 'Zur Prüfung', published: 'Veröffentlicht', corrected: 'Korrigiert', retracted: 'Zurückgezogen' };

const loadDesk = async () => {
  const d = await attempt(() => api<Desk>('GET', '/signal/desk'));
  if (d) upsertProfiles(d.people.filter((p) => p.id !== useApp.getState().me?.id));
  return d;
};

export function SignalDesk() {
  const { data, state, reload } = useList(loadDesk);
  const me = useApp((s) => s.me?.id);
  const [edit, setEdit] = useState<SignalItem | 'new' | null>(null);
  const [ask, setAsk] = useState<{ i: SignalItem; step: 'return' | 'correct' | 'retract' } | null>(null);
  const [body, setBody] = useState('');
  const [regions, setRegions] = useState<string | null>(null);
  if (!data) return state;
  const go = async (id: Id, step: Step, more = {}) => {
    const ok = !!(await attempt(() => api('POST', `/signal/items/${id}/step`, { step, ...more })));
    if (ok) toast(step === 'submit' ? 'Zur Prüfung gegeben' : step === 'publish' ? 'Veröffentlicht' : 'Gespeichert', 'positive');
    await reload();
    return ok;
  };
  return (
    <>
      <p className="hint">Zwei Personen für jeden Eintrag: Wer schreibt, veröffentlicht nicht selbst. Übernimm keine fremden Texte, sondern fasse zusammen und nenne die Quelle.</p>
      <div className="row-wrap">
        <Button variant="primary" onClick={() => setEdit('new')}>
          Eintrag schreiben
        </Button>
        {data.publish && (
          <Button variant="ghost" onClick={() => setRegions(data.regions.map((r) => r.name).join('\n'))}>
            Regionen
          </Button>
        )}
      </div>
      {!data.items.length && <p className="hint">Noch keine Einträge.</p>}
      <ul className="cards">
        {data.items.map((i) => {
          const own = i.authorId === me;
          const live = i.status === 'published' || i.status === 'corrected';
          return (
            <Item key={i.id} i={i} region={data.regions.find((r) => r.id === i.region)?.name}>
              <p className="hint">
                {STATUS[i.status]} · geschrieben von {own ? 'dir' : <Nick id={i.authorId ?? ''} />}
                {i.reviewNote && ` · zurückgegeben: ${i.reviewNote}`}
              </p>
              <div className="row-end">
                {own && (i.status === 'draft' || i.status === 'review') && (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => void go(i.id, 'discard')}>
                      Verwerfen
                    </Button>
                    <Button size="sm" onClick={() => setEdit(i)}>
                      Bearbeiten
                    </Button>
                  </>
                )}
                {own && i.status === 'draft' && (
                  <Button size="sm" variant="primary" onClick={() => void go(i.id, 'submit')}>
                    Zur Prüfung
                  </Button>
                )}
                {!own && i.status === 'review' && (
                  <>
                    <Button size="sm" onClick={() => setAsk({ i, step: 'return' })}>
                      Zurückgeben
                    </Button>
                    {data.publish && (
                      <Button size="sm" variant="primary" onClick={() => void go(i.id, 'publish')}>
                        Veröffentlichen
                      </Button>
                    )}
                  </>
                )}
                {data.publish && live && (
                  <>
                    <Button size="sm" onClick={() => setAsk({ i, step: 'retract' })}>
                      Zurückziehen
                    </Button>
                    {!own && (
                      <Button size="sm" onClick={() => (setBody(i.body), setAsk({ i, step: 'correct' }))}>
                        Korrigieren
                      </Button>
                    )}
                  </>
                )}
              </div>
            </Item>
          );
        })}
      </ul>
      {edit && <Editor item={edit === 'new' ? undefined : edit} regions={data.regions} onClose={() => setEdit(null)} onSaved={reload} />}
      {ask && (
        <ReasonSheet title={ask.step === 'return' ? 'Zurückgeben' : ask.step === 'correct' ? 'Korrigieren' : 'Zurückziehen'} action="Speichern" danger={ask.step === 'retract'} onSubmit={(reason) => go(ask.i.id, ask.step, { reason, ...(ask.step === 'correct' ? { body } : {}) })} onClose={() => setAsk(null)}>
          {ask.step !== 'return' && <p className="hint">Die Begründung sehen alle.</p>}
          {ask.step === 'correct' && (
            <label className="field">
              <span className="field-label">Neuer Text</span>
              <textarea className="input input--area" value={body} maxLength={4000} onChange={(e) => setBody(e.target.value)} />
            </label>
          )}
        </ReasonSheet>
      )}
      {regions !== null && (
        <Sheet open onClose={() => setRegions(null)} kind="dialog" size="sm" title="Regionen" subtitle="Eine je Zeile, in der gewünschten Reihenfolge.">
          <form
            className="reg-form"
            onSubmit={async (e) => {
              e.preventDefault();
              const names = [...new Set(regions.split('\n').map((x) => x.trim()).filter(Boolean))];
              const slug = (s: string) => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
              const list = names.map((name) => ({ id: data.regions.find((r) => r.name === name)?.id ?? slug(name), name }));
              if (!(await attempt(() => api('PUT', '/signal/regions', { regions: list })))) return;
              setRegions(null);
              await reload();
            }}
          >
            <textarea className="input input--area" aria-label="Regionen" value={regions} onChange={(e) => setRegions(e.target.value)} />
            <Button variant="primary" block type="submit">
              Speichern
            </Button>
          </form>
        </Sheet>
      )}
    </>
  );
}

const local = (t?: number) => (t ? new Date(t - new Date(t).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '');
const stamp = (s: string) => (s ? new Date(s).getTime() : undefined);

function Editor({ item, regions, onClose, onSaved }: { item?: SignalItem; regions: SignalRegion[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const [f, setF] = useState<SignalInput>({ kind: item?.kind ?? 'report', title: item?.title ?? '', body: item?.body ?? '', region: item?.region, place: item?.place, sources: item?.sources.length ? item.sources : [{ name: '' }], startsAt: item?.startsAt, expiresAt: item?.expiresAt });
  const [busy, setBusy] = useState(false);
  const put = (p: Partial<SignalInput>) => setF((x) => ({ ...x, ...p }));
  const source = f.sources[0] ?? { name: '' };
  const problem = signalProblem(f);
  return (
    <Sheet open onClose={onClose} title={item ? 'Eintrag bearbeiten' : 'Eintrag schreiben'} size="lg" initialFocus="select">
      <form
        className="reg-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const send = { ...f, place: f.place?.trim() || undefined, sources: f.sources.filter((s) => s.name.trim()).map((s) => ({ name: s.name.trim(), url: s.url?.trim() || undefined })) };
          const ok = await attempt(() => (item ? api('PUT', `/signal/items/${item.id}`, send) : api('POST', '/signal/items', send)));
          setBusy(false);
          if (!ok) return;
          await onSaved();
          onClose();
        }}
      >
        <label className="field">
          <span className="field-label">Art</span>
          <select className="input" value={f.kind} onChange={(e) => put({ kind: e.target.value as SignalKind })}>
            {SIGNAL_KINDS.map((k) => (
              <option key={k} value={k}>
                {SIGNAL_KIND[k].label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Titel</span>
          <input className="input" value={f.title} maxLength={120} onChange={(e) => put({ title: e.target.value })} />
        </label>
        <label className="field">
          <span className="field-label">Text</span>
          <textarea className="input input--area" value={f.body} maxLength={4000} onChange={(e) => put({ body: e.target.value })} />
        </label>
        <label className="field">
          <span className="field-label">Region</span>
          <select className="input" value={f.region ?? ''} onChange={(e) => put({ region: e.target.value || undefined })}>
            <option value="">Für alle</option>
            {regions.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Ort (freiwillig)</span>
          <input className="input" value={f.place ?? ''} maxLength={80} onChange={(e) => put({ place: e.target.value })} />
        </label>
        <label className="field">
          <span className="field-label">Quelle{SIGNAL_KIND[f.kind].needsSource ? '' : ' (freiwillig)'}</span>
          <input className="input" value={source.name} maxLength={80} onChange={(e) => put({ sources: [{ ...source, name: e.target.value }, ...f.sources.slice(1)] })} />
        </label>
        <label className="field">
          <span className="field-label">Adresse der Quelle (freiwillig)</span>
          <input className="input" type="url" placeholder="https://" value={source.url ?? ''} onChange={(e) => put({ sources: [{ ...source, url: e.target.value || undefined }, ...f.sources.slice(1)] })} />
        </label>
        <label className="field">
          <span className="field-label">Beginn (freiwillig)</span>
          <input className="input" type="datetime-local" value={local(f.startsAt)} onChange={(e) => put({ startsAt: stamp(e.target.value) })} />
        </label>
        <label className="field">
          <span className="field-label">Gilt bis{SIGNAL_KIND[f.kind].needsEnd ? '' : ' (freiwillig)'}</span>
          <input className="input" type="datetime-local" value={local(f.expiresAt)} onChange={(e) => put({ expiresAt: stamp(e.target.value) })} />
        </label>
        {problem && f.title && <p className="hint">Vor der Prüfung noch offen: {problem}</p>}
        <Button variant="primary" block type="submit" disabled={busy || f.title.trim().length < 5 || !f.body.trim()}>
          Entwurf speichern
        </Button>
      </form>
    </Sheet>
  );
}
