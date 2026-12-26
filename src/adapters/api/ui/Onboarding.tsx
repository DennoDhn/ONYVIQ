import { useEffect, useMemo, useRef, useState } from 'react';
import { PrivateChat, RoomsIcon } from '../../../design/icons';
import { Chats, ShieldCheck } from '../../../design/icons/more';
import { INTERESTS } from '../../../domain/types';
import { recommend } from '../../../domain/rooms';
import { regionTopics, type UserRegion } from '../../../domain/regions';
import { useApp } from '../../../state/core';
import { useCommunities } from '../../../state/communities';
import { ui } from '../../../state/ui';
import { navigate } from '../../../app/router';
import { useInstall } from '../../../app/pwa';
import { Button, Chip, Section, Segmented, Toggle } from '../../../design/components/primitives';
import { Sheet } from '../../../design/components/Sheet';
import { INTEREST_LABEL, THEMES } from '../../../modules/identity/labels';
import { InstallGuide } from '../../../app/InstallGuide';
import { RoomEmblem } from '../../../modules/global/parts';
import { loadCommunities, followTopic } from '../communities';
import { setMe, setPrefs, setMembership } from '../later';
import { platform } from '../platform';
import { useAccount } from '../state';
import { NotifyExtra } from './Account';
import { RegionForm } from './Region';
import './platform.css';

const STEPS = ['Willkommen', 'Interessen', 'Passende Räume', 'Privatsphäre', 'Als App'] as const;

/** First steps, right after signing up. Everything can be skipped, nothing is preselected, all of it is found again in the profile. */
export function OnboardingSheet() {
  const welcome = useAccount((s) => !!s.account?.welcome);
  const [step, setStep] = useState(0);
  const body = useRef<HTMLDivElement>(null);
  const nick = useApp((s) => s.me?.nick);
  const [region, setRegion] = useState<UserRegion | null>(null);
  useEffect(() => void loadCommunities(), []);
  useEffect(() => {
    platform.onboarding(step);
    // The new step is read from its heading on.
    if (step) body.current?.querySelector<HTMLElement>('h3')?.focus();
    body.current?.closest('.sheet__body')?.scrollTo(0, 0);
  }, [step]);
  const end = (done: 'finished' | 'skipped') => {
    if (welcome || done === 'finished') platform.onboarding(step, done);
    useAccount.setState((s) => ({ account: s.account && { ...s.account, welcome: false } }));
    ui.setOnboarding(false);
  };
  const last = step === STEPS.length - 1;
  return (
    <Sheet open onClose={() => end('skipped')} title={step ? STEPS[step]! : `Willkommen, ${nick}`} subtitle={`Schritt ${step + 1} von ${STEPS.length}`} initialFocus=".btn--primary">
      <div className="wizard__bar" role="progressbar" aria-label="Fortschritt" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={step + 1}>
        {STEPS.map((s, i) => (
          <i key={s} className={i <= step ? 'is-done' : ''} />
        ))}
      </div>
      <div className="wizard__body" ref={body}>
        {step > 0 && (
          <h3 className="sr-only" tabIndex={-1}>
            {STEPS[step]}
          </h3>
        )}
        {step === 0 ? <Hello /> : step === 1 ? <Interests onRegion={setRegion} /> : step === 2 ? <Rooms region={region} /> : step === 3 ? <Privacy /> : <InstallStep />}
      </div>
      <div className="wizard__nav">
        {step ? (
          <Button variant="ghost" onClick={() => setStep(step - 1)}>
            Zurück
          </Button>
        ) : (
          <Button variant="ghost" onClick={() => end('skipped')}>
            Überspringen
          </Button>
        )}
        <Button variant="primary" onClick={() => (last ? (end('finished'), navigate('/global')) : setStep(step + 1))}>
          {last ? 'Zum Chat' : 'Weiter'}
        </Button>
      </div>
    </Sheet>
  );
}

function Hello() {
  const theme = useApp((s) => s.prefs.theme);
  return (
    <>
      <ul className="first-steps">
        <li>
          <Chats size={20} aria-hidden="true" />
          <span>
            <strong>Im Global Chat sind alle.</strong> Sag Hallo oder frag in die Runde.
          </span>
        </li>
        <li>
          <RoomsIcon size={20} aria-hidden="true" />
          <span>
            <strong>Räume haben ein Thema.</strong> Gleich suchen wir passende für dich aus.
          </span>
        </li>
        <li>
          <PrivateChat size={20} aria-hidden="true" />
          <span>
            <strong>Privat nur, wenn beide wollen.</strong> Jedes Gespräch beginnt mit einer Anfrage.
          </span>
        </li>
        <li>
          <ShieldCheck size={20} aria-hidden="true" />
          <span>
            <strong>Du bestimmst die Grenzen.</strong> Blockieren wirkt sofort, Meldungen prüft ein Mensch. Gib keine Adresse, Telefonnummer oder Passwörter weiter.
          </span>
        </li>
      </ul>
      <button type="button" className="text-link" onClick={() => ui.setRules(true)}>
        Regeln lesen
      </button>
      <div className="setting-block">
        <span className="field-label">Dein Aussehen</span>
        <Segmented label="Theme" value={theme} onChange={(t) => void setPrefs({ theme: t })} options={THEMES.map((t) => ({ value: t.id, label: t.name }))} />
      </div>
    </>
  );
}

function Interests({ onRegion }: { onRegion: (r: UserRegion | null) => void }) {
  const mine = useApp((s) => s.me?.interests) ?? [];
  const { topics, follows } = useCommunities();
  const [region, setRegion] = useState(false);
  const main = topics.filter((t) => !t.parentId && !t.areaId && !t.sensitive);
  return (
    <>
      <p className="hint">Alles freiwillig. Themen, denen du folgst, sieht nur du. Sie bestimmen deine Vorschläge, auch auf „Mein ONYVIQ“.</p>
      <div className="chips chips--lg">
        {main.map((t) => (
          <Chip key={t.id} selected={follows.includes(t.id)} onClick={() => void followTopic(t.id, !follows.includes(t.id))}>
            {t.name}
          </Chip>
        ))}
      </div>
      <div className="setting-block">
        <span className="field-label">Was suchst du hier?</span>
        <div className="chips">
          {INTERESTS.map((i) => (
            <Chip key={i} selected={mine.includes(i)} onClick={() => setMe({ interests: mine.includes(i) ? mine.filter((x) => x !== i) : [...mine, i] })}>
              {INTEREST_LABEL[i]}
            </Chip>
          ))}
        </div>
        <p className="hint">Diese Auswahl erscheint im Profil. Das kannst du dort abschalten.</p>
      </div>
      {region ? (
        <RegionForm compact onDone={onRegion} />
      ) : (
        <Button variant="ghost" onClick={() => setRegion(true)}>
          Region angeben (freiwillig)
        </Button>
      )}
    </>
  );
}

function Rooms({ region }: { region: UserRegion | null }) {
  const all = useApp((s) => s.rooms);
  const interests = useApp((s) => s.me?.interests);
  const { topics, follows, near } = useCommunities();
  // The choice of this moment: a room that was just joined stays in the list.
  const [first] = useState(all);
  const list = useMemo(() => {
    const out = recommend(first, topics, follows, interests ?? [], 6, region ? regionTopics(region) : near);
    return out.length ? out : first.filter((r) => r.category !== 'global' && r.status === 'active' && !r.gate && !r.areaId && !r.joined).slice(0, 4).map((room) => ({ room, because: room.description }));
  }, [first, topics, follows, interests, region, near]);
  const waiting = topics.filter((t) => follows.includes(t.id) && !all.some((r) => r.topicId === t.id || topics.find((x) => x.id === r.topicId)?.parentId === t.id));
  return (
    <>
      <p className="hint">Beitreten heißt: Der Raum steht unter „Meine“. Du kannst jederzeit wieder gehen.</p>
      <ul className="pick-list">
        {list.map(({ room, because }) => {
          const joined = !!all.find((r) => r.id === room.id)?.joined;
          return (
            <li key={room.id}>
              <RoomEmblem room={room} size={36} />
              <span>
                <strong>{room.name}</strong>
                <small>{because}</small>
              </span>
              <Button size="sm" variant={joined ? 'ghost' : 'secondary'} aria-label={joined ? `${room.name} verlassen` : `${room.name} beitreten`} onClick={() => void setMembership(room.id, !joined, true)}>
                {joined ? 'Beigetreten' : 'Beitreten'}
              </Button>
            </li>
          );
        })}
      </ul>
      {!list.length && <p>Du bist schon in allen passenden Räumen.</p>}
      {waiting.length > 0 && <p className="hint">Noch ohne Raum: {waiting.map((t) => t.name).join(', ')}. Du bekommst eine Mitteilung, sobald einer entsteht.</p>}
    </>
  );
}

function Privacy() {
  const prefs = useApp((s) => s.prefs);
  return (
    <>
      <Toggle id="ob-presence" checked={prefs.showPresence} onChange={(v) => setPrefs({ showPresence: v })} label="Online-Status zeigen" />
      <Toggle id="ob-receipts" checked={prefs.readReceipts} onChange={(v) => setPrefs({ readReceipts: v })} label="Lesebestätigungen" />
      <div className="setting-block">
        <span className="field-label">Kontaktanfragen von</span>
        <Segmented
          label="Kontaktanfragen"
          value={prefs.allowRequests}
          onChange={(allowRequests) => setPrefs({ allowRequests })}
          options={[
            { value: 'everyone', label: 'Allen' },
            { value: 'shared-interest', label: 'Gleiche Interessen' },
            { value: 'nobody', label: 'Niemandem' },
          ]}
        />
      </div>
      <Section title="Benachrichtigungen">
        <NotifyExtra />
        <Toggle id="ob-mentions" checked={prefs.notifyMentions} onChange={(v) => setPrefs({ notifyMentions: v })} label="Erwähnungen und Antworten" />
        <Toggle id="ob-quiet" checked={prefs.quietHours} onChange={(v) => setPrefs({ quietHours: v })} label="Ruhemodus 22–7 Uhr" />
      </Section>
    </>
  );
}

function InstallStep() {
  const { installed } = useInstall();
  return installed ? <p>Du benutzt ONYVIQ schon als App. Alles bereit.</p> : (
    <>
      <p className="hint">Nicht nötig, aber praktisch: ONYVIQ startet dann vom Startbildschirm im eigenen Fenster. Später findest du das im Profil unter „App“.</p>
      <InstallGuide />
    </>
  );
}
