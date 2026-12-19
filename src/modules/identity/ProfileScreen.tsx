import { useEffect, useState } from 'react';
import { Bookmark, Check, Download, FlaskConical, LogOut, Pencil, RotateCcw, ShieldBan, Trash2 } from 'lucide-react';
import type { Density, EnterBehaviour, Interest, MotionPref, FxLevel, PresenceState, TitleId } from '../../domain/types';
import { ADULT_INTERESTS, YOUTH_INTERESTS } from '../../domain/types';
import { RANK_META, TITLE_META } from '../../domain/reputation';
import { RANK_ORDER } from '../../domain/types';
import { validateNick } from '../../domain/text';
import { resetDemo, setMe, setPrefs, signOut, toast, toggleBlock, useApp, useMe, usePersona } from '../../state/store';
import { ui } from '../../state/ui';
import { navigate } from '../../app/router';
import { BUILD, FLAGS } from '../../app/flags';
import { useInstall } from '../../app/pwa';
import { Sheet } from '../../design/components/Sheet';
import { Avatar, Button, Chip, DemoTag, PRESENCE_LABEL, RankMark, RankInsignia, Section, Segmented, TeamBadge, TitleTag, Toggle } from '../../design/components/primitives';
import { INTEREST_LABEL, THEMES } from './labels';

const PRESENCES: PresenceState[] = ['online', 'open', 'away', 'dnd', 'invisible'];

export function ProfileScreen() {
  const me = useMe();
  const persona = usePersona();
  const prefs = useApp((s) => s.prefs);
  const saved = useApp((s) => s.saved);
  const blocked = useApp((s) => s.blocked);
  const profiles = useApp((s) => s.profiles);
  const rejectImages = useApp((s) => s.rejectImages);
  const [editNick, setEditNick] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  if (!me || !persona) return null;
  const adult = persona.band === 'adult';
  const interests: Interest[] = adult ? ADULT_INTERESTS : YOUTH_INTERESTS;
  const titles = (Object.keys(TITLE_META) as TitleId[]).filter((t) => !TITLE_META[t].restricted);
  const unlocked: TitleId[] = persona.title ? [persona.title, 'early-member', 'pioneer'] : ['early-member'];

  return (
    <div className="screen screen--page">
      <div className="page">
        <header className="identity">
          <div className="identity__halo" aria-hidden="true" />
          <Avatar profile={me} size={92} presence={me.presence} live />
          <div className="identity__text">
            <h1 className="identity__nick">
              {me.nick}
              <button className="identity__edit" aria-label="Nickname ändern" onClick={() => setEditNick(true)}>
                <Pencil size={15} />
              </button>
            </h1>
            <div className="identity__badges">
              {me.teamBadge && <TeamBadge kind={me.teamBadge} />}
              {adult && me.rank && <RankMark rank={me.rank} withLabel />}
              {me.title && <TitleTag title={me.title} />}
            </div>
            <p className="identity__meta">
              {persona.label} <DemoTag>Demo-Persona</DemoTag>
            </p>
          </div>
        </header>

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
            <textarea className="input input--area" maxLength={160} value={me.bio ?? ''} onChange={(e) => setMe({ bio: e.target.value })} placeholder="Ein Satz über dich (optional)" />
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
              options={[
                { value: 'eco', label: 'Eco' },
                { value: 'signature', label: 'Signature' },
                { value: 'ultra', label: 'Ultra' },
              ]}
            />
            <p className="hint">Eco spart Akku und Leistung, Ultra zeigt alle Licht- und Materialeffekte. Reduzierte Bewegung gilt in jeder Stufe.</p>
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
          <Toggle id="pref-sound" checked={prefs.sound} onChange={(v) => setPrefs({ sound: v })} label="Dezenter Ton bei Erwähnungen" description="Standardmäßig aus." />
          <Toggle id="pref-haptics" checked={prefs.haptics} onChange={(v) => setPrefs({ haptics: v })} label="Haptisches Feedback" description="Nur auf unterstützten Geräten." />
        </Section>

        <Section title="Privatsphäre" id="sec-privacy">
          <Toggle id="pref-presence" checked={prefs.showPresence} onChange={(v) => setPrefs({ showPresence: v })} label="Online-Status zeigen" />
          <Toggle id="pref-receipts" checked={prefs.readReceipts} onChange={(v) => setPrefs({ readReceipts: v })} label="Lesebestätigungen" description="Wenn aus, siehst du auch keine Lesebestätigungen anderer." />
          {adult && (
            <>
              <div className="setting-block">
                <span className="field-label">Nachrichtenanfragen von</span>
                <Segmented
                  label="Nachrichtenanfragen"
                  value={prefs.allowRequests}
                  onChange={(allowRequests) => setPrefs({ allowRequests })}
                  options={[
                    { value: 'everyone', label: 'Allen' },
                    { value: 'shared-interest', label: 'Gleiche Interessen' },
                    { value: 'nobody', label: 'Niemandem' },
                  ]}
                />
              </div>
              <Toggle id="pref-images" checked={rejectImages} onChange={(v) => useApp.setState({ rejectImages: v })} label="Bilder in Privatnachrichten ablehnen" description="Bilder werden immer erst nach Tippen angezeigt." />
            </>
          )}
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

        <Section title="Benachrichtigungen" id="sec-notify">
          <p className="hint">In der Demo gibt es keine echten Push-Nachrichten. Diese Einstellungen werden lokal gespeichert.</p>
          <Toggle id="pref-n-mentions" checked={prefs.notifyMentions} onChange={(v) => setPrefs({ notifyMentions: v })} label="Erwähnungen und Antworten" />
          {adult && <Toggle id="pref-n-private" checked={prefs.notifyPrivate} onChange={(v) => setPrefs({ notifyPrivate: v })} label="Private Nachrichten" />}
          {adult && <Toggle id="pref-n-requests" checked={prefs.notifyRequests} onChange={(v) => setPrefs({ notifyRequests: v })} label="Nachrichtenanfragen" />}
          <Toggle id="pref-quiet" checked={prefs.quietHours} onChange={(v) => setPrefs({ quietHours: v })} label="Ruhemodus 22–7 Uhr" />
        </Section>

        {adult && FLAGS.reputation && (
          <Section title="Anerkennung" id="sec-reputation">
            <p className="hint">Ranks würdigen konstruktive, hilfreiche Beteiligung über längere Zeit – nicht Nachrichtenmengen. Sie verleihen keine Rechte und es gibt keine Bestenlisten.</p>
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

        <Section title="Demo" id="sec-demo">
          <div className="row-wrap">
            {FLAGS.demoStudio && (
              <Button icon={<FlaskConical size={16} />} onClick={() => ui.setStudio(true)}>
                Demo Studio
              </Button>
            )}
            <Button
              icon={<LogOut size={16} />}
              onClick={() => {
                signOut();
                navigate('/welcome');
              }}
            >
              Persona wechseln
            </Button>
            {confirmReset ? (
              <>
                <Button variant="ghost" onClick={() => setConfirmReset(false)}>
                  Abbrechen
                </Button>
                <Button
                  variant="danger"
                  icon={<Trash2 size={16} />}
                  onClick={() => {
                    resetDemo();
                    navigate('/welcome');
                    toast('Demo zurückgesetzt. Alle lokalen Daten wurden entfernt.', 'positive');
                  }}
                >
                  Wirklich zurücksetzen
                </Button>
              </>
            ) : (
              <Button variant="ghost" icon={<RotateCcw size={16} />} onClick={() => setConfirmReset(true)}>
                Demo zurücksetzen
              </Button>
            )}
          </div>
          <p className="hint num">
            Version {BUILD.version} · {BUILD.commit} · Gespeichert wird nur lokal in diesem Browser: Einstellungen, Favoriten, Demo-Profilwahl.
          </p>
        </Section>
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
        <p className="hint">ONYVIQ läuft als installierte App.</p>
      ) : install.canPrompt ? (
        <Button variant="primary" icon={<Download size={16} />} onClick={install.prompt}>
          Als App installieren
        </Button>
      ) : (
        <>
          <Button icon={<Download size={16} />} onClick={() => ui.setInstallHelp(true)}>
            Zum Home-Bildschirm hinzufügen
          </Button>
          <p className="hint">Dein Browser bietet keine direkte Installation an – die Anleitung zeigt den Weg.</p>
        </>
      )}
      {install.updateReady && (
        <Button variant="secondary" icon={<RotateCcw size={16} />} onClick={install.update}>
          Neue Version laden
        </Button>
      )}
    </Section>
  );
}

function NickSheet({ open, onClose, current }: { open: boolean; onClose: () => void; current: string }) {
  const [value, setValue] = useState(current);
  useEffect(() => setValue(current), [current, open]);
  const error = validateNick(value);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      kind="dialog"
      size="sm"
      title="Nickname ändern"
      subtitle="3–20 Zeichen. Begriffe wie „Team“ oder „Admin“ sind reserviert."
      initialFocus="input"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Abbrechen
          </Button>
          <Button
            variant="primary"
            disabled={!!error || value === current}
            onClick={() => {
              setMe({ nick: value.trim() });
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
        {error ?? 'Verfügbar (Demo).'}
      </p>
    </Sheet>
  );
}
