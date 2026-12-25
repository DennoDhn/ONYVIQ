import { useApp } from '../../../state/core';
import { Button } from '../../../design/components/primitives';
import { signOut } from '../actions';
import { api } from '../client';
import { refresh } from '../live';
import { useAccount } from '../state';
import { Problem, dateTime, useSubmit } from './form';
import { SanctionCard } from './parts';

/** Suspended or about to be deleted: the reason, the objection and the own data stay reachable. */
export function Locked() {
  const a = useAccount((s) => s.account);
  const me = useApp((s) => s.me);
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
