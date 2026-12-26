import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { BadgeCheck, StickyNote } from 'lucide-react';
import type { Id } from '../../../domain/types';
import { useApp } from '../../../state/core';
import { Button } from '../../../design/components/primitives';
import { Nick } from './councilParts';
import { dateTime } from './form';

const nf = new Intl.NumberFormat('de-DE');
export const num = (n: number | null | undefined) => (n === null || n === undefined ? '–' : nf.format(n));

/** Small list to choose from, with a name for screen readers. */
export function Pick<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <select className="input input--sm" aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)}>
      {options.map(([v, text]) => (
        <option key={v} value={v}>
          {text}
        </option>
      ))}
    </select>
  );
}

/** Search that asks the server only after a short pause. */
export function Search({ label, onSearch }: { label: string; onSearch: (q: string) => void }) {
  const [q, setQ] = useState('');
  const first = useRef(true);
  const call = useRef(onSearch);
  call.current = onSearch;
  useEffect(() => {
    if (first.current) return void (first.current = false);
    const t = setTimeout(() => call.current(q.trim()), 350);
    return () => clearTimeout(t);
  }, [q]);
  return <input className="input input--sm" type="search" value={q} maxLength={80} placeholder={label} aria-label={label} onChange={(e) => setQ(e.target.value)} />;
}

export const assignee = (id: Id | undefined): ReactNode => (id ? <Nick id={id} /> : 'Niemand');
/** Asks who takes care of it: oneself, nobody, or a colleague who may read it. */
export function Assign({ value, team, onChange }: { value?: Id; team?: Id[]; onChange: (id: Id | null) => void }) {
  const me = useApp((s) => s.me?.id);
  const profiles = useApp((s) => s.profiles);
  const ids = [...new Set([...(team ?? []), ...(value ? [value] : []), ...(me ? [me] : [])])];
  return (
    <Pick
      label="Zuständig"
      value={value ?? ''}
      options={[['', 'Niemand zuständig'], ...ids.map((id): [string, string] => [id, id === me ? 'Ich' : (profiles[id]?.nick ?? 'Unbekannt')])]}
      onChange={(v) => onChange(v || null)}
    />
  );
}

/** Answer to the person or note for the team. The two look different, because mixing them up cannot be undone. */
export function WriteBox({ actions, onNote, initial = '', max = 10_000, onChange }: { actions: { label: string; primary?: boolean; run: (text: string) => Promise<boolean> }[]; onNote: (text: string) => Promise<boolean>; initial?: string; max?: number; onChange?: (text: string) => void }) {
  const [text, setText] = useState(initial);
  const [note, setNote] = useState('');
  const [mode, setMode] = useState<'answer' | 'note'>(actions.length ? 'answer' : 'note');
  const [busy, setBusy] = useState(false);
  const id = useId();
  const go = async (fn: () => Promise<boolean>, clear: () => void) => {
    setBusy(true);
    if (await fn()) clear();
    setBusy(false);
  };
  return (
    <div className={`thread__item ${mode === 'note' ? 'thread__item--note' : ''}`}>
      {actions.length > 0 && (
        <div className="row-wrap" role="group" aria-label="Art des Textes">
          <button type="button" className={`chip ${mode === 'answer' ? 'is-on' : ''}`} aria-pressed={mode === 'answer'} onClick={() => setMode('answer')}>
            Antwort
          </button>
          <button type="button" className={`chip ${mode === 'note' ? 'is-on' : ''}`} aria-pressed={mode === 'note'} onClick={() => setMode('note')}>
            Interne Notiz
          </button>
        </div>
      )}
      <label className="field" htmlFor={id}>
        <span className="field-label">{mode === 'answer' ? 'Antwort an die Person' : 'Interne Notiz, nur für das Team'}</span>
        <textarea id={id} className="input input--area" maxLength={mode === 'answer' ? max : 2000} value={mode === 'answer' ? text : note} onChange={(e) => (mode === 'answer' ? (setText(e.target.value), onChange?.(e.target.value)) : setNote(e.target.value))} />
      </label>
      <div className="row-end">
        {mode === 'answer' ? (
          actions.map((a) => (
            <Button key={a.label} variant={a.primary ? 'primary' : 'secondary'} disabled={busy || text.trim().length < 2} onClick={() => void go(() => a.run(text.trim()), () => setText(''))}>
              {a.label}
            </Button>
          ))
        ) : (
          <Button icon={<StickyNote size={16} />} disabled={busy || !note.trim()} onClick={() => void go(() => onNote(note.trim()), () => setNote(''))}>
            Notiz speichern
          </Button>
        )}
      </div>
    </div>
  );
}

export function Entry({ kind, who, at, children, aside }: { kind: 'in' | 'out' | 'note' | 'event'; who: ReactNode; at: number; children: ReactNode; aside?: ReactNode }) {
  return (
    <li className={`thread__item ${kind === 'out' ? 'thread__item--own' : kind === 'note' ? 'thread__item--note' : kind === 'event' ? 'thread__item--event' : ''}`}>
      <div className="thread__head">
        <strong>
          {kind === 'note' && 'Notiz · '}
          {who}
        </strong>
        <span className="num">{dateTime(at)}</span>
      </div>
      <p className="thread__text">{children}</p>
      {aside}
    </li>
  );
}

export const Genuine = ({ checks }: { checks: { dmarc: string; spf: string; dkim: string } | null }) =>
  checks?.dmarc === 'pass' ? (
    <span>
      <BadgeCheck size={14} aria-hidden="true" /> Absender echt
    </span>
  ) : (
    <span>Absender nicht bestätigt</span>
  );

/* ----------------------------------------------------------------- figures */

export function Card({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div className="ops-card">
      <span className="ops-card__label caps">{label}</span>
      <span className="ops-card__value num">{value}</span>
      {note && <span className="hint num">{note}</span>}
    </div>
  );
}

/** Sorted values with their numbers. The bar only supports the number, so nothing depends on seeing it. */
export function Bars({ rows, total, unit = '' }: { rows: { name: string; n: number | null }[]; total?: number; unit?: string }) {
  if (!rows.length) return <p className="hint">Noch keine Angaben.</p>;
  const top = Math.max(1, ...rows.map((r) => r.n ?? 0));
  const sum = total ?? 0;
  return (
    <dl className="bars">
      {rows.map((r) => (
        <div key={r.name} title={r.n !== null && sum ? `${r.name}: ${num(r.n)}${unit}, ${Math.round((100 * r.n) / sum)} %` : undefined}>
          <dt>{r.name}</dt>
          <dd className="bars__track">{!!r.n && <i style={{ width: `${(100 * r.n) / top}%` }} />}</dd>
          <dd className="bars__value num">
            {num(r.n)}
            {unit}
            {!!sum && r.n !== null && <small className="hint"> {Math.round((100 * r.n) / sum)} %</small>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** One course over time. Tapping or moving shows the value; the same values stand in a table below. */
export function Course({ label, points, format = num, limit, zero = true }: { label: string; points: { x: string; y: number | null }[]; format?: (n: number) => string; limit?: number; zero?: boolean }) {
  const [at, setAt] = useState<number | null>(null);
  const known = points.filter((p): p is { x: string; y: number } => p.y !== null);
  if (known.length < 2) return <p className="hint">{label}: Der Verlauf entsteht, sobald mehrere Werte vorliegen.</p>;
  const max = Math.max(...known.map((p) => p.y), limit ?? 0, 1);
  const min = zero ? 0 : Math.min(...known.map((p) => p.y));
  const X = (i: number) => (points.length === 1 ? 0 : (300 * i) / (points.length - 1));
  const Y = (v: number) => 98 - (96 * (v - min)) / (max - min || 1);
  // A gap stays a gap: nothing is drawn where nothing was measured.
  let pen = false;
  const d = points.map((p, i) => (p.y === null ? ((pen = false), '') : `${pen ? 'L' : ((pen = true), 'M')}${X(i).toFixed(1)} ${Y(p.y).toFixed(1)}`)).join('');
  const last = known.at(-1)!;
  const chosen = at === null ? null : points[at]!;
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setAt(Math.max(0, Math.min(points.length - 1, Math.round(((e.clientX - r.left) / r.width) * (points.length - 1)))));
  };
  return (
    <div className="course">
      <strong>{label}</strong>
      <span className="course__tip num" aria-live="off">
        {chosen ? `${chosen.x}: ${chosen.y === null ? 'nicht gezeigt' : format(chosen.y)}` : `Zuletzt ${format(last.y)} · höchster Wert ${format(Math.max(...known.map((p) => p.y)))}`}
      </span>
      <svg viewBox="0 0 300 100" preserveAspectRatio="none" role="img" aria-label={`${label}, Verlauf. Zuletzt ${format(last.y)}.`} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)}>
        <line className="course__grid" x1="0" x2="300" y1="98" y2="98" />
        <line className="course__grid" x1="0" x2="300" y1="50" y2="50" />
        {limit !== undefined && <line className="course__limit" x1="0" x2="300" y1={Y(limit)} y2={Y(limit)} />}
        {at !== null && <line className="course__at" x1={X(at)} x2={X(at)} y1="0" y2="98" />}
        <path className="course__line" d={d} />
      </svg>
      <span className="course__axis num" aria-hidden="true">
        <span>{points[0]!.x}</span>
        <span>{limit !== undefined && `Schwelle ${format(limit)}`}</span>
        <span>{points.at(-1)!.x}</span>
      </span>
      <details>
        <summary>Werte als Tabelle</summary>
        <div className="course__table">
          <table className="table">
            <tbody>
              {points.map((p, i) => (
                <tr key={i}>
                  <th scope="row">{p.x}</th>
                  <td className="num">{p.y === null ? 'nicht gezeigt' : format(p.y)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
