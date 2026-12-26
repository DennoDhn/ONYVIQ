import type { ReactElement, SVGProps } from 'react';

/**
 * ONYVIQ icons, drawn for this app. One language, taken from the split diamond of the brand:
 *   · 24 × 24 grid, one line of 1.6, cut corners instead of round ones,
 *   · a circle never closes: it opens at the upper right, where the light comes from,
 *   · areas of ONYVIQ carry one small diamond of light. Tools (arrow, cross, pencil) do not.
 * docs/DESIGN_0.10.0.md shows the rules, tests/unit/icons.test.ts checks them.
 */
export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'ref'> {
  size?: number;
}
export type Icon = (p: IconProps) => ReactElement;

/** Open circle: a gap of 40° towards the light. */
export const ring = (x: number, y: number, r: number, from = -20, to = -60) => {
  const at = (deg: number) => [x + r * Math.cos((deg * Math.PI) / 180), y + r * Math.sin((deg * Math.PI) / 180)].map((v) => +v.toFixed(2)).join(' ');
  return `M${at(from)}A${r} ${r} 0 1 1 ${at(to)}`;
};
export const circle = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
/** Small diamond, the only filled shape. */
export const gem = (x: number, y: number, r = 1.5) => `M${x} ${y - r}l${r} ${r}-${r} ${r}-${r}-${r}Z`;

/** `line` is drawn, `fill` takes the colour of the text, `light` the accent of the theme. */
export const icon = (line: string, more: { fill?: string; light?: string } = {}): Icon =>
  function OnyviqIcon({ size = 20, strokeWidth, className, ...rest }: IconProps) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={`oi ${className ?? ''}`} aria-hidden={rest['aria-label'] ? undefined : true} focusable="false" {...rest}>
        {line && <path d={line} stroke="currentColor" strokeWidth={strokeWidth ?? 1.6} strokeLinecap="square" strokeLinejoin="bevel" />}
        {more.fill && <path d={more.fill} fill="currentColor" />}
        {more.light && <path d={more.light} className="oi__light" />}
      </svg>
    );
  };
