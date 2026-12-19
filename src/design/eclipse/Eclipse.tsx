import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { fxLevel, reducedMotion } from './fx';

/*
 * ECLIPSE geometry & lighting system (v0.4 "Ultra").
 *
 * Reconstructed from the reference: the obsidian panel rises out of the brushed titanium
 * frame with a rounded upper-left shoulder, runs almost flat under the brand, then falls
 * away to the right. Exactly where it starts to fall, a second titanium layer sweeps up to
 * the upper-right corner – the crossing is the light source of the whole screen (the
 * "eclipse point"). The navigation mirrors this on the diagonal: its light sits lower left.
 *
 * Every curve lives in a space 400 units wide and as tall as the element in real pixels,
 * so curves stretch horizontally only and strokes keep hairline widths
 * (non-scaling-stroke). Each optical layer is its own element with its own class, so it
 * can be tuned per effect level (data-fx = calm | vivid; materials stay identical, only motion differs):
 *
 *   ec-l-band     back material – darker titanium between sweep and panel edge
 *   ec-l-brush    fine brushing that follows the curve inside the band
 *   ec-l-contact  contact shadow the frame casts onto the panel
 *   ec-l-metal    precise metal edge (the bevel thickness)
 *   ec-l-bloom    diffuse light scattered from the edge
 *   ec-l-line     thin light line
 *   ec-l-sweep    the crossing sweep line
 *   ec-l-glint    concentrated specular highlight(s) at the light source
 *   ec-l-wave     "Eclipse Sweep": a one-off light wave that travels along the edge
 */

/** Light distribution along x (0..1): peak at `at`, falling off over `spread`, never below `floor`. */
export function lightStops(at: number, spread: number, floor = 0.08, samples = 13): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < samples; i++) {
    const x = i / (samples - 1);
    const d = (x - at) / spread;
    out.push([x, Math.max(floor, Math.exp(-d * d))]);
  }
  return out;
}

/**
 * Header panel edge. `t` is the y of the flat top, `drop` how far it falls to the right
 * (104 px in the hero, less in compact headers).
 */
export function headerGeometry(h: number, t: number, drop = 104) {
  const k = drop / 104;
  const y = (v: number) => +(t + v * k).toFixed(1);
  const edge =
    `M0 ${y(34)} C 3 ${y(14)}, 16 ${y(6)}, 44 ${y(3)} ` +
    `C 110 ${t - 2}, 170 ${t - 2}, 214 ${y(5)} ` +
    `C 262 ${y(13)}, 306 ${y(28)}, 348 ${y(48)} ` +
    `C 376 ${y(62)}, 394 ${y(80)}, 400 ${y(104)}`;
  const panel = `${edge} L400 ${h + 1} L0 ${h + 1} Z`;
  // The crossing: from the eclipse point, a titanium layer sweeps up to the upper right.
  const sweep = `M226 ${y(7.5)} C 282 ${y(12)}, 336 ${t - 2}, 402 ${t - 24}`;
  const band = `${sweep} L402 ${y(110)} L400 ${y(104)} C 394 ${y(80)}, 376 ${y(62)}, 348 ${y(48)} C 306 ${y(28)}, 262 ${y(13)}, 226 ${y(7.5)} Z`;
  // Upper-left frame swoosh behind the brand.
  const corner = `M-2 ${y(22)} C 6 ${t - 10}, 26 ${t - 34}, 66 -4`;
  return { edge, panel, sweep, band, corner, eclipse: { x: 236, y: y(9) } };
}

/** Navigation edge: rises out of the lower-left corner, runs flat, turns up into the panel's right side. */
export function navGeometry(dip: number) {
  const edge = `M0 ${dip} C 10 ${dip * 0.55}, 40 ${dip * 0.24}, 100 ${dip * 0.15} C 200 ${dip * 0.07}, 330 ${dip * 0.07}, 372 ${dip * 0.05} C 388 ${dip * 0.04}, 397 ${dip * -0.05}, 400 ${dip * -0.3}`;
  const panel = `M0 -2 L400 -2 L400 ${dip * -0.3} C 397 ${dip * -0.05}, 388 ${dip * 0.04}, 372 ${dip * 0.05} C 330 ${dip * 0.07}, 200 ${dip * 0.07}, 100 ${dip * 0.15} C 40 ${dip * 0.24}, 10 ${dip * 0.55}, 0 ${dip} Z`;
  const echo = `M-2 ${dip * 1.9} C 12 ${dip * 1.2}, 40 ${dip * 0.72}, 120 ${dip * 0.5}`;
  return { edge, panel, echo };
}

export function useHeight<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ h: 0, w: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      const next = { h: Math.round(r.height), w: Math.round(r.width) };
      setSize((cur) => (cur.h === next.h && cur.w === next.w ? cur : next));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size.h, size.w] as const;
}

/**
 * Angle (degrees, screen space) of the header edge's tangent at the eclipse point. The edge
 * lives in a 400-unit wide space that is stretched horizontally only, so the on-screen slope
 * depends on the real width. Samples the cubic segment that carries the eclipse point.
 */
export function eclipseTangent(width: number, drop: number): number {
  const k = drop / 104;
  // segment: (214, 5) → (262, 13) → (306, 28) → (348, 48) in (x units, y in drop units)
  const P = [
    [214, 5],
    [262, 13],
    [306, 28],
    [348, 48],
  ] as const;
  const at = (t: number, i: 0 | 1) => {
    const u = 1 - t;
    return u * u * u * P[0][i] + 3 * u * u * t * P[1][i] + 3 * u * t * t * P[2][i] + t * t * t * P[3][i];
  };
  // find t where x ≈ 236 (eclipse point), then take the derivative there
  let t = 0;
  for (let i = 0; i < 40 && at(t, 0) < 236; i++) t += 0.005;
  const d = (i: 0 | 1) => (at(Math.min(1, t + 0.01), i) - at(Math.max(0, t - 0.01), i)) / 0.02;
  const dx = d(0) * (width / 400);
  const dy = d(1) * k;
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}

/** Lebendig: one short glitter at the header, only the first time a session opens the chat. */
let dustShown = false;
function useFirstOpenDust(): boolean {
  const [on] = useState(() => {
    if (dustShown || typeof document === 'undefined') return false;
    const root = document.documentElement;
    const reduced = root.dataset.motion === 'reduced' || (root.dataset.motion !== 'full' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (root.dataset.fx !== 'vivid' || reduced) return false;
    dustShown = true;
    return true;
  });
  return on;
}

function Grad({ id, stops, color = 'var(--ec-light)' }: { id: string; stops: [number, number][]; color?: string }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2="400" y2="0" gradientUnits="userSpaceOnUse">
      {stops.map(([o, a]) => (
        <stop key={o} offset={o} style={{ stopColor: color, stopOpacity: a }} />
      ))}
    </linearGradient>
  );
}

/**
 * EclipseLightEdge – the lighting engine for one curved boundary. Draws contact shadow,
 * metal edge, bloom, light line and (optionally) a travelling light wave, all driven by
 * one light distribution so every layer agrees on where the light comes from.
 */
export function EclipseLightEdge({
  d,
  h,
  at,
  spread = 0.22,
  floor = 0.08,
  clip,
  wave = false,
  className = '',
}: {
  d: string;
  h: number;
  at: number;
  spread?: number;
  floor?: number;
  /** Path of the surface the contact shadow falls on. */
  clip?: string;
  wave?: boolean;
  className?: string;
}) {
  const id = useId().replace(/:/g, '');
  return (
    <svg className={`ec-edge ${className}`} viewBox={`0 0 400 ${h}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs>
        <Grad id={`l${id}`} stops={lightStops(at, spread, floor)} />
        <Grad id={`g${id}`} stops={lightStops(at, spread * 0.7, 0)} color="var(--ec-glow)" />
        <filter id={`b${id}`} x="-5%" y="-80%" width="110%" height="260%">
          <feGaussianBlur stdDeviation="3.2" />
        </filter>
        <filter id={`s${id}`} x="-5%" y="-80%" width="110%" height="260%">
          <feGaussianBlur stdDeviation="2.2" />
        </filter>
        {clip && (
          <clipPath id={`c${id}`}>
            <path d={clip} />
          </clipPath>
        )}
      </defs>
      <path className="ec-l-contact" d={d} transform="translate(0 3)" filter={`url(#s${id})`} clipPath={clip ? `url(#c${id})` : undefined} />
      <path className="ec-l-metal" d={d} vectorEffect="non-scaling-stroke" />
      <path className="ec-l-bloom" d={d} stroke={`url(#g${id})`} filter={`url(#b${id})`} vectorEffect="non-scaling-stroke" />
      <path className="ec-l-line" d={d} stroke={`url(#l${id})`} vectorEffect="non-scaling-stroke" />
      {wave && <path className="ec-l-wave" d={d} pathLength={100} vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}

/** A surface (fill only) of a curved element. */
function PanelShape({ d, h, className = 'ec-panel' }: { d: string; h: number; className?: string }) {
  return (
    <svg className={className} viewBox={`0 0 400 ${h}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path d={d} />
    </svg>
  );
}

/**
 * Material layer: brushed titanium texture whose grain runs at the given angle.
 * Rendered as a rotated, clipped plane so the brushing never shows tile seams.
 */
export function EclipseMaterial({ kind = 'titanium', angle = -16 }: { kind?: 'titanium' | 'graphite' | 'obsidian'; angle?: number }) {
  return (
    <span className={`ec-mat ec-mat--${kind}`} aria-hidden="true">
      <i style={{ transform: `rotate(${angle}deg)` }} />
    </span>
  );
}

/** Back band, curve-following brushing and the crossing sweep of the header. */
function HeaderBack({ g, h }: { g: ReturnType<typeof headerGeometry>; h: number }) {
  const id = useId().replace(/:/g, '');
  const brushes = Array.from({ length: 9 }, (_, i) => i);
  return (
    <svg className="ec-back" viewBox={`0 0 400 ${h}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`bf${id}`} x1="226" y1="0" x2="400" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" style={{ stopColor: 'var(--ec-bronze)', stopOpacity: 0.34 }} />
          <stop offset="0.35" style={{ stopColor: 'var(--ec-frame-hi)', stopOpacity: 0.9 }} />
          <stop offset="1" style={{ stopColor: 'var(--ec-frame)', stopOpacity: 1 }} />
        </linearGradient>
        <Grad id={`sw${id}`} stops={[[0, 0.95], [0.6, 0.95], [0.75, 0.5], [0.9, 0.3], [1, 0.55]]} />
        <Grad id={`cs${id}`} stops={[[0, 0.5], [0.1, 0.35], [0.2, 0]]} />
        <clipPath id={`bc${id}`}>
          <path d={g.band} />
        </clipPath>
      </defs>
      <path className="ec-l-band" d={g.band} fill={`url(#bf${id})`} />
      <g className="ec-l-brush" clipPath={`url(#bc${id})`}>
        {brushes.map((i) => (
          <path key={i} d={g.sweep} transform={`translate(${-i * 3} ${i * 5.5 + 3})`} vectorEffect="non-scaling-stroke" style={{ opacity: 0.05 + (i % 3) * 0.035 }} />
        ))}
      </g>
      <path className="ec-l-corner" d={g.corner} stroke={`url(#cs${id})`} vectorEffect="non-scaling-stroke" />
      <path className="ec-l-sweep" d={g.sweep} stroke={`url(#sw${id})`} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/**
 * ECLIPSE header: brushed titanium frame (brand row) and, below its light edge, the calm
 * obsidian panel that carries title, subline and the filter.
 */
export function EclipseHeader({ top, children, className = '' }: { top: ReactNode; children?: ReactNode; className?: string }) {
  const [ref, h, w] = useHeight<HTMLElement>();
  const [rowRef, rowH] = useHeight<HTMLDivElement>();
  const hero = !!children;
  const t = hero ? Math.max(30, rowH - 4) : Math.max(24, rowH - 6);
  // the hero edge falls 104 px; a compact hero (small phones) keeps ≥42 px under the edge for its content
  const drop = hero ? Math.max(56, Math.min(104, h - t - 42)) : Math.max(18, h - t - 2);
  const g = headerGeometry(h, t, drop);
  const at = g.eclipse.x / 400;
  const angle = w ? eclipseTangent(w, drop) : 8;
  const dust = useFirstOpenDust() && hero;
  const [dustOn, setDustOn] = useState(dust);
  return (
    <header ref={ref} className={`ec-head ${hero ? 'ec-head--hero' : ''} ${className}`}>
      <EclipseMaterial kind="titanium" angle={-14} />
      {h > 0 && (
        <>
          <HeaderBack g={g} h={h} />
          <PanelShape d={g.panel} h={h} />
          <EclipseLightEdge d={g.edge} h={h} at={at} spread={0.2} floor={0.12} clip={g.panel} wave={hero} />
          <span className="ec-l-glint ec-l-glint--core" aria-hidden="true" style={{ left: `${at * 100}%`, top: g.eclipse.y }} />
          {/* horizon light at the eclipse point, along the edge's tangent (replaces the hot core) */}
          <span
            aria-hidden="true"
            className={`ov-light ov-horizon ${hero ? 'ov-horizon--drift' : ''}`}
            style={{ left: `${at * 100}%`, top: g.eclipse.y, width: hero ? 'clamp(112px, 42%, 210px)' : 'clamp(96px, 34%, 170px)', ['--ov-angle' as string]: `${angle.toFixed(1)}deg` }}
          />
          {dustOn && (
            <span
              aria-hidden="true"
              className="ov-light ov-dust is-lit"
              style={{ left: `${at * 100}%`, top: g.eclipse.y - 4, ['--ov-angle' as string]: `${angle.toFixed(1)}deg` }}
              onAnimationEnd={() => setDustOn(false)}
            />
          )}
        </>
      )}
      <div className="ec-head__row" ref={rowRef}>
        {top}
      </div>
      {children && <div className="ec-head__hero">{children}</div>}
    </header>
  );
}

/** Decorative ECLIPSE arc for full-screen surfaces (welcome): frame, panel edge and eclipse point. */
export function EclipseArc({ className = '' }: { className?: string }) {
  const [ref, h] = useHeight<HTMLDivElement>();
  const t = Math.round(h * 0.555);
  const g = headerGeometry(h, t, Math.round(h * 0.16));
  return (
    <div ref={ref} className={`ec-arc ${className}`} aria-hidden="true">
      <EclipseMaterial kind="titanium" angle={-14} />
      {h > 0 && (
        <>
          <HeaderBack g={g} h={h} />
          <PanelShape d={g.panel} h={h} className="ec-panel ec-panel--fade" />
          <EclipseLightEdge d={g.edge} h={h} at={g.eclipse.x / 400} spread={0.2} floor={0.1} wave />
          <span className="ec-l-glint" style={{ left: `${(g.eclipse.x / 400) * 100}%`, top: g.eclipse.y }} />
        </>
      )}
    </div>
  );
}

/** Curved upper edge of the navigation bar (diagonal mirror of the header's light). */
export function EclipseNavEdge() {
  const dip = 40;
  const g = navGeometry(dip);
  const id = useId().replace(/:/g, '');
  return (
    <span className="ec-navedge" aria-hidden="true">
      <PanelShape d={g.panel} h={dip} />
      <EclipseLightEdge d={g.edge} h={dip} at={0.08} spread={0.16} floor={0.1} />
      <svg className="ec-navedge__echo" viewBox={`0 0 400 ${dip}`} preserveAspectRatio="none" focusable="false">
        <defs>
          <Grad id={`ne${id}`} stops={[[0, 0.55], [0.15, 0.4], [0.3, 0]]} />
        </defs>
        <path d={g.echo} stroke={`url(#ne${id})`} vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="ec-l-glint ec-l-glint--nav" />
    </span>
  );
}

/** Public wordmark: wide-tracked ONYVIQ. ECLIPSE is the internal design language only. */
export function EclipseWordmark() {
  return (
    <span className="ec-word">
      <span className="ec-word__main">ONYVIQ</span>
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
      {idx >= 0 && <span className="ec-seg__plate fx-glint fx-sparkle" aria-hidden="true" />}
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
  sentCount = 0,
  onClick,
  icon,
}: {
  label: string;
  disabled: boolean;
  ready: boolean;
  sending: boolean;
  /** Increments after every accepted send: restarts the one-shot edge flash (Lebendig only). */
  sentCount?: number;
  onClick: () => void;
  icon?: ReactNode;
}) {
  const id = useId().replace(/:/g, '');
  const [flash, setFlash] = useState(0);
  useEffect(() => {
    if (!sentCount) return;
    // Only where the flash actually animates: nothing ever waits for an animationend that cannot come.
    if (fxLevel() !== 'vivid' || reducedMotion()) return;
    setFlash(sentCount);
  }, [sentCount]);
  return (
    <button type="button" className={`ec-send ${ready ? 'is-ready' : ''} ${sending ? 'is-sending' : ''}`} aria-label={label} disabled={disabled} onClick={onClick}>
      {/* static light edge on the blade's upper metal rim, plus the one-shot flash after a send */}
      <span className="ov-light ov-edge ec-send__edge" aria-hidden="true" />
      {flash > 0 && <span key={flash} className="ov-light ov-edge ov-flash is-lit ec-send__edge" aria-hidden="true" onAnimationEnd={() => setFlash(0)} />}
      <svg className="ec-send__art" viewBox="0 0 128 50" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id={`t${id}`} x1="56" y1="0" x2="126" y2="50" gradientUnits="userSpaceOnUse">
            <stop offset="0" style={{ stopColor: 'var(--send-t0)' }} />
            <stop offset="0.22" style={{ stopColor: 'var(--send-t1)' }} />
            <stop offset="0.46" style={{ stopColor: 'var(--send-t2)' }} />
            <stop offset="0.68" style={{ stopColor: 'var(--send-t3)' }} />
            <stop offset="0.86" style={{ stopColor: 'var(--send-t4)' }} />
            <stop offset="1" style={{ stopColor: 'var(--send-t5)' }} />
          </linearGradient>
          <linearGradient id={`h${id}`} x1="0" y1="0" x2="0" y2="50" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#fff" stopOpacity="0.5" />
            <stop offset="0.28" stopColor="#fff" stopOpacity="0.06" />
            <stop offset="0.65" stopColor="#000" stopOpacity="0" />
            <stop offset="1" style={{ stopColor: 'var(--send-shade)', stopOpacity: 0.4 }} />
          </linearGradient>
          <pattern id={`p${id}`} width="3" height="1.1" patternUnits="userSpaceOnUse" patternTransform="rotate(-36)">
            <rect width="3" height="0.3" fill="#fff" opacity="0.2" />
            <rect y="0.55" width="3" height="0.22" style={{ fill: 'var(--send-shade)' }} opacity="0.13" />
          </pattern>
          <radialGradient id={`s${id}`}>
            <stop offset="0" stopColor="#fff" />
            <stop offset="0.3" stopColor="#fffaf0" stopOpacity="0.75" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`g${id}`} x1="-40" y1="0" x2="84" y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0" style={{ stopColor: 'var(--send-g0)', stopOpacity: 0 }} />
            <stop offset="0.45" style={{ stopColor: 'var(--send-g1)', stopOpacity: 0.55 }} />
            <stop offset="0.72" style={{ stopColor: 'var(--send-g2)', stopOpacity: 1 }} />
            <stop offset="0.92" style={{ stopColor: 'var(--send-g3)', stopOpacity: 0.6 }} />
            <stop offset="1" style={{ stopColor: 'var(--send-g4)', stopOpacity: 0.15 }} />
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
          {/* inner bevel: the metal's thickness reads as a darker band inside the outline */}
          <path className="ec-send__bevel" d={SEND_PATH} fill="none" />
          <rect className="ec-send__sweep" x="0" y="-10" width="30" height="70" fill={`url(#w${id})`} />
        </g>
        {/* refraction: a warm copper line just inside the bright rim */}
        <path className="ec-send__refract" d={RIM_PATH} fill="none" transform="translate(0.7 1.1)" />
        <path className="ec-send__rim" d={RIM_PATH} fill="none" />
        {/* specular glints on the crest and the nose */}
        <g className="ec-send__spec">
          <ellipse cx="76" cy="3.2" rx="7" ry="1.3" fill={`url(#s${id})`} />
          <ellipse cx="112" cy="4.6" rx="5" ry="1.6" fill={`url(#s${id})`} transform="rotate(18 112 4.6)" />
          <ellipse cx="60.5" cy="31" rx="0.9" ry="4.5" fill={`url(#s${id})`} transform="rotate(14 60.5 31)" opacity="0.7" />
        </g>
      </svg>
      <span className="ec-send__icon">{icon ?? PLANE}</span>
    </button>
  );
}
