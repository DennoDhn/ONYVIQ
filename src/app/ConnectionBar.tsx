import { useEffect, useState } from 'react';
import { WifiOff } from '../design/icons';
import { useApp } from '../state/core';

/** Says plainly when nothing can be sent or received. A short reconnect stays silent. */
export function ConnectionBar() {
  const link = useApp((s) => s.link);
  const note = useApp((s) => s.linkNote);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (link !== 'connecting') return setSlow(false);
    const t = setTimeout(() => setSlow(true), 2500);
    return () => clearTimeout(t);
  }, [link]);
  const show = link === 'offline' || note || (link === 'connecting' && slow);
  return (
    <div className="connection" role="status">
      {show && (
        <div className="banner banner--warning">
          <WifiOff size={15} aria-hidden="true" />
          <span>{note ?? (link === 'offline' ? 'Offline. Nachrichten werden gesendet, sobald die Verbindung zurück ist.' : 'Verbindung unterbrochen. Neuer Versuch läuft …')}</span>
        </div>
      )}
    </div>
  );
}
