import { useEffect, useState } from 'react';
import { ChevronLeft } from '../../../design/icons';
import { IdeaIcon, Vote } from '../../../design/icons/more';
import { WISH_KIND, WISH_STATUS, type WishKind } from '../../../domain/support';
import { toast } from '../../../state/core';
import { navigate } from '../../../app/router';
import { Button, EmptyState, IconButton, Segmented } from '../../../design/components/primitives';
import { Sheet } from '../../../design/components/Sheet';
import { platform, type Wish } from '../platform';
import { useList } from './councilParts';
import { Field, Problem, useSubmit } from './form';
import './platform.css';

/** Proposals of members. Everybody has one vote for each, and every status is visible with its reason. */
export function WishesScreen() {
  const [show, setShow] = useState<'open' | 'done' | 'mine'>('open');
  const [sort, setSort] = useState<'votes' | 'new'>('votes');
  const [writing, setWriting] = useState(false);
  const [version, setVersion] = useState(0);
  return (
    <div className="screen screen--page">
      <div className="page">
        <header className="page-head page-head--sub">
          <IconButton label="Zurück zum Profil" icon={<ChevronLeft size={22} />} onClick={() => navigate('/profile')} />
          <h1 className="page-head__title display">Wünsche und Ideen</h1>
        </header>
        <p className="hint">Schlag Themenwelten, Funktionen und Verbesserungen vor oder nenne einen Fehler. Das Team prüft neue Vorschläge, bevor sie hier erscheinen. Viele Stimmen helfen beim Einordnen, sie entscheiden nicht allein.</p>
        <Button variant="primary" className="wish__new" icon={<IdeaIcon size={16} />} onClick={() => setWriting(true)}>
          Vorschlag machen
        </Button>
        <div className="toolbar">
          <Segmented
            size="sm"
            label="Anzeigen"
            value={show}
            onChange={setShow}
            options={[
              { value: 'open', label: 'Offen' },
              { value: 'done', label: 'Erledigt' },
              { value: 'mine', label: 'Meine' },
            ]}
          />
          {show === 'open' && (
            <Segmented
              size="sm"
              label="Sortieren"
              value={sort}
              onChange={setSort}
              options={[
                { value: 'votes', label: 'Beliebt' },
                { value: 'new', label: 'Neu' },
              ]}
            />
          )}
        </div>
        <WishList key={`${show}${sort}${version}`} show={show} sort={sort} />
      </div>
      {writing && <WishSheet onClose={() => setWriting(false)} onSent={() => (setShow('mine'), setVersion(version + 1))} />}
    </div>
  );
}

function WishList({ show, sort }: { show: 'open' | 'done' | 'mine'; sort: 'votes' | 'new' }) {
  const { data, state, reload } = useList(() => platform.wishes(show, sort));
  if (!data) return state;
  if (!data.length) return <EmptyState icon={<IdeaIcon size={22} />} title="Noch nichts da">{show === 'mine' ? 'Hier stehen deine eigenen Vorschläge und ihr Stand.' : 'Mach den ersten Vorschlag.'}</EmptyState>;
  return (
    <ul className="cards">
      {data.map((w) => (
        <WishRow key={w.id} w={w} onChange={() => void reload()} />
      ))}
    </ul>
  );
}

function WishRow({ w, onChange }: { w: Wish; onChange: () => void }) {
  const open = ['open', 'planned', 'progress'].includes(w.status);
  const [busy, setBusy] = useState(false);
  return (
    <li className="wish">
      <button
        className={`wish__vote ${w.voted ? 'is-on' : ''}`}
        aria-pressed={w.voted}
        disabled={!open || w.mine || busy}
        aria-label={`${w.votes} ${w.votes === 1 ? 'Stimme' : 'Stimmen'} für „${w.title}“${w.mine ? ', dein eigener Vorschlag' : ''}`}
        onClick={async () => {
          setBusy(true);
          if (await platform.vote(w.id, !w.voted)) onChange();
          setBusy(false);
        }}
      >
        <Vote size={20} aria-hidden="true" fill={w.voted ? 'currentColor' : 'none'} />
        <span className="num">{w.votes}</span>
      </button>
      <div>
        <h2>{w.title}</h2>
        <p>{w.body}</p>
        <span className="desk__meta num">
          <span className={`status status--${open ? 'open' : 'resolved'}`}>{WISH_STATUS[w.status]}</span>
          <span>{WISH_KIND[w.kind]}</span>
          <span>Nr. {w.number}</span>
        </span>
        {w.answer && (
          <p>
            <strong>Antwort des Teams:</strong> {w.answer}
          </p>
        )}
        {w.mine && (w.status === 'new' || (w.status === 'open' && w.votes <= 1)) && (
          <Button size="sm" variant="ghost" onClick={async () => (await platform.withdraw(w.id)) && onChange()}>
            Zurückziehen
          </Button>
        )}
      </div>
    </li>
  );
}

function WishSheet({ onClose, onSent }: { onClose: () => void; onSent: () => void }) {
  return (
    <Sheet open onClose={onClose} title="Vorschlag machen" subtitle="Ein Vorschlag, eine Sache. So lässt sich gut darüber abstimmen." initialFocus="input">
      <WishForm onSent={() => (onSent(), onClose())} />
    </Sheet>
  );
}

export function WishForm({ kind: first = 'feature', onSent }: { kind?: WishKind; onSent: () => void }) {
  const [kind, setKind] = useState<WishKind>(first);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [similar, setSimilar] = useState<Wish[]>([]);
  const { busy, failure, run } = useSubmit();
  useEffect(() => {
    if (title.trim().length < 5) return setSimilar([]);
    const t = setTimeout(() => void platform.similar(title.trim()).then(setSimilar), 500);
    return () => clearTimeout(t);
  }, [title]);
  return (
      <form
        className="reg-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!(await run(() => platform.createWish({ kind, title: title.trim(), body: body.trim() })))) return;
          toast('Danke. Das Team prüft deinen Vorschlag.', 'positive');
          onSent();
        }}
      >
        <label className="field">
          <span className="field-label">Art</span>
          <select className="input" value={kind} onChange={(e) => setKind(e.target.value as WishKind)}>
            {Object.entries(WISH_KIND).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <Field label="Titel" value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} error={failure?.fields.title} />
        {similar.length > 0 && (
          <div className="sanction" role="status">
            <h3>Gibt es das schon?</h3>
            <ul className="pick-list">
              {similar.map((w) => (
                <li key={w.id}>
                  <span>
                    {w.title}
                    <small className="num">
                      {WISH_STATUS[w.status]} · {w.votes} {w.votes === 1 ? 'Stimme' : 'Stimmen'}
                    </small>
                  </span>
                  {!w.mine && !w.voted && ['open', 'planned', 'progress'].includes(w.status) && (
                    <Button size="sm" type="button" onClick={async () => (await platform.vote(w.id, true)) && (toast('Stimme gezählt', 'positive'), onSent())}>
                      Dafür stimmen
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        <label className="field">
          <span className="field-label">Beschreibung</span>
          <textarea className="input input--area" value={body} maxLength={2000} onChange={(e) => setBody(e.target.value)} />
          <span className={`hint ${failure?.fields.body ? 'is-error' : ''}`}>{failure?.fields.body ?? 'Andere Mitglieder sehen den Text ohne deinen Namen.'}</span>
        </label>
        <Problem failure={failure} />
        <Button variant="primary" block type="submit" disabled={busy || title.trim().length < 5 || body.trim().length < 10}>
          Einreichen
        </Button>
      </form>
  );
}
