import { useEffect, useState } from 'react';
import { OUTCOME_LABEL, type AccessKind, type AccessRequest } from '../../../domain/trust';
import { useApp } from '../../../state/core';
import { Button, EmptyState, Segmented } from '../../../design/components/primitives';
import { council, type AccessDeskData } from '../council';
import { caseListeners } from '../live';
import { Nick, ReasonSheet, useList } from './councilParts';
import { dateTime } from './form';

type Tab = 'requests' | 'grants' | 'complaints';
type Grant = AccessDeskData['grants'][number];
const KIND: Record<AccessKind, string> = { room: 'Raum', area: 'Schutzbereich', proof: 'Nachweis' };
const PERIODS: [number, string][] = [
  [0, 'Ohne Ablauf'],
  [30, '30 Tage'],
  [90, '90 Tage'],
  [180, '6 Monate'],
  [365, '1 Jahr'],
];

/** Requests, clearances and complaints, limited to what this team member is responsible for. */
export function AccessDesk() {
  const { data, state, reload } = useList(council.access);
  const [tab, setTab] = useState<Tab>('requests');
  const [decide, setDecide] = useState<{ r: AccessRequest; approve: boolean } | null>(null);
  const [days, setDays] = useState(0);
  const [revoke, setRevoke] = useState<{ g: Grant; exclude: boolean } | null>(null);
  const [answer, setAnswer] = useState<{ c: AccessDeskData['complaints'][number]; overturn: boolean } | null>(null);
  const [q, setQ] = useState('');
  const profiles = useApp((s) => s.profiles);
  useEffect(() => {
    const again = () => void reload();
    caseListeners.add(again);
    return () => void caseListeners.delete(again);
  }, [reload]);
  if (!data) return state;
  const finish = async (p: Promise<boolean>) => {
    const ok = await p;
    await reload();
    return ok;
  };
  const grants = data.grants.filter((g) => !q.trim() || `${profiles[g.userId]?.nick ?? ''} ${g.name}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <>
      {state}
      <div className="toolbar">
        <Segmented<Tab>
          size="sm"
          label="Zugänge"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'requests', label: `Anfragen${data.requests.length ? ` (${data.requests.length})` : ''}` },
            { value: 'grants', label: 'Freigaben' },
            { value: 'complaints', label: `Beschwerden${data.complaints.length ? ` (${data.complaints.length})` : ''}` },
          ]}
        />
      </div>
      {tab === 'requests' &&
        (!data.requests.length ? (
          <EmptyState title="Keine offenen Anfragen">Hier erscheinen Anfragen für Räume und Bereiche, für die du zuständig bist.</EmptyState>
        ) : (
          <ul className="cards">
            {data.requests.map((r) => (
              <li key={r.id} className="sanction">
                <h2>
                  <Nick id={r.userId!} /> · {r.name}
                </h2>
                <p>{r.note || <span className="hint">Ohne Text.</span>}</p>
                <p className="hint num">
                  {KIND[r.kind]} · {dateTime(r.at)}
                </p>
                <div className="row-end">
                  <Button size="sm" onClick={() => setDecide({ r, approve: false })}>
                    Ablehnen
                  </Button>
                  <Button size="sm" variant="primary" onClick={() => (setDays(0), setDecide({ r, approve: true }))}>
                    Freigeben
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        ))}
      {tab === 'grants' && (
        <>
          <input className="input input--sm" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Person oder Raum suchen" aria-label="Freigaben durchsuchen" />
          {!grants.length && <p className="hint">Keine aktiven Freigaben.</p>}
          <ul className="blocklist">
            {grants.map((g) => (
              <li key={g.id}>
                <span>
                  <strong>
                    <Nick id={g.userId} />
                  </strong>{' '}
                  · {g.name}{' '}
                  <small className="hint num">
                    · {KIND[g.kind]} · {g.until ? `bis ${dateTime(g.until)}` : 'ohne Ablauf'}
                  </small>
                </span>
                <span className="row-end">
                  <Button size="sm" variant="ghost" onClick={() => setRevoke({ g, exclude: false })}>
                    Entziehen
                  </Button>
                  {g.kind === 'area' && (
                    <Button size="sm" variant="ghost" className="btn--danger-text" onClick={() => setRevoke({ g, exclude: true })}>
                      Ausschließen
                    </Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {tab === 'complaints' &&
        (!data.complaints.length ? (
          <EmptyState title="Keine offenen Beschwerden">Beschwerden prüft immer eine andere Person als die, die entschieden hat.</EmptyState>
        ) : (
          <ul className="cards">
            {data.complaints.map((c) => (
              <li key={c.id} className="sanction">
                <h2>
                  <Nick id={c.userId} /> · {c.name}
                </h2>
                <p>
                  <strong>{OUTCOME_LABEL[c.outcome]}:</strong> {c.reason} <small className="hint">({dateTime(c.at)})</small>
                </p>
                <p>
                  <strong>Beschwerde:</strong> {c.complaint?.text}
                </p>
                {c.own ? (
                  <p className="hint">Du hast entschieden. Die Beschwerde prüft eine andere Person.</p>
                ) : (
                  <div className="row-end">
                    <Button size="sm" onClick={() => setAnswer({ c, overturn: false })}>
                      Entscheidung bestätigen
                    </Button>
                    <Button size="sm" variant="primary" onClick={() => setAnswer({ c, overturn: true })}>
                      Entscheidung aufheben
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        ))}

      {decide && (
        <ReasonSheet title={decide.approve ? 'Zugang freigeben' : 'Anfrage ablehnen'} action={decide.approve ? 'Freigeben' : 'Ablehnen'} onSubmit={(r) => finish(council.decideAccess(decide.r.id, decide.approve, r, days || undefined))} onClose={() => setDecide(null)}>
          <p className="hint">{decide.r.name}. Die Person sieht deine Begründung{decide.approve ? '.' : ' und kann sich beschweren.'}</p>
          {decide.approve && (
            <label className="field">
              <span className="field-label">Gültigkeit</span>
              <select className="input" value={days} onChange={(e) => setDays(Number(e.target.value))}>
                {PERIODS.map(([d, l]) => (
                  <option key={d} value={d}>
                    {d === 0 && decide.r.kind === 'area' ? 'Wie im Bereich festgelegt' : l}
                  </option>
                ))}
              </select>
            </label>
          )}
        </ReasonSheet>
      )}
      {revoke && (
        <ReasonSheet title={revoke.exclude ? 'Aus dem Bereich ausschließen' : 'Zugang entziehen'} action={revoke.exclude ? 'Ausschließen' : 'Entziehen'} danger onSubmit={(r) => finish(council.revokeAccess(revoke.g, r, revoke.exclude))} onClose={() => setRevoke(null)}>
          <p className="hint">Wirkt sofort, auch wenn die Person gerade mitliest. Sie sieht deine Begründung und kann sich beschweren.{revoke.exclude ? ' Eine neue Aufnahme ist dann nur nach erfolgreicher Beschwerde möglich.' : ''}</p>
        </ReasonSheet>
      )}
      {answer && (
        <ReasonSheet title={answer.overturn ? 'Entscheidung aufheben' : 'Entscheidung bestätigen'} action="Antwort senden" onSubmit={(r) => finish(council.decideComplaint(answer.c.id, answer.overturn, r))} onClose={() => setAnswer(null)}>
          <p className="hint">{answer.overturn && answer.c.kind !== 'proof' ? 'Die Person bekommt den Zugang. ' : ''}Sie sieht deine Begründung.</p>
        </ReasonSheet>
      )}
    </>
  );
}
