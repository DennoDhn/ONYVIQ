import { useState } from 'react';
import { attempt } from '../actions';
import { signOut } from '../later';
import { navigate } from '../../../app/router';
import { Button } from '../../../design/components/primitives';
import { Sheet } from '../../../design/components/Sheet';
import { api } from '../client';
import { useAccount } from '../state';
import { LegalLinks } from './parts';

/** New version of the terms: agree or sign out. Data export and deletion stay possible, see the privacy notice. */
export function TermsSheet() {
  const [busy, setBusy] = useState(false);
  const agree = async () => {
    setBusy(true);
    const done = await attempt(() => api('POST', '/terms').then(() => true));
    setBusy(false);
    if (done) useAccount.setState((s) => ({ account: s.account && { ...s.account, termsDue: false } }));
  };
  return (
    <Sheet open onClose={() => {}} kind="dialog" size="sm" title="Neue Nutzungsbedingungen" subtitle="Die Bedingungen haben sich geändert. Bitte lies sie und stimme zu, um weiterzumachen." initialFocus=".btn--primary">
      <LegalLinks />
      <Button variant="primary" block disabled={busy} onClick={() => void agree()}>
        Ich stimme zu
      </Button>
      <div className="row-wrap">
        <Button variant="ghost" onClick={() => navigate('/profile')}>
          Zu meinen Daten
        </Button>
        <Button variant="ghost" onClick={() => void signOut()}>
          Abmelden
        </Button>
      </div>
    </Sheet>
  );
}
