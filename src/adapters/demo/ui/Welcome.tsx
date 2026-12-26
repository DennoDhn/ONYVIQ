import { cloneElement, isValidElement, useLayoutEffect, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { ChevronLeft } from '../../../design/icons';
import { ArrowRight, Lock, ShieldCheck, UserPlus } from '../../../design/icons/more';
import type { Interest } from '../../../domain/types';
import { INTERESTS } from '../../../domain/types';
import { UNDER_AGE_MESSAGE, isUnderAge, validateRegistration, type RegistrationInput } from '../../../domain/registration';
import { PERSONAS, personaProfile } from '../seed';
import { registerCustom, startPersona } from '../actions';
import { entry, navigate } from '../../../app/router';
import { LitLogoMark } from '../../../design/Logo';
import { EclipseArc } from '../../../design/eclipse/Eclipse';
import { Avatar, Button, Chip, RankMark, TeamBadge } from '../../../design/components/primitives';
import { Highlights } from '../../../modules/start/Highlights';
import { INTEREST_LABEL } from '../../../modules/identity/labels';

export function Welcome() {
  const [mode, setMode] = useState<'start' | 'register'>('start');
  const go = (id: string, path = '/global') => {
    entry.target = path;
    startPersona(id);
    navigate(path);
  };
  return (
    <div className="welcome grain">
      <div className="welcome__light" aria-hidden="true" />
      <EclipseArc className="welcome__arc" />
      <main className="welcome__inner">
        {mode === 'start' ? (
          <>
            <header className="welcome__brand">
              <div className="welcome__mark">
                <LitLogoMark size={116} title="ONYVIQ" animated />
              </div>
              <h1 className="welcome__word">
                ONYVIQ
              </h1>
              <p className="welcome__claim display">Connect Beyond.</p>
              <p className="welcome__lead">Ein großer, ruhiger Textchat. Sofort mitreden, Räume zu deinen Themen finden, privat schreiben, wenn beide es wollen.</p>
            </header>

            <aside className="demo-note" role="note">
              <ShieldCheck size={18} aria-hidden="true" />
              <div>
                <strong>Öffentliche Demo-Vorschau.</strong> Alle Personen, Nachrichten und Zahlen sind fiktiv und werden nur in deinem Browser simuliert. Es gibt keine echten Konten, keinen echten Nachrichtenaustausch und keinen Server. Bitte gib keine echten persönlichen Daten ein.
              </div>
            </aside>

            <Highlights onOpen={(path) => go(PERSONAS[0]!.id, path)} note={`Ein Tipp öffnet die Demo als „${PERSONAS[0]!.nick}“. Weiter unten kannst du eine andere Persona wählen.`} />

            <section aria-labelledby="persona-h" className="personas">
              <h2 id="persona-h" className="caps personas__title">
                Mit einer Demo-Persona starten
              </h2>
              <ul className="personas__list">
                {PERSONAS.map((p) => {
                  const prof = personaProfile(p);
                  return (
                    <li key={p.id}>
                      <button className="persona" onClick={() => go(p.id)}>
                        <Avatar profile={prof} size={44} />
                        <span className="persona__text">
                          <span className="persona__name">
                            {p.nick}
                            {prof.teamBadge && <TeamBadge kind={prof.teamBadge} />}
                            {p.rank && <RankMark rank={p.rank} />}
                          </span>
                          <span className="persona__label">{p.label}</span>
                          <span className="persona__summary">{p.summary}</span>
                        </span>
                        <ArrowRight size={18} className="persona__go" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
              <Button variant="ghost" block icon={<UserPlus size={17} />} onClick={() => setMode('register')}>
                Registrierung ausprobieren (simuliert)
              </Button>
            </section>
            <footer className="welcome__foot">Entwicklungsvorschau · Name und Marke vorbehaltlich Prüfung</footer>
          </>
        ) : (
          <Register onBack={() => setMode('start')} />
        )}
      </main>
    </div>
  );
}

const DEMO_EMAIL = 'mara.beispiel@example.org';
const DEMO_PASSWORD = 'demo-passwort-ohne-wert';

type Field = keyof RegistrationInput;

function Register({ onBack }: { onBack: () => void }) {
  const [step, setStep] = useState<'account' | 'interests' | 'refused'>('account');
  // Fictional prefilled values. Nothing here is stored or sent: after the check, only the
  // nickname, the interests and the time of the 18+ self-declaration are kept.
  const [form, setForm] = useState<RegistrationInput>(() => ({
    firstName: 'Mara',
    lastName: 'Beispiel',
    nick: '',
    birthDate: '1994-05-12',
    email: DEMO_EMAIL,
    password: DEMO_PASSWORD,
    adultConfirmed: false,
    termsAccepted: false,
  }));
  // Every step starts at its top, wherever the page was scrolled to before.
  useLayoutEffect(() => void document.querySelector('.welcome')?.scrollTo(0, 0), [step]);
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [interests, setInterests] = useState<Interest[]>(['talk']);
  const errors = validateRegistration(form, PERSONAS.map((p) => p.nick));
  const show = (f: Field) => (submitted || touched[f]) && errors[f];
  const setField = <K extends Field>(k: K, v: RegistrationInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  const blur = (f: Field) => () => setTouched((t) => ({ ...t, [f]: true }));
  const discard = () => {
    // Drop every entered value from memory.
    setForm({ firstName: '', lastName: '', nick: '', birthDate: '', email: '', password: '', adultConfirmed: false, termsAccepted: false });
    setTouched({});
    setSubmitted(false);
  };

  const next = () => {
    setSubmitted(true);
    if (isUnderAge(form)) {
      discard();
      setStep('refused');
      return;
    }
    if (Object.keys(errors).length) {
      const first = (Object.keys(errors) as Field[])[0];
      document.getElementById(`reg-${first}`)?.focus();
      return;
    }
    setStep('interests');
  };

  if (step === 'refused') {
    return (
      <section className="register register--refused" aria-labelledby="reg-h" role="alert">
        <span className="register__refused-mark" aria-hidden="true">18+</span>
        <h1 id="reg-h" className="register__title display">Registrierung nicht möglich</h1>
        <p className="register__text">{UNDER_AGE_MESSAGE}</p>
        <p className="register__text muted">Deine Eingaben wurden verworfen. Es wurde nichts gespeichert und nichts gesendet.</p>
        <Button variant="primary" size="lg" block onClick={onBack}>
          Zurück zum Start
        </Button>
      </section>
    );
  }

  return (
    <section className="register" aria-labelledby="reg-h">
      <button className="register__back" onClick={step === 'interests' ? () => setStep('account') : onBack}>
        <ChevronLeft size={18} aria-hidden="true" /> Zurück
      </button>
      <div className="register__steps" aria-hidden="true">
        <span className="is-on" />
        <span className={step === 'interests' ? 'is-on' : ''} />
      </div>
      <h1 id="reg-h" className="register__title display">
        {step === 'account' ? 'Konto anlegen' : 'Was interessiert dich?'}
      </h1>
      <p className="demo-inline" role="note">
        <Lock size={14} aria-hidden="true" /> Demo: Eingaben werden nicht gespeichert und nicht gesendet. Bitte keine echten Daten eingeben.
      </p>

      {step === 'account' && (
        <form
          className="reg-form"
          noValidate
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            next();
          }}
        >
          <fieldset className="reg-group">
            <legend className="reg-group__legend">
              Persönlich <span className="reg-group__tag">nie öffentlich</span>
            </legend>
            <div className="reg-row">
              <RegField id="firstName" label="Vorname" error={show('firstName')}>
                <input id="reg-firstName" className="input" value={form.firstName} onChange={(e) => setField('firstName', e.target.value)} onBlur={blur('firstName')} autoComplete="off" maxLength={60} />
              </RegField>
              <RegField id="lastName" label="Nachname" error={show('lastName')}>
                <input id="reg-lastName" className="input" value={form.lastName} onChange={(e) => setField('lastName', e.target.value)} onBlur={blur('lastName')} autoComplete="off" maxLength={60} />
              </RegField>
            </div>
            <RegField id="birthDate" label="Geburtsdatum" error={show('birthDate')} hint="Selbstauskunft – ONYVIQ prüft das Alter nicht technisch. Registrierungen mit einem angegebenen Alter unter 18 Jahren werden abgelehnt.">
              <input id="reg-birthDate" className="input" type="date" value={form.birthDate} onChange={(e) => setField('birthDate', e.target.value)} onBlur={blur('birthDate')} max={new Date().toISOString().slice(0, 10)} autoComplete="off" />
            </RegField>
            <RegField id="email" label="E-Mail-Adresse" error={show('email')} hint="In der Demo fest vorgegeben (fiktive Adresse).">
              <input id="reg-email" className="input" type="email" value={form.email} readOnly aria-readonly="true" autoComplete="off" />
            </RegField>
            <RegField id="password" label="Passwort" error={show('password')} hint="In der Demo fest vorgegeben. Gib hier nie ein echtes Passwort ein.">
              <input id="reg-password" className="input" type="password" value={form.password} readOnly aria-readonly="true" autoComplete="off" data-lpignore="true" data-1p-ignore />
            </RegField>
          </fieldset>

          <fieldset className="reg-group">
            <legend className="reg-group__legend">
              Öffentlich <span className="reg-group__tag reg-group__tag--public">sichtbar für alle</span>
            </legend>
            <RegField id="nick" label="Nickname" error={show('nick')} hint="Nur dein Nickname und Profilangaben, die du selbst freigibst, sind sichtbar.">
              <input id="reg-nick" className="input input--lg" value={form.nick} maxLength={20} onChange={(e) => setField('nick', e.target.value)} onBlur={blur('nick')} placeholder="z. B. Nordlicht" autoComplete="off" />
            </RegField>
          </fieldset>

          <div className="reg-checks">
            <label className={`check ${show('adultConfirmed') ? 'is-error' : ''}`}>
              <input id="reg-adultConfirmed" type="checkbox" checked={form.adultConfirmed} onChange={(e) => setField('adultConfirmed', e.target.checked)} aria-describedby={show('adultConfirmed') ? 'reg-adultConfirmed-err' : undefined} />
              <span>Ich bestätige, dass ich mindestens 18 Jahre alt bin.</span>
            </label>
            {show('adultConfirmed') && <span id="reg-adultConfirmed-err" className="hint is-error">{errors.adultConfirmed}</span>}
            <label className={`check ${show('termsAccepted') ? 'is-error' : ''}`}>
              <input id="reg-termsAccepted" type="checkbox" checked={form.termsAccepted} onChange={(e) => setField('termsAccepted', e.target.checked)} aria-describedby={show('termsAccepted') ? 'reg-termsAccepted-err' : undefined} />
              <span>Ich stimme den Nutzungsbedingungen zu (Demo-Fassung, vor einem echten Betrieb verbindlich).</span>
            </label>
            {show('termsAccepted') && <span id="reg-termsAccepted-err" className="hint is-error">{errors.termsAccepted}</span>}
          </div>

          <Button variant="primary" size="lg" block type="submit">
            Weiter
          </Button>
        </form>
      )}

      {step === 'interests' && (
        <>
          <p className="register__text">Freiwillig und jederzeit änderbar. Interessen sind Filter, keine getrennten Welten.</p>
          <div className="chips chips--lg">
            {INTERESTS.map((i) => (
              <Chip key={i} selected={interests.includes(i)} onClick={() => setInterests(interests.includes(i) ? interests.filter((x) => x !== i) : [...interests, i])}>
                {INTEREST_LABEL[i]}
              </Chip>
            ))}
          </div>
          <Button
            variant="primary"
            size="lg"
            block
            onClick={() => {
              const r = registerCustom(form, interests);
              discard();
              if (r.ok) navigate('/global');
              else setStep('account');
            }}
          >
            In den Global Chat
          </Button>
        </>
      )}
    </section>
  );
}

function RegField({ id, label, error, hint, children }: { id: Field; label: string; error?: string | false; hint?: string; children: ReactNode }) {
  const describedBy = error ? `reg-${id}-err` : hint ? `reg-${id}-hint` : undefined;
  return (
    <div className="field">
      <label className="field-label" htmlFor={`reg-${id}`}>
        {label}
      </label>
      {cloneWithA11y(children, describedBy, !!error)}
      {error ? (
        <span id={`reg-${id}-err`} className="hint is-error">
          {error}
        </span>
      ) : hint ? (
        <span id={`reg-${id}-hint`} className="hint">
          {hint}
        </span>
      ) : null}
    </div>
  );
}

function cloneWithA11y(node: ReactNode, describedBy: string | undefined, invalid: boolean) {
  if (!isValidElement<InputHTMLAttributes<HTMLInputElement>>(node)) return node;
  return cloneElement(node, { 'aria-describedby': describedBy, 'aria-invalid': invalid || undefined });
}
