import { useId } from 'react';

/**
 * ONYVIQ mark: an open orbit ("O") around a cut onyx facet, with a single point that
 * has left the orbit — Connect Beyond. Pure geometry, original artwork.
 */
export function LogoMark({ size = 32, title, mono = false }: { size?: number; title?: string; mono?: boolean }) {
  const id = useId().replace(/:/g, '');
  const stroke = mono ? 'currentColor' : `url(#g${id})`;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role={title ? 'img' : 'presentation'} aria-label={title} aria-hidden={title ? undefined : true}>
      {!mono && (
        <defs>
          <linearGradient id={`g${id}`} x1="8" y1="6" x2="58" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0" style={{ stopColor: 'var(--logo-a, #f3e5c6)' }} />
            <stop offset="0.42" style={{ stopColor: 'var(--logo-b, #d6bc8b)' }} />
            <stop offset="0.7" style={{ stopColor: 'var(--logo-c, #9f8253)' }} />
            <stop offset="1" style={{ stopColor: 'var(--logo-d, #e9d6ae)' }} />
          </linearGradient>
          <linearGradient id={`f${id}`} x1="24" y1="18" x2="40" y2="46" gradientUnits="userSpaceOnUse">
            <stop offset="0" style={{ stopColor: 'var(--logo-a, #f3e5c6)' }} stopOpacity="0.95" />
            <stop offset="1" style={{ stopColor: 'var(--logo-c, #9f8253)' }} stopOpacity="0.55" />
          </linearGradient>
        </defs>
      )}
      <path d="M53.75 21.86 A24 24 0 1 1 42.14 10.25" fill="none" stroke={stroke} strokeWidth="3.4" strokeLinecap="round" />
      <path d="M32 19.5 L40.5 32 L32 44.5 L23.5 32 Z" fill={mono ? 'currentColor' : `url(#f${id})`} opacity={mono ? 0.9 : 1} />
      <path d="M32 19.5 L32 44.5 M23.5 32 L40.5 32" stroke={mono ? 'var(--surface-0)' : 'rgba(9,11,14,0.35)'} strokeWidth="0.8" />
      <path d="M51.9 7.6 L55.6 11.3 L51.9 15 L48.2 11.3 Z" fill={stroke} />
    </svg>
  );
}

export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`wordmark ${className}`} aria-label="ONYVIQ">
      ONYVIQ
    </span>
  );
}

export function Brand({ size = 28, showWord = true }: { size?: number; showWord?: boolean }) {
  return (
    <span className="brand">
      <LogoMark size={size} />
      {showWord && <Wordmark />}
    </span>
  );
}
