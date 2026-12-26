import { GlobalChat, PrivateChat, RoomsIcon, SafeZoneIcon, SignalIcon, type Icon } from '../../design/icons';
import { ArrowRight, GamesIcon } from '../../design/icons/more';
import { useApp } from '../../state/core';
import './start.css';

interface Item {
  icon: Icon;
  name: string;
  text: string;
  path: string;
}

/**
 * What ONYVIQ offers, on the page before the chat. Only what can really be used is shown as an entry;
 * modules that are switched off are named as such and lead nowhere.
 */
export function Highlights({ onOpen, note }: { onOpen: (path: string) => void; note?: string }) {
  const f = useApp((s) => s.features);
  const items: Item[] = [
    { icon: GlobalChat, name: 'Global Chat', text: 'Ein gemeinsamer Raum für alle. Reinkommen und mitreden.', path: '/global' },
    {
      icon: RoomsIcon,
      name: 'Räume',
      text: f.communities ? 'Themenwelten von Technik bis Familie. Jeder Raum hat eigene Regeln und Menschen, die sich darum kümmern.' : 'Räume mit eigenem Thema und eigenen Regeln.',
      path: '/rooms',
    },
    { icon: PrivateChat, name: 'Privat', text: 'Gespräche zu zweit. Sie beginnen erst, wenn beide es wollen.', path: '/private' },
  ];
  if (f.signal) items.push({ icon: SignalIcon, name: 'Signal', text: 'Nachrichten aus der Community, von einer Redaktion geprüft.', path: '/signal' });
  if (f.games) items.push({ icon: GamesIcon, name: 'Minispiele', text: 'Eine kurze Runde im privaten Gespräch.', path: '/private' });
  if (f.safeZone) items.push({ icon: SafeZoneIcon, name: 'Safe Zone für Frauen', text: 'Ein eigener, moderierter Bereich. Der Zutritt wird persönlich geprüft.', path: '/safe-zone' });
  const later = [!f.signal && 'Signal', !f.games && 'Minispiele', !f.safeZone && 'Safe Zone für Frauen'].filter(Boolean);
  return (
    <section className="highlights" aria-labelledby="highlights-h">
      <h2 id="highlights-h" className="caps highlights__title">
        Das erwartet dich
      </h2>
      <ul className="highlights__list">
        {items.map(({ icon: Icon, ...i }) => (
          <li key={i.name}>
            <button className="highlight" onClick={() => onOpen(i.path)}>
              <span className="highlight__icon">
                <Icon size={20} strokeWidth={1.6} aria-hidden="true" />
              </span>
              <span className="highlight__text">
                <span className="highlight__name">{i.name}</span>
                <span className="highlight__desc">{i.text}</span>
              </span>
              <ArrowRight size={18} className="highlight__go" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {later.length > 0 && <p className="hint">In Vorbereitung und noch nicht nutzbar: {later.join(', ')}.</p>}
      {note && <p className="hint">{note}</p>}
    </section>
  );
}
