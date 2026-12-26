const RULES: [string, string][] = [
  ['Respekt zuerst.', 'Keine Beleidigungen, keine Belästigung, keine Hetze.'],
  ['Privates bleibt privat.', 'Keine Telefonnummern, Adressen oder Daten anderer öffentlich teilen.'],
  ['Ein Nein ist ein Nein.', 'Interessen oder Status sind keine Einladung. Abgelehnte Anfragen nicht wiederholen.'],
  ['Nur Text im Global Chat.', 'Keine Bilder, Dateien, Sprach- oder Videonachrichten in öffentlichen Räumen.'],
  ['Kein Spam.', 'Keine Werbung, Kettenbriefe, Spendenaufrufe oder Massen-Erwähnungen.'],
  ['Melden hilft.', 'Melden und Blockieren gehen immer, auch gleichzeitig.'],
  ['Nur für Erwachsene.', 'ONYVIQ ist ausschließlich ab 18 Jahren. Wenn du vermutest, dass jemand minderjährig ist, melde es. Das Team prüft den Hinweis.'],
  ['Bilder nur mit Zustimmung.', 'Privat kann ein Bild erst gesendet werden, wenn die andere Person zugestimmt hat. Es wird zuerst verdeckt angezeigt.'],
];
export const CommunityRules = () => (
  <ol className="rules">
    {RULES.map(([a, b]) => (
      <li key={a}>
        <strong>{a}</strong> {b}
      </li>
    ))}
  </ol>
);
