import { useId } from 'react';

/**
 * ONYVIQ ECLIPSE mark: a faceted bolt of champagne metal. The light falls from the upper
 * right, so the right facets are lit and the left ones lie in shadow – an eclipse in one
 * stroke. A small spark has left the upper tip. Original geometry, pure vector.
 */
export const BOLT_PATH = 'M41 3 L14.5 35.5 L29.5 35.5 L21.5 61 L49.5 26.5 L34.5 26.5 Z';
/** Shadow facets (left halves of both limbs). */
export const SHADE_PATH = 'M41 3 L14.5 35.5 L25 35.5 L36.6 18.8 Z M29.5 35.5 L21.5 61 L33 35.5 Z';
/** Highlight bevel along the lit edges. */
export const BEVEL_PATH = 'M41 3 L34.5 26.5 L49.5 26.5';
export const SPARK_PATH = 'M53 6 L54.4 9.6 L58 11 L54.4 12.4 L53 16 L51.6 12.4 L48 11 L51.6 9.6 Z';
/** Kept for icon rendering scripts that still import the old names. */
export const RING_PATH = BOLT_PATH;

export function LogoMark({ size = 32, title, mono = false, animated = false }: { size?: number; title?: string; mono?: boolean; animated?: boolean }) {
  const id = useId().replace(/:/g, '');
  const metal = mono ? 'currentColor' : `url(#m${id})`;
  return (
    <svg
      className={`logo-mark ${animated ? 'logo-mark--animated' : ''}`}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role={title ? 'img' : 'presentation'}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {!mono && (
        <defs>
          <linearGradient id={`m${id}`} x1="52" y1="4" x2="14" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0" style={{ stopColor: 'var(--logo-a, #fbf1dc)' }} />
            <stop offset="0.35" style={{ stopColor: 'var(--logo-b, #dcc398)' }} />
            <stop offset="0.7" style={{ stopColor: 'var(--logo-c, #8a6e45)' }} />
            <stop offset="1" style={{ stopColor: 'var(--logo-b, #dcc398)' }} />
          </linearGradient>
        </defs>
      )}
      <g className="logo-mark__core">
        <path d={BOLT_PATH} fill={metal} />
        <path d={SHADE_PATH} fill="#000" opacity={mono ? 0.28 : 0.42} />
      </g>
      <path className="logo-mark__ring" d={BOLT_PATH} pathLength={100} fill="none" stroke={mono ? 'currentColor' : 'var(--logo-d, #fff4dc)'} strokeOpacity={mono ? 0.6 : 0.55} strokeWidth="0.9" strokeLinejoin="miter" />
      <path d={BEVEL_PATH} fill="none" stroke="#fff" strokeOpacity={mono ? 0.3 : 0.7} strokeWidth="1.1" strokeLinejoin="miter" />
      <path className="logo-mark__spark" d={SPARK_PATH} fill={metal} />
    </svg>
  );
}

export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`wordmark ${className}`} aria-label="ONYVIQ">
      <span aria-hidden="true">ONYVIQ</span>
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
