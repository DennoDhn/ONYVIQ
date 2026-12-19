import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/*
 * ECLIPSE geometry system.
 *
 * Two light edges, mirrored on the diagonal: the header's panel edge rises to the right and
 * catches the light at its upper-right shoulder; the navigation's edge sweeps down to the
 * lower left and catches it there. Everything else stays calm. All curves are drawn in a
 * coordinate space whose height is the element's real pixel height, so they are stretched
 * only horizontally; strokes use non-scaling-stroke and keep their hairline width.
 */

/** Header panel edge: low on the left, rising to a rounded shoulder at the upper right. */
export function headerEdge(h: number, top: number) {
  const l = top + 20; // left start
  return {
    edge: `M0 ${l} C 96 ${l - 1}, 196 ${top + 10}, 300 ${top - 2} C 340 ${top - 7}, 372 ${top - 8}, 388 ${top + 2} C 396 ${top + 7}, 400 ${top + 16}, 400 ${top + 30}`,
    panel: `M0 ${l} C 96 ${l - 1}, 196 ${top + 10}, 300 ${top - 2} C 340 ${top - 7}, 372 ${top - 8}, 388 ${top + 2} C 396 ${top + 7}, 400 ${top + 16}, 400 ${top + 30} L400 ${h + 1} L0 ${h + 1} Z`,
  };
}

/** Navigation edge: the panel's lower-left corner sweeps down into the bar. */
export function navEdge(dip: number) {
  return {
    edge: `M0 ${dip} C 16 ${dip * 0.62}, 44 ${dip * 0.3}, 96 ${dip * 0.14} C 160 ${dip * 0.02}, 260 0, 400 0`,
    panel: `M0 -1 L400 -1 L400 0 C 260 0, 160 ${dip * 0.02}, 96 ${dip * 0.14} C 44 ${dip * 0.3}, 16 ${dip * 0.62}, 0 ${dip} Z`,
  };
}

function useHeight<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [h, setH] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setH(Math.round(el.getBoundingClientRect().height));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, h] as const;
}

/**
 * The light edge itself: a hairline in brushed champagne whose intensity follows the
 * direction of the light (`from` = where it is brightest), a soft bloom of the same curve,
 * and a dark shadow line just inside it that gives the panel its thickness.
 */
export function EclipseLightEdge({ d, h, from }: { d: string; h: number; from: 'right' | 'left' }) {
  const id = useId().replace(/:/g, '');
  const stops =
    from === 'right'
      ? [
          [0, 0],
          [0.35, 0.18],
          [0.72, 0.55],
          [0.86, 1],
          [0.95, 0.65],
          [1, 0.12],
        ]
      : [
          [0, 0.2],
          [0.04, 1],
          [0.2, 0.7],
          [0.5, 0.22],
          [1, 0.04],
        ];
  return (
    <svg className="ec-edge" viewBox={`0 0 400 ${h}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`e${id}`} x1="0" y1="0" x2="400" y2="0" gradientUnits="userSpaceOnUse">
          {stops.map(([o, a]) => (
            <stop key={o} offset={o} style={{ stopColor: 'var(--ec-light)', stopOpacity: a }} />
          ))}
        </linearGradient>
        <filter id={`b${id}`} x="-5%" y="-50%" width="110%" height="200%">
          <feGaussianBlur stdDeviation="2.6" />
        </filter>
      </defs>
      <path className="ec-edge__shadow" d={d} vectorEffect="non-scaling-stroke" transform="translate(0 2.2)" />
      <path className="ec-edge__bloom" d={d} stroke={`url(#e${id})`} filter={`url(#b${id})`} vectorEffect="non-scaling-stroke" />
      <path className="ec-edge__line" d={d} stroke={`url(#e${id})`} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Material surface for the panel area of a curved element. */
function PanelShape({ d, h }: { d: string; h: number }) {
  return (
    <svg className="ec-panel" viewBox={`0 0 400 ${h}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path d={d} />
    </svg>
  );
}

/** Brushed swooshes in the frame above the header edge, following the same direction. */
function Swooshes({ h, top }: { h: number; top: number }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg className="ec-swoosh" viewBox={`0 0 400 ${h}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`s${id}`} x1="0" y1="0" x2="400" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" style={{ stopColor: 'var(--ec-light)', stopOpacity: 0 }} />
          <stop offset="0.55" style={{ stopColor: 'var(--ec-bronze)', stopOpacity: 0.35 }} />
          <stop offset="0.9" style={{ stopColor: 'var(--ec-light)', stopOpacity: 0.5 }} />
          <stop offset="1" style={{ stopColor: 'var(--ec-light)', stopOpacity: 0 }} />
        </linearGradient>
        <linearGradient id={`f${id}`} x1="0" y1="0" x2="400" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" style={{ stopColor: '#fff', stopOpacity: 0.035 }} />
          <stop offset="0.6" style={{ stopColor: 'var(--ec-bronze)', stopOpacity: 0.1 }} />
          <stop offset="1" style={{ stopColor: 'var(--ec-light)', stopOpacity: 0.16 }} />
        </linearGradient>
      </defs>
      <path className="ec-swoosh__band" d={`M-10 ${top + 14} C 90 ${top - 6}, 200 ${top * 0.3}, 300 ${top * 0.08} C 340 0, 380 -4, 410 -8 L410 -20 L-10 -20 Z`} fill={`url(#f${id})`} />
      <path d={`M-10 ${top + 6} C 110 ${top - 10}, 220 ${top * 0.25}, 410 ${-6}`} stroke={`url(#s${id})`} vectorEffect="non-scaling-stroke" />
      <path d={`M40 ${top + 2} C 160 ${top - 14}, 270 ${top * 0.5}, 410 ${top * 0.2}`} stroke={`url(#s${id})`} vectorEffect="non-scaling-stroke" opacity="0.6" />
    </svg>
  );
}

/**
 * ECLIPSE header: a brushed titanium frame (logo row) and, below its light edge, the start of
 * the calm chat panel that carries title, subline and the filter.
 */
export function EclipseHeader({ top, children, className = '' }: { top: ReactNode; children?: ReactNode; className?: string }) {
  const [ref, h] = useHeight<HTMLElement>();
  const [rowRef, rowH] = useHeight<HTMLDivElement>();
  const edgeTop = Math.max(24, rowH - 4);
  const shape = headerEdge(h, edgeTop);
  return (
    <header ref={ref} className={`ec-head ${children ? 'ec-head--hero' : ''} ${className}`}>
      {h > 0 && (
        <>
          <Swooshes h={h} top={edgeTop} />
          <PanelShape d={shape.panel} h={h} />
          <EclipseLightEdge d={shape.edge} h={h} from="right" />
          <span className="ec-head__flare" aria-hidden="true" style={{ top: edgeTop - 9 }} />
        </>
      )}
      <div className="ec-head__row" ref={rowRef}>
        {top}
      </div>
      {children && <div className="ec-head__hero">{children}</div>}
    </header>
  );
}

/** Curved upper edge of the navigation bar (mirror of the header's light). */
export function EclipseNavEdge() {
  const dip = 40;
  const shape = navEdge(dip);
  return (
    <span className="ec-navedge" aria-hidden="true">
      <PanelShape d={shape.panel} h={dip} />
      <EclipseLightEdge d={shape.edge} h={dip} from="left" />
    </span>
  );
}

/** ECLIPSE wordmark: wide-tracked ONYVIQ with the ECLIPSE edition line beneath. */
export function EclipseWordmark() {
  return (
    <span className="ec-word">
      <span className="sr-only">ONYVIQ Eclipse</span>
      <span className="ec-word__main" aria-hidden="true">
        ONYVIQ
      </span>
      <span className="ec-word__sub" aria-hidden="true">
        ECLIPSE
      </span>
    </span>
  );
}

/** Segmented quick filter with a sliding champagne-metal plate. */
export function EclipseSegmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (v: T) => void;
}) {
  const idx = options.findIndex((o) => o.value === value);
  return (
    <div className="ec-seg" role="radiogroup" aria-label={label} style={{ ['--n' as string]: options.length, ['--i' as string]: Math.max(0, idx) }}>
      {idx >= 0 && <span className="ec-seg__plate" aria-hidden="true" />}
      {options.map((o, i) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={i === idx}
          className={`ec-seg__item ${i === idx ? 'is-on' : ''} ${i === idx - 1 ? 'is-before' : ''}`}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/*
 * ECLIPSE signature send button.
 * A blade of brushed champagne-copper titanium. Its left edge leans out of the composer and
 * ends in a fine foot along the lower border; a copper light runs along that edge into the
 * field. Drawn in a 128 × 50 px space: the button's own hit box is only the blade (right
 * 84 px); the foot and the light are decoration that let touches through to the text field.
 */
export const SEND_PATH = 'M0 49.3 C 28 49.1, 44 47.8, 53 42.6 C 59.5 38.8, 62 28.5, 64.5 17.5 C 67 6.8, 73 1.2, 84 1.2 H103 A23.8 23.8 0 0 1 103 48.8 Z';
const GLOW_PATH = 'M-40 49.5 C 18 49.4, 44 47.9, 53 42.6 C 59.5 38.8, 62 28.5, 64.5 17.5 C 67 6.8, 73 1.2, 84 1.2';
const RIM_PATH = 'M54 42 C 59.8 38.3, 62 28.5, 64.5 17.5 C 67 6.8, 73 1.2, 84 1.2 H103 A23.8 23.8 0 0 1 125.4 17';
/** Folded paper plane, engraved dark into the metal. */
const PLANE = (
  <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" focusable="false">
    <path d="M1.8 11.2 22.6 2.4 15.4 21.8 11.6 13.9Z" fill="currentColor" />
    <path d="M11.6 13.9 22.6 2.4 12.9 19.6Z" fill="currentColor" opacity="0.72" />
    <path d="M11.6 13.9 22.6 2.4" stroke="#fff3df" strokeOpacity="0.45" strokeWidth="0.7" fill="none" />
  </svg>
);

export function EclipseSendButton({
  label,
  disabled,
  ready,
  sending,
  onClick,
  icon,
}: {
  label: string;
  disabled: boolean;
  ready: boolean;
  sending: boolean;
  onClick: () => void;
  icon?: ReactNode;
}) {
  const id = useId().replace(/:/g, '');
  return (
    <button type="button" className={`ec-send ${ready ? 'is-ready' : ''} ${sending ? 'is-sending' : ''}`} aria-label={label} disabled={disabled} onClick={onClick}>
      <svg className="ec-send__art" viewBox="0 0 128 50" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id={`t${id}`} x1="56" y1="0" x2="126" y2="50" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#f3dcc0" />
            <stop offset="0.25" stopColor="#fbecd8" />
            <stop offset="0.48" stopColor="#dfb995" />
            <stop offset="0.7" stopColor="#c89d78" />
            <stop offset="0.88" stopColor="#e9cdb0" />
            <stop offset="1" stopColor="#b48764" />
          </linearGradient>
          <linearGradient id={`h${id}`} x1="0" y1="0" x2="0" y2="50" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#fff" stopOpacity="0.5" />
            <stop offset="0.28" stopColor="#fff" stopOpacity="0.06" />
            <stop offset="0.65" stopColor="#000" stopOpacity="0" />
            <stop offset="1" stopColor="#3a2010" stopOpacity="0.4" />
          </linearGradient>
          <pattern id={`p${id}`} width="2" height="1.8" patternUnits="userSpaceOnUse" patternTransform="rotate(-34)">
            <rect width="2" height="0.45" fill="#fff" opacity="0.16" />
            <rect y="0.95" width="2" height="0.35" fill="#5a3a1e" opacity="0.1" />
          </pattern>
          <linearGradient id={`g${id}`} x1="-40" y1="0" x2="84" y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#e98d4f" stopOpacity="0" />
            <stop offset="0.45" stopColor="#f09a5c" stopOpacity="0.55" />
            <stop offset="0.72" stopColor="#ffc28a" stopOpacity="1" />
            <stop offset="0.92" stopColor="#ffe2bf" stopOpacity="0.6" />
            <stop offset="1" stopColor="#fff1dc" stopOpacity="0.15" />
          </linearGradient>
          <linearGradient id={`w${id}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset="0.5" stopColor="#fff" stopOpacity="0.8" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <filter id={`b${id}`} x="-20%" y="-60%" width="140%" height="220%">
            <feGaussianBlur stdDeviation="2.4" />
          </filter>
          <clipPath id={`c${id}`}>
            <path d={SEND_PATH} />
          </clipPath>
        </defs>
        <path className="ec-send__bloom" d={GLOW_PATH} stroke={`url(#g${id})`} filter={`url(#b${id})`} />
        <path className="ec-send__glow" d={GLOW_PATH} stroke={`url(#g${id})`} />
        <path className="ec-send__shadow" d={SEND_PATH} transform="translate(-2 1.5)" />
        <g clipPath={`url(#c${id})`}>
          <path className="ec-send__body" d={SEND_PATH} fill={`url(#t${id})`} />
          <rect className="ec-send__brush" width="128" height="50" fill={`url(#p${id})`} />
          <path d={SEND_PATH} fill={`url(#h${id})`} />
          <rect className="ec-send__sweep" x="0" y="-10" width="30" height="70" fill={`url(#w${id})`} />
        </g>
        <path className="ec-send__rim" d={RIM_PATH} fill="none" />
      </svg>
      <span className="ec-send__icon">{icon ?? PLANE}</span>
    </button>
  );
}
