import { useCallback, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { BellRing, Compass, Download, Fingerprint, Mail, KeyRound, LifeBuoy, Lightbulb, LogOut, MonitorSmartphone, Newspaper, ShieldCheck, Trash2 } from 'lucide-react';
import { PASSWORD_MIN } from '../../../domain/registration';
import { toast, useApp } from '../../../state/core';
import { navigate, useRoute } from '../../../app/router';
import { Button, Section, Toggle } from '../../../design/components/primitives';
import { Sheet } from '../../../design/components/Sheet';
import { attempt } from '../actions';
import { setPrefs, signOut } from '../later';
import { platform } from '../platform';
import { RegionForm } from './Region';
import { ui } from '../../../state/ui';
import { api, messageOf } from '../client';
import { refresh, signedOut } from '../live';
import { RANK_META } from '../../../domain/reputation';
import type { Rank } from '../../../domain/types';
import { addPasskey, passkeysSupported } from '../passkey';
import { currentPush, disablePush, enablePush, pushSupported } from '../push';
import { useAccount } from '../state';
import { Field, PasswordField, Problem, dateTime, useSubmit } from './form';
import { LegalLinks, SanctionCard } from './parts';

interface SessionRow {
  id: string;
  device: string;
  createdAt: number;
  seenAt: number;
  current: boolean;
}

type Panel = 'email' | 'password' | 'passkeys' | 'mfa' | 'sessions' | 'delete' | null;

export function AccountSection() {
  const a = useAccount((s) => s.account);
  const mail = useApp((s) => s.features.mail);
  const direct = useRoute().parts[1] === 'mfa';
  const [selected, setPanel] = useState<Panel>(null);
  const panel = direct ? 'mfa' : selected;
  const close = useCallback(() => {
    setPanel(null);
    if (direct) navigate('/profile');
  }, [direct]);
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
      {a.mailProblem && (
        <p className="form-error" role="status">
          E-Mails an deine Adresse kommen nicht an. Ohne gültige Adresse kannst du dein Passwort nicht zurücksetzen. Bitte trage eine andere ein.
        </p>
      )}
      <div className="row-wrap">
        {mail && (
          <Button icon={<Mail size={16} />} onClick={() => setPanel('email')}>
            E-Mail-Adresse ändern
          </Button>
        )}
        <Button icon={<KeyRound size={16} />} onClick={() => setPanel('password')}>
          Passwort ändern
        </Button>
        <Button icon={<Fingerprint size={16} />} onClick={() => setPanel('passkeys')}>
          Passkeys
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
      {panel === 'email' && <EmailSheet onClose={close} />}
      {panel === 'password' && <PasswordSheet onClose={close} />}
      {panel === 'passkeys' && <PasskeySheet onClose={close} />}
      {panel === 'mfa' && <MfaSheet onClose={close} enabled={a.mfa} />}
      {panel === 'sessions' && <SessionsSheet onClose={close} />}
      {panel === 'delete' && <DeleteSheet onClose={close} />}
    </Section>
  );
}

/** The new address counts only after the link sent to it was opened. The old address is told about it. */
function EmailSheet({ onClose }: { onClose: () => void }) {
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const { busy, failure, run } = useSubmit();
  return (
    <Sheet open onClose={onClose} kind="dialog" size="sm" title="E-Mail-Adresse ändern" subtitle="Wir senden einen Link an die neue Adresse. Bis du ihn öffnest, gilt die alte." initialFocus="input">
      <form
        className="reg-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!(await run(() => platform.changeEmail(password, email.trim())))) return;
          toast('Bestätigungslink gesendet', 'positive');
          onClose();
        }}
      >
        <Field label="Neue E-Mail-Adresse" type="email" autoComplete="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} error={failure?.fields.email} />
        <PasswordField label="Passwort zur Bestätigung" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <Problem failure={failure} />
        <Button variant="primary" block type="submit" disabled={busy || !password || !email.includes('@')}>
          Link senden
        </Button>
      </form>
    </Sheet>
  );
}

/** Region, help, taking part, mails, statistics. Between the settings and the account. */
export function MoreSection() {
  const prefs = useApp((s) => s.prefs);
  const { mail, support, wishes, newsletter, statistics } = useApp((s) => s.features);
  const [region, setRegion] = useState(false);
  return (
    <>
      <Section title="Region" id="sec-region">
        <p className="hint">Freiwillig, für regionale Vorschläge. Andere Mitglieder sehen sie nicht.</p>
        {region ? <RegionForm /> : <Button onClick={() => setRegion(true)}>Region ansehen oder ändern</Button>}
      </Section>
      <Section title="Hilfe und Mitgestalten" id="sec-help">
        <div className="row-wrap">
          {support && (
            <Button icon={<LifeBuoy size={16} />} onClick={() => navigate('/support')}>
              Hilfe und Support
            </Button>
          )}
          {wishes && (
            <Button icon={<Lightbulb size={16} />} onClick={() => navigate('/wishes')}>
              Wünsche und Ideen
            </Button>
          )}
          {newsletter && mail && (
            <Button icon={<Newspaper size={16} />} onClick={() => navigate('/newsletter')}>
              Newsletter
            </Button>
          )}
          <Button variant="ghost" icon={<Compass size={16} />} onClick={() => ui.setOnboarding(true)}>
            Erste Schritte zeigen
          </Button>
        </div>
      </Section>
      {(mail || statistics) && (
        <Section title="E-Mails und Statistik" id="sec-mail">
          {mail && support && <Toggle id="pref-mail-tickets" checked={prefs.mailTickets} onChange={(v) => void setPrefs({ mailTickets: v })} label="E-Mail bei Antworten des Supports" />}
          {mail && <Toggle id="pref-mail-digest" checked={prefs.mailDigest} onChange={(v) => void setPrefs({ mailDigest: v })} label="Tägliche Erinnerung per E-Mail" description="Höchstens eine am Tag und nur, wenn etwas auf dich wartet. Ohne Namen und Inhalte." />}
          {statistics && <Toggle id="pref-statistics" checked={prefs.statistics} onChange={(v) => void setPrefs({ statistics: v })} label="In der Statistik mitzählen" description="Nur Summen, ohne Namen, Verlauf oder Inhalte. Keine Dienste von Dritten." />}
          {mail && <p className="hint">Nachrichten zu Passwort, Sicherheit und Löschung deines Kontos bekommst du immer.</p>}
        </Section>
      )}
    </>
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
        <PasswordField label="Aktuelles Passwort" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        <PasswordField label="Neues Passwort" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} error={failure?.fields.password} hint={`Mindestens ${PASSWORD_MIN} Zeichen.`} />
        <Problem failure={failure} />
        <Button variant="primary" block type="submit" disabled={busy || !current || password.length < PASSWORD_MIN}>
          Speichern
        </Button>
      </form>
    </Sheet>
  );
}

interface PasskeyRow {
  id: string;
  label: string;
  synced: boolean;
  createdAt: number;
  usedAt?: number;
}

const DEVICE = /iPhone/.test(navigator.userAgent) ? 'iPhone' : /iPad/.test(navigator.userAgent) ? 'iPad' : /Android/.test(navigator.userAgent) ? 'Android-Gerät' : /Mac/.test(navigator.userAgent) ? 'Mac' : /Windows/.test(navigator.userAgent) ? 'Windows-Gerät' : 'Mein Gerät';

/** Sign in with fingerprint, face or PIN. Every change needs the password, which also stays the way back. */
function PasskeySheet({ onClose }: { onClose: () => void }) {
  const [list, setList] = useState<PasskeyRow[] | null>(null);
  const [step, setStep] = useState<{ remove?: PasskeyRow } | null>(null);
  const [password, setPassword] = useState('');
  const [label, setLabel] = useState(DEVICE);
  const { busy, failure, setFailure, run } = useSubmit();
  const load = useCallback(() => void attempt(() => api<PasskeyRow[]>('GET', '/passkeys')).then((r) => setList(r ?? [])), []);
  useEffect(load, [load]);
  const begin = (s: typeof step) => (setPassword(''), setFailure(null), setStep(s));
  if (step) {
    const { remove } = step;
    return (
      <Sheet open onClose={() => begin(null)} kind="dialog" size="sm" title={remove ? 'Passkey entfernen' : 'Passkey einrichten'} subtitle={remove ? `„${remove.label}“ kann sich danach nicht mehr anmelden. Seine Sitzungen enden sofort.` : 'Danach fragt dein Gerät nach Fingerabdruck, Gesicht oder PIN.'} initialFocus="input">
        <form
          className="reg-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!(await run(() => (remove ? api('POST', `/passkeys/${remove.id}/remove`, { password }) : addPasskey(password, label.trim()))))) return;
            toast(remove ? 'Passkey entfernt' : 'Passkey eingerichtet', 'positive');
            begin(null);
            load();
          }}
        >
          {!remove && <Field label="Name des Geräts" value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} />}
          <PasswordField label="Passwort" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <Problem failure={failure} />
          <Button variant={remove ? 'danger' : 'primary'} block type="submit" disabled={busy || !password || !label.trim()}>
            {remove ? 'Entfernen' : 'Weiter'}
          </Button>
        </form>
      </Sheet>
    );
  }
  return (
    <Sheet open onClose={onClose} title="Passkeys" subtitle="Anmelden ohne Passwort, mit Fingerabdruck, Gesicht oder PIN deines Geräts. Ein Passkey zählt auch als zweiter Faktor.">
      {!list ? (
        <p className="hint">Wird geladen …</p>
      ) : list.length ? (
        <ul className="blocklist">
          {list.map((k) => (
            <li key={k.id}>
              <span className="truncate">
                {k.label}
                <small className="hint"> · {k.usedAt ? `zuletzt ${dateTime(k.usedAt)}` : `seit ${dateTime(k.createdAt)}`}</small>
              </span>
              <Button size="sm" variant="ghost" onClick={() => begin({ remove: k })}>
                Entfernen
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="hint">Noch kein Passkey eingerichtet.</p>
      )}
      {passkeysSupported() ? (
        <Button variant="primary" block icon={<Fingerprint size={16} />} disabled={!list} onClick={() => begin({})}>
          Passkey einrichten
        </Button>
      ) : (
        <p className="hint">Dieser Browser kann keine Passkeys einrichten.</p>
      )}
      <p className="hint">Gerät verloren? Melde dich mit deinem Passwort an und entferne den Passkey hier. Dein Fingerabdruck oder Gesicht verlässt dein Gerät nie.</p>
    </Sheet>
  );
}

interface Basis {
  score: number;
  next: { rank: Rank; at: number } | null;
  people: number;
  reviewed: number;
  hosted: number;
  sanctions: number;
  months: number;
}

/** What the own rank rests on. Only visible to the person. */
export function RankBasis() {
  const [b, setB] = useState<Basis | null>(null);
  useEffect(() => void api<Basis>('GET', '/recognition').then(setB, () => {}), []);
  if (!b) return null;
  return (
    <div className="setting-block">
      <span className="field-label">Worauf dein Rank beruht</span>
      <dl className="facts">
        <div>
          <dt>Dank von</dt>
          <dd className="num">{b.people === 1 ? '1 Person' : `${b.people} Personen`}</dd>
        </div>
        <div>
          <dt>Geprüfte Beiträge</dt>
          <dd className="num">{b.reviewed}</dd>
        </div>
        <div>
          <dt>Veranstaltungen als Host</dt>
          <dd className="num">{b.hosted}</dd>
        </div>
        <div>
          <dt>Monate dabei</dt>
          <dd className="num">{b.months}</dd>
        </div>
      </dl>
      {b.next && (
        <>
          <progress className="meter" value={Math.min(b.score, b.next.at)} max={b.next.at} aria-label={`Fortschritt bis ${RANK_META[b.next.rank].label}`} />
          <p className="hint num">
            {b.score} von {b.next.at} Punkten bis {RANK_META[b.next.rank].label}. Dank erhältst du über „Hilfreich“ und „Respekt“ an deinen Nachrichten. Pro Person zählt er begrenzt, und die Zahl deiner Nachrichten zählt nie.
          </p>
        </>
      )}
      {b.sanctions > 0 && <p className="hint">Maßnahmen des letzten Jahres verringern die Punkte.</p>}
    </div>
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
          <PasswordField label="Passwort" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        ) : (
          <>
            <p>
              <a className="text-link" href={setup.uri}>
                In der Authenticator-App öffnen
              </a>{' '}
              oder diesen Schlüssel dort eingeben:
            </p>
            <QRCodeSVG value={setup.uri} size={176} marginSize={4} title="Mit der Authenticator-App scannen" style={{ maxWidth: '100%', height: 'auto', alignSelf: 'center' }} />
            <Button type="button" onClick={async () => {
              try {
                await navigator.clipboard.writeText(setup.secret);
                toast('Schlüssel kopiert. Leere danach die Zwischenablage.', 'positive');
              } catch {
                toast('Bitte den Schlüssel markieren und manuell kopieren.');
              }
            }}>Schlüssel kopieren</Button>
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
        <PasswordField label="Passwort zur Bestätigung" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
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
