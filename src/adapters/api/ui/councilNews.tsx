import { useState } from 'react';
import { AdsIcon, NewsIcon } from '../../../design/icons/more';
import type { Letter, LetterRow } from '../../../domain/desk';
import { NEWSLETTER_TOPICS, type NewsletterTopic } from '../../../domain/newsletter';
import { toast, useApp } from '../../../state/core';
import { Button, EmptyState, Segmented } from '../../../design/components/primitives';
import { Sheet } from '../../../design/components/Sheet';
import { desk } from '../desk';
import { Card, num, Pick } from './deskParts';
import { Nick, useList } from './councilParts';
import { Field, Problem, dateTime, useSubmit } from './form';
import './platform.css';

const STATUS: Record<LetterRow['status'], string> = { draft: 'Entwurf', review: 'Wartet auf Freigabe', scheduled: 'Geplant', sending: 'Wird versendet', sent: 'Versendet', cancelled: 'Abgebrochen' };
const TEMPLATE: Record<Letter['template'], string> = { letter: 'Brief', events: 'Termine', release: 'Neue Version' };
const START: Record<Letter['template'], string> = {
  letter: '# Überschrift\n\nHallo,\n\n',
  events: '# Die nächsten Termine\n\n- Termin, Tag, Uhrzeit\n- Termin, Tag, Uhrzeit\n\n',
  release: '# Neu in ONYVIQ\n\n- Das ist neu\n- Das ist besser\n\n',
};

export function NewsDesk() {
  const { data, state, reload } = useList(desk.letters);
  const mail = useApp((s) => s.features.mail);
  const me = useApp((s) => s.me?.id);
  // Only the owner may do both; the server records it.
  const both = useApp((s) => !!s.actor?.grants.some((g) => g.role === 'owner'));
  const [edit, setEdit] = useState<LetterRow | 'new' | null>(null);
  const [release, setRelease] = useState<LetterRow | null>(null);
  if (!data) return state;
  const act = async (p: Promise<boolean>, text?: string) => {
    if ((await p) && text) toast(text, 'positive');
    await reload();
  };
  const s = data.subscribers;
  return (
    <div className="desk">
      {!mail && <p className="banner">Der E-Mail-Versand ist noch nicht eingerichtet. Entwürfe sind möglich, Versand nicht.</p>}
      <div className="ops-grid">
        <Card label="Bestätigte Empfänger" value={num(s.active)} note={(Object.keys(NEWSLETTER_TOPICS) as NewsletterTopic[]).map((t) => `${NEWSLETTER_TOPICS[t].label} ${num(s.topics[t] ?? 0)}`).join(', ')} />
        <Card label="Bestätigung offen" value={num(s.pending)} note="Bekommen noch nichts" />
        <Card label="Abbestellt" value={num(s.left)} note="In 30 Tagen" />
        <Card label="Unzustellbar" value={num(s.undeliverable)} />
      </div>
      <Button variant="primary" icon={<NewsIcon size={16} />} onClick={() => setEdit('new')}>
        Neue Ausgabe
      </Button>
      {!data.items.length && <EmptyState title="Noch keine Ausgabe">Entwerfen, prüfen lassen, freigeben: Eine zweite Person gibt jede Ausgabe frei.</EmptyState>}
      <ul className="cards">
        {data.items.map((n) => (
          <li key={n.id} className="sanction">
            <h2>{n.subject}</h2>
            <p className="desk__meta num">
              <span>{STATUS[n.status]}</span>
              <span>{n.topics.map((t) => NEWSLETTER_TOPICS[t].label).join(', ')}</span>
              {n.authorId && (
                <span>
                  von <Nick id={n.authorId} />
                </span>
              )}
              {n.status === 'scheduled' && n.sendAt && <span>am {dateTime(n.sendAt)}</span>}
              {n.sentAt && <span>am {dateTime(n.sentAt)}</span>}
            </p>
            {n.figures && (
              <p className="hint num">
                {num(n.figures.total)} Empfänger, {num(n.figures.delivered)} zugestellt, {num(n.figures.sent)} übergeben, {num(n.figures.waiting)} warten, {num(n.figures.undeliverable)} unzustellbar, {num(n.figures.complained)} als Spam gemeldet
              </p>
            )}
            <div className="row-wrap">
              {(n.status === 'draft' || n.status === 'review') && (
                <Button size="sm" onClick={() => setEdit(n)}>
                  Bearbeiten
                </Button>
              )}
              {['draft', 'review'].includes(n.status) && (
                <Button size="sm" disabled={!mail} onClick={() => void act(desk.testLetter(n.id), 'Test an deine eigene Adresse gesendet')}>
                  Test an mich
                </Button>
              )}
              {n.status === 'draft' && (
                <Button size="sm" onClick={() => void act(desk.submitLetter(n.id), 'Zur Freigabe vorgelegt')}>
                  Zur Freigabe
                </Button>
              )}
              {n.status === 'review' && data.canRelease && (n.authorId !== me || both) && (
                <Button size="sm" variant="primary" onClick={() => setRelease(n)}>
                  Prüfen und freigeben
                </Button>
              )}
              {n.status === 'review' && n.authorId === me && !both && <span className="hint">Eine andere Person gibt frei.</span>}
              {['scheduled', 'sending'].includes(n.status) && data.canRelease && (
                <Button size="sm" variant="danger" onClick={() => void act(desk.cancelLetter(n.id), 'Versand abgebrochen')}>
                  Abbrechen
                </Button>
              )}
              {['draft', 'cancelled'].includes(n.status) && (
                <Button size="sm" variant="ghost" onClick={() => void act(desk.deleteLetter(n.id))}>
                  Löschen
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {edit && <Editor row={edit === 'new' ? undefined : edit} onClose={() => (setEdit(null), void reload())} />}
      {release && <Release row={release} onClose={() => (setRelease(null), void reload())} />}
    </div>
  );
}

function Preview({ letter }: { letter: Letter }) {
  const [view, setView] = useState<'html' | 'text'>('html');
  const { data, state } = useList(() => desk.previewLetter(letter));
  if (!data) return state;
  return (
    <>
      <p className="num">
        Geht an {num(data.readers)} {data.readers === 1 ? 'Person' : 'Personen'}. Betreff: <strong>{data.subject}</strong>
      </p>
      <Segmented
        size="sm"
        label="Darstellung"
        value={view}
        onChange={setView}
        options={[
          { value: 'html', label: 'Gestaltet' },
          { value: 'text', label: 'Nur Text' },
        ]}
      />
      {view === 'html' ? <iframe className="mail-frame" title="Vorschau der E-Mail" sandbox="" srcDoc={data.html} /> : <pre className="thread__text">{data.text}</pre>}
    </>
  );
}

function Editor({ row, onClose }: { row?: LetterRow; onClose: () => void }) {
  const [l, setL] = useState<Letter>(row ?? { subject: '', preheader: '', template: 'letter', body: START.letter, topics: ['news'] });
  const [preview, setPreview] = useState(false);
  const { busy, failure, run } = useSubmit();
  const value: Letter = { subject: l.subject.trim(), preheader: l.preheader.trim(), template: l.template, body: l.body, topics: l.topics };
  if (preview)
    return (
      <Sheet open onClose={() => setPreview(false)} title="Vorschau" size="lg">
        <Preview letter={value} />
      </Sheet>
    );
  return (
    <Sheet open onClose={onClose} title={row ? 'Ausgabe bearbeiten' : 'Neue Ausgabe'} size="lg" initialFocus="input">
      <form
        className="reg-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!(await run(() => desk.saveLetter(value, row?.id)))) return;
          toast('Entwurf gespeichert', 'positive');
          onClose();
        }}
      >
        <label className="field">
          <span className="field-label">Vorlage</span>
          <Pick label="Vorlage" value={l.template} options={Object.entries(TEMPLATE) as [Letter['template'], string][]} onChange={(template) => setL({ ...l, template, body: Object.values(START).includes(l.body) ? START[template] : l.body })} />
        </label>
        <Field label="Betreff" maxLength={120} value={l.subject} onChange={(e) => setL({ ...l, subject: e.target.value })} error={failure?.fields.subject} />
        <Field label="Vorschauzeile (freiwillig)" maxLength={160} value={l.preheader} onChange={(e) => setL({ ...l, preheader: e.target.value })} />
        <fieldset className="check-grid">
          <legend className="field-label">Empfängergruppen</legend>
          {(Object.keys(NEWSLETTER_TOPICS) as NewsletterTopic[]).map((t) => (
            <label key={t}>
              <input type="checkbox" checked={l.topics.includes(t)} onChange={(e) => setL({ ...l, topics: e.target.checked ? [...l.topics, t] : l.topics.filter((x) => x !== t) })} />
              {NEWSLETTER_TOPICS[t].label}
            </label>
          ))}
        </fieldset>
        <label className="field">
          <span className="field-label">Text</span>
          <textarea className="input input--area" style={{ minHeight: 260 }} maxLength={20_000} value={l.body} onChange={(e) => setL({ ...l, body: e.target.value })} />
          <span className="hint">Leerzeile = neuer Absatz. „# “ am Anfang = Überschrift, „- “ = Liste, [Text](https://…) = Link. Abmeldelink und Impressum kommen von selbst dazu.</span>
        </label>
        <Problem failure={failure} />
        <div className="row-end">
          <Button type="button" disabled={value.subject.length < 3 || !l.topics.length} onClick={() => setPreview(true)}>
            Vorschau
          </Button>
          <Button variant="primary" type="submit" disabled={busy || value.subject.length < 3 || !l.topics.length}>
            Speichern
          </Button>
        </div>
        {row?.status === 'review' && <p className="hint">Nach einer Änderung muss die Ausgabe neu zur Freigabe vorgelegt werden.</p>}
      </form>
    </Sheet>
  );
}

function Release({ row, onClose }: { row: LetterRow; onClose: () => void }) {
  const [when, setWhen] = useState('');
  const [busy, setBusy] = useState(false);
  const at = when ? new Date(when).getTime() : undefined;
  const go = async (approve: boolean) => {
    setBusy(true);
    const done = await desk.releaseLetter(row.id, { approve, sendAt: approve ? at : undefined });
    setBusy(false);
    if (done) {
      toast(approve ? 'Freigegeben' : 'Zurück an die Redaktion', 'positive');
      onClose();
    }
  };
  return (
    <Sheet open onClose={onClose} title="Prüfen und freigeben" size="lg">
      <Preview letter={{ subject: row.subject, preheader: row.preheader, template: row.template, body: row.body, topics: row.topics }} />
      <Field label="Versand am (leer = sofort)" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
      <div className="row-end">
        <Button disabled={busy} onClick={() => void go(false)}>
          Zurückgeben
        </Button>
        <Button variant="primary" disabled={busy || (at !== undefined && !(at > Date.now()))} onClick={() => void go(true)}>
          {at ? 'Versand planen' : 'Jetzt versenden'}
        </Button>
      </div>
    </Sheet>
  );
}

/** Short notice inside ONYVIQ. Separate from the newsletter: it sends no mail. */
export function AnnounceDesk() {
  const { data, state, reload } = useList(desk.announcements);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState<'all' | 'team'>('team');
  const [sure, setSure] = useState(false);
  return (
    <div className="desk">
      <p className="hint">Eine Ankündigung erscheint bei allen in den Mitteilungen. Sie verschickt keine E-Mail.</p>
      <form className="reg-form" onSubmit={(e) => (e.preventDefault(), setSure(true))}>
        <Field label="Titel" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} />
        <label className="field">
          <span className="field-label">Text</span>
          <textarea className="input input--area" maxLength={300} value={body} onChange={(e) => setBody(e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">Empfänger</span>
          <Pick label="Empfänger" value={audience} options={[['team', 'Nur das Team'], ['all', 'Alle Mitglieder']]} onChange={setAudience} />
        </label>
        <Button variant="primary" type="submit" icon={<AdsIcon size={16} />} disabled={title.trim().length < 3 || body.trim().length < 10}>
          Veröffentlichen
        </Button>
      </form>
      {state}
      <ul className="cards">
        {data?.map((a) => (
          <li key={a.id} className="sanction">
            <h2>{a.title}</h2>
            <p>{a.body}</p>
            <p className="hint num">
              {a.audience === 'all' ? 'An alle' : 'An das Team'} · {dateTime(a.at)}
            </p>
          </li>
        ))}
      </ul>
      {sure && (
        <Sheet open onClose={() => setSure(false)} kind="dialog" size="sm" title="Ankündigung veröffentlichen?" subtitle={audience === 'all' ? 'Alle Mitglieder bekommen sie sofort. Sie lässt sich nicht zurückholen.' : 'Alle im Team bekommen sie sofort.'}>
          <p>
            <strong>{title}</strong>
          </p>
          <p>{body}</p>
          <Button
            variant="primary"
            block
            onClick={async () => {
              const done = await desk.announce({ title: title.trim(), body: body.trim(), audience });
              setSure(false);
              if (!done) return;
              toast('Veröffentlicht', 'positive');
              setTitle('');
              setBody('');
              await reload();
            }}
          >
            Veröffentlichen
          </Button>
        </Sheet>
      )}
    </div>
  );
}
