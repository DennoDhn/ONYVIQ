import { useEffect, useRef, useState } from 'react';
import { ArrowRight } from '../../../design/icons/more';
import { useApp } from '../../../state/core';
import { counted } from '../../../app/pwa';
import { LitLogoMark } from '../../../design/Logo';
import { EclipseArc } from '../../../design/eclipse/Eclipse';
import { Button } from '../../../design/components/primitives';
import { LAUNCH_FEATURES, type LaunchFeatureId, type LaunchView } from '../../../domain/launch';
import { LegalLinks } from './parts';
import { FeatureList, FoundingRewards, StartDate } from './launchParts';
import global from './landing/global.webp';
import rooms from './landing/raeume.webp';
import privat from './landing/gespraech.webp';
import mine from './landing/mein.webp';
import events from './landing/termine.webp';
import modbot from './landing/modbot.webp';
import looks from './landing/aussehen.webp';

/** Real screens of this version, filled with invented accounts (tests/gallery). */
const HERO = [global, rooms, privat, mine];
const TOUR: [LaunchFeatureId, string, string][] = [
  ['rooms', rooms, 'Raumübersicht mit Themenwelten'],
  ['private', privat, 'Ein privates Gespräch'],
  ['dashboard', mine, 'Persönliche Startseite mit Chat, Fortschritt und Räumen'],
  ['events', events, 'Liste kommender Termine'],
  ['modbot', modbot, 'ModBOT geöffnet über dem Chat'],
  ['identity', looks, 'Auswahl von Profilrahmen'],
];

const OPEN_TEXT: Record<LaunchView['registration'], string> = {
  open: 'Kostenlos. Ab 18 Jahren.',
  closed: 'Die Vorregistrierung öffnet in Kürze. Schau bald wieder vorbei.',
  tomorrow: 'Für heute sind alle Plätze vergeben. Morgen geht es weiter.',
  full: 'Alle Plätze der Vorregistrierung sind vergeben.',
};

export function Landing({ onRegister, onInvite, onLogin }: { onRegister: () => void; onInvite: () => void; onLogin: () => void }) {
  const launch = useApp((s) => s.features.launch)!;
  const invites = useApp((s) => s.features.registration === 'invite');
  const [still, setStill] = useState(false);
  const [away, setAway] = useState(false);
  const cta = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const can = launch.registration === 'open';
  const label = launch.mode === 'open' ? 'Jetzt registrieren' : 'Jetzt vorregistrieren';
  useEffect(() => counted('landing'), []);
  // On long phone pages the button follows wherever neither the first nor the last one is in sight.
  useEffect(() => {
    const seen = new Map<Element, boolean>();
    const io = new IntersectionObserver((list) => {
      list.forEach((e) => seen.set(e.target, e.isIntersecting));
      setAway(![...seen.values()].includes(true));
    });
    for (const x of [cta.current, end.current]) if (x) io.observe(x);
    return () => io.disconnect();
  }, []);

  const register = (
    <>
      {can && (
        <Button variant="primary" size="lg" onClick={onRegister}>
          {label}
        </Button>
      )}
      <p className={can ? 'hint' : 'land__closed'}>{OPEN_TEXT[launch.registration]}</p>
    </>
  );
  return (
    <div className="welcome grain land">
      <EclipseArc className="welcome__arc" />
      <header className="land__head">
        <span className="land__brand">
          <LitLogoMark size={40} />
          <span className="land__word">ONYVIQ</span>
        </span>
        <Button variant="ghost" onClick={onLogin}>
          Anmelden
        </Button>
      </header>
      <main>
        <section className="land__hero" aria-labelledby="land-h">
          <div className="land__say">
            <p className="land__claim display">Connect Beyond.</p>
            <h1 id="land-h">Die Community, in der man sich wieder unterhält.</h1>
            <p className="land__lead">ONYVIQ ist ein Textchat für Erwachsene: ein Global Chat für alle, Räume zu deinen Themen und Gespräche zu zweit, wenn beide es wollen.</p>
            <StartDate launch={launch} />
            <div className="land__cta" ref={cta}>
              {register}
            </div>
          </div>
          <figure className="land__stage">
            <div className={`device land__cycle ${still ? 'is-still' : ''}`}>
              {HERO.map((src, i) => (
                <img key={src} src={src} width={585} height={1266} alt={i ? '' : 'Der Global Chat von ONYVIQ auf einem Handy'} fetchPriority={i ? 'low' : 'high'} />
              ))}
            </div>
            <figcaption>
              Echte Oberfläche, erfundene Beispielkonten.{' '}
              <button type="button" className="text-link land__pause" onClick={() => setStill(!still)}>
                {still ? 'Ansichten zeigen' : 'Bild anhalten'}
              </button>
            </figcaption>
          </figure>
        </section>

        <section className="land__block" aria-labelledby="land-tour">
          <h2 id="land-tour">Ein Ort, viele Wege hinein</h2>
          <ul className="land__tour" tabIndex={0} aria-label="Ansichten von ONYVIQ">
            {TOUR.map(([id, src, alt]) => (
              <li key={id}>
                <div className="device">
                  <img src={src} width={585} height={1266} alt={alt} loading="lazy" />
                </div>
                <h3>
                  {LAUNCH_FEATURES[id].name}
                  {launch.later.includes(id) && <span className="land__soon">kommt später</span>}
                </h3>
                <p>{LAUNCH_FEATURES[id].text}</p>
              </li>
            ))}
          </ul>
        </section>

        {launch.founding && (
          <section className="land__block" aria-labelledby="land-founding">
            <h2 id="land-founding">Wer jetzt kommt, gehört zu den Ersten</h2>
            <p className="land__sub">Registriere dich vor dem Start und bestätige deine E-Mail-Adresse. Zur Eröffnung bekommst du vier Dinge, die es danach nicht mehr gibt.</p>
            <FoundingRewards />
            <p className="hint">Reiner Schmuck: keine Sonderrechte, keine Verifizierung, kein Zugang zu geschützten Räumen.</p>
          </section>
        )}

        <section className="land__block" aria-labelledby="land-more">
          <h2 id="land-more">Was außerdem dazugehört</h2>
          <FeatureList launch={launch} skip={TOUR.map(([id]) => id)} />
        </section>

        <section className="land__block land__end" aria-labelledby="land-end">
          <h2 id="land-end">Deine Interessen. Deine Community. Dein ONYVIQ.</h2>
          <div className="land__cta" ref={end}>
            {register}
          </div>
          {invites && (
            <button type="button" className="text-link" onClick={onInvite}>
              Ich habe einen Einladungscode <ArrowRight size={16} aria-hidden="true" />
            </button>
          )}
        </section>
      </main>
      <footer className="land__foot">
        <LegalLinks />
      </footer>
      {can && away && (
        <div className="land__stick">
          <Button variant="primary" size="lg" block onClick={onRegister}>
            {label}
          </Button>
        </div>
      )}
    </div>
  );
}
