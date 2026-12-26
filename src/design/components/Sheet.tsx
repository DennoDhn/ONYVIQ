import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from '../icons';
import { IconButton } from './primitives';
import { consumeIgnoredPop, programmaticBack } from '../../app/history';

/**
 * Accessible modal surface.
 * - kind "sheet": bottom sheet on phones, right-side panel ≥ 900px.
 * - kind "dialog": centered dialog.
 * Focus is trapped and restored; Escape and the browser/system back gesture close it.
 */

const stack: string[] = [];

export function useOverlayHistory(id: string, open: boolean, onClose: () => void) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    stack.push(id);
    history.pushState({ ...(history.state ?? {}), overlay: id }, '');
    let closedByPop = false;
    const onPop = () => {
      if (consumeIgnoredPop()) return;
      if (stack[stack.length - 1] !== id) return;
      closedByPop = true;
      closeRef.current();
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      const idx = stack.lastIndexOf(id);
      if (idx >= 0) stack.splice(idx, 1);
      if (!closedByPop && history.state?.overlay === id) programmaticBack();
    };
  }, [id, open]);
}

function useFocusTrap(ref: React.RefObject<HTMLElement | null>, open: boolean, initialFocus?: string) {
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current;
    if (!el) return;
    const first = (initialFocus && el.querySelector<HTMLElement>(initialFocus)) || el.querySelector<HTMLElement>('[data-autofocus]') || el;
    // Whoever is faster than the next frame keeps the field they chose.
    requestAnimationFrame(() => {
      if (document.activeElement === el || !el.contains(document.activeElement)) first.focus({ preventScroll: true });
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const items = [...el.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),textarea,input:not([disabled]),select,[tabindex]:not([tabindex="-1"])')].filter((n) => n.offsetParent !== null);
      if (!items.length) return;
      const a = items[0]!;
      const b = items[items.length - 1]!;
      if (e.shiftKey && document.activeElement === a) {
        e.preventDefault();
        b.focus();
      } else if (!e.shiftKey && document.activeElement === b) {
        e.preventDefault();
        a.focus();
      }
    };
    el.addEventListener('keydown', onKey);
    return () => {
      el.removeEventListener('keydown', onKey);
      prev?.focus?.({ preventScroll: true });
    };
  }, [ref, open, initialFocus]);
}

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  kind?: 'sheet' | 'dialog';
  size?: 'sm' | 'md' | 'lg';
  initialFocus?: string;
  headerAside?: ReactNode;
  className?: string;
}

export function Sheet({ open, onClose, title, subtitle, children, footer, kind = 'sheet', size = 'md', initialFocus, headerAside, className = '' }: SheetProps) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  useOverlayHistory(id, open, onClose);
  useFocusTrap(ref, open, initialFocus);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || stack[stack.length - 1] !== id) return;
      // The sheet below hears the same key a moment later, when it may be the top one already.
      e.stopImmediatePropagation();
      closeRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, id]);

  if (!open) return null;
  return createPortal(
    <div className={`overlay overlay--${kind}`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={`surface surface--${kind} surface--${size} ${className}`} role="dialog" aria-modal="true" aria-labelledby={`${id}-t`} tabIndex={-1}>
        {kind === 'sheet' && <div className="surface__grip" aria-hidden="true" />}
        <header className="surface__head">
          <div className="surface__titles">
            <h2 className="surface__title" id={`${id}-t`}>
              {title}
            </h2>
            {subtitle && <p className="surface__subtitle">{subtitle}</p>}
          </div>
          {headerAside}
          <IconButton label="Schließen" icon={<X size={18} />} onClick={onClose} size="sm" />
        </header>
        <div className="surface__body">{children}</div>
        {footer && <footer className="surface__foot">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}
