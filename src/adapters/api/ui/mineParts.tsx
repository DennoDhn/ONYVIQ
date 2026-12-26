import { useEffect, useRef, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from '../../../design/icons';
import { REGIONS } from '../../../domain/regions';
import type { EventView } from '../../../domain/events';
import { navigate } from '../../../app/router';
import { IconButton } from '../../../design/components/primitives';
import './platform.css';
import './mine.css';

/** Pieces of the screens behind "Mein ONYVIQ". */

/** Head of a screen that is reached from somewhere else. */
export function Head({ title, back = '/mein', backLabel = 'Zurück zu Mein ONYVIQ', aside }: { title: string; back?: string; backLabel?: string; aside?: ReactNode }) {
  return (
    <header className={`page-head page-head--sub ${aside ? 'has-aside' : ''}`}>
      <IconButton label={backLabel} icon={<ChevronLeft size={22} />} onClick={() => navigate(back)} />
      <h1 className="page-head__title display">{title}</h1>
      {aside}
    </header>
  );
}

/** Switch between views: a line with a light edge. The metal is kept for the action that counts. */
export function Tabs<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; count?: number }[]; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={box}
      className="tabs"
      role="tablist"
      aria-label={label}
      onKeyDown={(e) => {
        const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        const i = (options.findIndex((o) => o.value === value) + step + options.length) % options.length;
        onChange(options[i]!.value);
        box.current?.querySelectorAll<HTMLElement>('[role=tab]')[i]?.focus();
      }}
    >
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={o.value === value} tabIndex={o.value === value ? 0 : -1} onClick={() => onChange(o.value)}>
          {o.label}
          {!!o.count && <span className="tabs__n num">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** A part of a page: heading, a way on, and lines below. */
export function Rubric({ title, to, more = 'Alle ansehen', children, className = '' }: { title: string; to?: string; more?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`rubric ${className}`} aria-label={title}>
      <header className="rubric__head">
        <h2>{title}</h2>
        {to && (
          <button className="rubric__more" aria-label={`${title}: ${more}`} onClick={() => navigate(to)}>
            {more} <ChevronRight size={14} aria-hidden="true" />
          </button>
        )}
      </header>
      {children}
    </section>
  );
}

export function RegionSelect({ value, onChange, any = 'Alle Regionen', label = 'Region', ...rest }: { value: string; onChange: (v: string) => void; any?: string; label?: string; id?: string }) {
  return (
    <select className="input" aria-label={rest.id ? undefined : label} {...rest} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{any}</option>
      {REGION_LIST.map(([id, name]) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </select>
  );
}
const REGION_LIST = Object.entries(REGIONS)
  .map(([id, r]) => [id, r.name] as const)
  .sort((a, b) => a[1].localeCompare(b[1], 'de'));
export const regionName = (id?: string | null) => (id && REGIONS[id]?.name) || '';

const day = new Intl.DateTimeFormat('de-DE', { day: 'numeric' });
const month = new Intl.DateTimeFormat('de-DE', { month: 'short' });
const weekday = new Intl.DateTimeFormat('de-DE', { weekday: 'short' });
const clock = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });
export const time = (t: number) => clock.format(t);
/** "Heute, 20:00", "Morgen, 18:30", "Mi., 12. Aug., 20:00" */
export function when(t: number, now = Date.now()): string {
  const days = Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000);
  return `${days === 0 ? 'Heute' : days === 1 ? 'Morgen' : days === -1 ? 'Gestern' : `${weekday.format(t)}, ${day.format(t)}. ${month.format(t)}`}, ${clock.format(t)}`;
}
export function ago(t: number, now = Date.now()): string {
  const m = Math.max(0, Math.round((now - t) / 60_000));
  return m < 1 ? 'gerade eben' : m < 60 ? `vor ${m} Min.` : m < 24 * 60 ? `vor ${Math.round(m / 60)} Std.` : `vor ${Math.round(m / 1440)} ${Math.round(m / 1440) === 1 ? 'Tag' : 'Tagen'}`;
}

/** The day of an event, like a leaf of a calendar. */
export function DayMark({ at }: { at: number }) {
  return (
    <span className="daymark" aria-hidden="true">
      <b className="num">{day.format(at)}</b>
      <small>{month.format(at).replace('.', '')}</small>
    </span>
  );
}
export function EventLine({ e }: { e: EventView }) {
  return (
    <li>
      <button className="line" onClick={() => navigate(`/termine/${e.id}`)}>
        <DayMark at={e.startsAt} />
        <span className="line__text">
          <strong className="truncate">{e.title}</strong>
          <small className="truncate">
            {when(e.startsAt)}
            {e.place && ` · ${e.place}`}
          </small>
        </span>
        {e.status === 'cancelled' ? <span className="mark mark--off">Abgesagt</span> : e.mine === 'going' ? <span className="mark">Dabei</span> : null}
      </button>
    </li>
  );
}

/** Loads again when the server says that something changed, at most once in two seconds. */
export function useLive(name: 'dash' | 'events' | 'traffic', reload: () => void) {
  const fn = useRef(reload);
  useEffect(() => {
    fn.current = reload;
  });
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const on = () => (t ??= setTimeout(() => ((t = undefined), fn.current()), 2000 * Math.random() + 200));
    window.addEventListener(`onyviq:${name}`, on);
    return () => {
      window.removeEventListener(`onyviq:${name}`, on);
      clearTimeout(t);
    };
  }, [name]);
}
