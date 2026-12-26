import { useCallback, useEffect, useRef, useState } from 'react';
import { MarketIcon, PrivateChat, Search } from '../../../design/icons';
import { AdsIcon, Flag, Plus } from '../../../design/icons/more';
import { AD_CATEGORIES, LISTING_DAYS, LISTING_KIND, LISTING_STATUS, MARKET_CATEGORIES, type Listing, type ListingKind } from '../../../domain/market';
import { toast, useApp } from '../../../state/store';
import { ui } from '../../../state/ui';
import { Button, EmptyState, IconButton } from '../../../design/components/primitives';
import { Sheet } from '../../../design/components/Sheet';
import { companion, type ListingInput } from '../companion';
import { Nick } from './councilParts';
import { Field, Problem, useSubmit } from './form';
import { Head, regionName, RegionSelect, Tabs, when } from './mineParts';

type Show = 'market' | 'ads' | 'own';

/** Things from member to member. Advertising has its own tab, always says so, and never appears in a chat. */
export function MarktScreen({ detail }: { detail?: string }) {
  const ads = useApp((s) => s.features.ads);
  const [show, setShow] = useState<Show>(detail === 'anzeigen' && ads ? 'ads' : 'market');
  const [f, setF] = useState({ kind: '', category: '', region: '', q: '' });
  const [q, setQ] = useState('');
  const [list, setList] = useState<Listing[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [more, setMore] = useState(false);
  const [form, setForm] = useState<Listing | 'new' | null>(null);
  const PAGE = 40;
  const load = useCallback(async () => {
    const l = await companion.market({ show, ...(show === 'own' ? {} : { ...f, q: f.q.length > 1 ? f.q : '' }) });
    setFailed(!l);
    if (l) setList(l);
    setMore(show !== 'own' && l?.length === PAGE);
  }, [show, f]);
  useEffect(() => {
    setList(null);
    void load();
  }, [load]);
  useEffect(() => {
    const t = setTimeout(() => setF((x) => (x.q === q.trim() ? x : { ...x, q: q.trim() })), 350);
    return () => clearTimeout(t);
  }, [q]);
  const categories = show === 'ads' ? AD_CATEGORIES : MARKET_CATEGORIES;
  return (
    <div className="screen screen--page">
      <div className="page">
        <Head
          title="Marktplatz"
          aside={
            <Button variant="primary" size="sm" icon={<Plus size={16} />} onClick={() => setForm('new')}>
              Eintragen
            </Button>
          }
        />
        <Tabs
          label="Marktplatz"
          value={show}
          onChange={(s) => (setF({ ...f, category: '', kind: '' }), setShow(s))}
          options={[{ value: 'market' as Show, label: 'Von Mitgliedern' }, ...(ads ? [{ value: 'ads' as Show, label: 'Anzeigen' }] : []), { value: 'own' as Show, label: 'Meine' }]}
        />
        {show !== 'own' && (
          <div className="filters">
            <input className="input" type="search" aria-label="Suchen" placeholder="Suchen" maxLength={60} value={q} onChange={(e) => setQ(e.target.value)} />
            {show === 'market' && (
              <select className="input" aria-label="Art" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
                <option value="">Angebote und Gesuche</option>
                <option value="offer">Angebote</option>
                <option value="request">Gesuche</option>
              </select>
            )}
            <select className="input" aria-label="Kategorie" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
              <option value="">Alle Kategorien</option>
              {Object.entries(categories).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
            <RegionSelect value={f.region} onChange={(region) => setF({ ...f, region })} />
          </div>
        )}
        <p className="hint">
          {show === 'ads'
            ? 'Bezahlte oder gewerbliche Inhalte. Sie werden nur nach Region und Kategorie sortiert, nie nach deinem Verhalten.'
            : show === 'market'
              ? 'ONYVIQ vermittelt nur den Kontakt. Es gibt keine Zahlung über ONYVIQ. Trefft euch an einem belebten Ort und zahlt nichts im Voraus.'
              : 'Deine Einträge und ihr Stand.'}
        </p>
        {failed && !list && <EmptyState title="Nicht geladen" action={<Button onClick={() => void load()}>Erneut versuchen</Button>} />}
        {!list && !failed && (
          <p className="hint" role="status">
            Wird geladen …
          </p>
        )}
        {list && !list.length && (
          <EmptyState icon={f.q ? <Search size={24} /> : show === 'ads' ? <AdsIcon size={24} /> : <MarketIcon size={24} />} title={f.q || f.category || f.region || f.kind ? 'Nichts gefunden' : 'Noch keine Einträge'}>
            {show === 'own' ? 'Biete etwas an oder such danach.' : undefined}
          </EmptyState>
        )}
        {list && (
          <ul className="entries">
            {list.map((l) => (
              <Entry key={l.id} l={l} focus={l.id === detail} onChange={() => void load()} onEdit={() => setForm(l)} />
            ))}
          </ul>
        )}
        {more && (
          <Button
            block
            variant="ghost"
            onClick={async () => {
              const next = await companion.market({ show, ...f, before: list!.at(-1)!.startsAt });
              if (!next) return;
              setList([...list!, ...next]);
              setMore(next.length === PAGE);
            }}
          >
            Weitere laden
          </Button>
        )}
      </div>
      {form && <ListingForm old={form === 'new' ? undefined : form} ads={!!ads} onClose={() => setForm(null)} onSent={() => (show === 'own' ? void load() : setShow('own'))} />}
    </div>
  );
}

function Entry({ l, focus, onChange, onEdit }: { l: Listing; focus: boolean; onChange: () => void; onEdit: () => void }) {
  const [open, setOpen] = useState(focus);
  const el = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (focus) el.current?.scrollIntoView({ block: 'center' });
  }, [focus]);
  const act = async (a: 'pause' | 'resume' | 'extend' | 'end', said: string) => {
    if (!(await companion.manageListing(l.id, a))) return;
    toast(said);
    onChange();
  };
  const long = l.body.length > 220;
  const ad = l.kind === 'ad';
  return (
    <li ref={el} className={`entry ${focus ? 'is-focus' : ''}`}>
      <span className="entry__icon">{ad ? <AdsIcon size={24} /> : <MarketIcon size={24} />}</span>
      <div>
        <h2>{l.title}</h2>
        <span className="entry__meta">
          <span className={`mark ${ad ? 'mark--ad' : ''}`}>{LISTING_KIND[l.kind]}</span>
          {l.price && <span className="price">{l.price}</span>}
          <span>{(ad ? AD_CATEGORIES : MARKET_CATEGORIES)[l.category]}</span>
          <span>{[l.city, regionName(l.region)].filter(Boolean).join(', ')}</span>
        </span>
      </div>
      <p>
        {long && !open ? `${l.body.slice(0, 200).trimEnd()} … ` : l.body}
        {long && !open && (
          <button className="text-link" onClick={() => setOpen(true)}>
            Mehr
          </button>
        )}
      </p>
      <span className="entry__meta">
        {l.provider && <span>{ad ? `Anzeige von ${l.provider}` : l.provider}</span>}
        {!ad && !l.own && l.authorId && (
          <button className="text-link" onClick={() => ui.openProfile(l.authorId!)}>
            <Nick id={l.authorId} />
          </button>
        )}
        {l.link && (
          <a href={l.link} rel="sponsored" onClick={(e) => (e.preventDefault(), ui.openLink(l.link))}>
            {ad ? 'Zur Seite des Anbieters' : 'Weitere Angaben'}
          </a>
        )}
        {l.own && <span>{LISTING_STATUS[l.status]}</span>}
        {l.own && l.status === 'active' && l.expiresAt && <span className="num">bis {when(l.expiresAt)}</span>}
      </span>
      {l.own && l.status === 'rejected' && l.reason && (
        <p>
          <strong>Grund:</strong> {l.reason}
        </p>
      )}
      {l.own && l.status === 'review' && <p className="hint">Ein Mensch aus dem Team sieht sich den Eintrag an. Das gilt für den ersten Eintrag, für Anzeigen und bei bestimmten Wörtern.</p>}
      <span className="entry__acts">
        {l.own ? (
          <>
            {l.status !== 'ended' && (
              <Button size="sm" onClick={onEdit}>
                Bearbeiten
              </Button>
            )}
            {l.status === 'active' && (
              <Button size="sm" variant="ghost" onClick={() => void act('pause', 'Pausiert')}>
                Pausieren
              </Button>
            )}
            {l.status === 'paused' && (
              <Button size="sm" variant="ghost" onClick={() => void act('resume', 'Wieder sichtbar')}>
                Fortsetzen
              </Button>
            )}
            {(l.status === 'active' || l.status === 'ended') && l.startsAt && (
              <Button size="sm" variant="ghost" onClick={() => void act('extend', ad ? 'Zur Prüfung gegeben' : 'Verlängert')}>
                {l.status === 'ended' ? 'Erneut veröffentlichen' : 'Verlängern'}
              </Button>
            )}
            {l.status !== 'ended' && (
              <Button size="sm" variant="ghost" onClick={() => void act('end', 'Beendet')}>
                Beenden
              </Button>
            )}
          </>
        ) : (
          <>
            {!ad && l.authorId && (
              <Button size="sm" icon={<PrivateChat size={15} />} onClick={() => ui.openProfile(l.authorId!)}>
                Kontakt
              </Button>
            )}
            <IconButton size="sm" label={ad ? 'Anzeige melden' : 'Eintrag melden'} icon={<Flag size={16} />} onClick={() => ui.openReport({ object: { type: 'listing', id: l.id, name: l.title } })} />
          </>
        )}
      </span>
    </li>
  );
}

function ListingForm({ old, ads, onClose, onSent }: { old?: Listing; ads: boolean; onClose: () => void; onSent: () => void }) {
  const [f, setF] = useState<Omit<ListingInput, 'region'> & { region: string }>({
    kind: old?.kind ?? 'offer',
    category: old?.category ?? '',
    title: old?.title ?? '',
    body: old?.body ?? '',
    price: old?.price ?? '',
    region: old?.region ?? '',
    city: old?.city ?? '',
    provider: old?.provider ?? '',
    link: old?.link ?? '',
    days: 30,
  });
  const { busy, failure, run } = useSubmit();
  const ad = f.kind === 'ad';
  const text = (k: 'title' | 'price' | 'city' | 'provider' | 'link') => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }), error: failure?.fields[k] });
  return (
    <Sheet open onClose={onClose} title={old ? 'Eintrag bearbeiten' : 'Eintragen'} subtitle={ad ? 'Anzeigen prüft das Team vor jeder Veröffentlichung.' : 'Nur Privates. Für Gewerbliches gibt es Anzeigen.'}>
      <form
        className="reg-form"
        onSubmit={async (e) => {
          e.preventDefault();
          let status: string | undefined;
          if (!(await run(async () => (status = (await companion.saveListing({ ...f, link: f.link.trim(), region: f.region || undefined }, old?.id)).status)))) return;
          toast(status === 'review' ? 'Gespeichert. Das Team sieht sich den Eintrag an.' : 'Veröffentlicht', 'positive');
          onSent();
          onClose();
        }}
      >
        <div className="two">
          <label className="field">
            <span className="field-label">Art</span>
            <select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as ListingKind, category: '' })}>
              {(Object.keys(LISTING_KIND) as ListingKind[])
                .filter((k) => (k === 'ad' ? ads && (!old || old.kind === 'ad') : old?.kind !== 'ad'))
                .map((k) => (
                  <option key={k} value={k}>
                    {LISTING_KIND[k]}
                  </option>
                ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Kategorie</span>
            <select className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
              <option value="">Bitte wählen</option>
              {Object.entries(ad ? AD_CATEGORIES : MARKET_CATEGORIES).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <Field label="Titel" maxLength={80} {...text('title')} />
        <label className="field">
          <span className="field-label">Beschreibung</span>
          <textarea className="input input--area" maxLength={2000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
          <span className={`hint ${failure?.fields.body ? 'is-error' : ''}`}>{failure?.fields.body ?? 'Ohne Telefonnummer, Adresse oder Kontodaten. Kontakt läuft über ONYVIQ.'}</span>
        </label>
        <div className="two">
          <Field label="Preis (freiwillig)" placeholder="20 € oder Tausch" maxLength={40} {...text('price')} />
          <Field label="Ort (freiwillig)" maxLength={60} {...text('city')} />
        </div>
        <div className="two">
          <label className="field">
            <span className="field-label">Region</span>
            <RegionSelect id="li-region" any="Überall" value={f.region} onChange={(region) => setF({ ...f, region })} />
          </label>
          <label className="field">
            <span className="field-label">Sichtbar für</span>
            <select className="input" value={f.days} onChange={(e) => setF({ ...f, days: Number(e.target.value) })}>
              {LISTING_DAYS.map((d) => (
                <option key={d} value={d}>
                  {d} Tage
                </option>
              ))}
            </select>
          </label>
        </div>
        {ad && (
          <>
            <Field label="Anbieter mit Ort" maxLength={200} {...text('provider')} hint="Steht sichtbar bei der Anzeige." />
            <Field label="Seite des Anbieters" type="url" placeholder="https://" maxLength={300} {...text('link')} />
          </>
        )}
        {failure?.fields.category && <p className="hint is-error">{failure.fields.category}</p>}
        <Problem failure={failure} />
        <Button variant="primary" block type="submit" disabled={busy || !f.category || f.title.trim().length < 5 || f.body.trim().length < 10}>
          {ad ? 'Zur Prüfung geben' : old ? 'Speichern' : 'Veröffentlichen'}
        </Button>
      </form>
    </Sheet>
  );
}
