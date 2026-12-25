import { useCallback, useEffect, useState } from 'react';
import { BellRing, Download, KeyRound, LogOut, MonitorSmartphone, ShieldCheck, Trash2 } from 'lucide-react';
import { PASSWORD_MIN } from '../../../domain/registration';
import { toast, useApp } from '../../../state/core';
import { BUILD } from '../../../app/build';
import { Button, Section } from '../../../design/components/primitives';
import { Sheet } from '../../../design/components/Sheet';
import { attempt, signOut } from '../actions';
import { api, messageOf } from '../client';
import { refresh, signedOut } from '../live';
import { currentPush, disablePush, enablePush, pushSupported } from '../push';
import { useAccount } from '../state';
import { Field, Problem, dateTime, useSubmit } from './form';
import { LegalLinks, SanctionCard } from './parts';

interface SessionRow {
  id: string;
  device: string;
  createdAt: number;
  seenAt: number;
  current: boolean;
}

type Panel = 'password' | 'mfa' | 'sessions' | 'delete' | null;

export function AccountSection() {
  const a = useAccount((s) => s.account);
  const mail = useApp((s) => s.features.mail);
  const [panel, setPanel] = useState<Panel>(null);
  const close = useCallback(() => setPanel(null), []);
  if (!a) return null;
  return (
    <Section title="Konto und Sicherheit" id="sec-account">
      {a.sanctions.map((s) => (
        <SanctionCard key={s.id} s={s} />
      ))}
      <p className="hint">
        Angemeldet mit {a.email} · seit {dateTime(a.createdAt)}
      </p>
      {!a.emailVerified && mail && (
        <div className="row-wrap">
          <span className="hint">Deine E-Mail-Adresse ist noch nicht bestätigt.</span>
          <Button size="sm" onClick={() => void attempt(() => api('POST', '/verify/send')).then((r) => r && toast('Bestätigungslink gesendet', 'positive'))}>
            Link senden
          </Button>
        </div>
      )}
      <div className="row-wrap">
        <Button icon={<KeyRound size={16} />} onClick={() => setPanel('password')}>
          Passwort ändern
        </Button>
        <Button icon={<ShieldCheck size={16} />} onClick={() => setPanel('mfa')}>
          Zweiter Faktor: {a.mfa ? 'an' : 'aus'}
        </Button>
        <Button icon={<MonitorSmartphone size={16} />} onClick={() => setPanel('sessions')}>
          Angemeldete Geräte
        </Button>
      </div>
      <div className="row-wrap">
        <a className="btn btn--ghost btn--md" href="/api/export" download>
          <span className="btn__icon" aria-hidden="true">
            <Download size={16} />
          </span>
          <span className="btn__label">Meine Daten herunterladen</span>
        </a>
        <Button variant="ghost" icon={<LogOut size={16} />} onClick={() => void signOut()}>
          Abmelden
        </Button>
        <Button variant="ghost" className="btn--danger-text" icon={<Trash2 size={16} />} onClick={() => setPanel('delete')}>
          Konto löschen
        </Button>
      </div>
      <LegalLinks />
      <p className="hint num">
        Version {BUILD.version} · {BUILD.commit}
      </p>
      {panel === 'password' && <PasswordSheet onClose={close} />}
      {panel === 'mfa' && <MfaSheet onClose={close} enabled={a.mfa} />}
      {panel === 'sessions' && <SessionsSheet onClose={close} />}
      {panel === 'delete' && <DeleteSheet onClose={close} />}
    </Section>
  );
}

function PasswordSheet({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const { busy, failure, run } = useSubmit();
  return (
    <Sheet open onClose={onClose} kind="dialog" size="sm" title="Passwort ändern" subtitle="Alle anderen Geräte werden dabei abgemeldet." initialFocus="input">
      <form
        className="reg-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!(await run(() => api('POST', '/password', { current, password })))) return;
          toast('Passwort geändert', 'positive');
          onClose();
        }}
      >
        <Field label="Aktuelles Passwort" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        <Field label="Neues Passwort" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} error={failure?.fields.password} hint={`Mindestens ${PASSWORD_MIN} Zeichen.`} />
        <Problem failure={failure} />
        <Button variant="primary" block type="submit" disabled={busy || !current || password.length < PASSWORD_MIN}>
          Speichern
        </Button>
      </form>
    </Sheet>
  );
}

function MfaSheet({ onClose, enabled }: { onClose: () => void; enabled: boolean }) {
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [recovery, setRecovery] = useState<string[] | null>(null);
  const { busy, failure, run } = useSubmit();

  if (recovery) {
    return (
      <Sheet open onClose={onClose} kind="dialog" size="sm" title="Wiederherstellungscodes" subtitle="Jeder Code gilt einmal. Sie werden nur jetzt angezeigt.">
        <ul className="codes num">
          {recovery.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <p className="hint">Bewahre sie außerhalb deines Handys auf. Ohne Authenticator-App und ohne Code kommst du nicht mehr in dein Konto.</p>
        <Button variant="primary" block onClick={onClose}>
          Ich habe die Codes gesichert
        </Button>
      </Sheet>
    );
  }
  return (
    <Sheet open onClose={onClose} kind="dialog" size="sm" title="Zweiter Faktor" subtitle={enabled ? 'Beim Anmelden wird zusätzlich ein Code verlangt.' : 'Ein Code aus einer Authenticator-App schützt dein Konto zusätzlich zum Passwort.'} initialFocus="input">
      <form
        className="reg-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (enabled) {
            if (await run(() => api('POST', '/2fa/disable', { password }))) {
              toast('Zweiter Faktor ausgeschaltet');
              await refresh();
              onClose();
            }
          } else if (!setup) await run(async () => setSetup(await api('POST', '/2fa/start', { password })));
          else
            await run(async () => {
              setRecovery((await api<{ recovery: string[] }>('POST', '/2fa/enable', { code: code.trim() })).recovery);
              await refresh();
            });
        }}
      >
        {!setup ? (
          <Field label="Passwort" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        ) : (
          <>
            <p>
              <a className="text-link" href={setup.uri}>
                In der Authenticator-App öffnen
              </a>{' '}
              oder diesen Schlüssel dort eingeben:
            </p>
            <code className="secret">{setup.secret.replace(/(.{4})/g, '$1 ').trim()}</code>
            <Field label="Sechsstelliger Code aus der App" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} />
          </>
        )}
        <Problem failure={failure} />
        <Button variant={enabled ? 'danger' : 'primary'} block type="submit" disabled={busy || (setup ? code.trim().length < 6 : !password)}>
          {enabled ? 'Ausschalten' : setup ? 'Einschalten' : 'Weiter'}
        </Button>
      </form>
    </Sheet>
  );
}

function SessionsSheet({ onClose }: { onClose: () => void }) {
  const [list, setList] = useState<SessionRow[] | null>(null);
  const load = useCallback(() => void attempt(() => api<SessionRow[]>('GET', '/sessions')).then((r) => setList(r ?? [])), []);
  useEffect(load, [load]);
  return (
    <Sheet open onClose={onClose} title="Angemeldete Geräte" subtitle="Beende Sitzungen, die du nicht kennst, und ändere danach dein Passwort.">
      {!list ? (
        <p className="hint">Wird geladen …</p>
      ) : (
        <ul className="blocklist">
          {list.map((s) => (
            <li key={s.id}>
              <span className="truncate">
                {s.device}
                <small className="hint"> · zuletzt {dateTime(s.seenAt)}</small>
              </span>
              {s.current ? (
                <span className="hint">Dieses Gerät</span>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => void attempt(() => api('DELETE', `/sessions/${s.id}`)).then(load)}>
                  Abmelden
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

function DeleteSheet({ onClose }: { onClose: () => void }) {
  const [password, setPassword] = useState('');
  const { busy, failure, run } = useSubmit();
  return (
    <Sheet open onClose={onClose} kind="dialog" size="sm" title="Konto löschen" subtitle="Nach einer Bedenkzeit von einigen Tagen werden Profil, private Gespräche und deine Nachrichten endgültig gelöscht. Melde dich vorher wieder an, um die Löschung zu stoppen." initialFocus="input">
      <form
        className="reg-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!(await run(() => api('POST', '/account/delete', { password })))) return;
          signedOut();
          toast('Dein Konto ist zur Löschung vorgemerkt.');
        }}
      >
        <Field label="Passwort zur Bestätigung" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <Problem failure={failure} />
        <Button variant="danger" block type="submit" disabled={busy || !password}>
          Konto löschen
        </Button>
      </form>
    </Sheet>
  );
}

/** Push for this device. Absent where the server or the browser cannot do it. */
export function NotifyExtra() {
  const key = useApp((s) => s.features.pushKey);
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => void currentPush().then((s) => setOn(!!s), () => setOn(false)), []);
  const text = 'Die Schalter gelten für Hinweise in der App und für Mitteilungen auf deinen Geräten.';
  if (!key || !pushSupported()) return <p className="hint">{key ? `${text} Mitteilungen bei geschlossener App: ONYVIQ dafür zuerst zum Home-Bildschirm hinzufügen.` : text}</p>;
  return (
    <>
      <p className="hint">{text} Mitteilungen enthalten nie Namen oder Nachrichtentext.</p>
      <Button
        icon={<BellRing size={16} />}
        disabled={busy || on === null}
        onClick={async () => {
          setBusy(true);
          try {
            await (on ? disablePush() : enablePush(key));
            setOn(!on);
          } catch (e) {
            toast(messageOf(e), 'danger');
          }
          setBusy(false);
        }}
      >
        {on ? 'Mitteilungen auf diesem Gerät ausschalten' : 'Mitteilungen auf diesem Gerät einschalten'}
      </Button>
    </>
  );
}
