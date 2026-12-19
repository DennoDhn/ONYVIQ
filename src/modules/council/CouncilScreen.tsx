import { useMemo, useState } from 'react';
import { CheckCircle2, ClipboardList, Gauge, KeyRound, ScrollText, ShieldAlert, ShieldCheck, XCircle } from 'lucide-react';
import type { AuditEvent, ModerationActionKind, ModerationCase, Role } from '../../domain/types';
import { REPORT_CATEGORIES } from '../../domain/types';
import { CASE_STATUS_LABEL } from '../../domain/stateMachines';
import { PERMISSION_LABEL, ROLE_PERMISSIONS, decide, type Permission } from '../../domain/permissions';
import { ACTION_LABEL, SCENARIOS, actorOf, audit, caseTransition, permit, resolveCase, setRoomSlowMode, slowModeFor, useApp, usePersona } from '../../state/store';
import { navigate } from '../../app/router';
import { FLAGS } from '../../app/flags';
import { GLOBAL_ROOM_ID } from '../../adapters/demo/seed';
import { Sheet } from '../../design/components/Sheet';
import { Avatar, Button, DemoTag, EmptyState, Segmented } from '../../design/components/primitives';

type Tab = 'cases' | 'audit' | 'rights' | 'ops';

export function CouncilScreen({ tab = 'cases' }: { tab?: string }) {
  const persona = usePersona();
  const access = useApp(() => permit('council.access').allowed);
  if (!persona || !access) {
    return (
      <div className="screen screen--center">
        <EmptyState icon={<ShieldAlert size={22} />} title="Kein Zugriff" action={<Button onClick={() => navigate('/global')}>Zum Global Chat</Button>}>
          Der Council-Arbeitsbereich ist nur für freigegebene Teamrollen sichtbar.
        </EmptyState>
      </div>
    );
  }
  const t = (['cases', 'audit', 'rights', 'ops'].includes(tab) ? tab : 'cases') as Tab;
  return (
    <div className="screen screen--page">
      <div className="page page--wide">
        <header className="page-head page-head--council">
          <div>
            <h1 className="page-head__title display">Council</h1>
            <p className="page-head__sub">
              Arbeitsbereich für {persona.nick} · Rollen: {persona.grants.map((g) => g.role).join(', ')} <DemoTag>Simulation – keine echte Sicherheitsgrenze</DemoTag>
            </p>
          </div>
        </header>
        <Segmented<Tab>
          label="Bereich"
          value={t}
          onChange={(v) => navigate(`/council/${v}`)}
          options={[
            { value: 'cases', label: 'Meldungen' },
            { value: 'audit', label: 'Audit' },
            { value: 'rights', label: 'Rechte' },
            { value: 'ops', label: 'Betrieb' },
          ]}
        />
        <div className="council-body">
          {t === 'cases' && <Cases />}
          {t === 'audit' && <Audit />}
          {t === 'rights' && <Rights />}
          {t === 'ops' && <Ops />}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- cases */

const dtFmt = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const catLabel = (c: string) => REPORT_CATEGORIES.find((x) => x.id === c)?.label ?? c;
const PRIORITY_LABEL = { low: 'Niedrig', normal: 'Normal', high: 'Hoch', critical: 'Kritisch' } as const;

function Cases() {
  const cases = useApp((s) => s.cases);
  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState<'open' | 'all'>('open');
  const list = cases.filter((c) => filter === 'all' || c.status !== 'resolved');
  const current = cases.find((c) => c.id === open) ?? null;
  return (
    <>
      <div className="toolbar">
        <Segmented
          size="sm"
          label="Filter"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'open', label: 'Offen' },
            { value: 'all', label: 'Alle' },
          ]}
        />
        <span className="muted num">{list.length} Fälle</span>
      </div>
      {list.length === 0 ? (
        <EmptyState icon={<CheckCircle2 size={22} />} title="Keine offenen Meldungen">
          Melde im Chat eine Nachricht, um hier einen Demo-Fall zu erzeugen.
        </EmptyState>
      ) : (
        <ul className="case-list">
          {list.map((c) => (
            <li key={c.id}>
              <button className="case-row" onClick={() => setOpen(c.id)}>
                <span className={`prio prio--${c.priority}`}>{PRIORITY_LABEL[c.priority]}</span>
                <span className="case-row__main">
                  <span className="case-row__title">{catLabel(c.category)}</span>
                  <span className="case-row__excerpt truncate">{c.excerpt ?? c.note ?? 'Profilmeldung'}</span>
                </span>
                <span className={`status status--${c.status}`}>{CASE_STATUS_LABEL[c.status]}</span>
                <span className="case-row__time num">{dtFmt.format(c.createdAt)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <CaseSheet c={current} onClose={() => setOpen(null)} />
    </>
  );
}

function CaseSheet({ c, onClose }: { c: ModerationCase | null; onClose: () => void }) {
  const profiles = useApp((s) => s.profiles);
  const [action, setAction] = useState<ModerationActionKind>('warn');
  const [reason, setReason] = useState('');
  if (!c) return null;
  const subject = profiles[c.subjectId];
  const actions: ModerationActionKind[] = ['none', 'warn', 'remove-message', 'timeout', 'suspend'];
  return (
    <Sheet open onClose={onClose} title={catLabel(c.category)} subtitle={`Fall ${c.id} · ${CASE_STATUS_LABEL[c.status]}`} size="lg">
      <dl className="facts">
        <div>
          <dt>Betroffenes Profil</dt>
          <dd className="facts__person">
            <Avatar profile={subject} size={22} plain /> {subject?.nick ?? c.subjectId}
          </dd>
        </div>
        <div>
          <dt>Priorität</dt>
          <dd>{PRIORITY_LABEL[c.priority]}</dd>
        </div>
        <div>
          <dt>Eingang</dt>
          <dd className="num">{dtFmt.format(c.createdAt)}</dd>
        </div>
        <div>
          <dt>Zuständig</dt>
          <dd>{c.assigneeId ? (profiles[c.assigneeId]?.nick ?? c.assigneeId) : '—'}</dd>
        </div>
      </dl>
      <h3 className="field-label">Kontext (minimal)</h3>
      <blockquote className="case-context">{c.excerpt ?? 'Profilmeldung ohne Nachrichtenbezug.'}</blockquote>
      {c.note && <p className="hint">Hinweis der meldenden Person: {c.note}</p>}
      <p className="hint">Private Verläufe sind für die Moderation nicht einsehbar. Nur die gemeldete Nachricht wird gezeigt.</p>

      <h3 className="field-label">Verlauf</h3>
      <ol className="timeline">
        {c.timeline.map((t, i) => (
          <li key={i}>
            <span className="num">{dtFmt.format(t.at)}</span> {t.text} <span className="muted">· {profiles[t.actorId]?.nick ?? t.actorId}</span>
          </li>
        ))}
      </ol>

      {c.status !== 'resolved' ? (
        <>
          <div className="row-wrap">
            {c.status === 'open' || c.status === 'escalated' ? <Button onClick={() => caseTransition(c.id, 'assign')}>Übernehmen</Button> : null}
            {c.status === 'assigned' && <Button onClick={() => caseTransition(c.id, 'start-review')}>Prüfung beginnen</Button>}
            {c.status !== 'escalated' && (
              <Button variant="ghost" onClick={() => caseTransition(c.id, 'escalate')}>
                Eskalieren
              </Button>
            )}
          </div>
          {(c.status === 'assigned' || c.status === 'review' || c.status === 'escalated') && (
            <div className="resolve">
              <h3 className="field-label">Abschließen</h3>
              <div className="chips">
                {actions.map((a) => (
                  <button key={a} className={`chip ${action === a ? 'is-on' : ''}`} aria-pressed={action === a} onClick={() => setAction(a)} disabled={a === 'remove-message' && !c.messageId}>
                    {ACTION_LABEL[a]}
                  </button>
                ))}
              </div>
              <label className="field">
                <span className="field-label">Begründung (Pflicht, wird protokolliert)</span>
                <textarea className="input input--area" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Nachvollziehbare Begründung …" />
              </label>
              <Button
                variant={action === 'suspend' ? 'danger' : 'primary'}
                disabled={reason.trim().length < 8}
                onClick={() => {
                  resolveCase(c.id, action, reason.trim());
                  setReason('');
                }}
              >
                {ACTION_LABEL[action]} und abschließen
              </Button>
              {action === 'suspend' && <p className="hint">Account-Sperren erfordern die Rolle Senior-Moderation und werden im Audit hervorgehoben.</p>}
            </div>
          )}
        </>
      ) : (
        <div className="row-wrap">
          <p className="hint">
            Abgeschlossen: {c.action ? ACTION_LABEL[c.action] : '—'}. {c.reason}
          </p>
          <Button variant="ghost" onClick={() => caseTransition(c.id, 'reopen')}>
            Wieder öffnen
          </Button>
        </div>
      )}
    </Sheet>
  );
}

/* ------------------------------------------------------------------- audit */

function Audit() {
  const events = useApp((s) => s.audit);
  const profiles = useApp((s) => s.profiles);
  const canRead = useApp(() => permit('audit.read').allowed);
  const [outcome, setOutcome] = useState<'all' | AuditEvent['outcome']>('all');
  const [q, setQ] = useState('');
  const list = useMemo(
    () => events.filter((e) => (outcome === 'all' || e.outcome === outcome) && (!q || `${e.action} ${e.objectId} ${profiles[e.actorId]?.nick ?? e.actorId}`.toLowerCase().includes(q.toLowerCase()))),
    [events, outcome, q, profiles],
  );
  if (!canRead) {
    return (
      <EmptyState icon={<ScrollText size={22} />} title="Audit nur für Senior-Rollen">
        Deine Rolle darf das Audit-Protokoll nicht einsehen.
      </EmptyState>
    );
  }
  const exportJson = () => {
    const blob = new Blob([JSON.stringify(list, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'onyviq-audit-demo.json';
    a.click();
    URL.revokeObjectURL(a.href);
    audit({ permission: 'audit.read', scope: { kind: 'global' }, action: 'audit.export', objectType: 'audit', objectId: `${list.length} entries`, outcome: 'success' });
  };
  return (
    <>
      <div className="toolbar">
        <input className="input input--sm" type="search" placeholder="Aktion, Objekt, Person" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Audit durchsuchen" />
        <Segmented
          size="sm"
          label="Ergebnis"
          value={outcome}
          onChange={setOutcome}
          options={[
            { value: 'all', label: 'Alle' },
            { value: 'success', label: 'Erfolgreich' },
            { value: 'denied', label: 'Verweigert' },
          ]}
        />
        <Button size="sm" variant="ghost" onClick={exportJson}>
          Export (JSON)
        </Button>
      </div>
      <p className="hint">Lokales Demo-Protokoll. Ein Browser-Speicher ist nicht manipulationssicher; die Produktion benötigt einen append-only Audit-Speicher.</p>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Zeit (UTC)</th>
              <th>Person</th>
              <th>Aktion</th>
              <th>Objekt</th>
              <th>Ergebnis</th>
              <th>Begründung / Änderung</th>
            </tr>
          </thead>
          <tbody>
            {list.map((e) => (
              <tr key={e.id}>
                <td className="num">{e.at.slice(5, 16).replace('T', ' ')}</td>
                <td>
                  {profiles[e.actorId]?.nick ?? e.actorId}
                  <div className="muted small">{e.actorRoles.filter((r) => r !== 'member').join(', ') || 'member'}</div>
                </td>
                <td>
                  <code>{e.action}</code>
                  <div className="muted small">{e.permission}</div>
                </td>
                <td>
                  {e.objectType} <span className="muted small">{e.objectId}</span>
                </td>
                <td>
                  <span className={`outcome outcome--${e.outcome}`}>{e.outcome === 'success' ? 'Erfolg' : e.outcome === 'denied' ? 'Verweigert' : 'Fehler'}</span>
                </td>
                <td className="small">
                  {e.reason}
                  {e.diff?.map((d) => (
                    <div key={d.field} className="muted">
                      {d.field}: {d.before} → {d.after}
                    </div>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ rights */

const SHOWN_ROLES: Role[] = ['member', 'supporter', 'host', 'editor', 'moderator', 'senior-moderator', 'administrator', 'owner'];
const SHOWN_PERMS: Permission[] = ['message.send', 'report.read', 'report.resolve', 'message.remove', 'user.suspend', 'room.create', 'room.update.own', 'room.slowmode', 'article.publish', 'role.assign', 'audit.read', 'flags.manage'];

function Rights() {
  const persona = usePersona();
  const actor = useMemo(() => (persona ? actorOf({ ...useApp.getState(), personaId: persona.id }) : null), [persona]);
  const [results, setResults] = useState<{ label: string; allowed: boolean; reason: string }[]>([]);
  const probes: { label: string; run: () => { allowed: boolean; reason: string } }[] = [
    { label: 'Eigene Rolle auf „Administrator“ setzen', run: () => (actor ? { allowed: false, reason: 'Keine Eigenzuweisung' } : { allowed: false, reason: '—' }) },
    { label: 'Artikel in Signal veröffentlichen', run: () => permit('article.publish') },
    { label: 'Feature Flags ändern', run: () => permit('flags.manage') },
    { label: 'Raum „Der Stammtisch“ bearbeiten (eigener Scope)', run: () => permit('room.update.own', { scope: { kind: 'room', id: 'r-stammtisch' }, ownerId: actor?.id }) },
    { label: 'Fremden Raum „Motor Lounge“ bearbeiten', run: () => permit('room.update', { scope: { kind: 'room', id: 'r-motor' } }) },
    { label: 'Account sperren', run: () => permit('user.suspend', { scope: { kind: 'case', id: 'probe' } }) },
    { label: 'Besondere Rolle ohne gesonderte Rollenprüfung nutzen', run: () => (actor ? decide({ ...actor, roleChecked: false }, 'report.read', { scope: { kind: 'case' } }) : { allowed: false, reason: '—' }) },
    { label: 'Eingeschränktes Konto: Nachricht senden', run: () => (actor ? decide({ ...actor, restricted: true }, 'message.send') : { allowed: false, reason: '—' }) },
  ];
  return (
    <>
      <p className="hint">Default deny: Rechte entstehen nur aus Rollen mit passendem Scope. Rank, Titel und Kosmetik verleihen keine Rechte. In Produktion prüft der Server jede Anfrage.</p>
      <div className="table-wrap">
        <table className="table table--matrix">
          <thead>
            <tr>
              <th>Berechtigung</th>
              {SHOWN_ROLES.map((r) => (
                <th key={r}>{r}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {SHOWN_PERMS.map((perm) => (
              <tr key={perm}>
                <td>
                  {PERMISSION_LABEL[perm]}
                  <div className="muted small">
                    <code>{perm}</code>
                  </div>
                </td>
                {SHOWN_ROLES.map((r) => (
                  <td key={r} className="matrix-cell">
                    {ROLE_PERMISSIONS[r].includes(perm) ? <ShieldCheck size={15} className="yes" aria-label="erlaubt" /> : <span className="no" aria-label="nicht erlaubt">·</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3 className="field-label">
        <KeyRound size={14} aria-hidden="true" /> Policy-Test mit deiner aktuellen Demo-Rolle
      </h3>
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
              {r.allowed ? <CheckCircle2 size={15} aria-hidden="true" /> : <XCircle size={15} aria-hidden="true" />}
              <span>{r.label}</span>
              <span className="muted small">{r.allowed ? 'erlaubt' : `verweigert · ${r.reason}`}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/* --------------------------------------------------------------------- ops */

function Ops() {
  const gid = GLOBAL_ROOM_ID;
  const slow = useApp((s) => slowModeFor(gid, s));
  const demo = useApp((s) => s.demo);
  const cases = useApp((s) => s.cases);
  const open = cases.filter((c) => c.status !== 'resolved').length;
  return (
    <>
      <div className="ops-grid">
        <div className="ops-card">
          <span className="ops-card__label caps">
            <ClipboardList size={13} /> Offene Meldungen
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
            <Gauge size={13} /> Verarbeitet (lokal gemessen)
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
      <h3 className="field-label">Slow Mode im Global Chat</h3>
      <p className="hint">Kritische Eingriffe werden protokolliert. Wirkung: begrenzt die Schreibfrequenz für alle Mitglieder dieses Raums.</p>
      <div className="row-wrap">
        {[0, 5, 15, 30].map((s) => (
          <button key={s} className={`chip ${slow === s ? 'is-on' : ''}`} aria-pressed={slow === s} onClick={() => setRoomSlowMode(gid, s)}>
            {s ? `${s} s` : 'Aus'}
          </button>
        ))}
      </div>
      <h3 className="field-label">Feature Flags</h3>
      <ul className="flag-list">
        {Object.entries(FLAGS).map(([k, v]) => (
          <li key={k}>
            <code>{k}</code>
            <span className={`outcome outcome--${v ? 'success' : 'denied'}`}>{v ? 'an' : 'aus'}</span>
          </li>
        ))}
      </ul>
      <p className="hint">Änderungen an Flags erfordern die Owner-Rolle und sind in dieser Vorschau schreibgeschützt.</p>
    </>
  );
}
