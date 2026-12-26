import { forwardRef, memo, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { portraitFor } from '#portraits';
import type { PresenceState, PublicProfile, Rank, TitleId } from '../../domain/types';
import { RANK_META, TITLE_META } from '../../domain/reputation';

/* ----------------------------------------------------------------- Button */

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'quiet';
interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: 'sm' | 'md' | 'lg';
  icon?: ReactNode;
  block?: boolean;
  busy?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon, block, busy, className = '', children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      className={`btn btn--${variant} btn--${size} ${block ? 'btn--block' : ''} ${className}`}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
    >
      {icon && <span className="btn__icon" aria-hidden="true">{icon}</span>}
      {children && <span className="btn__label">{children}</span>}
    </button>
  );
});

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  icon: ReactNode;
  active?: boolean;
  badge?: number;
  size?: 'sm' | 'md';
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, icon, active, badge, size = 'md', className = '', ...rest },
  ref,
) {
  return (
    <button ref={ref} className={`iconbtn iconbtn--${size} ${active ? 'is-active' : ''} ${className}`} aria-label={label} title={label} {...rest}>
      <span aria-hidden="true" className="iconbtn__glyph">{icon}</span>
      {badge ? (
        <span className="iconbtn__badge num" aria-hidden="true">
          {badge > 9 ? '9+' : badge}
        </span>
      ) : null}
    </button>
  );
});

/* ----------------------------------------------------------------- Avatar */

export function initials(nick: string): string {
  const clean = nick.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const parts = clean.split(/\s+/);
  if (parts.length > 1) return (parts[0]![0]! + parts[1]![0]!).toUpperCase();
  return [...clean].slice(0, 2).join('').toUpperCase() || '·';
}

type AvatarProfile = Pick<PublicProfile, 'nick' | 'hue'> & Partial<Pick<PublicProfile, 'cosmetics' | 'rank' | 'portrait' | 'look'>>;

/**
 * Facet avatar: an octagonal cut stone. The frame is the rank's material (cosmetic only);
 * `plain` removes it when the viewer reduces other people's cosmetics.
 * `live` lets a Legacy frame turn slowly – used only in large, focused contexts (profile), never in the chat flow.
 */
export const Avatar = memo(function Avatar({
  profile,
  size = 36,
  presence,
  plain,
  live,
}: {
  profile: AvatarProfile | undefined;
  size?: number;
  presence?: PresenceState;
  plain?: boolean;
  live?: boolean;
}) {
  const nick = profile?.nick ?? '?';
  const hue = profile?.hue ?? 40;
  const rank = plain ? undefined : profile?.rank;
  const frame = plain ? 'none' : rank ? `rank-${rank}` : (profile?.cosmetics?.frame ?? 'none');
  const own = plain ? undefined : profile?.look?.frame;
  const ring = size >= 56 ? 3 : size >= 36 ? 2 : 1.5;
  // Portrait (fictional demo persona only): replaces the inner face, never the ring or dot.
  // A failed file falls back to the monogram; the failure is remembered per portrait id.
  const [failed, setFailed] = useState<string | null>(null);
  const portraitId = profile?.portrait;
  const pic = portraitId && failed !== portraitId ? portraitFor(portraitId, size) : undefined;
  const face = size - ring * 2;
  return (
    <span
      className={`avatar avatar--${frame} ${own ? `avatar--look avatar--${own}` : ''} ${live ? 'avatar--live' : ''} ${pic ? 'avatar--portrait' : ''}`}
      data-tone={Math.floor(hue / 45) % 8}
      style={{ width: size, height: size, ['--hue' as string]: hue, ['--ring' as string]: `${ring}px`, fontSize: Math.round(size * 0.34) }}
      aria-hidden="true"
    >
      <span className="avatar__frame">
        <span className="avatar__face">
          {pic ? (
            <img
              className="ov-portrait"
              src={pic.src}
              srcSet={pic.srcSet}
              sizes={`${face}px`}
              width={face}
              height={face}
              alt=""
              decoding="async"
              loading="lazy"
              draggable={false}
              onError={() => setFailed(portraitId!)}
            />
          ) : (
            <span className="avatar__mono">{initials(nick)}</span>
          )}
        </span>
      </span>
      {rank === 'legacy' && size >= 28 && <span className="avatar__spark" />}
      {presence && presence !== 'invisible' && <span key={presence} className={`presence-dot presence-dot--${presence}`} />}
    </span>
  );
});

/* ------------------------------------------------------- identity markers */

export const PRESENCE_LABEL: Record<PresenceState, string> = {
  online: 'Online',
  away: 'Abwesend',
  dnd: 'Nicht stören',
  open: 'Offen für Gespräche',
  invisible: 'Unsichtbar',
  offline: 'Offline',
};

export function PresenceLabel({ state }: { state: PresenceState }) {
  return (
    <span className="presence-label">
      <span key={state} className={`presence-dot presence-dot--${state} presence-dot--inline`} aria-hidden="true" />
      {PRESENCE_LABEL[state]}
    </span>
  );
}

/** Rank sigils: one facet vocabulary, growing in complexity from Member to Legacy. */
/* Rank insignia (ECLIPSE): small jewellery, readable at 14 px. Each has a lit facet
   (white, low opacity) on the side of the light. */
/*
 * ECLIPSE rank insignia. One family – every sigil is cut from the split-diamond geometry of
 * the brand – but each rank has its own material:
 *   member     satin graphite outline          regular    brushed steel, split facets
 *   insider    sapphire, brilliant-cut          ambassador emerald seal, engraved diamond
 *   elite      champagne crest with two wings  legacy     eclipse foil: diamond inside a ring
 * Drawn on a 16-unit grid with real gradients, a lit facet and a dark edge.
 */
type Stops = [number, string][];
const lin = (id: string, x1: number, y1: number, x2: number, y2: number, stops: Stops) =>
  `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" gradientUnits="userSpaceOnUse">${stops
    .map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`)
    .join('')}</linearGradient>`;
/** The split diamond at sigil scale (two chevrons with needles). */
const SPLIT_L = 'M9.6 1.4 3.4 8 7.2 12.2 8 10.9 5.6 8 9.6 3.4Z';
const SPLIT_R = 'M6.4 14.6 12.6 8 8.8 3.8 8 5.1 10.4 8 6.4 12.6Z';

/*
 * Sigils with material are drawn as static SVG images: one decoded bitmap per rank is shared by
 * every message row, instead of a live gradient tree that is repainted with each new message.
 */
const SIGIL_SVG: Record<Exclude<Rank, 'member'>, string> = {
  regular: `<defs>${lin('a', 3, 2, 13, 14, [[0, '#f4f5f6'], [0.5, '#a9adb3'], [1, '#62666d']])}</defs>
<path d="M8 1.6 14.4 8 8 14.4 1.6 8Z" fill="url(#a)"/><path d="M8 1.6 14.4 8H1.6Z" fill="#fff" opacity=".28"/>
<path d="M8 5 11 8 8 11 5 8Z" fill="#1c1d20" opacity=".85"/><path d="M8 1.6 14.4 8 8 14.4 1.6 8Z" fill="none" stroke="#000" stroke-opacity=".35" stroke-width=".5"/>`,
  // brilliant cut: crown and pavilion
  insider: `<defs>${lin('a', 3, 2, 12, 15, [[0, '#e4f0ff'], [0.35, '#86b2f2'], [0.7, '#3566b8'], [1, '#1b3669']])}</defs>
<path d="M1.4 6 4.4 2.2h7.2L14.6 6 8 14.6Z" fill="url(#a)"/>
<path d="M1.4 6h13.2M4.4 2.2 6 6 8 14.6M11.6 2.2 10 6 8 14.6M6 6 8 2.2 10 6" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width=".45"/>
<path d="M10 6h4.6L8 14.6Z" fill="#fff" opacity=".2"/><path d="M4.6 3.2 6.6 3.2 5.6 5Z" fill="#fff" opacity=".9"/>
<path d="M1.4 6 4.4 2.2h7.2L14.6 6 8 14.6Z" fill="none" stroke="#0c1c3a" stroke-opacity=".55" stroke-width=".5"/>`,
  ambassador: `<defs>${lin('a', 3, 1, 13, 15, [[0, '#d8f7e6'], [0.4, '#5fc795'], [0.75, '#1f7f55'], [1, '#0f4430']])}</defs>
<path d="M8 .8 14.2 4.4V11.6L8 15.2 1.8 11.6V4.4Z" fill="url(#a)"/><path d="M8 .8 14.2 4.4V11.6L8 8Z" fill="#fff" opacity=".18"/>
<path d="M8 4.2 11.2 8 8 11.8 4.8 8Z" fill="none" stroke="#eafff4" stroke-width="1.1" opacity=".9"/>
<path d="M8 .8 14.2 4.4V11.6L8 15.2 1.8 11.6V4.4Z" fill="none" stroke="#062519" stroke-opacity=".6" stroke-width=".5"/>`,
  // champagne crest: the split diamond with two wings
  elite: `<defs>${lin('a', 4, 1, 12, 15, [[0, '#fff6e2'], [0.35, '#f2c978'], [0.7, '#c58a32'], [1, '#7c4f16']])}</defs>
<path d="M.6 5.6 4.4 8 .6 10.4 2 8Z M15.4 5.6 11.6 8 15.4 10.4 14 8Z" fill="url(#a)" opacity=".9"/>
<path d="${SPLIT_L}" fill="url(#a)"/><path d="${SPLIT_R}" fill="url(#a)"/>
<path d="M9.6 1.4 3.4 8" stroke="#fff" stroke-opacity=".85" stroke-width=".55" fill="none"/>
<path d="${SPLIT_L} ${SPLIT_R}" fill="none" stroke="#3d2507" stroke-opacity=".5" stroke-width=".45"/>`,
  // eclipse foil: the diamond inside a ring
  legacy: `<defs>${lin('a', 1, 1, 15, 15, [[0, '#fff1d6'], [0.25, '#f3b59a'], [0.5, '#c79bf0'], [0.75, '#7fd3d6'], [1, '#f2d39c']])}${lin('b', 4, 2, 12, 14, [[0, '#ffffff'], [0.5, '#f0d4a8'], [1, '#b98a4e']])}</defs>
<circle cx="8" cy="8" r="6.7" fill="none" stroke="url(#a)" stroke-width="1.3"/>
<g transform="translate(8 8) scale(.78) translate(-8 -8)"><path d="${SPLIT_L}" fill="url(#b)"/><path d="${SPLIT_R}" fill="url(#b)"/></g>
<circle cx="12.6" cy="3.4" r=".9" fill="#fff"/>`,
};
const SIGIL_SRC = Object.fromEntries(
  Object.entries(SIGIL_SVG).map(([rank, body]) => [
    rank,
    `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="64" height="64">${body}</svg>`)}`,
  ]),
) as Record<Exclude<Rank, 'member'>, string>;

export function RankSigil({ rank, size = 12 }: { rank: Rank; size?: number }) {
  if (rank === 'member') {
    // satin graphite outline in the rank colour of the theme
    return (
      <svg className="sigil sigil--member" width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
        <path d="M8 2.2 13.8 8 8 13.8 2.2 8Z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="miter" opacity="0.9" />
        <path d="M8 2.2 13.8 8" stroke="#fff" strokeOpacity="0.35" strokeWidth="0.7" fill="none" />
      </svg>
    );
  }
  return <img className={`sigil sigil--${rank}`} src={SIGIL_SRC[rank]} width={size} height={size} alt="" aria-hidden="true" decoding="async" draggable={false} />;
}

/** Rank: sigil plus label. Cosmetic only – never a permission. */
export function RankMark({ rank, withLabel = false }: { rank: Rank; withLabel?: boolean }) {
  return (
    <span className={`rank rank--${rank} ${withLabel ? 'rank--labelled' : ''}`} title={`Rang: ${RANK_META[rank].label}`}>
      <RankSigil rank={rank} size={withLabel ? 13 : 14} />
      {withLabel ? <span className="rank__label">{RANK_META[rank].label}</span> : <span className="sr-only">Rang {RANK_META[rank].label}</span>}
    </span>
  );
}

/** Large rank insignia for profiles: sigil on a material medallion. */
export function RankInsignia({ rank }: { rank: Rank }) {
  return (
    <span className={`insignia insignia--${rank}`}>
      <span className="insignia__medal" aria-hidden="true">
        <RankSigil rank={rank} size={18} />
      </span>
      <span className="insignia__text">
        <span className="insignia__kicker">Rang</span>
        <span className="insignia__name">{RANK_META[rank].label}</span>
      </span>
    </span>
  );
}

/** Cosmetic title: set in italic serif – an inscription, never confused with an official role. */
export function TitleTag({ of }: { of: { title?: TitleId; line?: string } }) {
  const text = of.line ?? (of.title && TITLE_META[of.title]?.label);
  return text ? <span className="title-tag">{text}</span> : null;
}

export type TeamKind = NonNullable<PublicProfile['teamBadge']>;
const TEAM_LABEL: Record<TeamKind, string> = { moderator: 'Moderation', host: 'Host', editor: 'Redaktion', press: 'Presse', support: 'Support', team: 'Team' };
const TEAM_GLYPH: Record<TeamKind, ReactNode> = {
  moderator: <path d="M6 0.8 10.6 2.6V6.1C10.6 8.6 8.6 10.5 6 11.2 3.4 10.5 1.4 8.6 1.4 6.1V2.6z" fill="currentColor" />,
  host: <path d="M4.2 1.2a3 3 0 1 1 0 6 3 3 0 0 1 0-6zm0 1.8a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4zM6.4 6.4 11 11M8.6 8.6l1.4-1.4M9.8 9.8l1.2-1.2" fill="currentColor" stroke="currentColor" strokeWidth="1.2" />,
  editor: <path d="M8.6 1.2 10.8 3.4 4.2 10H2V7.8z" fill="currentColor" />,
  press: <path d="M1.4 2h7.2v8H2.6a1.2 1.2 0 0 1-1.2-1.2zM8.6 4h2v4.8a1.2 1.2 0 0 1-1 1.2M3 3.8h4M3 5.6h4M3 7.4h2.6" fill="none" stroke="currentColor" strokeWidth="1.2" />,
  support: <path d="M6 1a5 5 0 1 1 0 10A5 5 0 0 1 6 1zm0 2.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8zM2.5 2.5l2 2M9.5 2.5l-2 2M2.5 9.5l2-2M9.5 9.5l-2-2" fill="currentColor" stroke="currentColor" strokeWidth="0.6" fillRule="evenodd" />,
  team: <path d="M10 4.2v3.6L7.8 10H4.2L2 7.8V4.2L4.2 2h3.6M5 5h2v2H5z" fill="none" stroke="currentColor" strokeWidth="1.5" />,
};

/** Official role plate: engraved, neutral, uppercase. Derived from role grants after the separate role check, never user-selectable. */
export function TeamBadge({ kind }: { kind: TeamKind }) {
  return (
    <span className={`team-badge team-badge--${kind}`} title={`Offizielle Funktion (gesondert geprüft): ${TEAM_LABEL[kind]}`}>
      <svg width="9" height="9" viewBox="0 0 12 12" aria-hidden="true">
        {TEAM_GLYPH[kind]}
      </svg>
      {TEAM_LABEL[kind]}
    </span>
  );
}

export function DemoTag({ children = 'Demo' }: { children?: ReactNode }) {
  return <span className="demo-tag">{children}</span>;
}

/* ---------------------------------------------------------------- Toggle */

export function Toggle({ checked, onChange, label, description, id }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string; id: string }) {
  return (
    <div className="setting-row">
      <label htmlFor={id} className="setting-row__text">
        <span className="setting-row__label">{label}</span>
        {description && <span className="setting-row__desc">{description}</span>}
      </label>
      <button id={id} role="switch" aria-checked={checked} className={`switch ${checked ? 'is-on' : ''}`} onClick={() => onChange(!checked)}>
        <span className="switch__thumb" />
      </button>
    </div>
  );
}

/* ------------------------------------------------------------- Segmented */

export function Segmented<T extends string>({ value, options, onChange, label, size = 'md' }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string; size?: 'sm' | 'md' }) {
  const box = useRef<HTMLDivElement>(null);
  // A long row scrolls sideways: keep the chosen entry in view.
  useEffect(() => {
    const el = box.current;
    const on = el?.querySelector<HTMLElement>('.is-on');
    if (el && on && el.scrollWidth > el.clientWidth) el.scrollLeft = on.offsetLeft - el.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
  }, [value, options.length]);
  return (
    <div ref={box} className={`segmented segmented--${size}`} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} role="radio" aria-checked={value === o.value} className={`segmented__item ${value === o.value ? 'is-on' : ''}`} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ Chip */

export function Chip({ selected, onClick, children, icon, count }: { selected?: boolean; onClick?: () => void; children: ReactNode; icon?: ReactNode; count?: number }) {
  return (
    <button className={`chip ${selected ? 'is-on' : ''}`} aria-pressed={selected} onClick={onClick}>
      {icon && <span className="chip__icon" aria-hidden="true">{icon}</span>}
      <span>{children}</span>
      {count !== undefined && <span className="chip__count num">{count}</span>}
    </button>
  );
}

/* --------------------------------------------------------------- Section */

export function Section({ title, children, aside, id }: { title: string; children: ReactNode; aside?: ReactNode; id?: string }) {
  return (
    <section className="section" aria-labelledby={id}>
      <header className="section__head">
        <h2 className="section__title caps" id={id}>
          {title}
        </h2>
        {aside}
      </header>
      <div className="section__body">{children}</div>
    </section>
  );
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      {icon && <div className="empty__icon" aria-hidden="true">{icon}</div>}
      <p className="empty__title">{title}</p>
      {children && <p className="empty__text">{children}</p>}
      {action && <div className="empty__action">{action}</div>}
    </div>
  );
}
