import { useEffect, useState, type ReactNode } from 'react';
import { Check, More } from '../design/icons';
import { Download, Link, MoreVertical, ShareOut, SquarePlus } from '../design/icons/more';
import { Button } from '../design/components/primitives';
import { deviceOf, type Way } from './installEnv';
import { counted, useInstall } from './pwa';
import './install.css';

const Sign = ({ icon, children }: { icon?: ReactNode; children?: ReactNode }) => (
  <span className="install-steps__sign" aria-hidden="true">
    {icon}
    {children}
  </span>
);
const share = <Sign icon={<ShareOut size={18} />}>Teilen</Sign>;
const add = <Sign icon={<SquarePlus size={18} />}>Zum Home-Bildschirm</Sign>;

type Step = [text: ReactNode, sign?: ReactNode];
const STEPS: Partial<Record<Way, Step[]>> = {
  'ios-safari': [
    ['Tippe unten oder oben im Browser auf „Teilen“. Siehst du das Zeichen nicht, öffne zuerst das Menü mit den drei Punkten.', share],
    ['Wische in der Liste nach unten und wähle „Zum Home-Bildschirm“.', add],
    ['Lass „Als Web-App öffnen“ eingeschaltet, falls es angezeigt wird, und tippe auf „Hinzufügen“.', <Sign key="s">Hinzufügen</Sign>],
  ],
  'ios-other': [
    ['Tippe in der Adressleiste oder im Menü auf „Teilen“.', share],
    ['Wähle „Zum Home-Bildschirm“. Fehlt der Eintrag, öffne ONYVIQ in Safari.', add],
    ['Tippe auf „Hinzufügen“.', <Sign key="s">Hinzufügen</Sign>],
  ],
  'android-chrome': [
    ['Öffne das Menü des Browsers.', <Sign key="s" icon={<MoreVertical size={18} />} />],
    ['Wähle „App installieren“ oder „Zum Startbildschirm hinzufügen“.', <Sign key="s" icon={<Download size={18} />}>Installieren</Sign>],
    ['Bestätige mit „Installieren“.'],
  ],
  'android-samsung': [
    ['Öffne unten das Menü mit den drei Strichen.'],
    ['Wähle „Seite hinzufügen zu“ und dann „Startbildschirm“.', <Sign key="s" icon={<SquarePlus size={18} />}>Startbildschirm</Sign>],
    ['Bestätige mit „Hinzufügen“.'],
  ],
  'android-firefox': [
    ['Öffne das Menü des Browsers.', <Sign key="s" icon={<MoreVertical size={18} />} />],
    ['Wähle „Zum Startbildschirm hinzufügen“ oder „Installieren“.', <Sign key="s" icon={<SquarePlus size={18} />}>Startbildschirm</Sign>],
    ['Bestätige mit „Hinzufügen“.'],
  ],
  'mac-safari': [
    ['Öffne in der Menüleiste „Ablage“ oder klicke auf „Teilen“.', share],
    ['Wähle „Zum Dock hinzufügen“.', <Sign key="s" icon={<SquarePlus size={18} />}>Zum Dock hinzufügen</Sign>],
    ['Bestätige mit „Hinzufügen“. ONYVIQ liegt danach im Dock.'],
  ],
  'desktop-chrome': [
    ['Klicke rechts in der Adressleiste auf das Zeichen zum Installieren.', <Sign key="s" icon={<Download size={18} />} />],
    ['Fehlt es, öffne das Menü, dann „Streamen, speichern und teilen“ und „Seite als App installieren“.', <Sign key="s" icon={<MoreVertical size={18} />} />],
    ['Bestätige mit „Installieren“.'],
  ],
  'desktop-edge': [
    ['Klicke rechts in der Adressleiste auf das Zeichen zum Installieren.', <Sign key="s" icon={<Download size={18} />} />],
    ['Fehlt es, öffne das Menü, dann „Weitere Tools“, „Apps“ und „Diese Website als App installieren“.', <Sign key="s" icon={<More size={18} />} />],
    ['Bestätige mit „Installieren“.'],
  ],
};
const NOTE: Partial<Record<Way, string>> = {
  'in-app': 'Diese Seite ist gerade in einer anderen App geöffnet. Von hier aus lässt sich nichts installieren. Kopiere die Adresse und öffne sie in Safari oder Chrome.',
  'mac-safari-old': 'Dein Safari kann Seiten noch nicht als App ablegen. Das geht ab Safari 17 oder mit Chrome und Edge.',
  'desktop-firefox': 'Firefox bietet hier keine feste Installation an. Du kannst ONYVIQ im Browser ganz normal benutzen oder in Chrome oder Edge als App einrichten.',
  unknown: 'Für diesen Browser kennen wir keinen sicheren Weg. Suche im Menü nach „Installieren“ oder „Zum Startbildschirm hinzufügen“. ONYVIQ funktioniert auch ohne Installation.',
};

/** How to get ONYVIQ onto this device. The system prompt where there is one, a drawn guide everywhere else. */
export function InstallGuide() {
  const { installed, canPrompt, prompt } = useInstall();
  const [device] = useState(() => deviceOf(navigator.userAgent, navigator.platform, navigator.maxTouchPoints));
  const [copied, setCopied] = useState(false);
  const guided = !installed && !canPrompt;
  useEffect(() => {
    if (guided) counted('install-help');
  }, [guided]);
  if (installed)
    return (
      <p>
        <Check size={16} aria-hidden="true" /> ONYVIQ ist auf diesem Gerät eingerichtet. Du findest es bei deinen Apps.
      </p>
    );
  const steps = STEPS[device.way];
  return (
    <div className="install">
      {canPrompt ? (
        <Button variant="primary" size="lg" block icon={<Download size={18} />} onClick={() => void prompt()}>
          Jetzt installieren
        </Button>
      ) : steps ? (
        <>
          <h4 className="field-label">So geht es auf: {device.name}</h4>
          <ol className="install-steps">
            {steps.map(([text, sign], i) => (
              <li key={i}>
                <span>{text}</span>
                {sign}
              </li>
            ))}
          </ol>
        </>
      ) : (
        <p>{NOTE[device.way]}</p>
      )}
      {device.way === 'in-app' && (
        <Button
          icon={<Link size={16} />}
          onClick={() =>
            void navigator.clipboard?.writeText(location.origin).then(
              () => setCopied(true),
              () => {},
            )
          }
        >
          {copied ? 'Adresse kopiert' : 'Adresse kopieren'}
        </Button>
      )}
      <ul className="install-facts">
        <li>Zum Lesen und Schreiben braucht die App eine Verbindung. Ohne Netz startet sie, kann aber keine Nachrichten laden.</li>
        <li>{device.push === 'yes' ? 'Mitteilungen kannst du danach in den Einstellungen einschalten.' : device.push === 'installed' ? 'Mitteilungen gibt es auf Apple-Geräten nur in der App vom Home-Bildschirm, ab Version 16.4.' : 'Mitteilungen bei geschlossener App unterstützt dieses Gerät nicht.'}</li>
        <li>Neue Versionen bietet ONYVIQ von selbst an. Ein App-Store ist nicht nötig.</li>
      </ul>
    </div>
  );
}
