import { useState } from 'react';
import { ModBotIcon } from '../../../design/icons';
import { Plus } from '../../../design/icons/more';
import { ALWAYS_ON, COMMANDS } from '../../../domain/commands';
import { KNOWLEDGE, KNOWLEDGE_AREAS, type ArticleChange, type KnowledgeArea } from '../../../domain/knowledge';
import { RULES, RULE_IDS, STEPS, type ModbotSettings, type RuleId, type Step } from '../../../domain/modRules';
import { toast } from '../../../state/core';
import { ui } from '../../../state/ui';
import { navigate } from '../../../app/router';
import { Button, Chip, EmptyState, Toggle } from '../../../design/components/primitives';
import { Sheet } from '../../../design/components/Sheet';
import { team, type ModbotDesk as Desk, type Signal } from '../councilCompanion';
import { Nick, ReasonSheet, useList } from './councilParts';
import { useDesk } from './councilMail';
import { num } from './deskParts';
import { dateTime, Field } from './form';
import { ago, Tabs } from './mineParts';

type View = 'queue' | 'rooms' | 'rules' | 'knowledge' | 'use';

/** ModBOT for the team: what it noticed, where it is there, how it works, and what it says. */
export function ModbotDesk() {
  const { data, state, reload } = useList(team.modbot);
  const [view, setView] = useState<View>('queue');
  useDesk(reload);
  if (!data) return state;
  return (
    <div className="desk">
      {data.manage && (
        <Tabs
          label="ModBOT"
          value={view}
          onChange={setView}
          options={[
            { value: 'queue', label: 'Hinweise', count: data.queue.length },
            { value: 'rooms', label: 'Räume' },
            { value: 'rules', label: 'Regeln' },
            { value: 'knowledge', label: 'Wissen' },
            { value: 'use', label: 'Nutzung' },
          ]}
        />
      )}
      {view === 'queue' ? <Queue d={data} reload={reload} /> : view === 'rooms' ? <Rooms d={data} reload={reload} /> : view === 'rules' ? <Rules key={JSON.stringify(data.settings)} d={data} reload={reload} /> : view === 'knowledge' ? <Knowledge d={data} reload={reload} /> : <Use d={data} />}
    </div>
  );
}
interface Part {
  d: Desk;
  reload: () => Promise<void>;
}

function Queue({ d, reload }: Part) {
  const [open, setOpen] = useState<{ s: Signal; action: 'dismiss' | 'case' } | null>(null);
  return (
    <>
      <p className="hint">Hier steht, was den Regeln mehrfach aufgefallen ist, nur aus offenen Räumen. Du entscheidest: Entweder war es in Ordnung, oder es wird ein Fall wie jeder andere.</p>
      {!d.queue.length && (
        <EmptyState icon={<ModBotIcon size={24} />} title="Nichts zu prüfen">
          ModBOT hat keine Hinweise für das Team.
        </EmptyState>
      )}
      <ul className="entries">
        {d.queue.map((s) => (
          <li key={s.id} className="entry">
            <span className="entry__icon">
              <ModBotIcon size={22} />
            </span>
            <div>
              <h2>{RULES[s.rule].label}</h2>
              <span className="entry__meta">
                <button className="text-link" onClick={() => ui.openProfile(s.userId)}>
                  <Nick id={s.userId} />
                </button>
                <button className="text-link" onClick={() => navigate(s.roomId === 'global' ? '/global' : `/rooms/${s.roomId}`)}>
                  {s.room}
                </button>
                <span>{ago(s.at)}</span>
              </span>
            </div>
            <p>{s.text === null ? <em>Die Nachricht wurde inzwischen gelöscht.</em> : s.text}</p>
            <span className="entry__meta">
              <span>Warum: {s.detail}</span>
              <span>{s.earlier ? `${s.earlier} frühere Hinweise in 30 Tagen` : 'Kein früherer Hinweis in 30 Tagen'}</span>
            </span>
            <span className="entry__acts">
              <Button size="sm" onClick={() => setOpen({ s, action: 'dismiss' })}>
                War in Ordnung
              </Button>
              <Button size="sm" onClick={() => setOpen({ s, action: 'case' })}>
                Als Fall prüfen
              </Button>
            </span>
          </li>
        ))}
      </ul>
      {open && (
        <ReasonSheet
          title={open.action === 'case' ? 'Als Fall prüfen' : 'Hinweis verwerfen'}
          action={open.action === 'case' ? 'Fall anlegen' : 'Verwerfen'}
          onSubmit={async (r) => {
            const done = await team.signal(open.s.id, open.action, r);
            if (done?.number) toast(`Fall ${done.number} angelegt`, 'positive', { label: 'Öffnen', run: () => navigate('/council/cases') });
            await reload();
            return !!done;
          }}
          onClose={() => setOpen(null)}
        >
          <p className="hint">{open.action === 'case' ? 'Danach gilt der übliche Weg: übernehmen, prüfen, entscheiden, begründen.' : 'Für die Person hat das keine Folgen.'}</p>
        </ReasonSheet>
      )}
    </>
  );
}

const optional = COMMANDS.filter((c) => !ALWAYS_ON.includes(c.id));

function Rooms({ d, reload }: Part) {
  const [open, setOpen] = useState<Desk['rooms'][number] | null>(null);
  const save = async (r: Desk['rooms'][number]) => {
    if (await team.modbotRoom(r.id, r)) {
      toast('Gespeichert');
      setOpen(null);
      await reload();
    }
  };
  return (
    <>
      <p className="hint">In geschützten Räumen und privaten Gesprächen prüft ModBOT nie etwas. Hilfe, Melden, Stummschalten und Blockieren bleiben überall erreichbar.</p>
      <ul className="lines">
        {d.rooms.map((r) => (
          <li key={r.id}>
            <button className="line" onClick={() => setOpen(r)}>
              <span className="line__text">
                <strong>{r.name}</strong>
                <small>{!r.active ? 'Ohne ModBOT' : [r.hints ? 'Mit Hinweisen' : 'Nur Hilfe, keine Hinweise', r.off.length && `${r.off.length} Befehle aus`].filter(Boolean).join(' · ')}</small>
              </span>
              <span className={`mark ${r.active ? '' : 'mark--off'}`}>{r.active ? 'An' : 'Aus'}</span>
            </button>
          </li>
        ))}
      </ul>
      {open && (
        <Sheet open onClose={() => setOpen(null)} title={open.name} size="sm">
          <Toggle id="mb-active" checked={open.active} onChange={(active) => setOpen({ ...open, active })} label="ModBOT in diesem Raum" />
          <Toggle id="mb-hints" checked={open.hints && open.active} onChange={(hints) => setOpen({ ...open, hints })} label="Nachrichten nach Regeln prüfen" description="Aus: ModBOT hilft nur, wenn jemand fragt." />
          <span className="field-label">Befehle in diesem Raum</span>
          <CommandChips off={open.off} onChange={(off) => setOpen({ ...open, off })} />
          <Button variant="primary" block onClick={() => void save(open)}>
            Speichern
          </Button>
        </Sheet>
      )}
    </>
  );
}

const CommandChips = ({ off, onChange }: { off: string[]; onChange: (off: string[]) => void }) => (
  <div className="chips">
    {optional.map((c) => (
      <Chip key={c.id} selected={!off.includes(c.id)} onClick={() => onChange(off.includes(c.id) ? off.filter((x) => x !== c.id) : [...off, c.id])}>
        /{c.name}
      </Chip>
    ))}
  </div>
);

const NUMBERS: { key: 'floodCount' | 'floodSeconds' | 'repeatCount' | 'repeatMinutes' | 'windowMinutes' | 'remindAt' | 'pauseAt' | 'handoverAt'; label: string; min: number; max: number }[] = [
  { key: 'floodCount', label: 'Viele Nachrichten: ab', min: 4, max: 30 },
  { key: 'floodSeconds', label: 'innerhalb von Sekunden', min: 5, max: 120 },
  { key: 'repeatCount', label: 'Gleiche Nachricht: ab', min: 2, max: 10 },
  { key: 'repeatMinutes', label: 'innerhalb von Minuten', min: 1, max: 60 },
  { key: 'remindAt', label: 'Erinnerung an Regeln ab Hinweis', min: 2, max: 20 },
  { key: 'pauseAt', label: 'Pause empfehlen ab Hinweis', min: 3, max: 30 },
  { key: 'handoverAt', label: 'An Menschen übergeben ab Hinweis', min: 4, max: 40 },
  { key: 'windowMinutes', label: 'Hinweise zählen für Minuten', min: 5, max: 240 },
];
const WORDS: { key: 'insults' | 'threats' | 'safeDomains'; label: string; hint: string }[] = [
  { key: 'insults', label: 'Verletzende Ausdrücke', hint: 'Zählen nur, wenn sie an eine Person gerichtet sind. Einer pro Zeile.' },
  { key: 'threats', label: 'Mögliche Drohungen', hint: 'Gehen sofort an Menschen. Eine Wendung pro Zeile.' },
  { key: 'safeDomains', label: 'Vertraute Adressen', hint: 'Links dorthin fallen nie auf. Eine pro Zeile.' },
];

function Rules({ d, reload }: Part) {
  const [s, setS] = useState<ModbotSettings>(d.settings);
  const [lists, setLists] = useState(() => Object.fromEntries(WORDS.map((w) => [w.key, d.settings[w.key].join('\n')])) as Record<(typeof WORDS)[number]['key'], string>);
  const [asking, setAsking] = useState(false);
  const lines = (t: string) => t.split('\n').map((x) => x.trim()).filter(Boolean);
  const ordered = s.remindAt < s.pauseAt && s.pauseAt < s.handoverAt;
  return (
    <>
      <Toggle id="mb-all" checked={s.active} onChange={(active) => setS({ ...s, active })} label="Regeln anwenden" description="Aus: keine Hinweise in allen Räumen. Hilfe und Schutz bleiben." />
      <h3 className="field-label">Worauf ModBOT achtet</h3>
      {RULE_IDS.map((r) => (
        <Toggle key={r} id={`mb-rule-${r}`} checked={s.rules[r]} onChange={(v) => setS({ ...s, rules: { ...s.rules, [r]: v } })} label={RULES[r].label} description={RULES[r].text} />
      ))}
      <h3 className="field-label">Schwellen und Stufen</h3>
      <div className="two">
        {NUMBERS.map((n) => (
          <Field key={n.key} label={n.label} type="number" min={n.min} max={n.max} value={s[n.key]} onChange={(e) => setS({ ...s, [n.key]: Number(e.target.value) })} error={s[n.key] < n.min || s[n.key] > n.max ? `${n.min} bis ${n.max}` : undefined} />
        ))}
      </div>
      {!ordered && <p className="hint is-error">Erinnerung, Pause und Übergabe müssen aufeinander folgen.</p>}
      <ol className="ranks ranks--steps">
        {(Object.keys(STEPS) as unknown as Step[]).map((k) => (
          <li key={k}>
            <b className="num">{k}</b>
            <span>{STEPS[k]}</span>
          </li>
        ))}
        <li>
          <b className="num">5</b>
          <span>Maßnahme, nur durch einen Menschen und mit Begründung</span>
        </li>
      </ol>
      {WORDS.map((w) => (
        <label key={w.key} className="field">
          <span className="field-label">{w.label}</span>
          <textarea className="input input--area" rows={5} value={lists[w.key]} onChange={(e) => setLists({ ...lists, [w.key]: e.target.value })} />
          <span className="hint">{w.hint}</span>
        </label>
      ))}
      <h3 className="field-label">Befehle in allen Räumen</h3>
      <CommandChips off={s.commandsOff} onChange={(commandsOff) => setS({ ...s, commandsOff })} />
      <Button variant="primary" block disabled={!ordered || NUMBERS.some((n) => s[n.key] < n.min || s[n.key] > n.max)} onClick={() => setAsking(true)}>
        Einstellungen speichern
      </Button>
      {asking && (
        <ReasonSheet
          title="Regeln von ModBOT ändern"
          action="Speichern"
          onClose={() => setAsking(false)}
          onSubmit={async (r) => {
            const done = await team.saveModbot({ ...s, insults: lines(lists.insults), threats: lines(lists.threats), safeDomains: lines(lists.safeDomains) }, r);
            if (done) {
              toast('Gilt ab sofort', 'positive');
              await reload();
            }
            return done;
          }}
        />
      )}
    </>
  );
}

type Draft = ArticleChange & { fresh?: boolean; built?: boolean; changed?: boolean };
const slug = (s: string) => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50);

function Knowledge({ d, reload }: Part) {
  const [edit, setEdit] = useState<Draft | null>(null);
  const own = new Map(d.articles.map((a) => [a.id, a]));
  const all: (Draft & { version?: number })[] = [
    ...KNOWLEDGE.map((k) => ({ ...(own.get(k.id) ?? { id: k.id, area: k.area, title: k.title, body: k.body, words: k.words, route: k.route ?? '', hidden: false }), built: true, changed: own.has(k.id) })),
    ...d.articles.filter((a) => !KNOWLEDGE.some((k) => k.id === a.id)),
  ];
  return (
    <>
      <p className="hint">Antworten, die ModBOT findet. Die Suche läuft auf dem Gerät der Mitglieder; ihre Fragen erreichen den Server nicht. Jede Änderung bleibt als Version erhalten.</p>
      <Button size="sm" icon={<Plus size={15} />} onClick={() => setEdit({ id: '', area: 'start', title: '', body: '', words: '', route: '', hidden: false, fresh: true })}>
        Neue Antwort
      </Button>
      {(Object.keys(KNOWLEDGE_AREAS) as KnowledgeArea[]).map((area) => {
        const list = all.filter((a) => a.area === area);
        return list.length ? (
          <div key={area}>
            <h3 className="field-label">{KNOWLEDGE_AREAS[area]}</h3>
            <ul className="lines">
              {list.map((a) => (
                <li key={a.id}>
                  <button className="line" onClick={() => setEdit(a)}>
                    <span className="line__text">
                      <strong>{a.title}</strong>
                    </span>
                    {a.hidden ? <span className="mark mark--off">Ausgeblendet</span> : a.changed ? <span className="mark">Angepasst, Version {a.version}</span> : !a.built ? <span className="mark">Eigene, Version {a.version}</span> : null}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null;
      })}
      {edit && <ArticleSheet a={edit} taken={all.map((x) => x.id)} onClose={() => setEdit(null)} onSaved={reload} />}
    </>
  );
}

function ArticleSheet({ a: first, taken, onClose, onSaved }: { a: Draft; taken: string[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const [a, setA] = useState(first);
  const [busy, setBusy] = useState(false);
  const old = useList(async () => (first.fresh || (first.built && !first.changed) ? [] : await team.versions(first.id)));
  const id = first.fresh ? slug(a.title) : first.id;
  const clash = !!first.fresh && taken.includes(id);
  const go = async (what: Promise<boolean>, said: string) => {
    setBusy(true);
    if (await what) {
      toast(said, 'positive');
      await onSaved();
      onClose();
    }
    setBusy(false);
  };
  return (
    <Sheet open onClose={onClose} title={first.fresh ? 'Neue Antwort' : 'Antwort bearbeiten'} size="lg">
      <form
        className="reg-form"
        onSubmit={(e) => {
          e.preventDefault();
          void go(team.saveArticle({ ...a, id }), 'Gespeichert');
        }}
      >
        <Field label="Frage oder Titel" maxLength={80} value={a.title} onChange={(e) => setA({ ...a, title: e.target.value })} error={clash ? 'Eine Antwort mit diesem Titel gibt es schon.' : undefined} />
        <label className="field">
          <span className="field-label">Antwort</span>
          <textarea className="input input--area" rows={7} maxLength={2000} value={a.body} onChange={(e) => setA({ ...a, body: e.target.value })} />
        </label>
        <Field label="Weitere Suchwörter" maxLength={300} value={a.words} onChange={(e) => setA({ ...a, words: e.target.value })} hint="Wörter, mit denen Menschen danach fragen, durch Leerzeichen getrennt." />
        <div className="two">
          {!first.built && (
            <label className="field">
              <span className="field-label">Bereich</span>
              <select className="input" value={a.area} onChange={(e) => setA({ ...a, area: e.target.value })}>
                {Object.entries(KNOWLEDGE_AREAS).map(([k, name]) => (
                  <option key={k} value={k}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Field label="Führt zu (freiwillig)" placeholder="/rooms" maxLength={61} value={a.route} onChange={(e) => setA({ ...a, route: e.target.value })} />
        </div>
        <Toggle id="kn-hidden" checked={!a.hidden} onChange={(v) => setA({ ...a, hidden: !v })} label="Für Mitglieder sichtbar" />
        <Button variant="primary" block type="submit" disabled={busy || clash || id.length < 2 || a.title.trim().length < 3 || a.body.trim().length < 10}>
          Speichern
        </Button>
        {(first.changed || (!first.built && !first.fresh)) && (
          <Button type="button" variant="ghost" className="btn--danger-text" disabled={busy} onClick={() => void go(team.dropArticle(first.id), first.built ? 'Mitgelieferte Fassung gilt wieder' : 'Gelöscht')}>
            {first.built ? 'Mitgelieferte Fassung wiederherstellen' : 'Löschen'}
          </Button>
        )}
      </form>
      {!!old.data?.length && (
        <>
          <h3 className="field-label">Versionen</h3>
          <ul className="lines">
            {old.data.map((v) => (
              <li key={v.version} className="line">
                <span className="line__text">
                  <strong>
                    Version {v.version}: {v.title}
                  </strong>
                  <small>
                    {v.by}, {dateTime(v.at)}
                  </small>
                </span>
                <Button size="sm" variant="ghost" onClick={() => setA({ ...a, title: v.title, body: v.body, words: v.words, route: v.route, hidden: v.hidden })}>
                  Übernehmen
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Sheet>
  );
}

const USE_LABEL: Record<string, string> = { open: 'Geöffnet', command: 'Befehle', help: 'Gelesene Antworten', missed: 'Suchen ohne Treffer', went: 'Weitergeleitet nach', left: 'Meldung abgebrochen bei', quiet: 'Ruhemodus genutzt', hint: 'Hinweise nach Regel', handover: 'An den Council übergeben' };
const KEY_LABEL: Record<string, string> = { global: 'Global Chat', room: 'Raum', private: 'Privat', profile: 'Profil', mein: 'Mein ONYVIQ', council: 'Council', other: 'Andere Seite', subject: 'Auswahl', reason: 'Grund', details: 'Angaben', confirm: 'Bestätigung' };
function Use({ d }: { d: Desk }) {
  const kinds = [...new Set(d.use.map((u) => u.kind))].sort((a, b) => Object.keys(USE_LABEL).indexOf(a) - Object.keys(USE_LABEL).indexOf(b));
  const name = (kind: string, key: string) => (kind === 'command' ? `/${COMMANDS.find((c) => c.id === key)?.name ?? key}` : kind === 'help' ? (KNOWLEDGE.find((k) => k.id === key)?.title ?? d.articles.find((k) => k.id === key)?.title ?? key) : (RULES[key as RuleId]?.label ?? KEY_LABEL[key] ?? key));
  return (
    <>
      <p className="hint">Summen der letzten 30 Tage, ohne Bezug zu Personen und ohne den Wortlaut von Fragen.</p>
      {!d.use.length && <EmptyState title="Noch keine Zahlen" />}
      {kinds.map((k) => {
        const list = d.use.filter((u) => u.kind === k);
        const max = Math.max(...list.map((u) => u.n));
        return (
          <div key={k} className="use">
            <h3 className="field-label">
              {USE_LABEL[k] ?? k} <span className="num muted">{num(list.reduce((s, u) => s + u.n, 0))}</span>
            </h3>
            {list[0]!.key && (
              <ul className="use__bars">
                {list.slice(0, 10).map((u) => (
                  <li key={u.key}>
                    <span>{name(k, u.key)}</span>
                    <i style={{ ['--w' as string]: u.n / max }} aria-hidden="true" />
                    <b className="num">{num(u.n)}</b>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </>
  );
}
