import { useState } from 'react';
import type { ModuleId } from '../../../domain/modules';
import { permit, toast } from '../../../state/core';
import { Button } from '../../../design/components/primitives';
import { council, type ModuleState } from '../council';
import { ReasonSheet, useList } from './councilParts';

const LABEL: Record<ModuleId, [string, string]> = {
  communities: ['Themenwelten', 'Themen, Interessen und Raumanträge. Bestehende Räume bleiben erreichbar.'],
  support: ['Hilfe und Support', 'Anfragen an das Team in der App.'],
  wishes: ['Wünsche', 'Vorschläge der Mitglieder mit Abstimmung.'],
  newsletter: ['Newsletter', 'Versand an bestätigte Empfänger.'],
  insights: ['Insights', 'Zählung ohne Personenbezug, Auswertung und Export.'],
  modbot: ['ModBOT', 'Private Hilfe, Schutz und Feedback, dazu Hinweise in offenen Räumen.'],
  traffic: ['Verkehr', 'Meldungen von Mitgliedern und amtliche Einträge mit Quelle.'],
  market: ['Marktplatz', 'Private Angebote und Gesuche, ohne Bezahlung.'],
  ads: ['Werbeanzeigen', 'Gekennzeichnete Anzeigen, einzeln freigegeben. Nur mit Marktplatz.'],
  trust: ['Nachweise', 'Alters- und Identitätsprüfung über einen externen Dienst.'],
  'safe-zone': ['Safe Zone', 'Geschützte Bereiche. Aus heißt: für alle sofort geschlossen.'],
  signal: ['Signal', 'Nachrichtenbereich mit Redaktion.'],
  games: ['Minispiele', 'Spiele in privaten Gesprächen.'],
  'private-images': ['Private Bilder', 'Bilder nach Zustimmung in privaten Gesprächen.'],
};

/** Switches that work while the service runs. The server configuration stays the upper limit. */
export function Modules() {
  const { data, state, reload } = useList(council.modules);
  const [open, setOpen] = useState<ModuleState | null>(null);
  const mayChange = permit('flags.manage').allowed;
  return (
    <>
      <h2 className="field-label">Module</h2>
      {state}
      <ul className="blocklist">
        {data?.map((m) => (
          <li key={m.id}>
            <span>
              <strong>{LABEL[m.id][0]}</strong> · {m.on ? 'an' : 'aus'}
              <br />
              <small className="hint">{m.allowed ? LABEL[m.id][1] : 'In der Serverkonfiguration nicht freigegeben.'}</small>
            </span>
            {mayChange && m.allowed && (
              <Button size="sm" variant="ghost" onClick={() => setOpen(m)}>
                {m.on ? 'Abschalten' : 'Einschalten'}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {open && (
        <ReasonSheet
          title={`${LABEL[open.id][0]} ${open.on ? 'abschalten' : 'einschalten'}`}
          action={open.on ? 'Abschalten' : 'Einschalten'}
          danger={open.on}
          onSubmit={async (r) => {
            const ok = await council.setModule(open.id, !open.on, r);
            if (ok) toast('Gespeichert. Gilt sofort für alle.', 'positive');
            await reload();
            return ok;
          }}
          onClose={() => setOpen(null)}
        >
          <p className="hint">{LABEL[open.id][1]} Es wird nichts gelöscht.</p>
        </ReasonSheet>
      )}
    </>
  );
}
