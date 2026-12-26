import { useEffect, useState } from 'react';
import { ChevronLeft } from '../../../design/icons';
import { CONSENT_TEXT, NEWSLETTER_TOPICS, type NewsletterTopic } from '../../../domain/newsletter';
import { toast } from '../../../state/core';
import { navigate } from '../../../app/router';
import { Button, IconButton, Toggle } from '../../../design/components/primitives';
import { platform } from '../platform';
import { useAccount } from '../state';
import { useList } from './councilParts';
import './platform.css';

const STATE = {
  none: 'Du bekommst keinen Newsletter.',
  pending: 'Fast fertig: Wir haben dir eine E-Mail geschickt. Erst mit dem Link darin beginnt der Newsletter.',
  active: 'Du bekommst den Newsletter.',
  unsubscribed: 'Du hast den Newsletter abbestellt.',
  undeliverable: 'An deine Adresse ließ sich nicht zustellen. Der Newsletter ruht.',
};

/** Ordering and leaving the newsletter. Nothing is preselected, and it starts only after the confirmation by mail. */
export function NewsletterScreen() {
  const { data, state, reload } = useList(platform.newsletter);
  const email = useAccount((s) => s.account?.email);
  const [topics, setTopics] = useState<NewsletterTopic[]>([]);
  const [busy, setBusy] = useState(false);
  const running = data?.status === 'active' || data?.status === 'pending';
  useEffect(() => {
    if (data) setTopics(running ? data.topics : []);
  }, [data, running]);
  const send = async (next: NewsletterTopic[]) => {
    setBusy(true);
    if (await platform.orderNewsletter(next)) toast(next.length ? 'Gespeichert' : 'Newsletter abbestellt', 'positive');
    await reload();
    setBusy(false);
  };
  return (
    <div className="screen screen--page">
      <div className="page">
        <header className="page-head page-head--sub">
          <IconButton label="Zurück zum Profil" icon={<ChevronLeft size={22} />} onClick={() => navigate('/profile')} />
          <h1 className="page-head__title display">Newsletter</h1>
        </header>
        {state}
        {data && (
          <>
            <p role="status">{STATE[data.status]}</p>
            {(Object.keys(NEWSLETTER_TOPICS) as NewsletterTopic[]).map((t) => (
              <Toggle key={t} id={`nl-${t}`} checked={topics.includes(t)} onChange={(on) => setTopics(on ? [...topics, t] : topics.filter((x) => x !== t))} label={NEWSLETTER_TOPICS[t].label} description={NEWSLETTER_TOPICS[t].hint} />
            ))}
            <p className="hint">
              {CONSENT_TEXT} Adresse: {email}
            </p>
            <div className="row-wrap">
              <Button variant="primary" disabled={busy || !topics.length || (running && topics.length === data.topics.length && topics.every((t) => data.topics.includes(t)))} onClick={() => void send(topics)}>
                {running ? 'Auswahl speichern' : 'Newsletter bestellen'}
              </Button>
              {running && (
                <Button variant="ghost" disabled={busy} onClick={() => void send([])}>
                  Abbestellen
                </Button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
