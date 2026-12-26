import { Suspense, lazy, useEffect, useState } from 'react';
import { Check } from '../../../design/icons';
import { Link, Mail, ShareOut } from '../../../design/icons/more';
import { toast, useApp } from '../../../state/core';
import { Button, Section, Toggle } from '../../../design/components/primitives';
import { CONSENT_TEXT } from '../../../domain/newsletter';
import { attempt } from '../actions';
import { api } from '../client';
import { signOut } from '../later';
import { refresh } from '../live';
import { platform, type NewsletterState } from '../platform';
import { useAccount } from '../state';
import { LockedHelp } from './Locked';
import { FeatureList, FoundingRewards, StartDate } from './launchParts';
import { RegionForm } from './Region';

const InstallGuide = lazy(() => import('../../../app/InstallGuide').then((m) => ({ default: m.InstallGuide })));
const AccountSection = lazy(() => import('./Account').then((m) => ({ default: m.AccountSection })));

/** Asks again now and then: the way in opens by itself, without a reload. */
function useDoor() {
  useEffect(() => {
    const look = () => void (document.hidden || refresh());
    const t = setInterval(look, 45_000 + Math.random() * 15_000);
    document.addEventListener('visibilitychange', look);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', look);
    };
  }, []);
}

export function Maintenance({ onLogin }: { onLogin?: () => void }) {
  const text = useApp((s) => s.features.launch?.maintenance);
  useDoor();
  return (
    <section className="register" aria-labelledby="gate-h">
      <h1 id="gate-h" className="register__title display">
        Wir sind gleich zurück
      </h1>
      <p className="register__text">{text}</p>
      <p className="hint">Diese Seite prüft von selbst, ob es weitergeht.</p>
      {onLogin ? (
        <Button variant="ghost" onClick={onLogin}>
          Anmeldung für das Team
        </Button>
      ) : (
        <Button variant="ghost" onClick={() => void signOut()}>
          Abmelden
        </Button>
      )}
    </section>
  );
}

function News() {
  const [n, setN] = useState<NewsletterState | null>(null);
  const load = () => void platform.newsletter().then((x) => x && setN(x));
  useEffect(load, []);
  if (!n) return null;
  const on = n.status === 'active' || n.status === 'pending';
  return (
    <>
      <Toggle id="wait-news" checked={on} label="Newsletter" description={n.status === 'pending' ? 'Bitte bestätige ihn noch über den Link in der E-Mail.' : 'Neuigkeiten rund um den Start und danach.'} onChange={(next) => void platform.orderNewsletter(next ? ['news'] : []).then(load)} />
      <p className="hint">{CONSENT_TEXT}</p>
    </>
  );
}

const SHARE = { title: 'ONYVIQ', text: 'Eine neue Community entsteht: ONYVIQ, ein Textchat für Erwachsene. Vorregistrieren kannst du dich hier:' };
function Share() {
  const url = location.origin;
  return (
    <Button
      icon={'share' in navigator ? <ShareOut size={18} /> : <Link size={18} />}
      onClick={() =>
        void ('share' in navigator ? navigator.share({ ...SHARE, url }) : (navigator as Navigator).clipboard.writeText(url).then(() => toast('Adresse kopiert', 'positive'))).catch(() => {
          /* closed without choosing */
        })
      }
    >
      ONYVIQ weitersagen
    </Button>
  );
}

/** Registered, not yet let in. Shows where the registration stands and lets the person manage what is theirs. */
export function Waiting() {
  const a = useAccount((s) => s.account);
  const info = useAccount((s) => s.waiting);
  const me = useApp((s) => s.me);
  const f = useApp((s) => s.features);
  const [install, setInstall] = useState(false);
  useDoor();
  if (!a || !me || !f.launch) return null;
  return (
    <article className="wait" aria-labelledby="wait-h">
      <header className="wait__head">
        <h1 id="wait-h" className="display">
          {a.emailVerified ? 'Du bist vorgemerkt' : 'Fast geschafft'}, {me.nick}
        </h1>
        <StartDate launch={f.launch} waiting />
      </header>

      <ol className="wait__steps">
        <li className="is-done">
          <Check size={18} aria-hidden="true" />
          <span>
            <strong>Vorregistriert</strong>
            Dein Nickname ist für dich reserviert.
          </span>
        </li>
        <li className={a.emailVerified ? 'is-done' : 'is-now'}>
          {a.emailVerified ? <Check size={18} aria-hidden="true" /> : <Mail size={18} aria-hidden="true" />}
          <span>
            <strong>{a.emailVerified ? 'E-Mail-Adresse bestätigt' : 'Bestätige deine E-Mail-Adresse'}</strong>
            {a.emailVerified ? a.email : `Wir haben einen Link an ${a.email} geschickt. Schau auch im Spam-Ordner nach. Erst mit der Bestätigung ist dein Zugang vorgemerkt.`}
            {a.mailProblem && <span className="form-error">Unsere E-Mail kam bei dieser Adresse nicht an. Bitte trage weiter unten eine andere ein.</span>}
            {!a.emailVerified && (
              <Button variant="primary" onClick={() => void attempt(() => api('POST', '/verify/send')).then((r) => r && toast('Neuer Link ist unterwegs', 'positive'))}>
                Neuen Link senden
              </Button>
            )}
          </span>
        </li>
        <li>
          <span className="wait__dot" aria-hidden="true" />
          <span>
            <strong>Zugang zur Community</strong>
            Sobald er frei ist, bekommst du eine E-Mail. Diese Seite öffnet sich dann von selbst.
          </span>
        </li>
      </ol>

      {info?.founding && (
        <Section title="Das bekommst du zum Start" id="wait-founding">
          <FoundingRewards me={me} />
          <p className="hint">{a.emailVerified ? 'Du findest alles nach der Eröffnung unter Mein ONYVIQ, Fortschritt.' : 'Voraussetzung ist, dass deine E-Mail-Adresse bestätigt ist.'} Reiner Schmuck, ohne Sonderrechte.</p>
        </Section>
      )}

      <Section title="Weitersagen" id="wait-share">
        <p className="hint">Mit mehr Menschen wird der erste Abend schöner. Geteilt wird nur die Adresse, nichts über dich.</p>
        <Share />
      </Section>

      <Section title="Als App auf dieses Gerät" id="wait-app">
        {install ? (
          <Suspense fallback={null}>
            <InstallGuide />
          </Suspense>
        ) : (
          <Button onClick={() => setInstall(true)}>Anleitung zeigen</Button>
        )}
      </Section>

      <Section title="Das erwartet dich" id="wait-features">
        <FeatureList launch={f.launch} />
      </Section>

      <Section title="Region und Neuigkeiten" id="wait-region">
        <RegionForm compact />
        {f.newsletter && <News />}
      </Section>

      <Suspense fallback={null}>
        <AccountSection />
      </Suspense>
      {f.support && <LockedHelp />}
    </article>
  );
}
