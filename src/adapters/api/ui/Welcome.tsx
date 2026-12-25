import { useState } from 'react';
import { MessageCircle, MessagesSquare, ShieldCheck } from 'lucide-react';
import { setPrefs } from '../actions';
import { useApp } from '../../../state/core';
import { ui } from '../../../state/ui';
import { navigate } from '../../../app/router';
import { Button, Segmented } from '../../../design/components/primitives';
import { Sheet } from '../../../design/components/Sheet';
import { THEMES } from '../../../modules/identity/labels';
import { api } from '../client';
import { useAccount } from '../state';

/** First steps, shown once after signing up: how it works here, how to stay safe, how it should look. */
export function WelcomeSheet() {
  const nick = useApp((s) => s.me?.nick);
  const theme = useApp((s) => s.prefs.theme);
  const event = useApp((s) => s.events[0]);
  const [open, setOpen] = useState(true);
  const close = () => {
    setOpen(false);
    useAccount.setState((s) => ({ account: s.account && { ...s.account, welcome: false } }));
    void api('POST', '/welcomed').catch(() => {});
  };
  return (
    <Sheet open={open} onClose={close} title={`Willkommen, ${nick}`} subtitle="Drei Dinge, dann kann es losgehen." initialFocus=".btn--primary">
      <ul className="first-steps">
        <li>
          <MessagesSquare size={20} aria-hidden="true" />
          <span>
            <strong>Im Global Chat sind alle.</strong> Sag Hallo oder frag in die Runde. Tippe auf eine Nachricht, um zu antworten.
          </span>
        </li>
        <li>
          <MessageCircle size={20} aria-hidden="true" />
          <span>
            <strong>Privat nur, wenn beide wollen.</strong> Jedes Gespräch beginnt mit einer Anfrage. Du entscheidest, ob du sie annimmst.
          </span>
        </li>
        <li>
          <ShieldCheck size={20} aria-hidden="true" />
          <span>
            <strong>Du bestimmst die Grenzen.</strong> Blockieren wirkt sofort und beidseitig, Meldungen prüft ein Mensch. Gib keine Adresse, Telefonnummer oder Passwörter weiter.
          </span>
        </li>
      </ul>
      <div className="setting-block">
        <span className="field-label">Dein Aussehen</span>
        <Segmented label="Theme" value={theme} onChange={(t) => void setPrefs({ theme: t })} options={THEMES.map((t) => ({ value: t.id, label: t.name }))} />
      </div>
      {event && (
        <p className="hint">
          Nächster gemeinsamer Termin: {event.title}. Du findest alle Termine unter „Pulse“.
        </p>
      )}
      <Button variant="primary" size="lg" block onClick={close}>
        Zum Chat
      </Button>
      <div className="row-wrap">
        <Button variant="ghost" onClick={() => (close(), navigate('/profile'))}>
          Profil einrichten
        </Button>
        <Button variant="ghost" onClick={() => (close(), ui.setRules(true))}>
          Regeln lesen
        </Button>
      </div>
    </Sheet>
  );
}
