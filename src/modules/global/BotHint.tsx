import { useEffect, useState } from 'react';
import { ModBotIcon } from '../../design/icons';
import type { Id } from '../../domain/types';
import { ui, useUi } from '../../state/ui';

const clock = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });

/** What ModBOT says to one person, between their chat and their text field. Nobody else gets it. */
export function BotHint({ channelId, onShow }: { channelId: Id; onShow: (messageId: Id) => void }) {
  const hint = useUi((s) => s.hints[channelId]);
  const rest = useUi((s) => s.restUntil);
  const [, tick] = useState(0);
  useEffect(() => {
    const left = rest - Date.now();
    if (left <= 0) return;
    const t = setTimeout(() => (ui.rest(0), tick((n) => n + 1)), left);
    return () => clearTimeout(t);
  }, [rest]);
  const resting = rest > Date.now();
  if (!hint && !resting) return null;
  const done = () => ui.setHint(channelId, null);
  return (
    <aside className="bot-hint" role="status">
      <ModBotIcon size={20} aria-hidden="true" />
      <div>
        <p>
          {resting ? `Deine Pause geht bis ${clock.format(rest)} Uhr. Lesen kannst du weiter.` : hint!.text} {!resting && <small>Nur für dich sichtbar.</small>}
        </p>
        <div className="bot-hint__acts">
          {resting ? (
            <button className="text-link" onClick={() => ui.rest(0)}>
              Pause beenden
            </button>
          ) : (
            <>
              <button className="text-link" onClick={done}>
                Verstanden
              </button>
              {hint!.step === 3 ? (
                <button className="text-link" onClick={() => (ui.rest(10), done())}>
                  10 Minuten Pause
                </button>
              ) : hint!.step === 2 ? (
                <button className="text-link" onClick={() => (ui.askBot({ command: 'regeln', channelId }), done())}>
                  Regeln lesen
                </button>
              ) : (
                <button className="text-link" onClick={() => onShow(hint!.messageId)}>
                  Nachricht ansehen
                </button>
              )}
              <button className="text-link" onClick={() => ui.askBot({ command: 'hilfe', rest: 'Warum hat ModBOT mir einen Hinweis gegeben?' })}>
                Warum?
              </button>
            </>
          )}
        </div>
      </div>
    </aside>
  );
}
