import { useState } from 'react';
import { useApp } from '../../../state/core';
import { Button } from '../../../design/components/primitives';
import { signOut } from '../later';
import { api } from '../client';
import { refresh } from '../live';
import { useAccount } from '../state';
import { Problem, dateTime, useSubmit } from './form';
import { SanctionCard } from './parts';
import { Overview, TicketView } from './Support';

/** Requests stay possible, for example about data protection, and the answers can be read here. */
export function LockedHelp() {
  const [open, setOpen] = useState<string | null>(null);
  if (open === null)
    return (
      <Button variant="ghost" onClick={() => setOpen('')}>
        Dem Team schreiben
      </Button>
    );
  return open ? <TicketView key={open} id={open} onBack={() => setOpen('')} /> : <Overview embedded onOpen={setOpen} />;
}

/** Suspended or about to be deleted: the reason, the objection and the own data stay reachable. */
export function Locked() {
  const a = useAccount((s) => s.account);
  const me = useApp((s) => s.me);
  const support = useApp((s) => s.features.support);
  const { busy, failure, run } = useSubmit();
  if (!a) return null;
  return (
    <section className="register" aria-labelledby="locked-h">
      <h1 id="locked-h" className="register__title display">
        {a.suspended ? 'Dein Konto ist gesperrt' : 'Dein Konto wird gelöscht'}
      </h1>
      {a.deletionAt && !a.suspended && (
        <>
          <p className="register__text">
            {me?.nick}, dein Konto und deine Daten werden am {dateTime(a.deletionAt)} endgültig gelöscht. Bis dahin kannst du es dir anders überlegen.
          </p>
          <Problem failure={failure} />
          <Button variant="primary" size="lg" block disabled={busy} onClick={() => void run(async () => (await api('POST', '/account/keep'), await refresh()))}>
            Konto behalten
          </Button>
        </>
      )}
      {a.sanctions.map((s) => (
        <SanctionCard key={s.id} s={s} />
      ))}
      {support && <LockedHelp />}
      <div className="row-wrap">
        <a className="btn btn--ghost" href="/api/export" download>
          Meine Daten herunterladen
        </a>
        <Button variant="ghost" onClick={() => void signOut()}>
          Abmelden
        </Button>
      </div>
    </section>
  );
}
