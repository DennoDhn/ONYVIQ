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

export const Avatar = memo(function Avatar({
  profile,
  size = 36,
  presence,
  plain,
}: {
  profile: Pick<PublicProfile, 'nick' | 'hue' | 'cosmetics'> | undefined;
  size?: number;
  presence?: PresenceState;
  plain?: boolean;
}) {
  const nick = profile?.nick ?? '?';
  const hue = profile?.hue ?? 40;
  const frame = plain ? 'none' : (profile?.cosmetics?.frame ?? 'none');
  return (
    <span className={`avatar avatar--frame-${frame}`} style={{ width: size, height: size, ['--hue' as string]: hue, fontSize: Math.round(size * 0.36) }} aria-hidden="true">
      <span className="avatar__face">{initials(nick)}</span>
      {presence && presence !== 'invisible' && <span className={`presence-dot presence-dot--${presence}`} />}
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
      <span className={`presence-dot presence-dot--${state} presence-dot--inline`} aria-hidden="true" />
      {PRESENCE_LABEL[state]}
    </span>
  );
}

/** Rank: a small faceted mark plus label. Cosmetic only. */
export function RankMark({ rank, withLabel = false }: { rank: Rank; withLabel?: boolean }) {
  return (
    <span className={`rank rank--${rank}`} title={`Rank: ${RANK_META[rank].label}`}>
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
        <path d="M5 0.6 L9.4 5 L5 9.4 L0.6 5 Z" fill="currentColor" opacity={rank === 'member' ? 0.55 : 1} />
        {rank === 'legacy' && <path d="M5 2.6 L7.4 5 L5 7.4 L2.6 5 Z" fill="var(--surface-1)" />}
      </svg>
      {withLabel ? <span>{RANK_META[rank].label}</span> : <span className="sr-only">Rank {RANK_META[rank].label}</span>}
    </span>
  );
}

export function TitleTag({ title }: { title: TitleId }) {
  return <span className="title-tag">{TITLE_META[title].label}</span>;
}

const TEAM_LABEL = { moderator: 'Moderation', host: 'Host', editor: 'Redaktion', team: 'Team' } as const;
/** Team badge: derived from verified grants, visually distinct from cosmetics and not user-selectable. */
export function TeamBadge({ kind }: { kind: keyof typeof TEAM_LABEL }) {
  return (
    <span className={`team-badge team-badge--${kind}`} title={`Verifizierte Rolle: ${TEAM_LABEL[kind]}`}>
      <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true">
        <path d="M6 0.8 L10.6 2.6 V6.1 C10.6 8.6 8.6 10.5 6 11.2 C3.4 10.5 1.4 8.6 1.4 6.1 V2.6 Z" fill="currentColor" />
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
