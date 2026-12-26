import { useState } from 'react';
import { roomName } from '../actions';
import type { Sanction, SanctionKind } from '../../../domain/types';
import { toast, useApp } from '../../../state/core';
import { Button } from '../../../design/components/primitives';
import { api } from '../client';
import { refresh } from '../live';
import { Problem, dateTime, useSubmit } from './form';

export function LegalLinks() {
  const f = useApp((s) => s.features);
  const links = [
    ['Impressum', f.imprint || '/entwurf-impressum.html'],
    ['Datenschutz', f.privacy || '/entwurf-datenschutz.html'],
    ['Nutzungsbedingungen', f.terms || '/entwurf-nutzungsbedingungen.html'],
  ].filter((l): l is [string, string] => !!l[1]);
  if (!links.length) return null;
  return (
    <nav className="legal" aria-label="Rechtliches">
      {links.map(([label, url]) => (
        <a key={label} href={url} target="_blank" rel="noopener noreferrer">
          {label}{url.startsWith('/entwurf-') ? ' (Entwurf)' : ''}
        </a>
      ))}
    </nav>
  );
}

export const SANCTION_LABEL: Record<SanctionKind, string> = { warn: 'Verwarnung', removal: 'Eine Nachricht von dir wurde entfernt', timeout: 'Schreibpause', 'room-ban': 'Raumsperre', restrict: 'Konto eingeschränkt', suspend: 'Konto gesperrt' };

/** One decision by the team: what, why, until when, and the way to object. */
export function SanctionCard({ s }: { s: Sanction }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const { busy, failure, run } = useSubmit();
  const canDismiss = s.kind === 'warn' || s.kind === 'removal';
  return (
    <article className="sanction">
      <h3>
        {SANCTION_LABEL[s.kind]}
        {s.roomId && ` · ${roomName(s.roomId)}`}
      </h3>
      <p>{s.reason}</p>
      <p className="hint">
        {dateTime(s.createdAt)}
        {s.expiresAt ? ` · gilt bis ${dateTime(s.expiresAt)}` : ['restrict', 'suspend', 'room-ban'].includes(s.kind) ? ' · ohne festes Ende' : ''}
      </p>
      {s.appeal ? (
        <p className="hint">
          {s.appeal.status === 'open' ? 'Dein Widerspruch wird von einer anderen Person geprüft.' : s.appeal.status === 'overturned' ? 'Dein Widerspruch hatte Erfolg.' : 'Dein Widerspruch wurde geprüft. Die Entscheidung bleibt bestehen.'}
          {s.appeal.answer && ` ${s.appeal.answer}`}
        </p>
      ) : open ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run(() => api('POST', `/sanctions/${s.id}/appeal`, { text: text.trim() }))) {
              toast('Dein Widerspruch ist eingegangen.', 'positive');
              await refresh();
            }
          }}
        >
          <label className="field">
            <span className="field-label">Was sollen wir noch einmal prüfen?</span>
            <textarea className="input input--area" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} />
          </label>
          <Problem failure={failure} />
          <div className="row-end">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Abbrechen
            </Button>
            <Button variant="primary" type="submit" disabled={busy || text.trim().length < 10}>
              Widerspruch senden
            </Button>
          </div>
        </form>
      ) : (
        <div className="row-end">
          <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
            Widerspruch einlegen
          </Button>
          {canDismiss && (
            <Button size="sm" disabled={busy} onClick={() => void run(async () => (await api('POST', `/sanctions/${s.id}/seen`), await refresh()))}>
              Verstanden
            </Button>
          )}
        </div>
      )}
    </article>
  );
}
