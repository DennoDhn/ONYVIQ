import { useState } from 'react';
import { ArrowRight, ChevronLeft, ShieldCheck, UserPlus } from 'lucide-react';
import type { AgeBand, Interest } from '../../domain/types';
import { ADULT_INTERESTS, YOUTH_INTERESTS } from '../../domain/types';
import { validateNick } from '../../domain/text';
import { PERSONAS, personaProfile } from '../../adapters/demo/seed';
import { registerCustom, startPersona } from '../../state/store';
import { navigate } from '../../app/router';
import { LogoMark } from '../../design/Logo';
import { EclipseArc } from '../../design/eclipse/Eclipse';
import { Avatar, Button, Chip, RankMark, TeamBadge } from '../../design/components/primitives';
import { INTEREST_LABEL } from '../identity/labels';

export function Welcome() {
  const [mode, setMode] = useState<'start' | 'register'>('start');
  const go = (id: string) => {
    startPersona(id);
    navigate('/global');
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
                <LogoMark size={116} title="ONYVIQ" animated />
              </div>
              <h1 className="welcome__word">
                ONYVIQ<span className="welcome__edition" aria-hidden="true">ECLIPSE</span>
              </h1>
              <p className="welcome__claim display">Connect Beyond.</p>
              <p className="welcome__lead">Ein großer, ruhiger Textchat. Sofort mitreden, Menschen kennenlernen, privat schreiben, wenn beide es wollen.</p>
            </header>

            <aside className="demo-note" role="note">
              <ShieldCheck size={18} aria-hidden="true" />
              <div>
                <strong>Öffentliche Demo-Vorschau.</strong> Alle Personen, Nachrichten und Zahlen sind fiktiv und werden nur in deinem Browser simuliert. Es gibt keine echten Konten, keine echte Altersprüfung und keinen Server. Bitte gib keine echten persönlichen Daten ein.
              </div>
            </aside>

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
                Registrierung ansehen (simuliert)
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

function Register({ onBack }: { onBack: () => void }) {
  const [step, setStep] = useState(0);
  const [nick, setNick] = useState('');
  const [band, setBand] = useState<AgeBand | null>(null);
  const [interests, setInterests] = useState<Interest[]>(['talk']);
  const nickError = nick ? validateNick(nick) : null;
  const options = band === 'youth' ? YOUTH_INTERESTS : ADULT_INTERESTS;
  return (
    <section className="register" aria-labelledby="reg-h">
      <button className="register__back" onClick={step ? () => setStep(step - 1) : onBack}>
        <ChevronLeft size={18} aria-hidden="true" /> Zurück
      </button>
      <div className="register__steps" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <span key={i} className={i <= step ? 'is-on' : ''} />
        ))}
      </div>
      <h1 id="reg-h" className="register__title display">
        {step === 0 ? 'Wie sollen dich andere nennen?' : step === 1 ? 'Altersbereich' : 'Was interessiert dich?'}
      </h1>
      <p className="demo-inline">Simulation: Es werden keine Daten gesendet. Nur der Nickname und deine Auswahl bleiben lokal in diesem Browser.</p>

      {step === 0 && (
        <>
          <label className="field">
            <span className="field-label">Nickname</span>
            <input className="input input--lg" value={nick} maxLength={20} onChange={(e) => setNick(e.target.value)} placeholder="z. B. Nordlicht" autoFocus aria-invalid={!!nickError} aria-describedby="reg-nick" />
            <span id="reg-nick" className={`hint ${nickError ? 'is-error' : ''}`}>
              {nickError ?? 'Öffentlich sichtbar. E-Mail, Name und Geburtsdatum wären in der echten App nie öffentlich.'}
            </span>
          </label>
          <Button variant="primary" size="lg" block disabled={!nick || !!nickError} onClick={() => setStep(1)}>
            Weiter
          </Button>
        </>
      )}

      {step === 1 && (
        <>
          <p className="register__text">
            ONYVIQ trennt 14- bis 17-Jährige und Erwachsene vollständig. In der echten App erfolgt die Zuordnung über eine datensparsame, externe Altersprüfung – nicht über eine Selbstauskunft. Hier wählst du nur ein Szenario.
          </p>
          <div className="band-choice">
            <button className={`band ${band === 'adult' ? 'is-on' : ''}`} onClick={() => setBand('adult')} aria-pressed={band === 'adult'}>
              <span className="band__title">18+ simulieren</span>
              <span className="band__desc">Global Chat, Lounges, private Nachrichten nach Anfrage.</span>
            </button>
            <button className={`band ${band === 'youth' ? 'is-on' : ''}`} onClick={() => setBand('youth')} aria-pressed={band === 'youth'}>
              <span className="band__title">14–17 simulieren</span>
              <span className="band__desc">Moderierte, altersgerechte Räume. Keine privaten Kontakte.</span>
            </button>
          </div>
          <Button
            variant="primary"
            size="lg"
            block
            disabled={!band}
            onClick={() => {
              setInterests(['talk']);
              setStep(2);
            }}
          >
            Weiter
          </Button>
        </>
      )}

      {step === 2 && band && (
        <>
          <p className="register__text">Freiwillig und jederzeit änderbar. Interessen sind Filter, keine getrennten Welten.</p>
          <div className="chips chips--lg">
            {options.map((i) => (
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
              registerCustom({ nick: nick.trim(), band, interests });
              navigate('/global');
            }}
          >
            In den Global Chat
          </Button>
        </>
      )}
    </section>
  );
}
