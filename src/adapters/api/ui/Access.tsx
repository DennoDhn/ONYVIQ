import { useEffect, useState } from 'react';
import { ChevronLeft, Clock, type Icon } from '../../../design/icons';
import { Mail, ShieldCheck, UserCheck, Verified } from '../../../design/icons/more';
import { OUTCOME_LABEL, type AccessDecision, type TrustOverview } from '../../../domain/trust';
import { toast, useApp } from '../../../state/core';
import { navigate } from '../../../app/router';
import { Button, IconButton, Section } from '../../../design/components/primitives';
import { Sheet } from '../../../design/components/Sheet';
import { attempt } from '../actions';
import { api } from '../client';
import { refresh } from '../live';
import { useAccount } from '../state';
import { dateTime } from './form';
import { useList } from './councilParts';
import './access.css';

const dateFmt = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium' });
const day = (t: number) => dateFmt.format(t);
const done = async (fn: () => Promise<unknown>) => (await attempt(async () => (await fn(), true))) === true;

/** What this person has proven, may enter, has asked for, and what was decided. */
export function AccessScreen() {
  const mail = useApp((s) => s.features.mail);
  const { data, state, reload } = useList(() => attempt(() => api<TrustOverview>('GET', '/trust')));
  const account = useAccount((s) => s.account);
  const [complaint, setComplaint] = useState<AccessDecision | null>(null);
  const [check, setCheck] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // Something was decided meanwhile: the server says so, the account is loaded again, and so is this page.
  useEffect(() => void (account && reload()), [account, reload]);
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    const ok = await done(fn);
    await reload();
    setBusy(false);
    return ok;
  };
  return (
    <div className="screen screen--page">
      <div className="page">
        <header className="page-head page-head--sub">
          <IconButton label="Zurück zum Profil" icon={<ChevronLeft size={22} />} onClick={() => navigate('/profile')} />
          <h1 className="page-head__title display">Vertrauen und Zugänge</h1>
        </header>
        <p className="hint">Jeder Punkt steht für sich. Ein Nachweis öffnet nicht automatisch Räume, und eine Freigabe ersetzt keinen Nachweis. Andere Mitglieder sehen davon nichts.</p>
        {state}
        {data && (
          <>
            <Section title="Nachweise" id="sec-proofs">
              <ul className="proofs">
                <Proof icon={UserCheck} name="Altersangabe" state={data.declaredAdult ? `Selbst bestätigt am ${day(data.declaredAdult)}. Das ist kein geprüfter Nachweis.` : 'Nicht bestätigt'} ok={!!data.declaredAdult} />
                <Proof icon={Mail} name="E-Mail-Adresse" state={data.email ? `Bestätigt am ${day(data.email)}` : mail ? 'Noch nicht bestätigt. Das geht im Profil unter „Konto“.' : 'Der E-Mail-Versand ist derzeit deaktiviert.'} ok={!!data.email} />
                {data.proofs.map((p) => (
                  <Proof
                    key={p.kind}
                    icon={Verified}
                    name={p.kind === 'adult' ? 'Nachgewiesene Volljährigkeit' : 'Geprüfte Identität'}
                    ok={!!p.validUntil}
                    state={p.validUntil ? `Gültig bis ${day(p.validUntil)}` : p.expired ? 'Abgelaufen' : p.available ? 'Nicht nachgewiesen' : 'Noch nicht möglich. Der Betreiber hat dafür noch kein Verfahren eingerichtet.'}
                  >
                    {p.simulated && <small className="request-tag">Testverfahren ohne Beweiskraft</small>}
                    {p.available && (
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          const r = await attempt(() => api<{ id: string; redirect: string | null }>('POST', '/trust/proofs', { kind: p.kind }));
                          setBusy(false);
                          if (r?.redirect) location.assign(r.redirect);
                          else if (r) setCheck({ id: r.id, name: p.name });
                        }}
                      >
                        {p.validUntil || p.expired ? 'Erneuern' : 'Nachweis erbringen'}
                      </Button>
                    )}
                  </Proof>
                ))}
                {data.roleChecked && <Proof icon={ShieldCheck} name="Rollenprüfung für das Team" state={`Bestanden am ${day(data.roleChecked)}`} ok />}
              </ul>
              <p className="hint">ONYVIQ speichert von einer Prüfung nur Ergebnis, Anbieter, Belegnummer und Ablaufdatum. Keine Ausweiskopien.</p>
            </Section>

            <Section title="Offene Anfragen" id="sec-requests">
              {!data.requests.length && <p className="hint">Keine.</p>}
              <ul className="blocklist">
                {data.requests.map((r) => (
                  <li key={r.id}>
                    <span>
                      {r.name} <small className="hint">· seit {day(r.at)}</small>
                    </span>
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act(() => api('POST', `/trust/requests/${r.id}/withdraw`)).then(() => refresh())}>
                      Zurückziehen
                    </Button>
                  </li>
                ))}
              </ul>
            </Section>

            <Section title="Deine Freigaben" id="sec-clearances">
              {!data.clearances.length && <p className="hint">Keine. Offene Räume brauchen keine Freigabe.</p>}
              <ul className="blocklist">
                {data.clearances.map((c) => (
                  <li key={c.kind + c.target}>
                    <button className="text-link" onClick={() => navigate(c.kind === 'room' ? `/rooms/${c.target}` : `/${c.target}`)}>
                      {c.name}
                    </button>
                    <small className="hint num">{c.until ? `bis ${day(c.until)}` : 'ohne Ablauf'}</small>
                  </li>
                ))}
              </ul>
            </Section>

            <Section title="Entscheidungen" id="sec-decisions">
              {!data.decisions.length && <p className="hint">Noch keine.</p>}
              <ul className="cards">
                {data.decisions.map((d) => (
                  <li key={d.id} className="sanction">
                    <h3>
                      {OUTCOME_LABEL[d.outcome]}: {d.name}
                    </h3>
                    <p>{d.reason}</p>
                    <p className="hint num">
                      {dateTime(d.at)}
                      {d.validUntil && ` · gültig bis ${day(d.validUntil)}`}
                    </p>
                    {d.complaint ? (
                      <p>
                        <strong>{d.complaint.status === 'open' ? 'Deine Beschwerde wird geprüft.' : d.complaint.status === 'overturned' ? 'Deine Beschwerde hatte Erfolg.' : 'Deine Beschwerde wurde abgelehnt.'}</strong> {d.complaint.answer}
                      </p>
                    ) : (
                      ['rejected', 'revoked', 'excluded'].includes(d.outcome) && (
                        <div className="row-end">
                          <Button size="sm" onClick={() => setComplaint(d)}>
                            Beschwerde einlegen
                          </Button>
                        </div>
                      )
                    )}
                  </li>
                ))}
              </ul>
            </Section>
          </>
        )}
      </div>
      {complaint && (
        <ComplaintSheet
          d={complaint}
          onClose={() => setComplaint(null)}
          onSend={async (text) => {
            const ok = await act(() => api('POST', `/trust/decisions/${complaint.id}/complaint`, { text }));
            if (ok) toast('Deine Beschwerde ist beim Team.', 'positive');
            return ok;
          }}
        />
      )}
      {check && (
        <Sheet open onClose={() => setCheck(null)} kind="dialog" size="sm" title={`${check.name}: Testverfahren`} subtitle="Diese Prüfung ist erfunden und nur in Entwicklung und Test möglich. Sie beweist nichts.">
          <div className="row-end">
            {(['fail', 'pass'] as const).map((token) => (
              <Button
                key={token}
                variant={token === 'pass' ? 'primary' : 'secondary'}
                disabled={busy}
                onClick={async () => {
                  await act(() => api('POST', `/trust/proofs/${check.id}`, { token }));
                  setCheck(null);
                  await refresh();
                }}
              >
                {token === 'pass' ? 'Als bestanden melden' : 'Als nicht bestanden melden'}
              </Button>
            ))}
          </div>
        </Sheet>
      )}
    </div>
  );
}

function Proof({ icon: Icon, name, state, ok, children }: { icon: Icon; name: string; state: string; ok: boolean; children?: React.ReactNode }) {
  return (
    <li className={`proof ${ok ? 'is-ok' : ''}`}>
      {ok ? <Icon size={20} aria-hidden="true" /> : <Clock size={20} aria-hidden="true" />}
      <span className="proof__text">
        <strong>{name}</strong>
        <span>{state}</span>
        {children}
      </span>
    </li>
  );
}

function ComplaintSheet({ d, onSend, onClose }: { d: AccessDecision; onSend: (text: string) => Promise<boolean>; onClose: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open onClose={onClose} kind="dialog" size="sm" title="Beschwerde einlegen" subtitle={`${OUTCOME_LABEL[d.outcome]}: ${d.name}. Eine andere Person prüft die Entscheidung. Das geht einmal je Entscheidung.`}>
      <form
        className="reg-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const ok = await onSend(text.trim());
          setBusy(false);
          if (ok) onClose();
        }}
      >
        <label className="field">
          <span className="field-label">Was spricht gegen die Entscheidung?</span>
          <textarea className="input input--area" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} />
        </label>
        <Button variant="primary" block type="submit" disabled={busy || text.trim().length < 10}>
          Absenden
        </Button>
      </form>
    </Sheet>
  );
}
