import { useState } from 'react';
import { EventsIcon, MarketIcon, TrafficIcon } from '../../../design/icons';
import { AdsIcon, Plus } from '../../../design/icons/more';
import { EVENT_AUDIENCE, EVENT_CATEGORIES, type EventView } from '../../../domain/events';
import { AD_CATEGORIES, LISTING_KIND, LISTING_STATUS, MARKET_CATEGORIES } from '../../../domain/market';
import { TRAFFIC } from '../../../domain/traffic';
import { roomById, toast } from '../../../state/core';
import { ui } from '../../../state/ui';
import { Button, EmptyState } from '../../../design/components/primitives';
import { council } from '../council';
import { team, type DeskListing, type DeskReport } from '../councilCompanion';
import { Nick, ReasonSheet, useList } from './councilParts';
import { useDesk } from './councilMail';
import { dateTime } from './form';
import { ago, DayMark, regionName, Tabs, useLive, when } from './mineParts';
import { TrafficForm, TrafficKindIcon } from './Verkehr';

const Author = ({ id }: { id: string }) => (
  <button className="text-link" onClick={() => ui.openProfile(id)}>
    <Nick id={id} />
  </button>
);
const Out = ({ href, children }: { href: string; children: string }) => (
  <a href={href} onClick={(e) => (e.preventDefault(), ui.openLink(href))}>
    {children}
  </a>
);

/* ----------------------------------------------------------------- traffic */

const TRAFFIC_STATUS = { active: 'Sichtbar', over: 'Beendet', removed: 'Entfernt' };
export function TrafficDesk() {
  const { data, state, reload } = useList(team.traffic);
  const [open, setOpen] = useState<{ r: DeskReport; status: 'over' | 'removed' } | null>(null);
  const [writing, setWriting] = useState(false);
  useLive('traffic', () => void reload());
  if (!data) return state;
  const now = Date.now();
  return (
    <div className="desk">
      <p className="hint">Meldungen der letzten sieben Tage. Amtliches nur aus öffentlichen Quellen eintragen, die genannt werden dürfen.</p>
      <Button size="sm" icon={<Plus size={15} />} onClick={() => setWriting(true)}>
        Amtliche Meldung eintragen
      </Button>
      {!data.reports.length && <EmptyState icon={<TrafficIcon size={24} />} title="Keine Meldungen" />}
      <ul className="entries">
        {data.reports.map((r) => {
          const live = r.status === 'active' && r.expiresAt > now;
          return (
            <li key={r.id} className={`entry ${r.source === 'official' ? 'entry--official' : ''}`}>
              <span className="entry__icon">
                <TrafficKindIcon kind={r.kind} size={22} />
              </span>
              <div>
                <h2>{r.place}</h2>
                <span className="entry__meta">
                  <span className={`mark ${live ? '' : 'mark--off'}`}>{live ? TRAFFIC_STATUS.active : r.status === 'active' ? 'Abgelaufen' : TRAFFIC_STATUS[r.status]}</span>
                  <span>{TRAFFIC[r.kind].label}</span>
                  <span>{regionName(r.region)}</span>
                  <span>{ago(r.updatedAt)}</span>
                </span>
              </div>
              {r.details && <p>{r.details}</p>}
              <span className="entry__meta">
                {r.source === 'official' ? <Out href={r.sourceUrl}>{r.sourceName}</Out> : r.authorId && <Author id={r.authorId} />}
                <span className="num">
                  {r.still} bestätigt, {r.over} beendet
                </span>
                {live && <span>bis {when(r.expiresAt).replace(/^H/, 'h')}</span>}
              </span>
              {live && (
                <span className="entry__acts">
                  <Button size="sm" onClick={() => setOpen({ r, status: 'over' })}>
                    Beenden
                  </Button>
                  <Button size="sm" variant="ghost" className="btn--danger-text" onClick={() => setOpen({ r, status: 'removed' })}>
                    Entfernen
                  </Button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {writing && <TrafficForm official region="" onClose={() => setWriting(false)} onSent={() => void reload()} />}
      {open && (
        <ReasonSheet
          title={open.status === 'over' ? 'Meldung beenden' : 'Meldung entfernen'}
          action={open.status === 'over' ? 'Beenden' : 'Entfernen'}
          danger={open.status === 'removed'}
          onClose={() => setOpen(null)}
          onSubmit={async (reason) => {
            const done = await team.endTraffic(open.r.id, open.status, reason);
            await reload();
            return done;
          }}
        >
          <p className="hint">{open.status === 'over' ? 'Die Lage ist vorbei.' : 'Falsch, missbräuchlich oder mit persönlichen Angaben.'}</p>
        </ReasonSheet>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ market */

export function MarketDesk() {
  const [show, setShow] = useState<'review' | 'active' | 'all'>('review');
  return (
    <div className="desk">
      <Tabs
        label="Marktplatz"
        value={show}
        onChange={setShow}
        options={[
          { value: 'review', label: 'Zu prüfen' },
          { value: 'active', label: 'Veröffentlicht' },
          { value: 'all', label: 'Alle' },
        ]}
      />
      <Listings key={show} show={show} />
    </div>
  );
}
function Listings({ show }: { show: 'review' | 'active' | 'all' }) {
  const { data, state, reload } = useList(() => team.market(show));
  useDesk(reload);
  const [open, setOpen] = useState<DeskListing | null>(null);
  const [busy, setBusy] = useState(false);
  if (!data) return state;
  const release = async (l: DeskListing) => {
    setBusy(true);
    if (await team.decideListing(l.id, true, '')) toast('Veröffentlicht', 'positive');
    await reload();
    setBusy(false);
  };
  return (
    <>
      {!data.items.length && (
        <EmptyState icon={<MarketIcon size={24} />} title={show === 'review' ? 'Nichts zu prüfen' : 'Keine Einträge'}>
          Eigene Einträge stehen hier nicht. Über sie entscheidet eine andere Person.
        </EmptyState>
      )}
      <ul className="entries">
        {data.items.map((l) => {
          const ad = l.kind === 'ad';
          const may = !ad || data.ads;
          return (
            <li key={l.id} className="entry">
              <span className="entry__icon">{ad ? <AdsIcon size={22} /> : <MarketIcon size={22} />}</span>
              <div>
                <h2>{l.title}</h2>
                <span className="entry__meta">
                  <span className={`mark ${ad ? 'mark--ad' : ''}`}>{LISTING_KIND[l.kind]}</span>
                  <span>{LISTING_STATUS[l.status]}</span>
                  <span>{(ad ? AD_CATEGORIES : MARKET_CATEGORIES)[l.category]}</span>
                  {l.price && <span>{l.price}</span>}
                  <span>{[l.city, regionName(l.region)].filter(Boolean).join(', ')}</span>
                </span>
              </div>
              <p>{l.body}</p>
              <span className="entry__meta">
                {l.authorId && <Author id={l.authorId} />}
                {l.provider && <span>Anbieter: {l.provider}</span>}
                {l.link && <Out href={l.link}>{l.link}</Out>}
                <span className="num">{l.days} Tage</span>
              </span>
              {l.flagged && <p className="hint">Enthält Wörter oder eine Nummer, auf die wir achten. Bitte genau lesen.</p>}
              {l.reason && <p className="hint">Grund: {l.reason}</p>}
              {ad && !data.ads && l.status === 'review' && <p className="hint">Anzeigen gibt nur die Leitung frei.</p>}
              {may && (l.status === 'review' || l.status === 'active' || l.status === 'paused') && (
                <span className="entry__acts">
                  {l.status === 'review' && (
                    <Button size="sm" disabled={busy} onClick={() => void release(l)}>
                      Veröffentlichen
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" className="btn--danger-text" onClick={() => setOpen(l)}>
                    {l.status === 'review' ? 'Ablehnen' : 'Entfernen'}
                  </Button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {open && (
        <ReasonSheet
          title={`„${open.title}“ ${open.status === 'review' ? 'ablehnen' : 'entfernen'}`}
          action={open.status === 'review' ? 'Ablehnen' : 'Entfernen'}
          danger
          onClose={() => setOpen(null)}
          onSubmit={async (reason) => {
            const done = await team.decideListing(open.id, false, reason);
            await reload();
            return done;
          }}
        >
          <p className="hint">Die Person sieht den Grund und kann den Eintrag ändern.</p>
        </ReasonSheet>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ events */

export function EventEntryTeam({ e, approve, onDecide }: { e: EventView; approve: boolean; onDecide: (approve: boolean) => void }) {
  const room = e.roomId ? roomById(e.roomId) : undefined;
  return (
    <li className="entry">
      <span className="entry__icon">
        <DayMark at={e.startsAt} />
      </span>
      <div>
        <h2>{e.title}</h2>
        <span className="entry__meta">
          <span className={`mark ${e.audience === 'commercial' ? 'mark--ad' : ''}`}>{EVENT_AUDIENCE[e.audience].label}</span>
          <span>{e.status === 'approved' ? 'Freigegeben' : 'Wartet auf Freigabe'}</span>
          <span className="num">{dateTime(e.startsAt)}</span>
        </span>
      </div>
      {e.description && <p>{e.description}</p>}
      <span className="entry__meta">
        <span>Von {e.hostNick}</span>
        {room && <span>{room.name}</span>}
        {(e.place || e.region) && <span>{[e.place, regionName(e.region)].filter(Boolean).join(', ')}</span>}
        <span>{EVENT_CATEGORIES[e.category]}</span>
        {e.provider && <span>Anbieter: {e.provider}</span>}
        {e.link && <Out href={e.link}>{e.link}</Out>}
        {e.going > 0 && <span className="num">{e.going} Zusagen</span>}
      </span>
      <span className="entry__acts">
        {approve && e.status === 'submitted' && (e.audience !== 'commercial' || !e.own) && (
          <Button size="sm" onClick={() => onDecide(true)}>
            Freigeben
          </Button>
        )}
        {(approve || e.own) && (
          <Button size="sm" variant="ghost" className="btn--danger-text" onClick={() => onDecide(false)}>
            {e.status === 'approved' ? 'Absagen' : 'Ablehnen'}
          </Button>
        )}
      </span>
    </li>
  );
}

export function EventsDesk() {
  const { data, state, reload } = useList(council.events);
  const [open, setOpen] = useState<{ e: EventView; approve: boolean } | null>(null);
  useDesk(reload);
  useLive('events', () => void reload());
  if (!data) return state;
  return (
    <>
      {!data.events.length && <EmptyState icon={<EventsIcon size={24} />} title="Noch keine Termine geplant" />}
      <ul className="entries">
        {data.events.map((e) => (
          <EventEntryTeam key={e.id} e={e} approve={data.approve} onDecide={(approve) => setOpen({ e, approve })} />
        ))}
      </ul>
      {open && (
        <ReasonSheet
          title={open.approve ? `„${open.e.title}“ freigeben` : `„${open.e.title}“ ${open.e.status === 'approved' ? 'absagen' : 'ablehnen'}`}
          action={open.approve ? 'Freigeben' : open.e.status === 'approved' ? 'Absagen' : 'Ablehnen'}
          danger={!open.approve}
          onSubmit={async (r) => {
            const ok = await council.decideEvent(open.e.id, open.approve, r);
            await reload();
            return ok;
          }}
          onClose={() => setOpen(null)}
        >
          {!open.approve && open.e.status === 'approved' && <p className="hint">Alle, die zugesagt oder sich den Termin gemerkt haben, bekommen den Grund mitgeteilt.</p>}
        </ReasonSheet>
      )}
    </>
  );
}
