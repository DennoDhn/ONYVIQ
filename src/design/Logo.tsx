import { useId, useState } from 'react';

/**
 * ONYVIQ ECLIPSE mark – the split diamond.
 *
 * Two chevrons of cut champagne titanium interlock into a diamond with an open
 * core. Each chevron runs out into a needle: the left one rises above the top,
 * the right one falls below the base. Every limb is ground into two facets
 * (outer and inner) so light breaks along a centre ridge. The light comes from
 * the upper left: the rising needle and the falling needle's outer facet catch it,
 * the upper-right limb and the lower-left limb lie in shade.
 *
 * Geometry reconstructed from the ECLIPSE reference, drawn on a 64 × 64 grid.
 */
export const MARK = {
  /** Upper-right limb (behind the rising needle). */
  urOut: 'M32.69 10.24 L48.91 29.79 L44.48 29.79 L30.93 13.44 Z',
  urIn: 'M30.93 13.44 L44.48 29.79 L40.05 29.79 L29.16 16.65 Z',
  /** Lower-left limb (tucked under the falling needle). */
  llOut: 'M15.09 29.38 L30.66 48.15 L32.10 45.32 L18.71 29.18 Z',
  llIn: 'M18.71 29.18 L32.10 45.32 L33.55 42.49 L22.34 28.98 Z',
  /** Rising needle (upper-left limb). */
  ulOut: 'M37.23 2.00 L15.09 29.38 L18.71 29.18 Z',
  ulIn: 'M37.23 2.00 L18.71 29.18 L22.34 28.98 Z',
  /** Falling needle (lower-right limb). */
  lrOut: 'M48.91 29.79 L23.54 62.00 L44.48 29.79 Z',
  lrIn: 'M44.48 29.79 L23.54 62.00 L40.05 29.79 Z',
  /** Outer silhouette, used for the contact shadow, bloom and the drawn outline. */
  outline: 'M37.23 2.00 L15.09 29.38 L30.66 48.15 L23.54 62.00 L48.91 29.79 L32.69 10.24 Z',
  /** Lit edges: the rising needle's outer flank and the falling needle's outer flank. */
  litEdges: 'M37.23 2.00 L15.09 29.38 M48.91 29.79 L23.54 62.00',
  /** Centre ridges of all four limbs. */
  ridges: 'M37.23 2 L16.9 29.28 M30.93 13.44 L44.48 29.79 M16.9 29.28 L31.38 46.74 M44.48 29.79 L23.54 62',
} as const;

/** Kept for scripts that still import the old names. */
export const RING_PATH = MARK.outline;

type Tone = { a: string; b: string };
const FACETS: Record<Exclude<keyof typeof MARK, 'outline' | 'litEdges' | 'ridges'>, Tone & { from: [number, number]; to: [number, number] }> = {
  urOut: { a: '#a06c43', b: '#f3cfa4', from: [32, 10], to: [49, 30] },
  urIn: { a: '#4e321e', b: '#8a5c37', from: [30, 14], to: [44, 30] },
  llOut: { a: '#e8b987', b: '#8d5f39', from: [15, 29], to: [31, 48] },
  llIn: { a: '#7d5532', b: '#3b2614', from: [19, 29], to: [33, 45] },
  ulOut: { a: '#ffffff', b: '#e0a873', from: [37, 2], to: [15, 29] },
  ulIn: { a: '#f4d6b0', b: '#9a6337', from: [37, 2], to: [22, 29] },
  lrOut: { a: '#ffe7c6', b: '#ffffff', from: [49, 30], to: [26, 58] },
  lrIn: { a: '#8c5c35', b: '#f1cfa6', from: [44, 30], to: [25, 60] },
};
const ORDER = ['urOut', 'urIn', 'llOut', 'llIn', 'ulOut', 'ulIn', 'lrOut', 'lrIn'] as const;

export function LogoMark({ size = 32, title, mono = false, animated = false }: { size?: number; title?: string; mono?: boolean; animated?: boolean }) {
  const id = useId().replace(/:/g, '');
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
          {ORDER.map((k) => {
            const f = FACETS[k];
            return (
              <linearGradient key={k} id={`${k}${id}`} x1={f.from[0]} y1={f.from[1]} x2={f.to[0]} y2={f.to[1]} gradientUnits="userSpaceOnUse">
                <stop offset="0" style={{ stopColor: `var(--lf-${k}-a, ${f.a})` }} />
                <stop offset="1" style={{ stopColor: `var(--lf-${k}-b, ${f.b})` }} />
              </linearGradient>
            );
          })}
          <filter id={`bl${id}`} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="2.4" />
          </filter>
          <filter id={`sh${id}`} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="1.3" />
          </filter>
          <radialGradient id={`gl${id}`}>
            <stop offset="0" stopColor="#fff" />
            <stop offset="0.35" style={{ stopColor: 'var(--lf-glint, #fff3dc)', stopOpacity: 0.7 }} />
            <stop offset="1" style={{ stopColor: 'var(--lf-glint-edge, #ffd9a8)', stopOpacity: 0 }} />
          </radialGradient>
        </defs>
      )}
      {!mono && (
        <g className="logo-mark__aura" aria-hidden="true">
          {/* contact shadow: the metal sits on the titanium, slightly lower right */}
          <g transform="translate(1.4 1.8)" fill="#000" style={{ opacity: 'var(--lf-shadow, 0.55)' }} filter={`url(#sh${id})`}>
            {ORDER.map((k) => (
              <path key={k} d={MARK[k]} />
            ))}
          </g>
          {/* diffuse bloom around the cut metal in the theme's light colour; the open core stays dark */}
          <g style={{ fill: 'var(--lf-bloom, #e9a464)', opacity: 'var(--lf-bloom-o, 0.4)' }} filter={`url(#bl${id})`}>
            {ORDER.map((k) => (
              <path key={k} d={MARK[k]} />
            ))}
          </g>
        </g>
      )}
      <g className="logo-mark__core">
        {ORDER.map((k) => (
          <path key={k} d={MARK[k]} fill={mono ? 'currentColor' : `url(#${k}${id})`} opacity={mono ? (k.endsWith('In') ? 0.72 : 1) : 1} />
        ))}
      </g>
      <path className="logo-mark__ring" d={MARK.outline} pathLength={100} fill="none" stroke={mono ? 'currentColor' : 'var(--lf-ring, #fff2dc)'} strokeOpacity={mono ? 0.5 : 0.28} strokeWidth="0.5" strokeLinejoin="miter" />
      {!mono && (
        <>
          <path d={MARK.ridges} fill="none" style={{ stroke: 'var(--lf-ring, #fff8ec)' }} strokeOpacity="0.22" strokeWidth="0.3" />
          <path d={MARK.litEdges} fill="none" stroke="#fff" strokeOpacity="0.85" strokeWidth="0.55" strokeLinecap="round" />
          {/* diamond glints on the left vertex and the falling needle */}
          <g className="logo-mark__spark">
            <ellipse cx="16.4" cy="29.3" rx="1.9" ry="0.8" fill={`url(#gl${id})`} />
            <ellipse cx="35.5" cy="44" rx="1.2" ry="3.4" transform="rotate(38 35.5 44)" fill={`url(#gl${id})`} opacity="0.85" />
          </g>
        </>
      )}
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

/**
 * Logo with the facet reflection from the asset pack: a small light on the upper lit ridge
 * (the rising needle's outer flank), never over the open core. Omitted on small logos.
 * In Lebendig the facet gleams once when the app starts.
 */
let facetGleamed = false;
export function LitLogoMark({ size = 64, title, display, animated }: { size?: number; title?: string; display?: number; animated?: boolean }) {
  // `display` is the rendered size when CSS draws the mark smaller than its box.
  const shown = display ?? size;
  const [gleam] = useState(() => {
    if (facetGleamed) return false;
    facetGleamed = true;
    return true;
  });
  return (
    <span className="logo-lit">
      <LogoMark size={size} title={title} animated={animated} />
      {shown >= 28 && (
        <span
          className={`ov-light ov-facet ${gleam ? 'is-lit' : ''}`}
          aria-hidden="true"
          style={{ left: '45%', top: '19%', ['--ov-w' as string]: `${Math.round(Math.min(24, Math.max(18, shown * 0.42)))}px`, ['--ov-angle' as string]: '-12deg' }}
        />
      )}
    </span>
  );
}
