import { Suspense, lazy, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { ChevronLeft, WifiOff } from '../../../design/icons';
import { Fingerprint, LogIn, UserPlus } from '../../../design/icons/more';
import { INTERESTS, type Interest } from '../../../domain/types';
import { COUNTRIES, REGIONS, type UserRegion } from '../../../domain/regions';
import { PASSWORD_MIN, UNDER_AGE_MESSAGE, isUnderAge, validateAccount, type AccountInput } from '../../../domain/registration';
import { toast, useApp } from '../../../state/core';
import { entry, navigate, useRoute } from '../../../app/router';
import { LitLogoMark } from '../../../design/Logo';
import { EclipseArc } from '../../../design/eclipse/Eclipse';
import { Button, Chip } from '../../../design/components/primitives';
import { Highlights } from '../../../modules/start/Highlights';
import { INTEREST_LABEL } from '../../../modules/identity/labels';
import { AppVersion } from '../../../app/AppVersion';
import { counted } from '../../../app/pwa';
import { api } from '../client';
import { boot, refresh } from '../live';
import { checkNick } from '../later';
import { useAccount } from '../state';
import { passkeysSupported, signInWithPasskey } from '../passkey';
import { Locked } from './Locked';
import { LegalLinks } from './parts';
import { Field, PasswordField, Problem, useSubmit } from './form';

const Landing = lazy(() => import('./Landing').then((m) => ({ default: m.Landing })));
const Waiting = lazy(() => import('./Waiting').then((m) => ({ default: m.Waiting })));
const Maintenance = lazy(() => import('./Waiting').then((m) => ({ default: m.Maintenance })));

type Mode = 'start' | 'invite' | 'login' | 'register' | 'forgot' | 'refused';

/** Everything before the chat: sign-in, registration, links from e-mails, suspended accounts. */
export function Entry() {
  const phase = useApp((s) => s.phase);
  const launch = useApp((s) => s.features.launch);
  const gate = useAccount((s) => s.gate);
  const route = useRoute();
  const [action, token, letter] = route.parts;
  // An invitation link leads straight to the form.
  const invited = action === 'join' ? token : undefined;
  const mode: Mode = invited ? 'register' : action === 'welcome' && (token === 'login' || token === 'register' || token === 'forgot' || token === 'refused' || token === 'invite') ? token : 'start';
  const setMode = (next: Mode) => navigate(next === 'start' ? '/welcome' : '/welcome/' + next);
  const back = () => setMode('start');
  useLayoutEffect(() => void document.querySelector('.welcome')?.scrollTo(0, 0), [mode, phase]);

  let body: ReactNode;
  if (action === 'verify' && token) body = <Verify token={token} />;
  else if (action === 'reset' && token) body = <Reset token={token} />;
  else if (action === 'email' && token) body = <ByLink title="Neue E-Mail-Adresse" text="Bestätige, dass diese Adresse künftig zu deinem Konto gehört." button="Adresse übernehmen" done="E-Mail-Adresse geändert" path="/email/confirm" token={token} />;
  else if (action === 'newsletter' && token && letter)
    body =
      token === 'confirm' ? (
        <ByLink title="Newsletter bestätigen" text="Danach bekommst du den Newsletter zu den gewählten Themen. Abbestellen geht jederzeit." button="Newsletter bestätigen" done="Newsletter bestellt" path="/newsletter/confirm" token={letter} />
      ) : (
        <ByLink title="Newsletter abbestellen" text="Danach senden wir dir keinen Newsletter mehr. Nachrichten zu deinem Konto bekommst du weiterhin." button="Abbestellen" done="Newsletter abbestellt" path="/newsletter/leave" token={letter} />
      );
  else if (phase === 'loading') return <div className="welcome grain" aria-busy="true" />;
  else if (phase === 'unreachable') body = <Unreachable />;
  else if (phase === 'locked') body = gate === 'waiting' ? <Waiting /> : gate ? <Maintenance /> : <Locked />;
  else if (mode === 'login') body = <Login onBack={() => setMode('start')} onForgot={() => setMode('forgot')} />;
  else if (launch?.maintenance) body = <Maintenance onLogin={() => setMode('login')} />;
  else if (mode === 'register' || mode === 'invite') body = <Register key={mode} code={invited} invited={mode === 'invite'} onBack={back} onRefused={() => setMode('refused')} />;
  else if (mode === 'forgot') body = <Forgot onBack={() => setMode('login')} />;
  else if (mode === 'refused') body = <Refused onBack={back} />;
  else if (launch && launch.mode !== 'alpha')
    return (
      <Suspense fallback={<div className="welcome grain" aria-busy="true" />}>
        <Landing onRegister={() => setMode('register')} onInvite={() => setMode('invite')} onLogin={() => setMode('login')} />
      </Suspense>
    );
  else body = <Start onMode={setMode} />;

  return (
    <div className="welcome grain">
      <div className="welcome__light" aria-hidden="true" />
      <EclipseArc className="welcome__arc" />
      <main className="welcome__inner">
        <Suspense fallback={null}>{body}</Suspense>
        {gate !== 'waiting' && <LegalLinks />}
        <AppVersion />
      </main>
    </div>
  );
}

function Start({ onMode }: { onMode: (m: Mode) => void }) {
  const registration = useApp((s) => s.features.registration);
  return (
    <>
      <header className="welcome__brand">
        <div className="welcome__mark">
          <LitLogoMark size={116} title="ONYVIQ" animated />
        </div>
        <h1 className="welcome__word">ONYVIQ</h1>
        <p className="welcome__claim display">Connect Beyond.</p>
        <p className="welcome__lead">Ein großer, ruhiger Textchat für Erwachsene. Sofort mitreden, Räume zu deinen Themen finden, privat schreiben, wenn beide es wollen.</p>
      </header>
      <div className="entry-actions">
        <Button variant="primary" size="lg" block icon={<LogIn size={18} />} onClick={() => onMode('login')}>
          Anmelden
        </Button>
        {registration !== 'closed' && (
          <Button variant="secondary" size="lg" block icon={<UserPlus size={18} />} onClick={() => onMode('register')}>
            {registration === 'invite' ? 'Mit Einladung registrieren' : 'Registrieren'}
          </Button>
        )}
        <p className="hint">{registration === 'closed' ? 'Neue Registrierungen sind zurzeit nicht möglich.' : registration === 'invite' ? 'Geschlossene Alpha: Für ein Konto brauchst du einen Einladungscode.' : 'Nur für Personen ab 18 Jahren.'}</p>
      </div>
      <Highlights
        onOpen={(path) => {
          entry.target = path;
          onMode('login');
        }}
      />
    </>
  );
}

const Back = ({ onClick }: { onClick: () => void }) => (
  <button className="register__back" type="button" onClick={onClick}>
    <ChevronLeft size={18} aria-hidden="true" /> Zurück
  </button>
);

function Panel({ title, text, onBack, children }: { title: string; text?: string; onBack?: () => void; children: ReactNode }) {
  return (
    <section className="register" aria-labelledby="entry-h">
      {onBack && <Back onClick={onBack} />}
      <h1 id="entry-h" className="register__title display">
        {title}
      </h1>
      {text && <p className="register__text">{text}</p>}
      {children}
    </section>
  );
}

function Login({ onBack, onForgot }: { onBack: () => void; onForgot: () => void }) {
  const mail = useApp((s) => s.features.mail);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [needsCode, setNeedsCode] = useState(false);
  const { busy, failure, run } = useSubmit();
  useEffect(() => {
    if (failure?.code === 'code_required') setNeedsCode(true);
  }, [failure]);
  return (
    <Panel title="Anmelden" onBack={onBack}>
      <form
        className="reg-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await run(() => api('POST', '/login', { email: email.trim(), password, code: code.trim() || undefined }))) await refresh();
        }}
      >
        <Field label="E-Mail-Adresse" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} autoCapitalize="none" />
        <PasswordField label="Passwort" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        {needsCode && <Field label="Code aus deiner Authenticator-App" hint="Oder einer deiner Wiederherstellungscodes." inputMode="text" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} autoFocus />}
        {failure?.code !== 'code_required' && <Problem failure={failure} />}
        <Button variant="primary" size="lg" block type="submit" disabled={busy || !email || !password}>
          {busy ? 'Anmeldung läuft …' : 'Anmelden'}
        </Button>
        {mail ? (
          <button type="button" className="text-link" onClick={onForgot}>
            Passwort vergessen
          </button>
        ) : (
          <p className="hint">Passwort vergessen? Wende dich an das Team, das dich eingeladen hat.</p>
        )}
      </form>
      <PasskeyLogin />
    </Panel>
  );
}

/** Sign-in without a password. Absent where the browser cannot do it. */
function PasskeyLogin() {
  const { busy, failure, run } = useSubmit();
  if (!passkeysSupported()) return null;
  return (
    <>
      <p className="entry-or">oder</p>
      <Button size="lg" block icon={<Fingerprint size={18} />} disabled={busy} onClick={async () => (await run(signInWithPasskey)) && void refresh()}>
        Mit Passkey
      </Button>
      <Problem failure={failure} />
    </>
  );
}

function Forgot({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const { busy, failure, run } = useSubmit();
  if (sent) return <Panel title="Schau in dein Postfach" text="Wenn es zu dieser Adresse ein Konto gibt, ist ein Link zum Zurücksetzen unterwegs. Er gilt eine Stunde." onBack={onBack}>{null}</Panel>;
  return (
    <Panel title="Passwort zurücksetzen" text="Wir senden dir einen Link an deine E-Mail-Adresse." onBack={onBack}>
      <form
        className="reg-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await run(() => api('POST', '/password/forgot', { email: email.trim() }))) setSent(true);
        }}
      >
        <Field label="E-Mail-Adresse" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Problem failure={failure} />
        <Button variant="primary" size="lg" block type="submit" disabled={busy || !email}>
          Link anfordern
        </Button>
      </form>
    </Panel>
  );
}

const leave = () => {
  navigate('/welcome');
  if (useApp.getState().phase !== 'in') void refresh();
};

function Reset({ token }: { token: string }) {
  const [password, setPassword] = useState('');
  const { busy, failure, run } = useSubmit();
  return (
    <Panel title="Neues Passwort" text="Danach wirst du auf allen Geräten abgemeldet.">
      <form
        className="reg-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await run(() => api('POST', '/password/reset', { token, password }))) {
            toast('Passwort geändert. Bitte melde dich neu an.', 'positive');
            leave();
          }
        }}
      >
        <PasswordField label="Neues Passwort" autoComplete="new-password" minLength={PASSWORD_MIN} required value={password} onChange={(e) => setPassword(e.target.value)} error={failure?.fields.password} hint={`Mindestens ${PASSWORD_MIN} Zeichen.`} />
        <Problem failure={failure} />
        <Button variant="primary" size="lg" block type="submit" disabled={busy || password.length < PASSWORD_MIN}>
          Passwort speichern
        </Button>
      </form>
    </Panel>
  );
}

const Verify = ({ token }: { token: string }) => <ByLink title="E-Mail bestätigen" button="Adresse bestätigen" done="E-Mail-Adresse bestätigt" path="/verify" token={token} />;

/** Page behind a link in a mail. A button instead of an automatic request: mail scanners open links too. */
function ByLink({ title, text, button, done, path, token }: { title: string; text?: string; button: string; done: string; path: string; token: string }) {
  const { busy, failure, run } = useSubmit();
  return (
    <Panel title={title} text={text}>
      <Problem failure={failure} />
      <Button
        variant="primary"
        size="lg"
        block
        disabled={busy}
        onClick={async () => {
          if (await run(() => api('POST', path, { token }))) {
            toast(done, 'positive');
            leave();
            if (useApp.getState().phase === 'in') void refresh();
          }
        }}
      >
        {button}
      </Button>
      <Button variant="ghost" block onClick={leave}>
        Zur App
      </Button>
    </Panel>
  );
}

const EMPTY: AccountInput = { nick: '', birthDate: '', email: '', password: '', adultConfirmed: false, termsAccepted: false };

function Register({ code, invited, onBack, onRefused }: { code?: string; invited?: boolean; onBack: () => void; onRefused: () => void }) {
  const features = useApp((s) => s.features);
  const launch = features.launch;
  /** Without a code: the public way, if it is open. The account then waits for the start. */
  const publicly = launch?.registration === 'open' && !code && !invited;
  const waits = publicly && launch.mode !== 'open';
  const [form, setForm] = useState(EMPTY);
  const [region, setRegion] = useState<UserRegion>({ country: '' });
  const [news, setNews] = useState(false);
  const [homepage, setHomepage] = useState('');
  const [invite, setInvite] = useState(code ?? '');
  const [inviteState, setInviteState] = useState<'ok' | 'bad' | null>(null);
  // Better to learn at the start than after filling in everything that a code no longer works.
  const checkInvite = async (value: string) => {
    if (value.trim().length < 6) return;
    const r = await api<{ valid: boolean }>('POST', '/invite', { code: value.trim() }).catch(() => null);
    setInviteState(r && (r.valid ? 'ok' : 'bad'));
  };
  useEffect(() => counted('register-open'), []);
  useEffect(() => {
    if (code) void checkInvite(code);
  }, [code]);
  const [interests, setInterests] = useState<Interest[]>([]);
  const [tried, setTried] = useState(false);
  const [nickIssue, setNickIssue] = useState<string | null>(null);
  const { busy, failure, run } = useSubmit();
  const local = validateAccount(form);
  const err = (k: keyof AccountInput) => failure?.fields[k] ?? (tried ? local[k] : undefined);
  const change = <K extends keyof AccountInput>(k: K, v: AccountInput[K]) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (isUnderAge(form)) {
      setForm(EMPTY);
      return onRefused();
    }
    if (Object.keys(local).length) {
      // The first field that needs attention, not a silent button.
      requestAnimationFrame(() => document.querySelector<HTMLElement>('.reg-form [aria-invalid="true"], .reg-checks .is-error input')?.focus());
      return;
    }
    if (await run(() => api('POST', '/register', { ...form, nick: form.nick.trim(), email: form.email.trim(), invite: (!publicly && invite.trim()) || undefined, interests, region: region.country ? region : undefined, newsletter: news || undefined, homepage: homepage || undefined }))) {
      setForm(EMPTY);
      await refresh();
    }
  };

  return (
    <Panel title={waits ? 'Vorregistrieren' : 'Konto anlegen'} text={waits ? `Dein Nickname ist damit reserviert. Der Zugang zur Community folgt zum Start.${launch.founding ? ' Mit bestätigter E-Mail-Adresse gehörst du zu den Gründungsmitgliedern.' : ''}` : 'Nur für Personen ab 18 Jahren. Öffentlich sind allein dein Nickname und deine Interessen.'} onBack={onBack}>
      <form className="reg-form" noValidate onSubmit={submit}>
        {features.registration === 'invite' && !publicly && <Field label="Einladungscode" value={invite} onChange={(e) => (setInvite(e.target.value), setInviteState(null))} onBlur={() => void checkInvite(invite)} error={failure?.fields.invite ?? (inviteState === 'bad' ? 'Dieser Code gilt nicht (mehr). Bitte prüfe ihn oder frag die Person, die dich eingeladen hat.' : undefined)} hint={inviteState === 'ok' ? 'Der Code ist gültig.' : undefined} autoCapitalize="characters" autoComplete="off" spellCheck={false} />}
        <fieldset className="reg-group">
          <legend className="reg-group__legend">
            Öffentlich <span className="reg-group__tag reg-group__tag--public">sichtbar für alle</span>
          </legend>
          <Field
            label="Nickname"
            value={form.nick}
            maxLength={20}
            autoComplete="off"
            onChange={(e) => (change('nick', e.target.value), setNickIssue(null))}
            onBlur={async () => form.nick.trim().length >= 3 && setNickIssue(await checkNick(form.nick))}
            error={nickIssue ?? err('nick')}
            hint="Dein Name ist nicht nötig. Wähle einen Nickname, der dich nicht verrät."
          />
          <div>
            <span className="field-label">Interessen (freiwillig)</span>
            <div className="chips">
              {INTERESTS.map((i) => (
                <Chip key={i} selected={interests.includes(i)} onClick={() => setInterests(interests.includes(i) ? interests.filter((x) => x !== i) : [...interests, i])}>
                  {INTEREST_LABEL[i]}
                </Chip>
              ))}
            </div>
          </div>
        </fieldset>
        <fieldset className="reg-group">
          <legend className="reg-group__legend">
            Persönlich <span className="reg-group__tag">nie öffentlich</span>
          </legend>
          <Field label="E-Mail-Adresse" type="email" autoComplete="email" value={form.email} onChange={(e) => change('email', e.target.value)} error={err('email')} />
          <PasswordField label="Passwort" autoComplete="new-password" value={form.password} onChange={(e) => change('password', e.target.value)} error={err('password')} hint={`Mindestens ${PASSWORD_MIN} Zeichen. Am besten von einem Passwortmanager.`} />
          <Field label="Geburtsdatum" type="date" autoComplete="bday" value={form.birthDate} max={new Date().toISOString().slice(0, 10)} onChange={(e) => change('birthDate', e.target.value)} error={err('birthDate')} hint="Wird einmal geprüft und danach nicht gespeichert. Es ist deine eigene Angabe." />
          {publicly && <RegionSelect value={region} onChange={setRegion} />}
        </fieldset>
        {/* Not for people: whoever fills this in reads the page as a program. */}
        <div className="reg-trap" aria-hidden="true">
          <label>
            Bitte leer lassen
            <input tabIndex={-1} autoComplete="off" value={homepage} onChange={(e) => setHomepage(e.target.value)} />
          </label>
        </div>
        <div className="reg-checks">
          <label className={`check ${err('adultConfirmed') ? 'is-error' : ''}`}>
            <input type="checkbox" checked={form.adultConfirmed} onChange={(e) => change('adultConfirmed', e.target.checked)} />
            <span>Ich bestätige, dass ich mindestens 18 Jahre alt bin.</span>
          </label>
          {err('adultConfirmed') && <span className="hint is-error">{err('adultConfirmed')}</span>}
          <label className={`check ${err('termsAccepted') ? 'is-error' : ''}`}>
            <input type="checkbox" checked={form.termsAccepted} onChange={(e) => change('termsAccepted', e.target.checked)} />
            <span>
              Ich stimme den <a href={features.terms || '/entwurf-nutzungsbedingungen.html'} target="_blank" rel="noopener noreferrer">Nutzungsbedingungen{features.terms ? '' : ' (ungeprüfter Entwurf)'}</a> zu.
            </span>
          </label>
          {err('termsAccepted') && <span className="hint is-error">{err('termsAccepted')}</span>}
          {publicly && features.newsletter && (
            <label className="check">
              <input type="checkbox" checked={news} onChange={(e) => setNews(e.target.checked)} />
              <span>Freiwillig: Ich möchte den Newsletter „Neuigkeiten“ von ONYVIQ per E-Mail bekommen. Er beginnt erst, wenn ich ihn über einen eigenen Link bestätige. Abbestellen geht jederzeit.</span>
            </label>
          )}
          {publicly && features.privacy && (
            <p className="hint">
              Was mit deinen Angaben geschieht, steht in der <a href={features.privacy} target="_blank" rel="noopener noreferrer">Datenschutzerklärung</a>.
            </p>
          )}
        </div>
        <Problem failure={failure} />
        <Button variant="primary" size="lg" block type="submit" disabled={busy}>
          {busy ? 'Einen Moment …' : waits ? 'Kostenlos vorregistrieren' : 'Konto anlegen'}
        </Button>
      </form>
    </Panel>
  );
}

/** Voluntary, as rough as possible. More detail can be added later. */
function RegionSelect({ value, onChange }: { value: UserRegion; onChange: (r: UserRegion) => void }) {
  return (
    <>
      <label className="field">
        <span className="field-label">Land (freiwillig)</span>
        <select className="input" value={value.country} onChange={(e) => onChange({ country: e.target.value })}>
          <option value="">Keine Angabe</option>
          {Object.entries(COUNTRIES).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {value.country === 'DE' && (
        <label className="field">
          <span className="field-label">Bundesland (freiwillig)</span>
          <select className="input" value={value.region ?? ''} onChange={(e) => onChange({ country: 'DE', region: e.target.value || undefined })}>
            <option value="">Keine Angabe</option>
            {Object.entries(REGIONS)
              .sort((a, b) => a[1].name.localeCompare(b[1].name, 'de'))
              .map(([id, x]) => (
                <option key={id} value={id}>
                  {x.name}
                </option>
              ))}
          </select>
        </label>
      )}
    </>
  );
}

function Refused({ onBack }: { onBack: () => void }) {
  return (
    <section className="register register--refused" aria-labelledby="entry-h" role="alert">
      <span className="register__refused-mark" aria-hidden="true">
        18+
      </span>
      <h1 id="entry-h" className="register__title display">
        Registrierung nicht möglich
      </h1>
      <p className="register__text">{UNDER_AGE_MESSAGE}</p>
      <p className="register__text muted">Es wurde nichts gespeichert und nichts gesendet.</p>
      <Button variant="primary" size="lg" block onClick={onBack}>
        Zurück zum Start
      </Button>
    </section>
  );
}

function Unreachable() {
  const [busy, setBusy] = useState(false);
  return (
    <section className="register register--refused" role="alert">
      <WifiOff size={30} aria-hidden="true" />
      <h1 className="register__title display">Keine Verbindung</h1>
      <p className="register__text">Der ONYVIQ-Server ist gerade nicht erreichbar. Neue Versuche laufen automatisch.</p>
      <Button
        variant="primary"
        size="lg"
        block
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await boot();
          setBusy(false);
        }}
      >
        Jetzt versuchen
      </Button>
    </section>
  );
}
