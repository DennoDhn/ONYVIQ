import { forwardRef, memo, type ButtonHTMLAttributes, type ReactNode } from 'react';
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

type AvatarProfile = Pick<PublicProfile, 'nick' | 'hue'> & Partial<Pick<PublicProfile, 'cosmetics' | 'rank'>>;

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
  const ring = size >= 56 ? 3 : size >= 36 ? 2 : 1.5;
  return (
    <span
      className={`avatar avatar--${frame} ${live ? 'avatar--live' : ''}`}
      style={{ width: size, height: size, ['--hue' as string]: hue, ['--ring' as string]: `${ring}px`, fontSize: Math.round(size * 0.34) }}
      aria-hidden="true"
    >
      <span className="avatar__frame">
        <span className="avatar__face">{initials(nick)}</span>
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
const SIGIL: Record<Rank, ReactNode> = {
  member: <circle cx="6" cy="6" r="3.2" fill="none" stroke="currentColor" strokeWidth="1.3" />,
  regular: (
    <>
      <path d="M6 1.4 10.6 6 6 10.6 1.4 6z" fill="none" stroke="currentColor" strokeWidth="1.3" />
      <path d="M6 4.2 7.8 6 6 7.8 4.2 6z" fill="currentColor" />
    </>
  ),
  insider: (
    <>
      <path d="M1.2 4.3 3.4 1.6h5.2l2.2 2.7L6 11z" fill="currentColor" />
      <path d="M1.2 4.3h9.6M3.4 1.6 4.6 4.3 6 11M8.6 1.6 7.4 4.3 6 11M4.6 4.3 6 1.6l1.4 2.7" fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="0.6" />
      <path d="M7.4 4.3h3.4L6 11z" fill="#fff" opacity="0.22" />
    </>
  ),
  ambassador: (
    <>
      <path d="M6 0.7 10.6 2.4V6c0 2.6-2 4.5-4.6 5.3C3.4 10.5 1.4 8.6 1.4 6V2.4z" fill="currentColor" />
      <path d="M6 0.7 10.6 2.4V6c0 2.6-2 4.5-4.6 5.3z" fill="#fff" opacity="0.2" />
      <path d="M6 3.4 6.8 5.1 8.6 5.3 7.3 6.5 7.6 8.3 6 7.4 4.4 8.3 4.7 6.5 3.4 5.3 5.2 5.1z" fill="#fff" opacity="0.75" />
    </>
  ),
  elite: (
    <>
      <path d="M1 9.2.9 3.1l2.8 2.5L6 1.6l2.3 4 2.8-2.5-.1 6.1z" fill="currentColor" />
      <path d="M6 1.6l2.3 4 2.8-2.5-.1 6.1H6z" fill="#fff" opacity="0.22" />
      <rect x="1" y="9.8" width="10" height="1.5" rx="0.4" fill="currentColor" />
    </>
  ),
  legacy: (
    <>
      <path d="M1 10 .9 4.6l2.6 2.1L6 3.4l2.5 3.3 2.6-2.1L11 10z" fill="currentColor" />
      <path d="M6 3.4l2.5 3.3 2.6-2.1L11 10H6z" fill="#fff" opacity="0.25" />
      <path d="M6 0 6.6 1.4 8 2 6.6 2.6 6 4 5.4 2.6 4 2 5.4 1.4z" fill="currentColor" />
      <rect x="1" y="10.5" width="10" height="1.3" rx="0.4" fill="currentColor" />
    </>
  ),
};

export function RankSigil({ rank, size = 12 }: { rank: Rank; size?: number }) {
  return (
    <svg className={`sigil sigil--${rank}`} width={size} height={size} viewBox="0 0 12 12" aria-hidden="true">
      {SIGIL[rank]}
    </svg>
  );
}

/** Rank: sigil plus label. Cosmetic only – never a permission. */
export function RankMark({ rank, withLabel = false }: { rank: Rank; withLabel?: boolean }) {
  return (
    <span className={`rank rank--${rank} ${withLabel ? 'rank--labelled' : ''}`} title={`Rank: ${RANK_META[rank].label}`}>
      <RankSigil rank={rank} size={withLabel ? 13 : 14} />
      {withLabel ? <span className="rank__label">{RANK_META[rank].label}</span> : <span className="sr-only">Rank {RANK_META[rank].label}</span>}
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
        <span className="insignia__kicker">Rank</span>
        <span className="insignia__name">{RANK_META[rank].label}</span>
      </span>
    </span>
  );
}

/** Cosmetic title: set in italic serif – an inscription, never confused with an official role. */
export function TitleTag({ title }: { title: TitleId }) {
  return <span className="title-tag">{TITLE_META[title].label}</span>;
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

/** Official role plate: engraved, neutral, uppercase. Derived from verified grants, never user-selectable. */
export function TeamBadge({ kind }: { kind: TeamKind }) {
  return (
    <span className={`team-badge team-badge--${kind}`} title={`Verifizierte Funktion: ${TEAM_LABEL[kind]}`}>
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
  return (
    <div className={`segmented segmented--${size}`} role="radiogroup" aria-label={label}>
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
