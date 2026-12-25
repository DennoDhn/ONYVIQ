import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { Id } from '../../../domain/types';
import { useApp } from '../../../state/core';
import { Button, EmptyState } from '../../../design/components/primitives';
import { Sheet } from '../../../design/components/Sheet';

/** Loads a list, shows waiting and failure, and offers a reload after each change. */
export function useList<T>(load: () => Promise<T | undefined>) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    const r = await load();
    setFailed(r === undefined);
    if (r !== undefined) setData(r);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => void reload(), [reload]);
  const state: ReactNode = failed ? (
    <EmptyState title="Nicht geladen" action={<Button onClick={() => void reload()}>Erneut versuchen</Button>}>
      Diese Daten konnten nicht geladen werden.
    </EmptyState>
  ) : !data ? (
    <p className="hint" role="status">
      Wird geladen …
    </p>
  ) : null;
  return { data, state, reload };
}

/** Every decision needs a reason; it ends up in the audit log and, where it concerns a person, with them. */
export function ReasonSheet({ title, action, danger, children, onSubmit, onClose }: { title: string; action: string; danger?: boolean; children?: ReactNode; onSubmit: (reason: string) => Promise<boolean>; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open onClose={onClose} kind="dialog" size="sm" title={title}>
      <form
        className="reg-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const done = await onSubmit(reason.trim());
          setBusy(false);
          if (done) onClose();
        }}
      >
        {children}
        <label className="field">
          <span className="field-label">Begründung (Pflicht, wird protokolliert)</span>
          <textarea className="input input--area" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
        </label>
        <Button variant={danger ? 'danger' : 'primary'} block type="submit" disabled={busy || reason.trim().length < 8}>
          {action}
        </Button>
      </form>
    </Sheet>
  );
}

export const Nick = ({ id }: { id: Id }) => <>{useApp((s) => s.profiles[id]?.nick) ?? 'Unbekannt'}</>;
