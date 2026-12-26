import { useEffect, useState } from 'react';
import { AwardGlyph } from '../../../design/icons/awards';
import { EventsIcon, GlobalChat, MarketIcon, MineIcon, ModBotIcon, PrivateChat, ProfileIcon, RoomsIcon, TrafficIcon, type Icon } from '../../../design/icons';
import { Download, GamesIcon } from '../../../design/icons/more';
import { Avatar } from '../../../design/components/primitives';
import { FOUNDING_REWARDS, LAUNCH_FEATURES, LAUNCH_FEATURE_IDS, instant, localLabel, type LaunchFeatureId, type LaunchView } from '../../../domain/launch';
import type { PublicProfile } from '../../../domain/types';
import './launch.css';

/** Pieces shared by the public presentation and the page for people who wait. */

export const FEATURE_ICON: Record<LaunchFeatureId, Icon> = { global: GlobalChat, rooms: RoomsIcon, private: PrivateChat, dashboard: MineIcon, identity: ProfileIcon, events: EventsIcon, modbot: ModBotIcon, regional: RoomsIcon, app: Download, traffic: TrafficIcon, market: MarketIcon, games: GamesIcon };

const parts = (ms: number): [number, string][] => {
  const min = Math.floor(ms / 60_000);
  const [d, h, m] = [Math.floor(min / 1440), Math.floor(min / 60) % 24, min % 60];
  return [[d, d === 1 ? 'Tag' : 'Tage'], [h, h === 1 ? 'Stunde' : 'Stunden'], [m, m === 1 ? 'Minute' : 'Minuten']];
};

/** The planned start and the way there. When it has passed without an opening, the page says so instead of counting on. */
export function StartDate({ launch, waiting }: { launch: LaunchView; waiting?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(t);
  }, []);
  const at = instant(launch.startsAt);
  if (launch.mode === 'open') return waiting ? null : <p className="start-date"><strong>Die Community ist geöffnet.</strong></p>;
  if (at === null) return <p className="start-date"><strong>Der Starttermin wird noch bekannt gegeben.</strong></p>;
  const left = at - now;
  const day = localLabel(launch.startsAt);
  return (
    <div className="start-date">
      <p>
        Geplanter Start <strong>{day}</strong>
      </p>
      {left <= 0 ? (
        <p className="hint">Wir sind in den letzten Vorbereitungen. Sobald es losgeht, bekommst du eine E-Mail.</p>
      ) : (
        launch.countdown && (
          <dl className="countdown" aria-label={`Noch ${parts(left).map(([n, u]) => `${n} ${u}`).join(', ')}`}>
            {parts(left).map(([n, unit]) => (
              <div key={unit.slice(0, 3)} aria-hidden="true">
                <dt>{unit}</dt>
                <dd className="num">{n}</dd>
              </div>
            ))}
          </dl>
        )
      )}
    </div>
  );
}

const SAMPLE = { id: 'sample', nick: 'Dein Name', rank: 'member', hue: 32, bio: '', interests: [], interestsVisible: true, presence: 'offline' } as unknown as PublicProfile;

/** The rewards as they will really look, on the own name where there is one. */
export function FoundingRewards({ me }: { me?: PublicProfile }) {
  const who = me ?? SAMPLE;
  return (
    <div className="founding">
      <figure className="founding__me">
        <Avatar profile={{ ...who, look: { frame: 'gruendung' } }} size={104} />
        <strong className="has-tint" data-tint="morgenlicht">
          {who.nick}
        </strong>
        <span className="title-tag">Gründungsmitglied</span>
        <span className="founding__seal">
          <AwardGlyph glyph="founding" size={22} /> Gründungssiegel
        </span>
      </figure>
      <ul className="founding__list">
        {FOUNDING_REWARDS.map((r) => (
          <li key={r.id}>
            <strong>{r.name}</strong>
            <span>{r.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** What is there at the start, and what follows later. Never mixed up. */
export function FeatureList({ launch, skip = [] }: { launch: LaunchView; skip?: LaunchFeatureId[] }) {
  const ids = LAUNCH_FEATURE_IDS.filter((f) => !skip.includes(f));
  const group = (list: LaunchFeatureId[], soon?: boolean) => (
    <ul className={`feature-lines ${soon ? 'is-later' : ''}`}>
      {list.map((f) => {
        const I = FEATURE_ICON[f];
        return (
          <li key={f}>
            <I size={22} aria-hidden="true" />
            <span>
              <strong>{LAUNCH_FEATURES[f].name}</strong>
              {LAUNCH_FEATURES[f].text}
            </span>
          </li>
        );
      })}
    </ul>
  );
  const later = ids.filter((f) => launch.later.includes(f));
  return (
    <>
      {group(ids.filter((f) => !launch.later.includes(f)))}
      {later.length > 0 && (
        <>
          <h3 className="feature-lines__later">Kommt später</h3>
          <p className="hint">In Vorbereitung und zum Start noch nicht nutzbar.</p>
          {group(later, true)}
        </>
      )}
    </>
  );
}
