import type { ModuleId } from './modules';

/**
 * What ModBOT knows. Maintained here and versioned with the app; the team can change an article or add
 * its own in the Council, where every version is kept. The search runs on the device: a question that
 * somebody types never leaves it.
 */
export const KNOWLEDGE_VERSION = 1;
export type KnowledgeArea = 'start' | 'chat' | 'rooms' | 'private' | 'protection' | 'profile' | 'dashboard' | 'live' | 'app' | 'account' | 'contact';
export const KNOWLEDGE_AREAS: Record<KnowledgeArea, string> = {
  start: 'Erste Schritte',
  chat: 'Chatten',
  rooms: 'Räume und Themen',
  private: 'Private Gespräche',
  protection: 'Schutz und Regeln',
  profile: 'Profil und Fortschritt',
  dashboard: 'Mein ONYVIQ',
  live: 'Verkehr, Termine, Markt',
  app: 'App und Geräte',
  account: 'Konto und Daten',
  contact: 'Team und Kontakt',
};
export interface Article {
  id: string;
  area: KnowledgeArea;
  title: string;
  body: string;
  /** Other words people use for it. */
  words: string;
  /** Where the app can take somebody right away. */
  route?: string;
  /** Only shown while this module is on. */
  module?: ModuleId;
}

export const KNOWLEDGE: Article[] = [
  { id: 'was-ist', area: 'start', title: 'Was ist ONYVIQ?', body: 'Eine Community für Erwachsene mit einem gemeinsamen Global Chat, Räumen zu vielen Themen und privaten Gesprächen. Du trittst mit einem Nickname auf. Dein echter Name und deine E-Mail-Adresse sind nie öffentlich.', words: 'plattform community über onyviq alter 18 erklärung anfang' },
  { id: 'los', area: 'start', title: 'Wie fange ich an?', body: 'Schau zuerst in den Global Chat, dort triffst du alle. Unter Räume findest du Gespräche zu einzelnen Themen. Was dir gefällt, kannst du als Favorit merken. In Mein ONYVIQ stellst du dir eine eigene Übersicht zusammen.', words: 'neu beginnen einstieg starten hilfe anfänger tour', route: '/rooms' },
  { id: 'modbot', area: 'start', title: 'Was kann ModBOT?', body: 'ModBOT erklärt Funktionen, hilft beim Melden und Blockieren und nimmt Ideen entgegen. Nur du siehst dieses Fenster. Deine Fragen bleiben auf deinem Gerät, gezählt wird nur, welche Themen insgesamt gefragt sind.', words: 'bot assistent helfer künstliche intelligenz ki privat sichtbar', module: 'modbot' },
  { id: 'befehle', area: 'chat', title: 'Was bedeuten die Befehle mit Schrägstrich?', body: 'Tippe / in das Nachrichtenfeld, dann erscheinen alle Befehle. Befehle öffnen etwas auf deinem Bildschirm und werden nie als Nachricht gesendet. Du kommst auch ohne sie überall hin, über das ModBOT-Zeichen neben dem Textfeld.', words: 'slash kommando / command befehl schrägstrich', module: 'modbot' },
  { id: 'schreiben', area: 'chat', title: 'Nachrichten bearbeiten, löschen, beantworten', body: 'Halte eine Nachricht gedrückt oder klicke rechts darauf. Eigene Nachrichten kannst du bearbeiten und löschen. Gelöschte Texte verschwinden auch aus Zitaten.', words: 'ändern korrigieren entfernen antworten zitat zitieren editieren löschen kopieren' },
  { id: 'erwaehnen', area: 'chat', title: 'Wie erwähne ich jemanden?', body: 'Schreibe @ und die ersten Buchstaben des Nicknames. Die Person bekommt eine Mitteilung, wenn sie das eingeschaltet hat.', words: 'ansprechen markieren @ mention nennen' },
  { id: 'links', area: 'chat', title: 'Warum darf ich keinen Link senden?', body: 'In den ersten 24 Stunden sind Links in Räumen gesperrt. Das hält Werbekonten fern. Danach geht es ohne weiteres Zutun.', words: 'link url adresse gesperrt neu webseite teilen' },
  { id: 'bremse', area: 'chat', title: 'Warum kann ich gerade nicht schreiben?', body: 'Mögliche Gründe: Du hast sehr schnell geschrieben, im Raum gilt Slow Mode, der Raum ist geschlossen oder für dein Konto gilt eine Schreibpause. Der genaue Grund steht über dem Textfeld. Eine Maßnahme findest du im Profil, dort kannst du auch widersprechen.', words: 'gesperrt senden geht nicht slow mode schreibpause pause zu schnell blockiert fehler', route: '/profile' },
  { id: 'raeume', area: 'rooms', title: 'Wie finde ich passende Räume?', body: 'Unter Räume sind alle Gespräche nach Themenwelten geordnet, mit Suche. Du kannst Themen folgen, dann schlägt dir ONYVIQ passende Räume vor. Beitreten entscheidest immer du.', words: 'raum suchen finden thema themenwelt gruppe lounge beitreten kanal', route: '/rooms' },
  { id: 'beitreten', area: 'rooms', title: 'Beitreten, verlassen, Favoriten', body: 'Lesen kannst du in offenen Räumen sofort, zum Schreiben trittst du bei. Der Stern merkt den Raum als Favorit. Im Menü des Raums stellst du Mitteilungen ein oder verlässt ihn.', words: 'mitglied austreten verlassen favorit stern merken' , route: '/rooms' },
  { id: 'raumvorschlag', area: 'rooms', title: 'Kann ich einen eigenen Raum vorschlagen?', body: 'Ja. Öffne Räume und tippe auf die Glühlampe. Das Team prüft den Vorschlag und antwortet dir in den Mitteilungen.', words: 'raum erstellen gründen eigener vorschlagen neuer', route: '/rooms' },
  { id: 'geschuetzt', area: 'rooms', title: 'Was sind geschützte Räume?', body: 'Manche Räume brauchen eine Einladung oder einen Nachweis. Dein Level oder Rang spielt dafür keine Rolle. ModBOT liest in geschützten Räumen und privaten Gesprächen nicht mit.', words: 'privat geschlossen zugang einladung nachweis safe zone frauen schloss' },
  { id: 'privat', area: 'private', title: 'Wie schreibe ich jemandem privat?', body: 'Tippe auf den Namen und sende eine Nachrichtenanfrage. Erst wenn die andere Person annimmt, könnt ihr schreiben. Wer dich anfragen darf, legst du im Profil fest.', words: 'dm direktnachricht anfrage privatnachricht kontakt schreiben flüstern', route: '/private' },
  { id: 'bilder', area: 'private', title: 'Kann ich Bilder senden?', body: 'Bilder sind nur in privaten Gesprächen vorgesehen und nur, wenn beide zugestimmt haben. Ob die Funktion hier freigeschaltet ist, siehst du im Gespräch.', words: 'foto bild datei hochladen senden galerie' },
  { id: 'melden', area: 'protection', title: 'Wie melde ich etwas?', body: 'Halte die Nachricht gedrückt und wähle Melden, oder öffne ModBOT und dann Schutz. Die gemeldete Person erfährt nicht, wer gemeldet hat. Du bekommst Bescheid, wenn der Fall geprüft ist.', words: 'belästigung beleidigung spam betrug anzeigen beschwerde report verstoß drohung' },
  { id: 'stumm-block', area: 'protection', title: 'Stummschalten oder blockieren?', body: 'Stummschalten blendet Beiträge nur für dich aus, die Person merkt nichts. Blockieren beendet auch private Gespräche und verhindert neue Anfragen. Beides kannst du im Profil zurücknehmen.', words: 'ignorieren ausblenden mute block nervt sperren person rückgängig aufheben', route: '/profile' },
  { id: 'ruhe', area: 'protection', title: 'Was macht der Ruhemodus?', body: 'Für eine gewählte Zeit bekommst du weniger mit: keine Push-Nachrichten, auf Wunsch keine Reaktionen und Hinweise, bestimmte Personen ausgeblendet. Danach gilt alles wieder wie vorher. Andere merken davon nichts.', words: 'pause stille auszeit nicht stören leise ruhe benachrichtigung schlafen' },
  { id: 'regeln', area: 'protection', title: 'Welche Regeln gelten?', body: 'Respektvoll bleiben, keine Belästigung, kein Spam, keine privaten Daten anderer. Jeder Raum kann eigene Regeln ergänzen, du findest sie im Menü des Raums.', words: 'regel verhalten netiquette erlaubt verboten' },
  { id: 'bot-hinweis', area: 'protection', title: 'Warum hat ModBOT mir einen Hinweis gegeben?', body: 'Feste Regeln erkennen zum Beispiel sehr viele Nachrichten, wiederholte Werbung oder verletzende Ausdrücke in offenen Räumen. Der Hinweis ist nur für dich sichtbar und keine Strafe. Über Maßnahmen entscheiden immer Menschen.', words: 'hinweis warnung automatisch moderation grund falsch erkannt überwachung' },
  { id: 'notfall', area: 'protection', title: 'Jemand ist in Gefahr', body: 'Wähle bei akuter Gefahr den Notruf 112 oder die Polizei 110. Die TelefonSeelsorge erreichst du kostenlos unter 0800 1110111. Melde die Nachricht zusätzlich, damit das Team handeln kann.', words: 'notruf suizid selbstmord hilfe gefahr polizei bedrohung krise seelsorge' },
  { id: 'rang', area: 'profile', title: 'Was bedeuten Level und Rang?', body: 'Das Level zeigt deinen eigenen Weg: Tage mit Beteiligung, Zeit dabei, Dank, Ideen, Termine. Der Rang ist Anerkennung durch andere. Mehr Nachrichten bringen keinen Vorteil. Rechte oder Zugänge entstehen daraus nie.', words: 'punkte stufe aufsteigen xp fortschritt rang level abzeichen titel', route: '/fortschritt' },
  { id: 'aussehen', area: 'profile', title: 'Rahmen, Farben und Titel ändern', body: 'Unter Fortschritt wählst du, was andere sehen: Titel, bis zu drei Abzeichen, Rahmen, Namensfarbe und Hintergrund. Du kannst auch alles ausblenden.', words: 'design kosmetik rahmen farbe titel abzeichen badge ausblenden aussehen profilbild', route: '/fortschritt' },
  { id: 'nick', area: 'profile', title: 'Nickname und Profil ändern', body: 'Im Profil tippst du auf den Stift neben deinem Namen. Den Nickname kannst du nur in größeren Abständen ändern. Über mich, Interessen und Status gehen jederzeit.', words: 'name umbenennen nickname beschreibung status interessen unsichtbar', route: '/profile' },
  { id: 'mein', area: 'dashboard', title: 'Wie richte ich Mein ONYVIQ ein?', body: 'Öffne Mein ONYVIQ und tippe auf Anpassen. Dort blendest du Bereiche ein oder aus, änderst die Reihenfolge und legst Schnellzugriffe fest. Die Anordnung gilt auf allen deinen Geräten und lässt sich zurücksetzen.', words: 'dashboard startseite übersicht anpassen module kacheln reihenfolge schnellzugriff favoriten', route: '/mein' },
  { id: 'mitteilungen', area: 'dashboard', title: 'Mitteilungen einstellen', body: 'Im Profil unter Benachrichtigungen entscheidest du einzeln über Erwähnungen, private Nachrichten, Termine, Verkehr und Fortschritt. Sicherheitshinweise kommen immer an.', words: 'benachrichtigung push glocke ton einstellen ausschalten zu viele', route: '/profile' },
  { id: 'verkehr', area: 'live', title: 'Woher kommen die Verkehrsmeldungen?', body: 'Mitglieder melden, was sie selbst sehen. Solche Meldungen laufen nach kurzer Zeit ab und lassen sich bestätigen oder beenden. Amtliche Einträge legt das Team an und nennt die Quelle. ONYVIQ fragt deinen Standort nicht ab.', words: 'stau baustelle sperrung bahn bus unfall straße gps standort', route: '/verkehr', module: 'traffic' },
  { id: 'termine', area: 'live', title: 'Veranstaltungen finden und vorschlagen', body: 'Unter Termine siehst du, was in Räumen und in deiner Region stattfindet. Du kannst zusagen, merken und dich erinnern lassen. Wer sonst zugesagt hat, wird nicht angezeigt, nur die Anzahl.', words: 'event treffen veranstaltung kalender zusagen erinnerung vorschlagen stammtisch', route: '/termine' },
  { id: 'markt', area: 'live', title: 'Wie funktioniert der Marktplatz?', body: 'Private Angebote und Gesuche, ohne Bezahlung über ONYVIQ. Interessierte schreiben dir über eine Nachrichtenanfrage. Anzeigen von Unternehmen stehen getrennt und sind immer gekennzeichnet.', words: 'verkaufen kaufen flohmarkt anzeige inserat gesuch angebot werbung verschenken', route: '/markt', module: 'market' },
  { id: 'installieren', area: 'app', title: 'ONYVIQ als App installieren', body: 'iPhone und iPad: in Safari auf Teilen, dann Zum Home-Bildschirm. Android: im Browsermenü App installieren. Computer: Symbol in der Adresszeile. Die Anleitung passend zu deinem Gerät findest du im Profil unter App.', words: 'installation app herunterladen store homescreen startbildschirm iphone android download', route: '/profile' },
  { id: 'push', area: 'app', title: 'Push-Nachrichten kommen nicht an', body: 'Auf dem iPhone muss ONYVIQ zuerst auf dem Home-Bildschirm installiert sein. Prüfe dann im Profil unter Benachrichtigungen, ob Push eingeschaltet ist, und in den Systemeinstellungen die Erlaubnis. Ruhemodus, Ruhezeit und der Status Nicht stören halten Push zurück.', words: 'push benachrichtigung kommt nicht iphone ton handy sperrbildschirm', route: '/profile' },
  { id: 'ansicht', area: 'app', title: 'Schrift, Design und Bewegung', body: 'Im Profil unter Darstellung wählst du zwischen Obsidian, Saphir und Platin, stellst Schriftgröße und Dichte ein und schaltest Bewegung ab.', words: 'dunkel hell schriftgröße theme farbe animation lesbar groß klein darstellung', route: '/profile' },
  { id: 'veraltet', area: 'app', title: 'Die App sieht veraltet oder fehlerhaft aus', body: 'Schließe ONYVIQ ganz und öffne es neu. Steht dann oben oder unten ein Hinweis auf eine neue Version, tippe auf Aktualisieren. Hilft das nicht, schreibe dem Team und nenne die Versionsnummer aus dem Profil.', words: 'update aktualisieren alt cache fehler neu laden leer weiß hängt version', route: '/support' },
  { id: 'passwort', area: 'account', title: 'Passwort, Passkey und zweiter Faktor', body: 'Im Profil unter Konto und Sicherheit änderst du dein Passwort, richtest einen Passkey ein und schaltest den zweiten Faktor zu. Das Team fragt dich nie nach deinem Passwort oder einem Code.', words: 'login anmeldung passwort vergessen code authenticator passkey 2fa sicherheit konto gehackt', route: '/profile' },
  { id: 'daten', area: 'account', title: 'Welche Daten sind gespeichert?', body: 'Im Profil unter Konto und Sicherheit lädst du alles herunter, was zu deinem Konto gespeichert ist. Die Nutzungsstatistik zählt ohne Namen, du kannst widersprechen.', words: 'datenschutz auskunft export dsgvo statistik tracking herunterladen', route: '/profile' },
  { id: 'loeschen', area: 'account', title: 'Konto löschen', body: 'Im Profil unter Konto und Sicherheit. Das Konto wird sofort abgemeldet und nach der angezeigten Frist endgültig gelöscht. Bis dahin kannst du es dir anders überlegen.', words: 'löschen kündigen abmelden entfernen konto weg austreten', route: '/profile' },
  { id: 'team', area: 'contact', title: 'Wie erreiche ich das Team?', body: 'Über Support stellst du eine Anfrage und siehst dort auch die Antwort. Wähle Moderation für Fragen zu einer Entscheidung und Datenschutz für vertrauliche Anliegen.', words: 'kontakt support moderator hilfe email ansprechpartner mensch', route: '/support', module: 'support' },
  { id: 'ideen', area: 'contact', title: 'Idee vorschlagen oder Fehler melden', body: 'Unter Wünsche trägst du Ideen und Fehler ein und stimmst über andere ab. Du bekommst Bescheid, wenn sich etwas tut.', words: 'idee wunsch vorschlag bug fehler feedback verbessern abstimmen', route: '/wishes', module: 'wishes' },
];

const STOP = new Set('ich du er sie es wir ihr mir mich dir dich mein meine meinen dein deine der die das den dem des ein eine einen einem und oder aber ist sind war bin hat habe haben kann kannst können wie was wo wer wann warum wieso mit von für auf an in im am zu zum zur bei nicht kein keine man sich dass ob denn doch mal bitte geht gibt gern jetzt hier'.split(' '));
const stem = (w: string) => w.replace(/(ungen|ung|ern|en|er|es|em|e|n|s)$/u, (m) => (w.length - m.length >= 4 ? '' : m));
const fold = (s: string) => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
const terms = (s: string) => (fold(s).match(/[\p{L}\d@/]+/gu) ?? []).filter((w) => !STOP.has(w)).map(stem);

/** One letter too many, too few or wrong. Enough for a typing mistake, too little for another word. */
function near(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 5) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y || x === y.slice(1) || x.slice(1) === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

/** Best articles for a question. Fixed weights, so the same question always finds the same answer. */
export function searchKnowledge(question: string, articles: Article[], limit = 4): Article[] {
  const asked = [...new Set(terms(question))];
  if (!asked.length) return [];
  const scored = articles.map((a) => {
    const [title, words, body] = [terms(a.title), terms(a.words), terms(a.body)];
    let score = 0;
    let hits = 0;
    for (const t of asked) {
      const s = title.includes(t) ? 6 : words.includes(t) ? 5 : t.length >= 4 && [...title, ...words].some((w) => w.startsWith(t) || (w.length >= 4 && t.startsWith(w)) || near(w, t)) ? 3 : body.includes(t) ? 1.5 : 0;
      score += s;
      if (s) hits++;
    }
    return { a, score: score * (0.5 + hits / asked.length) };
  });
  const best = Math.max(0, ...scored.map((s) => s.score));
  return best < 2 ? [] : scored.filter((s) => s.score >= Math.max(2, best * 0.4)).sort((x, y) => y.score - x.score).slice(0, limit).map((s) => s.a);
}

/** Changes of the team on top of the built-in articles. */
export interface ArticleChange {
  id: string;
  area: string;
  title: string;
  body: string;
  words: string;
  route: string;
  hidden: boolean;
}
export function mergeKnowledge(changes: ArticleChange[]): Article[] {
  const own = new Map(changes.map((c) => [c.id, c]));
  const base = KNOWLEDGE.flatMap((a) => {
    const c = own.get(a.id);
    return !c ? [a] : c.hidden ? [] : [{ ...a, title: c.title, body: c.body, words: c.words || a.words, route: c.route || undefined }];
  });
  const added = changes.filter((c) => !c.hidden && !KNOWLEDGE.some((a) => a.id === c.id)).map((c): Article => ({ id: c.id, area: (Object.hasOwn(KNOWLEDGE_AREAS, c.area) ? c.area : 'start') as KnowledgeArea, title: c.title, body: c.body, words: c.words, route: c.route || undefined }));
  return [...base, ...added];
}
