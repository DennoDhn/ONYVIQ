import { useId, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { Eye } from '../../../design/icons';
import { EyeOff } from '../../../design/icons/more';
import { ApiError, messageOf } from '../client';

/** Small form pieces shared by the account screens. */

type FieldProps = { label: string; error?: string; hint?: ReactNode; aside?: ReactNode } & InputHTMLAttributes<HTMLInputElement>;

export function Field({ label, error, hint, aside, ...input }: FieldProps) {
  const id = useId();
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <span className="field__line">
        <input id={id} className="input" aria-invalid={!!error || undefined} aria-describedby={error || hint ? `${id}-d` : undefined} {...input} />
        {aside}
      </span>
      {(error || hint) && (
        <span id={`${id}-d`} className={`hint ${error ? 'is-error' : ''}`}>
          {error ?? hint}
        </span>
      )}
    </div>
  );
}

/** Typing errors are the usual reason why a password is refused, so it can be made visible. */
export function PasswordField(p: FieldProps) {
  const [shown, setShown] = useState(false);
  return (
    <Field
      {...p}
      type={shown ? 'text' : 'password'}
      autoCapitalize="none"
      spellCheck={false}
      aside={
        <button type="button" className="field__eye" aria-pressed={shown} aria-label="Eingabe anzeigen" onClick={() => setShown(!shown)}>
          {shown ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
        </button>
      }
    />
  );
}

export interface Failure {
  code: string;
  message: string;
  fields: Record<string, string>;
}

/** Runs one request at a time and keeps the server's answer for the form. */
export function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const run = async (fn: () => Promise<unknown>): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    setFailure(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setFailure(e instanceof ApiError ? { code: e.code, message: e.message, fields: e.fields } : { code: 'error', message: messageOf(e), fields: {} });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, failure, setFailure, run };
}

export const Problem = ({ failure }: { failure: Failure | null }) =>
  failure && !Object.keys(failure.fields).length ? (
    <p className="form-error" role="alert">
      {failure.message}
    </p>
  ) : null;

const fmt = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
export const dateTime = (t: number) => fmt.format(t);
