import { useEffect, useState } from 'react';
import { Check, Pencil, Refresh } from '../../design/icons';
import { Bookmark, Download, ShieldBan } from '../../design/icons/more';
import type { Density, EnterBehaviour, Interest, MotionPref, FxLevel, PresenceState, TitleId } from '../../domain/types';
import { INTERESTS } from '../../domain/types';
import { RANK_META, TITLE_META } from '../../domain/reputation';
import { RANK_ORDER } from '../../domain/types';
import { useNeedsMfa, AccountSection, MoreSection, NotifyExtra, PersonNote, SCREENS, TEXT } from '#adapter/ui';
import { hasCouncil, toast, useApp, useMe } from '../../state/store';
import { checkNick, loadProfile, setMe, setPrefs, toggleBlock } from '#adapter/later';
import { ui } from '../../state/ui';
import { useInstall } from '../../app/pwa';
import { AppVersion } from '../../app/AppVersion';
import { navigate } from '../../app/router';
import { Sheet } from '../../design/components/Sheet';
import { Avatar, Button, Chip, PRESENCE_LABEL, RankMark, RankInsignia, Section, Segmented, TeamBadge, TitleTag, Toggle } from '../../design/components/primitives';
import { FX_LEVELS, INTEREST_LABEL, THEMES } from './labels';

const PRESENCES: PresenceState[] = ['online', 'open', 'away', 'dnd', 'invisible'];
const JUMPS: [string, string][] = [
  ['sec-status', 'Status'],
  ['sec-interests', 'Interessen'],
  ['sec-appearance', 'Darstellung'],
  ['sec-privacy', 'Privatsphäre'],
  ['sec-notify', 'Hinweise'],
  ['sec-reputation', 'Anerkennung'],
  ['sec-app', 'App'],
  ...(SCREENS.access ? ([['sec-region', 'Region'], ['sec-help', 'Hilfe']] as [string, string][]) : []),
];

function jumpTo(id: string) {
  const reduced = document.documentElement.dataset.motion === 'reduced' || (document.documentElement.dataset.motion !== 'full' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  document.getElementById(id)?.closest('section')?.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
}

export function ProfileScreen() {
  const me = useMe();
  const council = useApp(hasCouncil);
  const needsMfa = useNeedsMfa();
  const roleLabel = useApp((s) => s.roleLabel);
  const privateImages = useApp((s) => s.features.privateImages);
  const traffic = useApp((s) => s.features.traffic);
  const prefs = useApp((s) => s.prefs);
  const saved = useApp((s) => s.saved);
  const blocked = useApp((s) => s.blocked);
  const profiles = useApp((s) => s.profiles);
  const [editNick, setEditNick] = useState(false);
  const [bio, setBio] = useState(me?.bio ?? '');
  const [bioDirty, setBioDirty] = useState(false);
  useEffect(() => {
    if (!bioDirty) setBio(me?.bio ?? '');
  }, [me?.bio, bioDirty]);
  if (!me) return null;
  const interests: Interest[] = INTERESTS;
  const titles = (Object.keys(TITLE_META) as TitleId[]).filter((t) => !TITLE_META[t].restricted);
  const unlocked: TitleId[] = me.titles;

  return (
    <div className="screen screen--page">
      <div className="page">
        <header className="identity">
          <div className="identity__halo" aria-hidden="true" />
          <div className="identity__top">
            <Avatar profile={me} size={92} presence={me.presence} live />
            <div className="identity__text">
              <h1 className="identity__nick">
                <span className="identity__nick-text" style={{ ["--letters" as string]: Math.min(20, Math.max(8, me.nick.length)) }}>{me.nick}</span>
                <button className="identity__edit" aria-label="Nickname ändern" onClick={() => setEditNick(true)}>
                  <Pencil size={15} />
                </button>
              </h1>
              <div className="identity__badges">
                {me.teamBadge && <TeamBadge kind={me.teamBadge} />}
                {me.rank && <RankMark rank={me.rank} withLabel />}
                <TitleTag of={me} />
              </div>
              <p className="identity__meta">
                {roleLabel} <PersonNote profile={me} />
              </p>
            </div>
          </div>
          {me.rank && (
            <div className="identity__rank">
              <RankInsignia rank={me.rank} />
              <p className="identity__rank-desc">
                {RANK_META[me.rank].description}
                <span> Ränge würdigen Beteiligung und verleihen keine Rechte.</span>
              </p>
            </div>
          )}
          <div className="identity__public">
            <dl className="identity__public-list">
              <dt>Öffentlich</dt>
              <dd>
                Nickname, Bild, Status, Rang, Titel{me.interestsVisible ? ', Interessen' : ''}
                {me.bio ? ', Über mich' : ''}
              </dd>
              <dt className="is-private">Nie öffentlich</dt>
              <dd>Name, Geburtsdatum, E&#8209;Mail</dd>
            </dl>
            <Button size="sm" variant="ghost" onClick={() => (void loadProfile(me.id), ui.openProfile(me.id))}>
              So sehen dich andere
            </Button>
          </div>
        </header>

        <nav className="profile-jump" aria-label="Profilbereiche">
          {SCREENS.access && <button className="profile-jump__item" onClick={() => jumpTo('sec-account')}>Sicherheit</button>}
          {(council || needsMfa) && <button className="profile-jump__item" onClick={() => navigate('/council')}>Council</button>}
          {JUMPS.map(([id, label]) => (
            <button key={id} className="profile-jump__item" onClick={() => jumpTo(id)}>
              {label}
            </button>
          ))}
        </nav>

        <Section title="Status" id="sec-status">
          <div className="presence-picker" role="radiogroup" aria-label="Anwesenheit">
            {PRESENCES.map((p) => (
              <button key={p} role="radio" aria-checked={me.presence === p} className={`presence-option ${me.presence === p ? 'is-on' : ''}`} onClick={() => setMe({ presence: p })}>
                <span className={`presence-dot presence-dot--${p} presence-dot--inline`} aria-hidden="true" />
                {PRESENCE_LABEL[p]}
              </button>
            ))}
          </div>
          <p className="hint">Unsichtbar: Du erscheinst nicht in Listen, kannst aber normal lesen und schreiben.</p>
        </Section>

        <Section title="Interessen" id="sec-interests">
          <p className="hint">Freiwillig, jederzeit änderbar. Ein Interesse ist keine Zustimmung zu Nachrichten oder Inhalten.</p>
          <div className="chips">
            {interests.map((i) => (
              <Chip key={i} selected={me.interests.includes(i)} onClick={() => setMe({ interests: me.interests.includes(i) ? me.interests.filter((x) => x !== i) : [...me.interests, i] })}>
                {INTEREST_LABEL[i]}
              </Chip>
            ))}
          </div>
          <Toggle id="pref-interests-visible" checked={me.interestsVisible} onChange={(v) => setMe({ interestsVisible: v })} label="Interessen im Profil zeigen" />
          <label className="field">
            <span className="field-label">Über mich</span>
            <textarea className="input input--area" maxLength={160} value={bio} onChange={(e) => (setBioDirty(true), setBio(e.target.value))} onBlur={() => bioDirty && (void setMe({ bio: bio.trim() }), setBioDirty(false))} placeholder="Ein Satz über dich (optional)" />
          </label>
        </Section>

        <Section title="Darstellung" id="sec-appearance">
          <div className="theme-grid" role="radiogroup" aria-label="Theme">
            {THEMES.map((t) => (
              <button key={t.id} role="radio" aria-checked={prefs.theme === t.id} className={`theme-card ${prefs.theme === t.id ? 'is-on' : ''}`} onClick={() => setPrefs({ theme: t.id })}>
                <span className="theme-card__preview" data-theme={t.id} aria-hidden="true">
                  <span className="theme-card__bubble" />
                  <span className="theme-card__bubble theme-card__bubble--own" />
                  <span className="theme-card__send" />
                </span>
                <span className="theme-card__name">{t.name}</span>
                <span className="theme-card__note">{t.note}</span>
                {prefs.theme === t.id && (
                  <span className="theme-card__check" aria-hidden="true">
                    <Check size={13} />
                  </span>
                )}
              </button>
            ))}
          </div>
          <div className="setting-block">
            <span className="field-label">Chatansicht</span>
            <Segmented<Density>
              label="Chatansicht"
              value={prefs.density}
              onChange={(density) => setPrefs({ density })}
              options={[
                { value: 'classic', label: 'Classic' },
                { value: 'compact', label: 'Compact' },
                { value: 'comfort', label: 'Comfort' },
              ]}
            />
          </div>
          <div className="setting-block">
            <label className="field-label" htmlFor="font-scale">
              Schriftgröße <span className="num muted">{Math.round(prefs.fontScale * 100)} %</span>
            </label>
            <input id="font-scale" className="range" type="range" min={0.9} max={1.3} step={0.05} value={prefs.fontScale} onChange={(e) => setPrefs({ fontScale: Number(e.target.value) })} />
          </div>
          <div className="setting-block">
            <span className="field-label">Bewegung</span>
            <Segmented<MotionPref>
              label="Animationen"
              value={prefs.motion}
              onChange={(motion) => setPrefs({ motion })}
              options={[
                { value: 'system', label: 'System' },
                { value: 'reduced', label: 'Reduziert' },
                { value: 'full', label: 'Voll' },
              ]}
            />
          </div>
          <div className="setting-block">
            <span className="field-label">Effektstufe</span>
            <Segmented<FxLevel>
              label="Effektstufe"
              value={prefs.fx}
              onChange={(fx) => setPrefs({ fx })}
              options={FX_LEVELS.map((f) => ({ value: f.id, label: f.name }))}
            />
            <p className="hint">Ruhig: volle Material- und Lichttiefe, ohne Bewegung. Lebendig: zusätzlich Mikroanimationen, Lichtbewegung und Reaktionen. Reduzierte Bewegung gilt in jeder Stufe.</p>
          </div>
          <Toggle id="pref-cosmetics" checked={prefs.reduceOthersCosmetics} onChange={(v) => setPrefs({ reduceOthersCosmetics: v })} label="Kosmetik anderer reduzieren" description="Profilrahmen und Namensakzente anderer werden schlicht dargestellt." />
        </Section>

        <Section title="Chat" id="sec-chat">
          <div className="setting-block">
            <span className="field-label">Eingabetaste</span>
            <Segmented<EnterBehaviour>
              label="Eingabetaste"
              value={prefs.enter}
              onChange={(enter) => setPrefs({ enter })}
              options={[
                { value: 'auto', label: 'Automatisch' },
                { value: 'send', label: 'Sendet' },
                { value: 'newline', label: 'Neue Zeile' },
              ]}
            />
            <p className="hint">Automatisch: Mit Tastatur sendet Enter (Umschalt+Enter = neue Zeile), auf Touch-Geräten fügt Enter eine Zeile ein.</p>
          </div>
          <Toggle id="pref-sound" checked={prefs.sound} onChange={(v) => setPrefs({ sound: v })} label="Dezenter Ton bei Hinweisen" description="Standardmäßig aus." />
          <Toggle id="pref-haptics" checked={prefs.haptics} onChange={(v) => setPrefs({ haptics: v })} label="Haptisches Feedback" description="Nur auf unterstützten Geräten." />
        </Section>

        <Section title="Privatsphäre" id="sec-privacy">
          <Toggle id="pref-presence" checked={prefs.showPresence} onChange={(v) => setPrefs({ showPresence: v })} label="Online-Status zeigen" />
          <Toggle id="pref-receipts" checked={prefs.readReceipts} onChange={(v) => setPrefs({ readReceipts: v })} label="Lesebestätigungen" description="Wenn aus, siehst du auch keine Lesebestätigungen anderer." />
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
            <p className="hint">
              {prefs.allowRequests === 'nobody'
                ? 'Niemand kann dir eine Kontaktanfrage senden. Offene Anfragen werden zurückgezogen; bestehende Gespräche bleiben.'
                : 'Private Gespräche beginnen immer mit einer Anfrage, die du annehmen, ablehnen oder blockieren kannst.'}
            </p>
          </div>
          {privateImages && <Toggle
            id="pref-images"
            checked={prefs.receiveImages}
            onChange={(v) => setPrefs({ receiveImages: v })}
            label="Bilder in Privatnachrichten empfangen"
            description="Aus: Niemand kann dir Bilder senden. An: Jede Person braucht trotzdem deine gesonderte Zustimmung, und Bilder erscheinen zuerst verdeckt."
          />}
          <div className="setting-block">
            <span className="field-label">
              Blockiert <span className="num muted">{blocked.length}</span>
            </span>
            {blocked.length === 0 ? (
              <p className="hint">Niemand blockiert.</p>
            ) : (
              <ul className="blocklist">
                {blocked.map((id) => (
                  <li key={id}>
                    <Avatar profile={profiles[id]} size={28} plain />
                    <span className="truncate">{profiles[id]?.nick ?? id}</span>
                    <Button size="sm" variant="ghost" icon={<ShieldBan size={14} />} onClick={() => toggleBlock(id)}>
                      Freigeben
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Section>

        {SCREENS.access && (
          <Section title="Vertrauen und Zugänge" id="sec-access">
            <p className="hint">Nachweise, Freigaben für Räume, laufende Anfragen und Beschwerden.</p>
            <Button onClick={() => navigate('/profile/zugang')}>Zugänge ansehen</Button>
          </Section>
        )}

        <Section title="Benachrichtigungen" id="sec-notify">
          <NotifyExtra />
          <Toggle id="pref-n-mentions" checked={prefs.notifyMentions} onChange={(v) => setPrefs({ notifyMentions: v })} label="Erwähnungen und Antworten" />
          <Toggle id="pref-n-private" checked={prefs.notifyPrivate} onChange={(v) => setPrefs({ notifyPrivate: v })} label="Private Nachrichten" />
          <Toggle id="pref-n-requests" checked={prefs.notifyRequests} onChange={(v) => setPrefs({ notifyRequests: v })} label="Nachrichtenanfragen" />
          {SCREENS.termine && <Toggle id="pref-n-events" checked={prefs.notifyEvents} onChange={(v) => setPrefs({ notifyEvents: v })} label="Änderungen an Terminen" description="Nur bei Terminen, die du dir gemerkt hast." />}
          {traffic && <Toggle id="pref-n-traffic" checked={prefs.notifyTraffic} onChange={(v) => setPrefs({ notifyTraffic: v })} label="Verkehr in meiner Region" description="Nur bestätigte oder amtliche Meldungen." />}
          {SCREENS.fortschritt && <Toggle id="pref-n-progress" checked={prefs.notifyProgress} onChange={(v) => setPrefs({ notifyProgress: v })} label="Neue Ränge und Auszeichnungen" />}
          <Toggle id="pref-quiet" checked={prefs.quietHours} onChange={(v) => setPrefs({ quietHours: v })} label="Ruhemodus 22–7 Uhr" />
        </Section>

        {SCREENS.fortschritt ? (
          <Section title="Anerkennung" id="sec-reputation">
            <p className="hint">Level, Rang, Titel, Abzeichen und dein Aussehen. Nichts davon verleiht Rechte.</p>
            <div className="row-wrap">
              <Button onClick={() => navigate('/fortschritt')}>Fortschritt ansehen</Button>
              <Button onClick={() => navigate('/fortschritt/aussehen')}>Aussehen wählen</Button>
            </div>
          </Section>
        ) : (
          <Section title="Anerkennung" id="sec-reputation">
            <p className="hint">Ränge würdigen konstruktive, hilfreiche Beteiligung über längere Zeit – nicht Nachrichtenmengen. Sie verleihen keine Rechte und es gibt keine Bestenlisten.</p>
            <ol className="rank-ladder">
              {RANK_ORDER.map((r) => (
                <li key={r} className={`rank-step ${me.rank === r ? 'is-current' : ''}`}>
                  <RankInsignia rank={r} />
                  <span className="rank-step__desc">{RANK_META[r].description}</span>
                </li>
              ))}
            </ol>
            <span className="field-label">Angezeigter Titel</span>
            <div className="chips">
              <Chip selected={!me.title} onClick={() => setMe({ title: null })}>
                Kein Titel
              </Chip>
              {titles.map((t) => {
                const ok = unlocked.includes(t);
                return ok ? (
                  <Chip key={t} selected={me.title === t} onClick={() => setMe({ title: t })}>
                    {TITLE_META[t].label}
                  </Chip>
                ) : (
                  <span key={t} className="chip chip--locked" title="Noch nicht freigeschaltet">
                    {TITLE_META[t].label}
                  </span>
                );
              })}
            </div>
          </Section>
        )}

        <Section title="Gespeichert" id="sec-saved" aside={<span className="num muted">{saved.length}</span>}>
          {saved.length === 0 ? (
            <p className="hint">Gespeicherte Nachrichten sind nur für dich sichtbar.</p>
          ) : (
            <ul className="saved-list">
              {saved.slice(0, 20).map((s) => (
                <li key={s.messageId} className="saved">
                  <Bookmark size={14} aria-hidden="true" />
                  <span className="saved__body">
                    <strong>{s.authorNick}</strong>
                    <span>{s.text}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <AppSection />

        {MoreSection && <MoreSection />}

        <AccountSection />
      </div>
      <NickSheet open={editNick} onClose={() => setEditNick(false)} current={me.nick} />
    </div>
  );
}

function AppSection() {
  const install = useInstall();
  return (
    <Section title="App" id="sec-app">
      {install.installed ? (
        <p className="hint">ONYVIQ ist auf diesem Gerät als App eingerichtet.</p>
      ) : install.canPrompt ? (
        <Button variant="primary" icon={<Download size={16} />} onClick={install.prompt}>
          Als App installieren
        </Button>
      ) : (
        <Button icon={<Download size={16} />} onClick={() => ui.setInstallHelp(true)}>
          Zum Home-Bildschirm hinzufügen
        </Button>
      )}
      {install.updateReady && (
        <Button variant="secondary" icon={<Refresh size={16} />} onClick={install.update} disabled={install.updating}>
          Neue Version laden
        </Button>
      )}
      <AppVersion />
    </Section>
  );
}

function NickSheet({ open, onClose, current }: { open: boolean; onClose: () => void; current: string }) {
  const [value, setValue] = useState(current);
  useEffect(() => setValue(current), [current, open]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState('');
  const same = value.trim() === current;
  useEffect(() => {
    setError(null);
    setChecked('');
    if (!open || same) return;
    let live = true;
    const t = setTimeout(async () => {
      const issue = await checkNick(value);
      if (!live) return;
      setError(issue);
      setChecked(value);
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [value, open, same]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      kind="dialog"
      size="sm"
      title="Nickname ändern"
      subtitle={`3–20 Zeichen. Begriffe wie „Team“ oder „Admin“ sind reserviert.${TEXT.nickNote}`}
      initialFocus="input"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Abbrechen
          </Button>
          <Button
            variant="primary"
            disabled={!!error || same || busy || checked !== value}
            onClick={async () => {
              setBusy(true);
              const refused = await setMe({ nick: value.trim() });
              setBusy(false);
              if (refused) return setError(refused);
              toast('Nickname geändert', 'positive');
              onClose();
            }}
          >
            Speichern
          </Button>
        </>
      }
    >
      <input className="input" value={value} maxLength={20} onChange={(e) => setValue(e.target.value)} aria-invalid={!!error} aria-describedby="nick-err" />
      <p id="nick-err" className={`hint ${error ? 'is-error' : ''}`}>
        {error ?? (same ? 'Das ist dein aktueller Nickname.' : checked === value ? 'Verfügbar.' : 'Wird geprüft …')}
      </p>
    </Sheet>
  );
}
