import { useState } from 'react';
import { Check } from '../../../design/icons';
import { Lock } from '../../../design/icons/more';
import { AwardGlyph } from '../../../design/icons/awards';
import { COSMETICS, LEVEL_POINTS, MAX_BADGES, SLOTS, unlocked, type CosmeticSlot, type Look } from '../../../domain/identity';
import { RANK_META, RANK_PEOPLE, RANK_THRESHOLD } from '../../../domain/reputation';
import { RANK_ORDER } from '../../../domain/types';
import { useApp } from '../../../state/store';
import { Avatar, Button, Chip, RankMark, RankSigil, Toggle } from '../../../design/components/primitives';
import { companion, type OwnAward, type Recognition } from '../companion';
import { useList } from './councilParts';
import { Climb } from './Mein';
import { Head, Rubric, Tabs, useLive } from './mineParts';

const num = (n: number) => n.toLocaleString('de-DE');
const dayFmt = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium' });

/** Level, rank, titles and what can be worn. How each comes about is said next to it. */
export function FortschrittScreen({ detail }: { detail?: string }) {
  const [tab, setTab] = useState<'way' | 'awards' | 'look'>(detail === 'aussehen' ? 'look' : detail === 'auszeichnungen' ? 'awards' : 'way');
  const { data, state, reload } = useList(companion.recognition);
  useLive('dash', () => void reload());
  return (
    <div className="screen screen--page">
      <div className="page">
        <Head title="Fortschritt" />
        <Tabs
          label="Fortschritt"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'way', label: 'Level und Rang' },
            { value: 'awards', label: 'Auszeichnungen' },
            { value: 'look', label: 'Aussehen' },
          ]}
        />
        {state}
        {data && (tab === 'way' ? <Way r={data} /> : tab === 'awards' ? <Awards r={data} /> : <Wear r={data} onSaved={() => void reload()} />)}
      </div>
    </div>
  );
}

function Way({ r }: { r: Recognition }) {
  return (
    <>
      <Rubric title="Dein Level">
        <Climb level={r.level} points={r.points} />
        <p className="hint">Dein eigener Weg. Er wächst mit der Zeit, fällt nie und wird nur gezeigt, wenn du das willst.</p>
        <ul className="steps-list">
          {LEVEL_POINTS.map((x) => (
            <li key={x.key}>
              <span>
                {x.label} <span className="muted num">{num(r.progress[x.key])}</span>
              </span>
              <strong className="num">{num(Math.min(r.progress[x.key], x.max) * x.each)}</strong>
              <small>
                {x.how} Je {x.each} Punkte.
              </small>
            </li>
          ))}
        </ul>
      </Rubric>
      <Rubric title="Dein Rang">
        <p className="hint">Anerkennung durch andere. „Hilfreich“ und „Respekt“ zählen pro Person nur begrenzt, die Zahl deiner Nachrichten zählt nie.</p>
        <ol className="ranks">
          {RANK_ORDER.map((k) => {
            const now = k === r.rank;
            return (
              <li key={k} className={now ? 'is-now' : ''} aria-current={now || undefined}>
                <RankSigil rank={k} size={18} />
                <strong>{RANK_META[k].label}</strong>
                <small>{now || k === 'legacy' ? RANK_META[k].description : k === 'member' ? 'Für alle zu Beginn.' : `Ab ${num(RANK_THRESHOLD[k])} Punkten und Dank von ${RANK_PEOPLE[k]} Personen.`}</small>
                {r.next?.rank === k && (
                  <small>
                    <progress className="thin" value={Math.min(r.score, r.next.at)} max={r.next.at} aria-label={`Weg zu ${RANK_META[k].label}`} />
                    <span className="num">
                      Du hast {num(r.score)} Punkte und Dank von {r.people === 1 ? '1 Person' : `${r.people} Personen`}.
                    </span>
                  </small>
                )}
              </li>
            );
          })}
        </ol>
        {r.sanctions > 0 && <p className="hint">Maßnahmen des letzten Jahres verringern die Punkte für den Rang.</p>}
      </Rubric>
      <p className="hint">Level, Rang und Titel sind Anerkennung. Sie geben keine Rechte, ersetzen keinen Nachweis und öffnen keinen geschützten Raum. Hilfe, Schutz und alle Grundfunktionen hat jede Person von Anfang an.</p>
    </>
  );
}

function AwardList({ list }: { list: OwnAward[] }) {
  return (
    <ul className="awards">
      {list.map((a) => (
        <li key={a.id} className={a.at ? '' : 'is-later'}>
          <AwardGlyph glyph={a.glyph} size={30} off={!a.at} />
          <strong>{a.name}</strong>
          <small>{a.at ? a.reason || a.description : a.criteria || a.description}</small>
          {a.at ? (
            <small>
              {a.kind === 'title' ? 'Titel' : 'Abzeichen'}, seit {dayFmt.format(a.at)}
            </small>
          ) : a.have !== undefined && a.threshold ? (
            <small className="num">
              <progress className="thin" value={a.have} max={a.threshold} aria-label={`${a.name}: ${a.have} von ${a.threshold}`} />
              {a.have} von {a.threshold}
            </small>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function Awards({ r }: { r: Recognition }) {
  const mine = r.awards.filter((a) => a.at);
  const later = r.awards.filter((a) => !a.at);
  return (
    <>
      <Rubric title="Erhalten">{mine.length ? <AwardList list={mine} /> : <p className="hint">Noch keine. Die ersten kommen von selbst, wenn du eine Weile dabei bist.</p>}</Rubric>
      {later.length > 0 && (
        <Rubric title="Möglich">
          <AwardList list={later} />
        </Rubric>
      )}
    </>
  );
}

const how = (x: { level?: number; rank?: keyof typeof RANK_META }) => [x.level && `ab Level ${x.level}`, x.rank && `als ${RANK_META[x.rank].label}`].filter(Boolean).join(' oder ');

/** The database keeps the fields in its own order. */
const plain = (l: Look) => JSON.stringify(Object.entries(l).sort(([a], [b]) => (a < b ? -1 : 1)));

function Wear({ r, onSaved }: { r: Recognition; onSaved: () => void }) {
  const me = useApp((s) => s.me)!;
  const [look, setLook] = useState<Look>(r.look);
  const [busy, setBusy] = useState(false);
  const dirty = plain(look) !== plain(r.look);
  const titles = r.awards.filter((a) => a.at && a.kind === 'title');
  const badges = r.awards.filter((a) => a.at && a.kind === 'badge');
  const chosen = look.badges ?? [];
  const patch = (p: Partial<Look>) => setLook(Object.fromEntries(Object.entries({ ...look, ...p }).filter(([, v]) => v !== undefined && v !== false && !(Array.isArray(v) && !v.length))) as Look);
  return (
    <div className="wear">
      <div className="wear__me">
        {look.sheet && <div className="sheet-look" data-sheet={look.sheet} aria-hidden="true" />}
        <Avatar profile={{ ...me, look: { frame: look.frame } }} size={88} />
        <strong className="has-tint" data-tint={look.tint}>
          {me.nick}
        </strong>
        {!look.hideRank && <RankMark rank={r.rank} withLabel />}
        {look.title && <span className="title-tag">{titles.find((t) => t.id === look.title)?.name}</span>}
        {look.showLevel && (
          <span className="level-mark num">
            Level <b>{r.level}</b>
          </span>
        )}
        {chosen.length > 0 && (
          <ul className="badges">
            {badges.filter((b) => chosen.includes(b.id)).map((b) => (
              <li key={b.id}>
                <AwardGlyph glyph={b.glyph} size={18} /> {b.name}
              </li>
            ))}
          </ul>
        )}
      </div>
      {(Object.keys(SLOTS) as CosmeticSlot[]).map((slot) => (
        <div key={slot}>
          <h2 className="field-label">{SLOTS[slot].label}</h2>
          <p className="hint">{slot === 'tint' && me.teamBadge ? 'Namen von Teammitgliedern bleiben einheitlich, damit man sie erkennt. Deine Wahl gilt, sobald du keine Aufgabe im Team mehr hast.' : SLOTS[slot].text}</p>
          <div className="swatches" role="radiogroup" aria-label={SLOTS[slot].label}>
            <button className="swatch" role="radio" aria-checked={!look[slot]} onClick={() => patch({ [slot]: undefined })}>
              <Preview slot={slot} nick={me.nick} hue={me.hue} />
              Schlicht
            </button>
            {COSMETICS.filter((x) => x.slot === slot && !r.off.includes(x.id)).map((x) => {
              const free = unlocked(x, { ...r, awards: r.awards.filter((a) => a.at) });
              // What nobody can work towards is not dangled in front of anyone.
              if (x.award && !free) return null;
              return (
                <button key={x.id} className="swatch" role="radio" aria-checked={look[slot] === x.id} aria-disabled={!free || undefined} onClick={() => free && patch({ [slot]: x.id })}>
                  <Preview slot={slot} id={x.id} nick={me.nick} hue={me.hue} />
                  {x.name}
                  {!free && (
                    <small>
                      <Lock size={11} aria-hidden="true" /> {how(x)}
                    </small>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <div>
        <h2 className="field-label">Titel</h2>
        <div className="chips">
          <Chip selected={!look.title} onClick={() => patch({ title: undefined })}>
            Kein Titel
          </Chip>
          {titles.map((t) => (
            <Chip key={t.id} selected={look.title === t.id} onClick={() => patch({ title: t.id })}>
              {t.name}
            </Chip>
          ))}
        </div>
      </div>
      <div>
        <h2 className="field-label">
          Abzeichen <span className="num muted">{chosen.length} von {MAX_BADGES}</span>
        </h2>
        {badges.length ? (
          <div className="chips">
            {badges.map((b) => (
              <Chip key={b.id} icon={<AwardGlyph glyph={b.glyph} size={16} />} selected={chosen.includes(b.id)} onClick={() => patch({ badges: chosen.includes(b.id) ? chosen.filter((x) => x !== b.id) : [...chosen, b.id].slice(-MAX_BADGES) })}>
                {b.name}
              </Chip>
            ))}
          </div>
        ) : (
          <p className="hint">Du hast noch keine Abzeichen.</p>
        )}
        <p className="hint">Abzeichen stehen nur auf deiner Profilkarte, nicht im Chat.</p>
      </div>
      <div>
        <Toggle id="look-rank" checked={!look.hideRank} onChange={(v) => patch({ hideRank: !v })} label="Rang zeigen" />
        <Toggle id="look-level" checked={!!look.showLevel} onChange={(v) => patch({ showLevel: v })} label="Level auf der Profilkarte zeigen" />
      </div>
      <div className="wizard__nav">
        <span />
        <Button
          variant="primary"
          icon={<Check size={16} />}
          disabled={!dirty}
          busy={busy}
          onClick={async () => {
            setBusy(true);
            if (await companion.setLook(look)) onSaved();
            setBusy(false);
          }}
        >
          {dirty ? 'Übernehmen' : 'Übernommen'}
        </Button>
      </div>
    </div>
  );
}

function Preview({ slot, id, nick, hue }: { slot: CosmeticSlot; id?: string; nick: string; hue: number }) {
  if (slot === 'frame') return <Avatar profile={{ nick, hue, look: { frame: id } }} size={42} />;
  if (slot === 'tint') {
    return (
      <span className="swatch__name has-tint" data-tint={id} aria-hidden="true">
        {nick.slice(0, 6)}
      </span>
    );
  }
  return <span className="swatch__sheet">{id && <span className="sheet-look" data-sheet={id} />}</span>;
}
