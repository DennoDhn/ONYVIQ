import { useEffect, useState } from 'react';
import { checkRegion, COUNTRIES, REGIONS, type UserRegion } from '../../../domain/regions';
import { toast } from '../../../state/core';
import { Button } from '../../../design/components/primitives';
import { platform } from '../platform';
import { Field, Problem, useSubmit } from './form';

/** Voluntary region. Every field may stay empty except the country, and all of it can be deleted. */
export function RegionForm({ onDone, compact }: { onDone?: (r: UserRegion | null) => void; compact?: boolean }) {
  const [r, setR] = useState<UserRegion>({ country: '' });
  const [stored, setStored] = useState(false);
  const [checked, setChecked] = useState(false);
  const { busy, failure, run } = useSubmit();
  useEffect(() => {
    void platform.region().then((x) => {
      if (!x) return;
      setR(x);
      setStored(true);
    });
  }, []);
  const local = checked ? checkRegion(r) : {};
  const error = (k: keyof UserRegion) => local[k] ?? failure?.fields[k];
  const text = (k: 'postcode' | 'city' | 'district') => (e: { target: { value: string } }) => setR({ ...r, [k]: e.target.value || undefined });
  return (
    <form
      className="reg-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setChecked(true);
        if (Object.keys(checkRegion(r)).length) return;
        if (!(await run(() => platform.setRegion(r)))) return;
        setStored(true);
        toast('Region gespeichert');
        onDone?.(r);
      }}
    >
      <label className="field">
        <span className="field-label">Land</span>
        <select className="input" value={r.country} onChange={(e) => setR({ country: e.target.value })}>
          <option value="">Keine Angabe</option>
          {Object.entries(COUNTRIES).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        {error('country') && <span className="hint is-error">{error('country')}</span>}
      </label>
      {r.country === 'DE' && (
        <label className="field">
          <span className="field-label">Bundesland</span>
          <select className="input" value={r.region ?? ''} onChange={(e) => setR({ ...r, region: e.target.value || undefined })}>
            <option value="">Keine Angabe</option>
            {Object.entries(REGIONS)
              .sort((a, b) => a[1].name.localeCompare(b[1].name, 'de'))
              .map(([id, x]) => (
                <option key={id} value={id}>
                  {x.name}
                </option>
              ))}
          </select>
        </label>
      )}
      {r.country && (
        <>
          <Field label="Postleitzahl (freiwillig)" inputMode={r.country === 'XX' ? 'text' : 'numeric'} maxLength={10} value={r.postcode ?? ''} onChange={text('postcode')} error={error('postcode')} />
          <Field label="Ort (freiwillig)" maxLength={60} value={r.city ?? ''} onChange={text('city')} error={error('city')} />
          {!compact && <Field label="Stadtteil oder Region (freiwillig)" maxLength={60} value={r.district ?? ''} onChange={text('district')} error={error('district')} />}
        </>
      )}
      <p className="hint">Freiwillig und nie im Profil sichtbar. Wir nutzen die Angabe für regionale Vorschläge und für Summen ab fünf Personen. Dein Standort wird nicht abgefragt.</p>
      <Problem failure={failure} />
      <div className="row-wrap">
        <Button type="submit" disabled={busy || !r.country}>
          Region speichern
        </Button>
        {stored && (
          <Button
            variant="ghost"
            onClick={async () => {
              if (!(await platform.clearRegion())) return;
              setR({ country: '' });
              setStored(false);
              toast('Region gelöscht');
              onDone?.(null);
            }}
          >
            Angabe löschen
          </Button>
        )}
      </div>
    </form>
  );
}
