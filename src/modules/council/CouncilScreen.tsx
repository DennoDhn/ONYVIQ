import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Done } from '../../design/icons';
import { Scroll, ShieldAlert, ShieldCheck } from '../../design/icons/more';
import type { AuditEvent, ModerationActionKind, ModerationCase, Role } from '../../domain/types';
import { REPORT_CATEGORIES } from '../../domain/types';
import { REPORT_OBJECT } from '../../domain/modbot';
import { CASE_STATUS_LABEL } from '../../domain/stateMachines';
import { PERMISSION_LABEL } from '../../domain/permissionLabels';
import { ROLE_PERMISSIONS, canSomewhere, mayDecideCase, type Permission } from '../../domain/permissions';
import { ACTION_LABEL, hasCouncil, permit, roleLabel, useApp, useMe } from '../../state/store';
import { caseTransition, loadAudit, loadCases, resolveCase } from '#adapter/later';
import { navigate } from '../../app/router';
import { CouncilNote, PolicyProbe, councilTabs } from '#adapter/council';
import { TEXT, useNeedsMfa } from '#adapter/ui';
import { Sheet } from '../../design/components/Sheet';
import { Avatar, Button, EmptyState, Segmented } from '../../design/components/primitives';

interface Tab {
  group: string;
  value: string;
  label: string;
  on: boolean;
  render: () => ReactNode;
}

export function CouncilScreen({ tab = 'cases' }: { tab?: string }) {
  const me = useMe();
  const actor = useApp((s) => s.actor);
  const access = useApp(hasCouncil);
  const tabs: Tab[] = [
    { group: 'Team', value: 'cases', label: 'Meldungen', on: !!actor && canSomewhere(actor, 'report.read'), render: () => <Cases /> },
    ...councilTabs(),
    { group: 'Betrieb', value: 'audit', label: 'Audit', on: permit('audit.read').allowed, render: () => <Audit /> },
    { group: 'Team', value: 'rights', label: 'Rechte', on: true, render: () => <Rights /> },
  ].filter((t) => t.on);
  const needsMfa = useNeedsMfa();
  if (needsMfa) {
    return (
      <div className="screen screen--center">
        <EmptyState icon={<ShieldCheck size={22} />} title="Zweiten Faktor einrichten" action={<Button onClick={() => navigate('/profile/mfa')}>Einrichtung starten</Button>}>
          Für den Council brauchst du zusätzlich zum Passwort eine Authenticator-App. Richte sie unter Konto und Sicherheit ein, um deine Teamrechte zu nutzen.
        </EmptyState>
      </div>
    );
  }
  if (!me || !actor || !access) {
    return (
      <div className="screen screen--center">
        <EmptyState icon={<ShieldAlert size={22} />} title="Kein Zugriff" action={<Button onClick={() => navigate('/global')}>Zum Global Chat</Button>}>
          Der Council-Arbeitsbereich ist nur für freigegebene Teamrollen sichtbar.
        </EmptyState>
      </div>
    );
  }
  const t = tabs.find((x) => x.value === tab) ?? tabs[0]!;
  const groups = [...new Set(tabs.map((x) => x.group))];
  return (
    <div className="screen screen--page">
      <div className="page page--wide">
        <header className="page-head page-head--council">
          <div>
            <h1 className="page-head__title display">Council</h1>
            <p className="page-head__sub">
              Arbeitsbereich für {me.nick} · {[...new Set(actor.grants.map((g) => roleLabel(g.role)))].join(', ')} <CouncilNote />
            </p>
          </div>
        </header>
        <select className="council-picker" aria-label="Council-Bereich" value={t.value} onChange={(event) => navigate('/council/' + event.target.value)}>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {tabs
                .filter((x) => x.group === g)
                .map((x) => (
                  <option key={x.value} value={x.value}>
                    {x.label}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        <div className="council-frame">
          <nav className="council-nav" aria-label="Council-Bereiche">
            {groups.map((g) => (
              <div key={g}>
                <h2>{g}</h2>
                {tabs
                  .filter((x) => x.group === g)
                  .map((x) => (
                    <button key={x.value} aria-current={x.value === t.value ? 'page' : undefined} onClick={() => navigate(`/council/${x.value}`)}>
                      {x.label}
                    </button>
                  ))}
              </div>
            ))}
          </nav>
          <div className="council-body">
            <h2 className="council-body__title">{t.label}</h2>
            {t.render()}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- cases */

const dtFmt = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
/** Enough to recognise an entry; the full id is in the title and in the export. */
const shortId = (id: string) => (/^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(id) ? id.slice(0, 8) : id);
const catLabel = (c: string) => REPORT_CATEGORIES.find((x) => x.id === c)?.label ?? c;
const PRIORITY_LABEL = { low: 'Niedrig', normal: 'Normal', high: 'Hoch', critical: 'Kritisch' } as const;

function Cases() {
  const cases = useApp((s) => s.cases);
  const elsewhere = useApp((s) => s.casesElsewhere);
  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState<'open' | 'all'>('open');
  const list = cases.filter((c) => filter === 'all' || c.status !== 'resolved');
  const current = cases.find((c) => c.id === open) ?? null;
  useEffect(() => void loadCases(filter === 'all'), [filter]);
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
        <span className="muted num">{list.length === 1 ? '1 Fall' : `${list.length} Fälle`}</span>
      </div>
      {!!elsewhere && <p className="hint">{elsewhere === 1 ? 'Eine weitere Meldung wartet' : `${elsewhere} weitere Meldungen warten`} in geschützten Räumen. Einsehen kann sie nur die dort zugewiesene Moderation.</p>}
      {list.length === 0 ? (
        <EmptyState icon={<Done size={22} />} title="Keine offenen Meldungen">
          {TEXT.noCases}
        </EmptyState>
      ) : (
        <ul className="case-list">
          {list.map((c) => (
            <li key={c.id}>
              <button className="case-row" onClick={() => setOpen(c.id)}>
                <span className={`prio prio--${c.priority}`}>{PRIORITY_LABEL[c.priority]}</span>
                <span className="case-row__main">
                  <span className="case-row__title">{catLabel(c.category)}</span>
                  <span className="case-row__excerpt truncate">{c.excerpt ?? c.note ?? (c.object ? REPORT_OBJECT[c.object.type] : 'Profilmeldung')}</span>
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
  const [hours, setHours] = useState(24);
  const [alsoRemove, setAlsoRemove] = useState(false);
  const [busy, setBusy] = useState(false);
  const actor = useApp((s) => s.actor);
  if (!c || !actor) return null;
  const own = c.conflict ? { allowed: false, reason: 'Du bist an diesem Fall beteiligt. Eine andere Person entscheidet.' } : mayDecideCase(actor, c, []);
  const act = async (e: Parameters<typeof caseTransition>[1]) => {
    setBusy(true);
    await caseTransition(c.id, e);
    setBusy(false);
  };
  const subject = profiles[c.subjectId];
  const actions = (['none', 'warn', 'remove-message', 'timeout', 'room-ban', 'restrict', 'suspend'] as ModerationActionKind[]).filter((a) => (a !== 'suspend' || permit('user.suspend').allowed) && (a !== 'remove-message' || c.messageId) && (a !== 'room-ban' || (c.channelId && !c.channelId.startsWith('dm:') && c.channelId !== 'global')));
  return (
    <Sheet open onClose={onClose} title={catLabel(c.category)} subtitle={`Fall ${'number' in c ? String(c.number) : c.id} · ${CASE_STATUS_LABEL[c.status]}`} size="lg">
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
      {c.object && (
        <p className="hint">
          Gemeldet: {REPORT_OBJECT[c.object.type]}.{' '}
          <button className="text-link" onClick={() => navigate({ event: `/termine/${c.object!.id}`, listing: '/council/market', traffic: '/council/traffic' }[c.object!.type])}>
            Ansehen
          </button>
        </p>
      )}
      <blockquote className="case-context">{c.excerpt ?? (c.object ? 'Ohne Text.' : 'Profilmeldung ohne Nachrichtenbezug.')}</blockquote>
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

      {!own.allowed && <p className="banner banner--accent">{own.reason}</p>}
      {c.status !== 'resolved' ? (
        <>
          <div className="row-wrap">
            {own.allowed && (c.status === 'open' || c.status === 'escalated') ? (
              <Button disabled={busy} onClick={() => void act('assign')}>
                Übernehmen
              </Button>
            ) : null}
            {own.allowed && c.status === 'assigned' && (
              <Button disabled={busy} onClick={() => void act('start-review')}>
                Prüfung beginnen
              </Button>
            )}
            {c.status !== 'escalated' && (
              <Button variant="ghost" disabled={busy} onClick={() => void act('escalate')}>
                Eskalieren
              </Button>
            )}
          </div>
          {own.allowed && (c.status === 'assigned' || c.status === 'review' || c.status === 'escalated') && (
            <div className="resolve">
              <h3 className="field-label">Abschließen</h3>
              <div className="chips">
                {actions.map((a) => (
                  <button key={a} className={`chip ${action === a ? 'is-on' : ''}`} aria-pressed={action === a} onClick={() => setAction(a)}>
                    {ACTION_LABEL[a]}
                  </button>
                ))}
              </div>
              {action === 'timeout' && (
                <label className="field">
                  <span className="field-label">Dauer</span>
                  <select className="input" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
                    <option value={1}>1 Stunde</option>
                    <option value={24}>24 Stunden</option>
                    <option value={72}>3 Tage</option>
                    <option value={168}>7 Tage</option>
                    <option value={720}>30 Tage</option>
                  </select>
                </label>
              )}
              {c.messageId && action !== 'none' && action !== 'remove-message' && (
                <label className="check">
                  <input type="checkbox" checked={alsoRemove} onChange={(e) => setAlsoRemove(e.target.checked)} />
                  <span>Gemeldete Nachricht zusätzlich entfernen</span>
                </label>
              )}
              <label className="field">
                <span className="field-label">Begründung (Pflicht, wird protokolliert)</span>
                <textarea className="input input--area" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Nachvollziehbare Begründung …" />
              </label>
              <Button
                variant={action === 'suspend' ? 'danger' : 'primary'}
                disabled={busy || reason.trim().length < 8}
                onClick={async () => {
                  setBusy(true);
                  const done = await resolveCase(c.id, { action, reason: reason.trim(), hours: action === 'timeout' ? hours : undefined, removeMessage: (alsoRemove && !!c.messageId) || undefined });
                  setBusy(false);
                  if (done) setReason('');
                }}
              >
                {ACTION_LABEL[action]} und abschließen
              </Button>
              {action === 'suspend' && <p className="hint">Eine Sperre beendet sofort alle Sitzungen. Die Person kann einmal Widerspruch einlegen.</p>}
            </div>
          )}
        </>
      ) : (
        <div className="row-wrap">
          <p className="hint">
            Abgeschlossen: {c.action ? ACTION_LABEL[c.action] : '—'}. {c.reason}
          </p>
          {own.allowed && (
            <Button variant="ghost" disabled={busy} onClick={() => void act('reopen')}>
              Wieder öffnen
            </Button>
          )}
        </div>
      )}
    </Sheet>
  );
}

/* ------------------------------------------------------------------- audit */

/** Wide tables scroll sideways: reachable and scrollable with the keyboard as well. */
function TableWrap({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="table-wrap" role="region" aria-label={label} tabIndex={0}>
      {children}
    </div>
  );
}

function Audit() {
  const events = useApp((s) => s.audit);
  const profiles = useApp((s) => s.profiles);
  const canRead = useApp(() => permit('audit.read').allowed);
  const [outcome, setOutcome] = useState<'all' | AuditEvent['outcome']>('all');
  const [q, setQ] = useState('');
  const [more, setMore] = useState(false);
  const [searched, setSearched] = useState(false);
  const filter = { q: q.trim() || undefined, outcome: outcome === 'all' ? undefined : outcome };
  useEffect(() => {
    let current = true;
    const t = setTimeout(() => void loadAudit(filter).then((r) => current && (setMore(r.more), setSearched(r.searched))), 250);
    return () => {
      current = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, outcome]);
  const list = useMemo(
    () => events.filter((e) => searched || (outcome === 'all' || e.outcome === outcome) && (!q || `${e.action} ${e.objectId} ${profiles[e.actorId]?.nick ?? e.actorId}`.toLowerCase().includes(q.toLowerCase()))),
    [events, outcome, q, profiles, searched],
  );
  if (!canRead) {
    return (
      <EmptyState icon={<Scroll size={22} />} title="Audit nur für Senior-Rollen">
        Deine Rolle darf das Audit-Protokoll nicht einsehen.
      </EmptyState>
    );
  }
  const exportJson = () => {
    const blob = new Blob([JSON.stringify(list, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'onyviq-audit.json';
    a.click();
    URL.revokeObjectURL(a.href);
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
      <p className="hint">{TEXT.auditNote}</p>
      <TableWrap label="Audit-Protokoll">
        <table className="table table--stack">
          <thead>
            <tr>
              <th>Ortszeit</th>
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
                <td className="num" data-label="Ortszeit">{new Date(e.at).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}</td>
                <td data-label="Person">
                  {profiles[e.actorId]?.nick ?? e.actorId}
                  <div className="muted small">{e.actorRoles.filter((r) => r !== 'member').join(', ') || 'member'}</div>
                </td>
                <td data-label="Aktion">
                  <code>{e.action}</code>
                  <div className="muted small">{e.permission}</div>
                </td>
                <td data-label="Objekt">
                  {e.objectType} <span className="muted small" title={e.objectId}>{shortId(e.objectId)}</span>
                </td>
                <td data-label="Ergebnis">
                  <span className={`outcome outcome--${e.outcome}`}>{e.outcome === 'success' ? 'Erfolg' : e.outcome === 'denied' ? 'Verweigert' : 'Fehler'}</span>
                </td>
                <td className="small" data-label="Begründung / Änderung">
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
      </TableWrap>
      {more && (
        <Button variant="ghost" onClick={() => void loadAudit({ ...filter, more: true }).then((r) => setMore(r.more))}>
          Ältere Einträge
        </Button>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ rights */

const SHOWN_ROLES: Role[] = ['member', 'supporter', 'host', 'editor', 'moderator', 'senior-moderator', 'trustreviewer', 'administrator', 'owner'];
const SHOWN_PERMS: Permission[] = ['message.send', 'report.read', 'report.resolve', 'message.remove', 'user.suspend', 'room.create', 'room.update.own', 'room.slowmode', 'room.members', 'structure.manage', 'area.manage', 'trust.review', 'trust.appeal', 'article.publish', 'role.assign', 'audit.read', 'flags.manage'];

function Rights() {
  return (
    <>
      <p className="hint">Nur ausdrücklich zugewiesene Rollen geben Rechte im jeweiligen Bereich. Rang, Titel und Darstellung ändern daran nichts. {TEXT.rightsNote}</p>
      <TableWrap label="Berechtigungen je Rolle">
        <table className="table table--matrix">
          <thead>
            <tr>
              <th>Berechtigung</th>
              {SHOWN_ROLES.map((r) => (
                <th key={r}>{roleLabel(r)}</th>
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
      </TableWrap>
      {PolicyProbe && <PolicyProbe />}
    </>
  );
}
