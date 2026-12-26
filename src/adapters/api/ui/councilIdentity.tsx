import { useState } from 'react';
import { Plus } from '../../../design/icons/more';
import { AwardGlyph, AWARD_MARK } from '../../../design/icons/awards';
import { AWARD_GLYPHS, AWARD_RULES, COSMETICS, SLOTS, type AwardRule, type CosmeticSlot } from '../../../domain/identity';
import { RANK_META } from '../../../domain/reputation';
import { RANK_ORDER } from '../../../domain/types';
import { DEFAULT_LAYOUT, TILES, TILE_IDS, type TileId } from '../../../domain/dashboard';
import { toast } from '../../../state/core';
import { Button, Chip, IconButton, RankSigil, Toggle } from '../../../design/components/primitives';
import { ArrowDown } from '../../../design/icons';
import { ArrowUp } from '../../../design/icons/more';
import { Sheet } from '../../../design/components/Sheet';
import { team, type AwardForm, type IdentityDesk as Desk } from '../councilCompanion';
import { ReasonSheet, useList } from './councilParts';
import { num } from './deskParts';
import { Field } from './form';
import { Tabs } from './mineParts';

const few = (n: number | null) => (n === null ? 'unter 5' : num(n));

/** Titles, badges and cosmetics. None of it gives rights, so this page has no place to say so either. */
export function IdentityDesk() {
  const { data, state, reload } = useList(team.identity);
  const [view, setView] = useState<'awards' | 'cosmetics' | 'spread'>('awards');
  if (!data) return state;
  return (
    <div className="desk">
      <Tabs
        label="Anerkennung"
        value={view}
        onChange={setView}
        options={[
          { value: 'awards', label: 'Titel und Abzeichen' },
          { value: 'cosmetics', label: 'Kosmetik' },
          { value: 'spread', label: 'Verteilung' },
        ]}
      />
      {view === 'awards' ? <Awards d={data} reload={reload} /> : view === 'cosmetics' ? <Cosmetics key={data.off.join()} d={data} reload={reload} /> : <Spread d={data} />}
    </div>
  );
}
interface Part {
  d: Desk;
  reload: () => Promise<void>;
}
type Item = Desk['awards'][number];

function Awards({ d, reload }: Part) {
  const [edit, setEdit] = useState<Item | 'new' | null>(null);
  return (
    <>
      <p className="hint">Mit Regel vergibt ONYVIQ sie einmal am Tag selbst. Ohne Regel vergibt sie das Team, im Konto der Person unter „Anerkennung“.</p>
      <Button size="sm" icon={<Plus size={15} />} onClick={() => setEdit('new')}>
        Neue Auszeichnung
      </Button>
      <ul className="lines">
        {d.awards.map((a) => (
          <li key={a.id}>
            <button className="line" onClick={() => setEdit(a)}>
              <AwardGlyph glyph={a.glyph} size={26} off={!a.active} />
              <span className="line__text">
                <strong>{a.name}</strong>
                <small>
                  {a.kind === 'title' ? 'Titel' : 'Abzeichen'} · {a.rule ? a.rule === 'first' ? `die ersten ${a.threshold} Konten` : `ab ${a.threshold} ${AWARD_RULES[a.rule]}` : 'vom Team vergeben'} · {a.holders === 1 ? '1 Person' : `${num(a.holders)} Personen`}
                </small>
              </span>
              {!a.active && <span className="mark mark--off">Aus</span>}
            </button>
          </li>
        ))}
      </ul>
      {edit && <AwardSheet a={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} onSaved={reload} />}
    </>
  );
}

function AwardSheet({ a, onClose, onSaved }: { a?: Item; onClose: () => void; onSaved: () => Promise<void> }) {
  const [f, setF] = useState<AwardForm>({ kind: a?.kind ?? 'badge', name: a?.name ?? '', description: a?.description ?? '', criteria: a?.criteria ?? '', glyph: a?.glyph ?? 'star', rule: a?.rule ?? null, threshold: a?.threshold ?? null, active: a?.active ?? true });
  const [asking, setAsking] = useState(false);
  const ready = f.name.trim().length > 1 && f.criteria.trim().length > 2 && (!f.rule || (f.threshold ?? 0) > 0);
  if (asking) {
    return (
      <ReasonSheet
        title={a ? `„${a.name}“ ändern` : `„${f.name}“ anlegen`}
        action="Speichern"
        onClose={() => setAsking(false)}
        onSubmit={async (r) => {
          const done = await team.saveAward(a?.id, f, r);
          if (done) {
            toast('Gespeichert', 'positive');
            await onSaved();
            onClose();
          }
          return done;
        }}
      />
    );
  }
  return (
    <Sheet open onClose={onClose} title={a ? a.name : 'Neue Auszeichnung'} size="lg">
      <form className="reg-form" onSubmit={(e) => (e.preventDefault(), setAsking(true))}>
        <div className="two">
          {!a && (
            <label className="field">
              <span className="field-label">Art</span>
              <select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as 'title' | 'badge' })}>
                <option value="badge">Abzeichen</option>
                <option value="title">Titel</option>
              </select>
            </label>
          )}
          <Field label="Name" maxLength={40} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </div>
        <Field label="Wofür sie steht" maxLength={200} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        <Field label="Wie man sie bekommt" maxLength={200} value={f.criteria} onChange={(e) => setF({ ...f, criteria: e.target.value })} hint="Steht so bei allen, die sie noch nicht haben." />
        <div className="two">
          <label className="field">
            <span className="field-label">Vergabe</span>
            <select className="input" value={f.rule ?? ''} onChange={(e) => setF({ ...f, rule: (e.target.value || null) as AwardRule | null, threshold: e.target.value ? (f.threshold ?? 1) : null })}>
              <option value="">Durch das Team</option>
              {Object.entries(AWARD_RULES).map(([k, label]) => (
                <option key={k} value={k}>
                  Regel: {label}
                </option>
              ))}
            </select>
          </label>
          {f.rule && <Field label="Ab" type="number" min={1} value={f.threshold ?? 1} onChange={(e) => setF({ ...f, threshold: Number(e.target.value) })} />}
        </div>
        <span className="field-label">Zeichen</span>
        <div className="glyphs" role="radiogroup" aria-label="Zeichen">
          {AWARD_GLYPHS.map((g) => (
            <button key={g} type="button" role="radio" aria-checked={f.glyph === g} aria-label={AWARD_MARK[g]} title={AWARD_MARK[g]} onClick={() => setF({ ...f, glyph: g })}>
              <AwardGlyph glyph={g} size={26} />
            </button>
          ))}
        </div>
        <Toggle id="aw-active" checked={f.active} onChange={(active) => setF({ ...f, active })} label="Wird vergeben und gezeigt" />
        <Button variant="primary" block type="submit" disabled={!ready}>
          Weiter
        </Button>
      </form>
    </Sheet>
  );
}

function Cosmetics({ d, reload }: Part) {
  const [off, setOff] = useState(d.off);
  const [asking, setAsking] = useState(false);
  const used = (id: string) => d.cosmetics.find((c) => c.id === id);
  return (
    <>
      <p className="hint">Abgewählte Stücke verschwinden bei allen. Wer sie gewählt hatte, bekommt sie zurück, wenn sie wieder an sind.</p>
      {(Object.keys(SLOTS) as CosmeticSlot[]).map((slot) => (
        <div key={slot}>
          <h3 className="field-label">{SLOTS[slot].label}</h3>
          <div className="chips">
            {COSMETICS.filter((c) => c.slot === slot).map((c) => (
              <Chip key={c.id} selected={!off.includes(c.id)} onClick={() => setOff(off.includes(c.id) ? off.filter((x) => x !== c.id) : [...off, c.id])}>
                {c.name}
                {used(c.id) && <span className="muted num"> {few(used(c.id)!.n)}</span>}
              </Chip>
            ))}
          </div>
        </div>
      ))}
      <Button variant="primary" disabled={off.join() === d.off.join()} onClick={() => setAsking(true)}>
        Speichern
      </Button>
      {asking && (
        <ReasonSheet
          title="Kosmetik ändern"
          action="Speichern"
          onClose={() => setAsking(false)}
          onSubmit={async (r) => {
            const done = await team.cosmetics(off, r);
            if (done) {
              toast('Gespeichert', 'positive');
              await reload();
            }
            return done;
          }}
        />
      )}
    </>
  );
}

function Spread({ d }: { d: Desk }) {
  return (
    <>
      <p className="hint">Nur Summen. Gruppen unter fünf Personen werden nicht genau genannt.</p>
      <h3 className="field-label">Ränge</h3>
      <ul className="lines">
        {RANK_ORDER.map((r) => (
          <li key={r} className="line">
            <RankSigil rank={r} size={18} />
            <span className="line__text">
              <strong>{RANK_META[r].label}</strong>
            </span>
            <span className="num">{few(d.ranks.find((x) => x.rank === r)?.n === undefined ? 0 : d.ranks.find((x) => x.rank === r)!.n)}</span>
          </li>
        ))}
      </ul>
      <h3 className="field-label">Level</h3>
      <ul className="lines">
        {d.levels.map((l) => (
          <li key={l.from} className="line">
            <span className="line__text">
              <strong className="num">
                {l.from} bis {l.from + 4}
              </strong>
            </span>
            <span className="num">{few(l.n)}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

/* --------------------------------------------------- default of Mein ONYVIQ */

export function DashDesk() {
  const { data, state, reload } = useList(team.dashboard);
  if (!data) return state;
  return <DashForm key={data.layout.tiles.join()} now={data.layout.tiles} custom={data.custom} reload={reload} />;
}
function DashForm({ now, custom, reload }: { now: TileId[]; custom: number; reload: () => Promise<void> }) {
  const [tiles, setTiles] = useState(now);
  const [asking, setAsking] = useState(false);
  const move = (i: number, by: number) => {
    const next = [...tiles];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    setTiles(next);
  };
  return (
    <div className="desk">
      <p className="hint">Vorgabe für alle, die „Mein ONYVIQ“ noch nicht selbst eingerichtet haben. {custom === 1 ? 'Eine Person hat' : `${num(custom)} Personen haben`} eine eigene Anordnung; daran ändert sich nichts. Teile abgeschalteter Module erscheinen nirgends.</p>
      <ul className="arrange">
        {tiles.map((t, i) => (
          <li key={t}>
            <div>
              <strong>{TILES[t].label}</strong>
              <small>{TILES[t].text}</small>
            </div>
            <span className="arrange__acts">
              <IconButton label={`${TILES[t].label} nach oben`} icon={<ArrowUp size={17} />} disabled={!i} onClick={() => move(i, -1)} />
              <IconButton label={`${TILES[t].label} nach unten`} icon={<ArrowDown size={17} />} disabled={i === tiles.length - 1} onClick={() => move(i, 1)} />
            </span>
          </li>
        ))}
      </ul>
      <h3 className="field-label">Bereiche</h3>
      <div className="chips">
        {/* Advertising is never set for others. */}
        {TILE_IDS.filter((t) => t !== 'ads').map((t) => (
          <Chip key={t} selected={tiles.includes(t)} onClick={() => setTiles(tiles.includes(t) ? tiles.filter((x) => x !== t) : [...tiles, t])}>
            {TILES[t].label}
          </Chip>
        ))}
      </div>
      <div className="row-wrap">
        <Button variant="primary" disabled={!tiles.length || tiles.join() === now.join()} onClick={() => setAsking(true)}>
          Als Vorgabe speichern
        </Button>
        <Button variant="ghost" disabled={tiles.join() === DEFAULT_LAYOUT.tiles.join()} onClick={() => setTiles(DEFAULT_LAYOUT.tiles)}>
          Mitgelieferte Vorgabe
        </Button>
      </div>
      {asking && (
        <ReasonSheet
          title="Vorgabe ändern"
          action="Speichern"
          onClose={() => setAsking(false)}
          onSubmit={async (r) => {
            const done = await team.saveDashboard({ tiles, links: [] }, r);
            if (done) {
              toast('Gespeichert', 'positive');
              await reload();
            }
            return done;
          }}
        />
      )}
    </div>
  );
}
