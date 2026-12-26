import { useState } from 'react';
import { IdeaIcon } from '../../../design/icons/more';
import type { DeskWish } from '../../../domain/desk';
import { WISH_KIND, WISH_STATUS, type WishStatus } from '../../../domain/support';
import { toast } from '../../../state/core';
import { Button, EmptyState } from '../../../design/components/primitives';
import { Sheet } from '../../../design/components/Sheet';
import { desk } from '../desk';
import { Pick, num } from './deskParts';
import { useDesk } from './councilMail';
import { Nick, useList } from './councilParts';
import { Field, dateTime } from './form';
import './platform.css';

const PRIORITY = ['Keine', 'Niedrig', 'Mittel', 'Hoch'];

export function WishDesk() {
  const [status, setStatus] = useState<string>('active');
  return (
    <div className="desk">
      <div className="desk__filters">
        <Pick label="Status" value={status} options={[['active', 'Neu und laufend'], ...(Object.entries(WISH_STATUS) as [string, string][])]} onChange={setStatus} />
      </div>
      <List key={status} status={status} />
    </div>
  );
}

function List({ status }: { status: string }) {
  const { data, state, reload } = useList(() => desk.wishes(status));
  useDesk(reload);
  const [open, setOpen] = useState<DeskWish | null>(null);
  if (!data) return state;
  if (!data.items.length) return <EmptyState icon={<IdeaIcon size={22} />} title="Keine Vorschläge">Zu dieser Auswahl gibt es keinen Vorschlag.</EmptyState>;
  return (
    <>
      <ul className="case-list">
        {data.items.map((w) => (
          <li key={w.id}>
            <button className={`desk__row ${w.status === 'new' ? 'is-unread' : ''}`} onClick={() => setOpen(w)}>
              <strong>{w.title}</strong>
              <span className="desk__meta num">
                <span>{WISH_STATUS[w.status]}</span>
                <span>{WISH_KIND[w.kind]}</span>
                <span>{w.votes === 1 ? '1 Stimme' : `${num(w.votes)} Stimmen`}</span>
                {w.priority > 0 && <span>Priorität {PRIORITY[w.priority]!.toLowerCase()}</span>}
                {w.similar.length > 0 && <span>Ähnliche vorhanden</span>}
                <span>{dateTime(w.createdAt)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {open && <WishSheet w={open} others={data.items.filter((x) => x.id !== open.id && ['open', 'planned', 'progress'].includes(x.status))} onClose={(changed) => (setOpen(null), changed && void reload())} />}
    </>
  );
}

function WishSheet({ w, others, onClose }: { w: DeskWish; others: DeskWish[]; onClose: (changed: boolean) => void }) {
  const first: WishStatus = w.status === 'new' || w.status === 'merged' ? 'open' : w.status;
  const [status, setStatus] = useState<string>(first);
  const [answer, setAnswer] = useState(w.answer);
  const [priority, setPriority] = useState(String(w.priority));
  const [title, setTitle] = useState(w.title);
  const [into, setInto] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async (p: Promise<boolean>, text: string) => {
    setBusy(true);
    const done = await p;
    setBusy(false);
    if (done) {
      toast(text, 'positive');
      onClose(true);
    }
  };
  return (
    <Sheet open onClose={() => onClose(false)} title={w.title} subtitle={`Nr. ${w.number} · ${WISH_KIND[w.kind]} · ${w.votes === 1 ? '1 Stimme' : `${w.votes} Stimmen`}`} size="lg">
      <p className="thread__text">{w.body}</p>
      <p className="hint">
        Von {w.authorId ? <Nick id={w.authorId} /> : 'einem gelöschten Konto'}. Andere Mitglieder sehen den Namen nicht.
      </p>
      <form
        className="reg-form"
        onSubmit={(e) => {
          e.preventDefault();
          void go(desk.decideWish(w.id, { status, answer: answer.trim(), priority: Number(priority), title: title.trim() }), 'Gespeichert');
        }}
      >
        <Field label="Titel, wie ihn alle sehen" maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} />
        <div className="desk__filters">
          <Pick label="Status" value={status} options={(['open', 'planned', 'progress', 'done', 'declined'] as const).map((s) => [s, WISH_STATUS[s]])} onChange={setStatus} />
          <Pick label="Priorität" value={priority} options={PRIORITY.map((p, i) => [String(i), `Priorität: ${p}`])} onChange={setPriority} />
        </div>
        <label className="field">
          <span className="field-label">Antwort für alle{status === 'declined' ? ' (Pflicht bei Ablehnung)' : ''}</span>
          <textarea className="input input--area" maxLength={1000} value={answer} onChange={(e) => setAnswer(e.target.value)} />
        </label>
        <Button variant="primary" type="submit" block disabled={busy || title.trim().length < 5 || (status === 'declined' && answer.trim().length < 8)}>
          {w.status === 'new' ? 'Entscheiden' : 'Speichern'}
        </Button>
      </form>
      {others.length > 0 && w.status !== 'merged' && (
        <form className="reg-form" onSubmit={(e) => (e.preventDefault(), void go(desk.mergeWish(w.id, into), 'Zusammengeführt'))}>
          <span className="field-label">Mit einem anderen Vorschlag zusammenführen</span>
          <Pick label="Zusammenführen mit" value={into} options={[['', 'Bitte wählen'], ...[...others].sort((a, b) => Number(w.similar.some((s) => s.id === b.id)) - Number(w.similar.some((s) => s.id === a.id))).map((o): [string, string] => [o.id, `${w.similar.some((s) => s.id === o.id) ? 'Ähnlich: ' : ''}${o.title}`])]} onChange={setInto} />
          <Button type="submit" disabled={busy || !into}>
            Zusammenführen
          </Button>
          <p className="hint">Die Stimmen werden übernommen, jede Person zählt nur einmal.</p>
        </form>
      )}
    </Sheet>
  );
}
