import { Suspense, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Book, ChevronLeft, ChevronRight, MineIcon, ModBotIcon, RoomsIcon, Search, X, type Icon } from '../../design/icons';
import { ArrowRight, BugIcon, Clipboard, Download, Flag, IdeaIcon, Lock, Minus, QuietIcon, Scroll, ShieldBan, ShieldCheck, SupportIcon, VolumeX } from '../../design/icons/more';
import { KNOWLEDGE_AREAS, mergeKnowledge, searchKnowledge, type Article, type KnowledgeArea } from '../../domain/knowledge';
import { REPORT_OBJECT, REPORT_STATE, type OwnReport } from '../../domain/modbot';
import { REPORT_CATEGORIES, type Id } from '../../domain/types';
import { countModbot, myReports, toggleBlock } from '#adapter/later';
import { BotFeedback } from '#adapter/ui';
import { useRoute } from '../../app/router';
import { useOverlayHistory } from '../../design/components/Sheet';
import { Avatar, Button, IconButton } from '../../design/components/primitives';
import { GLOBAL_ROOM_ID, dmChannel, roomById, toggleMute, useApp, useQuiet } from '../../state/store';
import { ui, useUi, type ReportTarget } from '../../state/ui';
import { CommunityRules } from '../identity/CommunityRules';
import { PersonPicker, ReportFlow } from './Report';
import { QuietForm } from './Quiet';
import { leave, moduleOn, needInfo, pathOn, useBot } from './run';
import './modbot.css';

/** The demo has no server and therefore no feedback. */
const FeedbackForms = BotFeedback as typeof BotFeedback | null;

type Tab = 'help' | 'protection' | 'feedback';
type View =
  | { v: 'home' }
  | { v: 'article'; id: string }
  | { v: 'report'; target?: ReportTarget }
  | { v: 'person'; act: 'mute' | 'block'; id?: Id }
  | { v: 'quiet' }
  | { v: 'rules' }
  | { v: 'reports' }
  | { v: 'ticket' | 'moderation' | 'idea' | 'bug' | 'mine' };
const TITLE: Record<View['v'], string> = { home: 'ModBOT', article: 'Hilfe', report: 'Melden', person: 'Schutz', quiet: 'Ruhemodus', rules: 'Regeln', reports: 'Meine Meldungen', ticket: 'Dem Team schreiben', moderation: 'Moderation fragen', idea: 'Idee', bug: 'Fehler melden', mine: 'Meine Anliegen' };

type Place = 'global' | 'room' | 'private' | 'profile' | 'mein' | 'council' | 'other';
/** Where somebody is decides what is offered first. Nothing else about them does. */
function usePlace(): { place: Place; channelId?: Id } {
  const { parts } = useRoute();
  const [section = 'global', detail] = parts;
  const rooms = useApp((s) => s.rooms);
  if (section === 'global') return { place: 'global', channelId: GLOBAL_ROOM_ID };
  if (section === 'rooms' && detail && rooms.some((r) => r.id === detail)) return { place: 'room', channelId: detail };
  if (section === 'private' && detail) return { place: 'private', channelId: dmChannel(detail) };
  if (section === 'profile' || section === 'fortschritt') return { place: 'profile' };
  return { place: section === 'mein' ? 'mein' : section === 'council' ? 'council' : 'other' };
}
const FIRST: Record<Place, string[]> = {
  global: ['los', 'schreiben', 'erwaehnen', 'bot-hinweis'],
  room: ['beitreten', 'regeln', 'raumvorschlag', 'geschuetzt'],
  private: ['privat', 'stumm-block', 'melden', 'bilder'],
  profile: ['rang', 'aussehen', 'nick', 'daten'],
  mein: ['mein', 'ruhe', 'push', 'rang'],
  council: ['bot-hinweis', 'melden', 'regeln', 'team'],
  other: ['los', 'raeume', 'mein', 'team'],
};
const WHERE: Record<Place, string> = { global: 'Global Chat', room: '', private: 'Privates Gespräch', profile: 'Profil', mein: 'Mein ONYVIQ', council: 'Council', other: 'ONYVIQ' };

/**
 * ModBOT: a private window beside the chat. The chat stays in view and keeps running, a draft stays where
 * it is, and nothing from here is ever a message. Made small, it keeps everything that was begun.
 */
export function ModBot() {
  const state = useUi((s) => s.bot);
  const ask = useUi((s) => s.botAsk);
  const report = useUi((s) => s.report);
  const [stack, setStack] = useState<View[]>([{ v: 'home' }]);
  const [tab, setTab] = useState<Tab>('help');
  const [question, setQuestion] = useState('');
  const { place, channelId } = usePlace();
  const id = useId();
  const box = useRef<HTMLElement>(null);
  const before = useRef<HTMLElement | null>(null);
  const view = stack.at(-1)!;
  const go = (v: View) => setStack((s) => [...s, v]);
  const back = () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));
  const home = () => setStack([{ v: 'home' }]);
  const open = state === 'open';
  const phone = useNarrow();

  useEffect(() => void needInfo(), []);
  useEffect(() => {
    if (!open) return;
    countModbot('open', place);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // From a command, a menu or a button.
  useEffect(() => {
    if (!ask) return;
    const to = (t: Tab, v?: View) => (setTab(t), setStack(v ? [{ v: 'home' }, v] : [{ v: 'home' }]));
    switch (ask.command) {
      case 'hilfe': setQuestion(ask.rest ?? ''); to('help'); break;
      case 'melden': to('protection', { v: 'report', target: ask.personId ? { subjectId: ask.personId, channelId: ask.channelId } : undefined }); break;
      case 'stumm': to('protection', { v: 'person', act: 'mute', id: ask.personId }); break;
      case 'blockieren': to('protection', { v: 'person', act: 'block', id: ask.personId }); break;
      case 'ruhe': to('protection', { v: 'quiet' }); break;
      case 'regeln': to('protection', { v: 'rules' }); break;
      case 'support': to('feedback', { v: 'ticket' }); break;
      case 'idee': to('feedback', { v: 'idea' }); break;
      case 'bug': to('feedback', { v: 'bug' }); break;
      default: if (ask.rest) setQuestion(ask.rest); if (ask.rest) to('help');
    }
  }, [ask]);
  // "Melden" anywhere in the app ends up here, with what it is about.
  useEffect(() => {
    if (!report) return;
    setTab('protection');
    setStack([{ v: 'home' }, { v: 'report', target: report }]);
    ui.setBot('open');
    ui.closeReport();
  }, [report]);

  // Focus goes in and comes back, but it is never held: the chat stays usable.
  useEffect(() => {
    if (!open) return;
    before.current = document.activeElement as HTMLElement | null;
    const el = box.current;
    requestAnimationFrame(() => el?.focus({ preventScroll: true }));
    return () => {
      if (el?.contains(document.activeElement) || document.activeElement === document.body) before.current?.focus?.({ preventScroll: true });
    };
  }, [open]);
  useEffect(() => {
    if (open) box.current?.querySelector('.bot__body')?.scrollTo(0, 0);
  }, [stack, open]);

  const started = stack.length > 1 && ['report', 'ticket', 'moderation', 'idea', 'bug'].includes(view.v);
  const close = () => ui.setBot('closed');
  // The system's way back: one view back, then away. What was begun is kept small instead of lost.
  useOverlayHistory(id, open && phone, () => ui.setBot(started ? 'small' : 'closed'));

  if (state === 'closed') return null;
  return (
    <>
      {state === 'small' && (
        <button className="bot-pill" onClick={() => ui.setBot('open')} aria-label={started ? `ModBOT öffnen, ${TITLE[view.v]} fortsetzen` : 'ModBOT öffnen'}>
          <ModBotIcon size={20} aria-hidden="true" />
          {started && <span>{TITLE[view.v]}</span>}
        </button>
      )}
      <section
        ref={box}
        className="bot"
        hidden={!open}
        role="dialog"
        aria-modal="false"
        aria-labelledby={`${id}-t`}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || e.defaultPrevented) return;
          e.stopPropagation();
          if (stack.length > 1 && !started) back();
          else ui.setBot(started ? 'small' : 'closed');
        }}
      >
        <header className="bot__head">
          {stack.length > 1 ? <IconButton size="sm" label="Zurück" icon={<ChevronLeft size={20} />} onClick={back} /> : <ModBotIcon className="bot__mark" size={26} aria-hidden="true" />}
          <div className="bot__titles">
            <h2 id={`${id}-t`}>{TITLE[view.v]}</h2>
            <p>
              <Lock size={11} aria-hidden="true" /> Nur für dich sichtbar
            </p>
          </div>
          <IconButton size="sm" label="Verkleinern" icon={<Minus size={18} />} onClick={() => ui.setBot('small')} />
          <IconButton size="sm" label="ModBOT schließen" icon={<X size={18} />} onClick={() => (home(), close())} />
        </header>
        {view.v === 'home' && (
          <div className="bot__tabs" role="tablist" aria-label="Bereiche">
            {(
              [
                ['help', 'Hilfe'],
                ['protection', 'Schutz'],
                ['feedback', 'Feedback'],
              ] as [Tab, string][]
            )
              .filter(([t]) => t !== 'feedback' || FeedbackForms)
              .map(([t, label]) => (
                <button
                  key={t}
                  role="tab"
                  aria-selected={tab === t}
                  tabIndex={tab === t ? 0 : -1}
                  onClick={() => setTab(t)}
                  onKeyDown={(e) => {
                    const next = e.key === 'ArrowRight' ? e.currentTarget.nextElementSibling : e.key === 'ArrowLeft' ? e.currentTarget.previousElementSibling : null;
                    if (!next) return;
                    (next as HTMLElement).focus();
                    (next as HTMLElement).click();
                  }}
                >
                  {label}
                </button>
              ))}
          </div>
        )}
        <div className="bot__body">
          {view.v === 'home' && tab === 'help' && <Help place={place} channelId={channelId} question={question} setQuestion={setQuestion} go={go} />}
          {view.v === 'home' && tab === 'protection' && <Protection place={place} channelId={channelId} go={go} />}
          {view.v === 'home' && tab === 'feedback' && <Feedback go={go} />}
          {view.v === 'article' && <ArticleView id={view.id} />}
          {view.v === 'report' && <ReportFlow key={JSON.stringify(view.target ?? 0)} target={view.target} channelId={channelId} onClose={() => (home(), close())} />}
          {view.v === 'person' && <PersonAct act={view.act} id={view.id} channelId={channelId} onDone={home} />}
          {view.v === 'quiet' && <QuietForm channelId={channelId} onDone={home} />}
          {view.v === 'rules' && <Rules channelId={channelId} />}
          {view.v === 'reports' && <Reports />}
          {FeedbackForms && ['ticket', 'moderation', 'idea', 'bug', 'mine'].includes(view.v) && (
            <Suspense fallback={null}>
              <FeedbackForms what={view.v as 'ticket'} onDone={home} onLeave={leave} />
            </Suspense>
          )}
        </div>
      </section>
    </>
  );
}

function useNarrow() {
  const [on, setOn] = useState(() => matchMedia('(max-width: 899px)').matches);
  useEffect(() => {
    const q = matchMedia('(max-width: 899px)');
    const f = () => setOn(q.matches);
    q.addEventListener('change', f);
    return () => q.removeEventListener('change', f);
  }, []);
  return on;
}

function Row({ icon: I, label, text, onClick, danger }: { icon: Icon; label: string; text?: string; onClick: () => void; danger?: boolean }) {
  return (
    <li>
      <button className={`menu__item ${danger ? 'menu__item--danger' : ''}`} onClick={onClick}>
        <I size={20} aria-hidden="true" />
        <span>
          {label}
          {text && <small className="menu__sub">{text}</small>}
        </span>
        <ChevronRight className="bot-go" size={16} aria-hidden="true" />
      </button>
    </li>
  );
}

/* -------------------------------------------------------------------- help */

function useArticles() {
  const info = useBot((s) => s.info);
  const features = useApp((s) => s.features);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => mergeKnowledge(info.articles).filter((a) => moduleOn(a.module)), [info, features]);
}

function Help({ place, channelId, question, setQuestion, go }: { place: Place; channelId?: Id; question: string; setQuestion: (q: string) => void; go: (v: View) => void }) {
  const articles = useArticles();
  const [all, setAll] = useState(false);
  const room = useApp((s) => (place === 'room' && channelId ? roomById(channelId, s)?.name : undefined));
  const asked = question.trim();
  const hits = useMemo(() => (asked.length >= 2 ? searchKnowledge(asked, articles) : []), [asked, articles]);
  const missed = asked.length >= 4 && !hits.length;
  useEffect(() => {
    if (!missed) return;
    const t = setTimeout(() => countModbot('missed'), 2500);
    return () => clearTimeout(t);
  }, [missed, asked]);
  const show = (a: Article) => (countModbot('help', a.id), go({ v: 'article', id: a.id }));
  const first = FIRST[place].map((x) => articles.find((a) => a.id === x)).filter((a): a is Article => !!a);
  const list = (items: Article[]) => (
    <ul className="menu">
      {items.map((a) => (
        <Row key={a.id} icon={Book} label={a.title} onClick={() => show(a)} />
      ))}
    </ul>
  );
  return (
    <div className="bot-block">
      <label className="bot-search">
        <Search size={18} aria-hidden="true" />
        <span className="sr-only">Frage stellen</span>
        <input type="search" value={question} maxLength={120} placeholder="Was möchtest du wissen?" enterKeyHint="search" onChange={(e) => setQuestion(e.target.value)} />
      </label>
      {asked.length >= 2 ? (
        <div aria-live="polite">
          {hits.length > 0 ? (
            <>
              <article className="bot-answer">
                <h3>{hits[0]!.title}</h3>
                <p>{hits[0]!.body}</p>
                <Way a={hits[0]!} />
              </article>
              {hits.length > 1 && <p className="bot-label">Passt vielleicht auch</p>}
              {list(hits.slice(1))}
            </>
          ) : (
            asked.length >= 4 && (
              <>
                <p>Dazu finde ich nichts. Versuch es mit einem anderen Wort oder frag das Team.</p>
                {FeedbackForms && moduleOn('support') && <ul className="menu">
                  <Row icon={SupportIcon} label="Dem Team schreiben" onClick={() => go({ v: 'ticket' })} />
                </ul>}
              </>
            )
          )}
          <p className="hint">Deine Frage bleibt auf diesem Gerät.</p>
        </div>
      ) : all ? (
        (Object.keys(KNOWLEDGE_AREAS) as KnowledgeArea[]).map((k) => {
          const items = articles.filter((a) => a.area === k);
          return items.length ? (
            <section key={k}>
              <h3 className="bot-label">{KNOWLEDGE_AREAS[k]}</h3>
              {list(items)}
            </section>
          ) : null;
        })
      ) : (
        <>
          <p className="bot-label">Passend hier: {room ?? WHERE[place]}</p>
          {list(first)}
          <p className="bot-label">Schnell hin</p>
          <ul className="menu">
            <Row icon={RoomsIcon} label="Räume finden" onClick={() => leave('/rooms')} />
            {place !== 'mein' && pathOn('/mein') && <Row icon={MineIcon} label="Mein ONYVIQ" onClick={() => leave('/mein')} />}
            <Row icon={Download} label="ONYVIQ installieren" onClick={() => ui.setInstallHelp(true)} />
          </ul>
          <button className="text-link bot-all" onClick={() => setAll(true)}>
            Alle {articles.length} Antworten ansehen
          </button>
        </>
      )}
    </div>
  );
}

function Way({ a }: { a: Article }) {
  if (!a.route || !pathOn(a.route)) return null;
  return (
    <Button size="sm" icon={<ArrowRight size={15} />} onClick={() => (countModbot('went', a.route), leave(a.route!))}>
      Dorthin
    </Button>
  );
}

function ArticleView({ id }: { id: string }) {
  const a = useArticles().find((x) => x.id === id);
  if (!a) return <p className="hint">Diese Antwort gibt es nicht mehr.</p>;
  return (
    <article className="bot-block bot-article">
      <h3>{a.title}</h3>
      <p>{a.body}</p>
      <Way a={a} />
    </article>
  );
}

/* -------------------------------------------------------------- protection */

function Protection({ place, channelId, go }: { place: Place; channelId?: Id; go: (v: View) => void }) {
  const quiet = useQuiet();
  const peer = useApp((s) => (place === 'private' ? Object.values(s.conversations).find((c) => dmChannel(c.id) === channelId)?.peerId : undefined));
  const nick = useApp((s) => (peer ? s.profiles[peer]?.nick : undefined));
  const muted = useApp((s) => !!peer && s.muted.includes(peer));
  const blocked = useApp((s) => !!peer && s.blocked.includes(peer));
  return (
    <div className="bot-block">
      <ul className="menu">
        <Row icon={Flag} label={nick ? `${nick} melden` : 'Etwas melden'} text="Vertraulich. Ein Mensch aus dem Team prüft es." onClick={() => go({ v: 'report', target: peer ? { subjectId: peer, channelId } : undefined })} />
        <Row icon={ShieldBan} label={nick ? (blocked ? `${nick} ist blockiert` : `${nick} blockieren`) : 'Jemanden blockieren'} text="Kein Kontakt mehr, in keine Richtung" onClick={() => go({ v: 'person', act: 'block', id: peer })} />
        <Row icon={VolumeX} label={nick ? (muted ? `${nick} ist stumm` : `${nick} stummschalten`) : 'Jemanden stummschalten'} text="Nur du siehst die Beiträge nicht mehr" onClick={() => go({ v: 'person', act: 'mute', id: peer })} />
        <Row icon={QuietIcon} label={quiet ? 'Ruhemodus läuft' : 'Ruhemodus'} text={quiet ? 'Ansehen oder beenden' : 'Eine Zeit lang weniger mitbekommen'} onClick={() => go({ v: 'quiet' })} />
      </ul>
      <ul className="menu">
        <Row icon={Scroll} label={place === 'room' || place === 'global' ? 'Regeln in diesem Chat' : 'Community-Regeln'} onClick={() => go({ v: 'rules' })} />
        {FeedbackForms && moduleOn('support') && <Row icon={SupportIcon} label="Moderation fragen" text="Zu einer Entscheidung oder einer Lage im Chat" onClick={() => go({ v: 'moderation' })} />}
        <Row icon={ShieldCheck} label="Privatsphäre einstellen" onClick={() => (leave('/profile'), jump('sec-privacy'))} />
        <Row icon={Clipboard} label="Meine Meldungen" onClick={() => go({ v: 'reports' })} />
      </ul>
      <p className="hint">
        Akute Gefahr: <a href="tel:112">112</a> oder <a href="tel:110">110</a>. Zum Reden rund um die Uhr: TelefonSeelsorge <a href="tel:08001110111">0800&nbsp;1110111</a>.
      </p>
    </div>
  );
}
/** The profile is loaded when it is opened, so look for its section for a moment. */
function jump(section: string, tries = 20) {
  const el = document.getElementById(section);
  if (el) el.closest('section')?.scrollIntoView({ block: 'start' });
  else if (tries) setTimeout(() => jump(section, tries - 1), 80);
}

function PersonAct({ act, id: first, channelId, onDone }: { act: 'mute' | 'block'; id?: Id; channelId?: Id; onDone: () => void }) {
  const [id, setId] = useState(first);
  const p = useApp((s) => (id ? s.profiles[id] : undefined));
  const on = useApp((s) => !!id && (act === 'mute' ? s.muted : s.blocked).includes(id));
  const [busy, setBusy] = useState(false);
  if (!id || !p) {
    return (
      <>
        <h3 className="bot-title">{act === 'mute' ? 'Wen möchtest du stummschalten?' : 'Wen möchtest du blockieren?'}</h3>
        <PersonPicker channelId={channelId} onPick={setId} />
      </>
    );
  }
  return (
    <div className="bot-block">
      <div className="bot-person">
        <Avatar profile={p} size={44} />
        <strong>{p.nick}</strong>
      </div>
      <p>
        {act === 'mute'
          ? 'Beiträge dieser Person erscheinen nur bei dir nicht mehr. Sie erfährt davon nichts.'
          : 'Ihr könnt euch nicht mehr schreiben, und du siehst keine Beiträge dieser Person mehr. Bestehende Gespräche enden.'}{' '}
        Du kannst das jederzeit im Profil ändern.
      </p>
      <Button
        variant={act === 'block' && !on ? 'danger' : 'primary'}
        block
        busy={busy}
        onClick={async () => {
          setBusy(true);
          await (act === 'mute' ? toggleMute(id) : toggleBlock(id));
          setBusy(false);
          onDone();
        }}
      >
        {act === 'mute' ? (on ? 'Wieder einblenden' : 'Stummschalten') : on ? 'Freigeben' : 'Blockieren'}
      </Button>
    </div>
  );
}

function Rules({ channelId }: { channelId?: Id }) {
  const room = useApp((s) => (channelId ? roomById(channelId, s) : undefined));
  const host = useApp((s) => (room?.hostId ? s.profiles[room.hostId] : undefined));
  const rooms = useApp((s) => s.rooms);
  const near = room?.topicId ? rooms.filter((r) => r.topicId === room.topicId && r.id !== room.id && r.status === 'active' && !r.gate).slice(0, 4) : [];
  return (
    <div className="bot-block">
      {room && room.rules.length > 0 && (
        <>
          <h3 className="bot-title">{room.name}</h3>
          <ul className="bot-rules">
            {room.rules.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </>
      )}
      {host && (
        <p>
          Ansprechperson im Raum:{' '}
          <button className="text-link" onClick={() => ui.openProfile(host.id)}>
            {host.nick}
          </button>
        </p>
      )}
      {near.length > 0 && (
        <>
          <p className="bot-label">Verwandte Räume</p>
          <ul className="menu">
            {near.map((r) => (
              <Row key={r.id} icon={RoomsIcon} label={r.name} onClick={() => leave(`/rooms/${r.id}`)} />
            ))}
          </ul>
        </>
      )}
      <h3 className="bot-label">Überall auf ONYVIQ</h3>
      <CommunityRules />
    </div>
  );
}

const day = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
function Reports() {
  const [list, setList] = useState<OwnReport[] | null>(null);
  useEffect(() => void myReports().then((l) => setList(l ?? [])), []);
  if (!list) return <p className="hint">Wird geladen …</p>;
  if (!list.length) return <p>Du hast noch nichts gemeldet.</p>;
  return (
    <ul className="bot-list">
      {list.map((r) => (
        <li key={r.number}>
          <strong>
            Nr. <span className="num">{r.number}</span> · {REPORT_OBJECT[r.what] ?? 'Meldung'}
          </strong>
          <span className={`bot-state bot-state--${r.state}`}>{REPORT_STATE[r.state]}</span>
          <small className="num">
            {REPORT_CATEGORIES.find((c) => c.id === r.category)?.label ?? 'Sonstiges'} · {day.format(r.doneAt ?? r.at)}
          </small>
        </li>
      ))}
      <li className="hint">Welche Maßnahme das Team getroffen hat, bleibt aus Rücksicht auf alle Beteiligten vertraulich.</li>
    </ul>
  );
}

/* ---------------------------------------------------------------- feedback */

function Feedback({ go }: { go: (v: View) => void }): ReactNode {
  return (
    <div className="bot-block">
      <ul className="menu">
        {moduleOn('wishes') && <Row icon={IdeaIcon} label="Idee vorschlagen" text="Für Funktionen und Verbesserungen" onClick={() => go({ v: 'idea' })} />}
        {moduleOn('wishes') && <Row icon={BugIcon} label="Fehler melden" text="Etwas funktioniert nicht richtig" onClick={() => go({ v: 'bug' })} />}
        {moduleOn('communities') && <Row icon={RoomsIcon} label="Raum vorschlagen" text="Mit Thema und kurzer Beschreibung" onClick={() => (ui.setApplying(true), leave('/rooms'))} />}
        {moduleOn('support') && <Row icon={SupportIcon} label="Dem Team schreiben" text="Persönliche Anfrage mit Antwort" onClick={() => go({ v: 'ticket' })} />}
      </ul>
      <ul className="menu">
        <Row icon={Clipboard} label="Meine Anliegen" text="Stand deiner Ideen und Anfragen" onClick={() => go({ v: 'mine' })} />
      </ul>
    </div>
  );
}
