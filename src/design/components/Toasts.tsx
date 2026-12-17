import { CheckCircle2, CircleAlert, Info } from 'lucide-react';
import { dismissToast, useApp } from '../../state/store';

export function Toasts() {
  const toasts = useApp((s) => s.toasts);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast--${t.tone}`}>
          <span className="toast__icon" aria-hidden="true">
            {t.tone === 'positive' ? <CheckCircle2 size={16} /> : t.tone === 'danger' ? <CircleAlert size={16} /> : <Info size={16} />}
          </span>
          <span className="toast__text">{t.text}</span>
          {t.action && (
            <button
              className="toast__action"
              onClick={() => {
                t.action!.run();
                dismissToast(t.id);
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
