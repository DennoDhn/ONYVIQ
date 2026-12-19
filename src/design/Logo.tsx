import { useId } from 'react';

/**
 * ONYVIQ Facet mark: an octagonal ring (a cut stone seen from above), open on its upper-right
 * facet. The cut core sits at the centre, a spark has left the ring through the opening –
 * Connect Beyond. Pure geometry, original artwork; the chamfer is the system's signature shape.
 */
export const RING_PATH = 'M52.25 24.19 L52.25 41.81 L39.81 54.25 L22.19 54.25 L9.75 41.81 L9.75 24.19 L22.19 11.75 L39.81 11.75';
export const CORE_PATH = 'M27.9 25.5 L34.1 25.5 L38.5 29.9 L38.5 36.1 L34.1 40.5 L27.9 40.5 L23.5 36.1 L23.5 29.9 Z';
export const FACET_PATH = 'M27.9 25.5 L34.1 25.5 L31 33 Z M23.5 29.9 L27.9 25.5 L31 33 Z';
export const SPARK_PATH = 'M53.4 6.6 L57.4 10.6 L53.4 14.6 L49.4 10.6 Z';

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
          <linearGradient id={`m${id}`} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0" style={{ stopColor: 'var(--logo-a, #f6e8c9)' }} />
            <stop offset="0.38" style={{ stopColor: 'var(--logo-b, #d8bf8e)' }} />
            <stop offset="0.68" style={{ stopColor: 'var(--logo-c, #8f7448)' }} />
            <stop offset="1" style={{ stopColor: 'var(--logo-a, #f6e8c9)' }} />
          </linearGradient>
          <linearGradient id={`c${id}`} x1="24" y1="25" x2="38" y2="41" gradientUnits="userSpaceOnUse">
            <stop offset="0" style={{ stopColor: 'var(--logo-b, #d8bf8e)' }} stopOpacity="0.95" />
            <stop offset="1" style={{ stopColor: 'var(--logo-c, #8f7448)' }} stopOpacity="0.7" />
          </linearGradient>
        </defs>
      )}
      <path className="logo-mark__ring" d={RING_PATH} pathLength={100} fill="none" stroke={metal} strokeWidth="4.4" strokeLinejoin="miter" strokeMiterlimit={4} />
      <g className="logo-mark__core">
        <path d={CORE_PATH} fill={mono ? 'currentColor' : `url(#c${id})`} />
        <path d={FACET_PATH} fill={mono ? 'var(--surface-0)' : 'var(--logo-d, #fff6df)'} opacity={mono ? 0.35 : 0.5} />
      </g>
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
