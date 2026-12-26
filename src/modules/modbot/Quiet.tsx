import { useState } from 'react';
import { X } from '../../design/icons';
import { QUIET_HOURS } from '../../domain/quiet';
import type { Id } from '../../domain/types';
import { countModbot, setQuiet } from '#adapter/later';
import { Button, Chip, Toggle } from '../../design/components/primitives';
import { toast, useApp, useQuiet } from '../../state/store';
import { PersonPicker } from './Report';

const until = new Intl.DateTimeFormat('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
const hoursLabel = (h: number) => (h < 24 ? `${h} Std.` : h === 24 ? '1 Tag' : `${h / 24} Tage`);

/** A layer above the own settings: it ends by itself and leaves everything as it was. */
export function QuietForm({ channelId, onDone }: { channelId?: Id; onDone?: () => void }) {
  const running = useQuiet();
  const profiles = useApp((s) => s.profiles);
  const [hours, setHours] = useState<number>(3);
  const [q, setQ] = useState({ pause: true, noReactions: false, noSystem: false });
  const [people, setPeople] = useState<Id[]>([]);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const act = async (value: Parameters<typeof setQuiet>[0]) => {
    setBusy(true);
    const done = await setQuiet(value);
    setBusy(false);
    return done;
  };
  if (running) {
    const what = [running.pause && 'keine Push-Nachrichten und Töne', running.noReactions && 'keine Reaktionen', running.noSystem && 'keine Systemhinweise', running.people.length > 0 && `${running.people.map((p) => profiles[p]?.nick).filter(Boolean).join(', ') || `${running.people.length} Personen`} ausgeblendet`].filter(Boolean);
    return (
      <div className="bot-block">
        <h3 className="bot-title">Ruhemodus bis {until.format(running.until)} Uhr</h3>
        <p>{what.join(' · ')}</p>
        <Button variant="primary" block busy={busy} onClick={() => void act(null).then((ok) => ok && (toast('Alles wieder wie vorher', 'positive'), onDone?.()))}>
          Jetzt beenden
        </Button>
        <p className="hint">Danach gelten wieder genau deine eigenen Einstellungen. Hinweise zur Sicherheit deines Kontos kommen immer an.</p>
      </div>
    );
  }
  return (
    <div className="bot-block">
      <h3 className="bot-title">Eine Zeit lang Ruhe</h3>
      <div className="chips" role="group" aria-label="Wie lange?">
        {QUIET_HOURS.map((h) => (
          <Chip key={h} selected={hours === h} onClick={() => setHours(h)}>
            {hoursLabel(h)}
          </Chip>
        ))}
      </div>
      <Toggle id="quiet-pause" checked={q.pause} onChange={(pause) => setQ({ ...q, pause })} label="Mitteilungen pausieren" description="Keine Push-Nachrichten, keine Töne. Alles bleibt unter Mitteilungen nachlesbar." />
      <Toggle id="quiet-reactions" checked={q.noReactions} onChange={(noReactions) => setQ({ ...q, noReactions })} label="Reaktionen ausblenden" />
      <Toggle id="quiet-system" checked={q.noSystem} onChange={(noSystem) => setQ({ ...q, noSystem })} label="Systemhinweise in Chats ausblenden" />
      {people.length > 0 && (
        <div className="chips">
          {people.map((p) => (
            <button key={p} className="chip is-on" aria-label={`${profiles[p]?.nick ?? 'Person'} wieder einblenden`} onClick={() => setPeople(people.filter((x) => x !== p))}>
              {profiles[p]?.nick} <X size={13} aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
      {picking ? (
        <PersonPicker channelId={channelId} onPick={(id) => (setPeople([...new Set([...people, id])]), setPicking(false))} />
      ) : (
        <Button size="sm" variant="ghost" onClick={() => setPicking(true)}>
          Person für diese Zeit ausblenden
        </Button>
      )}
      <Button
        variant="primary"
        block
        busy={busy}
        disabled={!q.pause && !q.noReactions && !q.noSystem && !people.length}
        onClick={async () => {
          if (!(await act({ hours, ...q, people }))) return;
          countModbot('quiet');
          toast('Ruhemodus ist an', 'positive');
          onDone?.();
        }}
      >
        Ruhemodus starten
      </Button>
      <p className="hint">Nur deine Ansicht ändert sich. Niemand sonst merkt etwas davon.</p>
    </div>
  );
}
