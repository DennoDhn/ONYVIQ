import { SUPPORT_CATEGORIES, TICKET_STATUS, WISH_STATUS } from '../../../domain/support';
import { Button } from '../../../design/components/primitives';
import { platform } from '../platform';
import { useList } from './councilParts';
import { TicketForm } from './Support';
import { WishForm } from './Wishes';

/** Requests, ideas and faults inside ModBOT: the same forms as on their own screens. */
export function BotFeedback({ what, onDone, onLeave }: { what: 'ticket' | 'moderation' | 'idea' | 'bug' | 'mine'; onDone: () => void; onLeave: (path: string) => void }) {
  if (what === 'mine') return <Mine onLeave={onLeave} />;
  return <div className="bot-block">{what === 'idea' || what === 'bug' ? <WishForm kind={what === 'bug' ? 'bug' : 'feature'} onSent={onDone} /> : <TicketForm category={what === 'moderation' ? 'moderation' : ''} onSent={onDone} />}</div>;
}

function Mine({ onLeave }: { onLeave: (path: string) => void }) {
  const tickets = useList(() => platform.tickets());
  const wishes = useList(() => platform.wishes('mine', 'new'));
  return (
    <div className="bot-block">
      <p className="bot-label">Anfragen an das Team</p>
      {tickets.data ? (
        <ul className="bot-list">
          {tickets.data.slice(0, 8).map((t) => (
            <li key={t.id}>
              <button className="text-link" onClick={() => onLeave(`/support/${t.id}`)}>
                {t.subject}
              </button>
              <span className="bot-state">{TICKET_STATUS[t.status]}</span>
              <small>{SUPPORT_CATEGORIES.find((c) => c.id === t.category)?.label}</small>
            </li>
          ))}
          {!tickets.data.length && <li className="hint">Noch keine Anfrage.</li>}
        </ul>
      ) : (
        tickets.state
      )}
      <p className="bot-label">Ideen und Fehler</p>
      {wishes.data ? (
        <ul className="bot-list">
          {wishes.data.slice(0, 8).map((w) => (
            <li key={w.id}>
              <strong>{w.title}</strong>
              <span className="bot-state">{WISH_STATUS[w.status]}</span>
              {w.answer && <small>{w.answer}</small>}
            </li>
          ))}
          {!wishes.data.length && <li className="hint">Noch kein Vorschlag.</li>}
        </ul>
      ) : (
        wishes.state
      )}
      <Button size="sm" variant="ghost" onClick={() => onLeave('/wishes')}>
        Alle Ideen ansehen
      </Button>
    </div>
  );
}
