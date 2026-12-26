import { useState } from 'react';
import { Done, PulseIcon } from '../../../design/icons';
import { Clipboard, Key, Refused } from '../../../design/icons/more';
import { canAssignRole, decide } from '../../../domain/permissions';
import { GLOBAL_ROOM_ID, permit, roomById, useApp } from '../../../state/core';
import { Button, DemoTag } from '../../../design/components/primitives';
import { audit, setRoomSlowMode } from '../actions';
import { SCENARIOS, useDemo } from '../state';

/** Demo part of the council. Loaded only when a team member opens it. */

export const CouncilNote = () => <DemoTag>Simulation – keine echte Sicherheitsgrenze</DemoTag>;
export const councilTabs = () => [{ group: 'Betrieb', value: 'ops', label: 'Betrieb', on: true, render: () => <Ops /> }];

export function PolicyProbe() {
  const actor = useApp((s) => s.actor);
  const [results, setResults] = useState<{ label: string; allowed: boolean; reason: string }[]>([]);
  const probes: { label: string; run: () => { allowed: boolean; reason: string } }[] = [
    { label: 'Eigene Rolle auf „Administrator“ setzen', run: () => (actor ? canAssignRole(actor, actor.id, 'administrator', true) : { allowed: false, reason: '—' }) },
    { label: 'Artikel in Signal veröffentlichen', run: () => permit('article.publish') },
    { label: 'Feature Flags ändern', run: () => permit('flags.manage') },
    { label: 'Raum „Der Stammtisch“ bearbeiten (eigener Scope)', run: () => permit('room.update.own', { scope: { kind: 'room', id: 'r-stammtisch' }, ownerId: roomById('r-stammtisch')?.hostId }) },
    { label: 'Fremden Raum „Motor Lounge“ bearbeiten', run: () => permit('room.update', { scope: { kind: 'room', id: 'r-motor' } }) },
    { label: 'Account sperren', run: () => permit('user.suspend', { scope: { kind: 'case', id: 'probe' } }) },
    { label: 'Besondere Rolle ohne gesonderte Rollenprüfung nutzen', run: () => (actor ? decide({ ...actor, roleChecked: false }, 'report.read', { scope: { kind: 'case' } }) : { allowed: false, reason: '—' }) },
    { label: 'Eingeschränktes Konto: Nachricht senden', run: () => (actor ? decide({ ...actor, restricted: true }, 'message.send') : { allowed: false, reason: '—' }) },
  ];
  return (
    <>
      <h2 className="field-label">
        <Key size={14} aria-hidden="true" /> Policy-Test mit deiner aktuellen Demo-Rolle
      </h2>
      <Button
        onClick={() => {
          const r = probes.map((p) => ({ label: p.label, ...p.run() }));
          setResults(r);
          for (const x of r)
            audit({ permission: 'policy.probe', scope: { kind: 'global' }, action: 'policy.probe', objectType: 'probe', objectId: x.label, outcome: x.allowed ? 'success' : 'denied', reason: x.reason });
        }}
      >
        Direkte Aufrufe testen
      </Button>
      {results.length > 0 && (
        <ul className="probe-list">
          {results.map((r) => (
            <li key={r.label} className={r.allowed ? 'is-allowed' : 'is-denied'}>
              {r.allowed ? <Done size={15} aria-hidden="true" /> : <Refused size={15} aria-hidden="true" />}
              <span>{r.label}</span>
              <span className="muted small">{r.allowed ? 'erlaubt' : `verweigert · ${r.reason}`}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Ops() {
  const gid = GLOBAL_ROOM_ID;
  const slow = useApp((s) => roomById(gid, s)?.policy.slowModeSeconds ?? 0);
  const demo = useDemo();
  const cases = useApp((s) => s.cases);
  const open = cases.filter((c) => c.status !== 'resolved').length;
  return (
    <>
      <div className="ops-grid">
        <div className="ops-card">
          <span className="ops-card__label caps">
            <Clipboard size={13} /> Offene Meldungen
          </span>
          <span className="ops-card__value num">{open}</span>
          <span className="ops-card__note">Demo-Daten</span>
        </div>
        <div className="ops-card">
          <span className="ops-card__label caps">Simulierte Anwesenheit</span>
          <span className="ops-card__value num">{(SCENARIOS[demo.scenario].presence + 1).toLocaleString('de-DE')}</span>
          <span className="ops-card__note">Illustrativ · keine echte Messung</span>
        </div>
        <div className="ops-card">
          <span className="ops-card__label caps">
            <PulseIcon size={13} /> Verarbeitet (lokal gemessen)
          </span>
          <span className="ops-card__value num">{demo.metrics.processedPerSec} / s</span>
          <span className="ops-card__note num">Ø Batch {demo.metrics.avgBatchMs.toFixed(2)} ms · dieser Browser</span>
        </div>
        <div className="ops-card">
          <span className="ops-card__label caps">Gerenderte Zeilen</span>
          <span className="ops-card__value num">{demo.metrics.renderedRows}</span>
          <span className="ops-card__note num">von {demo.metrics.totalHeld.toLocaleString('de-DE')} geladenen Nachrichten</span>
        </div>
      </div>
      <h2 className="field-label">Slow Mode im Global Chat</h2>
      <p className="hint">Kritische Eingriffe werden protokolliert. Wirkung: begrenzt die Schreibfrequenz für alle Mitglieder dieses Raums.</p>
      <div className="row-wrap">
        {[0, 5, 15, 30].map((s) => (
          <button key={s} className={`chip ${slow === s ? 'is-on' : ''}`} aria-pressed={slow === s} onClick={() => void setRoomSlowMode(gid, s)}>
            {s ? `${s} s` : 'Aus'}
          </button>
        ))}
      </div>
    </>
  );
}
